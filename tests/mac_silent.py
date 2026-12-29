"""Optional macOS check. Only the named BlackHole devices are opened, muted and output-only."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time


def check(exe, folder):
    env = dict(os.environ, PATCH_IO_HOME=folder)
    def cli(*args):
        return json.loads(subprocess.check_output([exe, *args], env=env, encoding="utf8", timeout=12))

    devices = cli("devices")
    outputs = {}
    for n in (2, 16, 64):
        for d in devices:
            if (d["kind"] == "output" and d["role"] == "virtual" and d["channels"] == n and
                    d["name"] == f"BlackHole {n}ch" and d["id"].startswith("virtual:BlackHole")):
                outputs[f"blackhole{n}"] = d
    if not outputs:
        raise SystemExit("BlackHole output unavailable, no devices opened")
    edits = [dict(op="patch.select", id="check")]
    for node, d in outputs.items():
        edits.append(dict(op="node.add", kind="output", device=d["id"], name=d["name"],
                          pair=d["channels"]//2-1, id=node, mute=True))
        edits.append({"op":"connect","from":"mix","to":node})
    cli("rpc", json.dumps(dict(op="edit",changes=edits)))
    graph = cli("graph")
    for n in graph["nodes"]:
        if n["device"] in ("tone","meter",""):
            continue
        if (n["kind"] != "output" or not n["mute"] or n["id"] not in outputs or
                n["device"] != outputs[n["id"]]["id"]):
            raise SystemExit("Unexpected patch, refusing to start")
    engine = subprocess.Popen([exe, "serve"], env=env)
    try:
        for _ in range(100):
            if cli("status")["online"]:
                break
            time.sleep(.05)
        assert cli("start")["running"]
        for i in range(60):
            if i%5 == 0:
                cli("node","set","mix","gainDb",str(-(i//5)))
            time.sleep(.12)
            current = cli("meters")
            assert current["running"]
            for node in outputs:
                level = current["levels"][node]
                assert level["leftDb"] == level["rightDb"] == -120 and level["clipFrames"] == 0
        assert current["frames"] > current["sampleRate"]*5
        assert current["levels"]["meter"]["leftDb"] == -37
        print("Muted BlackHole output devices", list(outputs),
              {k:current[k] for k in ("sampleRate","blockSize","frames","underruns","overruns")})
        cli("stop")
    finally:
        engine.terminate()
        engine.wait(timeout=8)


if sys.platform != "darwin":
    raise SystemExit("macOS only")
with tempfile.TemporaryDirectory(prefix="patch-io-muted-") as tmp:
    check(str(Path(sys.argv[1]).resolve()), tmp)

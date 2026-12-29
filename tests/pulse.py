"""Optional Linux audio round trip. Starts a private server with null sinks only."""
from array import array
from contextlib import contextmanager, ExitStack
import json
import math
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time


@contextmanager
def running(args, env, **options):
    with subprocess.Popen(args, env=env, **options) as proc:
        try:
            yield proc
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()


def verify(exe, root):
    env = dict(os.environ, PATCH_IO_HOME=str(root / "patches"),
               PULSE_SERVER="unix:" + str(root / "native"), PULSE_COOKIE=str(root/"cookie"),
               PULSE_STATE_PATH=str(root/"state"), PULSE_RUNTIME_PATH=str(root/"run"),
               XDG_CONFIG_HOME=str(root/"config"))
    for name in ["state", "run", "config"]:
        (root/name).mkdir(mode=0o700)
    def cli(*args, ok=True):
        done = subprocess.run([exe, *args], env=env, capture_output=True, encoding="utf8", timeout=10)
        assert (done.returncode == 0) == ok, (args, done.stderr)
        return json.loads(done.stdout) if ok else done.stderr

    with ExitStack() as stack:
        def start(*args, **options):
            return stack.enter_context(running(args, env, **options))
        # -n excludes default.pa, in particular any automatic hardware detection.
        pulse = start("pulseaudio", "-n", "--daemonize=no", "--use-pid-file=no", "--exit-idle-time=-1",
                      "-L", f"module-native-protocol-unix socket={root}/native",
                      "-L", "module-null-sink sink_name=source_a rate=48000 channels=2",
                      "-L", "module-null-sink sink_name=output_b rate=48000 channels=2",
                      stderr=stack.enter_context((root/"pulse.log").open("wb")))
        for _ in range(100):
            if (root/"native").is_socket():
                break
            assert pulse.poll() is None, (root/"pulse.log").read_text()
            time.sleep(.05)
        assert (root/"native").is_socket()
        for _ in range(30):
            devices = {d["id"]: d for d in cli("devices")}
            if "pulse:output_b.monitor" in devices:
                break
            time.sleep(.05)
        assert devices["pulse:source_a.monitor"]["role"] == "system"
        assert set(devices) == {"pulse:source_a.monitor", "pulse:source_a", "pulse:output_b.monitor",
                                "pulse:output_b", "tone", "meter"}
        cli("patch", "select", "check")
        cli("node", "set", "tone", "device", "pulse:source_a.monitor", "gainDb", "0")
        assert cli("node", "set", "meter", "device", "pulse:source_a", ok=False)
        cli("node", "set", "meter", "device", "pulse:output_b", "gainDb", "-6.0206")
        assert set(n["device"] for n in cli("graph")["nodes"]) == {"", "pulse:source_a.monitor", "pulse:output_b"}
        engine = start(exe, "serve")
        for _ in range(100):
            if (root/"patches"/"control.sock").is_socket():
                break
            assert engine.poll() is None
            time.sleep(.05)
        assert cli("start")["running"]
        base = ["--raw", "--format=s16le", "--channels=2", "--rate=48000"]
        audio = array("h")
        for i in range(480):
            audio.extend([round(8192*math.sin(2*math.pi*i/48)), round(4096*math.sin(2*math.pi*i/80))])
        if sys.byteorder != "little":
            audio.byteswap()
        source = root / "source.pcm"
        source.write_bytes(audio.tobytes()*900)
        out = root / "out.pcm"
        with out.open("wb") as output, source.open("rb") as tone:
            recorder = start("parec", "-d", "output_b.monitor", *base, "--latency-msec=80", stdout=output)
            player = start("pacat", "-d", "source_a", *base, "--latency-msec=240", stdin=tone)
            def measure():
                offset = out.stat().st_size
                time.sleep(.55)
                data = array("h")
                data.frombytes(out.read_bytes()[offset:])
                if sys.byteorder != "little":
                    data.byteswap()
                assert len(data)>10000 and player.poll() is None and recorder.poll() is None
                def peak(seq):
                    return max(map(abs,seq))
                return [peak(data[c::2]) for c in (0,1)]

            for _ in range(35):
                levels = cli("meters")["levels"]
                if levels["meter"]["rightDb"] > -30:
                    break
                time.sleep(.1)
            time.sleep(.25)
            on = measure()
            cli("disconnect", "tone", "mix", "R", "R")
            time.sleep(.35)
            left_only = measure()
            cli("node", "set", "mix", "mute", "true")
            time.sleep(.35)
            silent = measure()
            stats = cli("meters")
            print("L/R int16 peaks", on, left_only, silent, "frames",stats["frames"],
                  "xruns",stats["underruns"],stats["overruns"])
            assert 3900 <= on[0] <= 4300 and 1900 <= on[1] <= 2200
            assert 3900 <= left_only[0] <= 4300 and left_only[1] <= 2
            assert max(silent)<=2
            assert not cli("stop")["running"]


with tempfile.TemporaryDirectory(prefix="patch-io-pulse-") as tmp:
    verify(str(Path(sys.argv[1]).resolve()),Path(tmp))

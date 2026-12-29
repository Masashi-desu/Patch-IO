"""Exercise the shipped control plane with a private store and no audio hardware."""
import concurrent.futures
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

exe = str(Path(sys.argv[1]).resolve())
env = dict(os.environ)


def cli(*args, success=True, stdin=None):
    run = subprocess.run([exe, *args], capture_output=True, env=env, input=stdin,
                         encoding="utf8", timeout=15)
    assert (run.returncode == 0) == success, (args, run.returncode, run.stdout, run.stderr)
    if not success:
        return json.loads(run.stderr.strip().splitlines()[-1])["error"]
    return json.loads(run.stdout)


def request(method, i, **params):
    return dict(jsonrpc="2.0", id=i, method=method, params=params)


def mcp(messages):
    data = "".join((json.dumps(m) if not isinstance(m, str) else m) + "\n" for m in messages)
    run = subprocess.run([exe, "mcp"], input=data, capture_output=True, env=env, encoding="utf8",
                         check=True, timeout=15)
    return [json.loads(line) for line in run.stdout.splitlines()]


def check():
    assert not cli("status")["online"]
    assert cli("start", success=False)
    cli("patch", "select", "check")
    original = cli("export")
    graph = cli("graph")
    assert len(graph["links"]) == 4
    assert all(n["device"] in ("tone", "meter", "") for n in graph["nodes"])
    assert cli("connect", "tone", "meter", success=False)
    assert cli("node", "set", "tone", "gainDb", "13", success=False)
    assert cli("node", "set", "tone", "mute", "1", success=False)
    assert cli("patch", "select", "missing", success=False)
    assert cli("export") == original
    saved = root / "patches.json"
    if os.name != "nt":
        assert (saved.stat().st_mode & 0o077) == 0
    # Broken files must never be overwritten by loading a default patch.
    contents = saved.read_bytes()
    saved.write_bytes(b"not a document")
    assert cli("status", success=False)
    assert saved.read_bytes() == b"not a document"
    saved.write_bytes(contents)

    # Short-lived clients have no IPC listener. A competing edit must recheck
    # the file lock instead of waiting for a nonexistent service to start.
    def rename(node):
        return cli("node", "set", node, "name", "並列 " + node)
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        assert all(reply["applied"] for reply in pool.map(rename, ["mix","tone","meter"]))
    assert all(n["name"] == "並列 " + n["id"] for n in cli("graph")["nodes"])
    cli("import", "-", stdin=json.dumps(original))

    proc = subprocess.Popen([exe, "serve"], env=env, stderr=subprocess.PIPE,
                            stdout=subprocess.PIPE, encoding="utf8")
    try:
        for _ in range(50):
            if proc.poll() is not None:
                raise AssertionError(proc.stderr.read())
            if cli("status")["online"]:
                break
            time.sleep(.08)
        assert cli("status")["online"]
        assert cli("serve", success=False)
        assert {"meter", "tone"}.issubset(d["id"] for d in cli("devices"))
        rev = cli("status")["revision"]
        assert cli("start")["running"]
        time.sleep(.12)
        stats = cli("meters")
        assert stats["frames"] > 0
        assert stats["levels"]["meter"]["rightDb"] == -26.0
        cli("disconnect", "tone", "mix", "R", "R")
        assert len(cli("graph")["links"]) == 3
        assert cli("status")["running"]
        assert cli("rpc", json.dumps(dict(op="edit", ifRevision=rev, changes=[
            dict(op="node.set", id="tone", mute=True)])), success=False)
        cli("undo")
        assert len(cli("graph")["links"]) == 4
        cli("redo")
        assert len(cli("graph")["links"]) == 3
        cli("connect", "tone", "mix")
        assert len(cli("graph")["links"]) == 4
        before = saved.read_bytes()
        good = [dict(op="node.set", id="tone", gainDb=-12), dict(op="node.set", id="mix", pan=1)]
        bad = good + [dict(op="connect", **{"from": "meter"}, to="mix")]
        assert cli("apply", "-", success=False, stdin=json.dumps(bad))
        assert cli("apply", "-", "--dry-run", stdin=json.dumps(good))["valid"]
        assert saved.read_bytes() == before
        cli("apply", "-", stdin=json.dumps(good))
        assert cli("status")["running"]
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            results = list(pool.map(lambda _: cli("meters"), range(16)))
            assert all(r["running"] for r in results)
        css = ".panel { --color: orange; }"
        cli("skin", "apply", "mix", "--css", "-", stdin=css)
        assert cli("skin", "get", "mix")["css"] == css
        cli("skin", "clear", "mix")
        assert cli("skin", "get", "mix") == {}
        cli("skin", "apply", "@app", "--css", "-", stdin=".workspace { --brand: teal; }")
        assert "teal" in cli("skin", "get", "@app")["css"]
        assert cli("status")["running"]
        modern = {"io.modelcontextprotocol/protocolVersion": "2026-07-28",
                  "io.modelcontextprotocol/clientCapabilities": {}}
        replies = mcp([
            request("initialize", 1, protocolVersion="2025-11-25", capabilities={}),
            {"jsonrpc": "2.0", "method": "notifications/initialized"},
            request("tools/list", 2),
            request("tools/call", 3, name="patch_monitor", arguments={"samples": 3}),
            request("tools/call", 4, name="patch_style", arguments={"id": "mix", "html": "", "css": css}),
            request("tools/call", 5, name="patch_edit", arguments={"changes": bad}),
            request("tools/call", 6, name="patch_edit", arguments={"changes": [
                dict(op="node.set", id="mix", mute=True)]}),
            request("tools/call", 7, name="patch_state"),
            request("tools/call", 8, name="patch_transport", arguments={"action": "stop"}),
            request("tools/call", 9, name="no_such_tool"),
            request("server/discover", 10, _meta=modern),
            request("tools/list", 11, _meta=modern),
            request("tools/call", 12, name="patch_state", _meta=modern),
            request("tools/list", 13, _meta={"io.modelcontextprotocol/protocolVersion": "2099"}),
            "{not-json",
            request("ping", "end")
        ])
        assert len(replies) == 15
        assert replies[0]["result"]["protocolVersion"] == "2025-11-25"
        assert len(replies[1]["result"]["tools"]) == 6
        samples = json.loads(replies[2]["result"]["content"][0]["text"])["samples"]
        assert samples[2]["frames"] > samples[0]["frames"]
        assert not replies[3]["result"]["isError"]
        assert replies[4]["result"]["isError"]
        assert not replies[5]["result"]["isError"]
        assert replies[8]["error"]["code"] == -32602
        assert replies[9]["result"]["supportedVersions"][0] == "2026-07-28"
        assert replies[10]["result"]["resultType"] == "complete"
        assert replies[11]["result"]["structuredContent"]["active"]["id"] == "check"
        assert replies[12]["error"]["code"] == -32022
        assert replies[13]["error"]["code"] == -32700
        assert replies[-1]["id"] == "end"
        assert not cli("status")["running"]
        assert cli("skin", "get", "mix")["css"] == css
        assert next(n for n in cli("graph")["nodes"] if n["id"] == "mix")["mute"]
        resources = mcp([
            request("resources/list", 1, _meta=modern),
            request("resources/read", 2, uri="patch-io://examples/needle.json"),
            request("resources/read", 3, uri="patch-io://examples/graphite.json", _meta=modern),
            request("resources/read", 4, uri="file:///nothing"),
            request("tools/call", 5, name="patch_style", arguments={"preset":"needle","id":"mix"}),
            request("tools/call", 6, name="patch_style", arguments={"preset":"graphite"}),
            request("tools/call", 7, name="patch_style", arguments={"preset":"needle"}),
            request("tools/call", 8, name="patch_style", arguments={"preset":"graphite","css":""}),
            request("resources/read", 9, uri="patch-io://examples/level-check.json"),
            request("resources/read", 10, uri="patch-io://docs/skins"),
        ])
        assert len(resources[0]["result"]["resources"]) == 4
        assert resources[2]["result"]["ttlMs"] > 0
        assert resources[3]["error"]["code"] == -32002
        assert all(not r["result"]["isError"] for r in resources[4:6])
        assert all(r["result"]["isError"] for r in resources[6:8])
        for index, name, target in [(1, "needle","mix"), (2, "graphite","@app")]:
            skin = json.loads(resources[index]["result"]["contents"][0]["text"])
            assert cli("skin", "get", target) == skin
            cli("skin", "clear", target)
            cli("skin", "preset", target, name)
            assert cli("skin", "get", target) == skin
        preview = cli("apply", "-", "--dry-run", stdin=resources[8]["result"]["contents"][0]["text"])
        assert preview["state"]["active"] == "lab"
        assert "--level" in resources[9]["result"]["contents"][0]["text"]
        assert cli("skin","preset","@app","needle",success=False)
        assert cli("start")["running"]
        cli("patch", "duplicate", "テスト用")
        assert not cli("status")["running"]
        patch = cli("status")["active"]
        cli("patch", "remove", patch)
        cli("node", "add", "bus", "submix", "サブ")
        cli("node", "remove", "submix")
        cli("import", "-", stdin=json.dumps(original))
        assert cli("export") == original
    finally:
        proc.terminate()
        proc.wait(timeout=10)
    assert not cli("status")["online"]
    assert cli("export") == original
    assert not list(root.glob("*.tmp"))


with tempfile.TemporaryDirectory(prefix="patchio-tests-") as tmp:
    root = Path(tmp)
    env["PATCH_IO_HOME"] = tmp
    check()
    print("IPC / persistence / CLI / stdio MCP passed")

import json, os, sys, tempfile, threading, urllib.request, urllib.error
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "bridge"))
sys.path.insert(0, os.path.dirname(__file__))
import server, painter
from test_painter import candles
from http.server import ThreadingHTTPServer

def run(d):
    s = ThreadingHTTPServer(("127.0.0.1", 0), server.make_handler("t", lambda *a: candles(), d))
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s, f"http://127.0.0.1:{s.server_port}"

def req(url, data=None, tok="t"):
    r = urllib.request.Request(url, data=data and json.dumps(data).encode(), headers={"X-Token": tok})
    try:
        return json.load(urllib.request.urlopen(r))
    except urllib.error.HTTPError as e:
        return e.code

def test_bridge():
    with tempfile.TemporaryDirectory() as d:
        s, u = run(d)
        assert req(u + "/overlay", tok="x") == 401
        o = req(u + "/overlay?tf=M15")
        assert len(o["candles"]) == 300 and o["cmds"][0] == "CLEAR"
        assert req(u + "/draw", {"cmds": ["rm -rf|x"]}) == 400
        assert req(u + "/draw", {"cmds": ["HLINE|a|2650.00|FF0000|1|0|R"]})["sent"] == 1
        assert "HLINE|a" in open(os.path.join(d, painter.FILE)).read()
        s.shutdown()

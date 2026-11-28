"""Bridge: runs on the Windows PC with MT5. The phone app talks to it over HTTP.
  python bridge/server.py --token SECRET [--port 8765]
GET  /overlay?symbol=XAUUSD&tf=M15&bars=150 -> {candles:[...], cmds:[...]}
POST /draw  {"cmds":["HLINE|a|2650.00|FF0000|1|0|R"]} -> forwarded to the MT5 EA
Header X-Token must match --token.
"""
import argparse
import json
import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "python"))
import painter  # noqa: E402

ALLOWED = {"HLINE", "VLINE", "TREND", "RECT", "ARROW", "TEXT", "FIBO", "DELETE", "CLEAR"}


def make_handler(token, fetch=painter.fetch, directory=None):
    class H(BaseHTTPRequestHandler):
        def _send(self, code, obj):
            body = json.dumps(obj).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def _auth(self):
            if self.headers.get("X-Token") != token:
                self._send(401, {"error": "bad token"})
                return False
            return True

        def do_GET(self):
            if not self._auth():
                return
            u = urlparse(self.path)
            if u.path != "/overlay":
                return self._send(404, {"error": "not found"})
            q = {k: v[0] for k, v in parse_qs(u.query).items()}
            tf = q.get("tf", "M15")
            if tf not in painter.TF:
                return self._send(400, {"error": "bad tf"})
            try:
                bars = max(60, min(int(q.get("bars", 150)), 1000))
                rates = fetch(q.get("symbol", "XAUUSD"), tf, bars)
            except Exception as e:  # MT5 down, bad symbol...
                return self._send(502, {"error": str(e)})
            self._send(200, {"candles": rates, "cmds": painter.build_overlay(rates).cmds})

        def do_POST(self):
            if not self._auth():
                return
            if self.path != "/draw":
                return self._send(404, {"error": "not found"})
            try:
                n = int(self.headers.get("Content-Length", 0))
                cmds = json.loads(self.rfile.read(min(n, 65536)))["cmds"]
                assert isinstance(cmds, list) and len(cmds) <= 200
                assert all(isinstance(c, str) and c.split("|")[0].upper() in ALLOWED for c in cmds)
            except Exception:
                return self._send(400, {"error": "bad body"})
            p = painter.Painter(directory)
            p.cmds = cmds
            self._send(200, {"sent": p.send()})

        def log_message(self, *a):
            pass

    return H


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--token", required=True)
    ap.add_argument("--port", type=int, default=8765)
    a = ap.parse_args()
    print(f"Bridge on 0.0.0.0:{a.port} (allow it in Windows Firewall)")
    ThreadingHTTPServer(("0.0.0.0", a.port), make_handler(a.token)).serve_forever()

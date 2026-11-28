import math, os, sys, tempfile
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "python"))
import painter

def candles(n=300):
    out = []
    for i in range(n):
        c = 2650 + 20 * math.sin(i / 12)
        out.append({"time": 1700000000 + i * 900, "open": c, "high": c + 2, "low": c - 2, "close": c})
    return out

def test_overlay_and_send():
    ov = painter.build_overlay(candles())
    kinds = {c.split("|")[0] for c in ov.cmds}
    assert {"CLEAR", "HLINE", "TREND", "ARROW"} <= kinds
    with tempfile.TemporaryDirectory() as d:
        ov.dir = d
        n = ov.send()
        text = open(os.path.join(d, painter.FILE)).read().splitlines()
        assert n == len(text) and all(l.count("|") >= 0 for l in text)
        assert not [f for f in os.listdir(d) if f.endswith(".tmp")]

def test_cluster():
    assert painter.cluster_levels([1, 1.1, 5], 0.5)[0][1] == 2

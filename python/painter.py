"""Send drawing commands to the ChartPainter EA running on an MT5 chart,
and (optionally) analyse live XAUUSD data from MT5 to auto-draw levels.

Usage (Windows, MT5 terminal open and logged in):
  pip install MetaTrader5
  python painter.py hline 2650.5 --color FF0000 --label "Resistance"
  python painter.py clear
  python painter.py analyze --symbol XAUUSD --tf M15 --loop 10
Env: CP_DIR overrides the MT5 Common\\Files folder.
"""
import argparse
import os
import sys
import time
import uuid

FILE = "chartpainter_cmds.txt"


def common_dir():
    if os.environ.get("CP_DIR"):
        return os.environ["CP_DIR"]
    return os.path.join(os.environ.get("APPDATA", "."), "MetaQuotes", "Terminal", "Common", "Files")


class Painter:
    def __init__(self, directory=None):
        self.dir = directory or common_dir()
        self.cmds = []

    def add(self, *parts):
        self.cmds.append("|".join(str(p) for p in parts))
        return self

    def hline(self, name, price, color="FFD700", width=1, style=0, label=""):
        return self.add("HLINE", name, f"{price:.2f}", color, width, style, label)

    def vline(self, name, t, color="C0C0C0"):
        return self.add("VLINE", name, int(t), color)

    def trend(self, name, t1, p1, t2, p2, color="1E90FF", width=2, ray=1):
        return self.add("TREND", name, int(t1), f"{p1:.2f}", int(t2), f"{p2:.2f}", color, width, ray)

    def rect(self, name, t1, p1, t2, p2, color="FFA500", fill=0):
        return self.add("RECT", name, int(t1), f"{p1:.2f}", int(t2), f"{p2:.2f}", color, fill)

    def arrow(self, name, t, price, direction, color=None):
        color = color or ("00FF00" if direction == "up" else "FF0000")
        return self.add("ARROW", name, int(t), f"{price:.2f}", direction, color)

    def text(self, name, t, price, s, color="FFFFFF", size=9):
        return self.add("TEXT", name, int(t), f"{price:.2f}", s.replace("|", "/"), color, size)

    def fibo(self, name, t1, p1, t2, p2, color="FFD700"):
        return self.add("FIBO", name, int(t1), f"{p1:.2f}", int(t2), f"{p2:.2f}", color)

    def clear(self):
        return self.add("CLEAR")

    def send(self):
        """Atomic write: temp file then rename, so the EA never reads half a file."""
        if not self.cmds:
            return 0
        os.makedirs(self.dir, exist_ok=True)
        dest = os.path.join(self.dir, FILE)
        tmp = os.path.join(self.dir, f".{uuid.uuid4().hex}.tmp")
        # append to a pending (unconsumed) file so commands aren't lost
        prior = ""
        if os.path.exists(dest):
            with open(dest, encoding="ascii", errors="ignore") as f:
                prior = f.read()
        with open(tmp, "w", encoding="ascii", errors="replace", newline="\n") as f:
            f.write(prior + "\n".join(self.cmds) + "\n")
        os.replace(tmp, dest)
        n, self.cmds = len(self.cmds), []
        return n


# ---------- analysis (pure python, testable without MT5) ----------
def ema(values, period):
    k = 2 / (period + 1)
    out, prev = [], None
    for v in values:
        prev = v if prev is None else v * k + prev * (1 - k)
        out.append(prev)
    return out


def swings(rates, n=3):
    """Fractal swing highs/lows: (index, price) lists."""
    highs, lows = [], []
    for i in range(n, len(rates) - n):
        w = rates[i - n:i + n + 1]
        if rates[i]["high"] == max(r["high"] for r in w):
            highs.append((i, rates[i]["high"]))
        if rates[i]["low"] == min(r["low"] for r in w):
            lows.append((i, rates[i]["low"]))
    return highs, lows


def cluster_levels(prices, tol):
    """Merge nearby swing prices into levels; return (level, touches) strongest first."""
    groups = []
    for p in sorted(prices):
        if groups and p - groups[-1][-1] <= tol:
            groups[-1].append(p)
        else:
            groups.append([p])
    lv = [(sum(g) / len(g), len(g)) for g in groups]
    return sorted(lv, key=lambda x: -x[1])


def ema_crosses(closes, fast=20, slow=50):
    f, s = ema(closes, fast), ema(closes, slow)
    out = []
    for i in range(slow + 1, len(closes)):
        if f[i - 1] <= s[i - 1] and f[i] > s[i]:
            out.append((i, "up"))
        elif f[i - 1] >= s[i - 1] and f[i] < s[i]:
            out.append((i, "down"))
    return out


def build_overlay(rates, max_levels=6):
    """Turn candles (list of dicts: time/open/high/low/close) into drawing commands."""
    p = Painter()
    p.clear()
    highs, lows = swings(rates)
    atr = sum(r["high"] - r["low"] for r in rates[-50:]) / min(50, len(rates))
    levels = cluster_levels([x[1] for x in highs + lows], tol=atr * 0.5)
    last = rates[-1]["close"]
    strong = [l for l in levels if l[1] >= 2][:max_levels]
    for i, (lvl, touches) in enumerate(strong):
        col = "FF4040" if lvl > last else "40FF40"
        p.hline(f"lvl{i}", lvl, col, 1, 2, f"{'R' if lvl > last else 'S'} x{touches}")
    for kind, pts, col in (("hi", highs, "FF8080"), ("lo", lows, "80FF80")):
        if len(pts) >= 2:
            (i1, p1), (i2, p2) = pts[-2], pts[-1]
            p.trend(f"tl_{kind}", rates[i1]["time"], p1, rates[i2]["time"], p2, col, 2, 1)
    for j, (i, d) in enumerate(ema_crosses([r["close"] for r in rates])[-10:]):
        r = rates[i]
        p.arrow(f"x{j}", r["time"], r["low"] - atr * 0.3 if d == "up" else r["high"] + atr * 0.3, d)
    return p


TF = {"M1": 1, "M5": 5, "M15": 15, "M30": 30, "H1": 16385, "H4": 16388, "D1": 16408}


def fetch(symbol, tf, bars):
    import MetaTrader5 as mt5  # Windows only
    if not mt5.initialize():
        sys.exit(f"MT5 init failed: {mt5.last_error()}")
    mt5.symbol_select(symbol, True)
    data = mt5.copy_rates_from_pos(symbol, TF[tf], 0, bars)
    if data is None or len(data) == 0:
        sys.exit(f"No data for {symbol}: {mt5.last_error()}")
    return [{k: float(r[k]) if k != "time" else int(r["time"]) for k in ("time", "open", "high", "low", "close")} for r in data]


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    h = sub.add_parser("hline"); h.add_argument("price", type=float)
    h.add_argument("--name"); h.add_argument("--color", default="FFD700"); h.add_argument("--label", default="")
    sub.add_parser("clear")
    a = sub.add_parser("analyze")
    a.add_argument("--symbol", default="XAUUSD"); a.add_argument("--tf", default="M15", choices=TF)
    a.add_argument("--bars", type=int, default=500); a.add_argument("--loop", type=int, default=0, help="refresh every N sec")
    args = ap.parse_args(argv)
    p = Painter()
    if args.cmd == "hline":
        p.hline(args.name or f"h{args.price}", args.price, args.color, 1, 0, args.label)
        print("sent", p.send())
    elif args.cmd == "clear":
        p.clear(); print("sent", p.send())
    else:
        while True:
            ov = build_overlay(fetch(args.symbol, args.tf, args.bars))
            print("sent", ov.send(), "commands")
            if not args.loop:
                break
            time.sleep(args.loop)


if __name__ == "__main__":
    main()

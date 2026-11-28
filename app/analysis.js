// On-device analysis (port of python/painter.py). Candle: {time,open,high,low,close}
export function ema(values, period) {
  const k = 2 / (period + 1);
  let prev = null;
  return values.map((v) => (prev = prev === null ? v : v * k + prev * (1 - k)));
}

export function swings(c, n = 3) {
  const highs = [], lows = [];
  for (let i = n; i < c.length - n; i++) {
    const w = c.slice(i - n, i + n + 1);
    if (c[i].high === Math.max(...w.map((r) => r.high))) highs.push([i, c[i].high]);
    if (c[i].low === Math.min(...w.map((r) => r.low))) lows.push([i, c[i].low]);
  }
  return { highs, lows };
}

export function clusterLevels(prices, tol) {
  const groups = [];
  [...prices].sort((a, b) => a - b).forEach((p) => {
    const g = groups[groups.length - 1];
    if (g && p - g[g.length - 1] <= tol) g.push(p); else groups.push([p]);
  });
  return groups.map((g) => [g.reduce((a, b) => a + b, 0) / g.length, g.length]).sort((a, b) => b[1] - a[1]);
}

export function emaCrosses(closes, fast = 20, slow = 50) {
  const f = ema(closes, fast), s = ema(closes, slow), out = [];
  for (let i = slow + 1; i < closes.length; i++) {
    if (f[i - 1] <= s[i - 1] && f[i] > s[i]) out.push([i, 'up']);
    else if (f[i - 1] >= s[i - 1] && f[i] < s[i]) out.push([i, 'down']);
  }
  return out;
}

// Returns drawable objects: levels, trendlines, arrows, ema series, and a bias summary.
export function analyze(c) {
  if (c.length < 60) return { levels: [], trends: [], arrows: [], ema20: [], ema50: [], bias: 'n/a' };
  const closes = c.map((r) => r.close);
  const { highs, lows } = swings(c);
  const atr = c.slice(-50).reduce((a, r) => a + r.high - r.low, 0) / Math.min(50, c.length);
  const last = closes[closes.length - 1];
  const levels = clusterLevels([...highs, ...lows].map((x) => x[1]), atr * 0.5)
    .filter((l) => l[1] >= 2).slice(0, 6)
    .map(([price, touches]) => ({ price, touches, kind: price > last ? 'R' : 'S' }));
  const trends = [];
  [['hi', highs, '#FF8080'], ['lo', lows, '#80FF80']].forEach(([id, pts, color]) => {
    if (pts.length >= 2) {
      const [i1, p1] = pts[pts.length - 2], [i2, p2] = pts[pts.length - 1];
      trends.push({ id, t1: c[i1].time, p1, t2: c[i2].time, p2, color, ray: true });
    }
  });
  const arrows = emaCrosses(closes).slice(-10).map(([i, dir]) => ({
    t: c[i].time, dir, price: dir === 'up' ? c[i].low - atr * 0.3 : c[i].high + atr * 0.3,
  }));
  const e20 = ema(closes, 20), e50 = ema(closes, 50);
  const bias = e20[e20.length - 1] > e50[e50.length - 1] && last > e20[e20.length - 1] ? 'Bullish'
    : e20[e20.length - 1] < e50[e50.length - 1] && last < e20[e20.length - 1] ? 'Bearish' : 'Neutral';
  const sup = levels.filter((l) => l.kind === 'S').sort((a, b) => b.price - a.price)[0];
  const res = levels.filter((l) => l.kind === 'R').sort((a, b) => a.price - b.price)[0];
  return { levels, trends, arrows, ema20: e20, ema50: e50, bias, atr, nearSupport: sup, nearResistance: res };
}

export function resample(c, secs) {
  const out = [];
  c.forEach((r) => {
    const t = Math.floor(r.time / secs) * secs, o = out[out.length - 1];
    if (o && o.time === t) { o.high = Math.max(o.high, r.high); o.low = Math.min(o.low, r.low); o.close = r.close; }
    else out.push({ ...r, time: t });
  });
  return out;
}

const SRC = { M5: ['5m', '5d'], M15: ['15m', '5d'], H1: ['60m', '1mo'], H4: ['60m', '3mo'] };

// Free public feed (Yahoo Finance). Tries spot gold first, then COMEX gold futures (GC=F, a bit above spot).
const SYMBOLS = ['XAUUSD=X', 'GC=F'];
export async function fetchCandles(tf) {
  const [interval, range] = SRC[tf];
  const errs = [];
  for (const sym of SYMBOLS) {
    for (const host of ['query1', 'query2']) {
      try {
        const res = await fetch(`https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=${interval}&range=${range}`);
        if (!res.ok) throw new Error(`${sym} HTTP ${res.status}`);
        const r = (await res.json()).chart.result[0], q = r.indicators.quote[0];
        let c = r.timestamp.map((t, i) => ({ time: t, open: q.open[i], high: q.high[i], low: q.low[i], close: q.close[i] }))
          .filter((x) => x.open != null && x.high != null && x.low != null && x.close != null);
        if (c.length < 60) throw new Error(`${sym} too few candles`);
        if (tf === 'H4') c = resample(c, 14400);
        return { candles: c, symbol: sym };
      } catch (e) { errs.push(String(e.message || e)); }
    }
  }
  throw new Error([...new Set(errs)].join('; '));
}

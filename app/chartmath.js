// Pure helpers for the chart (no React) so they can be unit-tested.
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

// Map between candle index (fractional) and unix time. Extrapolates past both ends using the typical bar length.
export function makeTime(candles) {
  const n = candles.length, ts = candles.map((c) => c.time);
  const bs = n > 1 ? median(ts.slice(1).map((t, i) => t - ts[i])) || 60 : 60;
  const toIdx = (t) => {
    if (n === 0) return 0;
    if (t <= ts[0]) return (t - ts[0]) / bs;
    if (t >= ts[n - 1]) return n - 1 + (t - ts[n - 1]) / bs;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ts[m] <= t) lo = m; else hi = m; }
    return lo + (t - ts[lo]) / (ts[hi] - ts[lo]);
  };
  const toTime = (i) => {
    if (n === 0) return 0;
    if (i <= 0) return ts[0] + i * bs;
    if (i >= n - 1) return ts[n - 1] + (i - (n - 1)) * bs;
    const k = Math.floor(i);
    return ts[k] + (i - k) * (ts[k + 1] - ts[k]);
  };
  return { toIdx, toTime, bs };
}

// Distance from point to segment a-b (or ray a->b beyond b when ray=true).
export function segDist(px, py, ax, ay, bx, by, ray) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = ray ? Math.max(0, t) : Math.min(1, Math.max(0, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// Keep some blank room on the right and at least 30% of the window showing data on the left.
export function clampOffset(offset, bars, n) {
  return Math.max(-bars * 0.3, Math.min(offset, n - bars * 0.3));
}

export function clampBars(bars, n) {
  return Math.max(15, Math.min(bars, 300, Math.max(30, n)));
}

export function niceTicks(lo, hi, target = 5) {
  const span = hi - lo || 1, raw = span / target, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag;
  const step = (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * mag, out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v);
  return out;
}

export const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

const pad = (v) => String(v).padStart(2, '0');
export function fmtTime(t, tf) {
  const d = new Date(t * 1000), hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return tf === 'H1' || tf === 'H4' ? `${d.getDate()}/${d.getMonth() + 1} ${hm}` : hm;
}

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, StatusBar, ScrollView, PanResponder, AppState, Linking } from 'react-native';
import Svg, { Line, Rect, Polygon, Polyline, Circle, Defs, ClipPath, G, Text as SText } from 'react-native-svg';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { analyze, fetchCandles, SYMBOLS } from './analysis';
import { checkUpdate, downloadAndInstall, BUILD, VERSION, RELEASES_PAGE } from './updater';
import { makeTime, segDist, clampOffset, clampBars, niceTicks, fmtTime, FIB } from './chartmath';

const TFS = ['M1', 'M5', 'M15', 'H1', 'H4'];
const IND = ['EMA', 'S/R', 'Trend', 'Cross', 'Stoch'];
const TOOLS = [['cursor', 'Select'], ['hline', 'H-Line'], ['vline', 'V-Line'], ['trend', 'Trend'], ['ray', 'Ray'],
  ['rect', 'Box'], ['fib', 'Fib'], ['buy', '▲ Buy'], ['sell', '▼ Sell'], ['measure', 'Measure']];
const TWO_POINT = ['trend', 'ray', 'rect', 'fib', 'measure'];
const PAL = ['#FFD700', '#42a5f5', '#ef5350', '#26a69a', '#ab47bc', '#ffffff'];
const PAD_R = 54, TOP = 14, BOT = 18, SH = 110;
const SRC_NAME = { 'XAUUSD=X': 'spot gold (Yahoo)', 'GC=F': 'gold futures (Yahoo, runs above spot)', PAXG: 'PAXG gold token (Binance, tracks spot)', BTCUSDT: 'BTC/USDT (Binance, ~BTC/USD)', 'BTC-USD': 'BTC/USD (Yahoo)' };

export default function App() {
  const [size, setSize] = useState({ w: 360, h: 380 });
  const [symbol, setSymbol] = useState('XAUUSD');
  const [tf, setTf] = useState('M15');
  const [tick, setTick] = useState(0);
  const [candles, setCandles] = useState([]);
  const [err, setErr] = useState('');
  const [src, setSrc] = useState('');
  const [on, setOn] = useState({ EMA: true, 'S/R': true, Trend: true, Cross: true, Stoch: true });
  const [tool, setTool] = useState('cursor');
  const [pending, setPending] = useState(null);
  const [drawings, setDrawings] = useState([]);
  const [sel, setSel] = useState(null);
  const [color, setColor] = useState(PAL[0]);
  const [magnet, setMagnet] = useState(true);
  const [meas, setMeas] = useState(null);
  const [cross, setCross] = useState(null);
  const [view, setView] = useState({ bars: 100, offset: 0 });
  const [upd, setUpd] = useState(null);

  useEffect(() => { // look for a newer release at launch, every 30 min, and whenever the app comes back to the foreground
    if (__DEV__) return undefined;
    const run = () => checkUpdate().then(setUpd).catch(() => {});
    run();
    const id = setInterval(run, 30 * 60 * 1000);
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') run(); });
    return () => { clearInterval(id); sub.remove(); };
  }, []);

  const dKey = 'drawings2:' + symbol;
  useEffect(() => { // drawings are saved per symbol (gold and BTC prices differ hugely)
    setDrawings([]); setSel(null);
    AsyncStorage.getItem(dKey).then((v) => v || (symbol === 'XAUUSD' ? AsyncStorage.getItem('drawings2') : null))
      .then((v) => v && setDrawings(JSON.parse(v))).catch(() => {});
  }, [symbol]);
  const saveD = (d) => { setDrawings(d); AsyncStorage.setItem(dKey, JSON.stringify(d)).catch(() => {}); };

  useEffect(() => { // price feed; `dead` stops a slow reply for an old symbol/timeframe from overwriting the new one
    let dead = false;
    const run = async () => {
      try {
        const r = await fetchCandles(symbol, tf);
        if (!dead) { setCandles(r.candles.slice(-600)); setSrc(r.symbol); setErr(''); }
      } catch (e) { if (!dead) setErr('Price feed error: ' + (e.message || e)); }
    };
    run();
    const id = setInterval(run, tf === 'M1' ? 15000 : 30000);
    return () => { dead = true; clearInterval(id); };
  }, [symbol, tf, tick]);
  useEffect(() => { setView({ bars: 100, offset: 0 }); setPending(null); setMeas(null); setCross(null); }, [tf, symbol]);
  useEffect(() => { setCandles([]); setSrc(''); setErr(''); }, [symbol]);

  const an = useMemo(() => analyze(candles), [candles]);
  const T = useMemo(() => makeTime(candles), [candles]);

  // ---- geometry (index based: no gaps for closed-market periods)
  const n = candles.length;
  const W = Math.max(50, size.w - PAD_R), H = size.h;
  const bars = clampBars(view.bars, n);
  const idxEnd = n - view.offset, idxStart = idxEnd - bars, step = W / bars;
  const x = (i) => (i + 0.5 - idxStart) * step;
  const iOf = (px) => px / step + idxStart - 0.5;
  const i0 = Math.max(0, Math.floor(idxStart)), i1 = Math.min(n - 1, Math.ceil(idxEnd));
  let lo = Infinity, hi = -Infinity;
  for (let i = i0; i <= i1; i++) { if (candles[i].low < lo) lo = candles[i].low; if (candles[i].high > hi) hi = candles[i].high; }
  if (!isFinite(lo)) { lo = 0; hi = 1; }
  const padv = (hi - lo) * 0.08 || 1; lo -= padv; hi += padv;
  const ph = Math.max(10, H - TOP - BOT);
  const y = (p) => TOP + ((hi - p) / (hi - lo)) * ph;
  const priceAt = (py) => hi - ((py - TOP) / ph) * (hi - lo);
  const X = (t) => x(T.toIdx(t));
  const last = n ? candles[n - 1].close : null;

  // ---- hit testing for selecting drawings
  const dist = (d, px, py) => {
    const a = { x: X(d.p1.t), y: y(d.p1.p) }, b = d.p2 ? { x: X(d.p2.t), y: y(d.p2.p) } : null;
    switch (d.type) {
      case 'hline': return Math.abs(py - a.y);
      case 'vline': return Math.abs(px - a.x);
      case 'buy': case 'sell': return Math.hypot(px - a.x, py - a.y);
      case 'trend': return segDist(px, py, a.x, a.y, b.x, b.y, false);
      case 'ray': return segDist(px, py, a.x, a.y, b.x, b.y, true);
      case 'rect': {
        const dx = Math.max(Math.min(a.x, b.x) - px, 0, px - Math.max(a.x, b.x));
        const dy = Math.max(Math.min(a.y, b.y) - py, 0, py - Math.max(a.y, b.y));
        return Math.hypot(dx, dy);
      }
      case 'fib': {
        if (px < Math.min(a.x, b.x) - 10) return 1e9;
        return Math.min(...FIB.map((f) => Math.abs(py - y(d.p2.p + (d.p1.p - d.p2.p) * f))));
      }
      default: return 1e9;
    }
  };

  const addDrawing = (d) => {
    const nd = { ...d, id: Date.now() + Math.random(), color };
    saveD([...drawings, nd]); setSel(nd.id); setTool('cursor'); setPending(null); setCross(null);
  };

  const onTap = (px, py) => {
    if (!n || px > W) return;
    let i = iOf(px), p = priceAt(py);
    if (magnet) { // snap to the nearest candle and its O/H/L/C
      const k = Math.round(i);
      if (k >= 0 && k < n) {
        const c = candles[k]; let best = p, bd = 1e9;
        [c.open, c.high, c.low, c.close].forEach((v) => { const d = Math.abs(y(v) - py); if (d < bd) { bd = d; best = v; } });
        if (bd < 22) p = best;
        i = k;
      }
    }
    const pt = { t: T.toTime(i), p };
    if (tool === 'cursor') {
      let best = null, bd = 18;
      drawings.forEach((d) => { const dd = dist(d, px, py); if (dd < bd) { bd = dd; best = d.id; } });
      setSel(best); setCross(best ? null : { i, p: priceAt(py) });
    } else if (['hline', 'vline', 'buy', 'sell'].includes(tool)) {
      addDrawing({ type: tool, p1: pt });
    } else if (TWO_POINT.includes(tool)) {
      if (!pending) { setPending(pt); if (tool === 'measure') setMeas({ a: pt }); }
      else if (tool === 'measure') { setMeas({ a: pending, b: pt }); setPending(null); setTool('cursor'); }
      else addDrawing({ type: tool, p1: pending, p2: pt });
    }
  };

  // ---- pan (1 finger) and pinch zoom (2 fingers); a short, still touch is a tap
  const R = useRef({}); R.current = { view, n, W, bars, onTap };
  const g = useRef({});
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      const ne = e.nativeEvent;
      g.current = { x0: ne.locationX, y0: ne.locationY, t0: Date.now(), moved: 0, pinch: false, v0: { ...R.current.view, bars: R.current.bars } };
    },
    onPanResponderMove: (e, gs) => {
      const G = g.current, { W: w, n: nn } = R.current, touches = e.nativeEvent.touches;
      G.moved = Math.max(G.moved, Math.abs(gs.dx) + Math.abs(gs.dy));
      if (touches.length >= 2) {
        const d = Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY) || 1;
        const cx = (touches[0].pageX + touches[1].pageX) / 2;
        if (!G.pinch) { G.pinch = true; G.d0 = d; G.f = Math.min(1, Math.max(0, cx / w)); }
        const v0 = G.v0, nb = clampBars(v0.bars * (G.d0 / d), nn);
        const s0 = nn - v0.offset - v0.bars, focus = s0 + G.f * v0.bars, ns = focus - G.f * nb;
        setView({ bars: nb, offset: clampOffset(nn - (ns + nb), nb, nn) });
      } else if (!G.pinch) {
        const v0 = G.v0;
        setView({ bars: v0.bars, offset: clampOffset(v0.offset + gs.dx / (w / v0.bars), v0.bars, nn) });
      }
    },
    onPanResponderRelease: () => {
      const G = g.current;
      if (!G.pinch && G.moved < 10 && Date.now() - G.t0 < 500) R.current.onTap(G.x0, G.y0);
    },
  })).current;

  const zoom = (f) => { const nb = clampBars(bars * f, n); setView({ bars: nb, offset: clampOffset(view.offset, nb, n) }); };
  const pickTool = (t) => { setTool(t); setPending(null); setMeas(null); setCross(null); if (t !== 'cursor') setSel(null); };
  const recolor = (c) => { setColor(c); if (sel) saveD(drawings.map((d) => (d.id === sel ? { ...d, color: c } : d))); };

  // ---- rendering helpers
  const farPoint = (a, b) => { const l = Math.hypot(b.x - a.x, b.y - a.y) || 1, k = 6000 / l; return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }; };
  const renderDrawing = (d) => {
    const isSel = d.id === sel, col = d.color, sw = isSel ? 2.5 : 1.5;
    const a = { x: X(d.p1.t), y: y(d.p1.p) }, b = d.p2 ? { x: X(d.p2.t), y: y(d.p2.p) } : null;
    const handles = isSel ? [a, b].filter(Boolean).map((q, j) => <Circle key={'h' + j} cx={q.x} cy={q.y} r="5" fill="#fff" stroke={col} strokeWidth="2" />) : null;
    let shape = null;
    if (d.type === 'hline') shape = (<><Line x1="0" x2={W} y1={a.y} y2={a.y} stroke={col} strokeWidth={sw} /><SText x={W - 4} y={a.y - 3} fill={col} fontSize="10" textAnchor="end">{d.p1.p.toFixed(2)}</SText></>);
    else if (d.type === 'vline') shape = <Line x1={a.x} x2={a.x} y1="0" y2={H} stroke={col} strokeWidth={sw} />;
    else if (d.type === 'buy') shape = <Polygon fill={col} points={`${a.x},${a.y} ${a.x - 7},${a.y + 14} ${a.x + 7},${a.y + 14}`} />;
    else if (d.type === 'sell') shape = <Polygon fill={col} points={`${a.x},${a.y} ${a.x - 7},${a.y - 14} ${a.x + 7},${a.y - 14}`} />;
    else if (d.type === 'trend') shape = <Line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={col} strokeWidth={sw} />;
    else if (d.type === 'ray') { const f = farPoint(a, b); shape = <Line x1={a.x} y1={a.y} x2={f.x} y2={f.y} stroke={col} strokeWidth={sw} />; }
    else if (d.type === 'rect') shape = <Rect x={Math.min(a.x, b.x)} y={Math.min(a.y, b.y)} width={Math.abs(b.x - a.x)} height={Math.abs(b.y - a.y)} fill={col} fillOpacity="0.15" stroke={col} strokeWidth={sw} />;
    else if (d.type === 'fib') {
      const xl = Math.min(a.x, b.x);
      shape = FIB.map((f) => {
        const pr = d.p2.p + (d.p1.p - d.p2.p) * f, yy = y(pr);
        return (<G key={f}><Line x1={xl} x2={W} y1={yy} y2={yy} stroke={col} strokeWidth={isSel ? 1.8 : 1} strokeOpacity={f === 0 || f === 1 ? 1 : 0.7} />
          <SText x={xl + 3} y={yy - 3} fill={col} fontSize="9">{f} ({pr.toFixed(2)})</SText></G>);
      });
    }
    return <G key={d.id}>{shape}{handles}</G>;
  };

  const ptsOf = (arr) => { const out = []; for (let i = i0; i <= i1; i++) if (arr[i] != null) out.push(`${x(i)},${y(arr[i])}`); return out.join(' '); };
  const stepBars = Math.max(1, Math.round(80 / step));
  const timeLabels = [];
  for (let i = Math.ceil(Math.max(0, idxStart) / stepBars) * stepBars; i <= Math.min(n - 1, idxEnd); i += stepBars) timeLabels.push(i);

  const measInfo = meas && meas.a && meas.b ? (() => {
    const dp = meas.b.p - meas.a.p, nb = Math.round(Math.abs(T.toIdx(meas.b.t) - T.toIdx(meas.a.t)));
    return `Δ ${dp >= 0 ? '+' : ''}${dp.toFixed(2)} (${((dp / meas.a.p) * 100).toFixed(2)}%) · ${nb} bars`;
  })() : '';

  const hintTool = pending ? 'Tap the 2nd point' : tool !== 'cursor' ? 'Tap the chart to place' : 'Drag = move · Pinch = zoom · Tap a drawing to select';
  const svd = sel ? drawings.find((d) => d.id === sel) : null;
  const kv = an.stoch.k[n - 1], dv = an.stoch.d[n - 1];
  const sy = (v) => SH - 8 - (v / 100) * (SH - 16);

  if (upd && upd.required !== false) return <UpdateScreen info={upd} />;

  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" backgroundColor="#0b0e14" />
      <Text style={s.title}>{symbol === 'BTCUSD' ? 'BTC/USD' : 'XAU/USD'} {tf}  {last ? last.toFixed(2) : '...'}  <Text style={{ color: an.bias === 'Bullish' ? '#26a69a' : an.bias === 'Bearish' ? '#ef5350' : '#aaa' }}>{an.bias}</Text></Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.bar}>
        {SYMBOLS.map((m) => <Btn key={m} label={m === 'BTCUSD' ? 'BTC/USD' : 'XAU/USD'} active={m === symbol} onPress={() => setSymbol(m)} />)}
        <Text style={s.sep}>|</Text>
        {TFS.map((t) => <Btn key={t} label={t} active={t === tf} onPress={() => setTf(t)} />)}
        <Text style={s.sep}>|</Text>
        {IND.map((k) => <Btn key={k} label={k} active={on[k]} onPress={() => setOn({ ...on, [k]: !on[k] })} />)}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.bar}>
        {TOOLS.map(([k, label]) => <Btn key={k} label={label} active={tool === k} onPress={() => pickTool(k)} />)}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.bar}>
        <Btn label="🗑 Delete" active={!!sel} onPress={() => { if (sel) { saveD(drawings.filter((d) => d.id !== sel)); setSel(null); } }} />
        <Btn label="Undo" onPress={() => { saveD(drawings.slice(0, -1)); setSel(null); }} />
        <Btn label="Clear all" onPress={() => { saveD([]); setSel(null); }} />
        {PAL.map((c) => (
          <TouchableOpacity key={c} onPress={() => recolor(c)} style={[s.dot, { backgroundColor: c }, color === c && s.dotOn]} />
        ))}
        <Btn label="Magnet" active={magnet} onPress={() => setMagnet(!magnet)} />
        <Btn label="−" onPress={() => zoom(1.4)} />
        <Btn label="+" onPress={() => zoom(0.7)} />
        <Btn label="Latest" onPress={() => setView({ bars: 100, offset: 0 })} />
        <Btn label="Refresh" onPress={() => setTick((v) => v + 1)} />
      </ScrollView>
      {upd && upd.required === false && <Text style={s.banner} onPress={() => Linking.openURL(RELEASES_PAGE)}>Update {upd.version} available — tap to download</Text>}
      {!!err && <Text style={s.err}>{err}</Text>}

      <View style={{ flex: 1 }} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} {...pan.panHandlers}>
        <View pointerEvents="none">
          <Svg width={size.w} height={size.h}>
            <Defs><ClipPath id="clip"><Rect x="0" y="0" width={W} height={H} /></ClipPath></Defs>
            <Rect x="0" y="0" width={size.w} height={H} fill="#0b0e14" />
            {niceTicks(lo, hi).map((v) => (
              <G key={'g' + v}>
                <Line x1="0" x2={W} y1={y(v)} y2={y(v)} stroke="#1a2030" />
                <SText x={W + 4} y={y(v) + 3} fill="#7b8499" fontSize="9">{v.toFixed(v % 1 ? 1 : 0)}</SText>
              </G>
            ))}
            {timeLabels.map((i) => (
              <G key={'t' + i}>
                <Line x1={x(i)} x2={x(i)} y1="0" y2={H - BOT} stroke="#141a27" />
                <SText x={x(i)} y={H - 4} fill="#7b8499" fontSize="9" textAnchor="middle">{fmtTime(candles[i].time, tf)}</SText>
              </G>
            ))}
            <G clipPath="url(#clip)">
              {candles.slice(i0, i1 + 1).map((c, j) => {
                const i = i0 + j, cx = x(i), up = c.close >= c.open, col = up ? '#26a69a' : '#ef5350', bw = Math.max(1, step * 0.7);
                return (
                  <G key={i}>
                    <Line x1={cx} x2={cx} y1={y(c.high)} y2={y(c.low)} stroke={col} />
                    <Rect x={cx - bw / 2} y={y(Math.max(c.open, c.close))} width={bw} height={Math.max(1, Math.abs(y(c.open) - y(c.close)))} fill={col} />
                  </G>
                );
              })}
              {on.EMA && <Polyline points={ptsOf(an.ema20)} stroke="#42a5f5" strokeWidth="1.2" fill="none" />}
              {on.EMA && <Polyline points={ptsOf(an.ema50)} stroke="#ffa726" strokeWidth="1.2" fill="none" />}
              {on['S/R'] && an.levels.map((l, i) => {
                const col = l.kind === 'R' ? '#FF4040' : '#40FF40';
                return (<G key={'l' + i}><Line x1="0" x2={W} y1={y(l.price)} y2={y(l.price)} stroke={col} strokeDasharray="4,3" />
                  <SText x="4" y={y(l.price) - 3} fill={col} fontSize="9">{l.kind} {l.price.toFixed(1)}</SText></G>);
              })}
              {on.Trend && an.trends.map((t) => {
                const a = { x: X(t.t1), y: y(t.p1) }, b = { x: X(t.t2), y: y(t.p2) }, f = farPoint(a, b);
                return <Line key={t.id} x1={a.x} y1={a.y} x2={f.x} y2={f.y} stroke={t.color} strokeWidth="1.3" />;
              })}
              {on.Cross && an.arrows.map((a, i) => {
                const cx = X(a.t), cy = y(a.price), u = a.dir === 'up';
                return <Polygon key={'a' + i} fill={u ? '#00E676' : '#FF1744'} points={u ? `${cx},${cy - 7} ${cx - 5},${cy + 3} ${cx + 5},${cy + 3}` : `${cx},${cy + 7} ${cx - 5},${cy - 3} ${cx + 5},${cy - 3}`} />;
              })}
              {on.Stoch && an.stochSignals.map((sg, i) => {
                const cx = x(sg.i), low = sg.type === 'low', cy = low ? y(sg.price) + 12 : y(sg.price) - 12;
                return <Polygon key={'s' + i} fill={low ? '#00E5FF' : '#FF4081'} points={low ? `${cx},${cy - 6} ${cx - 5},${cy + 4} ${cx + 5},${cy + 4}` : `${cx},${cy + 6} ${cx - 5},${cy - 4} ${cx + 5},${cy - 4}`} />;
              })}
              {drawings.map(renderDrawing)}
              {pending && <Circle cx={X(pending.t)} cy={y(pending.p)} r="5" fill="#fff" />}
              {meas && meas.a && meas.b && (<G>
                <Line x1={X(meas.a.t)} y1={y(meas.a.p)} x2={X(meas.b.t)} y2={y(meas.b.p)} stroke="#fff" strokeDasharray="5,4" />
                <Circle cx={X(meas.a.t)} cy={y(meas.a.p)} r="4" fill="#fff" /><Circle cx={X(meas.b.t)} cy={y(meas.b.p)} r="4" fill="#fff" />
              </G>)}
              {cross && (<G>
                <Line x1="0" x2={W} y1={y(cross.p)} y2={y(cross.p)} stroke="#aaa" strokeDasharray="2,3" />
                <Line x1={x(cross.i)} x2={x(cross.i)} y1="0" y2={H} stroke="#aaa" strokeDasharray="2,3" />
              </G>)}
              {last != null && <Line x1="0" x2={W} y1={y(last)} y2={y(last)} stroke="#FFD700" strokeOpacity="0.5" strokeDasharray="1,3" />}
            </G>
            {last != null && (<G>
              <Rect x={W + 1} y={y(last) - 7} width={PAD_R - 2} height="14" fill="#FFD700" />
              <SText x={W + 4} y={y(last) + 3} fill="#000" fontSize="9" fontWeight="bold">{last.toFixed(2)}</SText>
            </G>)}
            {cross && (<SText x="6" y="12" fill="#ddd" fontSize="11">{cross.p.toFixed(2)}  {fmtTime(T.toTime(cross.i), tf)}</SText>)}
          </Svg>
        </View>
      </View>

      {on.Stoch && n > 0 && (
        <View pointerEvents="none">
          <Svg width={size.w} height={SH}>
            <Defs><ClipPath id="clip2"><Rect x="0" y="0" width={W} height={SH} /></ClipPath></Defs>
            <Rect x="0" y="0" width={size.w} height={SH} fill="#0b0e14" />
            <Rect x="0" y={sy(100)} width={W} height={sy(98) - sy(100)} fill="#FF4081" fillOpacity="0.15" />
            <Rect x="0" y={sy(2)} width={W} height={sy(0) - sy(2)} fill="#00E5FF" fillOpacity="0.15" />
            <Line x1="0" x2={W} y1={sy(98)} y2={sy(98)} stroke="#FF4081" strokeDasharray="3,3" />
            <Line x1="0" x2={W} y1={sy(50)} y2={sy(50)} stroke="#333" />
            <Line x1="0" x2={W} y1={sy(2)} y2={sy(2)} stroke="#00E5FF" strokeDasharray="3,3" />
            <G clipPath="url(#clip2)">
              <Polyline points={ptsOfS(an.stoch.d, i0, i1, x, sy)} stroke="#ffa726" strokeWidth="1.2" fill="none" />
              <Polyline points={ptsOfS(an.stoch.k, i0, i1, x, sy)} stroke="#42a5f5" strokeWidth="1.4" fill="none" />
            </G>
            <SText x={W + 4} y={sy(98) + 3} fill="#FF4081" fontSize="9">98</SText>
            <SText x={W + 4} y={sy(2) + 3} fill="#00E5FF" fontSize="9">2</SText>
            <SText x="6" y="12" fill="#aaa" fontSize="10">Stoch 5,3,3   K {kv == null ? '-' : kv.toFixed(1)}   D {dv == null ? '-' : dv.toFixed(1)}</SText>
          </Svg>
        </View>
      )}
      <Text style={s.hint}>
        {measInfo ? measInfo + '   ' : ''}{svd ? `Selected: ${svd.type}   ` : ''}{an.nearResistance ? `R ${an.nearResistance.price.toFixed(1)}  ` : ''}{an.nearSupport ? `S ${an.nearSupport.price.toFixed(1)}  ` : ''}{an.atr ? `ATR ${an.atr.toFixed(1)}` : ''}
      </Text>
      <Text style={s.hint2}>{hintTool}. Data: {SRC_NAME[src] || '...'} — not your broker's MT5 feed; indicative only, not financial advice. v{VERSION} (build {BUILD})</Text>
    </View>
  );
}

function UpdateScreen({ info }) {
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState(0);
  const [msg, setMsg] = useState('');
  const go = async () => {
    setBusy(true); setMsg(''); setProg(0);
    try { await downloadAndInstall(info, setProg); setMsg('Tap Install in the Android prompt. If nothing appeared, tap Update now again.'); }
    catch (e) { setMsg(`Could not update automatically: ${e.message || e}`); }
    setBusy(false);
  };
  return (
    <View style={[s.root, { justifyContent: 'center', padding: 24 }]}>
      <StatusBar barStyle="light-content" backgroundColor="#0b0e14" />
      <Text style={[s.title, { fontSize: 24 }]}>Update required</Text>
      <Text style={{ color: '#ddd', marginTop: 8 }}>Version {info.version} is available (you have {VERSION}).</Text>
      {!!info.notes && <Text style={{ color: '#888', marginTop: 6 }}>{info.notes}</Text>}
      <TouchableOpacity disabled={busy} onPress={go} style={[s.btn, s.on, { height: 48, marginTop: 24, alignItems: 'center' }]}>
        <Text style={[s.bt, { fontSize: 16 }]}>{busy ? `Downloading… ${Math.round(prog * 100)}%` : 'Update now'}</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={() => Linking.openURL(RELEASES_PAGE)} style={{ marginTop: 16 }}>
        <Text style={{ color: '#42a5f5', textAlign: 'center' }}>Open download page instead</Text>
      </TouchableOpacity>
      {!!msg && <Text style={{ color: '#ffa726', marginTop: 16 }}>{msg}</Text>}
    </View>
  );
}

function ptsOfS(arr, i0, i1, x, sy) {
  const out = [];
  for (let i = i0; i <= i1; i++) if (arr[i] != null) out.push(`${x(i)},${sy(arr[i])}`);
  return out.join(' ');
}

const Btn = ({ label, active, onPress }) => (
  <TouchableOpacity onPress={onPress} style={[s.btn, active && s.on]}><Text style={s.bt}>{label}</Text></TouchableOpacity>
);

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0b0e14', paddingTop: 6 },
  title: { color: '#FFD700', fontSize: 18, fontWeight: '700', marginHorizontal: 12, marginBottom: 4 },
  bar: { flexGrow: 0, marginHorizontal: 6, marginBottom: 4 },
  btn: { backgroundColor: '#161b26', paddingHorizontal: 11, height: 32, justifyContent: 'center', borderRadius: 6, marginHorizontal: 3 },
  on: { backgroundColor: '#8a6d00' },
  bt: { color: '#eee', fontSize: 13 },
  dot: { width: 26, height: 26, borderRadius: 13, alignSelf: 'center', marginHorizontal: 4, borderWidth: 2, borderColor: 'transparent' },
  dotOn: { borderColor: '#fff' },
  sep: { color: '#555', alignSelf: 'center', marginHorizontal: 4 },
  banner: { backgroundColor: '#8a6d00', color: '#fff', padding: 8, marginHorizontal: 12, borderRadius: 6, marginBottom: 4 },
  err: { color: '#ef5350', marginHorizontal: 12, fontSize: 12 },
  hint: { color: '#ccc', marginHorizontal: 12, marginTop: 4, fontSize: 12 },
  hint2: { color: '#666', marginHorizontal: 12, marginVertical: 3, fontSize: 10 },
});

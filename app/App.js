import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, useWindowDimensions, StatusBar, ScrollView } from 'react-native';
import Svg, { Line, Rect, Polygon, Polyline, Text as SText } from 'react-native-svg';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { analyze, fetchCandles } from './analysis';

const TFS = ['M1', 'M5', 'M15', 'H1', 'H4'];
const SHOW = 100; // candles on screen
const IND = ['EMA', 'S/R', 'Trend', 'Cross', 'Stoch'];

export default function App() {
  const { width } = useWindowDimensions();
  const H = 340, SH = 110, PAD_R = 54, W = width - PAD_R;
  const [tf, setTf] = useState('M15');
  const [candles, setCandles] = useState([]);
  const [err, setErr] = useState('');
  const [src, setSrc] = useState('');
  const [on, setOn] = useState({ EMA: true, 'S/R': true, Trend: true, Cross: true, Stoch: true });
  const [tool, setTool] = useState(null); // null | 'hline' | 'trend'
  const [pending, setPending] = useState(null);
  const [mine, setMine] = useState([]); // user drawings {type,price|t1,p1,t2,p2}

  useEffect(() => {
    AsyncStorage.getItem('drawings').then((v) => v && setMine(JSON.parse(v))).catch(() => {});
  }, []);
  const saveMine = (m) => { setMine(m); AsyncStorage.setItem('drawings', JSON.stringify(m)).catch(() => {}); };

  const load = useCallback(async () => {
    try { const r = await fetchCandles(tf); setCandles(r.candles.slice(-SHOW - 60)); setSrc(r.symbol); setErr(''); }
    catch (e) { setErr('Price feed error: ' + (e.message || e)); }
  }, [tf]);
  useEffect(() => { load(); const id = setInterval(load, 30000); return () => clearInterval(id); }, [load]);

  const an = useMemo(() => analyze(candles), [candles]);
  const vis = candles.slice(-SHOW), n = vis.length, off = candles.length - n;
  const lo = n ? Math.min(...vis.map((c) => c.low)) : 0, hi = n ? Math.max(...vis.map((c) => c.high)) : 1;
  const t0 = n ? vis[0].time : 0, tN = n ? vis[n - 1].time : 1;
  const y = (p) => H - ((p - lo) / (hi - lo || 1)) * (H - 20) - 10;
  const price = (py) => lo + ((H - 10 - py) / (H - 20)) * (hi - lo);
  const x = (t) => ((t - t0) / (tN - t0 || 1)) * (W - 8) + 4;
  const time = (px) => t0 + ((px - 4) / (W - 8)) * (tN - t0);
  const line = (a, b, ray) => { // trendline in px, optionally extended to right edge
    const sl = (b.y - a.y) / (b.x - a.x || 1), xe = ray ? W : b.x;
    return [a.x, a.y, xe, b.y + sl * (xe - b.x)];
  };

  const onTap = (e) => {
    if (!tool || !n) return;
    const { locationX: px, locationY: py } = e.nativeEvent;
    const p = +price(py).toFixed(2), t = Math.round(time(px));
    if (tool === 'hline') saveMine([...mine, { type: 'hline', price: p }]);
    else if (!pending) setPending({ t, p });
    else { saveMine([...mine, { type: 'trend', t1: pending.t, p1: pending.p, t2: t, p2: p }]); setPending(null); }
  };

  const last = n ? vis[n - 1].close : null;
  const ptsOf = (arr) => arr.slice(off).map((v, i) => `${x(vis[i].time)},${y(v)}`).join(' ');
  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" />
      <Text style={s.title}>XAUUSD {tf}  {last ? last.toFixed(2) : '...'}  <Text style={{ color: an.bias === 'Bullish' ? '#26a69a' : an.bias === 'Bearish' ? '#ef5350' : '#aaa' }}>{an.bias}</Text></Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.bar}>
        {TFS.map((t) => <Btn key={t} label={t} active={t === tf} onPress={() => setTf(t)} />)}
        <Text style={s.sep}>|</Text>
        {IND.map((k) => <Btn key={k} label={k} active={on[k]} onPress={() => setOn({ ...on, [k]: !on[k] })} />)}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.bar}>
        <Btn label="H-Line" active={tool === 'hline'} onPress={() => { setTool(tool === 'hline' ? null : 'hline'); setPending(null); }} />
        <Btn label={pending ? 'Trend: tap 2nd point' : 'Trendline'} active={tool === 'trend'} onPress={() => { setTool(tool === 'trend' ? null : 'trend'); setPending(null); }} />
        <Btn label="Undo" onPress={() => saveMine(mine.slice(0, -1))} />
        <Btn label="Clear mine" onPress={() => saveMine([])} />
        <Btn label="Refresh" onPress={load} />
      </ScrollView>
      {!!err && <Text style={s.err}>{err}</Text>}
      <View onStartShouldSetResponder={() => !!tool} onResponderRelease={onTap}>
        <Svg width={width} height={H}>
          <Rect x="0" y="0" width={width} height={H} fill="#0b0e14" />
          {vis.map((c, i) => {
            const cx = x(c.time), up = c.close >= c.open, col = up ? '#26a69a' : '#ef5350';
            return (
              <React.Fragment key={i}>
                <Line x1={cx} x2={cx} y1={y(c.high)} y2={y(c.low)} stroke={col} />
                <Rect x={cx - 1.5} y={y(Math.max(c.open, c.close))} width="3" height={Math.max(1, Math.abs(y(c.open) - y(c.close)))} fill={col} />
              </React.Fragment>
            );
          })}
          {n > 0 && on.EMA && <Polyline points={ptsOf(an.ema20)} stroke="#42a5f5" strokeWidth="1.2" fill="none" />}
          {n > 0 && on.EMA && <Polyline points={ptsOf(an.ema50)} stroke="#ffa726" strokeWidth="1.2" fill="none" />}
          {on['S/R'] && an.levels.map((l, i) => (
            <React.Fragment key={'l' + i}>
              <Line x1="0" x2={W} y1={y(l.price)} y2={y(l.price)} stroke={l.kind === 'R' ? '#FF4040' : '#40FF40'} strokeDasharray="4,3" />
              <SText x={W + 3} y={y(l.price) + 3} fill={l.kind === 'R' ? '#FF4040' : '#40FF40'} fontSize="9">{l.kind} {l.price.toFixed(1)}</SText>
            </React.Fragment>
          ))}
          {on.Trend && an.trends.map((t) => {
            const [a, b, c, d] = line({ x: x(t.t1), y: y(t.p1) }, { x: x(t.t2), y: y(t.p2) }, t.ray);
            return <Line key={t.id} x1={a} y1={b} x2={c} y2={d} stroke={t.color} strokeWidth="1.5" />;
          })}
          {on.Cross && an.arrows.filter((a) => a.t >= t0).map((a, i) => {
            const cx = x(a.t), cy = y(a.price), u = a.dir === 'up';
            return <Polygon key={'a' + i} fill={u ? '#00E676' : '#FF1744'} points={u ? `${cx},${cy - 7} ${cx - 5},${cy + 3} ${cx + 5},${cy + 3}` : `${cx},${cy + 7} ${cx - 5},${cy - 3} ${cx + 5},${cy - 3}`} />;
          })}
          {on.Stoch && an.stochSignals.filter((g) => g.t >= t0).map((g, i) => {
            const cx = x(g.t), lowSig = g.type === 'low', cy = lowSig ? y(g.price) + 12 : y(g.price) - 12;
            return <Polygon key={'s' + i} fill={lowSig ? '#00E5FF' : '#FF4081'} points={lowSig ? `${cx},${cy - 6} ${cx - 5},${cy + 4} ${cx + 5},${cy + 4}` : `${cx},${cy + 6} ${cx - 5},${cy - 4} ${cx + 5},${cy - 4}`} />;
          })}
          {mine.map((d, i) => d.type === 'hline' ? (
            <React.Fragment key={'m' + i}>
              <Line x1="0" x2={W} y1={y(d.price)} y2={y(d.price)} stroke="#FFD700" />
              <SText x={W + 3} y={y(d.price) + 3} fill="#FFD700" fontSize="9">{d.price.toFixed(1)}</SText>
            </React.Fragment>
          ) : (() => {
            const [a, b, c, e] = line({ x: x(d.t1), y: y(d.p1) }, { x: x(d.t2), y: y(d.p2) }, true);
            return <Line key={'m' + i} x1={a} y1={b} x2={c} y2={e} stroke="#FFD700" strokeWidth="1.5" />;
          })())}
          {pending && <Line x1={x(pending.t) - 6} x2={x(pending.t) + 6} y1={y(pending.p)} y2={y(pending.p)} stroke="#fff" />}
        </Svg>
      </View>
      {on.Stoch && n > 0 && (() => {
        const sy = (v) => SH - 8 - (v / 100) * (SH - 16);
        const pts = (arr) => arr.slice(off).map((v, i) => (v == null ? null : `${x(vis[i].time)},${sy(v)}`)).filter(Boolean).join(' ');
        const kv = an.stoch.k[an.stoch.k.length - 1], dv = an.stoch.d[an.stoch.d.length - 1];
        return (
          <Svg width={width} height={SH}>
            <Rect x="0" y="0" width={width} height={SH} fill="#0b0e14" />
            <Rect x="0" y={sy(100)} width={W} height={sy(98) - sy(100) + 0.5} fill="#FF408122" />
            <Rect x="0" y={sy(2)} width={W} height={sy(0) - sy(2)} fill="#00E5FF22" />
            <Line x1="0" x2={W} y1={sy(98)} y2={sy(98)} stroke="#FF4081" strokeDasharray="3,3" />
            <Line x1="0" x2={W} y1={sy(50)} y2={sy(50)} stroke="#333" />
            <Line x1="0" x2={W} y1={sy(2)} y2={sy(2)} stroke="#00E5FF" strokeDasharray="3,3" />
            <Polyline points={pts(an.stoch.d)} stroke="#ffa726" strokeWidth="1.2" fill="none" />
            <Polyline points={pts(an.stoch.k)} stroke="#42a5f5" strokeWidth="1.4" fill="none" />
            <SText x={W + 3} y={sy(98) + 3} fill="#FF4081" fontSize="9">98</SText>
            <SText x={W + 3} y={sy(2) + 3} fill="#00E5FF" fontSize="9">2</SText>
            <SText x="6" y="12" fill="#aaa" fontSize="10">Stoch 5,3,3  K {kv == null ? '-' : kv.toFixed(1)}  D {dv == null ? '-' : dv.toFixed(1)}</SText>
          </Svg>
        );
      })()}
      <Text style={s.hint}>
        {an.nearResistance ? `Resistance ${an.nearResistance.price.toFixed(1)}  ` : ''}
        {an.nearSupport ? `Support ${an.nearSupport.price.toFixed(1)}  ` : ''}
        {an.atr ? `ATR ${an.atr.toFixed(1)}` : ''}
      </Text>
      <Text style={s.hint2}>Data: {src === 'GC=F' ? 'gold futures (GC=F, runs above spot)' : src === 'XAUUSD=X' ? 'spot gold' : src === 'PAXG' ? 'PAXG gold token via Binance (tracks spot)' : '...'}, not your broker's MT5 feed. Analysis is indicative, not financial advice.</Text>
    </View>
  );
}

const Btn = ({ label, active, onPress }) => (
  <TouchableOpacity onPress={onPress} style={[s.btn, active && s.on]}><Text style={s.bt}>{label}</Text></TouchableOpacity>
);

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0b0e14', paddingTop: 40 },
  title: { color: '#FFD700', fontSize: 18, fontWeight: '700', marginHorizontal: 12, marginBottom: 6 },
  bar: { flexGrow: 0, marginHorizontal: 6, marginBottom: 6 },
  btn: { backgroundColor: '#161b26', paddingHorizontal: 12, height: 34, justifyContent: 'center', borderRadius: 6, marginHorizontal: 3 },
  on: { backgroundColor: '#8a6d00' },
  bt: { color: '#eee' },
  sep: { color: '#555', alignSelf: 'center', marginHorizontal: 4 },
  err: { color: '#ef5350', marginHorizontal: 12 },
  hint: { color: '#ccc', marginHorizontal: 12, marginTop: 8 },
  hint2: { color: '#666', marginHorizontal: 12, marginTop: 4, fontSize: 11 },
});

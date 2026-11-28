import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, useWindowDimensions, StatusBar } from 'react-native';
import Svg, { Line, Rect, Polygon, Text as SText } from 'react-native-svg';
import AsyncStorage from '@react-native-async-storage/async-storage';

const TFS = ['M5', 'M15', 'H1', 'H4'];
const hex = (c) => '#' + (c || 'FFD700');

// Parse EA command strings ("HLINE|name|price|color|...") into drawables.
export function parseCmds(cmds) {
  return cmds.map((c) => c.split('|')).filter((p) => p[0] !== 'CLEAR').map((p) => {
    const [k, name] = p;
    if (k === 'HLINE') return { k, name, price: +p[2], color: hex(p[3]), label: p[6] || '' };
    if (k === 'TREND') return { k, name, t1: +p[2], p1: +p[3], t2: +p[4], p2: +p[5], color: hex(p[6]), ray: p[8] === '1' };
    if (k === 'ARROW') return { k, name, t: +p[2], price: +p[3], dir: p[4], color: hex(p[5]) };
    if (k === 'TEXT') return { k, name, t: +p[2], price: +p[3], text: p[4], color: hex(p[5]) };
    return null;
  }).filter(Boolean);
}

export default function App() {
  const { width } = useWindowDimensions();
  const H = 420, PAD_R = 54;
  const [url, setUrl] = useState('http://192.168.1.10:8765');
  const [token, setToken] = useState('');
  const [tf, setTf] = useState('M15');
  const [data, setData] = useState(null);
  const [mine, setMine] = useState([]); // user-drawn HLINE cmds
  const [err, setErr] = useState('');
  const [drawMode, setDrawMode] = useState(false);

  useEffect(() => {
    AsyncStorage.multiGet(['url', 'token']).then((r) => {
      if (r[0][1]) setUrl(r[0][1]);
      if (r[1][1]) setToken(r[1][1]);
    }).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${url}/overlay?symbol=XAUUSD&tf=${tf}&bars=120`, { headers: { 'X-Token': token } });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || res.status);
      setData(j); setErr('');
      AsyncStorage.multiSet([['url', url], ['token', token]]).catch(() => {});
    } catch (e) { setErr(String(e.message || e)); }
  }, [url, token, tf]);

  useEffect(() => { load(); const id = setInterval(load, 10000); return () => clearInterval(id); }, [load]);

  const candles = data ? data.candles : [];
  const draws = data ? parseCmds([...data.cmds, ...mine]) : [];
  const W = width - PAD_R, n = candles.length;
  const lo = n ? Math.min(...candles.map((c) => c.low)) : 0;
  const hi = n ? Math.max(...candles.map((c) => c.high)) : 1;
  const y = (p) => H - ((p - lo) / (hi - lo || 1)) * (H - 20) - 10;
  const price = (py) => lo + ((H - 10 - py) / (H - 20)) * (hi - lo);
  const t0 = n ? candles[0].time : 0, tN = n ? candles[n - 1].time : 1;
  const x = (t) => ((t - t0) / (tN - t0 || 1)) * (W - 8) + 4;

  const onTap = async (e) => {
    if (!drawMode || !n) return;
    const p = price(e.nativeEvent.locationY).toFixed(2);
    const cmd = `HLINE|m${Date.now()}|${p}|FFD700|1|2|Mine`;
    setMine((m) => [...m, cmd]); // draw on the phone...
    try { // ...and on the MT5 chart
      await fetch(`${url}/draw`, { method: 'POST', headers: { 'X-Token': token }, body: JSON.stringify({ cmds: [cmd] }) });
    } catch (_) { setErr('Could not push line to MT5'); }
  };

  const last = n ? candles[n - 1].close : null;
  return (
    <View style={s.root}>
      <StatusBar barStyle="light-content" />
      <Text style={s.title}>XAUUSD {tf} {last ? last.toFixed(2) : ''}</Text>
      <View style={s.row}>
        <TextInput style={[s.in, { flex: 2 }]} value={url} onChangeText={setUrl} autoCapitalize="none" placeholder="http://PC-IP:8765" placeholderTextColor="#666" />
        <TextInput style={[s.in, { flex: 1 }]} value={token} onChangeText={setToken} autoCapitalize="none" secureTextEntry placeholder="token" placeholderTextColor="#666" />
      </View>
      <View style={s.row}>
        {TFS.map((t) => (
          <TouchableOpacity key={t} onPress={() => setTf(t)} style={[s.btn, t === tf && s.on]}><Text style={s.bt}>{t}</Text></TouchableOpacity>
        ))}
        <TouchableOpacity onPress={() => setDrawMode(!drawMode)} style={[s.btn, drawMode && s.on]}><Text style={s.bt}>Line</Text></TouchableOpacity>
        <TouchableOpacity onPress={() => setMine([])} style={s.btn}><Text style={s.bt}>Clear</Text></TouchableOpacity>
      </View>
      {!!err && <Text style={s.err}>{err}</Text>}
      <View onStartShouldSetResponder={() => drawMode} onResponderRelease={onTap}>
        <Svg width={width} height={H}>
          <Rect x="0" y="0" width={width} height={H} fill="#0b0e14" />
          {candles.map((c, i) => {
            const cx = x(c.time), up = c.close >= c.open, col = up ? '#26a69a' : '#ef5350';
            return (
              <React.Fragment key={i}>
                <Line x1={cx} x2={cx} y1={y(c.high)} y2={y(c.low)} stroke={col} strokeWidth="1" />
                <Rect x={cx - 1.5} y={y(Math.max(c.open, c.close))} width="3" height={Math.max(1, Math.abs(y(c.open) - y(c.close)))} fill={col} />
              </React.Fragment>
            );
          })}
          {draws.map((d, i) => {
            if (d.k === 'HLINE') return (
              <React.Fragment key={i}>
                <Line x1="0" x2={W} y1={y(d.price)} y2={y(d.price)} stroke={d.color} strokeWidth="1" strokeDasharray="4,3" />
                <SText x={W + 3} y={y(d.price) + 3} fill={d.color} fontSize="9">{d.price.toFixed(1)}</SText>
              </React.Fragment>);
            if (d.k === 'TREND') {
              const x1 = x(d.t1), y1 = y(d.p1), x2 = x(d.t2), y2 = y(d.p2);
              const sl = (y2 - y1) / (x2 - x1 || 1), xe = d.ray ? W : x2;
              return <Line key={i} x1={x1} y1={y1} x2={xe} y2={y2 + sl * (xe - x2)} stroke={d.color} strokeWidth="1.5" />;
            }
            if (d.k === 'ARROW') {
              const cx = x(d.t), cy = y(d.price), u = d.dir === 'up';
              return <Polygon key={i} fill={d.color} points={u ? `${cx},${cy - 7} ${cx - 5},${cy + 3} ${cx + 5},${cy + 3}` : `${cx},${cy + 7} ${cx - 5},${cy - 3} ${cx + 5},${cy - 3}`} />;
            }
            return null;
          })}
        </Svg>
      </View>
      <Text style={s.hint}>{drawMode ? 'Tap the chart to place a line (also drawn on MT5).' : 'Auto overlays refresh every 10s from MT5.'}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0b0e14', paddingTop: 40 },
  title: { color: '#FFD700', fontSize: 18, fontWeight: '700', marginHorizontal: 12, marginBottom: 6 },
  row: { flexDirection: 'row', marginHorizontal: 8, marginBottom: 6 },
  in: { backgroundColor: '#161b26', color: '#ddd', marginHorizontal: 4, paddingHorizontal: 8, height: 36, borderRadius: 6 },
  btn: { backgroundColor: '#161b26', paddingHorizontal: 12, height: 34, justifyContent: 'center', borderRadius: 6, marginHorizontal: 3 },
  on: { backgroundColor: '#8a6d00' },
  bt: { color: '#eee' },
  err: { color: '#ef5350', marginHorizontal: 12 },
  hint: { color: '#888', margin: 12 },
});

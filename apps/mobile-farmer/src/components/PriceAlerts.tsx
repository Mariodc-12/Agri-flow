import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;
const say = (m: string) => (Platform.OS === 'web' ? alert(m) : Alert.alert('Price alerts', m));

interface AlertRow { id: string; crop: string; direction: 'BELOW' | 'ABOVE'; target: number; active: boolean }

/** Set "tell me when" alerts. Each alert fires once, then switches off. */
export default function PriceAlerts() {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<AlertRow[]>([]);
  const [crop, setCrop] = useState('');
  const [direction, setDirection] = useState<'BELOW' | 'ABOVE'>('BELOW');
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/alerts/mine`);
      if (res.ok) setRows(await res.json());
    } catch { /* ignore */ }
  }, []);
  useEffect(() => { if (open) void load(); }, [open, load]);

  const add = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE_URL}/alerts`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ crop, direction, target: Number(target) }) });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        return say(typeof d.message === 'string' ? d.message : 'Could not save the alert.');
      }
      setCrop(''); setTarget('');
      await load();
    } finally { setBusy(false); }
  };

  const remove = async (id: string) => {
    await fetch(`${API_BASE_URL}/alerts/${id}`, { method: 'DELETE' }).catch(() => undefined);
    await load();
  };

  if (!open) {
    return (
      <TouchableOpacity style={styles.toggle} onPress={() => setOpen(true)} activeOpacity={0.8}>
        <Text style={styles.toggleText}>🔔 Price alerts</Text>
        <Text style={styles.toggleSub}>Get told when a crop gets cheap or expensive</Text>
      </TouchableOpacity>
    );
  }
  return (
    <View style={styles.box}>
      <View style={styles.head}>
        <Text style={styles.title}>🔔 Price alerts</Text>
        <TouchableOpacity onPress={() => setOpen(false)}><Text style={styles.close}>Hide</Text></TouchableOpacity>
      </View>
      <Text style={styles.help}>Below: a listing at or under your price appears. Above: the average asking price reaches your price. You get a notification once.</Text>
      <TextInput style={styles.input} placeholder="Crop, e.g. Maize" placeholderTextColor="#94A3B8" value={crop} onChangeText={setCrop} />
      <View style={styles.row}>
        {(['BELOW', 'ABOVE'] as const).map((d) => (
          <TouchableOpacity key={d} style={[styles.chip, direction === d && styles.chipOn]} onPress={() => setDirection(d)}>
            <Text style={[styles.chipText, direction === d && styles.chipTextOn]}>{d === 'BELOW' ? 'Goes below' : 'Goes above'}</Text>
          </TouchableOpacity>
        ))}
        <TextInput style={[styles.input, { flex: 1, marginTop: 0 }]} placeholder="₦ price" placeholderTextColor="#94A3B8" keyboardType="numeric" value={target} onChangeText={setTarget} />
      </View>
      <TouchableOpacity style={styles.btn} onPress={add} disabled={busy || crop.trim().length < 2 || !target} activeOpacity={0.8}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Add alert</Text>}
      </TouchableOpacity>
      {rows.map((r) => (
        <View key={r.id} style={styles.item}>
          <Text style={styles.itemText}>
            {r.crop} {r.direction === 'BELOW' ? 'below' : 'above'} ₦{Math.round(r.target).toLocaleString('en-NG')}
            <Text style={styles.itemState}>{r.active ? '  · watching' : '  · sent'}</Text>
          </Text>
          <TouchableOpacity onPress={() => remove(r.id)} accessibilityLabel="Delete alert"><Text style={styles.del}>✕</Text></TouchableOpacity>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  toggle: { marginHorizontal: 20, marginBottom: 12, padding: 14, borderRadius: 14, backgroundColor: '#fff', borderWidth: 1, borderColor: '#DCE5DF' },
  toggleText: { fontWeight: '800', color: '#1B4D3E', fontSize: 15 },
  toggleSub: { color: '#586B62', fontSize: 12, marginTop: 2 },
  box: { marginHorizontal: 20, marginBottom: 12, padding: 14, borderRadius: 14, backgroundColor: '#fff', borderWidth: 1, borderColor: '#DCE5DF' },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontWeight: '800', color: '#1B4D3E', fontSize: 15 },
  close: { color: '#586B62', fontWeight: '700' },
  help: { color: '#586B62', fontSize: 12, marginTop: 6, lineHeight: 17 },
  input: { marginTop: 10, borderWidth: 1, borderColor: '#CBD5D0', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, color: '#12271F', backgroundColor: '#fff' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10, alignItems: 'center' },
  chip: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10, backgroundColor: '#F4F7F5', borderWidth: 1, borderColor: '#DCE5DF' },
  chipOn: { backgroundColor: '#236B4C', borderColor: '#236B4C' },
  chipText: { color: '#334155', fontWeight: '700', fontSize: 13 },
  chipTextOn: { color: '#fff' },
  btn: { marginTop: 10, backgroundColor: '#236B4C', paddingVertical: 11, borderRadius: 12, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  item: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderTopWidth: 1, borderTopColor: '#F0F4F1', marginTop: 8 },
  itemText: { color: '#12271F', fontWeight: '600', fontSize: 14, flex: 1 },
  itemState: { color: '#586B62', fontWeight: '500', fontSize: 12 },
  del: { color: '#B91C1C', fontSize: 16, paddingHorizontal: 8 },
});

import React, { useState } from 'react';
import { ActivityIndicator, Alert, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;

/** Propose a different price on a pending offer; the other person then accepts, counters or declines. */
export default function CounterOffer({ dealId, asking, onDone }: { dealId: string; asking: number; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const send = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE_URL}/products/transactions/${dealId}/counter`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: Number(text.replace(/[^0-9.]/g, '')) }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = typeof d.message === 'string' ? d.message : 'Could not send your price.';
        return Platform.OS === 'web' ? alert(msg) : Alert.alert('Counter offer', msg);
      }
      setOpen(false); setText('');
      onDone();
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <TouchableOpacity style={styles.btn} onPress={() => setOpen(true)} activeOpacity={0.8}>
        <Text style={styles.btnText}>Counter</Text>
      </TouchableOpacity>
    );
  }
  return (
    <View style={styles.row}>
      <TextInput style={styles.input} value={text} onChangeText={setText} keyboardType="numeric" placeholder={`Max ₦${Math.round(asking).toLocaleString('en-NG')}`} placeholderTextColor="#94A3B8" autoFocus />
      <TouchableOpacity style={styles.go} onPress={send} disabled={busy || !text} activeOpacity={0.8}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.goText}>Send price</Text>}
      </TouchableOpacity>
      <TouchableOpacity onPress={() => setOpen(false)}><Text style={styles.x}>✕</Text></TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  btn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: '#1B4D3E', backgroundColor: '#fff' },
  btnText: { color: '#1B4D3E', fontWeight: '700', fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  input: { flex: 1, minWidth: 110, borderWidth: 1, borderColor: '#CBD5D0', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, backgroundColor: '#fff', color: '#12271F' },
  go: { backgroundColor: '#1B4D3E', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10 },
  goText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  x: { fontSize: 16, color: '#64748B', paddingHorizontal: 4 },
});

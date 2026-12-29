import React, { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;
const naira = (n: number) => `₦${Math.round(n).toLocaleString('en-NG')}`;
const fmt = (d: string) => new Date(d).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const MAX: Record<string, number> = { hour: 24, day: 60, week: 12 };

interface Props { item: any | null; onClose: () => void; onBooked: () => void }

/** Renter picks a start date and how many hours, days or weeks. The owner then approves or declines. */
export default function BookingModal({ item, onClose, onBooked }: Props) {
  const [start, setStart] = useState('');
  const [units, setUnits] = useState('1');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [taken, setTaken] = useState<{ startDate: string; endDate: string }[]>([]);

  useEffect(() => {
    if (!item) return;
    setStart(''); setUnits('1'); setNote(''); setError('');
    fetch(`${API_BASE_URL}/bookings/equipment/${item.id}/busy`).then((r) => r.json()).then((d) => setTaken(Array.isArray(d) ? d : [])).catch(() => setTaken([]));
  }, [item]);

  if (!item) return null;
  const n = Math.floor(Number(units));
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(start) && n >= 1 && n <= (MAX[item.rateUnit] ?? 30);
  const total = valid ? item.rentalRate * n : 0;

  const send = async () => {
    setBusy(true); setError('');
    try {
      const res = await fetch(`${API_BASE_URL}/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ equipmentId: item.id, startDate: start, units: n, note }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setError(typeof d.message === 'string' ? d.message : 'Could not send your request.'); return; }
      onBooked();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.back} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.card}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={styles.title}>Book {item.name}</Text>
            <Text style={styles.sub}>{naira(item.rentalRate)} per {item.rateUnit}. The owner approves your request, then you agree pickup and payment directly with them. AgriFlow does not hold rental payments.</Text>
            {taken.length > 0 && (
              <View style={styles.taken}>
                <Text style={styles.takenTitle}>Already booked</Text>
                {taken.map((t, i) => <Text key={i} style={styles.takenText}>{fmt(t.startDate)} to {fmt(t.endDate)}</Text>)}
              </View>
            )}
            <Text style={styles.label}>Start date</Text>
            <TextInput style={styles.input} value={start} onChangeText={setStart} placeholder="YYYY-MM-DD" placeholderTextColor="#94A3B8" maxLength={10} />
            <Text style={styles.label}>How many {item.rateUnit}s?</Text>
            <TextInput style={styles.input} value={units} onChangeText={setUnits} keyboardType="number-pad" maxLength={3} />
            <Text style={styles.label}>Note for the owner (optional)</Text>
            <TextInput style={[styles.input, { minHeight: 60, textAlignVertical: 'top' }]} value={note} onChangeText={setNote} multiline maxLength={300} placeholder="Where it will be used, pickup time…" placeholderTextColor="#94A3B8" />
            {valid && <Text style={styles.total}>Estimated cost: {naira(total)}</Text>}
            {!!error && <Text style={styles.err}>{error}</Text>}
            <View style={styles.row}>
              <TouchableOpacity style={styles.cancel} onPress={onClose} disabled={busy}><Text style={styles.cancelText}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={[styles.send, !valid && { opacity: 0.5 }]} onPress={send} disabled={!valid || busy} activeOpacity={0.8}>
                {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.sendText}>Send request</Text>}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  back: { flex: 1, backgroundColor: 'rgba(16,32,24,0.45)', justifyContent: 'center', padding: 20 },
  card: { backgroundColor: '#fff', borderRadius: 18, padding: 20, maxHeight: '90%' },
  title: { fontSize: 18, fontWeight: '800', color: '#12271F' },
  sub: { marginTop: 6, fontSize: 13, color: '#52665E', lineHeight: 19 },
  taken: { marginTop: 12, padding: 10, borderRadius: 10, backgroundColor: '#FFF7E6' },
  takenTitle: { fontSize: 12, fontWeight: '800', color: '#92400E' },
  takenText: { fontSize: 12.5, color: '#92400E', marginTop: 2 },
  label: { marginTop: 14, fontSize: 12, fontWeight: '700', color: '#3F5249' },
  input: { marginTop: 6, borderWidth: 1, borderColor: '#CBD5D0', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, fontSize: 16, color: '#12271F' },
  total: { marginTop: 14, fontSize: 16, fontWeight: '800', color: '#1B4D3E' },
  err: { marginTop: 10, fontSize: 13, color: '#B91C1C' },
  row: { flexDirection: 'row', gap: 10, marginTop: 18 },
  cancel: { flex: 1, paddingVertical: 13, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: '#CBD5D0' },
  cancelText: { fontWeight: '700', color: '#3F5249' },
  send: { flex: 1.4, paddingVertical: 13, borderRadius: 12, alignItems: 'center', backgroundColor: '#1B4D3E' },
  sendText: { color: '#fff', fontWeight: '800' },
});

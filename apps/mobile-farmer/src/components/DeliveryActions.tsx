import React, { useState } from 'react';
import { ActivityIndicator, Alert, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;
const AUTO_DAYS = 5;
const fmt = (d: string) => new Date(d).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' });
const say = (t: string, m: string) => (Platform.OS === 'web' ? alert(`${t}\n${m}`) : Alert.alert(t, m));

interface Props {
  deal: any;
  isFarmer: boolean;
  onChanged: () => void;
}

/** Delivery steps on a paid deal: seller sets a date and marks delivered; buyer sees the timeline. */
export default function DeliveryActions({ deal, isFarmer, onChanged }: Props) {
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const post = async (path: string, body?: any, label?: string) => {
    setBusy(label ?? path);
    try {
      const res = await fetch(`${API_BASE_URL}/products/transactions/${deal.id}/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body ?? {}),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return say('Delivery', typeof d.message === 'string' ? d.message : 'Something went wrong.');
      onChanged();
    } finally {
      setBusy(null);
    }
  };

  const markDelivered = () => {
    const go = () => post('mark-delivered', {}, 'ship');
    if (Platform.OS === 'web') { if (window.confirm('Mark this deal as delivered? The buyer will be asked to confirm.')) go(); }
    else Alert.alert('Mark as delivered?', 'The buyer will be asked to confirm.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Yes, delivered', onPress: go }]);
  };

  if (deal.shippedAt) {
    return (
      <View style={styles.box}>
        <Text style={styles.line}>📦 Delivered on {fmt(deal.shippedAt)}.</Text>
        <Text style={styles.sub}>
          {isFarmer
            ? `Waiting for the buyer to confirm. It confirms automatically ${AUTO_DAYS} days after delivery.`
            : `Confirm below, or report a problem. It confirms automatically ${AUTO_DAYS} days after delivery.`}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.box}>
      <Text style={styles.line}>
        🚚 {deal.deliveryExpectedAt ? `Expected delivery: ${fmt(deal.deliveryExpectedAt)}` : 'No delivery date set yet'}
      </Text>
      {isFarmer && (
        <>
          <View style={styles.row}>
            <TextInput style={styles.input} placeholder="YYYY-MM-DD" placeholderTextColor="#94A3B8" value={date} onChangeText={setDate} maxLength={10} />
            <TouchableOpacity style={styles.secondary} disabled={!!busy || date.length < 10} onPress={() => post('delivery-date', { date }, 'date')} activeOpacity={0.8}>
              {busy === 'date' ? <ActivityIndicator color="#1B4D3E" /> : <Text style={styles.secondaryText}>Set date</Text>}
            </TouchableOpacity>
          </View>
          <TouchableOpacity style={styles.primary} disabled={!!busy} onPress={markDelivered} activeOpacity={0.8}>
            {busy === 'ship' ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Mark as delivered</Text>}
          </TouchableOpacity>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: '#F4F7F5', borderWidth: 1, borderColor: '#DCE6E0' },
  line: { fontSize: 13.5, fontWeight: '700', color: '#12271F' },
  sub: { marginTop: 4, fontSize: 12.5, color: '#52665E', lineHeight: 18 },
  row: { flexDirection: 'row', gap: 8, marginTop: 10 },
  input: { flex: 1, minWidth: 0, borderWidth: 1, borderColor: '#CBD5D0', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, color: '#12271F', backgroundColor: '#fff' },
  secondary: { borderWidth: 1, borderColor: '#1B4D3E', paddingHorizontal: 14, justifyContent: 'center', borderRadius: 10, backgroundColor: '#fff' },
  secondaryText: { color: '#1B4D3E', fontWeight: '700', fontSize: 13 },
  primary: { marginTop: 10, backgroundColor: '#1B4D3E', paddingVertical: 11, borderRadius: 12, alignItems: 'center' },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});

import React, { useState } from 'react';
import { ActivityIndicator, Alert, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;

interface Props {
  dealId: string;
  sellerName?: string;
  existing: number | null;
  onRated: () => void;
}

const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);

/** Buyer rates the seller once after delivery is confirmed. */
export default function RateSeller({ dealId, sellerName, existing, onRated }: Props) {
  const [value, setValue] = useState(0);
  const [busy, setBusy] = useState(false);

  if (existing) {
    return (
      <View style={styles.box}>
        <Text style={styles.done}>You rated {sellerName || 'this seller'}: <Text style={styles.gold}>{stars(existing)}</Text></Text>
      </View>
    );
  }

  const submit = async () => {
    if (!value) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE_URL}/products/transactions/${dealId}/rate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stars: value }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        const msg = typeof d.message === 'string' ? d.message : 'Could not save your rating.';
        Platform.OS === 'web' ? alert(msg) : Alert.alert('Rating not saved', msg);
        return;
      }
      onRated();
    } catch {
      const msg = 'Network issue while saving your rating.';
      Platform.OS === 'web' ? alert(msg) : Alert.alert('Error', msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.box}>
      <Text style={styles.prompt}>How was your experience with {sellerName || 'the seller'}?</Text>
      <View style={styles.row}>
        {[1, 2, 3, 4, 5].map((n) => (
          <TouchableOpacity key={n} onPress={() => setValue(n)} hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }} accessibilityRole="button" accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`}>
            <Text style={[styles.star, n <= value && styles.starOn]}>★</Text>
          </TouchableOpacity>
        ))}
        <TouchableOpacity style={[styles.submit, !value && styles.submitOff]} onPress={submit} disabled={!value || busy}>
          {busy ? <ActivityIndicator color="white" /> : <Text style={styles.submitText}>Submit</Text>}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: '#F4F7F5' },
  prompt: { fontSize: 12, fontWeight: '700', color: '#172923', marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  star: { fontSize: 30, color: '#CBD5CF' },
  starOn: { color: '#E0A800' },
  submit: { marginLeft: 'auto', backgroundColor: '#236B4C', height: 36, minWidth: 80, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  submitOff: { opacity: 0.4 },
  submitText: { color: 'white', fontWeight: '700', fontSize: 13 },
  done: { fontSize: 12, color: '#52665E', fontWeight: '600' },
  gold: { color: '#E0A800' },
});

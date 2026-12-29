import React, { useState } from 'react';
import { ActivityIndicator, Alert, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;

/** Where AgriFlow sends a seller's payout. */
export default function BankDetailsForm({ user, onSaved }: { user: any; onSaved: (u: any) => void }) {
  const [bankName, setBankName] = useState(user.bankName ?? '');
  const [accountName, setAccountName] = useState(user.bankAccountName ?? '');
  const [accountNumber, setAccountNumber] = useState(user.bankAccountNumber ?? '');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE_URL}/farmer/bank`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bankName, bankAccountName: accountName, bankAccountNumber: accountNumber }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = typeof d.message === 'string' ? d.message : 'Could not save bank details.';
        return Platform.OS === 'web' ? alert(msg) : Alert.alert('Bank details', msg);
      }
      onSaved(d);
      Platform.OS === 'web' ? alert('Bank details saved.') : Alert.alert('Saved', 'Bank details saved.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ marginTop: 28 }}>
      <Text style={styles.label}>Payout bank account</Text>
      <Text style={styles.hint}>Sellers are paid here after the buyer confirms delivery.</Text>
      <TextInput style={styles.input} placeholder="Bank name" placeholderTextColor="#94A3B8" value={bankName} onChangeText={setBankName} />
      <TextInput style={styles.input} placeholder="Account name" placeholderTextColor="#94A3B8" value={accountName} onChangeText={setAccountName} />
      <TextInput style={styles.input} placeholder="Account number (10 digits)" placeholderTextColor="#94A3B8" keyboardType="number-pad" maxLength={10} value={accountNumber} onChangeText={setAccountNumber} />
      <TouchableOpacity style={styles.btn} onPress={save} disabled={busy} activeOpacity={0.8}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Save bank details</Text>}
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 14, fontWeight: '700', color: '#12271F', marginBottom: 4 },
  hint: { fontSize: 12, color: '#64748B', marginBottom: 10 },
  input: { borderWidth: 1, borderColor: '#CBD5D0', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: '#12271F', backgroundColor: '#fff', marginBottom: 10 },
  btn: { backgroundColor: '#1B4D3E', paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});

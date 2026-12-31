import React, { useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;

/** Self-service account deletion: asks for the password, explains what is removed and what is kept. */
export default function DeleteAccount({ onDeleted }: { onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (!password) { setError('Enter your password to confirm.'); return; }
    if (Platform.OS === 'web' && !window.confirm('Delete your AgriFlow account for good? This cannot be undone.')) return;
    setBusy(true); setError('');
    try {
      const res = await fetch(`${API_BASE_URL}/farmer/me`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.message || 'Could not delete your account.'); return; }
      onDeleted();
    } catch {
      setError('Network problem. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <TouchableOpacity onPress={() => setOpen(true)} accessibilityRole="button" style={styles.link}>
        <Text style={styles.linkText}>Delete my account</Text>
      </TouchableOpacity>
    );
  }
  return (
    <View style={styles.box}>
      <Text style={styles.title}>Delete your account</Text>
      <Text style={styles.body}>
        Your name, phone, email, ID details, bank details, photos and listings are removed. Records of past deals are kept
        for accounting, but they will show "Deleted user". You can't delete while a deal, rental, payout or refund is still in progress.
      </Text>
      <TextInput
        style={styles.input} value={password} onChangeText={setPassword} secureTextEntry
        placeholder="Your password" placeholderTextColor="#94A3B8" autoCapitalize="none" accessibilityLabel="Password to confirm deletion"
      />
      {!!error && <Text style={styles.error}>{error}</Text>}
      <TouchableOpacity style={styles.danger} onPress={submit} disabled={busy} accessibilityRole="button">
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.dangerText}>Permanently delete</Text>}
      </TouchableOpacity>
      <TouchableOpacity onPress={() => { setOpen(false); setPassword(''); setError(''); }} style={styles.link}>
        <Text style={styles.linkText}>Cancel</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  link: { alignItems: 'center', paddingVertical: 12 },
  linkText: { color: '#64748B', fontSize: 13, fontWeight: '600', textDecorationLine: 'underline' },
  box: { backgroundColor: '#FEF2F2', borderRadius: 16, borderWidth: 1, borderColor: '#FEE2E2', padding: 16, marginTop: 8, gap: 10 },
  title: { color: '#B91C1C', fontWeight: '800', fontSize: 15 },
  body: { color: '#475569', fontSize: 13, lineHeight: 19 },
  input: { backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0', padding: 12, fontSize: 15 },
  error: { color: '#B91C1C', fontSize: 13 },
  danger: { backgroundColor: '#DC2626', borderRadius: 12, padding: 14, alignItems: 'center' },
  dangerText: { color: '#fff', fontWeight: '800' },
});

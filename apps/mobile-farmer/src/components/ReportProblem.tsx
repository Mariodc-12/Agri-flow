import React, { useState } from 'react';
import { ActivityIndicator, Alert, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;

/** Buyer reports a problem on a paid deal; AgriFlow then reviews it before any money moves. */
export default function ReportProblem({ dealId, onDone }: { dealId: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE_URL}/payments/${dealId}/dispute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        const msg = typeof d.message === 'string' ? d.message : 'Could not send your report.';
        return Platform.OS === 'web' ? alert(msg) : Alert.alert('Report', msg);
      }
      setOpen(false);
      onDone();
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <TouchableOpacity style={styles.link} onPress={() => setOpen(true)} activeOpacity={0.8}>
        <Text style={styles.linkText}>Something wrong? Report a problem</Text>
      </TouchableOpacity>
    );
  }
  return (
    <View style={styles.box}>
      <Text style={styles.text}>Tell us what went wrong. Your money stays held while AgriFlow reviews it.</Text>
      <TextInput style={styles.input} multiline placeholder="e.g. The goods did not arrive" placeholderTextColor="#94A3B8" value={reason} onChangeText={setReason} maxLength={500} />
      <TouchableOpacity style={styles.btn} onPress={submit} disabled={busy || reason.trim().length < 10} activeOpacity={0.8}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Send report</Text>}
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  link: { marginTop: 10, alignItems: 'center', paddingVertical: 6 },
  linkText: { color: '#B45309', fontWeight: '700', fontSize: 13 },
  box: { marginTop: 10, padding: 12, borderRadius: 12, backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: '#FDE68A' },
  text: { fontSize: 13, color: '#78350F', lineHeight: 18 },
  input: { marginTop: 8, minHeight: 70, borderWidth: 1, borderColor: '#E5D9A8', borderRadius: 10, padding: 10, fontSize: 14, color: '#12271F', backgroundColor: '#fff', textAlignVertical: 'top' },
  btn: { marginTop: 10, backgroundColor: '#B45309', paddingVertical: 11, borderRadius: 12, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});

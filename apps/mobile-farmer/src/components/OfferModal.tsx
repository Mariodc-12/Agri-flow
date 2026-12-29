import React, { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

interface Props {
  visible: boolean;
  crop: string;
  asking: number;
  onClose: () => void;
  onSubmit: (amount: number) => Promise<void>;
}

const naira = (n: number) => `₦${Math.round(n).toLocaleString('en-NG')}`;

/** Buyer proposes a price (default: the asking price). The seller can accept, counter or decline. */
export default function OfferModal({ visible, crop, asking, onClose, onSubmit }: Props) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (visible) setText(String(asking)); }, [visible, asking]);

  const amount = Number(text.replace(/[^0-9.]/g, ''));
  const min = Math.ceil(asking * 0.3);
  const valid = Number.isFinite(amount) && amount >= min && amount <= asking;

  const go = async () => {
    setBusy(true);
    try { await onSubmit(amount); } finally { setBusy(false); }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.back} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.card}>
          <Text style={styles.title}>Make an offer for {crop}</Text>
          <Text style={styles.sub}>Asking price: {naira(asking)}. Offer the full price or propose less. The seller can accept, counter or decline. Your money is only held after they accept.</Text>
          <Text style={styles.label}>Your price (₦)</Text>
          <TextInput style={styles.input} value={text} onChangeText={setText} keyboardType="numeric" autoFocus />
          {!valid && <Text style={styles.err}>Enter between {naira(min)} and {naira(asking)}.</Text>}
          <View style={styles.row}>
            <TouchableOpacity style={styles.cancel} onPress={onClose} disabled={busy}><Text style={styles.cancelText}>Cancel</Text></TouchableOpacity>
            <TouchableOpacity style={[styles.send, !valid && { opacity: 0.5 }]} onPress={go} disabled={!valid || busy} activeOpacity={0.8}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.sendText}>Send offer</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  back: { flex: 1, backgroundColor: 'rgba(16,32,24,0.45)', justifyContent: 'center', padding: 20 },
  card: { backgroundColor: '#fff', borderRadius: 18, padding: 20 },
  title: { fontSize: 18, fontWeight: '800', color: '#12271F' },
  sub: { marginTop: 6, fontSize: 13, color: '#52665E', lineHeight: 19 },
  label: { marginTop: 14, fontSize: 12, fontWeight: '700', color: '#3F5249' },
  input: { marginTop: 6, borderWidth: 1, borderColor: '#CBD5D0', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 20, fontWeight: '800', color: '#12271F' },
  err: { marginTop: 6, fontSize: 12, color: '#B91C1C' },
  row: { flexDirection: 'row', gap: 10, marginTop: 18 },
  cancel: { flex: 1, paddingVertical: 13, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: '#CBD5D0' },
  cancelText: { fontWeight: '700', color: '#3F5249' },
  send: { flex: 1.4, paddingVertical: 13, borderRadius: 12, alignItems: 'center', backgroundColor: '#1B4D3E' },
  sendText: { color: '#fff', fontWeight: '800' },
});

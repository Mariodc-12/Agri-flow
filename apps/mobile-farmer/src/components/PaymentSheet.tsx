import React, { useEffect, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { uploadAvatar } from '../auth/uploadAvatar';
import { ActivityIndicator, Alert, Linking, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;
const naira = (n: number) => `₦${Math.round(n).toLocaleString('en-NG')}`;
const say = (title: string, msg: string) => (Platform.OS === 'web' ? alert(`${title}\n${msg}`) : Alert.alert(title, msg));

interface Props {
  dealId: string;
  amount: number;
  /** UNPAID, or PENDING_CONFIRMATION while an admin checks a bank transfer. */
  paymentStatus: string;
  onChanged: () => void;
  /** Machinery rentals pay through /payments/bookings/:id instead of /payments/:id. */
  rental?: boolean;
}

/** Buyer chooses how to pay: Paystack, Flutterwave or bank transfer. Methods without keys stay hidden. */
export default function PaymentSheet({ dealId, amount, paymentStatus, onChanged, rental }: Props) {
  const base = rental ? `/payments/bookings/${dealId}` : `/payments/${dealId}`;
  const [methods, setMethods] = useState<{ paystack: boolean; flutterwave: boolean; bankTransfer: boolean } | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [bank, setBank] = useState<any>(null);
  const [sender, setSender] = useState('');
  const [reference, setReference] = useState<string | null>(null);
  const [lastRef, setLastRef] = useState<string | null>(null);
  const [receiptUri, setReceiptUri] = useState<string | null>(null);

  const pendingTransfer = paymentStatus === 'PENDING_CONFIRMATION';

  useEffect(() => {
    fetch(`${API_BASE_URL}/payments/methods`).then((r) => r.json()).then(setMethods).catch(() => setMethods(null));
  }, []);

  useEffect(() => {
    if (!pendingTransfer) return;
    fetch(`${API_BASE_URL}${base}/bank-transfer`)
      .then((r) => r.json())
      .then((d) => { if (d?.bank) { setBank(d.bank); setReference(d.pendingReference); } })
      .catch(() => {});
  }, [pendingTransfer, dealId]);

  const failMsg = async (res: Response, fallback: string) => {
    const d = await res.json().catch(() => ({}));
    return typeof d.message === 'string' ? d.message : fallback;
  };

  const payOnline = async (provider: 'PAYSTACK' | 'FLUTTERWAVE') => {
    setBusy(provider);
    try {
      const res = await fetch(`${API_BASE_URL}${base}/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider }),
      });
      if (!res.ok) return say('Payment', await failMsg(res, 'Could not start the payment.'));
      const d = await res.json();
      setLastRef(d.reference);
      if (Platform.OS === 'web') (window as any).location.href = d.url;
      else await Linking.openURL(d.url);
    } catch {
      say('Payment', 'Network problem. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  const checkPayment = async () => {
    if (!lastRef) return onChanged();
    setBusy('CHECK');
    try {
      const res = await fetch(`${API_BASE_URL}/payments/verify/${encodeURIComponent(lastRef)}`, { method: 'POST' });
      const d = await res.json().catch(() => ({}));
      if (d.status === 'SUCCESS') say('Payment received', 'Your payment is confirmed and held safely.');
      else say('Payment', 'We have not received this payment yet. If you just paid, wait a minute and check again.');
      onChanged();
    } finally {
      setBusy(null);
    }
  };

  const openTransfer = async () => {
    setBusy('BANK');
    try {
      const res = await fetch(`${API_BASE_URL}${base}/bank-transfer`);
      if (!res.ok) return say('Bank transfer', await failMsg(res, 'Bank transfer is not available.'));
      const d = await res.json();
      setBank(d.bank);
      setReference(d.pendingReference);
      setOpen(true);
    } finally {
      setBusy(null);
    }
  };

  const pickReceipt = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted && Platform.OS !== 'web') return say('Receipt', 'Allow photo access to attach your receipt.');
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.7 });
    if (!picked.canceled) setReceiptUri(picked.assets[0].uri);
  };

  const submitTransfer = async () => {
    setBusy('SUBMIT');
    try {
      let receiptPublicId: string | undefined;
      if (receiptUri) {
        const t = await fetch(`${API_BASE_URL}/payments/receipt-ticket`, { method: 'POST' });
        const ticket = await t.json().catch(() => ({}));
        if (!t.ok) return say('Receipt', typeof ticket.message === 'string' ? ticket.message : 'Could not upload the receipt. Remove it to continue without one.');
        try {
          receiptPublicId = await uploadAvatar(receiptUri, ticket);
        } catch (e: any) {
          return say('Receipt', e?.message || 'Receipt upload failed.');
        }
      }
      const res = await fetch(`${API_BASE_URL}${base}/bank-transfer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ senderName: sender, receiptPublicId }),
      });
      if (!res.ok) return say('Bank transfer', await failMsg(res, 'Could not record your transfer.'));
      const d = await res.json();
      setReference(d.reference);
      onChanged();
    } finally {
      setBusy(null);
    }
  };

  if (pendingTransfer) {
    return (
      <View style={styles.box}>
        <Text style={styles.title}>Confirming your bank transfer</Text>
        <Text style={styles.text}>AgriFlow is checking that {naira(amount)} arrived. This usually takes a few hours on working days.</Text>
        {!!reference && <Text style={styles.ref}>Reference: {reference}</Text>}
      </View>
    );
  }

  if (!methods) return null;
  const any = methods.paystack || methods.flutterwave || methods.bankTransfer;
  if (!any) {
    return (
      <View style={styles.box}>
        <Text style={styles.text}>Online payment is being set up. You will be notified when you can pay.</Text>
      </View>
    );
  }

  return (
    <View style={styles.box}>
      <Text style={styles.title}>Pay {naira(amount)} securely</Text>
      <Text style={styles.text}>AgriFlow holds your money until you confirm delivery.</Text>
      {methods.paystack && (
        <TouchableOpacity style={styles.primary} onPress={() => payOnline('PAYSTACK')} disabled={!!busy} activeOpacity={0.8}>
          {busy === 'PAYSTACK' ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Pay with card or bank (Paystack)</Text>}
        </TouchableOpacity>
      )}
      {methods.flutterwave && (
        <TouchableOpacity style={styles.primary} onPress={() => payOnline('FLUTTERWAVE')} disabled={!!busy} activeOpacity={0.8}>
          {busy === 'FLUTTERWAVE' ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Pay with Flutterwave</Text>}
        </TouchableOpacity>
      )}
      {methods.bankTransfer && !open && (
        <TouchableOpacity style={styles.secondary} onPress={openTransfer} disabled={!!busy} activeOpacity={0.8}>
          {busy === 'BANK' ? <ActivityIndicator color="#1B4D3E" /> : <Text style={styles.secondaryText}>Pay by bank transfer</Text>}
        </TouchableOpacity>
      )}
      {open && bank && (
        <View style={styles.bank}>
          <Text style={styles.text}>Send exactly {naira(amount)} to:</Text>
          <Text style={styles.bankLine}>{bank.bankName}</Text>
          <Text style={styles.bankLine}>{bank.accountNumber}</Text>
          <Text style={styles.bankLine}>{bank.accountName}</Text>
          <Text style={[styles.text, { marginTop: 8 }]}>Then tell us the name on the account you paid from:</Text>
          <TextInput style={styles.input} placeholder="Sender account name" placeholderTextColor="#94A3B8" value={sender} onChangeText={setSender} />
          <TouchableOpacity style={styles.secondary} onPress={pickReceipt} disabled={!!busy} activeOpacity={0.8}>
            <Text style={styles.secondaryText}>{receiptUri ? '✓ Receipt attached (tap to change)' : 'Attach receipt photo (recommended)'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.primary} onPress={submitTransfer} disabled={!!busy || sender.trim().length < 2} activeOpacity={0.8}>
            {busy === 'SUBMIT' ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>I have sent the money</Text>}
          </TouchableOpacity>
        </View>
      )}
      {!!lastRef && (
        <TouchableOpacity style={styles.secondary} onPress={checkPayment} disabled={!!busy} activeOpacity={0.8}>
          {busy === 'CHECK' ? <ActivityIndicator color="#1B4D3E" /> : <Text style={styles.secondaryText}>I have paid, check my payment</Text>}
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 12, padding: 14, borderRadius: 14, backgroundColor: '#F4F7F5', borderWidth: 1, borderColor: '#DCE6E0' },
  title: { fontSize: 15, fontWeight: '800', color: '#12271F', marginBottom: 4 },
  text: { fontSize: 13, color: '#52665E', lineHeight: 18 },
  ref: { marginTop: 8, fontSize: 13, fontWeight: '700', color: '#1B4D3E' },
  primary: { marginTop: 10, backgroundColor: '#1B4D3E', paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  secondary: { marginTop: 10, borderWidth: 1, borderColor: '#1B4D3E', paddingVertical: 11, borderRadius: 12, alignItems: 'center', backgroundColor: '#fff' },
  secondaryText: { color: '#1B4D3E', fontWeight: '700', fontSize: 14 },
  bank: { marginTop: 10, padding: 12, borderRadius: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: '#DCE6E0' },
  bankLine: { fontSize: 16, fontWeight: '800', color: '#12271F', marginTop: 2 },
  input: { marginTop: 6, borderWidth: 1, borderColor: '#CBD5D0', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: '#12271F', backgroundColor: '#fff' },
});

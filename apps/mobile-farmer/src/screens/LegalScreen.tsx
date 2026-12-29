import React, { useState } from 'react';
import { ActivityIndicator, Alert, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;
const say = (t: string, m: string) => (Platform.OS === 'web' ? alert(`${t}\n${m}`) : Alert.alert(t, m));

export type LegalKind = 'terms' | 'privacy' | 'help';

const TERMS: [string, string][] = [
  ['Using AgriFlow', 'AgriFlow is a marketplace where farmers list produce and equipment and buyers make offers. AgriFlow is not the seller or the buyer. You must give true information, keep your password private and use only your own account.'],
  ['Verified sellers', 'Only sellers who pass our identity check (ID or NIN) can post produce. We may refuse, suspend or remove accounts and listings that break these terms or that we cannot verify.'],
  ['Offers and payment', 'When a seller accepts an offer, the buyer has a limited time to pay. After that the reservation ends and the produce becomes available again. Payments are made through Paystack, Flutterwave or bank transfer to AgriFlow.'],
  ['How escrow works', 'AgriFlow holds the buyer’s payment until delivery is confirmed. The buyer confirms delivery, or it is confirmed automatically a few days after the seller marks it delivered if the buyer does not respond or report a problem. We then pay the seller the amount minus our service fee.'],
  ['Problems and refunds', 'If the goods do not arrive or are not as described, the buyer can report a problem. The payment stays held while AgriFlow reviews it. We decide to pay the seller or refund the buyer, and our decision is recorded. Refunds and payouts are sent by bank transfer and may take a few working days.'],
  ['Fees', 'AgriFlow charges a service fee on completed sales. The fee is shown before you accept a deal.'],
  ['Ratings', 'Buyers may rate sellers after a completed deal. Do not post false, abusive or unlawful content.'],
  ['Your responsibilities', 'Sellers must deliver what they listed. Buyers must pay for what they accept. Do not use AgriFlow for fraud, money laundering or anything illegal.'],
  ['Limits', 'We work to keep AgriFlow available and accurate but cannot promise it will always work without interruption. To the extent allowed by law, AgriFlow is not responsible for losses that arise from a deal between users other than as set out in the escrow and dispute process above.'],
  ['Changes and contact', 'We may update these terms; continuing to use AgriFlow means you accept the update. Questions: use Help & support in the app.'],
];

const PRIVACY: [string, string][] = [
  ['What we collect', 'Your name, phone number, email, username, location and password (stored only as a one-way hash). Sellers also give an ID or NIN number and a photo of their ID. We also keep your listings, offers, payments, ratings, messages to support and notifications.'],
  ['How we protect it', 'ID numbers are encrypted. ID photos are stored privately and viewed only by AgriFlow administrators, and every view is logged. We never see or store your card details: card payments are handled by Paystack or Flutterwave.'],
  ['Why we use it', 'To run your account, verify sellers, process payments and payouts, resolve disputes, send you SMS and in-app notifications about your deals, and keep the platform safe.'],
  ['Who sees what', 'Other users see your name, location, profile picture, whether you are verified, and your rating. We do not show your phone number, email, bank details or ID to other users. We share data with service providers only as needed to run AgriFlow (for example SMS, payment, photo storage and hosting providers) or when the law requires it.'],
  ['Your choices', 'You can edit your details in Edit Profile. To close your account or ask about your data, use Help & support. We may keep records of deals and payments as required by law and for dispute handling.'],
  ['Contact', 'Use Help & support in the app for any privacy question.'],
];

const FAQ: [string, string][] = [
  ['How do I start selling?', 'Verify your account first (Profile > Verify your account) with your ID or NIN. After an administrator approves it you can post produce and add your bank account in Edit Profile to receive payouts.'],
  ['Is my money safe when I buy?', 'Yes. AgriFlow holds your payment until you confirm delivery. If something is wrong, tap "Report a problem" on the deal and we will review it before any money is released.'],
  ['When do sellers get paid?', 'After the buyer confirms delivery (or it is confirmed automatically). We then send the payout, minus our service fee, to the seller’s saved bank account.'],
  ['I paid by bank transfer. What now?', 'Enter the name on the account you paid from and attach your receipt photo. An administrator confirms the money and your deal is then secured.'],
  ['My reservation expired', 'Reservations end if payment is not made in time. Make a new offer if the produce is still available. If you paid after it expired, we will refund you.'],
];

function Section({ rows }: { rows: [string, string][] }) {
  return (
    <>
      {rows.map(([h, t]) => (
        <View key={h} style={{ marginBottom: 16 }}>
          <Text style={styles.h}>{h}</Text>
          <Text style={styles.p}>{t}</Text>
        </View>
      ))}
    </>
  );
}

export default function LegalScreen({ kind, onBack, signedIn }: { kind: LegalKind; onBack: () => void; signedIn: boolean }) {
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [tickets, setTickets] = useState<any[]>([]);

  const loadTickets = React.useCallback(async () => {
    if (!signedIn || kind !== 'help') return;
    try {
      const r = await fetch(`${API_BASE_URL}/support/mine`);
      if (r.ok) setTickets(await r.json());
    } catch {}
  }, [signedIn, kind]);
  React.useEffect(() => { loadTickets(); }, [loadTickets]);

  const send = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE_URL}/support`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject, message }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return say('Support', typeof d.message === 'string' ? d.message : 'Could not send your message.');
      setSubject(''); setMessage('');
      say('Message sent', 'Thank you. We will reply in your notifications.');
      loadTickets();
    } finally {
      setBusy(false);
    }
  };

  const title = kind === 'terms' ? 'Terms of Use' : kind === 'privacy' ? 'Privacy Policy' : 'Help & support';
  return (
    <View style={styles.page}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} hitSlop={12}><Text style={styles.back}>‹ Back</Text></TouchableOpacity>
        <Text style={styles.title}>{title}</Text>
        <View style={{ width: 50 }} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 120 }}>
        {kind === 'terms' && <Section rows={TERMS} />}
        {kind === 'privacy' && <Section rows={PRIVACY} />}
        {kind === 'help' && (
          <>
            <Section rows={FAQ} />
            <Text style={[styles.h, { marginTop: 8 }]}>Contact us</Text>
            {signedIn ? (
              <>
                <TextInput style={styles.input} placeholder="Subject" placeholderTextColor="#94A3B8" value={subject} onChangeText={setSubject} maxLength={100} />
                <TextInput style={[styles.input, { minHeight: 110, textAlignVertical: 'top' }]} multiline placeholder="Tell us what happened" placeholderTextColor="#94A3B8" value={message} onChangeText={setMessage} maxLength={2000} />
                <TouchableOpacity style={styles.btn} onPress={send} disabled={busy || subject.trim().length < 3 || message.trim().length < 10} activeOpacity={0.8}>
                  {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Send message</Text>}
                </TouchableOpacity>
                {tickets.length > 0 && <Text style={[styles.h, { marginTop: 22 }]}>Your messages</Text>}
                {tickets.map((t) => (
                  <View key={t.id} style={styles.ticket}>
                    <Text style={styles.ticketTitle}>{t.subject}</Text>
                    <Text style={styles.p}>{t.status === 'RESOLVED' ? `Answered${t.adminNote ? ': ' + t.adminNote : '.'}` : 'We are looking into it.'}</Text>
                  </View>
                ))}
              </>
            ) : (
              <Text style={styles.p}>Log in to send us a message.</Text>
            )}
          </>
        )}
        {kind !== 'help' && <Text style={styles.draft}>This is a plain-language summary and may be updated. AgriFlow should have it reviewed by a Nigerian lawyer before launch.</Text>}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F8FAF9' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8 },
  back: { fontSize: 16, color: '#1B4D3E', fontWeight: '700', width: 50 },
  title: { fontSize: 18, fontWeight: '800', color: '#12271F' },
  h: { fontSize: 15, fontWeight: '800', color: '#12271F', marginBottom: 4 },
  p: { fontSize: 14, color: '#3F5249', lineHeight: 21 },
  input: { borderWidth: 1, borderColor: '#CBD5D0', borderRadius: 12, padding: 12, fontSize: 15, color: '#12271F', backgroundColor: '#fff', marginTop: 10 },
  btn: { marginTop: 12, backgroundColor: '#1B4D3E', paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  ticket: { marginTop: 10, padding: 12, borderRadius: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: '#E3EBE6' },
  ticketTitle: { fontSize: 14, fontWeight: '700', color: '#12271F', marginBottom: 2 },
  draft: { marginTop: 10, fontSize: 12, color: '#94A3B8', lineHeight: 17 },
});

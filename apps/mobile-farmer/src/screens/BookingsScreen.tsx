import React, { useCallback, useEffect, useState } from 'react';
import PaymentSheet from '../components/PaymentSheet';
import ReportProblem from '../components/ReportProblem';
import { ActivityIndicator, Alert, Linking, Platform, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;
const naira = (n: number) => `₦${Math.round(n).toLocaleString('en-NG')}`;
const fmt = (d: string) => new Date(d).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const say = (t: string, m: string) => (Platform.OS === 'web' ? alert(`${t}\n${m}`) : Alert.alert(t, m));
const THEME: Record<string, [string, string]> = {
  REQUESTED: ['#FFF7E6', '#92400E'], APPROVED: ['#EAF4EE', '#166534'], DECLINED: ['#FEF2F2', '#B91C1C'],
  CANCELLED: ['#F1F5F9', '#475569'], COMPLETED: ['#EFF6FF', '#1D4ED8'],
};
const LABEL: Record<string, string> = { REQUESTED: 'Waiting for owner', APPROVED: 'Approved', DECLINED: 'Declined', CANCELLED: 'Cancelled', COMPLETED: 'Completed' };

export default function BookingsScreen({ user, onBack }: { user: { id: string }; onBack: () => void }) {
  const [rows, setRows] = useState<any[] | null>(null);
  const [tab, setTab] = useState<'rent' | 'own'>('rent');
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/bookings/mine`);
      setRows(res.ok ? await res.json() : []);
    } catch { setRows([]); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const act = async (id: string, action: 'approve' | 'decline' | 'cancel' | 'complete') => {
    setBusyId(id);
    try {
      const res = await fetch(`${API_BASE_URL}/bookings/${id}/${action}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) say('Booking', typeof d.message === 'string' ? d.message : 'Something went wrong.');
      await load();
    } finally { setBusyId(null); }
  };
  const confirmThen = (title: string, msg: string, go: () => void) => {
    if (Platform.OS === 'web') { if (window.confirm(`${title}\n${msg}`)) go(); }
    else Alert.alert(title, msg, [{ text: 'No', style: 'cancel' }, { text: 'Yes', onPress: go }]);
  };

  const mine = (rows ?? []).filter((r) => (tab === 'rent' ? r.renterId === user.id : r.ownerId === user.id));
  const pendingForMe = (rows ?? []).filter((r) => r.ownerId === user.id && r.status === 'REQUESTED').length;

  return (
    <View style={styles.page}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} hitSlop={12}><Text style={styles.back}>‹ Back</Text></TouchableOpacity>
        <Text style={styles.title}>Bookings</Text>
        <View style={{ width: 50 }} />
      </View>
      <View style={styles.tabs}>
        <TouchableOpacity style={[styles.tab, tab === 'rent' && styles.tabOn]} onPress={() => setTab('rent')}><Text style={[styles.tabText, tab === 'rent' && styles.tabTextOn]}>I am renting</Text></TouchableOpacity>
        <TouchableOpacity style={[styles.tab, tab === 'own' && styles.tabOn]} onPress={() => setTab('own')}><Text style={[styles.tabText, tab === 'own' && styles.tabTextOn]}>Requests for my equipment{pendingForMe ? ` (${pendingForMe})` : ''}</Text></TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 120 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
        {rows === null && <ActivityIndicator color="#1B4D3E" style={{ marginTop: 40 }} />}
        {rows !== null && mine.length === 0 && <Text style={styles.empty}>{tab === 'rent' ? 'You have not booked any equipment yet. Open Machinery and tap "Book".' : 'No one has requested your equipment yet.'}</Text>}
        {mine.map((r) => {
          const [bg, fg] = THEME[r.status] ?? THEME.CANCELLED;
          const owner = tab === 'own';
          const other = owner ? r.renter : r.owner;
          return (
            <View key={r.id} style={styles.card}>
              <View style={styles.top}>
                <Text style={styles.name}>{r.equipment?.name ?? 'Equipment'}</Text>
                <View style={[styles.chip, { backgroundColor: bg }]}><Text style={[styles.chipText, { color: fg }]}>{LABEL[r.status] ?? r.status}</Text></View>
              </View>
              <Text style={styles.line}>{fmt(r.startDate)} to {fmt(r.endDate)} · {r.units} {r.equipment?.rateUnit ?? 'unit'}{r.units > 1 ? 's' : ''}</Text>
              <Text style={styles.amount}>{naira(r.totalAmount)}</Text>
              <Text style={styles.line}>{owner ? 'Renter' : 'Owner'}: {other?.name ?? '—'}</Text>
              {!!r.note && <Text style={styles.note}>“{r.note}”</Text>}
              {!!r.ownerNote && <Text style={styles.note}>Owner: {r.ownerNote}</Text>}
              {r.status === 'APPROVED' && r.paymentStatus === 'UNPAID' && (
                <Text style={styles.payNote}>{owner ? 'Waiting for the renter to pay' : 'Pay to confirm this booking'}{r.paymentDueAt ? ` before ${fmt(r.paymentDueAt)}` : ''}.</Text>
              )}
              {r.paymentStatus === 'PENDING_CONFIRMATION' && <Text style={styles.payNote}>Bank transfer is being checked by AgriFlow.</Text>}
              {r.paymentStatus === 'PAID' && !r.settlementStatus.startsWith('REFUND') && r.disputeStatus === 'NONE' && r.settlementStatus === 'NONE' && (
                <Text style={styles.paid}>✓ Paid. AgriFlow holds {naira(r.totalAmount)} until the rental is done.</Text>
              )}
              {r.disputeStatus === 'OPEN' && <Text style={styles.payNote}>A problem was reported. AgriFlow is reviewing it.</Text>}
              {['PAYOUT_PENDING', 'PAYOUT_PROCESSING', 'PAYOUT_FAILED'].includes(r.settlementStatus) && (
                <Text style={styles.paid}>{owner ? 'Your payout is being prepared.' : 'Rental confirmed. The owner is being paid.'}</Text>
              )}
              {r.settlementStatus === 'PAID_OUT' && <Text style={styles.paid}>{owner ? '✓ Paid out to your bank account.' : '✓ Rental complete.'}</Text>}
              {['REFUND_PENDING', 'REFUND_PROCESSING'].includes(r.settlementStatus) && !owner && <Text style={styles.payNote}>Your refund is being prepared.</Text>}
              {r.settlementStatus === 'REFUNDED' && !owner && <Text style={styles.paid}>✓ Refunded.</Text>}
              {!owner && r.status === 'APPROVED' && r.paymentStatus === 'UNPAID' && (
                <PaymentSheet rental dealId={r.id} amount={r.totalAmount} paymentStatus="UNPAID" onChanged={load} />
              )}
              {!owner && r.paymentStatus === 'PENDING_CONFIRMATION' && (
                <PaymentSheet rental dealId={r.id} amount={r.totalAmount} paymentStatus="PENDING_CONFIRMATION" onChanged={load} />
              )}
              {!owner && r.paymentStatus === 'PAID' && r.settlementStatus === 'NONE' && r.disputeStatus === 'NONE' && new Date(r.startDate) <= new Date() && (
                <TouchableOpacity style={styles.solid} disabled={busyId === r.id} onPress={() => confirmThen('Rental went fine?', 'This releases the payment to the owner.', async () => {
                  setBusyId(r.id);
                  try {
                    const res = await fetch(`${API_BASE_URL}/payments/bookings/${r.id}/confirm`, { method: 'POST' });
                    const d = await res.json().catch(() => ({}));
                    if (!res.ok) say('Booking', typeof d.message === 'string' ? d.message : 'Something went wrong.');
                    await load();
                  } finally { setBusyId(null); }
                })}><Text style={styles.solidText}>✓ Confirm rental went fine</Text></TouchableOpacity>
              )}
              {!owner && r.paymentStatus === 'PAID' && r.settlementStatus === 'NONE' && r.disputeStatus === 'NONE' && <ReportProblem rental dealId={r.id} onDone={load} />}
              <View style={styles.actions}>
                {!!other?.phone && ['APPROVED', 'REQUESTED'].includes(r.status) && (
                  <TouchableOpacity style={styles.ghost} onPress={() => Linking.openURL('tel:' + other.phone).catch(() => {})}><Text style={styles.ghostText}>📞 Call</Text></TouchableOpacity>
                )}
                {owner && r.status === 'REQUESTED' && (
                  <>
                    <TouchableOpacity style={styles.danger} disabled={busyId === r.id} onPress={() => act(r.id, 'decline')}><Text style={styles.dangerText}>Decline</Text></TouchableOpacity>
                    <TouchableOpacity style={styles.solid} disabled={busyId === r.id} onPress={() => act(r.id, 'approve')}><Text style={styles.solidText}>Approve</Text></TouchableOpacity>
                  </>
                )}
                {owner && r.status === 'APPROVED' && new Date(r.startDate) <= new Date() && (
                  <TouchableOpacity style={styles.solid} disabled={busyId === r.id} onPress={() => act(r.id, 'complete')}><Text style={styles.solidText}>Mark completed</Text></TouchableOpacity>
                )}
                {['REQUESTED', 'APPROVED'].includes(r.status) && new Date(r.startDate).getTime() > Date.now() - 86400000 && (!owner || r.status === 'APPROVED') && (
                  <TouchableOpacity style={styles.danger} disabled={busyId === r.id} onPress={() => confirmThen('Cancel booking?', 'The other person will be notified.', () => act(r.id, 'cancel'))}><Text style={styles.dangerText}>Cancel</Text></TouchableOpacity>
                )}
              </View>
            </View>
          );
        })}
        <Text style={styles.foot}>When online payment is on, AgriFlow holds the rental fee and pays the owner (minus 3%) after the rental. Otherwise, agree payment directly with the owner.</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F8FAF9' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8 },
  back: { fontSize: 16, color: '#1B4D3E', fontWeight: '700', width: 50 },
  title: { fontSize: 18, fontWeight: '800', color: '#12271F' },
  tabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 20, marginBottom: 4 },
  tab: { flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: '#D5E0D9', backgroundColor: '#fff' },
  tabOn: { backgroundColor: '#1B4D3E', borderColor: '#1B4D3E' },
  tabText: { fontSize: 12.5, fontWeight: '700', color: '#3F5249', textAlign: 'center' },
  tabTextOn: { color: '#fff' },
  empty: { marginTop: 40, textAlign: 'center', color: '#64748B', lineHeight: 20 },
  card: { backgroundColor: '#fff', borderRadius: 14, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: '#E3EBE6' },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  name: { flex: 1, fontSize: 16, fontWeight: '800', color: '#12271F' },
  chip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  chipText: { fontSize: 11.5, fontWeight: '800' },
  line: { marginTop: 4, fontSize: 13, color: '#52665E' },
  amount: { marginTop: 6, fontSize: 18, fontWeight: '800', color: '#1B4D3E' },
  note: { marginTop: 6, fontSize: 13, color: '#3F5249', fontStyle: 'italic' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  ghost: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, borderWidth: 1, borderColor: '#CBD5D0' },
  ghostText: { fontWeight: '700', color: '#3F5249', fontSize: 13 },
  danger: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, backgroundColor: '#FEF2F2' },
  dangerText: { fontWeight: '700', color: '#B91C1C', fontSize: 13 },
  solid: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, backgroundColor: '#1B4D3E' },
  solidText: { fontWeight: '700', color: '#fff', fontSize: 13 },
  payNote: { marginTop: 8, fontSize: 13, color: '#92400E', fontWeight: '600' },
  paid: { marginTop: 8, fontSize: 13, color: '#166534', fontWeight: '700' },
  foot: { marginTop: 10, fontSize: 12, color: '#94A3B8', textAlign: 'center' },
});

import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;
const naira = (n: number) => `₦${Math.round(n || 0).toLocaleString('en-NG')}`;

function Tile({ label, value, tone }: { label: string; value: string | number; tone?: 'green' | 'amber' }) {
  return (
    <View style={[styles.tile, tone === 'green' && { backgroundColor: '#EAF4EE' }, tone === 'amber' && { backgroundColor: '#FFF7E6' }]}>
      <Text style={styles.tileValue}>{value}</Text>
      <Text style={styles.tileLabel}>{label}</Text>
    </View>
  );
}

export default function DashboardScreen({ onBack }: { onBack: () => void }) {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/farmer/me/dashboard`);
      const d = await res.json();
      if (!res.ok) throw new Error('fail');
      setData(d);
      setError('');
    } catch {
      setError('Could not load your dashboard. Pull down to try again.');
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const s = data?.selling;
  const b = data?.buying;

  return (
    <View style={styles.page}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} hitSlop={12}><Text style={styles.back}>‹ Back</Text></TouchableOpacity>
        <Text style={styles.title}>My dashboard</Text>
        <View style={{ width: 50 }} />
      </View>
      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: 120 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      >
        {!data && !error && <ActivityIndicator color="#1B4D3E" style={{ marginTop: 40 }} />}
        {!!error && <Text style={styles.error}>{error}</Text>}
        {s && (
          <>
            <Text style={styles.section}>Selling</Text>
            <View style={styles.grid}>
              <Tile label="Paid out to you" value={naira(s.paidOut)} tone="green" />
              <Tile label="Payout being prepared" value={naira(s.payoutPending)} tone="amber" />
              <Tile label="Held safely in escrow" value={naira(s.heldInEscrow)} />
              <Tile label="Completed sales" value={s.completedSales} />
              <Tile label="Active listings" value={s.activeListings} />
              <Tile label="Offers to answer" value={s.pendingOffers} tone={s.pendingOffers ? 'amber' : undefined} />
              <Tile label="Waiting for payment" value={s.awaitingPayment} />
              <Tile label="Out for delivery" value={s.inDelivery} />
            </View>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Your rating</Text>
              <Text style={styles.rating}>{s.ratingCount ? `★ ${s.ratingAvg}  (${s.ratingCount} review${s.ratingCount === 1 ? '' : 's'})` : 'No ratings yet'}</Text>
            </View>
            <Text style={styles.section}>Recent sales</Text>
            {s.recentSales.length === 0 && <Text style={styles.muted}>Your completed sales will appear here.</Text>}
            {s.recentSales.map((r: any) => (
              <View key={r.id} style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{r.crop}</Text>
                  <Text style={styles.muted}>{new Date(r.date).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })} · {r.paidOut ? 'Paid out' : 'Payout pending'}</Text>
                </View>
                <Text style={styles.rowAmount}>{naira(r.amount)}</Text>
              </View>
            ))}
          </>
        )}
        {b && (
          <>
            <Text style={styles.section}>Buying</Text>
            <View style={styles.grid}>
              <Tile label="Active orders" value={b.active} />
              <Tile label="Completed orders" value={b.completed} />
              <Tile label="Total spent" value={naira(b.totalSpent)} />
            </View>
          </>
        )}
        <Text style={styles.foot}>Payouts show the amount after AgriFlow's service fee.</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F8FAF9' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8 },
  back: { fontSize: 16, color: '#1B4D3E', fontWeight: '700', width: 50 },
  title: { fontSize: 18, fontWeight: '800', color: '#12271F' },
  section: { fontSize: 13, fontWeight: '800', color: '#52665E', textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 18, marginBottom: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { width: '48%', flexGrow: 1, backgroundColor: '#fff', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: '#E3EBE6' },
  tileValue: { fontSize: 20, fontWeight: '800', color: '#12271F' },
  tileLabel: { marginTop: 4, fontSize: 12, color: '#52665E', fontWeight: '600' },
  card: { marginTop: 12, backgroundColor: '#fff', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: '#E3EBE6' },
  cardTitle: { fontSize: 12, color: '#52665E', fontWeight: '700' },
  rating: { marginTop: 4, fontSize: 18, fontWeight: '800', color: '#12271F' },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 12, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: '#E3EBE6' },
  rowTitle: { fontSize: 14, fontWeight: '700', color: '#12271F' },
  rowAmount: { fontSize: 15, fontWeight: '800', color: '#1B4D3E' },
  muted: { fontSize: 12.5, color: '#64748B', marginTop: 2 },
  error: { color: '#B91C1C', textAlign: 'center', marginTop: 30 },
  foot: { marginTop: 18, fontSize: 12, color: '#94A3B8', textAlign: 'center' },
});

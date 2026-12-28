import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Platform,
  RefreshControl,
  SafeAreaView,
  FlatList,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;

const FILTERS = [
  { key: 'PENDING', label: 'Pending' },
  { key: 'UNVERIFIED', label: 'Unverified' },
  { key: 'VERIFIED', label: 'Verified' },
  { key: 'REJECTED', label: 'Rejected' },
  { key: '', label: 'All' },
];

const THEME: Record<string, { bg: string; fg: string; label: string }> = {
  VERIFIED: { bg: '#DCFCE7', fg: '#15803D', label: 'Verified' },
  PENDING: { bg: '#FEF3C7', fg: '#B45309', label: 'Pending review' },
  REJECTED: { bg: '#FEE2E2', fg: '#B91C1C', label: 'Rejected' },
  UNVERIFIED: { bg: '#E2E8F0', fg: '#475569', label: 'Unverified' },
};

const ID_LABEL: Record<string, string> = {
  NIN: 'NIN',
  VOTERS_CARD: "Voter's card",
  DRIVERS_LICENCE: "Driver's licence",
  INTL_PASSPORT: 'Int’l passport',
};

const confirmAction = (message: string, onYes: () => void) => {
  if (Platform.OS === 'web') {
    if (window.confirm(message)) onYes();
  } else {
    Alert.alert('Confirm', message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Yes', onPress: onYes },
    ]);
  }
};

export default function AdminFarmersScreen({ onBack }: { user: { id: string }; onBack: () => void }) {
  const [filter, setFilter] = useState('PENDING');
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      const params = new URLSearchParams();
      if (filter) params.set('status', filter);
      if (query.trim()) params.set('q', query.trim());
      const res = await fetch(`${API_BASE_URL}/farmer/admin/list?${params.toString()}`);
      if (!res.ok) {
        setError(res.status === 403 ? 'Admin access required.' : 'Could not load farmers.');
        setRows([]);
      } else {
        setRows(await res.json());
      }
    } catch {
      setError('Network issue while loading farmers.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [filter, query]);

  useEffect(() => {
    setLoading(true);
    const t = setTimeout(load, 250); // debounce search typing
    return () => clearTimeout(t);
  }, [load]);

  const act = async (id: string, action: 'verify' | 'unverify' | 'reject', note?: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`${API_BASE_URL}/farmer/admin/${id}/${action}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(note ? { note } : {}),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const msg = typeof data.message === 'string' ? data.message : 'Action failed.';
        Platform.OS === 'web' ? alert(msg) : Alert.alert('Action failed', msg);
      } else {
        setRejectingId(null);
        setRejectNote('');
        await load();
      }
    } finally {
      setBusyId(null);
    }
  };

  const renderItem = ({ item }: any) => {
    const t = THEME[item.kycStatus] ?? THEME.UNVERIFIED;
    const hasId = !!item.kycIdUrl;
    return (
      <View style={styles.card}>
        <View style={styles.rowTop}>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{item.name}</Text>
            <Text style={styles.meta}>{item.phone}{item.location ? ` · ${item.location}` : ''}</Text>
            {!!(item.email || item.username) && (
              <Text style={styles.meta}>{[item.username && `@${item.username}`, item.email].filter(Boolean).join(' · ')}</Text>
            )}
          </View>
          <View style={[styles.badge, { backgroundColor: t.bg }]}>
            <Text style={[styles.badgeText, { color: t.fg }]}>{t.label}</Text>
          </View>
        </View>

        {hasId && (
          <View style={styles.idBox}>
            <TouchableOpacity onPress={() => Linking.openURL(item.kycIdUrl)} activeOpacity={0.8}>
              <Image source={{ uri: item.kycIdUrl }} style={styles.idThumb} resizeMode="cover" />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={styles.idType}>{ID_LABEL[item.kycIdType] ?? 'ID'}</Text>
              <Text style={styles.idNumber}>{item.kycNin}</Text>
              {!!item.kycSubmittedAt && (
                <Text style={styles.meta}>Submitted {new Date(item.kycSubmittedAt).toLocaleDateString()}</Text>
              )}
              <TouchableOpacity onPress={() => Linking.openURL(item.kycIdUrl)}>
                <Text style={styles.link}>Open full photo</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
        {!hasId && item.kycStatus !== 'VERIFIED' && <Text style={styles.noId}>No ID submitted yet.</Text>}
        {item.kycStatus === 'REJECTED' && !!item.kycNote && <Text style={styles.noteText}>Reason: {item.kycNote}</Text>}

        {rejectingId === item.id ? (
          <View style={styles.rejectBox}>
            <TextInput
              style={styles.rejectInput}
              placeholder="Reason (shown to the farmer)"
              placeholderTextColor="#94A3B8"
              value={rejectNote}
              onChangeText={setRejectNote}
            />
            <View style={styles.actions}>
              <TouchableOpacity style={styles.ghostBtn} onPress={() => { setRejectingId(null); setRejectNote(''); }}>
                <Text style={styles.ghostText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.dangerBtn, !rejectNote.trim() && styles.disabled]}
                disabled={!rejectNote.trim() || busyId === item.id}
                onPress={() => act(item.id, 'reject', rejectNote.trim())}
              >
                <Text style={styles.dangerText}>Confirm reject</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={styles.actions}>
            {item.kycStatus === 'VERIFIED' ? (
              <TouchableOpacity
                style={styles.ghostBtn}
                disabled={busyId === item.id}
                onPress={() => confirmAction(`Remove verification from ${item.name}? They will no longer be able to post listings.`, () => act(item.id, 'unverify'))}
              >
                <Text style={styles.ghostText}>Unverify</Text>
              </TouchableOpacity>
            ) : (
              <>
                {item.kycStatus === 'PENDING' && (
                  <TouchableOpacity style={styles.ghostBtn} onPress={() => setRejectingId(item.id)}>
                    <Text style={styles.ghostText}>Reject</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={styles.primaryBtn}
                  disabled={busyId === item.id}
                  onPress={() => confirmAction(`Verify ${item.name}? They will be able to post listings.`, () => act(item.id, 'verify'))}
                >
                  {busyId === item.id ? <ActivityIndicator color="white" /> : <Text style={styles.primaryText}>Verify</Text>}
                </TouchableOpacity>
              </>
            )}
          </View>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack}>
          <Text style={styles.back}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Farmer verification</Text>
        <Text style={styles.subtitle}>Review IDs, then verify or unverify farmers.</Text>
        <TextInput
          style={styles.search}
          placeholder="Search name, phone, email or username"
          placeholderTextColor="#94A3B8"
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
        />
        <View style={styles.filters}>
          {FILTERS.map((f) => (
            <TouchableOpacity key={f.label} style={[styles.chip, filter === f.key && styles.chipActive]} onPress={() => setFilter(f.key)}>
              <Text style={[styles.chipText, filter === f.key && styles.chipTextActive]}>{f.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {loading ? (
        <ActivityIndicator color="#236B4C" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(r) => r.id}
          renderItem={renderItem}
          contentContainerStyle={{ padding: 20, paddingBottom: 80 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
          ListEmptyComponent={<Text style={styles.empty}>{error || 'No farmers in this view.'}</Text>}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4F7F5' },
  header: { paddingHorizontal: 20, paddingTop: 16 },
  back: { color: '#236B4C', fontWeight: '700', fontSize: 14, marginBottom: 8 },
  title: { fontSize: 26, fontWeight: '800', color: '#123A2B', letterSpacing: -0.5 },
  subtitle: { fontSize: 13, color: '#586B62', marginTop: 2, marginBottom: 12 },
  search: { backgroundColor: 'white', borderWidth: 1, borderColor: '#DCE5DF', borderRadius: 12, padding: 12, fontSize: 15, color: '#0F172A' },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, backgroundColor: '#E6ECE8' },
  chipActive: { backgroundColor: '#236B4C' },
  chipText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  chipTextActive: { color: 'white' },
  card: { backgroundColor: 'white', borderRadius: 18, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: '#DCE5DF' },
  rowTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  name: { fontSize: 17, fontWeight: '800', color: '#123A2B' },
  meta: { fontSize: 12, color: '#586B62', marginTop: 2 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  badgeText: { fontSize: 11, fontWeight: '800' },
  idBox: { flexDirection: 'row', gap: 12, marginTop: 12, padding: 10, borderRadius: 12, backgroundColor: '#F4F7F5' },
  idThumb: { width: 96, height: 72, borderRadius: 8, backgroundColor: '#DCE5DF' },
  idType: { fontSize: 11, fontWeight: '800', color: '#586B62', textTransform: 'uppercase', letterSpacing: 0.5 },
  idNumber: { fontSize: 16, fontWeight: '800', color: '#0F172A', marginVertical: 2 },
  link: { color: '#236B4C', fontWeight: '700', fontSize: 12, marginTop: 4 },
  noId: { fontSize: 12, color: '#94A3B8', marginTop: 10 },
  noteText: { fontSize: 12, color: '#B91C1C', marginTop: 8 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 14 },
  primaryBtn: { backgroundColor: '#236B4C', paddingHorizontal: 22, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center', minWidth: 90 },
  primaryText: { color: 'white', fontWeight: '800', fontSize: 14 },
  ghostBtn: { backgroundColor: '#F4F7F5', paddingHorizontal: 18, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#DCE5DF' },
  ghostText: { color: '#334155', fontWeight: '700', fontSize: 14 },
  dangerBtn: { backgroundColor: '#DC2626', paddingHorizontal: 18, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  dangerText: { color: 'white', fontWeight: '800', fontSize: 14 },
  disabled: { opacity: 0.5 },
  rejectBox: { marginTop: 12 },
  rejectInput: { backgroundColor: '#F4F7F5', borderWidth: 1, borderColor: '#DCE5DF', borderRadius: 12, padding: 12, fontSize: 14, color: '#0F172A' },
  empty: { textAlign: 'center', color: '#94A3B8', marginTop: 50, fontSize: 14 },
});

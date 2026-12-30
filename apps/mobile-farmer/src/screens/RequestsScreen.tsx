import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Platform, RefreshControl, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;
const naira = (n: number) => `₦${Math.round(n).toLocaleString('en-NG')}`;
const say = (t: string, m: string) => (Platform.OS === 'web' ? alert(`${t}\n${m}`) : Alert.alert(t, m));
const UNITS = ['kg', 'bag', 'tonne', 'basket', 'crate', 'piece', 'litre'];
const ago = (d: string) => {
  const days = Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
};
const fail = async (res: Response, fallback: string) => {
  const d = await res.json().catch(() => ({}));
  return typeof d.message === 'string' ? d.message : fallback;
};

/** Buyers post what they need; verified farmers reply with a price. */
export default function RequestsScreen({ user, onBack }: { user: { id: string; name: string; location?: string; kycStatus?: string; isAdmin?: boolean; accountType?: string }; onBack: () => void }) {
  const canReply = user.isAdmin || (user.kycStatus === 'VERIFIED' && user.accountType !== 'BUYER');
  const [tab, setTab] = useState<'open' | 'mine'>('open');
  const [open, setOpen] = useState<any[] | null>(null);
  const [mine, setMine] = useState<any[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [replyTo, setReplyTo] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [a, b] = await Promise.all([fetch(`${API_BASE_URL}/requests/open`), fetch(`${API_BASE_URL}/requests/mine`)]);
      setOpen(a.ok ? await a.json() : []);
      setMine(b.ok ? await b.json() : []);
    } catch { setOpen([]); setMine([]); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const close = async (id: string) => {
    const res = await fetch(`${API_BASE_URL}/requests/${id}/close`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    if (!res.ok) say('Request', await fail(res, 'Could not close this request.'));
    await load();
  };

  const rows = tab === 'open' ? open : mine;
  return (
    <SafeAreaView style={s.page}>
      <View style={s.header}>
        <TouchableOpacity onPress={onBack} hitSlop={12}><Text style={s.back}>‹ Back</Text></TouchableOpacity>
        <Text style={s.title}>Buyer requests</Text>
        <View style={{ width: 50 }} />
      </View>
      <View style={s.tabs}>
        {([['open', 'Open requests'], ['mine', 'My requests']] as const).map(([id, label]) => (
          <TouchableOpacity key={id} style={[s.tab, tab === id && s.tabOn]} onPress={() => setTab(id)}>
            <Text style={[s.tabText, tab === id && s.tabTextOn]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <ScrollView contentContainerStyle={s.list} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
        {tab === 'mine' && (
          <TouchableOpacity style={s.newBtn} onPress={() => setCreating(true)} activeOpacity={0.85}>
            <Text style={s.newBtnText}>＋ Post what I need</Text>
          </TouchableOpacity>
        )}
        {tab === 'open' && !canReply && <Text style={s.note}>Only verified farmers can reply. You can still post your own request in "My requests".</Text>}
        {rows === null ? <ActivityIndicator color="#236B4C" style={{ marginTop: 30 }} /> : rows.length === 0 ? (
          <Text style={s.empty}>{tab === 'open' ? 'No open requests right now.' : 'You have not posted any requests yet.'}</Text>
        ) : rows.map((r) => (
          <View key={r.id} style={s.card}>
            <Text style={s.crop}>{r.crop} · {r.quantity} {r.unit}</Text>
            <Text style={s.meta}>📍 {r.location}{r.maxPrice ? ` · up to ${naira(r.maxPrice)} per ${r.unit}` : ''}</Text>
            {!!r.note && <Text style={s.noteText}>{r.note}</Text>}
            {tab === 'open' ? (
              <>
                <Text style={s.meta}>{r.buyerName} · {ago(r.createdAt)} · {r.replyCount} {r.replyCount === 1 ? 'reply' : 'replies'}</Text>
                {canReply && (r.iReplied
                  ? <Text style={s.done}>✓ You replied</Text>
                  : <TouchableOpacity style={s.btn} onPress={() => setReplyTo(r.id)} activeOpacity={0.85}><Text style={s.btnText}>I can supply this</Text></TouchableOpacity>)}
              </>
            ) : (
              <>
                <Text style={s.meta}>{r.status === 'OPEN' ? 'Open' : 'Closed'} · {ago(r.createdAt)}</Text>
                {r.replies.map((x: any) => (
                  <View key={x.id} style={s.reply}>
                    <Text style={s.replyTitle}>{x.farmer?.name ?? 'Farmer'}{x.farmer?.verified ? ' ★' : ''} · {naira(x.price)} per {r.unit}</Text>
                    {!!x.message && <Text style={s.noteText}>{x.message}</Text>}
                    {!!x.farmer?.phone && (
                      <TouchableOpacity onPress={() => Linking.openURL(`tel:${x.farmer.phone}`)}><Text style={s.call}>📞 Call {x.farmer.phone}</Text></TouchableOpacity>
                    )}
                  </View>
                ))}
                {r.status === 'OPEN' && <TouchableOpacity onPress={() => close(r.id)}><Text style={s.closeLink}>Close this request</Text></TouchableOpacity>}
              </>
            )}
          </View>
        ))}
      </ScrollView>
      {creating && <NewRequest defaultLocation={user.location ?? ''} onClose={() => setCreating(false)} onDone={() => { setCreating(false); void load(); }} />}
      {replyTo && <Reply id={replyTo} onClose={() => setReplyTo(null)} onDone={() => { setReplyTo(null); void load(); }} />}
    </SafeAreaView>
  );
}

function Sheet({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <View style={s.overlay}>
      <ScrollView style={s.sheet} keyboardShouldPersistTaps="handled">
        <View style={s.sheetHead}><Text style={s.sheetTitle}>{title}</Text><TouchableOpacity onPress={onClose}><Text style={s.back}>✕</Text></TouchableOpacity></View>
        {children}
      </ScrollView>
    </View>
  );
}

function NewRequest({ defaultLocation, onClose, onDone }: { defaultLocation: string; onClose: () => void; onDone: () => void }) {
  const [crop, setCrop] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('bag');
  const [maxPrice, setMaxPrice] = useState('');
  const [location, setLocation] = useState(defaultLocation);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE_URL}/requests`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ crop, quantity: Number(quantity), unit, maxPrice: maxPrice ? Number(maxPrice) : undefined, location, note }) });
      if (!res.ok) return say('Request', await fail(res, 'Could not post your request.'));
      onDone();
    } finally { setBusy(false); }
  };
  return (
    <Sheet title="What do you need?" onClose={onClose}>
      <TextInput style={s.input} placeholder="Crop, e.g. Maize" placeholderTextColor="#94A3B8" value={crop} onChangeText={setCrop} />
      <View style={s.row}>
        <TextInput style={[s.input, { flex: 1 }]} placeholder="How much" placeholderTextColor="#94A3B8" keyboardType="numeric" value={quantity} onChangeText={setQuantity} />
      </View>
      <View style={s.chips}>{UNITS.map((u) => (
        <TouchableOpacity key={u} style={[s.chip, unit === u && s.chipOn]} onPress={() => setUnit(u)}><Text style={[s.chipText, unit === u && s.chipTextOn]}>{u}</Text></TouchableOpacity>
      ))}</View>
      <TextInput style={s.input} placeholder={`Most you will pay per ${unit} (optional)`} placeholderTextColor="#94A3B8" keyboardType="numeric" value={maxPrice} onChangeText={setMaxPrice} />
      <TextInput style={s.input} placeholder="Deliver to (town or state)" placeholderTextColor="#94A3B8" value={location} onChangeText={setLocation} />
      <TextInput style={[s.input, { minHeight: 60, textAlignVertical: 'top' }]} multiline placeholder="Anything else (optional)" placeholderTextColor="#94A3B8" value={note} onChangeText={setNote} maxLength={300} />
      <Text style={s.fine}>Your phone number stays private. Farmers who reply can be called by you. Requests close after 30 days.</Text>
      <TouchableOpacity style={s.btn} onPress={submit} disabled={busy || crop.trim().length < 2 || !quantity || !location.trim()} activeOpacity={0.85}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Post request</Text>}
      </TouchableOpacity>
    </Sheet>
  );
}

function Reply({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: () => void }) {
  const [price, setPrice] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE_URL}/requests/${id}/reply`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ price: Number(price), message }) });
      if (!res.ok) return say('Reply', await fail(res, 'Could not send your reply.'));
      onDone();
    } finally { setBusy(false); }
  };
  return (
    <Sheet title="Your offer" onClose={onClose}>
      <TextInput style={s.input} placeholder="Your price per unit (₦)" placeholderTextColor="#94A3B8" keyboardType="numeric" value={price} onChangeText={setPrice} />
      <TextInput style={[s.input, { minHeight: 60, textAlignVertical: 'top' }]} multiline placeholder="Message (when, how much you have)" placeholderTextColor="#94A3B8" value={message} onChangeText={setMessage} maxLength={300} />
      <Text style={s.fine}>The buyer sees your name and phone number so they can call you.</Text>
      <TouchableOpacity style={s.btn} onPress={submit} disabled={busy || !price} activeOpacity={0.85}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Send offer</Text>}
      </TouchableOpacity>
    </Sheet>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F8FAF9' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8 },
  back: { fontSize: 16, color: '#1B4D3E', fontWeight: '700', width: 50 },
  title: { fontSize: 18, fontWeight: '800', color: '#12271F' },
  tabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 20, marginBottom: 4 },
  tab: { flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: '#D5E0D9', backgroundColor: '#fff' },
  tabOn: { backgroundColor: '#1B4D3E', borderColor: '#1B4D3E' },
  tabText: { fontWeight: '700', color: '#334155' },
  tabTextOn: { color: '#fff' },
  list: { padding: 20, paddingBottom: 120, gap: 12 },
  newBtn: { backgroundColor: '#236B4C', paddingVertical: 13, borderRadius: 12, alignItems: 'center' },
  newBtnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  note: { color: '#586B62', fontSize: 13, lineHeight: 18 },
  empty: { textAlign: 'center', color: '#586B62', marginTop: 40 },
  card: { backgroundColor: '#fff', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: '#E3EAE5', gap: 4 },
  crop: { fontSize: 16, fontWeight: '800', color: '#12271F' },
  meta: { color: '#586B62', fontSize: 13 },
  noteText: { color: '#334155', fontSize: 13, lineHeight: 18 },
  btn: { marginTop: 8, backgroundColor: '#236B4C', paddingVertical: 11, borderRadius: 12, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  done: { marginTop: 6, color: '#166534', fontWeight: '700' },
  reply: { marginTop: 8, padding: 10, borderRadius: 10, backgroundColor: '#F4F7F5' },
  replyTitle: { fontWeight: '700', color: '#12271F' },
  call: { marginTop: 4, color: '#1B4D3E', fontWeight: '800' },
  closeLink: { marginTop: 8, color: '#B91C1C', fontWeight: '700' },
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(15,23,20,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, maxHeight: '88%' },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  sheetTitle: { fontSize: 17, fontWeight: '800', color: '#12271F' },
  input: { marginTop: 10, borderWidth: 1, borderColor: '#CBD5D0', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: '#12271F', backgroundColor: '#fff' },
  row: { flexDirection: 'row', gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: '#F4F7F5', borderWidth: 1, borderColor: '#DCE5DF' },
  chipOn: { backgroundColor: '#236B4C', borderColor: '#236B4C' },
  chipText: { color: '#334155', fontWeight: '700', fontSize: 13 },
  chipTextOn: { color: '#fff' },
  fine: { marginTop: 10, color: '#586B62', fontSize: 12, lineHeight: 17 },
});

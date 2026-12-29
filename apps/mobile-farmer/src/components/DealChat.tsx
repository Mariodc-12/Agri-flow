import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;

/** Private chat between the buyer and seller of one deal. Opens on tap and refreshes every few seconds. */
export default function DealChat({ dealId, myId }: { dealId: string; myId: string }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<any[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const scroller = useRef<ScrollView>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/products/transactions/${dealId}/messages`);
      if (res.ok) setMessages(await res.json());
    } catch {}
  }, [dealId]);

  useEffect(() => {
    if (!open) return;
    load();
    const t = setInterval(load, 6000);
    return () => clearInterval(t);
  }, [open, load]);

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE_URL}/products/transactions/${dealId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        const msg = typeof d.message === 'string' ? d.message : 'Could not send your message.';
        return Platform.OS === 'web' ? alert(msg) : Alert.alert('Chat', msg);
      }
      setText('');
      await load();
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <TouchableOpacity style={styles.toggle} onPress={() => setOpen(true)} activeOpacity={0.8}>
        <Text style={styles.toggleText}>💬 Chat about this deal</Text>
      </TouchableOpacity>
    );
  }

  return (
    <View style={styles.box}>
      <View style={styles.head}>
        <Text style={styles.title}>Chat</Text>
        <TouchableOpacity onPress={() => setOpen(false)}><Text style={styles.close}>Hide</Text></TouchableOpacity>
      </View>
      <ScrollView ref={scroller} style={styles.list} nestedScrollEnabled onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: false })}>
        {messages.length === 0 && <Text style={styles.empty}>No messages yet. Ask about delivery, quality or timing here. Never share passwords or send money outside AgriFlow.</Text>}
        {messages.map((m) => {
          const mine = m.senderId === myId;
          return (
            <View key={m.id} style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
              <Text style={[styles.msg, mine && { color: '#fff' }]}>{m.body}</Text>
              <Text style={[styles.time, mine && { color: '#CFE5D8' }]}>{new Date(m.createdAt).toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' })}</Text>
            </View>
          );
        })}
      </ScrollView>
      <View style={styles.inputRow}>
        <TextInput style={styles.input} value={text} onChangeText={setText} placeholder="Type a message" placeholderTextColor="#94A3B8" maxLength={500} onSubmitEditing={send} returnKeyType="send" />
        <TouchableOpacity style={styles.send} onPress={send} disabled={busy || !text.trim()} activeOpacity={0.8}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.sendText}>Send</Text>}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  toggle: { marginTop: 10, alignItems: 'center', paddingVertical: 8 },
  toggleText: { color: '#1B4D3E', fontWeight: '700', fontSize: 13 },
  box: { marginTop: 10, borderRadius: 14, borderWidth: 1, borderColor: '#DCE6E0', backgroundColor: '#F8FAF9', overflow: 'hidden' },
  head: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 12, paddingTop: 10 },
  title: { fontSize: 13, fontWeight: '800', color: '#12271F' },
  close: { fontSize: 12.5, color: '#64748B', fontWeight: '700' },
  list: { maxHeight: 240, padding: 12 },
  empty: { fontSize: 12.5, color: '#64748B', lineHeight: 18 },
  bubble: { maxWidth: '82%', padding: 9, borderRadius: 12, marginBottom: 6 },
  mine: { alignSelf: 'flex-end', backgroundColor: '#1B4D3E' },
  theirs: { alignSelf: 'flex-start', backgroundColor: '#fff', borderWidth: 1, borderColor: '#E3EBE6' },
  msg: { fontSize: 14, color: '#12271F' },
  time: { fontSize: 10, color: '#94A3B8', marginTop: 3, alignSelf: 'flex-end' },
  inputRow: { flexDirection: 'row', gap: 8, padding: 10, borderTopWidth: 1, borderTopColor: '#E3EBE6' },
  input: { flex: 1, borderWidth: 1, borderColor: '#CBD5D0', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, backgroundColor: '#fff', color: '#12271F' },
  send: { backgroundColor: '#1B4D3E', paddingHorizontal: 16, borderRadius: 10, justifyContent: 'center' },
  sendText: { color: '#fff', fontWeight: '700' },
});

import React, { useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { uploadAvatar } from '../auth/uploadAvatar';
import { ActivityIndicator, Image, Alert, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;

/** Buyer reports a problem on a paid deal; AgriFlow then reviews it before any money moves. */
export default function ReportProblem({ dealId, onDone, rental }: { dealId: string; onDone: () => void; rental?: boolean }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [photos, setPhotos] = useState<string[]>([]);

  const say = (m: string) => (Platform.OS === 'web' ? alert(m) : Alert.alert('Report', m));

  const addPhoto = async () => {
    if (photos.length >= 3) return;
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.7 });
    if (!picked.canceled) setPhotos((p) => [...p, picked.assets[0].uri].slice(0, 3));
  };

  const submit = async () => {
    setBusy(true);
    try {
      const photoPublicIds: string[] = [];
      for (const uri of rental ? [] : photos) {
        const t = await fetch(`${API_BASE_URL}/payments/dispute-ticket`, { method: 'POST' });
        const ticket = await t.json().catch(() => ({}));
        if (!t.ok) return say(typeof ticket.message === 'string' ? ticket.message : 'Could not upload a photo. Remove the photos to send without them.');
        try {
          photoPublicIds.push(await uploadAvatar(uri, ticket));
        } catch (e: any) {
          return say(e?.message || 'Photo upload failed.');
        }
      }
      const res = await fetch(`${API_BASE_URL}${rental ? `/payments/bookings/${dealId}` : `/payments/${dealId}`}/dispute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason, photoPublicIds }),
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
      <View style={styles.photoRow}>
        {photos.map((u) => (
          <TouchableOpacity key={u} onPress={() => setPhotos((p) => p.filter((x) => x !== u))}>
            <Image source={{ uri: u }} style={styles.thumb} />
          </TouchableOpacity>
        ))}
        {!rental && photos.length < 3 && (
          <TouchableOpacity style={styles.addPhoto} onPress={addPhoto} activeOpacity={0.8}>
            <Text style={styles.addPhotoText}>📷 Add photo</Text>
          </TouchableOpacity>
        )}
      </View>
      {photos.length > 0 && <Text style={styles.hint}>Tap a photo to remove it.</Text>}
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
  photoRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10, alignItems: 'center' },
  thumb: { width: 56, height: 56, borderRadius: 8 },
  addPhoto: { paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: '#E5D9A8', backgroundColor: '#fff' },
  addPhotoText: { color: '#78350F', fontWeight: '700', fontSize: 13 },
  hint: { fontSize: 11, color: '#92400E', marginTop: 4 },
  btn: { marginTop: 10, backgroundColor: '#B45309', paddingVertical: 11, borderRadius: 12, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});

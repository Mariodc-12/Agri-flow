import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { uploadImage } from '../auth/uploadImage';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;

const ID_TYPES = [
  { key: 'NIN', label: 'NIN' },
  { key: 'VOTERS_CARD', label: "Voter's card" },
  { key: 'DRIVERS_LICENCE', label: "Driver's licence" },
  { key: 'INTL_PASSPORT', label: 'Int’l passport' },
];

interface Props {
  user: { id: string; kycStatus?: string; kycNote?: string | null };
  onBack: () => void;
  onUpdated: (fields: any) => void;
}

const say = (title: string, message: string) => {
  if (Platform.OS === 'web') alert(`${title}: ${message}`);
  else Alert.alert(title, message);
};

export default function KycScreen({ user, onBack, onUpdated }: Props) {
  const [status, setStatus] = useState(user.kycStatus ?? 'UNVERIFIED');
  const [note, setNote] = useState<string | null>(user.kycNote ?? null);
  const [idType, setIdType] = useState('NIN');
  const [idNumber, setIdNumber] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Always show the latest status from the server.
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/farmer/${user.id}`);
        if (res.ok) {
          const f = await res.json();
          setStatus(f.kycStatus ?? 'UNVERIFIED');
          setNote(f.kycNote ?? null);
          onUpdated({ kycStatus: f.kycStatus, kycNote: f.kycNote });
        }
      } catch {}
      setLoading(false);
    })();
  }, []);

  const pickPhoto = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      say('Permission needed', 'AgriFlow needs access to your photos to attach your ID.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.8,
    });
    if (!result.canceled) setPhoto(result.assets[0].uri);
  };

  const submit = async () => {
    const number = idNumber.replace(/\s+/g, '');
    if (idType === 'NIN' && !/^\d{11}$/.test(number)) {
      say('Check your NIN', 'A NIN is exactly 11 digits.');
      return;
    }
    if (number.length < 6) {
      say('Missing ID number', 'Enter the number on your ID.');
      return;
    }
    if (!photo) {
      say('Missing photo', 'Add a clear photo of your ID.');
      return;
    }
    setSubmitting(true);
    try {
      const ticketResponse = await fetch(`${API_BASE_URL}/farmer/kyc/upload-ticket`, { method: 'POST' });
      const ticketData = await ticketResponse.json();
      if (!ticketResponse.ok) throw new Error(ticketData.message || 'Could not authorize a secure ID upload.');
      const idPublicId = await uploadImage(photo, ticketData);
      const res = await fetch(`${API_BASE_URL}/farmer/kyc`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idType, idNumber: number, idPublicId }),
      });
      const data = await res.json();
      if (!res.ok) {
        say('Could not submit', typeof data.message === 'string' ? data.message : 'Please try again.');
        return;
      }
      setStatus(data.kycStatus);
      setNote(null);
      onUpdated({ kycStatus: data.kycStatus, kycNote: null });
    } catch (e: any) {
      say('Could not submit', e?.message || 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const canSubmit = status === 'UNVERIFIED' || status === 'REJECTED';

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <TouchableOpacity onPress={onBack} style={styles.back}>
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Verify your account</Text>
        <Text style={styles.subtitle}>
          Only verified farmers can post listings. Our team reviews your ID by hand.
        </Text>

        {loading ? (
          <ActivityIndicator color="#236B4C" style={{ marginTop: 30 }} />
        ) : status === 'VERIFIED' ? (
          <View style={[styles.banner, styles.ok]}>
            <Text style={styles.bannerTitle}>✓ You are verified</Text>
            <Text style={styles.bannerText}>You can post produce and machinery listings.</Text>
          </View>
        ) : status === 'PENDING' ? (
          <View style={[styles.banner, styles.wait]}>
            <Text style={styles.bannerTitle}>Under review</Text>
            <Text style={styles.bannerText}>
              We have your ID. You will get a notification and SMS once it has been reviewed.
            </Text>
          </View>
        ) : null}

        {!loading && status === 'REJECTED' && (
          <View style={[styles.banner, styles.bad]}>
            <Text style={styles.bannerTitle}>Not approved</Text>
            <Text style={styles.bannerText}>{note || 'Your ID could not be verified.'} Please submit again below.</Text>
          </View>
        )}

        {!loading && canSubmit && (
          <View style={styles.form}>
            <Text style={styles.label}>ID type</Text>
            <View style={styles.chips}>
              {ID_TYPES.map((t) => (
                <TouchableOpacity
                  key={t.key}
                  style={[styles.chip, idType === t.key && styles.chipActive]}
                  onPress={() => setIdType(t.key)}
                >
                  <Text style={[styles.chipText, idType === t.key && styles.chipTextActive]}>{t.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>{idType === 'NIN' ? 'NIN (11 digits)' : 'ID number'}</Text>
            <TextInput
              style={styles.input}
              value={idNumber}
              onChangeText={setIdNumber}
              placeholder={idType === 'NIN' ? '12345678901' : 'Number on your ID'}
              placeholderTextColor="#94A3B8"
              keyboardType={idType === 'NIN' ? 'number-pad' : 'default'}
              autoCapitalize="characters"
            />

            <Text style={styles.label}>Photo of your ID</Text>
            <TouchableOpacity style={styles.photoBox} onPress={pickPhoto} activeOpacity={0.8}>
              {photo ? (
                <Image source={{ uri: photo }} style={styles.photo} resizeMode="cover" />
              ) : (
                <Text style={styles.photoHint}>Tap to choose a clear photo{'\n'}(all four corners visible)</Text>
              )}
            </TouchableOpacity>

            <Text style={styles.privacy}>
              Your ID is used only to verify you and is reviewed by AgriFlow staff.
            </Text>

            <TouchableOpacity
              style={[styles.submit, submitting && styles.submitDisabled]}
              onPress={submit}
              disabled={submitting}
            >
              {submitting ? <ActivityIndicator color="white" /> : <Text style={styles.submitText}>Submit for review</Text>}
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4F7F5' },
  scroll: { padding: 20, paddingBottom: 60 },
  back: { marginBottom: 8 },
  backText: { color: '#236B4C', fontWeight: '700', fontSize: 14 },
  title: { fontSize: 26, fontWeight: '800', color: '#123A2B', letterSpacing: -0.5 },
  subtitle: { fontSize: 14, color: '#586B62', marginTop: 6, lineHeight: 20, marginBottom: 18 },
  banner: { borderRadius: 14, padding: 16, marginBottom: 16, borderWidth: 1 },
  ok: { backgroundColor: '#E8F6EE', borderColor: '#B7E1C8' },
  wait: { backgroundColor: '#FFF7E0', borderColor: '#F3DE9B' },
  bad: { backgroundColor: '#FDECEC', borderColor: '#F4BDBD' },
  bannerTitle: { fontSize: 16, fontWeight: '800', color: '#123A2B' },
  bannerText: { fontSize: 13, color: '#44564D', marginTop: 4, lineHeight: 19 },
  form: { backgroundColor: 'white', borderRadius: 18, padding: 18, borderWidth: 1, borderColor: '#DCE5DF' },
  label: { fontSize: 12, fontWeight: '700', color: '#1E293B', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8, marginTop: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 12, backgroundColor: '#F4F7F5', borderWidth: 1, borderColor: '#DCE5DF' },
  chipActive: { backgroundColor: '#236B4C', borderColor: '#236B4C' },
  chipText: { fontSize: 13, fontWeight: '600', color: '#586B62' },
  chipTextActive: { color: 'white' },
  input: { backgroundColor: '#F4F7F5', borderWidth: 1.5, borderColor: '#DCE5DF', borderRadius: 12, padding: 14, fontSize: 16, color: '#0F172A', marginBottom: 12 },
  photoBox: { height: 190, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#B7C9BE', backgroundColor: '#F4F7F5', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  photo: { width: '100%', height: '100%' },
  photoHint: { textAlign: 'center', color: '#586B62', fontSize: 13, lineHeight: 19 },
  privacy: { fontSize: 12, color: '#586B62', marginTop: 12, lineHeight: 17 },
  submit: { backgroundColor: '#236B4C', padding: 16, borderRadius: 14, alignItems: 'center', marginTop: 16 },
  submitDisabled: { backgroundColor: '#C8DED0' },
  submitText: { color: 'white', fontWeight: '800', fontSize: 16 },
});

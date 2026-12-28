import React, { useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, SafeAreaView,
  ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import BrandLogo from '../components/BrandLogo';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;

export default function ResetPasswordScreen({ token, onComplete }: { token: string; onComplete: () => void }) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (!token) {
      alert('This reset link is missing its token. Request a new one.');
      return;
    }
    if (password.length < 8) {
      alert('Your new password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      alert('The passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/farmer/password/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword: password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.message === 'string' ? data.message : 'This reset link is invalid or expired.');
      alert('Your password has been updated. You can now log in.');
      onComplete();
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Could not reset your password. Request a new link.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.card}>
            <View style={styles.brand}><BrandLogo /></View>
            <Text style={styles.title}>Choose a new password</Text>
            <Text style={styles.subtitle}>Your reset link is single-use and expires after 30 minutes.</Text>
            <Text style={styles.label}>New password</Text>
            <TextInput style={styles.input} value={password} onChangeText={setPassword} placeholder="At least 8 characters" secureTextEntry autoCapitalize="none" editable={!loading} />
            <Text style={[styles.label, styles.secondLabel]}>Confirm new password</Text>
            <TextInput style={styles.input} value={confirmPassword} onChangeText={setConfirmPassword} placeholder="Enter the password again" secureTextEntry autoCapitalize="none" editable={!loading} onSubmitEditing={submit} />
            <TouchableOpacity style={[styles.button, loading && styles.disabled]} onPress={submit} disabled={loading}>
              {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Update password</Text>}
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4F7F5' },
  flex: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 450, alignSelf: 'center', backgroundColor: '#fff', borderRadius: 24, padding: 26 },
  brand: { alignItems: 'center', marginBottom: 22 },
  title: { color: '#123A2B', fontSize: 25, fontWeight: '800', textAlign: 'center' },
  subtitle: { color: '#64748B', fontSize: 14, lineHeight: 21, textAlign: 'center', marginTop: 10, marginBottom: 26 },
  label: { color: '#1E293B', fontSize: 12, fontWeight: '700', marginBottom: 8, textTransform: 'uppercase' },
  secondLabel: { marginTop: 18 },
  input: { backgroundColor: '#F4F7F5', borderWidth: 1.5, borderColor: '#DCE5DF', borderRadius: 12, padding: 16, fontSize: 16, color: '#0F172A' },
  button: { backgroundColor: '#236B4C', padding: 17, borderRadius: 14, alignItems: 'center', marginTop: 24 },
  disabled: { opacity: 0.6 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});

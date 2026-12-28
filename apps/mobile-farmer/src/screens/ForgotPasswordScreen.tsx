import React, { useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, SafeAreaView,
  ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import BrandLogo from '../components/BrandLogo';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;

export default function ForgotPasswordScreen({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  const submit = async () => {
    const value = email.trim().toLowerCase();
    if (!value || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) {
      alert('Enter the email address linked to your AgriFlow account.');
      return;
    }
    setLoading(true);
    setMessage('');
    try {
      const response = await fetch(`${API_BASE_URL}/farmer/password/forgot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: value }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.message === 'string' ? data.message : 'Unable to request a reset link.');
      setMessage('If an account exists for that email, reset instructions have been sent. Open the link on your phone with AgriFlow installed.');
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Could not reach AgriFlow. Try again.');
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
            <Text style={styles.title}>Reset your password</Text>
            <Text style={styles.subtitle}>Enter the email address on your AgriFlow account. We’ll send a one-time reset link.</Text>
            <Text style={styles.label}>Email address</Text>
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!loading}
            />
            {message ? <Text style={styles.message}>{message}</Text> : null}
            <TouchableOpacity style={[styles.button, loading && styles.disabled]} onPress={submit} disabled={loading}>
              {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Send reset link</Text>}
            </TouchableOpacity>
            <TouchableOpacity style={styles.back} onPress={onBack} disabled={loading}>
              <Text style={styles.backText}>Back to log in</Text>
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
  input: { backgroundColor: '#F4F7F5', borderWidth: 1.5, borderColor: '#DCE5DF', borderRadius: 12, padding: 16, fontSize: 16, color: '#0F172A' },
  message: { color: '#236B4C', fontSize: 13, lineHeight: 19, marginTop: 14 },
  button: { backgroundColor: '#236B4C', padding: 17, borderRadius: 14, alignItems: 'center', marginTop: 18 },
  disabled: { opacity: 0.6 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  back: { alignItems: 'center', marginTop: 20, padding: 8 },
  backText: { color: '#236B4C', fontSize: 14, fontWeight: '700' },
});

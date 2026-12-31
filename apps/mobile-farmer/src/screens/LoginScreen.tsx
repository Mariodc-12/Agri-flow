import React, { useState } from 'react';
import { LanguagePicker, useT } from '../i18n';
import BrandLogo from '../components/BrandLogo';
import { 
  View, 
  Text, 
  StyleSheet, 
  TextInput, 
  TouchableOpacity, 
  ActivityIndicator, 
  KeyboardAvoidingView, 
  Platform, 
  ScrollView 
} from 'react-native';

interface LoginProps {
  onLoginSuccess: (identifier: string, password: string) => Promise<void>;
  onRegisterPress: () => void;
  onForgotPasswordPress: () => void;
  onWelcomePress: () => void;
}

export default function LoginScreen({ onLoginSuccess, onRegisterPress, onForgotPasswordPress, onWelcomePress }: LoginProps) {
  const t = useT();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLoginPress = async () => {
    if (!identifier.trim() || !password) {
      alert('Please enter your email or username and your password.');
      return;
    }
    setLoading(true);
    try {
      await onLoginSuccess(identifier.trim(), password);
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView 
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.container}
    >
      <ScrollView contentContainerStyle={styles.scrollContainer}>
        <View style={styles.card}>
          <TouchableOpacity onPress={onWelcomePress} style={styles.backHome} disabled={loading}>
            <Text style={styles.backHomeText}>← Back to AgriFlow home</Text>
          </TouchableOpacity>
          {/* Header Section */}
          <View style={styles.header}>
            <View style={styles.brandLogoWrap}>
              <BrandLogo />
            </View>
            <Text style={styles.subtitle}>{t('Welcome back! Log in to manage your farm.')}</Text>
          </View>

          {/* Form Section */}
          <View style={styles.form}>
            <View style={styles.inputGroup}>
              <Text style={styles.label}>{t('Email or Username')}</Text>
              <TextInput
                style={styles.input}
                placeholder="you@example.com or username"
                placeholderTextColor="#94A3B8"
                autoCapitalize="none"
                autoCorrect={false}
                value={identifier}
                onChangeText={setIdentifier}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>{t('Password')}</Text>
              <TextInput
                style={styles.input}
                placeholder="Your password"
                placeholderTextColor="#94A3B8"
                secureTextEntry
                autoCapitalize="none"
                value={password}
                onChangeText={setPassword}
                onSubmitEditing={handleLoginPress}
              />
            </View>

            <TouchableOpacity style={styles.forgotLinkWrap} onPress={onForgotPasswordPress} disabled={loading}>
              <Text style={styles.forgotLink}>{t('Forgot password?')}</Text>
            </TouchableOpacity>

            <TouchableOpacity 
              style={[styles.button, loading && styles.buttonDisabled]} 
              onPress={handleLoginPress} 
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="white" />
              ) : (
                <Text style={styles.buttonText}>{t('Log In')}</Text>
              )}
            </TouchableOpacity>

            {/* Link back to registration for new users */}
            <View style={styles.registerRow}>
              <Text style={styles.registerPrompt}>{t('New to AgriFlow?')}</Text>
              <TouchableOpacity onPress={onRegisterPress} disabled={loading}>
                <Text style={styles.registerLink}> {t('Create an account')}</Text>
              </TouchableOpacity>
            </View>

            <View style={{ marginBottom: 14 }}><LanguagePicker /></View>
            <Text style={styles.footerText}>
              By logging in, you agree to the AgriFlow Terms of Service.
            </Text>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F4F7F5',
  },
  scrollContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: '#FFFFFF',
    width: '100%',
    maxWidth: 450,
    borderRadius: 24,
    paddingVertical: 40,
    paddingHorizontal: 25,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.1,
    shadowRadius: 20,
    elevation: 10,
  },
  backHome: { alignSelf: 'flex-start', marginBottom: 18, paddingVertical: 4 },
  backHomeText: { color: '#236B4C', fontSize: 12, fontWeight: '700' },
  header: {
    alignItems: 'center',
    marginBottom: 32,
  },
  brandLogoWrap: { alignItems: 'center', marginBottom: 18 },
  logoIcon: {
    width: 60,
    height: 60,
    backgroundColor: '#D1FAE5',
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  logoTextIcon: {
    fontSize: 30,
  },
  title: {
    color: '#123A2B',
    fontSize: 26,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  subtitle: {
    color: '#236B4C',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 8,
    paddingHorizontal: 20,
    lineHeight: 20,
  },
  form: {
    width: '100%',
  },
  inputGroup: {
    marginBottom: 20,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  input: {
    backgroundColor: '#F4F7F5',
    borderWidth: 1.5,
    borderColor: '#DCE5DF',
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    color: '#0F172A',
  },
  forgotLinkWrap: { alignSelf: 'flex-end', marginTop: -8, marginBottom: 6, paddingVertical: 6 },
  forgotLink: { color: '#236B4C', fontSize: 13, fontWeight: '700' },
  button: {
    backgroundColor: '#236B4C',
    padding: 18,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 12,
    shadowColor: '#236B4C',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 5,
  },
  buttonDisabled: {
    backgroundColor: '#C8DED0',
  },
  buttonText: {
    color: 'white',
    fontSize: 17,
    fontWeight: 'bold',
  },
  registerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 20,
  },
  registerPrompt: {
    color: '#586B62',
    fontSize: 14,
  },
  registerLink: {
    color: '#236B4C',
    fontSize: 14,
    fontWeight: '700',
  },
  footerText: {
    textAlign: 'center',
    color: '#586B62',
    fontSize: 12,
    marginTop: 24,
    lineHeight: 18,
  },
});
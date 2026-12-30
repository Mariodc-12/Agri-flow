import React, { useState } from 'react';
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

export interface RegisterData {
  name: string;
  location: string;
  phone: string;
  email: string;
  username: string;
  password: string;
  accountType: 'BUYER' | 'FARMER' | 'BOTH';
  phoneCode?: string;
}

interface RegisterProps {
  onOpenLegal?: (kind: 'terms' | 'privacy') => void;
  onRegisterSuccess: (data: RegisterData) => Promise<void>;
  onLoginPress: () => void;
  onWelcomePress: () => void;
}

export default function RegisterScreen({ onRegisterSuccess, onLoginPress, onOpenLegal, onWelcomePress }: RegisterProps) {
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [accountType, setAccountType] = useState<'BUYER' | 'FARMER' | 'BOTH' | ''>('');
  const [loading, setLoading] = useState(false);
  const [codeStep, setCodeStep] = useState(false);
  const [code, setCode] = useState('');

  const handleRegisterPress = async () => {
    if (!accountType || !name.trim() || !location.trim() || !phone.trim() || !email.trim() || !username.trim() || !password) {
      alert('Please fill in all fields to join AgriFlow.');
      return;
    }
    if (password.length < 8) {
      alert('Your password must be at least 8 characters.');
      return;
    }
    setLoading(true);
    try {
      // Phone check: ask the server to text a code (it answers required:false while the check is off).
      if (!codeStep) {
        const res = await fetch(`${process.env.EXPO_PUBLIC_API_URL}/farmer/phone/send-code`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: phone.trim() }),
        });
        const info = await res.json().catch(() => ({}));
        if (!res.ok) {
          alert(typeof info.message === 'string' ? info.message : 'Could not send a verification code.');
          return;
        }
        if (info.required) {
          setCodeStep(true);
          alert('We sent a 6-digit code to your phone. Enter it below, then tap Join AgriFlow again.');
          return;
        }
      } else if (!/^\d{6}$/.test(code.trim())) {
        alert('Enter the 6-digit code we sent to your phone.');
        return;
      }
      await onRegisterSuccess({
        name: name.trim(),
        location: location.trim(),
        phone: phone.trim(),
        email: email.trim(),
        username: username.trim(),
        password,
        accountType,
        ...(codeStep ? { phoneCode: code.trim() } : {}),
      });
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
            <Text style={styles.subtitle}>Empowering the next generation of Nigerian farmers</Text>
          </View>

          {/* Form Section */}
          <View style={styles.form}>
            <View style={styles.inputGroup}>
              <Text style={styles.label}>How will you use AgriFlow?</Text>
              <View style={styles.roleOptions}>
                {([
                  { value: 'BUYER', title: 'Buyer', hint: 'Buy produce and rent equipment' },
                  { value: 'FARMER', title: 'Farmer', hint: 'Sell produce and list machinery' },
                  { value: 'BOTH', title: 'Both', hint: 'Buy and sell on AgriFlow' },
                ] as const).map(option => (
                  <TouchableOpacity
                    key={option.value}
                    style={[styles.roleOption, accountType === option.value && styles.roleOptionActive]}
                    onPress={() => setAccountType(option.value)}
                    disabled={loading}
                  >
                    <Text style={[styles.roleTitle, accountType === option.value && styles.roleTitleActive]}>{option.title}</Text>
                    <Text style={styles.roleHint}>{option.hint}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Full Name</Text>
              <TextInput 
                style={styles.input} 
                placeholder="e.g. Segun Adebayo" 
                placeholderTextColor="#94A3B8"
                value={name} 
                onChangeText={setName} 
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Your Location</Text>
              <TextInput 
                style={styles.input} 
                placeholder="e.g. Ibadan, Oyo State" 
                placeholderTextColor="#94A3B8"
                value={location} 
                onChangeText={setLocation} 
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Phone Number</Text>
              <TextInput 
                style={styles.input} 
                placeholder="0801 234 5678" 
                placeholderTextColor="#94A3B8"
                keyboardType="phone-pad"
                value={phone} 
                onChangeText={(v) => { setPhone(v); if (codeStep) { setCodeStep(false); setCode(''); } }} 
              />
            </View>

            {codeStep && (
              <View style={styles.inputGroup}>
                <Text style={styles.label}>Verification code</Text>
                <TextInput
                  style={styles.input}
                  placeholder="6-digit code"
                  placeholderTextColor="#94A3B8"
                  keyboardType="number-pad"
                  maxLength={6}
                  value={code}
                  onChangeText={setCode}
                />
                <TouchableOpacity onPress={() => { setCodeStep(false); setCode(''); }} disabled={loading}>
                  <Text style={{ color: '#236B4C', fontWeight: '700', fontSize: 12, marginTop: 8 }}>Send a new code</Text>
                </TouchableOpacity>
              </View>
            )}

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Email</Text>
              <TextInput
                style={styles.input}
                placeholder="you@example.com"
                placeholderTextColor="#94A3B8"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                value={email}
                onChangeText={setEmail}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Username</Text>
              <TextInput
                style={styles.input}
                placeholder="letters, numbers, . or _"
                placeholderTextColor="#94A3B8"
                autoCapitalize="none"
                autoCorrect={false}
                value={username}
                onChangeText={setUsername}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Password</Text>
              <TextInput
                style={styles.input}
                placeholder="At least 8 characters"
                placeholderTextColor="#94A3B8"
                secureTextEntry
                autoCapitalize="none"
                value={password}
                onChangeText={setPassword}
              />
            </View>

            <TouchableOpacity 
              style={[styles.button, loading && styles.buttonDisabled]} 
              onPress={handleRegisterPress} 
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="white" />
              ) : (
                <Text style={styles.buttonText}>Create My Account</Text>
              )}
            </TouchableOpacity>

            {/* Login link for existing users */}
            <View style={styles.loginRow}>
              <Text style={styles.loginPrompt}>Already have an account?</Text>
              <TouchableOpacity onPress={onLoginPress} disabled={loading}>
                <Text style={styles.loginLink}> Log In</Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.footerText}>
              By joining, you agree to the AgriFlow{' '}
              <Text style={{ textDecorationLine: 'underline' }} onPress={() => onOpenLegal?.('terms')}>Terms of Use</Text>
              {' '}and{' '}
              <Text style={{ textDecorationLine: 'underline' }} onPress={() => onOpenLegal?.('privacy')}>Privacy Policy</Text>.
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
  roleOptions: { gap: 8 },
  roleOption: { borderWidth: 1.5, borderColor: '#DCE5DF', borderRadius: 12, padding: 12, backgroundColor: '#F8FAF9' },
  roleOptionActive: { borderColor: '#236B4C', backgroundColor: '#EAF5EE' },
  roleTitle: { color: '#1E293B', fontSize: 14, fontWeight: '700' },
  roleTitleActive: { color: '#236B4C' },
  roleHint: { color: '#64748B', fontSize: 12, marginTop: 3 },
  input: {
    backgroundColor: '#F4F7F5',
    borderWidth: 1.5,
    borderColor: '#DCE5DF',
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    color: '#0F172A',
  },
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
  loginRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 20,
  },
  loginPrompt: {
    color: '#586B62',
    fontSize: 14,
  },
  loginLink: {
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
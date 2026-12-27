import React, { useState } from 'react';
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

interface RegisterProps {
  onRegisterSuccess: (name: string, location: string, phone: string) => void;
  onLoginPress: () => void;
}

export default function RegisterScreen({ onRegisterSuccess, onLoginPress }: RegisterProps) {
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRegisterPress = () => {
    if (!name || !location || !phone) {
      alert("Please fill in all fields to join AgriFlow.");
      return;
    }
    setLoading(true);
    // Passing data up to App.tsx
    onRegisterSuccess(name, location, phone);
    // Note: setLoading(false) is usually handled by the parent or a navigation change
  };

  return (
    <KeyboardAvoidingView 
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.container}
    >
      <ScrollView contentContainerStyle={styles.scrollContainer}>
        <View style={styles.card}>
          {/* Header Section */}
          <View style={styles.header}>
            <View style={styles.logoIcon}>
              <Text style={styles.logoTextIcon}>🌿</Text>
            </View>
            <Text style={styles.title}>AgriFlow</Text>
            <Text style={styles.subtitle}>Empowering the next generation of Nigerian farmers</Text>
          </View>

          {/* Form Section */}
          <View style={styles.form}>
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
              <Text style={styles.label}>Farm Location</Text>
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
                onChangeText={setPhone} 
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
              By joining, you agree to the AgriFlow Terms of Service.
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
    backgroundColor: '#064E3B', // Deep Emerald background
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
  header: {
    alignItems: 'center',
    marginBottom: 32,
  },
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
    color: '#064E3B',
    fontSize: 26,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  subtitle: {
    color: '#059669',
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
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    color: '#0F172A',
  },
  button: {
    backgroundColor: '#059669',
    padding: 18,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 12,
    shadowColor: '#059669',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 5,
  },
  buttonDisabled: {
    backgroundColor: '#A7F3D0',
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
    color: '#64748B',
    fontSize: 14,
  },
  loginLink: {
    color: '#059669',
    fontSize: 14,
    fontWeight: '700',
  },
  footerText: {
    textAlign: 'center',
    color: '#64748B',
    fontSize: 12,
    marginTop: 24,
    lineHeight: 18,
  },
});
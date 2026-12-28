import React, { useState } from 'react';
import BrandLogo from '../components/BrandLogo';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  SafeAreaView,
  StatusBar,
  KeyboardAvoidingView,
} from 'react-native';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;

interface EditProfileProps {
  user: { id: string; name: string; location: string; phone: string };
  onSaved: (updated: { name: string; location: string }) => void;
  onCancel: () => void;
}

export default function EditProfileScreen({ user, onSaved, onCancel }: EditProfileProps) {
  const [name, setName] = useState(user.name || '');
  const [location, setLocation] = useState(user.location || '');
  const [loading, setLoading] = useState(false);
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [pwLoading, setPwLoading] = useState(false);

  const handleChangePassword = async () => {
    if (newPw.length < 8) {
      showAlert('Password too short', 'Use at least 8 characters.');
      return;
    }
    setPwLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/farmer/password`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: currentPw, newPassword: newPw }),
      });
      if (res.ok) {
        setCurrentPw('');
        setNewPw('');
        showAlert('Password changed ✅', 'Use your new password next time you log in.');
      } else {
        const d = await res.json().catch(() => ({}));
        showAlert('Error', typeof d.message === 'string' ? d.message : 'Could not change password.');
      }
    } catch {
      showAlert('Network Error', 'Unable to connect to AgriFlow servers.');
    } finally {
      setPwLoading(false);
    }
  };

  const showAlert = (title: string, message: string, onOk?: () => void) => {
    if (Platform.OS === 'web') {
      alert(`${title}: ${message}`);
      if (onOk) onOk();
    } else {
      Alert.alert(title, message, [{ text: 'OK', onPress: onOk }]);
    }
  };

  const handleSave = async () => {
    if (!name.trim() || !location.trim()) {
      showAlert('Missing Fields', 'Please fill in both your name and location.');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/farmer/${user.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), location: location.trim() }),
      });

      if (response.ok) {
        showAlert('Saved ✅', 'Your profile has been updated.', () => {
          onSaved({ name: name.trim(), location: location.trim() });
        });
      } else {
        const errorData = await response.json();
        showAlert('Error', errorData.message || 'Could not update your profile.');
      }
    } catch (error) {
      showAlert('Network Error', 'Unable to connect to AgriFlow servers.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#F4F7F5" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <View style={styles.headerContainer}>
        <BrandLogo />
          <TouchableOpacity onPress={onCancel} style={styles.backButton}>
            <Text style={styles.backButtonText}>← Back</Text>
          </TouchableOpacity>
          <Text style={styles.title}>Edit Profile 👤</Text>
          <Text style={styles.subtitle}>Update your name and farm location</Text>
        </View>

        <ScrollView keyboardShouldPersistTaps="handled">
        <View style={styles.form}>
          <View style={styles.inputGroup}>
            <Text style={styles.label}>Full Name</Text>
            <TextInput
              style={styles.input}
              placeholder="Your name"
              placeholderTextColor="#94A3B8"
              value={name}
              onChangeText={setName}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Location</Text>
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
            <View style={styles.lockedInput}>
              <Text style={styles.lockedInputText}>{user.phone}</Text>
              <Text style={styles.lockedTag}>🔒 Fixed</Text>
            </View>
            <Text style={styles.hint}>Phone number can't be changed since it's used to log in.</Text>
          </View>

          <TouchableOpacity
            style={[styles.saveButton, loading && styles.saveButtonDisabled]}
            onPress={handleSave}
            disabled={loading}
            activeOpacity={0.8}
          >
            {loading ? <ActivityIndicator color="white" /> : <Text style={styles.saveButtonText}>Save Changes</Text>}
          </TouchableOpacity>

          <View style={[styles.inputGroup, { marginTop: 28 }]}>
            <Text style={styles.label}>Change password</Text>
            <TextInput
              style={[styles.input, { marginBottom: 10 }]}
              placeholder="Current password"
              placeholderTextColor="#94A3B8"
              secureTextEntry
              value={currentPw}
              onChangeText={setCurrentPw}
            />
            <TextInput
              style={styles.input}
              placeholder="New password (8+ characters)"
              placeholderTextColor="#94A3B8"
              secureTextEntry
              value={newPw}
              onChangeText={setNewPw}
            />
          </View>
          <TouchableOpacity
            style={[styles.saveButton, pwLoading && styles.saveButtonDisabled]}
            onPress={handleChangePassword}
            disabled={pwLoading || !currentPw || !newPw}
            activeOpacity={0.8}
          >
            {pwLoading ? <ActivityIndicator color="white" /> : <Text style={styles.saveButtonText}>Update password</Text>}
          </TouchableOpacity>
        </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F4F7F5',
  },
  headerContainer: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 12,
  },
  backButton: {
    marginBottom: 8,
  },
  backButtonText: {
    fontSize: 14,
    color: '#236B4C',
    fontWeight: '700',
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 13,
    color: '#586B62',
    marginTop: 2,
  },
  form: {
    padding: 24,
  },
  inputGroup: {
    marginBottom: 20,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 8,
    color: '#334155',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  input: {
    backgroundColor: 'white',
    borderWidth: 1,
    borderColor: '#DCE5DF',
    borderRadius: 14,
    height: 50,
    paddingHorizontal: 14,
    fontSize: 15,
    color: '#0F172A',
  },
  lockedInput: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#F4F7F5',
    borderWidth: 1,
    borderColor: '#DCE5DF',
    borderRadius: 14,
    height: 50,
    paddingHorizontal: 14,
  },
  lockedInputText: {
    fontSize: 15,
    color: '#586B62',
    fontWeight: '600',
  },
  lockedTag: {
    fontSize: 11,
    color: '#94A3B8',
    fontWeight: '700',
  },
  hint: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 6,
  },
  saveButton: {
    backgroundColor: '#236B4C',
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    shadowColor: '#236B4C',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 3,
  },
  saveButtonDisabled: {
    backgroundColor: '#C8DED0',
  },
  saveButtonText: {
    color: 'white',
    fontWeight: '700',
    fontSize: 16,
  },
});
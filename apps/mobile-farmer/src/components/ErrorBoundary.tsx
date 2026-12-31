import React from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

/** Catches a crash in any screen so the user sees a recovery message instead of a blank page. */
export default class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { console.error('Screen crashed', error); }
  private retry = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') window.location.reload();
    else this.setState({ failed: false });
  };
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <View style={styles.wrap}>
        <Text style={styles.title}>Something went wrong</Text>
        <Text style={styles.body}>Sorry, this screen hit a problem. Your data is safe.</Text>
        <TouchableOpacity style={styles.btn} onPress={this.retry} accessibilityRole="button">
          <Text style={styles.btnText}>Try again</Text>
        </TouchableOpacity>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: '#F8FAF9' },
  title: { fontSize: 20, fontWeight: '800', color: '#0F2D1E', marginBottom: 8 },
  body: { fontSize: 14, color: '#475569', textAlign: 'center', marginBottom: 20 },
  btn: { backgroundColor: '#236B4C', paddingHorizontal: 24, paddingVertical: 12, borderRadius: 12 },
  btnText: { color: '#fff', fontWeight: '800' },
});

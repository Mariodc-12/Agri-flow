import React from 'react';
import { StyleSheet, Text } from 'react-native';

/** "★ 4.7 (12)" for rated sellers, "New seller" otherwise. */
export default function RatingLine({ avg, count }: { avg?: number | null; count?: number }) {
  if (!count || avg == null) return <Text style={styles.none}>No ratings yet</Text>;
  return (
    <Text style={styles.line} accessibilityLabel={`Rated ${avg} out of 5 by ${count} ${count === 1 ? 'buyer' : 'buyers'}`}>
      <Text style={styles.star}>★</Text> {avg.toFixed(1)} <Text style={styles.count}>({count})</Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  line: { fontSize: 11, fontWeight: '700', color: '#172923', marginTop: 1 },
  star: { color: '#E0A800' },
  count: { fontWeight: '500', color: '#7A8B83' },
  none: { fontSize: 11, color: '#7A8B83', marginTop: 1 },
});

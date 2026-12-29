import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

interface AvatarProps {
  name?: string;
  uri?: string | null;
  size?: number;
  color?: string;
}

/** Profile picture with the first letter of the name as the fallback. */
export default function Avatar({ name, uri, size = 88, color = '#236B4C' }: AvatarProps) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [uri]);
  const initial = name?.trim() ? name.trim().charAt(0).toUpperCase() : 'A';
  const box = { width: size, height: size, borderRadius: size / 2 };

  if (uri && !failed) {
    return (
      <Image
        source={{ uri }}
        style={[styles.base, box, { backgroundColor: color }]}
        onError={() => setFailed(true)}
        accessibilityLabel={name ? `${name}'s profile picture` : 'Profile picture'}
      />
    );
  }
  return (
    <View style={[styles.base, box, styles.center, { backgroundColor: color }]}>
      <Text style={{ color: 'white', fontWeight: '800', fontSize: size * 0.41, lineHeight: size * 0.5, textAlign: 'center' }}>
        {initial}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: { overflow: 'hidden', borderWidth: 3, borderColor: 'rgba(255,255,255,0.35)' },
  center: { alignItems: 'center', justifyContent: 'center' },
});

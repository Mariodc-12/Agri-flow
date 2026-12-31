import { optimizeImage } from '../lib/image';
import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

interface AvatarProps {
  name?: string;
  uri?: string | null;
  size?: number;
  color?: string;
  /** Show a small gold star for verified sellers. */
  verified?: boolean;
  textColor?: string;
}

/** Profile picture with the first letter of the name as the fallback. */
export default function Avatar({ name, uri, size = 88, color = '#236B4C', verified = false, textColor = 'white' }: AvatarProps) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [uri]);
  const initial = name?.trim() ? name.trim().charAt(0).toUpperCase() : 'A';
  const box = { width: size, height: size, borderRadius: size / 2 };

  const badgeSize = Math.max(16, Math.round(size * 0.36));
  const badge = verified ? (
    <View
      style={[styles.badge, { width: badgeSize, height: badgeSize, borderRadius: badgeSize / 2 }]}
      accessibilityLabel="Verified seller"
    >
      <Text style={{ color: '#E0A800', fontSize: badgeSize * 0.7, lineHeight: badgeSize * 0.85, textAlign: 'center' }}>★</Text>
    </View>
  ) : null;

  const face = uri && !failed ? (
    <Image
      source={{ uri: optimizeImage(uri, Math.max(160, size * 2)) }}
      style={[styles.base, box, { backgroundColor: color }]}
      onError={() => setFailed(true)}
      accessibilityLabel={name ? `${name}'s profile picture` : 'Profile picture'}
    />
  ) : (
    <View style={[styles.base, box, styles.center, { backgroundColor: color }]}>
      <Text style={{ color: textColor, fontWeight: '800', fontSize: size * 0.41, lineHeight: size * 0.5, textAlign: 'center' }}>
        {initial}
      </Text>
    </View>
  );

  return (
    <View style={{ width: size, height: size }}>
      {face}
      {badge}
    </View>
  );
}

const styles = StyleSheet.create({
  base: { overflow: 'hidden', borderWidth: 3, borderColor: 'rgba(255,255,255,0.35)' },
  center: { alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', right: -3, bottom: -3, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#E7D9A8' },
});

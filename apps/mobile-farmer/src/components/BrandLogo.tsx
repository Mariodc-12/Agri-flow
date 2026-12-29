import React from 'react';
import { Image, StyleSheet, View } from 'react-native';

// 454x138 source (3x) so it stays sharp on high-density screens.
const LOGO = require('../../assets/agriflow-logo.png');

export default function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]} accessibilityLabel="AgriFlow">
      <Image source={LOGO} style={[styles.image, compact && styles.imageCompact]} resizeMode="contain" />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: 151, height: 46, justifyContent: 'center' },
  image: { width: 151, height: 46 },
  wrapCompact: { width: 112, height: 34 },
  imageCompact: { width: 112, height: 34 },
});

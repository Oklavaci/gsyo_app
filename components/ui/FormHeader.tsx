import React from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { Text } from './Text';
import { colors, spacing } from './theme';
export function FormHeader({ title }: { title: string }) {
  return <View style={styles.row}>
    <Text variant="h1" accessibilityRole="header" style={{ flex: 1 }}>{title}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel="Close form" onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/home')} style={styles.close}>
      <Text variant="h2" tone="secondary">×</Text>
    </Pressable>
  </View>;
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  close: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceMuted, alignItems: 'center', justifyContent: 'center' },
});

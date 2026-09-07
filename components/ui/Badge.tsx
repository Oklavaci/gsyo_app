import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Text } from './Text';
import { colors, radii, spacing } from './theme';

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'manager' | 'admin' }) {
  const bg = tone === 'manager' ? colors.managerBadgeBg : tone === 'admin' ? colors.accentSoft : colors.surfaceMuted;
  const fg = tone === 'manager' ? colors.managerBadge : tone === 'admin' ? colors.accent : colors.textSecondary;
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text variant="label" style={{ color: fg }}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radii.sm,
  },
});

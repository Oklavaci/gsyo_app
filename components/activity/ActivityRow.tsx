import React from 'react';
import { Pressable, View, StyleSheet } from 'react-native';
import { Text } from '../ui/Text';
import { colors, spacing } from '../ui/theme';
import { formatTRY } from '../../utils/format';
import type { ActivityItem } from '../../hooks/useActivityFeed';

const KIND_ICON: Record<string, string> = {
  BUY: '↗',
  SELL: '↘',
  DIVIDEND: '＋',
  INTEREST: '＋',
  FEE: '－',
  TAX: '－',
  CONTRIBUTION: '＋',
  DISTRIBUTION: '↘',
  VALUATION: '≈',
};

export function ActivityRow({ item, onPress }: { item: ActivityItem; onPress?: () => void }) {
  const isPositive = !item.isNegativeCashflow;
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} disabled={!onPress} onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.iconWrap}>
        <Text variant="bodyMedium" tone="secondary">
          {KIND_ICON[item.kind] ?? '•'}
        </Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="bodyMedium">{item.title.replace(item.kind, item.kind.charAt(0) + item.kind.slice(1).toLowerCase())}</Text>
        <Text variant="caption" tone="tertiary">
          {new Date(item.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}
          {item.subtitle ? ` · ${item.subtitle}` : ''}
        </Text>
      </View>
      <Text variant="bodyMedium" tone={isPositive ? 'positive' : 'negative'}>
        {isPositive ? '+' : '-'}
        {formatTRY(item.amount)}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  pressed: { opacity: 0.6 },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

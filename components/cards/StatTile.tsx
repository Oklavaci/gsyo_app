import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Text } from '../ui/Text';
import { spacing } from '../ui/theme';

interface Props {
  label: string;
  value: string;
  tone?: 'primary' | 'positive' | 'negative';
  caption?: string;
}

export function StatTile({ label, value, tone = 'primary', caption }: Props) {
  return (
    <View style={styles.tile}>
      <Text variant="label" tone="tertiary">
        {label.toUpperCase()}
      </Text>
      <Text variant="h1" tone={tone === 'primary' ? 'primary' : tone}>
        {value}
      </Text>
      {caption ? (
        <Text variant="caption" tone="secondary">
          {caption}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { flexGrow: 1, flexBasis: '45%', gap: spacing.xs },
});

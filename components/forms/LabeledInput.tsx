import React from 'react';
import { View, TextInput, StyleSheet, TextInputProps } from 'react-native';
import { Text } from '../ui/Text';
import { colors, radii, spacing } from '../ui/theme';

interface Props extends TextInputProps {
  label: string;
}

export function LabeledInput({ label, style, ...rest }: Props) {
  return (
    <View style={{ gap: spacing.xs }}>
      <Text variant="label" tone="tertiary">
        {label.toUpperCase()}
      </Text>
      <TextInput accessibilityLabel={label} style={[styles.input, style]} placeholderTextColor={colors.textTertiary} {...rest} />
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    fontSize: 15,
    color: colors.textPrimary,
  },
});

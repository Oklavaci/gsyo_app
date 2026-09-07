import React from 'react';
import { Text as RNText, TextProps, StyleSheet } from 'react-native';
import { colors, typography } from './theme';

type Variant = keyof typeof typography;
type Tone = 'primary' | 'secondary' | 'tertiary' | 'positive' | 'negative' | 'accent';

interface Props extends TextProps {
  variant?: Variant;
  tone?: Tone;
}

const toneColor: Record<Tone, string> = {
  primary: colors.textPrimary,
  secondary: colors.textSecondary,
  tertiary: colors.textTertiary,
  positive: colors.positive,
  negative: colors.negative,
  accent: colors.accent,
};

export function Text({ variant = 'body', tone = 'primary', style, ...rest }: Props) {
  return <RNText style={[typography[variant], { color: toneColor[tone] }, style]} {...rest} />;
}

export const textStyles = StyleSheet.create({});

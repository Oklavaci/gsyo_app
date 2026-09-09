import React from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text } from '../ui/Text';
import { Button } from '../ui/Button';
import { colors, spacing } from '../ui/theme';

interface Props {
  step: number;
  totalSteps: number;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  onNext: () => void;
  onBack?: () => void;
  nextLabel?: string;
  nextDisabled?: boolean;
  nextLoading?: boolean;
  error?: string | null;
}

export function WizardStep({ step, totalSteps, title, subtitle, children, onNext, onBack, nextLabel = 'Continue', nextDisabled, nextLoading, error }: Props) {
  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <Text variant="label" tone="tertiary">
          STEP {step} OF {totalSteps}
        </Text>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${(step / totalSteps) * 100}%` }]} />
        </View>

        <Text variant="h1">{title}</Text>
        {subtitle ? (
          <Text variant="body" tone="secondary">
            {subtitle}
          </Text>
        ) : null}

        <View style={styles.body}>{children}</View>

        {error ? <Text tone="negative">{error}</Text> : null}

        <View style={styles.actions}>
          <Button label={nextLabel} onPress={onNext} disabled={nextDisabled} loading={nextLoading} />
          {onBack ? <Button label="Back" variant="secondary" onPress={onBack} /> : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  content: { width: '100%', maxWidth: 680, alignSelf: 'center', padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  progressTrack: { height: 4, borderRadius: 2, backgroundColor: colors.surfaceMuted, overflow: 'hidden' },
  progressFill: { height: 4, backgroundColor: colors.accent },
  body: { gap: spacing.lg, marginTop: spacing.md },
  actions: { gap: spacing.sm, marginTop: spacing.lg },
});

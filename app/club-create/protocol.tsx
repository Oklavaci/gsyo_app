import React from 'react';
import { View, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { WizardStep } from '../../components/forms/WizardStep';
import { LabeledInput } from '../../components/forms/LabeledInput';
import { Text } from '../../components/ui/Text';
import { colors, radii, spacing } from '../../components/ui/theme';
import { useClubOnboarding } from '../../hooks/useClubOnboarding';

export default function ProtocolStep() {
  const { draft, update } = useClubOnboarding();

  return (
    <WizardStep
      step={8}
      totalSteps={9}
      title="Protocol"
      subtitle="This founding document captures everything agreed so far. Future changes require a new, immutable version."
      onNext={() => router.push('/club-create/review')}
      onBack={() => router.back()}
    >
      <LabeledInput label="Protocol version" value={draft.protocolVersion} onChangeText={(v) => update({ protocolVersion: v })} />

      <View style={styles.preview}>
        <Text variant="label" tone="tertiary">
          PREVIEW
        </Text>
        <Text variant="body">{draft.name || 'Untitled club'} — Founding Protocol v{draft.protocolVersion}</Text>
        <Text variant="caption" tone="secondary">
          Mandate, contribution rules, distribution policy, and governance thresholds from the previous steps will be recorded in the
          full protocol text once the club is created.
        </Text>
      </View>
    </WizardStep>
  );
}

const styles = StyleSheet.create({
  preview: { gap: spacing.xs, padding: spacing.md, borderRadius: radii.md, backgroundColor: colors.surfaceMuted },
});

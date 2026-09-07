import React from 'react';
import { View, TextInput, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { WizardStep } from '../../components/forms/WizardStep';
import { LabeledInput } from '../../components/forms/LabeledInput';
import { Text } from '../../components/ui/Text';
import { colors, radii, spacing } from '../../components/ui/theme';
import { useClubOnboarding } from '../../hooks/useClubOnboarding';

const ASSET_CLASS_LABEL: Record<string, string> = {
  STOCK: 'BIST',
  FUND: 'Investment Funds',
  GOLD: 'Gold',
  BOND: 'Bonds',
  CASH: 'Cash',
};

export default function MandateStep() {
  const { draft, update } = useClubOnboarding();

  function setLimit(index: number, field: 'minimumPercentage' | 'maximumPercentage', pct: string) {
    const value = Math.max(0, Math.min(100, Number(pct) || 0)) / 100;
    const next = [...draft.mandateLimits];
    next[index] = { ...next[index], [field]: value };
    update({ mandateLimits: next });
  }

  return (
    <WizardStep
      step={4}
      totalSteps={9}
      title="Investment Mandate"
      subtitle="Set the min/max allocation for each asset class. The Manager can trade freely within these bounds — no leverage, short selling, or borrowing is allowed."
      onNext={() => router.push('/club-create/manager')}
      onBack={() => router.back()}
    >
      {draft.mandateLimits.map((limit, index) => (
        <View key={limit.assetClass} style={styles.row}>
          <Text variant="bodyMedium" style={{ width: 110 }}>
            {ASSET_CLASS_LABEL[limit.assetClass] ?? limit.assetClass}
          </Text>
          <TextInput
            style={styles.smallInput}
            keyboardType="number-pad"
            value={String(Math.round(limit.minimumPercentage * 100))}
            onChangeText={(v) => setLimit(index, 'minimumPercentage', v)}
          />
          <Text variant="body" tone="tertiary">
            –
          </Text>
          <TextInput
            style={styles.smallInput}
            keyboardType="number-pad"
            value={String(Math.round(limit.maximumPercentage * 100))}
            onChangeText={(v) => setLimit(index, 'maximumPercentage', v)}
          />
          <Text variant="body" tone="tertiary">
            %
          </Text>
        </View>
      ))}

      <LabeledInput
        label="Single stock maximum (%)"
        keyboardType="number-pad"
        value={String(Math.round(draft.singleAssetMaxPercentage * 100))}
        onChangeText={(v) => update({ singleAssetMaxPercentage: Math.max(0, Math.min(100, Number(v) || 0)) / 100 })}
      />
    </WizardStep>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  smallInput: {
    width: 56,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    textAlign: 'center',
    color: colors.textPrimary,
  },
});

import React from 'react';
import { router } from 'expo-router';
import { WizardStep } from '../../components/forms/WizardStep';
import { LabeledInput } from '../../components/forms/LabeledInput';
import { useClubOnboarding } from '../../hooks/useClubOnboarding';

export default function DistributionStep() {
  const { draft, update } = useClubOnboarding();

  return (
    <WizardStep
      step={6}
      totalSteps={9}
      title="Profit Distribution"
      subtitle="Any profit not distributed stays in the portfolio. The app calculates and records distributions only — it never moves real money."
      onNext={() => router.push('/club-create/governance')}
      onBack={() => router.back()}
    >
      <LabeledInput
        label="Distribution percentage (% of distributable profit, annual)"
        keyboardType="number-pad"
        value={String(Math.round(draft.distributionPercentage * 100))}
        onChangeText={(v) => update({ distributionPercentage: Math.max(0, Math.min(100, Number(v) || 0)) / 100 })}
      />
      <LabeledInput label="Next distribution date" placeholder="YYYY-MM-DD" value={draft.nextDistributionDate} onChangeText={(v) => update({ nextDistributionDate: v })} />
    </WizardStep>
  );
}

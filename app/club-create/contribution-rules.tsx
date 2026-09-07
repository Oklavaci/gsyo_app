import React from 'react';
import { router } from 'expo-router';
import { WizardStep } from '../../components/forms/WizardStep';
import { LabeledInput } from '../../components/forms/LabeledInput';
import { useClubOnboarding } from '../../hooks/useClubOnboarding';

export default function ContributionRulesStep() {
  const { draft, update } = useClubOnboarding();

  return (
    <WizardStep
      step={3}
      totalSteps={9}
      title="Contribution Rules"
      subtitle="These are internal club rules — the app does not move money. Members or the Manager record contributions manually."
      onNext={() => router.push('/club-create/mandate')}
      onBack={() => router.back()}
    >
      <LabeledInput
        label="Recommended monthly contribution (TRY)"
        keyboardType="decimal-pad"
        value={draft.recommendedMonthlyAmount}
        onChangeText={(v) => update({ recommendedMonthlyAmount: v })}
      />
      <LabeledInput
        label="Maximum monthly contribution (TRY)"
        keyboardType="decimal-pad"
        value={draft.maximumMonthlyAmount}
        onChangeText={(v) => update({ maximumMonthlyAmount: v })}
      />
      <LabeledInput label="Contribution day (1-28)" keyboardType="number-pad" value={draft.contributionDay} onChangeText={(v) => update({ contributionDay: v })} />
      <LabeledInput label="Initial lock period (months)" keyboardType="number-pad" value={draft.lockPeriodMonths} onChangeText={(v) => update({ lockPeriodMonths: v })} />
    </WizardStep>
  );
}

import React from 'react';
import { View, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { WizardStep } from '../../components/forms/WizardStep';
import { LabeledInput } from '../../components/forms/LabeledInput';
import { Text } from '../../components/ui/Text';
import { spacing } from '../../components/ui/theme';
import { useClubOnboarding } from '../../hooks/useClubOnboarding';

export default function GovernanceRulesStep() {
  const { draft, update } = useClubOnboarding();
  const totalMembers = draft.members.length + 1;

  function setRule(key: keyof typeof draft.governanceRules, pct: string) {
    const value = Math.max(0, Math.min(100, Number(pct) || 0)) / 100;
    update({ governanceRules: { ...draft.governanceRules, [key]: value } });
  }

  return (
    <WizardStep
      step={7}
      totalSteps={9}
      title="Governance Rules"
      subtitle={`Required approval thresholds, as a share of your ${totalMembers} active members. These apply to future decisions of each type.`}
      onNext={() => router.push('/club-create/protocol')}
      onBack={() => router.back()}
    >
      <View style={{ gap: spacing.lg }}>
        <RuleInput label="Strategy Amendment" value={draft.governanceRules.strategyAmendment} onChange={(v) => setRule('strategyAmendment', v)} totalMembers={totalMembers} />
        <RuleInput label="Manager Change" value={draft.governanceRules.managerChange} onChange={(v) => setRule('managerChange', v)} totalMembers={totalMembers} />
        <RuleInput label="New Member" value={draft.governanceRules.newMember} onChange={(v) => setRule('newMember', v)} totalMembers={totalMembers} />
        <RuleInput label="Protocol Change" value={draft.governanceRules.protocolChange} onChange={(v) => setRule('protocolChange', v)} totalMembers={totalMembers} />
      </View>
    </WizardStep>
  );
}

function RuleInput({ label, value, onChange, totalMembers }: { label: string; value: number; onChange: (v: string) => void; totalMembers: number }) {
  return (
    <View style={{ gap: spacing.xs }}>
      <LabeledInput label={`${label} (required approval %)`} keyboardType="number-pad" value={String(Math.round(value * 100))} onChangeText={onChange} />
      <Text variant="caption" tone="tertiary">
        ≈ {Math.round(value * totalMembers)} / {totalMembers} members
      </Text>
    </View>
  );
}

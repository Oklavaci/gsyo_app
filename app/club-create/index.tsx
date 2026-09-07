import React from 'react';
import { router } from 'expo-router';
import { WizardStep } from '../../components/forms/WizardStep';
import { LabeledInput } from '../../components/forms/LabeledInput';
import { useClubOnboarding } from '../../hooks/useClubOnboarding';

export default function ClubInfoStep() {
  const { draft, update } = useClubOnboarding();

  return (
    <WizardStep
      step={1}
      totalSteps={9}
      title="Club Info"
      subtitle="The basics — you can refine these later."
      onNext={() => router.push('/club-create/members')}
      nextDisabled={!draft.name.trim() || !draft.startDate}
    >
      <LabeledInput label="Club name" placeholder="e.g. Anadolu Yatırım Kulübü" value={draft.name} onChangeText={(name) => update({ name })} />
      <LabeledInput
        label="Description (optional)"
        placeholder="What is this club for?"
        value={draft.description}
        onChangeText={(description) => update({ description })}
        multiline
      />
      <LabeledInput label="Start date" placeholder="YYYY-MM-DD" value={draft.startDate} onChangeText={(startDate) => update({ startDate })} />
      <LabeledInput label="Base currency" value="TRY" editable={false} />
    </WizardStep>
  );
}

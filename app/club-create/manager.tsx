import React from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { WizardStep } from '../../components/forms/WizardStep';
import { Text } from '../../components/ui/Text';
import { colors, radii, spacing } from '../../components/ui/theme';
import { useClubOnboarding } from '../../hooks/useClubOnboarding';
import { useAuth } from '../../hooks/useAuth';

export default function ManagerStep() {
  const { draft, update } = useClubOnboarding();
  const { user } = useAuth();

  const options = [{ email: null as string | null, label: `${user?.user_metadata?.full_name ?? 'You'} (founder)` }, ...draft.members.map((m) => ({ email: m.email, label: m.email }))];

  return (
    <WizardStep
      step={5}
      totalSteps={9}
      title="Select Manager"
      subtitle="The Portfolio Manager may buy/sell within the mandate without a vote on every transaction. Only one active Manager per club."
      onNext={() => router.push('/club-create/distribution')}
      onBack={() => router.back()}
    >
      <View style={{ gap: spacing.sm }}>
        {options.map((opt) => {
          const selected = draft.managerEmail === opt.email;
          return (
            <Pressable key={opt.label} onPress={() => update({ managerEmail: opt.email })} style={[styles.option, selected && styles.optionSelected]}>
              <Text variant="bodyMedium" tone={selected ? 'accent' : 'primary'}>
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </WizardStep>
  );
}

const styles = StyleSheet.create({
  option: { padding: spacing.md, borderRadius: radii.md, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface },
  optionSelected: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
});

import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { WizardStep } from '../../components/forms/WizardStep';
import { Text } from '../../components/ui/Text';
import { colors, spacing } from '../../components/ui/theme';
import { useClubOnboarding } from '../../hooks/useClubOnboarding';
import { useAuth } from '../../hooks/useAuth';
import { useActiveClub } from '../../hooks/useActiveClub';
import { createFullClub } from '../../services/clubs/clubOnboardingService';

export default function ReviewStep() {
  const { draft, reset } = useClubOnboarding();
  const { user } = useAuth();
  const { refresh, setActiveClubId } = useActiveClub();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleActivate() {
    if (!user) return;
    setSubmitting(true);
    setError(null);
    try {
      const club = await createFullClub(draft, user.id);
      await refresh();
      setActiveClubId(club.id);
      reset();
      router.replace('/(tabs)/home');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create club');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <WizardStep
      step={9}
      totalSteps={9}
      title="Review & Activate"
      subtitle="Confirm the details below. Creating the club records everything and activates it immediately."
      onNext={handleActivate}
      onBack={() => router.back()}
      nextLabel="Activate club"
      nextLoading={submitting}
      error={error}
    >
      <View style={styles.block}>
        <Row label="Name" value={draft.name} />
        <Row label="Start date" value={draft.startDate} />
        <Row label="Members" value={`${draft.members.length + 1} (incl. you)`} />
        <Row label="Manager" value={draft.managerEmail ?? 'You (founder)'} />
        <Row label="Distribution" value={`${Math.round(draft.distributionPercentage * 100)}% annually`} />
        <Row label="Protocol version" value={draft.protocolVersion} />
      </View>
      <Text variant="caption" tone="tertiary">
        Invited members must already have a Group Finance account under the email you entered — they&apos;ll see this club next time they
        sign in.
      </Text>
    </WizardStep>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text variant="body" tone="secondary">
        {label}
      </Text>
      <Text variant="bodyMedium">{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.sm },
  row: { flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider, paddingBottom: spacing.sm },
});

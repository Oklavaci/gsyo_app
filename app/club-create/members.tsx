import React, { useState } from 'react';
import { View, StyleSheet, Pressable } from 'react-native';
import { router } from 'expo-router';
import { WizardStep } from '../../components/forms/WizardStep';
import { LabeledInput } from '../../components/forms/LabeledInput';
import { Text } from '../../components/ui/Text';
import { Button } from '../../components/ui/Button';
import { colors, radii, spacing } from '../../components/ui/theme';
import { useClubOnboarding } from '../../hooks/useClubOnboarding';

export default function MembersStep() {
  const { draft, update } = useClubOnboarding();
  const [email, setEmail] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);

  function addMember() {
    if (!email.trim()) return;
    if (draft.members.some((m) => m.email.toLowerCase() === email.trim().toLowerCase())) return;
    update({ members: [...draft.members, { email: email.trim(), isAdmin }] });
    setEmail('');
    setIsAdmin(false);
  }

  function removeMember(targetEmail: string) {
    update({ members: draft.members.filter((m) => m.email !== targetEmail) });
  }

  return (
    <WizardStep
      step={2}
      totalSteps={9}
      title="Members"
      subtitle="Invite the other members by the email they used to sign up. They must already have a Group Finance account."
      onNext={() => router.push('/club-create/contribution-rules')}
      onBack={() => router.back()}
    >
      <LabeledInput label="Member email" placeholder="name@example.com" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
      <Pressable onPress={() => setIsAdmin((v) => !v)} style={styles.checkboxRow}>
        <View style={[styles.checkbox, isAdmin && styles.checkboxChecked]} />
        <Text variant="body">Give this member Admin permissions (invites, meetings, club metadata)</Text>
      </Pressable>
      <Button label="Add member" variant="secondary" onPress={addMember} disabled={!email.trim()} />

      {draft.members.length > 0 ? (
        <View style={styles.list}>
          {draft.members.map((m) => (
            <View key={m.email} style={styles.listRow}>
              <Text variant="bodyMedium">{m.email}</Text>
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                {m.isAdmin ? <Text variant="caption" tone="accent">Admin</Text> : null}
                <Text variant="caption" tone="negative" onPress={() => removeMember(m.email)}>
                  Remove
                </Text>
              </View>
            </View>
          ))}
        </View>
      ) : (
        <Text variant="caption" tone="tertiary">
          You&apos;ll be added automatically as an Admin. Add at least the other people in your club.
        </Text>
      )}
    </WizardStep>
  );
}

const styles = StyleSheet.create({
  checkboxRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  checkbox: { width: 20, height: 20, borderRadius: 4, borderWidth: 1, borderColor: colors.border },
  checkboxChecked: { backgroundColor: colors.accent, borderColor: colors.accent },
  list: { gap: spacing.sm },
  listRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
    borderRadius: radii.sm,
  },
});

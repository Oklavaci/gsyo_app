import React, { useEffect, useState } from 'react';
import { View, TextInput, StyleSheet, ScrollView, Pressable } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text } from '../../components/ui/Text';
import { FormHeader } from '../../components/ui/FormHeader';
import { Button } from '../../components/ui/Button';
import { colors, radii, spacing } from '../../components/ui/theme';
import { useAuth } from '../../hooks/useAuth';
import { useActiveClub } from '../../hooks/useActiveClub';
import { recordContribution, getContributionRules } from '../../services/contributions/contributionsService';
import { listMembers, type MembershipWithUser } from '../../services/clubs/clubsService';
import { formatTRY } from '../../utils/format';
import type { ContributionRulesRow } from '../../types/database';

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function NewContribution() {
  const { user } = useAuth();
  const { activeClub, activeMembership, isAdmin, isManager } = useActiveClub();
  const canRecordForOthers = isAdmin || isManager;

  const [members, setMembers] = useState<MembershipWithUser[]>([]);
  const [rules, setRules] = useState<ContributionRulesRow | null>(null);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayIso());
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeMembership) return;
    setMemberId(activeMembership.id);
  }, [activeMembership]);

  useEffect(() => {
    if (!activeClub) return;
    getContributionRules(activeClub.id).then(setRules).catch(() => undefined);
    if (canRecordForOthers) {
      listMembers(activeClub.id)
        .then((rows) => setMembers(rows.filter((m) => m.status === 'ACTIVE')))
        .catch(() => undefined);
    }
  }, [activeClub, canRecordForOthers]);

  if (!activeClub || !user || !activeMembership) return null;

  async function handleSubmit() {
    if (!memberId) return;
    setError(null);
    setSubmitting(true);
    try {
      await recordContribution({
        clubId: activeClub!.id,
        memberId,
        amount: Number(amount || 0),
        contributionDate: date,
        notes: notes || undefined,
        recordedByUserId: user!.id,
        // Admins/managers confirm in one step; a member recording their own
        // contribution leaves it PENDING until an admin/manager confirms it.
        autoConfirm: canRecordForOthers,
      });
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to record contribution');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <FormHeader title="Record contribution" />
        <Text variant="body" tone="secondary">
          {canRecordForOthers
            ? 'Records and confirms immediately — units are issued at today’s NAV.'
            : 'Your contribution will be recorded as pending until an admin or manager confirms it.'}
        </Text>

        {rules ? (
          <Text variant="caption" tone="tertiary">
            Recommended monthly: {formatTRY(rules.recommended_monthly_amount)} · Maximum: {formatTRY(rules.maximum_monthly_amount)}
          </Text>
        ) : null}

        {canRecordForOthers && members.length > 0 ? (
          <Field label="Member">
            <View style={styles.segmented}>
              {members.map((m) => (
                <Pressable
                  key={m.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: memberId === m.id }}
                  onPress={() => setMemberId(m.id)}
                  style={[styles.segment, memberId === m.id && styles.segmentActive]}
                >
                  <Text variant="caption" tone={memberId === m.id ? 'accent' : 'secondary'}>
                    {m.id === activeMembership.id ? `${m.users?.full_name ?? 'Unknown member'} (you)` : m.users?.full_name ?? 'Unknown member'}
                  </Text>
                </Pressable>
              ))}
            </View>
          </Field>
        ) : (
          <Field label="Member">
            <Text variant="bodyMedium">You</Text>
          </Field>
        )}

        <Field label="Amount (TRY)">
          <TextInput accessibilityLabel="Amount (TRY)"
            style={styles.input}
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            placeholderTextColor={colors.textTertiary}
          />
        </Field>

        <Field label="Date (YYYY-MM-DD)">
          <TextInput accessibilityLabel="Date (YYYY-MM-DD)" style={styles.input} value={date} onChangeText={setDate} placeholderTextColor={colors.textTertiary} />
        </Field>

        <Field label="Notes (optional)">
          <TextInput accessibilityLabel="Notes (optional)" style={styles.input} value={notes} onChangeText={setNotes} placeholderTextColor={colors.textTertiary} />
        </Field>

        {error ? <Text tone="negative">{error}</Text> : null}

        <Button label="Record contribution" onPress={handleSubmit} loading={submitting} disabled={!amount || !Number.isFinite(Number(amount)) || Number(amount) <= 0} />
        <Button label="Cancel" variant="secondary" onPress={() => router.back()} />
      </ScrollView>
    </SafeAreaView>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: spacing.xs }}>
      <Text variant="label" tone="tertiary">
        {label.toUpperCase()}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  content: { width: '100%', maxWidth: 680, alignSelf: 'center', padding: spacing.lg, gap: spacing.lg },
  input: {
    minHeight: 48,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: 15,
    color: colors.textPrimary,
  },
  segmented: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  segment: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radii.sm, backgroundColor: colors.surfaceMuted },
  segmentActive: { backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accent },
});

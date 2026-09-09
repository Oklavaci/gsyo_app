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
import { createDecision, listMeetings } from '../../services/governance/governanceService';
import type { DecisionType, MeetingRow } from '../../types/database';

const DECISION_TYPES: DecisionType[] = ['STRATEGY_AMENDMENT', 'MANDATE_CHANGE', 'MANAGER_CHANGE', 'NEW_MEMBER', 'PROTOCOL_CHANGE', 'OTHER'];

// Reference presets only — the field below is always what's actually saved.
const APPROVAL_PRESETS: { label: string; value: number }[] = [
  { label: 'Majority (4/6)', value: 66.7 },
  { label: 'Unanimous (6/6)', value: 100 },
];

export default function NewDecision() {
  const { user } = useAuth();
  const { activeClub, isAdmin } = useActiveClub();

  const [meetings, setMeetings] = useState<MeetingRow[]>([]);
  const [meetingId, setMeetingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [decisionType, setDecisionType] = useState<DecisionType>('OTHER');
  const [requiredApprovalPercentage, setRequiredApprovalPercentage] = useState('66.7');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeClub) return;
    listMeetings(activeClub.id).then(setMeetings).catch(() => undefined);
  }, [activeClub]);

  if (!activeClub || !user) return null;

  if (!isAdmin) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.content}>
          <Text variant="h1">Admin only</Text>
          <Text variant="body" tone="secondary">
            Only club admins can propose a decision for a vote.
          </Text>
          <Button label="Close" variant="secondary" onPress={() => router.back()} />
        </View>
      </SafeAreaView>
    );
  }

  async function handleSubmit() {
    setError(null);
    const pct = Number(requiredApprovalPercentage);
    if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
      setError('Required approval must be a percentage between 0 and 100.');
      return;
    }
    setSubmitting(true);
    try {
      const decision = await createDecision({
        clubId: activeClub!.id,
        meetingId: meetingId ?? undefined,
        title,
        description: description.trim() || undefined,
        decisionType,
        requiredApprovalPercentage: pct / 100,
        createdByUserId: user!.id,
      });
      router.replace(`/decision/${decision.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create decision');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <FormHeader title="New decision" />
        <Text variant="body" tone="secondary">
          Eligible members will vote YES/NO/ABSTAIN. It&apos;s approved once YES votes reach the required percentage of
          all active members.
        </Text>

        <Field label="Title">
          <TextInput accessibilityLabel="Title" style={styles.input} value={title} onChangeText={setTitle} placeholderTextColor={colors.textTertiary} />
        </Field>

        <Field label="Description (optional)">
          <TextInput accessibilityLabel="Description (optional)"
            style={[styles.input, styles.multiline]}
            value={description}
            onChangeText={setDescription}
            multiline
            placeholderTextColor={colors.textTertiary}
          />
        </Field>

        <Field label="Type">
          <Segmented options={DECISION_TYPES} value={decisionType} onChange={setDecisionType} />
        </Field>

        {meetings.length > 0 ? (
          <Field label="Meeting (optional)">
            <Segmented
              options={[null, ...meetings.map((m) => m.id)]}
              value={meetingId}
              onChange={setMeetingId}
              labelFor={(id) => (id === null ? 'None' : meetings.find((m) => m.id === id)?.title ?? id)}
            />
          </Field>
        ) : null}

        <Field label="Required approval (% of active members)">
          <TextInput accessibilityLabel="Required approval (% of active members)"
            style={styles.input}
            value={requiredApprovalPercentage}
            onChangeText={setRequiredApprovalPercentage}
            keyboardType="decimal-pad"
            placeholderTextColor={colors.textTertiary}
          />
          <View style={styles.presetRow}>
            {APPROVAL_PRESETS.map((p) => (
              <Pressable key={p.label} style={styles.presetChip} onPress={() => setRequiredApprovalPercentage(String(p.value))}>
                <Text variant="caption" tone="accent">
                  {p.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </Field>

        {error ? <Text tone="negative">{error}</Text> : null}

        <Button label="Create decision" onPress={handleSubmit} loading={submitting} disabled={!title.trim()} />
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

function Segmented<T extends string | null>({
  options,
  value,
  onChange,
  labelFor,
}: {
  options: T[];
  value: T;
  onChange: (v: T) => void;
  labelFor?: (v: T) => string;
}) {
  return (
    <View style={styles.segmented}>
      {options.map((opt, i) => (
        <Pressable accessibilityRole="button" accessibilityState={{ selected: value === opt }} key={opt ?? `none-${i}`} onPress={() => onChange(opt)} style={[styles.segment, value === opt && styles.segmentActive]}>
          <Text variant="caption" tone={value === opt ? 'accent' : 'secondary'}>
            {labelFor ? labelFor(opt) : opt}
          </Text>
        </Pressable>
      ))}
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
  multiline: { minHeight: 80, textAlignVertical: 'top' },
  segmented: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  segment: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radii.sm, backgroundColor: colors.surfaceMuted },
  segmentActive: { backgroundColor: colors.accentSoft },
  presetRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  presetChip: { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radii.sm, backgroundColor: colors.surfaceMuted },
});

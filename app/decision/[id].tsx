import React, { useCallback, useEffect, useState } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text } from '../../components/ui/Text';
import { Button } from '../../components/ui/Button';
import { colors, spacing } from '../../components/ui/theme';
import { useAuth } from '../../hooks/useAuth';
import { useActiveClub } from '../../hooks/useActiveClub';
import { listVotes, castVote } from '../../services/governance/governanceService';
import { supabase } from '../../services/supabase/client';
import { evaluateDecision } from '../../domain/governance/governanceEngine';
import type { DecisionRow, VoteRow } from '../../types/database';

export default function DecisionDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const { activeClub, activeMembership } = useActiveClub();
  const [decision, setDecision] = useState<DecisionRow | null>(null);
  const [votes, setVotes] = useState<VoteRow[]>([]);
  const [activeMemberCount, setActiveMemberCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    if (!id || !activeClub) return;
    setIsLoading(true);
    setError(null);
    try {
      const [{ data: decisionRow, error: decisionError }, voteRows, { count }] = await Promise.all([
        supabase.from('decisions').select('*').eq('id', id).single(),
        listVotes(id),
        supabase.from('memberships').select('id', { count: 'exact', head: true }).eq('club_id', activeClub.id).eq('status', 'ACTIVE'),
      ]);
      if (decisionError) throw new Error(decisionError.message);
      setDecision(decisionRow);
      setVotes(voteRows);
      setActiveMemberCount(count ?? 0);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load decision');
    } finally {
      setIsLoading(false);
    }
  }, [id, activeClub]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleVote(vote: 'YES' | 'NO' | 'ABSTAIN') {
    if (!activeClub || !activeMembership || !user) return;
    setSubmitting(true);
    try {
      await castVote({ clubId: activeClub.id, decisionId: id, memberId: activeMembership.id, vote, votingUserId: user.id });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to cast vote');
    } finally {
      setSubmitting(false);
    }
  }

  const myVote = votes.find((v) => v.member_id === activeMembership?.id)?.vote;
  const outcome =
    decision && activeMemberCount > 0
      ? evaluateDecision(
          votes.map((v) => ({ membershipId: v.member_id, vote: v.vote })),
          activeMemberCount,
          decision.required_approval_percentage
        )
      : null;

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.content}>
        {isLoading ? (
          <ActivityIndicator />
        ) : error ? (
          <Text tone="negative">{error}</Text>
        ) : decision ? (
          <>
            <Text variant="h1">{decision.title}</Text>
            {decision.description ? (
              <Text variant="body" tone="secondary">
                {decision.description}
              </Text>
            ) : null}

            {outcome ? (
              <View style={styles.outcomeBox}>
                <Text variant="bodyMedium">
                  {outcome.yesCount} / {outcome.eligibleVoterCount} approved · needs {Math.round(Number(decision.required_approval_percentage) * 100)}%
                </Text>
                <Text variant="caption" tone={outcome.status === 'APPROVED' ? 'positive' : 'tertiary'}>
                  {outcome.status}
                </Text>
              </View>
            ) : null}

            <View style={styles.voteRow}>
              <Button label="Yes" onPress={() => handleVote('YES')} loading={submitting} variant={myVote === 'YES' ? 'primary' : 'secondary'} />
              <Button label="No" onPress={() => handleVote('NO')} loading={submitting} variant={myVote === 'NO' ? 'danger' : 'secondary'} />
              <Button label="Abstain" onPress={() => handleVote('ABSTAIN')} loading={submitting} variant="secondary" />
            </View>
          </>
        ) : null}

        <Button label="Close" variant="secondary" onPress={() => router.back()} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.lg },
  outcomeBox: { gap: spacing.xs, padding: spacing.md, borderRadius: 12, backgroundColor: colors.surfaceMuted },
  voteRow: { flexDirection: 'row', gap: spacing.sm },
});

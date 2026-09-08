import React, { useCallback, useEffect, useState } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text } from '../../components/ui/Text';
import { Button } from '../../components/ui/Button';
import { colors, spacing } from '../../components/ui/theme';
import { useAuth } from '../../hooks/useAuth';
import { useActiveClub } from '../../hooks/useActiveClub';
import { listVotes, castVote, getDecision, updateDecisionStatus } from '../../services/governance/governanceService';
import { getActiveMemberUnits } from '../../services/clubs/clubsService';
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
      const [decisionRow, voteRows, memberUnits] = await Promise.all([
        getDecision(id),
        listVotes(id),
        getActiveMemberUnits(activeClub.id),
      ]);
      setDecision(decisionRow);
      setVotes(voteRows);
      setActiveMemberCount(memberUnits.length);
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
    if (!activeClub || !activeMembership || !user || !decision) return;
    setSubmitting(true);
    try {
      await castVote({ clubId: activeClub.id, decisionId: id, memberId: activeMembership.id, vote, votingUserId: user.id });

      // Persist the outcome the moment enough YES votes are in — the
      // decision's stored status must reflect reality, not just what this
      // screen happens to compute on the fly.
      if (decision.status === 'OPEN') {
        const freshVotes = await listVotes(id);
        const memberUnits = await getActiveMemberUnits(activeClub.id);
        const freshOutcome = evaluateDecision(
          freshVotes.map((v) => ({ membershipId: v.member_id, vote: v.vote })),
          memberUnits.length,
          decision.required_approval_percentage
        );
        if (freshOutcome.status === 'APPROVED') {
          await updateDecisionStatus({ clubId: activeClub.id, decisionId: id, status: 'APPROVED', actingUserId: user.id });
        }
      }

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
                <Text variant="caption" tone={decision.status === 'APPROVED' ? 'positive' : decision.status === 'REJECTED' ? 'negative' : 'tertiary'}>
                  {decision.status}
                </Text>
              </View>
            ) : null}

            {decision.status === 'OPEN' ? (
              <View style={styles.voteRow}>
                <Button label="Yes" onPress={() => handleVote('YES')} loading={submitting} variant={myVote === 'YES' ? 'primary' : 'secondary'} />
                <Button label="No" onPress={() => handleVote('NO')} loading={submitting} variant={myVote === 'NO' ? 'danger' : 'secondary'} />
                <Button label="Abstain" onPress={() => handleVote('ABSTAIN')} loading={submitting} variant="secondary" />
              </View>
            ) : (
              <Text variant="body" tone="secondary">
                This decision is {decision.status.toLowerCase()} — voting is closed.
              </Text>
            )}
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

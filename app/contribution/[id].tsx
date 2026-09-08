import React, { useCallback, useEffect, useState } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text } from '../../components/ui/Text';
import { Button } from '../../components/ui/Button';
import { colors, spacing } from '../../components/ui/theme';
import { useAuth } from '../../hooks/useAuth';
import { useActiveClub } from '../../hooks/useActiveClub';
import { getContribution, confirmContribution, cancelContribution } from '../../services/contributions/contributionsService';
import { formatTRY, formatDate } from '../../utils/format';
import type { ContributionRow } from '../../types/database';

export default function ContributionDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const { activeClub, isAdmin, isManager } = useActiveClub();
  const canConfirm = isAdmin || isManager;

  const [contribution, setContribution] = useState<ContributionRow | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setIsLoading(true);
    setError(null);
    try {
      setContribution(await getContribution(id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load contribution');
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleConfirm() {
    if (!activeClub || !user || !contribution) return;
    setSubmitting(true);
    try {
      await confirmContribution(contribution.id, activeClub.id, user.id);
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to confirm contribution');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancel() {
    if (!activeClub || !user || !contribution) return;
    setSubmitting(true);
    try {
      await cancelContribution(contribution.id, activeClub.id, user.id);
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to cancel contribution');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.content}>
        {isLoading ? (
          <ActivityIndicator />
        ) : error ? (
          <Text tone="negative">{error}</Text>
        ) : contribution ? (
          <>
            <Text variant="h1">Contribution</Text>
            <View style={styles.row}>
              <Text variant="body" tone="secondary">
                Amount
              </Text>
              <Text variant="bodyMedium">{formatTRY(contribution.amount)}</Text>
            </View>
            <View style={styles.row}>
              <Text variant="body" tone="secondary">
                Date
              </Text>
              <Text variant="bodyMedium">{formatDate(contribution.contribution_date)}</Text>
            </View>
            <View style={styles.row}>
              <Text variant="body" tone="secondary">
                NAV at contribution
              </Text>
              <Text variant="bodyMedium">{Number(contribution.nav_at_contribution).toFixed(2)}</Text>
            </View>
            <View style={styles.row}>
              <Text variant="body" tone="secondary">
                Units issued
              </Text>
              <Text variant="bodyMedium">{contribution.units_issued}</Text>
            </View>
            <View style={styles.row}>
              <Text variant="body" tone="secondary">
                Status
              </Text>
              <Text variant="bodyMedium" tone={contribution.status === 'CONFIRMED' ? 'positive' : contribution.status === 'CANCELLED' ? 'negative' : undefined}>
                {contribution.status}
              </Text>
            </View>
            {contribution.notes ? (
              <Text variant="caption" tone="tertiary">
                {contribution.notes}
              </Text>
            ) : null}

            {contribution.status === 'PENDING' && canConfirm ? (
              <View style={styles.voteRow}>
                <Button label="Confirm" onPress={handleConfirm} loading={submitting} />
                <Button label="Cancel contribution" variant="danger" onPress={handleCancel} loading={submitting} />
              </View>
            ) : contribution.status === 'PENDING' ? (
              <Text variant="body" tone="secondary">
                Waiting for an admin or manager to confirm this contribution.
              </Text>
            ) : null}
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
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  voteRow: { flexDirection: 'row', gap: spacing.sm },
});

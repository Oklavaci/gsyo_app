import React, { useCallback } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Screen } from '../../../components/ui/Screen';
import { Card } from '../../../components/ui/Card';
import { Text } from '../../../components/ui/Text';
import { ClubHeader } from '../../../components/cards/ClubHeader';
import { EmptyClubState } from '../../../components/cards/EmptyClubState';
import { StatTile } from '../../../components/cards/StatTile';
import { useActiveClub } from '../../../hooks/useActiveClub';
import { useHomeSummary } from '../../../hooks/useHomeSummary';
import { formatTRY, formatPercent, formatSignedTRY, formatMonthsAsDuration, formatDate } from '../../../utils/format';
import { spacing } from '../../../components/ui/theme';

export default function HomeScreen() {
  const { activeClub, isLoading: clubLoading } = useActiveClub();
  const { summary, isLoading, error, refresh } = useHomeSummary();

  // A recorded valuation changes NAV/ownership value — refetch whenever
  // this tab regains focus (e.g. returning from Record Valuation), not
  // just on pull-to-refresh.
  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  if (clubLoading) {
    return (
      <Screen scroll={false} contentStyle={styles.center}>
        <ActivityIndicator />
      </Screen>
    );
  }

  if (!activeClub) {
    return (
      <Screen>
        <ClubHeader title="Home" />
        <EmptyClubState />
      </Screen>
    );
  }

  return (
    <Screen onRefresh={refresh} refreshing={isLoading}>
      <ClubHeader title="Home" />

      {error ? (
        <Card>
          <Text tone="negative">{error}</Text>
        </Card>
      ) : null}

      {isLoading && !summary ? (
        <View style={styles.center}>
          <ActivityIndicator />
        </View>
      ) : summary ? (
        <>
          <Card>
            <Text variant="label" tone="tertiary">
              TOTAL PORTFOLIO
            </Text>
            <Text variant="display">{formatTRY(summary.totalPortfolioValue)}</Text>
            <Text variant="caption" tone="tertiary">
              {summary.valuationDate
                ? `As of ${formatDate(summary.valuationDate)} valuation`
                : 'No valuation recorded yet — NAV defaults to 100'}
            </Text>
          </Card>

          <Card style={styles.statsRow}>
            <StatTile label="Your share" value={formatPercent(summary.myOwnershipPercentage)} />
            <StatTile label="Your value" value={formatTRY(summary.myValue)} />
            <StatTile label="Investing together" value={formatMonthsAsDuration(summary.clubAgeMonths)} />
            <StatTile
              label="Since inception"
              value={formatPercent(summary.performanceSinceInception, { signed: true })}
              tone={summary.performanceSinceInception.gte(0) ? 'positive' : 'negative'}
            />
          </Card>

          <Card>
            <Text variant="label" tone="tertiary">
              NET P/L
            </Text>
            <Text variant="h1" tone={summary.netProfitLoss.gte(0) ? 'positive' : 'negative'}>
              {formatSignedTRY(summary.netProfitLoss)}
            </Text>
            <Text variant="caption" tone="secondary">
              Club-wide, since inception — capital contributed is not counted as gain.
            </Text>
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.xxl },
  statsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg },
});

import React, { useCallback } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Screen } from '../../../components/ui/Screen';
import { Card } from '../../../components/ui/Card';
import { Text } from '../../../components/ui/Text';
import { Badge } from '../../../components/ui/Badge';
import { ClubHeader } from '../../../components/cards/ClubHeader';
import { EmptyClubState } from '../../../components/cards/EmptyClubState';
import { useActiveClub } from '../../../hooks/useActiveClub';
import { useClubRoster } from '../../../hooks/useClubRoster';
import { formatTRY, formatPercent } from '../../../utils/format';
import { colors, spacing } from '../../../components/ui/theme';

export default function ClubScreen() {
  const { activeClub, isLoading: clubLoading } = useActiveClub();
  const { roster, isLoading, error, refresh } = useClubRoster();

  // A recorded valuation (or contribution) changes ownership value/P&L —
  // refetch whenever this tab regains focus, not just on pull-to-refresh.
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
        <ClubHeader title="Club" />
        <EmptyClubState />
      </Screen>
    );
  }

  return (
    <Screen onRefresh={refresh} refreshing={isLoading}>
      <ClubHeader title="Club" />

      {error ? (
        <Card>
          <Text tone="negative">{error}</Text>
        </Card>
      ) : null}

      {isLoading && roster.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator />
        </View>
      ) : (
        roster.map((entry) => (
          <Card key={entry.membership.id}>
            <View style={styles.headerRow}>
              <View style={{ flex: 1 }}>
                <Text variant="h2">{entry.membership.users?.full_name ?? 'Unknown member'}</Text>
                <View style={styles.badges}>
                  {entry.membership.role === 'MANAGER' ? <Badge label="Portfolio Manager" tone="manager" /> : <Badge label="Member" />}
                  {entry.membership.is_admin ? <Badge label="Admin" tone="admin" /> : null}
                  {entry.membership.status !== 'ACTIVE' ? <Badge label={entry.membership.status} /> : null}
                </View>
              </View>
            </View>

            <Text variant="caption" tone="secondary">
              Joined {new Date(entry.membership.join_date).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}
            </Text>

            <View style={styles.metricsRow}>
              <View style={styles.metric}>
                <Text variant="label" tone="tertiary">
                  OWNERSHIP
                </Text>
                <Text variant="bodyMedium">{formatPercent(entry.ownership.sharePercentage)}</Text>
              </View>
              <View style={styles.metric}>
                <Text variant="label" tone="tertiary">
                  CURRENT VALUE
                </Text>
                <Text variant="bodyMedium">{formatTRY(entry.ownership.value)}</Text>
              </View>
              <View style={styles.metric}>
                <Text variant="label" tone="tertiary">
                  TOTAL CONTRIBUTED
                </Text>
                <Text variant="bodyMedium">{formatTRY(entry.totalContributions)}</Text>
              </View>
            </View>
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.xxl },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
  metricsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, justifyContent: 'space-between', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider, paddingTop: spacing.sm },
  metric: { gap: 4, minWidth: 100, flexGrow: 1 },
});

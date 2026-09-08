import React, { useCallback } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Screen } from '../../../components/ui/Screen';
import { Card } from '../../../components/ui/Card';
import { Text } from '../../../components/ui/Text';
import { ClubHeader } from '../../../components/cards/ClubHeader';
import { EmptyClubState } from '../../../components/cards/EmptyClubState';
import { ActivityRow } from '../../../components/activity/ActivityRow';
import { useActiveClub } from '../../../hooks/useActiveClub';
import { useActivityFeed } from '../../../hooks/useActivityFeed';
import { spacing } from '../../../components/ui/theme';

export default function ActivityScreen() {
  const { activeClub, isLoading: clubLoading, isManager } = useActiveClub();
  const { items, isLoading, error, refresh } = useActivityFeed();

  // A transaction/contribution recorded elsewhere (or by this Manager a
  // moment ago) must show up here on return — refetch whenever this tab
  // regains focus, not just on pull-to-refresh.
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
        <ClubHeader title="Activity" />
        <EmptyClubState />
      </Screen>
    );
  }

  return (
    <Screen onRefresh={refresh} refreshing={isLoading}>
      <ClubHeader title="Activity" />

      <Card style={styles.actionsRow}>
        <Text variant="bodyMedium" tone="accent" onPress={() => router.push('/contribution/new')}>
          + Record a contribution
        </Text>
        {isManager ? (
          <Text variant="bodyMedium" tone="accent" onPress={() => router.push('/transaction/new')}>
            + Record a transaction
          </Text>
        ) : null}
      </Card>

      {error ? (
        <Card>
          <Text tone="negative">{error}</Text>
        </Card>
      ) : null}

      {isLoading && items.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator />
        </View>
      ) : items.length === 0 ? (
        <Text variant="body" tone="secondary">
          No activity recorded yet.
        </Text>
      ) : (
        <Card>
          {items.map((item) => (
            <ActivityRow
              key={`${item.kind}-${item.id}`}
              item={item}
              onPress={
                item.kind === 'BUY' || item.kind === 'SELL' || item.kind === 'DIVIDEND' || item.kind === 'INTEREST' || item.kind === 'FEE' || item.kind === 'TAX'
                  ? () => router.push(`/transaction/${item.id}`)
                  : item.kind === 'CONTRIBUTION'
                    ? () => router.push(`/contribution/${item.id}`)
                    : undefined
              }
            />
          ))}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.xxl },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg },
});

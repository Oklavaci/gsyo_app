import React, { useCallback } from 'react';
import { View, StyleSheet, ActivityIndicator, Pressable } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Screen } from '../../../components/ui/Screen';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { Text } from '../../../components/ui/Text';
import { ClubHeader } from '../../../components/cards/ClubHeader';
import { EmptyClubState } from '../../../components/cards/EmptyClubState';
import { useActiveClub } from '../../../hooks/useActiveClub';
import { useGovernanceSummary } from '../../../hooks/useGovernanceSummary';
import { formatPercent } from '../../../utils/format';
import { colors, spacing } from '../../../components/ui/theme';

const ASSET_CLASS_LABEL: Record<string, string> = {
  STOCK: 'BIST',
  FUND: 'Investment Funds',
  GOLD: 'Gold',
  BOND: 'Bonds',
  CASH: 'Cash',
  DEPOSIT: 'Deposits',
};

export default function GovernanceScreen() {
  const { activeClub, isLoading: clubLoading, isAdmin } = useActiveClub();
  const { summary, isLoading, error, refresh } = useGovernanceSummary();

  // A newly created meeting/decision, or a vote just cast, changes this
  // screen's data — refetch whenever it regains focus, not just on
  // pull-to-refresh.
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
        <ClubHeader title="Governance" />
        <EmptyClubState />
      </Screen>
    );
  }

  return (
    <Screen onRefresh={refresh} refreshing={isLoading}>
      <ClubHeader title="Governance" />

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
            <View style={styles.sectionHeaderRow}>
              <Text variant="h2">Meetings</Text>
              {isAdmin ? (
                <Button label="Schedule" variant="secondary" onPress={() => router.push('/meeting/new')} />
              ) : null}
            </View>
            {summary.upcomingMeetings.length === 0 ? (
              <View style={styles.row}>
                <Text variant="body" tone="secondary">
                  Upcoming
                </Text>
                <Text variant="bodyMedium">None scheduled</Text>
              </View>
            ) : (
              summary.upcomingMeetings.map((m) => (
                <View key={m.id} style={{ gap: 2 }}>
                  <View style={styles.row}>
                    <Text variant="body" tone="secondary">
                      {new Date(m.meeting_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </Text>
                    <Text variant="bodyMedium">{m.title}</Text>
                  </View>
                  {m.notes ? (
                    <Text variant="caption" tone="tertiary">
                      Agenda: {m.notes}
                    </Text>
                  ) : null}
                </View>
              ))
            )}
            {summary.previousMeetings.length > 0 ? (
              <View style={styles.historyBlock}>
                <Text variant="label" tone="tertiary">
                  PAST MEETINGS
                </Text>
                {summary.previousMeetings.slice(0, 3).map((m) => (
                  <View key={m.id} style={styles.row}>
                    <Text variant="body" tone="secondary">
                      {new Date(m.meeting_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </Text>
                    <Text variant="bodyMedium">{m.title}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </Card>

          <Card>
            <View style={styles.sectionHeaderRow}>
              <Text variant="h2">Decisions</Text>
              {isAdmin ? (
                <Button label="New decision" variant="secondary" onPress={() => router.push('/decision/new')} />
              ) : null}
            </View>
            {summary.openDecisions.length === 0 && summary.decisionHistory.length === 0 ? (
              <Text variant="body" tone="secondary">
                No decisions proposed yet.
              </Text>
            ) : (
              <>
                {summary.openDecisions.map((d) => (
                  <Pressable key={d.id} style={styles.decisionRow} onPress={() => router.push(`/decision/${d.id}`)}>
                    <View style={{ flex: 1 }}>
                      <Text variant="bodyMedium">{d.title}</Text>
                      <Text variant="caption" tone="tertiary">
                        {d.decision_type.replace(/_/g, ' ')} · needs {formatPercent(d.required_approval_percentage, { decimals: 0 })}
                      </Text>
                    </View>
                    <Text variant="caption" tone="accent">
                      OPEN
                    </Text>
                  </Pressable>
                ))}
                {summary.decisionHistory.slice(0, 5).map((d) => (
                  <Pressable key={d.id} style={styles.decisionRow} onPress={() => router.push(`/decision/${d.id}`)}>
                    <View style={{ flex: 1 }}>
                      <Text variant="bodyMedium">{d.title}</Text>
                      <Text variant="caption" tone="tertiary">
                        {d.decision_type.replace(/_/g, ' ')}
                      </Text>
                    </View>
                    <Text variant="caption" tone={d.status === 'APPROVED' ? 'positive' : 'negative'}>
                      {d.status}
                    </Text>
                  </Pressable>
                ))}
              </>
            )}
          </Card>

          <Card>
            <Text variant="h2">Investment guidelines</Text>
            <Text variant="caption" tone="secondary">Club reminders. These guidelines do not block the manager from recording activity.</Text>
            {summary.activeMandate ? (
              <>
                {summary.activeMandate.limits.map((l) => (
                  <View key={l.id} style={styles.row}>
                    <Text variant="body">{ASSET_CLASS_LABEL[l.asset_class] ?? l.asset_class}</Text>
                    <Text variant="bodyMedium">
                      {formatPercent(l.minimum_percentage, { decimals: 0 })}–{formatPercent(l.maximum_percentage, { decimals: 0 })}
                    </Text>
                  </View>
                ))}
                <View style={styles.row}>
                  <Text variant="body">Single Stock Maximum</Text>
                  <Text variant="bodyMedium">{formatPercent(summary.activeMandate.mandate.single_asset_max_percentage, { decimals: 0 })}</Text>
                </View>
                <View style={styles.row}>
                  <Text variant="body">Leverage</Text>
                  <Text variant="bodyMedium">
                    {summary.activeMandate.mandate.leverage_allowed ? 'Allowed' : 'Not allowed'}
                  </Text>
                </View>
              </>
            ) : (
              <Text variant="body" tone="secondary">
                No active mandate configured.
              </Text>
            )}
          </Card>

          <Card>
            <Text variant="h2">Protocol</Text>
            {summary.activeProtocol ? (
              <>
                <Text variant="bodyMedium">Protocol v{summary.activeProtocol.version}</Text>
                <View style={styles.row}>
                  <Text variant="body" tone="secondary">
                    Approved
                  </Text>
                  <Text variant="bodyMedium">{summary.activeProtocolApprovals.filter((a) => a.approved).length} members</Text>
                </View>
                <View style={styles.row}>
                  <Text variant="body" tone="secondary">
                    Effective
                  </Text>
                  <Text variant="bodyMedium">
                    {summary.activeProtocol.effective_date ? new Date(summary.activeProtocol.effective_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                  </Text>
                </View>
              </>
            ) : (
              <Text variant="body" tone="secondary">
                No active protocol yet.
              </Text>
            )}
            {summary.protocolHistory.length > 0 ? (
              <View style={styles.historyBlock}>
                <Text variant="label" tone="tertiary">
                  PREVIOUS VERSIONS
                </Text>
                {summary.protocolHistory.map((p) => (
                  <Text key={p.id} variant="caption" tone="secondary">
                    v{p.version} — {p.status}
                  </Text>
                ))}
              </View>
            ) : null}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.xxl },
  row: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: spacing.sm },
  sectionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  historyBlock: { gap: 2, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider, paddingTop: spacing.sm },
  decisionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
    paddingTop: spacing.sm,
  },
});

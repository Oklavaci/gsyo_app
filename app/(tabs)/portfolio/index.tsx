import React, { useCallback } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Screen } from '../../../components/ui/Screen';
import { Card } from '../../../components/ui/Card';
import { Text } from '../../../components/ui/Text';
import { ClubHeader } from '../../../components/cards/ClubHeader';
import { EmptyClubState } from '../../../components/cards/EmptyClubState';
import { useActiveClub } from '../../../hooks/useActiveClub';
import { usePortfolioSummary } from '../../../hooks/usePortfolioSummary';
import { formatTRY, formatPercent, formatDate } from '../../../utils/format';
import { colors, spacing } from '../../../components/ui/theme';

const ASSET_CLASS_LABEL: Record<string, string> = {
  STOCK: 'BIST',
  FUND: 'Funds',
  GOLD: 'Gold',
  BOND: 'Bonds',
  CASH: 'Cash',
  DEPOSIT: 'Deposits',
};

export default function PortfolioScreen() {
  const { activeClub, isLoading: clubLoading, isManager } = useActiveClub();
  const { summary, isLoading, error, refresh } = usePortfolioSummary();

  // A recorded valuation changes positions/NAV/distribution estimate —
  // refetch whenever this tab regains focus (e.g. returning from Record
  // Valuation), not just on pull-to-refresh.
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
        <ClubHeader title="Portfolio" />
        <EmptyClubState />
      </Screen>
    );
  }

  return (
    <Screen onRefresh={refresh} refreshing={isLoading}>
      <ClubHeader title="Portfolio" />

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
            <View style={styles.valuationHeaderRow}>
              <Text variant="caption" tone="tertiary">
                {summary.valuationDate
                  ? `Positions priced as of ${formatDate(summary.valuationDate)}`
                  : 'No valuation recorded yet — prices default to cost'}
              </Text>
              {isManager ? (
                <Text variant="caption" tone="accent" onPress={() => router.push('/valuation/new')}>
                  Record valuation
                </Text>
              ) : null}
            </View>
          </Card>

          <Card>
            <Text variant="h2">Asset Allocation</Text>
            {summary.allocation.length === 0 ? (
              <Text variant="body" tone="secondary">
                No positions recorded yet.
              </Text>
            ) : (
              summary.allocation.map((row) => (
                <View key={row.assetClass} style={styles.allocationRow}>
                  <View style={styles.allocationBarTrack}>
                    <View style={[styles.allocationBarFill, { width: `${Math.min(row.weight.toNumber() * 100, 100)}%` }]} />
                  </View>
                  <View style={styles.allocationLabelRow}>
                    <Text variant="bodyMedium">{ASSET_CLASS_LABEL[row.assetClass] ?? row.assetClass}</Text>
                    <Text variant="bodyMedium">{formatPercent(row.weight, { decimals: 0 })}</Text>
                  </View>
                  <Text variant="caption" tone="secondary">
                    {formatTRY(row.value)}
                  </Text>
                </View>
              ))
            )}
          </Card>

          <Card>
            <Text variant="h2">Current Positions</Text>
            {summary.positions.length === 0 ? (
              <Text variant="body" tone="secondary">
                Nothing held yet.
              </Text>
            ) : (
              summary.positions.map((p) => (
                <View key={p.id} style={styles.positionRow}>
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyMedium">{p.assets.symbol}</Text>
                    <Text variant="caption" tone="tertiary">
                      {ASSET_CLASS_LABEL[p.assets.asset_class] ?? p.assets.asset_class} · {p.quantity} units @ {formatTRY(p.average_cost, { withCents: true })}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text variant="bodyMedium">{formatTRY(p.market_value)}</Text>
                    <Text variant="caption" tone={Number(p.unrealized_profit_loss) >= 0 ? 'positive' : 'negative'}>
                      {Number(p.unrealized_profit_loss) >= 0 ? '+' : ''}
                      {formatPercent(Number(p.cost_basis) === 0 ? 0 : Number(p.unrealized_profit_loss) / Number(p.cost_basis))}
                    </Text>
                  </View>
                </View>
              ))
            )}
          </Card>

          <Card>
            <Text variant="h2">Annual Profit Distribution (Estimate)</Text>
            <Text variant="caption" tone="tertiary">
              Realized gains, dividends and interest only — unrealized (mark-to-market) gains are never distributable.
              Not yet approved or paid; an Admin records the final distribution separately.
            </Text>
            <View style={styles.distributionRow}>
              <Text variant="body" tone="secondary">
                Distributable profit
              </Text>
              <Text variant="bodyMedium">{summary.distribution ? formatTRY(summary.distribution.distributableProfit) : '—'}</Text>
            </View>
            <View style={styles.distributionRow}>
              <Text variant="body" tone="secondary">
                Distribution policy
              </Text>
              <Text variant="bodyMedium">
                {summary.distribution ? formatPercent(summary.distribution.distributionPercentage, { decimals: 0 }) : '—'}
              </Text>
            </View>
            <View style={styles.distributionRow}>
              <Text variant="body" tone="secondary">
                Available cash
              </Text>
              <Text variant="bodyMedium">{summary.distribution ? formatTRY(summary.distribution.availableCash) : '—'}</Text>
            </View>
            <View style={styles.distributionRow}>
              <Text variant="body" tone="secondary">
                Estimated payout{summary.distribution?.cappedByCash ? ' (capped by cash)' : ''}
              </Text>
              <Text variant="bodyMedium">{summary.distribution ? formatTRY(summary.distribution.totalDistribution) : '—'}</Text>
            </View>
            <View style={[styles.distributionRow, styles.distributionHighlight]}>
              <Text variant="bodyMedium">Your estimated payout</Text>
              <Text variant="h2" tone="accent">
                {formatTRY(summary.myEstimatedDistribution)}
              </Text>
            </View>
          </Card>

          {isManager ? (
            <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>
              As Portfolio Manager, use the Activity tab to record a new BUY, SELL, or other transaction.
            </Text>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.xxl },
  valuationHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  allocationRow: { gap: spacing.xs },
  allocationBarTrack: { height: 6, borderRadius: 3, backgroundColor: colors.surfaceMuted, overflow: 'hidden' },
  allocationBarFill: { height: 6, borderRadius: 3, backgroundColor: colors.accent },
  allocationLabelRow: { flexDirection: 'row', justifyContent: 'space-between' },
  positionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
    paddingTop: spacing.sm,
  },
  distributionRow: { flexDirection: 'row', justifyContent: 'space-between' },
  distributionHighlight: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
    paddingTop: spacing.sm,
    alignItems: 'center',
  },
});

import { useCallback, useEffect, useState } from 'react';
import { useActiveClub } from './useActiveClub';
import { listPositions, getDistributionRules, type PositionWithAsset } from '../services/portfolio/portfolioService';
import { getCurrentNav, getTotalConfirmedContributions } from '../services/contributions/contributionsService';
import { computePortfolioWeight } from '../domain/portfolio/positionEngine';
import { computeClubNetProfitLoss } from '../domain/nav/navEngine';
import { getActiveMemberUnits } from '../services/clubs/clubsService';
import { Decimal } from '../domain/decimal';
import type { AssetClass, DistributionRulesRow } from '../types/database';

export interface AllocationRow {
  assetClass: AssetClass;
  value: Decimal;
  weight: Decimal;
}

export interface PortfolioSummary {
  positions: PositionWithAsset[];
  totalPortfolioValue: Decimal;
  allocation: AllocationRow[];
  distributableProfit: Decimal;
  distributionRules: DistributionRulesRow | null;
  estimatedTotalDistribution: Decimal;
  myEstimatedDistribution: Decimal;
}

const ASSET_CLASS_ORDER: AssetClass[] = ['STOCK', 'FUND', 'GOLD', 'BOND', 'CASH', 'DEPOSIT'];

export function usePortfolioSummary() {
  const { activeClub, activeMembership } = useActiveClub();
  const [summary, setSummary] = useState<PortfolioSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!activeClub || !activeMembership) {
      setSummary(null);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const [positions, distributionRules, totalConfirmedContributions, memberUnits, currentNav] = await Promise.all([
        listPositions(activeClub.id),
        getDistributionRules(activeClub.id),
        getTotalConfirmedContributions(activeClub.id),
        getActiveMemberUnits(activeClub.id),
        getCurrentNav(activeClub.id),
      ]);

      // Assumption (spec rule 10): with no live market-data feed in MVP, total
      // portfolio value for allocation purposes is the sum of recorded
      // position market values (which already includes cash held as a CASH
      // position) rather than a separately-tracked figure.
      const totalPortfolioValue = positions.reduce((sum, p) => sum.add(p.market_value), new Decimal(0));

      const classTotals = new Map<AssetClass, Decimal>();
      for (const p of positions) {
        const assetClass = p.assets.asset_class;
        classTotals.set(assetClass, (classTotals.get(assetClass) ?? new Decimal(0)).add(p.market_value));
      }

      const allocation: AllocationRow[] = ASSET_CLASS_ORDER.filter((c) => classTotals.has(c)).map((assetClass) => {
        const value = classTotals.get(assetClass)!;
        return { assetClass, value, weight: computePortfolioWeight(value, totalPortfolioValue) };
      });

      const totalUnits = memberUnits.reduce((sum, m) => sum.add(m.units), new Decimal(0));
      const navBasedTotalValue = totalUnits.isZero() ? totalPortfolioValue : totalUnits.mul(currentNav);

      // Assumption (spec rule 10): "distributable profit" is defined as the
      // club's net profit since inception that has not yet been paid out —
      // i.e. total value above what members have contributed. Never negative.
      const netProfitLoss = computeClubNetProfitLoss(navBasedTotalValue, totalConfirmedContributions);
      const distributableProfit = Decimal.max(netProfitLoss, 0);

      const distributionPercentage = distributionRules ? new Decimal(distributionRules.distribution_percentage) : new Decimal(0);
      const estimatedTotalDistribution = distributableProfit.mul(distributionPercentage);

      const myUnits = new Decimal(activeMembership.current_units);
      const myShare = totalUnits.isZero() ? new Decimal(0) : myUnits.div(totalUnits);
      const myEstimatedDistribution = estimatedTotalDistribution.mul(myShare);

      setSummary({
        positions,
        totalPortfolioValue,
        allocation,
        distributableProfit,
        distributionRules,
        estimatedTotalDistribution,
        myEstimatedDistribution,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load portfolio');
    } finally {
      setIsLoading(false);
    }
  }, [activeClub, activeMembership]);

  useEffect(() => {
    load();
  }, [load]);

  return { summary, isLoading, error, refresh: load };
}

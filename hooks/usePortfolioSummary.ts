import { useCallback, useEffect, useState } from 'react';
import { useActiveClub } from './useActiveClub';
import {
  listPositions,
  estimateDistribution,
  PortfolioServiceError,
  type PositionWithAsset,
  type DistributionEstimate,
} from '../services/portfolio/portfolioService';
import { computePortfolioWeight } from '../domain/portfolio/positionEngine';
import { getLatestValuation } from '../services/contributions/contributionsService';
import { Decimal } from '../domain/decimal';
import type { AssetClass } from '../types/database';

export interface AllocationRow {
  assetClass: AssetClass;
  value: Decimal;
  weight: Decimal;
}

export interface PortfolioSummary {
  positions: PositionWithAsset[];
  totalPortfolioValue: Decimal;
  allocation: AllocationRow[];
  distribution: DistributionEstimate | null;
  myEstimatedDistribution: Decimal;
  valuationDate: string | null;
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
      const [positions, distribution, latestValuation] = await Promise.all([
        listPositions(activeClub.id),
        // No distribution_rules configured yet (e.g. a club still mid-onboarding)
        // means there's nothing to estimate — not an error condition. Any
        // other failure (a real network/DB error) still propagates.
        estimateDistribution(activeClub.id).catch((e) => {
          if (e instanceof PortfolioServiceError && e.message.includes('No distribution rules configured')) return null;
          throw e;
        }),
        getLatestValuation(activeClub.id),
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

      // Read my share directly off the plan's own per-member split, rather
      // than recomputing it separately — one source of truth for the split.
      const myEstimatedDistribution =
        distribution?.perMember.find((m) => m.membershipId === activeMembership.id)?.distributionAmount ?? new Decimal(0);

      setSummary({
        positions,
        totalPortfolioValue,
        allocation,
        distribution,
        myEstimatedDistribution,
        valuationDate: latestValuation?.valuationDate ?? null,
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

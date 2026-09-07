import { useCallback, useEffect, useState } from 'react';
import { useAuth } from './useAuth';
import { useActiveClub } from './useActiveClub';
import { getActiveMemberUnits } from '../services/clubs/clubsService';
import { getCurrentNav, getTotalConfirmedContributions } from '../services/contributions/contributionsService';
import { Decimal } from '../domain/decimal';
import {
  computeMemberSharePercentage,
  computeMemberValue,
  computeNavPerformanceSinceInception,
  computeClubNetProfitLoss,
} from '../domain/nav/navEngine';
import { computeClubValueFromUnits } from '../domain/portfolio/ownership';
import { computeClubAge } from '../domain/portfolio/clubAge';

export interface HomeSummary {
  totalPortfolioValue: Decimal;
  myOwnershipPercentage: Decimal;
  myValue: Decimal;
  clubAgeMonths: number;
  performanceSinceInception: Decimal;
  netProfitLoss: Decimal;
  currentNav: Decimal;
}

export function useHomeSummary() {
  const { user } = useAuth();
  const { activeClub, activeMembership } = useActiveClub();
  const [summary, setSummary] = useState<HomeSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!activeClub || !activeMembership || !user) {
      setSummary(null);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const [currentNav, memberUnits, totalConfirmedContributions] = await Promise.all([
        getCurrentNav(activeClub.id),
        getActiveMemberUnits(activeClub.id),
        getTotalConfirmedContributions(activeClub.id),
      ]);

      const totalUnits = memberUnits.reduce((sum, m) => sum.add(m.units), new Decimal(0));
      const totalPortfolioValue = computeClubValueFromUnits(totalUnits, currentNav);
      const myOwnershipPercentage = computeMemberSharePercentage(activeMembership.current_units, totalUnits);
      const myValue = computeMemberValue(activeMembership.current_units, currentNav);
      const performanceSinceInception = computeNavPerformanceSinceInception(currentNav);
      const netProfitLoss = computeClubNetProfitLoss(totalPortfolioValue, totalConfirmedContributions);
      const clubAge = computeClubAge(new Date(activeClub.start_date));

      setSummary({
        totalPortfolioValue,
        myOwnershipPercentage,
        myValue,
        clubAgeMonths: clubAge.months,
        performanceSinceInception,
        netProfitLoss,
        currentNav,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load club summary');
    } finally {
      setIsLoading(false);
    }
  }, [activeClub, activeMembership, user]);

  useEffect(() => {
    load();
  }, [load]);

  return { summary, isLoading, error, refresh: load };
}

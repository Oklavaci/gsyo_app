import { useCallback, useEffect, useState } from 'react';
import { useActiveClub } from './useActiveClub';
import { listMembers, type MembershipWithUser } from '../services/clubs/clubsService';
import { getCurrentNav, getContributionTotalsByMember } from '../services/contributions/contributionsService';
import { computeOwnershipTable, type MemberOwnership } from '../domain/portfolio/ownership';
import { Decimal } from '../domain/decimal';

export interface RosterEntry {
  membership: MembershipWithUser;
  ownership: MemberOwnership;
  totalContributions: Decimal;
}

export function useClubRoster() {
  const { activeClub } = useActiveClub();
  const [roster, setRoster] = useState<RosterEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!activeClub) {
      setRoster([]);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const [members, currentNav, contributionTotals] = await Promise.all([
        listMembers(activeClub.id),
        getCurrentNav(activeClub.id),
        getContributionTotalsByMember(activeClub.id),
      ]);

      const activeMembers = members.filter((m) => m.status === 'ACTIVE');
      const ownershipTable = computeOwnershipTable(
        activeMembers.map((m) => ({ membershipId: m.id, units: m.current_units })),
        currentNav
      );
      const ownershipByMembershipId = new Map(ownershipTable.map((o) => [o.membershipId, o]));

      setRoster(
        members.map((m) => ({
          membership: m,
          ownership:
            ownershipByMembershipId.get(m.id) ?? {
              membershipId: m.id,
              units: new Decimal(m.current_units),
              sharePercentage: new Decimal(0),
              value: new Decimal(0),
            },
          totalContributions: contributionTotals.get(m.id) ?? new Decimal(0),
        }))
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load club roster');
    } finally {
      setIsLoading(false);
    }
  }, [activeClub]);

  useEffect(() => {
    load();
  }, [load]);

  return { roster, isLoading, error, refresh: load };
}

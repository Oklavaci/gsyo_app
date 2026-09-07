import { useCallback, useEffect, useState } from 'react';
import { useActiveClub } from './useActiveClub';
import { listTransactions } from '../services/portfolio/portfolioService';
import { listContributions } from '../services/contributions/contributionsService';
import { supabase } from '../services/supabase/client';
import type { TransactionType } from '../types/database';

export type ActivityKind = TransactionType | 'CONTRIBUTION' | 'DISTRIBUTION' | 'VALUATION';

export interface ActivityItem {
  id: string;
  kind: ActivityKind;
  date: string;
  title: string;
  subtitle?: string;
  amount: string; // signed decimal string, formatting happens in the component
  isNegativeCashflow: boolean;
}

export function useActivityFeed() {
  const { activeClub } = useActiveClub();
  const [items, setItems] = useState<ActivityItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!activeClub) {
      setItems([]);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const [transactions, contributions, distributionsRes] = await Promise.all([
        listTransactions(activeClub.id, 100),
        listContributions(activeClub.id),
        supabase.from('distributions').select('*').eq('club_id', activeClub.id).order('distribution_date', { ascending: false }),
      ]);

      const txnItems: ActivityItem[] = transactions.map((t) => ({
        id: t.id,
        kind: t.transaction_type,
        date: t.transaction_date,
        title: `${t.transaction_type} · ${t.assets.symbol}`,
        subtitle: t.executed_by ? 'Portfolio Manager' : undefined,
        amount: t.net_amount,
        isNegativeCashflow: t.transaction_type === 'BUY' || t.transaction_type === 'FEE' || t.transaction_type === 'TAX',
      }));

      const contributionItems: ActivityItem[] = contributions
        .filter((c) => c.status !== 'CANCELLED')
        .map((c) => ({
          id: c.id,
          kind: 'CONTRIBUTION',
          date: c.contribution_date,
          title: 'CONTRIBUTION',
          subtitle: c.status === 'PENDING' ? 'Pending confirmation' : undefined,
          amount: c.amount,
          isNegativeCashflow: false,
        }));

      const distributionItems: ActivityItem[] = (distributionsRes.data ?? []).map((d: any) => ({
        id: d.id,
        kind: 'DISTRIBUTION',
        date: d.distribution_date,
        title: 'DISTRIBUTION',
        subtitle: `${(Number(d.distribution_percentage) * 100).toFixed(0)}% of distributable profit`,
        amount: d.total_distribution,
        isNegativeCashflow: true,
      }));

      const all = [...txnItems, ...contributionItems, ...distributionItems].sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
      );

      setItems(all);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load activity');
    } finally {
      setIsLoading(false);
    }
  }, [activeClub]);

  useEffect(() => {
    load();
  }, [load]);

  return { items, isLoading, error, refresh: load };
}

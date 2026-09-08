import { useCallback, useEffect, useState } from 'react';
import { useActiveClub } from './useActiveClub';
import { getActiveMandate, type ActiveMandate } from '../services/portfolio/portfolioService';
import { listMeetings, listProtocols, listProtocolApprovals, listDecisions } from '../services/governance/governanceService';
import type { DecisionRow, MeetingRow, ProtocolApprovalRow, ProtocolRow } from '../types/database';

export interface GovernanceSummary {
  activeMandate: ActiveMandate | null;
  nextMeeting: MeetingRow | null;
  upcomingMeetings: MeetingRow[];
  previousMeetings: MeetingRow[];
  activeProtocol: ProtocolRow | null;
  activeProtocolApprovals: ProtocolApprovalRow[];
  protocolHistory: ProtocolRow[];
  openDecisions: DecisionRow[];
  decisionHistory: DecisionRow[];
}

export function useGovernanceSummary() {
  const { activeClub } = useActiveClub();
  const [summary, setSummary] = useState<GovernanceSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!activeClub) {
      setSummary(null);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const [activeMandate, meetings, protocols, decisions] = await Promise.all([
        getActiveMandate(activeClub.id),
        listMeetings(activeClub.id),
        listProtocols(activeClub.id),
        listDecisions(activeClub.id),
      ]);

      const now = Date.now();
      const upcoming = meetings
        .filter((m) => m.status === 'SCHEDULED' && new Date(m.meeting_date).getTime() >= now)
        .sort((a, b) => new Date(a.meeting_date).getTime() - new Date(b.meeting_date).getTime());
      const past = meetings
        .filter((m) => new Date(m.meeting_date).getTime() < now || m.status !== 'SCHEDULED')
        .sort((a, b) => new Date(b.meeting_date).getTime() - new Date(a.meeting_date).getTime());

      const activeProtocol = protocols.find((p) => p.status === 'ACTIVE') ?? null;
      const activeProtocolApprovals = activeProtocol ? await listProtocolApprovals(activeProtocol.id) : [];

      setSummary({
        activeMandate,
        nextMeeting: upcoming[0] ?? null,
        upcomingMeetings: upcoming,
        previousMeetings: past,
        activeProtocol,
        activeProtocolApprovals,
        protocolHistory: protocols.filter((p) => p.id !== activeProtocol?.id),
        openDecisions: decisions.filter((d) => d.status === 'OPEN'),
        decisionHistory: decisions.filter((d) => d.status !== 'OPEN'),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load governance data');
    } finally {
      setIsLoading(false);
    }
  }, [activeClub]);

  useEffect(() => {
    load();
  }, [load]);

  return { summary, isLoading, error, refresh: load };
}

import { supabase } from '../supabase/client';
import { logAuditEvent } from '../supabase/audit';
import { priceContribution, determineCurrentNav, type LatestValuation } from '../../domain/nav/navEngine';
import { Decimal } from '../../domain/decimal';
import type { ContributionRow, ContributionRulesRow, ValuationRow } from '../../types/database';

export class ContributionsServiceError extends Error {}

function requireData<T>(data: T | null, error: { message: string } | null, context: string): T {
  if (error) throw new ContributionsServiceError(`${context}: ${error.message}`);
  if (data === null) throw new ContributionsServiceError(`${context}: no data returned`);
  return data;
}

export async function getLatestValuation(clubId: string): Promise<LatestValuation | null> {
  const { data, error } = await supabase
    .from('valuations')
    .select('portfolio_value, total_units')
    .eq('club_id', clubId)
    .order('valuation_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw new ContributionsServiceError(`getLatestValuation: ${error.message}`);
  if (!data) return null;
  return { portfolioValue: data.portfolio_value, totalUnits: data.total_units };
}

export async function getCurrentNav(clubId: string): Promise<Decimal> {
  return determineCurrentNav(await getLatestValuation(clubId));
}

/** Sum of all CONFIRMED contributions for a club — used for club/member net P/L (never as a performance figure on its own). */
export async function getTotalConfirmedContributions(clubId: string, memberId?: string): Promise<Decimal> {
  let query = supabase.from('contributions').select('amount').eq('club_id', clubId).eq('status', 'CONFIRMED');
  if (memberId) query = query.eq('member_id', memberId);
  const { data, error } = await query;
  if (error) throw new ContributionsServiceError(`getTotalConfirmedContributions: ${error.message}`);
  return (data ?? []).reduce((sum, row) => sum.add(row.amount), new Decimal(0));
}

/** Confirmed contribution totals grouped by member — used for the Club screen roster. */
export async function getContributionTotalsByMember(clubId: string): Promise<Map<string, Decimal>> {
  const { data, error } = await supabase
    .from('contributions')
    .select('member_id, amount')
    .eq('club_id', clubId)
    .eq('status', 'CONFIRMED');
  if (error) throw new ContributionsServiceError(`getContributionTotalsByMember: ${error.message}`);

  const totals = new Map<string, Decimal>();
  for (const row of data ?? []) {
    totals.set(row.member_id, (totals.get(row.member_id) ?? new Decimal(0)).add(row.amount));
  }
  return totals;
}

export async function listContributions(clubId: string): Promise<ContributionRow[]> {
  const { data, error } = await supabase
    .from('contributions')
    .select('*')
    .eq('club_id', clubId)
    .order('contribution_date', { ascending: false });

  return requireData(data, error, 'listContributions');
}

export async function getContributionRules(clubId: string): Promise<ContributionRulesRow | null> {
  const { data, error } = await supabase.from('contribution_rules').select('*').eq('club_id', clubId).maybeSingle();
  if (error) throw new ContributionsServiceError(`getContributionRules: ${error.message}`);
  return data;
}

export interface RecordContributionInput {
  clubId: string;
  memberId: string;
  amount: string | number;
  contributionDate: string; // ISO date
  notes?: string;
  recordedByUserId: string;
  /** Admins/managers may record and confirm in one step; members recording their own contribution leave it PENDING for confirmation. */
  autoConfirm?: boolean;
}

/**
 * Prices and records a contribution using the domain NAV engine — this is
 * the single entry point contribution recording must go through so NAV
 * determination and unit issuance never drift from the tested formulas in
 * domain/nav/navEngine.ts (spec section 3, rule 4).
 */
export async function recordContribution(input: RecordContributionInput): Promise<ContributionRow> {
  const latestValuation = await getLatestValuation(input.clubId);
  const { navAtContribution, unitsIssued } = priceContribution(input.amount, latestValuation);

  const { data, error } = await supabase
    .from('contributions')
    .insert({
      club_id: input.clubId,
      member_id: input.memberId,
      amount: new Decimal(input.amount).toFixed(2),
      contribution_date: input.contributionDate,
      nav_at_contribution: navAtContribution.toFixed(6),
      units_issued: unitsIssued.toFixed(6),
      status: input.autoConfirm ? 'CONFIRMED' : 'PENDING',
      notes: input.notes ?? null,
      created_by: input.recordedByUserId,
    })
    .select('*')
    .single();

  const contribution = requireData(data, error, 'recordContribution');

  await logAuditEvent({
    clubId: input.clubId,
    userId: input.recordedByUserId,
    eventType: 'CONTRIBUTION_RECORDED',
    entityType: 'contribution',
    entityId: contribution.id,
    eventData: { amount: contribution.amount, navAtContribution: contribution.nav_at_contribution, unitsIssued: contribution.units_issued },
  });

  return contribution;
}

export async function confirmContribution(contributionId: string, clubId: string, actingUserId: string): Promise<void> {
  const { error } = await supabase.from('contributions').update({ status: 'CONFIRMED' }).eq('id', contributionId);
  if (error) throw new ContributionsServiceError(`confirmContribution: ${error.message}`);

  await logAuditEvent({
    clubId,
    userId: actingUserId,
    eventType: 'CONTRIBUTION_CONFIRMED',
    entityType: 'contribution',
    entityId: contributionId,
  });
}

export async function cancelContribution(contributionId: string, clubId: string, actingUserId: string): Promise<void> {
  const { error } = await supabase.from('contributions').update({ status: 'CANCELLED' }).eq('id', contributionId);
  if (error) throw new ContributionsServiceError(`cancelContribution: ${error.message}`);

  await logAuditEvent({
    clubId,
    userId: actingUserId,
    eventType: 'CONTRIBUTION_CANCELLED',
    entityType: 'contribution',
    entityId: contributionId,
  });
}

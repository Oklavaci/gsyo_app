import { supabase } from '../supabase/client';
import { logAuditEvent } from '../supabase/audit';
import { priceContribution, determineCurrentNav, type LatestValuation } from '../../domain/nav/navEngine';
import { Decimal } from '../../domain/decimal';
import { isDevMode } from '../../utils/devMode';
import * as dev from '../../dev/fixtures';
import type { ContributionRow, ContributionRulesRow } from '../../types/database';

export class ContributionsServiceError extends Error {}

function requireData<T>(data: T | null, error: { message: string } | null, context: string): T {
  if (error) throw new ContributionsServiceError(`${context}: ${error.message}`);
  if (data === null) throw new ContributionsServiceError(`${context}: no data returned`);
  return data;
}

export interface LatestValuationWithDate extends LatestValuation {
  valuationDate: string;
}

export async function getLatestValuation(clubId: string): Promise<LatestValuationWithDate | null> {
  if (isDevMode) {
    const latest = [...dev.valuations].sort(
      (a, b) => b.valuation_date.localeCompare(a.valuation_date) || b.created_at.localeCompare(a.created_at)
    )[0];
    return latest ? { portfolioValue: latest.portfolio_value, totalUnits: latest.total_units, valuationDate: latest.valuation_date } : null;
  }

  const { data, error } = await supabase
    .from('valuations')
    .select('portfolio_value, total_units, valuation_date')
    .eq('club_id', clubId)
    .order('valuation_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw new ContributionsServiceError(`getLatestValuation: ${error.message}`);
  if (!data) return null;
  return { portfolioValue: data.portfolio_value, totalUnits: data.total_units, valuationDate: data.valuation_date };
}

export async function getCurrentNav(clubId: string): Promise<Decimal> {
  return determineCurrentNav(await getLatestValuation(clubId));
}

/** Sum of all CONFIRMED contributions for a club — used for club/member net P/L (never as a performance figure on its own). */
export async function getTotalConfirmedContributions(clubId: string, memberId?: string): Promise<Decimal> {
  if (isDevMode) {
    return dev.contributions
      .filter((c) => c.status === 'CONFIRMED' && (!memberId || c.member_id === memberId))
      .reduce((sum, c) => sum.add(c.amount), new Decimal(0));
  }

  let query = supabase.from('contributions').select('amount').eq('club_id', clubId).eq('status', 'CONFIRMED');
  if (memberId) query = query.eq('member_id', memberId);
  const { data, error } = await query;
  if (error) throw new ContributionsServiceError(`getTotalConfirmedContributions: ${error.message}`);
  return (data ?? []).reduce((sum, row) => sum.add(row.amount), new Decimal(0));
}

/** Confirmed contribution totals grouped by member — used for the Club screen roster. */
export async function getContributionTotalsByMember(clubId: string): Promise<Map<string, Decimal>> {
  if (isDevMode) {
    const totals = new Map<string, Decimal>();
    for (const c of dev.contributions.filter((c) => c.status === 'CONFIRMED')) {
      totals.set(c.member_id, (totals.get(c.member_id) ?? new Decimal(0)).add(c.amount));
    }
    return totals;
  }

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
  if (isDevMode) {
    return [...dev.contributions].sort((a, b) => b.contribution_date.localeCompare(a.contribution_date));
  }

  const { data, error } = await supabase
    .from('contributions')
    .select('*')
    .eq('club_id', clubId)
    .order('contribution_date', { ascending: false });

  return requireData(data, error, 'listContributions');
}

export async function getContribution(contributionId: string): Promise<ContributionRow> {
  if (isDevMode) {
    const contribution = dev.contributions.find((c) => c.id === contributionId);
    if (!contribution) throw new ContributionsServiceError('getContribution: not found');
    return contribution;
  }

  const { data, error } = await supabase.from('contributions').select('*').eq('id', contributionId).single();
  return requireData(data, error, 'getContribution');
}

export async function getContributionRules(clubId: string): Promise<ContributionRulesRow | null> {
  if (isDevMode) return dev.contributionRules;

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

  if (isDevMode) {
    const contribution: ContributionRow = {
      id: dev.genId('dev-contribution'),
      club_id: input.clubId,
      member_id: input.memberId,
      amount: new Decimal(input.amount).toFixed(2),
      contribution_date: input.contributionDate,
      nav_at_contribution: navAtContribution.toFixed(6),
      units_issued: unitsIssued.toFixed(6),
      status: input.autoConfirm ? 'CONFIRMED' : 'PENDING',
      notes: input.notes ?? null,
      created_at: new Date().toISOString(),
      created_by: input.recordedByUserId,
    };
    dev.contributions.unshift(contribution);
    if (input.autoConfirm) {
      const membership = dev.memberships.find((m) => m.id === input.memberId);
      if (membership) membership.current_units = new Decimal(membership.current_units).add(unitsIssued).toFixed(6);
    }
    return contribution;
  }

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
  if (isDevMode) {
    const contribution = dev.contributions.find((c) => c.id === contributionId);
    if (contribution && contribution.status !== 'CONFIRMED') {
      contribution.status = 'CONFIRMED';
      const membership = dev.memberships.find((m) => m.id === contribution.member_id);
      if (membership) membership.current_units = new Decimal(membership.current_units).add(contribution.units_issued).toFixed(6);
    }
    return;
  }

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
  if (isDevMode) {
    const contribution = dev.contributions.find((c) => c.id === contributionId);
    if (contribution) {
      if (contribution.status === 'CONFIRMED') {
        const membership = dev.memberships.find((m) => m.id === contribution.member_id);
        if (membership) membership.current_units = new Decimal(membership.current_units).sub(contribution.units_issued).toFixed(6);
      }
      contribution.status = 'CANCELLED';
    }
    return;
  }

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

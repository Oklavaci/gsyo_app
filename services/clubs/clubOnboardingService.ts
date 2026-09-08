import { supabase } from '../supabase/client';
import { logAuditEvent } from '../supabase/audit';
import { createClub, inviteMember, setManager, setClubStatus, findUserIdByEmail, ClubsServiceError } from './clubsService';
import { createMandateVersion, activateMandate } from '../portfolio/portfolioService';
import { createProtocolVersion, approveProtocol, activateProtocol } from '../governance/governanceService';
import type { ClubOnboardingDraft } from '../../hooks/useClubOnboarding';
import type { ClubRow } from '../../types/database';

function buildProtocolContent(draft: ClubOnboardingDraft): string {
  const limits = draft.mandateLimits
    .map((l) => `  ${l.assetClass}: ${(l.minimumPercentage * 100).toFixed(0)}%–${(l.maximumPercentage * 100).toFixed(0)}%`)
    .join('\n');

  return [
    `${draft.name} — Founding Protocol v${draft.protocolVersion}`,
    '',
    draft.description ? draft.description : undefined,
    '',
    'Investment Mandate:',
    limits,
    `  Single Stock Maximum: ${(draft.singleAssetMaxPercentage * 100).toFixed(0)}%`,
    '  Leverage: Prohibited',
    '',
    'Contribution Rules:',
    `  Recommended monthly: ${draft.recommendedMonthlyAmount} TRY`,
    `  Maximum monthly: ${draft.maximumMonthlyAmount} TRY`,
    `  Contribution day: ${draft.contributionDay}`,
    `  Initial lock period: ${draft.lockPeriodMonths} months`,
    '',
    'Profit Distribution:',
    `  Frequency: Annual`,
    `  Distribution: ${(draft.distributionPercentage * 100).toFixed(0)}% of distributable profit`,
    '',
    'Governance Rules (required approval, as a share of active members):',
    `  Strategy Amendment: ${(draft.governanceRules.strategyAmendment * 100).toFixed(0)}%`,
    `  Manager Change: ${(draft.governanceRules.managerChange * 100).toFixed(0)}%`,
    `  New Member: ${(draft.governanceRules.newMember * 100).toFixed(0)}%`,
    `  Protocol Change: ${(draft.governanceRules.protocolChange * 100).toFixed(0)}%`,
  ]
    .filter((line) => line !== undefined)
    .join('\n');
}

/**
 * Commits the entire onboarding wizard draft as a single sequence of writes,
 * ending with the club marked ACTIVE. Simplification (spec rule 10): rather
 * than leaving the club in DRAFT for days while invited members trickle in
 * and approve asynchronously, the founder's completion of this wizard is
 * treated as sufficient to activate the club immediately; invited members
 * can still add their protocol approval afterwards from the Governance tab.
 */
export async function createFullClub(draft: ClubOnboardingDraft, creatorUserId: string): Promise<ClubRow> {
  if (!draft.name.trim()) throw new ClubsServiceError('Club name is required');
  if (draft.mandateLimits.length === 0) throw new ClubsServiceError('At least one mandate limit is required');

  const club = await createClub({
    name: draft.name.trim(),
    description: draft.description.trim() || undefined,
    startDate: draft.startDate,
    createdByUserId: creatorUserId,
  });

  const { data: founderMembership, error: founderMembershipError } = await supabase
    .from('memberships')
    .select('id')
    .eq('club_id', club.id)
    .eq('user_id', creatorUserId)
    .single();
  if (founderMembershipError || !founderMembership) {
    throw new ClubsServiceError(`createFullClub (founder membership lookup): ${founderMembershipError?.message ?? 'not found'}`);
  }

  // 1. Members (creator's own ACTIVE admin membership already exists from createClub).
  const invitedMembershipByEmail = new Map<string, string>();
  for (const m of draft.members) {
    const userId = await findUserIdByEmail(m.email);
    if (!userId) {
      throw new ClubsServiceError(`No Group Finance account found for ${m.email}. They must sign up before being invited.`);
    }
    const membership = await inviteMember({
      clubId: club.id,
      invitedByUserId: creatorUserId,
      userId,
      isAdmin: m.isAdmin,
      joinDate: draft.startDate,
    });
    invitedMembershipByEmail.set(m.email, membership.id);
  }

  // 2. Contribution rules.
  const { error: rulesError } = await supabase.from('contribution_rules').insert({
    club_id: club.id,
    recommended_monthly_amount: draft.recommendedMonthlyAmount,
    maximum_monthly_amount: draft.maximumMonthlyAmount,
    contribution_day: Number(draft.contributionDay),
    lock_period_months: Number(draft.lockPeriodMonths),
  });
  if (rulesError) throw new ClubsServiceError(`createFullClub (contribution rules): ${rulesError.message}`);

  // 3. Investment mandate — created then immediately activated (founding mandate).
  const mandate = await createMandateVersion({
    clubId: club.id,
    version: 1,
    limits: draft.mandateLimits,
    singleAssetMaxPercentage: draft.singleAssetMaxPercentage,
    createdByUserId: creatorUserId,
  });
  await activateMandate(club.id, mandate.id, draft.startDate, creatorUserId);

  // 4. Manager selection. null managerEmail means the founder remains
  // manager (see useClubOnboarding.tsx) — that case must still promote the
  // founder's own membership to MANAGER, not just skip the step, since
  // createClub() only ever creates it as MEMBER/is_admin.
  if (draft.managerEmail) {
    const membershipId = invitedMembershipByEmail.get(draft.managerEmail);
    if (membershipId) {
      await setManager(club.id, membershipId, creatorUserId);
    }
  } else {
    await setManager(club.id, founderMembership.id, creatorUserId);
  }

  // 5. Profit distribution rules.
  const { error: distributionError } = await supabase.from('distribution_rules').insert({
    club_id: club.id,
    frequency: 'ANNUAL',
    distribution_percentage: draft.distributionPercentage,
    next_distribution_date: draft.nextDistributionDate,
  });
  if (distributionError) throw new ClubsServiceError(`createFullClub (distribution rules): ${distributionError.message}`);

  // 6. Protocol — founding document capturing governance rules (spec section 11.4);
  // there is no separate governance_rules table, so thresholds live in the protocol text.
  const protocol = await createProtocolVersion({
    clubId: club.id,
    version: draft.protocolVersion,
    content: buildProtocolContent(draft),
    createdByUserId: creatorUserId,
  });

  await approveProtocol({ clubId: club.id, protocolId: protocol.id, memberId: founderMembership.id, approvingUserId: creatorUserId });
  await activateProtocol({ clubId: club.id, protocolId: protocol.id, effectiveDate: draft.startDate, actingUserId: creatorUserId });

  // 7. Activate the club.
  await setClubStatus(club.id, 'ACTIVE', creatorUserId);

  await logAuditEvent({ clubId: club.id, userId: creatorUserId, eventType: 'CLUB_ACTIVATED', entityType: 'club', entityId: club.id });

  return { ...club, status: 'ACTIVE' };
}

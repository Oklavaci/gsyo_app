import { Decimal, DecimalInput } from '../decimal';

export type VoteValue = 'YES' | 'NO' | 'ABSTAIN';

export interface Vote {
  membershipId: string;
  vote: VoteValue;
}

export type DecisionStatus = 'OPEN' | 'APPROVED' | 'REJECTED';

export interface DecisionOutcome {
  status: DecisionStatus;
  yesCount: number;
  noCount: number;
  abstainCount: number;
  eligibleVoterCount: number;
  yesPercentageOfEligible: Decimal;
  requiredApprovalPercentage: Decimal;
}

/**
 * Voting thresholds are configurable per decision (spec 11.3: e.g. "4/6
 * approval"). Approval is measured as YES votes over the full eligible
 * voter count (active members), not over votes cast — an abstention or a
 * non-vote both fail to count toward approval. This matches the spec's
 * "N / total_members" framing (e.g. "6 / 6 approval" for a new member).
 */
export function evaluateDecision(
  votes: Vote[],
  eligibleVoterCount: number,
  requiredApprovalPercentage: DecimalInput
): DecisionOutcome {
  const required = new Decimal(requiredApprovalPercentage);
  if (eligibleVoterCount <= 0) {
    throw new Error('eligibleVoterCount must be positive');
  }
  if (required.isNegative() || required.gt(1)) {
    throw new Error('requiredApprovalPercentage must be between 0 and 1');
  }

  const yesCount = votes.filter((v) => v.vote === 'YES').length;
  const noCount = votes.filter((v) => v.vote === 'NO').length;
  const abstainCount = votes.filter((v) => v.vote === 'ABSTAIN').length;

  const yesPercentageOfEligible = new Decimal(yesCount).div(eligibleVoterCount).toDecimalPlaces(6, Decimal.ROUND_HALF_UP);

  const status: DecisionStatus = yesPercentageOfEligible.gte(required) ? 'APPROVED' : 'OPEN';

  return {
    status,
    yesCount,
    noCount,
    abstainCount,
    eligibleVoterCount,
    yesPercentageOfEligible,
    requiredApprovalPercentage: required,
  };
}

export interface ProtocolApproval {
  membershipId: string;
  approved: boolean;
}

export interface ProtocolApprovalOutcome {
  approvedCount: number;
  eligibleVoterCount: number;
  fullyApproved: boolean;
}

/**
 * Protocol changes require unanimous approval by default in the spec's
 * example (6/6). The required fraction is still passed in so it stays
 * configurable rather than hard-coded, consistent with governance rules
 * being configurable throughout the app.
 */
export function evaluateProtocolApproval(
  approvals: ProtocolApproval[],
  eligibleVoterCount: number,
  requiredApprovalPercentage: DecimalInput
): ProtocolApprovalOutcome {
  const required = new Decimal(requiredApprovalPercentage);
  const approvedCount = approvals.filter((a) => a.approved).length;
  const fraction = eligibleVoterCount === 0 ? new Decimal(0) : new Decimal(approvedCount).div(eligibleVoterCount);

  return {
    approvedCount,
    eligibleVoterCount,
    fullyApproved: fraction.gte(required),
  };
}

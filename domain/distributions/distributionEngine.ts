import { Decimal, DecimalInput, toMoney } from '../decimal';
import { computeMemberSharePercentage } from '../nav/navEngine';

export interface MemberUnitsAtDistribution {
  membershipId: string;
  units: DecimalInput;
}

export interface MemberDistribution {
  membershipId: string;
  unitsAtDistribution: Decimal;
  ownershipPercentage: Decimal;
  distributionAmount: Decimal;
}

export interface DistributionResult {
  totalDistribution: Decimal;
  perMember: MemberDistribution[];
}

export class DistributionEngineError extends Error {}

/**
 * total_distribution = distributable_profit * distribution_percentage
 * Each member receives their pro-rata share by units at the moment of
 * distribution. Any undistributed profit remains in the portfolio (spec
 * section 16) — this function only calculates and records amounts; it never
 * executes a real payment.
 */
export function computeDistribution(
  distributableProfit: DecimalInput,
  distributionPercentage: DecimalInput,
  members: MemberUnitsAtDistribution[]
): DistributionResult {
  const profit = new Decimal(distributableProfit);
  const pct = new Decimal(distributionPercentage);

  if (profit.isNegative()) {
    throw new DistributionEngineError('distributable_profit cannot be negative');
  }
  if (pct.isNegative() || pct.gt(1)) {
    throw new DistributionEngineError('distribution_percentage must be between 0 and 1');
  }

  const totalDistribution = toMoney(profit.mul(pct));
  const totalUnits = members.reduce((sum, m) => sum.add(m.units), new Decimal(0));

  const perMember: MemberDistribution[] = members.map((m) => {
    const ownershipPercentage = computeMemberSharePercentage(m.units, totalUnits);
    return {
      membershipId: m.membershipId,
      unitsAtDistribution: new Decimal(m.units),
      ownershipPercentage,
      distributionAmount: toMoney(totalDistribution.mul(ownershipPercentage)),
    };
  });

  return { totalDistribution, perMember };
}

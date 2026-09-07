import { Decimal, DecimalInput, toMoney } from '../decimal';
import { computeMemberSharePercentage, computeMemberValue } from '../nav/navEngine';

export interface MemberUnitBalance {
  membershipId: string;
  units: DecimalInput;
}

export interface MemberOwnership {
  membershipId: string;
  units: Decimal;
  sharePercentage: Decimal;
  value: Decimal;
}

/**
 * Computes each member's ownership percentage and current economic value
 * from their unit balances and the club's current NAV. Used by the Club
 * screen roster and the Home screen's "My Ownership" tile.
 */
export function computeOwnershipTable(
  members: MemberUnitBalance[],
  currentNav: DecimalInput
): MemberOwnership[] {
  const totalUnits = members.reduce((sum, m) => sum.add(m.units), new Decimal(0));

  return members.map((m) => ({
    membershipId: m.membershipId,
    units: new Decimal(m.units),
    sharePercentage: computeMemberSharePercentage(m.units, totalUnits),
    value: computeMemberValue(m.units, currentNav),
  }));
}

/**
 * total_portfolio_value implied by units outstanding at the current NAV.
 * Should reconcile with the latest valuation's portfolio_value; a mismatch
 * indicates drift between recorded units and recorded valuations and must
 * be surfaced, not silently corrected (spec rule 12).
 */
export function computeClubValueFromUnits(totalUnits: DecimalInput, currentNav: DecimalInput): Decimal {
  return toMoney(new Decimal(totalUnits).mul(currentNav));
}

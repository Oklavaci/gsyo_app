import { Decimal, DecimalInput, toMoney, toUnits, isPositive, isZeroOrNegative } from '../decimal';

/**
 * Unit/NAV accounting engine.
 *
 * This is the mathematical core of the club's ownership model (spec section 3).
 * Ownership is never derived from raw contribution totals — it is always
 * derived from units, which are issued at the NAV in effect at the moment
 * of each contribution. This is what prevents a later contributor from
 * receiving gains generated before they joined.
 */

export const INITIAL_NAV = new Decimal(100);

export class NavEngineError extends Error {}

/**
 * current_nav = total_portfolio_value / total_units
 *
 * Before any units have ever been issued, there is no portfolio to divide,
 * so NAV is defined as the club's configured initial NAV (100 TRY/unit).
 */
export function computeNav(totalPortfolioValue: DecimalInput, totalUnits: DecimalInput): Decimal {
  const units = new Decimal(totalUnits);
  const value = new Decimal(totalPortfolioValue);

  if (units.isZero()) {
    return INITIAL_NAV;
  }
  if (units.isNegative()) {
    throw new NavEngineError('total_units cannot be negative');
  }
  if (value.isNegative()) {
    throw new NavEngineError('total_portfolio_value cannot be negative');
  }

  return toMoney(value.div(units));
}

/**
 * units_issued = contribution_amount / nav_at_contribution
 *
 * The NAV used here must be the NAV in effect at the moment of contribution,
 * retained permanently on the contribution record. It must never be
 * recalculated from current NAV after the fact.
 */
export function computeUnitsIssued(contributionAmount: DecimalInput, navAtContribution: DecimalInput): Decimal {
  const amount = new Decimal(contributionAmount);
  const nav = new Decimal(navAtContribution);

  if (isZeroOrNegative(amount)) {
    throw new NavEngineError('contribution_amount must be positive');
  }
  if (isZeroOrNegative(nav)) {
    throw new NavEngineError('nav_at_contribution must be positive');
  }

  return toUnits(amount.div(nav));
}

export interface LatestValuation {
  portfolioValue: DecimalInput;
  totalUnits: DecimalInput;
}

/**
 * The NAV a new contribution should be priced at is the club's current NAV:
 * derived from the most recent valuation if one exists, or the initial NAV
 * if the club has never been valued (e.g. its very first contribution).
 */
export function determineCurrentNav(latestValuation: LatestValuation | null): Decimal {
  if (!latestValuation) {
    return INITIAL_NAV;
  }
  return computeNav(latestValuation.portfolioValue, latestValuation.totalUnits);
}

export interface ContributionPricingResult {
  navAtContribution: Decimal;
  unitsIssued: Decimal;
}

/**
 * Prices a new contribution: determines the NAV it should be issued at and
 * how many units that mints. This is the single entry point contribution
 * recording should use, so NAV determination and unit issuance can never
 * drift apart or be computed inconsistently in different places.
 */
export function priceContribution(
  contributionAmount: DecimalInput,
  latestValuation: LatestValuation | null
): ContributionPricingResult {
  const navAtContribution = determineCurrentNav(latestValuation);
  const unitsIssued = computeUnitsIssued(contributionAmount, navAtContribution);
  return { navAtContribution, unitsIssued };
}

/**
 * member_value = member_units * current_nav
 */
export function computeMemberValue(memberUnits: DecimalInput, currentNav: DecimalInput): Decimal {
  return toMoney(new Decimal(memberUnits).mul(currentNav));
}

/**
 * member_share_percentage = member_units / total_units
 * Returned as a fraction in [0, 1], not a 0-100 percentage — callers format for display.
 */
export function computeMemberSharePercentage(memberUnits: DecimalInput, totalUnits: DecimalInput): Decimal {
  const total = new Decimal(totalUnits);
  if (total.isZero()) {
    return new Decimal(0);
  }
  if (total.isNegative()) {
    throw new NavEngineError('total_units cannot be negative');
  }
  return new Decimal(memberUnits).div(total).toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
}

/**
 * Club-wide NAV performance since inception. Because contribution units are
 * always issued at the NAV in effect at contribution time (never below cost),
 * NAV growth is driven only by investment performance, never by new capital
 * coming in — so this ratio is safe to present as "performance", unlike a
 * raw capital-growth ratio would be.
 */
export function computeNavPerformanceSinceInception(currentNav: DecimalInput): Decimal {
  return toRatioPercent(new Decimal(currentNav).sub(INITIAL_NAV).div(INITIAL_NAV));
}

function toRatioPercent(value: Decimal): Decimal {
  return value.toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
}

/**
 * club_net_profit_loss = total_portfolio_value - total_confirmed_contributions
 */
export function computeClubNetProfitLoss(
  totalPortfolioValue: DecimalInput,
  totalConfirmedContributions: DecimalInput
): Decimal {
  return toMoney(new Decimal(totalPortfolioValue).sub(totalConfirmedContributions));
}

/**
 * member_net_profit_loss = member_value - member_total_contributions
 */
export function computeMemberNetProfitLoss(
  memberValue: DecimalInput,
  memberTotalContributions: DecimalInput
): Decimal {
  return toMoney(new Decimal(memberValue).sub(memberTotalContributions));
}

export function assertPositiveContribution(amount: DecimalInput): void {
  if (!isPositive(new Decimal(amount))) {
    throw new NavEngineError('Contribution amount must be greater than zero');
  }
}

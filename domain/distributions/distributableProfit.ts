import { Decimal, DecimalInput, toMoney } from '../decimal';
import { computeNav } from '../nav/navEngine';
import { computeDistribution, type DistributionResult, type MemberUnitsAtDistribution } from './distributionEngine';

/**
 * Separates what actually backs a distribution from raw portfolio
 * appreciation. Unrealized gains are deliberately excluded everywhere in
 * this file: a mark-to-market gain on a position still held is not cash the
 * club can pay out, and treating it as distributable profit would force a
 * SELL (or a cash shortfall) the club never agreed to.
 */

export class DistributableProfitError extends Error {}

// ---------------------------------------------------------------------
// Available cash — derived from the immutable ledger (contributions +
// transactions + distributions already paid), never from a manually
// edited balance or the `positions`/`valuations` cache tables.
// ---------------------------------------------------------------------

export interface CashLedgerInputs {
  confirmedContributions: DecimalInput;
  sellNetProceeds: DecimalInput; // sum of net_amount on SELL transactions
  dividendsReceived: DecimalInput;
  interestReceived: DecimalInput;
  buyNetCost: DecimalInput; // sum of net_amount on BUY transactions
  feesAndTaxesPaid: DecimalInput; // sum of net_amount on standalone FEE/TAX transactions
  distributionsAlreadyPaid: DecimalInput; // sum of total_distribution for RECORDED distributions
}

/**
 * available_cash = cash in (contributions + sale proceeds + dividends/interest)
 *                - cash out (purchases + fees/taxes + distributions already paid)
 *
 * This is a ledger balance, not a snapshot of any single "cash position"
 * row — it reconciles independently of whether the positions cache has
 * been kept up to date.
 */
export function computeAvailableCash(inputs: CashLedgerInputs): Decimal {
  const cashIn = new Decimal(inputs.confirmedContributions)
    .add(inputs.sellNetProceeds)
    .add(inputs.dividendsReceived)
    .add(inputs.interestReceived);
  const cashOut = new Decimal(inputs.buyNetCost).add(inputs.feesAndTaxesPaid).add(inputs.distributionsAlreadyPaid);
  return toMoney(cashIn.sub(cashOut));
}

// ---------------------------------------------------------------------
// Distributable profit — realized income and gains only, net of expenses,
// taxes and prior losses, and never counting a contribution as performance.
// ---------------------------------------------------------------------

export interface ProfitInputs {
  /** Sum of realized_profit_loss across all SELL transactions to date. May be negative. */
  realizedGainsFromSales: DecimalInput;
  dividendsReceived: DecimalInput;
  interestReceived: DecimalInput;
  /** Standalone FEE/TAX transactions — commission/tax already netted into a SELL's realized P/L must not be double-counted here. */
  feesAndTaxesPaid: DecimalInput;
  /** Net realized losses from prior periods not yet offset against profit. Always >= 0. */
  priorRealizedLossesCarriedForward: DecimalInput;
  /** Cumulative amount already paid out in past distributions. Always >= 0. */
  cumulativeProfitAlreadyDistributed: DecimalInput;
}

export interface DistributableProfitBreakdown {
  realizedInvestmentIncome: Decimal; // realized gains + dividends + interest
  expensesAndTaxes: Decimal;
  netRealizedProfit: Decimal; // realizedInvestmentIncome - expensesAndTaxes (may be negative)
  priorLossesApplied: Decimal;
  /** Never negative — the only figure a distribution may be calculated against. */
  cumulativeDistributableProfit: Decimal;
}

export function computeDistributableProfit(inputs: ProfitInputs): DistributableProfitBreakdown {
  const realizedInvestmentIncome = toMoney(
    new Decimal(inputs.realizedGainsFromSales).add(inputs.dividendsReceived).add(inputs.interestReceived)
  );
  const expensesAndTaxes = toMoney(new Decimal(inputs.feesAndTaxesPaid));
  const netRealizedProfit = toMoney(realizedInvestmentIncome.sub(expensesAndTaxes));

  const priorLosses = Decimal.max(new Decimal(inputs.priorRealizedLossesCarriedForward), 0);
  const positiveProfitBeforeLosses = Decimal.max(netRealizedProfit, 0);
  const priorLossesApplied = Decimal.min(priorLosses, positiveProfitBeforeLosses);
  const afterLosses = Decimal.max(toMoney(positiveProfitBeforeLosses.sub(priorLossesApplied)), 0);

  const alreadyDistributed = Decimal.max(new Decimal(inputs.cumulativeProfitAlreadyDistributed), 0);
  const cumulativeDistributableProfit = Decimal.max(toMoney(afterLosses.sub(alreadyDistributed)), 0);

  return {
    realizedInvestmentIncome,
    expensesAndTaxes,
    netRealizedProfit,
    priorLossesApplied: toMoney(priorLossesApplied),
    cumulativeDistributableProfit,
  };
}

// ---------------------------------------------------------------------
// Distribution planning — a policy-percentage request against distributable
// profit, hard-capped by actual available cash. The cap is what turns an
// "estimate" into something that could actually be paid.
// ---------------------------------------------------------------------

export interface DistributionPlanInput {
  distributableProfit: DecimalInput;
  distributionPercentage: DecimalInput; // fraction 0..1, the club's policy
  availableCash: DecimalInput;
  members: MemberUnitsAtDistribution[];
}

export interface DistributionPlan extends DistributionResult {
  requestedAmount: Decimal; // distributableProfit * distributionPercentage, uncapped
  cappedByCash: boolean;
}

/**
 * A distribution must never exceed the permitted distributable amount
 * (profit * policy) nor the club's actual available cash — whichever is
 * smaller wins. The per-member split still happens pro-rata by units, via
 * the same computeDistribution used elsewhere, so this never touches
 * ownership itself (see applyDistributionToValuation below).
 */
export function planDistribution(input: DistributionPlanInput): DistributionPlan {
  const profit = new Decimal(input.distributableProfit);
  const pct = new Decimal(input.distributionPercentage);
  const cash = Decimal.max(new Decimal(input.availableCash), 0);

  if (profit.isNegative()) {
    throw new DistributableProfitError('distributableProfit cannot be negative');
  }
  if (pct.isNegative() || pct.gt(1)) {
    throw new DistributableProfitError('distributionPercentage must be between 0 and 1');
  }

  const requestedAmount = toMoney(profit.mul(pct));
  const approvedAmount = Decimal.min(requestedAmount, cash);
  const cappedByCash = approvedAmount.lt(requestedAmount);

  // Split the already-capped amount pro-rata by units (percentage = 1: the
  // capping already happened above, computeDistribution just allocates it).
  const result = computeDistribution(approvedAmount, 1, input.members);

  return { ...result, requestedAmount, cappedByCash };
}

// ---------------------------------------------------------------------
// Applying a recorded distribution to the club's valuation — proves a
// distribution reduces assets/NAV without creating or destroying units.
// ---------------------------------------------------------------------

export interface PostDistributionValuation {
  portfolioValueAfter: Decimal;
  navAfter: Decimal;
}

/**
 * A distribution pays cash out; it never mints or burns units. Ownership
 * percentages are therefore unchanged by construction (the units array a
 * caller uses before/after is identical) — only each member's per-unit
 * value drops, via the lower post-distribution NAV computed here.
 */
export function applyDistributionToValuation(
  portfolioValueBefore: DecimalInput,
  totalUnits: DecimalInput,
  totalDistributionAmount: DecimalInput
): PostDistributionValuation {
  const portfolioValueAfter = toMoney(new Decimal(portfolioValueBefore).sub(totalDistributionAmount));
  if (portfolioValueAfter.isNegative()) {
    throw new DistributableProfitError('Distribution cannot exceed total portfolio value');
  }
  return {
    portfolioValueAfter,
    navAfter: computeNav(portfolioValueAfter, totalUnits),
  };
}

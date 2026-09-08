import { Decimal, DecimalInput, toMoney, toUnits } from '../decimal';

/**
 * Assumption (spec rule 10 — document ambiguous decisions):
 * cost basis includes commission and other fees paid to acquire the position,
 * but excludes tax (tax on a purchase, if any, is treated as a period cost,
 * not part of the asset's cost). This is a common and defensible convention
 * and keeps average cost directly comparable to current_price for P/L.
 */

export interface Position {
  assetId: string;
  quantity: DecimalInput;
  averageCost: DecimalInput;
  costBasis: DecimalInput;
}

export interface BuyInput {
  quantity: DecimalInput;
  unitPrice: DecimalInput;
  commission?: DecimalInput;
  otherFees?: DecimalInput;
}

export interface SellInput {
  quantity: DecimalInput;
  unitPrice: DecimalInput;
  commission?: DecimalInput;
  tax?: DecimalInput;
  otherFees?: DecimalInput;
}

export interface ApplyBuyResult {
  position: Position;
  grossAmount: Decimal;
  netAmount: Decimal;
}

export interface ApplySellResult {
  position: Position;
  grossAmount: Decimal;
  netAmount: Decimal;
  realizedProfitLoss: Decimal;
}

export class PositionEngineError extends Error {}

/**
 * Applies a BUY to a position using weighted-average cost:
 * new_average_cost = (old_qty * old_avg_cost + new_qty * buy_price + fees) / (old_qty + new_qty)
 */
export function applyBuy(existing: Position | null, input: BuyInput): ApplyBuyResult {
  const qty = new Decimal(input.quantity);
  const price = new Decimal(input.unitPrice);
  const commission = new Decimal(input.commission ?? 0);
  const otherFees = new Decimal(input.otherFees ?? 0);

  if (qty.lte(0)) throw new PositionEngineError('Buy quantity must be positive');
  if (price.lte(0)) throw new PositionEngineError('Buy unit price must be positive');

  const grossAmount = toMoney(qty.mul(price));
  const netAmount = toMoney(grossAmount.add(commission).add(otherFees));

  const oldQty = new Decimal(existing?.quantity ?? 0);
  const oldCostBasis = new Decimal(existing?.costBasis ?? 0);

  const newQty = toUnits(oldQty.add(qty));
  const newCostBasis = toMoney(oldCostBasis.add(netAmount));
  const newAverageCost = newQty.isZero() ? new Decimal(0) : toMoney(newCostBasis.div(newQty));

  return {
    position: {
      assetId: existing?.assetId ?? '',
      quantity: newQty,
      averageCost: newAverageCost,
      costBasis: newCostBasis,
    },
    grossAmount,
    netAmount,
  };
}

/**
 * Applies a SELL to a position. Cost basis is reduced proportionally to the
 * quantity sold (average-cost method); realized P/L is the sale proceeds
 * (net of commission/tax/fees) minus the cost basis released.
 */
export function applySell(existing: Position, input: SellInput): ApplySellResult {
  const qty = new Decimal(input.quantity);
  const price = new Decimal(input.unitPrice);
  const commission = new Decimal(input.commission ?? 0);
  const tax = new Decimal(input.tax ?? 0);
  const otherFees = new Decimal(input.otherFees ?? 0);
  const existingQty = new Decimal(existing.quantity);

  if (qty.lte(0)) throw new PositionEngineError('Sell quantity must be positive');
  if (price.lte(0)) throw new PositionEngineError('Sell unit price must be positive');
  if (qty.gt(existingQty)) {
    throw new PositionEngineError('Cannot sell more than the current position quantity');
  }

  const grossAmount = toMoney(qty.mul(price));
  const netAmount = toMoney(grossAmount.sub(commission).sub(tax).sub(otherFees));

  const avgCost = new Decimal(existing.averageCost);
  const costBasisReleased = toMoney(avgCost.mul(qty));
  const realizedProfitLoss = toMoney(netAmount.sub(costBasisReleased));

  const newQty = toUnits(existingQty.sub(qty));
  const newCostBasis = newQty.isZero() ? new Decimal(0) : toMoney(new Decimal(existing.costBasis).sub(costBasisReleased));

  return {
    position: {
      assetId: existing.assetId,
      quantity: newQty,
      averageCost: newQty.isZero() ? new Decimal(0) : avgCost,
      costBasis: newCostBasis,
    },
    grossAmount,
    netAmount,
    realizedProfitLoss,
  };
}

export interface UnrealizedPL {
  marketValue: Decimal;
  unrealizedProfitLoss: Decimal;
  unrealizedProfitLossPercentage: Decimal;
}

/**
 * unrealized_pl = market_value - cost_basis
 * unrealized_pl_pct = unrealized_pl / cost_basis (0 when cost basis is zero, e.g. empty position)
 */
export function computeUnrealizedPL(quantity: DecimalInput, currentPrice: DecimalInput, costBasis: DecimalInput): UnrealizedPL {
  const marketValue = toMoney(new Decimal(quantity).mul(currentPrice));
  const cost = new Decimal(costBasis);
  const unrealizedProfitLoss = toMoney(marketValue.sub(cost));
  const unrealizedProfitLossPercentage = cost.isZero()
    ? new Decimal(0)
    : unrealizedProfitLoss.div(cost).toDecimalPlaces(6, Decimal.ROUND_HALF_UP);

  return { marketValue, unrealizedProfitLoss, unrealizedProfitLossPercentage };
}

export function computePortfolioWeight(positionMarketValue: DecimalInput, totalPortfolioValue: DecimalInput): Decimal {
  const total = new Decimal(totalPortfolioValue);
  if (total.isZero()) return new Decimal(0);
  return positionMarketValue === undefined
    ? new Decimal(0)
    : new Decimal(positionMarketValue).div(total).toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
}

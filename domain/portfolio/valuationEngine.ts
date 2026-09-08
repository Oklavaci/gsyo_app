import { Decimal, DecimalInput, toMoney, toUnits } from '../decimal';
import { computeNav } from '../nav/navEngine';

/**
 * Turns a Manager's per-asset price entries into an official valuation
 * snapshot. A Manager may only price the club's *existing* positions —
 * there is no field anywhere in this flow for typing an arbitrary total
 * portfolio value, so the total is always position-quantity × price,
 * plus cash pulled from the ledger (see services/portfolio/valuationService.ts
 * for where that cash figure comes from — never entered here).
 */

export class ValuationEngineError extends Error {}

export interface ExistingPosition {
  assetId: string;
  quantity: DecimalInput;
}

export interface ValuationEntry {
  assetId: string;
  /** Price per unit of quantity. For CASH/DEPOSIT-like assets already priced 1:1, still required for consistency. */
  price: DecimalInput;
}

export interface ValuedPosition {
  assetId: string;
  quantity: Decimal;
  price: Decimal;
  marketValue: Decimal;
}

export interface PortfolioValuation {
  positions: ValuedPosition[];
  totalPositionsValue: Decimal;
  cash: Decimal;
  totalPortfolioValue: Decimal;
  totalUnits: Decimal;
  nav: Decimal;
}

/**
 * A valuation is only valid if every currently-held position (quantity > 0)
 * has a corresponding price entry — a missing price would otherwise be
 * silently treated as zero, understating the club's assets and NAV. This is
 * the guard against an "incomplete valuation silently becoming the official
 * NAV" (spec requirement).
 */
export function validateValuationCompleteness(existingPositions: ExistingPosition[], entries: ValuationEntry[]): void {
  const entryByAsset = new Map(entries.map((e) => [e.assetId, e]));

  for (const position of existingPositions) {
    if (new Decimal(position.quantity).isZero()) continue; // nothing held, nothing to price
    const entry = entryByAsset.get(position.assetId);
    if (!entry) {
      throw new ValuationEngineError(`Missing a price for a currently-held position (asset ${position.assetId}).`);
    }
    const price = new Decimal(entry.price);
    if (price.isNegative()) {
      throw new ValuationEngineError(`Price for asset ${position.assetId} cannot be negative.`);
    }
  }

  const knownAssetIds = new Set(existingPositions.map((p) => p.assetId));
  for (const entry of entries) {
    if (!knownAssetIds.has(entry.assetId)) {
      throw new ValuationEngineError(`Priced an asset (${entry.assetId}) the club does not currently hold a position in.`);
    }
  }
}

/**
 * Computes the full valuation snapshot: per-position market value (quantity
 * × price, exactly — never a hand-typed total), the portfolio total, and
 * the resulting NAV. `cash` must already be derived from the ledger by the
 * caller (see computeAvailableCash in distributableProfit.ts) — this
 * function only ever multiplies and sums what it's given.
 */
export function computePortfolioValuation(
  existingPositions: ExistingPosition[],
  entries: ValuationEntry[],
  cash: DecimalInput,
  totalUnits: DecimalInput
): PortfolioValuation {
  validateValuationCompleteness(existingPositions, entries);

  const cashDecimal = new Decimal(cash);
  if (cashDecimal.isNegative()) {
    throw new ValuationEngineError('Cash derived from the ledger cannot be negative.');
  }
  const units = new Decimal(totalUnits);
  if (units.isNegative()) {
    throw new ValuationEngineError('total_units cannot be negative.');
  }

  const entryByAsset = new Map(entries.map((e) => [e.assetId, e]));
  const positions: ValuedPosition[] = existingPositions
    .filter((p) => !new Decimal(p.quantity).isZero())
    .map((p) => {
      const entry = entryByAsset.get(p.assetId)!;
      const quantity = toUnits(p.quantity);
      const price = toMoney(entry.price);
      return { assetId: p.assetId, quantity, price, marketValue: toMoney(quantity.mul(price)) };
    });

  const totalPositionsValue = positions.reduce((sum, p) => sum.add(p.marketValue), new Decimal(0));
  const totalPortfolioValue = toMoney(totalPositionsValue.add(cashDecimal));

  return {
    positions,
    totalPositionsValue: toMoney(totalPositionsValue),
    cash: toMoney(cashDecimal),
    totalPortfolioValue,
    totalUnits: units,
    nav: computeNav(totalPortfolioValue, units),
  };
}

import { Decimal, DecimalInput, toMoney, toRatio } from '../decimal';

export type AssetClass = 'STOCK' | 'FUND' | 'GOLD' | 'BOND' | 'CASH' | 'DEPOSIT';

/**
 * BIST-listed single stocks are grouped under STOCK for allocation purposes;
 * the mandate's "BIST" bucket in the spec maps 1:1 to asset_class = STOCK.
 */
export interface MandateLimit {
  assetClass: AssetClass;
  minimumPercentage: DecimalInput; // fraction 0..1
  maximumPercentage: DecimalInput; // fraction 0..1
}

export interface Mandate {
  id: string;
  version: number;
  limits: MandateLimit[];
  singleAssetMaxPercentage: DecimalInput; // fraction 0..1
  leverageAllowed: false;
  shortSellingAllowed: false;
  borrowingAllowed: false;
}

export interface PositionSnapshot {
  assetId: string;
  assetClass: AssetClass;
  marketValue: DecimalInput;
}

export type ProposedTransactionType = 'BUY' | 'SELL';

export interface ProposedTransaction {
  assetId: string;
  assetClass: AssetClass;
  type: ProposedTransactionType;
  /** Net cash effect of the transaction on the position's market value (gross amount, same sign convention as quantity change). */
  amount: DecimalInput;
}

export interface MandateViolation {
  code:
    | 'ASSET_CLASS_BELOW_MINIMUM'
    | 'ASSET_CLASS_ABOVE_MAXIMUM'
    | 'SINGLE_ASSET_ABOVE_MAXIMUM'
    | 'UNSUPPORTED_ASSET_CLASS'
    | 'LEVERAGE_NOT_ALLOWED'
    | 'INSUFFICIENT_CASH_OR_POSITION';
  message: string;
  assetClass?: AssetClass;
  assetId?: string;
  projectedPercentage?: Decimal;
  limitPercentage?: Decimal;
}

export interface MandateValidationResult {
  allowed: boolean;
  violations: MandateViolation[];
  projectedAllocation: Record<string, Decimal>;
  projectedTotalPortfolioValue: Decimal;
}

const SUPPORTED_ASSET_CLASSES: AssetClass[] = ['STOCK', 'FUND', 'GOLD', 'BOND', 'CASH', 'DEPOSIT'];

/**
 * Projects the portfolio's post-transaction allocation and checks it against
 * the club's active mandate. This is the backend/domain enforcement point —
 * it must be called before a transaction is persisted, not only surfaced as
 * a UI warning (spec section 19). Violations are blocking: a non-empty
 * `violations` array means the transaction MUST be rejected.
 */
export function validateTransactionAgainstMandate(
  mandate: Mandate,
  currentPositions: PositionSnapshot[],
  transaction: ProposedTransaction
): MandateValidationResult {
  const violations: MandateViolation[] = [];

  if (!SUPPORTED_ASSET_CLASSES.includes(transaction.assetClass)) {
    violations.push({
      code: 'UNSUPPORTED_ASSET_CLASS',
      message: `Asset class ${transaction.assetClass} is not part of the supported investment universe.`,
      assetClass: transaction.assetClass,
    });
  }

  const delta =
    transaction.type === 'BUY' ? new Decimal(transaction.amount) : new Decimal(transaction.amount).neg();

  const positionValueById = new Map<string, Decimal>();
  const classTotals = new Map<AssetClass, Decimal>();
  let totalValue = new Decimal(0);

  for (const p of currentPositions) {
    const value = new Decimal(p.marketValue);
    positionValueById.set(p.assetId, (positionValueById.get(p.assetId) ?? new Decimal(0)).add(value));
    classTotals.set(p.assetClass, (classTotals.get(p.assetClass) ?? new Decimal(0)).add(value));
    totalValue = totalValue.add(value);
  }

  // Apply the proposed transaction to the projected state.
  const newAssetValue = (positionValueById.get(transaction.assetId) ?? new Decimal(0)).add(delta);
  if (newAssetValue.isNegative()) {
    violations.push({
      code: 'INSUFFICIENT_CASH_OR_POSITION',
      message: 'Transaction would reduce the position below zero.',
      assetId: transaction.assetId,
      assetClass: transaction.assetClass,
    });
  }
  positionValueById.set(transaction.assetId, Decimal.max(newAssetValue, 0));
  classTotals.set(transaction.assetClass, (classTotals.get(transaction.assetClass) ?? new Decimal(0)).add(delta));
  totalValue = totalValue.add(delta);

  const projectedAllocation: Record<string, Decimal> = {};
  if (totalValue.isPositive()) {
    for (const [assetClass, value] of classTotals.entries()) {
      projectedAllocation[assetClass] = toRatio(Decimal.max(value, 0).div(totalValue));
    }

    for (const limit of mandate.limits) {
      const classValue = Decimal.max(classTotals.get(limit.assetClass) ?? new Decimal(0), 0);
      const pct = toRatio(classValue.div(totalValue));
      const min = new Decimal(limit.minimumPercentage);
      const max = new Decimal(limit.maximumPercentage);

      if (pct.gt(max)) {
        violations.push({
          code: 'ASSET_CLASS_ABOVE_MAXIMUM',
          message: `This transaction would increase ${limit.assetClass} exposure to ${pct
            .mul(100)
            .toFixed(1)}%, above the mandate maximum of ${max.mul(100).toFixed(0)}%.`,
          assetClass: limit.assetClass,
          projectedPercentage: pct,
          limitPercentage: max,
        });
      }
      // Only enforce the minimum when this transaction is a SELL, i.e. it can only be
      // *this* transaction's fault that the class fell below minimum on a decrease.
      if (transaction.type === 'SELL' && transaction.assetClass === limit.assetClass && pct.lt(min)) {
        violations.push({
          code: 'ASSET_CLASS_BELOW_MINIMUM',
          message: `This sale would reduce ${limit.assetClass} exposure to ${pct
            .mul(100)
            .toFixed(1)}%, below the mandate minimum of ${min.mul(100).toFixed(0)}%.`,
          assetClass: limit.assetClass,
          projectedPercentage: pct,
          limitPercentage: min,
        });
      }
    }

    if (transaction.assetClass === 'STOCK') {
      const singleAssetValue = Decimal.max(positionValueById.get(transaction.assetId) ?? new Decimal(0), 0);
      const singleAssetPct = toRatio(singleAssetValue.div(totalValue));
      const singleMax = new Decimal(mandate.singleAssetMaxPercentage);
      if (singleAssetPct.gt(singleMax)) {
        violations.push({
          code: 'SINGLE_ASSET_ABOVE_MAXIMUM',
          message: `This purchase would increase this single stock to ${singleAssetPct
            .mul(100)
            .toFixed(1)}% of the portfolio, above the single-stock maximum of ${singleMax
            .mul(100)
            .toFixed(0)}%.`,
          assetId: transaction.assetId,
          assetClass: transaction.assetClass,
          projectedPercentage: singleAssetPct,
          limitPercentage: singleMax,
        });
      }
    }
  }

  return {
    allowed: violations.length === 0,
    violations,
    projectedAllocation,
    projectedTotalPortfolioValue: toMoney(totalValue),
  };
}

import { Decimal, DecimalInput } from '../decimal';
import { applyBuy, applySell, type Position } from './positionEngine';

/**
 * Positions must be a deterministic projection of the ledger — never a
 * hand-edited balance. This replays every BUY/SELL for an asset, in
 * ledger order, through the same applyBuy/applySell the live recording
 * path uses, so a "rebuild from scratch" and "recorded incrementally,
 * transaction by transaction" always produce identical results.
 *
 * DIVIDEND/INTEREST/FEE/TAX transactions carry no quantity/price (they're
 * pure cash flow, not a change in what's held) and are correctly excluded
 * from position quantity/cost-basis here — see computeAvailableCash in
 * distributions/distributableProfit.ts for where they DO take effect (cash).
 */

export interface LedgerTransaction {
  assetId: string;
  transactionType: 'BUY' | 'SELL' | 'DIVIDEND' | 'INTEREST' | 'FEE' | 'TAX';
  transactionDate: string;
  createdAt: string;
  quantity: DecimalInput;
  unitPrice: DecimalInput;
  commission: DecimalInput;
  tax: DecimalInput;
  otherFees: DecimalInput;
}

export interface ProjectedPosition {
  assetId: string;
  quantity: Decimal;
  averageCost: Decimal;
  costBasis: Decimal;
  /** Cumulative realized P/L across every SELL of this asset to date. */
  cumulativeRealizedProfitLoss: Decimal;
}

export class PositionProjectionError extends Error {}

/**
 * Rebuilds every asset's position purely from its BUY/SELL history.
 * Transactions are sorted by (transaction_date, created_at) before
 * replay, so recording order in the database never matters — only
 * chronological order does.
 */
export function rebuildPositionsFromLedger(transactions: LedgerTransaction[]): Map<string, ProjectedPosition> {
  const byAsset = new Map<string, LedgerTransaction[]>();
  for (const t of transactions) {
    if (t.transactionType !== 'BUY' && t.transactionType !== 'SELL') continue;
    const list = byAsset.get(t.assetId) ?? [];
    list.push(t);
    byAsset.set(t.assetId, list);
  }

  const result = new Map<string, ProjectedPosition>();

  for (const [assetId, assetTransactions] of byAsset) {
    const sorted = [...assetTransactions].sort(
      (a, b) => a.transactionDate.localeCompare(b.transactionDate) || a.createdAt.localeCompare(b.createdAt)
    );

    let position: Position | null = null;
    let cumulativeRealizedProfitLoss = new Decimal(0);

    for (const t of sorted) {
      if (t.transactionType === 'BUY') {
        const applied = applyBuy(position, {
          quantity: t.quantity,
          unitPrice: t.unitPrice,
          commission: t.commission,
          otherFees: t.otherFees,
        });
        position = { ...applied.position, assetId };
      } else {
        if (!position) {
          throw new PositionProjectionError(`Ledger has a SELL of asset ${assetId} before any BUY — cannot replay.`);
        }
        const applied = applySell(position, {
          quantity: t.quantity,
          unitPrice: t.unitPrice,
          commission: t.commission,
          tax: t.tax,
          otherFees: t.otherFees,
        });
        position = { ...applied.position, assetId };
        cumulativeRealizedProfitLoss = cumulativeRealizedProfitLoss.add(applied.realizedProfitLoss);
      }
    }

    if (position) {
      result.set(assetId, {
        assetId,
        quantity: new Decimal(position.quantity),
        averageCost: new Decimal(position.averageCost),
        costBasis: new Decimal(position.costBasis),
        cumulativeRealizedProfitLoss,
      });
    }
  }

  return result;
}

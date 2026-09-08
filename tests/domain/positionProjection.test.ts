import { Decimal } from '../../domain/decimal';
import { applyBuy, applySell, type Position } from '../../domain/portfolio/positionEngine';
import { rebuildPositionsFromLedger, PositionProjectionError, type LedgerTransaction } from '../../domain/portfolio/positionProjection';

function txn(overrides: Partial<LedgerTransaction> & Pick<LedgerTransaction, 'assetId' | 'transactionType'>): LedgerTransaction {
  return {
    transactionDate: '2026-01-01',
    createdAt: '2026-01-01T00:00:00Z',
    quantity: 0,
    unitPrice: 0,
    commission: 0,
    tax: 0,
    otherFees: 0,
    ...overrides,
  };
}

describe('positionProjection', () => {
  it('rebuilds a single asset position identically to applying each BUY/SELL incrementally', () => {
    const ledger: LedgerTransaction[] = [
      txn({ assetId: 'a', transactionType: 'BUY', transactionDate: '2026-01-01', quantity: 100, unitPrice: 200, commission: 40 }),
      txn({ assetId: 'a', transactionType: 'BUY', transactionDate: '2026-02-01', quantity: 100, unitPrice: 240 }),
      txn({ assetId: 'a', transactionType: 'SELL', transactionDate: '2026-03-01', quantity: 50, unitPrice: 260, commission: 13, tax: 5 }),
    ];

    // What recordTransaction would have produced, applying each in order.
    let incremental: Position | null = null;
    let incrementalRealized = new Decimal(0);
    incremental = applyBuy(incremental, { quantity: 100, unitPrice: 200, commission: 40 }).position;
    incremental = applyBuy(incremental, { quantity: 100, unitPrice: 240 }).position;
    const sellResult = applySell(incremental, { quantity: 50, unitPrice: 260, commission: 13, tax: 5 });
    incremental = sellResult.position;
    incrementalRealized = incrementalRealized.add(sellResult.realizedProfitLoss);

    const rebuilt = rebuildPositionsFromLedger(ledger).get('a')!;

    expect(rebuilt.quantity.toString()).toBe(new Decimal(incremental.quantity).toString());
    expect(rebuilt.averageCost.toString()).toBe(new Decimal(incremental.averageCost).toString());
    expect(rebuilt.costBasis.toString()).toBe(new Decimal(incremental.costBasis).toString());
    expect(rebuilt.cumulativeRealizedProfitLoss.toString()).toBe(incrementalRealized.toString());
  });

  it('is insensitive to the order transactions were recorded in — only chronological (transaction_date) order matters', () => {
    const chronological: LedgerTransaction[] = [
      txn({ assetId: 'a', transactionType: 'BUY', transactionDate: '2026-01-01', quantity: 10, unitPrice: 100 }),
      txn({ assetId: 'a', transactionType: 'SELL', transactionDate: '2026-02-01', quantity: 5, unitPrice: 150 }),
    ];
    // Same two transactions, but inserted into the ledger in reverse (e.g. a
    // late correction recorded after the fact) — the rebuild must still
    // replay them in transaction_date order, not insertion order.
    const outOfOrder = [chronological[1], chronological[0]];

    const a = rebuildPositionsFromLedger(chronological).get('a')!;
    const b = rebuildPositionsFromLedger(outOfOrder).get('a')!;
    expect(a.quantity.toString()).toBe(b.quantity.toString());
    expect(a.costBasis.toString()).toBe(b.costBasis.toString());
    expect(a.cumulativeRealizedProfitLoss.toString()).toBe(b.cumulativeRealizedProfitLoss.toString());
  });

  it('DIVIDEND, INTEREST, FEE and TAX transactions never affect quantity or cost basis — only cash (handled elsewhere)', () => {
    const withNonTradingTxns: LedgerTransaction[] = [
      txn({ assetId: 'a', transactionType: 'BUY', transactionDate: '2026-01-01', quantity: 100, unitPrice: 100 }),
      txn({ assetId: 'a', transactionType: 'DIVIDEND', transactionDate: '2026-01-15' }),
      txn({ assetId: 'a', transactionType: 'FEE', transactionDate: '2026-01-20' }),
      txn({ assetId: 'a', transactionType: 'TAX', transactionDate: '2026-01-25' }),
      txn({ assetId: 'a', transactionType: 'INTEREST', transactionDate: '2026-01-30' }),
    ];
    const buyOnly: LedgerTransaction[] = [txn({ assetId: 'a', transactionType: 'BUY', transactionDate: '2026-01-01', quantity: 100, unitPrice: 100 })];

    const withExtras = rebuildPositionsFromLedger(withNonTradingTxns).get('a')!;
    const withoutExtras = rebuildPositionsFromLedger(buyOnly).get('a')!;
    expect(withExtras.quantity.toString()).toBe(withoutExtras.quantity.toString());
    expect(withExtras.costBasis.toString()).toBe(withoutExtras.costBasis.toString());
  });

  it('handles multiple independent assets without cross-contamination', () => {
    const ledger: LedgerTransaction[] = [
      txn({ assetId: 'a', transactionType: 'BUY', transactionDate: '2026-01-01', quantity: 10, unitPrice: 100 }),
      txn({ assetId: 'b', transactionType: 'BUY', transactionDate: '2026-01-01', quantity: 5, unitPrice: 500 }),
      txn({ assetId: 'a', transactionType: 'SELL', transactionDate: '2026-02-01', quantity: 4, unitPrice: 120 }),
    ];
    const result = rebuildPositionsFromLedger(ledger);
    expect(result.get('a')!.quantity.toString()).toBe('6');
    expect(result.get('b')!.quantity.toString()).toBe('5');
  });

  it('rejects a ledger with a SELL preceding any BUY for that asset', () => {
    const ledger: LedgerTransaction[] = [txn({ assetId: 'a', transactionType: 'SELL', quantity: 1, unitPrice: 100 })];
    expect(() => rebuildPositionsFromLedger(ledger)).toThrow(PositionProjectionError);
  });

  it('an asset fully exited (sold down to zero) still appears with zero quantity, not silently dropped', () => {
    const ledger: LedgerTransaction[] = [
      txn({ assetId: 'a', transactionType: 'BUY', transactionDate: '2026-01-01', quantity: 10, unitPrice: 100 }),
      txn({ assetId: 'a', transactionType: 'SELL', transactionDate: '2026-02-01', quantity: 10, unitPrice: 120 }),
    ];
    const result = rebuildPositionsFromLedger(ledger).get('a')!;
    expect(result.quantity.toString()).toBe('0');
    expect(result.costBasis.toString()).toBe('0');
  });
});

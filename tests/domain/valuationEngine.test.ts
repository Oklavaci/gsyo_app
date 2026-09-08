import {
  computePortfolioValuation,
  validateValuationCompleteness,
  ValuationEngineError,
} from '../../domain/portfolio/valuationEngine';
import { determineCurrentNav, computeUnitsIssued, computeMemberSharePercentage } from '../../domain/nav/navEngine';

describe('valuationEngine', () => {
  describe('required sprint scenario: a Manager valuation raises NAV before a second member joins', () => {
    it('walks the full 8-step scenario end to end', () => {
      // 1. Member A contributes 10,000 TRY at the initial NAV of 100 -> 100 units.
      const navAtA = determineCurrentNav(null);
      expect(navAtA.toString()).toBe('100');
      const unitsA = computeUnitsIssued(10000, navAtA);
      expect(unitsA.toString()).toBe('100');

      // The club's only position: 100 shares of a single holding, bought at 100 each (the 10,000 contribution).
      const existingPositions = [{ assetId: 'holding-1', quantity: 100 }];

      // 2. The Manager records a valuation that raises the existing portfolio from 10,000 to 11,000
      //    (no new cash has come in — same 100 shares, repriced to 110 each).
      const valuation1 = computePortfolioValuation(existingPositions, [{ assetId: 'holding-1', price: 110 }], 0, unitsA);
      expect(valuation1.totalPortfolioValue.toString()).toBe('11000');

      // 3. NAV becomes 110.
      expect(valuation1.nav.toString()).toBe('110');

      // 4. Member B contributes 11,000 TRY -> priced at the new NAV -> 100 units.
      const navAtB = determineCurrentNav({ portfolioValue: valuation1.totalPortfolioValue, totalUnits: unitsA });
      expect(navAtB.toString()).toBe('110');
      const unitsB = computeUnitsIssued(11000, navAtB);
      expect(unitsB.toString()).toBe('100');

      const totalUnitsAfterB = unitsA.add(unitsB);
      expect(totalUnitsAfterB.toString()).toBe('200');

      // 5. Total portfolio value becomes 22,000 (the same 100 shares @ 110, plus B's 11,000 sitting as cash)
      //    and total units become 200.
      const valuation2 = computePortfolioValuation(
        existingPositions,
        [{ assetId: 'holding-1', price: 110 }],
        11000, // B's contribution, not yet deployed into a position
        totalUnitsAfterB
      );
      expect(valuation2.totalPortfolioValue.toString()).toBe('22000');
      expect(valuation2.totalUnits.toString()).toBe('200');

      // 6. NAV remains 110 — B's contribution alone did not move it.
      expect(valuation2.nav.toString()).toBe('110');
      expect(valuation2.nav.toString()).toBe(valuation1.nav.toString());

      // 7. Both members own 50%.
      const shareA = computeMemberSharePercentage(unitsA, totalUnitsAfterB);
      const shareB = computeMemberSharePercentage(unitsB, totalUnitsAfterB);
      expect(shareA.toString()).toBe('0.5');
      expect(shareB.toString()).toBe('0.5');

      // 8. The contribution did not create investment performance: NAV before and after
      //    Member B's contribution is identical (110 -> 110). Only the Manager's valuation
      //    (step 2) — never a contribution — moved NAV in this scenario.
      expect(navAtB.toString()).toBe(valuation1.nav.toString());
    });
  });

  describe('validateValuationCompleteness', () => {
    it('rejects a valuation missing a price for a currently-held position', () => {
      expect(() => validateValuationCompleteness([{ assetId: 'a', quantity: 10 }], [])).toThrow(ValuationEngineError);
    });

    it('rejects a negative price', () => {
      expect(() => validateValuationCompleteness([{ assetId: 'a', quantity: 10 }], [{ assetId: 'a', price: -1 }])).toThrow(
        ValuationEngineError
      );
    });

    it('rejects pricing an asset the club holds no position in', () => {
      expect(() =>
        validateValuationCompleteness([{ assetId: 'a', quantity: 10 }], [{ assetId: 'a', price: 100 }, { assetId: 'b', price: 50 }])
      ).toThrow(ValuationEngineError);
    });

    it('does not require a price for a fully-exited (zero quantity) position', () => {
      expect(() => validateValuationCompleteness([{ assetId: 'a', quantity: 0 }], [])).not.toThrow();
    });

    it('accepts a complete valuation', () => {
      expect(() =>
        validateValuationCompleteness([{ assetId: 'a', quantity: 10 }, { assetId: 'b', quantity: 5 }], [
          { assetId: 'a', price: 100 },
          { assetId: 'b', price: 50 },
        ])
      ).not.toThrow();
    });
  });

  describe('computePortfolioValuation', () => {
    it('sums quantity x price across positions plus ledger-derived cash — never a hand-typed total', () => {
      const result = computePortfolioValuation(
        [
          { assetId: 'stock', quantity: 100 },
          { assetId: 'gold', quantity: 5 },
        ],
        [
          { assetId: 'stock', price: 42.5 },
          { assetId: 'gold', price: 2500 },
        ],
        1000, // cash
        150
      );
      // 100*42.5 + 5*2500 + 1000 = 4250 + 12500 + 1000 = 17750
      expect(result.totalPositionsValue.toString()).toBe('16750');
      expect(result.totalPortfolioValue.toString()).toBe('17750');
      expect(result.nav.toString()).toBe(result.totalPortfolioValue.div(150).toDecimalPlaces(2).toString());
    });

    it('rejects negative cash or negative total units', () => {
      expect(() => computePortfolioValuation([], [], -1, 100)).toThrow(ValuationEngineError);
      expect(() => computePortfolioValuation([], [], 0, -1)).toThrow(ValuationEngineError);
    });

    it('excludes zero-quantity positions from the valued list without requiring a price', () => {
      const result = computePortfolioValuation([{ assetId: 'exited', quantity: 0 }], [], 500, 10);
      expect(result.positions).toHaveLength(0);
      expect(result.totalPortfolioValue.toString()).toBe('500');
    });
  });
});

import {
  applyBuy,
  applySell,
  computeUnrealizedPL,
  computePortfolioWeight,
  PositionEngineError,
} from '../../domain/portfolio/positionEngine';

describe('positionEngine', () => {
  describe('applyBuy', () => {
    it('opens a new position with cost basis including commission and fees', () => {
      const result = applyBuy(null, { quantity: 100, unitPrice: 200, commission: 40, otherFees: 10 });
      expect(result.grossAmount.toString()).toBe('20000');
      expect(result.netAmount.toString()).toBe('20050');
      expect(result.position.quantity.toString()).toBe('100');
      expect(result.position.costBasis.toString()).toBe('20050');
      expect(result.position.averageCost.toString()).toBe('200.5');
    });

    it('recomputes weighted-average cost when adding to an existing position', () => {
      const first = applyBuy(null, { quantity: 100, unitPrice: 200 });
      const second = applyBuy(first.position, { quantity: 100, unitPrice: 240 });

      // (100*200 + 100*240) / 200 = 220
      expect(second.position.quantity.toString()).toBe('200');
      expect(second.position.averageCost.toString()).toBe('220');
      expect(second.position.costBasis.toString()).toBe('44000');
    });

    it('rejects a non-positive quantity or price', () => {
      expect(() => applyBuy(null, { quantity: 0, unitPrice: 100 })).toThrow(PositionEngineError);
      expect(() => applyBuy(null, { quantity: 10, unitPrice: 0 })).toThrow(PositionEngineError);
    });
  });

  describe('applySell', () => {
    it('computes realized P/L as net proceeds minus released cost basis', () => {
      const bought = applyBuy(null, { quantity: 100, unitPrice: 200 }); // cost basis 20,000, avg cost 200
      const sold = applySell(bought.position, { quantity: 40, unitPrice: 250, commission: 20, otherFees: 5 });

      // gross = 40*250 = 10,000; net = 10,000 - 25 = 9,975
      // cost released = 40 * 200 = 8,000
      // realized P/L = 9,975 - 8,000 = 1,975
      expect(sold.grossAmount.toString()).toBe('10000');
      expect(sold.netAmount.toString()).toBe('9975');
      expect(sold.realizedProfitLoss.toString()).toBe('1975');
      expect(sold.position.quantity.toString()).toBe('60');
      expect(sold.position.costBasis.toString()).toBe('12000');
      expect(sold.position.averageCost.toString()).toBe('200'); // average cost unchanged by a sell
    });

    it('nets tax out of proceeds and realized P/L, not just commission and other fees', () => {
      const bought = applyBuy(null, { quantity: 100, unitPrice: 200 }); // cost basis 20,000, avg cost 200
      const sold = applySell(bought.position, { quantity: 40, unitPrice: 250, commission: 20, tax: 15, otherFees: 5 });

      // gross = 10,000; net = 10,000 - 20 - 15 - 5 = 9,960
      // cost released = 8,000; realized P/L = 9,960 - 8,000 = 1,960
      expect(sold.netAmount.toString()).toBe('9960');
      expect(sold.realizedProfitLoss.toString()).toBe('1960');
    });

    it('zeroes out cost basis and average cost when the full position is sold', () => {
      const bought = applyBuy(null, { quantity: 50, unitPrice: 100 });
      const sold = applySell(bought.position, { quantity: 50, unitPrice: 120 });

      expect(sold.position.quantity.toString()).toBe('0');
      expect(sold.position.costBasis.toString()).toBe('0');
      expect(sold.position.averageCost.toString()).toBe('0');
    });

    it('rejects selling more than the held quantity', () => {
      const bought = applyBuy(null, { quantity: 10, unitPrice: 100 });
      expect(() => applySell(bought.position, { quantity: 11, unitPrice: 100 })).toThrow(PositionEngineError);
    });
  });

  describe('computeUnrealizedPL', () => {
    it('computes gain when market value exceeds cost basis', () => {
      const result = computeUnrealizedPL(100, 424, 37600); // matches ASELS example: 42,400 value
      expect(result.marketValue.toString()).toBe('42400');
      expect(result.unrealizedProfitLoss.toString()).toBe('4800');
      expect(result.unrealizedProfitLossPercentage.toNumber()).toBeCloseTo(0.1277, 4);
    });

    it('returns 0% when cost basis is zero (no exposure yet)', () => {
      const result = computeUnrealizedPL(0, 100, 0);
      expect(result.unrealizedProfitLossPercentage.toString()).toBe('0');
    });
  });

  describe('computePortfolioWeight', () => {
    it('computes a position weight as a fraction of total portfolio value', () => {
      expect(computePortfolioWeight(42400, 684320).toNumber()).toBeCloseTo(0.06196, 4);
    });

    it('returns 0 when total portfolio value is zero', () => {
      expect(computePortfolioWeight(100, 0).toString()).toBe('0');
    });
  });
});

import { Decimal } from '../../domain/decimal';
import { computeNav } from '../../domain/nav/navEngine';
import { computeOwnershipTable } from '../../domain/portfolio/ownership';
import {
  computeAvailableCash,
  computeDistributableProfit,
  planDistribution,
  applyDistributionToValuation,
  DistributableProfitError,
} from '../../domain/distributions/distributableProfit';

describe('distributableProfit', () => {
  describe('computeAvailableCash', () => {
    it('is cash in (contributions + sale proceeds + dividends/interest) minus cash out (purchases + fees/taxes + prior distributions)', () => {
      const cash = computeAvailableCash({
        confirmedContributions: 100000,
        sellNetProceeds: 12000,
        dividendsReceived: 1500,
        interestReceived: 300,
        buyNetCost: 80000,
        feesAndTaxesPaid: 400,
        distributionsAlreadyPaid: 5000,
      });
      // 100000 + 12000 + 1500 + 300 - 80000 - 400 - 5000 = 28400
      expect(cash.toString()).toBe('28400');
    });

    it('is derived only from the immutable ledger, never from a manually set balance', () => {
      // Two clubs with identical net cash but arrived at via different
      // transaction histories must produce the same available cash — the
      // function has no "balance" input to fudge.
      const cashA = computeAvailableCash({
        confirmedContributions: 10000,
        sellNetProceeds: 0,
        dividendsReceived: 0,
        interestReceived: 0,
        buyNetCost: 4000,
        feesAndTaxesPaid: 0,
        distributionsAlreadyPaid: 0,
      });
      const cashB = computeAvailableCash({
        confirmedContributions: 20000,
        sellNetProceeds: 1000,
        dividendsReceived: 0,
        interestReceived: 0,
        buyNetCost: 15000,
        feesAndTaxesPaid: 0,
        distributionsAlreadyPaid: 0,
      });
      expect(cashA.toString()).toBe('6000');
      expect(cashB.toString()).toBe('6000');
    });
  });

  describe('computeDistributableProfit', () => {
    it('excludes unrealized gains entirely — only realized income/gains count', () => {
      // No inputs here represent unrealized marks at all; the function has
      // no parameter for them by design.
      const result = computeDistributableProfit({
        realizedGainsFromSales: 5000,
        dividendsReceived: 1000,
        interestReceived: 200,
        feesAndTaxesPaid: 0,
        priorRealizedLossesCarriedForward: 0,
        cumulativeProfitAlreadyDistributed: 0,
      });
      expect(result.realizedInvestmentIncome.toString()).toBe('6200');
      expect(result.cumulativeDistributableProfit.toString()).toBe('6200');
    });

    it('nets fees and taxes against realized income before anything is distributable', () => {
      const result = computeDistributableProfit({
        realizedGainsFromSales: 10000,
        dividendsReceived: 500,
        interestReceived: 0,
        feesAndTaxesPaid: 1200,
        priorRealizedLossesCarriedForward: 0,
        cumulativeProfitAlreadyDistributed: 0,
      });
      expect(result.expensesAndTaxes.toString()).toBe('1200');
      expect(result.netRealizedProfit.toString()).toBe('9300');
      expect(result.cumulativeDistributableProfit.toString()).toBe('9300');
    });

    it('applies prior realized losses before any new profit becomes distributable', () => {
      const result = computeDistributableProfit({
        realizedGainsFromSales: 8000,
        dividendsReceived: 0,
        interestReceived: 0,
        feesAndTaxesPaid: 0,
        priorRealizedLossesCarriedForward: 5000,
        cumulativeProfitAlreadyDistributed: 0,
      });
      expect(result.priorLossesApplied.toString()).toBe('5000');
      expect(result.cumulativeDistributableProfit.toString()).toBe('3000');
    });

    it('a prior loss larger than current profit floors distributable profit at zero, never negative', () => {
      const result = computeDistributableProfit({
        realizedGainsFromSales: 2000,
        dividendsReceived: 0,
        interestReceived: 0,
        feesAndTaxesPaid: 0,
        priorRealizedLossesCarriedForward: 9000,
        cumulativeProfitAlreadyDistributed: 0,
      });
      expect(result.cumulativeDistributableProfit.toString()).toBe('0');
    });

    it('a net realized loss this period (expenses/losses exceeding income) floors at zero', () => {
      const result = computeDistributableProfit({
        realizedGainsFromSales: -3000,
        dividendsReceived: 100,
        interestReceived: 0,
        feesAndTaxesPaid: 500,
        priorRealizedLossesCarriedForward: 0,
        cumulativeProfitAlreadyDistributed: 0,
      });
      expect(result.netRealizedProfit.toString()).toBe('-3400');
      expect(result.cumulativeDistributableProfit.toString()).toBe('0');
    });

    it('subtracts profit already paid out in past distributions so it cannot be distributed twice', () => {
      const result = computeDistributableProfit({
        realizedGainsFromSales: 20000,
        dividendsReceived: 0,
        interestReceived: 0,
        feesAndTaxesPaid: 0,
        priorRealizedLossesCarriedForward: 0,
        cumulativeProfitAlreadyDistributed: 15000,
      });
      expect(result.cumulativeDistributableProfit.toString()).toBe('5000');
    });
  });

  describe('planDistribution', () => {
    const members = [
      { membershipId: 'a', units: 100 },
      { membershipId: 'b', units: 100 },
    ];

    it('requests distributable profit times the policy percentage when cash is sufficient', () => {
      const plan = planDistribution({
        distributableProfit: 84000,
        distributionPercentage: 0.25,
        availableCash: 100000,
        members,
      });
      expect(plan.requestedAmount.toString()).toBe('21000');
      expect(plan.totalDistribution.toString()).toBe('21000');
      expect(plan.cappedByCash).toBe(false);
      expect(plan.perMember.find((m) => m.membershipId === 'a')!.distributionAmount.toString()).toBe('10500');
    });

    it('caps the distribution at available cash when policy would exceed it', () => {
      const plan = planDistribution({
        distributableProfit: 84000,
        distributionPercentage: 0.25, // requests 21,000
        availableCash: 8000, // club doesn't actually hold that much cash
        members,
      });
      expect(plan.requestedAmount.toString()).toBe('21000');
      expect(plan.totalDistribution.toString()).toBe('8000');
      expect(plan.cappedByCash).toBe(true);
    });

    it('never distributes more than available cash even with a 100% policy', () => {
      const plan = planDistribution({
        distributableProfit: 50000,
        distributionPercentage: 1,
        availableCash: 12345.67,
        members,
      });
      expect(plan.totalDistribution.toString()).toBe('12345.67');
      expect(plan.cappedByCash).toBe(true);
    });

    it('rejects a negative distributable profit or an out-of-range percentage', () => {
      expect(() => planDistribution({ distributableProfit: -1, distributionPercentage: 0.25, availableCash: 1000, members })).toThrow(
        DistributableProfitError
      );
      expect(() => planDistribution({ distributableProfit: 1000, distributionPercentage: 1.5, availableCash: 1000, members })).toThrow(
        DistributableProfitError
      );
    });
  });

  describe('applyDistributionToValuation — distributions must not create or destroy ownership', () => {
    it('reduces portfolio value and NAV by exactly the distribution amount, with units untouched', () => {
      const totalUnits = 200; // Member A: 100, Member B: 100 (spec worked example)
      const portfolioValueBefore = 22000; // NAV 110
      const navBefore = computeNav(portfolioValueBefore, totalUnits);
      expect(navBefore.toString()).toBe('110');

      const { portfolioValueAfter, navAfter } = applyDistributionToValuation(portfolioValueBefore, totalUnits, 4000);
      expect(portfolioValueAfter.toString()).toBe('18000');
      expect(navAfter.toString()).toBe('90');

      // Ownership percentages are computed from the same, unchanged unit
      // balances before and after — a distribution never mints or burns units.
      const members = [
        { membershipId: 'a', units: 100 },
        { membershipId: 'b', units: 100 },
      ];
      const before = computeOwnershipTable(members, navBefore);
      const after = computeOwnershipTable(members, navAfter);
      expect(before.map((m) => m.sharePercentage.toString())).toEqual(after.map((m) => m.sharePercentage.toString()));
      expect(before.map((m) => m.units.toString())).toEqual(after.map((m) => m.units.toString()));

      // Each member's *value* drops proportionally with NAV, since units are unchanged.
      expect(after[0].value.toString()).toBe('9000'); // 100 units * 90
    });

    it('rejects a distribution larger than the portfolio itself', () => {
      expect(() => applyDistributionToValuation(1000, 100, 5000)).toThrow(DistributableProfitError);
    });

    it('a zero distribution leaves NAV unchanged', () => {
      const { navAfter } = applyDistributionToValuation(11000, 100, 0);
      expect(navAfter.toString()).toBe('110');
    });
  });

  describe('end-to-end: spec worked example bounded by real cash', () => {
    it('84,000 distributable profit at 25% policy, with ample cash, matches the spec example exactly', () => {
      const profitBreakdown = computeDistributableProfit({
        realizedGainsFromSales: 84000,
        dividendsReceived: 0,
        interestReceived: 0,
        feesAndTaxesPaid: 0,
        priorRealizedLossesCarriedForward: 0,
        cumulativeProfitAlreadyDistributed: 0,
      });
      const plan = planDistribution({
        distributableProfit: profitBreakdown.cumulativeDistributableProfit,
        distributionPercentage: 0.25,
        availableCash: 200000,
        members: [
          { membershipId: 'suleyman', units: 168 },
          { membershipId: 'rest', units: 832 },
        ],
      });
      expect(plan.totalDistribution.toString()).toBe('21000');
      expect(plan.perMember.find((m) => m.membershipId === 'suleyman')!.distributionAmount.toString()).toBe('3528');
      expect(plan.cappedByCash).toBe(false);
    });
  });
});

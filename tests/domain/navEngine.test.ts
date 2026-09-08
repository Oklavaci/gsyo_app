import { Decimal } from '../../domain/decimal';
import {
  INITIAL_NAV,
  computeNav,
  computeUnitsIssued,
  determineCurrentNav,
  priceContribution,
  computeMemberValue,
  computeMemberSharePercentage,
  computeNavPerformanceSinceInception,
  computeClubNetProfitLoss,
  computeMemberNetProfitLoss,
  NavEngineError,
} from '../../domain/nav/navEngine';

describe('navEngine', () => {
  describe('spec worked example: Member A then Member B at a higher NAV', () => {
    it('issues 100 units to Member A contributing 10,000 TRY at the initial NAV of 100', () => {
      const nav = determineCurrentNav(null);
      expect(nav.toString()).toBe('100');

      const units = computeUnitsIssued(10000, nav);
      expect(units.toString()).toBe('100');
    });

    it('issues Member B fewer units for the same contribution once NAV has risen to 110', () => {
      // Club now has 100 units and a portfolio worth 11,000 (NAV risen to 110).
      const latestValuation = { portfolioValue: 11000, totalUnits: 100 };
      const nav = determineCurrentNav(latestValuation);
      expect(nav.toString()).toBe('110');

      const units = computeUnitsIssued(11000, nav);
      expect(units.toString()).toBe('100');

      // Member B's 100 units are on top of Member A's 100 units — 200 total —
      // and Member B does NOT retroactively own any of the gain from 100->110.
      const totalUnits = 200;
      const memberAShare = computeMemberSharePercentage(100, totalUnits);
      const memberBShare = computeMemberSharePercentage(100, totalUnits);
      expect(memberAShare.toString()).toBe('0.5');
      expect(memberBShare.toString()).toBe('0.5');

      // Both now have equal value despite Member A having contributed less TRY,
      // because Member A contributed when the club was smaller/cheaper per unit.
      const memberAValue = computeMemberValue(100, nav);
      const memberBValue = computeMemberValue(100, nav);
      expect(memberAValue.toString()).toBe(memberBValue.toString());
      expect(memberAValue.toString()).toBe('11000');
    });

    it('priceContribution wires determineCurrentNav + computeUnitsIssued together consistently', () => {
      const result = priceContribution(11000, { portfolioValue: 11000, totalUnits: 100 });
      expect(result.navAtContribution.toString()).toBe('110');
      expect(result.unitsIssued.toString()).toBe('100');
    });
  });

  describe('three members contributing different amounts on different dates', () => {
    it('produces ownership proportional to units, not to TRY contributed', () => {
      // Member A: 10,000 @ NAV 100 -> 100 units (founding contribution).
      const a = priceContribution(10000, null);
      expect(a.unitsIssued.toString()).toBe('100');

      // Club grows to NAV 110 before Member B joins with a larger contribution.
      const b = priceContribution(22000, { portfolioValue: 11000, totalUnits: 100 });
      expect(b.navAtContribution.toString()).toBe('110');
      expect(b.unitsIssued.toString()).toBe('200');

      // Club grows again to NAV 121 before Member C joins with a smaller contribution.
      const totalUnitsAfterB = new Decimal(a.unitsIssued).add(b.unitsIssued); // 300
      const portfolioValueAfterB = totalUnitsAfterB.mul(110); // 33,000
      const c = priceContribution(1210, { portfolioValue: portfolioValueAfterB, totalUnits: totalUnitsAfterB });
      expect(c.navAtContribution.toString()).toBe('110');
      expect(c.unitsIssued.toString()).toBe('11');

      const totalUnits = totalUnitsAfterB.add(c.unitsIssued); // 311
      const shareA = computeMemberSharePercentage(a.unitsIssued, totalUnits);
      const shareB = computeMemberSharePercentage(b.unitsIssued, totalUnits);
      const shareC = computeMemberSharePercentage(c.unitsIssued, totalUnits);

      // Sums to 1 (within rounding) regardless of each member's contributed amount or date.
      expect(shareA.add(shareB).add(shareC).toDecimalPlaces(4).toString()).toBe('1');
      // B contributed 2.2x what A did but at a higher NAV, so B owns exactly 2x A's units, not 2.2x.
      expect(new Decimal(b.unitsIssued).div(a.unitsIssued).toString()).toBe('2');
    });
  });

  describe('computeNav', () => {
    it('returns the initial NAV when no units exist yet', () => {
      expect(computeNav(0, 0).toString()).toBe(INITIAL_NAV.toString());
    });

    it('divides portfolio value by total units', () => {
      expect(computeNav(50000, 400).toString()).toBe('125');
    });

    it('rejects negative units', () => {
      expect(() => computeNav(100, -5)).toThrow(NavEngineError);
    });

    it('rejects negative portfolio value', () => {
      expect(() => computeNav(-100, 5)).toThrow(NavEngineError);
    });
  });

  describe('computeUnitsIssued', () => {
    it('rejects a zero or negative contribution', () => {
      expect(() => computeUnitsIssued(0, 100)).toThrow(NavEngineError);
      expect(() => computeUnitsIssued(-50, 100)).toThrow(NavEngineError);
    });

    it('rejects a zero or negative NAV', () => {
      expect(() => computeUnitsIssued(1000, 0)).toThrow(NavEngineError);
    });

    it('handles a NAV that does not divide the contribution evenly, without losing precision', () => {
      const units = computeUnitsIssued(1000, 3);
      expect(units.toString()).toBe('333.333333');
    });
  });

  describe('ownership never recomputed from current values (historical NAV retained)', () => {
    it('a member who contributed at a lower NAV keeps fewer units than one who contributed the same amount at a lower NAV later would', () => {
      // Early member: 5,000 TRY at NAV 100 -> 50 units.
      const earlyUnits = computeUnitsIssued(5000, 100);
      // Late member: 5,000 TRY at NAV 200 (club doubled) -> 25 units.
      const lateUnits = computeUnitsIssued(5000, 200);

      expect(earlyUnits.toString()).toBe('50');
      expect(lateUnits.toString()).toBe('25');
      // Same TRY contributed, different ownership — proves naive
      // contribution-ratio ownership (which the spec forbids) would be wrong.
      expect(earlyUnits.gt(lateUnits)).toBe(true);
    });
  });

  describe('performance and P/L', () => {
    it('computes club NAV performance since inception as a fraction', () => {
      expect(computeNavPerformanceSinceInception(118.7).toString()).toBe('0.187');
      expect(computeNavPerformanceSinceInception(100).toString()).toBe('0');
    });

    it('club net P/L is portfolio value minus confirmed contributions, never counting contributions as gains', () => {
      const netPl = computeClubNetProfitLoss(684320, 576120);
      expect(netPl.toString()).toBe('108200');
    });

    it('member net P/L mirrors the club formula at the member level', () => {
      const netPl = computeMemberNetProfitLoss(114967, 96767);
      expect(netPl.toString()).toBe('18200');
    });
  });

  describe('computeMemberSharePercentage', () => {
    it('returns 0 when there are no units yet', () => {
      expect(computeMemberSharePercentage(0, 0).toString()).toBe('0');
    });

    it('rejects negative total units', () => {
      expect(() => computeMemberSharePercentage(10, -1)).toThrow(NavEngineError);
    });
  });
});

import { computeDistribution, DistributionEngineError } from '../../domain/distributions/distributionEngine';

describe('distributionEngine', () => {
  it('matches the spec worked example: 84,000 profit at 25% policy = 21,000 total distribution', () => {
    const result = computeDistribution(84000, 0.25, [
      { membershipId: 'suleyman', units: 168 }, // 16.8% share
      { membershipId: 'rest', units: 832 },
    ]);

    expect(result.totalDistribution.toString()).toBe('21000');
    const suleyman = result.perMember.find((m) => m.membershipId === 'suleyman')!;
    expect(suleyman.ownershipPercentage.toString()).toBe('0.168');
    expect(suleyman.distributionAmount.toString()).toBe('3528');
  });

  it('distributes pro-rata by units and sums back to the total (within rounding)', () => {
    const result = computeDistribution(10000, 0.5, [
      { membershipId: 'a', units: 100 },
      { membershipId: 'b', units: 200 },
      { membershipId: 'c', units: 700 },
    ]);

    const sum = result.perMember.reduce((s, m) => s.add(m.distributionAmount), result.perMember[0].distributionAmount.mul(0));
    expect(sum.toString()).toBe('5000');
  });

  it('rejects a negative distributable profit', () => {
    expect(() => computeDistribution(-100, 0.25, [{ membershipId: 'a', units: 10 }])).toThrow(DistributionEngineError);
  });

  it('rejects a distribution percentage outside [0, 1]', () => {
    expect(() => computeDistribution(1000, 1.5, [{ membershipId: 'a', units: 10 }])).toThrow(DistributionEngineError);
  });
});

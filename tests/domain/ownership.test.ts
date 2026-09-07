import { computeOwnershipTable, computeClubValueFromUnits } from '../../domain/portfolio/ownership';

describe('ownership', () => {
  it('computes proportional share and value for each member from unit balances', () => {
    const table = computeOwnershipTable(
      [
        { membershipId: 'a', units: 100 },
        { membershipId: 'b', units: 300 },
        { membershipId: 'c', units: 600 },
      ],
      110
    );

    const a = table.find((m) => m.membershipId === 'a')!;
    const b = table.find((m) => m.membershipId === 'b')!;
    const c = table.find((m) => m.membershipId === 'c')!;

    expect(a.sharePercentage.toString()).toBe('0.1');
    expect(b.sharePercentage.toString()).toBe('0.3');
    expect(c.sharePercentage.toString()).toBe('0.6');

    expect(a.value.toString()).toBe('11000');
    expect(b.value.toString()).toBe('33000');
    expect(c.value.toString()).toBe('66000');
  });

  it('handles an empty club without dividing by zero', () => {
    const table = computeOwnershipTable([], 100);
    expect(table).toEqual([]);
  });

  it('derives club value from total units and current NAV', () => {
    expect(computeClubValueFromUnits(1000, 684.32).toString()).toBe('684320');
  });
});

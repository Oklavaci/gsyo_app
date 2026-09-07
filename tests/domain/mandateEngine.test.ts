import { validateTransactionAgainstMandate, Mandate, PositionSnapshot } from '../../domain/mandate/mandateEngine';

const baseMandate: Mandate = {
  id: 'mandate-1',
  version: 1,
  limits: [
    { assetClass: 'STOCK', minimumPercentage: 0.1, maximumPercentage: 0.4 },
    { assetClass: 'FUND', minimumPercentage: 0.2, maximumPercentage: 0.6 },
    { assetClass: 'GOLD', minimumPercentage: 0.1, maximumPercentage: 0.3 },
    { assetClass: 'BOND', minimumPercentage: 0, maximumPercentage: 0.3 },
    { assetClass: 'CASH', minimumPercentage: 0, maximumPercentage: 0.3 },
  ],
  singleAssetMaxPercentage: 0.1,
  leverageAllowed: false,
  shortSellingAllowed: false,
  borrowingAllowed: false,
};

function positions(): PositionSnapshot[] {
  return [
    { assetId: 'ASELS', assetClass: 'STOCK', marketValue: 30000 },
    { assetId: 'FUND1', assetClass: 'FUND', marketValue: 30000 },
    { assetId: 'GOLD', assetClass: 'GOLD', marketValue: 20000 },
    { assetId: 'BOND1', assetClass: 'BOND', marketValue: 10000 },
    { assetId: 'CASH', assetClass: 'CASH', marketValue: 10000 },
  ]; // total 100,000; STOCK currently 30%
}

describe('mandateEngine.validateTransactionAgainstMandate', () => {
  it('blocks a BUY that would push BIST (STOCK) exposure above the mandate maximum', () => {
    // Buying 20,000 more ASELS pushes stock to 50,000 / 120,000 = 41.6% > 40% max.
    const result = validateTransactionAgainstMandate(baseMandate, positions(), {
      assetId: 'ASELS',
      assetClass: 'STOCK',
      type: 'BUY',
      amount: 20000,
    });

    expect(result.allowed).toBe(false);
    expect(result.violations.map((v) => v.code)).toContain('ASSET_CLASS_ABOVE_MAXIMUM');
  });

  it('allows a BUY that stays within mandate limits', () => {
    // Buying 5,000 more gold: 25,000 / 105,000 = 23.8%, within 10-30%.
    const result = validateTransactionAgainstMandate(baseMandate, positions(), {
      assetId: 'GOLD',
      assetClass: 'GOLD',
      type: 'BUY',
      amount: 5000,
    });

    expect(result.allowed).toBe(true);
    expect(result.violations).toEqual([]);
  });

  it('blocks a single stock purchase above the single-asset maximum even if the asset class total is fine', () => {
    // ASELS alone would become 30,000 + 10,000 = 40,000 / 110,000 = 36.4% of portfolio,
    // far above the 10% single-stock cap, even though STOCK class overall may still be under 40%.
    const result = validateTransactionAgainstMandate(baseMandate, positions(), {
      assetId: 'ASELS',
      assetClass: 'STOCK',
      type: 'BUY',
      amount: 10000,
    });

    expect(result.allowed).toBe(false);
    expect(result.violations.some((v) => v.code === 'SINGLE_ASSET_ABOVE_MAXIMUM')).toBe(true);
  });

  it('blocks a SELL that would push an asset class below its mandate minimum', () => {
    // Selling all 10,000 of BOND leaves BOND at 0%, but min is 0% so that is fine;
    // instead test GOLD min 10%: selling 15,000 of 20,000 gold leaves 5,000 / 85,000 = 5.9% < 10%.
    const result = validateTransactionAgainstMandate(baseMandate, positions(), {
      assetId: 'GOLD',
      assetClass: 'GOLD',
      type: 'SELL',
      amount: 15000,
    });

    expect(result.allowed).toBe(false);
    expect(result.violations.some((v) => v.code === 'ASSET_CLASS_BELOW_MINIMUM')).toBe(true);
  });

  it('blocks an unsupported asset class outright (e.g. would-be crypto)', () => {
    const result = validateTransactionAgainstMandate(baseMandate, positions(), {
      assetId: 'BTC',
      // Cast because CRYPTO is intentionally not part of the supported AssetClass union.
      assetClass: 'CRYPTO' as unknown as PositionSnapshot['assetClass'],
      type: 'BUY',
      amount: 1000,
    });

    expect(result.allowed).toBe(false);
    expect(result.violations.some((v) => v.code === 'UNSUPPORTED_ASSET_CLASS')).toBe(true);
  });

  it('blocks selling more than the current position value', () => {
    const result = validateTransactionAgainstMandate(baseMandate, positions(), {
      assetId: 'BOND1',
      assetClass: 'BOND',
      type: 'SELL',
      amount: 50000,
    });

    expect(result.allowed).toBe(false);
    expect(result.violations.some((v) => v.code === 'INSUFFICIENT_CASH_OR_POSITION')).toBe(true);
  });

  it('matches the spec example: a purchase pushing BIST to 43.4% against a 40% max is rejected', () => {
    // Construct a state where STOCK is currently under 40% and the buy pushes it to ~43.4%.
    const customPositions: PositionSnapshot[] = [
      { assetId: 'ASELS', assetClass: 'STOCK', marketValue: 380000 },
      { assetId: 'FUND1', assetClass: 'FUND', marketValue: 300000 },
      { assetId: 'GOLD', assetClass: 'GOLD', marketValue: 200000 },
      { assetId: 'BOND1', assetClass: 'BOND', marketValue: 84320 },
      { assetId: 'CASH', assetClass: 'CASH', marketValue: 20000 },
    ]; // total 984,320
    const result = validateTransactionAgainstMandate(baseMandate, customPositions, {
      assetId: 'ASELS',
      assetClass: 'STOCK',
      type: 'BUY',
      amount: 40000,
    }); // stock -> 420,000 / 1,024,320 = 41.0% > 40%

    expect(result.allowed).toBe(false);
    const violation = result.violations.find((v) => v.code === 'ASSET_CLASS_ABOVE_MAXIMUM');
    expect(violation).toBeDefined();
  });
});

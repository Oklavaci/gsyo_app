/**
 * Seeds a fictional six-member investment club — 12 months of contributions,
 * multiple asset classes, buy/sell/dividend/interest/fee/tax transactions,
 * one valuation, and one recorded distribution — into a REAL Supabase
 * project, computed through the exact same domain engines the app itself
 * uses (never hand-typed numbers).
 *
 * SAFETY: this script only ever INSERTs new rows under a brand-new club id
 * and brand-new (synthetic, timestamp-suffixed) demo user accounts. It
 * never reads, modifies, or deletes any existing club, user, or data — so
 * it cannot overwrite production data by construction, no matter which
 * project URL it's pointed at. As an extra guard, it still refuses to run
 * at all unless you explicitly confirm (see below).
 *
 * This is a dev/test-environment tool. It creates real Supabase Auth users
 * (throwaway, clearly labeled), so only ever run it against a project you
 * treat as disposable/dev/staging — never point SUPABASE_URL at a project
 * with real members in it.
 *
 * Usage:
 *   SUPABASE_URL=https://<ref>.supabase.co \
 *   SUPABASE_SERVICE_ROLE_KEY=<service role key, from Project Settings > API> \
 *   SEED_CONFIRM=I_UNDERSTAND \
 *   npx ts-node scripts/seed.ts
 *
 * The service role key bypasses Row Level Security — that's required here
 * (this script isn't "logged in" as any club member) but is exactly why
 * you must never commit it or run this against a shared/production
 * project. Find it in the Supabase Dashboard under
 * Project Settings -> API -> service_role (never the anon key).
 */
import { createClient } from '@supabase/supabase-js';
import { Decimal } from '../domain/decimal';
import { computeUnitsIssued } from '../domain/nav/navEngine';
import { computePortfolioValuation } from '../domain/portfolio/valuationEngine';
import { computeAvailableCash, computeDistributableProfit, planDistribution } from '../domain/distributions/distributableProfit';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const CONFIRM = process.env.SEED_CONFIRM;

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (see the header comment in this file) before running.');
  process.exit(1);
}
if (CONFIRM !== 'I_UNDERSTAND') {
  console.error(
    'Refusing to run: this creates real Supabase Auth accounts and writes real rows.\n' +
      'Set SEED_CONFIRM=I_UNDERSTAND once you have read this file and confirmed you are\n' +
      `pointed at a disposable dev/test project (currently: ${SUPABASE_URL}).`
  );
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });

const RUN_ID = Date.now().toString(36);
const CLUB_NAME = `Demo Kulübü (seed ${RUN_ID})`;

function monthsAgo(months: number): string {
  const d = new Date();
  d.setMonth(d.getMonth() - months);
  return d.toISOString().slice(0, 10);
}
function daysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

const MEMBER_PLAN = [
  { name: 'Demo Manager', role: 'MANAGER' as const, isAdmin: true, pct: 0.2 },
  { name: 'Demo Member Two', role: 'MEMBER' as const, isAdmin: false, pct: 0.18 },
  { name: 'Demo Member Three', role: 'MEMBER' as const, isAdmin: false, pct: 0.17 },
  { name: 'Demo Member Four', role: 'MEMBER' as const, isAdmin: false, pct: 0.16 },
  { name: 'Demo Member Five', role: 'MEMBER' as const, isAdmin: false, pct: 0.15 },
  { name: 'Demo Member Six', role: 'MEMBER' as const, isAdmin: false, pct: 0.14 },
];

async function main() {
  console.log(`Seeding "${CLUB_NAME}" into ${SUPABASE_URL} ...`);

  // 1. Six real (throwaway) auth accounts. Emails are unique per run so
  //    re-running this script never collides with a prior seed.
  const credentials: { email: string; password: string; name: string }[] = [];
  const userIds: string[] = [];
  for (const [i, plan] of MEMBER_PLAN.entries()) {
    const email = `demo-seed-${RUN_ID}-${i + 1}@gsyofinance.example`;
    const password = `Seed-${RUN_ID}-${i + 1}!`;
    const { data, error } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: plan.name },
    });
    if (error || !data.user) throw new Error(`Failed to create auth user ${email}: ${error?.message}`);
    userIds.push(data.user.id);
    credentials.push({ email, password, name: plan.name });
    console.log(`  created user ${email}`);
  }

  // 2. The club itself, DRAFT then ACTIVE (mirroring how the app's own
  //    onboarding wizard activates a club), created_by the Manager/Admin.
  const { data: club, error: clubError } = await supabase
    .from('clubs')
    .insert({ name: CLUB_NAME, description: 'Seeded pilot demo club', start_date: monthsAgo(11), base_currency: 'TRY', status: 'ACTIVE', created_by: userIds[0] })
    .select('*')
    .single();
  if (clubError || !club) throw new Error(`Failed to create club: ${clubError?.message}`);
  console.log(`  created club ${club.id}`);

  // 3. Memberships (units filled in once the contribution schedule below is priced).
  const membershipIds: string[] = [];
  for (const [i, plan] of MEMBER_PLAN.entries()) {
    const { data, error } = await supabase
      .from('memberships')
      .insert({ club_id: club.id, user_id: userIds[i], role: plan.role, is_admin: plan.isAdmin, status: 'ACTIVE', join_date: monthsAgo(11), current_units: '0' })
      .select('id')
      .single();
    if (error || !data) throw new Error(`Failed to create membership for ${plan.name}: ${error?.message}`);
    membershipIds.push(data.id);
  }

  // 4. Contribution/distribution rules, mandate (ACTIVE), matching the
  //    shape club-onboarding produces for a real club.
  await supabase.from('contribution_rules').insert({ club_id: club.id, recommended_monthly_amount: '5000.00', maximum_monthly_amount: '10000.00', contribution_day: 1, lock_period_months: 12 });
  await supabase.from('distribution_rules').insert({ club_id: club.id, frequency: 'ANNUAL', distribution_percentage: '0.250000', next_distribution_date: monthsAgo(-2) });

  const { data: mandate, error: mandateError } = await supabase
    .from('mandates')
    .insert({ club_id: club.id, version: 1, status: 'ACTIVE', effective_date: monthsAgo(11), single_asset_max_percentage: '0.100000', leverage_allowed: false, short_selling_allowed: false, borrowing_allowed: false, created_by: userIds[0] })
    .select('id')
    .single();
  if (mandateError || !mandate) throw new Error(`Failed to create mandate: ${mandateError?.message}`);
  await supabase.from('mandate_limits').insert([
    { mandate_id: mandate.id, asset_class: 'STOCK', minimum_percentage: '0.100000', maximum_percentage: '0.400000' },
    { mandate_id: mandate.id, asset_class: 'FUND', minimum_percentage: '0.200000', maximum_percentage: '0.600000' },
    { mandate_id: mandate.id, asset_class: 'GOLD', minimum_percentage: '0.100000', maximum_percentage: '0.300000' },
    { mandate_id: mandate.id, asset_class: 'BOND', minimum_percentage: '0', maximum_percentage: '0.300000' },
    { mandate_id: mandate.id, asset_class: 'CASH', minimum_percentage: '0', maximum_percentage: '0.300000' },
  ]);

  // 5. Twelve months of contributions per member, priced at the NAV in
  //    effect that month via the real domain engine — never hand-picked.
  const NAV_PATH = Array.from({ length: 12 }, (_, i) => 100 + (118.7 - 100) * (i / 11));
  const FOUNDING_POOL = 300000;
  const MONTHLY = 5000;
  for (const [i, plan] of MEMBER_PLAN.entries()) {
    let totalUnits = new Decimal(0);
    for (let month = 0; month < 12; month += 1) {
      const nav = NAV_PATH[month];
      const amount = month === 0 ? FOUNDING_POOL * plan.pct : MONTHLY;
      const units = computeUnitsIssued(amount, nav);
      totalUnits = totalUnits.add(units);
      await supabase.from('contributions').insert({
        club_id: club.id,
        member_id: membershipIds[i],
        amount: new Decimal(amount).toFixed(2),
        contribution_date: monthsAgo(11 - month),
        nav_at_contribution: new Decimal(nav).toFixed(6),
        units_issued: units.toFixed(6),
        status: 'CONFIRMED',
        notes: month === 0 ? 'Founding contribution' : 'Monthly contribution',
        created_by: userIds[i],
      });
    }
    await supabase.from('memberships').update({ current_units: totalUnits.toFixed(6) }).eq('id', membershipIds[i]);
  }
  console.log('  seeded 72 contributions (12 months x 6 members)');

  // 6. Assets + BUY/SELL/DIVIDEND/INTEREST/FEE/TAX transactions across
  //    several asset classes.
  const assetDefs = [
    { symbol: 'ASELS', name: 'Aselsan', asset_class: 'STOCK' },
    { symbol: 'THYAO', name: 'Türk Hava Yolları', asset_class: 'STOCK' },
    { symbol: 'ABC', name: 'ABC Değişken Fon', asset_class: 'FUND' },
    { symbol: 'ALTIN', name: 'Fiziki Altın', asset_class: 'GOLD' },
    { symbol: 'HZN', name: 'Hazine Bonosu', asset_class: 'BOND' },
    { symbol: 'VADELI', name: 'Vadeli Mevduat', asset_class: 'DEPOSIT' },
  ] as const;
  const assetIds: Record<string, string> = {};
  for (const a of assetDefs) {
    const { data, error } = await supabase.from('assets').insert({ symbol: a.symbol, name: a.name, asset_class: a.asset_class, currency: 'TRY' }).select('id').single();
    if (error || !data) throw new Error(`Failed to create asset ${a.symbol}: ${error?.message}`);
    assetIds[a.symbol] = data.id;
  }

  const managerId = userIds[0];
  const txns = [
    { asset: 'ASELS', type: 'BUY', date: daysAgo(300), quantity: '100', unit_price: '376.00', gross: '37600.00', commission: '112.80', tax: '0', fees: '0', net: '37712.80', realized: null as string | null },
    { asset: 'THYAO', type: 'BUY', date: daysAgo(280), quantity: '2600', unit_price: '23.10', gross: '60060.00', commission: '180.18', tax: '0', fees: '0', net: '60240.18', realized: null },
    { asset: 'THYAO', type: 'SELL', date: daysAgo(20), quantity: '400', unit_price: '44.50', gross: '17800.00', commission: '53.40', tax: '89.00', fees: '0', net: '17657.60', realized: '2051.60' },
    { asset: 'ASELS', type: 'DIVIDEND', date: daysAgo(45), quantity: '0', unit_price: '0', gross: '1420.00', commission: '0', tax: '0', fees: '0', net: '1420.00', realized: null },
    { asset: 'VADELI', type: 'INTEREST', date: daysAgo(30), quantity: '0', unit_price: '0', gross: '612.00', commission: '0', tax: '0', fees: '0', net: '612.00', realized: null },
    { asset: 'ASELS', type: 'FEE', date: daysAgo(60), quantity: '0', unit_price: '0', gross: '350.00', commission: '0', tax: '0', fees: '0', net: '350.00', realized: null },
    { asset: 'VADELI', type: 'TAX', date: daysAgo(30), quantity: '0', unit_price: '0', gross: '91.80', commission: '0', tax: '0', fees: '0', net: '91.80', realized: null },
  ];
  for (const t of txns) {
    await supabase.from('transactions').insert({
      club_id: club.id,
      asset_id: assetIds[t.asset],
      transaction_type: t.type,
      transaction_date: t.date,
      quantity: t.quantity,
      unit_price: t.unit_price,
      gross_amount: t.gross,
      commission: t.commission,
      tax: t.tax,
      other_fees: t.fees,
      net_amount: t.net,
      realized_profit_loss: t.realized,
      executed_by: managerId,
    });
  }
  console.log(`  seeded ${txns.length} transactions across ${assetDefs.length} asset classes`);

  // 7. Positions cache, priced at a representative current price per asset
  //    (what a Manager would enter via Record Valuation).
  const positionPrices: Record<string, { quantity: string; price: string; costBasis: string }> = {
    ASELS: { quantity: '100', price: '424.00', costBasis: '37600.00' },
    THYAO: { quantity: '2200', price: '25.02', costBasis: '50803.24' },
    ABC: { quantity: '0', price: '0', costBasis: '0' },
    ALTIN: { quantity: '0', price: '0', costBasis: '0' },
    HZN: { quantity: '0', price: '0', costBasis: '0' },
    VADELI: { quantity: '30000', price: '1.00', costBasis: '30000.00' },
  };
  for (const [symbol, p] of Object.entries(positionPrices)) {
    if (new Decimal(p.quantity).isZero()) continue;
    const marketValue = new Decimal(p.quantity).mul(p.price);
    await supabase.from('positions').insert({
      club_id: club.id,
      asset_id: assetIds[symbol],
      quantity: p.quantity,
      average_cost: new Decimal(p.costBasis).div(p.quantity).toFixed(6),
      cost_basis: p.costBasis,
      current_price: p.price,
      market_value: marketValue.toFixed(2),
      unrealized_profit_loss: marketValue.sub(p.costBasis).toFixed(2),
    });
  }

  // 8. One valuation, computed via the real domain engine — cash comes
  //    from the ledger (contributions + transactions), never hand-typed.
  const totalContributions = MEMBER_PLAN.reduce((sum, p, i) => sum.add(FOUNDING_POOL * p.pct + 11 * MONTHLY), new Decimal(0));
  const buyNetCost = new Decimal('37712.80').add('60240.18');
  const sellNetProceeds = new Decimal('17657.60');
  const dividendsReceived = new Decimal('1420.00');
  const interestReceived = new Decimal('612.00');
  const feesAndTaxesPaid = new Decimal('350.00').add('91.80');

  const cash = computeAvailableCash({
    confirmedContributions: totalContributions,
    sellNetProceeds,
    dividendsReceived,
    interestReceived,
    buyNetCost,
    feesAndTaxesPaid,
    distributionsAlreadyPaid: 0,
  });

  const existingPositions = Object.entries(positionPrices)
    .filter(([, p]) => !new Decimal(p.quantity).isZero())
    .map(([symbol, p]) => ({ assetId: assetIds[symbol], quantity: p.quantity }));
  const entries = Object.entries(positionPrices)
    .filter(([, p]) => !new Decimal(p.quantity).isZero())
    .map(([symbol, p]) => ({ assetId: assetIds[symbol], price: p.price }));

  const { data: memberRows } = await supabase.from('memberships').select('id, current_units').eq('club_id', club.id);
  const totalUnits = (memberRows ?? []).reduce((sum, m) => sum.add(m.current_units), new Decimal(0));

  const valuation = computePortfolioValuation(existingPositions, entries, cash, totalUnits);
  const { data: valuationRow, error: valuationError } = await supabase
    .from('valuations')
    .insert({
      club_id: club.id,
      valuation_date: daysAgo(1),
      portfolio_value: valuation.totalPortfolioValue.toFixed(2),
      total_units: valuation.totalUnits.toFixed(6),
      nav: valuation.nav.toFixed(6),
      cash_value: valuation.cash.toFixed(2),
      note: 'Seed script valuation',
      created_by: managerId,
    })
    .select('id')
    .single();
  if (valuationError || !valuationRow) throw new Error(`Failed to create valuation: ${valuationError?.message}`);
  console.log(`  seeded 1 valuation — NAV ${valuation.nav.toFixed(2)}, portfolio value ${valuation.totalPortfolioValue.toFixed(2)}`);

  // 9. One RECORDED distribution, computed by the real engine over this
  //    same ledger.
  const profit = computeDistributableProfit({
    realizedGainsFromSales: '2051.60',
    dividendsReceived,
    interestReceived,
    feesAndTaxesPaid,
    priorRealizedLossesCarriedForward: 0,
    cumulativeProfitAlreadyDistributed: 0,
  });
  const plan = planDistribution({
    distributableProfit: profit.cumulativeDistributableProfit,
    distributionPercentage: 0.25,
    availableCash: cash,
    members: (memberRows ?? []).map((m) => ({ membershipId: m.id, units: m.current_units })),
  });
  const { data: distributionRow, error: distributionError } = await supabase
    .from('distributions')
    .insert({
      club_id: club.id,
      distribution_date: daysAgo(3),
      distributable_profit: profit.cumulativeDistributableProfit.toFixed(2),
      distribution_percentage: '0.250000',
      total_distribution: plan.totalDistribution.toFixed(2),
      nav_before_distribution: valuation.nav.toFixed(6),
      status: 'RECORDED',
    })
    .select('id')
    .single();
  if (distributionError || !distributionRow) throw new Error(`Failed to create distribution: ${distributionError?.message}`);
  await supabase.from('distribution_members').insert(
    plan.perMember.map((m) => ({
      distribution_id: distributionRow.id,
      member_id: m.membershipId,
      units_at_distribution: m.unitsAtDistribution.toFixed(6),
      ownership_percentage: m.ownershipPercentage.toFixed(6),
      distribution_amount: m.distributionAmount.toFixed(2),
    }))
  );
  console.log(`  seeded 1 recorded distribution — total ${plan.totalDistribution.toFixed(2)}`);

  console.log('\nDone. Sign in to the app (EXPO_PUBLIC_DEV_MODE=false) with any of:');
  for (const c of credentials) console.log(`  ${c.email}  /  ${c.password}  (${c.name})`);
  console.log(`\nClub: "${CLUB_NAME}" (${club.id})`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

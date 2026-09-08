/**
 * Seeds a fictional six-member investment club — 12 months of contributions,
 * multiple asset classes, buy/sell/dividend/interest/fee/tax transactions,
 * one valuation, and one recorded distribution — into a REAL Supabase
 * project, computed through the exact same domain engines the app itself
 * uses (never hand-typed numbers).
 *
 * SAFETY: this script only ever INSERTs new rows under a brand-new club id
 * and brand-new (synthetic, timestamp-suffixed) demo user accounts. It
 * never reads, modifies, or deletes any existing club, user, or contribution/
 * transaction/valuation/distribution data — so it cannot overwrite
 * production data by construction, no matter which project URL it's
 * pointed at. (`assets` is the one exception: it's global reference data
 * shared by the whole project, not per-club, so this script looks up an
 * existing asset by symbol/class and reuses it rather than risk a
 * duplicate-symbol error — see findOrCreateAsset below. It only ever reads
 * or inserts there, never updates/deletes.) As an extra guard, it still
 * refuses to run at all unless you explicitly confirm (see below).
 *
 * This is a dev/test-environment tool. It creates real Supabase Auth users
 * (throwaway, clearly labeled), so only ever run it against a project you
 * treat as disposable/dev/staging — never point SUPABASE_URL at a project
 * with real members in it.
 *
 * Usage — run this yourself, in your own terminal. Never paste your
 * service role key into a chat with anyone, including an AI assistant.
 *
 * Option A: a `.env.seed` file (recommended — copy `.env.seed.example` to
 * `.env.seed`, fill in your values, then just run):
 *
 *   npm run db:seed
 *
 * Option B: environment variables set directly in your shell for one run
 * (PowerShell):
 *
 *   $env:SUPABASE_URL = "https://<ref>.supabase.co"
 *   $env:SUPABASE_SERVICE_ROLE_KEY = "<service role key, from Project Settings > API>"
 *   $env:SEED_CONFIRM = "I_UNDERSTAND"
 *   npm run db:seed
 *
 * `.env.seed` is gitignored — it will never be committed. Real environment
 * variables (Option B) always take precedence over it if both are set.
 *
 * The service role key bypasses Row Level Security — that's required here
 * (this script isn't "logged in" as any club member) but is exactly why
 * you must never commit it or run this against a shared/production
 * project. Find it in the Supabase Dashboard under
 * Project Settings -> API -> service_role (never the anon key).
 *
 * If anything fails partway through, the error names exactly which insert
 * failed. Because every insert here is brand-new data under a fresh club
 * id (or, for `assets`, a global row this script only reads/creates), it's
 * always safe to just fix the issue and run the script again — it will
 * never collide with or corrupt a previous run.
 */
import * as fs from 'fs';
import * as path from 'path';
import { createClient } from '@supabase/supabase-js';
import { Decimal } from '../domain/decimal';
import { computeUnitsIssued } from '../domain/nav/navEngine';
import { computePortfolioValuation } from '../domain/portfolio/valuationEngine';
import { computeAvailableCash, computeDistributableProfit, planDistribution } from '../domain/distributions/distributableProfit';

/** Loads KEY=VALUE lines from .env.seed into process.env, without overriding anything already set in the real environment. */
function loadEnvSeedFile(): void {
  const envPath = path.join(__dirname, '..', '.env.seed');
  if (!fs.existsSync(envPath)) return;
  for (const rawLine of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}
loadEnvSeedFile();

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

/** Every write in this script goes through this — a failure stops the run immediately with a clear message, instead of continuing silently over broken data. */
async function mustInsert<T>(label: string, promise: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await promise;
  if (error) throw new Error(`${label}: ${error.message}`);
  if (data === null) throw new Error(`${label}: no data returned`);
  return data;
}

const MEMBER_PLAN = [
  { name: 'Demo Manager', role: 'MANAGER' as const, isAdmin: true, pct: 0.2 },
  { name: 'Demo Member Two', role: 'MEMBER' as const, isAdmin: false, pct: 0.18 },
  { name: 'Demo Member Three', role: 'MEMBER' as const, isAdmin: false, pct: 0.17 },
  { name: 'Demo Member Four', role: 'MEMBER' as const, isAdmin: false, pct: 0.16 },
  { name: 'Demo Member Five', role: 'MEMBER' as const, isAdmin: false, pct: 0.15 },
  { name: 'Demo Member Six', role: 'MEMBER' as const, isAdmin: false, pct: 0.14 },
];

interface SeedTxn {
  asset: string;
  type: 'BUY' | 'SELL' | 'DIVIDEND' | 'INTEREST' | 'FEE' | 'TAX';
  date: string;
  quantity: string;
  unit_price: string;
  gross: string;
  commission: string;
  tax: string;
  fees: string;
  net: string;
  realized: string | null;
}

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

  // 2. The club itself, created_by the Manager/Admin.
  const club = await mustInsert<{ id: string }>(
    'create club',
    supabase
      .from('clubs')
      .insert({ name: CLUB_NAME, description: 'Seeded pilot demo club', start_date: monthsAgo(11), base_currency: 'TRY', status: 'ACTIVE', created_by: userIds[0] })
      .select('id')
      .single()
  );
  console.log(`  created club ${club.id}`);

  // 3. Memberships (units filled in once the contribution schedule below is priced).
  const membershipIds: string[] = [];
  for (const [i, plan] of MEMBER_PLAN.entries()) {
    const membership = await mustInsert<{ id: string }>(
      `create membership for ${plan.name}`,
      supabase
        .from('memberships')
        .insert({ club_id: club.id, user_id: userIds[i], role: plan.role, is_admin: plan.isAdmin, status: 'ACTIVE', join_date: monthsAgo(11), current_units: '0' })
        .select('id')
        .single()
    );
    membershipIds.push(membership.id);
  }
  console.log(`  created ${membershipIds.length} memberships`);

  // 4. Contribution/distribution rules, mandate (ACTIVE), matching the
  //    shape club-onboarding produces for a real club.
  await mustInsert(
    'create contribution rules',
    supabase
      .from('contribution_rules')
      .insert({ club_id: club.id, recommended_monthly_amount: '5000.00', maximum_monthly_amount: '10000.00', contribution_day: 1, lock_period_months: 12 })
      .select('id')
      .single()
  );
  await mustInsert(
    'create distribution rules',
    supabase
      .from('distribution_rules')
      .insert({ club_id: club.id, frequency: 'ANNUAL', distribution_percentage: '0.250000', next_distribution_date: monthsAgo(-2) })
      .select('id')
      .single()
  );

  // A trigger blocks writing mandate_limits for an already-ACTIVE mandate
  // (limits must be set before activation, exactly like the app's own
  // createMandateVersion -> activateMandate two-step flow) — so this
  // creates the mandate as DRAFT, adds its limits, then activates it.
  const mandate = await mustInsert<{ id: string }>(
    'create mandate',
    supabase
      .from('mandates')
      .insert({ club_id: club.id, version: 1, status: 'DRAFT', single_asset_max_percentage: '0.100000', leverage_allowed: false, short_selling_allowed: false, borrowing_allowed: false, created_by: userIds[0] })
      .select('id')
      .single()
  );
  await mustInsert(
    'create mandate limits',
    supabase
      .from('mandate_limits')
      .insert([
        { mandate_id: mandate.id, asset_class: 'STOCK', minimum_percentage: '0.100000', maximum_percentage: '0.400000' },
        { mandate_id: mandate.id, asset_class: 'FUND', minimum_percentage: '0.200000', maximum_percentage: '0.600000' },
        { mandate_id: mandate.id, asset_class: 'GOLD', minimum_percentage: '0.100000', maximum_percentage: '0.300000' },
        { mandate_id: mandate.id, asset_class: 'BOND', minimum_percentage: '0', maximum_percentage: '0.300000' },
        { mandate_id: mandate.id, asset_class: 'CASH', minimum_percentage: '0', maximum_percentage: '0.300000' },
      ])
      .select('id')
  );
  await mustInsert(
    'activate mandate',
    supabase.from('mandates').update({ status: 'ACTIVE', effective_date: monthsAgo(11) }).eq('id', mandate.id).select('id').single()
  );
  console.log('  created mandate + limits, activated');

  // 5. Twelve months of contributions per member, priced at the NAV in
  //    effect that month via the real domain engine — never hand-picked.
  const NAV_PATH = Array.from({ length: 12 }, (_, i) => new Decimal(100).add(new Decimal(118.7).sub(100).mul(i).div(11)));
  const FOUNDING_POOL = new Decimal(300000);
  const MONTHLY = new Decimal(5000);
  let contributionCount = 0;
  for (const [i, plan] of MEMBER_PLAN.entries()) {
    let totalUnits = new Decimal(0);
    for (let month = 0; month < 12; month += 1) {
      const nav = NAV_PATH[month];
      const amount = month === 0 ? FOUNDING_POOL.mul(plan.pct) : MONTHLY;
      const units = computeUnitsIssued(amount, nav);
      totalUnits = totalUnits.add(units);
      await mustInsert(
        `create contribution (member ${i + 1}, month ${month + 1})`,
        supabase
          .from('contributions')
          .insert({
            club_id: club.id,
            member_id: membershipIds[i],
            amount: amount.toFixed(2),
            contribution_date: monthsAgo(11 - month),
            nav_at_contribution: nav.toFixed(6),
            units_issued: units.toFixed(6),
            status: 'CONFIRMED',
            notes: month === 0 ? 'Founding contribution' : 'Monthly contribution',
            created_by: userIds[i],
          })
          .select('id')
          .single()
      );
      contributionCount += 1;
    }
    await mustInsert(
      `update units for member ${i + 1}`,
      supabase.from('memberships').update({ current_units: totalUnits.toFixed(6) }).eq('id', membershipIds[i]).select('id').single()
    );
  }
  console.log(`  seeded ${contributionCount} contributions (12 months x ${MEMBER_PLAN.length} members)`);

  // 6. Assets: `assets` is global reference data shared across every club
  //    in the project (unique on symbol+asset_class), not club-scoped —
  //    so this looks up an existing row before inserting, exactly like the
  //    app's own findOrCreateAsset, rather than risk a duplicate-symbol
  //    error against assets created by earlier manual testing.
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
    const { data: existing, error: findError } = await supabase.from('assets').select('id').eq('symbol', a.symbol).eq('asset_class', a.asset_class).maybeSingle();
    if (findError) throw new Error(`look up asset ${a.symbol}: ${findError.message}`);
    if (existing) {
      assetIds[a.symbol] = existing.id;
      continue;
    }
    const created = await mustInsert<{ id: string }>(
      `create asset ${a.symbol}`,
      supabase.from('assets').insert({ symbol: a.symbol, name: a.name, asset_class: a.asset_class, currency: 'TRY' }).select('id').single()
    );
    assetIds[a.symbol] = created.id;
  }
  console.log(`  resolved ${assetDefs.length} assets (reused any that already existed in this project)`);

  // 7. BUY/SELL/DIVIDEND/INTEREST/FEE/TAX transactions across several
  //    asset classes. This is the single source of truth the ledger
  //    aggregates below (cash, distributable profit) are derived from —
  //    never duplicated as separately hand-typed totals.
  const managerId = userIds[0];
  const txns: SeedTxn[] = [
    { asset: 'ASELS', type: 'BUY', date: daysAgo(300), quantity: '100', unit_price: '376.00', gross: '37600.00', commission: '112.80', tax: '0', fees: '0', net: '37712.80', realized: null },
    { asset: 'THYAO', type: 'BUY', date: daysAgo(280), quantity: '2600', unit_price: '23.10', gross: '60060.00', commission: '180.18', tax: '0', fees: '0', net: '60240.18', realized: null },
    { asset: 'THYAO', type: 'SELL', date: daysAgo(20), quantity: '400', unit_price: '44.50', gross: '17800.00', commission: '53.40', tax: '89.00', fees: '0', net: '17657.60', realized: '2051.60' },
    { asset: 'ASELS', type: 'DIVIDEND', date: daysAgo(45), quantity: '0', unit_price: '0', gross: '1420.00', commission: '0', tax: '0', fees: '0', net: '1420.00', realized: null },
    { asset: 'VADELI', type: 'INTEREST', date: daysAgo(30), quantity: '0', unit_price: '0', gross: '612.00', commission: '0', tax: '0', fees: '0', net: '612.00', realized: null },
    { asset: 'ASELS', type: 'FEE', date: daysAgo(60), quantity: '0', unit_price: '0', gross: '350.00', commission: '0', tax: '0', fees: '0', net: '350.00', realized: null },
    { asset: 'VADELI', type: 'TAX', date: daysAgo(30), quantity: '0', unit_price: '0', gross: '91.80', commission: '0', tax: '0', fees: '0', net: '91.80', realized: null },
  ];
  for (const t of txns) {
    await mustInsert(
      `create ${t.type} transaction (${t.asset})`,
      supabase
        .from('transactions')
        .insert({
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
        })
        .select('id')
        .single()
    );
  }
  console.log(`  seeded ${txns.length} transactions across ${assetDefs.length} asset classes`);

  // Ledger aggregates, derived from the txns array above — the same
  // computation getDistributionLedgerSummary does in the real app, so
  // there is exactly one place these numbers come from.
  const sumTxns = (type: SeedTxn['type'], field: 'net' | 'realized') =>
    txns.filter((t) => t.type === type).reduce((sum, t) => sum.add(t[field] ?? 0), new Decimal(0));
  const buyNetCost = sumTxns('BUY', 'net');
  const sellNetProceeds = sumTxns('SELL', 'net');
  const dividendsReceived = sumTxns('DIVIDEND', 'net');
  const interestReceived = sumTxns('INTEREST', 'net');
  const feesAndTaxesPaid = sumTxns('FEE', 'net').add(sumTxns('TAX', 'net'));
  const realizedGainsFromSales = sumTxns('SELL', 'realized');
  const totalContributions = MEMBER_PLAN.reduce((sum, p) => sum.add(FOUNDING_POOL.mul(p.pct).add(MONTHLY.mul(11))), new Decimal(0));

  // 8. Positions cache, priced at a representative current price per asset
  //    (what a Manager would enter via Record Valuation). Cost basis
  //    matches the BUY(s) above exactly (THYAO: bought 2600 @ cost 60240.18,
  //    sold 400 leaving 2200 @ the same average cost).
  const thyaoAvgCost = new Decimal('60240.18').div(2600);
  const positionPrices: Record<string, { quantity: string; price: string; costBasis: string }> = {
    ASELS: { quantity: '100', price: '424.00', costBasis: '37712.80' },
    THYAO: { quantity: '2200', price: '25.02', costBasis: thyaoAvgCost.mul(2200).toFixed(2) },
    VADELI: { quantity: '30000', price: '1.00', costBasis: '30000.00' },
  };
  for (const [symbol, p] of Object.entries(positionPrices)) {
    const marketValue = new Decimal(p.quantity).mul(p.price);
    await mustInsert(
      `create position ${symbol}`,
      supabase
        .from('positions')
        .insert({
          club_id: club.id,
          asset_id: assetIds[symbol],
          quantity: p.quantity,
          average_cost: new Decimal(p.costBasis).div(p.quantity).toFixed(6),
          cost_basis: p.costBasis,
          current_price: p.price,
          market_value: marketValue.toFixed(2),
          unrealized_profit_loss: marketValue.sub(p.costBasis).toFixed(2),
        })
        .select('id')
        .single()
    );
  }
  console.log(`  seeded ${Object.keys(positionPrices).length} positions`);

  // 9. One valuation, computed via the real domain engine — cash comes
  //    from the ledger (contributions + transactions), never hand-typed.
  const cash = computeAvailableCash({
    confirmedContributions: totalContributions,
    sellNetProceeds,
    dividendsReceived,
    interestReceived,
    buyNetCost,
    feesAndTaxesPaid,
    distributionsAlreadyPaid: 0,
  });

  const existingPositions = Object.entries(positionPrices).map(([symbol, p]) => ({ assetId: assetIds[symbol], quantity: p.quantity }));
  const entries = Object.entries(positionPrices).map(([symbol, p]) => ({ assetId: assetIds[symbol], price: p.price }));

  const memberRows = await mustInsert<{ id: string; current_units: string }[]>(
    'read back memberships',
    supabase.from('memberships').select('id, current_units').eq('club_id', club.id).then((r) => ({ data: r.data, error: r.error }))
  );
  const totalUnits = memberRows.reduce((sum, m) => sum.add(m.current_units), new Decimal(0));

  const valuation = computePortfolioValuation(existingPositions, entries, cash, totalUnits);
  await mustInsert<{ id: string }>(
    'create valuation',
    supabase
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
      .single()
  );
  console.log(`  seeded 1 valuation — NAV ${valuation.nav.toFixed(2)}, portfolio value ${valuation.totalPortfolioValue.toFixed(2)}, cash ${valuation.cash.toFixed(2)}`);

  // 10. One RECORDED distribution, computed by the real engine over this
  //     same ledger.
  const profit = computeDistributableProfit({
    realizedGainsFromSales,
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
    members: memberRows.map((m) => ({ membershipId: m.id, units: m.current_units })),
  });
  const distributionRow = await mustInsert<{ id: string }>(
    'create distribution',
    supabase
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
      .single()
  );
  await mustInsert(
    'create distribution members',
    supabase
      .from('distribution_members')
      .insert(
        plan.perMember.map((m) => ({
          distribution_id: distributionRow.id,
          member_id: m.membershipId,
          units_at_distribution: m.unitsAtDistribution.toFixed(6),
          ownership_percentage: m.ownershipPercentage.toFixed(6),
          distribution_amount: m.distributionAmount.toFixed(2),
        }))
      )
      .select('id')
  );
  console.log(`  seeded 1 recorded distribution — total ${plan.totalDistribution.toFixed(2)} (cappedByCash: ${plan.cappedByCash})`);

  // 11. Sanity check: re-read what actually landed and cross-check the
  //     counts, rather than just trusting that no insert threw.
  const [{ count: memberCount }, { count: contribCheckCount }, { count: txnCheckCount }] = await Promise.all([
    supabase.from('memberships').select('id', { count: 'exact', head: true }).eq('club_id', club.id),
    supabase.from('contributions').select('id', { count: 'exact', head: true }).eq('club_id', club.id),
    supabase.from('transactions').select('id', { count: 'exact', head: true }).eq('club_id', club.id),
  ]);
  const expectedContributions = MEMBER_PLAN.length * 12;
  if (memberCount !== MEMBER_PLAN.length || contribCheckCount !== expectedContributions || txnCheckCount !== txns.length) {
    throw new Error(
      `Post-seed check failed: expected ${MEMBER_PLAN.length} members / ${expectedContributions} contributions / ${txns.length} transactions, ` +
        `found ${memberCount} / ${contribCheckCount} / ${txnCheckCount}. Data was written but may be incomplete — check the club in Supabase directly.`
    );
  }

  console.log('\nDone. Sign in to the app (EXPO_PUBLIC_DEV_MODE=false) with any of:');
  for (const c of credentials) console.log(`  ${c.email}  /  ${c.password}  (${c.name})`);
  console.log(`\nClub: "${CLUB_NAME}" (${club.id})`);
}

main().catch((e) => {
  console.error('\nSeed failed:', e instanceof Error ? e.message : e);
  process.exit(1);
});

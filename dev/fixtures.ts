/**
 * In-memory fixture "database" used only when utils/devMode.ts#isDevMode is
 * true. Shapes mirror types/database.ts exactly so service functions can
 * return this data with no adapter layer. Mutated in place by dev-mode
 * write paths (recordContribution, recordTransaction, castVote, ...) so the
 * app behaves like a real (if unpersisted — it resets on reload) backend.
 *
 * Numbers are chosen to land close to the spec's own worked examples
 * (₺684k portfolio, 16.8% share, 25%/₺84k distribution, etc.) while being
 * computed through the same domain engine the real app uses, not hardcoded
 * as display strings.
 */
import type {
  AssetRow,
  ClubRow,
  ContributionRow,
  ContributionRulesRow,
  DecisionRow,
  DistributionRow,
  DistributionRulesRow,
  MandateLimitRow,
  MandateRow,
  MeetingRow,
  MembershipRow,
  PositionRow,
  ProtocolApprovalRow,
  ProtocolRow,
  TransactionRow,
  UserRow,
  ValuationRow,
  VoteRow,
} from '../types/database';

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

let idCounter = 0;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${idCounter}`;
}

export const DEV_USER_ID = 'dev-user-suleyman';
export const DEV_CLUB_ID = 'dev-club-1';

export const DEV_USER: UserRow = {
  id: DEV_USER_ID,
  email: 'suleyman@example.com',
  full_name: 'Süleyman Çıtır',
  avatar_url: null,
  created_at: monthsAgo(15),
  updated_at: monthsAgo(15),
};

const otherUsers: UserRow[] = [
  { id: 'dev-user-2', email: 'ahmet@example.com', full_name: 'Ahmet Kaya', avatar_url: null, created_at: monthsAgo(15), updated_at: monthsAgo(15) },
  { id: 'dev-user-3', email: 'mehmet@example.com', full_name: 'Mehmet Demir', avatar_url: null, created_at: monthsAgo(15), updated_at: monthsAgo(15) },
  { id: 'dev-user-4', email: 'ayse@example.com', full_name: 'Ayşe Yıldız', avatar_url: null, created_at: monthsAgo(15), updated_at: monthsAgo(15) },
  { id: 'dev-user-5', email: 'fatma@example.com', full_name: 'Fatma Şahin', avatar_url: null, created_at: monthsAgo(15), updated_at: monthsAgo(15) },
  { id: 'dev-user-6', email: 'can@example.com', full_name: 'Can Öztürk', avatar_url: null, created_at: monthsAgo(15), updated_at: monthsAgo(15) },
];

export const users: UserRow[] = [DEV_USER, ...otherUsers];

export const club: ClubRow = {
  id: DEV_CLUB_ID,
  name: 'Anadolu Yatırım Kulübü',
  description: 'A club of friends pooling capital under a shared mandate.',
  start_date: monthsAgo(14),
  base_currency: 'TRY',
  status: 'ACTIVE',
  created_by: DEV_USER_ID,
  created_at: monthsAgo(14),
  updated_at: monthsAgo(1),
};

// Total units chosen so that, at the seeded NAV below, total portfolio value
// lands close to the spec's ₺684,320 example.
const TOTAL_UNITS = 5765;
const memberShares: { userId: string; role: 'MEMBER' | 'MANAGER'; isAdmin: boolean; pct: number }[] = [
  { userId: DEV_USER_ID, role: 'MANAGER', isAdmin: true, pct: 0.168 },
  { userId: 'dev-user-2', role: 'MEMBER', isAdmin: false, pct: 0.194 },
  { userId: 'dev-user-3', role: 'MEMBER', isAdmin: false, pct: 0.17 },
  { userId: 'dev-user-4', role: 'MEMBER', isAdmin: false, pct: 0.16 },
  { userId: 'dev-user-5', role: 'MEMBER', isAdmin: false, pct: 0.16 },
  { userId: 'dev-user-6', role: 'MEMBER', isAdmin: false, pct: 0.148 },
];

export const memberships: MembershipRow[] = memberShares.map((m, i) => ({
  id: `dev-membership-${i + 1}`,
  club_id: DEV_CLUB_ID,
  user_id: m.userId,
  role: m.role,
  is_admin: m.isAdmin,
  join_date: monthsAgo(14 - i),
  exit_date: null,
  status: 'ACTIVE',
  current_units: (TOTAL_UNITS * m.pct).toFixed(6),
  created_at: monthsAgo(14 - i),
  updated_at: monthsAgo(1),
}));

export const DEV_MEMBERSHIP_ID = memberships[0].id;

// ---------------------------------------------------------------------
// Contributions (one per member at founding, roughly proportional to units)
// ---------------------------------------------------------------------
export const contributions: ContributionRow[] = memberships.map((m, i) => ({
  id: `dev-contribution-${i + 1}`,
  club_id: DEV_CLUB_ID,
  member_id: m.id,
  amount: (Number(m.current_units) * 100).toFixed(2), // issued at the initial NAV of 100
  contribution_date: m.join_date,
  nav_at_contribution: '100.000000',
  units_issued: m.current_units,
  status: 'CONFIRMED',
  notes: 'Founding contribution',
  created_at: m.join_date,
  created_by: m.user_id,
}));

// ---------------------------------------------------------------------
// Valuations (latest one defines current NAV)
// ---------------------------------------------------------------------
const CURRENT_NAV = 118.7;
const CURRENT_PORTFOLIO_VALUE = (TOTAL_UNITS * CURRENT_NAV).toFixed(2);

export const valuations: ValuationRow[] = [
  {
    id: 'dev-valuation-1',
    club_id: DEV_CLUB_ID,
    valuation_date: daysAgo(1),
    portfolio_value: CURRENT_PORTFOLIO_VALUE,
    total_units: TOTAL_UNITS.toFixed(6),
    nav: CURRENT_NAV.toFixed(6),
    cash_value: '47902.00',
    created_at: daysAgo(1),
    created_by: DEV_USER_ID,
  },
];

// ---------------------------------------------------------------------
// Assets & positions (allocation roughly matches the spec's own example)
// ---------------------------------------------------------------------
export const assets: AssetRow[] = [
  { id: 'asset-asels', symbol: 'ASELS', name: 'Aselsan', asset_class: 'STOCK', currency: 'TRY', external_identifier: null, created_at: monthsAgo(14) },
  { id: 'asset-thyao', symbol: 'THYAO', name: 'Türk Hava Yolları', asset_class: 'STOCK', currency: 'TRY', external_identifier: null, created_at: monthsAgo(14) },
  { id: 'asset-garan', symbol: 'GARAN', name: 'Garanti BBVA', asset_class: 'STOCK', currency: 'TRY', external_identifier: null, created_at: monthsAgo(14) },
  { id: 'asset-sise', symbol: 'SISE', name: 'Şişe Cam', asset_class: 'STOCK', currency: 'TRY', external_identifier: null, created_at: monthsAgo(14) },
  { id: 'asset-abcfund', symbol: 'ABC', name: 'ABC Değişken Fon', asset_class: 'FUND', currency: 'TRY', external_identifier: null, created_at: monthsAgo(14) },
  { id: 'asset-xyzfund', symbol: 'XYZ', name: 'XYZ Hisse Fonu', asset_class: 'FUND', currency: 'TRY', external_identifier: null, created_at: monthsAgo(14) },
  { id: 'asset-gold', symbol: 'ALTIN', name: 'Fiziki Altın', asset_class: 'GOLD', currency: 'TRY', external_identifier: null, created_at: monthsAgo(14) },
  { id: 'asset-bond', symbol: 'HZN', name: 'Hazine Bonosu', asset_class: 'BOND', currency: 'TRY', external_identifier: null, created_at: monthsAgo(14) },
  { id: 'asset-cash', symbol: 'TRY', name: 'Nakit (TRY)', asset_class: 'CASH', currency: 'TRY', external_identifier: null, created_at: monthsAgo(14) },
];

function position(id: string, assetId: string, marketValue: number, gainFraction: number, quantity: number): PositionRow {
  const costBasis = marketValue / (1 + gainFraction);
  const averageCost = costBasis / quantity;
  const currentPrice = marketValue / quantity;
  return {
    id,
    club_id: DEV_CLUB_ID,
    asset_id: assetId,
    quantity: quantity.toFixed(6),
    average_cost: averageCost.toFixed(6),
    cost_basis: costBasis.toFixed(2),
    current_price: currentPrice.toFixed(6),
    market_value: marketValue.toFixed(2),
    unrealized_profit_loss: (marketValue - costBasis).toFixed(2),
    updated_at: daysAgo(1),
  };
}

export const positions: PositionRow[] = [
  position('dev-position-asels', 'asset-asels', 42400, 0.128, 100),
  position('dev-position-thyao', 'asset-thyao', 65000, 0.041, 2600),
  position('dev-position-garan', 'asset-garan', 60000, -0.022, 1500),
  position('dev-position-sise', 'asset-sise', 65268, 0.031, 1800),
  position('dev-position-abc', 'asset-abcfund', 63100, 0.067, 1000),
  position('dev-position-xyz', 'asset-xyzfund', 60000, 0.028, 900),
  position('dev-position-gold', 'asset-gold', 143707, 0.082, 200),
  position('dev-position-bond', 'asset-bond', 75275, 0.015, 750),
  position('dev-position-cash', 'asset-cash', 47902, 0, 47902),
];

// ---------------------------------------------------------------------
// Transactions (Activity tab)
// ---------------------------------------------------------------------
export const transactions: TransactionRow[] = [
  {
    id: 'dev-txn-1', club_id: DEV_CLUB_ID, asset_id: 'asset-asels', transaction_type: 'BUY',
    transaction_date: daysAgo(11), quantity: '48', unit_price: '425.00', gross_amount: '20400.00',
    commission: '61.20', tax: '0', other_fees: '0', net_amount: '20461.20', realized_profit_loss: null,
    executed_by: DEV_USER_ID, notes: null, created_at: daysAgo(11),
  },
  {
    id: 'dev-txn-2', club_id: DEV_CLUB_ID, asset_id: 'asset-thyao', transaction_type: 'SELL',
    transaction_date: daysAgo(20), quantity: '400', unit_price: '44.50', gross_amount: '17800.00',
    commission: '53.40', tax: '0', other_fees: '0', net_amount: '17746.60', realized_profit_loss: '2140.60',
    executed_by: DEV_USER_ID, notes: null, created_at: daysAgo(20),
  },
  {
    id: 'dev-txn-3', club_id: DEV_CLUB_ID, asset_id: 'asset-asels', transaction_type: 'DIVIDEND',
    transaction_date: daysAgo(45), quantity: '0', unit_price: '0', gross_amount: '1420.00',
    commission: '0', tax: '0', other_fees: '0', net_amount: '1420.00', realized_profit_loss: null,
    executed_by: DEV_USER_ID, notes: 'TUPRS temettü', created_at: daysAgo(45),
  },
];

// ---------------------------------------------------------------------
// Contribution / distribution rules and mandate
// ---------------------------------------------------------------------
export const contributionRules: ContributionRulesRow = {
  id: 'dev-contribution-rules',
  club_id: DEV_CLUB_ID,
  recommended_monthly_amount: '5000.00',
  maximum_monthly_amount: '10000.00',
  contribution_day: 1,
  lock_period_months: 12,
  created_at: monthsAgo(14),
  updated_at: monthsAgo(14),
};

export const distributionRules: DistributionRulesRow = {
  id: 'dev-distribution-rules',
  club_id: DEV_CLUB_ID,
  frequency: 'ANNUAL',
  distribution_percentage: '0.250000',
  next_distribution_date: monthsAgo(-2),
  created_at: monthsAgo(14),
  updated_at: monthsAgo(14),
};

export const distributions: DistributionRow[] = [];

export const mandate: MandateRow = {
  id: 'dev-mandate-1',
  club_id: DEV_CLUB_ID,
  version: 1,
  effective_date: monthsAgo(14),
  status: 'ACTIVE',
  single_asset_max_percentage: '0.100000',
  leverage_allowed: false,
  short_selling_allowed: false,
  borrowing_allowed: false,
  created_at: monthsAgo(14),
  created_by: DEV_USER_ID,
};

export const mandateLimits: MandateLimitRow[] = [
  { id: 'dev-limit-stock', mandate_id: mandate.id, asset_class: 'STOCK', minimum_percentage: '0.100000', maximum_percentage: '0.400000' },
  { id: 'dev-limit-fund', mandate_id: mandate.id, asset_class: 'FUND', minimum_percentage: '0.200000', maximum_percentage: '0.600000' },
  { id: 'dev-limit-gold', mandate_id: mandate.id, asset_class: 'GOLD', minimum_percentage: '0.100000', maximum_percentage: '0.300000' },
  { id: 'dev-limit-bond', mandate_id: mandate.id, asset_class: 'BOND', minimum_percentage: '0', maximum_percentage: '0.300000' },
  { id: 'dev-limit-cash', mandate_id: mandate.id, asset_class: 'CASH', minimum_percentage: '0', maximum_percentage: '0.300000' },
];

// ---------------------------------------------------------------------
// Governance: meetings, decisions, votes, protocol
// ---------------------------------------------------------------------
export const meetings: MeetingRow[] = [
  { id: 'dev-meeting-1', club_id: DEV_CLUB_ID, title: 'Q1 Review', meeting_date: monthsAgo(2), status: 'COMPLETED', notes: '3 decisions made.', created_by: DEV_USER_ID, created_at: monthsAgo(2) },
  { id: 'dev-meeting-2', club_id: DEV_CLUB_ID, title: 'Q2 Review', meeting_date: monthsAgo(-1), status: 'SCHEDULED', notes: null, created_by: DEV_USER_ID, created_at: monthsAgo(1) },
];

export const decisions: DecisionRow[] = [
  {
    id: 'dev-decision-1', club_id: DEV_CLUB_ID, meeting_id: 'dev-meeting-1', title: 'Increase gold allocation ceiling to 30%',
    description: 'Strategy amendment discussed at Q1 review.', decision_type: 'STRATEGY_AMENDMENT',
    required_approval_percentage: '0.666667', status: 'APPROVED', created_at: monthsAgo(2), created_by: DEV_USER_ID,
  },
];

export const votes: VoteRow[] = [
  { id: 'dev-vote-1', decision_id: 'dev-decision-1', member_id: memberships[0].id, vote: 'YES', voted_at: monthsAgo(2) },
  { id: 'dev-vote-2', decision_id: 'dev-decision-1', member_id: memberships[1].id, vote: 'YES', voted_at: monthsAgo(2) },
  { id: 'dev-vote-3', decision_id: 'dev-decision-1', member_id: memberships[2].id, vote: 'YES', voted_at: monthsAgo(2) },
  { id: 'dev-vote-4', decision_id: 'dev-decision-1', member_id: memberships[3].id, vote: 'YES', voted_at: monthsAgo(2) },
  { id: 'dev-vote-5', decision_id: 'dev-decision-1', member_id: memberships[4].id, vote: 'NO', voted_at: monthsAgo(2) },
];

export const protocols: ProtocolRow[] = [
  {
    id: 'dev-protocol-1', club_id: DEV_CLUB_ID, version: '1.2',
    content: 'Anadolu Yatırım Kulübü — Founding Protocol v1.2\n\nSee Investment Mandate and Governance Rules on the Governance tab.',
    status: 'ACTIVE', effective_date: monthsAgo(1), created_at: monthsAgo(1), created_by: DEV_USER_ID,
  },
];

export const protocolApprovals: ProtocolApprovalRow[] = memberships.map((m, i) => ({
  id: `dev-approval-${i + 1}`,
  protocol_id: 'dev-protocol-1',
  member_id: m.id,
  approved: true,
  approved_at: monthsAgo(1),
}));

export const auditEvents: { id: string; club_id: string; user_id: string | null; event_type: string; entity_type: string; entity_id: string | null; event_data: Record<string, unknown>; created_at: string }[] = [];

export function genId(prefix: string): string {
  return nextId(prefix);
}

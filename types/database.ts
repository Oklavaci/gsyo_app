/**
 * Hand-authored mirror of the Supabase schema (supabase/migrations/).
 * If the schema changes, regenerate with:
 *   npx supabase gen types typescript --project-id <ref> > types/database.ts
 * and re-apply the domain-friendly aliases below.
 */

export type ClubStatus = 'DRAFT' | 'ACTIVE' | 'CLOSED';
export type MembershipRole = 'MEMBER' | 'MANAGER';
export type MembershipStatus = 'INVITED' | 'ACTIVE' | 'LEFT' | 'REMOVED';
export type ContributionStatus = 'PENDING' | 'CONFIRMED' | 'CANCELLED';
export type AssetClass = 'STOCK' | 'FUND' | 'GOLD' | 'BOND' | 'CASH' | 'DEPOSIT';
export type TransactionType = 'BUY' | 'SELL' | 'DIVIDEND' | 'INTEREST' | 'FEE' | 'TAX';
export type MandateStatus = 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
export type DistributionStatus = 'CALCULATED' | 'RECORDED';
export type MeetingStatus = 'SCHEDULED' | 'COMPLETED' | 'CANCELLED';
export type DecisionType =
  | 'STRATEGY_AMENDMENT'
  | 'MANDATE_CHANGE'
  | 'MANAGER_CHANGE'
  | 'NEW_MEMBER'
  | 'PROTOCOL_CHANGE'
  | 'OTHER';
export type DecisionStatus = 'OPEN' | 'APPROVED' | 'REJECTED';
export type VoteValue = 'YES' | 'NO' | 'ABSTAIN';
export type ProtocolStatus = 'DRAFT' | 'ACTIVE' | 'ARCHIVED';

export interface UserRow {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface ClubRow {
  id: string;
  name: string;
  description: string | null;
  start_date: string;
  base_currency: string;
  status: ClubStatus;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface MembershipRow {
  id: string;
  club_id: string;
  user_id: string;
  role: MembershipRole;
  is_admin: boolean;
  join_date: string;
  exit_date: string | null;
  status: MembershipStatus;
  current_units: string; // numeric comes back as string over PostgREST
  created_at: string;
  updated_at: string;
}

export interface ContributionRulesRow {
  id: string;
  club_id: string;
  recommended_monthly_amount: string;
  maximum_monthly_amount: string;
  contribution_day: number;
  lock_period_months: number;
  created_at: string;
  updated_at: string;
}

export interface ContributionRow {
  id: string;
  club_id: string;
  member_id: string;
  amount: string;
  contribution_date: string;
  nav_at_contribution: string;
  units_issued: string;
  status: ContributionStatus;
  notes: string | null;
  created_at: string;
  created_by: string;
}

export interface ValuationRow {
  id: string;
  club_id: string;
  valuation_date: string;
  portfolio_value: string;
  total_units: string;
  nav: string;
  cash_value: string;
  note: string | null;
  created_at: string;
  created_by: string;
}

export interface AssetRow {
  id: string;
  symbol: string;
  name: string;
  asset_class: AssetClass;
  currency: string;
  external_identifier: string | null;
  created_at: string;
}

export interface TransactionRow {
  id: string;
  club_id: string;
  asset_id: string;
  transaction_type: TransactionType;
  transaction_date: string;
  quantity: string;
  unit_price: string;
  gross_amount: string;
  commission: string;
  tax: string;
  other_fees: string;
  net_amount: string;
  realized_profit_loss: string | null;
  executed_by: string;
  notes: string | null;
  created_at: string;
}

export interface PositionRow {
  id: string;
  club_id: string;
  asset_id: string;
  quantity: string;
  average_cost: string;
  cost_basis: string;
  current_price: string;
  market_value: string;
  unrealized_profit_loss: string;
  updated_at: string;
}

export interface MandateRow {
  id: string;
  club_id: string;
  version: number;
  effective_date: string | null;
  status: MandateStatus;
  single_asset_max_percentage: string;
  leverage_allowed: boolean;
  short_selling_allowed: boolean;
  borrowing_allowed: boolean;
  created_at: string;
  created_by: string;
}

export interface MandateLimitRow {
  id: string;
  mandate_id: string;
  asset_class: AssetClass;
  minimum_percentage: string;
  maximum_percentage: string;
}

export interface DistributionRulesRow {
  id: string;
  club_id: string;
  frequency: 'ANNUAL';
  distribution_percentage: string;
  next_distribution_date: string;
  created_at: string;
  updated_at: string;
}

export interface DistributionRow {
  id: string;
  club_id: string;
  distribution_date: string;
  distributable_profit: string;
  distribution_percentage: string;
  total_distribution: string;
  nav_before_distribution: string;
  status: DistributionStatus;
  created_at: string;
}

export interface DistributionMemberRow {
  id: string;
  distribution_id: string;
  member_id: string;
  units_at_distribution: string;
  ownership_percentage: string;
  distribution_amount: string;
}

export interface MeetingRow {
  id: string;
  club_id: string;
  title: string;
  meeting_date: string;
  status: MeetingStatus;
  notes: string | null;
  created_by: string;
  created_at: string;
}

export interface DecisionRow {
  id: string;
  club_id: string;
  meeting_id: string | null;
  title: string;
  description: string | null;
  decision_type: DecisionType;
  required_approval_percentage: string;
  status: DecisionStatus;
  created_at: string;
  created_by: string;
}

export interface VoteRow {
  id: string;
  decision_id: string;
  member_id: string;
  vote: VoteValue;
  voted_at: string;
}

export interface ProtocolRow {
  id: string;
  club_id: string;
  version: string;
  content: string;
  status: ProtocolStatus;
  effective_date: string | null;
  created_at: string;
  created_by: string;
}

export interface ProtocolApprovalRow {
  id: string;
  protocol_id: string;
  member_id: string;
  approved: boolean;
  approved_at: string;
}

export interface AuditEventRow {
  id: string;
  club_id: string;
  user_id: string | null;
  event_type: string;
  entity_type: string;
  entity_id: string | null;
  event_data: Record<string, unknown>;
  created_at: string;
}

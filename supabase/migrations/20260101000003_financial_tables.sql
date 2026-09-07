-- Financial core: contributions, valuations, assets, transactions, positions.
-- Spec section 17. All monetary values use NUMERIC (never float) per spec rule 2.

create table public.contributions (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  member_id uuid not null references public.memberships (id) on delete cascade,
  amount numeric(18, 2) not null check (amount > 0),
  contribution_date date not null default current_date,
  -- Retained permanently (spec rule 4): the NAV in effect when units were issued.
  -- Never recalculated after the fact.
  nav_at_contribution numeric(18, 6) not null check (nav_at_contribution > 0),
  units_issued numeric(20, 6) not null check (units_issued > 0),
  status text not null default 'PENDING' check (status in ('PENDING', 'CONFIRMED', 'CANCELLED')),
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid not null references public.users (id)
);

comment on column public.contributions.nav_at_contribution is
  'Historical NAV at issuance. Immutable once set — the whole point of the unit accounting model (spec section 3).';

create index contributions_club_id_idx on public.contributions (club_id);
create index contributions_member_id_idx on public.contributions (member_id);

create table public.valuations (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  valuation_date date not null default current_date,
  portfolio_value numeric(18, 2) not null check (portfolio_value >= 0),
  total_units numeric(20, 6) not null check (total_units >= 0),
  -- Denormalized for fast historical reads; must equal portfolio_value / total_units
  -- (or the club's initial NAV when total_units = 0), enforced by record_valuation().
  nav numeric(18, 6) not null check (nav > 0),
  cash_value numeric(18, 2) not null default 0 check (cash_value >= 0),
  created_at timestamptz not null default now(),
  created_by uuid not null references public.users (id)
);

create index valuations_club_id_date_idx on public.valuations (club_id, valuation_date desc);

create table public.assets (
  id uuid primary key default gen_random_uuid(),
  symbol text not null,
  name text not null,
  asset_class text not null check (asset_class in ('STOCK', 'FUND', 'GOLD', 'BOND', 'CASH', 'DEPOSIT')),
  currency text not null default 'TRY',
  external_identifier text,
  created_at timestamptz not null default now(),
  unique (symbol, asset_class)
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  asset_id uuid not null references public.assets (id),
  transaction_type text not null check (transaction_type in ('BUY', 'SELL', 'DIVIDEND', 'INTEREST', 'FEE', 'TAX')),
  transaction_date date not null default current_date,
  quantity numeric(20, 6) not null default 0 check (quantity >= 0),
  unit_price numeric(18, 6) not null default 0 check (unit_price >= 0),
  gross_amount numeric(18, 2) not null check (gross_amount >= 0),
  commission numeric(18, 2) not null default 0 check (commission >= 0),
  tax numeric(18, 2) not null default 0 check (tax >= 0),
  other_fees numeric(18, 2) not null default 0 check (other_fees >= 0),
  net_amount numeric(18, 2) not null,
  -- Only populated for SELL transactions; NULL otherwise.
  realized_profit_loss numeric(18, 2),
  executed_by uuid not null references public.users (id),
  notes text,
  created_at timestamptz not null default now(),
  constraint transactions_buy_sell_needs_quantity_price check (
    transaction_type not in ('BUY', 'SELL') or (quantity > 0 and unit_price > 0)
  )
);

create index transactions_club_id_date_idx on public.transactions (club_id, transaction_date desc);
create index transactions_asset_id_idx on public.transactions (asset_id);

create table public.positions (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  asset_id uuid not null references public.assets (id),
  quantity numeric(20, 6) not null default 0 check (quantity >= 0),
  average_cost numeric(18, 6) not null default 0 check (average_cost >= 0),
  cost_basis numeric(18, 2) not null default 0 check (cost_basis >= 0),
  current_price numeric(18, 6) not null default 0 check (current_price >= 0),
  market_value numeric(18, 2) not null default 0 check (market_value >= 0),
  unrealized_profit_loss numeric(18, 2) not null default 0,
  updated_at timestamptz not null default now(),
  unique (club_id, asset_id)
);

comment on table public.positions is
  'Derived, current-state cache built from transactions by the application/domain layer. Safe for MVP performance; transactions remain the source of truth.';

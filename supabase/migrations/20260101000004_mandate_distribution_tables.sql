-- Investment mandate and profit distribution tables. Spec sections 5, 16, 17.

create table public.mandates (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  version integer not null,
  effective_date date,
  status text not null default 'DRAFT' check (status in ('DRAFT', 'ACTIVE', 'ARCHIVED')),
  single_asset_max_percentage numeric(5, 4) not null default 0.10 check (
    single_asset_max_percentage >= 0 and single_asset_max_percentage <= 1
  ),
  leverage_allowed boolean not null default false check (leverage_allowed = false),
  short_selling_allowed boolean not null default false check (short_selling_allowed = false),
  borrowing_allowed boolean not null default false check (borrowing_allowed = false),
  created_at timestamptz not null default now(),
  created_by uuid not null references public.users (id),
  unique (club_id, version)
);

comment on table public.mandates is
  'Activated mandate versions are immutable (spec rule 5) — enforced by prevent_mandate_mutation_when_active trigger.';

-- Only one ACTIVE mandate per club at a time.
create unique index mandates_one_active_per_club on public.mandates (club_id) where status = 'ACTIVE';

create table public.mandate_limits (
  id uuid primary key default gen_random_uuid(),
  mandate_id uuid not null references public.mandates (id) on delete cascade,
  asset_class text not null check (asset_class in ('STOCK', 'FUND', 'GOLD', 'BOND', 'CASH', 'DEPOSIT')),
  minimum_percentage numeric(5, 4) not null check (minimum_percentage >= 0 and minimum_percentage <= 1),
  maximum_percentage numeric(5, 4) not null check (maximum_percentage >= 0 and maximum_percentage <= 1),
  unique (mandate_id, asset_class),
  constraint mandate_limits_min_le_max check (minimum_percentage <= maximum_percentage)
);

create table public.distribution_rules (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null unique references public.clubs (id) on delete cascade,
  frequency text not null default 'ANNUAL' check (frequency in ('ANNUAL')),
  distribution_percentage numeric(5, 4) not null check (distribution_percentage >= 0 and distribution_percentage <= 1),
  next_distribution_date date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.distributions (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  distribution_date date not null default current_date,
  distributable_profit numeric(18, 2) not null check (distributable_profit >= 0),
  distribution_percentage numeric(5, 4) not null check (distribution_percentage >= 0 and distribution_percentage <= 1),
  total_distribution numeric(18, 2) not null check (total_distribution >= 0),
  nav_before_distribution numeric(18, 6) not null check (nav_before_distribution > 0),
  status text not null default 'CALCULATED' check (status in ('CALCULATED', 'RECORDED')),
  created_at timestamptz not null default now()
);

comment on table public.distributions is
  'MVP calculates and records distributions only — no real payment is executed (spec section 16).';

create table public.distribution_members (
  id uuid primary key default gen_random_uuid(),
  distribution_id uuid not null references public.distributions (id) on delete cascade,
  member_id uuid not null references public.memberships (id),
  units_at_distribution numeric(20, 6) not null check (units_at_distribution >= 0),
  ownership_percentage numeric(7, 6) not null check (ownership_percentage >= 0 and ownership_percentage <= 1),
  distribution_amount numeric(18, 2) not null check (distribution_amount >= 0),
  unique (distribution_id, member_id)
);

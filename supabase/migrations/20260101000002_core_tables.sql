-- Core tables: users (profile mirror of auth.users), clubs, memberships, contribution rules.
-- Spec section 17.

create table public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  full_name text not null,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.users is 'Profile mirror of auth.users, kept in sync by handle_new_user trigger.';

create table public.clubs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  start_date date not null,
  base_currency text not null default 'TRY',
  status text not null default 'DRAFT' check (status in ('DRAFT', 'ACTIVE', 'CLOSED')),
  created_by uuid not null references public.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint clubs_base_currency_mvp check (base_currency = 'TRY')
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  user_id uuid not null references public.users (id),
  role text not null default 'MEMBER' check (role in ('MEMBER', 'MANAGER')),
  is_admin boolean not null default false,
  join_date date not null default current_date,
  exit_date date,
  status text not null default 'INVITED' check (status in ('INVITED', 'ACTIVE', 'LEFT', 'REMOVED')),
  -- Retained permanently: the running unit balance this membership currently holds.
  -- Sourced from confirmed contributions (spec section 3); never recomputed from
  -- current NAV, only from unit issuance events.
  current_units numeric(20, 6) not null default 0 check (current_units >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (club_id, user_id)
);

comment on column public.memberships.current_units is
  'Running unit balance. Updated by confirmed contributions via record_contribution(); never derived from current NAV.';

-- MVP: only one active Portfolio Manager per club (spec section 14).
create unique index memberships_one_active_manager_per_club
  on public.memberships (club_id)
  where role = 'MANAGER' and status = 'ACTIVE';

create table public.contribution_rules (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null unique references public.clubs (id) on delete cascade,
  recommended_monthly_amount numeric(18, 2) not null check (recommended_monthly_amount >= 0),
  maximum_monthly_amount numeric(18, 2) not null check (maximum_monthly_amount >= 0),
  contribution_day smallint not null check (contribution_day between 1 and 28),
  lock_period_months smallint not null default 0 check (lock_period_months >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint contribution_rules_max_ge_recommended check (maximum_monthly_amount >= recommended_monthly_amount)
);

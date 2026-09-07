-- Governance: meetings, decisions, votes, protocols, protocol approvals, audit trail.
-- Spec sections 11, 17.

create table public.meetings (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  title text not null,
  meeting_date timestamptz not null,
  status text not null default 'SCHEDULED' check (status in ('SCHEDULED', 'COMPLETED', 'CANCELLED')),
  notes text,
  created_by uuid not null references public.users (id),
  created_at timestamptz not null default now()
);

create index meetings_club_id_date_idx on public.meetings (club_id, meeting_date desc);

create table public.decisions (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  meeting_id uuid references public.meetings (id),
  title text not null,
  description text,
  decision_type text not null check (
    decision_type in ('STRATEGY_AMENDMENT', 'MANDATE_CHANGE', 'MANAGER_CHANGE', 'NEW_MEMBER', 'PROTOCOL_CHANGE', 'OTHER')
  ),
  -- Configurable per spec 11.3 (e.g. 4/6, 6/6) — a fraction in [0, 1].
  required_approval_percentage numeric(5, 4) not null check (
    required_approval_percentage >= 0 and required_approval_percentage <= 1
  ),
  status text not null default 'OPEN' check (status in ('OPEN', 'APPROVED', 'REJECTED')),
  created_at timestamptz not null default now(),
  created_by uuid not null references public.users (id)
);

create index decisions_club_id_idx on public.decisions (club_id);

create table public.votes (
  id uuid primary key default gen_random_uuid(),
  decision_id uuid not null references public.decisions (id) on delete cascade,
  member_id uuid not null references public.memberships (id),
  vote text not null check (vote in ('YES', 'NO', 'ABSTAIN')),
  voted_at timestamptz not null default now(),
  unique (decision_id, member_id)
);

create table public.protocols (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  version text not null,
  content text not null,
  status text not null default 'DRAFT' check (status in ('DRAFT', 'ACTIVE', 'ARCHIVED')),
  effective_date date,
  created_at timestamptz not null default now(),
  created_by uuid not null references public.users (id),
  unique (club_id, version)
);

comment on table public.protocols is
  'Historical protocol versions are never overwritten (spec section 11.4) — enforced by prevent_protocol_mutation_when_active trigger.';

create unique index protocols_one_active_per_club on public.protocols (club_id) where status = 'ACTIVE';

create table public.protocol_approvals (
  id uuid primary key default gen_random_uuid(),
  protocol_id uuid not null references public.protocols (id) on delete cascade,
  member_id uuid not null references public.memberships (id),
  approved boolean not null default true,
  approved_at timestamptz not null default now(),
  unique (protocol_id, member_id)
);

create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  user_id uuid references public.users (id),
  event_type text not null,
  entity_type text not null,
  entity_id uuid,
  event_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

comment on table public.audit_events is
  'Append-only (spec rule 6). No UPDATE/DELETE policy is granted to any role; revoked from table owners at the application level via RLS.';

create index audit_events_club_id_created_idx on public.audit_events (club_id, created_at desc);
create index audit_events_entity_idx on public.audit_events (entity_type, entity_id);

-- Row Level Security. Spec section 18: a user may only access clubs where
-- they hold a membership; Members/Managers/Admins get progressively more
-- write access as described in the spec.
--
-- Helper functions are SECURITY DEFINER so policies can check membership
-- without RLS-recursing back into the memberships table they query.

create function public.is_club_member(p_club_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.memberships
    where club_id = p_club_id and user_id = auth.uid() and status in ('ACTIVE', 'INVITED')
  );
$$;

create function public.is_club_admin(p_club_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.memberships
    where club_id = p_club_id and user_id = auth.uid() and status = 'ACTIVE' and is_admin = true
  );
$$;

create function public.is_club_manager(p_club_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.memberships
    where club_id = p_club_id and user_id = auth.uid() and status = 'ACTIVE' and role = 'MANAGER'
  );
$$;

create function public.owns_membership(p_membership_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.memberships
    where id = p_membership_id and user_id = auth.uid() and status = 'ACTIVE'
  );
$$;

-- ---------------------------------------------------------------------
-- users
-- ---------------------------------------------------------------------
alter table public.users enable row level security;

create policy users_select on public.users for select
  using (
    id = auth.uid()
    or exists (
      select 1 from public.memberships m1
      join public.memberships m2 on m2.club_id = m1.club_id
      where m1.user_id = auth.uid() and m1.status = 'ACTIVE' and m2.user_id = public.users.id
    )
  );

create policy users_update_own on public.users for update
  using (id = auth.uid())
  with check (id = auth.uid());

-- ---------------------------------------------------------------------
-- clubs
-- ---------------------------------------------------------------------
alter table public.clubs enable row level security;

create policy clubs_select on public.clubs for select
  using (public.is_club_member(id));

create policy clubs_insert on public.clubs for insert
  with check (created_by = auth.uid());

create policy clubs_update on public.clubs for update
  using (public.is_club_admin(id) or (status = 'DRAFT' and created_by = auth.uid()))
  with check (public.is_club_admin(id) or (status = 'DRAFT' and created_by = auth.uid()));

-- ---------------------------------------------------------------------
-- memberships
-- ---------------------------------------------------------------------
alter table public.memberships enable row level security;

create policy memberships_select on public.memberships for select
  using (user_id = auth.uid() or public.is_club_member(club_id));

-- Admins invite members; the club creator may also bootstrap their own
-- first (admin) membership row while the club is still in DRAFT, since no
-- admin membership exists yet to satisfy is_club_admin().
create policy memberships_insert on public.memberships for insert
  with check (
    public.is_club_admin(club_id)
    or (
      user_id = auth.uid()
      and exists (select 1 from public.clubs c where c.id = club_id and c.status = 'DRAFT' and c.created_by = auth.uid())
    )
  );

create policy memberships_update on public.memberships for update
  using (public.is_club_admin(club_id))
  with check (public.is_club_admin(club_id));

-- ---------------------------------------------------------------------
-- contribution_rules / distribution_rules (club metadata; admin-managed)
-- ---------------------------------------------------------------------
alter table public.contribution_rules enable row level security;

create policy contribution_rules_select on public.contribution_rules for select
  using (public.is_club_member(club_id));
create policy contribution_rules_write on public.contribution_rules for insert
  with check (public.is_club_admin(club_id));
create policy contribution_rules_update on public.contribution_rules for update
  using (public.is_club_admin(club_id)) with check (public.is_club_admin(club_id));

alter table public.distribution_rules enable row level security;

create policy distribution_rules_select on public.distribution_rules for select
  using (public.is_club_member(club_id));
create policy distribution_rules_write on public.distribution_rules for insert
  with check (public.is_club_admin(club_id));
create policy distribution_rules_update on public.distribution_rules for update
  using (public.is_club_admin(club_id)) with check (public.is_club_admin(club_id));

-- ---------------------------------------------------------------------
-- contributions
-- ---------------------------------------------------------------------
alter table public.contributions enable row level security;

create policy contributions_select on public.contributions for select
  using (public.is_club_member(club_id));

-- A member may record their own contribution; an admin or manager may
-- record a contribution on behalf of any member (spec section 15).
create policy contributions_insert on public.contributions for insert
  with check (
    public.is_club_member(club_id)
    and (public.owns_membership(member_id) or public.is_club_admin(club_id) or public.is_club_manager(club_id))
  );

-- Confirming/cancelling a contribution (and any edit prior to confirmation)
-- is restricted to admins/managers so members cannot self-confirm inflated
-- amounts.
create policy contributions_update on public.contributions for update
  using (public.is_club_admin(club_id) or public.is_club_manager(club_id))
  with check (public.is_club_admin(club_id) or public.is_club_manager(club_id));

-- ---------------------------------------------------------------------
-- valuations (manager-recorded, immutable once written)
-- ---------------------------------------------------------------------
alter table public.valuations enable row level security;

create policy valuations_select on public.valuations for select
  using (public.is_club_member(club_id));
create policy valuations_insert on public.valuations for insert
  with check (public.is_club_manager(club_id));

-- ---------------------------------------------------------------------
-- assets (global reference data)
-- ---------------------------------------------------------------------
alter table public.assets enable row level security;

create policy assets_select on public.assets for select using (auth.uid() is not null);
create policy assets_insert on public.assets for insert with check (auth.uid() is not null);

-- ---------------------------------------------------------------------
-- transactions (manager-only writes; append-only ledger)
-- ---------------------------------------------------------------------
alter table public.transactions enable row level security;

create policy transactions_select on public.transactions for select
  using (public.is_club_member(club_id));
create policy transactions_insert on public.transactions for insert
  with check (public.is_club_manager(club_id) and executed_by = auth.uid());

-- ---------------------------------------------------------------------
-- positions (derived cache, manager-maintained)
-- ---------------------------------------------------------------------
alter table public.positions enable row level security;

create policy positions_select on public.positions for select
  using (public.is_club_member(club_id));
create policy positions_insert on public.positions for insert
  with check (public.is_club_manager(club_id));
create policy positions_update on public.positions for update
  using (public.is_club_manager(club_id)) with check (public.is_club_manager(club_id));

-- ---------------------------------------------------------------------
-- mandates / mandate_limits
-- ---------------------------------------------------------------------
alter table public.mandates enable row level security;

create policy mandates_select on public.mandates for select
  using (public.is_club_member(club_id));
create policy mandates_insert on public.mandates for insert
  with check (public.is_club_admin(club_id));
create policy mandates_update on public.mandates for update
  using (public.is_club_admin(club_id)) with check (public.is_club_admin(club_id));

alter table public.mandate_limits enable row level security;

create policy mandate_limits_select on public.mandate_limits for select
  using (public.is_club_member((select club_id from public.mandates where id = mandate_id)));
create policy mandate_limits_insert on public.mandate_limits for insert
  with check (public.is_club_admin((select club_id from public.mandates where id = mandate_id)));
create policy mandate_limits_update on public.mandate_limits for update
  using (public.is_club_admin((select club_id from public.mandates where id = mandate_id)))
  with check (public.is_club_admin((select club_id from public.mandates where id = mandate_id)));
create policy mandate_limits_delete on public.mandate_limits for delete
  using (public.is_club_admin((select club_id from public.mandates where id = mandate_id)));

-- ---------------------------------------------------------------------
-- distributions / distribution_members
-- ---------------------------------------------------------------------
alter table public.distributions enable row level security;

create policy distributions_select on public.distributions for select
  using (public.is_club_member(club_id));
create policy distributions_insert on public.distributions for insert
  with check (public.is_club_admin(club_id));

alter table public.distribution_members enable row level security;

create policy distribution_members_select on public.distribution_members for select
  using (public.is_club_member((select club_id from public.distributions where id = distribution_id)));
create policy distribution_members_insert on public.distribution_members for insert
  with check (public.is_club_admin((select club_id from public.distributions where id = distribution_id)));

-- ---------------------------------------------------------------------
-- meetings / decisions / votes
-- ---------------------------------------------------------------------
alter table public.meetings enable row level security;

create policy meetings_select on public.meetings for select
  using (public.is_club_member(club_id));
create policy meetings_insert on public.meetings for insert
  with check (public.is_club_admin(club_id));
create policy meetings_update on public.meetings for update
  using (public.is_club_admin(club_id)) with check (public.is_club_admin(club_id));

alter table public.decisions enable row level security;

create policy decisions_select on public.decisions for select
  using (public.is_club_member(club_id));
create policy decisions_insert on public.decisions for insert
  with check (public.is_club_admin(club_id));
create policy decisions_update on public.decisions for update
  using (public.is_club_admin(club_id)) with check (public.is_club_admin(club_id));

alter table public.votes enable row level security;

create policy votes_select on public.votes for select
  using (public.is_club_member((select club_id from public.decisions where id = decision_id)));
create policy votes_insert on public.votes for insert
  with check (public.owns_membership(member_id));
create policy votes_update on public.votes for update
  using (public.owns_membership(member_id)) with check (public.owns_membership(member_id));

-- ---------------------------------------------------------------------
-- protocols / protocol_approvals
-- ---------------------------------------------------------------------
alter table public.protocols enable row level security;

create policy protocols_select on public.protocols for select
  using (public.is_club_member(club_id));
create policy protocols_insert on public.protocols for insert
  with check (public.is_club_admin(club_id));
create policy protocols_update on public.protocols for update
  using (public.is_club_admin(club_id)) with check (public.is_club_admin(club_id));

alter table public.protocol_approvals enable row level security;

create policy protocol_approvals_select on public.protocol_approvals for select
  using (public.is_club_member((select club_id from public.protocols where id = protocol_id)));
create policy protocol_approvals_insert on public.protocol_approvals for insert
  with check (public.owns_membership(member_id));
create policy protocol_approvals_update on public.protocol_approvals for update
  using (public.owns_membership(member_id)) with check (public.owns_membership(member_id));

-- ---------------------------------------------------------------------
-- audit_events (append-only; see also the trigger-level guard)
-- ---------------------------------------------------------------------
alter table public.audit_events enable row level security;

create policy audit_events_select on public.audit_events for select
  using (public.is_club_member(club_id));
create policy audit_events_insert on public.audit_events for insert
  with check (public.is_club_member(club_id) and (user_id = auth.uid() or user_id is null));

-- No update/delete policies are defined for audit_events on purpose: RLS
-- default-denies both, and the triggers in the previous migration raise on
-- any attempt regardless of role.

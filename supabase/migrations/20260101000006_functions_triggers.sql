-- Shared functions and triggers: profile sync, updated_at bookkeeping,
-- immutability guards for historical/activated records, and unit-balance
-- maintenance driven by confirmed contributions.

-- 1. Mirror auth.users into public.users on signup.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.users (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.email),
    new.raw_user_meta_data ->> 'avatar_url'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. Generic updated_at bookkeeping.
create function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger set_updated_at before update on public.users
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.clubs
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.memberships
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.contribution_rules
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.distribution_rules
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.positions
  for each row execute function public.set_updated_at();

-- 3. Contributions drive membership unit balances (spec section 3).
-- Units are added when a contribution becomes CONFIRMED and reversed if a
-- confirmed contribution is later cancelled or deleted, so current_units
-- always reconciles with the sum of confirmed contribution unit issuances —
-- regardless of which client performed the write.
create function public.apply_contribution_units()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'CONFIRMED' then
      update public.memberships set current_units = current_units + new.units_issued where id = new.member_id;
    end if;
    return new;
  elsif tg_op = 'UPDATE' then
    if old.status = 'CONFIRMED' and new.status <> 'CONFIRMED' then
      update public.memberships set current_units = current_units - old.units_issued where id = old.member_id;
    elsif old.status <> 'CONFIRMED' and new.status = 'CONFIRMED' then
      update public.memberships set current_units = current_units + new.units_issued where id = new.member_id;
    end if;
    return new;
  elsif tg_op = 'DELETE' then
    if old.status = 'CONFIRMED' then
      update public.memberships set current_units = current_units - old.units_issued where id = old.member_id;
    end if;
    return old;
  end if;
  return null;
end;
$$;

create trigger apply_contribution_units
  after insert or update or delete on public.contributions
  for each row execute function public.apply_contribution_units();

-- 4. Historical financial records must not change once confirmed (spec rule 3, 4).
-- A CONFIRMED contribution's amount/NAV/units are frozen; only status may still
-- transition (e.g. to CANCELLED, which the trigger above unwinds correctly).
create function public.prevent_confirmed_contribution_mutation()
returns trigger
language plpgsql
as $$
begin
  if old.status = 'CONFIRMED' and (
    new.amount <> old.amount or
    new.nav_at_contribution <> old.nav_at_contribution or
    new.units_issued <> old.units_issued or
    new.contribution_date <> old.contribution_date
  ) then
    raise exception 'Cannot modify amount, NAV, units, or date of a CONFIRMED contribution (id=%)', old.id;
  end if;
  return new;
end;
$$;

create trigger prevent_confirmed_contribution_mutation
  before update on public.contributions
  for each row execute function public.prevent_confirmed_contribution_mutation();

-- 5. Activated mandate/protocol versions are immutable (spec rule 5); only a
-- status transition away from ACTIVE (e.g. to ARCHIVED) is permitted, and
-- a new version must be created for any substantive change.
create function public.prevent_active_mandate_mutation()
returns trigger
language plpgsql
as $$
begin
  if old.status = 'ACTIVE' and (
    new.single_asset_max_percentage <> old.single_asset_max_percentage or
    new.leverage_allowed <> old.leverage_allowed or
    new.short_selling_allowed <> old.short_selling_allowed or
    new.borrowing_allowed <> old.borrowing_allowed or
    new.effective_date is distinct from old.effective_date or
    new.version <> old.version
  ) then
    raise exception 'Cannot modify an ACTIVE mandate (id=%); create a new version instead', old.id;
  end if;
  return new;
end;
$$;

create trigger prevent_active_mandate_mutation
  before update on public.mandates
  for each row execute function public.prevent_active_mandate_mutation();

create function public.prevent_active_mandate_limit_mutation()
returns trigger
language plpgsql
as $$
declare
  mandate_status text;
begin
  select status into mandate_status from public.mandates where id = coalesce(new.mandate_id, old.mandate_id);
  if mandate_status = 'ACTIVE' then
    raise exception 'Cannot modify limits of an ACTIVE mandate; create a new mandate version instead';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger prevent_active_mandate_limit_mutation
  before insert or update or delete on public.mandate_limits
  for each row execute function public.prevent_active_mandate_limit_mutation();

create function public.prevent_active_protocol_mutation()
returns trigger
language plpgsql
as $$
begin
  if old.status = 'ACTIVE' and (
    new.content <> old.content or
    new.version <> old.version or
    new.effective_date is distinct from old.effective_date
  ) then
    raise exception 'Cannot modify an ACTIVE protocol (id=%); create a new version instead', old.id;
  end if;
  return new;
end;
$$;

create trigger prevent_active_protocol_mutation
  before update on public.protocols
  for each row execute function public.prevent_active_protocol_mutation();

-- 6. Audit events are append-only (spec rule 6): no role, including the
-- table owner acting through normal application flows, may update or
-- delete a row once written.
create function public.prevent_audit_event_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'audit_events is append-only: % is not permitted', tg_op;
end;
$$;

create trigger prevent_audit_event_update
  before update on public.audit_events
  for each row execute function public.prevent_audit_event_mutation();

create trigger prevent_audit_event_delete
  before delete on public.audit_events
  for each row execute function public.prevent_audit_event_mutation();

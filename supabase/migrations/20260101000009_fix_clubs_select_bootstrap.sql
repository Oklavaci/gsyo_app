-- createClub() does .insert(...).select().single(), and PostgREST enforces
-- the SELECT policy on the row an INSERT returns. The founding membership
-- row is only created in a follow-up statement, so at insert time no
-- membership exists yet and the creator can't see their own new club,
-- surfacing as "new row violates row-level security policy for table
-- clubs" even though the INSERT's own WITH CHECK passes. Mirror the
-- bootstrap escape hatch clubs_update and memberships_insert already use.
drop policy clubs_select on public.clubs;

create policy clubs_select on public.clubs for select
  using (public.is_club_member(id) or created_by = auth.uid());

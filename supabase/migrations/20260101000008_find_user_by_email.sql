-- Lets an authenticated user resolve another user's id by exact email, for
-- the club-invite flow — without exposing the broader users table to
-- strangers who aren't yet co-members (users_select RLS only allows seeing
-- your own profile or a fellow club member's).
create function public.find_user_id_by_email(p_email text)
returns uuid
language sql stable security definer set search_path = public
as $$
  select id from public.users where email = lower(p_email);
$$;

revoke all on function public.find_user_id_by_email(text) from public;
grant execute on function public.find_user_id_by_email(text) to authenticated;

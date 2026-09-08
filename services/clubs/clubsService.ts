import { supabase } from '../supabase/client';
import { logAuditEvent } from '../supabase/audit';
import { isDevMode } from '../../utils/devMode';
import * as dev from '../../dev/fixtures';
import type { ClubRow, ClubStatus, MembershipRow } from '../../types/database';

export interface MembershipWithUser extends MembershipRow {
  // Nullable: PostgREST returns null here (rather than dropping the row) when
  // the linked profile can't be resolved, e.g. RLS denies visibility or the
  // public.users row is missing.
  users: { id: string; full_name: string; email: string; avatar_url: string | null } | null;
}

export class ClubsServiceError extends Error {}

function requireData<T>(data: T | null, error: { message: string } | null, context: string): T {
  if (error) throw new ClubsServiceError(`${context}: ${error.message}`);
  if (data === null) throw new ClubsServiceError(`${context}: no data returned`);
  return data;
}

/** Clubs the current user has an active or invited membership in, newest first. */
export async function listMyClubs(userId: string): Promise<{ club: ClubRow; membership: MembershipRow }[]> {
  if (isDevMode) {
    const membership = dev.memberships.find((m) => m.user_id === dev.DEV_USER_ID);
    return membership ? [{ club: dev.club, membership }] : [];
  }

  const { data, error } = await supabase
    .from('memberships')
    .select('*, clubs(*)')
    .eq('user_id', userId)
    .in('status', ['ACTIVE', 'INVITED'])
    .order('created_at', { ascending: false });

  const rows = requireData(data, error, 'listMyClubs');
  return rows.map((row: any) => ({ club: row.clubs as ClubRow, membership: row as MembershipRow }));
}

/**
 * Resolves a user id by exact email for the invite flow, via a SECURITY
 * DEFINER RPC — direct SELECT on users is intentionally restricted to your
 * own profile and fellow club members (see migration 20260101000007_rls.sql),
 * so a stranger's email can't be looked up to reveal their name/profile.
 */
export async function findUserIdByEmail(email: string): Promise<string | null> {
  if (isDevMode) {
    const user = dev.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    return user?.id ?? null;
  }

  const { data, error } = await supabase.rpc('find_user_id_by_email', { p_email: email.trim().toLowerCase() });
  if (error) throw new ClubsServiceError(`findUserIdByEmail: ${error.message}`);
  return data ?? null;
}

export async function getClub(clubId: string): Promise<ClubRow> {
  if (isDevMode) return dev.club;

  const { data, error } = await supabase.from('clubs').select('*').eq('id', clubId).single();
  return requireData(data, error, 'getClub');
}

/** Unit balances for every active member — the input the ownership/distribution domain functions need. */
export async function getActiveMemberUnits(clubId: string): Promise<{ membershipId: string; units: string }[]> {
  if (isDevMode) {
    return dev.memberships.filter((m) => m.status === 'ACTIVE').map((m) => ({ membershipId: m.id, units: m.current_units }));
  }

  const { data, error } = await supabase
    .from('memberships')
    .select('id, current_units')
    .eq('club_id', clubId)
    .eq('status', 'ACTIVE');
  const rows = requireData(data, error, 'getActiveMemberUnits');
  return rows.map((r) => ({ membershipId: r.id, units: r.current_units }));
}

export async function listMembers(clubId: string): Promise<MembershipWithUser[]> {
  if (isDevMode) {
    return dev.memberships.map((m) => {
      const user = dev.users.find((u) => u.id === m.user_id)!;
      return { ...m, users: { id: user.id, full_name: user.full_name, email: user.email, avatar_url: user.avatar_url } };
    });
  }

  const { data, error } = await supabase
    .from('memberships')
    .select('*, users(id, full_name, email, avatar_url)')
    .eq('club_id', clubId)
    .order('join_date', { ascending: true });

  return requireData(data, error, 'listMembers') as unknown as MembershipWithUser[];
}

export interface CreateClubInput {
  name: string;
  description?: string;
  startDate: string; // ISO date
  createdByUserId: string;
}

/** Step 1 of onboarding: creates the DRAFT club and the creator's own admin membership. */
export async function createClub(input: CreateClubInput): Promise<ClubRow> {
  const { data: club, error: clubError } = await supabase
    .from('clubs')
    .insert({
      name: input.name,
      description: input.description ?? null,
      start_date: input.startDate,
      base_currency: 'TRY',
      status: 'DRAFT',
      created_by: input.createdByUserId,
    })
    .select('*')
    .single();

  const createdClub = requireData(club, clubError, 'createClub');

  const { error: membershipError } = await supabase.from('memberships').insert({
    club_id: createdClub.id,
    user_id: input.createdByUserId,
    role: 'MEMBER',
    is_admin: true,
    status: 'ACTIVE',
    join_date: input.startDate,
  });

  if (membershipError) {
    throw new ClubsServiceError(`createClub: failed to create founding membership: ${membershipError.message}`);
  }

  await logAuditEvent({
    clubId: createdClub.id,
    userId: input.createdByUserId,
    eventType: 'CLUB_CREATED',
    entityType: 'club',
    entityId: createdClub.id,
    eventData: { name: createdClub.name },
  });

  return createdClub;
}

export interface InviteMemberInput {
  clubId: string;
  invitedByUserId: string;
  userId: string;
  role?: 'MEMBER' | 'MANAGER';
  isAdmin?: boolean;
  joinDate: string;
}

export async function inviteMember(input: InviteMemberInput): Promise<MembershipRow> {
  // There is no separate "accept invitation" flow anywhere in this app —
  // an invited member's status must reach ACTIVE some other way, or they
  // can never satisfy owns_membership() (which requires status = 'ACTIVE'
  // exactly, not 'INVITED') and so can never record their own
  // contribution, vote, or approve a protocol. Matches the onboarding
  // wizard's own description: invited members "see this club next time
  // they sign in" — immediate access, not a pending state.
  const { data, error } = await supabase
    .from('memberships')
    .insert({
      club_id: input.clubId,
      user_id: input.userId,
      role: input.role ?? 'MEMBER',
      is_admin: input.isAdmin ?? false,
      status: 'ACTIVE',
      join_date: input.joinDate,
    })
    .select('*')
    .single();

  const membership = requireData(data, error, 'inviteMember');

  await logAuditEvent({
    clubId: input.clubId,
    userId: input.invitedByUserId,
    eventType: 'MEMBER_INVITED',
    entityType: 'membership',
    entityId: membership.id,
  });

  return membership;
}

export async function setClubStatus(clubId: string, status: ClubStatus, actingUserId: string): Promise<void> {
  const { error } = await supabase.from('clubs').update({ status }).eq('id', clubId);
  if (error) throw new ClubsServiceError(`setClubStatus: ${error.message}`);

  await logAuditEvent({
    clubId,
    userId: actingUserId,
    eventType: `CLUB_STATUS_${status}`,
    entityType: 'club',
    entityId: clubId,
  });
}

export async function setManager(clubId: string, membershipId: string, actingUserId: string): Promise<void> {
  // MVP: only one active MANAGER per club (enforced by a unique partial index too).
  const { error: demoteError } = await supabase
    .from('memberships')
    .update({ role: 'MEMBER' })
    .eq('club_id', clubId)
    .eq('role', 'MANAGER');
  if (demoteError) throw new ClubsServiceError(`setManager (demote): ${demoteError.message}`);

  const { error: promoteError } = await supabase
    .from('memberships')
    .update({ role: 'MANAGER' })
    .eq('id', membershipId);
  if (promoteError) throw new ClubsServiceError(`setManager (promote): ${promoteError.message}`);

  await logAuditEvent({
    clubId,
    userId: actingUserId,
    eventType: 'MANAGER_ASSIGNED',
    entityType: 'membership',
    entityId: membershipId,
  });
}

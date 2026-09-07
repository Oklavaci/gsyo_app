import { supabase } from '../supabase/client';
import { logAuditEvent } from '../supabase/audit';
import type {
  AuditEventRow,
  DecisionRow,
  DecisionType,
  MeetingRow,
  ProtocolApprovalRow,
  ProtocolRow,
  VoteRow,
  VoteValue,
} from '../../types/database';

export class GovernanceServiceError extends Error {}

function requireData<T>(data: T | null, error: { message: string } | null, context: string): T {
  if (error) throw new GovernanceServiceError(`${context}: ${error.message}`);
  if (data === null) throw new GovernanceServiceError(`${context}: no data returned`);
  return data;
}

export async function listMeetings(clubId: string): Promise<MeetingRow[]> {
  const { data, error } = await supabase
    .from('meetings')
    .select('*')
    .eq('club_id', clubId)
    .order('meeting_date', { ascending: false });
  return requireData(data, error, 'listMeetings');
}

export async function scheduleMeeting(params: {
  clubId: string;
  title: string;
  meetingDate: string;
  createdByUserId: string;
}): Promise<MeetingRow> {
  const { data, error } = await supabase
    .from('meetings')
    .insert({ club_id: params.clubId, title: params.title, meeting_date: params.meetingDate, created_by: params.createdByUserId })
    .select('*')
    .single();
  const meeting = requireData(data, error, 'scheduleMeeting');
  await logAuditEvent({ clubId: params.clubId, userId: params.createdByUserId, eventType: 'MEETING_SCHEDULED', entityType: 'meeting', entityId: meeting.id });
  return meeting;
}

export async function listDecisions(clubId: string): Promise<DecisionRow[]> {
  const { data, error } = await supabase.from('decisions').select('*').eq('club_id', clubId).order('created_at', { ascending: false });
  return requireData(data, error, 'listDecisions');
}

export async function listVotes(decisionId: string): Promise<VoteRow[]> {
  const { data, error } = await supabase.from('votes').select('*').eq('decision_id', decisionId);
  return requireData(data, error, 'listVotes');
}

export async function createDecision(params: {
  clubId: string;
  meetingId?: string;
  title: string;
  description?: string;
  decisionType: DecisionType;
  requiredApprovalPercentage: number;
  createdByUserId: string;
}): Promise<DecisionRow> {
  const { data, error } = await supabase
    .from('decisions')
    .insert({
      club_id: params.clubId,
      meeting_id: params.meetingId ?? null,
      title: params.title,
      description: params.description ?? null,
      decision_type: params.decisionType,
      required_approval_percentage: params.requiredApprovalPercentage,
      created_by: params.createdByUserId,
    })
    .select('*')
    .single();
  const decision = requireData(data, error, 'createDecision');
  await logAuditEvent({ clubId: params.clubId, userId: params.createdByUserId, eventType: 'DECISION_CREATED', entityType: 'decision', entityId: decision.id });
  return decision;
}

export async function castVote(params: {
  clubId: string;
  decisionId: string;
  memberId: string;
  vote: VoteValue;
  votingUserId: string;
}): Promise<VoteRow> {
  const { data, error } = await supabase
    .from('votes')
    .upsert({ decision_id: params.decisionId, member_id: params.memberId, vote: params.vote, voted_at: new Date().toISOString() }, { onConflict: 'decision_id,member_id' })
    .select('*')
    .single();
  const vote = requireData(data, error, 'castVote');
  await logAuditEvent({ clubId: params.clubId, userId: params.votingUserId, eventType: 'VOTE_CAST', entityType: 'decision', entityId: params.decisionId, eventData: { vote: params.vote } });
  return vote;
}

export async function updateDecisionStatus(params: {
  clubId: string;
  decisionId: string;
  status: 'APPROVED' | 'REJECTED';
  actingUserId: string;
}): Promise<void> {
  const { error } = await supabase.from('decisions').update({ status: params.status }).eq('id', params.decisionId);
  if (error) throw new GovernanceServiceError(`updateDecisionStatus: ${error.message}`);
  await logAuditEvent({ clubId: params.clubId, userId: params.actingUserId, eventType: `DECISION_${params.status}`, entityType: 'decision', entityId: params.decisionId });
}

export async function listProtocols(clubId: string): Promise<ProtocolRow[]> {
  const { data, error } = await supabase.from('protocols').select('*').eq('club_id', clubId).order('created_at', { ascending: false });
  return requireData(data, error, 'listProtocols');
}

export async function listProtocolApprovals(protocolId: string): Promise<ProtocolApprovalRow[]> {
  const { data, error } = await supabase.from('protocol_approvals').select('*').eq('protocol_id', protocolId);
  return requireData(data, error, 'listProtocolApprovals');
}

export async function createProtocolVersion(params: {
  clubId: string;
  version: string;
  content: string;
  createdByUserId: string;
}): Promise<ProtocolRow> {
  const { data, error } = await supabase
    .from('protocols')
    .insert({ club_id: params.clubId, version: params.version, content: params.content, created_by: params.createdByUserId })
    .select('*')
    .single();
  const protocol = requireData(data, error, 'createProtocolVersion');
  await logAuditEvent({ clubId: params.clubId, userId: params.createdByUserId, eventType: 'PROTOCOL_VERSION_CREATED', entityType: 'protocol', entityId: protocol.id });
  return protocol;
}

export async function approveProtocol(params: {
  clubId: string;
  protocolId: string;
  memberId: string;
  approvingUserId: string;
}): Promise<ProtocolApprovalRow> {
  const { data, error } = await supabase
    .from('protocol_approvals')
    .upsert({ protocol_id: params.protocolId, member_id: params.memberId, approved: true, approved_at: new Date().toISOString() }, { onConflict: 'protocol_id,member_id' })
    .select('*')
    .single();
  const approval = requireData(data, error, 'approveProtocol');
  await logAuditEvent({ clubId: params.clubId, userId: params.approvingUserId, eventType: 'PROTOCOL_APPROVED', entityType: 'protocol', entityId: params.protocolId });
  return approval;
}

export async function activateProtocol(params: { clubId: string; protocolId: string; effectiveDate: string; actingUserId: string }): Promise<void> {
  const { error: archiveError } = await supabase.from('protocols').update({ status: 'ARCHIVED' }).eq('club_id', params.clubId).eq('status', 'ACTIVE');
  if (archiveError) throw new GovernanceServiceError(`activateProtocol (archive): ${archiveError.message}`);

  const { error } = await supabase.from('protocols').update({ status: 'ACTIVE', effective_date: params.effectiveDate }).eq('id', params.protocolId);
  if (error) throw new GovernanceServiceError(`activateProtocol: ${error.message}`);

  await logAuditEvent({ clubId: params.clubId, userId: params.actingUserId, eventType: 'PROTOCOL_ACTIVATED', entityType: 'protocol', entityId: params.protocolId });
}

export async function listAuditEvents(clubId: string, limit = 100): Promise<AuditEventRow[]> {
  const { data, error } = await supabase
    .from('audit_events')
    .select('*')
    .eq('club_id', clubId)
    .order('created_at', { ascending: false })
    .limit(limit);
  return requireData(data, error, 'listAuditEvents');
}

import { supabase } from './client';
import { isDevMode } from '../../utils/devMode';
import * as dev from '../../dev/fixtures';

/**
 * Records an audit event. audit_events is append-only at the database level
 * (triggers reject UPDATE/DELETE regardless of caller), so this is the only
 * write path that should ever touch that table.
 */
export async function logAuditEvent(params: {
  clubId: string;
  userId: string | null;
  eventType: string;
  entityType: string;
  entityId?: string | null;
  eventData?: Record<string, unknown>;
}): Promise<void> {
  if (isDevMode) {
    dev.auditEvents.unshift({
      id: dev.genId('dev-audit'),
      club_id: params.clubId,
      user_id: params.userId,
      event_type: params.eventType,
      entity_type: params.entityType,
      entity_id: params.entityId ?? null,
      event_data: params.eventData ?? {},
      created_at: new Date().toISOString(),
    });
    return;
  }

  const { error } = await supabase.from('audit_events').insert({
    club_id: params.clubId,
    user_id: params.userId,
    event_type: params.eventType,
    entity_type: params.entityType,
    entity_id: params.entityId ?? null,
    event_data: params.eventData ?? {},
  });

  if (error) {
    // Audit logging failures must be visible, not swallowed (spec rule 12).
    throw new Error(`Failed to record audit event (${params.eventType}): ${error.message}`);
  }
}

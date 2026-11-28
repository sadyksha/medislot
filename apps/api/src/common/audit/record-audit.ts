import { EntityManager } from 'typeorm';
import { AuthUser } from '../auth/auth-user.interface';
import { AuditLog } from '../../database/entities/audit-log.entity';

export interface AuditEntry {
  clinicId: string | null;
  actor: AuthUser | null;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
}

/**
 * Writes one audit_logs row. Pass the transaction's EntityManager so the audit row commits
 * or rolls back together with the change it describes.
 */
export async function recordAudit(manager: EntityManager, entry: AuditEntry): Promise<void> {
  await manager.save(
    manager.create(AuditLog, {
      clinicId: entry.clinicId,
      actorUserId: entry.actor?.id ?? null,
      actorRole: entry.actor?.role ?? 'system',
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      metadata: entry.metadata ?? null,
      ipAddress: entry.ipAddress ?? null,
    }),
  );
}

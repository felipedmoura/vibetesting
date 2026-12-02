import type { LogAction } from '@vibetesting/contracts';
import type { Database } from '../database.ts';
import type { AuditEntry } from '../entities.ts';

interface AuditRow extends Record<string, unknown> {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  old_value: string | null;
  new_value: string | null;
  context: string | null;
  created_at: string;
}

function parseJson(value: string | null): unknown {
  return value === null ? null : JSON.parse(value);
}

function toJson(value: unknown): string | null {
  return value === null || value === undefined ? null : JSON.stringify(value);
}

/** Append-only: the table rejects updates (trigger) and this class exposes no delete. */
export class AuditLogRepository {
  constructor(private readonly database: Database) {}

  insert(entry: AuditEntry): void {
    this.database.run(
      `INSERT INTO audit_log (id, action, entity_type, entity_id, old_value, new_value, context, created_at)
       VALUES (:id, :action, :entityType, :entityId, :oldValue, :newValue, :context, :createdAt)`,
      {
        id: entry.id,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        oldValue: toJson(entry.oldValue),
        newValue: toJson(entry.newValue),
        context: toJson(entry.context),
        createdAt: entry.createdAt,
      },
    );
  }

  listByEntity(entityType: string, entityId: string): AuditEntry[] {
    return this.database
      .all<AuditRow>(
        `SELECT * FROM audit_log WHERE entity_type = :entityType AND entity_id = :entityId
         ORDER BY created_at ASC, rowid ASC`,
        { entityType, entityId },
      )
      .map((row) => ({
        id: row.id,
        action: row.action as LogAction,
        entityType: row.entity_type,
        entityId: row.entity_id,
        oldValue: parseJson(row.old_value),
        newValue: parseJson(row.new_value),
        context: parseJson(row.context) as Record<string, unknown> | null,
        createdAt: row.created_at,
      }));
  }
}

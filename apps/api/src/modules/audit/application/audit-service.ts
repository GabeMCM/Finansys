import { sql } from "drizzle-orm";
import type { TenantTransaction } from "../../../shared/application/unit-of-work.ts";
import type { AppDatabase } from "../../../shared/db/client.ts";
import { generateUuidV7 } from "../../../shared/domain/entity-id.ts";
import { auditLogs } from "../infrastructure/schema.ts";

export interface AuditRecordInput {
  contextId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  beforeState?: Record<string, unknown> | null;
  afterState?: Record<string, unknown> | null;
  metadata?: Record<string, unknown>;
}

export interface SecurityAuditInput {
  organizationId?: string | null;
  contextId?: string | null;
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * Append-only Audit Service (RF-009, RNF-004).
 */
export class AuditService {
  constructor(private readonly db: AppDatabase) {}

  async log(tx: TenantTransaction, input: AuditRecordInput): Promise<void> {
    await tx.db.insert(auditLogs).values({
      id: generateUuidV7(),
      organizationId: tx.organizationId,
      contextId: input.contextId ?? null,
      actorUserId: tx.userId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      beforeState: input.beforeState ?? null,
      afterState: input.afterState ?? null,
      metadata: input.metadata ?? {},
    });
  }

  /**
   * Records security anomalies (e.g., cross-tenant header mismatch, IDOR probe, failed login)
   * directly on the root pool via the controlled SECURITY DEFINER function so the audit record
   * persists even when the business transaction rolls back due to 401/403/404.
   */
  async recordSecurityEvent(params: SecurityAuditInput): Promise<void> {
    const id = generateUuidV7();
    const metadataJson = JSON.stringify(params.metadata ?? {});
    await this.db.execute(
      sql`SELECT record_security_audit_log(
        ${id}::uuid,
        ${params.organizationId ?? null}::uuid,
        ${params.contextId ?? null}::uuid,
        ${params.actorUserId ?? null}::uuid,
        ${params.action},
        ${params.entityType},
        ${params.entityId ?? null},
        ${metadataJson}::jsonb
      )`,
    );
  }
}

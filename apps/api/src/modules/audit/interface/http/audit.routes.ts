import { AuditLogQuerySchema } from "@finance/contracts";
import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { Hono } from "hono";
import type { AuthorizationService } from "../../../../shared/application/authorization.ts";
import type { UnitOfWork } from "../../../../shared/application/unit-of-work.ts";
import { requireAuth } from "../../../../shared/http/auth-middleware.ts";
import { jsonPaginated } from "../../../../shared/http/envelope.ts";
import type { AppEnv } from "../../../../shared/http/types.ts";
import { parseQuery } from "../../../../shared/http/validate.ts";
import { auditLogs } from "../../infrastructure/schema.ts";

export function createAuditRoutes(
  uow: UnitOfWork,
  authz: AuthorizationService,
): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.get("/audit-logs", async (c) => {
    const auth = requireAuth(c);
    const query = parseQuery(c, AuditLogQuerySchema);

    const result = await uow.withTenant(
      auth.organizationId,
      auth.userId,
      async (tx) => {
        await authz.requireOrgPermission(tx, "audit:read");

        const conditions = [eq(auditLogs.organizationId, tx.organizationId)];
        if (query.contextId) {
          conditions.push(eq(auditLogs.contextId, query.contextId));
        }
        if (query.entityType) {
          conditions.push(eq(auditLogs.entityType, query.entityType));
        }
        if (query.action) conditions.push(eq(auditLogs.action, query.action));
        if (query.actorUserId) {
          conditions.push(eq(auditLogs.actorUserId, query.actorUserId));
        }
        if (query.from) {
          conditions.push(
            gte(auditLogs.occurredAt, new Date(`${query.from}T00:00:00.000Z`)),
          );
        }
        if (query.to) {
          conditions.push(
            lte(auditLogs.occurredAt, new Date(`${query.to}T23:59:59.999Z`)),
          );
        }

        const whereClause = and(...conditions);
        const offset = (query.page - 1) * query.pageSize;

        const [rows, countRows] = await Promise.all([
          tx.db
            .select()
            .from(auditLogs)
            .where(whereClause)
            .orderBy(desc(auditLogs.occurredAt))
            .limit(query.pageSize)
            .offset(offset),
          tx.db
            .select({ count: sql<number>`count(*)::int` })
            .from(auditLogs)
            .where(whereClause),
        ]);

        const totalItems = countRows[0]?.count ?? 0;
        const totalPages = totalItems === 0
          ? 0
          : Math.ceil(totalItems / query.pageSize);

        return {
          items: rows.map((row) => ({
            id: row.id,
            organizationId: row.organizationId,
            contextId: row.contextId,
            actorUserId: row.actorUserId,
            action: row.action,
            entityType: row.entityType,
            entityId: row.entityId,
            beforeState: row.beforeState,
            afterState: row.afterState,
            metadata: row.metadata,
            occurredAt: row.occurredAt.toISOString(),
          })),
          pagination: {
            page: query.page,
            pageSize: query.pageSize,
            totalItems,
            totalPages,
          },
        };
      },
    );

    return jsonPaginated(c, result.items, result.pagination);
  });

  return router;
}

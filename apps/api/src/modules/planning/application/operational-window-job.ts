import { CivilDate, computeOperationalWindowEnd } from "@finance/money";
import { and, eq, inArray, lte } from "drizzle-orm";
import type { AuthorizationService } from "../../../shared/application/authorization.ts";
import type {
  TenantTransaction,
  UnitOfWork,
} from "../../../shared/application/unit-of-work.ts";
import {
  OPERATIONAL_WINDOW_LOCK_ID,
  tryRunWithAdvisoryLock,
} from "../../../shared/db/advisory-lock.ts";
import { createDbConnection } from "../../../shared/db/client.ts";
import { type ClockPort, SystemClock } from "../../../shared/domain/clock.ts";
import {
  DomainInvariantError,
  ResourceNotFoundError,
} from "../../../shared/domain/errors.ts";
import type { AuditService } from "../../audit/application/audit-service.ts";
import { organizations } from "../../identity/infrastructure/schema.ts";
import { financialEntries } from "../../ledger/infrastructure/schema.ts";
import { financialContexts } from "../../organization/infrastructure/schema.ts";

/**
 * Idempotent Operational Window Promoter (ADR-007, PD-03).
 * Promotes PLANNED occurrences/installments to PENDING when due_date <= operationalWindowEnd.
 */
export class OperationalWindowService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly authz: AuthorizationService,
    private readonly audit: AuditService,
    private readonly clock: ClockPort = new SystemClock(),
  ) {}

  async promoteWindowInTx(
    tx: TenantTransaction,
    contextId: string,
    asOfDate?: string,
  ): Promise<{ promotedCount: number; windowEnd: string }> {
    const [ctxRows, orgRows] = await Promise.all([
      tx.db
        .select({ timezone: financialContexts.timezone })
        .from(financialContexts)
        .where(
          and(
            eq(financialContexts.id, contextId),
            eq(financialContexts.organizationId, tx.organizationId),
          ),
        )
        .limit(1),
      tx.db
        .select({ committedHorizonMode: organizations.committedHorizonMode })
        .from(organizations)
        .where(eq(organizations.id, tx.organizationId))
        .limit(1),
    ]);

    const today = asOfDate
      ? CivilDate.parse(asOfDate)
      : this.clock.today(ctxRows[0]?.timezone ?? "America/Sao_Paulo");
    const mode = (orgRows[0]?.committedHorizonMode ?? "END_OF_MONTH") as
      | "END_OF_MONTH"
      | "NEXT_30_DAYS";
    const windowEnd = computeOperationalWindowEnd(today, mode).toString();

    const promoted = await tx.db
      .update(financialEntries)
      .set({ status: "PENDING", updatedAt: new Date() })
      .where(
        and(
          eq(financialEntries.organizationId, tx.organizationId),
          eq(financialEntries.contextId, contextId),
          eq(financialEntries.status, "PLANNED"),
          inArray(financialEntries.originType, ["RECURRENCE", "COMMITMENT"]),
          lte(financialEntries.dueDate, windowEnd),
        ),
      )
      .returning({ id: financialEntries.id });

    return { promotedCount: promoted.length, windowEnd };
  }

  async promoteWindow(
    organizationId: string,
    userId: string,
    contextId: string,
    asOfDate?: string,
  ): Promise<{ promotedCount: number; windowEnd: string }> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const sec = await this.authz.loadSecurityContext(tx);
      if (sec.role !== "OWNER") {
        try {
          await this.authz.requireContextPermission(
            tx,
            contextId,
            "recurrence:manage",
          );
        } catch {
          await this.authz.requireContextPermission(
            tx,
            contextId,
            "entry:create",
          );
        }
      }

      const res = await this.promoteWindowInTx(tx, contextId, asOfDate);
      if (res.promotedCount > 0) {
        await this.audit.log(tx, {
          contextId,
          action: "OPERATIONAL_WINDOW_PROMOTED",
          entityType: "financial_context",
          entityId: contextId,
          metadata: res,
        });
      }
      return res;
    });
  }

  async confirmEntryPending(
    organizationId: string,
    userId: string,
    entryId: string,
  ): Promise<{ entryId: string; status: "PENDING" }> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const rows = await tx.db
        .select()
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.id, entryId),
            eq(financialEntries.organizationId, tx.organizationId),
          ),
        )
        .for("update");

      const entry = rows[0];
      if (!entry) {
        await this.audit.recordSecurityEvent({
          organizationId: tx.organizationId,
          actorUserId: tx.userId,
          action: "ANOMALOUS_RESOURCE_ACCESS",
          entityType: "financial_entry",
          entityId: entryId,
        });
        throw new ResourceNotFoundError("Ocorrência não encontrada.");
      }

      const sec = await this.authz.loadSecurityContext(tx);
      if (sec.role !== "OWNER") {
        try {
          await this.authz.requireContextPermission(
            tx,
            entry.contextId,
            "recurrence:manage",
          );
        } catch {
          await this.authz.requireContextPermission(
            tx,
            entry.contextId,
            "entry:create",
          );
        }
      }

      if (entry.status !== "PLANNED") {
        throw new DomainInvariantError(
          "Apenas ocorrências previstas podem ser confirmadas como pendentes.",
        );
      }

      await tx.db
        .update(financialEntries)
        .set({ status: "PENDING", updatedAt: new Date() })
        .where(eq(financialEntries.id, entryId));

      await this.audit.log(tx, {
        contextId: entry.contextId,
        action: "OCCURRENCE_CONFIRMED_PENDING",
        entityType: "financial_entry",
        entityId: entryId,
        beforeState: { status: "PLANNED" },
        afterState: { status: "PENDING" },
      });

      return { entryId, status: "PENDING" };
    });
  }

  /**
   * Executes a daily idempotent sweep across all active organizations/contexts
   * when an admin lookup connection string is configured (ADR-007, PD-03).
   */
  async runDailySweep(
    adminDatabaseUrl?: string,
  ): Promise<{
    contextsProcessed: number;
    promotedCount: number;
    skippedDueToLock?: boolean;
  }> {
    if (!adminDatabaseUrl) {
      return { contextsProcessed: 0, promotedCount: 0 };
    }

    const lockResult = await tryRunWithAdvisoryLock(
      adminDatabaseUrl,
      OPERATIONAL_WINDOW_LOCK_ID,
      async () => {
        const adminConn = createDbConnection(adminDatabaseUrl, { max: 1 });
        let contextsProcessed = 0;
        let totalPromoted = 0;

        try {
          const activeContexts = await adminConn.sql<
            Array<{
              organization_id: string;
              owner_user_id: string;
              context_id: string;
            }>
          >`
            SELECT o.id AS organization_id, o.owner_user_id, fc.id AS context_id
            FROM financial_contexts fc
            INNER JOIN organizations o ON o.id = fc.organization_id
            WHERE o.status = 'ACTIVE' AND fc.status = 'ACTIVE'
          `;

          for (const row of activeContexts) {
            await this.uow.withTenant(
              row.organization_id,
              row.owner_user_id,
              async (tx) => {
                const res = await this.promoteWindowInTx(tx, row.context_id);
                contextsProcessed += 1;
                totalPromoted += res.promotedCount;
                if (res.promotedCount > 0) {
                  await this.audit.log(tx, {
                    contextId: row.context_id,
                    action: "OPERATIONAL_WINDOW_PROMOTED",
                    entityType: "financial_context",
                    entityId: row.context_id,
                    metadata: { ...res, source: "DAILY_SCHEDULER" },
                  });
                }
              },
            );
          }

          return { contextsProcessed, promotedCount: totalPromoted };
        } finally {
          await adminConn.close();
        }
      },
    );

    if (!lockResult.acquired) {
      return { contextsProcessed: 0, promotedCount: 0, skippedDueToLock: true };
    }

    return lockResult.result;
  }
}

/**
 * Starts the daily operational window scheduler and returns a handle to stop it cleanly.
 */
export function startDailyOperationalWindowScheduler(
  service: OperationalWindowService,
  options: {
    adminDatabaseUrl?: string;
    intervalMs?: number;
    runImmediately?: boolean;
  } = {},
): { stop: () => void } {
  const intervalMs = options.intervalMs ?? 24 * 60 * 60 * 1000;
  let stopped = false;

  const executeSweep = async () => {
    if (stopped) return;
    try {
      const res = await service.runDailySweep(options.adminDatabaseUrl);
      if (res.promotedCount > 0) {
        console.log(
          `[PlanningJob] Janela operacional promovida: ${res.promotedCount} ocorrência(s) em ${res.contextsProcessed} contexto(s).`,
        );
      }
    } catch (err) {
      console.error("[PlanningJob] Falha ao promover janela operacional:", err);
    }
  };

  if (options.runImmediately !== false) {
    void executeSweep();
  }

  const timerId = setInterval(() => {
    void executeSweep();
  }, intervalMs);

  return {
    stop() {
      stopped = true;
      clearInterval(timerId);
    },
  };
}

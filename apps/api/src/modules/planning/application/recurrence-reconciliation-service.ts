import type { ReconcileRecurrencesResponse } from "@finance/contracts";
import { CivilDate } from "@finance/money";
import { and, asc, eq, ne } from "drizzle-orm";
import type { AuthorizationService } from "../../../shared/application/authorization.ts";
import type {
  TenantTransaction,
  UnitOfWork,
} from "../../../shared/application/unit-of-work.ts";
import {
  RECURRENCE_RECONCILIATION_LOCK_ID,
  tryRunWithAdvisoryLock,
} from "../../../shared/db/advisory-lock.ts";
import { createDbConnection } from "../../../shared/db/client.ts";
import { type ClockPort, SystemClock } from "../../../shared/domain/clock.ts";
import { ResourceNotFoundError } from "../../../shared/domain/errors.ts";
import type { AuditService } from "../../audit/application/audit-service.ts";
import { organizations } from "../../identity/infrastructure/schema.ts";
import {
  findSubcategoryMonthConflictInTx,
  loadSubcategoryMultipleAllowedInTx,
} from "../../ledger/application/subcategory-uniqueness.ts";
import { financialEntries } from "../../ledger/infrastructure/schema.ts";
import { financialContexts } from "../../organization/infrastructure/schema.ts";
import {
  type IgnoredOccurrenceRef,
  planOccurrencesForRange,
  shouldSkipSlotDueToIgnoredOccurrence,
} from "../domain/recurrence-calculator.ts";
import { annualCycles, recurrenceRules } from "../infrastructure/schema.ts";
import {
  type RecurrenceService,
  ruleRowToCalendarSpec,
} from "./recurrence-service.ts";

export interface ReconcileAllContextsResult
  extends ReconcileRecurrencesResponse {
  readonly contextsProcessed: number;
  readonly skippedDueToLock?: boolean;
}

/**
 * Idempotent Recurrence Materialization Reconciler (BUG-01 / RF-136 / ADR-042).
 * Materializes missing occurrences of ACTIVE recurrence rules into ACTIVE annual cycles
 * without duplicating existing occurrences, resurrecting CANCELLED ones, or touching CLOSED cycles.
 */
export class RecurrenceReconciliationService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly authz: AuthorizationService,
    private readonly audit: AuditService,
    private readonly recurrenceService: RecurrenceService,
    private readonly clock: ClockPort = new SystemClock(),
  ) {}

  async reconcileContextInTx(
    tx: TenantTransaction,
    contextId: string,
    options?: { ruleId?: string; dryRun?: boolean },
  ): Promise<ReconcileRecurrencesResponse> {
    const conds = [
      eq(recurrenceRules.organizationId, tx.organizationId),
      eq(recurrenceRules.contextId, contextId),
      eq(recurrenceRules.status, "ACTIVE"),
      ne(recurrenceRules.entryKind, "PLANNED_RESERVE"),
    ];
    if (options?.ruleId) {
      conds.push(eq(recurrenceRules.id, options.ruleId));
    }

    const rules = await tx.db
      .select()
      .from(recurrenceRules)
      .where(and(...conds));

    const orderedRules = [...rules].sort((a, b) => {
      const rank = (r: typeof recurrenceRules.$inferSelect) =>
        r.entryKind === "INCOME"
          ? 0
          : r.amountMode === "PERCENTAGE_OF_REVENUE"
          ? 2
          : 1;
      return rank(a) - rank(b);
    });

    if (orderedRules.length === 0) {
      return {
        processedRulesCount: 0,
        generatedCount: 0,
        skippedExistingCount: 0,
      };
    }

    if (options?.dryRun) {
      return await this.simulateDryRunInTx(tx, contextId, orderedRules);
    }

    let generatedCount = 0;
    let skippedExistingCount = 0;
    const ruleIdsAffected: string[] = [];

    for (const rule of orderedRules) {
      const res = await this.recurrenceService.generateForActiveCyclesInTx(
        tx,
        rule,
      );
      generatedCount += res.generatedCount;
      skippedExistingCount += res.skippedExistingCount;
      if (res.generatedCount > 0) {
        ruleIdsAffected.push(rule.id);
      }
    }

    if (generatedCount > 0) {
      await this.audit.log(tx, {
        contextId,
        action: "RECURRENCE_ACTIVE_RECONCILED",
        entityType: "financial_context",
        entityId: contextId,
        metadata: {
          processedRulesCount: orderedRules.length,
          generatedCount,
          skippedExistingCount,
          ruleIdsAffected,
        },
      });
    }

    return {
      processedRulesCount: orderedRules.length,
      generatedCount,
      skippedExistingCount,
    };
  }

  async reconcileContext(
    organizationId: string,
    userId: string,
    contextId: string,
    options?: { ruleId?: string; dryRun?: boolean },
  ): Promise<ReconcileRecurrencesResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(
        tx,
        contextId,
        "recurrence:manage",
      );
      const ctxRows = await tx.db
        .select({ id: financialContexts.id })
        .from(financialContexts)
        .where(
          and(
            eq(financialContexts.id, contextId),
            eq(financialContexts.organizationId, tx.organizationId),
          ),
        )
        .limit(1);
      if (!ctxRows[0]) {
        throw new ResourceNotFoundError("Contexto financeiro não encontrado.");
      }

      return await this.reconcileContextInTx(tx, contextId, options);
    });
  }

  async reconcileAllActiveContexts(
    adminDatabaseUrl?: string,
    options?: { contextId?: string; ruleId?: string; dryRun?: boolean },
  ): Promise<ReconcileAllContextsResult> {
    if (!adminDatabaseUrl) {
      return {
        contextsProcessed: 0,
        processedRulesCount: 0,
        generatedCount: 0,
        skippedExistingCount: 0,
      };
    }

    const lockResult = await tryRunWithAdvisoryLock(
      adminDatabaseUrl,
      RECURRENCE_RECONCILIATION_LOCK_ID,
      async () => {
        const adminConn = createDbConnection(adminDatabaseUrl, { max: 1 });
        let contextsProcessed = 0;
        let processedRulesCount = 0;
        let generatedCount = 0;
        let skippedExistingCount = 0;

        try {
          const filterContextId = options?.contextId ?? null;
          const filterRuleId = options?.ruleId ?? null;

          const activeContexts = await adminConn.sql<
            Array<{
              organization_id: string;
              owner_user_id: string;
              context_id: string;
            }>
          >`
            SELECT DISTINCT o.id AS organization_id, o.owner_user_id, fc.id AS context_id
            FROM financial_contexts fc
            INNER JOIN organizations o ON o.id = fc.organization_id
            WHERE o.status = 'ACTIVE'
              AND fc.status = 'ACTIVE'
              AND (${filterContextId}::uuid IS NULL OR fc.id = ${filterContextId}::uuid)
              AND EXISTS (
                SELECT 1
                FROM recurrence_rules rr
                WHERE rr.organization_id = o.id
                  AND rr.context_id = fc.id
                  AND rr.status = 'ACTIVE'
                  AND rr.entry_kind <> 'PLANNED_RESERVE'
                  AND (${filterRuleId}::uuid IS NULL OR rr.id = ${filterRuleId}::uuid)
              )
          `;

          for (const row of activeContexts) {
            const res = await this.uow.withTenant(
              row.organization_id,
              row.owner_user_id,
              async (tx) =>
                await this.reconcileContextInTx(tx, row.context_id, {
                  ruleId: options?.ruleId,
                  dryRun: options?.dryRun,
                }),
            );
            contextsProcessed += 1;
            processedRulesCount += res.processedRulesCount;
            generatedCount += res.generatedCount;
            skippedExistingCount += res.skippedExistingCount;
          }

          return {
            contextsProcessed,
            processedRulesCount,
            generatedCount,
            skippedExistingCount,
          };
        } finally {
          await adminConn.close();
        }
      },
    );

    if (!lockResult.acquired) {
      return {
        contextsProcessed: 0,
        processedRulesCount: 0,
        generatedCount: 0,
        skippedExistingCount: 0,
        skippedDueToLock: true,
      };
    }

    return lockResult.result;
  }

  private async simulateDryRunInTx(
    tx: TenantTransaction,
    contextId: string,
    orderedRules: readonly (typeof recurrenceRules.$inferSelect)[],
  ): Promise<ReconcileRecurrencesResponse> {
    const [ctxRows, orgRows, cycleRows] = await Promise.all([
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
      tx.db
        .select()
        .from(annualCycles)
        .where(
          and(
            eq(annualCycles.organizationId, tx.organizationId),
            eq(annualCycles.contextId, contextId),
          ),
        )
        .orderBy(asc(annualCycles.year)),
    ]);

    const today = this.clock.today(ctxRows[0]?.timezone ?? "America/Sao_Paulo");
    const horizonMode = (orgRows[0]?.committedHorizonMode ?? "END_OF_MONTH") as
      | "END_OF_MONTH"
      | "NEXT_30_DAYS";
    const cycleByYear = new Map(cycleRows.map((c) => [c.year, c]));
    const activeCycles = cycleRows.filter((c) => c.status === "ACTIVE");

    let generatedCount = 0;
    let skippedExistingCount = 0;

    for (const rule of orderedRules) {
      if (!rule.categoryId) continue;

      const ranges = activeCycles.length > 0
        ? activeCycles.map((c) => ({
          start: CivilDate.parse(c.startDate),
          end: CivilDate.parse(c.endDate),
        }))
        : [{
          start: CivilDate.fromParts(Number(rule.startDate.slice(0, 4)), 1, 1),
          end: CivilDate.fromParts(Number(rule.startDate.slice(0, 4)), 12, 31),
        }];

      const existingRows = await tx.db
        .select({
          key: financialEntries.recurrenceOccurrenceKey,
          status: financialEntries.status,
          competenceDate: financialEntries.competenceDate,
          dueDate: financialEntries.dueDate,
        })
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            eq(financialEntries.recurrenceRuleId, rule.id),
          ),
        );
      const existingKeys = new Set(
        existingRows.map((r) => r.key).filter((k): k is string => Boolean(k)),
      );
      const ignoredOccurrences: IgnoredOccurrenceRef[] = existingRows
        .filter((r) => r.status === "IGNORED")
        .map((r) => ({
          occurrenceKey: r.key ?? null,
          competenceDate: r.competenceDate,
          dueDate: r.dueDate,
        }));

      const allowMultiple = rule.subcategoryId
        ? await loadSubcategoryMultipleAllowedInTx(tx, rule.subcategoryId)
        : true;

      for (const r of ranges) {
        const plannedSlots = planOccurrencesForRange({
          spec: ruleRowToCalendarSpec(rule),
          rangeStart: r.start,
          rangeEnd: r.end,
          todayInContextTz: today,
          committedHorizonMode: horizonMode,
        });
        const writableSlots = plannedSlots.filter((slot) => {
          const yr = Number(slot.competenceDate.slice(0, 4));
          return cycleByYear.get(yr)?.status !== "CLOSED";
        });
        if (writableSlots.length === 0) continue;

        const seenMonthsInBatch = new Set<string>();
        const occupiedMonths = new Set<string>();
        if (
          rule.subcategoryId &&
          !allowMultiple &&
          (rule.entryKind === "INCOME" || rule.entryKind === "EXPENSE")
        ) {
          const uniqueMonths = [
            ...new Set(writableSlots.map((s) => s.competenceDate.slice(0, 7))),
          ];
          for (const ym of uniqueMonths) {
            const conflict = await findSubcategoryMonthConflictInTx(tx, {
              contextId: rule.contextId,
              entryKind: rule.entryKind,
              subcategoryId: rule.subcategoryId,
              competenceMonth: ym,
              lockRows: false,
            });
            if (conflict) occupiedMonths.add(ym);
          }
        }

        for (const slot of writableSlots) {
          if (
            shouldSkipSlotDueToIgnoredOccurrence({
              frequency: rule.frequency,
              customIntervalUnit: rule.customIntervalUnit,
              customIntervalValue: rule.customIntervalValue,
              slot,
              ignoredOccurrences,
            })
          ) {
            skippedExistingCount += 1;
            continue;
          }
          const ym = slot.competenceDate.slice(0, 7);
          if (
            rule.subcategoryId &&
            !allowMultiple &&
            (occupiedMonths.has(ym) || seenMonthsInBatch.has(ym))
          ) {
            skippedExistingCount += 1;
            continue;
          }
          seenMonthsInBatch.add(ym);
          if (existingKeys.has(slot.occurrenceKey)) {
            skippedExistingCount += 1;
          } else {
            generatedCount += 1;
          }
        }
      }
    }

    return {
      processedRulesCount: orderedRules.length,
      generatedCount,
      skippedExistingCount,
    };
  }
}

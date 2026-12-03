import { and, eq } from "drizzle-orm";
import type { AuthorizationService } from "../../../shared/application/authorization.ts";
import type { TenantTransaction } from "../../../shared/application/unit-of-work.ts";
import {
  DomainInvariantError,
  ForbiddenError,
} from "../../../shared/domain/errors.ts";
import type { AuditService } from "../../audit/application/audit-service.ts";
import { annualCycles } from "../infrastructure/schema.ts";

export interface ClosedCycleCheckResult {
  readonly isClosedCycle: boolean;
  readonly cycleId: string | null;
}

/**
 * Enforces historical immutability of CLOSED annual cycles (RF-028, PD-05, ADR-009).
 *
 * Explicit exception (PD-05): normal cash settlement (`settleEntry`) of already-open
 * `PENDING` / `PARTIALLY_SETTLED` obligations across year-end is NOT blocked by this guard.
 */
export class ClosedCycleGuard {
  constructor(
    private readonly authz: AuthorizationService,
    private readonly audit: AuditService,
  ) {}

  async assertPeriodWritable(
    tx: TenantTransaction,
    params: {
      contextId: string;
      competenceDate: string; // YYYY-MM-DD
      overrideReason?: string;
      entityType: string;
      entityId?: string | null;
      actionSummary: string;
      beforeState?: Record<string, unknown> | null;
      afterState?: Record<string, unknown> | null;
    },
  ): Promise<ClosedCycleCheckResult> {
    const year = Number(params.competenceDate.slice(0, 4));
    if (!Number.isInteger(year)) {
      return { isClosedCycle: false, cycleId: null };
    }

    const cycleRows = await tx.db
      .select()
      .from(annualCycles)
      .where(
        and(
          eq(annualCycles.organizationId, tx.organizationId),
          eq(annualCycles.contextId, params.contextId),
          eq(annualCycles.year, year),
        ),
      )
      .limit(1);

    const cycle = cycleRows[0];
    if (!cycle) {
      return { isClosedCycle: false, cycleId: null };
    }

    if (cycle.status !== "CLOSED") {
      return { isClosedCycle: false, cycleId: cycle.id };
    }

    // Cycle is CLOSED: require elevated permission `cycle:override_closed`
    try {
      await this.authz.requireContextPermission(
        tx,
        params.contextId,
        "cycle:override_closed",
      );
    } catch (err) {
      if (err instanceof ForbiddenError) {
        throw new DomainInvariantError(
          `O ciclo anual de ${year} está fechado. Somente usuários autorizados podem realizar intervenções excepcionais.`,
          "CLOSED_CYCLE_MODIFICATION_DENIED",
        );
      }
      throw err;
    }

    const trimmedReason = params.overrideReason?.trim() ?? "";
    if (trimmedReason.length < 5) {
      throw new DomainInvariantError(
        `O ciclo anual de ${year} está fechado. Informe uma justificativa obrigatória (mínimo 5 caracteres) para registrar a intervenção excepcional.`,
        "CLOSED_CYCLE_JUSTIFICATION_REQUIRED",
      );
    }

    if (!cycle.hasPostCloseAdjustments) {
      await tx.db
        .update(annualCycles)
        .set({ hasPostCloseAdjustments: true, updatedAt: new Date() })
        .where(eq(annualCycles.id, cycle.id));
    }

    await this.audit.log(tx, {
      contextId: params.contextId,
      action: "CLOSED_CYCLE_INTERVENTION",
      entityType: params.entityType,
      entityId: params.entityId ?? null,
      beforeState: params.beforeState ?? null,
      afterState: params.afterState ?? null,
      metadata: {
        annualCycleId: cycle.id,
        year,
        competenceDate: params.competenceDate,
        justification: trimmedReason,
        actionSummary: params.actionSummary,
      },
    });

    return { isClosedCycle: true, cycleId: cycle.id };
  }
}

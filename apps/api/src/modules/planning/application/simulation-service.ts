import type {
  AddSimulationAdjustmentRequest,
  CreateSimulationRequest,
  PlanningProjectionsDto,
  ProjectionsQuery,
  PromoteSimulationPreviewDto,
  SimulationComparisonDto,
  SimulationMonthlyComparisonDto,
  WhatIfAdjustmentDto,
  WhatIfSimulationDto,
} from "@finance/contracts";
import {
  CivilDate,
  computeOperationalWindowEnd,
  convertMoney,
  CurrencyRegistry,
  daysInMonth,
  divideBigIntRoundHalfUp,
  Money,
} from "@finance/money";
import {
  and,
  asc,
  eq,
  gte,
  inArray,
  isNull,
  lte,
  ne,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import type { AuthorizationService } from "../../../shared/application/authorization.ts";
import type {
  TenantTransaction,
  UnitOfWork,
} from "../../../shared/application/unit-of-work.ts";
import { type ClockPort, SystemClock } from "../../../shared/domain/clock.ts";
import { generateUuidV7 } from "../../../shared/domain/entity-id.ts";
import {
  DomainInvariantError,
  ResourceNotFoundError,
} from "../../../shared/domain/errors.ts";
import type { AuditService } from "../../audit/application/audit-service.ts";
import type { CreditCardProjectionPort } from "../../credit/application/credit-ports.ts";
import type { CurrencyService } from "../../currency/application/currency-service.ts";
import { organizations } from "../../identity/infrastructure/schema.ts";
import { computeDerivedBalanceMinor } from "../../ledger/domain/balance-calculator.ts";
import {
  assertSubcategoryMonthlySlotAvailableInTx,
  assertSubcategoryMonthlySlotsAvailableBatchInTx,
  loadSubcategoryMultipleAllowedInTx,
} from "../../ledger/application/subcategory-uniqueness.ts";
import {
  financialAccounts,
  financialEntries,
  ledgerMovements,
} from "../../ledger/infrastructure/schema.ts";
import {
  categories,
  financialContexts,
} from "../../organization/infrastructure/schema.ts";
import {
  financialReserves,
  reserveSchedules,
} from "../../reserves/infrastructure/schema.ts";
import { generateScheduleSlotsForRange } from "../../reserves/domain/schedule-calculator.ts";
import { buildCommitmentSchedule } from "../domain/commitment-calculator.ts";
import {
  buildMonthlyProjections,
  type ProjectionCreditCardItemRecord,
  type ProjectionEntryRecord,
  type ProjectionReserveBudgetRecord,
} from "../domain/projection-engine.ts";
import {
  annualBudgetItemMonths,
  annualBudgetItems,
  annualCycles,
  financialCommitments,
  recurrenceRules,
  whatIfAdjustments,
  whatIfSimulations,
} from "../infrastructure/schema.ts";
import type { ClosedCycleGuard } from "./closed-cycle-guard.ts";
import type { RecurrenceService } from "./recurrence-service.ts";
import {
  extractAffectedScopeFromEntry,
  type RevenueAffectedScope,
  type RevenueIndexationCascadePort,
} from "./revenue-indexation-port.ts";

function toSimulationDto(
  row: typeof whatIfSimulations.$inferSelect,
): WhatIfSimulationDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    contextId: row.contextId,
    baseAnnualCycleId: row.baseAnnualCycleId,
    name: row.name,
    description: row.description,
    status: row.status as WhatIfSimulationDto["status"],
    promotedAt: row.promotedAt ? row.promotedAt.toISOString() : null,
    promotedByUserId: row.promotedByUserId,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toAdjustmentDto(
  row: typeof whatIfAdjustments.$inferSelect,
): WhatIfAdjustmentDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    contextId: row.contextId,
    simulationId: row.simulationId,
    adjustmentType: row.adjustmentType as WhatIfAdjustmentDto["adjustmentType"],
    label: row.label,
    entryKind: row.entryKind as WhatIfAdjustmentDto["entryKind"],
    targetRecurrenceRuleId: row.targetRecurrenceRuleId,
    targetCategoryId: row.targetCategoryId,
    amountMinor: row.amountMinor !== null ? Number(row.amountMinor) : null,
    deltaPercentBps: row.deltaPercentBps,
    currencyCode: row.currencyCode.trim(),
    installmentsCount: row.installmentsCount,
    startYearMonth: row.startYearMonth,
    endYearMonth: row.endYearMonth,
    payload: row.payload,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function endDateOfYearMonth(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  const lastDay = daysInMonth(y, m);
  return `${ym}-${String(lastDay).padStart(2, "0")}`;
}

export class SimulationService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly authz: AuthorizationService,
    private readonly audit: AuditService,
    private readonly currencyService: CurrencyService,
    private readonly recurrenceService: RecurrenceService,
    private readonly closedCycleGuard: ClosedCycleGuard,
    private readonly creditCardProjectionPort?: CreditCardProjectionPort,
    private readonly clock: ClockPort = new SystemClock(),
    private readonly revenueIndexationPort?: RevenueIndexationCascadePort,
  ) {}

  async getProjections(
    organizationId: string,
    userId: string,
    contextId: string,
    query: ProjectionsQuery,
  ): Promise<PlanningProjectionsDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(tx, contextId, "cycle:read");
      return await this.computeProjectionsInTx(
        tx,
        contextId,
        query.from,
        query.to,
      );
    });
  }

  async listSimulations(
    organizationId: string,
    userId: string,
    contextId: string,
  ): Promise<WhatIfSimulationDto[]> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(tx, contextId, "cycle:read");
      const rows = await tx.db
        .select()
        .from(whatIfSimulations)
        .where(
          and(
            eq(whatIfSimulations.organizationId, tx.organizationId),
            eq(whatIfSimulations.contextId, contextId),
          ),
        )
        .orderBy(asc(whatIfSimulations.createdAt));

      return rows.map(toSimulationDto);
    });
  }

  async createSimulation(
    organizationId: string,
    userId: string,
    contextId: string,
    input: CreateSimulationRequest,
  ): Promise<WhatIfSimulationDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(tx, contextId, "cycle:manage");

      const cycleRows = await tx.db
        .select({ id: annualCycles.id })
        .from(annualCycles)
        .where(
          and(
            eq(annualCycles.id, input.baseAnnualCycleId),
            eq(annualCycles.organizationId, tx.organizationId),
            eq(annualCycles.contextId, contextId),
          ),
        )
        .limit(1);

      if (!cycleRows[0]) {
        throw new ResourceNotFoundError(
          "Ciclo anual base não encontrado neste contexto.",
        );
      }

      const id = generateUuidV7();
      const [created] = await tx.db
        .insert(whatIfSimulations)
        .values({
          id,
          organizationId: tx.organizationId,
          contextId,
          baseAnnualCycleId: input.baseAnnualCycleId,
          name: input.name,
          description: input.description ?? null,
          status: "DRAFT",
          createdByUserId: tx.userId,
        })
        .returning();

      return toSimulationDto(created);
    });
  }

  async getSimulationComparison(
    organizationId: string,
    userId: string,
    simulationId: string,
    range?: { from?: string; to?: string },
  ): Promise<SimulationComparisonDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const sim = await this.findSimulationOrAuditAnomaly(tx, simulationId);
      await this.authz.requireContextPermission(
        tx,
        sim.contextId,
        "cycle:read",
      );

      const cycleRows = await tx.db
        .select()
        .from(annualCycles)
        .where(eq(annualCycles.id, sim.baseAnnualCycleId))
        .limit(1);
      const baseYear = cycleRows[0]?.year ?? new Date().getUTCFullYear();
      const fromYm = range?.from ?? `${baseYear}-01`;
      const toYm = range?.to ?? `${baseYear}-12`;

      const adjRows = await tx.db
        .select()
        .from(whatIfAdjustments)
        .where(
          and(
            eq(whatIfAdjustments.organizationId, tx.organizationId),
            eq(whatIfAdjustments.simulationId, simulationId),
          ),
        )
        .orderBy(asc(whatIfAdjustments.createdAt));

      const adjustments = adjRows.map(toAdjustmentDto);
      const official = await this.computeProjectionsInTx(
        tx,
        sim.contextId,
        fromYm,
        toYm,
      );
      const simulated = await this.computeProjectionsInTx(
        tx,
        sim.contextId,
        fromYm,
        toYm,
        adjustments,
      );

      const comparison: SimulationMonthlyComparisonDto[] = official.months.map(
        (off, idx) => {
          const simPoint = simulated.months[idx];
          return {
            yearMonth: off.yearMonth,
            officialClosingBalanceMinor: off.closingBalanceMinor,
            simulatedClosingBalanceMinor: simPoint.closingBalanceMinor,
            officialResultMinor: off.projectedResultMinor,
            simulatedResultMinor: simPoint.projectedResultMinor,
            deltaMinor: simPoint.closingBalanceMinor - off.closingBalanceMinor,
            isSimulatedNegative: simPoint.isNegativeBalance,
          };
        },
      );

      const lastComparison = comparison[comparison.length - 1];
      return {
        simulation: toSimulationDto(sim),
        adjustments,
        official,
        simulated,
        comparison,
        annualNetDeltaMinor: lastComparison ? lastComparison.deltaMinor : 0,
      };
    });
  }

  async addAdjustment(
    organizationId: string,
    userId: string,
    simulationId: string,
    input: AddSimulationAdjustmentRequest,
  ): Promise<WhatIfAdjustmentDto> {
    const currencyCode = CurrencyRegistry.get(input.currencyCode).code;

    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const sim = await this.findSimulationOrAuditAnomaly(
        tx,
        simulationId,
        true,
      );
      await this.authz.requireContextPermission(
        tx,
        sim.contextId,
        "cycle:manage",
      );

      if (sim.status !== "DRAFT") {
        throw new DomainInvariantError(
          "Simulações já promovidas ou descartadas não podem receber novos ajustes.",
          "SIMULATION_ALREADY_PROMOTED",
        );
      }

      if (input.targetRecurrenceRuleId) {
        const ruleRows = await tx.db
          .select({ id: recurrenceRules.id })
          .from(recurrenceRules)
          .where(
            and(
              eq(recurrenceRules.id, input.targetRecurrenceRuleId),
              eq(recurrenceRules.organizationId, tx.organizationId),
              eq(recurrenceRules.contextId, sim.contextId),
            ),
          )
          .limit(1);
        if (!ruleRows[0]) {
          throw new ResourceNotFoundError(
            "Regra de recorrência alvo não encontrada neste contexto.",
          );
        }
      }

      if (input.targetCategoryId) {
        const catRows = await tx.db
          .select({ id: categories.id })
          .from(categories)
          .where(
            and(
              eq(categories.id, input.targetCategoryId),
              eq(categories.organizationId, tx.organizationId),
              eq(categories.contextId, sim.contextId),
            ),
          )
          .limit(1);
        if (!catRows[0]) {
          throw new ResourceNotFoundError(
            "Categoria alvo não encontrada neste contexto.",
          );
        }
      }

      const [created] = await tx.db
        .insert(whatIfAdjustments)
        .values({
          id: generateUuidV7(),
          organizationId: tx.organizationId,
          contextId: sim.contextId,
          simulationId,
          adjustmentType: input.adjustmentType,
          label: input.label,
          entryKind: input.entryKind ?? null,
          targetRecurrenceRuleId: input.targetRecurrenceRuleId ?? null,
          targetCategoryId: input.targetCategoryId ?? null,
          amountMinor: input.amountMinor !== undefined &&
              input.amountMinor !== null
            ? BigInt(input.amountMinor)
            : null,
          deltaPercentBps: input.deltaPercentBps ?? null,
          currencyCode,
          installmentsCount: input.installmentsCount ?? null,
          startYearMonth: input.startYearMonth,
          endYearMonth: input.endYearMonth ?? null,
          payload: input.payload,
        })
        .returning();

      return toAdjustmentDto(created);
    });
  }

  async deleteAdjustment(
    organizationId: string,
    userId: string,
    simulationId: string,
    adjustmentId: string,
  ): Promise<void> {
    await this.uow.withTenant(organizationId, userId, async (tx) => {
      const sim = await this.findSimulationOrAuditAnomaly(
        tx,
        simulationId,
        true,
      );
      await this.authz.requireContextPermission(
        tx,
        sim.contextId,
        "cycle:manage",
      );

      if (sim.status !== "DRAFT") {
        throw new DomainInvariantError(
          "Simulações já promovidas não podem ser alteradas.",
          "SIMULATION_ALREADY_PROMOTED",
        );
      }

      const deleted = await tx.db
        .delete(whatIfAdjustments)
        .where(
          and(
            eq(whatIfAdjustments.id, adjustmentId),
            eq(whatIfAdjustments.simulationId, simulationId),
            eq(whatIfAdjustments.organizationId, tx.organizationId),
          ),
        )
        .returning({ id: whatIfAdjustments.id });

      if (deleted.length === 0) {
        throw new ResourceNotFoundError("Ajuste simulado não encontrado.");
      }
    });
  }

  async promotePreview(
    organizationId: string,
    userId: string,
    simulationId: string,
  ): Promise<PromoteSimulationPreviewDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const sim = await this.findSimulationOrAuditAnomaly(tx, simulationId);
      await this.authz.requireContextPermission(
        tx,
        sim.contextId,
        "cycle:manage",
      );

      const adjs = await tx.db
        .select()
        .from(whatIfAdjustments)
        .where(
          and(
            eq(whatIfAdjustments.organizationId, tx.organizationId),
            eq(whatIfAdjustments.simulationId, simulationId),
          ),
        )
        .orderBy(asc(whatIfAdjustments.createdAt));

      return {
        simulationId,
        actions: adjs.map((a) => ({
          adjustmentId: a.id,
          adjustmentType: a.adjustmentType as WhatIfAdjustmentDto[
            "adjustmentType"
          ],
          summary: this.describeAdjustmentPromotion(a),
        })),
      };
    });
  }

  /**
   * Atomically promotes a DRAFT What-If simulation into the official financial plan (PD-08, ADR-011).
   */
  async promoteSimulation(
    organizationId: string,
    userId: string,
    simulationId: string,
  ): Promise<WhatIfSimulationDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const sim = await this.findSimulationOrAuditAnomaly(
        tx,
        simulationId,
        true,
      );
      await this.authz.requireContextPermission(
        tx,
        sim.contextId,
        "cycle:manage",
      );
      await this.authz.requireContextPermission(
        tx,
        sim.contextId,
        "recurrence:manage",
      );

      if (sim.status !== "DRAFT") {
        throw new DomainInvariantError(
          "Esta simulação já foi promovida ou descartada.",
          "SIMULATION_ALREADY_PROMOTED",
        );
      }

      const adjs = await tx.db
        .select()
        .from(whatIfAdjustments)
        .where(
          and(
            eq(whatIfAdjustments.organizationId, tx.organizationId),
            eq(whatIfAdjustments.simulationId, simulationId),
          ),
        )
        .orderBy(asc(whatIfAdjustments.createdAt));

      const [ctxRows, orgRows] = await Promise.all([
        tx.db
          .select({ timezone: financialContexts.timezone })
          .from(financialContexts)
          .where(eq(financialContexts.id, sim.contextId))
          .limit(1),
        tx.db
          .select({ committedHorizonMode: organizations.committedHorizonMode })
          .from(organizations)
          .where(eq(organizations.id, tx.organizationId))
          .limit(1),
      ]);
      const today = this.clock.today(
        ctxRows[0]?.timezone ?? "America/Sao_Paulo",
      );
      const windowEnd = computeOperationalWindowEnd(
        today,
        (orgRows[0]?.committedHorizonMode ?? "END_OF_MONTH") as
          | "END_OF_MONTH"
          | "NEXT_30_DAYS",
      );

      const promotedIncomeScopes: RevenueAffectedScope[] = [];

      for (const adj of adjs) {
        const compStart = `${adj.startYearMonth}-01`;
        await this.closedCycleGuard.assertPeriodWritable(tx, {
          contextId: sim.contextId,
          competenceDate: compStart,
          entityType: "what_if_simulation",
          entityId: sim.id,
          actionSummary: `Promoção da simulação "${sim.name}"`,
        });

        const kind = (adj.entryKind ?? "EXPENSE") as "INCOME" | "EXPENSE";
        const rawCatId = adj.targetCategoryId ??
          await this.findFallbackCategoryInTx(tx, sim.contextId, kind);
        let resolvedCatId = rawCatId;
        let resolvedSubcatId: string | null = null;
        if (rawCatId) {
          const [catRow] = await tx.db
            .select({ id: categories.id, parentId: categories.parentId })
            .from(categories)
            .where(
              and(
                eq(categories.id, rawCatId),
                eq(categories.organizationId, tx.organizationId),
                eq(categories.contextId, sim.contextId),
              ),
            )
            .limit(1);
          if (catRow?.parentId) {
            resolvedCatId = catRow.parentId;
            resolvedSubcatId = catRow.id;
          }
        }

        if (
          adj.adjustmentType === "ADD_ONE_OFF" && adj.amountMinor &&
          resolvedCatId
        ) {
          if (resolvedSubcatId) {
            await assertSubcategoryMonthlySlotAvailableInTx(tx, {
              contextId: sim.contextId,
              entryKind: kind,
              subcategoryId: resolvedSubcatId,
              competenceMonth: adj.startYearMonth,
            });
          }
          const due = CivilDate.parse(`${adj.startYearMonth}-10`);
          const [insOneOff] = await tx.db
            .insert(financialEntries)
            .values({
              id: generateUuidV7(),
              organizationId: tx.organizationId,
              contextId: sim.contextId,
              entryKind: kind,
              originType: "MANUAL",
              description: adj.label,
              currencyCode: adj.currencyCode.trim(),
              plannedAmountMinor: adj.amountMinor,
              settledAmountMinor: 0n,
              categoryId: resolvedCatId,
              subcategoryId: resolvedSubcatId,
              competenceDate: compStart,
              dueDate: due.toString(),
              status: due.isOnOrBefore(windowEnd) ? "PENDING" : "PLANNED",
              dreEligible: true,
              annualCycleId: sim.baseAnnualCycleId,
              createdByUserId: tx.userId,
            })
            .returning();
          if (kind === "INCOME" && insOneOff) {
            promotedIncomeScopes.push(extractAffectedScopeFromEntry(insOneOff));
          }
        } else if (
          adj.adjustmentType === "ADD_RECURRENCE" &&
          adj.amountMinor !== null &&
          resolvedCatId
        ) {
          const recStartDate = `${adj.startYearMonth}-10`;
          const endDate = adj.endYearMonth
            ? endDateOfYearMonth(adj.endYearMonth)
            : null;
          if (resolvedSubcatId) {
            const allowMultiple = await loadSubcategoryMultipleAllowedInTx(
              tx,
              resolvedSubcatId,
            );
            if (!allowMultiple) {
              const effectiveEnd = endDate ?? "9999-12-31";
              const [overlapRule] = await tx.db
                .select({
                  id: recurrenceRules.id,
                  description: recurrenceRules.description,
                })
                .from(recurrenceRules)
                .where(
                  and(
                    eq(recurrenceRules.organizationId, tx.organizationId),
                    eq(recurrenceRules.contextId, sim.contextId),
                    eq(recurrenceRules.entryKind, kind),
                    eq(recurrenceRules.subcategoryId, resolvedSubcatId),
                    eq(recurrenceRules.status, "ACTIVE"),
                    lte(recurrenceRules.startDate, effectiveEnd),
                    or(
                      isNull(recurrenceRules.endDate),
                      gte(recurrenceRules.endDate, recStartDate),
                    ),
                  ),
                )
                .limit(1);
              if (overlapRule) {
                throw new DomainInvariantError(
                  `Não é possível promover a simulação: já existe uma regra recorrente ativa ("${overlapRule.description}") para esta subcategoria com vigência sobreposta.`,
                  "SUBCATEGORY_RECURRENCE_CONFLICT",
                );
              }
            }
          }
          const [createdRule] = await tx.db
            .insert(recurrenceRules)
            .values({
              id: generateUuidV7(),
              organizationId: tx.organizationId,
              contextId: sim.contextId,
              description: adj.label,
              entryKind: kind,
              accountNature: "FIXED_CONTRACT",
              defaultAmountMinor: adj.amountMinor,
              currencyCode: adj.currencyCode.trim(),
              frequency: "MONTHLY",
              nominalDay: 10,
              shortMonthPolicy: "LAST_CALENDAR_DAY",
              weekendPolicy: "KEEP",
              startDate: recStartDate,
              endDate,
              categoryId: resolvedCatId,
              subcategoryId: resolvedSubcatId,
              status: "ACTIVE",
              createdByUserId: tx.userId,
            })
            .returning();

          await this.recurrenceService.generateForActiveCyclesInTx(
            tx,
            createdRule,
          );
        } else if (
          adj.adjustmentType === "MODIFY_RECURRENCE" &&
          adj.targetRecurrenceRuleId &&
          adj.amountMinor !== null
        ) {
          const [updRule] = await tx.db
            .update(recurrenceRules)
            .set({ defaultAmountMinor: adj.amountMinor, updatedAt: new Date() })
            .where(eq(recurrenceRules.id, adj.targetRecurrenceRuleId))
            .returning();

          const updRecEntries = await tx.db
            .update(financialEntries)
            .set({ plannedAmountMinor: adj.amountMinor, updatedAt: new Date() })
            .where(
              and(
                eq(financialEntries.organizationId, tx.organizationId),
                eq(
                  financialEntries.recurrenceRuleId,
                  adj.targetRecurrenceRuleId,
                ),
                inArray(financialEntries.status, ["PLANNED", "PENDING"]),
                eq(financialEntries.isRecurrenceOverride, false),
                gte(financialEntries.competenceDate, compStart),
              ),
            )
            .returning();
          if (updRule?.entryKind === "INCOME") {
            for (const u of updRecEntries) {
              promotedIncomeScopes.push(extractAffectedScopeFromEntry(u));
            }
          }
        } else if (
          adj.adjustmentType === "SUSPEND_RECURRENCE" &&
          adj.targetRecurrenceRuleId
        ) {
          const [pausedRule] = await tx.db
            .update(recurrenceRules)
            .set({
              status: "PAUSED",
              pausedAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(recurrenceRules.id, adj.targetRecurrenceRuleId))
            .returning();

          const cancelledRecEntries = await tx.db
            .update(financialEntries)
            .set({
              status: "CANCELLED",
              cancelledAt: new Date(),
              cancelledByUserId: tx.userId,
              cancellationReason:
                `Suspenso pela promoção da simulação "${sim.name}".`,
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(financialEntries.organizationId, tx.organizationId),
                eq(
                  financialEntries.recurrenceRuleId,
                  adj.targetRecurrenceRuleId,
                ),
                inArray(financialEntries.status, ["PLANNED", "PENDING"]),
                gte(financialEntries.competenceDate, compStart),
              ),
            )
            .returning();
          if (pausedRule?.entryKind === "INCOME") {
            for (const c of cancelledRecEntries) {
              promotedIncomeScopes.push(extractAffectedScopeFromEntry(c));
            }
          }
        } else if (
          adj.adjustmentType === "ADD_COMMITMENT" &&
          adj.amountMinor &&
          adj.installmentsCount &&
          resolvedCatId
        ) {
          const schedule = buildCommitmentSchedule({
            totalAmountMinor: adj.amountMinor,
            installmentsCount: adj.installmentsCount,
            calendarSpec: {
              frequency: "MONTHLY",
              nominalDay: 10,
              shortMonthPolicy: "LAST_CALENDAR_DAY",
              weekendPolicy: "KEEP",
              startDate: CivilDate.parse(`${adj.startYearMonth}-10`),
            },
          });

          if (resolvedSubcatId) {
            await assertSubcategoryMonthlySlotsAvailableBatchInTx(
              tx,
              schedule.installments.map((inst) => ({
                contextId: sim.contextId,
                entryKind: kind,
                subcategoryId: resolvedSubcatId,
                competenceMonth: inst.competenceDate.slice(0, 7),
              })),
            );
          }

          const commitmentId = generateUuidV7();
          await tx.db.insert(financialCommitments).values({
            id: commitmentId,
            organizationId: tx.organizationId,
            contextId: sim.contextId,
            name: adj.label,
            commitmentType: "DIRECT_INSTALLMENT",
            direction: kind === "INCOME" ? "RECEIVABLE" : "PAYABLE",
            currencyCode: adj.currencyCode.trim(),
            totalAmountMinor: adj.amountMinor,
            installmentsCount: adj.installmentsCount,
            defaultInstallmentMinor: schedule.defaultInstallmentMinor,
            frequency: "MONTHLY",
            nominalDay: 10,
            shortMonthPolicy: "LAST_CALENDAR_DAY",
            weekendPolicy: "KEEP",
            startDate: `${adj.startYearMonth}-10`,
            endDate: schedule.endDate,
            categoryId: resolvedCatId,
            subcategoryId: resolvedSubcatId,
            scheduleVersion: 1,
            status: "ACTIVE",
            createdByUserId: tx.userId,
          });

          const total = schedule.installments.length;
          const insCommEntries = await tx.db
            .insert(financialEntries)
            .values(
              schedule.installments.map((inst) => ({
                id: generateUuidV7(),
                organizationId: tx.organizationId,
                contextId: sim.contextId,
                entryKind: kind,
                originType: "COMMITMENT",
                description: `${adj.label} (${inst.installmentNo}/${total})`,
                currencyCode: adj.currencyCode.trim(),
                plannedAmountMinor: inst.amountMinor,
                settledAmountMinor: 0n,
                categoryId: resolvedCatId,
                subcategoryId: resolvedSubcatId,
                competenceDate: inst.competenceDate,
                dueDate: inst.dueDate,
                status: CivilDate.parse(inst.dueDate).isOnOrBefore(windowEnd)
                  ? "PENDING"
                  : "PLANNED",
                dreEligible: true,
                commitmentId,
                commitmentScheduleVersion: 1,
                commitmentInstallmentNo: inst.installmentNo,
                createdByUserId: tx.userId,
              })),
            )
            .returning();
          if (kind === "INCOME") {
            for (const c of insCommEntries) {
              promotedIncomeScopes.push(extractAffectedScopeFromEntry(c));
            }
          }
        } else if (
          adj.adjustmentType === "CATEGORY_DELTA" &&
          adj.targetCategoryId &&
          adj.deltaPercentBps !== null
        ) {
          const openCatEntries = await tx.db
            .select()
            .from(financialEntries)
            .where(
              and(
                eq(financialEntries.organizationId, tx.organizationId),
                eq(financialEntries.contextId, sim.contextId),
                eq(financialEntries.categoryId, adj.targetCategoryId),
                inArray(financialEntries.status, ["PLANNED", "PENDING"]),
                gte(financialEntries.competenceDate, compStart),
              ),
            );
          for (const e of openCatEntries) {
            const delta = divideBigIntRoundHalfUp(
              e.plannedAmountMinor * BigInt(adj.deltaPercentBps),
              10_000n,
            );
            const nextAmt = e.plannedAmountMinor + delta;
            if (nextAmt >= 0n) {
              const [updCat] = await tx.db
                .update(financialEntries)
                .set({ plannedAmountMinor: nextAmt, updatedAt: new Date() })
                .where(eq(financialEntries.id, e.id))
                .returning();
              if (e.entryKind === "INCOME" && updCat) {
                promotedIncomeScopes.push(
                  extractAffectedScopeFromEntry(updCat),
                );
              }
            }
          }
        } else if (
          adj.adjustmentType === "ADD_PLANNED_RESERVE" &&
          adj.amountMinor !== null
        ) {
          await tx.db.insert(recurrenceRules).values({
            id: generateUuidV7(),
            organizationId: tx.organizationId,
            contextId: sim.contextId,
            description: adj.label,
            entryKind: "PLANNED_RESERVE",
            accountNature: "FIXED_CONTRACT",
            defaultAmountMinor: adj.amountMinor,
            currencyCode: adj.currencyCode.trim(),
            frequency: "MONTHLY",
            nominalDay: 10,
            shortMonthPolicy: "LAST_CALENDAR_DAY",
            weekendPolicy: "KEEP",
            startDate: `${adj.startYearMonth}-10`,
            endDate: adj.endYearMonth
              ? endDateOfYearMonth(adj.endYearMonth)
              : null,
            status: "ACTIVE",
            createdByUserId: tx.userId,
          });
        }
      }

      if (promotedIncomeScopes.length > 0 && this.revenueIndexationPort) {
        await this.revenueIndexationPort.recalculateForRevenueMutationInTx(
          tx,
          promotedIncomeScopes,
        );
      }

      const [promoted] = await tx.db
        .update(whatIfSimulations)
        .set({
          status: "PROMOTED",
          promotedAt: new Date(),
          promotedByUserId: tx.userId,
          updatedAt: new Date(),
        })
        .where(eq(whatIfSimulations.id, simulationId))
        .returning();

      await this.audit.log(tx, {
        contextId: sim.contextId,
        action: "SIMULATION_PROMOTED",
        entityType: "what_if_simulation",
        entityId: simulationId,
        afterState: {
          name: sim.name,
          appliedAdjustmentsCount: adjs.length,
        },
      });

      return toSimulationDto(promoted);
    });
  }

  async discardSimulation(
    organizationId: string,
    userId: string,
    simulationId: string,
  ): Promise<void> {
    await this.uow.withTenant(organizationId, userId, async (tx) => {
      const sim = await this.findSimulationOrAuditAnomaly(
        tx,
        simulationId,
        true,
      );
      await this.authz.requireContextPermission(
        tx,
        sim.contextId,
        "cycle:manage",
      );

      if (sim.status === "PROMOTED") {
        throw new DomainInvariantError(
          "Simulações já promovidas para o planejamento oficial não podem ser excluídas.",
          "SIMULATION_ALREADY_PROMOTED",
        );
      }

      await tx.db
        .delete(whatIfSimulations)
        .where(eq(whatIfSimulations.id, simulationId));
    });
  }

  private async computeProjectionsInTx(
    tx: TenantTransaction,
    contextId: string,
    fromYm: string,
    toYm: string,
    adjustments?: readonly WhatIfAdjustmentDto[],
  ): Promise<PlanningProjectionsDto> {
    const ctxRows = await tx.db
      .select({
        defaultCurrencyCode: financialContexts.defaultCurrencyCode,
        timezone: financialContexts.timezone,
      })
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

    const targetCurrency = ctxRows[0].defaultCurrencyCode.trim();
    const today = this.clock.today(ctxRows[0].timezone).toString();
    const fromStartDate = `${fromYm}-01`;
    const toEndDate = endDateOfYearMonth(toYm);

    const accounts = await tx.db
      .select()
      .from(financialAccounts)
      .where(
        and(
          eq(financialAccounts.organizationId, tx.organizationId),
          eq(financialAccounts.contextId, contextId),
          eq(financialAccounts.status, "ACTIVE"),
        ),
      );

    let openingBalance = Money.zero(targetCurrency);
    let currentBankBalance = Money.zero(targetCurrency);

    for (const acc of accounts) {
      const accCurrency = acc.currencyCode.trim();
      const [priorMovs, upToTodayMovs] = await Promise.all([
        tx.db
          .select({
            direction: ledgerMovements.direction,
            amountMinor: ledgerMovements.amountMinor,
          })
          .from(ledgerMovements)
          .where(
            and(
              eq(ledgerMovements.organizationId, tx.organizationId),
              eq(ledgerMovements.accountId, acc.id),
              sql`${ledgerMovements.movementDate} < ${fromStartDate}`,
            ),
          ),
        tx.db
          .select({
            direction: ledgerMovements.direction,
            amountMinor: ledgerMovements.amountMinor,
          })
          .from(ledgerMovements)
          .where(
            and(
              eq(ledgerMovements.organizationId, tx.organizationId),
              eq(ledgerMovements.accountId, acc.id),
              lte(ledgerMovements.movementDate, today),
            ),
          ),
      ]);

      const openBal = Money.fromMinor(
        computeDerivedBalanceMinor(acc.initialBalanceMinor, priorMovs),
        accCurrency,
      );
      const currBal = Money.fromMinor(
        computeDerivedBalanceMinor(acc.initialBalanceMinor, upToTodayMovs),
        accCurrency,
      );

      openingBalance = openingBalance.add(
        await this.convertSafeInTx(tx, openBal, targetCurrency, today),
      );
      currentBankBalance = currentBankBalance.add(
        await this.convertSafeInTx(tx, currBal, targetCurrency, today),
      );
    }

    const entries = await tx.db
      .select()
      .from(financialEntries)
      .where(
        and(
          eq(financialEntries.organizationId, tx.organizationId),
          eq(financialEntries.contextId, contextId),
          gte(financialEntries.competenceDate, fromStartDate),
          lte(financialEntries.competenceDate, toEndDate),
          notInArray(financialEntries.status, ["CANCELLED", "IGNORED"]),
        ),
      );

    const entryRecords: ProjectionEntryRecord[] = [];
    for (const e of entries) {
      const eCur = e.currencyCode.trim();
      const planned = await this.convertSafeInTx(
        tx,
        Money.fromMinor(e.plannedAmountMinor, eCur),
        targetCurrency,
        e.competenceDate,
      );
      const settled = await this.convertSafeInTx(
        tx,
        Money.fromMinor(e.settledAmountMinor, eCur),
        targetCurrency,
        e.lastSettlementDate ?? e.competenceDate,
      );
      entryRecords.push({
        entryId: e.id,
        entryKind: e.entryKind as "INCOME" | "EXPENSE",
        originType: e.originType,
        status: e.status,
        plannedAmountMinor: planned.amountMinor,
        settledAmountMinor: settled.amountMinor,
        competenceDate: e.competenceDate,
        categoryId: e.categoryId,
        subcategoryId: e.subcategoryId ?? null,
        recurrenceRuleId: e.recurrenceRuleId,
        commitmentId: e.commitmentId,
        dreEligible: e.dreEligible,
        amountMode: (e.amountMode as ProjectionEntryRecord["amountMode"]) ??
          "FIXED",
        indexPercentageBps: e.indexPercentageBps ?? null,
        indexTargetType:
          (e.indexTargetType as ProjectionEntryRecord["indexTargetType"]) ??
            null,
        indexBaseEntryId: e.indexBaseEntryId ?? null,
        indexBaseRecurrenceRuleId: e.indexBaseRecurrenceRuleId ?? null,
        indexBaseCategoryId: e.indexBaseCategoryId ?? null,
        indexBaseSubcategoryId: e.indexBaseSubcategoryId ?? null,
      });
    }

    // Load PLANNED_RESERVE budget items (PD-04)
    const reserveItems = await tx.db
      .select({
        item: annualBudgetItems,
        year: annualCycles.year,
      })
      .from(annualBudgetItems)
      .innerJoin(
        annualCycles,
        eq(annualCycles.id, annualBudgetItems.annualCycleId),
      )
      .where(
        and(
          eq(annualBudgetItems.organizationId, tx.organizationId),
          eq(annualBudgetItems.contextId, contextId),
          eq(annualBudgetItems.itemKind, "PLANNED_RESERVE"),
          ne(annualBudgetItems.reviewStatus, "EXCLUDED"),
        ),
      );

    const reserveRecords: ProjectionReserveBudgetRecord[] = [];
    const budgetCoveredReserveMonths = new Set<string>();
    if (reserveItems.length > 0) {
      const monthsRows = await tx.db
        .select()
        .from(annualBudgetItemMonths)
        .where(
          inArray(
            annualBudgetItemMonths.budgetItemId,
            reserveItems.map((r) => r.item.id),
          ),
        );

      for (const { item, year } of reserveItems) {
        for (const m of monthsRows) {
          if (m.budgetItemId !== item.id || m.confirmedAmountMinor <= 0n) {
            continue;
          }
          const ym = `${year}-${String(m.monthNumber).padStart(2, "0")}`;
          if (ym < fromYm || ym > toYm) continue;
          if (item.reserveId) {
            budgetCoveredReserveMonths.add(`${item.reserveId}:${ym}`);
          }
          const amt = await this.convertSafeInTx(
            tx,
            Money.fromMinor(m.confirmedAmountMinor, item.currencyCode.trim()),
            targetCurrency,
            `${ym}-01`,
          );
          reserveRecords.push({ yearMonth: ym, amountMinor: amt.amountMinor });
        }
      }
    }

    // Stage 4 integration (ADR-015): include active reserve_schedules in plannedReserves
    // avoiding double counting with annual_budget_items sharing the same reserveId.
    const activeScheduleRows = await tx.db
      .select({ schedule: reserveSchedules })
      .from(reserveSchedules)
      .innerJoin(
        financialReserves,
        eq(financialReserves.id, reserveSchedules.reserveId),
      )
      .where(
        and(
          eq(reserveSchedules.organizationId, tx.organizationId),
          eq(reserveSchedules.contextId, contextId),
          eq(reserveSchedules.status, "ACTIVE"),
          eq(financialReserves.status, "ACTIVE"),
        ),
      );

    if (activeScheduleRows.length > 0) {
      const rangeStartDate = CivilDate.parse(fromStartDate);
      const rangeEndDate = CivilDate.parse(toEndDate);

      for (const { schedule } of activeScheduleRows) {
        const skipped = new Set(
          Array.isArray(schedule.skippedOccurrenceKeys)
            ? schedule.skippedOccurrenceKeys
            : [],
        );
        const slots = generateScheduleSlotsForRange(
          {
            frequency: schedule.frequency as
              | "WEEKLY"
              | "BIWEEKLY_14D"
              | "SEMI_MONTHLY"
              | "MONTHLY"
              | "BIMONTHLY"
              | "QUARTERLY"
              | "SEMIANNUAL"
              | "ANNUAL"
              | "CUSTOM",
            customIntervalUnit: (schedule.customIntervalUnit as
              | "DAY"
              | "WEEK"
              | "MONTH"
              | null) ?? null,
            customIntervalValue: schedule.customIntervalValue ?? null,
            nominalDay: schedule.nominalDay,
            semiMonthlySecondDay: schedule.semiMonthlySecondDay ?? null,
            shortMonthPolicy: schedule.shortMonthPolicy as
              | "LAST_CALENDAR_DAY"
              | "LAST_BUSINESS_DAY",
            weekendPolicy: schedule.weekendPolicy as
              | "KEEP"
              | "PREVIOUS_FRIDAY"
              | "NEXT_MONDAY",
            startDate: schedule.startDate,
            endDate: schedule.endDate ?? null,
          },
          rangeStartDate,
          rangeEndDate,
        );

        const perMonth = new Map<string, bigint>();
        for (const slot of slots) {
          if (skipped.has(slot.occurrenceKey)) continue;
          const ym = slot.competenceDate.yearMonth();
          if (ym < fromYm || ym > toYm) continue;
          if (budgetCoveredReserveMonths.has(`${schedule.reserveId}:${ym}`)) {
            continue;
          }
          perMonth.set(
            ym,
            (perMonth.get(ym) ?? 0n) + schedule.plannedAmountMinor,
          );
        }

        for (const [ym, amtMinor] of perMonth.entries()) {
          const amt = await this.convertSafeInTx(
            tx,
            Money.fromMinor(amtMinor, schedule.currencyCode.trim()),
            targetCurrency,
            `${ym}-01`,
          );
          reserveRecords.push({ yearMonth: ym, amountMinor: amt.amountMinor });
        }
      }
    }

    const convertedAdjustments: WhatIfAdjustmentDto[] = [];
    for (const adj of adjustments ?? []) {
      const adjCurrency = adj.currencyCode.trim();
      if (adj.amountMinor !== null && adjCurrency !== targetCurrency) {
        const converted = await this.convertSafeInTx(
          tx,
          Money.fromMinor(BigInt(adj.amountMinor), adjCurrency),
          targetCurrency,
          `${adj.startYearMonth}-01`,
        );
        convertedAdjustments.push({
          ...adj,
          amountMinor: converted.toSafeNumber(),
          currencyCode: targetCurrency,
        });
      } else {
        convertedAdjustments.push(adj);
      }
    }

    const creditCardRecords: ProjectionCreditCardItemRecord[] = [];
    if (this.creditCardProjectionPort) {
      const ccItems = await this.creditCardProjectionPort
        .listProjectionItemsInTx(tx, contextId, fromYm, toYm);
      for (const cc of ccItems) {
        const isNegative = cc.amountMinor < 0n;
        const absMoney = Money.fromMinor(
          isNegative ? -cc.amountMinor : cc.amountMinor,
          cc.currencyCode,
        );
        const convertedAbs = await this.convertSafeInTx(
          tx,
          absMoney,
          targetCurrency,
          cc.dueDate,
        );
        creditCardRecords.push({
          invoiceStatus: cc.invoiceStatus,
          dueDate: cc.dueDate,
          amountMinor: isNegative
            ? -convertedAbs.amountMinor
            : convertedAbs.amountMinor,
          categoryId: cc.categoryId,
        });
      }
    }

    const months = buildMonthlyProjections({
      fromYearMonth: fromYm,
      toYearMonth: toYm,
      openingBalanceMinor: openingBalance.amountMinor,
      entries: entryRecords,
      plannedReserves: reserveRecords,
      creditCardItems: creditCardRecords,
      adjustments: convertedAdjustments,
    });

    return {
      contextId,
      currencyCode: targetCurrency,
      from: fromYm,
      to: toYm,
      currentBankBalanceMinor: currentBankBalance.toSafeNumber(),
      months,
    };
  }

  private async convertSafeInTx(
    tx: TenantTransaction,
    amount: Money,
    targetCurrency: string,
    date: string,
  ): Promise<Money> {
    if (amount.currencyCode === targetCurrency || amount.isZero()) {
      return amount.currencyCode === targetCurrency
        ? amount
        : Money.zero(targetCurrency);
    }
    try {
      const rate = await this.currencyService.resolveRateInTx(
        tx,
        amount.currencyCode,
        targetCurrency,
        date,
      );
      return convertMoney(amount, targetCurrency, rate.rate);
    } catch {
      return Money.fromMinor(amount.amountMinor, targetCurrency);
    }
  }

  private describeAdjustmentPromotion(
    adj: typeof whatIfAdjustments.$inferSelect,
  ): string {
    const moneyText = adj.amountMinor !== null
      ? Money.fromMinor(adj.amountMinor, adj.currencyCode.trim()).format(
        "pt-BR",
      )
      : "";
    switch (adj.adjustmentType) {
      case "ADD_ONE_OFF":
        return `Criar lançamento avulso "${adj.label}" (${moneyText}) em ${adj.startYearMonth}.`;
      case "ADD_RECURRENCE":
        return `Criar nova regra de recorrência mensal "${adj.label}" (${moneyText}) a partir de ${adj.startYearMonth}.`;
      case "MODIFY_RECURRENCE":
        return `Atualizar recorrência para ${moneyText}/mês a partir de ${adj.startYearMonth}.`;
      case "SUSPEND_RECURRENCE":
        return `Pausar recorrência e cancelar ocorrências em aberto a partir de ${adj.startYearMonth}.`;
      case "ADD_COMMITMENT":
        return `Criar compromisso parcelado "${adj.label}" em ${adj.installmentsCount}x (total ${moneyText}) iniciando em ${adj.startYearMonth}.`;
      case "CATEGORY_DELTA":
        return `Aplicar variação de ${
          ((adj.deltaPercentBps ?? 0) / 100).toFixed(1)
        }% sobre lançamentos em aberto da categoria.`;
      case "ADD_PLANNED_RESERVE":
        return `Criar planejamento mensal de reserva "${adj.label}" (${moneyText}/mês) sem impacto no DRE.`;
      default:
        return adj.label;
    }
  }

  private async findSimulationOrAuditAnomaly(
    tx: TenantTransaction,
    simulationId: string,
    forUpdate = false,
  ) {
    const q = tx.db
      .select()
      .from(whatIfSimulations)
      .where(
        and(
          eq(whatIfSimulations.id, simulationId),
          eq(whatIfSimulations.organizationId, tx.organizationId),
        ),
      );
    const rows = forUpdate ? await q.for("update") : await q.limit(1);
    if (!rows[0]) {
      await this.audit.recordSecurityEvent({
        organizationId: tx.organizationId,
        actorUserId: tx.userId,
        action: "ANOMALOUS_RESOURCE_ACCESS",
        entityType: "what_if_simulation",
        entityId: simulationId,
      });
      throw new ResourceNotFoundError("Simulação financeira não encontrada.");
    }
    return rows[0];
  }

  private async findFallbackCategoryInTx(
    tx: TenantTransaction,
    contextId: string,
    nature: "INCOME" | "EXPENSE",
  ): Promise<string | null> {
    const rows = await tx.db
      .select({ id: categories.id })
      .from(categories)
      .where(
        and(
          eq(categories.organizationId, tx.organizationId),
          eq(categories.contextId, contextId),
          eq(categories.nature, nature),
          eq(categories.isActive, true),
        ),
      )
      .limit(1);
    return rows[0]?.id ?? null;
  }
}

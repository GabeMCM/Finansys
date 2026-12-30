import type {
  AnnualBudgetItemDto,
  AnnualCycleDetailDto,
  AnnualCycleDto,
  AnnualCycleMonthSummaryDto,
  AnnualCycleReviewDto,
  ConfirmCloseCycleRequest,
  ConfirmCloseCycleResponse,
  CreateAnnualCycleRequest,
  CreateManualBudgetItemRequest,
  FinancialEntryDto,
  PrepareClosureRequest,
  UpdateBudgetItemRequest,
} from "@finance/contracts";
import {
  CivilDate,
  computeIndexedAmountMinor,
  computeOperationalWindowEnd,
  CurrencyRegistry,
  daysInMonth,
  generateRecurrenceSlots,
  InstallmentSplitter,
} from "@finance/money";
import {
  and,
  asc,
  eq,
  gte,
  inArray,
  lte,
  ne,
  notInArray,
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
  DuplicateResourceError,
  ResourceNotFoundError,
} from "../../../shared/domain/errors.ts";
import type { AuditService } from "../../audit/application/audit-service.ts";
import { organizations } from "../../identity/infrastructure/schema.ts";
import {
  computeEffectiveEntryStatus,
  mapIgnoredFieldsFromRow,
} from "../../ledger/domain/balance-calculator.ts";
import { assertSubcategoryMonthlySlotsAvailableBatchInTx } from "../../ledger/application/subcategory-uniqueness.ts";
import {
  applySettledAccountsToEntryDtosInTx,
  type EntrySettledAccountsInfo,
  loadSettledAccountsByEntryIdsInTx,
} from "../../ledger/infrastructure/entry-settlement-queries.ts";
import { financialEntries } from "../../ledger/infrastructure/schema.ts";
import {
  categories,
  financialContexts,
} from "../../organization/infrastructure/schema.ts";
import {
  computeReserveDerivedBalanceMinor,
  computeSuggestedMonthlyContributionMinor,
} from "../../reserves/domain/reserve-calculator.ts";
import { computeScheduleMonthlyPlannedAmounts } from "../../reserves/domain/schedule-calculator.ts";
import {
  financialReserves,
  reserveMovements,
  reserveSchedules,
} from "../../reserves/infrastructure/schema.ts";
import {
  buildNextCycleSuggestions,
  type CarryoverCommitmentInput,
  type CycleEntryInput,
  type CycleRuleInput,
} from "../domain/cycle-suggestion-engine.ts";
import { formatIndexedCycleExplanationPT } from "../domain/revenue-indexation-engine.ts";
import {
  annualBudgetItemMonths,
  annualBudgetItems,
  annualCycles,
  financialCommitments,
  recurrenceRules,
} from "../infrastructure/schema.ts";
import {
  type RecurrenceService,
  ruleRowToCalendarSpec,
} from "./recurrence-service.ts";
import {
  extractAffectedScopeFromEntry,
  type RevenueAffectedScope,
  type RevenueIndexationCascadePort,
} from "./revenue-indexation-port.ts";

function toCycleDto(
  row: typeof annualCycles.$inferSelect,
  totals?: {
    plannedIncomeMinor: number;
    realizedIncomeMinor: number;
    plannedExpenseMinor: number;
    realizedExpenseMinor: number;
  },
): AnnualCycleDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    contextId: row.contextId,
    year: row.year,
    startDate: row.startDate,
    endDate: row.endDate,
    status: row.status as AnnualCycleDto["status"],
    closedAt: row.closedAt ? row.closedAt.toISOString() : null,
    closedByUserId: row.closedByUserId,
    hasPostCloseAdjustments: row.hasPostCloseAdjustments,
    ...(totals ?? {}),
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toEntryDto(
  row: typeof financialEntries.$inferSelect,
  today: string,
  settledInfo?: EntrySettledAccountsInfo,
): FinancialEntryDto {
  const status = row.status as FinancialEntryDto["status"];
  const remaining = row.plannedAmountMinor > row.settledAmountMinor
    ? row.plannedAmountMinor - row.settledAmountMinor
    : 0n;
  return {
    id: row.id,
    organizationId: row.organizationId,
    contextId: row.contextId,
    entryKind: row.entryKind as FinancialEntryDto["entryKind"],
    originType: row.originType as FinancialEntryDto["originType"],
    description: row.description,
    notes: row.notes,
    currencyCode: row.currencyCode.trim(),
    plannedAmountMinor: Number(row.plannedAmountMinor),
    settledAmountMinor: Number(row.settledAmountMinor),
    remainingAmountMinor: Number(remaining),
    categoryId: row.categoryId,
    subcategoryId: row.subcategoryId,
    costCenterId: row.costCenterId ?? null,
    expectedAccountId: row.expectedAccountId,
    expectedPaymentMethodId: row.expectedPaymentMethodId ?? null,
    lastSettledAccountId: settledInfo?.lastSettledAccountId ?? null,
    settledAccountIds: settledInfo?.settledAccountIds ?? [],
    lastSettledPaymentMethodId: settledInfo?.lastSettledPaymentMethodId ?? null,
    activeSettlementCount: settledInfo?.activeSettlementCount ?? 0,
    latestSettlementMovementId: settledInfo?.latestSettlementMovementId ?? null,
    latestSettlementAmountMinor: settledInfo?.latestSettlementAmountMinor ??
      null,
    latestSettlementCurrencyCode: settledInfo?.latestSettlementCurrencyCode ??
      null,
    latestSettlementEntryCurrencyMinor:
      settledInfo?.latestSettlementEntryCurrencyMinor ?? null,
    competenceDate: row.competenceDate,
    dueDate: row.dueDate,
    lastSettlementDate: row.lastSettlementDate,
    status,
    effectiveStatus: computeEffectiveEntryStatus(status, row.dueDate, today),
    dreEligible: row.dreEligible,
    recurrenceRuleId: row.recurrenceRuleId,
    isRecurrenceOverride: row.isRecurrenceOverride,
    commitmentId: row.commitmentId,
    commitmentScheduleVersion: row.commitmentScheduleVersion,
    commitmentInstallmentNo: row.commitmentInstallmentNo,
    annualCycleId: row.annualCycleId,
    closedCycleOverrideReason: row.closedCycleOverrideReason,
    amountMode: (row.amountMode as FinancialEntryDto["amountMode"]) ?? "FIXED",
    indexation: null,
    createdByUserId: row.createdByUserId,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    cancellationReason: row.cancellationReason,
    ...mapIgnoredFieldsFromRow(row),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export class AnnualCycleService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly authz: AuthorizationService,
    private readonly audit: AuditService,
    private readonly recurrenceService: RecurrenceService,
    private readonly clock: ClockPort = new SystemClock(),
    private readonly revenueIndexationPort?: RevenueIndexationCascadePort,
  ) {}

  async listAnnualCycles(
    organizationId: string,
    userId: string,
    contextId: string,
  ): Promise<AnnualCycleDto[]> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(tx, contextId, "cycle:read");

      const cycles = await tx.db
        .select()
        .from(annualCycles)
        .where(
          and(
            eq(annualCycles.organizationId, tx.organizationId),
            eq(annualCycles.contextId, contextId),
          ),
        )
        .orderBy(asc(annualCycles.year));

      const entries = await tx.db
        .select()
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            eq(financialEntries.contextId, contextId),
            notInArray(financialEntries.status, ["CANCELLED", "IGNORED"]),
          ),
        );

      return cycles.map((cycle) => {
        let plannedInc = 0n;
        let realizedInc = 0n;
        let plannedExp = 0n;
        let realizedExp = 0n;

        for (const e of entries) {
          const yr = Number(e.competenceDate.slice(0, 4));
          if (yr !== cycle.year || !e.dreEligible) continue;
          if (e.entryKind === "INCOME") {
            plannedInc += e.plannedAmountMinor;
            realizedInc += e.settledAmountMinor;
          } else {
            plannedExp += e.plannedAmountMinor;
            realizedExp += e.settledAmountMinor;
          }
        }

        return toCycleDto(cycle, {
          plannedIncomeMinor: Number(plannedInc),
          realizedIncomeMinor: Number(realizedInc),
          plannedExpenseMinor: Number(plannedExp),
          realizedExpenseMinor: Number(realizedExp),
        });
      });
    });
  }

  async createAnnualCycle(
    organizationId: string,
    userId: string,
    contextId: string,
    input: CreateAnnualCycleRequest,
  ): Promise<AnnualCycleDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(tx, contextId, "cycle:manage");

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

      const existing = await tx.db
        .select({ id: annualCycles.id })
        .from(annualCycles)
        .where(
          and(
            eq(annualCycles.organizationId, tx.organizationId),
            eq(annualCycles.contextId, contextId),
            eq(annualCycles.year, input.year),
          ),
        )
        .limit(1);

      if (existing[0]) {
        throw new DuplicateResourceError(
          `Já existe um ciclo anual cadastrado para ${input.year} neste contexto.`,
          "ANNUAL_CYCLE_ALREADY_EXISTS",
        );
      }

      const startDate = `${input.year}-01-01`;
      const endDate = `${input.year}-12-31`;
      const cycleId = generateUuidV7();

      const [created] = await tx.db
        .insert(annualCycles)
        .values({
          id: cycleId,
          organizationId: tx.organizationId,
          contextId,
          year: input.year,
          startDate,
          endDate,
          status: input.status,
          createdByUserId: tx.userId,
        })
        .returning();

      // Link existing entries in this year (e.g. multi-year commitment installments)
      await tx.db
        .update(financialEntries)
        .set({ annualCycleId: cycleId })
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            eq(financialEntries.contextId, contextId),
            gte(financialEntries.competenceDate, startDate),
            lte(financialEntries.competenceDate, endDate),
          ),
        );

      if (input.status === "ACTIVE" && input.seedFromActiveRules) {
        await this.materializeMissingActiveRecurrencesForCycleInTx(
          tx,
          contextId,
          created,
        );
      }

      await this.audit.log(tx, {
        contextId,
        action: "ANNUAL_CYCLE_CREATED",
        entityType: "annual_cycle",
        entityId: cycleId,
        afterState: { year: input.year, status: input.status },
      });

      return toCycleDto(created);
    });
  }

  async getAnnualCycleDetail(
    organizationId: string,
    userId: string,
    contextId: string,
    year: number,
  ): Promise<AnnualCycleDetailDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(tx, contextId, "cycle:read");
      const cycle = await this.findCycleByYearOrThrow(tx, contextId, year);
      return await this.buildCycleDetailInTx(tx, cycle);
    });
  }

  async prepareClosure(
    organizationId: string,
    userId: string,
    contextId: string,
    year: number,
    input: PrepareClosureRequest,
  ): Promise<AnnualCycleReviewDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(tx, contextId, "cycle:close");

      const closingCycle = await this.findCycleByYearOrThrow(
        tx,
        contextId,
        year,
        true,
      );
      if (closingCycle.status === "CLOSED") {
        throw new DomainInvariantError(
          `O ciclo anual de ${year} já está fechado.`,
          "ANNUAL_CYCLE_NOT_CLOSABLE",
        );
      }

      const nextYear = year + 1;
      const nextStart = `${nextYear}-01-01`;
      const nextEnd = `${nextYear}-12-31`;

      const nextCycleRows = await tx.db
        .select()
        .from(annualCycles)
        .where(
          and(
            eq(annualCycles.organizationId, tx.organizationId),
            eq(annualCycles.contextId, contextId),
            eq(annualCycles.year, nextYear),
          ),
        )
        .for("update");

      let nextCycle = nextCycleRows[0];
      if (!nextCycle) {
        const [insertedNext] = await tx.db
          .insert(annualCycles)
          .values({
            id: generateUuidV7(),
            organizationId: tx.organizationId,
            contextId,
            year: nextYear,
            startDate: nextStart,
            endDate: nextEnd,
            status: "PLANNING",
            createdByUserId: tx.userId,
          })
          .returning();
        nextCycle = insertedNext;
      }

      if (nextCycle.status === "CLOSED") {
        throw new DomainInvariantError(
          `O ciclo de ${nextYear} já está fechado e não pode receber revisão orçamentária.`,
          "ANNUAL_CYCLE_NOT_CLOSABLE",
        );
      }

      // Remove non-manual previous draft items to make prepare-closure idempotent
      await tx.db
        .delete(annualBudgetItems)
        .where(
          and(
            eq(annualBudgetItems.organizationId, tx.organizationId),
            eq(annualBudgetItems.annualCycleId, nextCycle.id),
            ne(annualBudgetItems.sourceType, "MANUAL_BUDGET"),
          ),
        );

      const [rules, closingEntries, commitments, nextYearInstallmentEntries] =
        await Promise.all([
          tx.db
            .select()
            .from(recurrenceRules)
            .where(
              and(
                eq(recurrenceRules.organizationId, tx.organizationId),
                eq(recurrenceRules.contextId, contextId),
                eq(recurrenceRules.status, "ACTIVE"),
              ),
            ),
          tx.db
            .select()
            .from(financialEntries)
            .where(
              and(
                eq(financialEntries.organizationId, tx.organizationId),
                eq(financialEntries.contextId, contextId),
                gte(financialEntries.competenceDate, closingCycle.startDate),
                lte(financialEntries.competenceDate, closingCycle.endDate),
              ),
            ),
          tx.db
            .select()
            .from(financialCommitments)
            .where(
              and(
                eq(financialCommitments.organizationId, tx.organizationId),
                eq(financialCommitments.contextId, contextId),
                ne(financialCommitments.status, "CANCELLED"),
              ),
            ),
          tx.db
            .select()
            .from(financialEntries)
            .where(
              and(
                eq(financialEntries.organizationId, tx.organizationId),
                eq(financialEntries.contextId, contextId),
                gte(financialEntries.competenceDate, nextStart),
                lte(financialEntries.competenceDate, nextEnd),
                inArray(financialEntries.status, ["PLANNED", "PENDING"]),
              ),
            ),
        ]);

      const ruleTargetLabels = this.revenueIndexationPort
        ? await this.revenueIndexationPort.resolveRecurrenceTargetLabelsMapInTx(
          tx,
          rules,
        )
        : new Map<string, string>();

      const ruleInputs: CycleRuleInput[] = rules.map((r) => {
        const settledForRule = closingEntries
          .filter((e) => e.recurrenceRuleId === r.id && e.status === "SETTLED")
          .sort((a, b) =>
            (b.lastSettlementDate ?? b.dueDate).localeCompare(
              a.lastSettlementDate ?? a.dueDate,
            )
          );
        const latest = settledForRule[0];
        const updatedAfterLastSettlement = latest
          ? r.updatedAt.getTime() > latest.updatedAt.getTime() &&
            r.defaultAmountMinor !== latest.settledAmountMinor
          : false;

        return {
          id: r.id,
          description: r.description,
          entryKind: r.entryKind as CycleRuleInput["entryKind"],
          accountNature: r.accountNature as CycleRuleInput["accountNature"],
          defaultAmountMinor: r.defaultAmountMinor,
          currencyCode: r.currencyCode.trim(),
          categoryId: r.categoryId,
          subcategoryId: r.subcategoryId,
          calendarSpec: ruleRowToCalendarSpec(r),
          updatedAfterLastSettlement,
          amountMode: (r.amountMode as CycleRuleInput["amountMode"]) ?? "FIXED",
          indexPercentageBps: r.indexPercentageBps,
          indexTargetType: r
            .indexTargetType as CycleRuleInput["indexTargetType"],
          indexBaseRecurrenceRuleId: r.indexBaseRecurrenceRuleId,
          indexBaseCategoryId: r.indexBaseCategoryId,
          indexBaseSubcategoryId: r.indexBaseSubcategoryId,
          indexTargetLabel: ruleTargetLabels.get(r.id) ?? null,
        };
      });

      const entryInputs: CycleEntryInput[] = closingEntries.map((e) => ({
        recurrenceRuleId: e.recurrenceRuleId,
        commitmentId: e.commitmentId,
        categoryId: e.categoryId,
        entryKind: e.entryKind as "INCOME" | "EXPENSE",
        plannedAmountMinor: e.plannedAmountMinor,
        settledAmountMinor: e.settledAmountMinor,
        competenceDate: e.competenceDate,
        dueDate: e.dueDate,
        status: e.status,
      }));

      const commitmentInputs: CarryoverCommitmentInput[] = commitments.map((
        c,
      ) => ({
        id: c.id,
        name: c.name,
        direction: c.direction as "PAYABLE" | "RECEIVABLE",
        categoryId: c.categoryId,
        subcategoryId: c.subcategoryId,
        currencyCode: c.currencyCode.trim(),
        nextYearInstallments: nextYearInstallmentEntries
          .filter((e) => e.commitmentId === c.id)
          .map((e) => ({
            competenceDate: e.competenceDate,
            amountMinor: e.plannedAmountMinor,
          })),
      }));

      const plans = buildNextCycleSuggestions({
        closingYear: year,
        nextYear,
        rules: ruleInputs,
        closingYearEntries: entryInputs,
        commitments: commitmentInputs,
        includeReserveSuggestions: input.includeReserveSuggestions,
      });

      for (const plan of plans) {
        const itemId = generateUuidV7();
        await tx.db.insert(annualBudgetItems).values({
          id: itemId,
          organizationId: tx.organizationId,
          contextId,
          annualCycleId: nextCycle.id,
          itemKind: plan.itemKind,
          sourceType: plan.sourceType,
          recurrenceRuleId: plan.recurrenceRuleId,
          commitmentId: plan.commitmentId,
          categoryId: plan.categoryId,
          subcategoryId: plan.subcategoryId,
          label: plan.label,
          accountNature: plan.accountNature,
          currencyCode: plan.currencyCode,
          previousCycleProjectedMinor: plan.previousCycleProjectedMinor,
          previousCycleRealizedMinor: plan.previousCycleRealizedMinor,
          previousCycleMonthlyAvgMinor: plan.previousCycleMonthlyAvgMinor,
          previousCycleOccurrencesCount: plan.previousCycleOccurrencesCount,
          suggestionReasonCode: plan.suggestionReasonCode,
          suggestionExplanation: plan.suggestionExplanation,
          reviewStatus: plan.reviewStatus,
          amountMode: plan.amountMode ?? "FIXED",
          indexPercentageBps: plan.indexPercentageBps ?? null,
          indexTargetType: plan.indexTargetType ?? null,
          indexBaseRecurrenceRuleId: plan.indexBaseRecurrenceRuleId ?? null,
          indexBaseCategoryId: plan.indexBaseCategoryId ?? null,
          indexBaseSubcategoryId: plan.indexBaseSubcategoryId ?? null,
        });

        await tx.db.insert(annualBudgetItemMonths).values(
          plan.monthlySuggestedMinor.map((amt, idx) => ({
            id: generateUuidV7(),
            organizationId: tx.organizationId,
            budgetItemId: itemId,
            monthNumber: idx + 1,
            suggestedAmountMinor: amt,
            confirmedAmountMinor: amt,
          })),
        );
      }

      // Stage 4 integration (RF-042): carry over ACTIVE financial reserves without recreating COMPLETED/CANCELLED
      if (input.includeReserveSuggestions) {
        const [activeReserves, survivingReserveItems] = await Promise.all([
          tx.db
            .select()
            .from(financialReserves)
            .where(
              and(
                eq(financialReserves.organizationId, tx.organizationId),
                eq(financialReserves.contextId, contextId),
                eq(financialReserves.status, "ACTIVE"),
              ),
            )
            .orderBy(asc(financialReserves.createdAt)),
          tx.db
            .select({ reserveId: annualBudgetItems.reserveId })
            .from(annualBudgetItems)
            .where(
              and(
                eq(annualBudgetItems.organizationId, tx.organizationId),
                eq(annualBudgetItems.annualCycleId, nextCycle.id),
                sql`${annualBudgetItems.reserveId} IS NOT NULL`,
              ),
            ),
        ]);

        const existingReserveIds = new Set(
          survivingReserveItems
            .map((r) => r.reserveId)
            .filter((id): id is string => Boolean(id)),
        );

        const eligibleReserves = activeReserves.filter((r) =>
          !existingReserveIds.has(r.id)
        );
        if (eligibleReserves.length > 0) {
          const resIds = eligibleReserves.map((r) => r.id);
          const [movRows, schedRows] = await Promise.all([
            tx.db
              .select({
                reserveId: reserveMovements.reserveId,
                direction: reserveMovements.direction,
                amountMinor: reserveMovements.amountMinor,
                movementType: reserveMovements.movementType,
                movementDate: reserveMovements.movementDate,
                reversedByMovementId: reserveMovements.reversedByMovementId,
              })
              .from(reserveMovements)
              .where(
                and(
                  eq(reserveMovements.organizationId, tx.organizationId),
                  inArray(reserveMovements.reserveId, resIds),
                ),
              ),
            tx.db
              .select()
              .from(reserveSchedules)
              .where(
                and(
                  eq(reserveSchedules.organizationId, tx.organizationId),
                  inArray(reserveSchedules.reserveId, resIds),
                  eq(reserveSchedules.status, "ACTIVE"),
                ),
              ),
          ]);

          const schedMap = new Map(schedRows.map((s) => [s.reserveId, s]));
          const nextRefDate = CivilDate.fromParts(nextYear, 1, 1);

          for (const res of eligibleReserves) {
            const resMovs = movRows.filter((m) => m.reserveId === res.id);
            const accumulatedBalance = computeReserveDerivedBalanceMinor(
              resMovs,
            );
            let prevRealized = 0n;
            for (const m of resMovs) {
              if (
                m.movementType === "CONTRIBUTION" &&
                m.reversedByMovementId === null &&
                m.movementDate >= closingCycle.startDate &&
                m.movementDate <= closingCycle.endDate
              ) {
                prevRealized += m.amountMinor;
              }
            }

            const activeSched = schedMap.get(res.id);
            let monthlyAmounts: bigint[];
            let prevProjected = 0n;
            if (activeSched) {
              monthlyAmounts = computeScheduleMonthlyPlannedAmounts({
                spec: {
                  frequency: activeSched.frequency as
                    | "WEEKLY"
                    | "BIWEEKLY_14D"
                    | "SEMI_MONTHLY"
                    | "MONTHLY"
                    | "BIMONTHLY"
                    | "QUARTERLY"
                    | "SEMIANNUAL"
                    | "ANNUAL"
                    | "CUSTOM",
                  customIntervalUnit: (activeSched.customIntervalUnit as
                    | "DAY"
                    | "WEEK"
                    | "MONTH"
                    | null) ?? null,
                  customIntervalValue: activeSched.customIntervalValue ?? null,
                  nominalDay: activeSched.nominalDay,
                  semiMonthlySecondDay: activeSched.semiMonthlySecondDay ??
                    null,
                  shortMonthPolicy: activeSched.shortMonthPolicy as
                    | "LAST_CALENDAR_DAY"
                    | "LAST_BUSINESS_DAY",
                  weekendPolicy: activeSched.weekendPolicy as
                    | "KEEP"
                    | "PREVIOUS_FRIDAY"
                    | "NEXT_MONDAY",
                  startDate: activeSched.startDate,
                  endDate: activeSched.endDate ?? null,
                },
                plannedAmountMinor: activeSched.plannedAmountMinor,
                skippedOccurrenceKeys: Array.isArray(
                    activeSched.skippedOccurrenceKeys,
                  )
                  ? activeSched.skippedOccurrenceKeys
                  : [],
                year: nextYear,
              });
              const prevYearAmounts = computeScheduleMonthlyPlannedAmounts({
                spec: {
                  frequency: activeSched.frequency as
                    | "WEEKLY"
                    | "BIWEEKLY_14D"
                    | "SEMI_MONTHLY"
                    | "MONTHLY"
                    | "BIMONTHLY"
                    | "QUARTERLY"
                    | "SEMIANNUAL"
                    | "ANNUAL"
                    | "CUSTOM",
                  customIntervalUnit: (activeSched.customIntervalUnit as
                    | "DAY"
                    | "WEEK"
                    | "MONTH"
                    | null) ?? null,
                  customIntervalValue: activeSched.customIntervalValue ?? null,
                  nominalDay: activeSched.nominalDay,
                  semiMonthlySecondDay: activeSched.semiMonthlySecondDay ??
                    null,
                  shortMonthPolicy: activeSched.shortMonthPolicy as
                    | "LAST_CALENDAR_DAY"
                    | "LAST_BUSINESS_DAY",
                  weekendPolicy: activeSched.weekendPolicy as
                    | "KEEP"
                    | "PREVIOUS_FRIDAY"
                    | "NEXT_MONDAY",
                  startDate: activeSched.startDate,
                  endDate: activeSched.endDate ?? null,
                },
                plannedAmountMinor: activeSched.plannedAmountMinor,
                skippedOccurrenceKeys: Array.isArray(
                    activeSched.skippedOccurrenceKeys,
                  )
                  ? activeSched.skippedOccurrenceKeys
                  : [],
                year,
              });
              prevProjected = prevYearAmounts.reduce((a, b) => a + b, 0n);
            } else {
              const targetDate = res.targetDate
                ? CivilDate.parse(res.targetDate)
                : null;
              const suggested = computeSuggestedMonthlyContributionMinor({
                status: res.status,
                targetAmountMinor: res.targetAmountMinor,
                targetDate,
                accumulatedBalanceMinor: accumulatedBalance,
                referenceDate: nextRefDate,
              });
              const monthlyAmt = suggested !== null
                ? suggested
                : (res.plannedMonthlyContributionMinor ?? 0n);
              monthlyAmounts = Array.from({ length: 12 }, (_, idx) => {
                if (
                  targetDate &&
                  (targetDate.year < nextYear ||
                    (targetDate.year === nextYear &&
                      idx + 1 > targetDate.month))
                ) {
                  return 0n;
                }
                return monthlyAmt;
              });
              prevProjected = (res.plannedMonthlyContributionMinor ?? 0n) * 12n;
            }

            const itemId = generateUuidV7();
            await tx.db.insert(annualBudgetItems).values({
              id: itemId,
              organizationId: tx.organizationId,
              contextId,
              annualCycleId: nextCycle.id,
              itemKind: "PLANNED_RESERVE",
              sourceType: "PLANNED_RESERVE",
              reserveId: res.id,
              label: res.name,
              accountNature: "FIXED_CONTRACT",
              currencyCode: res.currencyCode.trim(),
              previousCycleProjectedMinor: prevProjected,
              previousCycleRealizedMinor: prevRealized,
              previousCycleMonthlyAvgMinor: prevRealized / 12n,
              previousCycleOccurrencesCount: resMovs.filter((m) =>
                m.movementType === "CONTRIBUTION" &&
                m.reversedByMovementId === null &&
                m.movementDate >= closingCycle.startDate &&
                m.movementDate <= closingCycle.endDate
              ).length,
              suggestionReasonCode: "ACTIVE_RESERVE_CARRYOVER",
              suggestionExplanation:
                `Reserva ativa carregada de ${year} com saldo acumulado preservado.`,
              reviewStatus: "PENDING_REVIEW",
            });

            await tx.db.insert(annualBudgetItemMonths).values(
              monthlyAmounts.map((amt, idx) => ({
                id: generateUuidV7(),
                organizationId: tx.organizationId,
                budgetItemId: itemId,
                monthNumber: idx + 1,
                suggestedAmountMinor: amt,
                confirmedAmountMinor: amt,
              })),
            );
          }
        }
      }

      return await this.buildClosureReviewInTx(tx, closingCycle, nextCycle);
    });
  }

  async getClosureReview(
    organizationId: string,
    userId: string,
    contextId: string,
    year: number,
  ): Promise<AnnualCycleReviewDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(tx, contextId, "cycle:read");
      const closingCycle = await this.findCycleByYearOrThrow(
        tx,
        contextId,
        year,
      );
      const nextCycle = await this.findCycleByYearOrThrow(
        tx,
        contextId,
        year + 1,
      );
      return await this.buildClosureReviewInTx(tx, closingCycle, nextCycle);
    });
  }

  async updateBudgetItem(
    organizationId: string,
    userId: string,
    contextId: string,
    year: number,
    itemId: string,
    input: UpdateBudgetItemRequest,
  ): Promise<AnnualBudgetItemDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(tx, contextId, "cycle:close");
      const nextCycle = await this.findCycleByYearOrThrow(
        tx,
        contextId,
        year + 1,
      );
      if (nextCycle.status === "CLOSED") {
        throw new DomainInvariantError(
          `O ciclo de ${year + 1} está fechado.`,
          "ANNUAL_CYCLE_NOT_CLOSABLE",
        );
      }

      const itemRows = await tx.db
        .select()
        .from(annualBudgetItems)
        .where(
          and(
            eq(annualBudgetItems.id, itemId),
            eq(annualBudgetItems.organizationId, tx.organizationId),
            eq(annualBudgetItems.annualCycleId, nextCycle.id),
          ),
        )
        .for("update");

      const item = itemRows[0];
      if (!item) {
        throw new ResourceNotFoundError("Item orçamentário não encontrado.");
      }

      if (
        input.reviewStatus === "EXCLUDED" &&
        item.sourceType === "COMMITMENT_CARRYOVER" &&
        item.commitmentId
      ) {
        const commRows = await tx.db
          .select({ status: financialCommitments.status })
          .from(financialCommitments)
          .where(eq(financialCommitments.id, item.commitmentId))
          .limit(1);
        if (commRows[0]?.status === "ACTIVE") {
          throw new DomainInvariantError(
            "Compromissos limitados ativos não podem ser excluídos silenciosamente da revisão anual. Renegocie ou cancele o compromisso diretamente.",
          );
        }
      }

      await tx.db
        .update(annualBudgetItems)
        .set({
          reviewStatus: input.reviewStatus,
          adjustmentJustification: input.adjustmentJustification !== undefined
            ? input.adjustmentJustification
            : item.adjustmentJustification,
          updatedAt: new Date(),
        })
        .where(eq(annualBudgetItems.id, itemId));

      for (let m = 0; m < 12; m++) {
        await tx.db
          .update(annualBudgetItemMonths)
          .set({ confirmedAmountMinor: BigInt(input.confirmedMonthlyMinor[m]) })
          .where(
            and(
              eq(annualBudgetItemMonths.organizationId, tx.organizationId),
              eq(annualBudgetItemMonths.budgetItemId, itemId),
              eq(annualBudgetItemMonths.monthNumber, m + 1),
            ),
          );
      }

      if (item.itemKind === "INCOME") {
        await this.recalculateDependentIndexedBudgetItemsInTx(
          tx,
          nextCycle.id,
          nextCycle.year,
        );
      }

      return await this.loadSingleBudgetItemDtoInTx(tx, itemId);
    });
  }

  async acceptAllBudgetItems(
    organizationId: string,
    userId: string,
    contextId: string,
    year: number,
  ): Promise<{ acceptedCount: number }> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(tx, contextId, "cycle:close");
      const nextCycle = await this.findCycleByYearOrThrow(
        tx,
        contextId,
        year + 1,
      );
      if (nextCycle.status === "CLOSED") {
        throw new DomainInvariantError(
          `O ciclo de ${year + 1} está fechado.`,
          "ANNUAL_CYCLE_NOT_CLOSABLE",
        );
      }

      const updated = await tx.db
        .update(annualBudgetItems)
        .set({ reviewStatus: "ACCEPTED", updatedAt: new Date() })
        .where(
          and(
            eq(annualBudgetItems.organizationId, tx.organizationId),
            eq(annualBudgetItems.annualCycleId, nextCycle.id),
            eq(annualBudgetItems.reviewStatus, "PENDING_REVIEW"),
            ne(annualBudgetItems.accountNature, "NO_HISTORY"),
          ),
        )
        .returning({ id: annualBudgetItems.id });

      return { acceptedCount: updated.length };
    });
  }

  async createManualBudgetItem(
    organizationId: string,
    userId: string,
    contextId: string,
    year: number,
    input: CreateManualBudgetItemRequest,
  ): Promise<AnnualBudgetItemDto> {
    const currencyCode = CurrencyRegistry.get(input.currencyCode).code;

    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(tx, contextId, "cycle:close");
      const nextCycle = await this.findCycleByYearOrThrow(
        tx,
        contextId,
        year + 1,
      );
      if (nextCycle.status === "CLOSED") {
        throw new DomainInvariantError(
          `O ciclo de ${year + 1} está fechado.`,
          "ANNUAL_CYCLE_NOT_CLOSABLE",
        );
      }

      const itemId = generateUuidV7();
      await tx.db.insert(annualBudgetItems).values({
        id: itemId,
        organizationId: tx.organizationId,
        contextId,
        annualCycleId: nextCycle.id,
        itemKind: input.itemKind,
        sourceType: input.itemKind === "PLANNED_RESERVE"
          ? "PLANNED_RESERVE"
          : "MANUAL_BUDGET",
        categoryId: input.categoryId ?? null,
        subcategoryId: input.subcategoryId ?? null,
        label: input.label,
        accountNature: "NO_HISTORY",
        currencyCode,
        suggestionReasonCode: "MANUAL_ADDITION",
        suggestionExplanation: "Projeção manual adicionada durante a revisão.",
        adjustmentJustification: input.adjustmentJustification ?? null,
        reviewStatus: "MANUAL",
      });

      await tx.db.insert(annualBudgetItemMonths).values(
        input.confirmedMonthlyMinor.map((amt, idx) => ({
          id: generateUuidV7(),
          organizationId: tx.organizationId,
          budgetItemId: itemId,
          monthNumber: idx + 1,
          suggestedAmountMinor: BigInt(amt),
          confirmedAmountMinor: BigInt(amt),
        })),
      );

      if (input.itemKind === "INCOME") {
        await this.recalculateDependentIndexedBudgetItemsInTx(
          tx,
          nextCycle.id,
          nextCycle.year,
        );
      }

      return await this.loadSingleBudgetItemDtoInTx(tx, itemId);
    });
  }

  async deleteBudgetItem(
    organizationId: string,
    userId: string,
    contextId: string,
    year: number,
    itemId: string,
  ): Promise<void> {
    await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(tx, contextId, "cycle:close");
      const nextCycle = await this.findCycleByYearOrThrow(
        tx,
        contextId,
        year + 1,
      );
      if (nextCycle.status === "CLOSED") {
        throw new DomainInvariantError(
          `O ciclo de ${year + 1} está fechado.`,
          "ANNUAL_CYCLE_NOT_CLOSABLE",
        );
      }

      const rows = await tx.db
        .select()
        .from(annualBudgetItems)
        .where(
          and(
            eq(annualBudgetItems.id, itemId),
            eq(annualBudgetItems.organizationId, tx.organizationId),
            eq(annualBudgetItems.annualCycleId, nextCycle.id),
          ),
        )
        .limit(1);

      const item = rows[0];
      if (!item) {
        throw new ResourceNotFoundError("Item orçamentário não encontrado.");
      }

      if (
        item.sourceType === "COMMITMENT_CARRYOVER" && item.commitmentId
      ) {
        const commRows = await tx.db
          .select({ status: financialCommitments.status })
          .from(financialCommitments)
          .where(eq(financialCommitments.id, item.commitmentId))
          .limit(1);
        if (commRows[0]?.status === "ACTIVE") {
          throw new DomainInvariantError(
            "Compromissos limitados ativos não podem ser removidos do próximo ciclo.",
          );
        }
      }

      await tx.db
        .delete(annualBudgetItems)
        .where(eq(annualBudgetItems.id, itemId));

      if (item.itemKind === "INCOME") {
        await this.recalculateDependentIndexedBudgetItemsInTx(
          tx,
          nextCycle.id,
          nextCycle.year,
        );
      }
    });
  }

  /**
   * Atomically closes year Y (persisting immutable closure_snapshot) and activates Y+1
   * with idempotent occurrence generation and zero duplication of commitments (RF-031.3, PD-05).
   */
  async confirmCloseCycle(
    organizationId: string,
    userId: string,
    contextId: string,
    year: number,
    input: ConfirmCloseCycleRequest,
  ): Promise<ConfirmCloseCycleResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(tx, contextId, "cycle:close");

      const closingCycle = await this.findCycleByYearOrThrow(
        tx,
        contextId,
        year,
        true,
      );
      if (closingCycle.status === "CLOSED") {
        throw new DomainInvariantError(
          `O ciclo anual de ${year} já está fechado.`,
          "ANNUAL_CYCLE_NOT_CLOSABLE",
        );
      }

      const nextCycle = await this.findCycleByYearOrThrow(
        tx,
        contextId,
        year + 1,
        true,
      );
      if (nextCycle.status === "CLOSED") {
        throw new DomainInvariantError(
          `O ciclo de ${year + 1} já está fechado.`,
          "ANNUAL_CYCLE_NOT_CLOSABLE",
        );
      }

      // 1. Freeze closing year Y with immutable snapshot
      const detail = await this.buildCycleDetailInTx(tx, closingCycle);
      const openObs = await this.findOpenObligationsInCycleInTx(
        tx,
        closingCycle,
      );
      const snapshotTotals = detail.months.reduce(
        (acc, m) => ({
          plannedIncomeMinor: acc.plannedIncomeMinor + m.plannedIncomeMinor,
          realizedIncomeMinor: acc.realizedIncomeMinor + m.realizedIncomeMinor,
          plannedExpenseMinor: acc.plannedExpenseMinor + m.plannedExpenseMinor,
          realizedExpenseMinor: acc.realizedExpenseMinor +
            m.realizedExpenseMinor,
          plannedReserveMinor: acc.plannedReserveMinor + m.plannedReserveMinor,
        }),
        {
          plannedIncomeMinor: 0,
          realizedIncomeMinor: 0,
          plannedExpenseMinor: 0,
          realizedExpenseMinor: 0,
          plannedReserveMinor: 0,
        },
      );
      const snapshot: Record<string, unknown> = {
        year,
        closedAt: new Date().toISOString(),
        openObligationsPolicy: input.openObligationsPolicy,
        openObligationIds: openObs.map((o) => o.id),
        totals: snapshotTotals,
        months: detail.months,
      };

      const [closedCycle] = await tx.db
        .update(annualCycles)
        .set({
          status: "CLOSED",
          closedAt: new Date(),
          closedByUserId: tx.userId,
          closureSnapshot: snapshot,
          updatedAt: new Date(),
        })
        .where(eq(annualCycles.id, closingCycle.id))
        .returning();

      // 2. Activate Y+1
      const [activeNextCycle] = await tx.db
        .update(annualCycles)
        .set({
          status: "ACTIVE",
          updatedAt: new Date(),
        })
        .where(eq(annualCycles.id, nextCycle.id))
        .returning();

      // 3. Apply confirmed budget items into Y+1
      const reviewItems = await this.loadBudgetItemsForCycleInTx(
        tx,
        nextCycle.id,
      );
      const [ctxRows, orgRows] = await Promise.all([
        tx.db
          .select({ timezone: financialContexts.timezone })
          .from(financialContexts)
          .where(eq(financialContexts.id, contextId))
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

      let generatedEntriesCount = 0;
      let linkedCommitmentsCount = 0;

      const orderedReviewItems = [...reviewItems].sort((a, b) => {
        const rank = (it: AnnualBudgetItemDto) =>
          it.itemKind === "INCOME"
            ? 0
            : it.amountMode === "PERCENTAGE_OF_REVENUE"
            ? 2
            : 1;
        return rank(a) - rank(b);
      });
      const incomeScopesForCascade: RevenueAffectedScope[] = [];
      const reviewedRuleIds = new Set<string>();

      for (const item of orderedReviewItems) {
        if (item.recurrenceRuleId) {
          reviewedRuleIds.add(item.recurrenceRuleId);
        }
        if (item.reviewStatus === "EXCLUDED") continue;

        if (
          item.sourceType === "RECURRENCE_SUGGESTION" && item.recurrenceRuleId
        ) {
          const ruleRows = await tx.db
            .select()
            .from(recurrenceRules)
            .where(eq(recurrenceRules.id, item.recurrenceRuleId))
            .limit(1);
          const rule = ruleRows[0];
          if (rule && rule.status === "ACTIVE") {
            const gen = await this.recurrenceService.generateForRangeInTx(
              tx,
              rule,
              CivilDate.parse(activeNextCycle.startDate),
              CivilDate.parse(activeNextCycle.endDate),
              activeNextCycle.id,
            );
            generatedEntriesCount += gen.generatedCount;

            const shouldApplyMonthlyOverrides = !(
              rule.entryKind === "EXPENSE" &&
              rule.amountMode === "PERCENTAGE_OF_REVENUE" &&
              item.reviewStatus !== "ADJUSTED"
            );

            if (shouldApplyMonthlyOverrides) {
              // Apply per-month overrides confirmed during review without multiplying multi-occurrence rules
              for (const m of item.months) {
                const confirmedTotal = BigInt(m.confirmedAmountMinor);
                const monthPrefix = `${year + 1}-${
                  String(m.monthNumber).padStart(2, "0")
                }`;
                const lastDay = daysInMonth(year + 1, m.monthNumber);
                const monthEnd = `${monthPrefix}-${
                  String(lastDay).padStart(2, "0")
                }`;

                const monthOccurrences = await tx.db
                  .select()
                  .from(financialEntries)
                  .where(
                    and(
                      eq(financialEntries.organizationId, tx.organizationId),
                      eq(financialEntries.recurrenceRuleId, rule.id),
                      inArray(financialEntries.status, ["PLANNED", "PENDING"]),
                      gte(financialEntries.competenceDate, `${monthPrefix}-01`),
                      lte(financialEntries.competenceDate, monthEnd),
                    ),
                  )
                  .orderBy(
                    asc(financialEntries.dueDate),
                    asc(financialEntries.id),
                  );

                if (monthOccurrences.length === 0) continue;

                const quotas = monthOccurrences.length === 1
                  ? [confirmedTotal]
                  : InstallmentSplitter.splitMinor(
                    confirmedTotal,
                    monthOccurrences.length,
                  );

                for (let i = 0; i < monthOccurrences.length; i++) {
                  const occ = monthOccurrences[i];
                  const quota = quotas[i];
                  if (occ.plannedAmountMinor !== quota) {
                    const [updOcc] = await tx.db
                      .update(financialEntries)
                      .set({
                        plannedAmountMinor: quota,
                        isRecurrenceOverride: quota !== rule.defaultAmountMinor,
                        updatedAt: new Date(),
                      })
                      .where(eq(financialEntries.id, occ.id))
                      .returning();
                    if (rule.entryKind === "INCOME" && updOcc) {
                      incomeScopesForCascade.push(
                        extractAffectedScopeFromEntry(updOcc),
                      );
                    }
                  }
                }
              }
            }
          }
        } else if (
          item.sourceType === "COMMITMENT_CARRYOVER" && item.commitmentId
        ) {
          // Only link already-materialized Y+1 installments — ZERO duplication!
          const linked = await tx.db
            .update(financialEntries)
            .set({ annualCycleId: activeNextCycle.id, updatedAt: new Date() })
            .where(
              and(
                eq(financialEntries.organizationId, tx.organizationId),
                eq(financialEntries.contextId, contextId),
                eq(financialEntries.commitmentId, item.commitmentId),
                gte(financialEntries.competenceDate, activeNextCycle.startDate),
                lte(financialEntries.competenceDate, activeNextCycle.endDate),
              ),
            )
            .returning({ id: financialEntries.id });
          if (linked.length > 0) linkedCommitmentsCount += 1;
        } else if (
          item.sourceType === "MANUAL_BUDGET" &&
          item.itemKind !== "PLANNED_RESERVE"
        ) {
          const entryKind = item.itemKind as "INCOME" | "EXPENSE";
          const catId = item.categoryId ??
            await this.findFallbackCategoryInTx(tx, contextId, entryKind);
          if (!catId) continue;

          const manualValues = [];
          for (const m of item.months) {
            if (m.confirmedAmountMinor <= 0) continue;
            const mm = String(m.monthNumber).padStart(2, "0");
            const compDate = `${year + 1}-${mm}-01`;
            const due = CivilDate.parse(`${year + 1}-${mm}-10`);
            manualValues.push({
              id: generateUuidV7(),
              organizationId: tx.organizationId,
              contextId,
              entryKind,
              originType: "MANUAL",
              description: item.label,
              notes: item.adjustmentJustification,
              currencyCode: item.currencyCode,
              plannedAmountMinor: BigInt(m.confirmedAmountMinor),
              settledAmountMinor: 0n,
              categoryId: catId,
              subcategoryId: item.subcategoryId,
              competenceDate: compDate,
              dueDate: due.toString(),
              status: due.isOnOrBefore(windowEnd) ? "PENDING" : "PLANNED",
              dreEligible: true,
              annualCycleId: activeNextCycle.id,
              createdByUserId: tx.userId,
            });
          }
          if (manualValues.length > 0) {
            if (item.subcategoryId) {
              await assertSubcategoryMonthlySlotsAvailableBatchInTx(
                tx,
                manualValues.map((mv) => ({
                  contextId,
                  entryKind,
                  subcategoryId: item.subcategoryId,
                  competenceMonth: mv.competenceDate.slice(0, 7),
                })),
              );
            }
            const insertedManual = await tx.db
              .insert(financialEntries)
              .values(manualValues)
              .returning();
            generatedEntriesCount += insertedManual.length;
            if (entryKind === "INCOME") {
              for (const ins of insertedManual) {
                incomeScopesForCascade.push(extractAffectedScopeFromEntry(ins));
              }
            }
          }
        }
        // PLANNED_RESERVE items stay purely in annual_budget_items (never create EXPENSE entries — PD-04!)
      }

      generatedEntriesCount += await this
        .materializeMissingActiveRecurrencesForCycleInTx(
          tx,
          contextId,
          activeNextCycle,
          reviewedRuleIds,
        );

      if (incomeScopesForCascade.length > 0 && this.revenueIndexationPort) {
        await this.revenueIndexationPort.recalculateForRevenueMutationInTx(
          tx,
          incomeScopesForCascade,
        );
      }

      await this.audit.log(tx, {
        contextId,
        action: "ANNUAL_CYCLE_CLOSED",
        entityType: "annual_cycle",
        entityId: closedCycle.id,
        afterState: {
          closedYear: year,
          openObligationsKeptCount: openObs.length,
        },
      });

      await this.audit.log(tx, {
        contextId,
        action: "ANNUAL_CYCLE_ACTIVATED",
        entityType: "annual_cycle",
        entityId: activeNextCycle.id,
        afterState: {
          activeYear: year + 1,
          generatedEntriesCount,
          linkedCommitmentsCount,
        },
      });

      return {
        closedCycle: toCycleDto(closedCycle),
        activeNextCycle: toCycleDto(activeNextCycle),
        generatedEntriesCount,
        linkedCommitmentsCount,
      };
    });
  }

  private async buildCycleDetailInTx(
    tx: TenantTransaction,
    cycle: typeof annualCycles.$inferSelect,
  ): Promise<AnnualCycleDetailDto> {
    const entries = await tx.db
      .select()
      .from(financialEntries)
      .where(
        and(
          eq(financialEntries.organizationId, tx.organizationId),
          eq(financialEntries.contextId, cycle.contextId),
          gte(financialEntries.competenceDate, cycle.startDate),
          lte(financialEntries.competenceDate, cycle.endDate),
          notInArray(financialEntries.status, ["CANCELLED", "IGNORED"]),
        ),
      );

    const budgetItems = await this.loadBudgetItemsForCycleInTx(tx, cycle.id);

    const months: AnnualCycleMonthSummaryDto[] = Array.from(
      { length: 12 },
      (_, idx) => {
        const monthNumber = idx + 1;
        const ym = `${cycle.year}-${String(monthNumber).padStart(2, "0")}`;
        return {
          monthNumber,
          yearMonth: ym,
          plannedIncomeMinor: 0,
          realizedIncomeMinor: 0,
          plannedExpenseMinor: 0,
          realizedExpenseMinor: 0,
          plannedReserveMinor: 0,
          projectedResultMinor: 0,
          realizedResultMinor: 0,
        };
      },
    );

    let postCloseEntriesCount = 0;
    for (const e of entries) {
      if (e.closedCycleOverrideReason) postCloseEntriesCount += 1;
      if (!e.dreEligible) continue;
      const mIdx = Number(e.competenceDate.slice(5, 7)) - 1;
      if (mIdx < 0 || mIdx >= 12) continue;
      if (e.entryKind === "INCOME") {
        months[mIdx].plannedIncomeMinor += Number(e.plannedAmountMinor);
        months[mIdx].realizedIncomeMinor += Number(e.settledAmountMinor);
      } else {
        months[mIdx].plannedExpenseMinor += Number(e.plannedAmountMinor);
        months[mIdx].realizedExpenseMinor += Number(e.settledAmountMinor);
      }
    }

    for (const item of budgetItems) {
      if (
        item.itemKind !== "PLANNED_RESERVE" || item.reviewStatus === "EXCLUDED"
      ) continue;
      for (const m of item.months) {
        months[m.monthNumber - 1].plannedReserveMinor += m.confirmedAmountMinor;
      }
    }

    for (const m of months) {
      m.projectedResultMinor = m.plannedIncomeMinor - m.plannedExpenseMinor;
      m.realizedResultMinor = m.realizedIncomeMinor - m.realizedExpenseMinor;
    }

    return {
      cycle: toCycleDto(cycle),
      months,
      closureSnapshot: cycle.closureSnapshot,
      postCloseEntriesCount,
    };
  }

  private async buildClosureReviewInTx(
    tx: TenantTransaction,
    closingCycle: typeof annualCycles.$inferSelect,
    nextCycle: typeof annualCycles.$inferSelect,
  ): Promise<AnnualCycleReviewDto> {
    const [openObligations, items, today] = await Promise.all([
      this.findOpenObligationsInCycleInTx(tx, closingCycle),
      this.loadBudgetItemsForCycleInTx(tx, nextCycle.id),
      this.getContextTodayInTx(tx, closingCycle.contextId),
    ]);

    let projectedIncome = 0;
    let projectedExpense = 0;
    let carryoverCommitments = 0;
    let plannedReserves = 0;

    for (const item of items) {
      if (item.reviewStatus === "EXCLUDED") continue;
      const annualSum = item.months.reduce(
        (acc, m) => acc + m.confirmedAmountMinor,
        0,
      );
      if (item.itemKind === "INCOME") {
        projectedIncome += annualSum;
      } else if (item.itemKind === "EXPENSE") {
        projectedExpense += annualSum;
        if (item.sourceType === "COMMITMENT_CARRYOVER") {
          carryoverCommitments += annualSum;
        }
      } else if (item.itemKind === "PLANNED_RESERVE") {
        plannedReserves += annualSum;
      }
    }

    const enrichedOpenObligations = openObligations.length === 0
      ? []
      : this.revenueIndexationPort &&
          openObligations.some((o) => o.amountMode === "PERCENTAGE_OF_REVENUE")
      ? await this.revenueIndexationPort.enrichEntryDtosInTx(
        tx,
        openObligations,
        today,
      )
      : await (async () => {
        const settledMap = await loadSettledAccountsByEntryIdsInTx(
          tx,
          openObligations,
        );
        const baseDtos = openObligations.map((o) =>
          toEntryDto(o, today, settledMap.get(o.id))
        );
        return await applySettledAccountsToEntryDtosInTx(
          tx,
          baseDtos,
          settledMap,
        );
      })();

    return {
      closingCycle: toCycleDto(closingCycle),
      nextCycle: toCycleDto(nextCycle),
      openObligations: enrichedOpenObligations,
      items,
      summary: {
        projectedIncomeMinor: projectedIncome,
        projectedExpenseMinor: projectedExpense,
        carryoverCommitmentsMinor: carryoverCommitments,
        plannedReservesMinor: plannedReserves,
        projectedAnnualResultMinor: projectedIncome - projectedExpense,
      },
    };
  }

  private async recalculateDependentIndexedBudgetItemsInTx(
    tx: TenantTransaction,
    cycleId: string,
    cycleYear: number,
  ): Promise<void> {
    const items = await tx.db
      .select()
      .from(annualBudgetItems)
      .where(
        and(
          eq(annualBudgetItems.organizationId, tx.organizationId),
          eq(annualBudgetItems.annualCycleId, cycleId),
        ),
      );
    if (items.length === 0) return;

    const dependentItems = items.filter((it) =>
      it.amountMode === "PERCENTAGE_OF_REVENUE" &&
      (it.reviewStatus === "PENDING_REVIEW" ||
        it.reviewStatus === "ACCEPTED") &&
      it.indexPercentageBps &&
      it.indexTargetType
    );
    if (dependentItems.length === 0) return;

    const allMonths = await tx.db
      .select()
      .from(annualBudgetItemMonths)
      .where(
        and(
          eq(annualBudgetItemMonths.organizationId, tx.organizationId),
          inArray(
            annualBudgetItemMonths.budgetItemId,
            items.map((i) => i.id),
          ),
        ),
      );
    const monthsByItem = new Map<
      string,
      Map<number, typeof annualBudgetItemMonths.$inferSelect>
    >();
    for (const m of allMonths) {
      let map = monthsByItem.get(m.budgetItemId);
      if (!map) {
        map = new Map();
        monthsByItem.set(m.budgetItemId, map);
      }
      map.set(m.monthNumber, m);
    }

    const ruleIds = [
      ...new Set(
        dependentItems
          .map((d) => d.recurrenceRuleId)
          .filter((v): v is string => Boolean(v)),
      ),
    ];
    const ruleMap = new Map<string, typeof recurrenceRules.$inferSelect>();
    if (ruleIds.length > 0) {
      const rRows = await tx.db
        .select()
        .from(recurrenceRules)
        .where(
          and(
            eq(recurrenceRules.organizationId, tx.organizationId),
            inArray(recurrenceRules.id, ruleIds),
          ),
        );
      for (const r of rRows) ruleMap.set(r.id, r);
    }

    const labelMap = this.revenueIndexationPort
      ? await this.revenueIndexationPort.resolveRecurrenceTargetLabelsMapInTx(
        tx,
        dependentItems,
      )
      : new Map<string, string>();

    const incomeItems = items.filter((it) =>
      it.itemKind === "INCOME" && it.reviewStatus !== "EXCLUDED"
    );
    const yearStart = CivilDate.fromParts(cycleYear, 1, 1);
    const yearEnd = CivilDate.fromParts(cycleYear, 12, 31);
    const now = new Date();

    for (const dep of dependentItems) {
      const bps = dep.indexPercentageBps!;
      const depRule = dep.recurrenceRuleId
        ? ruleMap.get(dep.recurrenceRuleId)
        : undefined;
      const activeMonths = depRule
        ? new Set(
          generateRecurrenceSlots(
            ruleRowToCalendarSpec(depRule),
            yearStart,
            yearEnd,
          ).map((s) => s.competenceDate.month),
        )
        : new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);

      const depCur = dep.currencyCode.trim();
      const baseByMonth = new Map<number, bigint>();
      const computedByMonth = new Map<number, bigint>();

      for (let monthNum = 1; monthNum <= 12; monthNum++) {
        if (!activeMonths.has(monthNum)) {
          baseByMonth.set(monthNum, 0n);
          computedByMonth.set(monthNum, 0n);
          continue;
        }
        let baseMinor = 0n;
        for (const inc of incomeItems) {
          if (inc.currencyCode.trim() !== depCur) continue;
          const matches = dep.indexTargetType === "RECURRENCE_RULE"
            ? inc.recurrenceRuleId === dep.indexBaseRecurrenceRuleId
            : inc.categoryId === dep.indexBaseCategoryId &&
              (!dep.indexBaseSubcategoryId ||
                inc.subcategoryId === dep.indexBaseSubcategoryId);
          if (!matches) continue;
          const mRow = monthsByItem.get(inc.id)?.get(monthNum);
          baseMinor += mRow?.confirmedAmountMinor ?? 0n;
        }
        baseByMonth.set(monthNum, baseMinor);
        computedByMonth.set(
          monthNum,
          computeIndexedAmountMinor(baseMinor, bps),
        );
      }

      const depMonths = monthsByItem.get(dep.id);
      for (let monthNum = 1; monthNum <= 12; monthNum++) {
        const nextVal = computedByMonth.get(monthNum) ?? 0n;
        const mRow = depMonths?.get(monthNum);
        if (mRow) {
          await tx.db
            .update(annualBudgetItemMonths)
            .set({
              suggestedAmountMinor: nextVal,
              confirmedAmountMinor: nextVal,
            })
            .where(eq(annualBudgetItemMonths.id, mRow.id));
        }
      }

      let repMonth = 1;
      for (let monthNum = 1; monthNum <= 12; monthNum++) {
        if (activeMonths.has(monthNum)) {
          repMonth = monthNum;
          if ((baseByMonth.get(monthNum) ?? 0n) > 0n) break;
        }
      }
      const explanation = formatIndexedCycleExplanationPT({
        percentageBps: bps,
        targetLabel: labelMap.get(dep.id) ?? "receita vinculada",
        projectedBaseMinor: baseByMonth.get(repMonth) ?? 0n,
        computedMonthlyMinor: computedByMonth.get(repMonth) ?? 0n,
        currencyCode: depCur,
      });

      await tx.db
        .update(annualBudgetItems)
        .set({
          suggestionExplanation: explanation,
          updatedAt: now,
        })
        .where(eq(annualBudgetItems.id, dep.id));
    }
  }

  private async findOpenObligationsInCycleInTx(
    tx: TenantTransaction,
    cycle: typeof annualCycles.$inferSelect,
  ) {
    return await tx.db
      .select()
      .from(financialEntries)
      .where(
        and(
          eq(financialEntries.organizationId, tx.organizationId),
          eq(financialEntries.contextId, cycle.contextId),
          gte(financialEntries.competenceDate, cycle.startDate),
          lte(financialEntries.competenceDate, cycle.endDate),
          inArray(financialEntries.status, ["PENDING", "PARTIALLY_SETTLED"]),
        ),
      )
      .orderBy(asc(financialEntries.dueDate));
  }

  private async loadBudgetItemsForCycleInTx(
    tx: TenantTransaction,
    cycleId: string,
  ): Promise<AnnualBudgetItemDto[]> {
    const items = await tx.db
      .select()
      .from(annualBudgetItems)
      .where(
        and(
          eq(annualBudgetItems.organizationId, tx.organizationId),
          eq(annualBudgetItems.annualCycleId, cycleId),
        ),
      )
      .orderBy(asc(annualBudgetItems.itemKind), asc(annualBudgetItems.label));

    if (items.length === 0) return [];

    const months = await tx.db
      .select()
      .from(annualBudgetItemMonths)
      .where(
        and(
          eq(annualBudgetItemMonths.organizationId, tx.organizationId),
          inArray(
            annualBudgetItemMonths.budgetItemId,
            items.map((i) => i.id),
          ),
        ),
      )
      .orderBy(asc(annualBudgetItemMonths.monthNumber));

    const labelMap = this.revenueIndexationPort &&
        items.some((i) => i.amountMode === "PERCENTAGE_OF_REVENUE")
      ? await this.revenueIndexationPort.resolveRecurrenceTargetLabelsMapInTx(
        tx,
        items,
      )
      : new Map<string, string>();

    return items.map((item) => ({
      id: item.id,
      organizationId: item.organizationId,
      contextId: item.contextId,
      annualCycleId: item.annualCycleId,
      itemKind: item.itemKind as AnnualBudgetItemDto["itemKind"],
      sourceType: item.sourceType as AnnualBudgetItemDto["sourceType"],
      recurrenceRuleId: item.recurrenceRuleId,
      commitmentId: item.commitmentId,
      reserveId: item.reserveId ?? null,
      categoryId: item.categoryId,
      subcategoryId: item.subcategoryId,
      label: item.label,
      accountNature: item.accountNature as AnnualBudgetItemDto["accountNature"],
      currencyCode: item.currencyCode.trim(),
      previousCycleProjectedMinor: Number(item.previousCycleProjectedMinor),
      previousCycleRealizedMinor: Number(item.previousCycleRealizedMinor),
      previousCycleMonthlyAvgMinor: Number(item.previousCycleMonthlyAvgMinor),
      previousCycleOccurrencesCount: item.previousCycleOccurrencesCount,
      suggestionReasonCode: item.suggestionReasonCode,
      suggestionExplanation: item.suggestionExplanation,
      adjustmentJustification: item.adjustmentJustification,
      reviewStatus: item.reviewStatus as AnnualBudgetItemDto["reviewStatus"],
      amountMode: (item.amountMode as AnnualBudgetItemDto["amountMode"]) ??
        "FIXED",
      indexation: this.revenueIndexationPort
        ? this.revenueIndexationPort.buildRecurrenceIndexationDto(
          item,
          labelMap,
        )
        : null,
      months: months
        .filter((m) => m.budgetItemId === item.id)
        .map((m) => ({
          id: m.id,
          monthNumber: m.monthNumber,
          suggestedAmountMinor: Number(m.suggestedAmountMinor),
          confirmedAmountMinor: Number(m.confirmedAmountMinor),
        })),
    }));
  }

  private async loadSingleBudgetItemDtoInTx(
    tx: TenantTransaction,
    itemId: string,
  ): Promise<AnnualBudgetItemDto> {
    const [item] = await tx.db
      .select()
      .from(annualBudgetItems)
      .where(eq(annualBudgetItems.id, itemId))
      .limit(1);
    const months = await tx.db
      .select()
      .from(annualBudgetItemMonths)
      .where(eq(annualBudgetItemMonths.budgetItemId, itemId))
      .orderBy(asc(annualBudgetItemMonths.monthNumber));

    const labelMap = this.revenueIndexationPort &&
        item.amountMode === "PERCENTAGE_OF_REVENUE"
      ? await this.revenueIndexationPort.resolveRecurrenceTargetLabelsMapInTx(
        tx,
        [item],
      )
      : new Map<string, string>();

    return {
      id: item.id,
      organizationId: item.organizationId,
      contextId: item.contextId,
      annualCycleId: item.annualCycleId,
      itemKind: item.itemKind as AnnualBudgetItemDto["itemKind"],
      sourceType: item.sourceType as AnnualBudgetItemDto["sourceType"],
      recurrenceRuleId: item.recurrenceRuleId,
      commitmentId: item.commitmentId,
      reserveId: item.reserveId ?? null,
      categoryId: item.categoryId,
      subcategoryId: item.subcategoryId,
      label: item.label,
      accountNature: item.accountNature as AnnualBudgetItemDto["accountNature"],
      currencyCode: item.currencyCode.trim(),
      previousCycleProjectedMinor: Number(item.previousCycleProjectedMinor),
      previousCycleRealizedMinor: Number(item.previousCycleRealizedMinor),
      previousCycleMonthlyAvgMinor: Number(item.previousCycleMonthlyAvgMinor),
      previousCycleOccurrencesCount: item.previousCycleOccurrencesCount,
      suggestionReasonCode: item.suggestionReasonCode,
      suggestionExplanation: item.suggestionExplanation,
      adjustmentJustification: item.adjustmentJustification,
      reviewStatus: item.reviewStatus as AnnualBudgetItemDto["reviewStatus"],
      amountMode: (item.amountMode as AnnualBudgetItemDto["amountMode"]) ??
        "FIXED",
      indexation: this.revenueIndexationPort
        ? this.revenueIndexationPort.buildRecurrenceIndexationDto(
          item,
          labelMap,
        )
        : null,
      months: months.map((m) => ({
        id: m.id,
        monthNumber: m.monthNumber,
        suggestedAmountMinor: Number(m.suggestedAmountMinor),
        confirmedAmountMinor: Number(m.confirmedAmountMinor),
      })),
    };
  }

  private async findCycleByYearOrThrow(
    tx: TenantTransaction,
    contextId: string,
    year: number,
    forUpdate = false,
  ) {
    const q = tx.db
      .select()
      .from(annualCycles)
      .where(
        and(
          eq(annualCycles.organizationId, tx.organizationId),
          eq(annualCycles.contextId, contextId),
          eq(annualCycles.year, year),
        ),
      );
    const rows = forUpdate ? await q.for("update") : await q.limit(1);
    if (!rows[0]) {
      throw new ResourceNotFoundError(
        `Ciclo anual de ${year} não encontrado neste contexto.`,
      );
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

  private async materializeMissingActiveRecurrencesForCycleInTx(
    tx: TenantTransaction,
    contextId: string,
    cycle: { id: string; startDate: string; endDate: string },
    excludedRuleIds: ReadonlySet<string> = new Set(),
  ): Promise<number> {
    const activeRules = await tx.db
      .select()
      .from(recurrenceRules)
      .where(
        and(
          eq(recurrenceRules.organizationId, tx.organizationId),
          eq(recurrenceRules.contextId, contextId),
          eq(recurrenceRules.status, "ACTIVE"),
          ne(recurrenceRules.entryKind, "PLANNED_RESERVE"),
        ),
      );

    const eligibleRules = activeRules.filter((r) => !excludedRuleIds.has(r.id));
    const orderedRules = [...eligibleRules].sort((a, b) => {
      const rank = (r: typeof recurrenceRules.$inferSelect) =>
        r.entryKind === "INCOME"
          ? 0
          : r.amountMode === "PERCENTAGE_OF_REVENUE"
          ? 2
          : 1;
      return rank(a) - rank(b);
    });

    let totalGenerated = 0;
    const rangeStart = CivilDate.parse(cycle.startDate);
    const rangeEnd = CivilDate.parse(cycle.endDate);
    for (const rule of orderedRules) {
      const gen = await this.recurrenceService.generateForRangeInTx(
        tx,
        rule,
        rangeStart,
        rangeEnd,
        cycle.id,
      );
      totalGenerated += gen.generatedCount;
    }
    return totalGenerated;
  }

  private async getContextTodayInTx(
    tx: TenantTransaction,
    contextId: string,
  ): Promise<string> {
    const rows = await tx.db
      .select({ timezone: financialContexts.timezone })
      .from(financialContexts)
      .where(eq(financialContexts.id, contextId))
      .limit(1);
    return this.clock.today(rows[0]?.timezone ?? "America/Sao_Paulo")
      .toString();
  }
}

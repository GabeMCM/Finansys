import type {
  ApplyDeviationSuggestionRequest,
  CreateRecurrenceRequest,
  DismissDeviationRequest,
  EditOccurrenceInScopeRequest,
  EditOccurrenceInScopeResponse,
  EndRecurrenceRequest,
  FinancialEntryDto,
  GenerateOccurrencesRequest,
  GenerateOccurrencesResponse,
  ListRecurrencesQuery,
  PauseRecurrenceRequest,
  PendingDeviationDto,
  RecurrenceDetailDto,
  RecurrenceRuleDto,
  UpdateRecurrenceRequest,
} from "@finance/contracts";
import {
  CivilDate,
  CurrencyRegistry,
  type RecurrenceCalendarSpec,
} from "@finance/money";
import { and, asc, desc, eq, gt, gte, inArray, sql } from "drizzle-orm";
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
import { organizations } from "../../identity/infrastructure/schema.ts";
import { computeEffectiveEntryStatus } from "../../ledger/domain/balance-calculator.ts";
import {
  financialAccounts,
  financialEntries,
} from "../../ledger/infrastructure/schema.ts";
import { validateCostCenterInContextInTx } from "../../organization/application/cost-center-validator.ts";
import {
  categories,
  financialContexts,
} from "../../organization/infrastructure/schema.ts";
import { evaluateRecurrenceDeviation } from "../domain/deviation-detector.ts";
import { planOccurrencesForRange } from "../domain/recurrence-calculator.ts";
import { annualCycles, recurrenceRules } from "../infrastructure/schema.ts";
import type { ClosedCycleGuard } from "./closed-cycle-guard.ts";

export function toRecurrenceRuleDto(
  row: typeof recurrenceRules.$inferSelect,
  pendingDeviation?: PendingDeviationDto | null,
): RecurrenceRuleDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    contextId: row.contextId,
    description: row.description,
    entryKind: row.entryKind as RecurrenceRuleDto["entryKind"],
    accountNature: row.accountNature as RecurrenceRuleDto["accountNature"],
    defaultAmountMinor: Number(row.defaultAmountMinor),
    currencyCode: row.currencyCode.trim(),
    frequency: row.frequency as RecurrenceRuleDto["frequency"],
    customIntervalUnit: row.customIntervalUnit as
      | RecurrenceRuleDto["customIntervalUnit"]
      | null,
    customIntervalValue: row.customIntervalValue,
    nominalDay: row.nominalDay,
    semiMonthlySecondDay: row.semiMonthlySecondDay,
    weekday: row.weekday,
    shortMonthPolicy: row
      .shortMonthPolicy as RecurrenceRuleDto["shortMonthPolicy"],
    weekendPolicy: row.weekendPolicy as RecurrenceRuleDto["weekendPolicy"],
    startDate: row.startDate,
    endDate: row.endDate,
    pausedAt: row.pausedAt ? row.pausedAt.toISOString() : null,
    endedAt: row.endedAt,
    expectedAccountId: row.expectedAccountId,
    categoryId: row.categoryId,
    subcategoryId: row.subcategoryId,
    costCenterId: row.costCenterId ?? null,
    notes: row.notes,
    status: row.status as RecurrenceRuleDto["status"],
    deviationDismissedUntil: row.deviationDismissedUntil,
    ...(pendingDeviation !== undefined ? { pendingDeviation } : {}),
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toEntryDto(
  row: typeof financialEntries.$inferSelect,
  todayInContextTz: string,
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
    competenceDate: row.competenceDate,
    dueDate: row.dueDate,
    lastSettlementDate: row.lastSettlementDate,
    status,
    effectiveStatus: computeEffectiveEntryStatus(
      status,
      row.dueDate,
      todayInContextTz,
    ),
    dreEligible: row.dreEligible,
    recurrenceRuleId: row.recurrenceRuleId,
    isRecurrenceOverride: row.isRecurrenceOverride,
    commitmentId: row.commitmentId,
    commitmentScheduleVersion: row.commitmentScheduleVersion,
    commitmentInstallmentNo: row.commitmentInstallmentNo,
    annualCycleId: row.annualCycleId,
    closedCycleOverrideReason: row.closedCycleOverrideReason,
    createdByUserId: row.createdByUserId,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    cancellationReason: row.cancellationReason,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function ruleRowToCalendarSpec(
  row: typeof recurrenceRules.$inferSelect,
): RecurrenceCalendarSpec {
  return {
    frequency: row.frequency as RecurrenceCalendarSpec["frequency"],
    customIntervalUnit: row.customIntervalUnit as RecurrenceCalendarSpec[
      "customIntervalUnit"
    ],
    customIntervalValue: row.customIntervalValue,
    nominalDay: row.nominalDay,
    semiMonthlySecondDay: row.semiMonthlySecondDay,
    weekday: row.weekday,
    shortMonthPolicy: row.shortMonthPolicy as RecurrenceCalendarSpec[
      "shortMonthPolicy"
    ],
    weekendPolicy: row.weekendPolicy as RecurrenceCalendarSpec["weekendPolicy"],
    startDate: CivilDate.parse(row.startDate),
    endDate: row.endDate ? CivilDate.parse(row.endDate) : null,
  };
}

export class RecurrenceService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly authz: AuthorizationService,
    private readonly audit: AuditService,
    private readonly closedCycleGuard: ClosedCycleGuard,
    private readonly clock: ClockPort = new SystemClock(),
  ) {}

  async listRecurrences(
    organizationId: string,
    userId: string,
    contextId: string,
    query: ListRecurrencesQuery,
  ): Promise<RecurrenceRuleDto[]> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(
        tx,
        contextId,
        "recurrence:read",
      );

      const conditions = [
        eq(recurrenceRules.organizationId, tx.organizationId),
        eq(recurrenceRules.contextId, contextId),
      ];
      if (query.status) {
        conditions.push(eq(recurrenceRules.status, query.status));
      }
      if (query.entryKind) {
        conditions.push(eq(recurrenceRules.entryKind, query.entryKind));
      }

      const rules = await tx.db
        .select()
        .from(recurrenceRules)
        .where(and(...conditions))
        .orderBy(asc(recurrenceRules.description));

      const dtos: RecurrenceRuleDto[] = [];
      for (const rule of rules) {
        const deviation = await this.evaluatePendingDeviationInTx(tx, rule);
        dtos.push(toRecurrenceRuleDto(rule, deviation));
      }
      return dtos;
    });
  }

  async createRecurrence(
    organizationId: string,
    userId: string,
    contextId: string,
    input: CreateRecurrenceRequest,
  ): Promise<RecurrenceRuleDto> {
    const currencyCode = CurrencyRegistry.get(input.currencyCode).code;

    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(
        tx,
        contextId,
        "recurrence:manage",
      );

      await this.validateRuleReferencesInTx(tx, {
        contextId,
        entryKind: input.entryKind,
        categoryId: input.categoryId ?? null,
        subcategoryId: input.subcategoryId ?? null,
        expectedAccountId: input.expectedAccountId ?? null,
      });
      await validateCostCenterInContextInTx(
        tx,
        contextId,
        input.costCenterId ?? null,
      );

      const id = generateUuidV7();
      const [created] = await tx.db
        .insert(recurrenceRules)
        .values({
          id,
          organizationId: tx.organizationId,
          contextId,
          description: input.description,
          entryKind: input.entryKind,
          accountNature: input.accountNature,
          defaultAmountMinor: BigInt(input.defaultAmountMinor),
          currencyCode,
          frequency: input.frequency,
          customIntervalUnit: input.customIntervalUnit ?? null,
          customIntervalValue: input.customIntervalValue ?? null,
          nominalDay: input.nominalDay ?? CivilDate.parse(input.startDate).day,
          semiMonthlySecondDay: input.semiMonthlySecondDay ?? null,
          weekday: input.weekday ?? null,
          shortMonthPolicy: input.shortMonthPolicy,
          weekendPolicy: input.weekendPolicy,
          startDate: input.startDate,
          endDate: input.endDate ?? null,
          expectedAccountId: input.expectedAccountId ?? null,
          categoryId: input.categoryId ?? null,
          subcategoryId: input.subcategoryId ?? null,
          costCenterId: input.costCenterId ?? null,
          notes: input.notes ?? null,
          status: "ACTIVE",
          createdByUserId: tx.userId,
        })
        .returning();

      if (
        input.generateForActiveCycles && created.entryKind !== "PLANNED_RESERVE"
      ) {
        await this.generateForActiveCyclesInTx(tx, created);
      }

      await this.audit.log(tx, {
        contextId,
        action: "RECURRENCE_RULE_CREATED",
        entityType: "recurrence_rule",
        entityId: id,
        afterState: {
          description: created.description,
          entryKind: created.entryKind,
          accountNature: created.accountNature,
          defaultAmountMinor: Number(created.defaultAmountMinor),
          frequency: created.frequency,
        },
      });

      return toRecurrenceRuleDto(created, null);
    });
  }

  async getRecurrenceDetail(
    organizationId: string,
    userId: string,
    ruleId: string,
  ): Promise<RecurrenceDetailDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const rule = await this.findRuleOrAuditAnomaly(tx, ruleId);
      await this.authz.requireContextPermission(
        tx,
        rule.contextId,
        "recurrence:read",
      );

      const today = await this.getContextTodayInTx(tx, rule.contextId);
      const occs = await tx.db
        .select()
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            eq(financialEntries.recurrenceRuleId, ruleId),
          ),
        )
        .orderBy(asc(financialEntries.dueDate));

      const deviation = await this.evaluatePendingDeviationInTx(tx, rule);

      return {
        rule: toRecurrenceRuleDto(rule, deviation),
        occurrences: occs.map((o) => toEntryDto(o, today)),
        pendingDeviation: deviation,
      };
    });
  }

  async updateRecurrence(
    organizationId: string,
    userId: string,
    ruleId: string,
    input: UpdateRecurrenceRequest,
  ): Promise<
    {
      rule: RecurrenceRuleDto;
      updatedCount: number;
      skippedManualOverridesCount: number;
    }
  > {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const rule = await this.findRuleOrAuditAnomaly(tx, ruleId, true);
      await this.authz.requireContextPermission(
        tx,
        rule.contextId,
        "recurrence:manage",
      );

      const nextCategoryId = input.categoryId ?? rule.categoryId;
      const nextSubcategoryId = input.subcategoryId !== undefined
        ? input.subcategoryId
        : rule.subcategoryId;
      const nextAccountId = input.expectedAccountId !== undefined
        ? input.expectedAccountId
        : rule.expectedAccountId;

      await this.validateRuleReferencesInTx(tx, {
        contextId: rule.contextId,
        entryKind: rule.entryKind as "INCOME" | "EXPENSE" | "PLANNED_RESERVE",
        categoryId: nextCategoryId,
        subcategoryId: nextSubcategoryId,
        expectedAccountId: nextAccountId,
      });
      const nextCostCenterId = input.costCenterId !== undefined
        ? input.costCenterId
        : rule.costCenterId;
      await validateCostCenterInContextInTx(
        tx,
        rule.contextId,
        nextCostCenterId,
      );

      const [updated] = await tx.db
        .update(recurrenceRules)
        .set({
          description: input.description ?? rule.description,
          accountNature: input.accountNature ?? rule.accountNature,
          defaultAmountMinor: input.defaultAmountMinor !== undefined
            ? BigInt(input.defaultAmountMinor)
            : rule.defaultAmountMinor,
          expectedAccountId: nextAccountId,
          categoryId: nextCategoryId,
          subcategoryId: nextSubcategoryId,
          costCenterId: nextCostCenterId,
          shortMonthPolicy: input.shortMonthPolicy ?? rule.shortMonthPolicy,
          weekendPolicy: input.weekendPolicy ?? rule.weekendPolicy,
          endDate: input.endDate !== undefined ? input.endDate : rule.endDate,
          notes: input.notes !== undefined ? input.notes : rule.notes,
          updatedAt: new Date(),
        })
        .where(eq(recurrenceRules.id, ruleId))
        .returning();

      const { updatedCount, skippedManualOverridesCount } = await this
        .propagateRuleChangesToOpenEntriesInTx(tx, {
          rule: updated,
          fromDueDateInclusive: null,
          overwriteManualOverrides: input.overwriteFutureManualOverrides,
        });

      await this.audit.log(tx, {
        contextId: rule.contextId,
        action: "RECURRENCE_RULE_UPDATED",
        entityType: "recurrence_rule",
        entityId: ruleId,
        beforeState: {
          description: rule.description,
          defaultAmountMinor: Number(rule.defaultAmountMinor),
        },
        afterState: {
          description: updated.description,
          defaultAmountMinor: Number(updated.defaultAmountMinor),
          updatedOccurrencesCount: updatedCount,
          skippedManualOverridesCount,
        },
      });

      const deviation = await this.evaluatePendingDeviationInTx(tx, updated);
      return {
        rule: toRecurrenceRuleDto(updated, deviation),
        updatedCount,
        skippedManualOverridesCount,
      };
    });
  }

  async pauseRecurrence(
    organizationId: string,
    userId: string,
    ruleId: string,
    input: PauseRecurrenceRequest,
  ): Promise<RecurrenceRuleDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const rule = await this.findRuleOrAuditAnomaly(tx, ruleId, true);
      await this.authz.requireContextPermission(
        tx,
        rule.contextId,
        "recurrence:manage",
      );

      if (rule.status === "ENDED") {
        throw new DomainInvariantError(
          "Regras encerradas definitivamente não podem ser pausadas.",
        );
      }

      const [updated] = await tx.db
        .update(recurrenceRules)
        .set({
          status: "PAUSED",
          pausedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(recurrenceRules.id, ruleId))
        .returning();

      let cancelledCount = 0;
      if (input.cancelFutureOpen) {
        const today = await this.getContextTodayInTx(tx, rule.contextId);
        const closedYears = await this.getClosedYearsSetInTx(
          tx,
          rule.contextId,
        );
        const openEntries = await tx.db
          .select()
          .from(financialEntries)
          .where(
            and(
              eq(financialEntries.organizationId, tx.organizationId),
              eq(financialEntries.recurrenceRuleId, ruleId),
              inArray(financialEntries.status, ["PLANNED", "PENDING"]),
              gte(financialEntries.dueDate, today),
            ),
          );

        const toCancelIds = openEntries
          .filter((e) => !closedYears.has(Number(e.competenceDate.slice(0, 4))))
          .map((e) => e.id);

        if (toCancelIds.length > 0) {
          await tx.db
            .update(financialEntries)
            .set({
              status: "CANCELLED",
              cancelledAt: new Date(),
              cancelledByUserId: tx.userId,
              cancellationReason: "Regra de recorrência pausada.",
              updatedAt: new Date(),
            })
            .where(inArray(financialEntries.id, toCancelIds));
          cancelledCount = toCancelIds.length;
        }
      }

      await this.audit.log(tx, {
        contextId: rule.contextId,
        action: "RECURRENCE_RULE_PAUSED",
        entityType: "recurrence_rule",
        entityId: ruleId,
        beforeState: { status: rule.status },
        afterState: { status: "PAUSED", cancelledFutureCount: cancelledCount },
      });

      return toRecurrenceRuleDto(updated);
    });
  }

  async resumeRecurrence(
    organizationId: string,
    userId: string,
    ruleId: string,
  ): Promise<RecurrenceRuleDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const rule = await this.findRuleOrAuditAnomaly(tx, ruleId, true);
      await this.authz.requireContextPermission(
        tx,
        rule.contextId,
        "recurrence:manage",
      );

      if (rule.status === "ENDED") {
        throw new DomainInvariantError(
          "Regras encerradas definitivamente não podem ser reativadas.",
        );
      }

      const [updated] = await tx.db
        .update(recurrenceRules)
        .set({
          status: "ACTIVE",
          pausedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(recurrenceRules.id, ruleId))
        .returning();

      if (updated.entryKind !== "PLANNED_RESERVE") {
        await this.generateForActiveCyclesInTx(tx, updated);
      }

      await this.audit.log(tx, {
        contextId: rule.contextId,
        action: "RECURRENCE_RULE_RESUMED",
        entityType: "recurrence_rule",
        entityId: ruleId,
        beforeState: { status: rule.status },
        afterState: { status: "ACTIVE" },
      });

      return toRecurrenceRuleDto(updated);
    });
  }

  async endRecurrence(
    organizationId: string,
    userId: string,
    ruleId: string,
    input: EndRecurrenceRequest,
  ): Promise<RecurrenceRuleDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const rule = await this.findRuleOrAuditAnomaly(tx, ruleId, true);
      await this.authz.requireContextPermission(
        tx,
        rule.contextId,
        "recurrence:manage",
      );

      if (input.endDate < rule.startDate) {
        throw new DomainInvariantError(
          "A data de encerramento não pode ser anterior ao início da regra.",
        );
      }

      const [updated] = await tx.db
        .update(recurrenceRules)
        .set({
          status: "ENDED",
          endDate: input.endDate,
          endedAt: input.endDate,
          updatedAt: new Date(),
        })
        .where(eq(recurrenceRules.id, ruleId))
        .returning();

      let cancelledCount = 0;
      if (input.cancelAfterEndDate) {
        const closedYears = await this.getClosedYearsSetInTx(
          tx,
          rule.contextId,
        );
        const openAfter = await tx.db
          .select()
          .from(financialEntries)
          .where(
            and(
              eq(financialEntries.organizationId, tx.organizationId),
              eq(financialEntries.recurrenceRuleId, ruleId),
              inArray(financialEntries.status, ["PLANNED", "PENDING"]),
              gt(financialEntries.dueDate, input.endDate),
            ),
          );

        const toCancel = openAfter
          .filter((e) => !closedYears.has(Number(e.competenceDate.slice(0, 4))))
          .map((e) => e.id);

        if (toCancel.length > 0) {
          await tx.db
            .update(financialEntries)
            .set({
              status: "CANCELLED",
              cancelledAt: new Date(),
              cancelledByUserId: tx.userId,
              cancellationReason: `Regra encerrada em ${input.endDate}.`,
              updatedAt: new Date(),
            })
            .where(inArray(financialEntries.id, toCancel));
          cancelledCount = toCancel.length;
        }
      }

      await this.audit.log(tx, {
        contextId: rule.contextId,
        action: "RECURRENCE_RULE_ENDED",
        entityType: "recurrence_rule",
        entityId: ruleId,
        beforeState: { status: rule.status, endDate: rule.endDate },
        afterState: {
          status: "ENDED",
          endDate: input.endDate,
          cancelledCount,
        },
      });

      return toRecurrenceRuleDto(updated);
    });
  }

  async generateOccurrences(
    organizationId: string,
    userId: string,
    ruleId: string,
    input: GenerateOccurrencesRequest,
  ): Promise<GenerateOccurrencesResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const rule = await this.findRuleOrAuditAnomaly(tx, ruleId, true);
      await this.authz.requireContextPermission(
        tx,
        rule.contextId,
        "recurrence:manage",
      );

      if (rule.status !== "ACTIVE") {
        throw new DomainInvariantError(
          "Apenas regras ativas podem gerar novas ocorrências.",
        );
      }
      if (rule.entryKind === "PLANNED_RESERVE") {
        return { generatedCount: 0, skippedExistingCount: 0 };
      }

      if (input.fromDate && input.toDate) {
        if (input.fromDate > input.toDate) {
          throw new DomainInvariantError(
            "A data inicial não pode ser posterior à data final.",
          );
        }
        return await this.generateForRangeInTx(
          tx,
          rule,
          CivilDate.parse(input.fromDate),
          CivilDate.parse(input.toDate),
        );
      }

      return await this.generateForActiveCyclesInTx(tx, rule);
    });
  }

  /**
   * 3-Scope Granular Occurrence Editing (RF-025, PD-07, section 3.4 & 5.1).
   */
  async editOccurrenceInScope(
    organizationId: string,
    userId: string,
    entryId: string,
    input: EditOccurrenceInScopeRequest,
  ): Promise<EditOccurrenceInScopeResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const entryRows = await tx.db
        .select()
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.id, entryId),
            eq(financialEntries.organizationId, tx.organizationId),
          ),
        )
        .for("update");

      const entry = entryRows[0];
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

      await this.authz.requireContextPermission(
        tx,
        entry.contextId,
        "recurrence:manage",
      );

      if (!entry.recurrenceRuleId) {
        throw new DomainInvariantError(
          "Este lançamento não pertence a uma regra de recorrência.",
        );
      }

      const rule = await this.findRuleOrAuditAnomaly(
        tx,
        entry.recurrenceRuleId,
        true,
      );

      if (
        (entry.status === "SETTLED" || entry.status === "CANCELLED") &&
        (input.plannedAmountMinor !== undefined || input.dueDate !== undefined)
      ) {
        throw new DomainInvariantError(
          "Ocorrências já liquidadas ou canceladas não podem ter seu valor planejado alterado (utilize estorno para correções financeiras).",
          "RECURRENCE_IMMUTABLE_HISTORY",
        );
      }

      if (
        entry.status === "PARTIALLY_SETTLED" &&
        input.plannedAmountMinor !== undefined &&
        BigInt(input.plannedAmountMinor) < entry.settledAmountMinor
      ) {
        throw new DomainInvariantError(
          "O novo valor planejado não pode ser menor que o valor já liquidado.",
          "RECURRENCE_IMMUTABLE_HISTORY",
        );
      }

      if (
        (input.scope === "THIS_AND_FUTURE" || input.scope === "ENTIRE_RULE") &&
        (entry.status === "SETTLED" || entry.status === "CANCELLED" ||
          entry.status === "PARTIALLY_SETTLED")
      ) {
        throw new DomainInvariantError(
          "Selecione uma ocorrência em aberto (Prevista ou Pendente) para editar este escopo sem afetar o histórico liquidado.",
          "RECURRENCE_IMMUTABLE_HISTORY",
        );
      }

      await this.closedCycleGuard.assertPeriodWritable(tx, {
        contextId: entry.contextId,
        competenceDate: entry.competenceDate,
        overrideReason: input.closedCycleOverrideReason,
        entityType: "financial_entry",
        entityId: entry.id,
        actionSummary: `Edição de ocorrência recorrente (${input.scope})`,
        beforeState: {
          plannedAmountMinor: Number(entry.plannedAmountMinor),
          description: entry.description,
        },
        afterState: {
          plannedAmountMinor: input.plannedAmountMinor ??
            Number(entry.plannedAmountMinor),
          description: input.description ?? entry.description,
        },
      });

      if (
        input.categoryId !== undefined ||
        input.subcategoryId !== undefined ||
        input.expectedAccountId !== undefined
      ) {
        await this.validateRuleReferencesInTx(tx, {
          contextId: entry.contextId,
          entryKind: rule.entryKind as "INCOME" | "EXPENSE" | "PLANNED_RESERVE",
          categoryId: input.categoryId ?? rule.categoryId,
          subcategoryId: input.subcategoryId !== undefined
            ? input.subcategoryId
            : rule.subcategoryId,
          expectedAccountId: input.expectedAccountId !== undefined
            ? input.expectedAccountId
            : rule.expectedAccountId,
        });
      }

      const today = await this.getContextTodayInTx(tx, entry.contextId);

      if (input.scope === "ONLY_THIS") {
        const [updatedEntry] = await tx.db
          .update(financialEntries)
          .set({
            description: input.description ?? entry.description,
            plannedAmountMinor: input.plannedAmountMinor !== undefined
              ? BigInt(input.plannedAmountMinor)
              : entry.plannedAmountMinor,
            dueDate: input.dueDate ?? entry.dueDate,
            categoryId: input.categoryId ?? entry.categoryId,
            subcategoryId: input.subcategoryId !== undefined
              ? input.subcategoryId
              : entry.subcategoryId,
            expectedAccountId: input.expectedAccountId !== undefined
              ? input.expectedAccountId
              : entry.expectedAccountId,
            notes: input.notes !== undefined ? input.notes : entry.notes,
            isRecurrenceOverride: true,
            closedCycleOverrideReason: input.closedCycleOverrideReason ??
              entry.closedCycleOverrideReason,
            updatedAt: new Date(),
          })
          .where(eq(financialEntries.id, entry.id))
          .returning();

        await this.audit.log(tx, {
          contextId: entry.contextId,
          action: "OCCURRENCE_EDITED_IN_SCOPE",
          entityType: "financial_entry",
          entityId: entry.id,
          beforeState: {
            plannedAmountMinor: Number(entry.plannedAmountMinor),
            description: entry.description,
            dueDate: entry.dueDate,
          },
          afterState: {
            plannedAmountMinor: Number(updatedEntry.plannedAmountMinor),
            description: updatedEntry.description,
            dueDate: updatedEntry.dueDate,
            isRecurrenceOverride: true,
          },
          metadata: { scope: "ONLY_THIS", recurrenceRuleId: rule.id },
        });

        return {
          entry: toEntryDto(updatedEntry, today),
          updatedCount: 1,
          skippedManualOverridesCount: 0,
          updatedRule: toRecurrenceRuleDto(rule),
        };
      }

      // THIS_AND_FUTURE or ENTIRE_RULE: update rule defaults + open entries
      const [updatedRule] = await tx.db
        .update(recurrenceRules)
        .set({
          description: input.description ?? rule.description,
          defaultAmountMinor: input.plannedAmountMinor !== undefined
            ? BigInt(input.plannedAmountMinor)
            : rule.defaultAmountMinor,
          categoryId: input.categoryId ?? rule.categoryId,
          subcategoryId: input.subcategoryId !== undefined
            ? input.subcategoryId
            : rule.subcategoryId,
          expectedAccountId: input.expectedAccountId !== undefined
            ? input.expectedAccountId
            : rule.expectedAccountId,
          notes: input.notes !== undefined ? input.notes : rule.notes,
          updatedAt: new Date(),
        })
        .where(eq(recurrenceRules.id, rule.id))
        .returning();

      const fromDueDate = input.scope === "THIS_AND_FUTURE"
        ? entry.dueDate
        : null;

      // Always update the explicitly selected anchor entry (even if previously overridden),
      // and apply overwriteManualOverrides policy to subsequent future entries (PD-07).
      const { updatedCount, skippedManualOverridesCount } = await this
        .propagateRuleChangesToOpenEntriesInTx(tx, {
          rule: updatedRule,
          fromDueDateInclusive: fromDueDate,
          anchorEntryId: entry.id,
          overwriteManualOverrides: input.overwriteFutureManualOverrides,
        });

      const [refreshedEntry] = await tx.db
        .select()
        .from(financialEntries)
        .where(eq(financialEntries.id, entry.id))
        .limit(1);

      await this.audit.log(tx, {
        contextId: entry.contextId,
        action: "OCCURRENCE_EDITED_IN_SCOPE",
        entityType: "recurrence_rule",
        entityId: rule.id,
        beforeState: {
          defaultAmountMinor: Number(rule.defaultAmountMinor),
          description: rule.description,
          categoryId: rule.categoryId,
        },
        afterState: {
          defaultAmountMinor: Number(updatedRule.defaultAmountMinor),
          description: updatedRule.description,
          categoryId: updatedRule.categoryId,
        },
        metadata: {
          scope: input.scope,
          anchorEntryId: entry.id,
          updatedCount,
          skippedManualOverridesCount,
        },
      });

      return {
        entry: toEntryDto(refreshedEntry, today),
        updatedCount,
        skippedManualOverridesCount,
        updatedRule: toRecurrenceRuleDto(updatedRule),
      };
    });
  }

  async applyDeviationSuggestion(
    organizationId: string,
    userId: string,
    ruleId: string,
    input: ApplyDeviationSuggestionRequest,
  ): Promise<{
    rule: RecurrenceRuleDto;
    updatedCount: number;
    skippedManualOverridesCount: number;
  }> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const rule = await this.findRuleOrAuditAnomaly(tx, ruleId, true);
      await this.authz.requireContextPermission(
        tx,
        rule.contextId,
        "recurrence:manage",
      );

      const today = await this.getContextTodayInTx(tx, rule.contextId);
      const effectiveFrom = input.effectiveFromDate ?? today;

      const [updatedRule] = await tx.db
        .update(recurrenceRules)
        .set({
          defaultAmountMinor: BigInt(input.newAmountMinor),
          deviationDismissedUntil: effectiveFrom,
          updatedAt: new Date(),
        })
        .where(eq(recurrenceRules.id, ruleId))
        .returning();

      const { updatedCount, skippedManualOverridesCount } = await this
        .propagateRuleChangesToOpenEntriesInTx(tx, {
          rule: updatedRule,
          fromDueDateInclusive: effectiveFrom,
          overwriteManualOverrides: input.overwriteFutureManualOverrides,
        });

      await this.audit.log(tx, {
        contextId: rule.contextId,
        action: "RECURRENCE_DEVIATION_APPLIED",
        entityType: "recurrence_rule",
        entityId: ruleId,
        beforeState: { defaultAmountMinor: Number(rule.defaultAmountMinor) },
        afterState: {
          defaultAmountMinor: input.newAmountMinor,
          effectiveFrom,
          updatedCount,
          skippedManualOverridesCount,
        },
      });

      return {
        rule: toRecurrenceRuleDto(updatedRule, null),
        updatedCount,
        skippedManualOverridesCount,
      };
    });
  }

  async dismissDeviation(
    organizationId: string,
    userId: string,
    ruleId: string,
    input: DismissDeviationRequest,
  ): Promise<RecurrenceRuleDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const rule = await this.findRuleOrAuditAnomaly(tx, ruleId, true);
      await this.authz.requireContextPermission(
        tx,
        rule.contextId,
        "recurrence:manage",
      );

      const [updated] = await tx.db
        .update(recurrenceRules)
        .set({
          deviationDismissedUntil: input.dismissUntilDate,
          updatedAt: new Date(),
        })
        .where(eq(recurrenceRules.id, ruleId))
        .returning();

      return toRecurrenceRuleDto(updated, null);
    });
  }

  /**
   * Used by LedgerService.settleEntry after settling a recurrence-linked entry
   * to surface a non-blocking FinancialWarning when 3 consecutive settlements diverge >= 10%.
   */
  async evaluatePendingDeviationByRuleIdInTx(
    tx: TenantTransaction,
    ruleId: string,
  ): Promise<PendingDeviationDto | null> {
    const rows = await tx.db
      .select()
      .from(recurrenceRules)
      .where(
        and(
          eq(recurrenceRules.id, ruleId),
          eq(recurrenceRules.organizationId, tx.organizationId),
        ),
      )
      .limit(1);
    if (!rows[0]) return null;
    return await this.evaluatePendingDeviationInTx(tx, rows[0]);
  }

  async generateForActiveCyclesInTx(
    tx: TenantTransaction,
    rule: typeof recurrenceRules.$inferSelect,
  ): Promise<GenerateOccurrencesResponse> {
    const cycles = await tx.db
      .select()
      .from(annualCycles)
      .where(
        and(
          eq(annualCycles.organizationId, tx.organizationId),
          eq(annualCycles.contextId, rule.contextId),
          eq(annualCycles.status, "ACTIVE"),
        ),
      )
      .orderBy(asc(annualCycles.year));

    let totalGenerated = 0;
    let totalSkipped = 0;

    if (cycles.length === 0) {
      // Fallback: generate for the civil year of startDate (or current year) if no annual cycle row exists yet
      const startYear = Number(rule.startDate.slice(0, 4));
      const res = await this.generateForRangeInTx(
        tx,
        rule,
        CivilDate.fromParts(startYear, 1, 1),
        CivilDate.fromParts(startYear, 12, 31),
      );
      return res;
    }

    for (const cycle of cycles) {
      const res = await this.generateForRangeInTx(
        tx,
        rule,
        CivilDate.parse(cycle.startDate),
        CivilDate.parse(cycle.endDate),
        cycle.id,
      );
      totalGenerated += res.generatedCount;
      totalSkipped += res.skippedExistingCount;
    }

    return {
      generatedCount: totalGenerated,
      skippedExistingCount: totalSkipped,
    };
  }

  async generateForRangeInTx(
    tx: TenantTransaction,
    rule: typeof recurrenceRules.$inferSelect,
    rangeStart: CivilDate,
    rangeEnd: CivilDate,
    explicitCycleId?: string,
  ): Promise<GenerateOccurrencesResponse> {
    if (rule.entryKind === "PLANNED_RESERVE" || !rule.categoryId) {
      return { generatedCount: 0, skippedExistingCount: 0 };
    }

    const [ctxRows, orgRows, cycleRows] = await Promise.all([
      tx.db
        .select({ timezone: financialContexts.timezone })
        .from(financialContexts)
        .where(
          and(
            eq(financialContexts.id, rule.contextId),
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
        .select({
          id: annualCycles.id,
          year: annualCycles.year,
          status: annualCycles.status,
        })
        .from(annualCycles)
        .where(
          and(
            eq(annualCycles.organizationId, tx.organizationId),
            eq(annualCycles.contextId, rule.contextId),
          ),
        ),
    ]);

    const cycleByYear = new Map(cycleRows.map((c) => [c.year, c]));
    const today = this.clock.today(ctxRows[0]?.timezone ?? "America/Sao_Paulo");
    const horizonMode = (orgRows[0]?.committedHorizonMode ?? "END_OF_MONTH") as
      | "END_OF_MONTH"
      | "NEXT_30_DAYS";

    const plannedSlots = planOccurrencesForRange({
      spec: ruleRowToCalendarSpec(rule),
      rangeStart,
      rangeEnd,
      todayInContextTz: today,
      committedHorizonMode: horizonMode,
    });

    if (plannedSlots.length === 0) {
      return { generatedCount: 0, skippedExistingCount: 0 };
    }

    // Never auto-generate into CLOSED cycles
    const writableSlots = plannedSlots.filter((slot) => {
      const yr = Number(slot.competenceDate.slice(0, 4));
      return cycleByYear.get(yr)?.status !== "CLOSED";
    });

    if (writableSlots.length === 0) {
      return { generatedCount: 0, skippedExistingCount: 0 };
    }

    const valuesToInsert = writableSlots.map((slot) => {
      const yr = Number(slot.competenceDate.slice(0, 4));
      const matchedCycle = explicitCycleId ?? cycleByYear.get(yr)?.id ?? null;
      return {
        id: generateUuidV7(),
        organizationId: tx.organizationId,
        contextId: rule.contextId,
        entryKind: rule.entryKind as "INCOME" | "EXPENSE",
        originType: "RECURRENCE",
        description: rule.description,
        notes: rule.notes,
        currencyCode: rule.currencyCode.trim(),
        plannedAmountMinor: rule.defaultAmountMinor,
        settledAmountMinor: 0n,
        categoryId: rule.categoryId!,
        subcategoryId: rule.subcategoryId,
        costCenterId: rule.costCenterId ?? null,
        expectedAccountId: rule.expectedAccountId,
        competenceDate: slot.competenceDate,
        dueDate: slot.dueDate,
        status: slot.initialStatus,
        dreEligible: true,
        recurrenceRuleId: rule.id,
        recurrenceOccurrenceKey: slot.occurrenceKey,
        isRecurrenceOverride: false,
        annualCycleId: matchedCycle,
        createdByUserId: tx.userId,
      };
    });

    const inserted = await tx.db
      .insert(financialEntries)
      .values(valuesToInsert)
      .onConflictDoNothing({
        target: [
          financialEntries.recurrenceRuleId,
          financialEntries.recurrenceOccurrenceKey,
        ],
        where: sql`${financialEntries.recurrenceRuleId} IS NOT NULL`,
      })
      .returning({ id: financialEntries.id });

    return {
      generatedCount: inserted.length,
      skippedExistingCount: valuesToInsert.length - inserted.length,
    };
  }

  private async propagateRuleChangesToOpenEntriesInTx(
    tx: TenantTransaction,
    params: {
      rule: typeof recurrenceRules.$inferSelect;
      fromDueDateInclusive: string | null;
      anchorEntryId?: string;
      overwriteManualOverrides: boolean;
    },
  ): Promise<{ updatedCount: number; skippedManualOverridesCount: number }> {
    const {
      rule,
      fromDueDateInclusive,
      anchorEntryId,
      overwriteManualOverrides,
    } = params;

    const closedYears = await this.getClosedYearsSetInTx(tx, rule.contextId);

    const conditions = [
      eq(financialEntries.organizationId, tx.organizationId),
      eq(financialEntries.recurrenceRuleId, rule.id),
      inArray(financialEntries.status, ["PLANNED", "PENDING"]),
    ];
    if (fromDueDateInclusive) {
      conditions.push(gte(financialEntries.dueDate, fromDueDateInclusive));
    }

    const candidates = await tx.db
      .select()
      .from(financialEntries)
      .where(and(...conditions));

    const openCandidates = candidates.filter((c) =>
      !closedYears.has(Number(c.competenceDate.slice(0, 4)))
    );

    const toUpdateIds: string[] = [];
    let skippedManualOverridesCount = 0;

    for (const c of openCandidates) {
      const isAnchor = anchorEntryId && c.id === anchorEntryId;
      if (c.isRecurrenceOverride && !overwriteManualOverrides && !isAnchor) {
        skippedManualOverridesCount += 1;
        continue;
      }
      toUpdateIds.push(c.id);
    }

    if (toUpdateIds.length > 0 && rule.categoryId) {
      await tx.db
        .update(financialEntries)
        .set({
          description: rule.description,
          plannedAmountMinor: rule.defaultAmountMinor,
          categoryId: rule.categoryId,
          subcategoryId: rule.subcategoryId,
          costCenterId: rule.costCenterId ?? null,
          expectedAccountId: rule.expectedAccountId,
          notes: rule.notes,
          isRecurrenceOverride: false,
          updatedAt: new Date(),
        })
        .where(inArray(financialEntries.id, toUpdateIds));
    }

    return {
      updatedCount: toUpdateIds.length,
      skippedManualOverridesCount,
    };
  }

  private async evaluatePendingDeviationInTx(
    tx: TenantTransaction,
    rule: typeof recurrenceRules.$inferSelect,
  ): Promise<PendingDeviationDto | null> {
    if (rule.status !== "ACTIVE" || rule.entryKind === "PLANNED_RESERVE") {
      return null;
    }

    const settledRows = await tx.db
      .select({
        settledAmountMinor: financialEntries.settledAmountMinor,
        competenceDate: financialEntries.competenceDate,
        dueDate: financialEntries.dueDate,
      })
      .from(financialEntries)
      .where(
        and(
          eq(financialEntries.organizationId, tx.organizationId),
          eq(financialEntries.recurrenceRuleId, rule.id),
          eq(financialEntries.status, "SETTLED"),
        ),
      )
      .orderBy(
        desc(financialEntries.competenceDate),
        desc(financialEntries.dueDate),
      )
      .limit(10);

    return evaluateRecurrenceDeviation({
      ruleDefaultAmountMinor: rule.defaultAmountMinor,
      currencyCode: rule.currencyCode.trim(),
      deviationDismissedUntil: rule.deviationDismissedUntil,
      settledSamplesDesc: settledRows,
    });
  }

  private async findRuleOrAuditAnomaly(
    tx: TenantTransaction,
    ruleId: string,
    forUpdate = false,
  ) {
    const query = tx.db
      .select()
      .from(recurrenceRules)
      .where(
        and(
          eq(recurrenceRules.id, ruleId),
          eq(recurrenceRules.organizationId, tx.organizationId),
        ),
      );
    const rows = forUpdate ? await query.for("update") : await query.limit(1);
    if (!rows[0]) {
      await this.audit.recordSecurityEvent({
        organizationId: tx.organizationId,
        actorUserId: tx.userId,
        action: "ANOMALOUS_RESOURCE_ACCESS",
        entityType: "recurrence_rule",
        entityId: ruleId,
      });
      throw new ResourceNotFoundError("Regra de recorrência não encontrada.");
    }
    return rows[0];
  }

  private async validateRuleReferencesInTx(
    tx: TenantTransaction,
    params: {
      contextId: string;
      entryKind: "INCOME" | "EXPENSE" | "PLANNED_RESERVE";
      categoryId: string | null;
      subcategoryId: string | null;
      expectedAccountId: string | null;
    },
  ) {
    const ctxRows = await tx.db
      .select({ id: financialContexts.id, status: financialContexts.status })
      .from(financialContexts)
      .where(
        and(
          eq(financialContexts.id, params.contextId),
          eq(financialContexts.organizationId, tx.organizationId),
        ),
      )
      .limit(1);
    if (!ctxRows[0]) {
      throw new ResourceNotFoundError("Contexto financeiro não encontrado.");
    }
    if (ctxRows[0].status !== "ACTIVE") {
      throw new DomainInvariantError(
        "Contextos arquivados não aceitam novas regras de recorrência.",
        "CONTEXT_ARCHIVED",
      );
    }

    if (params.entryKind !== "PLANNED_RESERVE") {
      if (!params.categoryId) {
        throw new DomainInvariantError(
          "Categoria é obrigatória para recorrências de receita ou despesa.",
        );
      }
      const catRows = await tx.db
        .select()
        .from(categories)
        .where(
          and(
            eq(categories.id, params.categoryId),
            eq(categories.organizationId, tx.organizationId),
            eq(categories.contextId, params.contextId),
          ),
        )
        .limit(1);
      const cat = catRows[0];
      if (!cat) {
        throw new ResourceNotFoundError(
          "Categoria não encontrada neste contexto financeiro.",
        );
      }
      if (cat.nature !== params.entryKind) {
        const natureLabel = cat.nature === "INCOME" ? "Receita" : "Despesa";
        const kindLabel = params.entryKind === "INCOME" ? "Receita" : "Despesa";
        throw new DomainInvariantError(
          `Categoria "${cat.name}" (${natureLabel}) incompatível com recorrência do tipo ${kindLabel}.`,
        );
      }
      if (params.subcategoryId) {
        const subRows = await tx.db
          .select()
          .from(categories)
          .where(
            and(
              eq(categories.id, params.subcategoryId),
              eq(categories.organizationId, tx.organizationId),
              eq(categories.contextId, params.contextId),
            ),
          )
          .limit(1);
        if (!subRows[0] || subRows[0].parentId !== params.categoryId) {
          throw new DomainInvariantError(
            "Subcategoria inválida ou não pertence à categoria principal informada.",
          );
        }
      }
    }

    if (params.expectedAccountId) {
      const accRows = await tx.db
        .select({ id: financialAccounts.id, status: financialAccounts.status })
        .from(financialAccounts)
        .where(
          and(
            eq(financialAccounts.id, params.expectedAccountId),
            eq(financialAccounts.organizationId, tx.organizationId),
            eq(financialAccounts.contextId, params.contextId),
          ),
        )
        .limit(1);
      if (!accRows[0]) {
        throw new ResourceNotFoundError(
          "Conta financeira prevista não encontrada neste contexto.",
        );
      }
      if (accRows[0].status !== "ACTIVE") {
        throw new DomainInvariantError(
          "Contas arquivadas não podem ser vinculadas a novas recorrências.",
          "ACCOUNT_ARCHIVED",
        );
      }
    }
  }

  private async getClosedYearsSetInTx(
    tx: TenantTransaction,
    contextId: string,
  ): Promise<Set<number>> {
    const rows = await tx.db
      .select({ year: annualCycles.year })
      .from(annualCycles)
      .where(
        and(
          eq(annualCycles.organizationId, tx.organizationId),
          eq(annualCycles.contextId, contextId),
          eq(annualCycles.status, "CLOSED"),
        ),
      );
    return new Set(rows.map((r) => r.year));
  }

  private async getContextTodayInTx(
    tx: TenantTransaction,
    contextId: string,
  ): Promise<string> {
    const rows = await tx.db
      .select({ timezone: financialContexts.timezone })
      .from(financialContexts)
      .where(
        and(
          eq(financialContexts.id, contextId),
          eq(financialContexts.organizationId, tx.organizationId),
        ),
      )
      .limit(1);
    return this.clock.today(rows[0]?.timezone ?? "America/Sao_Paulo")
      .toString();
  }
}

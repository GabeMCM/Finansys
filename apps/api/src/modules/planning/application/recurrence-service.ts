import type {
  ApplyDeviationSuggestionRequest,
  CreateRecurrenceRequest,
  DeleteRecurrenceResponse,
  DismissDeviationRequest,
  EditOccurrenceInScopeRequest,
  EditOccurrenceInScopeResponse,
  EndRecurrenceRequest,
  ExpenseIndexationInput,
  FinancialEntryDto,
  GenerateOccurrencesRequest,
  GenerateOccurrencesResponse,
  ListRecurrencesQuery,
  PauseRecurrenceRequest,
  PendingDeviationDto,
  RecurrenceDetailDto,
  RecurrenceIndexationDto,
  RecurrenceIndexationInput,
  RecurrenceRuleDto,
  UpdateRecurrenceRequest,
  UpdateRecurrenceResponse,
} from "@finance/contracts";
import {
  CivilDate,
  CurrencyRegistry,
  daysInMonth,
  type RecurrenceCalendarSpec,
} from "@finance/money";
import {
  and,
  asc,
  desc,
  eq,
  gt,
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
import { organizations } from "../../identity/infrastructure/schema.ts";
import {
  computeEffectiveEntryStatus,
  mapIgnoredFieldsFromRow,
} from "../../ledger/domain/balance-calculator.ts";
import {
  applySettledAccountsToEntryDtosInTx,
  type EntrySettledAccountsInfo,
  loadSettledAccountsByEntryIdsInTx,
} from "../../ledger/infrastructure/entry-settlement-queries.ts";
import {
  deriveEntryDescription,
  loadCategoryNamesByIdsInTx,
  loadPaymentMethodNamesByIdsInTx,
  resolveOptionalExpectedPaymentMethodInTx,
} from "../../ledger/application/payment-method-helper.ts";
import {
  assertSubcategoryMonthlySlotAvailableInTx,
  assertSubcategoryMonthlySlotsAvailableBatchInTx,
  findSubcategoryMonthConflictInTx,
  isSubMonthlyRecurrenceFrequency,
  loadSubcategoryMultipleAllowedInTx,
} from "../../ledger/application/subcategory-uniqueness.ts";
import {
  financialAccounts,
  financialEntries,
} from "../../ledger/infrastructure/schema.ts";
import { validateCostCenterInContextInTx } from "../../organization/application/cost-center-validator.ts";
import {
  categories,
  financialContexts,
} from "../../organization/infrastructure/schema.ts";
import { financialReserves } from "../../reserves/infrastructure/schema.ts";
import { evaluateRecurrenceDeviation } from "../domain/deviation-detector.ts";
import {
  type MaterializedOccurrencePlan,
  planOccurrencesForRange,
  shouldSkipSlotDueToIgnoredOccurrence,
} from "../domain/recurrence-calculator.ts";
import { annualCycles, recurrenceRules } from "../infrastructure/schema.ts";
import type { ClosedCycleGuard } from "./closed-cycle-guard.ts";
import {
  type ComputedEntryIndexationResult,
  extractAffectedScopeFromEntry,
  type RevenueAffectedScope,
  type RevenueIndexationCascadePort,
} from "./revenue-indexation-port.ts";

export function toRecurrenceRuleDto(
  row: typeof recurrenceRules.$inferSelect,
  pendingDeviation?: PendingDeviationDto | null,
  indexation?: RecurrenceIndexationDto | null,
  expectedPaymentMethodName?: string | null,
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
    expectedPaymentMethodId: row.expectedPaymentMethodId ?? null,
    expectedPaymentMethodName: expectedPaymentMethodName ?? null,
    categoryId: row.categoryId,
    subcategoryId: row.subcategoryId,
    costCenterId: row.costCenterId ?? null,
    notes: row.notes,
    status: row.status as RecurrenceRuleDto["status"],
    amountMode: (row.amountMode as RecurrenceRuleDto["amountMode"]) ?? "FIXED",
    indexation: indexation ?? null,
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
    isDescriptionAutoDerived: row.isDescriptionAutoDerived,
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
    private readonly revenueIndexationPort?: RevenueIndexationCascadePort,
  ) {}

  private async enrichRuleDtosInTx(
    tx: TenantTransaction,
    rows: readonly (typeof recurrenceRules.$inferSelect)[],
    deviations?: ReadonlyMap<string, PendingDeviationDto | null>,
  ): Promise<RecurrenceRuleDto[]> {
    const [labelMap, pmNames] = await Promise.all([
      this.revenueIndexationPort &&
        rows.some((r) => r.amountMode === "PERCENTAGE_OF_REVENUE")
        ? this.revenueIndexationPort.resolveRecurrenceTargetLabelsMapInTx(
          tx,
          rows,
        )
        : Promise.resolve(new Map<string, string>()),
      loadPaymentMethodNamesByIdsInTx(
        tx,
        rows.map((r) => r.expectedPaymentMethodId),
      ),
    ]);
    return rows.map((row) => {
      const idx = this.revenueIndexationPort
        ? this.revenueIndexationPort.buildRecurrenceIndexationDto(row, labelMap)
        : null;
      const dev = deviations ? deviations.get(row.id) : undefined;
      const pmName = row.expectedPaymentMethodId
        ? (pmNames.get(row.expectedPaymentMethodId) ?? null)
        : null;
      return toRecurrenceRuleDto(row, dev, idx, pmName);
    });
  }

  private async enrichSingleRuleDtoInTx(
    tx: TenantTransaction,
    row: typeof recurrenceRules.$inferSelect,
    deviation?: PendingDeviationDto | null,
  ): Promise<RecurrenceRuleDto> {
    const map = new Map<string, PendingDeviationDto | null>();
    if (deviation !== undefined) map.set(row.id, deviation);
    const [dto] = await this.enrichRuleDtosInTx(
      tx,
      [row],
      deviation !== undefined ? map : undefined,
    );
    return dto;
  }

  private async enrichEntryDtosInTx(
    tx: TenantTransaction,
    rows: readonly (typeof financialEntries.$inferSelect)[],
    today: string,
  ): Promise<FinancialEntryDto[]> {
    if (rows.length === 0) return [];
    if (
      this.revenueIndexationPort &&
      rows.some((r) => r.amountMode === "PERCENTAGE_OF_REVENUE")
    ) {
      return await this.revenueIndexationPort.enrichEntryDtosInTx(
        tx,
        rows,
        today,
      );
    }
    const settledMap = await loadSettledAccountsByEntryIdsInTx(tx, rows);
    const baseDtos = rows.map((r) =>
      toEntryDto(r, today, settledMap.get(r.id))
    );
    return await applySettledAccountsToEntryDtosInTx(tx, baseDtos, settledMap);
  }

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

      const deviations = new Map<string, PendingDeviationDto | null>();
      for (const rule of rules) {
        deviations.set(
          rule.id,
          await this.evaluatePendingDeviationInTx(tx, rule),
        );
      }
      return await this.enrichRuleDtosInTx(tx, rules, deviations);
    });
  }

  async createRecurrence(
    organizationId: string,
    userId: string,
    contextId: string,
    input: CreateRecurrenceRequest,
  ): Promise<RecurrenceRuleDto> {
    const currencyCode = CurrencyRegistry.get(input.currencyCode).code;
    const amountMode = input.amountMode ?? "FIXED";

    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(
        tx,
        contextId,
        "recurrence:manage",
      );

      if (
        amountMode === "PERCENTAGE_OF_REVENUE" &&
        (input.entryKind !== "EXPENSE" || !input.indexation)
      ) {
        throw new DomainInvariantError(
          "Apenas recorrências de despesa podem ser vinculadas a percentual sobre receita.",
          "INDEXED_TARGET_MUST_BE_INCOME",
        );
      }

      await this.validateRuleReferencesInTx(tx, {
        contextId,
        entryKind: input.entryKind,
        categoryId: input.categoryId ?? null,
        subcategoryId: input.subcategoryId ?? null,
        expectedAccountId: input.expectedAccountId ?? null,
        reserveId: input.reserveId ?? null,
      });
      await this.validateRecurrenceSubcategoryPolicyInTx(tx, {
        contextId,
        entryKind: input.entryKind,
        subcategoryId: input.subcategoryId ?? null,
        frequency: input.frequency,
        customIntervalUnit: input.customIntervalUnit ?? null,
        customIntervalValue: input.customIntervalValue ?? null,
        startDate: input.startDate,
        endDate: input.endDate ?? null,
        status: "ACTIVE",
      });
      const validatedExpectedPm =
        await resolveOptionalExpectedPaymentMethodInTx(
          tx,
          {
            contextId,
            expectedAccountId: input.expectedAccountId ?? null,
            expectedPaymentMethodId: input.expectedPaymentMethodId ?? null,
          },
        );
      await validateCostCenterInContextInTx(
        tx,
        contextId,
        input.costCenterId ?? null,
      );

      let defaultAmountMinor = BigInt(input.defaultAmountMinor ?? 0);
      if (amountMode === "PERCENTAGE_OF_REVENUE" && input.indexation) {
        if (!this.revenueIndexationPort) {
          throw new DomainInvariantError(
            "Serviço de indexação de receitas indisponível.",
          );
        }
        await this.revenueIndexationPort.validateAndResolveTargetInTx(
          tx,
          contextId,
          input.indexation,
        );
        if (input.defaultAmountMinor === undefined) {
          defaultAmountMinor = await this.revenueIndexationPort
            .computeRecurrenceDefaultAmountInTx(tx, {
              contextId,
              currencyCode,
              referenceDate: input.startDate,
              indexation: input.indexation,
            });
        }
      }

      const rawDesc = input.description?.trim() ?? "";
      const effectiveDescription = rawDesc.length > 0
        ? rawDesc
        : await this.deriveRecurrenceDescriptionInTx(tx, {
          contextId,
          entryKind: input.entryKind,
          categoryId: input.categoryId ?? null,
          subcategoryId: input.subcategoryId ?? null,
          reserveId: input.reserveId ?? null,
        });

      const id = generateUuidV7();
      const [created] = await tx.db
        .insert(recurrenceRules)
        .values({
          id,
          organizationId: tx.organizationId,
          contextId,
          description: effectiveDescription,
          entryKind: input.entryKind,
          accountNature: input.accountNature,
          defaultAmountMinor,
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
          expectedPaymentMethodId: validatedExpectedPm?.id ?? null,
          categoryId: input.categoryId ?? null,
          subcategoryId: input.subcategoryId ?? null,
          costCenterId: input.costCenterId ?? null,
          notes: input.notes ?? null,
          status: "ACTIVE",
          amountMode,
          indexPercentageBps: amountMode === "PERCENTAGE_OF_REVENUE"
            ? input.indexation!.percentageBps
            : null,
          indexTargetType: amountMode === "PERCENTAGE_OF_REVENUE"
            ? input.indexation!.targetType
            : null,
          indexBaseRecurrenceRuleId: amountMode === "PERCENTAGE_OF_REVENUE"
            ? (input.indexation!.baseRecurrenceRuleId ?? null)
            : null,
          indexBaseCategoryId: amountMode === "PERCENTAGE_OF_REVENUE"
            ? (input.indexation!.baseCategoryId ?? null)
            : null,
          indexBaseSubcategoryId: amountMode === "PERCENTAGE_OF_REVENUE"
            ? (input.indexation!.baseSubcategoryId ?? null)
            : null,
          createdByUserId: tx.userId,
        })
        .returning();

      if (
        input.generateForActiveCycles && created.entryKind !== "PLANNED_RESERVE"
      ) {
        await this.generateForActiveCyclesInTx(tx, created);
      }

      if (created.entryKind === "INCOME" && this.revenueIndexationPort) {
        await this.revenueIndexationPort.syncIndexedRecurrenceDefaultsInTx(
          tx,
          contextId,
          [created.id],
        );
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
          amountMode: created.amountMode,
          ...(created.amountMode === "PERCENTAGE_OF_REVENUE"
            ? {
              percentageBps: created.indexPercentageBps,
              targetType: created.indexTargetType,
              baseRecurrenceRuleId: created.indexBaseRecurrenceRuleId,
              baseCategoryId: created.indexBaseCategoryId,
              baseSubcategoryId: created.indexBaseSubcategoryId,
            }
            : {}),
          defaultAmountMinor: Number(created.defaultAmountMinor),
          frequency: created.frequency,
        },
      });

      return await this.enrichSingleRuleDtoInTx(tx, created, null);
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
        rule: await this.enrichSingleRuleDtoInTx(tx, rule, deviation),
        occurrences: await this.enrichEntryDtosInTx(tx, occs, today),
        pendingDeviation: deviation,
      };
    });
  }

  async updateRecurrence(
    organizationId: string,
    userId: string,
    ruleId: string,
    input: UpdateRecurrenceRequest,
  ): Promise<UpdateRecurrenceResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const rule = await this.findRuleOrAuditAnomaly(tx, ruleId, true);
      await this.authz.requireContextPermission(
        tx,
        rule.contextId,
        "recurrence:manage",
      );

      const nextEntryKind = (input.entryKind ?? rule.entryKind) as
        | "INCOME"
        | "EXPENSE"
        | "PLANNED_RESERVE";
      const nextCurrencyCode = input.currencyCode
        ? CurrencyRegistry.get(input.currencyCode).code
        : rule.currencyCode.trim();

      if (
        (input.entryKind !== undefined && input.entryKind !== rule.entryKind) ||
        (input.currencyCode !== undefined &&
          nextCurrencyCode !== rule.currencyCode.trim())
      ) {
        const settledRes = await tx.db.execute(sql`
          SELECT COUNT(*)::int AS cnt
          FROM financial_entries
          WHERE organization_id = ${tx.organizationId}
            AND recurrence_rule_id = ${ruleId}::uuid
            AND settled_amount_minor > 0
        `);
        const settledCnt = Number(
          (settledRes as unknown as Array<{ cnt: number }>)[0]?.cnt ?? 0,
        );
        if (settledCnt > 0) {
          throw new DomainInvariantError(
            `Não é possível alterar o tipo ou moeda da recorrência "${rule.description}" porque ela já possui ${settledCnt} ocorrência(s) liquidada(s).`,
            "RESOURCE_HAS_MOVEMENTS",
          );
        }
      }

      if (
        nextEntryKind !== "EXPENSE" &&
        (input.amountMode === "PERCENTAGE_OF_REVENUE" || input.indexation)
      ) {
        throw new DomainInvariantError(
          "Apenas recorrências de despesa podem ser vinculadas a percentual sobre receita.",
          "INDEXED_TARGET_MUST_BE_INCOME",
        );
      }

      const nextCategoryId = input.categoryId ?? rule.categoryId;
      const nextSubcategoryId = input.subcategoryId !== undefined
        ? input.subcategoryId
        : rule.subcategoryId;
      const nextAccountId = input.expectedAccountId !== undefined
        ? input.expectedAccountId
        : rule.expectedAccountId;

      await this.validateRuleReferencesInTx(tx, {
        contextId: rule.contextId,
        entryKind: nextEntryKind,
        categoryId: nextCategoryId,
        subcategoryId: nextSubcategoryId,
        expectedAccountId: nextAccountId,
        reserveId: input.reserveId,
      });
      await this.validateRecurrenceSubcategoryPolicyInTx(tx, {
        contextId: rule.contextId,
        entryKind: nextEntryKind,
        subcategoryId: nextSubcategoryId,
        frequency: input.frequency ?? rule.frequency,
        customIntervalUnit: input.customIntervalUnit !== undefined
          ? input.customIntervalUnit
          : rule.customIntervalUnit,
        customIntervalValue: input.customIntervalValue !== undefined
          ? input.customIntervalValue
          : rule.customIntervalValue,
        startDate: input.startDate ?? rule.startDate,
        endDate: input.endDate !== undefined ? input.endDate : rule.endDate,
        status: rule.status,
        excludeRuleId: rule.id,
      });

      let nextExpectedPaymentMethodId = rule.expectedPaymentMethodId;
      if (input.expectedPaymentMethodId !== undefined) {
        const pm = await resolveOptionalExpectedPaymentMethodInTx(tx, {
          contextId: rule.contextId,
          expectedAccountId: nextAccountId,
          expectedPaymentMethodId: input.expectedPaymentMethodId,
        });
        nextExpectedPaymentMethodId = pm?.id ?? null;
      } else if (
        input.expectedAccountId !== undefined &&
        input.expectedAccountId !== rule.expectedAccountId
      ) {
        nextExpectedPaymentMethodId = null;
      }

      const nextCostCenterId = input.costCenterId !== undefined
        ? input.costCenterId
        : rule.costCenterId;
      await validateCostCenterInContextInTx(
        tx,
        rule.contextId,
        nextCostCenterId,
      );

      const nextAmountMode = (input.amountMode ?? rule.amountMode) as
        | "FIXED"
        | "PERCENTAGE_OF_REVENUE";
      let nextDefaultAmountMinor = input.defaultAmountMinor !== undefined
        ? BigInt(input.defaultAmountMinor)
        : rule.defaultAmountMinor;
      let nextIndexPercentageBps = rule.indexPercentageBps;
      let nextIndexTargetType = rule.indexTargetType;
      let nextIndexBaseRecurrenceRuleId = rule.indexBaseRecurrenceRuleId;
      let nextIndexBaseCategoryId = rule.indexBaseCategoryId;
      let nextIndexBaseSubcategoryId = rule.indexBaseSubcategoryId;

      if (nextAmountMode === "PERCENTAGE_OF_REVENUE") {
        const spec: RecurrenceIndexationInput | null = input.indexation
          ? input.indexation
          : rule.indexPercentageBps && rule.indexTargetType
          ? {
            percentageBps: rule.indexPercentageBps,
            targetType: rule
              .indexTargetType as RecurrenceIndexationInput["targetType"],
            baseRecurrenceRuleId: rule.indexBaseRecurrenceRuleId,
            baseCategoryId: rule.indexBaseCategoryId,
            baseSubcategoryId: rule.indexBaseSubcategoryId,
          }
          : null;
        if (!spec) {
          throw new DomainInvariantError(
            "Informe o percentual e a receita base vinculada.",
            "INDEXED_TARGET_MUST_BE_INCOME",
          );
        }
        if (!this.revenueIndexationPort) {
          throw new DomainInvariantError(
            "Serviço de indexação de receitas indisponível.",
          );
        }
        await this.revenueIndexationPort.validateAndResolveTargetInTx(
          tx,
          rule.contextId,
          spec,
          { selfRuleId: rule.id },
        );
        nextIndexPercentageBps = spec.percentageBps;
        nextIndexTargetType = spec.targetType;
        nextIndexBaseRecurrenceRuleId = spec.baseRecurrenceRuleId ?? null;
        nextIndexBaseCategoryId = spec.baseCategoryId ?? null;
        nextIndexBaseSubcategoryId = spec.baseSubcategoryId ?? null;
        if (input.defaultAmountMinor === undefined) {
          const today = await this.getContextTodayInTx(tx, rule.contextId);
          nextDefaultAmountMinor = await this.revenueIndexationPort
            .computeRecurrenceDefaultAmountInTx(tx, {
              contextId: rule.contextId,
              currencyCode: nextCurrencyCode,
              referenceDate: today,
              indexation: spec,
            });
        }
      } else if (rule.amountMode === "PERCENTAGE_OF_REVENUE") {
        nextIndexPercentageBps = null;
        nextIndexTargetType = null;
        nextIndexBaseRecurrenceRuleId = null;
        nextIndexBaseCategoryId = null;
        nextIndexBaseSubcategoryId = null;
      }

      const nextFrequency = input.frequency ?? rule.frequency;
      const nextCustomUnit = input.customIntervalUnit !== undefined
        ? input.customIntervalUnit
        : rule.customIntervalUnit;
      const nextCustomValue = input.customIntervalValue !== undefined
        ? input.customIntervalValue
        : rule.customIntervalValue;
      const nextNominalDay = input.nominalDay !== undefined
        ? input.nominalDay
        : rule.nominalDay;
      const nextSemiMonthlySecondDay = input.semiMonthlySecondDay !== undefined
        ? input.semiMonthlySecondDay
        : rule.semiMonthlySecondDay;
      const nextWeekday = input.weekday !== undefined
        ? input.weekday
        : rule.weekday;
      const nextShortMonthPolicy = input.shortMonthPolicy ??
        rule.shortMonthPolicy;
      const nextWeekendPolicy = input.weekendPolicy ?? rule.weekendPolicy;
      const nextStartDate = input.startDate ?? rule.startDate;
      const nextEndDate = input.endDate !== undefined
        ? input.endDate
        : rule.endDate;

      const calendarChanged = nextFrequency !== rule.frequency ||
        nextCustomUnit !== rule.customIntervalUnit ||
        nextCustomValue !== rule.customIntervalValue ||
        nextNominalDay !== rule.nominalDay ||
        nextSemiMonthlySecondDay !== rule.semiMonthlySecondDay ||
        nextWeekday !== rule.weekday ||
        nextShortMonthPolicy !== rule.shortMonthPolicy ||
        nextWeekendPolicy !== rule.weekendPolicy ||
        nextStartDate !== rule.startDate ||
        nextEndDate !== rule.endDate;

      const classificationChanged = nextEntryKind !== rule.entryKind ||
        nextCategoryId !== rule.categoryId ||
        nextSubcategoryId !== rule.subcategoryId ||
        nextAmountMode !== rule.amountMode ||
        nextIndexPercentageBps !== rule.indexPercentageBps ||
        nextIndexTargetType !== rule.indexTargetType ||
        nextIndexBaseRecurrenceRuleId !== rule.indexBaseRecurrenceRuleId ||
        nextIndexBaseCategoryId !== rule.indexBaseCategoryId ||
        nextIndexBaseSubcategoryId !== rule.indexBaseSubcategoryId;

      const activeCycleRows = await tx.db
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

      const checkRangeStart = activeCycleRows.length > 0
        ? activeCycleRows[0].startDate
        : `${nextStartDate.slice(0, 4)}-01-01`;
      const checkRangeEnd = activeCycleRows.length > 0
        ? activeCycleRows[activeCycleRows.length - 1].endDate
        : `${nextStartDate.slice(0, 4)}-12-31`;

      const existingActiveEntryRows = await tx.db
        .select({ id: financialEntries.id })
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            eq(financialEntries.recurrenceRuleId, rule.id),
            notInArray(financialEntries.status, ["CANCELLED", "IGNORED"]),
            gte(financialEntries.competenceDate, checkRangeStart),
            lte(financialEntries.competenceDate, checkRangeEnd),
          ),
        )
        .limit(1);
      const hasNonCancelledEntriesInActiveCycles =
        existingActiveEntryRows.length > 0;

      const nextDescription = await this.resolveNextRecurrenceDescriptionInTx(
        tx,
        {
          rule,
          requestedDescription: input.description,
          nextEntryKind,
          nextCategoryId,
          nextSubcategoryId,
          reserveId: input.reserveId,
        },
      );

      const [updated] = await tx.db
        .update(recurrenceRules)
        .set({
          description: nextDescription,
          entryKind: nextEntryKind,
          accountNature: input.accountNature ?? rule.accountNature,
          defaultAmountMinor: nextDefaultAmountMinor,
          amountMode: nextAmountMode,
          currencyCode: nextCurrencyCode,
          frequency: nextFrequency,
          customIntervalUnit: nextCustomUnit,
          customIntervalValue: nextCustomValue,
          nominalDay: nextNominalDay,
          semiMonthlySecondDay: nextSemiMonthlySecondDay,
          weekday: nextWeekday,
          startDate: nextStartDate,
          indexPercentageBps: nextIndexPercentageBps,
          indexTargetType: nextIndexTargetType,
          indexBaseRecurrenceRuleId: nextIndexBaseRecurrenceRuleId,
          indexBaseCategoryId: nextIndexBaseCategoryId,
          indexBaseSubcategoryId: nextIndexBaseSubcategoryId,
          expectedAccountId: nextAccountId,
          expectedPaymentMethodId: nextExpectedPaymentMethodId,
          categoryId: nextCategoryId,
          subcategoryId: nextSubcategoryId,
          costCenterId: nextCostCenterId,
          shortMonthPolicy: nextShortMonthPolicy,
          weekendPolicy: nextWeekendPolicy,
          endDate: nextEndDate,
          notes: input.notes !== undefined ? input.notes : rule.notes,
          updatedAt: new Date(),
        })
        .where(eq(recurrenceRules.id, ruleId))
        .returning();

      const {
        updatedCount,
        skippedManualOverridesCount,
        updatedEntries,
        prunedIncomeScopes,
      } = await this.propagateRuleChangesToOpenEntriesInTx(tx, {
        rule: updated,
        fromDueDateInclusive: null,
        overwriteManualOverrides: input.overwriteFutureManualOverrides,
        calendarChanged,
      });

      let generatedCount = 0;
      let skippedConflictCount = 0;
      if (
        updated.status === "ACTIVE" &&
        updated.entryKind !== "PLANNED_RESERVE"
      ) {
        if (
          !hasNonCancelledEntriesInActiveCycles ||
          calendarChanged ||
          classificationChanged
        ) {
          const genRes = await this.generateForActiveCyclesInTx(tx, updated);
          generatedCount = genRes.generatedCount;
          skippedConflictCount = genRes.skippedConflictCount ?? 0;
        } else {
          const today = await this.getContextTodayInTx(tx, updated.contextId);
          if (activeCycleRows.length === 0) {
            const startYear = Number(updated.startDate.slice(0, 4));
            const minDateStr = `${startYear}-01-01`;
            const maxDateStr = `${startYear}-12-31`;
            const effectiveStartStr = minDateStr > today ? minDateStr : today;
            if (effectiveStartStr <= maxDateStr) {
              const genRes = await this.generateForRangeInTx(
                tx,
                updated,
                CivilDate.parse(effectiveStartStr),
                CivilDate.parse(maxDateStr),
              );
              generatedCount += genRes.generatedCount;
              skippedConflictCount += genRes.skippedConflictCount ?? 0;
            }
          } else {
            for (const cycle of activeCycleRows) {
              const effectiveStartStr = cycle.startDate > today
                ? cycle.startDate
                : today;
              if (effectiveStartStr <= cycle.endDate) {
                const genRes = await this.generateForRangeInTx(
                  tx,
                  updated,
                  CivilDate.parse(effectiveStartStr),
                  CivilDate.parse(cycle.endDate),
                  cycle.id,
                );
                generatedCount += genRes.generatedCount;
                skippedConflictCount += genRes.skippedConflictCount ?? 0;
              }
            }
          }
        }
      }

      if (
        (rule.entryKind === "INCOME" || updated.entryKind === "INCOME") &&
        this.revenueIndexationPort
      ) {
        const scopes: RevenueAffectedScope[] = [...prunedIncomeScopes];
        for (const e of updatedEntries) {
          const ym = e.competenceDate.slice(0, 7);
          scopes.push({
            contextId: updated.contextId,
            yearMonth: ym,
            entryId: e.id,
            recurrenceRuleId: updated.id,
            categoryId: rule.categoryId,
            subcategoryId: rule.subcategoryId,
          });
          scopes.push(extractAffectedScopeFromEntry(e));
        }
        if (scopes.length > 0) {
          await this.revenueIndexationPort.recalculateForRevenueMutationInTx(
            tx,
            scopes,
          );
        }
        await this.revenueIndexationPort.syncIndexedRecurrenceDefaultsInTx(
          tx,
          updated.contextId,
          [updated.id],
        );
      }

      await this.audit.log(tx, {
        contextId: rule.contextId,
        action: "RECURRENCE_RULE_UPDATED",
        entityType: "recurrence_rule",
        entityId: ruleId,
        beforeState: {
          description: rule.description,
          amountMode: rule.amountMode,
          defaultAmountMinor: Number(rule.defaultAmountMinor),
        },
        afterState: {
          description: updated.description,
          amountMode: updated.amountMode,
          defaultAmountMinor: Number(updated.defaultAmountMinor),
          updatedOccurrencesCount: updatedCount,
          skippedManualOverridesCount,
          generatedCount,
          skippedConflictCount,
        },
      });

      const deviation = await this.evaluatePendingDeviationInTx(tx, updated);
      return {
        rule: await this.enrichSingleRuleDtoInTx(tx, updated, deviation),
        updatedCount,
        skippedManualOverridesCount,
        generatedCount,
        skippedConflictCount,
      };
    });
  }

  async deleteRecurrence(
    organizationId: string,
    userId: string,
    ruleId: string,
  ): Promise<DeleteRecurrenceResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const rule = await this.findRuleOrAuditAnomaly(tx, ruleId, true);
      await this.authz.requireContextPermission(
        tx,
        rule.contextId,
        "recurrence:manage",
      );

      const refsRes = await tx.db.execute(sql`
        SELECT
          (SELECT COUNT(*)::int FROM financial_entries fe
            WHERE fe.organization_id = ${tx.organizationId}
              AND fe.recurrence_rule_id = ${ruleId}::uuid
              AND (fe.settled_amount_minor > 0 OR fe.status IN ('SETTLED', 'PARTIALLY_SETTLED'))) AS settled_entries,
          (SELECT COUNT(*)::int FROM ledger_movements lm
            JOIN financial_entries fe ON fe.id = lm.financial_entry_id
            WHERE fe.organization_id = ${tx.organizationId}
              AND fe.recurrence_rule_id = ${ruleId}::uuid) AS ledger_movs,
          (SELECT COUNT(*)::int FROM recurrence_rules rr
            WHERE rr.organization_id = ${tx.organizationId}
              AND rr.index_base_recurrence_rule_id = ${ruleId}::uuid) AS indexed_rules,
          (SELECT COUNT(*)::int FROM financial_entries fe
            WHERE fe.organization_id = ${tx.organizationId}
              AND fe.index_base_recurrence_rule_id = ${ruleId}::uuid) AS indexed_entries,
          (SELECT COUNT(*)::int FROM annual_budget_items abi
            WHERE abi.organization_id = ${tx.organizationId}
              AND abi.index_base_recurrence_rule_id = ${ruleId}::uuid) AS indexed_budget
      `);
      const r = (refsRes as unknown as Array<Record<string, number>>)[0] ?? {};
      const movs = Number(r.settled_entries ?? 0) + Number(r.ledger_movs ?? 0);
      if (movs > 0) {
        throw new DomainInvariantError(
          `Não é possível excluir a recorrência "${rule.description}" porque ela possui ${movs} ocorrência(s) com liquidação ou movimentação bancária. Pause ou encerre a regra em vez de excluir.`,
          "RESOURCE_HAS_MOVEMENTS",
        );
      }

      const idxDeps = Number(r.indexed_rules ?? 0) +
        Number(r.indexed_entries ?? 0) + Number(r.indexed_budget ?? 0);
      if (idxDeps > 0) {
        throw new DomainInvariantError(
          `Não é possível excluir a recorrência "${rule.description}" porque ${idxDeps} despesa(s) ou regra(s) percentual(is) depende(m) dela.`,
          "RESOURCE_HAS_LINKS",
        );
      }

      const closedYears = await this.getClosedYearsSetInTx(tx, rule.contextId);
      const allEntries = await tx.db
        .select({
          id: financialEntries.id,
          competenceDate: financialEntries.competenceDate,
        })
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            eq(financialEntries.recurrenceRuleId, ruleId),
          ),
        );

      if (
        allEntries.some((e) =>
          closedYears.has(Number(e.competenceDate.slice(0, 4)))
        )
      ) {
        throw new DomainInvariantError(
          "Esta recorrência possui ocorrências em ciclo anual fechado e não pode ser excluída.",
          "CLOSED_CYCLE_MODIFICATION_DENIED",
        );
      }

      if (allEntries.length > 0) {
        const entryIdsExpr = sql.join(
          allEntries.map((e) => sql`${e.id}::uuid`),
          sql`, `,
        );
        await tx.db.execute(sql`
          UPDATE indexed_expense_divergences
          SET trigger_entry_id = NULL, updated_at = now()
          WHERE organization_id = ${tx.organizationId}
            AND trigger_entry_id IN (${entryIdsExpr})
        `);
        await tx.db.execute(sql`
          UPDATE indexed_expense_divergences
          SET complementary_entry_id = NULL, status = 'OPEN', updated_at = now()
          WHERE organization_id = ${tx.organizationId}
            AND complementary_entry_id IN (${entryIdsExpr})
        `);
        await tx.db
          .delete(financialEntries)
          .where(
            and(
              eq(financialEntries.organizationId, tx.organizationId),
              eq(financialEntries.recurrenceRuleId, ruleId),
            ),
          );
      }

      await tx.db.execute(sql`
        UPDATE annual_budget_items
        SET recurrence_rule_id = NULL, updated_at = now()
        WHERE organization_id = ${tx.organizationId}
          AND recurrence_rule_id = ${ruleId}::uuid
      `);
      await tx.db.execute(sql`
        UPDATE what_if_adjustments
        SET target_recurrence_rule_id = NULL
        WHERE organization_id = ${tx.organizationId}
          AND target_recurrence_rule_id = ${ruleId}::uuid
      `);

      await tx.db
        .delete(recurrenceRules)
        .where(
          and(
            eq(recurrenceRules.id, ruleId),
            eq(recurrenceRules.organizationId, tx.organizationId),
          ),
        );

      if (rule.entryKind === "INCOME" && this.revenueIndexationPort) {
        const scopes: RevenueAffectedScope[] = allEntries.map((e) => ({
          contextId: rule.contextId,
          yearMonth: e.competenceDate.slice(0, 7),
          recurrenceRuleId: ruleId,
          categoryId: rule.categoryId,
          subcategoryId: rule.subcategoryId,
        }));
        if (scopes.length > 0) {
          await this.revenueIndexationPort.recalculateForRevenueMutationInTx(
            tx,
            scopes,
          );
        }
      }

      await this.audit.log(tx, {
        contextId: rule.contextId,
        action: "RECURRENCE_RULE_DELETED",
        entityType: "recurrence_rule",
        entityId: ruleId,
        beforeState: {
          description: rule.description,
          entryKind: rule.entryKind,
          defaultAmountMinor: Number(rule.defaultAmountMinor),
        },
        afterState: { deletedOpenEntriesCount: allEntries.length },
      });

      return {
        deletedRecurrenceId: ruleId,
        deletedOpenEntriesCount: allEntries.length,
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

        const toCancelEntries = openEntries.filter((e) =>
          !closedYears.has(Number(e.competenceDate.slice(0, 4)))
        );
        const toCancelIds = toCancelEntries.map((e) => e.id);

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

          if (rule.entryKind === "INCOME" && this.revenueIndexationPort) {
            await this.revenueIndexationPort.recalculateForRevenueMutationInTx(
              tx,
              toCancelEntries.map(extractAffectedScopeFromEntry),
            );
          }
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

      return await this.enrichSingleRuleDtoInTx(tx, updated);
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

      await this.validateRecurrenceSubcategoryPolicyInTx(tx, {
        contextId: rule.contextId,
        entryKind: rule.entryKind as "INCOME" | "EXPENSE" | "PLANNED_RESERVE",
        subcategoryId: rule.subcategoryId,
        frequency: rule.frequency,
        customIntervalUnit: rule.customIntervalUnit,
        customIntervalValue: rule.customIntervalValue,
        startDate: rule.startDate,
        endDate: rule.endDate,
        status: "ACTIVE",
        excludeRuleId: rule.id,
      });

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

      return await this.enrichSingleRuleDtoInTx(tx, updated);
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

        const toCancelEntries = openAfter.filter((e) =>
          !closedYears.has(Number(e.competenceDate.slice(0, 4)))
        );
        const toCancel = toCancelEntries.map((e) => e.id);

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

          if (rule.entryKind === "INCOME" && this.revenueIndexationPort) {
            await this.revenueIndexationPort.recalculateForRevenueMutationInTx(
              tx,
              toCancelEntries.map(extractAffectedScopeFromEntry),
            );
          }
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

      return await this.enrichSingleRuleDtoInTx(tx, updated);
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
        const res = await this.generateForRangeInTx(
          tx,
          rule,
          CivilDate.parse(input.fromDate),
          CivilDate.parse(input.toDate),
        );
        return {
          generatedCount: res.generatedCount,
          skippedExistingCount: res.skippedExistingCount,
        };
      }

      const res = await this.generateForActiveCyclesInTx(tx, rule);
      return {
        generatedCount: res.generatedCount,
        skippedExistingCount: res.skippedExistingCount,
      };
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

      if (entry.status === "IGNORED") {
        throw new DomainInvariantError(
          "Esta previsão está ignorada. Restaure-a antes de editar na série.",
          "RECURRENCE_IMMUTABLE_HISTORY",
        );
      }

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
        let nextAmountMode = entry.amountMode as
          | "FIXED"
          | "PERCENTAGE_OF_REVENUE";
        if (input.amountMode !== undefined) {
          nextAmountMode = input.amountMode;
        } else if (input.indexation) {
          nextAmountMode = "PERCENTAGE_OF_REVENUE";
        } else if (
          input.plannedAmountMinor !== undefined &&
          entry.amountMode === "PERCENTAGE_OF_REVENUE"
        ) {
          nextAmountMode = "FIXED";
        }

        if (
          rule.entryKind !== "EXPENSE" &&
          (nextAmountMode === "PERCENTAGE_OF_REVENUE" || input.indexation)
        ) {
          throw new DomainInvariantError(
            "Apenas despesas podem ser vinculadas a percentual sobre receita.",
            "INDEXED_TARGET_MUST_BE_INCOME",
          );
        }

        let nextPlannedAmountMinor = input.plannedAmountMinor !== undefined
          ? BigInt(input.plannedAmountMinor)
          : entry.plannedAmountMinor;
        let nextIndexPercentageBps = entry.indexPercentageBps;
        let nextIndexTargetType = entry.indexTargetType;
        let nextIndexBaseEntryId = entry.indexBaseEntryId;
        let nextIndexBaseRecurrenceRuleId = entry.indexBaseRecurrenceRuleId;
        let nextIndexBaseCategoryId = entry.indexBaseCategoryId;
        let nextIndexBaseSubcategoryId = entry.indexBaseSubcategoryId;
        let nextLastComputedBaseMinor = entry.lastComputedBaseMinor;
        let nextLastComputedAt = entry.lastComputedAt;

        if (
          rule.entryKind === "EXPENSE" &&
          nextAmountMode === "PERCENTAGE_OF_REVENUE"
        ) {
          const spec: ExpenseIndexationInput | null = input.indexation
            ? input.indexation
            : entry.indexPercentageBps && entry.indexTargetType
            ? {
              percentageBps: entry.indexPercentageBps,
              targetType: entry
                .indexTargetType as ExpenseIndexationInput["targetType"],
              baseEntryId: entry.indexBaseEntryId,
              baseRecurrenceRuleId: entry.indexBaseRecurrenceRuleId,
              baseCategoryId: entry.indexBaseCategoryId,
              baseSubcategoryId: entry.indexBaseSubcategoryId,
            }
            : null;
          if (!spec) {
            throw new DomainInvariantError(
              "Informe o percentual e a receita base vinculada.",
              "INDEXED_TARGET_MUST_BE_INCOME",
            );
          }
          if (!this.revenueIndexationPort) {
            throw new DomainInvariantError(
              "Serviço de indexação de receitas indisponível.",
            );
          }
          const calc = await this.revenueIndexationPort
            .validateAndComputeForEntryInTx(tx, {
              contextId: entry.contextId,
              entryKind: "EXPENSE",
              currencyCode: entry.currencyCode.trim(),
              competenceDate: entry.competenceDate,
              indexation: spec,
              selfEntryId: entry.id,
            });
          nextPlannedAmountMinor = calc.computedAmountMinor;
          nextIndexPercentageBps = spec.percentageBps;
          nextIndexTargetType = spec.targetType;
          nextIndexBaseEntryId = spec.baseEntryId ?? null;
          nextIndexBaseRecurrenceRuleId = spec.baseRecurrenceRuleId ?? null;
          nextIndexBaseCategoryId = spec.baseCategoryId ?? null;
          nextIndexBaseSubcategoryId = spec.baseSubcategoryId ?? null;
          nextLastComputedBaseMinor = calc.baseAmountMinor;
          nextLastComputedAt = new Date();
        } else if (nextAmountMode === "FIXED") {
          nextIndexPercentageBps = null;
          nextIndexTargetType = null;
          nextIndexBaseEntryId = null;
          nextIndexBaseRecurrenceRuleId = null;
          nextIndexBaseCategoryId = null;
          nextIndexBaseSubcategoryId = null;
          nextLastComputedBaseMinor = null;
          nextLastComputedAt = null;
        }

        const nextEntryCatId = input.categoryId ?? entry.categoryId;
        const nextEntrySubcatId = input.subcategoryId !== undefined
          ? input.subcategoryId
          : entry.subcategoryId;
        if (
          nextEntrySubcatId &&
          nextEntrySubcatId !== entry.subcategoryId &&
          (rule.entryKind === "INCOME" || rule.entryKind === "EXPENSE")
        ) {
          await assertSubcategoryMonthlySlotAvailableInTx(tx, {
            contextId: entry.contextId,
            entryKind: rule.entryKind,
            subcategoryId: nextEntrySubcatId,
            competenceMonth: entry.competenceDate.slice(0, 7),
            excludeEntryId: entry.id,
          });
        }
        let nextEntryDescription = entry.description;
        let nextEntryIsAutoDerived = entry.isDescriptionAutoDerived;
        if (input.description !== undefined) {
          const trimmed = input.description?.trim() ?? "";
          if (trimmed.length === 0) {
            nextEntryDescription = await this.deriveRecurrenceDescriptionInTx(
              tx,
              {
                contextId: entry.contextId,
                entryKind: rule.entryKind as
                  | "INCOME"
                  | "EXPENSE"
                  | "PLANNED_RESERVE",
                categoryId: nextEntryCatId,
                subcategoryId: nextEntrySubcatId,
              },
            );
            nextEntryIsAutoDerived = true;
          } else {
            nextEntryDescription = trimmed;
            nextEntryIsAutoDerived = false;
          }
        } else if (
          entry.isDescriptionAutoDerived &&
          (input.categoryId !== undefined || input.subcategoryId !== undefined)
        ) {
          nextEntryDescription = await this.deriveRecurrenceDescriptionInTx(
            tx,
            {
              contextId: entry.contextId,
              entryKind: rule.entryKind as
                | "INCOME"
                | "EXPENSE"
                | "PLANNED_RESERVE",
              categoryId: nextEntryCatId,
              subcategoryId: nextEntrySubcatId,
            },
          );
          nextEntryIsAutoDerived = true;
        }

        const [updatedEntry] = await tx.db
          .update(financialEntries)
          .set({
            description: nextEntryDescription,
            isDescriptionAutoDerived: nextEntryIsAutoDerived,
            plannedAmountMinor: nextPlannedAmountMinor,
            amountMode: nextAmountMode,
            indexPercentageBps: nextIndexPercentageBps,
            indexTargetType: nextIndexTargetType,
            indexBaseEntryId: nextIndexBaseEntryId,
            indexBaseRecurrenceRuleId: nextIndexBaseRecurrenceRuleId,
            indexBaseCategoryId: nextIndexBaseCategoryId,
            indexBaseSubcategoryId: nextIndexBaseSubcategoryId,
            lastComputedBaseMinor: nextLastComputedBaseMinor,
            lastComputedAt: nextLastComputedAt,
            dueDate: input.dueDate ?? entry.dueDate,
            categoryId: nextEntryCatId,
            subcategoryId: nextEntrySubcatId,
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

        if (
          rule.entryKind === "INCOME" &&
          this.revenueIndexationPort &&
          (entry.plannedAmountMinor !== updatedEntry.plannedAmountMinor ||
            entry.categoryId !== updatedEntry.categoryId ||
            entry.subcategoryId !== updatedEntry.subcategoryId)
        ) {
          await this.revenueIndexationPort.recalculateForRevenueMutationInTx(
            tx,
            [
              extractAffectedScopeFromEntry(entry),
              extractAffectedScopeFromEntry(updatedEntry),
            ],
            { triggerEntryId: updatedEntry.id },
          );
        }

        await this.audit.log(tx, {
          contextId: entry.contextId,
          action: "OCCURRENCE_EDITED_IN_SCOPE",
          entityType: "financial_entry",
          entityId: entry.id,
          beforeState: {
            plannedAmountMinor: Number(entry.plannedAmountMinor),
            amountMode: entry.amountMode,
            description: entry.description,
            dueDate: entry.dueDate,
          },
          afterState: {
            plannedAmountMinor: Number(updatedEntry.plannedAmountMinor),
            amountMode: updatedEntry.amountMode,
            description: updatedEntry.description,
            dueDate: updatedEntry.dueDate,
            isRecurrenceOverride: true,
          },
          metadata: { scope: "ONLY_THIS", recurrenceRuleId: rule.id },
        });

        const [enrichedEntry] = await this.enrichEntryDtosInTx(
          tx,
          [updatedEntry],
          today,
        );
        return {
          entry: enrichedEntry,
          updatedCount: 1,
          skippedManualOverridesCount: 0,
          updatedRule: await this.enrichSingleRuleDtoInTx(tx, rule),
        };
      }

      // THIS_AND_FUTURE or ENTIRE_RULE: update rule defaults + open entries
      const nextRuleAmountMode = (input.amountMode ?? rule.amountMode) as
        | "FIXED"
        | "PERCENTAGE_OF_REVENUE";
      if (
        rule.entryKind !== "EXPENSE" &&
        (nextRuleAmountMode === "PERCENTAGE_OF_REVENUE" || input.indexation)
      ) {
        throw new DomainInvariantError(
          "Apenas recorrências de despesa podem ser vinculadas a percentual sobre receita.",
          "INDEXED_TARGET_MUST_BE_INCOME",
        );
      }

      let nextRuleDefaultMinor = input.plannedAmountMinor !== undefined
        ? BigInt(input.plannedAmountMinor)
        : rule.defaultAmountMinor;
      let nextRulePctBps = rule.indexPercentageBps;
      let nextRuleTargetType = rule.indexTargetType;
      let nextRuleBaseRuleId = rule.indexBaseRecurrenceRuleId;
      let nextRuleBaseCatId = rule.indexBaseCategoryId;
      let nextRuleBaseSubcatId = rule.indexBaseSubcategoryId;

      if (
        rule.entryKind === "EXPENSE" &&
        nextRuleAmountMode === "PERCENTAGE_OF_REVENUE"
      ) {
        if (input.indexation?.targetType === "ENTRY") {
          throw new DomainInvariantError(
            "Regras de recorrência só podem ser vinculadas a outra regra de recorrência ou categoria de receita.",
            "BUSINESS_RULE_VIOLATION",
          );
        }
        const spec: RecurrenceIndexationInput | null = input.indexation
          ? {
            percentageBps: input.indexation.percentageBps,
            targetType: input.indexation
              .targetType as RecurrenceIndexationInput["targetType"],
            baseRecurrenceRuleId: input.indexation.baseRecurrenceRuleId,
            baseCategoryId: input.indexation.baseCategoryId,
            baseSubcategoryId: input.indexation.baseSubcategoryId,
          }
          : rule.indexPercentageBps && rule.indexTargetType
          ? {
            percentageBps: rule.indexPercentageBps,
            targetType: rule
              .indexTargetType as RecurrenceIndexationInput["targetType"],
            baseRecurrenceRuleId: rule.indexBaseRecurrenceRuleId,
            baseCategoryId: rule.indexBaseCategoryId,
            baseSubcategoryId: rule.indexBaseSubcategoryId,
          }
          : null;
        if (!spec) {
          throw new DomainInvariantError(
            "Informe o percentual e a receita base vinculada.",
            "INDEXED_TARGET_MUST_BE_INCOME",
          );
        }
        if (!this.revenueIndexationPort) {
          throw new DomainInvariantError(
            "Serviço de indexação de receitas indisponível.",
          );
        }
        await this.revenueIndexationPort.validateAndResolveTargetInTx(
          tx,
          rule.contextId,
          spec,
          { selfRuleId: rule.id },
        );
        nextRulePctBps = spec.percentageBps;
        nextRuleTargetType = spec.targetType;
        nextRuleBaseRuleId = spec.baseRecurrenceRuleId ?? null;
        nextRuleBaseCatId = spec.baseCategoryId ?? null;
        nextRuleBaseSubcatId = spec.baseSubcategoryId ?? null;
        if (input.plannedAmountMinor === undefined) {
          nextRuleDefaultMinor = await this.revenueIndexationPort
            .computeRecurrenceDefaultAmountInTx(tx, {
              contextId: rule.contextId,
              currencyCode: rule.currencyCode.trim(),
              referenceDate: entry.competenceDate,
              indexation: spec,
            });
        }
      } else if (
        nextRuleAmountMode === "FIXED" &&
        rule.amountMode === "PERCENTAGE_OF_REVENUE"
      ) {
        nextRulePctBps = null;
        nextRuleTargetType = null;
        nextRuleBaseRuleId = null;
        nextRuleBaseCatId = null;
        nextRuleBaseSubcatId = null;
      }

      const nextRuleCategoryId = input.categoryId ?? rule.categoryId;
      const nextRuleSubcategoryId = input.subcategoryId !== undefined
        ? input.subcategoryId
        : rule.subcategoryId;
      await this.validateRecurrenceSubcategoryPolicyInTx(tx, {
        contextId: rule.contextId,
        entryKind: rule.entryKind as "INCOME" | "EXPENSE" | "PLANNED_RESERVE",
        subcategoryId: nextRuleSubcategoryId,
        frequency: rule.frequency,
        customIntervalUnit: rule.customIntervalUnit,
        customIntervalValue: rule.customIntervalValue,
        startDate: rule.startDate,
        endDate: rule.endDate,
        status: rule.status,
        excludeRuleId: rule.id,
      });
      const nextRuleDescription = await this
        .resolveNextRecurrenceDescriptionInTx(
          tx,
          {
            rule,
            requestedDescription: input.description,
            nextEntryKind: rule.entryKind as
              | "INCOME"
              | "EXPENSE"
              | "PLANNED_RESERVE",
            nextCategoryId: nextRuleCategoryId,
            nextSubcategoryId: nextRuleSubcategoryId,
          },
        );

      const [updatedRule] = await tx.db
        .update(recurrenceRules)
        .set({
          description: nextRuleDescription,
          defaultAmountMinor: nextRuleDefaultMinor,
          amountMode: nextRuleAmountMode,
          indexPercentageBps: nextRulePctBps,
          indexTargetType: nextRuleTargetType,
          indexBaseRecurrenceRuleId: nextRuleBaseRuleId,
          indexBaseCategoryId: nextRuleBaseCatId,
          indexBaseSubcategoryId: nextRuleBaseSubcatId,
          categoryId: nextRuleCategoryId,
          subcategoryId: nextRuleSubcategoryId,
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
      const {
        updatedCount,
        skippedManualOverridesCount,
        updatedEntries,
      } = await this.propagateRuleChangesToOpenEntriesInTx(tx, {
        rule: updatedRule,
        fromDueDateInclusive: fromDueDate,
        anchorEntryId: entry.id,
        overwriteManualOverrides: input.overwriteFutureManualOverrides,
      });

      if (
        updatedRule.status === "ACTIVE" &&
        updatedRule.entryKind !== "PLANNED_RESERVE" &&
        (nextRuleCategoryId !== rule.categoryId ||
          nextRuleSubcategoryId !== rule.subcategoryId)
      ) {
        if (input.scope === "ENTIRE_RULE") {
          await this.generateForActiveCyclesInTx(tx, updatedRule);
        } else if (input.scope === "THIS_AND_FUTURE") {
          const activeCycleRows = await tx.db
            .select()
            .from(annualCycles)
            .where(
              and(
                eq(annualCycles.organizationId, tx.organizationId),
                eq(annualCycles.contextId, updatedRule.contextId),
                eq(annualCycles.status, "ACTIVE"),
              ),
            )
            .orderBy(asc(annualCycles.year));
          if (activeCycleRows.length === 0) {
            const startYear = Number(updatedRule.startDate.slice(0, 4));
            const minDate = `${startYear}-01-01`;
            const maxDate = `${startYear}-12-31`;
            const effStart = minDate > entry.competenceDate
              ? minDate
              : entry.competenceDate;
            if (effStart <= maxDate) {
              await this.generateForRangeInTx(
                tx,
                updatedRule,
                CivilDate.parse(effStart),
                CivilDate.parse(maxDate),
              );
            }
          } else {
            for (const cycle of activeCycleRows) {
              const effStart = cycle.startDate > entry.competenceDate
                ? cycle.startDate
                : entry.competenceDate;
              if (effStart <= cycle.endDate) {
                await this.generateForRangeInTx(
                  tx,
                  updatedRule,
                  CivilDate.parse(effStart),
                  CivilDate.parse(cycle.endDate),
                  cycle.id,
                );
              }
            }
          }
        }
      }

      if (updatedRule.entryKind === "INCOME" && this.revenueIndexationPort) {
        const scopes: RevenueAffectedScope[] = [];
        for (const e of updatedEntries) {
          const ym = e.competenceDate.slice(0, 7);
          scopes.push({
            contextId: updatedRule.contextId,
            yearMonth: ym,
            entryId: e.id,
            recurrenceRuleId: updatedRule.id,
            categoryId: rule.categoryId,
            subcategoryId: rule.subcategoryId,
          });
          scopes.push(extractAffectedScopeFromEntry(e));
        }
        if (scopes.length > 0) {
          await this.revenueIndexationPort.recalculateForRevenueMutationInTx(
            tx,
            scopes,
          );
        }
        await this.revenueIndexationPort.syncIndexedRecurrenceDefaultsInTx(
          tx,
          updatedRule.contextId,
          [updatedRule.id],
        );
      }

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
          amountMode: rule.amountMode,
          description: rule.description,
          categoryId: rule.categoryId,
        },
        afterState: {
          defaultAmountMinor: Number(updatedRule.defaultAmountMinor),
          amountMode: updatedRule.amountMode,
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

      const [enrichedEntry] = await this.enrichEntryDtosInTx(
        tx,
        [refreshedEntry],
        today,
      );
      return {
        entry: enrichedEntry,
        updatedCount,
        skippedManualOverridesCount,
        updatedRule: await this.enrichSingleRuleDtoInTx(tx, updatedRule),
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

      const {
        updatedCount,
        skippedManualOverridesCount,
        updatedEntries,
      } = await this.propagateRuleChangesToOpenEntriesInTx(tx, {
        rule: updatedRule,
        fromDueDateInclusive: effectiveFrom,
        overwriteManualOverrides: input.overwriteFutureManualOverrides,
      });

      if (updatedRule.entryKind === "INCOME" && this.revenueIndexationPort) {
        if (updatedEntries.length > 0) {
          await this.revenueIndexationPort.recalculateForRevenueMutationInTx(
            tx,
            updatedEntries.map(extractAffectedScopeFromEntry),
          );
        }
        await this.revenueIndexationPort.syncIndexedRecurrenceDefaultsInTx(
          tx,
          updatedRule.contextId,
          [updatedRule.id],
        );
      }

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
        rule: await this.enrichSingleRuleDtoInTx(tx, updatedRule, null),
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

      return await this.enrichSingleRuleDtoInTx(tx, updated, null);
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
  ): Promise<GenerateOccurrencesResponse & { skippedConflictCount: number }> {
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
    let totalSkippedConflict = 0;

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
      totalSkippedConflict += res.skippedConflictCount;
    }

    return {
      generatedCount: totalGenerated,
      skippedExistingCount: totalSkipped,
      skippedConflictCount: totalSkippedConflict,
    };
  }

  async generateForRangeInTx(
    tx: TenantTransaction,
    rule: typeof recurrenceRules.$inferSelect,
    rangeStart: CivilDate,
    rangeEnd: CivilDate,
    explicitCycleId?: string,
  ): Promise<GenerateOccurrencesResponse & { skippedConflictCount: number }> {
    if (rule.entryKind === "PLANNED_RESERVE" || !rule.categoryId) {
      return {
        generatedCount: 0,
        skippedExistingCount: 0,
        skippedConflictCount: 0,
      };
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
      return {
        generatedCount: 0,
        skippedExistingCount: 0,
        skippedConflictCount: 0,
      };
    }

    // Never auto-generate into CLOSED cycles
    const writableSlots = plannedSlots.filter((slot) => {
      const yr = Number(slot.competenceDate.slice(0, 4));
      return cycleByYear.get(yr)?.status !== "CLOSED";
    });

    if (writableSlots.length === 0) {
      return {
        generatedCount: 0,
        skippedExistingCount: 0,
        skippedConflictCount: 0,
      };
    }

    const ignoredRows = await tx.db
      .select({
        occurrenceKey: financialEntries.recurrenceOccurrenceKey,
        competenceDate: financialEntries.competenceDate,
        dueDate: financialEntries.dueDate,
      })
      .from(financialEntries)
      .where(
        and(
          eq(financialEntries.organizationId, tx.organizationId),
          eq(financialEntries.contextId, rule.contextId),
          eq(financialEntries.recurrenceRuleId, rule.id),
          eq(financialEntries.status, "IGNORED"),
        ),
      );

    let slotsToInsert: MaterializedOccurrencePlan[] = [];
    let skippedIgnoredCount = 0;
    for (const slot of writableSlots) {
      if (
        shouldSkipSlotDueToIgnoredOccurrence({
          frequency: rule.frequency,
          customIntervalUnit: rule.customIntervalUnit,
          customIntervalValue: rule.customIntervalValue,
          slot,
          ignoredOccurrences: ignoredRows,
        })
      ) {
        skippedIgnoredCount += 1;
      } else {
        slotsToInsert.push(slot);
      }
    }

    if (slotsToInsert.length === 0) {
      return {
        generatedCount: 0,
        skippedExistingCount: skippedIgnoredCount,
        skippedConflictCount: 0,
      };
    }

    let skippedOccupiedCount = 0;
    let skippedSelfExistingCount = 0;
    const allowMultiple = rule.subcategoryId
      ? await loadSubcategoryMultipleAllowedInTx(tx, rule.subcategoryId)
      : true;
    if (
      rule.subcategoryId &&
      !allowMultiple &&
      (rule.entryKind === "INCOME" || rule.entryKind === "EXPENSE")
    ) {
      const uniqueMonths = [
        ...new Set(
          slotsToInsert.map((s) => s.competenceDate.slice(0, 7)),
        ),
      ].sort();
      const conflictByMonth = new Map<
        string,
        typeof financialEntries.$inferSelect
      >();
      for (const ym of uniqueMonths) {
        const conflict = await findSubcategoryMonthConflictInTx(tx, {
          contextId: rule.contextId,
          entryKind: rule.entryKind,
          subcategoryId: rule.subcategoryId,
          competenceMonth: ym,
          lockRows: true,
        });
        if (conflict) {
          conflictByMonth.set(ym, conflict);
        }
      }
      const seenMonthsInBatch = new Set<string>();
      const nonConflictingSlots: MaterializedOccurrencePlan[] = [];
      for (const slot of slotsToInsert) {
        const ym = slot.competenceDate.slice(0, 7);
        const existingConflict = conflictByMonth.get(ym);
        if (existingConflict) {
          if (existingConflict.recurrenceRuleId === rule.id) {
            skippedSelfExistingCount += 1;
          } else {
            skippedOccupiedCount += 1;
          }
          continue;
        }
        if (seenMonthsInBatch.has(ym)) {
          skippedOccupiedCount += 1;
          continue;
        }
        seenMonthsInBatch.add(ym);
        nonConflictingSlots.push(slot);
      }
      slotsToInsert = nonConflictingSlots;
      if (slotsToInsert.length === 0) {
        return {
          generatedCount: 0,
          skippedExistingCount: skippedIgnoredCount +
            skippedSelfExistingCount + skippedOccupiedCount,
          skippedConflictCount: skippedOccupiedCount,
        };
      }
    }

    const isIndexedExpense = rule.entryKind === "EXPENSE" &&
      rule.amountMode === "PERCENTAGE_OF_REVENUE" &&
      Boolean(rule.indexPercentageBps) &&
      Boolean(rule.indexTargetType) &&
      Boolean(this.revenueIndexationPort);

    const calcByMonth = new Map<string, ComputedEntryIndexationResult>();
    const now = this.clock.now();

    if (isIndexedExpense) {
      const spec: ExpenseIndexationInput = {
        percentageBps: rule.indexPercentageBps!,
        targetType: rule
          .indexTargetType as ExpenseIndexationInput["targetType"],
        baseRecurrenceRuleId: rule.indexBaseRecurrenceRuleId,
        baseCategoryId: rule.indexBaseCategoryId,
        baseSubcategoryId: rule.indexBaseSubcategoryId,
      };
      for (const slot of slotsToInsert) {
        const ym = slot.competenceDate.slice(0, 7);
        if (!calcByMonth.has(ym)) {
          const calc = await this.revenueIndexationPort!
            .validateAndComputeForEntryInTx(tx, {
              contextId: rule.contextId,
              entryKind: "EXPENSE",
              currencyCode: rule.currencyCode.trim(),
              competenceDate: slot.competenceDate,
              indexation: spec,
            });
          calcByMonth.set(ym, calc);
        }
      }
    }

    const isDescriptionAutoDerived = await this
      .isRuleDescriptionAutoDerivedInTx(tx, rule);

    const valuesToInsert = slotsToInsert.map((slot) => {
      const yr = Number(slot.competenceDate.slice(0, 4));
      const matchedCycle = explicitCycleId ?? cycleByYear.get(yr)?.id ?? null;
      const ym = slot.competenceDate.slice(0, 7);
      const calc = isIndexedExpense ? calcByMonth.get(ym) : undefined;
      return {
        id: generateUuidV7(),
        organizationId: tx.organizationId,
        contextId: rule.contextId,
        entryKind: rule.entryKind as "INCOME" | "EXPENSE",
        originType: "RECURRENCE",
        description: rule.description,
        isDescriptionAutoDerived,
        notes: rule.notes,
        currencyCode: rule.currencyCode.trim(),
        plannedAmountMinor: calc
          ? calc.computedAmountMinor
          : rule.defaultAmountMinor,
        settledAmountMinor: 0n,
        categoryId: rule.categoryId!,
        subcategoryId: rule.subcategoryId,
        costCenterId: rule.costCenterId ?? null,
        expectedAccountId: rule.expectedAccountId,
        expectedPaymentMethodId: rule.expectedPaymentMethodId ?? null,
        competenceDate: slot.competenceDate,
        dueDate: slot.dueDate,
        status: slot.initialStatus,
        dreEligible: true,
        recurrenceRuleId: rule.id,
        recurrenceOccurrenceKey: slot.occurrenceKey,
        isRecurrenceOverride: false,
        annualCycleId: matchedCycle,
        amountMode: isIndexedExpense ? "PERCENTAGE_OF_REVENUE" : "FIXED",
        indexPercentageBps: isIndexedExpense ? rule.indexPercentageBps : null,
        indexTargetType: isIndexedExpense ? rule.indexTargetType : null,
        indexBaseEntryId: null,
        indexBaseRecurrenceRuleId: isIndexedExpense
          ? rule.indexBaseRecurrenceRuleId
          : null,
        indexBaseCategoryId: isIndexedExpense ? rule.indexBaseCategoryId : null,
        indexBaseSubcategoryId: isIndexedExpense
          ? rule.indexBaseSubcategoryId
          : null,
        lastComputedBaseMinor: calc ? calc.baseAmountMinor : null,
        lastComputedAt: calc ? now : null,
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
      .returning();

    if (
      rule.entryKind === "INCOME" &&
      inserted.length > 0 &&
      this.revenueIndexationPort
    ) {
      await this.revenueIndexationPort.recalculateForRevenueMutationInTx(
        tx,
        inserted.map(extractAffectedScopeFromEntry),
      );
    }

    return {
      generatedCount: inserted.length,
      skippedExistingCount: skippedIgnoredCount + skippedSelfExistingCount +
        skippedOccupiedCount + (valuesToInsert.length - inserted.length),
      skippedConflictCount: skippedOccupiedCount,
    };
  }

  private async propagateRuleChangesToOpenEntriesInTx(
    tx: TenantTransaction,
    params: {
      rule: typeof recurrenceRules.$inferSelect;
      fromDueDateInclusive: string | null;
      anchorEntryId?: string;
      overwriteManualOverrides: boolean;
      calendarChanged?: boolean;
    },
  ): Promise<{
    updatedCount: number;
    skippedManualOverridesCount: number;
    updatedEntries: (typeof financialEntries.$inferSelect)[];
    prunedIncomeScopes: RevenueAffectedScope[];
  }> {
    const {
      rule,
      fromDueDateInclusive,
      anchorEntryId,
      overwriteManualOverrides,
      calendarChanged = false,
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

    let toUpdateEntries: (typeof financialEntries.$inferSelect)[] = [];
    let skippedManualOverridesCount = 0;

    for (const c of openCandidates) {
      const isAnchor = anchorEntryId && c.id === anchorEntryId;
      if (c.isRecurrenceOverride && !overwriteManualOverrides && !isAnchor) {
        skippedManualOverridesCount += 1;
        continue;
      }
      toUpdateEntries.push(c);
    }

    const slotByEntryId = new Map<string, MaterializedOccurrencePlan>();
    const prunedIncomeScopes: RevenueAffectedScope[] = [];

    if (calendarChanged && toUpdateEntries.length > 0) {
      const [ctxRows, orgRows] = await Promise.all([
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
      ]);
      const today = this.clock.today(
        ctxRows[0]?.timezone ?? "America/Sao_Paulo",
      );
      const horizonMode =
        (orgRows[0]?.committedHorizonMode ?? "END_OF_MONTH") as
          | "END_OF_MONTH"
          | "NEXT_30_DAYS";

      let maxDateStr = rule.startDate;
      for (const e of toUpdateEntries) {
        if (e.competenceDate > maxDateStr) maxDateStr = e.competenceDate;
        if (e.dueDate > maxDateStr) maxDateStr = e.dueDate;
      }
      const maxYear = Number(maxDateStr.slice(0, 4));
      const maxMonth = Number(maxDateStr.slice(5, 7));
      const maxMonthEnd = CivilDate.fromParts(
        maxYear,
        maxMonth,
        daysInMonth(maxYear, maxMonth),
      ).toString();
      const effectiveEndStr = rule.endDate && rule.endDate < maxMonthEnd
        ? rule.endDate
        : maxMonthEnd;

      const plannedSlots = effectiveEndStr >= rule.startDate
        ? planOccurrencesForRange({
          spec: ruleRowToCalendarSpec(rule),
          rangeStart: CivilDate.parse(rule.startDate),
          rangeEnd: CivilDate.parse(effectiveEndStr),
          todayInContextTz: today,
          committedHorizonMode: horizonMode,
        })
        : [];
      const slotByOccurrenceKey = new Map(
        plannedSlots.map((s) => [s.occurrenceKey, s]),
      );

      const keptEntries: (typeof financialEntries.$inferSelect)[] = [];
      const orphanCandidates: (typeof financialEntries.$inferSelect)[] = [];

      for (const e of toUpdateEntries) {
        const matchedSlot = e.recurrenceOccurrenceKey
          ? slotByOccurrenceKey.get(e.recurrenceOccurrenceKey)
          : undefined;
        if (matchedSlot) {
          slotByEntryId.set(e.id, matchedSlot);
          keptEntries.push(e);
        } else if (
          e.settledAmountMinor === 0n &&
          (!e.isRecurrenceOverride || overwriteManualOverrides) &&
          !(anchorEntryId && e.id === anchorEntryId)
        ) {
          orphanCandidates.push(e);
        } else {
          keptEntries.push(e);
        }
      }

      if (orphanCandidates.length > 0) {
        const candidateIdsSql = sql.join(
          orphanCandidates.map((e) => sql`${e.id}::uuid`),
          sql`, `,
        );
        const refRows = await tx.db.execute(sql`
          SELECT id FROM financial_entries e
          WHERE e.id IN (${candidateIdsSql})
            AND (
              EXISTS (SELECT 1 FROM ledger_movements lm WHERE lm.financial_entry_id = e.id)
              OR EXISTS (SELECT 1 FROM reserve_movements rm WHERE rm.linked_entry_id = e.id)
              OR EXISTS (SELECT 1 FROM bank_reconciliations br WHERE br.created_entry_id = e.id)
              OR EXISTS (SELECT 1 FROM financial_entries idx WHERE idx.index_base_entry_id = e.id)
            )
        `);
        const referencedIds = new Set(
          (refRows as unknown as Array<{ id: string }>).map((r) => r.id),
        );
        const deletable = orphanCandidates.filter((e) =>
          !referencedIds.has(e.id)
        );
        for (const e of orphanCandidates) {
          if (referencedIds.has(e.id)) {
            keptEntries.push(e);
          }
        }
        if (deletable.length > 0) {
          const delIds = deletable.map((e) => e.id);
          const delIdsSql = sql.join(
            delIds.map((id) => sql`${id}::uuid`),
            sql`, `,
          );
          await tx.db.execute(sql`
            UPDATE indexed_expense_divergences
            SET trigger_entry_id = NULL, updated_at = now()
            WHERE organization_id = ${tx.organizationId}
              AND trigger_entry_id IN (${delIdsSql})
          `);
          await tx.db.execute(sql`
            UPDATE indexed_expense_divergences
            SET complementary_entry_id = NULL, status = 'OPEN', updated_at = now()
            WHERE organization_id = ${tx.organizationId}
              AND complementary_entry_id IN (${delIdsSql})
          `);
          await tx.db
            .delete(financialEntries)
            .where(
              and(
                eq(financialEntries.organizationId, tx.organizationId),
                inArray(financialEntries.id, delIds),
              ),
            );
          for (const d of deletable) {
            if (d.entryKind === "INCOME") {
              prunedIncomeScopes.push(extractAffectedScopeFromEntry(d));
            }
          }
        }
      }

      toUpdateEntries = keptEntries;
    }

    const updatedEntries: (typeof financialEntries.$inferSelect)[] = [];
    if (toUpdateEntries.length > 0 && rule.categoryId) {
      if (
        rule.subcategoryId &&
        (rule.entryKind === "INCOME" || rule.entryKind === "EXPENSE")
      ) {
        const slotsToValidate = toUpdateEntries
          .filter((e) => {
            const slot = slotByEntryId.get(e.id);
            const nextYm = (slot?.competenceDate ?? e.competenceDate).slice(
              0,
              7,
            );
            return e.subcategoryId !== rule.subcategoryId ||
              e.entryKind !== rule.entryKind ||
              nextYm !== e.competenceDate.slice(0, 7);
          })
          .map((e) => {
            const slot = slotByEntryId.get(e.id);
            return {
              contextId: rule.contextId,
              entryKind: rule.entryKind as "INCOME" | "EXPENSE",
              subcategoryId: rule.subcategoryId,
              competenceMonth: (slot?.competenceDate ?? e.competenceDate).slice(
                0,
                7,
              ),
              excludeEntryId: e.id,
            };
          });
        if (slotsToValidate.length > 0) {
          await assertSubcategoryMonthlySlotsAvailableBatchInTx(
            tx,
            slotsToValidate,
          );
        }
      }
      const isDescriptionAutoDerived = await this
        .isRuleDescriptionAutoDerivedInTx(tx, rule);
      const isIndexedExpense = rule.entryKind === "EXPENSE" &&
        rule.amountMode === "PERCENTAGE_OF_REVENUE" &&
        Boolean(rule.indexPercentageBps) &&
        Boolean(rule.indexTargetType) &&
        Boolean(this.revenueIndexationPort);

      if (isIndexedExpense) {
        const spec: ExpenseIndexationInput = {
          percentageBps: rule.indexPercentageBps!,
          targetType: rule
            .indexTargetType as ExpenseIndexationInput["targetType"],
          baseRecurrenceRuleId: rule.indexBaseRecurrenceRuleId,
          baseCategoryId: rule.indexBaseCategoryId,
          baseSubcategoryId: rule.indexBaseSubcategoryId,
        };
        const calcByMonth = new Map<string, ComputedEntryIndexationResult>();
        const now = new Date();
        for (const entry of toUpdateEntries) {
          const slot = slotByEntryId.get(entry.id);
          const nextCompetenceDate = slot?.competenceDate ??
            entry.competenceDate;
          const nextDueDate = slot?.dueDate ?? entry.dueDate;
          const nextStatus = slot && entry.settledAmountMinor === 0n
            ? slot.initialStatus
            : entry.status;
          const ym = nextCompetenceDate.slice(0, 7);
          let calc = calcByMonth.get(ym);
          if (!calc) {
            calc = await this.revenueIndexationPort!
              .validateAndComputeForEntryInTx(tx, {
                contextId: rule.contextId,
                entryKind: "EXPENSE",
                currencyCode: rule.currencyCode.trim(),
                competenceDate: nextCompetenceDate,
                indexation: spec,
                selfEntryId: entry.id,
              });
            calcByMonth.set(ym, calc);
          }
          const [upd] = await tx.db
            .update(financialEntries)
            .set({
              description: rule.description,
              isDescriptionAutoDerived,
              entryKind: rule.entryKind as "INCOME" | "EXPENSE",
              currencyCode: rule.currencyCode.trim(),
              plannedAmountMinor: calc.computedAmountMinor,
              amountMode: "PERCENTAGE_OF_REVENUE",
              indexPercentageBps: rule.indexPercentageBps,
              indexTargetType: rule.indexTargetType,
              indexBaseEntryId: null,
              indexBaseRecurrenceRuleId: rule.indexBaseRecurrenceRuleId,
              indexBaseCategoryId: rule.indexBaseCategoryId,
              indexBaseSubcategoryId: rule.indexBaseSubcategoryId,
              lastComputedBaseMinor: calc.baseAmountMinor,
              lastComputedAt: now,
              categoryId: rule.categoryId,
              subcategoryId: rule.subcategoryId,
              costCenterId: rule.costCenterId ?? null,
              expectedAccountId: rule.expectedAccountId,
              expectedPaymentMethodId: rule.expectedPaymentMethodId ?? null,
              competenceDate: nextCompetenceDate,
              dueDate: nextDueDate,
              status: nextStatus,
              notes: rule.notes,
              isRecurrenceOverride: false,
              updatedAt: now,
            })
            .where(eq(financialEntries.id, entry.id))
            .returning();
          if (upd) updatedEntries.push(upd);
        }
      } else if (slotByEntryId.size > 0) {
        const now = new Date();
        for (const entry of toUpdateEntries) {
          const slot = slotByEntryId.get(entry.id);
          const nextCompetenceDate = slot?.competenceDate ??
            entry.competenceDate;
          const nextDueDate = slot?.dueDate ?? entry.dueDate;
          const nextStatus = slot && entry.settledAmountMinor === 0n
            ? slot.initialStatus
            : entry.status;
          const [upd] = await tx.db
            .update(financialEntries)
            .set({
              description: rule.description,
              isDescriptionAutoDerived,
              entryKind: rule.entryKind as "INCOME" | "EXPENSE",
              currencyCode: rule.currencyCode.trim(),
              plannedAmountMinor: rule.defaultAmountMinor,
              amountMode: "FIXED",
              indexPercentageBps: null,
              indexTargetType: null,
              indexBaseEntryId: null,
              indexBaseRecurrenceRuleId: null,
              indexBaseCategoryId: null,
              indexBaseSubcategoryId: null,
              lastComputedBaseMinor: null,
              lastComputedAt: null,
              categoryId: rule.categoryId,
              subcategoryId: rule.subcategoryId,
              costCenterId: rule.costCenterId ?? null,
              expectedAccountId: rule.expectedAccountId,
              expectedPaymentMethodId: rule.expectedPaymentMethodId ?? null,
              competenceDate: nextCompetenceDate,
              dueDate: nextDueDate,
              status: nextStatus,
              notes: rule.notes,
              isRecurrenceOverride: false,
              updatedAt: now,
            })
            .where(eq(financialEntries.id, entry.id))
            .returning();
          if (upd) updatedEntries.push(upd);
        }
      } else {
        const toUpdateIds = toUpdateEntries.map((e) => e.id);
        const updRows = await tx.db
          .update(financialEntries)
          .set({
            description: rule.description,
            isDescriptionAutoDerived,
            entryKind: rule.entryKind as "INCOME" | "EXPENSE",
            currencyCode: rule.currencyCode.trim(),
            plannedAmountMinor: rule.defaultAmountMinor,
            amountMode: "FIXED",
            indexPercentageBps: null,
            indexTargetType: null,
            indexBaseEntryId: null,
            indexBaseRecurrenceRuleId: null,
            indexBaseCategoryId: null,
            indexBaseSubcategoryId: null,
            lastComputedBaseMinor: null,
            lastComputedAt: null,
            categoryId: rule.categoryId,
            subcategoryId: rule.subcategoryId,
            costCenterId: rule.costCenterId ?? null,
            expectedAccountId: rule.expectedAccountId,
            expectedPaymentMethodId: rule.expectedPaymentMethodId ?? null,
            notes: rule.notes,
            isRecurrenceOverride: false,
            updatedAt: new Date(),
          })
          .where(inArray(financialEntries.id, toUpdateIds))
          .returning();
        updatedEntries.push(...updRows);
      }
    }

    return {
      updatedCount: toUpdateEntries.length,
      skippedManualOverridesCount,
      updatedEntries,
      prunedIncomeScopes,
    };
  }

  private async evaluatePendingDeviationInTx(
    tx: TenantTransaction,
    rule: typeof recurrenceRules.$inferSelect,
  ): Promise<PendingDeviationDto | null> {
    if (
      rule.status !== "ACTIVE" ||
      rule.entryKind === "PLANNED_RESERVE" ||
      rule.amountMode === "PERCENTAGE_OF_REVENUE"
    ) {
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
      reserveId?: string | null;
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

    if (params.reserveId !== undefined && params.reserveId !== null) {
      if (params.entryKind !== "PLANNED_RESERVE") {
        throw new DomainInvariantError(
          "Reserva vinculada só pode ser informada para recorrências do tipo Reserva planejada.",
        );
      }
      const reserveRows = await tx.db
        .select({ id: financialReserves.id })
        .from(financialReserves)
        .where(
          and(
            eq(financialReserves.id, params.reserveId),
            eq(financialReserves.organizationId, tx.organizationId),
            eq(financialReserves.contextId, params.contextId),
          ),
        )
        .limit(1);
      if (!reserveRows[0]) {
        await this.audit.recordSecurityEvent({
          organizationId: tx.organizationId,
          actorUserId: tx.userId,
          action: "ANOMALOUS_RESOURCE_ACCESS",
          entityType: "financial_reserve",
          entityId: params.reserveId,
        });
        throw new ResourceNotFoundError(
          "Reserva financeira não encontrada neste contexto financeiro.",
        );
      }
    }
  }

  private async validateRecurrenceSubcategoryPolicyInTx(
    tx: TenantTransaction,
    params: {
      contextId: string;
      entryKind: "INCOME" | "EXPENSE" | "PLANNED_RESERVE";
      subcategoryId: string | null | undefined;
      frequency: string;
      customIntervalUnit: string | null | undefined;
      customIntervalValue: number | null | undefined;
      startDate: string;
      endDate: string | null | undefined;
      status: string;
      excludeRuleId?: string;
    },
  ): Promise<void> {
    if (!params.subcategoryId) return;

    const allowMultiple = await loadSubcategoryMultipleAllowedInTx(
      tx,
      params.subcategoryId,
    );
    if (allowMultiple) return;

    if (
      isSubMonthlyRecurrenceFrequency(
        params.frequency,
        params.customIntervalUnit,
        params.customIntervalValue,
      )
    ) {
      throw new DomainInvariantError(
        "Recorrências com frequência diária, semanal ou quinzenal geram múltiplos lançamentos no mesmo mês. Para respeitar o limite de 1 lançamento por subcategoria/mês, utilize a categoria raiz Geral ou escolha frequência Mensal ou superior.",
        "SUBCATEGORY_RECURRENCE_CONFLICT",
      );
    }

    if (params.status !== "ACTIVE") return;

    const effectiveEnd = params.endDate ?? "9999-12-31";
    const conditions = [
      eq(recurrenceRules.organizationId, tx.organizationId),
      eq(recurrenceRules.contextId, params.contextId),
      eq(recurrenceRules.entryKind, params.entryKind),
      eq(recurrenceRules.subcategoryId, params.subcategoryId),
      eq(recurrenceRules.status, "ACTIVE"),
      lte(recurrenceRules.startDate, effectiveEnd),
      or(
        isNull(recurrenceRules.endDate),
        gte(recurrenceRules.endDate, params.startDate),
      ),
    ];
    if (params.excludeRuleId) {
      conditions.push(ne(recurrenceRules.id, params.excludeRuleId));
    }

    const [conflict] = await tx.db
      .select({
        id: recurrenceRules.id,
        description: recurrenceRules.description,
      })
      .from(recurrenceRules)
      .where(and(...conditions))
      .limit(1);

    if (conflict) {
      throw new DomainInvariantError(
        `Já existe uma regra recorrente ativa ("${conflict.description}") para esta subcategoria com vigência sobreposta. Utilize a categoria raiz Geral ou edite a regra existente.`,
        "SUBCATEGORY_RECURRENCE_CONFLICT",
      );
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

  private async deriveRecurrenceDescriptionInTx(
    tx: TenantTransaction,
    params: {
      contextId: string;
      entryKind: "INCOME" | "EXPENSE" | "PLANNED_RESERVE";
      categoryId: string | null;
      subcategoryId: string | null;
      reserveId?: string | null;
    },
  ): Promise<string> {
    if (params.categoryId) {
      const names = await loadCategoryNamesByIdsInTx(tx, [
        params.categoryId,
        params.subcategoryId,
      ]);
      const catName = names.get(params.categoryId);
      const subName = params.subcategoryId
        ? names.get(params.subcategoryId)
        : null;
      if (catName) {
        return deriveEntryDescription(catName, subName);
      }
    }
    if (params.entryKind === "PLANNED_RESERVE") {
      if (params.reserveId) {
        const [reserve] = await tx.db
          .select({ name: financialReserves.name })
          .from(financialReserves)
          .where(
            and(
              eq(financialReserves.id, params.reserveId),
              eq(financialReserves.organizationId, tx.organizationId),
              eq(financialReserves.contextId, params.contextId),
            ),
          )
          .limit(1);
        if (reserve) {
          return `Reserva planejada: ${reserve.name.trim()}`;
        }
      }
      return "Reserva planejada";
    }
    return params.entryKind === "INCOME" ? "Receita" : "Despesa";
  }

  private async resolveNextRecurrenceDescriptionInTx(
    tx: TenantTransaction,
    params: {
      rule: typeof recurrenceRules.$inferSelect;
      requestedDescription: string | null | undefined;
      nextEntryKind: "INCOME" | "EXPENSE" | "PLANNED_RESERVE";
      nextCategoryId: string | null;
      nextSubcategoryId: string | null;
      reserveId?: string | null;
    },
  ): Promise<string> {
    const {
      rule,
      requestedDescription,
      nextEntryKind,
      nextCategoryId,
      nextSubcategoryId,
      reserveId,
    } = params;

    if (requestedDescription !== undefined) {
      const trimmed = requestedDescription?.trim() ?? "";
      if (trimmed.length > 0) {
        return trimmed;
      }
      return await this.deriveRecurrenceDescriptionInTx(tx, {
        contextId: rule.contextId,
        entryKind: nextEntryKind,
        categoryId: nextCategoryId,
        subcategoryId: nextSubcategoryId,
        reserveId: reserveId ?? null,
      });
    }

    const previousDerived = await this.deriveRecurrenceDescriptionInTx(tx, {
      contextId: rule.contextId,
      entryKind: rule.entryKind as "INCOME" | "EXPENSE" | "PLANNED_RESERVE",
      categoryId: rule.categoryId,
      subcategoryId: rule.subcategoryId,
    });
    const currentTrimmed = rule.description.trim();
    const wasAutoDerived = currentTrimmed === previousDerived ||
      (rule.entryKind === "PLANNED_RESERVE" &&
        !rule.categoryId &&
        currentTrimmed.startsWith("Reserva planejada"));
    const classificationChanged = nextCategoryId !== rule.categoryId ||
      nextSubcategoryId !== rule.subcategoryId ||
      nextEntryKind !== rule.entryKind ||
      reserveId !== undefined;

    if (wasAutoDerived && classificationChanged) {
      return await this.deriveRecurrenceDescriptionInTx(tx, {
        contextId: rule.contextId,
        entryKind: nextEntryKind,
        categoryId: nextCategoryId,
        subcategoryId: nextSubcategoryId,
        reserveId: reserveId ?? null,
      });
    }

    return rule.description;
  }

  private async isRuleDescriptionAutoDerivedInTx(
    tx: TenantTransaction,
    rule: typeof recurrenceRules.$inferSelect,
  ): Promise<boolean> {
    if (!rule.categoryId) return false;
    const derived = await this.deriveRecurrenceDescriptionInTx(tx, {
      contextId: rule.contextId,
      entryKind: rule.entryKind as "INCOME" | "EXPENSE" | "PLANNED_RESERVE",
      categoryId: rule.categoryId,
      subcategoryId: rule.subcategoryId,
    });
    return rule.description.trim() === derived;
  }
}

import type {
  EntryClassificationPrefillQuery,
  EntryClassificationPrefillResponse,
  ExpenseIndexationDto,
  FinancialEntryDto,
  PrefillEntrySnapshotDto,
  PrefillMonthActivitySummaryDto,
} from "@finance/contracts";
import {
  CivilDate,
  daysInMonth,
  generateRecurrenceSlots,
  type RecurrenceCalendarSpec,
} from "@finance/money";
import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lte,
  notInArray,
  or,
} from "drizzle-orm";
import type { TenantTransaction } from "../../../shared/application/unit-of-work.ts";
import {
  DomainInvariantError,
  ResourceNotFoundError,
} from "../../../shared/domain/errors.ts";
import { categories } from "../../organization/infrastructure/schema.ts";
import type { RevenueIndexationCascadePort } from "../../planning/application/revenue-indexation-port.ts";
import { recurrenceRules } from "../../planning/infrastructure/schema.ts";
import {
  accountPaymentMethods,
  financialAccounts,
  financialEntries,
} from "../infrastructure/schema.ts";
import {
  formatPtBrMonthLabel,
  monthBoundsFromYearMonth,
} from "./subcategory-uniqueness.ts";

function emptyPrefillResponse(
  competenceMonth: string,
  allowMultipleMonthlyEntries = false,
  monthActivitySummary: PrefillMonthActivitySummaryDto | null = null,
): EntryClassificationPrefillResponse {
  return {
    state: "NONE",
    competenceMonth,
    allowMultipleMonthlyEntries,
    monthActivitySummary,
    openPendingEntry: null,
    openPendingCandidates: [],
    existingActiveEntry: null,
    suggestion: null,
  };
}

async function loadActiveAccountMapInTx(
  tx: TenantTransaction,
  accountIds: readonly (string | null | undefined)[],
  onlyActive = false,
): Promise<Map<string, { id: string; name: string; status: string }>> {
  const unique = [
    ...new Set(accountIds.filter((id): id is string => Boolean(id))),
  ];
  const map = new Map<string, { id: string; name: string; status: string }>();
  if (unique.length === 0) return map;

  const conds = [
    eq(financialAccounts.organizationId, tx.organizationId),
    inArray(financialAccounts.id, unique),
  ];
  if (onlyActive) {
    conds.push(eq(financialAccounts.status, "ACTIVE"));
  }
  const rows = await tx.db
    .select({
      id: financialAccounts.id,
      name: financialAccounts.name,
      status: financialAccounts.status,
    })
    .from(financialAccounts)
    .where(and(...conds));
  for (const r of rows) map.set(r.id, r);
  return map;
}

async function loadActivePaymentMethodInTx(
  tx: TenantTransaction,
  paymentMethodId: string | null | undefined,
  accountId: string | null | undefined,
): Promise<{ id: string; name: string } | null> {
  if (!paymentMethodId || !accountId) return null;
  const [row] = await tx.db
    .select({
      id: accountPaymentMethods.id,
      name: accountPaymentMethods.name,
    })
    .from(accountPaymentMethods)
    .where(
      and(
        eq(accountPaymentMethods.organizationId, tx.organizationId),
        eq(accountPaymentMethods.id, paymentMethodId),
        eq(accountPaymentMethods.accountId, accountId),
        eq(accountPaymentMethods.isActive, true),
      ),
    )
    .limit(1);
  return row ?? null;
}

function toPrefillSnapshots(
  dtos: readonly FinancialEntryDto[],
  accountMap: ReadonlyMap<string, { id: string; name: string; status: string }>,
): PrefillEntrySnapshotDto[] {
  return dtos.map((dto) => ({
    ...dto,
    expectedAccountName: dto.expectedAccountId
      ? (accountMap.get(dto.expectedAccountId)?.name ?? null)
      : null,
    lastSettledAccountName: dto.lastSettledAccountId
      ? (accountMap.get(dto.lastSettledAccountId)?.name ?? null)
      : null,
  }));
}

function buildRuleSpec(
  rule: typeof recurrenceRules.$inferSelect,
): RecurrenceCalendarSpec {
  return {
    frequency: rule.frequency as RecurrenceCalendarSpec["frequency"],
    customIntervalUnit: rule.customIntervalUnit as RecurrenceCalendarSpec[
      "customIntervalUnit"
    ],
    customIntervalValue: rule.customIntervalValue,
    nominalDay: rule.nominalDay,
    semiMonthlySecondDay: rule.semiMonthlySecondDay,
    weekday: rule.weekday,
    shortMonthPolicy: rule
      .shortMonthPolicy as RecurrenceCalendarSpec["shortMonthPolicy"],
    weekendPolicy: rule
      .weekendPolicy as RecurrenceCalendarSpec["weekendPolicy"],
    startDate: CivilDate.parse(rule.startDate),
    endDate: rule.endDate ? CivilDate.parse(rule.endDate) : null,
  };
}

export async function loadClassificationPrefillInTx(
  tx: TenantTransaction,
  params: {
    contextId: string;
    query: EntryClassificationPrefillQuery;
    enrichEntries: (
      rows: readonly (typeof financialEntries.$inferSelect)[],
    ) => Promise<FinancialEntryDto[]>;
    auditAnomalousAccess: (
      entityType: string,
      entityId: string,
    ) => Promise<void>;
    revenueIndexationPort?: RevenueIndexationCascadePort;
  },
): Promise<EntryClassificationPrefillResponse> {
  const { contextId, query, enrichEntries, auditAnomalousAccess } = params;
  const subId = query.subcategoryId ?? null;

  // 1. Validate category & optional subcategory belong to (org, context)
  const catIds = subId ? [query.categoryId, subId] : [query.categoryId];
  const catRows = await tx.db
    .select({
      id: categories.id,
      nature: categories.nature,
      parentId: categories.parentId,
      allowMultipleMonthlyEntries: categories.allowMultipleMonthlyEntries,
    })
    .from(categories)
    .where(
      and(
        eq(categories.organizationId, tx.organizationId),
        eq(categories.contextId, contextId),
        inArray(categories.id, catIds),
      ),
    );
  const catMap = new Map(catRows.map((c) => [c.id, c]));
  const cat = catMap.get(query.categoryId);
  if (!cat) {
    await auditAnomalousAccess("category", query.categoryId);
    throw new ResourceNotFoundError(
      "Categoria não encontrada neste perfil financeiro.",
    );
  }
  let allowMultiple = true;
  if (subId) {
    const sub = catMap.get(subId);
    if (!sub) {
      await auditAnomalousAccess("category", subId);
      throw new ResourceNotFoundError(
        "Subcategoria não encontrada neste perfil financeiro.",
      );
    }
    if (sub.parentId !== query.categoryId) {
      throw new DomainInvariantError(
        "Subcategoria informada não pertence à categoria selecionada.",
      );
    }
    allowMultiple = sub.allowMultipleMonthlyEntries;
  }
  if (cat.nature !== query.entryKind) {
    return emptyPrefillResponse(query.competenceMonth, allowMultiple);
  }

  // 2. Lookup active entries in competenceMonth for classification
  const { monthStart, monthEnd } = monthBoundsFromYearMonth(
    query.competenceMonth,
  );
  const entryConds = [
    eq(financialEntries.organizationId, tx.organizationId),
    eq(financialEntries.contextId, contextId),
    eq(financialEntries.entryKind, query.entryKind),
    notInArray(financialEntries.status, ["CANCELLED", "IGNORED"]),
    gte(financialEntries.competenceDate, monthStart),
    lte(financialEntries.competenceDate, monthEnd),
    subId ? eq(financialEntries.subcategoryId, subId) : and(
      eq(financialEntries.categoryId, query.categoryId),
      isNull(financialEntries.subcategoryId),
    ),
  ];

  const monthRows = await tx.db
    .select()
    .from(financialEntries)
    .where(and(...entryConds))
    .orderBy(asc(financialEntries.dueDate), asc(financialEntries.createdAt));

  let monthActivitySummary: PrefillMonthActivitySummaryDto | null = null;

  if (monthRows.length > 0) {
    const enriched = await enrichEntries(monthRows);
    const accIds: Array<string | null | undefined> = [];
    for (const dto of enriched) {
      accIds.push(dto.expectedAccountId, dto.lastSettledAccountId);
    }
    const accMap = await loadActiveAccountMapInTx(tx, accIds, false);
    const snapshots = toPrefillSnapshots(enriched, accMap);

    const settledEntries = snapshots.filter((s) => s.status === "SETTLED");
    const openCandidates = snapshots.filter(
      (s) =>
        s.status !== "SETTLED" &&
        s.status !== "CANCELLED" &&
        s.status !== "IGNORED",
    );
    let totalSettledMinor = 0n;
    for (const s of snapshots) {
      totalSettledMinor += BigInt(s.settledAmountMinor);
    }
    monthActivitySummary = {
      count: snapshots.length,
      settledCount: settledEntries.length,
      openCount: openCandidates.length,
      totalSettledMinor: Number(totalSettledMinor),
      currencyCode: snapshots[0].currencyCode,
    };

    if (subId && !allowMultiple) {
      const settled = settledEntries[0];
      if (settled) {
        return {
          state: "SUBCATEGORY_OCCUPIED",
          competenceMonth: query.competenceMonth,
          allowMultipleMonthlyEntries: false,
          monthActivitySummary,
          openPendingEntry: null,
          openPendingCandidates: [],
          existingActiveEntry: settled,
          suggestion: null,
        };
      }
    }

    if (openCandidates.length > 0) {
      return {
        state: "OPEN_FORECAST",
        competenceMonth: query.competenceMonth,
        allowMultipleMonthlyEntries: allowMultiple,
        monthActivitySummary,
        openPendingEntry: openCandidates[0],
        openPendingCandidates: openCandidates,
        existingActiveEntry: null,
        suggestion: null,
      };
    }

    // PD-03 = A: Non-unique subcategory with settled entry(ies) and no open forecast in the month:
    // never block and never pre-fill monetary amount (suggestedAmountMinor = 0) so user enters the new amount cleanly.
    if (subId && allowMultiple && settledEntries.length > 0) {
      const lastSettled = settledEntries[settledEntries.length - 1];
      const preferredAccId = lastSettled.lastSettledAccountId ??
        lastSettled.expectedAccountId ?? null;
      const preferredPmId = lastSettled.lastSettledPaymentMethodId ??
        lastSettled.expectedPaymentMethodId ?? null;
      const activeAccMap = await loadActiveAccountMapInTx(
        tx,
        [preferredAccId],
        true,
      );
      const activeAcc = preferredAccId
        ? activeAccMap.get(preferredAccId) ?? null
        : null;
      const activePm = await loadActivePaymentMethodInTx(
        tx,
        preferredPmId,
        activeAcc?.id ?? null,
      );

      return {
        state: "HISTORY_SUGGESTION",
        competenceMonth: query.competenceMonth,
        allowMultipleMonthlyEntries: true,
        monthActivitySummary,
        openPendingEntry: null,
        openPendingCandidates: [],
        existingActiveEntry: null,
        suggestion: {
          source: "LAST_ENTRY",
          sourceLabel: `Último lançamento registrado em ${
            formatPtBrMonthLabel(query.competenceMonth)
          }`,
          referenceYearMonth: query.competenceMonth,
          suggestedAmountMinor: 0,
          currencyCode: lastSettled.currencyCode,
          dueDate: null,
          expectedAccountId: activeAcc?.id ?? null,
          expectedAccountName: activeAcc?.name ?? null,
          expectedPaymentMethodId: activePm?.id ?? null,
          expectedPaymentMethodName: activePm?.name ?? null,
          costCenterId: lastSettled.costCenterId ?? null,
          notes: null,
          amountMode: "FIXED",
          indexation: null,
          recurrenceRuleId: null,
        },
      };
    }
  }

  // 3. Fallback PD-01: Active recurrence rule or last historical entry
  const [ruleRows, historyRows] = await Promise.all([
    tx.db
      .select()
      .from(recurrenceRules)
      .where(
        and(
          eq(recurrenceRules.organizationId, tx.organizationId),
          eq(recurrenceRules.contextId, contextId),
          eq(recurrenceRules.entryKind, query.entryKind),
          eq(recurrenceRules.status, "ACTIVE"),
          eq(recurrenceRules.categoryId, query.categoryId),
          subId
            ? eq(recurrenceRules.subcategoryId, subId)
            : isNull(recurrenceRules.subcategoryId),
          lte(recurrenceRules.startDate, monthEnd),
          or(
            isNull(recurrenceRules.endDate),
            gte(recurrenceRules.endDate, monthStart),
          ),
        ),
      )
      .orderBy(desc(recurrenceRules.updatedAt))
      .limit(10),
    tx.db
      .select()
      .from(financialEntries)
      .where(
        and(
          eq(financialEntries.organizationId, tx.organizationId),
          eq(financialEntries.contextId, contextId),
          eq(financialEntries.entryKind, query.entryKind),
          eq(financialEntries.categoryId, query.categoryId),
          subId
            ? eq(financialEntries.subcategoryId, subId)
            : isNull(financialEntries.subcategoryId),
          notInArray(financialEntries.status, ["CANCELLED", "IGNORED"]),
        ),
      )
      .orderBy(
        desc(financialEntries.competenceDate),
        desc(financialEntries.createdAt),
      )
      .limit(1),
  ]);

  let matchedRule: (typeof ruleRows)[number] | undefined;
  let matchedDueDate: string | undefined;
  let matchedCompetenceDate: string | undefined;
  for (const candidateRule of ruleRows) {
    const slots = generateRecurrenceSlots(
      buildRuleSpec(candidateRule),
      CivilDate.parse(monthStart),
      CivilDate.parse(monthEnd),
    );
    if (slots.length > 0) {
      matchedRule = candidateRule;
      matchedDueDate = slots[0].dueDate.toString();
      matchedCompetenceDate = slots[0].competenceDate.toString();
      break;
    }
  }

  const activeRule = matchedRule;
  if (activeRule && matchedDueDate) {
    const suggestedDueDate = matchedDueDate;

    let suggestedAmountMinor = Number(activeRule.defaultAmountMinor);
    let suggestionIndexation: ExpenseIndexationDto | null = null;
    const suggestionAmountMode =
      (activeRule.amountMode === "PERCENTAGE_OF_REVENUE"
        ? "PERCENTAGE_OF_REVENUE"
        : "FIXED") as "FIXED" | "PERCENTAGE_OF_REVENUE";

    if (
      suggestionAmountMode === "PERCENTAGE_OF_REVENUE" &&
      activeRule.indexPercentageBps &&
      activeRule.indexTargetType &&
      params.revenueIndexationPort
    ) {
      const calc = await params.revenueIndexationPort
        .validateAndComputeForEntryInTx(tx, {
          contextId,
          entryKind: "EXPENSE",
          currencyCode: activeRule.currencyCode.trim(),
          competenceDate: matchedCompetenceDate ?? monthStart,
          indexation: {
            percentageBps: activeRule.indexPercentageBps,
            targetType: activeRule.indexTargetType as
              | "RECURRENCE_RULE"
              | "CATEGORY",
            baseRecurrenceRuleId: activeRule.indexBaseRecurrenceRuleId,
            baseCategoryId: activeRule.indexBaseCategoryId,
            baseSubcategoryId: activeRule.indexBaseSubcategoryId,
          },
        });
      suggestedAmountMinor = Number(calc.computedAmountMinor);
      const labelMap = await params.revenueIndexationPort
        .resolveRecurrenceTargetLabelsMapInTx(tx, [activeRule]);
      const recIdx = params.revenueIndexationPort.buildRecurrenceIndexationDto(
        activeRule,
        labelMap,
      );
      if (recIdx) {
        suggestionIndexation = {
          percentageBps: recIdx.percentageBps,
          targetType: recIdx.targetType,
          baseEntryId: null,
          baseRecurrenceRuleId: recIdx.baseRecurrenceRuleId,
          baseCategoryId: recIdx.baseCategoryId,
          baseSubcategoryId: recIdx.baseSubcategoryId,
          targetLabel: recIdx.targetLabel,
          formulaLabelPT: recIdx.formulaLabelPT,
          lastComputedBaseMinor: Number(calc.baseAmountMinor),
          lastComputedAt: null,
          awaitingBaseRevenue: calc.baseAmountMinor === 0n,
          openDivergenceId: null,
        };
      }
    }

    const activeAccMap = await loadActiveAccountMapInTx(
      tx,
      [activeRule.expectedAccountId],
      true,
    );
    const activeAcc = activeRule.expectedAccountId
      ? activeAccMap.get(activeRule.expectedAccountId) ?? null
      : null;
    const activePm = await loadActivePaymentMethodInTx(
      tx,
      activeRule.expectedPaymentMethodId,
      activeAcc?.id ?? null,
    );

    return {
      state: "RECURRENCE_SUGGESTION",
      competenceMonth: query.competenceMonth,
      allowMultipleMonthlyEntries: allowMultiple,
      monthActivitySummary,
      openPendingEntry: null,
      openPendingCandidates: [],
      existingActiveEntry: null,
      suggestion: {
        source: "RECURRENCE_RULE",
        sourceLabel: "Sugerido pela recorrência ativa",
        referenceYearMonth: null,
        suggestedAmountMinor,
        currencyCode: activeRule.currencyCode.trim(),
        dueDate: suggestedDueDate,
        expectedAccountId: activeAcc?.id ?? null,
        expectedAccountName: activeAcc?.name ?? null,
        expectedPaymentMethodId: activePm?.id ?? null,
        expectedPaymentMethodName: activePm?.name ?? null,
        costCenterId: activeRule.costCenterId ?? null,
        notes: activeRule.notes ?? null,
        amountMode: suggestionAmountMode,
        indexation: suggestionIndexation,
        recurrenceRuleId: activeRule.id,
      },
    };
  }

  const lastEntry = historyRows[0];
  if (lastEntry) {
    const [lastEnriched] = await enrichEntries([lastEntry]);
    const preferredAccId = lastEnriched.lastSettledAccountId ??
      lastEnriched.expectedAccountId ?? null;
    const preferredPmId = lastEnriched.lastSettledPaymentMethodId ??
      lastEnriched.expectedPaymentMethodId ?? null;

    const activeAccMap = await loadActiveAccountMapInTx(
      tx,
      [preferredAccId],
      true,
    );
    const activeAcc = preferredAccId
      ? activeAccMap.get(preferredAccId) ?? null
      : null;
    const activePm = await loadActivePaymentMethodInTx(
      tx,
      preferredPmId,
      activeAcc?.id ?? null,
    );

    const refYm = lastEntry.competenceDate.slice(0, 7);
    const targetYear = Number(query.competenceMonth.slice(0, 4));
    const targetMonth = Number(query.competenceMonth.slice(5, 7));
    const histDay = CivilDate.parse(lastEntry.dueDate).day;
    const clampedDay = Math.min(histDay, daysInMonth(targetYear, targetMonth));
    const suggestedDueDate = CivilDate.fromParts(
      targetYear,
      targetMonth,
      clampedDay,
    ).toString();

    const suggestedAmountMinor = lastEntry.settledAmountMinor > 0n
      ? Number(lastEntry.settledAmountMinor)
      : Number(lastEntry.plannedAmountMinor);

    return {
      state: "HISTORY_SUGGESTION",
      competenceMonth: query.competenceMonth,
      allowMultipleMonthlyEntries: allowMultiple,
      monthActivitySummary,
      openPendingEntry: null,
      openPendingCandidates: [],
      existingActiveEntry: null,
      suggestion: {
        source: "LAST_ENTRY",
        sourceLabel: `Sugerido com base no último lançamento de ${
          formatPtBrMonthLabel(refYm)
        }`,
        referenceYearMonth: refYm,
        suggestedAmountMinor,
        currencyCode: lastEntry.currencyCode.trim(),
        dueDate: suggestedDueDate,
        expectedAccountId: activeAcc?.id ?? null,
        expectedAccountName: activeAcc?.name ?? null,
        expectedPaymentMethodId: activePm?.id ?? null,
        expectedPaymentMethodName: activePm?.name ?? null,
        costCenterId: lastEntry.costCenterId ?? null,
        notes: lastEntry.notes ?? null,
        amountMode: "FIXED",
        indexation: null,
        recurrenceRuleId: null,
      },
    };
  }

  return emptyPrefillResponse(
    query.competenceMonth,
    allowMultiple,
    monthActivitySummary,
  );
}

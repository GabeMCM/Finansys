import type { ContextType, DreClassification } from "@finance/contracts";
import type { RecurrenceCalendarSpec } from "@finance/money";
import {
  and,
  asc,
  eq,
  gte,
  inArray,
  isNotNull,
  lte,
  notInArray,
} from "drizzle-orm";
import type { TenantTransaction } from "../../../shared/application/unit-of-work.ts";
import type { IgnoredOccurrenceRef } from "../../planning/domain/recurrence-calculator.ts";
import {
  creditCardInvoiceItems,
  creditCardInvoices,
  creditCardPayments,
  creditCards,
} from "../../credit/infrastructure/schema.ts";
import {
  financialAccounts,
  financialEntries,
  ledgerMovements,
  transfers,
} from "../../ledger/infrastructure/schema.ts";
import { resolveSmartDreClassification } from "../../organization/application/seed-default-categories.ts";
import {
  categories,
  costCenters,
  financialContexts,
} from "../../organization/infrastructure/schema.ts";
import {
  annualBudgetItemMonths,
  annualBudgetItems,
  annualCycles,
  indexedExpenseDivergences,
  recurrenceRules,
} from "../../planning/infrastructure/schema.ts";
import {
  financialReserves,
  reserveMovements,
  reserveSchedules,
} from "../../reserves/infrastructure/schema.ts";
import type {
  ReportingCategoryRef,
  ReportingContextRef,
  ReportingCostCenterRef,
  ReportingRawAccountRow,
  ReportingRawBudgetRow,
  ReportingRawCardInvoiceRow,
  ReportingRawCardItemRow,
  ReportingRawEntryRow,
  ReportingRawIndexedDivergenceRow,
  ReportingRawMovementRow,
  ReportingRawRecurrenceRow,
  ReportingRawReserveScheduleRow,
  ReportingRawTransferRow,
  ReportingRepositoryPort,
} from "../application/reporting-repository-port.ts";

export class ReportingRepository implements ReportingRepositoryPort {
  async listOrgContextsInTx(
    tx: TenantTransaction,
  ): Promise<ReportingContextRef[]> {
    const rows = await tx.db
      .select()
      .from(financialContexts)
      .where(eq(financialContexts.organizationId, tx.organizationId))
      .orderBy(asc(financialContexts.name));

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      contextType: r.contextType as ContextType,
      defaultCurrencyCode: r.defaultCurrencyCode.trim(),
      timezone: r.timezone,
      status: r.status,
    }));
  }

  async listCategoriesInTx(
    tx: TenantTransaction,
    contextIds: readonly string[],
  ): Promise<ReportingCategoryRef[]> {
    if (contextIds.length === 0) return [];
    const rows = await tx.db
      .select()
      .from(categories)
      .where(
        and(
          eq(categories.organizationId, tx.organizationId),
          inArray(categories.contextId, [...contextIds]),
        ),
      );

    const rowById = new Map(rows.map((r) => [r.id, r]));
    return rows.map((r) => {
      const parent = r.parentId ? rowById.get(r.parentId) : undefined;
      return {
        id: r.id,
        contextId: r.contextId,
        parentId: r.parentId ?? null,
        name: r.name,
        nature: r.nature as "INCOME" | "EXPENSE",
        systemCode: r.systemCode ?? null,
        dreClassification: (r.dreClassification as DreClassification | null) ??
          (parent?.dreClassification as DreClassification | null) ??
          resolveSmartDreClassification({
            nature: r.nature as "INCOME" | "EXPENSE",
            name: r.name,
            systemCode: r.systemCode,
          }),
      };
    });
  }

  async listCostCentersInTx(
    tx: TenantTransaction,
    contextIds: readonly string[],
  ): Promise<ReportingCostCenterRef[]> {
    if (contextIds.length === 0) return [];
    const rows = await tx.db
      .select()
      .from(costCenters)
      .where(
        and(
          eq(costCenters.organizationId, tx.organizationId),
          inArray(costCenters.contextId, [...contextIds]),
        ),
      );

    return rows.map((r) => ({
      id: r.id,
      contextId: r.contextId,
      name: r.name,
      code: r.code ?? null,
      monthlyBudgetLimitMinor: r.monthlyBudgetLimitMinor ?? null,
      currencyCode: r.currencyCode.trim(),
      isActive: r.isActive,
    }));
  }

  async listEntriesForCompetenceRangeInTx(
    tx: TenantTransaction,
    contextIds: readonly string[],
    fromDate: string,
    toDate: string,
  ): Promise<ReportingRawEntryRow[]> {
    if (contextIds.length === 0) return [];
    const rows = await tx.db
      .select()
      .from(financialEntries)
      .where(
        and(
          eq(financialEntries.organizationId, tx.organizationId),
          inArray(financialEntries.contextId, [...contextIds]),
          notInArray(financialEntries.status, ["CANCELLED", "IGNORED"]),
          gte(financialEntries.competenceDate, fromDate),
          lte(financialEntries.competenceDate, toDate),
        ),
      );

    return rows.map((r) => ({
      id: r.id,
      contextId: r.contextId,
      entryKind: r.entryKind as "INCOME" | "EXPENSE",
      status: r.status,
      description: r.description,
      currencyCode: r.currencyCode.trim(),
      plannedAmountMinor: r.plannedAmountMinor,
      settledAmountMinor: r.settledAmountMinor,
      competenceDate: r.competenceDate,
      dueDate: r.dueDate,
      dreEligible: r.dreEligible,
      categoryId: r.categoryId,
      subcategoryId: r.subcategoryId ?? null,
      costCenterId: r.costCenterId ?? null,
      recurrenceRuleId: r.recurrenceRuleId ?? null,
      recurrenceOccurrenceKey: r.recurrenceOccurrenceKey ?? null,
    }));
  }

  async listCardItemsForDueRangeInTx(
    tx: TenantTransaction,
    contextIds: readonly string[],
    fromDate: string,
    toDate: string,
  ): Promise<ReportingRawCardItemRow[]> {
    if (contextIds.length === 0) return [];
    const rows = await tx.db
      .select({
        id: creditCardInvoiceItems.id,
        contextId: creditCardInvoiceItems.contextId,
        invoiceId: creditCardInvoices.id,
        invoiceDueDate: creditCardInvoices.dueDate,
        invoiceStatus: creditCardInvoices.status,
        description: creditCardInvoiceItems.description,
        amountMinor: creditCardInvoiceItems.amountMinor,
        currencyCode: creditCardInvoiceItems.currencyCode,
        dreEligible: creditCardInvoiceItems.dreEligible,
        itemStatus: creditCardInvoiceItems.status,
        categoryId: creditCardInvoiceItems.categoryId,
        subcategoryId: creditCardInvoiceItems.subcategoryId,
        costCenterId: creditCardInvoiceItems.costCenterId,
      })
      .from(creditCardInvoiceItems)
      .innerJoin(
        creditCardInvoices,
        eq(creditCardInvoices.id, creditCardInvoiceItems.invoiceId),
      )
      .where(
        and(
          eq(creditCardInvoiceItems.organizationId, tx.organizationId),
          inArray(creditCardInvoiceItems.contextId, [...contextIds]),
          eq(creditCardInvoiceItems.status, "ACTIVE"),
          eq(creditCardInvoiceItems.dreEligible, true),
          gte(creditCardInvoices.dueDate, fromDate),
          lte(creditCardInvoices.dueDate, toDate),
        ),
      );

    return rows.map((r) => ({
      id: r.id,
      contextId: r.contextId,
      invoiceId: r.invoiceId,
      invoiceDueDate: r.invoiceDueDate,
      invoiceStatus: r.invoiceStatus,
      description: r.description,
      amountMinor: r.amountMinor,
      currencyCode: r.currencyCode.trim(),
      dreEligible: r.dreEligible,
      itemStatus: r.itemStatus,
      categoryId: r.categoryId ?? null,
      subcategoryId: r.subcategoryId ?? null,
      costCenterId: r.costCenterId ?? null,
    }));
  }

  async listAnnualBudgetsInTx(
    tx: TenantTransaction,
    contextIds: readonly string[],
    years: readonly number[],
  ): Promise<ReportingRawBudgetRow[]> {
    if (contextIds.length === 0 || years.length === 0) return [];
    const rows = await tx.db
      .select({
        contextId: annualBudgetItems.contextId,
        year: annualCycles.year,
        monthNumber: annualBudgetItemMonths.monthNumber,
        categoryId: annualBudgetItems.categoryId,
        subcategoryId: annualBudgetItems.subcategoryId,
        currencyCode: annualBudgetItems.currencyCode,
        confirmedAmountMinor: annualBudgetItemMonths.confirmedAmountMinor,
      })
      .from(annualBudgetItemMonths)
      .innerJoin(
        annualBudgetItems,
        eq(annualBudgetItems.id, annualBudgetItemMonths.budgetItemId),
      )
      .innerJoin(
        annualCycles,
        eq(annualCycles.id, annualBudgetItems.annualCycleId),
      )
      .where(
        and(
          eq(annualBudgetItems.organizationId, tx.organizationId),
          inArray(annualBudgetItems.contextId, [...contextIds]),
          inArray(annualCycles.year, [...years]),
          isNotNull(annualBudgetItems.categoryId),
        ),
      );

    return rows
      .filter((r) => r.categoryId !== null)
      .map((r) => ({
        contextId: r.contextId,
        year: r.year,
        monthNumber: r.monthNumber,
        categoryId: r.categoryId!,
        subcategoryId: r.subcategoryId ?? null,
        currencyCode: r.currencyCode.trim(),
        confirmedAmountMinor: r.confirmedAmountMinor,
      }));
  }

  async listAccountsInTx(
    tx: TenantTransaction,
    contextIds: readonly string[],
    includeArchived = false,
  ): Promise<ReportingRawAccountRow[]> {
    if (contextIds.length === 0) return [];
    const conditions = [
      eq(financialAccounts.organizationId, tx.organizationId),
      inArray(financialAccounts.contextId, [...contextIds]),
    ];
    if (!includeArchived) {
      conditions.push(eq(financialAccounts.status, "ACTIVE"));
    }
    const rows = await tx.db
      .select()
      .from(financialAccounts)
      .where(and(...conditions));

    return rows.map((r) => ({
      id: r.id,
      contextId: r.contextId,
      name: r.name,
      currencyCode: r.currencyCode.trim(),
      initialBalanceMinor: r.initialBalanceMinor,
      isLiquid: r.isLiquid,
    }));
  }

  async listMovementsUpToInTx(
    tx: TenantTransaction,
    contextIds: readonly string[],
    toDate: string,
    accountIds?: readonly string[],
  ): Promise<ReportingRawMovementRow[]> {
    if (contextIds.length === 0) return [];
    const conditions = [
      eq(ledgerMovements.organizationId, tx.organizationId),
      inArray(ledgerMovements.contextId, [...contextIds]),
      lte(ledgerMovements.movementDate, toDate),
    ];
    if (accountIds && accountIds.length > 0) {
      conditions.push(inArray(ledgerMovements.accountId, [...accountIds]));
    }

    const rows = await tx.db
      .select()
      .from(ledgerMovements)
      .where(and(...conditions))
      .orderBy(asc(ledgerMovements.movementDate));

    return rows.map((r) => ({
      id: r.id,
      contextId: r.contextId,
      accountId: r.accountId,
      movementType: r.movementType,
      direction: r.direction as "IN" | "OUT",
      amountMinor: r.amountMinor,
      currencyCode: r.currencyCode.trim(),
      movementDate: r.movementDate,
      transferId: r.transferId ?? null,
    }));
  }

  async listTransfersByIdsInTx(
    tx: TenantTransaction,
    transferIds: readonly string[],
  ): Promise<ReportingRawTransferRow[]> {
    if (transferIds.length === 0) return [];
    const uniqueIds = Array.from(new Set(transferIds));
    const rows = await tx.db
      .select()
      .from(transfers)
      .where(
        and(
          eq(transfers.organizationId, tx.organizationId),
          inArray(transfers.id, uniqueIds),
        ),
      );

    return rows.map((r) => ({
      id: r.id,
      sourceContextId: r.sourceContextId,
      targetContextId: r.targetContextId,
      sourceAccountId: r.sourceAccountId,
      targetAccountId: r.targetAccountId,
      status: r.status,
    }));
  }

  async listOpenEntriesForCashFlowInTx(
    tx: TenantTransaction,
    contextIds: readonly string[],
    toDate: string,
  ): Promise<ReportingRawEntryRow[]> {
    if (contextIds.length === 0) return [];
    const rows = await tx.db
      .select()
      .from(financialEntries)
      .where(
        and(
          eq(financialEntries.organizationId, tx.organizationId),
          inArray(financialEntries.contextId, [...contextIds]),
          inArray(financialEntries.status, [
            "PENDING",
            "PARTIALLY_SETTLED",
            "PLANNED",
          ]),
          lte(financialEntries.dueDate, toDate),
        ),
      );

    return rows.map((r) => ({
      id: r.id,
      contextId: r.contextId,
      entryKind: r.entryKind as "INCOME" | "EXPENSE",
      status: r.status,
      description: r.description,
      currencyCode: r.currencyCode.trim(),
      plannedAmountMinor: r.plannedAmountMinor,
      settledAmountMinor: r.settledAmountMinor,
      competenceDate: r.competenceDate,
      dueDate: r.dueDate,
      dreEligible: r.dreEligible,
      categoryId: r.categoryId,
      subcategoryId: r.subcategoryId ?? null,
      costCenterId: r.costCenterId ?? null,
      recurrenceRuleId: r.recurrenceRuleId ?? null,
      recurrenceOccurrenceKey: r.recurrenceOccurrenceKey ?? null,
    }));
  }

  async listActiveRecurrencesInTx(
    tx: TenantTransaction,
    contextIds: readonly string[],
  ): Promise<{
    rules: ReportingRawRecurrenceRow[];
    existingKeys: Set<string>;
    ignoredSlotsByRuleId: Map<string, IgnoredOccurrenceRef[]>;
  }> {
    if (contextIds.length === 0) {
      return {
        rules: [],
        existingKeys: new Set(),
        ignoredSlotsByRuleId: new Map(),
      };
    }

    const ruleRows = await tx.db
      .select()
      .from(recurrenceRules)
      .where(
        and(
          eq(recurrenceRules.organizationId, tx.organizationId),
          inArray(recurrenceRules.contextId, [...contextIds]),
          eq(recurrenceRules.status, "ACTIVE"),
          inArray(recurrenceRules.entryKind, ["INCOME", "EXPENSE"]),
        ),
      );

    const existingKeys = new Set<string>();
    const ignoredSlotsByRuleId = new Map<string, IgnoredOccurrenceRef[]>();
    if (ruleRows.length > 0) {
      const ruleIds = ruleRows.map((r) => r.id);
      const entryKeys = await tx.db
        .select({
          ruleId: financialEntries.recurrenceRuleId,
          occKey: financialEntries.recurrenceOccurrenceKey,
          status: financialEntries.status,
          competenceDate: financialEntries.competenceDate,
          dueDate: financialEntries.dueDate,
        })
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            inArray(financialEntries.recurrenceRuleId, ruleIds),
          ),
        );

      for (const ek of entryKeys) {
        if (!ek.ruleId) continue;
        if (ek.occKey) {
          existingKeys.add(`${ek.ruleId}::${ek.occKey}`);
        }
        if (ek.status === "IGNORED") {
          const list = ignoredSlotsByRuleId.get(ek.ruleId) ?? [];
          list.push({
            occurrenceKey: ek.occKey ?? null,
            competenceDate: ek.competenceDate,
            dueDate: ek.dueDate,
          });
          ignoredSlotsByRuleId.set(ek.ruleId, list);
        }
      }
    }

    return {
      rules: ruleRows.map((r) => ({
        id: r.id,
        contextId: r.contextId,
        entryKind: r.entryKind as "INCOME" | "EXPENSE",
        description: r.description,
        defaultAmountMinor: r.defaultAmountMinor,
        currencyCode: r.currencyCode.trim(),
        categoryId: r.categoryId ?? null,
        subcategoryId: r.subcategoryId ?? null,
        amountMode: (r.amountMode as "FIXED" | "PERCENTAGE_OF_REVENUE") ??
          "FIXED",
        indexPercentageBps: r.indexPercentageBps ?? null,
        indexTargetType:
          (r.indexTargetType as "RECURRENCE_RULE" | "CATEGORY" | null) ?? null,
        indexBaseRecurrenceRuleId: r.indexBaseRecurrenceRuleId ?? null,
        indexBaseCategoryId: r.indexBaseCategoryId ?? null,
        indexBaseSubcategoryId: r.indexBaseSubcategoryId ?? null,
        frequency: r.frequency as RecurrenceCalendarSpec["frequency"],
        customIntervalUnit: r.customIntervalUnit as
          | "DAY"
          | "WEEK"
          | "MONTH"
          | null,
        customIntervalValue: r.customIntervalValue ?? null,
        nominalDay: r.nominalDay ?? null,
        semiMonthlySecondDay: r.semiMonthlySecondDay ?? null,
        weekday: r.weekday ?? null,
        shortMonthPolicy: r.shortMonthPolicy as
          | "LAST_CALENDAR_DAY"
          | "LAST_BUSINESS_DAY",
        weekendPolicy: r.weekendPolicy as
          | "KEEP"
          | "PREVIOUS_FRIDAY"
          | "NEXT_MONDAY",
        startDate: r.startDate,
        endDate: r.endDate ?? null,
      })),
      existingKeys,
      ignoredSlotsByRuleId,
    };
  }

  async listOpenCardInvoicesInTx(
    tx: TenantTransaction,
    contextIds: readonly string[],
    toDate?: string,
  ): Promise<ReportingRawCardInvoiceRow[]> {
    if (contextIds.length === 0) return [];
    const conditions = [
      eq(creditCardInvoices.organizationId, tx.organizationId),
      inArray(creditCardInvoices.contextId, [...contextIds]),
      inArray(creditCardInvoices.status, ["OPEN", "CLOSED", "PARTIALLY_PAID"]),
    ];
    if (toDate) {
      conditions.push(lte(creditCardInvoices.dueDate, toDate));
    }

    const invRows = await tx.db
      .select({
        inv: creditCardInvoices,
        cardName: creditCards.name,
      })
      .from(creditCardInvoices)
      .innerJoin(
        creditCards,
        eq(creditCards.id, creditCardInvoices.creditCardId),
      )
      .where(and(...conditions))
      .orderBy(asc(creditCardInvoices.dueDate));

    if (invRows.length === 0) return [];
    const invIds = invRows.map((r) => r.inv.id);

    const [itemRows, payRows] = await Promise.all([
      tx.db
        .select({
          invoiceId: creditCardInvoiceItems.invoiceId,
          amountMinor: creditCardInvoiceItems.amountMinor,
        })
        .from(creditCardInvoiceItems)
        .where(
          and(
            eq(creditCardInvoiceItems.organizationId, tx.organizationId),
            inArray(creditCardInvoiceItems.invoiceId, invIds),
            eq(creditCardInvoiceItems.status, "ACTIVE"),
          ),
        ),
      tx.db
        .select({
          invoiceId: creditCardPayments.invoiceId,
          amountMinor: creditCardPayments.amountMinor,
        })
        .from(creditCardPayments)
        .where(
          and(
            eq(creditCardPayments.organizationId, tx.organizationId),
            inArray(creditCardPayments.invoiceId, invIds),
            eq(creditCardPayments.status, "COMPLETED"),
          ),
        ),
    ]);

    const itemSum = new Map<string, bigint>();
    for (const it of itemRows) {
      itemSum.set(
        it.invoiceId,
        (itemSum.get(it.invoiceId) ?? 0n) + it.amountMinor,
      );
    }
    const paySum = new Map<string, bigint>();
    for (const p of payRows) {
      paySum.set(p.invoiceId, (paySum.get(p.invoiceId) ?? 0n) + p.amountMinor);
    }

    return invRows.map((r) => ({
      id: r.inv.id,
      contextId: r.inv.contextId,
      creditCardId: r.inv.creditCardId,
      cardName: r.cardName,
      referenceYear: r.inv.referenceYear,
      referenceMonth: r.inv.referenceMonth,
      dueDate: r.inv.dueDate,
      closingDate: r.inv.closingDate,
      currencyCode: r.inv.currencyCode.trim(),
      status: r.inv.status,
      totalAmountMinor: itemSum.get(r.inv.id) ?? 0n,
      paidAmountMinor: paySum.get(r.inv.id) ?? 0n,
    }));
  }

  async listReserveBalancesAndSchedulesInTx(
    tx: TenantTransaction,
    contextIds: readonly string[],
    asOfDate: string,
  ): Promise<{
    reserves: Array<{
      id: string;
      contextId: string;
      currencyCode: string;
      linkedAccountIsLiquid: boolean | null;
      balanceMinor: bigint;
    }>;
    schedules: ReportingRawReserveScheduleRow[];
    existingScheduleKeys: Set<string>;
  }> {
    if (contextIds.length === 0) {
      return { reserves: [], schedules: [], existingScheduleKeys: new Set() };
    }

    const resRows = await tx.db
      .select({
        reserve: financialReserves,
        linkedIsLiquid: financialAccounts.isLiquid,
      })
      .from(financialReserves)
      .leftJoin(
        financialAccounts,
        eq(financialAccounts.id, financialReserves.linkedAccountId),
      )
      .where(
        and(
          eq(financialReserves.organizationId, tx.organizationId),
          inArray(financialReserves.contextId, [...contextIds]),
          eq(financialReserves.status, "ACTIVE"),
        ),
      );

    if (resRows.length === 0) {
      return { reserves: [], schedules: [], existingScheduleKeys: new Set() };
    }
    const reserveIds = resRows.map((r) => r.reserve.id);

    const [movRows, schRows] = await Promise.all([
      tx.db
        .select({
          reserveId: reserveMovements.reserveId,
          direction: reserveMovements.direction,
          amountMinor: reserveMovements.amountMinor,
          reserveScheduleId: reserveMovements.reserveScheduleId,
          scheduleOccurrenceKey: reserveMovements.scheduleOccurrenceKey,
        })
        .from(reserveMovements)
        .where(
          and(
            eq(reserveMovements.organizationId, tx.organizationId),
            inArray(reserveMovements.reserveId, reserveIds),
            lte(reserveMovements.movementDate, asOfDate),
          ),
        ),
      tx.db
        .select()
        .from(reserveSchedules)
        .where(
          and(
            eq(reserveSchedules.organizationId, tx.organizationId),
            inArray(reserveSchedules.reserveId, reserveIds),
            eq(reserveSchedules.status, "ACTIVE"),
          ),
        ),
    ]);

    const balByRes = new Map<string, bigint>();
    const existingScheduleKeys = new Set<string>();
    for (const m of movRows) {
      const prev = balByRes.get(m.reserveId) ?? 0n;
      balByRes.set(
        m.reserveId,
        m.direction === "IN" ? prev + m.amountMinor : prev - m.amountMinor,
      );
      if (m.reserveScheduleId && m.scheduleOccurrenceKey) {
        existingScheduleKeys.add(
          `${m.reserveScheduleId}::${m.scheduleOccurrenceKey}`,
        );
      }
    }

    const resMap = new Map(resRows.map((r) => [r.reserve.id, r]));
    return {
      reserves: resRows.map((r) => ({
        id: r.reserve.id,
        contextId: r.reserve.contextId,
        currencyCode: r.reserve.currencyCode.trim(),
        linkedAccountIsLiquid: r.linkedIsLiquid ?? null,
        balanceMinor: balByRes.get(r.reserve.id) ?? 0n,
      })),
      schedules: schRows.map((s) => {
        const res = resMap.get(s.reserveId)!;
        return {
          id: s.id,
          contextId: s.contextId,
          reserveId: s.reserveId,
          reserveName: res.reserve.name,
          linkedAccountIsLiquid: res.linkedIsLiquid ?? null,
          plannedAmountMinor: s.plannedAmountMinor,
          currencyCode: s.currencyCode.trim(),
          frequency: s.frequency as RecurrenceCalendarSpec["frequency"],
          customIntervalUnit: s.customIntervalUnit as
            | "DAY"
            | "WEEK"
            | "MONTH"
            | null,
          customIntervalValue: s.customIntervalValue ?? null,
          nominalDay: s.nominalDay,
          semiMonthlySecondDay: s.semiMonthlySecondDay ?? null,
          shortMonthPolicy: s.shortMonthPolicy as
            | "LAST_CALENDAR_DAY"
            | "LAST_BUSINESS_DAY",
          weekendPolicy: s.weekendPolicy as
            | "KEEP"
            | "PREVIOUS_FRIDAY"
            | "NEXT_MONDAY",
          startDate: s.startDate,
          endDate: s.endDate ?? null,
          skippedOccurrenceKeys: s.skippedOccurrenceKeys ?? [],
        };
      }),
      existingScheduleKeys,
    };
  }

  async listOpenIndexedDivergencesInTx(
    tx: TenantTransaction,
    contextIds: readonly string[],
  ): Promise<ReportingRawIndexedDivergenceRow[]> {
    if (contextIds.length === 0) return [];
    const rows = await tx.db
      .select({
        id: indexedExpenseDivergences.id,
        contextId: indexedExpenseDivergences.contextId,
        expenseEntryId: indexedExpenseDivergences.expenseEntryId,
        expenseDescription: financialEntries.description,
        competenceDate: financialEntries.competenceDate,
        currencyCode: indexedExpenseDivergences.currencyCode,
        percentageBps: indexedExpenseDivergences.percentageBps,
        paidAmountMinor: indexedExpenseDivergences.paidAmountMinor,
        theoreticalAmountMinor:
          indexedExpenseDivergences.theoreticalAmountMinor,
        differenceMinor: indexedExpenseDivergences.differenceMinor,
        detectedAt: indexedExpenseDivergences.detectedAt,
      })
      .from(indexedExpenseDivergences)
      .innerJoin(
        financialEntries,
        eq(financialEntries.id, indexedExpenseDivergences.expenseEntryId),
      )
      .where(
        and(
          eq(indexedExpenseDivergences.organizationId, tx.organizationId),
          inArray(indexedExpenseDivergences.contextId, [...contextIds]),
          eq(indexedExpenseDivergences.status, "OPEN"),
        ),
      );

    return rows.map((r) => ({
      ...r,
      currencyCode: r.currencyCode.trim(),
    }));
  }
}

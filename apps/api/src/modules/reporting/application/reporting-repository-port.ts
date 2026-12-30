import type { ContextType, DreClassification } from "@finance/contracts";
import type { RecurrenceCalendarSpec } from "@finance/money";
import type { TenantTransaction } from "../../../shared/application/unit-of-work.ts";
import type { IgnoredOccurrenceRef } from "../../planning/domain/recurrence-calculator.ts";

export interface ReportingContextRef {
  readonly id: string;
  readonly name: string;
  readonly contextType: ContextType;
  readonly defaultCurrencyCode: string;
  readonly timezone: string;
  readonly status: string;
}

export interface ReportingCategoryRef {
  readonly id: string;
  readonly contextId: string;
  readonly parentId: string | null;
  readonly name: string;
  readonly nature: "INCOME" | "EXPENSE";
  readonly systemCode: string | null;
  readonly dreClassification: DreClassification;
}

export interface ReportingCostCenterRef {
  readonly id: string;
  readonly contextId: string;
  readonly name: string;
  readonly code: string | null;
  readonly monthlyBudgetLimitMinor: bigint | null;
  readonly currencyCode: string;
  readonly isActive: boolean;
}

export interface ReportingRawEntryRow {
  readonly id: string;
  readonly contextId: string;
  readonly entryKind: "INCOME" | "EXPENSE";
  readonly status: string;
  readonly description: string;
  readonly currencyCode: string;
  readonly plannedAmountMinor: bigint;
  readonly settledAmountMinor: bigint;
  readonly competenceDate: string;
  readonly dueDate: string;
  readonly dreEligible: boolean;
  readonly categoryId: string;
  readonly subcategoryId: string | null;
  readonly costCenterId: string | null;
  readonly recurrenceRuleId: string | null;
  readonly recurrenceOccurrenceKey: string | null;
}

export interface ReportingRawCardItemRow {
  readonly id: string;
  readonly contextId: string;
  readonly invoiceId: string;
  readonly invoiceDueDate: string;
  readonly invoiceStatus: string;
  readonly description: string;
  readonly amountMinor: bigint;
  readonly currencyCode: string;
  readonly dreEligible: boolean;
  readonly itemStatus: string;
  readonly categoryId: string | null;
  readonly subcategoryId: string | null;
  readonly costCenterId: string | null;
}

export interface ReportingRawBudgetRow {
  readonly contextId: string;
  readonly year: number;
  readonly monthNumber: number;
  readonly categoryId: string;
  readonly subcategoryId: string | null;
  readonly currencyCode: string;
  readonly confirmedAmountMinor: bigint;
}

export interface ReportingRawAccountRow {
  readonly id: string;
  readonly contextId: string;
  readonly name: string;
  readonly currencyCode: string;
  readonly initialBalanceMinor: bigint;
  readonly isLiquid: boolean;
}

export interface ReportingRawMovementRow {
  readonly id: string;
  readonly contextId: string;
  readonly accountId: string;
  readonly movementType: string;
  readonly direction: "IN" | "OUT";
  readonly amountMinor: bigint;
  readonly currencyCode: string;
  readonly movementDate: string;
  readonly transferId: string | null;
}

export interface ReportingRawTransferRow {
  readonly id: string;
  readonly sourceContextId: string;
  readonly targetContextId: string;
  readonly sourceAccountId: string;
  readonly targetAccountId: string;
  readonly status: string;
}

export interface ReportingRawRecurrenceRow {
  readonly id: string;
  readonly contextId: string;
  readonly entryKind: "INCOME" | "EXPENSE";
  readonly description: string;
  readonly defaultAmountMinor: bigint;
  readonly currencyCode: string;
  readonly categoryId: string | null;
  readonly subcategoryId: string | null;
  readonly amountMode: "FIXED" | "PERCENTAGE_OF_REVENUE";
  readonly indexPercentageBps: number | null;
  readonly indexTargetType: "RECURRENCE_RULE" | "CATEGORY" | null;
  readonly indexBaseRecurrenceRuleId: string | null;
  readonly indexBaseCategoryId: string | null;
  readonly indexBaseSubcategoryId: string | null;
  readonly frequency: RecurrenceCalendarSpec["frequency"];
  readonly customIntervalUnit: "DAY" | "WEEK" | "MONTH" | null;
  readonly customIntervalValue: number | null;
  readonly nominalDay: number | null;
  readonly semiMonthlySecondDay: number | null;
  readonly weekday: number | null;
  readonly shortMonthPolicy: "LAST_CALENDAR_DAY" | "LAST_BUSINESS_DAY";
  readonly weekendPolicy: "KEEP" | "PREVIOUS_FRIDAY" | "NEXT_MONDAY";
  readonly startDate: string;
  readonly endDate: string | null;
}

export interface ReportingRawIndexedDivergenceRow {
  readonly id: string;
  readonly contextId: string;
  readonly expenseEntryId: string;
  readonly expenseDescription: string;
  readonly competenceDate: string;
  readonly currencyCode: string;
  readonly percentageBps: number;
  readonly paidAmountMinor: bigint;
  readonly theoreticalAmountMinor: bigint;
  readonly differenceMinor: bigint;
  readonly detectedAt: Date;
}

export interface ReportingRawCardInvoiceRow {
  readonly id: string;
  readonly contextId: string;
  readonly creditCardId: string;
  readonly cardName: string;
  readonly referenceYear: number;
  readonly referenceMonth: number;
  readonly dueDate: string;
  readonly closingDate: string;
  readonly currencyCode: string;
  readonly status: string;
  readonly totalAmountMinor: bigint;
  readonly paidAmountMinor: bigint;
}

export interface ReportingRawReserveScheduleRow {
  readonly id: string;
  readonly contextId: string;
  readonly reserveId: string;
  readonly reserveName: string;
  readonly linkedAccountIsLiquid: boolean | null;
  readonly plannedAmountMinor: bigint;
  readonly currencyCode: string;
  readonly frequency: RecurrenceCalendarSpec["frequency"];
  readonly customIntervalUnit: "DAY" | "WEEK" | "MONTH" | null;
  readonly customIntervalValue: number | null;
  readonly nominalDay: number;
  readonly semiMonthlySecondDay: number | null;
  readonly shortMonthPolicy: "LAST_CALENDAR_DAY" | "LAST_BUSINESS_DAY";
  readonly weekendPolicy: "KEEP" | "PREVIOUS_FRIDAY" | "NEXT_MONDAY";
  readonly startDate: string;
  readonly endDate: string | null;
  readonly skippedOccurrenceKeys: readonly string[];
}

export interface ReportingRepositoryPort {
  listOrgContextsInTx(tx: TenantTransaction): Promise<ReportingContextRef[]>;
  listCategoriesInTx(
    tx: TenantTransaction,
    contextIds: readonly string[],
  ): Promise<ReportingCategoryRef[]>;
  listCostCentersInTx(
    tx: TenantTransaction,
    contextIds: readonly string[],
  ): Promise<ReportingCostCenterRef[]>;
  listEntriesForCompetenceRangeInTx(
    tx: TenantTransaction,
    contextIds: readonly string[],
    fromDate: string,
    toDate: string,
  ): Promise<ReportingRawEntryRow[]>;
  listCardItemsForDueRangeInTx(
    tx: TenantTransaction,
    contextIds: readonly string[],
    fromDate: string,
    toDate: string,
  ): Promise<ReportingRawCardItemRow[]>;
  listAnnualBudgetsInTx(
    tx: TenantTransaction,
    contextIds: readonly string[],
    years: readonly number[],
  ): Promise<ReportingRawBudgetRow[]>;
  listAccountsInTx(
    tx: TenantTransaction,
    contextIds: readonly string[],
    includeArchived?: boolean,
  ): Promise<ReportingRawAccountRow[]>;
  listMovementsUpToInTx(
    tx: TenantTransaction,
    contextIds: readonly string[],
    toDate: string,
    accountIds?: readonly string[],
  ): Promise<ReportingRawMovementRow[]>;
  listTransfersByIdsInTx(
    tx: TenantTransaction,
    transferIds: readonly string[],
  ): Promise<ReportingRawTransferRow[]>;
  listOpenEntriesForCashFlowInTx(
    tx: TenantTransaction,
    contextIds: readonly string[],
    toDate: string,
  ): Promise<ReportingRawEntryRow[]>;
  listActiveRecurrencesInTx(
    tx: TenantTransaction,
    contextIds: readonly string[],
  ): Promise<{
    rules: ReportingRawRecurrenceRow[];
    existingKeys: Set<string>;
    ignoredSlotsByRuleId: Map<string, IgnoredOccurrenceRef[]>;
  }>;
  listOpenCardInvoicesInTx(
    tx: TenantTransaction,
    contextIds: readonly string[],
    toDate?: string,
  ): Promise<ReportingRawCardInvoiceRow[]>;
  listReserveBalancesAndSchedulesInTx(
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
  }>;
  listOpenIndexedDivergencesInTx(
    tx: TenantTransaction,
    contextIds: readonly string[],
  ): Promise<ReportingRawIndexedDivergenceRow[]>;
}

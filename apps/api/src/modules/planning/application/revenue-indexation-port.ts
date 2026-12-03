import type {
  ExpenseIndexationInput,
  FinancialEntryDto,
  FinancialWarning,
  RecurrenceIndexationDto,
  RecurrenceIndexationInput,
} from "@finance/contracts";
import type { TenantTransaction } from "../../../shared/application/unit-of-work.ts";
import type { financialEntries } from "../../ledger/infrastructure/schema.ts";

export interface RevenueAffectedScope {
  readonly contextId: string;
  readonly yearMonth: string; // YYYY-MM
  readonly entryId?: string | null;
  readonly recurrenceRuleId?: string | null;
  readonly categoryId?: string | null;
  readonly subcategoryId?: string | null;
}

export interface ComputedEntryIndexationResult {
  readonly baseAmountMinor: bigint;
  readonly computedAmountMinor: bigint;
  readonly awaitingBaseRevenue: boolean;
  readonly warnings: FinancialWarning[];
}

export interface RecurrenceIndexableRowLike {
  readonly id: string;
  readonly amountMode: string;
  readonly indexPercentageBps: number | null;
  readonly indexTargetType: string | null;
  readonly indexBaseRecurrenceRuleId: string | null;
  readonly indexBaseCategoryId: string | null;
  readonly indexBaseSubcategoryId: string | null;
}

/**
 * Decoupled port allowing LedgerService, RecurrenceService, CommitmentService,
 * AnnualCycleService, SimulationService, and CurrencyService to compute, enrich,
 * and cascade revenue-indexed expenses inside the exact same TenantTransaction.
 */
export interface RevenueIndexationCascadePort {
  validateAndResolveTargetInTx(
    tx: TenantTransaction,
    contextId: string,
    spec: ExpenseIndexationInput | RecurrenceIndexationInput,
    selfIds?: { selfEntryId?: string; selfRuleId?: string },
  ): Promise<{ targetLabel: string }>;

  validateAndComputeForEntryInTx(
    tx: TenantTransaction,
    params: {
      readonly contextId: string;
      readonly entryKind: "INCOME" | "EXPENSE";
      readonly currencyCode: string;
      readonly competenceDate: string;
      readonly indexation: ExpenseIndexationInput;
      readonly selfEntryId?: string;
    },
  ): Promise<ComputedEntryIndexationResult>;

  computeRecurrenceDefaultAmountInTx(
    tx: TenantTransaction,
    params: {
      readonly contextId: string;
      readonly currencyCode: string;
      readonly referenceDate: string;
      readonly indexation: RecurrenceIndexationInput;
    },
  ): Promise<bigint>;

  recalculateForRevenueMutationInTx(
    tx: TenantTransaction,
    scopes: readonly RevenueAffectedScope[],
    options?: { readonly triggerEntryId?: string | null },
  ): Promise<FinancialWarning[]>;

  syncIndexedRecurrenceDefaultsInTx(
    tx: TenantTransaction,
    contextId: string,
    baseRuleIds?: readonly string[],
  ): Promise<void>;

  recalculateForCurrencyRateChangeInTx(
    tx: TenantTransaction,
    rateDate: string,
  ): Promise<FinancialWarning[]>;

  resolveExpenseReverseInTx(
    tx: TenantTransaction,
    entryId: string,
  ): Promise<FinancialWarning[]>;

  enrichEntryDtosInTx(
    tx: TenantTransaction,
    rows: readonly (typeof financialEntries.$inferSelect)[],
    todayInContextTz: string,
  ): Promise<FinancialEntryDto[]>;

  resolveRecurrenceTargetLabelsMapInTx(
    tx: TenantTransaction,
    rows: readonly RecurrenceIndexableRowLike[],
  ): Promise<Map<string, string>>;

  buildRecurrenceIndexationDto(
    row: RecurrenceIndexableRowLike,
    labelMap: ReadonlyMap<string, string>,
  ): RecurrenceIndexationDto | null;
}

export function extractAffectedScopeFromEntry(
  row: typeof financialEntries.$inferSelect,
): RevenueAffectedScope {
  return {
    contextId: row.contextId,
    yearMonth: row.competenceDate.slice(0, 7),
    entryId: row.id,
    recurrenceRuleId: row.recurrenceRuleId,
    categoryId: row.categoryId,
    subcategoryId: row.subcategoryId,
  };
}

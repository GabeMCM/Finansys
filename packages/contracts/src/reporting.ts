import { z } from "zod";
import {
  FinancialWarningSchema,
  MissingExchangeRateDtoSchema,
} from "./common/envelope.ts";
import {
  AmountMinorSchema,
  CivilDateSchema,
  CurrencyCodeSchema,
  ExchangeRateStringSchema,
  IsoTimestampSchema,
  NonNegativeAmountMinorSchema,
  UuidSchema,
} from "./common/primitives.ts";
import { ContextTypeSchema, DreClassificationSchema } from "./organization.ts";
import { YearMonthSchema } from "./planning.ts";
import { ContextFourBalancesSummaryDtoSchema } from "./reserves.ts";

// ============================================================================
// Enums (Etapa 6 — Inteligência Financeira & Relatórios)
// ============================================================================

export const DreLineKeySchema = z.enum([
  "GROSS_REVENUE",
  "REVENUE_DEDUCTION",
  "NET_REVENUE",
  "OPERATIONAL_EXPENSES",
  "OPERATIONAL_FIXED",
  "OPERATIONAL_VARIABLE",
  "GROSS_OPERATIONAL_RESULT",
  "FINANCIAL_RESULT",
  "FINANCIAL_INCOME",
  "FINANCIAL_EXPENSE",
  "NET_OPERATIONAL_RESULT",
]);
export type DreLineKey = z.infer<typeof DreLineKeySchema>;

export const DreModeSchema = z.enum(["EFFECTIVE_COMPETENCE", "SETTLED_ONLY"]);
export type DreMode = z.infer<typeof DreModeSchema>;

export const DreGranularitySchema = z.enum(["MONTHLY", "TOTAL"]);
export type DreGranularity = z.infer<typeof DreGranularitySchema>;

export const FxConsolidationModeSchema = z.enum([
  "HISTORICAL_PERIOD",
  "CONSTANT_AS_OF",
]);
export type FxConsolidationMode = z.infer<typeof FxConsolidationModeSchema>;

export const CashFlowGroupBySchema = z.enum(["DAY", "WEEK", "MONTH"]);
export type CashFlowGroupBy = z.infer<typeof CashFlowGroupBySchema>;

export const ProjectedCashFlowHorizonSchema = z.coerce
  .number()
  .int()
  .refine((v) => [30, 60, 90, 180, 365].includes(v), {
    message: "O horizonte deve ser 30, 60, 90, 180 ou 365 dias.",
  });
export type ProjectedCashFlowHorizon = 30 | 60 | 90 | 180 | 365;

export const ProactiveAlertCodeSchema = z.enum([
  "UNCOVERED_RESERVE_ACCOUNT",
  "UNCOVERED_RESERVE_CONTEXT",
  "INVOICE_DUE_SOON",
  "INVOICE_OVERDUE",
  "ENTRY_DUE_SOON",
  "ENTRY_OVERDUE",
  "BUDGET_WARNING_85",
  "BUDGET_EXCEEDED_100",
  "NEGATIVE_CASH_RISK",
  "INDEXED_EXPENSE_DIVERGENCE",
  "INDEXED_EXPENSE_POST_PAYMENT_DIVERGENCE",
]);
export type ProactiveAlertCode = z.infer<typeof ProactiveAlertCodeSchema>;

export const ProactiveAlertSeveritySchema = z.enum(["INFO", "AMBER", "RED"]);
export type ProactiveAlertSeverity = z.infer<
  typeof ProactiveAlertSeveritySchema
>;

export const ReportExportTypeSchema = z.enum([
  "DRE",
  "CASH_FLOW_REALIZED",
  "CASH_FLOW_PROJECTED",
  "YOY",
  "CONSOLIDATED",
]);
export type ReportExportType = z.infer<typeof ReportExportTypeSchema>;

export const ReportExportFormatSchema = z.enum(["CSV", "PDF"]);
export type ReportExportFormat = z.infer<typeof ReportExportFormatSchema>;

// ============================================================================
// Shared Reporting Helper DTOs
// ============================================================================

export const AppliedExchangeRateDtoSchema = z.object({
  fromCurrencyCode: CurrencyCodeSchema,
  toCurrencyCode: CurrencyCodeSchema,
  rateDate: CivilDateSchema,
  effectiveFromDate: CivilDateSchema.nullable(),
  rate: ExchangeRateStringSchema,
  source: z.string(),
  isFallbackHoliday: z.boolean(),
});
export type AppliedExchangeRateDto = z.infer<
  typeof AppliedExchangeRateDtoSchema
>;

export const ProactiveAlertDtoSchema = z.object({
  code: ProactiveAlertCodeSchema,
  severity: ProactiveAlertSeveritySchema,
  title: z.string(),
  message: z.string(),
  contextId: UuidSchema.nullable().optional(),
  contextName: z.string().nullable().optional(),
  entityId: UuidSchema.nullable().optional(),
  dueDate: CivilDateSchema.nullable().optional(),
  amountMinor: AmountMinorSchema.nullable().optional(),
  currencyCode: CurrencyCodeSchema.nullable().optional(),
  usagePercentBps: z.number().int().nullable().optional(),
});
export type ProactiveAlertDto = z.infer<typeof ProactiveAlertDtoSchema>;

// ============================================================================
// 1. Dashboard Executivo
// ============================================================================

export const DashboardQuerySchema = z.object({
  contextIds: z.string().optional(),
  from: CivilDateSchema.optional(),
  to: CivilDateSchema.optional(),
  targetCurrency: CurrencyCodeSchema.optional(),
  costCenterId: UuidSchema.optional(),
});
export type DashboardQuery = z.infer<typeof DashboardQuerySchema>;

export const DashboardKpisDtoSchema = z.object({
  netRevenueMinor: AmountMinorSchema,
  totalExpensesMinor: AmountMinorSchema,
  netOperationalResultMinor: AmountMinorSchema,
  netMarginBps: z.number().int().nullable(),
  previousPeriodNetRevenueMinor: AmountMinorSchema,
  previousPeriodTotalExpensesMinor: AmountMinorSchema,
  previousPeriodNetResultMinor: AmountMinorSchema,
  revenueDeltaMinor: AmountMinorSchema,
  revenueDeltaPercentBps: z.number().int().nullable(),
  expenseDeltaMinor: AmountMinorSchema,
  expenseDeltaPercentBps: z.number().int().nullable(),
  resultDeltaMinor: AmountMinorSchema,
  resultDeltaPercentBps: z.number().int().nullable(),
});
export type DashboardKpisDto = z.infer<typeof DashboardKpisDtoSchema>;

export const DashboardEvolutionPointDtoSchema = z.object({
  periodKey: z.string(),
  label: z.string(),
  realizedInflowsMinor: AmountMinorSchema,
  realizedOutflowsMinor: AmountMinorSchema,
  projectedInflowsMinor: AmountMinorSchema,
  projectedOutflowsMinor: AmountMinorSchema,
  closingBankBalanceMinor: AmountMinorSchema,
});
export type DashboardEvolutionPointDto = z.infer<
  typeof DashboardEvolutionPointDtoSchema
>;

export const DistributionSliceDtoSchema = z.object({
  id: z.string().nullable(),
  name: z.string(),
  nature: z.enum(["INCOME", "EXPENSE"]).optional(),
  dreClassification: DreClassificationSchema.nullable().optional(),
  amountMinor: AmountMinorSchema,
  percentageBps: z.number().int(),
  subcategories: z
    .array(
      z.object({
        id: UuidSchema.nullable(),
        name: z.string(),
        amountMinor: AmountMinorSchema,
        percentageBps: z.number().int(),
      }),
    )
    .optional(),
});
export type DistributionSliceDto = z.infer<typeof DistributionSliceDtoSchema>;

export const ExecutiveDashboardDtoSchema = z.object({
  organizationId: UuidSchema,
  contextIds: z.array(UuidSchema),
  currencyCode: CurrencyCodeSchema,
  from: CivilDateSchema,
  to: CivilDateSchema,
  asOfDate: CivilDateSchema,
  kpis: DashboardKpisDtoSchema,
  balances: z.object({
    bankBalanceMinor: AmountMinorSchema,
    liquidBankBalanceMinor: AmountMinorSchema,
    illiquidBankBalanceMinor: AmountMinorSchema,
    reservedBalanceMinor: AmountMinorSchema,
    committedBalanceMinor: AmountMinorSchema,
    freeBalanceMinor: AmountMinorSchema,
    contextSummaries: z.array(ContextFourBalancesSummaryDtoSchema),
  }),
  evolution: z.array(DashboardEvolutionPointDtoSchema),
  expenseByCategory: z.array(DistributionSliceDtoSchema),
  incomeByCategory: z.array(DistributionSliceDtoSchema),
  expenseByCostCenter: z.array(DistributionSliceDtoSchema),
  alerts: z.array(ProactiveAlertDtoSchema),
  missingExchangeRates: z.array(MissingExchangeRateDtoSchema).optional()
    .default(
      [],
    ),
  warnings: z.array(FinancialWarningSchema).optional().default([]),
});
export type ExecutiveDashboardDto = z.infer<typeof ExecutiveDashboardDtoSchema>;

// ============================================================================
// 2. DRE Gerencial Operacional & Drill-Down
// ============================================================================

export const DreQuerySchema = z.object({
  contextIds: z.string().optional(),
  fromYearMonth: YearMonthSchema,
  toYearMonth: YearMonthSchema,
  granularity: DreGranularitySchema.optional().default("MONTHLY"),
  mode: DreModeSchema.optional().default("EFFECTIVE_COMPETENCE"),
  targetCurrency: CurrencyCodeSchema.optional(),
  fxMode: FxConsolidationModeSchema.optional().default("HISTORICAL_PERIOD"),
  categoryId: UuidSchema.optional(),
  costCenterId: UuidSchema.optional(),
});
export type DreQuery = z.infer<typeof DreQuerySchema>;

export const DreCategoryBreakdownDtoSchema = z.object({
  categoryId: UuidSchema.nullable(),
  categoryName: z.string(),
  dreClassification: DreClassificationSchema,
  monthlyAmountsMinor: z.record(YearMonthSchema, AmountMinorSchema),
  totalMinor: AmountMinorSchema,
  budgetTotalMinor: AmountMinorSchema,
  varianceMinor: AmountMinorSchema,
  subcategories: z.array(
    z.object({
      subcategoryId: UuidSchema.nullable(),
      subcategoryName: z.string(),
      monthlyAmountsMinor: z.record(YearMonthSchema, AmountMinorSchema),
      totalMinor: AmountMinorSchema,
    }),
  ),
});
export type DreCategoryBreakdownDto = z.infer<
  typeof DreCategoryBreakdownDtoSchema
>;

export const DreLineDtoSchema = z.object({
  key: DreLineKeySchema,
  label: z.string(),
  level: z.number().int().min(1).max(3),
  isSubtotal: z.boolean(),
  monthlyAmountsMinor: z.record(YearMonthSchema, AmountMinorSchema),
  totalMinor: AmountMinorSchema,
  budgetTotalMinor: AmountMinorSchema,
  varianceMinor: AmountMinorSchema,
  categories: z.array(DreCategoryBreakdownDtoSchema),
});
export type DreLineDto = z.infer<typeof DreLineDtoSchema>;

export const DreReportDtoSchema = z.object({
  organizationId: UuidSchema,
  contextIds: z.array(UuidSchema),
  currencyCode: CurrencyCodeSchema,
  fromYearMonth: YearMonthSchema,
  toYearMonth: YearMonthSchema,
  months: z.array(YearMonthSchema),
  granularity: DreGranularitySchema,
  mode: DreModeSchema,
  fxMode: FxConsolidationModeSchema,
  lines: z.array(DreLineDtoSchema),
  netMarginBps: z.number().int().nullable(),
  monthlyMarginsBps: z.record(YearMonthSchema, z.number().int().nullable()),
  appliedRates: z.array(AppliedExchangeRateDtoSchema),
  missingExchangeRates: z.array(MissingExchangeRateDtoSchema).optional()
    .default(
      [],
    ),
  warnings: z.array(FinancialWarningSchema).optional().default([]),
});
export type DreReportDto = z.infer<typeof DreReportDtoSchema>;

export const DreDrillDownQuerySchema = z.object({
  contextIds: z.string().optional(),
  yearMonth: YearMonthSchema.optional(),
  fromYearMonth: YearMonthSchema.optional(),
  toYearMonth: YearMonthSchema.optional(),
  dreLine: DreLineKeySchema.optional(),
  categoryId: UuidSchema.optional(),
  subcategoryId: UuidSchema.optional(),
  costCenterId: UuidSchema.optional(),
  mode: DreModeSchema.optional().default("EFFECTIVE_COMPETENCE"),
  targetCurrency: CurrencyCodeSchema.optional(),
  fxMode: FxConsolidationModeSchema.optional().default("HISTORICAL_PERIOD"),
});
export type DreDrillDownQuery = z.infer<typeof DreDrillDownQuerySchema>;

export const DreDrillDownItemDtoSchema = z.object({
  sourceType: z.enum(["FINANCIAL_ENTRY", "CREDIT_CARD_ITEM"]),
  sourceId: UuidSchema,
  contextId: UuidSchema,
  contextName: z.string(),
  competenceDate: CivilDateSchema,
  yearMonth: YearMonthSchema,
  description: z.string(),
  categoryId: UuidSchema.nullable(),
  categoryName: z.string(),
  subcategoryId: UuidSchema.nullable(),
  subcategoryName: z.string().nullable(),
  costCenterId: UuidSchema.nullable(),
  costCenterName: z.string().nullable(),
  dreClassification: DreClassificationSchema,
  signedOriginalAmountMinor: AmountMinorSchema,
  originalCurrencyCode: CurrencyCodeSchema,
  signedConvertedAmountMinor: AmountMinorSchema,
  targetCurrencyCode: CurrencyCodeSchema,
  statusLabel: z.string(),
});
export type DreDrillDownItemDto = z.infer<typeof DreDrillDownItemDtoSchema>;

export const DreDrillDownDtoSchema = z.object({
  currencyCode: CurrencyCodeSchema,
  totalAmountMinor: AmountMinorSchema,
  itemsCount: z.number().int().nonnegative(),
  items: z.array(DreDrillDownItemDtoSchema),
});
export type DreDrillDownDto = z.infer<typeof DreDrillDownDtoSchema>;

// ============================================================================
// 3. Fluxo de Caixa Realizado & Projetado (30-365 dias)
// ============================================================================

export const RealizedCashFlowQuerySchema = z.object({
  contextIds: z.string().optional(),
  accountIds: z.string().optional(),
  from: CivilDateSchema,
  to: CivilDateSchema,
  groupBy: CashFlowGroupBySchema.optional().default("MONTH"),
  targetCurrency: CurrencyCodeSchema.optional(),
  fxMode: FxConsolidationModeSchema.optional().default("HISTORICAL_PERIOD"),
});
export type RealizedCashFlowQuery = z.infer<typeof RealizedCashFlowQuerySchema>;

export const RealizedCashFlowPeriodDtoSchema = z.object({
  periodKey: z.string(),
  label: z.string(),
  startDate: CivilDateSchema,
  endDate: CivilDateSchema,
  openingBalanceMinor: AmountMinorSchema,
  inflowsMinor: NonNegativeAmountMinorSchema,
  outflowsMinor: NonNegativeAmountMinorSchema,
  netCashMinor: AmountMinorSchema,
  closingBalanceMinor: AmountMinorSchema,
});
export type RealizedCashFlowPeriodDto = z.infer<
  typeof RealizedCashFlowPeriodDtoSchema
>;

export const RealizedCashFlowDtoSchema = z.object({
  organizationId: UuidSchema,
  contextIds: z.array(UuidSchema),
  currencyCode: CurrencyCodeSchema,
  from: CivilDateSchema,
  to: CivilDateSchema,
  groupBy: CashFlowGroupBySchema,
  openingBalanceMinor: AmountMinorSchema,
  totalInflowsMinor: NonNegativeAmountMinorSchema,
  totalOutflowsMinor: NonNegativeAmountMinorSchema,
  netCashGenerationMinor: AmountMinorSchema,
  closingBalanceMinor: AmountMinorSchema,
  eliminatedTransfersMinor: NonNegativeAmountMinorSchema,
  periods: z.array(RealizedCashFlowPeriodDtoSchema),
  appliedRates: z.array(AppliedExchangeRateDtoSchema),
  missingExchangeRates: z.array(MissingExchangeRateDtoSchema).optional()
    .default(
      [],
    ),
  warnings: z.array(FinancialWarningSchema).optional().default([]),
});
export type RealizedCashFlowDto = z.infer<typeof RealizedCashFlowDtoSchema>;

const QueryBooleanSchema = z.preprocess((val) => {
  if (typeof val === "string") {
    const norm = val.trim().toLowerCase();
    if (norm === "false" || norm === "0") return false;
    if (norm === "true" || norm === "1") return true;
  }
  return val;
}, z.boolean());

export const ProjectedCashFlowQuerySchema = z.object({
  contextIds: z.string().optional(),
  horizonDays: ProjectedCashFlowHorizonSchema.optional().default(30),
  includeOverdueOnDayZero: QueryBooleanSchema.optional().default(true),
  liquidAccountsOnly: QueryBooleanSchema.optional().default(false),
  includeReserveProjection: QueryBooleanSchema.optional().default(true),
  targetCurrency: CurrencyCodeSchema.optional(),
});
export type ProjectedCashFlowQuery = z.infer<
  typeof ProjectedCashFlowQuerySchema
>;

export const ProjectedCashFlowEventDtoSchema = z.object({
  sourceType: z.enum([
    "FINANCIAL_ENTRY",
    "VIRTUAL_RECURRENCE",
    "CREDIT_CARD_INVOICE",
    "RESERVE_SCHEDULE",
  ]),
  sourceId: UuidSchema,
  contextId: UuidSchema,
  contextName: z.string(),
  title: z.string(),
  dueDate: CivilDateSchema,
  isOverdueCarriedToDayZero: z.boolean(),
  direction: z.enum(["IN", "OUT", "RESERVE_CONTRIBUTION"]),
  amountMinor: NonNegativeAmountMinorSchema,
  originalCurrencyCode: CurrencyCodeSchema,
  convertedAmountMinor: NonNegativeAmountMinorSchema,
  categoryName: z.string().nullable(),
});
export type ProjectedCashFlowEventDto = z.infer<
  typeof ProjectedCashFlowEventDtoSchema
>;

export const ProjectedCashFlowDayDtoSchema = z.object({
  date: CivilDateSchema,
  dayOffset: z.number().int().nonnegative(),
  inflowsMinor: NonNegativeAmountMinorSchema,
  outflowsMinor: NonNegativeAmountMinorSchema,
  netDayMinor: AmountMinorSchema,
  projectedBankBalanceMinor: AmountMinorSchema,
  projectedReservedBalanceMinor: AmountMinorSchema,
  projectedFreeBalanceMinor: AmountMinorSchema,
  isNegativeBankBalance: z.boolean(),
  isUncoveredReserveRisk: z.boolean(),
  events: z.array(ProjectedCashFlowEventDtoSchema),
});
export type ProjectedCashFlowDayDto = z.infer<
  typeof ProjectedCashFlowDayDtoSchema
>;

export const ProjectedCashFlowDtoSchema = z.object({
  organizationId: UuidSchema,
  contextIds: z.array(UuidSchema),
  currencyCode: CurrencyCodeSchema,
  asOfDate: CivilDateSchema,
  horizonDays: z.number().int(),
  endDate: CivilDateSchema,
  startingBankBalanceMinor: AmountMinorSchema,
  startingReservedBalanceMinor: AmountMinorSchema,
  startingFreeBalanceMinor: AmountMinorSchema,
  totalProjectedInflowsMinor: NonNegativeAmountMinorSchema,
  totalProjectedOutflowsMinor: NonNegativeAmountMinorSchema,
  endingProjectedBankBalanceMinor: AmountMinorSchema,
  endingProjectedFreeBalanceMinor: AmountMinorSchema,
  breakEvenInflowsRequiredMinor: NonNegativeAmountMinorSchema,
  totalOutflowsCoverageTargetMinor: NonNegativeAmountMinorSchema,
  negativeRisk: z.object({
    hasNegativeDays: z.boolean(),
    negativeDaysCount: z.number().int().nonnegative(),
    firstNegativeDate: CivilDateSchema.nullable(),
    lowestBankBalanceMinor: AmountMinorSchema,
    lowestBankBalanceDate: CivilDateSchema,
    uncoveredReserveDaysCount: z.number().int().nonnegative(),
    firstUncoveredReserveDate: CivilDateSchema.nullable(),
  }),
  days: z.array(ProjectedCashFlowDayDtoSchema),
  appliedRates: z.array(AppliedExchangeRateDtoSchema),
  missingExchangeRates: z.array(MissingExchangeRateDtoSchema).optional()
    .default(
      [],
    ),
  warnings: z.array(FinancialWarningSchema).optional().default([]),
});
export type ProjectedCashFlowDto = z.infer<typeof ProjectedCashFlowDtoSchema>;

// ============================================================================
// 4. Comparativo Anual (YoY)
// ============================================================================

export const YoyComparisonQuerySchema = z.object({
  contextIds: z.string().optional(),
  years: z.string().min(4),
  targetCurrency: CurrencyCodeSchema.optional(),
  fxMode: FxConsolidationModeSchema.optional().default("HISTORICAL_PERIOD"),
  costCenterId: UuidSchema.optional(),
});
export type YoyComparisonQuery = z.infer<typeof YoyComparisonQuerySchema>;

export const YoyAnnualMetricsDtoSchema = z.object({
  year: z.number().int(),
  netRevenueMinor: AmountMinorSchema,
  totalExpensesMinor: AmountMinorSchema,
  netResultMinor: AmountMinorSchema,
  netMarginBps: z.number().int().nullable(),
});
export type YoyAnnualMetricsDto = z.infer<typeof YoyAnnualMetricsDtoSchema>;

export const YoyMonthRowDtoSchema = z.object({
  monthNumber: z.number().int().min(1).max(12),
  monthLabel: z.string(),
  byYear: z.record(z.string(), YoyAnnualMetricsDtoSchema),
  primaryDeltaRevenueMinor: AmountMinorSchema.nullable(),
  primaryDeltaRevenuePercentBps: z.number().int().nullable(),
  primaryDeltaExpenseMinor: AmountMinorSchema.nullable(),
  primaryDeltaExpensePercentBps: z.number().int().nullable(),
  primaryDeltaResultMinor: AmountMinorSchema.nullable(),
  primaryDeltaMarginBps: z.number().int().nullable(),
});
export type YoyMonthRowDto = z.infer<typeof YoyMonthRowDtoSchema>;

export const YoyCategoryDeltaDtoSchema = z.object({
  categoryId: UuidSchema.nullable(),
  categoryName: z.string(),
  nature: z.enum(["INCOME", "EXPENSE"]),
  dreClassification: DreClassificationSchema,
  totalsByYearMinor: z.record(z.string(), AmountMinorSchema),
  deltaMinor: AmountMinorSchema,
  deltaPercentBps: z.number().int().nullable(),
});
export type YoyCategoryDeltaDto = z.infer<typeof YoyCategoryDeltaDtoSchema>;

export const YearOverYearComparisonDtoSchema = z.object({
  organizationId: UuidSchema,
  contextIds: z.array(UuidSchema),
  currencyCode: CurrencyCodeSchema,
  fxMode: FxConsolidationModeSchema,
  years: z.array(z.number().int()),
  annualTotals: z.array(YoyAnnualMetricsDtoSchema),
  primaryComparison: z
    .object({
      baseYear: z.number().int(),
      compareYear: z.number().int(),
      revenueDeltaMinor: AmountMinorSchema,
      revenueDeltaPercentBps: z.number().int().nullable(),
      expenseDeltaMinor: AmountMinorSchema,
      expenseDeltaPercentBps: z.number().int().nullable(),
      resultDeltaMinor: AmountMinorSchema,
      resultDeltaPercentBps: z.number().int().nullable(),
      marginDeltaBps: z.number().int().nullable(),
    })
    .nullable(),
  months: z.array(YoyMonthRowDtoSchema),
  categories: z.array(YoyCategoryDeltaDtoSchema),
  appliedRates: z.array(AppliedExchangeRateDtoSchema),
  missingExchangeRates: z.array(MissingExchangeRateDtoSchema).optional()
    .default(
      [],
    ),
  warnings: z.array(FinancialWarningSchema).optional().default([]),
});
export type YearOverYearComparisonDto = z.infer<
  typeof YearOverYearComparisonDtoSchema
>;

// ============================================================================
// 5. Consolidador Multi-Contexto
// ============================================================================

export const ConsolidatedReportQuerySchema = z.object({
  contextIds: z.string().optional(),
  fromYearMonth: YearMonthSchema,
  toYearMonth: YearMonthSchema,
  asOfDate: CivilDateSchema.optional(),
  targetCurrency: CurrencyCodeSchema.optional(),
  fxMode: FxConsolidationModeSchema.optional().default("HISTORICAL_PERIOD"),
});
export type ConsolidatedReportQuery = z.infer<
  typeof ConsolidatedReportQuerySchema
>;

export const ConsolidatedContextDetailDtoSchema = z.object({
  contextId: UuidSchema,
  contextName: z.string(),
  contextType: ContextTypeSchema,
  originalCurrencyCode: CurrencyCodeSchema,
  bankBalanceOriginalMinor: AmountMinorSchema,
  bankBalanceConvertedMinor: AmountMinorSchema,
  reservedBalanceConvertedMinor: AmountMinorSchema,
  committedBalanceConvertedMinor: AmountMinorSchema,
  freeBalanceConvertedMinor: AmountMinorSchema,
  netRevenueOriginalMinor: AmountMinorSchema,
  netRevenueConvertedMinor: AmountMinorSchema,
  totalExpensesOriginalMinor: AmountMinorSchema,
  totalExpensesConvertedMinor: AmountMinorSchema,
  netResultConvertedMinor: AmountMinorSchema,
});
export type ConsolidatedContextDetailDto = z.infer<
  typeof ConsolidatedContextDetailDtoSchema
>;

export const ConsolidatedReportDtoSchema = z.object({
  organizationId: UuidSchema,
  targetCurrencyCode: CurrencyCodeSchema,
  fromYearMonth: YearMonthSchema,
  toYearMonth: YearMonthSchema,
  asOfDate: CivilDateSchema,
  fxMode: FxConsolidationModeSchema,
  totalBankBalanceMinor: AmountMinorSchema,
  totalReservedBalanceMinor: AmountMinorSchema,
  totalCommittedBalanceMinor: AmountMinorSchema,
  totalFreeBalanceMinor: AmountMinorSchema,
  totalNetRevenueMinor: AmountMinorSchema,
  totalExpensesMinor: AmountMinorSchema,
  totalNetResultMinor: AmountMinorSchema,
  netMarginBps: z.number().int().nullable(),
  eliminatedInternalTransfersMinor: NonNegativeAmountMinorSchema,
  dre: DreReportDtoSchema,
  contexts: z.array(ConsolidatedContextDetailDtoSchema),
  appliedRates: z.array(AppliedExchangeRateDtoSchema),
  missingExchangeRates: z.array(MissingExchangeRateDtoSchema).optional()
    .default(
      [],
    ),
  warnings: z.array(FinancialWarningSchema).optional().default([]),
});
export type ConsolidatedReportDto = z.infer<typeof ConsolidatedReportDtoSchema>;

// ============================================================================
// 6. Exportações Determinísticas (CSV PT-BR & PDF Snapshot Auditado)
// ============================================================================

export const ExportReportFiltersSchema = z.object({
  contextIds: z.array(UuidSchema).optional(),
  accountIds: z.array(UuidSchema).optional(),
  from: CivilDateSchema.optional(),
  to: CivilDateSchema.optional(),
  fromYearMonth: YearMonthSchema.optional(),
  toYearMonth: YearMonthSchema.optional(),
  asOfDate: CivilDateSchema.optional(),
  granularity: DreGranularitySchema.optional(),
  mode: DreModeSchema.optional(),
  groupBy: CashFlowGroupBySchema.optional(),
  horizonDays: ProjectedCashFlowHorizonSchema.optional(),
  includeOverdueOnDayZero: z.boolean().optional(),
  liquidAccountsOnly: z.boolean().optional(),
  includeReserveProjection: z.boolean().optional(),
  years: z.array(z.number().int().min(2000).max(2100)).optional(),
  targetCurrency: CurrencyCodeSchema.optional(),
  fxMode: FxConsolidationModeSchema.optional(),
  categoryId: UuidSchema.optional(),
  costCenterId: UuidSchema.optional(),
});
export type ExportReportFilters = z.infer<typeof ExportReportFiltersSchema>;

export const ExportCsvRequestSchema = z.object({
  reportType: ReportExportTypeSchema,
  filters: ExportReportFiltersSchema,
});
export type ExportCsvRequest = z.infer<typeof ExportCsvRequestSchema>;

export const ExportPdfSnapshotRequestSchema = z.object({
  reportType: ReportExportTypeSchema,
  filters: ExportReportFiltersSchema,
});
export type ExportPdfSnapshotRequest = z.infer<
  typeof ExportPdfSnapshotRequestSchema
>;

export const PrintReportSnapshotDtoSchema = z.object({
  reportType: ReportExportTypeSchema,
  title: z.string(),
  organizationName: z.string(),
  contextNames: z.array(z.string()),
  currencyCode: CurrencyCodeSchema,
  periodLabel: z.string(),
  generatedAt: IsoTimestampSchema,
  generatedByName: z.string(),
  payload: z.union([
    DreReportDtoSchema,
    RealizedCashFlowDtoSchema,
    ProjectedCashFlowDtoSchema,
    YearOverYearComparisonDtoSchema,
    ConsolidatedReportDtoSchema,
  ]),
});
export type PrintReportSnapshotDto = z.infer<
  typeof PrintReportSnapshotDtoSchema
>;

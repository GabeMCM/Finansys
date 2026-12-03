import { z } from "zod";
import {
  AmountMinorSchema,
  CivilDateSchema,
  CurrencyCodeSchema,
  IsoTimestampSchema,
  NonNegativeAmountMinorSchema,
  PositiveAmountMinorSchema,
  UuidSchema,
} from "./common/primitives.ts";
import { EntryKindSchema, FinancialEntryDtoSchema } from "./ledger.ts";

// ============================================================================
// Enums (Etapa 3)
// ============================================================================

export const RecurrenceEntryKindSchema = z.enum([
  "INCOME",
  "EXPENSE",
  "PLANNED_RESERVE",
]);
export type RecurrenceEntryKind = z.infer<typeof RecurrenceEntryKindSchema>;

export const AccountNatureSchema = z.enum([
  "CONTINUOUS_VARIABLE",
  "FIXED_CONTRACT",
  "ANNUAL_PERIODIC",
  "SEASONAL",
]);
export type AccountNature = z.infer<typeof AccountNatureSchema>;

export const BudgetAccountNatureSchema = z.enum([
  "CONTINUOUS_VARIABLE",
  "FIXED_CONTRACT",
  "ANNUAL_PERIODIC",
  "SEASONAL",
  "NO_HISTORY",
  "LIMITED_COMMITMENT",
]);
export type BudgetAccountNature = z.infer<typeof BudgetAccountNatureSchema>;

export const RecurrenceFrequencySchema = z.enum([
  "DAILY",
  "WEEKLY",
  "BIWEEKLY_14D",
  "SEMI_MONTHLY",
  "MONTHLY",
  "BIMONTHLY",
  "QUARTERLY",
  "SEMIANNUAL",
  "ANNUAL",
  "CUSTOM",
]);
export type RecurrenceFrequency = z.infer<typeof RecurrenceFrequencySchema>;

export const CustomIntervalUnitSchema = z.enum(["DAY", "WEEK", "MONTH"]);
export type CustomIntervalUnit = z.infer<typeof CustomIntervalUnitSchema>;

export const ShortMonthPolicySchema = z.enum([
  "LAST_CALENDAR_DAY",
  "LAST_BUSINESS_DAY",
]);
export type ShortMonthPolicy = z.infer<typeof ShortMonthPolicySchema>;

export const WeekendPolicySchema = z.enum([
  "KEEP",
  "PREVIOUS_FRIDAY",
  "NEXT_MONDAY",
]);
export type WeekendPolicy = z.infer<typeof WeekendPolicySchema>;

export const RecurrenceStatusSchema = z.enum(["ACTIVE", "PAUSED", "ENDED"]);
export type RecurrenceStatus = z.infer<typeof RecurrenceStatusSchema>;

export const OccurrenceEditScopeSchema = z.enum([
  "ONLY_THIS",
  "THIS_AND_FUTURE",
  "ENTIRE_RULE",
]);
export type OccurrenceEditScope = z.infer<typeof OccurrenceEditScopeSchema>;

export const AnnualCycleStatusSchema = z.enum([
  "PLANNING",
  "ACTIVE",
  "CLOSED",
]);
export type AnnualCycleStatus = z.infer<typeof AnnualCycleStatusSchema>;

export const BudgetItemKindSchema = z.enum([
  "INCOME",
  "EXPENSE",
  "PLANNED_RESERVE",
]);
export type BudgetItemKind = z.infer<typeof BudgetItemKindSchema>;

export const BudgetSourceTypeSchema = z.enum([
  "RECURRENCE_SUGGESTION",
  "COMMITMENT_CARRYOVER",
  "MANUAL_BUDGET",
  "PLANNED_RESERVE",
]);
export type BudgetSourceType = z.infer<typeof BudgetSourceTypeSchema>;

export const BudgetReviewStatusSchema = z.enum([
  "PENDING_REVIEW",
  "ACCEPTED",
  "ADJUSTED",
  "EXCLUDED",
  "MANUAL",
]);
export type BudgetReviewStatus = z.infer<typeof BudgetReviewStatusSchema>;

export const CommitmentTypeSchema = z.enum([
  "FINANCING",
  "LOAN",
  "CONSORTIUM",
  "CONTRACT",
  "INSURANCE",
  "DIRECT_INSTALLMENT",
]);
export type CommitmentType = z.infer<typeof CommitmentTypeSchema>;

export const CommitmentDirectionSchema = z.enum(["PAYABLE", "RECEIVABLE"]);
export type CommitmentDirection = z.infer<typeof CommitmentDirectionSchema>;

export const CommitmentStatusSchema = z.enum([
  "ACTIVE",
  "SETTLED",
  "RENEGOTIATED",
  "CANCELLED",
]);
export type CommitmentStatus = z.infer<typeof CommitmentStatusSchema>;

export const SimulationStatusSchema = z.enum([
  "DRAFT",
  "PROMOTED",
  "DISCARDED",
]);
export type SimulationStatus = z.infer<typeof SimulationStatusSchema>;

export const WhatIfAdjustmentTypeSchema = z.enum([
  "ADD_ONE_OFF",
  "ADD_RECURRENCE",
  "MODIFY_RECURRENCE",
  "SUSPEND_RECURRENCE",
  "ADD_COMMITMENT",
  "CATEGORY_DELTA",
  "ADD_PLANNED_RESERVE",
]);
export type WhatIfAdjustmentType = z.infer<typeof WhatIfAdjustmentTypeSchema>;

export const YearMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Expected year-month format YYYY-MM");
export type YearMonth = z.infer<typeof YearMonthSchema>;

// ============================================================================
// Recurrences & Occurrences (RF-022 .. RF-026)
// ============================================================================

export const PendingDeviationDtoSchema = z.object({
  direction: z.enum(["ABOVE", "BELOW"]),
  recentAverageMinor: NonNegativeAmountMinorSchema,
  ruleDefaultAmountMinor: NonNegativeAmountMinorSchema,
  deviationPercentBps: z.number().int(),
  suggestedAmountMinor: NonNegativeAmountMinorSchema,
  sampleCount: z.number().int().min(3),
  effectiveFromDate: CivilDateSchema.nullable(),
  explanation: z.string(),
});
export type PendingDeviationDto = z.infer<typeof PendingDeviationDtoSchema>;

export const RecurrenceRuleDtoSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  contextId: UuidSchema,
  description: z.string(),
  entryKind: RecurrenceEntryKindSchema,
  accountNature: AccountNatureSchema,
  defaultAmountMinor: NonNegativeAmountMinorSchema,
  currencyCode: CurrencyCodeSchema,
  frequency: RecurrenceFrequencySchema,
  customIntervalUnit: CustomIntervalUnitSchema.nullable(),
  customIntervalValue: z.number().int().positive().nullable(),
  nominalDay: z.number().int().min(1).max(31).nullable(),
  semiMonthlySecondDay: z.number().int().min(1).max(31).nullable(),
  weekday: z.number().int().min(0).max(6).nullable(),
  shortMonthPolicy: ShortMonthPolicySchema,
  weekendPolicy: WeekendPolicySchema,
  startDate: CivilDateSchema,
  endDate: CivilDateSchema.nullable(),
  pausedAt: IsoTimestampSchema.nullable(),
  endedAt: CivilDateSchema.nullable(),
  expectedAccountId: UuidSchema.nullable(),
  categoryId: UuidSchema.nullable(),
  subcategoryId: UuidSchema.nullable(),
  costCenterId: UuidSchema.nullable().optional(),
  notes: z.string().nullable(),
  status: RecurrenceStatusSchema,
  deviationDismissedUntil: CivilDateSchema.nullable(),
  pendingDeviation: PendingDeviationDtoSchema.nullable().optional(),
  createdByUserId: UuidSchema,
  createdAt: IsoTimestampSchema,
  updatedAt: IsoTimestampSchema,
});
export type RecurrenceRuleDto = z.infer<typeof RecurrenceRuleDtoSchema>;

export const ListRecurrencesQuerySchema = z.object({
  status: RecurrenceStatusSchema.optional(),
  entryKind: RecurrenceEntryKindSchema.optional(),
});
export type ListRecurrencesQuery = z.infer<typeof ListRecurrencesQuerySchema>;

export const CreateRecurrenceRequestSchema = z
  .object({
    description: z.string().trim().min(1).max(200),
    entryKind: RecurrenceEntryKindSchema,
    accountNature: AccountNatureSchema,
    defaultAmountMinor: NonNegativeAmountMinorSchema,
    currencyCode: CurrencyCodeSchema,
    frequency: RecurrenceFrequencySchema,
    customIntervalUnit: CustomIntervalUnitSchema.nullable().optional(),
    customIntervalValue: z.number().int().min(1).max(366).nullable().optional(),
    nominalDay: z.number().int().min(1).max(31).nullable().optional(),
    semiMonthlySecondDay: z.number().int().min(1).max(31).nullable().optional(),
    weekday: z.number().int().min(0).max(6).nullable().optional(),
    shortMonthPolicy: ShortMonthPolicySchema.optional().default(
      "LAST_CALENDAR_DAY",
    ),
    weekendPolicy: WeekendPolicySchema.optional().default("KEEP"),
    startDate: CivilDateSchema,
    endDate: CivilDateSchema.nullable().optional(),
    expectedAccountId: UuidSchema.nullable().optional(),
    categoryId: UuidSchema.nullable().optional(),
    subcategoryId: UuidSchema.nullable().optional(),
    costCenterId: UuidSchema.nullable().optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
    generateForActiveCycles: z.boolean().optional().default(true),
  })
  .refine(
    (d) => d.entryKind === "PLANNED_RESERVE" || Boolean(d.categoryId),
    {
      message:
        "Categoria é obrigatória para recorrências de receita ou despesa.",
      path: ["categoryId"],
    },
  )
  .refine(
    (d) => !d.endDate || d.endDate >= d.startDate,
    {
      message: "Data final não pode ser anterior à data inicial.",
      path: ["endDate"],
    },
  )
  .refine(
    (d) =>
      d.frequency !== "CUSTOM" ||
      (Boolean(d.customIntervalUnit) && Boolean(d.customIntervalValue)),
    {
      message:
        "Frequência personalizada exige unidade (dia/semana/mês) e intervalo >= 1.",
      path: ["customIntervalValue"],
    },
  );
export type CreateRecurrenceRequest = z.infer<
  typeof CreateRecurrenceRequestSchema
>;

export const UpdateRecurrenceRequestSchema = z.object({
  description: z.string().trim().min(1).max(200).optional(),
  accountNature: AccountNatureSchema.optional(),
  defaultAmountMinor: NonNegativeAmountMinorSchema.optional(),
  expectedAccountId: UuidSchema.nullable().optional(),
  categoryId: UuidSchema.optional(),
  subcategoryId: UuidSchema.nullable().optional(),
  costCenterId: UuidSchema.nullable().optional(),
  shortMonthPolicy: ShortMonthPolicySchema.optional(),
  weekendPolicy: WeekendPolicySchema.optional(),
  endDate: CivilDateSchema.nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  overwriteFutureManualOverrides: z.boolean().optional().default(false),
});
export type UpdateRecurrenceRequest = z.infer<
  typeof UpdateRecurrenceRequestSchema
>;

export const PauseRecurrenceRequestSchema = z.object({
  cancelFutureOpen: z.boolean().optional().default(false),
});
export type PauseRecurrenceRequest = z.infer<
  typeof PauseRecurrenceRequestSchema
>;

export const EndRecurrenceRequestSchema = z.object({
  endDate: CivilDateSchema,
  cancelAfterEndDate: z.boolean().optional().default(true),
});
export type EndRecurrenceRequest = z.infer<typeof EndRecurrenceRequestSchema>;

export const GenerateOccurrencesRequestSchema = z.object({
  fromDate: CivilDateSchema.optional(),
  toDate: CivilDateSchema.optional(),
});
export type GenerateOccurrencesRequest = z.infer<
  typeof GenerateOccurrencesRequestSchema
>;

export const GenerateOccurrencesResponseSchema = z.object({
  generatedCount: z.number().int().nonnegative(),
  skippedExistingCount: z.number().int().nonnegative(),
});
export type GenerateOccurrencesResponse = z.infer<
  typeof GenerateOccurrencesResponseSchema
>;

export const EditOccurrenceInScopeRequestSchema = z.object({
  scope: OccurrenceEditScopeSchema,
  overwriteFutureManualOverrides: z.boolean().optional().default(false),
  description: z.string().trim().min(1).max(200).optional(),
  plannedAmountMinor: NonNegativeAmountMinorSchema.optional(),
  dueDate: CivilDateSchema.optional(),
  categoryId: UuidSchema.optional(),
  subcategoryId: UuidSchema.nullable().optional(),
  expectedAccountId: UuidSchema.nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  closedCycleOverrideReason: z.string().trim().min(5).max(500).optional(),
});
export type EditOccurrenceInScopeRequest = z.infer<
  typeof EditOccurrenceInScopeRequestSchema
>;

export const EditOccurrenceInScopeResponseSchema = z.object({
  entry: FinancialEntryDtoSchema,
  updatedCount: z.number().int().nonnegative(),
  skippedManualOverridesCount: z.number().int().nonnegative(),
  updatedRule: RecurrenceRuleDtoSchema,
});
export type EditOccurrenceInScopeResponse = z.infer<
  typeof EditOccurrenceInScopeResponseSchema
>;

export const ApplyDeviationSuggestionRequestSchema = z.object({
  newAmountMinor: PositiveAmountMinorSchema,
  effectiveFromDate: CivilDateSchema.optional(),
  overwriteFutureManualOverrides: z.boolean().optional().default(false),
});
export type ApplyDeviationSuggestionRequest = z.infer<
  typeof ApplyDeviationSuggestionRequestSchema
>;

export const DismissDeviationRequestSchema = z.object({
  dismissUntilDate: CivilDateSchema,
});
export type DismissDeviationRequest = z.infer<
  typeof DismissDeviationRequestSchema
>;

export const PromoteWindowRequestSchema = z.object({
  asOfDate: CivilDateSchema.optional(),
});
export type PromoteWindowRequest = z.infer<typeof PromoteWindowRequestSchema>;

export const RecurrenceDetailDtoSchema = z.object({
  rule: RecurrenceRuleDtoSchema,
  occurrences: z.array(FinancialEntryDtoSchema),
  pendingDeviation: PendingDeviationDtoSchema.nullable(),
});
export type RecurrenceDetailDto = z.infer<typeof RecurrenceDetailDtoSchema>;

// ============================================================================
// Annual Cycles & Closure Review (RF-027 .. RF-031)
// ============================================================================

export const AnnualCycleMonthSummaryDtoSchema = z.object({
  monthNumber: z.number().int().min(1).max(12),
  yearMonth: YearMonthSchema,
  plannedIncomeMinor: NonNegativeAmountMinorSchema,
  realizedIncomeMinor: NonNegativeAmountMinorSchema,
  plannedExpenseMinor: NonNegativeAmountMinorSchema,
  realizedExpenseMinor: NonNegativeAmountMinorSchema,
  plannedReserveMinor: NonNegativeAmountMinorSchema,
  projectedResultMinor: AmountMinorSchema,
  realizedResultMinor: AmountMinorSchema,
});
export type AnnualCycleMonthSummaryDto = z.infer<
  typeof AnnualCycleMonthSummaryDtoSchema
>;

export const AnnualCycleDtoSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  contextId: UuidSchema,
  year: z.number().int().min(2000).max(2100),
  startDate: CivilDateSchema,
  endDate: CivilDateSchema,
  status: AnnualCycleStatusSchema,
  closedAt: IsoTimestampSchema.nullable(),
  closedByUserId: UuidSchema.nullable(),
  hasPostCloseAdjustments: z.boolean(),
  plannedIncomeMinor: NonNegativeAmountMinorSchema.optional(),
  realizedIncomeMinor: NonNegativeAmountMinorSchema.optional(),
  plannedExpenseMinor: NonNegativeAmountMinorSchema.optional(),
  realizedExpenseMinor: NonNegativeAmountMinorSchema.optional(),
  createdByUserId: UuidSchema,
  createdAt: IsoTimestampSchema,
  updatedAt: IsoTimestampSchema,
});
export type AnnualCycleDto = z.infer<typeof AnnualCycleDtoSchema>;

export const AnnualCycleDetailDtoSchema = z.object({
  cycle: AnnualCycleDtoSchema,
  months: z.array(AnnualCycleMonthSummaryDtoSchema),
  closureSnapshot: z.record(z.unknown()).nullable(),
  postCloseEntriesCount: z.number().int().nonnegative(),
});
export type AnnualCycleDetailDto = z.infer<typeof AnnualCycleDetailDtoSchema>;

export const CreateAnnualCycleRequestSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  status: z.enum(["ACTIVE", "PLANNING"]).optional().default("ACTIVE"),
  seedFromActiveRules: z.boolean().optional().default(true),
});
export type CreateAnnualCycleRequest = z.infer<
  typeof CreateAnnualCycleRequestSchema
>;

export const PrepareClosureRequestSchema = z.object({
  includeReserveSuggestions: z.boolean().optional().default(true),
});
export type PrepareClosureRequest = z.infer<typeof PrepareClosureRequestSchema>;

export const AnnualBudgetItemMonthDtoSchema = z.object({
  id: UuidSchema,
  monthNumber: z.number().int().min(1).max(12),
  suggestedAmountMinor: NonNegativeAmountMinorSchema,
  confirmedAmountMinor: NonNegativeAmountMinorSchema,
});
export type AnnualBudgetItemMonthDto = z.infer<
  typeof AnnualBudgetItemMonthDtoSchema
>;

export const AnnualBudgetItemDtoSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  contextId: UuidSchema,
  annualCycleId: UuidSchema,
  itemKind: BudgetItemKindSchema,
  sourceType: BudgetSourceTypeSchema,
  recurrenceRuleId: UuidSchema.nullable(),
  commitmentId: UuidSchema.nullable(),
  reserveId: UuidSchema.nullable().optional(),
  categoryId: UuidSchema.nullable(),
  subcategoryId: UuidSchema.nullable(),
  label: z.string(),
  accountNature: BudgetAccountNatureSchema,
  currencyCode: CurrencyCodeSchema,
  previousCycleProjectedMinor: NonNegativeAmountMinorSchema,
  previousCycleRealizedMinor: NonNegativeAmountMinorSchema,
  previousCycleMonthlyAvgMinor: NonNegativeAmountMinorSchema,
  previousCycleOccurrencesCount: z.number().int().nonnegative(),
  suggestionReasonCode: z.string(),
  suggestionExplanation: z.string(),
  adjustmentJustification: z.string().nullable(),
  reviewStatus: BudgetReviewStatusSchema,
  months: z.array(AnnualBudgetItemMonthDtoSchema),
});
export type AnnualBudgetItemDto = z.infer<typeof AnnualBudgetItemDtoSchema>;

export const AnnualCycleReviewDtoSchema = z.object({
  closingCycle: AnnualCycleDtoSchema,
  nextCycle: AnnualCycleDtoSchema,
  openObligations: z.array(FinancialEntryDtoSchema),
  items: z.array(AnnualBudgetItemDtoSchema),
  summary: z.object({
    projectedIncomeMinor: NonNegativeAmountMinorSchema,
    projectedExpenseMinor: NonNegativeAmountMinorSchema,
    carryoverCommitmentsMinor: NonNegativeAmountMinorSchema,
    plannedReservesMinor: NonNegativeAmountMinorSchema,
    projectedAnnualResultMinor: AmountMinorSchema,
  }),
});
export type AnnualCycleReviewDto = z.infer<typeof AnnualCycleReviewDtoSchema>;

export const UpdateBudgetItemRequestSchema = z.object({
  reviewStatus: z.enum(["ACCEPTED", "ADJUSTED", "EXCLUDED"]),
  confirmedMonthlyMinor: z.array(NonNegativeAmountMinorSchema).length(12),
  adjustmentJustification: z.string().trim().max(500).nullable().optional(),
});
export type UpdateBudgetItemRequest = z.infer<
  typeof UpdateBudgetItemRequestSchema
>;

export const CreateManualBudgetItemRequestSchema = z.object({
  itemKind: BudgetItemKindSchema,
  label: z.string().trim().min(1).max(200),
  categoryId: UuidSchema.nullable().optional(),
  subcategoryId: UuidSchema.nullable().optional(),
  currencyCode: CurrencyCodeSchema,
  confirmedMonthlyMinor: z.array(NonNegativeAmountMinorSchema).length(12),
  adjustmentJustification: z.string().trim().max(500).nullable().optional(),
});
export type CreateManualBudgetItemRequest = z.infer<
  typeof CreateManualBudgetItemRequestSchema
>;

export const ConfirmCloseCycleRequestSchema = z.object({
  openObligationsPolicy: z.enum(["KEEP_OPEN"]).optional().default("KEEP_OPEN"),
});
export type ConfirmCloseCycleRequest = z.infer<
  typeof ConfirmCloseCycleRequestSchema
>;

export const ConfirmCloseCycleResponseSchema = z.object({
  closedCycle: AnnualCycleDtoSchema,
  activeNextCycle: AnnualCycleDtoSchema,
  generatedEntriesCount: z.number().int().nonnegative(),
  linkedCommitmentsCount: z.number().int().nonnegative(),
});
export type ConfirmCloseCycleResponse = z.infer<
  typeof ConfirmCloseCycleResponseSchema
>;

// ============================================================================
// Limited Commitments (RF-032, RF-033)
// ============================================================================

export const FinancialCommitmentDtoSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  contextId: UuidSchema,
  name: z.string(),
  commitmentType: CommitmentTypeSchema,
  direction: CommitmentDirectionSchema,
  currencyCode: CurrencyCodeSchema,
  totalAmountMinor: PositiveAmountMinorSchema,
  installmentsCount: z.number().int().min(1).max(600),
  defaultInstallmentMinor: PositiveAmountMinorSchema,
  frequency: RecurrenceFrequencySchema,
  customIntervalUnit: CustomIntervalUnitSchema.nullable(),
  customIntervalValue: z.number().int().positive().nullable(),
  nominalDay: z.number().int().min(1).max(31),
  shortMonthPolicy: ShortMonthPolicySchema,
  weekendPolicy: WeekendPolicySchema,
  startDate: CivilDateSchema,
  endDate: CivilDateSchema,
  expectedAccountId: UuidSchema.nullable(),
  categoryId: UuidSchema,
  subcategoryId: UuidSchema.nullable(),
  costCenterId: UuidSchema.nullable().optional(),
  scheduleVersion: z.number().int().positive(),
  status: CommitmentStatusSchema,
  notes: z.string().nullable(),
  paidInstallmentsCount: z.number().int().nonnegative().optional(),
  openInstallmentsCount: z.number().int().nonnegative().optional(),
  remainingAmountMinor: NonNegativeAmountMinorSchema.optional(),
  createdByUserId: UuidSchema,
  createdAt: IsoTimestampSchema,
  updatedAt: IsoTimestampSchema,
});
export type FinancialCommitmentDto = z.infer<
  typeof FinancialCommitmentDtoSchema
>;

export const CommitmentDetailDtoSchema = z.object({
  commitment: FinancialCommitmentDtoSchema,
  installments: z.array(FinancialEntryDtoSchema),
});
export type CommitmentDetailDto = z.infer<typeof CommitmentDetailDtoSchema>;

export const CreateCommitmentRequestSchema = z.object({
  name: z.string().trim().min(1).max(200),
  commitmentType: CommitmentTypeSchema,
  direction: CommitmentDirectionSchema,
  currencyCode: CurrencyCodeSchema,
  totalAmountMinor: PositiveAmountMinorSchema,
  installmentsCount: z.number().int().min(1).max(600),
  frequency: z
    .enum([
      "MONTHLY",
      "BIWEEKLY_14D",
      "SEMI_MONTHLY",
      "BIMONTHLY",
      "QUARTERLY",
      "SEMIANNUAL",
      "ANNUAL",
      "CUSTOM",
    ])
    .optional()
    .default("MONTHLY"),
  customIntervalUnit: CustomIntervalUnitSchema.nullable().optional(),
  customIntervalValue: z.number().int().min(1).max(366).nullable().optional(),
  nominalDay: z.number().int().min(1).max(31),
  shortMonthPolicy: ShortMonthPolicySchema.optional().default(
    "LAST_CALENDAR_DAY",
  ),
  weekendPolicy: WeekendPolicySchema.optional().default("KEEP"),
  startDate: CivilDateSchema,
  expectedAccountId: UuidSchema.nullable().optional(),
  categoryId: UuidSchema,
  subcategoryId: UuidSchema.nullable().optional(),
  costCenterId: UuidSchema.nullable().optional(),
  customInstallmentsMinor: z.array(PositiveAmountMinorSchema).optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});
export type CreateCommitmentRequest = z.infer<
  typeof CreateCommitmentRequestSchema
>;

export const AnticipateInstallmentsRequestSchema = z.object({
  installmentEntryIds: z.array(UuidSchema).min(1),
  accountId: UuidSchema,
  settlementDate: CivilDateSchema,
  customAmountsMinor: z.record(UuidSchema, PositiveAmountMinorSchema)
    .optional(),
  discountReason: z.string().trim().max(500).optional(),
  closedCycleOverrideReason: z.string().trim().min(5).max(500).optional(),
});
export type AnticipateInstallmentsRequest = z.infer<
  typeof AnticipateInstallmentsRequestSchema
>;

export const EarlyPayoffCommitmentRequestSchema = z.object({
  accountId: UuidSchema,
  payoffAmountMinor: PositiveAmountMinorSchema,
  settlementDate: CivilDateSchema,
  reason: z.string().trim().min(3).max(500),
  closedCycleOverrideReason: z.string().trim().min(5).max(500).optional(),
});
export type EarlyPayoffCommitmentRequest = z.infer<
  typeof EarlyPayoffCommitmentRequestSchema
>;

export const RenegotiateCommitmentRequestSchema = z.object({
  newTotalRemainingMinor: PositiveAmountMinorSchema,
  newInstallmentsCount: z.number().int().min(1).max(600),
  frequency: z
    .enum([
      "MONTHLY",
      "BIWEEKLY_14D",
      "SEMI_MONTHLY",
      "BIMONTHLY",
      "QUARTERLY",
      "SEMIANNUAL",
      "ANNUAL",
      "CUSTOM",
    ])
    .optional()
    .default("MONTHLY"),
  customIntervalUnit: CustomIntervalUnitSchema.nullable().optional(),
  customIntervalValue: z.number().int().min(1).max(366).nullable().optional(),
  nominalDay: z.number().int().min(1).max(31),
  startDate: CivilDateSchema,
  shortMonthPolicy: ShortMonthPolicySchema.optional().default(
    "LAST_CALENDAR_DAY",
  ),
  weekendPolicy: WeekendPolicySchema.optional().default("KEEP"),
  reason: z.string().trim().min(3).max(500),
  customInstallmentsMinor: z.array(PositiveAmountMinorSchema).optional(),
  closedCycleOverrideReason: z.string().trim().min(5).max(500).optional(),
});
export type RenegotiateCommitmentRequest = z.infer<
  typeof RenegotiateCommitmentRequestSchema
>;

export const CancelCommitmentRequestSchema = z.object({
  reason: z.string().trim().min(3).max(500),
  closedCycleOverrideReason: z.string().trim().min(5).max(500).optional(),
});
export type CancelCommitmentRequest = z.infer<
  typeof CancelCommitmentRequestSchema
>;

// ============================================================================
// Projections & What-If Simulations (RF-034, RF-035)
// ============================================================================

export const ProjectionsQuerySchema = z.object({
  from: YearMonthSchema,
  to: YearMonthSchema,
});
export type ProjectionsQuery = z.infer<typeof ProjectionsQuerySchema>;

export const MonthlyProjectionPointDtoSchema = z.object({
  yearMonth: YearMonthSchema,
  openingBalanceMinor: AmountMinorSchema,
  realizedIncomeMinor: NonNegativeAmountMinorSchema,
  committedIncomeMinor: NonNegativeAmountMinorSchema,
  plannedIncomeMinor: NonNegativeAmountMinorSchema,
  realizedExpenseMinor: NonNegativeAmountMinorSchema,
  committedExpenseMinor: NonNegativeAmountMinorSchema,
  plannedExpenseMinor: NonNegativeAmountMinorSchema,
  commitmentsExpenseMinor: NonNegativeAmountMinorSchema,
  commitmentsIncomeMinor: NonNegativeAmountMinorSchema,
  plannedReservesMinor: NonNegativeAmountMinorSchema,
  projectedResultMinor: AmountMinorSchema,
  closingBalanceMinor: AmountMinorSchema,
  freeBalanceMinor: AmountMinorSchema,
  isNegativeBalance: z.boolean(),
});
export type MonthlyProjectionPointDto = z.infer<
  typeof MonthlyProjectionPointDtoSchema
>;

export const PlanningProjectionsDtoSchema = z.object({
  contextId: UuidSchema,
  currencyCode: CurrencyCodeSchema,
  from: YearMonthSchema,
  to: YearMonthSchema,
  currentBankBalanceMinor: AmountMinorSchema,
  months: z.array(MonthlyProjectionPointDtoSchema),
});
export type PlanningProjectionsDto = z.infer<
  typeof PlanningProjectionsDtoSchema
>;

export const WhatIfAdjustmentDtoSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  contextId: UuidSchema,
  simulationId: UuidSchema,
  adjustmentType: WhatIfAdjustmentTypeSchema,
  label: z.string(),
  entryKind: EntryKindSchema.nullable(),
  targetRecurrenceRuleId: UuidSchema.nullable(),
  targetCategoryId: UuidSchema.nullable(),
  amountMinor: AmountMinorSchema.nullable(),
  deltaPercentBps: z.number().int().nullable(),
  currencyCode: CurrencyCodeSchema,
  installmentsCount: z.number().int().positive().nullable(),
  startYearMonth: YearMonthSchema,
  endYearMonth: YearMonthSchema.nullable(),
  payload: z.record(z.unknown()),
  createdAt: IsoTimestampSchema,
  updatedAt: IsoTimestampSchema,
});
export type WhatIfAdjustmentDto = z.infer<typeof WhatIfAdjustmentDtoSchema>;

export const WhatIfSimulationDtoSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  contextId: UuidSchema,
  baseAnnualCycleId: UuidSchema,
  name: z.string(),
  description: z.string().nullable(),
  status: SimulationStatusSchema,
  promotedAt: IsoTimestampSchema.nullable(),
  promotedByUserId: UuidSchema.nullable(),
  createdByUserId: UuidSchema,
  createdAt: IsoTimestampSchema,
  updatedAt: IsoTimestampSchema,
});
export type WhatIfSimulationDto = z.infer<typeof WhatIfSimulationDtoSchema>;

export const SimulationMonthlyComparisonDtoSchema = z.object({
  yearMonth: YearMonthSchema,
  officialClosingBalanceMinor: AmountMinorSchema,
  simulatedClosingBalanceMinor: AmountMinorSchema,
  officialResultMinor: AmountMinorSchema,
  simulatedResultMinor: AmountMinorSchema,
  deltaMinor: AmountMinorSchema,
  isSimulatedNegative: z.boolean(),
});
export type SimulationMonthlyComparisonDto = z.infer<
  typeof SimulationMonthlyComparisonDtoSchema
>;

export const SimulationComparisonDtoSchema = z.object({
  simulation: WhatIfSimulationDtoSchema,
  adjustments: z.array(WhatIfAdjustmentDtoSchema),
  official: PlanningProjectionsDtoSchema,
  simulated: PlanningProjectionsDtoSchema,
  comparison: z.array(SimulationMonthlyComparisonDtoSchema),
  annualNetDeltaMinor: AmountMinorSchema,
});
export type SimulationComparisonDto = z.infer<
  typeof SimulationComparisonDtoSchema
>;

export const CreateSimulationRequestSchema = z.object({
  baseAnnualCycleId: UuidSchema,
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).nullable().optional(),
});
export type CreateSimulationRequest = z.infer<
  typeof CreateSimulationRequestSchema
>;

export const AddSimulationAdjustmentRequestSchema = z.object({
  adjustmentType: WhatIfAdjustmentTypeSchema,
  label: z.string().trim().min(1).max(200),
  entryKind: EntryKindSchema.nullable().optional(),
  targetRecurrenceRuleId: UuidSchema.nullable().optional(),
  targetCategoryId: UuidSchema.nullable().optional(),
  amountMinor: AmountMinorSchema.nullable().optional(),
  deltaPercentBps: z.number().int().min(-10000).max(50000).nullable()
    .optional(),
  currencyCode: CurrencyCodeSchema,
  installmentsCount: z.number().int().min(1).max(600).nullable().optional(),
  startYearMonth: YearMonthSchema,
  endYearMonth: YearMonthSchema.nullable().optional(),
  payload: z.record(z.unknown()).optional().default({}),
});
export type AddSimulationAdjustmentRequest = z.infer<
  typeof AddSimulationAdjustmentRequestSchema
>;

export const PromoteSimulationPreviewDtoSchema = z.object({
  simulationId: UuidSchema,
  actions: z.array(
    z.object({
      adjustmentId: UuidSchema,
      adjustmentType: WhatIfAdjustmentTypeSchema,
      summary: z.string(),
    }),
  ),
});
export type PromoteSimulationPreviewDto = z.infer<
  typeof PromoteSimulationPreviewDtoSchema
>;

export const PromoteSimulationRequestSchema = z.object({
  confirm: z.literal(true),
});
export type PromoteSimulationRequest = z.infer<
  typeof PromoteSimulationRequestSchema
>;

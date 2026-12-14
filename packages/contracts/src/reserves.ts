import { z } from "zod";
import { CommittedHorizonModeSchema } from "./auth.ts";
import {
  FinancialWarningSchema,
  MissingExchangeRateDtoSchema,
  MissingExchangeRateScopeSchema,
} from "./common/envelope.ts";
import {
  PaginationMetaSchema,
  PaginationQuerySchema,
} from "./common/pagination.ts";
import {
  AmountMinorSchema,
  CivilDateSchema,
  CurrencyCodeSchema,
  ExchangeRateStringSchema,
  IsoTimestampSchema,
  NonNegativeAmountMinorSchema,
  PositiveAmountMinorSchema,
  UuidSchema,
} from "./common/primitives.ts";
import {
  FinancialEntryDtoSchema,
  LedgerMovementDtoSchema,
  SettlementModeSchema,
  TransferDtoSchema,
} from "./ledger.ts";
import {
  CustomIntervalUnitSchema,
  ShortMonthPolicySchema,
  WeekendPolicySchema,
  YearMonthSchema,
} from "./planning.ts";

// ============================================================================
// Enums (Etapa 4)
// ============================================================================

export const ReserveStatusSchema = z.enum([
  "ACTIVE",
  "COMPLETED",
  "CANCELLED",
]);
export type ReserveStatus = z.infer<typeof ReserveStatusSchema>;

export const ReserveMovementTypeSchema = z.enum([
  "CONTRIBUTION",
  "RETURN_TO_FREE",
  "EXPENSE_UTILIZATION",
  "INVOICE_UTILIZATION",
  "REVERSAL",
]);
export type ReserveMovementType = z.infer<typeof ReserveMovementTypeSchema>;

export const ReserveMovementDirectionSchema = z.enum(["IN", "OUT"]);
export type ReserveMovementDirection = z.infer<
  typeof ReserveMovementDirectionSchema
>;

export const ReserveContributionModeSchema = z.enum(["VIRTUAL", "TRANSFER"]);
export type ReserveContributionMode = z.infer<
  typeof ReserveContributionModeSchema
>;

export const ReserveScheduleFrequencySchema = z.enum([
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
export type ReserveScheduleFrequency = z.infer<
  typeof ReserveScheduleFrequencySchema
>;

export const ReserveScheduleStatusSchema = z.enum([
  "ACTIVE",
  "PAUSED",
  "ENDED",
]);
export type ReserveScheduleStatus = z.infer<typeof ReserveScheduleStatusSchema>;

export const RemainingBalanceActionSchema = z.enum([
  "REQUIRE_ZERO",
  "RETURN_TO_FREE",
]);
export type RemainingBalanceAction = z.infer<
  typeof RemainingBalanceActionSchema
>;

// ============================================================================
// Schedules & Reserves DTOs
// ============================================================================

export const ReserveScheduleDtoSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  contextId: UuidSchema,
  reserveId: UuidSchema,
  plannedAmountMinor: PositiveAmountMinorSchema,
  currencyCode: CurrencyCodeSchema,
  frequency: ReserveScheduleFrequencySchema,
  customIntervalUnit: CustomIntervalUnitSchema.nullable(),
  customIntervalValue: z.number().int().positive().nullable(),
  nominalDay: z.number().int().min(1).max(31),
  semiMonthlySecondDay: z.number().int().min(1).max(31).nullable(),
  shortMonthPolicy: ShortMonthPolicySchema,
  weekendPolicy: WeekendPolicySchema,
  startDate: CivilDateSchema,
  endDate: CivilDateSchema.nullable(),
  suggestedSourceAccountId: UuidSchema.nullable(),
  suggestedSourcePaymentMethodId: UuidSchema.nullable().optional(),
  defaultContributionMode: ReserveContributionModeSchema,
  status: ReserveScheduleStatusSchema,
  skippedOccurrenceKeys: z.array(z.string()),
  createdByUserId: UuidSchema,
  createdAt: IsoTimestampSchema,
  updatedAt: IsoTimestampSchema,
});
export type ReserveScheduleDto = z.infer<typeof ReserveScheduleDtoSchema>;

export const ReserveDtoSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  contextId: UuidSchema,
  linkedAccountId: UuidSchema.nullable(),
  linkedAccountName: z.string().nullable().optional(),
  linkedAccountIsLiquid: z.boolean().nullable().optional(),
  name: z.string(),
  description: z.string().nullable(),
  currencyCode: CurrencyCodeSchema,
  targetAmountMinor: PositiveAmountMinorSchema.nullable(),
  targetDate: CivilDateSchema.nullable(),
  plannedMonthlyContributionMinor: NonNegativeAmountMinorSchema.nullable(),
  accumulatedBalanceMinor: NonNegativeAmountMinorSchema,
  suggestedMonthlyContributionMinor: NonNegativeAmountMinorSchema.nullable(),
  progressPercentBps: z.number().int().nonnegative().nullable(),
  status: ReserveStatusSchema,
  completedAt: IsoTimestampSchema.nullable(),
  cancelledAt: IsoTimestampSchema.nullable(),
  cancellationReason: z.string().nullable(),
  activeSchedule: ReserveScheduleDtoSchema.nullable().optional(),
  createdByUserId: UuidSchema,
  createdAt: IsoTimestampSchema,
  updatedAt: IsoTimestampSchema,
});
export type ReserveDto = z.infer<typeof ReserveDtoSchema>;

export const ReserveMovementDtoSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  contextId: UuidSchema,
  reserveId: UuidSchema,
  movementType: ReserveMovementTypeSchema,
  direction: ReserveMovementDirectionSchema,
  amountMinor: PositiveAmountMinorSchema,
  currencyCode: CurrencyCodeSchema,
  movementDate: CivilDateSchema,
  notes: z.string().nullable(),
  linkedTransferId: UuidSchema.nullable(),
  linkedEntryId: UuidSchema.nullable(),
  linkedLedgerMovementId: UuidSchema.nullable(),
  linkedCreditCardPaymentId: UuidSchema.nullable().optional(),
  linkedEntryDescription: z.string().nullable().optional(),
  linkedTransferDescription: z.string().nullable().optional(),
  reserveScheduleId: UuidSchema.nullable(),
  scheduleOccurrenceKey: z.string().nullable(),
  appliedExchangeRate: ExchangeRateStringSchema,
  reversesMovementId: UuidSchema.nullable(),
  reversedByMovementId: UuidSchema.nullable(),
  paymentMethodId: UuidSchema.nullable().optional(),
  paymentMethodName: z.string().nullable().optional(),
  createdByUserId: UuidSchema,
  createdAt: IsoTimestampSchema,
});
export type ReserveMovementDto = z.infer<typeof ReserveMovementDtoSchema>;

// ============================================================================
// Four Balances & Coverage Summary DTOs (RF-039, RF-040)
// ============================================================================

export const CurrencyBreakdownDtoSchema = z.object({
  currencyCode: CurrencyCodeSchema,
  amountMinor: AmountMinorSchema,
});
export type CurrencyBreakdownDto = z.infer<typeof CurrencyBreakdownDtoSchema>;

export const UnconvertedItemDtoSchema = z.object({
  scope: MissingExchangeRateScopeSchema,
  entityId: UuidSchema.nullable().optional(),
  name: z.string(),
  currencyCode: CurrencyCodeSchema,
  amountOriginalMinor: AmountMinorSchema,
  referenceDate: CivilDateSchema,
});
export type UnconvertedItemDto = z.infer<typeof UnconvertedItemDtoSchema>;

export const AccountCoverageDtoSchema = z.object({
  accountId: UuidSchema,
  accountName: z.string(),
  currencyCode: CurrencyCodeSchema,
  isLiquid: z.boolean(),
  bankBalanceMinor: AmountMinorSchema,
  linkedReservedMinor: NonNegativeAmountMinorSchema,
  isUncovered: z.boolean(),
  deficitMinor: NonNegativeAmountMinorSchema,
});
export type AccountCoverageDto = z.infer<typeof AccountCoverageDtoSchema>;

export const ContextFourBalancesSummaryDtoSchema = z.object({
  contextId: UuidSchema,
  contextName: z.string().optional(),
  currencyCode: CurrencyCodeSchema,
  asOfDate: CivilDateSchema,
  horizonMode: CommittedHorizonModeSchema,
  horizonEndDate: CivilDateSchema,
  bankBalanceMinor: AmountMinorSchema,
  liquidBankBalanceMinor: AmountMinorSchema,
  illiquidBankBalanceMinor: AmountMinorSchema,
  reservedBalanceMinor: NonNegativeAmountMinorSchema,
  globalReservedMinor: NonNegativeAmountMinorSchema,
  linkedLiquidReservedMinor: NonNegativeAmountMinorSchema,
  linkedIlliquidReservedMinor: NonNegativeAmountMinorSchema,
  committedBalanceMinor: NonNegativeAmountMinorSchema,
  committedCount: z.number().int().nonnegative(),
  freeBalanceMinor: AmountMinorSchema,
  activeAccountsCount: z.number().int().nonnegative(),
  activeReservesCount: z.number().int().nonnegative(),
  currencyBreakdowns: z.array(CurrencyBreakdownDtoSchema),
  accountsCoverage: z.array(AccountCoverageDtoSchema),
  reservesSummary: z.array(
    z.object({
      id: UuidSchema,
      name: z.string(),
      currencyCode: CurrencyCodeSchema,
      linkedAccountId: UuidSchema.nullable(),
      accumulatedBalanceMinor: NonNegativeAmountMinorSchema,
      convertedBalanceMinor: NonNegativeAmountMinorSchema,
      targetAmountMinor: PositiveAmountMinorSchema.nullable(),
    }),
  ),
  unconvertedItems: z.array(UnconvertedItemDtoSchema).optional().default([]),
  missingExchangeRates: z.array(MissingExchangeRateDtoSchema).optional()
    .default(
      [],
    ),
  activeWarnings: z.array(FinancialWarningSchema),
});
export type ContextFourBalancesSummaryDto = z.infer<
  typeof ContextFourBalancesSummaryDtoSchema
>;

export const ConsolidatedFourBalancesSummaryDtoSchema = z.object({
  targetCurrencyCode: CurrencyCodeSchema,
  asOfDate: CivilDateSchema,
  bankBalanceMinor: AmountMinorSchema,
  liquidBankBalanceMinor: AmountMinorSchema,
  illiquidBankBalanceMinor: AmountMinorSchema,
  reservedBalanceMinor: NonNegativeAmountMinorSchema,
  committedBalanceMinor: NonNegativeAmountMinorSchema,
  freeBalanceMinor: AmountMinorSchema,
  contexts: z.array(ContextFourBalancesSummaryDtoSchema),
  unconvertedItems: z.array(UnconvertedItemDtoSchema).optional().default([]),
  missingExchangeRates: z.array(MissingExchangeRateDtoSchema).optional()
    .default(
      [],
    ),
  activeWarnings: z.array(FinancialWarningSchema),
});
export type ConsolidatedFourBalancesSummaryDto = z.infer<
  typeof ConsolidatedFourBalancesSummaryDtoSchema
>;

export const BalancesSummaryQuerySchema = z.object({
  targetCurrency: CurrencyCodeSchema.optional(),
  asOfDate: CivilDateSchema.optional(),
});
export type BalancesSummaryQuery = z.infer<typeof BalancesSummaryQuerySchema>;

export const ConsolidatedBalancesSummaryQuerySchema = z.object({
  contextIds: z.string().trim().optional(),
  targetCurrency: CurrencyCodeSchema.optional(),
  asOfDate: CivilDateSchema.optional(),
});
export type ConsolidatedBalancesSummaryQuery = z.infer<
  typeof ConsolidatedBalancesSummaryQuerySchema
>;

// ============================================================================
// Reserve CRUD & Lifecycle Requests
// ============================================================================

export const ListReservesQuerySchema = z.object({
  status: ReserveStatusSchema.optional(),
  linkedAccountId: UuidSchema.optional(),
});
export type ListReservesQuery = z.infer<typeof ListReservesQuerySchema>;

export const InitialReserveContributionSchema = z
  .object({
    mode: ReserveContributionModeSchema,
    amountMinor: PositiveAmountMinorSchema,
    movementDate: CivilDateSchema,
    sourceAccountId: UuidSchema.optional(),
    targetAccountId: UuidSchema.optional(),
    paymentMethodId: UuidSchema.nullable().optional(),
    exchangeRate: ExchangeRateStringSchema.optional(),
    isCustomRate: z.boolean().optional().default(false),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .refine(
    (d) => d.mode !== "TRANSFER" || Boolean(d.sourceAccountId),
    {
      message: "Conta de origem é obrigatória para aporte com transferência.",
      path: ["sourceAccountId"],
    },
  );
export type InitialReserveContribution = z.infer<
  typeof InitialReserveContributionSchema
>;

export const CreateReserveRequestSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).nullable().optional(),
  linkedAccountId: UuidSchema.nullable().optional(),
  currencyCode: CurrencyCodeSchema.optional(),
  targetAmountMinor: PositiveAmountMinorSchema.nullable().optional(),
  targetDate: CivilDateSchema.nullable().optional(),
  plannedMonthlyContributionMinor: NonNegativeAmountMinorSchema
    .nullable()
    .optional(),
  initialContribution: InitialReserveContributionSchema.optional(),
});
export type CreateReserveRequest = z.infer<typeof CreateReserveRequestSchema>;

export const UpdateReserveRequestSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  linkedAccountId: UuidSchema.nullable().optional(),
  currencyCode: CurrencyCodeSchema.optional(),
  targetAmountMinor: PositiveAmountMinorSchema.nullable().optional(),
  targetDate: CivilDateSchema.nullable().optional(),
  plannedMonthlyContributionMinor: NonNegativeAmountMinorSchema
    .nullable()
    .optional(),
});
export type UpdateReserveRequest = z.infer<typeof UpdateReserveRequestSchema>;

export const DeleteReserveResponseSchema = z.object({
  deletedReserveId: UuidSchema,
});
export type DeleteReserveResponse = z.infer<typeof DeleteReserveResponseSchema>;

export const DeleteReserveScheduleResponseSchema = z.object({
  deletedScheduleId: UuidSchema,
  reserveId: UuidSchema,
});
export type DeleteReserveScheduleResponse = z.infer<
  typeof DeleteReserveScheduleResponseSchema
>;

export const CompleteReserveRequestSchema = z.object({
  remainingBalanceAction: RemainingBalanceActionSchema
    .optional()
    .default("REQUIRE_ZERO"),
  movementDate: CivilDateSchema.optional(),
  transferBackToAccountId: UuidSchema.nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});
export type CompleteReserveRequest = z.infer<
  typeof CompleteReserveRequestSchema
>;

export const CancelReserveRequestSchema = z.object({
  remainingBalanceAction: RemainingBalanceActionSchema
    .optional()
    .default("REQUIRE_ZERO"),
  movementDate: CivilDateSchema.optional(),
  transferBackToAccountId: UuidSchema.nullable().optional(),
  reason: z.string().trim().min(3).max(500),
});
export type CancelReserveRequest = z.infer<typeof CancelReserveRequestSchema>;

// ============================================================================
// Reserve Movements (Contribute, Redeem, Utilize, Reverse)
// ============================================================================

export const ListReserveMovementsQuerySchema = PaginationQuerySchema.extend({
  from: CivilDateSchema.optional(),
  to: CivilDateSchema.optional(),
  movementType: ReserveMovementTypeSchema.optional(),
});
export type ListReserveMovementsQuery = z.infer<
  typeof ListReserveMovementsQuerySchema
>;

export const ReserveMovementsPageDtoSchema = z.object({
  items: z.array(ReserveMovementDtoSchema),
  pagination: PaginationMetaSchema,
});
export type ReserveMovementsPageDto = z.infer<
  typeof ReserveMovementsPageDtoSchema
>;

export const ContributeToReserveRequestSchema = z
  .object({
    mode: ReserveContributionModeSchema,
    amountMinor: PositiveAmountMinorSchema,
    movementDate: CivilDateSchema,
    sourceAccountId: UuidSchema.optional(),
    targetAccountId: UuidSchema.optional(),
    paymentMethodId: UuidSchema.nullable().optional(),
    exchangeRate: ExchangeRateStringSchema.optional(),
    isCustomRate: z.boolean().optional().default(false),
    notes: z.string().trim().max(500).nullable().optional(),
    scheduleId: UuidSchema.optional(),
    scheduleOccurrenceKey: z.string().trim().min(1).max(40).optional(),
  })
  .refine(
    (d) => d.mode !== "TRANSFER" || Boolean(d.sourceAccountId),
    {
      message: "Conta de origem é obrigatória para aporte com transferência.",
      path: ["sourceAccountId"],
    },
  );
export type ContributeToReserveRequest = z.infer<
  typeof ContributeToReserveRequestSchema
>;

export const ContributeToReserveResponseSchema = z.object({
  reserve: ReserveDtoSchema,
  movement: ReserveMovementDtoSchema,
  transfer: TransferDtoSchema.nullable(),
});
export type ContributeToReserveResponse = z.infer<
  typeof ContributeToReserveResponseSchema
>;

export const OptionalRedeemTransferSchema = z
  .object({
    sourceAccountId: UuidSchema,
    targetAccountId: UuidSchema,
    sourcePaymentMethodId: UuidSchema.nullable().optional(),
    destinationPaymentMethodId: UuidSchema.nullable().optional(),
    exchangeRate: ExchangeRateStringSchema.optional(),
    isCustomRate: z.boolean().optional().default(false),
  })
  .refine((d) => d.sourceAccountId !== d.targetAccountId, {
    message:
      "As contas de origem e destino da transferência devem ser distintas.",
    path: ["targetAccountId"],
  });
export type OptionalRedeemTransfer = z.infer<
  typeof OptionalRedeemTransferSchema
>;

export const RedeemToFreeRequestSchema = z.object({
  amountMinor: PositiveAmountMinorSchema,
  movementDate: CivilDateSchema,
  notes: z.string().trim().max(500).nullable().optional(),
  optionalTransfer: OptionalRedeemTransferSchema.optional(),
});
export type RedeemToFreeRequest = z.infer<typeof RedeemToFreeRequestSchema>;

export const RedeemToFreeResponseSchema = z.object({
  reserve: ReserveDtoSchema,
  movement: ReserveMovementDtoSchema,
  transfer: TransferDtoSchema.nullable(),
});
export type RedeemToFreeResponse = z.infer<typeof RedeemToFreeResponseSchema>;

export const NewExpenseFromReserveInputSchema = z.object({
  description: z.string().trim().max(200).nullable().optional(),
  categoryId: UuidSchema,
  subcategoryId: UuidSchema.nullable().optional(),
  competenceDate: CivilDateSchema,
  dueDate: CivilDateSchema,
  notes: z.string().trim().max(1000).nullable().optional(),
  isUnplannedExtra: z.boolean().optional(),
  closedCycleOverrideReason: z.string().trim().min(5).max(500).optional(),
});
export type NewExpenseFromReserveInput = z.infer<
  typeof NewExpenseFromReserveInputSchema
>;

export const UtilizeReserveForExpenseRequestSchema = z
  .object({
    reserveAmountMinor: PositiveAmountMinorSchema,
    totalSettlementAmountMinor: PositiveAmountMinorSchema.optional(),
    paymentAccountId: UuidSchema,
    paymentMethodId: UuidSchema.nullable().optional(),
    settlementDate: CivilDateSchema,
    mode: SettlementModeSchema.optional().default("FINAL"),
    exchangeRateOverride: ExchangeRateStringSchema.optional(),
    notes: z.string().trim().max(500).nullable().optional(),
    existingEntryId: UuidSchema.optional(),
    newExpense: NewExpenseFromReserveInputSchema.optional(),
  })
  .refine(
    (d) =>
      (Boolean(d.existingEntryId) && !d.newExpense) ||
      (!d.existingEntryId && Boolean(d.newExpense)),
    {
      message:
        "Informe exatamente uma despesa existente ou os dados para criar uma nova despesa.",
      path: ["existingEntryId"],
    },
  )
  .refine(
    (d) =>
      d.totalSettlementAmountMinor === undefined ||
      d.totalSettlementAmountMinor >= d.reserveAmountMinor,
    {
      message:
        "O valor total liquidado na conta deve ser maior ou igual ao valor utilizado da reserva.",
      path: ["totalSettlementAmountMinor"],
    },
  );
export type UtilizeReserveForExpenseRequest = z.infer<
  typeof UtilizeReserveForExpenseRequestSchema
>;

export const UtilizeReserveForExpenseResponseSchema = z.object({
  reserve: ReserveDtoSchema,
  movement: ReserveMovementDtoSchema,
  entry: FinancialEntryDtoSchema,
  ledgerMovement: LedgerMovementDtoSchema,
});
export type UtilizeReserveForExpenseResponse = z.infer<
  typeof UtilizeReserveForExpenseResponseSchema
>;

export const ReverseReserveMovementRequestSchema = z.object({
  reason: z.string().trim().min(3).max(500),
  alsoReverseLinkedEntry: z.boolean().optional().default(false),
  alsoReverseTransfer: z.boolean().optional().default(false),
  closedCycleOverrideReason: z.string().trim().min(5).max(500).optional(),
});
export type ReverseReserveMovementRequest = z.infer<
  typeof ReverseReserveMovementRequestSchema
>;

export const ReverseReserveMovementResponseSchema = z.object({
  reserve: ReserveDtoSchema,
  reversalMovement: ReserveMovementDtoSchema,
});
export type ReverseReserveMovementResponse = z.infer<
  typeof ReverseReserveMovementResponseSchema
>;

// ============================================================================
// Reserve Schedules (RF-041, ADR-015)
// ============================================================================

export const UpsertReserveScheduleRequestSchema = z
  .object({
    plannedAmountMinor: PositiveAmountMinorSchema,
    frequency: ReserveScheduleFrequencySchema,
    customIntervalUnit: CustomIntervalUnitSchema.nullable().optional(),
    customIntervalValue: z.number().int().min(1).max(366).nullable().optional(),
    nominalDay: z.number().int().min(1).max(31),
    semiMonthlySecondDay: z.number().int().min(1).max(31).nullable().optional(),
    shortMonthPolicy: ShortMonthPolicySchema.optional().default(
      "LAST_CALENDAR_DAY",
    ),
    weekendPolicy: WeekendPolicySchema.optional().default("KEEP"),
    startDate: CivilDateSchema,
    endDate: CivilDateSchema.nullable().optional(),
    suggestedSourceAccountId: UuidSchema.nullable().optional(),
    suggestedSourcePaymentMethodId: UuidSchema.nullable().optional(),
    defaultContributionMode: ReserveContributionModeSchema
      .optional()
      .default("VIRTUAL"),
  })
  .refine(
    (d) => !d.endDate || d.endDate >= d.startDate,
    {
      message: "Data final do cronograma não pode ser anterior à data inicial.",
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
export type UpsertReserveScheduleRequest = z.infer<
  typeof UpsertReserveScheduleRequestSchema
>;

export const UpdateReserveScheduleStatusRequestSchema = z.object({
  status: ReserveScheduleStatusSchema,
});
export type UpdateReserveScheduleStatusRequest = z.infer<
  typeof UpdateReserveScheduleStatusRequestSchema
>;

export const ScheduledContributionsQuerySchema = z.object({
  yearMonth: YearMonthSchema,
});
export type ScheduledContributionsQuery = z.infer<
  typeof ScheduledContributionsQuerySchema
>;

export const ScheduledContributionStatusSchema = z.enum([
  "PLANNED",
  "PENDING",
  "CONFIRMED",
  "SKIPPED",
]);
export type ScheduledContributionStatus = z.infer<
  typeof ScheduledContributionStatusSchema
>;

export const ScheduledContributionItemDtoSchema = z.object({
  scheduleId: UuidSchema,
  reserveId: UuidSchema,
  reserveName: z.string(),
  linkedAccountId: UuidSchema.nullable(),
  suggestedSourceAccountId: UuidSchema.nullable(),
  suggestedSourcePaymentMethodId: UuidSchema.nullable().optional(),
  defaultContributionMode: ReserveContributionModeSchema,
  occurrenceKey: z.string(),
  dueDate: CivilDateSchema,
  plannedAmountMinor: PositiveAmountMinorSchema,
  realizedAmountMinor: NonNegativeAmountMinorSchema,
  currencyCode: CurrencyCodeSchema,
  status: ScheduledContributionStatusSchema,
  movementId: UuidSchema.nullable(),
});
export type ScheduledContributionItemDto = z.infer<
  typeof ScheduledContributionItemDtoSchema
>;

export const ConfirmScheduledContributionRequestSchema = z.object({
  occurrenceKey: z.string().trim().min(1).max(40),
  movementDate: CivilDateSchema,
  mode: ReserveContributionModeSchema.optional(),
  amountMinor: PositiveAmountMinorSchema.optional(),
  sourceAccountId: UuidSchema.optional(),
  targetAccountId: UuidSchema.optional(),
  paymentMethodId: UuidSchema.nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});
export type ConfirmScheduledContributionRequest = z.infer<
  typeof ConfirmScheduledContributionRequestSchema
>;

export const SkipScheduledOccurrenceRequestSchema = z.object({
  occurrenceKey: z.string().trim().min(1).max(40),
});
export type SkipScheduledOccurrenceRequest = z.infer<
  typeof SkipScheduledOccurrenceRequestSchema
>;

export const SchedulePlannedVsActualQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
});
export type SchedulePlannedVsActualQuery = z.infer<
  typeof SchedulePlannedVsActualQuerySchema
>;

export const SchedulePlannedVsActualMonthDtoSchema = z.object({
  monthNumber: z.number().int().min(1).max(12),
  yearMonth: YearMonthSchema,
  plannedMinor: NonNegativeAmountMinorSchema,
  realizedMinor: NonNegativeAmountMinorSchema,
  varianceMinor: AmountMinorSchema,
});
export type SchedulePlannedVsActualMonthDto = z.infer<
  typeof SchedulePlannedVsActualMonthDtoSchema
>;

export const SchedulePlannedVsActualDtoSchema = z.object({
  reserveId: UuidSchema,
  reserveName: z.string(),
  currencyCode: CurrencyCodeSchema,
  year: z.number().int().min(2000).max(2100),
  totalPlannedMinor: NonNegativeAmountMinorSchema,
  totalRealizedMinor: NonNegativeAmountMinorSchema,
  months: z.array(SchedulePlannedVsActualMonthDtoSchema),
});
export type SchedulePlannedVsActualDto = z.infer<
  typeof SchedulePlannedVsActualDtoSchema
>;

import { z } from "zod";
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
  YearMonthSchema,
} from "./common/primitives.ts";
import { PaymentMethodKindSchema } from "./payment-method-presets.ts";

// Enums aligned with PostgreSQL schema (section 5.2)
export const AccountTypeSchema = z.enum([
  "CHECKING",
  "SAVINGS",
  "DIGITAL_WALLET",
  "CASH",
  "INVESTMENT",
  "OTHER",
]);
export type AccountType = z.infer<typeof AccountTypeSchema>;

export const AccountStatusSchema = z.enum(["ACTIVE", "ARCHIVED"]);
export type AccountStatus = z.infer<typeof AccountStatusSchema>;

export const EntryKindSchema = z.enum(["INCOME", "EXPENSE"]);
export type EntryKind = z.infer<typeof EntryKindSchema>;

export const EntryOriginTypeSchema = z.enum([
  "MANUAL",
  "RECURRENCE",
  "COMMITMENT",
  "RECONCILIATION",
]);
export type EntryOriginType = z.infer<typeof EntryOriginTypeSchema>;

export const EntryStatusSchema = z.enum([
  "PLANNED",
  "PENDING",
  "PARTIALLY_SETTLED",
  "SETTLED",
  "CANCELLED",
  "IGNORED",
]);
export type EntryStatus = z.infer<typeof EntryStatusSchema>;

/**
 * Operational entry status including computed OVERDUE state (section 4.2.A).
 */
export const EffectiveEntryStatusSchema = z.enum([
  "PLANNED",
  "PENDING",
  "PARTIALLY_SETTLED",
  "SETTLED",
  "OVERDUE",
  "CANCELLED",
  "IGNORED",
]);
export type EffectiveEntryStatus = z.infer<typeof EffectiveEntryStatusSchema>;

export const MovementTypeSchema = z.enum([
  "ENTRY_SETTLEMENT",
  "TRANSFER_OUT",
  "TRANSFER_IN",
  "INVOICE_PAYMENT",
  "RECONCILIATION_ADJUSTMENT",
  "REVERSAL",
]);
export type MovementType = z.infer<typeof MovementTypeSchema>;

export const MovementDirectionSchema = z.enum(["IN", "OUT"]);
export type MovementDirection = z.infer<typeof MovementDirectionSchema>;

export const SettlementModeSchema = z.enum(["PARTIAL", "FINAL"]);
export type SettlementMode = z.infer<typeof SettlementModeSchema>;

export const TransferStatusSchema = z.enum(["COMPLETED", "REVERSED"]);
export type TransferStatus = z.infer<typeof TransferStatusSchema>;

export const ReconciliationImpactModeSchema = z.enum([
  "NO_ADJUSTMENT",
  "OPERATIONAL",
  "PATRIMONIAL_NEUTRAL",
]);
export type ReconciliationImpactMode = z.infer<
  typeof ReconciliationImpactModeSchema
>;

export const AmountModeSchema = z.enum(["FIXED", "PERCENTAGE_OF_REVENUE"]);
export type AmountMode = z.infer<typeof AmountModeSchema>;

export const IndexTargetTypeSchema = z.enum([
  "ENTRY",
  "RECURRENCE_RULE",
  "CATEGORY",
]);
export type IndexTargetType = z.infer<typeof IndexTargetTypeSchema>;

export const ExpenseIndexationInputBaseSchema = z.object({
  percentageBps: z.number().int().min(1).max(10_000),
  targetType: IndexTargetTypeSchema,
  baseEntryId: UuidSchema.nullable().optional(),
  baseRecurrenceRuleId: UuidSchema.nullable().optional(),
  baseCategoryId: UuidSchema.nullable().optional(),
  baseSubcategoryId: UuidSchema.nullable().optional(),
});

export function validateExpenseIndexationInput(
  idx: z.infer<typeof ExpenseIndexationInputBaseSchema>,
  ctx: z.RefinementCtx,
): void {
  if (idx.targetType === "ENTRY") {
    if (!idx.baseEntryId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["baseEntryId"],
        message: "Selecione o lançamento de receita base.",
      });
    }
    if (
      idx.baseRecurrenceRuleId || idx.baseCategoryId || idx.baseSubcategoryId
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["targetType"],
        message:
          "Vínculo por lançamento deve informar apenas o lançamento de receita.",
      });
    }
  } else if (idx.targetType === "RECURRENCE_RULE") {
    if (!idx.baseRecurrenceRuleId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["baseRecurrenceRuleId"],
        message: "Selecione a regra de recorrência de receita base.",
      });
    }
    if (idx.baseEntryId || idx.baseCategoryId || idx.baseSubcategoryId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["targetType"],
        message:
          "Vínculo por recorrência deve informar apenas a regra de recorrência.",
      });
    }
  } else if (idx.targetType === "CATEGORY") {
    if (!idx.baseCategoryId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["baseCategoryId"],
        message: "Selecione a categoria de receita base.",
      });
    }
    if (idx.baseEntryId || idx.baseRecurrenceRuleId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["targetType"],
        message:
          "Vínculo por categoria não pode combinar lançamento ou regra de recorrência.",
      });
    }
  }
}

export const ExpenseIndexationInputSchema = ExpenseIndexationInputBaseSchema
  .superRefine(validateExpenseIndexationInput);
export type ExpenseIndexationInput = z.infer<
  typeof ExpenseIndexationInputSchema
>;

export const ExpenseIndexationDtoSchema = ExpenseIndexationInputBaseSchema
  .extend({
    targetLabel: z.string(),
    formulaLabelPT: z.string(),
    lastComputedBaseMinor: NonNegativeAmountMinorSchema.nullable(),
    lastComputedAt: IsoTimestampSchema.nullable(),
    awaitingBaseRevenue: z.boolean(),
    openDivergenceId: UuidSchema.nullable().optional(),
  });
export type ExpenseIndexationDto = z.infer<typeof ExpenseIndexationDtoSchema>;

// Financial Accounts
export const FinancialAccountDtoSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  contextId: UuidSchema,
  name: z.string(),
  institution: z.string().nullable(),
  accountType: AccountTypeSchema,
  currencyCode: CurrencyCodeSchema,
  initialBalanceMinor: AmountMinorSchema,
  initialBalanceDate: CivilDateSchema,
  derivedCurrentBalanceMinor: AmountMinorSchema,
  isLiquid: z.boolean(),
  status: AccountStatusSchema,
  createdAt: IsoTimestampSchema,
  updatedAt: IsoTimestampSchema,
});
export type FinancialAccountDto = z.infer<typeof FinancialAccountDtoSchema>;

export const ListAccountsQuerySchema = z.object({
  includeArchived: z.coerce.boolean().optional().default(false),
});
export type ListAccountsQuery = z.infer<typeof ListAccountsQuerySchema>;

export const CreateAccountRequestSchema = z.object({
  name: z.string().trim().min(1).max(120),
  institution: z.string().trim().max(120).nullable().optional(),
  accountType: AccountTypeSchema,
  currencyCode: CurrencyCodeSchema,
  initialBalanceMinor: AmountMinorSchema.default(0),
  initialBalanceDate: CivilDateSchema,
  isLiquid: z.boolean().optional().default(true),
});
export type CreateAccountRequest = z.infer<typeof CreateAccountRequestSchema>;

export const UpdateAccountRequestSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  institution: z.string().trim().max(120).nullable().optional(),
  accountType: AccountTypeSchema.optional(),
  currencyCode: CurrencyCodeSchema.optional(),
  isLiquid: z.boolean().optional(),
  initialBalanceMinor: AmountMinorSchema.optional(),
  initialBalanceDate: CivilDateSchema.optional(),
});
export type UpdateAccountRequest = z.infer<typeof UpdateAccountRequestSchema>;

export const DeleteAccountResponseSchema = z.object({
  deletedAccountId: UuidSchema,
});
export type DeleteAccountResponse = z.infer<typeof DeleteAccountResponseSchema>;

// Account Payment Methods (Stage 10 - RF-117..RF-119)
export const AccountPaymentMethodDtoSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  contextId: UuidSchema,
  accountId: UuidSchema,
  code: z.string(),
  name: z.string(),
  methodKind: PaymentMethodKindSchema,
  isDefault: z.boolean(),
  isActive: z.boolean(),
  sortOrder: z.number().int().nonnegative(),
  usageCount: z.number().int().nonnegative().optional(),
  createdAt: IsoTimestampSchema,
  updatedAt: IsoTimestampSchema,
});
export type AccountPaymentMethodDto = z.infer<
  typeof AccountPaymentMethodDtoSchema
>;

export const ListPaymentMethodsQuerySchema = z.object({
  includeInactive: z
    .preprocess(
      (v) => (v === "false" ? false : v === "true" ? true : v),
      z.coerce.boolean().optional().default(false),
    ),
});
export type ListPaymentMethodsQuery = z.infer<
  typeof ListPaymentMethodsQuerySchema
>;

export const CreatePaymentMethodRequestSchema = z.object({
  name: z.string().trim().min(1).max(80),
  methodKind: PaymentMethodKindSchema,
  code: z.string().trim().min(1).max(40).optional(),
  isDefault: z.boolean().optional().default(false),
  sortOrder: z.number().int().nonnegative().max(100000).optional().default(100),
});
export type CreatePaymentMethodRequest = z.infer<
  typeof CreatePaymentMethodRequestSchema
>;

export const UpdatePaymentMethodRequestSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  methodKind: PaymentMethodKindSchema.optional(),
  isDefault: z.boolean().optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().nonnegative().max(100000).optional(),
});
export type UpdatePaymentMethodRequest = z.infer<
  typeof UpdatePaymentMethodRequestSchema
>;

export const ApplyPaymentMethodPresetsResponseSchema = z.object({
  createdCount: z.number().int().nonnegative(),
  items: z.array(AccountPaymentMethodDtoSchema),
});
export type ApplyPaymentMethodPresetsResponse = z.infer<
  typeof ApplyPaymentMethodPresetsResponseSchema
>;

export const DeletePaymentMethodResponseSchema = z.object({
  deletedPaymentMethodId: UuidSchema,
});
export type DeletePaymentMethodResponse = z.infer<
  typeof DeletePaymentMethodResponseSchema
>;

export const ArchiveAccountRequestSchema = z.object({
  archived: z.boolean(),
});
export type ArchiveAccountRequest = z.infer<typeof ArchiveAccountRequestSchema>;

export const AccountBalanceQuerySchema = z.object({
  asOfDate: CivilDateSchema.optional(),
});
export type AccountBalanceQuery = z.infer<typeof AccountBalanceQuerySchema>;

export const AccountBalanceDtoSchema = z.object({
  accountId: UuidSchema,
  asOfDate: CivilDateSchema,
  currencyCode: CurrencyCodeSchema,
  balanceMinor: AmountMinorSchema,
});
export type AccountBalanceDto = z.infer<typeof AccountBalanceDtoSchema>;

// Ledger Movements & Account Statement
export const LedgerMovementDtoSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  contextId: UuidSchema,
  accountId: UuidSchema,
  movementType: MovementTypeSchema,
  direction: MovementDirectionSchema,
  amountMinor: PositiveAmountMinorSchema,
  currencyCode: CurrencyCodeSchema,
  baseAmountMinor: PositiveAmountMinorSchema,
  baseCurrencyCode: CurrencyCodeSchema,
  appliedExchangeRate: ExchangeRateStringSchema,
  movementDate: CivilDateSchema,
  financialEntryId: UuidSchema.nullable(),
  transferId: UuidSchema.nullable(),
  creditCardPaymentId: UuidSchema.nullable(),
  reconciliationId: UuidSchema.nullable(),
  reversesMovementId: UuidSchema.nullable(),
  reversedByMovementId: UuidSchema.nullable(),
  paymentMethodId: UuidSchema.nullable().optional(),
  paymentMethodName: z.string().nullable().optional(),
  description: z.string(),
  createdByUserId: UuidSchema,
  createdAt: IsoTimestampSchema,
});
export type LedgerMovementDto = z.infer<typeof LedgerMovementDtoSchema>;

export const StatementMovementLineDtoSchema = LedgerMovementDtoSchema.extend({
  runningBalanceMinor: AmountMinorSchema,
});
export type StatementMovementLineDto = z.infer<
  typeof StatementMovementLineDtoSchema
>;

export const AccountStatementQuerySchema = PaginationQuerySchema.extend({
  from: CivilDateSchema.optional(),
  to: CivilDateSchema.optional(),
  movementType: MovementTypeSchema.optional(),
  paymentMethodId: UuidSchema.optional(),
  search: z.string().trim().max(120).optional(),
});
export type AccountStatementQuery = z.infer<typeof AccountStatementQuerySchema>;

export const AccountStatementDtoSchema = z.object({
  accountId: UuidSchema,
  currencyCode: CurrencyCodeSchema,
  from: CivilDateSchema.nullable(),
  to: CivilDateSchema.nullable(),
  openingBalanceMinor: AmountMinorSchema,
  closingBalanceMinor: AmountMinorSchema,
  movements: z.array(StatementMovementLineDtoSchema),
  pagination: PaginationMetaSchema.optional(),
});
export type AccountStatementDto = z.infer<typeof AccountStatementDtoSchema>;

// Financial Entries (Income / Expense)
export const EntryVarianceDtoSchema = z.object({
  absoluteMinor: AmountMinorSchema,
  percentageBps: z.number().int().nullable(),
});
export type EntryVarianceDto = z.infer<typeof EntryVarianceDtoSchema>;

export const FinancialEntryDtoSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  contextId: UuidSchema,
  entryKind: EntryKindSchema,
  originType: EntryOriginTypeSchema,
  description: z.string(),
  isDescriptionAutoDerived: z.boolean().optional(),
  notes: z.string().nullable(),
  currencyCode: CurrencyCodeSchema,
  plannedAmountMinor: NonNegativeAmountMinorSchema,
  settledAmountMinor: NonNegativeAmountMinorSchema,
  remainingAmountMinor: NonNegativeAmountMinorSchema,
  categoryId: UuidSchema,
  categoryName: z.string().nullable().optional(),
  subcategoryId: UuidSchema.nullable(),
  subcategoryName: z.string().nullable().optional(),
  costCenterId: UuidSchema.nullable().optional(),
  expectedAccountId: UuidSchema.nullable(),
  expectedPaymentMethodId: UuidSchema.nullable().optional(),
  expectedPaymentMethodName: z.string().nullable().optional(),
  lastSettledAccountId: UuidSchema.nullable().optional(),
  settledAccountIds: z.array(UuidSchema).optional(),
  lastSettledPaymentMethodId: UuidSchema.nullable().optional(),
  lastSettledPaymentMethodName: z.string().nullable().optional(),
  activeSettlementCount: z.number().int().nonnegative().optional(),
  latestSettlementMovementId: UuidSchema.nullable().optional(),
  latestSettlementAmountMinor: PositiveAmountMinorSchema.nullable().optional(),
  latestSettlementCurrencyCode: CurrencyCodeSchema.nullable().optional(),
  latestSettlementEntryCurrencyMinor: PositiveAmountMinorSchema.nullable()
    .optional(),
  hasLinkedReserveMovement: z.boolean().optional(),
  paymentMethodId: UuidSchema.nullable().optional(),
  paymentMethodName: z.string().nullable().optional(),
  competenceDate: CivilDateSchema,
  dueDate: CivilDateSchema,
  lastSettlementDate: CivilDateSchema.nullable(),
  status: EntryStatusSchema,
  effectiveStatus: EffectiveEntryStatusSchema,
  dreEligible: z.boolean(),
  recurrenceRuleId: UuidSchema.nullable(),
  isRecurrenceOverride: z.boolean().optional(),
  commitmentId: UuidSchema.nullable(),
  commitmentScheduleVersion: z.number().int().positive().optional(),
  commitmentInstallmentNo: z.number().int().positive().nullable(),
  annualCycleId: UuidSchema.nullable().optional(),
  closedCycleOverrideReason: z.string().nullable().optional(),
  amountMode: AmountModeSchema.default("FIXED"),
  indexation: ExpenseIndexationDtoSchema.nullable().default(null),
  createdByUserId: UuidSchema,
  cancelledAt: IsoTimestampSchema.nullable(),
  cancellationReason: z.string().nullable(),
  ignoredAt: IsoTimestampSchema.nullable().optional(),
  ignoredByUserId: UuidSchema.nullable().optional(),
  ignoredByUserName: z.string().nullable().optional(),
  ignoredReason: z.string().nullable().optional(),
  statusBeforeIgnore: z.enum(["PLANNED", "PENDING"]).nullable().optional(),
  createdAt: IsoTimestampSchema,
  updatedAt: IsoTimestampSchema,
});
export type FinancialEntryDto = z.infer<typeof FinancialEntryDtoSchema>;

export const ImmediateSettlementInputSchema = z.object({
  accountId: UuidSchema,
  paymentMethodId: UuidSchema.nullable().optional(),
  settledAmountMinor: PositiveAmountMinorSchema,
  settlementDate: CivilDateSchema,
  exchangeRateOverride: ExchangeRateStringSchema.optional(),
});
export type ImmediateSettlementInput = z.infer<
  typeof ImmediateSettlementInputSchema
>;

export const CreateEntryRequestSchema = z
  .object({
    entryKind: EntryKindSchema,
    description: z.string().trim().max(200).nullable().optional(),
    plannedAmountMinor: NonNegativeAmountMinorSchema.optional(),
    amountMode: AmountModeSchema.optional().default("FIXED"),
    indexation: ExpenseIndexationInputSchema.nullable().optional(),
    currencyCode: CurrencyCodeSchema,
    categoryId: UuidSchema,
    subcategoryId: UuidSchema.nullable().optional(),
    costCenterId: UuidSchema.nullable().optional(),
    expectedAccountId: UuidSchema.nullable().optional(),
    expectedPaymentMethodId: UuidSchema.nullable().optional(),
    competenceDate: CivilDateSchema,
    dueDate: CivilDateSchema,
    notes: z.string().trim().max(1000).nullable().optional(),
    initialStatus: z.enum(["PLANNED", "PENDING"]).optional().default(
      "PENDING",
    ),
    immediateSettlement: ImmediateSettlementInputSchema.optional(),
    isUnplannedExtra: z.boolean().optional(),
    matchPendingEntryId: UuidSchema.optional(),
    settlementMode: SettlementModeSchema.optional(),
    closedCycleOverrideReason: z.string().trim().min(5).max(500).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.isUnplannedExtra && data.matchPendingEntryId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["matchPendingEntryId"],
        message:
          "Não é possível combinar lançamento extra com baixa de previsão existente.",
      });
    }
    if (data.isUnplannedExtra) {
      if (!data.immediateSettlement) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["immediateSettlement"],
          message:
            "Lançamento extra exige liquidação imediata (pago/recebido).",
        });
      }
      if (data.amountMode === "PERCENTAGE_OF_REVENUE") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["amountMode"],
          message:
            "Lançamento extra não pode ser vinculado a percentual sobre receita.",
        });
      }
      return;
    }
    if (data.matchPendingEntryId) {
      if (!data.immediateSettlement) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["immediateSettlement"],
          message:
            "Informe os dados de liquidação para dar baixa na previsão selecionada.",
        });
      }
      return;
    }
    if (data.amountMode === "FIXED") {
      if (data.plannedAmountMinor === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["plannedAmountMinor"],
          message: "Informe o valor planejado do lançamento.",
        });
      }
      if (data.indexation) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["indexation"],
          message:
            "Configuração percentual só deve ser enviada no modo percentual sobre receita.",
        });
      }
    } else {
      if (data.entryKind !== "EXPENSE") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["amountMode"],
          message:
            "Apenas despesas podem ser vinculadas a percentual sobre receita.",
        });
      }
      if (!data.indexation) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["indexation"],
          message: "Informe o percentual e a receita base vinculada.",
        });
      }
    }
  });
export type CreateEntryRequest = z.infer<typeof CreateEntryRequestSchema>;

export const UpdateEntryRequestSchema = z
  .object({
    entryKind: EntryKindSchema.optional(),
    description: z.string().trim().max(200).nullable().optional(),
    autoDeriveDescription: z.boolean().optional(),
    plannedAmountMinor: NonNegativeAmountMinorSchema.optional(),
    amountMode: AmountModeSchema.optional(),
    indexation: ExpenseIndexationInputSchema.nullable().optional(),
    currencyCode: CurrencyCodeSchema.optional(),
    categoryId: UuidSchema.optional(),
    subcategoryId: UuidSchema.nullable().optional(),
    costCenterId: UuidSchema.nullable().optional(),
    expectedAccountId: UuidSchema.nullable().optional(),
    expectedPaymentMethodId: UuidSchema.nullable().optional(),
    competenceDate: CivilDateSchema.optional(),
    dueDate: CivilDateSchema.optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
    status: z.enum(["PLANNED", "PENDING"]).optional(),
    closedCycleOverrideReason: z.string().trim().min(5).max(500).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.amountMode === "FIXED" && data.indexation) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["indexation"],
        message:
          "Ao converter para valor fixo, não informe dados de indexação percentual.",
      });
    }
    if (
      data.amountMode === "PERCENTAGE_OF_REVENUE" && data.indexation === null
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["indexation"],
        message: "Informe o percentual e a receita base vinculada.",
      });
    }
  });
export type UpdateEntryRequest = z.infer<typeof UpdateEntryRequestSchema>;

export const DeleteEntryResponseSchema = z.object({
  deletedEntryId: UuidSchema,
});
export type DeleteEntryResponse = z.infer<typeof DeleteEntryResponseSchema>;

export function parseEntryStatusFilter(
  rawStatus?: string | null,
): EffectiveEntryStatus[] {
  if (!rawStatus) return [];
  const trimmed = rawStatus.trim();
  if (!trimmed) return [];
  const parts = trimmed
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const unique: EffectiveEntryStatus[] = [];
  for (const part of parts) {
    const parsed = EffectiveEntryStatusSchema.parse(part);
    if (!unique.includes(parsed)) {
      unique.push(parsed);
    }
  }
  return unique;
}

export const ListEntriesQuerySchema = PaginationQuerySchema.extend({
  from: CivilDateSchema.optional(),
  to: CivilDateSchema.optional(),
  dateField: z.enum(["competence", "due", "settlement"]).optional().default(
    "due",
  ),
  status: z
    .union([
      EffectiveEntryStatusSchema,
      z.string().trim().refine(
        (val) => {
          if (val.length === 0) return true;
          const parts = val.split(",").map((s) => s.trim()).filter(Boolean);
          return (
            parts.length > 0 &&
            parts.every((s) => EffectiveEntryStatusSchema.safeParse(s).success)
          );
        },
        { message: "Status inválido na consulta de lançamentos." },
      ),
    ])
    .optional(),
  entryKind: EntryKindSchema.optional(),
  categoryId: UuidSchema.optional(),
  subcategoryId: UuidSchema.optional(),
  accountId: UuidSchema.optional(),
  paymentMethodId: UuidSchema.optional(),
  search: z.string().trim().max(120).optional(),
  includeIgnored: z
    .preprocess(
      (v) => v === true || v === "true" || v === "1",
      z.boolean(),
    )
    .optional()
    .default(false),
});
export type ListEntriesQuery = z.infer<typeof ListEntriesQuerySchema>;

export const SettleEntryRequestSchema = z.object({
  accountId: UuidSchema,
  paymentMethodId: UuidSchema.nullable().optional(),
  amountMinor: PositiveAmountMinorSchema,
  settlementDate: CivilDateSchema,
  mode: SettlementModeSchema,
  exchangeRateOverride: ExchangeRateStringSchema.optional(),
  notes: z.string().trim().max(500).optional(),
});
export type SettleEntryRequest = z.infer<typeof SettleEntryRequestSchema>;

export const SettleEntryResponseSchema = z.object({
  entry: FinancialEntryDtoSchema,
  movement: LedgerMovementDtoSchema,
  variance: EntryVarianceDtoSchema,
});
export type SettleEntryResponse = z.infer<typeof SettleEntryResponseSchema>;

export const PostReversalActionSchema = z.enum(["KEEP_OPEN", "CANCEL"]);
export type PostReversalAction = z.infer<typeof PostReversalActionSchema>;

export const ReverseEntryRequestSchema = z.object({
  ledgerMovementId: UuidSchema.optional(),
  reason: z.string().trim().min(3).max(500),
  postReversalAction: PostReversalActionSchema.optional(),
  closedCycleOverrideReason: z.string().trim().min(5).max(500).optional(),
});
export type ReverseEntryRequest = z.infer<typeof ReverseEntryRequestSchema>;

export const CancelEntryRequestSchema = z.object({
  reason: z.string().trim().min(3).max(500),
  closedCycleOverrideReason: z.string().trim().min(5).max(500).optional(),
});
export type CancelEntryRequest = z.infer<typeof CancelEntryRequestSchema>;

const OptionalShortReasonSchema = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.string().trim().max(500).optional(),
);

export const IgnoreEntryRequestSchema = z.object({
  reason: OptionalShortReasonSchema,
  closedCycleOverrideReason: z.string().trim().min(5).max(500).optional(),
});
export type IgnoreEntryRequest = z.infer<typeof IgnoreEntryRequestSchema>;

export const RestoreEntryRequestSchema = z.object({
  reason: OptionalShortReasonSchema,
  closedCycleOverrideReason: z.string().trim().min(5).max(500).optional(),
});
export type RestoreEntryRequest = z.infer<typeof RestoreEntryRequestSchema>;

export const IgnoredEntriesSummaryQuerySchema = z.object({
  from: CivilDateSchema.optional(),
  to: CivilDateSchema.optional(),
  dateField: z.enum(["competence", "due"]).optional().default("competence"),
  entryKind: EntryKindSchema.optional(),
  categoryId: UuidSchema.optional(),
  subcategoryId: UuidSchema.optional(),
  accountId: UuidSchema.optional(),
  paymentMethodId: UuidSchema.optional(),
  search: z.string().trim().max(120).optional(),
  dreEligibleOnly: z
    .preprocess(
      (v) => v === true || v === "true" || v === "1",
      z.boolean(),
    )
    .optional()
    .default(false),
});
export type IgnoredEntriesSummaryQuery = z.infer<
  typeof IgnoredEntriesSummaryQuerySchema
>;

export const IgnoredEntriesCurrencySummarySchema = z.object({
  currencyCode: CurrencyCodeSchema,
  count: z.number().int().nonnegative(),
  totalPlannedMinor: NonNegativeAmountMinorSchema,
});
export type IgnoredEntriesCurrencySummary = z.infer<
  typeof IgnoredEntriesCurrencySummarySchema
>;

export const IgnoredEntriesSummaryDtoSchema = z.object({
  totalCount: z.number().int().nonnegative(),
  byCurrency: z.array(IgnoredEntriesCurrencySummarySchema),
});
export type IgnoredEntriesSummaryDto = z.infer<
  typeof IgnoredEntriesSummaryDtoSchema
>;

export const EntryAttachmentDtoSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  financialEntryId: UuidSchema,
  fileName: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number().int().positive().max(10_485_760),
  uploadedByUserId: UuidSchema,
  createdAt: IsoTimestampSchema,
});
export type EntryAttachmentDto = z.infer<typeof EntryAttachmentDtoSchema>;

export const PlannedVsActualQuerySchema = z.object({
  from: CivilDateSchema,
  to: CivilDateSchema,
  groupBy: z.enum(["category", "entry"]).optional().default("category"),
});
export type PlannedVsActualQuery = z.infer<typeof PlannedVsActualQuerySchema>;

export const PlannedVsActualRowDtoSchema = z.object({
  id: UuidSchema,
  label: z.string(),
  entryKind: EntryKindSchema,
  currencyCode: CurrencyCodeSchema,
  plannedMinor: NonNegativeAmountMinorSchema,
  settledMinor: NonNegativeAmountMinorSchema,
  varianceMinor: AmountMinorSchema,
  variancePercent: z.string().nullable(),
});
export type PlannedVsActualRowDto = z.infer<typeof PlannedVsActualRowDtoSchema>;

// Transfers
export const CreateTransferRequestSchema = z
  .object({
    sourceAccountId: UuidSchema,
    targetAccountId: UuidSchema,
    sourcePaymentMethodId: UuidSchema.nullable().optional(),
    destinationPaymentMethodId: UuidSchema.nullable().optional(),
    sourceAmountMinor: PositiveAmountMinorSchema,
    targetAmountMinor: PositiveAmountMinorSchema.optional(),
    exchangeRate: ExchangeRateStringSchema.optional(),
    isCustomRate: z.boolean().optional().default(false),
    transferDate: CivilDateSchema,
    description: z.string().trim().max(250).default(""),
    notes: z.string().trim().max(1000).nullable().optional(),
  })
  .refine((data) => data.sourceAccountId !== data.targetAccountId, {
    message: "Source and target accounts must be different",
    path: ["targetAccountId"],
  });
export type CreateTransferRequest = z.infer<typeof CreateTransferRequestSchema>;

export const ReverseTransferRequestSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});
export type ReverseTransferRequest = z.infer<
  typeof ReverseTransferRequestSchema
>;

export const TransferDtoSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  sourceContextId: UuidSchema,
  targetContextId: UuidSchema,
  sourceAccountId: UuidSchema,
  targetAccountId: UuidSchema,
  sourcePaymentMethodId: UuidSchema.nullable().optional(),
  sourcePaymentMethodName: z.string().nullable().optional(),
  destinationPaymentMethodId: UuidSchema.nullable().optional(),
  destinationPaymentMethodName: z.string().nullable().optional(),
  sourceAmountMinor: PositiveAmountMinorSchema,
  sourceCurrencyCode: CurrencyCodeSchema,
  targetAmountMinor: PositiveAmountMinorSchema,
  targetCurrencyCode: CurrencyCodeSchema,
  appliedExchangeRate: ExchangeRateStringSchema,
  exchangeRateId: UuidSchema.nullable(),
  isCustomRate: z.boolean(),
  transferDate: CivilDateSchema,
  isIntercontext: z.boolean(),
  description: z.string(),
  notes: z.string().nullable(),
  status: TransferStatusSchema,
  reversedAt: IsoTimestampSchema.nullable(),
  reversalReason: z.string().nullable(),
  createdByUserId: UuidSchema,
  createdAt: IsoTimestampSchema,
});
export type TransferDto = z.infer<typeof TransferDtoSchema>;

// Bank Reconciliations
export const ReconciliationPreviewRequestSchema = z.object({
  referenceDate: CivilDateSchema,
  reportedBalanceMinor: AmountMinorSchema,
});
export type ReconciliationPreviewRequest = z.infer<
  typeof ReconciliationPreviewRequestSchema
>;

export const ReconciliationPreviewResponseSchema = z.object({
  accountId: UuidSchema,
  referenceDate: CivilDateSchema,
  currencyCode: CurrencyCodeSchema,
  calculatedBalanceMinor: AmountMinorSchema,
  reportedBalanceMinor: AmountMinorSchema,
  divergenceMinor: AmountMinorSchema,
  requiresAdjustment: z.boolean(),
});
export type ReconciliationPreviewResponse = z.infer<
  typeof ReconciliationPreviewResponseSchema
>;

export const ConfirmReconciliationRequestSchema = z.object({
  referenceDate: CivilDateSchema,
  reportedBalanceMinor: AmountMinorSchema,
  impactMode: ReconciliationImpactModeSchema,
  justification: z.string().trim().min(3).max(500),
  closedCycleOverrideReason: z.string().trim().min(5).max(500).optional(),
});
export type ConfirmReconciliationRequest = z.infer<
  typeof ConfirmReconciliationRequestSchema
>;

export const BankReconciliationDtoSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  contextId: UuidSchema,
  accountId: UuidSchema,
  referenceDate: CivilDateSchema,
  calculatedBalanceMinor: AmountMinorSchema,
  reportedBalanceMinor: AmountMinorSchema,
  divergenceMinor: AmountMinorSchema,
  impactMode: ReconciliationImpactModeSchema,
  justification: z.string(),
  createdEntryId: UuidSchema.nullable(),
  createdByUserId: UuidSchema,
  createdAt: IsoTimestampSchema,
});
export type BankReconciliationDto = z.infer<typeof BankReconciliationDtoSchema>;

export const ConfirmReconciliationResponseSchema = z.object({
  reconciliation: BankReconciliationDtoSchema,
  adjustmentMovement: LedgerMovementDtoSchema.nullable(),
  createdEntry: FinancialEntryDtoSchema.nullable(),
  newAccountBalanceMinor: AmountMinorSchema,
});
export type ConfirmReconciliationResponse = z.infer<
  typeof ConfirmReconciliationResponseSchema
>;

// ============================================================================
// Classification Prefill (TASK-014 — ADR-040)
// ============================================================================

export const PrefillEntrySnapshotDtoSchema = FinancialEntryDtoSchema.extend({
  expectedAccountName: z.string().nullable().optional(),
  lastSettledAccountName: z.string().nullable().optional(),
});
export type PrefillEntrySnapshotDto = z.infer<
  typeof PrefillEntrySnapshotDtoSchema
>;

export const PrefillSuggestionDtoSchema = z.object({
  source: z.enum(["RECURRENCE_RULE", "LAST_ENTRY"]),
  sourceLabel: z.string(),
  referenceYearMonth: YearMonthSchema.nullable(),
  suggestedAmountMinor: NonNegativeAmountMinorSchema,
  currencyCode: CurrencyCodeSchema,
  dueDate: CivilDateSchema.nullable(),
  expectedAccountId: UuidSchema.nullable(),
  expectedAccountName: z.string().nullable(),
  expectedPaymentMethodId: UuidSchema.nullable(),
  expectedPaymentMethodName: z.string().nullable(),
  costCenterId: UuidSchema.nullable(),
  notes: z.string().nullable(),
  amountMode: AmountModeSchema.default("FIXED"),
  indexation: ExpenseIndexationDtoSchema.nullable().default(null),
  recurrenceRuleId: UuidSchema.nullable(),
});
export type PrefillSuggestionDto = z.infer<typeof PrefillSuggestionDtoSchema>;

export const ClassificationPrefillStateSchema = z.enum([
  "SUBCATEGORY_OCCUPIED",
  "OPEN_FORECAST",
  "RECURRENCE_SUGGESTION",
  "HISTORY_SUGGESTION",
  "NONE",
]);
export type ClassificationPrefillState = z.infer<
  typeof ClassificationPrefillStateSchema
>;

export const EntryClassificationPrefillQuerySchema = z.object({
  entryKind: EntryKindSchema,
  categoryId: UuidSchema,
  subcategoryId: z.preprocess(
    (v) => (v === "" || v === "null" ? null : v),
    UuidSchema.nullable().optional(),
  ),
  competenceMonth: YearMonthSchema,
});
export type EntryClassificationPrefillQuery = z.infer<
  typeof EntryClassificationPrefillQuerySchema
>;
export const ClassificationPrefillQuerySchema =
  EntryClassificationPrefillQuerySchema;
export type ClassificationPrefillQuery = EntryClassificationPrefillQuery;

export const PrefillMonthActivitySummaryDtoSchema = z.object({
  count: z.number().int().nonnegative(),
  settledCount: z.number().int().nonnegative(),
  openCount: z.number().int().nonnegative(),
  totalSettledMinor: NonNegativeAmountMinorSchema,
  currencyCode: CurrencyCodeSchema,
});
export type PrefillMonthActivitySummaryDto = z.infer<
  typeof PrefillMonthActivitySummaryDtoSchema
>;

export const EntryClassificationPrefillResponseSchema = z.object({
  state: ClassificationPrefillStateSchema,
  competenceMonth: YearMonthSchema,
  allowMultipleMonthlyEntries: z.boolean().default(false),
  monthActivitySummary: PrefillMonthActivitySummaryDtoSchema.nullable().default(
    null,
  ),
  openPendingEntry: PrefillEntrySnapshotDtoSchema.nullable(),
  openPendingCandidates: z.array(PrefillEntrySnapshotDtoSchema),
  existingActiveEntry: PrefillEntrySnapshotDtoSchema.nullable(),
  suggestion: PrefillSuggestionDtoSchema.nullable(),
});
export type EntryClassificationPrefillResponse = z.infer<
  typeof EntryClassificationPrefillResponseSchema
>;
export const ClassificationPrefillResponseSchema =
  EntryClassificationPrefillResponseSchema;
export type ClassificationPrefillResponse = EntryClassificationPrefillResponse;

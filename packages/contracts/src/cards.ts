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
  PercentageRateStringSchema,
  PositiveAmountMinorSchema,
  UuidSchema,
} from "./common/primitives.ts";
import { LedgerMovementDtoSchema } from "./ledger.ts";
import { YearMonthSchema } from "./planning.ts";
import { ReserveMovementDtoSchema } from "./reserves.ts";

// ============================================================================
// Enums (Etapa 5 — Cartões de Crédito e Faturas)
// ============================================================================

export const CreditCardStatusSchema = z.enum([
  "ACTIVE",
  "BLOCKED",
  "CANCELLED",
]);
export type CreditCardStatus = z.infer<typeof CreditCardStatusSchema>;

export const InvoiceStatusSchema = z.enum([
  "OPEN",
  "CLOSED",
  "PARTIALLY_PAID",
  "ROLLED_OVER",
  "PAID",
]);
export type InvoiceStatus = z.infer<typeof InvoiceStatusSchema>;

export const EffectiveInvoiceStatusSchema = z.enum([
  "OPEN",
  "CLOSED",
  "PARTIALLY_PAID",
  "ROLLED_OVER",
  "PAID",
  "OVERDUE",
]);
export type EffectiveInvoiceStatus = z.infer<
  typeof EffectiveInvoiceStatusSchema
>;

export const InvoiceItemTypeSchema = z.enum([
  "PURCHASE_INSTALLMENT",
  "FX_ADJUSTMENT",
  "ROLLOVER_PRINCIPAL",
  "ROLLOVER_CHARGE",
  "REFUND",
  "ANTICIPATION_DISCOUNT",
  "CREDIT_CARRYOVER",
  "CREDIT_CARRYOVER_TRANSFER",
]);
export type InvoiceItemType = z.infer<typeof InvoiceItemTypeSchema>;

export const PurchaseStatusSchema = z.enum(["ACTIVE", "CANCELLED"]);
export type PurchaseStatus = z.infer<typeof PurchaseStatusSchema>;

export const CardPaymentKindSchema = z.enum(["FULL", "PARTIAL", "ADVANCE"]);
export type CardPaymentKind = z.infer<typeof CardPaymentKindSchema>;

export const CardPaymentStatusSchema = z.enum(["COMPLETED", "REVERSED"]);
export type CardPaymentStatus = z.infer<typeof CardPaymentStatusSchema>;

export const InvoiceAllocationPolicySchema = z.enum([
  "NEXT_OPEN",
  "EXACT_OR_ERROR",
]);
export type InvoiceAllocationPolicy = z.infer<
  typeof InvoiceAllocationPolicySchema
>;

const CardPercentageRateSchema = PercentageRateStringSchema.refine(
  (val) => Number(val) >= 0 && Number(val) <= 100,
  {
    message: "A taxa percentual deve estar entre 0% e 100%.",
  },
);

// ============================================================================
// Core DTOs
// ============================================================================

export const CreditCardInvoiceSummaryDtoSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  contextId: UuidSchema,
  creditCardId: UuidSchema,
  referenceYear: z.number().int().min(2000).max(2100),
  referenceMonth: z.number().int().min(1).max(12),
  referenceYearMonth: YearMonthSchema,
  closingDate: CivilDateSchema,
  dueDate: CivilDateSchema,
  currencyCode: CurrencyCodeSchema,
  status: InvoiceStatusSchema,
  effectiveStatus: EffectiveInvoiceStatusSchema,
  totalAmountMinor: AmountMinorSchema,
  paidAmountMinor: NonNegativeAmountMinorSchema,
  remainingAmountMinor: NonNegativeAmountMinorSchema,
  creditBalanceMinor: NonNegativeAmountMinorSchema,
  closedAt: IsoTimestampSchema.nullable(),
  rolledFromInvoiceId: UuidSchema.nullable(),
  rolledToInvoiceId: UuidSchema.nullable(),
  paidAt: IsoTimestampSchema.nullable(),
});
export type CreditCardInvoiceSummaryDto = z.infer<
  typeof CreditCardInvoiceSummaryDtoSchema
>;

export const CreditCardDtoSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  contextId: UuidSchema,
  name: z.string(),
  issuer: z.string().nullable(),
  holderName: z.string().nullable(),
  lastFourDigits: z.string().nullable(),
  currencyCode: CurrencyCodeSchema,
  creditLimitMinor: NonNegativeAmountMinorSchema,
  usedLimitMinor: AmountMinorSchema,
  availableLimitMinor: AmountMinorSchema,
  isLimitExceeded: z.boolean(),
  exceededByMinor: NonNegativeAmountMinorSchema,
  closingDay: z.number().int().min(1).max(31),
  dueDay: z.number().int().min(1).max(31),
  defaultPaymentAccountId: UuidSchema.nullable(),
  defaultMonthlyInterestRate: z.string(),
  defaultFineRate: z.string(),
  defaultIofDailyRate: z.string(),
  defaultIofAdditionalRate: z.string(),
  status: CreditCardStatusSchema,
  currentInvoiceSummary: CreditCardInvoiceSummaryDtoSchema.nullable()
    .optional(),
  createdByUserId: UuidSchema,
  createdAt: IsoTimestampSchema,
  updatedAt: IsoTimestampSchema,
});
export type CreditCardDto = z.infer<typeof CreditCardDtoSchema>;

export const CreditCardDetailDtoSchema = z.object({
  card: CreditCardDtoSchema,
  invoices: z.array(CreditCardInvoiceSummaryDtoSchema),
});
export type CreditCardDetailDto = z.infer<typeof CreditCardDetailDtoSchema>;

export const CreditCardInvoiceItemDtoSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  contextId: UuidSchema,
  creditCardId: UuidSchema,
  invoiceId: UuidSchema,
  purchaseId: UuidSchema.nullable(),
  itemType: InvoiceItemTypeSchema,
  installmentNo: z.number().int().positive().nullable(),
  totalInstallments: z.number().int().positive().nullable(),
  description: z.string(),
  amountMinor: AmountMinorSchema,
  currencyCode: CurrencyCodeSchema,
  categoryId: UuidSchema.nullable(),
  subcategoryId: UuidSchema.nullable(),
  costCenterId: UuidSchema.nullable().optional(),
  occurredDate: CivilDateSchema,
  dreEligible: z.boolean(),
  metadata: z.record(z.unknown()),
  status: PurchaseStatusSchema,
  isInternational: z.boolean().optional(),
  originalAmountMinor: PositiveAmountMinorSchema.nullable().optional(),
  originalCurrencyCode: CurrencyCodeSchema.nullable().optional(),
  initialExchangeRate: ExchangeRateStringSchema.nullable().optional(),
  createdAt: IsoTimestampSchema,
});
export type CreditCardInvoiceItemDto = z.infer<
  typeof CreditCardInvoiceItemDtoSchema
>;

export const CreditCardPaymentDtoSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  contextId: UuidSchema,
  creditCardId: UuidSchema,
  invoiceId: UuidSchema,
  accountId: UuidSchema,
  accountName: z.string().nullable().optional(),
  ledgerMovementId: UuidSchema,
  reserveId: UuidSchema.nullable(),
  reserveName: z.string().nullable().optional(),
  reserveMovementId: UuidSchema.nullable(),
  amountMinor: PositiveAmountMinorSchema,
  currencyCode: CurrencyCodeSchema,
  paymentDate: CivilDateSchema,
  paymentKind: CardPaymentKindSchema,
  paymentMethodId: UuidSchema.nullable().optional(),
  paymentMethodName: z.string().nullable().optional(),
  notes: z.string().nullable(),
  status: CardPaymentStatusSchema,
  reversedAt: IsoTimestampSchema.nullable(),
  reversalReason: z.string().nullable(),
  createdByUserId: UuidSchema,
  createdAt: IsoTimestampSchema,
});
export type CreditCardPaymentDto = z.infer<typeof CreditCardPaymentDtoSchema>;

export const CreditCardPurchaseDtoSchema = z.object({
  id: UuidSchema,
  organizationId: UuidSchema,
  contextId: UuidSchema,
  creditCardId: UuidSchema,
  categoryId: UuidSchema,
  subcategoryId: UuidSchema.nullable(),
  costCenterId: UuidSchema.nullable().optional(),
  description: z.string(),
  notes: z.string().nullable(),
  purchaseDate: CivilDateSchema,
  currencyCode: CurrencyCodeSchema,
  totalAmountMinor: PositiveAmountMinorSchema,
  originalAmountMinor: PositiveAmountMinorSchema,
  originalCurrencyCode: CurrencyCodeSchema,
  initialExchangeRate: ExchangeRateStringSchema,
  exchangeRateId: UuidSchema.nullable(),
  isInternational: z.boolean(),
  installmentsCount: z.number().int().min(1).max(120),
  status: PurchaseStatusSchema,
  cancelledAt: IsoTimestampSchema.nullable(),
  cancellationReason: z.string().nullable(),
  createdByUserId: UuidSchema,
  createdAt: IsoTimestampSchema,
  updatedAt: IsoTimestampSchema,
});
export type CreditCardPurchaseDto = z.infer<typeof CreditCardPurchaseDtoSchema>;

export const CreditCardInvoiceDetailDtoSchema = z.object({
  invoice: CreditCardInvoiceSummaryDtoSchema,
  card: CreditCardDtoSchema,
  items: z.array(CreditCardInvoiceItemDtoSchema),
  payments: z.array(CreditCardPaymentDtoSchema),
  internationalPurchases: z.array(
    z.object({
      purchaseId: UuidSchema,
      description: z.string(),
      purchaseDate: CivilDateSchema,
      originalAmountMinor: PositiveAmountMinorSchema,
      originalCurrencyCode: CurrencyCodeSchema,
      initialExchangeRate: ExchangeRateStringSchema,
      estimatedCardAmountMinor: PositiveAmountMinorSchema,
      fxAdjustmentMinor: AmountMinorSchema,
      effectiveCardAmountMinor: AmountMinorSchema,
    }),
  ),
});
export type CreditCardInvoiceDetailDto = z.infer<
  typeof CreditCardInvoiceDetailDtoSchema
>;

// ============================================================================
// Card Requests & Queries
// ============================================================================

export const ListCreditCardsQuerySchema = z.object({
  includeCancelled: z.coerce.boolean().optional().default(false),
});
export type ListCreditCardsQuery = z.infer<typeof ListCreditCardsQuerySchema>;

export const CreateCreditCardRequestSchema = z.object({
  name: z.string().trim().min(1).max(120),
  issuer: z.string().trim().max(120).nullable().optional(),
  holderName: z.string().trim().max(120).nullable().optional(),
  lastFourDigits: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "Informe exatamente os 4 últimos dígitos do cartão.")
    .nullable()
    .optional(),
  currencyCode: CurrencyCodeSchema.optional(),
  creditLimitMinor: NonNegativeAmountMinorSchema,
  closingDay: z.number().int().min(1).max(31),
  dueDay: z.number().int().min(1).max(31),
  defaultPaymentAccountId: UuidSchema.nullable().optional(),
  defaultMonthlyInterestRate: CardPercentageRateSchema.optional().default("0"),
  defaultFineRate: CardPercentageRateSchema.optional().default("0"),
  defaultIofDailyRate: CardPercentageRateSchema.optional().default("0"),
  defaultIofAdditionalRate: CardPercentageRateSchema.optional().default("0"),
});
export type CreateCreditCardRequest = z.infer<
  typeof CreateCreditCardRequestSchema
>;

export const UpdateCreditCardRequestSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  issuer: z.string().trim().max(120).nullable().optional(),
  holderName: z.string().trim().max(120).nullable().optional(),
  lastFourDigits: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "Informe exatamente os 4 últimos dígitos do cartão.")
    .nullable()
    .optional(),
  currencyCode: CurrencyCodeSchema.optional(),
  creditLimitMinor: NonNegativeAmountMinorSchema.optional(),
  closingDay: z.number().int().min(1).max(31).optional(),
  dueDay: z.number().int().min(1).max(31).optional(),
  defaultPaymentAccountId: UuidSchema.nullable().optional(),
  defaultMonthlyInterestRate: CardPercentageRateSchema.optional(),
  defaultFineRate: CardPercentageRateSchema.optional(),
  defaultIofDailyRate: CardPercentageRateSchema.optional(),
  defaultIofAdditionalRate: CardPercentageRateSchema.optional(),
});
export type UpdateCreditCardRequest = z.infer<
  typeof UpdateCreditCardRequestSchema
>;

export const DeleteCreditCardResponseSchema = z.object({
  deletedCardId: UuidSchema,
});
export type DeleteCreditCardResponse = z.infer<
  typeof DeleteCreditCardResponseSchema
>;

export const UpdateCreditCardStatusRequestSchema = z.object({
  status: CreditCardStatusSchema,
});
export type UpdateCreditCardStatusRequest = z.infer<
  typeof UpdateCreditCardStatusRequestSchema
>;

// ============================================================================
// Purchase, Refund & Anticipation Requests
// ============================================================================

export const ResolveTargetInvoiceQuerySchema = z.object({
  purchaseDate: CivilDateSchema,
});
export type ResolveTargetInvoiceQuery = z.infer<
  typeof ResolveTargetInvoiceQuerySchema
>;

export const ResolveTargetInvoiceResponseSchema = z.object({
  suggestedPeriod: z.object({
    referenceYear: z.number().int(),
    referenceMonth: z.number().int().min(1).max(12),
    referenceYearMonth: YearMonthSchema,
    closingDate: CivilDateSchema,
    dueDate: CivilDateSchema,
    suggestedInvoiceId: UuidSchema.nullable(),
    suggestedInvoiceStatus: InvoiceStatusSchema.nullable(),
  }),
  availableOpenInvoices: z.array(CreditCardInvoiceSummaryDtoSchema),
});
export type ResolveTargetInvoiceResponse = z.infer<
  typeof ResolveTargetInvoiceResponseSchema
>;

export const ListCardPurchasesQuerySchema = PaginationQuerySchema.extend({
  from: CivilDateSchema.optional(),
  to: CivilDateSchema.optional(),
  categoryId: UuidSchema.optional(),
  invoiceId: UuidSchema.optional(),
  includeCancelled: z.coerce.boolean().optional().default(false),
});
export type ListCardPurchasesQuery = z.infer<
  typeof ListCardPurchasesQuerySchema
>;

export const CardPurchasesPageDtoSchema = z.object({
  items: z.array(CreditCardPurchaseDtoSchema),
  pagination: PaginationMetaSchema,
});
export type CardPurchasesPageDto = z.infer<typeof CardPurchasesPageDtoSchema>;

export const CreateCardPurchaseRequestSchema = z
  .object({
    description: z.string().trim().min(1).max(200),
    originalAmountMinor: PositiveAmountMinorSchema,
    originalCurrencyCode: CurrencyCodeSchema.optional(),
    customExchangeRate: ExchangeRateStringSchema.optional(),
    convertedTotalAmountMinor: PositiveAmountMinorSchema.optional(),
    installmentsCount: z.number().int().min(1).max(120).default(1),
    customInstallmentsMinor: z.array(PositiveAmountMinorSchema).optional(),
    purchaseDate: CivilDateSchema,
    categoryId: UuidSchema,
    subcategoryId: UuidSchema.nullable().optional(),
    costCenterId: UuidSchema.nullable().optional(),
    targetInvoiceId: UuidSchema.optional(),
    targetReferenceYear: z.number().int().min(2000).max(2100).optional(),
    targetReferenceMonth: z.number().int().min(1).max(12).optional(),
    allocationPolicy: InvoiceAllocationPolicySchema.optional().default(
      "NEXT_OPEN",
    ),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .refine(
    (d) =>
      !d.customInstallmentsMinor ||
      d.customInstallmentsMinor.length === d.installmentsCount,
    {
      message:
        "A quantidade de parcelas personalizadas deve corresponder ao número total de parcelas.",
      path: ["customInstallmentsMinor"],
    },
  )
  .refine(
    (d) =>
      (d.targetReferenceYear === undefined &&
        d.targetReferenceMonth === undefined) ||
      (d.targetReferenceYear !== undefined &&
        d.targetReferenceMonth !== undefined),
    {
      message: "Informe ano e mês de referência da fatura juntos.",
      path: ["targetReferenceMonth"],
    },
  );
export type CreateCardPurchaseRequest = z.infer<
  typeof CreateCardPurchaseRequestSchema
>;

export const CreateCardPurchaseResponseSchema = z.object({
  purchase: CreditCardPurchaseDtoSchema,
  items: z.array(CreditCardInvoiceItemDtoSchema),
  card: CreditCardDtoSchema,
});
export type CreateCardPurchaseResponse = z.infer<
  typeof CreateCardPurchaseResponseSchema
>;

export const UpdateCardPurchaseRequestSchema = z
  .object({
    description: z.string().trim().min(1).max(200).optional(),
    originalAmountMinor: PositiveAmountMinorSchema.optional(),
    originalCurrencyCode: CurrencyCodeSchema.optional(),
    customExchangeRate: ExchangeRateStringSchema.optional(),
    convertedTotalAmountMinor: PositiveAmountMinorSchema.optional(),
    purchaseDate: CivilDateSchema.optional(),
    categoryId: UuidSchema.optional(),
    subcategoryId: UuidSchema.nullable().optional(),
    costCenterId: UuidSchema.nullable().optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  });
export type UpdateCardPurchaseRequest = z.infer<
  typeof UpdateCardPurchaseRequestSchema
>;

export const DeleteCardPurchaseResponseSchema = z.object({
  deletedPurchaseId: UuidSchema,
  card: CreditCardDtoSchema,
});
export type DeleteCardPurchaseResponse = z.infer<
  typeof DeleteCardPurchaseResponseSchema
>;

export const CancelCardPurchaseRequestSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});
export type CancelCardPurchaseRequest = z.infer<
  typeof CancelCardPurchaseRequestSchema
>;

export const RefundCardPurchaseRequestSchema = z.object({
  amountMinor: PositiveAmountMinorSchema.optional(),
  targetInvoiceId: UuidSchema.optional(),
  refundDate: CivilDateSchema,
  reason: z.string().trim().min(3).max(500),
});
export type RefundCardPurchaseRequest = z.infer<
  typeof RefundCardPurchaseRequestSchema
>;

export const RefundCardPurchaseResponseSchema = z.object({
  purchase: CreditCardPurchaseDtoSchema,
  refundItems: z.array(CreditCardInvoiceItemDtoSchema),
  cancelledOpenItemsCount: z.number().int().nonnegative(),
  card: CreditCardDtoSchema,
});
export type RefundCardPurchaseResponse = z.infer<
  typeof RefundCardPurchaseResponseSchema
>;

export const AnticipateCardInstallmentsRequestSchema = z.object({
  installmentNos: z.array(z.number().int().min(1).max(120)).min(1),
  targetInvoiceId: UuidSchema,
  discountMinor: NonNegativeAmountMinorSchema.optional().default(0),
  notes: z.string().trim().max(500).nullable().optional(),
});
export type AnticipateCardInstallmentsRequest = z.infer<
  typeof AnticipateCardInstallmentsRequestSchema
>;

export const AnticipateInstallmentsResponseSchema = z.object({
  movedItems: z.array(CreditCardInvoiceItemDtoSchema),
  discountItem: CreditCardInvoiceItemDtoSchema.nullable(),
  targetInvoice: CreditCardInvoiceSummaryDtoSchema,
  card: CreditCardDtoSchema,
});
export type AnticipateInstallmentsResponse = z.infer<
  typeof AnticipateInstallmentsResponseSchema
>;

export const AnticipatableInstallmentItemDtoSchema = z.object({
  id: UuidSchema,
  installmentNo: z.number().int().positive(),
  totalInstallments: z.number().int().positive(),
  description: z.string(),
  amountMinor: PositiveAmountMinorSchema,
  currencyCode: CurrencyCodeSchema,
  invoiceId: UuidSchema,
  invoiceReferenceYear: z.number().int().min(2000).max(2100),
  invoiceReferenceMonth: z.number().int().min(1).max(12),
  invoiceReferenceYearMonth: YearMonthSchema,
  invoiceClosingDate: CivilDateSchema,
  invoiceDueDate: CivilDateSchema,
  invoiceStatus: InvoiceStatusSchema,
});
export type AnticipatableInstallmentItemDto = z.infer<
  typeof AnticipatableInstallmentItemDtoSchema
>;

export const AnticipatableInstallmentsResponseSchema = z.object({
  purchase: CreditCardPurchaseDtoSchema,
  installments: z.array(AnticipatableInstallmentItemDtoSchema),
  availableTargetInvoices: z.array(CreditCardInvoiceSummaryDtoSchema),
});
export type AnticipatableInstallmentsResponse = z.infer<
  typeof AnticipatableInstallmentsResponseSchema
>;

// ============================================================================
// Invoice Lifecycle, FX Reconciliation, Payments & Rollover Requests
// ============================================================================

export const ListCardInvoicesQuerySchema = z.object({
  fromYearMonth: YearMonthSchema.optional(),
  toYearMonth: YearMonthSchema.optional(),
});
export type ListCardInvoicesQuery = z.infer<typeof ListCardInvoicesQuerySchema>;

export const FxAdjustmentEntrySchema = z.object({
  purchaseId: UuidSchema,
  finalCardAmountMinor: PositiveAmountMinorSchema,
  notes: z.string().trim().max(300).nullable().optional(),
});
export type FxAdjustmentEntry = z.infer<typeof FxAdjustmentEntrySchema>;

export const CloseInvoiceRequestSchema = z.object({
  fxAdjustments: z.array(FxAdjustmentEntrySchema).optional(),
});
export type CloseInvoiceRequest = z.infer<typeof CloseInvoiceRequestSchema>;

export const CloseInvoiceResponseSchema = z.object({
  closedInvoice: CreditCardInvoiceSummaryDtoSchema,
  nextInvoice: CreditCardInvoiceSummaryDtoSchema,
  carriedCreditMinor: NonNegativeAmountMinorSchema,
  card: CreditCardDtoSchema,
});
export type CloseInvoiceResponse = z.infer<typeof CloseInvoiceResponseSchema>;

export const ReopenInvoiceRequestSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});
export type ReopenInvoiceRequest = z.infer<typeof ReopenInvoiceRequestSchema>;

export const FxReconciliationRequestSchema = z.object({
  items: z.array(FxAdjustmentEntrySchema).min(1),
});
export type FxReconciliationRequest = z.infer<
  typeof FxReconciliationRequestSchema
>;

export const CreateInvoiceCreditRequestSchema = z.object({
  description: z.string().trim().min(1).max(200),
  amountMinor: PositiveAmountMinorSchema,
  categoryId: UuidSchema,
  occurredDate: CivilDateSchema,
  notes: z.string().trim().max(500).nullable().optional(),
});
export type CreateInvoiceCreditRequest = z.infer<
  typeof CreateInvoiceCreditRequestSchema
>;

export const PayInvoiceRequestSchema = z.object({
  accountId: UuidSchema,
  paymentMethodId: UuidSchema.nullable().optional(),
  amountMinor: PositiveAmountMinorSchema,
  paymentDate: CivilDateSchema,
  reserveId: UuidSchema.optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});
export type PayInvoiceRequest = z.infer<typeof PayInvoiceRequestSchema>;

export const PayInvoiceResponseSchema = z.object({
  invoice: CreditCardInvoiceSummaryDtoSchema,
  payment: CreditCardPaymentDtoSchema,
  ledgerMovement: LedgerMovementDtoSchema,
  reserveMovement: ReserveMovementDtoSchema.nullable(),
  card: CreditCardDtoSchema,
});
export type PayInvoiceResponse = z.infer<typeof PayInvoiceResponseSchema>;

export const RolloverPreviewRequestSchema = z.object({
  paidAmountMinor: NonNegativeAmountMinorSchema.optional().default(0),
  paymentDate: CivilDateSchema.optional(),
});
export type RolloverPreviewRequest = z.infer<
  typeof RolloverPreviewRequestSchema
>;

export const RolloverPreviewDtoSchema = z.object({
  currentInvoiceId: UuidSchema,
  nextInvoiceId: UuidSchema.nullable(),
  nextDueDate: CivilDateSchema,
  remainingBeforePaymentMinor: NonNegativeAmountMinorSchema,
  paidAmountMinor: NonNegativeAmountMinorSchema,
  rolledPrincipalMinor: NonNegativeAmountMinorSchema,
  daysBetweenDueDates: z.number().int().min(1),
  suggestedFineMinor: NonNegativeAmountMinorSchema,
  suggestedInterestMinor: NonNegativeAmountMinorSchema,
  suggestedIofAdditionalMinor: NonNegativeAmountMinorSchema,
  suggestedIofDailyMinor: NonNegativeAmountMinorSchema,
  suggestedTotalChargesMinor: NonNegativeAmountMinorSchema,
  suggestedNextInvoiceAdditionMinor: NonNegativeAmountMinorSchema,
});
export type RolloverPreviewDto = z.infer<typeof RolloverPreviewDtoSchema>;

export const ConfirmRolloverRequestSchema = z
  .object({
    accountId: UuidSchema.optional(),
    paymentMethodId: UuidSchema.nullable().optional(),
    paidAmountMinor: NonNegativeAmountMinorSchema.default(0),
    paymentDate: CivilDateSchema,
    reserveId: UuidSchema.optional(),
    fineMinor: NonNegativeAmountMinorSchema.default(0),
    interestMinor: NonNegativeAmountMinorSchema.default(0),
    iofAdditionalMinor: NonNegativeAmountMinorSchema.default(0),
    iofDailyMinor: NonNegativeAmountMinorSchema.default(0),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .refine(
    (d) => d.paidAmountMinor === 0 || Boolean(d.accountId),
    {
      message:
        "Informe a conta bancária de débito quando houver pagamento parcial.",
      path: ["accountId"],
    },
  );
export type ConfirmRolloverRequest = z.infer<
  typeof ConfirmRolloverRequestSchema
>;

export const ConfirmRolloverResponseSchema = z.object({
  rolledInvoice: CreditCardInvoiceSummaryDtoSchema,
  nextInvoice: CreditCardInvoiceSummaryDtoSchema,
  payment: CreditCardPaymentDtoSchema.nullable(),
  principalItem: CreditCardInvoiceItemDtoSchema,
  chargesItem: CreditCardInvoiceItemDtoSchema.nullable(),
  card: CreditCardDtoSchema,
});
export type ConfirmRolloverResponse = z.infer<
  typeof ConfirmRolloverResponseSchema
>;

export const ReverseCardPaymentRequestSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});
export type ReverseCardPaymentRequest = z.infer<
  typeof ReverseCardPaymentRequestSchema
>;

export const ReverseCardPaymentResponseSchema = z.object({
  invoice: CreditCardInvoiceSummaryDtoSchema,
  payment: CreditCardPaymentDtoSchema,
  card: CreditCardDtoSchema,
});
export type ReverseCardPaymentResponse = z.infer<
  typeof ReverseCardPaymentResponseSchema
>;

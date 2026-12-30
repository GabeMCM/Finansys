import { z } from "zod";
import {
  AmountMinorSchema,
  CivilDateSchema,
  CurrencyCodeSchema,
  UuidSchema,
} from "./primitives.ts";

export const FinancialWarningCodeSchema = z.enum([
  "UNCOVERED_RESERVE_ACCOUNT",
  "UNCOVERED_RESERVE_CONTEXT",
  "FX_FALLBACK_HOLIDAY",
  "FX_RATE_MISSING",
  "VARIANCE_EXCEEDS_THRESHOLD",
  "RECURRENCE_DEVIATION_DETECTED",
  "RESERVE_REVERSAL_LINKED_ENTRY",
  "ENTRY_REVERSAL_LINKED_RESERVE",
  "CREDIT_CARD_LIMIT_EXCEEDED",
  "INDEXED_EXPENSE_POST_PAYMENT_DIVERGENCE",
  "INDEXED_EXPENSE_ZERO_BASE",
  "INDEXED_RECURRENCE_UPDATED",
]);
export type FinancialWarningCode = z.infer<typeof FinancialWarningCodeSchema>;

export const MissingExchangeRateScopeSchema = z.enum([
  "ACCOUNT",
  "RESERVE",
  "OBLIGATION",
  "CREDIT_CARD",
  "DRE_LINE",
  "CASH_FLOW",
]);
export type MissingExchangeRateScope = z.infer<
  typeof MissingExchangeRateScopeSchema
>;

export const MissingExchangeRateDtoSchema = z.object({
  fromCurrencyCode: CurrencyCodeSchema,
  toCurrencyCode: CurrencyCodeSchema,
  referenceDate: CivilDateSchema,
  scope: MissingExchangeRateScopeSchema,
  unconvertedAmountOriginalMinor: AmountMinorSchema,
  contextId: UuidSchema.nullable().optional(),
  contextName: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
});
export type MissingExchangeRateDto = z.infer<
  typeof MissingExchangeRateDtoSchema
>;

export const FinancialWarningSchema = z.object({
  code: FinancialWarningCodeSchema,
  message: z.string(),
  contextId: UuidSchema.optional(),
  accountId: UuidSchema.optional(),
  deficitMinor: AmountMinorSchema.optional(),
  currencyCode: CurrencyCodeSchema.optional(),
  metadata: z.record(z.unknown()).optional(),
});
export type FinancialWarning = z.infer<typeof FinancialWarningSchema>;

export const ResponseMetaSchema = z.object({
  requestId: z.string(),
  warnings: z.array(FinancialWarningSchema).default([]),
});
export type ResponseMeta = z.infer<typeof ResponseMetaSchema>;

export function createSuccessEnvelopeSchema<T extends z.ZodTypeAny>(
  dataSchema: T,
) {
  return z.object({
    data: dataSchema,
    meta: ResponseMetaSchema,
  });
}

export interface SuccessEnvelope<T> {
  data: T;
  meta: ResponseMeta;
}

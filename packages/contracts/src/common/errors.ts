import { z } from "zod";

export const ErrorCodeSchema = z.enum([
  "VALIDATION_ERROR",
  "UNAUTHORIZED",
  "TOKEN_EXPIRED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "CONFLICTING_STATE",
  "BUSINESS_RULE_VIOLATION",
  "INTERCONTEXT_DESCRIPTION_REQUIRED",
  "ACCOUNT_ARCHIVED",
  "CONTEXT_ARCHIVED",
  "IMMUTABLE_SETTLED_ENTRY",
  "NEGATIVE_OR_ZERO_AMOUNT",
  "CURRENCY_MISMATCH",
  "EXCHANGE_RATE_NOT_FOUND",
  "SYSTEM_CATEGORY_IMMUTABLE",
  "CATEGORY_HAS_LINKS",
  "CATEGORY_MAX_DEPTH_EXCEEDED",
  "CATEGORY_NATURE_MISMATCH",
  "CATEGORY_INACTIVE_PARENT",
  "OWNER_ROLE_IMMUTABLE",
  "CLOSED_CYCLE_MODIFICATION_DENIED",
  "CLOSED_CYCLE_JUSTIFICATION_REQUIRED",
  "ANNUAL_CYCLE_ALREADY_EXISTS",
  "ANNUAL_CYCLE_NOT_CLOSABLE",
  "RECURRENCE_IMMUTABLE_HISTORY",
  "COMMITMENT_ALREADY_SETTLED",
  "SIMULATION_ALREADY_PROMOTED",
  "RESERVE_INSUFFICIENT_BALANCE",
  "RESERVE_NON_ZERO_BALANCE",
  "RESERVE_IMMUTABLE_STATE",
  "RESERVE_ACCOUNT_CURRENCY_MISMATCH",
  "RESERVE_CONTEXT_MISMATCH",
  "ACCOUNT_HAS_ACTIVE_RESERVES",
  "CREDIT_CARD_BLOCKED_OR_CANCELLED",
  "INVOICE_IMMUTABLE_STATE",
  "INVOICE_PAYMENT_EXCEEDS_DUE",
  "INVOICE_ALREADY_ROLLED_OVER",
  "INVOICE_CANNOT_REOPEN",
  "INSTALLMENT_NOT_ANTICIPATABLE",
  "INDEXED_TARGET_MUST_BE_INCOME",
  "INDEXED_CYCLE_FORBIDDEN",
  "INDEXED_DIVERGENCE_ALREADY_RESOLVED",
  "PAYLOAD_TOO_LARGE",
  "PASSWORD_CHANGE_REQUIRED",
  "INVALID_RECOVERY_CODE",
  "RATE_LIMITED",
  "INTERNAL_ERROR",
]);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

export const ErrorDetailSchema = z.object({
  field: z.string().optional(),
  reason: z.string(),
  code: z.string().optional(),
});
export type ErrorDetail = z.infer<typeof ErrorDetailSchema>;

export const ApiErrorSchema = z.object({
  code: ErrorCodeSchema,
  message: z.string(),
  status: z.number().int().min(400).max(599),
  details: z.array(ErrorDetailSchema).optional(),
  requestId: z.string(),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

export const ApiErrorResponseSchema = z.object({
  error: ApiErrorSchema,
});
export type ApiErrorResponse = z.infer<typeof ApiErrorResponseSchema>;

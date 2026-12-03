import type { InvoiceStatus } from "@finance/contracts";

export interface CardInvoiceLimitInput {
  readonly status: InvoiceStatus;
  readonly totalAmountMinor: bigint;
  readonly paidAmountMinor: bigint;
}

export interface CardLimitCalculationResult {
  readonly usedLimitMinor: bigint;
  readonly availableLimitMinor: bigint;
  readonly isLimitExceeded: boolean;
  readonly exceededByMinor: bigint;
}

/**
 * Computes real-time used and available credit limit excluding ROLLED_OVER invoices
 * so rolled principal is never double counted across consecutive cycles (ADR-016).
 */
export function computeCardLimitUsage(
  creditLimitMinor: bigint,
  invoices: readonly CardInvoiceLimitInput[],
): CardLimitCalculationResult {
  let usedLimitMinor = 0n;
  for (const inv of invoices) {
    if (inv.status === "ROLLED_OVER") continue;
    usedLimitMinor += inv.totalAmountMinor - inv.paidAmountMinor;
  }

  const availableLimitMinor = creditLimitMinor - usedLimitMinor;
  const isLimitExceeded = availableLimitMinor < 0n;
  const exceededByMinor = isLimitExceeded ? -availableLimitMinor : 0n;

  return {
    usedLimitMinor,
    availableLimitMinor,
    isLimitExceeded,
    exceededByMinor,
  };
}

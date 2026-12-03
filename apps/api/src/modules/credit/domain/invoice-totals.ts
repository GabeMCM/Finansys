import type { EffectiveInvoiceStatus, InvoiceStatus } from "@finance/contracts";

export interface InvoiceTotalsResult {
  readonly totalAmountMinor: bigint;
  readonly paidAmountMinor: bigint;
  readonly remainingAmountMinor: bigint;
  readonly creditBalanceMinor: bigint;
  readonly effectiveStatus: EffectiveInvoiceStatus;
}

/**
 * Pure deterministic calculation of invoice net totals, credit balance, and
 * derived OVERDUE operational status without mutating persisted state (ADR-016).
 */
export function computeInvoiceTotals(params: {
  status: InvoiceStatus;
  dueDate: string;
  today: string;
  itemAmountsMinor: readonly bigint[];
  paidAmountsMinor: readonly bigint[];
}): InvoiceTotalsResult {
  let totalAmountMinor = 0n;
  for (const amt of params.itemAmountsMinor) {
    totalAmountMinor += amt;
  }

  let paidAmountMinor = 0n;
  for (const p of params.paidAmountsMinor) {
    paidAmountMinor += p;
  }

  if (params.status === "ROLLED_OVER") {
    return {
      totalAmountMinor,
      paidAmountMinor,
      remainingAmountMinor: 0n,
      creditBalanceMinor: 0n,
      effectiveStatus: "ROLLED_OVER",
    };
  }

  const net = totalAmountMinor - paidAmountMinor;
  const remainingAmountMinor = net > 0n ? net : 0n;
  const creditBalanceMinor = net < 0n ? -net : 0n;

  const isOverdue = params.status !== "PAID" &&
    remainingAmountMinor > 0n &&
    params.today > params.dueDate;

  const effectiveStatus: EffectiveInvoiceStatus = isOverdue
    ? "OVERDUE"
    : params.status;

  return {
    totalAmountMinor,
    paidAmountMinor,
    remainingAmountMinor,
    creditBalanceMinor,
    effectiveStatus,
  };
}

export interface AccountBalanceInput {
  readonly accountId: string;
  readonly isLiquid: boolean;
  readonly balanceInViewCurrencyMinor: bigint;
}

export interface ReserveAllocationInput {
  readonly reserveId: string;
  readonly linkedAccountId: string | null;
  readonly linkedAccountIsLiquid: boolean | null;
  readonly balanceInViewCurrencyMinor: bigint;
}

export interface CommittedExpenseInput {
  readonly status: string;
  readonly entryKind: string;
  readonly originType?: string;
  readonly dueDate: string;
  readonly remainingInViewCurrencyMinor: bigint;
}

export interface CommittedCardInvoiceInput {
  readonly remainingInViewCurrencyMinor: bigint;
}

export interface FourBalancesResult {
  readonly bankBalanceMinor: bigint;
  readonly liquidBankBalanceMinor: bigint;
  readonly illiquidBankBalanceMinor: bigint;
  readonly reservedBalanceMinor: bigint;
  readonly globalReservedMinor: bigint;
  readonly linkedLiquidReservedMinor: bigint;
  readonly linkedIlliquidReservedMinor: bigint;
  readonly committedBalanceMinor: bigint;
  readonly committedCount: number;
  readonly freeBalanceMinor: bigint;
}

/**
 * Pure deterministic calculation of the Four Balances (RF-039, PD-01, PD-02, PD-05, ADR-014).
 *
 * Formula:
 *   freeBalanceMinor = bankBalanceMinor - reservedBalanceMinor - committedBalanceMinor
 *
 * - `committedBalanceMinor` includes EXPENSE entries in PENDING / PARTIALLY_SETTLED
 *   with dueDate <= horizonEndDate, plus overdue PLANNED commitments from RECURRENCE / COMMITMENT
 *   with dueDate < asOfDate (PD-05 = A; never manual PLANNED, SETTLED, CANCELLED, IGNORED, nor reserve_schedules).
 */
export function computeFourBalances(params: {
  accounts: readonly AccountBalanceInput[];
  reserves: readonly ReserveAllocationInput[];
  expenses: readonly CommittedExpenseInput[];
  creditCardInvoices?: readonly CommittedCardInvoiceInput[];
  horizonEndDate: string;
  asOfDate?: string;
}): FourBalancesResult {
  let liquidBankBalanceMinor = 0n;
  let illiquidBankBalanceMinor = 0n;
  for (const acc of params.accounts) {
    if (acc.isLiquid) {
      liquidBankBalanceMinor += acc.balanceInViewCurrencyMinor;
    } else {
      illiquidBankBalanceMinor += acc.balanceInViewCurrencyMinor;
    }
  }
  const bankBalanceMinor = liquidBankBalanceMinor + illiquidBankBalanceMinor;

  let globalReservedMinor = 0n;
  let linkedLiquidReservedMinor = 0n;
  let linkedIlliquidReservedMinor = 0n;
  for (const res of params.reserves) {
    if (res.linkedAccountId === null) {
      globalReservedMinor += res.balanceInViewCurrencyMinor;
    } else if (res.linkedAccountIsLiquid !== false) {
      linkedLiquidReservedMinor += res.balanceInViewCurrencyMinor;
    } else {
      linkedIlliquidReservedMinor += res.balanceInViewCurrencyMinor;
    }
  }
  const reservedBalanceMinor = globalReservedMinor +
    linkedLiquidReservedMinor +
    linkedIlliquidReservedMinor;

  let committedBalanceMinor = 0n;
  let committedCount = 0;
  for (const exp of params.expenses) {
    if (exp.entryKind !== "EXPENSE") continue;
    const isConfirmedInHorizon =
      (exp.status === "PENDING" || exp.status === "PARTIALLY_SETTLED") &&
      exp.dueDate <= params.horizonEndDate;
    const isOverdueCommittedForecast = exp.status === "PLANNED" &&
      (exp.originType === "RECURRENCE" || exp.originType === "COMMITMENT") &&
      params.asOfDate !== undefined &&
      exp.dueDate < params.asOfDate;
    if (!isConfirmedInHorizon && !isOverdueCommittedForecast) continue;
    if (exp.remainingInViewCurrencyMinor > 0n) {
      committedBalanceMinor += exp.remainingInViewCurrencyMinor;
      committedCount += 1;
    }
  }

  for (const inv of params.creditCardInvoices ?? []) {
    if (inv.remainingInViewCurrencyMinor > 0n) {
      committedBalanceMinor += inv.remainingInViewCurrencyMinor;
      committedCount += 1;
    }
  }

  const freeBalanceMinor = bankBalanceMinor -
    reservedBalanceMinor -
    committedBalanceMinor;

  return {
    bankBalanceMinor,
    liquidBankBalanceMinor,
    illiquidBankBalanceMinor,
    reservedBalanceMinor,
    globalReservedMinor,
    linkedLiquidReservedMinor,
    linkedIlliquidReservedMinor,
    committedBalanceMinor,
    committedCount,
    freeBalanceMinor,
  };
}

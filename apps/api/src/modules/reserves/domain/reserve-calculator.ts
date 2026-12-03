import { type CivilDate, divideBigIntRoundHalfUp } from "@finance/money";

export interface ReserveMovementAmountRef {
  readonly direction: "IN" | "OUT" | string;
  readonly amountMinor: bigint;
}

/**
 * Derives exact reserve accumulated balance exclusively from the algebraic sum
 * of append-only reserve_movements: SUM(IN) - SUM(OUT) (ADR-012, RF-036.1).
 */
export function computeReserveDerivedBalanceMinor(
  movements: readonly ReserveMovementAmountRef[],
): bigint {
  let balance = 0n;
  for (const m of movements) {
    balance += m.direction === "IN" ? m.amountMinor : -m.amountMinor;
  }
  return balance;
}

/**
 * Computes deterministic ceiling monthly contribution needed to reach targetAmountMinor
 * by targetDate starting from referenceDate using integer BigInt math (RF-036.1, Cenário 08).
 */
export function computeSuggestedMonthlyContributionMinor(params: {
  status: string;
  targetAmountMinor: bigint | null;
  targetDate: CivilDate | null;
  accumulatedBalanceMinor: bigint;
  referenceDate: CivilDate;
}): bigint | null {
  if (
    params.status !== "ACTIVE" ||
    params.targetAmountMinor === null ||
    params.targetDate === null
  ) {
    return null;
  }

  if (params.accumulatedBalanceMinor >= params.targetAmountMinor) {
    return 0n;
  }

  const remaining = params.targetAmountMinor - params.accumulatedBalanceMinor;
  const rawMonths = (params.targetDate.year - params.referenceDate.year) * 12 +
    (params.targetDate.month - params.referenceDate.month) +
    1;
  const monthsRemaining = BigInt(Math.max(1, rawMonths));

  return (remaining + monthsRemaining - 1n) / monthsRemaining;
}

/**
 * Computes progress percentage in basis points (100.00% = 10000 bps) without floating point.
 */
export function computeProgressPercentBps(
  accumulatedBalanceMinor: bigint,
  targetAmountMinor: bigint | null,
): number | null {
  if (targetAmountMinor === null || targetAmountMinor <= 0n) {
    return null;
  }
  if (accumulatedBalanceMinor <= 0n) {
    return 0;
  }
  const bps = divideBigIntRoundHalfUp(
    accumulatedBalanceMinor * 10_000n,
    targetAmountMinor,
  );
  return Number(bps);
}

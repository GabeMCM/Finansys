import type {
  EffectiveEntryStatus,
  EntryStatus,
  SettlementMode,
} from "@finance/contracts";
import { DomainInvariantError } from "../../../shared/domain/errors.ts";

export interface LedgerMovementAmountRef {
  readonly direction: "IN" | "OUT" | string;
  readonly amountMinor: bigint;
}

/**
 * Computes deterministic derived account balance (RF-011):
 * initialBalanceMinor + SUM(IN) - SUM(OUT).
 */
export function computeDerivedBalanceMinor(
  initialBalanceMinor: bigint,
  movements: readonly LedgerMovementAmountRef[],
): bigint {
  let balance = initialBalanceMinor;
  for (const m of movements) {
    balance += m.direction === "IN" ? m.amountMinor : -m.amountMinor;
  }
  return balance;
}

/**
 * Computes operational OVERDUE status dynamically without batch jobs (section 4.2.A).
 */
export function computeEffectiveEntryStatus(
  status: EntryStatus,
  dueDate: string,
  todayInContextTz: string,
): EffectiveEntryStatus {
  if (
    (status === "PLANNED" ||
      status === "PENDING" ||
      status === "PARTIALLY_SETTLED") &&
    dueDate < todayInContextTz
  ) {
    return "OVERDUE";
  }
  return status;
}

/**
 * Pure domain transition for entry settlement (RF-014, RF-015, section 6.3).
 * Never mutates plannedAmountMinor.
 */
export function computeEntrySettlementTransition(params: {
  currentStatus: EntryStatus;
  plannedAmountMinor: bigint;
  currentSettledAmountMinor: bigint;
  settlementAmountMinor: bigint;
  mode: SettlementMode;
}): {
  nextSettledAmountMinor: bigint;
  nextStatus: "PARTIALLY_SETTLED" | "SETTLED";
} {
  if (
    params.currentStatus !== "PLANNED" &&
    params.currentStatus !== "PENDING" &&
    params.currentStatus !== "PARTIALLY_SETTLED"
  ) {
    throw new DomainInvariantError(
      `Não é possível liquidar um lançamento com status "${params.currentStatus}".`,
      "IMMUTABLE_SETTLED_ENTRY",
    );
  }

  if (params.settlementAmountMinor <= 0n) {
    throw new DomainInvariantError(
      "O valor da liquidação deve ser maior que zero.",
      "NEGATIVE_OR_ZERO_AMOUNT",
    );
  }

  const nextSettledAmountMinor = params.currentSettledAmountMinor +
    params.settlementAmountMinor;
  const nextStatus = params.mode === "FINAL" ||
      nextSettledAmountMinor >= params.plannedAmountMinor
    ? "SETTLED"
    : "PARTIALLY_SETTLED";

  return { nextSettledAmountMinor, nextStatus };
}

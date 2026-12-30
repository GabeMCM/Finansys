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

export function humanEntrySettlementBlockedStatusLabel(
  status: EntryStatus,
): string {
  switch (status) {
    case "SETTLED":
      return "já quitado";
    case "CANCELLED":
      return "cancelado";
    case "IGNORED":
      return "ignorado (não ocorreu)";
    default:
      return status;
  }
}

export function mapIgnoredFieldsFromRow(
  row: {
    ignoredAt: Date | null;
    ignoredByUserId: string | null;
    ignoredReason: string | null;
    statusBeforeIgnore: string | null;
  },
  ignoredByUserName?: string | null,
): {
  ignoredAt: string | null;
  ignoredByUserId: string | null;
  ignoredByUserName: string | null;
  ignoredReason: string | null;
  statusBeforeIgnore: "PLANNED" | "PENDING" | null;
} {
  return {
    ignoredAt: row.ignoredAt ? row.ignoredAt.toISOString() : null,
    ignoredByUserId: row.ignoredByUserId ?? null,
    ignoredByUserName: ignoredByUserName ?? null,
    ignoredReason: row.ignoredReason ?? null,
    statusBeforeIgnore: row.statusBeforeIgnore === "PLANNED" ||
        row.statusBeforeIgnore === "PENDING"
      ? row.statusBeforeIgnore
      : null,
  };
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
    const label = humanEntrySettlementBlockedStatusLabel(params.currentStatus);
    throw new DomainInvariantError(
      params.currentStatus === "IGNORED"
        ? "Esta previsão está marcada como ignorada. Restaure-a antes de registrar pagamento ou recebimento."
        : `Não é possível liquidar um lançamento ${label}.`,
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

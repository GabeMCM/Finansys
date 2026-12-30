import {
  computeIndexedAmountMinor,
  formatPercentageBpsBR,
  Money,
} from "@finance/money";

export interface RevenueBaseEntryLike {
  readonly entryKind: string;
  readonly status: string;
  readonly plannedAmountMinor: bigint;
  readonly settledAmountMinor: bigint;
}

export interface PostPaymentDivergenceEvaluation {
  readonly isFrozen: boolean;
  readonly referenceAmountMinor: bigint;
  readonly differenceMinor: bigint;
  readonly hasDivergence: boolean;
}

/**
 * Deterministic contribution of a single INCOME entry per PD-02 Option A:
 * - PLANNED / PENDING -> plannedAmountMinor
 * - SETTLED -> settledAmountMinor
 * - PARTIALLY_SETTLED -> max(plannedAmountMinor, settledAmountMinor)
 * - CANCELLED / IGNORED -> 0n
 */
export function resolveRevenueEntryBaseContributionMinor(
  entry: RevenueBaseEntryLike,
): bigint {
  if (entry.entryKind !== "INCOME") {
    return 0n;
  }
  switch (entry.status) {
    case "PLANNED":
    case "PENDING":
      return entry.plannedAmountMinor > 0n ? entry.plannedAmountMinor : 0n;
    case "SETTLED":
      return entry.settledAmountMinor > 0n ? entry.settledAmountMinor : 0n;
    case "PARTIALLY_SETTLED":
      return entry.settledAmountMinor > entry.plannedAmountMinor
        ? (entry.settledAmountMinor > 0n ? entry.settledAmountMinor : 0n)
        : (entry.plannedAmountMinor > 0n ? entry.plannedAmountMinor : 0n);
    case "CANCELLED":
    case "IGNORED":
    default:
      return 0n;
  }
}

/**
 * Pure BigInt ROUND_HALF_UP percentage calculation over baseMinor.
 */
export function computeIndexedExpenseAmountMinor(
  baseAmountMinor: bigint,
  percentageBps: number,
): bigint {
  return computeIndexedAmountMinor(baseAmountMinor, percentageBps);
}

/**
 * Evaluates whether an indexed expense is frozen (SETTLED or PARTIALLY_SETTLED)
 * and computes its divergence against the updated theoretical amount (ADR-030).
 */
export function evaluatePostPaymentDivergence(params: {
  readonly status: string;
  readonly plannedAmountMinor: bigint;
  readonly settledAmountMinor: bigint;
  readonly theoreticalAmountMinor: bigint;
}): PostPaymentDivergenceEvaluation {
  if (params.status === "SETTLED") {
    const ref = params.settledAmountMinor;
    const diff = params.theoreticalAmountMinor - ref;
    return {
      isFrozen: true,
      referenceAmountMinor: ref,
      differenceMinor: diff,
      hasDivergence: diff !== 0n,
    };
  }
  if (params.status === "PARTIALLY_SETTLED") {
    const ref = params.plannedAmountMinor;
    const diff = params.theoreticalAmountMinor - ref;
    return {
      isFrozen: true,
      referenceAmountMinor: ref,
      differenceMinor: diff,
      hasDivergence: diff !== 0n,
    };
  }
  const diff = params.theoreticalAmountMinor - params.plannedAmountMinor;
  return {
    isFrozen: false,
    referenceAmountMinor: params.plannedAmountMinor,
    differenceMinor: diff,
    hasDivergence: false,
  };
}

export function formatMoneyDisplayPT(
  amountMinor: bigint,
  currencyCode: string,
): string {
  const money = Money.fromMinor(amountMinor, currencyCode.trim());
  const decimal = money.toDecimalString();
  const neg = decimal.startsWith("-");
  const unsigned = neg ? decimal.slice(1) : decimal;
  const [intPart, fracPart] = unsigned.split(".");
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const numberPt = fracPart !== undefined ? `${grouped},${fracPart}` : grouped;
  const symbol = currencyCode.trim() === "BRL"
    ? "R$"
    : currencyCode.trim() === "USD"
    ? "US$"
    : currencyCode.trim();
  return `${neg ? "-" : ""}${symbol} ${numberPt}`;
}

export function formatIndexedFormulaLabelPT(
  percentageBps: number,
  targetLabel: string,
): string {
  return `${formatPercentageBpsBR(percentageBps)} sobre ${targetLabel}`;
}

export function formatYearMonthLabelPT(yearMonth: string): string {
  const [year, month] = yearMonth.split("-");
  const names = [
    "jan",
    "fev",
    "mar",
    "abr",
    "mai",
    "jun",
    "jul",
    "ago",
    "set",
    "out",
    "nov",
    "dez",
  ];
  const idx = Number(month) - 1;
  return `${names[idx] ?? month}/${year}`;
}

export function formatIndexedCycleExplanationPT(params: {
  readonly percentageBps: number;
  readonly targetLabel: string;
  readonly projectedBaseMinor: bigint;
  readonly computedMonthlyMinor: bigint;
  readonly currencyCode: string;
}): string {
  const pct = formatPercentageBpsBR(params.percentageBps);
  const baseFmt = formatMoneyDisplayPT(
    params.projectedBaseMinor,
    params.currencyCode,
  );
  const compFmt = formatMoneyDisplayPT(
    params.computedMonthlyMinor,
    params.currencyCode,
  );
  return `Calculado automaticamente como ${pct} da projeção de ${params.targetLabel} (${baseFmt}) = ${compFmt}/mês.`;
}

export function formatPostPaymentDivergenceMessagePT(params: {
  readonly expenseDescription: string;
  readonly competenceYearMonth: string;
  readonly currencyCode: string;
  readonly percentageBps: number;
  readonly referenceAmountMinor: bigint;
  readonly theoreticalAmountMinor: bigint;
  readonly differenceMinor: bigint;
}): string {
  const pct = formatPercentageBpsBR(params.percentageBps);
  const ymPt = formatYearMonthLabelPT(params.competenceYearMonth);
  const paidFmt = formatMoneyDisplayPT(
    params.referenceAmountMinor,
    params.currencyCode,
  );
  const theoFmt = formatMoneyDisplayPT(
    params.theoreticalAmountMinor,
    params.currencyCode,
  );
  const absDiffFmt = formatMoneyDisplayPT(
    params.differenceMinor < 0n
      ? -params.differenceMinor
      : params.differenceMinor,
    params.currencyCode,
  );
  const signedDiff = params.differenceMinor >= 0n
    ? `+${absDiffFmt}`
    : `-${absDiffFmt}`;
  return `A receita base de ${ymPt} mudou após o pagamento de "${params.expenseDescription}" (${pct}): valor pago/registrado ${paidFmt}; novo valor calculado seria ${theoFmt} (diferença de ${signedDiff}).`;
}

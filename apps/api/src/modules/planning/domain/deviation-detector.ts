import type { PendingDeviationDto } from "@finance/contracts";
import { divideBigIntRoundHalfUp, Money } from "@finance/money";

export interface SettledOccurrenceSample {
  readonly settledAmountMinor: bigint;
  readonly competenceDate: string;
  readonly dueDate: string;
}

/**
 * Evaluates whether a recurrence rule has 3 consecutive settled occurrences
 * diverging by >= 10% in the same direction relative to the rule's default amount (RF-026, PD-06).
 * Pure domain logic — never applies automatic changes.
 */
export function evaluateRecurrenceDeviation(params: {
  ruleDefaultAmountMinor: bigint;
  currencyCode: string;
  deviationDismissedUntil: string | null;
  settledSamplesDesc: readonly SettledOccurrenceSample[];
}): PendingDeviationDto | null {
  const {
    ruleDefaultAmountMinor,
    currencyCode,
    deviationDismissedUntil,
    settledSamplesDesc,
  } = params;

  if (ruleDefaultAmountMinor <= 0n) return null;

  const eligible = settledSamplesDesc.filter((s) =>
    !deviationDismissedUntil || s.dueDate > deviationDismissedUntil
  );

  if (eligible.length < 3) return null;
  const lastThree = eligible.slice(0, 3);

  let allAbove = true;
  let allBelow = true;

  for (const sample of lastThree) {
    const diff = sample.settledAmountMinor - ruleDefaultAmountMinor;
    const absDiff = diff < 0n ? -diff : diff;
    const meetsThreshold = absDiff * 10_000n >= ruleDefaultAmountMinor * 1_000n; // >= 10.00%
    if (!meetsThreshold) return null;

    if (diff <= 0n) allAbove = false;
    if (diff >= 0n) allBelow = false;
  }

  if (!allAbove && !allBelow) return null;

  const sum = lastThree[0].settledAmountMinor +
    lastThree[1].settledAmountMinor +
    lastThree[2].settledAmountMinor;
  const suggestedMinor = divideBigIntRoundHalfUp(sum, 3n);
  const deltaBps = Number(
    divideBigIntRoundHalfUp(
      (suggestedMinor - ruleDefaultAmountMinor) * 10_000n,
      ruleDefaultAmountMinor,
    ),
  );

  const avgFormatted = Money.fromMinor(suggestedMinor, currencyCode).format(
    "pt-BR",
  );
  const defaultFormatted = Money.fromMinor(
    ruleDefaultAmountMinor,
    currencyCode,
  ).format("pt-BR");
  const absPct = (Math.abs(deltaBps) / 100).toFixed(1).replace(".", ",");
  const directionWord = allAbove ? "acima" : "abaixo";

  return {
    direction: allAbove ? "ABOVE" : "BELOW",
    recentAverageMinor: Number(suggestedMinor),
    ruleDefaultAmountMinor: Number(ruleDefaultAmountMinor),
    deviationPercentBps: deltaBps,
    suggestedAmountMinor: Number(suggestedMinor),
    sampleCount: 3,
    effectiveFromDate: lastThree[0].dueDate,
    explanation:
      `A média realizada nas últimas 3 ocorrências (${avgFormatted}) está ${absPct}% ${directionWord} do valor padrão (${defaultFormatted}). Deseja atualizar as ocorrências futuras?`,
  };
}

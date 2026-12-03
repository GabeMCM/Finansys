import {
  type CivilDate,
  divideBigIntRoundHalfUp,
  parseDecimalStringToScaledBigInt,
} from "@finance/money";

export interface RolloverChargesSuggestion {
  readonly daysBetweenDueDates: number;
  readonly fineMinor: bigint;
  readonly interestMinor: bigint;
  readonly iofAdditionalMinor: bigint;
  readonly iofDailyMinor: bigint;
  readonly totalChargesMinor: bigint;
}

const RATE_SCALE = 6;
const PERCENT_DENOMINATOR = 100_000_000n; // 100 * 10^6
const MONTHLY_PRO_RATA_DENOMINATOR = 3_000_000_000n; // 30 * 100 * 10^6

export function parsePercentageRateToScaled(rateStr: string): bigint {
  const trimmed = rateStr.trim();
  if (!trimmed || trimmed === "0") return 0n;
  return parseDecimalStringToScaledBigInt(trimmed, RATE_SCALE, {
    allowExceedingPrecision: true,
  });
}

/**
 * Pure deterministic BigInt calculation of suggested rollover charges (PD-03 Option A, ADR-017):
 * - fineMinor = P * fineRate / 100
 * - interestMinor = P * monthlyInterestRate * days / (30 * 100)
 * - iofAdditionalMinor = P * iofAdditionalRate / 100
 * - iofDailyMinor = P * iofDailyRate * min(days, 365) / 100
 */
export function computeSuggestedRolloverCharges(params: {
  rolledPrincipalMinor: bigint;
  currentDueDate: CivilDate;
  nextDueDate: CivilDate;
  monthlyInterestRate: string;
  fineRate: string;
  iofDailyRate: string;
  iofAdditionalRate: string;
}): RolloverChargesSuggestion {
  const rawDiff = params.nextDueDate.diffDays(params.currentDueDate);
  const daysBetweenDueDates = Math.max(1, rawDiff);

  const p = params.rolledPrincipalMinor;
  if (p <= 0n) {
    return {
      daysBetweenDueDates,
      fineMinor: 0n,
      interestMinor: 0n,
      iofAdditionalMinor: 0n,
      iofDailyMinor: 0n,
      totalChargesMinor: 0n,
    };
  }

  const fineScaled = parsePercentageRateToScaled(params.fineRate);
  const interestScaled = parsePercentageRateToScaled(
    params.monthlyInterestRate,
  );
  const iofAddScaled = parsePercentageRateToScaled(params.iofAdditionalRate);
  const iofDailyScaled = parsePercentageRateToScaled(params.iofDailyRate);

  const fineMinor = divideBigIntRoundHalfUp(
    p * fineScaled,
    PERCENT_DENOMINATOR,
  );
  const interestMinor = divideBigIntRoundHalfUp(
    p * interestScaled * BigInt(daysBetweenDueDates),
    MONTHLY_PRO_RATA_DENOMINATOR,
  );
  const iofAdditionalMinor = divideBigIntRoundHalfUp(
    p * iofAddScaled,
    PERCENT_DENOMINATOR,
  );
  const effectiveIofDays = BigInt(Math.min(daysBetweenDueDates, 365));
  const iofDailyMinor = divideBigIntRoundHalfUp(
    p * iofDailyScaled * effectiveIofDays,
    PERCENT_DENOMINATOR,
  );

  const totalChargesMinor = fineMinor +
    interestMinor +
    iofAdditionalMinor +
    iofDailyMinor;

  return {
    daysBetweenDueDates,
    fineMinor,
    interestMinor,
    iofAdditionalMinor,
    iofDailyMinor,
    totalChargesMinor,
  };
}

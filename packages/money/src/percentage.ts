import { MoneyError } from "./errors.ts";
import {
  divideBigIntRoundHalfUp,
  parseDecimalStringToScaledBigInt,
} from "./money.ts";

export const MIN_PERCENTAGE_BPS = 1;
export const MAX_PERCENTAGE_BPS = 10_000;
export const PERCENTAGE_BPS_DENOMINATOR = 10_000n;

/**
 * Validates that a percentage basis-points integer is strictly inside [1, 10000]
 * (0,01% to 100,00% per PD-05).
 */
export function assertValidPercentageBps(percentageBps: number): void {
  if (
    !Number.isInteger(percentageBps) ||
    percentageBps < MIN_PERCENTAGE_BPS ||
    percentageBps > MAX_PERCENTAGE_BPS
  ) {
    throw new MoneyError(
      "INVALID_AMOUNT",
      `Percentual em basis points inválido (${percentageBps}). Permitido entre ${MIN_PERCENTAGE_BPS} (0,01%) e ${MAX_PERCENTAGE_BPS} (100,00%).`,
    );
  }
}

/**
 * Computes percentage of a BigInt minor amount using deterministic ROUND_HALF_UP.
 * Never uses binary floating-point numbers.
 */
export function computeIndexedAmountMinor(
  baseAmountMinor: bigint,
  percentageBps: number,
): bigint {
  assertValidPercentageBps(percentageBps);
  if (baseAmountMinor <= 0n) {
    return 0n;
  }
  return divideBigIntRoundHalfUp(
    baseAmountMinor * BigInt(percentageBps),
    PERCENTAGE_BPS_DENOMINATOR,
  );
}

/**
 * Alias for computeIndexedAmountMinor.
 */
export function computePercentageOfMinor(
  baseAmountMinor: bigint,
  percentageBps: number,
): bigint {
  return computeIndexedAmountMinor(baseAmountMinor, percentageBps);
}

/**
 * Parses a localized or canonical percentage representation (e.g. "30", "30,00%", "33.33")
 * into exact integer basis points [1..10000] without binary float arithmetic.
 */
export function parsePercentageBps(input: string | number): number {
  const raw = typeof input === "number"
    ? (Number.isFinite(input) ? input.toString() : "")
    : input;

  let cleaned = raw.trim().replace(/%/g, "").replace(/\s+/g, "");
  if (!cleaned) {
    throw new MoneyError(
      "INVALID_DECIMAL_STRING",
      "Percentual não pode estar vazio.",
    );
  }

  // Handle Brazilian comma decimal (and strip optional thousand separators if both ',' and '.' appear)
  if (cleaned.includes(",") && cleaned.includes(".")) {
    cleaned = cleaned.replace(/\./g, "").replace(",", ".");
  } else if (cleaned.includes(",")) {
    cleaned = cleaned.replace(",", ".");
  }

  const scaled = parseDecimalStringToScaledBigInt(cleaned, 2);
  const bps = Number(scaled);
  assertValidPercentageBps(bps);
  return bps;
}

/**
 * Formats basis points (1..10000) in Brazilian display format (e.g. 3000 -> "30,00%").
 */
export function formatPercentageBpsBR(percentageBps: number): string {
  assertValidPercentageBps(percentageBps);
  const whole = Math.floor(percentageBps / 100);
  const frac = percentageBps % 100;
  return `${whole},${String(frac).padStart(2, "0")}%`;
}

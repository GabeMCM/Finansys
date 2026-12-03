import { CurrencyRegistry } from "./currency.ts";
import { MoneyError } from "./errors.ts";
import {
  divideBigIntRoundHalfUp,
  Money,
  parseDecimalStringToScaledBigInt,
  pow10BigInt,
} from "./money.ts";

export const FX_RATE_SCALE = 8;
export const FX_RATE_DENOMINATOR = 100_000_000n; // 10^8

/**
 * Formats a scaled (10^8) BigInt rate into canonical 8-decimal string (e.g. "5.50000000").
 */
export function formatScaledRate(rateScaled: bigint): string {
  if (rateScaled <= 0n) {
    throw new MoneyError(
      "INVALID_RATE",
      `Exchange rate must be positive, got: ${rateScaled}.`,
    );
  }
  const whole = rateScaled / FX_RATE_DENOMINATOR;
  const frac = (rateScaled % FX_RATE_DENOMINATOR).toString().padStart(
    FX_RATE_SCALE,
    "0",
  );
  return `${whole.toString()}.${frac}`;
}

/**
 * Parses a positive canonical exchange rate string into a BigInt scaled by 10^8.
 */
export function parseRateToScaledBigInt(rateStr: string): bigint {
  const scaled = parseDecimalStringToScaledBigInt(rateStr, FX_RATE_SCALE, {
    allowExceedingPrecision: false,
  });
  if (scaled <= 0n) {
    throw new MoneyError(
      "INVALID_RATE",
      `Exchange rate must be positive, got: "${rateStr}".`,
    );
  }
  return scaled;
}

/**
 * Value Object representing an exact currency exchange rate scaled at 10^8 (ADR-003).
 * Semantics: 1 unit of baseCurrency = rate units of quoteCurrency.
 */
export class ExchangeRate {
  readonly baseCurrency: string;
  readonly quoteCurrency: string;
  readonly rateScaled: bigint;

  private constructor(
    baseCurrency: string,
    quoteCurrency: string,
    rateScaled: bigint,
  ) {
    if (rateScaled <= 0n) {
      throw new MoneyError(
        "INVALID_RATE",
        "Exchange rate must be strictly positive.",
      );
    }
    this.baseCurrency = baseCurrency;
    this.quoteCurrency = quoteCurrency;
    this.rateScaled = rateScaled;
  }

  static of(
    baseCurrency: string,
    quoteCurrency: string,
    rate: string | bigint,
  ): ExchangeRate {
    const base = CurrencyRegistry.get(baseCurrency).code;
    const quote = CurrencyRegistry.get(quoteCurrency).code;
    const scaled = typeof rate === "bigint"
      ? rate
      : parseRateToScaledBigInt(rate);
    if (base === quote && scaled !== FX_RATE_DENOMINATOR) {
      throw new MoneyError(
        "INVALID_RATE",
        `Identity exchange rate for ${base}/${quote} must equal 1.00000000.`,
      );
    }
    return new ExchangeRate(base, quote, scaled);
  }

  static identity(currencyCode: string): ExchangeRate {
    const code = CurrencyRegistry.get(currencyCode).code;
    return new ExchangeRate(code, code, FX_RATE_DENOMINATOR);
  }

  get rateString(): string {
    return formatScaledRate(this.rateScaled);
  }

  /**
   * Computes inverse rate (quote -> base) rounded to scale 10^8 with ROUND_HALF_UP.
   */
  invert(): ExchangeRate {
    const invertedScaled = divideBigIntRoundHalfUp(
      FX_RATE_DENOMINATOR * FX_RATE_DENOMINATOR,
      this.rateScaled,
    );
    if (invertedScaled <= 0n) {
      throw new MoneyError(
        "INVALID_RATE",
        "Inverted exchange rate underflowed to zero.",
      );
    }
    return new ExchangeRate(
      this.quoteCurrency,
      this.baseCurrency,
      invertedScaled,
    );
  }

  toString(): string {
    return `1 ${this.baseCurrency} = ${this.rateString} ${this.quoteCurrency}`;
  }
}

/**
 * Deterministically converts Money to a target currency using BigInt scaled arithmetic
 * and ROUND_HALF_UP, accurately handling differing minor_units (e.g. USD 2 -> JPY 0 -> KWD 3).
 *
 * When `rate` is a string, it represents: 1 unit of `amount.currencyCode` = `rate` units of `targetCurrency`.
 * When `rate` is an `ExchangeRate`, it validates matching base/quote (or automatically uses inverse if reversed).
 */
export function convertMoney(
  amount: Money,
  targetCurrency: string,
  rate: string | ExchangeRate,
): Money {
  const targetMeta = CurrencyRegistry.get(targetCurrency);

  if (amount.currencyCode === targetMeta.code) {
    if (typeof rate === "string") {
      const parsed = parseRateToScaledBigInt(rate);
      if (parsed !== FX_RATE_DENOMINATOR) {
        throw new MoneyError(
          "INVALID_RATE",
          `Same-currency conversion (${targetMeta.code}) requires rate 1.00000000.`,
        );
      }
    } else if (rate.rateScaled !== FX_RATE_DENOMINATOR) {
      throw new MoneyError(
        "INVALID_RATE",
        `Same-currency conversion (${targetMeta.code}) requires rate 1.00000000.`,
      );
    }
    return amount;
  }

  let effectiveRateScaled: bigint;
  if (typeof rate === "string") {
    effectiveRateScaled = parseRateToScaledBigInt(rate);
  } else if (
    rate.baseCurrency === amount.currencyCode &&
    rate.quoteCurrency === targetMeta.code
  ) {
    effectiveRateScaled = rate.rateScaled;
  } else if (
    rate.baseCurrency === targetMeta.code &&
    rate.quoteCurrency === amount.currencyCode
  ) {
    effectiveRateScaled = rate.invert().rateScaled;
  } else {
    throw new MoneyError(
      "CURRENCY_MISMATCH",
      `Exchange rate ${rate.baseCurrency}/${rate.quoteCurrency} cannot convert ${amount.currencyCode} to ${targetMeta.code}.`,
    );
  }

  if (amount.isZero()) {
    return Money.zero(targetMeta.code);
  }

  // targetMinor = roundHalfUp((amountMinor * rateScaled * 10^targetMinorUnits) / (10^sourceMinorUnits * 10^8))
  const numerator = amount.amountMinor * effectiveRateScaled *
    pow10BigInt(targetMeta.minorUnits);
  const denominator = pow10BigInt(amount.minorUnits) * FX_RATE_DENOMINATOR;
  const convertedMinor = divideBigIntRoundHalfUp(numerator, denominator);

  return Money.fromMinor(convertedMinor, targetMeta.code);
}

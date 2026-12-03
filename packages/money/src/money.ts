import {
  type CurrencyMetadata,
  CurrencyRegistry,
  type MinorUnits,
} from "./currency.ts";
import { MoneyError } from "./errors.ts";

/**
 * Operational domain bound per ADR-003: |amount_minor| <= 10^14,
 * safely inside JS SafeInteger (9 * 10^15) and PostgreSQL BIGINT.
 */
export const MAX_SAFE_MINOR_UNITS = 100_000_000_000_000n;

const CANONICAL_DECIMAL_REGEX = /^([+-])?(?:(\d+)(?:\.(\d+))?|\.(\d+))$/;

/**
 * Deterministic ROUND_HALF_UP (half away from zero) integer division using BigInt.
 * Never uses binary floating point.
 */
export function divideBigIntRoundHalfUp(
  numerator: bigint,
  denominator: bigint,
): bigint {
  if (denominator === 0n) {
    throw new MoneyError("DIVISION_BY_ZERO", "Cannot divide BigInt by zero.");
  }

  let num = numerator;
  let den = denominator;
  if (den < 0n) {
    num = -num;
    den = -den;
  }

  if (num === 0n) {
    return 0n;
  }

  const sign = num < 0n ? -1n : 1n;
  const absNum = num < 0n ? -num : num;
  let quotient = absNum / den;
  const remainder = absNum % den;

  if (remainder * 2n >= den) {
    quotient += 1n;
  }

  return quotient === 0n ? 0n : sign * quotient;
}

/**
 * Parses a canonical decimal string (e.g. "5.50", "-240.00", ".5") into a scaled BigInt
 * without ever using parseFloat or Number floating-point arithmetic.
 */
export function parseDecimalStringToScaledBigInt(
  input: string,
  targetScale: number,
  options?: { allowExceedingPrecision?: boolean },
): bigint {
  if (!Number.isInteger(targetScale) || targetScale < 0 || targetScale > 18) {
    throw new MoneyError(
      "INVALID_DECIMAL_STRING",
      `Invalid decimal scale: ${targetScale}.`,
    );
  }

  const trimmed = input.trim();
  const match = CANONICAL_DECIMAL_REGEX.exec(trimmed);
  if (!match) {
    throw new MoneyError(
      "INVALID_DECIMAL_STRING",
      `Invalid canonical decimal string: "${input}".`,
    );
  }

  const sign = match[1] === "-" ? -1n : 1n;
  const intPart = match[2] ?? "0";
  const fracPart = match[3] ?? match[4] ?? "";

  if (fracPart.length > targetScale && !options?.allowExceedingPrecision) {
    throw new MoneyError(
      "PRECISION_EXCEEDED",
      `Decimal "${input}" has ${fracPart.length} fractional digits, exceeding maximum scale ${targetScale}.`,
    );
  }

  const combinedDigits = intPart + fracPart;
  const rawBigInt = BigInt(combinedDigits);
  if (rawBigInt === 0n) {
    return 0n;
  }

  if (fracPart.length === targetScale) {
    return sign * rawBigInt;
  }

  if (fracPart.length < targetScale) {
    const multiplier = 10n ** BigInt(targetScale - fracPart.length);
    return sign * rawBigInt * multiplier;
  }

  const divisor = 10n ** BigInt(fracPart.length - targetScale);
  return divideBigIntRoundHalfUp(sign * rawBigInt, divisor);
}

/**
 * Parses a decimal string into exact integer value + actual scale (digits after decimal point).
 */
export function parseExactDecimal(
  input: string,
): { scaled: bigint; scale: number } {
  const trimmed = input.trim();
  const match = CANONICAL_DECIMAL_REGEX.exec(trimmed);
  if (!match) {
    throw new MoneyError(
      "INVALID_DECIMAL_STRING",
      `Invalid canonical decimal string: "${input}".`,
    );
  }

  const sign = match[1] === "-" ? -1n : 1n;
  const intPart = match[2] ?? "0";
  const fracPart = match[3] ?? match[4] ?? "";
  const raw = BigInt(intPart + fracPart);
  return {
    scaled: raw === 0n ? 0n : sign * raw,
    scale: fracPart.length,
  };
}

export function pow10BigInt(exponent: number): bigint {
  return 10n ** BigInt(exponent);
}

function assertSafeMinorBound(amountMinor: bigint): void {
  const abs = amountMinor < 0n ? -amountMinor : amountMinor;
  if (abs > MAX_SAFE_MINOR_UNITS) {
    throw new MoneyError(
      "AMOUNT_OVERFLOW",
      `Monetary amount ${amountMinor} exceeds safe domain limit of ${MAX_SAFE_MINOR_UNITS}.`,
    );
  }
}

export interface MoneyJSON {
  readonly amountMinor: number;
  readonly currencyCode: string;
}

export interface MoneyVariance {
  readonly absolute: Money;
  readonly percentageBps: number | null;
  readonly formattedPercent: string | null;
}

/**
 * Immutable Value Object representing an exact monetary amount in minor subunits
 * paired with its ISO-4217 currency code (ADR-003).
 */
export class Money {
  readonly amountMinor: bigint;
  readonly currencyCode: string;
  readonly minorUnits: MinorUnits;

  private constructor(amountMinor: bigint, currency: CurrencyMetadata) {
    assertSafeMinorBound(amountMinor);
    this.amountMinor = amountMinor === 0n ? 0n : amountMinor;
    this.currencyCode = currency.code;
    this.minorUnits = currency.minorUnits;
  }

  static fromMinor(amountMinor: bigint | number, currencyCode: string): Money {
    const currency = CurrencyRegistry.get(currencyCode);
    let normalized: bigint;
    if (typeof amountMinor === "number") {
      if (
        !Number.isFinite(amountMinor) || !Number.isInteger(amountMinor) ||
        !Number.isSafeInteger(amountMinor)
      ) {
        throw new MoneyError(
          "INVALID_AMOUNT",
          `Numeric minor amount must be a safe integer, received: ${amountMinor}.`,
        );
      }
      normalized = BigInt(amountMinor);
    } else {
      normalized = amountMinor;
    }
    return new Money(normalized, currency);
  }

  static zero(currencyCode: string): Money {
    return Money.fromMinor(0n, currencyCode);
  }

  /**
   * Parses a canonical decimal string (dot as decimal separator, e.g. "240.00")
   * directly into minor subunits using BigInt string math.
   */
  static fromDecimalString(
    decimalValue: string,
    currencyCode: string,
    options?: { allowRounding?: boolean },
  ): Money {
    const currency = CurrencyRegistry.get(currencyCode);
    const minor = parseDecimalStringToScaledBigInt(
      decimalValue,
      currency.minorUnits,
      {
        allowExceedingPrecision: options?.allowRounding ?? false,
      },
    );
    return new Money(minor, currency);
  }

  /**
   * Parses user-typed masked currency input (e.g. "R$ 1.234,56" or "$1,234.56")
   * without using parseFloat.
   */
  static fromMaskedInput(
    rawInput: string,
    currencyCode: string,
    decimalSeparator: "," | "." = ",",
  ): Money {
    const currency = CurrencyRegistry.get(currencyCode);
    const cleaned = rawInput.replace(/[^\d.,+-]/g, "").trim();
    if (!cleaned) {
      throw new MoneyError(
        "INVALID_DECIMAL_STRING",
        `Empty masked monetary input: "${rawInput}".`,
      );
    }

    const canonical = decimalSeparator === ","
      ? cleaned.replace(/\./g, "").replace(",", ".")
      : cleaned.replace(/,/g, "");

    const minor = parseDecimalStringToScaledBigInt(
      canonical,
      currency.minorUnits,
      {
        allowExceedingPrecision: false,
      },
    );
    return new Money(minor, currency);
  }

  static sum(items: readonly Money[], currencyCode?: string): Money {
    if (items.length === 0) {
      if (!currencyCode) {
        throw new MoneyError(
          "INVALID_CURRENCY",
          "Currency code is required when summing empty list.",
        );
      }
      return Money.zero(currencyCode);
    }
    const targetCode = currencyCode
      ? CurrencyRegistry.normalizeCode(currencyCode)
      : items[0].currencyCode;
    let total = 0n;
    for (const item of items) {
      if (item.currencyCode !== targetCode) {
        throw new MoneyError(
          "CURRENCY_MISMATCH",
          `Cannot sum ${item.currencyCode} with ${targetCode}.`,
        );
      }
      total += item.amountMinor;
      assertSafeMinorBound(total);
    }
    return Money.fromMinor(total, targetCode);
  }

  /**
   * Calculates planned vs. actual variance without modifying either amount (RF-015).
   * Example: planned 200.00, settled 240.00 => absolute +40.00, percentageBps +2000 (+20.00%).
   */
  static variance(planned: Money, settled: Money): MoneyVariance {
    planned.assertSameCurrency(settled);
    const absolute = settled.subtract(planned);
    if (planned.amountMinor === 0n) {
      return {
        absolute,
        percentageBps: null,
        formattedPercent: null,
      };
    }

    // 100.00% = 10000 bps
    const bpsBigInt = divideBigIntRoundHalfUp(
      absolute.amountMinor * 10_000n,
      planned.amountMinor,
    );
    const bps = Number(bpsBigInt);
    const sign = bps > 0 ? "+" : bps < 0 ? "-" : "";
    const absBps = Math.abs(bps);
    const whole = Math.floor(absBps / 100);
    const frac = String(absBps % 100).padStart(2, "0");

    return {
      absolute,
      percentageBps: bps,
      formattedPercent: `${sign}${whole}.${frac}%`,
    };
  }

  assertSameCurrency(other: Money): void {
    if (this.currencyCode !== other.currencyCode) {
      throw new MoneyError(
        "CURRENCY_MISMATCH",
        `Currency mismatch: expected ${this.currencyCode}, got ${other.currencyCode}.`,
      );
    }
  }

  isZero(): boolean {
    return this.amountMinor === 0n;
  }

  isPositive(): boolean {
    return this.amountMinor > 0n;
  }

  isNegative(): boolean {
    return this.amountMinor < 0n;
  }

  abs(): Money {
    return this.amountMinor < 0n
      ? Money.fromMinor(-this.amountMinor, this.currencyCode)
      : this;
  }

  negate(): Money {
    return Money.fromMinor(-this.amountMinor, this.currencyCode);
  }

  equals(other: Money): boolean {
    return this.currencyCode === other.currencyCode &&
      this.amountMinor === other.amountMinor;
  }

  compare(other: Money): -1 | 0 | 1 {
    this.assertSameCurrency(other);
    if (this.amountMinor < other.amountMinor) return -1;
    if (this.amountMinor > other.amountMinor) return 1;
    return 0;
  }

  greaterThan(other: Money): boolean {
    return this.compare(other) === 1;
  }

  greaterThanOrEqual(other: Money): boolean {
    return this.compare(other) >= 0;
  }

  lessThan(other: Money): boolean {
    return this.compare(other) === -1;
  }

  lessThanOrEqual(other: Money): boolean {
    return this.compare(other) <= 0;
  }

  add(other: Money): Money {
    this.assertSameCurrency(other);
    return Money.fromMinor(
      this.amountMinor + other.amountMinor,
      this.currencyCode,
    );
  }

  subtract(other: Money): Money {
    this.assertSameCurrency(other);
    return Money.fromMinor(
      this.amountMinor - other.amountMinor,
      this.currencyCode,
    );
  }

  multiplyByInteger(factor: bigint | number): Money {
    let f: bigint;
    if (typeof factor === "number") {
      if (!Number.isInteger(factor) || !Number.isSafeInteger(factor)) {
        throw new MoneyError(
          "INVALID_AMOUNT",
          `Integer multiplier required, got: ${factor}.`,
        );
      }
      f = BigInt(factor);
    } else {
      f = factor;
    }
    return Money.fromMinor(this.amountMinor * f, this.currencyCode);
  }

  /**
   * Multiplies monetary amount by an exact decimal string using BigInt arithmetic
   * with ROUND_HALF_UP rounding.
   */
  multiplyByDecimal(decimalFactor: string): Money {
    const { scaled, scale } = parseExactDecimal(decimalFactor);
    if (scale === 0) {
      return Money.fromMinor(this.amountMinor * scaled, this.currencyCode);
    }
    const denominator = pow10BigInt(scale);
    const resultMinor = divideBigIntRoundHalfUp(
      this.amountMinor * scaled,
      denominator,
    );
    return Money.fromMinor(resultMinor, this.currencyCode);
  }

  /**
   * Computes percentage expressed in basis points (10000 bps = 100.00%) with ROUND_HALF_UP.
   */
  percentageBps(bps: bigint | number): Money {
    let b: bigint;
    if (typeof bps === "number") {
      if (!Number.isInteger(bps) || !Number.isSafeInteger(bps)) {
        throw new MoneyError(
          "INVALID_AMOUNT",
          `Integer bps required, got: ${bps}.`,
        );
      }
      b = BigInt(bps);
    } else {
      b = bps;
    }
    const resultMinor = divideBigIntRoundHalfUp(this.amountMinor * b, 10_000n);
    return Money.fromMinor(resultMinor, this.currencyCode);
  }

  /**
   * Computes percentage from a percentage decimal string (e.g. "2.5" => 2.5% => factor 0.025)
   * using BigInt ROUND_HALF_UP.
   */
  percentageDecimal(percentStr: string): Money {
    const { scaled, scale } = parseExactDecimal(percentStr);
    const denominator = pow10BigInt(scale + 2);
    const resultMinor = divideBigIntRoundHalfUp(
      this.amountMinor * scaled,
      denominator,
    );
    return Money.fromMinor(resultMinor, this.currencyCode);
  }

  toSafeNumber(): number {
    assertSafeMinorBound(this.amountMinor);
    return Number(this.amountMinor);
  }

  toDecimalString(): string {
    const isNeg = this.amountMinor < 0n;
    const abs = isNeg ? -this.amountMinor : this.amountMinor;
    if (this.minorUnits === 0) {
      return `${isNeg ? "-" : ""}${abs.toString()}`;
    }

    const base = pow10BigInt(this.minorUnits);
    const whole = abs / base;
    const frac = (abs % base).toString().padStart(this.minorUnits, "0");
    return `${isNeg ? "-" : ""}${whole.toString()}.${frac}`;
  }

  /**
   * Formats money for display using Intl.NumberFormat with a decimal string input,
   * avoiding IEEE-754 number precision conversion.
   */
  format(locale = "pt-BR"): string {
    const decimal = this.toDecimalString() as unknown as number;
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: this.currencyCode,
      minimumFractionDigits: this.minorUnits,
      maximumFractionDigits: this.minorUnits,
    }).format(decimal);
  }

  toJSON(): MoneyJSON {
    return {
      amountMinor: this.toSafeNumber(),
      currencyCode: this.currencyCode,
    };
  }

  toString(): string {
    return `${this.currencyCode} ${this.toDecimalString()}`;
  }
}

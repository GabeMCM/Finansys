import { MoneyError } from "./errors.ts";
import { Money } from "./money.ts";

/**
 * Deterministic installment splitter with zero repeating decimals (PD-05 Option A, ADR-003).
 *
 * Residual minor units are strictly allocated to the FIRST installment:
 * - base = totalMinor / BigInt(n)
 * - remainder = totalMinor % BigInt(n)
 * - installment[0] = base + remainder
 * - installment[1..n-1] = base
 *
 * Invariant: sum(installments) === totalMinor always holds, including for negative/refund values.
 */
export class InstallmentSplitter {
  static splitMinor(
    totalMinor: bigint,
    installmentsCount: number,
  ): readonly bigint[] {
    if (!Number.isInteger(installmentsCount) || installmentsCount < 1) {
      throw new MoneyError(
        "INVALID_INSTALLMENTS",
        `Installments count must be a positive integer >= 1, received: ${installmentsCount}.`,
      );
    }

    const count = BigInt(installmentsCount);
    const base = totalMinor / count;
    const remainder = totalMinor % count;

    const result: bigint[] = new Array(installmentsCount);
    const first = base + remainder;
    result[0] = first === 0n ? 0n : first;

    const rest = base === 0n ? 0n : base;
    for (let i = 1; i < installmentsCount; i++) {
      result[i] = rest;
    }

    return result;
  }

  static split(total: Money, installmentsCount: number): readonly Money[] {
    const splitMinors = InstallmentSplitter.splitMinor(
      total.amountMinor,
      installmentsCount,
    );
    return splitMinors.map((minor) =>
      Money.fromMinor(minor, total.currencyCode)
    );
  }
}

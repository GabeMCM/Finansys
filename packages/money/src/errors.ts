export type MoneyErrorCode =
  | "INVALID_CURRENCY"
  | "CURRENCY_MISMATCH"
  | "INVALID_AMOUNT"
  | "AMOUNT_OVERFLOW"
  | "INVALID_DECIMAL_STRING"
  | "PRECISION_EXCEEDED"
  | "INVALID_RATE"
  | "INVALID_INSTALLMENTS"
  | "INVALID_CIVIL_DATE"
  | "DIVISION_BY_ZERO";

/**
 * Explicit domain error for deterministic monetary and calendar operations.
 */
export class MoneyError extends Error {
  readonly code: MoneyErrorCode;

  constructor(code: MoneyErrorCode, message: string) {
    super(message);
    this.name = "MoneyError";
    this.code = code;
  }
}

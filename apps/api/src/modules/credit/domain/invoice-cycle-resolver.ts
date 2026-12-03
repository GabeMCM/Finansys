import { CivilDate, daysInMonth } from "@finance/money";

export interface InvoiceCycleDates {
  readonly referenceYear: number;
  readonly referenceMonth: number;
  readonly referenceYearMonth: string;
  readonly closingDate: CivilDate;
  readonly dueDate: CivilDate;
}

export function addCalendarMonths(
  referenceYear: number,
  referenceMonth: number,
  offsetMonths: number,
): { referenceYear: number; referenceMonth: number } {
  const totalMonths = referenceYear * 12 + (referenceMonth - 1) + offsetMonths;
  const year = Math.floor(totalMonths / 12);
  const month = ((totalMonths % 12) + 12) % 12 + 1;
  return { referenceYear: year, referenceMonth: month };
}

export function formatReferenceYearMonth(
  referenceYear: number,
  referenceMonth: number,
): string {
  return `${String(referenceYear).padStart(4, "0")}-${
    String(referenceMonth).padStart(2, "0")
  }`;
}

/**
 * Resolves deterministic civil closingDate and dueDate for a card cycle indexed
 * by its due date period (referenceYear, referenceMonth) without date drift (ADR-016).
 */
export function resolveInvoiceCycleDates(
  closingDay: number,
  dueDay: number,
  referenceYear: number,
  referenceMonth: number,
): InvoiceCycleDates {
  const clampedDue = Math.min(
    dueDay,
    daysInMonth(referenceYear, referenceMonth),
  );
  const dueDate = CivilDate.fromParts(
    referenceYear,
    referenceMonth,
    clampedDue,
  );

  const closingPeriod = dueDay > closingDay
    ? { referenceYear, referenceMonth }
    : addCalendarMonths(referenceYear, referenceMonth, -1);

  const clampedClose = Math.min(
    closingDay,
    daysInMonth(closingPeriod.referenceYear, closingPeriod.referenceMonth),
  );
  const closingDate = CivilDate.fromParts(
    closingPeriod.referenceYear,
    closingPeriod.referenceMonth,
    clampedClose,
  );

  return {
    referenceYear,
    referenceMonth,
    referenceYearMonth: formatReferenceYearMonth(referenceYear, referenceMonth),
    closingDate,
    dueDate,
  };
}

/**
 * Suggests the target invoice period for a purchase date using cutoff rule (PD-01 Option A):
 * - purchaseDate < closingDate of purchase month -> closes in purchase month
 * - purchaseDate >= closingDate of purchase month -> closes in next calendar month
 */
export function suggestTargetInvoicePeriod(
  closingDay: number,
  dueDay: number,
  purchaseDate: CivilDate,
): InvoiceCycleDates {
  const closeInPurchaseMonth = CivilDate.fromParts(
    purchaseDate.year,
    purchaseDate.month,
    Math.min(closingDay, daysInMonth(purchaseDate.year, purchaseDate.month)),
  );

  const closingPeriod = purchaseDate.compare(closeInPurchaseMonth) < 0
    ? { referenceYear: purchaseDate.year, referenceMonth: purchaseDate.month }
    : addCalendarMonths(purchaseDate.year, purchaseDate.month, 1);

  const duePeriod = dueDay > closingDay ? closingPeriod : addCalendarMonths(
    closingPeriod.referenceYear,
    closingPeriod.referenceMonth,
    1,
  );

  return resolveInvoiceCycleDates(
    closingDay,
    dueDay,
    duePeriod.referenceYear,
    duePeriod.referenceMonth,
  );
}

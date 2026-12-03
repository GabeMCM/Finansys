import { MoneyError } from "./errors.ts";

const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new MoneyError("INVALID_CIVIL_DATE", `Invalid month: ${month}.`);
  }
  if (month === 2 && isLeapYear(year)) {
    return 29;
  }
  return DAYS_IN_MONTH[month - 1];
}

/**
 * Converts a Gregorian calendar date to Rata Die (days since 0001-01-01 = 1)
 * using Howard Hinnant's civil-from-days / days-from-civil algorithm.
 * Pure integer arithmetic immune to UTC/local timezone shifts.
 */
function toEpochDays(year: number, month: number, day: number): number {
  const y = year - (month <= 2 ? 1 : 0);
  const era = Math.floor(y >= 0 ? y / 400 : (y - 399) / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day -
    1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function fromEpochDays(
  days: number,
): { year: number; month: number; day: number } {
  const z = days + 719468;
  const era = Math.floor(z >= 0 ? z / 146097 : (z - 146096) / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) -
      Math.floor(doe / 146096)) / 365,
  );
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp + (mp < 10 ? 3 : -9);
  const year = y + (month <= 2 ? 1 : 0);
  return { year, month, day };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function pad4(n: number): string {
  return String(n).padStart(4, "0");
}

/**
 * Timezone-independent calendar date ("YYYY-MM-DD") for financial dates
 * such as competence_date, due_date, movement_date and rate_date (RNF-014, ADR-003).
 */
export class CivilDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;

  private constructor(year: number, month: number, day: number) {
    this.year = year;
    this.month = month;
    this.day = day;
  }

  static fromParts(year: number, month: number, day: number): CivilDate {
    if (
      !Number.isInteger(year) ||
      !Number.isInteger(month) ||
      !Number.isInteger(day) ||
      year < 1 ||
      year > 9999 ||
      month < 1 ||
      month > 12
    ) {
      throw new MoneyError(
        "INVALID_CIVIL_DATE",
        `Invalid civil date parts: ${year}-${month}-${day}.`,
      );
    }
    const maxDay = daysInMonth(year, month);
    if (day < 1 || day > maxDay) {
      throw new MoneyError(
        "INVALID_CIVIL_DATE",
        `Day ${day} is out of range for ${pad4(year)}-${pad2(month)}.`,
      );
    }
    return new CivilDate(year, month, day);
  }

  static parse(isoDate: string): CivilDate {
    const match = ISO_DATE_REGEX.exec(isoDate.trim());
    if (!match) {
      throw new MoneyError(
        "INVALID_CIVIL_DATE",
        `Invalid civil date format "${isoDate}". Expected YYYY-MM-DD.`,
      );
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    return CivilDate.fromParts(year, month, day);
  }

  static isValid(isoDate: string): boolean {
    try {
      CivilDate.parse(isoDate);
      return true;
    } catch {
      return false;
    }
  }

  static today(timeZone = "UTC"): CivilDate {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    return CivilDate.parse(formatter.format(new Date()));
  }

  toString(): string {
    return `${pad4(this.year)}-${pad2(this.month)}-${pad2(this.day)}`;
  }

  toJSON(): string {
    return this.toString();
  }

  yearMonth(): string {
    return `${pad4(this.year)}-${pad2(this.month)}`;
  }

  equals(other: CivilDate): boolean {
    return this.year === other.year && this.month === other.month &&
      this.day === other.day;
  }

  compare(other: CivilDate): -1 | 0 | 1 {
    if (this.year !== other.year) return this.year < other.year ? -1 : 1;
    if (this.month !== other.month) return this.month < other.month ? -1 : 1;
    if (this.day !== other.day) return this.day < other.day ? -1 : 1;
    return 0;
  }

  isBefore(other: CivilDate): boolean {
    return this.compare(other) === -1;
  }

  isOnOrBefore(other: CivilDate): boolean {
    return this.compare(other) <= 0;
  }

  isAfter(other: CivilDate): boolean {
    return this.compare(other) === 1;
  }

  isOnOrAfter(other: CivilDate): boolean {
    return this.compare(other) >= 0;
  }

  addDays(days: number): CivilDate {
    if (!Number.isInteger(days)) {
      throw new MoneyError(
        "INVALID_CIVIL_DATE",
        `Days offset must be an integer: ${days}.`,
      );
    }
    const next = fromEpochDays(
      toEpochDays(this.year, this.month, this.day) + days,
    );
    return CivilDate.fromParts(next.year, next.month, next.day);
  }

  addMonths(months: number): CivilDate {
    if (!Number.isInteger(months)) {
      throw new MoneyError(
        "INVALID_CIVIL_DATE",
        `Months offset must be an integer: ${months}.`,
      );
    }
    const zeroBasedMonth = this.year * 12 + (this.month - 1) + months;
    const targetYear = Math.floor(zeroBasedMonth / 12);
    const targetMonth = ((zeroBasedMonth % 12) + 12) % 12 + 1;
    const clampedDay = Math.min(this.day, daysInMonth(targetYear, targetMonth));
    return CivilDate.fromParts(targetYear, targetMonth, clampedDay);
  }

  startOfMonth(): CivilDate {
    return CivilDate.fromParts(this.year, this.month, 1);
  }

  endOfMonth(): CivilDate {
    return CivilDate.fromParts(
      this.year,
      this.month,
      daysInMonth(this.year, this.month),
    );
  }

  diffDays(other: CivilDate): number {
    return toEpochDays(this.year, this.month, this.day) -
      toEpochDays(other.year, other.month, other.day);
  }

  /**
   * Returns 0 for Sunday through 6 for Saturday.
   */
  dayOfWeek(): number {
    // 1970-01-01 (epochDay = 0) was Thursday (4).
    const epochDays = toEpochDays(this.year, this.month, this.day);
    return (((epochDays + 4) % 7) + 7) % 7;
  }

  isWeekend(): boolean {
    const dow = this.dayOfWeek();
    return dow === 0 || dow === 6;
  }
}

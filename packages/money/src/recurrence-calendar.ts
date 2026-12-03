import { CivilDate, daysInMonth } from "./civil-date.ts";
import { MoneyError } from "./errors.ts";

export type RecurrenceFrequency =
  | "DAILY"
  | "WEEKLY"
  | "BIWEEKLY_14D"
  | "SEMI_MONTHLY"
  | "MONTHLY"
  | "BIMONTHLY"
  | "QUARTERLY"
  | "SEMIANNUAL"
  | "ANNUAL"
  | "CUSTOM";

export type CustomIntervalUnit = "DAY" | "WEEK" | "MONTH";
export type ShortMonthPolicy = "LAST_CALENDAR_DAY" | "LAST_BUSINESS_DAY";
export type WeekendPolicy = "KEEP" | "PREVIOUS_FRIDAY" | "NEXT_MONDAY";

export interface RecurrenceCalendarSpec {
  readonly frequency: RecurrenceFrequency;
  readonly customIntervalUnit?: CustomIntervalUnit | null;
  readonly customIntervalValue?: number | null;
  readonly nominalDay?: number | null;
  readonly semiMonthlySecondDay?: number | null;
  readonly weekday?: number | null; // 0 (Sunday) .. 6 (Saturday)
  readonly shortMonthPolicy?: ShortMonthPolicy;
  readonly weekendPolicy?: WeekendPolicy;
  readonly startDate: CivilDate;
  readonly endDate?: CivilDate | null;
}

export interface OccurrenceSlot {
  readonly occurrenceKey: string;
  readonly competenceDate: CivilDate;
  readonly dueDate: CivilDate;
  readonly nominalDate: CivilDate;
}

/**
 * Adjusts a calendar date falling on Saturday/Sunday according to the weekend policy (PD-01).
 */
export function applyWeekendPolicy(
  date: CivilDate,
  policy: WeekendPolicy,
): CivilDate {
  if (policy === "KEEP") return date;
  const dow = date.dayOfWeek();
  if (policy === "PREVIOUS_FRIDAY") {
    if (dow === 6) return date.addDays(-1);
    if (dow === 0) return date.addDays(-2);
    return date;
  }
  // NEXT_MONDAY
  if (dow === 6) return date.addDays(2);
  if (dow === 0) return date.addDays(1);
  return date;
}

/**
 * Resolves a nominal day (1..31) inside (year, month) applying short-month truncation
 * and weekend adjustment without ever mutating the base nominal day (No Date Drift — ADR-008).
 */
export function resolveMonthlyDay(
  year: number,
  month: number,
  nominalDay: number,
  shortMonthPolicy: ShortMonthPolicy = "LAST_CALENDAR_DAY",
  weekendPolicy: WeekendPolicy = "KEEP",
): CivilDate {
  if (!Number.isInteger(nominalDay) || nominalDay < 1 || nominalDay > 31) {
    throw new MoneyError(
      "INVALID_CIVIL_DATE",
      `Nominal day must be between 1 and 31, received: ${nominalDay}.`,
    );
  }
  const maxDay = daysInMonth(year, month);
  if (nominalDay > maxDay) {
    let date = CivilDate.fromParts(year, month, maxDay);
    if (shortMonthPolicy === "LAST_BUSINESS_DAY") {
      while (date.isWeekend()) {
        date = date.addDays(-1);
      }
      return date;
    }
    return applyWeekendPolicy(date, weekendPolicy);
  }

  return applyWeekendPolicy(
    CivilDate.fromParts(year, month, nominalDay),
    weekendPolicy,
  );
}

/**
 * Computes the operational window boundary date for PLANNED -> PENDING promotion (PD-03).
 */
export function computeOperationalWindowEnd(
  today: CivilDate,
  mode: "END_OF_MONTH" | "NEXT_30_DAYS",
): CivilDate {
  return mode === "NEXT_30_DAYS" ? today.addDays(30) : today.endOfMonth();
}

function getMonthStep(spec: RecurrenceCalendarSpec): number | null {
  switch (spec.frequency) {
    case "MONTHLY":
      return 1;
    case "BIMONTHLY":
      return 2;
    case "QUARTERLY":
      return 3;
    case "SEMIANNUAL":
      return 6;
    case "ANNUAL":
      return 12;
    case "CUSTOM":
      if (spec.customIntervalUnit === "MONTH") {
        if (!spec.customIntervalValue || spec.customIntervalValue < 1) {
          throw new MoneyError(
            "INVALID_CIVIL_DATE",
            "Custom month interval must be >= 1.",
          );
        }
        return spec.customIntervalValue;
      }
      return null;
    default:
      return null;
  }
}

function getDayStep(spec: RecurrenceCalendarSpec): number | null {
  switch (spec.frequency) {
    case "DAILY":
      return 1;
    case "WEEKLY":
      return 7;
    case "BIWEEKLY_14D":
      return 14;
    case "CUSTOM":
      if (spec.customIntervalUnit === "DAY") {
        if (!spec.customIntervalValue || spec.customIntervalValue < 1) {
          throw new MoneyError(
            "INVALID_CIVIL_DATE",
            "Custom day interval must be >= 1.",
          );
        }
        return spec.customIntervalValue;
      }
      if (spec.customIntervalUnit === "WEEK") {
        if (!spec.customIntervalValue || spec.customIntervalValue < 1) {
          throw new MoneyError(
            "INVALID_CIVIL_DATE",
            "Custom week interval must be >= 1.",
          );
        }
        return spec.customIntervalValue * 7;
      }
      return null;
    default:
      return null;
  }
}

/**
 * Deterministically generates recurrence occurrence slots inside [rangeStart, rangeEnd]
 * without Date Drift, respecting PD-01 (short months & weekends), PD-02 (dual biweekly),
 * and RF-023.4 (competence anchored to nominal calendar period).
 */
export function generateRecurrenceSlots(
  spec: RecurrenceCalendarSpec,
  rangeStart: CivilDate,
  rangeEnd: CivilDate,
): OccurrenceSlot[] {
  const shortMonthPolicy = spec.shortMonthPolicy ?? "LAST_CALENDAR_DAY";
  const weekendPolicy = spec.weekendPolicy ?? "KEEP";
  const effectiveEnd = spec.endDate && spec.endDate.isBefore(rangeEnd)
    ? spec.endDate
    : rangeEnd;

  if (
    effectiveEnd.isBefore(spec.startDate) || effectiveEnd.isBefore(rangeStart)
  ) {
    return [];
  }

  const slots: OccurrenceSlot[] = [];

  // 1. Day/Week-based frequencies
  const dayStep = getDayStep(spec);
  if (dayStep !== null) {
    let anchor = spec.startDate;
    if (
      spec.frequency === "WEEKLY" &&
      spec.weekday !== undefined &&
      spec.weekday !== null
    ) {
      if (spec.weekday < 0 || spec.weekday > 6) {
        throw new MoneyError(
          "INVALID_CIVIL_DATE",
          `Invalid weekday: ${spec.weekday}.`,
        );
      }
      const delta = (spec.weekday - anchor.dayOfWeek() + 7) % 7;
      anchor = anchor.addDays(delta);
    }

    let k = 0;
    if (anchor.isBefore(rangeStart)) {
      const diff = rangeStart.diffDays(anchor);
      k = Math.ceil(diff / dayStep);
    }

    while (true) {
      const nominal = anchor.addDays(k * dayStep);
      if (nominal.isAfter(effectiveEnd)) break;
      const dueDate = applyWeekendPolicy(nominal, weekendPolicy);
      slots.push({
        occurrenceKey: nominal.toString(),
        competenceDate: nominal,
        dueDate,
        nominalDate: nominal,
      });
      k += 1;
    }
    return slots;
  }

  // 2. Semi-monthly (2x/month on two fixed nominal days — 24x/year — PD-02)
  if (spec.frequency === "SEMI_MONTHLY") {
    const firstDay = spec.nominalDay ?? spec.startDate.day;
    const secondDay = spec.semiMonthlySecondDay ?? (firstDay <= 15 ? 30 : 15);
    const orderedDays = firstDay <= secondDay
      ? [firstDay, secondDay]
      : [secondDay, firstDay];

    const startMonthIdx = spec.startDate.year * 12 + (spec.startDate.month - 1);
    const rangeStartMonthIdx = rangeStart.year * 12 + (rangeStart.month - 1);
    const beginMonthIdx = Math.max(startMonthIdx, rangeStartMonthIdx);
    const endMonthIdx = effectiveEnd.year * 12 + (effectiveEnd.month - 1);

    for (let mIdx = beginMonthIdx; mIdx <= endMonthIdx; mIdx++) {
      const year = Math.floor(mIdx / 12);
      const month = (mIdx % 12) + 1;
      const maxDay = daysInMonth(year, month);
      const competenceDate = CivilDate.fromParts(year, month, 1);

      for (let slotIndex = 0; slotIndex < 2; slotIndex++) {
        const nomDay = orderedDays[slotIndex];
        const nominalDate = CivilDate.fromParts(
          year,
          month,
          Math.min(nomDay, maxDay),
        );
        if (
          nominalDate.isBefore(spec.startDate) ||
          nominalDate.isBefore(rangeStart) ||
          nominalDate.isAfter(effectiveEnd)
        ) {
          continue;
        }
        const dueDate = resolveMonthlyDay(
          year,
          month,
          nomDay,
          shortMonthPolicy,
          weekendPolicy,
        );
        slots.push({
          occurrenceKey: `${competenceDate.yearMonth()}-${slotIndex + 1}`,
          competenceDate,
          dueDate,
          nominalDate,
        });
      }
    }
    return slots;
  }

  // 3. Monthly & multi-month frequencies (MONTHLY..ANNUAL, CUSTOM MONTH)
  const monthStep = getMonthStep(spec);
  if (monthStep === null) {
    throw new MoneyError(
      "INVALID_CIVIL_DATE",
      `Unsupported recurrence frequency configuration: ${spec.frequency}.`,
    );
  }

  const nominalDay = spec.nominalDay ?? spec.startDate.day;
  const anchorMonthIdx = spec.startDate.year * 12 + (spec.startDate.month - 1);

  for (let k = 0;; k++) {
    const targetMonthIdx = anchorMonthIdx + k * monthStep;
    const targetYear = Math.floor(targetMonthIdx / 12);
    const targetMonth = (targetMonthIdx % 12) + 1;
    const maxDay = daysInMonth(targetYear, targetMonth);
    const nominalDate = CivilDate.fromParts(
      targetYear,
      targetMonth,
      Math.min(nominalDay, maxDay),
    );

    if (nominalDate.isAfter(effectiveEnd)) break;
    if (
      nominalDate.isBefore(spec.startDate) || nominalDate.isBefore(rangeStart)
    ) {
      continue;
    }

    const competenceDate = CivilDate.fromParts(targetYear, targetMonth, 1);
    const dueDate = resolveMonthlyDay(
      targetYear,
      targetMonth,
      nominalDay,
      shortMonthPolicy,
      weekendPolicy,
    );

    slots.push({
      occurrenceKey: competenceDate.yearMonth(),
      competenceDate,
      dueDate,
      nominalDate,
    });
  }

  return slots;
}

import {
  CivilDate,
  daysInMonth,
  generateRecurrenceSlots,
  type OccurrenceSlot,
  type RecurrenceCalendarSpec,
} from "@finance/money";

export interface ReserveScheduleSpecInput {
  readonly frequency: RecurrenceCalendarSpec["frequency"];
  readonly customIntervalUnit?: "DAY" | "WEEK" | "MONTH" | null;
  readonly customIntervalValue?: number | null;
  readonly nominalDay: number;
  readonly semiMonthlySecondDay?: number | null;
  readonly shortMonthPolicy: "LAST_CALENDAR_DAY" | "LAST_BUSINESS_DAY";
  readonly weekendPolicy: "KEEP" | "PREVIOUS_FRIDAY" | "NEXT_MONDAY";
  readonly startDate: string;
  readonly endDate: string | null;
}

/**
 * Generates civil-calendar occurrence slots for a reserve contribution schedule
 * inside [rangeStart, rangeEnd] without Date Drift (reuses recurrence-calendar.ts — ADR-015).
 */
export function generateScheduleSlotsForRange(
  spec: ReserveScheduleSpecInput,
  rangeStart: CivilDate,
  rangeEnd: CivilDate,
): OccurrenceSlot[] {
  return generateRecurrenceSlots(
    {
      frequency: spec.frequency,
      customIntervalUnit: spec.customIntervalUnit ?? null,
      customIntervalValue: spec.customIntervalValue ?? null,
      nominalDay: spec.nominalDay,
      semiMonthlySecondDay: spec.semiMonthlySecondDay ?? null,
      shortMonthPolicy: spec.shortMonthPolicy,
      weekendPolicy: spec.weekendPolicy,
      startDate: CivilDate.parse(spec.startDate),
      endDate: spec.endDate ? CivilDate.parse(spec.endDate) : null,
    },
    rangeStart,
    rangeEnd,
  );
}

/**
 * Computes planned monthly amounts (12 months for `year`) for a reserve schedule,
 * excluding occurrences explicitly skipped by the user.
 */
export function computeScheduleMonthlyPlannedAmounts(params: {
  spec: ReserveScheduleSpecInput;
  plannedAmountMinor: bigint;
  skippedOccurrenceKeys: readonly string[];
  year: number;
}): bigint[] {
  const skipped = new Set(params.skippedOccurrenceKeys);
  const monthly = Array.from({ length: 12 }, () => 0n);
  const start = CivilDate.fromParts(params.year, 1, 1);
  const end = CivilDate.fromParts(params.year, 12, 31);
  const slots = generateScheduleSlotsForRange(params.spec, start, end);

  for (const slot of slots) {
    if (skipped.has(slot.occurrenceKey)) continue;
    const mIdx = slot.competenceDate.month - 1;
    if (mIdx >= 0 && mIdx < 12) {
      monthly[mIdx] += params.plannedAmountMinor;
    }
  }
  return monthly;
}

export function yearMonthRangeDates(yearMonth: string): {
  start: CivilDate;
  end: CivilDate;
} {
  const [y, m] = yearMonth.split("-").map(Number);
  return {
    start: CivilDate.fromParts(y, m, 1),
    end: CivilDate.fromParts(y, m, daysInMonth(y, m)),
  };
}

import {
  type CivilDate,
  computeOperationalWindowEnd,
  generateRecurrenceSlots,
  type OccurrenceSlot,
  type RecurrenceCalendarSpec,
} from "@finance/money";

export interface MaterializedOccurrencePlan {
  readonly occurrenceKey: string;
  readonly competenceDate: string;
  readonly dueDate: string;
  readonly initialStatus: "PLANNED" | "PENDING";
}

/**
 * Computes occurrence slots in [rangeStart, rangeEnd] and classifies each slot's
 * initial status based on the organization's operational commitment window (PD-03).
 */
export function planOccurrencesForRange(params: {
  spec: RecurrenceCalendarSpec;
  rangeStart: CivilDate;
  rangeEnd: CivilDate;
  todayInContextTz: CivilDate;
  committedHorizonMode: "END_OF_MONTH" | "NEXT_30_DAYS";
}): MaterializedOccurrencePlan[] {
  const windowEnd = computeOperationalWindowEnd(
    params.todayInContextTz,
    params.committedHorizonMode,
  );
  const slots: OccurrenceSlot[] = generateRecurrenceSlots(
    params.spec,
    params.rangeStart,
    params.rangeEnd,
  );

  return slots.map((slot) => ({
    occurrenceKey: slot.occurrenceKey,
    competenceDate: slot.competenceDate.toString(),
    dueDate: slot.dueDate.toString(),
    initialStatus: slot.dueDate.isOnOrBefore(windowEnd) ? "PENDING" : "PLANNED",
  }));
}

export function isSubMonthlyRecurrenceFrequency(
  frequency: string,
  customIntervalUnit?: string | null,
  customIntervalValue?: number | null,
): boolean {
  if (
    frequency === "DAILY" ||
    frequency === "WEEKLY" ||
    frequency === "BIWEEKLY_14D" ||
    frequency === "SEMI_MONTHLY"
  ) {
    return true;
  }
  if (frequency === "CUSTOM") {
    const unit = customIntervalUnit ?? "MONTH";
    const val = customIntervalValue ?? 1;
    if (unit === "DAY" && val < 28) return true;
    if (unit === "WEEK" && val < 4) return true;
  }
  return false;
}

export interface IgnoredOccurrenceRef {
  readonly occurrenceKey: string | null;
  readonly competenceDate: string; // YYYY-MM-DD
  readonly dueDate: string; // YYYY-MM-DD
}

/**
 * Prevents recreating an IGNORED recurrence occurrence after calendar/day edits (RF-004, ADR-048).
 */
export function shouldSkipSlotDueToIgnoredOccurrence(params: {
  frequency: string;
  customIntervalUnit?: string | null;
  customIntervalValue?: number | null;
  slot: { occurrenceKey: string; competenceDate: string; dueDate: string };
  ignoredOccurrences: readonly IgnoredOccurrenceRef[];
}): boolean {
  if (params.ignoredOccurrences.length === 0) return false;

  const slotYm = params.slot.competenceDate.slice(0, 7);
  const isSubMonthly = isSubMonthlyRecurrenceFrequency(
    params.frequency,
    params.customIntervalUnit,
    params.customIntervalValue,
  );
  const slotFirstHalf = Number(params.slot.dueDate.slice(8, 10)) <= 15;

  for (const occ of params.ignoredOccurrences) {
    if (occ.occurrenceKey && occ.occurrenceKey === params.slot.occurrenceKey) {
      return true;
    }

    const occYm = occ.competenceDate.slice(0, 7);
    if (!isSubMonthly && occYm === slotYm) {
      return true;
    }

    if (params.frequency === "SEMI_MONTHLY" && occYm === slotYm) {
      const occFirstHalf = Number(occ.dueDate.slice(8, 10)) <= 15;
      if (occFirstHalf === slotFirstHalf) {
        return true;
      }
    }
  }

  return false;
}

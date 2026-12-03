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

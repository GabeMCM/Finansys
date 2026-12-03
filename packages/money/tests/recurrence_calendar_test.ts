import { assertEquals } from "@std/assert";
import {
  CivilDate,
  computeOperationalWindowEnd,
  generateRecurrenceSlots,
} from "../src/index.ts";

Deno.test("Cenário 01: monthly day 31 adjusts in short months and returns to 31 without Date Drift", () => {
  const slots = generateRecurrenceSlots(
    {
      frequency: "MONTHLY",
      nominalDay: 31,
      shortMonthPolicy: "LAST_CALENDAR_DAY",
      weekendPolicy: "KEEP",
      startDate: CivilDate.parse("2026-01-31"),
    },
    CivilDate.parse("2026-01-01"),
    CivilDate.parse("2026-04-30"),
  );

  assertEquals(slots.map((s) => s.dueDate.toString()), [
    "2026-01-31",
    "2026-02-28",
    "2026-03-31",
    "2026-04-30",
  ]);
  assertEquals(slots.map((s) => s.occurrenceKey), [
    "2026-01",
    "2026-02",
    "2026-03",
    "2026-04",
  ]);
});

Deno.test("Cenário 01: leap year Feb 29 with LAST_BUSINESS_DAY returns to Feb 29 in 2028", () => {
  // 2026-02-28 is Saturday -> LAST_BUSINESS_DAY -> 2026-02-27 (Friday)
  // 2027-02-28 is Sunday -> LAST_BUSINESS_DAY -> 2027-02-26 (Friday)
  const slots = generateRecurrenceSlots(
    {
      frequency: "ANNUAL",
      nominalDay: 29,
      shortMonthPolicy: "LAST_BUSINESS_DAY",
      weekendPolicy: "KEEP",
      startDate: CivilDate.parse("2024-02-29"),
    },
    CivilDate.parse("2024-01-01"),
    CivilDate.parse("2028-12-31"),
  );

  assertEquals(slots.map((s) => s.dueDate.toString()), [
    "2024-02-29",
    "2025-02-28",
    "2026-02-27",
    "2027-02-26",
    "2028-02-29",
  ]);
});

Deno.test("RF-023.4: weekendPolicy NEXT_MONDAY keeps competence anchored to nominal month", () => {
  // 2026-10-31 is Saturday -> NEXT_MONDAY shifts dueDate to 2026-11-02 while competence remains 2026-10-01
  const slots = generateRecurrenceSlots(
    {
      frequency: "MONTHLY",
      nominalDay: 31,
      shortMonthPolicy: "LAST_CALENDAR_DAY",
      weekendPolicy: "NEXT_MONDAY",
      startDate: CivilDate.parse("2026-10-31"),
    },
    CivilDate.parse("2026-10-01"),
    CivilDate.parse("2026-10-31"),
  );

  assertEquals(slots.length, 1);
  assertEquals(slots[0].dueDate.toString(), "2026-11-02");
  assertEquals(slots[0].competenceDate.toString(), "2026-10-01");
  assertEquals(slots[0].occurrenceKey, "2026-10");
});

Deno.test("PD-02: BIWEEKLY_14D (26x/year) vs SEMI_MONTHLY (24x/year)", () => {
  const biweekly = generateRecurrenceSlots(
    {
      frequency: "BIWEEKLY_14D",
      startDate: CivilDate.parse("2026-01-02"),
    },
    CivilDate.parse("2026-01-01"),
    CivilDate.parse("2026-12-31"),
  );
  assertEquals(biweekly.length, 26);

  const semiMonthly = generateRecurrenceSlots(
    {
      frequency: "SEMI_MONTHLY",
      nominalDay: 15,
      semiMonthlySecondDay: 30,
      shortMonthPolicy: "LAST_CALENDAR_DAY",
      weekendPolicy: "KEEP",
      startDate: CivilDate.parse("2026-01-01"),
    },
    CivilDate.parse("2026-01-01"),
    CivilDate.parse("2026-12-31"),
  );
  assertEquals(semiMonthly.length, 24);
  assertEquals(semiMonthly[2].occurrenceKey, "2026-02-1");
  assertEquals(semiMonthly[2].dueDate.toString(), "2026-02-15");
  assertEquals(semiMonthly[3].occurrenceKey, "2026-02-2");
  assertEquals(semiMonthly[3].dueDate.toString(), "2026-02-28");
});

Deno.test("computeOperationalWindowEnd computes END_OF_MONTH and NEXT_30_DAYS accurately", () => {
  const today = CivilDate.parse("2026-02-10");
  assertEquals(
    computeOperationalWindowEnd(today, "END_OF_MONTH").toString(),
    "2026-02-28",
  );
  assertEquals(
    computeOperationalWindowEnd(today, "NEXT_30_DAYS").toString(),
    "2026-03-12",
  );
});

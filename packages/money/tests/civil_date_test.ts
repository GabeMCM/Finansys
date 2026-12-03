import { assertEquals, assertThrows } from "@std/assert";
import { CivilDate, MoneyError } from "../src/index.ts";

Deno.test("CivilDate parses valid dates and rejects impossible calendar dates", () => {
  const leap = CivilDate.parse("2024-02-29");
  assertEquals(leap.toString(), "2024-02-29");
  assertEquals(leap.yearMonth(), "2024-02");

  assertThrows(() => CivilDate.parse("2026-02-29"), MoneyError);
  assertThrows(() => CivilDate.parse("2026-04-31"), MoneyError);
  assertThrows(() => CivilDate.parse("2026-13-01"), MoneyError);
  assertThrows(() => CivilDate.parse("2026-11-27T00:00:00Z"), MoneyError);
});

Deno.test("CivilDate addDays and addMonths avoid timezone shifts and clamp month ends", () => {
  const jan31 = CivilDate.parse("2026-01-31");
  assertEquals(jan31.addMonths(1).toString(), "2026-02-28");
  assertEquals(
    CivilDate.parse("2024-01-31").addMonths(1).toString(),
    "2024-02-29",
  );
  assertEquals(jan31.addMonths(3).toString(), "2026-04-30");
  assertEquals(jan31.addMonths(-1).toString(), "2025-12-31");

  const dec31 = CivilDate.parse("2026-12-31");
  assertEquals(dec31.addDays(1).toString(), "2027-01-01");
  assertEquals(
    CivilDate.parse("2024-02-28").addDays(2).toString(),
    "2024-03-01",
  );
  assertEquals(
    CivilDate.parse("2026-03-01").addDays(-1).toString(),
    "2026-02-28",
  );
});

Deno.test("CivilDate computes diffDays, month boundaries, and dayOfWeek deterministically", () => {
  const d1 = CivilDate.parse("2026-11-27"); // Friday
  const d2 = CivilDate.parse("2026-11-29"); // Sunday

  assertEquals(d1.dayOfWeek(), 5);
  assertEquals(d1.isWeekend(), false);
  assertEquals(d2.dayOfWeek(), 0);
  assertEquals(d2.isWeekend(), true);
  assertEquals(d2.diffDays(d1), 2);
  assertEquals(d1.startOfMonth().toString(), "2026-11-01");
  assertEquals(d1.endOfMonth().toString(), "2026-11-30");
  assertEquals(d1.isBefore(d2), true);
  assertEquals(d2.isAfter(d1), true);
});

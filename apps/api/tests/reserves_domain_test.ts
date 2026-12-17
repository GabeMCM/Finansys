import { assert, assertEquals } from "@std/assert";
import { CivilDate } from "@finance/money";
import { computeFourBalances } from "../src/modules/reserves/domain/four-balances-calculator.ts";
import {
  computeProgressPercentBps,
  computeReserveDerivedBalanceMinor,
  computeSuggestedMonthlyContributionMinor,
} from "../src/modules/reserves/domain/reserve-calculator.ts";
import {
  computeScheduleMonthlyPlannedAmounts,
  generateScheduleSlotsForRange,
  yearMonthRangeDates,
} from "../src/modules/reserves/domain/schedule-calculator.ts";
import { detectUncoveredReserves } from "../src/modules/reserves/domain/uncovered-detector.ts";

Deno.test("Reserve domain: derived balance from append-only movements", () => {
  const bal = computeReserveDerivedBalanceMinor([
    { direction: "IN", amountMinor: 500_000n },
    { direction: "IN", amountMinor: 250_000n },
    { direction: "OUT", amountMinor: 120_000n },
    { direction: "OUT", amountMinor: 30_000n },
  ]);
  assertEquals(bal, 600_000n);
  assertEquals(computeProgressPercentBps(600_000n, 1_200_000n), 5000);
  assertEquals(computeProgressPercentBps(0n, 1_200_000n), 0);
  assertEquals(computeProgressPercentBps(100_000n, null), null);
});

Deno.test("Reserve domain: suggested monthly contribution uses ceilDiv in BigInt (Cenário 08)", () => {
  // Remaining 1000000 cents over 12 months -> ceil(1000000/12) = 83334 cents
  const suggested = computeSuggestedMonthlyContributionMinor({
    status: "ACTIVE",
    targetAmountMinor: 1_200_000n,
    targetDate: CivilDate.parse("2027-12-31"),
    accumulatedBalanceMinor: 200_000n,
    referenceDate: CivilDate.parse("2027-01-01"),
  });
  assertEquals(suggested, 83_334n);

  // Already reached target -> 0n
  assertEquals(
    computeSuggestedMonthlyContributionMinor({
      status: "ACTIVE",
      targetAmountMinor: 1_200_000n,
      targetDate: CivilDate.parse("2027-12-31"),
      accumulatedBalanceMinor: 1_200_000n,
      referenceDate: CivilDate.parse("2027-01-01"),
    }),
    0n,
  );

  // Completed reserve -> null
  assertEquals(
    computeSuggestedMonthlyContributionMinor({
      status: "COMPLETED",
      targetAmountMinor: 1_200_000n,
      targetDate: CivilDate.parse("2027-12-31"),
      accumulatedBalanceMinor: 200_000n,
      referenceDate: CivilDate.parse("2027-01-01"),
    }),
    null,
  );
});

Deno.test("Reserve domain: four balances formula segregates liquidity and excludes PLANNED/SETTLED/schedules", () => {
  const result = computeFourBalances({
    accounts: [
      {
        accountId: "acc1",
        isLiquid: true,
        balanceInViewCurrencyMinor: 1_000_000n,
      },
      {
        accountId: "acc2",
        isLiquid: false,
        balanceInViewCurrencyMinor: 2_000_000n,
      },
    ],
    reserves: [
      {
        reserveId: "r1",
        linkedAccountId: null,
        linkedAccountIsLiquid: null,
        balanceInViewCurrencyMinor: 300_000n,
      },
      {
        reserveId: "r2",
        linkedAccountId: "acc1",
        linkedAccountIsLiquid: true,
        balanceInViewCurrencyMinor: 200_000n,
      },
      {
        reserveId: "r3",
        linkedAccountId: "acc2",
        linkedAccountIsLiquid: false,
        balanceInViewCurrencyMinor: 1_500_000n,
      },
    ],
    expenses: [
      {
        status: "PENDING",
        entryKind: "EXPENSE",
        dueDate: "2027-03-15",
        remainingInViewCurrencyMinor: 150_000n,
      },
      {
        status: "PARTIALLY_SETTLED",
        entryKind: "EXPENSE",
        dueDate: "2027-03-31",
        remainingInViewCurrencyMinor: 50_000n,
      },
      {
        status: "PLANNED",
        entryKind: "EXPENSE",
        dueDate: "2027-03-20",
        remainingInViewCurrencyMinor: 999_000n,
      },
      {
        status: "PENDING",
        entryKind: "EXPENSE",
        dueDate: "2027-04-01",
        remainingInViewCurrencyMinor: 888_000n,
      },
      {
        status: "PENDING",
        entryKind: "INCOME",
        dueDate: "2027-03-10",
        remainingInViewCurrencyMinor: 777_000n,
      },
    ],
    horizonEndDate: "2027-03-31",
  });

  assertEquals(result.bankBalanceMinor, 3_000_000n);
  assertEquals(result.liquidBankBalanceMinor, 1_000_000n);
  assertEquals(result.illiquidBankBalanceMinor, 2_000_000n);
  assertEquals(result.reservedBalanceMinor, 2_000_000n);
  assertEquals(result.globalReservedMinor, 300_000n);
  assertEquals(result.linkedLiquidReservedMinor, 200_000n);
  assertEquals(result.linkedIlliquidReservedMinor, 1_500_000n);
  assertEquals(result.committedBalanceMinor, 200_000n);
  assertEquals(result.committedCount, 2);
  assertEquals(result.freeBalanceMinor, 800_000n);
});

Deno.test("Reserve domain: two-level uncovered detector isolates illiquid reserves from context liquidity alert (ADR-013)", () => {
  // Illiquid account has 500k bank and 500k linked reserve; liquid account has 100k bank;
  // global reserve has 150k -> Level 2 triggers deficit 50k on liquid pool, Level 1 does NOT alert illiquid account.
  const detection = detectUncoveredReserves({
    contextId: "ctx-1",
    contextName: "Pessoal",
    contextCurrencyCode: "BRL",
    accounts: [
      {
        accountId: "acc-liq",
        accountName: "Conta Corrente",
        currencyCode: "BRL",
        isLiquid: true,
        bankBalanceNativeMinor: 100_000n,
        linkedReservedNativeMinor: 0n,
        hasLinkedActiveReserves: false,
      },
      {
        accountId: "acc-ill",
        accountName: "CDB 2029",
        currencyCode: "BRL",
        isLiquid: false,
        bankBalanceNativeMinor: 500_000n,
        linkedReservedNativeMinor: 500_000n,
        hasLinkedActiveReserves: true,
      },
    ],
    liquidBankInContextCurrencyMinor: 100_000n,
    globalReservedInContextCurrencyMinor: 150_000n,
    linkedLiquidReservedInContextCurrencyMinor: 0n,
  });

  assertEquals(detection.warnings.length, 1);
  assertEquals(detection.warnings[0].code, "UNCOVERED_RESERVE_CONTEXT");
  assertEquals(detection.warnings[0].deficitMinor, 50_000);
  assert(detection.warnings[0].message.includes("Pessoal"));

  // Level 1 triggers when linked account itself drops below linked reserve
  const level1 = detectUncoveredReserves({
    contextId: "ctx-1",
    contextCurrencyCode: "USD",
    accounts: [
      {
        accountId: "acc-usd",
        accountName: "Conta USD",
        currencyCode: "USD",
        isLiquid: true,
        bankBalanceNativeMinor: 40_000n,
        linkedReservedNativeMinor: 65_000n,
        hasLinkedActiveReserves: true,
      },
    ],
    liquidBankInContextCurrencyMinor: 100_000n,
    globalReservedInContextCurrencyMinor: 0n,
    linkedLiquidReservedInContextCurrencyMinor: 65_000n,
  });
  assertEquals(level1.warnings.length, 1);
  assertEquals(level1.warnings[0].code, "UNCOVERED_RESERVE_ACCOUNT");
  assertEquals(level1.warnings[0].deficitMinor, 25_000);
  assertEquals(level1.warnings[0].currencyCode, "USD");
});

Deno.test("Reserve domain: schedule calculator respects skipped occurrences and leap year without date drift", () => {
  const ymRange = yearMonthRangeDates("2027-02");
  const slots = generateScheduleSlotsForRange(
    {
      frequency: "MONTHLY",
      nominalDay: 31,
      shortMonthPolicy: "LAST_CALENDAR_DAY",
      weekendPolicy: "KEEP",
      startDate: "2027-01-31",
      endDate: null,
    },
    ymRange.start,
    ymRange.end,
  );
  assertEquals(slots.length, 1);
  assertEquals(slots[0].dueDate.toString(), "2027-02-28");

  const monthly = computeScheduleMonthlyPlannedAmounts({
    spec: {
      frequency: "MONTHLY",
      nominalDay: 10,
      shortMonthPolicy: "LAST_CALENDAR_DAY",
      weekendPolicy: "KEEP",
      startDate: "2027-01-10",
      endDate: "2027-03-10",
    },
    plannedAmountMinor: 50_000n,
    skippedOccurrenceKeys: ["2027-02"],
    year: 2027,
  });
  assertEquals(monthly[0], 50_000n);
  assertEquals(monthly[1], 0n); // skipped
  assertEquals(monthly[2], 50_000n);
  assertEquals(monthly[3], 0n); // after endDate
});

Deno.test("Reserve domain (TASK-015 PD-05=A): overdue PLANNED counts in committed only for RECURRENCE/COMMITMENT, never MANUAL", () => {
  const result = computeFourBalances({
    accounts: [
      {
        accountId: "acc1",
        isLiquid: true,
        balanceInViewCurrencyMinor: 1_000_000n,
      },
    ],
    reserves: [],
    expenses: [
      {
        status: "PLANNED",
        entryKind: "EXPENSE",
        originType: "RECURRENCE",
        dueDate: "2026-12-01",
        remainingInViewCurrencyMinor: 50_000n,
      },
      {
        status: "PLANNED",
        entryKind: "EXPENSE",
        originType: "COMMITMENT",
        dueDate: "2026-12-10",
        remainingInViewCurrencyMinor: 30_000n,
      },
      {
        status: "PLANNED",
        entryKind: "EXPENSE",
        originType: "MANUAL",
        dueDate: "2026-12-05",
        remainingInViewCurrencyMinor: 200_000n,
      },
      {
        status: "PLANNED",
        entryKind: "EXPENSE",
        originType: "RECURRENCE",
        dueDate: "2026-12-20",
        remainingInViewCurrencyMinor: 70_000n,
      },
    ],
    horizonEndDate: "2026-12-31",
    asOfDate: "2026-12-17",
  });

  assertEquals(result.committedBalanceMinor, 80_000n);
  assertEquals(result.committedCount, 2);
  assertEquals(result.freeBalanceMinor, 920_000n);
});

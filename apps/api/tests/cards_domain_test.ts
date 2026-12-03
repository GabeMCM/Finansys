import { assert, assertEquals } from "@std/assert";
import { CivilDate, InstallmentSplitter } from "@finance/money";
import { computeCardLimitUsage } from "../src/modules/credit/domain/card-limit-calculator.ts";
import { toCreditCardDto } from "../src/modules/credit/application/credit-card-service.ts";
import {
  addCalendarMonths,
  resolveInvoiceCycleDates,
  suggestTargetInvoicePeriod,
} from "../src/modules/credit/domain/invoice-cycle-resolver.ts";
import { computeInvoiceTotals } from "../src/modules/credit/domain/invoice-totals.ts";
import { computeSuggestedRolloverCharges } from "../src/modules/credit/domain/rollover-calculator.ts";
import { buildMonthlyProjections } from "../src/modules/planning/domain/projection-engine.ts";
import { computeFourBalances } from "../src/modules/reserves/domain/four-balances-calculator.ts";

Deno.test("Credit domain: resolveInvoiceCycleDates clamps 29/30/31 without date drift (ADR-016)", () => {
  // closingDay=31, dueDay=5 -> closing in previous month (Feb 2026 non-leap = 28, Feb 2028 leap = 29)
  const mar2026 = resolveInvoiceCycleDates(31, 5, 2026, 3);
  assertEquals(mar2026.closingDate.toString(), "2026-02-28");
  assertEquals(mar2026.dueDate.toString(), "2026-03-05");
  assertEquals(mar2026.referenceYearMonth, "2026-03");

  const mar2028 = resolveInvoiceCycleDates(31, 5, 2028, 3);
  assertEquals(mar2028.closingDate.toString(), "2028-02-29");
  assertEquals(mar2028.dueDate.toString(), "2028-03-05");

  // Returns to day 31 in April (closing March 31) without drift
  const apr2026 = resolveInvoiceCycleDates(31, 5, 2026, 4);
  assertEquals(apr2026.closingDate.toString(), "2026-03-31");
  assertEquals(apr2026.dueDate.toString(), "2026-04-05");

  // dueDay > closingDay -> closing and due in same month
  const feb2026SameMonth = resolveInvoiceCycleDates(5, 31, 2026, 2);
  assertEquals(feb2026SameMonth.closingDate.toString(), "2026-02-05");
  assertEquals(feb2026SameMonth.dueDate.toString(), "2026-02-28");
});

Deno.test("Credit domain: suggestTargetInvoicePeriod follows PD-01 Option A cutoff rule", () => {
  // Cenário 03: closingDay=20, dueDay=5, purchase 2026-01-28 -> closes 2026-02-20, due 2026-03-05
  const afterClose = suggestTargetInvoicePeriod(
    20,
    5,
    CivilDate.parse("2026-01-28"),
  );
  assertEquals(afterClose.referenceYearMonth, "2026-03");
  assertEquals(afterClose.closingDate.toString(), "2026-02-20");
  assertEquals(afterClose.dueDate.toString(), "2026-03-05");

  // Exactly on closingDay (2026-01-20) -> enters NEXT cycle (PD-01 Option A)
  const onClose = suggestTargetInvoicePeriod(
    20,
    5,
    CivilDate.parse("2026-01-20"),
  );
  assertEquals(onClose.referenceYearMonth, "2026-03");

  // Strictly before closingDay (2026-01-19) -> enters current cycle closing 2026-01-20, due 2026-02-05
  const beforeClose = suggestTargetInvoicePeriod(
    20,
    5,
    CivilDate.parse("2026-01-19"),
  );
  assertEquals(beforeClose.referenceYearMonth, "2026-02");
  assertEquals(beforeClose.closingDate.toString(), "2026-01-20");
  assertEquals(beforeClose.dueDate.toString(), "2026-02-05");

  // Cenário 02: closingDay=25, dueDay=5, purchase 2026-11-10 -> 2026-12 .. 2027-05
  const c02 = suggestTargetInvoicePeriod(25, 5, CivilDate.parse("2026-11-10"));
  assertEquals(c02.referenceYearMonth, "2026-12");
  const sixth = addCalendarMonths(c02.referenceYear, c02.referenceMonth, 5);
  assertEquals(sixth, { referenceYear: 2027, referenceMonth: 5 });

  // Same-month due (closingDay=5, dueDay=15)
  const sameMonthBefore = suggestTargetInvoicePeriod(
    5,
    15,
    CivilDate.parse("2026-04-04"),
  );
  assertEquals(sameMonthBefore.referenceYearMonth, "2026-04");
  const sameMonthOn = suggestTargetInvoicePeriod(
    5,
    15,
    CivilDate.parse("2026-04-05"),
  );
  assertEquals(sameMonthOn.referenceYearMonth, "2026-05");
});

Deno.test("Credit domain: InstallmentSplitter puts residual on 1st installment up to 120x", () => {
  const parts3 = InstallmentSplitter.splitMinor(10_000n, 3);
  assertEquals(parts3, [3_334n, 3_333n, 3_333n]);
  assertEquals(
    parts3.reduce((a, b) => a + b, 0n),
    10_000n,
  );

  const parts120 = InstallmentSplitter.splitMinor(1_000_000n, 120);
  assertEquals(parts120.length, 120);
  assertEquals(parts120[0], 8_373n);
  assertEquals(parts120[1], 8_333n);
  assertEquals(
    parts120.reduce((a, b) => a + b, 0n),
    1_000_000n,
  );
});

Deno.test("Credit domain: computeCardLimitUsage excludes ROLLED_OVER and flags exceeded limit non-blockingly", () => {
  const usage = computeCardLimitUsage(200_000n, [
    {
      status: "ROLLED_OVER",
      totalAmountMinor: 100_000n,
      paidAmountMinor: 60_000n,
    },
    { status: "OPEN", totalAmountMinor: 150_000n, paidAmountMinor: 0n },
    { status: "OPEN", totalAmountMinor: 70_000n, paidAmountMinor: 0n },
  ]);
  assertEquals(usage.usedLimitMinor, 220_000n);
  assertEquals(usage.availableLimitMinor, -20_000n);
  assertEquals(usage.isLimitExceeded, true);
  assertEquals(usage.exceededByMinor, 20_000n);

  // Credit balance increases available limit
  const withCredit = computeCardLimitUsage(100_000n, [
    { status: "OPEN", totalAmountMinor: -15_000n, paidAmountMinor: 0n },
  ]);
  assertEquals(withCredit.usedLimitMinor, -15_000n);
  assertEquals(withCredit.availableLimitMinor, 115_000n);
  assertEquals(withCredit.isLimitExceeded, false);
});

Deno.test("Credit domain: computeInvoiceTotals derives credit balance, OVERDUE, and zeroed ROLLED_OVER", () => {
  const overdue = computeInvoiceTotals({
    status: "CLOSED",
    dueDate: "2026-03-05",
    today: "2026-03-06",
    itemAmountsMinor: [30_000n, 20_000n],
    paidAmountsMinor: [10_000n],
  });
  assertEquals(overdue.totalAmountMinor, 50_000n);
  assertEquals(overdue.paidAmountMinor, 10_000n);
  assertEquals(overdue.remainingAmountMinor, 40_000n);
  assertEquals(overdue.creditBalanceMinor, 0n);
  assertEquals(overdue.effectiveStatus, "OVERDUE");

  const credit = computeInvoiceTotals({
    status: "OPEN",
    dueDate: "2026-06-05",
    today: "2026-06-10",
    itemAmountsMinor: [20_000n, -35_000n],
    paidAmountsMinor: [],
  });
  assertEquals(credit.totalAmountMinor, -15_000n);
  assertEquals(credit.remainingAmountMinor, 0n);
  assertEquals(credit.creditBalanceMinor, 15_000n);
  assertEquals(credit.effectiveStatus, "OPEN"); // not overdue since remaining == 0

  const rolled = computeInvoiceTotals({
    status: "ROLLED_OVER",
    dueDate: "2026-03-05",
    today: "2026-04-01",
    itemAmountsMinor: [100_000n],
    paidAmountsMinor: [60_000n],
  });
  assertEquals(rolled.remainingAmountMinor, 0n);
  assertEquals(rolled.creditBalanceMinor, 0n);
  assertEquals(rolled.effectiveStatus, "ROLLED_OVER");
});

Deno.test("Credit domain: computeSuggestedRolloverCharges computes deterministic pro-rata BigInt charges (PD-03)", () => {
  // Principal R$ 400,00 (40_000), from 2026-03-05 to 2026-04-05 (31 days)
  // fine = 40_000 * 2% = 800
  // interest = 40_000 * 10% * 31 / 30 = 4133.33 -> 4133
  // iofAdd = 40_000 * 0.38% = 152
  // iofDaily = 40_000 * 0.0082% * 31 = 101.68 -> 102
  const charges = computeSuggestedRolloverCharges({
    rolledPrincipalMinor: 40_000n,
    currentDueDate: CivilDate.parse("2026-03-05"),
    nextDueDate: CivilDate.parse("2026-04-05"),
    monthlyInterestRate: "10.0",
    fineRate: "2.0",
    iofAdditionalRate: "0.38",
    iofDailyRate: "0.0082",
  });

  assertEquals(charges.daysBetweenDueDates, 31);
  assertEquals(charges.fineMinor, 800n);
  assertEquals(charges.interestMinor, 4_133n);
  assertEquals(charges.iofAdditionalMinor, 152n);
  assertEquals(charges.iofDailyMinor, 102n);
  assertEquals(charges.totalChargesMinor, 800n + 4_133n + 152n + 102n);
});

Deno.test("Credit domain: FourBalances includes committed card invoices and ProjectionEngine places items at dueDate", () => {
  // Cenário 05: Bank R$ 5.000, Reserved R$ 1.000, Card Invoice R$ 800 -> Committed R$ 800, Free R$ 3.200
  const balances = computeFourBalances({
    accounts: [{
      accountId: "a1",
      isLiquid: true,
      balanceInViewCurrencyMinor: 500_000n,
    }],
    reserves: [{
      reserveId: "r1",
      linkedAccountId: null,
      linkedAccountIsLiquid: null,
      balanceInViewCurrencyMinor: 100_000n,
    }],
    expenses: [],
    creditCardInvoices: [{ remainingInViewCurrencyMinor: 80_000n }],
    horizonEndDate: "2026-03-31",
  });
  assertEquals(balances.committedBalanceMinor, 80_000n);
  assertEquals(balances.committedCount, 1);
  assertEquals(balances.freeBalanceMinor, 320_000n);

  // ProjectionEngine allocates dre_eligible items strictly to invoice dueDate month
  const proj = buildMonthlyProjections({
    fromYearMonth: "2026-01",
    toYearMonth: "2026-04",
    openingBalanceMinor: 300_000n,
    entries: [],
    plannedReserves: [],
    creditCardItems: [
      {
        invoiceStatus: "PAID",
        dueDate: "2026-03-05",
        amountMinor: 30_000n,
        categoryId: "cat-food",
      },
      {
        invoiceStatus: "OPEN",
        dueDate: "2026-04-05",
        amountMinor: 4_500n,
        categoryId: "cat-charges",
      },
    ],
  });
  assert(proj.length === 4);
  assertEquals(proj[0].realizedExpenseMinor + proj[0].plannedExpenseMinor, 0); // Jan
  assertEquals(proj[1].realizedExpenseMinor + proj[1].plannedExpenseMinor, 0); // Feb
  assertEquals(proj[2].realizedExpenseMinor, 30_000); // Mar (dueDate month)
  assertEquals(proj[3].plannedExpenseMinor, 4_500); // Apr
});

Deno.test("Credit domain: toCreditCardDto prioritizes CLOSED/PARTIALLY_PAID with balance over upcoming OPEN (ALTO-01)", () => {
  const baseCard = {
    id: "01950000-0000-7000-8000-000000000001",
    organizationId: "01950000-0000-7000-8000-000000000002",
    contextId: "01950000-0000-7000-8000-000000000003",
    name: "Cartão Teste",
    issuer: null,
    holderName: null,
    lastFourDigits: null,
    currencyCode: "BRL",
    creditLimitMinor: 200_000n,
    closingDay: 20,
    dueDay: 5,
    defaultPaymentAccountId: null,
    defaultMonthlyInterestRate: "0",
    defaultFineRate: "0",
    defaultIofDailyRate: "0",
    defaultIofAdditionalRate: "0",
    status: "ACTIVE",
    createdByUserId: "01950000-0000-7000-8000-000000000004",
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
  };

  const makeInv = (
    id: string,
    ym: string,
    closingDate: string,
    dueDate: string,
    status: "OPEN" | "CLOSED" | "PARTIALLY_PAID" | "PAID",
    remainingAmountMinor: number,
  ) => ({
    id,
    organizationId: baseCard.organizationId,
    contextId: baseCard.contextId,
    creditCardId: baseCard.id,
    referenceYear: Number(ym.slice(0, 4)),
    referenceMonth: Number(ym.slice(5, 7)),
    referenceYearMonth: ym,
    closingDate,
    dueDate,
    currencyCode: "BRL",
    status,
    effectiveStatus: status,
    totalAmountMinor: remainingAmountMinor,
    paidAmountMinor: 0,
    remainingAmountMinor,
    creditBalanceMinor: 0,
    closedAt: null,
    rolledFromInvoiceId: null,
    rolledToInvoiceId: null,
    paidAt: null,
  });

  // 1. CLOSED with remaining > 0 beats upcoming OPEN
  const dtoClosed = toCreditCardDto(
    baseCard,
    [
      makeInv("inv-paid", "2026-02", "2026-01-20", "2026-02-05", "PAID", 0),
      makeInv(
        "inv-closed",
        "2026-03",
        "2026-02-20",
        "2026-03-05",
        "CLOSED",
        50_000,
      ),
      makeInv(
        "inv-open",
        "2026-04",
        "2026-03-20",
        "2026-04-05",
        "OPEN",
        10_000,
      ),
    ],
    "2026-02-25",
  );
  assertEquals(dtoClosed.currentInvoiceSummary?.id, "inv-closed");

  // 2. Past-closing OPEN with remaining > 0 beats upcoming OPEN
  const dtoPastOpen = toCreditCardDto(
    baseCard,
    [
      makeInv(
        "inv-past-open",
        "2026-03",
        "2026-02-20",
        "2026-03-05",
        "OPEN",
        25_000,
      ),
      makeInv(
        "inv-open",
        "2026-04",
        "2026-03-20",
        "2026-04-05",
        "OPEN",
        10_000,
      ),
    ],
    "2026-02-25",
  );
  assertEquals(dtoPastOpen.currentInvoiceSummary?.id, "inv-past-open");

  // 3. When no pending closed/past-open exists, selects upcoming OPEN
  const dtoUpcoming = toCreditCardDto(
    baseCard,
    [
      makeInv("inv-paid", "2026-03", "2026-02-20", "2026-03-05", "PAID", 0),
      makeInv(
        "inv-open",
        "2026-04",
        "2026-03-20",
        "2026-04-05",
        "OPEN",
        10_000,
      ),
    ],
    "2026-02-25",
  );
  assertEquals(dtoUpcoming.currentInvoiceSummary?.id, "inv-open");
});

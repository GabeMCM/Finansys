import { assertEquals, assertFalse, assertStringIncludes } from "@std/assert";
import { CivilDate } from "@finance/money";
import { buildNextCycleSuggestions } from "../src/modules/planning/domain/cycle-suggestion-engine.ts";
import { buildMonthlyProjections } from "../src/modules/planning/domain/projection-engine.ts";
import {
  computeIndexedExpenseAmountMinor,
  evaluatePostPaymentDivergence,
  formatIndexedCycleExplanationPT,
  formatIndexedFormulaLabelPT,
  formatPostPaymentDivergenceMessagePT,
  resolveRevenueEntryBaseContributionMinor,
} from "../src/modules/planning/domain/revenue-indexation-engine.ts";
import { buildProjectedCashFlow } from "../src/modules/reporting/domain/cash-flow-engine.ts";

Deno.test("resolveRevenueEntryBaseContributionMinor enforces PD-02 Option A per status", () => {
  assertEquals(
    resolveRevenueEntryBaseContributionMinor({
      entryKind: "INCOME",
      status: "PLANNED",
      plannedAmountMinor: 500_000n,
      settledAmountMinor: 0n,
    }),
    500_000n,
  );
  assertEquals(
    resolveRevenueEntryBaseContributionMinor({
      entryKind: "INCOME",
      status: "PENDING",
      plannedAmountMinor: 500_000n,
      settledAmountMinor: 0n,
    }),
    500_000n,
  );
  assertEquals(
    resolveRevenueEntryBaseContributionMinor({
      entryKind: "INCOME",
      status: "SETTLED",
      plannedAmountMinor: 500_000n,
      settledAmountMinor: 580_000n,
    }),
    580_000n,
  );
  assertEquals(
    resolveRevenueEntryBaseContributionMinor({
      entryKind: "INCOME",
      status: "PARTIALLY_SETTLED",
      plannedAmountMinor: 500_000n,
      settledAmountMinor: 300_000n,
    }),
    500_000n,
  );
  assertEquals(
    resolveRevenueEntryBaseContributionMinor({
      entryKind: "INCOME",
      status: "PARTIALLY_SETTLED",
      plannedAmountMinor: 500_000n,
      settledAmountMinor: 620_000n,
    }),
    620_000n,
  );
  assertEquals(
    resolveRevenueEntryBaseContributionMinor({
      entryKind: "INCOME",
      status: "CANCELLED",
      plannedAmountMinor: 500_000n,
      settledAmountMinor: 0n,
    }),
    0n,
  );
  assertEquals(
    resolveRevenueEntryBaseContributionMinor({
      entryKind: "EXPENSE",
      status: "SETTLED",
      plannedAmountMinor: 500_000n,
      settledAmountMinor: 500_000n,
    }),
    0n,
  );
});

Deno.test("computeIndexedExpenseAmountMinor & evaluatePostPaymentDivergence handle BigInt rounding and freeze rules", () => {
  // 33,33% of R$ 1.000,05 (100005) = 33331.6665 -> 33332 (R$ 333,32)
  assertEquals(computeIndexedExpenseAmountMinor(100_005n, 3333), 33_332n);
  // 50,00% of R$ 100,05 (10005) = 5002.5 -> 5003 (R$ 50,03)
  assertEquals(computeIndexedExpenseAmountMinor(10_005n, 5000), 5_003n);

  const settledPositiveDiff = evaluatePostPaymentDivergence({
    status: "SETTLED",
    plannedAmountMinor: 150_000n,
    settledAmountMinor: 150_000n,
    theoreticalAmountMinor: 180_000n,
  });
  assertEquals(settledPositiveDiff.isFrozen, true);
  assertEquals(settledPositiveDiff.referenceAmountMinor, 150_000n);
  assertEquals(settledPositiveDiff.differenceMinor, 30_000n);
  assertEquals(settledPositiveDiff.hasDivergence, true);

  const settledExact = evaluatePostPaymentDivergence({
    status: "SETTLED",
    plannedAmountMinor: 150_000n,
    settledAmountMinor: 150_000n,
    theoreticalAmountMinor: 150_000n,
  });
  assertEquals(settledExact.isFrozen, true);
  assertEquals(settledExact.hasDivergence, false);

  const partial = evaluatePostPaymentDivergence({
    status: "PARTIALLY_SETTLED",
    plannedAmountMinor: 150_000n,
    settledAmountMinor: 100_000n,
    theoreticalAmountMinor: 170_000n,
  });
  assertEquals(partial.isFrozen, true);
  assertEquals(partial.referenceAmountMinor, 150_000n);
  assertEquals(partial.differenceMinor, 20_000n);
  assertEquals(partial.hasDivergence, true);

  const openPending = evaluatePostPaymentDivergence({
    status: "PENDING",
    plannedAmountMinor: 150_000n,
    settledAmountMinor: 0n,
    theoreticalAmountMinor: 180_000n,
  });
  assertEquals(openPending.isFrozen, false);
  assertEquals(openPending.hasDivergence, false);
});

Deno.test("PT-BR human formatting produces natural explanations without technical enums (RF-093)", () => {
  assertEquals(
    formatIndexedFormulaLabelPT(3000, "Salário CLT"),
    "30,00% sobre Salário CLT",
  );
  const cycleMsg = formatIndexedCycleExplanationPT({
    percentageBps: 3000,
    targetLabel: "Salário CLT",
    projectedBaseMinor: 550_000n,
    computedMonthlyMinor: 165_000n,
    currencyCode: "BRL",
  });
  assertStringIncludes(cycleMsg, "30,00%");
  assertStringIncludes(cycleMsg, "Salário CLT");
  assertStringIncludes(cycleMsg, "5.500,00");
  assertStringIncludes(cycleMsg, "1.650,00");
  assertFalse(cycleMsg.includes("PERCENTAGE_OF_REVENUE"));
  assertFalse(cycleMsg.includes("RECURRENCE_RULE"));

  const divMsg = formatPostPaymentDivergenceMessagePT({
    expenseDescription: "Pensão",
    competenceYearMonth: "2026-11",
    currencyCode: "BRL",
    percentageBps: 3000,
    referenceAmountMinor: 150_000n,
    theoreticalAmountMinor: 180_000n,
    differenceMinor: 30_000n,
  });
  assertStringIncludes(divMsg, "nov/2026");
  assertStringIncludes(divMsg, "1.500,00");
  assertStringIncludes(divMsg, "1.800,00");
  assertStringIncludes(divMsg, "+R$ 300,00");
});

Deno.test("buildNextCycleSuggestions preserves percentage formula for indexed expense rules (ADR-031, Cenário 08)", () => {
  const salRuleId = "11111111-1111-4111-8111-111111111111";
  const penRuleId = "22222222-2222-4222-8222-222222222222";
  const incCatId = "33333333-3333-4333-8333-333333333333";
  const expCatId = "44444444-4444-4444-8444-444444444444";

  const suggestions = buildNextCycleSuggestions({
    closingYear: 2026,
    nextYear: 2027,
    includeReserveSuggestions: false,
    commitments: [],
    closingYearEntries: [
      {
        recurrenceRuleId: salRuleId,
        commitmentId: null,
        categoryId: incCatId,
        entryKind: "INCOME",
        plannedAmountMinor: 500_000n,
        settledAmountMinor: 500_000n,
        competenceDate: "2026-12-01",
        dueDate: "2026-12-05",
        status: "SETTLED",
      },
      {
        recurrenceRuleId: penRuleId,
        commitmentId: null,
        categoryId: expCatId,
        entryKind: "EXPENSE",
        plannedAmountMinor: 150_000n,
        settledAmountMinor: 150_000n,
        competenceDate: "2026-12-01",
        dueDate: "2026-12-10",
        status: "SETTLED",
      },
    ],
    rules: [
      {
        id: penRuleId,
        description: "Pensão",
        entryKind: "EXPENSE",
        accountNature: "FIXED_CONTRACT",
        defaultAmountMinor: 150_000n,
        currencyCode: "BRL",
        categoryId: expCatId,
        subcategoryId: null,
        updatedAfterLastSettlement: false,
        amountMode: "PERCENTAGE_OF_REVENUE",
        indexPercentageBps: 3000,
        indexTargetType: "RECURRENCE_RULE",
        indexBaseRecurrenceRuleId: salRuleId,
        indexTargetLabel: "Salário CLT",
        calendarSpec: {
          frequency: "MONTHLY",
          nominalDay: 10,
          shortMonthPolicy: "LAST_CALENDAR_DAY",
          weekendPolicy: "KEEP",
          startDate: CivilDate.parse("2026-01-10"),
          endDate: null,
        },
      },
      {
        id: salRuleId,
        description: "Salário CLT",
        entryKind: "INCOME",
        accountNature: "FIXED_CONTRACT",
        defaultAmountMinor: 550_000n,
        currencyCode: "BRL",
        categoryId: incCatId,
        subcategoryId: null,
        updatedAfterLastSettlement: true,
        calendarSpec: {
          frequency: "MONTHLY",
          nominalDay: 5,
          shortMonthPolicy: "LAST_CALENDAR_DAY",
          weekendPolicy: "KEEP",
          startDate: CivilDate.parse("2026-01-05"),
          endDate: null,
        },
      },
    ],
  });

  const penItem = suggestions.find((s) => s.recurrenceRuleId === penRuleId);
  assertEquals(penItem?.suggestionReasonCode, "REVENUE_INDEXED_FORMULA");
  assertEquals(penItem?.amountMode, "PERCENTAGE_OF_REVENUE");
  assertEquals(penItem?.indexPercentageBps, 3000);
  // 30% of R$ 5.500,00 = R$ 1.650,00 (not 2026's R$ 1.500,00)
  assertEquals(
    penItem?.monthlySuggestedMinor,
    Array.from({ length: 12 }, () => 165_000n),
  );
  assertStringIncludes(penItem?.suggestionExplanation ?? "", "30,00%");
  assertStringIncludes(penItem?.suggestionExplanation ?? "", "1.650,00");
});

Deno.test("buildMonthlyProjections dynamically propagates What-If revenue deltas to indexed open expenses", () => {
  const salRuleId = "11111111-1111-4111-8111-111111111111";
  const penRuleId = "22222222-2222-4222-8222-222222222222";
  const incCatId = "33333333-3333-4333-8333-333333333333";
  const expCatId = "44444444-4444-4444-8444-444444444444";

  const pts = buildMonthlyProjections({
    fromYearMonth: "2027-01",
    toYearMonth: "2027-02",
    openingBalanceMinor: 0n,
    plannedReserves: [],
    entries: [
      {
        entryId: "e-sal-jan",
        entryKind: "INCOME",
        originType: "RECURRENCE",
        status: "PLANNED",
        plannedAmountMinor: 500_000n,
        settledAmountMinor: 0n,
        competenceDate: "2027-01-01",
        categoryId: incCatId,
        recurrenceRuleId: salRuleId,
        commitmentId: null,
        dreEligible: true,
      },
      {
        entryId: "e-pen-jan",
        entryKind: "EXPENSE",
        originType: "RECURRENCE",
        status: "PLANNED",
        plannedAmountMinor: 150_000n,
        settledAmountMinor: 0n,
        competenceDate: "2027-01-01",
        categoryId: expCatId,
        recurrenceRuleId: penRuleId,
        commitmentId: null,
        dreEligible: true,
        amountMode: "PERCENTAGE_OF_REVENUE",
        indexPercentageBps: 3000,
        indexTargetType: "RECURRENCE_RULE",
        indexBaseRecurrenceRuleId: salRuleId,
      },
      // Feb: salary & pension already SETTLED -> must stay frozen!
      {
        entryId: "e-sal-feb",
        entryKind: "INCOME",
        originType: "RECURRENCE",
        status: "SETTLED",
        plannedAmountMinor: 500_000n,
        settledAmountMinor: 500_000n,
        competenceDate: "2027-02-01",
        categoryId: incCatId,
        recurrenceRuleId: salRuleId,
        commitmentId: null,
        dreEligible: true,
      },
      {
        entryId: "e-pen-feb",
        entryKind: "EXPENSE",
        originType: "RECURRENCE",
        status: "SETTLED",
        plannedAmountMinor: 150_000n,
        settledAmountMinor: 150_000n,
        competenceDate: "2027-02-01",
        categoryId: expCatId,
        recurrenceRuleId: penRuleId,
        commitmentId: null,
        dreEligible: true,
        amountMode: "PERCENTAGE_OF_REVENUE",
        indexPercentageBps: 3000,
        indexTargetType: "RECURRENCE_RULE",
        indexBaseRecurrenceRuleId: salRuleId,
      },
    ],
    adjustments: [
      {
        id: "adj-1",
        organizationId: "org",
        contextId: "ctx",
        simulationId: "sim",
        adjustmentType: "CATEGORY_DELTA",
        label: "+20% Salário",
        entryKind: "INCOME",
        targetRecurrenceRuleId: null,
        targetCategoryId: incCatId,
        amountMinor: null,
        deltaPercentBps: 2000,
        currencyCode: "BRL",
        installmentsCount: null,
        startYearMonth: "2027-01",
        endYearMonth: "2027-02",
        payload: {},
        createdAt: "2027-01-01T00:00:00Z",
        updatedAt: "2027-01-01T00:00:00Z",
      },
    ],
  });

  // Jan: Salário = 5000 + 20% = 6000; Pensão automatically propagated = 1800!
  assertEquals(pts[0].plannedIncomeMinor, 600_000);
  assertEquals(pts[0].plannedExpenseMinor, 180_000);
  assertEquals(pts[0].projectedResultMinor, 420_000);

  // Feb: SETTLED pension stays 1500
  assertEquals(pts[1].realizedExpenseMinor, 150_000);
});

Deno.test("buildProjectedCashFlow uses per-slot computed amounts for virtual PERCENTAGE_OF_REVENUE recurrences", () => {
  const overrideMap = new Map<
    string,
    { originalMinor: bigint; convertedMinor: bigint }
  >();
  overrideMap.set("rec-pen::2027-01", {
    originalMinor: 165_000n,
    convertedMinor: 165_000n,
  });

  const cf = buildProjectedCashFlow({
    organizationId: "org",
    contextIds: ["ctx"],
    currencyCode: "BRL",
    asOfDate: "2027-01-01",
    horizonDays: 30,
    includeOverdueOnDayZero: true,
    includeReserveProjection: false,
    startingBankBalanceMinor: 100_000n,
    startingReservedBalanceMinor: 0n,
    openEntries: [],
    existingRecurrenceEntryKeys: new Set(),
    cardInvoices: [],
    reserveSchedules: [],
    existingReserveScheduleKeys: new Set(),
    appliedRates: [],
    overrideVirtualRecurrenceAmounts: overrideMap,
    activeRecurrences: [
      {
        id: "rec-sal",
        contextId: "ctx",
        contextName: "Pessoal",
        entryKind: "INCOME",
        description: "Salário CLT",
        defaultAmountOriginalMinor: 550_000n,
        originalCurrencyCode: "BRL",
        defaultAmountConvertedMinor: 550_000n,
        amountMode: "FIXED",
        categoryName: "Salário",
        frequency: "MONTHLY",
        customIntervalUnit: null,
        customIntervalValue: null,
        nominalDay: 5,
        semiMonthlySecondDay: null,
        weekday: null,
        shortMonthPolicy: "LAST_CALENDAR_DAY",
        weekendPolicy: "KEEP",
        startDate: "2027-01-05",
        endDate: null,
      },
      {
        id: "rec-pen",
        contextId: "ctx",
        contextName: "Pessoal",
        entryKind: "EXPENSE",
        description: "Pensão",
        defaultAmountOriginalMinor: 0n,
        originalCurrencyCode: "BRL",
        defaultAmountConvertedMinor: 0n,
        amountMode: "PERCENTAGE_OF_REVENUE",
        categoryName: "Família",
        frequency: "MONTHLY",
        customIntervalUnit: null,
        customIntervalValue: null,
        nominalDay: 10,
        semiMonthlySecondDay: null,
        weekday: null,
        shortMonthPolicy: "LAST_CALENDAR_DAY",
        weekendPolicy: "KEEP",
        startDate: "2027-01-10",
        endDate: null,
      },
    ],
  });

  assertEquals(cf.totalProjectedInflowsMinor, 550_000);
  assertEquals(cf.totalProjectedOutflowsMinor, 165_000);
  assertEquals(cf.endingProjectedBankBalanceMinor, 485_000);
});

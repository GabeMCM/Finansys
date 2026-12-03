import { assertEquals, assertStringIncludes, assertThrows } from "@std/assert";
import { CivilDate } from "@finance/money";
import { buildCommitmentSchedule } from "../src/modules/planning/domain/commitment-calculator.ts";
import { buildNextCycleSuggestions } from "../src/modules/planning/domain/cycle-suggestion-engine.ts";
import { evaluateRecurrenceDeviation } from "../src/modules/planning/domain/deviation-detector.ts";
import { buildMonthlyProjections } from "../src/modules/planning/domain/projection-engine.ts";
import { planOccurrencesForRange } from "../src/modules/planning/domain/recurrence-calculator.ts";
import { DomainInvariantError } from "../src/shared/domain/errors.ts";

Deno.test("planOccurrencesForRange classifies PLANNED vs PENDING by END_OF_MONTH and NEXT_30_DAYS (PD-03)", () => {
  const spec = {
    frequency: "MONTHLY" as const,
    nominalDay: 15,
    shortMonthPolicy: "LAST_CALENDAR_DAY" as const,
    weekendPolicy: "KEEP" as const,
    startDate: CivilDate.parse("2026-02-15"),
  };

  const endOfMonthPlan = planOccurrencesForRange({
    spec,
    rangeStart: CivilDate.parse("2026-02-01"),
    rangeEnd: CivilDate.parse("2026-04-30"),
    todayInContextTz: CivilDate.parse("2026-02-20"),
    committedHorizonMode: "END_OF_MONTH",
  });
  assertEquals(
    endOfMonthPlan.map((p) => `${p.dueDate}:${p.initialStatus}`),
    ["2026-02-15:PENDING", "2026-03-15:PLANNED", "2026-04-15:PLANNED"],
  );

  const next30Plan = planOccurrencesForRange({
    spec,
    rangeStart: CivilDate.parse("2026-02-01"),
    rangeEnd: CivilDate.parse("2026-04-30"),
    todayInContextTz: CivilDate.parse("2026-02-20"),
    committedHorizonMode: "NEXT_30_DAYS",
  });
  assertEquals(
    next30Plan.map((p) => `${p.dueDate}:${p.initialStatus}`),
    ["2026-02-15:PENDING", "2026-03-15:PENDING", "2026-04-15:PLANNED"],
  );
});

Deno.test("evaluateRecurrenceDeviation triggers on 3 consecutive >=10% same-direction deviations and respects dismissal (RF-026, PD-06)", () => {
  // Cenário 04: default R$ 200,00; settled R$ 235,00, R$ 245,00, R$ 240,00 -> avg R$ 240,00 (+20,0%)
  const detected = evaluateRecurrenceDeviation({
    ruleDefaultAmountMinor: 20_000n,
    currencyCode: "BRL",
    deviationDismissedUntil: null,
    settledSamplesDesc: [
      {
        settledAmountMinor: 24_000n,
        competenceDate: "2026-03-01",
        dueDate: "2026-03-10",
      },
      {
        settledAmountMinor: 24_500n,
        competenceDate: "2026-02-01",
        dueDate: "2026-02-10",
      },
      {
        settledAmountMinor: 23_500n,
        competenceDate: "2026-01-01",
        dueDate: "2026-01-10",
      },
    ],
  });

  assertEquals(detected?.direction, "ABOVE");
  assertEquals(detected?.suggestedAmountMinor, 24_000);
  assertEquals(detected?.deviationPercentBps, 2000);
  assertEquals(detected?.sampleCount, 3);
  assertStringIncludes(detected?.explanation ?? "", "20,0%");

  // Mixed direction does not trigger
  const mixed = evaluateRecurrenceDeviation({
    ruleDefaultAmountMinor: 20_000n,
    currencyCode: "BRL",
    deviationDismissedUntil: null,
    settledSamplesDesc: [
      {
        settledAmountMinor: 24_000n,
        competenceDate: "2026-03-01",
        dueDate: "2026-03-10",
      },
      {
        settledAmountMinor: 15_000n,
        competenceDate: "2026-02-01",
        dueDate: "2026-02-10",
      },
      {
        settledAmountMinor: 23_500n,
        competenceDate: "2026-01-01",
        dueDate: "2026-01-10",
      },
    ],
  });
  assertEquals(mixed, null);

  // Dismissed until 2026-03-10 silences alert
  const dismissed = evaluateRecurrenceDeviation({
    ruleDefaultAmountMinor: 20_000n,
    currencyCode: "BRL",
    deviationDismissedUntil: "2026-03-10",
    settledSamplesDesc: [
      {
        settledAmountMinor: 24_000n,
        competenceDate: "2026-03-01",
        dueDate: "2026-03-10",
      },
      {
        settledAmountMinor: 24_500n,
        competenceDate: "2026-02-01",
        dueDate: "2026-02-10",
      },
      {
        settledAmountMinor: 23_500n,
        competenceDate: "2026-01-01",
        dueDate: "2026-01-10",
      },
    ],
  });
  assertEquals(dismissed, null);
});

Deno.test("buildNextCycleSuggestions implements Cenário 05 across all account natures with Portuguese explanations", () => {
  const catExp = "00000000-0000-0000-0000-000000000001";
  const catInc = "00000000-0000-0000-0000-000000000002";

  const energiaId = "10000000-0000-0000-0000-000000000001";
  const salarioId = "10000000-0000-0000-0000-000000000002";
  const iptuId = "10000000-0000-0000-0000-000000000003";
  const bonusId = "10000000-0000-0000-0000-000000000004";
  const cursoId = "10000000-0000-0000-0000-000000000005";
  const commId = "20000000-0000-0000-0000-000000000001";

  const closingEntries = [
    ...Array.from({ length: 12 }, (_, idx) => ({
      recurrenceRuleId: energiaId,
      commitmentId: null,
      categoryId: catExp,
      entryKind: "EXPENSE" as const,
      plannedAmountMinor: 20_000n,
      settledAmountMinor: 22_000n, // 12 * 220 = 2640
      competenceDate: `2026-${String(idx + 1).padStart(2, "0")}-01`,
      dueDate: `2026-${String(idx + 1).padStart(2, "0")}-10`,
      status: "SETTLED",
    })),
    ...Array.from({ length: 12 }, (_, idx) => ({
      recurrenceRuleId: salarioId,
      commitmentId: null,
      categoryId: catInc,
      entryKind: "INCOME" as const,
      plannedAmountMinor: idx < 8 ? 500_000n : 550_000n,
      settledAmountMinor: idx < 8 ? 500_000n : 550_000n,
      competenceDate: `2026-${String(idx + 1).padStart(2, "0")}-01`,
      dueDate: `2026-${String(idx + 1).padStart(2, "0")}-05`,
      status: "SETTLED",
    })),
    {
      recurrenceRuleId: iptuId,
      commitmentId: null,
      categoryId: catExp,
      entryKind: "EXPENSE" as const,
      plannedAmountMinor: 120_000n,
      settledAmountMinor: 120_000n,
      competenceDate: "2026-03-01",
      dueDate: "2026-03-15",
      status: "SETTLED",
    },
    {
      recurrenceRuleId: bonusId,
      commitmentId: null,
      categoryId: catInc,
      entryKind: "INCOME" as const,
      plannedAmountMinor: 275_000n,
      settledAmountMinor: 275_000n,
      competenceDate: "2026-11-01",
      dueDate: "2026-11-30",
      status: "SETTLED",
    },
    {
      recurrenceRuleId: bonusId,
      commitmentId: null,
      categoryId: catInc,
      entryKind: "INCOME" as const,
      plannedAmountMinor: 275_000n,
      settledAmountMinor: 275_000n,
      competenceDate: "2026-12-01",
      dueDate: "2026-12-20",
      status: "SETTLED",
    },
  ];

  const suggestions = buildNextCycleSuggestions({
    closingYear: 2026,
    nextYear: 2027,
    rules: [
      {
        id: energiaId,
        description: "Energia Elétrica",
        entryKind: "EXPENSE",
        accountNature: "CONTINUOUS_VARIABLE",
        defaultAmountMinor: 20_000n,
        currencyCode: "BRL",
        categoryId: catExp,
        subcategoryId: null,
        calendarSpec: {
          frequency: "MONTHLY",
          nominalDay: 10,
          startDate: CivilDate.parse("2026-01-10"),
        },
        updatedAfterLastSettlement: false,
      },
      {
        id: salarioId,
        description: "Salário CLT",
        entryKind: "INCOME",
        accountNature: "FIXED_CONTRACT",
        defaultAmountMinor: 550_000n,
        currencyCode: "BRL",
        categoryId: catInc,
        subcategoryId: null,
        calendarSpec: {
          frequency: "MONTHLY",
          nominalDay: 5,
          startDate: CivilDate.parse("2026-01-05"),
        },
        updatedAfterLastSettlement: false,
      },
      {
        id: iptuId,
        description: "IPTU Residencial",
        entryKind: "EXPENSE",
        accountNature: "ANNUAL_PERIODIC",
        defaultAmountMinor: 120_000n,
        currencyCode: "BRL",
        categoryId: catExp,
        subcategoryId: null,
        calendarSpec: {
          frequency: "ANNUAL",
          nominalDay: 15,
          startDate: CivilDate.parse("2026-03-15"),
        },
        updatedAfterLastSettlement: false,
      },
      {
        id: bonusId,
        description: "13º Salário / Bônus",
        entryKind: "INCOME",
        accountNature: "SEASONAL",
        defaultAmountMinor: 275_000n,
        currencyCode: "BRL",
        categoryId: catInc,
        subcategoryId: null,
        calendarSpec: {
          frequency: "MONTHLY",
          nominalDay: 20,
          startDate: CivilDate.parse("2026-01-20"),
        },
        updatedAfterLastSettlement: false,
      },
      {
        id: cursoId,
        description: "Curso de Idiomas",
        entryKind: "EXPENSE",
        accountNature: "FIXED_CONTRACT",
        defaultAmountMinor: 40_000n,
        currencyCode: "BRL",
        categoryId: catExp,
        subcategoryId: null,
        calendarSpec: {
          frequency: "MONTHLY",
          nominalDay: 10,
          startDate: CivilDate.parse("2027-01-10"),
        },
        updatedAfterLastSettlement: false,
      },
    ],
    closingYearEntries: closingEntries,
    commitments: [
      {
        id: commId,
        name: "Financiamento Auto",
        direction: "PAYABLE",
        categoryId: catExp,
        subcategoryId: null,
        currencyCode: "BRL",
        nextYearInstallments: Array.from({ length: 8 }, (_, idx) => ({
          competenceDate: `2027-${String(idx + 1).padStart(2, "0")}-01`,
          amountMinor: 100_000n,
        })),
      },
    ],
    includeReserveSuggestions: true,
  });

  const energia = suggestions.find((s) => s.label === "Energia Elétrica")!;
  assertEquals(
    energia.monthlySuggestedMinor,
    Array.from({ length: 12 }, () => 22_000n),
  );
  assertStringIncludes(energia.suggestionExplanation, "12 meses ativos");

  const salario = suggestions.find((s) => s.label === "Salário CLT")!;
  assertEquals(
    salario.monthlySuggestedMinor,
    Array.from({ length: 12 }, () => 550_000n),
  );
  assertStringIncludes(salario.suggestionExplanation, "valor contratual");

  const iptu = suggestions.find((s) => s.label === "IPTU Residencial")!;
  assertEquals(iptu.monthlySuggestedMinor[2], 120_000n);
  assertEquals(
    iptu.monthlySuggestedMinor.reduce((a, b) => a + b, 0n),
    120_000n,
  );
  assertStringIncludes(iptu.suggestionExplanation, "março/2027");

  const iptuReserve = suggestions.find((s) =>
    s.itemKind === "PLANNED_RESERVE" && s.label.includes("IPTU")
  )!;
  assertEquals(iptuReserve.monthlySuggestedMinor[0], 10_000n);

  const bonus = suggestions.find((s) => s.label === "13º Salário / Bônus")!;
  assertEquals(bonus.monthlySuggestedMinor[0], 0n);
  assertEquals(bonus.monthlySuggestedMinor[10], 275_000n);
  assertEquals(bonus.monthlySuggestedMinor[11], 275_000n);

  const curso = suggestions.find((s) => s.label === "Curso de Idiomas")!;
  assertEquals(curso.accountNature, "NO_HISTORY");
  assertStringIncludes(curso.suggestionExplanation, "Sem histórico");

  const fin = suggestions.find((s) => s.label === "Financiamento Auto")!;
  assertEquals(fin.accountNature, "LIMITED_COMMITMENT");
  assertEquals(fin.monthlySuggestedMinor.slice(0, 8), [
    100_000n,
    100_000n,
    100_000n,
    100_000n,
    100_000n,
    100_000n,
    100_000n,
    100_000n,
  ]);
  assertEquals(fin.monthlySuggestedMinor.slice(8), [0n, 0n, 0n, 0n]);
});

Deno.test("buildCommitmentSchedule splits R$ 10.000,00 in 12x with residual in 1/12 and crosses years (Cenário 08)", () => {
  const sched = buildCommitmentSchedule({
    totalAmountMinor: 1_000_000n,
    installmentsCount: 12,
    calendarSpec: {
      frequency: "MONTHLY",
      nominalDay: 10,
      shortMonthPolicy: "LAST_CALENDAR_DAY",
      weekendPolicy: "KEEP",
      startDate: CivilDate.parse("2026-11-10"),
    },
  });

  assertEquals(sched.installments.length, 12);
  assertEquals(sched.installments[0].amountMinor, 83_337n);
  assertEquals(sched.installments[1].amountMinor, 83_333n);
  assertEquals(sched.installments[0].dueDate, "2026-11-10");
  assertEquals(sched.installments[2].dueDate, "2027-01-10");
  assertEquals(sched.installments[11].dueDate, "2027-10-10");
  assertEquals(
    sched.installments.reduce((acc, i) => acc + i.amountMinor, 0n),
    1_000_000n,
  );

  assertThrows(
    () =>
      buildCommitmentSchedule({
        totalAmountMinor: 1_000_000n,
        installmentsCount: 2,
        customInstallmentsMinor: [500_000, 400_000],
        calendarSpec: {
          frequency: "MONTHLY",
          nominalDay: 10,
          startDate: CivilDate.parse("2026-11-10"),
        },
      }),
    DomainInvariantError,
  );
});

Deno.test("buildMonthlyProjections computes official vs What-If simulated balances accurately (Cenário 10)", () => {
  const catId = "00000000-0000-0000-0000-000000000010";
  const rentRuleId = "30000000-0000-0000-0000-000000000001";

  // Official: opening 0, each month Jan..Dec +1250 net = +15000 (1_500_000 minor) in Dec/2026
  const entries = Array.from({ length: 12 }, (_, idx) => {
    const ym = `2026-${String(idx + 1).padStart(2, "0")}`;
    return [
      {
        entryKind: "INCOME" as const,
        originType: "RECURRENCE",
        status: "PLANNED",
        plannedAmountMinor: 325_000n,
        settledAmountMinor: 0n,
        competenceDate: `${ym}-01`,
        categoryId: catId,
        recurrenceRuleId: null,
        commitmentId: null,
        dreEligible: true,
      },
      {
        entryKind: "EXPENSE" as const,
        originType: "RECURRENCE",
        status: "PLANNED",
        plannedAmountMinor: 200_000n,
        settledAmountMinor: 0n,
        competenceDate: `${ym}-01`,
        categoryId: catId,
        recurrenceRuleId: rentRuleId,
        commitmentId: null,
        dreEligible: true,
      },
    ];
  }).flat();

  const official = buildMonthlyProjections({
    fromYearMonth: "2026-01",
    toYearMonth: "2026-12",
    openingBalanceMinor: 0n,
    entries,
    plannedReserves: [],
  });
  assertEquals(official[11].closingBalanceMinor, 1_500_000);

  const simulated = buildMonthlyProjections({
    fromYearMonth: "2026-01",
    toYearMonth: "2026-12",
    openingBalanceMinor: 0n,
    entries,
    plannedReserves: [],
    adjustments: [
      {
        id: "40000000-0000-0000-0000-000000000001",
        organizationId: "50000000-0000-0000-0000-000000000001",
        contextId: "60000000-0000-0000-0000-000000000001",
        simulationId: "70000000-0000-0000-0000-000000000001",
        adjustmentType: "MODIFY_RECURRENCE",
        label: "Aumento de aluguel",
        entryKind: "EXPENSE",
        targetRecurrenceRuleId: rentRuleId,
        targetCategoryId: null,
        amountMinor: 280_000, // +800/month Jun..Dec = -5600
        deltaPercentBps: null,
        currencyCode: "BRL",
        installmentsCount: null,
        startYearMonth: "2026-06",
        endYearMonth: "2026-12",
        payload: {},
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
      {
        id: "40000000-0000-0000-0000-000000000002",
        organizationId: "50000000-0000-0000-0000-000000000001",
        contextId: "60000000-0000-0000-0000-000000000001",
        simulationId: "70000000-0000-0000-0000-000000000001",
        adjustmentType: "ADD_COMMITMENT",
        label: "Pós-graduação 6x",
        entryKind: "EXPENSE",
        targetRecurrenceRuleId: null,
        targetCategoryId: null,
        amountMinor: 300_000, // 6x R$ 500 Jul..Dec = -3000
        deltaPercentBps: null,
        currencyCode: "BRL",
        installmentsCount: 6,
        startYearMonth: "2026-07",
        endYearMonth: "2026-12",
        payload: {},
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ],
  });

  // 15.000,00 - 5.600,00 - 3.000,00 = 6.400,00 (640_000 minor)
  assertEquals(simulated[11].closingBalanceMinor, 640_000);
});

Deno.test("buildMonthlyProjections prevents double counting in MODIFY_RECURRENCE when months are already SETTLED (ALTO-03)", () => {
  const catId = "00000000-0000-0000-0000-000000000010";
  const rentRuleId = "30000000-0000-0000-0000-000000000001";

  const entries = [
    // Jan/2026 already SETTLED at 200_000
    {
      entryKind: "EXPENSE" as const,
      originType: "RECURRENCE",
      status: "SETTLED",
      plannedAmountMinor: 200_000n,
      settledAmountMinor: 200_000n,
      competenceDate: "2026-01-01",
      categoryId: catId,
      recurrenceRuleId: rentRuleId,
      commitmentId: null,
      dreEligible: true,
    },
    // Feb/2026 still PLANNED at 200_000
    {
      entryKind: "EXPENSE" as const,
      originType: "RECURRENCE",
      status: "PLANNED",
      plannedAmountMinor: 200_000n,
      settledAmountMinor: 0n,
      competenceDate: "2026-02-01",
      categoryId: catId,
      recurrenceRuleId: rentRuleId,
      commitmentId: null,
      dreEligible: true,
    },
  ];

  const simulated = buildMonthlyProjections({
    fromYearMonth: "2026-01",
    toYearMonth: "2026-03",
    openingBalanceMinor: 1_000_000n,
    entries,
    plannedReserves: [],
    adjustments: [
      {
        id: "40000000-0000-0000-0000-000000000003",
        organizationId: "50000000-0000-0000-0000-000000000001",
        contextId: "60000000-0000-0000-0000-000000000001",
        simulationId: "70000000-0000-0000-0000-000000000001",
        adjustmentType: "MODIFY_RECURRENCE",
        label: "Reajuste Aluguel",
        entryKind: "EXPENSE",
        targetRecurrenceRuleId: rentRuleId,
        targetCategoryId: null,
        amountMinor: 250_000,
        deltaPercentBps: null,
        currencyCode: "BRL",
        installmentsCount: null,
        startYearMonth: "2026-01",
        endYearMonth: "2026-03",
        payload: {},
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ],
  });

  // Jan settled must stay 200_000 (NOT 200_000 + 250_000!)
  assertEquals(simulated[0].realizedExpenseMinor, 200_000);
  assertEquals(simulated[0].plannedExpenseMinor, 0);
  assertEquals(simulated[0].closingBalanceMinor, 800_000);

  // Feb open is adjusted from 200_000 -> 250_000
  assertEquals(simulated[1].plannedExpenseMinor, 250_000);
  assertEquals(simulated[1].closingBalanceMinor, 550_000);

  // Mar had no materialized entry -> uses 250_000
  assertEquals(simulated[2].plannedExpenseMinor, 250_000);
  assertEquals(simulated[2].closingBalanceMinor, 300_000);
});

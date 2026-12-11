import { assert, assertEquals } from "@std/assert";
import type { DreReportDto } from "@finance/contracts";
import { evaluateBudgetAlerts } from "../src/modules/reporting/domain/budget-alert-evaluator.ts";
import {
  buildProjectedCashFlow,
  buildRealizedCashFlow,
  type ProjectedCardInvoiceInput,
  type ProjectedEntryInput,
  type ProjectedRecurrenceRuleInput,
  type ProjectedReserveScheduleInput,
  type RealizedMovementRecord,
  type TransferScopeEndpoints,
} from "../src/modules/reporting/domain/cash-flow-engine.ts";
import {
  buildPtBrCsvDocument,
  formatMinorToPtBrCsv,
  sanitizeCsvTextCell,
} from "../src/modules/reporting/domain/csv-formatter.ts";
import {
  buildDreDrillDown,
  buildDreReport,
  computeDistributionSlices,
  computeEffectiveEntryDreAmount,
  computeNetMarginBps,
  type DreBudgetRecord,
  type DreCardItemRecord,
  type DreEntryRecord,
} from "../src/modules/reporting/domain/dre-engine.ts";
import { serializeDreToCsv } from "../src/modules/reporting/domain/export-csv-builder.ts";
import {
  buildYoyComparison,
  computePercentDeltaBps,
} from "../src/modules/reporting/domain/yoy-engine.ts";

const ORG_ID = "00000000-0000-4000-8000-000000000001";
const CTX_PF = "00000000-0000-4000-8000-000000000010";
const CTX_PJ = "00000000-0000-4000-8000-000000000020";
const ACC_PF = "00000000-0000-4000-8000-000000000101";
const ACC_PJ = "00000000-0000-4000-8000-000000000102";
const CC_MKT = "00000000-0000-4000-8000-000000000201";
const CAT_SALES = "00000000-0000-4000-8000-000000000301";
const CAT_TAX = "00000000-0000-4000-8000-000000000302";
const CAT_RENT = "00000000-0000-4000-8000-000000000303";
const CAT_ADS = "00000000-0000-4000-8000-000000000304";
const CAT_FIN_INC = "00000000-0000-4000-8000-000000000305";
const CAT_FIN_EXP = "00000000-0000-4000-8000-000000000306";
const SUB_ADS_META = "00000000-0000-4000-8000-000000000401";

function mkDreEntry(
  overrides: Partial<DreEntryRecord> & { id: string },
): DreEntryRecord {
  return {
    contextId: CTX_PJ,
    contextName: "Empresa PJ",
    entryKind: "EXPENSE",
    status: "SETTLED",
    description: "Lançamento teste",
    competenceDate: "2026-11-10",
    plannedAmountMinor: 10_000n,
    settledAmountMinor: 10_000n,
    originalCurrencyCode: "BRL",
    convertedPlannedAmountMinor: 10_000n,
    convertedSettledAmountMinor: 10_000n,
    dreEligible: true,
    categoryId: CAT_RENT,
    categoryName: "Aluguel",
    subcategoryId: null,
    subcategoryName: null,
    costCenterId: null,
    costCenterName: null,
    dreClassification: "OPERATIONAL_FIXED",
    ...overrides,
  };
}

function mkDreCardItem(
  overrides: Partial<DreCardItemRecord> & { id: string },
): DreCardItemRecord {
  return {
    contextId: CTX_PJ,
    contextName: "Empresa PJ",
    invoiceDueDate: "2026-11-15",
    invoiceStatus: "CLOSED",
    description: "Compra cartão",
    originalAmountMinor: 5_000n,
    originalCurrencyCode: "BRL",
    convertedAmountMinor: 5_000n,
    dreEligible: true,
    itemStatus: "ACTIVE",
    categoryId: CAT_ADS,
    categoryName: "Marketing",
    subcategoryId: SUB_ADS_META,
    subcategoryName: "Meta Ads",
    costCenterId: CC_MKT,
    costCenterName: "Comercial",
    dreClassification: "OPERATIONAL_VARIABLE",
    ...overrides,
  };
}

Deno.test("DreEngine: calculates all 7 levels, margin bps, card competency (due_date & dre_eligible), neutralities and exact drill-down", () => {
  const entries: DreEntryRecord[] = [
    // +100.000 centavos (R$ 1.000,00) Gross Revenue settled
    mkDreEntry({
      id: "00000000-0000-4000-8000-000000001001",
      entryKind: "INCOME",
      status: "SETTLED",
      description: "Consultoria PJ",
      competenceDate: "2026-11-05",
      plannedAmountMinor: 100_000n,
      settledAmountMinor: 100_000n,
      convertedPlannedAmountMinor: 100_000n,
      convertedSettledAmountMinor: 100_000n,
      categoryId: CAT_SALES,
      categoryName: "Prestação de Serviços",
      dreClassification: "GROSS_REVENUE",
    }),
    // -10.000 (R$ 100,00) Revenue Deduction pending (included in EFFECTIVE_COMPETENCE, excluded in SETTLED_ONLY)
    mkDreEntry({
      id: "00000000-0000-4000-8000-000000001002",
      entryKind: "EXPENSE",
      status: "PENDING",
      description: "ISS sobre NF",
      competenceDate: "2026-11-12",
      plannedAmountMinor: 10_000n,
      settledAmountMinor: 0n,
      convertedPlannedAmountMinor: 10_000n,
      convertedSettledAmountMinor: 0n,
      categoryId: CAT_TAX,
      categoryName: "Impostos sobre Faturamento",
      dreClassification: "REVENUE_DEDUCTION",
    }),
    // -20.000 (R$ 200,00) Operational Fixed
    mkDreEntry({
      id: "00000000-0000-4000-8000-000000001003",
      entryKind: "EXPENSE",
      status: "SETTLED",
      description: "Aluguel Escritório",
      competenceDate: "2026-11-08",
      plannedAmountMinor: 20_000n,
      settledAmountMinor: 20_000n,
      convertedPlannedAmountMinor: 20_000n,
      convertedSettledAmountMinor: 20_000n,
      categoryId: CAT_RENT,
      categoryName: "Aluguel",
      dreClassification: "OPERATIONAL_FIXED",
    }),
    // +5.000 Financial Income
    mkDreEntry({
      id: "00000000-0000-4000-8000-000000001004",
      entryKind: "INCOME",
      status: "SETTLED",
      description: "Rendimento CDB",
      competenceDate: "2026-11-28",
      plannedAmountMinor: 5_000n,
      settledAmountMinor: 5_000n,
      convertedPlannedAmountMinor: 5_000n,
      convertedSettledAmountMinor: 5_000n,
      categoryId: CAT_FIN_INC,
      categoryName: "Rendimentos Financeiros",
      dreClassification: "FINANCIAL_INCOME",
    }),
    // -2.000 Financial Expense
    mkDreEntry({
      id: "00000000-0000-4000-8000-000000001005",
      entryKind: "EXPENSE",
      status: "PARTIALLY_SETTLED",
      description: "Tarifa Bancária",
      competenceDate: "2026-11-18",
      plannedAmountMinor: 2_000n,
      settledAmountMinor: 1_500n,
      convertedPlannedAmountMinor: 2_000n,
      convertedSettledAmountMinor: 1_500n,
      categoryId: CAT_FIN_EXP,
      categoryName: "Juros e Tarifas",
      dreClassification: "FINANCIAL_EXPENSE",
    }),
    // Neutralized: PLANNED must NOT enter DRE
    mkDreEntry({
      id: "00000000-0000-4000-8000-000000001006",
      entryKind: "EXPENSE",
      status: "PLANNED",
      description: "Projeção de compra",
      plannedAmountMinor: 50_000n,
      settledAmountMinor: 0n,
      convertedPlannedAmountMinor: 50_000n,
      convertedSettledAmountMinor: 0n,
    }),
    // Neutralized: dreEligible = false (e.g. transfer / reserve / invoice payment mirror)
    mkDreEntry({
      id: "00000000-0000-4000-8000-000000001007",
      entryKind: "EXPENSE",
      status: "SETTLED",
      dreEligible: false,
      description: "Aporte Reserva",
      plannedAmountMinor: 99_999n,
      settledAmountMinor: 99_999n,
      convertedPlannedAmountMinor: 99_999n,
      convertedSettledAmountMinor: 99_999n,
    }),
    // Neutralized: CANCELLED
    mkDreEntry({
      id: "00000000-0000-4000-8000-000000001008",
      entryKind: "INCOME",
      status: "CANCELLED",
      description: "Venda cancelada",
      plannedAmountMinor: 30_000n,
      settledAmountMinor: 0n,
      convertedPlannedAmountMinor: 30_000n,
      convertedSettledAmountMinor: 0n,
      dreClassification: "GROSS_REVENUE",
    }),
  ];

  const cardItems: DreCardItemRecord[] = [
    // Valid credit card purchase with invoice due_date in 2026-11 -> Operational Variable (-15.000)
    mkDreCardItem({
      id: "00000000-0000-4000-8000-000000002001",
      invoiceDueDate: "2026-11-15",
      invoiceStatus: "CLOSED",
      originalAmountMinor: 15_000n,
      convertedAmountMinor: 15_000n,
      dreEligible: true,
    }),
    // Principal rollover / credit carryover with dreEligible = false -> MUST NOT enter DRE
    mkDreCardItem({
      id: "00000000-0000-4000-8000-000000002002",
      invoiceDueDate: "2026-11-15",
      invoiceStatus: "OPEN",
      description: "Saldo Rolado Fatura Anterior",
      originalAmountMinor: 40_000n,
      convertedAmountMinor: 40_000n,
      dreEligible: false,
    }),
    // Invoice due_date in another month (2026-12) -> MUST NOT enter 2026-11
    mkDreCardItem({
      id: "00000000-0000-4000-8000-000000002003",
      invoiceDueDate: "2026-12-15",
      invoiceStatus: "OPEN",
      originalAmountMinor: 25_000n,
      convertedAmountMinor: 25_000n,
      dreEligible: true,
    }),
    // Reversed / inactive item -> MUST NOT enter DRE
    mkDreCardItem({
      id: "00000000-0000-4000-8000-000000002004",
      invoiceDueDate: "2026-11-15",
      invoiceStatus: "PAID",
      itemStatus: "REVERSED",
      originalAmountMinor: 8_000n,
      convertedAmountMinor: 8_000n,
      dreEligible: true,
    }),
  ];

  const budgets: DreBudgetRecord[] = [
    {
      yearMonth: "2026-11",
      categoryId: CAT_RENT,
      categoryName: "Aluguel",
      dreClassification: "OPERATIONAL_FIXED",
      convertedBudgetMinor: 18_000n,
    },
  ];

  const dre = buildDreReport({
    organizationId: ORG_ID,
    contextIds: [CTX_PJ],
    currencyCode: "BRL",
    fromYearMonth: "2026-11",
    toYearMonth: "2026-11",
    months: ["2026-11"],
    granularity: "MONTHLY",
    mode: "EFFECTIVE_COMPETENCE",
    fxMode: "HISTORICAL_PERIOD",
    entries,
    cardItems,
    budgets,
    appliedRates: [],
  });

  const lineVal = (key: string) =>
    dre.lines.find((l) => l.key === key)?.totalMinor;

  // Gross Revenue = 100.000
  assertEquals(lineVal("GROSS_REVENUE"), 100_000);
  // Deductions = 10.000
  assertEquals(lineVal("REVENUE_DEDUCTION"), 10_000);
  // Net Revenue = 90.000
  assertEquals(lineVal("NET_REVENUE"), 90_000);
  // Operational Fixed = 20.000 (budget 18.000, variance +2.000)
  assertEquals(lineVal("OPERATIONAL_FIXED"), 20_000);
  assertEquals(
    dre.lines.find((l) => l.key === "OPERATIONAL_FIXED")?.varianceMinor,
    2_000,
  );
  // Operational Variable = 15.000 (from credit card item on invoiceDueDate)
  assertEquals(lineVal("OPERATIONAL_VARIABLE"), 15_000);
  // Operational Expenses = 35.000
  assertEquals(lineVal("OPERATIONAL_EXPENSES"), 35_000);
  // Gross Operational Result = 90.000 - 35.000 = 55.000
  assertEquals(lineVal("GROSS_OPERATIONAL_RESULT"), 55_000);
  // Financial Result = +5.000 - 2.000 = +3.000
  assertEquals(lineVal("FINANCIAL_INCOME"), 5_000);
  assertEquals(lineVal("FINANCIAL_EXPENSE"), 2_000);
  assertEquals(lineVal("FINANCIAL_RESULT"), 3_000);
  // Net Operational Result = 55.000 + 3.000 = 58.000
  assertEquals(lineVal("NET_OPERATIONAL_RESULT"), 58_000);
  // Net Margin = roundHalfUp(58.000 * 10.000 / 90.000) = 6444 bps (64.44%)
  assertEquals(dre.netMarginBps, 6444);
  assertEquals(dre.monthlyMarginsBps["2026-11"], 6444);
  assertEquals(computeNetMarginBps(100n, 0n), null);

  // Drill-down exact reconciliation to the cent for NET_OPERATIONAL_RESULT & GROSS_OPERATIONAL_RESULT
  const netDrill = buildDreDrillDown({
    currencyCode: "BRL",
    months: ["2026-11"],
    entries,
    cardItems,
    mode: "EFFECTIVE_COMPETENCE",
    dreLine: "NET_OPERATIONAL_RESULT",
  });
  assertEquals(netDrill.totalAmountMinor, 58_000);
  assertEquals(netDrill.itemsCount, 6);

  const opVarDrill = buildDreDrillDown({
    currencyCode: "BRL",
    months: ["2026-11"],
    entries,
    cardItems,
    mode: "EFFECTIVE_COMPETENCE",
    dreLine: "OPERATIONAL_VARIABLE",
    costCenterId: CC_MKT,
  });
  assertEquals(opVarDrill.totalAmountMinor, 15_000);
  assertEquals(opVarDrill.items[0].sourceType, "CREDIT_CARD_ITEM");

  // SETTLED_ONLY excludes PENDING deduction and CLOSED (unpaid) credit card item, and uses settled 1.500 on partial entry
  const dreSettled = buildDreReport({
    organizationId: ORG_ID,
    contextIds: [CTX_PJ],
    currencyCode: "BRL",
    fromYearMonth: "2026-11",
    toYearMonth: "2026-11",
    months: ["2026-11"],
    granularity: "TOTAL",
    mode: "SETTLED_ONLY",
    fxMode: "HISTORICAL_PERIOD",
    entries,
    cardItems,
    budgets: [],
    appliedRates: [],
  });
  assertEquals(
    dreSettled.lines.find((l) => l.key === "NET_REVENUE")?.totalMinor,
    100_000,
  );
  assertEquals(
    dreSettled.lines.find((l) => l.key === "OPERATIONAL_VARIABLE")?.totalMinor,
    0,
  );
  assertEquals(
    dreSettled.lines.find((l) => l.key === "FINANCIAL_EXPENSE")?.totalMinor,
    1_500,
  );
  assertEquals(
    computeEffectiveEntryDreAmount(
      {
        status: "PLANNED",
        dreEligible: true,
        plannedAmountMinor: 100n,
        settledAmountMinor: 0n,
        convertedPlannedAmountMinor: 100n,
        convertedSettledAmountMinor: 0n,
      },
      "EFFECTIVE_COMPETENCE",
    ),
    null,
  );

  // Distribution slices guarantee exact 10,000 bps sum
  const slices = computeDistributionSlices([
    { id: "a", name: "A", amountMinor: 100n },
    { id: "b", name: "B", amountMinor: 100n },
    { id: "c", name: "C", amountMinor: 100n },
  ]);
  const bpsSum = slices.reduce((acc, s) => acc + s.percentageBps, 0);
  assertEquals(bpsSum, 10_000);

  // BAIXO-01: Uncategorized card items keep categoryId: null (never zeroed UUID)
  const dreUncat = buildDreReport({
    organizationId: ORG_ID,
    contextIds: [CTX_PJ],
    currencyCode: "BRL",
    fromYearMonth: "2026-11",
    toYearMonth: "2026-11",
    months: ["2026-11"],
    granularity: "TOTAL",
    mode: "EFFECTIVE_COMPETENCE",
    fxMode: "HISTORICAL_PERIOD",
    entries: [],
    cardItems: [
      mkDreCardItem({
        id: "00000000-0000-4000-8000-000000002099",
        categoryId: null,
        categoryName: "Sem categoria",
        originalAmountMinor: 7_500n,
        convertedAmountMinor: 7_500n,
      }),
    ],
    budgets: [],
    appliedRates: [],
  });
  const uncatLine = dreUncat.lines.find(
    (l) => l.key === "OPERATIONAL_VARIABLE",
  );
  assertEquals(uncatLine?.categories.length, 1);
  assertEquals(uncatLine?.categories[0].categoryId, null);
  assertEquals(uncatLine?.categories[0].totalMinor, 7_500);
});

Deno.test("CashFlowEngine: realized transfer elimination (dynamic by scope) and projected 30..365d with overdue toggle, free balance curve & break-even", () => {
  const trIntraId = "00000000-0000-4000-8000-000000005001";
  const transfers = new Map<string, TransferScopeEndpoints>([
    [
      trIntraId,
      {
        transferId: trIntraId,
        sourceContextId: CTX_PF,
        targetContextId: CTX_PJ,
        sourceAccountId: ACC_PF,
        targetAccountId: ACC_PJ,
      },
    ],
  ]);

  const movements: RealizedMovementRecord[] = [
    {
      id: "m1",
      contextId: CTX_PF,
      accountId: ACC_PF,
      movementType: "ENTRY_SETTLEMENT",
      direction: "IN",
      movementDate: "2026-11-02",
      convertedAmountMinor: 50_000n,
      transferId: null,
    },
    {
      id: "m2",
      contextId: CTX_PF,
      accountId: ACC_PF,
      movementType: "TRANSFER_OUT",
      direction: "OUT",
      movementDate: "2026-11-05",
      convertedAmountMinor: 20_000n,
      transferId: trIntraId,
    },
    {
      id: "m3",
      contextId: CTX_PJ,
      accountId: ACC_PJ,
      movementType: "TRANSFER_IN",
      direction: "IN",
      movementDate: "2026-11-05",
      convertedAmountMinor: 20_000n,
      transferId: trIntraId,
    },
    {
      id: "m4",
      contextId: CTX_PJ,
      accountId: ACC_PJ,
      movementType: "INVOICE_PAYMENT",
      direction: "OUT",
      movementDate: "2026-11-10",
      convertedAmountMinor: 12_000n,
      transferId: null,
    },
  ];

  // Consolidated PF + PJ -> transfer MUST be eliminated
  const realizedBoth = buildRealizedCashFlow({
    organizationId: ORG_ID,
    selectedContextIds: [CTX_PF, CTX_PJ],
    currencyCode: "BRL",
    from: "2026-11-01",
    to: "2026-11-30",
    groupBy: "MONTH",
    openingBalanceMinor: 10_000n,
    movements,
    transfers,
    appliedRates: [],
  });
  assertEquals(realizedBoth.eliminatedTransfersMinor, 20_000);
  assertEquals(realizedBoth.totalInflowsMinor, 50_000);
  assertEquals(realizedBoth.totalOutflowsMinor, 12_000);
  assertEquals(realizedBoth.netCashGenerationMinor, 38_000);
  assertEquals(realizedBoth.closingBalanceMinor, 48_000);

  // Single context PF only -> transfer leaves selected scope, so it is NOT eliminated
  const realizedPfOnly = buildRealizedCashFlow({
    organizationId: ORG_ID,
    selectedContextIds: [CTX_PF],
    currencyCode: "BRL",
    from: "2026-11-01",
    to: "2026-11-30",
    groupBy: "WEEK",
    openingBalanceMinor: 10_000n,
    movements,
    transfers,
    appliedRates: [],
  });
  assertEquals(realizedPfOnly.eliminatedTransfersMinor, 0);
  assertEquals(realizedPfOnly.totalInflowsMinor, 50_000);
  assertEquals(realizedPfOnly.totalOutflowsMinor, 20_000);
  assertEquals(realizedPfOnly.closingBalanceMinor, 40_000);

  // Projected Cash Flow (30 days from 2026-11-10, also testing 365 horizon length)
  const openEntries: ProjectedEntryInput[] = [
    {
      id: "00000000-0000-4000-8000-000000006001",
      contextId: CTX_PF,
      contextName: "Pessoal",
      entryKind: "EXPENSE",
      description: "Conta atrasada",
      dueDate: "2026-11-08",
      remainingOriginalMinor: 15_000n,
      originalCurrencyCode: "BRL",
      remainingConvertedMinor: 15_000n,
      categoryName: "Moradia",
    },
    {
      id: "00000000-0000-4000-8000-000000006002",
      contextId: CTX_PF,
      contextName: "Pessoal",
      entryKind: "INCOME",
      description: "Salário",
      dueDate: "2026-11-20",
      remainingOriginalMinor: 50_000n,
      originalCurrencyCode: "BRL",
      remainingConvertedMinor: 50_000n,
      categoryName: "Salário",
    },
  ];
  const recurrences: ProjectedRecurrenceRuleInput[] = [
    {
      id: "00000000-0000-4000-8000-000000006010",
      contextId: CTX_PF,
      contextName: "Pessoal",
      entryKind: "EXPENSE",
      description: "Internet Fibra",
      defaultAmountOriginalMinor: 10_000n,
      originalCurrencyCode: "BRL",
      defaultAmountConvertedMinor: 10_000n,
      categoryName: "Internet",
      frequency: "MONTHLY",
      customIntervalUnit: null,
      customIntervalValue: null,
      nominalDay: 15,
      semiMonthlySecondDay: null,
      weekday: null,
      shortMonthPolicy: "LAST_CALENDAR_DAY",
      weekendPolicy: "KEEP",
      startDate: "2026-10-15",
      endDate: null,
    },
  ];
  const cardInvoices: ProjectedCardInvoiceInput[] = [
    {
      invoiceId: "00000000-0000-4000-8000-000000006020",
      contextId: CTX_PF,
      contextName: "Pessoal",
      cardName: "Cartão Black",
      referenceYearMonth: "2026-11",
      dueDate: "2026-11-12",
      remainingOriginalMinor: 30_000n,
      originalCurrencyCode: "BRL",
      remainingConvertedMinor: 30_000n,
    },
  ];
  const reserveSchedules: ProjectedReserveScheduleInput[] = [
    {
      scheduleId: "00000000-0000-4000-8000-000000006030",
      contextId: CTX_PF,
      contextName: "Pessoal",
      reserveName: "Reserva Emergência",
      plannedAmountOriginalMinor: 25_000n,
      originalCurrencyCode: "BRL",
      plannedAmountConvertedMinor: 25_000n,
      frequency: "MONTHLY",
      customIntervalUnit: null,
      customIntervalValue: null,
      nominalDay: 18,
      semiMonthlySecondDay: null,
      shortMonthPolicy: "LAST_CALENDAR_DAY",
      weekendPolicy: "KEEP",
      startDate: "2026-10-18",
      endDate: null,
      skippedOccurrenceKeys: [],
    },
  ];

  // Starting bank = 20.000, starting reserved = 5.000 -> starting free = 15.000
  // Day 0 (2026-11-10): overdue -15.000 -> bank 5.000, free 0
  // Day 2 (2026-11-12): card invoice -30.000 -> bank -25.000 (negative!), free -30.000
  // Day 5 (2026-11-15): recurrence -10.000 -> bank -35.000 (lowest!), free -40.000
  // Day 8 (2026-11-18): reserve schedule +25.000 (parallel: bank stays -35.000, reserved 30.000, free -65.000)
  // Day 10 (2026-11-20): salary +50.000 -> bank +15.000, reserved 30.000, free -15.000 (uncovered reserve!)
  // Total outflows = 15.000 + 30.000 + 10.000 = 55.000; break-even inflows required = 55.000 - 20.000 = 35.000
  const projWithOverdue = buildProjectedCashFlow({
    organizationId: ORG_ID,
    contextIds: [CTX_PF],
    currencyCode: "BRL",
    asOfDate: "2026-11-10",
    horizonDays: 30,
    includeOverdueOnDayZero: true,
    includeReserveProjection: true,
    startingBankBalanceMinor: 20_000n,
    startingReservedBalanceMinor: 5_000n,
    openEntries,
    activeRecurrences: recurrences,
    existingRecurrenceEntryKeys: new Set(),
    cardInvoices,
    reserveSchedules,
    existingReserveScheduleKeys: new Set(),
    appliedRates: [],
  });

  assertEquals(projWithOverdue.days.length, 31);
  assertEquals(projWithOverdue.endDate, "2026-12-10");
  assertEquals(projWithOverdue.days[0].outflowsMinor, 15_000);
  assertEquals(
    projWithOverdue.days[0].events[0].isOverdueCarriedToDayZero,
    true,
  );
  assertEquals(projWithOverdue.totalProjectedOutflowsMinor, 55_000);
  assertEquals(projWithOverdue.totalProjectedInflowsMinor, 50_000);
  assertEquals(projWithOverdue.breakEvenInflowsRequiredMinor, 35_000);
  assertEquals(projWithOverdue.endingProjectedBankBalanceMinor, 15_000);
  assertEquals(projWithOverdue.endingProjectedFreeBalanceMinor, -15_000);
  assertEquals(projWithOverdue.negativeRisk.hasNegativeDays, true);
  assertEquals(projWithOverdue.negativeRisk.firstNegativeDate, "2026-11-12");
  assertEquals(projWithOverdue.negativeRisk.lowestBankBalanceMinor, -35_000);
  assertEquals(
    projWithOverdue.negativeRisk.lowestBankBalanceDate,
    "2026-11-15",
  );
  assert(projWithOverdue.negativeRisk.uncoveredReserveDaysCount > 0);

  // Toggle includeOverdueOnDayZero = false excludes 2026-11-08 overdue entry
  const projNoOverdue = buildProjectedCashFlow({
    organizationId: ORG_ID,
    contextIds: [CTX_PF],
    currencyCode: "BRL",
    asOfDate: "2026-11-10",
    horizonDays: 30,
    includeOverdueOnDayZero: false,
    includeReserveProjection: false,
    startingBankBalanceMinor: 20_000n,
    startingReservedBalanceMinor: 5_000n,
    openEntries,
    activeRecurrences: recurrences,
    existingRecurrenceEntryKeys: new Set([
      "00000000-0000-4000-8000-000000006010::2026-11",
    ]),
    cardInvoices,
    reserveSchedules,
    existingReserveScheduleKeys: new Set(),
    appliedRates: [],
  });
  assertEquals(projNoOverdue.days[0].outflowsMinor, 0);
  // Existing materialized recurrence for 2026-11-15 was deduplicated
  assertEquals(projNoOverdue.totalProjectedOutflowsMinor, 30_000);
  assertEquals(projNoOverdue.startingReservedBalanceMinor, 0);

  // 365-day horizon generates 366 days
  const proj365 = buildProjectedCashFlow({
    organizationId: ORG_ID,
    contextIds: [CTX_PF],
    currencyCode: "BRL",
    asOfDate: "2026-11-10",
    horizonDays: 365,
    includeOverdueOnDayZero: true,
    includeReserveProjection: true,
    startingBankBalanceMinor: 20_000n,
    startingReservedBalanceMinor: 0n,
    openEntries: [],
    activeRecurrences: [],
    existingRecurrenceEntryKeys: new Set(),
    cardInvoices: [],
    reserveSchedules: [],
    existingReserveScheduleKeys: new Set(),
    appliedRates: [],
  });
  assertEquals(proj365.days.length, 366);
  assertEquals(proj365.endDate, "2027-11-10");
});

Deno.test("YoyEngine: compares years with nominal deltas, percentage bps and margin p.p. deltas", () => {
  const mkAnnualDre = (
    year: number,
    revenueByMonth: Record<string, number>,
    expenseByMonth: Record<string, number>,
  ): DreReportDto => {
    const months = Array.from(
      { length: 12 },
      (_, idx) => `${year}-${String(idx + 1).padStart(2, "0")}`,
    );
    const sum = (m: Record<string, number>) =>
      Object.values(m).reduce((a, b) => a + b, 0);
    const revT = sum(revenueByMonth);
    const expT = sum(expenseByMonth);
    const resT = revT - expT;
    const netMap: Record<string, number> = {};
    for (const ym of months) {
      netMap[ym] = (revenueByMonth[ym] ?? 0) - (expenseByMonth[ym] ?? 0);
    }

    return {
      organizationId: ORG_ID,
      contextIds: [CTX_PJ],
      currencyCode: "BRL",
      fromYearMonth: `${year}-01`,
      toYearMonth: `${year}-12`,
      months,
      granularity: "MONTHLY",
      mode: "EFFECTIVE_COMPETENCE",
      fxMode: "HISTORICAL_PERIOD",
      netMarginBps: computeNetMarginBps(BigInt(resT), BigInt(revT)),
      monthlyMarginsBps: {},
      appliedRates: [],
      missingExchangeRates: [],
      warnings: [],
      lines: [
        {
          key: "NET_REVENUE",
          label: "Receita Líquida",
          level: 1,
          isSubtotal: true,
          monthlyAmountsMinor: revenueByMonth,
          totalMinor: revT,
          budgetTotalMinor: 0,
          varianceMinor: revT,
          categories: [
            {
              categoryId: CAT_SALES,
              categoryName: "Vendas",
              dreClassification: "GROSS_REVENUE",
              monthlyAmountsMinor: revenueByMonth,
              totalMinor: revT,
              budgetTotalMinor: 0,
              varianceMinor: revT,
              subcategories: [],
            },
          ],
        },
        {
          key: "OPERATIONAL_EXPENSES",
          label: "Despesas Operacionais",
          level: 1,
          isSubtotal: true,
          monthlyAmountsMinor: expenseByMonth,
          totalMinor: expT,
          budgetTotalMinor: 0,
          varianceMinor: expT,
          categories: [
            {
              categoryId: CAT_RENT,
              categoryName: "Aluguel",
              dreClassification: "OPERATIONAL_FIXED",
              monthlyAmountsMinor: expenseByMonth,
              totalMinor: expT,
              budgetTotalMinor: 0,
              varianceMinor: expT,
              subcategories: [],
            },
          ],
        },
        {
          key: "FINANCIAL_INCOME",
          label: "Receitas Financeiras",
          level: 2,
          isSubtotal: false,
          monthlyAmountsMinor: {},
          totalMinor: 0,
          budgetTotalMinor: 0,
          varianceMinor: 0,
          categories: [],
        },
        {
          key: "FINANCIAL_EXPENSE",
          label: "Despesas Financeiras",
          level: 2,
          isSubtotal: false,
          monthlyAmountsMinor: {},
          totalMinor: 0,
          budgetTotalMinor: 0,
          varianceMinor: 0,
          categories: [],
        },
        {
          key: "NET_OPERATIONAL_RESULT",
          label: "Resultado Líquido",
          level: 1,
          isSubtotal: true,
          monthlyAmountsMinor: netMap,
          totalMinor: resT,
          budgetTotalMinor: 0,
          varianceMinor: resT,
          categories: [],
        },
      ],
    };
  };

  // 2025: Rev 100.000, Exp 80.000, Result 20.000 -> Margin 20.00% (2000 bps)
  // 2026: Rev 150.000 (+50%), Exp 90.000 (+12.5%), Result 60.000 (+200%) -> Margin 40.00% (4000 bps, +20.00 p.p. = +2000 bps)
  const dre2025 = mkAnnualDre(
    2025,
    { "2025-01": 100_000 },
    { "2025-01": 80_000 },
  );
  const dre2026 = mkAnnualDre(
    2026,
    { "2026-01": 150_000 },
    { "2026-01": 90_000 },
  );

  const yoy = buildYoyComparison({
    organizationId: ORG_ID,
    contextIds: [CTX_PJ],
    currencyCode: "BRL",
    fxMode: "HISTORICAL_PERIOD",
    years: [2026, 2025], // unsorted input verifies sorting
    dreByYear: new Map([
      [2025, dre2025],
      [2026, dre2026],
    ]),
    appliedRates: [],
  });

  assertEquals(yoy.years, [2025, 2026]);
  assertEquals(yoy.primaryComparison?.baseYear, 2025);
  assertEquals(yoy.primaryComparison?.compareYear, 2026);
  assertEquals(yoy.primaryComparison?.revenueDeltaMinor, 50_000);
  assertEquals(yoy.primaryComparison?.revenueDeltaPercentBps, 5_000); // +50.00%
  assertEquals(yoy.primaryComparison?.expenseDeltaMinor, 10_000);
  assertEquals(yoy.primaryComparison?.expenseDeltaPercentBps, 1_250); // +12.50%
  assertEquals(yoy.primaryComparison?.resultDeltaMinor, 40_000);
  assertEquals(yoy.primaryComparison?.resultDeltaPercentBps, 20_000); // +200.00%
  assertEquals(yoy.primaryComparison?.marginDeltaBps, 2_000); // +20.00 p.p.

  assertEquals(yoy.months.length, 12);
  assertEquals(yoy.months[0].monthLabel, "Janeiro");
  assertEquals(yoy.months[0].primaryDeltaMarginBps, 2_000);
  assertEquals(yoy.categories[0].categoryId, CAT_SALES);
  assertEquals(yoy.categories[0].deltaMinor, 50_000);
  assertEquals(computePercentDeltaBps(100n, 0n), null);
});

Deno.test("BudgetAlertEvaluator: triggers AMBER at >=85% and RED at >=100%", () => {
  const alerts = evaluateBudgetAlerts([
    {
      kind: "CATEGORY",
      id: CAT_RENT,
      name: "Aluguel",
      contextId: CTX_PJ,
      contextName: "Empresa PJ",
      currencyCode: "BRL",
      actualMinor: 8_499n,
      budgetMinor: 10_000n,
    },
    {
      kind: "CATEGORY",
      id: CAT_ADS,
      name: "Marketing",
      contextId: CTX_PJ,
      contextName: "Empresa PJ",
      currencyCode: "BRL",
      actualMinor: 8_500n,
      budgetMinor: 10_000n,
    },
    {
      kind: "COST_CENTER",
      id: CC_MKT,
      name: "Comercial",
      contextId: CTX_PJ,
      contextName: "Empresa PJ",
      currencyCode: "BRL",
      actualMinor: 12_500n,
      budgetMinor: 10_000n,
    },
  ]);

  assertEquals(alerts.length, 2);
  assertEquals(alerts[0].code, "BUDGET_WARNING_85");
  assertEquals(alerts[0].severity, "AMBER");
  assertEquals(alerts[0].usagePercentBps, 8_500);
  assertEquals(alerts[0].amountMinor, 1_500);

  assertEquals(alerts[1].code, "BUDGET_EXCEEDED_100");
  assertEquals(alerts[1].severity, "RED");
  assertEquals(alerts[1].usagePercentBps, 12_500);
  assertEquals(alerts[1].amountMinor, 2_500);
});

Deno.test("CsvFormatter: PT-BR currency format, UTF-8 BOM, ';' delimiter, CRLF and formula injection neutralization", () => {
  assertEquals(formatMinorToPtBrCsv(123_456n, "BRL"), "R$ 1.234,56");
  assertEquals(formatMinorToPtBrCsv(-45_000n, "BRL"), "-R$ 450,00");
  assertEquals(formatMinorToPtBrCsv(100_050n, "USD"), "$ 1.000,50");

  assertEquals(sanitizeCsvTextCell("=SUM(A1:A2)"), `"'=SUM(A1:A2)"`);
  assertEquals(
    sanitizeCsvTextCell(" +cmd|' /C calc'!A0"),
    `"' +cmd|' /C calc'!A0"`,
  );
  assertEquals(sanitizeCsvTextCell("-100+200"), `"'-100+200"`);
  assertEquals(sanitizeCsvTextCell(`@IMPORT("x")`), `"'@IMPORT(""x"")"`);

  const doc = buildPtBrCsvDocument({
    metadataRows: [["Organização", '=HYPERLINK("http://evil")']],
    headers: ["Descrição", "Valor"],
    rows: [
      [
        { kind: "text", value: "+Ataque" },
        { kind: "raw", value: formatMinorToPtBrCsv(123_456n, "BRL") },
      ],
    ],
  });

  assert(doc.startsWith("\uFEFF"));
  assert(doc.includes("\r\n"));
  assert(doc.includes(`"Organização";"'=HYPERLINK(""http://evil"")"`));
  assert(doc.includes(`"'+Ataque";"R$ 1.234,56"`));

  const dreCsv = serializeDreToCsv({
    organizationName: "Empresa Teste",
    contextNames: ["Empresa PJ"],
    generatedAtIso: "2026-11-30T12:00:00.000Z",
    dre: buildDreReport({
      organizationId: ORG_ID,
      contextIds: [CTX_PJ],
      currencyCode: "BRL",
      fromYearMonth: "2026-11",
      toYearMonth: "2026-11",
      months: ["2026-11"],
      granularity: "MONTHLY",
      mode: "EFFECTIVE_COMPETENCE",
      fxMode: "HISTORICAL_PERIOD",
      entries: [
        mkDreEntry({
          id: "00000000-0000-4000-8000-000000009001",
          entryKind: "INCOME",
          categoryId: CAT_SALES,
          categoryName: "Serviços",
          dreClassification: "GROSS_REVENUE",
          plannedAmountMinor: 123_456n,
          settledAmountMinor: 123_456n,
          convertedPlannedAmountMinor: 123_456n,
          convertedSettledAmountMinor: 123_456n,
        }),
      ],
      cardItems: [],
      budgets: [],
      appliedRates: [],
    }),
  });
  assert(dreCsv.startsWith("\uFEFF"));
  assert(dreCsv.includes(`"R$ 1.234,56"`));
  assert(dreCsv.includes(`"Perfis financeiros"`));
  assert(
    dreCsv.includes(`"Resultado do Período (Lucro e Gastos — DRE)"`),
  );
  assert(dreCsv.includes(`"Diferença (Realizado vs. Orçado)"`));
});

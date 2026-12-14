import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type {
  ConsolidatedReportDto,
  CostCenterDto,
  DreDrillDownDto,
  DreReportDto,
  ExecutiveDashboardDto,
  PermissionCode,
  PrintReportSnapshotDto,
  ProjectedCashFlowDto,
  RealizedCashFlowDto,
  Role,
  YearOverYearComparisonDto,
} from "@finance/contracts";
import { AuthProvider } from "@/app/providers/AuthProvider.tsx";
import { FinanceWorkspaceProvider } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { ThemeProvider } from "@/app/providers/ThemeProvider.tsx";
import { ToastProvider } from "@/app/providers/ToastProvider.tsx";
import { RouterProvider } from "@/app/router.tsx";
import { AuditLogPage } from "@/features/audit/AuditLogPage.tsx";
import { AnnualComparisonPage } from "@/features/reporting/AnnualComparisonPage.tsx";
import { CashFlowPage } from "@/features/reporting/CashFlowPage.tsx";
import { ConsolidatedAnalyticsPage } from "@/features/reporting/ConsolidatedAnalyticsPage.tsx";
import { CostCenterBarChart } from "@/features/reporting/CostCenterBarChart.tsx";
import { DreReportPage } from "@/features/reporting/DreReportPage.tsx";
import { ExecutiveDashboardPage } from "@/features/reporting/ExecutiveDashboardPage.tsx";
import { CategoriesPage } from "@/features/settings/CategoriesPage.tsx";
import { CostCentersPage } from "@/features/settings/CostCentersPage.tsx";
import {
  humanizeApiError,
  humanizeAuditAction,
  humanizeAuditEntity,
  sanitizeUserMessage,
} from "@/shared/errors/humanizeError.ts";
import { AppShell } from "@/shared/layout/AppShell.tsx";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-30T15:00:00.000Z"));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const ORG_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CTX_BIZ_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const CTX_USD_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbc";
const CTX_HIDDEN_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbd";
const ACC_BRL_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const CAT_SERV_ID = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const CAT_MKT_ID = "cccccccc-cccc-4ccc-8ccc-ccccccccccc2";
const CC_ADM_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1";
const CC_COM_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2";
const USER_ID = "99999999-9999-4999-8999-999999999999";

const TECHNICAL_LEAK_REGEX =
  /(\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b|\b(?:400|401|403|404|409|422|429|500|502|503)(?!,\d{2})\b|GROSS_REVENUE|REVENUE_DEDUCTION|OPERATIONAL_FIXED|OPERATIONAL_VARIABLE|FINANCIAL_EXPENSE|EFFECTIVE_COMPETENCE|SETTLED_ONLY|HISTORICAL_PERIOD|CONSTANT_AS_OF|BUDGET_WARNING_85|BUDGET_EXCEEDED_100|NEGATIVE_CASH_RISK|REPORT_EXPORTED|COST_CENTER_CREATED|COST_CENTER_UPDATED|ERR_|SQLSTATE|TypeError|ZodError)/i;

function ok(data: unknown, status = 200, warnings: unknown[] = []) {
  return new Response(
    JSON.stringify({
      data,
      meta: { requestId: "req_rep_test", warnings },
    }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

function paginatedOk(data: unknown[]) {
  return new Response(
    JSON.stringify({
      data,
      pagination: {
        page: 1,
        pageSize: 30,
        totalItems: data.length,
        totalPages: 1,
      },
      meta: { requestId: "req_rep_page", warnings: [] },
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

const SAMPLE_COST_CENTERS: CostCenterDto[] = [
  {
    id: CC_ADM_ID,
    organizationId: ORG_ID,
    contextId: CTX_BIZ_ID,
    name: "Administrativo",
    code: "ADM-01",
    description: "Despesas administrativas centrais",
    monthlyBudgetLimitMinor: 100000,
    currencyCode: "BRL",
    isActive: true,
    createdByUserId: USER_ID,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: CC_COM_ID,
    organizationId: ORG_ID,
    contextId: CTX_BIZ_ID,
    name: "Comercial",
    code: "COM-01",
    description: "Equipe e campanhas comerciais",
    monthlyBudgetLimitMinor: 200000,
    currencyCode: "BRL",
    isActive: true,
    createdByUserId: USER_ID,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

const SAMPLE_DASHBOARD: ExecutiveDashboardDto = {
  organizationId: ORG_ID,
  contextIds: [CTX_BIZ_ID],
  currencyCode: "BRL",
  from: "2026-11-01",
  to: "2026-11-30",
  asOfDate: "2026-11-30",
  kpis: {
    netRevenueMinor: 4850000,
    totalExpensesMinor: 3120000,
    netOperationalResultMinor: 1730000,
    netMarginBps: 3567,
    previousPeriodNetRevenueMinor: 4310000,
    previousPeriodTotalExpensesMinor: 3220000,
    previousPeriodNetResultMinor: 1090000,
    revenueDeltaMinor: 540000,
    revenueDeltaPercentBps: 1253,
    expenseDeltaMinor: -100000,
    expenseDeltaPercentBps: -311,
    resultDeltaMinor: 640000,
    resultDeltaPercentBps: 5872,
  },
  balances: {
    bankBalanceMinor: 3640000,
    liquidBankBalanceMinor: 3640000,
    illiquidBankBalanceMinor: 0,
    reservedBalanceMinor: 1000000,
    committedBalanceMinor: 0,
    freeBalanceMinor: 2640000,
    contextSummaries: [],
  },
  evolution: [
    {
      periodKey: "2026-10",
      label: "Out/26",
      realizedInflowsMinor: 4310000,
      realizedOutflowsMinor: 3220000,
      projectedInflowsMinor: 0,
      projectedOutflowsMinor: 0,
      closingBankBalanceMinor: 1910000,
    },
    {
      periodKey: "2026-11",
      label: "Nov/26",
      realizedInflowsMinor: 4850000,
      realizedOutflowsMinor: 3120000,
      projectedInflowsMinor: 0,
      projectedOutflowsMinor: 0,
      closingBankBalanceMinor: 3640000,
    },
  ],
  expenseByCategory: [
    {
      id: CAT_MKT_ID,
      name: "Marketing e Tráfego",
      nature: "EXPENSE",
      dreClassification: "OPERATIONAL_VARIABLE",
      amountMinor: 2120000,
      percentageBps: 6795,
    },
    {
      id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc9",
      name: "Operação",
      nature: "EXPENSE",
      dreClassification: "OPERATIONAL_FIXED",
      amountMinor: 1000000,
      percentageBps: 3205,
    },
  ],
  incomeByCategory: [
    {
      id: CAT_SERV_ID,
      name: "Prestação de Serviços",
      nature: "INCOME",
      dreClassification: "GROSS_REVENUE",
      amountMinor: 4850000,
      percentageBps: 10000,
    },
  ],
  expenseByCostCenter: [
    {
      id: CC_ADM_ID,
      name: "Administrativo",
      amountMinor: 180000,
      percentageBps: 5000,
    },
    {
      id: CC_COM_ID,
      name: "Comercial",
      amountMinor: 88000,
      percentageBps: 2500,
    },
    {
      id: null,
      name: "Sem centro de custo",
      amountMinor: 92000,
      percentageBps: 2500,
    },
  ],
  alerts: [
    {
      code: "BUDGET_EXCEEDED_100",
      severity: "RED",
      title: "Administrativo excedeu o teto mensal",
      message: "Consumo atingiu 180% do limite mensal configurado.",
      contextId: CTX_BIZ_ID,
      contextName: "Empresa Alfa",
      entityId: CC_ADM_ID,
      amountMinor: 180000,
      currencyCode: "BRL",
      usagePercentBps: 18000,
    },
    {
      code: "BUDGET_WARNING_85",
      severity: "AMBER",
      title: "Marketing próximo do teto mensal",
      message: "Gasto acumulado atingiu 88% do orçamento de novembro.",
      contextId: CTX_BIZ_ID,
      contextName: "Empresa Alfa",
      entityId: CAT_MKT_ID,
      amountMinor: 88000,
      currencyCode: "BRL",
      usagePercentBps: 8800,
    },
  ],
  missingExchangeRates: [],
  warnings: [],
};

const SAMPLE_DRE: DreReportDto = {
  organizationId: ORG_ID,
  contextIds: [CTX_BIZ_ID],
  currencyCode: "BRL",
  fromYearMonth: "2026-10",
  toYearMonth: "2026-11",
  months: ["2026-10", "2026-11"],
  granularity: "MONTHLY",
  mode: "EFFECTIVE_COMPETENCE",
  fxMode: "HISTORICAL_PERIOD",
  lines: [
    {
      key: "GROSS_REVENUE",
      label: "(+) Receita Bruta",
      level: 1,
      isSubtotal: false,
      monthlyAmountsMinor: { "2026-10": 4500000, "2026-11": 5200000 },
      totalMinor: 9700000,
      budgetTotalMinor: 9000000,
      varianceMinor: 700000,
      categories: [
        {
          categoryId: CAT_SERV_ID,
          categoryName: "Prestação de Serviços",
          dreClassification: "GROSS_REVENUE",
          monthlyAmountsMinor: { "2026-10": 4500000, "2026-11": 5200000 },
          totalMinor: 9700000,
          budgetTotalMinor: 9000000,
          varianceMinor: 700000,
          subcategories: [],
        },
      ],
    },
    {
      key: "REVENUE_DEDUCTION",
      label: "(-) Deduções de Receita",
      level: 1,
      isSubtotal: false,
      monthlyAmountsMinor: { "2026-10": -270000, "2026-11": -312000 },
      totalMinor: -582000,
      budgetTotalMinor: -540000,
      varianceMinor: -42000,
      categories: [],
    },
    {
      key: "NET_REVENUE",
      label: "(=) Receita Líquida",
      level: 1,
      isSubtotal: true,
      monthlyAmountsMinor: { "2026-10": 4230000, "2026-11": 4888000 },
      totalMinor: 9118000,
      budgetTotalMinor: 8460000,
      varianceMinor: 658000,
      categories: [],
    },
    {
      key: "OPERATIONAL_EXPENSES",
      label: "(-) Despesas Operacionais",
      level: 1,
      isSubtotal: true,
      monthlyAmountsMinor: { "2026-10": -2800000, "2026-11": -3100000 },
      totalMinor: -5900000,
      budgetTotalMinor: -5600000,
      varianceMinor: -300000,
      categories: [],
    },
    {
      key: "OPERATIONAL_VARIABLE",
      label: "Despesas Variáveis",
      level: 2,
      isSubtotal: false,
      monthlyAmountsMinor: { "2026-10": -1000000, "2026-11": -1250000 },
      totalMinor: -2250000,
      budgetTotalMinor: -2000000,
      varianceMinor: -250000,
      categories: [
        {
          categoryId: CAT_MKT_ID,
          categoryName: "Marketing e Tráfego",
          dreClassification: "OPERATIONAL_VARIABLE",
          monthlyAmountsMinor: { "2026-10": -1000000, "2026-11": -1250000 },
          totalMinor: -2250000,
          budgetTotalMinor: -2000000,
          varianceMinor: -250000,
          subcategories: [],
        },
      ],
    },
    {
      key: "FINANCIAL_EXPENSE",
      label: "(-) Despesas Financeiras (Encargos e Juros)",
      level: 2,
      isSubtotal: false,
      monthlyAmountsMinor: { "2026-10": -12000, "2026-11": -48000 },
      totalMinor: -60000,
      budgetTotalMinor: 0,
      varianceMinor: -60000,
      categories: [],
    },
    {
      key: "NET_OPERATIONAL_RESULT",
      label: "(=) Resultado Operacional Líquido",
      level: 1,
      isSubtotal: true,
      monthlyAmountsMinor: { "2026-10": 1418000, "2026-11": 1740000 },
      totalMinor: 3158000,
      budgetTotalMinor: 2860000,
      varianceMinor: 298000,
      categories: [],
    },
  ],
  netMarginBps: 3463,
  monthlyMarginsBps: { "2026-10": 3352, "2026-11": 3560 },
  appliedRates: [],
  missingExchangeRates: [],
  warnings: [],
};

const SAMPLE_DRILLDOWN: DreDrillDownDto = {
  currencyCode: "BRL",
  totalAmountMinor: -1250000,
  itemsCount: 1,
  items: [
    {
      sourceType: "FINANCIAL_ENTRY",
      sourceId: "77777777-7777-4777-8777-777777777701",
      contextId: CTX_BIZ_ID,
      contextName: "Empresa Alfa",
      competenceDate: "2026-11-12",
      yearMonth: "2026-11",
      description: "Campanha Google Ads Novembro",
      categoryId: CAT_MKT_ID,
      categoryName: "Marketing e Tráfego",
      subcategoryId: null,
      subcategoryName: null,
      costCenterId: null,
      costCenterName: null,
      dreClassification: "OPERATIONAL_VARIABLE",
      signedOriginalAmountMinor: -1250000,
      originalCurrencyCode: "BRL",
      signedConvertedAmountMinor: -1250000,
      targetCurrencyCode: "BRL",
      statusLabel: "Realizado",
    },
  ],
};

const SAMPLE_PROJECTED_CF: ProjectedCashFlowDto = {
  organizationId: ORG_ID,
  contextIds: [CTX_BIZ_ID],
  currencyCode: "BRL",
  asOfDate: "2026-11-30",
  horizonDays: 30,
  endDate: "2026-12-30",
  startingBankBalanceMinor: 1000000,
  startingReservedBalanceMinor: 400000,
  startingFreeBalanceMinor: 600000,
  totalProjectedInflowsMinor: 0,
  totalProjectedOutflowsMinor: 1350000,
  endingProjectedBankBalanceMinor: -350000,
  endingProjectedFreeBalanceMinor: -750000,
  breakEvenInflowsRequiredMinor: 350000,
  totalOutflowsCoverageTargetMinor: 1350000,
  negativeRisk: {
    hasNegativeDays: true,
    negativeDaysCount: 2,
    firstNegativeDate: "2026-12-05",
    lowestBankBalanceMinor: -350000,
    lowestBankBalanceDate: "2026-12-05",
    uncoveredReserveDaysCount: 3,
    firstUncoveredReserveDate: "2026-12-04",
  },
  days: [
    {
      date: "2026-11-30",
      dayOffset: 0,
      inflowsMinor: 0,
      outflowsMinor: 150000,
      netDayMinor: -150000,
      projectedBankBalanceMinor: 850000,
      projectedReservedBalanceMinor: 400000,
      projectedFreeBalanceMinor: 450000,
      isNegativeBankBalance: false,
      isUncoveredReserveRisk: false,
      events: [
        {
          sourceType: "FINANCIAL_ENTRY",
          sourceId: "88888888-8888-4888-8888-888888888801",
          contextId: CTX_BIZ_ID,
          contextName: "Empresa Alfa",
          title: "Aluguel atrasado",
          dueDate: "2026-11-25",
          isOverdueCarriedToDayZero: true,
          direction: "OUT",
          amountMinor: 150000,
          originalCurrencyCode: "BRL",
          convertedAmountMinor: 150000,
          categoryName: "Instalações",
        },
      ],
    },
    {
      date: "2026-12-05",
      dayOffset: 5,
      inflowsMinor: 0,
      outflowsMinor: 1200000,
      netDayMinor: -1200000,
      projectedBankBalanceMinor: -350000,
      projectedReservedBalanceMinor: 400000,
      projectedFreeBalanceMinor: -750000,
      isNegativeBankBalance: true,
      isUncoveredReserveRisk: true,
      events: [
        {
          sourceType: "CREDIT_CARD_INVOICE",
          sourceId: "88888888-8888-4888-8888-888888888802",
          contextId: CTX_BIZ_ID,
          contextName: "Empresa Alfa",
          title: "Fatura Cartão Corporativo (Saldo restante no vencimento)",
          dueDate: "2026-12-05",
          isOverdueCarriedToDayZero: false,
          direction: "OUT",
          amountMinor: 1200000,
          originalCurrencyCode: "BRL",
          convertedAmountMinor: 1200000,
          categoryName: null,
        },
      ],
    },
  ],
  appliedRates: [],
  missingExchangeRates: [],
  warnings: [],
};

const SAMPLE_REALIZED_CF: RealizedCashFlowDto = {
  organizationId: ORG_ID,
  contextIds: [CTX_BIZ_ID],
  currencyCode: "BRL",
  from: "2026-10-01",
  to: "2026-11-30",
  groupBy: "MONTH",
  openingBalanceMinor: 1200000,
  totalInflowsMinor: 4850000,
  totalOutflowsMinor: 3120000,
  netCashGenerationMinor: 1730000,
  closingBalanceMinor: 2930000,
  eliminatedTransfersMinor: 250000,
  periods: [
    {
      periodKey: "2026-11",
      label: "Novembro/2026",
      startDate: "2026-11-01",
      endDate: "2026-11-30",
      openingBalanceMinor: 1200000,
      inflowsMinor: 4850000,
      outflowsMinor: 3120000,
      netCashMinor: 1730000,
      closingBalanceMinor: 2930000,
    },
  ],
  appliedRates: [],
  missingExchangeRates: [],
  warnings: [],
};

const SAMPLE_YOY: YearOverYearComparisonDto = {
  organizationId: ORG_ID,
  contextIds: [CTX_BIZ_ID],
  currencyCode: "BRL",
  fxMode: "HISTORICAL_PERIOD",
  years: [2025, 2026],
  annualTotals: [
    {
      year: 2025,
      netRevenueMinor: 40000000,
      totalExpensesMinor: 30000000,
      netResultMinor: 10000000,
      netMarginBps: 2500,
    },
    {
      year: 2026,
      netRevenueMinor: 50000000,
      totalExpensesMinor: 35000000,
      netResultMinor: 15000000,
      netMarginBps: 3000,
    },
  ],
  primaryComparison: {
    baseYear: 2025,
    compareYear: 2026,
    revenueDeltaMinor: 10000000,
    revenueDeltaPercentBps: 2500,
    expenseDeltaMinor: 5000000,
    expenseDeltaPercentBps: 1667,
    resultDeltaMinor: 5000000,
    resultDeltaPercentBps: 5000,
    marginDeltaBps: 500,
  },
  months: [
    {
      monthNumber: 1,
      monthLabel: "Janeiro",
      byYear: {
        "2025": {
          year: 2025,
          netRevenueMinor: 3000000,
          totalExpensesMinor: 2200000,
          netResultMinor: 800000,
          netMarginBps: 2667,
        },
        "2026": {
          year: 2026,
          netRevenueMinor: 4000000,
          totalExpensesMinor: 2700000,
          netResultMinor: 1300000,
          netMarginBps: 3250,
        },
      },
      primaryDeltaRevenueMinor: 1000000,
      primaryDeltaRevenuePercentBps: 3333,
      primaryDeltaExpenseMinor: 500000,
      primaryDeltaExpensePercentBps: 2273,
      primaryDeltaResultMinor: 500000,
      primaryDeltaMarginBps: 583,
    },
  ],
  categories: [
    {
      categoryId: CAT_SERV_ID,
      categoryName: "Prestação de Serviços",
      nature: "INCOME",
      dreClassification: "GROSS_REVENUE",
      totalsByYearMinor: { "2025": 40000000, "2026": 50000000 },
      deltaMinor: 10000000,
      deltaPercentBps: 2500,
    },
  ],
  appliedRates: [],
  missingExchangeRates: [],
  warnings: [],
};

const SAMPLE_CONSOLIDATED: ConsolidatedReportDto = {
  organizationId: ORG_ID,
  targetCurrencyCode: "BRL",
  fromYearMonth: "2026-11",
  toYearMonth: "2026-11",
  asOfDate: "2026-11-30",
  fxMode: "HISTORICAL_PERIOD",
  totalBankBalanceMinor: 3500000,
  totalReservedBalanceMinor: 0,
  totalCommittedBalanceMinor: 0,
  totalFreeBalanceMinor: 3500000,
  totalNetRevenueMinor: 3500000,
  totalExpensesMinor: 1900000,
  totalNetResultMinor: 1600000,
  netMarginBps: 4571,
  eliminatedInternalTransfersMinor: 400000,
  dre: SAMPLE_DRE,
  contexts: [
    {
      contextId: CTX_BIZ_ID,
      contextName: "Empresa Brasil",
      contextType: "BUSINESS",
      originalCurrencyCode: "BRL",
      bankBalanceOriginalMinor: 2000000,
      bankBalanceConvertedMinor: 2000000,
      reservedBalanceConvertedMinor: 0,
      committedBalanceConvertedMinor: 0,
      freeBalanceConvertedMinor: 2000000,
      netRevenueOriginalMinor: 3000000,
      netRevenueConvertedMinor: 3000000,
      totalExpensesOriginalMinor: 1500000,
      totalExpensesConvertedMinor: 1500000,
      netResultConvertedMinor: 1500000,
    },
    {
      contextId: CTX_USD_ID,
      contextName: "Consultoria Global",
      contextType: "BUSINESS",
      originalCurrencyCode: "USD",
      bankBalanceOriginalMinor: 300000,
      bankBalanceConvertedMinor: 1500000,
      reservedBalanceConvertedMinor: 0,
      committedBalanceConvertedMinor: 0,
      freeBalanceConvertedMinor: 1500000,
      netRevenueOriginalMinor: 100000,
      netRevenueConvertedMinor: 500000,
      totalExpensesOriginalMinor: 80000,
      totalExpensesConvertedMinor: 400000,
      netResultConvertedMinor: 100000,
    },
  ],
  appliedRates: [
    {
      fromCurrencyCode: "USD",
      toCurrencyCode: "BRL",
      rateDate: "2026-11-30",
      effectiveFromDate: "2026-11-30",
      rate: "5.00000000",
      source: "PTAX",
      isFallbackHoliday: false,
    },
  ],
  missingExchangeRates: [],
  warnings: [],
};

function mockBaseWorkspace(
  url: string,
  role: Role = "OWNER",
  customPermissions?: Record<string, PermissionCode[]>,
): Response | null {
  const defaultPermsByRole: Record<Role, PermissionCode[]> = {
    OWNER: [
      "report:read",
      "report:export",
      "category:read",
      "category:manage",
      "entry:create",
      "audit:read",
    ],
    MANAGER: [
      "report:read",
      "report:export",
      "category:read",
      "category:manage",
      "entry:create",
    ],
    OPERATOR: ["report:read", "category:read", "entry:create"],
    VIEWER: ["report:read", "report:export", "category:read"],
    CUSTOM: [],
  };

  if (url.includes("/auth/refresh")) {
    return ok({
      accessToken: "token_rep",
      user: {
        id: USER_ID,
        fullName: "Ana Beatriz",
        email: "ana@empresa.com",
      },
      activeOrganization: {
        id: ORG_ID,
        name: "Grupo Alfa Ltda.",
        slug: "grupo-alfa",
        baseCurrencyCode: "BRL",
        defaultTimezone: "America/Sao_Paulo",
        committedHorizonMode: "END_OF_MONTH",
        status: "ACTIVE",
        role,
      },
      organizations: [
        {
          id: ORG_ID,
          name: "Grupo Alfa Ltda.",
          slug: "grupo-alfa",
          baseCurrencyCode: "BRL",
          defaultTimezone: "America/Sao_Paulo",
          committedHorizonMode: "END_OF_MONTH",
          status: "ACTIVE",
          role,
        },
      ],
    });
  }

  if (url.includes("/auth/me")) {
    const perms = customPermissions ?? {
      [CTX_BIZ_ID]: defaultPermsByRole[role],
      [CTX_USD_ID]: defaultPermsByRole[role],
    };
    return ok({
      user: {
        id: USER_ID,
        fullName: "Ana Beatriz",
        email: "ana@empresa.com",
      },
      activeOrganization: {
        id: ORG_ID,
        name: "Grupo Alfa Ltda.",
        slug: "grupo-alfa",
        baseCurrencyCode: "BRL",
        defaultTimezone: "America/Sao_Paulo",
        committedHorizonMode: "END_OF_MONTH",
        status: "ACTIVE",
        role,
      },
      organizations: [
        {
          id: ORG_ID,
          name: "Grupo Alfa Ltda.",
          slug: "grupo-alfa",
          baseCurrencyCode: "BRL",
          defaultTimezone: "America/Sao_Paulo",
          committedHorizonMode: "END_OF_MONTH",
          status: "ACTIVE",
          role,
        },
      ],
      contextPermissions: perms,
    });
  }

  if (url.includes("/contexts?includeArchived=false")) {
    return ok([
      {
        id: CTX_BIZ_ID,
        organizationId: ORG_ID,
        name: "Empresa Brasil",
        contextType: "BUSINESS",
        description: null,
        defaultCurrencyCode: "BRL",
        timezone: "America/Sao_Paulo",
        status: "ACTIVE",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
      {
        id: CTX_USD_ID,
        organizationId: ORG_ID,
        name: "Consultoria Global",
        contextType: "BUSINESS",
        description: null,
        defaultCurrencyCode: "USD",
        timezone: "America/Sao_Paulo",
        status: "ACTIVE",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
  }

  if (url.includes("/accounts")) {
    return ok([
      {
        id: ACC_BRL_ID,
        organizationId: ORG_ID,
        contextId: CTX_BIZ_ID,
        name: "Conta Corrente Empresa",
        institution: "Itaú",
        accountType: "CHECKING",
        currencyCode: "BRL",
        initialBalanceMinor: 1000000,
        initialBalanceDate: "2026-01-01",
        derivedCurrentBalanceMinor: 1000000,
        isLiquid: true,
        status: "ACTIVE",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
  }

  if (url.includes("/categories") && !url.includes("/categories/")) {
    return ok([
      {
        id: CAT_MKT_ID,
        organizationId: ORG_ID,
        contextId: CTX_BIZ_ID,
        parentId: null,
        name: "Marketing e Tráfego",
        nature: "EXPENSE",
        dreClassification: "OPERATIONAL_VARIABLE",
        systemCode: null,
        isActive: true,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
  }

  if (url.endsWith("/currencies")) {
    return ok([
      { code: "BRL", name: "Real Brasileiro", symbol: "R$", minorUnits: 2, isActive: true },
      { code: "USD", name: "Dólar Americano", symbol: "$", minorUnits: 2, isActive: true },
    ]);
  }

  return null;
}

function renderWithProviders(ui: React.ReactNode) {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <RouterProvider>
          <AuthProvider>
            <FinanceWorkspaceProvider>{ui}</FinanceWorkspaceProvider>
          </AuthProvider>
        </RouterProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}

describe("Etapa 6 UI — Inteligência Financeira, DRE, Fluxo Projetado, YoY, Consolidador & Exportações", () => {
  it("AppShell desbloqueia Relatórios e Inteligência (report:read) e Centros de Custo, respeitando ausência de permissão", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const base = mockBaseWorkspace(String(input), "VIEWER");
        if (base) return base;
        return ok([]);
      }),
    );

    const { unmount } = renderWithProviders(
      <AppShell>
        <div>Conteúdo</div>
      </AppShell>,
    );

    expect(
      await screen.findByText("Relatórios e Inteligência"),
    ).toBeInTheDocument();
    expect(screen.getByText("Relatórios & Resultado (DRE)")).toBeInTheDocument();
    expect(screen.getByText("Centros de Custo")).toBeInTheDocument();
    unmount();

    // Usuário CUSTOM sem report:read não visualiza o grupo de relatórios
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const base = mockBaseWorkspace(String(input), "CUSTOM", {
          [CTX_BIZ_ID]: ["entry:create"],
        });
        if (base) return base;
        return ok([]);
      }),
    );

    renderWithProviders(
      <AppShell>
        <div>Conteúdo restrito</div>
      </AppShell>,
    );

    await screen.findByText(/Personalizado/i);
    expect(screen.queryByText("Relatórios & DRE")).not.toBeInTheDocument();
  });

  it("ExecutiveDashboardPage exibe KPIs, gráficos SVG, 'Sem centro de custo' e alertas 85%/100% não-bloqueantes", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockBaseWorkspace(url, "OWNER");
        if (base) return base;
        if (url.includes("/cost-centers")) return ok(SAMPLE_COST_CENTERS);
        if (url.includes("/reporting/dashboard")) return ok(SAMPLE_DASHBOARD);
        return ok([]);
      }),
    );

    renderWithProviders(<ExecutiveDashboardPage />);

    expect(await screen.findByText("R$ 48.500,00")).toBeInTheDocument();
    expect(screen.getAllByText("R$ 31.200,00").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("+R$ 17.300,00")).toBeInTheDocument();
    expect(screen.getByText("R$ 26.400,00")).toBeInTheDocument();
    expect(screen.getByText("Sem centro de custo")).toBeInTheDocument();
    expect(screen.getByText("Estouro 100%+")).toBeInTheDocument();
    expect(screen.getByText("Atenção 85%+")).toBeInTheDocument();

    // Alterna o gráfico SVG temporal para leitura tabular acessível
    fireEvent.click(screen.getAllByRole("button", { name: /Ver tabela/i })[0]);
    expect(screen.getByText("Out/26")).toBeInTheDocument();
  });

  it("CostCenterBarChart escala o teto em períodos multi-mês e evita percentual bruto entre moedas distintas (MÉDIO-01)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockBaseWorkspace(url, "OWNER");
        if (base) return base;
        if (url.includes("/cost-centers")) return ok(SAMPLE_COST_CENTERS);
        if (url.includes("/reporting/dashboard")) {
          if (url.includes("from=2026-09-01") || url.includes("from=2026-10-01")) {
            return ok({
              ...SAMPLE_DASHBOARD,
              from: "2026-09-01",
              to: "2026-11-30",
            });
          }
          return ok(SAMPLE_DASHBOARD);
        }
        return ok([]);
      }),
    );

    const { unmount } = renderWithProviders(<ExecutiveDashboardPage />);

    expect(await screen.findByText(/Teto \(mês\): R\$\s?1\.000,00/i)).toBeInTheDocument();
    expect(screen.getByText("180% utilizado")).toBeInTheDocument();

    // Troca para período de 3 meses: R$ 1.800,00 contra R$ 3.000,00 = 60% utilizado
    fireEvent.click(screen.getByRole("button", { name: "3 meses" }));
    expect(
      await screen.findByText(/Teto \(3 meses\): R\$\s?3\.000,00/i),
    ).toBeInTheDocument();
    expect(screen.getByText("60% utilizado")).toBeInTheDocument();
    expect(screen.queryByText("180% utilizado")).not.toBeInTheDocument();
    unmount();

    // Moeda do centro de custo diferente da moeda exibida no dashboard
    render(
      <CostCenterBarChart
        slices={[
          {
            id: CC_ADM_ID,
            name: "Administrativo USD",
            amountMinor: 180000,
            percentageBps: 10000,
          },
        ]}
        currencyCode="BRL"
        monthsCount={3}
        costCenters={[
          {
            ...SAMPLE_COST_CENTERS[0],
            currencyCode: "USD",
          },
        ]}
      />,
    );

    expect(
      screen.getByText(/Teto \(3 meses\):.*3\.000,00/i),
    ).toBeInTheDocument();
    expect(screen.getByText("Moeda original (USD)")).toBeInTheDocument();
    expect(screen.queryByText(/% utilizado/i)).not.toBeInTheDocument();
  });

  it("DreReportPage alterna Competência Efetiva vs Somente Liquidado e abre Drill-Down auditável", async () => {
    const dreUrls: string[] = [];
    const drillUrls: string[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockBaseWorkspace(url, "OWNER");
        if (base) return base;
        if (url.includes("/cost-centers")) return ok(SAMPLE_COST_CENTERS);
        if (url.includes("/reporting/dre/drill-down")) {
          drillUrls.push(url);
          return ok(SAMPLE_DRILLDOWN);
        }
        if (url.includes("/reporting/dre")) {
          dreUrls.push(url);
          return ok(SAMPLE_DRE);
        }
        return ok([]);
      }),
    );

    renderWithProviders(<DreReportPage />);

    expect(
      await screen.findByText("(=) Resultado Operacional Líquido"),
    ).toBeInTheDocument();
    expect(screen.getByText("Marketing e Tráfego")).toBeInTheDocument();

    // Alterna para Somente pago / recebido
    const settledRadio = screen.getByRole("radio", {
      name: /Somente pago \/ recebido/i,
    });
    fireEvent.click(settledRadio);

    await waitFor(() => {
      expect(dreUrls.some((u) => u.includes("mode=SETTLED_ONLY"))).toBe(true);
    });

    // Clica no valor de Marketing e Tráfego para abrir Drill-Down auditável
    const mktRow = screen.getByText("Marketing e Tráfego").closest("tr");
    expect(mktRow).not.toBeNull();
    const mktButton = within(mktRow!).getByRole("button", {
      name: /-R\$\s?22\.500,00/,
    });
    fireEvent.click(mktButton);

    expect(
      await screen.findByText("Campanha Google Ads Novembro"),
    ).toBeInTheDocument();
    expect(drillUrls.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Sem centro de custo/i)).toBeInTheDocument();
  });

  it("CashFlowPage projeta 30–365 dias com Dia 0 atrasado, Saldo Livre tracejado e modo Realizado", async () => {
    const cfUrls: string[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockBaseWorkspace(url, "OWNER");
        if (base) return base;
        if (url.includes("/reporting/cash-flow/projected")) {
          cfUrls.push(url);
          return ok(SAMPLE_PROJECTED_CF);
        }
        if (url.includes("/reporting/cash-flow/realized")) {
          cfUrls.push(url);
          return ok(SAMPLE_REALIZED_CF);
        }
        return ok([]);
      }),
    );

    renderWithProviders(<CashFlowPage />);

    expect(
      await screen.findByText(/Atenção: projeção aponta saldo bancário negativo/i),
    ).toBeInTheDocument();
    expect(screen.getByText("Aluguel atrasado")).toBeInTheDocument();
    expect(screen.getByText("Inclui atrasados")).toBeInTheDocument();
    expect(
      screen.getByText(/Saldo Livre Projetado \(pós-reservas\)/i),
    ).toBeInTheDocument();

    // Expande dia com fatura de cartão no vencimento
    fireEvent.click(screen.getByRole("button", { name: /05\/12\/2026/i }));
    expect(
      await screen.findByText(/Fatura Cartão Corporativo/i),
    ).toBeInTheDocument();

    // Troca horizonte para 180 dias e desmarca atrasados no Dia 0
    fireEvent.click(screen.getByRole("button", { name: "180d" }));
    fireEvent.click(
      screen.getByLabelText(/Descontar contas atrasadas já no saldo de hoje/i),
    );
    await waitFor(() => {
      expect(
        cfUrls.some(
          (u) =>
            u.includes("horizonDays=180") &&
            u.includes("includeOverdueOnDayZero=false"),
        ),
      ).toBe(true);
    });

    // Alterna para visão Realizado
    fireEvent.click(screen.getByRole("tab", { name: "Realizado" }));
    expect(await screen.findByText("Novembro/2026")).toBeInTheDocument();
    expect(screen.getByText(/Transferências entre contas\/perfis/i)).toBeInTheDocument();
  });

  it("AnnualComparisonPage exibe comparativo YoY mês a mês e variação de margem em p.p.", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockBaseWorkspace(url, "OWNER");
        if (base) return base;
        if (url.includes("/cost-centers")) return ok(SAMPLE_COST_CENTERS);
        if (url.includes("/reporting/yoy")) return ok(SAMPLE_YOY);
        return ok([]);
      }),
    );

    renderWithProviders(<AnnualComparisonPage />);

    expect(await screen.findByText("+5,00 p.p.")).toBeInTheDocument();
    expect(screen.getByText("Janeiro")).toBeInTheDocument();
    expect(screen.getByText("Prestação de Serviços")).toBeInTheDocument();
  });

  it("ConsolidatedAnalyticsPage restringe contextos autorizados, destaca transferências eliminadas e mostra cotações", async () => {
    const consolidatedUrls: string[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockBaseWorkspace(url, "CUSTOM", {
          [CTX_BIZ_ID]: ["report:read", "report:export"],
          [CTX_USD_ID]: ["report:read", "report:export"],
          [CTX_HIDDEN_ID]: [],
        });
        if (base) return base;
        if (url.includes("/reporting/consolidated")) {
          consolidatedUrls.push(url);
          return ok(SAMPLE_CONSOLIDATED);
        }
        return ok([]);
      }),
    );

    renderWithProviders(<ConsolidatedAnalyticsPage />);

    expect(
      await screen.findByText(/Transferências internas eliminadas:/i),
    ).toBeInTheDocument();
    expect(screen.getAllByText("R$ 4.000,00").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Empresa Brasil").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Consultoria Global").length).toBeGreaterThanOrEqual(1);

    // Abre popover de cotações aplicadas
    fireEvent.click(
      screen.getByRole("button", { name: /Cotações aplicadas \(1\)/i }),
    );
    expect(await screen.findByText(/1 USD = 5,0000 BRL/i)).toBeInTheDocument();

    // Alterna para câmbio constante
    fireEvent.click(screen.getByRole("button", { name: /Constante em/i }));
    await waitFor(() => {
      expect(
        consolidatedUrls.some((u) => u.includes("fxMode=CONSTANT_AS_OF")),
      ).toBe(true);
    });
  });

  it("CostCentersPage cadastra centro de custo opcional com teto e barra de consumo", async () => {
    let createdPayload: Record<string, unknown> | null = null;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const base = mockBaseWorkspace(url, "OWNER");
        if (base) return base;
        if (url.includes("/cost-centers") && init?.method === "POST") {
          createdPayload = JSON.parse(String(init.body));
          return ok({
            ...SAMPLE_COST_CENTERS[0],
            id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee9",
            name: String(createdPayload?.name),
          }, 201);
        }
        if (url.includes("/cost-centers")) return ok(SAMPLE_COST_CENTERS);
        if (url.includes("/reporting/dashboard")) return ok(SAMPLE_DASHBOARD);
        return ok([]);
      }),
    );

    renderWithProviders(<CostCentersPage />);

    expect(await screen.findByText("Administrativo")).toBeInTheDocument();
    expect(screen.getByText("180% consumido")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /Novo centro de custo/i }),
    );
    fireEvent.change(screen.getByLabelText(/^Nome/i), {
      target: { value: "Projeto Expansão" },
    });
    fireEvent.change(screen.getByLabelText(/Código curto/i), {
      target: { value: "EXP-26" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Criar centro de custo/i }),
    );

    await waitFor(() => {
      expect(createdPayload).toMatchObject({
        name: "Projeto Expansão",
        code: "EXP-26",
      });
    });
  });

  it("QuickEntryDrawer mantém Centro de custo discreto dentro de Mais opções e envia costCenterId", async () => {
    let entryPayload: Record<string, unknown> | null = null;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const base = mockBaseWorkspace(url, "OWNER");
        if (base) return base;
        if (url.includes("/cost-centers")) return ok(SAMPLE_COST_CENTERS);
        if (url.includes("/annual-cycles")) return ok([]);
        if (url.includes("/entries") && init?.method === "POST") {
          entryPayload = JSON.parse(String(init.body));
          return ok({
            id: "12121212-1212-4121-8121-121212121212",
            description: "Compra rápida",
          }, 201);
        }
        return ok([]);
      }),
    );

    renderWithProviders(
      <AppShell>
        <div>Workspace</div>
      </AppShell>,
    );

    await screen.findByText(/Proprietário · BRL/i);
    await waitFor(() => {
      fireEvent.keyDown(window, { key: "n" });
      expect(
        screen.getByRole("heading", { name: /Novo Lançamento/i }),
      ).toBeInTheDocument();
    });

    // Por padrão, Centro de custo não aparece até abrir Mais opções
    expect(
      screen.queryByLabelText(/Centro de custo \(opcional\)/i),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Mais opções/i }));
    const ccSelect = await screen.findByLabelText(/Centro de custo \(opcional\)/i);
    await waitFor(() => {
      expect(within(ccSelect).getByText(/Administrativo/)).toBeInTheDocument();
    });
    fireEvent.change(ccSelect, { target: { value: CC_ADM_ID } });

    const amountInput = screen.getAllByLabelText(/^Valor/i)[0];
    fireEvent.change(amountInput, { target: { value: "250,00" } });
    fireEvent.change(screen.getByLabelText(/^Observações/i), {
      target: { value: "Material de escritório" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Salvar/i }));

    await waitFor(() => {
      expect(entryPayload?.costCenterId).toBe(CC_ADM_ID);
    });
  });

  it("CategoriesPage permite selecionar Classificação DRE ao criar e atualizar categorias", async () => {
    let createdCatPayload: Record<string, unknown> | null = null;
    let updatedCatPayload: Record<string, unknown> | null = null;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/categories") && init?.method === "POST") {
          createdCatPayload = JSON.parse(String(init.body));
          return ok({
            id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc7",
            organizationId: ORG_ID,
            contextId: CTX_BIZ_ID,
            parentId: null,
            name: String(createdCatPayload?.name),
            nature: "EXPENSE",
            dreClassification: createdCatPayload?.dreClassification,
            systemCode: null,
            isActive: true,
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          }, 201);
        }
        if (url.includes("/categories/") && init?.method === "PATCH") {
          updatedCatPayload = JSON.parse(String(init.body));
          return ok({
            id: CAT_MKT_ID,
            organizationId: ORG_ID,
            contextId: CTX_BIZ_ID,
            parentId: null,
            name: "Marketing e Tráfego",
            nature: "EXPENSE",
            dreClassification: updatedCatPayload?.dreClassification,
            systemCode: null,
            isActive: true,
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          });
        }
        const base = mockBaseWorkspace(url, "OWNER");
        if (base) return base;
        return ok([]);
      }),
    );

    renderWithProviders(<CategoriesPage />);

    const editBtn = await screen.findByRole("button", {
      name: /Editar Marketing e Tráfego/i,
    });
    fireEvent.click(editBtn);

    fireEvent.change(
      await screen.findByLabelText(/Classificação no DRE/i),
      { target: { value: "OPERATIONAL_FIXED" } },
    );
    fireEvent.click(screen.getByRole("button", { name: /Salvar alterações/i }));
    await waitFor(() => {
      expect(updatedCatPayload).toMatchObject({
        dreClassification: "OPERATIONAL_FIXED",
      });
    });

    fireEvent.click(screen.getByRole("button", { name: /Nova categoria/i }));
    fireEvent.change(await screen.findByLabelText(/^Nome/i), {
      target: { value: "ISS s/ Serviços" },
    });
    fireEvent.change(screen.getByLabelText(/Classificação no DRE/i), {
      target: { value: "REVENUE_DEDUCTION" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Criar$/i }));

    await waitFor(() => {
      expect(createdCatPayload).toMatchObject({
        name: "ISS s/ Serviços",
        dreClassification: "REVENUE_DEDUCTION",
      });
    });
  });

  it("Exportações CSV brasileiro e PDF Executivo limpo respeitam report:export (VIEWER sim, OPERATOR oculto)", async () => {
    const createObjectURLMock = vi.fn(() => "blob:mock-csv");
    const revokeObjectURLMock = vi.fn();
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: createObjectURLMock,
      revokeObjectURL: revokeObjectURLMock,
    });
    vi.spyOn(window, "print").mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    const snapshotPayload: PrintReportSnapshotDto = {
      reportType: "DRE",
      title: "DRE Gerencial Operacional",
      organizationName: "Grupo Alfa Ltda.",
      contextNames: ["Empresa Brasil"],
      currencyCode: "BRL",
      periodLabel: "Novembro/2026",
      generatedAt: "2026-11-30T14:22:00.000Z",
      generatedByName: "Ana Beatriz",
      payload: SAMPLE_DRE,
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockBaseWorkspace(url, "VIEWER");
        if (base) return base;
        if (url.includes("/reporting/dre")) return ok(SAMPLE_DRE);
        if (url.includes("/reporting/export/csv")) {
          return new Response(
            "\uFEFFLinha;Total\nResultado;R$ 1.234,56\n",
            {
              status: 200,
              headers: {
                "Content-Type": "text/csv; charset=utf-8",
                "Content-Disposition": 'attachment; filename="dre-nov-2026.csv"',
              },
            },
          );
        }
        if (url.includes("/reporting/export/pdf-snapshot")) {
          return ok(snapshotPayload);
        }
        return ok([]);
      }),
    );

    const { unmount } = renderWithProviders(<DreReportPage />);

    const exportCsvBtn = await screen.findByRole("button", {
      name: /Exportar CSV/i,
    });
    fireEvent.click(exportCsvBtn);

    await waitFor(() => {
      expect(createObjectURLMock).toHaveBeenCalledTimes(1);
    });

    const exportPdfBtn = screen.getByRole("button", {
      name: /Imprimir \/ PDF/i,
    });
    fireEvent.click(exportPdfBtn);

    const dialog = await screen.findByRole("dialog", {
      name: /Versão executiva para impressão/i,
    });
    expect(within(dialog).getByText("Grupo Alfa Ltda.")).toBeInTheDocument();
    expect(within(dialog).getByText(/Empresa Brasil/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Ana Beatriz/)).toBeInTheDocument();
    unmount();

    // OPERATOR sem report:export não vê botões de exportação
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockBaseWorkspace(url, "OPERATOR");
        if (base) return base;
        if (url.includes("/reporting/dre")) return ok(SAMPLE_DRE);
        return ok([]);
      }),
    );

    renderWithProviders(<DreReportPage />);
    await screen.findByText("(=) Resultado Operacional Líquido");
    expect(
      screen.queryByRole("button", { name: /Exportar CSV/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Imprimir \/ PDF/i }),
    ).not.toBeInTheDocument();
  });

  it("Linguagem 100% humana e AuditLogPage traduzem ações e entidades da Etapa 6 sem vazar enums crus", async () => {
    expect(humanizeAuditAction("REPORT_EXPORTED")).toBe(
      "Exportação de relatório executivo",
    );
    expect(humanizeAuditAction("COST_CENTER_CREATED")).toBe(
      "Centro de custo cadastrado",
    );
    expect(humanizeAuditAction("COST_CENTER_UPDATED")).toBe(
      "Centro de custo atualizado",
    );
    expect(humanizeAuditEntity("financial_report")).toBe("Relatório Financeiro");
    expect(humanizeAuditEntity("cost_center")).toBe("Centro de Custo");

    const sanitized = sanitizeUserMessage(
      "Erro GROSS_REVENUE em EFFECTIVE_COMPETENCE",
      "Fallback humano",
    );
    expect(sanitized).toBe("Fallback humano");

    const err = humanizeApiError({
      error: {
        code: "FORBIDDEN",
        message: "BUDGET_EXCEEDED_100 raw 403",
        status: 403,
        requestId: "req_1",
      },
    });
    expect(err.message).not.toMatch(TECHNICAL_LEAK_REGEX);

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockBaseWorkspace(url, "OWNER");
        if (base) return base;
        if (url.includes("/audit-logs")) {
          return paginatedOk([
            {
              id: "90909090-9090-4090-8090-909090909001",
              organizationId: ORG_ID,
              contextId: CTX_BIZ_ID,
              actorUserId: USER_ID,
              action: "REPORT_EXPORTED",
              entityType: "financial_report",
              entityId: null,
              beforeState: null,
              afterState: {
                reportType: "DRE",
                format: "CSV",
                targetCurrencyCode: "BRL",
                filtersSummary: "Novembro/2026",
              },
              metadata: {},
              occurredAt: "2026-11-30T14:22:00.000Z",
            },
          ]);
        }
        return ok([]);
      }),
    );

    renderWithProviders(<AuditLogPage />);

    expect(
      await screen.findByText("Exportação de relatório executivo"),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Relatório Financeiro").length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByRole("button", { name: /Comparar/i }));
    expect(
      await screen.findByText("Resultado do Período (DRE)"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Planilha CSV (Padrão Brasileiro)"),
    ).toBeInTheDocument();
    expect(document.body.textContent ?? "").not.toMatch(TECHNICAL_LEAK_REGEX);
  });
});

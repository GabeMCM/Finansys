import type {
  AppliedExchangeRateDto,
  DreClassification,
  DreReportDto,
  FxConsolidationMode,
  YearOverYearComparisonDto,
  YoyAnnualMetricsDto,
  YoyCategoryDeltaDto,
  YoyMonthRowDto,
} from "@finance/contracts";
import { divideBigIntRoundHalfUp } from "@finance/money";
import { computeNetMarginBps } from "./dre-engine.ts";

const MONTH_LABELS_PT = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

export function computePercentDeltaBps(
  currentMinor: bigint,
  baseMinor: bigint,
): number | null {
  if (baseMinor === 0n) return null;
  const absBase = baseMinor < 0n ? -baseMinor : baseMinor;
  return Number(
    divideBigIntRoundHalfUp((currentMinor - baseMinor) * 10_000n, absBase),
  );
}

function extractAnnualMetricsFromDre(
  year: number,
  dre: DreReportDto,
  ym?: string,
): YoyAnnualMetricsDto {
  const readVal = (key: string): bigint => {
    const line = dre.lines.find((l) => l.key === key);
    if (!line) return 0n;
    return BigInt(
      ym ? (line.monthlyAmountsMinor[ym] ?? 0) : line.totalMinor,
    );
  };

  const netRev = readVal("NET_REVENUE");
  const opExp = readVal("OPERATIONAL_EXPENSES");
  const finExp = readVal("FINANCIAL_EXPENSE");
  const finInc = readVal("FINANCIAL_INCOME");
  const netRes = readVal("NET_OPERATIONAL_RESULT");

  // Total expenses = operational expenses + financial expenses - financial income?
  // Note: RF-053/063 defines total expenses as Operational Expenses + Financial Expenses
  const totalExpenses = opExp + finExp;
  // Keep netResult exact from DRE (NET_REVENUE - opExp + finInc - finExp)
  void finInc;

  return {
    year,
    netRevenueMinor: Number(netRev),
    totalExpensesMinor: Number(totalExpenses),
    netResultMinor: Number(netRes),
    netMarginBps: computeNetMarginBps(netRes, netRev),
  };
}

/**
 * Pure BigInt Year-over-Year (YoY) Comparison Engine (RF-063).
 */
export function buildYoyComparison(params: {
  organizationId: string;
  contextIds: readonly string[];
  currencyCode: string;
  fxMode: FxConsolidationMode;
  years: readonly number[];
  dreByYear: ReadonlyMap<number, DreReportDto>;
  appliedRates: readonly AppliedExchangeRateDto[];
}): YearOverYearComparisonDto {
  const sortedYears = [...params.years].sort((a, b) => a - b);

  const annualTotals: YoyAnnualMetricsDto[] = sortedYears.map((yr) =>
    extractAnnualMetricsFromDre(yr, params.dreByYear.get(yr)!)
  );

  let primaryComparison: YearOverYearComparisonDto["primaryComparison"] = null;
  if (sortedYears.length >= 2) {
    const baseMetrics = annualTotals[0];
    const compMetrics = annualTotals[annualTotals.length - 1];
    const baseRev = BigInt(baseMetrics.netRevenueMinor);
    const compRev = BigInt(compMetrics.netRevenueMinor);
    const baseExp = BigInt(baseMetrics.totalExpensesMinor);
    const compExp = BigInt(compMetrics.totalExpensesMinor);
    const baseRes = BigInt(baseMetrics.netResultMinor);
    const compRes = BigInt(compMetrics.netResultMinor);

    primaryComparison = {
      baseYear: baseMetrics.year,
      compareYear: compMetrics.year,
      revenueDeltaMinor: Number(compRev - baseRev),
      revenueDeltaPercentBps: computePercentDeltaBps(compRev, baseRev),
      expenseDeltaMinor: Number(compExp - baseExp),
      expenseDeltaPercentBps: computePercentDeltaBps(compExp, baseExp),
      resultDeltaMinor: Number(compRes - baseRes),
      resultDeltaPercentBps: computePercentDeltaBps(compRes, baseRes),
      marginDeltaBps: compMetrics.netMarginBps !== null &&
          baseMetrics.netMarginBps !== null
        ? compMetrics.netMarginBps - baseMetrics.netMarginBps
        : null,
    };
  }

  const months: YoyMonthRowDto[] = Array.from({ length: 12 }, (_, idx) => {
    const mNum = idx + 1;
    const mm = String(mNum).padStart(2, "0");
    const byYear: Record<string, YoyAnnualMetricsDto> = {};

    for (const yr of sortedYears) {
      const ym = `${String(yr).padStart(4, "0")}-${mm}`;
      byYear[String(yr)] = extractAnnualMetricsFromDre(
        yr,
        params.dreByYear.get(yr)!,
        ym,
      );
    }

    let primaryDeltaRevenueMinor: number | null = null;
    let primaryDeltaRevenuePercentBps: number | null = null;
    let primaryDeltaExpenseMinor: number | null = null;
    let primaryDeltaExpensePercentBps: number | null = null;
    let primaryDeltaResultMinor: number | null = null;
    let primaryDeltaMarginBps: number | null = null;

    if (sortedYears.length >= 2) {
      const b = byYear[String(sortedYears[0])];
      const c = byYear[String(sortedYears[sortedYears.length - 1])];
      const bRev = BigInt(b.netRevenueMinor);
      const cRev = BigInt(c.netRevenueMinor);
      const bExp = BigInt(b.totalExpensesMinor);
      const cExp = BigInt(c.totalExpensesMinor);
      const bRes = BigInt(b.netResultMinor);
      const cRes = BigInt(c.netResultMinor);

      primaryDeltaRevenueMinor = Number(cRev - bRev);
      primaryDeltaRevenuePercentBps = computePercentDeltaBps(cRev, bRev);
      primaryDeltaExpenseMinor = Number(cExp - bExp);
      primaryDeltaExpensePercentBps = computePercentDeltaBps(cExp, bExp);
      primaryDeltaResultMinor = Number(cRes - bRes);
      primaryDeltaMarginBps = c.netMarginBps !== null && b.netMarginBps !== null
        ? c.netMarginBps - b.netMarginBps
        : null;
    }

    return {
      monthNumber: mNum,
      monthLabel: MONTH_LABELS_PT[idx],
      byYear,
      primaryDeltaRevenueMinor,
      primaryDeltaRevenuePercentBps,
      primaryDeltaExpenseMinor,
      primaryDeltaExpensePercentBps,
      primaryDeltaResultMinor,
      primaryDeltaMarginBps,
    };
  });

  // Category deltas across years
  interface CatAcc {
    categoryId: string | null;
    categoryName: string;
    nature: "INCOME" | "EXPENSE";
    dreClassification: DreClassification;
    totalsByYear: Record<string, bigint>;
  }
  const catMap = new Map<string, CatAcc>();
  for (const yr of sortedYears) {
    const dre = params.dreByYear.get(yr)!;
    for (const line of dre.lines) {
      for (const cat of line.categories) {
        const nature: "INCOME" | "EXPENSE" =
          cat.dreClassification === "GROSS_REVENUE" ||
            cat.dreClassification === "FINANCIAL_INCOME"
            ? "INCOME"
            : "EXPENSE";
        const catKey = cat.categoryId ??
          `uncategorized:${cat.dreClassification}`;
        let acc = catMap.get(catKey);
        if (!acc) {
          acc = {
            categoryId: cat.categoryId,
            categoryName: cat.categoryName,
            nature,
            dreClassification: cat.dreClassification,
            totalsByYear: {},
          };
          for (const y of sortedYears) acc.totalsByYear[String(y)] = 0n;
          catMap.set(catKey, acc);
        }
        acc.totalsByYear[String(yr)] += BigInt(cat.totalMinor);
      }
    }
  }

  const baseYrKey = String(sortedYears[0]);
  const compYrKey = String(sortedYears[sortedYears.length - 1]);

  const categories: YoyCategoryDeltaDto[] = Array.from(catMap.values())
    .map((c) => {
      const baseAmt = c.totalsByYear[baseYrKey] ?? 0n;
      const compAmt = c.totalsByYear[compYrKey] ?? 0n;
      const delta = sortedYears.length >= 2 ? compAmt - baseAmt : 0n;
      const totalsByYearMinor: Record<string, number> = {};
      for (const [k, v] of Object.entries(c.totalsByYear)) {
        totalsByYearMinor[k] = Number(v);
      }
      return {
        categoryId: c.categoryId,
        categoryName: c.categoryName,
        nature: c.nature,
        dreClassification: c.dreClassification,
        totalsByYearMinor,
        deltaMinor: Number(delta),
        deltaPercentBps: sortedYears.length >= 2
          ? computePercentDeltaBps(compAmt, baseAmt)
          : null,
      };
    })
    .sort((a, b) => Math.abs(b.deltaMinor) - Math.abs(a.deltaMinor));

  return {
    organizationId: params.organizationId,
    contextIds: [...params.contextIds],
    currencyCode: params.currencyCode,
    fxMode: params.fxMode,
    years: sortedYears,
    annualTotals,
    primaryComparison,
    months,
    categories,
    appliedRates: [...params.appliedRates],
    missingExchangeRates: [],
    warnings: [],
  };
}

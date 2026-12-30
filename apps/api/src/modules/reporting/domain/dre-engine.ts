import type {
  AppliedExchangeRateDto,
  DistributionSliceDto,
  DreCategoryBreakdownDto,
  DreClassification,
  DreDrillDownDto,
  DreDrillDownItemDto,
  DreGranularity,
  DreLineDto,
  DreLineKey,
  DreMode,
  DreReportDto,
  FxConsolidationMode,
} from "@finance/contracts";
import { divideBigIntRoundHalfUp } from "@finance/money";

export interface DreEntryRecord {
  readonly id: string;
  readonly contextId: string;
  readonly contextName: string;
  readonly entryKind: "INCOME" | "EXPENSE";
  readonly status: string;
  readonly description: string;
  readonly competenceDate: string; // YYYY-MM-DD
  readonly plannedAmountMinor: bigint;
  readonly settledAmountMinor: bigint;
  readonly originalCurrencyCode: string;
  readonly convertedPlannedAmountMinor: bigint;
  readonly convertedSettledAmountMinor: bigint;
  readonly dreEligible: boolean;
  readonly categoryId: string;
  readonly categoryName: string;
  readonly subcategoryId: string | null;
  readonly subcategoryName: string | null;
  readonly costCenterId: string | null;
  readonly costCenterName: string | null;
  readonly dreClassification: DreClassification;
}

export interface DreCardItemRecord {
  readonly id: string;
  readonly contextId: string;
  readonly contextName: string;
  readonly invoiceDueDate: string; // YYYY-MM-DD
  readonly invoiceStatus: string;
  readonly description: string;
  readonly originalAmountMinor: bigint;
  readonly originalCurrencyCode: string;
  readonly convertedAmountMinor: bigint;
  readonly dreEligible: boolean;
  readonly itemStatus: string;
  readonly categoryId: string | null;
  readonly categoryName: string;
  readonly subcategoryId: string | null;
  readonly subcategoryName: string | null;
  readonly costCenterId: string | null;
  readonly costCenterName: string | null;
  readonly dreClassification: DreClassification;
}

export interface DreBudgetRecord {
  readonly yearMonth: string; // YYYY-MM
  readonly categoryId: string;
  readonly categoryName: string;
  readonly dreClassification: DreClassification;
  readonly convertedBudgetMinor: bigint;
}

export function computeEffectiveEntryDreAmount(
  entry: Pick<
    DreEntryRecord,
    | "status"
    | "dreEligible"
    | "plannedAmountMinor"
    | "settledAmountMinor"
    | "convertedPlannedAmountMinor"
    | "convertedSettledAmountMinor"
  >,
  mode: DreMode,
): { originalMinor: bigint; convertedMinor: bigint } | null {
  if (
    !entry.dreEligible ||
    entry.status === "CANCELLED" ||
    entry.status === "IGNORED"
  ) {
    return null;
  }

  if (mode === "SETTLED_ONLY") {
    if (
      entry.convertedSettledAmountMinor <= 0n && entry.settledAmountMinor <= 0n
    ) {
      return null;
    }
    return {
      originalMinor: entry.settledAmountMinor,
      convertedMinor: entry.convertedSettledAmountMinor,
    };
  }

  // EFFECTIVE_COMPETENCE (PD-03 Option A): SETTLED, PARTIALLY_SETTLED, PENDING (excludes PLANNED)
  if (entry.status === "PLANNED") return null;
  if (entry.status === "SETTLED") {
    return {
      originalMinor: entry.settledAmountMinor,
      convertedMinor: entry.convertedSettledAmountMinor,
    };
  }
  if (entry.status === "PENDING") {
    return {
      originalMinor: entry.plannedAmountMinor,
      convertedMinor: entry.convertedPlannedAmountMinor,
    };
  }
  // PARTIALLY_SETTLED
  const orig = entry.settledAmountMinor > entry.plannedAmountMinor
    ? entry.settledAmountMinor
    : entry.plannedAmountMinor;
  const conv =
    entry.convertedSettledAmountMinor > entry.convertedPlannedAmountMinor
      ? entry.convertedSettledAmountMinor
      : entry.convertedPlannedAmountMinor;
  return { originalMinor: orig, convertedMinor: conv };
}

export function computeNetMarginBps(
  netResultMinor: bigint,
  netRevenueMinor: bigint,
): number | null {
  if (netRevenueMinor <= 0n) return null;
  return Number(
    divideBigIntRoundHalfUp(netResultMinor * 10_000n, netRevenueMinor),
  );
}

const LEAF_CLASSIFICATIONS: readonly DreClassification[] = [
  "GROSS_REVENUE",
  "REVENUE_DEDUCTION",
  "OPERATIONAL_FIXED",
  "OPERATIONAL_VARIABLE",
  "FINANCIAL_INCOME",
  "FINANCIAL_EXPENSE",
];

function entryStatusLabelPt(status: string): string {
  switch (status) {
    case "SETTLED":
      return "Realizado";
    case "PARTIALLY_SETTLED":
      return "Parcialmente liquidado";
    case "PENDING":
      return "Pendente confirmado";
    default:
      return status;
  }
}

function invoiceStatusLabelPt(status: string): string {
  switch (status) {
    case "PAID":
      return "Fatura paga";
    case "CLOSED":
      return "Fatura fechada";
    case "PARTIALLY_PAID":
      return "Fatura parcialmente paga";
    case "ROLLED_OVER":
      return "Fatura rolada";
    default:
      return "Fatura aberta";
  }
}

interface NormalizedDreItem {
  readonly sourceType: "FINANCIAL_ENTRY" | "CREDIT_CARD_ITEM";
  readonly sourceId: string;
  readonly contextId: string;
  readonly contextName: string;
  readonly competenceDate: string;
  readonly yearMonth: string;
  readonly description: string;
  readonly categoryId: string | null;
  readonly categoryName: string;
  readonly subcategoryId: string | null;
  readonly subcategoryName: string | null;
  readonly costCenterId: string | null;
  readonly costCenterName: string | null;
  readonly dreClassification: DreClassification;
  readonly originalAmountMinor: bigint;
  readonly originalCurrencyCode: string;
  readonly convertedAmountMinor: bigint;
  readonly statusLabel: string;
}

function normalizeDreItems(params: {
  monthsSet: ReadonlySet<string>;
  entries: readonly DreEntryRecord[];
  cardItems: readonly DreCardItemRecord[];
  mode: DreMode;
  categoryId?: string;
  costCenterId?: string;
}): NormalizedDreItem[] {
  const items: NormalizedDreItem[] = [];

  for (const e of params.entries) {
    if (params.categoryId && e.categoryId !== params.categoryId) continue;
    if (params.costCenterId && e.costCenterId !== params.costCenterId) continue;
    const ym = e.competenceDate.slice(0, 7);
    if (!params.monthsSet.has(ym)) continue;

    const amt = computeEffectiveEntryDreAmount(e, params.mode);
    if (!amt || amt.convertedMinor === 0n) continue;

    items.push({
      sourceType: "FINANCIAL_ENTRY",
      sourceId: e.id,
      contextId: e.contextId,
      contextName: e.contextName,
      competenceDate: e.competenceDate,
      yearMonth: ym,
      description: e.description,
      categoryId: e.categoryId,
      categoryName: e.categoryName,
      subcategoryId: e.subcategoryId,
      subcategoryName: e.subcategoryName,
      costCenterId: e.costCenterId,
      costCenterName: e.costCenterName,
      dreClassification: e.dreClassification,
      originalAmountMinor: amt.originalMinor,
      originalCurrencyCode: e.originalCurrencyCode,
      convertedAmountMinor: amt.convertedMinor,
      statusLabel: entryStatusLabelPt(e.status),
    });
  }

  for (const ci of params.cardItems) {
    if (!ci.dreEligible || ci.itemStatus !== "ACTIVE") continue;
    if (params.mode === "SETTLED_ONLY" && ci.invoiceStatus !== "PAID") continue;
    if (params.categoryId && ci.categoryId !== params.categoryId) continue;
    if (params.costCenterId && ci.costCenterId !== params.costCenterId) {
      continue;
    }

    const ym = ci.invoiceDueDate.slice(0, 7);
    if (!params.monthsSet.has(ym)) continue;
    if (ci.convertedAmountMinor === 0n) continue;

    items.push({
      sourceType: "CREDIT_CARD_ITEM",
      sourceId: ci.id,
      contextId: ci.contextId,
      contextName: ci.contextName,
      competenceDate: ci.invoiceDueDate,
      yearMonth: ym,
      description: ci.description,
      categoryId: ci.categoryId,
      categoryName: ci.categoryName,
      subcategoryId: ci.subcategoryId,
      subcategoryName: ci.subcategoryName,
      costCenterId: ci.costCenterId,
      costCenterName: ci.costCenterName,
      dreClassification: ci.dreClassification,
      originalAmountMinor: ci.originalAmountMinor,
      originalCurrencyCode: ci.originalCurrencyCode,
      convertedAmountMinor: ci.convertedAmountMinor,
      statusLabel: invoiceStatusLabelPt(ci.invoiceStatus),
    });
  }

  return items;
}

function emptyMonthlyMap(months: readonly string[]): Record<string, bigint> {
  const m: Record<string, bigint> = {};
  for (const ym of months) {
    m[ym] = 0n;
  }
  return m;
}

function toNumberMonthlyMap(
  months: readonly string[],
  map: Record<string, bigint>,
  granularity: DreGranularity,
): Record<string, number> {
  if (granularity === "TOTAL") return {};
  const out: Record<string, number> = {};
  for (const ym of months) {
    out[ym] = Number(map[ym] ?? 0n);
  }
  return out;
}

/**
 * Pure BigInt multi-level Operational DRE Engine (RF-057, RF-058, ADR-020, ADR-021).
 */
export function buildDreReport(params: {
  organizationId: string;
  contextIds: readonly string[];
  currencyCode: string;
  fromYearMonth: string;
  toYearMonth: string;
  months: readonly string[];
  granularity: DreGranularity;
  mode: DreMode;
  fxMode: FxConsolidationMode;
  entries: readonly DreEntryRecord[];
  cardItems: readonly DreCardItemRecord[];
  budgets: readonly DreBudgetRecord[];
  appliedRates: readonly AppliedExchangeRateDto[];
  categoryId?: string;
  costCenterId?: string;
}): DreReportDto {
  const monthsSet = new Set(params.months);
  const items = normalizeDreItems({
    monthsSet,
    entries: params.entries,
    cardItems: params.cardItems,
    mode: params.mode,
    categoryId: params.categoryId,
    costCenterId: params.costCenterId,
  });

  interface SubAcc {
    subcategoryId: string | null;
    subcategoryName: string;
    monthly: Record<string, bigint>;
    total: bigint;
  }
  interface CatAcc {
    categoryId: string | null;
    categoryName: string;
    dreClassification: DreClassification;
    monthly: Record<string, bigint>;
    total: bigint;
    budgetTotal: bigint;
    subs: Map<string, SubAcc>;
  }

  const byLeaf = new Map<DreClassification, Map<string, CatAcc>>();
  const leafMonthly = new Map<DreClassification, Record<string, bigint>>();
  const leafTotal = new Map<DreClassification, bigint>();
  const leafBudgetTotal = new Map<DreClassification, bigint>();

  for (const cls of LEAF_CLASSIFICATIONS) {
    byLeaf.set(cls, new Map());
    leafMonthly.set(cls, emptyMonthlyMap(params.months));
    leafTotal.set(cls, 0n);
    leafBudgetTotal.set(cls, 0n);
  }

  for (const it of items) {
    const catMap = byLeaf.get(it.dreClassification)!;
    const catKey = it.categoryId ?? `uncategorized:${it.dreClassification}`;
    let catAcc = catMap.get(catKey);
    if (!catAcc) {
      catAcc = {
        categoryId: it.categoryId,
        categoryName: it.categoryName,
        dreClassification: it.dreClassification,
        monthly: emptyMonthlyMap(params.months),
        total: 0n,
        budgetTotal: 0n,
        subs: new Map(),
      };
      catMap.set(catKey, catAcc);
    }

    catAcc.monthly[it.yearMonth] += it.convertedAmountMinor;
    catAcc.total += it.convertedAmountMinor;

    const subKey = it.subcategoryId ?? "__DIRECT__";
    let subAcc = catAcc.subs.get(subKey);
    if (!subAcc) {
      subAcc = {
        subcategoryId: it.subcategoryId,
        subcategoryName: it.subcategoryName ?? "Lançamentos diretos",
        monthly: emptyMonthlyMap(params.months),
        total: 0n,
      };
      catAcc.subs.set(subKey, subAcc);
    }
    subAcc.monthly[it.yearMonth] += it.convertedAmountMinor;
    subAcc.total += it.convertedAmountMinor;

    const lm = leafMonthly.get(it.dreClassification)!;
    lm[it.yearMonth] += it.convertedAmountMinor;
    leafTotal.set(
      it.dreClassification,
      leafTotal.get(it.dreClassification)! + it.convertedAmountMinor,
    );
  }

  // Incorporate annual budgets when no cost-center filter hides category budgets
  if (!params.costCenterId) {
    for (const b of params.budgets) {
      if (!monthsSet.has(b.yearMonth)) continue;
      if (params.categoryId && b.categoryId !== params.categoryId) continue;

      const catMap = byLeaf.get(b.dreClassification)!;
      let catAcc = catMap.get(b.categoryId);
      if (!catAcc && b.convertedBudgetMinor !== 0n) {
        catAcc = {
          categoryId: b.categoryId,
          categoryName: b.categoryName,
          dreClassification: b.dreClassification,
          monthly: emptyMonthlyMap(params.months),
          total: 0n,
          budgetTotal: 0n,
          subs: new Map(),
        };
        catMap.set(b.categoryId, catAcc);
      }
      if (catAcc) {
        catAcc.budgetTotal += b.convertedBudgetMinor;
        leafBudgetTotal.set(
          b.dreClassification,
          leafBudgetTotal.get(b.dreClassification)! + b.convertedBudgetMinor,
        );
      }
    }
  }

  const buildCategories = (cls: DreClassification): DreCategoryBreakdownDto[] =>
    Array.from(byLeaf.get(cls)!.values())
      .sort((a, b) =>
        b.total > a.total
          ? 1
          : b.total < a.total
          ? -1
          : a.categoryName.localeCompare(b.categoryName)
      )
      .map((c) => ({
        categoryId: c.categoryId,
        categoryName: c.categoryName,
        dreClassification: c.dreClassification,
        monthlyAmountsMinor: toNumberMonthlyMap(
          params.months,
          c.monthly,
          params.granularity,
        ),
        totalMinor: Number(c.total),
        budgetTotalMinor: Number(c.budgetTotal),
        varianceMinor: Number(c.total - c.budgetTotal),
        subcategories: Array.from(c.subs.values())
          .sort((a, b) => (b.total > a.total ? 1 : b.total < a.total ? -1 : 0))
          .map((s) => ({
            subcategoryId: s.subcategoryId,
            subcategoryName: s.subcategoryName,
            monthlyAmountsMinor: toNumberMonthlyMap(
              params.months,
              s.monthly,
              params.granularity,
            ),
            totalMinor: Number(s.total),
          })),
      }));

  const combineMonths = (
    fn: (ym: string) => bigint,
  ): Record<string, bigint> => {
    const out: Record<string, bigint> = {};
    for (const ym of params.months) {
      out[ym] = fn(ym);
    }
    return out;
  };

  const grossRevM = leafMonthly.get("GROSS_REVENUE")!;
  const dedM = leafMonthly.get("REVENUE_DEDUCTION")!;
  const opFixM = leafMonthly.get("OPERATIONAL_FIXED")!;
  const opVarM = leafMonthly.get("OPERATIONAL_VARIABLE")!;
  const finIncM = leafMonthly.get("FINANCIAL_INCOME")!;
  const finExpM = leafMonthly.get("FINANCIAL_EXPENSE")!;

  const netRevM = combineMonths((ym) => grossRevM[ym] - dedM[ym]);
  const opExpM = combineMonths((ym) => opFixM[ym] + opVarM[ym]);
  const grossOpResM = combineMonths((ym) => netRevM[ym] - opExpM[ym]);
  const finResM = combineMonths((ym) => finIncM[ym] - finExpM[ym]);
  const netOpResM = combineMonths((ym) => grossOpResM[ym] + finResM[ym]);

  const grossRevT = leafTotal.get("GROSS_REVENUE")!;
  const dedT = leafTotal.get("REVENUE_DEDUCTION")!;
  const netRevT = grossRevT - dedT;
  const opFixT = leafTotal.get("OPERATIONAL_FIXED")!;
  const opVarT = leafTotal.get("OPERATIONAL_VARIABLE")!;
  const opExpT = opFixT + opVarT;
  const grossOpResT = netRevT - opExpT;
  const finIncT = leafTotal.get("FINANCIAL_INCOME")!;
  const finExpT = leafTotal.get("FINANCIAL_EXPENSE")!;
  const finResT = finIncT - finExpT;
  const netOpResT = grossOpResT + finResT;

  const grossRevB = leafBudgetTotal.get("GROSS_REVENUE")!;
  const dedB = leafBudgetTotal.get("REVENUE_DEDUCTION")!;
  const netRevB = grossRevB - dedB;
  const opFixB = leafBudgetTotal.get("OPERATIONAL_FIXED")!;
  const opVarB = leafBudgetTotal.get("OPERATIONAL_VARIABLE")!;
  const opExpB = opFixB + opVarB;
  const grossOpResB = netRevB - opExpB;
  const finIncB = leafBudgetTotal.get("FINANCIAL_INCOME")!;
  const finExpB = leafBudgetTotal.get("FINANCIAL_EXPENSE")!;
  const finResB = finIncB - finExpB;
  const netOpResB = grossOpResB + finResB;

  const mkLine = (
    key: DreLineKey,
    label: string,
    level: number,
    isSubtotal: boolean,
    monthly: Record<string, bigint>,
    total: bigint,
    budget: bigint,
    categories: DreCategoryBreakdownDto[],
  ): DreLineDto => ({
    key,
    label,
    level,
    isSubtotal,
    monthlyAmountsMinor: toNumberMonthlyMap(
      params.months,
      monthly,
      params.granularity,
    ),
    totalMinor: Number(total),
    budgetTotalMinor: Number(budget),
    varianceMinor: Number(total - budget),
    categories,
  });

  const lines: DreLineDto[] = [
    mkLine(
      "GROSS_REVENUE",
      "(+) Receita Bruta Operacional",
      1,
      false,
      grossRevM,
      grossRevT,
      grossRevB,
      buildCategories("GROSS_REVENUE"),
    ),
    mkLine(
      "REVENUE_DEDUCTION",
      "(-) Deduções sobre Receitas",
      1,
      false,
      dedM,
      dedT,
      dedB,
      buildCategories("REVENUE_DEDUCTION"),
    ),
    mkLine(
      "NET_REVENUE",
      "(=) Receita Líquida",
      1,
      true,
      netRevM,
      netRevT,
      netRevB,
      [],
    ),
    mkLine(
      "OPERATIONAL_EXPENSES",
      "(-) Custos e Despesas Operacionais",
      1,
      true,
      opExpM,
      opExpT,
      opExpB,
      [],
    ),
    mkLine(
      "OPERATIONAL_FIXED",
      "Custos e Despesas Fixas",
      2,
      false,
      opFixM,
      opFixT,
      opFixB,
      buildCategories("OPERATIONAL_FIXED"),
    ),
    mkLine(
      "OPERATIONAL_VARIABLE",
      "Custos e Despesas Variáveis",
      2,
      false,
      opVarM,
      opVarT,
      opVarB,
      buildCategories("OPERATIONAL_VARIABLE"),
    ),
    mkLine(
      "GROSS_OPERATIONAL_RESULT",
      "(=) Resultado Antes dos Juros e Encargos",
      1,
      true,
      grossOpResM,
      grossOpResT,
      grossOpResB,
      [],
    ),
    mkLine(
      "FINANCIAL_RESULT",
      "(+/-) Receitas e Despesas Financeiras",
      1,
      true,
      finResM,
      finResT,
      finResB,
      [],
    ),
    mkLine(
      "FINANCIAL_INCOME",
      "(+) Receitas Financeiras",
      2,
      false,
      finIncM,
      finIncT,
      finIncB,
      buildCategories("FINANCIAL_INCOME"),
    ),
    mkLine(
      "FINANCIAL_EXPENSE",
      "(-) Despesas Financeiras e Encargos",
      2,
      false,
      finExpM,
      finExpT,
      finExpB,
      buildCategories("FINANCIAL_EXPENSE"),
    ),
    mkLine(
      "NET_OPERATIONAL_RESULT",
      "(=) Resultado Operacional Líquido",
      1,
      true,
      netOpResM,
      netOpResT,
      netOpResB,
      [],
    ),
  ];

  const monthlyMarginsBps: Record<string, number | null> = {};
  if (params.granularity === "MONTHLY") {
    for (const ym of params.months) {
      monthlyMarginsBps[ym] = computeNetMarginBps(netOpResM[ym], netRevM[ym]);
    }
  }

  return {
    organizationId: params.organizationId,
    contextIds: [...params.contextIds],
    currencyCode: params.currencyCode,
    fromYearMonth: params.fromYearMonth,
    toYearMonth: params.toYearMonth,
    months: [...params.months],
    granularity: params.granularity,
    mode: params.mode,
    fxMode: params.fxMode,
    lines,
    netMarginBps: computeNetMarginBps(netOpResT, netRevT),
    monthlyMarginsBps,
    appliedRates: [...params.appliedRates],
    missingExchangeRates: [],
    warnings: [],
  };
}

function matchesDreLine(
  dreLine: DreLineKey,
  cls: DreClassification,
): { included: boolean; signMultiplier: 1n | -1n } {
  switch (dreLine) {
    case "GROSS_REVENUE":
    case "REVENUE_DEDUCTION":
    case "OPERATIONAL_FIXED":
    case "OPERATIONAL_VARIABLE":
    case "FINANCIAL_INCOME":
    case "FINANCIAL_EXPENSE":
      return { included: cls === dreLine, signMultiplier: 1n };
    case "NET_REVENUE":
      if (cls === "GROSS_REVENUE") {
        return { included: true, signMultiplier: 1n };
      }
      if (cls === "REVENUE_DEDUCTION") {
        return { included: true, signMultiplier: -1n };
      }
      return { included: false, signMultiplier: 1n };
    case "OPERATIONAL_EXPENSES":
      return {
        included: cls === "OPERATIONAL_FIXED" || cls === "OPERATIONAL_VARIABLE",
        signMultiplier: 1n,
      };
    case "GROSS_OPERATIONAL_RESULT":
      if (cls === "GROSS_REVENUE") {
        return { included: true, signMultiplier: 1n };
      }
      if (
        cls === "REVENUE_DEDUCTION" ||
        cls === "OPERATIONAL_FIXED" ||
        cls === "OPERATIONAL_VARIABLE"
      ) {
        return { included: true, signMultiplier: -1n };
      }
      return { included: false, signMultiplier: 1n };
    case "FINANCIAL_RESULT":
      if (cls === "FINANCIAL_INCOME") {
        return { included: true, signMultiplier: 1n };
      }
      if (cls === "FINANCIAL_EXPENSE") {
        return { included: true, signMultiplier: -1n };
      }
      return { included: false, signMultiplier: 1n };
    case "NET_OPERATIONAL_RESULT":
      if (cls === "GROSS_REVENUE" || cls === "FINANCIAL_INCOME") {
        return { included: true, signMultiplier: 1n };
      }
      return { included: true, signMultiplier: -1n };
  }
}

/**
 * Pure audit-consistent drill-down matching buildDreReport to the exact cent (RNF-043).
 */
export function buildDreDrillDown(params: {
  currencyCode: string;
  months: readonly string[];
  entries: readonly DreEntryRecord[];
  cardItems: readonly DreCardItemRecord[];
  mode: DreMode;
  dreLine?: DreLineKey;
  categoryId?: string;
  subcategoryId?: string;
  costCenterId?: string;
}): DreDrillDownDto {
  const monthsSet = new Set(params.months);
  const items = normalizeDreItems({
    monthsSet,
    entries: params.entries,
    cardItems: params.cardItems,
    mode: params.mode,
    categoryId: params.categoryId,
    costCenterId: params.costCenterId,
  });

  const out: DreDrillDownItemDto[] = [];
  let totalMinor = 0n;

  for (const it of items) {
    if (params.subcategoryId && it.subcategoryId !== params.subcategoryId) {
      continue;
    }

    let mult: 1n | -1n = 1n;
    if (params.dreLine) {
      const m = matchesDreLine(params.dreLine, it.dreClassification);
      if (!m.included) continue;
      mult = m.signMultiplier;
    }

    const signedOriginal = it.originalAmountMinor * mult;
    const signedConverted = it.convertedAmountMinor * mult;
    totalMinor += signedConverted;

    out.push({
      sourceType: it.sourceType,
      sourceId: it.sourceId,
      contextId: it.contextId,
      contextName: it.contextName,
      competenceDate: it.competenceDate,
      yearMonth: it.yearMonth,
      description: it.description,
      categoryId: it.categoryId,
      categoryName: it.categoryName,
      subcategoryId: it.subcategoryId,
      subcategoryName: it.subcategoryName,
      costCenterId: it.costCenterId,
      costCenterName: it.costCenterName,
      dreClassification: it.dreClassification,
      signedOriginalAmountMinor: Number(signedOriginal),
      originalCurrencyCode: it.originalCurrencyCode,
      signedConvertedAmountMinor: Number(signedConverted),
      targetCurrencyCode: params.currencyCode,
      statusLabel: it.statusLabel,
    });
  }

  out.sort((a, b) => b.competenceDate.localeCompare(a.competenceDate));

  return {
    currencyCode: params.currencyCode,
    totalAmountMinor: Number(totalMinor),
    itemsCount: out.length,
    items: out,
  };
}

/**
 * Computes percentage distribution slices in BigInt bps guaranteeing exact 10,000 bps (100.00%) sum.
 */
export function computeDistributionSlices(
  rawSlices: ReadonlyArray<{
    id: string | null;
    name: string;
    nature?: "INCOME" | "EXPENSE";
    dreClassification?: DreClassification | null;
    amountMinor: bigint;
    subcategories?: ReadonlyArray<{
      id: string | null;
      name: string;
      amountMinor: bigint;
    }>;
  }>,
): DistributionSliceDto[] {
  const positive = rawSlices
    .filter((s) => s.amountMinor > 0n)
    .sort((a, b) =>
      b.amountMinor > a.amountMinor ? 1 : b.amountMinor < a.amountMinor ? -1 : 0
    );

  if (positive.length === 0) return [];

  const total = positive.reduce((acc, s) => acc + s.amountMinor, 0n);
  if (total <= 0n) return [];

  const bpsList = positive.map((s) =>
    Number(divideBigIntRoundHalfUp(s.amountMinor * 10_000n, total))
  );
  const bpsSum = bpsList.reduce((acc, b) => acc + b, 0);
  if (bpsSum !== 10_000 && bpsList.length > 0) {
    bpsList[0] += 10_000 - bpsSum;
  }

  return positive.map((s, idx) => ({
    id: s.id,
    name: s.name,
    ...(s.nature ? { nature: s.nature } : {}),
    ...(s.dreClassification !== undefined
      ? { dreClassification: s.dreClassification }
      : {}),
    amountMinor: Number(s.amountMinor),
    percentageBps: bpsList[idx],
    ...(s.subcategories
      ? {
        subcategories: s.subcategories
          .filter((sub) => sub.amountMinor > 0n)
          .sort((a, b) =>
            b.amountMinor > a.amountMinor
              ? 1
              : b.amountMinor < a.amountMinor
              ? -1
              : 0
          )
          .map((sub) => ({
            id: sub.id,
            name: sub.name,
            amountMinor: Number(sub.amountMinor),
            percentageBps: Number(
              divideBigIntRoundHalfUp(sub.amountMinor * 10_000n, total),
            ),
          })),
      }
      : {}),
  }));
}

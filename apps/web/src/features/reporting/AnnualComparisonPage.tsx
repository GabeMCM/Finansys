import { useCallback, useEffect, useMemo, useState } from "react";
import { Lock } from "lucide-react";
import { CurrencyRegistry } from "@finance/money";
import type {
  CostCenterDto,
  FxConsolidationMode,
  YearOverYearComparisonDto,
} from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { costCentersApi, reportingApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { formatBpsPercent, formatMinor } from "@/shared/money/moneyFormatters.ts";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { MissingFxBanner } from "@/shared/ui/MissingFxBanner.tsx";
import { ReportExportActions } from "./ReportExportActions.tsx";
import { ReportingSubnav } from "./ReportingSubnav.tsx";
import {
  currentYearMonth,
  formatPpDelta,
  humanizeDreClassification,
} from "./reportingHelpers.ts";

const FALLBACK_CURRENCIES = CurrencyRegistry.list(true);

export function AnnualComparisonPage() {
  const { activeOrganization, hasPermission } = useAuth();
  const { contexts, activeContext, currencies, dataRevision } =
    useFinanceWorkspace();
  const { pushToast } = useToast();

  const readableContexts = useMemo(
    () => contexts.filter((c) => hasPermission(c.id, "report:read")),
    [contexts, hasPermission],
  );

  const currentYear = Number(
    currentYearMonth(activeOrganization?.defaultTimezone).slice(0, 4),
  ) || 2026;

  const [selectedCtxIds, setSelectedCtxIds] = useState<string[]>([]);
  const [baseYear, setBaseYear] = useState(currentYear - 1);
  const [compareYear, setCompareYear] = useState(currentYear);
  const [targetCurrency, setTargetCurrency] = useState(
    activeContext?.defaultCurrencyCode ??
      activeOrganization?.baseCurrencyCode ??
      "BRL",
  );
  const [fxMode, setFxMode] = useState<FxConsolidationMode>("HISTORICAL_PERIOD");
  const [costCenterId, setCostCenterId] = useState("");
  const [costCenters, setCostCenters] = useState<CostCenterDto[]>([]);
  const [chartMetric, setChartMetric] = useState<
    "RESULT" | "REVENUE" | "EXPENSE"
  >("RESULT");
  const [showCategories, setShowCategories] = useState(true);
  const [yoy, setYoy] = useState<YearOverYearComparisonDto | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (readableContexts.length === 0) {
      setSelectedCtxIds([]);
      return;
    }
    if (
      activeContext &&
      readableContexts.some((c) => c.id === activeContext.id)
    ) {
      setSelectedCtxIds([activeContext.id]);
      setTargetCurrency(activeContext.defaultCurrencyCode);
    } else {
      setSelectedCtxIds(readableContexts.map((c) => c.id));
    }
  }, [activeContext, readableContexts]);

  useEffect(() => {
    if (selectedCtxIds.length !== 1) {
      setCostCenters([]);
      setCostCenterId("");
      return;
    }
    costCentersApi
      .listCostCenters(selectedCtxIds[0], { includeInactive: false })
      .then((res) => setCostCenters(res.data))
      .catch(() => setCostCenters([]));
  }, [selectedCtxIds]);

  const loadYoy = useCallback(async () => {
    if (selectedCtxIds.length === 0) {
      setYoy(null);
      return;
    }
    setLoading(true);
    try {
      const yearsParam = baseYear === compareYear
        ? String(compareYear)
        : `${baseYear},${compareYear}`;
      const res = await reportingApi.getYoy({
        contextIds: selectedCtxIds.join(","),
        years: yearsParam,
        targetCurrency,
        fxMode,
        costCenterId: costCenterId || undefined,
      });
      setYoy(res.data);
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setLoading(false);
    }
  }, [
    selectedCtxIds,
    baseYear,
    compareYear,
    targetCurrency,
    fxMode,
    costCenterId,
    pushToast,
  ]);

  useEffect(() => {
    void loadYoy();
  }, [loadYoy, dataRevision]);

  const chartGeometry = useMemo(() => {
    if (!yoy) return null;
    const width = 760;
    const height = 220;
    const padLeft = 18;
    const padRight = 18;
    const padTop = 16;
    const padBottom = 30;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const getVal = (
      m: YearOverYearComparisonDto["months"][number]["byYear"][string] | undefined,
    ) => {
      if (!m) return 0;
      if (chartMetric === "REVENUE") return m.netRevenueMinor;
      if (chartMetric === "EXPENSE") return m.totalExpensesMinor;
      return m.netResultMinor;
    };

    let minVal = 0;
    let maxVal = 0;
    for (const row of yoy.months) {
      const va = getVal(row.byYear[String(baseYear)]);
      const vb = getVal(row.byYear[String(compareYear)]);
      minVal = Math.min(minVal, va, vb);
      maxVal = Math.max(maxVal, va, vb);
    }
    if (maxVal === minVal) maxVal = minVal + 10000;
    const range = maxVal - minVal;
    const yFor = (val: number) => padTop + ((maxVal - val) / range) * plotH;
    const zeroY = yFor(0);
    const step = plotW / Math.max(1, yoy.months.length);
    const barW = Math.min(18, Math.max(6, step * 0.25));

    const bars = yoy.months.map((row, idx) => {
      const cx = padLeft + step * idx + step / 2;
      const va = getVal(row.byYear[String(baseYear)]);
      const vb = getVal(row.byYear[String(compareYear)]);
      const ya = yFor(va);
      const yb = yFor(vb);
      return {
        row,
        cx,
        va,
        vb,
        aTop: Math.min(ya, zeroY),
        aHeight: Math.max(1, Math.abs(zeroY - ya)),
        bTop: Math.min(yb, zeroY),
        bHeight: Math.max(1, Math.abs(zeroY - yb)),
      };
    });

    return { width, height, padLeft, widthEnd: width - padRight, zeroY, barW, bars };
  }, [yoy, baseYear, compareYear, chartMetric]);

  const availableCurrencies = currencies.length > 0
    ? currencies
    : FALLBACK_CURRENCIES;
  const yearOptions = Array.from({ length: 8 }, (_, idx) => currentYear - 5 + idx);
  const baseAnnual = yoy?.annualTotals.find((a) => a.year === baseYear) ?? null;
  const compareAnnual =
    yoy?.annualTotals.find((a) => a.year === compareYear) ?? null;

  return (
    <div className="space-y-4">
      <ReportingSubnav />

      <div
        data-no-print="true"
        className="flex flex-wrap items-center justify-between gap-3"
      >
        <div>
          <h1 className="text-[20px] leading-7 font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Comparativo Anual (Ano a Ano)
          </h1>
          <p className="text-[13px] text-[var(--text-secondary)]">
            Evolução mensal comparada entre dois anos com variação nominal, percentual e margem em p.p.
          </p>
        </div>

        <ReportExportActions
          reportType="YOY"
          contextIds={selectedCtxIds}
          filters={{
            contextIds: selectedCtxIds,
            years: [baseYear, compareYear],
            targetCurrency,
            fxMode,
            costCenterId: costCenterId || undefined,
          }}
        />
      </div>

      {/* Filtros */}
      <div
        data-no-print="true"
        className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-3 flex flex-wrap items-end gap-3"
      >
        <div>
          <label
            htmlFor="yoy-year-a"
            className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
          >
            Ano Base
          </label>
          <select
            id="yoy-year-a"
            value={baseYear}
            onChange={(e) => setBaseYear(Number(e.target.value))}
            className="ledger-input h-8 text-[12px] font-mono-ledger w-24"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="yoy-year-b"
            className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
          >
            Ano Comparado
          </label>
          <select
            id="yoy-year-b"
            value={compareYear}
            onChange={(e) => setCompareYear(Number(e.target.value))}
            className="ledger-input h-8 text-[12px] font-mono-ledger w-24"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="yoy-ctx"
            className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
          >
            Contexto
          </label>
          <select
            id="yoy-ctx"
            value={
              selectedCtxIds.length === 1 ? selectedCtxIds[0] : "ALL_READABLE"
            }
            onChange={(e) => {
              const val = e.target.value;
              if (val === "ALL_READABLE") {
                setSelectedCtxIds(readableContexts.map((c) => c.id));
              } else {
                setSelectedCtxIds([val]);
              }
            }}
            className="ledger-input h-8 text-[12px] min-w-[165px]"
          >
            {readableContexts.length > 1 && (
              <option value="ALL_READABLE">
                Todos autorizados ({readableContexts.length})
              </option>
            )}
            {readableContexts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.defaultCurrencyCode})
              </option>
            ))}
          </select>
        </div>

        {costCenters.length > 0 && (
          <div>
            <label
              htmlFor="yoy-cc"
              className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
            >
              Centro de custo
            </label>
            <select
              id="yoy-cc"
              value={costCenterId}
              onChange={(e) => setCostCenterId(e.target.value)}
              className="ledger-input h-8 text-[12px]"
            >
              <option value="">Todos</option>
              {costCenters.map((cc) => (
                <option key={cc.id} value={cc.id}>
                  {cc.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label
            htmlFor="yoy-cur"
            className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
          >
            Moeda
          </label>
          <select
            id="yoy-cur"
            value={targetCurrency}
            onChange={(e) => setTargetCurrency(e.target.value)}
            className="ledger-input h-8 text-[12px] font-mono-ledger w-24"
          >
            {availableCurrencies.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code}
              </option>
            ))}
          </select>
        </div>

        <label className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)] cursor-pointer mb-1 ml-auto">
          <input
            type="checkbox"
            checked={fxMode === "CONSTANT_AS_OF"}
            onChange={(e) =>
              setFxMode(
                e.target.checked ? "CONSTANT_AS_OF" : "HISTORICAL_PERIOD",
              )
            }
            className="accent-[var(--accent-primary)]"
          />
          <span>Câmbio constante de hoje</span>
        </label>
      </div>

      {readableContexts.length === 0 ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)]">
          <EmptyState
            icon={<Lock className="w-5 h-5" aria-hidden="true" />}
            title="Sem permissão para visualizar comparativo anual"
            description="Solicite acesso de leitura de relatórios para comparar exercícios anuais."
          />
        </div>
      ) : loading && !yoy ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-8 text-center text-[13px] text-[var(--text-muted)]">
          Gerando comparativo anual...
        </div>
      ) : yoy ? (
        <>
          <MissingFxBanner
            missingRates={yoy.missingExchangeRates}
            warnings={yoy.warnings}
            targetCurrencyCode={yoy.currencyCode}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                Receita Líquida ({compareYear})
              </div>
              <div className="mt-1 text-[20px] font-semibold tabular-nums text-[var(--semantic-income)]">
                {formatMinor(
                  compareAnnual?.netRevenueMinor ?? 0,
                  yoy.currencyCode,
                )}
              </div>
              <div className="mt-1 text-[12px] text-[var(--text-secondary)] tabular-nums">
                {yoy.primaryComparison
                  ? `${formatMinor(yoy.primaryComparison.revenueDeltaMinor, yoy.currencyCode, { signed: true })} (${formatBpsPercent(yoy.primaryComparison.revenueDeltaPercentBps)}) vs. ${baseYear}`
                  : `Ano ${baseYear}`}
              </div>
            </div>

            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                Despesas Totais ({compareYear})
              </div>
              <div className="mt-1 text-[20px] font-semibold tabular-nums text-[var(--semantic-expense)]">
                {formatMinor(
                  compareAnnual?.totalExpensesMinor ?? 0,
                  yoy.currencyCode,
                )}
              </div>
              <div className="mt-1 text-[12px] text-[var(--text-secondary)] tabular-nums">
                {yoy.primaryComparison
                  ? `${formatMinor(yoy.primaryComparison.expenseDeltaMinor, yoy.currencyCode, { signed: true })} (${formatBpsPercent(yoy.primaryComparison.expenseDeltaPercentBps)}) vs. ${baseYear}`
                  : `Ano ${baseYear}`}
              </div>
            </div>

            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                Resultado Operacional ({compareYear})
              </div>
              <div className="mt-1 text-[20px] font-semibold tabular-nums text-[var(--text-primary)]">
                {formatMinor(compareAnnual?.netResultMinor ?? 0, yoy.currencyCode, {
                  signed: true,
                })}
              </div>
              <div className="mt-1 text-[12px] text-[var(--text-secondary)] tabular-nums">
                {baseYear}:{" "}
                {formatMinor(baseAnnual?.netResultMinor ?? 0, yoy.currencyCode, {
                  signed: true,
                })}
              </div>
            </div>

            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                Variação da Margem
              </div>
              <div
                className={`mt-1 text-[20px] font-semibold tabular-nums ${
                  (yoy.primaryComparison?.marginDeltaBps ?? 0) >= 0
                    ? "text-[var(--semantic-income)]"
                    : "text-[var(--semantic-expense)]"
                }`}
              >
                {formatPpDelta(yoy.primaryComparison?.marginDeltaBps ?? null)}
              </div>
              <div className="mt-1 text-[12px] text-[var(--text-secondary)] tabular-nums">
                {baseYear}:{" "}
                {formatBpsPercent(baseAnnual?.netMarginBps ?? null)} →{" "}
                {compareYear}:{" "}
                {formatBpsPercent(compareAnnual?.netMarginBps ?? null)}
              </div>
            </div>
          </div>

          {/* Gráfico Comparativo SVG */}
          {chartGeometry && (
            <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-4 text-[12px]">
                  <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                    Comparação Mês a Mês ({baseYear} vs {compareYear})
                  </h2>
                  <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                    <span className="w-2.5 h-2.5 rounded-[2px] bg-[var(--flow-neutral)]" />
                    {baseYear}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                    <span className="w-2.5 h-2.5 rounded-[2px] bg-[var(--accent-primary)]" />
                    {compareYear}
                  </span>
                </div>

                <div className="inline-flex rounded-[var(--radius-xs)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] p-0.5 text-[11px]">
                  {(
                    [
                      ["RESULT", "Resultado"],
                      ["REVENUE", "Receitas"],
                      ["EXPENSE", "Despesas"],
                    ] as const
                  ).map(([metric, label]) => (
                    <button
                      key={metric}
                      type="button"
                      onClick={() => setChartMetric(metric)}
                      className={`px-2.5 py-1 rounded-[3px] font-medium cursor-pointer ${
                        chartMetric === metric
                          ? "bg-[var(--bg-surface)] text-[var(--text-primary)]"
                          : "text-[var(--text-secondary)]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto">
                <svg
                  viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height}`}
                  role="img"
                  aria-label={`Gráfico comparativo mensal entre ${baseYear} e ${compareYear}`}
                  className="w-full min-w-[460px] h-[210px]"
                >
                  <line
                    x1={chartGeometry.padLeft}
                    x2={chartGeometry.widthEnd}
                    y1={chartGeometry.zeroY}
                    y2={chartGeometry.zeroY}
                    stroke="var(--border-strong)"
                    strokeWidth="1"
                  />
                  {chartGeometry.bars.map((b) => (
                    <g key={b.row.monthNumber}>
                      <rect
                        x={b.cx - chartGeometry.barW - 1}
                        y={b.aTop}
                        width={chartGeometry.barW}
                        height={b.aHeight}
                        rx={2}
                        fill="var(--flow-neutral)"
                        opacity={0.75}
                      />
                      <rect
                        x={b.cx + 1}
                        y={b.bTop}
                        width={chartGeometry.barW}
                        height={b.bHeight}
                        rx={2}
                        fill="var(--accent-primary)"
                        opacity={0.9}
                      />
                      <text
                        x={b.cx}
                        y={chartGeometry.height - 8}
                        textAnchor="middle"
                        fontSize="10"
                        fill="var(--text-muted)"
                      >
                        {b.row.monthLabel.slice(0, 3)}
                      </text>
                    </g>
                  ))}
                </svg>
              </div>
            </section>
          )}

          {/* Tabela Mês a Mês */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[12px]">
                <thead>
                  <tr className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-hairline)] text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                    <th className="py-2.5 px-4">Mês</th>
                    <th className="py-2.5 px-2.5 text-right">Rec. {baseYear}</th>
                    <th className="py-2.5 px-2.5 text-right">Rec. {compareYear}</th>
                    <th className="py-2.5 px-2.5 text-right">Var. Rec.</th>
                    <th className="py-2.5 px-2.5 text-right">Desp. {baseYear}</th>
                    <th className="py-2.5 px-2.5 text-right">Desp. {compareYear}</th>
                    <th className="py-2.5 px-2.5 text-right">Res. {compareYear}</th>
                    <th className="py-2.5 px-4 text-right">Δ Margem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {yoy.months.map((row) => {
                    const a = row.byYear[String(baseYear)];
                    const b = row.byYear[String(compareYear)];
                    return (
                      <tr
                        key={row.monthNumber}
                        className="hover:bg-[var(--bg-surface-subtle)]"
                      >
                        <td className="py-2 px-4 font-medium text-[var(--text-primary)]">
                          {row.monthLabel}
                        </td>
                        <td className="py-2 px-2.5 text-right tabular-nums text-[var(--text-secondary)]">
                          {formatMinor(a?.netRevenueMinor ?? 0, yoy.currencyCode)}
                        </td>
                        <td className="py-2 px-2.5 text-right tabular-nums text-[var(--text-primary)]">
                          {formatMinor(b?.netRevenueMinor ?? 0, yoy.currencyCode)}
                        </td>
                        <td className="py-2 px-2.5 text-right tabular-nums">
                          {formatBpsPercent(row.primaryDeltaRevenuePercentBps)}
                        </td>
                        <td className="py-2 px-2.5 text-right tabular-nums text-[var(--text-secondary)]">
                          {formatMinor(
                            a?.totalExpensesMinor ?? 0,
                            yoy.currencyCode,
                          )}
                        </td>
                        <td className="py-2 px-2.5 text-right tabular-nums text-[var(--text-primary)]">
                          {formatMinor(
                            b?.totalExpensesMinor ?? 0,
                            yoy.currencyCode,
                          )}
                        </td>
                        <td
                          className={`py-2 px-2.5 text-right tabular-nums font-semibold ${
                            (b?.netResultMinor ?? 0) >= 0
                              ? "text-[var(--semantic-income)]"
                              : "text-[var(--semantic-expense)]"
                          }`}
                        >
                          {formatMinor(b?.netResultMinor ?? 0, yoy.currencyCode, {
                            signed: true,
                          })}
                        </td>
                        <td className="py-2 px-4 text-right tabular-nums">
                          {formatPpDelta(row.primaryDeltaMarginBps)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Categorias YoY */}
          {yoy.categories.length > 0 && (
            <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between">
                <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                  Variação Anual por Categoria
                </h2>
                <button
                  type="button"
                  onClick={() => setShowCategories((v) => !v)}
                  className="text-[12px] text-[var(--accent-link)] hover:underline cursor-pointer"
                >
                  {showCategories ? "Ocultar" : "Mostrar"}
                </button>
              </div>
              {showCategories && (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-[12px]">
                    <thead>
                      <tr className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-hairline)] text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                        <th className="py-2 px-4">Categoria</th>
                        <th className="py-2 px-3">Bloco DRE</th>
                        <th className="py-2 px-3 text-right">{baseYear}</th>
                        <th className="py-2 px-3 text-right">{compareYear}</th>
                        <th className="py-2 px-4 text-right">Variação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-hairline)]">
                      {yoy.categories.map((cat) => (
                        <tr key={cat.categoryId ?? `${cat.dreClassification}-${cat.categoryName}`}>
                          <td className="py-2 px-4 font-medium text-[var(--text-primary)]">
                            {cat.categoryName}
                          </td>
                          <td className="py-2 px-3 text-[var(--text-secondary)]">
                            {humanizeDreClassification(cat.dreClassification)}
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums text-[var(--text-secondary)]">
                            {formatMinor(
                              cat.totalsByYearMinor[String(baseYear)] ?? 0,
                              yoy.currencyCode,
                            )}
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums text-[var(--text-primary)]">
                            {formatMinor(
                              cat.totalsByYearMinor[String(compareYear)] ?? 0,
                              yoy.currencyCode,
                            )}
                          </td>
                          <td className="py-2 px-4 text-right tabular-nums font-medium">
                            {formatMinor(cat.deltaMinor, yoy.currencyCode, {
                              signed: true,
                            })}{" "}
                            <span className="text-[var(--text-muted)]">
                              ({formatBpsPercent(cat.deltaPercentBps)})
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}

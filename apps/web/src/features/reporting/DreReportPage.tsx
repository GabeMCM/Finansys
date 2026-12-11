import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Info, Lock, Search } from "lucide-react";
import { CurrencyRegistry } from "@finance/money";
import type {
  CostCenterDto,
  DreDrillDownDto,
  DreDrillDownQuery,
  DreGranularity,
  DreLineDto,
  DreLineKey,
  DreMode,
  DreReportDto,
  FxConsolidationMode,
} from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { costCentersApi, reportingApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { formatBpsPercent, formatMinor } from "@/shared/money/moneyFormatters.ts";
import { NeutralDreBadge } from "@/shared/ui/Badge.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { MissingFxBanner } from "@/shared/ui/MissingFxBanner.tsx";
import { DreDrillDownDrawer } from "./DreDrillDownDrawer.tsx";
import { ReportExportActions } from "./ReportExportActions.tsx";
import { ReportingSubnav } from "./ReportingSubnav.tsx";
import {
  currentYearMonth,
  formatYearMonthShortPT,
  humanizeDreClassification,
  shiftYearMonth,
} from "./reportingHelpers.ts";

const FALLBACK_CURRENCIES = CurrencyRegistry.list(true);

export function DreReportPage() {
  const { activeOrganization, hasPermission } = useAuth();
  const { contexts, activeContext, currencies, dataRevision } =
    useFinanceWorkspace();
  const { pushToast } = useToast();

  const readableContexts = useMemo(
    () => contexts.filter((c) => hasPermission(c.id, "report:read")),
    [contexts, hasPermission],
  );

  const nowYm = currentYearMonth(activeOrganization?.defaultTimezone);
  const [selectedCtxIds, setSelectedCtxIds] = useState<string[]>([]);
  const [fromYearMonth, setFromYearMonth] = useState(
    shiftYearMonth(nowYm, -2),
  );
  const [toYearMonth, setToYearMonth] = useState(nowYm);
  const [granularity, setGranularity] = useState<DreGranularity>("MONTHLY");
  const [mode, setMode] = useState<DreMode>("EFFECTIVE_COMPETENCE");
  const [fxMode, setFxMode] = useState<FxConsolidationMode>("HISTORICAL_PERIOD");
  const [targetCurrency, setTargetCurrency] = useState(
    activeContext?.defaultCurrencyCode ??
      activeOrganization?.baseCurrencyCode ??
      "BRL",
  );
  const [costCenterId, setCostCenterId] = useState("");
  const [costCenters, setCostCenters] = useState<CostCenterDto[]>([]);
  const [showBudget, setShowBudget] = useState(true);

  const [dre, setDre] = useState<DreReportDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [expandedLines, setExpandedLines] = useState<Record<string, boolean>>({
    GROSS_REVENUE: true,
    OPERATIONAL_FIXED: true,
    OPERATIONAL_VARIABLE: true,
    FINANCIAL_EXPENSE: true,
  });

  // Drill-down drawer state
  const [drillOpen, setDrillOpen] = useState(false);
  const [drillTitle, setDrillTitle] = useState("");
  const [drillSubtitle, setDrillSubtitle] = useState("");
  const [drillLoading, setDrillLoading] = useState(false);
  const [drillData, setDrillData] = useState<DreDrillDownDto | null>(null);
  const [drillError, setDrillError] = useState<string | null>(null);
  const [lastDrillQuery, setLastDrillQuery] =
    useState<DreDrillDownQuery | null>(null);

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

  const loadDre = useCallback(async () => {
    if (selectedCtxIds.length === 0) {
      setDre(null);
      return;
    }
    setLoading(true);
    try {
      const res = await reportingApi.getDre({
        contextIds: selectedCtxIds.join(","),
        fromYearMonth,
        toYearMonth,
        granularity,
        mode,
        targetCurrency,
        fxMode,
        costCenterId: costCenterId || undefined,
      });
      setDre(res.data);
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
    fromYearMonth,
    toYearMonth,
    granularity,
    mode,
    targetCurrency,
    fxMode,
    costCenterId,
    pushToast,
  ]);

  useEffect(() => {
    void loadDre();
  }, [loadDre, dataRevision]);

  async function openDrillDown(params: {
    label: string;
    yearMonth?: string;
    dreLine?: DreLineKey;
    categoryId?: string;
    subcategoryId?: string;
  }) {
    if (selectedCtxIds.length === 0) return;
    const query: DreDrillDownQuery = {
      contextIds: selectedCtxIds.join(","),
      ...(params.yearMonth
        ? { yearMonth: params.yearMonth }
        : { fromYearMonth, toYearMonth }),
      dreLine: params.dreLine,
      categoryId: params.categoryId,
      subcategoryId: params.subcategoryId,
      costCenterId: costCenterId || undefined,
      mode,
      targetCurrency,
      fxMode,
    };

    setLastDrillQuery(query);
    setDrillTitle(`Detalhamento — ${params.label}`);
    setDrillSubtitle(
      `${
        params.yearMonth
          ? formatYearMonthShortPT(params.yearMonth)
          : `${formatYearMonthShortPT(fromYearMonth)} a ${formatYearMonthShortPT(toYearMonth)}`
      } • ${
        mode === "SETTLED_ONLY"
          ? "Somente pago/recebido"
          : "Contas do mês (pagas + a pagar)"
      }`,
    );
    setDrillData(null);
    setDrillError(null);
    setDrillLoading(true);
    setDrillOpen(true);

    try {
      const res = await reportingApi.getDreDrillDown(query);
      setDrillData(res.data);
    } catch (err) {
      setDrillError(humanizeUnknownError(err).message);
    } finally {
      setDrillLoading(false);
    }
  }

  function toggleLine(key: string) {
    setExpandedLines((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  const availableCurrencies = currencies.length > 0
    ? currencies
    : FALLBACK_CURRENCIES;

  const isComputedSummaryLine = (line: DreLineDto) =>
    line.key === "NET_REVENUE" ||
    line.key === "OPERATIONAL_EXPENSES" ||
    line.key === "GROSS_OPERATIONAL_RESULT" ||
    line.key === "FINANCIAL_RESULT" ||
    line.key === "NET_OPERATIONAL_RESULT";

  return (
    <div className="space-y-4">
      <ReportingSubnav />

      <div
        data-no-print="true"
        className="flex flex-wrap items-center justify-between gap-3"
      >
        <div>
          <h1 className="text-[20px] leading-7 font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            DRE Gerencial Operacional
          </h1>
          <p className="text-[13px] text-[var(--text-secondary)]">
            Demonstrativo de resultado em linguagem clara com detalhamento auditável por célula.
          </p>
        </div>

        <ReportExportActions
          reportType="DRE"
          contextIds={selectedCtxIds}
          filters={{
            contextIds: selectedCtxIds,
            fromYearMonth,
            toYearMonth,
            granularity,
            mode,
            targetCurrency,
            fxMode,
            costCenterId: costCenterId || undefined,
          }}
        />
      </div>

      {/* Filtros & Alternância de Regime */}
      <div
        data-no-print="true"
        className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-3 space-y-3"
      >
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label
              htmlFor="dre-from-ym"
              className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
            >
              Mês inicial
            </label>
            <input
              id="dre-from-ym"
              type="month"
              value={fromYearMonth}
              onChange={(e) => setFromYearMonth(e.target.value || nowYm)}
              className="ledger-input h-8 text-[12px] font-mono-ledger"
            />
          </div>

          <div>
            <label
              htmlFor="dre-to-ym"
              className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
            >
              Mês final
            </label>
            <input
              id="dre-to-ym"
              type="month"
              value={toYearMonth}
              onChange={(e) => setToYearMonth(e.target.value || nowYm)}
              className="ledger-input h-8 text-[12px] font-mono-ledger"
            />
          </div>

          <div>
            <span className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1">
              Visão
            </span>
            <div className="inline-flex rounded-[var(--radius-xs)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] p-0.5">
              <button
                type="button"
                onClick={() => setGranularity("MONTHLY")}
                className={`px-2.5 py-1 text-[12px] font-medium rounded-[3px] cursor-pointer ${
                  granularity === "MONTHLY"
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                Mensal
              </button>
              <button
                type="button"
                onClick={() => setGranularity("TOTAL")}
                className={`px-2.5 py-1 text-[12px] font-medium rounded-[3px] cursor-pointer ${
                  granularity === "TOTAL"
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                Consolidado
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="dre-ctx"
              className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
            >
              Perfil
            </label>
            <select
              id="dre-ctx"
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
                htmlFor="dre-cc"
                className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
              >
                Centro de custo
              </label>
              <select
                id="dre-cc"
                value={costCenterId}
                onChange={(e) => setCostCenterId(e.target.value)}
                className="ledger-input h-8 text-[12px] min-w-[155px]"
              >
                <option value="">Todos os centros</option>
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
              htmlFor="dre-cur"
              className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
            >
              Moeda
            </label>
            <select
              id="dre-cur"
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
        </div>

        <div className="pt-2 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
          {/* Switch Regime PD-03 */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
              Regime de apuração:
            </span>
            <div
              role="radiogroup"
              aria-label="Regime de apuração do DRE"
              className="inline-flex rounded-[var(--radius-xs)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] p-0.5"
            >
              <button
                type="button"
                role="radio"
                aria-checked={mode === "EFFECTIVE_COMPETENCE"}
                onClick={() => setMode("EFFECTIVE_COMPETENCE")}
                className={`px-3 py-1 text-[12px] font-medium rounded-[3px] cursor-pointer ${
                  mode === "EFFECTIVE_COMPETENCE"
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                Contas do mês (pagas + a pagar)
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={mode === "SETTLED_ONLY"}
                onClick={() => setMode("SETTLED_ONLY")}
                className={`px-3 py-1 text-[12px] font-medium rounded-[3px] cursor-pointer ${
                  mode === "SETTLED_ONLY"
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                Somente pago / recebido
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[12px]">
            <label className="inline-flex items-center gap-1.5 text-[var(--text-secondary)] cursor-pointer">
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
              <span>Comparar a câmbio constante de hoje</span>
            </label>

            <label className="inline-flex items-center gap-1.5 text-[var(--text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={showBudget}
                onChange={(e) => setShowBudget(e.target.checked)}
                className="accent-[var(--accent-primary)]"
              />
              <span>Comparar com Orçado</span>
            </label>
          </div>
        </div>
      </div>

      {readableContexts.length === 0 ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)]">
          <EmptyState
            icon={<Lock className="w-5 h-5" aria-hidden="true" />}
            title="Sem permissão para visualizar o DRE"
            description="Solicite ao proprietário permissão de leitura de relatórios para acessar este demonstrativo."
          />
        </div>
      ) : loading && !dre ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-8 text-center text-[13px] text-[var(--text-muted)]">
          Montando DRE Gerencial...
        </div>
      ) : dre ? (
        <div className="space-y-4">
          <MissingFxBanner
            missingRates={dre.missingExchangeRates}
            warnings={dre.warnings}
            targetCurrencyCode={dre.currencyCode}
          />
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-hairline)] text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                  <th className="py-2.5 px-4 sticky left-0 bg-[var(--bg-surface-subtle)] z-10 min-w-[260px]">
                    Linha Gerencial / Categoria
                  </th>
                  {dre.granularity === "MONTHLY" &&
                    dre.months.map((m) => (
                      <th key={m} className="py-2.5 px-3 text-right whitespace-nowrap">
                        {formatYearMonthShortPT(m)}
                      </th>
                    ))}
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    Total
                  </th>
                  {showBudget && (
                    <>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">
                        Orçado
                      </th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">
                        Desvio
                      </th>
                    </>
                  )}
                </tr>
              </thead>

              <tbody className="divide-y divide-[var(--border-hairline)]">
                {dre.lines.map((line) => {
                  const hasCategories = line.categories.length > 0;
                  const isExpanded = Boolean(expandedLines[line.key]);
                  const isSubtotal = line.isSubtotal;
                  const canDrillLine = !isComputedSummaryLine(line);

                  return (
                    <Fragment key={line.key}>
                      <tr
                        className={
                          isSubtotal
                            ? "bg-[var(--bg-surface-subtle)] border-t border-[var(--border-strong)] font-semibold"
                            : "hover:bg-[var(--bg-surface-subtle)]"
                        }
                      >
                        <td
                          className={`py-2.5 px-4 sticky left-0 z-10 ${
                            isSubtotal
                              ? "bg-[var(--bg-surface-subtle)] text-[var(--text-primary)]"
                              : "bg-[var(--bg-surface)] text-[var(--text-primary)]"
                          }`}
                          style={{
                            paddingLeft: `${16 + (line.level - 1) * 16}px`,
                          }}
                        >
                          <div className="flex items-center gap-1.5">
                            {hasCategories ? (
                              <button
                                type="button"
                                onClick={() => toggleLine(line.key)}
                                aria-expanded={isExpanded}
                                aria-label={`Expandir ${line.label}`}
                                className="p-0.5 rounded hover:bg-[var(--bg-surface-active)] cursor-pointer text-[var(--text-secondary)]"
                              >
                                {isExpanded
                                  ? <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                                  : <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />}
                              </button>
                            ) : (
                              <span className="w-4 inline-block" />
                            )}
                            <span>{line.label}</span>
                          </div>
                        </td>

                        {dre.granularity === "MONTHLY" &&
                          dre.months.map((m) => {
                            const amount = line.monthlyAmountsMinor[m] ?? 0;
                            return (
                              <td
                                key={m}
                                className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap"
                              >
                                {canDrillLine ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void openDrillDown({
                                        label: line.label,
                                        yearMonth: m,
                                        dreLine: line.key,
                                      })}
                                    className={`inline-flex items-center gap-1 hover:underline decoration-dotted cursor-pointer ${
                                      amount < 0
                                        ? "text-[var(--semantic-expense)]"
                                        : amount > 0 && line.key === "GROSS_REVENUE"
                                        ? "text-[var(--semantic-income)]"
                                        : "text-[var(--text-primary)]"
                                    }`}
                                  >
                                    <span>
                                      {formatMinor(amount, dre.currencyCode)}
                                    </span>
                                  </button>
                                ) : (
                                  <span
                                    className={
                                      amount < 0
                                        ? "text-[var(--semantic-expense)]"
                                        : amount > 0
                                        ? "text-[var(--semantic-income)]"
                                        : "text-[var(--text-primary)]"
                                    }
                                  >
                                    {formatMinor(amount, dre.currencyCode)}
                                  </span>
                                )}
                              </td>
                            );
                          })}

                        <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                          {canDrillLine ? (
                            <button
                              type="button"
                              onClick={() =>
                                void openDrillDown({
                                  label: line.label,
                                  dreLine: line.key,
                                })}
                              title="Clique para auditar os lançamentos desta linha"
                              className={`inline-flex items-center gap-1 font-semibold hover:underline decoration-dotted cursor-pointer ${
                                line.totalMinor < 0
                                  ? "text-[var(--semantic-expense)]"
                                  : line.totalMinor > 0
                                  ? "text-[var(--semantic-income)]"
                                  : "text-[var(--text-primary)]"
                              }`}
                            >
                              <span>
                                {formatMinor(line.totalMinor, dre.currencyCode)}
                              </span>
                              <Search className="w-3 h-3 opacity-60" aria-hidden="true" />
                            </button>
                          ) : (
                            <span
                              className={`font-semibold ${
                                line.totalMinor < 0
                                  ? "text-[var(--semantic-expense)]"
                                  : line.totalMinor > 0
                                  ? "text-[var(--semantic-income)]"
                                  : "text-[var(--text-primary)]"
                              }`}
                            >
                              {formatMinor(line.totalMinor, dre.currencyCode)}
                            </span>
                          )}
                        </td>

                        {showBudget && (
                          <>
                            <td className="py-2.5 px-3 text-right tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
                              {formatMinor(
                                line.budgetTotalMinor,
                                dre.currencyCode,
                              )}
                            </td>
                            <td className="py-2.5 px-4 text-right tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
                              {formatMinor(line.varianceMinor, dre.currencyCode, {
                                signed: true,
                              })}
                            </td>
                          </>
                        )}
                      </tr>

                      {/* Categorias dentro do bloco */}
                      {hasCategories &&
                        isExpanded &&
                        line.categories.map((cat) => (
                          <Fragment key={cat.categoryId ?? `${line.key}-${cat.categoryName}`}>
                            <tr className="hover:bg-[var(--bg-surface-subtle)] text-[12px]">
                              <td
                                className="py-2 px-4 sticky left-0 z-10 bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                                style={{
                                  paddingLeft: `${36 + (line.level - 1) * 16}px`,
                                }}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-medium text-[var(--text-primary)]">
                                    {cat.categoryName}
                                  </span>
                                  <span className="text-[10px] text-[var(--text-muted)]">
                                    {humanizeDreClassification(
                                      cat.dreClassification,
                                    )}
                                  </span>
                                </div>
                              </td>

                              {dre.granularity === "MONTHLY" &&
                                dre.months.map((m) => (
                                  <td
                                    key={m}
                                    className="py-2 px-3 text-right tabular-nums whitespace-nowrap"
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void openDrillDown({
                                          label: cat.categoryName,
                                          yearMonth: m,
                                          dreLine: line.key,
                                          categoryId: cat.categoryId ?? undefined,
                                        })}
                                      className="hover:underline decoration-dotted cursor-pointer text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                    >
                                      {formatMinor(
                                        cat.monthlyAmountsMinor[m] ?? 0,
                                        dre.currencyCode,
                                      )}
                                    </button>
                                  </td>
                                ))}

                              <td className="py-2 px-3 text-right tabular-nums font-medium whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void openDrillDown({
                                      label: cat.categoryName,
                                      dreLine: line.key,
                                      categoryId: cat.categoryId ?? undefined,
                                    })}
                                  className="inline-flex items-center gap-1 hover:underline decoration-dotted cursor-pointer text-[var(--text-primary)]"
                                >
                                  <span>
                                    {formatMinor(
                                      cat.totalMinor,
                                      dre.currencyCode,
                                    )}
                                  </span>
                                </button>
                              </td>

                              {showBudget && (
                                <>
                                  <td className="py-2 px-3 text-right tabular-nums text-[var(--text-muted)] whitespace-nowrap">
                                    {formatMinor(
                                      cat.budgetTotalMinor,
                                      dre.currencyCode,
                                    )}
                                  </td>
                                  <td className="py-2 px-4 text-right tabular-nums text-[var(--text-muted)] whitespace-nowrap">
                                    {formatMinor(
                                      cat.varianceMinor,
                                      dre.currencyCode,
                                      { signed: true },
                                    )}
                                  </td>
                                </>
                              )}
                            </tr>

                            {cat.subcategories.map((sub) => (
                              <tr
                                key={`${cat.categoryId ?? cat.categoryName}-${sub.subcategoryId ?? "none"}`}
                                className="text-[11px] text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)]"
                              >
                                <td
                                  className="py-1.5 px-4 sticky left-0 z-10 bg-[var(--bg-surface)]"
                                  style={{
                                    paddingLeft: `${52 + (line.level - 1) * 16}px`,
                                  }}
                                >
                                  ↳ {sub.subcategoryName}
                                </td>
                                {dre.granularity === "MONTHLY" &&
                                  dre.months.map((m) => (
                                    <td
                                      key={m}
                                      className="py-1.5 px-3 text-right tabular-nums"
                                    >
                                      {formatMinor(
                                        sub.monthlyAmountsMinor[m] ?? 0,
                                        dre.currencyCode,
                                      )}
                                    </td>
                                  ))}
                                <td className="py-1.5 px-3 text-right tabular-nums">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void openDrillDown({
                                        label: `${cat.categoryName} / ${sub.subcategoryName}`,
                                        dreLine: line.key,
                                        categoryId: cat.categoryId ?? undefined,
                                        subcategoryId:
                                          sub.subcategoryId ?? undefined,
                                      })}
                                    className="hover:underline cursor-pointer"
                                  >
                                    {formatMinor(
                                      sub.totalMinor,
                                      dre.currencyCode,
                                    )}
                                  </button>
                                </td>
                                {showBudget && (
                                  <>
                                    <td className="py-1.5 px-3 text-right">—</td>
                                    <td className="py-1.5 px-4 text-right">—</td>
                                  </>
                                )}
                              </tr>
                            ))}
                          </Fragment>
                        ))}
                    </Fragment>
                  );
                })}

                {/* Margem Líquida */}
                <tr className="bg-[var(--bg-surface-subtle)] border-t border-[var(--border-strong)] font-semibold">
                  <td className="py-2.5 px-4 sticky left-0 z-10 bg-[var(--bg-surface-subtle)] text-[var(--text-primary)]">
                    Margem Líquida (%)
                  </td>
                  {dre.granularity === "MONTHLY" &&
                    dre.months.map((m) => (
                      <td
                        key={m}
                        className="py-2.5 px-3 text-right tabular-nums text-[var(--text-secondary)]"
                      >
                        {formatBpsPercent(dre.monthlyMarginsBps[m] ?? null)}
                      </td>
                    ))}
                  <td className="py-2.5 px-3 text-right tabular-nums text-[var(--text-primary)]">
                    {formatBpsPercent(dre.netMarginBps)}
                  </td>
                  {showBudget && (
                    <>
                      <td className="py-2.5 px-3 text-right text-[var(--text-muted)]">
                        —
                      </td>
                      <td className="py-2.5 px-4 text-right text-[var(--text-muted)]">
                        —
                      </td>
                    </>
                  )}
                </tr>
              </tbody>
            </table>
          </div>

          <div className="px-4 py-2.5 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--text-secondary)]">
            <div className="flex items-center gap-2">
              <NeutralDreBadge />
              <span>
                Transferências entre contas, valores guardados em reservas e
                pagamento de faturas antigas não entram como despesa dupla no
                DRE. Clique em qualquer valor para ver os lançamentos.
              </span>
            </div>
            {dre.appliedRates.length > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                <Info className="w-3.5 h-3.5" aria-hidden="true" />
                {dre.appliedRates.length} conversão(ões) cambial(is) aplicada(s)
              </span>
            )}
          </div>
        </div>
        </div>
      ) : null}

      <DreDrillDownDrawer
        open={drillOpen}
        title={drillTitle}
        subtitle={drillSubtitle}
        loading={drillLoading}
        data={drillData}
        errorMessage={drillError}
        lastQuery={lastDrillQuery}
        onClose={() => setDrillOpen(false)}
      />
    </div>
  );
}

import { useCallback, useEffect, useMemo, useState } from "react";
import { Lock } from "lucide-react";
import { CurrencyRegistry } from "@finance/money";
import type {
  CostCenterDto,
  ExecutiveDashboardDto,
  IndexedExpenseDivergenceDto,
  ProactiveAlertDto,
} from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { useRouter } from "@/app/router.tsx";
import {
  costCentersApi,
  indexedExpensesApi,
  reportingApi,
} from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  formatBpsPercent,
  formatCivilDateBR,
  formatMinor,
  monthBoundsFromYearMonth,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { MissingFxBanner } from "@/shared/ui/MissingFxBanner.tsx";
import { IndexedDivergenceBanner } from "@/features/planning/IndexedDivergenceBanner.tsx";
import { BudgetAlertsPanel } from "./BudgetAlertsPanel.tsx";
import { CategoryDonutChart } from "./CategoryDonutChart.tsx";
import { CostCenterBarChart } from "./CostCenterBarChart.tsx";
import { EvolutionBarLineChart } from "./EvolutionBarLineChart.tsx";
import { ReportExportActions } from "./ReportExportActions.tsx";
import { ReportingSubnav } from "./ReportingSubnav.tsx";
import { currentYearMonth, shiftYearMonth } from "./reportingHelpers.ts";

const FALLBACK_CURRENCIES = CurrencyRegistry.list(true);

type DashboardPreset = "THIS_MONTH" | "LAST_3_MONTHS" | "CURRENT_YEAR" | "CUSTOM";

function countInclusiveMonths(fromIso: string, toIso: string): number {
  const [fy, fm] = fromIso.split("-").map(Number);
  const [ty, tm] = toIso.split("-").map(Number);
  if (
    !Number.isInteger(fy) ||
    !Number.isInteger(fm) ||
    !Number.isInteger(ty) ||
    !Number.isInteger(tm)
  ) {
    return 1;
  }
  return Math.max(1, ty * 12 + tm - (fy * 12 + fm) + 1);
}

export function ExecutiveDashboardPage() {
  const { activeOrganization, hasPermission } = useAuth();
  const {
    contexts,
    activeContext,
    currencies,
    dataRevision,
    setSelectedContextId,
    refreshWorkspace,
    notifyDataChanged,
  } = useFinanceWorkspace();
  const { pushToast } = useToast();
  const { navigate } = useRouter();

  const readableContexts = useMemo(
    () => contexts.filter((c) => hasPermission(c.id, "report:read")),
    [contexts, hasPermission],
  );

  const [selectedCtxIds, setSelectedCtxIds] = useState<string[]>([]);
  const [preset, setPreset] = useState<DashboardPreset>("THIS_MONTH");

  const defaultYm = currentYearMonth(activeOrganization?.defaultTimezone);
  const defaultMonthBounds = useMemo(() => {
    const [y, m] = defaultYm.split("-").map(Number);
    return monthBoundsFromYearMonth(y || 2026, m || 11);
  }, [defaultYm]);

  const [fromDate, setFromDate] = useState(defaultMonthBounds.from);
  const [toDate, setToDate] = useState(defaultMonthBounds.to);
  const [targetCurrency, setTargetCurrency] = useState(
    activeContext?.defaultCurrencyCode ??
      activeOrganization?.baseCurrencyCode ??
      "BRL",
  );
  const [costCenterId, setCostCenterId] = useState("");
  const [costCenters, setCostCenters] = useState<CostCenterDto[]>([]);
  const [distributionKind, setDistributionKind] = useState<"EXPENSE" | "INCOME">(
    "EXPENSE",
  );
  const [dashboard, setDashboard] = useState<ExecutiveDashboardDto | null>(null);
  const [openDivergences, setOpenDivergences] = useState<
    IndexedExpenseDivergenceDto[]
  >([]);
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

  function applyPreset(nextPreset: DashboardPreset) {
    setPreset(nextPreset);
    const today = todayCivilDate(activeOrganization?.defaultTimezone);
    const ym = today.slice(0, 7);
    const [y, m] = ym.split("-").map(Number);
    if (nextPreset === "THIS_MONTH") {
      const b = monthBoundsFromYearMonth(y, m);
      setFromDate(b.from);
      setToDate(b.to);
    } else if (nextPreset === "LAST_3_MONTHS") {
      const startYm = shiftYearMonth(ym, -2);
      const [sy, sm] = startYm.split("-").map(Number);
      setFromDate(monthBoundsFromYearMonth(sy, sm).from);
      setToDate(monthBoundsFromYearMonth(y, m).to);
    } else if (nextPreset === "CURRENT_YEAR") {
      setFromDate(`${y}-01-01`);
      setToDate(`${y}-12-31`);
    }
  }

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

  const loadDashboard = useCallback(async () => {
    if (selectedCtxIds.length === 0) {
      setDashboard(null);
      setOpenDivergences([]);
      return;
    }
    setLoading(true);
    try {
      const [res, divLists] = await Promise.all([
        reportingApi.getDashboard({
          contextIds: selectedCtxIds.join(","),
          from: fromDate,
          to: toDate,
          targetCurrency,
          costCenterId: costCenterId || undefined,
        }),
        Promise.all(
          selectedCtxIds.map((ctxId) =>
            indexedExpensesApi
              .listDivergences(ctxId, { status: "OPEN" })
              .then((r) => (Array.isArray(r.data) ? r.data : []))
              .catch(() => [] as IndexedExpenseDivergenceDto[])
          ),
        ),
      ]);
      setDashboard(res.data);
      setOpenDivergences(
        divLists.flat().filter((d) => d.status === "OPEN"),
      );
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setLoading(false);
    }
  }, [selectedCtxIds, fromDate, toDate, targetCurrency, costCenterId, pushToast]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard, dataRevision]);

  function handleInspectAlert(alert: ProactiveAlertDto) {
    if (alert.code === "NEGATIVE_CASH_RISK") {
      navigate("/reports/cash-flow");
    } else if (
      alert.code === "INVOICE_DUE_SOON" ||
      alert.code === "INVOICE_OVERDUE"
    ) {
      navigate("/cards");
    } else if (
      alert.code === "UNCOVERED_RESERVE_ACCOUNT" ||
      alert.code === "UNCOVERED_RESERVE_CONTEXT"
    ) {
      navigate("/reserves");
    } else if (
      alert.code === "BUDGET_WARNING_85" ||
      alert.code === "BUDGET_EXCEEDED_100"
    ) {
      navigate("/reports/dre");
    } else if (
      alert.code === "INDEXED_EXPENSE_POST_PAYMENT_DIVERGENCE" ||
      alert.code === "INDEXED_EXPENSE_DIVERGENCE"
    ) {
      const bannerEl = document.getElementById("indexed-divergence-banner");
      if (bannerEl && openDivergences.length > 0) {
        bannerEl.scrollIntoView({ behavior: "auto", block: "nearest" });
      } else {
        if (alert.contextId) setSelectedContextId(alert.contextId);
        navigate("/ledger");
      }
    } else {
      navigate("/ledger");
    }
  }

  const availableCurrencies = currencies.length > 0
    ? currencies
    : FALLBACK_CURRENCIES;

  return (
    <div className="space-y-4">
      <ReportingSubnav />

      <div
        data-no-print="true"
        className="flex flex-wrap items-center justify-between gap-3"
      >
        <div>
          <h1 className="text-[20px] leading-7 font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Dashboard Executivo
          </h1>
          <p className="text-[13px] text-[var(--text-secondary)]">
            Visão integrada de resultado, liquidez real, distribuição de gastos e alertas preventivos.
          </p>
        </div>

        <ReportExportActions
          reportType="DRE"
          contextIds={selectedCtxIds}
          csvLabel="Exportar DRE (CSV)"
          pdfLabel="Imprimir DRE / PDF"
          filters={{
            contextIds: selectedCtxIds,
            fromYearMonth: fromDate.slice(0, 7),
            toYearMonth: toDate.slice(0, 7),
            targetCurrency,
            costCenterId: costCenterId || undefined,
          }}
        />
      </div>

      {/* Filtros Executivos */}
      <div
        data-no-print="true"
        className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-3 flex flex-wrap items-end gap-3"
      >
        <div>
          <span className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1">
            Período
          </span>
          <div className="inline-flex rounded-[var(--radius-xs)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] p-0.5">
            {(
              [
                ["THIS_MONTH", "Este mês"],
                ["LAST_3_MONTHS", "3 meses"],
                ["CURRENT_YEAR", "Ano atual"],
                ["CUSTOM", "Personalizado"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                className={`px-2.5 py-1 text-[12px] font-medium rounded-[3px] cursor-pointer ${
                  preset === key
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {preset === "CUSTOM" && (
          <>
            <div>
              <label
                htmlFor="dash-from"
                className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
              >
                De
              </label>
              <input
                id="dash-from"
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="ledger-input h-8 text-[12px] font-mono-ledger"
              />
            </div>
            <div>
              <label
                htmlFor="dash-to"
                className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
              >
                Até
              </label>
              <input
                id="dash-to"
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="ledger-input h-8 text-[12px] font-mono-ledger"
              />
            </div>
          </>
        )}

        <div>
          <label
            htmlFor="dash-ctx"
            className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
          >
            Contexto
          </label>
          <select
            id="dash-ctx"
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
            className="ledger-input h-8 text-[12px] min-w-[170px]"
          >
            {readableContexts.length > 1 && (
              <option value="ALL_READABLE">
                Todos os autorizados ({readableContexts.length})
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
              htmlFor="dash-cc"
              className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
            >
              Centro de custo
            </label>
            <select
              id="dash-cc"
              value={costCenterId}
              onChange={(e) => setCostCenterId(e.target.value)}
              className="ledger-input h-8 text-[12px] min-w-[160px]"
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
            htmlFor="dash-cur"
            className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
          >
            Moeda
          </label>
          <select
            id="dash-cur"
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

      {readableContexts.length === 0 ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)]">
          <EmptyState
            icon={<Lock className="w-5 h-5" aria-hidden="true" />}
            title="Sem permissão para visualizar relatórios"
            description="Seu perfil atual não possui autorização de leitura de relatórios nos contextos desta organização."
          />
        </div>
      ) : loading && !dashboard ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-8 text-center text-[13px] text-[var(--text-muted)]">
          Calculando indicadores executivos...
        </div>
      ) : dashboard ? (
        <>
          <MissingFxBanner
            missingRates={dashboard.missingExchangeRates}
            warnings={dashboard.warnings}
            targetCurrencyCode={dashboard.currencyCode}
          />

          <div id="indexed-divergence-banner" data-no-print="true">
            <IndexedDivergenceBanner
              divergences={openDivergences}
              canCreateEntry={openDivergences.some((d) =>
                hasPermission(d.contextId, "entry:create")
              )}
              canUpdateEntry={openDivergences.some((d) =>
                hasPermission(d.contextId, "entry:update")
              )}
              onResolved={(_, resolved) => {
                setOpenDivergences((prev) =>
                  prev.filter((d) => d.id !== resolved.id)
                );
                void refreshWorkspace();
                notifyDataChanged();
              }}
              onInspectExpense={(_, ctxId) => {
                setSelectedContextId(ctxId);
                navigate("/ledger");
              }}
            />
          </div>

          {/* 4 KPIs Executivos */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                Receita Líquida
              </div>
              <div className="mt-1 text-[22px] font-semibold tracking-[-0.02em] tabular-nums text-[var(--semantic-income)]">
                {formatMinor(
                  dashboard.kpis.netRevenueMinor,
                  dashboard.currencyCode,
                )}
              </div>
              <div className="mt-1 text-[12px] text-[var(--text-secondary)] tabular-nums">
                {dashboard.kpis.revenueDeltaPercentBps !== null
                  ? `${formatBpsPercent(dashboard.kpis.revenueDeltaPercentBps)} vs. período anterior`
                  : `${formatCivilDateBR(dashboard.from)} a ${formatCivilDateBR(dashboard.to)}`}
              </div>
            </div>

            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                Despesas Totais
              </div>
              <div className="mt-1 text-[22px] font-semibold tracking-[-0.02em] tabular-nums text-[var(--semantic-expense)]">
                {formatMinor(
                  dashboard.kpis.totalExpensesMinor,
                  dashboard.currencyCode,
                )}
              </div>
              <div className="mt-1 text-[12px] text-[var(--text-secondary)] tabular-nums">
                {dashboard.kpis.expenseDeltaPercentBps !== null
                  ? `${formatBpsPercent(dashboard.kpis.expenseDeltaPercentBps)} vs. período anterior`
                  : "Inclui despesas operacionais e encargos"}
              </div>
            </div>

            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                Resultado Operacional
              </div>
              <div
                className={`mt-1 text-[22px] font-semibold tracking-[-0.02em] tabular-nums ${
                  dashboard.kpis.netOperationalResultMinor >= 0
                    ? "text-[var(--semantic-income)]"
                    : "text-[var(--semantic-expense)]"
                }`}
              >
                {formatMinor(
                  dashboard.kpis.netOperationalResultMinor,
                  dashboard.currencyCode,
                  { signed: true },
                )}
              </div>
              <div className="mt-1 text-[12px] text-[var(--text-secondary)] tabular-nums">
                Margem líquida: {formatBpsPercent(dashboard.kpis.netMarginBps)}
              </div>
            </div>

            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                Saldo Livre Atual
              </div>
              <div className="mt-1 text-[22px] font-semibold tracking-[-0.02em] tabular-nums text-[var(--accent-primary)]">
                {formatMinor(
                  dashboard.balances.freeBalanceMinor,
                  dashboard.currencyCode,
                )}
              </div>
              <div className="mt-1 text-[12px] text-[var(--text-secondary)] tabular-nums">
                Bancário: {formatMinor(dashboard.balances.bankBalanceMinor, dashboard.currencyCode)}
              </div>
            </div>
          </div>

          {/* Evolução Temporal + Radar de Atenção */}
          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] gap-4">
            <EvolutionBarLineChart
              points={dashboard.evolution}
              currencyCode={dashboard.currencyCode}
            />
            <BudgetAlertsPanel
              alerts={dashboard.alerts}
              onInspectAlert={handleInspectAlert}
            />
          </div>

          {/* Distribuição por Categoria e Centro de Custo */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="flex justify-end">
                <div className="inline-flex rounded-[var(--radius-xs)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setDistributionKind("EXPENSE")}
                    className={`px-2.5 py-1 rounded-[3px] font-medium cursor-pointer ${
                      distributionKind === "EXPENSE"
                        ? "bg-[var(--accent-primary-subtle)] text-[var(--accent-link)]"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    Despesas
                  </button>
                  <button
                    type="button"
                    onClick={() => setDistributionKind("INCOME")}
                    className={`px-2.5 py-1 rounded-[3px] font-medium cursor-pointer ${
                      distributionKind === "INCOME"
                        ? "bg-[var(--accent-primary-subtle)] text-[var(--accent-link)]"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    Receitas
                  </button>
                </div>
              </div>
              <CategoryDonutChart
                title={
                  distributionKind === "EXPENSE"
                    ? "Distribuição de Despesas por Categoria"
                    : "Composição de Receitas por Categoria"
                }
                subtitle="Participação percentual exata no período."
                slices={
                  distributionKind === "EXPENSE"
                    ? dashboard.expenseByCategory
                    : dashboard.incomeByCategory
                }
                currencyCode={dashboard.currencyCode}
                onSelectSlice={() => navigate("/reports/dre")}
              />
            </div>

            <CostCenterBarChart
              slices={dashboard.expenseByCostCenter}
              currencyCode={dashboard.currencyCode}
              costCenters={costCenters}
              monthsCount={countInclusiveMonths(dashboard.from, dashboard.to)}
              onManageCostCenters={() => navigate("/settings/cost-centers")}
              onSelectCostCenter={(id) => {
                if (id) setCostCenterId((prev) => (prev === id ? "" : id));
              }}
            />
          </div>
        </>
      ) : null}
    </div>
  );
}

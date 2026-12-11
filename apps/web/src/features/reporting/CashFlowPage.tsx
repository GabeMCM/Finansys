import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronRight, Lock } from "lucide-react";
import { CurrencyRegistry } from "@finance/money";
import type {
  CashFlowGroupBy,
  FxConsolidationMode,
  ProjectedCashFlowDayDto,
  ProjectedCashFlowDto,
  ProjectedCashFlowHorizon,
  RealizedCashFlowDto,
} from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { reportingApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  formatCivilDateBR,
  formatMinor,
  monthBoundsFromYearMonth,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import { NeutralDreBadge, ToneBadge } from "@/shared/ui/Badge.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { MissingFxBanner } from "@/shared/ui/MissingFxBanner.tsx";
import { CashFlowDualCurveChart } from "./CashFlowDualCurveChart.tsx";
import { ReportExportActions } from "./ReportExportActions.tsx";
import { ReportingSubnav } from "./ReportingSubnav.tsx";
import {
  currentYearMonth,
  humanizeCashFlowEventSource,
  shiftYearMonth,
} from "./reportingHelpers.ts";

const FALLBACK_CURRENCIES = CurrencyRegistry.list(true);
const HORIZONS: ProjectedCashFlowHorizon[] = [30, 60, 90, 180, 365];

export function CashFlowPage() {
  const { activeOrganization, hasPermission } = useAuth();
  const { contexts, activeContext, accountsByContext, currencies, dataRevision } =
    useFinanceWorkspace();
  const { pushToast } = useToast();

  const readableContexts = useMemo(
    () => contexts.filter((c) => hasPermission(c.id, "report:read")),
    [contexts, hasPermission],
  );

  const [viewMode, setViewMode] = useState<"PROJECTED" | "REALIZED">(
    "PROJECTED",
  );
  const [selectedCtxIds, setSelectedCtxIds] = useState<string[]>([]);
  const [targetCurrency, setTargetCurrency] = useState(
    activeContext?.defaultCurrencyCode ??
      activeOrganization?.baseCurrencyCode ??
      "BRL",
  );

  // Estado Projetado (30-365 dias)
  const [horizonDays, setHorizonDays] = useState<ProjectedCashFlowHorizon>(30);
  const [includeOverdueOnDayZero, setIncludeOverdueOnDayZero] = useState(true);
  const [includeReserveProjection, setIncludeReserveProjection] =
    useState(true);
  const [liquidAccountsOnly, setLiquidAccountsOnly] = useState(false);
  const [onlyEventDays, setOnlyEventDays] = useState(true);
  const [projected, setProjected] = useState<ProjectedCashFlowDto | null>(null);
  const [expandedDayDate, setExpandedDayDate] = useState<string | null>(null);

  // Estado Realizado
  const nowYm = currentYearMonth(activeOrganization?.defaultTimezone);
  const startBounds = useMemo(() => {
    const startYm = shiftYearMonth(nowYm, -2);
    const [sy, sm] = startYm.split("-").map(Number);
    return monthBoundsFromYearMonth(sy || 2026, sm || 9).from;
  }, [nowYm]);

  const [realizedFrom, setRealizedFrom] = useState(startBounds);
  const [realizedTo, setRealizedTo] = useState(
    todayCivilDate(activeOrganization?.defaultTimezone),
  );
  const [groupBy, setGroupBy] = useState<CashFlowGroupBy>("MONTH");
  const [fxMode, setFxMode] = useState<FxConsolidationMode>("HISTORICAL_PERIOD");
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [realized, setRealized] = useState<RealizedCashFlowDto | null>(null);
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

  const loadData = useCallback(async () => {
    if (selectedCtxIds.length === 0) {
      setProjected(null);
      setRealized(null);
      return;
    }
    setLoading(true);
    try {
      if (viewMode === "PROJECTED") {
        const res = await reportingApi.getProjectedCashFlow({
          contextIds: selectedCtxIds.join(","),
          horizonDays,
          includeOverdueOnDayZero,
          liquidAccountsOnly,
          includeReserveProjection,
          targetCurrency,
        });
        setProjected(res.data);
        const day0 = res.data.days.find((d) => d.dayOffset === 0);
        if (day0 && day0.events.length > 0) {
          setExpandedDayDate(day0.date);
        }
      } else {
        const res = await reportingApi.getRealizedCashFlow({
          contextIds: selectedCtxIds.join(","),
          accountIds: selectedAccountId || undefined,
          from: realizedFrom,
          to: realizedTo,
          groupBy,
          targetCurrency,
          fxMode,
        });
        setRealized(res.data);
      }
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
    viewMode,
    horizonDays,
    includeOverdueOnDayZero,
    liquidAccountsOnly,
    includeReserveProjection,
    targetCurrency,
    selectedAccountId,
    realizedFrom,
    realizedTo,
    groupBy,
    fxMode,
    pushToast,
  ]);

  useEffect(() => {
    void loadData();
  }, [loadData, dataRevision]);

  const contextAccounts = useMemo(() => {
    if (selectedCtxIds.length !== 1) return [];
    return (accountsByContext[selectedCtxIds[0]] ?? []).filter(
      (a) => a.status === "ACTIVE",
    );
  }, [accountsByContext, selectedCtxIds]);

  const availableCurrencies = currencies.length > 0
    ? currencies
    : FALLBACK_CURRENCIES;

  const visibleDays: ProjectedCashFlowDayDto[] = useMemo(() => {
    if (!projected) return [];
    if (!onlyEventDays) return projected.days;
    return projected.days.filter(
      (d) =>
        d.dayOffset === 0 ||
        d.events.length > 0 ||
        d.isNegativeBankBalance ||
        d.isUncoveredReserveRisk,
    );
  }, [projected, onlyEventDays]);

  return (
    <div className="space-y-4">
      <ReportingSubnav />

      <div
        data-no-print="true"
        className="flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <h1 className="text-[20px] leading-7 font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Fluxo de Caixa
            </h1>
            <p className="text-[13px] text-[var(--text-secondary)]">
              Acompanhamento do caixa realizado e projeção diária de 30 a 365 dias.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Modo do Fluxo de Caixa"
            className="inline-flex p-1 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "PROJECTED"}
              onClick={() => setViewMode("PROJECTED")}
              className={`px-3 py-1 text-[13px] font-medium rounded-[4px] cursor-pointer ${
                viewMode === "PROJECTED"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)]"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              Projetado (30 a 365 dias)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "REALIZED"}
              onClick={() => setViewMode("REALIZED")}
              className={`px-3 py-1 text-[13px] font-medium rounded-[4px] cursor-pointer ${
                viewMode === "REALIZED"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)]"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              Realizado
            </button>
          </div>
        </div>

        <ReportExportActions
          reportType={
            viewMode === "PROJECTED"
              ? "CASH_FLOW_PROJECTED"
              : "CASH_FLOW_REALIZED"
          }
          contextIds={selectedCtxIds}
          filters={
            viewMode === "PROJECTED"
              ? {
                contextIds: selectedCtxIds,
                horizonDays,
                includeOverdueOnDayZero,
                liquidAccountsOnly,
                includeReserveProjection,
                targetCurrency,
              }
              : {
                contextIds: selectedCtxIds,
                accountIds: selectedAccountId ? [selectedAccountId] : undefined,
                from: realizedFrom,
                to: realizedTo,
                groupBy,
                targetCurrency,
                fxMode,
              }
          }
        />
      </div>

      {/* Filtros */}
      <div
        data-no-print="true"
        className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-3 space-y-3"
      >
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label
              htmlFor="cf-ctx"
              className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
            >
              Perfil
            </label>
            <select
              id="cf-ctx"
              value={
                selectedCtxIds.length === 1 ? selectedCtxIds[0] : "ALL_READABLE"
              }
              onChange={(e) => {
                const val = e.target.value;
                setSelectedAccountId("");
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

          {viewMode === "PROJECTED" ? (
            <div>
              <span className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1">
                Horizonte de projeção
              </span>
              <div className="inline-flex rounded-[var(--radius-xs)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] p-0.5">
                {HORIZONS.map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => setHorizonDays(h)}
                    className={`px-2.5 py-1 text-[12px] font-medium tabular-nums rounded-[3px] cursor-pointer ${
                      horizonDays === h
                        ? "bg-[var(--bg-surface)] text-[var(--text-primary)]"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    {h}d
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div>
                <label
                  htmlFor="cf-real-from"
                  className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
                >
                  De
                </label>
                <input
                  id="cf-real-from"
                  type="date"
                  value={realizedFrom}
                  onChange={(e) => setRealizedFrom(e.target.value)}
                  className="ledger-input h-8 text-[12px] font-mono-ledger"
                />
              </div>
              <div>
                <label
                  htmlFor="cf-real-to"
                  className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
                >
                  Até
                </label>
                <input
                  id="cf-real-to"
                  type="date"
                  value={realizedTo}
                  onChange={(e) => setRealizedTo(e.target.value)}
                  className="ledger-input h-8 text-[12px] font-mono-ledger"
                />
              </div>
              <div>
                <label
                  htmlFor="cf-groupby"
                  className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
                >
                  Agrupamento
                </label>
                <select
                  id="cf-groupby"
                  value={groupBy}
                  onChange={(e) => setGroupBy(e.target.value as CashFlowGroupBy)}
                  className="ledger-input h-8 text-[12px]"
                >
                  <option value="DAY">Diário</option>
                  <option value="WEEK">Semanal</option>
                  <option value="MONTH">Mensal</option>
                </select>
              </div>
              {contextAccounts.length > 0 && (
                <div>
                  <label
                    htmlFor="cf-account"
                    className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
                  >
                    Conta bancária
                  </label>
                  <select
                    id="cf-account"
                    value={selectedAccountId}
                    onChange={(e) => setSelectedAccountId(e.target.value)}
                    className="ledger-input h-8 text-[12px]"
                  >
                    <option value="">Todas as contas</option>
                    {contextAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </>
          )}

          <div>
            <label
              htmlFor="cf-cur"
              className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
            >
              Moeda
            </label>
            <select
              id="cf-cur"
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

        {viewMode === "PROJECTED" && (
          <div className="pt-2 border-t border-[var(--border-hairline)] flex flex-wrap items-center gap-5 text-[12px] text-[var(--text-secondary)]">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeOverdueOnDayZero}
                onChange={(e) => setIncludeOverdueOnDayZero(e.target.checked)}
                className="accent-[var(--accent-primary)]"
              />
              <span>Descontar contas atrasadas já no saldo de hoje</span>
            </label>

            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeReserveProjection}
                onChange={(e) => setIncludeReserveProjection(e.target.checked)}
                className="accent-[var(--accent-primary)]"
              />
              <span>Exibir curva tracejada de Saldo Livre Projetado</span>
            </label>

            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={liquidAccountsOnly}
                onChange={(e) => setLiquidAccountsOnly(e.target.checked)}
                className="accent-[var(--accent-primary)]"
              />
              <span>Somente contas disponíveis na hora</span>
            </label>
          </div>
        )}

        {viewMode === "REALIZED" && (
          <div className="pt-2 border-t border-[var(--border-hairline)] flex items-center gap-4 text-[12px] text-[var(--text-secondary)]">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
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
              <span>Converter histórico a câmbio constante da data base</span>
            </label>
          </div>
        )}
      </div>

      {readableContexts.length === 0 ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)]">
          <EmptyState
            icon={<Lock className="w-5 h-5" aria-hidden="true" />}
            title="Sem permissão para visualizar Fluxo de Caixa"
            description="Peça autorização de leitura de relatórios ao proprietário da organização."
          />
        </div>
      ) : loading && !projected && !realized ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-8 text-center text-[13px] text-[var(--text-muted)]">
          Calculando fluxo de caixa...
        </div>
      ) : viewMode === "PROJECTED" && projected ? (
        <>
          <MissingFxBanner
            missingRates={projected.missingExchangeRates}
            warnings={projected.warnings}
            targetCurrencyCode={projected.currencyCode}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                Saldo Bancário Hoje (Dia 0)
              </div>
              <div className="mt-1 text-[20px] font-semibold tabular-nums text-[var(--text-primary)]">
                {formatMinor(
                  projected.startingBankBalanceMinor,
                  projected.currencyCode,
                )}
              </div>
              <div className="mt-1 text-[12px] text-[var(--text-secondary)] tabular-nums">
                Livre hoje:{" "}
                {formatMinor(
                  projected.startingFreeBalanceMinor,
                  projected.currencyCode,
                )}
              </div>
            </div>

            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                Menor Saldo Projetado
              </div>
              <div
                className={`mt-1 text-[20px] font-semibold tabular-nums ${
                  projected.negativeRisk.lowestBankBalanceMinor < 0
                    ? "text-[var(--semantic-expense)]"
                    : "text-[var(--semantic-income)]"
                }`}
              >
                {formatMinor(
                  projected.negativeRisk.lowestBankBalanceMinor,
                  projected.currencyCode,
                )}
              </div>
              <div className="mt-1 text-[12px] text-[var(--text-secondary)] tabular-nums">
                Em {formatCivilDateBR(projected.negativeRisk.lowestBankBalanceDate)}
              </div>
            </div>

            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                Ponto de Equilíbrio (Entradas Nec.)
              </div>
              <div className="mt-1 text-[20px] font-semibold tabular-nums text-[var(--text-primary)]">
                {formatMinor(
                  projected.breakEvenInflowsRequiredMinor,
                  projected.currencyCode,
                )}
              </div>
              <div className="mt-1 text-[12px] text-[var(--text-secondary)] tabular-nums">
                Saídas totais no horizonte:{" "}
                {formatMinor(
                  projected.totalProjectedOutflowsMinor,
                  projected.currencyCode,
                )}
              </div>
            </div>

            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                Dias em Caixa Negativo
              </div>
              <div
                className={`mt-1 text-[20px] font-semibold tabular-nums ${
                  projected.negativeRisk.negativeDaysCount > 0
                    ? "text-[var(--semantic-expense)]"
                    : "text-[var(--semantic-income)]"
                }`}
              >
                {projected.negativeRisk.negativeDaysCount}{" "}
                {projected.negativeRisk.negativeDaysCount === 1 ? "dia" : "dias"}
              </div>
              <div className="mt-1 text-[12px] text-[var(--text-secondary)] tabular-nums">
                {projected.negativeRisk.uncoveredReserveDaysCount > 0
                  ? `${projected.negativeRisk.uncoveredReserveDaysCount} dia(s) com reserva descoberta`
                  : `Saldo final (${projected.horizonDays}d): ${formatMinor(projected.endingProjectedBankBalanceMinor, projected.currencyCode)}`}
              </div>
            </div>
          </div>

          {(projected.negativeRisk.hasNegativeDays ||
            projected.negativeRisk.uncoveredReserveDaysCount > 0) && (
            <div
              role="status"
              className="rounded-[var(--radius-md)] border border-[var(--semantic-expense-border)] bg-[var(--semantic-expense-bg)] px-4 py-3 flex items-start gap-2.5 text-[13px] text-[var(--semantic-expense)]"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                {projected.negativeRisk.hasNegativeDays && (
                  <p className="font-medium">
                    Atenção: projeção aponta saldo bancário negativo em{" "}
                    {projected.negativeRisk.negativeDaysCount} dia(s), iniciando em{" "}
                    {formatCivilDateBR(projected.negativeRisk.firstNegativeDate)} (menor ponto de{" "}
                    {formatMinor(
                      projected.negativeRisk.lowestBankBalanceMinor,
                      projected.currencyCode,
                    )}
                    ).
                  </p>
                )}
                {projected.negativeRisk.uncoveredReserveDaysCount > 0 && (
                  <p className="text-[12px] mt-0.5">
                    Em {projected.negativeRisk.uncoveredReserveDaysCount} dia(s) a partir de{" "}
                    {formatCivilDateBR(
                      projected.negativeRisk.firstUncoveredReserveDate,
                    )}
                    , o saldo livre fica negativo indicando reserva temporariamente descoberta.
                  </p>
                )}
              </div>
            </div>
          )}

          <CashFlowDualCurveChart
            days={projected.days}
            currencyCode={projected.currencyCode}
            showFreeBalance={includeReserveProjection}
            onSelectDay={(day) => setExpandedDayDate(day.date)}
          />

          {/* Linha do Tempo Diária */}
          <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                  Agenda Diária Projetada
                </h2>
                <p className="text-[12px] text-[var(--text-secondary)]">
                  Faturas de cartão aparecem somente no vencimento pelo saldo restante (sem dupla contagem).
                </p>
              </div>
              <label className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyEventDays}
                  onChange={(e) => setOnlyEventDays(e.target.checked)}
                  className="accent-[var(--accent-primary)]"
                />
                <span>Somente dias com movimentação</span>
              </label>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-hairline)] text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                    <th className="py-2 px-4">Data</th>
                    <th className="py-2 px-3 text-right">Entradas</th>
                    <th className="py-2 px-3 text-right">Saídas</th>
                    <th className="py-2 px-3 text-right">Saldo Bancário</th>
                    {includeReserveProjection && (
                      <th className="py-2 px-4 text-right">Saldo Livre</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {visibleDays.map((day) => {
                    const isExpanded = expandedDayDate === day.date;
                    const hasOverdueDayZero = day.events.some(
                      (ev) => ev.isOverdueCarriedToDayZero,
                    );
                    return (
                      <Fragment key={day.date}>
                        <tr
                          className={`hover:bg-[var(--bg-surface-subtle)] ${
                            day.isNegativeBankBalance
                              ? "bg-[var(--semantic-expense-bg)]/40"
                              : ""
                          }`}
                        >
                          <td className="py-2.5 px-4">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedDayDate(
                                  isExpanded ? null : day.date,
                                )}
                              className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)] cursor-pointer"
                            >
                              {day.events.length > 0 ? (
                                isExpanded
                                  ? <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                                  : <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                              ) : (
                                <span className="w-3.5 inline-block" />
                              )}
                              <span className="tabular-nums">
                                {day.dayOffset === 0
                                  ? `Dia 0 (Hoje — ${formatCivilDateBR(day.date)})`
                                  : formatCivilDateBR(day.date)}
                              </span>
                              {hasOverdueDayZero && (
                                <ToneBadge tone="warning">
                                  Inclui atrasados
                                </ToneBadge>
                              )}
                              {day.isNegativeBankBalance && (
                                <ToneBadge tone="expense">
                                  Saldo negativo
                                </ToneBadge>
                              )}
                            </button>
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-[var(--semantic-income)]">
                            {day.inflowsMinor > 0
                              ? formatMinor(day.inflowsMinor, projected.currencyCode)
                              : "—"}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-[var(--semantic-expense)]">
                            {day.outflowsMinor > 0
                              ? formatMinor(
                                  -day.outflowsMinor,
                                  projected.currencyCode,
                                )
                              : "—"}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right tabular-nums font-semibold ${
                              day.isNegativeBankBalance
                                ? "text-[var(--semantic-expense)]"
                                : "text-[var(--text-primary)]"
                            }`}
                          >
                            {formatMinor(
                              day.projectedBankBalanceMinor,
                              projected.currencyCode,
                            )}
                          </td>
                          {includeReserveProjection && (
                            <td
                              className={`py-2.5 px-4 text-right tabular-nums ${
                                day.isUncoveredReserveRisk
                                  ? "text-[var(--semantic-warning)] font-semibold"
                                  : "text-[var(--text-secondary)]"
                              }`}
                            >
                              {formatMinor(
                                day.projectedFreeBalanceMinor,
                                projected.currencyCode,
                              )}
                            </td>
                          )}
                        </tr>

                        {isExpanded && day.events.length > 0 && (
                          <tr>
                            <td
                              colSpan={includeReserveProjection ? 5 : 4}
                              className="bg-[var(--bg-surface-subtle)] px-6 py-2.5"
                            >
                              <ul className="space-y-1.5 text-[12px]">
                                {day.events.map((ev, idx) => (
                                  <li
                                    key={`${ev.sourceId}-${idx}`}
                                    className="flex flex-wrap items-center justify-between gap-2"
                                  >
                                    <div className="flex flex-wrap items-center gap-2">
                                      <ToneBadge
                                        tone={
                                          ev.isOverdueCarriedToDayZero
                                            ? "expense"
                                            : ev.sourceType === "CREDIT_CARD_INVOICE"
                                            ? "accent"
                                            : "neutral"
                                        }
                                      >
                                        {ev.isOverdueCarriedToDayZero
                                          ? "Atrasado (Dia 0)"
                                          : humanizeCashFlowEventSource(
                                              ev.sourceType,
                                            )}
                                      </ToneBadge>
                                      <span className="font-medium text-[var(--text-primary)]">
                                        {ev.title}
                                      </span>
                                      <span className="text-[var(--text-muted)]">
                                        • {ev.contextName}
                                        {ev.categoryName
                                          ? ` (${ev.categoryName})`
                                          : ""}
                                      </span>
                                    </div>
                                    <span
                                      className={`tabular-nums font-semibold ${
                                        ev.direction === "IN"
                                          ? "text-[var(--semantic-income)]"
                                          : "text-[var(--semantic-expense)]"
                                      }`}
                                    >
                                      {ev.direction === "IN" ? "+" : "-"}
                                      {formatMinor(
                                        ev.convertedAmountMinor,
                                        projected.currencyCode,
                                      )}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : viewMode === "REALIZED" && realized ? (
        <>
          <MissingFxBanner
            missingRates={realized.missingExchangeRates}
            warnings={realized.warnings}
            targetCurrencyCode={realized.currencyCode}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                Saldo Inicial do Período
              </div>
              <div className="mt-1 text-[20px] font-semibold tabular-nums text-[var(--text-primary)]">
                {formatMinor(realized.openingBalanceMinor, realized.currencyCode)}
              </div>
            </div>
            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                Total de Entradas
              </div>
              <div className="mt-1 text-[20px] font-semibold tabular-nums text-[var(--semantic-income)]">
                {formatMinor(realized.totalInflowsMinor, realized.currencyCode)}
              </div>
            </div>
            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                Total de Saídas
              </div>
              <div className="mt-1 text-[20px] font-semibold tabular-nums text-[var(--semantic-expense)]">
                {formatMinor(realized.totalOutflowsMinor, realized.currencyCode)}
              </div>
            </div>
            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                Saldo Final Realizado
              </div>
              <div className="mt-1 text-[20px] font-semibold tabular-nums text-[var(--accent-primary)]">
                {formatMinor(realized.closingBalanceMinor, realized.currencyCode)}
              </div>
            </div>
          </div>

          {realized.eliminatedTransfersMinor > 0 && (
            <div className="bg-[var(--flow-neutral-bg)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <div className="flex items-center gap-2">
                <NeutralDreBadge />
                <span className="text-[var(--text-secondary)]">
                  Transferências entre contas/perfis selecionados eliminadas
                  automaticamente para não inflar entradas nem saídas.
                </span>
              </div>
              <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                {formatMinor(
                  realized.eliminatedTransfersMinor,
                  realized.currencyCode,
                )}
              </span>
            </div>
          )}

          <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-hairline)] text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                    <th className="py-2.5 px-4">Período</th>
                    <th className="py-2.5 px-3 text-right">Saldo Inicial</th>
                    <th className="py-2.5 px-3 text-right">Entradas</th>
                    <th className="py-2.5 px-3 text-right">Saídas</th>
                    <th className="py-2.5 px-3 text-right">Geração Líquida</th>
                    <th className="py-2.5 px-4 text-right">Saldo Final</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {realized.periods.map((p) => (
                    <tr
                      key={p.periodKey}
                      className="hover:bg-[var(--bg-surface-subtle)]"
                    >
                      <td className="py-2.5 px-4 font-medium text-[var(--text-primary)]">
                        {p.label}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-[var(--text-secondary)]">
                        {formatMinor(p.openingBalanceMinor, realized.currencyCode)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-[var(--semantic-income)]">
                        {formatMinor(p.inflowsMinor, realized.currencyCode)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-[var(--semantic-expense)]">
                        {formatMinor(p.outflowsMinor, realized.currencyCode)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right tabular-nums font-medium ${
                          p.netCashMinor >= 0
                            ? "text-[var(--semantic-income)]"
                            : "text-[var(--semantic-expense)]"
                        }`}
                      >
                        {formatMinor(p.netCashMinor, realized.currencyCode, {
                          signed: true,
                        })}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums font-semibold text-[var(--text-primary)]">
                        {formatMinor(p.closingBalanceMinor, realized.currencyCode)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

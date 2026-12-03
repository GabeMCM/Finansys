import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, ChevronDown, ChevronUp, Info, Lock } from "lucide-react";
import { CurrencyRegistry } from "@finance/money";
import type {
  ConsolidatedReportDto,
  FxConsolidationMode,
} from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { reportingApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  formatBpsPercent,
  formatCivilDateBR,
  formatMinor,
  formatRateBR,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import {
  ContextDot,
  NeutralDreBadge,
  ToneBadge,
} from "@/shared/ui/Badge.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { MissingFxBanner } from "@/shared/ui/MissingFxBanner.tsx";
import { ReportExportActions } from "./ReportExportActions.tsx";
import { ReportingSubnav } from "./ReportingSubnav.tsx";
import { currentYearMonth, humanizeFxMode } from "./reportingHelpers.ts";

const FALLBACK_CURRENCIES = CurrencyRegistry.list(true);

export function ConsolidatedAnalyticsPage() {
  const { activeOrganization, hasPermission } = useAuth();
  const { contexts, currencies, dataRevision } = useFinanceWorkspace();
  const { pushToast } = useToast();

  const readableContexts = useMemo(
    () => contexts.filter((c) => hasPermission(c.id, "report:read")),
    [contexts, hasPermission],
  );

  const nowYm = currentYearMonth(activeOrganization?.defaultTimezone);
  const [selectedCtxIds, setSelectedCtxIds] = useState<string[]>([]);
  const [fromYearMonth, setFromYearMonth] = useState(nowYm);
  const [toYearMonth, setToYearMonth] = useState(nowYm);
  const [asOfDate, setAsOfDate] = useState(
    todayCivilDate(activeOrganization?.defaultTimezone),
  );
  const [targetCurrency, setTargetCurrency] = useState(
    activeOrganization?.baseCurrencyCode ?? "BRL",
  );
  const [fxMode, setFxMode] = useState<FxConsolidationMode>("HISTORICAL_PERIOD");
  const [ratesOpen, setRatesOpen] = useState(false);

  const [report, setReport] = useState<ConsolidatedReportDto | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setSelectedCtxIds(readableContexts.map((c) => c.id));
  }, [readableContexts]);

  useEffect(() => {
    if (activeOrganization?.baseCurrencyCode) {
      setTargetCurrency(activeOrganization.baseCurrencyCode);
    }
  }, [activeOrganization?.baseCurrencyCode]);

  const loadConsolidated = useCallback(async () => {
    if (selectedCtxIds.length === 0) {
      setReport(null);
      return;
    }
    setLoading(true);
    try {
      const res = await reportingApi.getConsolidated({
        contextIds: selectedCtxIds.join(","),
        fromYearMonth,
        toYearMonth,
        asOfDate,
        targetCurrency,
        fxMode,
      });
      setReport(res.data);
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
    asOfDate,
    targetCurrency,
    fxMode,
    pushToast,
  ]);

  useEffect(() => {
    void loadConsolidated();
  }, [loadConsolidated, dataRevision]);

  function toggleContext(ctxId: string) {
    setSelectedCtxIds((prev) =>
      prev.includes(ctxId)
        ? prev.length > 1
          ? prev.filter((id) => id !== ctxId)
          : prev
        : [...prev, ctxId]
    );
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
            Consolidador Multi-Contexto
          </h1>
          <p className="text-[13px] text-[var(--text-secondary)]">
            Consolidação multimoeda auditável entre contextos autorizados com eliminação automática de transferências internas.
          </p>
        </div>

        <ReportExportActions
          reportType="CONSOLIDATED"
          contextIds={selectedCtxIds}
          filters={{
            contextIds: selectedCtxIds,
            fromYearMonth,
            toYearMonth,
            asOfDate,
            targetCurrency,
            fxMode,
          }}
        />
      </div>

      {/* Filtros Multi-Contexto e Câmbio */}
      <div
        data-no-print="true"
        className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-3.5 space-y-3"
      >
        {readableContexts.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mr-1">
              Contextos autorizados:
            </span>
            {readableContexts.map((ctx) => {
              const checked = selectedCtxIds.includes(ctx.id);
              return (
                <label
                  key={ctx.id}
                  className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-[var(--radius-sm)] border text-[12px] cursor-pointer ${
                    checked
                      ? "bg-[var(--accent-primary-subtle)] border-[var(--accent-primary)] text-[var(--text-primary)] font-medium"
                      : "bg-[var(--bg-surface-subtle)] border-[var(--border-hairline)] text-[var(--text-secondary)]"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleContext(ctx.id)}
                    className="sr-only"
                  />
                  <ContextDot contextType={ctx.contextType} />
                  <span>{ctx.name}</span>
                  <span className="font-mono-ledger text-[11px] text-[var(--text-muted)]">
                    {ctx.defaultCurrencyCode}
                  </span>
                </label>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label
              htmlFor="cons-rep-from"
              className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
            >
              Competência inicial
            </label>
            <input
              id="cons-rep-from"
              type="month"
              value={fromYearMonth}
              onChange={(e) => setFromYearMonth(e.target.value || nowYm)}
              className="ledger-input h-8 text-[12px] font-mono-ledger"
            />
          </div>

          <div>
            <label
              htmlFor="cons-rep-to"
              className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
            >
              Competência final
            </label>
            <input
              id="cons-rep-to"
              type="month"
              value={toYearMonth}
              onChange={(e) => setToYearMonth(e.target.value || nowYm)}
              className="ledger-input h-8 text-[12px] font-mono-ledger"
            />
          </div>

          <div>
            <label
              htmlFor="cons-rep-asof"
              className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
            >
              Data base de saldos
            </label>
            <input
              id="cons-rep-asof"
              type="date"
              value={asOfDate}
              onChange={(e) => setAsOfDate(e.target.value)}
              className="ledger-input h-8 text-[12px] font-mono-ledger"
            />
          </div>

          <div>
            <label
              htmlFor="cons-rep-cur"
              className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
            >
              Moeda alvo
            </label>
            <select
              id="cons-rep-cur"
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

          <div>
            <span className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1">
              Regime cambial
            </span>
            <div className="inline-flex rounded-[var(--radius-xs)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] p-0.5">
              <button
                type="button"
                onClick={() => setFxMode("HISTORICAL_PERIOD")}
                className={`px-2.5 py-1 text-[12px] font-medium rounded-[3px] cursor-pointer ${
                  fxMode === "HISTORICAL_PERIOD"
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                Histórico por período
              </button>
              <button
                type="button"
                onClick={() => setFxMode("CONSTANT_AS_OF")}
                className={`px-2.5 py-1 text-[12px] font-medium rounded-[3px] cursor-pointer ${
                  fxMode === "CONSTANT_AS_OF"
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                Constante em {formatCivilDateBR(asOfDate)}
              </button>
            </div>
          </div>

          {report && report.appliedRates.length > 0 && (
            <button
              type="button"
              onClick={() => setRatesOpen((v) => !v)}
              aria-expanded={ratesOpen}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer ml-auto"
            >
              <Info className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Cotações aplicadas ({report.appliedRates.length})</span>
              {ratesOpen
                ? <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                : <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />}
            </button>
          )}
        </div>

        {ratesOpen && report && report.appliedRates.length > 0 && (
          <div className="pt-2.5 border-t border-[var(--border-hairline)]">
            <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-2">
              Taxas de conversão utilizadas ({humanizeFxMode(report.fxMode)})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-[12px]">
              {report.appliedRates.map((rate, idx) => (
                <div
                  key={`${rate.fromCurrencyCode}-${rate.toCurrencyCode}-${rate.rateDate}-${idx}`}
                  className="rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-mono-ledger font-semibold text-[var(--text-primary)]">
                      1 {rate.fromCurrencyCode} = {formatRateBR(rate.rate, 4)}{" "}
                      {rate.toCurrencyCode}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Data: {formatCivilDateBR(rate.rateDate)} • Fonte:{" "}
                      {rate.source}
                    </div>
                  </div>
                  {rate.isFallbackHoliday && (
                    <ToneBadge tone="warning">Último pregão</ToneBadge>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {readableContexts.length === 0 ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)]">
          <EmptyState
            icon={<Lock className="w-5 h-5" aria-hidden="true" />}
            title="Sem contextos autorizados para consolidação"
            description="Seu perfil precisa de acesso de leitura de relatórios em ao menos um contexto para consolidar resultados."
          />
        </div>
      ) : loading && !report ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-8 text-center text-[13px] text-[var(--text-muted)]">
          Consolidando saldos e resultados entre os contextos...
        </div>
      ) : report ? (
        <>
          <MissingFxBanner
            missingRates={report.missingExchangeRates}
            warnings={report.warnings}
            targetCurrencyCode={report.targetCurrencyCode}
          />

          {/* Destaque obrigatório de Transferências Internas Eliminadas */}
          <div className="bg-[var(--flow-neutral-bg)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ArrowLeftRight
                className="w-4 h-4 text-[var(--flow-neutral)] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                    Transferências internas eliminadas:{" "}
                    <span className="tabular-nums">
                      {formatMinor(
                        report.eliminatedInternalTransfersMinor,
                        report.targetCurrencyCode,
                      )}
                    </span>
                  </span>
                  <NeutralDreBadge />
                </div>
                <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                  Movimentações entre os contextos selecionados foram compensadas automaticamente para evitar dupla contagem em receitas e despesas consolidadas.
                </p>
              </div>
            </div>
          </div>

          {/* 4 KPIs Consolidados */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                Saldo Bancário Consolidado
              </div>
              <div className="mt-1 text-[22px] font-semibold tabular-nums text-[var(--text-primary)]">
                {formatMinor(
                  report.totalBankBalanceMinor,
                  report.targetCurrencyCode,
                )}
              </div>
              <div className="mt-1 text-[12px] text-[var(--text-secondary)] tabular-nums">
                Saldo livre:{" "}
                {formatMinor(
                  report.totalFreeBalanceMinor,
                  report.targetCurrencyCode,
                )}
              </div>
            </div>

            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                Receitas Consolidadas
              </div>
              <div className="mt-1 text-[22px] font-semibold tabular-nums text-[var(--semantic-income)]">
                {formatMinor(
                  report.totalNetRevenueMinor,
                  report.targetCurrencyCode,
                )}
              </div>
              <div className="mt-1 text-[12px] text-[var(--text-secondary)]">
                Sem transferências internas
              </div>
            </div>

            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                Despesas Consolidadas
              </div>
              <div className="mt-1 text-[22px] font-semibold tabular-nums text-[var(--semantic-expense)]">
                {formatMinor(
                  report.totalExpensesMinor,
                  report.targetCurrencyCode,
                )}
              </div>
              <div className="mt-1 text-[12px] text-[var(--text-secondary)]">
                Convertido em {report.targetCurrencyCode}
              </div>
            </div>

            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                Resultado Consolidado
              </div>
              <div
                className={`mt-1 text-[22px] font-semibold tabular-nums ${
                  report.totalNetResultMinor >= 0
                    ? "text-[var(--semantic-income)]"
                    : "text-[var(--semantic-expense)]"
                }`}
              >
                {formatMinor(
                  report.totalNetResultMinor,
                  report.targetCurrencyCode,
                  { signed: true },
                )}
              </div>
              <div className="mt-1 text-[12px] text-[var(--text-secondary)] tabular-nums">
                Margem líquida: {formatBpsPercent(report.netMarginBps)}
              </div>
            </div>
          </div>

          {/* Breakdown por Contexto */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-hairline)]">
              <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                Composição por Contexto Financeiro
              </h2>
              <p className="text-[12px] text-[var(--text-secondary)]">
                Valores na moeda nativa de cada contexto comparados aos totais convertidos em {report.targetCurrencyCode}.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-hairline)] text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                    <th className="py-2.5 px-4">Contexto</th>
                    <th className="py-2.5 px-3">Moeda</th>
                    <th className="py-2.5 px-3 text-right">Saldo Orig.</th>
                    <th className="py-2.5 px-3 text-right">
                      Saldo ({report.targetCurrencyCode})
                    </th>
                    <th className="py-2.5 px-3 text-right">Receitas</th>
                    <th className="py-2.5 px-3 text-right">Despesas</th>
                    <th className="py-2.5 px-4 text-right">Resultado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {report.contexts.map((ctx) => {
                    const hasMissingRate =
                      ctx.originalCurrencyCode !== report.targetCurrencyCode &&
                      (report.missingExchangeRates ?? []).some(
                        (m) =>
                          m.fromCurrencyCode === ctx.originalCurrencyCode &&
                          m.toCurrencyCode === report.targetCurrencyCode &&
                          (!m.contextId || m.contextId === ctx.contextId),
                      );
                    const bankUnconverted =
                      hasMissingRate &&
                      ctx.bankBalanceConvertedMinor === 0 &&
                      ctx.bankBalanceOriginalMinor !== 0;

                    return (
                    <tr
                      key={ctx.contextId}
                      className="hover:bg-[var(--bg-surface-subtle)]"
                    >
                      <td className="py-2.5 px-4 font-medium text-[var(--text-primary)]">
                        <span className="inline-flex flex-wrap items-center gap-2">
                          <ContextDot contextType={ctx.contextType} />
                          <span>{ctx.contextName}</span>
                          {hasMissingRate && (
                            <ToneBadge tone="warning">
                              Aguardando cotação
                            </ToneBadge>
                          )}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono-ledger text-[12px] text-[var(--text-secondary)]">
                        {ctx.originalCurrencyCode}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-[var(--text-secondary)]">
                        {formatMinor(
                          ctx.bankBalanceOriginalMinor,
                          ctx.originalCurrencyCode,
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-medium text-[var(--text-primary)]">
                        {bankUnconverted ? (
                          <span className="text-[var(--semantic-warning)] font-normal text-[12px]">
                            Sem conversão ({formatMinor(ctx.bankBalanceOriginalMinor, ctx.originalCurrencyCode)})
                          </span>
                        ) : (
                          formatMinor(
                            ctx.bankBalanceConvertedMinor,
                            report.targetCurrencyCode,
                          )
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-[var(--semantic-income)]">
                        {formatMinor(
                          ctx.netRevenueConvertedMinor,
                          report.targetCurrencyCode,
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-[var(--semantic-expense)]">
                        {formatMinor(
                          ctx.totalExpensesConvertedMinor,
                          report.targetCurrencyCode,
                        )}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right tabular-nums font-semibold ${
                          ctx.netResultConvertedMinor >= 0
                            ? "text-[var(--semantic-income)]"
                            : "text-[var(--semantic-expense)]"
                        }`}
                      >
                        {formatMinor(
                          ctx.netResultConvertedMinor,
                          report.targetCurrencyCode,
                          { signed: true },
                        )}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* DRE Resumido Consolidado */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-hairline)]">
              <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                DRE Consolidado do Período
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-hairline)] text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                    <th className="py-2 px-4">Linha Gerencial</th>
                    <th className="py-2 px-4 text-right">
                      Total ({report.targetCurrencyCode})
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {report.dre.lines.map((line) => (
                    <tr
                      key={line.key}
                      className={
                        line.isSubtotal
                          ? "bg-[var(--bg-surface-subtle)] font-semibold"
                          : ""
                      }
                    >
                      <td
                        className="py-2 px-4 text-[var(--text-primary)]"
                        style={{ paddingLeft: `${16 + (line.level - 1) * 16}px` }}
                      >
                        {line.label}
                      </td>
                      <td
                        className={`py-2 px-4 text-right tabular-nums ${
                          line.totalMinor < 0
                            ? "text-[var(--semantic-expense)]"
                            : line.totalMinor > 0 && line.isSubtotal
                            ? "text-[var(--semantic-income)]"
                            : "text-[var(--text-primary)]"
                        }`}
                      >
                        {formatMinor(line.totalMinor, report.targetCurrencyCode)}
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

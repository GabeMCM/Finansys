import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Printer, X } from "lucide-react";
import type {
  ConsolidatedReportDto,
  DreReportDto,
  PrintReportSnapshotDto,
  ProjectedCashFlowDto,
  RealizedCashFlowDto,
  YearOverYearComparisonDto,
} from "@finance/contracts";
import { useOptionalToastOverlay } from "@/app/providers/ToastProvider.tsx";
import {
  formatBpsPercent,
  formatCivilDateBR,
  formatDateTimeBR,
  formatMinor,
} from "@/shared/money/moneyFormatters.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { isTopDialogLayer } from "@/shared/ui/dialogLayer.ts";
import {
  formatPpDelta,
  formatYearMonthShortPT,
  humanizeDreMode,
  humanizeFxMode,
} from "./reportingHelpers.ts";

export interface PrintReportLayoutProps {
  snapshot: PrintReportSnapshotDto | null;
  onClose: () => void;
}

export function PrintReportLayout({
  snapshot,
  onClose,
}: PrintReportLayoutProps) {
  useOptionalToastOverlay(Boolean(snapshot));
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!snapshot || typeof document === "undefined") return;
    document.body.classList.add("is-printing-report");
    function onKeyDown(e: KeyboardEvent) {
      if (
        e.key === "Escape" &&
        !e.defaultPrevented &&
        isTopDialogLayer(dialogRef.current)
      ) {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.classList.remove("is-printing-report");
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [snapshot]);

  if (!snapshot || typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={dialogRef}
      data-dialog-layer="true"
      role="dialog"
      aria-modal="true"
      aria-label="Versão executiva para impressão"
      className="fixed inset-0 z-50 bg-[var(--overlay-backdrop)] flex items-center justify-center p-3 sm:p-4 print-dialog-shell"
    >
      <div className="bg-white text-slate-900 border border-slate-300 rounded-[var(--radius-md)] w-full max-w-4xl max-h-full flex flex-col overflow-hidden print-paper-surface">
        {/* Barra de ações (oculta na impressão) */}
        <div
          data-no-print="true"
          className="px-4 sm:px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0"
        >
          <div className="text-[13px] font-medium text-slate-700 min-w-0">
            Visualização Executiva para Impressão / PDF
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="primary"
              size="sm"
              iconLeft={<Printer className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={() => {
                try {
                  window.print?.();
                } catch {
                  // Ambiente sem suporte nativo a diálogo de impressão
                }
              }}
            >
              Imprimir / Salvar PDF
            </Button>
            <Button
              variant="secondary"
              size="sm"
              iconLeft={<X className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={onClose}
            >
              Fechar
            </Button>
          </div>
        </div>

        {/* Folha Executiva Institucional */}
        <div className="p-4 sm:p-6 min-h-0 flex-1 overflow-y-auto overscroll-contain space-y-5 print-scroll-reset">
          <header className="border-b-2 border-slate-800 pb-3 space-y-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                  {snapshot.organizationName}
                </p>
                <h1 className="text-[18px] font-bold tracking-tight text-slate-900">
                  {snapshot.title}
                </h1>
              </div>
              <div className="text-right text-[11px] text-slate-600 tabular-nums">
                <div>Emitido em: {formatDateTimeBR(snapshot.generatedAt)}</div>
                <div>Responsável: {snapshot.generatedByName}</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[12px] text-slate-700 pt-1">
              <span>
                <strong>Perfil(is):</strong>{" "}
                {snapshot.contextNames.join(", ") || "Ambiente ativo"}
              </span>
              <span>
                <strong>Período:</strong> {snapshot.periodLabel}
              </span>
              <span>
                <strong>Moeda:</strong> {snapshot.currencyCode}
              </span>
            </div>
          </header>

          {snapshot.reportType === "DRE" && (
            <PrintableDreTable dre={snapshot.payload as DreReportDto} />
          )}
          {snapshot.reportType === "CASH_FLOW_REALIZED" && (
            <PrintableRealizedCashFlow
              report={snapshot.payload as RealizedCashFlowDto}
            />
          )}
          {snapshot.reportType === "CASH_FLOW_PROJECTED" && (
            <PrintableProjectedCashFlow
              report={snapshot.payload as ProjectedCashFlowDto}
            />
          )}
          {snapshot.reportType === "YOY" && (
            <PrintableYoyTable
              report={snapshot.payload as YearOverYearComparisonDto}
            />
          )}
          {snapshot.reportType === "CONSOLIDATED" && (
            <PrintableConsolidatedTable
              report={snapshot.payload as ConsolidatedReportDto}
            />
          )}

          <footer className="border-t border-slate-200 pt-2.5 text-[10px] text-slate-500 flex items-center justify-between">
            <span>
              Relatório gerencial auditável — valores exibidos com precisão integral em {snapshot.currencyCode}.
            </span>
            <span>Controle Financeiro</span>
          </footer>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function PrintableDreTable({ dre }: { dre: DreReportDto }) {
  return (
    <div className="space-y-3">
      <div className="text-[11px] text-slate-600">
        Regime: {humanizeDreMode(dre.mode)} • Câmbio: {humanizeFxMode(dre.fxMode)}
      </div>
      <table className="w-full border-collapse text-[12px]">
        <thead>
          <tr className="border-b border-slate-400 bg-slate-100 text-left text-[11px] uppercase tracking-[0.04em] text-slate-700">
            <th className="py-2 px-2">Linha Gerencial</th>
            {dre.granularity === "MONTHLY" &&
              dre.months.map((m) => (
                <th key={m} className="py-2 px-2 text-right">
                  {formatYearMonthShortPT(m)}
                </th>
              ))}
            <th className="py-2 px-2 text-right">Total</th>
            <th className="py-2 px-2 text-right">Orçado</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {dre.lines.map((line) => (
            <tr
              key={line.key}
              className={
                line.isSubtotal
                  ? "bg-slate-50 font-semibold border-t border-slate-400"
                  : ""
              }
            >
              <td
                className="py-1.5 px-2 text-slate-900"
                style={{ paddingLeft: `${8 + (line.level - 1) * 14}px` }}
              >
                {line.label}
              </td>
              {dre.granularity === "MONTHLY" &&
                dre.months.map((m) => (
                  <td key={m} className="py-1.5 px-2 text-right tabular-nums">
                    {formatMinor(
                      line.monthlyAmountsMinor[m] ?? 0,
                      dre.currencyCode,
                    )}
                  </td>
                ))}
              <td className="py-1.5 px-2 text-right tabular-nums">
                {formatMinor(line.totalMinor, dre.currencyCode)}
              </td>
              <td className="py-1.5 px-2 text-right tabular-nums text-slate-600">
                {formatMinor(line.budgetTotalMinor, dre.currencyCode)}
              </td>
            </tr>
          ))}
          <tr className="bg-slate-100 font-semibold">
            <td className="py-1.5 px-2">Margem Líquida (%)</td>
            {dre.granularity === "MONTHLY" &&
              dre.months.map((m) => (
                <td key={m} className="py-1.5 px-2 text-right tabular-nums">
                  {formatBpsPercent(dre.monthlyMarginsBps[m] ?? null)}
                </td>
              ))}
            <td className="py-1.5 px-2 text-right tabular-nums">
              {formatBpsPercent(dre.netMarginBps)}
            </td>
            <td className="py-1.5 px-2 text-right">—</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function PrintableRealizedCashFlow({ report }: { report: RealizedCashFlowDto }) {
  return (
    <table className="w-full border-collapse text-[12px]">
      <thead>
        <tr className="border-b border-slate-400 bg-slate-100 text-left text-[11px] uppercase tracking-[0.04em] text-slate-700">
          <th className="py-2 px-2">Período</th>
          <th className="py-2 px-2 text-right">Saldo Inicial</th>
          <th className="py-2 px-2 text-right">Entradas</th>
          <th className="py-2 px-2 text-right">Saídas</th>
          <th className="py-2 px-2 text-right">Saldo Final</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-200">
        {report.periods.map((p) => (
          <tr key={p.periodKey}>
            <td className="py-1.5 px-2">{p.label}</td>
            <td className="py-1.5 px-2 text-right tabular-nums">
              {formatMinor(p.openingBalanceMinor, report.currencyCode)}
            </td>
            <td className="py-1.5 px-2 text-right tabular-nums">
              {formatMinor(p.inflowsMinor, report.currencyCode)}
            </td>
            <td className="py-1.5 px-2 text-right tabular-nums">
              {formatMinor(p.outflowsMinor, report.currencyCode)}
            </td>
            <td className="py-1.5 px-2 text-right tabular-nums font-semibold">
              {formatMinor(p.closingBalanceMinor, report.currencyCode)}
            </td>
          </tr>
        ))}
        <tr className="bg-slate-100 font-semibold border-t border-slate-400">
          <td className="py-2 px-2">Totais do Período</td>
          <td className="py-2 px-2 text-right tabular-nums">
            {formatMinor(report.openingBalanceMinor, report.currencyCode)}
          </td>
          <td className="py-2 px-2 text-right tabular-nums">
            {formatMinor(report.totalInflowsMinor, report.currencyCode)}
          </td>
          <td className="py-2 px-2 text-right tabular-nums">
            {formatMinor(report.totalOutflowsMinor, report.currencyCode)}
          </td>
          <td className="py-2 px-2 text-right tabular-nums">
            {formatMinor(report.closingBalanceMinor, report.currencyCode)}
          </td>
        </tr>
      </tbody>
    </table>
  );
}

function PrintableProjectedCashFlow({
  report,
}: {
  report: ProjectedCashFlowDto;
}) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-3 text-[12px] border border-slate-300 rounded p-2.5">
        <div>
          <span className="text-slate-500">Saldo Inicial Hoje:</span>{" "}
          <strong className="tabular-nums">
            {formatMinor(report.startingBankBalanceMinor, report.currencyCode)}
          </strong>
        </div>
        <div>
          <span className="text-slate-500">Menor Saldo Projetado:</span>{" "}
          <strong className="tabular-nums">
            {formatMinor(
              report.negativeRisk.lowestBankBalanceMinor,
              report.currencyCode,
            )}
          </strong>
        </div>
        <div>
          <span className="text-slate-500">Saldo Final ({report.horizonDays}d):</span>{" "}
          <strong className="tabular-nums">
            {formatMinor(
              report.endingProjectedBankBalanceMinor,
              report.currencyCode,
            )}
          </strong>
        </div>
      </div>

      <table className="w-full border-collapse text-[12px]">
        <thead>
          <tr className="border-b border-slate-400 bg-slate-100 text-left text-[11px] uppercase tracking-[0.04em] text-slate-700">
            <th className="py-2 px-2">Data</th>
            <th className="py-2 px-2 text-right">Entradas</th>
            <th className="py-2 px-2 text-right">Saídas</th>
            <th className="py-2 px-2 text-right">Saldo Bancário</th>
            <th className="py-2 px-2 text-right">Saldo Livre</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {report.days
            .filter(
              (d) =>
                d.dayOffset === 0 ||
                d.inflowsMinor > 0 ||
                d.outflowsMinor > 0 ||
                d.isNegativeBankBalance,
            )
            .slice(0, 60)
            .map((d) => (
              <tr key={d.date}>
                <td className="py-1.5 px-2 tabular-nums">
                  {formatCivilDateBR(d.date)}
                </td>
                <td className="py-1.5 px-2 text-right tabular-nums">
                  {formatMinor(d.inflowsMinor, report.currencyCode)}
                </td>
                <td className="py-1.5 px-2 text-right tabular-nums">
                  {formatMinor(d.outflowsMinor, report.currencyCode)}
                </td>
                <td className="py-1.5 px-2 text-right tabular-nums font-semibold">
                  {formatMinor(d.projectedBankBalanceMinor, report.currencyCode)}
                </td>
                <td className="py-1.5 px-2 text-right tabular-nums">
                  {formatMinor(d.projectedFreeBalanceMinor, report.currencyCode)}
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}

function PrintableYoyTable({ report }: { report: YearOverYearComparisonDto }) {
  const baseYear = report.primaryComparison?.baseYear ?? report.years[0];
  const compareYear =
    report.primaryComparison?.compareYear ??
    report.years[1] ??
    report.years[0];

  return (
    <table className="w-full border-collapse text-[12px]">
      <thead>
        <tr className="border-b border-slate-400 bg-slate-100 text-left text-[11px] uppercase tracking-[0.04em] text-slate-700">
          <th className="py-2 px-2">Mês</th>
          <th className="py-2 px-2 text-right">Receita {baseYear}</th>
          <th className="py-2 px-2 text-right">Receita {compareYear}</th>
          <th className="py-2 px-2 text-right">Despesa {baseYear}</th>
          <th className="py-2 px-2 text-right">Despesa {compareYear}</th>
          <th className="py-2 px-2 text-right">Resultado {compareYear}</th>
          <th className="py-2 px-2 text-right">Δ Margem</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-200">
        {report.months.map((row) => {
          const base = row.byYear[String(baseYear)];
          const comp = row.byYear[String(compareYear)];
          return (
            <tr key={row.monthNumber}>
              <td className="py-1.5 px-2">{row.monthLabel}</td>
              <td className="py-1.5 px-2 text-right tabular-nums">
                {formatMinor(base?.netRevenueMinor ?? 0, report.currencyCode)}
              </td>
              <td className="py-1.5 px-2 text-right tabular-nums">
                {formatMinor(comp?.netRevenueMinor ?? 0, report.currencyCode)}
              </td>
              <td className="py-1.5 px-2 text-right tabular-nums">
                {formatMinor(base?.totalExpensesMinor ?? 0, report.currencyCode)}
              </td>
              <td className="py-1.5 px-2 text-right tabular-nums">
                {formatMinor(comp?.totalExpensesMinor ?? 0, report.currencyCode)}
              </td>
              <td className="py-1.5 px-2 text-right tabular-nums font-semibold">
                {formatMinor(comp?.netResultMinor ?? 0, report.currencyCode)}
              </td>
              <td className="py-1.5 px-2 text-right tabular-nums">
                {formatPpDelta(row.primaryDeltaMarginBps)}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function PrintableConsolidatedTable({
  report,
}: {
  report: ConsolidatedReportDto;
}) {
  return (
    <div className="space-y-3">
      <div className="text-[12px] border border-slate-300 rounded px-3 py-2 bg-slate-50">
        <strong>Transferências internas eliminadas:</strong>{" "}
        <span className="tabular-nums">
          {formatMinor(
            report.eliminatedInternalTransfersMinor,
            report.targetCurrencyCode,
          )}
        </span>
      </div>
      <table className="w-full border-collapse text-[12px]">
        <thead>
          <tr className="border-b border-slate-400 bg-slate-100 text-left text-[11px] uppercase tracking-[0.04em] text-slate-700">
            <th className="py-2 px-2">Perfil</th>
            <th className="py-2 px-2">Moeda</th>
            <th className="py-2 px-2 text-right">Saldo Consolidado</th>
            <th className="py-2 px-2 text-right">Receita Líquida</th>
            <th className="py-2 px-2 text-right">Despesas</th>
            <th className="py-2 px-2 text-right">Resultado</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {report.contexts.map((ctx) => (
            <tr key={ctx.contextId}>
              <td className="py-1.5 px-2 font-medium">{ctx.contextName}</td>
              <td className="py-1.5 px-2 font-mono">{ctx.originalCurrencyCode}</td>
              <td className="py-1.5 px-2 text-right tabular-nums">
                {formatMinor(
                  ctx.bankBalanceConvertedMinor,
                  report.targetCurrencyCode,
                )}
              </td>
              <td className="py-1.5 px-2 text-right tabular-nums">
                {formatMinor(
                  ctx.netRevenueConvertedMinor,
                  report.targetCurrencyCode,
                )}
              </td>
              <td className="py-1.5 px-2 text-right tabular-nums">
                {formatMinor(
                  ctx.totalExpensesConvertedMinor,
                  report.targetCurrencyCode,
                )}
              </td>
              <td className="py-1.5 px-2 text-right tabular-nums font-semibold">
                {formatMinor(
                  ctx.netResultConvertedMinor,
                  report.targetCurrencyCode,
                )}
              </td>
            </tr>
          ))}
          <tr className="bg-slate-100 font-semibold border-t border-slate-400">
            <td className="py-2 px-2" colSpan={2}>
              Total Consolidado ({report.targetCurrencyCode})
            </td>
            <td className="py-2 px-2 text-right tabular-nums">
              {formatMinor(
                report.totalBankBalanceMinor,
                report.targetCurrencyCode,
              )}
            </td>
            <td className="py-2 px-2 text-right tabular-nums">
              {formatMinor(
                report.totalNetRevenueMinor,
                report.targetCurrencyCode,
              )}
            </td>
            <td className="py-2 px-2 text-right tabular-nums">
              {formatMinor(report.totalExpensesMinor, report.targetCurrencyCode)}
            </td>
            <td className="py-2 px-2 text-right tabular-nums">
              {formatMinor(
                report.totalNetResultMinor,
                report.targetCurrencyCode,
              )}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

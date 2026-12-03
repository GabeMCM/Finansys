import { useMemo, useState } from "react";
import type { DashboardEvolutionPointDto } from "@finance/contracts";
import { formatMinor } from "@/shared/money/moneyFormatters.ts";

export interface EvolutionBarLineChartProps {
  title?: string;
  subtitle?: string;
  points: DashboardEvolutionPointDto[];
  currencyCode: string;
}

export function EvolutionBarLineChart({
  title = "Evolução Temporal de Fluxo e Saldo",
  subtitle = "Entradas e saídas por período com curva de fechamento bancário.",
  points,
  currencyCode,
}: EvolutionBarLineChartProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);

  const metrics = useMemo(() => {
    const width = 680;
    const height = 230;
    const padLeft = 18;
    const padRight = 18;
    const padTop = 18;
    const padBottom = 34;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    let minVal = 0;
    let maxVal = 0;

    for (const pt of points) {
      const totalIn = pt.realizedInflowsMinor + pt.projectedInflowsMinor;
      const totalOut = pt.realizedOutflowsMinor + pt.projectedOutflowsMinor;
      maxVal = Math.max(maxVal, totalIn, pt.closingBankBalanceMinor);
      minVal = Math.min(minVal, -totalOut, pt.closingBankBalanceMinor);
    }

    if (maxVal === minVal) {
      maxVal = minVal + 10000;
    }
    const range = maxVal - minVal;
    const yFor = (val: number) => padTop + ((maxVal - val) / range) * plotH;
    const zeroY = yFor(0);

    const step = points.length > 0 ? plotW / points.length : plotW;
    const barW = Math.min(20, Math.max(6, step * 0.24));

    const nodes = points.map((pt, idx) => {
      const cx = padLeft + step * idx + step / 2;
      const totalIn = pt.realizedInflowsMinor + pt.projectedInflowsMinor;
      const totalOut = pt.realizedOutflowsMinor + pt.projectedOutflowsMinor;
      const inTop = yFor(totalIn);
      const outBottom = yFor(-totalOut);
      const lineY = yFor(pt.closingBankBalanceMinor);
      return {
        pt,
        cx,
        totalIn,
        totalOut,
        inTop,
        inHeight: Math.max(0, zeroY - inTop),
        outHeight: Math.max(0, outBottom - zeroY),
        lineY,
      };
    });

    const polyline = nodes.map((n) => `${n.cx},${n.lineY}`).join(" ");

    return { width, height, padLeft, widthEnd: width - padRight, zeroY, barW, nodes, polyline };
  }, [points]);

  const activePoint =
    activeIndex !== null ? points[activeIndex] ?? null : points[points.length - 1] ?? null;

  return (
    <section
      aria-label={title}
      className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4 flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
            {title}
          </h2>
          <p className="text-[12px] text-[var(--text-secondary)]">{subtitle}</p>
        </div>
        {points.length > 0 && (
          <button
            type="button"
            onClick={() => setShowTable((v) => !v)}
            className="text-[11px] font-medium text-[var(--accent-link)] hover:underline cursor-pointer shrink-0"
          >
            {showTable ? "Ver gráfico" : "Ver tabela"}
          </button>
        )}
      </div>

      {points.length === 0 ? (
        <div className="py-10 text-center text-[13px] text-[var(--text-muted)]">
          Sem série temporal suficiente para o período selecionado.
        </div>
      ) : showTable ? (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[12px]">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
                <th className="py-1.5 pr-2">Período</th>
                <th className="py-1.5 px-2 text-right">Entradas</th>
                <th className="py-1.5 px-2 text-right">Saídas</th>
                <th className="py-1.5 pl-2 text-right">Saldo final</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {points.map((pt) => {
                const inflow = pt.realizedInflowsMinor + pt.projectedInflowsMinor;
                const outflow = pt.realizedOutflowsMinor + pt.projectedOutflowsMinor;
                return (
                  <tr key={pt.periodKey}>
                    <td className="py-1.5 pr-2 font-medium text-[var(--text-primary)]">
                      {pt.label}
                    </td>
                    <td className="py-1.5 px-2 text-right tabular-nums text-[var(--semantic-income)]">
                      {formatMinor(inflow, currencyCode)}
                    </td>
                    <td className="py-1.5 px-2 text-right tabular-nums text-[var(--semantic-expense)]">
                      {formatMinor(outflow, currencyCode)}
                    </td>
                    <td className="py-1.5 pl-2 text-right tabular-nums font-semibold text-[var(--text-primary)]">
                      {formatMinor(pt.closingBankBalanceMinor, currencyCode)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[var(--semantic-income)]" />
                Entradas
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[var(--semantic-expense)]" />
                Saídas
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-0.5 bg-[var(--accent-primary)]" />
                Saldo bancário
              </span>
            </div>

            {activePoint && (
              <div className="tabular-nums flex flex-wrap items-center gap-3 text-[11px] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] rounded-[var(--radius-xs)] px-2.5 py-1">
                <span className="font-semibold text-[var(--text-primary)]">
                  {activePoint.label}
                </span>
                <span className="text-[var(--semantic-income)]">
                  +
                  {formatMinor(
                    activePoint.realizedInflowsMinor +
                      activePoint.projectedInflowsMinor,
                    currencyCode,
                  )}
                </span>
                <span className="text-[var(--semantic-expense)]">
                  -
                  {formatMinor(
                    activePoint.realizedOutflowsMinor +
                      activePoint.projectedOutflowsMinor,
                    currencyCode,
                  )}
                </span>
                <span className="font-semibold text-[var(--text-primary)]">
                  Saldo: {formatMinor(activePoint.closingBankBalanceMinor, currencyCode)}
                </span>
              </div>
            )}
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${metrics.width} ${metrics.height}`}
              role="img"
              aria-label={`${title} com ${points.length} períodos`}
              className="w-full min-w-[420px] h-[220px]"
            >
              {/* Linha base zero */}
              <line
                x1={metrics.padLeft}
                x2={metrics.widthEnd}
                y1={metrics.zeroY}
                y2={metrics.zeroY}
                stroke="var(--border-strong)"
                strokeWidth="1"
              />

              {/* Barras por período */}
              {metrics.nodes.map((node, idx) => {
                const isSelected = activeIndex === idx;
                return (
                  <g
                    key={node.pt.periodKey}
                    tabIndex={0}
                    aria-label={`${node.pt.label}: entradas ${formatMinor(node.totalIn, currencyCode)}, saídas ${formatMinor(node.totalOut, currencyCode)}, saldo ${formatMinor(node.pt.closingBankBalanceMinor, currencyCode)}`}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onFocus={() => setActiveIndex(idx)}
                    className="cursor-pointer focus:outline-none"
                  >
                    {isSelected && (
                      <rect
                        x={node.cx - metrics.barW - 6}
                        y={8}
                        width={metrics.barW * 2 + 12}
                        height={metrics.height - 34}
                        rx={4}
                        fill="var(--bg-surface-subtle)"
                        opacity={0.7}
                      />
                    )}
                    <rect
                      x={node.cx - metrics.barW - 1}
                      y={node.inTop}
                      width={metrics.barW}
                      height={node.inHeight}
                      rx={2}
                      fill="var(--semantic-income)"
                      opacity={0.82}
                    />
                    <rect
                      x={node.cx + 1}
                      y={metrics.zeroY}
                      width={metrics.barW}
                      height={node.outHeight}
                      rx={2}
                      fill="var(--semantic-expense)"
                      opacity={0.78}
                    />
                    <text
                      x={node.cx}
                      y={metrics.height - 10}
                      textAnchor="middle"
                      fontSize="10"
                      fill="var(--text-muted)"
                    >
                      {node.pt.label}
                    </text>
                  </g>
                );
              })}

              {/* Linha de fechamento */}
              {metrics.nodes.length > 1 && (
                <polyline
                  fill="none"
                  stroke="var(--accent-primary)"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={metrics.polyline}
                />
              )}

              {metrics.nodes.map((node, idx) => (
                <circle
                  key={`dot-${node.pt.periodKey}`}
                  cx={node.cx}
                  cy={node.lineY}
                  r={activeIndex === idx ? 4.5 : 3}
                  fill="var(--bg-surface)"
                  stroke="var(--accent-primary)"
                  strokeWidth="2"
                />
              ))}
            </svg>
          </div>
        </>
      )}
    </section>
  );
}

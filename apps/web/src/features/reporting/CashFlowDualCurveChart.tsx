import { useMemo, useState } from "react";
import type { ProjectedCashFlowDayDto } from "@finance/contracts";
import { formatCivilDateBR, formatMinor } from "@/shared/money/moneyFormatters.ts";

export interface CashFlowDualCurveChartProps {
  days: ProjectedCashFlowDayDto[];
  currencyCode: string;
  showFreeBalance: boolean;
  onSelectDay?: (day: ProjectedCashFlowDayDto) => void;
}

export function CashFlowDualCurveChart({
  days,
  currencyCode,
  showFreeBalance,
  onSelectDay,
}: CashFlowDualCurveChartProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);

  const geometry = useMemo(() => {
    const width = 760;
    const height = 250;
    const padLeft = 18;
    const padRight = 18;
    const padTop = 18;
    const padBottom = 32;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    let minVal = 0;
    let maxVal = 0;
    for (const d of days) {
      maxVal = Math.max(maxVal, d.projectedBankBalanceMinor);
      minVal = Math.min(minVal, d.projectedBankBalanceMinor);
      if (showFreeBalance) {
        maxVal = Math.max(maxVal, d.projectedFreeBalanceMinor);
        minVal = Math.min(minVal, d.projectedFreeBalanceMinor);
      }
    }
    if (maxVal === minVal) {
      maxVal = minVal + 10000;
    }

    const range = maxVal - minVal;
    const yFor = (val: number) => padTop + ((maxVal - val) / range) * plotH;
    const zeroY = yFor(0);

    const nodes = days.map((day, idx) => {
      const x = days.length <= 1
        ? padLeft + plotW / 2
        : padLeft + (idx / (days.length - 1)) * plotW;
      return {
        day,
        x,
        bankY: yFor(day.projectedBankBalanceMinor),
        freeY: yFor(day.projectedFreeBalanceMinor),
      };
    });

    const bankPoints = nodes.map((n) => `${n.x},${n.bankY}`).join(" ");
    const freePoints = nodes.map((n) => `${n.x},${n.freeY}`).join(" ");

    // Amostragem limpa de rótulos no eixo X (~6 marcas)
    const labelStride = Math.max(1, Math.floor(days.length / 6));
    const axisLabels = nodes.filter(
      (_, idx) => idx === 0 || idx === nodes.length - 1 || idx % labelStride === 0,
    );

    return {
      width,
      height,
      padLeft,
      widthEnd: width - padRight,
      padBottom,
      zeroY,
      nodes,
      bankPoints,
      freePoints,
      axisLabels,
    };
  }, [days, showFreeBalance]);

  const activeDay =
    activeIndex !== null ? days[activeIndex] ?? null : days[0] ?? null;

  return (
    <section
      aria-label="Curva de Saldo Bancário e Saldo Livre Projetado"
      className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4 flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
            Curva de Saldo Projetado
          </h2>
          <p className="text-[12px] text-[var(--text-secondary)]">
            Evolução diária considerando saldo atual, contas confirmadas, faturas e recorrências.
          </p>
        </div>
        {days.length > 0 && (
          <button
            type="button"
            onClick={() => setShowTable((v) => !v)}
            className="text-[11px] font-medium text-[var(--accent-link)] hover:underline cursor-pointer shrink-0"
          >
            {showTable ? "Ver gráfico" : "Ver tabela"}
          </button>
        )}
      </div>

      {days.length === 0 ? (
        <div className="py-10 text-center text-[13px] text-[var(--text-muted)]">
          Nenhum dia projetado disponível para este contexto.
        </div>
      ) : showTable ? (
        <div className="overflow-x-auto max-h-[300px]">
          <table className="w-full border-collapse text-left text-[12px]">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
                <th className="py-1.5 pr-2">Data</th>
                <th className="py-1.5 px-2 text-right">Entradas</th>
                <th className="py-1.5 px-2 text-right">Saídas</th>
                <th className="py-1.5 px-2 text-right">Saldo Bancário</th>
                {showFreeBalance && (
                  <th className="py-1.5 pl-2 text-right">Saldo Livre</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {days.map((d) => (
                <tr key={d.date}>
                  <td className="py-1.5 pr-2 tabular-nums text-[var(--text-primary)]">
                    {formatCivilDateBR(d.date)}
                  </td>
                  <td className="py-1.5 px-2 text-right tabular-nums text-[var(--semantic-income)]">
                    {formatMinor(d.inflowsMinor, currencyCode)}
                  </td>
                  <td className="py-1.5 px-2 text-right tabular-nums text-[var(--semantic-expense)]">
                    {formatMinor(d.outflowsMinor, currencyCode)}
                  </td>
                  <td
                    className={`py-1.5 px-2 text-right tabular-nums font-semibold ${
                      d.isNegativeBankBalance
                        ? "text-[var(--semantic-expense)]"
                        : "text-[var(--text-primary)]"
                    }`}
                  >
                    {formatMinor(d.projectedBankBalanceMinor, currencyCode)}
                  </td>
                  {showFreeBalance && (
                    <td className="py-1.5 pl-2 text-right tabular-nums text-[var(--text-secondary)]">
                      {formatMinor(d.projectedFreeBalanceMinor, currencyCode)}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 h-0.5 bg-[var(--accent-primary)]" />
                Saldo Bancário Projetado
              </span>
              {showFreeBalance && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 h-0 border-t-2 border-dashed border-[var(--flow-neutral)]" />
                  Saldo Livre Projetado (pós-reservas)
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--semantic-expense)]" />
                Dia negativo
              </span>
            </div>

            {activeDay && (
              <div className="tabular-nums flex flex-wrap items-center gap-3 bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] rounded-[var(--radius-xs)] px-2.5 py-1">
                <span className="font-semibold text-[var(--text-primary)]">
                  {activeDay.dayOffset === 0
                    ? `Dia 0 (${formatCivilDateBR(activeDay.date)})`
                    : formatCivilDateBR(activeDay.date)}
                </span>
                <span
                  className={
                    activeDay.isNegativeBankBalance
                      ? "font-semibold text-[var(--semantic-expense)]"
                      : "font-semibold text-[var(--text-primary)]"
                  }
                >
                  Banco:{" "}
                  {formatMinor(activeDay.projectedBankBalanceMinor, currencyCode)}
                </span>
                {showFreeBalance && (
                  <span>
                    Livre:{" "}
                    {formatMinor(
                      activeDay.projectedFreeBalanceMinor,
                      currencyCode,
                    )}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${geometry.width} ${geometry.height}`}
              role="img"
              aria-label={`Projeção de saldo para ${days.length} dias`}
              className="w-full min-w-[440px] h-[230px]"
            >
              {/* Zona sutil abaixo de zero */}
              {geometry.zeroY < geometry.height - geometry.padBottom && (
                <rect
                  x={geometry.padLeft}
                  y={geometry.zeroY}
                  width={geometry.widthEnd - geometry.padLeft}
                  height={
                    Math.max(
                      0,
                      geometry.height - geometry.padBottom - geometry.zeroY,
                    )
                  }
                  fill="var(--semantic-expense-bg)"
                  opacity={0.45}
                />
              )}

              {/* Linha R$ 0,00 */}
              <line
                x1={geometry.padLeft}
                x2={geometry.widthEnd}
                y1={geometry.zeroY}
                y2={geometry.zeroY}
                stroke="var(--border-strong)"
                strokeDasharray="4 4"
                strokeWidth="1"
              />

              {/* Curva secundária tracejada: Saldo Livre */}
              {showFreeBalance && geometry.nodes.length > 1 && (
                <polyline
                  fill="none"
                  stroke="var(--flow-neutral)"
                  strokeWidth="1.9"
                  strokeDasharray="6 4"
                  strokeLinejoin="round"
                  points={geometry.freePoints}
                />
              )}

              {/* Curva principal sólida: Saldo Bancário */}
              {geometry.nodes.length > 1 && (
                <polyline
                  fill="none"
                  stroke="var(--accent-primary)"
                  strokeWidth="2.3"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={geometry.bankPoints}
                />
              )}

              {/* Pontos negativos e alvos interativos */}
              {geometry.nodes.map((node, idx) => {
                const isActive = activeIndex === idx;
                const showMarker =
                  node.day.isNegativeBankBalance ||
                  isActive ||
                  node.day.dayOffset === 0;
                return (
                  <g
                    key={node.day.date}
                    tabIndex={node.day.isNegativeBankBalance || node.day.dayOffset === 0 ? 0 : -1}
                    aria-label={`${formatCivilDateBR(node.day.date)}: Saldo bancário ${formatMinor(node.day.projectedBankBalanceMinor, currencyCode)}`}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onFocus={() => setActiveIndex(idx)}
                    onClick={() => onSelectDay?.(node.day)}
                    className="cursor-pointer focus:outline-none"
                  >
                    <circle
                      cx={node.x}
                      cy={node.bankY}
                      r={showMarker ? (isActive ? 4.5 : 3.2) : 0}
                      fill={
                        node.day.isNegativeBankBalance
                          ? "var(--semantic-expense)"
                          : "var(--accent-primary)"
                      }
                      stroke="var(--bg-surface)"
                      strokeWidth="1.5"
                    />
                  </g>
                );
              })}

              {/* Rótulos eixo X */}
              {geometry.axisLabels.map((node) => (
                <text
                  key={`x-${node.day.date}`}
                  x={node.x}
                  y={geometry.height - 10}
                  textAnchor="middle"
                  fontSize="10"
                  fill="var(--text-muted)"
                >
                  {formatCivilDateBR(node.day.date).slice(0, 5)}
                </text>
              ))}
            </svg>
          </div>
        </>
      )}
    </section>
  );
}

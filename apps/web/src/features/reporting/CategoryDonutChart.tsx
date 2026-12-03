import { useMemo, useState } from "react";
import type { DistributionSliceDto } from "@finance/contracts";
import { formatBpsPercent, formatMinor } from "@/shared/money/moneyFormatters.ts";

const EDITORIAL_PALETTE = [
  "#0F766E",
  "#1D4ED8",
  "#B45309",
  "#B91C1C",
  "#475569",
  "#0E7490",
  "#6D28D9",
  "#9A3412",
] as const;

export interface CategoryDonutChartProps {
  title: string;
  subtitle?: string;
  slices: DistributionSliceDto[];
  currencyCode: string;
  emptyMessage?: string;
  onSelectSlice?: (slice: DistributionSliceDto) => void;
}

export function CategoryDonutChart({
  title,
  subtitle,
  slices,
  currencyCode,
  emptyMessage = "Nenhuma movimentação registrada neste recorte.",
  onSelectSlice,
}: CategoryDonutChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);

  const positiveSlices = useMemo(
    () => slices.filter((s) => Math.abs(s.amountMinor) > 0),
    [slices],
  );

  const totalMinor = useMemo(
    () => positiveSlices.reduce((acc, s) => acc + Math.abs(s.amountMinor), 0),
    [positiveSlices],
  );

  const ringGeometry = useMemo(() => {
    const radius = 64;
    const circumference = 2 * Math.PI * radius;
    let offsetAcc = 0;

    return positiveSlices.map((slice, idx) => {
      const value = Math.abs(slice.amountMinor);
      const ratio = totalMinor > 0 ? value / totalMinor : 0;
      const segmentLength = Math.max(0, ratio * circumference);
      const dashOffset = -offsetAcc;
      offsetAcc += segmentLength;
      return {
        slice,
        color: EDITORIAL_PALETTE[idx % EDITORIAL_PALETTE.length],
        segmentLength,
        circumference,
        dashOffset,
      };
    });
  }, [positiveSlices, totalMinor]);

  const activeSlice =
    hoveredIdx !== null ? positiveSlices[hoveredIdx] ?? null : null;

  return (
    <section
      aria-label={title}
      className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4 flex flex-col gap-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
            {title}
          </h2>
          {subtitle && (
            <p className="text-[12px] text-[var(--text-secondary)]">
              {subtitle}
            </p>
          )}
        </div>
        {positiveSlices.length > 0 && (
          <button
            type="button"
            onClick={() => setShowTable((v) => !v)}
            className="text-[11px] font-medium text-[var(--accent-link)] hover:underline cursor-pointer shrink-0"
          >
            {showTable ? "Ver gráfico" : "Ver tabela"}
          </button>
        )}
      </div>

      {positiveSlices.length === 0 ? (
        <div className="py-8 text-center text-[13px] text-[var(--text-muted)]">
          {emptyMessage}
        </div>
      ) : showTable ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
                <th className="py-1.5 pr-2">Categoria</th>
                <th className="py-1.5 px-2 text-right">Participação</th>
                <th className="py-1.5 pl-2 text-right">Valor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {positiveSlices.map((slice, idx) => (
                <tr key={slice.id ?? slice.name}>
                  <td className="py-1.5 pr-2 text-[var(--text-primary)] font-medium">
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{
                          backgroundColor:
                            EDITORIAL_PALETTE[idx % EDITORIAL_PALETTE.length],
                        }}
                        aria-hidden="true"
                      />
                      {slice.name}
                    </span>
                  </td>
                  <td className="py-1.5 px-2 text-right tabular-nums text-[var(--text-secondary)]">
                    {formatBpsPercent(slice.percentageBps).replace(/^\+/, "")}
                  </td>
                  <td className="py-1.5 pl-2 text-right tabular-nums font-medium text-[var(--text-primary)]">
                    {formatMinor(Math.abs(slice.amountMinor), currencyCode)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-[176px_minmax(0,1fr)] items-center gap-4">
          <div className="relative mx-auto w-[172px] h-[172px]">
            <svg
              viewBox="0 0 180 180"
              role="img"
              aria-label={`${title}: total de ${formatMinor(totalMinor, currencyCode)} dividido em ${positiveSlices.length} categorias`}
              className="w-full h-full -rotate-90"
            >
              <circle
                cx="90"
                cy="90"
                r="64"
                fill="none"
                stroke="var(--bg-surface-subtle)"
                strokeWidth="18"
              />
              {ringGeometry.map((item, idx) => (
                <circle
                  key={item.slice.id ?? item.slice.name}
                  cx="90"
                  cy="90"
                  r="64"
                  fill="none"
                  stroke={item.color}
                  strokeWidth={hoveredIdx === idx ? 21 : 18}
                  strokeDasharray={`${Math.max(0, item.segmentLength - 1.5)} ${item.circumference}`}
                  strokeDashoffset={item.dashOffset}
                  tabIndex={0}
                  aria-label={`${item.slice.name}: ${formatMinor(Math.abs(item.slice.amountMinor), currencyCode)} (${formatBpsPercent(item.slice.percentageBps).replace(/^\+/, "")})`}
                  className="cursor-pointer transition-[stroke-width] duration-150 focus:outline-none"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onFocus={() => setHoveredIdx(idx)}
                  onBlur={() => setHoveredIdx(null)}
                  onClick={() => onSelectSlice?.(item.slice)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectSlice?.(item.slice);
                    }
                  }}
                />
              ))}
            </svg>

            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-5">
              <span className="text-[10px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
                {activeSlice ? activeSlice.name : "Total"}
              </span>
              <span className="mt-0.5 text-[13px] font-semibold tabular-nums text-[var(--text-primary)] leading-tight">
                {formatMinor(
                  activeSlice
                    ? Math.abs(activeSlice.amountMinor)
                    : totalMinor,
                  currencyCode,
                )}
              </span>
              {activeSlice && (
                <span className="text-[11px] tabular-nums text-[var(--text-secondary)]">
                  {formatBpsPercent(activeSlice.percentageBps).replace(/^\+/, "")}
                </span>
              )}
            </div>
          </div>

          <ul className="space-y-1.5 min-w-0">
            {positiveSlices.map((slice, idx) => {
              const color = EDITORIAL_PALETTE[idx % EDITORIAL_PALETTE.length];
              const pctText = formatBpsPercent(slice.percentageBps).replace(
                /^\+/,
                "",
              );
              const isActive = hoveredIdx === idx;
              return (
                <li key={slice.id ?? slice.name}>
                  <button
                    type="button"
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    onFocus={() => setHoveredIdx(idx)}
                    onBlur={() => setHoveredIdx(null)}
                    onClick={() => onSelectSlice?.(slice)}
                    className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded-[var(--radius-xs)] text-[12px] text-left transition-colors ${
                      onSelectSlice ? "cursor-pointer" : "cursor-default"
                    } ${
                      isActive
                        ? "bg-[var(--bg-surface-subtle)]"
                        : "hover:bg-[var(--bg-surface-subtle)]"
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-[2px] shrink-0"
                        style={{ backgroundColor: color }}
                        aria-hidden="true"
                      />
                      <span className="truncate text-[var(--text-primary)] font-medium">
                        {slice.name}
                      </span>
                    </span>
                    <span className="shrink-0 tabular-nums text-[var(--text-secondary)]">
                      <strong className="font-semibold text-[var(--text-primary)]">
                        {formatMinor(Math.abs(slice.amountMinor), currencyCode)}
                      </strong>{" "}
                      <span className="text-[11px]">({pctText})</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

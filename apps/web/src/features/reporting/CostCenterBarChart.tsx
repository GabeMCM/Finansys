import type { CostCenterDto, DistributionSliceDto } from "@finance/contracts";
import { formatBpsPercent, formatMinor } from "@/shared/money/moneyFormatters.ts";

export interface CostCenterBarChartProps {
  title?: string;
  subtitle?: string;
  slices: DistributionSliceDto[];
  currencyCode: string;
  costCenters?: CostCenterDto[];
  monthsCount?: number;
  onManageCostCenters?: () => void;
  onSelectCostCenter?: (costCenterId: string | null) => void;
}

export function CostCenterBarChart({
  title = "Distribuição por Centro de Custo",
  subtitle = "Despesas agrupadas por centro, preservando a parcela sem vínculo.",
  slices,
  currencyCode,
  costCenters = [],
  monthsCount = 1,
  onManageCostCenters,
  onSelectCostCenter,
}: CostCenterBarChartProps) {
  const effectiveMonths = Math.max(1, Math.floor(monthsCount || 1));
  const nonZero = slices.filter((s) => Math.abs(s.amountMinor) > 0);
  const maxMinor = nonZero.reduce(
    (max, item) => Math.max(max, Math.abs(item.amountMinor)),
    0,
  );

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
          <p className="text-[12px] text-[var(--text-secondary)]">{subtitle}</p>
        </div>
        {onManageCostCenters && (
          <button
            type="button"
            onClick={onManageCostCenters}
            className="text-[11px] font-medium text-[var(--accent-link)] hover:underline cursor-pointer shrink-0"
          >
            Gerenciar centros →
          </button>
        )}
      </div>

      {nonZero.length === 0 ? (
        <div className="py-8 text-center text-[13px] text-[var(--text-muted)]">
          Nenhuma despesa registrada no período selecionado.
        </div>
      ) : (
        <ul className="space-y-3">
          {nonZero.map((slice) => {
            const absAmount = Math.abs(slice.amountMinor);
            const shareWidthPct = maxMinor > 0
              ? Math.max(3, Math.round((absAmount / maxMinor) * 100))
              : 0;
            const shareText = formatBpsPercent(slice.percentageBps).replace(
              /^\+/,
              "",
            );
            const isUnassigned = slice.id === null;
            const matchedCc = slice.id
              ? costCenters.find((c) => c.id === slice.id)
              : undefined;
            const monthlyLimit = matchedCc?.monthlyBudgetLimitMinor ?? null;
            const hasBudgetLimit =
              matchedCc !== undefined && monthlyLimit !== null && monthlyLimit > 0;
            const sameCurrency = hasBudgetLimit && matchedCc.currencyCode === currencyCode;
            const scaledBudgetLimit = hasBudgetLimit
              ? monthlyLimit * effectiveMonths
              : null;
            const budgetUsagePct =
              sameCurrency && scaledBudgetLimit !== null && scaledBudgetLimit > 0
                ? Math.round((absAmount / scaledBudgetLimit) * 100)
                : null;
            const barColor =
              budgetUsagePct !== null && budgetUsagePct >= 100
                ? "var(--semantic-expense)"
                : budgetUsagePct !== null && budgetUsagePct >= 85
                ? "var(--semantic-warning)"
                : isUnassigned
                ? "var(--flow-neutral)"
                : "var(--accent-primary)";

            return (
              <li key={slice.id ?? "sem-centro-de-custo"}>
                <button
                  type="button"
                  onClick={() => onSelectCostCenter?.(slice.id)}
                  disabled={!onSelectCostCenter}
                  className={`w-full text-left space-y-1.5 rounded-[var(--radius-xs)] p-1 -m-1 transition-colors ${
                    onSelectCostCenter
                      ? "hover:bg-[var(--bg-surface-subtle)] cursor-pointer"
                      : "cursor-default"
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2 text-[12px]">
                    <span
                      className={`font-medium truncate ${
                        isUnassigned
                          ? "text-[var(--text-secondary)] italic"
                          : "text-[var(--text-primary)]"
                      }`}
                    >
                      {isUnassigned ? "Sem centro de custo" : slice.name}
                      {matchedCc?.code ? ` (${matchedCc.code})` : ""}
                    </span>
                    <span className="shrink-0 tabular-nums text-[var(--text-secondary)]">
                      <strong className="font-semibold text-[var(--text-primary)]">
                        {formatMinor(absAmount, currencyCode)}
                      </strong>{" "}
                      <span className="text-[11px]">({shareText})</span>
                    </span>
                  </div>

                  <div
                    role="progressbar"
                    aria-label={`${isUnassigned ? "Sem centro de custo" : slice.name}: ${shareText} das despesas`}
                    aria-valuenow={Math.round(slice.percentageBps / 100)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="h-2 w-full rounded-full bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] overflow-hidden"
                  >
                    <div
                      className="h-full rounded-full transition-[width] duration-200"
                      style={{
                        width: `${shareWidthPct}%`,
                        backgroundColor: barColor,
                      }}
                    />
                  </div>

                  {hasBudgetLimit && scaledBudgetLimit !== null && matchedCc && (
                    <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] tabular-nums">
                      <span>
                        Teto ({effectiveMonths > 1 ? `${effectiveMonths} meses` : "mês"}):{" "}
                        {formatMinor(scaledBudgetLimit, matchedCc.currencyCode)}
                      </span>
                      {budgetUsagePct !== null ? (
                        <span
                          className={
                            budgetUsagePct >= 100
                              ? "font-semibold text-[var(--semantic-expense)]"
                              : budgetUsagePct >= 85
                              ? "font-semibold text-[var(--semantic-warning)]"
                              : ""
                          }
                        >
                          {budgetUsagePct}% utilizado
                        </span>
                      ) : (
                        <span>Moeda original ({matchedCc.currencyCode})</span>
                      )}
                    </div>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

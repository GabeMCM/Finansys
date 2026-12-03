import { useState } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, X } from "lucide-react";
import type {
  FinancialAccountDto,
  FinancialContextDto,
  FinancialWarning,
} from "@finance/contracts";
import { humanizeWarningText } from "@/shared/errors/humanizeError.ts";
import { formatMinor } from "@/shared/money/moneyFormatters.ts";

export interface UncoveredReserveBannerProps {
  warnings: FinancialWarning[];
  contexts: FinancialContextDto[];
  accounts: FinancialAccountDto[];
  onDismiss?: () => void;
  onStartCoverageTransfer?: (accountId?: string, deficitMinor?: number) => void;
  onViewReserves?: () => void;
}

export function UncoveredReserveBanner({
  warnings,
  contexts,
  accounts,
  onDismiss,
  onStartCoverageTransfer,
  onViewReserves,
}: UncoveredReserveBannerProps) {
  const [expanded, setExpanded] = useState(false);

  const reserveWarnings = warnings.filter(
    (w) =>
      w.code === "UNCOVERED_RESERVE_ACCOUNT" ||
      w.code === "UNCOVERED_RESERVE_CONTEXT",
  );

  if (reserveWarnings.length === 0) return null;

  const primary =
    reserveWarnings.find((w) => w.code === "UNCOVERED_RESERVE_CONTEXT") ??
      reserveWarnings[0];

  const resolveContextName = (id?: string) =>
    contexts.find((c) => c.id === id)?.name;
  const resolveAccountName = (id?: string) =>
    accounts.find((a) => a.id === id)?.name;

  const primaryDeficit = primary.deficitMinor !== undefined && primary.currencyCode
    ? formatMinor(Math.abs(primary.deficitMinor), primary.currencyCode)
    : undefined;

  const primaryMessage = humanizeWarningText(
    primary,
    resolveContextName(primary.contextId),
    resolveAccountName(primary.accountId),
    primaryDeficit,
  );

  return (
    <div
      role="status"
      aria-live="polite"
      data-no-print="true"
      className="bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] border-l-[3px] border-l-[var(--semantic-warning-accent)] rounded-[var(--radius-md)] px-4 py-3 text-[var(--semantic-warning)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <AlertTriangle
            className="w-4 h-4 mt-0.5 shrink-0"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.04em]">
                Reserva Descoberta
              </span>
              {primaryDeficit && (
                <span className="px-1.5 py-0.5 text-[11px] font-semibold tabular-nums rounded-[var(--radius-xs)] border border-[var(--semantic-warning-border)] bg-[var(--bg-surface)]/70">
                  Déficit de cobertura: −{primaryDeficit}
                </span>
              )}
            </div>
            <p className="mt-1 text-[13px] leading-5">
              {primaryMessage}{" "}
              <span className="opacity-90">
                Seus lançamentos reais continuam liberados normalmente.
              </span>
            </p>

            <div className="mt-2 flex flex-wrap items-center gap-3">
              {reserveWarnings.length > 0 && (
                <button
                  type="button"
                  onClick={() => setExpanded((v) => !v)}
                  className="inline-flex items-center gap-1 text-[12px] font-medium underline underline-offset-2 hover:opacity-80 cursor-pointer"
                >
                  {expanded ? (
                    <>
                      Ocultar detalhamento
                      <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                    </>
                  ) : (
                    <>
                      Ver detalhes do déficit ({reserveWarnings.length})
                      <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                    </>
                  )}
                </button>
              )}

              {onStartCoverageTransfer && (
                <button
                  type="button"
                  onClick={() =>
                    onStartCoverageTransfer(
                      primary.accountId,
                      primary.deficitMinor,
                    )}
                  className="inline-flex items-center text-[12px] font-semibold underline underline-offset-2 hover:opacity-80 cursor-pointer"
                >
                  Fazer transferência de cobertura
                </button>
              )}

              {onViewReserves && (
                <button
                  type="button"
                  onClick={onViewReserves}
                  className="inline-flex items-center text-[12px] font-medium underline underline-offset-2 hover:opacity-80 cursor-pointer"
                >
                  Ver reservas
                </button>
              )}
            </div>
          </div>
        </div>

        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Ocultar aviso temporariamente"
            className="p-1 rounded-[var(--radius-xs)] hover:bg-[var(--bg-surface)]/40 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {expanded && (
        <ul className="mt-3 pt-2.5 border-t border-[var(--semantic-warning-border)] space-y-1.5 text-[12px]">
          {reserveWarnings.map((item, idx) => {
            const deficitStr = item.deficitMinor !== undefined && item.currencyCode
              ? formatMinor(Math.abs(item.deficitMinor), item.currencyCode)
              : undefined;
            return (
              <li
                key={`${item.code}-${item.accountId ?? item.contextId ?? idx}`}
                className="flex flex-wrap items-center justify-between gap-2"
              >
                <span>
                  {item.code === "UNCOVERED_RESERVE_ACCOUNT"
                    ? "Nível 1 (Conta vinculada): "
                    : "Nível 2 (Liquidez do contexto): "}
                  {humanizeWarningText(
                    item,
                    resolveContextName(item.contextId),
                    resolveAccountName(item.accountId),
                    deficitStr,
                  )}
                </span>
                {deficitStr && (
                  <span className="font-semibold tabular-nums">
                    −{deficitStr}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

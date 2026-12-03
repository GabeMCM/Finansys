import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Info,
} from "lucide-react";
import type { ProactiveAlertDto } from "@finance/contracts";
import { sanitizeUserMessage } from "@/shared/errors/humanizeError.ts";
import { formatCivilDateBR, formatMinor } from "@/shared/money/moneyFormatters.ts";
import { ToneBadge } from "@/shared/ui/Badge.tsx";

export interface BudgetAlertsPanelProps {
  alerts: ProactiveAlertDto[];
  onInspectAlert?: (alert: ProactiveAlertDto) => void;
}

function severityOrder(severity: ProactiveAlertDto["severity"]): number {
  if (severity === "RED") return 0;
  if (severity === "AMBER") return 1;
  return 2;
}

function severityBadgeLabel(alert: ProactiveAlertDto): string {
  if (alert.code === "BUDGET_EXCEEDED_100") return "Estouro 100%+";
  if (alert.code === "BUDGET_WARNING_85") return "Atenção 85%+";
  if (alert.code === "NEGATIVE_CASH_RISK") return "Caixa negativo";
  if (alert.code === "INVOICE_OVERDUE") return "Fatura vencida";
  if (alert.code === "INVOICE_DUE_SOON") return "Fatura próxima";
  if (alert.code === "ENTRY_OVERDUE") return "Conta atrasada";
  if (alert.code === "ENTRY_DUE_SOON") return "Vencimento próximo";
  if (
    alert.code === "INDEXED_EXPENSE_DIVERGENCE" ||
    alert.code === "INDEXED_EXPENSE_POST_PAYMENT_DIVERGENCE"
  ) {
    return "Divergência pós-pagamento";
  }
  if (
    alert.code === "UNCOVERED_RESERVE_ACCOUNT" ||
    alert.code === "UNCOVERED_RESERVE_CONTEXT"
  ) {
    return "Reserva descoberta";
  }
  return alert.severity === "RED"
    ? "Crítico"
    : alert.severity === "AMBER"
    ? "Preventivo"
    : "Informativo";
}

function formatAlertPercent(alert: ProactiveAlertDto): string | null {
  const bps = alert.usagePercentBps;
  if (bps === null || bps === undefined) return null;
  if (
    alert.code === "INDEXED_EXPENSE_DIVERGENCE" ||
    alert.code === "INDEXED_EXPENSE_POST_PAYMENT_DIVERGENCE"
  ) {
    const pct = (bps / 100).toLocaleString("pt-BR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return `${pct}% sobre receita`;
  }
  const pct = (bps / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  });
  return `${pct}% do previsto`;
}

export function BudgetAlertsPanel({
  alerts,
  onInspectAlert,
}: BudgetAlertsPanelProps) {
  const sorted = [...alerts].sort(
    (a, b) => severityOrder(a.severity) - severityOrder(b.severity),
  );

  return (
    <section
      aria-label="Alertas proativos de orçamento e caixa"
      className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4 flex flex-col justify-between gap-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
            Radar de Atenção Financeira
          </h2>
          <p className="text-[12px] text-[var(--text-secondary)]">
            Sinalização preventiva não-bloqueante em 85% (âmbar) e 100% (vermelho).
          </p>
        </div>
        {sorted.length > 0 && (
          <span className="tabular-nums text-[12px] font-semibold px-2 py-0.5 rounded-full bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[var(--text-secondary)]">
            {sorted.length}
          </span>
        )}
      </div>

      {sorted.length === 0 ? (
        <div className="rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] px-3.5 py-4 flex items-center gap-2.5 text-[13px] text-[var(--text-secondary)]">
          <CheckCircle2
            className="w-4 h-4 shrink-0 text-[var(--semantic-income)]"
            aria-hidden="true"
          />
          <span>
            Nenhum estouro orçamentário ou risco de caixa identificado neste período.
          </span>
        </div>
      ) : (
        <ul className="space-y-2 max-h-[340px] overflow-y-auto pr-0.5">
          {sorted.map((alert, idx) => {
            const isRed = alert.severity === "RED";
            const isAmber = alert.severity === "AMBER";
            const containerStyle = isRed
              ? "bg-[var(--semantic-expense-bg)] border-[var(--semantic-expense-border)]"
              : isAmber
              ? "bg-[var(--semantic-warning-bg)] border-[var(--semantic-warning-border)]"
              : "bg-[var(--bg-surface-subtle)] border-[var(--border-hairline)]";
            const tone = isRed ? "expense" : isAmber ? "warning" : "neutral";
            const Icon = isRed
              ? AlertCircle
              : isAmber
              ? AlertTriangle
              : Info;
            const iconColor = isRed
              ? "text-[var(--semantic-expense)]"
              : isAmber
              ? "text-[var(--semantic-warning)]"
              : "text-[var(--text-secondary)]";

            const title = sanitizeUserMessage(
              alert.title,
              severityBadgeLabel(alert),
            );
            const message = sanitizeUserMessage(
              alert.message,
              "Verifique o consumo orçamentário ou o saldo projetado deste item.",
            );
            const usageLabel = formatAlertPercent(alert);
            const amountLabel =
              alert.amountMinor !== null &&
                alert.amountMinor !== undefined &&
                alert.currencyCode
                ? formatMinor(alert.amountMinor, alert.currencyCode)
                : null;

            return (
              <li key={`${alert.code}-${alert.entityId ?? idx}-${idx}`}>
                <button
                  type="button"
                  onClick={() => onInspectAlert?.(alert)}
                  className={`w-full text-left rounded-[var(--radius-sm)] border px-3 py-2.5 transition-opacity hover:opacity-95 cursor-pointer ${containerStyle}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 mt-0.5 ${iconColor}`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <ToneBadge tone={tone}>
                            {severityBadgeLabel(alert)}
                          </ToneBadge>
                          {alert.contextName && (
                            <span className="text-[11px] font-medium text-[var(--text-secondary)] truncate">
                              {alert.contextName}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[13px] font-semibold text-[var(--text-primary)] leading-snug">
                          {title}
                        </p>
                        <p className="mt-0.5 text-[12px] text-[var(--text-secondary)] leading-relaxed">
                          {message}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-secondary)] tabular-nums">
                          {usageLabel && (
                            <span className="font-semibold">{usageLabel}</span>
                          )}
                          {amountLabel && <span>{amountLabel}</span>}
                          {alert.dueDate && (
                            <span>Data: {formatCivilDateBR(alert.dueDate)}</span>
                          )}
                        </div>
                      </div>
                    </div>
                    {onInspectAlert && (
                      <ArrowRight
                        className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)] mt-1"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

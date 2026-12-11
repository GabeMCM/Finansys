import { useState } from "react";
import { AlertTriangle, Check, Plus } from "lucide-react";
import type { IndexedExpenseDivergenceDto } from "@finance/contracts";
import { indexedExpensesApi } from "@/shared/api/services.ts";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { formatCivilDateBR, formatMinor } from "@/shared/money/moneyFormatters.ts";
import { ToneBadge } from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";

export interface IndexedDivergenceBannerProps {
  divergences: IndexedExpenseDivergenceDto[];
  canCreateEntry?: boolean;
  canUpdateEntry?: boolean;
  compact?: boolean;
  onResolved: (
    action: "complement" | "dismiss",
    divergence: IndexedExpenseDivergenceDto,
  ) => void;
  onInspectExpense?: (entryId: string, contextId: string) => void;
}

export function IndexedDivergenceBanner({
  divergences,
  canCreateEntry = true,
  canUpdateEntry = true,
  compact = false,
  onResolved,
  onInspectExpense,
}: IndexedDivergenceBannerProps) {
  const { pushToast } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);

  const openList = divergences.filter((d) => d.status === "OPEN");
  if (openList.length === 0) return null;

  async function handleCreateComplement(div: IndexedExpenseDivergenceDto) {
    setBusyId(div.id);
    try {
      const { data } = await indexedExpensesApi.createComplement(div.id, {});
      pushToast({
        tone: "success",
        title: "Ajuste complementar lançado",
        message: `Criada obrigação pendente de ${formatMinor(
          Math.abs(div.differenceMinor),
          div.currencyCode,
        )} preservando o pagamento original intacto.`,
      });
      onResolved("complement", data.divergence);
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleDismiss(div: IndexedExpenseDivergenceDto) {
    setBusyId(div.id);
    try {
      const { data } = await indexedExpensesApi.dismissDivergence(div.id, {});
      pushToast({
        tone: "info",
        message:
          "Alerta dispensado. A movimentação paga no extrato permanece preservada.",
      });
      onResolved("dismiss", data);
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section
      role="status"
      aria-label="Alertas de divergência pós-pagamento em despesas percentuais"
      className="bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] border-l-[3px] border-l-[var(--semantic-warning-accent)] rounded-[var(--radius-md)] p-3.5 space-y-3 text-[var(--semantic-warning)]"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <div className="text-[13px] font-semibold">
            {openList.length === 1
              ? "Receita base alterada após pagamento de despesa percentual"
              : `${openList.length} despesas percentuais com diferença após mudança na receita`}
          </div>
          <p className="text-[12px] text-[var(--text-secondary)] mt-0.5 leading-relaxed">
            Movimentações já pagas no extrato bancário nunca são reescritas automaticamente. Você pode lançar a diferença ou dispensar o aviso.
          </p>
        </div>
      </div>

      <div className="space-y-2.5">
        {openList.map((div) => {
          const busy = busyId === div.id;
          const isPositiveDiff = div.differenceMinor > 0;
          return (
            <div
              key={div.id}
              className="rounded-[var(--radius-sm)] border border-[var(--semantic-warning-border)] bg-[var(--bg-surface)] p-3 text-[var(--text-primary)] space-y-2.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {onInspectExpense ? (
                      <button
                        type="button"
                        onClick={() =>
                          onInspectExpense(div.expenseEntryId, div.contextId)}
                        className="text-[13px] font-semibold text-[var(--text-primary)] hover:text-[var(--accent-link)] hover:underline cursor-pointer text-left"
                      >
                        {div.expenseDescription}
                      </button>
                    ) : (
                      <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                        {div.expenseDescription}
                      </span>
                    )}
                    <ToneBadge tone="accent">{div.formulaLabelPT}</ToneBadge>
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Mês de referência {formatCivilDateBR(div.expenseCompetenceDate)}
                    {div.expenseSettlementDate
                      ? ` · Pago em ${formatCivilDateBR(div.expenseSettlementDate)}`
                      : ""}
                  </div>
                </div>
              </div>

              <div
                className={`grid ${
                  compact ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-3"
                } gap-2 p-2.5 rounded-[var(--radius-xs)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[12px] tabular-nums`}
              >
                <div>
                  <span className="block text-[11px] text-[var(--text-muted)]">
                    Valor pago (preservado)
                  </span>
                  <strong className="text-[var(--text-primary)]">
                    {formatMinor(div.paidAmountMinor, div.currencyCode)}
                  </strong>
                </div>
                <div>
                  <span className="block text-[11px] text-[var(--text-muted)]">
                    Novo valor teórico
                  </span>
                  <strong className="text-[var(--text-primary)]">
                    {formatMinor(div.theoreticalAmountMinor, div.currencyCode)}
                  </strong>
                </div>
                <div>
                  <span className="block text-[11px] text-[var(--text-muted)]">
                    Diferença apurada
                  </span>
                  <strong
                    className={
                      isPositiveDiff
                        ? "text-[var(--semantic-expense)]"
                        : "text-[var(--semantic-income)]"
                    }
                  >
                    {formatMinor(div.differenceMinor, div.currencyCode, {
                      signed: true,
                    })}
                  </strong>
                </div>
              </div>

              {!isPositiveDiff && (
                <p className="text-[11px] text-[var(--text-secondary)]">
                  O pagamento registrado excede o novo valor calculado. Caso necessário, revise ou estorne o lançamento diretamente no extrato.
                </p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2">
                {canUpdateEntry && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    iconLeft={<Check className="w-3.5 h-3.5" aria-hidden="true" />}
                    onClick={() => void handleDismiss(div)}
                  >
                    Dispensar
                  </Button>
                )}
                {isPositiveDiff && canCreateEntry && (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    loading={busy}
                    iconLeft={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
                    onClick={() => void handleCreateComplement(div)}
                  >
                    Lançar ajuste complementar
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

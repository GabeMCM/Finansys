import { type FormEvent, useEffect, useRef, useState } from "react";
import { Globe } from "lucide-react";
import type { CreditCardInvoiceDetailDto } from "@finance/contracts";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { cardsApi } from "@/shared/api/services.ts";
import {
  humanizeUnknownError,
  humanizeWarningText,
} from "@/shared/errors/humanizeError.ts";
import {
  formatCivilDateBR,
  formatMinor,
  formatRateBR,
} from "@/shared/money/moneyFormatters.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";

export interface FxReconciliationModalProps {
  open: boolean;
  onClose: () => void;
  invoiceId: string;
  cardCurrencyCode: string;
  internationalPurchases: CreditCardInvoiceDetailDto["internationalPurchases"];
  onSuccess: (updatedDetail: CreditCardInvoiceDetailDto) => void;
}

export function FxReconciliationModal({
  open,
  onClose,
  invoiceId,
  cardCurrencyCode,
  internationalPurchases,
  onSuccess,
}: FxReconciliationModalProps) {
  const { pushToast } = useToast();
  const [finalAmounts, setFinalAmounts] = useState<Record<string, number | null>>(
    {},
  );
  const [notesByPurchase, setNotesByPurchase] = useState<Record<string, string>>(
    {},
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const prevOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;
    if (!justOpened) return;
    const initAmounts: Record<string, number | null> = {};
    const initNotes: Record<string, string> = {};
    for (const p of internationalPurchases) {
      initAmounts[p.purchaseId] = p.effectiveCardAmountMinor;
      initNotes[p.purchaseId] = "";
    }
    setFinalAmounts(initAmounts);
    setNotesByPurchase(initNotes);
    setErrorMsg(null);
  }, [open, internationalPurchases]);

  async function handleSubmit(e?: FormEvent) {
    e?.preventDefault();
    setErrorMsg(null);

    const items = [];
    for (const p of internationalPurchases) {
      const val = finalAmounts[p.purchaseId];
      if (val === null || val === undefined || val <= 0) {
        setErrorMsg(
          `Informe um valor final válido maior que zero para "${p.description}".`,
        );
        return;
      }
      items.push({
        purchaseId: p.purchaseId,
        finalCardAmountMinor: val,
        notes: notesByPurchase[p.purchaseId]?.trim() || null,
      });
    }

    if (items.length === 0) return;

    setSubmitting(true);
    try {
      const res = await cardsApi.reconcileFx(invoiceId, { items });
      const limitWarn = res.warnings.find(
        (w) => w.code === "CREDIT_CARD_LIMIT_EXCEEDED",
      );
      pushToast({
        tone: limitWarn ? "warning" : "success",
        title: "Conferência cambial aplicada",
        message: limitWarn
          ? humanizeWarningText(limitWarn)
          : "O valor final cobrado foi ajustado na fatura preservando a moeda original.",
      });
      onSuccess(res.data);
      onClose();
    } catch (err) {
      setErrorMsg(humanizeUnknownError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Conferência Cambial da Fatura"
      subtitle="Informe o valor final cobrado no extrato bancário. O valor original em moeda estrangeira permanece preservado."
      maxWidthClass="max-w-[740px]"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            loading={submitting}
            onClick={() => void handleSubmit()}
          >
            Confirmar Ajuste Cambial
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="p-2.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-secondary)] flex items-start gap-2">
          <Globe className="w-4 h-4 text-[var(--accent-link)] shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            A diferença entre a estimativa inicial e o valor final do extrato
            gera um item explícito de{" "}
            <strong className="text-[var(--text-primary)]">
              Ajuste Cambial / Encargo Internacional
            </strong>{" "}
            na fatura e no DRE do vencimento.
          </span>
        </div>

        <div className="space-y-3">
          {internationalPurchases.map((p) => {
            const finalVal = finalAmounts[p.purchaseId] ?? null;
            const adjustment =
              finalVal !== null ? finalVal - p.estimatedCardAmountMinor : 0;

            return (
              <div
                key={p.purchaseId}
                className="p-3.5 rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                      {p.description}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] font-mono-ledger">
                      {formatCivilDateBR(p.purchaseDate)} · Original:{" "}
                      <strong>
                        {formatMinor(
                          p.originalAmountMinor,
                          p.originalCurrencyCode,
                        )}
                      </strong>{" "}
                      (taxa inicial {formatRateBR(p.initialExchangeRate, 4)})
                    </div>
                  </div>
                  <div className="text-right text-[12px]">
                    <div className="text-[var(--text-muted)]">
                      Estimativa inicial
                    </div>
                    <div className="font-medium tabular-nums text-[var(--text-primary)]">
                      {formatMinor(p.estimatedCardAmountMinor, cardCurrencyCode)}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[1.2fr_1fr] gap-3 items-end">
                  <CurrencyInput
                    id={`fx-final-${p.purchaseId}`}
                    label="Valor final cobrado na fatura"
                    helpId="fxReconcile.finalAmount"
                    required
                    currencyCode={cardCurrencyCode}
                    valueMinor={finalVal}
                    onChangeMinor={(next) =>
                      setFinalAmounts((prev) => ({
                        ...prev,
                        [p.purchaseId]: next,
                      }))}
                  />

                  <div className="p-2 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[12px] flex items-center justify-between">
                    <span className="text-[var(--text-secondary)]">
                      Ajuste resultante:
                    </span>
                    <span
                      className={`font-semibold tabular-nums ${
                        adjustment > 0
                          ? "text-[var(--semantic-expense)]"
                          : adjustment < 0
                          ? "text-[var(--semantic-income)]"
                          : "text-[var(--text-muted)]"
                      }`}
                    >
                      {adjustment === 0
                        ? "Sem variação"
                        : formatMinor(adjustment, cardCurrencyCode, {
                          signed: true,
                        })}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] border border-[var(--semantic-expense-border)] text-[13px] text-[var(--semantic-expense)]"
          >
            {errorMsg}
          </div>
        )}
      </form>
    </Modal>
  );
}

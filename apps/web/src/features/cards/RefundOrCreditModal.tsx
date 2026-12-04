import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import type {
  CategoryDto,
  CreditCardInvoiceSummaryDto,
} from "@finance/contracts";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { cardsApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  formatCivilDateBR,
  formatMinor,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { HelpTip, LabelWithHelp } from "@/shared/ui/HelpTip.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";
import { formatInvoiceMonthLabel } from "./cardLabels.tsx";

export interface RefundOrCreditModalProps {
  open: boolean;
  onClose: () => void;
  mode: "PURCHASE_REFUND" | "INVOICE_CREDIT";
  invoiceId: string;
  currencyCode: string;
  openInvoices: CreditCardInvoiceSummaryDto[];
  categories: CategoryDto[];
  contextTimezone?: string;
  purchase?: {
    purchaseId: string;
    description: string;
    suggestedAmountMinor?: number;
  } | null;
  onSuccess: () => void;
}

export function RefundOrCreditModal({
  open,
  onClose,
  mode,
  invoiceId,
  currencyCode,
  openInvoices,
  categories,
  contextTimezone,
  purchase,
  onSuccess,
}: RefundOrCreditModalProps) {
  const { pushToast } = useToast();
  const today = todayCivilDate(contextTimezone);

  const expenseCategories = useMemo(
    () =>
      categories.filter(
        (c) => c.isActive && c.nature === "EXPENSE" && !c.parentId,
      ),
    [categories],
  );

  // Modo Estorno de Compra
  const [refundType, setRefundType] = useState<"FULL" | "PARTIAL">("FULL");
  const [refundAmountMinor, setRefundAmountMinor] = useState<number | null>(
    null,
  );
  const [targetInvoiceId, setTargetInvoiceId] = useState("");
  const [refundDate, setRefundDate] = useState(today);
  const [reason, setReason] = useState("");

  // Modo Crédito / Reembolso Avulso
  const [creditDescription, setCreditDescription] = useState("");
  const [creditAmountMinor, setCreditAmountMinor] = useState<number | null>(
    null,
  );
  const [categoryId, setCategoryId] = useState("");
  const [creditNotes, setCreditNotes] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const prevOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;
    if (!justOpened) return;
    setRefundType("FULL");
    setRefundAmountMinor(purchase?.suggestedAmountMinor ?? null);
    const defaultOpen = openInvoices.some((i) => i.id === invoiceId)
      ? invoiceId
      : openInvoices[0]?.id ?? "";
    setTargetInvoiceId(defaultOpen);
    setRefundDate(today);
    setReason("");
    setCreditDescription("");
    setCreditAmountMinor(null);
    setCategoryId(expenseCategories[0]?.id ?? "");
    setCreditNotes("");
    setErrorMsg(null);
  }, [open, mode, invoiceId, today, purchase?.purchaseId, openInvoices, expenseCategories]);

  useEffect(() => {
    if (!open || mode !== "INVOICE_CREDIT") return;
    if (!categoryId && expenseCategories[0]) {
      setCategoryId(expenseCategories[0].id);
    }
  }, [open, mode, categoryId, expenseCategories]);

  async function handleSubmit(e?: FormEvent) {
    e?.preventDefault();
    setErrorMsg(null);

    if (mode === "PURCHASE_REFUND") {
      if (!purchase) return;
      if (
        refundType === "PARTIAL" &&
        (!refundAmountMinor || refundAmountMinor <= 0)
      ) {
        setErrorMsg("Informe um valor de estorno parcial maior que zero.");
        return;
      }
      if (reason.trim().length < 3) {
        setErrorMsg("Informe o motivo do estorno (mínimo de 3 caracteres).");
        return;
      }

      setSubmitting(true);
      try {
        const res = await cardsApi.refundPurchase(purchase.purchaseId, {
          amountMinor: refundType === "PARTIAL"
            ? refundAmountMinor ?? undefined
            : undefined,
          targetInvoiceId: targetInvoiceId || undefined,
          refundDate,
          reason: reason.trim(),
        });
        pushToast({
          tone: "success",
          title: "Estorno registrado",
          message:
            res.data.cancelledOpenItemsCount > 0
              ? `${res.data.cancelledOpenItemsCount} parcela(s) futura(s) aberta(s) cancelada(s) e limite recomposto.`
              : "Crédito de estorno aplicado na fatura aberta e limite recomposto.",
        });
        onSuccess();
        onClose();
      } catch (err) {
        setErrorMsg(humanizeUnknownError(err).message);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Modo INVOICE_CREDIT
    if (!creditDescription.trim()) {
      setErrorMsg("Informe a descrição do crédito ou reembolso.");
      return;
    }
    if (!creditAmountMinor || creditAmountMinor <= 0) {
      setErrorMsg("Informe um valor de crédito maior que zero.");
      return;
    }
    if (!categoryId) {
      setErrorMsg("Selecione uma categoria para abater no DRE.");
      return;
    }

    setSubmitting(true);
    try {
      await cardsApi.createInvoiceCredit(invoiceId, {
        description: creditDescription.trim(),
        amountMinor: creditAmountMinor,
        categoryId,
        occurredDate: refundDate,
        notes: creditNotes.trim() || null,
      });
      pushToast({
        tone: "success",
        title: "Crédito lançado na fatura",
        message: `${formatMinor(creditAmountMinor, currencyCode)} abatido da fatura aberta e recomposto no limite.`,
      });
      onSuccess();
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
      title={
        mode === "PURCHASE_REFUND"
          ? "Estornar Compra no Cartão"
          : "Lançar Crédito / Reembolso na Fatura"
      }
      subtitle={
        mode === "PURCHASE_REFUND"
          ? purchase?.description
          : "Abate o valor devido da fatura aberta atual e recompõe o limite disponível."
      }
      maxWidthClass="max-w-[520px]"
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
            {mode === "PURCHASE_REFUND"
              ? "Confirmar Estorno"
              : "Lançar Crédito"}
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {mode === "PURCHASE_REFUND" ? (
          <>
            <p className="p-2.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-secondary)]">
              Parcelas futuras ainda abertas serão removidas. Valores referentes
              a faturas já fechadas ou pagas entrarão como crédito abatendo a
              fatura aberta atual.
            </p>

            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <span className="text-[12px] font-medium text-[var(--text-secondary)]">
                  Modalidade do estorno
                </span>
                <HelpTip topicId="refund.fullVsPartial" />
              </div>
              <div
                role="radiogroup"
                aria-label="Modalidade do estorno"
                className="grid grid-cols-2 gap-2"
              >
                <label className="flex items-center gap-2 p-2.5 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[13px] cursor-pointer">
                  <input
                    type="radio"
                    name="refund-type"
                    checked={refundType === "FULL"}
                    onChange={() => setRefundType("FULL")}
                    className="accent-[var(--accent-primary)]"
                  />
                  <span>Estorno integral</span>
                </label>
                <label className="flex items-center gap-2 p-2.5 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[13px] cursor-pointer">
                  <input
                    type="radio"
                    name="refund-type"
                    checked={refundType === "PARTIAL"}
                    onChange={() => setRefundType("PARTIAL")}
                    className="accent-[var(--accent-primary)]"
                  />
                  <span>Estorno parcial</span>
                </label>
              </div>
            </div>

            {refundType === "PARTIAL" && (
              <CurrencyInput
                id="ref-partial-amount"
                label="Valor a estornar"
                required
                currencyCode={currencyCode}
                valueMinor={refundAmountMinor}
                onChangeMinor={setRefundAmountMinor}
              />
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="ref-date"
                  className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
                >
                  Data do estorno{" "}
                  <span className="text-[var(--semantic-expense)]">*</span>
                </label>
                <input
                  id="ref-date"
                  type="date"
                  value={refundDate}
                  onChange={(e) => setRefundDate(e.target.value)}
                  className="ledger-input font-mono-ledger text-[13px]"
                />
              </div>

              {openInvoices.length > 0 && (
                <div>
                  <label
                    htmlFor="ref-target-inv"
                    className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
                  >
                    Fatura aberta para crédito
                  </label>
                  <select
                    id="ref-target-inv"
                    value={targetInvoiceId}
                    onChange={(e) => setTargetInvoiceId(e.target.value)}
                    className="ledger-input text-[13px]"
                  >
                    {openInvoices.map((inv) => (
                      <option key={inv.id} value={inv.id}>
                        {formatInvoiceMonthLabel(inv.referenceYearMonth, "short")}{" "}
                        (Venc. {formatCivilDateBR(inv.dueDate)})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="ref-reason"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Motivo do estorno{" "}
                <span className="text-[var(--semantic-expense)]">*</span>
              </label>
              <input
                id="ref-reason"
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Ex.: Devolução de mercadoria, cobrança duplicada"
                className="ledger-input text-[13px]"
              />
            </div>
          </>
        ) : (
          <>
            <div>
              <label
                htmlFor="cr-description"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Descrição do crédito{" "}
                <span className="text-[var(--semantic-expense)]">*</span>
              </label>
              <input
                id="cr-description"
                type="text"
                value={creditDescription}
                onChange={(e) => setCreditDescription(e.target.value)}
                placeholder="Ex.: Reembolso loja, Estorno de assinatura"
                className="ledger-input"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <CurrencyInput
                id="cr-amount"
                label="Valor do crédito"
                required
                currencyCode={currencyCode}
                valueMinor={creditAmountMinor}
                onChangeMinor={setCreditAmountMinor}
              />

              <div>
                <label
                  htmlFor="cr-date"
                  className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
                >
                  Data{" "}
                  <span className="text-[var(--semantic-expense)]">*</span>
                </label>
                <input
                  id="cr-date"
                  type="date"
                  value={refundDate}
                  onChange={(e) => setRefundDate(e.target.value)}
                  className="ledger-input font-mono-ledger text-[13px]"
                />
              </div>
            </div>

            <div>
              <LabelWithHelp
                htmlFor="cr-category"
                label="Categoria redutora no DRE"
                required
                topicId="refund.creditCategory"
              />
              <select
                id="cr-category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="ledger-input text-[13px]"
              >
                {expenseCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="cr-notes"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                Observação (opcional)
              </label>
              <input
                id="cr-notes"
                type="text"
                value={creditNotes}
                onChange={(e) => setCreditNotes(e.target.value)}
                placeholder="Ex.: Protocolo de atendimento"
                className="ledger-input text-[13px]"
              />
            </div>
          </>
        )}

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

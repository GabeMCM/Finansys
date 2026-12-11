import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { FastForward } from "lucide-react";
import type {
  AnticipatableInstallmentItemDto,
  CreditCardDto,
  CreditCardInvoiceSummaryDto,
} from "@finance/contracts";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { cardsApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { formatCivilDateBR, formatMinor } from "@/shared/money/moneyFormatters.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { LabelWithHelp } from "@/shared/ui/HelpTip.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";
import { formatInvoiceMonthLabel } from "./cardLabels.tsx";

export interface AnticipateInstallmentsModalProps {
  open: boolean;
  onClose: () => void;
  purchaseId: string;
  purchaseDescription: string;
  card: CreditCardDto;
  invoices: CreditCardInvoiceSummaryDto[];
  defaultTargetInvoiceId: string;
  onSuccess: () => void;
}

export function AnticipateInstallmentsModal({
  open,
  onClose,
  purchaseId,
  purchaseDescription,
  card,
  invoices,
  defaultTargetInvoiceId,
  onSuccess,
}: AnticipateInstallmentsModalProps) {
  const { pushToast } = useToast();

  const fallbackOpenInvoices = useMemo(
    () =>
      invoices
        .filter((inv) => inv.status === "OPEN")
        .sort((a, b) => a.referenceYearMonth.localeCompare(b.referenceYearMonth)),
    [invoices],
  );

  const [targetInvoiceId, setTargetInvoiceId] = useState(defaultTargetInvoiceId);
  const [rawInstallments, setRawInstallments] = useState<
    AnticipatableInstallmentItemDto[]
  >([]);
  const [serverTargetInvoices, setServerTargetInvoices] = useState<
    CreditCardInvoiceSummaryDto[] | null
  >(null);
  const [selectedNos, setSelectedNos] = useState<number[]>([]);
  const [discountMinor, setDiscountMinor] = useState<number | null>(0);
  const [notes, setNotes] = useState("");
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const prevOpenRef = useRef(false);

  const openInvoices = useMemo(() => {
    const source = serverTargetInvoices ?? fallbackOpenInvoices;
    return [...source]
      .filter((inv) => inv.status === "OPEN")
      .sort((a, b) => a.referenceYearMonth.localeCompare(b.referenceYearMonth));
  }, [serverTargetInvoices, fallbackOpenInvoices]);

  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;
    if (!justOpened) return;
    const validTarget = fallbackOpenInvoices.some(
      (i) => i.id === defaultTargetInvoiceId,
    )
      ? defaultTargetInvoiceId
      : fallbackOpenInvoices[0]?.id ?? "";
    setTargetInvoiceId(validTarget);
    setRawInstallments([]);
    setServerTargetInvoices(null);
    setSelectedNos([]);
    setDiscountMinor(0);
    setNotes("");
    setErrorMsg(null);
  }, [open, defaultTargetInvoiceId, fallbackOpenInvoices]);

  // Chamada única e direta (elimina loop N+1 em parcelamentos até 120x)
  useEffect(() => {
    if (!open || !purchaseId) return;
    let active = true;
    setLoadingOptions(true);
    setErrorMsg(null);

    void cardsApi
      .getAnticipatableInstallments(purchaseId)
      .then((res) => {
        if (!active) return;
        const { installments, availableTargetInvoices } = res.data;
        setRawInstallments(installments);
        setServerTargetInvoices(availableTargetInvoices);

        const sortedTargets = [...availableTargetInvoices]
          .filter((inv) => inv.status === "OPEN")
          .sort((a, b) =>
            a.referenceYearMonth.localeCompare(b.referenceYearMonth)
          );

        setTargetInvoiceId((prev) => {
          if (prev && sortedTargets.some((inv) => inv.id === prev)) {
            return prev;
          }
          if (
            defaultTargetInvoiceId &&
            sortedTargets.some((inv) => inv.id === defaultTargetInvoiceId)
          ) {
            return defaultTargetInvoiceId;
          }
          return sortedTargets[0]?.id ?? "";
        });
      })
      .catch((err) => {
        if (!active) return;
        setRawInstallments([]);
        setErrorMsg(humanizeUnknownError(err).message);
      })
      .finally(() => {
        if (active) setLoadingOptions(false);
      });

    return () => {
      active = false;
    };
  }, [open, purchaseId, defaultTargetInvoiceId]);

  const targetInvoice = useMemo(
    () => openInvoices.find((i) => i.id === targetInvoiceId) ?? null,
    [openInvoices, targetInvoiceId],
  );

  const futureOptions = useMemo(() => {
    if (!targetInvoice) return [];
    return rawInstallments
      .filter(
        (it) =>
          it.invoiceId !== targetInvoice.id &&
          it.invoiceReferenceYearMonth > targetInvoice.referenceYearMonth,
      )
      .sort((a, b) => a.installmentNo - b.installmentNo);
  }, [rawInstallments, targetInvoice]);

  // Seleciona automaticamente todas as parcelas futuras elegíveis ao carregar ou trocar fatura alvo
  useEffect(() => {
    if (!open) return;
    setSelectedNos(futureOptions.map((item) => item.installmentNo));
  }, [open, futureOptions]);

  const nominalSumMinor = useMemo(
    () =>
      futureOptions
        .filter((item) => selectedNos.includes(item.installmentNo))
        .reduce((acc, item) => acc + item.amountMinor, 0),
    [futureOptions, selectedNos],
  );

  const effectiveDiscountMinor = discountMinor ?? 0;
  const netImpactMinor = Math.max(0, nominalSumMinor - effectiveDiscountMinor);

  function toggleInstallment(no: number) {
    setSelectedNos((prev) =>
      prev.includes(no) ? prev.filter((n) => n !== no) : [...prev, no]
    );
  }

  async function handleSubmit(e?: FormEvent) {
    e?.preventDefault();
    setErrorMsg(null);

    if (!targetInvoiceId) {
      setErrorMsg("Selecione uma fatura aberta de destino.");
      return;
    }
    if (selectedNos.length === 0) {
      setErrorMsg("Selecione pelo menos uma parcela futura para antecipar.");
      return;
    }
    if (effectiveDiscountMinor < 0) {
      setErrorMsg("O desconto não pode ser negativo.");
      return;
    }
    if (effectiveDiscountMinor >= nominalSumMinor) {
      setErrorMsg(
        "O desconto por antecipação deve ser menor que a soma nominal das parcelas selecionadas.",
      );
      return;
    }

    setSubmitting(true);
    try {
      await cardsApi.anticipateInstallments(purchaseId, {
        installmentNos: selectedNos,
        targetInvoiceId,
        discountMinor: effectiveDiscountMinor,
        notes: notes.trim() || null,
      });
      pushToast({
        tone: "success",
        title: "Parcelas antecipadas",
        message:
          effectiveDiscountMinor > 0
            ? `${selectedNos.length} parcela(s) antecipada(s) com desconto de ${formatMinor(effectiveDiscountMinor, card.currencyCode)} recompondo o limite.`
            : `${selectedNos.length} parcela(s) movida(s) para a fatura selecionada.`,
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
      title="Antecipar Parcelas Futuras"
      subtitle={purchaseDescription}
      maxWidthClass="max-w-[580px]"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            loading={submitting}
            disabled={selectedNos.length === 0 || openInvoices.length === 0}
            iconLeft={<FastForward className="w-4 h-4" aria-hidden="true" />}
            onClick={() => void handleSubmit()}
          >
            Confirmar Antecipação
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <LabelWithHelp
            htmlFor="ant-target-invoice"
            label="Fatura alvo (Aberta)"
            topicId="anticipate.targetAndDiscount"
          />
          <select
            id="ant-target-invoice"
            value={targetInvoiceId}
            onChange={(e) => setTargetInvoiceId(e.target.value)}
            className="ledger-input text-[13px]"
          >
            {openInvoices.map((inv) => (
              <option key={inv.id} value={inv.id}>
                {formatInvoiceMonthLabel(inv.referenceYearMonth, "full")} ·
                Venc. {formatCivilDateBR(inv.dueDate)}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-[var(--text-primary)]">
              Parcelas futuras elegíveis
            </span>
            {futureOptions.length > 0 && (
              <div className="flex items-center gap-2 text-[12px]">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedNos(futureOptions.map((o) => o.installmentNo))}
                  className="text-[var(--accent-link)] hover:underline cursor-pointer"
                >
                  Selecionar todas futuras
                </button>
                <span className="text-[var(--text-muted)]">·</span>
                <button
                  type="button"
                  onClick={() => setSelectedNos([])}
                  className="text-[var(--text-secondary)] hover:underline cursor-pointer"
                >
                  Limpar
                </button>
              </div>
            )}
          </div>

          {loadingOptions ? (
            <p className="py-4 text-center text-[12px] text-[var(--text-muted)]">
              Localizando parcelas futuras em faturas abertas...
            </p>
          ) : futureOptions.length === 0 ? (
            <p className="p-3 rounded-[var(--radius-sm)] border border-dashed border-[var(--border-hairline)] text-[12px] text-[var(--text-secondary)]">
              Não há parcelas futuras em faturas abertas posteriores à fatura
              alvo selecionada.
            </p>
          ) : (
            <div className="max-h-52 overflow-y-auto border border-[var(--border-hairline)] rounded-[var(--radius-sm)] divide-y divide-[var(--border-hairline)]">
              {futureOptions.map((item) => {
                const no = item.installmentNo;
                const checked = selectedNos.includes(no);
                return (
                  <label
                    key={item.id}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-[13px] hover:bg-[var(--bg-surface-subtle)]/50 cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleInstallment(no)}
                        className="accent-[var(--accent-primary)]"
                      />
                      <span className="font-mono-ledger text-[12px] px-1.5 py-0.5 rounded-[var(--radius-xs)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)]">
                        {String(no).padStart(2, "0")}/
                        {String(item.totalInstallments).padStart(2, "0")}
                      </span>
                      <span className="text-[var(--text-secondary)]">
                        {formatInvoiceMonthLabel(
                          item.invoiceReferenceYearMonth,
                          "short",
                        )}{" "}
                        (Venc. {formatCivilDateBR(item.invoiceDueDate)})
                      </span>
                    </span>
                    <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                      {formatMinor(item.amountMinor, item.currencyCode)}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <CurrencyInput
          id="ant-discount"
          label="Desconto obtido na antecipação (opcional)"
          helpId="anticipate.targetAndDiscount"
          allowZero
          currencyCode={card.currencyCode}
          valueMinor={discountMinor}
          onChangeMinor={setDiscountMinor}
        />

        <div>
          <label
            htmlFor="ant-notes"
            className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
          >
            Observações (opcional)
          </label>
          <input
            id="ant-notes"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ex.: Antecipação solicitada no app do cartão"
            className="ledger-input text-[13px]"
          />
        </div>

        {selectedNos.length > 0 && (
          <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[12px] space-y-1.5">
            <div className="flex justify-between tabular-nums">
              <span className="text-[var(--text-secondary)]">
                Soma das parcelas selecionadas ({selectedNos.length}):
              </span>
              <span className="font-medium text-[var(--text-primary)]">
                {formatMinor(nominalSumMinor, card.currencyCode)}
              </span>
            </div>
            <div className="flex justify-between tabular-nums">
              <span className="text-[var(--text-secondary)]">
                Desconto por antecipação:
              </span>
              <span className="font-medium text-[var(--semantic-income)]">
                {effectiveDiscountMinor > 0
                  ? `−${formatMinor(effectiveDiscountMinor, card.currencyCode)}`
                  : formatMinor(0, card.currencyCode)}
              </span>
            </div>
            <div className="pt-1.5 border-t border-[var(--border-hairline)] flex justify-between font-semibold tabular-nums text-[var(--text-primary)]">
              <span>Impacto líquido na fatura alvo:</span>
              <span>+{formatMinor(netImpactMinor, card.currencyCode)}</span>
            </div>
            {effectiveDiscountMinor > 0 && (
              <p className="text-[11px] text-[var(--semantic-income)]">
                O desconto recompõe seu limite imediatamente e abate a despesa
                no mês de referência escolhido (DRE).
              </p>
            )}
          </div>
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

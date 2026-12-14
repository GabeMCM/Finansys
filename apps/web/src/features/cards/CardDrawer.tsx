import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, CreditCard, Info, Trash2 } from "lucide-react";
import { CurrencyRegistry } from "@finance/money";
import type {
  CreditCardDto,
  CurrencyDto,
  FinancialAccountDto,
} from "@finance/contracts";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { cardsApi } from "@/shared/api/services.ts";
import {
  humanizeUnknownError,
  humanizeWarningText,
} from "@/shared/errors/humanizeError.ts";
import {
  formatCivilDateBR,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { Drawer } from "@/shared/ui/Drawer.tsx";
import { LabelWithHelp } from "@/shared/ui/HelpTip.tsx";
import { ProtectedFieldNotice } from "@/shared/ui/SafeDeleteConfirmModal.tsx";
import {
  formatPercentRateForInput,
  normalizePercentRateInput,
  resolveCardCyclePreview,
} from "./cardLabels.tsx";

const FALLBACK_CURRENCIES = CurrencyRegistry.list(true);

export interface CardDrawerProps {
  open: boolean;
  onClose: () => void;
  contextId: string;
  contextCurrencyCode: string;
  contextTimezone?: string;
  accounts: FinancialAccountDto[];
  currencies: CurrencyDto[];
  editingCard?: CreditCardDto | null;
  onSuccess: (card: CreditCardDto) => void;
  onRequestDelete?: (card: CreditCardDto) => void;
}

export function CardDrawer({
  open,
  onClose,
  contextId,
  contextCurrencyCode,
  contextTimezone,
  accounts,
  currencies,
  editingCard = null,
  onSuccess,
  onRequestDelete,
}: CardDrawerProps) {
  const { pushToast } = useToast();
  const isEditing = Boolean(editingCard);
  const today = todayCivilDate(contextTimezone);

  const availableCurrencies = currencies.length > 0
    ? currencies
    : FALLBACK_CURRENCIES;

  const [name, setName] = useState("");
  const [issuer, setIssuer] = useState("");
  const [holderName, setHolderName] = useState("");
  const [lastFourDigits, setLastFourDigits] = useState("");
  const [currencyCode, setCurrencyCode] = useState(contextCurrencyCode);
  const [creditLimitMinor, setCreditLimitMinor] = useState<number | null>(null);
  const [closingDay, setClosingDay] = useState<number>(20);
  const [dueDay, setDueDay] = useState<number>(5);
  const [defaultPaymentAccountId, setDefaultPaymentAccountId] = useState("");

  const [ratesExpanded, setRatesExpanded] = useState(false);
  const [monthlyInterestRate, setMonthlyInterestRate] = useState("0");
  const [fineRate, setFineRate] = useState("0");
  const [iofAdditionalRate, setIofAdditionalRate] = useState("0");
  const [iofDailyRate, setIofDailyRate] = useState("0");

  const [submitting, setSubmitting] = useState(false);
  const [canEditCurrency, setCanEditCurrency] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const prevOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;
    if (!justOpened) return;
    setFormError(null);
    setFieldErrors({});
    if (editingCard) {
      const initialClean =
        editingCard.usedLimitMinor === 0 &&
        (!editingCard.currentInvoiceSummary ||
          (editingCard.currentInvoiceSummary.status === "OPEN" &&
            editingCard.currentInvoiceSummary.totalAmountMinor === 0 &&
            editingCard.currentInvoiceSummary.paidAmountMinor === 0));
      setCanEditCurrency(initialClean);
      setName(editingCard.name);
      setIssuer(editingCard.issuer ?? "");
      setHolderName(editingCard.holderName ?? "");
      setLastFourDigits(editingCard.lastFourDigits ?? "");
      setCurrencyCode(editingCard.currencyCode);
      setCreditLimitMinor(editingCard.creditLimitMinor);
      setClosingDay(editingCard.closingDay);
      setDueDay(editingCard.dueDay);
      setDefaultPaymentAccountId(editingCard.defaultPaymentAccountId ?? "");

      const hasRates =
        Number(editingCard.defaultMonthlyInterestRate) > 0 ||
        Number(editingCard.defaultFineRate) > 0 ||
        Number(editingCard.defaultIofAdditionalRate) > 0 ||
        Number(editingCard.defaultIofDailyRate) > 0;
      setRatesExpanded(hasRates);
      setMonthlyInterestRate(
        formatPercentRateForInput(editingCard.defaultMonthlyInterestRate),
      );
      setFineRate(formatPercentRateForInput(editingCard.defaultFineRate));
      setIofAdditionalRate(
        formatPercentRateForInput(editingCard.defaultIofAdditionalRate),
      );
      setIofDailyRate(
        formatPercentRateForInput(editingCard.defaultIofDailyRate),
      );
    } else {
      setName("");
      setIssuer("");
      setHolderName("");
      setLastFourDigits("");
      setCurrencyCode(contextCurrencyCode || "BRL");
      setCreditLimitMinor(null);
      setClosingDay(20);
      setDueDay(5);
      const firstMatching = accounts.find(
        (a) =>
          a.status === "ACTIVE" &&
          a.currencyCode === (contextCurrencyCode || "BRL"),
      );
      setDefaultPaymentAccountId(firstMatching?.id ?? "");
      setRatesExpanded(false);
      setMonthlyInterestRate("0");
      setFineRate("0");
      setIofAdditionalRate("0");
      setIofDailyRate("0");
      setCanEditCurrency(true);
    }
  }, [open, editingCard, contextCurrencyCode, accounts]);

  useEffect(() => {
    if (!open || !editingCard) return;
    let cancelled = false;
    void cardsApi
      .getDetail(editingCard.id)
      .then((res) => {
        if (cancelled) return;
        const hasHistory =
          editingCard.usedLimitMinor !== 0 ||
          res.data.invoices.some(
            (inv) =>
              inv.status !== "OPEN" ||
              inv.totalAmountMinor > 0 ||
              inv.paidAmountMinor > 0,
          );
        setCanEditCurrency(!hasHistory);
      })
      .catch(() => {
        // Fallback conservador já calculado pelo estado inicial
      });
    return () => {
      cancelled = true;
    };
  }, [open, editingCard]);

  const matchingAccounts = useMemo(
    () =>
      accounts.filter(
        (a) => a.status === "ACTIVE" && a.currencyCode === currencyCode,
      ),
    [accounts, currencyCode],
  );

  // Limpa conta padrão se moeda mudar para outra incompatível
  useEffect(() => {
    if (
      defaultPaymentAccountId &&
      !matchingAccounts.some((a) => a.id === defaultPaymentAccountId)
    ) {
      setDefaultPaymentAccountId("");
    }
  }, [matchingAccounts, defaultPaymentAccountId]);

  const cyclePreview = useMemo(
    () => resolveCardCyclePreview(closingDay, dueDay, today),
    [closingDay, dueDay, today],
  );

  async function handleSubmit(e?: FormEvent) {
    e?.preventDefault();
    setFormError(null);
    const errors: Record<string, string> = {};

    if (!name.trim()) {
      errors.name = "Informe um nome para identificar o cartão.";
    }
    const cleanDigits = lastFourDigits.trim();
    if (cleanDigits && !/^\d{4}$/.test(cleanDigits)) {
      errors.lastFourDigits = "Informe exatamente os 4 últimos dígitos.";
    }
    if (creditLimitMinor === null || creditLimitMinor < 0) {
      errors.creditLimitMinor = "Informe um limite de crédito válido.";
    }
    if (!Number.isInteger(closingDay) || closingDay < 1 || closingDay > 31) {
      errors.closingDay = "Escolha um dia entre 1 e 31.";
    }
    if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
      errors.dueDay = "Escolha um dia entre 1 e 31.";
    }

    const normInterest = normalizePercentRateInput(monthlyInterestRate);
    const normFine = normalizePercentRateInput(fineRate);
    const normIofAdd = normalizePercentRateInput(iofAdditionalRate);
    const normIofDaily = normalizePercentRateInput(iofDailyRate);

    if (normInterest === null) {
      errors.monthlyInterestRate = "Taxa de juros deve estar entre 0% e 100%.";
    }
    if (normFine === null) {
      errors.fineRate = "Multa deve estar entre 0% e 100%.";
    }
    if (normIofAdd === null) {
      errors.iofAdditionalRate = "IOF adicional deve estar entre 0% e 100%.";
    }
    if (normIofDaily === null) {
      errors.iofDailyRate = "IOF diário deve estar entre 0% e 100%.";
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      if (
        errors.monthlyInterestRate ||
        errors.fineRate ||
        errors.iofAdditionalRate ||
        errors.iofDailyRate
      ) {
        setRatesExpanded(true);
      }
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      if (editingCard) {
        const res = await cardsApi.update(editingCard.id, {
          name: name.trim(),
          issuer: issuer.trim() || null,
          holderName: holderName.trim() || null,
          lastFourDigits: cleanDigits || null,
          ...(canEditCurrency && currencyCode !== editingCard.currencyCode
            ? { currencyCode }
            : {}),
          creditLimitMinor: creditLimitMinor ?? 0,
          closingDay,
          dueDay,
          defaultPaymentAccountId: defaultPaymentAccountId || null,
          defaultMonthlyInterestRate: normInterest ?? "0",
          defaultFineRate: normFine ?? "0",
          defaultIofAdditionalRate: normIofAdd ?? "0",
          defaultIofDailyRate: normIofDaily ?? "0",
        });
        const limitWarn = res.warnings.find(
          (w) => w.code === "CREDIT_CARD_LIMIT_EXCEEDED",
        );
        pushToast({
          tone: limitWarn ? "warning" : "success",
          title: "Cartão atualizado",
          message: limitWarn
            ? humanizeWarningText(limitWarn)
            : "Parâmetros e fechamento do cartão atualizados com sucesso.",
        });
        onSuccess(res.data);
      } else {
        const res = await cardsApi.create(contextId, {
          name: name.trim(),
          issuer: issuer.trim() || null,
          holderName: holderName.trim() || null,
          lastFourDigits: cleanDigits || null,
          currencyCode,
          creditLimitMinor: creditLimitMinor ?? 0,
          closingDay,
          dueDay,
          defaultPaymentAccountId: defaultPaymentAccountId || null,
          defaultMonthlyInterestRate: normInterest ?? "0",
          defaultFineRate: normFine ?? "0",
          defaultIofAdditionalRate: normIofAdd ?? "0",
          defaultIofDailyRate: normIofDaily ?? "0",
        });
        pushToast({
          tone: "success",
          title: "Cartão cadastrado",
          message: `O cartão "${res.data.name}" está pronto para receber compras e faturas.`,
        });
        onSuccess(res.data);
      }
      onClose();
    } catch (err) {
      const h = humanizeUnknownError(err);
      setFormError(h.message);
      setFieldErrors(h.fieldErrors);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={isEditing ? `Editar cartão · ${editingCard?.name}` : "Novo Cartão de Crédito"}
      subtitle="Defina limite, dia de fechamento, vencimento e taxas opcionais para saldo não pago."
      widthClass="sm:max-w-[520px]"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div>
            {isEditing && editingCard && onRequestDelete && (
              <Button
                variant="danger"
                size="sm"
                iconLeft={<Trash2 className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => {
                  onClose();
                  onRequestDelete(editingCard);
                }}
              >
                Excluir definitivamente
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={submitting}
              onClick={() => void handleSubmit()}
            >
              {isEditing ? "Salvar alterações" : "Cadastrar cartão"}
            </Button>
          </div>
        </div>
      }
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4"
      >
        <div className="space-y-3">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
            <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Identidade e Ciclo do Cartão</span>
          </div>

          <div>
            <label
              htmlFor="cc-name"
              className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
            >
              Nome do cartão{" "}
              <span className="text-[var(--semantic-expense)]">*</span>
            </label>
            <input
              id="cc-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Cartão Principal, Nubank Empresa"
              className="ledger-input"
            />
            {fieldErrors.name && (
              <p className="mt-1 text-[12px] text-[var(--semantic-expense)]">
                {fieldErrors.name}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="cc-issuer"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                Instituição emissora
              </label>
              <input
                id="cc-issuer"
                type="text"
                value={issuer}
                onChange={(e) => setIssuer(e.target.value)}
                placeholder="Ex.: Itaú, Nubank"
                className="ledger-input text-[13px]"
              />
            </div>

            <div>
              <label
                htmlFor="cc-holder"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                Titular
              </label>
              <input
                id="cc-holder"
                type="text"
                value={holderName}
                onChange={(e) => setHolderName(e.target.value)}
                placeholder="Ex.: Carlos"
                className="ledger-input text-[13px]"
              />
            </div>

            <div>
              <label
                htmlFor="cc-digits"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                4 últimos dígitos
              </label>
              <input
                id="cc-digits"
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={lastFourDigits}
                onChange={(e) =>
                  setLastFourDigits(e.target.value.replace(/\D/g, "").slice(0, 4))}
                placeholder="4821"
                className="ledger-input font-mono-ledger text-[13px]"
              />
              {fieldErrors.lastFourDigits && (
                <p className="mt-1 text-[11px] text-[var(--semantic-expense)]">
                  {fieldErrors.lastFourDigits}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <LabelWithHelp
                htmlFor="cc-currency"
                label="Moeda principal"
                topicId="card.currency"
              />
              <select
                id="cc-currency"
                value={currencyCode}
                disabled={isEditing && !canEditCurrency}
                onChange={(e) => setCurrencyCode(e.target.value)}
                className="ledger-input text-[13px]"
              >
                {availableCurrencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} · {c.name}
                  </option>
                ))}
              </select>
              {isEditing && !canEditCurrency && (
                <ProtectedFieldNotice message="Este cartão já possui compras lançadas ou faturas movimentadas." />
              )}
            </div>

            <div>
              <CurrencyInput
                id="cc-limit"
                label="Limite total de crédito"
                helpId="card.creditLimit"
                required
                allowZero
                currencyCode={currencyCode}
                valueMinor={creditLimitMinor}
                onChangeMinor={setCreditLimitMinor}
                error={fieldErrors.creditLimitMinor}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <LabelWithHelp
                htmlFor="cc-closing-day"
                label="Dia de fechamento (1–31)"
                required
                topicId="card.closingDay"
              />
              <input
                id="cc-closing-day"
                type="number"
                min={1}
                max={31}
                value={closingDay}
                onChange={(e) => setClosingDay(Number(e.target.value))}
                className="ledger-input font-mono-ledger"
              />
              {fieldErrors.closingDay && (
                <p className="mt-1 text-[12px] text-[var(--semantic-expense)]">
                  {fieldErrors.closingDay}
                </p>
              )}
            </div>

            <div>
              <LabelWithHelp
                htmlFor="cc-due-day"
                label="Dia de vencimento (1–31)"
                required
                topicId="card.dueDay"
              />
              <input
                id="cc-due-day"
                type="number"
                min={1}
                max={31}
                value={dueDay}
                onChange={(e) => setDueDay(Number(e.target.value))}
                className="ledger-input font-mono-ledger"
              />
              {fieldErrors.dueDay && (
                <p className="mt-1 text-[12px] text-[var(--semantic-expense)]">
                  {fieldErrors.dueDay}
                </p>
              )}
            </div>
          </div>

          {cyclePreview && (
            <div className="p-2.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-secondary)] flex items-start gap-2">
              <Info
                className="w-4 h-4 text-[var(--accent-link)] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>
                Compras a partir do dia{" "}
                <strong className="text-[var(--text-primary)]">{closingDay}</strong>{" "}
                entram na fatura seguinte. Próximo fechamento:{" "}
                <strong className="font-mono-ledger text-[var(--text-primary)]">
                  {formatCivilDateBR(cyclePreview.nextClosingDate)}
                </strong>{" "}
                · Vencimento:{" "}
                <strong className="font-mono-ledger text-[var(--text-primary)]">
                  {formatCivilDateBR(cyclePreview.nextDueDate)}
                </strong>
                . Em meses curtos (fev), ajusta para o último dia sem alterar os
                meses seguintes.
              </span>
            </div>
          )}

          <div>
            <LabelWithHelp
              htmlFor="cc-default-account"
              label="Conta padrão para pagamento"
              topicId="card.defaultPaymentAccount"
            />
            <select
              id="cc-default-account"
              value={defaultPaymentAccountId}
              onChange={(e) => setDefaultPaymentAccountId(e.target.value)}
              className="ledger-input text-[13px]"
            >
              <option value="">Escolher na hora de pagar (opcional)</option>
              {matchingAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({acc.currencyCode})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Bloco 2: Parâmetros opcionais de encargos para rolagem (PD-03) */}
        <div className="border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
          <button
            type="button"
            onClick={() => setRatesExpanded((v) => !v)}
            aria-expanded={ratesExpanded}
            className="w-full px-3.5 py-2.5 bg-[var(--bg-surface-subtle)]/60 hover:bg-[var(--bg-surface-subtle)] flex items-center justify-between text-left cursor-pointer"
          >
            <div>
              <div className="text-[13px] font-medium text-[var(--text-primary)]">
                Taxas opcionais se deixar saldo em aberto (juros/multa/IOF)
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                Juros rotativo mensal, multa por atraso e IOF
              </div>
            </div>
            {ratesExpanded
              ? <ChevronDown className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />
              : <ChevronRight className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />}
          </button>

          {ratesExpanded && (
            <div className="p-3.5 space-y-3 border-t border-[var(--border-hairline)]">
              <p className="text-[12px] text-[var(--text-secondary)]">
                Estes percentuais servem apenas para pré-preencher a sugestão
                quando você precisar rolar parte de uma fatura. Você sempre
                poderá editar cada valor manualmente.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <LabelWithHelp
                    htmlFor="cc-rate-interest"
                    label="Juros rotativo mensal (%)"
                    topicId="card.rolloverRates"
                    labelClassName="block text-[12px] font-medium text-[var(--text-secondary)]"
                  />
                  <input
                    id="cc-rate-interest"
                    type="text"
                    inputMode="decimal"
                    value={monthlyInterestRate}
                    onChange={(e) => setMonthlyInterestRate(e.target.value)}
                    placeholder="Ex.: 12,50"
                    className="ledger-input font-mono-ledger text-[13px]"
                  />
                  {fieldErrors.monthlyInterestRate && (
                    <p className="mt-1 text-[11px] text-[var(--semantic-expense)]">
                      {fieldErrors.monthlyInterestRate}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="cc-rate-fine"
                    className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                  >
                    Multa por atraso (%)
                  </label>
                  <input
                    id="cc-rate-fine"
                    type="text"
                    inputMode="decimal"
                    value={fineRate}
                    onChange={(e) => setFineRate(e.target.value)}
                    placeholder="Ex.: 2,00"
                    className="ledger-input font-mono-ledger text-[13px]"
                  />
                  {fieldErrors.fineRate && (
                    <p className="mt-1 text-[11px] text-[var(--semantic-expense)]">
                      {fieldErrors.fineRate}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="cc-rate-iof-add"
                    className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                  >
                    IOF adicional (%)
                  </label>
                  <input
                    id="cc-rate-iof-add"
                    type="text"
                    inputMode="decimal"
                    value={iofAdditionalRate}
                    onChange={(e) => setIofAdditionalRate(e.target.value)}
                    placeholder="Ex.: 0,38"
                    className="ledger-input font-mono-ledger text-[13px]"
                  />
                  {fieldErrors.iofAdditionalRate && (
                    <p className="mt-1 text-[11px] text-[var(--semantic-expense)]">
                      {fieldErrors.iofAdditionalRate}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="cc-rate-iof-daily"
                    className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                  >
                    IOF diário (%)
                  </label>
                  <input
                    id="cc-rate-iof-daily"
                    type="text"
                    inputMode="decimal"
                    value={iofDailyRate}
                    onChange={(e) => setIofDailyRate(e.target.value)}
                    placeholder="Ex.: 0,0082"
                    className="ledger-input font-mono-ledger text-[13px]"
                  />
                  {fieldErrors.iofDailyRate && (
                    <p className="mt-1 text-[11px] text-[var(--semantic-expense)]">
                      {fieldErrors.iofDailyRate}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {formError && (
          <div
            role="alert"
            className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] border border-[var(--semantic-expense-border)] text-[13px] text-[var(--semantic-expense)]"
          >
            {formError}
          </div>
        )}
      </form>
    </Drawer>
  );
}

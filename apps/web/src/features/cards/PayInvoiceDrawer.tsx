import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Landmark, PiggyBank, RefreshCw, ShieldCheck } from "lucide-react";
import type {
  CreditCardDto,
  CreditCardInvoiceSummaryDto,
  FinancialAccountDto,
  ReserveDto,
  RolloverPreviewDto,
} from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { cardsApi, reservesApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  formatCivilDateBR,
  formatMinor,
  formatRateBR,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import { NeutralDreBadge } from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { Drawer } from "@/shared/ui/Drawer.tsx";
import { HelpTip, LabelWithHelp } from "@/shared/ui/HelpTip.tsx";
import {
  InlineAccountCreateModal,
  useMergedInlineAccounts,
} from "@/shared/ui/InlineAccountCreateModal.tsx";
import { PaymentMethodSelector } from "@/shared/ui/PaymentMethodSelector.tsx";
import { formatInvoiceMonthLabel } from "./cardLabels.tsx";

export interface PayInvoiceDrawerProps {
  open: boolean;
  onClose: () => void;
  card: CreditCardDto | null;
  invoice: CreditCardInvoiceSummaryDto | null;
  accounts: FinancialAccountDto[];
  contextTimezone?: string;
  onSuccess: () => void;
}

export function PayInvoiceDrawer({
  open,
  onClose,
  card,
  invoice,
  accounts,
  contextTimezone,
  onSuccess,
}: PayInvoiceDrawerProps) {
  const { hasPermission } = useAuth();
  const { contexts, accountsLoadError, refreshWorkspace } =
    useFinanceWorkspace();
  const { pushToast } = useToast();
  const today = todayCivilDate(contextTimezone);

  const canManageReserves = invoice
    ? hasPermission(invoice.contextId, "reserve:manage")
    : false;
  const canCreateAccount = invoice
    ? hasPermission(invoice.contextId, "account:write")
    : false;

  const {
    accounts: mergedAccounts,
    registerCreatedAccount,
  } = useMergedInlineAccounts(accounts);

  const [paidAmountMinor, setPaidAmountMinor] = useState<number | null>(null);
  const [accountId, setAccountId] = useState("");
  const [paymentMethodId, setPaymentMethodId] = useState("");
  const [paymentDate, setPaymentDate] = useState(today);
  const [createAccountOpen, setCreateAccountOpen] = useState(false);

  // Integração Reserva Financeira (PD-06)
  const [reserves, setReserves] = useState<ReserveDto[]>([]);
  const [useReserve, setUseReserve] = useState(false);
  const [selectedReserveId, setSelectedReserveId] = useState("");

  // Rolagem parcial (PD-03)
  const [partialMode, setPartialMode] = useState<"PARTIAL_KEEP" | "ROLLOVER">(
    "ROLLOVER",
  );
  const [rolloverPreview, setRolloverPreview] =
    useState<RolloverPreviewDto | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [fineMinor, setFineMinor] = useState<number | null>(0);
  const [interestMinor, setInterestMinor] = useState<number | null>(0);
  const [iofAdditionalMinor, setIofAdditionalMinor] = useState<number | null>(
    0,
  );
  const [iofDailyMinor, setIofDailyMinor] = useState<number | null>(0);
  const [notes, setNotes] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const matchingAccounts = useMemo(() => {
    if (!invoice) return [];
    return mergedAccounts.filter(
      (a) => a.status === "ACTIVE" && a.currencyCode === invoice.currencyCode,
    );
  }, [mergedAccounts, invoice]);

  const eligibleReserves = useMemo(() => {
    if (!invoice) return [];
    return reserves.filter(
      (r) =>
        r.status === "ACTIVE" &&
        r.accumulatedBalanceMinor > 0 &&
        r.currencyCode === invoice.currencyCode,
    );
  }, [reserves, invoice]);

  const selectedReserve = useMemo(
    () => eligibleReserves.find((r) => r.id === selectedReserveId) ?? null,
    [eligibleReserves, selectedReserveId],
  );

  const lastInitKeyRef = useRef<string | null>(null);

  // Reset somente quando abre ou muda fatura/cartão
  useEffect(() => {
    if (!open || !invoice || !card) {
      lastInitKeyRef.current = null;
      return;
    }
    const initKey = `${invoice.id}:${card.id}`;
    if (lastInitKeyRef.current === initKey) return;
    lastInitKeyRef.current = initKey;

    setPaidAmountMinor(invoice.remainingAmountMinor);
    const preferredAccount =
      (card.defaultPaymentAccountId &&
      matchingAccounts.some((a) => a.id === card.defaultPaymentAccountId)
        ? card.defaultPaymentAccountId
        : matchingAccounts[0]?.id) ?? "";
    setAccountId(preferredAccount);
    setPaymentMethodId("");
    setPaymentDate(today);
    setCreateAccountOpen(false);
    setUseReserve(false);
    setSelectedReserveId("");
    setPartialMode("ROLLOVER");
    setRolloverPreview(null);
    setFineMinor(0);
    setInterestMinor(0);
    setIofAdditionalMinor(0);
    setIofDailyMinor(0);
    setNotes("");
    setFormError(null);
  }, [open, invoice, card, matchingAccounts, today]);

  // Garante conta selecionada caso a lista de contas carregue após a abertura do drawer
  useEffect(() => {
    if (!open || !card) return;
    if (accountId && matchingAccounts.some((a) => a.id === accountId)) return;
    const preferred =
      (card.defaultPaymentAccountId &&
      matchingAccounts.some((a) => a.id === card.defaultPaymentAccountId)
        ? card.defaultPaymentAccountId
        : matchingAccounts[0]?.id) ?? "";
    if (preferred) {
      setAccountId(preferred);
    }
  }, [open, card, accountId, matchingAccounts]);

  // Carrega reservas elegíveis do contexto (PD-06)
  useEffect(() => {
    if (!open || !invoice || !canManageReserves) {
      setReserves([]);
      return;
    }
    let active = true;
    void reservesApi
      .list(invoice.contextId, { status: "ACTIVE" })
      .then((res) => {
        if (!active) return;
        const list = res.data.filter(
          (r) =>
            r.accumulatedBalanceMinor > 0 &&
            r.currencyCode === invoice.currencyCode,
        );
        setReserves(list);
        if (list.length > 0) {
          setSelectedReserveId((prev) =>
            list.some((r) => r.id === prev) ? prev : list[0].id
          );
        }
      })
      .catch(() => {
        if (active) setReserves([]);
      });
    return () => {
      active = false;
    };
  }, [open, invoice?.contextId, invoice?.currencyCode, canManageReserves]);

  const effectivePaidMinor = paidAmountMinor ?? 0;
  const isPartial = Boolean(
    invoice && effectivePaidMinor < invoice.remainingAmountMinor,
  );
  const canKeepPartial = Boolean(
    invoice && effectivePaidMinor > 0 && invoice.status !== "OPEN",
  );
  const effectivePartialAction = !canKeepPartial ? "ROLLOVER" : partialMode;
  const isRolloverActive = isPartial && effectivePartialAction === "ROLLOVER";

  // Carrega sugestão de encargos para rolagem via POST /rollover-preview com debounce (250ms)
  useEffect(() => {
    if (!open || !invoice || !isRolloverActive) {
      setRolloverPreview(null);
      setLoadingPreview(false);
      return;
    }
    if (effectivePaidMinor > invoice.remainingAmountMinor) return;

    let active = true;
    const timer = window.setTimeout(() => {
      setLoadingPreview(true);
      void cardsApi
        .rolloverPreview(invoice.id, {
          paidAmountMinor: effectivePaidMinor,
          paymentDate,
        })
        .then((res) => {
          if (!active) return;
          setRolloverPreview(res.data);
          setFineMinor(res.data.suggestedFineMinor);
          setInterestMinor(res.data.suggestedInterestMinor);
          setIofAdditionalMinor(res.data.suggestedIofAdditionalMinor);
          setIofDailyMinor(res.data.suggestedIofDailyMinor);
        })
        .catch(() => {
          if (active) setRolloverPreview(null);
        })
        .finally(() => {
          if (active) setLoadingPreview(false);
        });
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open, invoice?.id, invoice?.remainingAmountMinor, isRolloverActive, effectivePaidMinor, paymentDate]);

  if (!invoice || !card) return null;

  const rolledPrincipalMinor = Math.max(
    0,
    invoice.remainingAmountMinor - effectivePaidMinor,
  );
  const totalChargesMinor =
    (fineMinor ?? 0) +
    (interestMinor ?? 0) +
    (iofAdditionalMinor ?? 0) +
    (iofDailyMinor ?? 0);

  function handleRestoreSuggestedCharges() {
    if (!rolloverPreview) return;
    setFineMinor(rolloverPreview.suggestedFineMinor);
    setInterestMinor(rolloverPreview.suggestedInterestMinor);
    setIofAdditionalMinor(rolloverPreview.suggestedIofAdditionalMinor);
    setIofDailyMinor(rolloverPreview.suggestedIofDailyMinor);
  }

  function handleZeroAllCharges() {
    setFineMinor(0);
    setInterestMinor(0);
    setIofAdditionalMinor(0);
    setIofDailyMinor(0);
  }

  async function handleSubmit(e?: FormEvent) {
    e?.preventDefault();
    if (!invoice || !card) return;
    setFormError(null);

    if (effectivePaidMinor < 0) {
      setFormError("O valor pago não pode ser negativo.");
      return;
    }
    if (effectivePaidMinor > invoice.remainingAmountMinor) {
      setFormError(
        "O valor informado é maior do que o saldo pendente desta fatura.",
      );
      return;
    }
    if (effectivePaidMinor > 0 && !accountId) {
      setFormError(
        "Selecione a conta bancária que será debitada neste pagamento.",
      );
      return;
    }
    if (!isRolloverActive && effectivePaidMinor <= 0) {
      setFormError("Informe um valor maior que zero para registrar pagamento.");
      return;
    }
    if (useReserve && effectivePaidMinor > 0) {
      if (!selectedReserve) {
        setFormError("Selecione a reserva financeira que será utilizada.");
        return;
      }
      if (effectivePaidMinor > selectedReserve.accumulatedBalanceMinor) {
        setFormError(
          `Saldo insuficiente na reserva "${selectedReserve.name}" (disponível: ${formatMinor(selectedReserve.accumulatedBalanceMinor, selectedReserve.currencyCode)}).`,
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      if (isRolloverActive) {
        await cardsApi.confirmRollover(invoice.id, {
          accountId: effectivePaidMinor > 0 ? accountId : undefined,
          paymentMethodId:
            effectivePaidMinor > 0 ? paymentMethodId || null : null,
          paidAmountMinor: effectivePaidMinor,
          paymentDate,
          reserveId:
            useReserve && effectivePaidMinor > 0 && selectedReserve
              ? selectedReserve.id
              : undefined,
          fineMinor: fineMinor ?? 0,
          interestMinor: interestMinor ?? 0,
          iofAdditionalMinor: iofAdditionalMinor ?? 0,
          iofDailyMinor: iofDailyMinor ?? 0,
          notes: notes.trim() || null,
        });
        pushToast({
          tone: "success",
          title: "Rolagem parcial confirmada",
          message:
            totalChargesMinor > 0
              ? `Principal rolado mantido neutro no DRE e encargos de ${formatMinor(totalChargesMinor, invoice.currencyCode)} lançados na próxima fatura.`
              : "Saldo restante transferido para a próxima fatura sem encargos e sem dupla contagem no DRE.",
        });
      } else {
        await cardsApi.payInvoice(invoice.id, {
          accountId,
          paymentMethodId: paymentMethodId || null,
          amountMinor: effectivePaidMinor,
          paymentDate,
          reserveId: useReserve && selectedReserve
            ? selectedReserve.id
            : undefined,
          notes: notes.trim() || null,
        });
        pushToast({
          tone: "success",
          title:
            effectivePaidMinor >= invoice.remainingAmountMinor
              ? "Fatura quitada"
              : "Pagamento parcial registrado",
          message: useReserve && selectedReserve
            ? `Fatura liquidada com uso da reserva "${selectedReserve.name}" sem dupla redução do Saldo Livre.`
            : "Débito bancário registrado e limite do cartão recomposto sem duplicidade no DRE.",
        });
      }
      onSuccess();
      onClose();
    } catch (err) {
      setFormError(humanizeUnknownError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  const invLabel = formatInvoiceMonthLabel(invoice.referenceYearMonth, "full");

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={`Pagar / Rolar Fatura · ${invLabel}`}
      subtitle={`${card.name} · Vencimento ${formatCivilDateBR(invoice.dueDate)}`}
      widthClass="sm:max-w-[540px]"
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
            {isRolloverActive
              ? "Confirmar Pagamento & Rolagem"
              : effectivePaidMinor >= invoice.remainingAmountMinor
              ? "Confirmar Quitação Integral"
              : "Confirmar Pagamento Parcial"}
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {/* Resumo superior da fatura */}
        <div className="p-3.5 rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]/60 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
              Saldo pendente da fatura
            </div>
            <div className="text-[20px] font-semibold tabular-nums text-[var(--text-primary)]">
              {formatMinor(invoice.remainingAmountMinor, invoice.currencyCode)}
            </div>
          </div>
          <div className="text-right text-[12px] text-[var(--text-secondary)]">
            <div>Vencimento: {formatCivilDateBR(invoice.dueDate)}</div>
            <div>
              Total: {formatMinor(invoice.totalAmountMinor, invoice.currencyCode)}
            </div>
          </div>
        </div>

        {/* Valor pago agora + Atalho Pagar total */}
        <div className="space-y-1.5">
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <CurrencyInput
                id="pi-amount"
                label="Valor pago agora"
                helpId="entry.amount"
                required
                allowZero
                size="lg"
                currencyCode={invoice.currencyCode}
                valueMinor={paidAmountMinor}
                onChangeMinor={setPaidAmountMinor}
              />
            </div>
            {effectivePaidMinor !== invoice.remainingAmountMinor && (
              <Button
                variant="subtle"
                size="lg"
                onClick={() => setPaidAmountMinor(invoice.remainingAmountMinor)}
              >
                Pagar valor total
              </Button>
            )}
          </div>
          <p className="text-[11px] text-[var(--text-muted)]">
            Digite o valor total para quitar ou um valor menor (inclusive zero)
            para rolar o saldo restante.
          </p>
        </div>

        {/* Conta debitada e Data do pagamento */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <LabelWithHelp
                htmlFor="pi-account"
                label="Conta / Banco de saída"
                required={effectivePaidMinor > 0}
                topicId="payInvoice.account"
                className="flex items-center gap-1.5"
              />
              {canCreateAccount && effectivePaidMinor > 0 && (
                <button
                  type="button"
                  onClick={() => setCreateAccountOpen(true)}
                  className="text-[11px] font-semibold text-[var(--accent-link)] hover:underline cursor-pointer shrink-0"
                >
                  + Nova
                </button>
              )}
            </div>
            <select
              id="pi-account"
              value={accountId}
              disabled={effectivePaidMinor === 0}
              onChange={(e) => setAccountId(e.target.value)}
              className="ledger-input text-[13px]"
            >
              {matchingAccounts.length === 0 && (
                <option value="">
                  Nenhuma conta ativa em {invoice.currencyCode}
                </option>
              )}
              {matchingAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} · {formatMinor(acc.derivedCurrentBalanceMinor, acc.currencyCode)}
                </option>
              ))}
            </select>
            {matchingAccounts.length === 0 && effectivePaidMinor > 0 && (
              <div className="mt-1.5 p-2 rounded-[var(--radius-xs)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] space-y-1.5">
                <p>
                  {accountsLoadError
                    ? "Não foi possível carregar as contas deste perfil."
                    : `Você ainda não cadastrou uma conta em ${invoice.currencyCode} neste perfil.`}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {canCreateAccount && (
                    <Button
                      type="button"
                      variant="subtle"
                      size="sm"
                      iconLeft={<Landmark className="w-3.5 h-3.5" aria-hidden="true" />}
                      onClick={() => setCreateAccountOpen(true)}
                    >
                      + Cadastrar conta / banco
                    </Button>
                  )}
                  {accountsLoadError && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => void refreshWorkspace()}
                    >
                      Tentar recarregar contas
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>

          <div>
            <LabelWithHelp
              htmlFor="pi-date"
              label="Data do pagamento"
              required
              topicId="entryAction.settlementDate"
            />
            <input
              id="pi-date"
              type="date"
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className="ledger-input font-mono-ledger text-[13px]"
            />
          </div>
        </div>

        {effectivePaidMinor > 0 && accountId && (
          <PaymentMethodSelector
            contextId={invoice.contextId}
            accountId={accountId}
            accountName={matchingAccounts.find((a) => a.id === accountId)?.name}
            value={paymentMethodId}
            onChange={setPaymentMethodId}
            label="Forma de pagamento"
            allowEmptyOption
            emptyOptionLabel="Não informar"
            autoSelectDefault
            helpId="entry.paymentMethod"
            selectId="pi-payment-method"
          />
        )}

        {/* Uso Direto de Reserva Financeira (PD-06) */}
        {canManageReserves &&
          eligibleReserves.length > 0 &&
          effectivePaidMinor > 0 && (
          <div className="p-3.5 rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-2.5">
            <div className="flex items-center gap-1.5">
              <label className="flex items-center gap-2 text-[13px] font-medium text-[var(--text-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={useReserve}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setUseReserve(checked);
                    if (checked && !selectedReserveId && eligibleReserves[0]) {
                      setSelectedReserveId(eligibleReserves[0].id);
                    }
                  }}
                  className="accent-[var(--accent-primary)]"
                />
                <PiggyBank
                  className="w-4 h-4 text-[var(--flow-neutral)]"
                  aria-hidden="true"
                />
                <span>Quitar utilizando uma Reserva Financeira</span>
              </label>
              <HelpTip topicId="payInvoice.useReserve" />
            </div>

            {useReserve && (
              <div className="space-y-2 pt-1">
                <div>
                  <label
                    htmlFor="pi-reserve"
                    className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                  >
                    Reserva financeira
                  </label>
                  <select
                    id="pi-reserve"
                    value={selectedReserveId}
                    onChange={(e) => setSelectedReserveId(e.target.value)}
                    className="ledger-input text-[13px]"
                  >
                    {eligibleReserves.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} · Disponível:{" "}
                        {formatMinor(r.accumulatedBalanceMinor, r.currencyCode)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="p-2.5 rounded-[var(--radius-sm)] bg-[var(--flow-neutral-bg)] border border-[var(--flow-neutral-border)] text-[12px] text-[var(--flow-neutral)] flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Debita a conta bancária, abate a reserva escolhida e liquida
                    a fatura em 1 passo. O Saldo Livre não sofre redução dupla e
                    o DRE não é duplicado.
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Bloco Automático de Rolagem Parcial (PD-03) */}
        {isPartial && (
          <div className="p-3.5 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface-subtle)]/50 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                  Saldo restante após pagamento:{" "}
                  <span className="tabular-nums">
                    {formatMinor(rolledPrincipalMinor, invoice.currencyCode)}
                  </span>
                </span>
                <HelpTip topicId="payInvoice.partialVsRollover" />
              </div>
            </div>

            {canKeepPartial && (
              <div
                role="radiogroup"
                aria-label="Tratamento do saldo restante"
                className="grid grid-cols-1 gap-2"
              >
                <label className="flex items-start gap-2 p-2.5 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] cursor-pointer text-[12px]">
                  <input
                    type="radio"
                    name="partial-mode"
                    checked={partialMode === "PARTIAL_KEEP"}
                    onChange={() => setPartialMode("PARTIAL_KEEP")}
                    className="mt-0.5 accent-[var(--accent-primary)]"
                  />
                  <span>
                    <strong>Deixar como Parcialmente Paga</strong> — vou pagar o
                    restante ainda neste ciclo sem rolar encargos.
                  </span>
                </label>
                <label className="flex items-start gap-2 p-2.5 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] cursor-pointer text-[12px]">
                  <input
                    type="radio"
                    name="partial-mode"
                    checked={partialMode === "ROLLOVER"}
                    onChange={() => setPartialMode("ROLLOVER")}
                    className="mt-0.5 accent-[var(--accent-primary)]"
                  />
                  <span>
                    <strong>
                      Jogar saldo restante (
                      {formatMinor(rolledPrincipalMinor, invoice.currencyCode)})
                      para o próximo mês (Rolagem)
                    </strong>{" "}
                    — transfere o saldo e calcula juros e IOF editáveis.
                  </span>
                </label>
              </div>
            )}

            {isRolloverActive && (
              <div className="space-y-3 pt-1">
                <div className="p-2.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[12px] font-medium text-[var(--text-primary)]">
                      Principal rolado para a próxima fatura
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      Já contabilizado no DRE desta fatura ({invLabel})
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <NeutralDreBadge label="Neutro no DRE" />
                    <span className="text-[14px] font-semibold tabular-nums text-[var(--text-primary)]">
                      {formatMinor(rolledPrincipalMinor, invoice.currencyCode)}
                    </span>
                  </div>
                </div>

                {/* 4 Encargos Editáveis Linha a Linha */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                        Encargos financeiros sugeridos (100% editáveis)
                        {loadingPreview && (
                          <span className="ml-2 text-[11px] font-normal text-[var(--text-muted)]">
                            Calculando...
                          </span>
                        )}
                      </span>
                      <HelpTip topicId="payInvoice.rolloverCharges" />
                    </div>
                    <div className="flex items-center gap-2">
                      {rolloverPreview && (
                        <button
                          type="button"
                          onClick={handleRestoreSuggestedCharges}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-link)] hover:underline cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" aria-hidden="true" />
                          Recalcular sugestão
                        </button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={handleZeroAllCharges}
                      >
                        Zerar encargos
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <CurrencyInput
                      id="pi-fine"
                      label={`Multa (${formatRateBR(card.defaultFineRate, 2)}%)`}
                      allowZero
                      currencyCode={invoice.currencyCode}
                      valueMinor={fineMinor}
                      onChangeMinor={setFineMinor}
                    />
                    <CurrencyInput
                      id="pi-interest"
                      label={`Juros rotativos pro-rata (${formatRateBR(card.defaultMonthlyInterestRate, 2)}%/mês${rolloverPreview ? ` · ${rolloverPreview.daysBetweenDueDates}d` : ""})`}
                      allowZero
                      currencyCode={invoice.currencyCode}
                      valueMinor={interestMinor}
                      onChangeMinor={setInterestMinor}
                    />
                    <CurrencyInput
                      id="pi-iof-add"
                      label={`IOF adicional (${formatRateBR(card.defaultIofAdditionalRate, 2)}%)`}
                      allowZero
                      currencyCode={invoice.currencyCode}
                      valueMinor={iofAdditionalMinor}
                      onChangeMinor={setIofAdditionalMinor}
                    />
                    <CurrencyInput
                      id="pi-iof-daily"
                      label={`IOF diário (${formatRateBR(card.defaultIofDailyRate, 4)}%${rolloverPreview ? ` · ${rolloverPreview.daysBetweenDueDates}d` : ""})`}
                      allowZero
                      currencyCode={invoice.currencyCode}
                      valueMinor={iofDailyMinor}
                      onChangeMinor={setIofDailyMinor}
                    />
                  </div>
                </div>

                {/* Resumo da Próxima Fatura */}
                <div className="p-2.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[12px] space-y-1">
                  <div className="flex items-center justify-between font-semibold text-[var(--text-primary)] tabular-nums">
                    <span>Total transferido para próxima fatura:</span>
                    <span>
                      {formatMinor(
                        rolledPrincipalMinor + totalChargesMinor,
                        invoice.currencyCode,
                      )}
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                    {formatMinor(rolledPrincipalMinor, invoice.currencyCode)}{" "}
                    neutro no DRE +{" "}
                    {formatMinor(totalChargesMinor, invoice.currencyCode)} em{" "}
                    <strong>Encargos e Juros de Cartão</strong> (elegível no DRE
                    do próximo vencimento).
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        <div>
          <label
            htmlFor="pi-notes"
            className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
          >
            Observações (opcional)
          </label>
          <input
            id="pi-notes"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ex.: Pagamento pelo aplicativo do banco"
            className="ledger-input text-[13px]"
          />
        </div>

        {/* Nota de zero dupla contagem quando pagamento simples */}
        {!isRolloverActive && (
          <p className="text-[11px] text-[var(--text-muted)]">
            Pagar a fatura debita a conta bancária escolhida e recompõe o limite do cartão sem duplicar a despesa no Resultado (DRE).
          </p>
        )}

        {formError && (
          <div
            role="alert"
            className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] border border-[var(--semantic-expense-border)] text-[13px] text-[var(--semantic-expense)]"
          >
            {formError}
          </div>
        )}
      </form>

      <InlineAccountCreateModal
        open={createAccountOpen}
        contextId={invoice.contextId}
        contextName={
          contexts.find((c) => c.id === invoice.contextId)?.name
        }
        fixedCurrencyCode={invoice.currencyCode}
        contextTimezone={contextTimezone}
        onClose={() => setCreateAccountOpen(false)}
        onCreated={(created) => {
          registerCreatedAccount(created);
          setAccountId(created.id);
        }}
      />
    </Drawer>
  );
}

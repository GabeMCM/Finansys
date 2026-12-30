import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Info, Landmark, Percent, PiggyBank, ShieldCheck } from "lucide-react";
import type {
  FinancialAccountDto,
  FinancialEntryDto,
  FinancialWarning,
  LedgerMovementDto,
  PostReversalAction,
  ReserveDto,
  SettlementMode,
} from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { generateIdempotencyKey } from "@/shared/api/httpClient.ts";
import {
  type FinancialEntryViewDto,
  ledgerApi,
  reservesApi,
} from "@/shared/api/services.ts";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import {
  humanizeUnknownError,
  humanizeWarningText,
} from "@/shared/errors/humanizeError.ts";
import {
  formatCivilDateBR,
  formatMinor,
  formatVariancePair,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { HelpTip, LabelWithHelp } from "@/shared/ui/HelpTip.tsx";
import {
  InlineAccountCreateModal,
  useMergedInlineAccounts,
} from "@/shared/ui/InlineAccountCreateModal.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";
import { PaymentMethodSelector } from "@/shared/ui/PaymentMethodSelector.tsx";

export function SettleEntryModal({
  entry,
  accounts,
  contextTimezone,
  defaultUseReserve = false,
  canManageReserves = true,
  onClose,
  onSuccess,
}: {
  entry: FinancialEntryDto | null;
  accounts: FinancialAccountDto[];
  contextTimezone?: string;
  defaultUseReserve?: boolean;
  canManageReserves?: boolean;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const { hasPermission } = useAuth();
  const { contexts, accountsLoadError, refreshWorkspace } =
    useFinanceWorkspace();
  const { pushToast } = useToast();
  const {
    accounts: mergedAccounts,
    registerCreatedAccount,
  } = useMergedInlineAccounts(accounts);
  const activeAccounts = useMemo(
    () => mergedAccounts.filter((a) => a.status === "ACTIVE"),
    [mergedAccounts],
  );

  const [accountId, setAccountId] = useState("");
  const [paymentMethodId, setPaymentMethodId] = useState("");
  const [hasActivePaymentMethods, setHasActivePaymentMethods] = useState(false);
  const [createAccountOpen, setCreateAccountOpen] = useState(false);
  const [amountMinor, setAmountMinor] = useState<number | null>(null);
  const [settlementDate, setSettlementDate] = useState(
    todayCivilDate(contextTimezone),
  );
  const [mode, setMode] = useState<SettlementMode>("FINAL");
  const [notes, setNotes] = useState("");
  const [activeReserves, setActiveReserves] = useState<ReserveDto[]>([]);
  const [useReserve, setUseReserve] = useState(false);
  const [selectedReserveId, setSelectedReserveId] = useState("");
  const [reserveAmountMinor, setReserveAmountMinor] = useState<number | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const lastInitKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!entry) {
      lastInitKeyRef.current = null;
      return;
    }
    const initKey = `${entry.id}:${defaultUseReserve}`;
    if (lastInitKeyRef.current === initKey) return;
    lastInitKeyRef.current = initKey;

    let cancelled = false;
    const defaultAcc = activeAccounts.find((a) =>
      a.id === entry.expectedAccountId
    ) ??
      activeAccounts.find((a) => a.currencyCode === entry.currencyCode) ??
      activeAccounts[0];
    setAccountId(defaultAcc?.id ?? "");
    setPaymentMethodId(
      (entry as FinancialEntryViewDto).expectedPaymentMethodId ?? "",
    );
    setCreateAccountOpen(false);
    const remaining = entry.remainingAmountMinor > 0
      ? entry.remainingAmountMinor
      : entry.plannedAmountMinor;
    setAmountMinor(remaining > 0 ? remaining : null);
    setSettlementDate(todayCivilDate(contextTimezone));
    setMode("FINAL");
    setNotes("");
    setErrorMsg(null);
    setActiveReserves([]);
    setUseReserve(false);
    setSelectedReserveId("");
    setReserveAmountMinor(null);

    if (entry.entryKind === "EXPENSE" && canManageReserves) {
      reservesApi
        .list(entry.contextId, { status: "ACTIVE" })
        .then((res) => {
          if (cancelled) return;
          const eligible = Array.isArray(res?.data)
            ? res.data.filter(
              (r) =>
                r.accumulatedBalanceMinor > 0 &&
                r.currencyCode === entry.currencyCode,
            )
            : [];
          setActiveReserves(eligible);
          if (eligible.length > 0) {
            const first = eligible[0];
            setSelectedReserveId(first.id);
            setReserveAmountMinor(
              Math.min(first.accumulatedBalanceMinor, remaining),
            );
            if (defaultUseReserve) {
              setUseReserve(true);
              if (
                first.linkedAccountId &&
                activeAccounts.some((a) => a.id === first.linkedAccountId)
              ) {
                setAccountId(first.linkedAccountId);
              }
            }
          }
        })
        .catch(() => {
          if (!cancelled) setActiveReserves([]);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [entry, contextTimezone, defaultUseReserve, canManageReserves, activeAccounts]);

  // Se as contas carregarem após abertura do modal, pré-seleciona conta elegível sem perder o preenchimento
  useEffect(() => {
    if (!entry) return;
    if (accountId && activeAccounts.some((a) => a.id === accountId)) return;
    const fallbackAcc = activeAccounts.find((a) =>
      a.id === entry.expectedAccountId
    ) ??
      activeAccounts.find((a) => a.currencyCode === entry.currencyCode) ??
      activeAccounts[0];
    if (fallbackAcc) {
      setAccountId(fallbackAcc.id);
    }
  }, [entry, accountId, activeAccounts]);

  if (!entry) return null;

  const selectedReserve = activeReserves.find(
    (r) => r.id === selectedReserveId,
  ) ?? null;
  const isIncome = entry.entryKind === "INCOME";
  const selectedAccount = activeAccounts.find((a) => a.id === accountId) ?? null;
  const currencyMismatch = Boolean(
    selectedAccount && selectedAccount.currencyCode !== entry.currencyCode,
  );
  const canCreateAccount = hasPermission(entry.contextId, "account:write");

  const projectedSettled = entry.settledAmountMinor + (amountMinor ?? 0);
  const variance = formatVariancePair(
    entry.plannedAmountMinor,
    projectedSettled,
    entry.currencyCode,
  );
  const isLessThanPlanned = (amountMinor ?? 0) < entry.remainingAmountMinor;
  const isCrossYearOpenObligation =
    Number(entry.competenceDate.slice(0, 4)) <
      Number(settlementDate.slice(0, 4)) &&
    (entry.status === "PENDING" || entry.status === "PARTIALLY_SETTLED");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!entry) return;
    setErrorMsg(null);

    if (!accountId) {
      setErrorMsg(
        isIncome
          ? "Selecione a conta ou banco em que o valor entrou."
          : "Selecione a conta ou banco de onde o valor saiu.",
      );
      return;
    }
    if (hasActivePaymentMethods && !paymentMethodId) {
      setErrorMsg(
        "Selecione a forma de pagamento utilizada nesta conta (ou clique em + Nova forma).",
      );
      return;
    }
    if (amountMinor === null || amountMinor <= 0) {
      setErrorMsg(
        isIncome
          ? "Informe o valor efetivamente recebido."
          : "Informe o valor efetivamente pago.",
      );
      return;
    }

    if (useReserve && selectedReserve) {
      if (!reserveAmountMinor || reserveAmountMinor <= 0) {
        setErrorMsg("Informe o valor a utilizar da reserva selecionada.");
        return;
      }
      if (reserveAmountMinor > selectedReserve.accumulatedBalanceMinor) {
        setErrorMsg(
          "O valor informado excede o saldo disponível nesta reserva.",
        );
        return;
      }
      if (amountMinor < reserveAmountMinor) {
        setErrorMsg(
          "O valor total liquidado na conta deve ser maior ou igual ao valor utilizado da reserva.",
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      if (useReserve && selectedReserve && reserveAmountMinor) {
        await reservesApi.utilizeForExpense(selectedReserve.id, {
          reserveAmountMinor,
          totalSettlementAmountMinor: amountMinor,
          paymentAccountId: accountId,
          paymentMethodId: paymentMethodId || null,
          settlementDate,
          mode,
          notes: notes.trim() || null,
          existingEntryId: entry.id,
        });
        const extraFree = amountMinor - reserveAmountMinor;
        pushToast({
          tone: "success",
          title: "Despesa paga utilizando reserva",
          message: extraFree > 0
            ? `${
              formatMinor(reserveAmountMinor, selectedReserve.currencyCode)
            } abatidos da reserva e ${
              formatMinor(extraFree, entry.currencyCode)
            } complementados pelo Saldo Livre.`
            : `${
              formatMinor(reserveAmountMinor, selectedReserve.currencyCode)
            } abatidos da reserva "${selectedReserve.name}" sem dupla redução do Saldo Livre.`,
        });
      } else {
        await ledgerApi.settleEntry(entry.id, {
          accountId,
          paymentMethodId: paymentMethodId || null,
          amountMinor,
          settlementDate,
          mode,
          notes: notes.trim() || undefined,
        });
        pushToast({
          tone: "success",
          title: mode === "PARTIAL"
            ? isIncome
              ? "Recebimento parcial registrado"
              : "Pagamento parcial registrado"
            : isIncome
            ? "Recebimento registrado"
            : "Pagamento registrado",
          message: !variance.isZero && mode === "FINAL"
            ? `Valor previsto original preservado com diferença de ${variance.absoluteText}.`
            : "Saldo da conta atualizado na movimentação bancária.",
        });
      }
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
      open={Boolean(entry)}
      onClose={onClose}
      title={isIncome ? "Receber lançamento" : "Pagar lançamento"}
      subtitle={entry.description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            loading={submitting}
            onClick={(e) => void handleSubmit(e)}
          >
            {isIncome ? "Confirmar recebimento" : "Confirmar pagamento"}
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {entry.amountMode === "PERCENTAGE_OF_REVENUE" && entry.indexation && (
          <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--accent-primary-subtle)]/60 border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)] flex items-start gap-2">
            <Percent
              className="w-4 h-4 mt-0.5 shrink-0 text-[var(--accent-link)]"
              aria-hidden="true"
            />
            <div>
              <strong>{entry.indexation.formulaLabelPT}</strong>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                {entry.indexation.awaitingBaseRevenue
                  ? "Ainda aguardando receita base no mês de referência. Você pode confirmar qualquer valor pago livremente."
                  : "Valor sugerido pela fórmula percentual atual; caso pague outro valor, ambos permanecem visíveis."}
              </p>
            </div>
          </div>
        )}

        <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] grid grid-cols-3 gap-2 text-[12px]">
          <div>
            <span className="block text-[var(--text-muted)]">
              {entry.amountMode === "PERCENTAGE_OF_REVENUE"
                ? "Calculado (%)"
                : "Valor previsto"}
            </span>
            <strong className="tabular-nums text-[var(--text-primary)]">
              {formatMinor(entry.plannedAmountMinor, entry.currencyCode)}
            </strong>
          </div>
          <div>
            <span className="block text-[var(--text-muted)]">
              {isIncome ? "Já recebido" : "Já pago"}
            </span>
            <strong className="tabular-nums text-[var(--text-primary)]">
              {formatMinor(entry.settledAmountMinor, entry.currencyCode)}
            </strong>
          </div>
          <div>
            <span className="block text-[var(--text-muted)]">Em aberto</span>
            <strong className="tabular-nums text-[var(--text-primary)]">
              {formatMinor(entry.remainingAmountMinor, entry.currencyCode)}
            </strong>
          </div>
        </div>

        {isCrossYearOpenObligation && (
          <div className="p-2.5 rounded-[var(--radius-xs)] bg-[var(--flow-neutral-bg)] border border-[var(--flow-neutral-border)] text-[12px] text-[var(--flow-neutral)]">
            Conta mantida em aberto na virada de{" "}
            {entry.competenceDate.slice(0, 4)} — o registro no caixa atual
            preserva o mês de referência original (Resultado / DRE) sem exigir
            justificativa de ano encerrado.
          </div>
        )}

        <CurrencyInput
          id="settle-amount"
          label={isIncome ? "Valor efetivo recebido" : "Valor efetivo pago"}
          helpId="entry.amount"
          required
          currencyCode={entry.currencyCode}
          valueMinor={amountMinor}
          onChangeMinor={setAmountMinor}
        />

        {!variance.isZero && amountMinor !== null && (
          <div className="p-2.5 rounded-[var(--radius-xs)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-secondary)]">
            Diferença frente ao previsto:{" "}
            <strong className="tabular-nums text-[var(--text-primary)]">
              {variance.absoluteText} ({variance.percentText})
            </strong>
            . O valor previsto original não será sobrescrito.
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <LabelWithHelp
                htmlFor="settle-account"
                label={isIncome ? "Conta / Banco de entrada" : "Conta / Banco de saída"}
                topicId="entryAction.account"
                className="flex items-center gap-1.5"
                labelClassName="block text-[13px] font-medium text-[var(--text-primary)]"
              />
              {canCreateAccount && (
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
              id="settle-account"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="ledger-input text-[13px]"
            >
              {activeAccounts.length === 0 && (
                <option value="">Sem conta cadastrada</option>
              )}
              {activeAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ·{" "}
                  {formatMinor(acc.derivedCurrentBalanceMinor, acc.currencyCode)}
                </option>
              ))}
            </select>
            {activeAccounts.length === 0 && (
              <div className="mt-1.5 p-2 rounded-[var(--radius-xs)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] space-y-1.5">
                <p>
                  {accountsLoadError
                    ? "Não foi possível carregar as contas deste perfil."
                    : "Você ainda não cadastrou uma conta ou carteira neste perfil."}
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
            {currencyMismatch && selectedAccount && (
              <p className="mt-1 flex items-center gap-1 text-[11px] text-[var(--semantic-warning)]">
                <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                Moeda diferente da conta ({selectedAccount.currencyCode} vs {entry.currencyCode}). Escolha uma conta em {entry.currencyCode}.
              </p>
            )}
          </div>

          <div>
            <LabelWithHelp
              htmlFor="settle-date"
              label={isIncome ? "Data do recebimento" : "Data do pagamento"}
              topicId="entryAction.settlementDate"
              labelClassName="block text-[13px] font-medium text-[var(--text-primary)]"
            />
            <input
              id="settle-date"
              type="date"
              value={settlementDate}
              onChange={(e) => setSettlementDate(e.target.value)}
              className="ledger-input font-mono-ledger text-[13px]"
            />
          </div>
        </div>

        <PaymentMethodSelector
          contextId={entry.contextId}
          accountId={accountId}
          accountName={selectedAccount?.name}
          value={paymentMethodId}
          onChange={setPaymentMethodId}
          label="Forma de pagamento"
          required
          autoSelectDefault
          allowEmptyOption={false}
          helpId="entry.paymentMethod"
          selectId="settle-payment-method"
          onMethodsLoaded={(list) =>
            setHasActivePaymentMethods(list.length > 0)}
        />

        {isLessThanPlanned && (
          <div className="space-y-2 p-3 rounded-[var(--radius-sm)] border border-[var(--border-hairline)]">
            <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--text-primary)]">
              <span>Como tratar a diferença abaixo do valor em aberto?</span>
              <HelpTip topicId="entryAction.settlementMode" />
            </div>
            <label className="flex items-start gap-2 text-[12px] cursor-pointer">
              <input
                type="radio"
                name="settle-mode"
                checked={mode === "FINAL"}
                onChange={() => setMode("FINAL")}
                className="mt-0.5 accent-[var(--accent-primary)]"
              />
              <span>
                <strong>Quitar conta totalmente:</strong> encerra o lançamento
                com este valor (registra economia ou diferença).
              </span>
            </label>
            <label className="flex items-start gap-2 text-[12px] cursor-pointer">
              <input
                type="radio"
                name="settle-mode"
                checked={mode === "PARTIAL"}
                onChange={() => setMode("PARTIAL")}
                className="mt-0.5 accent-[var(--accent-primary)]"
              />
              <span>
                <strong>{isIncome ? "Receber só uma parte:" : "Pagar só uma parte:"}</strong>{" "}
                mantém o saldo restante em aberto para pagamento futuro.
              </span>
            </label>
          </div>
        )}

        {entry.entryKind === "EXPENSE" && activeReserves.length > 0 && (
          <div className="p-3 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]/50 space-y-2.5">
            <div className="flex items-center gap-1.5">
              <label className="flex items-center gap-2 text-[12px] font-medium text-[var(--text-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={useReserve}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setUseReserve(checked);
                    if (checked && selectedReserve) {
                      const maxCap = Math.min(
                        selectedReserve.accumulatedBalanceMinor,
                        amountMinor ?? entry.remainingAmountMinor,
                      );
                      setReserveAmountMinor(maxCap > 0 ? maxCap : null);
                      if (
                        selectedReserve.linkedAccountId &&
                        activeAccounts.some(
                          (a) => a.id === selectedReserve.linkedAccountId,
                        )
                      ) {
                        setAccountId(selectedReserve.linkedAccountId);
                      }
                    }
                  }}
                  className="accent-[var(--accent-primary)]"
                />
                <PiggyBank
                  className="w-3.5 h-3.5 text-[var(--flow-neutral)]"
                  aria-hidden="true"
                />
                <span>Pagar utilizando uma reserva financeira</span>
              </label>
              <HelpTip topicId="entry.useReserve" />
            </div>

            {useReserve && selectedReserve && (
              <div className="space-y-2.5 pt-2 border-t border-[var(--border-hairline)]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="settle-reserve-id"
                      className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                    >
                      Reserva utilizada
                    </label>
                    <select
                      id="settle-reserve-id"
                      value={selectedReserveId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setSelectedReserveId(nextId);
                        const nextRes = activeReserves.find((r) =>
                          r.id === nextId
                        );
                        if (nextRes) {
                          const targetAmt = amountMinor ??
                            entry.remainingAmountMinor;
                          setReserveAmountMinor(
                            Math.min(nextRes.accumulatedBalanceMinor, targetAmt),
                          );
                          if (
                            nextRes.linkedAccountId &&
                            activeAccounts.some(
                              (a) => a.id === nextRes.linkedAccountId,
                            )
                          ) {
                            setAccountId(nextRes.linkedAccountId);
                          }
                        }
                      }}
                      className="ledger-input text-[12px]"
                    >
                      {activeReserves.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} (
                          {formatMinor(
                            r.accumulatedBalanceMinor,
                            r.currencyCode,
                          )}
                          )
                        </option>
                      ))}
                    </select>
                  </div>

                  <CurrencyInput
                    id="settle-reserve-amount"
                    label="Valor abatido da reserva"
                    currencyCode={selectedReserve.currencyCode}
                    valueMinor={reserveAmountMinor}
                    onChangeMinor={setReserveAmountMinor}
                  />
                </div>

                {amountMinor !== null && reserveAmountMinor !== null && (
                  <div className="flex items-start gap-1.5 text-[11px] text-[var(--text-secondary)]">
                    <ShieldCheck
                      className="w-3.5 h-3.5 text-[var(--semantic-income)] mt-0.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      {amountMinor > reserveAmountMinor
                        ? `Pagamento misto: ${
                          formatMinor(
                            reserveAmountMinor,
                            selectedReserve.currencyCode,
                          )
                        } sairão da reserva e ${
                          formatMinor(
                            amountMinor - reserveAmountMinor,
                            entry.currencyCode,
                          )
                        } do Saldo Livre.`
                        : `100% coberto pela reserva "${selectedReserve.name}" — Saldo Livre preservado sem redução dupla.`}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div>
          <label
            htmlFor="settle-notes"
            className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
          >
            Observação (opcional)
          </label>
          <input
            id="settle-notes"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ex.: Pagamento via PIX com desconto"
            className="ledger-input text-[13px]"
          />
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] text-[13px] text-[var(--semantic-expense)]"
          >
            {errorMsg}
          </div>
        )}
      </form>

      <InlineAccountCreateModal
        open={createAccountOpen}
        contextId={entry.contextId}
        contextName={
          contexts.find((c) => c.id === entry.contextId)?.name
        }
        defaultCurrencyCode={entry.currencyCode}
        contextTimezone={contextTimezone}
        onClose={() => setCreateAccountOpen(false)}
        onCreated={(created) => {
          registerCreatedAccount(created);
          setAccountId(created.id);
        }}
      />
    </Modal>
  );
}

export function ReasonActionModal({
  open,
  title,
  subtitle,
  confirmLabel,
  placeholder,
  danger = false,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  subtitle: string;
  confirmLabel: string;
  placeholder: string;
  danger?: boolean;
  onClose: () => void;
  onConfirm: (
    reason: string,
    closedCycleOverrideReason?: string,
  ) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [closedOverrideReason, setClosedOverrideReason] = useState("");
  const [needsClosedOverride, setNeedsClosedOverride] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const prevOpenRef = useRef(false);

  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (open && !wasOpen) {
      setReason("");
      setClosedOverrideReason("");
      setNeedsClosedOverride(false);
      setErrorMsg(null);
    }
  }, [open]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (reason.trim().length < 3) {
      setErrorMsg("Informe uma justificativa com pelo menos 3 caracteres.");
      return;
    }
    if (needsClosedOverride && closedOverrideReason.trim().length < 5) {
      setErrorMsg(
        "Informe o motivo para alterar um ano já encerrado (mín. 5 caracteres).",
      );
      return;
    }
    setSubmitting(true);
    try {
      await onConfirm(
        reason.trim(),
        closedOverrideReason.trim() || undefined,
      );
      onClose();
    } catch (err) {
      const msg = humanizeUnknownError(err).message;
      if (msg.toLowerCase().includes("intervenção excepcional")) {
        setNeedsClosedOverride(true);
      }
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Voltar
          </Button>
          <Button
            variant={danger ? "danger" : "primary"}
            loading={submitting}
            onClick={(e) => void handleSubmit(e)}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
        <div>
          <LabelWithHelp
            htmlFor="reason-input"
            label="Justificativa auditável"
            required
            topicId="entryAction.auditReason"
          />
          <textarea
            id="reason-input"
            rows={3}
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={placeholder}
            className="ledger-input min-h-[80px]"
          />
        </div>
        {needsClosedOverride && (
          <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] space-y-1.5">
            <LabelWithHelp
              htmlFor="closed-override-modal-input"
              label="Motivo para alterar um ano já encerrado *"
              topicId="entry.closedCycleOverrideReason"
              className="flex items-center gap-1.5"
              labelClassName="block text-[12px] font-semibold text-[var(--semantic-warning)]"
            />
            <textarea
              id="closed-override-modal-input"
              rows={2}
              value={closedOverrideReason}
              onChange={(e) => setClosedOverrideReason(e.target.value)}
              placeholder="Explique o motivo da correção neste mês de referência encerrado"
              className="ledger-input min-h-[60px] text-[13px]"
            />
          </div>
        )}
        {errorMsg && (
          <div
            role="alert"
            className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] text-[13px] text-[var(--semantic-expense)]"
          >
            {errorMsg}
          </div>
        )}
      </form>
    </Modal>
  );
}

const IGNORE_REASON_CHIPS = [
  "Não ocorreu neste mês",
  "Isenção / cortesia",
  "Serviço suspenso",
] as const;

export function isEntryIgnorable(entry: FinancialEntryDto): boolean {
  return (
    (entry.status === "PLANNED" || entry.status === "PENDING") &&
    entry.settledAmountMinor === 0 &&
    entry.originType !== "COMMITMENT" &&
    !entry.commitmentId
  );
}

export function IgnoreEntryModal({
  entry,
  variant = "default",
  onClose,
  onSuccess,
}: {
  entry: FinancialEntryDto | null;
  variant?: "default" | "recurrence";
  onClose: () => void;
  onSuccess: (updated: FinancialEntryDto) => void | Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [closedOverrideReason, setClosedOverrideReason] = useState("");
  const [needsClosedOverride, setNeedsClosedOverride] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const lastEntryIdRef = useRef<string | null>(null);
  const submittingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!entry) {
      lastEntryIdRef.current = null;
      return;
    }
    if (lastEntryIdRef.current === entry.id) return;
    lastEntryIdRef.current = entry.id;
    setReason("");
    setClosedOverrideReason("");
    setNeedsClosedOverride(false);
    setErrorMsg(null);
  }, [entry]);

  if (!entry) return null;

  const [compYear, compMonth] = (entry.competenceDate ?? "").split("-");
  const monthLabel = compYear && compMonth ? `${compMonth}/${compYear}` : "este mês";

  function handleClose() {
    if (submittingRef.current) return;
    onClose();
  }

  async function handleConfirm(e: FormEvent) {
    e.preventDefault();
    if (!entry || submittingRef.current) return;
    setErrorMsg(null);

    if (needsClosedOverride && closedOverrideReason.trim().length < 5) {
      setErrorMsg(
        "Informe o motivo para alterar um ano já encerrado (mín. 5 caracteres).",
      );
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const { data: updated } = await ledgerApi.ignoreEntry(entry.id, {
        reason: reason.trim() || undefined,
        closedCycleOverrideReason: closedOverrideReason.trim() || undefined,
      });
      await onSuccess(updated);
      if (mountedRef.current) onClose();
    } catch (err) {
      if (!mountedRef.current) return;
      const uiErr = humanizeUnknownError(err);
      if (uiErr.code === "CLOSED_CYCLE_JUSTIFICATION_REQUIRED") {
        setNeedsClosedOverride(true);
      }
      setErrorMsg(uiErr.message);
    } finally {
      submittingRef.current = false;
      if (mountedRef.current) setSubmitting(false);
    }
  }

  return (
    <Modal
      open={Boolean(entry)}
      onClose={handleClose}
      title={variant === "recurrence" ? "Ignorar este mês?" : "Ignorar esta previsão?"}
      subtitle={`${entry.description} · ${formatMinor(entry.plannedAmountMinor, entry.currencyCode)} · Venc. ${formatCivilDateBR(entry.dueDate)}`}
      maxWidthClass="max-w-[460px]"
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={submitting}>
            Voltar
          </Button>
          <Button
            variant="subtle"
            loading={submitting}
            onClick={(e) => void handleConfirm(e)}
          >
            Confirmar e ignorar
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => void handleConfirm(e)} className="space-y-3.5">
        <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-secondary)] space-y-1">
          <p>
            Ela sai das pendências, do saldo comprometido e do previsto do mês.
            Você pode restaurar quando quiser.
          </p>
          {entry.recurrenceRuleId && (
            <p className="text-[var(--text-primary)] font-medium">
              Ignora apenas {monthLabel}. Os próximos meses da recorrência
              continuam normalmente.
            </p>
          )}
          {entry.entryKind === "INCOME" && (
            <p className="text-[var(--text-primary)]">
              Despesas vinculadas a % desta receita serão recalculadas
              automaticamente.
            </p>
          )}
        </div>

        <div className="space-y-2">
          <LabelWithHelp
            htmlFor="ignore-reason-input"
            label="Motivo (opcional)"
            topicId="entry.ignoreForecast"
            className="flex items-center gap-1.5"
            labelClassName="text-[12px] font-medium text-[var(--text-primary)]"
          />
          <div className="flex flex-wrap gap-1.5">
            {IGNORE_REASON_CHIPS.map((chip) => {
              const selected = reason.trim() === chip;
              return (
                <button
                  key={chip}
                  type="button"
                  disabled={submitting}
                  onClick={() => setReason(selected ? "" : chip)}
                  className={`px-2 py-1 text-[11px] rounded-[var(--radius-xs)] border transition-colors cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${
                    selected
                      ? "border-[var(--accent-primary)] bg-[var(--accent-primary-subtle)] text-[var(--accent-link)] font-medium"
                      : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)]"
                  }`}
                >
                  {chip}
                </button>
              );
            })}
          </div>
          <textarea
            id="ignore-reason-input"
            rows={2}
            maxLength={500}
            value={reason}
            disabled={submitting}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ex.: Serviço não contratado neste mês ou isenção temporária"
            className="ledger-input min-h-[64px] text-[13px]"
          />
        </div>

        {needsClosedOverride && (
          <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] space-y-1.5">
            <LabelWithHelp
              htmlFor="ignore-closed-override-input"
              label="Motivo para alterar um ano já encerrado *"
              topicId="entry.closedCycleOverrideReason"
              className="flex items-center gap-1.5"
              labelClassName="block text-[12px] font-semibold text-[var(--semantic-warning)]"
            />
            <textarea
              id="ignore-closed-override-input"
              rows={2}
              value={closedOverrideReason}
              disabled={submitting}
              onChange={(e) => setClosedOverrideReason(e.target.value)}
              placeholder="Explique o motivo da alteração neste mês de referência encerrado"
              className="ledger-input min-h-[60px] text-[13px]"
            />
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] text-[13px] text-[var(--semantic-expense)]"
          >
            {errorMsg}
          </div>
        )}
      </form>
    </Modal>
  );
}

export interface ReverseEntryResult {
  entry: FinancialEntryDto;
  reversalMovement: LedgerMovementDto;
  postReversalAction: PostReversalAction;
  warnings: FinancialWarning[];
}

export interface ReverseEntryModalProps {
  entry: FinancialEntryDto | null;
  accounts: ReadonlyArray<FinancialAccountDto>;
  canCancel: boolean;
  onClose: () => void;
  onSuccess: (result: ReverseEntryResult) => void | Promise<void>;
}

function resolveReversalDetails(
  entry: FinancialEntryDto,
  accounts: ReadonlyArray<FinancialAccountDto>,
) {
  const isIncome = entry.entryKind === "INCOME";
  const matchedAccount = entry.lastSettledAccountId
    ? accounts.find((a) => a.id === entry.lastSettledAccountId) ?? null
    : null;
  const accountDestinationPhrase = matchedAccount
    ? `para a conta ${matchedAccount.name}`
    : "para a conta bancária";
  const accountOriginPhrase = matchedAccount
    ? `da conta ${matchedAccount.name}`
    : "da conta bancária";
  const reversalAmountMinor =
    entry.latestSettlementAmountMinor ?? entry.settledAmountMinor;
  const reversalCurrencyCode =
    entry.latestSettlementCurrencyCode ?? entry.currencyCode;
  const formattedReversalAmount = formatMinor(
    reversalAmountMinor,
    reversalCurrencyCode,
  );
  const isCrossCurrency = reversalCurrencyCode !== entry.currencyCode;
  const activeCount = entry.activeSettlementCount ?? 1;
  const reversalInEntryCurrency =
    entry.latestSettlementEntryCurrencyMinor ?? entry.settledAmountMinor;
  const remainingAfterReversalMinor = Math.max(
    0,
    entry.settledAmountMinor - reversalInEntryCurrency,
  );
  const isPartialReversal = activeCount > 1 || remainingAfterReversalMinor > 0;

  return {
    isIncome,
    matchedAccount,
    accountDestinationPhrase,
    accountOriginPhrase,
    reversalAmountMinor,
    reversalCurrencyCode,
    formattedReversalAmount,
    isCrossCurrency,
    activeCount,
    reversalInEntryCurrency,
    remainingAfterReversalMinor,
    isPartialReversal,
  };
}

export function buildReversalSuccessMessage(
  entry: FinancialEntryDto,
  postReversalAction: PostReversalAction,
  accounts: ReadonlyArray<FinancialAccountDto>,
  updatedEntry?: FinancialEntryDto,
): string {
  const info = resolveReversalDetails(entry, accounts);
  const balancePhrase = info.isIncome
    ? `${info.formattedReversalAmount} saíram ${info.accountOriginPhrase}.`
    : `${info.formattedReversalAmount} voltaram ${info.accountDestinationPhrase}.`;

  if (postReversalAction === "CANCEL") {
    return `${balancePhrase} O lançamento foi cancelado e saiu do Previsto do mês.`;
  }

  const stillHasPaidValue = updatedEntry
    ? updatedEntry.settledAmountMinor > 0
    : info.isPartialReversal;

  if (stillHasPaidValue) {
    return info.isIncome
      ? `${balancePhrase} O lançamento continua parcialmente recebido.`
      : `${balancePhrase} O lançamento continua parcialmente pago.`;
  }

  return info.isIncome
    ? `${balancePhrase} O lançamento voltou para em aberto para você receber depois.`
    : `${balancePhrase} O lançamento voltou para em aberto para você pagar depois.`;
}

export function emitReversalFeedbackToasts(
  pushToast: ReturnType<typeof useToast>["pushToast"],
  entry: FinancialEntryDto,
  result: ReverseEntryResult,
  accounts: ReadonlyArray<FinancialAccountDto>,
) {
  pushToast({
    tone: result.postReversalAction === "CANCEL" ? "info" : "success",
    message: buildReversalSuccessMessage(
      entry,
      result.postReversalAction,
      accounts,
      result.entry,
    ),
  });
  for (const warn of result.warnings) {
    if (warn.code === "ENTRY_REVERSAL_LINKED_RESERVE") {
      pushToast({
        tone: "warning",
        message: humanizeWarningText(warn),
        durationMs: 7000,
      });
    }
  }
}

export function ReverseEntryModal({
  entry,
  accounts,
  canCancel,
  onClose,
  onSuccess,
}: ReverseEntryModalProps) {
  const [selectedAction, setSelectedAction] = useState<PostReversalAction | null>(
    null,
  );
  const [reason, setReason] = useState("");
  const [closedOverrideReason, setClosedOverrideReason] = useState("");
  const [needsClosedOverride, setNeedsClosedOverride] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const lastInitKeyRef = useRef<string | null>(null);
  const attemptRef = useRef<{ signature: string; key: string } | null>(null);
  const submittingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!entry) {
      lastInitKeyRef.current = null;
      attemptRef.current = null;
      return;
    }
    const details = resolveReversalDetails(entry, accounts);
    const canChooseCancel = canCancel && !details.isPartialReversal;
    const initKey = `${entry.id}:${canChooseCancel ? "BOTH" : "KEEP_ONLY"}:${details.activeCount}:${entry.latestSettlementMovementId ?? ""}`;
    if (lastInitKeyRef.current === initKey) return;
    lastInitKeyRef.current = initKey;

    // PD-02 = C: quando ambas as opções forem elegíveis, nenhuma vem pré-selecionada
    setSelectedAction(canChooseCancel ? null : "KEEP_OPEN");
    setReason("");
    setClosedOverrideReason("");
    setNeedsClosedOverride(false);
    setErrorMsg(null);
    attemptRef.current = null;
  }, [entry, canCancel, accounts]);

  if (!entry) return null;

  const details = resolveReversalDetails(entry, accounts);
  const { isIncome, isPartialReversal, remainingAfterReversalMinor } = details;
  const canChooseCancel = canCancel && !isPartialReversal;
  const isCommitment =
    entry.originType === "COMMITMENT" || entry.commitmentId !== null;
  const [compYear, compMonth] = (entry.competenceDate ?? "").split("-");
  const monthLabel =
    compYear && compMonth ? `${compMonth}/${compYear}` : "este mês";

  const reasonChips = [
    "Lançado por engano",
    "Duplicado",
    isIncome ? "Recebido na conta errada" : "Pago na conta errada",
    "Ajuste de valor",
  ] as const;

  const partialDisabledMessage =
    remainingAfterReversalMinor > 0
      ? `Indisponível porque ainda restarão ${formatMinor(
          remainingAfterReversalMinor,
          entry.currencyCode,
        )} ${isIncome ? "recebidos" : "pagos"} após este estorno. Estorne os demais ${
          isIncome ? "recebimentos" : "pagamentos"
        } antes ou mantenha em aberto.`
      : "Indisponível porque ainda existe outra movimentação ativa registrada. Estorne as demais antes ou mantenha em aberto.";

  const confirmButtonLabel =
    selectedAction === "CANCEL"
      ? "Estornar e cancelar"
      : selectedAction === "KEEP_OPEN"
      ? "Estornar e manter em aberto"
      : "Confirmar estorno";

  function handleClose() {
    if (submittingRef.current) return;
    onClose();
  }

  async function handleConfirm(e: FormEvent) {
    e.preventDefault();
    if (!entry || submittingRef.current) return;
    setErrorMsg(null);

    if (selectedAction === null) {
      setErrorMsg(
        "Escolha o que fazer com este lançamento depois de desfazer o registro.",
      );
      return;
    }

    const trimmedReason = reason.trim();
    if (trimmedReason.length < 3) {
      setErrorMsg("Informe o motivo com pelo menos 3 caracteres.");
      return;
    }

    const trimmedOverride = closedOverrideReason.trim();
    if (needsClosedOverride && trimmedOverride.length < 5) {
      setErrorMsg(
        "Informe o motivo para alterar um ano já encerrado (mín. 5 caracteres).",
      );
      return;
    }

    const payload = {
      ledgerMovementId: entry.latestSettlementMovementId ?? undefined,
      postReversalAction: selectedAction,
      reason: trimmedReason,
      closedCycleOverrideReason: trimmedOverride || undefined,
    };

    const payloadSignature = JSON.stringify(payload);
    if (
      !attemptRef.current ||
      attemptRef.current.signature !== payloadSignature
    ) {
      attemptRef.current = {
        signature: payloadSignature,
        key: generateIdempotencyKey(),
      };
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const { data, warnings } = await ledgerApi.reverseEntry(
        entry.id,
        payload,
        attemptRef.current.key,
      );
      const result: ReverseEntryResult = {
        entry: data.entry,
        reversalMovement: data.reversalMovement,
        postReversalAction: selectedAction,
        warnings,
      };
      await onSuccess(result);
      if (mountedRef.current) onClose();
    } catch (err) {
      if (!mountedRef.current) return;
      const uiErr = humanizeUnknownError(err);
      if (uiErr.code === "CLOSED_CYCLE_JUSTIFICATION_REQUIRED") {
        setNeedsClosedOverride(true);
      }
      setErrorMsg(uiErr.message);
    } finally {
      submittingRef.current = false;
      if (mountedRef.current) setSubmitting(false);
    }
  }

  return (
    <Modal
      open={Boolean(entry)}
      onClose={handleClose}
      title={isIncome ? "Desfazer recebimento" : "Desfazer pagamento"}
      subtitle={`${entry.description} · Venc. ${formatCivilDateBR(entry.dueDate)}`}
      maxWidthClass="max-w-[520px]"
      footer={
        <>
          <Button variant="secondary" onClick={handleClose} disabled={submitting}>
            Voltar
          </Button>
          <Button
            variant={selectedAction === "CANCEL" ? "danger" : "primary"}
            loading={submitting}
            disabled={submitting || selectedAction === null}
            onClick={(e) => void handleConfirm(e)}
          >
            {confirmButtonLabel}
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => void handleConfirm(e)} className="space-y-4">
        {/* Resumo direto do efeito no saldo */}
        <div
          data-testid="reverse-balance-summary"
          className="p-3 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] space-y-1"
        >
          <p className="text-[13px] text-[var(--text-primary)] leading-snug">
            <strong className="font-mono-ledger tabular-nums">
              {details.formattedReversalAmount}
            </strong>{" "}
            {isIncome
              ? `sairão ${details.accountOriginPhrase}.`
              : `voltarão ${details.accountDestinationPhrase}.`}
          </p>
          {details.isCrossCurrency &&
            entry.latestSettlementEntryCurrencyMinor != null && (
              <p className="text-[11px] text-[var(--text-secondary)]">
                Equivalente a{" "}
                <strong className="tabular-nums">
                  {formatMinor(
                    entry.latestSettlementEntryCurrencyMinor,
                    entry.currencyCode,
                  )}
                </strong>{" "}
                neste lançamento.
              </p>
            )}
          {isPartialReversal && (
            <p className="text-[12px] text-[var(--text-secondary)]">
              {remainingAfterReversalMinor > 0
                ? `Após este estorno, ainda restarão ${formatMinor(
                    remainingAfterReversalMinor,
                    entry.currencyCode,
                  )} ${isIncome ? "recebidos" : "pagos"}.`
                : "Este lançamento ainda possui outra movimentação ativa registrada."}
            </p>
          )}
        </div>

        {/* Avisos contextuais */}
        {entry.hasLinkedReserveMovement && (
          <div
            data-testid="reverse-linked-reserve-warning"
            role="note"
            className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] text-[12px] text-[var(--semantic-warning)] flex items-start gap-2"
          >
            <AlertTriangle
              className="w-4 h-4 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>
              Este lançamento foi pago com uso de reserva financeira. O estorno
              aqui altera apenas a conta bancária — revise a utilização na tela
              de Reservas.
            </span>
          </div>
        )}

        {(entry.recurrenceRuleId || isCommitment || isIncome) && (
          <div className="space-y-1.5 text-[12px] text-[var(--text-secondary)]">
            {entry.recurrenceRuleId && (
              <p className="flex items-start gap-1.5">
                <Info
                  className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <span>
                  Ao cancelar, apenas <strong>{monthLabel}</strong> é encerrado;
                  os próximos meses da recorrência continuam normalmente.
                </span>
              </p>
            )}
            {isCommitment && (
              <p className="flex items-start gap-1.5 text-[var(--semantic-warning)]">
                <AlertTriangle
                  className="w-3.5 h-3.5 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>
                  Atenção: cancelar esta parcela remove apenas o registro deste
                  mês e não renegocia o contrato externo.
                </span>
              </p>
            )}
            {isIncome && (
              <p className="flex items-start gap-1.5">
                <Info
                  className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <span>
                  Despesas vinculadas a percentual desta receita serão
                  recalculadas automaticamente.
                </span>
              </p>
            )}
          </div>
        )}

        {/* Escolha explícita do destino (PD-02 = C) */}
        <fieldset className="space-y-2" disabled={submitting}>
          <div className="flex items-center gap-1.5">
            <legend className="text-[13px] font-semibold text-[var(--text-primary)]">
              O que fazer com este lançamento depois?
            </legend>
            <HelpTip topicId="entryAction.reverseDestination" />
          </div>

          <div className="space-y-2">
            {canCancel && (
              <label
                data-testid="reverse-action-cancel"
                className={`flex items-start gap-2.5 p-3 rounded-[var(--radius-sm)] border transition-colors ${
                  isPartialReversal
                    ? "border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]/70 cursor-not-allowed"
                    : selectedAction === "CANCEL"
                    ? "border-[var(--semantic-expense-border)] bg-[var(--semantic-expense-bg)] cursor-pointer"
                    : "border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] cursor-pointer"
                }`}
              >
                <input
                  type="radio"
                  name="reverse-post-action"
                  value="CANCEL"
                  checked={selectedAction === "CANCEL"}
                  disabled={!canChooseCancel || submitting}
                  aria-describedby={
                    isPartialReversal ? "reverse-partial-explanation" : undefined
                  }
                  onChange={() => {
                    setSelectedAction("CANCEL");
                    setErrorMsg(null);
                  }}
                  className="mt-0.5 accent-[var(--semantic-expense)]"
                />
                <span className="min-w-0 flex-1 space-y-1">
                  <span className="block text-[13px] font-semibold text-[var(--text-primary)]">
                    Estornar e cancelar (tirar do previsto)
                  </span>
                  <span className="block text-[12px] text-[var(--text-secondary)] leading-snug">
                    {isIncome
                      ? "O dinheiro sai da conta, o lançamento sai do Previsto e das pendências do mês e fica guardado no histórico como Cancelado."
                      : "O dinheiro volta para a conta, o lançamento sai do Previsto e das pendências do mês e fica guardado no histórico como Cancelado."}
                  </span>
                  {isPartialReversal && (
                    <span
                      id="reverse-partial-explanation"
                      data-testid="reverse-partial-explanation"
                      className="block text-[11px] font-medium text-[var(--semantic-warning)] pt-0.5"
                    >
                      {partialDisabledMessage}
                    </span>
                  )}
                </span>
              </label>
            )}

            <label
              data-testid="reverse-action-keep-open"
              className={`flex items-start gap-2.5 p-3 rounded-[var(--radius-sm)] border transition-colors cursor-pointer ${
                selectedAction === "KEEP_OPEN"
                  ? "border-[var(--accent-primary)] bg-[var(--accent-primary-subtle)]"
                  : "border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]"
              }`}
            >
              <input
                type="radio"
                name="reverse-post-action"
                value="KEEP_OPEN"
                checked={selectedAction === "KEEP_OPEN"}
                disabled={submitting}
                onChange={() => {
                  setSelectedAction("KEEP_OPEN");
                  setErrorMsg(null);
                }}
                className="mt-0.5 accent-[var(--accent-primary)]"
              />
              <span className="min-w-0 flex-1 space-y-1">
                <span className="block text-[13px] font-semibold text-[var(--text-primary)]">
                  Estornar e manter em aberto
                </span>
                <span className="block text-[12px] text-[var(--text-secondary)] leading-snug">
                  {isPartialReversal
                    ? isIncome
                      ? "O dinheiro sai da conta e o lançamento continua como parcialmente recebido até que os demais recebimentos sejam estornados."
                      : "O dinheiro volta para a conta e o lançamento continua como parcialmente pago até que os demais pagamentos sejam estornados."
                    : isIncome
                    ? "O dinheiro sai da conta e o lançamento volta para Pendente para você receber de novo depois."
                    : "O dinheiro volta para a conta e o lançamento volta para Pendente para você pagar de novo depois."}
                </span>
              </span>
            </label>
          </div>

          {!canCancel && (
            <p
              data-testid="reverse-permission-note"
              className="text-[11px] text-[var(--text-secondary)] flex items-start gap-1.5 pt-0.5"
            >
              <Info
                className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <span>
                Seu perfil permite desfazer o{" "}
                {isIncome ? "recebimento" : "pagamento"}, mas não cancelar o
                lançamento. Ele voltará para em aberto.
              </span>
            </p>
          )}

          {canChooseCancel && selectedAction === null && (
            <p
              data-testid="reverse-action-required-hint"
              className="text-[11px] font-medium text-[var(--text-secondary)]"
            >
              Escolha o destino acima para habilitar a confirmação.
            </p>
          )}
        </fieldset>

        {/* Motivo em linguagem humana */}
        <div className="space-y-2">
          <LabelWithHelp
            htmlFor="reverse-reason-input"
            label="Por que você está desfazendo?"
            required
            topicId="entryAction.auditReason"
            className="flex items-center gap-1.5"
            labelClassName="text-[13px] font-medium text-[var(--text-primary)]"
          />
          <div className="flex flex-wrap gap-1.5">
            {reasonChips.map((chip) => {
              const selected = reason.trim() === chip;
              return (
                <button
                  key={chip}
                  type="button"
                  disabled={submitting}
                  onClick={() => setReason(selected ? "" : chip)}
                  className={`px-2 py-1 text-[11px] rounded-[var(--radius-xs)] border transition-colors cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${
                    selected
                      ? "border-[var(--accent-primary)] bg-[var(--accent-primary-subtle)] text-[var(--accent-link)] font-medium"
                      : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)]"
                  }`}
                >
                  {chip}
                </button>
              );
            })}
          </div>
          <textarea
            id="reverse-reason-input"
            rows={2}
            maxLength={500}
            value={reason}
            disabled={submitting}
            onChange={(e) => setReason(e.target.value)}
            placeholder={
              isIncome
                ? "Ex.: Recebimento lançado na conta errada"
                : "Ex.: Pagamento lançado na conta errada"
            }
            className="ledger-input min-h-[68px] text-[13px]"
          />
        </div>

        {needsClosedOverride && (
          <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] space-y-1.5">
            <LabelWithHelp
              htmlFor="reverse-closed-override-input"
              label="Motivo para alterar um ano já encerrado *"
              topicId="entry.closedCycleOverrideReason"
              className="flex items-center gap-1.5"
              labelClassName="block text-[12px] font-semibold text-[var(--semantic-warning)]"
            />
            <textarea
              id="reverse-closed-override-input"
              rows={2}
              value={closedOverrideReason}
              disabled={submitting}
              onChange={(e) => setClosedOverrideReason(e.target.value)}
              placeholder="Explique o motivo da correção neste mês de referência encerrado"
              className="ledger-input min-h-[60px] text-[13px]"
            />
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

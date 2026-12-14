import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowLeftRight, Lock, PiggyBank } from "lucide-react";
import type {
  FinancialAccountDto,
  ReserveContributionMode,
  ReserveDto,
} from "@finance/contracts";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { reservesApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  formatMinor,
  normalizeRateInput,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import { NeutralDreBadge } from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { Drawer } from "@/shared/ui/Drawer.tsx";
import { HelpTip } from "@/shared/ui/HelpTip.tsx";
import { PaymentMethodSelector } from "@/shared/ui/PaymentMethodSelector.tsx";

export interface ReserveContributionDrawerProps {
  reserve: ReserveDto | null;
  accounts: FinancialAccountDto[];
  contextFreeBalanceMinor?: number;
  contextCurrencyCode?: string;
  contextTimezone?: string;
  onClose: () => void;
  onSuccess: () => void;
}

export function ReserveContributionDrawer({
  reserve,
  accounts,
  contextFreeBalanceMinor,
  contextCurrencyCode,
  contextTimezone,
  onClose,
  onSuccess,
}: ReserveContributionDrawerProps) {
  const { pushToast } = useToast();
  const activeAccounts = useMemo(
    () => accounts.filter((a) => a.status === "ACTIVE"),
    [accounts],
  );

  const [mode, setMode] = useState<ReserveContributionMode>("VIRTUAL");
  const [amountMinor, setAmountMinor] = useState<number | null>(null);
  const [movementDate, setMovementDate] = useState(() =>
    todayCivilDate(contextTimezone)
  );
  const [sourceAccountId, setSourceAccountId] = useState("");
  const [sourcePaymentMethodId, setSourcePaymentMethodId] = useState("");
  const [targetAccountId, setTargetAccountId] = useState("");
  const [destinationPaymentMethodId, setDestinationPaymentMethodId] =
    useState("");
  const [showCustomRate, setShowCustomRate] = useState(false);
  const [exchangeRateInput, setExchangeRateInput] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const lastReserveIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!reserve) {
      lastReserveIdRef.current = null;
      return;
    }
    if (lastReserveIdRef.current === reserve.id) return;
    lastReserveIdRef.current = reserve.id;

    setErrorMsg(null);
    setMode("VIRTUAL");
    setAmountMinor(reserve.suggestedMonthlyContributionMinor ?? null);
    setMovementDate(todayCivilDate(contextTimezone));
    setNotes("");
    setShowCustomRate(false);
    setExchangeRateInput("");

    const defaultSource = activeAccounts.find(
      (a) => a.id !== reserve.linkedAccountId,
    ) ?? activeAccounts[0];
    setSourceAccountId(defaultSource?.id ?? "");
    setSourcePaymentMethodId("");
    setTargetAccountId(
      reserve.linkedAccountId ??
        activeAccounts.find((a) => a.id !== defaultSource?.id)?.id ??
        "",
    );
    setDestinationPaymentMethodId("");
  }, [reserve, activeAccounts, contextTimezone]);

  if (!reserve) return null;

  const isLinked = Boolean(reserve.linkedAccountId);
  const sourceAcc = activeAccounts.find((a) => a.id === sourceAccountId);
  const targetAcc = activeAccounts.find(
    (a) => a.id === (reserve.linkedAccountId ?? targetAccountId),
  );
  const crossCurrencyTransfer = mode === "TRANSFER" &&
    sourceAcc &&
    targetAcc &&
    sourceAcc.currencyCode !== targetAcc.currencyCode;

  const sameContextCurrency = !contextCurrencyCode ||
    reserve.currencyCode === contextCurrencyCode;
  const exceedsFreeBalance = amountMinor !== null &&
    amountMinor > 0 &&
    sameContextCurrency &&
    contextFreeBalanceMinor !== undefined &&
    amountMinor > contextFreeBalanceMinor;

  const projectedReserveBalance = reserve.accumulatedBalanceMinor +
    (amountMinor ?? 0);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!reserve) return;
    setErrorMsg(null);

    if (!amountMinor || amountMinor <= 0) {
      setErrorMsg("Informe um valor maior que zero para guardar na reserva.");
      return;
    }

    if (mode === "TRANSFER") {
      if (!sourceAccountId) {
        setErrorMsg("Selecione a conta bancária de origem da transferência.");
        return;
      }
      const effectiveTarget = reserve.linkedAccountId ?? targetAccountId;
      if (!effectiveTarget) {
        setErrorMsg("Selecione a conta de destino da transferência.");
        return;
      }
      if (effectiveTarget === sourceAccountId) {
        setErrorMsg(
          "Escolha uma conta de origem diferente da conta de destino da reserva.",
        );
        return;
      }
    }

    let normalizedRate: string | undefined;
    if (showCustomRate && exchangeRateInput.trim()) {
      const parsed = normalizeRateInput(exchangeRateInput);
      if (!parsed) {
        setErrorMsg("Informe uma taxa cambial válida maior que zero.");
        return;
      }
      normalizedRate = parsed;
    }

    setSubmitting(true);
    try {
      await reservesApi.contribute(reserve.id, {
        mode,
        amountMinor,
        movementDate,
        sourceAccountId: mode === "TRANSFER" ? sourceAccountId : undefined,
        targetAccountId: mode === "TRANSFER"
          ? (reserve.linkedAccountId ?? (targetAccountId || undefined))
          : undefined,
        sourcePaymentMethodId:
          mode === "TRANSFER" ? sourcePaymentMethodId || null : null,
        destinationPaymentMethodId:
          mode === "TRANSFER" ? destinationPaymentMethodId || null : null,
        exchangeRate: normalizedRate,
        isCustomRate: Boolean(normalizedRate),
        notes: notes.trim() || null,
      });

      pushToast({
        tone: "success",
        message: `Valor de ${
          formatMinor(amountMinor, reserve.currencyCode)
        } guardado na reserva "${reserve.name}".`,
      });
      onSuccess();
      onClose();
    } catch (err) {
      const humanized = humanizeUnknownError(err);
      if (humanized.message.includes("cotação automática")) {
        setShowCustomRate(true);
      }
      setErrorMsg(humanized.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Drawer
      open={Boolean(reserve)}
      onClose={onClose}
      title="Guardar na reserva (Aporte)"
      subtitle={
        <span className="inline-flex items-center gap-1.5 flex-wrap">
          <strong className="text-[var(--text-primary)]">{reserve.name}</strong>
          <span>·</span>
          <span className="font-mono-ledger tabular-nums">
            Saldo atual:{" "}
            {formatMinor(reserve.accumulatedBalanceMinor, reserve.currencyCode)}
          </span>
        </span>
      }
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button
            type="submit"
            form="reserve-contrib-form"
            variant="primary"
            loading={submitting}
            iconLeft={<PiggyBank className="w-4 h-4" aria-hidden="true" />}
          >
            Confirmar depósito na reserva
          </Button>
        </div>
      }
    >
      <form
        id="reserve-contrib-form"
        onSubmit={handleSubmit}
        className="space-y-4"
      >
        {/* Modo: Virtual vs Transferência */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5">
            <span className="block text-[12px] font-medium text-[var(--text-secondary)]">
              Como deseja guardar
            </span>
            <HelpTip topicId="reserveContribution.mode" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode("VIRTUAL")}
              className={`px-3 py-2 rounded-[var(--radius-sm)] border text-left cursor-pointer ${
                mode === "VIRTUAL"
                  ? "bg-[var(--bg-surface-subtle)] border-[var(--accent-primary)] text-[var(--text-primary)]"
                  : "border-[var(--border-hairline)] text-[var(--text-secondary)]"
              }`}
            >
              <div className="text-[12px] font-semibold">
                Separar saldo existente
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Separa dinheiro que já está nas contas sem mover entre bancos
              </div>
            </button>
            <button
              type="button"
              onClick={() => setMode("TRANSFER")}
              disabled={activeAccounts.length < 2}
              className={`px-3 py-2 rounded-[var(--radius-sm)] border text-left cursor-pointer disabled:opacity-50 ${
                mode === "TRANSFER"
                  ? "bg-[var(--bg-surface-subtle)] border-[var(--accent-primary)] text-[var(--text-primary)]"
                  : "border-[var(--border-hairline)] text-[var(--text-secondary)]"
              }`}
            >
              <div className="inline-flex items-center gap-1 text-[12px] font-semibold">
                <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
                Transferir + Guardar na reserva
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Transfere da conta corrente e guarda na reserva ao mesmo tempo
              </div>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <CurrencyInput
            id="contrib-amount"
            label={`Valor a guardar (${reserve.currencyCode}) *`}
            currencyCode={reserve.currencyCode}
            valueMinor={amountMinor}
            onChangeMinor={setAmountMinor}
            autoFocus
          />
          <div>
            <label
              htmlFor="contrib-date"
              className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
            >
              Data da movimentação
            </label>
            <input
              id="contrib-date"
              type="date"
              value={movementDate}
              onChange={(e) => setMovementDate(e.target.value)}
              className="ledger-input w-full font-mono-ledger"
            />
          </div>
        </div>

        {mode === "TRANSFER" && (
          <div className="space-y-3 border border-[var(--border-hairline)] rounded-[var(--radius-sm)] p-3 bg-[var(--bg-surface-subtle)]/40">
            <div>
              <label
                htmlFor="contrib-source"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                Conta bancária de origem *
              </label>
              <select
                id="contrib-source"
                value={sourceAccountId}
                onChange={(e) => setSourceAccountId(e.target.value)}
                className="ledger-input w-full"
              >
                <option value="">Selecione a conta de origem...</option>
                {activeAccounts
                  .filter((a) => a.id !== reserve.linkedAccountId)
                  .map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} (
                      {formatMinor(
                        acc.derivedCurrentBalanceMinor,
                        acc.currencyCode,
                      )}
                      )
                    </option>
                  ))}
              </select>
              {sourceAccountId && (
                <div className="mt-2">
                  <PaymentMethodSelector
                    contextId={reserve.contextId}
                    accountId={sourceAccountId}
                    accountName={sourceAcc?.name}
                    value={sourcePaymentMethodId}
                    onChange={setSourcePaymentMethodId}
                    label="Forma de saída na origem (opcional)"
                    allowEmptyOption
                    emptyOptionLabel="Não informar"
                    autoSelectDefault
                    helpId="transfer.paymentMethods"
                    selectId="contrib-source-pm"
                    compact
                  />
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="contrib-target"
                className="flex items-center justify-between text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                <span>Conta bancária de destino *</span>
                {isLinked && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                    <Lock className="w-3 h-3" aria-hidden="true" />
                    Travada pela conta vinculada
                  </span>
                )}
              </label>
              {isLinked ? (
                <input
                  id="contrib-target"
                  type="text"
                  readOnly
                  value={reserve.linkedAccountName ?? "Conta vinculada à reserva"}
                  className="ledger-input w-full bg-[var(--bg-surface-subtle)] opacity-85"
                />
              ) : (
                <select
                  id="contrib-target"
                  value={targetAccountId}
                  onChange={(e) => setTargetAccountId(e.target.value)}
                  className="ledger-input w-full"
                >
                  <option value="">Selecione a conta de destino...</option>
                  {activeAccounts
                    .filter((a) => a.id !== sourceAccountId)
                    .map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} (
                        {formatMinor(
                          acc.derivedCurrentBalanceMinor,
                          acc.currencyCode,
                        )}
                        )
                      </option>
                    ))}
                </select>
              )}
              {(reserve.linkedAccountId ?? targetAccountId) && (
                <div className="mt-2">
                  <PaymentMethodSelector
                    contextId={reserve.contextId}
                    accountId={reserve.linkedAccountId ?? targetAccountId}
                    accountName={targetAcc?.name}
                    value={destinationPaymentMethodId}
                    onChange={setDestinationPaymentMethodId}
                    label="Forma de entrada no destino (opcional)"
                    allowEmptyOption
                    emptyOptionLabel="Não informar"
                    helpId="transfer.paymentMethods"
                    selectId="contrib-target-pm"
                    compact
                  />
                </div>
              )}
            </div>

            {(crossCurrencyTransfer || showCustomRate) && (
              <div className="space-y-1.5 pt-1 border-t border-[var(--border-hairline)]">
                <label
                  htmlFor="contrib-fx-rate"
                  className="block text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  Taxa cambial manual (opcional — se não houver cotação automática)
                </label>
                <input
                  id="contrib-fx-rate"
                  type="text"
                  value={exchangeRateInput}
                  onChange={(e) => setExchangeRateInput(e.target.value)}
                  placeholder="Ex.: 5,45"
                  className="ledger-input w-full font-mono-ledger"
                />
              </div>
            )}
          </div>
        )}

        <div>
          <label
            htmlFor="contrib-notes"
            className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
          >
            Observação (opcional)
          </label>
          <input
            id="contrib-notes"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ex.: Valor guardado referente ao salário do mês"
            className="ledger-input w-full"
          />
        </div>

        {/* Prévia Contábil Neutra */}
        <div className="p-3 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]/50 space-y-1.5 text-[12px]">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[var(--text-primary)]">
              Impacto previsto nos saldos
            </span>
            <NeutralDreBadge />
          </div>
          <div className="flex items-center justify-between text-[var(--text-secondary)]">
            <span>Novo saldo da reserva:</span>
            <span className="font-semibold tabular-nums text-[var(--flow-neutral)]">
              {formatMinor(projectedReserveBalance, reserve.currencyCode)}
            </span>
          </div>
          <div className="flex items-center justify-between text-[var(--text-secondary)]">
            <span>Impacto no resultado mensal (DRE):</span>
            <span className="font-mono-ledger tabular-nums">
              {formatMinor(0, reserve.currencyCode)}
            </span>
          </div>
        </div>

        {exceedsFreeBalance && (
          <div className="p-2.5 rounded-[var(--radius-sm)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] text-[12px] text-[var(--semantic-warning)] flex items-start gap-2">
            <AlertTriangle
              className="w-4 h-4 mt-0.5 shrink-0"
              aria-hidden="true"
            />
            <span>
              Este valor supera seu Saldo Livre atual (
              {formatMinor(contextFreeBalanceMinor ?? 0, reserve.currencyCode)}).
              A operação será registrada normalmente, mas poderá gerar um alerta
              não-bloqueante de Reserva Descoberta.
            </span>
          </div>
        )}

        {errorMsg && (
          <p
            role="alert"
            className="text-[12px] text-[var(--semantic-expense)] bg-[var(--semantic-expense-bg)] border border-[var(--semantic-expense-border)] rounded-[var(--radius-sm)] px-3 py-2"
          >
            {errorMsg}
          </p>
        )}
      </form>
    </Drawer>
  );
}

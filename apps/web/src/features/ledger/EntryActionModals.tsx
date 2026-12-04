import { type FormEvent, useEffect, useState } from "react";
import { Percent, PiggyBank, ShieldCheck } from "lucide-react";
import type {
  FinancialAccountDto,
  FinancialEntryDto,
  ReserveDto,
  SettlementMode,
} from "@finance/contracts";
import { ledgerApi, reservesApi } from "@/shared/api/services.ts";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  formatMinor,
  formatVariancePair,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { HelpTip, LabelWithHelp } from "@/shared/ui/HelpTip.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";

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
  const { pushToast } = useToast();
  const activeAccounts = accounts.filter((a) => a.status === "ACTIVE");

  const [accountId, setAccountId] = useState("");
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

  useEffect(() => {
    if (!entry) return;
    let cancelled = false;
    const defaultAcc = activeAccounts.find((a) =>
      a.id === entry.expectedAccountId
    ) ??
      activeAccounts.find((a) => a.currencyCode === entry.currencyCode) ??
      activeAccounts[0];
    setAccountId(defaultAcc?.id ?? "");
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
  }, [entry, contextTimezone, defaultUseReserve, canManageReserves]);

  if (!entry) return null;

  const selectedReserve = activeReserves.find(
    (r) => r.id === selectedReserveId,
  ) ?? null;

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
      setErrorMsg("Selecione a conta financeira onde a movimentação ocorreu.");
      return;
    }
    if (amountMinor === null || amountMinor <= 0) {
      setErrorMsg("Informe o valor efetivamente liquidado.");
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
          amountMinor,
          settlementDate,
          mode,
          notes: notes.trim() || undefined,
        });
        pushToast({
          tone: "success",
          title: mode === "PARTIAL"
            ? "Liquidação parcial registrada"
            : "Lançamento liquidado",
          message: !variance.isZero && mode === "FINAL"
            ? `Valor planejado original preservado com desvio de ${variance.absoluteText}.`
            : "Saldo da conta atualizado no razão bancário.",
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
      title="Liquidar movimentação"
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
            Confirmar liquidação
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
                  ? "Ainda aguardando receita base na competência. Você pode confirmar qualquer valor pago livremente."
                  : "Valor sugerido pela regra percentual atual; caso pague outro valor, ambos permanecem visíveis."}
              </p>
            </div>
          </div>
        )}

        <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] grid grid-cols-3 gap-2 text-[12px]">
          <div>
            <span className="block text-[var(--text-muted)]">
              {entry.amountMode === "PERCENTAGE_OF_REVENUE"
                ? "Calculado (%)"
                : "Planejado (fixo)"}
            </span>
            <strong className="tabular-nums text-[var(--text-primary)]">
              {formatMinor(entry.plannedAmountMinor, entry.currencyCode)}
            </strong>
          </div>
          <div>
            <span className="block text-[var(--text-muted)]">Já realizado</span>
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
            Obrigação mantida em aberto na virada de{" "}
            {entry.competenceDate.slice(0, 4)} — a liquidação no caixa atual
            preserva a competência histórica original sem exigir intervenção
            excepcional.
          </div>
        )}

        <CurrencyInput
          id="settle-amount"
          label="Valor efetivo pago / recebido"
          helpId="entry.amount"
          required
          currencyCode={entry.currencyCode}
          valueMinor={amountMinor}
          onChangeMinor={setAmountMinor}
        />

        {!variance.isZero && amountMinor !== null && (
          <div className="p-2.5 rounded-[var(--radius-xs)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-secondary)]">
            Variação frente ao planejado:{" "}
            <strong className="tabular-nums text-[var(--text-primary)]">
              {variance.absoluteText} ({variance.percentText})
            </strong>
            . O valor planejado original não será sobrescrito.
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <LabelWithHelp
              htmlFor="settle-account"
              label="Conta financeira"
              topicId="entryAction.account"
              labelClassName="block text-[13px] font-medium text-[var(--text-primary)]"
            />
            <select
              id="settle-account"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="ledger-input text-[13px]"
            >
              {activeAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({acc.currencyCode})
                </option>
              ))}
            </select>
          </div>

          <div>
            <LabelWithHelp
              htmlFor="settle-date"
              label="Data da liquidação"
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
                <strong>Quitação final:</strong> encerra a obrigação com este
                valor realizado (registra economia/desvio).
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
                <strong>Liquidação parcial:</strong> mantém o saldo restante em
                aberto para pagamento posterior.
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

  useEffect(() => {
    if (open) {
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
        "Informe o motivo da intervenção excepcional em ciclo fechado (mín. 5 caracteres).",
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
              label="Justificativa da intervenção excepcional em ciclo fechado *"
              topicId="entry.closedCycleOverrideReason"
              className="flex items-center gap-1.5"
              labelClassName="block text-[12px] font-semibold text-[var(--semantic-warning)]"
            />
            <textarea
              id="closed-override-modal-input"
              rows={2}
              value={closedOverrideReason}
              onChange={(e) => setClosedOverrideReason(e.target.value)}
              placeholder="Explique o motivo da correção nesta competência encerrada"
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

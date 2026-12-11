import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import type { FinancialAccountDto, ReserveDto } from "@finance/contracts";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { reservesApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { formatMinor, todayCivilDate } from "@/shared/money/moneyFormatters.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";

export interface ReserveClosingModalProps {
  reserve: ReserveDto | null;
  mode: "complete" | "cancel";
  accounts: FinancialAccountDto[];
  contextTimezone?: string;
  onClose: () => void;
  onSuccess: () => void;
}

export function ReserveClosingModal({
  reserve,
  mode,
  accounts,
  contextTimezone,
  onClose,
  onSuccess,
}: ReserveClosingModalProps) {
  const { pushToast } = useToast();
  const [returnToFree, setReturnToFree] = useState(true);
  const [movementDate, setMovementDate] = useState(() =>
    todayCivilDate(contextTimezone)
  );
  const [transferBack, setTransferBack] = useState(false);
  const [transferBackToAccountId, setTransferBackToAccountId] = useState("");
  const [reason, setReason] = useState("");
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

    setReturnToFree(reserve.accumulatedBalanceMinor > 0);
    setMovementDate(todayCivilDate(contextTimezone));
    setTransferBack(false);
    setReason("");
    setNotes("");
    setErrorMsg(null);

    const sameCurrencyAccounts = accounts.filter(
      (a) =>
        a.status === "ACTIVE" &&
        a.currencyCode === reserve.currencyCode &&
        a.id !== reserve.linkedAccountId,
    );
    setTransferBackToAccountId(sameCurrencyAccounts[0]?.id ?? "");
  }, [reserve, accounts, contextTimezone]);

  if (!reserve) return null;

  const hasRemaining = reserve.accumulatedBalanceMinor > 0;
  const formattedBalance = formatMinor(
    reserve.accumulatedBalanceMinor,
    reserve.currencyCode,
  );
  const sameCurrencyAccounts = accounts.filter(
    (a) =>
      a.status === "ACTIVE" &&
      a.currencyCode === reserve.currencyCode &&
      a.id !== reserve.linkedAccountId,
  );

  async function handleConfirm() {
    if (!reserve) return;
    setErrorMsg(null);

    if (hasRemaining && !returnToFree) {
      setErrorMsg(
        "Esta reserva ainda possui saldo acumulado. Confirme a devolução ao Saldo Livre para concluir ou cancelar.",
      );
      return;
    }

    if (mode === "cancel" && reason.trim().length < 3) {
      setErrorMsg("Informe um motivo para o cancelamento (mínimo 3 caracteres).");
      return;
    }

    if (transferBack && !transferBackToAccountId) {
      setErrorMsg(
        "Selecione a conta de destino para receber a transferência bancária de retorno.",
      );
      return;
    }

    setSubmitting(true);
    try {
      const action = hasRemaining ? "RETURN_TO_FREE" : "REQUIRE_ZERO";
      const transferId = transferBack && transferBackToAccountId
        ? transferBackToAccountId
        : null;

      if (mode === "complete") {
        await reservesApi.complete(reserve.id, {
          remainingBalanceAction: action,
          movementDate: hasRemaining ? movementDate : undefined,
          transferBackToAccountId: hasRemaining ? transferId : null,
          notes: notes.trim() || null,
        });
        pushToast({
          tone: "success",
          message: hasRemaining
            ? `Reserva "${reserve.name}" concluída e ${formattedBalance} devolvido ao Saldo Livre.`
            : `Reserva "${reserve.name}" marcada como concluída.`,
        });
      } else {
        await reservesApi.cancel(reserve.id, {
          remainingBalanceAction: action,
          movementDate: hasRemaining ? movementDate : undefined,
          transferBackToAccountId: hasRemaining ? transferId : null,
          reason: reason.trim(),
        });
        pushToast({
          tone: "info",
          message: hasRemaining
            ? `Reserva "${reserve.name}" cancelada com devolução de ${formattedBalance} ao Saldo Livre.`
            : `Reserva "${reserve.name}" cancelada e preservada no histórico.`,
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
      open={Boolean(reserve)}
      onClose={onClose}
      title={mode === "complete" ? "Concluir reserva" : "Cancelar reserva"}
      subtitle={reserve.name}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Voltar
          </Button>
          <Button
            variant={mode === "cancel" ? "danger" : "primary"}
            loading={submitting}
            onClick={handleConfirm}
          >
            {mode === "complete" ? "Confirmar conclusão" : "Confirmar cancelamento"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div
          className={`p-3 rounded-[var(--radius-sm)] border flex items-start gap-2.5 text-[13px] ${
            hasRemaining
              ? "bg-[var(--semantic-warning-bg)] border-[var(--semantic-warning-border)] text-[var(--semantic-warning)]"
              : "bg-[var(--bg-surface-subtle)] border-[var(--border-hairline)] text-[var(--text-secondary)]"
          }`}
        >
          {hasRemaining ? (
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          ) : mode === "complete" ? (
            <CheckCircle2
              className="w-4 h-4 mt-0.5 shrink-0 text-[var(--semantic-income)]"
              aria-hidden="true"
            />
          ) : (
            <XCircle
              className="w-4 h-4 mt-0.5 shrink-0 text-[var(--text-muted)]"
              aria-hidden="true"
            />
          )}
          <div>
            {hasRemaining ? (
              <>
                <p className="font-semibold">
                  Saldo acumulado de{" "}
                  <span className="tabular-nums">{formattedBalance}</span> será
                  devolvido ao Saldo Livre
                </p>
                <p className="mt-0.5 text-[12px] opacity-90">
                  Reservas encerradas não podem reter saldo bloqueado. O valor
                  retorna imediatamente à sua disponibilidade sem alterar receitas
                  ou despesas do mês.
                </p>
              </>
            ) : (
              <p>
                Esta reserva está com saldo zerado e passará para o histórico em
                modo somente leitura. Se houver um cronograma recorrente ativo,
                ele será encerrado automaticamente.
              </p>
            )}
          </div>
        </div>

        {hasRemaining && (
          <div className="space-y-3 border border-[var(--border-hairline)] rounded-[var(--radius-sm)] p-3">
            <label className="flex items-start gap-2 text-[13px] text-[var(--text-primary)] cursor-pointer">
              <input
                type="checkbox"
                checked={returnToFree}
                onChange={(e) => setReturnToFree(e.target.checked)}
                className="mt-0.5 accent-[var(--accent-primary)]"
              />
              <span>
                Devolver{" "}
                <strong className="tabular-nums">{formattedBalance}</strong> ao
                Saldo Livre automaticamente neste encerramento
              </span>
            </label>

            <div>
              <label
                htmlFor="close-res-date"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                Data do encerramento
              </label>
              <input
                id="close-res-date"
                type="date"
                value={movementDate}
                onChange={(e) => setMovementDate(e.target.value)}
                className="ledger-input w-full font-mono-ledger"
              />
            </div>

            {reserve.linkedAccountId && sameCurrencyAccounts.length > 0 && (
              <div className="space-y-2 pt-1 border-t border-[var(--border-hairline)]">
                <label className="flex items-start gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={transferBack}
                    onChange={(e) => setTransferBack(e.target.checked)}
                    className="mt-0.5 accent-[var(--accent-primary)]"
                  />
                  <span>
                    Também realizar transferência bancária da conta vinculada (
                    {reserve.linkedAccountName ?? "conta da reserva"}) para outra
                    conta do perfil
                  </span>
                </label>
                {transferBack && (
                  <div>
                    <label
                      htmlFor="close-res-transfer-dest"
                      className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                    >
                      Conta bancária de destino
                    </label>
                    <select
                      id="close-res-transfer-dest"
                      value={transferBackToAccountId}
                      onChange={(e) =>
                        setTransferBackToAccountId(e.target.value)}
                      className="ledger-input w-full"
                    >
                      {sameCurrencyAccounts.map((acc) => (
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
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {mode === "cancel" ? (
          <div>
            <label
              htmlFor="close-res-reason"
              className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
            >
              Motivo do cancelamento *
            </label>
            <input
              id="close-res-reason"
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ex.: Objetivo substituído por outro plano"
              className="ledger-input w-full"
              required
            />
          </div>
        ) : (
          <div>
            <label
              htmlFor="close-res-notes"
              className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
            >
              Observação final (opcional)
            </label>
            <input
              id="close-res-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex.: Meta alcançada dentro do prazo"
              className="ledger-input w-full"
            />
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
      </div>
    </Modal>
  );
}

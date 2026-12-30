import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { ledgerApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { LabelWithHelp } from "@/shared/ui/HelpTip.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";

type PendingRestore = { entryId: string; resolve: (restored: boolean) => void };

/** Mantém a restauração direta em anos abertos e solicita a exceção só quando exigida pela API. */
export function useRestoreEntry() {
  const [pending, setPending] = useState<PendingRestore | null>(null);
  const pendingRef = useRef<PendingRestore | null>(null);
  const busyRef = useRef(false);
  const submittingRef = useRef(false);
  const mountedRef = useRef(true);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inputId = useId();
  const formId = useId();

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      pendingRef.current?.resolve(false);
      pendingRef.current = null;
    };
  }, []);

  function finish(restored: boolean) {
    pendingRef.current?.resolve(restored);
    pendingRef.current = null;
    if (mountedRef.current) setPending(null);
  }

  async function restoreEntry(entryId: string): Promise<boolean> {
    if (!mountedRef.current || busyRef.current) return false;
    busyRef.current = true;
    try {
      await ledgerApi.restoreEntry(entryId);
      return mountedRef.current;
    } catch (err) {
      if (!mountedRef.current) return false;
      const uiError = humanizeUnknownError(err);
      // Falta de permissão continua sendo erro; apenas a exigência de motivo
      // abre a justificativa, sem conceder qualquer permissão na interface.
      if (uiError.code !== "CLOSED_CYCLE_JUSTIFICATION_REQUIRED") throw err;
      setReason("");
      setError(null);
      return await new Promise<boolean>((resolve) => {
        const request = { entryId, resolve };
        pendingRef.current = request;
        setPending(request);
      });
    } finally {
      busyRef.current = false;
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const request = pendingRef.current;
    if (!request || submittingRef.current) return;
    if (reason.trim().length < 5) {
      setError(
        "Informe o motivo para alterar um ano já encerrado (mín. 5 caracteres).",
      );
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      await ledgerApi.restoreEntry(request.entryId, {
        closedCycleOverrideReason: reason.trim(),
      });
      finish(true);
    } catch (err) {
      if (mountedRef.current) setError(humanizeUnknownError(err).message);
    } finally {
      submittingRef.current = false;
      if (mountedRef.current) setSubmitting(false);
    }
  }

  function cancel() {
    if (!submittingRef.current) finish(false);
  }

  const restoreDialog = (
    <Modal
      open={pending !== null}
      onClose={cancel}
      title="Restaurar previsão em ano encerrado"
      maxWidthClass="max-w-[460px]"
      footer={
        <>
          <Button variant="secondary" onClick={cancel} disabled={submitting}>
            Voltar
          </Button>
          <Button
            variant="subtle"
            type="submit"
            form={formId}
            loading={submitting}
          >
            Confirmar e restaurar
          </Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => void submit(event)}
        className="space-y-3.5"
      >
        <p className="text-[13px] text-[var(--text-secondary)]">
          Este ano já foi encerrado. Informe o motivo para restaurar a previsão.
          A alteração ficará registrada no histórico.
        </p>
        <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] space-y-1.5">
          <LabelWithHelp
            htmlFor={inputId}
            label="Motivo para alterar um ano já encerrado *"
            topicId="entry.closedCycleOverrideReason"
            className="flex items-center gap-1.5"
            labelClassName="block text-[12px] font-semibold text-[var(--semantic-warning)]"
          />
          <textarea
            id={inputId}
            rows={2}
            maxLength={500}
            value={reason}
            disabled={submitting}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Explique o motivo da alteração neste mês de referência encerrado"
            className="ledger-input min-h-[60px] text-[13px]"
          />
        </div>
        {error && (
          <div
            role="alert"
            className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] text-[13px] text-[var(--semantic-expense)]"
          >
            {error}
          </div>
        )}
      </form>
    </Modal>
  );

  return { restoreEntry, restoreDialog };
}

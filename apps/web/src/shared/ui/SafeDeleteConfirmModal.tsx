import { type ReactNode, useEffect, useState } from "react";
import { Lock, Trash2 } from "lucide-react";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { HelpTip } from "@/shared/ui/HelpTip.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";

export interface SafeDeleteAlternative {
  label: string;
  variant?: "primary" | "secondary" | "subtle";
  icon?: ReactNode;
  onClick: () => void | Promise<void>;
}

export interface SafeDeleteConfirmModalProps {
  open: boolean;
  entityLabel: string;
  itemName: string;
  itemSummary?: string;
  blockedReason?: string | null;
  cascadeNotice?: string | null;
  warningAction?: SafeDeleteAlternative | null;
  alternatives?: SafeDeleteAlternative[];
  onClose: () => void;
  onConfirmDelete: () => Promise<void>;
}

export function SafeDeleteConfirmModal({
  open,
  entityLabel,
  itemName,
  itemSummary,
  blockedReason,
  cascadeNotice,
  warningAction,
  alternatives = [],
  onClose,
  onConfirmDelete,
}: SafeDeleteConfirmModalProps) {
  const [submitting, setSubmitting] = useState(false);
  const [runtimeBlockMsg, setRuntimeBlockMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setRuntimeBlockMsg(null);
      setErrorMsg(null);
      setSubmitting(false);
    }
  }, [open, itemName]);

  const effectiveBlockReason = blockedReason || runtimeBlockMsg;
  const isBlocked = Boolean(effectiveBlockReason);

  async function handleConfirm() {
    if (isBlocked) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onConfirmDelete();
      onClose();
    } catch (err) {
      const parsed = humanizeUnknownError(err);
      const isIntegrityBlock =
        parsed.code === "RESOURCE_HAS_LINKS" ||
        parsed.code === "RESOURCE_HAS_MOVEMENTS" ||
        parsed.code === "PAYMENT_METHOD_IN_USE" ||
        parsed.code === "INVOICE_NOT_OPEN_FOR_EDIT" ||
        parsed.code === "CATEGORY_HAS_LINKS" ||
        parsed.code === "IMMUTABLE_SETTLED_ENTRY" ||
        parsed.code === "INVOICE_IMMUTABLE_STATE" ||
        parsed.code === "RESERVE_NON_ZERO_BALANCE" ||
        parsed.code === "RESERVE_IMMUTABLE_STATE" ||
        parsed.code === "ACCOUNT_HAS_ACTIVE_RESERVES" ||
        parsed.code === "RECURRENCE_IMMUTABLE_HISTORY" ||
        parsed.code === "COMMITMENT_ALREADY_SETTLED" ||
        parsed.code === "SYSTEM_CATEGORY_IMMUTABLE";
      if (isIntegrityBlock || alternatives.length > 0) {
        setRuntimeBlockMsg(parsed.message);
      } else {
        setErrorMsg(parsed.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        isBlocked
          ? `Exclusão protegida para "${itemName}"`
          : `Excluir definitivamente ${entityLabel}`
      }
      subtitle={
        isBlocked
          ? "A integridade dos saldos e do histórico impede apagar registros já movimentados."
          : "Esta exclusão remove o registro de forma permanente e será registrada na Auditoria."
      }
      footer={
        isBlocked ? (
          <>
            <Button variant="secondary" onClick={onClose}>
              Fechar
            </Button>
            {alternatives.map((alt, idx) => (
              <Button
                key={`${alt.label}-${idx}`}
                variant={alt.variant ?? (idx === alternatives.length - 1 ? "primary" : "secondary")}
                iconLeft={alt.icon}
                onClick={() => {
                  onClose();
                  void alt.onClick();
                }}
              >
                {alt.label}
              </Button>
            ))}
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              Cancelar
            </Button>
            {warningAction && (
              <Button
                variant={warningAction.variant ?? "subtle"}
                iconLeft={warningAction.icon}
                onClick={() => {
                  onClose();
                  void warningAction.onClick();
                }}
              >
                {warningAction.label}
              </Button>
            )}
            <Button
              variant="danger"
              loading={submitting}
              iconLeft={<Trash2 className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={() => void handleConfirm()}
            >
              Excluir definitivamente
            </Button>
          </>
        )
      }
    >
      <div className="space-y-3 text-[13px] text-[var(--text-secondary)]">
        {isBlocked ? (
          <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] text-[var(--semantic-warning)] space-y-1.5">
            <p className="font-semibold flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Não é possível excluir "{itemName}" diretamente.</span>
            </p>
            <p>{effectiveBlockReason}</p>
            {alternatives.length > 0 && (
              <p className="text-[12px] flex items-center gap-1.5">
                <span>
                  Escolha uma das alternativas seguras abaixo para preservar saldos e relatórios.
                </span>
                <HelpTip topicId="governance.safeDeleteVsArchive" />
              </p>
            )}
          </div>
        ) : (
          <>
            <p>
              Confirmar exclusão definitiva de{" "}
              <strong className="text-[var(--text-primary)]">"{itemName}"</strong>
              {itemSummary ? ` (${itemSummary})` : ""}?
            </p>
            {cascadeNotice && (
              <div className="p-2.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-primary)]">
                {cascadeNotice}
              </div>
            )}
            <p className="text-[12px] text-[var(--text-muted)] flex items-center gap-1.5">
              <span>
                Ao confirmar, o registro não permanecerá arquivado nem riscado na tela.
              </span>
              <HelpTip topicId="governance.safeDeleteVsArchive" />
            </p>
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
      </div>
    </Modal>
  );
}

export function ProtectedFieldNotice({
  message,
  actionLabel,
  onAction,
}: {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="p-2.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--text-secondary)]">
      <span className="inline-flex items-start gap-1.5 min-w-0">
        <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--text-muted)]" aria-hidden="true" />
        <span>{message}</span>
      </span>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="text-[12px] font-semibold text-[var(--accent-link)] hover:underline cursor-pointer shrink-0"
        >
          {actionLabel} →
        </button>
      )}
    </div>
  );
}

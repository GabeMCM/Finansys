import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CreditCard, X } from "lucide-react";
import { useOptionalFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import {
  useOptionalToastOverlay,
  useToast,
} from "@/app/providers/ToastProvider.tsx";
import {
  type AccountPaymentMethodDto,
  paymentMethodsApi,
} from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  PAYMENT_METHOD_KIND_OPTIONS,
  type PaymentMethodKind,
} from "@/shared/paymentMethods/paymentMethodPresets.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { isTopDialogLayer } from "@/shared/ui/dialogLayer.ts";

export interface InlinePaymentMethodModalProps {
  open: boolean;
  accountId: string;
  accountName?: string;
  onClose: () => void;
  onCreated: (created: AccountPaymentMethodDto) => void;
}

export function InlinePaymentMethodModal({
  open,
  accountId,
  accountName,
  onClose,
  onCreated,
}: InlinePaymentMethodModalProps) {
  const workspace = useOptionalFinanceWorkspace();
  const { pushToast } = useToast();

  const titleId = useId();
  const nameId = useId();
  const kindId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useOptionalToastOverlay(open);

  const [name, setName] = useState("");
  const [kind, setKind] = useState<PaymentMethodKind>("OTHER");
  const [isDefault, setIsDefault] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const prevOpenRef = useRef(false);

  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (!open || wasOpen) return;

    setName("");
    setKind("OTHER");
    setIsDefault(false);
    setErrorMsg(null);
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 20);
    return () => window.clearTimeout(timer);
  }, [open, accountId]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: globalThis.KeyboardEvent) {
      if (
        e.key === "Escape" &&
        !e.defaultPrevented &&
        isTopDialogLayer(dialogRef.current)
      ) {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  async function handleSubmit() {
    setErrorMsg(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setErrorMsg("Informe o nome da forma de pagamento.");
      inputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const { data: created } = await paymentMethodsApi.create(accountId, {
        name: trimmed,
        methodKind: kind,
        isDefault,
      });

      workspace?.upsertPaymentMethodInAccount(accountId, created);
      onCreated(created);
      pushToast({
        tone: "success",
        message: `Forma de pagamento "${created.name}" adicionada e selecionada.`,
      });
      workspace?.notifyDataChanged();
      onClose();
    } catch (err) {
      setErrorMsg(humanizeUnknownError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      e.stopPropagation();
      void handleSubmit();
    }
  }

  return createPortal(
    <div
      ref={dialogRef}
      data-dialog-layer="true"
      className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onKeyDown={handleKeyDown}
    >
      <div
        className="fixed inset-0 bg-[var(--overlay-backdrop)]"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        aria-hidden="true"
      />

      <div
        className="relative z-10 w-full max-w-md max-h-full overflow-hidden bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] flex flex-col"
        style={{ boxShadow: "var(--shadow-modal)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="px-5 py-3.5 border-b border-[var(--border-hairline)] flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <CreditCard
              className="w-4 h-4 text-[var(--accent-primary)] shrink-0"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <h3
                id={titleId}
                className="text-[15px] font-semibold text-[var(--text-primary)] truncate"
              >
                Cadastrar forma de pagamento
              </h3>
              <p className="text-[12px] text-[var(--text-secondary)]">
                {accountName
                  ? `Conta selecionada: ${accountName}`
                  : "Será vinculada somente à conta escolhida"}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-dialog-close="true"
            onClick={onClose}
            aria-label="Fechar cadastro de forma de pagamento"
            className="p-1 rounded-[var(--radius-sm)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>

        <div className="px-5 py-4 space-y-3.5 min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div>
            <label
              htmlFor={nameId}
              className="block text-[12px] font-medium text-[var(--text-primary)] mb-1"
            >
              Nome da forma de pagamento{" "}
              <span className="text-[var(--semantic-expense)]">*</span>
            </label>
            <input
              ref={inputRef}
              id={nameId}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: PIX, Cartão de Débito, Débito Automático"
              className="ledger-input text-[13px]"
            />
          </div>

          <div>
            <label
              htmlFor={kindId}
              className="block text-[12px] font-medium text-[var(--text-primary)] mb-1"
            >
              Modalidade
            </label>
            <select
              id={kindId}
              value={kind}
              onChange={(e) => setKind(e.target.value as PaymentMethodKind)}
              className="ledger-input text-[13px]"
            >
              {PAYMENT_METHOD_KIND_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <label className="inline-flex items-center gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
              className="accent-[var(--accent-primary)]"
            />
            Definir como forma padrão desta conta
          </label>

          {errorMsg && (
            <div
              role="alert"
              className="p-2.5 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] border border-[var(--semantic-expense-border)] text-[12px] text-[var(--semantic-expense)]"
            >
              {errorMsg}
            </div>
          )}
        </div>

        <footer className="px-5 py-3 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] flex flex-wrap items-center justify-end gap-2 rounded-b-[var(--radius-md)] shrink-0">
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            loading={submitting}
            onClick={() => void handleSubmit()}
          >
            Criar forma e usar agora
          </Button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

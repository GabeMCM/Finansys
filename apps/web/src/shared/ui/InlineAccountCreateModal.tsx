import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Landmark, X } from "lucide-react";
import { CurrencyRegistry } from "@finance/money";
import type { AccountType, FinancialAccountDto } from "@finance/contracts";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import {
  useOptionalToastOverlay,
  useToast,
} from "@/app/providers/ToastProvider.tsx";
import { ledgerApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { todayCivilDate } from "@/shared/money/moneyFormatters.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { isTopDialogLayer } from "@/shared/ui/dialogLayer.ts";

const FALLBACK_CURRENCIES = CurrencyRegistry.list(true);

export function useMergedInlineAccounts(
  baseAccounts: readonly FinancialAccountDto[],
): {
  accounts: FinancialAccountDto[];
  registerCreatedAccount: (created: FinancialAccountDto) => void;
} {
  const [inlineCreated, setInlineCreated] = useState<FinancialAccountDto[]>([]);

  const accounts = useMemo(() => {
    const baseIds = new Set(baseAccounts.map((a) => a.id));
    return [
      ...baseAccounts,
      ...inlineCreated.filter((a) => !baseIds.has(a.id)),
    ];
  }, [baseAccounts, inlineCreated]);

  function registerCreatedAccount(created: FinancialAccountDto) {
    setInlineCreated((prev) => {
      const idx = prev.findIndex((a) => a.id === created.id);
      if (idx >= 0) {
        return prev.map((a, i) => (i === idx ? created : a));
      }
      return [...prev, created];
    });
  }

  return { accounts, registerCreatedAccount };
}

export interface InlineAccountCreateModalProps {
  open: boolean;
  contextId: string;
  contextName?: string;
  defaultCurrencyCode?: string;
  fixedCurrencyCode?: string;
  contextTimezone?: string;
  onClose: () => void;
  onCreated: (created: FinancialAccountDto) => void;
}

export function InlineAccountCreateModal({
  open,
  contextId,
  contextName,
  defaultCurrencyCode = "BRL",
  fixedCurrencyCode,
  contextTimezone,
  onClose,
  onCreated,
}: InlineAccountCreateModalProps) {
  const {
    currencies,
    upsertAccountInContext,
    loadAccountPaymentMethods,
    refreshWorkspace,
    notifyDataChanged,
  } = useFinanceWorkspace();
  const { pushToast } = useToast();

  const titleId = useId();
  const nameId = useId();
  const typeId = useId();
  const instId = useId();
  const curId = useId();
  const balId = useId();
  const dateId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useOptionalToastOverlay(open);

  const [name, setName] = useState("");
  const [institution, setInstitution] = useState("");
  const [accountType, setAccountType] = useState<AccountType>("CHECKING");
  const [currencyCode, setCurrencyCode] = useState(
    fixedCurrencyCode ?? defaultCurrencyCode,
  );
  const [initialBalanceMinor, setInitialBalanceMinor] = useState<number | null>(0);
  const [initialBalanceDate, setInitialBalanceDate] = useState(() =>
    todayCivilDate(contextTimezone),
  );
  const [isLiquid, setIsLiquid] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const prevOpenRef = useRef(false);

  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (!open || wasOpen) return;

    setName("");
    setInstitution("");
    setAccountType("CHECKING");
    setCurrencyCode(fixedCurrencyCode ?? defaultCurrencyCode);
    setInitialBalanceMinor(0);
    setInitialBalanceDate(todayCivilDate(contextTimezone));
    setIsLiquid(true);
    setErrorMsg(null);
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 20);
    return () => window.clearTimeout(timer);
  }, [open, fixedCurrencyCode, defaultCurrencyCode, contextTimezone]);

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

  const availableCurrencies = currencies.length > 0
    ? currencies
    : FALLBACK_CURRENCIES;

  async function handleSubmit() {
    setErrorMsg(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setErrorMsg("Informe o nome da conta ou banco.");
      inputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const { data: created } = await ledgerApi.createAccount(contextId, {
        name: trimmed,
        institution: institution.trim() || null,
        accountType,
        currencyCode: fixedCurrencyCode ?? currencyCode,
        initialBalanceMinor: initialBalanceMinor ?? 0,
        initialBalanceDate,
        isLiquid,
      });

      upsertAccountInContext(contextId, created);
      await loadAccountPaymentMethods(created.id, true);
      onCreated(created);
      onCloseRef.current();
      pushToast({
        tone: "success",
        message: `Conta "${created.name}" cadastrada e selecionada automaticamente.`,
      });
      void refreshWorkspace().catch(() => {
        // Estado já atualizado otimisticamente no provedor
      });
      notifyDataChanged();
    } catch (err) {
      setErrorMsg(humanizeUnknownError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  function handleNameKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      void handleSubmit();
    }
  }

  const content = (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4"
      role="presentation"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div
        className="fixed inset-0 bg-[var(--overlay-backdrop)]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={dialogRef}
        data-dialog-layer="true"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative z-10 w-full max-w-[460px] max-h-full overflow-hidden bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] shadow-[var(--shadow-modal)] flex flex-col animate-sheet-up"
      >
        <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1">
            <h3
              id={titleId}
              className="text-[14px] font-semibold text-[var(--text-primary)] leading-5 flex items-center gap-1.5"
            >
              <Landmark className="w-4 h-4 text-[var(--accent-link)] shrink-0" aria-hidden="true" />
              <span className="min-w-0 truncate">Cadastrar conta / banco rápido</span>
            </h3>
            {contextName && (
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                Perfil financeiro: <strong>{contextName}</strong>
              </p>
            )}
          </div>
          <button
            type="button"
            data-dialog-close="true"
            onClick={onClose}
            aria-label="Fechar cadastro rápido de conta"
            className="p-1 rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3.5 space-y-3">
          <p className="text-[12px] text-[var(--text-secondary)]">
            A conta será criada neste perfil e selecionada automaticamente sem perder nenhum dado preenchido.
          </p>

          <div>
            <label
              htmlFor={nameId}
              className="block text-[12px] font-medium text-[var(--text-primary)] mb-1"
            >
              Nome da conta / banco{" "}
              <span className="text-[var(--semantic-expense)]">*</span>
            </label>
            <input
              ref={inputRef}
              id={nameId}
              type="text"
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={handleNameKeyDown}
              placeholder="Ex.: Nubank, Conta Corrente Itaú, Dinheiro"
              className="ledger-input text-[13px]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor={typeId}
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                Tipo de conta
              </label>
              <select
                id={typeId}
                value={accountType}
                onChange={(e) => setAccountType(e.target.value as AccountType)}
                className="ledger-input text-[12px]"
              >
                <option value="CHECKING">Conta Corrente</option>
                <option value="SAVINGS">Conta Poupança</option>
                <option value="DIGITAL_WALLET">Carteira Digital</option>
                <option value="CASH">Dinheiro Físico</option>
                <option value="INVESTMENT">Investimentos</option>
                <option value="OTHER">Outra Patrimonial</option>
              </select>
            </div>

            <div>
              <label
                htmlFor={instId}
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                Banco / Instituição (opcional)
              </label>
              <input
                id={instId}
                type="text"
                maxLength={120}
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder="Ex.: Itaú, Inter, Caixa"
                className="ledger-input text-[12px]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[110px_1fr] gap-2.5">
            <div>
              <label
                htmlFor={curId}
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                Moeda
              </label>
              <select
                id={curId}
                value={fixedCurrencyCode ?? currencyCode}
                disabled={Boolean(fixedCurrencyCode)}
                onChange={(e) => setCurrencyCode(e.target.value)}
                className="ledger-input font-mono-ledger text-[12px]"
              >
                {availableCurrencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code}
                  </option>
                ))}
              </select>
            </div>

            <CurrencyInput
              id={balId}
              label="Saldo atual / inicial"
              allowZero
              allowNegative
              currencyCode={fixedCurrencyCode ?? currencyCode}
              valueMinor={initialBalanceMinor}
              onChangeMinor={setInitialBalanceMinor}
            />
          </div>

          <div>
            <label
              htmlFor={dateId}
              className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
            >
              Data do saldo inicial
            </label>
            <input
              id={dateId}
              type="date"
              value={initialBalanceDate}
              onChange={(e) => setInitialBalanceDate(e.target.value)}
              className="ledger-input font-mono-ledger text-[12px]"
            />
          </div>

          <label className="flex items-start gap-2 p-2.5 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] text-[12px] cursor-pointer">
            <input
              type="checkbox"
              checked={isLiquid}
              onChange={(e) => setIsLiquid(e.target.checked)}
              className="mt-0.5 accent-[var(--accent-primary)]"
            />
            <span className="text-[var(--text-secondary)]">
              <strong className="block text-[var(--text-primary)]">
                Dinheiro disponível para uso imediato
              </strong>
              Permite cobrir suas reservas financeiras acumuladas sem alerta de cobertura.
            </span>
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

        <div className="px-4 py-2.5 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] flex flex-wrap items-center justify-end gap-2 rounded-b-[var(--radius-md)] shrink-0">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            size="sm"
            loading={submitting}
            onClick={() => void handleSubmit()}
          >
            Criar conta e usar agora
          </Button>
        </div>
      </div>
    </div>
  );

  return createPortal(content, document.body);
}

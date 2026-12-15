import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useOptionalFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import {
  type AccountPaymentMethodDto,
  paymentMethodsApi,
} from "@/shared/api/services.ts";
import type { HelpTopicId } from "@/shared/help/helpCatalog.ts";
import { LabelWithHelp } from "@/shared/ui/HelpTip.tsx";
import { InlinePaymentMethodModal } from "@/shared/ui/InlinePaymentMethodModal.tsx";

export interface PaymentMethodSelectorProps {
  contextId?: string;
  accountId: string;
  accountName?: string;
  value: string;
  onChange: (nextPaymentMethodId: string) => void;
  label?: string;
  required?: boolean;
  allowEmptyOption?: boolean;
  emptyOptionLabel?: string;
  autoSelectDefault?: boolean;
  helpId?: HelpTopicId;
  selectId?: string;
  error?: string | null;
  disabled?: boolean;
  compact?: boolean;
  onMethodsLoaded?: (activeMethods: AccountPaymentMethodDto[]) => void;
}

export function PaymentMethodSelector({
  contextId,
  accountId,
  accountName,
  value,
  onChange,
  label = "Forma de pagamento",
  required = false,
  allowEmptyOption = true,
  emptyOptionLabel = "Definir depois / Não informar",
  autoSelectDefault = false,
  helpId = "entry.paymentMethod",
  selectId,
  error,
  disabled = false,
  compact = false,
  onMethodsLoaded,
}: PaymentMethodSelectorProps) {
  const { hasPermission } = useAuth();
  const workspace = useOptionalFinanceWorkspace();
  const [standaloneMethodsByAccount, setStandaloneMethodsByAccount] = useState<
    Record<string, AccountPaymentMethodDto[]>
  >({});

  const paymentMethodsByAccount =
    workspace?.paymentMethodsByAccount ?? standaloneMethodsByAccount;
  const allOrgAccounts = workspace?.allOrgAccounts ?? [];

  const generatedId = useId();
  const resolvedSelectId = selectId ?? generatedId;
  const [createOpen, setCreateOpen] = useState(false);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onMethodsLoadedRef = useRef(onMethodsLoaded);
  onMethodsLoadedRef.current = onMethodsLoaded;

  const accountObj = useMemo(
    () => allOrgAccounts.find((a) => a.id === accountId),
    [allOrgAccounts, accountId],
  );
  const resolvedContextId = contextId ?? accountObj?.contextId ?? "";
  const resolvedAccountName = accountName ?? accountObj?.name;
  const canCreate = resolvedContextId
    ? hasPermission(resolvedContextId, "account:write")
    : false;

  const cachedList = accountId ? paymentMethodsByAccount[accountId] : undefined;

  useEffect(() => {
    if (!accountId || cachedList !== undefined) return;
    if (workspace) {
      void workspace.loadAccountPaymentMethods(accountId);
      return;
    }
    let active = true;
    void paymentMethodsApi
      .list(accountId, { includeInactive: true })
      .then((res) => {
        if (!active) return;
        setStandaloneMethodsByAccount((prev) => ({
          ...prev,
          [accountId]: res.data,
        }));
      })
      .catch(() => {
        if (!active) return;
        setStandaloneMethodsByAccount((prev) => ({
          ...prev,
          [accountId]: [],
        }));
      });
    return () => {
      active = false;
    };
  }, [accountId, cachedList, workspace]);

  const activeMethods = useMemo(
    () => (cachedList ?? []).filter((m) => m.isActive),
    [cachedList],
  );

  useEffect(() => {
    onMethodsLoadedRef.current?.(activeMethods);
  }, [activeMethods]);

  const prevAccountIdRef = useRef<string>("");
  const prevMethodsSigRef = useRef<string>("");
  const prevAutoSelectRef = useRef<boolean>(false);

  // Reage imediatamente ao trocar de conta (<50ms em memória) sem descartar outros campos (RNF-078)
  useEffect(() => {
    const accountChanged = prevAccountIdRef.current !== accountId;
    const methodsSig = `${accountId}:${activeMethods.map((m) => `${m.id}:${m.name}:${m.isDefault}`).join("|")}`;
    const methodsChanged = prevMethodsSigRef.current !== methodsSig;
    const shouldAutoNow = autoSelectDefault || required;
    const autoBecameTrue = shouldAutoNow && !prevAutoSelectRef.current && !value;
    const needsForcedDefault =
      !allowEmptyOption && shouldAutoNow && !value && activeMethods.length > 0;

    if (
      !accountChanged &&
      !methodsChanged &&
      !autoBecameTrue &&
      !needsForcedDefault
    ) {
      return;
    }

    if (!accountId) {
      prevAccountIdRef.current = accountId;
      prevMethodsSigRef.current = methodsSig;
      prevAutoSelectRef.current = shouldAutoNow;
      if (value) onChangeRef.current("");
      return;
    }

    // Enquanto as formas desta conta ainda carregam, não descartar value pré-preenchido (ex.: previsão TASK-014)
    if (cachedList === undefined) {
      return;
    }

    const prevMethodsList = prevAccountIdRef.current
      ? (paymentMethodsByAccount[prevAccountIdRef.current] ?? [])
      : [];
    const prevSelectedMethod = value
      ? prevMethodsList.find((m) => m.id === value)
      : undefined;

    prevAccountIdRef.current = accountId;
    prevMethodsSigRef.current = methodsSig;
    prevAutoSelectRef.current = shouldAutoNow;

    // Se a forma já selecionada pertence à conta atual, preserva
    if (value && activeMethods.some((m) => m.id === value)) {
      return;
    }

    if (activeMethods.length === 0) {
      if (value) onChangeRef.current("");
      return;
    }

    // Ao trocar de conta, tenta manter forma equivalente por nome
    if (accountChanged && prevSelectedMethod) {
      const sameName = activeMethods.find(
        (m) =>
          m.name.trim().toLowerCase() ===
          prevSelectedMethod.name.trim().toLowerCase(),
      );
      if (sameName) {
        onChangeRef.current(sameName.id);
        return;
      }
    }

    // Pré-seleciona forma padrão (ou única ativa) quando indicado
    if (autoSelectDefault || required) {
      const preferred =
        activeMethods.find((m) => m.isDefault) ??
        (activeMethods.length === 1 ? activeMethods[0] : undefined);
      if (preferred) {
        onChangeRef.current(preferred.id);
        return;
      }
    }

    if (value) {
      onChangeRef.current("");
    }
  }, [
    accountId,
    cachedList,
    activeMethods,
    allowEmptyOption,
    autoSelectDefault,
    required,
    value,
    paymentMethodsByAccount,
  ]);

  const hasAccount = Boolean(accountId);
  const noMethodsConfigured = hasAccount && activeMethods.length === 0;

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1">
        <LabelWithHelp
          htmlFor={resolvedSelectId}
          label={label}
          required={required && activeMethods.length > 0}
          topicId={helpId}
          className="flex items-center gap-1.5 min-w-0"
          labelClassName={
            compact
              ? "block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] truncate"
              : "block text-[12px] font-semibold text-[var(--text-primary)] truncate"
          }
        />
        {hasAccount && canCreate && !disabled && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            aria-label="Cadastrar nova forma de pagamento nesta conta"
            className="text-[11px] font-semibold text-[var(--accent-link)] hover:underline cursor-pointer shrink-0"
          >
            + Nova forma
          </button>
        )}
      </div>

      <select
        id={resolvedSelectId}
        value={value}
        disabled={disabled || !hasAccount}
        onChange={(e) => onChange(e.target.value)}
        className={`ledger-input ${compact ? "h-8 text-[12px]" : "text-[13px]"}`}
      >
        {!hasAccount ? (
          <option value="">Escolha uma conta / banco primeiro</option>
        ) : noMethodsConfigured ? (
          <option value="">Nenhuma forma cadastrada nesta conta</option>
        ) : (
          <>
            {allowEmptyOption ? (
              <option value="">{emptyOptionLabel}</option>
            ) : !value ? (
              <option value="">Selecione a forma de pagamento...</option>
            ) : null}
            {activeMethods.map((method) => (
              <option key={method.id} value={method.id}>
                {method.isDefault ? `${method.name} (Padrão)` : method.name}
              </option>
            ))}
          </>
        )}
      </select>

      {noMethodsConfigured && canCreate && !disabled && (
        <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
          <span>Cadastre a primeira forma para este banco:</span>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="font-semibold text-[var(--accent-link)] hover:underline cursor-pointer"
          >
            + Cadastrar forma agora
          </button>
        </div>
      )}

      {error && (
        <p className="mt-1 text-[12px] text-[var(--semantic-expense)]">{error}</p>
      )}

      {hasAccount && (
        <InlinePaymentMethodModal
          open={createOpen}
          accountId={accountId}
          accountName={resolvedAccountName}
          onClose={() => setCreateOpen(false)}
          onCreated={(created) => {
            if (!workspace) {
              setStandaloneMethodsByAccount((prev) => {
                const list = prev[accountId] ?? [];
                const cleaned = created.isDefault
                  ? list.map((m) => ({ ...m, isDefault: false }))
                  : list;
                return { ...prev, [accountId]: [...cleaned, created] };
              });
            }
            onChange(created.id);
          }}
        />
      )}
    </div>
  );
}

import { type FormEvent, useCallback, useEffect, useState } from "react";
import {
  Archive,
  CreditCard,
  Landmark,
  Lock,
  Plus,
  Scale,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react";
import { CurrencyRegistry } from "@finance/money";
import type { AccountType, FinancialAccountDto } from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { useRouter } from "@/app/router.tsx";
import { PaymentMethodsDrawer } from "@/features/accounts/PaymentMethodsDrawer.tsx";
import { ledgerApi, paymentMethodsApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  formatCivilDateBR,
  formatMinor,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import {
  getSuggestedPaymentMethodsForAccountType,
  PAYMENT_METHOD_KIND_OPTIONS,
  type PaymentMethodKind,
} from "@/shared/paymentMethods/paymentMethodPresets.ts";
import { ContextDot, ToneBadge } from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { HelpTip, LabelWithHelp } from "@/shared/ui/HelpTip.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";
import {
  ProtectedFieldNotice,
  SafeDeleteConfirmModal,
} from "@/shared/ui/SafeDeleteConfirmModal.tsx";

const SUPPORTED_CURRENCIES = CurrencyRegistry.list(true);

function accountTypeLabel(type: AccountType): string {
  switch (type) {
    case "CHECKING":
      return "Conta Corrente";
    case "SAVINGS":
      return "Conta Poupança";
    case "DIGITAL_WALLET":
      return "Carteira Digital";
    case "CASH":
      return "Dinheiro Físico";
    case "INVESTMENT":
      return "Conta de Investimentos";
    case "OTHER":
      return "Outra Conta Patrimonial";
  }
}

export function AccountsPage() {
  const { hasPermission } = useAuth();
  const {
    activeContext,
    warnings,
    currencies,
    paymentMethodsByAccount,
    setPaymentMethodsForAccount,
    loadAccountPaymentMethods,
    dataRevision,
    refreshWorkspace,
    notifyDataChanged,
    openQuickEntry,
  } = useFinanceWorkspace();
  const { pushToast } = useToast();
  const { navigate } = useRouter();

  const [accounts, setAccounts] = useState<FinancialAccountDto[]>([]);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [loading, setLoading] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<
    FinancialAccountDto | null
  >(null);
  const [editingHasMovements, setEditingHasMovements] = useState(false);

  const [pmDrawerAccount, setPmDrawerAccount] =
    useState<FinancialAccountDto | null>(null);
  const [deleteTarget, setDeleteTarget] =
    useState<FinancialAccountDto | null>(null);

  // Form states
  const [name, setName] = useState("");
  const [institution, setInstitution] = useState("");
  const [accountType, setAccountType] = useState<AccountType>("CHECKING");
  const [currencyCode, setCurrencyCode] = useState("BRL");
  const [initialBalanceMinor, setInitialBalanceMinor] = useState<number | null>(
    0,
  );
  const [initialBalanceDate, setInitialBalanceDate] = useState(
    todayCivilDate(),
  );
  const [isLiquid, setIsLiquid] = useState(true);

  // Sugestões de formas de pagamento na criação
  const [draftMethods, setDraftMethods] = useState<
    {
      name: string;
      methodKind: PaymentMethodKind;
      isDefault: boolean;
      selected: boolean;
    }[]
  >([]);
  const [methodsCustomized, setMethodsCustomized] = useState(false);
  const [customMethodName, setCustomMethodName] = useState("");
  const [customMethodKind, setCustomMethodKind] =
    useState<PaymentMethodKind>("OTHER");

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadAccounts = useCallback(async () => {
    if (!activeContext) return;
    setLoading(true);
    try {
      const { data } = await ledgerApi.listAccounts(activeContext.id, {
        includeArchived,
      });
      setAccounts(data);
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setLoading(false);
    }
  }, [activeContext, includeArchived, pushToast]);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts, dataRevision]);

  const canWrite = activeContext
    ? hasPermission(activeContext.id, "account:write")
    : false;
  const canCreateEntry = activeContext
    ? hasPermission(activeContext.id, "entry:create")
    : false;
  const canArchive = activeContext
    ? hasPermission(activeContext.id, "account:archive")
    : false;
  const canReconcile = activeContext
    ? hasPermission(activeContext.id, "account:reconcile")
    : false;

  function buildDraftSuggestions(type: AccountType) {
    return getSuggestedPaymentMethodsForAccountType(type).map((item) => ({
      name: item.name,
      methodKind: item.methodKind,
      isDefault: item.isDefault,
      selected: true,
    }));
  }

  function openCreateModal() {
    setEditingAccount(null);
    setEditingHasMovements(false);
    setName("");
    setInstitution("");
    setAccountType("CHECKING");
    setCurrencyCode(activeContext?.defaultCurrencyCode ?? "BRL");
    setInitialBalanceMinor(0);
    setInitialBalanceDate(todayCivilDate(activeContext?.timezone));
    setIsLiquid(true);
    setDraftMethods(buildDraftSuggestions("CHECKING"));
    setMethodsCustomized(false);
    setCustomMethodName("");
    setCustomMethodKind("OTHER");
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(acc: FinancialAccountDto) {
    setEditingAccount(acc);
    setEditingHasMovements(false);
    setName(acc.name);
    setInstitution(acc.institution ?? "");
    setAccountType(acc.accountType);
    setCurrencyCode(acc.currencyCode);
    setInitialBalanceMinor(acc.initialBalanceMinor);
    setInitialBalanceDate(acc.initialBalanceDate);
    setIsLiquid(acc.isLiquid);
    setFormError(null);
    setModalOpen(true);

    void ledgerApi
      .getAccountStatement(acc.id, { page: 1, pageSize: 1 })
      .then((res) => {
        const hasMov =
          (res.data?.movements?.length ?? 0) > 0 ||
          (res.pagination?.totalItems ?? 0) > 0;
        setEditingHasMovements(hasMov);
      })
      .catch(() => {
        // Fallback seguro: backend valida atomicamente no PATCH
      });
  }

  function handleAddCustomDraftMethod() {
    const trimmed = customMethodName.trim();
    if (!trimmed) return;
    const duplicate = draftMethods.some(
      (m) => m.name.trim().toLowerCase() === trimmed.toLowerCase(),
    );
    if (duplicate) {
      setFormError(`A forma "${trimmed}" já está na lista.`);
      return;
    }
    setFormError(null);
    setMethodsCustomized(true);
    setDraftMethods((prev) => [
      ...prev,
      {
        name: trimmed,
        methodKind: customMethodKind,
        isDefault: prev.every((m) => !m.selected || !m.isDefault),
        selected: true,
      },
    ]);
    setCustomMethodName("");
    setCustomMethodKind("OTHER");
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!activeContext) return;
    setFormError(null);
    if (!name.trim()) {
      setFormError("Informe o nome da conta financeira.");
      return;
    }

    setSubmitting(true);
    try {
      if (editingAccount) {
        await ledgerApi.updateAccount(editingAccount.id, {
          name: name.trim(),
          institution: institution.trim() || null,
          accountType,
          isLiquid,
          ...(!editingHasMovements
            ? {
                currencyCode,
                initialBalanceMinor: initialBalanceMinor ?? 0,
                initialBalanceDate,
              }
            : {}),
        });
        pushToast({
          tone: "success",
          message: "Dados da conta atualizados.",
        });
      } else {
        const selectedMethods = draftMethods
          .filter((m) => m.selected)
          .map((m, idx) => ({
            name: m.name,
            methodKind: m.methodKind,
            isDefault: m.isDefault,
            sortOrder: (idx + 1) * 10,
          }));
        const { data: created } = await ledgerApi.createAccount(
          activeContext.id,
          {
            name: name.trim(),
            institution: institution.trim() || null,
            accountType,
            currencyCode,
            initialBalanceMinor: initialBalanceMinor ?? 0,
            initialBalanceDate,
            isLiquid,
            paymentMethods: selectedMethods,
          },
        );
        if (methodsCustomized) {
          try {
            const { data: seeded } = await paymentMethodsApi.list(created.id, {
              includeInactive: true,
            });
            if (Array.isArray(seeded) && seeded.length > 0) {
              const wantedByLower = new Map(
                selectedMethods.map((m) => [m.name.trim().toLowerCase(), m]),
              );
              const existingByLower = new Map(
                seeded.map((s) => [s.name.trim().toLowerCase(), s]),
              );
              for (const existing of seeded) {
                if (!wantedByLower.has(existing.name.trim().toLowerCase())) {
                  await paymentMethodsApi.delete(existing.id).catch(() => null);
                }
              }
              for (const wanted of selectedMethods) {
                const match = existingByLower.get(
                  wanted.name.trim().toLowerCase(),
                );
                if (!match) {
                  await paymentMethodsApi
                    .create(created.id, {
                      name: wanted.name,
                      methodKind: wanted.methodKind,
                      isDefault: wanted.isDefault,
                      sortOrder: wanted.sortOrder,
                    })
                    .catch(() => null);
                } else if (wanted.isDefault && !match.isDefault) {
                  await paymentMethodsApi
                    .update(match.id, { isDefault: true })
                    .catch(() => null);
                }
              }
            }
          } catch {
            // Ignora sincronização extra caso backend já tenha aplicado tudo no createAccount
          }
        }
        await loadAccountPaymentMethods(created.id, true);
        pushToast({
          tone: "success",
          message: "Conta financeira cadastrada com saldo derivado e formas de pagamento.",
        });
      }
      setModalOpen(false);
      await loadAccounts();
      await refreshWorkspace();
      notifyDataChanged();
    } catch (err) {
      setFormError(humanizeUnknownError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleArchive(acc: FinancialAccountDto) {
    const nextArchived = acc.status === "ACTIVE";
    try {
      await ledgerApi.archiveAccount(acc.id, { archived: nextArchived });
      pushToast({
        tone: "info",
        message: nextArchived
          ? `Conta "${acc.name}" arquivada. Histórico integralmente preservado.`
          : `Conta "${acc.name}" reativada para novos lançamentos.`,
      });
      await refreshWorkspace();
      notifyDataChanged();
    } catch (err) {
      const msg = humanizeUnknownError(err).message;
      pushToast({
        tone: "error",
        message: msg,
        action: msg.includes("reservas financeiras ativas")
          ? {
            label: "Gerenciar reservas",
            onClick: () => navigate("/reserves"),
          }
          : undefined,
      });
    }
  }

  const availableCurrencies = currencies.length > 0
    ? currencies
    : SUPPORTED_CURRENCIES;

  if (!activeContext) {
    return (
      <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)]">
        <EmptyState
          icon={<Landmark className="w-5 h-5" aria-hidden="true" />}
          title="Selecione um perfil financeiro"
          description="As contas pertencem a um perfil financeiro específico para manter a separação entre pessoal, família e empresa."
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)]">
            <ContextDot contextType={activeContext.contextType} />
            <span>{activeContext.name}</span>
          </div>
          <h1 className="mt-0.5 text-[20px] leading-7 font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Contas &amp; Bancos
          </h1>
          <p className="text-[12px] text-[var(--text-secondary)]">
            Contas correntes, carteiras e conferência de saldo bancário
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-[13px] text-[var(--text-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
              className="accent-[var(--accent-primary)]"
            />
            Mostrar arquivadas
          </label>

          {canWrite && (
            <Button
              variant="primary"
              iconLeft={<Plus className="w-4 h-4" aria-hidden="true" />}
              onClick={openCreateModal}
            >
              Nova Conta
            </Button>
          )}
        </div>
      </div>

      {loading && accounts.length === 0 ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] divide-y divide-[var(--border-hairline)]">
          {[0, 1, 2].map((i) => (
            <div key={i} className="p-4 animate-pulse flex justify-between">
              <div className="h-4 w-48 bg-[var(--bg-surface-subtle)] rounded" />
              <div className="h-4 w-28 bg-[var(--bg-surface-subtle)] rounded" />
            </div>
          ))}
        </div>
      ) : accounts.length === 0 ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)]">
          <EmptyState
            icon={<Landmark className="w-5 h-5" aria-hidden="true" />}
            title={`Nenhuma conta cadastrada em ${activeContext.name}`}
            description="Cadastre contas correntes, poupança, carteiras digitais ou dinheiro físico para acompanhar o saldo real derivado."
            action={
              canWrite ? (
                <Button variant="primary" size="sm" onClick={openCreateModal}>
                  Cadastrar primeira conta
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] divide-y divide-[var(--border-hairline)]">
          {accounts.map((acc) => {
            const accWarning = warnings.find(
              (w) =>
                w.code === "UNCOVERED_RESERVE_ACCOUNT" &&
                w.accountId === acc.id,
            );
            const accMethods = paymentMethodsByAccount[acc.id] ?? [];
            const activeAccMethods = accMethods.filter((m) => m.isActive);

            return (
              <div
                key={acc.id}
                className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-4 hover:bg-[var(--bg-surface-subtle)]/50"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[14px] font-semibold text-[var(--text-primary)]">
                      {acc.name}
                    </span>
                    <span className="font-mono-ledger text-[11px] px-1.5 py-0.5 rounded bg-[var(--bg-surface-subtle)] text-[var(--text-secondary)]">
                      {acc.currencyCode}
                    </span>
                    <ToneBadge tone={acc.isLiquid ? "accent" : "neutral"}>
                      {acc.isLiquid ? "Disponível na hora" : "Aplicado / Com carência"}
                    </ToneBadge>
                    {acc.status === "ARCHIVED" && (
                      <ToneBadge tone="neutral">Arquivada</ToneBadge>
                    )}
                    {accWarning?.deficitMinor !== undefined && (
                      <ToneBadge tone="warning">
                        Reserva Descoberta: −
                        {formatMinor(
                          Math.abs(accWarning.deficitMinor),
                          accWarning.currencyCode ?? acc.currencyCode,
                        )}
                      </ToneBadge>
                    )}
                  </div>

                  <div className="text-[12px] text-[var(--text-secondary)] flex flex-wrap items-center gap-2">
                    <span>{accountTypeLabel(acc.accountType)}</span>
                    {acc.institution && (
                      <>
                        <span>·</span>
                        <span>{acc.institution}</span>
                      </>
                    )}
                    <span>·</span>
                    <span>
                      Saldo inicial ({formatCivilDateBR(acc.initialBalanceDate)}):{" "}
                      <span className="tabular-nums">
                        {formatMinor(acc.initialBalanceMinor, acc.currencyCode)}
                      </span>
                    </span>
                  </div>

                  <div className="text-[11px] text-[var(--text-muted)] flex flex-wrap items-center gap-1.5">
                    <span>Formas aceitas:</span>
                    {activeAccMethods.length > 0 ? (
                      <span className="text-[var(--text-secondary)]">
                        {activeAccMethods
                          .map((m) => (m.isDefault ? `${m.name} (Padrão)` : m.name))
                          .join(" · ")}
                      </span>
                    ) : (
                      <>
                        <span>Nenhuma cadastrada</span>
                        {canWrite && (
                          <button
                            type="button"
                            onClick={() => {
                              void paymentMethodsApi
                                .applyDefaults(acc.id)
                                .then(async ({ data }) => {
                                  setPaymentMethodsForAccount(
                                    acc.id,
                                    Array.isArray(data) ? data : [],
                                  );
                                  pushToast({
                                    tone: "success",
                                    message: `Sugestões padrão aplicadas para "${acc.name}".`,
                                  });
                                  await refreshWorkspace();
                                  notifyDataChanged();
                                })
                                .catch((err) =>
                                  pushToast({
                                    tone: "error",
                                    message: humanizeUnknownError(err).message,
                                  }),
                                );
                            }}
                            className="inline-flex items-center gap-1 font-semibold text-[var(--accent-link)] hover:underline cursor-pointer"
                          >
                            <Sparkles className="w-3 h-3" aria-hidden="true" />
                            Aplicar sugestões padrão
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 ml-auto">
                  <div className="text-right">
                    <span className="block text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
                      Saldo derivado atual
                    </span>
                    <span
                      className={`text-[16px] font-semibold tabular-nums ${
                        acc.derivedCurrentBalanceMinor < 0
                          ? "text-[var(--semantic-expense)]"
                          : "text-[var(--text-primary)]"
                      }`}
                    >
                      {formatMinor(
                        acc.derivedCurrentBalanceMinor,
                        acc.currencyCode,
                      )}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {canCreateEntry && acc.status === "ACTIVE" && (
                      <Button
                        variant="secondary"
                        size="sm"
                        iconLeft={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
                        onClick={() =>
                          openQuickEntry({
                            contextId: activeContext.id,
                            accountId: acc.id,
                          })}
                      >
                        Lançar nesta conta
                      </Button>
                    )}
                    <Button
                      variant="subtle"
                      size="sm"
                      onClick={() =>
                        navigate(`/ledger?tab=statement&accountId=${acc.id}`)}
                    >
                      Ver extrato
                    </Button>
                    <Button
                      variant="subtle"
                      size="sm"
                      iconLeft={<CreditCard className="w-3.5 h-3.5" aria-hidden="true" />}
                      onClick={() => setPmDrawerAccount(acc)}
                    >
                      Formas ({activeAccMethods.length})
                    </Button>
                    {canReconcile && acc.status === "ACTIVE" && (
                      <Button
                        variant="secondary"
                        size="sm"
                        iconLeft={<Scale className="w-3.5 h-3.5" aria-hidden="true" />}
                        onClick={() => navigate(`/accounts/${acc.id}/reconcile`)}
                      >
                        Conferir saldo
                      </Button>
                    )}
                    {canWrite && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openEditModal(acc)}
                      >
                        Editar
                      </Button>
                    )}
                    {canArchive && (
                      <button
                        type="button"
                        onClick={() => void handleToggleArchive(acc)}
                        aria-label={
                          acc.status === "ACTIVE"
                            ? `Arquivar ${acc.name}`
                            : `Reativar ${acc.name}`
                        }
                        title={
                          acc.status === "ACTIVE" ? "Arquivar conta" : "Reativar"
                        }
                        className="p-1.5 rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] cursor-pointer"
                      >
                        <Archive className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(acc)}
                        aria-label={`Excluir ${acc.name}`}
                        title="Excluir definitivamente"
                        className="p-1.5 rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:text-[var(--semantic-expense)] hover:bg-[var(--semantic-expense-bg)] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Criar / Editar Conta */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingAccount
            ? `Editar conta · ${editingAccount.name}`
            : `Nova conta em ${activeContext.name}`
        }
        subtitle={
          editingAccount
            ? "Edite dados cadastrais, saldo inicial e moeda (enquanto não houver movimentações no extrato)."
            : "O saldo futuro será calculado automaticamente a partir do saldo inicial e das movimentações."
        }
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <div>
              {editingAccount && canWrite && (
                <Button
                  variant="ghost"
                  size="sm"
                  iconLeft={<Trash2 className="w-3.5 h-3.5" aria-hidden="true" />}
                  onClick={() => {
                    const target = editingAccount;
                    setModalOpen(false);
                    setDeleteTarget(target);
                  }}
                >
                  Excluir definitivamente
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button variant="secondary" onClick={() => setModalOpen(false)}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                loading={submitting}
                onClick={(e) => void handleSave(e)}
              >
                {editingAccount ? "Salvar alterações" : "Criar conta"}
              </Button>
            </div>
          </div>
        }
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-3.5">
          <div>
            <label
              htmlFor="acc-name"
              className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
            >
              Nome da conta <span className="text-[var(--semantic-expense)]">*</span>
            </label>
            <input
              id="acc-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Conta Corrente Principal, Reserva Banco X"
              className="ledger-input"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <LabelWithHelp
                htmlFor="acc-type"
                label="Tipo de conta"
                topicId="account.type"
              />
              <select
                id="acc-type"
                value={accountType}
                onChange={(e) => {
                  const nextType = e.target.value as AccountType;
                  setAccountType(nextType);
                  if (!editingAccount && !methodsCustomized) {
                    setDraftMethods(buildDraftSuggestions(nextType));
                  }
                }}
                className="ledger-input text-[13px]"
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
                htmlFor="acc-inst"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Instituição financeira
              </label>
              <input
                id="acc-inst"
                type="text"
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder="Ex.: Itaú, Nubank, Banco Inter"
                className="ledger-input"
              />
            </div>
          </div>

          {editingAccount && (
            <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] flex items-center justify-between text-[13px]">
              <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                Saldo atual derivado do extrato
              </span>
              <strong className="tabular-nums text-[var(--text-primary)]">
                {formatMinor(
                  editingAccount.derivedCurrentBalanceMinor,
                  editingAccount.currencyCode,
                )}
              </strong>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] gap-3">
            <div>
              <label
                htmlFor="acc-cur"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Moeda
              </label>
              <select
                id="acc-cur"
                value={currencyCode}
                disabled={Boolean(editingAccount && editingHasMovements)}
                onChange={(e) => setCurrencyCode(e.target.value)}
                className="ledger-input font-mono-ledger text-[13px]"
              >
                {availableCurrencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol})
                  </option>
                ))}
              </select>
            </div>
            <CurrencyInput
              id="acc-init-bal"
              label="Saldo inicial"
              helpId="account.initialBalanceAndDate"
              allowZero
              allowNegative
              disabled={Boolean(editingAccount && editingHasMovements)}
              currencyCode={currencyCode}
              valueMinor={initialBalanceMinor}
              onChangeMinor={setInitialBalanceMinor}
            />
          </div>

          <div>
            <LabelWithHelp
              htmlFor="acc-init-date"
              label="Data do saldo inicial"
              topicId="account.initialBalanceAndDate"
            />
            <input
              id="acc-init-date"
              type="date"
              disabled={Boolean(editingAccount && editingHasMovements)}
              value={initialBalanceDate}
              onChange={(e) => setInitialBalanceDate(e.target.value)}
              className="ledger-input font-mono-ledger text-[13px]"
            />
          </div>

          {editingAccount && editingHasMovements && (
            <ProtectedFieldNotice
              message="Esta conta já possui movimentações no extrato bancário; moeda e saldo inicial são preservados para manter a integridade."
              actionLabel={canReconcile ? "Conferir saldo com o banco" : undefined}
              onAction={
                canReconcile
                  ? () => {
                      const targetId = editingAccount.id;
                      setModalOpen(false);
                      navigate(`/accounts/${targetId}/reconcile`);
                    }
                  : undefined
              }
            />
          )}

          {!editingAccount ? (
            <div className="p-3 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <LabelWithHelp
                  label="Formas de pagamento desta conta"
                  topicId="account.paymentMethods"
                  labelClassName="block text-[12px] font-semibold text-[var(--text-primary)]"
                />
                <span className="text-[11px] text-[var(--text-muted)]">
                  Marque e escolha a padrão
                </span>
              </div>

              <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] rounded-[var(--radius-xs)]">
                {draftMethods.map((item, idx) => (
                  <div
                    key={`${item.name}-${idx}`}
                    className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[12px]"
                  >
                    <label className="inline-flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                      <input
                        type="checkbox"
                        checked={item.selected}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setMethodsCustomized(true);
                          setDraftMethods((prev) =>
                            prev.map((m, i) =>
                              i === idx
                                ? {
                                    ...m,
                                    selected: checked,
                                    isDefault: checked ? m.isDefault : false,
                                  }
                                : m
                            ),
                          );
                        }}
                        className="accent-[var(--accent-primary)]"
                      />
                      <span
                        className={`truncate ${
                          item.selected
                            ? "text-[var(--text-primary)] font-medium"
                            : "text-[var(--text-muted)] line-through"
                        }`}
                      >
                        {item.name}
                      </span>
                    </label>

                    {item.selected && (
                      <button
                        type="button"
                        onClick={() => {
                          setMethodsCustomized(true);
                          setDraftMethods((prev) =>
                            prev.map((m, i) => ({
                              ...m,
                              isDefault: i === idx,
                            })),
                          );
                        }}
                        className={`px-2 py-0.5 text-[11px] rounded-[var(--radius-xs)] inline-flex items-center gap-1 cursor-pointer ${
                          item.isDefault
                            ? "bg-[var(--accent-primary-subtle)] text-[var(--accent-link)] font-semibold"
                            : "text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)]"
                        }`}
                      >
                        <Star className="w-3 h-3" aria-hidden="true" />
                        {item.isDefault ? "Padrão" : "Tornar padrão"}
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px_auto] gap-1.5">
                <input
                  type="text"
                  value={customMethodName}
                  onChange={(e) => setCustomMethodName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddCustomDraftMethod();
                    }
                  }}
                  placeholder="+ Outra forma (ex.: Link de Pagamento)"
                  aria-label="Adicionar forma de pagamento personalizada"
                  className="ledger-input h-8 text-[12px]"
                />
                <select
                  aria-label="Modalidade da forma personalizada"
                  value={customMethodKind}
                  onChange={(e) =>
                    setCustomMethodKind(e.target.value as PaymentMethodKind)}
                  className="ledger-input h-8 text-[12px]"
                >
                  {PAYMENT_METHOD_KIND_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  variant="subtle"
                  size="sm"
                  onClick={handleAddCustomDraftMethod}
                >
                  Adicionar
                </Button>
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] flex items-center justify-between gap-2 text-[12px]">
              <span className="text-[var(--text-secondary)]">
                Formas de pagamento desta conta:{" "}
                <strong className="text-[var(--text-primary)]">
                  {(paymentMethodsByAccount[editingAccount.id] ?? []).filter(
                    (m) => m.isActive,
                  ).length}
                </strong>{" "}
                ativa(s)
              </span>
              <button
                type="button"
                onClick={() => {
                  const target = editingAccount;
                  setModalOpen(false);
                  setPmDrawerAccount(target);
                }}
                className="font-semibold text-[var(--accent-link)] hover:underline cursor-pointer"
              >
                Gerenciar formas de pagamento →
              </button>
            </div>
          )}

          <div className="flex items-start justify-between gap-2 p-3 rounded-[var(--radius-sm)] border border-[var(--border-hairline)]">
            <label className="flex items-start gap-2.5 cursor-pointer flex-1">
              <input
                type="checkbox"
                checked={isLiquid}
                onChange={(e) => setIsLiquid(e.target.checked)}
                className="mt-0.5 accent-[var(--accent-primary)]"
              />
              <span className="text-[12px] text-[var(--text-secondary)]">
                <strong className="block text-[var(--text-primary)]">
                  Dinheiro disponível para uso imediato
                </strong>
                Contas disponíveis na hora compõem a cobertura verificada para suas reservas acumuladas.
              </span>
            </label>
            <HelpTip topicId="account.isLiquid" />
          </div>

          {formError && (
            <div
              role="alert"
              className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] text-[13px] text-[var(--semantic-expense)]"
            >
              {formError}
            </div>
          )}
        </form>
      </Modal>

      <PaymentMethodsDrawer
        open={Boolean(pmDrawerAccount)}
        account={pmDrawerAccount}
        canWrite={canWrite}
        onClose={() => setPmDrawerAccount(null)}
      />

      <SafeDeleteConfirmModal
        open={Boolean(deleteTarget)}
        entityLabel="conta bancária"
        itemName={deleteTarget?.name ?? ""}
        itemSummary={
          deleteTarget
            ? `${accountTypeLabel(deleteTarget.accountType)} · ${deleteTarget.currencyCode}`
            : undefined
        }
        alternatives={
          deleteTarget
            ? [
                ...(deleteTarget.status === "ACTIVE" && canArchive
                  ? [
                      {
                        label: "Arquivar conta",
                        icon: <Archive className="w-3.5 h-3.5" aria-hidden="true" />,
                        onClick: () => handleToggleArchive(deleteTarget),
                      },
                    ]
                  : []),
                ...(canReconcile && deleteTarget.status === "ACTIVE"
                  ? [
                      {
                        label: "Conferir saldo",
                        variant: "subtle" as const,
                        icon: <Scale className="w-3.5 h-3.5" aria-hidden="true" />,
                        onClick: () =>
                          navigate(`/accounts/${deleteTarget.id}/reconcile`),
                      },
                    ]
                  : []),
              ]
            : []
        }
        onClose={() => setDeleteTarget(null)}
        onConfirmDelete={async () => {
          if (!deleteTarget) return;
          await ledgerApi.deleteAccount(deleteTarget.id);
          pushToast({
            tone: "success",
            message: `Conta "${deleteTarget.name}" excluída definitivamente.`,
          });
          await loadAccounts();
          await refreshWorkspace();
          notifyDataChanged();
        }}
      />
    </div>
  );
}

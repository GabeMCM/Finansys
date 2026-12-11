import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Archive, Landmark, Lock, Plus, Scale } from "lucide-react";
import { CurrencyRegistry } from "@finance/money";
import type { AccountType, FinancialAccountDto } from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { useRouter } from "@/app/router.tsx";
import { ledgerApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  formatCivilDateBR,
  formatMinor,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import { ContextDot, ToneBadge } from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { HelpTip, LabelWithHelp } from "@/shared/ui/HelpTip.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";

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

  function openCreateModal() {
    setEditingAccount(null);
    setName("");
    setInstitution("");
    setAccountType("CHECKING");
    setCurrencyCode(activeContext?.defaultCurrencyCode ?? "BRL");
    setInitialBalanceMinor(0);
    setInitialBalanceDate(todayCivilDate(activeContext?.timezone));
    setIsLiquid(true);
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(acc: FinancialAccountDto) {
    setEditingAccount(acc);
    setName(acc.name);
    setInstitution(acc.institution ?? "");
    setAccountType(acc.accountType);
    setCurrencyCode(acc.currencyCode);
    setInitialBalanceMinor(acc.initialBalanceMinor);
    setInitialBalanceDate(acc.initialBalanceDate);
    setIsLiquid(acc.isLiquid);
    setFormError(null);
    setModalOpen(true);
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
        });
        pushToast({
          tone: "success",
          message: "Dados da conta atualizados.",
        });
      } else {
        await ledgerApi.createAccount(activeContext.id, {
          name: name.trim(),
          institution: institution.trim() || null,
          accountType,
          currencyCode,
          initialBalanceMinor: initialBalanceMinor ?? 0,
          initialBalanceDate,
          isLiquid,
        });
        pushToast({
          tone: "success",
          message: "Conta financeira cadastrada com saldo derivado ativo.",
        });
      }
      setModalOpen(false);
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
            ? "O saldo atual é sempre derivado do razão e nunca pode ser sobrescrito manualmente."
            : "O saldo futuro será calculado automaticamente a partir do saldo inicial e das movimentações."
        }
        footer={
          <>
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
          </>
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
                onChange={(e) => setAccountType(e.target.value as AccountType)}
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

          {!editingAccount ? (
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
                currencyCode={currencyCode}
                valueMinor={initialBalanceMinor}
                onChangeMinor={setInitialBalanceMinor}
              />
            </div>
          ) : (
            <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] flex items-center justify-between text-[13px]">
              <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                Saldo atual derivado (somente leitura)
              </span>
              <strong className="tabular-nums text-[var(--text-primary)]">
                {formatMinor(
                  editingAccount.derivedCurrentBalanceMinor,
                  editingAccount.currencyCode,
                )}
              </strong>
            </div>
          )}

          {!editingAccount && (
            <div>
              <LabelWithHelp
                htmlFor="acc-init-date"
                label="Data do saldo inicial"
                topicId="account.initialBalanceAndDate"
              />
              <input
                id="acc-init-date"
                type="date"
                value={initialBalanceDate}
                onChange={(e) => setInitialBalanceDate(e.target.value)}
                className="ledger-input font-mono-ledger text-[13px]"
              />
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
    </div>
  );
}

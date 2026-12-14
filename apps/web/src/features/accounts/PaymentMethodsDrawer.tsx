import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Check, CreditCard, Pencil, Sparkles, Star, Trash2, X } from "lucide-react";
import type { FinancialAccountDto } from "@finance/contracts";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import {
  type AccountPaymentMethodDto,
  paymentMethodsApi,
} from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  humanizePaymentMethodKind,
  PAYMENT_METHOD_KIND_OPTIONS,
  type PaymentMethodKind,
} from "@/shared/paymentMethods/paymentMethodPresets.ts";
import { ToneBadge } from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { Drawer } from "@/shared/ui/Drawer.tsx";
import { LabelWithHelp } from "@/shared/ui/HelpTip.tsx";
import { SafeDeleteConfirmModal } from "@/shared/ui/SafeDeleteConfirmModal.tsx";

export interface PaymentMethodsDrawerProps {
  open: boolean;
  account: FinancialAccountDto | null;
  canWrite: boolean;
  onClose: () => void;
}

export function PaymentMethodsDrawer({
  open,
  account,
  canWrite,
  onClose,
}: PaymentMethodsDrawerProps) {
  const {
    paymentMethodsByAccount,
    setPaymentMethodsForAccount,
    upsertPaymentMethodInAccount,
    removePaymentMethodInAccount,
    notifyDataChanged,
  } = useFinanceWorkspace();
  const { pushToast } = useToast();

  const [loading, setLoading] = useState(false);
  const [showInactive, setShowInactive] = useState(true);

  const [newName, setNewName] = useState("");
  const [newKind, setNewKind] = useState<PaymentMethodKind>("OTHER");
  const [newIsDefault, setNewIsDefault] = useState(false);
  const [adding, setAdding] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editKind, setEditKind] = useState<PaymentMethodKind>("OTHER");
  const [savingEdit, setSavingEdit] = useState(false);

  const [applyingDefaults, setApplyingDefaults] = useState(false);
  const [deleteTarget, setDeleteTarget] =
    useState<AccountPaymentMethodDto | null>(null);

  const loadMethods = useCallback(
    async (accId: string) => {
      setLoading(true);
      try {
        const { data } = await paymentMethodsApi.list(accId, {
          includeInactive: true,
        });
        setPaymentMethodsForAccount(accId, Array.isArray(data) ? data : []);
      } catch (err) {
        pushToast({
          tone: "error",
          message: humanizeUnknownError(err).message,
        });
      } finally {
        setLoading(false);
      }
    },
    [pushToast, setPaymentMethodsForAccount],
  );

  useEffect(() => {
    if (!open || !account?.id) {
      setEditingId(null);
      setDeleteTarget(null);
      return;
    }
    setNewName("");
    setNewKind("OTHER");
    setNewIsDefault(false);
    setEditingId(null);
    void loadMethods(account.id);
  }, [open, account?.id, loadMethods]);

  const methods = account ? paymentMethodsByAccount[account.id] ?? [] : [];
  const visibleMethods = showInactive
    ? methods
    : methods.filter((m) => m.isActive);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    if (!account || !canWrite) return;
    const trimmed = newName.trim();
    if (!trimmed) {
      pushToast({
        tone: "warning",
        message: "Informe o nome da forma de pagamento.",
      });
      return;
    }
    setAdding(true);
    try {
      const { data: created } = await paymentMethodsApi.create(account.id, {
        name: trimmed,
        methodKind: newKind,
        isDefault: newIsDefault,
      });
      upsertPaymentMethodInAccount(account.id, created);
      setNewName("");
      setNewKind("OTHER");
      setNewIsDefault(false);
      pushToast({
        tone: "success",
        message: `Forma de pagamento "${created.name}" adicionada.`,
      });
      notifyDataChanged();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setAdding(false);
    }
  }

  async function handleApplyDefaults() {
    if (!account || !canWrite) return;
    setApplyingDefaults(true);
    try {
      const { data } = await paymentMethodsApi.applyDefaults(account.id);
      if (Array.isArray(data) && data.length > 0) {
        setPaymentMethodsForAccount(account.id, data);
      } else {
        await loadMethods(account.id);
      }
      pushToast({
        tone: "success",
        message: `Sugestões padrão aplicadas para "${account.name}".`,
      });
      notifyDataChanged();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setApplyingDefaults(false);
    }
  }

  async function handleSaveRename(method: AccountPaymentMethodDto) {
    if (!account || !canWrite) return;
    const trimmed = editName.trim();
    if (!trimmed) {
      pushToast({
        tone: "warning",
        message: "O nome da forma de pagamento não pode ficar vazio.",
      });
      return;
    }
    setSavingEdit(true);
    try {
      const { data: updated } = await paymentMethodsApi.update(method.id, {
        name: trimmed,
        methodKind: editKind,
      });
      upsertPaymentMethodInAccount(account.id, updated);
      setEditingId(null);
      pushToast({
        tone: "success",
        message: `Forma de pagamento atualizada para "${updated.name}".`,
      });
      notifyDataChanged();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleSetDefault(method: AccountPaymentMethodDto) {
    if (!account || !canWrite) return;
    try {
      const { data: updated } = await paymentMethodsApi.update(method.id, {
        isDefault: true,
        isActive: true,
      });
      upsertPaymentMethodInAccount(account.id, updated);
      pushToast({
        tone: "success",
        message: `"${updated.name}" definida como padrão de ${account.name}.`,
      });
      notifyDataChanged();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    }
  }

  async function handleToggleActive(method: AccountPaymentMethodDto) {
    if (!account || !canWrite) return;
    const nextActive = !method.isActive;
    try {
      const { data: updated } = await paymentMethodsApi.update(method.id, {
        isActive: nextActive,
      });
      upsertPaymentMethodInAccount(account.id, updated);
      pushToast({
        tone: "info",
        message: nextActive
          ? `"${updated.name}" reativada para novos lançamentos.`
          : `"${updated.name}" inativada. Lançamentos antigos continuam preservados.`,
      });
      notifyDataChanged();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    }
  }

  return (
    <>
      <Drawer
        open={open && Boolean(account)}
        onClose={onClose}
        title={
          account
            ? `Formas de pagamento · ${account.name}`
            : "Formas de pagamento"
        }
        subtitle="Defina os meios aceitos por esta conta, marque uma forma padrão e gerencie com segurança."
        widthClass="max-w-lg"
        footer={
          <Button variant="secondary" onClick={onClose}>
            Fechar
          </Button>
        }
      >
        {account && (
          <div className="space-y-4">
            {canWrite && (
              <form
                onSubmit={(e) => void handleAdd(e)}
                className="p-3.5 rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]/60 space-y-2.5"
              >
                <LabelWithHelp
                  htmlFor="pm-new-name"
                  label="Adicionar forma de pagamento nesta conta"
                  topicId="account.paymentMethods"
                  labelClassName="block text-[12px] font-semibold text-[var(--text-primary)]"
                />

                <div className="grid grid-cols-1 sm:grid-cols-[1fr_170px] gap-2">
                  <input
                    id="pm-new-name"
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Ex.: PIX, Cartão de Débito, Cheque"
                    className="ledger-input text-[13px]"
                  />
                  <select
                    aria-label="Modalidade da nova forma"
                    value={newKind}
                    onChange={(e) =>
                      setNewKind(e.target.value as PaymentMethodKind)}
                    className="ledger-input text-[13px]"
                  >
                    {PAYMENT_METHOD_KIND_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={newIsDefault}
                      onChange={(e) => setNewIsDefault(e.target.checked)}
                      className="accent-[var(--accent-primary)]"
                    />
                    Definir como forma padrão
                  </label>
                  <Button type="submit" variant="primary" size="sm" loading={adding}>
                    Adicionar
                  </Button>
                </div>
              </form>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[12px] text-[var(--text-secondary)]">
                {methods.length}{" "}
                {methods.length === 1
                  ? "forma cadastrada"
                  : "formas cadastradas"}
              </span>

              <div className="flex items-center gap-3">
                {canWrite && (
                  <Button
                    variant="subtle"
                    size="sm"
                    loading={applyingDefaults}
                    iconLeft={<Sparkles className="w-3.5 h-3.5" aria-hidden="true" />}
                    onClick={() => void handleApplyDefaults()}
                  >
                    Aplicar sugestões padrão
                  </Button>
                )}
                <label className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showInactive}
                    onChange={(e) => setShowInactive(e.target.checked)}
                    className="accent-[var(--accent-primary)]"
                  />
                  Mostrar inativas
                </label>
              </div>
            </div>

            {loading && methods.length === 0 ? (
              <div className="p-4 text-center text-[13px] text-[var(--text-muted)]">
                Carregando formas de pagamento...
              </div>
            ) : visibleMethods.length === 0 ? (
              <div className="p-5 rounded-[var(--radius-md)] border border-dashed border-[var(--border-strong)] text-center space-y-2.5">
                <CreditCard
                  className="w-5 h-5 mx-auto text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <p className="text-[13px] text-[var(--text-secondary)]">
                  Nenhuma forma de pagamento cadastrada para{" "}
                  <strong>{account.name}</strong>.
                </p>
                {canWrite && (
                  <Button
                    variant="primary"
                    size="sm"
                    loading={applyingDefaults}
                    onClick={() => void handleApplyDefaults()}
                  >
                    Aplicar sugestões padrão
                  </Button>
                )}
              </div>
            ) : (
              <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] divide-y divide-[var(--border-hairline)]">
                {visibleMethods.map((method) => {
                  const isEditing = editingId === method.id;
                  const usage = method.usageCount ?? 0;

                  return (
                    <div key={method.id} className="p-3 space-y-2">
                      {isEditing ? (
                        <div className="space-y-2">
                          <div className="grid grid-cols-1 sm:grid-cols-[1fr_155px] gap-2">
                            <input
                              type="text"
                              aria-label={`Renomear ${method.name}`}
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="ledger-input text-[13px]"
                            />
                            <select
                              aria-label="Modalidade"
                              value={editKind}
                              onChange={(e) =>
                                setEditKind(e.target.value as PaymentMethodKind)}
                              className="ledger-input text-[13px]"
                            >
                              {PAYMENT_METHOD_KIND_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              variant="secondary"
                              size="sm"
                              iconLeft={<X className="w-3.5 h-3.5" aria-hidden="true" />}
                              onClick={() => setEditingId(null)}
                            >
                              Cancelar
                            </Button>
                            <Button
                              variant="primary"
                              size="sm"
                              loading={savingEdit}
                              iconLeft={<Check className="w-3.5 h-3.5" aria-hidden="true" />}
                              onClick={() => void handleSaveRename(method)}
                            >
                              Salvar
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`text-[13px] font-semibold ${
                                  method.isActive
                                    ? "text-[var(--text-primary)]"
                                    : "text-[var(--text-muted)] line-through"
                                }`}
                              >
                                {method.name}
                              </span>
                              {method.isDefault && method.isActive && (
                                <ToneBadge tone="accent">Padrão</ToneBadge>
                              )}
                              {!method.isActive && (
                                <ToneBadge tone="neutral">Inativa</ToneBadge>
                              )}
                            </div>
                            <div className="text-[11px] text-[var(--text-secondary)] flex flex-wrap items-center gap-2">
                              <span>
                                {humanizePaymentMethodKind(
                                  method.methodKind ?? method.kind,
                                )}
                              </span>
                              <span>·</span>
                              <span>
                                {usage === 0
                                  ? "Sem vínculos (pode excluir)"
                                  : `${usage} ${usage === 1 ? "uso registrado" : "usos registrados"}`}
                              </span>
                            </div>
                          </div>

                          {canWrite && (
                            <div className="flex flex-wrap items-center gap-1">
                              {method.isActive && !method.isDefault && (
                                <button
                                  type="button"
                                  onClick={() => void handleSetDefault(method)}
                                  aria-label={`Tornar ${method.name} padrão`}
                                  title="Definir como padrão"
                                  className="px-2 py-1 text-[11px] font-medium rounded-[var(--radius-xs)] text-[var(--accent-link)] hover:bg-[var(--accent-primary-subtle)] cursor-pointer inline-flex items-center gap-1"
                                >
                                  <Star className="w-3 h-3" aria-hidden="true" />
                                  Padrão
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingId(method.id);
                                  setEditName(method.name);
                                  setEditKind(
                                    method.methodKind ?? method.kind ?? "OTHER",
                                  );
                                }}
                                aria-label={`Renomear ${method.name}`}
                                title="Renomear"
                                className="p-1.5 rounded-[var(--radius-xs)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleActive(method)}
                                className="px-2 py-1 text-[11px] font-medium rounded-[var(--radius-xs)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] cursor-pointer"
                              >
                                {method.isActive ? "Inativar" : "Reativar"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(method)}
                                aria-label={`Excluir ${method.name}`}
                                title="Excluir definitivamente"
                                className="p-1.5 rounded-[var(--radius-xs)] text-[var(--text-secondary)] hover:text-[var(--semantic-expense)] hover:bg-[var(--semantic-expense-bg)] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </Drawer>

      <SafeDeleteConfirmModal
        open={Boolean(deleteTarget)}
        entityLabel="forma de pagamento"
        itemName={deleteTarget?.name ?? ""}
        itemSummary={account ? `Conta ${account.name}` : undefined}
        blockedReason={
          deleteTarget && (deleteTarget.usageCount ?? 0) > 0
            ? `Existem ${deleteTarget.usageCount} lançamento(s) ou movimentação(ões) vinculados a "${deleteTarget.name}".`
            : null
        }
        alternatives={
          deleteTarget && deleteTarget.isActive
            ? [
                {
                  label: "Inativar forma em vez de excluir",
                  variant: "primary",
                  onClick: () => handleToggleActive(deleteTarget),
                },
              ]
            : []
        }
        onClose={() => setDeleteTarget(null)}
        onConfirmDelete={async () => {
          if (!account || !deleteTarget) return;
          await paymentMethodsApi.delete(deleteTarget.id);
          removePaymentMethodInAccount(account.id, deleteTarget.id);
          pushToast({
            tone: "success",
            message: `Forma de pagamento "${deleteTarget.name}" excluída definitivamente.`,
          });
          notifyDataChanged();
        }}
      />
    </>
  );
}

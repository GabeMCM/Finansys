import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Archive, FolderTree, Plus, Trash2 } from "lucide-react";
import { CurrencyRegistry } from "@finance/money";
import type { ContextType, FinancialContextDto } from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { useRouter } from "@/app/router.tsx";
import { contextsApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { ContextDot, ContextTypeLabel, ToneBadge } from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { LabelWithHelp } from "@/shared/ui/HelpTip.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";
import { SafeDeleteConfirmModal } from "@/shared/ui/SafeDeleteConfirmModal.tsx";

const FALLBACK_CURRENCIES = CurrencyRegistry.list(true);

export function ContextsCategoriesPage() {
  const { hasOrgPermission, hasPermission } = useAuth();
  const { contexts, activeContext, currencies, refreshWorkspace } =
    useFinanceWorkspace();
  const { pushToast } = useToast();
  const { navigate } = useRouter();

  const [allContexts, setAllContexts] = useState<FinancialContextDto[]>([]);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [deleteTarget, setDeleteTarget] =
    useState<FinancialContextDto | null>(null);

  // Modal Contexto
  const [ctxModalOpen, setCtxModalOpen] = useState(false);
  const [editingCtx, setEditingCtx] = useState<FinancialContextDto | null>(
    null,
  );
  const [ctxName, setCtxName] = useState("");
  const [ctxType, setCtxType] = useState<ContextType>("PERSONAL");
  const [ctxCurrency, setCtxCurrency] = useState("BRL");
  const [ctxDescription, setCtxDescription] = useState("");
  const [savingCtx, setSavingCtx] = useState(false);
  const [ctxError, setCtxError] = useState<string | null>(null);

  const availableCurrencies = currencies.length > 0
    ? currencies
    : FALLBACK_CURRENCIES;

  const loadAllContexts = useCallback(async () => {
    try {
      const { data } = await contextsApi.list({ includeArchived });
      setAllContexts(data);
    } catch {
      setAllContexts(contexts);
    }
  }, [includeArchived, contexts]);

  useEffect(() => {
    void loadAllContexts();
  }, [loadAllContexts]);

  const canManageContexts = hasOrgPermission("context:manage");
  const canReadCategories = activeContext
    ? hasPermission(activeContext.id, "category:read")
    : contexts.some((c) => hasPermission(c.id, "category:read"));

  function openCreateContext() {
    setEditingCtx(null);
    setCtxName("");
    setCtxType("BUSINESS");
    setCtxCurrency("BRL");
    setCtxDescription("");
    setCtxError(null);
    setCtxModalOpen(true);
  }

  function openEditContext(ctx: FinancialContextDto) {
    setEditingCtx(ctx);
    setCtxName(ctx.name);
    setCtxType(ctx.contextType);
    setCtxCurrency(ctx.defaultCurrencyCode);
    setCtxDescription(ctx.description ?? "");
    setCtxError(null);
    setCtxModalOpen(true);
  }

  async function handleSaveContext(e: FormEvent) {
    e.preventDefault();
    setCtxError(null);
    if (!ctxName.trim()) {
      setCtxError("Informe o nome do perfil financeiro.");
      return;
    }

    setSavingCtx(true);
    try {
      if (editingCtx) {
        await contextsApi.update(editingCtx.id, {
          name: ctxName.trim(),
          contextType: ctxType,
          defaultCurrencyCode: ctxCurrency,
          description: ctxDescription.trim() || null,
        });
        pushToast({
          tone: "success",
          message: "Perfil financeiro atualizado.",
        });
      } else {
        await contextsApi.create({
          name: ctxName.trim(),
          contextType: ctxType,
          defaultCurrencyCode: ctxCurrency,
          description: ctxDescription.trim() || undefined,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone ||
            "America/Sao_Paulo",
          seedDefaultCategories: true,
        });
        pushToast({
          tone: "success",
          message: "Perfil financeiro criado com categorias iniciais.",
        });
      }
      setCtxModalOpen(false);
      await refreshWorkspace();
      await loadAllContexts();
    } catch (err) {
      setCtxError(humanizeUnknownError(err).message);
    } finally {
      setSavingCtx(false);
    }
  }

  async function handleToggleArchiveContext(ctx: FinancialContextDto) {
    const nextArchived = ctx.status === "ACTIVE";
    try {
      await contextsApi.archive(ctx.id, { archived: nextArchived });
      pushToast({
        tone: "info",
        message: nextArchived
          ? `Perfil "${ctx.name}" arquivado preservando o histórico.`
          : `Perfil "${ctx.name}" reativado.`,
      });
      await refreshWorkspace();
      await loadAllContexts();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[20px] leading-7 font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Perfis Financeiros
          </h1>
          <p className="text-[13px] text-[var(--text-secondary)]">
            Separe finanças pessoais, familiares e empresariais com contas e categorias independentes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canReadCategories && (
            <Button
              variant="secondary"
              size="sm"
              iconLeft={<FolderTree className="w-4 h-4" aria-hidden="true" />}
              onClick={() => navigate("/settings/categories")}
            >
              Categorias &amp; Subcategorias
            </Button>
          )}
          {canManageContexts && (
            <Button
              variant="primary"
              size="sm"
              iconLeft={<Plus className="w-4 h-4" aria-hidden="true" />}
              onClick={openCreateContext}
            >
              Novo Perfil
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="inline-flex items-center gap-2 text-[13px] text-[var(--text-secondary)] cursor-pointer">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => setIncludeArchived(e.target.checked)}
            className="accent-[var(--accent-primary)]"
          />
          Exibir perfis arquivados
        </label>
      </div>

      {allContexts.length === 0 ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)]">
          <EmptyState
            icon={<FolderTree className="w-5 h-5" aria-hidden="true" />}
            title="Nenhum perfil financeiro encontrado"
            description="Crie seu primeiro perfil financeiro para organizar contas, lançamentos e categorias."
          />
        </div>
      ) : (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] divide-y divide-[var(--border-hairline)]">
          {allContexts.map((ctx) => (
            <div
              key={ctx.id}
              className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <ContextDot contextType={ctx.contextType} />
                  <span className="text-[14px] font-semibold text-[var(--text-primary)]">
                    {ctx.name}
                  </span>
                  <ToneBadge tone="neutral">
                    {ContextTypeLabel(ctx.contextType)}
                  </ToneBadge>
                  <span className="font-mono-ledger text-[11px] text-[var(--text-muted)]">
                    {ctx.defaultCurrencyCode}
                  </span>
                  {ctx.status === "ARCHIVED" && (
                    <ToneBadge tone="warning">Arquivado</ToneBadge>
                  )}
                </div>
                {ctx.description && (
                  <p className="text-[12px] text-[var(--text-secondary)]">
                    {ctx.description}
                  </p>
                )}
              </div>

              {canManageContexts && (
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => openEditContext(ctx)}
                  >
                    Editar
                  </Button>
                  <button
                    type="button"
                    onClick={() => void handleToggleArchiveContext(ctx)}
                    aria-label={
                      ctx.status === "ACTIVE"
                        ? `Arquivar ${ctx.name}`
                        : `Reativar ${ctx.name}`
                    }
                    className="p-1.5 rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] cursor-pointer"
                  >
                    <Archive className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(ctx)}
                    aria-label={`Excluir ${ctx.name}`}
                    title="Excluir definitivamente"
                    className="p-1.5 rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:text-[var(--semantic-expense)] hover:bg-[var(--semantic-expense-bg)] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Modal Contexto */}
      <Modal
        open={ctxModalOpen}
        onClose={() => setCtxModalOpen(false)}
        title={editingCtx ? "Editar perfil financeiro" : "Novo perfil financeiro"}
        footer={
          <>
            <Button variant="secondary" onClick={() => setCtxModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={savingCtx}
              onClick={(e) => void handleSaveContext(e)}
            >
              Salvar perfil
            </Button>
          </>
        }
      >
        <form onSubmit={(e) => void handleSaveContext(e)} className="space-y-3.5">
          <div>
            <LabelWithHelp
              htmlFor="ctx-name"
              label="Nome do perfil"
              required
              topicId="context.nameAndType"
            />
            <input
              id="ctx-name"
              type="text"
              required
              value={ctxName}
              onChange={(e) => setCtxName(e.target.value)}
              placeholder="Ex.: Empresa Alpha, Finanças Familiares"
              className="ledger-input"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <LabelWithHelp
                htmlFor="ctx-type"
                label="Finalidade"
                topicId="context.nameAndType"
              />
              <select
                id="ctx-type"
                value={ctxType}
                onChange={(e) => setCtxType(e.target.value as ContextType)}
                className="ledger-input text-[13px]"
              >
                <option value="PERSONAL">Pessoal</option>
                <option value="FAMILY">Familiar</option>
                <option value="BUSINESS">Empresarial</option>
                <option value="FREELANCE">Autônomo</option>
                <option value="OTHER">Outro</option>
              </select>
            </div>
            <div>
              <LabelWithHelp
                htmlFor="ctx-cur"
                label="Moeda padrão"
                topicId="context.defaultCurrency"
              />
              <select
                id="ctx-cur"
                value={ctxCurrency}
                onChange={(e) => setCtxCurrency(e.target.value)}
                className="ledger-input font-mono-ledger text-[13px]"
              >
                {availableCurrencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="ctx-desc"
              className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
            >
              Descrição (opcional)
            </label>
            <input
              id="ctx-desc"
              type="text"
              value={ctxDescription}
              onChange={(e) => setCtxDescription(e.target.value)}
              className="ledger-input"
            />
          </div>

          {ctxError && (
            <div
              role="alert"
              className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] text-[13px] text-[var(--semantic-expense)]"
            >
              {ctxError}
            </div>
          )}
        </form>
      </Modal>

      <SafeDeleteConfirmModal
        open={Boolean(deleteTarget)}
        entityLabel="perfil financeiro"
        itemName={deleteTarget?.name ?? ""}
        itemSummary={
          deleteTarget
            ? `${ContextTypeLabel(deleteTarget.contextType)} · ${deleteTarget.defaultCurrencyCode}`
            : undefined
        }
        alternatives={
          deleteTarget && deleteTarget.status === "ACTIVE"
            ? [
                {
                  label: "Arquivar perfil em vez de excluir",
                  icon: <Archive className="w-3.5 h-3.5" aria-hidden="true" />,
                  onClick: () => handleToggleArchiveContext(deleteTarget),
                },
              ]
            : []
        }
        onClose={() => setDeleteTarget(null)}
        onConfirmDelete={async () => {
          if (!deleteTarget) return;
          await contextsApi.delete(deleteTarget.id);
          pushToast({
            tone: "success",
            message: `Perfil financeiro "${deleteTarget.name}" excluído definitivamente.`,
          });
          await refreshWorkspace();
          await loadAllContexts();
        }}
      />
    </div>
  );
}

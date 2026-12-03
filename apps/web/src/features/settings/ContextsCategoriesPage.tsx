import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Archive, FolderTree, Lock, Plus } from "lucide-react";
import { CurrencyRegistry } from "@finance/money";
import type {
  CategoryDto,
  CategoryNature,
  ContextType,
  DreClassification,
  FinancialContextDto,
} from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { contextsApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { ContextDot, ContextTypeLabel, ToneBadge } from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";
import {
  defaultDreClassificationForNature,
  DRE_CLASSIFICATION_OPTIONS,
  humanizeDreClassification,
} from "../reporting/reportingHelpers.ts";

const FALLBACK_CURRENCIES = CurrencyRegistry.list(true);

export function ContextsCategoriesPage() {
  const { hasOrgPermission, hasPermission } = useAuth();
  const {
    contexts,
    activeContext,
    currencies,
    refreshWorkspace,
  } = useFinanceWorkspace();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<"contexts" | "categories">("contexts");
  const [allContexts, setAllContexts] = useState<FinancialContextDto[]>([]);
  const [includeArchived, setIncludeArchived] = useState(false);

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

  // Categorias
  const [catContextId, setCatContextId] = useState(activeContext?.id ?? "");
  const [catNature, setCatNature] = useState<CategoryNature>("EXPENSE");
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [includeInactiveCats, setIncludeInactiveCats] = useState(false);
  const [loadingCats, setLoadingCats] = useState(false);

  const [catModalOpen, setCatModalOpen] = useState(false);
  const [catName, setCatName] = useState("");
  const [catParentId, setCatParentId] = useState<string>("");
  const [catDreClass, setCatDreClass] = useState<DreClassification>(
    "OPERATIONAL_VARIABLE",
  );
  const [savingCat, setSavingCat] = useState(false);
  const [catError, setCatError] = useState<string | null>(null);

  const availableCurrencies = currencies.length > 0
    ? currencies
    : FALLBACK_CURRENCIES;

  useEffect(() => {
    if (!catContextId && contexts[0]) {
      setCatContextId(contexts[0].id);
    }
  }, [contexts, catContextId]);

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

  const loadCategories = useCallback(async () => {
    if (!catContextId) return;
    setLoadingCats(true);
    try {
      const { data } = await contextsApi.listCategories(catContextId, {
        nature: catNature,
        includeInactive: includeInactiveCats,
      });
      setCategories(data);
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setLoadingCats(false);
    }
  }, [catContextId, catNature, includeInactiveCats, pushToast]);

  useEffect(() => {
    if (tab === "categories") {
      void loadCategories();
    }
  }, [tab, loadCategories]);

  const canManageContexts = hasOrgPermission("context:manage");
  const canManageCats = catContextId
    ? hasPermission(catContextId, "category:manage")
    : false;

  const rootCategories = useMemo(
    () => categories.filter((c) => !c.parentId),
    [categories],
  );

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
      setCtxError("Informe o nome do contexto financeiro.");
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
          message: "Contexto financeiro atualizado.",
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
          message: "Contexto financeiro criado com categorias iniciais.",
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
          ? `Contexto "${ctx.name}" arquivado preservando o histórico.`
          : `Contexto "${ctx.name}" reativado.`,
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

  async function handleSaveCategory(e: FormEvent) {
    e.preventDefault();
    if (!catContextId) return;
    setCatError(null);
    if (!catName.trim()) {
      setCatError("Informe o nome da categoria.");
      return;
    }
    setSavingCat(true);
    try {
      await contextsApi.createCategory(catContextId, {
        name: catName.trim(),
        nature: catNature,
        parentId: catParentId || null,
        dreClassification: catParentId ? undefined : catDreClass,
      });
      pushToast({
        tone: "success",
        message: catParentId ? "Subcategoria criada." : "Categoria criada.",
      });
      setCatModalOpen(false);
      await loadCategories();
      await refreshWorkspace();
    } catch (err) {
      setCatError(humanizeUnknownError(err).message);
    } finally {
      setSavingCat(false);
    }
  }

  async function handleToggleCategoryActive(cat: CategoryDto) {
    if (!catContextId) return;
    try {
      await contextsApi.updateCategory(catContextId, cat.id, {
        isActive: !cat.isActive,
      });
      pushToast({
        tone: "info",
        message: cat.isActive
          ? `Categoria "${cat.name}" inativada preservando lançamentos históricos.`
          : `Categoria "${cat.name}" reativada.`,
      });
      await loadCategories();
      await refreshWorkspace();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    }
  }

  async function handleUpdateDreClassification(
    cat: CategoryDto,
    nextClass: DreClassification,
  ) {
    if (!catContextId) return;
    try {
      await contextsApi.updateCategory(catContextId, cat.id, {
        dreClassification: nextClass,
      });
      pushToast({
        tone: "success",
        message: `Classificação no DRE de "${cat.name}" atualizada para ${humanizeDreClassification(nextClass)}.`,
      });
      await loadCategories();
      await refreshWorkspace();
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
            Contextos Financeiros &amp; Categorias
          </h1>
          <p className="text-[13px] text-[var(--text-secondary)]">
            Isole finanças pessoais, familiares e empresariais com árvores de
            classificação independentes.
          </p>
        </div>

        <div
          role="tablist"
          className="inline-flex p-1 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "contexts"}
            onClick={() => setTab("contexts")}
            className={`px-3 py-1.5 text-[13px] font-medium rounded-[4px] cursor-pointer ${
              tab === "contexts"
                ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)]"
                : "text-[var(--text-secondary)]"
            }`}
          >
            Contextos
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "categories"}
            onClick={() => setTab("categories")}
            className={`px-3 py-1.5 text-[13px] font-medium rounded-[4px] cursor-pointer ${
              tab === "categories"
                ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)]"
                : "text-[var(--text-secondary)]"
            }`}
          >
            Categorias e Subcategorias
          </button>
        </div>
      </div>

      {tab === "contexts" ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-[13px] text-[var(--text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(e) => setIncludeArchived(e.target.checked)}
                className="accent-[var(--accent-primary)]"
              />
              Exibir contextos arquivados
            </label>

            {canManageContexts && (
              <Button
                variant="primary"
                size="sm"
                iconLeft={<Plus className="w-4 h-4" aria-hidden="true" />}
                onClick={openCreateContext}
              >
                Novo Contexto
              </Button>
            )}
          </div>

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
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label htmlFor="cat-ctx-sel" className="sr-only">
                  Contexto das categorias
                </label>
                <select
                  id="cat-ctx-sel"
                  value={catContextId}
                  onChange={(e) => setCatContextId(e.target.value)}
                  className="ledger-input h-8 text-[13px]"
                >
                  {contexts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="inline-flex rounded-[var(--radius-xs)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] p-0.5">
                <button
                  type="button"
                  onClick={() => setCatNature("EXPENSE")}
                  className={`px-3 py-1 text-[12px] font-medium rounded-[3px] cursor-pointer ${
                    catNature === "EXPENSE"
                      ? "bg-[var(--bg-surface)] text-[var(--text-primary)]"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  Despesas
                </button>
                <button
                  type="button"
                  onClick={() => setCatNature("INCOME")}
                  className={`px-3 py-1 text-[12px] font-medium rounded-[3px] cursor-pointer ${
                    catNature === "INCOME"
                      ? "bg-[var(--bg-surface)] text-[var(--text-primary)]"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  Receitas
                </button>
              </div>

              <label className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeInactiveCats}
                  onChange={(e) => setIncludeInactiveCats(e.target.checked)}
                  className="accent-[var(--accent-primary)]"
                />
                Mostrar inativas
              </label>
            </div>

            {canManageCats && (
              <Button
                variant="primary"
                size="sm"
                iconLeft={<Plus className="w-4 h-4" aria-hidden="true" />}
                onClick={() => {
                  setCatName("");
                  setCatParentId("");
                  setCatDreClass(defaultDreClassificationForNature(catNature));
                  setCatError(null);
                  setCatModalOpen(true);
                }}
              >
                Nova Categoria
              </Button>
            )}
          </div>

          <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
            {loadingCats ? (
              <div className="p-6 text-center text-[13px] text-[var(--text-muted)]">
                Carregando árvore de categorias...
              </div>
            ) : rootCategories.length === 0 ? (
              <EmptyState
                icon={<FolderTree className="w-5 h-5" aria-hidden="true" />}
                title="Nenhuma categoria cadastrada neste filtro"
                description="Categorias organizam receitas e despesas independentemente das contas financeiras."
              />
            ) : (
              <ul className="divide-y divide-[var(--border-hairline)]">
                {rootCategories.map((root) => {
                  const children = categories.filter(
                    (c) => c.parentId === root.id,
                  );
                  const isSystem = Boolean(root.systemCode);
                  return (
                    <li key={root.id} className="px-4 py-3 space-y-2">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-[13px] font-semibold ${
                              root.isActive
                                ? "text-[var(--text-primary)]"
                                : "text-[var(--text-muted)] line-through"
                            }`}
                          >
                            {root.name}
                          </span>
                          {isSystem && (
                            <span
                              title="Categoria padrão protegida pelo sistema"
                              className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]"
                            >
                              <Lock className="w-3 h-3" aria-hidden="true" />
                              Sistema
                            </span>
                          )}
                          {!root.isActive && (
                            <ToneBadge tone="neutral">Inativa</ToneBadge>
                          )}
                          {!canManageCats && root.dreClassification && (
                            <ToneBadge tone="neutral">
                              {humanizeDreClassification(root.dreClassification)}
                            </ToneBadge>
                          )}
                        </div>

                        {canManageCats && (
                          <div className="flex flex-wrap items-center gap-2">
                            <label
                              htmlFor={`cat-dre-${root.id}`}
                              className="sr-only"
                            >
                              Classificação DRE de {root.name}
                            </label>
                            <select
                              id={`cat-dre-${root.id}`}
                              aria-label={`Classificação DRE de ${root.name}`}
                              value={
                                root.dreClassification ??
                                defaultDreClassificationForNature(root.nature)
                              }
                              onChange={(e) =>
                                void handleUpdateDreClassification(
                                  root,
                                  e.target.value as DreClassification,
                                )}
                              className="ledger-input h-7 text-[11px] py-0 px-2 w-auto min-w-[175px]"
                            >
                              {DRE_CLASSIFICATION_OPTIONS.filter(
                                (opt) => opt.nature === root.nature,
                              ).map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            {root.isActive && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setCatName("");
                                  setCatParentId(root.id);
                                  setCatError(null);
                                  setCatModalOpen(true);
                                }}
                              >
                                + Subcategoria
                              </Button>
                            )}
                            {!isSystem && (
                              <Button
                                variant="subtle"
                                size="sm"
                                onClick={() =>
                                  void handleToggleCategoryActive(root)}
                              >
                                {root.isActive ? "Inativar" : "Reativar"}
                              </Button>
                            )}
                          </div>
                        )}
                      </div>

                      {children.length > 0 && (
                        <ul className="pl-5 border-l border-[var(--border-hairline)] space-y-1.5">
                          {children.map((sub) => (
                            <li
                              key={sub.id}
                              className="flex items-center justify-between gap-2 text-[12px]"
                            >
                              <span
                                className={
                                  sub.isActive
                                    ? "text-[var(--text-secondary)]"
                                    : "text-[var(--text-muted)] line-through"
                                }
                              >
                                {sub.name}
                              </span>
                              {canManageCats && !sub.systemCode && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleToggleCategoryActive(sub)}
                                  className="text-[11px] text-[var(--accent-link)] hover:underline cursor-pointer"
                                >
                                  {sub.isActive ? "Inativar" : "Reativar"}
                                </button>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Modal Contexto */}
      <Modal
        open={ctxModalOpen}
        onClose={() => setCtxModalOpen(false)}
        title={editingCtx ? "Editar contexto financeiro" : "Novo contexto financeiro"}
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
              Salvar contexto
            </Button>
          </>
        }
      >
        <form onSubmit={(e) => void handleSaveContext(e)} className="space-y-3.5">
          <div>
            <label
              htmlFor="ctx-name"
              className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
            >
              Nome do contexto <span className="text-[var(--semantic-expense)]">*</span>
            </label>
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
              <label
                htmlFor="ctx-type"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Finalidade
              </label>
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
              <label
                htmlFor="ctx-cur"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Moeda padrão
              </label>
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

      {/* Modal Categoria */}
      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title={catParentId ? "Nova subcategoria" : "Nova categoria"}
        footer={
          <>
            <Button variant="secondary" onClick={() => setCatModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={savingCat}
              onClick={(e) => void handleSaveCategory(e)}
            >
              Criar
            </Button>
          </>
        }
      >
        <form onSubmit={(e) => void handleSaveCategory(e)} className="space-y-3.5">
          <div>
            <label
              htmlFor="cat-name-input"
              className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
            >
              Nome <span className="text-[var(--semantic-expense)]">*</span>
            </label>
            <input
              id="cat-name-input"
              type="text"
              required
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder={
                catNature === "INCOME"
                  ? "Ex.: Honorários, Dividendos"
                  : "Ex.: Energia Elétrica, Assinaturas"
              }
              className="ledger-input"
            />
          </div>

          {!catParentId && (
            <div>
              <label
                htmlFor="cat-dre-class"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Classificação no DRE (opcional)
              </label>
              <select
                id="cat-dre-class"
                value={catDreClass}
                onChange={(e) =>
                  setCatDreClass(e.target.value as DreClassification)}
                className="ledger-input text-[13px]"
              >
                {DRE_CLASSIFICATION_OPTIONS.filter(
                  (opt) => opt.nature === catNature,
                ).map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                O sistema já sugere a posição ideal no DRE. Ajuste apenas se desejar separar deduções ou despesas fixas/variáveis.
              </p>
            </div>
          )}

          {catError && (
            <div
              role="alert"
              className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] text-[13px] text-[var(--semantic-expense)]"
            >
              {catError}
            </div>
          )}
        </form>
      </Modal>
    </div>
  );
}

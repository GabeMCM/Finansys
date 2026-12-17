import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  FolderTree,
  GitMerge,
  Info,
  Lock,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { CategoryNature, DreClassification } from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import {
  defaultDreClassificationForNature,
  DRE_CLASSIFICATION_OPTIONS,
  humanizeDreClassification,
} from "@/features/reporting/reportingHelpers.ts";
import {
  CategoryColorDot,
  CategoryVisualChip,
  sortCategoriesDeterministic,
  summarizeCategoryUsageRows,
} from "@/features/settings/categoryVisuals.tsx";
import {
  CategoryFormDrawer,
  type CategoryFormDrawerMode,
} from "@/features/settings/CategoryFormDrawer.tsx";
import { ArchiveCategoryModal } from "@/features/settings/ArchiveCategoryModal.tsx";
import { DeleteCategoryModal } from "@/features/settings/DeleteCategoryModal.tsx";
import { MergeCategoryModal } from "@/features/settings/MergeCategoryModal.tsx";
import { ReorganizeCategoryModal } from "@/features/settings/ReorganizeCategoryModal.tsx";
import {
  type CategoryViewDto,
  contextsApi,
  resolveCategoryUsage,
} from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { ToneBadge } from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";

type NatureFilter = "ALL" | CategoryNature;
type StatusFilter = "ACTIVE" | "ARCHIVED" | "ALL";

export function CategoriesPage() {
  const { hasPermission } = useAuth();
  const { contexts, activeContext, refreshWorkspace } = useFinanceWorkspace();
  const { pushToast } = useToast();

  const [selectedCtxId, setSelectedCtxId] = useState(activeContext?.id ?? "");
  const [categories, setCategories] = useState<CategoryViewDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [reordering, setReordering] = useState(false);

  // Busca & Filtros
  const [searchTerm, setSearchTerm] = useState("");
  const [natureFilter, setNatureFilter] = useState<NatureFilter>("ALL");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ACTIVE");
  const [dreFilter, setDreFilter] = useState<"" | DreClassification>("");

  // Expansão manual da árvore (rootId -> boolean)
  const [collapsedMap, setCollapsedMap] = useState<Record<string, boolean>>({});
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [openUsageId, setOpenUsageId] = useState<string | null>(null);
  const treeContainerRef = useRef<HTMLDivElement>(null);

  // Drawers & Modais
  const [formDrawerMode, setFormDrawerMode] =
    useState<CategoryFormDrawerMode | null>(null);
  const [reorganizeTarget, setReorganizeTarget] =
    useState<CategoryViewDto | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<CategoryViewDto | null>(
    null,
  );
  const [mergeTarget, setMergeTarget] = useState<CategoryViewDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    cat: CategoryViewDto;
    childrenCount: number;
  } | null>(null);

  useEffect(() => {
    if (activeContext?.id && !selectedCtxId) {
      setSelectedCtxId(activeContext.id);
    } else if (!selectedCtxId && contexts[0]) {
      setSelectedCtxId(contexts[0].id);
    }
  }, [activeContext, contexts, selectedCtxId]);

  const currentCtx = contexts.find((c) => c.id === selectedCtxId) ?? null;
  const canManage = selectedCtxId
    ? hasPermission(selectedCtxId, "category:manage")
    : false;

  const loadCategories = useCallback(async () => {
    if (!selectedCtxId) return;
    setLoading(true);
    try {
      const { data } = await contextsApi.listCategories(selectedCtxId, {
        includeInactive: true,
        includeUsageCounts: true,
      });
      setCategories(data);
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setLoading(false);
    }
  }, [selectedCtxId, pushToast]);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  // Fecha menus/popovers ao clicar fora ou pressionar Escape
  useEffect(() => {
    if (!openMenuId && !openUsageId) return;
    function handleOutsideClick(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-cat-popover]")) return;
      setOpenMenuId(null);
      setOpenUsageId(null);
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpenMenuId(null);
        setOpenUsageId(null);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [openMenuId, openUsageId]);

  const handleSavedAndSync = useCallback(async () => {
    await loadCategories();
    await refreshWorkspace();
  }, [loadCategories, refreshWorkspace]);

  const allSortedCategories = useMemo(
    () => sortCategoriesDeterministic(categories),
    [categories],
  );

  const allRoots = useMemo(
    () => allSortedCategories.filter((c) => !c.parentId),
    [allSortedCategories],
  );

  const childrenByParentId = useMemo(() => {
    const map = new Map<string, CategoryViewDto[]>();
    for (const item of allSortedCategories) {
      if (!item.parentId) continue;
      const list = map.get(item.parentId) ?? [];
      list.push(item);
      map.set(item.parentId, list);
    }
    return map;
  }, [allSortedCategories]);

  const normalizedSearch = searchTerm.trim().toLowerCase();

  const dreFilterOptions = useMemo(
    () =>
      natureFilter === "ALL"
        ? DRE_CLASSIFICATION_OPTIONS
        : DRE_CLASSIFICATION_OPTIONS.filter((o) => o.nature === natureFilter),
    [natureFilter],
  );

  useEffect(() => {
    if (
      dreFilter &&
      !dreFilterOptions.some((opt) => opt.value === dreFilter)
    ) {
      setDreFilter("");
    }
  }, [dreFilter, dreFilterOptions]);

  const matchesStatus = useCallback(
    (cat: CategoryViewDto) => {
      if (statusFilter === "ACTIVE") return cat.isActive;
      if (statusFilter === "ARCHIVED") return !cat.isActive;
      return true;
    },
    [statusFilter],
  );

  const matchesNature = useCallback(
    (cat: CategoryViewDto) => {
      if (natureFilter === "ALL") return true;
      return cat.nature === natureFilter;
    },
    [natureFilter],
  );

  const matchesDre = useCallback(
    (cat: CategoryViewDto, parent?: CategoryViewDto | null) => {
      if (!dreFilter) return true;
      const effectiveDre =
        cat.dreClassification ??
        parent?.dreClassification ??
        defaultDreClassificationForNature(cat.nature);
      return effectiveDre === dreFilter;
    },
    [dreFilter],
  );

  const visibleTree = useMemo(() => {
    const result: {
      root: CategoryViewDto;
      children: CategoryViewDto[];
      allChildrenCount: number;
      forceExpanded: boolean;
    }[] = [];

    for (const root of allRoots) {
      if (!matchesNature(root)) continue;

      const allChildren = childrenByParentId.get(root.id) ?? [];
      const rootMatchesSearch =
        !normalizedSearch ||
        root.name.toLowerCase().includes(normalizedSearch);

      const matchingChildren = allChildren.filter((sub) => {
        if (!matchesStatus(sub)) return false;
        if (!matchesDre(sub, root)) return false;
        if (!normalizedSearch) return true;
        return (
          rootMatchesSearch ||
          sub.name.toLowerCase().includes(normalizedSearch)
        );
      });

      const rootMatchesDirect =
        matchesStatus(root) && matchesDre(root) && rootMatchesSearch;

      if (rootMatchesDirect || matchingChildren.length > 0) {
        result.push({
          root,
          children: matchingChildren,
          allChildrenCount: allChildren.length,
          forceExpanded: Boolean(normalizedSearch) && matchingChildren.length > 0,
        });
      }
    }

    return result;
  }, [
    allRoots,
    childrenByParentId,
    matchesNature,
    matchesStatus,
    matchesDre,
    normalizedSearch,
  ]);

  const summaryCounts = useMemo(() => {
    const rootsCount = allRoots.filter((c) => c.isActive).length;
    const subsCount = allSortedCategories.filter(
      (c) => Boolean(c.parentId) && c.isActive,
    ).length;
    const archivedCount = allSortedCategories.filter((c) => !c.isActive).length;
    const totalLinks = allRoots.reduce(
      (sum, r) => sum + (resolveCategoryUsage(r)?.totalLinksCount ?? 0),
      0,
    );
    return { rootsCount, subsCount, archivedCount, totalLinks };
  }, [allRoots, allSortedCategories]);

  const hasActiveFilters =
    Boolean(normalizedSearch) ||
    natureFilter !== "ALL" ||
    statusFilter !== "ACTIVE" ||
    Boolean(dreFilter);

  async function handleReorderSiblings(
    fullSiblings: readonly CategoryViewDto[],
    targetId: string,
    neighborId: string | undefined,
  ) {
    if (!selectedCtxId || reordering || hasActiveFilters || !neighborId) return;
    const fromIdx = fullSiblings.findIndex((c) => c.id === targetId);
    const toIdx = fullSiblings.findIndex((c) => c.id === neighborId);
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return;

    const ordered = [...fullSiblings];
    const [moved] = ordered.splice(fromIdx, 1);
    ordered.splice(toIdx, 0, moved);

    const items = ordered.map((cat, idx) => ({
      categoryId: cat.id,
      sortOrder: idx + 1,
    }));

    setReordering(true);
    try {
      await contextsApi.reorderCategories(selectedCtxId, { items });
      await handleSavedAndSync();
      pushToast({
        tone: "success",
        message: "Ordem de exibição atualizada.",
      });
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setReordering(false);
    }
  }

  function toggleExpandAll(expand: boolean) {
    const next: Record<string, boolean> = {};
    if (!expand) {
      for (const root of allRoots) {
        next[root.id] = true;
      }
    }
    setCollapsedMap(next);
  }

  function renderUsageTrigger(cat: CategoryViewDto) {
    const usage = resolveCategoryUsage(cat);
    const total = usage?.totalLinksCount ?? 0;
    const isOpen = openUsageId === cat.id;
    const rows = usage ? summarizeCategoryUsageRows(usage) : [];

    if (total === 0) {
      return (
        <span className="text-[12px] tabular-nums text-[var(--text-muted)]">
          0 vínculos
        </span>
      );
    }

    return (
      <div className="relative inline-block" data-cat-popover>
        <button
          type="button"
          onClick={() => {
            setOpenMenuId(null);
            setOpenUsageId(isOpen ? null : cat.id);
          }}
          aria-expanded={isOpen}
          aria-label={`Ver detalhamento dos ${total} vínculos de ${cat.name}`}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[var(--radius-xs)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] hover:bg-[var(--bg-surface-active)] text-[12px] font-medium tabular-nums text-[var(--text-primary)] cursor-pointer"
        >
          <span>
            {total} {total === 1 ? "vínculo" : "vínculos"}
          </span>
          <Info className="w-3 h-3 text-[var(--text-muted)]" aria-hidden="true" />
        </button>

        {isOpen && usage && (
          <div
            role="dialog"
            aria-label={`Detalhamento de uso de ${cat.name}`}
            className="absolute right-0 mt-1.5 w-64 p-3 rounded-[var(--radius-md)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-[var(--shadow-popover)] z-30 text-left space-y-2"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-1.5">
              <span className="text-[12px] font-semibold text-[var(--text-primary)] truncate">
                Uso de {cat.name}
              </span>
              <span className="text-[11px] font-mono-ledger text-[var(--text-secondary)]">
                {total} total
              </span>
            </div>
            {!cat.parentId && usage.childrenCount > 0 && (
              <div className="text-[11px] text-[var(--text-secondary)] flex items-center justify-between">
                <span>Direto na categoria raiz:</span>
                <span className="tabular-nums font-medium">
                  {usage.directLinksCount}
                </span>
              </div>
            )}
            {rows.length > 0 && (
              <ul className="space-y-1 text-[11px]">
                {rows.map((r) => (
                  <li
                    key={r.label}
                    className="flex items-center justify-between text-[var(--text-secondary)]"
                  >
                    <span>{r.label}</span>
                    <span className="tabular-nums font-semibold text-[var(--text-primary)]">
                      {r.count}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {usage.closedCycleLinksCount > 0 && (
              <div className="pt-1 border-t border-[var(--border-hairline)] text-[11px] text-[var(--semantic-warning)]">
                Inclui {usage.closedCycleLinksCount} vínculo(s) em ciclo(s) fechado(s).
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  function renderActionMenu(
    cat: CategoryViewDto,
    options: {
      isRoot: boolean;
      allChildrenCount: number;
    },
  ) {
    const usageTotal = resolveCategoryUsage(cat)?.totalLinksCount ?? 0;
    const hasLinks = usageTotal > 0;
    const hasChildren = options.allChildrenCount > 0;
    const deleteBlocked = hasLinks || hasChildren;
    const isMenuOpen = openMenuId === cat.id;

    return (
      <div className="relative inline-block" data-cat-popover>
        <button
          type="button"
          aria-label={`Mais ações de ${cat.name}`}
          aria-haspopup="menu"
          aria-expanded={isMenuOpen}
          onClick={() => {
            setOpenUsageId(null);
            setOpenMenuId(isMenuOpen ? null : cat.id);
          }}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-subtle)] text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <MoreHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Mais</span>
        </button>

        {isMenuOpen && (
          <div
            role="menu"
            aria-label={`Ações para ${cat.name}`}
            className="absolute right-0 mt-1.5 w-60 rounded-[var(--radius-md)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-[var(--shadow-popover)] py-1.5 z-30 text-left"
          >
            <button
              type="button"
              role="menuitem"
              disabled={options.isRoot && hasChildren}
              onClick={() => {
                setOpenMenuId(null);
                setReorganizeTarget(cat);
              }}
              className={`w-full px-3 py-2 text-left text-[12px] flex items-start gap-2 ${
                options.isRoot && hasChildren
                  ? "text-[var(--text-muted)] cursor-not-allowed"
                  : "text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] cursor-pointer"
              }`}
            >
              <ArrowRightLeft
                className="w-3.5 h-3.5 mt-0.5 shrink-0"
                aria-hidden="true"
              />
              <div>
                <div className="font-medium">
                  {options.isRoot
                    ? "Rebaixar para subcategoria"
                    : "Mover / Promover"}
                </div>
                {options.isRoot && hasChildren && (
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Possui {options.allChildrenCount} subcategoria(s) filha(s)
                  </div>
                )}
              </div>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenuId(null);
                setMergeTarget(cat);
              }}
              className="w-full px-3 py-2 text-left text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] flex items-center gap-2 cursor-pointer"
            >
              <GitMerge className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="font-medium">Mesclar / Substituir</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenuId(null);
                setArchiveTarget(cat);
              }}
              className="w-full px-3 py-2 text-left text-[12px] text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] flex items-center gap-2 cursor-pointer"
            >
              {cat.isActive ? (
                <Archive className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="font-medium">
                {cat.isActive ? "Arquivar" : "Reativar"}
              </span>
            </button>

            <div className="my-1 border-t border-[var(--border-hairline)]" />

            <button
              type="button"
              role="menuitem"
              disabled={deleteBlocked}
              onClick={() => {
                setOpenMenuId(null);
                setDeleteTarget({
                  cat,
                  childrenCount: options.allChildrenCount,
                });
              }}
              className={`w-full px-3 py-2 text-left text-[12px] flex items-start gap-2 ${
                deleteBlocked
                  ? "text-[var(--text-muted)] cursor-not-allowed opacity-80"
                  : "text-[var(--semantic-expense)] hover:bg-[var(--semantic-expense-bg)] cursor-pointer"
              }`}
            >
              <Trash2
                className="w-3.5 h-3.5 mt-0.5 shrink-0"
                aria-hidden="true"
              />
              <div>
                <div className="font-medium">Excluir</div>
                {deleteBlocked && (
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {hasChildren
                      ? `Bloqueado: possui ${options.allChildrenCount} subcategoria(s)`
                      : `Bloqueado: possui ${usageTotal} vínculo(s) — arquive ou mescle`}
                  </div>
                )}
              </div>
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Cabeçalho da Página */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[20px] leading-7 font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Categorias &amp; Subcategorias
          </h1>
          <p className="text-[13px] text-[var(--text-secondary)]">
            Organize receitas e despesas em até 2 níveis, ajuste o DRE e acompanhe vínculos reais por perfil financeiro.
          </p>
        </div>

        {canManage && currentCtx && (
          <Button
            variant="primary"
            size="sm"
            iconLeft={<Plus className="w-4 h-4" aria-hidden="true" />}
            onClick={() =>
              setFormDrawerMode({
                kind: "CREATE_ROOT",
                defaultNature:
                  natureFilter === "INCOME" ? "INCOME" : "EXPENSE",
              })}
          >
            Nova categoria
          </Button>
        )}
      </div>

      {/* Seletor de Contexto + Resumo Discreto */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label
              htmlFor="cats-context-select"
              className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
            >
              Perfil financeiro
            </label>
            <select
              id="cats-context-select"
              value={selectedCtxId}
              onChange={(e) => {
                setSelectedCtxId(e.target.value);
                setOpenMenuId(null);
                setOpenUsageId(null);
              }}
              className="ledger-input h-8 text-[13px] min-w-[210px]"
            >
              {contexts.map((ctx) => (
                <option key={ctx.id} value={ctx.id}>
                  {ctx.name} ({ctx.defaultCurrencyCode})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--text-secondary)] tabular-nums">
          <span>
            <strong className="text-[var(--text-primary)]">
              {summaryCounts.rootsCount}
            </strong>{" "}
            {summaryCounts.rootsCount === 1 ? "categoria" : "categorias"}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="text-[var(--text-primary)]">
              {summaryCounts.subsCount}
            </strong>{" "}
            {summaryCounts.subsCount === 1 ? "subcategoria" : "subcategorias"}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="text-[var(--text-primary)]">
              {summaryCounts.totalLinks}
            </strong>{" "}
            {summaryCounts.totalLinks === 1 ? "vínculo em uso" : "vínculos em uso"}
          </span>
          {summaryCounts.archivedCount > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[var(--text-muted)]">
                {summaryCounts.archivedCount} arquivada(s)
              </span>
            </>
          )}
        </div>
      </div>

      {/* Barra de Busca e Filtros */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-3 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search
              className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Buscar categoria ou subcategoria"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar categoria ou subcategoria..."
              className="ledger-input pl-9 pr-8 h-9 text-[13px]"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm("")}
                aria-label="Limpar busca"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 text-[12px]">
            <button
              type="button"
              onClick={() => toggleExpandAll(true)}
              className="px-2 py-1 rounded-[var(--radius-xs)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] cursor-pointer"
            >
              Expandir tudo
            </button>
            <button
              type="button"
              onClick={() => toggleExpandAll(false)}
              className="px-2 py-1 rounded-[var(--radius-xs)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] cursor-pointer"
            >
              Recolher tudo
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {/* Natureza */}
            <div
              role="radiogroup"
              aria-label="Filtrar por natureza"
              className="inline-flex rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] p-0.5"
            >
              {(
                [
                  { value: "ALL", label: "Todas" },
                  { value: "INCOME", label: "Receitas" },
                  { value: "EXPENSE", label: "Despesas" },
                ] as const
              ).map((opt) => {
                const active = natureFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setNatureFilter(opt.value)}
                    className={`px-2.5 py-1 text-[12px] font-medium rounded-[4px] cursor-pointer ${
                      active
                        ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)]"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Status */}
            <div
              role="radiogroup"
              aria-label="Filtrar por situação"
              className="inline-flex rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] p-0.5"
            >
              {(
                [
                  { value: "ACTIVE", label: "Ativas" },
                  { value: "ARCHIVED", label: "Arquivadas" },
                  { value: "ALL", label: "Todas" },
                ] as const
              ).map((opt) => {
                const active = statusFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setStatusFilter(opt.value)}
                    className={`px-2.5 py-1 text-[12px] font-medium rounded-[4px] cursor-pointer ${
                      active
                        ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)]"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Classificação DRE */}
            <div>
              <label htmlFor="cats-dre-filter" className="sr-only">
                Filtrar por classificação DRE
              </label>
              <select
                id="cats-dre-filter"
                aria-label="Filtrar por classificação DRE"
                value={dreFilter}
                onChange={(e) =>
                  setDreFilter(e.target.value as "" | DreClassification)}
                className="ledger-input h-8 text-[12px] py-0 min-w-[215px]"
              >
                <option value="">Todas as classificações DRE</option>
                {dreFilterOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm("");
                setNatureFilter("ALL");
                setStatusFilter("ACTIVE");
                setDreFilter("");
              }}
              className="text-[12px] font-medium text-[var(--accent-link)] hover:underline cursor-pointer"
            >
              Limpar filtros
            </button>
          )}
        </div>
      </div>

      {/* Árvore de 2 Níveis */}
      <div
        ref={treeContainerRef}
        className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)]"
      >
        {/* Cabeçalho Desktop */}
        <div className="hidden md:grid md:grid-cols-12 gap-3 px-4 py-2.5 bg-[var(--bg-surface-subtle)] border-b border-[var(--border-hairline)] text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)] rounded-t-[var(--radius-md)]">
          <div className="col-span-4">Categoria / Hierarquia</div>
          <div className="col-span-3">Natureza &amp; DRE</div>
          <div className="col-span-2 text-right">Vínculos em uso</div>
          <div className="col-span-3 text-right">Ações</div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-[13px] text-[var(--text-muted)]">
            Carregando árvore de categorias...
          </div>
        ) : visibleTree.length === 0 ? (
          <EmptyState
            icon={<FolderTree className="w-5 h-5" aria-hidden="true" />}
            title="Nenhuma categoria encontrada para estes filtros"
            description="Ajuste a busca ou os filtros de tipo, situação e classificação DRE, ou cadastre uma nova categoria neste perfil."
            action={
              hasActiveFilters ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSearchTerm("");
                    setNatureFilter("ALL");
                    setStatusFilter("ACTIVE");
                    setDreFilter("");
                  }}
                >
                  Limpar filtros
                </Button>
              ) : canManage && currentCtx ? (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() =>
                    setFormDrawerMode({
                      kind: "CREATE_ROOT",
                      defaultNature: "EXPENSE",
                    })}
                >
                  Criar primeira categoria
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ul className="divide-y divide-[var(--border-hairline)]">
            {visibleTree.map(({ root, children, allChildrenCount, forceExpanded }, rootIdx) => {
              const isSystem = Boolean(root.systemCode);
              const isExpanded = forceExpanded || !collapsedMap[root.id];
              const rootDreEffective =
                root.dreClassification ??
                defaultDreClassificationForNature(root.nature);
              const rootSiblings = visibleTree.map((item) => item.root);

              return (
                <li key={root.id} className="px-4 py-3 space-y-2.5">
                  {/* Linha Categoria Pai */}
                  <div className="flex flex-col md:grid md:grid-cols-12 md:items-center gap-2.5 md:gap-3">
                    <div className="md:col-span-4 flex items-center gap-2 min-w-0">
                      {children.length > 0 ? (
                        <button
                          type="button"
                          aria-expanded={isExpanded}
                          aria-label={
                            isExpanded
                              ? `Recolher subcategorias de ${root.name}`
                              : `Expandir subcategorias de ${root.name}`
                          }
                          onClick={() =>
                            setCollapsedMap((prev) => ({
                              ...prev,
                              [root.id]: isExpanded,
                            }))}
                          className="p-1 rounded-[var(--radius-xs)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] cursor-pointer shrink-0"
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <ChevronRight className="w-4 h-4" aria-hidden="true" />
                          )}
                        </button>
                      ) : (
                        <span
                          className="w-6 shrink-0 inline-block"
                          aria-hidden="true"
                        />
                      )}

                      <CategoryVisualChip
                        colorToken={root.colorToken}
                        iconName={root.iconName}
                      />

                      <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                        <span
                          className={`text-[14px] font-semibold truncate ${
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
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium rounded-[var(--radius-xs)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[var(--text-muted)]"
                          >
                            <Lock className="w-3 h-3" aria-hidden="true" />
                            Sistema
                          </span>
                        )}

                        {!root.isActive && (
                          <ToneBadge tone="neutral">Arquivada</ToneBadge>
                        )}
                      </div>
                    </div>

                    {/* Natureza & DRE */}
                    <div className="md:col-span-3 pl-8 md:pl-0 flex flex-wrap items-center gap-1.5 text-[12px]">
                      <span
                        className={`px-1.5 py-0.5 text-[11px] font-medium rounded-[var(--radius-xs)] ${
                          root.nature === "INCOME"
                            ? "bg-[var(--semantic-income-bg)] text-[var(--semantic-income)]"
                            : "bg-[var(--semantic-expense-bg)] text-[var(--semantic-expense)]"
                        }`}
                      >
                        {root.nature === "INCOME" ? "Receita" : "Despesa"}
                      </span>
                      <span className="text-[var(--text-secondary)] truncate">
                        {humanizeDreClassification(rootDreEffective)}
                      </span>
                    </div>

                    {/* Vínculos */}
                    <div className="md:col-span-2 pl-8 md:pl-0 md:text-right">
                      {renderUsageTrigger(root)}
                    </div>

                    {/* Ações da Raiz */}
                    <div className="md:col-span-3 pl-8 md:pl-0 flex flex-wrap items-center md:justify-end gap-1.5">
                      {canManage ? (
                        isSystem ? (
                          <div className="inline-flex items-center gap-1.5">
                            <span className="text-[11px] text-[var(--text-muted)] inline-flex items-center gap-1">
                              <Lock className="w-3 h-3" aria-hidden="true" />
                              Protegida
                            </span>
                            <Button
                              variant="secondary"
                              size="sm"
                              aria-label={`Editar ${root.name}`}
                              iconLeft={
                                <Pencil className="w-3 h-3" aria-hidden="true" />
                              }
                              onClick={() =>
                                setFormDrawerMode({
                                  kind: "EDIT",
                                  category: root,
                                  parent: null,
                                })}
                            >
                              Editar
                            </Button>
                          </div>
                        ) : (
                          <>
                            <div className="inline-flex items-center border border-[var(--border-hairline)] rounded-[var(--radius-sm)] overflow-hidden">
                              <button
                                type="button"
                                disabled={
                                  hasActiveFilters || rootIdx === 0 || reordering
                                }
                                aria-label={`Subir ${root.name} na ordem`}
                                title={
                                  hasActiveFilters
                                    ? "Limpe os filtros para reordenar"
                                    : "Subir na ordem"
                                }
                                onClick={() =>
                                  void handleReorderSiblings(
                                    allRoots,
                                    root.id,
                                    rootSiblings[rootIdx - 1]?.id,
                                  )}
                                className="p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                              >
                                <ArrowUp className="w-3 h-3" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                disabled={
                                  hasActiveFilters ||
                                  rootIdx === rootSiblings.length - 1 ||
                                  reordering
                                }
                                aria-label={`Descer ${root.name} na ordem`}
                                title={
                                  hasActiveFilters
                                    ? "Limpe os filtros para reordenar"
                                    : "Descer na ordem"
                                }
                                onClick={() =>
                                  void handleReorderSiblings(
                                    allRoots,
                                    root.id,
                                    rootSiblings[rootIdx + 1]?.id,
                                  )}
                                className="p-1 border-l border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                              >
                                <ArrowDown
                                  className="w-3 h-3"
                                  aria-hidden="true"
                                />
                              </button>
                            </div>

                            {root.isActive && (
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label={`+ Subcategoria em ${root.name}`}
                                onClick={() =>
                                  setFormDrawerMode({
                                    kind: "CREATE_SUBCATEGORY",
                                    parent: root,
                                  })}
                              >
                                + Sub
                              </Button>
                            )}

                            <Button
                              variant="secondary"
                              size="sm"
                              aria-label={`Editar ${root.name}`}
                              iconLeft={
                                <Pencil className="w-3 h-3" aria-hidden="true" />
                              }
                              onClick={() =>
                                setFormDrawerMode({
                                  kind: "EDIT",
                                  category: root,
                                  parent: null,
                                })}
                            >
                              Editar
                            </Button>

                            {renderActionMenu(root, {
                              isRoot: true,
                              allChildrenCount,
                            })}
                          </>
                        )
                      ) : (
                        <span className="text-[11px] text-[var(--text-muted)]">
                          Somente leitura
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Subcategorias Filhas (Nível 2) */}
                  {isExpanded && children.length > 0 && (
                    <ul className="ml-5 sm:ml-8 pl-4 border-l border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)]/60">
                      {children.map((sub, subIdx) => {
                        const subIsSystem = Boolean(sub.systemCode);
                        const hasCustomDre = Boolean(
                          sub.dreClassification &&
                            sub.dreClassification !== rootDreEffective,
                        );
                        const subEffectiveDre =
                          sub.dreClassification ?? rootDreEffective;

                        return (
                          <li
                            key={sub.id}
                            className="py-2 first:pt-1 last:pb-0.5 flex flex-col md:grid md:grid-cols-12 md:items-center gap-2 md:gap-3"
                          >
                            <div className="md:col-span-4 flex items-center gap-2 min-w-0">
                              <CategoryColorDot
                                colorToken={root.colorToken}
                                size="xs"
                              />
                              <span
                                className={`text-[13px] font-medium truncate ${
                                  sub.isActive
                                    ? "text-[var(--text-primary)]"
                                    : "text-[var(--text-muted)] line-through"
                                }`}
                              >
                                {sub.name}
                              </span>
                              {subIsSystem && (
                                <span
                                  title="Subcategoria padrão protegida pelo sistema"
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] rounded-[var(--radius-xs)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[var(--text-muted)]"
                                >
                                  <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                                  Sistema
                                </span>
                              )}
                              {sub.allowMultipleMonthlyEntries && (
                                <span
                                  title="Esta subcategoria aceita vários lançamentos e recorrências no mesmo mês"
                                  className="shrink-0"
                                >
                                  <ToneBadge tone="accent">
                                    Vários no mês
                                  </ToneBadge>
                                </span>
                              )}
                              {!sub.isActive && (
                                <ToneBadge tone="neutral">Arquivada</ToneBadge>
                              )}
                            </div>

                            <div className="md:col-span-3 pl-4 md:pl-0 text-[12px] text-[var(--text-secondary)]">
                              {hasCustomDre ? (
                                <span className="inline-flex items-center gap-1 text-[var(--accent-link)] font-medium">
                                  Ajuste DRE:{" "}
                                  {humanizeDreClassification(subEffectiveDre)}
                                </span>
                              ) : (
                                <span>
                                  Herda do pai (
                                  {humanizeDreClassification(subEffectiveDre)})
                                </span>
                              )}
                            </div>

                            <div className="md:col-span-2 pl-4 md:pl-0 md:text-right">
                              {renderUsageTrigger(sub)}
                            </div>

                            <div className="md:col-span-3 pl-4 md:pl-0 flex flex-wrap items-center md:justify-end gap-1.5">
                              {canManage && !subIsSystem && (
                                <>
                                  <div className="inline-flex items-center border border-[var(--border-hairline)] rounded-[var(--radius-sm)] overflow-hidden">
                                    <button
                                      type="button"
                                      disabled={
                                        hasActiveFilters ||
                                        subIdx === 0 ||
                                        reordering
                                      }
                                      aria-label={`Subir ${sub.name} na ordem`}
                                      title={
                                        hasActiveFilters
                                          ? "Limpe os filtros para reordenar"
                                          : "Subir na ordem"
                                      }
                                      onClick={() =>
                                        void handleReorderSiblings(
                                          childrenByParentId.get(root.id) ??
                                            children,
                                          sub.id,
                                          children[subIdx - 1]?.id,
                                        )}
                                      className="p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                                    >
                                      <ArrowUp
                                        className="w-3 h-3"
                                        aria-hidden="true"
                                      />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={
                                        hasActiveFilters ||
                                        subIdx === children.length - 1 ||
                                        reordering
                                      }
                                      aria-label={`Descer ${sub.name} na ordem`}
                                      title={
                                        hasActiveFilters
                                          ? "Limpe os filtros para reordenar"
                                          : "Descer na ordem"
                                      }
                                      onClick={() =>
                                        void handleReorderSiblings(
                                          childrenByParentId.get(root.id) ??
                                            children,
                                          sub.id,
                                          children[subIdx + 1]?.id,
                                        )}
                                      className="p-1 border-l border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                                    >
                                      <ArrowDown
                                        className="w-3 h-3"
                                        aria-hidden="true"
                                      />
                                    </button>
                                  </div>

                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    aria-label={`Editar ${sub.name}`}
                                    iconLeft={
                                      <Pencil
                                        className="w-3 h-3"
                                        aria-hidden="true"
                                      />
                                    }
                                    onClick={() =>
                                      setFormDrawerMode({
                                        kind: "EDIT",
                                        category: sub,
                                        parent: root,
                                      })}
                                  >
                                    Editar
                                  </Button>

                                  {renderActionMenu(sub, {
                                    isRoot: false,
                                    allChildrenCount: 0,
                                  })}
                                </>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Drawers e Modais de Gestão */}
      {currentCtx && (
        <>
          <CategoryFormDrawer
            open={Boolean(formDrawerMode)}
            contextId={currentCtx.id}
            contextName={currentCtx.name}
            mode={formDrawerMode}
            allCategories={allSortedCategories}
            onClose={() => setFormDrawerMode(null)}
            onSaved={handleSavedAndSync}
          />

          <ReorganizeCategoryModal
            open={Boolean(reorganizeTarget)}
            contextId={currentCtx.id}
            category={reorganizeTarget}
            allCategories={allSortedCategories}
            onClose={() => setReorganizeTarget(null)}
            onSaved={handleSavedAndSync}
          />

          <ArchiveCategoryModal
            open={Boolean(archiveTarget)}
            contextId={currentCtx.id}
            category={archiveTarget}
            allCategories={allSortedCategories}
            onClose={() => setArchiveTarget(null)}
            onSaved={handleSavedAndSync}
          />

          <MergeCategoryModal
            open={Boolean(mergeTarget)}
            contextId={currentCtx.id}
            source={mergeTarget}
            allCategories={allSortedCategories}
            onClose={() => setMergeTarget(null)}
            onMerged={handleSavedAndSync}
          />

          <DeleteCategoryModal
            open={Boolean(deleteTarget)}
            contextId={currentCtx.id}
            category={deleteTarget?.cat ?? null}
            childrenCount={deleteTarget?.childrenCount ?? 0}
            onClose={() => setDeleteTarget(null)}
            onDeleted={handleSavedAndSync}
            onSwitchToArchive={(cat) => setArchiveTarget(cat)}
            onSwitchToMerge={(cat) => setMergeTarget(cat)}
          />
        </>
      )}
    </div>
  );
}

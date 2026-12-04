import { useEffect, useId, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import type { CategoryDto, CategoryNature } from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import {
  CategoryColorDot,
  sortCategoriesDeterministic,
} from "@/features/settings/categoryVisuals.tsx";
import type { CategoryViewDto } from "@/shared/api/services.ts";
import type { HelpTopicId } from "@/shared/help/helpCatalog.ts";
import { HelpTip } from "@/shared/ui/HelpTip.tsx";
import { InlineCategoryCreatePopover } from "./InlineCategoryCreatePopover.tsx";

export function useMergedInlineCategories(
  baseCategories: readonly CategoryDto[],
): {
  categories: CategoryViewDto[];
  registerCreatedCategory: (created: CategoryViewDto) => void;
} {
  const [inlineCreated, setInlineCreated] = useState<CategoryViewDto[]>([]);

  const categories = useMemo(() => {
    const baseIds = new Set(baseCategories.map((c) => c.id));
    return [
      ...(baseCategories as CategoryViewDto[]),
      ...inlineCreated.filter((c) => !baseIds.has(c.id)),
    ];
  }, [baseCategories, inlineCreated]);

  function registerCreatedCategory(created: CategoryViewDto) {
    setInlineCreated((prev) => {
      const idx = prev.findIndex((c) => c.id === created.id);
      if (idx >= 0) {
        return prev.map((c, i) => (i === idx ? created : c));
      }
      return [...prev, created];
    });
  }

  return { categories, registerCreatedCategory };
}

export interface CategorySubcategorySelectorProps {
  contextId: string;
  contextName?: string;
  nature: CategoryNature;
  categories: readonly CategoryDto[];
  categoryId: string;
  subcategoryId: string;
  onChangeCategoryId: (nextCategoryId: string) => void;
  onChangeSubcategoryId: (nextSubcategoryId: string) => void;
  onCategoryCreated?: (created: CategoryViewDto) => void;
  canManageCategories?: boolean;
  categoryLabel?: string;
  subcategoryLabel?: string;
  emptyCategoryOptionLabel?: string;
  emptySubcategoryOptionLabel?: string;
  required?: boolean;
  categoryError?: string;
  categorySelectId?: string;
  subcategorySelectId?: string;
  disabled?: boolean;
  hideCreateButtons?: boolean;
  categoryHelpId?: HelpTopicId | null;
  subcategoryHelpId?: HelpTopicId | null;
}

export function CategorySubcategorySelector({
  contextId,
  contextName,
  nature,
  categories,
  categoryId,
  subcategoryId,
  onChangeCategoryId,
  onChangeSubcategoryId,
  onCategoryCreated,
  canManageCategories,
  categoryLabel = "Categoria",
  subcategoryLabel = "Subcategoria (opcional)",
  emptyCategoryOptionLabel,
  emptySubcategoryOptionLabel = "Nenhuma",
  required = true,
  categoryError,
  categorySelectId: propCatId,
  subcategorySelectId: propSubId,
  disabled = false,
  hideCreateButtons = false,
  categoryHelpId = "entry.categorySubcategory",
  subcategoryHelpId = null,
}: CategorySubcategorySelectorProps) {
  const { hasPermission } = useAuth();
  const { contexts, upsertCategoryInContext, refreshWorkspace } =
    useFinanceWorkspace();

  const generatedCatId = useId();
  const generatedSubId = useId();
  const categorySelectId = propCatId ?? generatedCatId;
  const subcategorySelectId = propSubId ?? generatedSubId;

  const [inlineCategories, setInlineCategories] = useState<CategoryViewDto[]>([]);
  const [popoverState, setPopoverState] = useState<
    | { mode: "ROOT" }
    | { mode: "SUBCATEGORY"; parent: CategoryViewDto }
    | null
  >(null);

  useEffect(() => {
    setPopoverState(null);
  }, [contextId, nature]);

  const resolvedContextName = useMemo(() => {
    if (contextName) return contextName;
    return contexts.find((c) => c.id === contextId)?.name;
  }, [contextName, contexts, contextId]);

  const canManage = useMemo(() => {
    if (hideCreateButtons || disabled || !contextId) return false;
    if (canManageCategories !== undefined) return canManageCategories;
    return hasPermission(contextId, "category:manage");
  }, [
    hideCreateButtons,
    disabled,
    contextId,
    canManageCategories,
    hasPermission,
  ]);

  const mergedCategories = useMemo(() => {
    const ids = new Set(categories.map((c) => c.id));
    return [
      ...(categories as CategoryViewDto[]),
      ...inlineCategories.filter((c) => !ids.has(c.id)),
    ];
  }, [categories, inlineCategories]);

  const activeNatureCategories = useMemo(
    () =>
      sortCategoriesDeterministic(
        mergedCategories.filter((c) => c.isActive && c.nature === nature),
      ),
    [mergedCategories, nature],
  );

  const rootCategories = useMemo(
    () => activeNatureCategories.filter((c) => !c.parentId),
    [activeNatureCategories],
  );

  const selectedRoot = useMemo(
    () => rootCategories.find((c) => c.id === categoryId) ?? null,
    [rootCategories, categoryId],
  );

  const subcategories = useMemo(
    () =>
      categoryId
        ? activeNatureCategories.filter((c) => c.parentId === categoryId)
        : [],
    [activeNatureCategories, categoryId],
  );

  function handleCreated(created: CategoryViewDto) {
    setInlineCategories((prev) => [...prev, created]);
    upsertCategoryInContext(contextId, created);
    onCategoryCreated?.(created);

    if (!created.parentId) {
      onChangeCategoryId(created.id);
      onChangeSubcategoryId("");
    } else {
      if (categoryId !== created.parentId) {
        onChangeCategoryId(created.parentId);
      }
      onChangeSubcategoryId(created.id);
    }

    void refreshWorkspace().catch(() => {
      // Catálogo já atualizado otimisticamente no estado local e contexto
    });
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>
        <div className="flex items-center justify-between gap-2 mb-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <label
              htmlFor={categorySelectId}
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-primary)] min-w-0"
            >
              {selectedRoot?.colorToken && (
                <CategoryColorDot colorToken={selectedRoot.colorToken} size="xs" />
              )}
              <span className="truncate">
                {categoryLabel}{" "}
                {required && (
                  <span className="text-[var(--semantic-expense)]">*</span>
                )}
              </span>
            </label>
            {categoryHelpId && <HelpTip topicId={categoryHelpId} />}
          </div>

          {canManage && (
            <button
              type="button"
              onClick={() => setPopoverState({ mode: "ROOT" })}
              aria-label={`+ Nova ${categoryLabel.toLowerCase()}`}
              className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[var(--accent-link)] hover:underline cursor-pointer shrink-0"
            >
              <Plus className="w-3 h-3" aria-hidden="true" />
              <span>Nova</span>
            </button>
          )}
        </div>

        <select
          id={categorySelectId}
          disabled={disabled}
          value={categoryId}
          onChange={(e) => {
            onChangeCategoryId(e.target.value);
            onChangeSubcategoryId("");
          }}
          className="ledger-input text-[13px]"
        >
          {emptyCategoryOptionLabel !== undefined ? (
            <option value="">{emptyCategoryOptionLabel}</option>
          ) : (
            rootCategories.length === 0 && (
              <option value="">
                {nature === "EXPENSE"
                  ? "Nenhuma categoria de despesa"
                  : "Nenhuma categoria de receita"}
              </option>
            )
          )}
          {rootCategories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name}
            </option>
          ))}
        </select>

        {categoryError && (
          <p className="mt-1 text-[12px] text-[var(--semantic-expense)]">
            {categoryError}
          </p>
        )}
      </div>

      {/* Campo Subcategoria sempre visível quando uma categoria estiver selecionada (PD-04 / RF-100.1) */}
      {selectedRoot && (
        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <label
                htmlFor={subcategorySelectId}
                className="block text-[13px] font-medium text-[var(--text-primary)] truncate"
              >
                {subcategoryLabel}
              </label>
              {subcategoryHelpId && <HelpTip topicId={subcategoryHelpId} />}
            </div>

            {canManage && (
              <button
                type="button"
                onClick={() =>
                  setPopoverState({
                    mode: "SUBCATEGORY",
                    parent: selectedRoot,
                  })}
                aria-label={`+ Nova subcategoria em ${selectedRoot.name}`}
                className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[var(--accent-link)] hover:underline cursor-pointer shrink-0"
              >
                <Plus className="w-3 h-3" aria-hidden="true" />
                <span>Nova</span>
              </button>
            )}
          </div>

          <select
            id={subcategorySelectId}
            disabled={disabled}
            value={subcategoryId}
            onChange={(e) => onChangeSubcategoryId(e.target.value)}
            className="ledger-input text-[13px]"
          >
            <option value="">{emptySubcategoryOptionLabel}</option>
            {subcategories.map((sub) => (
              <option key={sub.id} value={sub.id}>
                {sub.name}
              </option>
            ))}
          </select>

          {subcategories.length === 0 && canManage && (
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              Nenhuma subcategoria em "{selectedRoot.name}" ainda. Use{" "}
              <span className="font-medium text-[var(--text-secondary)]">
                + Nova
              </span>{" "}
              para adicionar.
            </p>
          )}
        </div>
      )}

      <InlineCategoryCreatePopover
        open={Boolean(popoverState)}
        contextId={contextId}
        contextName={resolvedContextName}
        nature={nature}
        parentCategory={
          popoverState?.mode === "SUBCATEGORY" ? popoverState.parent : null
        }
        onClose={() => setPopoverState(null)}
        onCreated={handleCreated}
      />
    </div>
  );
}

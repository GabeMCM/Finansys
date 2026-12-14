import type { CategoryDto, FinancialEntryDto } from "@finance/contracts";
import type { FinancialEntryViewDto } from "@/shared/api/services.ts";

export interface EntryDisplayHeader {
  title: string;
  secondaryCategoryLabel: string | null;
  categoryLabel: string;
  isAutoDerived: boolean;
}

export function resolveEntryCategoryLabel(
  entry: Pick<FinancialEntryViewDto, "categoryId" | "subcategoryId" | "categoryName" | "subcategoryName">,
  categories: readonly Pick<CategoryDto, "id" | "name">[],
): { categoryName: string; subcategoryName: string | null; fullLabel: string } {
  const catName =
    categories.find((c) => c.id === entry.categoryId)?.name ??
    entry.categoryName ??
    "Categoria";
  const subName = entry.subcategoryId
    ? categories.find((c) => c.id === entry.subcategoryId)?.name ??
      entry.subcategoryName ??
      null
    : null;
  const fullLabel = subName ? `${catName} · ${subName}` : catName;
  return { categoryName: catName, subcategoryName: subName, fullLabel };
}

/**
 * Formata o título de exibição de lançamentos garantindo:
 * - Zero repetição visual quando o título coincide com Categoria / Subcategoria (RF-125.3)
 * - Preservação fiel de descrições históricas manuais anteriores à TASK-011 (RF-126.1)
 */
export function formatEntryDisplayHeader(
  entry: FinancialEntryDto | FinancialEntryViewDto,
  categories: readonly Pick<CategoryDto, "id" | "name">[],
): EntryDisplayHeader {
  const ext = entry as FinancialEntryViewDto;
  const { categoryName, fullLabel } = resolveEntryCategoryLabel(ext, categories);
  const rawDesc = (ext.description ?? "").trim();
  const normalizedDesc = rawDesc.toLowerCase();
  const matchesDerived =
    !rawDesc ||
    normalizedDesc === fullLabel.toLowerCase() ||
    normalizedDesc === categoryName.toLowerCase();
  const isAutoDerived = Boolean(ext.isDescriptionAutoDerived) || matchesDerived;

  if (isAutoDerived) {
    return {
      title: fullLabel,
      secondaryCategoryLabel: null,
      categoryLabel: fullLabel,
      isAutoDerived: true,
    };
  }

  return {
    title: rawDesc,
    secondaryCategoryLabel: fullLabel,
    categoryLabel: fullLabel,
    isAutoDerived: false,
  };
}

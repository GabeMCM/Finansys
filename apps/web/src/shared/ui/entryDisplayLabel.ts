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

export function formatRecurrenceDisplayHeader(
  rule: {
    description?: string | null;
    categoryId?: string | null;
    subcategoryId?: string | null;
    entryKind?: string;
    isDescriptionAutoDerived?: boolean;
  },
  categories: readonly Pick<CategoryDto, "id" | "name">[],
): EntryDisplayHeader {
  const catName = rule.categoryId
    ? categories.find((c) => c.id === rule.categoryId)?.name ?? null
    : null;
  const subName = rule.subcategoryId
    ? categories.find((c) => c.id === rule.subcategoryId)?.name ?? null
    : null;
  const fullLabel = catName
    ? subName
      ? `${catName} · ${subName}`
      : catName
    : rule.entryKind === "PLANNED_RESERVE"
    ? "Reserva planejada"
    : null;

  const rawDesc = (rule.description ?? "").trim();
  const normalizedDesc = rawDesc.toLowerCase();
  const matchesDerived =
    !rawDesc ||
    Boolean(fullLabel && normalizedDesc === fullLabel.toLowerCase()) ||
    Boolean(catName && normalizedDesc === catName.toLowerCase()) ||
    (rule.entryKind === "PLANNED_RESERVE" &&
      normalizedDesc === "reserva planejada");
  const isAutoDerived = Boolean(rule.isDescriptionAutoDerived) || matchesDerived;

  if (isAutoDerived) {
    const resolvedTitle = fullLabel ?? (rawDesc || "Recorrência");
    return {
      title: resolvedTitle,
      secondaryCategoryLabel: null,
      categoryLabel: resolvedTitle,
      isAutoDerived: true,
    };
  }

  return {
    title: rawDesc,
    secondaryCategoryLabel: fullLabel,
    categoryLabel: fullLabel ?? rawDesc,
    isAutoDerived: false,
  };
}

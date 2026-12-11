import type { ComponentType } from "react";
import {
  Briefcase,
  Car,
  Gamepad2,
  GraduationCap,
  HeartPulse,
  Home,
  Landmark,
  PawPrint,
  Percent,
  PiggyBank,
  Plane,
  Receipt,
  Repeat,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Utensils,
  Wallet,
  Wrench,
  Zap,
} from "lucide-react";
import type {
  CategoryColorToken,
  CategoryIconName,
  CategoryUsageBreakdownDto,
  CategoryViewDto,
} from "@/shared/api/services.ts";

export interface CategoryColorOption {
  value: CategoryColorToken;
  label: string;
  cssVar: string;
  bgVar: string;
}

export const CATEGORY_COLOR_OPTIONS: readonly CategoryColorOption[] = [
  { value: "teal", label: "Azul Petróleo", cssVar: "var(--cat-teal)", bgVar: "var(--cat-teal-bg)" },
  { value: "cobalt", label: "Azul Cobalto", cssVar: "var(--cat-cobalt)", bgVar: "var(--cat-cobalt-bg)" },
  { value: "emerald", label: "Verde Sálvia", cssVar: "var(--cat-emerald)", bgVar: "var(--cat-emerald-bg)" },
  { value: "olive", label: "Verde Oliva", cssVar: "var(--cat-olive)", bgVar: "var(--cat-olive-bg)" },
  { value: "amber", label: "Ocre Âmbar", cssVar: "var(--cat-amber)", bgVar: "var(--cat-amber-bg)" },
  { value: "terracotta", label: "Terracota", cssVar: "var(--cat-terracotta)", bgVar: "var(--cat-terracotta-bg)" },
  { value: "rose", label: "Vinho Rosé", cssVar: "var(--cat-rose)", bgVar: "var(--cat-rose-bg)" },
  { value: "plum", label: "Ameixa", cssVar: "var(--cat-plum)", bgVar: "var(--cat-plum-bg)" },
  { value: "slate", label: "Ardósia", cssVar: "var(--cat-slate)", bgVar: "var(--cat-slate-bg)" },
  { value: "graphite", label: "Grafite", cssVar: "var(--cat-graphite)", bgVar: "var(--cat-graphite-bg)" },
] as const;

export interface CategoryIconOption {
  value: CategoryIconName;
  label: string;
  Icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}

export const CATEGORY_ICON_OPTIONS: readonly CategoryIconOption[] = [
  { value: "home", label: "Moradia", Icon: Home },
  { value: "utensils", label: "Alimentação", Icon: Utensils },
  { value: "car", label: "Transporte", Icon: Car },
  { value: "heart-pulse", label: "Saúde", Icon: HeartPulse },
  { value: "graduation-cap", label: "Educação", Icon: GraduationCap },
  { value: "zap", label: "Energia e utilidades", Icon: Zap },
  { value: "gamepad-2", label: "Lazer", Icon: Gamepad2 },
  { value: "briefcase", label: "Trabalho e negócio", Icon: Briefcase },
  { value: "shopping-bag", label: "Compras", Icon: ShoppingBag },
  { value: "wallet", label: "Carteira e renda", Icon: Wallet },
  { value: "landmark", label: "Institucional e tributos", Icon: Landmark },
  { value: "piggy-bank", label: "Reservas e metas", Icon: PiggyBank },
  { value: "plane", label: "Viagens", Icon: Plane },
  { value: "paw-print", label: "Pets", Icon: PawPrint },
  { value: "wrench", label: "Manutenção", Icon: Wrench },
  { value: "repeat", label: "Assinaturas e recorrências", Icon: Repeat },
  { value: "receipt", label: "Faturas e recibos", Icon: Receipt },
  { value: "tag", label: "Geral e etiqueta", Icon: Tag },
  { value: "percent", label: "Juros e percentuais", Icon: Percent },
  { value: "shield-check", label: "Seguros e proteção", Icon: ShieldCheck },
] as const;

export function getCategoryColorOption(
  token: CategoryColorToken | string | null | undefined,
): CategoryColorOption | null {
  if (!token) return null;
  return CATEGORY_COLOR_OPTIONS.find((opt) => opt.value === token) ?? null;
}

export function getCategoryIconOption(
  iconName: CategoryIconName | string | null | undefined,
): CategoryIconOption | null {
  if (!iconName) return null;
  return CATEGORY_ICON_OPTIONS.find((opt) => opt.value === iconName) ?? null;
}

export function humanizeCategoryColor(
  token: CategoryColorToken | string | null | undefined,
): string {
  return getCategoryColorOption(token)?.label ?? "Neutra (automática)";
}

export function humanizeCategoryIcon(
  iconName: CategoryIconName | string | null | undefined,
): string {
  return getCategoryIconOption(iconName)?.label ?? "Sem ícone";
}

export function CategoryColorDot({
  colorToken,
  size = "sm",
}: {
  colorToken?: CategoryColorToken | string | null;
  size?: "xs" | "sm";
}) {
  const colorOpt = getCategoryColorOption(colorToken);
  const dimClass = size === "xs" ? "w-2 h-2" : "w-2.5 h-2.5";
  return (
    <span
      className={`inline-block ${dimClass} rounded-[2px] shrink-0 border border-[var(--border-hairline)]`}
      style={{
        backgroundColor: colorOpt ? colorOpt.cssVar : "var(--border-strong)",
      }}
      aria-hidden="true"
    />
  );
}

export function CategoryVisualChip({
  colorToken,
  iconName,
  size = "md",
}: {
  colorToken?: CategoryColorToken | string | null;
  iconName?: CategoryIconName | string | null;
  size?: "sm" | "md";
}) {
  const colorOpt = getCategoryColorOption(colorToken);
  const iconOpt = getCategoryIconOption(iconName);
  const IconComp = iconOpt?.Icon;

  const boxClass = size === "sm"
    ? "w-6 h-6 rounded-[var(--radius-xs)]"
    : "w-7 h-7 rounded-[var(--radius-xs)]";
  const iconClass = size === "sm" ? "w-3.5 h-3.5" : "w-4 h-4";

  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 border ${boxClass}`}
      style={{
        backgroundColor: colorOpt ? colorOpt.bgVar : "var(--bg-surface-subtle)",
        color: colorOpt ? colorOpt.cssVar : "var(--text-secondary)",
        borderColor: colorOpt ? colorOpt.bgVar : "var(--border-hairline)",
      }}
      aria-hidden="true"
    >
      {IconComp ? (
        <IconComp className={iconClass} aria-hidden />
      ) : (
        <span
          className="w-2.5 h-2.5 rounded-[2px]"
          style={{
            backgroundColor: colorOpt ? colorOpt.cssVar : "var(--border-strong)",
          }}
        />
      )}
    </span>
  );
}

export function sortCategoriesDeterministic<T extends CategoryViewDto>(
  items: readonly T[],
): T[] {
  return [...items].sort((a, b) => {
    const orderA = a.sortOrder ?? 0;
    const orderB = b.sortOrder ?? 0;
    if (orderA !== orderB) return orderA - orderB;
    return a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" });
  });
}

export function summarizeCategoryUsageRows(
  usage: CategoryUsageBreakdownDto,
): { label: string; count: number }[] {
  const rows: { label: string; count: number }[] = [
    { label: "Lançamentos no extrato", count: usage.entriesCount },
    { label: "Regras recorrentes", count: usage.recurrencesCount },
    { label: "Financiamentos e parcelamentos", count: usage.commitmentsCount },
    { label: "Compras no cartão", count: usage.cardPurchasesCount },
    { label: "Itens de fatura", count: usage.cardInvoiceItemsCount },
    { label: "Planejamentos anuais", count: usage.budgetsCount },
    { label: "Simulações (E se...?)", count: usage.simulationsCount },
    { label: "Despesas indexadas (%)", count: usage.indexedReferencesCount },
  ];
  return rows.filter((r) => r.count > 0);
}

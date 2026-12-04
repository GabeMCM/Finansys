import type {
  CategoryColorToken,
  CategoryIconName,
  DreClassification,
} from "@finance/contracts";
import type { TenantTransaction } from "../../../shared/application/unit-of-work.ts";
import { generateUuidV7 } from "../../../shared/domain/entity-id.ts";
import { categories } from "../infrastructure/schema.ts";

interface SeedCategorySpec {
  name: string;
  nature: "INCOME" | "EXPENSE";
  dreClassification: DreClassification;
  colorToken: CategoryColorToken;
  iconName: CategoryIconName;
  systemCode?: string;
}

export function resolveSmartDreClassification(params: {
  nature: "INCOME" | "EXPENSE";
  name: string;
  systemCode?: string | null;
  explicit?: DreClassification | null;
}): DreClassification {
  if (params.explicit) return params.explicit;
  if (params.nature === "INCOME") {
    return params.name.toLowerCase().includes("rendimento")
      ? "FINANCIAL_INCOME"
      : "GROSS_REVENUE";
  }
  if (params.systemCode === "CREDIT_CARD_CHARGES") {
    return "FINANCIAL_EXPENSE";
  }
  if (params.name.toLowerCase() === "moradia") {
    return "OPERATIONAL_FIXED";
  }
  return "OPERATIONAL_VARIABLE";
}

const DEFAULT_CATEGORIES: readonly SeedCategorySpec[] = [
  {
    name: "Salário e Pró-Labore",
    nature: "INCOME",
    dreClassification: "GROSS_REVENUE",
    colorToken: "emerald",
    iconName: "wallet",
  },
  {
    name: "Honorários e Serviços",
    nature: "INCOME",
    dreClassification: "GROSS_REVENUE",
    colorToken: "teal",
    iconName: "briefcase",
  },
  {
    name: "Rendimentos Financeiros",
    nature: "INCOME",
    dreClassification: "FINANCIAL_INCOME",
    colorToken: "cobalt",
    iconName: "landmark",
  },
  {
    name: "Outras Receitas",
    nature: "INCOME",
    dreClassification: "GROSS_REVENUE",
    colorToken: "slate",
    iconName: "tag",
  },
  {
    name: "Moradia",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_FIXED",
    colorToken: "teal",
    iconName: "home",
  },
  {
    name: "Alimentação",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_VARIABLE",
    colorToken: "olive",
    iconName: "utensils",
  },
  {
    name: "Transporte",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_VARIABLE",
    colorToken: "cobalt",
    iconName: "car",
  },
  {
    name: "Saúde",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_VARIABLE",
    colorToken: "emerald",
    iconName: "heart-pulse",
  },
  {
    name: "Educação",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_VARIABLE",
    colorToken: "plum",
    iconName: "graduation-cap",
  },
  {
    name: "Energia, Água e Internet",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_VARIABLE",
    colorToken: "amber",
    iconName: "zap",
  },
  {
    name: "Lazer",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_VARIABLE",
    colorToken: "terracotta",
    iconName: "gamepad-2",
  },
  {
    name: "Outras Despesas",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_VARIABLE",
    colorToken: "graphite",
    iconName: "tag",
  },
  {
    name: "Ajuste de Conciliação (Receita)",
    nature: "INCOME",
    dreClassification: "GROSS_REVENUE",
    colorToken: "slate",
    iconName: "shield-check",
    systemCode: "RECONCILIATION_ADJUSTMENT_INCOME",
  },
  {
    name: "Ajuste de Conciliação (Despesa)",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_VARIABLE",
    colorToken: "slate",
    iconName: "shield-check",
    systemCode: "RECONCILIATION_ADJUSTMENT_EXPENSE",
  },
  {
    name: "Encargos e Juros de Cartão",
    nature: "EXPENSE",
    dreClassification: "FINANCIAL_EXPENSE",
    colorToken: "rose",
    iconName: "percent",
    systemCode: "CREDIT_CARD_CHARGES",
  },
];

export async function seedDefaultCategoriesInTx(
  tx: TenantTransaction,
  contextId: string,
): Promise<void> {
  await tx.db.insert(categories).values(
    DEFAULT_CATEGORIES.map((cat) => ({
      id: generateUuidV7(),
      organizationId: tx.organizationId,
      contextId,
      parentId: null,
      name: cat.name,
      nature: cat.nature,
      dreClassification: cat.dreClassification,
      colorToken: cat.colorToken,
      iconName: cat.iconName,
      sortOrder: 0,
      systemCode: cat.systemCode ?? null,
      isActive: true,
    })),
  );
}

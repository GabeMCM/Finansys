import type { DreClassification } from "@finance/contracts";
import type { TenantTransaction } from "../../../shared/application/unit-of-work.ts";
import { generateUuidV7 } from "../../../shared/domain/entity-id.ts";
import { categories } from "../infrastructure/schema.ts";

interface SeedCategorySpec {
  name: string;
  nature: "INCOME" | "EXPENSE";
  dreClassification: DreClassification;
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
  },
  {
    name: "Honorários e Serviços",
    nature: "INCOME",
    dreClassification: "GROSS_REVENUE",
  },
  {
    name: "Rendimentos Financeiros",
    nature: "INCOME",
    dreClassification: "FINANCIAL_INCOME",
  },
  {
    name: "Outras Receitas",
    nature: "INCOME",
    dreClassification: "GROSS_REVENUE",
  },
  {
    name: "Moradia",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_FIXED",
  },
  {
    name: "Alimentação",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_VARIABLE",
  },
  {
    name: "Transporte",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_VARIABLE",
  },
  {
    name: "Saúde",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_VARIABLE",
  },
  {
    name: "Educação",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_VARIABLE",
  },
  {
    name: "Energia, Água e Internet",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_VARIABLE",
  },
  {
    name: "Lazer",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_VARIABLE",
  },
  {
    name: "Outras Despesas",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_VARIABLE",
  },
  {
    name: "Ajuste de Conciliação (Receita)",
    nature: "INCOME",
    dreClassification: "GROSS_REVENUE",
    systemCode: "RECONCILIATION_ADJUSTMENT_INCOME",
  },
  {
    name: "Ajuste de Conciliação (Despesa)",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_VARIABLE",
    systemCode: "RECONCILIATION_ADJUSTMENT_EXPENSE",
  },
  {
    name: "Encargos e Juros de Cartão",
    nature: "EXPENSE",
    dreClassification: "FINANCIAL_EXPENSE",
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
      systemCode: cat.systemCode ?? null,
      isActive: true,
    })),
  );
}

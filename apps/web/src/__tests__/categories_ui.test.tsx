import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type {
  CreditCardDto,
  FinancialAccountDto,
  FinancialContextDto,
} from "@finance/contracts";
import { AuthProvider } from "@/app/providers/AuthProvider.tsx";
import {
  FinanceWorkspaceProvider,
  useFinanceWorkspace,
} from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { ThemeProvider } from "@/app/providers/ThemeProvider.tsx";
import { ToastProvider } from "@/app/providers/ToastProvider.tsx";
import { RouterProvider } from "@/app/router.tsx";
import { AuditLogPage } from "@/features/audit/AuditLogPage.tsx";
import { CardPurchaseDrawer } from "@/features/cards/CardPurchaseDrawer.tsx";
import { QuickEntryDrawer } from "@/features/ledger/QuickEntryDrawer.tsx";
import { CommitmentDrawer } from "@/features/planning/CommitmentDrawer.tsx";
import { RecurrenceRuleDrawer } from "@/features/planning/RecurrenceRuleDrawer.tsx";
import { CategoriesPage } from "@/features/settings/CategoriesPage.tsx";
import type { CategoryViewDto } from "@/shared/api/services.ts";
import {
  humanizeApiError,
  humanizeAuditAction,
} from "@/shared/errors/humanizeError.ts";
import { AppShell } from "@/shared/layout/AppShell.tsx";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const ORG_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CTX_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ACC_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const CARD_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const USER_ID = "99999999-9999-4999-8999-999999999999";

const CAT_MORADIA_ID = "11111111-1111-4111-8111-111111111111";
const SUB_LUZ_ID = "11111111-1111-4111-8111-111111111112";
const CAT_OUTRAS_ID = "22222222-2222-4222-8222-222222222221";
const SUB_PEDAGIO_ID = "22222222-2222-4222-8222-222222222222";
const CAT_TRANS_ID = "33333333-3333-4333-8333-333333333331";
const CAT_LAZER_ID = "44444444-4444-4444-8444-444444444441";
const SUB_CINEMA_ID = "44444444-4444-4444-8444-444444444442";
const SUB_VIAGENS_ID = "44444444-4444-4444-8444-444444444443";
const CAT_TESTE_ID = "55555555-5555-4555-8555-555555555551";
const CAT_MERCADO_ID = "66666666-6666-4666-8666-666666666661";
const CAT_ALIM_ID = "77777777-7777-4777-8777-777777777771";
const SUB_SUPER_ID = "77777777-7777-4777-8777-777777777772";
const CAT_SYS_ID = "88888888-8888-4888-8888-888888888881";
const CAT_SALARIO_ID = "99999999-1111-4111-8111-999999999991";

const TECHNICAL_LEAK_REGEX =
  /(\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b|\b(?:400|401|403|404|409|422|429|500|502|503)(?!,\d{2})\b|CATEGORY_HAS_LINKS|CATEGORY_MAX_DEPTH_EXCEEDED|CATEGORY_NATURE_MISMATCH|CATEGORY_INACTIVE_PARENT|CATEGORY_REPARENTED|CATEGORY_MERGED|CATEGORY_DELETED|CATEGORIES_REORDERED|PRESERVE_CLOSED_AND_ARCHIVE_SOURCE|MIGRATE_ALL_WITH_OVERRIDE|MOVE_TO_TARGET_PARENT|ERR_|SQLSTATE|TypeError|ZodError)/i;

function ok(data: unknown, status = 200) {
  return new Response(
    JSON.stringify({
      data,
      pagination: {
        page: 1,
        pageSize: 50,
        totalItems: Array.isArray(data) ? data.length : 1,
        totalPages: 1,
      },
      meta: { requestId: "req_cat_ui", warnings: [] },
    }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

const CONTEXT_FIXTURE: FinancialContextDto = {
  id: CTX_ID,
  organizationId: ORG_ID,
  name: "Empresa Alpha",
  contextType: "BUSINESS",
  description: null,
  defaultCurrencyCode: "BRL",
  timezone: "America/Sao_Paulo",
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const ACCOUNT_FIXTURE: FinancialAccountDto = {
  id: ACC_ID,
  organizationId: ORG_ID,
  contextId: CTX_ID,
  name: "Conta Corrente",
  institution: "Banco Central",
  accountType: "CHECKING",
  currencyCode: "BRL",
  initialBalanceMinor: 500_000,
  initialBalanceDate: "2026-01-01",
  derivedCurrentBalanceMinor: 500_000,
  isLiquid: true,
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const CARD_FIXTURE: CreditCardDto = {
  id: CARD_ID,
  organizationId: ORG_ID,
  contextId: CTX_ID,
  name: "Cartão Corporativo",
  issuer: "Banco XPTO",
  holderName: "Carla Gestora",
  lastFourDigits: "4321",
  currencyCode: "BRL",
  creditLimitMinor: 1_000_000,
  usedLimitMinor: 0,
  availableLimitMinor: 1_000_000,
  isLimitExceeded: false,
  exceededByMinor: 0,
  closingDay: 10,
  dueDay: 17,
  status: "ACTIVE",
  defaultPaymentAccountId: ACC_ID,
  defaultMonthlyInterestRate: "9.50",
  defaultFineRate: "2.00",
  defaultIofDailyRate: "0.0082",
  defaultIofAdditionalRate: "0.38",
  createdByUserId: USER_ID,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function zeroUsage(overrides: Partial<CategoryViewDto["usageCounts"]> = {}) {
  return {
    directLinksCount: 0,
    totalLinksCount: 0,
    childrenCount: 0,
    activeChildrenCount: 0,
    closedCycleLinksCount: 0,
    entriesCount: 0,
    recurrencesCount: 0,
    commitmentsCount: 0,
    cardPurchasesCount: 0,
    cardInvoiceItemsCount: 0,
    budgetsCount: 0,
    simulationsCount: 0,
    indexedReferencesCount: 0,
    ...overrides,
  };
}

function buildCategoriesFixture(): CategoryViewDto[] {
  return [
    {
      id: CAT_MORADIA_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      parentId: null,
      name: "Moradia",
      nature: "EXPENSE",
      dreClassification: "OPERATIONAL_FIXED",
      systemCode: null,
      isActive: true,
      allowMultipleMonthlyEntries: false,
      colorToken: "teal",
      iconName: "home",
      sortOrder: 1,
      usageCounts: zeroUsage({
        directLinksCount: 6,
        totalLinksCount: 18,
        childrenCount: 1,
        activeChildrenCount: 1,
        entriesCount: 12,
        recurrencesCount: 2,
        cardPurchasesCount: 4,
      }),
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: SUB_LUZ_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      parentId: CAT_MORADIA_ID,
      name: "Luz",
      nature: "EXPENSE",
      dreClassification: "OPERATIONAL_FIXED",
      systemCode: null,
      isActive: true,
      allowMultipleMonthlyEntries: false,
      colorToken: null,
      iconName: null,
      sortOrder: 1,
      usageCounts: zeroUsage({
        directLinksCount: 12,
        totalLinksCount: 12,
        entriesCount: 10,
        recurrencesCount: 2,
      }),
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: CAT_OUTRAS_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      parentId: null,
      name: "Outras Despesas",
      nature: "EXPENSE",
      dreClassification: "OPERATIONAL_VARIABLE",
      systemCode: null,
      isActive: true,
      allowMultipleMonthlyEntries: false,
      colorToken: "slate",
      iconName: "tag",
      sortOrder: 2,
      usageCounts: zeroUsage({
        totalLinksCount: 5,
        childrenCount: 1,
        activeChildrenCount: 1,
      }),
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: SUB_PEDAGIO_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      parentId: CAT_OUTRAS_ID,
      name: "Pedágio",
      nature: "EXPENSE",
      dreClassification: "OPERATIONAL_VARIABLE",
      systemCode: null,
      isActive: true,
      allowMultipleMonthlyEntries: false,
      colorToken: null,
      iconName: null,
      sortOrder: 1,
      usageCounts: zeroUsage({
        directLinksCount: 5,
        totalLinksCount: 5,
        entriesCount: 5,
      }),
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: CAT_TRANS_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      parentId: null,
      name: "Transporte",
      nature: "EXPENSE",
      dreClassification: "OPERATIONAL_VARIABLE",
      systemCode: null,
      isActive: true,
      allowMultipleMonthlyEntries: false,
      colorToken: "cobalt",
      iconName: "car",
      sortOrder: 3,
      usageCounts: zeroUsage({ directLinksCount: 2, totalLinksCount: 2, entriesCount: 2 }),
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: CAT_LAZER_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      parentId: null,
      name: "Lazer",
      nature: "EXPENSE",
      dreClassification: "OPERATIONAL_VARIABLE",
      systemCode: null,
      isActive: true,
      allowMultipleMonthlyEntries: false,
      colorToken: "terracotta",
      iconName: "gamepad-2",
      sortOrder: 4,
      usageCounts: zeroUsage({
        totalLinksCount: 4,
        childrenCount: 2,
        activeChildrenCount: 2,
        entriesCount: 4,
      }),
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: SUB_CINEMA_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      parentId: CAT_LAZER_ID,
      name: "Cinema",
      nature: "EXPENSE",
      dreClassification: "OPERATIONAL_VARIABLE",
      systemCode: null,
      isActive: true,
      allowMultipleMonthlyEntries: false,
      usageCounts: zeroUsage({ directLinksCount: 2, totalLinksCount: 2, entriesCount: 2 }),
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: SUB_VIAGENS_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      parentId: CAT_LAZER_ID,
      name: "Viagens",
      nature: "EXPENSE",
      dreClassification: "OPERATIONAL_VARIABLE",
      systemCode: null,
      isActive: true,
      allowMultipleMonthlyEntries: false,
      usageCounts: zeroUsage({ directLinksCount: 2, totalLinksCount: 2, entriesCount: 2 }),
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: CAT_TESTE_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      parentId: null,
      name: "Teste Errado",
      nature: "EXPENSE",
      dreClassification: "OPERATIONAL_VARIABLE",
      systemCode: null,
      isActive: true,
      allowMultipleMonthlyEntries: false,
      usageCounts: zeroUsage(),
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: CAT_MERCADO_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      parentId: null,
      name: "Mercado",
      nature: "EXPENSE",
      dreClassification: "OPERATIONAL_VARIABLE",
      systemCode: null,
      isActive: true,
      allowMultipleMonthlyEntries: false,
      usageCounts: zeroUsage({
        directLinksCount: 11,
        totalLinksCount: 11,
        closedCycleLinksCount: 2,
        entriesCount: 8,
        recurrencesCount: 1,
        cardPurchasesCount: 2,
      }),
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: CAT_ALIM_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      parentId: null,
      name: "Alimentação",
      nature: "EXPENSE",
      dreClassification: "OPERATIONAL_VARIABLE",
      systemCode: null,
      isActive: true,
      allowMultipleMonthlyEntries: false,
      colorToken: "olive",
      iconName: "utensils",
      usageCounts: zeroUsage({ childrenCount: 1, activeChildrenCount: 1, totalLinksCount: 20, entriesCount: 20 }),
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: SUB_SUPER_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      parentId: CAT_ALIM_ID,
      name: "Supermercado",
      nature: "EXPENSE",
      dreClassification: "OPERATIONAL_VARIABLE",
      systemCode: null,
      isActive: true,
      allowMultipleMonthlyEntries: false,
      usageCounts: zeroUsage({ directLinksCount: 20, totalLinksCount: 20, entriesCount: 20 }),
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: CAT_SYS_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      parentId: null,
      name: "Encargos e Juros de Cartão",
      nature: "EXPENSE",
      dreClassification: "FINANCIAL_EXPENSE",
      systemCode: "CREDIT_CARD_CHARGES",
      isActive: true,
      allowMultipleMonthlyEntries: false,
      usageCounts: zeroUsage({ directLinksCount: 6, totalLinksCount: 6, entriesCount: 6 }),
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: CAT_SALARIO_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      parentId: null,
      name: "Salário e Pró-Labore",
      nature: "INCOME",
      dreClassification: "GROSS_REVENUE",
      systemCode: null,
      isActive: true,
      allowMultipleMonthlyEntries: false,
      colorToken: "emerald",
      iconName: "wallet",
      usageCounts: zeroUsage({ directLinksCount: 10, totalLinksCount: 10, entriesCount: 10 }),
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
  ];
}

function renderWithProviders(node: React.ReactNode) {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <RouterProvider>
          <AuthProvider>
            <FinanceWorkspaceProvider>{node}</FinanceWorkspaceProvider>
          </AuthProvider>
        </RouterProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}

function mockBaseWorkspace(
  url: string,
  role: "OWNER" | "OPERATOR" = "OWNER",
  categories: CategoryViewDto[] = buildCategoriesFixture(),
): Response | null {
  if (url.includes("/auth/refresh")) {
    return ok({
      accessToken: "jwt-cat",
      expiresIn: 900,
      activeOrganization: {
        id: ORG_ID,
        name: "Empresa Alpha",
        slug: "empresa-alpha",
        baseCurrencyCode: "BRL",
        defaultTimezone: "America/Sao_Paulo",
        committedHorizonMode: "END_OF_MONTH",
        status: "ACTIVE",
        role,
      },
    });
  }
  if (url.includes("/auth/me")) {
    return ok({
      user: {
        id: USER_ID,
        email: "carla@empresa.test",
        fullName: "Carla Gestora",
        preferredLocale: "pt-BR",
        preferredTimezone: "America/Sao_Paulo",
        status: "ACTIVE",
        emailVerifiedAt: "2026-01-01T00:00:00.000Z",
      },
      activeOrganization: {
        id: ORG_ID,
        name: "Empresa Alpha",
        slug: "empresa-alpha",
        baseCurrencyCode: "BRL",
        defaultTimezone: "America/Sao_Paulo",
        committedHorizonMode: "END_OF_MONTH",
        status: "ACTIVE",
        role,
      },
      organizations: [],
      contextPermissions: {},
    });
  }
  if (url.includes("/contexts?includeArchived=false")) {
    return ok([CONTEXT_FIXTURE]);
  }
  if (url.includes(`/contexts/${CTX_ID}/accounts`)) {
    return ok([ACCOUNT_FIXTURE]);
  }
  if (url.includes(`/contexts/${CTX_ID}/categories`)) {
    return ok(categories);
  }
  if (url.includes("/currencies")) {
    return ok([]);
  }
  return null;
}

describe("TASK-008 — Gestão Completa de Categorias e Subcategorias", () => {
  it("Menu lateral expõe item dedicado 'Categorias & Subcategorias' (/settings/categories) separado de 'Contextos Financeiros'", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const base = mockBaseWorkspace(String(input), "OWNER");
        if (base) return base;
        return ok([]);
      }),
    );

    renderWithProviders(
      <AppShell>
        <CategoriesPage />
      </AppShell>,
    );

    const catLink = await screen.findByRole("link", {
      name: /Categorias & Subcategorias/i,
    });
    const ctxLink = screen.getByRole("link", {
      name: /Perfis Financeiros/i,
    });
    const costCenterLink = screen.getByRole("link", {
      name: /Centros de Custo/i,
    });

    expect(catLink.getAttribute("href")).toBe("/settings/categories");
    expect(ctxLink.getAttribute("href")).toBe("/settings/contexts");
    expect(costCenterLink.getAttribute("href")).toBe("/settings/cost-centers");
    expect(screen.queryByRole("link", { name: /Contextos & Categorias/i })).toBeNull();
  });

  it("CategoriesPage exibe árvore de 2 níveis com busca auto-expandindo pai, filtros Natureza/Status/DRE e detalhamento real de vínculos", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const base = mockBaseWorkspace(String(input), "OWNER");
        if (base) return base;
        return ok([]);
      }),
    );

    renderWithProviders(<CategoriesPage />);

    expect(await screen.findByText("Moradia")).toBeInTheDocument();
    expect(screen.getByText("Luz")).toBeInTheDocument();
    expect(screen.getByText("Encargos e Juros de Cartão")).toBeInTheDocument();
    expect(screen.getByText("Sistema")).toBeInTheDocument();
    expect(screen.getByText("Protegida")).toBeInTheDocument();

    // Detalhamento interativo de vínculos
    const usageBtn = screen.getByRole("button", {
      name: /Ver detalhamento dos 18 vínculos de Moradia/i,
    });
    fireEvent.click(usageBtn);
    const usageDialog = await screen.findByRole("dialog", {
      name: /Detalhamento de uso de Moradia/i,
    });
    expect(within(usageDialog).getByText("Lançamentos no extrato")).toBeInTheDocument();
    expect(within(usageDialog).getByText("12")).toBeInTheDocument();
    expect(within(usageDialog).getByText("Compras no cartão")).toBeInTheDocument();

    // Busca por subcategoria ("Pedágio") mantém pai ("Outras Despesas") visível e auto-expandido
    fireEvent.click(screen.getByRole("button", { name: /Recolher tudo/i }));
    expect(screen.queryByText("Pedágio")).toBeNull();

    const searchInput = screen.getByLabelText("Buscar categoria ou subcategoria");
    fireEvent.change(searchInput, { target: { value: "Pedágio" } });
    expect(screen.getByText("Outras Despesas")).toBeInTheDocument();
    expect(screen.getByText("Pedágio")).toBeInTheDocument();
    expect(screen.queryByText("Moradia")).toBeNull();

    // [MÉDIO-01] Com filtros ativos, botões de reordenação ficam desabilitados com orientação clara
    const disabledMoveDown = screen.getByRole("button", {
      name: /Descer Outras Despesas na ordem/i,
    });
    expect(disabledMoveDown).toBeDisabled();
    expect(disabledMoveDown).toHaveAttribute(
      "title",
      "Limpe os filtros para reordenar",
    );

    // Limpa busca e filtra Natureza = Receitas
    fireEvent.click(screen.getByRole("button", { name: /Limpar filtros/i }));
    const natureGroup = screen.getByRole("radiogroup", {
      name: /Filtrar por natureza/i,
    });
    fireEvent.click(within(natureGroup).getByRole("radio", { name: "Receitas" }));
    expect(screen.getByText("Salário e Pró-Labore")).toBeInTheDocument();
    expect(screen.queryByText("Moradia")).toBeNull();
  });

  it("Permite editar/renomear com cor editorial, reorganizar em 2 níveis, arquivar em cascata, mesclar com ciclo fechado e excluir apenas com 0 vínculos", async () => {
    const categoriesState = buildCategoriesFixture();
    let patchPayload: Record<string, unknown> | null = null;
    let reparentPayload: Record<string, unknown> | null = null;
    let mergePayload: Record<string, unknown> | null = null;
    let reorderPayload: Record<string, unknown> | null = null;
    let deletedCategoryId: string | null = null;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (url.includes("/categories/reorder") && method === "PUT") {
          reorderPayload = JSON.parse(String(init?.body));
          return ok({ updatedCount: 2 });
        }
        if (url.includes("/reparent") && method === "POST") {
          reparentPayload = JSON.parse(String(init?.body));
          return ok({
            category: { ...categoriesState[3], parentId: CAT_TRANS_ID },
            migratedCounts: { financial_entries: 5 },
            closedCycleLinksUpdatedCount: 0,
          });
        }
        if (url.includes("/merge") && method === "POST") {
          mergePayload = JSON.parse(String(init?.body));
          return ok({
            mergedIntoCategoryId: SUB_SUPER_ID,
            sourceOutcome: "ARCHIVED",
            preservedClosedCycleLinksCount: 2,
            migratedCounts: { financial_entries: 6, recurrence_rules: 1 },
          });
        }
        if (url.includes(`/categories/${CAT_TESTE_ID}`) && method === "DELETE") {
          deletedCategoryId = CAT_TESTE_ID;
          return new Response(null, { status: 204 });
        }
        if (url.includes("/categories/") && method === "PATCH") {
          patchPayload = JSON.parse(String(init?.body));
          return ok({ ...categoriesState[1], ...patchPayload });
        }
        const base = mockBaseWorkspace(url, "OWNER", categoriesState);
        if (base) return base;
        return ok([]);
      }),
    );

    renderWithProviders(<CategoriesPage />);

    // 1. Reordenar subcategoria/raiz
    const downBtn = await screen.findByRole("button", {
      name: /Descer Moradia na ordem/i,
    });
    fireEvent.click(downBtn);
    await waitFor(() => {
      expect(reorderPayload).not.toBeNull();
    });

    // 2. Editar/renomear subcategoria "Luz" -> "Energia Elétrica" + ajuste DRE individual
    fireEvent.click(screen.getByRole("button", { name: /^Editar Luz$/i }));
    fireEvent.change(await screen.findByLabelText(/^Nome/i), {
      target: { value: "Energia Elétrica" },
    });
    fireEvent.click(
      screen.getByLabelText(/Ajuste individual para esta subcategoria no DRE/i),
    );
    fireEvent.change(screen.getByLabelText("Classificação no DRE"), {
      target: { value: "OPERATIONAL_VARIABLE" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Salvar alterações/i }));
    await waitFor(() => {
      expect(patchPayload).toMatchObject({
        name: "Energia Elétrica",
        dreClassification: "OPERATIONAL_VARIABLE",
      });
    });

    // 2b. Editar categoria raiz "Moradia" -> cor editorial, ícone e ordem
    fireEvent.click(screen.getByRole("button", { name: /^Editar Moradia$/i }));
    const colorGroup = await screen.findByRole("radiogroup", {
      name: /Cor identificadora da categoria/i,
    });
    fireEvent.click(within(colorGroup).getByRole("radio", { name: /Ocre Âmbar/i }));
    const iconGroup = screen.getByRole("radiogroup", {
      name: /Ícone opcional da categoria/i,
    });
    fireEvent.click(within(iconGroup).getByRole("radio", { name: /Ícone Moradia/i }));
    fireEvent.change(screen.getByLabelText(/Ordem de exibição/i), {
      target: { value: "2" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Salvar alterações/i }));
    await waitFor(() => {
      expect(patchPayload).toMatchObject({
        name: "Moradia",
        colorToken: "amber",
        iconName: "home",
        sortOrder: 2,
      });
    });

    // 3. Mover subcategoria "Pedágio" para "Transporte" (2 níveis, mesma natureza)
    fireEvent.click(
      screen.getByRole("button", { name: /Mais ações de Pedágio/i }),
    );
    fireEvent.click(
      screen.getByRole("menuitem", { name: /Mover \/ Promover/i }),
    );
    const parentSelect = await screen.findByLabelText(
      /Nova categoria principal de destino/i,
    );
    // Garante que categoria de Receita ("Salário") e subcategorias não aparecem como destino
    const optionTexts = Array.from(
      (parentSelect as HTMLSelectElement).options,
    ).map((o) => o.text);
    expect(optionTexts).toContain("Transporte");
    expect(optionTexts).not.toContain("Salário e Pró-Labore");
    expect(optionTexts).not.toContain("Luz");

    fireEvent.change(parentSelect, { target: { value: CAT_TRANS_ID } });
    fireEvent.click(
      screen.getByRole("button", { name: /Confirmar movimentação/i }),
    );
    await waitFor(() => {
      expect(reparentPayload).toEqual({ targetParentId: CAT_TRANS_ID });
    });

    // 4. Arquivar "Lazer" (pai com 2 filhas ativas) exige confirmação em cascata
    fireEvent.click(screen.getByRole("button", { name: /Mais ações de Lazer/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /^Arquivar$/i }));
    expect(
      await screen.findByText(/2 subcategoria\(s\) ativa\(s\) também serão arquivadas/i),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: /Arquivar pai e 2 subcategoria\(s\)/i }),
    );
    await waitFor(() => {
      expect(patchPayload).toMatchObject({
        isActive: false,
        cascadeInactive: true,
      });
    });

    // 5. Mesclar "Mercado" (com ciclo fechado) para "Alimentação > Supermercado"
    fireEvent.click(
      screen.getByRole("button", { name: /Mais ações de Mercado/i }),
    );
    fireEvent.click(
      screen.getByRole("menuitem", { name: /Mesclar \/ Substituir/i }),
    );
    const mergeTargetSel = await screen.findByLabelText(
      /Migrar tudo para o destino ativo/i,
    );
    fireEvent.change(mergeTargetSel, { target: { value: SUB_SUPER_ID } });
    expect(
      screen.getByText(/2 vínculo\(s\) em ano encerrado/i),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: /Confirmar mesclagem/i }),
    );
    await waitFor(() => {
      expect(mergePayload).toMatchObject({
        targetCategoryId: SUB_SUPER_ID,
        afterMergeAction: "ARCHIVE",
        closedCyclesPolicy: "PRESERVE_CLOSED_AND_ARCHIVE_SOURCE",
      });
    });

    // 6. Excluir: bloqueado em Moradia (18 vínculos) e permitido em Teste Errado (0 vínculos)
    fireEvent.click(
      screen.getByRole("button", { name: /Mais ações de Moradia/i }),
    );
    const blockedDelete = screen.getByRole("menuitem", { name: /Excluir/i });
    expect(blockedDelete).toBeDisabled();

    fireEvent.click(
      screen.getByRole("button", { name: /Mais ações de Teste Errado/i }),
    );
    const enabledDelete = screen.getByRole("menuitem", { name: /Excluir/i });
    expect(enabledDelete).not.toBeDisabled();
    fireEvent.click(enabledDelete);
    fireEvent.click(
      await screen.findByRole("button", { name: /Excluir definitivamente/i }),
    );
    await waitFor(() => {
      expect(deletedCategoryId).toBe(CAT_TESTE_ID);
    });
  }, 15_000);

  it("QuickEntryDrawer permite criar Categoria e Subcategoria inline (+ Nova, mesmo com 0 subcategorias) sem perder campos preenchidos e isolando Escape", async () => {
    const categoriesState = buildCategoriesFixture();
    const PET_ID = "abababab-abab-4bab-8bab-abababababab";
    const VET_ID = "cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcdcd";
    let createdEntryPayload: Record<string, unknown> | null = null;
    let createSeq = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (url.includes("/categories") && method === "POST") {
          const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
          createSeq += 1;
          const created: CategoryViewDto = {
            id: createSeq === 1 ? PET_ID : VET_ID,
            organizationId: ORG_ID,
            contextId: CTX_ID,
            parentId: (body.parentId as string | null) ?? null,
            name: String(body.name),
            nature: "EXPENSE",
            dreClassification:
              (body.dreClassification as CategoryViewDto["dreClassification"]) ??
              "OPERATIONAL_VARIABLE",
            systemCode: null,
            isActive: true,
            allowMultipleMonthlyEntries: Boolean(body.allowMultipleMonthlyEntries),
            colorToken: (body.colorToken as CategoryViewDto["colorToken"]) ?? null,
            iconName: null,
            sortOrder: 0,
            createdAt: "2026-12-04T10:00:00.000Z",
            updatedAt: "2026-12-04T10:00:00.000Z",
          };
          categoriesState.push(created);
          return ok(created, 201);
        }

        if (url.includes("/entries") && method === "POST") {
          createdEntryPayload = JSON.parse(String(init?.body));
          return ok({ id: "entry-1", ...createdEntryPayload }, 201);
        }

        if (url.includes("/reserves")) return ok([]);
        if (url.includes("/cost-centers")) return ok([]);
        const base = mockBaseWorkspace(url, "OWNER", categoriesState);
        if (base) return base;
        return ok([]);
      }),
    );

    function QuickEntryHarness() {
      const { activeContext, openQuickEntry } = useFinanceWorkspace();
      return (
        <div>
          <button
            type="button"
            disabled={!activeContext}
            onClick={() => openQuickEntry({ tab: "EXPENSE" })}
          >
            Abrir Lançamento Rápido
          </button>
          <QuickEntryDrawer />
        </div>
      );
    }

    renderWithProviders(<QuickEntryHarness />);

    const openBtn = screen.getByRole("button", {
      name: /Abrir Lançamento Rápido/i,
    });
    await waitFor(() => expect(openBtn).not.toBeDisabled());
    fireEvent.click(openBtn);

    // Preenche valor e observações ANTES de criar categoria/subcategoria
    fireEvent.click(screen.getByRole("button", { name: /Mais opções/i }));
    const notesInput = await screen.findByLabelText(/^Observações/i);
    fireEvent.change(notesInput, { target: { value: "Consulta Tóbi" } });
    const amountInput = screen.getAllByLabelText(/^Valor/i)[0];
    fireEvent.change(amountInput, { target: { value: "250,00" } });

    // 1. Cria categoria "Pet" inline via + Nova
    fireEvent.click(screen.getByRole("button", { name: /\+ Nova categoria/i }));
    const inlineInput1 = await screen.findByLabelText(/^Nome/i);
    fireEvent.change(inlineInput1, { target: { value: "Pet" } });
    fireEvent.click(
      screen.getByRole("button", { name: /Criar e selecionar/i }),
    );

    await waitFor(() => {
      const catSelect = screen.getByLabelText(/^Categoria/i) as HTMLSelectElement;
      expect(catSelect.value).toBe(PET_ID);
    });

    // 2. Mesmo com 0 subcategorias, campo Subcategoria está visível com "+ Nova"
    const subNewBtn = screen.getByRole("button", {
      name: /\+ Nova subcategoria em Pet/i,
    });
    expect(subNewBtn).toBeInTheDocument();

    // Testa que Escape fecha APENAS o mini-modal, mantendo QuickEntryDrawer aberto e preenchido
    fireEvent.click(subNewBtn);
    expect(
      await screen.findByText(/Nova subcategoria em "Pet"/i),
    ).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByText(/Nova subcategoria em "Pet"/i)).toBeNull();
    });
    expect(
      (screen.getByLabelText(/^Observações/i) as HTMLTextAreaElement).value,
    ).toBe("Consulta Tóbi");

    // 3. Reabre + Nova subcategoria, cria "Veterinário" e envia lançamento
    fireEvent.click(subNewBtn);
    const inlineInput2 = await screen.findByLabelText(/^Nome/i);
    fireEvent.change(inlineInput2, { target: { value: "Veterinário" } });
    fireEvent.click(
      screen.getByRole("button", { name: /Criar e selecionar/i }),
    );

    await waitFor(() => {
      const subSelect = screen.getByLabelText(
        /^Subcategoria/i,
      ) as HTMLSelectElement;
      expect(subSelect.value).toBe(VET_ID);
    });

    // Campos previamente digitados continuam intactos
    expect(
      (screen.getByLabelText(/^Observações/i) as HTMLTextAreaElement).value,
    ).toBe("Consulta Tóbi");
    expect(
      (screen.getAllByLabelText(/^Valor/i)[0] as HTMLInputElement).value,
    ).toContain(
      "250,00",
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Salvar e Pagar/i }),
    );

    await waitFor(() => {
      expect(createdEntryPayload).toMatchObject({
        notes: "Consulta Tóbi",
        plannedAmountMinor: 25_000,
        categoryId: PET_ID,
        subcategoryId: VET_ID,
      });
    });
  });

  it("CardPurchaseDrawer, RecurrenceRuleDrawer e CommitmentDrawer suportam Subcategoria sempre visível e '+ Nova' sem perder preenchimento (oculto para OPERATOR)", async () => {
    const categoriesState = buildCategoriesFixture();
    const NEW_SUB_ID = "efefef00-efef-4fef-8fef-efefefefefef";

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (url.includes("/categories") && method === "POST") {
          const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
          const created: CategoryViewDto = {
            id: NEW_SUB_ID,
            organizationId: ORG_ID,
            contextId: CTX_ID,
            parentId: (body.parentId as string | null) ?? null,
            name: String(body.name),
            nature: "EXPENSE",
            dreClassification: "OPERATIONAL_VARIABLE",
            systemCode: null,
            isActive: true,
            allowMultipleMonthlyEntries: Boolean(body.allowMultipleMonthlyEntries),
            colorToken: null,
            iconName: null,
            sortOrder: 0,
            createdAt: "2026-12-04T10:00:00.000Z",
            updatedAt: "2026-12-04T10:00:00.000Z",
          };
          categoriesState.push(created);
          return ok(created, 201);
        }
        if (url.includes("/resolve-target")) {
          return ok({
            invoice: {
              id: "inv-1",
              creditCardId: CARD_ID,
              yearMonth: "2026-12",
              closingDate: "2026-12-10",
              dueDate: "2026-12-17",
              status: "OPEN",
              totalAmountMinor: 0,
              paidAmountMinor: 0,
              remainingAmountMinor: 0,
            },
            needsReopenConfirmation: false,
            requiresRetroactiveNotice: false,
          });
        }
        const base = mockBaseWorkspace(url, "OWNER", categoriesState);
        if (base) return base;
        return ok([]);
      }),
    );

    // A) CardPurchaseDrawer com categoria "Transporte" (0 subcategorias iniciais)
    const { unmount } = renderWithProviders(
      <CardPurchaseDrawer
        open
        onClose={() => {}}
        cards={[CARD_FIXTURE]}
        categories={categoriesState}
        currencies={[]}
        canManageCards
        onSuccess={() => {}}
      />,
    );

    const cpDesc = await screen.findByLabelText(/^Descrição/i);
    fireEvent.change(cpDesc, { target: { value: "Troca de pneus" } });
    fireEvent.change(screen.getByLabelText(/Valor total da compra/i), {
      target: { value: "1200,00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "6x" }));
    fireEvent.change(screen.getByLabelText(/^Categoria de despesa/i), {
      target: { value: CAT_TRANS_ID },
    });

    // Campo Subcategoria aparece mesmo com 0 filhas
    const cpSubBtn = await screen.findByRole("button", {
      name: /\+ Nova subcategoria em Transporte/i,
    });
    fireEvent.click(cpSubBtn);
    fireEvent.change(await screen.findByLabelText(/^Nome/i), {
      target: { value: "Manutenção Veicular" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Criar e selecionar/i }),
    );

    await waitFor(() => {
      expect(
        (screen.getByLabelText(/^Subcategoria/i) as HTMLSelectElement).value,
      ).toBe(NEW_SUB_ID);
    });
    expect((screen.getByLabelText(/^Descrição/i) as HTMLInputElement).value).toBe(
      "Troca de pneus",
    );
    expect(screen.getByText(/6 parcelas iguais/i)).toBeInTheDocument();
    unmount();

    // B) RecurrenceRuleDrawer & CommitmentDrawer exibem Subcategoria e + Nova
    const recView = renderWithProviders(
      <RecurrenceRuleDrawer
        open
        context={CONTEXT_FIXTURE}
        categories={categoriesState}
        accounts={[ACCOUNT_FIXTURE]}
        editingRule={null}
        onClose={() => {}}
        onSuccess={() => {}}
      />,
    );
    expect(
      await screen.findByRole("button", { name: /\+ Nova categoria/i }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^Subcategoria/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Descrição/i)).toBeNull();
    recView.unmount();

    const commView = renderWithProviders(
      <CommitmentDrawer
        open
        context={CONTEXT_FIXTURE}
        categories={categoriesState}
        accounts={[ACCOUNT_FIXTURE]}
        onClose={() => {}}
        onSuccess={() => {}}
      />,
    );
    expect(
      await screen.findByRole("button", { name: /\+ Nova categoria/i }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^Subcategoria/i)).toBeInTheDocument();
    commView.unmount();

    // C) Perfil OPERATOR sem category:manage NÃO vê botões "+ Nova"
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const base = mockBaseWorkspace(String(input), "OPERATOR", categoriesState);
        if (base) return base;
        return ok([]);
      }),
    );

    renderWithProviders(
      <CommitmentDrawer
        open
        context={CONTEXT_FIXTURE}
        categories={categoriesState}
        accounts={[ACCOUNT_FIXTURE]}
        onClose={() => {}}
        onSuccess={() => {}}
      />,
    );
    await screen.findByLabelText(/^Categoria/i);
    expect(screen.queryByRole("button", { name: /\+ Nova/i })).toBeNull();
  });

  it("Garante linguagem 100% humana nos erros de categoria, ações de auditoria e AuditLogPage (zero códigos crus ou UUIDs)", async () => {
    for (const code of [
      "CATEGORY_HAS_LINKS",
      "CATEGORY_MAX_DEPTH_EXCEEDED",
      "CATEGORY_NATURE_MISMATCH",
      "CATEGORY_INACTIVE_PARENT",
    ]) {
      const msg = humanizeApiError({
        error: { code, message: "24 vínculos ativos", status: 422, requestId: "r1" },
      }).message;
      expect(msg).not.toMatch(TECHNICAL_LEAK_REGEX);
    }

    for (const action of [
      "CATEGORY_REPARENTED",
      "CATEGORY_MERGED",
      "CATEGORY_DELETED",
      "CATEGORIES_REORDERED",
      "CATEGORY_ARCHIVED",
      "CATEGORY_RESTORED",
    ]) {
      const label = humanizeAuditAction(action);
      expect(label).not.toBe("Operação registrada");
      expect(label).not.toMatch(TECHNICAL_LEAK_REGEX);
    }

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/audit-logs")) {
          return ok([
            {
              id: "11111111-2222-4333-8444-555555555555",
              organizationId: ORG_ID,
              contextId: CTX_ID,
              actorUserId: USER_ID,
              action: "CATEGORY_MERGED",
              entityType: "category",
              entityId: CAT_MERCADO_ID,
              beforeState: {
                sourceName: "Mercado",
                colorToken: "slate",
                iconName: "heart-pulse",
              },
              afterState: {
                targetName: "Alimentação > Supermercado",
                colorToken: "olive",
                iconName: "gamepad-2",
                afterMergeAction: "ARCHIVE",
                closedCyclesPolicy: "PRESERVE_CLOSED_AND_ARCHIVE_SOURCE",
                preservedClosedCycleLinksCount: 2,
              },
              metadata: {},
              occurredAt: "2026-12-04T12:00:00.000Z",
            },
          ]);
        }
        const base = mockBaseWorkspace(url, "OWNER");
        if (base) return base;
        return ok([]);
      }),
    );

    const { container } = renderWithProviders(<AuditLogPage />);

    expect(
      await screen.findByText(/Mesclagem e substituição de categoria concluída/i),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Comparar/i }));
    expect(
      await screen.findByText(/Preservar ciclos fechados intactos/i),
    ).toBeInTheDocument();
    // [MÉDIO-02] Ícones e cores traduzidos em português humano
    expect(screen.getByText("Saúde")).toBeInTheDocument();
    expect(screen.getByText("Lazer")).toBeInTheDocument();
    expect(container.textContent ?? "").not.toMatch(/heart-pulse|gamepad-2/i);
    expect(container.textContent ?? "").not.toMatch(TECHNICAL_LEAK_REGEX);
  });
});

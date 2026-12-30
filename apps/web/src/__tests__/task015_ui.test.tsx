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
  CategoryDto,
  CostCenterDto,
  FinancialAccountDto,
  FinancialContextDto,
  FinancialEntryDto,
  RecurrenceRuleDto,
} from "@finance/contracts";
import { AuthProvider } from "@/app/providers/AuthProvider.tsx";
import {
  FinanceWorkspaceProvider,
  useFinanceWorkspace,
} from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { ThemeProvider } from "@/app/providers/ThemeProvider.tsx";
import { ToastProvider } from "@/app/providers/ToastProvider.tsx";
import { RouterProvider } from "@/app/router.tsx";
import { LedgerPage } from "@/features/ledger/LedgerPage.tsx";
import { QuickEntryDrawer } from "@/features/ledger/QuickEntryDrawer.tsx";
import { OverviewPage } from "@/features/overview/OverviewPage.tsx";
import { RecurrenceRuleDrawer } from "@/features/planning/RecurrenceRuleDrawer.tsx";
import { CategoriesPage } from "@/features/settings/CategoriesPage.tsx";
import type {
  AccountPaymentMethodDto,
  CategoryViewDto,
  ClassificationPrefillResponse,
} from "@/shared/api/services.ts";
import {
  formatCivilDateBR,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import { closeAllHelpTips } from "@/shared/ui/HelpTip.tsx";

afterEach(() => {
  closeAllHelpTips();
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const ORG_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CTX_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const USER_ID = "99999999-9999-4999-8999-999999999999";

const ACC_ITAU_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const PM_ITAU_PIX_ID = "21212121-2121-4121-8121-212121212121";

const CAT_SAUDE_ID = "11111111-1111-4111-8111-111111111111";
const SUBCAT_FARMACIA_ID = "12121212-1212-4121-8121-121212121212";
const SUBCAT_PLANO_ID = "13131313-1313-4131-8131-131313131313";
const CC_CASA_ID = "30303030-3030-4030-8030-303030303030";
const RULE_ID = "60606060-6060-4060-8060-606060606060";

const TODAY = todayCivilDate("America/Sao_Paulo");
const MONTH_KEY = TODAY.slice(0, 7);

function ok(
  data: unknown,
  status = 200,
  pagination?: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  },
) {
  return new Response(
    JSON.stringify({
      data,
      pagination: pagination ?? {
        page: 1,
        pageSize: 50,
        totalItems: Array.isArray(data) ? data.length : 1,
        totalPages: 1,
      },
      meta: { requestId: "req_task015_ui", warnings: [] },
    }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

const CONTEXT_MAIN: FinancialContextDto = {
  id: CTX_ID,
  organizationId: ORG_ID,
  name: "Casa Principal",
  contextType: "FAMILY",
  description: null,
  defaultCurrencyCode: "BRL",
  timezone: "America/Sao_Paulo",
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const ACCOUNT_ITAU: FinancialAccountDto = {
  id: ACC_ITAU_ID,
  organizationId: ORG_ID,
  contextId: CTX_ID,
  name: "Itaú Conta",
  institution: "Itaú",
  accountType: "CHECKING",
  currencyCode: "BRL",
  initialBalanceMinor: 500_000,
  initialBalanceDate: "2026-01-01",
  derivedCurrentBalanceMinor: 750_000,
  isLiquid: true,
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const PM_ITAU_PIX: AccountPaymentMethodDto = {
  id: PM_ITAU_PIX_ID,
  organizationId: ORG_ID,
  contextId: CTX_ID,
  accountId: ACC_ITAU_ID,
  name: "PIX Itaú",
  methodKind: "PIX",
  isDefault: true,
  isActive: true,
  sortOrder: 1,
  usageCount: 3,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function zeroUsage(
  overrides: Partial<NonNullable<CategoryViewDto["usageCounts"]>> = {},
) {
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

const CATEGORIES_FIXTURE: CategoryViewDto[] = [
  {
    id: CAT_SAUDE_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    parentId: null,
    name: "Saúde",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_VARIABLE",
    systemCode: null,
    isActive: true,
    allowMultipleMonthlyEntries: false,
    colorToken: "teal",
    iconName: "heart-pulse",
    sortOrder: 1,
    usageCounts: zeroUsage({ childrenCount: 2, activeChildrenCount: 2 }),
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: SUBCAT_FARMACIA_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    parentId: CAT_SAUDE_ID,
    name: "Farmácias",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_VARIABLE",
    systemCode: null,
    isActive: true,
    allowMultipleMonthlyEntries: true,
    colorToken: "emerald",
    iconName: "heart-pulse",
    sortOrder: 1,
    usageCounts: zeroUsage(),
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: SUBCAT_PLANO_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    parentId: CAT_SAUDE_ID,
    name: "Plano de Saúde",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_FIXED",
    systemCode: null,
    isActive: true,
    allowMultipleMonthlyEntries: false,
    colorToken: "slate",
    iconName: "landmark",
    sortOrder: 2,
    usageCounts: zeroUsage(),
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

const COST_CENTER_CASA: CostCenterDto = {
  id: CC_CASA_ID,
  organizationId: ORG_ID,
  contextId: CTX_ID,
  name: "Casa Sede",
  code: "CASA-01",
  description: null,
  currencyCode: "BRL",
  monthlyBudgetLimitMinor: null,
  createdByUserId: USER_ID,
  isActive: true,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function makeEntry(
  overrides: Partial<FinancialEntryDto> = {},
): FinancialEntryDto {
  return {
    id: "40404040-4040-4040-8040-404040404040",
    organizationId: ORG_ID,
    contextId: CTX_ID,
    entryKind: "EXPENSE",
    originType: "MANUAL",
    description: "Despesa Teste",
    isDescriptionAutoDerived: false,
    notes: null,
    currencyCode: "BRL",
    plannedAmountMinor: 10_000,
    settledAmountMinor: 0,
    remainingAmountMinor: 10_000,
    categoryId: CAT_SAUDE_ID,
    categoryName: "Saúde",
    subcategoryId: SUBCAT_FARMACIA_ID,
    subcategoryName: "Farmácias",
    costCenterId: CC_CASA_ID,
    expectedAccountId: ACC_ITAU_ID,
    expectedPaymentMethodId: PM_ITAU_PIX_ID,
    expectedPaymentMethodName: "PIX Itaú",
    lastSettledAccountId: null,
    settledAccountIds: [],
    lastSettledPaymentMethodId: null,
    lastSettledPaymentMethodName: null,
    paymentMethodId: PM_ITAU_PIX_ID,
    paymentMethodName: "PIX Itaú",
    competenceDate: `${MONTH_KEY}-01`,
    dueDate: `${MONTH_KEY}-20`,
    lastSettlementDate: null,
    status: "PENDING",
    effectiveStatus: "PENDING",
    dreEligible: true,
    recurrenceRuleId: null,
    commitmentId: null,
    commitmentInstallmentNo: null,
    annualCycleId: null,
    amountMode: "FIXED",
    indexation: null,
    createdByUserId: USER_ID,
    cancelledAt: null,
    cancellationReason: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function mockBaseWorkspace(
  url: string,
  categoriesOverride: CategoryViewDto[] = CATEGORIES_FIXTURE,
): Response | null {
  if (url.includes("/auth/refresh")) {
    return ok({
      accessToken: "jwt-task015",
      expiresIn: 900,
      activeOrganization: {
        id: ORG_ID,
        name: "Casa Principal",
        slug: "casa-principal",
        baseCurrencyCode: "BRL",
        defaultTimezone: "America/Sao_Paulo",
        committedHorizonMode: "END_OF_MONTH",
        status: "ACTIVE",
        role: "OWNER",
      },
    });
  }
  if (url.includes("/auth/me")) {
    return ok({
      user: {
        id: USER_ID,
        email: "owner@teste.local",
        fullName: "Usuário Principal",
        preferredLocale: "pt-BR",
        preferredTimezone: "America/Sao_Paulo",
        status: "ACTIVE",
        emailVerifiedAt: "2026-01-01T00:00:00.000Z",
      },
      activeOrganization: {
        id: ORG_ID,
        name: "Casa Principal",
        slug: "casa-principal",
        baseCurrencyCode: "BRL",
        defaultTimezone: "America/Sao_Paulo",
        committedHorizonMode: "END_OF_MONTH",
        status: "ACTIVE",
        role: "OWNER",
      },
      organizations: [],
      contextPermissions: {},
    });
  }
  if (url.includes("/contexts?includeArchived=false")) return ok([CONTEXT_MAIN]);
  if (url.includes(`/contexts/${CTX_ID}/accounts`)) return ok([ACCOUNT_ITAU]);
  if (url.includes(`/contexts/${CTX_ID}/categories`)) return ok(categoriesOverride);
  if (url.includes(`/contexts/${CTX_ID}/cost-centers`)) {
    return ok([COST_CENTER_CASA]);
  }
  if (url.includes(`/contexts/${CTX_ID}/annual-cycles`)) return ok([]);
  if (url.includes(`/contexts/${CTX_ID}/reserves`)) return ok([]);
  if (url.includes(`/accounts/${ACC_ITAU_ID}/payment-methods`)) {
    return ok([PM_ITAU_PIX]);
  }
  if (url.includes("/currencies/rates")) return ok([]);
  if (url.includes("/currencies")) {
    return ok([
      {
        code: "BRL",
        name: "Real Brasileiro",
        symbol: "R$",
        decimalPlaces: 2,
        isActive: true,
      },
    ]);
  }
  if (url.includes("/reports/warnings")) return ok([]);
  if (url.includes("/ledger/indexed-divergences")) return ok([]);
  if (url.includes("/attachments")) return ok([]);
  return null;
}

function renderWithProviders(ui: React.ReactNode) {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <RouterProvider>
          <AuthProvider>
            <FinanceWorkspaceProvider>{ui}</FinanceWorkspaceProvider>
          </AuthProvider>
        </RouterProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}

describe("TASK-015 — BUG-01, BUG-02 e FEAT-01 (Subcategorias Não Únicas)", () => {
  it("BUG-02: OverviewPage busca todas as páginas de atrasadas (sem filtro mensal), ordena antes das do mês, não oculta nenhuma atrasada e suporta expandir a vencer", async () => {
    const overdueRequests: URL[] = [];

    const page1Overdue: FinancialEntryDto[] = Array.from({ length: 6 }, (_, i) =>
      makeEntry({
        id: `ov-p1-${i + 1}`,
        description: `Conta Atrasada 0${i + 1}`,
        dueDate: `2025-11-0${i + 1}`,
        competenceDate: "2025-11-01",
        plannedAmountMinor: 5_000,
        remainingAmountMinor: 5_000,
        status: "PENDING",
        effectiveStatus: "OVERDUE",
      }),
    );

    const page2Overdue: FinancialEntryDto[] = [
      ...Array.from({ length: 3 }, (_, i) =>
        makeEntry({
          id: `ov-p2-${i + 7}`,
          description: `Conta Atrasada 0${i + 7}`,
          dueDate: `2025-12-0${i + 1}`,
          competenceDate: "2025-12-01",
          plannedAmountMinor: 5_000,
          remainingAmountMinor: 5_000,
          status: "PENDING",
          effectiveStatus: "OVERDUE",
        }),
      ),
      makeEntry({
        id: "ov-p2-planned",
        description: "Previsão Manual Vencida 10",
        originType: "MANUAL",
        dueDate: "2025-12-09",
        competenceDate: "2025-12-01",
        plannedAmountMinor: 99_000,
        remainingAmountMinor: 99_000,
        status: "PLANNED",
        effectiveStatus: "OVERDUE",
      }),
    ];

    const monthOpenEntries: FinancialEntryDto[] = [
      // Duplicada propositalmente para validar deduplicação por ID
      page1Overdue[0],
      makeEntry({
        id: "up-11",
        description: "Conta A Vencer 11",
        dueDate: `${MONTH_KEY}-25`,
        status: "PENDING",
        effectiveStatus: "PENDING",
      }),
      makeEntry({
        id: "up-12",
        description: "Conta A Vencer 12",
        dueDate: `${MONTH_KEY}-28`,
        status: "PENDING",
        effectiveStatus: "PENDING",
      }),
    ];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes(`/contexts/${CTX_ID}/entries`) && !url.includes("classification-prefill")) {
          const parsed = new URL(url, "http://localhost");
          const statusParam = parsed.searchParams.get("status");
          const page = Number(parsed.searchParams.get("page") ?? "1");

          if (statusParam === "OVERDUE") {
            overdueRequests.push(parsed);
            if (page === 1) {
              return ok(page1Overdue, 200, {
                page: 1,
                pageSize: 100,
                totalItems: 10,
                totalPages: 2,
              });
            }
            return ok(page2Overdue, 200, {
              page: 2,
              pageSize: 100,
              totalItems: 10,
              totalPages: 2,
            });
          }

          return ok(monthOpenEntries, 200, {
            page: 1,
            pageSize: 100,
            totalItems: monthOpenEntries.length,
            totalPages: 1,
          });
        }
        if (url.includes("/reports/planned-vs-actual")) return ok([]);
        if (url.includes("/cards")) return ok([]);
        if (url.includes("/balances-summary")) return ok(null);

        const base = mockBaseWorkspace(url);
        if (base) return base;
        return ok([]);
      }),
    );

    renderWithProviders(<OverviewPage />);

    // Todas as 10 atrasadas (de páginas 1 e 2) devem aparecer imediatamente sem corte .slice(0, 8)
    await screen.findByText("Conta Atrasada 01");
    await screen.findByText("Conta Atrasada 09");
    await screen.findByText("Previsão Manual Vencida 10");

    // Requisições status=OVERDUE não podem enviar filtro from/to do mês e devem usar pageSize=100
    expect(overdueRequests).toHaveLength(2);
    for (const reqUrl of overdueRequests) {
      expect(reqUrl.searchParams.get("from")).toBeNull();
      expect(reqUrl.searchParams.get("to")).toBeNull();
      expect(reqUrl.searchParams.get("pageSize")).toBe("100");
    }

    // Linguagem humana para previsão vencida + badge Atrasado
    expect(screen.getByText("Previsão vencida")).toBeInTheDocument();
    expect(screen.getAllByText("Atrasado").length).toBeGreaterThanOrEqual(10);

    // PD-05 = A: A previsão PLANNED vencida (R$ 990,00) NÃO entra no Saldo Comprometido
    // Apenas as 9 despesas PENDING vencidas (9 * 50,00 = R$ 450,00) + 2 PENDING do mês (2 * 100,00 = R$ 200,00) = R$ 650,00
    expect(screen.getByText(/R\$\s*650,00/)).toBeInTheDocument();

    // Atrasada 01 aparece antes da Atrasada 09 no DOM
    const el1 = screen.getByText("Conta Atrasada 01");
    const el9 = screen.getByText("Conta Atrasada 09");
    expect(
      el1.compareDocumentPosition(el9) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // Itens a vencer do mês (além das 10 atrasadas) têm botão explícito para expandir sem ocultar atrasadas
    expect(screen.queryByText("Conta A Vencer 11")).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: /Ver todas as 12 pendências/i }),
    );
    await screen.findByText("Conta A Vencer 11");
    expect(screen.getByText("Conta A Vencer 12")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Recolher/i }));
    expect(screen.queryByText("Conta A Vencer 11")).not.toBeInTheDocument();
  });

  it("FEAT-01 Categorias: checkbox 'Permitir vários lançamentos no mesmo mês' aparece apenas em subcategorias, envia flag na API e exibe badge 'Vários no mês'", async () => {
    const categoriesState = [...CATEGORIES_FIXTURE];
    let createdPayload: Record<string, unknown> | null = null;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (url.includes(`/contexts/${CTX_ID}/categories`) && method === "POST") {
          const body = JSON.parse(String(init?.body ?? "{}"));
          createdPayload = body;
          const created: CategoryViewDto = {
            id: "19191919-1919-4191-8191-191919191919",
            organizationId: ORG_ID,
            contextId: CTX_ID,
            parentId: body.parentId ?? null,
            name: String(body.name),
            nature: body.nature ?? "EXPENSE",
            dreClassification: body.dreClassification ?? "OPERATIONAL_VARIABLE",
            systemCode: null,
            isActive: true,
            allowMultipleMonthlyEntries: Boolean(body.allowMultipleMonthlyEntries),
            colorToken: body.colorToken ?? null,
            iconName: body.iconName ?? null,
            sortOrder: 3,
            usageCounts: zeroUsage(),
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          };
          categoriesState.push(created);
          return ok(created, 201);
        }

        const base = mockBaseWorkspace(url, categoriesState);
        if (base) return base;
        return ok([]);
      }),
    );

    renderWithProviders(<CategoriesPage />);

    // Subcategoria Farmácias exibe badge "Vários no mês", Plano de Saúde não
    const farmaciaText = await screen.findByText("Farmácias");
    const rowFarmacia = farmaciaText.closest("div[class*='flex']") as HTMLElement | null;
    expect(within(rowFarmacia ?? document.body).getByText("Vários no mês")).toBeInTheDocument();
    expect(screen.getAllByText("Vários no mês")).toHaveLength(1);

    // 1. Abrir criação de Categoria principal -> checkbox NÃO deve existir
    fireEvent.click(screen.getByRole("button", { name: /Nova categoria/i }));
    const rootDialog = await screen.findByRole("dialog");
    expect(
      within(rootDialog).queryByLabelText(/Permitir vários lançamentos no mesmo mês/i),
    ).not.toBeInTheDocument();
    fireEvent.click(within(rootDialog).getByRole("button", { name: /Cancelar/i }));

    // 2. Abrir criação de Subcategoria dentro de Saúde -> checkbox aparece e envia allowMultipleMonthlyEntries: true
    fireEvent.click(
      screen.getByRole("button", { name: /\+ Subcategoria em Saúde/i }),
    );
    const subDialog = await screen.findByRole("dialog");
    const toggle = within(subDialog).getByLabelText(
      /Permitir vários lançamentos no mesmo mês/i,
    ) as HTMLInputElement;
    expect(toggle.checked).toBe(false);

    fireEvent.change(
      within(subDialog).getByLabelText(/^Nome/i),
      { target: { value: "Exames" } },
    );
    fireEvent.click(toggle);
    expect(toggle.checked).toBe(true);

    fireEvent.click(
      within(subDialog).getByRole("button", { name: /^Criar$/i }),
    );

    await waitFor(() => {
      expect(createdPayload).toMatchObject({
        parentId: CAT_SAUDE_ID,
        name: "Exames",
        allowMultipleMonthlyEntries: true,
      });
    });
  });

  it("FEAT-01 QuickEntryDrawer (PD-01, PD-02, PD-03 = A): exibe resumo discreto, permite COMPLEMENT com Valor limpo + referência e isUnplannedExtra", async () => {
    const openForecast = makeEntry({
      id: "open-farmacia-1",
      description: "Saúde · Farmácias",
      plannedAmountMinor: 20_000,
      remainingAmountMinor: 20_000,
      dueDate: `${MONTH_KEY}-22`,
    });
    const createdPayloads: Record<string, unknown>[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (url.includes("/entries/classification-prefill") && method === "GET") {
          const parsed = new URL(url, "http://localhost");
          const subId = parsed.searchParams.get("subcategoryId");
          if (subId === SUBCAT_FARMACIA_ID) {
            const resp: ClassificationPrefillResponse = {
              state: "OPEN_FORECAST",
              competenceMonth: MONTH_KEY,
              allowMultipleMonthlyEntries: true,
              monthActivitySummary: {
                count: 2,
                settledCount: 1,
                openCount: 1,
                totalSettledMinor: 8_550,
                currencyCode: "BRL",
              },
              openPendingEntry: openForecast,
              openPendingCandidates: [openForecast],
              existingActiveEntry: null,
              suggestion: null,
            };
            return ok(resp);
          }
          return ok({
            state: "NONE",
            competenceMonth: MONTH_KEY,
            allowMultipleMonthlyEntries: false,
            monthActivitySummary: null,
            openPendingEntry: null,
            openPendingCandidates: [],
            existingActiveEntry: null,
            suggestion: null,
          } satisfies ClassificationPrefillResponse);
        }

        if (url.includes(`/contexts/${CTX_ID}/entries`) && method === "POST") {
          createdPayloads.push(JSON.parse(String(init?.body ?? "{}")));
          return ok(makeEntry({ id: "created-extra-1" }), 201);
        }

        const base = mockBaseWorkspace(url);
        if (base) return base;
        return ok([]);
      }),
    );

    function Harness() {
      const { openQuickEntry, contexts } = useFinanceWorkspace();
      return (
        <>
          <span>{contexts.length > 0 ? "Workspace Pronto" : "Carregando"}</span>
          <button
            type="button"
            onClick={() => openQuickEntry({ tab: "EXPENSE" })}
          >
            Abrir Novo Lançamento
          </button>
          <QuickEntryDrawer />
        </>
      );
    }

    renderWithProviders(<Harness />);
    await screen.findByText("Workspace Pronto");
    fireEvent.click(screen.getByText("Abrir Novo Lançamento"));

    const subSelect = (await screen.findByLabelText(
      /^Subcategoria/i,
    )) as HTMLSelectElement;
    const amountInput = document.getElementById("qe-amount") as HTMLInputElement;
    const accountSelect = document.getElementById(
      "qe-account",
    ) as HTMLSelectElement;

    fireEvent.change(subSelect, { target: { value: SUBCAT_FARMACIA_ID } });

    // Resumo discreto de atividade do mês sem qualquer bloqueio
    const banner = await screen.findByTestId("multiple-monthly-summary-banner");
    expect(banner).toHaveTextContent(/Você já tem 2 lançamentos neste mês/i);
    expect(banner).toHaveTextContent(/R\$\s*85,50/);
    expect(
      screen.queryByTestId("subcategory-occupied-banner"),
    ).not.toBeInTheDocument();

    // Escolhe "Registrar novo lançamento complementar neste mês"
    const complementRadio = await screen.findByLabelText(
      /Registrar novo lançamento complementar neste mês/i,
    );
    fireEvent.click(complementRadio);

    // PD-03 = A: Conta/Forma permanecem pré-preenchidos, mas Valor é limpo e exibe referência discreta
    await waitFor(() => {
      expect(amountInput.value).toBe("");
      expect(accountSelect.value).toBe(ACC_ITAU_ID);
    });
    expect(screen.getByTestId("last-reference-amount-hint")).toHaveTextContent(
      /200,00/,
    );

    // PD-02 = A / TASK-018 PD-06 = A: Opção "Lançamento extra não previsto" em 1º nível
    const extraCheckboxes = screen.getAllByLabelText(
      /Lançamento extra não previsto/i,
    ) as HTMLInputElement[];
    expect(extraCheckboxes).toHaveLength(1);
    const extraCheckbox = extraCheckboxes[0];
    expect(extraCheckbox.checked).toBe(false);
    expect(
      screen.getByText(/Soma apenas no Realizado, sem aumentar o Previsto do mês\./i),
    ).toBeInTheDocument();
    fireEvent.click(extraCheckbox);

    // Usuário digita valor R$ 42,90 e salva
    fireEvent.change(amountInput, { target: { value: "42,90" } });
    fireEvent.click(
      screen.getByRole("button", { name: /Salvar e Pagar/i }),
    );

    await waitFor(() => {
      expect(createdPayloads).toHaveLength(1);
    });
    expect(createdPayloads[0]).toMatchObject({
      subcategoryId: SUBCAT_FARMACIA_ID,
      plannedAmountMinor: 0,
      isUnplannedExtra: true,
      immediateSettlement: {
        accountId: ACC_ITAU_ID,
        settledAmountMinor: 4_290,
      },
    });
  });

  it("FEAT-01 QuickEntryDrawer HISTORY_SUGGESTION em subcategoria múltipla mantém Valor limpo (PD-03 = A) com Conta pré-preenchida e referência do último valor", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (url.includes("/entries/classification-prefill") && method === "GET") {
          const parsed = new URL(url, "http://localhost");
          if (parsed.searchParams.get("subcategoryId") === SUBCAT_FARMACIA_ID) {
            const resp: ClassificationPrefillResponse = {
              state: "HISTORY_SUGGESTION",
              competenceMonth: MONTH_KEY,
              allowMultipleMonthlyEntries: true,
              monthActivitySummary: {
                count: 1,
                settledCount: 1,
                openCount: 0,
                totalSettledMinor: 9_850,
                currencyCode: "BRL",
              },
              openPendingEntry: null,
              openPendingCandidates: [],
              existingActiveEntry: null,
              suggestion: {
                source: "LAST_ENTRY",
                sourceLabel: "Último lançamento",
                referenceYearMonth: MONTH_KEY,
                suggestedAmountMinor: 9_850,
                currencyCode: "BRL",
                dueDate: TODAY,
                expectedAccountId: ACC_ITAU_ID,
                expectedAccountName: "Itaú Conta",
                expectedPaymentMethodId: PM_ITAU_PIX_ID,
                expectedPaymentMethodName: "PIX Itaú",
                costCenterId: CC_CASA_ID,
                notes: null,
                amountMode: "FIXED",
                indexation: null,
                recurrenceRuleId: null,
              },
            };
            return ok(resp);
          }
        }

        const base = mockBaseWorkspace(url);
        if (base) return base;
        return ok([]);
      }),
    );

    function Harness() {
      const { openQuickEntry, contexts } = useFinanceWorkspace();
      return (
        <>
          <span>{contexts.length > 0 ? "Workspace Pronto" : "Carregando"}</span>
          <button
            type="button"
            onClick={() => openQuickEntry({ tab: "EXPENSE" })}
          >
            Abrir Novo Lançamento
          </button>
          <QuickEntryDrawer />
        </>
      );
    }

    renderWithProviders(<Harness />);
    await screen.findByText("Workspace Pronto");
    fireEvent.click(screen.getByText("Abrir Novo Lançamento"));

    const subSelect = (await screen.findByLabelText(
      /^Subcategoria/i,
    )) as HTMLSelectElement;
    const amountInput = document.getElementById("qe-amount") as HTMLInputElement;
    const accountSelect = document.getElementById(
      "qe-account",
    ) as HTMLSelectElement;

    fireEvent.change(subSelect, { target: { value: SUBCAT_FARMACIA_ID } });

    await screen.findByTestId("multiple-monthly-summary-banner");
    await waitFor(() => {
      expect(accountSelect.value).toBe(ACC_ITAU_ID);
    });
    // Valor permanece limpo para digitação e referência do último valor aparece abaixo
    expect(amountInput.value).toBe("");
    expect(screen.getByTestId("last-reference-amount-hint")).toHaveTextContent(
      /98,50/,
    );
  });

  it("FEAT-01 (PD-04 = A) e BUG-01 UX Preventiva: RecurrenceRuleDrawer libera semanal para subcategoria múltipla, avisa se Data inicial > Dia de vencimento e mostra geradas no feedback", async () => {
    let createdRecurrencePayload: Record<string, unknown> | null = null;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (url.includes(`/contexts/${CTX_ID}/recurrences`) && method === "POST") {
          createdRecurrencePayload = JSON.parse(String(init?.body ?? "{}"));
          return ok({ id: RULE_ID, ...createdRecurrencePayload }, 201);
        }
        if (url.includes(`/recurrences/${RULE_ID}`) && method === "PATCH") {
          return ok({
            rule: {
              id: RULE_ID,
              organizationId: ORG_ID,
              contextId: CTX_ID,
            },
            updatedCount: 2,
            skippedManualOverridesCount: 0,
            generatedCount: 1,
            skippedConflictCount: 0,
          });
        }
        if (url.includes(`/recurrences/${RULE_ID}/detail`)) {
          return ok({ hasSettledOccurrences: false, openOccurrencesCount: 2 });
        }

        const base = mockBaseWorkspace(url);
        if (base) return base;
        return ok([]);
      }),
    );

    const onSuccess = vi.fn();

    const wrapProviders = (ui: React.ReactNode) => (
      <ThemeProvider>
        <ToastProvider>
          <RouterProvider>
            <AuthProvider>
              <FinanceWorkspaceProvider>{ui}</FinanceWorkspaceProvider>
            </AuthProvider>
          </RouterProvider>
        </ToastProvider>
      </ThemeProvider>
    );

    // 1. Subcategoria múltipla libera frequência WEEKLY e aviso BUG-01 funciona sem sobrescrever nominalDay
    const { rerender } = render(
      wrapProviders(
        <RecurrenceRuleDrawer
          open
          context={CONTEXT_MAIN}
          categories={CATEGORIES_FIXTURE as CategoryDto[]}
          accounts={[ACCOUNT_ITAU]}
          editingRule={null}
          onClose={vi.fn()}
          onSuccess={onSuccess}
        />,
      ),
    );

    const freqSelect = (await screen.findByLabelText(
      /Frequência/i,
    )) as HTMLSelectElement;
    const startInput = document.getElementById("rec-start") as HTMLInputElement;
    const nomDayInput = document.getElementById(
      "rec-nom-day",
    ) as HTMLInputElement;

    // Simula Data inicial dia 20 e Dia de vencimento dia 10 -> aviso preventivo BUG-01
    fireEvent.change(nomDayInput, { target: { value: "10" } });
    fireEvent.change(startInput, { target: { value: "2026-06-20" } });
    expect(nomDayInput.value).toBe("10");

    const bug01Warn = await screen.findByTestId(
      "start-date-after-nominal-day-warning",
    );
    expect(bug01Warn).toHaveTextContent(/07\/2026/);

    // Botão de ajuste corrige Data inicial para 01/06/2026 preservando nominalDay = 10
    fireEvent.click(
      within(bug01Warn).getByRole("button", {
        name: new RegExp(`Ajustar início para ${formatCivilDateBR("2026-06-01")}`),
      }),
    );
    expect(startInput.value).toBe("2026-06-01");
    expect(nomDayInput.value).toBe("10");
    expect(
      screen.queryByTestId("start-date-after-nominal-day-warning"),
    ).not.toBeInTheDocument();

    // Seleciona Subcategoria múltipla "Farmácias" + Frequência Semanal (WEEKLY) -> SEM conflito!
    const subSelect = screen.getByLabelText(
      /^Subcategoria/i,
    ) as HTMLSelectElement;
    fireEvent.change(subSelect, { target: { value: SUBCAT_FARMACIA_ID } });
    fireEvent.change(freqSelect, { target: { value: "WEEKLY" } });

    expect(
      screen.queryByText(/conflita com a regra de 1 lançamento mensal por subcategoria/i),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/Subcategoria múltipla/i)).toBeInTheDocument();

    const amountInput = document.getElementById("rec-amount") as HTMLInputElement;
    fireEvent.change(amountInput, { target: { value: "120,00" } });
    fireEvent.click(screen.getByRole("button", { name: /Salvar recorrência/i }));

    await waitFor(() => {
      expect(createdRecurrencePayload).toMatchObject({
        frequency: "WEEKLY",
        subcategoryId: SUBCAT_FARMACIA_ID,
        defaultAmountMinor: 12_000,
      });
    });

    // 2. Edição de recorrência informa novas ocorrências geradas (UpdateRecurrenceResponse)
    const editingRule: RecurrenceRuleDto = {
      id: RULE_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      description: "Saúde · Plano de Saúde",
      entryKind: "EXPENSE",
      accountNature: "FIXED_CONTRACT",
      defaultAmountMinor: 35_000,
      amountMode: "FIXED",
      indexation: null,
      currencyCode: "BRL",
      frequency: "MONTHLY",
      customIntervalUnit: null,
      customIntervalValue: null,
      nominalDay: 10,
      semiMonthlySecondDay: null,
      weekday: null,
      shortMonthPolicy: "LAST_CALENDAR_DAY",
      weekendPolicy: "KEEP",
      startDate: "2026-06-20",
      endDate: null,
      pausedAt: null,
      endedAt: null,
      deviationDismissedUntil: null,
      status: "ACTIVE",
      expectedAccountId: ACC_ITAU_ID,
      expectedPaymentMethodId: PM_ITAU_PIX_ID,
      categoryId: CAT_SAUDE_ID,
      subcategoryId: SUBCAT_PLANO_ID,
      notes: null,
      createdByUserId: USER_ID,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    rerender(
      wrapProviders(
        <RecurrenceRuleDrawer
          open
          context={CONTEXT_MAIN}
          categories={CATEGORIES_FIXTURE as CategoryDto[]}
          accounts={[ACCOUNT_ITAU]}
          editingRule={editingRule}
          onClose={vi.fn()}
          onSuccess={onSuccess}
        />,
      ),
    );

    await screen.findByTestId("start-date-after-nominal-day-warning");
    fireEvent.change(document.getElementById("rec-start") as HTMLInputElement, {
      target: { value: "2026-06-01" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Salvar alterações na série/i }),
    );

    await screen.findByText(/1 nova\(s\) ocorrência\(s\) gerada\(s\)/i);
  });

  it("BUG-02 Cenário 04 & 05: OverviewPage exibe despesa e receita atrasadas de meses anteriores com Pagar/Receber e LedgerPage exibe PLANNED vencida no filtro Atrasado", async () => {
    const overdueExpense = makeEntry({
      id: "ov-exp-aluguel",
      entryKind: "EXPENSE",
      description: "Moradia · Aluguel",
      categoryName: "Moradia",
      subcategoryName: "Aluguel",
      dueDate: "2025-11-10",
      competenceDate: "2025-11-01",
      plannedAmountMinor: 180_000,
      remainingAmountMinor: 180_000,
      status: "PENDING",
      effectiveStatus: "OVERDUE",
    });

    const overdueIncome = makeEntry({
      id: "ov-inc-consultoria",
      entryKind: "INCOME",
      description: "Receitas · Consultoria",
      categoryName: "Receitas",
      subcategoryName: "Consultoria",
      dueDate: "2025-11-25",
      competenceDate: "2025-11-01",
      plannedAmountMinor: 90_000,
      remainingAmountMinor: 90_000,
      status: "PENDING",
      effectiveStatus: "OVERDUE",
    });

    const plannedOverdue = makeEntry({
      id: "ov-planned-mesada",
      entryKind: "EXPENSE",
      description: "Despesas Pessoais · Mesada",
      categoryName: "Despesas Pessoais",
      subcategoryName: "Mesada",
      dueDate: "2025-12-01",
      competenceDate: "2025-12-01",
      plannedAmountMinor: 50_000,
      remainingAmountMinor: 50_000,
      status: "PLANNED",
      effectiveStatus: "OVERDUE",
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes(`/contexts/${CTX_ID}/entries`) && !url.includes("classification-prefill")) {
          const parsed = new URL(url, "http://localhost");
          const statusParam = parsed.searchParams.get("status");
          if (statusParam === "OVERDUE") {
            return ok([overdueExpense, overdueIncome, plannedOverdue]);
          }
          if (parsed.searchParams.get("from")) {
            return ok([]);
          }
          return ok([overdueExpense, overdueIncome, plannedOverdue]);
        }
        if (url.includes("/reports/planned-vs-actual")) return ok([]);
        if (url.includes("/cards")) return ok([]);
        if (url.includes("/balances-summary")) return ok(null);

        const base = mockBaseWorkspace(url);
        if (base) return base;
        return ok([]);
      }),
    );

    const { unmount } = renderWithProviders(<OverviewPage />);

    await screen.findByText("Moradia · Aluguel");
    expect(screen.getByText("Receitas · Consultoria")).toBeInTheDocument();
    expect(screen.getByText("Venc. 10/11/2025")).toBeInTheDocument();
    expect(screen.getByText("Venc. 25/11/2025")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Receber$/i })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Pagar$/i }).length).toBeGreaterThanOrEqual(2);
    // Saldo Comprometido = apenas Despesa PENDING (R$ 1.800,00), sem Receita e sem PLANNED manual
    expect(screen.getAllByText(/R\$\s*1\.800,00/).length).toBeGreaterThanOrEqual(2);

    unmount();

    // LedgerPage filtrando por "Atrasado" exibe a previsão PLANNED vencida com selo "Atrasado"
    renderWithProviders(<LedgerPage />);
    const statusFilter = await screen.findByLabelText(/Situação/i);
    fireEvent.change(statusFilter, { target: { value: "OVERDUE" } });

    expect((await screen.findAllByText("Despesas Pessoais · Mesada")).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Atrasado").length).toBeGreaterThanOrEqual(1);
  });

  it("FEAT-01 Cenário 09 & BUG-02 Cenário 05: QuickEntryDrawer exibe marcador Vencida na previsão atrasada e cria lançamento complementar normal (não extra) mantendo previsão intacta", async () => {
    const overdueOpenForecast = makeEntry({
      id: "open-supermercado-overdue",
      description: "Saúde · Farmácias",
      plannedAmountMinor: 60_000,
      remainingAmountMinor: 60_000,
      dueDate: "2025-11-10",
      competenceDate: `${MONTH_KEY}-01`,
      status: "PLANNED",
      effectiveStatus: "OVERDUE",
    });
    const createdPayloads: Record<string, unknown>[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (url.includes("/entries/classification-prefill") && method === "GET") {
          const parsed = new URL(url, "http://localhost");
          if (parsed.searchParams.get("subcategoryId") === SUBCAT_FARMACIA_ID) {
            const resp: ClassificationPrefillResponse = {
              state: "OPEN_FORECAST",
              competenceMonth: MONTH_KEY,
              allowMultipleMonthlyEntries: true,
              monthActivitySummary: {
                count: 1,
                settledCount: 0,
                openCount: 1,
                totalSettledMinor: 0,
                currencyCode: "BRL",
              },
              openPendingEntry: overdueOpenForecast,
              openPendingCandidates: [overdueOpenForecast],
              existingActiveEntry: null,
              suggestion: null,
            };
            return ok(resp);
          }
        }

        if (url.includes(`/contexts/${CTX_ID}/entries`) && method === "POST") {
          createdPayloads.push(JSON.parse(String(init?.body ?? "{}")));
          return ok(makeEntry({ id: "created-complement-normal" }), 201);
        }

        const base = mockBaseWorkspace(url);
        if (base) return base;
        return ok([]);
      }),
    );

    function Harness() {
      const { openQuickEntry, contexts } = useFinanceWorkspace();
      return (
        <>
          <span>{contexts.length > 0 ? "Workspace Pronto" : "Carregando"}</span>
          <button
            type="button"
            onClick={() => openQuickEntry({ tab: "EXPENSE" })}
          >
            Abrir Novo Lançamento
          </button>
          <QuickEntryDrawer />
        </>
      );
    }

    renderWithProviders(<Harness />);
    await screen.findByText("Workspace Pronto");
    fireEvent.click(screen.getByText("Abrir Novo Lançamento"));

    const subSelect = (await screen.findByLabelText(
      /^Subcategoria/i,
    )) as HTMLSelectElement;
    fireEvent.change(subSelect, { target: { value: SUBCAT_FARMACIA_ID } });

    // Cenário 05: Previsão vencida exibe marcador "Vencida"
    await screen.findByText("Vencida");

    // Cenário 09 (PD-02 = A): Escolhe complementar NORMAL (sem marcar "Lançamento extra não previsto")
    fireEvent.click(
      screen.getByLabelText(/Registrar novo lançamento complementar neste mês/i),
    );
    const amountInput = document.getElementById("qe-amount") as HTMLInputElement;
    fireEvent.change(amountInput, { target: { value: "95,00" } });
    fireEvent.click(
      screen.getByRole("button", { name: /Salvar e Pagar/i }),
    );

    await waitFor(() => {
      expect(createdPayloads).toHaveLength(1);
    });
    expect(createdPayloads[0]).toMatchObject({
      subcategoryId: SUBCAT_FARMACIA_ID,
      plannedAmountMinor: 9_500,
      immediateSettlement: {
        accountId: ACC_ITAU_ID,
        settledAmountMinor: 9_500,
      },
    });
    expect(createdPayloads[0].isUnplannedExtra).toBeUndefined();
    expect(createdPayloads[0].matchPendingEntryId).toBeUndefined();
  });

  it("FEAT-01 Cenário 07 & 11: CategoriesPage edita subcategoria (true -> false) e exibe erro inline se backend bloquear reversão sem fechar o drawer", async () => {
    const categoriesState = [...CATEGORIES_FIXTURE];
    let patchCount = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (url.includes(`/categories/${SUBCAT_FARMACIA_ID}`) && method === "PATCH") {
          patchCount += 1;
          if (patchCount === 1) {
            return new Response(
              JSON.stringify({
                error: {
                  code: "SUBCATEGORY_RECURRENCE_CONFLICT",
                  message: "Existe uma regra semanal ativa nesta subcategoria.",
                },
                meta: { requestId: "req_err" },
              }),
              { status: 422, headers: { "Content-Type": "application/json" } },
            );
          }
          categoriesState[1] = {
            ...categoriesState[1],
            allowMultipleMonthlyEntries: false,
          };
          return ok(categoriesState[1], 200);
        }

        const base = mockBaseWorkspace(url, categoriesState);
        if (base) return base;
        return ok([]);
      }),
    );

    renderWithProviders(<CategoriesPage />);
    await screen.findByText("Farmácias");
    const editBtn = screen.getByRole("button", { name: /Editar Farmácias/i });
    fireEvent.click(editBtn);

    const dialog = await screen.findByRole("dialog");
    const toggle = within(dialog).getByLabelText(
      /Permitir vários lançamentos no mesmo mês/i,
    ) as HTMLInputElement;
    expect(toggle.checked).toBe(true);

    // Desmarca e tenta salvar -> 422 mantém drawer aberto com mensagem amigável
    fireEvent.click(toggle);
    expect(toggle.checked).toBe(false);
    fireEvent.click(within(dialog).getByRole("button", { name: /Salvar alterações/i }));

    await within(dialog).findByRole("alert");
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    // Segunda tentativa bem-sucedida fecha o drawer e remove o badge "Vários no mês"
    fireEvent.click(within(dialog).getByRole("button", { name: /Salvar alterações/i }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(screen.queryByText("Vários no mês")).not.toBeInTheDocument();
  });

  it("MÉDIO-01 / PD-03=A: QuickEntryDrawer no modo 'Ainda vou pagar' em subcategoria não única com OPEN_FORECAST mantém Valor e vencimento limpos com referência discreta", async () => {
    const distinctDueDate = TODAY.endsWith("-27")
      ? `${MONTH_KEY}-24`
      : `${MONTH_KEY}-27`;
    const openForecast = makeEntry({
      id: "open-farmacia-medio01",
      description: "Saúde · Farmácias",
      plannedAmountMinor: 60_000,
      remainingAmountMinor: 60_000,
      dueDate: distinctDueDate,
      notes: "Previsão aberta anterior",
    });
    const createdPayloads: Record<string, unknown>[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (url.includes("/entries/classification-prefill") && method === "GET") {
          const parsed = new URL(url, "http://localhost");
          if (parsed.searchParams.get("subcategoryId") === SUBCAT_FARMACIA_ID) {
            const resp: ClassificationPrefillResponse = {
              state: "OPEN_FORECAST",
              competenceMonth: MONTH_KEY,
              allowMultipleMonthlyEntries: true,
              monthActivitySummary: {
                count: 1,
                settledCount: 0,
                openCount: 1,
                totalSettledMinor: 0,
                currencyCode: "BRL",
              },
              openPendingEntry: openForecast,
              openPendingCandidates: [openForecast],
              existingActiveEntry: null,
              suggestion: null,
            };
            return ok(resp);
          }
          return ok({
            state: "NONE",
            competenceMonth: MONTH_KEY,
            allowMultipleMonthlyEntries: false,
            monthActivitySummary: null,
            openPendingEntry: null,
            openPendingCandidates: [],
            existingActiveEntry: null,
            suggestion: null,
          } satisfies ClassificationPrefillResponse);
        }

        if (url.includes(`/contexts/${CTX_ID}/entries`) && method === "POST") {
          createdPayloads.push(JSON.parse(String(init?.body ?? "{}")));
          return ok(makeEntry({ id: "created-forecast-2" }), 201);
        }

        const base = mockBaseWorkspace(url);
        if (base) return base;
        return ok([]);
      }),
    );

    function Harness() {
      const { openQuickEntry, contexts } = useFinanceWorkspace();
      return (
        <>
          <span>{contexts.length > 0 ? "Workspace Pronto" : "Carregando"}</span>
          <button
            type="button"
            onClick={() => openQuickEntry({ tab: "EXPENSE" })}
          >
            Abrir Novo Lançamento
          </button>
          <QuickEntryDrawer />
        </>
      );
    }

    renderWithProviders(<Harness />);
    await screen.findByText("Workspace Pronto");
    fireEvent.click(screen.getByText("Abrir Novo Lançamento"));

    const subSelect = (await screen.findByLabelText(
      /^Subcategoria/i,
    )) as HTMLSelectElement;
    const amountInput = document.getElementById("qe-amount") as HTMLInputElement;
    const accountSelect = document.getElementById(
      "qe-account",
    ) as HTMLSelectElement;
    const actionDateInput = document.getElementById(
      "qe-action-date",
    ) as HTMLInputElement;

    // 1. Cenário A: seleciona subcategoria múltipla em "Sim, já paguei" (preenche para baixa) e alterna para "Ainda vou pagar"
    fireEvent.change(subSelect, { target: { value: SUBCAT_FARMACIA_ID } });
    await waitFor(() => {
      expect(amountInput.value).toBe("600,00");
      expect(accountSelect.value).toBe(ACC_ITAU_ID);
    });

    fireEvent.click(screen.getByRole("button", { name: /Ainda vou pagar/i }));
    await waitFor(() => {
      expect(amountInput.value).toBe("");
    });
    expect(actionDateInput.value).toBe(TODAY);
    expect(accountSelect.value).toBe(ACC_ITAU_ID);
    expect(screen.getByTestId("last-reference-amount-hint")).toHaveTextContent(
      /600,00/,
    );

    // 2. Cenário B: troca subcategoria e volta para Farmácias JÁ no modo "Ainda vou pagar" (RF-141.3 Caso B)
    fireEvent.change(subSelect, { target: { value: "" } });
    await waitFor(() => {
      expect(screen.queryByTestId("multiple-monthly-summary-banner")).toBeNull();
    });
    fireEvent.change(subSelect, { target: { value: SUBCAT_FARMACIA_ID } });

    await screen.findByTestId("multiple-monthly-summary-banner");
    await waitFor(() => {
      expect(accountSelect.value).toBe(ACC_ITAU_ID);
    });
    expect(amountInput.value).toBe("");
    expect(actionDateInput.value).toBe(TODAY);
    expect(screen.getByTestId("last-reference-amount-hint")).toHaveTextContent(
      /600,00/,
    );

    // Digita novo valor previsto (R$ 150,00) e salva nova previsão complementar sem matchPendingEntryId
    fireEvent.change(amountInput, { target: { value: "150,00" } });
    fireEvent.click(
      screen.getByRole("button", { name: /Salvar Lançamento/i }),
    );

    await waitFor(() => {
      expect(createdPayloads).toHaveLength(1);
    });
    expect(createdPayloads[0]).toMatchObject({
      subcategoryId: SUBCAT_FARMACIA_ID,
      plannedAmountMinor: 15_000,
    });
    expect(createdPayloads[0]).not.toHaveProperty("matchPendingEntryId");
    expect(createdPayloads[0]).not.toHaveProperty("immediateSettlement");
  });
});

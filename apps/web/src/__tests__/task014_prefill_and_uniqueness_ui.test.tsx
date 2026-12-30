import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type {
  CategoryDto,
  CostCenterDto,
  FinancialAccountDto,
  FinancialContextDto,
  FinancialEntryDto,
} from "@finance/contracts";
import { AuthProvider } from "@/app/providers/AuthProvider.tsx";
import {
  FinanceWorkspaceProvider,
  useFinanceWorkspace,
} from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { ThemeProvider } from "@/app/providers/ThemeProvider.tsx";
import { ToastProvider } from "@/app/providers/ToastProvider.tsx";
import { RouterProvider } from "@/app/router.tsx";
import { QuickEntryDrawer } from "@/features/ledger/QuickEntryDrawer.tsx";
import { CommitmentDrawer } from "@/features/planning/CommitmentDrawer.tsx";
import { RecurrenceRuleDrawer } from "@/features/planning/RecurrenceRuleDrawer.tsx";
import type {
  AccountPaymentMethodDto,
  ClassificationPrefillResponse,
} from "@/shared/api/services.ts";
import { HELP_CATALOG } from "@/shared/help/helpCatalog.ts";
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

const ACC_NUBANK_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const ACC_ITAU_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const PM_NUBANK_PIX_ID = "10101010-1010-4010-8010-101010101010";
const PM_ITAU_BOLETO_ID = "20202020-2020-4020-8020-202020202020";

const CAT_MORADIA_ID = "11111111-1111-4111-8111-111111111111";
const SUBCAT_ENERGIA_ID = "12121212-1212-4121-8121-121212121212";
const SUBCAT_ALUGUEL_ID = "13131313-1313-4131-8131-131313131313";
const CAT_ALIMENTACAO_ID = "14141414-1414-4141-8141-141414141444";
const SUBCAT_MERCADO_ID = "15151515-1515-4151-8151-151515151515";
const CAT_ASSINATURAS_ID = "16161616-1616-4161-8161-161616161616";
const SUBCAT_STREAMING_ID = "17171717-1717-4171-8171-171717171717";

const CC_CASA_ID = "30303030-3030-4030-8030-303030303030";
const ENTRY_OPEN_ID = "40404040-4040-4040-8040-404040404040";
const ENTRY_SETTLED_ID = "50505050-5050-4050-8050-505050505050";
const RULE_ID = "60606060-6060-4060-8060-606060606060";

const TODAY = todayCivilDate("America/Sao_Paulo");
const MONTH_KEY = TODAY.slice(0, 7);
const DISTINCT_DUE_DATE = TODAY.endsWith("-22")
  ? `${MONTH_KEY}-24`
  : `${MONTH_KEY}-22`;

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
      meta: { requestId: "req_task014_ui", warnings: [] },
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

const ACCOUNT_NUBANK: FinancialAccountDto = {
  id: ACC_NUBANK_ID,
  organizationId: ORG_ID,
  contextId: CTX_ID,
  name: "Nubank Conta",
  institution: "Nubank",
  accountType: "CHECKING",
  currencyCode: "BRL",
  initialBalanceMinor: 100_000,
  initialBalanceDate: "2026-01-01",
  derivedCurrentBalanceMinor: 320_000,
  isLiquid: true,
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

const PM_NUBANK_PIX: AccountPaymentMethodDto = {
  id: PM_NUBANK_PIX_ID,
  organizationId: ORG_ID,
  contextId: CTX_ID,
  accountId: ACC_NUBANK_ID,
  name: "PIX Nubank",
  methodKind: "PIX",
  isDefault: true,
  isActive: true,
  sortOrder: 1,
  usageCount: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const PM_ITAU_BOLETO: AccountPaymentMethodDto = {
  id: PM_ITAU_BOLETO_ID,
  organizationId: ORG_ID,
  contextId: CTX_ID,
  accountId: ACC_ITAU_ID,
  name: "Boleto Bancário Itaú",
  methodKind: "BOLETO",
  isDefault: false,
  isActive: true,
  sortOrder: 2,
  usageCount: 4,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const PM_ITAU_PIX: AccountPaymentMethodDto = {
  id: "21212121-2121-4121-8121-212121212121",
  organizationId: ORG_ID,
  contextId: CTX_ID,
  accountId: ACC_ITAU_ID,
  name: "PIX Itaú",
  methodKind: "PIX",
  isDefault: true,
  isActive: true,
  sortOrder: 1,
  usageCount: 2,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const CATEGORIES_FIXTURE: CategoryDto[] = [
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
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: SUBCAT_ENERGIA_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    parentId: CAT_MORADIA_ID,
    name: "Energia Elétrica",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_FIXED",
    systemCode: null,
    isActive: true,
    allowMultipleMonthlyEntries: false,
    colorToken: "amber",
    iconName: "zap",
    sortOrder: 1,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: SUBCAT_ALUGUEL_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    parentId: CAT_MORADIA_ID,
    name: "Aluguel",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_FIXED",
    systemCode: null,
    isActive: true,
    allowMultipleMonthlyEntries: false,
    colorToken: "teal",
    iconName: "home",
    sortOrder: 2,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: CAT_ALIMENTACAO_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    parentId: null,
    name: "Alimentação",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_VARIABLE",
    systemCode: null,
    isActive: true,
    allowMultipleMonthlyEntries: false,
    colorToken: "emerald",
    iconName: "utensils",
    sortOrder: 2,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: SUBCAT_MERCADO_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    parentId: CAT_ALIMENTACAO_ID,
    name: "Supermercado",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_VARIABLE",
    systemCode: null,
    isActive: true,
    allowMultipleMonthlyEntries: false,
    colorToken: "emerald",
    iconName: "shopping-bag",
    sortOrder: 1,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: CAT_ASSINATURAS_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    parentId: null,
    name: "Assinaturas",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_FIXED",
    systemCode: null,
    isActive: true,
    allowMultipleMonthlyEntries: false,
    colorToken: "slate",
    iconName: "gamepad-2",
    sortOrder: 3,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: SUBCAT_STREAMING_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    parentId: CAT_ASSINATURAS_ID,
    name: "Streaming",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_FIXED",
    systemCode: null,
    isActive: true,
    allowMultipleMonthlyEntries: false,
    colorToken: "slate",
    iconName: "gamepad-2",
    sortOrder: 1,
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

function makeEntry(overrides: Partial<FinancialEntryDto> = {}): FinancialEntryDto {
  return {
    id: ENTRY_OPEN_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    entryKind: "EXPENSE",
    originType: "RECURRENCE",
    description: "Moradia · Energia Elétrica",
    isDescriptionAutoDerived: true,
    notes: "Conta mensal Copel",
    currencyCode: "BRL",
    plannedAmountMinor: 32_500,
    settledAmountMinor: 0,
    remainingAmountMinor: 32_500,
    categoryId: CAT_MORADIA_ID,
    categoryName: "Moradia",
    subcategoryId: SUBCAT_ENERGIA_ID,
    subcategoryName: "Energia Elétrica",
    costCenterId: CC_CASA_ID,
    expectedAccountId: ACC_ITAU_ID,
    expectedPaymentMethodId: PM_ITAU_BOLETO_ID,
    expectedPaymentMethodName: "Boleto Bancário Itaú",
    lastSettledAccountId: null,
    settledAccountIds: [],
    lastSettledPaymentMethodId: null,
    lastSettledPaymentMethodName: null,
    paymentMethodId: PM_ITAU_BOLETO_ID,
    paymentMethodName: "Boleto Bancário Itaú",
    competenceDate: `${MONTH_KEY}-01`,
    dueDate: DISTINCT_DUE_DATE,
    lastSettlementDate: null,
    status: "PENDING",
    effectiveStatus: "PENDING",
    dreEligible: true,
    recurrenceRuleId: RULE_ID,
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

function emptyPrefill(monthKey = MONTH_KEY): ClassificationPrefillResponse {
  return {
    state: "NONE",
    competenceMonth: monthKey,
    openPendingEntry: null,
    openPendingCandidates: [],
    existingActiveEntry: null,
    suggestion: null,
  };
}

function mockBaseWorkspace(url: string): Response | null {
  if (url.includes("/auth/refresh")) {
    return ok({
      accessToken: "jwt-task014",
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
  if (url.includes(`/contexts/${CTX_ID}/accounts`)) {
    return ok([ACCOUNT_NUBANK, ACCOUNT_ITAU]);
  }
  if (url.includes(`/contexts/${CTX_ID}/categories`)) return ok(CATEGORIES_FIXTURE);
  if (url.includes(`/contexts/${CTX_ID}/cost-centers`)) return ok([COST_CENTER_CASA]);
  if (url.includes(`/contexts/${CTX_ID}/annual-cycles`)) return ok([]);
  if (url.includes(`/contexts/${CTX_ID}/reserves`)) return ok([]);
  if (url.includes(`/accounts/${ACC_NUBANK_ID}/payment-methods`)) {
    return ok([PM_NUBANK_PIX]);
  }
  if (url.includes(`/accounts/${ACC_ITAU_ID}/payment-methods`)) {
    return ok([PM_ITAU_PIX, PM_ITAU_BOLETO]);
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

function renderQuickEntryHarness() {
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

  return render(
    <ThemeProvider>
      <ToastProvider>
        <RouterProvider>
          <AuthProvider>
            <FinanceWorkspaceProvider>
              <Harness />
            </FinanceWorkspaceProvider>
          </AuthProvider>
        </RouterProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}

describe("TASK-014 — Auto-preenchimento por Classificação e Unicidade Mensal por Subcategoria", () => {
  it("Ordem Top-Down + Caso A (OPEN_FORECAST): preenche campos, mantém Hoje no pagamento com 'Usar vencimento', protege edição manual, oculta extra em subcategoria e envia baixa", async () => {
    const openEntry = makeEntry();
    const createdPayloads: Array<Record<string, unknown>> = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();

        if (url.includes("/entries/classification-prefill") && method === "GET") {
          const parsed = new URL(url, "http://localhost");
          const catId = parsed.searchParams.get("categoryId");
          const subId = parsed.searchParams.get("subcategoryId");
          if (catId === CAT_MORADIA_ID && subId === SUBCAT_ENERGIA_ID) {
            const resp: ClassificationPrefillResponse = {
              state: "OPEN_FORECAST",
              competenceMonth: MONTH_KEY,
              openPendingEntry: openEntry,
              openPendingCandidates: [openEntry],
              existingActiveEntry: null,
              suggestion: null,
            };
            return ok(resp);
          }
          return ok(emptyPrefill());
        }

        if (url.includes(`/contexts/${CTX_ID}/entries`) && method === "POST") {
          createdPayloads.push(JSON.parse(String(init?.body ?? "{}")));
          return ok({ ...openEntry, status: "SETTLED", effectiveStatus: "SETTLED" });
        }

        const base = mockBaseWorkspace(url);
        if (base) return base;
        return ok([]);
      }),
    );

    renderQuickEntryHarness();
    await screen.findByText("Workspace Pronto");
    fireEvent.click(screen.getByText("Abrir Novo Lançamento"));

    const catSelect = await screen.findByLabelText(/^Categoria/i) as HTMLSelectElement;
    const subSelect = screen.getByLabelText(/^Subcategoria/i) as HTMLSelectElement;
    const accountSelect = screen.getByLabelText(/Conta \/ Banco/i) as HTMLSelectElement;
    const amountInput = document.getElementById("qe-amount") as HTMLInputElement;

    // 1. Ordem Top-Down garantida no DOM: Categoria antes de Conta e de Valor
    expect(
      catSelect.compareDocumentPosition(accountSelect) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      accountSelect.compareDocumentPosition(amountInput) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // Seleciona Subcategoria Energia Elétrica (OPEN_FORECAST)
    fireEvent.change(subSelect, { target: { value: SUBCAT_ENERGIA_ID } });

    const matchCard = await screen.findByTestId("pending-match-card");
    expect(matchCard).toHaveTextContent(/325,00/);
    // PD-02: oculta opção "É um lançamento extra" quando há subcategoria selecionada
    expect(
      screen.queryByText(/É um lançamento extra/i),
    ).not.toBeInTheDocument();

    // Auto-preenchimento de Valor, Conta, Forma de pagamento, Centro de custo e Observações
    await waitFor(() => {
      expect(amountInput.value).toBe("325,00");
      expect(accountSelect.value).toBe(ACC_ITAU_ID);
    });
    const pmSelect = document.getElementById("qe-payment-method") as HTMLSelectElement;
    await waitFor(() => {
      expect(pmSelect.value).toBe(PM_ITAU_BOLETO_ID);
    });

    // Expansão Mais opções: verifica observações e estado desabilitado transparente em 1º nível (PD-07 = A)
    fireEvent.click(screen.getByRole("button", { name: /Mais opções/i }));
    const notesEl = document.getElementById("qe-notes") as HTMLTextAreaElement;
    const ccEl = document.getElementById("qe-cost-center") as HTMLSelectElement;
    expect(notesEl.value).toBe("Conta mensal Copel");
    expect(ccEl.value).toBe(CC_CASA_ID);
    const disabledExtras = screen.getAllByLabelText(
      /Lançamento extra não previsto/i,
    ) as HTMLInputElement[];
    expect(disabledExtras).toHaveLength(1);
    expect(disabledExtras[0].disabled).toBe(true);
    expect(disabledExtras[0].checked).toBe(false);
    expect(
      screen.getByText(/Subcategorias únicas aceitam 1 lançamento por mês/i),
    ).toBeInTheDocument();

    // PD-04: "Sim, já paguei" preserva Hoje e mostra "Vencimento previsto" + botão "Usar vencimento"
    const actionDateInput = document.getElementById("qe-action-date") as HTMLInputElement;
    expect(actionDateInput.value).toBe(TODAY);
    const dueHint = screen.getByTestId("linked-due-date-hint");
    expect(dueHint).toHaveTextContent(
      new RegExp(`Vencimento previsto:\\s*${formatCivilDateBR(DISTINCT_DUE_DATE)}`),
    );

    // Clicar em "Ainda vou pagar" preenche data de vencimento E alerta sobre 2ª previsão em subcategoria
    fireEvent.click(screen.getByRole("button", { name: /Ainda vou pagar/i }));
    expect(actionDateInput.value).toBe(DISTINCT_DUE_DATE);
    const dupBanner = await screen.findByTestId("subcategory-occupied-banner");
    expect(dupBanner).toHaveTextContent(/Já existe uma previsão em aberto/i);
    const saveBtnDisabled = screen.getByRole("button", { name: /Salvar Lançamento/i }) as HTMLButtonElement;
    expect(saveBtnDisabled.disabled).toBe(true);

    // Botão direto "Dar baixa (Pagar agora)" volta para Sim, já paguei mantendo Hoje
    fireEvent.click(screen.getByRole("button", { name: /Dar baixa \(Pagar agora\)/i }));
    await waitFor(() => {
      expect(actionDateInput.value).toBe(TODAY);
    });

    // Edição manual de valor é preservada ao trocar conta/forma de pagamento e oferece "Restaurar valor previsto"
    fireEvent.focus(amountInput);
    fireEvent.change(amountInput, { target: { value: "350,00" } });
    fireEvent.blur(amountInput);
    fireEvent.change(accountSelect, { target: { value: ACC_NUBANK_ID } });
    expect(amountInput.value).toBe("350,00");

    const restoreBtn = await screen.findByRole("button", {
      name: /Restaurar valor previsto/i,
    });
    fireEvent.click(restoreBtn);
    expect(amountInput.value).toBe("325,00");

    // 1-clique "Usar vencimento" aplica a data de vencimento da previsão
    fireEvent.click(screen.getByRole("button", { name: /Usar vencimento/i }));
    expect(actionDateInput.value).toBe(DISTINCT_DUE_DATE);

    fireEvent.click(screen.getByRole("button", { name: /Salvar e Pagar/i }));
    await waitFor(() => expect(createdPayloads).toHaveLength(1));
    expect(createdPayloads[0].matchPendingEntryId).toBe(ENTRY_OPEN_ID);
    expect(createdPayloads[0].subcategoryId).toBe(SUBCAT_ENERGIA_ID);
    expect(createdPayloads[0].costCenterId).toBe(CC_CASA_ID);
    expect(createdPayloads[0].dueDate).toBe(DISTINCT_DUE_DATE);
  });

  it("Caso B (SUBCATEGORY_OCCUPIED): bloqueia duplicidade, abre EditEntryModal e EntryDetailDrawer inline, e libera ao voltar para Geral", async () => {
    const settledRent = makeEntry({
      id: ENTRY_SETTLED_ID,
      description: "Moradia · Aluguel",
      subcategoryId: SUBCAT_ALUGUEL_ID,
      subcategoryName: "Aluguel",
      plannedAmountMinor: 200_000,
      settledAmountMinor: 200_000,
      remainingAmountMinor: 0,
      lastSettlementDate: TODAY,
      status: "SETTLED",
      effectiveStatus: "SETTLED",
    });

    const patchPayloads: Array<Record<string, unknown>> = [];
    const createdPayloads: Array<Record<string, unknown>> = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();

        if (url.includes("/entries/classification-prefill") && method === "GET") {
          const parsed = new URL(url, "http://localhost");
          const subId = parsed.searchParams.get("subcategoryId");
          if (subId === SUBCAT_ALUGUEL_ID) {
            const resp: ClassificationPrefillResponse = {
              state: "SUBCATEGORY_OCCUPIED",
              competenceMonth: MONTH_KEY,
              openPendingEntry: null,
              openPendingCandidates: [],
              existingActiveEntry: settledRent,
              suggestion: null,
            };
            return ok(resp);
          }
          if (!subId) {
            // Na categoria raiz Geral, múltiplos lançamentos e previsão extra continuam liberados
            const resp: ClassificationPrefillResponse = {
              state: "OPEN_FORECAST",
              competenceMonth: MONTH_KEY,
              openPendingEntry: makeEntry({
                subcategoryId: null,
                subcategoryName: null,
                plannedAmountMinor: 10_000,
                remainingAmountMinor: 10_000,
              }),
              openPendingCandidates: [
                makeEntry({
                  subcategoryId: null,
                  subcategoryName: null,
                  plannedAmountMinor: 10_000,
                  remainingAmountMinor: 10_000,
                }),
              ],
              existingActiveEntry: null,
              suggestion: null,
            };
            return ok(resp);
          }
          return ok(emptyPrefill());
        }

        if (url.includes(`/entries/${ENTRY_SETTLED_ID}`) && method === "PATCH") {
          patchPayloads.push(JSON.parse(String(init?.body ?? "{}")));
          return ok({ ...settledRent, notes: "Atualizado inline" });
        }

        if (url.includes(`/contexts/${CTX_ID}/entries`) && method === "POST") {
          createdPayloads.push(JSON.parse(String(init?.body ?? "{}")));
          return ok({ ...settledRent, id: "77777777-7777-4777-8777-777777777777" });
        }

        const base = mockBaseWorkspace(url);
        if (base) return base;
        return ok([]);
      }),
    );

    renderQuickEntryHarness();
    await screen.findByText("Workspace Pronto");
    fireEvent.click(screen.getByText("Abrir Novo Lançamento"));

    const subSelect = await screen.findByLabelText(/^Subcategoria/i) as HTMLSelectElement;
    fireEvent.change(subSelect, { target: { value: SUBCAT_ALUGUEL_ID } });

    const banner = await screen.findByTestId("subcategory-occupied-banner");
    expect(banner).toHaveTextContent(/já possui um lançamento registrado/i);
    expect(banner).toHaveTextContent(/2\.000,00/);

    const saveBtn = screen.getByRole("button", { name: /Salvar e Pagar/i }) as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);

    // 1. Ação "Lançar pagamento complementar / Ver detalhes" -> abre EntryDetailDrawer
    fireEvent.click(
      screen.getByRole("button", { name: /Lançar pagamento complementar \/ Ver detalhes/i }),
    );
    await screen.findByText(/Moradia · Aluguel/i);
    // Fecha EntryDetailDrawer pelo botão de fechar
    fireEvent.click(screen.getByRole("button", { name: /Fechar painel/i }));

    // 2. Ação "Editar lançamento existente" -> abre EditEntryModal
    fireEvent.click(
      await screen.findByRole("button", { name: /Editar lançamento existente/i }),
    );
    const editTitle = await screen.findByText(/Editar Lançamento/i);
    expect(editTitle).toBeInTheDocument();
    const editNotes = document.getElementById("edit-entry-notes") as HTMLTextAreaElement;
    fireEvent.change(editNotes, { target: { value: "Atualizado inline" } });
    fireEvent.click(screen.getByRole("button", { name: /Salvar alterações/i }));
    await waitFor(() => expect(patchPayloads).toHaveLength(1));
    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: /^Editar Lançamento/i }),
      ).toBeNull(),
    );

    // 3. Mudar de volta para "Geral" reabilita fluxo completo incluindo Lançamento Extra
    const reopenedSubSelect = (await screen.findByLabelText(
      /^Subcategoria/i,
    )) as HTMLSelectElement;
    fireEvent.change(reopenedSubSelect, { target: { value: "" } });
    const matchCard = await screen.findByTestId("pending-match-card");
    const extraRadio = await withinMatchExtra(matchCard);
    fireEvent.click(extraRadio);

    const amountInput = document.getElementById("qe-amount") as HTMLInputElement;
    fireEvent.focus(amountInput);
    fireEvent.change(amountInput, { target: { value: "50,00" } });
    fireEvent.blur(amountInput);

    const saveBtnReenabled = screen.getByRole("button", { name: /Salvar e Pagar/i }) as HTMLButtonElement;
    expect(saveBtnReenabled.disabled).toBe(false);
    fireEvent.click(saveBtnReenabled);
    await waitFor(() => expect(createdPayloads).toHaveLength(1));
    expect(createdPayloads[0].isUnplannedExtra).toBe(true);
    expect(createdPayloads[0].subcategoryId).toBeNull();
  });

  it("Caso C (RECURRENCE_SUGGESTION e HISTORY_SUGGESTION): sugere valores editáveis com badge claro e mantém foco estável (RNF-074)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();

        if (url.includes("/entries/classification-prefill") && method === "GET") {
          const parsed = new URL(url, "http://localhost");
          const catId = parsed.searchParams.get("categoryId");
          const subId = parsed.searchParams.get("subcategoryId");

          if (catId === CAT_ASSINATURAS_ID && subId === SUBCAT_STREAMING_ID) {
            const resp: ClassificationPrefillResponse = {
              state: "RECURRENCE_SUGGESTION",
              competenceMonth: MONTH_KEY,
              openPendingEntry: null,
              openPendingCandidates: [],
              existingActiveEntry: null,
              suggestion: {
                source: "RECURRENCE_RULE",
                sourceLabel: "Recorrência mensal ativa",
                referenceYearMonth: null,
                suggestedAmountMinor: 5_990,
                currencyCode: "BRL",
                dueDate: DISTINCT_DUE_DATE,
                expectedAccountId: ACC_ITAU_ID,
                expectedAccountName: "Itaú Conta",
                expectedPaymentMethodId: PM_ITAU_BOLETO_ID,
                expectedPaymentMethodName: "Boleto Bancário Itaú",
                costCenterId: CC_CASA_ID,
                notes: "Plano família",
                amountMode: "FIXED",
                indexation: null,
                recurrenceRuleId: RULE_ID,
              },
            };
            return ok(resp);
          }

          if (catId === CAT_ALIMENTACAO_ID && subId === SUBCAT_MERCADO_ID) {
            const resp: ClassificationPrefillResponse = {
              state: "HISTORY_SUGGESTION",
              competenceMonth: MONTH_KEY,
              openPendingEntry: null,
              openPendingCandidates: [],
              existingActiveEntry: null,
              suggestion: {
                source: "LAST_ENTRY",
                sourceLabel: "Último lançamento",
                referenceYearMonth: "2026-11",
                suggestedAmountMinor: 78_000,
                currencyCode: "BRL",
                dueDate: null,
                expectedAccountId: ACC_NUBANK_ID,
                expectedAccountName: "Nubank Conta",
                expectedPaymentMethodId: PM_NUBANK_PIX_ID,
                expectedPaymentMethodName: "PIX Nubank",
                costCenterId: null,
                notes: "Compra mensal",
                amountMode: "FIXED",
                indexation: null,
                recurrenceRuleId: null,
              },
            };
            return ok(resp);
          }
          return ok(emptyPrefill());
        }

        const base = mockBaseWorkspace(url);
        if (base) return base;
        return ok([]);
      }),
    );

    renderQuickEntryHarness();
    await screen.findByText("Workspace Pronto");
    fireEvent.click(screen.getByText("Abrir Novo Lançamento"));

    const catSelect = await screen.findByLabelText(/^Categoria/i) as HTMLSelectElement;
    const subSelect = screen.getByLabelText(/^Subcategoria/i) as HTMLSelectElement;
    const amountInput = document.getElementById("qe-amount") as HTMLInputElement;

    // 1. Sugestão baseada na recorrência ativa
    fireEvent.change(catSelect, { target: { value: CAT_ASSINATURAS_ID } });
    fireEvent.change(subSelect, { target: { value: SUBCAT_STREAMING_ID } });

    const recBanner = await screen.findByTestId("classification-suggestion-banner");
    expect(recBanner).toHaveTextContent(/Sugestão baseada na recorrência ativa/i);
    await waitFor(() => {
      expect(amountInput.value).toBe("59,90");
    });

    // 2. Sugestão baseada no último lançamento (com mês 11/2026)
    fireEvent.change(catSelect, { target: { value: CAT_ALIMENTACAO_ID } });
    fireEvent.change(subSelect, { target: { value: SUBCAT_MERCADO_ID } });

    const histBanner = await screen.findByTestId("classification-suggestion-banner");
    expect(histBanner).toHaveTextContent(/Sugestão baseada no último lançamento \(11\/2026\)/i);
    await waitFor(() => {
      expect(amountInput.value).toBe("780,00");
    });

    // 3. Digitação contínua sem perda de foco (RNF-074) e botão Restaurar valor sugerido
    amountInput.focus();
    fireEvent.focus(amountInput);
    fireEvent.change(amountInput, { target: { value: "810,00" } });
    expect(document.activeElement).toBe(amountInput);
    amountInput.blur();
    fireEvent.blur(amountInput);

    const restoreSugBtn = await screen.findByRole("button", {
      name: /Restaurar valor sugerido/i,
    });
    restoreSugBtn.focus();
    fireEvent.click(restoreSugBtn);
    await waitFor(() => {
      expect(amountInput.value).toBe("780,00");
    });

    fireEvent.click(screen.getByRole("button", { name: /Mais opções/i }));
    const notesEl = document.getElementById("qe-notes") as HTMLTextAreaElement;
    notesEl.focus();
    fireEvent.change(notesEl, { target: { value: "Compra mensal atualizada" } });
    expect(document.activeElement).toBe(notesEl);
  });

  it("Recorrências e Financiamentos: exibe alerta sub-mensal com subcategoria, botão 1-clique 'Usar categoria Geral' e linguagem 100% humana nos tópicos '?'", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockBaseWorkspace(url);
        if (base) return base;
        return ok([]);
      }),
    );

    const { unmount } = render(
      <ThemeProvider>
        <ToastProvider>
          <RouterProvider>
            <AuthProvider>
              <FinanceWorkspaceProvider>
                <RecurrenceRuleDrawer
                  open
                  context={CONTEXT_MAIN}
                  categories={CATEGORIES_FIXTURE}
                  accounts={[ACCOUNT_NUBANK, ACCOUNT_ITAU]}
                  editingRule={null}
                  onClose={() => {}}
                  onSuccess={() => {}}
                />
              </FinanceWorkspaceProvider>
            </AuthProvider>
          </RouterProvider>
        </ToastProvider>
      </ThemeProvider>,
    );

    const recFreq = await screen.findByLabelText(/Frequência/i) as HTMLSelectElement;
    const recSub = document.getElementById("rec-subcat") as HTMLSelectElement;
    fireEvent.change(recFreq, { target: { value: "WEEKLY" } });
    fireEvent.change(recSub, { target: { value: SUBCAT_ENERGIA_ID } });

    expect(
      await screen.findByText(/conflita com a regra de 1 lançamento mensal por subcategoria/i),
    ).toBeInTheDocument();
    const recSubmit = screen.getByRole("button", {
      name: /Salvar recorrência/i,
    }) as HTMLButtonElement;
    expect(recSubmit.disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: /Usar categoria Geral/i }));
    expect(recSub.value).toBe("");
    expect(recSubmit.disabled).toBe(false);
    unmount();

    render(
      <ThemeProvider>
        <ToastProvider>
          <RouterProvider>
            <AuthProvider>
              <FinanceWorkspaceProvider>
                <CommitmentDrawer
                  open
                  context={CONTEXT_MAIN}
                  categories={CATEGORIES_FIXTURE}
                  accounts={[ACCOUNT_NUBANK, ACCOUNT_ITAU]}
                  onClose={() => {}}
                  onSuccess={() => {}}
                />
              </FinanceWorkspaceProvider>
            </AuthProvider>
          </RouterProvider>
        </ToastProvider>
      </ThemeProvider>,
    );

    const comFreq = await screen.findByLabelText(/Periodicidade/i) as HTMLSelectElement;
    const comSub = document.getElementById("comm-subcat") as HTMLSelectElement;
    fireEvent.change(comFreq, { target: { value: "BIWEEKLY_14D" } });
    fireEvent.change(comSub, { target: { value: SUBCAT_ENERGIA_ID } });

    expect(
      await screen.findByText(/geram mais de uma parcela no mesmo mês/i),
    ).toBeInTheDocument();
    const comSubmit = screen.getByRole("button", {
      name: /Cadastrar financiamento/i,
    }) as HTMLButtonElement;
    expect(comSubmit.disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: /Usar categoria Geral/i }));
    expect(comSub.value).toBe("");
    expect(comSubmit.disabled).toBe(false);

    // Ajuda "?" TASK-014 sem jargões técnicos
    for (const key of [
      "entry.subcategoryMonthlyUniqueness",
      "entry.autofillAndDateRule",
    ] as const) {
      const topic = HELP_CATALOG[key];
      expect(topic).toBeDefined();
      expect(topic.whatIs).not.toMatch(/\b(drawer|modal|uuid|enum|query|payload)\b/i);
      expect(topic.impact).not.toMatch(/\b(drawer|modal|uuid|enum|query|payload)\b/i);
    }
  });
});

async function withinMatchExtra(matchCard: HTMLElement): Promise<HTMLElement> {
  const { within } = await import("@testing-library/react");
  return within(matchCard).findByLabelText(
    /É um lançamento extra \(não dar baixa na previsão\)/i,
  );
}

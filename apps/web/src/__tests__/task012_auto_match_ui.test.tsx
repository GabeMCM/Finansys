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
  FinancialAccountDto,
  FinancialContextDto,
  FinancialEntryDto,
  ReserveDto,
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
import type { AccountPaymentMethodDto } from "@/shared/api/services.ts";
import { HELP_CATALOG } from "@/shared/help/helpCatalog.ts";
import { todayCivilDate } from "@/shared/money/moneyFormatters.ts";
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
const PM_PIX_ID = "10101010-1010-4010-8010-101010101010";
const CAT_EXP_ID = "11111111-1111-4111-8111-111111111111";
const SUBCAT_ENERGIA_ID = "12121212-1212-4121-8121-121212121212";
const CAT_INC_ID = "22222222-2222-4222-8222-222222222222";
const ENTRY_REC_400_ID = "33333333-3333-4333-8333-333333333333";
const ENTRY_MANUAL_120_ID = "44444444-4444-4444-8444-444444444444";
const ENTRY_NEW_ID = "55555555-5555-4555-8555-555555555555";
const RESERVE_ID = "66666666-6666-4666-8666-666666666666";
const RULE_ID = "77777777-7777-4777-8777-777777777777";

const TODAY = todayCivilDate("America/Sao_Paulo");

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
      meta: { requestId: "req_task012_ui", warnings: [] },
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

const PM_NUBANK_PIX: AccountPaymentMethodDto = {
  id: PM_PIX_ID,
  organizationId: ORG_ID,
  contextId: CTX_ID,
  accountId: ACC_NUBANK_ID,
  name: "PIX",
  methodKind: "PIX",
  isDefault: true,
  isActive: true,
  sortOrder: 1,
  usageCount: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const CATEGORIES_FIXTURE: CategoryDto[] = [
  {
    id: CAT_EXP_ID,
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
    parentId: CAT_EXP_ID,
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
    id: CAT_INC_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    parentId: null,
    name: "Salário",
    nature: "INCOME",
    dreClassification: "GROSS_REVENUE",
    systemCode: null,
    isActive: true,
    allowMultipleMonthlyEntries: false,
    colorToken: "emerald",
    iconName: "briefcase",
    sortOrder: 1,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

const RESERVE_FIXTURE: ReserveDto = {
  id: RESERVE_ID,
  organizationId: ORG_ID,
  contextId: CTX_ID,
  linkedAccountId: ACC_NUBANK_ID,
  linkedAccountName: "Nubank Conta",
  linkedAccountIsLiquid: true,
  name: "Fundo de Emergência",
  description: "Imprevistos domésticos",
  currencyCode: "BRL",
  targetAmountMinor: 500_000,
  targetDate: "2027-12-31",
  plannedMonthlyContributionMinor: 50_000,
  accumulatedBalanceMinor: 100_000,
  suggestedMonthlyContributionMinor: 50_000,
  progressPercentBps: 2000,
  status: "ACTIVE",
  completedAt: null,
  cancelledAt: null,
  cancellationReason: null,
  activeSchedule: null,
  createdByUserId: USER_ID,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function makePendingEntry(
  overrides: Partial<FinancialEntryDto> = {},
): FinancialEntryDto {
  return {
    id: ENTRY_REC_400_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    entryKind: "EXPENSE",
    originType: "RECURRENCE",
    description: "Moradia · Energia Elétrica",
    isDescriptionAutoDerived: true,
    notes: null,
    currencyCode: "BRL",
    plannedAmountMinor: 40_000,
    settledAmountMinor: 0,
    remainingAmountMinor: 40_000,
    categoryId: CAT_EXP_ID,
    categoryName: "Moradia",
    subcategoryId: SUBCAT_ENERGIA_ID,
    subcategoryName: "Energia Elétrica",
    costCenterId: null,
    expectedAccountId: ACC_NUBANK_ID,
    expectedPaymentMethodId: PM_PIX_ID,
    expectedPaymentMethodName: "PIX",
    lastSettledAccountId: null,
    settledAccountIds: [],
    lastSettledPaymentMethodId: null,
    lastSettledPaymentMethodName: null,
    paymentMethodId: PM_PIX_ID,
    paymentMethodName: "PIX",
    competenceDate: TODAY,
    dueDate: TODAY,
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

function mockBaseWorkspace(
  url: string,
  reserves: ReserveDto[] = [],
): Response | null {
  if (url.includes("/auth/refresh")) {
    return ok({
      accessToken: "jwt-task012",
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
  if (url.includes("/contexts?includeArchived=false")) {
    return ok([CONTEXT_MAIN]);
  }
  if (url.includes(`/contexts/${CTX_ID}/accounts`)) {
    return ok([ACCOUNT_NUBANK]);
  }
  if (url.includes(`/contexts/${CTX_ID}/categories`)) {
    return ok(CATEGORIES_FIXTURE);
  }
  if (url.includes(`/contexts/${CTX_ID}/cost-centers`)) return ok([]);
  if (url.includes(`/contexts/${CTX_ID}/annual-cycles`)) return ok([]);
  if (url.includes(`/contexts/${CTX_ID}/reserves`)) return ok(reserves);
  if (url.includes(`/accounts/${ACC_NUBANK_ID}/payment-methods`)) {
    return ok([PM_NUBANK_PIX]);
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

describe("TASK-012 — Baixa Automática em Previsão Existente & Lançamento Extra", () => {
  it("Detecta previsão em aberto de R$ 400,00 na categoria e envia matchPendingEntryId ao confirmar pagamento", async () => {
    let listEntriesUrl = "";
    const createdPayloads: Array<Record<string, unknown>> = [];
    const pendingEntry = makePendingEntry();

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();

        if (url.includes(`/contexts/${CTX_ID}/entries`) && method === "GET") {
          listEntriesUrl = url;
          return ok([pendingEntry]);
        }
        if (url.includes(`/contexts/${CTX_ID}/entries`) && method === "POST") {
          createdPayloads.push(JSON.parse(String(init?.body ?? "{}")));
          return ok({
            ...pendingEntry,
            status: "SETTLED",
            effectiveStatus: "SETTLED",
            settledAmountMinor: 40_000,
            remainingAmountMinor: 0,
          });
        }

        const base = mockBaseWorkspace(url);
        if (base) return base;
        return ok([]);
      }),
    );

    renderQuickEntryHarness();
    await screen.findByText("Workspace Pronto");
    fireEvent.click(screen.getByText("Abrir Novo Lançamento"));
    fireEvent.change(await screen.findByLabelText(/^Subcategoria/i), {
      target: { value: SUBCAT_ENERGIA_ID },
    });

    const matchCard = await screen.findByTestId("pending-match-card");
    expect(matchCard).toHaveTextContent(
      /Encontramos uma previsão em aberto de R\$\s*400,00 nesta categoria para este mês/i,
    );
    expect(matchCard).toHaveTextContent(/Recorrência/i);

    const parsedUrl = new URL(listEntriesUrl, "http://localhost");
    expect(parsedUrl.searchParams.get("entryKind")).toBe("EXPENSE");
    expect(parsedUrl.searchParams.get("categoryId")).toBe(CAT_EXP_ID);
    expect(parsedUrl.searchParams.get("dateField")).toBe("competence");
    expect(parsedUrl.searchParams.get("status")).toBe(
      "PLANNED,PENDING,PARTIALLY_SETTLED,OVERDUE",
    );
    expect(parsedUrl.searchParams.get("pageSize")).toBe("20");

    const radioMatch = within(matchCard).getByLabelText(
      /Dar baixa nesta previsão existente/i,
    ) as HTMLInputElement;
    expect(radioMatch.checked).toBe(true);

    const amountInput = document.getElementById("qe-amount") as HTMLInputElement;
    fireEvent.focus(amountInput);
    fireEvent.change(amountInput, { target: { value: "400,00" } });
    fireEvent.blur(amountInput);

    fireEvent.click(screen.getByRole("button", { name: /Salvar e Pagar/i }));

    await waitFor(() => expect(createdPayloads).toHaveLength(1));
    const createdPayload = createdPayloads[0];
    expect(createdPayload.matchPendingEntryId).toBe(ENTRY_REC_400_ID);
    expect(createdPayload.settlementMode).toBe("FINAL");
    expect(createdPayload.isUnplannedExtra).toBeUndefined();
    expect(
      (createdPayload.immediateSettlement as Record<string, unknown>)
        ?.settledAmountMinor,
    ).toBe(40_000);
  });

  it("Exibe escolha PARTIAL vs FINAL quando valor pago é menor que o saldo restante da previsão", async () => {
    const payloads: Array<Record<string, unknown>> = [];
    const pendingEntry = makePendingEntry();

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();

        if (url.includes(`/contexts/${CTX_ID}/entries`) && method === "GET") {
          return ok([pendingEntry]);
        }
        if (url.includes(`/contexts/${CTX_ID}/entries`) && method === "POST") {
          payloads.push(JSON.parse(String(init?.body ?? "{}")));
          return ok({ ...pendingEntry, id: ENTRY_REC_400_ID });
        }

        const base = mockBaseWorkspace(url);
        if (base) return base;
        return ok([]);
      }),
    );

    renderQuickEntryHarness();
    await screen.findByText("Workspace Pronto");
    fireEvent.click(screen.getByText("Abrir Novo Lançamento"));
    fireEvent.change(await screen.findByLabelText(/^Subcategoria/i), {
      target: { value: SUBCAT_ENERGIA_ID },
    });

    const matchCard = await screen.findByTestId("pending-match-card");

    const amountInput = document.getElementById("qe-amount") as HTMLInputElement;
    fireEvent.focus(amountInput);
    fireEvent.change(amountInput, { target: { value: "150,00" } });
    fireEvent.blur(amountInput);

    const partialRadio = await within(matchCard).findByLabelText(
      /Abater como pagamento parcial \(fica saldo restante de R\$\s*250,00\)/i,
    ) as HTMLInputElement;
    const finalRadio = within(matchCard).getByLabelText(
      /Quitar totalmente pelo valor pago/i,
    ) as HTMLInputElement;
    expect(partialRadio.checked).toBe(true);
    expect(finalRadio.checked).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: /Salvar e Pagar/i }));
    await waitFor(() => expect(payloads).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(payloads[0].matchPendingEntryId).toBe(ENTRY_REC_400_ID);
    expect(payloads[0].settlementMode).toBe("PARTIAL");

    // Reabre e escolhe Quitar totalmente pelo valor pago (FINAL)
    fireEvent.click(screen.getByText("Abrir Novo Lançamento"));
    fireEvent.change(await screen.findByLabelText(/^Subcategoria/i), {
      target: { value: SUBCAT_ENERGIA_ID },
    });
    const matchCard2 = await screen.findByTestId("pending-match-card");
    const amountInput2 = document.getElementById("qe-amount") as HTMLInputElement;
    fireEvent.focus(amountInput2);
    fireEvent.change(amountInput2, { target: { value: "350,00" } });
    fireEvent.blur(amountInput2);

    const finalRadio2 = await within(matchCard2).findByLabelText(
      /Quitar totalmente pelo valor pago/i,
    );
    fireEvent.click(finalRadio2);
    fireEvent.click(screen.getByRole("button", { name: /Salvar e Pagar/i }));

    await waitFor(() => expect(payloads).toHaveLength(2));
    expect(payloads[1].matchPendingEntryId).toBe(ENTRY_REC_400_ID);
    expect(payloads[1].settlementMode).toBe("FINAL");
  });

  it("Suporta múltiplas previsões e marcação de 'É um lançamento extra' enviando isUnplannedExtra: true sem matchPendingEntryId", async () => {
    const createdPayloads: Array<Record<string, unknown>> = [];
    const entryGeral = makePendingEntry({
      id: ENTRY_MANUAL_120_ID,
      originType: "MANUAL",
      description: "Moradia",
      subcategoryId: null,
      subcategoryName: null,
      plannedAmountMinor: 12_000,
      remainingAmountMinor: 12_000,
    });
    const entryEnergia = makePendingEntry({
      subcategoryId: null,
      subcategoryName: null,
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();

        if (url.includes(`/contexts/${CTX_ID}/entries`) && method === "GET") {
          return ok([entryGeral, entryEnergia]);
        }
        if (url.includes(`/contexts/${CTX_ID}/entries`) && method === "POST") {
          createdPayloads.push(JSON.parse(String(init?.body ?? "{}")));
          return ok({ ...entryEnergia, id: ENTRY_NEW_ID, plannedAmountMinor: 0 });
        }

        const base = mockBaseWorkspace(url);
        if (base) return base;
        return ok([]);
      }),
    );

    renderQuickEntryHarness();
    await screen.findByText("Workspace Pronto");
    fireEvent.click(screen.getByText("Abrir Novo Lançamento"));

    const matchCard = await screen.findByTestId("pending-match-card");
    expect(matchCard).toHaveTextContent(
      /Encontramos 2 previsões em aberto nesta categoria para este mês/i,
    );

    const amountInput = document.getElementById("qe-amount") as HTMLInputElement;
    fireEvent.focus(amountInput);
    fireEvent.change(amountInput, { target: { value: "85,00" } });
    fireEvent.blur(amountInput);

    const extraRadio = within(matchCard).getByLabelText(
      /É um lançamento extra \(não dar baixa na previsão\)/i,
    );
    fireEvent.click(extraRadio);

    fireEvent.click(screen.getByRole("button", { name: /Salvar e Pagar/i }));

    await waitFor(() => expect(createdPayloads).toHaveLength(1));
    const createdPayload = createdPayloads[0];
    expect(createdPayload.isUnplannedExtra).toBe(true);
    expect(createdPayload.plannedAmountMinor).toBe(0);
    expect(createdPayload.matchPendingEntryId).toBeUndefined();
    expect(
      (createdPayload.immediateSettlement as Record<string, unknown>)
        ?.settledAmountMinor,
    ).toBe(8_500);
  });

  it("Oferece lançamento extra em Mais opções com 0 previsões, integra reserva na baixa via existingEntryId e traz ajuda humanizada", async () => {
    const createdExtras: Array<Record<string, unknown>> = [];
    const reserveUtilizePayloads: Array<Record<string, unknown>> = [];
    let returnPendingMatch = false;
    const pendingEntry = makePendingEntry();

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();

        if (url.includes(`/contexts/${CTX_ID}/entries`) && method === "GET") {
          return ok(returnPendingMatch ? [pendingEntry] : []);
        }
        if (url.includes(`/contexts/${CTX_ID}/entries`) && method === "POST") {
          createdExtras.push(JSON.parse(String(init?.body ?? "{}")));
          return ok({ ...pendingEntry, id: ENTRY_NEW_ID, plannedAmountMinor: 0 });
        }
        if (
          url.includes(`/reserves/${RESERVE_ID}/utilize-expense`) &&
          method === "POST"
        ) {
          reserveUtilizePayloads.push(JSON.parse(String(init?.body ?? "{}")));
          return ok({ entry: pendingEntry, reserve: RESERVE_FIXTURE, movement: {} });
        }

        const base = mockBaseWorkspace(url, [RESERVE_FIXTURE]);
        if (base) return base;
        return ok([]);
      }),
    );

    renderQuickEntryHarness();
    await screen.findByText("Workspace Pronto");

    // 1) Sem previsões em aberto: checkbox discreta em Mais opções
    fireEvent.click(screen.getByText("Abrir Novo Lançamento"));
    await waitFor(() =>
      expect(screen.queryByTestId("pending-match-card")).toBeNull(),
    );

    const amountInput = document.getElementById("qe-amount") as HTMLInputElement;
    fireEvent.focus(amountInput);
    fireEvent.change(amountInput, { target: { value: "90,00" } });
    fireEvent.blur(amountInput);

    // 1) Sem previsões em aberto: checkbox visível em 1º nível (sem abrir Mais opções)
    const extraCheckbox = await screen.findByLabelText(
      /Lançamento extra não previsto/i,
    );
    expect(screen.getAllByLabelText(/Lançamento extra não previsto/i)).toHaveLength(1);
    fireEvent.click(extraCheckbox);

    // Ao expandir Mais opções, não há duplicidade e o valor previsto fica oculto
    fireEvent.click(screen.getByRole("button", { name: /Mais opções/i }));
    expect(screen.getAllByLabelText(/Lançamento extra não previsto/i)).toHaveLength(1);
    expect(document.getElementById("qe-planned-distinct")).toBeNull();
    expect(screen.getByTestId("more-options-extra-planned-note")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Salvar e Pagar/i }));
    await waitFor(() => expect(createdExtras).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const createdExtraWithoutMatch = createdExtras[0];
    expect(createdExtraWithoutMatch.isUnplannedExtra).toBe(true);
    expect(createdExtraWithoutMatch.plannedAmountMinor).toBe(0);
    expect(createdExtraWithoutMatch.matchPendingEntryId).toBeUndefined();

    // 2) Com previsão em aberto + Pagar usando reserva -> envia existingEntryId
    returnPendingMatch = true;
    fireEvent.click(screen.getByText("Abrir Novo Lançamento"));
    fireEvent.change(await screen.findByLabelText(/^Subcategoria/i), {
      target: { value: SUBCAT_ENERGIA_ID },
    });
    await screen.findByTestId("pending-match-card");

    const amountInput2 = document.getElementById("qe-amount") as HTMLInputElement;
    fireEvent.focus(amountInput2);
    fireEvent.change(amountInput2, { target: { value: "400,00" } });
    fireEvent.blur(amountInput2);

    const useReserveCheckbox = screen.getByLabelText(
      /Pagar utilizando uma reserva financeira/i,
    );
    fireEvent.click(useReserveCheckbox);

    fireEvent.click(screen.getByRole("button", { name: /Salvar e Pagar/i }));
    await waitFor(() => expect(reserveUtilizePayloads).toHaveLength(1));
    const reserveUtilizePayload = reserveUtilizePayloads[0];
    expect(reserveUtilizePayload.existingEntryId).toBe(ENTRY_REC_400_ID);
    expect(reserveUtilizePayload.newExpense).toBeUndefined();
    expect(reserveUtilizePayload.mode).toBe("FINAL");

    // 3) Valida tópico de ajuda em linguagem 100% humana
    const topic = HELP_CATALOG["entry.matchPendingOrExtra"];
    expect(topic).toBeDefined();
    expect(topic.whatIs).not.toMatch(/\b(drawer|modal|uuid|enum|query|payload)\b/i);
  });
});

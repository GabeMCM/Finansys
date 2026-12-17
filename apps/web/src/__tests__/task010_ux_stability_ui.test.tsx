import { useState } from "react";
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
} from "@finance/contracts";
import { AuthProvider } from "@/app/providers/AuthProvider.tsx";
import {
  FinanceWorkspaceProvider,
  useFinanceWorkspace,
} from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { ThemeProvider } from "@/app/providers/ThemeProvider.tsx";
import { ToastProvider } from "@/app/providers/ToastProvider.tsx";
import { RouterProvider } from "@/app/router.tsx";
import { AccountsPage } from "@/features/accounts/AccountsPage.tsx";
import { EntryDetailDrawer } from "@/features/ledger/EntryDetailDrawer.tsx";
import { LedgerPage } from "@/features/ledger/LedgerPage.tsx";
import { QuickEntryDrawer } from "@/features/ledger/QuickEntryDrawer.tsx";
import { AppShell } from "@/shared/layout/AppShell.tsx";
import { HELP_CATALOG } from "@/shared/help/helpCatalog.ts";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { Drawer } from "@/shared/ui/Drawer.tsx";
import { closeAllHelpTips } from "@/shared/ui/HelpTip.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";

afterEach(() => {
  closeAllHelpTips();
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const ORG_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CTX_PERSONAL_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const CTX_BIZ_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ACC_MAIN_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const ACC_INTER_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const USER_ID = "99999999-9999-4999-8999-999999999999";
const CAT_EXPENSE_ID = "11111111-1111-4111-8111-111111111111";
const CAT_INCOME_ID = "22222222-2222-4222-8222-222222222222";
const ENTRY_OPEN_ID = "33333333-3333-4333-8333-333333333333";
const ENTRY_SETTLED_ID = "44444444-4444-4444-8444-444444444444";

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
      meta: { requestId: "req_task010_ui", warnings: [] },
    }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

const CONTEXT_PERSONAL: FinancialContextDto = {
  id: CTX_PERSONAL_ID,
  organizationId: ORG_ID,
  name: "Pessoal",
  contextType: "PERSONAL",
  description: null,
  defaultCurrencyCode: "BRL",
  timezone: "America/Sao_Paulo",
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const CONTEXT_BIZ: FinancialContextDto = {
  id: CTX_BIZ_ID,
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

const ACCOUNT_MAIN: FinancialAccountDto = {
  id: ACC_MAIN_ID,
  organizationId: ORG_ID,
  contextId: CTX_PERSONAL_ID,
  name: "Conta Corrente Principal",
  institution: "Nubank",
  accountType: "CHECKING",
  currencyCode: "BRL",
  initialBalanceMinor: 350_000,
  initialBalanceDate: "2026-01-01",
  derivedCurrentBalanceMinor: 350_000,
  isLiquid: true,
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const ACCOUNT_INTER: FinancialAccountDto = {
  id: ACC_INTER_ID,
  organizationId: ORG_ID,
  contextId: CTX_PERSONAL_ID,
  name: "Banco Inter PJ",
  institution: "Inter",
  accountType: "CHECKING",
  currencyCode: "BRL",
  initialBalanceMinor: 820_000,
  initialBalanceDate: "2026-01-01",
  derivedCurrentBalanceMinor: 820_000,
  isLiquid: true,
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const CATEGORIES_FIXTURE: CategoryDto[] = [
  {
    id: CAT_EXPENSE_ID,
    organizationId: ORG_ID,
    contextId: CTX_PERSONAL_ID,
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
    id: CAT_INCOME_ID,
    organizationId: ORG_ID,
    contextId: CTX_PERSONAL_ID,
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

function makeEntry(overrides: Partial<FinancialEntryDto> = {}): FinancialEntryDto {
  return {
    id: ENTRY_OPEN_ID,
    organizationId: ORG_ID,
    contextId: CTX_PERSONAL_ID,
    entryKind: "EXPENSE",
    originType: "MANUAL",
    description: "Conta de Energia",
    notes: null,
    currencyCode: "BRL",
    plannedAmountMinor: 25_000,
    settledAmountMinor: 0,
    remainingAmountMinor: 25_000,
    categoryId: CAT_EXPENSE_ID,
    subcategoryId: null,
    expectedAccountId: ACC_MAIN_ID,
    competenceDate: "2026-05-10",
    dueDate: "2026-05-15",
    lastSettlementDate: null,
    status: "PENDING",
    effectiveStatus: "PENDING",
    dreEligible: true,
    recurrenceRuleId: null,
    commitmentId: null,
    commitmentInstallmentNo: null,
    amountMode: "FIXED",
    indexation: null,
    createdByUserId: USER_ID,
    cancelledAt: null,
    cancellationReason: null,
    createdAt: "2026-05-01T10:00:00.000Z",
    updatedAt: "2026-05-01T10:00:00.000Z",
    ...overrides,
  };
}

function mockWorkspaceFetch(
  url: string,
  options?: {
    contexts?: FinancialContextDto[];
    accountsByContext?: Record<string, FinancialAccountDto[]>;
  },
): Response | null {
  const ctxs = options?.contexts ?? [CONTEXT_PERSONAL];
  const accMap = options?.accountsByContext ?? {
    [CTX_PERSONAL_ID]: [ACCOUNT_MAIN, ACCOUNT_INTER],
    [CTX_BIZ_ID]: [],
  };

  if (url.includes("/auth/refresh")) {
    return ok({
      accessToken: "jwt-task010",
      expiresIn: 900,
      activeOrganization: {
        id: ORG_ID,
        name: "Casa Rocha",
        slug: "casa-rocha",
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
        email: "rocha@teste.local",
        fullName: "Ana Gestora",
        preferredLocale: "pt-BR",
        preferredTimezone: "America/Sao_Paulo",
        status: "ACTIVE",
        emailVerifiedAt: "2026-01-01T00:00:00.000Z",
      },
      activeOrganization: {
        id: ORG_ID,
        name: "Casa Rocha",
        slug: "casa-rocha",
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
    return ok(ctxs);
  }
  for (const c of ctxs) {
    if (url.includes(`/contexts/${c.id}/accounts`)) {
      return ok(accMap[c.id] ?? []);
    }
    if (url.includes(`/contexts/${c.id}/categories`)) {
      return ok(
        CATEGORIES_FIXTURE.map((cat) => ({ ...cat, contextId: c.id })),
      );
    }
    if (url.includes(`/contexts/${c.id}/cost-centers`)) {
      return ok([]);
    }
    if (url.includes(`/contexts/${c.id}/reserves`)) {
      return ok([]);
    }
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
  if (url.includes("/transfers")) return ok([]);
  if (url.includes("/ledger/statement")) return ok([]);
  if (url.includes("/ledger/indexed-divergences")) return ok([]);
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

describe("TASK-010 — Estabilidade de digitação, escolha/criação de conta, edição avulsa e nomenclatura clara", () => {
  it("Modal, Drawer e CurrencyInput preservam o foco contínuo durante re-renders e onClose inline", async () => {
    function StabilityHarness() {
      const [modalOpen, setModalOpen] = useState(true);
      const [drawerOpen, setDrawerOpen] = useState(false);
      const [modalText, setModalText] = useState("");
      const [drawerText, setDrawerText] = useState("");
      const [minor, setMinor] = useState<number | null>(null);

      return (
        <div>
          <Modal
            open={modalOpen}
            onClose={() => setModalOpen(false)}
            title="Modal de Teste Estável"
          >
            <input
              aria-label="Campo do Modal"
              value={modalText}
              onChange={(e) => setModalText(e.target.value)}
            />
            <CurrencyInput
              id="stable-currency"
              label="Valor monetário"
              currencyCode="BRL"
              valueMinor={minor}
              onChangeMinor={setMinor}
            />
          </Modal>

          <button type="button" onClick={() => setDrawerOpen(true)}>
            Abrir Drawer
          </button>

          <Drawer
            open={drawerOpen}
            onClose={() => setDrawerOpen(false)}
            title="Painel Estável"
          >
            <input
              aria-label="Campo do Drawer"
              value={drawerText}
              onChange={(e) => setDrawerText(e.target.value)}
            />
          </Drawer>
        </div>
      );
    }

    renderWithProviders(<StabilityHarness />);

    const modalInput = screen.getByLabelText("Campo do Modal");
    // Ao abrir, Modal foca o campo do conteúdo (não o botão Fechar)
    await waitFor(() => {
      expect(document.activeElement).toBe(modalInput);
    });

    // Digitação contínua disparando múltiplos re-renders com novo inline onClose
    for (const partial of ["A", "Al", "Alu", "Alug", "Alugu", "Aluguel"]) {
      fireEvent.change(modalInput, { target: { value: partial } });
      expect(document.activeElement).toBe(modalInput);
    }
    expect((modalInput as HTMLInputElement).value).toBe("Aluguel");

    // CurrencyInput não reseta texto parcial (ex.: "125,") enquanto focado
    const currencyInput = screen.getByLabelText("Valor monetário");
    fireEvent.focus(currencyInput);
    fireEvent.change(currencyInput, { target: { value: "125," } });
    expect((currencyInput as HTMLInputElement).value).toBe("125,");
    fireEvent.change(currencyInput, { target: { value: "125,40" } });
    expect((currencyInput as HTMLInputElement).value).toBe("125,40");

    // Fechar modal e validar foco no Drawer
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Abrir Drawer" }));
    const drawerInput = screen.getByLabelText("Campo do Drawer");
    await waitFor(() => {
      expect(document.activeElement).toBe(drawerInput);
    });

    for (const partial of ["S", "Sa", "Sal", "Salá", "Salário"]) {
      fireEvent.change(drawerInput, { target: { value: partial } });
      expect(document.activeElement).toBe(drawerInput);
    }
  });

  it("QuickEntryDrawer destaca Conta/Banco com saldo, permite deixar para depois e cadastra conta inline sem perder preenchimento", async () => {
    let createdAccountCount = 0;
    const savedEntries: Array<Record<string, unknown>> = [];
    expect(savedEntries).toHaveLength(0);

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();
        const base = mockWorkspaceFetch(url, {
          contexts: [CONTEXT_PERSONAL],
          accountsByContext: {
            [CTX_PERSONAL_ID]: [],
          },
        });
        if (method === "POST" && url.includes(`/contexts/${CTX_PERSONAL_ID}/accounts`)) {
          createdAccountCount += 1;
          const body = JSON.parse(String(init?.body ?? "{}"));
          return ok(
            {
              id: ACC_MAIN_ID,
              organizationId: ORG_ID,
              contextId: CTX_PERSONAL_ID,
              name: body.name,
              institution: body.institution ?? null,
              accountType: body.accountType ?? "CHECKING",
              currencyCode: body.currencyCode ?? "BRL",
              initialBalanceMinor: body.initialBalanceMinor ?? 0,
              initialBalanceDate: "2026-05-01",
              derivedCurrentBalanceMinor: body.initialBalanceMinor ?? 0,
              isLiquid: true,
              status: "ACTIVE",
              createdAt: "2026-05-01T00:00:00.000Z",
              updatedAt: "2026-05-01T00:00:00.000Z",
            },
            201,
          );
        }
        if (method === "POST" && url.includes(`/contexts/${CTX_PERSONAL_ID}/entries`)) {
          const body = JSON.parse(String(init?.body ?? "{}"));
          savedEntries.push(body);
          return ok(makeEntry({ description: body.description }), 201);
        }
        if (base) return base;
        return ok([]);
      }),
    );

    function Harness() {
      const { openQuickEntry, contexts } = useFinanceWorkspace();
      return (
        <>
          <span>{contexts.length > 0 ? "Workspace Pronto" : "Carregando"}</span>
          <button type="button" onClick={() => openQuickEntry({ tab: "EXPENSE" })}>
            Abrir Lançamento
          </button>
          <QuickEntryDrawer />
        </>
      );
    }

    renderWithProviders(<Harness />);
    await screen.findByText("Workspace Pronto");
    fireEvent.click(screen.getByRole("button", { name: "Abrir Lançamento" }));

    const valInput = await screen.findByLabelText(/^Valor/i);
    fireEvent.focus(valInput);
    fireEvent.change(valInput, { target: { value: "420,50" } });
    fireEvent.blur(valInput);

    fireEvent.click(screen.getByRole("button", { name: /Mais opções/i }));
    const notesInput = await screen.findByLabelText(/^Observações/i);
    fireEvent.change(notesInput, { target: { value: "Compra de Mercado" } });

    // Como não há contas no perfil, exibe ação direta "+ Cadastrar conta / banco"
    const createAccBtn = await screen.findByRole("button", {
      name: /\+ Cadastrar conta \/ banco/i,
    });
    expect(screen.getByLabelText(/Conta \/ Banco de saída/i)).toBeInTheDocument();

    fireEvent.click(createAccBtn);
    const accModal = await screen.findByRole("dialog", {
      name: /Cadastrar conta \/ banco rápido/i,
    });
    const accName = within(accModal).getByLabelText(/Nome da conta \/ banco/i);
    fireEvent.change(accName, { target: { value: "Nubank Casa" } });
    fireEvent.click(
      within(accModal).getByRole("button", {
        name: /Criar conta e usar agora/i,
      }),
    );

    await waitFor(() => expect(createdAccountCount).toBe(1));

    // Observações e valor permanecem intactos após cadastrar conta inline!
    expect(
      (screen.getByLabelText(/^Observações/i) as HTMLTextAreaElement).value,
    ).toBe("Compra de Mercado");
    const accountSelect = screen.getByLabelText(
      /Conta \/ Banco de saída/i,
    ) as HTMLSelectElement;
    expect(accountSelect.value).toBe(ACC_MAIN_ID);

    // Quando alterna para "Ainda vou pagar", permite deixar "Definir depois" (value="")
    fireEvent.click(screen.getByRole("button", { name: /Ainda vou pagar/i }));
    expect(
      screen.getByRole("option", { name: /Definir depois \(no pagamento\)/i }),
    ).toBeInTheDocument();
  });

  it("EntryDetailDrawer exibe banco real movimentado e permite editar lançamento avulso em aberto", async () => {
    let patchedPayload: Record<string, unknown> | null = null;
    const openEntry = makeEntry({
      id: ENTRY_OPEN_ID,
      description: "Internet Fibra",
      expectedAccountId: ACC_MAIN_ID,
    });
    const settledEntry = {
      ...makeEntry({
        id: ENTRY_SETTLED_ID,
        description: "Supermercado Sábado",
        expectedAccountId: ACC_MAIN_ID,
        settledAmountMinor: 25_000,
        remainingAmountMinor: 0,
        effectiveStatus: "SETTLED" as const,
      }),
      lastSettledAccountId: ACC_INTER_ID,
      settledAccountIds: [ACC_INTER_ID],
    } as FinancialEntryDto;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();
        const base = mockWorkspaceFetch(url);
        if (url.endsWith(`/entries/${ENTRY_SETTLED_ID}`) && method === "GET") {
          return ok({ entry: settledEntry, settlements: [], attachments: [] });
        }
        if (url.endsWith(`/entries/${ENTRY_OPEN_ID}`) && method === "GET") {
          return ok({ entry: openEntry, settlements: [], attachments: [] });
        }
        if (url.endsWith(`/entries/${ENTRY_OPEN_ID}`) && method === "PATCH") {
          patchedPayload = JSON.parse(String(init?.body ?? "{}"));
          return ok({ ...openEntry, ...patchedPayload });
        }
        if (base) return base;
        return ok([]);
      }),
    );

    function Harness() {
      const [target, setTarget] = useState<FinancialEntryDto | null>(
        settledEntry,
      );
      return (
        <EntryDetailDrawer
          entry={target}
          categories={CATEGORIES_FIXTURE}
          accounts={[ACCOUNT_MAIN, ACCOUNT_INTER]}
          canUpdateEntry
          canSettle
          canReverse
          canCancel
          canAttach
          onClose={() => setTarget(null)}
          onRequestSettle={() => {}}
          onRequestReverse={() => {}}
          onRequestCancel={() => {}}
          onRequestEdit={() => {
            setTarget(null);
          }}
        />
      );
    }

    renderWithProviders(<Harness />);

    // Lançamento liquidado exibe a conta real movimentada (Banco Inter PJ) + nota de prevista
    expect(await screen.findByText(/Banco Inter PJ/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Prevista:\s*Conta Corrente Principal/i),
    ).toBeInTheDocument();

    // Agora testa edição de lançamento avulso direto na LedgerPage
    cleanup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();
        const base = mockWorkspaceFetch(url);
        if (url.includes(`/contexts/${CTX_PERSONAL_ID}/entries`) && method === "GET") {
          return ok([openEntry]);
        }
        if (url.endsWith(`/entries/${ENTRY_OPEN_ID}`) && method === "GET") {
          return ok({ entry: openEntry, settlements: [], attachments: [] });
        }
        if (url.endsWith(`/entries/${ENTRY_OPEN_ID}`) && method === "PATCH") {
          patchedPayload = JSON.parse(String(init?.body ?? "{}"));
          return ok({ ...openEntry, ...patchedPayload });
        }
        if (base) return base;
        return ok([]);
      }),
    );

    renderWithProviders(<LedgerPage />);

    const entryMatches = await screen.findAllByText("Internet Fibra");
    fireEvent.click(entryMatches[0]);

    const editBtn = await screen.findByRole("button", {
      name: /Editar lançamento/i,
    });
    fireEvent.click(editBtn);

    const editNotes = await screen.findByLabelText(/^Observações/i);
    fireEvent.change(editNotes, { target: { value: "Internet Fibra 1Gbps" } });

    const editAccount = screen.getByLabelText(
      /Conta \/ Banco previsto de saída/i,
    );
    fireEvent.change(editAccount, { target: { value: ACC_INTER_ID } });

    fireEvent.click(
      screen.getByRole("button", { name: /Salvar alterações/i }),
    );

    await waitFor(() => expect(patchedPayload).not.toBeNull());
    const submitted = patchedPayload as unknown as Record<string, unknown>;
    expect(submitted.notes).toBe("Internet Fibra 1Gbps");
    expect(submitted.expectedAccountId).toBe(ACC_INTER_ID);
  });

  it("Na Visão Consolidada, QuickEntryDrawer prioriza perfil que possui contas ativas cadastradas", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockWorkspaceFetch(url, {
          contexts: [CONTEXT_BIZ, CONTEXT_PERSONAL],
          accountsByContext: {
            [CTX_BIZ_ID]: [],
            [CTX_PERSONAL_ID]: [ACCOUNT_MAIN, ACCOUNT_INTER],
          },
        });
        if (base) return base;
        return ok([]);
      }),
    );

    function ConsolidatedHarness() {
      const {
        openQuickEntry,
        setSelectedContextId,
        contexts,
        accountsByContext,
      } = useFinanceWorkspace();
      const ready =
        contexts.length >= 2 &&
        (accountsByContext[CTX_PERSONAL_ID]?.length ?? 0) > 0;
      return (
        <>
          <span>{ready ? "Workspace Pronto" : "Carregando"}</span>
          <button
            type="button"
            onClick={() => setSelectedContextId("CONSOLIDATED")}
          >
            Ir para Consolidado
          </button>
          <button type="button" onClick={() => openQuickEntry({ tab: "EXPENSE" })}>
            Novo Consolidado
          </button>
          <QuickEntryDrawer />
        </>
      );
    }

    renderWithProviders(<ConsolidatedHarness />);
    await screen.findByText("Workspace Pronto");
    fireEvent.click(screen.getByRole("button", { name: "Ir para Consolidado" }));
    fireEvent.click(screen.getByRole("button", { name: "Novo Consolidado" }));

    const profileSelect = (await screen.findByLabelText(
      /Perfil financeiro destino/i,
    )) as HTMLSelectElement;
    expect(profileSelect.value).toBe(CTX_PERSONAL_ID);
  });

  it("AccountsPage oferece '+ Lançar nesta conta' abrindo QuickEntryDrawer já pré-selecionado", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockWorkspaceFetch(url);
        if (base) return base;
        return ok([]);
      }),
    );

    renderWithProviders(
      <>
        <AccountsPage />
        <QuickEntryDrawer />
      </>,
    );

    const shortcutBtns = await screen.findAllByRole("button", {
      name: /Lançar nesta conta/i,
    });
    expect(shortcutBtns.length).toBeGreaterThanOrEqual(2);

    // Clica no atalho da segunda conta (Banco Inter PJ)
    fireEvent.click(shortcutBtns[1]);

    const accountSelect = (await screen.findByLabelText(
      /Conta \/ Banco de saída/i,
    )) as HTMLSelectElement;
    expect(accountSelect.value).toBe(ACC_INTER_ID);
  });

  it("AppShell, helpCatalog e UserGuideDrawer exibem as novas nomenclaturas claras sincronizadas", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockWorkspaceFetch(url);
        if (base) return base;
        return ok([]);
      }),
    );

    renderWithProviders(
      <AppShell>
        <div>Conteúdo Principal</div>
      </AppShell>,
    );

    expect(
      await screen.findByText("Lançamentos & Extrato"),
    ).toBeInTheDocument();
    expect(screen.getByText("Contas & Bancos")).toBeInTheDocument();
    expect(screen.getByText("Planejamento Anual")).toBeInTheDocument();
    expect(
      screen.getByText("Financiamentos & Parcelamentos"),
    ).toBeInTheDocument();
    expect(screen.getByText("Simulador (E se...?)")).toBeInTheDocument();
    expect(screen.getByText("Perfis Financeiros")).toBeInTheDocument();

    expect(screen.queryByText(/^Visão Geral$/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Contextos Financeiros$/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Simulador What-If$/i)).not.toBeInTheDocument();

    // Catálogo de ajuda sincronizado
    expect(HELP_CATALOG["context.nameAndType"].title).toMatch(/perfil/i);
    expect(HELP_CATALOG["recurrence.accountNature"].title).toMatch(
      /Como estimar no próximo ano/i,
    );
    expect(HELP_CATALOG["entry.settledNow"].title).toMatch(
      /Já foi pago\? \/ Já recebeu\?/i,
    );
  });

  it("LedgerPage exporta CSV com sanitização anti-CSV-injection e situação em português humano", async () => {
    const captured: { blob: Blob | null } = { blob: null };
    const originalCreateObjectUrl = URL.createObjectURL;
    const originalRevokeObjectUrl = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn((blob: Blob) => {
      captured.blob = blob;
      return "blob:csv-entries";
    });
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    try {
      const entriesFixture: FinancialEntryDto[] = [
        makeEntry({
          id: ENTRY_OPEN_ID,
          description: '=cmd|" /C calc"!A0',
          effectiveStatus: "PENDING",
          expectedAccountId: ACC_MAIN_ID,
        }),
        makeEntry({
          id: ENTRY_SETTLED_ID,
          description: "  +SUM(A1:A2)",
          effectiveStatus: "SETTLED",
          settledAmountMinor: 25_000,
          remainingAmountMinor: 0,
          expectedAccountId: ACC_INTER_ID,
        }),
        makeEntry({
          id: "55555555-5555-4555-8555-555555555555",
          description: "@IMPORTXML()",
          effectiveStatus: "PARTIALLY_SETTLED",
          settledAmountMinor: 10_000,
          remainingAmountMinor: 15_000,
          expectedAccountId: ACC_MAIN_ID,
        }),
      ];

      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = String(input);
          const method = (init?.method ?? "GET").toUpperCase();
          const base = mockWorkspaceFetch(url);
          if (
            url.includes(`/contexts/${CTX_PERSONAL_ID}/entries`) &&
            method === "GET"
          ) {
            return ok(entriesFixture);
          }
          if (base) return base;
          return ok([]);
        }),
      );

      renderWithProviders(<LedgerPage />);
      await screen.findAllByText('=cmd|" /C calc"!A0');

      const exportBtn = screen.getByRole("button", { name: /Exportar CSV/i });
      fireEvent.click(exportBtn);

      await waitFor(() => expect(captured.blob).not.toBeNull());
      if (!captured.blob) {
        throw new Error("CSV blob was not generated");
      }
      const blob = captured.blob;
      const csvText = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ""));
        reader.onerror = () =>
          reject(reader.error ?? new Error("Erro ao ler blob CSV"));
        reader.readAsText(blob, "utf-8");
      });

      // Prefixação com apóstrofo contra fórmula injection e aspas escapadas
      expect(csvText).toContain('"\'=cmd|"" /C calc""!A0"');
      expect(csvText).toContain('"\'+SUM(A1:A2)"');
      expect(csvText).toContain('"\'@IMPORTXML()"');

      // Situação traduzida em português humano, nunca enums técnicos crus
      expect(csvText).toContain('"Pendente"');
      expect(csvText).toContain('"Realizado"');
      expect(csvText).toContain('"Parcialmente realizado"');
      expect(csvText).not.toContain("PENDING");
      expect(csvText).not.toContain("SETTLED");
      expect(csvText).not.toContain("PARTIALLY_SETTLED");
    } finally {
      URL.createObjectURL = originalCreateObjectUrl;
      URL.revokeObjectURL = originalRevokeObjectUrl;
    }
  });
});

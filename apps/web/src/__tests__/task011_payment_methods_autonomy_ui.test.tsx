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
  CreditCardDto,
  CreditCardInvoiceDetailDto,
  FinancialAccountDto,
  FinancialContextDto,
  FinancialEntryDto,
  RecurrenceRuleDto,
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
import { AccountsPage } from "@/features/accounts/AccountsPage.tsx";
import { CreditCardsPage } from "@/features/cards/CreditCardsPage.tsx";
import { InvoiceDetailPage } from "@/features/cards/InvoiceDetailPage.tsx";
import { PayInvoiceDrawer } from "@/features/cards/PayInvoiceDrawer.tsx";
import { EditEntryModal } from "@/features/ledger/EditEntryModal.tsx";
import { SettleEntryModal } from "@/features/ledger/EntryActionModals.tsx";
import { LedgerPage } from "@/features/ledger/LedgerPage.tsx";
import { QuickEntryDrawer } from "@/features/ledger/QuickEntryDrawer.tsx";
import { RecurrencesPage } from "@/features/planning/RecurrencesPage.tsx";
import { ReservesPage } from "@/features/reserves/ReservesPage.tsx";
import type { AccountPaymentMethodDto } from "@/shared/api/services.ts";
import { HELP_CATALOG } from "@/shared/help/helpCatalog.ts";
import { AppUiError, humanizeApiError } from "@/shared/errors/humanizeError.ts";
import { AppShell } from "@/shared/layout/AppShell.tsx";
import { closeAllHelpTips } from "@/shared/ui/HelpTip.tsx";
import { SafeDeleteConfirmModal } from "@/shared/ui/SafeDeleteConfirmModal.tsx";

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
const ACC_INTER_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const ACC_LEGACY_ID = "ffffffff-ffff-4fff-8fff-ffffffffffff";

const PM_NUBANK_PIX_ID = "10101010-1010-4010-8010-101010101010";
const PM_NUBANK_DEBIT_ID = "20202020-2020-4020-8020-202020202020";
const PM_INTER_PIX_ID = "30303030-3030-4030-8030-303030303030";
const PM_INTER_BOLETO_ID = "40404040-4040-4040-8040-404040404040";
const PM_NEW_CUSTOM_ID = "50505050-5050-4050-8050-505050505050";

const CAT_EXP_ID = "11111111-1111-4111-8111-111111111111";
const SUBCAT_ENERGIA_ID = "12121212-1212-4121-8121-121212121212";
const CAT_INC_ID = "22222222-2222-4222-8222-222222222222";

const ENTRY_DERIVED_ID = "33333333-3333-4333-8333-333333333333";
const ENTRY_OPEN_ID = "44444444-4444-4444-8444-444444444444";
const CARD_ID = "66666666-6666-4666-8666-666666666666";
const INV_OPEN_ID = "77777777-7777-4777-8777-777777777777";
const PURCHASE_ID = "88888888-8888-4888-8888-888888888888";
const RESERVE_ID = "13131313-1313-4313-8313-131313131313";
const RULE_ID = "14141414-1414-4414-8414-141414141414";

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
      meta: { requestId: "req_task011_ui", warnings: [] },
    }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

function errJson(status: number, code: string, message: string) {
  return new Response(
    JSON.stringify({
      error: { code, message, details: {} },
      meta: { requestId: "req_task011_err" },
    }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

const CONTEXT_MAIN: FinancialContextDto = {
  id: CTX_ID,
  organizationId: ORG_ID,
  name: "Família Rocha",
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
  name: "Nubank Casa",
  institution: "Nubank",
  accountType: "CHECKING",
  currencyCode: "BRL",
  initialBalanceMinor: 150_000,
  initialBalanceDate: "2026-01-01",
  derivedCurrentBalanceMinor: 250_000,
  isLiquid: true,
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const ACCOUNT_INTER: FinancialAccountDto = {
  id: ACC_INTER_ID,
  organizationId: ORG_ID,
  contextId: CTX_ID,
  name: "Banco Inter",
  institution: "Inter",
  accountType: "CHECKING",
  currencyCode: "BRL",
  initialBalanceMinor: 0,
  initialBalanceDate: "2026-01-01",
  derivedCurrentBalanceMinor: 80_000,
  isLiquid: true,
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const ACCOUNT_LEGACY: FinancialAccountDto = {
  id: ACC_LEGACY_ID,
  organizationId: ORG_ID,
  contextId: CTX_ID,
  name: "Cofre Limpo",
  institution: null,
  accountType: "CASH",
  currencyCode: "BRL",
  initialBalanceMinor: 0,
  initialBalanceDate: "2026-01-01",
  derivedCurrentBalanceMinor: 0,
  isLiquid: true,
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const PM_NUBANK_LIST: AccountPaymentMethodDto[] = [
  {
    id: PM_NUBANK_PIX_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    accountId: ACC_NUBANK_ID,
    name: "PIX",
    methodKind: "PIX",
    isDefault: true,
    isActive: true,
    sortOrder: 1,
    usageCount: 3,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: PM_NUBANK_DEBIT_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    accountId: ACC_NUBANK_ID,
    name: "Cartão de Débito",
    methodKind: "DEBIT_CARD",
    isDefault: false,
    isActive: true,
    sortOrder: 2,
    usageCount: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

const PM_INTER_LIST: AccountPaymentMethodDto[] = [
  {
    id: PM_INTER_BOLETO_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    accountId: ACC_INTER_ID,
    name: "Boleto Bancário",
    methodKind: "BOLETO",
    isDefault: true,
    isActive: true,
    sortOrder: 1,
    usageCount: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: PM_INTER_PIX_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    accountId: ACC_INTER_ID,
    name: "PIX",
    methodKind: "PIX",
    isDefault: false,
    isActive: true,
    sortOrder: 2,
    usageCount: 1,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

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

const CURRENCIES_FIXTURE = [
  {
    code: "BRL",
    name: "Real Brasileiro",
    symbol: "R$",
    decimalPlaces: 2,
    isActive: true,
  },
  {
    code: "USD",
    name: "Dólar Americano",
    symbol: "US$",
    decimalPlaces: 2,
    isActive: true,
  },
];

function mockBaseWorkspace(
  url: string,
  opts?: {
    accounts?: FinancialAccountDto[];
    paymentMethodsByAccount?: Record<string, AccountPaymentMethodDto[]>;
  },
): Response | null {
  const accs = opts?.accounts ?? [ACCOUNT_NUBANK, ACCOUNT_INTER, ACCOUNT_LEGACY];
  const pms = opts?.paymentMethodsByAccount ?? {
    [ACC_NUBANK_ID]: PM_NUBANK_LIST,
    [ACC_INTER_ID]: PM_INTER_LIST,
    [ACC_LEGACY_ID]: [],
  };

  if (url.includes("/auth/refresh")) {
    return ok({
      accessToken: "jwt-task011",
      expiresIn: 900,
      activeOrganization: {
        id: ORG_ID,
        name: "Família Rocha",
        slug: "familia-rocha",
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
        name: "Família Rocha",
        slug: "familia-rocha",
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
  if (url.includes(`/contexts/${CTX_ID}/accounts`)) return ok(accs);
  if (url.includes(`/contexts/${CTX_ID}/categories`)) {
    return ok(CATEGORIES_FIXTURE);
  }
  if (url.includes(`/contexts/${CTX_ID}/cost-centers`)) return ok([]);
  if (url.includes(`/contexts/${CTX_ID}/reserves`)) return ok([]);

  for (const [accId, list] of Object.entries(pms)) {
    if (url.includes(`/accounts/${accId}/payment-methods`)) {
      return ok(list);
    }
  }

  if (url.includes("/currencies/rates")) return ok([]);
  if (url.includes("/currencies")) return ok(CURRENCIES_FIXTURE);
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

describe("TASK-011 — Formas de Pagamento por Conta, Autonomia OWNER & Lançamentos Sem Descrição", () => {
  it("AccountsPage pré-sugere formas por tipo ao criar conta, permite aplicar padrões, renomear sem perder foco e excluir/proteger formas e contas", async () => {
    let createdAccountPayload: Record<string, unknown> | null = null;
    let appliedDefaultsCalled = false;
    let deletedAccountId: string | null = null;
    let updatedMethodPayload: Record<string, unknown> | null = null;
    let deletedMethodId: string | null = null;

    const pmMap: Record<string, AccountPaymentMethodDto[]> = {
      [ACC_NUBANK_ID]: [...PM_NUBANK_LIST],
      [ACC_INTER_ID]: [...PM_INTER_LIST],
      [ACC_LEGACY_ID]: [],
    };
    const accountsList = [ACCOUNT_NUBANK, ACCOUNT_LEGACY];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();

        if (
          url.includes(`/accounts/${ACC_LEGACY_ID}/payment-methods/apply-defaults`) &&
          method === "POST"
        ) {
          appliedDefaultsCalled = true;
          const defaults: AccountPaymentMethodDto[] = [
            {
              id: PM_NEW_CUSTOM_ID,
              organizationId: ORG_ID,
              contextId: CTX_ID,
              accountId: ACC_LEGACY_ID,
              name: "Dinheiro em Espécie",
              methodKind: "CASH",
              isDefault: true,
              isActive: true,
              sortOrder: 1,
              usageCount: 0,
              createdAt: "2026-01-01T00:00:00.000Z",
              updatedAt: "2026-01-01T00:00:00.000Z",
            },
          ];
          pmMap[ACC_LEGACY_ID] = defaults;
          return ok({ createdCount: defaults.length, items: defaults });
        }

        if (url.includes(`/payment-methods/${PM_NUBANK_PIX_ID}`) && method === "PATCH") {
          updatedMethodPayload = JSON.parse(String(init?.body ?? "{}"));
          pmMap[ACC_NUBANK_ID] = pmMap[ACC_NUBANK_ID].map((m) =>
            m.id === PM_NUBANK_PIX_ID ? { ...m, ...updatedMethodPayload } : m
          );
          return ok(
            pmMap[ACC_NUBANK_ID].find((m) => m.id === PM_NUBANK_PIX_ID),
          );
        }

        if (
          url.includes(`/payment-methods/${PM_NUBANK_PIX_ID}`) &&
          method === "DELETE"
        ) {
          return errJson(
            422,
            "RESOURCE_HAS_LINKS",
            "Esta forma de pagamento já possui 3 lançamentos vinculados. Inative-a em vez de excluir.",
          );
        }

        if (
          url.includes(`/payment-methods/${PM_NUBANK_DEBIT_ID}`) &&
          method === "DELETE"
        ) {
          deletedMethodId = PM_NUBANK_DEBIT_ID;
          pmMap[ACC_NUBANK_ID] = pmMap[ACC_NUBANK_ID].filter(
            (m) => m.id !== PM_NUBANK_DEBIT_ID,
          );
          return new Response(null, { status: 204 });
        }

        if (url.includes(`/accounts/${ACC_LEGACY_ID}/statement`)) return ok([]);
        if (url.includes(`/accounts/${ACC_NUBANK_ID}/statement`)) {
          return ok([{ id: "mov-1", amountMinor: 10_000 }]);
        }

        if (url.endsWith(`/accounts/${ACC_LEGACY_ID}`) && method === "DELETE") {
          deletedAccountId = ACC_LEGACY_ID;
          return new Response(null, { status: 204 });
        }

        if (
          url.includes(`/contexts/${CTX_ID}/accounts`) &&
          method === "POST"
        ) {
          createdAccountPayload = JSON.parse(String(init?.body ?? "{}"));
          return ok({
            ...ACCOUNT_INTER,
            name: String(createdAccountPayload?.name ?? "Nova Conta"),
          });
        }

        const base = mockBaseWorkspace(url, {
          accounts: accountsList,
          paymentMethodsByAccount: pmMap,
        });
        if (base) return base;
        return ok([]);
      }),
    );

    renderWithProviders(<AccountsPage />);

    // Conta legada sem formas exibe botão direto "Aplicar sugestões padrão"
    const applyBtn = await screen.findByRole("button", {
      name: /Aplicar sugestões padrão/i,
    });
    fireEvent.click(applyBtn);
    await waitFor(() => expect(appliedDefaultsCalled).toBe(true));

    // Criar nova conta exibe pré-sugestões editáveis para CHECKING
    fireEvent.click(screen.getByRole("button", { name: /^Nova Conta$/i }));
    const createDialog = await screen.findByRole("dialog", {
      name: /Nova conta em Família Rocha/i,
    });
    expect(
      within(createDialog).getAllByText("PIX").length,
    ).toBeGreaterThanOrEqual(1);
    expect(
      within(createDialog).getAllByText("Boleto Bancário").length,
    ).toBeGreaterThanOrEqual(1);

    fireEvent.change(
      within(createDialog).getByLabelText(/Nome da conta/i),
      { target: { value: "Conta Santander" } },
    );
    fireEvent.click(
      within(createDialog).getByRole("button", { name: /^Criar conta$/i }),
    );
    await waitFor(() => expect(createdAccountPayload).not.toBeNull());
    const submittedAcc = createdAccountPayload as unknown as Record<
      string,
      unknown
    >;
    expect(Array.isArray(submittedAcc.paymentMethods)).toBe(true);
    expect(
      (submittedAcc.paymentMethods as Array<{ name: string }>).some(
        (m) => m.name === "PIX",
      ),
    ).toBe(true);

    // Editar conta limpa (0 movimentações) desbloqueia Moeda e Saldo inicial
    const cleanDeleteBtn = screen.getByRole("button", {
      name: /Excluir Cofre Limpo/i,
    });
    const cleanCard = cleanDeleteBtn.parentElement!;
    fireEvent.click(within(cleanCard).getByRole("button", { name: /^Editar$/i }));
    const editCleanModal = await screen.findByRole("dialog", {
      name: /Editar conta · Cofre Limpo/i,
    });
    const currencySel = within(editCleanModal).getByLabelText(
      /^Moeda$/i,
    ) as HTMLSelectElement;
    expect(currencySel).not.toBeDisabled();
    fireEvent.click(within(editCleanModal).getByRole("button", { name: /Cancelar/i }));

    // Excluir definitivamente conta limpa (0 movimentações)
    fireEvent.click(cleanDeleteBtn);
    const delAccModal = await screen.findByRole("dialog", {
      name: /Excluir definitivamente conta bancária/i,
    });
    fireEvent.click(
      within(delAccModal).getByRole("button", {
        name: /Excluir definitivamente/i,
      }),
    );
    await waitFor(() => expect(deletedAccountId).toBe(ACC_LEGACY_ID));

    // Abrir Formas de Pagamento do Nubank e renomear inline sem perder foco
    fireEvent.click(screen.getByRole("button", { name: /Formas \(2\)/i }));
    const pmDrawer = await screen.findByRole("dialog", {
      name: /Formas de pagamento · Nubank Casa/i,
    });
    fireEvent.click(
      within(pmDrawer).getByRole("button", { name: /Renomear PIX/i }),
    );
    const renameInput = within(pmDrawer).getByLabelText(/Renomear PIX/i);
    renameInput.focus();
    fireEvent.change(renameInput, { target: { value: "PIX Instantâneo" } });
    expect(document.activeElement).toBe(renameInput);
    fireEvent.click(within(pmDrawer).getByRole("button", { name: /^Salvar$/i }));
    await waitFor(() =>
      expect(updatedMethodPayload).toMatchObject({ name: "PIX Instantâneo" }),
    );

    // Excluir forma sem vínculos (Cartão de Débito) funciona direto
    fireEvent.click(
      within(pmDrawer).getByRole("button", {
        name: /Excluir Cartão de Débito/i,
      }),
    );
    const delPmModal = await screen.findByRole("dialog", {
      name: /Excluir definitivamente forma de pagamento/i,
    });
    fireEvent.click(
      within(delPmModal).getByRole("button", {
        name: /Excluir definitivamente/i,
      }),
    );
    await waitFor(() => expect(deletedMethodId).toBe(PM_NUBANK_DEBIT_ID));

    // Tentar excluir forma vinculada mostra bloqueio educativo com alternativa "Inativar forma em vez de excluir"
    fireEvent.click(
      within(pmDrawer).getByRole("button", { name: /Excluir PIX Instantâneo/i }),
    );
    const blockedPmModal = await screen.findByRole("dialog", {
      name: /Exclusão protegida para/i,
    });
    expect(
      within(blockedPmModal).getByRole("button", {
        name: /Inativar forma em vez de excluir/i,
      }),
    ).toBeInTheDocument();
  });

  it("QuickEntryDrawer remove Descrição em Despesa/Receita, atualiza formas ao trocar conta, isola Esc no + Nova forma e submete forma escolhida", async () => {
    let createdEntryPayload: Record<string, unknown> | null = null;
    let createdPmPayload: Record<string, unknown> | null = null;

    const pmMap: Record<string, AccountPaymentMethodDto[]> = {
      [ACC_NUBANK_ID]: [...PM_NUBANK_LIST],
      [ACC_INTER_ID]: [...PM_INTER_LIST],
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();

        if (
          url.includes(`/accounts/${ACC_INTER_ID}/payment-methods`) &&
          method === "POST"
        ) {
          createdPmPayload = JSON.parse(String(init?.body ?? "{}"));
          const created: AccountPaymentMethodDto = {
            id: PM_NEW_CUSTOM_ID,
            organizationId: ORG_ID,
            contextId: CTX_ID,
            accountId: ACC_INTER_ID,
            name: String(createdPmPayload?.name ?? "TED / DOC"),
            methodKind: "TED",
            isDefault: false,
            isActive: true,
            sortOrder: 3,
            usageCount: 0,
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          };
          pmMap[ACC_INTER_ID] = [...pmMap[ACC_INTER_ID], created];
          return ok(created, 201);
        }

        if (
          url.includes(`/contexts/${CTX_ID}/entries`) &&
          method === "POST"
        ) {
          createdEntryPayload = JSON.parse(String(init?.body ?? "{}"));
          return ok({ id: ENTRY_OPEN_ID });
        }

        const base = mockBaseWorkspace(url, {
          accounts: [ACCOUNT_NUBANK, ACCOUNT_INTER],
          paymentMethodsByAccount: pmMap,
        });
        if (base) return base;
        return ok([]);
      }),
    );

    function Harness() {
      const { openQuickEntry, contexts } = useFinanceWorkspace();
      return (
        <>
          <span>{contexts.length > 0 ? "Pronto" : "Carregando"}</span>
          <button type="button" onClick={() => openQuickEntry({ tab: "EXPENSE" })}>
            Abrir Novo Lançamento
          </button>
          <QuickEntryDrawer />
        </>
      );
    }

    renderWithProviders(<Harness />);
    await screen.findByText("Pronto");
    fireEvent.click(
      screen.getByRole("button", { name: "Abrir Novo Lançamento" }),
    );

    const drawer = await screen.findByRole("dialog", { name: /Novo Lançamento/i });

    // Despesa NÃO possui input Descrição (título vem de Categoria/Subcategoria)
    expect(within(drawer).queryByLabelText(/^Descrição/i)).toBeNull();

    // Aba Receita também NÃO possui input Descrição
    fireEvent.click(within(drawer).getByRole("tab", { name: /^Receita$/i }));
    expect(within(drawer).queryByLabelText(/^Descrição/i)).toBeNull();

    // Aba Transferência MANTÉM input Descrição
    fireEvent.click(within(drawer).getByRole("tab", { name: /^Transferência$/i }));
    expect(within(drawer).getByLabelText(/^Descrição/i)).toBeInTheDocument();

    // Volta para Despesa
    fireEvent.click(within(drawer).getByRole("tab", { name: /^Despesa$/i }));

    // Seleciona Categoria + Subcategoria e preenche Valor + Observações
    fireEvent.change(within(drawer).getByLabelText(/^Subcategoria/i), {
      target: { value: SUBCAT_ENERGIA_ID },
    });
    const amountInput = within(drawer).getByLabelText(/^Valor/i);
    fireEvent.change(amountInput, { target: { value: "320,00" } });

    fireEvent.click(within(drawer).getByRole("button", { name: /Mais opções/i }));
    fireEvent.change(within(drawer).getByLabelText(/^Observações/i), {
      target: { value: "Conta com medidor novo" },
    });

    // Conta padrão Nubank seleciona PIX automaticamente; ao trocar para Banco Inter mantém equivalência por nome ("PIX")
    const pmSelect = await within(drawer).findByLabelText(
      /^Forma de pagamento/i,
    ) as HTMLSelectElement;
    await waitFor(() => expect(pmSelect.value).toBe(PM_NUBANK_PIX_ID));

    fireEvent.change(within(drawer).getByLabelText(/Conta \/ Banco de saída/i), {
      target: { value: ACC_INTER_ID },
    });
    await waitFor(() => expect(pmSelect.value).toBe(PM_INTER_PIX_ID));

    // Testa + Nova forma inline com Esc isolado sem perder valor/observações
    fireEvent.click(
      within(drawer).getByRole("button", {
        name: /Cadastrar nova forma de pagamento nesta conta/i,
      }),
    );
    await screen.findByRole("dialog", {
      name: /Cadastrar forma de pagamento/i,
    });
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", {
          name: /Cadastrar forma de pagamento/i,
        }),
      ).toBeNull(),
    );
    // QuickEntryDrawer permanece aberto com Valor e Observações preservados
    expect(
      (within(drawer).getByLabelText(/^Observações/i) as HTMLTextAreaElement)
        .value,
    ).toBe("Conta com medidor novo");

    // Reabre e cadastra "TED Express"
    fireEvent.click(
      within(drawer).getByRole("button", {
        name: /Cadastrar nova forma de pagamento nesta conta/i,
      }),
    );
    const inlinePmModal2 = await screen.findByRole("dialog", {
      name: /Cadastrar forma de pagamento/i,
    });
    fireEvent.change(
      within(inlinePmModal2).getByLabelText(/Nome da forma de pagamento/i),
      { target: { value: "TED Express" } },
    );
    fireEvent.click(
      within(inlinePmModal2).getByRole("button", {
        name: /Criar forma e usar agora/i,
      }),
    );

    await waitFor(() => expect(pmSelect.value).toBe(PM_NEW_CUSTOM_ID));
    expect(createdPmPayload).toMatchObject({ name: "TED Express" });

    fireEvent.click(
      within(drawer).getByRole("button", { name: /Salvar e Pagar/i }),
    );
    await waitFor(() => expect(createdEntryPayload).not.toBeNull());
    expect(createdEntryPayload).toMatchObject({
      entryKind: "EXPENSE",
      plannedAmountMinor: 32_000,
      categoryId: CAT_EXP_ID,
      subcategoryId: SUBCAT_ENERGIA_ID,
      expectedAccountId: ACC_INTER_ID,
      expectedPaymentMethodId: PM_NEW_CUSTOM_ID,
      notes: "Conta com medidor novo",
      immediateSettlement: {
        accountId: ACC_INTER_ID,
        paymentMethodId: PM_NEW_CUSTOM_ID,
        settledAmountMinor: 32_000,
      },
    });
  });

  it("LedgerPage exibe título derivado sem repetição de categoria, filtra e exporta Forma de Pagamento no CSV", async () => {
    let lastListUrl = "";
    const captured: { blob: Blob | null } = { blob: null };
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn((blob: Blob) => {
      captured.blob = blob;
      return "blob:task011";
    });
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    try {
      const derivedEntry = {
        ...({
          id: ENTRY_DERIVED_ID,
          organizationId: ORG_ID,
          contextId: CTX_ID,
          entryKind: "EXPENSE" as const,
          originType: "MANUAL" as const,
          description: "Moradia · Energia Elétrica",
          isDescriptionAutoDerived: true,
          notes: "Leitura de novembro",
          currencyCode: "BRL",
          plannedAmountMinor: 18_500,
          settledAmountMinor: 18_500,
          remainingAmountMinor: 0,
          categoryId: CAT_EXP_ID,
          subcategoryId: SUBCAT_ENERGIA_ID,
          expectedAccountId: ACC_NUBANK_ID,
          lastSettledAccountId: ACC_NUBANK_ID,
          expectedPaymentMethodId: PM_NUBANK_PIX_ID,
          lastSettledPaymentMethodId: PM_NUBANK_PIX_ID,
          lastSettledPaymentMethodName: "PIX",
          competenceDate: "2026-11-10",
          dueDate: "2026-11-15",
          lastSettlementDate: "2026-11-15",
          status: "SETTLED" as const,
          effectiveStatus: "SETTLED" as const,
          dreEligible: true,
          recurrenceRuleId: null,
          commitmentId: null,
          commitmentInstallmentNo: null,
          amountMode: "FIXED" as const,
          indexation: null,
          createdByUserId: USER_ID,
          cancelledAt: null,
          cancellationReason: null,
          createdAt: "2026-11-01T10:00:00.000Z",
          updatedAt: "2026-11-15T10:00:00.000Z",
        }),
      } as FinancialEntryDto;

      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: RequestInfo | URL) => {
          const url = String(input);
          if (url.includes(`/contexts/${CTX_ID}/entries`)) {
            lastListUrl = url;
            return ok([derivedEntry]);
          }
          const base = mockBaseWorkspace(url);
          if (base) return base;
          return ok([]);
        }),
      );

      renderWithProviders(<LedgerPage />);

      // Exibe "Moradia · Energia Elétrica" sem repetir a categoria logo abaixo
      const titleCells = await screen.findAllByText(
        "Moradia · Energia Elétrica",
      );
      expect(titleCells.length).toBeGreaterThanOrEqual(1);
      // Como não repete, há 1 por linha/card (1 tabela desktop + 1 mobile = 2, não 4!)
      expect(titleCells.length).toBeLessThanOrEqual(2);
      expect(screen.getAllByText(/PIX/).length).toBeGreaterThanOrEqual(1);

      // Filtro por Forma de Pagamento envia paymentMethodId na API
      const pmFilter = screen.getByLabelText(/Forma de pagamento/i);
      fireEvent.change(pmFilter, { target: { value: PM_NUBANK_PIX_ID } });
      await waitFor(() =>
        expect(lastListUrl).toContain(`paymentMethodId=${PM_NUBANK_PIX_ID}`),
      );

      // Exporta CSV incluindo coluna Forma_de_Pagamento e "PIX"
      fireEvent.click(screen.getByRole("button", { name: /Exportar CSV/i }));
      await waitFor(() => expect(captured.blob).not.toBeNull());
      const csvText = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result ?? ""));
        r.onerror = () => reject(r.error);
        r.readAsText(captured.blob!, "utf-8");
      });
      expect(csvText).toContain("Identificacao");
      expect(csvText).toContain("Forma_de_Pagamento");
      expect(csvText).toContain('"PIX"');
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
    }
  });

  it("EditEntryModal, SettleEntryModal e PayInvoiceDrawer suportam Forma de Pagamento e EditEntryModal remove Descrição + libera Tipo/Moeda em aberto", async () => {
    let settlePayload: Record<string, unknown> | null = null;
    let payInvoicePayload: Record<string, unknown> | null = null;
    let updatedEntryPayload: Record<string, unknown> | null = null;
    let deletedTriggered = false;

    const openEntry: FinancialEntryDto = {
      id: ENTRY_OPEN_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      entryKind: "EXPENSE",
      originType: "MANUAL",
      description: "Moradia",
      notes: null,
      currencyCode: "BRL",
      plannedAmountMinor: 15_000,
      settledAmountMinor: 0,
      remainingAmountMinor: 15_000,
      categoryId: CAT_EXP_ID,
      subcategoryId: null,
      expectedAccountId: ACC_NUBANK_ID,
      competenceDate: "2026-12-01",
      dueDate: "2026-12-10",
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
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    };

    const card: CreditCardDto = {
      id: CARD_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      name: "Visa Infinite",
      issuer: "Itaú",
      holderName: "Titular",
      lastFourDigits: "8899",
      currencyCode: "BRL",
      creditLimitMinor: 1_000_000,
      usedLimitMinor: 50_000,
      availableLimitMinor: 950_000,
      isLimitExceeded: false,
      exceededByMinor: 0,
      closingDay: 20,
      dueDay: 5,
      defaultPaymentAccountId: ACC_NUBANK_ID,
      defaultMonthlyInterestRate: "0",
      defaultFineRate: "0",
      defaultIofDailyRate: "0",
      defaultIofAdditionalRate: "0",
      status: "ACTIVE",
      createdByUserId: USER_ID,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    const invoice = {
      id: INV_OPEN_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      creditCardId: CARD_ID,
      referenceYear: 2026,
      referenceMonth: 12,
      referenceYearMonth: "2026-12",
      closingDate: "2026-12-20",
      dueDate: "2027-01-05",
      currencyCode: "BRL",
      status: "OPEN" as const,
      effectiveStatus: "OPEN" as const,
      totalAmountMinor: 50_000,
      paidAmountMinor: 0,
      remainingAmountMinor: 50_000,
      creditBalanceMinor: 0,
      closedAt: null,
      rolledFromInvoiceId: null,
      rolledToInvoiceId: null,
      paidAt: null,
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();

        if (url.endsWith(`/entries/${ENTRY_OPEN_ID}`) && method === "PATCH") {
          updatedEntryPayload = JSON.parse(String(init?.body ?? "{}"));
          return ok({ ...openEntry, ...updatedEntryPayload });
        }
        if (url.includes(`/entries/${ENTRY_OPEN_ID}/settle`) && method === "POST") {
          settlePayload = JSON.parse(String(init?.body ?? "{}"));
          return ok({ ...openEntry, effectiveStatus: "SETTLED" });
        }
        if (
          url.includes(`/credit-card-invoices/${INV_OPEN_ID}/pay`) &&
          method === "POST"
        ) {
          payInvoicePayload = JSON.parse(String(init?.body ?? "{}"));
          return ok(invoice);
        }

        const base = mockBaseWorkspace(url);
        if (base) return base;
        return ok([]);
      }),
    );

    // 1) EditEntryModal: sem Descrição, Tipo/Moeda liberados, botão Excluir definitivamente, salva forma de pagamento
    function EditHarness() {
      const [open, setOpen] = useState(true);
      return (
        <EditEntryModal
          entry={open ? openEntry : null}
          accounts={[ACCOUNT_NUBANK, ACCOUNT_INTER]}
          categories={CATEGORIES_FIXTURE}
          canDelete
          onRequestDelete={() => {
            deletedTriggered = true;
          }}
          onClose={() => setOpen(false)}
          onSuccess={() => {}}
        />
      );
    }

    renderWithProviders(<EditHarness />);
    const editModal = await screen.findByRole("dialog", {
      name: /Editar lançamento/i,
    });
    expect(within(editModal).queryByLabelText(/^Descrição/i)).toBeNull();
    expect(
      within(editModal).getByRole("button", { name: /Excluir definitivamente/i }),
    ).toBeInTheDocument();

    const kindSel = within(editModal).getByLabelText(
      /^Tipo de lançamento$/i,
    ) as HTMLSelectElement;
    expect(kindSel).not.toBeDisabled();
    const editPm = await within(editModal).findByLabelText(
      /Forma de pagamento prevista/i,
    );
    fireEvent.change(editPm, { target: { value: PM_NUBANK_DEBIT_ID } });
    fireEvent.click(
      within(editModal).getByRole("button", { name: /Salvar alterações/i }),
    );
    await waitFor(() => expect(updatedEntryPayload).not.toBeNull());
    expect(updatedEntryPayload).toMatchObject({
      expectedPaymentMethodId: PM_NUBANK_DEBIT_ID,
    });
    expect(deletedTriggered).toBe(false);

    // 2) SettleEntryModal envia paymentMethodId
    cleanup();
    renderWithProviders(
      <SettleEntryModal
        entry={openEntry}
        accounts={[ACCOUNT_NUBANK, ACCOUNT_INTER]}
        onClose={() => {}}
        onSuccess={() => {}}
      />,
    );
    const settleDialog = await screen.findByRole("dialog");
    const settlePm = await within(settleDialog).findByLabelText(
      /^Forma de pagamento/i,
    );
    await waitFor(() =>
      expect((settlePm as HTMLSelectElement).value).toBe(PM_NUBANK_PIX_ID),
    );
    fireEvent.click(
      within(settleDialog).getByRole("button", { name: /Confirmar Pagamento/i }),
    );
    await waitFor(() => expect(settlePayload).not.toBeNull());
    expect(settlePayload).toMatchObject({
      paymentMethodId: PM_NUBANK_PIX_ID,
    });

    // 3) PayInvoiceDrawer envia paymentMethodId
    cleanup();
    renderWithProviders(
      <PayInvoiceDrawer
        open
        onClose={() => {}}
        card={card}
        invoice={invoice}
        accounts={[ACCOUNT_NUBANK, ACCOUNT_INTER]}
        onSuccess={() => {}}
      />,
    );
    const payDrawer = await screen.findByRole("dialog");
    const payPm = await within(payDrawer).findByLabelText(
      /^Forma de pagamento/i,
    );
    await waitFor(() =>
      expect((payPm as HTMLSelectElement).value).toBe(PM_NUBANK_PIX_ID),
    );
    fireEvent.click(
      within(payDrawer).getByRole("button", {
        name: /Confirmar Quitação Integral/i,
      }),
    );
    await waitFor(() => expect(payInvoicePayload).not.toBeNull());
    expect(payInvoicePayload).toMatchObject({
      paymentMethodId: PM_NUBANK_PIX_ID,
    });
  });

  it("Autonomia do OWNER oferece exclusão segura em Cartões, Compras na Fatura, Reservas e Recorrências + 8 tópicos no HELP_CATALOG", async () => {
    let deletedCardId: string | null = null;
    let deletedPurchaseId: string | null = null;
    let deletedReserveId: string | null = null;
    let deletedRuleId: string | null = null;

    const cleanCard: CreditCardDto = {
      id: CARD_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      name: "Black Zero",
      issuer: null,
      holderName: null,
      lastFourDigits: "1234",
      currencyCode: "BRL",
      creditLimitMinor: 500_000,
      usedLimitMinor: 0,
      availableLimitMinor: 500_000,
      isLimitExceeded: false,
      exceededByMinor: 0,
      closingDay: 10,
      dueDay: 20,
      defaultPaymentAccountId: null,
      defaultMonthlyInterestRate: "0",
      defaultFineRate: "0",
      defaultIofDailyRate: "0",
      defaultIofAdditionalRate: "0",
      status: "ACTIVE",
      createdByUserId: USER_ID,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    const invoiceDetail: CreditCardInvoiceDetailDto = {
      card: cleanCard,
      invoice: {
        id: INV_OPEN_ID,
        organizationId: ORG_ID,
        contextId: CTX_ID,
        creditCardId: CARD_ID,
        referenceYear: 2026,
        referenceMonth: 12,
        referenceYearMonth: "2026-12",
        closingDate: "2026-12-10",
        dueDate: "2026-12-20",
        currencyCode: "BRL",
        status: "OPEN",
        effectiveStatus: "OPEN",
        totalAmountMinor: 12_000,
        paidAmountMinor: 0,
        remainingAmountMinor: 12_000,
        creditBalanceMinor: 0,
        closedAt: null,
        rolledFromInvoiceId: null,
        rolledToInvoiceId: null,
        paidAt: null,
      },
      items: [
        {
          id: "15151515-1515-4515-8515-151515151515",
          organizationId: ORG_ID,
          contextId: CTX_ID,
          creditCardId: CARD_ID,
          invoiceId: INV_OPEN_ID,
          purchaseId: PURCHASE_ID,
          itemType: "PURCHASE_INSTALLMENT",
          installmentNo: 1,
          totalInstallments: 1,
          description: "Mouse Bluetooth",
          amountMinor: 12_000,
          currencyCode: "BRL",
          categoryId: CAT_EXP_ID,
          subcategoryId: null,
          occurredDate: "2026-12-03",
          dreEligible: true,
          metadata: {},
          status: "ACTIVE",
          createdAt: "2026-12-03T00:00:00.000Z",
        },
      ],
      payments: [],
      internationalPurchases: [],
    };

    const cleanReserve: ReserveDto = {
      id: RESERVE_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      linkedAccountId: null,
      name: "Reserva Limpa",
      description: null,
      currencyCode: "BRL",
      targetAmountMinor: 100_000,
      targetDate: null,
      plannedMonthlyContributionMinor: null,
      accumulatedBalanceMinor: 0,
      suggestedMonthlyContributionMinor: null,
      progressPercentBps: 0,
      status: "ACTIVE",
      completedAt: null,
      cancelledAt: null,
      cancellationReason: null,
      activeSchedule: null,
      createdByUserId: USER_ID,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    const cleanRule: RecurrenceRuleDto = {
      id: RULE_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      description: "Assinatura Revista",
      entryKind: "EXPENSE",
      accountNature: "FIXED_CONTRACT",
      defaultAmountMinor: 4_500,
      currencyCode: "BRL",
      frequency: "MONTHLY",
      customIntervalUnit: null,
      customIntervalValue: null,
      nominalDay: 10,
      semiMonthlySecondDay: null,
      weekday: null,
      shortMonthPolicy: "LAST_CALENDAR_DAY",
      weekendPolicy: "KEEP",
      startDate: "2026-12-10",
      endDate: null,
      pausedAt: null,
      endedAt: null,
      expectedAccountId: null,
      categoryId: CAT_EXP_ID,
      subcategoryId: null,
      notes: null,
      status: "ACTIVE",
      amountMode: "FIXED",
      indexation: null,
      deviationDismissedUntil: null,
      createdByUserId: USER_ID,
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();

        if (url.includes(`/contexts/${CTX_ID}/credit-cards`) && method === "GET") {
          return ok([cleanCard]);
        }
        if (url.endsWith(`/credit-cards/${CARD_ID}`) && method === "DELETE") {
          deletedCardId = CARD_ID;
          return new Response(null, { status: 204 });
        }
        if (url.endsWith(`/credit-card-invoices/${INV_OPEN_ID}`)) {
          return ok(invoiceDetail);
        }
        if (url.endsWith(`/credit-cards/${CARD_ID}/invoices`)) {
          return ok([invoiceDetail.invoice]);
        }
        if (
          url.endsWith(`/credit-card-purchases/${PURCHASE_ID}`) &&
          method === "DELETE"
        ) {
          deletedPurchaseId = PURCHASE_ID;
          return new Response(null, { status: 204 });
        }
        if (url.includes("/scheduled-contributions")) return ok([]);
        if (url.includes("/balances-summary")) return ok(null);
        if (url.includes(`/contexts/${CTX_ID}/reserves`)) return ok([cleanReserve]);
        if (url.endsWith(`/reserves/${RESERVE_ID}`) && method === "DELETE") {
          deletedReserveId = RESERVE_ID;
          return new Response(null, { status: 204 });
        }
        if (url.includes(`/contexts/${CTX_ID}/recurrences`)) return ok([cleanRule]);
        if (url.endsWith(`/recurrences/${RULE_ID}`) && method === "DELETE") {
          deletedRuleId = RULE_ID;
          return ok({ deletedRecurrenceId: RULE_ID, deletedOpenEntriesCount: 2 });
        }

        const base = mockBaseWorkspace(url);
        if (base) return base;
        return ok([]);
      }),
    );

    // 1) Cartão limpo
    renderWithProviders(<CreditCardsPage />);
    fireEvent.click(
      await screen.findByRole("button", { name: /Excluir cartão Black Zero/i }),
    );
    fireEvent.click(
      within(
        await screen.findByRole("dialog", {
          name: /Excluir definitivamente cartão/i,
        }),
      ).getByRole("button", { name: /Excluir definitivamente/i }),
    );
    await waitFor(() => expect(deletedCardId).toBe(CARD_ID));

    // 2) Compra na fatura aberta
    cleanup();
    renderWithProviders(<InvoiceDetailPage invoiceId={INV_OPEN_ID} />);
    expect(
      await screen.findByRole("button", { name: /Editar compra Mouse Bluetooth/i }),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: /Excluir compra Mouse Bluetooth/i }),
    );
    fireEvent.click(
      within(
        await screen.findByRole("dialog", {
          name: /Excluir definitivamente compra/i,
        }),
      ).getByRole("button", { name: /Excluir definitivamente/i }),
    );
    await waitFor(() => expect(deletedPurchaseId).toBe(PURCHASE_ID));

    // 3) Reserva limpa
    cleanup();
    renderWithProviders(<ReservesPage />);
    fireEvent.click(
      await screen.findByRole("button", { name: /Excluir reserva Reserva Limpa/i }),
    );
    fireEvent.click(
      within(
        await screen.findByRole("dialog", {
          name: /Excluir definitivamente reserva/i,
        }),
      ).getByRole("button", { name: /Excluir definitivamente/i }),
    );
    await waitFor(() => expect(deletedReserveId).toBe(RESERVE_ID));

    // 4) Recorrência
    cleanup();
    renderWithProviders(<RecurrencesPage />);
    fireEvent.click(
      await screen.findByRole("button", { name: /Excluir Assinatura Revista/i }),
    );
    fireEvent.click(
      within(
        await screen.findByRole("dialog", {
          name: /Excluir definitivamente regra recorrente/i,
        }),
      ).getByRole("button", { name: /Excluir definitivamente/i }),
    );
    await waitFor(() => expect(deletedRuleId).toBe(RULE_ID));

    // 5) Novos 8 tópicos no catálogo de ajuda
    const newTopics = [
      "account.paymentMethods",
      "entry.paymentMethod",
      "entry.categoryAsTitle",
      "transfer.paymentMethods",
      "governance.safeDeleteVsArchive",
      "card.editOrDeletePurchase",
      "planning.editOrDeleteRule",
      "owner.fullAutonomyScope",
    ] as const;
    for (const key of newTopics) {
      expect(HELP_CATALOG[key]).toBeDefined();
      expect(HELP_CATALOG[key].whatIs.length).toBeGreaterThan(15);
    }
  });

  it("AppShell ajusta Header no mobile com proteção anti-sobreposição (min-h adaptativo, flex-wrap, min-w-0 e popovers limitados ao viewport)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockBaseWorkspace(url);
        if (base) return base;
        return ok([]);
      }),
    );

    renderWithProviders(
      <AppShell>
        <div>Conteúdo Principal</div>
      </AppShell>,
    );

    const orgBtn = await screen.findByRole("button", {
      name: /Selecionar organização/i,
    });
    const ctxBtn = screen.getByRole("button", {
      name: /Alternar perfil financeiro/i,
    });
    const alertsBtn = screen.getByRole("button", {
      name: /Alertas financeiros/i,
    });
    const header = orgBtn.closest("header");
    expect(header).not.toBeNull();
    expect(header?.className).toContain("min-h-[var(--topbar-height)]");
    expect(header?.className).toContain("flex-wrap");
    expect(header?.className).toContain("sm:flex-nowrap");
    expect(header?.className).not.toMatch(/(^|\s)h-14(\s|$)/);

    // Context switcher ocupa linha dedicada no mobile (<sm) e volta para linha única em sm+
    const ctxGroup = ctxBtn.closest("div.order-3");
    expect(ctxGroup).not.toBeNull();
    expect(ctxGroup?.className).toContain("w-full");
    expect(ctxGroup?.className).toContain("sm:w-auto");
    expect(ctxGroup?.className).toContain("sm:order-2");

    // Grupo direito preserva shrink-0 para não colidir com o seletor de organização
    const rightGroup = alertsBtn.closest("div.shrink-0")?.parentElement;
    expect(rightGroup?.className).toContain("shrink-0");
    expect(rightGroup?.className).toContain("order-2");

    // Popovers fecham uns aos outros e têm largura limitada ao viewport no mobile
    fireEvent.click(ctxBtn);
    const ctxMenu = await screen.findByRole("menu", {
      name: /Perfis financeiros da organização/i,
    });
    expect(ctxMenu.className).toContain("max-w-[calc(100vw-1.5rem)]");

    fireEvent.click(alertsBtn);
    expect(
      screen.queryByRole("menu", { name: /Perfis financeiros da organização/i }),
    ).toBeNull();
    expect(await screen.findByText(/Alertas Financeiros/i)).toBeInTheDocument();
  });

  it("SafeDeleteConfirmModal entra em modo Exclusão protegida para RESOURCE_HAS_MOVEMENTS, PAYMENT_METHOD_IN_USE e INVOICE_NOT_OPEN_FOR_EDIT preservando contagens", async () => {
    const blockedCases = [
      {
        code: "RESOURCE_HAS_MOVEMENTS",
        msg: 'Não é possível excluir a conta "Nubank Casa" porque ela possui 4 vínculo(s) ativo(s). Arquive-a em vez de excluir.',
        itemName: "Nubank Casa",
        entityLabel: "esta conta",
      },
      {
        code: "PAYMENT_METHOD_IN_USE",
        msg: 'Não é possível excluir a forma de pagamento "PIX" porque ela está vinculada a 5 registro(s) históricos ou previstos. Inative-a em vez de excluir.',
        itemName: "PIX",
        entityLabel: "esta forma de pagamento",
      },
      {
        code: "INVOICE_NOT_OPEN_FOR_EDIT",
        msg: "Esta compra possui parcelas em fatura fechada, rolada ou paga e não pode ser excluída.",
        itemName: "Compra Notebook",
        entityLabel: "esta compra no cartão",
      },
    ];

    for (const c of blockedCases) {
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: RequestInfo | URL) => {
          const base = mockBaseWorkspace(String(input));
          if (base) return base;
          return ok([]);
        }),
      );
      const humanized = humanizeApiError({
        error: {
          code: c.code,
          message: c.msg,
          status: 422,
          requestId: "req_safe_del",
        },
      });
      const onClose = vi.fn();
      const onConfirmDelete = vi.fn().mockRejectedValue(
        new AppUiError(humanized.message, {
          code: humanized.code,
          fieldErrors: humanized.fieldErrors,
        }),
      );

      renderWithProviders(
        <SafeDeleteConfirmModal
          open
          onClose={onClose}
          entityLabel={c.entityLabel}
          itemName={c.itemName}
          onConfirmDelete={onConfirmDelete}
        />,
      );

      fireEvent.click(
        screen.getByRole("button", { name: /Excluir definitivamente/i }),
      );

      expect(
        await screen.findByText(`Exclusão protegida para "${c.itemName}"`),
      ).toBeInTheDocument();
      expect(screen.getByText(c.msg)).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();

      cleanup();
    }
  });
});

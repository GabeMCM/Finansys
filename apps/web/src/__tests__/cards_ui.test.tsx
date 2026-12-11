import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import {
  type CreditCardDto,
  type CreditCardInvoiceDetailDto,
  type CreditCardInvoiceSummaryDto,
  ErrorCodeSchema,
} from "@finance/contracts";
import { AuthProvider } from "@/app/providers/AuthProvider.tsx";
import { FinanceWorkspaceProvider } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { ThemeProvider } from "@/app/providers/ThemeProvider.tsx";
import { ToastProvider } from "@/app/providers/ToastProvider.tsx";
import { RouterProvider } from "@/app/router.tsx";
import { AuditLogPage } from "@/features/audit/AuditLogPage.tsx";
import { CreditCardsPage } from "@/features/cards/CreditCardsPage.tsx";
import { InvoiceDetailPage } from "@/features/cards/InvoiceDetailPage.tsx";
import { OverviewPage } from "@/features/overview/OverviewPage.tsx";
import { AppShell } from "@/shared/layout/AppShell.tsx";
import {
  humanizeApiError,
  humanizeAuditAction,
  humanizeAuditEntity,
  humanizeWarningText,
} from "@/shared/errors/humanizeError.ts";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const ORG_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CTX_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ACC_BRL_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const CAT_FOOD_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const USER_ID = "99999999-9999-4999-8999-999999999999";
const CARD_1_ID = "11111111-1111-4111-8111-111111111111";
const INV_FEB_ID = "22222222-2222-4222-8222-222222222202";
const INV_MAR_ID = "22222222-2222-4222-8222-222222222203";
const INV_APR_ID = "22222222-2222-4222-8222-222222222204";
const INV_MAY_ID = "22222222-2222-4222-8222-222222222205";
const PURCH_INT_ID = "33333333-3333-4333-8333-333333333301";
const PURCH_INST_ID = "33333333-3333-4333-8333-333333333302";
const RES_TRIP_ID = "44444444-4444-4444-8444-444444444401";

const TECHNICAL_LEAK_REGEX =
  /(\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b|\b(?:400|401|403|404|409|422|429|500|502|503)(?!,\d{2})\b|CREDIT_CARD_BLOCKED|INVOICE_IMMUTABLE|INVOICE_PAYMENT_EXCEEDS|INVOICE_ALREADY_ROLLED|INVOICE_CANNOT_REOPEN|INSTALLMENT_NOT_ANTICIPATABLE|CREDIT_CARD_LIMIT_EXCEEDED|PURCHASE_INSTALLMENT|ROLLOVER_PRINCIPAL|ROLLOVER_CHARGE|FX_ADJUSTMENT|ANTICIPATION_DISCOUNT|CREDIT_CARRYOVER|PARTIALLY_PAID|ROLLED_OVER|INVOICE_UTILIZATION|ERR_|SQLSTATE|TypeError|ZodError)/i;

function ok(data: unknown, status = 200, warnings: unknown[] = []) {
  return new Response(
    JSON.stringify({
      data,
      meta: { requestId: "req_cards_test", warnings },
    }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

function paginatedOk(data: unknown[]) {
  return new Response(
    JSON.stringify({
      data,
      pagination: { page: 1, pageSize: 30, totalItems: data.length, totalPages: 1 },
      meta: { requestId: "req_cards_page", warnings: [] },
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

const INV_FEB_PAID: CreditCardInvoiceSummaryDto = {
  id: INV_FEB_ID,
  organizationId: ORG_ID,
  contextId: CTX_ID,
  creditCardId: CARD_1_ID,
  referenceYear: 2026,
  referenceMonth: 2,
  referenceYearMonth: "2026-02",
  closingDate: "2026-01-20",
  dueDate: "2026-02-05",
  currencyCode: "BRL",
  status: "PAID",
  effectiveStatus: "PAID",
  totalAmountMinor: 50000,
  paidAmountMinor: 50000,
  remainingAmountMinor: 0,
  creditBalanceMinor: 0,
  closedAt: "2026-01-20T12:00:00.000Z",
  rolledFromInvoiceId: null,
  rolledToInvoiceId: null,
  paidAt: "2026-02-05T12:00:00.000Z",
};

const INV_MAR_CLOSED: CreditCardInvoiceSummaryDto = {
  id: INV_MAR_ID,
  organizationId: ORG_ID,
  contextId: CTX_ID,
  creditCardId: CARD_1_ID,
  referenceYear: 2026,
  referenceMonth: 3,
  referenceYearMonth: "2026-03",
  closingDate: "2026-02-20",
  dueDate: "2026-03-05",
  currencyCode: "BRL",
  status: "CLOSED",
  effectiveStatus: "CLOSED",
  totalAmountMinor: 100000,
  paidAmountMinor: 0,
  remainingAmountMinor: 100000,
  creditBalanceMinor: 0,
  closedAt: "2026-02-20T12:00:00.000Z",
  rolledFromInvoiceId: INV_FEB_ID,
  rolledToInvoiceId: null,
  paidAt: null,
};

const INV_APR_OPEN: CreditCardInvoiceSummaryDto = {
  id: INV_APR_ID,
  organizationId: ORG_ID,
  contextId: CTX_ID,
  creditCardId: CARD_1_ID,
  referenceYear: 2026,
  referenceMonth: 4,
  referenceYearMonth: "2026-04",
  closingDate: "2026-03-20",
  dueDate: "2026-04-05",
  currencyCode: "BRL",
  status: "OPEN",
  effectiveStatus: "OPEN",
  totalAmountMinor: 20000,
  paidAmountMinor: 0,
  remainingAmountMinor: 20000,
  creditBalanceMinor: 0,
  closedAt: null,
  rolledFromInvoiceId: null,
  rolledToInvoiceId: null,
  paidAt: null,
};

const INV_MAY_OPEN: CreditCardInvoiceSummaryDto = {
  id: INV_MAY_ID,
  organizationId: ORG_ID,
  contextId: CTX_ID,
  creditCardId: CARD_1_ID,
  referenceYear: 2026,
  referenceMonth: 5,
  referenceYearMonth: "2026-05",
  closingDate: "2026-04-20",
  dueDate: "2026-05-05",
  currencyCode: "BRL",
  status: "OPEN",
  effectiveStatus: "OPEN",
  totalAmountMinor: 20000,
  paidAmountMinor: 0,
  remainingAmountMinor: 20000,
  creditBalanceMinor: 0,
  closedAt: null,
  rolledFromInvoiceId: null,
  rolledToInvoiceId: null,
  paidAt: null,
};

const SAMPLE_CARD: CreditCardDto = {
  id: CARD_1_ID,
  organizationId: ORG_ID,
  contextId: CTX_ID,
  name: "Cartão Principal",
  issuer: "Itaú",
  holderName: "Carlos Silva",
  lastFourDigits: "4821",
  currencyCode: "BRL",
  creditLimitMinor: 200000,
  usedLimitMinor: 140000,
  availableLimitMinor: 60000,
  isLimitExceeded: false,
  exceededByMinor: 0,
  closingDay: 20,
  dueDay: 5,
  defaultPaymentAccountId: ACC_BRL_ID,
  defaultMonthlyInterestRate: "10.000000",
  defaultFineRate: "2.000000",
  defaultIofDailyRate: "0.008200",
  defaultIofAdditionalRate: "0.380000",
  status: "ACTIVE",
  currentInvoiceSummary: INV_MAR_CLOSED,
  createdByUserId: USER_ID,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-02-20T00:00:00.000Z",
};

const SAMPLE_INVOICE_MAR_DETAIL: CreditCardInvoiceDetailDto = {
  invoice: INV_MAR_CLOSED,
  card: SAMPLE_CARD,
  items: [
    {
      id: "55555555-5555-4555-8555-555555555501",
      organizationId: ORG_ID,
      contextId: CTX_ID,
      creditCardId: CARD_1_ID,
      invoiceId: INV_MAR_ID,
      purchaseId: PURCH_INT_ID,
      itemType: "PURCHASE_INSTALLMENT",
      installmentNo: 1,
      totalInstallments: 1,
      description: "Amazon AWS",
      amountMinor: 50000,
      currencyCode: "BRL",
      categoryId: CAT_FOOD_ID,
      subcategoryId: null,
      occurredDate: "2026-02-12",
      dreEligible: true,
      metadata: {},
      status: "ACTIVE",
      isInternational: true,
      originalAmountMinor: 10000,
      originalCurrencyCode: "USD",
      initialExchangeRate: "5.00000000",
      createdAt: "2026-02-12T10:00:00.000Z",
    },
    {
      id: "55555555-5555-4555-8555-555555555502",
      organizationId: ORG_ID,
      contextId: CTX_ID,
      creditCardId: CARD_1_ID,
      invoiceId: INV_MAR_ID,
      purchaseId: null,
      itemType: "ROLLOVER_PRINCIPAL",
      installmentNo: null,
      totalInstallments: null,
      description: "Principal rolado de Fevereiro/2026",
      amountMinor: 40000,
      currencyCode: "BRL",
      categoryId: null,
      subcategoryId: null,
      occurredDate: "2026-02-05",
      dreEligible: false,
      metadata: {},
      status: "ACTIVE",
      createdAt: "2026-02-05T10:00:00.000Z",
    },
    {
      id: "55555555-5555-4555-8555-555555555503",
      organizationId: ORG_ID,
      contextId: CTX_ID,
      creditCardId: CARD_1_ID,
      invoiceId: INV_MAR_ID,
      purchaseId: PURCH_INST_ID,
      itemType: "PURCHASE_INSTALLMENT",
      installmentNo: 1,
      totalInstallments: 3,
      description: "Notebook Dell",
      amountMinor: 10000,
      currencyCode: "BRL",
      categoryId: CAT_FOOD_ID,
      subcategoryId: null,
      occurredDate: "2026-02-15",
      dreEligible: true,
      metadata: {},
      status: "ACTIVE",
      createdAt: "2026-02-15T10:00:00.000Z",
    },
  ],
  payments: [],
  internationalPurchases: [
    {
      purchaseId: PURCH_INT_ID,
      description: "Amazon AWS",
      purchaseDate: "2026-02-12",
      originalAmountMinor: 10000,
      originalCurrencyCode: "USD",
      initialExchangeRate: "5.00000000",
      estimatedCardAmountMinor: 50000,
      fxAdjustmentMinor: 0,
      effectiveCardAmountMinor: 50000,
    },
  ],
};

function mockBaseWorkspace(
  url: string,
  role: "OWNER" | "OPERATOR" | "VIEWER" = "OWNER",
): Response | null {
  if (url.includes("/auth/refresh")) {
    return ok({
      accessToken: "jwt-cards",
      expiresIn: 900,
      activeOrganization: {
        id: ORG_ID,
        name: "Grupo Silva",
        slug: "grupo-silva",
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
        email: "carlos@silva.com.br",
        fullName: "Carlos Silva",
        preferredLocale: "pt-BR",
        preferredTimezone: "America/Sao_Paulo",
        status: "ACTIVE",
        emailVerifiedAt: "2026-01-01T00:00:00.000Z",
      },
      activeOrganization: {
        id: ORG_ID,
        name: "Grupo Silva",
        slug: "grupo-silva",
        baseCurrencyCode: "BRL",
        defaultTimezone: "America/Sao_Paulo",
        committedHorizonMode: "END_OF_MONTH",
        status: "ACTIVE",
        role,
      },
      organizations: [
        {
          id: ORG_ID,
          name: "Grupo Silva",
          slug: "grupo-silva",
          baseCurrencyCode: "BRL",
          defaultTimezone: "America/Sao_Paulo",
          committedHorizonMode: "END_OF_MONTH",
          status: "ACTIVE",
          role,
        },
      ],
      contextPermissions: {},
    });
  }
  if (url.includes("/contexts?includeArchived=false")) {
    return ok([
      {
        id: CTX_ID,
        organizationId: ORG_ID,
        name: "Pessoal",
        contextType: "PERSONAL",
        description: null,
        defaultCurrencyCode: "BRL",
        timezone: "America/Sao_Paulo",
        status: "ACTIVE",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
  }
  if (url.includes(`/contexts/${CTX_ID}/accounts`)) {
    return ok([
      {
        id: ACC_BRL_ID,
        organizationId: ORG_ID,
        contextId: CTX_ID,
        name: "Conta Corrente Principal",
        institution: "Itaú",
        accountType: "CHECKING",
        currencyCode: "BRL",
        initialBalanceMinor: 500000,
        initialBalanceDate: "2026-01-01",
        derivedCurrentBalanceMinor: 500000,
        isLiquid: true,
        status: "ACTIVE",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
  }
  if (url.includes(`/contexts/${CTX_ID}/categories`)) {
    return ok([
      {
        id: CAT_FOOD_ID,
        organizationId: ORG_ID,
        contextId: CTX_ID,
        parentId: null,
        name: "Alimentação",
        nature: "EXPENSE",
        systemCode: null,
        isActive: true,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
  }
  if (url.endsWith("/currencies")) {
    return ok([
      { code: "BRL", name: "Real Brasileiro", symbol: "R$", minorUnits: 2, isActive: true },
      { code: "USD", name: "Dólar Americano", symbol: "$", minorUnits: 2, isActive: true },
      { code: "EUR", name: "Euro", symbol: "€", minorUnits: 2, isActive: true },
    ]);
  }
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

describe("Etapa 5 UI — Cartões de Crédito, Faturas, Parcelamentos 120x, Rolagem & Câmbio", () => {
  it("AppShell ativa Cartões & Faturas no grupo Operacional e QuickEntryDrawer exibe atalho sutil de cartão", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockBaseWorkspace(url, "OWNER");
        if (base) return base;
        return ok([]);
      }),
    );

    renderWithProviders(
      <AppShell>
        <div>Conteúdo</div>
      </AppShell>,
    );

    const sidebar = await screen.findByLabelText("Módulos operacionais");
    expect(within(sidebar).getByText("Cartões & Faturas")).toBeInTheDocument();
    expect(screen.getByText("Relatórios & Resultado (DRE)")).toBeInTheDocument();

    // Aguarda sessão e workspace carregarem antes do atalho global N
    await screen.findByText(/Proprietário · BRL/i);
    fireEvent.keyDown(window, { key: "n" });
    expect(
      await screen.findByRole("button", {
        name: /Compra no cartão\? Registrar no cartão/i,
      }),
    ).toBeInTheDocument();
  });

  it("CreditCardsPage exibe barra de consumo do limite (role=progressbar) e cria cartão via CardDrawer", async () => {
    let createdPayload: Record<string, unknown> | null = null;
    const cardsList: CreditCardDto[] = [SAMPLE_CARD];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const base = mockBaseWorkspace(url, "OWNER");
        if (base) return base;

        if (
          url.includes(`/contexts/${CTX_ID}/credit-cards`) &&
          init?.method === "POST"
        ) {
          createdPayload = JSON.parse(String(init.body));
          const created: CreditCardDto = {
            ...SAMPLE_CARD,
            id: "11111111-1111-4111-8111-111111111199",
            name: String(createdPayload?.name ?? "Nubank Empresa"),
            creditLimitMinor: Number(createdPayload?.creditLimitMinor ?? 500000),
            usedLimitMinor: 0,
            availableLimitMinor: Number(createdPayload?.creditLimitMinor ?? 500000),
            currentInvoiceSummary: null,
          };
          cardsList.push(created);
          return ok(created, 201);
        }

        if (url.includes(`/contexts/${CTX_ID}/credit-cards`)) {
          return ok([...cardsList]);
        }

        return ok([]);
      }),
    );

    renderWithProviders(<CreditCardsPage />);

    expect(await screen.findByText("Cartão Principal")).toBeInTheDocument();
    const progressBar = screen.getByRole("progressbar", {
      name: /Consumo do limite do cartão Cartão Principal/i,
    });
    expect(progressBar).toHaveAttribute("aria-valuenow", "70");
    expect(screen.getByText(/Corte: dia 20 · Vencimento: dia 05/i)).toBeInTheDocument();
    expect(screen.getByText(/Fatura atual · Março\/2026/i)).toBeInTheDocument();

    // Abre CardDrawer para criar novo cartão
    fireEvent.click(screen.getByRole("button", { name: /Novo cartão/i }));
    expect(
      await screen.findByRole("heading", { name: /Novo Cartão de Crédito/i }),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Nome do cartão/i), {
      target: { value: "Nubank Empresa" },
    });
    fireEvent.change(screen.getByLabelText(/Limite total de crédito/i), {
      target: { value: "5.000,00" },
    });

    // Expande parâmetros de encargos opcionais
    fireEvent.click(
      screen.getByRole("button", {
        name: /Taxas opcionais se deixar saldo em aberto/i,
      }),
    );
    fireEvent.change(screen.getByLabelText(/Juros rotativo mensal/i), {
      target: { value: "12,50" },
    });

    fireEvent.click(
      screen.getByRole("button", { name: /Cadastrar cartão/i }),
    );

    expect(await screen.findByText("Nubank Empresa")).toBeInTheDocument();
    expect(createdPayload).toMatchObject({
      name: "Nubank Empresa",
      creditLimitMinor: 500000,
      defaultMonthlyInterestRate: "12.50",
    });
  });

  it("CardPurchaseDrawer calcula parcelamento sem dízimas (1..120x), suporta compra internacional, reabertura retroativa e limite excedido não-bloqueante", async () => {
    let purchasePayload: Record<string, unknown> | null = null;
    let reopenedCalled = false;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const base = mockBaseWorkspace(url, "OWNER");
        if (base) return base;

        if (url.includes(`/contexts/${CTX_ID}/credit-cards`)) {
          return ok([SAMPLE_CARD]);
        }
        if (url.includes("/resolve-target-invoice")) {
          return ok({
            suggestedPeriod: {
              referenceYear: 2026,
              referenceMonth: 3,
              referenceYearMonth: "2026-03",
              closingDate: "2026-02-20",
              dueDate: "2026-03-05",
              suggestedInvoiceId: INV_MAR_ID,
              suggestedInvoiceStatus: reopenedCalled ? "OPEN" : "CLOSED",
            },
            availableOpenInvoices: [INV_APR_OPEN, INV_MAY_OPEN],
          });
        }
        if (url.includes(`/credit-card-invoices/${INV_MAR_ID}/reopen`)) {
          reopenedCalled = true;
          return ok({ ...INV_MAR_CLOSED, status: "OPEN", effectiveStatus: "OPEN" });
        }
        if (url.includes("/currencies/convert")) {
          return ok({
            sourceAmountMinor: 10000,
            sourceCurrencyCode: "USD",
            targetAmountMinor: 50000,
            targetCurrencyCode: "BRL",
            appliedRate: "5.00000000",
            rateDate: "2026-02-12",
            source: "BCB_PTAX",
            isFallbackHoliday: false,
            effectiveFromDate: "2026-02-12",
          });
        }
        if (
          url.includes(`/credit-cards/${CARD_1_ID}/purchases`) &&
          init?.method === "POST"
        ) {
          purchasePayload = JSON.parse(String(init.body));
          return ok(
            {
              purchase: {
                id: PURCH_INST_ID,
                organizationId: ORG_ID,
                contextId: CTX_ID,
                creditCardId: CARD_1_ID,
                categoryId: CAT_FOOD_ID,
                subcategoryId: null,
                description: String(purchasePayload?.description ?? "Compra"),
                notes: null,
                purchaseDate: String(purchasePayload?.purchaseDate ?? "2026-02-12"),
                currencyCode: "BRL",
                totalAmountMinor: 100000,
                originalAmountMinor: 100000,
                originalCurrencyCode: "BRL",
                initialExchangeRate: "1.00000000",
                exchangeRateId: null,
                isInternational: false,
                installmentsCount: 3,
                status: "ACTIVE",
                cancelledAt: null,
                cancellationReason: null,
                createdByUserId: USER_ID,
                createdAt: "2026-02-12T10:00:00.000Z",
                updatedAt: "2026-02-12T10:00:00.000Z",
              },
              items: [],
              card: {
                ...SAMPLE_CARD,
                usedLimitMinor: 240000,
                availableLimitMinor: -40000,
                isLimitExceeded: true,
                exceededByMinor: 40000,
              },
            },
            201,
            [
              {
                code: "CREDIT_CARD_LIMIT_EXCEEDED",
                message: "CREDIT_CARD_LIMIT_EXCEEDED raw",
                contextId: CTX_ID,
                deficitMinor: 40000,
                currencyCode: "BRL",
                metadata: { cardName: "Cartão Principal" },
              },
            ],
          );
        }
        return ok([]);
      }),
    );

    renderWithProviders(<CreditCardsPage />);

    const purchaseBtns = await screen.findAllByRole("button", {
      name: /^Nova compra$/i,
    });
    fireEvent.click(purchaseBtns[0]);

    expect(
      await screen.findByRole("heading", { name: /Nova Compra no Cartão/i }),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Descrição/i), {
      target: { value: "Smartphone" },
    });
    fireEvent.change(screen.getByLabelText(/Valor total da compra/i), {
      target: { value: "100,00" },
    });

    // Prévia sem dízimas em 3x: R$ 33,34 + 2x R$ 33,33
    fireEvent.click(screen.getByRole("button", { name: "3x" }));
    expect(await screen.findByText(/33,34/)).toBeInTheDocument();
    expect(screen.getByText(/33,33/)).toBeInTheDocument();

    // Suporta até 120x
    fireEvent.change(screen.getByLabelText(/Número de parcelas/i), {
      target: { value: "120" },
    });
    expect(
      (screen.getByLabelText(/Número de parcelas/i) as HTMLInputElement).value,
    ).toBe("120");
    fireEvent.click(screen.getByRole("button", { name: "3x" }));

    // Reabertura inline de fatura fechada sugerida
    const reopenShortcut = await screen.findByRole("button", {
      name: /Reabrir Mar\/26 e lançar nela/i,
    });
    fireEvent.click(reopenShortcut);
    await waitFor(() => expect(reopenedCalled).toBe(true));

    // Valor acima do limite disponível (R$ 600,00) exibe aviso mas mantém botão habilitado
    fireEvent.change(screen.getByLabelText(/Valor total da compra/i), {
      target: { value: "1.000,00" },
    });
    expect(
      await screen.findByText(/Esta compra excede seu limite disponível atual/i),
    ).toBeInTheDocument();
    const confirmBtn = screen.getByRole("button", { name: /Confirmar Compra/i });
    expect(confirmBtn).not.toBeDisabled();

    // Testa toggle Internacional USD -> BRL
    fireEvent.click(screen.getByRole("radio", { name: /Internacional/i }));
    fireEvent.change(screen.getByLabelText(/Valor na moeda original/i), {
      target: { value: "100,00" },
    });
    expect(
      await screen.findByText(/1 USD = 5,0000 BRL/i),
    ).toBeInTheDocument();

    fireEvent.click(confirmBtn);
    await waitFor(() => expect(purchasePayload).not.toBeNull());
    expect(purchasePayload).toMatchObject({
      description: "Smartphone",
      originalAmountMinor: 10000,
      originalCurrencyCode: "USD",
      installmentsCount: 3,
      targetInvoiceId: INV_MAR_ID,
    });
  });

  it("InvoiceDetailPage exibe fita de faturas, Neutro no DRE, reabertura em 1 clique, conferência cambial, antecipação e estorno", async () => {
    let reopenHit = false;
    let fxPayload: Record<string, unknown> | null = null;
    let anticipatePayload: Record<string, unknown> | null = null;
    let anticipatableCalls = 0;
    let nPlusOneDetailCalls = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const base = mockBaseWorkspace(url, "OWNER");
        if (base) return base;

        if (url.endsWith(`/credit-card-invoices/${INV_MAR_ID}`)) {
          return ok(SAMPLE_INVOICE_MAR_DETAIL);
        }
        if (
          url.endsWith(`/credit-card-invoices/${INV_APR_ID}`) ||
          url.endsWith(`/credit-card-invoices/${INV_MAY_ID}`)
        ) {
          nPlusOneDetailCalls += 1;
          return ok(SAMPLE_INVOICE_MAR_DETAIL);
        }
        if (
          url.endsWith(
            `/credit-card-purchases/${PURCH_INST_ID}/anticipatable-installments`,
          )
        ) {
          anticipatableCalls += 1;
          return ok({
            purchase: {
              id: PURCH_INST_ID,
              organizationId: ORG_ID,
              contextId: CTX_ID,
              creditCardId: CARD_1_ID,
              categoryId: CAT_FOOD_ID,
              subcategoryId: null,
              description: "Notebook Dell",
              notes: null,
              purchaseDate: "2026-02-15",
              currencyCode: "BRL",
              totalAmountMinor: 30000,
              originalAmountMinor: 30000,
              originalCurrencyCode: "BRL",
              initialExchangeRate: "1.00000000",
              exchangeRateId: null,
              isInternational: false,
              installmentsCount: 3,
              status: "ACTIVE",
              cancelledAt: null,
              cancellationReason: null,
              createdByUserId: USER_ID,
              createdAt: "2026-02-15T10:00:00.000Z",
              updatedAt: "2026-02-15T10:00:00.000Z",
            },
            installments: [
              {
                id: "55555555-5555-4555-8555-555555555504",
                installmentNo: 2,
                totalInstallments: 3,
                description: "Notebook Dell",
                amountMinor: 10000,
                currencyCode: "BRL",
                invoiceId: INV_APR_ID,
                invoiceReferenceYear: 2026,
                invoiceReferenceMonth: 4,
                invoiceReferenceYearMonth: "2026-04",
                invoiceClosingDate: "2026-03-20",
                invoiceDueDate: "2026-04-05",
                invoiceStatus: "OPEN",
              },
              {
                id: "55555555-5555-4555-8555-555555555505",
                installmentNo: 3,
                totalInstallments: 3,
                description: "Notebook Dell",
                amountMinor: 10000,
                currencyCode: "BRL",
                invoiceId: INV_MAY_ID,
                invoiceReferenceYear: 2026,
                invoiceReferenceMonth: 5,
                invoiceReferenceYearMonth: "2026-05",
                invoiceClosingDate: "2026-04-20",
                invoiceDueDate: "2026-05-05",
                invoiceStatus: "OPEN",
              },
            ],
            availableTargetInvoices: [INV_APR_OPEN, INV_MAY_OPEN],
          });
        }
        if (url.includes(`/credit-cards/${CARD_1_ID}/invoices`)) {
          return ok([INV_FEB_PAID, INV_MAR_CLOSED, INV_APR_OPEN, INV_MAY_OPEN]);
        }
        if (url.includes(`/credit-card-invoices/${INV_MAR_ID}/reopen`)) {
          reopenHit = true;
          return ok({ ...INV_MAR_CLOSED, status: "OPEN", effectiveStatus: "OPEN" });
        }
        if (
          url.includes(`/credit-card-invoices/${INV_MAR_ID}/fx-reconciliation`)
        ) {
          fxPayload = JSON.parse(String(init?.body));
          return ok(SAMPLE_INVOICE_MAR_DETAIL);
        }
        if (
          url.includes(`/credit-card-purchases/${PURCH_INST_ID}/anticipate`)
        ) {
          anticipatePayload = JSON.parse(String(init?.body));
          return ok({
            movedItems: [],
            discountItem: null,
            targetInvoice: INV_APR_OPEN,
            card: SAMPLE_CARD,
          });
        }
        return ok([]);
      }),
    );

    renderWithProviders(<InvoiceDetailPage invoiceId={INV_MAR_ID} />);

    expect(
      await screen.findByText(/Fatura de Março\/2026 \(Venc\. 05\/03\/2026\)/i),
    ).toBeInTheDocument();

    // Fita cronológica
    const ribbon = screen.getByLabelText(/Linha do tempo de faturas/i);
    expect(within(ribbon).getByText("Fev/26")).toBeInTheDocument();
    expect(within(ribbon).getByText("Mar/26")).toBeInTheDocument();
    expect(within(ribbon).getByText("Abr/26")).toBeInTheDocument();

    // Selo explícito Neutro no DRE para principal rolado
    expect(screen.getAllByText(/Neutro no DRE/i).length).toBeGreaterThanOrEqual(1);

    // Reabertura em 1 clique
    const reopenBtn = screen.getByRole("button", { name: /Reabrir fatura/i });
    fireEvent.click(reopenBtn);
    await waitFor(() => expect(reopenHit).toBe(true));

    // Conferência cambial
    fireEvent.click(
      screen.getByRole("button", { name: /Conferir câmbio agora/i }),
    );
    const fxInput = await screen.findByLabelText(
      /Valor final cobrado na fatura/i,
    );
    fireEvent.change(fxInput, { target: { value: "532,40" } });
    expect(await screen.findByText(/\+R\$\s*32,40/)).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: /Confirmar Ajuste Cambial/i }),
    );
    await waitFor(() => expect(fxPayload).not.toBeNull());
    expect(fxPayload).toMatchObject({
      items: [{ purchaseId: PURCH_INT_ID, finalCardAmountMinor: 53240 }],
    });

    // Antecipação de parcelas com desconto
    fireEvent.click(screen.getByRole("button", { name: /Antecipar/i }));
    expect(
      await screen.findByText(/03\/03/),
    ).toBeInTheDocument();
    const discountInput = screen.getByLabelText(
      /Desconto obtido na antecipação/i,
    );
    fireEvent.change(discountInput, { target: { value: "15,00" } });
    fireEvent.click(
      screen.getByRole("button", { name: /Confirmar Antecipação/i }),
    );
    await waitFor(() => expect(anticipatePayload).not.toBeNull());
    expect(anticipatableCalls).toBe(1);
    expect(nPlusOneDetailCalls).toBe(0);
    expect(anticipatePayload).toMatchObject({
      installmentNos: [3],
      targetInvoiceId: INV_APR_ID,
      discountMinor: 1500,
    });
  });

  it("PayInvoiceDrawer suporta quitação com Reserva (PD-06) e rolagem parcial com 4 encargos editáveis + Zerar encargos (PD-03)", async () => {
    let rolloverPayload: Record<string, unknown> | null = null;
    let payPayload: Record<string, unknown> | null = null;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const base = mockBaseWorkspace(url, "OWNER");
        if (base) return base;

        if (url.includes(`/contexts/${CTX_ID}/reserves`)) {
          return ok([
            {
              id: RES_TRIP_ID,
              organizationId: ORG_ID,
              contextId: CTX_ID,
              linkedAccountId: ACC_BRL_ID,
              linkedAccountName: "Conta Corrente Principal",
              linkedAccountIsLiquid: true,
              name: "Reserva Viagem",
              description: null,
              currencyCode: "BRL",
              targetAmountMinor: 300000,
              targetDate: null,
              plannedMonthlyContributionMinor: null,
              accumulatedBalanceMinor: 200000,
              suggestedMonthlyContributionMinor: null,
              progressPercentBps: 6666,
              status: "ACTIVE",
              completedAt: null,
              cancelledAt: null,
              cancellationReason: null,
              activeSchedule: null,
              createdByUserId: USER_ID,
              createdAt: "2026-01-01T00:00:00.000Z",
              updatedAt: "2026-01-01T00:00:00.000Z",
            },
          ]);
        }
        if (url.endsWith(`/credit-card-invoices/${INV_MAR_ID}`)) {
          return ok(SAMPLE_INVOICE_MAR_DETAIL);
        }
        if (url.includes(`/credit-cards/${CARD_1_ID}/invoices`)) {
          return ok([INV_MAR_CLOSED, INV_APR_OPEN]);
        }
        if (url.includes(`/credit-card-invoices/${INV_MAR_ID}/rollover-preview`)) {
          return ok({
            currentInvoiceId: INV_MAR_ID,
            nextInvoiceId: INV_APR_ID,
            nextDueDate: "2026-04-05",
            remainingBeforePaymentMinor: 100000,
            paidAmountMinor: 60000,
            rolledPrincipalMinor: 40000,
            daysBetweenDueDates: 31,
            suggestedFineMinor: 800,
            suggestedInterestMinor: 4133,
            suggestedIofAdditionalMinor: 152,
            suggestedIofDailyMinor: 102,
            suggestedTotalChargesMinor: 5187,
            suggestedNextInvoiceAdditionMinor: 45187,
          });
        }
        if (url.includes(`/credit-card-invoices/${INV_MAR_ID}/rollover`)) {
          rolloverPayload = JSON.parse(String(init?.body));
          return ok({
            rolledInvoice: { ...INV_MAR_CLOSED, status: "ROLLED_OVER" },
            nextInvoice: INV_APR_OPEN,
            payment: null,
            principalItem: SAMPLE_INVOICE_MAR_DETAIL.items[1],
            chargesItem: null,
            card: SAMPLE_CARD,
          });
        }
        if (url.includes(`/credit-card-invoices/${INV_MAR_ID}/pay`)) {
          payPayload = JSON.parse(String(init?.body));
          return ok({
            invoice: { ...INV_MAR_CLOSED, status: "PAID", remainingAmountMinor: 0 },
            payment: {
              id: "66666666-6666-4666-8666-666666666601",
              organizationId: ORG_ID,
              contextId: CTX_ID,
              creditCardId: CARD_1_ID,
              invoiceId: INV_MAR_ID,
              accountId: ACC_BRL_ID,
              ledgerMovementId: "77777777-7777-4777-8777-777777777701",
              reserveId: RES_TRIP_ID,
              reserveMovementId: "88888888-8888-4888-8888-888888888801",
              amountMinor: 100000,
              currencyCode: "BRL",
              paymentDate: "2026-03-05",
              paymentKind: "FULL",
              notes: null,
              status: "COMPLETED",
              reversedAt: null,
              reversalReason: null,
              createdByUserId: USER_ID,
              createdAt: "2026-03-05T10:00:00.000Z",
            },
            ledgerMovement: {},
            reserveMovement: null,
            card: SAMPLE_CARD,
          }, 201);
        }
        return ok([]);
      }),
    );

    renderWithProviders(<InvoiceDetailPage invoiceId={INV_MAR_ID} />);

    fireEvent.click(
      await screen.findByRole("button", { name: /Pagar \/ Rolar fatura/i }),
    );

    // 1. Testa integração com Reserva Financeira (PD-06)
    const useReserveCheck = await screen.findByLabelText(
      /Quitar utilizando uma Reserva Financeira/i,
    );
    fireEvent.click(useReserveCheck);
    expect(
      await screen.findByText(/O Saldo Livre não sofre redução dupla/i),
    ).toBeInTheDocument();

    // 2. Testa Rolagem Parcial + 4 encargos editáveis + Zerar encargos
    fireEvent.change(screen.getByLabelText(/Valor pago agora/i), {
      target: { value: "600,00" },
    });

    expect(
      await screen.findByText(/Principal rolado para a próxima fatura/i),
    ).toBeInTheDocument();

    const fineInput = await screen.findByLabelText(/Multa \(/i);
    await waitFor(() =>
      expect((fineInput as HTMLInputElement).value).toBe("8,00")
    );

    // Zerar encargos em 1 clique
    fireEvent.click(screen.getByRole("button", { name: /Zerar encargos/i }));
    expect((fineInput as HTMLInputElement).value).toBe("0,00");

    // Edita juros manualmente para R$ 45,00
    const interestInput = screen.getByLabelText(/Juros rotativos pro-rata/i);
    fireEvent.change(interestInput, { target: { value: "45,00" } });

    fireEvent.click(
      screen.getByRole("button", { name: /Confirmar Pagamento & Rolagem/i }),
    );

    await waitFor(() => expect(rolloverPayload).not.toBeNull());
    expect(rolloverPayload).toMatchObject({
      accountId: ACC_BRL_ID,
      paidAmountMinor: 60000,
      reserveId: RES_TRIP_ID,
      fineMinor: 0,
      interestMinor: 4500,
      iofAdditionalMinor: 0,
      iofDailyMinor: 0,
    });
    expect(payPayload).toBeNull();
  });

  it("OverviewPage exibe Faturas de cartão do ciclo com atalhos Ver fatura e Pagar", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockBaseWorkspace(url, "OWNER");
        if (base) return base;
        if (url.includes(`/contexts/${CTX_ID}/credit-cards`)) {
          return ok([SAMPLE_CARD]);
        }
        if (url.includes("/balances-summary")) {
          return ok({
            contextId: CTX_ID,
            currencyCode: "BRL",
            bankBalanceMinor: 500000,
            liquidBankBalanceMinor: 500000,
            illiquidBankBalanceMinor: 0,
            reservedBalanceMinor: 0,
            committedBalanceMinor: 100000,
            freeBalanceMinor: 400000,
            activeAccountsCount: 1,
            activeReservesCount: 0,
            committedCount: 1,
            currencyBreakdowns: [],
            activeWarnings: [],
          });
        }
        if (url.includes("/entries")) {
          return paginatedOk([]);
        }
        return ok([]);
      }),
    );

    renderWithProviders(<OverviewPage />);

    expect(
      await screen.findByText(/Faturas de cartão do ciclo/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Cartão Principal · Março\/2026/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ver fatura/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Pagar$/i })).toBeInTheDocument();
  });

  it("Linguagem 100% Humana: ErrorCodes, CREDIT_CARD_LIMIT_EXCEEDED e AuditLogPage sem vazamento técnico", async () => {
    for (const code of ErrorCodeSchema.options) {
      const res = humanizeApiError({
        error: {
          code,
          message: `Raw ${code} HTTP 422 ${ORG_ID}`,
          status: 422,
          requestId: "req_cards_err",
        },
      });
      expect(res.message.length).toBeGreaterThan(15);
      expect(res.message).not.toMatch(TECHNICAL_LEAK_REGEX);
    }

    const limitWarn = humanizeWarningText({
      code: "CREDIT_CARD_LIMIT_EXCEEDED",
      message: "CREDIT_CARD_LIMIT_EXCEEDED raw",
      contextId: CTX_ID,
      deficitMinor: 25000,
      currencyCode: "BRL",
      metadata: { cardName: "Cartão Principal" },
    });
    expect(limitWarn).toContain("Cartão Principal");
    expect(limitWarn).toContain("250,00");
    expect(limitWarn).not.toMatch(TECHNICAL_LEAK_REGEX);

    const cardActions = [
      "CREDIT_CARD_CREATED",
      "CREDIT_CARD_UPDATED",
      "CREDIT_CARD_STATUS_CHANGED",
      "CREDIT_CARD_PURCHASE_CREATED",
      "CREDIT_CARD_PURCHASE_CANCELLED",
      "CREDIT_CARD_PURCHASE_REFUNDED",
      "CREDIT_CARD_INSTALLMENTS_ANTICIPATED",
      "CREDIT_CARD_INVOICE_CLOSED",
      "CREDIT_CARD_INVOICE_REOPENED",
      "CREDIT_CARD_FX_RECONCILED",
      "CREDIT_CARD_INVOICE_CREDIT_CREATED",
      "CREDIT_CARD_INVOICE_PAID",
      "CREDIT_CARD_INVOICE_ROLLED_OVER",
      "CREDIT_CARD_PAYMENT_REVERSED",
    ];
    for (const action of cardActions) {
      const label = humanizeAuditAction(action);
      expect(label).not.toBe("Operação registrada");
      expect(label).not.toMatch(TECHNICAL_LEAK_REGEX);
    }

    for (
      const ent of [
        "credit_card",
        "credit_card_purchase",
        "credit_card_invoice",
        "credit_card_invoice_item",
        "credit_card_payment",
      ]
    ) {
      const label = humanizeAuditEntity(ent);
      expect(label).not.toBe("Registro financeiro");
      expect(label).not.toMatch(TECHNICAL_LEAK_REGEX);
    }

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockBaseWorkspace(url, "OWNER");
        if (base) return base;
        if (url.includes("/audit-logs")) {
          return paginatedOk([
            {
              id: "99999999-1111-4111-8111-111111111111",
              organizationId: ORG_ID,
              contextId: CTX_ID,
              actorUserId: USER_ID,
              action: "CREDIT_CARD_INVOICE_ROLLED_OVER",
              entityType: "credit_card_invoice",
              entityId: INV_MAR_ID,
              beforeState: { status: "CLOSED" },
              afterState: {
                rolledPrincipalMinor: 40000,
                totalChargesMinor: 4500,
                paidAmountMinor: 60000,
              },
              metadata: {},
              occurredAt: "2026-03-05T12:00:00.000Z",
            },
          ]);
        }
        return ok([]);
      }),
    );

    const { container } = renderWithProviders(<AuditLogPage />);
    expect(
      await screen.findByText("Saldo restante jogado para a próxima fatura"),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Comparar/i }));
    expect(container.textContent).toContain("Principal rolado");
    expect(container.textContent).toContain("Encargos de rolagem");
    expect(container.textContent).not.toMatch(TECHNICAL_LEAK_REGEX);
  });

  it("RefundOrCreditModal lança estorno de compra e CreditCardsPage respeita RBAC de VIEWER", async () => {
    let refundPayload: Record<string, unknown> | null = null;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const base = mockBaseWorkspace(url, "OWNER");
        if (base) return base;

        if (url.endsWith(`/credit-card-invoices/${INV_MAR_ID}`)) {
          return ok(SAMPLE_INVOICE_MAR_DETAIL);
        }
        if (url.includes(`/credit-cards/${CARD_1_ID}/invoices`)) {
          return ok([INV_MAR_CLOSED, INV_APR_OPEN]);
        }
        if (
          url.includes(`/credit-card-purchases/${PURCH_INT_ID}/refund`) &&
          init?.method === "POST"
        ) {
          refundPayload = JSON.parse(String(init.body));
          return ok({
            purchase: { id: PURCH_INT_ID },
            refundItems: [],
            cancelledOpenItemsCount: 0,
            card: SAMPLE_CARD,
          }, 201);
        }
        return ok([]);
      }),
    );

    renderWithProviders(<InvoiceDetailPage invoiceId={INV_MAR_ID} />);
    const refundBtns = await screen.findAllByRole("button", {
      name: /^Estornar$/i,
    });
    fireEvent.click(refundBtns[0]);

    expect(
      await screen.findByRole("heading", { name: /Estornar Compra no Cartão/i }),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Motivo do estorno/i), {
      target: { value: "Cancelamento da assinatura anual" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Confirmar Estorno/i }));

    await waitFor(() => expect(refundPayload).not.toBeNull());
    expect(refundPayload).toMatchObject({
      targetInvoiceId: INV_APR_ID,
      reason: "Cancelamento da assinatura anual",
    });
  });

  it("CreditCardsPage respeita RBAC de VIEWER (somente leitura sem botões de mutação)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockBaseWorkspace(url, "VIEWER");
        if (base) return base;
        if (url.includes(`/contexts/${CTX_ID}/credit-cards`)) {
          return ok([SAMPLE_CARD]);
        }
        return ok([]);
      }),
    );

    renderWithProviders(<CreditCardsPage />);
    expect(await screen.findByText("Cartão Principal")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Novo cartão/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Nova compra$/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Pagar fatura/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Editar/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Ver fatura/i }),
    ).toBeInTheDocument();
  });
});

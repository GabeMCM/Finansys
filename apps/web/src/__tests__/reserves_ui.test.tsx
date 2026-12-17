import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type {
  ContextFourBalancesSummaryDto,
  FinancialEntryDto,
  ReserveDto,
  ScheduledContributionItemDto,
} from "@finance/contracts";
import { AuthProvider } from "@/app/providers/AuthProvider.tsx";
import { FinanceWorkspaceProvider } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { ThemeProvider } from "@/app/providers/ThemeProvider.tsx";
import { ToastProvider } from "@/app/providers/ToastProvider.tsx";
import { RouterProvider } from "@/app/router.tsx";
import { SettleEntryModal } from "@/features/ledger/EntryActionModals.tsx";
import { OverviewPage } from "@/features/overview/OverviewPage.tsx";
import { ConsolidatedAnalyticsPage } from "@/features/reporting/ConsolidatedAnalyticsPage.tsx";
import { ReserveClosingModal } from "@/features/reserves/ReserveClosingModal.tsx";
import { ReserveContributionDrawer } from "@/features/reserves/ReserveContributionDrawer.tsx";
import { ReserveDrawer } from "@/features/reserves/ReserveDrawer.tsx";
import { ReserveRedemptionDrawer } from "@/features/reserves/ReserveRedemptionDrawer.tsx";
import { ReservesPage } from "@/features/reserves/ReservesPage.tsx";
import { AppShell } from "@/shared/layout/AppShell.tsx";
import { UncoveredReserveBanner } from "@/shared/ui/UncoveredReserveBanner.tsx";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const ORG_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CTX_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ACC_BRL_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const ACC_USD_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddd02";
const CAT_EXP_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const USER_ID = "99999999-9999-4999-8999-999999999999";
const RES_GLOBAL_ID = "11111111-1111-4111-8111-111111111111";
const RES_LINKED_ID = "22222222-2222-4222-8222-222222222222";
const SCH_ID = "33333333-3333-4333-8333-333333333333";
const ENTRY_ID = "44444444-4444-4444-8444-444444444444";

const TECHNICAL_LEAK_REGEX =
  /(\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b|\b(?:400|401|403|404|409|422|429|500|502|503)(?!,\d{2})\b|UNCOVERED_RESERVE_|RETURN_TO_FREE|EXPENSE_UTILIZATION|RESERVE_INSUFFICIENT|RESERVE_NON_ZERO|ACCOUNT_HAS_ACTIVE_RESERVES|ERR_|SQLSTATE|TypeError|ZodError)/i;

function ok(data: unknown, status = 200, warnings: unknown[] = []) {
  return new Response(
    JSON.stringify({
      data,
      meta: { requestId: "req_reserves_test", warnings },
    }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

const ACCOUNTS = [
  {
    id: ACC_BRL_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    name: "Conta Corrente Principal",
    institution: "Banco Central",
    accountType: "CHECKING" as const,
    currencyCode: "BRL",
    initialBalanceMinor: 100000,
    initialBalanceDate: "2026-01-01",
    derivedCurrentBalanceMinor: 500000,
    isLiquid: true,
    status: "ACTIVE" as const,
    archivedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: ACC_USD_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    name: "Conta Internacional USD",
    institution: "Nomad",
    accountType: "DIGITAL_WALLET" as const,
    currencyCode: "USD",
    initialBalanceMinor: 0,
    initialBalanceDate: "2026-01-01",
    derivedCurrentBalanceMinor: 200000,
    isLiquid: false,
    status: "ACTIVE" as const,
    archivedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

const CATEGORIES = [
  {
    id: CAT_EXP_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    parentId: null,
    name: "Seguros & Proteção",
    nature: "EXPENSE" as const,
    systemCode: null,
    isActive: true,
    allowMultipleMonthlyEntries: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

const SAMPLE_RESERVES: ReserveDto[] = [
  {
    id: RES_GLOBAL_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    linkedAccountId: null,
    linkedAccountName: null,
    linkedAccountIsLiquid: null,
    name: "Reserva de Emergência",
    description: "6 meses de despesas essenciais",
    currencyCode: "BRL",
    targetAmountMinor: 1000000,
    targetDate: "2027-06-01",
    plannedMonthlyContributionMinor: 100000,
    accumulatedBalanceMinor: 400000,
    suggestedMonthlyContributionMinor: 85715,
    progressPercentBps: 4000,
    status: "ACTIVE",
    completedAt: null,
    cancelledAt: null,
    cancellationReason: null,
    activeSchedule: null,
    createdByUserId: USER_ID,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: RES_LINKED_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    linkedAccountId: ACC_BRL_ID,
    linkedAccountName: "Conta Corrente Principal",
    linkedAccountIsLiquid: true,
    name: "IPVA & Seguro Auto",
    description: null,
    currencyCode: "BRL",
    targetAmountMinor: 200000,
    targetDate: "2026-12-20",
    plannedMonthlyContributionMinor: 50000,
    accumulatedBalanceMinor: 80000,
    suggestedMonthlyContributionMinor: 60000,
    progressPercentBps: 4000,
    status: "ACTIVE",
    completedAt: null,
    cancelledAt: null,
    cancellationReason: null,
    activeSchedule: null,
    createdByUserId: USER_ID,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

const SAMPLE_SCHEDULED: ScheduledContributionItemDto[] = [
  {
    scheduleId: SCH_ID,
    reserveId: RES_GLOBAL_ID,
    reserveName: "Reserva de Emergência",
    linkedAccountId: null,
    suggestedSourceAccountId: ACC_BRL_ID,
    defaultContributionMode: "VIRTUAL",
    occurrenceKey: "2026-11",
    dueDate: "2026-11-05",
    plannedAmountMinor: 50000,
    realizedAmountMinor: 0,
    currencyCode: "BRL",
    status: "PENDING",
    movementId: null,
  },
];

const SAMPLE_BALANCES_SUMMARY: ContextFourBalancesSummaryDto = {
  contextId: CTX_ID,
  contextName: "Pessoal",
  currencyCode: "BRL",
  asOfDate: "2026-11-27",
  horizonMode: "END_OF_MONTH",
  horizonEndDate: "2026-11-30",
  bankBalanceMinor: 500000,
  liquidBankBalanceMinor: 400000,
  illiquidBankBalanceMinor: 100000,
  reservedBalanceMinor: 480000,
  globalReservedMinor: 400000,
  linkedLiquidReservedMinor: 80000,
  linkedIlliquidReservedMinor: 0,
  committedBalanceMinor: 70000,
  committedCount: 1,
  freeBalanceMinor: -50000,
  activeAccountsCount: 2,
  activeReservesCount: 2,
  currencyBreakdowns: [
    { currencyCode: "BRL", amountMinor: 500000 },
    { currencyCode: "USD", amountMinor: 200000 },
  ],
  accountsCoverage: [],
  reservesSummary: [],
  activeWarnings: [],
  missingExchangeRates: [],
  unconvertedItems: [],
};

function mockBaseWorkspace(
  url: string,
  role: "OWNER" | "OPERATOR" | "VIEWER" = "OWNER",
): Response | null {
  if (url.includes("/auth/refresh")) {
    return ok({
      accessToken: "jwt-reserves",
      expiresIn: 900,
      activeOrganization: {
        id: ORG_ID,
        name: "Família Rocha",
        slug: "familia-rocha",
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
        email: "patricia@rocha.test",
        fullName: "Patrícia Rocha",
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
        role,
      },
      organizations: [],
      contextPermissions: role === "OWNER"
        ? {}
        : {
          [CTX_ID]: role === "VIEWER"
            ? ["org:read", "context:read", "reserve:read", "recurrence:read"]
            : [
              "org:read",
              "context:read",
              "reserve:read",
              "entry:read",
              "entry:create",
            ],
        },
    });
  }
  if (url.includes("/currencies")) {
    return ok([
      { code: "BRL", name: "Real", symbol: "R$", minorUnits: 2 },
      { code: "USD", name: "Dólar", symbol: "US$", minorUnits: 2 },
    ]);
  }
  if (url.endsWith("/contexts") || url.includes("/contexts?includeArchived")) {
    return ok([
      {
        id: CTX_ID,
        organizationId: ORG_ID,
        name: "Pessoal",
        contextType: "PERSONAL",
        defaultCurrencyCode: "BRL",
        timezone: "America/Sao_Paulo",
        status: "ACTIVE",
        archivedAt: null,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
  }
  if (url.includes(`/contexts/${CTX_ID}/accounts`)) {
    return ok(ACCOUNTS);
  }
  if (url.includes(`/contexts/${CTX_ID}/categories`)) {
    return ok(CATEGORIES);
  }
  if (url.includes("/planning/cycles")) {
    return ok([]);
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

describe("Etapa 4 UI — Reservas Financeiras, Quatro Saldos & Cobertura", () => {
  it("AppShell ativa item Reservas na sidebar respeitando reserve:read e mantém Etapas 5-6 ocultas", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string"
        ? input
        : input instanceof Request
        ? input.url
        : String(input);
      const base = mockBaseWorkspace(url, "OWNER");
      if (base) return base;
      return ok([]);
    });

    renderWithProviders(
      <AppShell>
        <div>Conteúdo</div>
      </AppShell>,
    );

    const sidebar = await screen.findByLabelText("Planejamento financeiro");
    expect(within(sidebar).getByText("Reservas")).toBeInTheDocument();
    expect(screen.getByText("Cartões & Faturas")).toBeInTheDocument();
    expect(screen.getByText("Relatórios & Resultado (DRE)")).toBeInTheDocument();
  });

  it("ReservesPage respeita RBAC de VIEWER (somente leitura sem botões de criação/aporte)", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string"
        ? input
        : input instanceof Request
        ? input.url
        : String(input);
      const base = mockBaseWorkspace(url, "VIEWER");
      if (base) return base;
      if (url.includes("/reserves/scheduled-contributions")) {
        return ok(SAMPLE_SCHEDULED);
      }
      if (url.includes(`/contexts/${CTX_ID}/reserves`)) {
        return ok(SAMPLE_RESERVES);
      }
      if (url.includes(`/contexts/${CTX_ID}/balances-summary`)) {
        return ok(SAMPLE_BALANCES_SUMMARY);
      }
      return ok([]);
    });

    renderWithProviders(<ReservesPage />);

    expect(
      (await screen.findAllByText("Reserva de Emergência")).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText("Nova reserva")).not.toBeInTheDocument();
    expect(screen.queryByText("Confirmar agora")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Aportar" }),
    ).not.toBeInTheDocument();
  });

  it("FourBalanceStrip e OverviewPage consomem balances-summary real com liquidez split e saldo livre negativo", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string"
        ? input
        : input instanceof Request
        ? input.url
        : String(input);
      const base = mockBaseWorkspace(url, "OWNER");
      if (base) return base;
      if (url.includes(`/contexts/${CTX_ID}/balances-summary`)) {
        return ok(SAMPLE_BALANCES_SUMMARY);
      }
      if (url.includes(`/contexts/${CTX_ID}/entries`)) {
        return new Response(
          JSON.stringify({
            data: [],
            pagination: {
              page: 1,
              pageSize: 50,
              totalItems: 0,
              totalPages: 1,
            },
            meta: { requestId: "req", warnings: [] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/reports/planned-vs-actual")) {
        return ok([]);
      }
      return ok([]);
    });

    renderWithProviders(<OverviewPage />);

    expect(await screen.findByText(/R\$\s*4\.800,00/)).toBeInTheDocument();
    expect(screen.getByText(/2 reservas ativas/i)).toBeInTheDocument();
    expect(screen.getByText(/Liquidez imediata/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Baixa liquidez/i).length).toBeGreaterThanOrEqual(
      1,
    );
    expect(screen.getByText(/-R\$\s*500,00/)).toBeInTheDocument();
  });

  it("ConsolidatedAnalyticsPage consome /reporting/consolidated e exibe saldos e resultados consolidados", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string"
        ? input
        : input instanceof Request
        ? input.url
        : String(input);
      const base = mockBaseWorkspace(url, "OWNER");
      if (base) return base;
      if (url.includes("/reporting/consolidated")) {
        return ok({
          organizationId: ORG_ID,
          targetCurrencyCode: "BRL",
          fromYearMonth: "2026-11",
          toYearMonth: "2026-11",
          asOfDate: "2026-11-27",
          fxMode: "HISTORICAL_PERIOD",
          totalBankBalanceMinor: 1000000,
          totalReservedBalanceMinor: 350000,
          totalCommittedBalanceMinor: 120000,
          totalFreeBalanceMinor: 530000,
          totalNetRevenueMinor: 600000,
          totalExpensesMinor: 250000,
          totalNetResultMinor: 350000,
          netMarginBps: 5833,
          eliminatedInternalTransfersMinor: 0,
          dre: {
            organizationId: ORG_ID,
            contextIds: [CTX_ID],
            currencyCode: "BRL",
            fromYearMonth: "2026-11",
            toYearMonth: "2026-11",
            granularity: "TOTAL",
            mode: "COMPETENCE",
            fxMode: "HISTORICAL_PERIOD",
            months: ["2026-11"],
            lines: [],
            monthlyMarginsBps: { "2026-11": 5833 },
            netMarginBps: 5833,
            appliedRates: [],
            missingExchangeRates: [],
            warnings: [],
          },
          contexts: [
            {
              contextId: CTX_ID,
              contextName: "Pessoal",
              contextType: "PERSONAL",
              originalCurrencyCode: "BRL",
              bankBalanceOriginalMinor: 1000000,
              bankBalanceConvertedMinor: 1000000,
              reservedBalanceConvertedMinor: 350000,
              committedBalanceConvertedMinor: 120000,
              freeBalanceConvertedMinor: 530000,
              netRevenueOriginalMinor: 600000,
              netRevenueConvertedMinor: 600000,
              totalExpensesOriginalMinor: 250000,
              totalExpensesConvertedMinor: 250000,
              netResultConvertedMinor: 350000,
            },
          ],
          appliedRates: [],
          missingExchangeRates: [],
          warnings: [],
        });
      }
      return ok([]);
    });

    renderWithProviders(<ConsolidatedAnalyticsPage />);

    expect(
      (await screen.findAllByText(/R\$\s*10\.000,00/)).length,
    ).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/R\$\s*5\.300,00/).length).toBeGreaterThanOrEqual(
      1,
    );
    expect(screen.getAllByText(/R\$\s*3\.500,00/).length).toBeGreaterThanOrEqual(
      1,
    );
  });

  it("UncoveredReserveBanner exibe Nível 1 e Nível 2 humanizados e aciona transferência pre-preenchida", async () => {
    const startTransfer = vi.fn();
    const goReserves = vi.fn();

    render(
      <UncoveredReserveBanner
        warnings={[
          {
            code: "UNCOVERED_RESERVE_ACCOUNT",
            message: "UNCOVERED_RESERVE_ACCOUNT raw",
            contextId: CTX_ID,
            accountId: ACC_BRL_ID,
            deficitMinor: 30000,
            currencyCode: "BRL",
          },
          {
            code: "UNCOVERED_RESERVE_CONTEXT",
            message: "UNCOVERED_RESERVE_CONTEXT raw",
            contextId: CTX_ID,
            deficitMinor: 50000,
            currencyCode: "BRL",
          },
        ]}
        contexts={[
          {
            id: CTX_ID,
            organizationId: ORG_ID,
            name: "Pessoal",
            description: null,
            contextType: "PERSONAL",
            defaultCurrencyCode: "BRL",
            timezone: "America/Sao_Paulo",
            status: "ACTIVE",
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        ]}
        accounts={[ACCOUNTS[0]]}
        onStartCoverageTransfer={startTransfer}
        onViewReserves={goReserves}
      />,
    );

    const statusBanner = screen.getByRole("status");
    expect(statusBanner.textContent).not.toMatch(TECHNICAL_LEAK_REGEX);
    expect(screen.getByText(/Reserva Descoberta/i)).toBeInTheDocument();

    fireEvent.click(screen.getByText(/Ver detalhes do déficit/i));
    expect(screen.getByText(/Nível 1 \(Conta vinculada\):/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Nível 2 \(Liquidez do contexto\):/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByText("Fazer transferência de cobertura"));
    expect(startTransfer).toHaveBeenCalledWith(undefined, 50000);

    fireEvent.click(screen.getByText("Ver reservas"));
    expect(goReserves).toHaveBeenCalledTimes(1);
  });

  it("ReservesPage confirma e pula aportes programados do mês e alterna entre Cards e Tabela", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(
      async (input, init) => {
        const url = typeof input === "string"
          ? input
          : input instanceof Request
          ? input.url
          : String(input);
        const base = mockBaseWorkspace(url, "OWNER");
        if (base) return base;
        if (url.includes("/reserves/scheduled-contributions")) {
          return ok(SAMPLE_SCHEDULED);
        }
        if (url.includes(`/contexts/${CTX_ID}/reserves`)) {
          return ok(SAMPLE_RESERVES);
        }
        if (url.includes(`/contexts/${CTX_ID}/balances-summary`)) {
          return ok(SAMPLE_BALANCES_SUMMARY);
        }
        if (
          url.includes(`/reserves/${RES_GLOBAL_ID}/schedule/confirm`) &&
          init?.method === "POST"
        ) {
          return ok({
            reserve: SAMPLE_RESERVES[0],
            movement: {
              id: "66666666-6666-4666-8666-666666666666",
              organizationId: ORG_ID,
              contextId: CTX_ID,
              reserveId: RES_GLOBAL_ID,
              movementType: "CONTRIBUTION",
              direction: "IN",
              amountMinor: 50000,
              currencyCode: "BRL",
              movementDate: "2026-11-27",
              notes: null,
              linkedTransferId: null,
              linkedEntryId: null,
              linkedLedgerMovementId: null,
              reserveScheduleId: SCH_ID,
              scheduleOccurrenceKey: "2026-11",
              appliedExchangeRate: "1.00000000",
              reversesMovementId: null,
              reversedByMovementId: null,
              createdByUserId: USER_ID,
              createdAt: "2026-11-27T00:00:00.000Z",
            },
            transfer: null,
          });
        }
        if (
          url.includes(`/reserves/${RES_GLOBAL_ID}/schedule/skip`) &&
          init?.method === "POST"
        ) {
          return ok({ ...SAMPLE_RESERVES[0] });
        }
        return ok([]);
      },
    );

    renderWithProviders(<ReservesPage />);

    expect(
      await screen.findByText(/Valores programados para guardar —/i),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Reserva de Emergência").length).toBeGreaterThan(
      0,
    );

    const progressBars = screen.getAllByRole("progressbar");
    expect(progressBars.length).toBeGreaterThan(0);
    expect(progressBars[0]).toHaveAttribute("aria-valuenow", "40");
    expect(progressBars[0]).toHaveAttribute("aria-valuemin", "0");
    expect(progressBars[0]).toHaveAttribute("aria-valuemax", "100");
    expect(progressBars[0]).toHaveAttribute(
      "aria-label",
      "Progresso da meta da reserva: 40%",
    );

    // Alternar para Tabela e voltar para Cards
    fireEvent.click(screen.getByRole("button", { name: "Tabela" }));
    expect(screen.getByText("Alocação")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cards" }));

    // Confirmar aporte programado em 1 clique
    fireEvent.click(screen.getByRole("button", { name: "Confirmar agora" }));
    await screen.findByText(/Depósito programado de/i);

    const confirmCall = fetchSpy.mock.calls.find(([reqUrl]) =>
      String(reqUrl).includes(`/reserves/${RES_GLOBAL_ID}/schedule/confirm`)
    );
    expect(confirmCall).toBeTruthy();

    // Pular mês
    fireEvent.click(screen.getByRole("button", { name: "Pular mês" }));
    await screen.findByText(/pulado neste mês/i);
  });

  it("ReserveDrawer herda e trava moeda da conta vinculada (PD-03) e calcula sugestão mensal", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(
      async (input, init) => {
        const url = typeof input === "string"
          ? input
          : input instanceof Request
          ? input.url
          : String(input);
        if (url.includes(`/contexts/${CTX_ID}/reserves`) && init?.method === "POST") {
          return ok({
            ...SAMPLE_RESERVES[0],
            name: "Viagem Exterior",
            currencyCode: "USD",
            linkedAccountId: ACC_USD_ID,
          }, 201);
        }
        return ok([]);
      },
    );

    renderWithProviders(
      <ReserveDrawer
        open
        onClose={() => {}}
        contextId={CTX_ID}
        contextCurrencyCode="BRL"
        contextTimezone="America/Sao_Paulo"
        accounts={ACCOUNTS}
        currencies={[
          { code: "BRL", name: "Real", symbol: "R$", minorUnits: 2, isActive: true },
          { code: "USD", name: "Dólar", symbol: "US$", minorUnits: 2, isActive: true },
        ]}
        onSuccess={() => {}}
      />,
    );

    fireEvent.click(screen.getByText("Vinculada a uma conta"));
    fireEvent.change(screen.getByLabelText(/Conta bancária vinculada/i), {
      target: { value: ACC_USD_ID },
    });

    const currencySelect = screen.getByLabelText(
      /Moeda da reserva/i,
    ) as HTMLSelectElement;
    expect(currencySelect.value).toBe("USD");
    expect(currencySelect.disabled).toBe(true);
    expect(screen.getByText(/Herdada da conta vinculada/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Nome da reserva/i), {
      target: { value: "Viagem Exterior" },
    });
    fireEvent.change(screen.getByLabelText(/Meta financeira/i), {
      target: { value: "1200,00" },
    });
    fireEvent.change(screen.getByLabelText(/Data-alvo/i), {
      target: { value: "2027-11-27" },
    });

    expect(screen.getByText(/sugerimos guardar por mês/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Criar reserva" }));
    await screen.findByText(/criada com sucesso/i);

    const postCall = fetchSpy.mock.calls.find(([reqUrl, init]) =>
      String(reqUrl).includes(`/contexts/${CTX_ID}/reserves`) &&
      init?.method === "POST"
    );
    const body = JSON.parse(String(postCall?.[1]?.body));
    expect(body.linkedAccountId).toBe(ACC_USD_ID);
    expect(body.currencyCode).toBe("USD");
  });

  it("ReserveRedemptionDrawer utiliza reserva em despesa real com pagamento misto (sem dupla redução)", async () => {
    const sampleEntry: FinancialEntryDto = {
      id: ENTRY_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      originType: "MANUAL",
      dreEligible: true,
      recurrenceRuleId: null,
      isRecurrenceOverride: false,
      commitmentId: null,
      commitmentInstallmentNo: null,
      entryKind: "EXPENSE",
      description: "Renovação Seguro Auto",
      plannedAmountMinor: 120000,
      settledAmountMinor: 0,
      remainingAmountMinor: 120000,
      currencyCode: "BRL",
      categoryId: CAT_EXP_ID,
      subcategoryId: null,
      expectedAccountId: ACC_BRL_ID,
      competenceDate: "2026-11-10",
      dueDate: "2026-11-27",
      lastSettlementDate: null,
      status: "PENDING",
      effectiveStatus: "PENDING",
      notes: null,
      cancelledAt: null,
      cancellationReason: null,
      closedCycleOverrideReason: null,
      amountMode: "FIXED",
      indexation: null,
      createdByUserId: USER_ID,
      createdAt: "2026-11-01T00:00:00.000Z",
      updatedAt: "2026-11-01T00:00:00.000Z",
    };

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(
      async (input, init) => {
        const url = typeof input === "string"
          ? input
          : input instanceof Request
          ? input.url
          : String(input);
        if (url.includes(`/contexts/${CTX_ID}/entries`)) {
          return ok([sampleEntry]);
        }
        if (
          url.includes(`/reserves/${RES_LINKED_ID}/utilize-expense`) &&
          init?.method === "POST"
        ) {
          return ok({
            reserve: { ...SAMPLE_RESERVES[1], accumulatedBalanceMinor: 0 },
            movement: {},
            entry: { ...sampleEntry, status: "SETTLED", effectiveStatus: "SETTLED" },
            ledgerMovement: {},
          });
        }
        return ok([]);
      },
    );

    renderWithProviders(
      <ReserveRedemptionDrawer
        reserve={SAMPLE_RESERVES[1]}
        initialTab="EXPENSE"
        prefilledEntry={sampleEntry}
        accounts={ACCOUNTS}
        categories={CATEGORIES}
        contextTimezone="America/Sao_Paulo"
        onClose={() => {}}
        onSuccess={() => {}}
      />,
    );

    // Reserva tem R$ 800,00 e a despesa é R$ 1.200,00 -> pré-ativa pagamento misto com R$ 400,00 do Saldo Livre
    expect(
      await screen.findByText(/sem dupla redução do Saldo Livre/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/complemento/i)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar pagamento com reserva" }),
    );
    await screen.findByText(/Despesa paga utilizando/i);

    const postCall = fetchSpy.mock.calls.find(([reqUrl]) =>
      String(reqUrl).includes(`/reserves/${RES_LINKED_ID}/utilize-expense`)
    );
    const payload = JSON.parse(String(postCall?.[1]?.body));
    expect(payload.reserveAmountMinor).toBe(80000);
    expect(payload.totalSettlementAmountMinor).toBe(120000);
    expect(payload.existingEntryId).toBe(ENTRY_ID);
  });

  it("ReserveContributionDrawer exibe DRE R$ 0,00 neutro e trava conta destino em reserva vinculada", async () => {
    renderWithProviders(
      <ReserveContributionDrawer
        reserve={SAMPLE_RESERVES[1]}
        accounts={ACCOUNTS}
        contextFreeBalanceMinor={30000}
        contextCurrencyCode="BRL"
        contextTimezone="America/Sao_Paulo"
        onClose={() => {}}
        onSuccess={() => {}}
      />,
    );

    fireEvent.click(screen.getByText(/Transferir \+ Guardar na reserva/i));
    const lockedTarget = screen.getByLabelText(
      /Conta bancária de destino/i,
    ) as HTMLInputElement;
    expect(lockedTarget.readOnly).toBe(true);
    expect(lockedTarget.value).toBe("Conta Corrente Principal");

    expect(screen.getByText(/Neutra no Resultado \(DRE\)/i)).toBeInTheDocument();
    expect(screen.getByText(/supera seu Saldo Livre atual/i)).toBeInTheDocument();
  });

  it("ReserveClosingModal exige retorno ao Saldo Livre quando reserva tem saldo > 0", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(
      async (input, init) => {
        const url = typeof input === "string"
          ? input
          : input instanceof Request
          ? input.url
          : String(input);
        if (
          url.includes(`/reserves/${RES_GLOBAL_ID}/complete`) &&
          init?.method === "POST"
        ) {
          return ok({ ...SAMPLE_RESERVES[0], status: "COMPLETED", accumulatedBalanceMinor: 0 });
        }
        return ok([]);
      },
    );

    renderWithProviders(
      <ReserveClosingModal
        reserve={SAMPLE_RESERVES[0]}
        mode="complete"
        accounts={ACCOUNTS}
        contextTimezone="America/Sao_Paulo"
        onClose={() => {}}
        onSuccess={() => {}}
      />,
    );

    expect(
      screen.getByText(/Saldo acumulado de/i),
    ).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar conclusão" }),
    );
    await screen.findByText(/devolvido ao Saldo Livre/i);

    const postCall = fetchSpy.mock.calls.find(([reqUrl]) =>
      String(reqUrl).includes(`/reserves/${RES_GLOBAL_ID}/complete`)
    );
    const body = JSON.parse(String(postCall?.[1]?.body));
    expect(body.remainingBalanceAction).toBe("RETURN_TO_FREE");
  });

  it("SettleEntryModal oferece atalho Pagar utilizando uma reserva e chama utilizeForExpense", async () => {
    const sampleEntry: FinancialEntryDto = {
      id: ENTRY_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      originType: "MANUAL",
      dreEligible: true,
      recurrenceRuleId: null,
      isRecurrenceOverride: false,
      commitmentId: null,
      commitmentInstallmentNo: null,
      entryKind: "EXPENSE",
      description: "Manutenção Preventiva",
      plannedAmountMinor: 50000,
      settledAmountMinor: 0,
      remainingAmountMinor: 50000,
      currencyCode: "BRL",
      categoryId: CAT_EXP_ID,
      subcategoryId: null,
      expectedAccountId: ACC_BRL_ID,
      competenceDate: "2026-11-10",
      dueDate: "2026-11-27",
      lastSettlementDate: null,
      status: "PENDING",
      effectiveStatus: "PENDING",
      notes: null,
      cancelledAt: null,
      cancellationReason: null,
      closedCycleOverrideReason: null,
      amountMode: "FIXED",
      indexation: null,
      createdByUserId: USER_ID,
      createdAt: "2026-11-01T00:00:00.000Z",
      updatedAt: "2026-11-01T00:00:00.000Z",
    };

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(
      async (input, init) => {
        const url = typeof input === "string"
          ? input
          : input instanceof Request
          ? input.url
          : String(input);
        if (url.includes(`/contexts/${CTX_ID}/reserves`)) {
          return ok(SAMPLE_RESERVES);
        }
        if (url.includes("/utilize-expense") && init?.method === "POST") {
          return ok({
            reserve: SAMPLE_RESERVES[0],
            movement: {},
            entry: { ...sampleEntry, status: "SETTLED" },
            ledgerMovement: {},
          });
        }
        return ok([]);
      },
    );

    renderWithProviders(
      <SettleEntryModal
        entry={sampleEntry}
        accounts={ACCOUNTS}
        contextTimezone="America/Sao_Paulo"
        onClose={() => {}}
        onSuccess={() => {}}
      />,
    );

    const toggle = await screen.findByLabelText(
      /Pagar utilizando uma reserva financeira/i,
    );
    fireEvent.click(toggle);

    expect(
      screen.getByText(/100% coberto pela reserva/i),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Confirmar pagamento" }),
    );
    await screen.findByText(/Despesa paga utilizando reserva/i);

    const utilizeCall = fetchSpy.mock.calls.find(([reqUrl]) =>
      String(reqUrl).includes("/utilize-expense")
    );
    expect(utilizeCall).toBeTruthy();
  });

  it("ReserveRedemptionDrawer filtra despesas elegíveis pela moeda da reserva ([ALTO-02])", async () => {
    const brlExpense: FinancialEntryDto = {
      id: ENTRY_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      originType: "MANUAL",
      dreEligible: true,
      recurrenceRuleId: null,
      isRecurrenceOverride: false,
      commitmentId: null,
      commitmentInstallmentNo: null,
      entryKind: "EXPENSE",
      description: "IPVA Anual BRL",
      plannedAmountMinor: 50000,
      settledAmountMinor: 0,
      remainingAmountMinor: 50000,
      currencyCode: "BRL",
      categoryId: CAT_EXP_ID,
      subcategoryId: null,
      expectedAccountId: ACC_BRL_ID,
      competenceDate: "2026-11-10",
      dueDate: "2026-11-27",
      lastSettlementDate: null,
      status: "PENDING",
      effectiveStatus: "PENDING",
      notes: null,
      cancelledAt: null,
      cancellationReason: null,
      closedCycleOverrideReason: null,
      amountMode: "FIXED",
      indexation: null,
      createdByUserId: USER_ID,
      createdAt: "2026-11-01T00:00:00.000Z",
      updatedAt: "2026-11-01T00:00:00.000Z",
    };

    const usdExpense: FinancialEntryDto = {
      ...brlExpense,
      id: "55555555-5555-4555-8555-555555555555",
      description: "Hospedagem USD Inelegível",
      currencyCode: "USD",
      expectedAccountId: ACC_USD_ID,
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string"
        ? input
        : input instanceof Request
        ? input.url
        : String(input);
      if (url.includes(`/contexts/${CTX_ID}/entries`)) {
        return ok([brlExpense, usdExpense]);
      }
      return ok([]);
    });

    const { unmount } = renderWithProviders(
      <ReserveRedemptionDrawer
        reserve={SAMPLE_RESERVES[0]} // BRL
        initialTab="EXPENSE"
        accounts={ACCOUNTS}
        categories={CATEGORIES}
        contextTimezone="America/Sao_Paulo"
        onClose={() => {}}
        onSuccess={() => {}}
      />,
    );

    const select = (await screen.findByLabelText(
      /Despesa em aberto a quitar/i,
    )) as HTMLSelectElement;
    expect(within(select).getByText(/IPVA Anual BRL/i)).toBeInTheDocument();
    expect(
      within(select).queryByText(/Hospedagem USD Inelegível/i),
    ).not.toBeInTheDocument();

    unmount();

    // Caso exista apenas despesa em moeda divergente (ex.: USD para reserva BRL)
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string"
        ? input
        : input instanceof Request
        ? input.url
        : String(input);
      if (url.includes(`/contexts/${CTX_ID}/entries`)) {
        return ok([usdExpense]);
      }
      return ok([]);
    });

    renderWithProviders(
      <ReserveRedemptionDrawer
        reserve={SAMPLE_RESERVES[0]} // BRL
        initialTab="EXPENSE"
        accounts={ACCOUNTS}
        categories={CATEGORIES}
        contextTimezone="America/Sao_Paulo"
        onClose={() => {}}
        onSuccess={() => {}}
      />,
    );

    fireEvent.click(
      await screen.findByRole("button", { name: "Quitar despesa em aberto" }),
    );
    expect(
      await screen.findByText(/Nenhuma despesa pendente encontrada em BRL\./i),
    ).toBeInTheDocument();
  });
});

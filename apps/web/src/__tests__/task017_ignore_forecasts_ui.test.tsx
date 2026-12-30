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
  RecurrenceRuleDto,
  Role,
} from "@finance/contracts";
import { AuthProvider } from "@/app/providers/AuthProvider.tsx";
import {
  FinanceWorkspaceProvider,
  useFinanceWorkspace,
} from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { ThemeProvider } from "@/app/providers/ThemeProvider.tsx";
import { ToastProvider } from "@/app/providers/ToastProvider.tsx";
import { UiScaleProvider } from "@/app/providers/UiScaleProvider.tsx";
import { RouterProvider } from "@/app/router.tsx";
import { EntryDetailDrawer } from "@/features/ledger/EntryDetailDrawer.tsx";
import { LedgerPage } from "@/features/ledger/LedgerPage.tsx";
import { QuickEntryDrawer } from "@/features/ledger/QuickEntryDrawer.tsx";
import { AuditLogPage } from "@/features/audit/AuditLogPage.tsx";
import { OverviewPage } from "@/features/overview/OverviewPage.tsx";
import { RecurrencesPage } from "@/features/planning/RecurrencesPage.tsx";
import { TeamPermissionsPage } from "@/features/settings/TeamPermissionsPage.tsx";
import {
  humanizeApiError,
  humanizeAuditAction,
} from "@/shared/errors/humanizeError.ts";

const TECHNICAL_LEAK_REGEX =
  /(\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b|\b(?:400|401|403|404|409|422|429|500|502|503)(?!,\d{2})\b|ENTRY_IGNORED|ENTRY_RESTORED|IGNORED|statusBeforeIgnore|ignoredReason|IMMUTABLE_SETTLED_ENTRY|CONFLICTING_STATE|CLOSED_CYCLE_MODIFICATION_DENIED|ERR_|SQLSTATE|TypeError|ZodError)/;
import { HELP_CATALOG } from "@/shared/help/helpCatalog.ts";
import { todayCivilDate } from "@/shared/money/moneyFormatters.ts";
import { closeAllHelpTips } from "@/shared/ui/HelpTip.tsx";

const ORG_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CTX_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const USER_ID = "99999999-9999-4999-8999-999999999999";
const ACC_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const PM_ID = "10101010-1010-4010-8010-101010101010";
const CAT_ID = "11111111-1111-4111-8111-111111111111";
const SUBCAT_ID = "12121212-1212-4121-8121-121212121212";
const RULE_ID = "14141414-1414-4414-8414-141414141414";
const COMMITMENT_ID = "15151515-1515-4515-8515-151515151515";
const ENTRY_OPEN_ID = "30303030-3030-4030-8030-303030303030";
const ENTRY_PARTIAL_ID = "31313131-3131-4131-8131-313131313131";
const ENTRY_COMMIT_ID = "32323232-3232-4232-8232-323232323232";
const ENTRY_REC_ID = "33333333-3333-4333-8333-333333333333";
const ENTRY_IGNORED_ID = "34343434-3434-4434-8434-343434343434";

const TODAY = todayCivilDate("America/Sao_Paulo");
const MONTH_KEY = TODAY.slice(0, 7);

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
      meta: { requestId: "req_task017_ui", warnings: [] },
    }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

const CONTEXT_MAIN: FinancialContextDto = {
  id: CTX_ID,
  organizationId: ORG_ID,
  name: "Empresa Rocha",
  contextType: "BUSINESS",
  description: null,
  defaultCurrencyCode: "BRL",
  timezone: "America/Sao_Paulo",
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const ACCOUNT_MAIN: FinancialAccountDto = {
  id: ACC_ID,
  organizationId: ORG_ID,
  contextId: CTX_ID,
  name: "Conta Itaú PJ",
  institution: "Itaú",
  accountType: "CHECKING",
  currencyCode: "BRL",
  initialBalanceMinor: 500_000,
  initialBalanceDate: "2026-01-01",
  derivedCurrentBalanceMinor: 600_000,
  isLiquid: true,
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const CAT_MORADIA: CategoryDto = {
  id: CAT_ID,
  organizationId: ORG_ID,
  contextId: CTX_ID,
  parentId: null,
  name: "Serviços",
  nature: "EXPENSE",
  dreClassification: "OPERATIONAL_FIXED",
  colorToken: null,
  iconName: null,
  sortOrder: 1,
  systemCode: null,
  allowMultipleMonthlyEntries: false,
  isActive: true,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const SUBCAT_VISIT: CategoryDto = {
  ...CAT_MORADIA,
  id: SUBCAT_ID,
  parentId: CAT_ID,
  name: "Manutenção",
  allowMultipleMonthlyEntries: false,
};

function makeEntry(
  overrides: Partial<FinancialEntryDto> = {},
): FinancialEntryDto {
  return {
    id: ENTRY_OPEN_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    entryKind: "EXPENSE",
    originType: "MANUAL",
    description: "Visita Técnica",
    isDescriptionAutoDerived: false,
    notes: null,
    currencyCode: "BRL",
    plannedAmountMinor: 25_000,
    settledAmountMinor: 0,
    remainingAmountMinor: 25_000,
    categoryId: CAT_ID,
    categoryName: "Serviços",
    subcategoryId: SUBCAT_ID,
    subcategoryName: "Manutenção",
    costCenterId: null,
    expectedAccountId: ACC_ID,
    expectedPaymentMethodId: PM_ID,
    expectedPaymentMethodName: "PIX",
    lastSettledAccountId: null,
    settledAccountIds: [],
    lastSettledPaymentMethodId: null,
    lastSettledPaymentMethodName: null,
    paymentMethodId: PM_ID,
    paymentMethodName: "PIX",
    competenceDate: `${MONTH_KEY}-01`,
    dueDate: `${MONTH_KEY}-20`,
    lastSettlementDate: null,
    status: "PENDING",
    effectiveStatus: "PENDING",
    dreEligible: true,
    recurrenceRuleId: null,
    isRecurrenceOverride: false,
    commitmentId: null,
    commitmentInstallmentNo: null,
    annualCycleId: null,
    amountMode: "FIXED",
    indexation: null,
    createdByUserId: USER_ID,
    cancelledAt: null,
    cancellationReason: null,
    ignoredAt: null,
    ignoredByUserId: null,
    ignoredByUserName: null,
    ignoredReason: null,
    statusBeforeIgnore: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

const RULE_MAIN: RecurrenceRuleDto = {
  id: RULE_ID,
  organizationId: ORG_ID,
  contextId: CTX_ID,
  description: "Consultoria Mensal",
  entryKind: "EXPENSE",
  accountNature: "FIXED_CONTRACT",
  defaultAmountMinor: 35_000,
  currencyCode: "BRL",
  frequency: "MONTHLY",
  customIntervalUnit: null,
  customIntervalValue: null,
  nominalDay: 15,
  semiMonthlySecondDay: null,
  weekday: null,
  shortMonthPolicy: "LAST_CALENDAR_DAY",
  weekendPolicy: "KEEP",
  startDate: `${MONTH_KEY}-01`,
  endDate: null,
  pausedAt: null,
  endedAt: null,
  expectedAccountId: ACC_ID,
  expectedPaymentMethodId: PM_ID,
  expectedPaymentMethodName: "PIX",
  categoryId: CAT_ID,
  subcategoryId: SUBCAT_ID,
  costCenterId: null,
  notes: null,
  status: "ACTIVE",
  amountMode: "FIXED",
  indexation: null,
  deviationDismissedUntil: null,
  pendingDeviation: null,
  createdByUserId: USER_ID,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function permissionsForRole(role: Role): string[] {
  if (role === "VIEWER") {
    return [
      "org:read",
      "context:read",
      "account:read",
      "category:read",
      "entry:read",
      "recurrence:read",
      "report:read",
    ];
  }
  if (role === "OPERATOR") {
    return [
      "org:read",
      "context:read",
      "account:read",
      "category:read",
      "entry:read",
      "entry:create",
      "entry:update",
      "entry:settle",
      "entry:ignore",
      "recurrence:read",
      "report:read",
    ];
  }
  return [
    "org:read",
    "context:read",
    "account:read",
    "account:write",
    "category:read",
    "entry:read",
    "entry:create",
    "entry:update",
    "entry:settle",
    "entry:reverse",
    "entry:cancel",
    "entry:ignore",
    "recurrence:read",
    "recurrence:manage",
    "report:read",
  ];
}

function mockBase(url: string, role: Role): Response | null {
  if (url.includes("/auth/refresh")) {
    return ok({
      accessToken: "jwt-task017",
      expiresIn: 900,
      activeOrganization: {
        id: ORG_ID,
        name: "Rocha Holdings",
        slug: "rocha-holdings",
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
        email: "usuario@rocha.local",
        fullName: "Maria Oliveira",
        preferredLocale: "pt-BR",
        preferredTimezone: "America/Sao_Paulo",
        status: "ACTIVE",
        emailVerifiedAt: "2026-01-01T00:00:00.000Z",
        mustChangePassword: false,
        singleKeyShortcutsEnabled: true,
      },
      activeOrganization: {
        id: ORG_ID,
        name: "Rocha Holdings",
        slug: "rocha-holdings",
        baseCurrencyCode: "BRL",
        defaultTimezone: "America/Sao_Paulo",
        committedHorizonMode: "END_OF_MONTH",
        status: "ACTIVE",
        role,
      },
      organizations: [
        {
          id: ORG_ID,
          name: "Rocha Holdings",
          slug: "rocha-holdings",
          baseCurrencyCode: "BRL",
          defaultTimezone: "America/Sao_Paulo",
          committedHorizonMode: "END_OF_MONTH",
          status: "ACTIVE",
          role,
        },
      ],
      contextPermissions: {
        [CTX_ID]: permissionsForRole(role),
      },
    });
  }
  if (url.includes("/currencies")) {
    return ok([
      {
        code: "BRL",
        name: "Real Brasileiro",
        symbol: "R$",
        decimals: 2,
        isActive: true,
      },
    ]);
  }
  if (url.includes("/contexts") && url.includes("/accounts")) {
    return ok([ACCOUNT_MAIN]);
  }
  if (url.includes("/contexts") && url.includes("/categories")) {
    return ok([CAT_MORADIA, SUBCAT_VISIT]);
  }
  if (url.includes("/contexts") && url.includes("/cost-centers")) {
    return ok([]);
  }
  if (url.includes("/payment-methods")) {
    return ok([
      {
        id: PM_ID,
        accountId: ACC_ID,
        name: "PIX",
        methodKind: "PIX",
        isDefault: true,
        isActive: true,
        usageCount: 1,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
  }
  if (url.endsWith("/contexts") || url.includes("/contexts?")) {
    return ok([CONTEXT_MAIN]);
  }
  if (url.includes("/balances-summary")) {
    return ok({
      contextId: CTX_ID,
      currencyCode: "BRL",
      bankBalanceMinor: 600_000,
      reservedBalanceMinor: 0,
      committedBalanceMinor: 25_000,
      freeBalanceMinor: 575_000,
      openEntriesCount: 1,
      openInvoicesCount: 0,
      activeWarnings: [],
    });
  }
  if (url.includes("/planned-vs-actual")) {
    return ok([]);
  }
  if (url.includes("/indexed-expenses/divergences")) {
    return ok([]);
  }
  if (url.includes("/credit-cards") || url.includes("/cards")) {
    return ok([]);
  }
  if (url.includes("/reserves")) {
    return ok([]);
  }
  if (url.includes("/annual-cycles")) {
    return ok([]);
  }
  return null;
}

function renderWithProviders(ui: React.ReactNode) {
  return render(
    <UiScaleProvider>
      <ThemeProvider>
        <ToastProvider>
          <RouterProvider>
            <AuthProvider>
              <FinanceWorkspaceProvider>{ui}</FinanceWorkspaceProvider>
            </AuthProvider>
          </RouterProvider>
        </ToastProvider>
      </ThemeProvider>
    </UiScaleProvider>,
  );
}

afterEach(() => {
  closeAllHelpTips();
  cleanup();
  window.history.replaceState({}, "", "/");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("TASK-017 — Ignorar e Restaurar Previsões que Não Ocorreram", () => {
  it("OverviewPage exibe botão Ignorar para OPERATOR apenas em previsões elegíveis, confirma motivo opcional, exibe toast Desfazer e resumo sob Planejado vs. Realizado", async () => {
    const openEntry = makeEntry({ id: ENTRY_OPEN_ID, description: "Visita Técnica" });
    const partialEntry = makeEntry({
      id: ENTRY_PARTIAL_ID,
      description: "Reforma Parcial",
      status: "PARTIALLY_SETTLED",
      effectiveStatus: "PARTIALLY_SETTLED",
      settledAmountMinor: 5_000,
      remainingAmountMinor: 20_000,
    });
    const commitEntry = makeEntry({
      id: ENTRY_COMMIT_ID,
      description: "Parcela Financiamento",
      originType: "COMMITMENT",
      commitmentId: COMMITMENT_ID,
      commitmentInstallmentNo: 3,
    });

    let ignoredCalledWith: { id: string; body: unknown } | null = null;
    let restoredId: string | null = null;
    let entryIgnored = false;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();
        const base = mockBase(url, "OPERATOR");
        if (base) return base;

        if (url.includes(`/entries/${ENTRY_OPEN_ID}/ignore`) && method === "POST") {
          ignoredCalledWith = {
            id: ENTRY_OPEN_ID,
            body: init?.body ? JSON.parse(String(init.body)) : {},
          };
          entryIgnored = true;
          return ok(
            makeEntry({
              ...openEntry,
              status: "IGNORED",
              effectiveStatus: "IGNORED",
              statusBeforeIgnore: "PENDING",
              ignoredAt: "2026-04-10T12:00:00.000Z",
              ignoredReason: "Não ocorreu neste mês",
            }),
          );
        }
        if (url.includes(`/entries/${ENTRY_OPEN_ID}/restore`) && method === "POST") {
          restoredId = ENTRY_OPEN_ID;
          entryIgnored = false;
          return ok(openEntry);
        }
        if (url.includes("/entries/ignored-summary")) {
          return ok(
            entryIgnored
              ? {
                  totalCount: 1,
                  byCurrency: [
                    {
                      currencyCode: "BRL",
                      count: 1,
                      totalPlannedMinor: 25_000,
                    },
                  ],
                }
              : { totalCount: 0, byCurrency: [] },
          );
        }
        if (url.includes("/entries")) {
          if (url.includes("status=OVERDUE")) return ok([]);
          return ok(
            entryIgnored
              ? [partialEntry, commitEntry]
              : [openEntry, partialEntry, commitEntry],
          );
        }
        return ok([]);
      }),
    );

    renderWithProviders(<OverviewPage />);

    // Só deve existir 1 botão "Ignorar" (na previsão aberta sem liquidação e não-compromisso)
    const ignoreBtn = await screen.findByRole("button", {
      name: /Ignorar previsão/i,
    });
    expect(screen.getAllByRole("button", { name: /Ignorar previsão/i })).toHaveLength(1);
    expect(screen.getByText("Reforma Parcial")).toBeInTheDocument();
    expect(screen.getByText("Parcela Financiamento")).toBeInTheDocument();

    fireEvent.click(ignoreBtn);
    const modal = await screen.findByRole("dialog", {
      name: /Ignorar esta previsão\?/i,
    });
    fireEvent.click(
      within(modal).getByRole("button", { name: "Não ocorreu neste mês" }),
    );
    fireEvent.click(
      within(modal).getByRole("button", { name: /Confirmar e ignorar/i }),
    );

    await waitFor(() => {
      expect(ignoredCalledWith).toEqual({
        id: ENTRY_OPEN_ID,
        body: { reason: "Não ocorreu neste mês" },
      });
    });

    // Resumo discreto sob Planejado vs. Realizado + link Ver ignoradas
    expect(
      await screen.findByText(/1 previsão ignorada neste mês/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ver ignoradas" })).toBeInTheDocument();

    // Toast com botão "Desfazer" chama restore
    const undoBtn = await screen.findByRole("button", { name: "Desfazer" });
    fireEvent.click(undoBtn);
    await waitFor(() => {
      expect(restoredId).toBe(ENTRY_OPEN_ID);
    });
  });

  it("OverviewPage oculta botão Ignorar para VIEWER", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockBase(url, "VIEWER");
        if (base) return base;
        if (url.includes("/entries/ignored-summary")) {
          return ok({ totalCount: 0, byCurrency: [] });
        }
        if (url.includes("/entries")) {
          if (url.includes("status=OVERDUE")) return ok([]);
          return ok([makeEntry()]);
        }
        return ok([]);
      }),
    );

    renderWithProviders(<OverviewPage />);
    await screen.findByText("Serviços · Manutenção");
    expect(screen.queryByRole("button", { name: /Ignorar previsão/i })).toBeNull();
  });

  it("LedgerPage oculta ignoradas por padrão, alterna Mostrar ignoradas, restaura e orienta Ignorar em vez de excluir recorrência", async () => {
    const recEntry = makeEntry({
      id: ENTRY_REC_ID,
      description: "Consultoria Mensal",
      originType: "RECURRENCE",
      recurrenceRuleId: RULE_ID,
    });
    const ignoredEntry = makeEntry({
      id: ENTRY_IGNORED_ID,
      description: "Manutenção Ignorada",
      status: "IGNORED",
      effectiveStatus: "IGNORED",
      ignoredAt: "2026-04-10T10:00:00.000Z",
      ignoredByUserName: "Maria Oliveira",
      ignoredReason: "Isenção / cortesia",
    });

    const listUrls: string[] = [];
    let restoredId: string | null = null;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();
        const base = mockBase(url, "OWNER");
        if (base) return base;

        if (url.includes("/entries/ignored-summary")) {
          return ok({
            totalCount: 1,
            byCurrency: [
              { currencyCode: "BRL", count: 1, totalPlannedMinor: 25_000 },
            ],
          });
        }
        if (url.includes(`/entries/${ENTRY_IGNORED_ID}/restore`) && method === "POST") {
          restoredId = ENTRY_IGNORED_ID;
          return ok({ ...ignoredEntry, status: "PENDING", effectiveStatus: "PENDING" });
        }
        if (url.includes("/entries")) {
          listUrls.push(url);
          const includesIgnored = url.includes("includeIgnored=true");
          return ok(includesIgnored ? [recEntry, ignoredEntry] : [recEntry]);
        }
        return ok([]);
      }),
    );

    renderWithProviders(<LedgerPage />);
    expect((await screen.findAllByText("Consultoria Mensal")).length).toBeGreaterThan(0);
    expect(listUrls.some((u) => u.includes("includeIgnored=false"))).toBe(true);
    expect(screen.queryByText("Manutenção Ignorada")).toBeNull();

    // Toggle Mostrar ignoradas (1)
    const toggle = await screen.findByRole("checkbox", {
      name: /Mostrar ignoradas \(1\)/i,
    });
    fireEvent.click(toggle);
    expect((await screen.findAllByText("Manutenção Ignorada")).length).toBeGreaterThan(0);
    expect(listUrls.some((u) => u.includes("includeIgnored=true"))).toBe(true);

    // Botão Restaurar em linha IGNORED
    const restoreBtn = screen.getAllByRole("button", { name: "Restaurar" })[0];
    fireEvent.click(restoreBtn);
    await waitFor(() => {
      expect(restoredId).toBe(ENTRY_IGNORED_ID);
    });

    // Alerta e atalho "Ignorar em vez de excluir" ao clicar na lixeira de recorrência
    const delBtn = screen.getByRole("button", {
      name: /Excluir Consultoria Mensal/i,
    });
    fireEvent.click(delBtn);
    const deleteDialog = await screen.findByRole("dialog", {
      name: /Excluir definitivamente lançamento/i,
    });
    expect(
      within(deleteDialog).getByText(/recriar|recrie/i),
    ).toBeInTheDocument();
    fireEvent.click(
      within(deleteDialog).getByRole("button", {
        name: /Ignorar em vez de excluir/i,
      }),
    );
    expect(
      await screen.findByRole("dialog", { name: /Ignorar esta previsão\?/i }),
    ).toBeInTheDocument();
  });

  it("EntryDetailDrawer exibe metadados neutros e Restaurar para IGNORED bloqueando edição/pagamento, e mostra Ignorar para elegíveis", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ok([])));

    const onIgnore = vi.fn();
    const onRestore = vi.fn();

    const { unmount } = renderWithProviders(
      <EntryDetailDrawer
        entry={makeEntry()}
        categories={[CAT_MORADIA, SUBCAT_VISIT]}
        accounts={[ACCOUNT_MAIN]}
        canSettle
        canReverse
        canCancel={false}
        canIgnore
        canAttach
        onClose={() => {}}
        onRequestSettle={() => {}}
        onRequestReverse={() => {}}
        onRequestCancel={() => {}}
        onRequestIgnore={onIgnore}
        onRequestRestore={onRestore}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Ignorar previsão/i }));
    expect(onIgnore).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: /Cancelar lançamento/i })).toBeNull();
    unmount();

    renderWithProviders(
      <EntryDetailDrawer
        entry={makeEntry({
          status: "IGNORED",
          effectiveStatus: "IGNORED",
          ignoredAt: "2026-04-10T10:00:00.000Z",
          ignoredByUserName: "Maria Oliveira",
          ignoredReason: "Serviço suspenso",
        })}
        categories={[CAT_MORADIA, SUBCAT_VISIT]}
        accounts={[ACCOUNT_MAIN]}
        canSettle
        canReverse
        canCancel
        canIgnore
        canAttach
        onClose={() => {}}
        onRequestSettle={() => {}}
        onRequestReverse={() => {}}
        onRequestCancel={() => {}}
        onRequestIgnore={onIgnore}
        onRequestRestore={onRestore}
        onRequestEdit={() => {}}
      />,
    );

    expect(screen.getByText(/Maria Oliveira/i)).toBeInTheDocument();
    expect(screen.getByText(/Serviço suspenso/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pagar" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Editar lançamento/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Restaurar previsão/i }));
    expect(onRestore).toHaveBeenCalledTimes(1);
  });

  it("QuickEntryDrawer oferece atalho 'Ignorar esta previsão' no banner de previsão aberta e recarrega prefill após ignorar", async () => {
    const openForecast = makeEntry({
      id: ENTRY_OPEN_ID,
      description: "Visita Técnica",
    });
    let ignored = false;

    function OpenDrawerTrigger() {
      const { openQuickEntry } = useFinanceWorkspace();
      return (
        <button
          type="button"
          onClick={() =>
            openQuickEntry({
              tab: "EXPENSE",
              contextId: CTX_ID,
            })}
        >
          Abrir
        </button>
      );
    }

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();
        const base = mockBase(url, "OPERATOR");
        if (base) return base;

        if (url.includes(`/entries/${ENTRY_OPEN_ID}/ignore`) && method === "POST") {
          ignored = true;
          return ok({ ...openForecast, status: "IGNORED", effectiveStatus: "IGNORED" });
        }
        if (url.includes("classification-prefill")) {
          return ok({
            state: ignored ? "NONE" : "OPEN_FORECAST",
            competenceMonth: MONTH_KEY,
            allowMultipleMonthlyEntries: false,
            blockingEntry: null,
            openPendingCandidates: ignored ? [] : [openForecast],
            suggestion: null,
            monthActivitySummary: null,
          });
        }
        if (url.includes("/entries")) {
          return ok(ignored ? [] : [openForecast]);
        }
        return ok([]);
      }),
    );

    renderWithProviders(
      <>
        <OpenDrawerTrigger />
        <QuickEntryDrawer />
      </>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Abrir" }));
    const catSelect = await screen.findByLabelText(/^Categoria/i);
    fireEvent.change(catSelect, { target: { value: CAT_ID } });
    const subSelect = await screen.findByLabelText(/^Subcategoria/i);
    fireEvent.change(subSelect, { target: { value: SUBCAT_ID } });

    const ignoreShortcut = await screen.findByRole("button", {
      name: /Ignorar esta previsão/i,
    });
    fireEvent.click(ignoreShortcut);

    const ignoreModal = await screen.findByRole("dialog", {
      name: /Ignorar esta previsão\?/i,
    });
    fireEvent.click(
      within(ignoreModal).getByRole("button", { name: /Confirmar e ignorar/i }),
    );

    await waitFor(() => {
      expect(ignored).toBe(true);
    });
    expect(
      await screen.findByRole("button", { name: "Desfazer" }),
    ).toBeInTheDocument();
  });

  it("RecurrencesPage permite ao OPERATOR ignorar e restaurar ocorrência individual pelo drawer", async () => {
    const occOpen = makeEntry({
      id: ENTRY_REC_ID,
      description: "Consultoria Mensal",
      originType: "RECURRENCE",
      recurrenceRuleId: RULE_ID,
    });
    let occIgnored = false;
    let restored = false;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();
        const base = mockBase(url, "OPERATOR");
        if (base) return base;

        if (url.includes(`/entries/${ENTRY_REC_ID}/ignore`) && method === "POST") {
          occIgnored = true;
          return ok({ ...occOpen, status: "IGNORED", effectiveStatus: "IGNORED" });
        }
        if (url.includes(`/entries/${ENTRY_REC_ID}/restore`) && method === "POST") {
          occIgnored = false;
          restored = true;
          return ok(occOpen);
        }
        if (url.includes(`/recurrences/${RULE_ID}`)) {
          return ok({
            rule: RULE_MAIN,
            occurrences: [
              occIgnored
                ? { ...occOpen, status: "IGNORED", effectiveStatus: "IGNORED" }
                : occOpen,
            ],
            pendingDeviations: [],
          });
        }
        if (url.includes("/recurrences")) {
          return ok([RULE_MAIN]);
        }
        return ok([]);
      }),
    );

    renderWithProviders(<RecurrencesPage />);
    const occBtn = await screen.findByRole("button", { name: /Ocorrências/i });
    fireEvent.click(occBtn);

    const ignoreMonthBtn = await screen.findByRole("button", {
      name: /Ignorar mês/i,
    });
    fireEvent.click(ignoreMonthBtn);
    const modal = await screen.findByRole("dialog", { name: /Ignorar este mês\?/i });
    fireEvent.click(
      within(modal).getByRole("button", { name: /Confirmar e ignorar/i }),
    );

    const restoreMonthBtn = await screen.findByRole("button", {
      name: /Restaurar mês/i,
    });
    expect(occIgnored).toBe(true);
    fireEvent.click(restoreMonthBtn);
    await waitFor(() => {
      expect(restored).toBe(true);
    });
    expect(HELP_CATALOG["entry.ignoreForecast"]).toBeDefined();
  });

  it("OverviewPage navega via deep link 'Ver ignoradas', TeamPermissionsPage lista entry:ignore e AuditLogPage traduz eventos sem vazar enums crus", async () => {
    // 1. humanizeError & humanizeAuditAction sem vazamento técnico
    expect(humanizeAuditAction("ENTRY_IGNORED")).toBe(
      "Previsão ignorada (não ocorreu)",
    );
    expect(humanizeAuditAction("ENTRY_RESTORED")).toBe("Previsão restaurada");
    const settledErr = humanizeApiError({
      error: {
        code: "IMMUTABLE_SETTLED_ENTRY",
        message: "IGNORED status blocked 422",
        status: 422,
        requestId: "req_017",
      },
    });
    expect(settledErr.message).not.toMatch(TECHNICAL_LEAK_REGEX);

    // 2. Deep link 'Ver ignoradas' em OverviewPage
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockBase(url, "OWNER");
        if (base) return base;
        if (url.includes("/entries/ignored-summary")) {
          return ok({
            totalCount: 2,
            byCurrency: [
              { currencyCode: "BRL", count: 2, totalPlannedMinor: 40_000 },
            ],
          });
        }
        return ok([]);
      }),
    );

    const { unmount: unmountOv } = renderWithProviders(<OverviewPage />);
    const verBtn = await screen.findByRole("button", { name: "Ver ignoradas" });
    fireEvent.click(verBtn);
    expect(window.location.pathname).toBe("/ledger");
    expect(window.location.search).toContain("status=IGNORED");
    expect(window.location.search).toContain("dateField=competence");
    unmountOv();

    // 3. TeamPermissionsPage exibe permissão granular entry:ignore
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockBase(url, "OWNER");
        if (base) return base;
        if (url.includes("/organizations/current/members")) return ok([]);
        if (url.includes("/organizations/current/invitations")) return ok([]);
        return ok([]);
      }),
    );

    const { unmount: unmountTeam } = renderWithProviders(<TeamPermissionsPage />);
    const addMemberBtn = await screen.findByRole("button", {
      name: /Adicionar Membro/i,
    });
    fireEvent.click(addMemberBtn);
    const teamDialog = await screen.findByRole("dialog");
    fireEvent.click(within(teamDialog).getByRole("button", { name: "Operador" }));
    const ctxCheckbox = within(teamDialog).getByLabelText(/Empresa Rocha/i) as HTMLInputElement;
    if (!ctxCheckbox.checked) {
      fireEvent.click(ctxCheckbox);
    }
    const ignorePermCb = within(teamDialog).getByLabelText(
      "Ignorar e restaurar previsões em aberto",
    ) as HTMLInputElement;
    const cancelPermCb = within(teamDialog).getByLabelText(
      "Cancelar contas em aberto",
    ) as HTMLInputElement;
    expect(ignorePermCb.checked).toBe(true);
    expect(cancelPermCb.checked).toBe(false);
    unmountTeam();

    // 4. AuditLogPage renderiza ENTRY_IGNORED e ENTRY_RESTORED em linguagem humana
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockBase(url, "OWNER");
        if (base) return base;
        if (url.includes("/audit-logs")) {
          return ok([
            {
              id: "90909090-9090-4090-8090-909090900017",
              organizationId: ORG_ID,
              contextId: CTX_ID,
              actorUserId: USER_ID,
              action: "ENTRY_IGNORED",
              entityType: "financial_entry",
              entityId: ENTRY_OPEN_ID,
              beforeState: {
                status: "PENDING",
                plannedAmountMinor: 25_000,
              },
              afterState: {
                status: "IGNORED",
                statusBeforeIgnore: "PENDING",
                reason: "Não ocorreu neste mês",
              },
              metadata: {
                ignoredAt: "2026-04-10T12:00:00.000Z",
                ignoredReason: "Não ocorreu neste mês",
              },
              occurredAt: "2026-04-10T12:00:00.000Z",
            },
            {
              id: "90909090-9090-4090-8090-909090900018",
              organizationId: ORG_ID,
              contextId: CTX_ID,
              actorUserId: USER_ID,
              action: "ENTRY_RESTORED",
              entityType: "financial_entry",
              entityId: ENTRY_OPEN_ID,
              beforeState: {
                status: "IGNORED",
                statusBeforeIgnore: "PENDING",
                ignoredReason: "Não ocorreu neste mês",
              },
              afterState: {
                status: "PENDING",
                plannedAmountMinor: 25_000,
              },
              metadata: {},
              occurredAt: "2026-04-10T12:05:00.000Z",
            },
          ]);
        }
        return ok([]);
      }),
    );

    renderWithProviders(<AuditLogPage />);
    expect(
      await screen.findByText("Previsão ignorada (não ocorreu)"),
    ).toBeInTheDocument();
    expect(screen.getByText("Previsão restaurada")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: /Comparar/i })[0]);
    expect(
      await screen.findByText("Ignorada (não ocorreu)"),
    ).toBeInTheDocument();
    expect(screen.getByText(/Situação antes de ignorar/i)).toBeInTheDocument();
    expect(document.body.textContent ?? "").not.toMatch(TECHNICAL_LEAK_REGEX);
  });
});

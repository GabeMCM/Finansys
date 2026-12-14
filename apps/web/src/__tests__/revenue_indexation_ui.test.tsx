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
  ErrorCodeSchema,
  type FinancialEntryDto,
  type IndexedExpenseDivergenceDto,
  type RecurrenceRuleDto,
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
import { SettleEntryModal } from "@/features/ledger/EntryActionModals.tsx";
import { EntryDetailDrawer } from "@/features/ledger/EntryDetailDrawer.tsx";
import { LedgerPage } from "@/features/ledger/LedgerPage.tsx";
import { QuickEntryDrawer } from "@/features/ledger/QuickEntryDrawer.tsx";
import { OverviewPage } from "@/features/overview/OverviewPage.tsx";
import { AnnualCyclesPage } from "@/features/planning/AnnualCyclesPage.tsx";
import { CycleClosurePage } from "@/features/planning/CycleClosurePage.tsx";
import { OccurrenceScopeEditModal } from "@/features/planning/OccurrenceScopeEditModal.tsx";
import { ProjectionsSimulatorPage } from "@/features/planning/ProjectionsSimulatorPage.tsx";
import { RecurrencesPage } from "@/features/planning/RecurrencesPage.tsx";
import { BudgetAlertsPanel } from "@/features/reporting/BudgetAlertsPanel.tsx";
import { ExecutiveDashboardPage } from "@/features/reporting/ExecutiveDashboardPage.tsx";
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
const ACC_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const CAT_EXP_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const CAT_INC_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const USER_ID = "99999999-9999-4999-8999-999999999999";
const INCOME_ENTRY_ID = "11111111-1111-4111-8111-111111111111";
const INCOME_RULE_ID = "22222222-2222-4222-8222-222222222222";
const INDEXED_RULE_ID = "33333333-3333-4333-8333-333333333333";
const EXPENSE_ENTRY_ID = "44444444-4444-4444-8444-444444444444";
const DIV_ID = "55555555-5555-4555-8555-555555555555";
const COMP_ENTRY_ID = "66666666-6666-4666-8666-666666666666";
const CYCLE_2026_ID = "77777777-7777-4777-8777-777777777777";
const CYCLE_2027_ID = "88888888-8888-4888-8888-888888888888";
const SIM_ID = "12121212-1212-4121-8121-121212121212";

const TECHNICAL_LEAK_REGEX =
  /(\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b|\b(?:400|401|403|404|409|422|429|500|502|503)(?!,\d{2})\b|PERCENTAGE_OF_REVENUE|RECURRENCE_RULE|REVENUE_INDEXED_FORMULA|INDEXED_TARGET_MUST_BE_INCOME|INDEXED_CYCLE_FORBIDDEN|INDEXED_DIVERGENCE_ALREADY_RESOLVED|INDEXED_EXPENSE_POST_PAYMENT_DIVERGENCE|INDEXED_EXPENSE_DIVERGENCE|INDEXED_EXPENSE_ZERO_BASE|INDEXED_RECURRENCE_UPDATED|COMPLEMENT_CREATED|AUTO_RESOLVED|ERR_|SQLSTATE|TypeError|ZodError)/i;

function ok(data: unknown, status = 200, warnings: unknown[] = []) {
  return new Response(
    JSON.stringify({
      data,
      pagination: { page: 1, pageSize: 50, totalItems: Array.isArray(data) ? data.length : 1, totalPages: 1 },
      meta: { requestId: "req_idx_ui", warnings },
    }),
    { status, headers: { "Content-Type": "application/json" } },
  );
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

function mockBaseApi(url: string): Response | null {
  if (url.includes("/auth/refresh")) {
    return ok({
      accessToken: "jwt-idx",
      expiresIn: 900,
      activeOrganization: {
        id: ORG_ID,
        name: "Família Silva",
        slug: "familia-silva",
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
        email: "gestor@familia.test",
        fullName: "Carlos Gestor",
        preferredLocale: "pt-BR",
        preferredTimezone: "America/Sao_Paulo",
        status: "ACTIVE",
        emailVerifiedAt: "2026-01-01T00:00:00.000Z",
      },
      activeOrganization: {
        id: ORG_ID,
        name: "Família Silva",
        slug: "familia-silva",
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
    return ok([
      {
        id: CTX_ID,
        organizationId: ORG_ID,
        name: "Finanças Pessoais",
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
        id: ACC_ID,
        organizationId: ORG_ID,
        contextId: CTX_ID,
        name: "Conta Corrente Principal",
        institution: "Banco Central",
        accountType: "CHECKING",
        currencyCode: "BRL",
        initialBalanceMinor: 600_000,
        initialBalanceDate: "2026-01-01",
        derivedCurrentBalanceMinor: 600_000,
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
        id: CAT_EXP_ID,
        organizationId: ORG_ID,
        contextId: CTX_ID,
        parentId: null,
        name: "Pensão e Repasses",
        nature: "EXPENSE",
        dreClassification: "OPERATIONAL_VARIABLE",
        isSystem: false,
        isActive: true,
        createdAt: "2026-01-01T00:00:00.000Z",
      },
      {
        id: CAT_INC_ID,
        organizationId: ORG_ID,
        contextId: CTX_ID,
        parentId: null,
        name: "Salário e Pró-Labore",
        nature: "INCOME",
        dreClassification: "GROSS_REVENUE",
        isSystem: false,
        isActive: true,
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
  }
  if (url.includes("/currencies")) {
    return ok([
      { code: "BRL", name: "Real", symbol: "R$", minorUnits: 2, isActive: true },
    ]);
  }
  return null;
}

const SAMPLE_INCOME_ENTRY: FinancialEntryDto = {
  id: INCOME_ENTRY_ID,
  organizationId: ORG_ID,
  contextId: CTX_ID,
  entryKind: "INCOME",
  originType: "MANUAL",
  description: "Salário CLT",
  notes: null,
  currencyCode: "BRL",
  plannedAmountMinor: 500_000,
  settledAmountMinor: 0,
  remainingAmountMinor: 500_000,
  categoryId: CAT_INC_ID,
  subcategoryId: null,
  expectedAccountId: ACC_ID,
  competenceDate: "2026-12-05",
  dueDate: "2026-12-05",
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

const SAMPLE_INCOME_RULE: RecurrenceRuleDto = {
  id: INCOME_RULE_ID,
  organizationId: ORG_ID,
  contextId: CTX_ID,
  description: "Salário CLT",
  entryKind: "INCOME",
  accountNature: "FIXED_CONTRACT",
  defaultAmountMinor: 500_000,
  currencyCode: "BRL",
  frequency: "MONTHLY",
  customIntervalUnit: null,
  customIntervalValue: null,
  nominalDay: 5,
  semiMonthlySecondDay: null,
  weekday: null,
  shortMonthPolicy: "LAST_CALENDAR_DAY",
  weekendPolicy: "KEEP",
  startDate: "2026-01-05",
  endDate: null,
  pausedAt: null,
  endedAt: null,
  expectedAccountId: ACC_ID,
  categoryId: CAT_INC_ID,
  subcategoryId: null,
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

const SAMPLE_INDEXED_RULE: RecurrenceRuleDto = {
  id: INDEXED_RULE_ID,
  organizationId: ORG_ID,
  contextId: CTX_ID,
  description: "Pensão Alimentícia",
  entryKind: "EXPENSE",
  accountNature: "CONTINUOUS_VARIABLE",
  defaultAmountMinor: 150_000,
  currencyCode: "BRL",
  frequency: "MONTHLY",
  customIntervalUnit: null,
  customIntervalValue: null,
  nominalDay: 10,
  semiMonthlySecondDay: null,
  weekday: null,
  shortMonthPolicy: "LAST_CALENDAR_DAY",
  weekendPolicy: "KEEP",
  startDate: "2026-01-10",
  endDate: null,
  pausedAt: null,
  endedAt: null,
  expectedAccountId: ACC_ID,
  categoryId: CAT_EXP_ID,
  subcategoryId: null,
  notes: null,
  status: "ACTIVE",
  amountMode: "PERCENTAGE_OF_REVENUE",
  indexation: {
    percentageBps: 3000,
    targetType: "RECURRENCE_RULE",
    baseRecurrenceRuleId: INCOME_RULE_ID,
    baseCategoryId: null,
    baseSubcategoryId: null,
    targetLabel: "Salário CLT",
    formulaLabelPT: "30,00% sobre Salário CLT",
  },
  deviationDismissedUntil: null,
  pendingDeviation: null,
  createdByUserId: USER_ID,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function QuickEntryLauncher() {
  const { activeContext, openQuickEntry } = useFinanceWorkspace();
  return (
    <div>
      {activeContext && (
        <button
          type="button"
          onClick={() => openQuickEntry({ tab: "EXPENSE" })}
        >
          Abrir lançamento rápido
        </button>
      )}
      <QuickEntryDrawer />
    </div>
  );
}

describe("TASK-007 — UI de Despesas Variáveis Indexadas a Percentual sobre Receita", () => {
  it("QuickEntryDrawer alterna Valor fixo vs % sobre receita, exibe prévia instantânea explicável e estado aguardando base", async () => {
    let createdPayload: Record<string, unknown> | null = null;
    let previewCalls = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const base = mockBaseApi(url);
        if (base) return base;

        if (
          url.includes(`/contexts/${CTX_ID}/entries`) &&
          (!init?.method || init.method === "GET")
        ) {
          return ok([SAMPLE_INCOME_ENTRY]);
        }
        if (url.includes(`/contexts/${CTX_ID}/recurrences`)) {
          return ok([SAMPLE_INCOME_RULE]);
        }
        if (url.includes(`/contexts/${CTX_ID}/annual-cycles`)) {
          return ok([]);
        }
        if (url.includes(`/contexts/${CTX_ID}/reserves`)) {
          return ok([]);
        }
        if (
          url.includes(`/contexts/${CTX_ID}/indexed-expenses/preview`) &&
          init?.method === "POST"
        ) {
          previewCalls += 1;
          const body = JSON.parse(String(init.body));
          if (body.indexation?.targetType === "CATEGORY") {
            return ok({
              percentageBps: body.indexation.percentageBps,
              baseAmountMinor: 0,
              computedAmountMinor: 0,
              targetLabel: "Salário e Pró-Labore",
              formulaLabelPT: "25,00% sobre Salário e Pró-Labore",
              awaitingBaseRevenue: true,
              contributors: [],
              warnings: [
                {
                  code: "INDEXED_EXPENSE_ZERO_BASE",
                  message: "Ainda não há receita base elegível na competência.",
                },
              ],
            });
          }
          return ok({
            percentageBps: body.indexation.percentageBps,
            baseAmountMinor: 500_000,
            computedAmountMinor: 150_000,
            targetLabel: "Salário CLT",
            formulaLabelPT: "30,00% sobre Salário CLT",
            awaitingBaseRevenue: false,
            contributors: [
              {
                entryId: INCOME_ENTRY_ID,
                description: "Salário CLT",
                status: "PENDING",
                competenceDate: "2026-12-05",
                originalMinor: 500_000,
                originalCurrencyCode: "BRL",
                contributionInExpenseCurrencyMinor: 500_000,
              },
            ],
            warnings: [],
          });
        }
        if (
          url.includes(`/contexts/${CTX_ID}/entries`) &&
          init?.method === "POST"
        ) {
          createdPayload = JSON.parse(String(init.body));
          return ok(
            {
              ...SAMPLE_INCOME_ENTRY,
              id: EXPENSE_ENTRY_ID,
              entryKind: "EXPENSE",
              description: String(createdPayload?.description ?? "Pensão"),
              plannedAmountMinor: 150_000,
              remainingAmountMinor: 150_000,
              amountMode: "PERCENTAGE_OF_REVENUE",
              indexation: {
                percentageBps: 3000,
                targetType: "ENTRY",
                baseEntryId: INCOME_ENTRY_ID,
                targetLabel: "Salário CLT",
                formulaLabelPT: "30,00% sobre Salário CLT",
                lastComputedBaseMinor: 500_000,
                lastComputedAt: "2026-12-03T12:00:00.000Z",
                awaitingBaseRevenue: false,
                openDivergenceId: null,
              },
            },
            201,
          );
        }
        return ok([]);
      }),
    );

    renderWithProviders(<QuickEntryLauncher />);

    const openBtn = await screen.findByRole("button", {
      name: /Abrir lançamento rápido/i,
    });
    fireEvent.click(openBtn);

    // Padrão é Valor fixo (zero atrito)
    const fixedRadio = await screen.findByRole("radio", {
      name: /Valor fixo/i,
    });
    expect(fixedRadio).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByLabelText(/Percentual \(%\)/i)).not.toBeInTheDocument();

    // Alterna em 1 clique para % sobre receita
    const pctModeRadio = screen.getByRole("radio", {
      name: /% sobre receita/i,
    });
    fireEvent.click(pctModeRadio);
    expect(pctModeRadio).toHaveAttribute("aria-checked", "true");

    // Preenche percentual = 25,00% com vínculo padrão (Categoria no mês -> base 0 -> aguardando receita)
    const pctInput = await screen.findByLabelText(/Percentual \(%\)/i);
    fireEvent.change(pctInput, { target: { value: "25,00" } });

    expect(
      await screen.findByText(/Aguardando receita base no mês/i),
    ).toBeInTheDocument();
    expect(previewCalls).toBeGreaterThanOrEqual(1);

    // Seleciona "Lançamento específico" e informa 30,00%
    fireEvent.click(
      screen.getByRole("radio", { name: /Lançamento específico/i }),
    );
    fireEvent.change(pctInput, { target: { value: "30,00" } });

    // Prévia instantânea explicável com fórmula humana e valores exatos
    expect(
      await screen.findByText("30,00% sobre Salário CLT"),
    ).toBeInTheDocument();
    expect(screen.getByText(/1\.500,00/)).toBeInTheDocument();
    expect(screen.getAllByText(/5\.000,00/).length).toBeGreaterThanOrEqual(2);

    // Marca "Ainda vou pagar" e salva despesa indexada
    fireEvent.click(screen.getByRole("button", { name: /Ainda vou pagar/i }));
    fireEvent.click(screen.getByRole("button", { name: /Mais opções/i }));
    fireEvent.change(await screen.findByLabelText(/^Observações/i), {
      target: { value: "Pensão Alimentícia Dez/2026" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Salvar Lançamento/i }),
    );

    await waitFor(() => {
      expect(createdPayload).toMatchObject({
        entryKind: "EXPENSE",
        notes: "Pensão Alimentícia Dez/2026",
        amountMode: "PERCENTAGE_OF_REVENUE",
        indexation: {
          percentageBps: 3000,
          targetType: "ENTRY",
          baseEntryId: INCOME_ENTRY_ID,
        },
      });
    });
  });

  it("Recorrências e edição em escopo suportam % sobre receita, selos e reconversão para valor fixo", async () => {
    let createdRulePayload: Record<string, unknown> | null = null;
    let scopeEditPayload: Record<string, unknown> | null = null;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const base = mockBaseApi(url);
        if (base) return base;

        if (
          url.includes(`/contexts/${CTX_ID}/recurrences`) &&
          init?.method === "POST"
        ) {
          createdRulePayload = JSON.parse(String(init.body));
          return ok(SAMPLE_INDEXED_RULE, 201);
        }
        if (url.includes(`/contexts/${CTX_ID}/recurrences`)) {
          return ok([SAMPLE_INCOME_RULE, SAMPLE_INDEXED_RULE]);
        }
        if (url.includes(`/contexts/${CTX_ID}/indexed-expenses/preview`)) {
          return ok({
            percentageBps: 3000,
            baseAmountMinor: 500_000,
            computedAmountMinor: 150_000,
            targetLabel: "Salário CLT",
            formulaLabelPT: "30,00% sobre Salário CLT",
            awaitingBaseRevenue: false,
            contributors: [],
            warnings: [],
          });
        }
        if (url.includes(`/recurrences/${INDEXED_RULE_ID}`)) {
          return ok({
            rule: SAMPLE_INDEXED_RULE,
            occurrences: [],
            pendingDeviation: null,
          });
        }
        if (
          url.includes(`/recurrences/occurrences/${EXPENSE_ENTRY_ID}`) &&
          init?.method === "PATCH"
        ) {
          scopeEditPayload = JSON.parse(String(init.body));
          return ok({
            entry: {
              ...SAMPLE_INCOME_ENTRY,
              id: EXPENSE_ENTRY_ID,
              entryKind: "EXPENSE",
              plannedAmountMinor: 160_000,
              amountMode: "FIXED",
              indexation: null,
            },
            updatedCount: 1,
            skippedManualOverridesCount: 0,
            updatedRule: SAMPLE_INDEXED_RULE,
          });
        }
        return ok([]);
      }),
    );

    const { unmount } = renderWithProviders(<RecurrencesPage />);

    // Tabela de recorrências exibe selo percentual humano
    expect(
      (await screen.findAllByText("30,00% sobre Salário CLT")).length,
    ).toBeGreaterThan(0);

    // Abre drawer de Nova recorrência -> alterna para % sobre receita
    fireEvent.click(screen.getByRole("button", { name: /Nova recorrência/i }));
    const drawerDialog = await screen.findByRole("dialog");

    fireEvent.click(
      within(drawerDialog).getByRole("radio", { name: /% sobre receita/i }),
    );
    // Recorrências não permitem Lançamento específico
    expect(
      within(drawerDialog).queryByRole("radio", {
        name: /Lançamento específico/i,
      }),
    ).not.toBeInTheDocument();

    // TASK-013: RecurrenceRuleDrawer não exibe campo Descrição (identificação pela Categoria/Subcategoria)
    expect(
      within(drawerDialog).queryByLabelText(/^Descrição/i),
    ).toBeNull();
    fireEvent.change(
      within(drawerDialog).getByLabelText(/Percentual \(%\)/i),
      { target: { value: "30,00" } },
    );

    expect(
      await within(drawerDialog).findByText("30,00% sobre Salário CLT"),
    ).toBeInTheDocument();

    fireEvent.click(
      within(drawerDialog).getByRole("button", { name: /Salvar recorrência/i }),
    );

    await waitFor(() => {
      expect(createdRulePayload).toMatchObject({
        entryKind: "EXPENSE",
        amountMode: "PERCENTAGE_OF_REVENUE",
        indexation: {
          percentageBps: 3000,
          targetType: "RECURRENCE_RULE",
          baseRecurrenceRuleId: INCOME_RULE_ID,
        },
      });
      expect(createdRulePayload).not.toHaveProperty("description");
    });

    unmount();

    // Testa reconversão pontual (ONLY_THIS) de % sobre receita para Valor fixo
    const indexedOccurrence: FinancialEntryDto = {
      ...SAMPLE_INCOME_ENTRY,
      id: EXPENSE_ENTRY_ID,
      entryKind: "EXPENSE",
      description: "Pensão Alimentícia",
      plannedAmountMinor: 150_000,
      remainingAmountMinor: 150_000,
      categoryId: CAT_EXP_ID,
      recurrenceRuleId: INDEXED_RULE_ID,
      originType: "RECURRENCE",
      amountMode: "PERCENTAGE_OF_REVENUE",
      indexation: {
        percentageBps: 3000,
        targetType: "RECURRENCE_RULE",
        baseRecurrenceRuleId: INCOME_RULE_ID,
        baseEntryId: null,
        baseCategoryId: null,
        baseSubcategoryId: null,
        targetLabel: "Salário CLT",
        formulaLabelPT: "30,00% sobre Salário CLT",
        lastComputedBaseMinor: 500_000,
        lastComputedAt: "2026-12-01T00:00:00.000Z",
        awaitingBaseRevenue: false,
        openDivergenceId: null,
      },
    };

    renderWithProviders(
      <OccurrenceScopeEditModal
        entry={indexedOccurrence}
        categories={[]}
        accounts={[]}
        onClose={vi.fn()}
        onSuccess={vi.fn()}
      />,
    );

    expect(
      await screen.findByText(/Editar ocorrência da recorrência/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("radio", { name: /% sobre receita/i }),
    ).toHaveAttribute("aria-checked", "true");

    // Reconverte apenas esta ocorrência para Valor fixo R$ 1.600,00
    fireEvent.click(screen.getByRole("radio", { name: /Valor fixo/i }));
    const fixedAmountInput = await screen.findByLabelText(
      /Novo valor planejado/i,
    );
    fireEvent.change(fixedAmountInput, { target: { value: "1.600,00" } });
    fireEvent.click(
      screen.getByRole("button", { name: /Aplicar alteração/i }),
    );

    await waitFor(() => {
      expect(scopeEditPayload).toMatchObject({
        scope: "ONLY_THIS",
        amountMode: "FIXED",
        indexation: null,
        plannedAmountMinor: 160_000,
      });
    });
  });

  it("SettleEntryModal e LedgerPage permitem liquidar valor divergente mantendo calculado visível", async () => {
    let settlePayload: Record<string, unknown> | null = null;

    const indexedEntry: FinancialEntryDto = {
      ...SAMPLE_INCOME_ENTRY,
      id: EXPENSE_ENTRY_ID,
      entryKind: "EXPENSE",
      description: "Pensão Mensal",
      plannedAmountMinor: 150_450,
      settledAmountMinor: 0,
      remainingAmountMinor: 150_450,
      categoryId: CAT_EXP_ID,
      amountMode: "PERCENTAGE_OF_REVENUE",
      indexation: {
        percentageBps: 3000,
        targetType: "RECURRENCE_RULE",
        baseRecurrenceRuleId: INCOME_RULE_ID,
        baseEntryId: null,
        baseCategoryId: null,
        baseSubcategoryId: null,
        targetLabel: "Salário CLT",
        formulaLabelPT: "30,00% sobre Salário CLT",
        lastComputedBaseMinor: 501_500,
        lastComputedAt: "2026-12-03T10:00:00.000Z",
        awaitingBaseRevenue: false,
        openDivergenceId: null,
      },
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const base = mockBaseApi(url);
        if (base) return base;

        if (url.includes(`/contexts/${CTX_ID}/entries`)) {
          return ok([indexedEntry]);
        }
        if (
          url.includes(`/entries/${EXPENSE_ENTRY_ID}/settle`) &&
          init?.method === "POST"
        ) {
          settlePayload = JSON.parse(String(init.body));
          return ok({
            entry: {
              ...indexedEntry,
              status: "SETTLED",
              effectiveStatus: "SETTLED",
              settledAmountMinor: 150_000,
              remainingAmountMinor: 0,
            },
            movement: {},
            variance: { absoluteMinor: -450, percentageBps: -30 },
          });
        }
        return ok([]);
      }),
    );

    const { unmount } = renderWithProviders(<LedgerPage />);
    expect(
      (await screen.findAllByText("30,00% sobre Salário CLT")).length,
    ).toBeGreaterThan(0);
    unmount();

    renderWithProviders(
      <SettleEntryModal
        entry={indexedEntry}
        accounts={[
          {
            id: ACC_ID,
            organizationId: ORG_ID,
            contextId: CTX_ID,
            name: "Conta Corrente Principal",
            institution: "Banco Central",
            accountType: "CHECKING",
            currencyCode: "BRL",
            initialBalanceMinor: 600_000,
            initialBalanceDate: "2026-01-01",
            derivedCurrentBalanceMinor: 600_000,
            isLiquid: true,
            status: "ACTIVE",
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        ]}
        canManageReserves={false}
        onClose={vi.fn()}
        onSuccess={vi.fn()}
      />,
    );

    expect(await screen.findByText("Calculado (%)")).toBeInTheDocument();
    expect(screen.getByText("30,00% sobre Salário CLT")).toBeInTheDocument();

    const settleInput = screen.getByLabelText(
      /Valor efetivo pago/i,
    ) as HTMLInputElement;
    expect(settleInput.value).toContain("1.504,50");

    // Usuário paga R$ 1.500,00 (divergente dos R$ 1.504,50 calculados)
    fireEvent.change(settleInput, { target: { value: "1.500,00" } });
    expect(
      await screen.findByText(/Diferença frente ao previsto:/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/-R\$ 4,50/)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /Confirmar pagamento/i }),
    );

    await waitFor(() => {
      expect(settlePayload).toMatchObject({
        accountId: ACC_ID,
        amountMinor: 150_000,
        mode: "FINAL",
      });
    });
  });

  it("OverviewPage e ExecutiveDashboardPage exibem alerta de divergência pós-pagamento com complemento em 1 clique e dispensa", async () => {
    const sampleDivergence: IndexedExpenseDivergenceDto = {
      id: DIV_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      expenseEntryId: EXPENSE_ENTRY_ID,
      expenseDescription: "Pensão Alimentícia Novembro",
      expenseStatus: "SETTLED",
      expenseCompetenceDate: "2026-11-05",
      expenseSettlementDate: "2026-11-05",
      triggerEntryId: INCOME_ENTRY_ID,
      currencyCode: "BRL",
      percentageBps: 3000,
      formulaLabelPT: "30,00% sobre Salário e Pró-Labore",
      computedBaseMinor: 600_000,
      paidAmountMinor: 150_000,
      previousPlannedAmountMinor: 150_000,
      theoreticalAmountMinor: 180_000,
      differenceMinor: 30_000,
      status: "OPEN",
      complementaryEntryId: null,
      resolutionNotes: null,
      resolvedByUserId: null,
      resolvedAt: null,
      detectedAt: "2026-11-20T14:00:00.000Z",
      updatedAt: "2026-11-20T14:00:00.000Z",
    };

    let complementCalls = 0;
    let dismissCalls = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const base = mockBaseApi(url);
        if (base) return base;

        if (
          url.includes(`/contexts/${CTX_ID}/indexed-expenses/divergences`)
        ) {
          return ok([sampleDivergence]);
        }
        if (
          url.includes(`/indexed-expenses/divergences/${DIV_ID}/create-complement`) &&
          init?.method === "POST"
        ) {
          complementCalls += 1;
          return ok(
            {
              divergence: {
                ...sampleDivergence,
                status: "COMPLEMENT_CREATED",
                complementaryEntryId: COMP_ENTRY_ID,
              },
              complementaryEntry: {
                ...SAMPLE_INCOME_ENTRY,
                id: COMP_ENTRY_ID,
                entryKind: "EXPENSE",
                description: "Complemento Pensão Alimentícia Novembro",
                plannedAmountMinor: 30_000,
                remainingAmountMinor: 30_000,
              },
            },
            201,
          );
        }
        if (
          url.includes(`/indexed-expenses/divergences/${DIV_ID}/dismiss`) &&
          init?.method === "POST"
        ) {
          dismissCalls += 1;
          return ok({ ...sampleDivergence, status: "DISMISSED" });
        }
        if (url.includes(`/contexts/${CTX_ID}/balances-summary`)) {
          return ok({
            contextId: CTX_ID,
            currencyCode: "BRL",
            bankBalanceMinor: 600_000,
            liquidBankBalanceMinor: 600_000,
            illiquidBankBalanceMinor: 0,
            reservedBalanceMinor: 100_000,
            committedBalanceMinor: 0,
            freeBalanceMinor: 500_000,
            activeAccountsCount: 1,
            activeReservesCount: 1,
            committedCount: 0,
            currencyBreakdowns: [],
            activeWarnings: [],
            missingExchangeRates: [],
          });
        }
        if (url.includes("/reporting/dashboard")) {
          return ok({
            organizationId: ORG_ID,
            contextIds: [CTX_ID],
            currencyCode: "BRL",
            from: "2026-11-01",
            to: "2026-11-30",
            asOfDate: "2026-11-20",
            kpis: {
              netRevenueMinor: 600_000,
              totalExpensesMinor: 150_000,
              netOperationalResultMinor: 450_000,
              netMarginBps: 7500,
              previousPeriodNetRevenueMinor: 500_000,
              previousPeriodTotalExpensesMinor: 150_000,
              previousPeriodNetResultMinor: 350_000,
              revenueDeltaMinor: 100_000,
              revenueDeltaPercentBps: 2000,
              expenseDeltaMinor: 0,
              expenseDeltaPercentBps: 0,
              resultDeltaMinor: 100_000,
              resultDeltaPercentBps: 2857,
            },
            balances: {
              bankBalanceMinor: 600_000,
              liquidBankBalanceMinor: 600_000,
              illiquidBankBalanceMinor: 0,
              reservedBalanceMinor: 100_000,
              committedBalanceMinor: 0,
              freeBalanceMinor: 500_000,
              contextSummaries: [],
            },
            evolution: [],
            expenseByCategory: [],
            incomeByCategory: [],
            expenseByCostCenter: [],
            alerts: [
              {
                code: "INDEXED_EXPENSE_POST_PAYMENT_DIVERGENCE",
                severity: "AMBER",
                title: "Diferença pós-pagamento em Pensão Alimentícia Novembro",
                message:
                  "A receita base mudou após o pagamento. Novo valor calculado de R$ 1.800,00 frente a R$ 1.500,00 pagos.",
                contextId: CTX_ID,
                contextName: "Finanças Pessoais",
                entityId: DIV_ID,
                amountMinor: 30_000,
                currencyCode: "BRL",
                usagePercentBps: 3000,
              },
            ],
            missingExchangeRates: [],
            warnings: [],
          });
        }
        return ok([]);
      }),
    );

    const { unmount } = renderWithProviders(<OverviewPage />);

    // Banner persistente não-bloqueante visível com diferença e ação em 1 clique
    expect(
      await screen.findByText(
        /Receita base alterada após pagamento de despesa percentual/i,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Pensão Alimentícia Novembro")).toBeInTheDocument();
    expect(
      screen.getByText("30,00% sobre Salário e Pró-Labore"),
    ).toBeInTheDocument();
    expect(screen.getByText(/1\.500,00/)).toBeInTheDocument();
    expect(screen.getByText(/1\.800,00/)).toBeInTheDocument();
    expect(screen.getByText(/\+R\$\s*300,00/)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /Lançar ajuste complementar/i }),
    );
    await waitFor(() => {
      expect(complementCalls).toBe(1);
    });
    expect(
      await screen.findByText(/Ajuste complementar lançado/i),
    ).toBeInTheDocument();

    unmount();

    // ExecutiveDashboardPage também exibe banner + alerta no BudgetAlertsPanel e permite dispensar
    renderWithProviders(<ExecutiveDashboardPage />);

    expect(
      await screen.findByText("Divergência pós-pagamento"),
    ).toBeInTheDocument();
    expect(screen.getByText("30,00% sobre receita")).toBeInTheDocument();
    expect(screen.queryByText(/% do previsto/i)).not.toBeInTheDocument();
    expect(
      await screen.findByRole("button", { name: /Dispensar/i }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Dispensar/i }));
    await waitFor(() => {
      expect(dismissCalls).toBe(1);
    });

    // Garante que EntryDetailDrawer também aceita e renderiza fórmula + divergência
    const settledIndexed: FinancialEntryDto = {
      ...SAMPLE_INCOME_ENTRY,
      id: EXPENSE_ENTRY_ID,
      entryKind: "EXPENSE",
      description: "Pensão Alimentícia Novembro",
      plannedAmountMinor: 150_000,
      settledAmountMinor: 150_000,
      remainingAmountMinor: 0,
      status: "SETTLED",
      effectiveStatus: "SETTLED",
      categoryId: CAT_EXP_ID,
      amountMode: "PERCENTAGE_OF_REVENUE",
      indexation: {
        percentageBps: 3000,
        targetType: "CATEGORY",
        baseEntryId: null,
        baseRecurrenceRuleId: null,
        baseCategoryId: CAT_INC_ID,
        baseSubcategoryId: null,
        targetLabel: "Salário e Pró-Labore",
        formulaLabelPT: "30,00% sobre Salário e Pró-Labore",
        lastComputedBaseMinor: 500_000,
        lastComputedAt: "2026-11-05T10:00:00.000Z",
        awaitingBaseRevenue: false,
        openDivergenceId: DIV_ID,
      },
    };
    renderWithProviders(
      <EntryDetailDrawer
        entry={settledIndexed}
        categories={[]}
        accounts={[]}
        canSettle={false}
        canReverse={true}
        canCancel={false}
        canAttach={false}
        onClose={vi.fn()}
        onRequestSettle={vi.fn()}
        onRequestReverse={vi.fn()}
        onRequestCancel={vi.fn()}
      />,
    );
    expect(
      await screen.findByText(/Regra percentual sobre receita/i),
    ).toBeInTheDocument();

    renderWithProviders(
      <BudgetAlertsPanel
        alerts={[
          {
            code: "INDEXED_EXPENSE_DIVERGENCE",
            severity: "AMBER",
            title: "Diferença em despesa indexada",
            message: "Receita base mudou após pagamento.",
            usagePercentBps: 2550,
            amountMinor: 12_500,
            currencyCode: "BRL",
          },
          {
            code: "BUDGET_WARNING_85",
            severity: "AMBER",
            title: "Consumo elevado em Moradia",
            message: "Atenção ao orçamento mensal.",
            usagePercentBps: 8850,
          },
        ]}
      />,
    );
    expect(screen.getByText("25,50% sobre receita")).toBeInTheDocument();
    expect(screen.getByText("88,5% do previsto")).toBeInTheDocument();
  });

  it("AnnualCyclesPage, CycleClosurePage e ProjectionsSimulatorPage exibem claramente selo e fórmula percentual", async () => {
    const budgetItems = [
      {
        id: "91919191-9191-4919-8919-919191919191",
        organizationId: ORG_ID,
        contextId: CTX_ID,
        annualCycleId: CYCLE_2027_ID,
        itemKind: "INCOME",
        sourceType: "RECURRENCE_SUGGESTION",
        recurrenceRuleId: INCOME_RULE_ID,
        commitmentId: null,
        reserveId: null,
        categoryId: CAT_INC_ID,
        subcategoryId: null,
        label: "Salário CLT",
        accountNature: "FIXED_CONTRACT",
        currencyCode: "BRL",
        previousCycleProjectedMinor: 6_000_000,
        previousCycleRealizedMinor: 6_000_000,
        previousCycleMonthlyAvgMinor: 500_000,
        previousCycleOccurrencesCount: 12,
        suggestionReasonCode: "FIXED_CONTRACT_LATEST",
        suggestionExplanation: "Mantido pelo último salário vigente.",
        adjustmentJustification: null,
        reviewStatus: "ACCEPTED",
        amountMode: "FIXED",
        indexation: null,
        months: Array.from({ length: 12 }, (_, idx) => ({
          id: `10000000-0000-4000-8000-0000000000${String(idx + 1).padStart(2, "0")}`,
          monthNumber: idx + 1,
          suggestedAmountMinor: 550_000,
          confirmedAmountMinor: 550_000,
        })),
      },
      {
        id: "92929292-9292-4929-8929-929292929292",
        organizationId: ORG_ID,
        contextId: CTX_ID,
        annualCycleId: CYCLE_2027_ID,
        itemKind: "EXPENSE",
        sourceType: "RECURRENCE_SUGGESTION",
        recurrenceRuleId: INDEXED_RULE_ID,
        commitmentId: null,
        reserveId: null,
        categoryId: CAT_EXP_ID,
        subcategoryId: null,
        label: "Pensão Alimentícia",
        accountNature: "CONTINUOUS_VARIABLE",
        currencyCode: "BRL",
        previousCycleProjectedMinor: 1_800_000,
        previousCycleRealizedMinor: 1_800_000,
        previousCycleMonthlyAvgMinor: 150_000,
        previousCycleOccurrencesCount: 12,
        suggestionReasonCode: "REVENUE_INDEXED_FORMULA",
        suggestionExplanation:
          "Calculado automaticamente como 30,00% da projeção de Salário CLT (R$ 5.500,00) = R$ 1.650,00/mês.",
        adjustmentJustification: null,
        reviewStatus: "ACCEPTED",
        amountMode: "PERCENTAGE_OF_REVENUE",
        indexation: {
          percentageBps: 3000,
          targetType: "RECURRENCE_RULE",
          baseRecurrenceRuleId: INCOME_RULE_ID,
          baseCategoryId: null,
          baseSubcategoryId: null,
          targetLabel: "Salário CLT",
          formulaLabelPT: "30,00% sobre Salário CLT",
        },
        months: Array.from({ length: 12 }, (_, idx) => ({
          id: `20000000-0000-4000-8000-0000000000${String(idx + 1).padStart(2, "0")}`,
          monthNumber: idx + 1,
          suggestedAmountMinor: 165_000,
          confirmedAmountMinor: 165_000,
        })),
      },
    ];

    const cycle2026 = {
      id: CYCLE_2026_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      year: 2026,
      startDate: "2026-01-01",
      endDate: "2026-12-31",
      status: "ACTIVE",
      closedAt: null,
      closedByUserId: null,
      hasPostCloseAdjustments: false,
      createdByUserId: USER_ID,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    const cycle2027 = {
      ...cycle2026,
      id: CYCLE_2027_ID,
      year: 2027,
      startDate: "2027-01-01",
      endDate: "2027-12-31",
      status: "PLANNING",
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockBaseApi(url);
        if (base) return base;

        if (url.includes("/annual-cycles/2026/closure-review")) {
          return ok({
            closingCycle: cycle2026,
            nextCycle: cycle2027,
            openObligations: [],
            items: budgetItems,
            summary: {
              projectedIncomeMinor: 6_600_000,
              projectedExpenseMinor: 1_980_000,
              carryoverCommitmentsMinor: 0,
              plannedReservesMinor: 0,
              projectedAnnualResultMinor: 4_620_000,
            },
          });
        }
        if (url.includes("/annual-cycles/2027")) {
          return ok({
            cycle: cycle2027,
            months: Array.from({ length: 12 }, (_, idx) => ({
              monthNumber: idx + 1,
              yearMonth: `2027-${String(idx + 1).padStart(2, "0")}`,
              plannedIncomeMinor: 550_000,
              realizedIncomeMinor: 0,
              plannedExpenseMinor: 165_000,
              realizedExpenseMinor: 0,
              plannedReserveMinor: 0,
              projectedResultMinor: 385_000,
              realizedResultMinor: 0,
            })),
            closureSnapshot: null,
            postCloseEntriesCount: 0,
          });
        }
        if (url.includes("/annual-cycles/2026")) {
          return ok({
            cycle: cycle2026,
            months: Array.from({ length: 12 }, (_, idx) => ({
              monthNumber: idx + 1,
              yearMonth: `2026-${String(idx + 1).padStart(2, "0")}`,
              plannedIncomeMinor: 500_000,
              realizedIncomeMinor: 500_000,
              plannedExpenseMinor: 150_000,
              realizedExpenseMinor: 150_000,
              plannedReserveMinor: 0,
              projectedResultMinor: 350_000,
              realizedResultMinor: 350_000,
            })),
            closureSnapshot: null,
            postCloseEntriesCount: 0,
          });
        }
        if (url.includes(`/contexts/${CTX_ID}/annual-cycles`)) {
          return ok([cycle2026, cycle2027]);
        }
        if (url.includes(`/contexts/${CTX_ID}/recurrences`)) {
          return ok([SAMPLE_INCOME_RULE, SAMPLE_INDEXED_RULE]);
        }
        if (url.includes(`/contexts/${CTX_ID}/planning/projections`)) {
          return ok({
            contextId: CTX_ID,
            currencyCode: "BRL",
            from: "2026-01",
            to: "2026-12",
            currentBankBalanceMinor: 600_000,
            months: [
              {
                yearMonth: "2026-06",
                openingBalanceMinor: 600_000,
                realizedIncomeMinor: 0,
                committedIncomeMinor: 500_000,
                plannedIncomeMinor: 0,
                realizedExpenseMinor: 0,
                committedExpenseMinor: 150_000,
                plannedExpenseMinor: 0,
                commitmentsExpenseMinor: 0,
                commitmentsIncomeMinor: 0,
                plannedReservesMinor: 0,
                projectedResultMinor: 350_000,
                closingBalanceMinor: 950_000,
                freeBalanceMinor: 950_000,
                isNegativeBalance: false,
              },
            ],
          });
        }
        if (url.includes(`/contexts/${CTX_ID}/simulations`)) {
          return ok([
            {
              id: SIM_ID,
              organizationId: ORG_ID,
              contextId: CTX_ID,
              baseAnnualCycleId: CYCLE_2026_ID,
              name: "Aumento Salarial +20%",
              description: null,
              status: "DRAFT",
              promotedAt: null,
              promotedByUserId: null,
              createdByUserId: USER_ID,
              createdAt: "2026-06-01T00:00:00.000Z",
              updatedAt: "2026-06-01T00:00:00.000Z",
            },
          ]);
        }
        if (url.includes(`/simulations/${SIM_ID}`)) {
          return ok({
            simulation: {
              id: SIM_ID,
              organizationId: ORG_ID,
              contextId: CTX_ID,
              baseAnnualCycleId: CYCLE_2026_ID,
              name: "Aumento Salarial +20%",
              description: null,
              status: "DRAFT",
              promotedAt: null,
              promotedByUserId: null,
              createdByUserId: USER_ID,
              createdAt: "2026-06-01T00:00:00.000Z",
              updatedAt: "2026-06-01T00:00:00.000Z",
            },
            adjustments: [
              {
                id: "93939393-9393-4939-8939-939393939393",
                organizationId: ORG_ID,
                contextId: CTX_ID,
                simulationId: SIM_ID,
                adjustmentType: "MODIFY_RECURRENCE",
                label: "Reajuste Salário CLT para R$ 6.000",
                entryKind: "INCOME",
                targetRecurrenceRuleId: INCOME_RULE_ID,
                targetCategoryId: null,
                amountMinor: 600_000,
                deltaPercentBps: null,
                currencyCode: "BRL",
                installmentsCount: null,
                startYearMonth: "2026-06",
                endYearMonth: "2026-12",
                payload: {},
                createdAt: "2026-06-01T00:00:00.000Z",
                updatedAt: "2026-06-01T00:00:00.000Z",
              },
            ],
            official: {
              contextId: CTX_ID,
              currencyCode: "BRL",
              from: "2026-01",
              to: "2026-12",
              currentBankBalanceMinor: 600_000,
              months: [],
            },
            simulated: {
              contextId: CTX_ID,
              currencyCode: "BRL",
              from: "2026-01",
              to: "2026-12",
              currentBankBalanceMinor: 600_000,
              months: [],
            },
            comparison: [
              {
                yearMonth: "2026-06",
                officialClosingBalanceMinor: 950_000,
                simulatedClosingBalanceMinor: 1_020_000,
                officialResultMinor: 350_000,
                simulatedResultMinor: 420_000,
                deltaMinor: 70_000,
                isSimulatedNegative: false,
              },
            ],
            annualNetDeltaMinor: 490_000,
          });
        }
        return ok([]);
      }),
    );

    // 1. AnnualCyclesPage (ciclo 2027 em planejamento com itens orçamentários)
    const { unmount: unmountCycles } = renderWithProviders(
      <AnnualCyclesPage />,
    );
    const cycle2027Btn = await screen.findByRole("button", { name: /2027/i });
    fireEvent.click(cycle2027Btn);
    expect(
      (await screen.findAllByText(/30,00% sobre Salário CLT/i)).length,
    ).toBeGreaterThan(0);
    unmountCycles();

    // 2. CycleClosurePage (Passo 2 exibe selo da fórmula e explicação humana)
    const { unmount: unmountClosure } = renderWithProviders(
      <CycleClosurePage year={2026} />,
    );
    const step2Btn = await screen.findByRole("button", {
      name: /2\. Planejamento 2027/i,
    });
    fireEvent.click(step2Btn);
    expect(
      await screen.findByText("30,00% sobre Salário CLT"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Calculado automaticamente como 30,00% da projeção/i),
    ).toBeInTheDocument();
    unmountClosure();

    // 3. ProjectionsSimulatorPage (aba Simulador What-If mostra banner + propagação)
    renderWithProviders(<ProjectionsSimulatorPage initialTab="simulations" />);
    expect(
      await screen.findByText(
        /Despesas percentuais acompanham dinamicamente receitas simuladas/i,
      ),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(
        /Propaga em Pensão Alimentícia \(30,00% sobre Salário CLT\)/i,
      ),
    ).toBeInTheDocument();
  });

  it("garante linguagem 100% humana nos códigos de erro, avisos e trilha de auditoria sem vazamento técnico", async () => {
    for (const code of ErrorCodeSchema.options) {
      const res = humanizeApiError({
        error: {
          code,
          message: `Raw ${code} HTTP 422 ${ORG_ID}`,
          status: 422,
          requestId: "req_idx_err",
        },
      });
      expect(res.message.length).toBeGreaterThan(15);
      expect(res.message).not.toMatch(TECHNICAL_LEAK_REGEX);
    }

    for (
      const warningCode of [
        "INDEXED_EXPENSE_POST_PAYMENT_DIVERGENCE",
        "INDEXED_EXPENSE_ZERO_BASE",
        "INDEXED_RECURRENCE_UPDATED",
      ] as const
    ) {
      const msg = humanizeWarningText({
        code: warningCode,
        message: `Raw ${warningCode} PERCENTAGE_OF_REVENUE`,
      });
      expect(msg.length).toBeGreaterThan(15);
      expect(msg).not.toMatch(TECHNICAL_LEAK_REGEX);
    }

    for (
      const act of [
        "INDEXED_EXPENSE_DIVERGENCE_DETECTED",
        "INDEXED_EXPENSE_COMPLEMENT_CREATED",
        "INDEXED_EXPENSE_DIVERGENCE_DISMISSED",
      ]
    ) {
      const label = humanizeAuditAction(act);
      expect(label).not.toBe("Operação registrada");
      expect(label).not.toMatch(TECHNICAL_LEAK_REGEX);
    }
    expect(humanizeAuditEntity("indexed_expense_divergence")).toBe(
      "Divergência de Despesa Percentual",
    );

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockBaseApi(url);
        if (base) return base;

        if (url.includes("/audit-logs")) {
          return ok([
            {
              id: "94949494-9494-4949-8949-949494949494",
              organizationId: ORG_ID,
              contextId: CTX_ID,
              actorUserId: USER_ID,
              actorName: "Carlos Gestor",
              entityType: "indexed_expense_divergence",
              entityId: DIV_ID,
              action: "INDEXED_EXPENSE_DIVERGENCE_DETECTED",
              occurredAt: "2026-11-20T14:00:00.000Z",
              beforeState: null,
              afterState: {
                currencyCode: "BRL",
                amountMode: "PERCENTAGE_OF_REVENUE",
                percentageBps: 3000,
                targetType: "CATEGORY",
                formulaLabelPT: "30,00% sobre Salário e Pró-Labore",
                computedBaseMinor: 600_000,
                paidAmountMinor: 150_000,
                theoreticalAmountMinor: 180_000,
                differenceMinor: 30_000,
                status: "COMPLEMENT_CREATED",
              },
              metadata: null,
            },
          ]);
        }
        return ok([]);
      }),
    );

    renderWithProviders(<AuditLogPage />);

    expect(
      await screen.findByText(
        "Divergência pós-pagamento detectada em despesa percentual",
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Comparar/i }));

    expect(await screen.findByText("% sobre receita")).toBeInTheDocument();
    expect(screen.getByText("30,00%")).toBeInTheDocument();
    expect(screen.getByText("Complemento lançado")).toBeInTheDocument();

    const fullText = document.body.textContent ?? "";
    expect(fullText).not.toMatch(TECHNICAL_LEAK_REGEX);
  });
});

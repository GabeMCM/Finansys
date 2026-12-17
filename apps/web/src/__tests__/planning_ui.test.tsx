import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { AuthProvider } from "@/app/providers/AuthProvider.tsx";
import { FinanceWorkspaceProvider } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { ThemeProvider } from "@/app/providers/ThemeProvider.tsx";
import { ToastProvider } from "@/app/providers/ToastProvider.tsx";
import { RouterProvider } from "@/app/router.tsx";
import { AnnualCyclesPage } from "@/features/planning/AnnualCyclesPage.tsx";
import { CommitmentsPage } from "@/features/planning/CommitmentsPage.tsx";
import { CycleClosurePage } from "@/features/planning/CycleClosurePage.tsx";
import { ProjectionsSimulatorPage } from "@/features/planning/ProjectionsSimulatorPage.tsx";
import { RecurrenceRuleDrawer } from "@/features/planning/RecurrenceRuleDrawer.tsx";
import { RecurrencesPage } from "@/features/planning/RecurrencesPage.tsx";
import { AppShell } from "@/shared/layout/AppShell.tsx";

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
const RULE_ID = "11111111-1111-4111-8111-111111111111";
const OCC_ID = "22222222-2222-4222-8222-222222222222";
const OCC_OVERRIDE_ID = "33333333-3333-4333-8333-333333333333";
const CYCLE_2026_ID = "44444444-4444-4444-8444-444444444444";
const CYCLE_2025_ID = "55555555-5555-4555-8555-555555555555";
const CYCLE_2027_ID = "66666666-6666-4666-8666-666666666666";
const COMM_ID = "77777777-7777-4777-8777-777777777777";
const SIM_ID = "88888888-8888-4888-8888-888888888888";

function ok(data: unknown, status = 200) {
  return new Response(
    JSON.stringify({
      data,
      meta: { requestId: "req_planning_test", warnings: [] },
    }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

function mockBaseWorkspace(
  url: string,
  role: "OWNER" | "OPERATOR" | "VIEWER" = "OWNER",
): Response | null {
  if (url.includes("/auth/refresh")) {
    return ok({
      accessToken: "jwt-planning",
      expiresIn: 900,
      activeOrganization: {
        id: ORG_ID,
        name: "Grupo Planejamento",
        slug: "grupo-plan",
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
        email: "plan@grupo.test",
        fullName: "Ana Gestora",
        preferredLocale: "pt-BR",
        preferredTimezone: "America/Sao_Paulo",
        status: "ACTIVE",
        emailVerifiedAt: "2026-01-01T00:00:00.000Z",
      },
      activeOrganization: {
        id: ORG_ID,
        name: "Grupo Planejamento",
        slug: "grupo-plan",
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
            ? ["org:read", "context:read", "recurrence:read", "cycle:read"]
            : [
              "org:read",
              "context:read",
              "recurrence:read",
              "cycle:read",
              "entry:create",
              "entry:settle",
            ],
        },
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
        name: "Conta Corrente",
        institution: "Banco Teste",
        accountType: "CHECKING",
        currencyCode: "BRL",
        initialBalanceMinor: 500_000,
        initialBalanceDate: "2026-01-01",
        derivedCurrentBalanceMinor: 500_000,
        isLiquid: true,
        status: "ACTIVE",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
  }
  if (url.includes("/categories")) {
    return ok([
      {
        id: CAT_EXP_ID,
        organizationId: ORG_ID,
        contextId: CTX_ID,
        parentId: null,
        name: "Moradia",
        nature: "EXPENSE",
        isSystem: false,
        isActive: true,
        createdAt: "2026-01-01T00:00:00.000Z",
      },
      {
        id: CAT_INC_ID,
        organizationId: ORG_ID,
        contextId: CTX_ID,
        parentId: null,
        name: "Salário",
        nature: "INCOME",
        isSystem: false,
        isActive: true,
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
  }
  if (url.includes("/currencies")) {
    return ok([
      { code: "BRL", name: "Real Brasileiro", symbol: "R$", minorUnits: 2 },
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

describe("Etapa 3 UI — Planejamento Financeiro", () => {
  it("AppShell ativa o grupo Planejamento e mantém módulos das Etapas 4-6 ocultos", async () => {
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
        <div>Conteúdo</div>
      </AppShell>,
    );

    expect(await screen.findByText("Planejamento")).toBeInTheDocument();
    expect(screen.getByText("Recorrências")).toBeInTheDocument();
    expect(screen.getByText("Planejamento Anual")).toBeInTheDocument();
    expect(screen.getByText("Financiamentos & Parcelamentos")).toBeInTheDocument();
    expect(screen.getByText("Simulador (E se...?)")).toBeInTheDocument();

    // Etapa 5 ativa Cartões & Faturas; Etapa 6 ativa Lucro, Caixa & Relatórios sem poluição visual
    expect(screen.getByText(/Cartões & Faturas/i)).toBeInTheDocument();
    expect(screen.getByText(/Relatórios & Resultado \(DRE\)/i)).toBeInTheDocument();
    expect(screen.queryByText(/Em breve/i)).not.toBeInTheDocument();
  });

  it("RecurrencesPage exibe desvio explicável, prévia 6 datas no cadastro e edição nos 3 escopos com PD-07", async () => {
    let patchedScopePayload: Record<string, unknown> | null = null;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const base = mockBaseWorkspace(url, "OWNER");
        if (base) return base;

        if (url.includes(`/contexts/${CTX_ID}/recurrences`)) {
          return ok([
            {
              id: RULE_ID,
              organizationId: ORG_ID,
              contextId: CTX_ID,
              description: "Energia Elétrica",
              entryKind: "EXPENSE",
              accountNature: "CONTINUOUS_VARIABLE",
              defaultAmountMinor: 20_000,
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
              deviationDismissedUntil: null,
              pendingDeviation: {
                direction: "ABOVE",
                recentAverageMinor: 24_000,
                ruleDefaultAmountMinor: 20_000,
                deviationPercentBps: 2000,
                suggestedAmountMinor: 24_000,
                sampleCount: 3,
                effectiveFromDate: "2026-04-10",
                explanation:
                  "Os últimos 3 pagamentos tiveram média de R$ 240,00 (+20,0% acima do padrão de R$ 200,00).",
              },
              createdByUserId: USER_ID,
              createdAt: "2026-01-01T00:00:00.000Z",
              updatedAt: "2026-01-01T00:00:00.000Z",
            },
          ]);
        }

        if (url.endsWith(`/recurrences/${RULE_ID}`)) {
          return ok({
            rule: {
              id: RULE_ID,
              organizationId: ORG_ID,
              contextId: CTX_ID,
              description: "Energia Elétrica",
              entryKind: "EXPENSE",
              accountNature: "CONTINUOUS_VARIABLE",
              defaultAmountMinor: 20_000,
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
              deviationDismissedUntil: null,
              pendingDeviation: null,
              createdByUserId: USER_ID,
              createdAt: "2026-01-01T00:00:00.000Z",
              updatedAt: "2026-01-01T00:00:00.000Z",
            },
            occurrences: [
              {
                id: OCC_ID,
                organizationId: ORG_ID,
                contextId: CTX_ID,
                entryKind: "EXPENSE",
                originType: "RECURRENCE",
                description: "Energia Elétrica",
                notes: null,
                currencyCode: "BRL",
                plannedAmountMinor: 20_000,
                settledAmountMinor: 0,
                remainingAmountMinor: 20_000,
                categoryId: CAT_EXP_ID,
                subcategoryId: null,
                expectedAccountId: ACC_ID,
                competenceDate: "2026-05-01",
                dueDate: "2026-05-10",
                lastSettlementDate: null,
                status: "PLANNED",
                effectiveStatus: "PLANNED",
                dreEligible: true,
                recurrenceRuleId: RULE_ID,
                isRecurrenceOverride: false,
                commitmentId: null,
                commitmentInstallmentNo: null,
                createdByUserId: USER_ID,
                cancelledAt: null,
                cancellationReason: null,
                createdAt: "2026-01-01T00:00:00.000Z",
                updatedAt: "2026-01-01T00:00:00.000Z",
              },
              {
                id: OCC_OVERRIDE_ID,
                organizationId: ORG_ID,
                contextId: CTX_ID,
                entryKind: "EXPENSE",
                originType: "RECURRENCE",
                description: "Energia Elétrica",
                notes: null,
                currencyCode: "BRL",
                plannedAmountMinor: 35_000,
                settledAmountMinor: 0,
                remainingAmountMinor: 35_000,
                categoryId: CAT_EXP_ID,
                subcategoryId: null,
                expectedAccountId: ACC_ID,
                competenceDate: "2026-10-01",
                dueDate: "2026-10-10",
                lastSettlementDate: null,
                status: "PLANNED",
                effectiveStatus: "PLANNED",
                dreEligible: true,
                recurrenceRuleId: RULE_ID,
                isRecurrenceOverride: true,
                commitmentId: null,
                commitmentInstallmentNo: null,
                createdByUserId: USER_ID,
                cancelledAt: null,
                cancellationReason: null,
                createdAt: "2026-01-01T00:00:00.000Z",
                updatedAt: "2026-01-01T00:00:00.000Z",
              },
            ],
            pendingDeviation: null,
          });
        }

        if (
          url.includes(`/recurrences/occurrences/${OCC_ID}`) &&
          init?.method === "PATCH"
        ) {
          patchedScopePayload = JSON.parse(String(init.body));
          return ok({
            entry: {
              id: OCC_ID,
              organizationId: ORG_ID,
              contextId: CTX_ID,
              entryKind: "EXPENSE",
              originType: "RECURRENCE",
              description: "Energia Elétrica",
              notes: null,
              currencyCode: "BRL",
              plannedAmountMinor: 25_000,
              settledAmountMinor: 0,
              remainingAmountMinor: 25_000,
              categoryId: CAT_EXP_ID,
              subcategoryId: null,
              expectedAccountId: ACC_ID,
              competenceDate: "2026-05-01",
              dueDate: "2026-05-10",
              lastSettlementDate: null,
              status: "PLANNED",
              effectiveStatus: "PLANNED",
              dreEligible: true,
              recurrenceRuleId: RULE_ID,
              isRecurrenceOverride: false,
              commitmentId: null,
              commitmentInstallmentNo: null,
              createdByUserId: USER_ID,
              cancelledAt: null,
              cancellationReason: null,
              createdAt: "2026-01-01T00:00:00.000Z",
              updatedAt: "2026-01-01T00:00:00.000Z",
            },
            updatedCount: 6,
            skippedManualOverridesCount: 1,
            updatedRule: { id: RULE_ID },
          });
        }

        return ok([]);
      }),
    );

    renderWithProviders(<RecurrencesPage />);

    // Banner de desvio recorrente explicável (PD-06)
    expect(await screen.findByText(/1 desvio recorrente identificado/i))
      .toBeInTheDocument();
    expect(screen.getAllByText(/Desvio \+20,00%/i).length).toBeGreaterThan(0);

    // Abre modal de revisão do desvio
    fireEvent.click(screen.getByRole("button", { name: /Revisar sugestão/i }));
    expect(
      await screen.findByText(/Revisar desvio recorrente detectado/i),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Cancelar$/i }));

    // Abre drawer de nova recorrência e valida remoção de Descrição + desambiguação quinzenal + prévia 6 datas (PD-01, PD-02, TASK-013)
    fireEvent.click(screen.getByRole("button", { name: /Nova recorrência/i }));
    const startInput = await screen.findByLabelText(/Data inicial/i);
    expect(screen.queryByLabelText(/^Descrição/i)).toBeNull();
    fireEvent.change(startInput, { target: { value: "2026-01-31" } });
    expect(screen.getByText("28/02/2026")).toBeInTheDocument();
    expect(screen.getByText("31/03/2026")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Frequência$/i), {
      target: { value: "BIWEEKLY" },
    });
    expect(
      screen.getByText(/A cada 14 dias corridos/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/2 vezes por mês em dias fixos/i),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Cancelar$/i }));

    // Abre ocorrências e testa edição nos 3 escopos preservando ajuste manual futuro (PD-07)
    fireEvent.click(screen.getByRole("button", { name: /Ocorrências/i }));
    const drawerDialog = await screen.findByRole("dialog");
    await within(drawerDialog).findByText("10/05/2026");
    const editButtons = within(drawerDialog).getAllByRole("button", {
      name: /^Editar$/i,
    });
    fireEvent.click(editButtons[0]);

    expect(
      await screen.findByText(/Editar ocorrência da recorrência/i),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Descrição/i)).toBeNull();
    fireEvent.click(screen.getByText(/Esta e as próximas/i));
    expect(
      await screen.findByText(/1 ocorrência futura personalizada manualmente/i),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /Aplicar alteração/i }),
    );
    await vi.waitFor(() => {
      expect(patchedScopePayload).toMatchObject({
        scope: "THIS_AND_FUTURE",
        overwriteFutureManualOverrides: false,
      });
    });
  });

  it("AnnualCyclesPage e CycleClosurePage renderizam orçamento com reserva informativa e fechamento em 3 passos", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockBaseWorkspace(url, "OWNER");
        if (base) return base;

        if (url.endsWith(`/contexts/${CTX_ID}/annual-cycles`)) {
          return ok([
            {
              id: CYCLE_2025_ID,
              organizationId: ORG_ID,
              contextId: CTX_ID,
              year: 2025,
              startDate: "2025-01-01",
              endDate: "2025-12-31",
              status: "CLOSED",
              closedAt: "2026-01-02T10:00:00.000Z",
              closedByUserId: USER_ID,
              hasPostCloseAdjustments: true,
              createdByUserId: USER_ID,
              createdAt: "2025-01-01T00:00:00.000Z",
              updatedAt: "2026-01-02T00:00:00.000Z",
            },
            {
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
            },
          ]);
        }

        if (url.includes("/annual-cycles/2026/closure-review")) {
          return ok({
            closingCycle: {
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
            },
            nextCycle: {
              id: CYCLE_2027_ID,
              organizationId: ORG_ID,
              contextId: CTX_ID,
              year: 2027,
              startDate: "2027-01-01",
              endDate: "2027-12-31",
              status: "PLANNING",
              closedAt: null,
              closedByUserId: null,
              hasPostCloseAdjustments: false,
              createdByUserId: USER_ID,
              createdAt: "2026-12-01T00:00:00.000Z",
              updatedAt: "2026-12-01T00:00:00.000Z",
            },
            openObligations: [
              {
                id: OCC_ID,
                organizationId: ORG_ID,
                contextId: CTX_ID,
                entryKind: "EXPENSE",
                originType: "MANUAL",
                description: "Conta de Dezembro em Aberto",
                notes: null,
                currencyCode: "BRL",
                plannedAmountMinor: 18_000,
                settledAmountMinor: 0,
                remainingAmountMinor: 18_000,
                categoryId: CAT_EXP_ID,
                subcategoryId: null,
                expectedAccountId: ACC_ID,
                competenceDate: "2026-12-01",
                dueDate: "2026-12-28",
                lastSettlementDate: null,
                status: "PENDING",
                effectiveStatus: "PENDING",
                dreEligible: true,
                recurrenceRuleId: null,
                commitmentId: null,
                commitmentInstallmentNo: null,
                createdByUserId: USER_ID,
                cancelledAt: null,
                cancellationReason: null,
                createdAt: "2026-12-01T00:00:00.000Z",
                updatedAt: "2026-12-01T00:00:00.000Z",
              },
            ],
            items: [
              {
                id: "item-1",
                organizationId: ORG_ID,
                contextId: CTX_ID,
                annualCycleId: CYCLE_2027_ID,
                itemKind: "EXPENSE",
                sourceType: "RECURRENCE_SUGGESTION",
                recurrenceRuleId: RULE_ID,
                commitmentId: null,
                categoryId: CAT_EXP_ID,
                subcategoryId: null,
                label: "Energia Elétrica",
                accountNature: "CONTINUOUS_VARIABLE",
                currencyCode: "BRL",
                previousCycleProjectedMinor: 240_000,
                previousCycleRealizedMinor: 264_000,
                previousCycleMonthlyAvgMinor: 22_000,
                previousCycleOccurrencesCount: 12,
                suggestionReasonCode: "ACTIVE_MONTHS_AVERAGE",
                suggestionExplanation:
                  "Média dos 12 meses ativos em 2026: R$ 220,00/mês.",
                adjustmentJustification: null,
                reviewStatus: "PENDING_REVIEW",
                months: Array.from({ length: 12 }, (_, i) => ({
                  id: `m-${i + 1}`,
                  monthNumber: i + 1,
                  suggestedAmountMinor: 22_000,
                  confirmedAmountMinor: 22_000,
                })),
              },
              {
                id: "item-comm",
                organizationId: ORG_ID,
                contextId: CTX_ID,
                annualCycleId: CYCLE_2027_ID,
                itemKind: "EXPENSE",
                sourceType: "COMMITMENT_CARRYOVER",
                recurrenceRuleId: null,
                commitmentId: COMM_ID,
                categoryId: CAT_EXP_ID,
                subcategoryId: null,
                label: "Financiamento Auto",
                accountNature: "LIMITED_COMMITMENT",
                currencyCode: "BRL",
                previousCycleProjectedMinor: 400_000,
                previousCycleRealizedMinor: 400_000,
                previousCycleMonthlyAvgMinor: 100_000,
                previousCycleOccurrencesCount: 4,
                suggestionReasonCode: "COMMITMENT_CARRYOVER",
                suggestionExplanation:
                  "8 parcelas restantes de jan a ago/2027 transportadas automaticamente.",
                adjustmentJustification: null,
                reviewStatus: "ACCEPTED",
                months: Array.from({ length: 12 }, (_, i) => ({
                  id: `cm-${i + 1}`,
                  monthNumber: i + 1,
                  suggestedAmountMinor: i < 8 ? 100_000 : 0,
                  confirmedAmountMinor: i < 8 ? 100_000 : 0,
                })),
              },
            ],
            summary: {
              projectedIncomeMinor: 660_000,
              projectedExpenseMinor: 1_064_000,
              carryoverCommitmentsMinor: 800_000,
              plannedReservesMinor: 120_000,
              projectedAnnualResultMinor: -404_000,
            },
          });
        }

        if (url.includes("/annual-cycles/2026")) {
          return ok({
            cycle: {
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
            },
            months: Array.from({ length: 12 }, (_, idx) => ({
              monthNumber: idx + 1,
              yearMonth: `2026-${String(idx + 1).padStart(2, "0")}`,
              plannedIncomeMinor: 500_000,
              realizedIncomeMinor: 500_000,
              plannedExpenseMinor: 300_000,
              realizedExpenseMinor: 280_000,
              plannedReserveMinor: 30_000,
              projectedResultMinor: 200_000,
              realizedResultMinor: 220_000,
            })),
            closureSnapshot: null,
            postCloseEntriesCount: 0,
          });
        }

        if (url.includes("/closure-review")) {
          return ok(
            {
              error: {
                code: "NOT_FOUND",
                message: "Not found",
                status: 404,
                requestId: "r",
              },
            },
            404,
          );
        }

        return ok([]);
      }),
    );

    const { unmount } = renderWithProviders(<AnnualCyclesPage />);
    expect(
      await screen.findByText(/Reserva Planejada \(Informativo\)/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Não altera o DRE como despesa/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Preparar fechamento 2026/i }),
    ).toBeInTheDocument();

    unmount();

    renderWithProviders(<CycleClosurePage year={2026} />);
    expect(
      await screen.findByText(/Conta de Dezembro em Aberto/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Contas em aberto não impedem o encerramento/i),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", {
        name: /Avançar para Planejamento de 2027/i,
      }),
    );

    expect(
      await screen.findByText(
        /Média dos 12 meses ativos em 2026: R\$ 220,00\/mês\./i,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/Protegido/i)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", {
        name: /Revisar e confirmar fechamento/i,
      }),
    );
    expect(
      await screen.findByRole("button", {
        name: /Confirmar fechamento de 2026 e ativar 2027/i,
      }),
    ).toBeInTheDocument();
  });

  it("CommitmentsPage valida rateio sem dízima (1/12 com centavo residual) e cálculo de desconto na quitação antecipada", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockBaseWorkspace(url, "OWNER");
        if (base) return base;

        if (url.includes(`/contexts/${CTX_ID}/commitments`)) {
          return ok([
            {
              id: COMM_ID,
              organizationId: ORG_ID,
              contextId: CTX_ID,
              name: "Empréstimo Capital",
              commitmentType: "LOAN",
              direction: "PAYABLE",
              currencyCode: "BRL",
              totalAmountMinor: 1_000_000,
              installmentsCount: 10,
              defaultInstallmentMinor: 100_000,
              frequency: "MONTHLY",
              customIntervalUnit: null,
              customIntervalValue: null,
              nominalDay: 5,
              shortMonthPolicy: "LAST_CALENDAR_DAY",
              weekendPolicy: "KEEP",
              startDate: "2026-01-05",
              endDate: "2026-10-05",
              expectedAccountId: ACC_ID,
              categoryId: CAT_EXP_ID,
              subcategoryId: null,
              scheduleVersion: 1,
              status: "ACTIVE",
              notes: null,
              paidInstallmentsCount: 3,
              openInstallmentsCount: 7,
              remainingAmountMinor: 700_000,
              createdByUserId: USER_ID,
              createdAt: "2026-01-01T00:00:00.000Z",
              updatedAt: "2026-01-01T00:00:00.000Z",
            },
          ]);
        }

        if (url.endsWith(`/commitments/${COMM_ID}`)) {
          return ok({
            commitment: {
              id: COMM_ID,
              organizationId: ORG_ID,
              contextId: CTX_ID,
              name: "Empréstimo Capital",
              commitmentType: "LOAN",
              direction: "PAYABLE",
              currencyCode: "BRL",
              totalAmountMinor: 1_000_000,
              installmentsCount: 10,
              defaultInstallmentMinor: 100_000,
              frequency: "MONTHLY",
              customIntervalUnit: null,
              customIntervalValue: null,
              nominalDay: 5,
              shortMonthPolicy: "LAST_CALENDAR_DAY",
              weekendPolicy: "KEEP",
              startDate: "2026-01-05",
              endDate: "2026-10-05",
              expectedAccountId: ACC_ID,
              categoryId: CAT_EXP_ID,
              subcategoryId: null,
              scheduleVersion: 1,
              status: "ACTIVE",
              notes: null,
              paidInstallmentsCount: 3,
              openInstallmentsCount: 7,
              remainingAmountMinor: 700_000,
              createdByUserId: USER_ID,
              createdAt: "2026-01-01T00:00:00.000Z",
              updatedAt: "2026-01-01T00:00:00.000Z",
            },
            installments: Array.from({ length: 10 }, (_, idx) => {
              const status = idx < 3
                ? "SETTLED"
                : idx === 3
                ? "PARTIALLY_SETTLED"
                : "PLANNED";
              return {
                id: `inst-${idx + 1}`,
                organizationId: ORG_ID,
                contextId: CTX_ID,
                entryKind: "EXPENSE",
                originType: "COMMITMENT",
                description: `Empréstimo Capital (${idx + 1}/10)`,
                notes: null,
                currencyCode: "BRL",
                plannedAmountMinor: 100_000,
                settledAmountMinor: idx < 3 ? 100_000 : idx === 3 ? 40_000 : 0,
                remainingAmountMinor: idx < 3 ? 0 : idx === 3 ? 60_000 : 100_000,
                categoryId: CAT_EXP_ID,
                subcategoryId: null,
                expectedAccountId: ACC_ID,
                competenceDate: `2026-${String(idx + 1).padStart(2, "0")}-01`,
                dueDate: `2026-${String(idx + 1).padStart(2, "0")}-05`,
                lastSettlementDate: idx < 3 ? "2026-02-05" : null,
                status,
                effectiveStatus: status,
                dreEligible: true,
                recurrenceRuleId: null,
                commitmentId: COMM_ID,
                commitmentInstallmentNo: idx + 1,
                createdByUserId: USER_ID,
                cancelledAt: null,
                cancellationReason: null,
                createdAt: "2026-01-01T00:00:00.000Z",
                updatedAt: "2026-01-01T00:00:00.000Z",
              };
            }),
          });
        }

        return ok([]);
      }),
    );

    renderWithProviders(<CommitmentsPage />);

    // Testa prévia exata sem dízima (R$ 10.000,00 em 12x -> R$ 833,37 na 1/12)
    fireEvent.click(
      await screen.findByRole("button", { name: /Novo financiamento/i }),
    );
    const totalInput = await screen.findByLabelText(/Valor total contratado/i);
    fireEvent.change(totalInput, { target: { value: "10000,00" } });
    expect(await screen.findByText(/R\$ 833,37/i)).toBeInTheDocument();
    expect(screen.getByText(/R\$ 833,33/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Cancelar$/i }));

    // Abre cronograma e valida bloqueio de seleção em PARTIALLY_SETTLED + modal de quitação antecipada
    fireEvent.click(screen.getByRole("button", { name: /Cronograma/i }));
    expect(
      await screen.findByText(
        /Parcela já parcialmente paga — quite o restante diretamente em Lançamentos & Extrato\./i,
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("checkbox", { name: /Selecionar parcela 4/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", { name: /Selecionar parcela 5/i }),
    ).toBeInTheDocument();

    fireEvent.click(
      await screen.findByRole("button", {
        name: /Quitar antecipado c\/ desconto/i,
      }),
    );

    const payoffInput = await screen.findByLabelText(
      /Valor único negociado para quitação/i,
    );
    fireEvent.change(payoffInput, { target: { value: "5940,00" } });
    expect(await screen.findByText(/R\$ 660,00 \(10,00%\)/i))
      .toBeInTheDocument();
  });

  it("ProjectionsSimulatorPage exibe isolamento absoluto, comparativo lado a lado e prévia em 2 etapas", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockBaseWorkspace(url, "OWNER");
        if (base) return base;

        if (url.includes(`/contexts/${CTX_ID}/planning/projections`)) {
          return ok({
            contextId: CTX_ID,
            currencyCode: "BRL",
            from: "2026-01",
            to: "2026-12",
            currentBankBalanceMinor: 500_000,
            months: [
              {
                yearMonth: "2026-12",
                openingBalanceMinor: 1_400_000,
                realizedIncomeMinor: 0,
                committedIncomeMinor: 0,
                plannedIncomeMinor: 500_000,
                realizedExpenseMinor: 0,
                committedExpenseMinor: 0,
                plannedExpenseMinor: 400_000,
                commitmentsExpenseMinor: 0,
                commitmentsIncomeMinor: 0,
                plannedReservesMinor: 0,
                projectedResultMinor: 100_000,
                closingBalanceMinor: 1_500_000,
                freeBalanceMinor: 1_500_000,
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
              name: "Mudança + Pós-graduação",
              description: null,
              status: "DRAFT",
              promotedAt: null,
              promotedByUserId: null,
              createdByUserId: USER_ID,
              createdAt: "2026-01-01T00:00:00.000Z",
              updatedAt: "2026-01-01T00:00:00.000Z",
            },
          ]);
        }

        if (url.includes(`/simulations/${SIM_ID}/promote-preview`)) {
          return ok({
            simulationId: SIM_ID,
            actions: [
              {
                adjustmentId: "adj-1",
                adjustmentType: "ADD_COMMITMENT",
                summary:
                  "Criar compromisso limitado 'Pós-graduação' em 6 parcelas totalizando R$ 3.000,00.",
              },
            ],
          });
        }

        if (url.includes(`/simulations/${SIM_ID}`)) {
          return ok({
            simulation: {
              id: SIM_ID,
              organizationId: ORG_ID,
              contextId: CTX_ID,
              baseAnnualCycleId: CYCLE_2026_ID,
              name: "Mudança + Pós-graduação",
              description: null,
              status: "DRAFT",
              promotedAt: null,
              promotedByUserId: null,
              createdByUserId: USER_ID,
              createdAt: "2026-01-01T00:00:00.000Z",
              updatedAt: "2026-01-01T00:00:00.000Z",
            },
            adjustments: [
              {
                id: "adj-1",
                organizationId: ORG_ID,
                contextId: CTX_ID,
                simulationId: SIM_ID,
                adjustmentType: "ADD_COMMITMENT",
                label: "Pós-graduação",
                entryKind: "EXPENSE",
                targetRecurrenceRuleId: null,
                targetCategoryId: null,
                amountMinor: 300_000,
                deltaPercentBps: null,
                currencyCode: "BRL",
                installmentsCount: 6,
                startYearMonth: "2026-07",
                endYearMonth: null,
                payload: {},
                createdAt: "2026-01-01T00:00:00.000Z",
                updatedAt: "2026-01-01T00:00:00.000Z",
              },
            ],
            official: {
              contextId: CTX_ID,
              currencyCode: "BRL",
              from: "2026-01",
              to: "2026-12",
              currentBankBalanceMinor: 500_000,
              months: [],
            },
            simulated: {
              contextId: CTX_ID,
              currencyCode: "BRL",
              from: "2026-01",
              to: "2026-12",
              currentBankBalanceMinor: 500_000,
              months: [],
            },
            comparison: [
              {
                yearMonth: "2026-12",
                officialClosingBalanceMinor: 1_500_000,
                simulatedClosingBalanceMinor: 640_000,
                officialResultMinor: 100_000,
                simulatedResultMinor: -120_000,
                deltaMinor: -860_000,
                isSimulatedNegative: false,
              },
            ],
            annualNetDeltaMinor: -860_000,
          });
        }

        return ok([]);
      }),
    );

    renderWithProviders(
      <ProjectionsSimulatorPage initialTab="simulations" />,
    );

    expect(
      await screen.findByText(/Modo Simulação Isolada:/i),
    ).toBeInTheDocument();
    expect((await screen.findAllByText(/15\.000,00/)).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/6\.400,00/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/−R\$ 8\.600,00|-R\$ 8\.600,00/).length)
      .toBeGreaterThan(0);

    fireEvent.click(
      screen.getByRole("button", {
        name: /Efetivar no Planejamento Oficial/i,
      }),
    );
    expect(
      await screen.findByText(/Criar compromisso limitado 'Pós-graduação'/i),
    ).toBeInTheDocument();
  });

  it("RBAC oculta ações restritas para Operador/Visualizador e mantém linguagem 100% humana", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockBaseWorkspace(url, "OPERATOR");
        if (base) return base;
        if (url.endsWith(`/contexts/${CTX_ID}/annual-cycles`)) {
          return ok([
            {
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
            },
          ]);
        }
        if (url.includes("/annual-cycles/2026")) {
          return ok({
            cycle: {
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
            },
            months: Array.from({ length: 12 }, (_, idx) => ({
              monthNumber: idx + 1,
              yearMonth: `2026-${String(idx + 1).padStart(2, "0")}`,
              plannedIncomeMinor: 500_000,
              realizedIncomeMinor: 500_000,
              plannedExpenseMinor: 300_000,
              realizedExpenseMinor: 280_000,
              plannedReserveMinor: 0,
              projectedResultMinor: 200_000,
              realizedResultMinor: 220_000,
            })),
            closureSnapshot: null,
            postCloseEntriesCount: 0,
          });
        }
        return ok([]);
      }),
    );

    const { container } = renderWithProviders(<AnnualCyclesPage />);
    expect(
      await screen.findByText(/Resultado Operacional \(DRE\)/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Preparar fechamento 2026/i }),
    ).not.toBeInTheDocument();
    expect(container.textContent).not.toMatch(
      /CLOSED_CYCLE_|UNPROCESSABLE|BIWEEKLY_14D|CONTINUOUS_VARIABLE|PLANNED_RESERVE/,
    );
  });

  it("TASK-013 — RecurrenceRuleDrawer cria recorrência sem campo Descrição e RecurrencesPage não repete categoria", async () => {
    const subEnergiaId = "12121212-1212-4121-8121-121212121212";
    const createdPayloads: Array<Record<string, unknown>> = [];

    const existingDerivedRule = {
      id: RULE_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      description: "Moradia · Energia Elétrica",
      entryKind: "EXPENSE",
      accountNature: "FIXED_CONTRACT",
      defaultAmountMinor: 35_000,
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
      subcategoryId: subEnergiaId,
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

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();

        if (url.includes("/categories")) {
          return ok([
            {
              id: CAT_EXP_ID,
              organizationId: ORG_ID,
              contextId: CTX_ID,
              parentId: null,
              name: "Moradia",
              nature: "EXPENSE",
              isSystem: false,
              isActive: true,
              createdAt: "2026-01-01T00:00:00.000Z",
            },
            {
              id: subEnergiaId,
              organizationId: ORG_ID,
              contextId: CTX_ID,
              parentId: CAT_EXP_ID,
              name: "Energia Elétrica",
              nature: "EXPENSE",
              isSystem: false,
              isActive: true,
              createdAt: "2026-01-01T00:00:00.000Z",
            },
          ]);
        }
        if (url.includes(`/contexts/${CTX_ID}/recurrences`) && method === "GET") {
          return ok([existingDerivedRule]);
        }
        if (url.includes(`/contexts/${CTX_ID}/recurrences`) && method === "POST") {
          createdPayloads.push(JSON.parse(String(init?.body ?? "{}")));
          return ok(existingDerivedRule, 201);
        }

        const base = mockBaseWorkspace(url, "OWNER");
        if (base) return base;
        return ok([]);
      }),
    );

    renderWithProviders(<RecurrencesPage />);

    // Exibe "Moradia · Energia Elétrica" sem repetir a categoria logo abaixo (1 desktop + 1 mobile = 2)
    const derivedTitles = await screen.findAllByText("Moradia · Energia Elétrica");
    expect(derivedTitles).toHaveLength(2);
    expect(screen.queryByText(/Despesa · Moradia/i)).toBeNull();

    // Abre Nova recorrência -> não existe campo Descrição
    fireEvent.click(screen.getByRole("button", { name: /Nova recorrência/i }));
    const drawer = await screen.findByRole("dialog", { name: /Nova recorrência/i });
    expect(within(drawer).queryByLabelText(/^Descrição/i)).toBeNull();
    expect(
      within(drawer).getByText(/Identificação na série:/i),
    ).toBeInTheDocument();

    const amountInput = document.getElementById("rec-amount") as HTMLInputElement;
    fireEvent.focus(amountInput);
    fireEvent.change(amountInput, { target: { value: "250,00" } });
    fireEvent.blur(amountInput);

    fireEvent.click(
      within(drawer).getByRole("button", { name: /Salvar recorrência/i }),
    );

    await vi.waitFor(() => expect(createdPayloads).toHaveLength(1));
    expect(createdPayloads[0]).not.toHaveProperty("description");
    expect(createdPayloads[0]).toMatchObject({
      entryKind: "EXPENSE",
      defaultAmountMinor: 25_000,
      categoryId: CAT_EXP_ID,
    });

    // Edição de recorrência histórica com descrição customizada preserva identificação legada (BAIXO-01)
    cleanup();
    const legacyRule = {
      ...existingDerivedRule,
      description: "Internet Fibra Antiga",
      isDescriptionAutoDerived: false,
    };
    renderWithProviders(
      <RecurrenceRuleDrawer
        open
        context={{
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
        }}
        categories={[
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
        ]}
        accounts={[]}
        editingRule={legacyRule as never}
        onClose={vi.fn()}
        onSuccess={vi.fn()}
      />,
    );
    const editDrawer = await screen.findByRole("dialog", {
      name: /Editar regra recorrente/i,
    });
    expect(
      within(editDrawer).getByText(/Identificação histórica preservada:/i),
    ).toBeInTheDocument();
    expect(
      within(editDrawer).getByText("Internet Fibra Antiga"),
    ).toBeInTheDocument();
  });
});

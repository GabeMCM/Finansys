import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "@/app/providers/ThemeProvider.tsx";
import { ToastProvider } from "@/app/providers/ToastProvider.tsx";
import { RouterProvider } from "@/app/router.tsx";
import { AuthProvider } from "@/app/providers/AuthProvider.tsx";
import { FinanceWorkspaceProvider } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { LedgerPage } from "@/features/ledger/LedgerPage.tsx";
import { AuditLogPage } from "@/features/audit/AuditLogPage.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const ORG_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CTX_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ACC_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const CAT_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const USER_ID = "99999999-9999-4999-8999-999999999999";

function buildOk(data: unknown, totalItems = 1) {
  return new Response(
    JSON.stringify({
      data,
      pagination: { page: 1, pageSize: 30, totalItems, totalPages: 1 },
      meta: { requestId: "req_qa", warnings: [] },
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

function mockSessionRequests(url: string): Response | null {
  if (url.includes("/auth/refresh")) {
    return buildOk({
      accessToken: "jwt-qa",
      expiresIn: 900,
      activeOrganization: {
        id: ORG_ID,
        name: "Grupo QA",
        slug: "grupo-qa",
        baseCurrencyCode: "BRL",
        defaultTimezone: "America/Sao_Paulo",
        committedHorizonMode: "END_OF_MONTH",
        status: "ACTIVE",
        role: "OWNER",
      },
    });
  }
  if (url.includes("/auth/me")) {
    return buildOk({
      user: {
        id: USER_ID,
        email: "qa@grupo.test",
        fullName: "Carlos QA",
        preferredLocale: "pt-BR",
        preferredTimezone: "America/Sao_Paulo",
        status: "ACTIVE",
        emailVerifiedAt: "2026-01-01T00:00:00.000Z",
      },
      activeOrganization: {
        id: ORG_ID,
        name: "Grupo QA",
        slug: "grupo-qa",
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
    return buildOk([
      {
        id: CTX_ID,
        organizationId: ORG_ID,
        name: "Finanças Pessoais",
        contextType: "PERSONAL",
        description: null,
        defaultCurrencyCode: "BRL",
        timezone: "America/Sao_Paulo",
        status: "ACTIVE",
        createdAt: "2026-11-01T00:00:00.000Z",
        updatedAt: "2026-11-01T00:00:00.000Z",
      },
    ]);
  }
  if (url.includes(`/contexts/${CTX_ID}/accounts`)) {
    return buildOk([
      {
        id: ACC_ID,
        organizationId: ORG_ID,
        contextId: CTX_ID,
        name: "Conta Corrente",
        institution: "Banco QA",
        accountType: "CHECKING",
        currencyCode: "BRL",
        initialBalanceMinor: 200_000,
        initialBalanceDate: "2026-11-01",
        derivedCurrentBalanceMinor: 176_000,
        isLiquid: true,
        status: "ACTIVE",
        createdAt: "2026-11-01T00:00:00.000Z",
        updatedAt: "2026-11-01T00:00:00.000Z",
      },
    ]);
  }
  if (url.includes("/categories")) {
    return buildOk([
      {
        id: CAT_ID,
        organizationId: ORG_ID,
        contextId: CTX_ID,
        parentId: null,
        name: "Moradia",
        nature: "EXPENSE",
        systemCode: null,
        isActive: true,
        createdAt: "2026-11-01T00:00:00.000Z",
        updatedAt: "2026-11-01T00:00:00.000Z",
      },
    ]);
  }
  if (url.includes("/currencies")) {
    return buildOk([
      {
        code: "BRL",
        name: "Brazilian Real",
        symbol: "R$",
        minorUnits: 2,
        isActive: true,
      },
      {
        code: "JPY",
        name: "Japanese Yen",
        symbol: "¥",
        minorUnits: 0,
        isActive: true,
      },
    ]);
  }
  return null;
}

describe("QA Marco 1 — Critérios de Aceitação e Diretriz de Linguagem Humana", () => {
  it("CurrencyInput respeita moeda de 0 casas decimais (JPY) sem multiplicar por 100", () => {
    const onChange = vi.fn();
    render(
      <CurrencyInput
        id="jpy-input"
        label="Valor em Ienes"
        currencyCode="JPY"
        valueMinor={null}
        onChangeMinor={onChange}
      />,
    );

    const input = screen.getByLabelText("Valor em Ienes");
    fireEvent.change(input, { target: { value: "1500" } });
    expect(onChange).toHaveBeenLastCalledWith(1500);
  });

  it("LedgerPage exibe Planejado (R$ 200,00) e Realizado (R$ 240,00) lado a lado com variação +20,00% e sem lixeira em liquidados", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const base = mockSessionRequests(url);
      if (base) return base;

      if (url.includes(`/contexts/${CTX_ID}/entries`)) {
        return buildOk([
          {
            id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
            organizationId: ORG_ID,
            contextId: CTX_ID,
            entryKind: "EXPENSE",
            originType: "MANUAL",
            description: "Energia Elétrica",
            notes: null,
            currencyCode: "BRL",
            plannedAmountMinor: 20_000,
            settledAmountMinor: 24_000,
            remainingAmountMinor: 0,
            categoryId: CAT_ID,
            subcategoryId: null,
            expectedAccountId: ACC_ID,
            competenceDate: "2026-11-10",
            dueDate: "2026-11-20",
            lastSettlementDate: "2026-11-20",
            status: "SETTLED",
            effectiveStatus: "SETTLED",
            dreEligible: true,
            recurrenceRuleId: null,
            commitmentId: null,
            commitmentInstallmentNo: null,
            createdByUserId: USER_ID,
            cancelledAt: null,
            cancellationReason: null,
            createdAt: "2026-11-01T00:00:00.000Z",
            updatedAt: "2026-11-20T00:00:00.000Z",
          },
        ]);
      }

      return buildOk([]);
    });

    vi.stubGlobal("fetch", fetchMock);

    render(
      <ThemeProvider>
        <ToastProvider>
          <RouterProvider>
            <AuthProvider>
              <FinanceWorkspaceProvider>
                <LedgerPage />
              </FinanceWorkspaceProvider>
            </AuthProvider>
          </RouterProvider>
        </ToastProvider>
      </ThemeProvider>,
    );

    expect((await screen.findAllByText(/200,00/)).length).toBeGreaterThan(0);
    const matches = await screen.findAllByText("Energia Elétrica");
    expect(matches.length).toBeGreaterThan(0);
    expect(screen.getAllByText(/240,00/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/40,00/).length).toBeGreaterThan(0);
    fireEvent.click(matches[0]);
    expect(await screen.findByText(/\+20,00%/)).toBeInTheDocument();
    expect(screen.getAllByText("Realizado").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /Excluir|Remover/i })).toBeNull();
  });

  it("AuditLogPage (diretriz PO) não deve expor códigos técnicos, chaves camelCase em inglês ou enums crus", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const base = mockSessionRequests(url);
      if (base) return base;

      if (url.includes("/audit-logs")) {
        return buildOk([
          {
            id: "11111111-1111-4111-8111-111111111111",
            organizationId: ORG_ID,
            contextId: CTX_ID,
            actorUserId: USER_ID,
            action: "ENTRY_SETTLED",
            entityType: "financial_entry",
            entityId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
            beforeState: {
              settledAmountMinor: 0,
              status: "PENDING",
            },
            afterState: {
              plannedAmountMinor: 20_000,
              settledAmountMinor: 24_000,
              status: "SETTLED",
              movementId: "22222222-2222-4222-8222-222222222222",
            },
            metadata: null,
            ipAddress: null,
            userAgent: null,
            occurredAt: "2026-11-27T12:00:00.000Z",
          },
          {
            id: "33333333-3333-4333-8333-333333333333",
            organizationId: ORG_ID,
            contextId: CTX_ID,
            actorUserId: USER_ID,
            action: "RECONCILIATION_CONFIRMED",
            entityType: "bank_reconciliation",
            entityId: "44444444-4444-4444-8444-444444444444",
            beforeState: { balanceMinor: 154_000 },
            afterState: {
              balanceMinor: 151_500,
              divergenceMinor: -2_500,
              impactMode: "OPERATIONAL",
            },
            metadata: { justification: "Tarifa bancária" },
            ipAddress: null,
            userAgent: null,
            occurredAt: "2026-11-27T12:05:00.000Z",
          },
        ], 2);
      }

      return buildOk([]);
    });

    vi.stubGlobal("fetch", fetchMock);

    const { container } = render(
      <ThemeProvider>
        <ToastProvider>
          <RouterProvider>
            <AuthProvider>
              <FinanceWorkspaceProvider>
                <AuditLogPage />
              </FinanceWorkspaceProvider>
            </AuthProvider>
          </RouterProvider>
        </ToastProvider>
      </ThemeProvider>,
    );

    expect(
      await screen.findByText("Pagamento ou recebimento registrado"),
    ).toBeInTheDocument();

    // Expande comparação do 1º registro (Liquidação) e verifica ausência de códigos técnicos
    const compareBtn0 = screen.getAllByRole("button", { name: /Comparar/i })[0];
    fireEvent.click(compareBtn0);
    const textAfterRow1 = container.textContent ?? "";
    expect(textAfterRow1).not.toContain("PENDING");
    expect(textAfterRow1).not.toContain("SETTLED");

    // Expande comparação do 2º registro (Conciliação) e verifica ausência de códigos técnicos
    const compareBtn1 = screen.getAllByRole("button", { name: /Comparar/i })[0];
    fireEvent.click(compareBtn1);
    const textAfterRow2 = container.textContent ?? "";
    expect(textAfterRow2).not.toContain("balanceMinor");
    expect(textAfterRow2).not.toContain("OPERATIONAL");
    expect(textAfterRow2).not.toMatch(
      /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i,
    );
  });
});

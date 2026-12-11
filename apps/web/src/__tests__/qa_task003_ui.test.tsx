import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ErrorCodeSchema } from "@finance/contracts";
import { AuthProvider } from "@/app/providers/AuthProvider.tsx";
import { FinanceWorkspaceProvider } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { ThemeProvider } from "@/app/providers/ThemeProvider.tsx";
import { ToastProvider } from "@/app/providers/ToastProvider.tsx";
import { RouterProvider } from "@/app/router.tsx";
import { AuditLogPage } from "@/features/audit/AuditLogPage.tsx";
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
const USER_ID = "99999999-9999-4999-8999-999999999999";

const TECHNICAL_LEAK_REGEX =
  /(\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b|\b(?:400|401|403|404|409|422|429|500|502|503)(?!,\d{2})\b|RESERVE_INSUFFICIENT|RESERVE_NON_ZERO|RESERVE_IMMUTABLE|RESERVE_ACCOUNT_CURRENCY|RESERVE_CONTEXT_MISMATCH|ACCOUNT_HAS_ACTIVE_RESERVES|UNCOVERED_RESERVE_|RETURN_TO_FREE|EXPENSE_UTILIZATION|RESERVE_REVERSAL_LINKED_ENTRY|CONTRIBUTION|ERR_|SQLSTATE|TypeError|ZodError)/i;

function buildOk(data: unknown, totalItems = 1) {
  return new Response(
    JSON.stringify({
      data,
      pagination: { page: 1, pageSize: 30, totalItems, totalPages: 1 },
      meta: { requestId: "req_qa_003", warnings: [] },
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

describe("QA TASK-003 — Diretriz PO de Linguagem 100% Humana (Etapa 4)", () => {
  it("traduz todos os 30 ErrorCodes (incluindo os 6 novos da Etapa 4) e avisos sem vazamento técnico", () => {
    for (const code of ErrorCodeSchema.options) {
      const res = humanizeApiError({
        error: {
          code,
          message: `Raw ${code} HTTP 422 404 ${ORG_ID}`,
          status: 422,
          requestId: "req_qa_999",
        },
      });
      expect(res.message.length).toBeGreaterThan(15);
      expect(res.message).not.toMatch(TECHNICAL_LEAK_REGEX);
      expect(res.message).not.toContain("req_qa_999");
    }

    const w1 = humanizeWarningText(
      {
        code: "UNCOVERED_RESERVE_ACCOUNT",
        message: "raw UNCOVERED_RESERVE_ACCOUNT",
        contextId: CTX_ID,
        accountId: "11111111-1111-4111-8111-111111111111",
        deficitMinor: 45_000,
        currencyCode: "BRL",
      },
      "Pessoal",
      "Poupança",
      "R$ 450,00",
    );
    expect(w1).toContain("Poupança");
    expect(w1).toContain("R$ 450,00");
    expect(w1).not.toMatch(TECHNICAL_LEAK_REGEX);

    const w2 = humanizeWarningText(
      {
        code: "UNCOVERED_RESERVE_CONTEXT",
        message: "raw UNCOVERED_RESERVE_CONTEXT",
        contextId: CTX_ID,
        deficitMinor: 60_000,
        currencyCode: "BRL",
      },
      "Pessoal",
      undefined,
      "R$ 600,00",
    );
    expect(w2).toContain("Pessoal");
    expect(w2).toContain("R$ 600,00");
    expect(w2).not.toMatch(TECHNICAL_LEAK_REGEX);

    const w3 = humanizeWarningText({
      code: "RESERVE_REVERSAL_LINKED_ENTRY",
      message: "raw RESERVE_REVERSAL_LINKED_ENTRY",
      contextId: CTX_ID,
      currencyCode: "BRL",
    });
    expect(w3).not.toMatch(TECHNICAL_LEAK_REGEX);
  });

  it("humanizeAuditAction e humanizeAuditEntity cobrem integralmente todas as ações e entidades da Etapa 4", () => {
    const actions = [
      "RESERVE_CREATED",
      "RESERVE_UPDATED",
      "RESERVE_COMPLETED",
      "RESERVE_CANCELLED",
      "RESERVE_CONTRIBUTION_CREATED",
      "RESERVE_REDEEMED",
      "RESERVE_EXPENSE_UTILIZED",
      "RESERVE_MOVEMENT_REVERSED",
      "RESERVE_SCHEDULE_CREATED",
      "RESERVE_SCHEDULE_UPDATED",
      "RESERVE_SCHEDULE_STATUS_UPDATED",
      "RESERVE_SCHEDULE_CONFIRMED",
      "RESERVE_SCHEDULE_SKIPPED",
    ];
    for (const act of actions) {
      const label = humanizeAuditAction(act);
      expect(label).not.toBe("Operação registrada");
      expect(label).not.toMatch(TECHNICAL_LEAK_REGEX);
    }

    for (
      const ent of [
        "financial_reserve",
        "reserve_movement",
        "reserve_schedule",
      ]
    ) {
      const label = humanizeAuditEntity(ent);
      expect(label).not.toBe("Registro financeiro");
      expect(label).not.toMatch(TECHNICAL_LEAK_REGEX);
    }
  });

  it("AuditLogPage renderiza auditoria da Etapa 4 em linguagem 100% humana sem enums crus, camelCase ou UUIDs", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/auth/refresh")) {
        return buildOk({
          accessToken: "jwt-qa-003",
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
            fullName: "Ana QA",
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
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        ]);
      }
      if (url.includes("/audit-logs")) {
        return buildOk([
          {
            id: "11111111-1111-4111-8111-111111111111",
            organizationId: ORG_ID,
            contextId: CTX_ID,
            actorUserId: USER_ID,
            action: "RESERVE_CONTRIBUTION_CREATED",
            entityType: "reserve_movement",
            entityId: "22222222-2222-4222-8222-222222222222",
            beforeState: null,
            afterState: {
              reserveId: "33333333-3333-4333-8333-333333333333",
              mode: "TRANSFER",
              amountMinor: 120_000,
              accumulatedBalanceMinor: 120_000,
              linkedTransferId: "44444444-4444-4444-8444-444444444444",
            },
            metadata: null,
            ipAddress: null,
            userAgent: null,
            occurredAt: "2026-11-27T15:00:00.000Z",
          },
          {
            id: "55555555-5555-4555-8555-555555555555",
            organizationId: ORG_ID,
            contextId: CTX_ID,
            actorUserId: USER_ID,
            action: "RESERVE_MOVEMENT_REVERSED",
            entityType: "reserve_movement",
            entityId: "66666666-6666-4666-8666-666666666666",
            beforeState: {
              originalMovementId: "77777777-7777-4777-8777-777777777777",
              originalType: "EXPENSE_UTILIZATION",
              amountMinor: 100_000,
            },
            afterState: {
              reversalMovementId: "88888888-8888-4888-8888-888888888888",
              accumulatedBalanceMinor: 100_000,
            },
            metadata: { reason: "Despesa será paga pelo saldo livre" },
            ipAddress: null,
            userAgent: null,
            occurredAt: "2026-11-27T15:10:00.000Z",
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
      await screen.findByText("Valor guardado na reserva (Aporte)"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Movimento de reserva desfeito (Estorno)"),
    ).toBeInTheDocument();

    const compareBtns = screen.getAllByRole("button", { name: /Comparar/i });
    fireEvent.click(compareBtns[0]);
    const text1 = container.textContent ?? "";
    expect(text1).toContain("Transferência bancária");
    expect(text1).not.toContain("TRANSFER");
    expect(text1).not.toContain("accumulatedBalanceMinor");
    expect(text1).not.toMatch(TECHNICAL_LEAK_REGEX);

    const compareBtns2 = screen.getAllByRole("button", { name: /Comparar/i });
    fireEvent.click(compareBtns2[0]);
    const text2 = container.textContent ?? "";
    expect(text2).toContain("Pagamento de despesa com reserva");
    expect(text2).not.toContain("EXPENSE_UTILIZATION");
    expect(text2).not.toContain("originalType");
    expect(text2).not.toMatch(TECHNICAL_LEAK_REGEX);
  });
});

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
} from "@/shared/errors/humanizeError.ts";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const ORG_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CTX_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const USER_ID = "99999999-9999-4999-8999-999999999999";

const TECHNICAL_LEAK_REGEX =
  /(\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b|\b(?:400|401|403|404|409|422|429|500|502|503)\b|CLOSED_CYCLE_|ANNUAL_CYCLE_|RECURRENCE_IMMUTABLE|COMMITMENT_ALREADY|SIMULATION_ALREADY|BIWEEKLY_14D|SEMI_MONTHLY|CONTINUOUS_VARIABLE|FIXED_CONTRACT|ANNUAL_PERIODIC|PLANNED_RESERVE|ONLY_THIS|THIS_AND_FUTURE|ENTIRE_RULE|ERR_|SQLSTATE|TypeError|ZodError)/i;

function buildOk(data: unknown, totalItems = 1) {
  return new Response(
    JSON.stringify({
      data,
      pagination: { page: 1, pageSize: 30, totalItems, totalPages: 1 },
      meta: { requestId: "req_qa_002", warnings: [] },
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

describe("QA TASK-002 — Diretriz PO de Linguagem 100% Humana (Etapa 3)", () => {
  it("traduz todos os 24 ErrorCodes (incluindo os 7 da Etapa 3) sem expor códigos técnicos, HTTP ou UUIDs", () => {
    for (const code of ErrorCodeSchema.options) {
      const res = humanizeApiError({
        error: {
          code,
          message: `Raw ${code} HTTP 422 409 ${ORG_ID}`,
          status: 422,
          requestId: "req_123",
        },
      });
      expect(res.message.length).toBeGreaterThan(15);
      expect(res.message).not.toMatch(TECHNICAL_LEAK_REGEX);
      expect(res.message).not.toContain("req_123");
    }
  });

  it("humanizeAuditAction e humanizeAuditEntity cobrem todas as ações e entidades da Etapa 3", () => {
    const actions = [
      "RECURRENCE_RULE_CREATED",
      "RECURRENCE_RULE_UPDATED",
      "RECURRENCE_RULE_PAUSED",
      "RECURRENCE_RULE_RESUMED",
      "RECURRENCE_RULE_ENDED",
      "OCCURRENCE_EDITED_IN_SCOPE",
      "OCCURRENCE_CONFIRMED_PENDING",
      "RECURRENCE_DEVIATION_APPLIED",
      "OPERATIONAL_WINDOW_PROMOTED",
      "ANNUAL_CYCLE_CREATED",
      "ANNUAL_CYCLE_CLOSED",
      "ANNUAL_CYCLE_ACTIVATED",
      "CLOSED_CYCLE_INTERVENTION",
      "COMMITMENT_CREATED",
      "COMMITMENT_INSTALLMENTS_ANTICIPATED",
      "COMMITMENT_EARLY_PAYOFF",
      "COMMITMENT_RENEGOTIATED",
      "COMMITMENT_CANCELLED",
      "SIMULATION_PROMOTED",
    ];
    for (const act of actions) {
      const label = humanizeAuditAction(act);
      expect(label).not.toBe("Operação registrada");
      expect(label).not.toMatch(TECHNICAL_LEAK_REGEX);
    }

    const entities = [
      "recurrence_rule",
      "annual_cycle",
      "financial_commitment",
      "what_if_simulation",
    ];
    for (const ent of entities) {
      const label = humanizeAuditEntity(ent);
      expect(label).not.toBe("Registro financeiro");
      expect(label).not.toMatch(TECHNICAL_LEAK_REGEX);
    }
  });

  it("AuditLogPage exibe eventos da Etapa 3 sem expor chaves camelCase, enums crus ou UUIDs ao comparar", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/auth/refresh")) {
        return buildOk({
          accessToken: "jwt-qa-2",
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
            action: "COMMITMENT_EARLY_PAYOFF",
            entityType: "financial_commitment",
            entityId: "22222222-2222-4222-8222-222222222222",
            beforeState: {
              status: "ACTIVE",
              nominalRemainingMinor: 700_000,
              cancelledInstallmentsCount: 7,
            },
            afterState: {
              status: "SETTLED",
              payoffAmountMinor: 630_000,
              discountMinor: 70_000,
              payoffEntryId: "33333333-3333-4333-8333-333333333333",
            },
            metadata: { reason: "Quitação com desconto" },
            ipAddress: null,
            userAgent: null,
            occurredAt: "2026-11-27T15:00:00.000Z",
          },
          {
            id: "44444444-4444-4444-8444-444444444444",
            organizationId: ORG_ID,
            contextId: CTX_ID,
            actorUserId: USER_ID,
            action: "CLOSED_CYCLE_INTERVENTION",
            entityType: "annual_cycle",
            entityId: "55555555-5555-4555-8555-555555555555",
            beforeState: { status: "CLOSED" },
            afterState: {
              plannedAmountMinor: 10_000,
              description: "Lançamento fiscal extemporâneo",
            },
            metadata: { justification: "Nota fiscal localizada" },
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
      await screen.findByText("Quitação antecipada do parcelamento registrada"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Alteração registrada em ano já encerrado"),
    ).toBeInTheDocument();

    const compareBtns = screen.getAllByRole("button", { name: /Comparar/i });
    fireEvent.click(compareBtns[0]);
    const text1 = container.textContent ?? "";
    expect(text1).not.toContain("ACTIVE");
    expect(text1).not.toContain("SETTLED");
    expect(text1).not.toContain("nominalRemainingMinor");
    expect(text1).not.toContain("payoffAmountMinor");
    expect(text1).not.toMatch(TECHNICAL_LEAK_REGEX);
  });
});

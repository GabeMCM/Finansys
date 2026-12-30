import { describe, expect, it } from "vitest";
import { ErrorCodeSchema } from "@finance/contracts";
import {
  humanizeApiError,
  humanizeAuditAction,
  humanizeAuditEntity,
  humanizeWarningText,
  sanitizeUserMessage,
} from "@/shared/errors/humanizeError.ts";

const TECHNICAL_LEAK_REGEX =
  /(\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b|\b(?:400|401|403|404|409|422|429|500|502|503)\b|ERR_|ECONN|UNPROCESSABLE|INTERCONTEXT_DESCRIPTION_REQUIRED|ACCOUNT_ARCHIVED|RESERVE_INSUFFICIENT_BALANCE|RESERVE_NON_ZERO_BALANCE|RESERVE_IMMUTABLE_STATE|RESERVE_ACCOUNT_CURRENCY_MISMATCH|RESERVE_CONTEXT_MISMATCH|ACCOUNT_HAS_ACTIVE_RESERVES|RESERVE_REVERSAL_LINKED_ENTRY|ENTRY_REVERSAL_LINKED_RESERVE|PARTIAL_REVERSAL_CANNOT_CANCEL|RESOURCE_HAS_MOVEMENTS|PAYMENT_METHOD_IN_USE|INVOICE_NOT_OPEN_FOR_EDIT|SUBCATEGORY_MONTHLY_ENTRY_EXISTS|SUBCATEGORY_RECURRENCE_CONFLICT|RETURN_TO_FREE|EXPENSE_UTILIZATION|TypeError|ZodError|stacktrace|SQLSTATE)/i;

const INTERNAL_ERROR_FALLBACK =
  "Não foi possível completar sua solicitação agora. Tente novamente em instantes.";

describe("humanizeError (diretriz de linguagem humana do PO)", () => {
  it("traduz todos os ErrorCodes do contrato sem expor códigos técnicos ou status HTTP", () => {
    for (const code of ErrorCodeSchema.options) {
      const result = humanizeApiError({
        error: {
          code,
          message: `Raw ${code} with 422 and 550e8400-e29b-41d4-a716-446655440000`,
          status: 422,
          requestId: "req_01J9999",
          details: [{ field: "description", reason: "required" }],
        },
      });

      expect(result.message.length).toBeGreaterThan(10);
      expect(result.message).not.toMatch(TECHNICAL_LEAK_REGEX);
      expect(result.message).not.toContain("req_01J9999");
      if (code !== "INTERNAL_ERROR") {
        expect(result.message).not.toBe(INTERNAL_ERROR_FALLBACK);
      }
      if (result.fieldErrors.description) {
        expect(result.fieldErrors.description).toBe("Preenchimento obrigatório.");
      }
    }
  });

  it("preserva contagens humanas de vínculos para RESOURCE_HAS_MOVEMENTS, PAYMENT_METHOD_IN_USE e INVOICE_NOT_OPEN_FOR_EDIT sem cair em INTERNAL_ERROR", () => {
    const cases: Array<{ code: string; rawMsg: string; expectedPart: string }> = [
      {
        code: "RESOURCE_HAS_MOVEMENTS",
        rawMsg:
          'Não é possível excluir a conta "Nubank" porque ela possui 3 vínculo(s) ativo(s) ou histórico(s). Arquive-a em vez de excluir.',
        expectedPart: "3 vínculo(s)",
      },
      {
        code: "PAYMENT_METHOD_IN_USE",
        rawMsg:
          'Não é possível excluir a forma de pagamento "PIX" porque ela está vinculada a 2 registro(s) históricos ou previstos. Inative-a em vez de excluir.',
        expectedPart: "2 registro(s)",
      },
      {
        code: "INVOICE_NOT_OPEN_FOR_EDIT",
        rawMsg:
          "Esta compra possui parcelas em fatura fechada, rolada ou paga e não pode ser excluída.",
        expectedPart: "fatura fechada, rolada ou paga",
      },
      {
        code: "SUBCATEGORY_MONTHLY_ENTRY_EXISTS",
        rawMsg:
          'A subcategoria "Aluguel" já possui um lançamento ativo em 12/2026 (Quitado · R$ 1.800,00).',
        expectedPart: "12/2026",
      },
      {
        code: "SUBCATEGORY_RECURRENCE_CONFLICT",
        rawMsg:
          'Já existe outra regra recorrente ativa ocupando "Energia Elétrica" neste período.',
        expectedPart: "Energia Elétrica",
      },
    ];

    for (const item of cases) {
      const preserved = humanizeApiError({
        error: {
          code: item.code,
          message: item.rawMsg,
          status: 422,
          requestId: "req_counts",
        },
      });
      expect(preserved.code).toBe(item.code);
      expect(preserved.message).not.toBe(INTERNAL_ERROR_FALLBACK);
      expect(preserved.message).toContain(item.expectedPart);

      const fallbackRes = humanizeApiError({
        error: {
          code: item.code,
          message: `${item.code} raw internal message`,
          status: 422,
          requestId: "req_raw",
        },
      });
      expect(fallbackRes.message).not.toBe(INTERNAL_ERROR_FALLBACK);
      expect(fallbackRes.message).not.toMatch(TECHNICAL_LEAK_REGEX);
    }
  });

  it("bloqueia vazamento de stacktraces, UUIDs, erros de rede e mensagens em inglês", () => {
    const fallback = "Ocorreu um erro ao processar.";
    expect(
      sanitizeUserMessage(
        "TypeError: Failed to fetch http://localhost:8000",
        fallback,
      ),
    ).toBe(fallback);
    expect(
      sanitizeUserMessage(
        "Record 550e8400-e29b-41d4-a716-446655440000 not found",
        fallback,
      ),
    ).toBe(fallback);
    expect(
      sanitizeUserMessage("ERR_CONNECTION_REFUSED", fallback),
    ).toBe(fallback);
    expect(
      sanitizeUserMessage("Expected civil date format YYYY-MM-DD", fallback),
    ).toBe(fallback);

    const leakedEnums = [
      "PARTIALLY_SETTLED",
      "BIWEEKLY_14D",
      "SEMI_MONTHLY",
      "CONTINUOUS_VARIABLE",
      "FIXED_CONTRACT",
      "ANNUAL_PERIODIC",
      "PLANNED_RESERVE",
      "ONLY_THIS",
      "THIS_AND_FUTURE",
      "ENTIRE_RULE",
      "RETURN_TO_FREE",
      "EXPENSE_UTILIZATION",
      "UNCOVERED_RESERVE_ACCOUNT",
      "UNCOVERED_RESERVE_CONTEXT",
      "RESERVE_REVERSAL_LINKED_ENTRY",
      "ENTRY_REVERSAL_LINKED_RESERVE",
      "PARTIAL_REVERSAL_CANNOT_CANCEL",
      "RESERVE_INSUFFICIENT_BALANCE",
      "ACCOUNT_HAS_ACTIVE_RESERVES",
    ];
    for (const enumToken of leakedEnums) {
      expect(
        sanitizeUserMessage(`Parcela está ${enumToken} no sistema`, fallback),
      ).toBe(fallback);
    }
  });

  it("humaniza avisos financeiros sem exibir códigos internos ou UUIDs", () => {
    const msg = humanizeWarningText(
      {
        code: "UNCOVERED_RESERVE_ACCOUNT",
        message: "UNCOVERED_RESERVE_ACCOUNT deficit",
        accountId: "550e8400-e29b-41d4-a716-446655440000",
        deficitMinor: 60000,
        currencyCode: "BRL",
      },
      "Finanças Pessoais",
      "Conta Corrente Principal",
      "R$ 600,00",
    );

    expect(msg).toContain("Conta Corrente Principal");
    expect(msg).toContain("R$ 600,00");
    expect(msg).not.toMatch(TECHNICAL_LEAK_REGEX);

    const deviationMsg = humanizeWarningText({
      code: "RECURRENCE_DEVIATION_DETECTED",
      message: "RECURRENCE_DEVIATION_DETECTED raw",
    });
    expect(deviationMsg).toContain("Recorrências");
    expect(deviationMsg).not.toMatch(TECHNICAL_LEAK_REGEX);

    const reserveRevWarning = humanizeWarningText({
      code: "RESERVE_REVERSAL_LINKED_ENTRY",
      message: "RESERVE_REVERSAL_LINKED_ENTRY raw",
    });
    expect(reserveRevWarning).toContain("lançamento vinculado");
    expect(reserveRevWarning).not.toMatch(TECHNICAL_LEAK_REGEX);

    const entryRevReserveWarning = humanizeWarningText({
      code: "ENTRY_REVERSAL_LINKED_RESERVE",
      message: "ENTRY_REVERSAL_LINKED_RESERVE raw",
    });
    expect(entryRevReserveWarning).toContain("Reservas");
    expect(entryRevReserveWarning).not.toMatch(TECHNICAL_LEAK_REGEX);

    const partialRevErr = humanizeApiError({
      error: {
        code: "PARTIAL_REVERSAL_CANNOT_CANCEL",
        message: "PARTIAL_REVERSAL_CANNOT_CANCEL raw",
        status: 422,
        requestId: "req_partial_rev",
      },
    });
    expect(partialRevErr.message).toContain("Estornar e manter em aberto");
    expect(partialRevErr.message).not.toMatch(TECHNICAL_LEAK_REGEX);
  });

  it("traduz todas as ações e entidades reais de auditoria emitidas pelo backend", () => {
    const actions = [
      "ORGANIZATION_REGISTERED",
      "USER_LOGGED_IN",
      "LOGIN_FAILED",
      "PASSWORD_CHANGED",
      "ORGANIZATION_SETTINGS_UPDATED",
      "CUSTOM_EXCHANGE_RATE_UPSERTED",
      "ACCOUNT_RESTORED",
      "ENTRY_ATTACHMENT_UPLOADED",
      "EXCHANGE_RATES_SYNCED",
      "RECURRENCE_RULE_CREATED",
      "OCCURRENCE_EDITED_IN_SCOPE",
      "ANNUAL_CYCLE_CLOSED",
      "CLOSED_CYCLE_INTERVENTION",
      "COMMITMENT_EARLY_PAYOFF",
      "SIMULATION_PROMOTED",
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
    for (const action of actions) {
      const label = humanizeAuditAction(action);
      expect(label).not.toBe("Operação registrada");
      expect(label).not.toMatch(/[A-Z]{2,}_[A-Z]{2,}/);
    }

    const entities = [
      "organization_membership",
      "organization_invitation",
      "entry_attachment",
      "exchange_rate",
      "bank_reconciliation",
      "recurrence_rule",
      "annual_cycle",
      "financial_commitment",
      "what_if_simulation",
      "financial_reserve",
      "reserve_movement",
      "reserve_schedule",
    ];
    for (const entity of entities) {
      const label = humanizeAuditEntity(entity);
      expect(label).not.toBe("Registro financeiro");
      expect(label).not.toContain("_");
    }
  });
});

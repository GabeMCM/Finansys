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
  /(\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b|\b(?:400|401|403|404|409|422|429|500|502|503)\b|ERR_|ECONN|UNPROCESSABLE|INTERCONTEXT_DESCRIPTION_REQUIRED|ACCOUNT_ARCHIVED|RESERVE_INSUFFICIENT_BALANCE|RESERVE_NON_ZERO_BALANCE|RESERVE_IMMUTABLE_STATE|RESERVE_ACCOUNT_CURRENCY_MISMATCH|RESERVE_CONTEXT_MISMATCH|ACCOUNT_HAS_ACTIVE_RESERVES|RESERVE_REVERSAL_LINKED_ENTRY|RETURN_TO_FREE|EXPENSE_UTILIZATION|TypeError|ZodError|stacktrace|SQLSTATE)/i;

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
      if (result.fieldErrors.description) {
        expect(result.fieldErrors.description).toBe("Preenchimento obrigatório.");
      }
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

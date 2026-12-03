import type { ApiErrorResponse, ErrorCode } from "@finance/contracts";
import { MoneyError } from "@finance/money";
import type { Context, ErrorHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { ZodError } from "zod";
import { DomainError, RateLimitError } from "../domain/errors.ts";
import type { AppEnv } from "./types.ts";

function buildErrorBody(
  requestId: string,
  code: ErrorCode,
  message: string,
  status: number,
  details?: Array<{ field?: string; reason: string; code?: string }>,
): ApiErrorResponse {
  return {
    error: {
      code,
      message,
      status,
      ...(details && details.length > 0 ? { details } : {}),
      requestId,
    },
  };
}

function extractPgErrorCode(err: unknown): { code?: string; detail?: string } {
  if (!err || typeof err !== "object") return {};
  const record = err as Record<string, unknown>;
  if (typeof record.code === "string") {
    return {
      code: record.code,
      detail: typeof record.detail === "string" ? record.detail : undefined,
    };
  }
  if (record.cause && typeof record.cause === "object") {
    return extractPgErrorCode(record.cause);
  }
  return {};
}

export const errorHandler: ErrorHandler<AppEnv> = (
  err: Error,
  c: Context<AppEnv>,
) => {
  const requestId = c.get("requestId") ?? "req_unknown";

  if (err instanceof DomainError) {
    if (err instanceof RateLimitError) {
      c.header("Retry-After", String(err.retryAfterSeconds));
    }
    return c.json(
      buildErrorBody(requestId, err.code, err.message, err.status, err.details),
      err.status as ContentfulStatusCode,
    );
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      field: issue.path.length > 0 ? issue.path.join(".") : undefined,
      reason: issue.message,
      code: issue.code,
    }));
    return c.json(
      buildErrorBody(
        requestId,
        "VALIDATION_ERROR",
        "Os dados enviados não passaram na validação.",
        400,
        details,
      ),
      400,
    );
  }

  if (err instanceof MoneyError) {
    const code: ErrorCode = err.code === "CURRENCY_MISMATCH"
      ? "CURRENCY_MISMATCH"
      : "BUSINESS_RULE_VIOLATION";
    return c.json(buildErrorBody(requestId, code, err.message, 422), 422);
  }

  if (err instanceof HTTPException) {
    const status = err.status;
    const code: ErrorCode = status === 401
      ? "UNAUTHORIZED"
      : status === 403
      ? "FORBIDDEN"
      : status === 404
      ? "NOT_FOUND"
      : "INTERNAL_ERROR";
    return c.json(
      buildErrorBody(
        requestId,
        code,
        err.message || "Erro na requisição HTTP.",
        status,
      ),
      status,
    );
  }

  const pg = extractPgErrorCode(err);
  if (pg.code === "23505") {
    return c.json(
      buildErrorBody(
        requestId,
        "CONFLICT",
        "Já existe um registro com os mesmos dados informados.",
        409,
      ),
      409,
    );
  }
  if (pg.code === "23503") {
    return c.json(
      buildErrorBody(
        requestId,
        "BUSINESS_RULE_VIOLATION",
        "Referência inválida para o contexto ou organização informada.",
        422,
      ),
      422,
    );
  }
  if (pg.code === "23514") {
    return c.json(
      buildErrorBody(
        requestId,
        "BUSINESS_RULE_VIOLATION",
        "Operação viola uma regra de integridade financeira.",
        422,
      ),
      422,
    );
  }
  if (pg.code === "22P02") {
    return c.json(
      buildErrorBody(
        requestId,
        "VALIDATION_ERROR",
        "Formato de dado inválido.",
        400,
      ),
      400,
    );
  }
  if (pg.code === "42501") {
    return c.json(
      buildErrorBody(
        requestId,
        "FORBIDDEN",
        "Operação bloqueada por política de segurança ou imutabilidade.",
        403,
      ),
      403,
    );
  }

  console.error("[API_INTERNAL_ERROR]", {
    requestId,
    message: err.message,
    stack: err.stack,
  });

  return c.json(
    buildErrorBody(
      requestId,
      "INTERNAL_ERROR",
      "Ocorreu um erro interno inesperado. Tente novamente em instantes.",
      500,
    ),
    500,
  );
};

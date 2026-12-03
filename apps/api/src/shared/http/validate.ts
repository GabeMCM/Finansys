import { UuidSchema } from "@finance/contracts";
import type { Context } from "hono";
import type { z, ZodIssue } from "zod";
import { ValidationError } from "../domain/errors.ts";
import type { AppEnv } from "./types.ts";

function formatZodIssues(issues: ZodIssue[]) {
  return issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.join(".") : undefined,
    reason: issue.message,
    code: issue.code,
  }));
}

export async function parseJsonBody<T>(
  c: Context<AppEnv>,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
): Promise<T> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new ValidationError(
      "Corpo da requisição JSON inválido ou malformado.",
    );
  }

  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new ValidationError(
      "Os dados enviados não passaram na validação.",
      formatZodIssues(result.error.issues),
    );
  }
  return result.data;
}

export function parseQuery<T>(
  c: Context<AppEnv>,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
): T {
  const rawQuery = c.req.query();
  const result = schema.safeParse(rawQuery);
  if (!result.success) {
    throw new ValidationError(
      "Parâmetros de consulta inválidos.",
      formatZodIssues(result.error.issues),
    );
  }
  return result.data;
}

export function parseUuidParam(c: Context<AppEnv>, paramName: string): string {
  const raw = c.req.param(paramName);
  const result = UuidSchema.safeParse(raw);
  if (!result.success) {
    throw new ValidationError(`Identificador "${paramName}" inválido.`, [
      { field: paramName, reason: "UUID inválido", code: "invalid_string" },
    ]);
  }
  return result.data;
}

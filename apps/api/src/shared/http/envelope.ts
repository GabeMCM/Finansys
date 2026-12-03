import type { FinancialWarning, PaginationMeta } from "@finance/contracts";
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { AppEnv } from "./types.ts";

export function jsonSuccess<T>(
  c: Context<AppEnv>,
  data: T,
  status: ContentfulStatusCode = 200,
  warnings: FinancialWarning[] = [],
) {
  return c.json(
    {
      data,
      meta: {
        requestId: c.get("requestId"),
        warnings,
      },
    },
    status,
  );
}

export function jsonPaginated<T>(
  c: Context<AppEnv>,
  data: T[],
  pagination: PaginationMeta,
  warnings: FinancialWarning[] = [],
) {
  return c.json(
    {
      data,
      pagination,
      meta: {
        requestId: c.get("requestId"),
        warnings,
      },
    },
    200,
  );
}

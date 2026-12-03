import {
  ConvertCurrencyRequestSchema,
  CreateCustomExchangeRateRequestSchema,
  ExchangeRateQuerySchema,
} from "@finance/contracts";
import { Hono } from "hono";
import { requireAuth } from "../../../../shared/http/auth-middleware.ts";
import { jsonSuccess } from "../../../../shared/http/envelope.ts";
import type { AppEnv } from "../../../../shared/http/types.ts";
import { parseJsonBody, parseQuery } from "../../../../shared/http/validate.ts";
import type { CurrencyService } from "../../application/currency-service.ts";

export function createCurrencyRoutes(
  currencyService: CurrencyService,
): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.get("/currencies", async (c) => {
    const auth = requireAuth(c);
    const items = await currencyService.listCurrencies(
      auth.organizationId,
      auth.userId,
    );
    return jsonSuccess(c, items);
  });

  router.get("/exchange-rates", async (c) => {
    const auth = requireAuth(c);
    const query = parseQuery(c, ExchangeRateQuerySchema);
    const rate = await currencyService.getExchangeRate(
      auth.organizationId,
      auth.userId,
      query.base,
      query.quote,
      query.date,
    );
    const warnings = rate.isFallbackHoliday
      ? [{
        code: "FX_FALLBACK_HOLIDAY" as const,
        message:
          `Cotação obtida por fallback do último dia útil disponível (${rate.effectiveFromDate}).`,
      }]
      : [];
    return jsonSuccess(c, rate, 200, warnings);
  });

  router.post("/exchange-rates/custom", async (c) => {
    const auth = requireAuth(c);
    const body = await parseJsonBody(c, CreateCustomExchangeRateRequestSchema);
    const saved = await currencyService.upsertCustomRate(
      auth.organizationId,
      auth.userId,
      body,
    );
    return jsonSuccess(c, saved, 201);
  });

  router.post("/currencies/convert", async (c) => {
    const auth = requireAuth(c);
    const body = await parseJsonBody(c, ConvertCurrencyRequestSchema);
    const result = await currencyService.convert(
      auth.organizationId,
      auth.userId,
      body,
    );
    const warnings = result.isFallbackHoliday
      ? [{
        code: "FX_FALLBACK_HOLIDAY" as const,
        message:
          `Conversão utilizou cotação de fallback do último dia útil (${result.effectiveFromDate}).`,
      }]
      : [];
    return jsonSuccess(c, result, 200, warnings);
  });

  router.post("/exchange-rates/sync", async (c) => {
    const auth = requireAuth(c);
    const result = await currencyService.syncDailyRates(
      auth.organizationId,
      auth.userId,
    );
    return jsonSuccess(c, result);
  });

  return router;
}

import { z } from "zod";
import {
  AmountMinorSchema,
  CivilDateSchema,
  CurrencyCodeSchema,
  ExchangeRateStringSchema,
  UuidSchema,
} from "./common/primitives.ts";

export const ExchangeRateSourceSchema = z.enum([
  "BCB_PTAX",
  "FRANKFURTER",
  "MANUAL",
]);
export type ExchangeRateSource = z.infer<typeof ExchangeRateSourceSchema>;

export const CurrencyDtoSchema = z.object({
  code: CurrencyCodeSchema,
  name: z.string(),
  symbol: z.string(),
  minorUnits: z.number().int().min(0).max(4),
  isActive: z.boolean(),
});
export type CurrencyDto = z.infer<typeof CurrencyDtoSchema>;

export const ExchangeRateQuerySchema = z
  .object({
    base: CurrencyCodeSchema,
    quote: CurrencyCodeSchema,
    date: CivilDateSchema.optional(),
  })
  .refine((data) => data.base !== data.quote, {
    message: "Base and quote currencies must be different",
    path: ["quote"],
  });
export type ExchangeRateQuery = z.infer<typeof ExchangeRateQuerySchema>;

export const ExchangeRateDtoSchema = z.object({
  id: UuidSchema.nullable(),
  baseCurrencyCode: CurrencyCodeSchema,
  quoteCurrencyCode: CurrencyCodeSchema,
  rateDate: CivilDateSchema,
  rate: ExchangeRateStringSchema,
  source: ExchangeRateSourceSchema,
  isFallbackHoliday: z.boolean(),
  effectiveFromDate: CivilDateSchema.nullable(),
  isCustom: z.boolean(),
});
export type ExchangeRateDto = z.infer<typeof ExchangeRateDtoSchema>;

export const CreateCustomExchangeRateRequestSchema = z
  .object({
    baseCurrencyCode: CurrencyCodeSchema,
    quoteCurrencyCode: CurrencyCodeSchema,
    rateDate: CivilDateSchema,
    rate: ExchangeRateStringSchema,
  })
  .refine((data) => data.baseCurrencyCode !== data.quoteCurrencyCode, {
    message: "Base and quote currencies must be different",
    path: ["quoteCurrencyCode"],
  });
export type CreateCustomExchangeRateRequest = z.infer<
  typeof CreateCustomExchangeRateRequestSchema
>;

export const ConvertCurrencyRequestSchema = z.object({
  amountMinor: AmountMinorSchema,
  fromCurrency: CurrencyCodeSchema,
  toCurrency: CurrencyCodeSchema,
  date: CivilDateSchema.optional(),
  customRate: ExchangeRateStringSchema.optional(),
});
export type ConvertCurrencyRequest = z.infer<
  typeof ConvertCurrencyRequestSchema
>;

export const ConvertCurrencyResponseSchema = z.object({
  sourceAmountMinor: AmountMinorSchema,
  sourceCurrencyCode: CurrencyCodeSchema,
  targetAmountMinor: AmountMinorSchema,
  targetCurrencyCode: CurrencyCodeSchema,
  appliedRate: ExchangeRateStringSchema,
  rateDate: CivilDateSchema,
  source: ExchangeRateSourceSchema,
  isFallbackHoliday: z.boolean(),
  effectiveFromDate: CivilDateSchema.nullable(),
});
export type ConvertCurrencyResponse = z.infer<
  typeof ConvertCurrencyResponseSchema
>;

import { CivilDate, MAX_SAFE_MINOR_UNITS } from "@finance/money";
import { z } from "zod";

const MAX_SAFE_MINOR_NUMBER = Number(MAX_SAFE_MINOR_UNITS);

export const UuidSchema = z.string().uuid();
export type Uuid = z.infer<typeof UuidSchema>;

export const CivilDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected civil date format YYYY-MM-DD")
  .refine((value) => CivilDate.isValid(value), {
    message: "Invalid calendar date",
  });
export type CivilDateString = z.infer<typeof CivilDateSchema>;

export const YearMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Expected year-month format YYYY-MM");
export type YearMonth = z.infer<typeof YearMonthSchema>;

export const IsoTimestampSchema = z.string().datetime({ offset: true });
export type IsoTimestamp = z.infer<typeof IsoTimestampSchema>;

export const CurrencyCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, "Expected 3-letter ISO-4217 currency code");
export type CurrencyCodeDto = z.infer<typeof CurrencyCodeSchema>;

export const AmountMinorSchema = z
  .number()
  .int()
  .min(-MAX_SAFE_MINOR_NUMBER)
  .max(MAX_SAFE_MINOR_NUMBER);
export type AmountMinor = z.infer<typeof AmountMinorSchema>;

export const PositiveAmountMinorSchema = z
  .number()
  .int()
  .positive()
  .max(MAX_SAFE_MINOR_NUMBER);
export type PositiveAmountMinor = z.infer<typeof PositiveAmountMinorSchema>;

export const NonNegativeAmountMinorSchema = z
  .number()
  .int()
  .nonnegative()
  .max(MAX_SAFE_MINOR_NUMBER);
export type NonNegativeAmountMinor = z.infer<
  typeof NonNegativeAmountMinorSchema
>;

export const ExchangeRateStringSchema = z
  .string()
  .trim()
  .regex(
    /^\d{1,10}(?:\.\d{1,8})?$/,
    "Expected positive decimal exchange rate with up to 8 decimals",
  )
  .refine((val) => /[1-9]/.test(val), {
    message: "Exchange rate must be greater than zero",
  });
export type ExchangeRateString = z.infer<typeof ExchangeRateStringSchema>;

export const PercentageRateStringSchema = z
  .string()
  .trim()
  .regex(
    /^\d{1,3}(?:\.\d{1,6})?$/,
    "Expected non-negative percentage rate with up to 6 decimals",
  );
export type PercentageRateString = z.infer<typeof PercentageRateStringSchema>;

export const MoneyAmountDtoSchema = z.object({
  amountMinor: AmountMinorSchema,
  currencyCode: CurrencyCodeSchema,
});
export type MoneyAmountDto = z.infer<typeof MoneyAmountDtoSchema>;

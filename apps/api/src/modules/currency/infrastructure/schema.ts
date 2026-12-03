import {
  boolean,
  char,
  date,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const currencies = pgTable("currencies", {
  code: char("code", { length: 3 }).primaryKey(),
  name: text("name").notNull(),
  symbol: text("symbol").notNull(),
  minorUnits: smallint("minor_units").notNull(),
  isActive: boolean("is_active").notNull().default(true),
});

export const exchangeRates = pgTable("exchange_rates", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id"),
  baseCurrencyCode: char("base_currency_code", { length: 3 })
    .notNull()
    .references(() => currencies.code),
  quoteCurrencyCode: char("quote_currency_code", { length: 3 })
    .notNull()
    .references(() => currencies.code),
  rateDate: date("rate_date", { mode: "string" }).notNull(),
  rate: numeric("rate", { precision: 18, scale: 8 }).notNull(),
  source: text("source").notNull(),
  isFallbackHoliday: boolean("is_fallback_holiday").notNull().default(false),
  effectiveFromDate: date("effective_from_date", { mode: "string" }),
  createdByUserId: uuid("created_by_user_id"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

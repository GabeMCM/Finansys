import {
  bigint,
  boolean,
  char,
  date,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import {
  currencies,
  exchangeRates,
} from "../../currency/infrastructure/schema.ts";
import { users } from "../../identity/infrastructure/schema.ts";

export const creditCards = pgTable("credit_cards", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  contextId: uuid("context_id").notNull(),
  name: text("name").notNull(),
  issuer: text("issuer"),
  holderName: text("holder_name"),
  lastFourDigits: char("last_four_digits", { length: 4 }),
  currencyCode: char("currency_code", { length: 3 })
    .notNull()
    .references(() => currencies.code),
  creditLimitMinor: bigint("credit_limit_minor", { mode: "bigint" }).notNull(),
  closingDay: smallint("closing_day").notNull(),
  dueDay: smallint("due_day").notNull(),
  defaultPaymentAccountId: uuid("default_payment_account_id"),
  defaultMonthlyInterestRate: numeric("default_monthly_interest_rate", {
    precision: 9,
    scale: 6,
  })
    .notNull()
    .default("0"),
  defaultFineRate: numeric("default_fine_rate", {
    precision: 9,
    scale: 6,
  })
    .notNull()
    .default("0"),
  defaultIofDailyRate: numeric("default_iof_daily_rate", {
    precision: 9,
    scale: 6,
  })
    .notNull()
    .default("0"),
  defaultIofAdditionalRate: numeric("default_iof_additional_rate", {
    precision: 9,
    scale: 6,
  })
    .notNull()
    .default("0"),
  status: text("status").notNull().default("ACTIVE"),
  createdByUserId: uuid("created_by_user_id")
    .notNull()
    .references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const creditCardInvoices = pgTable("credit_card_invoices", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  contextId: uuid("context_id").notNull(),
  creditCardId: uuid("credit_card_id").notNull(),
  referenceYear: integer("reference_year").notNull(),
  referenceMonth: smallint("reference_month").notNull(),
  closingDate: date("closing_date", { mode: "string" }).notNull(),
  dueDate: date("due_date", { mode: "string" }).notNull(),
  currencyCode: char("currency_code", { length: 3 })
    .notNull()
    .references(() => currencies.code),
  status: text("status").notNull().default("OPEN"),
  closedAt: timestamp("closed_at", { withTimezone: true, mode: "date" }),
  rolledFromInvoiceId: uuid("rolled_from_invoice_id"),
  rolledToInvoiceId: uuid("rolled_to_invoice_id"),
  paidAt: timestamp("paid_at", { withTimezone: true, mode: "date" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const creditCardPurchases = pgTable("credit_card_purchases", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  contextId: uuid("context_id").notNull(),
  creditCardId: uuid("credit_card_id").notNull(),
  categoryId: uuid("category_id").notNull(),
  subcategoryId: uuid("subcategory_id"),
  costCenterId: uuid("cost_center_id"),
  description: text("description").notNull(),
  notes: text("notes"),
  purchaseDate: date("purchase_date", { mode: "string" }).notNull(),
  currencyCode: char("currency_code", { length: 3 })
    .notNull()
    .references(() => currencies.code),
  totalAmountMinor: bigint("total_amount_minor", { mode: "bigint" }).notNull(),
  originalAmountMinor: bigint("original_amount_minor", { mode: "bigint" })
    .notNull(),
  originalCurrencyCode: char("original_currency_code", { length: 3 })
    .notNull()
    .references(() => currencies.code),
  initialExchangeRate: numeric("initial_exchange_rate", {
    precision: 18,
    scale: 8,
  })
    .notNull()
    .default("1"),
  exchangeRateId: uuid("exchange_rate_id").references(() => exchangeRates.id),
  isInternational: boolean("is_international").notNull().default(false),
  installmentsCount: integer("installments_count").notNull().default(1),
  status: text("status").notNull().default("ACTIVE"),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true, mode: "date" }),
  cancelledByUserId: uuid("cancelled_by_user_id").references(() => users.id),
  cancellationReason: text("cancellation_reason"),
  createdByUserId: uuid("created_by_user_id")
    .notNull()
    .references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const creditCardInvoiceItems = pgTable("credit_card_invoice_items", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  contextId: uuid("context_id").notNull(),
  creditCardId: uuid("credit_card_id").notNull(),
  invoiceId: uuid("invoice_id").notNull(),
  purchaseId: uuid("purchase_id"),
  itemType: text("item_type").notNull(),
  installmentNo: integer("installment_no"),
  totalInstallments: integer("total_installments"),
  description: text("description").notNull(),
  amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
  currencyCode: char("currency_code", { length: 3 })
    .notNull()
    .references(() => currencies.code),
  categoryId: uuid("category_id"),
  subcategoryId: uuid("subcategory_id"),
  costCenterId: uuid("cost_center_id"),
  occurredDate: date("occurred_date", { mode: "string" }).notNull(),
  dreEligible: boolean("dre_eligible").notNull(),
  metadata: jsonb("metadata")
    .$type<Record<string, unknown>>()
    .notNull()
    .default({}),
  status: text("status").notNull().default("ACTIVE"),
  createdByUserId: uuid("created_by_user_id")
    .notNull()
    .references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const creditCardPayments = pgTable("credit_card_payments", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  contextId: uuid("context_id").notNull(),
  creditCardId: uuid("credit_card_id").notNull(),
  invoiceId: uuid("invoice_id").notNull(),
  accountId: uuid("account_id").notNull(),
  paymentMethodId: uuid("payment_method_id"),
  ledgerMovementId: uuid("ledger_movement_id").notNull(),
  reserveId: uuid("reserve_id"),
  reserveMovementId: uuid("reserve_movement_id"),
  amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
  currencyCode: char("currency_code", { length: 3 })
    .notNull()
    .references(() => currencies.code),
  paymentDate: date("payment_date", { mode: "string" }).notNull(),
  paymentKind: text("payment_kind").notNull(),
  notes: text("notes"),
  status: text("status").notNull().default("COMPLETED"),
  reversedAt: timestamp("reversed_at", { withTimezone: true, mode: "date" }),
  reversedByUserId: uuid("reversed_by_user_id").references(() => users.id),
  reversalReason: text("reversal_reason"),
  createdByUserId: uuid("created_by_user_id")
    .notNull()
    .references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

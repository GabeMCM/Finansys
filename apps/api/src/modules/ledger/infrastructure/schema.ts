import { type SQL, sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  char,
  date,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import {
  currencies,
  exchangeRates,
} from "../../currency/infrastructure/schema.ts";
import { organizations, users } from "../../identity/infrastructure/schema.ts";

export const financialAccounts = pgTable("financial_accounts", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  contextId: uuid("context_id").notNull(),
  name: text("name").notNull(),
  institution: text("institution"),
  accountType: text("account_type").notNull(),
  currencyCode: char("currency_code", { length: 3 })
    .notNull()
    .references(() => currencies.code),
  initialBalanceMinor: bigint("initial_balance_minor", { mode: "bigint" })
    .notNull()
    .default(0n),
  initialBalanceDate: date("initial_balance_date", { mode: "string" })
    .notNull(),
  isLiquid: boolean("is_liquid").notNull().default(true),
  status: text("status").notNull().default("ACTIVE"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const accountPaymentMethods = pgTable("account_payment_methods", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  contextId: uuid("context_id").notNull(),
  accountId: uuid("account_id").notNull(),
  code: text("code").notNull(),
  name: text("name").notNull(),
  methodKind: text("method_kind").notNull(),
  isDefault: boolean("is_default").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(100),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const financialEntries = pgTable("financial_entries", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  contextId: uuid("context_id").notNull(),
  entryKind: text("entry_kind").notNull(),
  originType: text("origin_type").notNull().default("MANUAL"),
  description: text("description").notNull(),
  isDescriptionAutoDerived: boolean("is_description_auto_derived")
    .notNull()
    .default(false),
  notes: text("notes"),
  currencyCode: char("currency_code", { length: 3 })
    .notNull()
    .references(() => currencies.code),
  plannedAmountMinor: bigint("planned_amount_minor", { mode: "bigint" })
    .notNull(),
  settledAmountMinor: bigint("settled_amount_minor", { mode: "bigint" })
    .notNull()
    .default(0n),
  categoryId: uuid("category_id").notNull(),
  subcategoryId: uuid("subcategory_id"),
  costCenterId: uuid("cost_center_id"),
  expectedAccountId: uuid("expected_account_id"),
  expectedPaymentMethodId: uuid("expected_payment_method_id"),
  competenceDate: date("competence_date", { mode: "string" }).notNull(),
  dueDate: date("due_date", { mode: "string" }).notNull(),
  lastSettlementDate: date("last_settlement_date", { mode: "string" }),
  status: text("status").notNull(),
  dreEligible: boolean("dre_eligible").notNull().default(true),
  recurrenceRuleId: uuid("recurrence_rule_id"),
  recurrenceOccurrenceKey: text("recurrence_occurrence_key"),
  isRecurrenceOverride: boolean("is_recurrence_override").notNull().default(
    false,
  ),
  commitmentId: uuid("commitment_id"),
  commitmentScheduleVersion: integer("commitment_schedule_version")
    .notNull()
    .default(1),
  commitmentInstallmentNo: integer("commitment_installment_no"),
  annualCycleId: uuid("annual_cycle_id"),
  closedCycleOverrideReason: text("closed_cycle_override_reason"),
  amountMode: text("amount_mode").notNull().default("FIXED"),
  indexPercentageBps: integer("index_percentage_bps"),
  indexTargetType: text("index_target_type"),
  indexBaseEntryId: uuid("index_base_entry_id"),
  indexBaseRecurrenceRuleId: uuid("index_base_recurrence_rule_id"),
  indexBaseCategoryId: uuid("index_base_category_id"),
  indexBaseSubcategoryId: uuid("index_base_subcategory_id"),
  lastComputedBaseMinor: bigint("last_computed_base_minor", { mode: "bigint" }),
  lastComputedAt: timestamp("last_computed_at", {
    withTimezone: true,
    mode: "date",
  }),
  createdByUserId: uuid("created_by_user_id")
    .notNull()
    .references(() => users.id),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true, mode: "date" }),
  cancelledByUserId: uuid("cancelled_by_user_id").references(() => users.id),
  cancellationReason: text("cancellation_reason"),
  ignoredAt: timestamp("ignored_at", { withTimezone: true, mode: "date" }),
  ignoredByUserId: uuid("ignored_by_user_id").references(() => users.id),
  ignoredReason: text("ignored_reason"),
  statusBeforeIgnore: text("status_before_ignore"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const transfers = pgTable("transfers", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id),
  sourceContextId: uuid("source_context_id").notNull(),
  targetContextId: uuid("target_context_id").notNull(),
  sourceAccountId: uuid("source_account_id").notNull(),
  targetAccountId: uuid("target_account_id").notNull(),
  sourcePaymentMethodId: uuid("source_payment_method_id"),
  destinationPaymentMethodId: uuid("destination_payment_method_id"),
  sourceAmountMinor: bigint("source_amount_minor", { mode: "bigint" })
    .notNull(),
  sourceCurrencyCode: char("source_currency_code", { length: 3 })
    .notNull()
    .references(() => currencies.code),
  targetAmountMinor: bigint("target_amount_minor", { mode: "bigint" })
    .notNull(),
  targetCurrencyCode: char("target_currency_code", { length: 3 })
    .notNull()
    .references(() => currencies.code),
  appliedExchangeRate: numeric("applied_exchange_rate", {
    precision: 18,
    scale: 8,
  })
    .notNull()
    .default("1"),
  exchangeRateId: uuid("exchange_rate_id").references(() => exchangeRates.id),
  isCustomRate: boolean("is_custom_rate").notNull().default(false),
  transferDate: date("transfer_date", { mode: "string" }).notNull(),
  isIntercontext: boolean("is_intercontext")
    .generatedAlwaysAs((): SQL => sql`source_context_id <> target_context_id`)
    .notNull(),
  description: text("description").notNull(),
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

export const bankReconciliations = pgTable("bank_reconciliations", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  contextId: uuid("context_id").notNull(),
  accountId: uuid("account_id").notNull(),
  referenceDate: date("reference_date", { mode: "string" }).notNull(),
  calculatedBalanceMinor: bigint("calculated_balance_minor", { mode: "bigint" })
    .notNull(),
  reportedBalanceMinor: bigint("reported_balance_minor", { mode: "bigint" })
    .notNull(),
  divergenceMinor: bigint("divergence_minor", { mode: "bigint" }).notNull(),
  impactMode: text("impact_mode").notNull(),
  justification: text("justification").notNull(),
  createdEntryId: uuid("created_entry_id"),
  createdByUserId: uuid("created_by_user_id")
    .notNull()
    .references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const ledgerMovements = pgTable("ledger_movements", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  contextId: uuid("context_id").notNull(),
  accountId: uuid("account_id").notNull(),
  movementType: text("movement_type").notNull(),
  direction: text("direction").notNull(),
  amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
  currencyCode: char("currency_code", { length: 3 })
    .notNull()
    .references(() => currencies.code),
  baseAmountMinor: bigint("base_amount_minor", { mode: "bigint" }).notNull(),
  baseCurrencyCode: char("base_currency_code", { length: 3 })
    .notNull()
    .references(() => currencies.code),
  appliedExchangeRate: numeric("applied_exchange_rate", {
    precision: 18,
    scale: 8,
  })
    .notNull()
    .default("1"),
  movementDate: date("movement_date", { mode: "string" }).notNull(),
  financialEntryId: uuid("financial_entry_id"),
  transferId: uuid("transfer_id"),
  creditCardPaymentId: uuid("credit_card_payment_id"),
  reconciliationId: uuid("reconciliation_id"),
  reversesMovementId: uuid("reverses_movement_id"),
  reversedByMovementId: uuid("reversed_by_movement_id"),
  paymentMethodId: uuid("payment_method_id"),
  description: text("description").notNull(),
  createdByUserId: uuid("created_by_user_id")
    .notNull()
    .references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const entryAttachments = pgTable("entry_attachments", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  financialEntryId: uuid("financial_entry_id").notNull(),
  fileName: text("file_name").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  storageKey: text("storage_key").notNull(),
  uploadedByUserId: uuid("uploaded_by_user_id")
    .notNull()
    .references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

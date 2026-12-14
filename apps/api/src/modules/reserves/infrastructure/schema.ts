import {
  bigint,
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
import { currencies } from "../../currency/infrastructure/schema.ts";
import { users } from "../../identity/infrastructure/schema.ts";

export const financialReserves = pgTable("financial_reserves", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  contextId: uuid("context_id").notNull(),
  linkedAccountId: uuid("linked_account_id"),
  name: text("name").notNull(),
  description: text("description"),
  currencyCode: char("currency_code", { length: 3 })
    .notNull()
    .references(() => currencies.code),
  targetAmountMinor: bigint("target_amount_minor", { mode: "bigint" }),
  targetDate: date("target_date", { mode: "string" }),
  plannedMonthlyContributionMinor: bigint(
    "planned_monthly_contribution_minor",
    { mode: "bigint" },
  ),
  status: text("status").notNull().default("ACTIVE"),
  completedAt: timestamp("completed_at", { withTimezone: true, mode: "date" }),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true, mode: "date" }),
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

export const reserveSchedules = pgTable("reserve_schedules", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  contextId: uuid("context_id").notNull(),
  reserveId: uuid("reserve_id").notNull(),
  plannedAmountMinor: bigint("planned_amount_minor", { mode: "bigint" })
    .notNull(),
  currencyCode: char("currency_code", { length: 3 })
    .notNull()
    .references(() => currencies.code),
  frequency: text("frequency").notNull(),
  customIntervalUnit: text("custom_interval_unit"),
  customIntervalValue: integer("custom_interval_value"),
  nominalDay: smallint("nominal_day").notNull(),
  semiMonthlySecondDay: smallint("semi_monthly_second_day"),
  shortMonthPolicy: text("short_month_policy")
    .notNull()
    .default("LAST_CALENDAR_DAY"),
  weekendPolicy: text("weekend_policy").notNull().default("KEEP"),
  startDate: date("start_date", { mode: "string" }).notNull(),
  endDate: date("end_date", { mode: "string" }),
  suggestedSourceAccountId: uuid("suggested_source_account_id"),
  suggestedSourcePaymentMethodId: uuid("suggested_source_payment_method_id"),
  defaultContributionMode: text("default_contribution_mode")
    .notNull()
    .default("VIRTUAL"),
  status: text("status").notNull().default("ACTIVE"),
  skippedOccurrenceKeys: jsonb("skipped_occurrence_keys")
    .$type<string[]>()
    .notNull()
    .default([]),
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

export const reserveMovements = pgTable("reserve_movements", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  contextId: uuid("context_id").notNull(),
  reserveId: uuid("reserve_id").notNull(),
  movementType: text("movement_type").notNull(),
  direction: text("direction").notNull(),
  amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
  currencyCode: char("currency_code", { length: 3 })
    .notNull()
    .references(() => currencies.code),
  movementDate: date("movement_date", { mode: "string" }).notNull(),
  notes: text("notes"),
  linkedTransferId: uuid("linked_transfer_id"),
  linkedEntryId: uuid("linked_entry_id"),
  linkedLedgerMovementId: uuid("linked_ledger_movement_id"),
  linkedCreditCardPaymentId: uuid("linked_credit_card_payment_id"),
  reserveScheduleId: uuid("reserve_schedule_id"),
  scheduleOccurrenceKey: text("schedule_occurrence_key"),
  appliedExchangeRate: numeric("applied_exchange_rate", {
    precision: 18,
    scale: 8,
  })
    .notNull()
    .default("1"),
  reversesMovementId: uuid("reverses_movement_id"),
  reversedByMovementId: uuid("reversed_by_movement_id"),
  paymentMethodId: uuid("payment_method_id"),
  createdByUserId: uuid("created_by_user_id")
    .notNull()
    .references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

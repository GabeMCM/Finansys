import {
  bigint,
  boolean,
  char,
  date,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { currencies } from "../../currency/infrastructure/schema.ts";
import { users } from "../../identity/infrastructure/schema.ts";

export const recurrenceRules = pgTable("recurrence_rules", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  contextId: uuid("context_id").notNull(),
  description: text("description").notNull(),
  entryKind: text("entry_kind").notNull(),
  accountNature: text("account_nature").notNull(),
  defaultAmountMinor: bigint("default_amount_minor", { mode: "bigint" })
    .notNull(),
  currencyCode: char("currency_code", { length: 3 })
    .notNull()
    .references(() => currencies.code),
  frequency: text("frequency").notNull(),
  customIntervalUnit: text("custom_interval_unit"),
  customIntervalValue: integer("custom_interval_value"),
  nominalDay: smallint("nominal_day"),
  semiMonthlySecondDay: smallint("semi_monthly_second_day"),
  weekday: smallint("weekday"),
  shortMonthPolicy: text("short_month_policy")
    .notNull()
    .default("LAST_CALENDAR_DAY"),
  weekendPolicy: text("weekend_policy").notNull().default("KEEP"),
  startDate: date("start_date", { mode: "string" }).notNull(),
  endDate: date("end_date", { mode: "string" }),
  pausedAt: timestamp("paused_at", { withTimezone: true, mode: "date" }),
  endedAt: date("ended_at", { mode: "string" }),
  expectedAccountId: uuid("expected_account_id"),
  expectedPaymentMethodId: uuid("expected_payment_method_id"),
  categoryId: uuid("category_id"),
  subcategoryId: uuid("subcategory_id"),
  costCenterId: uuid("cost_center_id"),
  notes: text("notes"),
  status: text("status").notNull().default("ACTIVE"),
  amountMode: text("amount_mode").notNull().default("FIXED"),
  indexPercentageBps: integer("index_percentage_bps"),
  indexTargetType: text("index_target_type"),
  indexBaseRecurrenceRuleId: uuid("index_base_recurrence_rule_id"),
  indexBaseCategoryId: uuid("index_base_category_id"),
  indexBaseSubcategoryId: uuid("index_base_subcategory_id"),
  deviationDismissedUntil: date("deviation_dismissed_until", {
    mode: "string",
  }),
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

export const annualCycles = pgTable("annual_cycles", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  contextId: uuid("context_id").notNull(),
  year: integer("year").notNull(),
  startDate: date("start_date", { mode: "string" }).notNull(),
  endDate: date("end_date", { mode: "string" }).notNull(),
  status: text("status").notNull().default("PLANNING"),
  closedAt: timestamp("closed_at", { withTimezone: true, mode: "date" }),
  closedByUserId: uuid("closed_by_user_id").references(() => users.id),
  closureSnapshot: jsonb("closure_snapshot").$type<
    Record<string, unknown> | null
  >(),
  hasPostCloseAdjustments: boolean("has_post_close_adjustments")
    .notNull()
    .default(false),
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

export const financialCommitments = pgTable("financial_commitments", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  contextId: uuid("context_id").notNull(),
  name: text("name").notNull(),
  commitmentType: text("commitment_type").notNull(),
  direction: text("direction").notNull(),
  currencyCode: char("currency_code", { length: 3 })
    .notNull()
    .references(() => currencies.code),
  totalAmountMinor: bigint("total_amount_minor", { mode: "bigint" }).notNull(),
  installmentsCount: integer("installments_count").notNull(),
  defaultInstallmentMinor: bigint("default_installment_minor", {
    mode: "bigint",
  }).notNull(),
  frequency: text("frequency").notNull(),
  customIntervalUnit: text("custom_interval_unit"),
  customIntervalValue: integer("custom_interval_value"),
  nominalDay: smallint("nominal_day").notNull(),
  shortMonthPolicy: text("short_month_policy")
    .notNull()
    .default("LAST_CALENDAR_DAY"),
  weekendPolicy: text("weekend_policy").notNull().default("KEEP"),
  startDate: date("start_date", { mode: "string" }).notNull(),
  endDate: date("end_date", { mode: "string" }).notNull(),
  expectedAccountId: uuid("expected_account_id"),
  expectedPaymentMethodId: uuid("expected_payment_method_id"),
  categoryId: uuid("category_id").notNull(),
  subcategoryId: uuid("subcategory_id"),
  costCenterId: uuid("cost_center_id"),
  scheduleVersion: integer("schedule_version").notNull().default(1),
  status: text("status").notNull().default("ACTIVE"),
  notes: text("notes"),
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

export const annualBudgetItems = pgTable("annual_budget_items", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  contextId: uuid("context_id").notNull(),
  annualCycleId: uuid("annual_cycle_id").notNull(),
  itemKind: text("item_kind").notNull(),
  sourceType: text("source_type").notNull(),
  recurrenceRuleId: uuid("recurrence_rule_id"),
  commitmentId: uuid("commitment_id"),
  reserveId: uuid("reserve_id"),
  categoryId: uuid("category_id"),
  subcategoryId: uuid("subcategory_id"),
  label: text("label").notNull(),
  accountNature: text("account_nature").notNull(),
  currencyCode: char("currency_code", { length: 3 })
    .notNull()
    .references(() => currencies.code),
  previousCycleProjectedMinor: bigint("previous_cycle_projected_minor", {
    mode: "bigint",
  })
    .notNull()
    .default(0n),
  previousCycleRealizedMinor: bigint("previous_cycle_realized_minor", {
    mode: "bigint",
  })
    .notNull()
    .default(0n),
  previousCycleMonthlyAvgMinor: bigint("previous_cycle_monthly_avg_minor", {
    mode: "bigint",
  })
    .notNull()
    .default(0n),
  previousCycleOccurrencesCount: integer("previous_cycle_occurrences_count")
    .notNull()
    .default(0),
  suggestionReasonCode: text("suggestion_reason_code").notNull(),
  suggestionExplanation: text("suggestion_explanation").notNull(),
  adjustmentJustification: text("adjustment_justification"),
  reviewStatus: text("review_status").notNull().default("PENDING_REVIEW"),
  amountMode: text("amount_mode").notNull().default("FIXED"),
  indexPercentageBps: integer("index_percentage_bps"),
  indexTargetType: text("index_target_type"),
  indexBaseRecurrenceRuleId: uuid("index_base_recurrence_rule_id"),
  indexBaseCategoryId: uuid("index_base_category_id"),
  indexBaseSubcategoryId: uuid("index_base_subcategory_id"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const annualBudgetItemMonths = pgTable("annual_budget_item_months", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  budgetItemId: uuid("budget_item_id").notNull(),
  monthNumber: smallint("month_number").notNull(),
  suggestedAmountMinor: bigint("suggested_amount_minor", { mode: "bigint" })
    .notNull()
    .default(0n),
  confirmedAmountMinor: bigint("confirmed_amount_minor", { mode: "bigint" })
    .notNull()
    .default(0n),
});

export const whatIfSimulations = pgTable("what_if_simulations", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  contextId: uuid("context_id").notNull(),
  baseAnnualCycleId: uuid("base_annual_cycle_id").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  status: text("status").notNull().default("DRAFT"),
  promotedAt: timestamp("promoted_at", { withTimezone: true, mode: "date" }),
  promotedByUserId: uuid("promoted_by_user_id").references(() => users.id),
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

export const whatIfAdjustments = pgTable("what_if_adjustments", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  contextId: uuid("context_id").notNull(),
  simulationId: uuid("simulation_id").notNull(),
  adjustmentType: text("adjustment_type").notNull(),
  label: text("label").notNull(),
  entryKind: text("entry_kind"),
  targetRecurrenceRuleId: uuid("target_recurrence_rule_id"),
  targetCategoryId: uuid("target_category_id"),
  amountMinor: bigint("amount_minor", { mode: "bigint" }),
  deltaPercentBps: integer("delta_percent_bps"),
  currencyCode: char("currency_code", { length: 3 })
    .notNull()
    .references(() => currencies.code),
  installmentsCount: integer("installments_count"),
  startYearMonth: text("start_year_month").notNull(),
  endYearMonth: text("end_year_month"),
  payload: jsonb("payload")
    .$type<Record<string, unknown>>()
    .notNull()
    .default({}),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const indexedExpenseDivergences = pgTable(
  "indexed_expense_divergences",
  {
    id: uuid("id").primaryKey(),
    organizationId: uuid("organization_id").notNull(),
    contextId: uuid("context_id").notNull(),
    expenseEntryId: uuid("expense_entry_id").notNull(),
    triggerEntryId: uuid("trigger_entry_id"),
    currencyCode: char("currency_code", { length: 3 })
      .notNull()
      .references(() => currencies.code),
    percentageBps: integer("percentage_bps").notNull(),
    computedBaseMinor: bigint("computed_base_minor", { mode: "bigint" })
      .notNull(),
    paidAmountMinor: bigint("paid_amount_minor", { mode: "bigint" }).notNull(),
    previousPlannedAmountMinor: bigint("previous_planned_amount_minor", {
      mode: "bigint",
    }).notNull(),
    theoreticalAmountMinor: bigint("theoretical_amount_minor", {
      mode: "bigint",
    }).notNull(),
    differenceMinor: bigint("difference_minor", { mode: "bigint" }).notNull(),
    status: text("status").notNull().default("OPEN"),
    complementaryEntryId: uuid("complementary_entry_id"),
    resolutionNotes: text("resolution_notes"),
    resolvedByUserId: uuid("resolved_by_user_id").references(() => users.id),
    resolvedAt: timestamp("resolved_at", { withTimezone: true, mode: "date" }),
    detectedAt: timestamp("detected_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
);

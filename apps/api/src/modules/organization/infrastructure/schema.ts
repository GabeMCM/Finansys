import {
  bigint,
  boolean,
  char,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { currencies } from "../../currency/infrastructure/schema.ts";
import { organizations, users } from "../../identity/infrastructure/schema.ts";

export const financialContexts = pgTable("financial_contexts", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  contextType: text("context_type").notNull(),
  description: text("description"),
  defaultCurrencyCode: char("default_currency_code", { length: 3 })
    .notNull()
    .references(() => currencies.code),
  timezone: text("timezone").notNull().default("America/Sao_Paulo"),
  status: text("status").notNull().default("ACTIVE"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const categories = pgTable("categories", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  contextId: uuid("context_id").notNull(),
  parentId: uuid("parent_id"),
  name: text("name").notNull(),
  nature: text("nature").notNull(),
  dreClassification: text("dre_classification"),
  colorToken: text("color_token"),
  iconName: text("icon_name"),
  sortOrder: integer("sort_order").notNull().default(0),
  systemCode: text("system_code"),
  allowMultipleMonthlyEntries: boolean("allow_multiple_monthly_entries")
    .notNull()
    .default(false),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const costCenters = pgTable("cost_centers", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id").notNull(),
  contextId: uuid("context_id").notNull(),
  name: text("name").notNull(),
  code: text("code"),
  description: text("description"),
  monthlyBudgetLimitMinor: bigint("monthly_budget_limit_minor", {
    mode: "bigint",
  }),
  currencyCode: char("currency_code", { length: 3 })
    .notNull()
    .references(() => currencies.code),
  isActive: boolean("is_active").notNull().default(true),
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

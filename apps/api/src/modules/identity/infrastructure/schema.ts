import {
  boolean,
  char,
  inet,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { currencies } from "../../currency/infrastructure/schema.ts";

export interface InvitationContextGrantRow {
  contextId: string;
  permissions: string[];
}

export const users = pgTable("users", {
  id: uuid("id").primaryKey(),
  email: text("email").notNull(),
  passwordHash: text("password_hash").notNull(),
  fullName: text("full_name").notNull(),
  preferredLocale: text("preferred_locale").notNull().default("pt-BR"),
  preferredTimezone: text("preferred_timezone").notNull().default(
    "America/Sao_Paulo",
  ),
  status: text("status").notNull().default("ACTIVE"),
  mustChangePassword: boolean("must_change_password").notNull().default(false),
  temporaryPasswordExpiresAt: timestamp("temporary_password_expires_at", {
    withTimezone: true,
    mode: "date",
  }),
  temporaryPasswordIssuedByUserId: uuid("temporary_password_issued_by_user_id"),
  temporaryPasswordOrgId: uuid("temporary_password_org_id"),
  emailVerifiedAt: timestamp("email_verified_at", {
    withTimezone: true,
    mode: "date",
  }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  baseCurrencyCode: char("base_currency_code", { length: 3 })
    .notNull()
    .references(() => currencies.code),
  defaultTimezone: text("default_timezone").notNull().default(
    "America/Sao_Paulo",
  ),
  ownerUserId: uuid("owner_user_id")
    .notNull()
    .references(() => users.id),
  committedHorizonMode: text("committed_horizon_mode").notNull().default(
    "END_OF_MONTH",
  ),
  status: text("status").notNull().default("ACTIVE"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const refreshTokens = pgTable("refresh_tokens", {
  id: uuid("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  familyId: uuid("family_id").notNull(),
  activeOrganizationId: uuid("active_organization_id").references(() =>
    organizations.id
  ),
  tokenHash: text("token_hash").notNull().unique(),
  userAgent: text("user_agent"),
  ipAddress: inet("ip_address"),
  expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" })
    .notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true, mode: "date" }),
  replacedById: uuid("replaced_by_id"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: uuid("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  issuedByUserId: uuid("issued_by_user_id").references(() => users.id),
  issuedOrganizationId: uuid("issued_organization_id").references(() =>
    organizations.id
  ),
  issueSource: text("issue_source").notNull().default("ADMIN_LINK"),
  expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" })
    .notNull(),
  usedAt: timestamp("used_at", { withTimezone: true, mode: "date" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const userRecoveryCodes = pgTable("user_recovery_codes", {
  id: uuid("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  batchId: uuid("batch_id").notNull(),
  codeHash: text("code_hash").notNull(),
  usedAt: timestamp("used_at", { withTimezone: true, mode: "date" }),
  revokedAt: timestamp("revoked_at", { withTimezone: true, mode: "date" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const organizationMemberships = pgTable("organization_memberships", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  status: text("status").notNull().default("ACTIVE"),
  invitedByUserId: uuid("invited_by_user_id").references(() => users.id),
  joinedAt: timestamp("joined_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const organizationInvitations = pgTable("organization_invitations", {
  id: uuid("id").primaryKey(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  role: text("role").notNull(),
  contextGrants: jsonb("context_grants")
    .$type<InvitationContextGrantRow[]>()
    .notNull()
    .default([]),
  tokenHash: text("token_hash").notNull().unique(),
  status: text("status").notNull().default("PENDING"),
  invitedByUserId: uuid("invited_by_user_id")
    .notNull()
    .references(() => users.id),
  expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" })
    .notNull(),
  acceptedAt: timestamp("accepted_at", { withTimezone: true, mode: "date" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
    .notNull()
    .defaultNow(),
});

export const membershipContextPermissions = pgTable(
  "membership_context_permissions",
  {
    id: uuid("id").primaryKey(),
    organizationId: uuid("organization_id").notNull(),
    membershipId: uuid("membership_id").notNull(),
    contextId: uuid("context_id").notNull(),
    permissionCode: text("permission_code").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
);

import { z } from "zod";
import { UuidSchema } from "./common/primitives.ts";

export const PERMISSION_CODES = [
  // Organization & Users
  "org:read",
  "org:manage_settings",
  "org:manage_users",
  "audit:read",
  // Contexts & Categories
  "context:read",
  "context:manage",
  "category:read",
  "category:manage",
  // Accounts & Reconciliation
  "account:read",
  "account:write",
  "account:archive",
  "account:reconcile",
  // Entries & Transfers
  "entry:read",
  "entry:create",
  "entry:update",
  "entry:settle",
  "entry:reverse",
  "entry:cancel",
  "entry:ignore",
  "transfer:create",
  "transfer:reverse",
  // Currencies
  "currency:manage_rates",
  // Marco 2 extensibility permissions (RF-004, section 7.2)
  "recurrence:read",
  "recurrence:manage",
  "cycle:read",
  "cycle:manage",
  "cycle:close",
  "cycle:override_closed",
  "reserve:read",
  "reserve:manage",
  "card:read",
  "card:manage",
  "card:purchase",
  "card:pay_invoice",
  "report:read",
  "report:export",
] as const;

export const PermissionCodeSchema = z.enum(PERMISSION_CODES);
export type PermissionCode = z.infer<typeof PermissionCodeSchema>;

export const RoleSchema = z.enum([
  "OWNER",
  "MANAGER",
  "OPERATOR",
  "VIEWER",
  "CUSTOM",
]);
export type Role = z.infer<typeof RoleSchema>;

export const ContextPermissionGrantSchema = z.object({
  contextId: UuidSchema,
  permissions: z.array(PermissionCodeSchema).min(1),
});
export type ContextPermissionGrant = z.infer<
  typeof ContextPermissionGrantSchema
>;

/**
 * Default permission templates per role (section 7.2).
 * OWNER has unrestricted access across all current and future contexts (RF-021).
 */
export const ROLE_PERMISSION_TEMPLATES: Record<
  Exclude<Role, "CUSTOM">,
  readonly PermissionCode[]
> = {
  OWNER: [...PERMISSION_CODES],
  MANAGER: [
    "org:read",
    "audit:read",
    "context:read",
    "context:manage",
    "category:read",
    "category:manage",
    "account:read",
    "account:write",
    "account:archive",
    "account:reconcile",
    "entry:read",
    "entry:create",
    "entry:update",
    "entry:settle",
    "entry:reverse",
    "entry:cancel",
    "entry:ignore",
    "transfer:create",
    "transfer:reverse",
    "currency:manage_rates",
    "recurrence:read",
    "recurrence:manage",
    "cycle:read",
    "cycle:manage",
    "cycle:close",
    "reserve:read",
    "reserve:manage",
    "card:read",
    "card:manage",
    "card:purchase",
    "card:pay_invoice",
    "report:read",
    "report:export",
  ],
  OPERATOR: [
    "org:read",
    "context:read",
    "category:read",
    "account:read",
    "entry:read",
    "entry:create",
    "entry:update",
    "entry:settle",
    "entry:ignore",
    "transfer:create",
    "recurrence:read",
    "cycle:read",
    "reserve:read",
    "card:read",
    "card:purchase",
    "report:read",
  ],
  VIEWER: [
    "org:read",
    "audit:read",
    "context:read",
    "category:read",
    "account:read",
    "entry:read",
    "recurrence:read",
    "cycle:read",
    "reserve:read",
    "card:read",
    "report:read",
    "report:export",
  ],
};

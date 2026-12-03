import type { PermissionCode, Role } from "@finance/contracts";
import { and, eq } from "drizzle-orm";
import {
  membershipContextPermissions,
  organizationMemberships,
} from "../../modules/identity/infrastructure/schema.ts";
import { ForbiddenError } from "../domain/errors.ts";
import type { TenantTransaction } from "./unit-of-work.ts";

export interface SecurityContext {
  readonly userId: string;
  readonly organizationId: string;
  readonly membershipId: string;
  readonly role: Role;
}

const ORG_LEVEL_PERMISSIONS_BY_ROLE: Record<
  Exclude<Role, "CUSTOM">,
  readonly PermissionCode[]
> = {
  OWNER: [
    "org:read",
    "org:manage_settings",
    "org:manage_users",
    "audit:read",
    "currency:manage_rates",
    "context:manage",
    "context:read",
  ],
  MANAGER: [
    "org:read",
    "audit:read",
    "currency:manage_rates",
    "context:read",
    "context:manage",
  ],
  OPERATOR: ["org:read", "context:read"],
  VIEWER: ["org:read", "audit:read", "context:read"],
};

/**
 * Enforces active organization membership, role privileges, and granular
 * context-scoped permissions inside an active RLS transaction (RF-004, RF-021).
 */
export class AuthorizationService {
  async loadSecurityContext(tx: TenantTransaction): Promise<SecurityContext> {
    const rows = await tx.db
      .select({
        id: organizationMemberships.id,
        role: organizationMemberships.role,
        status: organizationMemberships.status,
      })
      .from(organizationMemberships)
      .where(
        and(
          eq(organizationMemberships.organizationId, tx.organizationId),
          eq(organizationMemberships.userId, tx.userId),
        ),
      )
      .limit(1);

    const membership = rows[0];
    if (!membership || membership.status !== "ACTIVE") {
      throw new ForbiddenError(
        "Seu vínculo com esta organização não está ativo.",
      );
    }

    return {
      userId: tx.userId,
      organizationId: tx.organizationId,
      membershipId: membership.id,
      role: membership.role as Role,
    };
  }

  async requireOrgPermission(
    tx: TenantTransaction,
    permission: PermissionCode,
  ): Promise<SecurityContext> {
    const sec = await this.loadSecurityContext(tx);
    if (sec.role === "OWNER") {
      return sec;
    }

    if (sec.role !== "CUSTOM") {
      const allowed = ORG_LEVEL_PERMISSIONS_BY_ROLE[sec.role];
      if (allowed.includes(permission)) {
        return sec;
      }
    }

    // For CUSTOM (or permissions not granted by role template), check if granted in at least one context
    const grants = await tx.db
      .select({ id: membershipContextPermissions.id })
      .from(membershipContextPermissions)
      .where(
        and(
          eq(membershipContextPermissions.organizationId, tx.organizationId),
          eq(membershipContextPermissions.membershipId, sec.membershipId),
          eq(membershipContextPermissions.permissionCode, permission),
        ),
      )
      .limit(1);

    if (grants.length === 0) {
      throw new ForbiddenError(`Permissão necessária ausente: ${permission}.`);
    }
    return sec;
  }

  async requireContextPermission(
    tx: TenantTransaction,
    contextId: string,
    permission: PermissionCode,
  ): Promise<SecurityContext> {
    const sec = await this.loadSecurityContext(tx);
    if (sec.role === "OWNER") {
      // RF-021: OWNER has unrestricted access across all contexts in the organization
      return sec;
    }

    const grants = await tx.db
      .select({ id: membershipContextPermissions.id })
      .from(membershipContextPermissions)
      .where(
        and(
          eq(membershipContextPermissions.organizationId, tx.organizationId),
          eq(membershipContextPermissions.membershipId, sec.membershipId),
          eq(membershipContextPermissions.contextId, contextId),
          eq(membershipContextPermissions.permissionCode, permission),
        ),
      )
      .limit(1);

    if (grants.length === 0) {
      throw new ForbiddenError(
        `Você não possui a permissão "${permission}" neste contexto financeiro.`,
      );
    }

    return sec;
  }

  async listAuthorizedContextIds(
    tx: TenantTransaction,
    permission: PermissionCode,
  ): Promise<{ isOwner: boolean; contextIds: string[] }> {
    const sec = await this.loadSecurityContext(tx);
    if (sec.role === "OWNER") {
      return { isOwner: true, contextIds: [] };
    }

    const rows = await tx.db
      .select({ contextId: membershipContextPermissions.contextId })
      .from(membershipContextPermissions)
      .where(
        and(
          eq(membershipContextPermissions.organizationId, tx.organizationId),
          eq(membershipContextPermissions.membershipId, sec.membershipId),
          eq(membershipContextPermissions.permissionCode, permission),
        ),
      );

    return {
      isOwner: false,
      contextIds: rows.map((r) => r.contextId),
    };
  }
}

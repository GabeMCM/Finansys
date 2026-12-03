import { UuidSchema } from "@finance/contracts";
import type { MiddlewareHandler } from "hono";
import type { AuditService } from "../../modules/audit/application/audit-service.ts";
import type { JwtTokenService } from "../../modules/identity/infrastructure/jwt-service.ts";
import { AuthenticationError, TenantMismatchError } from "../domain/errors.ts";
import type { AppEnv } from "./types.ts";

/**
 * Verifies Bearer JWT and validates optional X-Organization-Id header against JWT org_id.
 * Any tenant header mismatch is logged as CROSS_TENANT_ACCESS_ATTEMPT and rejected with 403.
 */
export function createAuthMiddleware(
  jwtService: JwtTokenService,
  auditService: AuditService,
): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const authHeader = c.req.header("authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new AuthenticationError("Token de autenticação Bearer ausente.");
    }

    const token = authHeader.slice("Bearer ".length).trim();
    if (!token) {
      throw new AuthenticationError("Token de autenticação inválido.");
    }

    const payload = await jwtService.verifyAccessToken(token);

    const orgHeader = c.req.header("x-organization-id")?.trim();
    if (orgHeader) {
      const parsedHeader = UuidSchema.safeParse(orgHeader);
      if (
        !parsedHeader.success || parsedHeader.data !== payload.organizationId
      ) {
        await auditService.recordSecurityEvent({
          organizationId: payload.organizationId,
          actorUserId: payload.userId,
          action: "CROSS_TENANT_ACCESS_ATTEMPT",
          entityType: "organization",
          entityId: orgHeader,
          metadata: {
            tokenOrganizationId: payload.organizationId,
            headerOrganizationId: orgHeader,
            method: c.req.method,
            path: c.req.path,
            requestId: c.get("requestId"),
          },
        });
        throw new TenantMismatchError();
      }
    }

    c.set("auth", payload);
    await next();
  };
}

export function requireAuth(
  c: { get(key: "auth"): AppEnv["Variables"]["auth"] },
) {
  const auth = c.get("auth");
  if (!auth) {
    throw new AuthenticationError("Usuário não autenticado.");
  }
  return auth;
}

import {
  AcceptInvitationRequestSchema,
  CreateInvitationRequestSchema,
  DirectCreateMemberRequestSchema,
  UpdateMemberPermissionsRequestSchema,
  UpdateMemberStatusRequestSchema,
  UpdateOrganizationRequestSchema,
} from "@finance/contracts";
import { Hono, type MiddlewareHandler } from "hono";
import type { AppConfig } from "../../../../config/env.ts";
import { requireAuth } from "../../../../shared/http/auth-middleware.ts";
import { jsonSuccess } from "../../../../shared/http/envelope.ts";
import { createRateLimiter } from "../../../../shared/http/rate-limit.ts";
import type { AppEnv } from "../../../../shared/http/types.ts";
import {
  parseJsonBody,
  parseUuidParam,
} from "../../../../shared/http/validate.ts";
import type { OrganizationAdminService } from "../../application/org-admin-service.ts";
import type { JwtTokenService } from "../../infrastructure/jwt-service.ts";

export function createOrgAdminRoutes(
  adminService: OrganizationAdminService,
  authMiddleware: MiddlewareHandler<AppEnv>,
  jwtService: JwtTokenService,
  config: AppConfig,
): Hono<AppEnv> {
  const router = new Hono<AppEnv>();
  const rateLimitEnabled = config.APP_ENV !== "test" ||
    config.ENABLE_RATE_LIMIT_IN_TEST;

  const strictRateLimit = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 20,
    enabled: rateLimitEnabled,
    trustedProxyRanges: config.trustedProxyRanges,
  });

  router.get("/organizations/current", authMiddleware, async (c) => {
    const auth = requireAuth(c);
    const org = await adminService.getCurrentOrganization(
      auth.organizationId,
      auth.userId,
    );
    return jsonSuccess(c, org);
  });

  router.patch("/organizations/current", authMiddleware, async (c) => {
    const auth = requireAuth(c);
    const body = await parseJsonBody(c, UpdateOrganizationRequestSchema);
    const updated = await adminService.updateCurrentOrganization(
      auth.organizationId,
      auth.userId,
      body,
    );
    return jsonSuccess(c, updated);
  });

  router.get("/organizations/current/members", authMiddleware, async (c) => {
    const auth = requireAuth(c);
    const members = await adminService.listMembers(
      auth.organizationId,
      auth.userId,
    );
    return jsonSuccess(c, members);
  });

  router.post(
    "/organizations/current/members/direct",
    authMiddleware,
    strictRateLimit,
    async (c) => {
      const auth = requireAuth(c);
      const body = await parseJsonBody(c, DirectCreateMemberRequestSchema);
      const result = await adminService.createDirectMember(
        auth.organizationId,
        auth.userId,
        body,
      );
      return jsonSuccess(c, result, 201);
    },
  );

  router.post(
    "/organizations/current/members/:membershipId/password-reset-link",
    authMiddleware,
    strictRateLimit,
    async (c) => {
      const auth = requireAuth(c);
      const membershipId = parseUuidParam(c, "membershipId");
      const result = await adminService.issueMemberResetLink(
        auth.organizationId,
        auth.userId,
        membershipId,
      );
      return jsonSuccess(c, result, 201);
    },
  );

  router.post(
    "/organizations/current/invitations",
    authMiddleware,
    async (c) => {
      const auth = requireAuth(c);
      const body = await parseJsonBody(c, CreateInvitationRequestSchema);
      const created = await adminService.createInvitation(
        auth.organizationId,
        auth.userId,
        body,
      );
      return jsonSuccess(c, created, 201);
    },
  );

  router.get(
    "/organizations/current/invitations",
    authMiddleware,
    async (c) => {
      const auth = requireAuth(c);
      const items = await adminService.listInvitations(
        auth.organizationId,
        auth.userId,
      );
      return jsonSuccess(c, items);
    },
  );

  router.delete(
    "/organizations/current/invitations/:id",
    authMiddleware,
    async (c) => {
      const auth = requireAuth(c);
      const id = parseUuidParam(c, "id");
      await adminService.revokeInvitation(auth.organizationId, auth.userId, id);
      return c.body(null, 204);
    },
  );

  // Public or optionally authenticated invitation acceptance
  router.post("/invitations/:token/accept", strictRateLimit, async (c) => {
    const token = c.req.param("token");
    const body = await parseJsonBody(c, AcceptInvitationRequestSchema);

    let authenticatedUserId: string | undefined;
    const authHeader = c.req.header("authorization");
    if (authHeader?.startsWith("Bearer ")) {
      const payload = await jwtService.verifyAccessToken(
        authHeader.slice("Bearer ".length).trim(),
      );
      authenticatedUserId = payload.userId;
    }

    const accepted = await adminService.acceptInvitation(
      token,
      body,
      authenticatedUserId,
    );
    return jsonSuccess(c, accepted, 200);
  });

  router.put(
    "/organizations/current/members/:membershipId/permissions",
    authMiddleware,
    async (c) => {
      const auth = requireAuth(c);
      const membershipId = parseUuidParam(c, "membershipId");
      const body = await parseJsonBody(c, UpdateMemberPermissionsRequestSchema);
      await adminService.updateMemberPermissions(
        auth.organizationId,
        auth.userId,
        membershipId,
        body,
      );
      return jsonSuccess(c, { updated: true });
    },
  );

  router.patch(
    "/organizations/current/members/:membershipId/status",
    authMiddleware,
    async (c) => {
      const auth = requireAuth(c);
      const membershipId = parseUuidParam(c, "membershipId");
      const body = await parseJsonBody(c, UpdateMemberStatusRequestSchema);
      await adminService.updateMemberStatus(
        auth.organizationId,
        auth.userId,
        membershipId,
        body,
      );
      return jsonSuccess(c, { updated: true });
    },
  );

  return router;
}

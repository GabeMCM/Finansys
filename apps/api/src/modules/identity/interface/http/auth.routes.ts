import {
  ChangePasswordRequestSchema,
  CompleteFirstAccessPasswordRequestSchema,
  LoginRequestSchema,
  LogoutRequestSchema,
  RedeemRecoveryCodeRequestSchema,
  RegenerateRecoveryCodesRequestSchema,
  RegisterRequestSchema,
  ResetPasswordRequestSchema,
  SwitchOrganizationRequestSchema,
} from "@finance/contracts";
import { Hono, type MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppConfig } from "../../../../config/env.ts";
import {
  AuthenticationError,
  ForbiddenError,
} from "../../../../shared/domain/errors.ts";
import { requireAuth } from "../../../../shared/http/auth-middleware.ts";
import { resolveClientIp } from "../../../../shared/http/client-ip.ts";
import { jsonSuccess } from "../../../../shared/http/envelope.ts";
import {
  createRateLimiter,
  extractNormalizedEmailFromBody,
} from "../../../../shared/http/rate-limit.ts";
import type { AppEnv } from "../../../../shared/http/types.ts";
import { parseJsonBody } from "../../../../shared/http/validate.ts";
import type { AuthService } from "../../application/auth-service.ts";
import type { JwtTokenService } from "../../infrastructure/jwt-service.ts";
import { REFRESH_TOKEN_TTL_DAYS } from "../../infrastructure/refresh-token-utils.ts";

const REFRESH_COOKIE_NAME = "refresh_token";
const REFRESH_COOKIE_PATH = "/api/v1/auth";

export function createAuthRoutes(
  authService: AuthService,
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

  const loginRateLimit = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 20,
    enabled: rateLimitEnabled,
    trustedProxyRanges: config.trustedProxyRanges,
    secondaryBuckets: [
      {
        windowMs: 5 * 60_000,
        maxRequests: 15,
        extractKey: async (c, ip) => {
          const email = await extractNormalizedEmailFromBody(c);
          return email ? `${ip}:${email}` : null;
        },
      },
    ],
  });

  const recoveryRateLimit = createRateLimiter({
    windowMs: 15 * 60_000,
    maxRequests: 5,
    enabled: rateLimitEnabled,
    trustedProxyRanges: config.trustedProxyRanges,
    secondaryBuckets: [
      {
        windowMs: 15 * 60_000,
        maxRequests: 5,
        extractKey: async (c) => await extractNormalizedEmailFromBody(c),
      },
    ],
    message:
      "Limite de tentativas de código de recuperação atingido. Aguarde 15 minutos antes de tentar novamente.",
  });

  const setRefreshCookie = (
    c: Parameters<typeof setCookie>[0],
    token: string,
  ) => {
    setCookie(c, REFRESH_COOKIE_NAME, token, {
      httpOnly: true,
      secure: config.COOKIE_SECURE,
      sameSite: "Lax",
      path: REFRESH_COOKIE_PATH,
      maxAge: REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60,
    });
  };

  router.post("/auth/register", strictRateLimit, async (c) => {
    const body = await parseJsonBody(c, RegisterRequestSchema);
    const result = await authService.register(body, {
      userAgent: c.req.header("user-agent"),
      ipAddress: resolveClientIp(c, config.trustedProxyRanges),
    });
    if (result.refreshToken) {
      setRefreshCookie(c, result.refreshToken);
    }
    return jsonSuccess(c, result.response, 201);
  });

  router.post("/auth/login", loginRateLimit, async (c) => {
    const body = await parseJsonBody(c, LoginRequestSchema);
    const result = await authService.login(body, {
      userAgent: c.req.header("user-agent"),
      ipAddress: resolveClientIp(c, config.trustedProxyRanges),
    });
    if (result.refreshToken) {
      setRefreshCookie(c, result.refreshToken);
    }
    return jsonSuccess(c, result.response, 200);
  });

  router.post(
    "/auth/first-access/change-password",
    strictRateLimit,
    async (c) => {
      const body = await parseJsonBody(
        c,
        CompleteFirstAccessPasswordRequestSchema,
      );
      const authHeader = c.req.header("authorization");
      const bearerToken = authHeader?.startsWith("Bearer ")
        ? authHeader.slice("Bearer ".length).trim()
        : undefined;
      const challengeToken = bearerToken || body.challengeToken;
      if (!challengeToken) {
        throw new AuthenticationError(
          "Token de desafio de primeiro acesso ausente.",
        );
      }

      const result = await authService.completeFirstAccessPasswordChange(
        challengeToken,
        body.newPassword,
        {
          userAgent: c.req.header("user-agent"),
          ipAddress: resolveClientIp(c, config.trustedProxyRanges),
        },
      );
      if (result.refreshToken) {
        setRefreshCookie(c, result.refreshToken);
      }
      return jsonSuccess(c, result.response, 200);
    },
  );

  router.post("/auth/refresh", strictRateLimit, async (c) => {
    const originHeader = c.req.header("origin")?.trim().replace(/\/+$/, "");
    if (
      originHeader &&
      !config.allowedOrigins.includes("*") &&
      !config.allowedOrigins.includes(originHeader)
    ) {
      throw new ForbiddenError(
        "Origem da requisição não autorizada para renovação de sessão.",
      );
    }

    const rawCookie = getCookie(c, REFRESH_COOKIE_NAME);
    const result = await authService.refresh(rawCookie, {
      userAgent: c.req.header("user-agent"),
      ipAddress: resolveClientIp(c, config.trustedProxyRanges),
    });
    if (result.refreshToken) {
      setRefreshCookie(c, result.refreshToken);
    }
    return jsonSuccess(c, result.response, 200);
  });

  router.post("/auth/logout", async (c) => {
    const rawCookie = getCookie(c, REFRESH_COOKIE_NAME);
    let allSessions = false;
    try {
      const parsed = await parseJsonBody(c, LogoutRequestSchema);
      allSessions = parsed.allSessions;
    } catch {
      allSessions = false;
    }

    let userId: string | undefined = c.get("auth")?.userId;
    if (!userId) {
      const authHeader = c.req.header("authorization");
      if (authHeader?.startsWith("Bearer ")) {
        const token = authHeader.slice("Bearer ".length).trim();
        if (token) {
          try {
            const payload = await jwtService.verifyAccessToken(token);
            userId = payload.userId;
          } catch {
            // Token expired/invalid on logout is tolerated; cookie lookup handles revocation
          }
        }
      }
    }

    await authService.logout(rawCookie, userId, allSessions);
    deleteCookie(c, REFRESH_COOKIE_NAME, { path: REFRESH_COOKIE_PATH });
    return c.body(null, 204);
  });

  router.post("/auth/switch-organization", authMiddleware, async (c) => {
    const auth = requireAuth(c);
    const body = await parseJsonBody(c, SwitchOrganizationRequestSchema);
    const rawCookie = getCookie(c, REFRESH_COOKIE_NAME);
    const result = await authService.switchOrganization(
      auth.userId,
      auth.organizationId,
      body.organizationId,
      rawCookie,
    );
    return jsonSuccess(c, result, 200);
  });

  router.post("/auth/password/change", authMiddleware, async (c) => {
    const auth = requireAuth(c);
    const body = await parseJsonBody(c, ChangePasswordRequestSchema);
    await authService.changePassword(auth.userId, auth.organizationId, body);
    deleteCookie(c, REFRESH_COOKIE_NAME, { path: REFRESH_COOKIE_PATH });
    return c.body(null, 204);
  });

  router.post("/auth/password/reset", strictRateLimit, async (c) => {
    const body = await parseJsonBody(c, ResetPasswordRequestSchema);
    await authService.resetPassword(body.token, body.newPassword);
    return c.body(null, 204);
  });

  router.get("/auth/recovery-codes/status", authMiddleware, async (c) => {
    const auth = requireAuth(c);
    const status = await authService.getRecoveryCodesStatus(auth.userId);
    return jsonSuccess(c, status, 200);
  });

  router.post(
    "/auth/recovery-codes/regenerate",
    authMiddleware,
    strictRateLimit,
    async (c) => {
      const auth = requireAuth(c);
      const body = await parseJsonBody(c, RegenerateRecoveryCodesRequestSchema);
      const batch = await authService.regenerateRecoveryCodes(
        auth.organizationId,
        auth.userId,
        body.currentPassword,
      );
      return jsonSuccess(c, batch, 200);
    },
  );

  router.post("/auth/recovery-codes/redeem", recoveryRateLimit, async (c) => {
    const body = await parseJsonBody(c, RedeemRecoveryCodeRequestSchema);
    await authService.redeemRecoveryCode(body);
    return c.body(null, 204);
  });

  router.get("/auth/me", authMiddleware, async (c) => {
    const auth = requireAuth(c);
    const me = await authService.getMe(auth.organizationId, auth.userId);
    return jsonSuccess(c, me);
  });

  return router;
}

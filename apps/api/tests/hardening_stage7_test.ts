import { assert, assertEquals, assertExists, assertThrows } from "@std/assert";
import type { Hono } from "hono";
import { createApp } from "../src/app.ts";
import { issueEmergencyLocalResetLink } from "../src/cli/emergency-reset.ts";
import { loadConfig } from "../src/config/env.ts";
import { tryRunWithAdvisoryLock } from "../src/shared/db/advisory-lock.ts";
import {
  createDbConnection,
  type DbConnection,
} from "../src/shared/db/client.ts";
import { FixedClock } from "../src/shared/domain/clock.ts";
import {
  isValidInetIp,
  normalizeInetForDb,
} from "../src/shared/http/client-ip.ts";
import type { AppEnv } from "../src/shared/http/types.ts";
import { startEphemeralPostgres } from "./pg_test_harness.ts";

interface ApiCallOptions {
  method?: string;
  token?: string;
  orgId?: string;
  cookie?: string;
  headers?: Record<string, string>;
  body?: unknown;
  rawBody?: string;
  remoteAddr?: string;
}

async function callApi(
  app: Hono<AppEnv>,
  path: string,
  opts: ApiCallOptions = {},
): Promise<{
  status: number;
  headers: Headers;
  setCookie: string | null;
  text: string;
  json: Record<string, unknown>;
}> {
  const headers = new Headers(opts.headers);
  if (opts.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (opts.token) {
    headers.set("Authorization", `Bearer ${opts.token}`);
  }
  if (opts.orgId) {
    headers.set("X-Organization-Id", opts.orgId);
  }
  if (opts.cookie) {
    headers.set("Cookie", opts.cookie);
  }

  const req = new Request(`http://localhost${path}`, {
    method: opts.method ?? "GET",
    headers,
    body: opts.rawBody ??
      (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  });

  const res = await app.fetch(req, { remoteAddr: opts.remoteAddr });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  if (
    text &&
    (res.headers.get("content-type")?.includes("application/json") ?? false)
  ) {
    json = JSON.parse(text) as Record<string, unknown>;
  }
  return {
    status: res.status,
    headers: res.headers,
    setCookie: res.headers.get("set-cookie"),
    text,
    json,
  };
}

function extractRefreshCookie(setCookie: string | null): string {
  assertExists(setCookie, "Expected Set-Cookie header with refresh_token");
  return setCookie.split(";")[0];
}

Deno.test("TASK-006 Config & IP Validation: production fail-fast and strict INET IPv4/IPv6 parser", () => {
  // 1. Rejects default dev password in production
  assertThrows(() =>
    loadConfig({
      APP_ENV: "production",
      DATABASE_URL:
        "postgres://finance_app:finance_app_dev_password@db:5432/controle_financeiro",
      JWT_SECRET: "a-very-strong-random-production-secret-32chars!",
      CORS_ORIGIN: "https://app.gamass.com.br",
      COOKIE_SECURE: "true",
    })
  );

  // 2. Rejects dev JWT secret in production
  assertThrows(() =>
    loadConfig({
      APP_ENV: "production",
      DATABASE_URL:
        "postgres://finance_app:SuperStrongProdPass_2026!@db:5432/controle_financeiro",
      JWT_SECRET: "dev-only-jwt-secret-please-override-in-production-32bytes",
      CORS_ORIGIN: "https://app.gamass.com.br",
      COOKIE_SECURE: "true",
    })
  );

  // 3. Rejects COOKIE_SECURE=false, '*' and 'http://' in CORS_ORIGIN in production
  assertThrows(() =>
    loadConfig({
      APP_ENV: "production",
      DATABASE_URL:
        "postgres://finance_app:SuperStrongProdPass_2026!@db:5432/controle_financeiro",
      JWT_SECRET: "X9kL2pQ8mR5vT1wZ4yB7cN0jH3fD6sA9",
      CORS_ORIGIN: "*",
      COOKIE_SECURE: "true",
    })
  );
  assertThrows(() =>
    loadConfig({
      APP_ENV: "production",
      DATABASE_URL:
        "postgres://finance_app:SuperStrongProdPass_2026!@db:5432/controle_financeiro",
      JWT_SECRET: "X9kL2pQ8mR5vT1wZ4yB7cN0jH3fD6sA9",
      CORS_ORIGIN: "http://app.gamass.com.br",
      COOKIE_SECURE: "true",
    })
  );

  // 4. Accepts hardened multi-origin HTTPS config for .gamass.com.br
  const prodCfg = loadConfig({
    APP_ENV: "production",
    DATABASE_URL:
      "postgres://finance_app:SuperStrongProdPass_2026!@postgres:5432/controle_financeiro",
    JWT_SECRET: "X9kL2pQ8mR5vT1wZ4yB7cN0jH3fD6sA9",
    CORS_ORIGIN: "https://app.gamass.com.br, https://financeiro.gamass.com.br/",
    COOKIE_SECURE: "true",
    TRUSTED_PROXY_IPS: "172.28.0.0/24",
  });
  assertEquals(prodCfg.allowedOrigins, [
    "https://app.gamass.com.br",
    "https://financeiro.gamass.com.br",
  ]);
  assertEquals(prodCfg.trustedProxyRanges, ["172.28.0.0/24"]);

  // 5. Strict INET IPv4/IPv6 validation
  assertEquals(isValidInetIp("203.0.113.10"), true);
  assertEquals(isValidInetIp("2001:db8::1"), true);
  assertEquals(isValidInetIp("999.0.0.1"), false);
  assertEquals(isValidInetIp("203.0.113.10:443"), false);
  assertEquals(normalizeInetForDb("invalid-ip"), null);
});

Deno.test({
  name:
    "TASK-006 Stage 7 Hardening Integration Suite (No-Email 3-Layer Recovery, First Access, Concurrency FOR UPDATE, Rate Limit/Proxy/INET, BodyLimit, No 1:1 FX, Advisory Lock)",
  sanitizeOps: false,
  sanitizeResources: false,
  async fn(t) {
    const pg = await startEphemeralPostgres();
    const storageDir = await Deno.makeTempDir({ prefix: "cf_stage7_test_" });

    let appDb: DbConnection | undefined;
    let adminDb: DbConnection | undefined;

    try {
      const config = loadConfig({
        APP_ENV: "test",
        DATABASE_URL: pg.appUrl,
        ADMIN_DATABASE_URL: pg.adminUrl,
        JWT_SECRET: "stage7-hardening-integration-secret-32chars!",
        CORS_ORIGIN:
          "https://app.gamass.com.br,https://financeiro.gamass.com.br",
        COOKIE_SECURE: "false",
        STORAGE_DIR: storageDir,
        TRUSTED_PROXY_IPS: "172.28.0.0/24",
      });

      appDb = createDbConnection(pg.appUrl, { max: 8 });
      adminDb = createDbConnection(pg.adminUrl, { max: 4 });
      const clock = new FixedClock("2026-11-15T12:00:00Z");

      const { app } = createApp({ db: appDb, config, clock });

      let anaToken = "";
      let anaCookie = "";
      let anaOrgId = "";
      let anaContextId = "";
      let anaRecoveryCodes: string[] = [];
      const memberDirectEmail = "diego.direto@alfa.test";
      let memberMembershipId = "";

      await t.step(
        "1. Legacy /auth/password/forgot removed; Register issues 6 personal recovery codes",
        async () => {
          const forgotRes = await callApi(app, "/api/v1/auth/password/forgot", {
            method: "POST",
            body: { email: "anyone@alfa.test" },
          });
          assertEquals(forgotRes.status, 404);

          const regAna = await callApi(app, "/api/v1/auth/register", {
            method: "POST",
            remoteAddr: "172.28.0.10",
            headers: { "X-Forwarded-For": "198.51.100.77, 172.28.0.10" },
            body: {
              fullName: "Ana Sócia",
              email: "ana.stage7@alfa.test",
              password: "StrongPassword!123",
              organizationName: "Alfa Stage 7",
              baseCurrencyCode: "BRL",
            },
          });
          assertEquals(regAna.status, 201);
          // Secure headers check
          assertEquals(
            regAna.headers.get("x-content-type-options"),
            "nosniff",
          );
          assertEquals(regAna.headers.get("x-frame-options"), "DENY");

          const data = regAna.json.data as Record<string, unknown>;
          anaToken = data.accessToken as string;
          anaCookie = extractRefreshCookie(regAna.setCookie);
          anaOrgId = (data.activeOrganization as Record<string, string>).id;
          anaRecoveryCodes = data.recoveryCodes as string[];
          assertEquals(anaRecoveryCodes.length, 6);
          for (const c of anaRecoveryCodes) {
            assert(
              /^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/.test(c),
            );
          }

          // Verify real client IP (198.51.100.77) resolved behind trusted proxy 172.28.0.10
          const rtRows = await adminDb!.sql<{ ip_address: string | null }[]>`
            SELECT ip_address::text FROM refresh_tokens LIMIT 1
          `;
          assertEquals(rtRows[0]?.ip_address, "198.51.100.77/32");

          const ctxRes = await callApi(app, "/api/v1/contexts", {
            token: anaToken,
            orgId: anaOrgId,
          });
          anaContextId =
            (ctxRes.json.data as Array<Record<string, string>>)[0].id;
        },
      );

      await t.step(
        "2. Direct Member Creation with temporary password, challengeToken isolation & Multi-Tenant safety",
        async () => {
          const directRes = await callApi(
            app,
            "/api/v1/organizations/current/members/direct",
            {
              method: "POST",
              token: anaToken,
              orgId: anaOrgId,
              body: {
                fullName: "Diego Direto",
                email: memberDirectEmail,
                role: "OPERATOR",
                contextGrants: [
                  {
                    contextId: anaContextId,
                    permissions: ["context:read", "account:read", "entry:read"],
                  },
                ],
              },
            },
          );
          assertEquals(directRes.status, 201);
          const directData = directRes.json.data as Record<string, unknown>;
          assertEquals(directData.mode, "DIRECT_CREATED");
          const tempPass = directData.temporaryPassword as string;
          assertExists(tempPass);
          assert(tempPass.length >= 16);
          memberMembershipId = (directData.member as Record<string, string>)
            .membershipId;

          // Audit log MUST NOT contain raw temporaryPassword
          const auditRows = await adminDb!.sql<
            { after_state: Record<string, unknown> }[]
          >`
            SELECT after_state FROM audit_logs
            WHERE organization_id = ${anaOrgId}::uuid
              AND action = 'MEMBER_DIRECT_CREATED'
          `;
          assertEquals(auditRows.length, 1);
          assert(!JSON.stringify(auditRows[0]).includes(tempPass));

          // Login with temporary password returns FirstAccessChallengeResponse without refresh cookie
          const firstLogin = await callApi(app, "/api/v1/auth/login", {
            method: "POST",
            body: { email: memberDirectEmail, password: tempPass },
          });
          assertEquals(firstLogin.status, 200);
          assertEquals(firstLogin.setCookie, null);
          const challengeData = firstLogin.json.data as Record<string, unknown>;
          assertEquals(challengeData.requiresPasswordChange, true);
          const challengeToken = challengeData.challengeToken as string;
          assertExists(challengeToken);

          // Financial routes MUST reject challengeToken with 403 PASSWORD_CHANGE_REQUIRED
          const blockedCtx = await callApi(app, "/api/v1/contexts", {
            token: challengeToken,
          });
          assertEquals(blockedCtx.status, 403);
          assertEquals(
            (blockedCtx.json.error as Record<string, string>).code,
            "PASSWORD_CHANGE_REQUIRED",
          );

          // Same password as temporary is rejected (422)
          const samePassRes = await callApi(
            app,
            "/api/v1/auth/first-access/change-password",
            {
              method: "POST",
              token: challengeToken,
              body: { newPassword: tempPass },
            },
          );
          assertEquals(samePassRes.status, 422);

          // Setting definitive password unlocks full session + 6 recovery codes
          const completeRes = await callApi(
            app,
            "/api/v1/auth/first-access/change-password",
            {
              method: "POST",
              token: challengeToken,
              body: { newPassword: "DiegoDefinitive!2026" },
            },
          );
          assertEquals(completeRes.status, 200);
          assertExists(completeRes.setCookie);
          const compData = completeRes.json.data as Record<string, unknown>;
          const diegoToken = compData.accessToken as string;
          assertEquals((compData.recoveryCodes as string[]).length, 6);

          const allowedCtx = await callApi(app, "/api/v1/contexts", {
            token: diegoToken,
          });
          assertEquals(allowedCtx.status, 200);

          // Multi-tenant safety: create Org Beta (Bruno) and try direct-creating Ana inside Beta -> MUST issue invitation link, NEVER alter Ana's password!
          const regBeta = await callApi(app, "/api/v1/auth/register", {
            method: "POST",
            body: {
              fullName: "Bruno Beta",
              email: "bruno.stage7@beta.test",
              password: "BetaPassword!123",
              organizationName: "Beta Stage 7",
              baseCurrencyCode: "BRL",
            },
          });
          assertEquals(regBeta.status, 201);
          const brunoData = regBeta.json.data as Record<string, unknown>;
          const brunoToken = brunoData.accessToken as string;
          const betaOrgId =
            (brunoData.activeOrganization as Record<string, string>).id;

          const betaCtxRes = await callApi(app, "/api/v1/contexts", {
            token: brunoToken,
            orgId: betaOrgId,
          });
          const betaContextId =
            (betaCtxRes.json.data as Array<Record<string, string>>)[0].id;

          const directExistingInOtherOrg = await callApi(
            app,
            "/api/v1/organizations/current/members/direct",
            {
              method: "POST",
              token: brunoToken,
              orgId: betaOrgId,
              body: {
                fullName: "Ana Sócia",
                email: "ana.stage7@alfa.test",
                role: "VIEWER",
                contextGrants: [
                  {
                    contextId: betaContextId,
                    permissions: ["context:read", "report:read"],
                  },
                ],
              },
            },
          );
          assertEquals(directExistingInOtherOrg.status, 201);
          const invModeData = directExistingInOtherOrg.json.data as Record<
            string,
            unknown
          >;
          assertEquals(invModeData.mode, "INVITATION_LINK_REQUIRED");
          assertExists(invModeData.inviteToken);
          assertEquals(invModeData.temporaryPassword, null);
        },
      );

      await t.step(
        "3. Recovery Codes RLS fail-closed + REVOKE DELETE + Concurrent FOR UPDATE + Admin Reset Link + CLI",
        async () => {
          // RLS fail-closed on user_recovery_codes and password_reset_tokens
          const leakedCodes = await appDb!.sql<{ id: string }[]>`
            SELECT id FROM user_recovery_codes
          `;
          assertEquals(leakedCodes.length, 0);
          const leakedResets = await appDb!.sql<{ id: string }[]>`
            SELECT id FROM password_reset_tokens
          `;
          assertEquals(leakedResets.length, 0);

          let deleteBlocked = false;
          try {
            await appDb!.sql`DELETE FROM user_recovery_codes`;
          } catch {
            deleteBlocked = true;
          }
          assertEquals(deleteBlocked, true);

          // Concurrent redemption of the same recovery code -> strictly 1 wins!
          const code0 = anaRecoveryCodes[0];
          const [r1, r2] = await Promise.all([
            callApi(app, "/api/v1/auth/recovery-codes/redeem", {
              method: "POST",
              body: {
                email: "ana.stage7@alfa.test",
                recoveryCode: code0,
                newPassword: "AnaRecoveredPass!1",
              },
            }),
            callApi(app, "/api/v1/auth/recovery-codes/redeem", {
              method: "POST",
              body: {
                email: "ana.stage7@alfa.test",
                recoveryCode: code0,
                newPassword: "AnaRecoveredPass!2",
              },
            }),
          ]);
          const statuses = [r1.status, r2.status].sort((a, b) => a - b);
          assertEquals(statuses, [204, 401]);

          // Failed concurrent/invalid redemption audit MUST survive transaction rollback
          const failedRedeemAudits = await adminDb!.sql<
            { action: string; actor_user_id: string | null }[]
          >`
            SELECT action, actor_user_id
            FROM audit_logs
            WHERE action = 'RECOVERY_CODE_REDEEM_FAILED'
          `;
          assertEquals(failedRedeemAudits.length, 1);

          // Old refresh token MUST be revoked after password recovery
          const staleRefresh = await callApi(app, "/api/v1/auth/refresh", {
            method: "POST",
            cookie: anaCookie,
          });
          assertEquals(staleRefresh.status, 401);

          // Re-login with whichever password won (try both)
          let newAnaPass = "AnaRecoveredPass!1";
          let loginAna2 = await callApi(app, "/api/v1/auth/login", {
            method: "POST",
            body: { email: "ana.stage7@alfa.test", password: newAnaPass },
          });
          if (loginAna2.status !== 200) {
            newAnaPass = "AnaRecoveredPass!2";
            loginAna2 = await callApi(app, "/api/v1/auth/login", {
              method: "POST",
              body: { email: "ana.stage7@alfa.test", password: newAnaPass },
            });
          }
          assertEquals(loginAna2.status, 200);
          anaToken =
            (loginAna2.json.data as Record<string, string>).accessToken;
          anaCookie = extractRefreshCookie(loginAna2.setCookie);

          // Status shows 5 remaining codes
          const stRes = await callApi(
            app,
            "/api/v1/auth/recovery-codes/status",
            { token: anaToken },
          );
          assertEquals(stRes.status, 200);
          assertEquals(
            (stRes.json.data as Record<string, number>).remainingCount,
            5,
          );

          // Layer 2: Admin reset link for Diego (single-org member -> 201) and concurrent reset race
          const resetLinkRes = await callApi(
            app,
            `/api/v1/organizations/current/members/${memberMembershipId}/password-reset-link`,
            { method: "POST", token: anaToken, orgId: anaOrgId },
          );
          assertEquals(resetLinkRes.status, 201);
          const resetPath = (resetLinkRes.json.data as Record<string, string>)
            .resetPath;
          const resetToken = resetPath.split("token=")[1];
          assertExists(resetToken);

          const [rp1, rp2] = await Promise.all([
            callApi(app, "/api/v1/auth/password/reset", {
              method: "POST",
              body: { token: resetToken, newPassword: "DiegoReset!2026A" },
            }),
            callApi(app, "/api/v1/auth/password/reset", {
              method: "POST",
              body: { token: resetToken, newPassword: "DiegoReset!2026B" },
            }),
          ]);
          assertEquals([rp1.status, rp2.status].sort((a, b) => a - b), [
            204,
            422,
          ]);

          // Layer 3: Local emergency CLI reset link works & audits without token leak
          const cliResult = await issueEmergencyLocalResetLink(
            pg.adminUrl,
            "ana.stage7@alfa.test",
            clock,
          );
          assert(cliResult.resetPath.startsWith("/reset-password?token="));
          const cliAudit = await adminDb!.sql<
            { metadata: Record<string, unknown> }[]
          >`
            SELECT metadata FROM audit_logs
            WHERE action = 'EMERGENCY_LOCAL_RESET_LINK_ISSUED'
          `;
          assertEquals(cliAudit.length, 1);
          assert(!JSON.stringify(cliAudit[0]).includes(cliResult.resetToken));

          // Concurrent refresh token rotation race -> 1 succeeds (200), 1 triggers reuse detection (401)
          const [rf1, rf2] = await Promise.all([
            callApi(app, "/api/v1/auth/refresh", {
              method: "POST",
              cookie: anaCookie,
            }),
            callApi(app, "/api/v1/auth/refresh", {
              method: "POST",
              cookie: anaCookie,
            }),
          ]);
          assertEquals([rf1.status, rf2.status].sort((a, b) => a - b), [
            200,
            401,
          ]);

          // Re-login after reuse detection revoked family
          const relogin = await callApi(app, "/api/v1/auth/login", {
            method: "POST",
            body: { email: "ana.stage7@alfa.test", password: newAnaPass },
          });
          assertEquals(relogin.status, 200);
          anaToken = (relogin.json.data as Record<string, string>).accessToken;
          anaCookie = extractRefreshCookie(relogin.setCookie);
        },
      );

      await t.step(
        "4. Multi-origin CORS, Origin check on /refresh, bodyLimit 413, Rate Limit 429 & Proxy Spoofing",
        async () => {
          // Second allowed origin works on /auth/refresh
          const okRefresh = await callApi(app, "/api/v1/auth/refresh", {
            method: "POST",
            cookie: anaCookie,
            headers: { Origin: "https://financeiro.gamass.com.br" },
          });
          assertEquals(okRefresh.status, 200);
          assertEquals(
            okRefresh.headers.get("access-control-allow-origin"),
            "https://financeiro.gamass.com.br",
          );
          anaCookie = extractRefreshCookie(okRefresh.setCookie);

          // Unauthorized origin rejected with 403 on /auth/refresh
          const badOriginRefresh = await callApi(app, "/api/v1/auth/refresh", {
            method: "POST",
            cookie: anaCookie,
            headers: { Origin: "https://evil.attacker.test" },
          });
          assertEquals(badOriginRefresh.status, 403);

          // bodyLimit (> 1 MiB JSON) returns 413 PAYLOAD_TOO_LARGE
          const hugePayload = JSON.stringify({
            description: "X".repeat(1_150_000),
          });
          const bigRes = await callApi(app, "/api/v1/auth/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            rawBody: hugePayload,
          });
          assertEquals(bigRes.status, 413);
          assertEquals(
            (bigRes.json.error as Record<string, string>).code,
            "PAYLOAD_TOO_LARGE",
          );

          // Separate app instance with rate limiter enabled to test recoveryRateLimit + XFF spoofing defense
          const rlConfig = loadConfig({
            APP_ENV: "test",
            DATABASE_URL: pg.appUrl,
            ADMIN_DATABASE_URL: pg.adminUrl,
            JWT_SECRET: "stage7-hardening-integration-secret-32chars!",
            CORS_ORIGIN: "https://app.gamass.com.br",
            COOKIE_SECURE: "false",
            STORAGE_DIR: storageDir,
            TRUSTED_PROXY_IPS: "172.28.0.0/24",
            ENABLE_RATE_LIMIT_IN_TEST: "true",
          });
          const { app: rlApp } = createApp({
            db: appDb!,
            config: rlConfig,
            clock,
          });

          // Untrusted remoteAddr tries to spoof different X-Forwarded-For on every attempt -> still rate-limited at 6th request (5/15m)!
          for (let i = 0; i < 5; i++) {
            const attempt = await callApi(
              rlApp,
              "/api/v1/auth/recovery-codes/redeem",
              {
                method: "POST",
                remoteAddr: "198.51.100.99", // NOT in TRUSTED_PROXY_IPS
                headers: { "X-Forwarded-For": `203.0.113.${i + 1}` },
                body: {
                  email: "ana.stage7@alfa.test",
                  recoveryCode: "AAAA-BBBB-CCCC",
                  newPassword: "AttemptPassword!123",
                },
              },
            );
            assertEquals(attempt.status, 401);
          }
          const blocked6th = await callApi(
            rlApp,
            "/api/v1/auth/recovery-codes/redeem",
            {
              method: "POST",
              remoteAddr: "198.51.100.99",
              headers: { "X-Forwarded-For": "203.0.113.200" },
              body: {
                email: "ana.stage7@alfa.test",
                recoveryCode: "AAAA-BBBB-CCCC",
                newPassword: "AttemptPassword!123",
              },
            },
          );
          assertEquals(blocked6th.status, 429);
          assertExists(blocked6th.headers.get("retry-after"));
        },
      );

      await t.step(
        "5. Zero 1:1 FX Fallback (422 on settlement, FX_RATE_MISSING on balances/consolidated), Deprecated /consolidated/summary & Advisory Lock",
        async () => {
          // Create EUR account (EUR 100.00 = 10.000) in BRL context with NO EUR/BRL rate
          const eurAccRes = await callApi(
            app,
            `/api/v1/contexts/${anaContextId}/accounts`,
            {
              method: "POST",
              token: anaToken,
              orgId: anaOrgId,
              body: {
                name: "Conta Euro",
                accountType: "CHECKING",
                currencyCode: "EUR",
                initialBalanceMinor: 10_000,
                initialBalanceDate: "2026-11-01",
                isLiquid: true,
              },
            },
          );
          assertEquals(eurAccRes.status, 201);
          const eurAccId = (eurAccRes.json.data as Record<string, string>).id;

          const catsRes = await callApi(
            app,
            `/api/v1/contexts/${anaContextId}/categories`,
            { token: anaToken, orgId: anaOrgId },
          );
          const expCatId = (
            catsRes.json.data as Array<Record<string, string>>
          ).find((c) => c.nature === "EXPENSE")!.id;

          // Transactional settlement in EUR when baseCurrency=BRL and NO EUR/BRL rate MUST fail 422 EXCHANGE_RATE_NOT_FOUND (no 1:1 fallback!)
          const entryRes = await callApi(
            app,
            `/api/v1/contexts/${anaContextId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: anaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "Software EU",
                plannedAmountMinor: 5_000,
                currencyCode: "EUR",
                categoryId: expCatId,
                competenceDate: "2026-11-10",
                dueDate: "2026-11-10",
              },
            },
          );
          assertEquals(entryRes.status, 201);
          const eurEntryId = (entryRes.json.data as Record<string, string>).id;

          const settleMissingFx = await callApi(
            app,
            `/api/v1/entries/${eurEntryId}/settle`,
            {
              method: "POST",
              token: anaToken,
              orgId: anaOrgId,
              body: {
                accountId: eurAccId,
                amountMinor: 5_000,
                settlementDate: "2026-11-10",
                mode: "FINAL",
              },
            },
          );
          assertEquals(settleMissingFx.status, 422);
          assertEquals(
            (settleMissingFx.json.error as Record<string, string>).code,
            "EXCHANGE_RATE_NOT_FOUND",
          );

          // Non-blocking BalancesSummary: EUR account is NOT summed 1:1 into BRL total (stays 0), original EUR preserved, FX_RATE_MISSING emitted!
          const balRes = await callApi(
            app,
            `/api/v1/contexts/${anaContextId}/balances-summary?asOfDate=2026-11-15`,
            { token: anaToken, orgId: anaOrgId },
          );
          assertEquals(balRes.status, 200);
          const bal = balRes.json.data as Record<string, unknown>;
          assertEquals(bal.bankBalanceMinor, 0);
          assertEquals(
            (bal.currencyBreakdowns as Array<Record<string, unknown>>)[0]
              .amountMinor,
            10_000,
          );
          const missingRates = bal.missingExchangeRates as Array<
            Record<string, unknown>
          >;
          assert(missingRates.length >= 1);
          assertEquals(missingRates[0].fromCurrencyCode, "EUR");
          assertEquals(missingRates[0].toCurrencyCode, "BRL");
          const warnings = bal.activeWarnings as Array<Record<string, string>>;
          assert(warnings.some((w) => w.code === "FX_RATE_MISSING"));

          // Deprecated /contexts/consolidated/summary emits Deprecation headers & FX_RATE_MISSING without 1:1 fallback
          const legCons = await callApi(
            app,
            "/api/v1/contexts/consolidated/summary?asOfDate=2026-11-15",
            { token: anaToken, orgId: anaOrgId },
          );
          assertEquals(legCons.status, 200);
          assertEquals(legCons.headers.get("deprecation"), "true");
          assertExists(legCons.headers.get("link"));
          const legData = legCons.json.data as Record<string, unknown>;
          assertEquals(legData.consolidatedBankBalanceMinor, 0);
          assert(
            (legData.warnings as Array<Record<string, string>>).some(
              (w) => w.code === "FX_RATE_MISSING",
            ),
          );

          // Reporting consolidated also emits FX_RATE_MISSING and avoids 1:1
          const repCons = await callApi(
            app,
            "/api/v1/reporting/consolidated?fromYearMonth=2026-11&toYearMonth=2026-11&targetCurrency=BRL",
            { token: anaToken, orgId: anaOrgId },
          );
          assertEquals(repCons.status, 200);
          const repData = repCons.json.data as Record<string, unknown>;
          assertEquals(repData.totalBankBalanceMinor, 0);
          assert(
            (repData.warnings as Array<Record<string, string>>).some(
              (w) => w.code === "FX_RATE_MISSING",
            ),
          );

          // Advisory lock mutual exclusion test
          const testLockId = 9998887771n;
          let secondAcquiredWhileHeld: boolean | undefined;
          const firstRes = await tryRunWithAdvisoryLock(
            pg.adminUrl,
            testLockId,
            async () => {
              const secondRes = await tryRunWithAdvisoryLock(
                pg.adminUrl,
                testLockId,
                () => Promise.resolve("should-not-run"),
              );
              secondAcquiredWhileHeld = secondRes.acquired;
              return "held";
            },
          );
          assertEquals(firstRes.acquired, true);
          assertEquals(secondAcquiredWhileHeld, false);
        },
      );
    } finally {
      await appDb?.close();
      await adminDb?.close();
      await pg.stop();
      await Deno.remove(storageDir, { recursive: true }).catch(() => {});
    }
  },
});

import { assertEquals, assertExists } from "@std/assert";
import type { Hono } from "hono";
import { createApp } from "../src/app.ts";
import { loadConfig } from "../src/config/env.ts";
import {
  createDbConnection,
  type DbConnection,
} from "../src/shared/db/client.ts";
import { FixedClock } from "../src/shared/domain/clock.ts";
import type { AppEnv } from "../src/shared/http/types.ts";
import { startEphemeralPostgres } from "./pg_test_harness.ts";

interface ApiCallOptions {
  method?: string;
  token?: string;
  orgId?: string;
  cookie?: string;
  idempotencyKey?: string;
  body?: unknown;
}

async function callApi(
  app: Hono<AppEnv>,
  path: string,
  opts: ApiCallOptions = {},
): Promise<
  { status: number; json: Record<string, unknown>; setCookie: string | null }
> {
  const headers = new Headers();
  if (opts.body !== undefined) {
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
  if (opts.idempotencyKey) {
    headers.set("Idempotency-Key", opts.idempotencyKey);
  }

  const req = new Request(`http://localhost${path}`, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });

  const res = await app.fetch(req);
  const setCookie = res.headers.get("set-cookie");
  const text = await res.text();
  const json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  return { status: res.status, json, setCookie };
}

function extractRefreshCookie(setCookie: string | null): string {
  assertExists(setCookie, "Expected Set-Cookie header with refresh_token");
  return setCookie.split(";")[0];
}

Deno.test({
  name:
    "API Integration Suite (PostgreSQL 18 RLS, Triggers, Multi-Tenant IDOR, Ledger, Transfers, Reconciliation, FX)",
  sanitizeOps: false,
  sanitizeResources: false,
  async fn(t) {
    const pg = await startEphemeralPostgres();
    const storageDir = await Deno.makeTempDir({ prefix: "cf_storage_test_" });

    let appDb: DbConnection | undefined;
    let adminDb: DbConnection | undefined;

    try {
      const config = loadConfig({
        APP_ENV: "test",
        DATABASE_URL: pg.appUrl,
        ADMIN_DATABASE_URL: pg.adminUrl,
        JWT_SECRET: "integration-test-jwt-secret-at-least-32-chars",
        CORS_ORIGIN: "http://localhost:5173",
        COOKIE_SECURE: "false",
        STORAGE_DIR: storageDir,
      });

      appDb = createDbConnection(pg.appUrl, { max: 5 });
      adminDb = createDbConnection(pg.adminUrl, { max: 2 });

      const clock = new FixedClock("2026-11-30T12:00:00Z");
      const { app } = createApp({ db: appDb, config, clock });

      // State shared across sequential integration steps
      let anaToken = "";
      let anaOrgId = "";
      let anaContextId = "";
      let anaBusinessContextId = "";
      let anaCheckingId = "";
      let anaSavingsId = "";
      let anaUsdAccountId = "";
      let anaExpenseCategoryId = "";
      let reconReferenceDate = "";

      let brunoToken = "";
      let brunoOrgId = "";
      let brunoContextId = "";
      let brunoAccountId = "";

      await t.step(
        "Health probes and unprivileged role/RLS/trigger enforcement",
        async () => {
          const live = await callApi(app, "/api/v1/health/live");
          assertEquals(live.status, 200);
          assertEquals(live.json.status, "ok");

          const ready = await callApi(app, "/api/v1/health/ready");
          assertEquals(ready.status, 200);
          assertEquals(ready.json.db, "up");

          const roleCheck = await adminDb!.sql<
            { rolsuper: boolean; rolbypassrls: boolean }[]
          >`
          SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'finance_app'
        `;
          assertEquals(roleCheck[0].rolsuper, false);
          assertEquals(roleCheck[0].rolbypassrls, false);
        },
      );

      await t.step(
        "Register Org Alfa (Ana) and Org Beta (Bruno) + Refresh Rotation & Reuse Detection",
        async () => {
          const regAna = await callApi(app, "/api/v1/auth/register", {
            method: "POST",
            body: {
              fullName: "Ana Alfa",
              email: "ana@alfa.test",
              password: "StrongPassword123!",
              organizationName: "Organização Alfa",
              baseCurrencyCode: "BRL",
              initialContextName: "Finanças Pessoais",
            },
          });
          assertEquals(regAna.status, 201);
          const anaData = regAna.json.data as Record<string, unknown>;
          anaToken = anaData.accessToken as string;
          anaOrgId = (anaData.activeOrganization as Record<string, unknown>)
            .id as string;
          const anaCookie1 = extractRefreshCookie(regAna.setCookie);

          // Refresh token rotation
          const refreshed = await callApi(app, "/api/v1/auth/refresh", {
            method: "POST",
            cookie: anaCookie1,
          });
          assertEquals(refreshed.status, 200);
          const anaCookie2 = extractRefreshCookie(refreshed.setCookie);
          anaToken = (refreshed.json.data as Record<string, unknown>)
            .accessToken as string;

          // Reuse of old rotated token MUST revoke whole family (401)
          const reuseAttempt = await callApi(app, "/api/v1/auth/refresh", {
            method: "POST",
            cookie: anaCookie1,
          });
          assertEquals(reuseAttempt.status, 401);

          // New cookie in revoked family MUST also be rejected now
          const afterRevoke = await callApi(app, "/api/v1/auth/refresh", {
            method: "POST",
            cookie: anaCookie2,
          });
          assertEquals(afterRevoke.status, 401);

          // Login cleanly to obtain fresh session
          const loginAna = await callApi(app, "/api/v1/auth/login", {
            method: "POST",
            body: { email: "ana@alfa.test", password: "StrongPassword123!" },
          });
          assertEquals(loginAna.status, 200);
          anaToken = (loginAna.json.data as Record<string, unknown>)
            .accessToken as string;

          // Register Bruno in Org Beta
          const regBruno = await callApi(app, "/api/v1/auth/register", {
            method: "POST",
            body: {
              fullName: "Bruno Beta",
              email: "bruno@beta.test",
              password: "StrongPassword123!",
              organizationName: "Organização Beta",
              baseCurrencyCode: "BRL",
              initialContextName: "Empresa Beta",
            },
          });
          assertEquals(regBruno.status, 201);
          const brunoData = regBruno.json.data as Record<string, unknown>;
          brunoToken = brunoData.accessToken as string;
          brunoOrgId = (brunoData.activeOrganization as Record<string, unknown>)
            .id as string;
        },
      );

      await t.step(
        "Setup contexts, accounts and verify Cenário 01 / Teste 9 (IDOR & RLS Isolation)",
        async () => {
          const anaContextsRes = await callApi(app, "/api/v1/contexts", {
            token: anaToken,
            orgId: anaOrgId,
          });
          assertEquals(anaContextsRes.status, 200);
          anaContextId =
            (anaContextsRes.json.data as Array<Record<string, unknown>>)[0]
              .id as string;

          const brunoContextsRes = await callApi(app, "/api/v1/contexts", {
            token: brunoToken,
            orgId: brunoOrgId,
          });
          brunoContextId =
            (brunoContextsRes.json.data as Array<Record<string, unknown>>)[0]
              .id as string;

          // Create account in Org Beta (CONTA-BETA-01 equivalent)
          const createBetaAcc = await callApi(
            app,
            `/api/v1/contexts/${brunoContextId}/accounts`,
            {
              method: "POST",
              token: brunoToken,
              orgId: brunoOrgId,
              body: {
                name: "CONTA-BETA-01",
                accountType: "CHECKING",
                currencyCode: "BRL",
                initialBalanceMinor: 500000,
                initialBalanceDate: "2026-11-01",
              },
            },
          );
          assertEquals(createBetaAcc.status, 201);
          brunoAccountId = (createBetaAcc.json.data as Record<string, unknown>)
            .id as string;

          // Direct SQL query as finance_app WITHOUT SET LOCAL must return 0 rows (fail-closed RLS)
          const leakedRows = await appDb!.sql<{ id: string }[]>`
          SELECT id FROM financial_accounts
        `;
          assertEquals(leakedRows.length, 0);

          // Cenário 01: Ana tries to read Bruno's account ID -> 404 NOT_FOUND + audit anomaly
          const idorGet = await callApi(
            app,
            `/api/v1/accounts/${brunoAccountId}`,
            {
              token: anaToken,
              orgId: anaOrgId,
            },
          );
          assertEquals(idorGet.status, 404);

          // Cenário 01: Ana sends mismatched X-Organization-Id header -> 403 FORBIDDEN + audit log
          const headerMismatch = await callApi(app, "/api/v1/contexts", {
            token: anaToken,
            orgId: brunoOrgId,
          });
          assertEquals(headerMismatch.status, 403);

          // Switch organization without membership -> 403 FORBIDDEN
          const badSwitch = await callApi(
            app,
            "/api/v1/auth/switch-organization",
            {
              method: "POST",
              token: anaToken,
              body: { organizationId: brunoOrgId },
            },
          );
          assertEquals(badSwitch.status, 403);

          // Verify security audit logs were recorded in Org Alfa
          const auditRes = await callApi(app, "/api/v1/audit-logs", {
            token: anaToken,
            orgId: anaOrgId,
          });
          assertEquals(auditRes.status, 200);
          const actions = (auditRes.json.data as Array<Record<string, unknown>>)
            .map((a) => a.action);
          assertEquals(actions.includes("ANOMALOUS_RESOURCE_ACCESS"), true);
          assertEquals(actions.includes("CROSS_TENANT_ACCESS_ATTEMPT"), true);
        },
      );

      await t.step(
        "Cenários 02 & 03 / Teste 1: Intra & Inter-Context Neutral Transfers",
        async () => {
          // Create two accounts in Ana's Personal context + one Business context
          const acc1 = await callApi(
            app,
            `/api/v1/contexts/${anaContextId}/accounts`,
            {
              method: "POST",
              token: anaToken,
              orgId: anaOrgId,
              body: {
                name: "Conta Corrente",
                accountType: "CHECKING",
                currencyCode: "BRL",
                initialBalanceMinor: 200000, // R$ 2.000,00
                initialBalanceDate: "2026-11-01",
              },
            },
          );
          assertEquals(acc1.status, 201);
          anaCheckingId = (acc1.json.data as Record<string, unknown>)
            .id as string;

          const acc2 = await callApi(
            app,
            `/api/v1/contexts/${anaContextId}/accounts`,
            {
              method: "POST",
              token: anaToken,
              orgId: anaOrgId,
              body: {
                name: "Poupança",
                accountType: "SAVINGS",
                currencyCode: "BRL",
                initialBalanceMinor: 100000, // R$ 1.000,00
                initialBalanceDate: "2026-11-01",
              },
            },
          );
          assertEquals(acc2.status, 201);
          anaSavingsId = (acc2.json.data as Record<string, unknown>)
            .id as string;

          // Intra-context transfer R$ 500,00
          const intraTr = await callApi(app, "/api/v1/transfers", {
            method: "POST",
            token: anaToken,
            orgId: anaOrgId,
            body: {
              sourceAccountId: anaCheckingId,
              targetAccountId: anaSavingsId,
              sourceAmountMinor: 50000,
              transferDate: "2026-11-15",
              description: "Reserva mensal",
            },
          });
          assertEquals(intraTr.status, 201);

          const bal1 = await callApi(
            app,
            `/api/v1/accounts/${anaCheckingId}/balance`,
            {
              token: anaToken,
            },
          );
          const bal2 = await callApi(
            app,
            `/api/v1/accounts/${anaSavingsId}/balance`,
            {
              token: anaToken,
            },
          );
          assertEquals(
            (bal1.json.data as Record<string, unknown>).balanceMinor,
            150000,
          );
          assertEquals(
            (bal2.json.data as Record<string, unknown>).balanceMinor,
            150000,
          );

          // Create second context (Business) and test Inter-Context Transfer (PO #7)
          const bizCtx = await callApi(app, "/api/v1/contexts", {
            method: "POST",
            token: anaToken,
            orgId: anaOrgId,
            body: {
              name: "Empresa Ana",
              contextType: "BUSINESS",
              defaultCurrencyCode: "BRL",
            },
          });
          assertEquals(bizCtx.status, 201);
          anaBusinessContextId = (bizCtx.json.data as Record<string, unknown>)
            .id as string;

          const bizAcc = await callApi(
            app,
            `/api/v1/contexts/${anaBusinessContextId}/accounts`,
            {
              method: "POST",
              token: anaToken,
              orgId: anaOrgId,
              body: {
                name: "Conta PJ",
                accountType: "CHECKING",
                currencyCode: "BRL",
                initialBalanceMinor: 0,
                initialBalanceDate: "2026-11-01",
              },
            },
          );
          assertEquals(bizAcc.status, 201);
          const bizAccId = (bizAcc.json.data as Record<string, unknown>)
            .id as string;

          // Inter-context transfer WITHOUT description -> 422 INTERCONTEXT_DESCRIPTION_REQUIRED
          const missingDescTr = await callApi(app, "/api/v1/transfers", {
            method: "POST",
            token: anaToken,
            orgId: anaOrgId,
            body: {
              sourceAccountId: anaCheckingId,
              targetAccountId: bizAccId,
              sourceAmountMinor: 30000,
              transferDate: "2026-11-16",
              description: "   ",
            },
          });
          assertEquals(missingDescTr.status, 422);
          assertEquals(
            (missingDescTr.json.error as Record<string, unknown>).code,
            "INTERCONTEXT_DESCRIPTION_REQUIRED",
          );

          // Valid inter-context transfer with justification
          const interTr = await callApi(app, "/api/v1/transfers", {
            method: "POST",
            token: anaToken,
            orgId: anaOrgId,
            body: {
              sourceAccountId: anaCheckingId,
              targetAccountId: bizAccId,
              sourceAmountMinor: 30000,
              transferDate: "2026-11-16",
              description: "Aporte de capital de giro PF -> PJ",
            },
          });
          assertEquals(interTr.status, 201);
          const interTransferDto =
            (interTr.json.data as Record<string, unknown>).transfer as Record<
              string,
              unknown
            >;
          assertEquals(interTransferDto.isIntercontext, true);

          // Consolidated summary remains neutral (0 income, 0 expense, 30000 eliminated)
          const summary = await callApi(
            app,
            "/api/v1/contexts/consolidated/summary?asOfDate=2026-11-30",
            { token: anaToken },
          );
          assertEquals(summary.status, 200);
          const sumData = summary.json.data as Record<string, unknown>;
          assertEquals(sumData.consolidatedBankBalanceMinor, 300000);
          assertEquals(sumData.consolidatedIncomeMinor, 0);
          assertEquals(sumData.consolidatedExpenseMinor, 0);
          assertEquals(sumData.eliminatedIntercontextTransfersMinor, 30000);
        },
      );

      await t.step(
        "Cenário 04 / Teste 3: Planned vs Actual, Partial Settle, Reversal, Triggers & Idempotency",
        async () => {
          const catsRes = await callApi(
            app,
            `/api/v1/contexts/${anaContextId}/categories?nature=EXPENSE`,
            { token: anaToken },
          );
          assertEquals(catsRes.status, 200);
          anaExpenseCategoryId =
            (catsRes.json.data as Array<Record<string, unknown>>)[0]
              .id as string;

          // Create expense planned R$ 200,00 (20000)
          const createEntry = await callApi(
            app,
            `/api/v1/contexts/${anaContextId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: anaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "Energia Elétrica",
                plannedAmountMinor: 20000,
                currencyCode: "BRL",
                categoryId: anaExpenseCategoryId,
                competenceDate: "2026-11-01",
                dueDate: "2026-11-20",
              },
            },
          );
          assertEquals(createEntry.status, 201);
          const entryId = (createEntry.json.data as Record<string, unknown>)
            .id as string;

          // Partial settlement R$ 100,00 (10000) with Idempotency-Key
          const partial = await callApi(
            app,
            `/api/v1/entries/${entryId}/settle`,
            {
              method: "POST",
              token: anaToken,
              idempotencyKey: "settle-key-1",
              body: {
                accountId: anaCheckingId,
                amountMinor: 10000,
                settlementDate: "2026-11-18",
                mode: "PARTIAL",
              },
            },
          );
          assertEquals(partial.status, 200);
          assertEquals(
            ((partial.json.data as Record<string, unknown>).entry as Record<
              string,
              unknown
            >).status,
            "PARTIALLY_SETTLED",
          );

          // Replay with same Idempotency-Key returns cached result without duplicating movement
          const replay = await callApi(
            app,
            `/api/v1/entries/${entryId}/settle`,
            {
              method: "POST",
              token: anaToken,
              idempotencyKey: "settle-key-1",
              body: {
                accountId: anaCheckingId,
                amountMinor: 10000,
                settlementDate: "2026-11-18",
                mode: "PARTIAL",
              },
            },
          );
          assertEquals(replay.status, 200);

          // Different payload with same Idempotency-Key -> 409 CONFLICT
          const conflict = await callApi(
            app,
            `/api/v1/entries/${entryId}/settle`,
            {
              method: "POST",
              token: anaToken,
              idempotencyKey: "settle-key-1",
              body: {
                accountId: anaCheckingId,
                amountMinor: 12000,
                settlementDate: "2026-11-18",
                mode: "PARTIAL",
              },
            },
          );
          assertEquals(conflict.status, 409);

          // Final settlement R$ 140,00 (total R$ 240,00 = 24000, planned preserved at 20000!)
          const finalSettle = await callApi(
            app,
            `/api/v1/entries/${entryId}/settle`,
            {
              method: "POST",
              token: anaToken,
              body: {
                accountId: anaCheckingId,
                amountMinor: 14000,
                settlementDate: "2026-11-20",
                mode: "FINAL",
              },
            },
          );
          assertEquals(finalSettle.status, 200);
          const finalData = finalSettle.json.data as Record<string, unknown>;
          const finalEntry = finalData.entry as Record<string, unknown>;
          const variance = finalData.variance as Record<string, unknown>;
          assertEquals(finalEntry.plannedAmountMinor, 20000);
          assertEquals(finalEntry.settledAmountMinor, 24000);
          assertEquals(finalEntry.status, "SETTLED");
          assertEquals(variance.absoluteMinor, 4000);
          assertEquals(variance.percentageBps, 2000);

          // Planned vs Actual report preserves both values
          const pva = await callApi(
            app,
            `/api/v1/contexts/${anaContextId}/reports/planned-vs-actual?from=2026-11-01&to=2026-11-30&groupBy=entry`,
            { token: anaToken },
          );
          assertEquals(pva.status, 200);
          const pvaRow = (pva.json.data as Array<Record<string, unknown>>)[0];
          assertEquals(pvaRow.plannedMinor, 20000);
          assertEquals(pvaRow.settledMinor, 24000);
          assertEquals(pvaRow.varianceMinor, 4000);
          assertEquals(pvaRow.variancePercent, "+20.00%");

          // Verify append-only triggers block DELETE/UPDATE on ledger_movements & audit_logs
          let auditBlocked = false;
          try {
            await appDb!.sql`DELETE FROM audit_logs`;
          } catch {
            auditBlocked = true;
          }
          assertEquals(auditBlocked, true);

          let ledgerBlocked = false;
          try {
            await appDb!.sql`DELETE FROM ledger_movements`;
          } catch {
            ledgerBlocked = true;
          }
          assertEquals(ledgerBlocked, true);

          // Reverse second settlement via API (creates REVERSAL movement)
          const movementId = (finalData.movement as Record<string, unknown>)
            .id as string;
          const rev = await callApi(app, `/api/v1/entries/${entryId}/reverse`, {
            method: "POST",
            token: anaToken,
            body: {
              ledgerMovementId: movementId,
              reason: "Lançamento duplicado no débito automático",
            },
          });
          assertEquals(rev.status, 200);
          const revData = rev.json.data as Record<string, unknown>;
          const revEntry = revData.entry as Record<string, unknown>;
          const revMovement = revData.reversalMovement as Record<
            string,
            unknown
          >;
          reconReferenceDate = revMovement.movementDate as string;
          assertExists(reconReferenceDate);
          assertEquals(revEntry.settledAmountMinor, 10000);
          assertEquals(revEntry.status, "PARTIALLY_SETTLED");
        },
      );

      await t.step(
        "Cenário 12: Bank Reconciliation (PATRIMONIAL_NEUTRAL vs OPERATIONAL)",
        async () => {
          // Account anaCheckingId currently has: 200000 - 50000 - 30000 - 10000 = 110000
          const preview = await callApi(
            app,
            `/api/v1/accounts/${anaCheckingId}/reconciliations/preview`,
            {
              method: "POST",
              token: anaToken,
              body: {
                referenceDate: reconReferenceDate,
                reportedBalanceMinor: 107500, // -2500 divergence (R$ 25,00 bank fee)
              },
            },
          );
          assertEquals(preview.status, 200);
          assertEquals(
            (preview.json.data as Record<string, unknown>)
              .calculatedBalanceMinor,
            110000,
          );
          assertEquals(
            (preview.json.data as Record<string, unknown>).divergenceMinor,
            -2500,
          );

          const confirm = await callApi(
            app,
            `/api/v1/accounts/${anaCheckingId}/reconciliations`,
            {
              method: "POST",
              token: anaToken,
              body: {
                referenceDate: reconReferenceDate,
                reportedBalanceMinor: 107500,
                impactMode: "OPERATIONAL",
                justification: "Tarifa de manutenção bancária",
              },
            },
          );
          assertEquals(confirm.status, 201);
          const confData = confirm.json.data as Record<string, unknown>;
          assertEquals(confData.newAccountBalanceMinor, 107500);
          assertExists(confData.createdEntry);
          assertEquals(
            (confData.createdEntry as Record<string, unknown>).dreEligible,
            true,
          );

          // Patrimonial neutral adjustment does NOT create DRE financial_entry
          const confirmNeutral = await callApi(
            app,
            `/api/v1/accounts/${anaSavingsId}/reconciliations`,
            {
              method: "POST",
              token: anaToken,
              body: {
                referenceDate: reconReferenceDate,
                reportedBalanceMinor: 155000,
                impactMode: "PATRIMONIAL_NEUTRAL",
                justification: "Ajuste de saldo histórico inicial",
              },
            },
          );
          assertEquals(confirmNeutral.status, 201);
          const neutralData = confirmNeutral.json.data as Record<
            string,
            unknown
          >;
          assertEquals(neutralData.newAccountBalanceMinor, 155000);
          assertEquals(neutralData.createdEntry, null);
        },
      );

      await t.step(
        "Cenário 13: Multi-Currency Custom Rate, Converter & Cross-Currency Transfer + Invitations RBAC",
        async () => {
          const customRate = await callApi(
            app,
            "/api/v1/exchange-rates/custom",
            {
              method: "POST",
              token: anaToken,
              body: {
                baseCurrencyCode: "USD",
                quoteCurrencyCode: "BRL",
                rateDate: "2026-11-27",
                rate: "5.50000000",
              },
            },
          );
          assertEquals(customRate.status, 201);

          const convert = await callApi(app, "/api/v1/currencies/convert", {
            method: "POST",
            token: anaToken,
            body: {
              amountMinor: 20000, // $200.00
              fromCurrency: "USD",
              toCurrency: "BRL",
              date: "2026-11-27",
            },
          });
          assertEquals(convert.status, 200);
          assertEquals(
            (convert.json.data as Record<string, unknown>).targetAmountMinor,
            110000,
          );

          const usdAcc = await callApi(
            app,
            `/api/v1/contexts/${anaContextId}/accounts`,
            {
              method: "POST",
              token: anaToken,
              body: {
                name: "Conta Global USD",
                accountType: "DIGITAL_WALLET",
                currencyCode: "USD",
                initialBalanceMinor: 0,
                initialBalanceDate: "2026-11-01",
              },
            },
          );
          assertEquals(usdAcc.status, 201);
          anaUsdAccountId = (usdAcc.json.data as Record<string, unknown>)
            .id as string;

          // Transfer R$ 550,00 (55000 BRL) -> $100.00 (10000 USD)
          const fxTransfer = await callApi(app, "/api/v1/transfers", {
            method: "POST",
            token: anaToken,
            body: {
              sourceAccountId: anaCheckingId,
              targetAccountId: anaUsdAccountId,
              sourceAmountMinor: 55000,
              transferDate: "2026-11-27",
              description: "Remessa para conta internacional",
            },
          });
          assertEquals(fxTransfer.status, 201);
          const fxTrDto = (fxTransfer.json.data as Record<string, unknown>)
            .transfer as Record<
              string,
              unknown
            >;
          assertEquals(fxTrDto.targetAmountMinor, 10000);

          // Invite secondary VIEWER user (Clara) and verify RBAC enforcement
          const invite = await callApi(
            app,
            "/api/v1/organizations/current/invitations",
            {
              method: "POST",
              token: anaToken,
              body: {
                email: "clara@alfa.test",
                role: "VIEWER",
                contextGrants: [
                  {
                    contextId: anaContextId,
                    permissions: ["context:read", "account:read", "entry:read"],
                  },
                ],
              },
            },
          );
          assertEquals(invite.status, 201);
          const inviteToken = (invite.json.data as Record<string, string>)
            .inviteToken;
          assertExists(inviteToken);

          const accept = await callApi(
            app,
            `/api/v1/invitations/${inviteToken}/accept`,
            {
              method: "POST",
              body: {
                fullName: "Clara Visualizadora",
                password: "ViewerPassword123!",
              },
            },
          );
          assertEquals(accept.status, 200);

          const loginClara = await callApi(app, "/api/v1/auth/login", {
            method: "POST",
            body: { email: "clara@alfa.test", password: "ViewerPassword123!" },
          });
          assertEquals(loginClara.status, 200);
          const claraToken = (loginClara.json.data as Record<string, unknown>)
            .accessToken as string;

          // Clara can read accounts in anaContextId
          const claraRead = await callApi(
            app,
            `/api/v1/contexts/${anaContextId}/accounts`,
            {
              token: claraToken,
            },
          );
          assertEquals(claraRead.status, 200);

          // Clara CANNOT read anaBusinessContextId (not granted)
          const claraDeniedCtx = await callApi(
            app,
            `/api/v1/contexts/${anaBusinessContextId}/accounts`,
            { token: claraToken },
          );
          assertEquals(claraDeniedCtx.status, 403);

          // Clara CANNOT create entries in anaContextId (VIEWER only)
          const claraDeniedWrite = await callApi(
            app,
            `/api/v1/contexts/${anaContextId}/entries`,
            {
              method: "POST",
              token: claraToken,
              body: {
                entryKind: "EXPENSE",
                description: "Tentativa indevida",
                plannedAmountMinor: 1000,
                currencyCode: "BRL",
                categoryId: anaExpenseCategoryId,
                competenceDate: "2026-11-27",
                dueDate: "2026-11-27",
              },
            },
          );
          assertEquals(claraDeniedWrite.status, 403);
        },
      );

      await t.step(
        "Entry attachments list (GET /entries/:entryId/attachments) with tenant isolation & PT-BR category error",
        async () => {
          // Verify Portuguese error message when creating INCOME entry with EXPENSE category
          const mismatchRes = await callApi(
            app,
            `/api/v1/contexts/${anaContextId}/entries`,
            {
              method: "POST",
              token: anaToken,
              body: {
                entryKind: "INCOME",
                description: "Categoria incompatível",
                plannedAmountMinor: 1000,
                currencyCode: "BRL",
                categoryId: anaExpenseCategoryId,
                competenceDate: "2026-11-27",
                dueDate: "2026-11-27",
              },
            },
          );
          assertEquals(mismatchRes.status, 422);
          const mismatchErr =
            (mismatchRes.json.error as Record<string, unknown>)
              .message as string;
          assertEquals(mismatchErr.includes("(Despesa)"), true);
          assertEquals(mismatchErr.includes("tipo Receita"), true);

          // Create an entry and upload a valid PDF attachment
          const entryRes = await callApi(
            app,
            `/api/v1/contexts/${anaContextId}/entries`,
            {
              method: "POST",
              token: anaToken,
              body: {
                entryKind: "EXPENSE",
                description: "Comprovante PDF",
                plannedAmountMinor: 5000,
                currencyCode: "BRL",
                categoryId: anaExpenseCategoryId,
                competenceDate: "2026-11-27",
                dueDate: "2026-11-27",
              },
            },
          );
          assertEquals(entryRes.status, 201);
          const entryId = (entryRes.json.data as Record<string, unknown>)
            .id as string;

          const pdfBytes = new TextEncoder().encode("%PDF-1.4\n%test\n");
          const form = new FormData();
          form.append(
            "file",
            new File([pdfBytes], "recibo.pdf", { type: "application/pdf" }),
          );
          const uploadRes = await app.fetch(
            new Request(
              `http://localhost/api/v1/entries/${entryId}/attachments`,
              {
                method: "POST",
                headers: { Authorization: `Bearer ${anaToken}` },
                body: form,
              },
            ),
          );
          assertEquals(uploadRes.status, 201);

          // List attachments via GET /entries/:entryId/attachments
          const listRes = await callApi(
            app,
            `/api/v1/entries/${entryId}/attachments`,
            { token: anaToken },
          );
          assertEquals(listRes.status, 200);
          const items = listRes.json.data as Array<Record<string, unknown>>;
          assertEquals(items.length, 1);
          assertEquals(items[0].entryId, entryId);
          assertEquals(items[0].financialEntryId, entryId);
          assertEquals(items[0].fileName, "recibo.pdf");
          assertEquals(items[0].contentType, "application/pdf");
          assertEquals(items[0].mimeType, "application/pdf");
          assertEquals(items[0].byteSize, pdfBytes.byteLength);
          assertEquals(items[0].sizeBytes, pdfBytes.byteLength);
          assertExists(items[0].id);
          assertExists(items[0].createdAt);

          // Cross-tenant IDOR attempt by Bruno must fail with 404
          const idorList = await callApi(
            app,
            `/api/v1/entries/${entryId}/attachments`,
            { token: brunoToken },
          );
          assertEquals(idorList.status, 404);
        },
      );

      await t.step(
        "Code Review Fixes: Consolidated converted totals, Cross-currency reversal, Statement running balance + pagination, and Logout allSessions",
        async () => {
          // 1. [ALTO-02] Cross-currency entry ($200 USD) settled in two BRL parts ($100 + $50 at 5.50) then reverse $50
          const fxEntryRes = await callApi(
            app,
            `/api/v1/contexts/${anaContextId}/entries`,
            {
              method: "POST",
              token: anaToken,
              body: {
                entryKind: "EXPENSE",
                description: "Software SaaS USD",
                plannedAmountMinor: 20000, // $200.00 USD
                currencyCode: "USD",
                categoryId: anaExpenseCategoryId,
                competenceDate: "2026-11-27",
                dueDate: "2026-11-27",
              },
            },
          );
          assertEquals(fxEntryRes.status, 201);
          const fxEntryId = (fxEntryRes.json.data as Record<string, unknown>)
            .id as string;

          const settle1 = await callApi(
            app,
            `/api/v1/entries/${fxEntryId}/settle`,
            {
              method: "POST",
              token: anaToken,
              body: {
                accountId: anaCheckingId, // BRL account
                amountMinor: 10000, // $100 USD -> R$550 BRL
                settlementDate: "2026-11-27",
                mode: "PARTIAL",
              },
            },
          );
          assertEquals(settle1.status, 200);

          const settle2 = await callApi(
            app,
            `/api/v1/entries/${fxEntryId}/settle`,
            {
              method: "POST",
              token: anaToken,
              body: {
                accountId: anaCheckingId, // BRL account
                amountMinor: 5000, // $50 USD -> R$275 BRL
                settlementDate: "2026-11-27",
                mode: "PARTIAL",
              },
            },
          );
          assertEquals(settle2.status, 200);
          const settle2MovId =
            ((settle2.json.data as Record<string, unknown>).movement as Record<
              string,
              unknown
            >).id as string;

          // Reverse settle2 ($50 -> R$275); remaining settled in USD MUST be 10000 ($100 USD)
          const revFx = await callApi(
            app,
            `/api/v1/entries/${fxEntryId}/reverse`,
            {
              method: "POST",
              token: anaToken,
              body: {
                ledgerMovementId: settle2MovId,
                reason: "Estorno parcial em moeda diferente da conta",
              },
            },
          );
          assertEquals(revFx.status, 200);
          const revFxEntry = (revFx.json.data as Record<string, unknown>)
            .entry as Record<string, unknown>;
          assertEquals(revFxEntry.settledAmountMinor, 10000);
          assertEquals(revFxEntry.status, "PARTIALLY_SETTLED");

          // 2. [ALTO-01] Consolidated summary includes convertedTotalIncomeMinor & convertedTotalExpenseMinor
          const summaryRes = await callApi(
            app,
            `/api/v1/contexts/consolidated/summary?asOfDate=${reconReferenceDate}&targetCurrency=BRL`,
            { token: anaToken },
          );
          assertEquals(summaryRes.status, 200);
          const sumData = summaryRes.json.data as Record<string, unknown>;
          const ctxBreakdowns = sumData.contexts as Array<
            Record<string, unknown>
          >;
          const personal = ctxBreakdowns.find((c) =>
            c.contextId === anaContextId
          );
          assertExists(personal);
          assertExists(personal.convertedTotalIncomeMinor);
          assertExists(personal.convertedTotalExpenseMinor);
          // $100 USD * 5.50 = 55000 BRL + earlier settled R$100 + R$25 recon fee = 67500 BRL
          assertEquals(personal.convertedTotalExpenseMinor, 67500);

          // 3. [ALTO-03] Account statement preserves full runningBalanceMinor even when filtered + includes pagination
          const fullStmt = await callApi(
            app,
            `/api/v1/accounts/${anaCheckingId}/statement?page=1&pageSize=100`,
            { token: anaToken },
          );
          assertEquals(fullStmt.status, 200);
          const fullData = fullStmt.json.data as Record<string, unknown>;
          const allMovs = fullData.movements as Array<Record<string, unknown>>;
          const firstTransferMov = allMovs.find((m) =>
            m.movementType === "TRANSFER_OUT"
          );
          assertExists(firstTransferMov);

          const filteredStmt = await callApi(
            app,
            `/api/v1/accounts/${anaCheckingId}/statement?movementType=TRANSFER_OUT&page=1&pageSize=1`,
            { token: anaToken },
          );
          assertEquals(filteredStmt.status, 200);
          const filteredData = filteredStmt.json.data as Record<
            string,
            unknown
          >;
          const filteredMovs = filteredData.movements as Array<
            Record<string, unknown>
          >;
          assertEquals(filteredMovs.length, 1);
          assertEquals(
            filteredMovs[0].runningBalanceMinor,
            firstTransferMov.runningBalanceMinor,
          );
          const stmtPagination = filteredData.pagination as Record<
            string,
            unknown
          >;
          assertExists(stmtPagination);
          assertEquals(stmtPagination.page, 1);
          assertEquals(stmtPagination.pageSize, 1);
          assertEquals((stmtPagination.totalItems as number) >= 2, true);
        },
      );

      await t.step(
        "TASK-010 RF-112: lastSettledAccountId & settledAccountIds tracked accurately across create, settle, listEntries, and reverse",
        async () => {
          const createdRes = await callApi(
            app,
            `/api/v1/contexts/${anaContextId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: anaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "Internet Sem Conta Prevista",
                plannedAmountMinor: 10000,
                currencyCode: "BRL",
                categoryId: anaExpenseCategoryId,
                competenceDate: "2026-11-05",
                dueDate: "2026-11-28",
              },
            },
          );
          assertEquals(createdRes.status, 201);
          const createdEntry = createdRes.json.data as Record<string, unknown>;
          const testEntryId = createdEntry.id as string;
          assertEquals(createdEntry.expectedAccountId, null);
          assertEquals(createdEntry.lastSettledAccountId, null);
          assertEquals(createdEntry.settledAccountIds, []);

          // 1. Partial settle in anaCheckingId
          const s1 = await callApi(
            app,
            `/api/v1/entries/${testEntryId}/settle`,
            {
              method: "POST",
              token: anaToken,
              body: {
                accountId: anaCheckingId,
                amountMinor: 4000,
                settlementDate: "2026-11-20",
                mode: "PARTIAL",
              },
            },
          );
          assertEquals(s1.status, 200);
          const s1Entry = (s1.json.data as Record<string, unknown>)
            .entry as Record<string, unknown>;
          const mov1Id = ((s1.json.data as Record<string, unknown>)
            .movement as Record<string, unknown>).id as string;
          assertEquals(s1Entry.lastSettledAccountId, anaCheckingId);
          assertEquals(s1Entry.settledAccountIds, [anaCheckingId]);

          // 2. Second settlement in anaSavingsId on newer date
          const s2 = await callApi(
            app,
            `/api/v1/entries/${testEntryId}/settle`,
            {
              method: "POST",
              token: anaToken,
              body: {
                accountId: anaSavingsId,
                amountMinor: 6000,
                settlementDate: "2026-11-26",
                mode: "FINAL",
              },
            },
          );
          assertEquals(s2.status, 200);
          const s2Entry = (s2.json.data as Record<string, unknown>)
            .entry as Record<string, unknown>;
          const mov2Id = ((s2.json.data as Record<string, unknown>)
            .movement as Record<string, unknown>).id as string;
          assertEquals(s2Entry.lastSettledAccountId, anaSavingsId);
          assertEquals(s2Entry.settledAccountIds, [
            anaSavingsId,
            anaCheckingId,
          ]);

          // 3. Batch listEntries returns exact settled accounts without N+1
          const listRes = await callApi(
            app,
            `/api/v1/contexts/${anaContextId}/entries?search=Internet%20Sem%20Conta%20Prevista`,
            { token: anaToken },
          );
          assertEquals(listRes.status, 200);
          const listedItems = listRes.json.data as Array<
            Record<string, unknown>
          >;
          assertEquals(listedItems.length, 1);
          assertEquals(listedItems[0].expectedAccountId, null);
          assertEquals(listedItems[0].lastSettledAccountId, anaSavingsId);
          assertEquals(listedItems[0].settledAccountIds, [
            anaSavingsId,
            anaCheckingId,
          ]);

          // 4. Reverse second settlement -> falls back to anaCheckingId
          const r2 = await callApi(
            app,
            `/api/v1/entries/${testEntryId}/reverse`,
            {
              method: "POST",
              token: anaToken,
              body: {
                ledgerMovementId: mov2Id,
                reason: "Estorno parcial para teste",
              },
            },
          );
          assertEquals(r2.status, 200);
          const r2Entry = (r2.json.data as Record<string, unknown>)
            .entry as Record<string, unknown>;
          assertEquals(r2Entry.lastSettledAccountId, anaCheckingId);
          assertEquals(r2Entry.settledAccountIds, [anaCheckingId]);

          // 5. Reverse first settlement -> clears back to null / []
          const r1 = await callApi(
            app,
            `/api/v1/entries/${testEntryId}/reverse`,
            {
              method: "POST",
              token: anaToken,
              body: {
                ledgerMovementId: mov1Id,
                reason: "Estorno total para teste",
              },
            },
          );
          assertEquals(r1.status, 200);
          const r1Entry = (r1.json.data as Record<string, unknown>)
            .entry as Record<string, unknown>;
          assertEquals(r1Entry.lastSettledAccountId, null);
          assertEquals(r1Entry.settledAccountIds, []);

          // 4. [ALTO-04] Logout with allSessions: true revokes all sessions of user
          const sess1 = await callApi(app, "/api/v1/auth/login", {
            method: "POST",
            body: { email: "ana@alfa.test", password: "StrongPassword123!" },
          });
          const sess2 = await callApi(app, "/api/v1/auth/login", {
            method: "POST",
            body: { email: "ana@alfa.test", password: "StrongPassword123!" },
          });
          const cookie1 = extractRefreshCookie(sess1.setCookie);
          const cookie2 = extractRefreshCookie(sess2.setCookie);
          const token1 = (sess1.json.data as Record<string, unknown>)
            .accessToken as string;

          const logoutAll = await callApi(app, "/api/v1/auth/logout", {
            method: "POST",
            token: token1,
            body: { allSessions: true },
          });
          assertEquals(logoutAll.status, 204);

          const ref1 = await callApi(app, "/api/v1/auth/refresh", {
            method: "POST",
            cookie: cookie1,
          });
          const ref2 = await callApi(app, "/api/v1/auth/refresh", {
            method: "POST",
            cookie: cookie2,
          });
          assertEquals(ref1.status, 401);
          assertEquals(ref2.status, 401);
        },
      );
    } finally {
      if (appDb) await appDb.close();
      if (adminDb) await adminDb.close();
      await pg.stop();
      await Deno.remove(storageDir, { recursive: true }).catch(() => {});
    }
  },
});

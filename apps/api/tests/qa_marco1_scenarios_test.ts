import { assertEquals, assertExists, assertNotEquals } from "@std/assert";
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

Deno.test({
  name:
    "QA Marco 1 Gherkin & Edge Cases (Cenários 01, 02, 03, 04, 12, 13 + Archived Accounts, Attachments, RBAC, Multi-Org)",
  sanitizeOps: false,
  sanitizeResources: false,
  async fn(t) {
    const pg = await startEphemeralPostgres();
    const storageDir = await Deno.makeTempDir({ prefix: "cf_qa_storage_" });
    let appDb: DbConnection | undefined;

    try {
      const config = loadConfig({
        APP_ENV: "test",
        DATABASE_URL: pg.appUrl,
        ADMIN_DATABASE_URL: pg.adminUrl,
        JWT_SECRET: "qa-integration-test-jwt-secret-32-chars",
        CORS_ORIGIN: "http://localhost:5173",
        COOKIE_SECURE: "false",
        STORAGE_DIR: storageDir,
      });

      appDb = createDbConnection(pg.appUrl, { max: 5 });
      const clock = new FixedClock("2026-11-29T12:00:00Z");
      const { app } = createApp({ db: appDb, config, clock });

      // Setup Ana (Org Alfa) and Bruno (Org Beta)
      const regAna = await callApi(app, "/api/v1/auth/register", {
        method: "POST",
        body: {
          fullName: "Ana Alfa",
          email: "ana.qa@alfa.test",
          password: "StrongPassword123!",
          organizationName: "Organização Alfa",
          baseCurrencyCode: "BRL",
          initialContextName: "Finanças Pessoais",
        },
      });
      assertEquals(regAna.status, 201);
      const anaData = regAna.json.data as Record<string, unknown>;
      const anaToken = anaData.accessToken as string;
      const anaOrgId = (anaData.activeOrganization as Record<string, unknown>)
        .id as string;

      const regBruno = await callApi(app, "/api/v1/auth/register", {
        method: "POST",
        body: {
          fullName: "Bruno Beta",
          email: "bruno.qa@beta.test",
          password: "StrongPassword123!",
          organizationName: "Organização Beta",
          baseCurrencyCode: "BRL",
          initialContextName: "Finanças Beta",
        },
      });
      assertEquals(regBruno.status, 201);
      const brunoData = regBruno.json.data as Record<string, unknown>;
      const brunoToken = brunoData.accessToken as string;
      const brunoOrgId =
        (brunoData.activeOrganization as Record<string, unknown>).id as string;

      const anaCtxRes = await callApi(app, "/api/v1/contexts", {
        token: anaToken,
      });
      const anaPersonalCtxId =
        (anaCtxRes.json.data as Array<Record<string, unknown>>)[0].id as string;

      const brunoCtxRes = await callApi(app, "/api/v1/contexts", {
        token: brunoToken,
      });
      const brunoCtxId =
        (brunoCtxRes.json.data as Array<Record<string, unknown>>)[0]
          .id as string;

      const brunoAccRes = await callApi(
        app,
        `/api/v1/contexts/${brunoCtxId}/accounts`,
        {
          method: "POST",
          token: brunoToken,
          body: {
            name: "CONTA-BETA-01",
            accountType: "CHECKING",
            currencyCode: "BRL",
            initialBalanceMinor: 750000,
            initialBalanceDate: "2026-11-01",
          },
        },
      );
      assertEquals(brunoAccRes.status, 201);
      const brunoAccountId = (brunoAccRes.json.data as Record<string, unknown>)
        .id as string;

      await t.step(
        "Cenário 01 (IDOR completo): leitura, extrato, alteração e conciliação cruzada bloqueadas e auditadas",
        async () => {
          // Ana tries to read Bruno's statement
          const idorStatement = await callApi(
            app,
            `/api/v1/accounts/${brunoAccountId}/statement`,
            { token: anaToken },
          );
          assertEquals(idorStatement.status, 404);

          // Ana tries to alter Bruno's account
          const idorPatch = await callApi(
            app,
            `/api/v1/accounts/${brunoAccountId}`,
            {
              method: "PATCH",
              token: anaToken,
              body: { name: "Conta Invadida" },
            },
          );
          assertEquals(idorPatch.status, 404);

          // Ana tries to reconcile Bruno's account
          const idorReconcile = await callApi(
            app,
            `/api/v1/accounts/${brunoAccountId}/reconciliations`,
            {
              method: "POST",
              token: anaToken,
              body: {
                referenceDate: "2026-11-27",
                reportedBalanceMinor: 0,
                impactMode: "PATRIMONIAL_NEUTRAL",
                justification: "Tentativa indevida",
              },
            },
          );
          assertEquals(idorReconcile.status, 404);

          // Bruno's account remains untouched
          const brunoCheck = await callApi(
            app,
            `/api/v1/accounts/${brunoAccountId}`,
            { token: brunoToken },
          );
          assertEquals(brunoCheck.status, 200);
          assertEquals(
            (brunoCheck.json.data as Record<string, unknown>).name,
            "CONTA-BETA-01",
          );
          assertEquals(
            (brunoCheck.json.data as Record<string, unknown>)
              .derivedCurrentBalanceMinor,
            750000,
          );

          // Security anomaly events logged in Org Alfa
          const auditRes = await callApi(app, "/api/v1/audit-logs", {
            token: anaToken,
          });
          assertEquals(auditRes.status, 200);
          const anomalies =
            (auditRes.json.data as Array<Record<string, unknown>>).filter(
              (l) => l.action === "ANOMALOUS_RESOURCE_ACCESS",
            );
          assertEquals(anomalies.length >= 3, true);
        },
      );

      await t.step(
        "Cenários 02 & 03: Neutralidade DRE com receitas/despesas reais + intercontexto com observação obrigatória",
        async () => {
          // Fetch categories for Ana Personal context
          const incCats = await callApi(
            app,
            `/api/v1/contexts/${anaPersonalCtxId}/categories?nature=INCOME`,
            { token: anaToken },
          );
          const expCats = await callApi(
            app,
            `/api/v1/contexts/${anaPersonalCtxId}/categories?nature=EXPENSE`,
            { token: anaToken },
          );
          const incomeCatId =
            (incCats.json.data as Array<Record<string, unknown>>)[0]
              .id as string;
          const expenseCatId =
            (expCats.json.data as Array<Record<string, unknown>>)[0]
              .id as string;

          // Setup Conta Corrente (initial 0 + 3500 income - 1500 expense = 2000 -> R$ 2.000,00) & Poupança (R$ 1.000,00)
          const ccRes = await callApi(
            app,
            `/api/v1/contexts/${anaPersonalCtxId}/accounts`,
            {
              method: "POST",
              token: anaToken,
              body: {
                name: "Conta Corrente",
                accountType: "CHECKING",
                currencyCode: "BRL",
                initialBalanceMinor: 0,
                initialBalanceDate: "2026-11-01",
              },
            },
          );
          const ccId = (ccRes.json.data as Record<string, unknown>)
            .id as string;

          const savRes = await callApi(
            app,
            `/api/v1/contexts/${anaPersonalCtxId}/accounts`,
            {
              method: "POST",
              token: anaToken,
              body: {
                name: "Poupança",
                accountType: "SAVINGS",
                currencyCode: "BRL",
                initialBalanceMinor: 100000,
                initialBalanceDate: "2026-11-01",
              },
            },
          );
          const savId = (savRes.json.data as Record<string, unknown>)
            .id as string;

          // Create and settle R$ 3.500,00 income and R$ 1.500,00 expense -> Conta Corrente = R$ 2.000,00
          const incEntry = await callApi(
            app,
            `/api/v1/contexts/${anaPersonalCtxId}/entries`,
            {
              method: "POST",
              token: anaToken,
              body: {
                entryKind: "INCOME",
                description: "Salário",
                plannedAmountMinor: 350000,
                currencyCode: "BRL",
                categoryId: incomeCatId,
                competenceDate: "2026-11-05",
                dueDate: "2026-11-05",
                immediateSettlement: {
                  accountId: ccId,
                  settledAmountMinor: 350000,
                  settlementDate: "2026-11-05",
                },
              },
            },
          );
          assertEquals(incEntry.status, 201);

          const expEntry = await callApi(
            app,
            `/api/v1/contexts/${anaPersonalCtxId}/entries`,
            {
              method: "POST",
              token: anaToken,
              body: {
                entryKind: "EXPENSE",
                description: "Aluguel",
                plannedAmountMinor: 150000,
                currencyCode: "BRL",
                categoryId: expenseCatId,
                competenceDate: "2026-11-10",
                dueDate: "2026-11-10",
                immediateSettlement: {
                  accountId: ccId,
                  settledAmountMinor: 150000,
                  settlementDate: "2026-11-10",
                },
              },
            },
          );
          assertEquals(expEntry.status, 201);

          // Intra-context transfer R$ 500,00
          const intra = await callApi(app, "/api/v1/transfers", {
            method: "POST",
            token: anaToken,
            body: {
              sourceAccountId: ccId,
              targetAccountId: savId,
              sourceAmountMinor: 50000,
              transferDate: "2026-11-12",
              description: "Aplicação mensal",
            },
          });
          assertEquals(intra.status, 201);

          // Verify balances (150000 + 150000 = 300000) and DRE untouched (350000 / 150000)
          const ccBal = await callApi(app, `/api/v1/accounts/${ccId}/balance`, {
            token: anaToken,
          });
          const savBal = await callApi(
            app,
            `/api/v1/accounts/${savId}/balance`,
            { token: anaToken },
          );
          assertEquals(
            (ccBal.json.data as Record<string, unknown>).balanceMinor,
            150000,
          );
          assertEquals(
            (savBal.json.data as Record<string, unknown>).balanceMinor,
            150000,
          );

          const summaryBeforeInter = await callApi(
            app,
            "/api/v1/contexts/consolidated/summary?asOfDate=2026-11-30",
            { token: anaToken },
          );
          const s1 = summaryBeforeInter.json.data as Record<string, unknown>;
          assertEquals(s1.consolidatedBankBalanceMinor, 300000);
          assertEquals(s1.consolidatedIncomeMinor, 350000);
          assertEquals(s1.consolidatedExpenseMinor, 150000);

          // Cenário 03: Context "Empresa" with Conta PJ R$ 10.000,00
          const bizCtx = await callApi(app, "/api/v1/contexts", {
            method: "POST",
            token: anaToken,
            body: {
              name: "Empresa",
              contextType: "BUSINESS",
              defaultCurrencyCode: "BRL",
            },
          });
          const bizCtxId = (bizCtx.json.data as Record<string, unknown>)
            .id as string;

          const pjAcc = await callApi(
            app,
            `/api/v1/contexts/${bizCtxId}/accounts`,
            {
              method: "POST",
              token: anaToken,
              body: {
                name: "Conta PJ",
                accountType: "CHECKING",
                currencyCode: "BRL",
                initialBalanceMinor: 1000000,
                initialBalanceDate: "2026-11-01",
              },
            },
          );
          const pjAccId = (pjAcc.json.data as Record<string, unknown>)
            .id as string;

          // Blank description rejected for intercontext transfer
          const badInter = await callApi(app, "/api/v1/transfers", {
            method: "POST",
            token: anaToken,
            body: {
              sourceAccountId: pjAccId,
              targetAccountId: ccId,
              sourceAmountMinor: 200000,
              transferDate: "2026-11-15",
              description: "",
            },
          });
          assertEquals(badInter.status, 422);
          assertEquals(
            (badInter.json.error as Record<string, unknown>).code,
            "INTERCONTEXT_DESCRIPTION_REQUIRED",
          );

          // Valid intercontext transfer
          const goodInter = await callApi(app, "/api/v1/transfers", {
            method: "POST",
            token: anaToken,
            body: {
              sourceAccountId: pjAccId,
              targetAccountId: ccId,
              sourceAmountMinor: 200000,
              transferDate: "2026-11-15",
              description: "Repasse entre caixa da empresa e conta pessoal",
            },
          });
          assertEquals(goodInter.status, 201);

          const summaryAfterInter = await callApi(
            app,
            "/api/v1/contexts/consolidated/summary?asOfDate=2026-11-30",
            { token: anaToken },
          );
          const s2 = summaryAfterInter.json.data as Record<string, unknown>;
          // 10.000 + 3.000 = 13.000 -> 1300000 preserved, income 350000, expense 150000 unchanged!
          assertEquals(s2.consolidatedBankBalanceMinor, 1300000);
          assertEquals(s2.consolidatedIncomeMinor, 350000);
          assertEquals(s2.consolidatedExpenseMinor, 150000);
          assertEquals(s2.eliminatedIntercontextTransfersMinor, 200000);
        },
      );

      await t.step(
        "Cenário 04 & Ciclo de Vida: Cancelamento, Conta Arquivada e Anexos",
        async () => {
          const expCats = await callApi(
            app,
            `/api/v1/contexts/${anaPersonalCtxId}/categories?nature=EXPENSE`,
            { token: anaToken },
          );
          const expCatId =
            (expCats.json.data as Array<Record<string, unknown>>)[0]
              .id as string;

          const accsRes = await callApi(
            app,
            `/api/v1/contexts/${anaPersonalCtxId}/accounts`,
            { token: anaToken },
          );
          const accounts = accsRes.json.data as Array<Record<string, unknown>>;
          const ccId = accounts.find((a) => a.name === "Conta Corrente")!
            .id as string;

          // Create Energia Elétrica planned R$ 200,00 and settle at R$ 240,00
          const energia = await callApi(
            app,
            `/api/v1/contexts/${anaPersonalCtxId}/entries`,
            {
              method: "POST",
              token: anaToken,
              body: {
                entryKind: "EXPENSE",
                description: "Energia Elétrica",
                plannedAmountMinor: 20000,
                currencyCode: "BRL",
                categoryId: expCatId,
                competenceDate: "2026-11-10",
                dueDate: "2026-11-20",
              },
            },
          );
          const energiaId = (energia.json.data as Record<string, unknown>)
            .id as string;

          const settled = await callApi(
            app,
            `/api/v1/entries/${energiaId}/settle`,
            {
              method: "POST",
              token: anaToken,
              body: {
                accountId: ccId,
                amountMinor: 24000,
                settlementDate: "2026-11-20",
                mode: "FINAL",
              },
            },
          );
          assertEquals(settled.status, 200);
          const settledEntry = (settled.json.data as Record<string, unknown>)
            .entry as Record<
              string,
              unknown
            >;
          assertEquals(settledEntry.plannedAmountMinor, 20000);
          assertEquals(settledEntry.settledAmountMinor, 24000);
          assertEquals(settledEntry.status, "SETTLED");

          // Cannot cancel a settled entry directly (must reverse first)
          const cancelSettled = await callApi(
            app,
            `/api/v1/entries/${energiaId}/cancel`,
            {
              method: "POST",
              token: anaToken,
              body: { reason: "Tentativa de cancelamento após pago" },
            },
          );
          assertEquals(cancelSettled.status, 422);

          // Upload & download attachment on entry; Bruno cannot download it (IDOR)
          const form = new FormData();
          form.append(
            "file",
            new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], "recibo.pdf", {
              type: "application/pdf",
            }),
          );
          const uploadRes = await app.fetch(
            new Request(
              `http://localhost/api/v1/entries/${energiaId}/attachments`,
              {
                method: "POST",
                headers: { Authorization: `Bearer ${anaToken}` },
                body: form,
              },
            ),
          );
          assertEquals(uploadRes.status, 201);
          const uploadJson = (await uploadRes.json()) as Record<
            string,
            unknown
          >;
          const attachmentId = (uploadJson.data as Record<string, unknown>)
            .id as string;

          const dlAna = await app.fetch(
            new Request(`http://localhost/api/v1/attachments/${attachmentId}`, {
              headers: { Authorization: `Bearer ${anaToken}` },
            }),
          );
          assertEquals(dlAna.status, 200);
          assertEquals(dlAna.headers.get("content-type"), "application/pdf");

          const dlBruno = await app.fetch(
            new Request(`http://localhost/api/v1/attachments/${attachmentId}`, {
              headers: { Authorization: `Bearer ${brunoToken}` },
            }),
          );
          assertEquals(dlBruno.status, 404);

          // Create an unsettled entry, cancel it, and verify cannot edit or settle
          const pending = await callApi(
            app,
            `/api/v1/contexts/${anaPersonalCtxId}/entries`,
            {
              method: "POST",
              token: anaToken,
              body: {
                entryKind: "EXPENSE",
                description: "Assinatura Cancelável",
                plannedAmountMinor: 5000,
                currencyCode: "BRL",
                categoryId: expCatId,
                competenceDate: "2026-11-01",
                dueDate: "2026-11-05", // past due -> effectiveStatus OVERDUE
              },
            },
          );
          const pendingDto = pending.json.data as Record<string, unknown>;
          const pendingId = pendingDto.id as string;
          assertEquals(pendingDto.effectiveStatus, "OVERDUE");

          const cancelled = await callApi(
            app,
            `/api/v1/entries/${pendingId}/cancel`,
            {
              method: "POST",
              token: anaToken,
              body: { reason: "Serviço não contratado" },
            },
          );
          assertEquals(cancelled.status, 200);
          assertEquals(
            (cancelled.json.data as Record<string, unknown>).status,
            "CANCELLED",
          );

          const editCancelled = await callApi(
            app,
            `/api/v1/entries/${pendingId}`,
            {
              method: "PATCH",
              token: anaToken,
              body: { description: "Tentativa edição" },
            },
          );
          assertEquals(editCancelled.status, 422);

          // Archive an account and confirm new operations are blocked with ACCOUNT_ARCHIVED
          const archAccRes = await callApi(
            app,
            `/api/v1/contexts/${anaPersonalCtxId}/accounts`,
            {
              method: "POST",
              token: anaToken,
              body: {
                name: "Conta Encerrada",
                accountType: "CHECKING",
                currencyCode: "BRL",
                initialBalanceMinor: 10000,
                initialBalanceDate: "2026-11-01",
              },
            },
          );
          const archAccId = (archAccRes.json.data as Record<string, unknown>)
            .id as string;

          const archiveCall = await callApi(
            app,
            `/api/v1/accounts/${archAccId}/archive`,
            {
              method: "POST",
              token: anaToken,
              body: { archived: true },
            },
          );
          assertEquals(archiveCall.status, 200);
          assertEquals(
            (archiveCall.json.data as Record<string, unknown>).status,
            "ARCHIVED",
          );

          const createOnArchived = await callApi(
            app,
            `/api/v1/contexts/${anaPersonalCtxId}/entries`,
            {
              method: "POST",
              token: anaToken,
              body: {
                entryKind: "EXPENSE",
                description: "Em conta arquivada",
                plannedAmountMinor: 1000,
                currencyCode: "BRL",
                categoryId: expCatId,
                expectedAccountId: archAccId,
                competenceDate: "2026-11-27",
                dueDate: "2026-11-27",
              },
            },
          );
          assertEquals(createOnArchived.status, 422);
          assertEquals(
            (createOnArchived.json.error as Record<string, unknown>).code,
            "ACCOUNT_ARCHIVED",
          );
        },
      );

      await t.step(
        "Cenário 12 & RF-021: Conciliação com Auditoria completa e Permissão OWNER vs Operador",
        async () => {
          const accRes = await callApi(
            app,
            `/api/v1/contexts/${anaPersonalCtxId}/accounts`,
            {
              method: "POST",
              token: anaToken,
              body: {
                name: "Conta Conciliação QA",
                accountType: "CHECKING",
                currencyCode: "BRL",
                initialBalanceMinor: 154000, // R$ 1.540,00
                initialBalanceDate: "2026-11-01",
              },
            },
          );
          const reconAccId = (accRes.json.data as Record<string, unknown>)
            .id as string;

          // Invite Operator WITHOUT account:reconcile
          const inv = await callApi(
            app,
            "/api/v1/organizations/current/invitations",
            {
              method: "POST",
              token: anaToken,
              body: {
                email: "operador.qa@alfa.test",
                role: "OPERATOR",
                contextGrants: [
                  {
                    contextId: anaPersonalCtxId,
                    permissions: [
                      "context:read",
                      "account:read",
                      "entry:read",
                      "entry:create",
                    ],
                  },
                ],
              },
            },
          );
          assertEquals(inv.status, 201);
          const tokenOp = (inv.json.data as Record<string, string>).inviteToken;
          assertExists(tokenOp);

          await callApi(app, `/api/v1/invitations/${tokenOp}/accept`, {
            method: "POST",
            body: {
              fullName: "Operador QA",
              password: "OperatorPassword123!",
            },
          });

          const loginOp = await callApi(app, "/api/v1/auth/login", {
            method: "POST",
            body: {
              email: "operador.qa@alfa.test",
              password: "OperatorPassword123!",
            },
          });
          const opToken = (loginOp.json.data as Record<string, unknown>)
            .accessToken as string;

          // Operator CANNOT reconcile without account:reconcile
          const opDenied = await callApi(
            app,
            `/api/v1/accounts/${reconAccId}/reconciliations`,
            {
              method: "POST",
              token: opToken,
              body: {
                referenceDate: "2026-11-27",
                reportedBalanceMinor: 151500,
                impactMode: "OPERATIONAL",
                justification: "Tentativa operador",
              },
            },
          );
          assertEquals(opDenied.status, 403);

          // Owner (Ana) reconciles R$ 1.540,00 -> R$ 1.515,00 (-R$ 25,00)
          const ownerRecon = await callApi(
            app,
            `/api/v1/accounts/${reconAccId}/reconciliations`,
            {
              method: "POST",
              token: anaToken,
              body: {
                referenceDate: "2026-11-27",
                reportedBalanceMinor: 151500,
                impactMode: "OPERATIONAL",
                justification: "Tarifas bancárias não lançadas anteriormente",
              },
            },
          );
          assertEquals(ownerRecon.status, 201);
          const rData = ownerRecon.json.data as Record<string, unknown>;
          assertEquals(rData.newAccountBalanceMinor, 151500);
          const rDto = rData.reconciliation as Record<string, unknown>;
          assertEquals(rDto.calculatedBalanceMinor, 154000);
          assertEquals(rDto.reportedBalanceMinor, 151500);
          assertEquals(rDto.divergenceMinor, -2500);

          // Check audit log entry
          const auditLogs = await callApi(
            app,
            `/api/v1/audit-logs?contextId=${anaPersonalCtxId}&entityType=bank_reconciliation`,
            { token: anaToken },
          );
          assertEquals(auditLogs.status, 200);
          const reconAudit = (
            auditLogs.json.data as Array<Record<string, unknown>>
          ).find((l) => l.entityId === rDto.id);
          assertExists(reconAudit);
          assertExists(reconAudit.actorUserId);
          assertEquals(
            (reconAudit.beforeState as Record<string, unknown>).balanceMinor,
            154000,
          );
          assertEquals(
            (reconAudit.afterState as Record<string, unknown>).balanceMinor,
            151500,
          );
          assertEquals(
            (reconAudit.afterState as Record<string, unknown>).divergenceMinor,
            -2500,
          );
          assertEquals(
            (reconAudit.metadata as Record<string, unknown>).justification,
            "Tarifas bancárias não lançadas anteriormente",
          );
        },
      );

      await t.step(
        "Cenário 13 (Multimoeda Exato + Consolidação + Fallback Feriado) & PD-07 Multi-Org",
        async () => {
          // Fresh dedicated context for clean Cenário 13 assertion
          const fxCtx = await callApi(app, "/api/v1/contexts", {
            method: "POST",
            token: anaToken,
            body: {
              name: "Global FX",
              contextType: "OTHER",
              defaultCurrencyCode: "BRL",
            },
          });
          const fxCtxId = (fxCtx.json.data as Record<string, unknown>)
            .id as string;

          const brlAcc = await callApi(
            app,
            `/api/v1/contexts/${fxCtxId}/accounts`,
            {
              method: "POST",
              token: anaToken,
              body: {
                name: "Conta Brasil",
                accountType: "CHECKING",
                currencyCode: "BRL",
                initialBalanceMinor: 600000, // R$ 6.000,00
                initialBalanceDate: "2026-11-01",
              },
            },
          );
          const brlAccId = (brlAcc.json.data as Record<string, unknown>)
            .id as string;

          const usdAcc = await callApi(
            app,
            `/api/v1/contexts/${fxCtxId}/accounts`,
            {
              method: "POST",
              token: anaToken,
              body: {
                name: "Conta Global",
                accountType: "DIGITAL_WALLET",
                currencyCode: "USD",
                initialBalanceMinor: 0,
                initialBalanceDate: "2026-11-01",
              },
            },
          );
          const usdAccId = (usdAcc.json.data as Record<string, unknown>)
            .id as string;

          // Register rate 1 USD = 5.50 BRL on Friday 2026-11-27
          const rateRes = await callApi(app, "/api/v1/exchange-rates/custom", {
            method: "POST",
            token: anaToken,
            body: {
              baseCurrencyCode: "USD",
              quoteCurrencyCode: "BRL",
              rateDate: "2026-11-27",
              rate: "5.50000000",
            },
          });
          assertEquals(rateRes.status, 201);

          // Query weekend date 2026-11-29 -> fallback to 2026-11-27
          const weekendRate = await callApi(
            app,
            "/api/v1/exchange-rates?base=USD&quote=BRL&date=2026-11-29",
            { token: anaToken },
          );
          assertEquals(weekendRate.status, 200);
          assertEquals(
            (weekendRate.json.data as Record<string, unknown>)
              .isFallbackHoliday,
            true,
          );
          assertEquals(
            (weekendRate.json.data as Record<string, unknown>)
              .effectiveFromDate,
            "2026-11-27",
          );

          // Convert R$ 1.100,00 -> exatos US$ 200,00
          const conv = await callApi(app, "/api/v1/currencies/convert", {
            method: "POST",
            token: anaToken,
            body: {
              amountMinor: 110000,
              fromCurrency: "BRL",
              toCurrency: "USD",
              date: "2026-11-27",
            },
          });
          assertEquals(conv.status, 200);
          assertEquals(
            (conv.json.data as Record<string, unknown>).targetAmountMinor,
            20000,
          );

          // Transfer R$ 1.100,00 from Conta Brasil (BRL) to Conta Global (USD)
          const fxTransfer = await callApi(app, "/api/v1/transfers", {
            method: "POST",
            token: anaToken,
            body: {
              sourceAccountId: brlAccId,
              targetAccountId: usdAccId,
              sourceAmountMinor: 110000,
              transferDate: "2026-11-27",
              description: "Remessa USD",
            },
          });
          assertEquals(fxTransfer.status, 201);
          assertEquals(
            ((fxTransfer.json.data as Record<string, unknown>)
              .transfer as Record<string, unknown>).targetAmountMinor,
            20000,
          );

          // Verify individual balances: BRL R$ 4.900,00 and USD US$ 200,00
          const brlBal = await callApi(
            app,
            `/api/v1/accounts/${brlAccId}/balance?asOfDate=2026-11-27`,
            { token: anaToken },
          );
          const usdBal = await callApi(
            app,
            `/api/v1/accounts/${usdAccId}/balance?asOfDate=2026-11-27`,
            { token: anaToken },
          );
          assertEquals(
            (brlBal.json.data as Record<string, unknown>).balanceMinor,
            490000,
          );
          assertEquals(
            (usdBal.json.data as Record<string, unknown>).balanceMinor,
            20000,
          );

          // Consolidated summary for Global FX context in BRL MUST equal exact R$ 6.000,00 (600000) and 0 income/expense!
          const fxConsolidated = await callApi(
            app,
            `/api/v1/contexts/consolidated/summary?contextIds=${fxCtxId}&targetCurrency=BRL&asOfDate=2026-11-27`,
            { token: anaToken },
          );
          assertEquals(fxConsolidated.status, 200);
          const fxSum = fxConsolidated.json.data as Record<string, unknown>;
          assertEquals(fxSum.consolidatedBankBalanceMinor, 600000);
          assertEquals(fxSum.consolidatedIncomeMinor, 0);
          assertEquals(fxSum.consolidatedExpenseMinor, 0);

          // PD-07: Invite Bruno (already user in Org Beta) to Org Alfa and switch organization
          const inviteBruno = await callApi(
            app,
            "/api/v1/organizations/current/invitations",
            {
              method: "POST",
              token: anaToken,
              body: {
                email: "bruno.qa@beta.test",
                role: "VIEWER",
                contextGrants: [
                  {
                    contextId: fxCtxId,
                    permissions: ["context:read", "account:read"],
                  },
                ],
              },
            },
          );
          assertEquals(inviteBruno.status, 201);
          const brunoInvToken =
            (inviteBruno.json.data as Record<string, string>).inviteToken;
          assertExists(brunoInvToken);

          const acceptBruno = await callApi(
            app,
            `/api/v1/invitations/${brunoInvToken}/accept`,
            {
              method: "POST",
              body: {},
            },
          );
          assertEquals(acceptBruno.status, 200);

          // Bruno switches to Org Alfa
          const sw = await callApi(app, "/api/v1/auth/switch-organization", {
            method: "POST",
            token: brunoToken,
            body: { organizationId: anaOrgId },
          });
          assertEquals(sw.status, 200);
          const switchedToken = (sw.json.data as Record<string, unknown>)
            .accessToken as string;
          assertNotEquals(switchedToken, brunoToken);

          // With switched token, Bruno sees ONLY fxCtxId in Org Alfa and CANNOT access his Org Beta account without switching back
          const brunoAlfaCtxs = await callApi(app, "/api/v1/contexts", {
            token: switchedToken,
          });
          assertEquals(brunoAlfaCtxs.status, 200);
          const brunoAlfaCtxList = brunoAlfaCtxs.json.data as Array<
            Record<string, unknown>
          >;
          assertEquals(brunoAlfaCtxList.length, 1);
          assertEquals(brunoAlfaCtxList[0].id, fxCtxId);

          const crossAfterSwitch = await callApi(
            app,
            `/api/v1/accounts/${brunoAccountId}`,
            { token: switchedToken, orgId: anaOrgId },
          );
          assertEquals(crossAfterSwitch.status, 404);
          assertNotEquals(anaOrgId, brunoOrgId);
        },
      );
    } finally {
      if (appDb) await appDb.close();
      await pg.stop();
      await Deno.remove(storageDir, { recursive: true }).catch(() => {});
    }
  },
});

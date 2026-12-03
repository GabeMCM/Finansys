import { assert, assertEquals, assertExists } from "@std/assert";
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
  idempotencyKey?: string;
  body?: unknown;
}

async function callApi(
  app: Hono<AppEnv>,
  path: string,
  opts: ApiCallOptions = {},
): Promise<{ status: number; json: Record<string, unknown> }> {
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
  if (opts.idempotencyKey) {
    headers.set("Idempotency-Key", opts.idempotencyKey);
  }

  const req = new Request(`http://localhost${path}`, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });

  const res = await app.fetch(req);
  const text = await res.text();
  const json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  return { status: res.status, json };
}

Deno.test({
  name:
    "QA TASK-003 Gherkin Homologation (Cenários 04, 05, 06, 07, 09 exatos via endpoints reais)",
  sanitizeOps: false,
  sanitizeResources: false,
  async fn(t) {
    const pg = await startEphemeralPostgres();
    const storageDir = await Deno.makeTempDir({ prefix: "cf_qa_reserves_" });
    let appDb: DbConnection | undefined;

    try {
      const config = loadConfig({
        APP_ENV: "test",
        DATABASE_URL: pg.appUrl,
        ADMIN_DATABASE_URL: pg.adminUrl,
        JWT_SECRET: "qa-task003-jwt-secret-at-least-32-chars",
        CORS_ORIGIN: "http://localhost:5173",
        COOKIE_SECURE: "false",
        STORAGE_DIR: storageDir,
      });

      appDb = createDbConnection(pg.appUrl, { max: 5 });
      const clock = new FixedClock("2026-11-30T12:00:00Z");
      const { app } = createApp({ db: appDb, config, clock });

      const reg = await callApi(app, "/api/v1/auth/register", {
        method: "POST",
        body: {
          fullName: "Maria QA Reservas",
          email: "maria.qa@reserves.test",
          password: "Password!1234",
          organizationName: "Org QA Reservas",
          baseCurrencyCode: "BRL",
        },
      });
      assertEquals(reg.status, 201);
      const regData = reg.json.data as Record<string, unknown>;
      const token = regData.accessToken as string;
      const orgId = (regData.activeOrganization as Record<string, string>).id;

      await t.step(
        "Cenário 04 (Zero Dupla Contagem): Quitar IPTU R$ 1.200 com reserva preserva Saldo Livre R$ 3.800 e DRE único",
        async () => {
          const ctxRes = await callApi(app, "/api/v1/contexts", {
            method: "POST",
            token,
            orgId,
            body: {
              name: "Cenário 04 Pessoal",
              contextType: "PERSONAL",
              defaultCurrencyCode: "BRL",
              seedDefaultCategories: true,
            },
          });
          assertEquals(ctxRes.status, 201);
          const ctxId = (ctxRes.json.data as Record<string, string>).id;

          const catsRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/categories?nature=EXPENSE`,
            { token, orgId },
          );
          const expCatId =
            (catsRes.json.data as Array<Record<string, string>>)[0].id;

          const ccRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/accounts`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                name: "Conta Corrente",
                accountType: "CHECKING",
                currencyCode: "BRL",
                initialBalanceMinor: 500_000,
                initialBalanceDate: "2026-01-01",
                isLiquid: true,
              },
            },
          );
          const ccId = (ccRes.json.data as Record<string, string>).id;

          const resIptu = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/reserves`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                name: "IPTU",
                initialContribution: {
                  mode: "VIRTUAL",
                  amountMinor: 120_000,
                  movementDate: "2026-11-10",
                },
              },
            },
          );
          assertEquals(resIptu.status, 201);
          const iptuReserveId =
            (resIptu.json.data as Record<string, string>).id;

          const iptuEntry = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: "IPTU Parcela Única",
                currencyCode: "BRL",
                plannedAmountMinor: 120_000,
                categoryId: expCatId,
                competenceDate: "2026-11-15",
                dueDate: "2026-11-15",
                initialStatus: "PENDING",
              },
            },
          );
          assertEquals(iptuEntry.status, 201);
          const iptuEntryId =
            (iptuEntry.json.data as Record<string, string>).id;

          const util = await callApi(
            app,
            `/api/v1/reserves/${iptuReserveId}/utilize-expense`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                reserveAmountMinor: 120_000,
                totalSettlementAmountMinor: 120_000,
                paymentAccountId: ccId,
                settlementDate: "2026-11-15",
                mode: "FINAL",
                existingEntryId: iptuEntryId,
              },
            },
          );
          assertEquals(util.status, 201);

          const balSummary = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/balances-summary?asOfDate=2026-11-15`,
            { token, orgId },
          );
          assertEquals(balSummary.status, 200);
          const bs = balSummary.json.data as Record<string, unknown>;
          assertEquals(bs.bankBalanceMinor, 380_000);
          assertEquals(bs.reservedBalanceMinor, 0);
          assertEquals(bs.committedBalanceMinor, 0);
          assertEquals(bs.freeBalanceMinor, 380_000);

          const dre = await callApi(
            app,
            `/api/v1/contexts/consolidated/summary?contextIds=${ctxId}&asOfDate=2026-11-30`,
            { token, orgId },
          );
          assertEquals(dre.status, 200);
          assertEquals(
            (dre.json.data as Record<string, unknown>).consolidatedExpenseMinor,
            120_000,
          );
        },
      );

      await t.step(
        "Cenário 05 (Quatro Saldos exato em 2026-11-15): Bancário 10k, Reservado 3k, Comprometido 2.5k => Livre 4.5k",
        async () => {
          const ctxRes = await callApi(app, "/api/v1/contexts", {
            method: "POST",
            token,
            orgId,
            body: {
              name: "Cenário 05 Empresa",
              contextType: "BUSINESS",
              defaultCurrencyCode: "BRL",
              seedDefaultCategories: true,
            },
          });
          const ctxId = (ctxRes.json.data as Record<string, string>).id;

          const catsRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/categories?nature=EXPENSE`,
            { token, orgId },
          );
          const expCatId =
            (catsRes.json.data as Array<Record<string, string>>)[0].id;

          const accRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/accounts`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                name: "Conta Empresa",
                accountType: "CHECKING",
                currencyCode: "BRL",
                initialBalanceMinor: 1_050_000, // 10.500 initial - 500 partial = 10.000 bank
                initialBalanceDate: "2026-11-01",
                isLiquid: true,
              },
            },
          );
          const accId = (accRes.json.data as Record<string, string>).id;

          // R$ 3.000,00 em reservas ativas
          await callApi(app, `/api/v1/contexts/${ctxId}/reserves`, {
            method: "POST",
            token,
            orgId,
            body: {
              name: "Reserva Operacional",
              initialContribution: {
                mode: "VIRTUAL",
                amountMinor: 300_000,
                movementDate: "2026-11-01",
              },
            },
          });

          // Fornecedor A: atrasada (PENDING) R$ 1.000,00 due 2026-11-05
          await callApi(app, `/api/v1/contexts/${ctxId}/entries`, {
            method: "POST",
            token,
            orgId,
            body: {
              entryKind: "EXPENSE",
              description: "Fornecedor A",
              currencyCode: "BRL",
              plannedAmountMinor: 100_000,
              categoryId: expCatId,
              competenceDate: "2026-11-01",
              dueDate: "2026-11-05",
              initialStatus: "PENDING",
            },
          });

          // Aluguel: R$ 2.000,00 com R$ 500,00 liquidado parcialmente -> restante R$ 1.500,00 due 2026-11-25
          const aluguelRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: "Aluguel",
                currencyCode: "BRL",
                plannedAmountMinor: 200_000,
                categoryId: expCatId,
                competenceDate: "2026-11-01",
                dueDate: "2026-11-25",
                initialStatus: "PENDING",
              },
            },
          );
          const aluguelId = (aluguelRes.json.data as Record<string, string>).id;
          await callApi(app, `/api/v1/entries/${aluguelId}/settle`, {
            method: "POST",
            token,
            orgId,
            body: {
              accountId: accId,
              amountMinor: 50_000,
              settlementDate: "2026-11-10",
              mode: "PARTIAL",
            },
          });

          // Energia Próximo Mês: PENDING R$ 400,00 due 2026-12-10 (fora do horizonte)
          await callApi(app, `/api/v1/contexts/${ctxId}/entries`, {
            method: "POST",
            token,
            orgId,
            body: {
              entryKind: "EXPENSE",
              description: "Energia Próximo Mês",
              currencyCode: "BRL",
              plannedAmountMinor: 40_000,
              categoryId: expCatId,
              competenceDate: "2026-12-01",
              dueDate: "2026-12-10",
              initialStatus: "PENDING",
            },
          });

          // Seguro Previsto: PLANNED R$ 600,00 due 2026-11-28 (fora de comprometido)
          await callApi(app, `/api/v1/contexts/${ctxId}/entries`, {
            method: "POST",
            token,
            orgId,
            body: {
              entryKind: "EXPENSE",
              description: "Seguro Previsto",
              currencyCode: "BRL",
              plannedAmountMinor: 60_000,
              categoryId: expCatId,
              competenceDate: "2026-11-01",
              dueDate: "2026-11-28",
              initialStatus: "PLANNED",
            },
          });

          const summary = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/balances-summary?asOfDate=2026-11-15`,
            { token, orgId },
          );
          assertEquals(summary.status, 200);
          const d = summary.json.data as Record<string, unknown>;
          assertEquals(d.bankBalanceMinor, 1_000_000);
          assertEquals(d.reservedBalanceMinor, 300_000);
          assertEquals(d.committedBalanceMinor, 250_000);
          assertEquals(d.freeBalanceMinor, 450_000);
        },
      );

      await t.step(
        "Cenário 06 (Nível 1 via despesa real não-bloqueante) & Cenário 07 (Nível 2 via despesa emergencial)",
        async () => {
          // Cenário 06: CC R$ 3.000, Poupança R$ 2.000, Reserva R$ 2.000 na Poupança; despesa R$ 450 na Poupança
          const ctx6Res = await callApi(app, "/api/v1/contexts", {
            method: "POST",
            token,
            orgId,
            body: {
              name: "Cenário 06",
              contextType: "PERSONAL",
              defaultCurrencyCode: "BRL",
              seedDefaultCategories: true,
            },
          });
          const ctx6Id = (ctx6Res.json.data as Record<string, string>).id;
          const cats6 = await callApi(
            app,
            `/api/v1/contexts/${ctx6Id}/categories?nature=EXPENSE`,
            { token, orgId },
          );
          const cat6Id =
            (cats6.json.data as Array<Record<string, string>>)[0].id;

          await callApi(app, `/api/v1/contexts/${ctx6Id}/accounts`, {
            method: "POST",
            token,
            orgId,
            body: {
              name: "Conta Corrente",
              accountType: "CHECKING",
              currencyCode: "BRL",
              initialBalanceMinor: 300_000,
              initialBalanceDate: "2026-01-01",
              isLiquid: true,
            },
          });
          const poupRes = await callApi(
            app,
            `/api/v1/contexts/${ctx6Id}/accounts`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                name: "Poupança",
                accountType: "SAVINGS",
                currencyCode: "BRL",
                initialBalanceMinor: 200_000,
                initialBalanceDate: "2026-01-01",
                isLiquid: true,
              },
            },
          );
          const poupId = (poupRes.json.data as Record<string, string>).id;

          await callApi(app, `/api/v1/contexts/${ctx6Id}/reserves`, {
            method: "POST",
            token,
            orgId,
            body: {
              name: "Reserva de Emergência",
              linkedAccountId: poupId,
              initialContribution: {
                mode: "VIRTUAL",
                amountMinor: 200_000,
                movementDate: "2026-11-10",
              },
            },
          });

          // Register & settle R$ 450,00 directly from Poupança -> MUST NOT BLOCK and MUST emit Level 1 warning!
          const exp6 = await callApi(
            app,
            `/api/v1/contexts/${ctx6Id}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: "Despesa debitada da Poupança",
                currencyCode: "BRL",
                plannedAmountMinor: 45_000,
                categoryId: cat6Id,
                competenceDate: "2026-11-27",
                dueDate: "2026-11-27",
                immediateSettlement: {
                  accountId: poupId,
                  settledAmountMinor: 45_000,
                  settlementDate: "2026-11-27",
                },
              },
            },
          );
          assertEquals(exp6.status, 201);
          const w6 = ((exp6.json.meta as Record<string, unknown>).warnings ??
            []) as Array<
              Record<string, unknown>
            >;
          const level1 = w6.find((w) =>
            w.code === "UNCOVERED_RESERVE_ACCOUNT" && w.accountId === poupId
          );
          assertExists(level1);
          assertEquals(level1.deficitMinor, 45_000);
          assert(
            !w6.some((w) => w.code === "UNCOVERED_RESERVE_CONTEXT"),
            "Context total R$ 4.550 > R$ 2.000, so Level 2 should not fire",
          );

          // Cenário 07: CC R$ 2.500, Reserva global R$ 2.500 -> despesa emergencial R$ 600 -> CC R$ 1.900, Free -R$ 600, Nível 2 déficit R$ 600
          const ctx7Res = await callApi(app, "/api/v1/contexts", {
            method: "POST",
            token,
            orgId,
            body: {
              name: "Cenário 07",
              contextType: "PERSONAL",
              defaultCurrencyCode: "BRL",
              seedDefaultCategories: true,
            },
          });
          const ctx7Id = (ctx7Res.json.data as Record<string, string>).id;
          const cats7 = await callApi(
            app,
            `/api/v1/contexts/${ctx7Id}/categories?nature=EXPENSE`,
            { token, orgId },
          );
          const cat7Id =
            (cats7.json.data as Array<Record<string, string>>)[0].id;

          const cc7Res = await callApi(
            app,
            `/api/v1/contexts/${ctx7Id}/accounts`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                name: "Conta Corrente",
                accountType: "CHECKING",
                currencyCode: "BRL",
                initialBalanceMinor: 250_000,
                initialBalanceDate: "2026-01-01",
                isLiquid: true,
              },
            },
          );
          const cc7Id = (cc7Res.json.data as Record<string, string>).id;

          await callApi(app, `/api/v1/contexts/${ctx7Id}/reserves`, {
            method: "POST",
            token,
            orgId,
            body: {
              name: "Reserva Global",
              initialContribution: {
                mode: "VIRTUAL",
                amountMinor: 250_000,
                movementDate: "2026-11-10",
              },
            },
          });

          const exp7 = await callApi(
            app,
            `/api/v1/contexts/${ctx7Id}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: "Despesa Emergencial",
                currencyCode: "BRL",
                plannedAmountMinor: 60_000,
                categoryId: cat7Id,
                competenceDate: "2026-11-27",
                dueDate: "2026-11-27",
                immediateSettlement: {
                  accountId: cc7Id,
                  settledAmountMinor: 60_000,
                  settlementDate: "2026-11-27",
                },
              },
            },
          );
          assertEquals(exp7.status, 201);
          const w7 = ((exp7.json.meta as Record<string, unknown>).warnings ??
            []) as Array<
              Record<string, unknown>
            >;
          const level2 = w7.find((w) => w.code === "UNCOVERED_RESERVE_CONTEXT");
          assertExists(level2);
          assertEquals(level2.deficitMinor, 60_000);

          const sum7 = await callApi(
            app,
            `/api/v1/contexts/${ctx7Id}/balances-summary?asOfDate=2026-11-27`,
            { token, orgId },
          );
          assertEquals(
            (sum7.json.data as Record<string, unknown>).bankBalanceMinor,
            190_000,
          );
          assertEquals(
            (sum7.json.data as Record<string, unknown>).freeBalanceMinor,
            -60_000,
          );
        },
      );

      await t.step(
        "Cenário 09: Cancelamento seguro com devolução atômica ao Saldo Livre + auditoria",
        async () => {
          const ctx9Res = await callApi(app, "/api/v1/contexts", {
            method: "POST",
            token,
            orgId,
            body: {
              name: "Cenário 09",
              contextType: "PERSONAL",
              defaultCurrencyCode: "BRL",
            },
          });
          const ctx9Id = (ctx9Res.json.data as Record<string, string>).id;

          await callApi(app, `/api/v1/contexts/${ctx9Id}/accounts`, {
            method: "POST",
            token,
            orgId,
            body: {
              name: "Conta Única",
              accountType: "CHECKING",
              currencyCode: "BRL",
              initialBalanceMinor: 100_000,
              initialBalanceDate: "2026-01-01",
              isLiquid: true,
            },
          });

          const resCar = await callApi(
            app,
            `/api/v1/contexts/${ctx9Id}/reserves`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                name: "Manutenção Carro",
                initialContribution: {
                  mode: "VIRTUAL",
                  amountMinor: 80_000,
                  movementDate: "2026-11-10",
                },
              },
            },
          );
          const carId = (resCar.json.data as Record<string, string>).id;

          // Attempt redeem R$ 950,00 -> 422 RESERVE_INSUFFICIENT_BALANCE
          const over = await callApi(app, `/api/v1/reserves/${carId}/redeem`, {
            method: "POST",
            token,
            orgId,
            body: { amountMinor: 95_000, movementDate: "2026-11-27" },
          });
          assertEquals(over.status, 422);
          assertEquals(
            (over.json.error as Record<string, unknown>).code,
            "RESERVE_INSUFFICIENT_BALANCE",
          );

          // Cancel with RETURN_TO_FREE
          const cancelled = await callApi(
            app,
            `/api/v1/reserves/${carId}/cancel`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                remainingBalanceAction: "RETURN_TO_FREE",
                reason: "Troca de veículo",
              },
            },
          );
          assertEquals(cancelled.status, 200);
          assertEquals(
            (cancelled.json.data as Record<string, unknown>).status,
            "CANCELLED",
          );
          assertEquals(
            (cancelled.json.data as Record<string, unknown>)
              .accumulatedBalanceMinor,
            0,
          );

          // Audit log recorded RESERVE_CANCELLED
          const auditRes = await callApi(
            app,
            `/api/v1/audit-logs?contextId=${ctx9Id}&entityType=financial_reserve`,
            { token, orgId },
          );
          assertEquals(auditRes.status, 200);
          const logs = auditRes.json.data as Array<Record<string, unknown>>;
          assert(logs.some((l) => l.action === "RESERVE_CANCELLED"));
        },
      );
    } finally {
      await appDb?.close();
      await pg.stop();
      await Deno.remove(storageDir, { recursive: true }).catch(() => {});
    }
  },
});

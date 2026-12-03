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
): Promise<{
  status: number;
  text: string;
  json: Record<string, unknown>;
}> {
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
  let json: Record<string, unknown> = {};
  if (
    text &&
    (res.headers.get("content-type")?.includes("application/json") ?? false)
  ) {
    json = JSON.parse(text) as Record<string, unknown>;
  }
  return { status: res.status, text, json };
}

Deno.test({
  name:
    "QA TASK-005 Gherkin Homologation (Cenários 03, 04, 06 & 10 end-to-end via PostgreSQL 18 + HTTP API)",
  sanitizeOps: false,
  sanitizeResources: false,
  async fn(t) {
    const pg = await startEphemeralPostgres();
    const storageDir = await Deno.makeTempDir({ prefix: "cf_qa_task005_" });

    let appDb: DbConnection | undefined;
    let adminDb: DbConnection | undefined;

    try {
      const config = loadConfig({
        APP_ENV: "test",
        DATABASE_URL: pg.appUrl,
        ADMIN_DATABASE_URL: pg.adminUrl,
        JWT_SECRET: "qa-task005-integration-test-jwt-secret-32-chars",
        CORS_ORIGIN: "http://localhost:5173",
        COOKIE_SECURE: "false",
        STORAGE_DIR: storageDir,
      });

      appDb = createDbConnection(pg.appUrl, { max: 8 });
      adminDb = createDbConnection(pg.adminUrl, { max: 2 });

      const clock = new FixedClock("2026-11-15T12:00:00Z");
      const { app } = createApp({ db: appDb, config, clock });

      const regAna = await callApi(app, "/api/v1/auth/register", {
        method: "POST",
        body: {
          fullName: "Ana Alfa",
          email: "ana.qa5@alfa.test",
          password: "Password!1234",
          organizationName: "Organização Alfa QA",
          baseCurrencyCode: "BRL",
          initialContextName: "Empresa Alfa",
        },
      });
      assertEquals(regAna.status, 201);
      const anaData = regAna.json.data as Record<string, unknown>;
      const anaToken = anaData.accessToken as string;
      const alfaOrgId =
        (anaData.activeOrganization as Record<string, string>).id;

      const regBruno = await callApi(app, "/api/v1/auth/register", {
        method: "POST",
        body: {
          fullName: "Bruno Beta",
          email: "bruno.qa5@beta.test",
          password: "Password!1234",
          organizationName: "Organização Beta QA",
          baseCurrencyCode: "BRL",
          initialContextName: "Empresa Beta",
        },
      });
      assertEquals(regBruno.status, 201);
      const brunoData = regBruno.json.data as Record<string, unknown>;
      const brunoToken = brunoData.accessToken as string;
      const betaOrgId =
        (brunoData.activeOrganization as Record<string, string>).id;

      const betaCtxRes = await callApi(app, "/api/v1/contexts", {
        token: brunoToken,
        orgId: betaOrgId,
      });
      const betaContextId =
        (betaCtxRes.json.data as Array<Record<string, string>>)[0].id;

      const alfaCtxRes = await callApi(app, "/api/v1/contexts", {
        token: anaToken,
        orgId: alfaOrgId,
      });
      const alfaContextId =
        (alfaCtxRes.json.data as Array<Record<string, string>>)[0].id;

      // Helper to create an isolated context with checking account and seeded categories
      const setupContext = async (
        name: string,
        initialBalanceMinor: number,
      ) => {
        const ctxRes = await callApi(app, "/api/v1/contexts", {
          method: "POST",
          token: anaToken,
          orgId: alfaOrgId,
          body: {
            name,
            contextType: "BUSINESS",
            defaultCurrencyCode: "BRL",
            timezone: "America/Sao_Paulo",
            seedDefaultCategories: true,
          },
        });
        assertEquals(ctxRes.status, 201);
        const contextId = (ctxRes.json.data as Record<string, string>).id;

        const accRes = await callApi(
          app,
          `/api/v1/contexts/${contextId}/accounts`,
          {
            method: "POST",
            token: anaToken,
            orgId: alfaOrgId,
            body: {
              name: `Conta ${name}`,
              accountType: "CHECKING",
              currencyCode: "BRL",
              initialBalanceMinor,
              initialBalanceDate: "2026-01-01",
              isLiquid: true,
            },
          },
        );
        assertEquals(accRes.status, 201);
        const accountId = (accRes.json.data as Record<string, string>).id;

        const catsRes = await callApi(
          app,
          `/api/v1/contexts/${contextId}/categories`,
          { token: anaToken, orgId: alfaOrgId },
        );
        assertEquals(catsRes.status, 200);
        const cats = catsRes.json.data as Array<Record<string, string>>;
        const incomeCategoryId = cats.find((c) => c.nature === "INCOME")!.id;
        const expenseCategoryId = cats.find((c) => c.nature === "EXPENSE")!.id;

        return { contextId, accountId, incomeCategoryId, expenseCategoryId };
      };

      await t.step(
        "Cenário 03: Cartão de crédito no DRE pelo vencimento da fatura, pagamento parcial neutro e encargos de rolagem em Despesas Financeiras",
        async () => {
          const { contextId, accountId, expenseCategoryId } =
            await setupContext("Cenário 03 DRE Cartão", 500_000);

          const cardRes = await callApi(
            app,
            `/api/v1/contexts/${contextId}/credit-cards`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Cartão Corporativo",
                creditLimitMinor: 500_000,
                closingDay: 20,
                dueDay: 5,
                defaultMonthlyInterestRate: "10.0",
                defaultFineRate: "2.0",
                defaultIofAdditionalRate: "0.38",
                defaultIofDailyRate: "0.0082",
              },
            },
          );
          assertEquals(cardRes.status, 201);
          const cardId = (cardRes.json.data as Record<string, string>).id;

          // Compra de R$ 1.000,00 em 2026-01-25 (após fechamento dia 20/01 -> fatura de fev fechando 20/02, vencimento 2026-03-05)
          const purchRes = await callApi(
            app,
            `/api/v1/credit-cards/${cardId}/purchases`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                description: "Equipamentos",
                originalAmountMinor: 100_000,
                installmentsCount: 1,
                purchaseDate: "2026-01-25",
                categoryId: expenseCategoryId,
              },
            },
          );
          assertEquals(purchRes.status, 201);

          const invListRes = await callApi(
            app,
            `/api/v1/credit-cards/${cardId}/invoices?fromYearMonth=2026-03&toYearMonth=2026-03`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(invListRes.status, 200);
          const marInvoice =
            (invListRes.json.data as Array<Record<string, unknown>>)[0];
          assertEquals(marInvoice.dueDate, "2026-03-05");

          const closeRes = await callApi(
            app,
            `/api/v1/credit-card-invoices/${marInvoice.id}/close`,
            { method: "POST", token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(closeRes.status, 200);

          // Pagamento parcial R$ 600,00 + Rolagem R$ 400,00 com R$ 48,00 exatos de encargos para 2026-04-05
          const rollRes = await callApi(
            app,
            `/api/v1/credit-card-invoices/${marInvoice.id}/rollover`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              idempotencyKey: "qa5-c03-rollover",
              body: {
                accountId,
                paidAmountMinor: 60_000,
                paymentDate: "2026-03-05",
                fineMinor: 800,
                interestMinor: 3_750,
                iofAdditionalMinor: 150,
                iofDailyMinor: 100, // total charges = 4.800 (R$ 48,00)
              },
            },
          );
          assertEquals(rollRes.status, 200);

          const dreRes = await callApi(
            app,
            `/api/v1/reporting/dre?contextIds=${contextId}&fromYearMonth=2026-01&toYearMonth=2026-04&granularity=MONTHLY&mode=EFFECTIVE_COMPETENCE`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(dreRes.status, 200);
          const dre = dreRes.json.data as {
            columns: string[];
            lines: Array<{
              key: string;
              monthlyAmountsMinor: Record<string, number>;
              totalMinor: number;
            }>;
          };

          const opExp = dre.lines.find((l) =>
            l.key === "OPERATIONAL_EXPENSES"
          )!;
          const finExp = dre.lines.find((l) => l.key === "FINANCIAL_EXPENSE")!;
          const netRes = dre.lines.find((l) =>
            l.key === "NET_OPERATIONAL_RESULT"
          )!;

          // Janeiro e Fevereiro = R$ 0,00
          assertEquals(netRes.monthlyAmountsMinor["2026-01"], 0);
          assertEquals(netRes.monthlyAmountsMinor["2026-02"], 0);
          // Março = exclusivamente -R$ 1.000,00 (sem duplicar os R$ 600,00 do pagamento)
          assertEquals(opExp.monthlyAmountsMinor["2026-03"], 100_000);
          assertEquals(netRes.monthlyAmountsMinor["2026-03"], -100_000);
          // Abril = exclusivamente R$ 48,00 em Despesas Financeiras (ignorando R$ 400,00 do principal rolado)
          assertEquals(opExp.monthlyAmountsMinor["2026-04"], 0);
          assertEquals(finExp.monthlyAmountsMinor["2026-04"], 4_800);
          assertEquals(netRes.monthlyAmountsMinor["2026-04"], -4_800);
          assertEquals(netRes.totalMinor, -104_800);
        },
      );

      await t.step(
        "Cenário 04: Transferência, aporte em reserva e conciliação patrimonial neutra não distorcem o DRE; conciliação operacional entra",
        async () => {
          const { contextId, accountId, incomeCategoryId, expenseCategoryId } =
            await setupContext("Cenário 04 Neutralidade", 500_000);

          const savingsRes = await callApi(
            app,
            `/api/v1/contexts/${contextId}/accounts`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Conta Reserva Pessoal",
                accountType: "SAVINGS",
                currencyCode: "BRL",
                initialBalanceMinor: 100_000,
                initialBalanceDate: "2026-01-01",
                isLiquid: true,
              },
            },
          );
          assertEquals(savingsRes.status, 201);
          const savingsAccountId =
            (savingsRes.json.data as Record<string, string>).id;

          // Receita salarial R$ 6.000,00 (600.000)
          const incEntry = await callApi(
            app,
            `/api/v1/contexts/${contextId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "INCOME",
                description: "Salário Mensal",
                plannedAmountMinor: 600_000,
                currencyCode: "BRL",
                categoryId: incomeCategoryId,
                competenceDate: "2026-11-05",
                dueDate: "2026-11-05",
              },
            },
          );
          const incId = (incEntry.json.data as Record<string, string>).id;
          assertEquals(
            (
              await callApi(app, `/api/v1/entries/${incId}/settle`, {
                method: "POST",
                token: anaToken,
                orgId: alfaOrgId,
                body: {
                  accountId,
                  amountMinor: 600_000,
                  settlementDate: "2026-11-05",
                  mode: "FINAL",
                },
              })
            ).status,
            200,
          );

          // Despesa Moradia R$ 2.000,00 (200.000)
          const expEntry = await callApi(
            app,
            `/api/v1/contexts/${contextId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "Moradia",
                plannedAmountMinor: 200_000,
                currencyCode: "BRL",
                categoryId: expenseCategoryId,
                competenceDate: "2026-11-10",
                dueDate: "2026-11-10",
              },
            },
          );
          const expId = (expEntry.json.data as Record<string, string>).id;
          assertEquals(
            (
              await callApi(app, `/api/v1/entries/${expId}/settle`, {
                method: "POST",
                token: anaToken,
                orgId: alfaOrgId,
                body: {
                  accountId,
                  amountMinor: 200_000,
                  settlementDate: "2026-11-10",
                  mode: "FINAL",
                },
              })
            ).status,
            200,
          );

          // Transferência R$ 1.500,00 (150.000) -> NEUTRA no DRE
          const trRes = await callApi(app, "/api/v1/transfers", {
            method: "POST",
            token: anaToken,
            orgId: alfaOrgId,
            body: {
              sourceAccountId: accountId,
              targetAccountId: savingsAccountId,
              sourceAmountMinor: 150_000,
              targetAmountMinor: 150_000,
              transferDate: "2026-11-12",
              description: "Transferência para poupança",
            },
          });
          assertEquals(trRes.status, 201);

          // Aporte virtual em reserva "Viagem" R$ 1.000,00 (100.000) -> NEUTRO no DRE
          const resCreate = await callApi(
            app,
            `/api/v1/contexts/${contextId}/reserves`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Viagem",
                currencyCode: "BRL",
                linkedAccountId: accountId,
              },
            },
          );
          assertEquals(resCreate.status, 201);
          const reserveId = (resCreate.json.data as Record<string, string>).id;

          const resContrib = await callApi(
            app,
            `/api/v1/reserves/${reserveId}/contribute`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                mode: "VIRTUAL",
                amountMinor: 100_000,
                movementDate: "2026-11-15",
                description: "Aporte mensal viagem",
              },
            },
          );
          assertEquals(resContrib.status, 201);

          // Conciliação PATRIMONIAL_NEUTRAL na poupança (-5.000 = 250.000 - 5.000 = 245.000) -> NEUTRA no DRE
          const recNeutral = await callApi(
            app,
            `/api/v1/accounts/${savingsAccountId}/reconciliations`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                referenceDate: "2026-11-18",
                reportedBalanceMinor: 245_000,
                impactMode: "PATRIMONIAL_NEUTRAL",
                justification: "Ajuste patrimonial histórico",
              },
            },
          );
          assertEquals(recNeutral.status, 201);

          // Conciliação OPERATIONAL na conta principal (-3.000 = 750.000 - 3.000 = 747.000) -> ENTRA no DRE (+R$ 30,00 despesa)
          const recOp = await callApi(
            app,
            `/api/v1/accounts/${accountId}/reconciliations`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                referenceDate: "2026-11-20",
                reportedBalanceMinor: 747_000,
                impactMode: "OPERATIONAL",
                justification: "Tarifa bancária não lançada",
              },
            },
          );
          assertEquals(recOp.status, 201);

          const dreRes = await callApi(
            app,
            `/api/v1/reporting/dre?contextIds=${contextId}&fromYearMonth=2026-11&toYearMonth=2026-11&granularity=MONTHLY&mode=EFFECTIVE_COMPETENCE`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(dreRes.status, 200);
          const lines = (
            dreRes.json.data as {
              lines: Array<{ key: string; totalMinor: number }>;
            }
          ).lines;
          assertEquals(
            lines.find((l) => l.key === "GROSS_REVENUE")!.totalMinor,
            600_000,
          );
          assertEquals(
            lines.find((l) => l.key === "NET_REVENUE")!.totalMinor,
            600_000,
          );
          assertEquals(
            lines.find((l) => l.key === "OPERATIONAL_EXPENSES")!.totalMinor,
            203_000,
          );
          assertEquals(
            lines.find((l) => l.key === "NET_OPERATIONAL_RESULT")!.totalMinor,
            397_000,
          );
        },
      );

      await t.step(
        "Cenário 06: Detecção automática de risco de caixa negativo, alerta de fatura próxima e estouro orçamentário >100%",
        async () => {
          const { contextId, accountId, incomeCategoryId, expenseCategoryId } =
            await setupContext("Cenário 06 Alertas", 200_000); // R$ 2.000,00

          const today = clock.today("America/Sao_Paulo");
          const currentYm = today.toString().slice(0, 7);

          // Reserva R$ 1.500,00
          const resCreate = await callApi(
            app,
            `/api/v1/contexts/${contextId}/reserves`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Reserva Emergência",
                currencyCode: "BRL",
                linkedAccountId: accountId,
              },
            },
          );
          assertEquals(resCreate.status, 201);
          const reserveId = (resCreate.json.data as Record<string, string>).id;
          assertEquals(
            (
              await callApi(
                app,
                `/api/v1/reserves/${reserveId}/contribute`,
                {
                  method: "POST",
                  token: anaToken,
                  orgId: alfaOrgId,
                  body: {
                    mode: "VIRTUAL",
                    amountMinor: 150_000,
                    movementDate: today.toString(),
                  },
                },
              )
            ).status,
            201,
          );

          // Centro de custo "Marketing" com teto R$ 1.000,00 e realização R$ 1.180,00 (118%) via compra/fatura
          const ccRes = await callApi(
            app,
            `/api/v1/contexts/${contextId}/cost-centers`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Marketing",
                monthlyBudgetLimitMinor: 100_000,
              },
            },
          );
          assertEquals(ccRes.status, 201);
          const ccId = (ccRes.json.data as Record<string, string>).id;

          // Fatura fechada de R$ 2.800,00 vencendo em ~5 dias (para 2026-11-30: closingDay 25, dueDay 5 -> dueDate 2026-12-05)
          const dueIn5 = today.addDays(5);
          const cardRes = await callApi(
            app,
            `/api/v1/contexts/${contextId}/credit-cards`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Cartão Fluxo Crítico",
                creditLimitMinor: 500_000,
                closingDay: Math.min(28, Math.max(1, today.day - 5)),
                dueDay: dueIn5.day,
              },
            },
          );
          assertEquals(cardRes.status, 201);
          const cardId = (cardRes.json.data as Record<string, string>).id;

          // Compra de R$ 2.800,00 direcionada para a fatura que vence em dueIn5
          const pRes = await callApi(
            app,
            `/api/v1/credit-cards/${cardId}/purchases`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                description: "Fornecedores + Campanha",
                originalAmountMinor: 280_000,
                installmentsCount: 1,
                purchaseDate: today.addDays(-10).toString(),
                categoryId: expenseCategoryId,
              },
            },
          );
          assertEquals(pRes.status, 201);
          const items = (pRes.json.data as Record<string, unknown>)
            .items as Array<Record<string, string>>;
          await callApi(
            app,
            `/api/v1/credit-card-invoices/${items[0].invoiceId}/close`,
            { method: "POST", token: anaToken, orgId: alfaOrgId },
          );

          // Despesa em Marketing neste mês = R$ 1.180,00 (118% do orçamento de R$ 1.000,00) ainda pendente (ou em D+15 para não interferir no vale de D+5, com competência hoje)
          const mktRes = await callApi(
            app,
            `/api/v1/contexts/${contextId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "Impulsionamento Marketing",
                plannedAmountMinor: 118_000,
                currencyCode: "BRL",
                categoryId: expenseCategoryId,
                costCenterId: ccId,
                competenceDate: today.toString(),
                dueDate: today.addDays(20).toString(),
              },
            },
          );
          assertEquals(mktRes.status, 201);

          // Recebível previsto de R$ 5.000,00 para D+12 (recupera saldo de -800 para +4.200)
          const recRes = await callApi(
            app,
            `/api/v1/contexts/${contextId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "INCOME",
                description: "Recebimento Contrato",
                plannedAmountMinor: 500_000,
                currencyCode: "BRL",
                categoryId: incomeCategoryId,
                competenceDate: today.toString(),
                dueDate: today.addDays(12).toString(),
              },
            },
          );
          assertEquals(recRes.status, 201);

          const cfRes = await callApi(
            app,
            `/api/v1/reporting/cash-flow/projected?contextIds=${contextId}&horizonDays=30`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(cfRes.status, 200);
          const cf = cfRes.json.data as Record<string, unknown>;
          const risk = cf.negativeRisk as Record<string, unknown>;
          assertEquals(risk.hasNegativeDays, true);
          assertEquals(risk.lowestBankBalanceMinor, -80_000);
          assert((risk.negativeDaysCount as number) >= 1);

          const dashRes = await callApi(
            app,
            `/api/v1/reporting/dashboard?contextIds=${contextId}&from=${currentYm}-01&to=${today.endOfMonth().toString()}`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(dashRes.status, 200);
          const alerts = (dashRes.json.data as Record<string, unknown>)
            .alerts as Array<Record<string, unknown>>;
          assert(alerts.some((a) => a.code === "NEGATIVE_CASH_RISK"));
          assert(alerts.some((a) => a.code === "INVOICE_DUE_SOON"));
          assert(
            alerts.some(
              (a) =>
                a.code === "BUDGET_EXCEEDED_100" &&
                (a.usagePercentBps as number) === 11_800 &&
                (a.amountMinor as number) === 18_000,
            ),
          );
        },
      );

      await t.step(
        "Cenário 10: IDOR entre organizações/contextos em relatórios gera ANOMALOUS_RESOURCE_ACCESS e mensagens 100% humanas",
        async () => {
          const { contextId: pessoalAlfaId } = await setupContext(
            "Pessoal Alfa Restrito",
            100_000,
          );

          // Convida Rafael como OPERATOR apenas em alfaContextId ("Empresa Alfa"), SEM acesso a pessoalAlfaId e SEM report:export
          const invRes = await callApi(
            app,
            "/api/v1/organizations/current/invitations",
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                email: "rafael.op@alfa.test",
                role: "OPERATOR",
                contextGrants: [
                  {
                    contextId: alfaContextId,
                    permissions: ["context:read", "report:read"],
                  },
                ],
              },
            },
          );
          assertEquals(invRes.status, 201);
          const tok = (invRes.json.data as Record<string, string>).inviteToken;
          assertExists(tok);
          assertEquals(
            (
              await callApi(app, `/api/v1/invitations/${tok}/accept`, {
                method: "POST",
                body: {
                  fullName: "Rafael Operador",
                  password: "Password!1234",
                },
              })
            ).status,
            200,
          );
          const loginRaf = await callApi(app, "/api/v1/auth/login", {
            method: "POST",
            body: { email: "rafael.op@alfa.test", password: "Password!1234" },
          });
          assertEquals(loginRaf.status, 200);
          const rafaelToken = (loginRaf.json.data as Record<string, string>)
            .accessToken;

          // 1. Tentar acessar contexto da Organização Beta -> 404 + ANOMALOUS_RESOURCE_ACCESS
          const crossOrgRes = await callApi(
            app,
            `/api/v1/reporting/dre?contextIds=${betaContextId}&fromYearMonth=2026-11&toYearMonth=2026-11`,
            { token: rafaelToken, orgId: alfaOrgId },
          );
          assertEquals(crossOrgRes.status, 404);
          const crossOrgMsg = (crossOrgRes.json.error as Record<string, string>)
            .message;
          assert(!crossOrgMsg.includes(betaContextId));

          // 2. Tentar incluir "Pessoal Alfa Restrito" (mesma org, sem permissão) no Consolidador -> 403 + ANOMALOUS_RESOURCE_ACCESS
          const unauthCtxRes = await callApi(
            app,
            `/api/v1/reporting/consolidated?contextIds=${alfaContextId},${pessoalAlfaId}&fromYearMonth=2026-11&toYearMonth=2026-11`,
            { token: rafaelToken, orgId: alfaOrgId },
          );
          assertEquals(unauthCtxRes.status, 403);
          const unauthCtxMsg = (
            unauthCtxRes.json.error as Record<string, string>
          ).message;
          assert(!unauthCtxMsg.includes(pessoalAlfaId));

          // 3. Exportação CSV/PDF negada ao Operador -> 403 com mensagem humana
          const exportDenied = await callApi(
            app,
            "/api/v1/reporting/export/csv",
            {
              method: "POST",
              token: rafaelToken,
              orgId: alfaOrgId,
              body: {
                reportType: "CASH_FLOW_PROJECTED",
                filters: { contextIds: [alfaContextId], horizonDays: 30 },
              },
            },
          );
          assertEquals(exportDenied.status, 403);

          // Verifica auditoria ANOMALOUS_RESOURCE_ACCESS gravada para ambas tentativas
          const anomalies = await adminDb!.sql<{ entity_id: string }[]>`
            SELECT entity_id
            FROM audit_logs
            WHERE organization_id = ${alfaOrgId}::uuid
              AND action = 'ANOMALOUS_RESOURCE_ACCESS'
              AND entity_type = 'financial_context'
          `;
          const ids = anomalies.map((r) => r.entity_id);
          assert(ids.includes(betaContextId));
          assert(ids.includes(pessoalAlfaId));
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

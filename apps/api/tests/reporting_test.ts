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
  headers: Headers;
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
  return { status: res.status, headers: res.headers, text, json };
}

Deno.test({
  name:
    "Stage 6 Reporting Integration Suite (Cost Centers + RLS, Dashboard, DRE + Drill-down, Realized/Projected Cash Flow, YoY, FX Consolidated + Transfer Elimination, CSV/PDF Exports + RBAC + Audit Logs)",
  sanitizeOps: false,
  sanitizeResources: false,
  async fn(t) {
    const pg = await startEphemeralPostgres();
    const storageDir = await Deno.makeTempDir({ prefix: "cf_reporting_test_" });

    let appDb: DbConnection | undefined;
    let adminDb: DbConnection | undefined;

    try {
      const config = loadConfig({
        APP_ENV: "test",
        DATABASE_URL: pg.appUrl,
        ADMIN_DATABASE_URL: pg.adminUrl,
        JWT_SECRET: "reporting-integration-test-jwt-secret-32-chars",
        CORS_ORIGIN: "http://localhost:5173",
        COOKIE_SECURE: "false",
        STORAGE_DIR: storageDir,
      });

      appDb = createDbConnection(pg.appUrl, { max: 8 });
      adminDb = createDbConnection(pg.adminUrl, { max: 2 });

      const clock = new FixedClock("2026-11-15T12:00:00Z");
      const { app } = createApp({ db: appDb, config, clock });

      // Bootstrap Org Alfa (Ana = OWNER) and Org Beta (Bruno = OWNER)
      const regAna = await callApi(app, "/api/v1/auth/register", {
        method: "POST",
        body: {
          fullName: "Ana Alfa",
          email: "ana.reporting@alfa.test",
          password: "Password!1234",
          organizationName: "Grupo Alfa",
          baseCurrencyCode: "BRL",
          initialContextName: "Pessoal Ana",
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
          email: "bruno.reporting@beta.test",
          password: "Password!1234",
          organizationName: "Grupo Beta",
          baseCurrencyCode: "BRL",
          initialContextName: "Pessoal Bruno",
        },
      });
      assertEquals(regBruno.status, 201);
      const brunoData = regBruno.json.data as Record<string, unknown>;
      const brunoToken = brunoData.accessToken as string;
      const betaOrgId =
        (brunoData.activeOrganization as Record<string, string>).id;

      // Resolve initial PF context of Ana + create PJ USD context
      const pfListRes = await callApi(app, "/api/v1/contexts", {
        token: anaToken,
        orgId: alfaOrgId,
      });
      assertEquals(pfListRes.status, 200);
      const pfContextId =
        (pfListRes.json.data as Array<Record<string, string>>)[0].id;

      const pjRes = await callApi(app, "/api/v1/contexts", {
        method: "POST",
        token: anaToken,
        orgId: alfaOrgId,
        body: {
          name: "Empresa US LLC",
          contextType: "BUSINESS",
          defaultCurrencyCode: "USD",
          timezone: "America/Sao_Paulo",
          seedDefaultCategories: true,
        },
      });
      assertEquals(pjRes.status, 201);
      const pjContextId = (pjRes.json.data as Record<string, string>).id;

      let costCenterId = "";
      let pfAccountId = "";
      let pjAccountId = "";
      let pfIncomeCatId = "";
      let pfExpenseCatId = "";
      let pjIncomeCatId = "";
      let pjExpenseCatId = "";
      let cardInvoiceDueYm = "";

      await t.step(
        "1. Cost Centers CRUD & Fail-closed PostgreSQL RLS + Cross-tenant IDOR isolation",
        async () => {
          const createCc = await callApi(
            app,
            `/api/v1/contexts/${pfContextId}/cost-centers`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Marketing Digital",
                code: "MKT-01",
                description: "Campanhas e tráfego pago",
                monthlyBudgetLimitMinor: 50_000,
              },
            },
          );
          assertEquals(createCc.status, 201);
          const cc = createCc.json.data as Record<string, unknown>;
          costCenterId = cc.id as string;
          assertEquals(cc.name, "Marketing Digital");
          assertEquals(cc.code, "MKT-01");
          assertEquals(cc.monthlyBudgetLimitMinor, 50_000);
          assertEquals(cc.isActive, true);

          const listCc = await callApi(
            app,
            `/api/v1/contexts/${pfContextId}/cost-centers`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(listCc.status, 200);
          assertEquals((listCc.json.data as unknown[]).length, 1);

          const updateCc = await callApi(
            app,
            `/api/v1/cost-centers/${costCenterId}`,
            {
              method: "PATCH",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Marketing & Growth",
                monthlyBudgetLimitMinor: 60_000,
              },
            },
          );
          assertEquals(updateCc.status, 200);
          assertEquals(
            (updateCc.json.data as Record<string, unknown>).name,
            "Marketing & Growth",
          );
          assertEquals(
            (updateCc.json.data as Record<string, unknown>)
              .monthlyBudgetLimitMinor,
            60_000,
          );

          // Fail-closed RLS: direct query as finance_app without app.current_org_id MUST return 0 rows
          const leakedCc = await appDb!.sql<{ id: string }[]>`
            SELECT id FROM cost_centers
          `;
          assertEquals(leakedCc.length, 0);

          // Cross-tenant IDOR: Bruno (Org Beta) cannot read or update Ana's cost center
          const idorList = await callApi(
            app,
            `/api/v1/contexts/${pfContextId}/cost-centers`,
            { token: brunoToken, orgId: betaOrgId },
          );
          assertEquals(idorList.status, 404);

          const idorPatch = await callApi(
            app,
            `/api/v1/cost-centers/${costCenterId}`,
            {
              method: "PATCH",
              token: brunoToken,
              orgId: betaOrgId,
              body: { name: "Sequestrado" },
            },
          );
          assertEquals(idorPatch.status, 404);
        },
      );

      await t.step(
        "2. Seed historical & projected data (BRL + USD FX, inter-context transfer, credit card, cost centers)",
        async () => {
          // Register FX rates USD -> BRL = 5.00000000 covering 2025 and 2026
          for (const rateDate of ["2025-01-01", "2026-01-01"]) {
            const rRes = await callApi(app, "/api/v1/exchange-rates/custom", {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                baseCurrencyCode: "USD",
                quoteCurrencyCode: "BRL",
                rateDate,
                rate: "5.00000000",
              },
            });
            assertEquals(rRes.status, 201);
          }

          // Accounts
          const pfAccRes = await callApi(
            app,
            `/api/v1/contexts/${pfContextId}/accounts`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Banco Brasil PF",
                accountType: "CHECKING",
                currencyCode: "BRL",
                initialBalanceMinor: 100_000, // R$ 1.000,00
                initialBalanceDate: "2025-01-01",
                isLiquid: true,
              },
            },
          );
          assertEquals(pfAccRes.status, 201);
          pfAccountId = (pfAccRes.json.data as Record<string, string>).id;

          const pjAccRes = await callApi(
            app,
            `/api/v1/contexts/${pjContextId}/accounts`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Mercury USD",
                accountType: "CHECKING",
                currencyCode: "USD",
                initialBalanceMinor: 20_000, // US$ 200.00 (= R$ 1.000,00)
                initialBalanceDate: "2025-01-01",
                isLiquid: true,
              },
            },
          );
          assertEquals(pjAccRes.status, 201);
          pjAccountId = (pjAccRes.json.data as Record<string, string>).id;

          // Categories (with explicit dreClassification verification)
          const pfCatsRes = await callApi(
            app,
            `/api/v1/contexts/${pfContextId}/categories`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const pfCats = pfCatsRes.json.data as Array<Record<string, string>>;
          pfIncomeCatId = pfCats.find((c) => c.nature === "INCOME")!.id;
          pfExpenseCatId = pfCats.find((c) => c.nature === "EXPENSE")!.id;

          // Create explicit GROSS_REVENUE and OPERATIONAL_FIXED categories in PJ
          const pjIncCat = await callApi(
            app,
            `/api/v1/contexts/${pjContextId}/categories`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "SaaS Revenue",
                nature: "INCOME",
                dreClassification: "GROSS_REVENUE",
              },
            },
          );
          assertEquals(pjIncCat.status, 201);
          pjIncomeCatId = (pjIncCat.json.data as Record<string, string>).id;

          const pjExpCat = await callApi(
            app,
            `/api/v1/contexts/${pjContextId}/categories`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Cloud Hosting",
                nature: "EXPENSE",
                dreClassification: "OPERATIONAL_VARIABLE",
              },
            },
          );
          assertEquals(pjExpCat.status, 201);
          pjExpenseCatId = (pjExpCat.json.data as Record<string, string>).id;

          // Helper to create & settle entry
          const createAndSettle = async (p: {
            contextId: string;
            accountId: string;
            entryKind: "INCOME" | "EXPENSE";
            description: string;
            amountMinor: number;
            currencyCode: string;
            categoryId: string;
            costCenterId?: string;
            date: string;
          }) => {
            const eRes = await callApi(
              app,
              `/api/v1/contexts/${p.contextId}/entries`,
              {
                method: "POST",
                token: anaToken,
                orgId: alfaOrgId,
                body: {
                  entryKind: p.entryKind,
                  description: p.description,
                  plannedAmountMinor: p.amountMinor,
                  currencyCode: p.currencyCode,
                  categoryId: p.categoryId,
                  costCenterId: p.costCenterId,
                  competenceDate: p.date,
                  dueDate: p.date,
                },
              },
            );
            assertEquals(eRes.status, 201);
            const entryId = (eRes.json.data as Record<string, string>).id;
            const sRes = await callApi(
              app,
              `/api/v1/entries/${entryId}/settle`,
              {
                method: "POST",
                token: anaToken,
                orgId: alfaOrgId,
                body: {
                  accountId: p.accountId,
                  amountMinor: p.amountMinor,
                  settlementDate: p.date,
                  mode: "FINAL",
                },
              },
            );
            assertEquals(sRes.status, 200);
          };

          // 2025 PF: Income R$ 1.000,00 (100.000) + Expense R$ 400,00 (40.000)
          await createAndSettle({
            contextId: pfContextId,
            accountId: pfAccountId,
            entryKind: "INCOME",
            description: "Salário 2025",
            amountMinor: 100_000,
            currencyCode: "BRL",
            categoryId: pfIncomeCatId,
            date: "2025-03-10",
          });
          await createAndSettle({
            contextId: pfContextId,
            accountId: pfAccountId,
            entryKind: "EXPENSE",
            description: "Anúncios 2025",
            amountMinor: 40_000,
            currencyCode: "BRL",
            categoryId: pfExpenseCatId,
            costCenterId,
            date: "2025-03-15",
          });

          // 2026 PF: Income R$ 2.000,00 (200.000) + Expense R$ 55.000 (triggers >=85% AMBER budget alert vs 60.000 limit!)
          await createAndSettle({
            contextId: pfContextId,
            accountId: pfAccountId,
            entryKind: "INCOME",
            description: "Salário 2026",
            amountMinor: 200_000,
            currencyCode: "BRL",
            categoryId: pfIncomeCatId,
            date: "2026-03-10",
          });
          await createAndSettle({
            contextId: pfContextId,
            accountId: pfAccountId,
            entryKind: "EXPENSE",
            description: "Anúncios 2026",
            amountMinor: 55_000,
            currencyCode: "BRL",
            categoryId: pfExpenseCatId,
            costCenterId,
            date: "2026-03-15",
          });

          // 2026 PJ (USD): Income US$ 100.00 (10.000 -> R$ 50.000) + Expense US$ 20.00 (2.000 -> R$ 10.000)
          await createAndSettle({
            contextId: pjContextId,
            accountId: pjAccountId,
            entryKind: "INCOME",
            description: "Assinaturas US",
            amountMinor: 10_000,
            currencyCode: "USD",
            categoryId: pjIncomeCatId,
            date: "2026-03-12",
          });
          await createAndSettle({
            contextId: pjContextId,
            accountId: pjAccountId,
            entryKind: "EXPENSE",
            description: "AWS Cloud",
            amountMinor: 2_000,
            currencyCode: "USD",
            categoryId: pjExpenseCatId,
            date: "2026-03-18",
          });

          // Inter-context FX transfer PF (50.000 BRL = R$ 500,00) -> PJ (10.000 USD = US$ 100.00) on 2026-03-20
          const trRes = await callApi(app, "/api/v1/transfers", {
            method: "POST",
            token: anaToken,
            orgId: alfaOrgId,
            body: {
              sourceAccountId: pfAccountId,
              targetAccountId: pjAccountId,
              sourceAmountMinor: 50_000,
              targetAmountMinor: 10_000,
              transferDate: "2026-03-20",
              description: "Capitalização US LLC",
            },
          });
          assertEquals(trRes.status, 201);

          // Credit card purchase in PF: R$ 150,00 (15.000) on 2026-03-05 -> due in 2026-03 (closingDay 10, dueDay 25)
          const cardRes = await callApi(
            app,
            `/api/v1/contexts/${pfContextId}/credit-cards`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Cartão PF",
                creditLimitMinor: 300_000,
                closingDay: 10,
                dueDay: 25,
              },
            },
          );
          assertEquals(cardRes.status, 201);
          const cardId = (cardRes.json.data as Record<string, string>).id;

          const purchaseRes = await callApi(
            app,
            `/api/v1/credit-cards/${cardId}/purchases`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              idempotencyKey: "rep-card-p1",
              body: {
                description: "Software MKT",
                originalAmountMinor: 15_000,
                installmentsCount: 1,
                purchaseDate: "2026-03-05",
                categoryId: pfExpenseCatId,
                costCenterId,
              },
            },
          );
          assertEquals(purchaseRes.status, 201);
          const purchaseItems = (
            purchaseRes.json.data as Record<string, unknown>
          ).items as Array<Record<string, string>>;
          const invDetailRes = await callApi(
            app,
            `/api/v1/credit-card-invoices/${purchaseItems[0].invoiceId}`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(invDetailRes.status, 200);
          cardInvoiceDueYm =
            (invDetailRes.json.data as { invoice: { dueDate: string } })
              .invoice.dueDate.slice(0, 7);
          assertEquals(cardInvoiceDueYm, "2026-03");

          // Open entries relative to today for Projected Cash Flow
          const today = clock.today("America/Sao_Paulo");
          const overdueRes = await callApi(
            app,
            `/api/v1/contexts/${pfContextId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "Boleto vencido",
                plannedAmountMinor: 12_000,
                currencyCode: "BRL",
                categoryId: pfExpenseCatId,
                competenceDate: today.addDays(-2).toString(),
                dueDate: today.addDays(-2).toString(),
              },
            },
          );
          assertEquals(overdueRes.status, 201);

          const futureRes = await callApi(
            app,
            `/api/v1/contexts/${pfContextId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "INCOME",
                description: "Recebível D+5",
                plannedAmountMinor: 80_000,
                currencyCode: "BRL",
                categoryId: pfIncomeCatId,
                competenceDate: today.addDays(5).toString(),
                dueDate: today.addDays(5).toString(),
              },
            },
          );
          assertEquals(futureRes.status, 201);
        },
      );

      await t.step(
        "3. GET /reporting/dashboard returns KPIs, Four Balances, distribution slices & budget alerts",
        async () => {
          const res = await callApi(
            app,
            `/api/v1/reporting/dashboard?contextIds=${pfContextId}&from=2026-03-01&to=2026-03-31`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(res.status, 200);
          const dash = res.json.data as Record<string, unknown>;
          const kpis = dash.kpis as Record<string, number>;
          // PF 2026-03: Net Revenue = 200.000; Expenses = 55.000 + 15.000 (card due 2026-03) = 70.000; Result = 130.000
          assertEquals(kpis.netRevenueMinor, 200_000);
          assertEquals(kpis.totalExpensesMinor, 70_000);
          assertEquals(kpis.netOperationalResultMinor, 130_000);

          const byCc = dash.expenseByCostCenter as Array<
            Record<string, unknown>
          >;
          assert(byCc.some((s) => s.id === costCenterId));

          const alerts = dash.alerts as Array<Record<string, unknown>>;
          // 55.000 (or 70.000 with card) against 60.000 cost-center limit -> BUDGET_WARNING_85 or BUDGET_EXCEEDED_100
          assert(
            alerts.some(
              (a) =>
                a.code === "BUDGET_WARNING_85" ||
                a.code === "BUDGET_EXCEEDED_100",
            ),
          );

          // ALTO-01: Dashboard with strictly future period (fromDate > today) MUST return 200 with zero realized & projected evolution
          const today = clock.today("America/Sao_Paulo");
          const futureFrom = today.addDays(1).toString();
          const futureTo = today.addDays(20).toString();
          const futureDashRes = await callApi(
            app,
            `/api/v1/reporting/dashboard?contextIds=${pfContextId}&from=${futureFrom}&to=${futureTo}`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(futureDashRes.status, 200);
          const futureDash = futureDashRes.json.data as Record<string, unknown>;
          const futureEvolution = futureDash.evolution as Array<
            Record<string, unknown>
          >;
          assert(futureEvolution.length >= 1);
          for (const pt of futureEvolution) {
            if (String(pt.periodKey) > today.toString().slice(0, 7)) {
              assertEquals(pt.realizedInflowsMinor, 0);
              assertEquals(pt.realizedOutflowsMinor, 0);
            }
          }

          // Also verify a full future calendar month (e.g. next month) returns 200
          const nextMonth = today.addMonths(1);
          const nextYm = nextMonth.yearMonth();
          const nextMonthRes = await callApi(
            app,
            `/api/v1/reporting/dashboard?contextIds=${pfContextId}&from=${nextYm}-01&to=${nextYm}-28`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(nextMonthRes.status, 200);
          const nextMonthDash = nextMonthRes.json.data as Record<
            string,
            unknown
          >;
          const nextMonthEvo = nextMonthDash.evolution as Array<
            Record<string, unknown>
          >;
          assertEquals(nextMonthEvo.length, 1);
          assertEquals(nextMonthEvo[0].periodKey, nextYm);
          assertEquals(nextMonthEvo[0].realizedInflowsMinor, 0);
          assertEquals(nextMonthEvo[0].realizedOutflowsMinor, 0);
        },
      );

      await t.step(
        "4. GET /reporting/dre & /reporting/dre/drill-down match to the exact cent",
        async () => {
          const dreRes = await callApi(
            app,
            `/api/v1/reporting/dre?contextIds=${pfContextId}&fromYearMonth=2026-03&toYearMonth=2026-03&granularity=MONTHLY&mode=EFFECTIVE_COMPETENCE`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(dreRes.status, 200);
          const dre = dreRes.json.data as Record<string, unknown>;
          const lines = dre.lines as Array<Record<string, unknown>>;
          const netResLine = lines.find(
            (l) => l.key === "NET_OPERATIONAL_RESULT",
          )!;
          assertEquals(netResLine.totalMinor, 130_000);

          const drillRes = await callApi(
            app,
            `/api/v1/reporting/dre/drill-down?contextIds=${pfContextId}&yearMonth=2026-03&dreLine=NET_OPERATIONAL_RESULT&mode=EFFECTIVE_COMPETENCE`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(drillRes.status, 200);
          const drill = drillRes.json.data as Record<string, unknown>;
          assertEquals(drill.totalAmountMinor, netResLine.totalMinor);
          const items = drill.items as Array<Record<string, unknown>>;
          assert(items.some((i) => i.sourceType === "CREDIT_CARD_ITEM"));
          assert(items.some((i) => i.sourceType === "FINANCIAL_ENTRY"));
        },
      );

      await t.step(
        "5. GET /reporting/cash-flow/realized & /reporting/cash-flow/projected",
        async () => {
          // Realized PF only -> inter-context transfer (50.000) is NOT eliminated
          const realPf = await callApi(
            app,
            `/api/v1/reporting/cash-flow/realized?contextIds=${pfContextId}&from=2026-03-01&to=2026-03-31&groupBy=MONTH`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(realPf.status, 200);
          const realPfData = realPf.json.data as Record<string, unknown>;
          assertEquals(realPfData.eliminatedTransfersMinor, 0);

          // Realized consolidated PF + PJ -> inter-context transfer (50.000) IS dynamically eliminated
          const realBoth = await callApi(
            app,
            `/api/v1/reporting/cash-flow/realized?contextIds=${pfContextId},${pjContextId}&from=2026-03-01&to=2026-03-31&groupBy=MONTH&targetCurrency=BRL`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(realBoth.status, 200);
          const realBothData = realBoth.json.data as Record<string, unknown>;
          assertEquals(realBothData.eliminatedTransfersMinor, 50_000);

          // Projected 30d with overdue carried to Day 0 vs disabled
          const projWithOverdue = await callApi(
            app,
            `/api/v1/reporting/cash-flow/projected?contextIds=${pfContextId}&horizonDays=30&includeOverdueOnDayZero=true`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(projWithOverdue.status, 200);
          const projData = projWithOverdue.json.data as Record<string, unknown>;
          const days = projData.days as Array<Record<string, unknown>>;
          assertEquals(days.length, 31);
          assertEquals(projData.totalProjectedInflowsMinor, 80_000);
          const day0Events = days[0].events as Array<Record<string, unknown>>;
          assert(day0Events.some((e) => e.isOverdueCarriedToDayZero === true));

          const projNoOverdue = await callApi(
            app,
            `/api/v1/reporting/cash-flow/projected?contextIds=${pfContextId}&horizonDays=90&includeOverdueOnDayZero=false`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(projNoOverdue.status, 200);
          const proj90Data = projNoOverdue.json.data as Record<string, unknown>;
          assertEquals((proj90Data.days as unknown[]).length, 91);
          const day0NoOverdueEvents =
            (proj90Data.days as Array<Record<string, unknown>>)[0]
              .events as Array<Record<string, unknown>>;
          assertEquals(
            day0NoOverdueEvents.some(
              (e) => e.isOverdueCarriedToDayZero === true,
            ),
            false,
          );
        },
      );

      await t.step("6. GET /reporting/yoy (2025 vs 2026)", async () => {
        const yoyRes = await callApi(
          app,
          `/api/v1/reporting/yoy?contextIds=${pfContextId}&years=2025,2026`,
          { token: anaToken, orgId: alfaOrgId },
        );
        assertEquals(yoyRes.status, 200);
        const yoy = yoyRes.json.data as Record<string, unknown>;
        assertEquals(yoy.years, [2025, 2026]);
        const primary = yoy.primaryComparison as Record<string, number>;
        // 2025 rev 100.000 -> 2026 rev 280.000 (200.000 settled + 80.000 PENDING D+5) => delta +180.000 (+180.00% = +18000 bps)
        assertEquals(primary.baseYear, 2025);
        assertEquals(primary.compareYear, 2026);
        assertEquals(primary.revenueDeltaMinor, 180_000);
        assertEquals(primary.revenueDeltaPercentBps, 18_000);
        assertEquals((yoy.months as unknown[]).length, 12);
      });

      await t.step(
        "7. GET /reporting/consolidated (FX USD->BRL + inter-context transfer elimination)",
        async () => {
          const consRes = await callApi(
            app,
            `/api/v1/reporting/consolidated?contextIds=${pfContextId},${pjContextId}&fromYearMonth=2026-03&toYearMonth=2026-03&targetCurrency=BRL`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(consRes.status, 200);
          const cons = consRes.json.data as Record<string, unknown>;
          assertEquals(cons.targetCurrencyCode, "BRL");
          // PF rev 200.000 BRL + PJ rev 10.000 USD * 5 = 50.000 BRL => Total 250.000 BRL
          assertEquals(cons.totalNetRevenueMinor, 250_000);
          // PF exp (55.000 + 15.000) = 70.000 BRL + PJ exp 2.000 USD * 5 = 10.000 BRL => Total 80.000 BRL
          assertEquals(cons.totalExpensesMinor, 80_000);
          assertEquals(cons.totalNetResultMinor, 170_000);
          assertEquals(cons.eliminatedInternalTransfersMinor, 50_000);
          assertEquals((cons.contexts as unknown[]).length, 2);
          const rates = cons.appliedRates as Array<Record<string, unknown>>;
          assert(
            rates.some(
              (r) => r.fromCurrencyCode === "USD" && r.toCurrencyCode === "BRL",
            ),
          );
        },
      );

      await t.step(
        "8. POST /reporting/export/csv & /pdf-snapshot + report:export RBAC + audit_logs",
        async () => {
          const csvRes = await callApi(app, "/api/v1/reporting/export/csv", {
            method: "POST",
            token: anaToken,
            orgId: alfaOrgId,
            body: {
              reportType: "DRE",
              filters: {
                contextIds: [pfContextId],
                fromYearMonth: "2026-03",
                toYearMonth: "2026-03",
                granularity: "MONTHLY",
                mode: "EFFECTIVE_COMPETENCE",
              },
            },
          });
          assertEquals(csvRes.status, 200);
          assert(
            csvRes.headers
              .get("content-type")
              ?.includes("text/csv; charset=utf-8"),
          );
          assert(csvRes.text.startsWith("\uFEFF"));
          assert(csvRes.text.includes(";"));
          assert(csvRes.text.includes("R$ 2.000,00"));

          const pdfRes = await callApi(
            app,
            "/api/v1/reporting/export/pdf-snapshot",
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                reportType: "CONSOLIDATED",
                filters: {
                  contextIds: [pfContextId, pjContextId],
                  fromYearMonth: "2026-03",
                  toYearMonth: "2026-03",
                  targetCurrency: "BRL",
                },
              },
            },
          );
          assertEquals(pdfRes.status, 200);
          const snapshot = pdfRes.json.data as Record<string, unknown>;
          assertEquals(snapshot.reportType, "CONSOLIDATED");
          assertEquals(snapshot.generatedByName, "Ana Alfa");
          assertEquals(snapshot.currencyCode, "BRL");

          // Verify REPORT_EXPORTED entries in audit_logs
          const auditRows = await adminDb!.sql<
            {
              action: string;
              entity_type: string;
              after_state: Record<string, string>;
            }[]
          >`
            SELECT action, entity_type, after_state
            FROM audit_logs
            WHERE organization_id = ${alfaOrgId}::uuid
              AND action = 'REPORT_EXPORTED'
            ORDER BY occurred_at ASC
          `;
          assertEquals(auditRows.length, 2);
          const formats = auditRows.map((r) => r.after_state?.format);
          assertEquals(formats, ["CSV", "PDF"]);

          // Invite OPERATOR (has report:read, lacks report:export) and verify 200 on dashboard vs 403 on export
          const inviteRes = await callApi(
            app,
            "/api/v1/organizations/current/invitations",
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                email: "carla.operator@alfa.test",
                role: "OPERATOR",
                contextGrants: [
                  {
                    contextId: pfContextId,
                    permissions: ["context:read", "report:read"],
                  },
                ],
              },
            },
          );
          assertEquals(inviteRes.status, 201);
          const inviteToken = (inviteRes.json.data as Record<string, string>)
            .inviteToken;
          assertExists(inviteToken);

          const acceptRes = await callApi(
            app,
            `/api/v1/invitations/${inviteToken}/accept`,
            {
              method: "POST",
              body: {
                fullName: "Carla Operadora",
                password: "OperatorPassword!123",
              },
            },
          );
          assertEquals(acceptRes.status, 200);

          const loginCarla = await callApi(app, "/api/v1/auth/login", {
            method: "POST",
            body: {
              email: "carla.operator@alfa.test",
              password: "OperatorPassword!123",
            },
          });
          assertEquals(loginCarla.status, 200);
          const carlaToken = (loginCarla.json.data as Record<string, unknown>)
            .accessToken as string;

          const carlaDash = await callApi(
            app,
            `/api/v1/reporting/dashboard?contextIds=${pfContextId}`,
            { token: carlaToken, orgId: alfaOrgId },
          );
          assertEquals(carlaDash.status, 200);

          const carlaExportCsv = await callApi(
            app,
            "/api/v1/reporting/export/csv",
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                reportType: "DRE",
                filters: {
                  contextIds: [pfContextId],
                  fromYearMonth: "2026-03",
                  toYearMonth: "2026-03",
                },
              },
            },
          );
          assertEquals(carlaExportCsv.status, 403);

          const carlaExportPdf = await callApi(
            app,
            "/api/v1/reporting/export/pdf-snapshot",
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                reportType: "DRE",
                filters: {
                  contextIds: [pfContextId],
                  fromYearMonth: "2026-03",
                  toYearMonth: "2026-03",
                },
              },
            },
          );
          assertEquals(carlaExportPdf.status, 403);
        },
      );

      await t.step(
        "9. MÉDIO-02: Realized cash flow preserves initialBalanceMinor of archived accounts",
        async () => {
          const beforeCf = await callApi(
            app,
            `/api/v1/reporting/cash-flow/realized?contextIds=${pfContextId}&from=2026-03-01&to=2026-03-31&groupBy=MONTH`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(beforeCf.status, 200);
          const beforeOpening = (beforeCf.json.data as Record<string, number>)
            .openingBalanceMinor;

          // Create account with initialBalanceMinor = 25.000 (2025-01-01), then archive it
          const tempAccRes = await callApi(
            app,
            `/api/v1/contexts/${pfContextId}/accounts`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Conta Antiga",
                accountType: "CHECKING",
                currencyCode: "BRL",
                initialBalanceMinor: 25_000,
                initialBalanceDate: "2025-01-01",
                isLiquid: true,
              },
            },
          );
          assertEquals(tempAccRes.status, 201);
          const tempAccId = (tempAccRes.json.data as Record<string, string>).id;

          // Zero its balance via transfer/expense? No: archive requires 0 balance or check if archive allows or requires 0!
          // Let's settle an expense of 25.000 in 2026-04 to bring current balance to 0, then archive, and verify 2026-03 openingBalanceMinor includes +25.000!
          const zeroEntry = await callApi(
            app,
            `/api/v1/contexts/${pfContextId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "Zerar Conta Antiga",
                plannedAmountMinor: 25_000,
                currencyCode: "BRL",
                categoryId: pfExpenseCatId,
                competenceDate: "2026-04-02",
                dueDate: "2026-04-02",
              },
            },
          );
          assertEquals(zeroEntry.status, 201);
          const zeroEntryId =
            (zeroEntry.json.data as Record<string, string>).id;

          const settleZero = await callApi(
            app,
            `/api/v1/entries/${zeroEntryId}/settle`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                accountId: tempAccId,
                amountMinor: 25_000,
                settlementDate: "2026-04-02",
                mode: "FINAL",
              },
            },
          );
          assertEquals(settleZero.status, 200);

          const archiveRes = await callApi(
            app,
            `/api/v1/accounts/${tempAccId}/archive`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: { archived: true },
            },
          );
          assertEquals(archiveRes.status, 200);

          // Realized cash flow for 2026-03 MUST include the archived account's initialBalanceMinor (+25.000)
          const afterCf = await callApi(
            app,
            `/api/v1/reporting/cash-flow/realized?contextIds=${pfContextId}&from=2026-03-01&to=2026-03-31&groupBy=MONTH`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(afterCf.status, 200);
          const afterOpening = (afterCf.json.data as Record<string, number>)
            .openingBalanceMinor;
          assertEquals(afterOpening, beforeOpening + 25_000);

          // And in 2026-04 closing balance, +25.000 initial - 25.000 outflow nets to 0 (historical integrity preserved!)
          const aprilCf = await callApi(
            app,
            `/api/v1/reporting/cash-flow/realized?contextIds=${pfContextId}&from=2026-04-01&to=2026-04-30&groupBy=MONTH`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(aprilCf.status, 200);
          const aprilClosing = (aprilCf.json.data as Record<string, number>)
            .closingBalanceMinor;
          const marchClosing = (beforeCf.json.data as Record<string, number>)
            .closingBalanceMinor;
          assertEquals(aprilClosing, marchClosing);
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

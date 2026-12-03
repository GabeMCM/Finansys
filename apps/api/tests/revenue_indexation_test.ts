import {
  assert,
  assertEquals,
  assertExists,
  assertFalse,
  assertStringIncludes,
} from "@std/assert";
import { sql } from "drizzle-orm";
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
    "TASK-007 Stage 8 Integration Suite (All 10 Gherkin Scenarios, RLS Fail-Closed, Anti-Cycle Trigger, Post-Payment Divergence, Annual Cycles, What-If & Cash Flow 365d)",
  sanitizeOps: false,
  sanitizeResources: false,
  async fn(t) {
    const pg = await startEphemeralPostgres();
    const storageDir = await Deno.makeTempDir({ prefix: "cf_rev_idx_test_" });

    let appDb: DbConnection | undefined;
    let adminDb: DbConnection | undefined;

    try {
      const config = loadConfig({
        APP_ENV: "test",
        DATABASE_URL: pg.appUrl,
        ADMIN_DATABASE_URL: pg.adminUrl,
        JWT_SECRET: "rev-indexation-integration-secret-32-chars",
        CORS_ORIGIN: "http://localhost:5173",
        COOKIE_SECURE: "false",
        STORAGE_DIR: storageDir,
      });

      appDb = createDbConnection(pg.appUrl, { max: 5 });
      adminDb = createDbConnection(pg.adminUrl, { max: 2 });

      const clock = new FixedClock("2026-11-15T12:00:00Z");
      const { app } = createApp({ db: appDb, config, clock });

      // Setup Organization Alfa (contexts: Empresa Alfa + Pessoal Alfa) & Organization Beta
      const regAna = await callApi(app, "/api/v1/auth/register", {
        method: "POST",
        body: {
          fullName: "Ana Alfa",
          email: "ana@alfa.test",
          password: "Password!1234",
          organizationName: "Organização Alfa",
          baseCurrencyCode: "BRL",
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
          email: "bruno@beta.test",
          password: "Password!1234",
          organizationName: "Organização Beta",
          baseCurrencyCode: "BRL",
        },
      });
      assertEquals(regBruno.status, 201);
      const brunoData = regBruno.json.data as Record<string, unknown>;
      const brunoToken = brunoData.accessToken as string;
      const betaOrgId =
        (brunoData.activeOrganization as Record<string, string>).id;

      const alfaCtxList = await callApi(app, "/api/v1/contexts", {
        token: anaToken,
        orgId: alfaOrgId,
      });
      assertEquals(alfaCtxList.status, 200);
      const personalCtxId = (
        alfaCtxList.json.data as Array<Record<string, string>>
      )[0].id;

      const createEmpresaCtx = await callApi(app, "/api/v1/contexts", {
        method: "POST",
        token: anaToken,
        orgId: alfaOrgId,
        body: {
          name: "Empresa Alfa",
          contextType: "BUSINESS",
          defaultCurrencyCode: "BRL",
          timezone: "America/Sao_Paulo",
          seedDefaultCategories: true,
        },
      });
      assertEquals(createEmpresaCtx.status, 201);
      const empresaCtxId = (
        createEmpresaCtx.json.data as Record<string, string>
      ).id;

      const betaCtxList = await callApi(app, "/api/v1/contexts", {
        token: brunoToken,
        orgId: betaOrgId,
      });
      const betaCtxId = (
        betaCtxList.json.data as Array<Record<string, string>>
      )[0].id;

      // Helper to create account + categories in a context
      const createAccount = async (
        token: string,
        orgId: string,
        ctxId: string,
        name: string,
        initialBalanceMinor: number,
        currencyCode = "BRL",
      ): Promise<string> => {
        const res = await callApi(app, `/api/v1/contexts/${ctxId}/accounts`, {
          method: "POST",
          token,
          orgId,
          body: {
            name,
            accountType: "CHECKING",
            currencyCode,
            initialBalanceMinor,
            initialBalanceDate: "2026-01-01",
            isLiquid: true,
          },
        });
        assertEquals(res.status, 201);
        return (res.json.data as Record<string, string>).id;
      };

      const createCategory = async (
        token: string,
        orgId: string,
        ctxId: string,
        name: string,
        nature: "INCOME" | "EXPENSE",
        parentId: string | null = null,
      ): Promise<string> => {
        const res = await callApi(
          app,
          `/api/v1/contexts/${ctxId}/categories`,
          {
            method: "POST",
            token,
            orgId,
            body: {
              name,
              nature,
              parentId,
              dreClassification: nature === "INCOME"
                ? "GROSS_REVENUE"
                : "OPERATIONAL_VARIABLE",
            },
          },
        );
        if (res.status === 409) {
          const listRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/categories`,
            { token, orgId },
          );
          const found = (listRes.json.data as Array<Record<string, string>>)
            .find((c) => c.name === name && c.nature === nature);
          if (found) return found.id;
        }
        assertEquals(res.status, 201);
        return (res.json.data as Record<string, string>).id;
      };

      const empresaAccId = await createAccount(
        anaToken,
        alfaOrgId,
        empresaCtxId,
        "Conta Empresa Alfa",
        0,
      );
      const empresaIncCatId = await createCategory(
        anaToken,
        alfaOrgId,
        empresaCtxId,
        "Contratos B2B",
        "INCOME",
      );
      const empresaConsultCatId = await createCategory(
        anaToken,
        alfaOrgId,
        empresaCtxId,
        "Consultoria",
        "INCOME",
      );
      const empresaComissaoCatId = await createCategory(
        anaToken,
        alfaOrgId,
        empresaCtxId,
        "Comissões",
        "EXPENSE",
      );

      // =====================================================================
      // Cenário 01 — Despesa Avulsa Indexada a Lançamento Específico + Recálculo
      // =====================================================================
      await t.step(
        "Cenário 01: Despesa avulsa indexada a lançamento específico recalcula ao liquidar receita com valor maior",
        async () => {
          const revRes = await callApi(
            app,
            `/api/v1/contexts/${empresaCtxId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "INCOME",
                description: "Contrato Cliente X",
                plannedAmountMinor: 1_000_000, // R$ 10.000,00
                currencyCode: "BRL",
                categoryId: empresaIncCatId,
                competenceDate: "2026-12-10",
                dueDate: "2026-12-10",
                initialStatus: "PENDING",
              },
            },
          );
          assertEquals(revRes.status, 201);
          const contractEntryId = (revRes.json.data as Record<string, string>)
            .id;

          // Preview endpoint
          const previewRes = await callApi(
            app,
            `/api/v1/contexts/${empresaCtxId}/indexed-expenses/preview`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                currencyCode: "BRL",
                competenceDate: "2026-12-10",
                indexation: {
                  percentageBps: 1000,
                  targetType: "ENTRY",
                  baseEntryId: contractEntryId,
                },
              },
            },
          );
          assertEquals(previewRes.status, 200);
          const prevData = previewRes.json.data as Record<string, unknown>;
          assertEquals(prevData.baseAmountMinor, 1_000_000);
          assertEquals(prevData.computedAmountMinor, 100_000); // R$ 1.000,00
          assertEquals(
            prevData.formulaLabelPT,
            "10,00% sobre Contrato Cliente X",
          );

          // Create indexed expense
          const expRes = await callApi(
            app,
            `/api/v1/contexts/${empresaCtxId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "Comissão Vendedor",
                amountMode: "PERCENTAGE_OF_REVENUE",
                indexation: {
                  percentageBps: 1000,
                  targetType: "ENTRY",
                  baseEntryId: contractEntryId,
                },
                currencyCode: "BRL",
                categoryId: empresaComissaoCatId,
                competenceDate: "2026-12-10",
                dueDate: "2026-12-15",
                initialStatus: "PENDING",
              },
            },
          );
          assertEquals(expRes.status, 201);
          const expData = expRes.json.data as Record<string, unknown>;
          const commissionId = expData.id as string;
          assertEquals(expData.plannedAmountMinor, 100_000);
          assertEquals(expData.amountMode, "PERCENTAGE_OF_REVENUE");
          assertEquals(
            (expData.indexation as Record<string, unknown>).formulaLabelPT,
            "10,00% sobre Contrato Cliente X",
          );

          // Settle Contrato Cliente X with R$ 12.500,00 (aditivo!)
          const settleRes = await callApi(
            app,
            `/api/v1/entries/${contractEntryId}/settle`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                accountId: empresaAccId,
                amountMinor: 1_250_000,
                settlementDate: "2026-11-15",
                mode: "FINAL",
              },
            },
          );
          assertEquals(settleRes.status, 200);

          // Comissão Vendedor must now be R$ 1.250,00 (125_000)
          const listRes = await callApi(
            app,
            `/api/v1/contexts/${empresaCtxId}/entries?search=Comiss`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(listRes.status, 200);
          const entries = listRes.json.data as Array<Record<string, unknown>>;
          const updatedComm = entries.find((e) => e.id === commissionId);
          assertEquals(updatedComm?.plannedAmountMinor, 125_000);
        },
      );

      // =====================================================================
      // Cenário 02 — Regra Recorrente Indexada a Regra de Receita + THIS_AND_FUTURE
      // =====================================================================
      await t.step(
        "Cenário 02: Pensão recorrente acompanha reajuste salarial com escopo THIS_AND_FUTURE preservando passadas",
        async () => {
          const persAccId = await createAccount(
            anaToken,
            alfaOrgId,
            personalCtxId,
            "Conta Pessoal",
            0,
          );
          const salarioCatId = await createCategory(
            anaToken,
            alfaOrgId,
            personalCtxId,
            "Salário e Pró-Labore",
            "INCOME",
          );
          const pensaoCatId = await createCategory(
            anaToken,
            alfaOrgId,
            personalCtxId,
            "Pensão e Família",
            "EXPENSE",
          );

          // Create active 2026 cycle
          const cyc2026 = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/annual-cycles`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: { year: 2026, status: "ACTIVE", seedFromActiveRules: true },
            },
          );
          assertEquals(cyc2026.status, 201);

          // Create income recurrence "Salário CLT" R$ 5.000,00 jan-dez/2026
          const salRecRes = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/recurrences`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                description: "Salário CLT",
                entryKind: "INCOME",
                accountNature: "FIXED_CONTRACT",
                defaultAmountMinor: 500_000,
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 5,
                startDate: "2026-01-05",
                categoryId: salarioCatId,
                generateForActiveCycles: true,
              },
            },
          );
          assertEquals(salRecRes.status, 201);
          const salRuleId = (salRecRes.json.data as Record<string, string>).id;

          // Create expense recurrence "Pensão Alimentícia" 30,00% sobre Salário CLT
          const penRecRes = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/recurrences`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                description: "Pensão Alimentícia",
                entryKind: "EXPENSE",
                accountNature: "FIXED_CONTRACT",
                amountMode: "PERCENTAGE_OF_REVENUE",
                indexation: {
                  percentageBps: 3000,
                  targetType: "RECURRENCE_RULE",
                  baseRecurrenceRuleId: salRuleId,
                },
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 10,
                startDate: "2026-01-10",
                categoryId: pensaoCatId,
                generateForActiveCycles: true,
              },
            },
          );
          assertEquals(penRecRes.status, 201);
          const penRuleData = penRecRes.json.data as Record<string, unknown>;
          const penRuleId = penRuleData.id as string;
          assertEquals(penRuleData.defaultAmountMinor, 150_000);

          const salDet0 = await callApi(
            app,
            `/api/v1/recurrences/${salRuleId}`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const salOccs = (salDet0.json.data as Record<string, unknown>)
            .occurrences as Array<Record<string, unknown>>;
          assertEquals(salOccs.length, 12);

          const penDet0 = await callApi(
            app,
            `/api/v1/recurrences/${penRuleId}`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const penOccs0 = (penDet0.json.data as Record<string, unknown>)
            .occurrences as Array<Record<string, unknown>>;
          assertEquals(penOccs0.length, 12);
          for (const occ of penOccs0) {
            assertEquals(occ.plannedAmountMinor, 150_000);
          }

          // Settle jan and feb/2026 for both Salário and Pensão
          for (const ym of ["2026-01", "2026-02"]) {
            const sOcc = salOccs.find((o) =>
              String(o.competenceDate).startsWith(ym)
            )!;
            const pOcc = penOccs0.find((o) =>
              String(o.competenceDate).startsWith(ym)
            )!;
            assertEquals(
              (await callApi(app, `/api/v1/entries/${sOcc.id}/settle`, {
                method: "POST",
                token: anaToken,
                orgId: alfaOrgId,
                body: {
                  accountId: persAccId,
                  amountMinor: 500_000,
                  settlementDate: `${ym}-05`,
                  mode: "FINAL",
                },
              })).status,
              200,
            );
            assertEquals(
              (await callApi(app, `/api/v1/entries/${pOcc.id}/settle`, {
                method: "POST",
                token: anaToken,
                orgId: alfaOrgId,
                body: {
                  accountId: persAccId,
                  amountMinor: 150_000,
                  settlementDate: `${ym}-10`,
                  mode: "FINAL",
                },
              })).status,
              200,
            );
          }

          // Edit July/2026 occurrence of Salário CLT to R$ 6.000,00 with THIS_AND_FUTURE
          const julSalOcc = salOccs.find((o) =>
            String(o.competenceDate).startsWith("2026-07")
          )!;
          const editScopeRes = await callApi(
            app,
            `/api/v1/recurrences/occurrences/${julSalOcc.id}`,
            {
              method: "PATCH",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                scope: "THIS_AND_FUTURE",
                plannedAmountMinor: 600_000,
              },
            },
          );
          assertEquals(editScopeRes.status, 200);

          const penDetAfter = await callApi(
            app,
            `/api/v1/recurrences/${penRuleId}`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const penOccsAfter =
            (penDetAfter.json.data as Record<string, unknown>)
              .occurrences as Array<Record<string, unknown>>;

          for (const occ of penOccsAfter) {
            const ym = String(occ.competenceDate).slice(0, 7);
            if (ym === "2026-01" || ym === "2026-02") {
              assertEquals(occ.status, "SETTLED");
              assertEquals(occ.settledAmountMinor, 150_000);
            } else if (ym >= "2026-03" && ym <= "2026-06") {
              assertEquals(occ.plannedAmountMinor, 150_000);
            } else {
              // Jul..Dez/2026 updated atomically to R$ 1.800,00
              assertEquals(occ.plannedAmountMinor, 180_000);
            }
          }
        },
      );

      // =====================================================================
      // Cenário 03 — Despesa Indexada por Categoria no Mesmo Mês (Salário + 13º)
      // + Cenário 06 (Divergência Pós-Pagamento & Complemento em 1 Clique)
      // + Cenário 07 (Liquidação Manual com Valor Divergente)
      // =====================================================================
      await t.step(
        "Cenário 03, 06 e 07: Categoria soma 13º, liquidação manual divergente preserva desvio e receita pós-pagamento gera alerta + complemento 1 clique",
        async () => {
          const ctxRes = await callApi(app, "/api/v1/contexts", {
            method: "POST",
            token: anaToken,
            orgId: alfaOrgId,
            body: {
              name: "Família Cenários 3-6-7",
              contextType: "PERSONAL",
              defaultCurrencyCode: "BRL",
              timezone: "America/Sao_Paulo",
              seedDefaultCategories: false,
            },
          });
          assertEquals(ctxRes.status, 201);
          const famCtxId = (ctxRes.json.data as Record<string, string>).id;
          const famAccId = await createAccount(
            anaToken,
            alfaOrgId,
            famCtxId,
            "Conta Família",
            1_000_000,
          );
          const salCatId = await createCategory(
            anaToken,
            alfaOrgId,
            famCtxId,
            "Salário e Pró-Labore",
            "INCOME",
          );
          const penCatId = await createCategory(
            anaToken,
            alfaOrgId,
            famCtxId,
            "Pensão",
            "EXPENSE",
          );

          await callApi(app, `/api/v1/contexts/${famCtxId}/annual-cycles`, {
            method: "POST",
            token: anaToken,
            orgId: alfaOrgId,
            body: { year: 2026, status: "ACTIVE", seedFromActiveRules: true },
          });

          // Monthly Salário R$ 5.000,00
          const salRec = await callApi(
            app,
            `/api/v1/contexts/${famCtxId}/recurrences`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                description: "Salário Mensal",
                entryKind: "INCOME",
                accountNature: "FIXED_CONTRACT",
                defaultAmountMinor: 500_000,
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 5,
                startDate: "2026-10-05",
                categoryId: salCatId,
              },
            },
          );
          assertEquals(salRec.status, 201);

          // 13º Salário R$ 5.000,00 in Dez/2026 in the same category
          const dec13Res = await callApi(
            app,
            `/api/v1/contexts/${famCtxId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "INCOME",
                description: "13º Salário",
                plannedAmountMinor: 500_000,
                currencyCode: "BRL",
                categoryId: salCatId,
                competenceDate: "2026-12-20",
                dueDate: "2026-12-20",
                initialStatus: "PLANNED",
              },
            },
          );
          assertEquals(dec13Res.status, 201);

          // Cenário 03: Pensão 20,00% sobre categoria "Salário e Pró-Labore"
          const penCatRule = await callApi(
            app,
            `/api/v1/contexts/${famCtxId}/recurrences`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                description: "Pensão Categoria",
                entryKind: "EXPENSE",
                accountNature: "CONTINUOUS_VARIABLE",
                amountMode: "PERCENTAGE_OF_REVENUE",
                indexation: {
                  percentageBps: 2000,
                  targetType: "CATEGORY",
                  baseCategoryId: salCatId,
                },
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 10,
                startDate: "2026-10-10",
                categoryId: penCatId,
              },
            },
          );
          assertEquals(penCatRule.status, 201);
          const penCatRuleId = (penCatRule.json.data as Record<string, string>)
            .id;

          const penDet = await callApi(
            app,
            `/api/v1/recurrences/${penCatRuleId}`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const penOccs = (penDet.json.data as Record<string, unknown>)
            .occurrences as Array<Record<string, unknown>>;
          const novPen = penOccs.find((o) =>
            String(o.competenceDate).startsWith("2026-11")
          )!;
          const decPen = penOccs.find((o) =>
            String(o.competenceDate).startsWith("2026-12")
          )!;
          assertEquals(novPen.plannedAmountMinor, 100_000); // R$ 1.000,00
          assertEquals(decPen.plannedAmountMinor, 200_000); // R$ 2.000,00 (Salário + 13º)

          // Cenário 07: Settle Oct/2026 pension (planned R$ 1.000,00) for manual R$ 995,00 -> variance -R$ 5,00
          const octPen = penOccs.find((o) =>
            String(o.competenceDate).startsWith("2026-10")
          )!;
          const manualSettle = await callApi(
            app,
            `/api/v1/entries/${octPen.id}/settle`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                accountId: famAccId,
                amountMinor: 99_500,
                settlementDate: "2026-10-10",
                mode: "FINAL",
              },
            },
          );
          assertEquals(manualSettle.status, 200);
          const msData = manualSettle.json.data as Record<string, unknown>;
          const msEntry = msData.entry as Record<string, unknown>;
          assertEquals(msEntry.status, "SETTLED");
          assertEquals(msEntry.plannedAmountMinor, 100_000);
          assertEquals(msEntry.settledAmountMinor, 99_500);
          assertEquals(
            (msData.variance as Record<string, unknown>).absoluteMinor,
            -500,
          );

          // Cenário 06: Settle Nov/2026 pension in full (R$ 1.000,00) on 2026-11-05
          const settleNov = await callApi(
            app,
            `/api/v1/entries/${novPen.id}/settle`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                accountId: famAccId,
                amountMinor: 100_000,
                settlementDate: "2026-11-05",
                mode: "FINAL",
              },
            },
          );
          assertEquals(settleNov.status, 200);

          // Then on 2026-11-20 add extra R$ 1.500,00 income in Nov/2026 (20% of 6.500 = 1.300 -> diff +R$ 300,00)
          const extraInc = await callApi(
            app,
            `/api/v1/contexts/${famCtxId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "INCOME",
                description: "Bônus Novembro",
                plannedAmountMinor: 150_000,
                currencyCode: "BRL",
                categoryId: salCatId,
                competenceDate: "2026-11-20",
                dueDate: "2026-11-20",
                initialStatus: "PENDING",
              },
            },
          );
          assertEquals(extraInc.status, 201);
          const warnings = (extraInc.json.meta as Record<string, unknown>)
            .warnings as Array<Record<string, unknown>>;
          const divWarn = warnings.find((w) =>
            w.code === "INDEXED_EXPENSE_POST_PAYMENT_DIVERGENCE"
          );
          assertExists(divWarn);
          assertStringIncludes(String(divWarn.message), "1.000,00");
          assertStringIncludes(String(divWarn.message), "1.300,00");

          // Verify Nov/2026 settled pension remained 100% immutable!
          const penDet2 = await callApi(
            app,
            `/api/v1/recurrences/${penCatRuleId}`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const novPenAfter = ((penDet2.json.data as Record<string, unknown>)
            .occurrences as Array<Record<string, unknown>>).find((o) =>
              o.id === novPen.id
            )!;
          assertEquals(novPenAfter.settledAmountMinor, 100_000);
          assertEquals(novPenAfter.plannedAmountMinor, 100_000);

          // List divergences + dashboard proactive alert
          const divsRes = await callApi(
            app,
            `/api/v1/contexts/${famCtxId}/indexed-expenses/divergences?status=OPEN`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(divsRes.status, 200);
          const divs = divsRes.json.data as Array<Record<string, unknown>>;
          assertEquals(divs.length, 1);
          assertEquals(divs[0].differenceMinor, 30_000);
          const divId = divs[0].id as string;

          const dashRes = await callApi(
            app,
            `/api/v1/reporting/dashboard?contextIds=${famCtxId}&from=2026-11-01&to=2026-11-30`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(dashRes.status, 200);
          const dashAlerts = (dashRes.json.data as Record<string, unknown>)
            .alerts as Array<Record<string, unknown>>;
          assert(
            dashAlerts.some((a) =>
              a.code === "INDEXED_EXPENSE_DIVERGENCE" &&
              a.entityId === novPen.id
            ),
          );

          // 1-click complementary expense creation
          const compRes = await callApi(
            app,
            `/api/v1/indexed-expenses/divergences/${divId}/create-complement`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {},
            },
          );
          assertEquals(compRes.status, 201);
          const compData = compRes.json.data as Record<string, unknown>;
          assertEquals(
            (compData.divergence as Record<string, unknown>).status,
            "COMPLEMENT_CREATED",
          );
          assertEquals(
            (compData.complementaryEntry as Record<string, unknown>)
              .plannedAmountMinor,
            30_000,
          );
          assertEquals(
            (compData.complementaryEntry as Record<string, unknown>).amountMode,
            "FIXED",
          );

          // Calling create-complement or dismiss again returns INDEXED_DIVERGENCE_ALREADY_RESOLVED
          const dupComp = await callApi(
            app,
            `/api/v1/indexed-expenses/divergences/${divId}/dismiss`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {},
            },
          );
          assertEquals(dupComp.status, 422);
          assertEquals(
            (dupComp.json.error as Record<string, unknown>).code,
            "INDEXED_DIVERGENCE_ALREADY_RESOLVED",
          );
        },
      );

      // =====================================================================
      // Cenário 04 & Cenário 05 — Precisão BigInt ROUND_HALF_UP + 4 Saldos, DRE e Fluxo de Caixa
      // =====================================================================
      await t.step(
        "Cenário 04 e 05: Precisão BigInt ROUND_HALF_UP e atualização instantânea em 4 Saldos, DRE e Fluxo de Caixa",
        async () => {
          const ctxRes = await callApi(app, "/api/v1/contexts", {
            method: "POST",
            token: anaToken,
            orgId: alfaOrgId,
            body: {
              name: "Pessoal Cenários 4-5",
              contextType: "PERSONAL",
              defaultCurrencyCode: "BRL",
              timezone: "America/Sao_Paulo",
              seedDefaultCategories: false,
            },
          });
          assertEquals(ctxRes.status, 201);
          const cId = (ctxRes.json.data as Record<string, string>).id;

          const accId = await createAccount(
            anaToken,
            alfaOrgId,
            cId,
            "Conta Corrente",
            600_000, // R$ 6.000,00
          );
          const incCatId = await createCategory(
            anaToken,
            alfaOrgId,
            cId,
            "Rendimentos",
            "INCOME",
          );
          const expCatId = await createCategory(
            anaToken,
            alfaOrgId,
            cId,
            "Obrigações",
            "EXPENSE",
          );

          // Create R$ 1.000,00 reserve -> Reserved = 100_000
          const resCreate = await callApi(
            app,
            `/api/v1/contexts/${cId}/reserves`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Reserva Emergência",
                currencyCode: "BRL",
                targetAmountMinor: 500_000,
                initialContribution: {
                  mode: "VIRTUAL",
                  amountMinor: 100_000,
                  movementDate: "2026-11-01",
                },
              },
            },
          );
          assertEquals(resCreate.status, 201);

          // Precision test (Cenário 04): R$ 100,05 * 50,00% = R$ 50,03 (5003) & R$ 1.000,05 * 33,33% = R$ 333,32 (33332)
          const rPrec1 = await callApi(
            app,
            `/api/v1/contexts/${cId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "INCOME",
                description: "Base 100,05",
                plannedAmountMinor: 10_005,
                currencyCode: "BRL",
                categoryId: incCatId,
                competenceDate: "2026-10-05",
                dueDate: "2026-10-05",
                initialStatus: "PLANNED",
              },
            },
          );
          const ePrec1 = await callApi(
            app,
            `/api/v1/contexts/${cId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "50% sobre 100,05",
                amountMode: "PERCENTAGE_OF_REVENUE",
                indexation: {
                  percentageBps: 5000,
                  targetType: "ENTRY",
                  baseEntryId: (rPrec1.json.data as Record<string, string>).id,
                },
                currencyCode: "BRL",
                categoryId: expCatId,
                competenceDate: "2026-10-05",
                dueDate: "2026-10-10",
                initialStatus: "PLANNED",
              },
            },
          );
          assertEquals(
            (ePrec1.json.data as Record<string, unknown>).plannedAmountMinor,
            5_003,
          );

          const rPrec2 = await callApi(
            app,
            `/api/v1/contexts/${cId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "INCOME",
                description: "Base 1000,05",
                plannedAmountMinor: 100_005,
                currencyCode: "BRL",
                categoryId: incCatId,
                competenceDate: "2026-09-05",
                dueDate: "2026-09-05",
                initialStatus: "PLANNED",
              },
            },
          );
          const ePrec2 = await callApi(
            app,
            `/api/v1/contexts/${cId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "33,33% sobre 1000,05",
                amountMode: "PERCENTAGE_OF_REVENUE",
                indexation: {
                  percentageBps: 3333,
                  targetType: "ENTRY",
                  baseEntryId: (rPrec2.json.data as Record<string, string>).id,
                },
                currencyCode: "BRL",
                categoryId: expCatId,
                competenceDate: "2026-09-05",
                dueDate: "2026-09-10",
                initialStatus: "PLANNED",
              },
            },
          );
          assertEquals(
            (ePrec2.json.data as Record<string, unknown>).plannedAmountMinor,
            33_332,
          );

          // Cenário 05: Nov/2026 income R$ 4.000,00 -> pending expense 25,00% = R$ 1.000,00 due 2026-11-25
          const novInc = await callApi(
            app,
            `/api/v1/contexts/${cId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "INCOME",
                description: "Receita Nov",
                plannedAmountMinor: 400_000,
                currencyCode: "BRL",
                categoryId: incCatId,
                competenceDate: "2026-11-10",
                dueDate: "2026-11-10",
                initialStatus: "PENDING",
              },
            },
          );
          const novIncId = (novInc.json.data as Record<string, string>).id;

          const novExp = await callApi(
            app,
            `/api/v1/contexts/${cId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "Obrigação 25%",
                amountMode: "PERCENTAGE_OF_REVENUE",
                indexation: {
                  percentageBps: 2500,
                  targetType: "ENTRY",
                  baseEntryId: novIncId,
                },
                currencyCode: "BRL",
                categoryId: expCatId,
                competenceDate: "2026-11-10",
                dueDate: "2026-11-25",
                initialStatus: "PENDING",
              },
            },
          );
          assertEquals(
            (novExp.json.data as Record<string, unknown>).plannedAmountMinor,
            100_000,
          );

          const bal1 = await callApi(
            app,
            `/api/v1/contexts/${cId}/balances-summary`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(bal1.status, 200);
          const b1 = bal1.json.data as Record<string, unknown>;
          assertEquals(b1.bankBalanceMinor, 600_000);
          assertEquals(b1.reservedBalanceMinor, 100_000);
          assertEquals(b1.committedBalanceMinor, 100_000);
          assertEquals(b1.freeBalanceMinor, 400_000);

          // Settle Nov income at R$ 4.800,00 -> pending expense becomes R$ 1.200,00
          // (Note: settling income adds +480_000 to bankBalance -> 1_080_000; committed = 120_000; free = 1_080_000 - 100_000 - 120_000 = 860_000)
          assertEquals(
            (await callApi(app, `/api/v1/entries/${novIncId}/settle`, {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                accountId: accId,
                amountMinor: 480_000,
                settlementDate: "2026-11-15",
                mode: "FINAL",
              },
            })).status,
            200,
          );

          const bal2 = await callApi(
            app,
            `/api/v1/contexts/${cId}/balances-summary`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const b2 = bal2.json.data as Record<string, unknown>;
          assertEquals(b2.committedBalanceMinor, 120_000);
          assertEquals(b2.freeBalanceMinor, 860_000);

          // DRE & Projected Cash Flow reflect R$ 1.200,00
          const dreRes = await callApi(
            app,
            `/api/v1/reporting/dre?contextIds=${cId}&fromYearMonth=2026-11&toYearMonth=2026-11`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(dreRes.status, 200);
          const dreLines = (dreRes.json.data as Record<string, unknown>)
            .lines as Array<Record<string, unknown>>;
          const opExpLine = dreLines.find((l) =>
            l.key === "OPERATIONAL_EXPENSES"
          )!;
          assertEquals(opExpLine.totalMinor, 120_000);

          const cfRes = await callApi(
            app,
            `/api/v1/reporting/cash-flow/projected?contextIds=${cId}&horizonDays=30`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(cfRes.status, 200);
          const cfDays = (cfRes.json.data as Record<string, unknown>)
            .days as Array<Record<string, unknown>>;
          const dayNov25 = cfDays.find((d) => d.date === "2026-11-25")!;
          assertEquals(dayNov25.outflowsMinor, 120_000);
        },
      );

      // =====================================================================
      // Cenário 08 — Preservação em Ciclos Anuais + What-If + Fluxo 365d
      // =====================================================================
      await t.step(
        "Cenário 08: Revisão anual preserva fórmula percentual, recalcula ao ajustar receita, What-If propaga impacto e Fluxo 365d projeta slots virtuais",
        async () => {
          const ctxRes = await callApi(app, "/api/v1/contexts", {
            method: "POST",
            token: anaToken,
            orgId: alfaOrgId,
            body: {
              name: "Pessoal Cenário 8",
              contextType: "PERSONAL",
              defaultCurrencyCode: "BRL",
              timezone: "America/Sao_Paulo",
              seedDefaultCategories: false,
            },
          });
          const c8Id = (ctxRes.json.data as Record<string, string>).id;
          const acc8Id = await createAccount(
            anaToken,
            alfaOrgId,
            c8Id,
            "Conta C8",
            0,
          );
          const salCat8 = await createCategory(
            anaToken,
            alfaOrgId,
            c8Id,
            "Salário",
            "INCOME",
          );
          const penCat8 = await createCategory(
            anaToken,
            alfaOrgId,
            c8Id,
            "Pensão",
            "EXPENSE",
          );

          await callApi(app, `/api/v1/contexts/${c8Id}/annual-cycles`, {
            method: "POST",
            token: anaToken,
            orgId: alfaOrgId,
            body: { year: 2026, status: "ACTIVE", seedFromActiveRules: true },
          });

          const salRec = await callApi(
            app,
            `/api/v1/contexts/${c8Id}/recurrences`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                description: "Salário CLT",
                entryKind: "INCOME",
                accountNature: "FIXED_CONTRACT",
                defaultAmountMinor: 500_000,
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 5,
                startDate: "2026-10-05",
                categoryId: salCat8,
              },
            },
          );
          const salRule8Id = (salRec.json.data as Record<string, string>).id;

          const penRec = await callApi(
            app,
            `/api/v1/contexts/${c8Id}/recurrences`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                description: "Pensão",
                entryKind: "EXPENSE",
                accountNature: "FIXED_CONTRACT",
                amountMode: "PERCENTAGE_OF_REVENUE",
                indexation: {
                  percentageBps: 3000,
                  targetType: "RECURRENCE_RULE",
                  baseRecurrenceRuleId: salRule8Id,
                },
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 10,
                startDate: "2026-10-10",
                categoryId: penCat8,
              },
            },
          );
          const penRule8Id = (penRec.json.data as Record<string, string>).id;

          // Settle Oct salary & pension so prepareClosure has history
          const salDet = await callApi(
            app,
            `/api/v1/recurrences/${salRule8Id}`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const penDet = await callApi(
            app,
            `/api/v1/recurrences/${penRule8Id}`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const octSal = ((salDet.json.data as Record<string, unknown>)
            .occurrences as Array<Record<string, unknown>>)[0];
          const octPen = ((penDet.json.data as Record<string, unknown>)
            .occurrences as Array<Record<string, unknown>>)[0];

          await callApi(app, `/api/v1/entries/${octSal.id}/settle`, {
            method: "POST",
            token: anaToken,
            orgId: alfaOrgId,
            body: {
              accountId: acc8Id,
              amountMinor: 500_000,
              settlementDate: "2026-10-05",
              mode: "FINAL",
            },
          });
          await callApi(app, `/api/v1/entries/${octPen.id}/settle`, {
            method: "POST",
            token: anaToken,
            orgId: alfaOrgId,
            body: {
              accountId: acc8Id,
              amountMinor: 150_000,
              settlementDate: "2026-10-10",
              mode: "FINAL",
            },
          });

          // Check 365-day Cash Flow BEFORE 2027 cycle exists (virtual slots!)
          const cf365 = await callApi(
            app,
            `/api/v1/reporting/cash-flow/projected?contextIds=${c8Id}&horizonDays=365`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(cf365.status, 200);
          const cf365Days = (cf365.json.data as Record<string, unknown>)
            .days as Array<Record<string, unknown>>;
          const jan2027Day = cf365Days.find((d) => d.date === "2027-01-10")!;
          // 2027-01-10 has virtual Pensão slot computed dynamically as 30% of virtual Salário CLT (R$ 5.000,00) = R$ 1.500,00
          assertEquals(jan2027Day.outflowsMinor, 150_000);

          // Prepare closure of 2026 -> planning 2027
          const prepRes = await callApi(
            app,
            `/api/v1/contexts/${c8Id}/annual-cycles/2026/prepare-closure`,
            { method: "POST", token: anaToken, orgId: alfaOrgId, body: {} },
          );
          assertEquals(prepRes.status, 200);
          const prepData = prepRes.json.data as Record<string, unknown>;
          const items = prepData.items as Array<Record<string, unknown>>;
          const salItem = items.find((i) => i.recurrenceRuleId === salRule8Id)!;
          const penItem = items.find((i) => i.recurrenceRuleId === penRule8Id)!;
          assertEquals(penItem.amountMode, "PERCENTAGE_OF_REVENUE");
          assertEquals(
            penItem.suggestionReasonCode,
            "REVENUE_INDEXED_FORMULA",
          );

          // Adjust Salário CLT 2027 projection to R$ 5.500,00/mês
          const updSalItem = await callApi(
            app,
            `/api/v1/contexts/${c8Id}/annual-cycles/2026/closure-review/items/${salItem.id}`,
            {
              method: "PUT",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                reviewStatus: "ADJUSTED",
                confirmedMonthlyMinor: Array.from(
                  { length: 12 },
                  () => 550_000,
                ),
                adjustmentJustification: "Reajuste salarial 2027",
              },
            },
          );
          assertEquals(updSalItem.status, 200);

          // Fetch closure review again: Pensão must automatically become R$ 1.650,00/mês!
          const revRes = await callApi(
            app,
            `/api/v1/contexts/${c8Id}/annual-cycles/2026/closure-review`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(revRes.status, 200);
          const revItems = (revRes.json.data as Record<string, unknown>)
            .items as Array<Record<string, unknown>>;
          const penItemAfter = revItems.find((i) => i.id === penItem.id)!;
          const penMonths = penItemAfter.months as Array<
            Record<string, number>
          >;
          for (const pm of penMonths) {
            assertEquals(pm.confirmedAmountMinor, 165_000);
          }
          assertStringIncludes(
            String(penItemAfter.suggestionExplanation),
            "1.650,00",
          );

          // Confirm close 2026 -> activates 2027
          const closeRes = await callApi(
            app,
            `/api/v1/contexts/${c8Id}/annual-cycles/2026/confirm-close`,
            { method: "POST", token: anaToken, orgId: alfaOrgId, body: {} },
          );
          assertEquals(closeRes.status, 200);
          const cyc2027Id = (
            (closeRes.json.data as Record<string, unknown>)
              .activeNextCycle as Record<string, string>
          ).id;

          // Create What-If Simulation increasing Salário CLT (+20% via CATEGORY_DELTA on salCat8)
          const simCreate = await callApi(
            app,
            `/api/v1/contexts/${c8Id}/simulations`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                baseAnnualCycleId: cyc2027Id,
                name: "Simulação Reajuste +20%",
              },
            },
          );
          assertEquals(simCreate.status, 201);
          const simId = (simCreate.json.data as Record<string, string>).id;

          const addAdj = await callApi(
            app,
            `/api/v1/simulations/${simId}/adjustments`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                adjustmentType: "CATEGORY_DELTA",
                label: "Aumento +20% Salário",
                targetCategoryId: salCat8,
                deltaPercentBps: 2000,
                currencyCode: "BRL",
                startYearMonth: "2027-01",
                endYearMonth: "2027-12",
              },
            },
          );
          assertEquals(addAdj.status, 201);

          const simComp = await callApi(
            app,
            `/api/v1/simulations/${simId}?from=2027-01&to=2027-12`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(simComp.status, 200);
          const compData = simComp.json.data as Record<string, unknown>;
          const officialMonths = (compData.official as Record<string, unknown>)
            .months as Array<Record<string, number>>;
          const simMonths = (compData.simulated as Record<string, unknown>)
            .months as Array<Record<string, number>>;

          // Official: Salário 5.500, Pensão 1.650; Simulated: Salário 6.600, Pensão 1.980!
          assertEquals(officialMonths[0].plannedIncomeMinor, 550_000);
          assertEquals(officialMonths[0].plannedExpenseMinor, 165_000);
          assertEquals(simMonths[0].plannedIncomeMinor, 660_000);
          assertEquals(simMonths[0].plannedExpenseMinor, 198_000);
        },
      );

      // =====================================================================
      // Cenário 09 — Mês Sem Receita Base & Cancelamento da Receita Vinculada
      // + Commitment RECEIVABLE + Reversal + FX Custom Rate
      // =====================================================================
      await t.step(
        "Cenário 09 + Compromisso RECEIVABLE + Estorno + Multimoeda sem fallback 1:1",
        async () => {
          // 1. Zero-base & cancellation
          const prevZero = await callApi(
            app,
            `/api/v1/contexts/${empresaCtxId}/indexed-expenses/preview`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                currencyCode: "BRL",
                competenceDate: "2027-01-10",
                indexation: {
                  percentageBps: 1500,
                  targetType: "CATEGORY",
                  baseCategoryId: empresaConsultCatId,
                },
              },
            },
          );
          assertEquals(prevZero.status, 200);
          const pz = prevZero.json.data as Record<string, unknown>;
          assertEquals(pz.computedAmountMinor, 0);
          assertEquals(pz.awaitingBaseRevenue, true);
          const pzWarns = (prevZero.json.meta as Record<string, unknown>)
            .warnings as Array<Record<string, unknown>>;
          assert(pzWarns.some((w) => w.code === "INDEXED_EXPENSE_ZERO_BASE"));

          // Single revenue R$ 2.000,00 -> linked 15% commission R$ 300,00 -> cancel revenue -> commission drops to R$ 0,00
          const consultRev = await callApi(
            app,
            `/api/v1/contexts/${empresaCtxId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "INCOME",
                description: "Projeto Consultoria Único",
                plannedAmountMinor: 200_000,
                currencyCode: "BRL",
                categoryId: empresaConsultCatId,
                competenceDate: "2027-02-05",
                dueDate: "2027-02-05",
                initialStatus: "PENDING",
              },
            },
          );
          const consultRevId = (consultRev.json.data as Record<string, string>)
            .id;

          const commZeroTest = await callApi(
            app,
            `/api/v1/contexts/${empresaCtxId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "Repasse Parceria",
                amountMode: "PERCENTAGE_OF_REVENUE",
                indexation: {
                  percentageBps: 1500,
                  targetType: "ENTRY",
                  baseEntryId: consultRevId,
                },
                currencyCode: "BRL",
                categoryId: empresaComissaoCatId,
                competenceDate: "2027-02-05",
                dueDate: "2027-02-15",
                initialStatus: "PENDING",
              },
            },
          );
          assertEquals(
            (commZeroTest.json.data as Record<string, unknown>)
              .plannedAmountMinor,
            30_000,
          );
          const commZeroId = (commZeroTest.json.data as Record<string, string>)
            .id;

          const cancelRev = await callApi(
            app,
            `/api/v1/entries/${consultRevId}/cancel`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: { reason: "Cliente desistiu" },
            },
          );
          assertEquals(cancelRev.status, 200);
          const cancelWarns = (cancelRev.json.meta as Record<string, unknown>)
            .warnings as Array<Record<string, unknown>>;
          assert(
            cancelWarns.some((w) => w.code === "INDEXED_EXPENSE_ZERO_BASE"),
          );

          const checkComm = await callApi(
            app,
            `/api/v1/contexts/${empresaCtxId}/entries?search=Repasse`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const foundComm = (checkComm.json.data as Array<
            Record<string, unknown>
          >).find((e) => e.id === commZeroId)!;
          assertEquals(foundComm.plannedAmountMinor, 0);

          // 2. Commitment RECEIVABLE cascades to indexed expense in same category/month
          const commExp = await callApi(
            app,
            `/api/v1/contexts/${empresaCtxId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "Royalties Mar/2027",
                amountMode: "PERCENTAGE_OF_REVENUE",
                indexation: {
                  percentageBps: 1000,
                  targetType: "CATEGORY",
                  baseCategoryId: empresaConsultCatId,
                },
                currencyCode: "BRL",
                categoryId: empresaComissaoCatId,
                competenceDate: "2027-03-10",
                dueDate: "2027-03-10",
                initialStatus: "PENDING",
              },
            },
          );
          const royId = (commExp.json.data as Record<string, string>).id;

          const createCommRes = await callApi(
            app,
            `/api/v1/contexts/${empresaCtxId}/commitments`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Contrato Parcelado Consultoria",
                commitmentType: "CONTRACT",
                direction: "RECEIVABLE",
                currencyCode: "BRL",
                totalAmountMinor: 300_000,
                installmentsCount: 1,
                frequency: "MONTHLY",
                nominalDay: 5,
                startDate: "2027-03-05",
                categoryId: empresaConsultCatId,
              },
            },
          );
          assertEquals(createCommRes.status, 201);
          const royAfterComm = await callApi(
            app,
            `/api/v1/contexts/${empresaCtxId}/entries?search=Royalties`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const royItem = (royAfterComm.json.data as Array<
            Record<string, unknown>
          >).find((e) => e.id === royId)!;
          assertEquals(royItem.plannedAmountMinor, 30_000); // 10% of 3.000,00

          // 3. Reversal of settled indexed expense auto-resolves OPEN divergence and recalculates
          await callApi(app, `/api/v1/entries/${royId}/settle`, {
            method: "POST",
            token: anaToken,
            orgId: alfaOrgId,
            body: {
              accountId: empresaAccId,
              amountMinor: 30_000,
              settlementDate: "2026-11-15",
              mode: "FINAL",
            },
          });
          // Add another revenue in Mar/2027 -> creates OPEN divergence
          await callApi(
            app,
            `/api/v1/contexts/${empresaCtxId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "INCOME",
                description: "Consultoria Extra Mar/2027",
                plannedAmountMinor: 100_000,
                currencyCode: "BRL",
                categoryId: empresaConsultCatId,
                competenceDate: "2027-03-20",
                dueDate: "2027-03-20",
                initialStatus: "PENDING",
              },
            },
          );
          const revRoyRes = await callApi(
            app,
            `/api/v1/entries/${royId}/reverse`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: { reason: "Pagamento estornado" },
            },
          );
          assertEquals(revRoyRes.status, 200);
          const revRoyEntry = (revRoyRes.json.data as Record<string, unknown>)
            .entry as Record<string, unknown>;
          assertEquals(revRoyEntry.status, "PENDING");
          assertEquals(revRoyEntry.plannedAmountMinor, 40_000); // 10% of (3.000 + 1.000)

          // 4. Multicurrency without 1:1 fallback + CurrencyService.upsertCustomRate recalculates!
          const usdInc = await callApi(
            app,
            `/api/v1/contexts/${empresaCtxId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "INCOME",
                description: "Consultoria USD",
                plannedAmountMinor: 100_000, // US$ 1.000,00
                currencyCode: "USD",
                categoryId: empresaConsultCatId,
                competenceDate: "2027-04-05",
                dueDate: "2027-04-05",
                initialStatus: "PENDING",
              },
            },
          );
          assertEquals(usdInc.status, 201);

          const fxExp = await callApi(
            app,
            `/api/v1/contexts/${empresaCtxId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "Royalties BRL sobre USD",
                amountMode: "PERCENTAGE_OF_REVENUE",
                indexation: {
                  percentageBps: 1000,
                  targetType: "CATEGORY",
                  baseCategoryId: empresaConsultCatId,
                },
                currencyCode: "BRL",
                categoryId: empresaComissaoCatId,
                competenceDate: "2027-04-10",
                dueDate: "2027-04-10",
                initialStatus: "PENDING",
              },
            },
          );
          assertEquals(fxExp.status, 201);
          const fxExpData = fxExp.json.data as Record<string, unknown>;
          const fxExpWarns = (fxExp.json.meta as Record<string, unknown>)
            .warnings as Array<Record<string, unknown>>;
          // Must NOT fallback 1:1! Must be 0 and emit FX_RATE_MISSING
          assertEquals(fxExpData.plannedAmountMinor, 0);
          assert(fxExpWarns.some((w) => w.code === "FX_RATE_MISSING"));

          // Now upsert custom FX rate USD->BRL = 5.50000000 on 2027-04-05
          const rateUpsert = await callApi(
            app,
            "/api/v1/exchange-rates/custom",
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                baseCurrencyCode: "USD",
                quoteCurrencyCode: "BRL",
                rateDate: "2027-04-05",
                rate: "5.50000000",
              },
            },
          );
          assertEquals(rateUpsert.status, 201);

          // Open indexed expense must automatically recalculate: 10% of (1.000 * 5.50 = R$ 5.500,00) = R$ 550,00 (55_000)!
          const fxExpCheck = await callApi(
            app,
            `/api/v1/contexts/${empresaCtxId}/entries?search=Royalties%20BRL`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const fxUpdated = (fxExpCheck.json.data as Array<
            Record<string, unknown>
          >).find((e) => e.id === fxExpData.id)!;
          assertEquals(fxUpdated.plannedAmountMinor, 55_000);
        },
      );

      // =====================================================================
      // Cenário 10 — Isolamento Multi-Tenant, RLS Fail-Closed & Anti-Ciclo SQL
      // =====================================================================
      await t.step(
        "Cenário 10: Isolamento multi-tenant/contexto, anti-ciclo Zod+DB trigger e RLS fail-closed em indexed_expense_divergences",
        async () => {
          // 1. Cross-context link blocked (Empresa Alfa trying to index to Personal Alfa entry)
          const personalEntries = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/entries`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const persInc = (personalEntries.json.data as Array<
            Record<string, unknown>
          >).find((e) => e.entryKind === "INCOME")!;

          const crossCtxRes = await callApi(
            app,
            `/api/v1/contexts/${empresaCtxId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "Tentativa cross-context",
                amountMode: "PERCENTAGE_OF_REVENUE",
                indexation: {
                  percentageBps: 1000,
                  targetType: "ENTRY",
                  baseEntryId: persInc.id,
                },
                currencyCode: "BRL",
                categoryId: empresaComissaoCatId,
                competenceDate: "2026-11-15",
                dueDate: "2026-11-20",
              },
            },
          );
          assertEquals(crossCtxRes.status, 422);
          assertEquals(
            (crossCtxRes.json.error as Record<string, unknown>).code,
            "INDEXED_TARGET_MUST_BE_INCOME",
          );

          // 2. Cross-organization IDOR blocked (Alfa trying to link Beta entry)
          const betaIncCatId = await createCategory(
            brunoToken,
            betaOrgId,
            betaCtxId,
            "Receita Beta",
            "INCOME",
          );
          const betaIncRes = await callApi(
            app,
            `/api/v1/contexts/${betaCtxId}/entries`,
            {
              method: "POST",
              token: brunoToken,
              orgId: betaOrgId,
              body: {
                entryKind: "INCOME",
                description: "Receita Secreta Beta",
                plannedAmountMinor: 100_000,
                currencyCode: "BRL",
                categoryId: betaIncCatId,
                competenceDate: "2026-11-15",
                dueDate: "2026-11-15",
              },
            },
          );
          const betaIncId = (betaIncRes.json.data as Record<string, string>).id;

          const crossOrgRes = await callApi(
            app,
            `/api/v1/contexts/${empresaCtxId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "Tentativa IDOR Beta",
                amountMode: "PERCENTAGE_OF_REVENUE",
                indexation: {
                  percentageBps: 1000,
                  targetType: "ENTRY",
                  baseEntryId: betaIncId,
                },
                currencyCode: "BRL",
                categoryId: empresaComissaoCatId,
                competenceDate: "2026-11-15",
                dueDate: "2026-11-20",
              },
            },
          );
          assertEquals(crossOrgRes.status, 404);

          // 3. Anti-cycle: EXPENSE -> EXPENSE rejected
          const fixedExpRes = await callApi(
            app,
            `/api/v1/contexts/${empresaCtxId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "Despesa Fixa Base",
                plannedAmountMinor: 50_000,
                currencyCode: "BRL",
                categoryId: empresaComissaoCatId,
                competenceDate: "2026-11-15",
                dueDate: "2026-11-20",
              },
            },
          );
          const fixedExpId = (fixedExpRes.json.data as Record<string, string>)
            .id;

          const expToExpRes = await callApi(
            app,
            `/api/v1/contexts/${empresaCtxId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "Ciclo Proibido",
                amountMode: "PERCENTAGE_OF_REVENUE",
                indexation: {
                  percentageBps: 1000,
                  targetType: "ENTRY",
                  baseEntryId: fixedExpId,
                },
                currencyCode: "BRL",
                categoryId: empresaComissaoCatId,
                competenceDate: "2026-11-15",
                dueDate: "2026-11-20",
              },
            },
          );
          assertEquals(expToExpRes.status, 422);
          assertEquals(
            (expToExpRes.json.error as Record<string, unknown>).code,
            "INDEXED_TARGET_MUST_BE_INCOME",
          );
          assertFalse(
            String(
              (expToExpRes.json.error as Record<string, unknown>).message,
            ).includes("PERCENTAGE_OF_REVENUE"),
          );

          // 4. Direct PostgreSQL trigger & RLS fail-closed enforcement
          let triggerFailed = false;
          try {
            await adminDb!.db.execute(sql`
              INSERT INTO financial_entries (
                id, organization_id, context_id, entry_kind, origin_type,
                description, currency_code, planned_amount_minor, settled_amount_minor,
                category_id, competence_date, due_date, status, dre_eligible,
                amount_mode, index_percentage_bps, index_target_type, index_base_entry_id,
                created_by_user_id
              )
              SELECT
                gen_random_uuid(), organization_id, context_id, 'EXPENSE', 'MANUAL',
                'SQL Trigger Bypass Test', 'BRL', 0, 0,
                category_id, competence_date, due_date, 'PENDING', true,
                'PERCENTAGE_OF_REVENUE', 1000, 'ENTRY', ${fixedExpId}::uuid,
                created_by_user_id
              FROM financial_entries
              WHERE id = ${fixedExpId}::uuid
            `);
          } catch (err) {
            triggerFailed = true;
            const msg = String(err);
            assert(
              msg.includes("INCOME") || msg.includes("23514"),
              `Unexpected SQL error: ${msg}`,
            );
          }
          assert(
            triggerFailed,
            "SQL trigger enforce_indexed_target_is_income must reject EXPENSE -> EXPENSE",
          );

          // RLS fail-closed check as finance_app without app.current_org_id
          const rlsEmpty = await appDb!.db.execute(
            sql`SELECT count(*)::int AS cnt FROM indexed_expense_divergences`,
          );
          assertEquals(
            Number((rlsEmpty[0] as Record<string, unknown>).cnt),
            0,
          );

          // Beta user cannot see Alfa divergences via HTTP
          const betaDivList = await callApi(
            app,
            `/api/v1/contexts/${betaCtxId}/indexed-expenses/divergences?status=ALL`,
            { token: brunoToken, orgId: betaOrgId },
          );
          assertEquals(betaDivList.status, 200);
          assertEquals((betaDivList.json.data as unknown[]).length, 0);
        },
      );
    } finally {
      await appDb?.close().catch(() => {});
      await adminDb?.close().catch(() => {});
      await pg.stop();
      await Deno.remove(storageDir, { recursive: true }).catch(() => {});
    }
  },
});

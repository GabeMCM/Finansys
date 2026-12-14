import {
  assert,
  assertEquals,
  assertExists,
  assertFalse,
  assertStringIncludes,
} from "@std/assert";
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
    "TASK-008 Stage 9 Categories & Subcategories Management (All 10 Gherkin Scenarios, 2-Level SQL Trigger, Usage Counts, Reparent, Delete, Merge + Closed Cycles + Stage 8 Cascade, DRE Override, RLS Fail-Closed)",
  sanitizeOps: false,
  sanitizeResources: false,
  async fn(t) {
    const pg = await startEphemeralPostgres();
    const storageDir = await Deno.makeTempDir({ prefix: "cf_cat_mgmt_test_" });

    let appDb: DbConnection | undefined;
    let adminDb: DbConnection | undefined;

    try {
      const config = loadConfig({
        APP_ENV: "test",
        DATABASE_URL: pg.appUrl,
        ADMIN_DATABASE_URL: pg.adminUrl,
        JWT_SECRET: "categories-mgmt-integration-secret-32c",
        CORS_ORIGIN: "http://localhost:5173",
        COOKIE_SECURE: "false",
        STORAGE_DIR: storageDir,
      });

      appDb = createDbConnection(pg.appUrl, { max: 5 });
      adminDb = createDbConnection(pg.adminUrl, { max: 2 });

      const clock = new FixedClock("2026-12-04T12:00:00Z");
      const { app } = createApp({ db: appDb, config, clock });

      // 1. Register Org Alfa (Ana) & Org Beta (Bruno)
      const regAna = await callApi(app, "/api/v1/auth/register", {
        method: "POST",
        body: {
          fullName: "Ana Alfa",
          email: "ana.cat@alfa.test",
          password: "Password!1234",
          organizationName: "Organização Alfa",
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
          email: "bruno.cat@beta.test",
          password: "Password!1234",
          organizationName: "Organização Beta",
          baseCurrencyCode: "BRL",
          initialContextName: "Pessoal Beta",
        },
      });
      assertEquals(regBruno.status, 201);
      const brunoData = regBruno.json.data as Record<string, unknown>;
      const brunoToken = brunoData.accessToken as string;
      const betaOrgId =
        (brunoData.activeOrganization as Record<string, string>).id;

      // Contexts in Alfa: Empresa Alfa + Pessoal Alfa
      const listAlfaCtx = await callApi(app, "/api/v1/contexts", {
        token: anaToken,
        orgId: alfaOrgId,
      });
      assertEquals(listAlfaCtx.status, 200);
      const empresaCtxId =
        (listAlfaCtx.json.data as Array<Record<string, string>>)[0].id;

      const createPessoalRes = await callApi(app, "/api/v1/contexts", {
        method: "POST",
        token: anaToken,
        orgId: alfaOrgId,
        body: {
          name: "Pessoal Alfa",
          contextType: "PERSONAL",
          defaultCurrencyCode: "BRL",
          timezone: "America/Sao_Paulo",
          seedDefaultCategories: true,
        },
      });
      assertEquals(createPessoalRes.status, 201);
      const pessoalCtxId =
        (createPessoalRes.json.data as Record<string, string>).id;

      // Context in Beta
      const listBetaCtx = await callApi(app, "/api/v1/contexts", {
        token: brunoToken,
        orgId: betaOrgId,
      });
      const betaCtxId =
        (listBetaCtx.json.data as Array<Record<string, string>>)[0].id;

      // Invite Carla (MANAGER with full category:read/manage + cycle:override_closed)
      // and Diego (OPERATOR with category:read, WITHOUT category:manage)
      const inviteAndAccept = async (
        email: string,
        fullName: string,
        role: "MANAGER" | "OPERATOR",
        permissions: string[],
      ): Promise<string> => {
        const inv = await callApi(
          app,
          "/api/v1/organizations/current/invitations",
          {
            method: "POST",
            token: anaToken,
            orgId: alfaOrgId,
            body: {
              email,
              role,
              contextGrants: [
                { contextId: empresaCtxId, permissions },
                { contextId: pessoalCtxId, permissions },
              ],
            },
          },
        );
        assertEquals(inv.status, 201);
        const invToken = (inv.json.data as Record<string, string>).inviteToken;
        const acc = await callApi(
          app,
          `/api/v1/invitations/${invToken}/accept`,
          {
            method: "POST",
            body: { fullName, password: "Password!1234" },
          },
        );
        assertEquals(acc.status, 200);
        const login = await callApi(app, "/api/v1/auth/login", {
          method: "POST",
          body: { email, password: "Password!1234" },
        });
        assertEquals(login.status, 200);
        return (login.json.data as Record<string, string>).accessToken;
      };

      const carlaToken = await inviteAndAccept(
        "carla.mgr@alfa.test",
        "Carla Gestora",
        "MANAGER",
        [
          "context:read",
          "category:read",
          "category:manage",
          "account:read",
          "account:write",
          "entry:read",
          "entry:create",
          "entry:update",
          "entry:settle",
          "recurrence:read",
          "recurrence:manage",
          "cycle:read",
          "cycle:manage",
          "cycle:close",
          "cycle:override_closed",
          "card:read",
          "card:manage",
          "card:purchase",
          "report:read",
        ],
      );

      const diegoToken = await inviteAndAccept(
        "diego.op@alfa.test",
        "Diego Operador",
        "OPERATOR",
        [
          "context:read",
          "category:read",
          "account:read",
          "entry:read",
          "entry:create",
        ],
      );

      // Create checking account and credit card in Pessoal Alfa & Empresa Alfa
      const createAccount = async (ctxId: string, name: string) => {
        const r = await callApi(app, `/api/v1/contexts/${ctxId}/accounts`, {
          method: "POST",
          token: anaToken,
          orgId: alfaOrgId,
          body: {
            name,
            accountType: "CHECKING",
            currencyCode: "BRL",
            initialBalanceMinor: 500000,
            initialBalanceDate: "2025-01-01",
          },
        });
        assertEquals(r.status, 201);
        return (r.json.data as Record<string, string>).id;
      };

      const pessoalAccountId = await createAccount(
        pessoalCtxId,
        "Conta Pessoal",
      );
      const empresaAccountId = await createAccount(
        empresaCtxId,
        "Conta Empresa",
      );

      const pessoalCardRes = await callApi(
        app,
        `/api/v1/contexts/${pessoalCtxId}/credit-cards`,
        {
          method: "POST",
          token: anaToken,
          orgId: alfaOrgId,
          body: {
            name: "Cartão Pessoal",
            currencyCode: "BRL",
            creditLimitMinor: 1000000,
            closingDay: 5,
            dueDay: 12,
          },
        },
      );
      assertEquals(pessoalCardRes.status, 201);
      const pessoalCardId =
        (pessoalCardRes.json.data as Record<string, string>).id;

      // Helper to fetch categories map
      const listCats = async (
        ctxId: string,
        qs = "",
        token = carlaToken,
        orgId = alfaOrgId,
      ) => {
        const r = await callApi(
          app,
          `/api/v1/contexts/${ctxId}/categories${qs}`,
          { token, orgId },
        );
        assertEquals(r.status, 200);
        return r.json.data as Array<Record<string, unknown>>;
      };

      // =======================================================================
      // Cenário 01 & PD-05: Listagem enriquecida, busca, filtros, reorder e contagem exata sem N+1/dupla contagem
      // =======================================================================
      await t.step(
        "Cenário 01 & PD-05: listCategories com search, nature, dreClassification, includeUsageCounts=false/true, reorder e zero dupla contagem",
        async () => {
          const allEmpresaCats = await listCats(
            empresaCtxId,
            "?includeInactive=false&includeUsageCounts=true",
          );
          assert(allEmpresaCats.length >= 12);

          // Verifica seed defaults colorToken & iconName
          const energiaCat = allEmpresaCats.find((c) =>
            (c.name as string).includes("Energia")
          )!;
          assertExists(energiaCat);
          assertEquals(energiaCat.colorToken, "amber");
          assertEquals(energiaCat.iconName, "zap");

          // Criar subcategoria sob Energia para testar search preservando pai
          const subContaLuz = await callApi(
            app,
            `/api/v1/contexts/${empresaCtxId}/categories`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                name: "Conta de Energia Solar",
                nature: "EXPENSE",
                parentId: energiaCat.id,
              },
            },
          );
          assertEquals(subContaLuz.status, 201);
          const subLuzId = (subContaLuz.json.data as Record<string, string>).id;

          // Criar 1 entrada na subcategoria e 1 entrada direta na raiz Energia
          const eSub = await callApi(
            app,
            `/api/v1/contexts/${empresaCtxId}/entries`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "Fatura Solar",
                plannedAmountMinor: 15000,
                currencyCode: "BRL",
                categoryId: energiaCat.id,
                subcategoryId: subLuzId,
                competenceDate: "2026-12-01",
                dueDate: "2026-12-10",
              },
            },
          );
          assertEquals(eSub.status, 201);

          const eDirect = await callApi(
            app,
            `/api/v1/contexts/${empresaCtxId}/entries`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "Água Empresa",
                plannedAmountMinor: 8000,
                currencyCode: "BRL",
                categoryId: energiaCat.id,
                competenceDate: "2026-12-02",
                dueDate: "2026-12-12",
              },
            },
          );
          assertEquals(eDirect.status, 201);

          // Search "Solar" deve manter o pai "Energia, Água e Internet" e mostrar usageCounts exatos sem dupla contagem
          const searchRes = await listCats(
            empresaCtxId,
            "?search=Solar&nature=EXPENSE&dreClassification=OPERATIONAL_VARIABLE",
          );
          assertEquals(searchRes.length, 2);
          const parentDto = searchRes.find((c) => c.id === energiaCat.id)!;
          const childDto = searchRes.find((c) => c.id === subLuzId)!;
          const parentUsage = parentDto.usageCounts as Record<string, number>;
          const childUsage = childDto.usageCounts as Record<string, number>;
          assertEquals(childUsage.directLinksCount, 1);
          assertEquals(childUsage.totalLinksCount, 1);
          assertEquals(parentUsage.directLinksCount, 1);
          assertEquals(parentUsage.childrenCount, 1);
          assertEquals(parentUsage.totalLinksCount, 2); // 1 direct + 1 child (zero double count!)

          // Query param includeUsageCounts=false deve omitir usageCounts (evitando bug z.coerce.boolean("false"))
          const noUsageRes = await listCats(
            empresaCtxId,
            "?includeUsageCounts=false",
          );
          assertEquals(noUsageRes[0].usageCounts, undefined);

          // Reorder categories
          const moradiaCat = allEmpresaCats.find((c) => c.name === "Moradia")!;
          const reorderRes = await callApi(
            app,
            `/api/v1/contexts/${empresaCtxId}/categories/reorder`,
            {
              method: "PUT",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                items: [
                  { categoryId: energiaCat.id, sortOrder: 1 },
                  { categoryId: moradiaCat.id, sortOrder: 2 },
                ],
              },
            },
          );
          assertEquals(reorderRes.status, 200);
          assertEquals(
            (reorderRes.json.data as Record<string, number>).updatedCount,
            2,
          );

          // Verificar ordem persistida (sortOrder=0 vem antes de 1 e 2, e 1 antes de 2)
          const orderedRes = await listCats(
            empresaCtxId,
            "?nature=EXPENSE&includeUsageCounts=false",
          );
          const idx1 = orderedRes.findIndex((c) => c.id === energiaCat.id);
          const idx2 = orderedRes.findIndex((c) => c.id === moradiaCat.id);
          assert(idx1 >= 0 && idx2 > idx1);
        },
      );

      // =======================================================================
      // Cenário 02 & Cenário 09: Edição completa, unicidade case-insensitive, herança + override DRE no ReportingService
      // =======================================================================
      await t.step(
        "Cenário 02 & Cenário 09: Renomear pai/sub, alterar cor/ícone/DRE, unicidade case-insensitive, herança DRE e override fino refletido no DRE",
        async () => {
          const pessoalCats = await listCats(pessoalCtxId);
          const moradia = pessoalCats.find((c) => c.name === "Moradia")!;

          // Criar subcategoria "Aluguel" SEM dreClassification -> deve herdar OPERATIONAL_FIXED de Moradia
          const subAluguelRes = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                name: "Aluguel",
                nature: "EXPENSE",
                parentId: moradia.id,
              },
            },
          );
          assertEquals(subAluguelRes.status, 201);
          const subAluguel = subAluguelRes.json.data as Record<string, unknown>;
          assertEquals(subAluguel.dreClassification, "OPERATIONAL_FIXED");

          // Unicidade case-insensitive e trim ("  moradia  " e "aluguel") -> 409
          const dupRoot = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: { name: "  moradia  ", nature: "EXPENSE" },
            },
          );
          assertEquals(dupRoot.status, 409);

          const dupSub = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                name: "  aluguel ",
                nature: "EXPENSE",
                parentId: moradia.id,
              },
            },
          );
          assertEquals(dupSub.status, 409);

          // Criar subcategoria "Luz" e "Manutenção" (Manutenção com override OPERATIONAL_VARIABLE)
          const subLuzRes = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: { name: "Luz", nature: "EXPENSE", parentId: moradia.id },
            },
          );
          assertEquals(subLuzRes.status, 201);
          const subLuzId = (subLuzRes.json.data as Record<string, string>).id;

          const subManutRes = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                name: "Manutenção",
                nature: "EXPENSE",
                parentId: moradia.id,
                dreClassification: "OPERATIONAL_VARIABLE",
              },
            },
          );
          assertEquals(subManutRes.status, 201);
          const subManut = subManutRes.json.data as Record<string, unknown>;
          assertEquals(subManut.dreClassification, "OPERATIONAL_VARIABLE");

          // Renomear "Luz" -> "Energia Elétrica" e atualizar cor/ícone/DRE em "Moradia"
          const patchSub = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories/${subLuzId}`,
            {
              method: "PATCH",
              token: carlaToken,
              orgId: alfaOrgId,
              body: { name: "Energia Elétrica" },
            },
          );
          assertEquals(patchSub.status, 200);
          assertEquals(
            (patchSub.json.data as Record<string, unknown>).name,
            "Energia Elétrica",
          );

          const patchParent = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories/${moradia.id}`,
            {
              method: "PATCH",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                dreClassification: "OPERATIONAL_FIXED",
                colorToken: "teal",
                iconName: "home",
                sortOrder: 1,
              },
            },
          );
          assertEquals(patchParent.status, 200);
          assertEquals(
            (patchParent.json.data as Record<string, unknown>).colorToken,
            "teal",
          );

          // Lançar despesas liquidadas em "Aluguel" (FIXED = R$ 2.000) e "Manutenção" (VARIABLE = R$ 500)
          const createSettledExpense = async (
            subId: string,
            desc: string,
            amount: number,
          ) => {
            const e = await callApi(
              app,
              `/api/v1/contexts/${pessoalCtxId}/entries`,
              {
                method: "POST",
                token: carlaToken,
                orgId: alfaOrgId,
                body: {
                  entryKind: "EXPENSE",
                  description: desc,
                  plannedAmountMinor: amount,
                  currencyCode: "BRL",
                  categoryId: moradia.id,
                  subcategoryId: subId,
                  competenceDate: "2026-12-03",
                  dueDate: "2026-12-03",
                },
              },
            );
            assertEquals(e.status, 201);
            const eid = (e.json.data as Record<string, string>).id;
            const s = await callApi(app, `/api/v1/entries/${eid}/settle`, {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                accountId: pessoalAccountId,
                amountMinor: amount,
                settlementDate: "2026-12-03",
                mode: "FINAL",
              },
            });
            assertEquals(s.status, 200);
          };

          await createSettledExpense(
            subAluguel.id as string,
            "Aluguel Dez",
            200000,
          );
          await createSettledExpense(
            subManut.id as string,
            "Reparo Torneira",
            50000,
          );

          // Conferir DRE: Aluguel deve entrar em OPERATIONAL_FIXED (200000) e Manutenção em OPERATIONAL_VARIABLE (50000)
          const dreRes = await callApi(
            app,
            `/api/v1/reporting/dre?contextIds=${pessoalCtxId}&fromYearMonth=2026-12&toYearMonth=2026-12&mode=EFFECTIVE_COMPETENCE`,
            { token: carlaToken, orgId: alfaOrgId },
          );
          assertEquals(dreRes.status, 200);
          const dreLines = (dreRes.json.data as Record<string, unknown>)
            .lines as Array<
              Record<string, unknown>
            >;
          const fixedLine = dreLines.find((l) =>
            l.key === "OPERATIONAL_FIXED"
          )!;
          const varLine = dreLines.find((l) =>
            l.key === "OPERATIONAL_VARIABLE"
          )!;
          assertEquals(fixedLine.totalMinor, 200000);
          assertEquals(varLine.totalMinor, 50000);

          // Trilha de auditoria deve registrar CATEGORY_UPDATED com beforeState/afterState
          const auditRows = await adminDb!.sql<{
            before_state: Record<string, unknown>;
            after_state: Record<string, unknown>;
          }[]>`
            SELECT before_state, after_state
            FROM audit_logs
            WHERE organization_id = ${alfaOrgId}
              AND entity_id = ${subLuzId}
              AND action = 'CATEGORY_UPDATED'
            ORDER BY occurred_at DESC
            LIMIT 1
          `;
          assertEquals(auditRows[0].before_state.name, "Luz");
          assertEquals(auditRows[0].after_state.name, "Energia Elétrica");
        },
      );

      // =======================================================================
      // Cenário 03 + Stage 8 Cascade + SQL Trigger: Reparent (Mover, Promover, Rebaixar, Bloqueios)
      // =======================================================================
      await t.step(
        "Cenário 03 + Stage 8 + SQL Trigger: reparent (mover, promover, rebaixar), anti-3o-nivel, natureza, trigger SQL e cascata de receita indexada",
        async () => {
          const pessoalCats = await listCats(pessoalCtxId);
          const outrasDesp = pessoalCats.find((c) =>
            c.name === "Outras Despesas"
          )!;
          const transporte = pessoalCats.find((c) => c.name === "Transporte")!;
          const salario = pessoalCats.find((c) =>
            (c.name as string).includes("Salário")
          )!;
          const outrosGanhos = pessoalCats.find((c) =>
            c.name === "Outras Receitas"
          )!;

          // Criar subcategoria "Pedágio" sob "Outras Despesas" com lançamento, recorrência, compromisso e compra cartão
          const pedagioRes = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                name: "Pedágio",
                nature: "EXPENSE",
                parentId: outrasDesp.id,
              },
            },
          );
          assertEquals(pedagioRes.status, 201);
          const pedagioId = (pedagioRes.json.data as Record<string, string>).id;

          const pedagioEntry = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/entries`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "Pedágio Rodovia",
                plannedAmountMinor: 3500,
                currencyCode: "BRL",
                categoryId: outrasDesp.id,
                subcategoryId: pedagioId,
                competenceDate: "2026-12-04",
                dueDate: "2026-12-04",
              },
            },
          );
          assertEquals(pedagioEntry.status, 201);
          const pedagioEntryId =
            (pedagioEntry.json.data as Record<string, string>).id;

          const pedagioPurchase = await callApi(
            app,
            `/api/v1/credit-cards/${pessoalCardId}/purchases`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                description: "Sem Parar",
                originalAmountMinor: 4900,
                originalCurrencyCode: "BRL",
                purchaseDate: "2026-12-02",
                installmentsCount: 1,
                categoryId: outrasDesp.id,
                subcategoryId: pedagioId,
              },
            },
          );
          assertEquals(pedagioPurchase.status, 201);

          // 1. Mover "Pedágio" de "Outras Despesas" para "Transporte"
          const moveRes = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories/${pedagioId}/reparent`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: { targetParentId: transporte.id },
            },
          );
          assertEquals(moveRes.status, 200);
          const moveData = moveRes.json.data as Record<string, unknown>;
          assertEquals(
            (moveData.category as Record<string, unknown>).parentId,
            transporte.id,
          );
          assertEquals(
            (moveData.migratedCounts as Record<string, number>).entries,
            1,
          );
          assertEquals(
            (moveData.migratedCounts as Record<string, number>).cardPurchases,
            1,
          );

          // Confirmar no banco que financial_entries aponta para (Transporte, Pedágio)
          const [entryAfterMove] = await adminDb!.sql<{
            category_id: string;
            subcategory_id: string;
          }[]>`
            SELECT category_id, subcategory_id FROM financial_entries WHERE id = ${pedagioEntryId}
          `;
          assertEquals(entryAfterMove.category_id, transporte.id);
          assertEquals(entryAfterMove.subcategory_id, pedagioId);

          // 2. Bloquear 3º nível (criar sob Pedágio e reparent para Pedágio)
          const thirdLevelCreate = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                name: "Terceiro Nivel",
                nature: "EXPENSE",
                parentId: pedagioId,
              },
            },
          );
          assertEquals(thirdLevelCreate.status, 422);
          assertEquals(
            (thirdLevelCreate.json.error as Record<string, string>).code,
            "CATEGORY_MAX_DEPTH_EXCEEDED",
          );

          // Bloquear troca de natureza (mover Pedágio EXPENSE para Salário INCOME)
          const crossNatureMove = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories/${pedagioId}/reparent`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: { targetParentId: salario.id },
            },
          );
          assertEquals(crossNatureMove.status, 422);
          assertEquals(
            (crossNatureMove.json.error as Record<string, string>).code,
            "CATEGORY_NATURE_MISMATCH",
          );

          // Bloquear rebaixar Transporte porque ela possui filha (Pedágio)
          const demoteWithChild = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories/${transporte.id}/reparent`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: { targetParentId: outrasDesp.id },
            },
          );
          assertEquals(demoteWithChild.status, 422);
          assertEquals(
            (demoteWithChild.json.error as Record<string, string>).code,
            "CATEGORY_MAX_DEPTH_EXCEEDED",
          );

          // 3. Promover Pedágio a categoria raiz
          const promoRes = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories/${pedagioId}/reparent`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: { targetParentId: null },
            },
          );
          assertEquals(promoRes.status, 200);
          assertEquals(
            (promoRes.json.data as Record<string, Record<string, unknown>>)
              .category.parentId,
            null,
          );
          const [entryAfterPromo] = await adminDb!.sql<{
            category_id: string;
            subcategory_id: string | null;
          }[]>`
            SELECT category_id, subcategory_id FROM financial_entries WHERE id = ${pedagioEntryId}
          `;
          assertEquals(entryAfterPromo.category_id, pedagioId);
          assertEquals(entryAfterPromo.subcategory_id, null);

          // 4. Rebaixar Pedágio (sem filhas) para subcategoria de Transporte
          const demoteRes = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories/${pedagioId}/reparent`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: { targetParentId: transporte.id },
            },
          );
          assertEquals(demoteRes.status, 200);
          const [entryAfterDemote] = await adminDb!.sql<{
            category_id: string;
            subcategory_id: string | null;
          }[]>`
            SELECT category_id, subcategory_id FROM financial_entries WHERE id = ${pedagioEntryId}
          `;
          assertEquals(entryAfterDemote.category_id, transporte.id);
          assertEquals(entryAfterDemote.subcategory_id, pedagioId);

          // 5. Stage 8 Cascata: Subcategoria INCOME usada por despesa indexada a categoria pai
          const bonusSubRes = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                name: "Bônus Anual",
                nature: "INCOME",
                parentId: salario.id,
              },
            },
          );
          assertEquals(bonusSubRes.status, 201);
          const bonusSubId =
            (bonusSubRes.json.data as Record<string, string>).id;

          const incEntryRes = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/entries`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "INCOME",
                description: "Bônus 2026",
                plannedAmountMinor: 100000,
                currencyCode: "BRL",
                categoryId: salario.id,
                subcategoryId: bonusSubId,
                competenceDate: "2026-12-04",
                dueDate: "2026-12-04",
              },
            },
          );
          assertEquals(incEntryRes.status, 201);

          // Despesa indexada a 10% de toda a categoria Salário -> inicialmente R$ 100,00 (10000)
          const idxExpRes = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/entries`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "Dízimo sobre Salário",
                amountMode: "PERCENTAGE_OF_REVENUE",
                indexation: {
                  percentageBps: 1000,
                  targetType: "CATEGORY",
                  baseCategoryId: salario.id,
                },
                currencyCode: "BRL",
                categoryId: outrasDesp.id,
                competenceDate: "2026-12-05",
                dueDate: "2026-12-10",
              },
            },
          );
          assertEquals(idxExpRes.status, 201);
          const idxExpId = (idxExpRes.json.data as Record<string, string>).id;
          assertEquals(
            (idxExpRes.json.data as Record<string, number>).plannedAmountMinor,
            10000,
          );

          // Mover "Bônus Anual" de "Salário" para "Outras Receitas" -> despesa indexada a "Salário" deve cair atomicamente para 0!
          const moveIncSub = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories/${bonusSubId}/reparent`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: { targetParentId: outrosGanhos.id },
            },
          );
          assertEquals(moveIncSub.status, 200);
          const [idxAfterMove] = await adminDb!.sql<{
            planned_amount_minor: string;
          }[]>`
            SELECT planned_amount_minor::text FROM financial_entries WHERE id = ${idxExpId}
          `;
          assertEquals(Number(idxAfterMove.planned_amount_minor), 0);

          // 6. Testar trigger SQL `trg_categories_tree_integrity` diretamente (bloqueando 3º nível no banco)
          let sqlTriggerBlocked = false;
          try {
            await adminDb!.sql`
              INSERT INTO categories (id, organization_id, context_id, parent_id, name, nature, is_active)
              VALUES (
                '01937b50-9999-7000-8000-000000000999',
                ${alfaOrgId},
                ${pessoalCtxId},
                ${pedagioId},
                'SQL 3o Nivel',
                'EXPENSE',
                true
              )
            `;
          } catch (err) {
            sqlTriggerBlocked = true;
            assertStringIncludes(
              String(err),
              "Categories support at most 2 hierarchy levels",
            );
          }
          assert(sqlTriggerBlocked);
        },
      );

      // =======================================================================
      // Cenário 04: Exclusão definitiva segura apenas quando 0 vínculos e 0 filhas
      // =======================================================================
      await t.step(
        "Cenário 04: Excluir categoria com 0 vínculos (204 + auditoria) e bloquear exclusão com vínculos (422 CATEGORY_HAS_LINKS)",
        async () => {
          const tempCat = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: { name: "Teste Errado", nature: "EXPENSE" },
            },
          );
          assertEquals(tempCat.status, 201);
          const tempId = (tempCat.json.data as Record<string, string>).id;

          const delOk = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories/${tempId}`,
            { method: "DELETE", token: carlaToken, orgId: alfaOrgId },
          );
          assertEquals(delOk.status, 204);

          const delAudit = await adminDb!.sql<{ count: string }[]>`
            SELECT COUNT(*)::text AS count
            FROM audit_logs
            WHERE organization_id = ${alfaOrgId}
              AND entity_id = ${tempId}
              AND action = 'CATEGORY_DELETED'
          `;
          assertEquals(Number(delAudit[0].count), 1);

          // Moradia possui filhas + lançamentos -> 422 CATEGORY_HAS_LINKS
          const pessoalCats = await listCats(pessoalCtxId);
          const moradia = pessoalCats.find((c) => c.name === "Moradia")!;
          const delBlocked = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories/${moradia.id}`,
            { method: "DELETE", token: carlaToken, orgId: alfaOrgId },
          );
          assertEquals(delBlocked.status, 422);
          assertEquals(
            (delBlocked.json.error as Record<string, string>).code,
            "CATEGORY_HAS_LINKS",
          );
        },
      );

      // =======================================================================
      // Cenário 05: Inativação coordenada em cascata & reativação coordenada
      // =======================================================================
      await t.step(
        "Cenário 05: Inativar categoria pai com filhas ativas requer cascadeInactive, inativa filhas atomicamente e preserva histórico no DRE",
        async () => {
          const pessoalCats = await listCats(pessoalCtxId);
          const lazer = pessoalCats.find((c) => c.name === "Lazer")!;

          const subCinema = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: { name: "Cinema", nature: "EXPENSE", parentId: lazer.id },
            },
          );
          assertEquals(subCinema.status, 201);
          const cinemaId = (subCinema.json.data as Record<string, string>).id;

          const subViagens = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: { name: "Viagens", nature: "EXPENSE", parentId: lazer.id },
            },
          );
          assertEquals(subViagens.status, 201);
          const viagensId = (subViagens.json.data as Record<string, string>).id;

          // Lançamento histórico em Lazer > Cinema
          const eCinema = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/entries`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "Ingresso IMAX",
                plannedAmountMinor: 8000,
                currencyCode: "BRL",
                categoryId: lazer.id,
                subcategoryId: cinemaId,
                competenceDate: "2026-12-01",
                dueDate: "2026-12-01",
              },
            },
          );
          assertEquals(eCinema.status, 201);
          await callApi(
            app,
            `/api/v1/entries/${
              (eCinema.json.data as Record<string, string>).id
            }/settle`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                accountId: pessoalAccountId,
                amountMinor: 8000,
                settlementDate: "2026-12-01",
                mode: "FINAL",
              },
            },
          );

          // Sem cascadeInactive -> bloqueia informando 2 subcategorias ativas
          const inactNoCascade = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories/${lazer.id}`,
            {
              method: "PATCH",
              token: carlaToken,
              orgId: alfaOrgId,
              body: { isActive: false },
            },
          );
          assertEquals(inactNoCascade.status, 422);
          assertEquals(
            (inactNoCascade.json.error as Record<string, string>).code,
            "CATEGORY_INACTIVE_PARENT",
          );
          assertStringIncludes(
            (inactNoCascade.json.error as Record<string, string>).message,
            "2 subcategoria",
          );

          // Com cascadeInactive: true -> inativa pai e ambas filhas
          const inactCascade = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories/${lazer.id}`,
            {
              method: "PATCH",
              token: carlaToken,
              orgId: alfaOrgId,
              body: { isActive: false, cascadeInactive: true },
            },
          );
          assertEquals(inactCascade.status, 200);

          const activeOnly = await listCats(
            pessoalCtxId,
            "?includeInactive=false",
          );
          assertFalse(activeOnly.some((c) => c.id === lazer.id));
          assertFalse(activeOnly.some((c) => c.id === cinemaId));
          assertFalse(activeOnly.some((c) => c.id === viagensId));

          // Histórico no DRE preserva "Lazer" > "Cinema"
          const dreRes = await callApi(
            app,
            `/api/v1/reporting/dre?contextIds=${pessoalCtxId}&fromYearMonth=2026-12&toYearMonth=2026-12&mode=EFFECTIVE_COMPETENCE`,
            { token: carlaToken, orgId: alfaOrgId },
          );
          assertEquals(dreRes.status, 200);
          assertStringIncludes(JSON.stringify(dreRes.json.data), "Cinema");

          // Reativar subcategoria Cinema sem reactivateParent -> 422 CATEGORY_INACTIVE_PARENT
          const reactChildNoParent = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories/${cinemaId}`,
            {
              method: "PATCH",
              token: carlaToken,
              orgId: alfaOrgId,
              body: { isActive: true },
            },
          );
          assertEquals(reactChildNoParent.status, 422);
          assertEquals(
            (reactChildNoParent.json.error as Record<string, string>).code,
            "CATEGORY_INACTIVE_PARENT",
          );

          // Com reactivateParent: true -> reativa Lazer e Cinema
          const reactChildWithParent = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories/${cinemaId}`,
            {
              method: "PATCH",
              token: carlaToken,
              orgId: alfaOrgId,
              body: { isActive: true, reactivateParent: true },
            },
          );
          assertEquals(reactChildWithParent.status, 200);
        },
      );

      // =======================================================================
      // Cenário 06 + PD-02: Mesclagem / Substituição Atômica & Ciclos Fechados
      // =======================================================================
      await t.step(
        "Cenário 06 & PD-02: Mesclagem atômica entre módulos, preservação de ciclo fechado vs override auditado + DELETE pós-mesclagem",
        async () => {
          const pessoalCats = await listCats(pessoalCtxId);
          const alimentacao = pessoalCats.find((c) =>
            c.name === "Alimentação"
          )!;

          // Criar destino "Alimentação > Supermercado" e origem duplicada "Mercado"
          const superRes = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                name: "Supermercado",
                nature: "EXPENSE",
                parentId: alimentacao.id,
              },
            },
          );
          assertEquals(superRes.status, 201);
          const superId = (superRes.json.data as Record<string, string>).id;

          const mercadoRes = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: { name: "Mercado", nature: "EXPENSE" },
            },
          );
          assertEquals(mercadoRes.status, 201);
          const mercadoId = (mercadoRes.json.data as Record<string, string>).id;

          // Criar ciclo 2025 e fechá-lo com registro histórico em "Mercado"
          const cycle2025 = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/annual-cycles`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                year: 2025,
                status: "ACTIVE",
                seedFromActiveRules: false,
              },
            },
          );
          assertEquals(cycle2025.status, 201);

          // Lançamento em 2025 (será fechado) e lançamento em 2026 (aberto)
          const e2025 = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/entries`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "Compras Mercado 2025",
                plannedAmountMinor: 40000,
                currencyCode: "BRL",
                categoryId: mercadoId,
                competenceDate: "2025-11-10",
                dueDate: "2025-11-15",
              },
            },
          );
          assertEquals(e2025.status, 201);
          const e2025Id = (e2025.json.data as Record<string, string>).id;

          const prepClose = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/annual-cycles/2025/prepare-closure`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: { includeReserveSuggestions: false },
            },
          );
          assertEquals(prepClose.status, 200);

          // Orçamento manual em 2026 ligado a Mercado
          const budget2026 = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/annual-cycles/2025/closure-review/items`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                itemKind: "EXPENSE",
                label: "Orçamento Mercado 2026",
                categoryId: mercadoId,
                currencyCode: "BRL",
                confirmedMonthlyMinor: Array(12).fill(50000),
              },
            },
          );
          assertEquals(budget2026.status, 201);

          const confirmClose = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/annual-cycles/2025/confirm-close`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: { openObligationsPolicy: "KEEP_OPEN" },
            },
          );
          assertEquals(confirmClose.status, 200);

          // Mais lançamentos 2026, recorrência, compra no cartão e simulação What-If vinculados a Mercado
          const e2026 = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/entries`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "Compras Mercado 2026",
                plannedAmountMinor: 32000,
                currencyCode: "BRL",
                categoryId: mercadoId,
                competenceDate: "2026-12-02",
                dueDate: "2026-12-06",
              },
            },
          );
          assertEquals(e2026.status, 201);
          const e2026Id = (e2026.json.data as Record<string, string>).id;

          const recMercado = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/recurrences`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                description: "Rancho Mensal",
                entryKind: "EXPENSE",
                accountNature: "CONTINUOUS_VARIABLE",
                defaultAmountMinor: 80000,
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 5,
                startDate: "2026-12-05",
                categoryId: mercadoId,
              },
            },
          );
          assertEquals(recMercado.status, 201);

          const ccMercado = await callApi(
            app,
            `/api/v1/credit-cards/${pessoalCardId}/purchases`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                description: "Compra Super Mercado",
                originalAmountMinor: 15000,
                originalCurrencyCode: "BRL",
                purchaseDate: "2026-12-03",
                installmentsCount: 1,
                categoryId: mercadoId,
              },
            },
          );
          assertEquals(ccMercado.status, 201);

          const activeCycles = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/annual-cycles`,
            { token: carlaToken, orgId: alfaOrgId },
          );
          const cycle2026Id = (activeCycles.json.data as Array<
            Record<string, unknown>
          >).find((c) => c.year === 2026)!.id as string;

          const simRes = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/simulations`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                baseAnnualCycleId: cycle2026Id,
                name: "Simulação Economia",
              },
            },
          );
          assertEquals(simRes.status, 201);
          const simId = (simRes.json.data as Record<string, string>).id;

          const simAdjRes = await callApi(
            app,
            `/api/v1/simulations/${simId}/adjustments`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                adjustmentType: "CATEGORY_DELTA",
                label: "Redução 10% Mercado",
                targetCategoryId: mercadoId,
                deltaPercentBps: -1000,
                currencyCode: "BRL",
                startYearMonth: "2026-12",
              },
            },
          );
          assertEquals(simAdjRes.status, 201);

          // 1. Tentar merge PRESERVE_CLOSED_AND_ARCHIVE_SOURCE com afterMergeAction="DELETE" -> bloqueia (422) por haver registro em 2025 fechado
          const mergeBlockedDelete = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories/${mercadoId}/merge`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                targetCategoryId: superId,
                afterMergeAction: "DELETE",
                closedCyclesPolicy: "PRESERVE_CLOSED_AND_ARCHIVE_SOURCE",
              },
            },
          );
          assertEquals(mergeBlockedDelete.status, 422);
          assertEquals(
            (mergeBlockedDelete.json.error as Record<string, string>).code,
            "CLOSED_CYCLE_MODIFICATION_DENIED",
          );

          // 2. Merge padrão PRESERVE_CLOSED_AND_ARCHIVE_SOURCE + ARCHIVE -> migra 2026, preserva 2025 e arquiva Mercado
          const mergePreserve = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories/${mercadoId}/merge`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                targetCategoryId: superId,
                afterMergeAction: "ARCHIVE",
                closedCyclesPolicy: "PRESERVE_CLOSED_AND_ARCHIVE_SOURCE",
              },
            },
          );
          assertEquals(mergePreserve.status, 200);
          const mpData = mergePreserve.json.data as Record<string, unknown>;
          assertEquals(mpData.sourceOutcome, "ARCHIVED");
          assertEquals(mpData.preservedClosedCycleLinksCount, 1);
          const counts1 = mpData.migratedCounts as Record<string, number>;
          assertEquals(counts1.entries, 14); // 1 manual 2026 + 13 ocorrências da recorrência recMercado
          assertEquals(counts1.recurrences, 1);
          assertEquals(counts1.cardPurchases, 1);
          assertEquals(counts1.cardInvoiceItems, 1);
          assertEquals(counts1.budgets, 1);
          assertEquals(counts1.simulations, 1);

          // Confirma 2026 foi para Alimentação > Supermercado, mas 2025 permaneceu em Mercado
          const [e2026Row] = await adminDb!.sql<{
            category_id: string;
            subcategory_id: string | null;
          }[]>`
            SELECT category_id, subcategory_id FROM financial_entries WHERE id = ${e2026Id}
          `;
          assertEquals(e2026Row.category_id, alimentacao.id);
          assertEquals(e2026Row.subcategory_id, superId);

          const [e2025Row] = await adminDb!.sql<{
            category_id: string;
            subcategory_id: string | null;
          }[]>`
            SELECT category_id, subcategory_id FROM financial_entries WHERE id = ${e2025Id}
          `;
          assertEquals(e2025Row.category_id, mercadoId);

          // 3. Migrar também o restante de 2025 via MIGRATE_ALL_WITH_OVERRIDE + DELETE
          // Primeiro sem justificativa -> erro de validação (min 5) / guard
          const mergeNoReason = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories/${mercadoId}/merge`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                targetCategoryId: superId,
                afterMergeAction: "DELETE",
                closedCyclesPolicy: "MIGRATE_ALL_WITH_OVERRIDE",
              },
            },
          );
          assertEquals(mergeNoReason.status, 422);
          assertEquals(
            (mergeNoReason.json.error as Record<string, string>).code,
            "CLOSED_CYCLE_JUSTIFICATION_REQUIRED",
          );

          // Com justificativa -> migra 2025, marca has_post_close_adjustments e exclui Mercado definitivamente
          const mergeOverrideDelete = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories/${mercadoId}/merge`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: {
                targetCategoryId: superId,
                afterMergeAction: "DELETE",
                closedCyclesPolicy: "MIGRATE_ALL_WITH_OVERRIDE",
                closedCycleOverrideReason:
                  "Padronização contábil do plano de contas aprovada",
              },
            },
          );
          assertEquals(mergeOverrideDelete.status, 200);
          assertEquals(
            (mergeOverrideDelete.json.data as Record<string, unknown>)
              .sourceOutcome,
            "DELETED",
          );

          const [e2025Migrated] = await adminDb!.sql<{
            category_id: string;
            subcategory_id: string | null;
          }[]>`
            SELECT category_id, subcategory_id FROM financial_entries WHERE id = ${e2025Id}
          `;
          assertEquals(e2025Migrated.category_id, alimentacao.id);
          assertEquals(e2025Migrated.subcategory_id, superId);

          const [cycle2025After] = await adminDb!.sql<{
            has_post_close_adjustments: boolean;
          }[]>`
            SELECT has_post_close_adjustments FROM annual_cycles WHERE context_id = ${pessoalCtxId} AND year = 2025
          `;
          assertEquals(cycle2025After.has_post_close_adjustments, true);
        },
      );

      // =======================================================================
      // Cenário 07: Proteção de Categorias de Sistema
      // =======================================================================
      await t.step(
        "Cenário 07: Categorias padrão do sistema não podem ser excluídas, inativadas, renomeadas, reparentadas ou mescladas",
        async () => {
          const pessoalCats = await listCats(pessoalCtxId);
          const sysCardCat = pessoalCats.find((c) =>
            c.systemCode === "CREDIT_CARD_CHARGES"
          )!;
          assertExists(sysCardCat);
          const outrasDesp = pessoalCats.find((c) =>
            c.name === "Outras Despesas"
          )!;

          const delSys = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories/${sysCardCat.id}`,
            { method: "DELETE", token: carlaToken, orgId: alfaOrgId },
          );
          assertEquals(delSys.status, 422);
          assertEquals(
            (delSys.json.error as Record<string, string>).code,
            "SYSTEM_CATEGORY_IMMUTABLE",
          );

          const inactSys = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories/${sysCardCat.id}`,
            {
              method: "PATCH",
              token: carlaToken,
              orgId: alfaOrgId,
              body: { isActive: false },
            },
          );
          assertEquals(inactSys.status, 422);
          assertEquals(
            (inactSys.json.error as Record<string, string>).code,
            "SYSTEM_CATEGORY_IMMUTABLE",
          );

          // ADR-038 (TASK-011): renaming systemCode categories is permitted, while
          // deleting, disabling, changing nature/DRE, reparenting, or merging remains blocked.
          const renameSys = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories/${sysCardCat.id}`,
            {
              method: "PATCH",
              token: carlaToken,
              orgId: alfaOrgId,
              body: { name: "Encargos de Cartão (Custom)" },
            },
          );
          assertEquals(renameSys.status, 200);
          assertEquals(
            (renameSys.json.data as { name: string }).name,
            "Encargos de Cartão (Custom)",
          );

          const natureSys = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories/${sysCardCat.id}`,
            {
              method: "PATCH",
              token: carlaToken,
              orgId: alfaOrgId,
              body: { nature: "INCOME" },
            },
          );
          assertEquals(natureSys.status, 422);
          assertEquals(
            (natureSys.json.error as Record<string, string>).code,
            "SYSTEM_CATEGORY_IMMUTABLE",
          );

          const reparentSys = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories/${sysCardCat.id}/reparent`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: { targetParentId: outrasDesp.id },
            },
          );
          assertEquals(reparentSys.status, 422);
          assertEquals(
            (reparentSys.json.error as Record<string, string>).code,
            "SYSTEM_CATEGORY_IMMUTABLE",
          );

          const mergeSys = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories/${sysCardCat.id}/merge`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: { targetCategoryId: outrasDesp.id },
            },
          );
          assertEquals(mergeSys.status, 422);
          assertEquals(
            (mergeSys.json.error as Record<string, string>).code,
            "SYSTEM_CATEGORY_IMMUTABLE",
          );
        },
      );

      // =======================================================================
      // Cenário 08: Criação Rápida & RBAC (category:read vs category:manage)
      // =======================================================================
      await t.step(
        "Cenário 08: Criação rápida via API + bloqueio 403 FORBIDDEN para Operador sem category:manage",
        async () => {
          // Diego (OPERATOR com category:read mas sem category:manage) consegue ler a árvore
          const diegoRead = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories`,
            { token: diegoToken, orgId: alfaOrgId },
          );
          assertEquals(diegoRead.status, 200);

          // Diego NÃO consegue criar, editar, reordenar, mover, mesclar ou excluir -> 403 FORBIDDEN
          const diegoCreate = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories`,
            {
              method: "POST",
              token: diegoToken,
              orgId: alfaOrgId,
              body: { name: "Pet", nature: "EXPENSE" },
            },
          );
          assertEquals(diegoCreate.status, 403);

          // Carla (com category:manage) cria "Pet" + subcategoria "Veterinário"
          const petRes = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: { name: "Pet", nature: "EXPENSE", colorToken: "amber" },
            },
          );
          assertEquals(petRes.status, 201);
          const petId = (petRes.json.data as Record<string, string>).id;

          const vetRes = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: { name: "Veterinário", nature: "EXPENSE", parentId: petId },
            },
          );
          assertEquals(vetRes.status, 201);
          assertEquals(
            (vetRes.json.data as Record<string, string>).parentId,
            petId,
          );
        },
      );

      // =======================================================================
      // Cenário 10: Isolamento Multi-Tenant/Contexto (IDOR + RLS Fail-Closed PostgreSQL 18)
      // =======================================================================
      await t.step(
        "Cenário 10: Bloqueio IDOR cross-context e cross-org com ANOMALOUS_RESOURCE_ACCESS + RLS fail-closed PostgreSQL",
        async () => {
          const empresaCats = await listCats(empresaCtxId);
          const pessoalCats = await listCats(pessoalCtxId);
          const betaCats = await listCats(
            betaCtxId,
            "",
            brunoToken,
            betaOrgId,
          );

          const empresaTransporte = empresaCats.find((c) =>
            c.name === "Transporte"
          )!;
          const pessoalPet = pessoalCats.find((c) => c.name === "Pet")!;
          const betaMoradia = betaCats.find((c) => c.name === "Moradia")!;

          // 1. Cross-context dentro da mesma org (mover Pet de Pessoal para Transporte de Empresa) -> 404 + ANOMALOUS_RESOURCE_ACCESS
          const crossCtxReparent = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories/${pessoalPet.id}/reparent`,
            {
              method: "POST",
              token: carlaToken,
              orgId: alfaOrgId,
              body: { targetParentId: empresaTransporte.id },
            },
          );
          assertEquals(crossCtxReparent.status, 404);

          // 2. Cross-org (Alfa tentando excluir categoria de Beta via contexto de Alfa ou de Beta) -> 404 + ANOMALOUS_RESOURCE_ACCESS
          const crossOrgDelete = await callApi(
            app,
            `/api/v1/contexts/${pessoalCtxId}/categories/${betaMoradia.id}`,
            { method: "DELETE", token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(crossOrgDelete.status, 404);

          const crossOrgCtx = await callApi(
            app,
            `/api/v1/contexts/${betaCtxId}/categories/${betaMoradia.id}`,
            { method: "DELETE", token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(crossOrgCtx.status, 404);

          const secLogs = await adminDb!.sql<{ count: string }[]>`
            SELECT COUNT(*)::text AS count
            FROM audit_logs
            WHERE organization_id = ${alfaOrgId}
              AND action = 'ANOMALOUS_RESOURCE_ACCESS'
              AND entity_id IN (${empresaTransporte.id as string}, ${betaMoradia
            .id as string}, ${betaCtxId})
          `;
          assert(Number(secLogs[0].count) >= 3);

          // 3. RLS fail-closed direto como finance_app sem app.current_org_id -> 0 linhas visíveis e INSERT bloqueado
          const rlsCount = await appDb!.sql<{ count: string }[]>`
            SELECT COUNT(*)::text AS count FROM categories
          `;
          assertEquals(Number(rlsCount[0].count), 0);

          let rlsInsertBlocked = false;
          try {
            await appDb!.sql`
              INSERT INTO categories (id, organization_id, context_id, name, nature)
              VALUES ('01937b50-8888-7000-8000-000000000888', ${alfaOrgId}, ${pessoalCtxId}, 'Hack', 'EXPENSE')
            `;
          } catch {
            rlsInsertBlocked = true;
          }
          assert(rlsInsertBlocked);

          // Unused account check (ensure empresaAccountId exists cleanly)
          assertExists(empresaAccountId);
        },
      );
    } finally {
      await appDb?.close();
      await adminDb?.close();
      await Deno.remove(storageDir, { recursive: true }).catch(() => {});
      await pg.stop();
    }
  },
});

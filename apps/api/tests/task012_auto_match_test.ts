import type {
  AccountPaymentMethodDto,
  CategoryDto,
  FinancialAccountDto,
  FinancialEntryDto,
  PlannedVsActualRowDto,
  ReserveDto,
} from "@finance/contracts";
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
    "TASK-012 Auto-Match Pending Prediction & Unplanned Extra Without Inflating Planned (PG18)",
  sanitizeOps: false,
  sanitizeResources: false,
  async fn(t) {
    const pg = await startEphemeralPostgres();
    const storageDir = await Deno.makeTempDir({ prefix: "cf_task012_test_" });

    let appDb: DbConnection | undefined;
    let adminDb: DbConnection | undefined;

    try {
      const config = loadConfig({
        APP_ENV: "test",
        DATABASE_URL: pg.appUrl,
        ADMIN_DATABASE_URL: pg.adminUrl,
        JWT_SECRET: "task012-auto-match-test-secret-32chars",
        CORS_ORIGIN: "http://localhost:5173",
        COOKIE_SECURE: "false",
        STORAGE_DIR: storageDir,
      });

      appDb = createDbConnection(pg.appUrl, { max: 5 });
      adminDb = createDbConnection(pg.adminUrl, { max: 2 });

      const clock = new FixedClock("2026-12-14T12:00:00Z");
      const { app } = createApp({ db: appDb, config, clock });

      const reg = await callApi(app, "/api/v1/auth/register", {
        method: "POST",
        body: {
          fullName: "Ana TASK012",
          email: "ana.task012@alfa.test",
          password: "Password!1234",
          organizationName: "Org TASK012",
          baseCurrencyCode: "BRL",
          initialContextName: "Pessoal",
        },
      });
      assertEquals(reg.status, 201);
      const regData = reg.json.data as Record<string, unknown>;
      const token = regData.accessToken as string;
      const orgId = (regData.activeOrganization as Record<string, string>).id;

      const ctxRes = await callApi(app, "/api/v1/contexts", { token, orgId });
      const ctxId = (ctxRes.json.data as Array<Record<string, string>>)[0].id;

      // Active 2026 cycle so recurrences materialize entries automatically
      const cycleRes = await callApi(
        app,
        `/api/v1/contexts/${ctxId}/annual-cycles`,
        {
          method: "POST",
          token,
          orgId,
          body: { year: 2026, status: "ACTIVE", seedFromActiveRules: false },
        },
      );
      assertEquals(cycleRes.status, 201);

      const accRes = await callApi(app, `/api/v1/contexts/${ctxId}/accounts`, {
        method: "POST",
        token,
        orgId,
        body: {
          name: "Conta Corrente",
          accountType: "CHECKING",
          currencyCode: "BRL",
          initialBalanceMinor: 500000,
          initialBalanceDate: "2026-12-01",
          isLiquid: true,
        },
      });
      assertEquals(accRes.status, 201);
      const account = accRes.json.data as FinancialAccountDto;

      const pmRes = await callApi(
        app,
        `/api/v1/accounts/${account.id}/payment-methods`,
        { token, orgId },
      );
      const pixMethod = (pmRes.json.data as AccountPaymentMethodDto[]).find((
        m,
      ) => m.code === "PIX")!;
      assertExists(pixMethod);

      const catsRes = await callApi(
        app,
        `/api/v1/contexts/${ctxId}/categories`,
        { token, orgId },
      );
      const cats = catsRes.json.data as CategoryDto[];
      const expCat = cats.find((c) =>
        c.nature === "EXPENSE" && c.systemCode === null && c.parentId === null
      )!;
      assertExists(expCat);

      const subRes = await callApi(
        app,
        `/api/v1/contexts/${ctxId}/categories`,
        {
          method: "POST",
          token,
          orgId,
          body: {
            name: "Compras do Mês",
            nature: "EXPENSE",
            parentId: expCat.id,
          },
        },
      );
      assertEquals(subRes.status, 201);
      const expSub = subRes.json.data as CategoryDto;

      // 1. Create R$ 400 (40000 minor) recurring expense in Dec/2026
      const recRes = await callApi(
        app,
        `/api/v1/contexts/${ctxId}/recurrences`,
        {
          method: "POST",
          token,
          orgId,
          body: {
            description: "Supermercado Recorrente",
            entryKind: "EXPENSE",
            accountNature: "FIXED_CONTRACT",
            defaultAmountMinor: 40000,
            currencyCode: "BRL",
            frequency: "MONTHLY",
            nominalDay: 15,
            startDate: "2026-12-15",
            expectedAccountId: account.id,
            expectedPaymentMethodId: pixMethod.id,
            categoryId: expCat.id,
            subcategoryId: expSub.id,
            generateForActiveCycles: true,
          },
        },
      );
      assertEquals(recRes.status, 201);

      // Query candidate via multi-status + subcategoryId
      const listMatchRes = await callApi(
        app,
        `/api/v1/contexts/${ctxId}/entries?entryKind=EXPENSE&categoryId=${expCat.id}&subcategoryId=${expSub.id}&dateField=competence&from=2026-12-01&to=2026-12-31&status=PLANNED,PENDING,PARTIALLY_SETTLED,OVERDUE`,
        { token, orgId },
      );
      assertEquals(listMatchRes.status, 200);
      const candidates = listMatchRes.json.data as FinancialEntryDto[];
      assertEquals(candidates.length, 1);
      const recEntry = candidates[0];
      assertEquals(recEntry.plannedAmountMinor, 40000);
      assertEquals(recEntry.subcategoryId, expSub.id);

      // =======================================================================
      // Cenário 1: matchPendingEntryId liquida recorrência mantendo Previsto = 400
      // =======================================================================
      await t.step(
        "Cenário 1: createEntry com matchPendingEntryId dá baixa na recorrência (Previsto = 40000, Pago = 40000, Variação = 0) e bloqueia re-liquidação",
        async () => {
          const matchSettle = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                currencyCode: "BRL",
                categoryId: expCat.id,
                subcategoryId: expSub.id,
                competenceDate: "2026-12-14",
                dueDate: "2026-12-14",
                matchPendingEntryId: recEntry.id,
                settlementMode: "FINAL",
                immediateSettlement: {
                  accountId: account.id,
                  paymentMethodId: pixMethod.id,
                  settledAmountMinor: 40000,
                  settlementDate: "2026-12-14",
                },
              },
            },
          );
          assertEquals(matchSettle.status, 201);
          const settledDto = matchSettle.json.data as FinancialEntryDto;
          assertEquals(settledDto.id, recEntry.id);
          assertEquals(settledDto.status, "SETTLED");
          assertEquals(settledDto.plannedAmountMinor, 40000);
          assertEquals(settledDto.settledAmountMinor, 40000);

          const pvaRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/reports/planned-vs-actual?from=2026-12-01&to=2026-12-31&groupBy=category`,
            { token, orgId },
          );
          assertEquals(pvaRes.status, 200);
          const rows = pvaRes.json.data as PlannedVsActualRowDto[];
          const catRow = rows.find((r) => r.id === expCat.id)!;
          assertExists(catRow);
          assertEquals(catRow.plannedMinor, 40000);
          assertEquals(catRow.settledMinor, 40000);
          assertEquals(catRow.varianceMinor, 0);

          // Concurrent duplicate match attempt is blocked with IMMUTABLE_SETTLED_ENTRY
          const dupMatch = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                currencyCode: "BRL",
                categoryId: expCat.id,
                competenceDate: "2026-12-14",
                dueDate: "2026-12-14",
                matchPendingEntryId: recEntry.id,
                immediateSettlement: {
                  accountId: account.id,
                  settledAmountMinor: 40000,
                  settlementDate: "2026-12-14",
                },
              },
            },
          );
          assertEquals(dupMatch.status, 422);
          assertEquals(
            (dupMatch.json.error as Record<string, string>).code,
            "IMMUTABLE_SETTLED_ENTRY",
          );
        },
      );

      // =======================================================================
      // Cenário 2: isUnplannedExtra = true mantém Previsto = 40000 e eleva Pago = 50000
      // =======================================================================
      await t.step(
        "Cenário 2: isUnplannedExtra = true (R$ 100) mantém Previsto = 40000 e eleva Realizado = 50000 (+ uso em Reserva)",
        async () => {
          const extraRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                currencyCode: "BRL",
                categoryId: expCat.id,
                subcategoryId: expSub.id,
                competenceDate: "2026-12-14",
                dueDate: "2026-12-14",
                plannedAmountMinor: 10000,
                isUnplannedExtra: true,
                notes: "Compra extra fora da previsão",
                immediateSettlement: {
                  accountId: account.id,
                  paymentMethodId: pixMethod.id,
                  settledAmountMinor: 10000,
                  settlementDate: "2026-12-14",
                },
              },
            },
          );
          assertEquals(extraRes.status, 201);
          const extraEntry = extraRes.json.data as FinancialEntryDto;
          assertEquals(extraEntry.plannedAmountMinor, 0);
          assertEquals(extraEntry.settledAmountMinor, 10000);
          assertEquals(extraEntry.remainingAmountMinor, 0);
          assertEquals(extraEntry.status, "SETTLED");

          const pvaRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/reports/planned-vs-actual?from=2026-12-01&to=2026-12-31&groupBy=category`,
            { token, orgId },
          );
          assertEquals(pvaRes.status, 200);
          const rows = pvaRes.json.data as PlannedVsActualRowDto[];
          const catRow = rows.find((r) => r.id === expCat.id)!;
          assertEquals(catRow.plannedMinor, 40000);
          assertEquals(catRow.settledMinor, 50000);
          assertEquals(catRow.varianceMinor, 10000);

          // Audit log records isUnplannedExtra: true
          const auditRows = await adminDb!.sql`
            SELECT after_state FROM audit_logs
            WHERE organization_id = ${orgId}::uuid
              AND entity_id = ${extraEntry.id}
              AND action = 'ENTRY_CREATED'
          `;
          assertEquals(auditRows.length, 1);
          const afterState = auditRows[0].after_state as Record<
            string,
            unknown
          >;
          assertEquals(afterState.isUnplannedExtra, true);

          // Reserve utilization with newExpense.isUnplannedExtra = true also forces plannedAmountMinor = 0
          const resCreate = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/reserves`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                name: "Reserva Extra",
                currencyCode: "BRL",
                initialContribution: {
                  mode: "VIRTUAL",
                  amountMinor: 50000,
                  movementDate: "2026-12-01",
                },
              },
            },
          );
          assertEquals(resCreate.status, 201);
          const reserve = resCreate.json.data as ReserveDto;

          const utilRes = await callApi(
            app,
            `/api/v1/reserves/${reserve.id}/utilize-expense`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                reserveAmountMinor: 5000,
                paymentAccountId: account.id,
                paymentMethodId: pixMethod.id,
                settlementDate: "2026-12-14",
                newExpense: {
                  categoryId: expCat.id,
                  subcategoryId: expSub.id,
                  competenceDate: "2026-12-14",
                  dueDate: "2026-12-14",
                  isUnplannedExtra: true,
                },
              },
            },
          );
          assertEquals(utilRes.status, 201);
          const utilEntry = (
            utilRes.json.data as { entry: FinancialEntryDto }
          ).entry;
          assertEquals(utilEntry.plannedAmountMinor, 0);
          assertEquals(utilEntry.settledAmountMinor, 5000);
          assertEquals(utilEntry.status, "SETTLED");
        },
      );

      // =======================================================================
      // Cenário 3: Filtros múltiplos em listEntries (status CSV, OVERDUE, PARTIAL & subcategoryId)
      // =======================================================================
      await t.step(
        "Cenário 3: listEntries suporta múltiplos status (PLANNED,PENDING,PARTIALLY_SETTLED,OVERDUE), baixa parcial e subcategoryId",
        async () => {
          // Overdue entry (dueDate < today 2026-12-14, status PENDING)
          const overdueRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: "Conta Atrasada",
                plannedAmountMinor: 20000,
                currencyCode: "BRL",
                categoryId: expCat.id,
                subcategoryId: expSub.id,
                competenceDate: "2026-12-05",
                dueDate: "2026-12-10",
                initialStatus: "PENDING",
              },
            },
          );
          assertEquals(overdueRes.status, 201);
          const overdueEntry = overdueRes.json.data as FinancialEntryDto;
          assertEquals(overdueEntry.effectiveStatus, "OVERDUE");

          // Future PLANNED entry in parent category (subcategoryId = null)
          const plannedRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: "Conta Planejada Geral",
                plannedAmountMinor: 30000,
                currencyCode: "BRL",
                categoryId: expCat.id,
                competenceDate: "2026-12-25",
                dueDate: "2026-12-25",
                initialStatus: "PLANNED",
              },
            },
          );
          assertEquals(plannedRes.status, 201);
          const plannedEntry = plannedRes.json.data as FinancialEntryDto;

          // Multi-status + subcategoryId returns overdueEntry and excludes SETTLED and non-matching subcategory
          const multiSubRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries?categoryId=${expCat.id}&subcategoryId=${expSub.id}&status=PLANNED,PENDING,PARTIALLY_SETTLED,OVERDUE`,
            { token, orgId },
          );
          assertEquals(multiSubRes.status, 200);
          const subIds = (multiSubRes.json.data as FinancialEntryDto[]).map((
            e,
          ) => e.id);
          assert(subIds.includes(overdueEntry.id));
          assert(!subIds.includes(plannedEntry.id));
          assert(!subIds.includes(recEntry.id));

          // Legacy single status=PENDING still matches overdue PENDING entry for backward compatibility
          const singlePendingRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries?status=PENDING`,
            { token, orgId },
          );
          assertEquals(singlePendingRes.status, 200);
          assert(
            (singlePendingRes.json.data as FinancialEntryDto[]).some((e) =>
              e.id === overdueEntry.id
            ),
          );

          // Invalid status in CSV rejected with 400
          const badStatusRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries?status=PLANNED,UNKNOWN`,
            { token, orgId },
          );
          assertEquals(badStatusRes.status, 400);

          // Partial match settlement via matchPendingEntryId + settlementMode="PARTIAL"
          const partialMatch = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                currencyCode: "BRL",
                categoryId: expCat.id,
                competenceDate: "2026-12-14",
                dueDate: "2026-12-14",
                matchPendingEntryId: overdueEntry.id,
                settlementMode: "PARTIAL",
                immediateSettlement: {
                  accountId: account.id,
                  settledAmountMinor: 8000,
                  settlementDate: "2026-12-14",
                },
              },
            },
          );
          assertEquals(partialMatch.status, 201);
          const partialDto = partialMatch.json.data as FinancialEntryDto;
          assertEquals(partialDto.status, "PARTIALLY_SETTLED");
          assertEquals(partialDto.settledAmountMinor, 8000);
          assertEquals(partialDto.remainingAmountMinor, 12000);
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

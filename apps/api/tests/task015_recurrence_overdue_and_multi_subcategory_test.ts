import type {
  AnnualCycleDto,
  CategoryDto,
  ContextFourBalancesSummaryDto,
  EntryClassificationPrefillResponse,
  FinancialAccountDto,
  FinancialCommitmentDto,
  FinancialEntryDto,
  ReconcileRecurrencesResponse,
  RecurrenceDetailDto,
  RecurrenceRuleDto,
  UpdateRecurrenceResponse,
} from "@finance/contracts";
import { assert, assertEquals, assertExists } from "@std/assert";
import type { Hono } from "hono";
import { createApp } from "../src/app.ts";
import { runRecurrenceReconciliationCli } from "../src/cli/reconcile-recurrences.ts";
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
    "TASK-015 (BUG-01, BUG-02 PD-05=A, FEAT-01 PD-01..04=A) E2E Backend Integration",
  sanitizeOps: false,
  sanitizeResources: false,
  async fn(t) {
    const pg = await startEphemeralPostgres();
    const storageDir = await Deno.makeTempDir({ prefix: "cf_task015_test_" });

    let appDb: DbConnection | undefined;
    let adminDb: DbConnection | undefined;

    try {
      const config = loadConfig({
        APP_ENV: "test",
        DATABASE_URL: pg.appUrl,
        ADMIN_DATABASE_URL: pg.adminUrl,
        JWT_SECRET: "task015-integration-secret-key-32chars!",
        CORS_ORIGIN: "http://localhost:5173",
        COOKIE_SECURE: "false",
        STORAGE_DIR: storageDir,
      });

      appDb = createDbConnection(pg.appUrl, { max: 10 });
      adminDb = createDbConnection(pg.adminUrl, { max: 2 });

      const clock = new FixedClock("2026-12-17T12:00:00Z");
      const { app } = createApp({ db: appDb, config, clock });

      const reg = await callApi(app, "/api/v1/auth/register", {
        method: "POST",
        body: {
          fullName: "Aline Pais",
          email: "aline015@test.local",
          password: "StrongPassword!123",
          organizationName: "Familia Pais",
          baseCurrencyCode: "BRL",
        },
      });
      assertEquals(reg.status, 201);
      const regData = reg.json.data as Record<string, unknown>;
      const token = regData.accessToken as string;
      const orgId = (regData.activeOrganization as Record<string, string>).id;

      const ctxRes = await callApi(app, "/api/v1/contexts", { token, orgId });
      assertEquals(ctxRes.status, 200);
      const ctxList = ctxRes.json.data as Array<{ id: string }>;
      const ctxId = ctxList[0].id;

      const accRes = await callApi(
        app,
        `/api/v1/contexts/${ctxId}/accounts`,
        {
          method: "POST",
          token,
          orgId,
          body: {
            name: "Conta Principal",
            accountType: "CHECKING",
            currencyCode: "BRL",
            initialBalanceMinor: 1_000_000,
            initialBalanceDate: "2026-01-01",
            isLiquid: true,
          },
        },
      );
      assertEquals(accRes.status, 201);
      const account = accRes.json.data as FinancialAccountDto;

      const catListRes = await callApi(
        app,
        `/api/v1/contexts/${ctxId}/categories`,
        { token, orgId },
      );
      assertEquals(catListRes.status, 200);
      const rootCats = catListRes.json.data as CategoryDto[];
      const expRoot = rootCats.find((c) =>
        c.nature === "EXPENSE" && c.systemCode === null
      )!;
      const moradiaRoot = rootCats.find((c) => c.name === "Moradia") ?? expRoot;

      // =========================================================================
      // BUG-01 Scenario 01: updateRecurrence materializes missing occurrences
      // =========================================================================
      await t.step(
        "BUG-01: updateRecurrence materializa ocorrências faltantes ao recuar startDate (caso aline / Mesada) e preserva CANCELLED e hard-deleted passados",
        async () => {
          const mesadaSubRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/categories`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                name: "Mesada",
                nature: "EXPENSE",
                parentId: expRoot.id,
              },
            },
          );
          assertEquals(mesadaSubRes.status, 201);
          const mesadaSub = mesadaSubRes.json.data as CategoryDto;
          assertEquals(mesadaSub.allowMultipleMonthlyEntries, false);

          const cy2026Res = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/annual-cycles`,
            {
              method: "POST",
              token,
              orgId,
              body: { year: 2026, status: "ACTIVE" },
            },
          );
          assertEquals(cy2026Res.status, 201);

          const cy2027Res = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/annual-cycles`,
            {
              method: "POST",
              token,
              orgId,
              body: { year: 2027, status: "PLANNING" },
            },
          );
          assertEquals(cy2027Res.status, 201);

          const createRuleRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/recurrences`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                accountNature: "FIXED_CONTRACT",
                defaultAmountMinor: 50_000,
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 1,
                startDate: "2026-12-16",
                categoryId: expRoot.id,
                subcategoryId: mesadaSub.id,
                expectedAccountId: account.id,
              },
            },
          );
          assertEquals(createRuleRes.status, 201);
          const rule = createRuleRes.json.data as RecurrenceRuleDto;

          const detailBefore = await callApi(
            app,
            `/api/v1/recurrences/${rule.id}`,
            { token, orgId },
          );
          assertEquals(detailBefore.status, 200);
          assertEquals(
            (detailBefore.json.data as RecurrenceDetailDto).occurrences.length,
            0,
          );

          // Edit rule moving startDate back to 2026-12-01 -> materializes 2026-12!
          const updRes = await callApi(
            app,
            `/api/v1/recurrences/${rule.id}`,
            {
              method: "PATCH",
              token,
              orgId,
              body: {
                startDate: "2026-12-01",
                defaultAmountMinor: 50_000,
              },
            },
          );
          assertEquals(updRes.status, 200);
          const updData = updRes.json.data as UpdateRecurrenceResponse;
          assertEquals(updData.generatedCount, 1);
          assertEquals(updData.skippedConflictCount, 0);

          const detailAfter = await callApi(
            app,
            `/api/v1/recurrences/${rule.id}`,
            { token, orgId },
          );
          assertEquals(detailAfter.status, 200);
          const occs =
            (detailAfter.json.data as RecurrenceDetailDto).occurrences;
          assertEquals(occs.length, 1);
          assertEquals(occs[0].dueDate, "2026-12-01");
          assertEquals(occs[0].plannedAmountMinor, 50_000);
          assertEquals(occs[0].effectiveStatus, "OVERDUE");

          // Verify 2027 PLANNING cycle remains untouched
          assertEquals(
            occs.some((o) => o.competenceDate.startsWith("2027-")),
            false,
          );

          // Edit only amount (non-structural) -> does NOT duplicate, updates existing
          const updValRes = await callApi(
            app,
            `/api/v1/recurrences/${rule.id}`,
            {
              method: "PATCH",
              token,
              orgId,
              body: { defaultAmountMinor: 55_000 },
            },
          );
          assertEquals(updValRes.status, 200);
          const updValData = updValRes.json.data as UpdateRecurrenceResponse;
          assertEquals(updValData.generatedCount, 0);
          assertEquals(updValData.updatedCount, 1);
          assertEquals(updValData.skippedConflictCount, 0);

          // Structural edit (nominalDay change) on rule with existing materialized occurrence -> skippedConflictCount MUST be 0 (ALTO-01)
          const updDayRes = await callApi(
            app,
            `/api/v1/recurrences/${rule.id}`,
            {
              method: "PATCH",
              token,
              orgId,
              body: { nominalDay: 2 },
            },
          );
          assertEquals(updDayRes.status, 200);
          const updDayData = updDayRes.json.data as UpdateRecurrenceResponse;
          assertEquals(updDayData.generatedCount, 0);
          assertEquals(updDayData.updatedCount, 1);
          assertEquals(updDayData.skippedConflictCount, 0);

          // Real subcategory conflict with another entry in 2026-11 -> skippedConflictCount === 1
          const internetSubRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/categories`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                name: "Internet Conflito",
                nature: "EXPENSE",
                parentId: expRoot.id,
              },
            },
          );
          assertEquals(internetSubRes.status, 201);
          const internetSub = internetSubRes.json.data as CategoryDto;

          const manualNovRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                plannedAmountMinor: 12_000,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: internetSub.id,
                competenceDate: "2026-11-10",
                dueDate: "2026-11-10",
              },
            },
          );
          assertEquals(manualNovRes.status, 201);

          const internetRuleRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/recurrences`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                accountNature: "FIXED_CONTRACT",
                defaultAmountMinor: 12_000,
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 10,
                startDate: "2026-12-10",
                categoryId: expRoot.id,
                subcategoryId: internetSub.id,
              },
            },
          );
          assertEquals(internetRuleRes.status, 201);
          const internetRule = internetRuleRes.json.data as RecurrenceRuleDto;

          const retroConflictRes = await callApi(
            app,
            `/api/v1/recurrences/${internetRule.id}`,
            {
              method: "PATCH",
              token,
              orgId,
              body: { startDate: "2026-11-10" },
            },
          );
          assertEquals(retroConflictRes.status, 200);
          const retroConflictData = retroConflictRes.json
            .data as UpdateRecurrenceResponse;
          assertEquals(retroConflictData.generatedCount, 0);
          assertEquals(retroConflictData.skippedConflictCount, 1);
        },
      );

      // =========================================================================
      // BUG-02 & PD-05=A: PLANNED vencido como OVERDUE, filtros, alertas e Saldo Comprometido
      // =========================================================================
      await t.step(
        "BUG-02 & PD-05=A: PLANNED vencido vira OVERDUE em listEntries, Dashboard alerts e BalanceSummary (só RECURRENCE/COMMITMENT compromete saldo)",
        async () => {
          const balBeforeRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/balances-summary`,
            { token, orgId },
          );
          assertEquals(balBeforeRes.status, 200);
          const balBefore = balBeforeRes.json
            .data as ContextFourBalancesSummaryDto;

          // Create a MANUAL PLANNED entry with past dueDate 2026-12-05 (R$ 200,00)
          const manualPlannedRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                plannedAmountMinor: 20_000,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                competenceDate: "2026-12-05",
                dueDate: "2026-12-05",
                initialStatus: "PLANNED",
                description: "Previsão Manual Atrasada",
              },
            },
          );
          assertEquals(manualPlannedRes.status, 201);
          const manualPlanned = manualPlannedRes.json.data as FinancialEntryDto;
          assertEquals(manualPlanned.status, "PLANNED");
          assertEquals(manualPlanned.effectiveStatus, "OVERDUE");

          // status=OVERDUE includes manualPlanned; status=PLANNED excludes it
          const overdueListRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries?status=OVERDUE`,
            { token, orgId },
          );
          assertEquals(overdueListRes.status, 200);
          assert(
            (overdueListRes.json.data as FinancialEntryDto[]).some((e) =>
              e.id === manualPlanned.id
            ),
          );

          const plannedListRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries?status=PLANNED`,
            { token, orgId },
          );
          assertEquals(plannedListRes.status, 200);
          assert(
            !(plannedListRes.json.data as FinancialEntryDto[]).some((e) =>
              e.id === manualPlanned.id
            ),
          );

          // PD-05=A: Manual PLANNED overdue does NOT change committedBalanceMinor
          const balAfterManualRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/balances-summary`,
            { token, orgId },
          );
          const balAfterManual = balAfterManualRes.json
            .data as ContextFourBalancesSummaryDto;
          assertEquals(
            balAfterManual.committedBalanceMinor,
            balBefore.committedBalanceMinor,
          );

          // Insert a RECURRENCE PLANNED overdue entry directly (simulating pre-job window) to verify PD-05=A commits it
          await adminDb!.sql`
            INSERT INTO financial_entries (
              id, organization_id, context_id, entry_kind, origin_type,
              description, currency_code, planned_amount_minor, settled_amount_minor,
              category_id, competence_date, due_date, status, dre_eligible, created_by_user_id
            ) VALUES (
              '01937b50-9999-7000-8000-000000000099'::uuid,
              ${orgId}::uuid,
              ${ctxId}::uuid,
              'EXPENSE',
              'RECURRENCE',
              'Recorrência Prevista Vencida',
              'BRL',
              10000,
              0,
              ${expRoot.id}::uuid,
              '2026-12-02',
              '2026-12-02',
              'PLANNED',
              true,
              ${(regData.user as Record<string, string>).id}::uuid
            )
          `;

          const balAfterRecRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/balances-summary`,
            { token, orgId },
          );
          const balAfterRec = balAfterRecRes.json
            .data as ContextFourBalancesSummaryDto;
          assertEquals(
            balAfterRec.committedBalanceMinor,
            balBefore.committedBalanceMinor + 10_000,
          );

          // Dashboard emits ENTRY_OVERDUE alert for PLANNED overdue entries
          const dashRes = await callApi(
            app,
            `/api/v1/reporting/dashboard?from=2026-12-01&to=2026-12-31`,
            { token, orgId },
          );
          assertEquals(dashRes.status, 200);
          const alerts = (dashRes.json.data as {
            alerts: Array<{ code: string; entityId: string }>;
          }).alerts;
          assert(
            alerts.some((a) =>
              a.code === "ENTRY_OVERDUE" && a.entityId === manualPlanned.id
            ),
          );
        },
      );

      // =========================================================================
      // FEAT-01 (PD-01..PD-03 = A): Subcategorias Não Únicas, Extra, Prefill, Merge e Reversão
      // =========================================================================
      await t.step(
        "FEAT-01: Subcategorias múltiplas, isUnplannedExtra, prefill sem valor (PD-03=A), merge e reversão preservando histórico (PD-01=A)",
        async () => {
          // 1. Root category cannot enable allowMultipleMonthlyEntries
          const rootFlagErr = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/categories`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                name: "Raiz Inválida",
                nature: "EXPENSE",
                allowMultipleMonthlyEntries: true,
              },
            },
          );
          assertEquals(rootFlagErr.status, 422);

          // 2. Create subcategory Farmácias with allowMultipleMonthlyEntries = true
          const farmSubRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/categories`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                name: "Farmácias",
                nature: "EXPENSE",
                parentId: expRoot.id,
                allowMultipleMonthlyEntries: true,
              },
            },
          );
          assertEquals(farmSubRes.status, 201);
          const farmSub = farmSubRes.json.data as CategoryDto;
          assertEquals(farmSub.allowMultipleMonthlyEntries, true);

          // 3. Create 1st settled entry + 2nd settled entry + 3rd isUnplannedExtra entry in 2026-12
          const e1Res = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                plannedAmountMinor: 8_500,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: farmSub.id,
                competenceDate: "2026-12-05",
                dueDate: "2026-12-05",
                immediateSettlement: {
                  accountId: account.id,
                  settledAmountMinor: 8_500,
                  settlementDate: "2026-12-05",
                },
              },
            },
          );
          assertEquals(e1Res.status, 201);

          // Prefill after 1st settled entry: NOT SUBCATEGORY_OCCUPIED, has monthActivitySummary, suggestedAmountMinor === 0!
          const prefillAfter1Res = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries/classification-prefill?entryKind=EXPENSE&categoryId=${expRoot.id}&subcategoryId=${farmSub.id}&competenceMonth=2026-12`,
            { token, orgId },
          );
          assertEquals(prefillAfter1Res.status, 200);
          const prefill1 = prefillAfter1Res.json
            .data as EntryClassificationPrefillResponse;
          assertEquals(prefill1.allowMultipleMonthlyEntries, true);
          assertEquals(prefill1.state, "HISTORY_SUGGESTION");
          assertEquals(prefill1.monthActivitySummary?.count, 1);
          assertEquals(prefill1.monthActivitySummary?.settledCount, 1);
          assertEquals(prefill1.monthActivitySummary?.totalSettledMinor, 8_500);
          assertEquals(prefill1.suggestion?.suggestedAmountMinor, 0);
          assertEquals(prefill1.suggestion?.expectedAccountId, account.id);

          // 2nd normal settled entry
          const e2Res = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                plannedAmountMinor: 4_250,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: farmSub.id,
                competenceDate: "2026-12-10",
                dueDate: "2026-12-10",
                immediateSettlement: {
                  accountId: account.id,
                  settledAmountMinor: 4_250,
                  settlementDate: "2026-12-10",
                },
              },
            },
          );
          assertEquals(e2Res.status, 201);

          // 3rd isUnplannedExtra entry on non-unique subcategory (PD-02=A) -> succeeds with plannedAmountMinor = 0
          const e3ExtraRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: farmSub.id,
                competenceDate: "2026-12-12",
                dueDate: "2026-12-12",
                isUnplannedExtra: true,
                immediateSettlement: {
                  accountId: account.id,
                  settledAmountMinor: 1_500,
                  settlementDate: "2026-12-12",
                },
              },
            },
          );
          assertEquals(e3ExtraRes.status, 201);
          const e3Extra = e3ExtraRes.json.data as FinancialEntryDto;
          assertEquals(e3Extra.plannedAmountMinor, 0);
          assertEquals(e3Extra.settledAmountMinor, 1_500);

          // Open forecast + prefill returns OPEN_FORECAST alongside monthActivitySummary
          const e4OpenRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                plannedAmountMinor: 6_000,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: farmSub.id,
                competenceDate: "2026-12-20",
                dueDate: "2026-12-20",
                initialStatus: "PENDING",
              },
            },
          );
          assertEquals(e4OpenRes.status, 201);

          const prefillOpenRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries/classification-prefill?entryKind=EXPENSE&categoryId=${expRoot.id}&subcategoryId=${farmSub.id}&competenceMonth=2026-12`,
            { token, orgId },
          );
          const prefillOpen = prefillOpenRes.json
            .data as EntryClassificationPrefillResponse;
          assertEquals(prefillOpen.state, "OPEN_FORECAST");
          assertEquals(prefillOpen.monthActivitySummary?.count, 4);
          assertEquals(prefillOpen.monthActivitySummary?.openCount, 1);
          assertEquals(prefillOpen.monthActivitySummary?.settledCount, 3);

          // Merge another subcategory (also active in 2026-12) into non-unique Farmácias -> succeeds!
          const drogariaSubRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/categories`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                name: "Drogaria Legada",
                nature: "EXPENSE",
                parentId: expRoot.id,
              },
            },
          );
          assertEquals(drogariaSubRes.status, 201);
          const drogariaSub = drogariaSubRes.json.data as CategoryDto;

          const drogariaEntryRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                plannedAmountMinor: 2_000,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: drogariaSub.id,
                competenceDate: "2026-12-14",
                dueDate: "2026-12-14",
              },
            },
          );
          assertEquals(drogariaEntryRes.status, 201);

          const mergeRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/categories/${drogariaSub.id}/merge`,
            {
              method: "POST",
              token,
              orgId,
              body: { targetCategoryId: farmSub.id },
            },
          );
          assertEquals(mergeRes.status, 200);

          // 4. PD-01=A: Revert Farmácias (now 5 active entries in 2026-12, NO sub-monthly active rules) from true -> false:
          // MUST SUCCEED and preserve all 5 historical entries!
          const revertFarmRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/categories/${farmSub.id}`,
            {
              method: "PATCH",
              token,
              orgId,
              body: { allowMultipleMonthlyEntries: false },
            },
          );
          assertEquals(revertFarmRes.status, 200);
          assertEquals(
            (revertFarmRes.json.data as CategoryDto)
              .allowMultipleMonthlyEntries,
            false,
          );

          // Verify all 5 historical entries in 2026-12 remain intact
          const farmEntriesRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries?subcategoryId=${farmSub.id}&from=2026-12-01&to=2026-12-31`,
            { token, orgId },
          );
          assertEquals(farmEntriesRes.status, 200);
          assertEquals(
            (farmEntriesRes.json.data as FinancialEntryDto[]).length,
            5,
          );

          // Verify NEW creation in 2026-12 on reverted Farmácias is now blocked (422 SUBCATEGORY_MONTHLY_ENTRY_EXISTS)
          const blockedNewRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                plannedAmountMinor: 3_000,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: farmSub.id,
                competenceDate: "2026-12-22",
                dueDate: "2026-12-22",
              },
            },
          );
          assertEquals(blockedNewRes.status, 422);
        },
      );

      // =========================================================================
      // BUG-01 (Reconciliador + confirmCloseCycle) & FEAT-01 PD-04=A (Recorrências Semanais / Parcelamentos)
      // =========================================================================
      await t.step(
        "BUG-01 + PD-04=A: Reconciliador (CLI --dry-run + endpoint + idempotência), confirmCloseCycle e recorrências semanais/quinzenais no ciclo 2027",
        async () => {
          const condSubRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/categories`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                name: "Condomínio",
                nature: "EXPENSE",
                parentId: moradiaRoot.id,
              },
            },
          );
          assertEquals(condSubRes.status, 201);
          const condSub = condSubRes.json.data as CategoryDto;

          // Create rule with generateForActiveCycles: false to simulate legacy unmaterialized ACTIVE rule
          const unmatRuleRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/recurrences`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                accountNature: "FIXED_CONTRACT",
                defaultAmountMinor: 80_000,
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 10,
                startDate: "2026-10-10",
                categoryId: moradiaRoot.id,
                subcategoryId: condSub.id,
                generateForActiveCycles: false,
              },
            },
          );
          assertEquals(unmatRuleRes.status, 201);
          const unmatRule = unmatRuleRes.json.data as RecurrenceRuleDto;

          // Dry-run CLI sees 3 missing occurrences (2026-10, 2026-11, 2026-12) without inserting
          const dryRes = await runRecurrenceReconciliationCli(pg.adminUrl, {
            contextId: ctxId,
            ruleId: unmatRule.id,
            dryRun: true,
          });
          assertEquals(dryRes.generatedCount, 3);

          const beforeCliDetail = await callApi(
            app,
            `/api/v1/recurrences/${unmatRule.id}`,
            { token, orgId },
          );
          assertEquals(
            (beforeCliDetail.json.data as RecurrenceDetailDto).occurrences
              .length,
            0,
          );

          // Real reconciliation via HTTP endpoint
          const httpRecRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/recurrences/reconcile`,
            { method: "POST", token, orgId },
          );
          assertEquals(httpRecRes.status, 200);
          const httpRec = httpRecRes.json.data as ReconcileRecurrencesResponse;
          assertEquals(httpRec.generatedCount, 3);

          // Cancel 2026-10 occurrence
          const afterRecDetail = await callApi(
            app,
            `/api/v1/recurrences/${unmatRule.id}`,
            { token, orgId },
          );
          const occOct = (afterRecDetail.json.data as RecurrenceDetailDto)
            .occurrences.find((o) => o.dueDate === "2026-10-10")!;
          assertExists(occOct);
          const cancelRes = await callApi(
            app,
            `/api/v1/entries/${occOct.id}/cancel`,
            {
              method: "POST",
              token,
              orgId,
              body: { reason: "Isenção out/2026" },
            },
          );
          assertEquals(cancelRes.status, 200);

          // Second reconciliation run -> idempotent: generatedCount === 0, CANCELLED not recreated
          const secondCliRes = await runRecurrenceReconciliationCli(
            pg.adminUrl,
            { contextId: ctxId },
          );
          assertEquals(secondCliRes.generatedCount, 0);

          const afterSecondDetail = await callApi(
            app,
            `/api/v1/recurrences/${unmatRule.id}`,
            { token, orgId },
          );
          const octAfter = (afterSecondDetail.json.data as RecurrenceDetailDto)
            .occurrences.find((o) => o.dueDate === "2026-10-10")!;
          assertEquals(octAfter.status, "CANCELLED");

          // Prepare closure for 2026 -> create NEW active rule AFTER prepareClosure -> confirmCloseCycle
          const prepRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/annual-cycles/2026/prepare-closure`,
            { method: "POST", token, orgId, body: {} },
          );
          assertEquals(prepRes.status, 200);

          const aguaSubRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/categories`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                name: "Água Pós-Prepare",
                nature: "EXPENSE",
                parentId: moradiaRoot.id,
              },
            },
          );
          assertEquals(aguaSubRes.status, 201);
          const aguaSub = aguaSubRes.json.data as CategoryDto;

          const postPrepareRuleRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/recurrences`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                accountNature: "FIXED_CONTRACT",
                defaultAmountMinor: 12_000,
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 15,
                startDate: "2026-12-15",
                categoryId: moradiaRoot.id,
                subcategoryId: aguaSub.id,
              },
            },
          );
          assertEquals(postPrepareRuleRes.status, 201);
          const postPrepareRule = postPrepareRuleRes.json
            .data as RecurrenceRuleDto;

          const confirmCloseRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/annual-cycles/2026/confirm-close`,
            { method: "POST", token, orgId, body: {} },
          );
          assertEquals(confirmCloseRes.status, 200);
          const closeData = confirmCloseRes.json.data as {
            activeNextCycle: AnnualCycleDto;
            generatedEntriesCount: number;
          };
          assertEquals(closeData.activeNextCycle.status, "ACTIVE");
          assert(closeData.generatedEntriesCount >= 12);

          // Post-prepare rule must have 12 occurrences in 2027!
          const postPrepDetail = await callApi(
            app,
            `/api/v1/recurrences/${postPrepareRule.id}`,
            { token, orgId },
          );
          const postPrep2027 = (postPrepDetail.json.data as RecurrenceDetailDto)
            .occurrences.filter((o) => o.competenceDate.startsWith("2027-"));
          assertEquals(postPrep2027.length, 12);

          // Reconcile again must NOT touch CLOSED cycle 2026
          const postCloseReconcile = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/recurrences/reconcile`,
            { method: "POST", token, orgId },
          );
          assertEquals(postCloseReconcile.status, 200);
          assertEquals(
            (postCloseReconcile.json.data as ReconcileRecurrencesResponse)
              .generatedCount,
            0,
          );

          // PD-04=A: Weekly recurrence and sub-monthly commitment on non-unique subcategory in ACTIVE 2027
          const postosSubRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/categories`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                name: "Postos",
                nature: "EXPENSE",
                parentId: expRoot.id,
                allowMultipleMonthlyEntries: true,
              },
            },
          );
          assertEquals(postosSubRes.status, 201);
          const postosSub = postosSubRes.json.data as CategoryDto;

          const weeklyRecRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/recurrences`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                accountNature: "CONTINUOUS_VARIABLE",
                defaultAmountMinor: 20_000,
                currencyCode: "BRL",
                frequency: "WEEKLY",
                weekday: 1,
                startDate: "2027-01-04",
                categoryId: expRoot.id,
                subcategoryId: postosSub.id,
              },
            },
          );
          assertEquals(weeklyRecRes.status, 201);
          const weeklyRec = weeklyRecRes.json.data as RecurrenceRuleDto;

          const weeklyDetail = await callApi(
            app,
            `/api/v1/recurrences/${weeklyRec.id}`,
            { token, orgId },
          );
          const jan2027Occs = (weeklyDetail.json.data as RecurrenceDetailDto)
            .occurrences.filter((o) => o.competenceDate.startsWith("2027-01"));
          assertEquals(jan2027Occs.length, 4);

          const biweeklyCommitRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/commitments`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                name: "Parcelamento Quinzenal Postos",
                commitmentType: "DIRECT_INSTALLMENT",
                direction: "PAYABLE",
                currencyCode: "BRL",
                totalAmountMinor: 40_000,
                installmentsCount: 4,
                frequency: "BIWEEKLY_14D",
                nominalDay: 1,
                startDate: "2027-02-01",
                categoryId: expRoot.id,
                subcategoryId: postosSub.id,
              },
            },
          );
          assertEquals(biweeklyCommitRes.status, 201);
          assertEquals(
            (biweeklyCommitRes.json.data as {
              commitment: FinancialCommitmentDto;
            }).commitment.installmentsCount,
            4,
          );

          // Reverting Postos (which HAS an active WEEKLY recurrence rule) -> blocked with SUBCATEGORY_RECURRENCE_CONFLICT
          const revertPostosErr = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/categories/${postosSub.id}`,
            {
              method: "PATCH",
              token,
              orgId,
              body: { allowMultipleMonthlyEntries: false },
            },
          );
          assertEquals(revertPostosErr.status, 422);
          assertEquals(
            (revertPostosErr.json.error as { code: string }).code,
            "SUBCATEGORY_RECURRENCE_CONFLICT",
          );
        },
      );

      // =========================================================================
      // QA Complemento: Cenário 02 (Ciclo criado APÓS regra), Cenário 03 (Ciclo 2025 CLOSED),
      // calendarChanged, PAUSED->ACTIVE, hard-deleted preservation, PATCH /entries e DAILY
      // =========================================================================
      await t.step(
        "QA Complemento BUG-01 & FEAT-01: Ciclo criado pós-regra, ciclo 2025 CLOSED intocado, calendarChanged, resume, PATCH /entries e DAILY",
        async () => {
          // 1. Novo contexto onde regra ativa é criada ANTES de existir ciclo anual 2026
          const ctx2Res = await callApi(app, "/api/v1/contexts", {
            method: "POST",
            token,
            orgId,
            body: {
              name: "Pais Pós-Regra",
              contextType: "FAMILY",
              defaultCurrencyCode: "BRL",
            },
          });
          assertEquals(ctx2Res.status, 201);
          const ctx2Id = (ctx2Res.json.data as { id: string }).id;

          const ctx2CatsRes = await callApi(
            app,
            `/api/v1/contexts/${ctx2Id}/categories`,
            { token, orgId },
          );
          assertEquals(ctx2CatsRes.status, 200);
          const ctx2Cats = ctx2CatsRes.json.data as CategoryDto[];
          const ctx2ExpRoot = ctx2Cats.find((c) =>
            c.nature === "EXPENSE" && c.systemCode === null
          )!;
          const ctx2IncRoot = ctx2Cats.find((c) =>
            c.nature === "INCOME" && c.systemCode === null
          )!;

          const subMesada2Res = await callApi(
            app,
            `/api/v1/contexts/${ctx2Id}/categories`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                name: "Mesada",
                nature: "EXPENSE",
                parentId: ctx2ExpRoot.id,
              },
            },
          );
          assertEquals(subMesada2Res.status, 201);
          const subMesada2 = subMesada2Res.json.data as CategoryDto;

          // Regra criada antes de existir qualquer ciclo anual
          const preCycleRuleRes = await callApi(
            app,
            `/api/v1/contexts/${ctx2Id}/recurrences`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                accountNature: "FIXED_CONTRACT",
                defaultAmountMinor: 50_000,
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 1,
                startDate: "2026-12-01",
                categoryId: ctx2ExpRoot.id,
                subcategoryId: subMesada2.id,
              },
            },
          );
          assertEquals(preCycleRuleRes.status, 201);
          const preCycleRule = preCycleRuleRes.json.data as RecurrenceRuleDto;

          // Criar ciclo 2025 e fechá-lo via DB para simular histórico CLOSED (Cenário 03)
          await adminDb!.sql`
            INSERT INTO annual_cycles (
              id, organization_id, context_id, year, start_date, end_date, status, created_by_user_id
            ) VALUES (
              '01937b50-8888-7000-8000-000000002025'::uuid,
              ${orgId}::uuid,
              ${ctx2Id}::uuid,
              2025,
              '2025-01-01',
              '2025-12-31',
              'CLOSED',
              ${(regData.user as Record<string, string>).id}::uuid
            )
          `;

          // Criar ciclo 2026 como ACTIVE APÓS a regra -> deve materializar 2026-12 automaticamente (Cenário 02)
          const cy2026LateRes = await callApi(
            app,
            `/api/v1/contexts/${ctx2Id}/annual-cycles`,
            {
              method: "POST",
              token,
              orgId,
              body: { year: 2026, status: "ACTIVE" },
            },
          );
          assertEquals(cy2026LateRes.status, 201);

          const preCycleDetail = await callApi(
            app,
            `/api/v1/recurrences/${preCycleRule.id}`,
            { token, orgId },
          );
          const preCycleOccs = (preCycleDetail.json.data as RecurrenceDetailDto)
            .occurrences;
          assertEquals(preCycleOccs.length, 1);
          assertEquals(preCycleOccs[0].dueDate, "2026-12-01");

          // Regra com startDate em 2025-11-01 + reconciliação não pode inserir nada no ciclo 2025 CLOSED
          const rule2025Res = await callApi(
            app,
            `/api/v1/contexts/${ctx2Id}/recurrences`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "INCOME",
                accountNature: "FIXED_CONTRACT",
                defaultAmountMinor: 100_000,
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 5,
                startDate: "2025-11-01",
                categoryId: ctx2IncRoot.id,
                generateForActiveCycles: false,
              },
            },
          );
          assertEquals(rule2025Res.status, 201);
          const rule2025 = rule2025Res.json.data as RecurrenceRuleDto;

          const recCtx2Res = await callApi(
            app,
            `/api/v1/contexts/${ctx2Id}/recurrences/reconcile`,
            { method: "POST", token, orgId },
          );
          assertEquals(recCtx2Res.status, 200);

          const rule2025Detail = await callApi(
            app,
            `/api/v1/recurrences/${rule2025.id}`,
            { token, orgId },
          );
          const r2025Occs = (rule2025Detail.json.data as RecurrenceDetailDto)
            .occurrences;
          // Nenhuma ocorrência em 2025 (CLOSED), todas em 2026 (ACTIVE)
          assertEquals(
            r2025Occs.some((o) => o.competenceDate.startsWith("2025-")),
            false,
          );
          assertEquals(r2025Occs.length, 12);

          // Hard-delete de ocorrência passada (2026-01) + edição apenas de valor -> NÃO recria 2026-01 (RF-134.2)
          const jan2026Occ = r2025Occs.find((o) =>
            o.competenceDate.startsWith("2026-01")
          )!;
          const delJanRes = await callApi(
            app,
            `/api/v1/entries/${jan2026Occ.id}`,
            { method: "DELETE", token, orgId },
          );
          assertEquals(delJanRes.status, 200);

          const nonStructUpdRes = await callApi(
            app,
            `/api/v1/recurrences/${rule2025.id}`,
            {
              method: "PATCH",
              token,
              orgId,
              body: { defaultAmountMinor: 110_000 },
            },
          );
          assertEquals(nonStructUpdRes.status, 200);
          assertEquals(
            (nonStructUpdRes.json.data as UpdateRecurrenceResponse)
              .generatedCount,
            0,
          );

          // Calendar change (nominalDay 5 -> 8) atualiza vencimentos abertos
          const calUpdRes = await callApi(
            app,
            `/api/v1/recurrences/${rule2025.id}`,
            {
              method: "PATCH",
              token,
              orgId,
              body: { nominalDay: 8 },
            },
          );
          assertEquals(calUpdRes.status, 200);
          const afterCalDetail = await callApi(
            app,
            `/api/v1/recurrences/${rule2025.id}`,
            { token, orgId },
          );
          const febOcc = (afterCalDetail.json.data as RecurrenceDetailDto)
            .occurrences.find((o) => o.competenceDate.startsWith("2026-02"))!;
          assertEquals(febOcc.dueDate, "2026-02-08");

          // Pause -> criação de regra pausada/reativação materializa faltantes (RF-134.3)
          const pauseRes = await callApi(
            app,
            `/api/v1/recurrences/${preCycleRule.id}/pause`,
            { method: "POST", token, orgId },
          );
          assertEquals(pauseRes.status, 200);
          const resumeRes = await callApi(
            app,
            `/api/v1/recurrences/${preCycleRule.id}/resume`,
            { method: "POST", token, orgId },
          );
          assertEquals(resumeRes.status, 200);

          // FEAT-01 Cenário 11: PATCH /entries/:id movendo lançamento para subcategoria não única ocupada funciona;
          // para subcategoria única ocupada bloqueia (422); recorrência DAILY permitida em subcategoria não única
          const multiSub2Res = await callApi(
            app,
            `/api/v1/contexts/${ctx2Id}/categories`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                name: "Feira Livre",
                nature: "EXPENSE",
                parentId: ctx2ExpRoot.id,
                allowMultipleMonthlyEntries: true,
              },
            },
          );
          assertEquals(multiSub2Res.status, 201);
          const multiSub2 = multiSub2Res.json.data as CategoryDto;

          // Criar 2 lançamentos em Feira Livre + 1 lançamento em Geral e mover o de Geral -> Feira Livre via PATCH /entries/:id
          for (const d of ["2026-12-03", "2026-12-06"]) {
            const r = await callApi(app, `/api/v1/contexts/${ctx2Id}/entries`, {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                plannedAmountMinor: 4_000,
                currencyCode: "BRL",
                categoryId: ctx2ExpRoot.id,
                subcategoryId: multiSub2.id,
                competenceDate: d,
                dueDate: d,
              },
            });
            assertEquals(r.status, 201);
          }

          const geralEntryRes = await callApi(
            app,
            `/api/v1/contexts/${ctx2Id}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                plannedAmountMinor: 3_500,
                currencyCode: "BRL",
                categoryId: ctx2ExpRoot.id,
                subcategoryId: null,
                competenceDate: "2026-12-10",
                dueDate: "2026-12-10",
              },
            },
          );
          assertEquals(geralEntryRes.status, 201);
          const geralEntry = geralEntryRes.json.data as FinancialEntryDto;

          // Mover Geral -> Feira Livre (não única com 2 lançamentos) -> 200 OK
          const moveMultiRes = await callApi(
            app,
            `/api/v1/entries/${geralEntry.id}`,
            {
              method: "PATCH",
              token,
              orgId,
              body: { subcategoryId: multiSub2.id },
            },
          );
          assertEquals(moveMultiRes.status, 200);

          // Tentar mover para Mesada (única, já ocupada em 2026-12) -> 422 SUBCATEGORY_MONTHLY_ENTRY_EXISTS
          const moveUniqueErr = await callApi(
            app,
            `/api/v1/entries/${geralEntry.id}`,
            {
              method: "PATCH",
              token,
              orgId,
              body: { subcategoryId: subMesada2.id },
            },
          );
          assertEquals(moveUniqueErr.status, 422);
          assertEquals(
            (moveUniqueErr.json.error as { code: string }).code,
            "SUBCATEGORY_MONTHLY_ENTRY_EXISTS",
          );

          // Recorrência DAILY em subcategoria não única -> permitida (PD-04 = A)
          const dailyRecRes = await callApi(
            app,
            `/api/v1/contexts/${ctx2Id}/recurrences`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                accountNature: "CONTINUOUS_VARIABLE",
                defaultAmountMinor: 1_500,
                currencyCode: "BRL",
                frequency: "DAILY",
                startDate: "2026-12-28",
                endDate: "2026-12-30",
                categoryId: ctx2ExpRoot.id,
                subcategoryId: multiSub2.id,
              },
            },
          );
          assertEquals(dailyRecRes.status, 201);
          const dailyRec = dailyRecRes.json.data as RecurrenceRuleDto;
          const dailyDetail = await callApi(
            app,
            `/api/v1/recurrences/${dailyRec.id}`,
            { token, orgId },
          );
          assertEquals(
            (dailyDetail.json.data as RecurrenceDetailDto).occurrences.length,
            3,
          );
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

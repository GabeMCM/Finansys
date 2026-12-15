import type {
  AccountPaymentMethodDto,
  CategoryDto,
  CostCenterDto,
  EntryClassificationPrefillResponse,
  FinancialAccountDto,
  FinancialCommitmentDto,
  FinancialEntryDto,
  RecurrenceRuleDto,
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
    "TASK-014 Classification Prefill & Atomic Subcategory Monthly Uniqueness (PG18 + Advisory Lock)",
  sanitizeOps: false,
  sanitizeResources: false,
  async fn(t) {
    const pg = await startEphemeralPostgres();
    const storageDir = await Deno.makeTempDir({ prefix: "cf_task014_test_" });

    let appDb: DbConnection | undefined;
    let adminDb: DbConnection | undefined;

    try {
      const config = loadConfig({
        APP_ENV: "test",
        DATABASE_URL: pg.appUrl,
        ADMIN_DATABASE_URL: pg.adminUrl,
        JWT_SECRET: "task014-prefill-uniqueness-secret-32chars",
        CORS_ORIGIN: "http://localhost:5173",
        COOKIE_SECURE: "false",
        STORAGE_DIR: storageDir,
      });

      appDb = createDbConnection(pg.appUrl, { max: 10 });
      adminDb = createDbConnection(pg.adminUrl, { max: 2 });

      const clock = new FixedClock("2026-12-15T12:00:00Z");
      const { app } = createApp({ db: appDb, config, clock });

      // Bootstrap user, org, contexts, accounts, payment methods, categories, cost center
      const reg = await callApi(app, "/api/v1/auth/register", {
        method: "POST",
        body: {
          fullName: "Ana Task014",
          email: "ana014@test.local",
          password: "StrongPassword!123",
          organizationName: "Org 014",
          baseCurrencyCode: "BRL",
        },
      });
      assertEquals(reg.status, 201);
      const regData = reg.json.data as Record<string, unknown>;
      const token = regData.accessToken as string;
      const orgId = (regData.activeOrganization as Record<string, string>).id;

      const ctxRes = await callApi(app, "/api/v1/contexts", {
        token,
        orgId,
      });
      const personalCtxId = (ctxRes.json.data as Array<{ id: string }>)[0].id;

      const bizCtxRes = await callApi(app, "/api/v1/contexts", {
        method: "POST",
        token,
        orgId,
        body: {
          name: "Empresa 014",
          contextType: "BUSINESS",
          defaultCurrencyCode: "BRL",
          timezone: "America/Sao_Paulo",
        },
      });
      assertEquals(bizCtxRes.status, 201);
      const bizCtxId = (bizCtxRes.json.data as { id: string }).id;

      // Active cycles 2026 & 2027 in personalCtxId
      let cyc2027Id = "";
      for (const year of [2026, 2027]) {
        const cyc = await callApi(
          app,
          `/api/v1/contexts/${personalCtxId}/annual-cycles`,
          {
            method: "POST",
            token,
            orgId,
            body: { year, status: "ACTIVE", seedFromActiveRules: false },
          },
        );
        assertEquals(cyc.status, 201);
        if (year === 2027) {
          cyc2027Id = (cyc.json.data as { id: string }).id;
        }
      }

      const accItauRes = await callApi(
        app,
        `/api/v1/contexts/${personalCtxId}/accounts`,
        {
          method: "POST",
          token,
          orgId,
          body: {
            name: "Itaú",
            accountType: "CHECKING",
            currencyCode: "BRL",
            initialBalanceMinor: 5_000_000,
            initialBalanceDate: "2026-01-01",
            isLiquid: true,
          },
        },
      );
      assertEquals(accItauRes.status, 201);
      const itauAcc = accItauRes.json.data as FinancialAccountDto;

      const pmsRes = await callApi(
        app,
        `/api/v1/accounts/${itauAcc.id}/payment-methods`,
        { token, orgId },
      );
      const pms = pmsRes.json.data as AccountPaymentMethodDto[];
      const pixPm = pms.find((p) => p.code === "PIX")!;
      assertExists(pixPm);

      const ccRes = await callApi(
        app,
        `/api/v1/contexts/${personalCtxId}/cost-centers`,
        {
          method: "POST",
          token,
          orgId,
          body: { code: "CASA", name: "Casa" },
        },
      );
      assertEquals(ccRes.status, 201);
      const casaCc = ccRes.json.data as CostCenterDto;

      // Categories & subcategories
      const catsRes = await callApi(
        app,
        `/api/v1/contexts/${personalCtxId}/categories`,
        { token, orgId },
      );
      const cats = catsRes.json.data as CategoryDto[];
      const expRoot = cats.find((c) => c.nature === "EXPENSE" && !c.parentId)!;
      const incRoot = cats.find((c) => c.nature === "INCOME" && !c.parentId)!;

      const createSub = async (
        parentId: string,
        nature: "EXPENSE" | "INCOME",
        name: string,
      ) => {
        const r = await callApi(
          app,
          `/api/v1/contexts/${personalCtxId}/categories`,
          {
            method: "POST",
            token,
            orgId,
            body: { name, nature, parentId },
          },
        );
        assertEquals(r.status, 201);
        return r.json.data as CategoryDto;
      };

      const energiaSub = await createSub(
        expRoot.id,
        "EXPENSE",
        "Energia Elétrica",
      );
      const aluguelSub = await createSub(expRoot.id, "EXPENSE", "Aluguel");
      const combustivelSub = await createSub(
        expRoot.id,
        "EXPENSE",
        "Combustível",
      );
      const contabilidadeSub = await createSub(
        expRoot.id,
        "EXPENSE",
        "Contabilidade",
      );
      const saudeSub = await createSub(expRoot.id, "EXPENSE", "Plano de Saúde");
      const condominioSub = await createSub(
        expRoot.id,
        "EXPENSE",
        "Condomínio",
      );
      const internetSub = await createSub(expRoot.id, "EXPENSE", "Internet");
      const salarioSub = await createSub(incRoot.id, "INCOME", "Salário CLT");

      // ======================================================================
      // Cenário 1 & 2 & 3: OPEN_FORECAST Prefill + Baixa matchPendingEntryId
      // ======================================================================
      await t.step(
        "Caso B (OPEN_FORECAST), baixa via matchPendingEntryId com ajuste de valor, e Caso A (SUBCATEGORY_OCCUPIED)",
        async () => {
          const forecastRes = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                plannedAmountMinor: 24_500,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: energiaSub.id,
                costCenterId: casaCc.id,
                expectedAccountId: itauAcc.id,
                expectedPaymentMethodId: pixPm.id,
                competenceDate: "2026-12-01",
                dueDate: "2026-12-18",
                notes: "Conta mensal CPFL",
                initialStatus: "PENDING",
              },
            },
          );
          assertEquals(forecastRes.status, 201);
          const forecastEntry = forecastRes.json.data as FinancialEntryDto;

          // Call classification-prefill
          const prefillRes = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/entries/classification-prefill?entryKind=EXPENSE&categoryId=${expRoot.id}&subcategoryId=${energiaSub.id}&competenceMonth=2026-12`,
            { token, orgId },
          );
          assertEquals(prefillRes.status, 200);
          const prefill = prefillRes.json
            .data as EntryClassificationPrefillResponse;
          assertEquals(prefill.state, "OPEN_FORECAST");
          assertEquals(prefill.openPendingEntry?.id, forecastEntry.id);
          assertEquals(prefill.openPendingEntry?.plannedAmountMinor, 24_500);
          assertEquals(prefill.openPendingEntry?.remainingAmountMinor, 24_500);
          assertEquals(prefill.openPendingEntry?.dueDate, "2026-12-18");
          assertEquals(prefill.openPendingEntry?.expectedAccountId, itauAcc.id);
          assertEquals(prefill.openPendingEntry?.expectedAccountName, "Itaú");
          assertEquals(
            prefill.openPendingEntry?.expectedPaymentMethodId,
            pixPm.id,
          );
          assertEquals(prefill.openPendingEntry?.costCenterId, casaCc.id);

          // Trying to create a second forecast on same subcategory/month -> 422 SUBCATEGORY_MONTHLY_ENTRY_EXISTS
          const dupForecast = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                plannedAmountMinor: 10_000,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: energiaSub.id,
                competenceDate: "2026-12-20",
                dueDate: "2026-12-20",
              },
            },
          );
          assertEquals(dupForecast.status, 422);
          assertEquals(
            (dupForecast.json.error as Record<string, string>).code,
            "SUBCATEGORY_MONTHLY_ENTRY_EXISTS",
          );

          // Trying isUnplannedExtra on subcategory -> 400 (Zod) / 422
          const extraOnSub = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: energiaSub.id,
                competenceDate: "2026-12-15",
                dueDate: "2026-12-15",
                isUnplannedExtra: true,
                immediateSettlement: {
                  accountId: itauAcc.id,
                  paymentMethodId: pixPm.id,
                  settledAmountMinor: 5_000,
                  settlementDate: "2026-12-15",
                },
              },
            },
          );
          assert(extraOnSub.status === 400 || extraOnSub.status === 422);

          // Settle forecast via matchPendingEntryId adjusting amount to 26_280
          const settleViaMatch = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: energiaSub.id,
                competenceDate: "2026-12-15",
                dueDate: "2026-12-15",
                matchPendingEntryId: forecastEntry.id,
                settlementMode: "FINAL",
                immediateSettlement: {
                  accountId: itauAcc.id,
                  paymentMethodId: pixPm.id,
                  settledAmountMinor: 26_280,
                  settlementDate: "2026-12-15",
                },
              },
            },
          );
          assertEquals(settleViaMatch.status, 201);
          const settledDto = settleViaMatch.json.data as FinancialEntryDto;
          assertEquals(settledDto.id, forecastEntry.id);
          assertEquals(settledDto.status, "SETTLED");
          assertEquals(settledDto.plannedAmountMinor, 24_500);
          assertEquals(settledDto.settledAmountMinor, 26_280);

          // Now prefill returns SUBCATEGORY_OCCUPIED
          const occupiedRes = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/entries/classification-prefill?entryKind=EXPENSE&categoryId=${expRoot.id}&subcategoryId=${energiaSub.id}&competenceMonth=2026-12`,
            { token, orgId },
          );
          assertEquals(occupiedRes.status, 200);
          const occPrefill = occupiedRes.json
            .data as EntryClassificationPrefillResponse;
          assertEquals(occPrefill.state, "SUBCATEGORY_OCCUPIED");
          assertEquals(occPrefill.existingActiveEntry?.id, forecastEntry.id);
          assertEquals(
            occPrefill.existingActiveEntry?.lastSettledAccountName,
            "Itaú",
          );

          // Second creation on occupied subcategory -> 422 SUBCATEGORY_MONTHLY_ENTRY_EXISTS
          const secondEntryFail = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                plannedAmountMinor: 12_000,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: energiaSub.id,
                competenceDate: "2026-12-22",
                dueDate: "2026-12-22",
              },
            },
          );
          assertEquals(secondEntryFail.status, 422);
          assertEquals(
            (secondEntryFail.json.error as Record<string, string>).code,
            "SUBCATEGORY_MONTHLY_ENTRY_EXISTS",
          );
        },
      );

      // ======================================================================
      // Cenário 4: Caso C — HISTORY_SUGGESTION, RECURRENCE_SUGGESTION, NONE & IDOR
      // ======================================================================
      await t.step(
        "Caso C: HISTORY_SUGGESTION, RECURRENCE_SUGGESTION, NONE, nature mismatch e anti-IDOR",
        async () => {
          // 1. NONE initially
          const noneRes = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/entries/classification-prefill?entryKind=EXPENSE&categoryId=${expRoot.id}&subcategoryId=${combustivelSub.id}&competenceMonth=2026-12`,
            { token, orgId },
          );
          assertEquals(noneRes.status, 200);
          assertEquals(
            (noneRes.json.data as EntryClassificationPrefillResponse).state,
            "NONE",
          );

          // 2. Create historical entry in 2026-11 and query prefill in 2026-12 -> HISTORY_SUGGESTION
          const novFuel = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                plannedAmountMinor: 20_000,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: combustivelSub.id,
                costCenterId: casaCc.id,
                competenceDate: "2026-11-10",
                dueDate: "2026-11-12",
                immediateSettlement: {
                  accountId: itauAcc.id,
                  paymentMethodId: pixPm.id,
                  settledAmountMinor: 20_000,
                  settlementDate: "2026-11-12",
                },
              },
            },
          );
          assertEquals(novFuel.status, 201);

          const histPrefillRes = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/entries/classification-prefill?entryKind=EXPENSE&categoryId=${expRoot.id}&subcategoryId=${combustivelSub.id}&competenceMonth=2026-12`,
            { token, orgId },
          );
          assertEquals(histPrefillRes.status, 200);
          const histPrefill = histPrefillRes.json
            .data as EntryClassificationPrefillResponse;
          assertEquals(histPrefill.state, "HISTORY_SUGGESTION");
          assertEquals(histPrefill.suggestion?.source, "LAST_ENTRY");
          assertEquals(histPrefill.suggestion?.referenceYearMonth, "2026-11");
          assertEquals(histPrefill.suggestion?.suggestedAmountMinor, 20_000);
          assertEquals(histPrefill.suggestion?.expectedAccountId, itauAcc.id);
          assertEquals(
            histPrefill.suggestion?.expectedPaymentMethodId,
            pixPm.id,
          );
          assertEquals(histPrefill.suggestion?.dueDate, "2026-12-12");

          // 3. Recurrence rule without generating occurrences in 2027-02 -> RECURRENCE_SUGGESTION
          const recInternet = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/recurrences`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                accountNature: "FIXED_CONTRACT",
                defaultAmountMinor: 12_990,
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 15,
                startDate: "2028-01-15",
                expectedAccountId: itauAcc.id,
                expectedPaymentMethodId: pixPm.id,
                categoryId: expRoot.id,
                subcategoryId: internetSub.id,
                costCenterId: casaCc.id,
                generateForActiveCycles: false,
              },
            },
          );
          assertEquals(recInternet.status, 201);
          const recRule = recInternet.json.data as RecurrenceRuleDto;

          const recPrefillRes = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/entries/classification-prefill?entryKind=EXPENSE&categoryId=${expRoot.id}&subcategoryId=${internetSub.id}&competenceMonth=2028-02`,
            { token, orgId },
          );
          assertEquals(recPrefillRes.status, 200);
          const recPrefill = recPrefillRes.json
            .data as EntryClassificationPrefillResponse;
          assertEquals(recPrefill.state, "RECURRENCE_SUGGESTION");
          assertEquals(recPrefill.suggestion?.source, "RECURRENCE_RULE");
          assertEquals(recPrefill.suggestion?.recurrenceRuleId, recRule.id);
          assertEquals(recPrefill.suggestion?.suggestedAmountMinor, 12_990);
          assertEquals(recPrefill.suggestion?.dueDate, "2028-02-15");

          // 3b. MÉDIO-02: ANNUAL rule queried outside its cadence month returns NONE / HISTORY_SUGGESTION, not RECURRENCE_SUGGESTION
          const annualSub = await createSub(
            expRoot.id,
            "EXPENSE",
            "IPVA Anual",
          );
          const annualRuleRes = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/recurrences`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                accountNature: "ANNUAL_PERIODIC",
                defaultAmountMinor: 150_000,
                currencyCode: "BRL",
                frequency: "ANNUAL",
                nominalDay: 10,
                startDate: "2028-03-10",
                categoryId: expRoot.id,
                subcategoryId: annualSub.id,
                generateForActiveCycles: false,
              },
            },
          );
          assertEquals(annualRuleRes.status, 201);

          const offMonthPrefill = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/entries/classification-prefill?entryKind=EXPENSE&categoryId=${expRoot.id}&subcategoryId=${annualSub.id}&competenceMonth=2028-05`,
            { token, orgId },
          );
          assertEquals(offMonthPrefill.status, 200);
          assertEquals(
            (offMonthPrefill.json.data as EntryClassificationPrefillResponse)
              .state,
            "NONE",
          );

          const onMonthPrefill = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/entries/classification-prefill?entryKind=EXPENSE&categoryId=${expRoot.id}&subcategoryId=${annualSub.id}&competenceMonth=2028-03`,
            { token, orgId },
          );
          assertEquals(onMonthPrefill.status, 200);
          assertEquals(
            (onMonthPrefill.json.data as EntryClassificationPrefillResponse)
              .state,
            "RECURRENCE_SUGGESTION",
          );

          // 4. Nature mismatch (EXPENSE cat queried with INCOME) returns NONE cleanly
          const mismatchRes = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/entries/classification-prefill?entryKind=INCOME&categoryId=${expRoot.id}&subcategoryId=&competenceMonth=2026-12`,
            { token, orgId },
          );
          assertEquals(mismatchRes.status, 200);
          assertEquals(
            (mismatchRes.json.data as EntryClassificationPrefillResponse).state,
            "NONE",
          );

          // 5. Cross-context category IDOR -> 404 + ANOMALOUS_RESOURCE_ACCESS
          const foreignCatsRes = await callApi(
            app,
            `/api/v1/contexts/${bizCtxId}/categories`,
            { token, orgId },
          );
          const foreignCatId =
            (foreignCatsRes.json.data as CategoryDto[])[0].id;
          const idorPrefill = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/entries/classification-prefill?entryKind=EXPENSE&categoryId=${foreignCatId}&competenceMonth=2026-12`,
            { token, orgId },
          );
          assertEquals(idorPrefill.status, 404);
        },
      );

      // ======================================================================
      // Cenário 7: Pagamento parcial 2x mantendo 1 único lançamento na subcategoria
      // ======================================================================
      await t.step(
        "Pagamento parcial em 2 parcelas no mesmo mês mantém 1 único lançamento na subcategoria",
        async () => {
          const contabRes = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                plannedAmountMinor: 60_000,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: contabilidadeSub.id,
                expectedAccountId: itauAcc.id,
                competenceDate: "2026-12-05",
                dueDate: "2026-12-20",
              },
            },
          );
          assertEquals(contabRes.status, 201);
          const contabEntry = contabRes.json.data as FinancialEntryDto;

          // 1st partial settlement: 30_000
          const partial1 = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: contabilidadeSub.id,
                competenceDate: "2026-12-05",
                dueDate: "2026-12-05",
                matchPendingEntryId: contabEntry.id,
                settlementMode: "PARTIAL",
                immediateSettlement: {
                  accountId: itauAcc.id,
                  paymentMethodId: pixPm.id,
                  settledAmountMinor: 30_000,
                  settlementDate: "2026-12-05",
                },
              },
            },
          );
          assertEquals(partial1.status, 201);
          assertEquals(
            (partial1.json.data as FinancialEntryDto).status,
            "PARTIALLY_SETTLED",
          );
          assertEquals(
            (partial1.json.data as FinancialEntryDto).remainingAmountMinor,
            30_000,
          );

          // Prefill returns OPEN_FORECAST with remaining 30_000
          const midPrefill = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/entries/classification-prefill?entryKind=EXPENSE&categoryId=${expRoot.id}&subcategoryId=${contabilidadeSub.id}&competenceMonth=2026-12`,
            { token, orgId },
          );
          const midDto = midPrefill.json
            .data as EntryClassificationPrefillResponse;
          assertEquals(midDto.state, "OPEN_FORECAST");
          assertEquals(midDto.openPendingEntry?.remainingAmountMinor, 30_000);

          // 2nd settlement closes the single entry
          const partial2 = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: contabilidadeSub.id,
                competenceDate: "2026-12-15",
                dueDate: "2026-12-15",
                matchPendingEntryId: contabEntry.id,
                settlementMode: "FINAL",
                immediateSettlement: {
                  accountId: itauAcc.id,
                  paymentMethodId: pixPm.id,
                  settledAmountMinor: 30_000,
                  settlementDate: "2026-12-15",
                },
              },
            },
          );
          assertEquals(partial2.status, 201);
          assertEquals(
            (partial2.json.data as FinancialEntryDto).status,
            "SETTLED",
          );

          // Confirm still 1 active entry and 2 movements
          const entriesCountRows = await adminDb!.sql<{ cnt: number }[]>`
            SELECT COUNT(*)::int AS cnt FROM financial_entries
            WHERE organization_id = ${orgId}
              AND subcategory_id = ${contabilidadeSub.id}
              AND status <> 'CANCELLED'
          `;
          assertEquals(entriesCountRows[0].cnt, 1);

          const movsCountRows = await adminDb!.sql<{ cnt: number }[]>`
            SELECT COUNT(*)::int AS cnt FROM ledger_movements
            WHERE organization_id = ${orgId}
              AND financial_entry_id = ${contabEntry.id}
          `;
          assertEquals(movsCountRows[0].cnt, 2);
        },
      );

      // ======================================================================
      // Cenário 8: Geral (subcategoryId = null), Outro Mês e Outro Perfil
      // ======================================================================
      await t.step(
        "Categoria raiz Geral permite múltiplos lançamentos e isUnplannedExtra; outro mês/perfil ficam livres",
        async () => {
          for (let i = 1; i <= 3; i++) {
            const geralEntry = await callApi(
              app,
              `/api/v1/contexts/${personalCtxId}/entries`,
              {
                method: "POST",
                token,
                orgId,
                body: {
                  entryKind: "EXPENSE",
                  currencyCode: "BRL",
                  categoryId: expRoot.id,
                  subcategoryId: null,
                  competenceDate: `2026-12-0${i}`,
                  dueDate: `2026-12-0${i}`,
                  ...(i === 3
                    ? {
                      isUnplannedExtra: true,
                      immediateSettlement: {
                        accountId: itauAcc.id,
                        paymentMethodId: pixPm.id,
                        settledAmountMinor: 4_500,
                        settlementDate: `2026-12-0${i}`,
                      },
                    }
                    : { plannedAmountMinor: 5_000 * i }),
                },
              },
            );
            assertEquals(geralEntry.status, 201);
          }

          // Prefill on Geral lists both open forecasts in openPendingCandidates
          const geralPrefill = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/entries/classification-prefill?entryKind=EXPENSE&categoryId=${expRoot.id}&subcategoryId=&competenceMonth=2026-12`,
            { token, orgId },
          );
          const gDto = geralPrefill.json
            .data as EntryClassificationPrefillResponse;
          assertEquals(gDto.state, "OPEN_FORECAST");
          assertEquals(gDto.openPendingCandidates.length, 2);

          // Same subcategory (energiaSub) in 2027-01 succeeds
          const jan2027 = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                plannedAmountMinor: 25_000,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: energiaSub.id,
                competenceDate: "2027-01-05",
                dueDate: "2027-01-18",
              },
            },
          );
          assertEquals(jan2027.status, 201);
        },
      );

      // ======================================================================
      // Cenário 9: Edição colidindo, Recorrência semanal, Regras sobrepostas,
      // Compromissos, Antecipação, Merge & Complemento Pós-Pagamento
      // ======================================================================
      await t.step(
        "PATCH /entries, Recorrência sub-mensal/sobreposta, Compromisso + Antecipação, Merge e Complemento Etapa 8",
        async () => {
          // 1. Create active entry in condominioSub in 2026-12
          const condRes = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                plannedAmountMinor: 45_000,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: condominioSub.id,
                competenceDate: "2026-12-01",
                dueDate: "2026-12-10",
              },
            },
          );
          assertEquals(condRes.status, 201);
          const condId = (condRes.json.data as FinancialEntryDto).id;

          // Another entry in Geral 2026-12 tries to edit subcategoryId -> condominioSub -> 422
          const otherGeral = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                plannedAmountMinor: 10_000,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: null,
                competenceDate: "2026-12-12",
                dueDate: "2026-12-12",
              },
            },
          );
          assertEquals(otherGeral.status, 201);
          const otherId = (otherGeral.json.data as FinancialEntryDto).id;

          const moveCollide = await callApi(app, `/api/v1/entries/${otherId}`, {
            method: "PATCH",
            token,
            orgId,
            body: { subcategoryId: condominioSub.id },
          });
          assertEquals(moveCollide.status, 422);
          assertEquals(
            (moveCollide.json.error as Record<string, string>).code,
            "SUBCATEGORY_MONTHLY_ENTRY_EXISTS",
          );

          // Cancel condId frees the slot!
          const cancelCond = await callApi(
            app,
            `/api/v1/entries/${condId}/cancel`,
            {
              method: "POST",
              token,
              orgId,
              body: { reason: "Lançamento substituído para teste" },
            },
          );
          assertEquals(cancelCond.status, 200);

          const moveSuccess = await callApi(app, `/api/v1/entries/${otherId}`, {
            method: "PATCH",
            token,
            orgId,
            body: { subcategoryId: condominioSub.id },
          });
          assertEquals(moveSuccess.status, 200);

          // 2. Weekly recurrence with subcategory -> 422 SUBCATEGORY_RECURRENCE_CONFLICT
          const weeklySubFail = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/recurrences`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                accountNature: "CONTINUOUS_VARIABLE",
                defaultAmountMinor: 10_000,
                currencyCode: "BRL",
                frequency: "WEEKLY",
                weekday: 1,
                startDate: "2026-12-07",
                categoryId: expRoot.id,
                subcategoryId: aluguelSub.id,
              },
            },
          );
          assertEquals(weeklySubFail.status, 422);
          assertEquals(
            (weeklySubFail.json.error as Record<string, string>).code,
            "SUBCATEGORY_RECURRENCE_CONFLICT",
          );

          // 3. Monthly recurrence on aluguelSub works; 2nd overlapping rule -> 422 SUBCATEGORY_RECURRENCE_CONFLICT
          const recAluguel1 = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/recurrences`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                accountNature: "FIXED_CONTRACT",
                defaultAmountMinor: 180_000,
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 10,
                startDate: "2027-02-10",
                categoryId: expRoot.id,
                subcategoryId: aluguelSub.id,
              },
            },
          );
          assertEquals(recAluguel1.status, 201);

          const recAluguel2 = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/recurrences`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                accountNature: "FIXED_CONTRACT",
                defaultAmountMinor: 190_000,
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 15,
                startDate: "2027-03-15",
                categoryId: expRoot.id,
                subcategoryId: aluguelSub.id,
              },
            },
          );
          assertEquals(recAluguel2.status, 422);
          assertEquals(
            (recAluguel2.json.error as Record<string, string>).code,
            "SUBCATEGORY_RECURRENCE_CONFLICT",
          );

          // 4. Commitment with subcategory: blocks sub-monthly and blocks colliding month;
          //    anticipateInstallments preserves competenceDate when settlement month already occupied
          const subParcel = await createSub(
            expRoot.id,
            "EXPENSE",
            "Parcela Seguro",
          );
          const commBiweeklyFail = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/commitments`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                name: "Seguro Quinzenal",
                commitmentType: "DIRECT_INSTALLMENT",
                direction: "PAYABLE",
                currencyCode: "BRL",
                totalAmountMinor: 40_000,
                installmentsCount: 4,
                frequency: "BIWEEKLY_14D",
                nominalDay: 5,
                startDate: "2027-01-05",
                categoryId: expRoot.id,
                subcategoryId: subParcel.id,
              },
            },
          );
          assertEquals(commBiweeklyFail.status, 422);
          assertEquals(
            (commBiweeklyFail.json.error as Record<string, string>).code,
            "SUBCATEGORY_RECURRENCE_CONFLICT",
          );

          const commOk = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/commitments`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                name: "Seguro Anual",
                commitmentType: "DIRECT_INSTALLMENT",
                direction: "PAYABLE",
                currencyCode: "BRL",
                totalAmountMinor: 30_000,
                installmentsCount: 3,
                frequency: "MONTHLY",
                nominalDay: 10,
                startDate: "2026-12-10",
                expectedAccountId: itauAcc.id,
                categoryId: expRoot.id,
                subcategoryId: subParcel.id,
              },
            },
          );
          assertEquals(commOk.status, 201);
          const commDetail = commOk.json.data as {
            commitment: FinancialCommitmentDto;
            installments: FinancialEntryDto[];
          };
          assertEquals(commDetail.installments.length, 3);

          // Anticipate parcel #2 (2027-01) on 2026-12-15 while 2026-12 already has parcel #1:
          // Must succeed AND keep parcel #2 competenceDate in 2027-01 to preserve subcategory uniqueness!
          const antRes = await callApi(
            app,
            `/api/v1/commitments/${commDetail.commitment.id}/anticipate-installments`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                installmentEntryIds: [commDetail.installments[1].id],
                accountId: itauAcc.id,
                paymentMethodId: pixPm.id,
                settlementDate: "2026-12-15",
                discountReason: "Adiantamento",
              },
            },
          );
          assertEquals(antRes.status, 200);
          const antDetail = antRes.json.data as {
            installments: FinancialEntryDto[];
          };
          const inst2 = antDetail.installments.find(
            (i) => i.id === commDetail.installments[1].id,
          )!;
          assertEquals(inst2.status, "SETTLED");
          assertEquals(inst2.competenceDate.slice(0, 7), "2027-01");

          // 5. Merge between two subcategories sharing an active month -> 422 SUBCATEGORY_MONTHLY_ENTRY_EXISTS
          const mergeCollide = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/categories/${condominioSub.id}/merge`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                targetCategoryId: energiaSub.id,
                afterMergeAction: "ARCHIVE",
              },
            },
          );
          assertEquals(mergeCollide.status, 422);
          assertEquals(
            (mergeCollide.json.error as Record<string, string>).code,
            "SUBCATEGORY_MONTHLY_ENTRY_EXISTS",
          );

          // 6. Stage 8 RevenueIndexation post-payment complement allocates to subcategoryId = null when month occupied
          const subBonus = await createSub(
            expRoot.id,
            "EXPENSE",
            "Bônus Indexado",
          );
          const salEntry = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "INCOME",
                plannedAmountMinor: 100_000,
                currencyCode: "BRL",
                categoryId: incRoot.id,
                subcategoryId: salarioSub.id,
                competenceDate: "2026-12-01",
                dueDate: "2026-12-05",
              },
            },
          );
          assertEquals(salEntry.status, 201);
          const salId = (salEntry.json.data as FinancialEntryDto).id;

          const idxExp = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/entries`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                entryKind: "EXPENSE",
                amountMode: "PERCENTAGE_OF_REVENUE",
                indexation: {
                  percentageBps: 1000, // 10%
                  targetType: "ENTRY",
                  baseEntryId: salId,
                },
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: subBonus.id,
                competenceDate: "2026-12-01",
                dueDate: "2026-12-10",
                immediateSettlement: {
                  accountId: itauAcc.id,
                  paymentMethodId: pixPm.id,
                  settledAmountMinor: 10_000,
                  settlementDate: "2026-12-10",
                },
              },
            },
          );
          assertEquals(idxExp.status, 201);

          // Settle salary higher -> generates divergence
          const settleSalHigher = await callApi(
            app,
            `/api/v1/entries/${salId}/settle`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                accountId: itauAcc.id,
                paymentMethodId: pixPm.id,
                amountMinor: 150_000,
                settlementDate: "2026-12-05",
                mode: "FINAL",
              },
            },
          );
          assertEquals(settleSalHigher.status, 200);

          const divsRes = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/indexed-expenses/divergences?status=OPEN`,
            { token, orgId },
          );
          assertEquals(divsRes.status, 200);
          const divs = divsRes.json.data as Array<{ id: string }>;
          assert(divs.length >= 1);

          const compRes = await callApi(
            app,
            `/api/v1/indexed-expenses/divergences/${
              divs[0].id
            }/create-complement`,
            {
              method: "POST",
              token,
              orgId,
              body: {},
            },
          );
          assertEquals(compRes.status, 201);
          const compData = compRes.json.data as {
            complementaryEntry: FinancialEntryDto;
          };
          // Since subBonus 2026-12 is occupied by idxExp, complement falls back cleanly to subcategoryId = null!
          assertEquals(compData.complementaryEntry.categoryId, expRoot.id);
          assertEquals(compData.complementaryEntry.subcategoryId, null);
        },
      );

      // ======================================================================
      // Cenário 10: Concorrência Atômica (Promise.all) & Dados Históricos Legados
      // ======================================================================
      await t.step(
        "Concorrência atômica via Promise.all e preservação de dados históricos legados",
        async () => {
          const payload = {
            entryKind: "EXPENSE",
            plannedAmountMinor: 89_000,
            currencyCode: "BRL",
            categoryId: expRoot.id,
            subcategoryId: saudeSub.id,
            competenceDate: "2026-12-15",
            dueDate: "2026-12-20",
          };

          const [r1, r2] = await Promise.all([
            callApi(app, `/api/v1/contexts/${personalCtxId}/entries`, {
              method: "POST",
              token,
              orgId,
              body: payload,
            }),
            callApi(app, `/api/v1/contexts/${personalCtxId}/entries`, {
              method: "POST",
              token,
              orgId,
              body: payload,
            }),
          ]);

          const statuses = [r1.status, r2.status].sort((a, b) => a - b);
          assertEquals(statuses, [201, 422]);
          const failed = r1.status === 422 ? r1 : r2;
          assertEquals(
            (failed.json.error as Record<string, string>).code,
            "SUBCATEGORY_MONTHLY_ENTRY_EXISTS",
          );
          // BAIXO-01: reason is short humanized PT-BR without UUID/JSON
          const errDetails = (failed.json.error as {
            details?: Array<{ reason: string }>;
          }).details;
          assertEquals(
            errDetails?.[0]?.reason,
            "Subcategoria já possui lançamento ativo neste mês.",
          );

          // MÉDIO-03: Simulation promotion ADD_RECURRENCE colliding with existing ACTIVE rule on subcategory -> 422 SUBCATEGORY_RECURRENCE_CONFLICT
          const simRes = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/simulations`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                baseAnnualCycleId: cyc2027Id,
                name: "Simulação Conflito Subcategoria",
              },
            },
          );
          assertEquals(simRes.status, 201);
          const simId = (simRes.json.data as { id: string }).id;

          const simAdjRes = await callApi(
            app,
            `/api/v1/simulations/${simId}/adjustments`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                adjustmentType: "ADD_RECURRENCE",
                label: "Aluguel Paralelo",
                entryKind: "EXPENSE",
                targetCategoryId: aluguelSub.id,
                amountMinor: 150_000,
                currencyCode: "BRL",
                startYearMonth: "2027-04",
              },
            },
          );
          assertEquals(simAdjRes.status, 201);

          const simPromoteFail = await callApi(
            app,
            `/api/v1/simulations/${simId}/promote`,
            {
              method: "POST",
              token,
              orgId,
              body: { confirm: true },
            },
          );
          assertEquals(simPromoteFail.status, 422);
          assertEquals(
            (simPromoteFail.json.error as Record<string, string>).code,
            "SUBCATEGORY_RECURRENCE_CONFLICT",
          );

          // MÉDIO-01: Demoting root category with 2 active entries in same month -> 422 SUBCATEGORY_MONTHLY_ENTRY_EXISTS
          const rootWithDupRes = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/categories`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                name: "Eventos Gerais",
                nature: "EXPENSE",
                dreClassification: "OPERATIONAL_VARIABLE",
              },
            },
          );
          assertEquals(rootWithDupRes.status, 201);
          const rootWithDupId = (rootWithDupRes.json.data as CategoryDto).id;
          for (const d of ["2026-12-03", "2026-12-09"]) {
            const ev = await callApi(
              app,
              `/api/v1/contexts/${personalCtxId}/entries`,
              {
                method: "POST",
                token,
                orgId,
                body: {
                  entryKind: "EXPENSE",
                  plannedAmountMinor: 5_000,
                  currencyCode: "BRL",
                  categoryId: rootWithDupId,
                  competenceDate: d,
                  dueDate: d,
                },
              },
            );
            assertEquals(ev.status, 201);
          }

          const demoteFail = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/categories/${rootWithDupId}/reparent`,
            {
              method: "POST",
              token,
              orgId,
              body: { targetParentId: expRoot.id },
            },
          );
          assertEquals(demoteFail.status, 422);
          assertEquals(
            (demoteFail.json.error as Record<string, string>).code,
            "SUBCATEGORY_MONTHLY_ENTRY_EXISTS",
          );

          // MÉDIO-01: Merging two subcategories with overlapping ACTIVE rules (even without generated entries) -> 422 SUBCATEGORY_RECURRENCE_CONFLICT
          const subRuleA = await createSub(
            expRoot.id,
            "EXPENSE",
            "Regra Sub A",
          );
          const subRuleB = await createSub(
            expRoot.id,
            "EXPENSE",
            "Regra Sub B",
          );
          for (const sub of [subRuleA, subRuleB]) {
            const rr = await callApi(
              app,
              `/api/v1/contexts/${personalCtxId}/recurrences`,
              {
                method: "POST",
                token,
                orgId,
                body: {
                  entryKind: "EXPENSE",
                  accountNature: "FIXED_CONTRACT",
                  defaultAmountMinor: 10_000,
                  currencyCode: "BRL",
                  frequency: "MONTHLY",
                  nominalDay: 10,
                  startDate: "2029-01-10",
                  categoryId: expRoot.id,
                  subcategoryId: sub.id,
                  generateForActiveCycles: false,
                },
              },
            );
            assertEquals(rr.status, 201);
          }
          const mergeRuleConflict = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/categories/${subRuleA.id}/merge`,
            {
              method: "POST",
              token,
              orgId,
              body: {
                targetCategoryId: subRuleB.id,
                afterMergeAction: "ARCHIVE",
              },
            },
          );
          assertEquals(mergeRuleConflict.status, 422);
          assertEquals(
            (mergeRuleConflict.json.error as Record<string, string>).code,
            "SUBCATEGORY_RECURRENCE_CONFLICT",
          );

          // Legacy data preservation check: insert 2 historical rows in 2024-05 directly
          const regUserRows = await adminDb!.sql<{ id: string }[]>`
            SELECT id FROM users WHERE email = 'ana014@test.local' LIMIT 1
          `;
          const userId = regUserRows[0].id;
          const legacyId1 = "01900000-0000-7000-8000-000000000001";
          const legacyId2 = "01900000-0000-7000-8000-000000000002";
          await adminDb!.sql`
            INSERT INTO financial_entries (
              id, organization_id, context_id, entry_kind, origin_type,
              description, currency_code, planned_amount_minor, settled_amount_minor,
              category_id, subcategory_id, competence_date, due_date, status,
              dre_eligible, created_by_user_id
            ) VALUES
            (
              ${legacyId1}, ${orgId}, ${personalCtxId}, 'EXPENSE', 'MANUAL',
              'Legado Saúde 1', 'BRL', 10000, 10000,
              ${expRoot.id}, ${saudeSub.id}, '2024-05-05', '2024-05-05', 'SETTLED',
              true, ${userId}
            ),
            (
              ${legacyId2}, ${orgId}, ${personalCtxId}, 'EXPENSE', 'MANUAL',
              'Legado Saúde 2', 'BRL', 20000, 20000,
              ${expRoot.id}, ${saudeSub.id}, '2024-05-15', '2024-05-15', 'SETTLED',
              true, ${userId}
            )
          `;

          const listLegacy = await callApi(
            app,
            `/api/v1/contexts/${personalCtxId}/entries?subcategoryId=${saudeSub.id}&from=2024-05-01&to=2024-05-31&dateField=competence`,
            { token, orgId },
          );
          assertEquals(listLegacy.status, 200);
          assertEquals(
            (listLegacy.json.data as FinancialEntryDto[]).length,
            2,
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

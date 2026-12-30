import type {
  AnnualCycleDetailDto,
  AnnualCycleDto,
  CategoryDto,
  ConsolidatedContextsSummaryDto,
  ContextFourBalancesSummaryDto,
  DreReportDto,
  EntryClassificationPrefillResponse,
  ExecutiveDashboardDto,
  FinancialAccountDto,
  FinancialCommitmentDto,
  FinancialEntryDto,
  FinancialWarning,
  IgnoredEntriesSummaryDto,
  PlannedVsActualRowDto,
  ProjectedCashFlowDto,
  ReconcileRecurrencesResponse,
  RecurrenceDetailDto,
  RecurrenceRuleDto,
  SimulationComparisonDto,
  WhatIfSimulationDto,
} from "@finance/contracts";
import { CivilDate } from "@finance/money";
import { assert, assertEquals, assertExists, assertRejects } from "@std/assert";
import type { Hono } from "hono";
import { createApp } from "../src/app.ts";
import { runRecurrenceReconciliationCli } from "../src/cli/reconcile-recurrences.ts";
import { loadConfig } from "../src/config/env.ts";
import {
  computeEffectiveEntryStatus,
  computeEntrySettlementTransition,
} from "../src/modules/ledger/domain/balance-calculator.ts";
import {
  buildNextCycleSuggestions,
  type CycleEntryInput,
} from "../src/modules/planning/domain/cycle-suggestion-engine.ts";
import {
  buildMonthlyProjections,
  type ProjectionEntryRecord,
} from "../src/modules/planning/domain/projection-engine.ts";
import { shouldSkipSlotDueToIgnoredOccurrence } from "../src/modules/planning/domain/recurrence-calculator.ts";
import { resolveRevenueEntryBaseContributionMinor } from "../src/modules/planning/domain/revenue-indexation-engine.ts";
import { computeEffectiveEntryDreAmount } from "../src/modules/reporting/domain/dre-engine.ts";
import { serializeEntriesToCsv } from "../src/modules/reporting/domain/export-csv-builder.ts";
import { computeFourBalances } from "../src/modules/reserves/domain/four-balances-calculator.ts";
import {
  createDbConnection,
  type DbConnection,
} from "../src/shared/db/client.ts";
import { FixedClock } from "../src/shared/domain/clock.ts";
import { runMigrations } from "../src/shared/db/migrate.ts";
import { DomainInvariantError } from "../src/shared/domain/errors.ts";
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

// =============================================================================
// 1. Domain Unit Tests (Pure Functions)
// =============================================================================

Deno.test("TASK-017 domain: IGNORED status never turns OVERDUE, contributes 0n in DRE/Indexation/Projections/Cycles/CSV", () => {
  // Effective status stays IGNORED even if dueDate is in the past
  assertEquals(
    computeEffectiveEntryStatus("IGNORED", "2020-01-01", "2026-12-24"),
    "IGNORED",
  );

  // Settlement transition rejects IGNORED with human message
  let settlementErr: unknown = null;
  try {
    computeEntrySettlementTransition({
      currentStatus: "IGNORED",
      plannedAmountMinor: 10000n,
      currentSettledAmountMinor: 0n,
      settlementAmountMinor: 10000n,
      mode: "FINAL",
    });
  } catch (err) {
    settlementErr = err;
  }
  assert(settlementErr instanceof DomainInvariantError);
  assertEquals(settlementErr.code, "IMMUTABLE_SETTLED_ENTRY");
  assert(settlementErr.message.includes("ignorada"));

  // Four balances excludes IGNORED (caller filters status, domain calculator preserves exact sum)
  const fourBal = computeFourBalances({
    accounts: [{
      accountId: "a1",
      balanceInViewCurrencyMinor: 100000n,
      isLiquid: true,
    }],
    reserves: [],
    expenses: [],
    horizonEndDate: "2026-12-31",
    asOfDate: "2026-12-24",
  });
  assertEquals(fourBal.committedBalanceMinor, 0n);
  assertEquals(fourBal.freeBalanceMinor, 100000n);

  // DRE returns null for IGNORED in both modes
  assertEquals(
    computeEffectiveEntryDreAmount({
      status: "IGNORED",
      dreEligible: true,
      plannedAmountMinor: 25000n,
      settledAmountMinor: 0n,
      convertedPlannedAmountMinor: 25000n,
      convertedSettledAmountMinor: 0n,
    }, "EFFECTIVE_COMPETENCE"),
    null,
  );
  assertEquals(
    computeEffectiveEntryDreAmount({
      status: "IGNORED",
      dreEligible: true,
      plannedAmountMinor: 25000n,
      settledAmountMinor: 0n,
      convertedPlannedAmountMinor: 25000n,
      convertedSettledAmountMinor: 0n,
    }, "SETTLED_ONLY"),
    null,
  );

  // Revenue indexation base contribution = 0n for IGNORED
  assertEquals(
    resolveRevenueEntryBaseContributionMinor({
      entryKind: "INCOME",
      status: "IGNORED",
      plannedAmountMinor: 100000n,
      settledAmountMinor: 0n,
    }),
    0n,
  );

  // Projection engine ignores IGNORED
  const entriesForProj: ProjectionEntryRecord[] = [
    {
      entryId: "e1",
      entryKind: "EXPENSE",
      originType: "MANUAL",
      status: "IGNORED",
      dreEligible: true,
      categoryId: "cat1",
      subcategoryId: null,
      recurrenceRuleId: null,
      commitmentId: null,
      competenceDate: "2026-12-10",
      plannedAmountMinor: 50000n,
      settledAmountMinor: 0n,
      amountMode: "FIXED",
      indexPercentageBps: null,
      indexTargetType: null,
      indexBaseEntryId: null,
      indexBaseRecurrenceRuleId: null,
      indexBaseCategoryId: null,
      indexBaseSubcategoryId: null,
    },
  ];
  const proj = buildMonthlyProjections({
    fromYearMonth: "2026-12",
    toYearMonth: "2026-12",
    openingBalanceMinor: 100000n,
    entries: entriesForProj,
    plannedReserves: [],
  });
  assertEquals(proj[0].plannedExpenseMinor, 0);
  assertEquals(proj[0].committedExpenseMinor, 0);

  // Cycle suggestion engine ignores IGNORED
  const closingEntries: CycleEntryInput[] = [
    {
      entryKind: "EXPENSE",
      status: "IGNORED",
      categoryId: "cat1",
      recurrenceRuleId: "r1",
      commitmentId: null,
      competenceDate: "2026-04-10",
      dueDate: "2026-04-10",
      plannedAmountMinor: 80000n,
      settledAmountMinor: 0n,
    },
  ];
  const suggestions = buildNextCycleSuggestions({
    closingYear: 2026,
    nextYear: 2027,
    closingYearEntries: closingEntries,
    rules: [{
      id: "r1",
      entryKind: "EXPENSE",
      categoryId: "cat1",
      subcategoryId: "sub1",
      description: "Academia",
      accountNature: "FIXED_CONTRACT",
      defaultAmountMinor: 80000n,
      currencyCode: "BRL",
      updatedAfterLastSettlement: false,
      amountMode: "FIXED",
      indexPercentageBps: null,
      indexTargetType: null,
      indexBaseRecurrenceRuleId: null,
      indexBaseCategoryId: null,
      indexBaseSubcategoryId: null,
      calendarSpec: {
        frequency: "MONTHLY",
        nominalDay: 10,
        startDate: CivilDate.parse("2026-01-10"),
        endDate: null,
        shortMonthPolicy: "LAST_CALENDAR_DAY",
        weekendPolicy: "KEEP",
      },
    }],
    commitments: [],
    includeReserveSuggestions: false,
  });
  assertEquals(suggestions[0].previousCycleProjectedMinor, 0n);

  // CSV export renders human label for IGNORED
  const csv = serializeEntriesToCsv({
    organizationName: "Org Teste",
    contextName: "Pessoal",
    generatedAtIso: "2026-12-24T12:00:00.000Z",
    entries: [{
      id: "01937b50-1111-7000-8000-000000000001",
      organizationId: "01937b50-1111-7000-8000-000000000002",
      contextId: "01937b50-1111-7000-8000-000000000003",
      entryKind: "EXPENSE",
      originType: "MANUAL",
      description: "Assinatura",
      notes: null,
      currencyCode: "BRL",
      plannedAmountMinor: 5000,
      settledAmountMinor: 0,
      remainingAmountMinor: 5000,
      categoryId: "01937b50-1111-7000-8000-000000000004",
      categoryName: "Lazer",
      subcategoryId: null,
      subcategoryName: null,
      expectedAccountId: null,
      competenceDate: "2026-12-01",
      dueDate: "2026-12-10",
      lastSettlementDate: null,
      status: "IGNORED",
      effectiveStatus: "IGNORED",
      dreEligible: true,
      recurrenceRuleId: null,
      commitmentId: null,
      commitmentInstallmentNo: null,
      amountMode: "FIXED",
      indexation: null,
      createdByUserId: "01937b50-1111-7000-8000-000000000005",
      cancelledAt: null,
      cancellationReason: null,
      createdAt: "2026-12-01T10:00:00.000Z",
      updatedAt: "2026-12-10T10:00:00.000Z",
    }],
  });
  assert(csv.includes("Ignorada (não ocorreu)"));
});

Deno.test("TASK-017 domain: shouldSkipSlotDueToIgnoredOccurrence covers MONTHLY, SEMI_MONTHLY, and sub-monthly frequencies", () => {
  // MONTHLY: ignoring 2026-04-10 skips 2026-04-15 after calendar change, but allows 2026-05-15
  assertEquals(
    shouldSkipSlotDueToIgnoredOccurrence({
      frequency: "MONTHLY",
      slot: {
        occurrenceKey: "2026-04-15",
        competenceDate: "2026-04-01",
        dueDate: "2026-04-15",
      },
      ignoredOccurrences: [{
        occurrenceKey: "2026-04-10",
        competenceDate: "2026-04-01",
        dueDate: "2026-04-10",
      }],
    }),
    true,
  );
  assertEquals(
    shouldSkipSlotDueToIgnoredOccurrence({
      frequency: "MONTHLY",
      slot: {
        occurrenceKey: "2026-05-15",
        competenceDate: "2026-05-01",
        dueDate: "2026-05-15",
      },
      ignoredOccurrences: [{
        occurrenceKey: "2026-04-10",
        competenceDate: "2026-04-01",
        dueDate: "2026-04-10",
      }],
    }),
    false,
  );

  // SEMI_MONTHLY: 1st fortnight vs 2nd fortnight
  assertEquals(
    shouldSkipSlotDueToIgnoredOccurrence({
      frequency: "SEMI_MONTHLY",
      slot: {
        occurrenceKey: "2026-04-1",
        competenceDate: "2026-04-01",
        dueDate: "2026-04-12",
      },
      ignoredOccurrences: [{
        occurrenceKey: "2026-04-1",
        competenceDate: "2026-04-01",
        dueDate: "2026-04-05",
      }],
    }),
    true,
  );
  assertEquals(
    shouldSkipSlotDueToIgnoredOccurrence({
      frequency: "SEMI_MONTHLY",
      slot: {
        occurrenceKey: "2026-04-2",
        competenceDate: "2026-04-01",
        dueDate: "2026-04-20",
      },
      ignoredOccurrences: [{
        occurrenceKey: "2026-04-1",
        competenceDate: "2026-04-01",
        dueDate: "2026-04-05",
      }],
    }),
    false,
  );

  // WEEKLY: exact occurrenceKey only
  assertEquals(
    shouldSkipSlotDueToIgnoredOccurrence({
      frequency: "WEEKLY",
      slot: {
        occurrenceKey: "2026-04-06",
        competenceDate: "2026-04-06",
        dueDate: "2026-04-06",
      },
      ignoredOccurrences: [{
        occurrenceKey: "2026-04-06",
        competenceDate: "2026-04-06",
        dueDate: "2026-04-06",
      }],
    }),
    true,
  );
  assertEquals(
    shouldSkipSlotDueToIgnoredOccurrence({
      frequency: "WEEKLY",
      slot: {
        occurrenceKey: "2026-04-13",
        competenceDate: "2026-04-13",
        dueDate: "2026-04-13",
      },
      ignoredOccurrences: [{
        occurrenceKey: "2026-04-06",
        competenceDate: "2026-04-06",
        dueDate: "2026-04-06",
      }],
    }),
    false,
  );
});

// =============================================================================
// 2. E2E Integration Tests (PostgreSQL Real + RLS + Migration 0012 + HTTP API)
// =============================================================================

Deno.test({
  name:
    "TASK-017 E2E Backend Integration: Migration 0012, Ignore/Restore, RBAC, Recurrences, Uniqueness, Reports & Indexation",
  sanitizeOps: false,
  sanitizeResources: false,
  async fn(t) {
    const pg = await startEphemeralPostgres();
    const storageDir = await Deno.makeTempDir({ prefix: "cf_task017_test_" });

    let appDb: DbConnection | undefined;
    let adminDb: DbConnection | undefined;

    try {
      const config = loadConfig({
        APP_ENV: "test",
        DATABASE_URL: pg.appUrl,
        ADMIN_DATABASE_URL: pg.adminUrl,
        JWT_SECRET: "task017-integration-secret-key-32chars!",
        CORS_ORIGIN: "http://localhost:5173",
        COOKIE_SECURE: "false",
        STORAGE_DIR: storageDir,
      });

      appDb = createDbConnection(pg.appUrl, { max: 10 });
      adminDb = createDbConnection(pg.adminUrl, { max: 2 });

      const clock = new FixedClock("2026-12-24T12:00:00Z");
      const { app } = createApp({ db: appDb, config, clock });

      // Setup Org A (Owner)
      const regA = await callApi(app, "/api/v1/auth/register", {
        method: "POST",
        body: {
          fullName: "Carlos Gestor",
          email: "carlos017@alfa.test",
          password: "StrongPassword!123",
          organizationName: "Org Alfa 017",
          baseCurrencyCode: "BRL",
        },
      });
      assertEquals(regA.status, 201);
      const regAData = regA.json.data as Record<string, unknown>;
      const ownerToken = regAData.accessToken as string;
      const ownerUserId = (regAData.user as Record<string, string>).id;
      const orgId = (regAData.activeOrganization as Record<string, string>).id;

      const ctxRes = await callApi(app, "/api/v1/contexts", {
        token: ownerToken,
        orgId,
      });
      assertEquals(ctxRes.status, 200);
      const ctxId = (ctxRes.json.data as Array<{ id: string }>)[0].id;

      // Setup Org B (Tenant isolation check)
      const regB = await callApi(app, "/api/v1/auth/register", {
        method: "POST",
        body: {
          fullName: "Outro Tenant",
          email: "outro017@beta.test",
          password: "StrongPassword!123",
          organizationName: "Org Beta 017",
          baseCurrencyCode: "BRL",
        },
      });
      assertEquals(regB.status, 201);
      const regBData = regB.json.data as Record<string, unknown>;
      const otherToken = regBData.accessToken as string;
      const otherOrgId =
        (regBData.activeOrganization as Record<string, string>).id;

      // Create BRL and USD accounts
      const accBrlRes = await callApi(
        app,
        `/api/v1/contexts/${ctxId}/accounts`,
        {
          method: "POST",
          token: ownerToken,
          orgId,
          body: {
            name: "Conta Corrente BRL",
            accountType: "CHECKING",
            currencyCode: "BRL",
            initialBalanceMinor: 500_000,
            initialBalanceDate: "2026-01-01",
            isLiquid: true,
          },
        },
      );
      assertEquals(accBrlRes.status, 201);
      const brlAccount = accBrlRes.json.data as FinancialAccountDto;

      const accUsdRes = await callApi(
        app,
        `/api/v1/contexts/${ctxId}/accounts`,
        {
          method: "POST",
          token: ownerToken,
          orgId,
          body: {
            name: "Conta USD",
            accountType: "CHECKING",
            currencyCode: "USD",
            initialBalanceMinor: 100_000,
            initialBalanceDate: "2026-01-01",
            isLiquid: true,
          },
        },
      );
      assertEquals(accUsdRes.status, 201);
      const usdAccount = accUsdRes.json.data as FinancialAccountDto;

      // Ensure USD->BRL exchange rate exists for 2026-12
      const fxRes = await callApi(app, "/api/v1/exchange-rates/custom", {
        method: "POST",
        token: ownerToken,
        orgId,
        body: {
          baseCurrencyCode: "USD",
          quoteCurrencyCode: "BRL",
          rateDate: "2026-12-01",
          rate: "5.00000000",
        },
      });
      assertEquals(fxRes.status, 201);

      // Categories & Subcategories
      const catListRes = await callApi(
        app,
        `/api/v1/contexts/${ctxId}/categories`,
        { token: ownerToken, orgId },
      );
      assertEquals(catListRes.status, 200);
      const rootCats = catListRes.json.data as CategoryDto[];
      const expRoot = rootCats.find((c) =>
        c.nature === "EXPENSE" && c.systemCode === null
      )!;
      const incRoot = rootCats.find((c) =>
        c.nature === "INCOME" && c.systemCode === null
      )!;

      // Helper to create subcategory
      const createSubcat = async (
        name: string,
        nature: "INCOME" | "EXPENSE",
        parentId: string,
        allowMultipleMonthlyEntries = false,
      ): Promise<CategoryDto> => {
        const res = await callApi(
          app,
          `/api/v1/contexts/${ctxId}/categories`,
          {
            method: "POST",
            token: ownerToken,
            orgId,
            body: {
              name,
              nature,
              parentId,
              allowMultipleMonthlyEntries,
            },
          },
        );
        assertEquals(res.status, 201);
        return res.json.data as CategoryDto;
      };

      const subAssinatura = await createSubcat(
        "Assinatura Unica",
        "EXPENSE",
        expRoot.id,
        false,
      );
      const subConsultoria = await createSubcat(
        "Consultoria Avulsa",
        "INCOME",
        incRoot.id,
        false,
      );
      const subMulti = await createSubcat(
        "Despesas Eventuais",
        "EXPENSE",
        expRoot.id,
        true,
      );

      // Cost Center
      const ccRes = await callApi(
        app,
        `/api/v1/contexts/${ctxId}/cost-centers`,
        {
          method: "POST",
          token: ownerToken,
          orgId,
          body: { name: "Operações 017" },
        },
      );
      assertEquals(ccRes.status, 201);
      const costCenterId = (ccRes.json.data as { id: string }).id;

      // -----------------------------------------------------------------------
      // Step 1: Migration 0012 invariants (35 RLS tables, 5 indices, constraints)
      // -----------------------------------------------------------------------
      await t.step(
        "Migration 0012 preserves 35 RLS tables, recreates 5 partial indices, keeps entries_rec_idemp_uq, enforces consistency CHECK",
        async () => {
          const rlsCountRows = await adminDb!.sql<{ cnt: number }[]>`
            SELECT COUNT(*)::int AS cnt
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public'
              AND c.relkind = 'r'
              AND c.relrowsecurity = true
              AND c.relforcerowsecurity = true
          `;
          assertEquals(rlsCountRows[0].cnt, 35);

          const indexRows = await adminDb!.sql<
            Array<{ indexname: string; indexdef: string }>
          >`
            SELECT indexname, indexdef
            FROM pg_indexes
            WHERE schemaname = 'public'
              AND tablename = 'financial_entries'
          `;
          const byName = new Map(
            indexRows.map((r) => [r.indexname, r.indexdef]),
          );
          for (
            const partialIdx of [
              "entries_ctx_cost_comp_idx",
              "entries_idx_base_entry_idx",
              "entries_idx_base_rule_comp_idx",
              "entries_idx_base_cat_comp_idx",
              "entries_subcat_month_lookup_idx",
            ]
          ) {
            const def = byName.get(partialIdx) ?? "";
            assert(
              def.includes("CANCELLED") && def.includes("IGNORED"),
              `Expected ${partialIdx} to exclude CANCELLED and IGNORED, got: ${def}`,
            );
          }

          const recIdempDef = byName.get("entries_rec_idemp_uq") ?? "";
          assert(!recIdempDef.includes("CANCELLED"));
          assert(!recIdempDef.includes("IGNORED"));
          assert(byName.has("entries_ctx_rec_ignored_idx"));

          // Consistency constraint rejects invalid IGNORED row
          let chkFailed = false;
          try {
            await adminDb!.sql`
              INSERT INTO financial_entries (
                id, organization_id, context_id, entry_kind, origin_type,
                description, currency_code, planned_amount_minor, settled_amount_minor,
                category_id, competence_date, due_date, status, created_by_user_id
              ) VALUES (
                gen_random_uuid(), ${orgId}::uuid, ${ctxId}::uuid, 'EXPENSE', 'MANUAL',
                'Invalid Ignored Row', 'BRL', 1000, 0,
                ${expRoot.id}::uuid, '2026-12-01', '2026-12-10', 'IGNORED', ${ownerUserId}::uuid
              )
            `;
          } catch {
            chkFailed = true;
          }
          assert(
            chkFailed,
            "Expected financial_entries_ignored_consistency_chk to reject incomplete IGNORED row",
          );
        },
      );

      // -----------------------------------------------------------------------
      // Migration recovery uses only this test's isolated PostgreSQL cluster.
      await t.step(
        "Migration 0013 rejects NULL, rolls back on invalid legacy data, recovers and reruns safely",
        async () => {
          assert(
            pg.tempDir.length > 0,
            "Migration recovery requires an ephemeral cluster; unset TEST_ADMIN_DATABASE_URL",
          );
          const migration = "0013_task017_ignored_previous_status_required.sql";
          const previousMigration = await Deno.readTextFile(
            new URL(
              "../drizzle/0012_task017_ignored_entry_status.sql",
              import.meta.url,
            ),
          );
          const previousCheck = previousMigration.slice(
            previousMigration.indexOf(
              "ADD CONSTRAINT financial_entries_ignored_consistency_chk",
            ),
            previousMigration.indexOf("-- 3."),
          );
          const getCheck = async () => {
            const rows = await adminDb!.sql<{ definition: string }[]>`
              SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
              WHERE conrelid = 'financial_entries'::regclass
                AND conname = 'financial_entries_ignored_consistency_chk'
            `;
            return rows[0].definition;
          };
          const fixedCheck = await getCheck();

          // Reproduce an already-deployed 0012, preserving its exact old CHECK.
          await adminDb!.sql.begin(async (tx) => {
            await tx`ALTER TABLE financial_entries DROP CONSTRAINT financial_entries_ignored_consistency_chk`;
            await tx.unsafe(`ALTER TABLE financial_entries ${previousCheck}`);
            await tx`DELETE FROM schema_migrations WHERE filename = ${migration}`;
          });
          const legacyCheck = await getCheck();
          const fixtureId = crypto.randomUUID();
          await adminDb!.sql`
            INSERT INTO financial_entries (
              id, organization_id, context_id, entry_kind, origin_type,
              description, currency_code, planned_amount_minor, settled_amount_minor,
              category_id, competence_date, due_date, status, created_by_user_id,
              ignored_at, ignored_by_user_id, status_before_ignore
            ) VALUES (
              ${fixtureId}::uuid, ${orgId}::uuid, ${ctxId}::uuid, 'EXPENSE', 'MANUAL',
              'Synthetic migration recovery fixture', 'BRL', 1000, 0,
              ${expRoot.id}::uuid, '2026-12-01', '2026-12-10', 'IGNORED', ${ownerUserId}::uuid,
              now(), ${ownerUserId}::uuid, NULL
            )
          `;

          const failure = await assertRejects(() => runMigrations(pg.adminUrl));
          assertEquals((failure as { code?: string }).code, "23514");
          assertEquals(
            (failure as { constraint_name?: string }).constraint_name,
            "financial_entries_ignored_consistency_chk",
          );
          assertEquals(
            await getCheck(),
            legacyCheck,
            "Failed DDL must roll back",
          );
          const failedVersions = await adminDb!.sql`
            SELECT filename FROM schema_migrations WHERE filename = ${migration}
          `;
          assertEquals(failedVersions.length, 0);
          const preserved = await adminDb!.sql`
            SELECT status, status_before_ignore FROM financial_entries WHERE id = ${fixtureId}::uuid
          `;
          assertEquals(preserved[0].status, "IGNORED");
          assertEquals(preserved[0].status_before_ignore, null);

          // The fixture's known prior state is PENDING. Production requires
          // evidence and an approved repair; never guess the historical status.
          await adminDb!.sql`
            UPDATE financial_entries SET status_before_ignore = 'PENDING'
            WHERE id = ${fixtureId}::uuid
          `;
          assertEquals(await runMigrations(pg.adminUrl), [migration]);
          assertEquals(await getCheck(), fixedCheck);
          assertEquals(await runMigrations(pg.adminUrl), []);

          for (const previousStatus of [null, "SETTLED"]) {
            const error = await assertRejects(async () => {
              await adminDb!.sql`
                UPDATE financial_entries SET status_before_ignore = ${previousStatus}
                WHERE id = ${fixtureId}::uuid
              `;
            });
            assertEquals((error as { code?: string }).code, "23514");
            assertEquals(
              (error as { constraint_name?: string }).constraint_name,
              "financial_entries_ignored_consistency_chk",
            );
          }
          for (const previousStatus of ["PLANNED", "PENDING"]) {
            await adminDb!.sql`
              UPDATE financial_entries SET status_before_ignore = ${previousStatus}
              WHERE id = ${fixtureId}::uuid
            `;
          }
          await adminDb!.sql`
            UPDATE financial_entries SET status = 'PENDING', status_before_ignore = NULL,
              ignored_at = NULL, ignored_by_user_id = NULL, ignored_reason = NULL
            WHERE id = ${fixtureId}::uuid
          `;
          await adminDb!
            .sql`DELETE FROM financial_entries WHERE id = ${fixtureId}::uuid`;
        },
      );

      // Step 2: RBAC (OPERATOR allowed ignore/restore, denied cancel/delete; VIEWER denied; Backfill idempotent)
      // -----------------------------------------------------------------------
      let operatorToken = "";
      let viewerToken = "";

      await t.step(
        "RBAC: OPERATOR can ignore/restore in open cycle (denied cancel/delete/closed); VIEWER denied; SQL backfill idempotent",
        async () => {
          // Invite OPERATOR with default template (includes entry:ignore)
          const invOp = await callApi(
            app,
            "/api/v1/organizations/current/invitations",
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                email: "operador017@alfa.test",
                role: "OPERATOR",
                contextGrants: [
                  {
                    contextId: ctxId,
                    permissions: [
                      "org:read",
                      "context:read",
                      "category:read",
                      "account:read",
                      "entry:read",
                      "entry:create",
                      "entry:update",
                      "entry:settle",
                      "entry:ignore",
                      "recurrence:read",
                      "report:read",
                    ],
                  },
                ],
              },
            },
          );
          assertEquals(invOp.status, 201);
          const opInvToken =
            (invOp.json.data as Record<string, string>).inviteToken;
          const accOpRes = await callApi(
            app,
            `/api/v1/invitations/${opInvToken}/accept`,
            {
              method: "POST",
              body: {
                fullName: "Operador 017",
                password: "StrongPassword!123",
              },
            },
          );
          assertEquals(accOpRes.status, 200);
          const loginOpRes = await callApi(app, "/api/v1/auth/login", {
            method: "POST",
            body: {
              email: "operador017@alfa.test",
              password: "StrongPassword!123",
            },
          });
          assertEquals(loginOpRes.status, 200);
          operatorToken =
            (loginOpRes.json.data as Record<string, string>).accessToken;

          // Invite VIEWER
          const invVw = await callApi(
            app,
            "/api/v1/organizations/current/invitations",
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                email: "viewer017@alfa.test",
                role: "VIEWER",
                contextGrants: [
                  {
                    contextId: ctxId,
                    permissions: [
                      "org:read",
                      "context:read",
                      "category:read",
                      "account:read",
                      "entry:read",
                      "report:read",
                    ],
                  },
                ],
              },
            },
          );
          assertEquals(invVw.status, 201);
          const vwInvToken =
            (invVw.json.data as Record<string, string>).inviteToken;
          const accVwRes = await callApi(
            app,
            `/api/v1/invitations/${vwInvToken}/accept`,
            {
              method: "POST",
              body: {
                fullName: "Viewer 017",
                password: "StrongPassword!123",
              },
            },
          );
          assertEquals(accVwRes.status, 200);
          const loginVwRes = await callApi(app, "/api/v1/auth/login", {
            method: "POST",
            body: {
              email: "viewer017@alfa.test",
              password: "StrongPassword!123",
            },
          });
          assertEquals(loginVwRes.status, 200);
          viewerToken =
            (loginVwRes.json.data as Record<string, string>).accessToken;

          // Verify SQL backfill idempotency by deleting operator's entry:ignore grant and re-running backfill query
          await adminDb!.sql`
            DELETE FROM membership_context_permissions
            WHERE organization_id = ${orgId}::uuid
              AND permission_code = 'entry:ignore'
          `;
          await adminDb!.sql`
            INSERT INTO membership_context_permissions (
              id, organization_id, membership_id, context_id, permission_code
            )
            SELECT
              gen_random_uuid(),
              mcp.organization_id,
              mcp.membership_id,
              mcp.context_id,
              'entry:ignore'
            FROM membership_context_permissions mcp
            JOIN organization_memberships om
              ON om.id = mcp.membership_id
             AND om.organization_id = mcp.organization_id
            WHERE mcp.organization_id = ${orgId}::uuid
              AND (
                (om.role IN ('MANAGER', 'OPERATOR') AND mcp.permission_code IN ('entry:settle', 'entry:cancel'))
                OR (om.role = 'CUSTOM' AND mcp.permission_code = 'entry:cancel')
              )
            GROUP BY mcp.organization_id, mcp.membership_id, mcp.context_id
            ON CONFLICT (membership_id, context_id, permission_code) DO NOTHING
          `;

          const grantsAfterBackfill = await adminDb!.sql<
            Array<{ role: string; cnt: number }>
          >`
            SELECT om.role, COUNT(mcp.id)::int AS cnt
            FROM organization_memberships om
            LEFT JOIN membership_context_permissions mcp
              ON mcp.membership_id = om.id
             AND mcp.permission_code = 'entry:ignore'
            WHERE om.organization_id = ${orgId}::uuid
            GROUP BY om.role
          `;
          const byRole = new Map(
            grantsAfterBackfill.map((r) => [r.role, r.cnt]),
          );
          assertEquals(byRole.get("OPERATOR"), 1);
          assertEquals(byRole.get("VIEWER"), 0);

          // Create an entry as Owner
          const eRes = await callApi(app, `/api/v1/contexts/${ctxId}/entries`, {
            method: "POST",
            token: ownerToken,
            orgId,
            body: {
              entryKind: "EXPENSE",
              description: "Manutenção eventual",
              plannedAmountMinor: 15000,
              currencyCode: "BRL",
              categoryId: expRoot.id,
              subcategoryId: subMulti.id,
              competenceDate: "2026-12-10",
              dueDate: "2026-12-28",
              initialStatus: "PENDING",
            },
          });
          assertEquals(eRes.status, 201);
          const entry = eRes.json.data as FinancialEntryDto;

          // VIEWER denied ignore
          const vwIgnore = await callApi(
            app,
            `/api/v1/entries/${entry.id}/ignore`,
            {
              method: "POST",
              token: viewerToken,
              orgId,
              body: {},
            },
          );
          assertEquals(vwIgnore.status, 403);

          // Cross-tenant Owner gets 404 + ANOMALOUS_RESOURCE_ACCESS
          const crossRes = await callApi(
            app,
            `/api/v1/entries/${entry.id}/ignore`,
            {
              method: "POST",
              token: otherToken,
              orgId: otherOrgId,
              body: {},
            },
          );
          assertEquals(crossRes.status, 404);

          // OPERATOR cannot cancel or delete
          const opCancel = await callApi(
            app,
            `/api/v1/entries/${entry.id}/cancel`,
            {
              method: "POST",
              token: operatorToken,
              orgId,
              body: { reason: "Tentativa operador" },
            },
          );
          assertEquals(opCancel.status, 403);

          const opDelete = await callApi(app, `/api/v1/entries/${entry.id}`, {
            method: "DELETE",
            token: operatorToken,
            orgId,
          });
          assertEquals(opDelete.status, 403);

          // OPERATOR CAN ignore without reason!
          const opIgnore = await callApi(
            app,
            `/api/v1/entries/${entry.id}/ignore`,
            {
              method: "POST",
              token: operatorToken,
              orgId,
              body: {},
            },
          );
          assertEquals(opIgnore.status, 200);
          const ignoredDto = opIgnore.json.data as FinancialEntryDto;
          assertEquals(ignoredDto.status, "IGNORED");
          assertEquals(ignoredDto.effectiveStatus, "IGNORED");
          assertEquals(ignoredDto.statusBeforeIgnore, "PENDING");
          assertEquals(ignoredDto.ignoredReason, null);
          assertEquals(ignoredDto.ignoredByUserName, "Operador 017");
          assertExists(ignoredDto.ignoredAt);

          // VIEWER denied restore
          const vwRestore = await callApi(
            app,
            `/api/v1/entries/${entry.id}/restore`,
            {
              method: "POST",
              token: viewerToken,
              orgId,
              body: {},
            },
          );
          assertEquals(vwRestore.status, 403);

          // OPERATOR CAN restore!
          const opRestore = await callApi(
            app,
            `/api/v1/entries/${entry.id}/restore`,
            {
              method: "POST",
              token: operatorToken,
              orgId,
              body: {},
            },
          );
          assertEquals(opRestore.status, 200);
          const restoredDto = opRestore.json.data as FinancialEntryDto;
          assertEquals(restoredDto.status, "PENDING");
          assertEquals(restoredDto.ignoredAt, null);
          assertEquals(restoredDto.ignoredByUserId, null);
          assertEquals(restoredDto.ignoredReason, null);
          assertEquals(restoredDto.statusBeforeIgnore, null);

          // Clean up entry
          const delRes = await callApi(app, `/api/v1/entries/${entry.id}`, {
            method: "DELETE",
            token: ownerToken,
            orgId,
          });
          assertEquals(delRes.status, 200);
        },
      );

      // -----------------------------------------------------------------------
      // Step 3: Core lifecycle, idempotency, conflict, immutability, PLANNED overdue restoration, COMMITMENT refusal
      // -----------------------------------------------------------------------
      await t.step(
        "Core ignore/restore lifecycle: PLANNED overdue preservation, idempotency, 409 double-ignore, RN-02/RN-10/COMMITMENT refusals",
        async () => {
          // 1. Overdue PLANNED manual expense
          const plannedExpRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: "Previsão Manual Planejada Vencida",
                plannedAmountMinor: 30000,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: subMulti.id,
                competenceDate: "2026-12-05",
                dueDate: "2026-12-10",
                initialStatus: "PLANNED",
              },
            },
          );
          assertEquals(plannedExpRes.status, 201);
          const plannedExp = plannedExpRes.json.data as FinancialEntryDto;
          assertEquals(plannedExp.status, "PLANNED");
          assertEquals(plannedExp.effectiveStatus, "OVERDUE");

          // Ignore with Idempotency-Key
          const ig1 = await callApi(
            app,
            `/api/v1/entries/${plannedExp.id}/ignore`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              idempotencyKey: "ig-key-001",
              body: { reason: "Não ocorreu neste mês" },
            },
          );
          assertEquals(ig1.status, 200);
          assertEquals((ig1.json.data as FinancialEntryDto).status, "IGNORED");
          assertEquals(
            (ig1.json.data as FinancialEntryDto).effectiveStatus,
            "IGNORED",
          );

          // Idempotent replay with same key + payload returns 200 without duplicate audit
          const igReplay = await callApi(
            app,
            `/api/v1/entries/${plannedExp.id}/ignore`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              idempotencyKey: "ig-key-001",
              body: { reason: "Não ocorreu neste mês" },
            },
          );
          assertEquals(igReplay.status, 200);

          // Different payload with same key -> 409 CONFLICT
          const igMismatch = await callApi(
            app,
            `/api/v1/entries/${plannedExp.id}/ignore`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              idempotencyKey: "ig-key-001",
              body: { reason: "Outro motivo" },
            },
          );
          assertEquals(igMismatch.status, 409);

          // Second call with DIFFERENT key -> 409 CONFLICTING_STATE
          const igConflict = await callApi(
            app,
            `/api/v1/entries/${plannedExp.id}/ignore`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              idempotencyKey: "ig-key-002",
              body: { reason: "Não ocorreu neste mês" },
            },
          );
          assertEquals(igConflict.status, 409);
          assertEquals(
            (igConflict.json.error as Record<string, string>).code,
            "CONFLICTING_STATE",
          );

          // RN-10: While IGNORED, update / settle / cancel / attachment are blocked
          const patchWhileIgnored = await callApi(
            app,
            `/api/v1/entries/${plannedExp.id}`,
            {
              method: "PATCH",
              token: ownerToken,
              orgId,
              body: { plannedAmountMinor: 40000 },
            },
          );
          assertEquals(patchWhileIgnored.status, 422);

          const settleWhileIgnored = await callApi(
            app,
            `/api/v1/entries/${plannedExp.id}/settle`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                accountId: brlAccount.id,
                amountMinor: 30000,
                settlementDate: "2026-12-24",
                mode: "FINAL",
              },
            },
          );
          assertEquals(settleWhileIgnored.status, 422);

          const cancelWhileIgnored = await callApi(
            app,
            `/api/v1/entries/${plannedExp.id}/cancel`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: { reason: "Cancelar ignorada" },
            },
          );
          assertEquals(cancelWhileIgnored.status, 422);

          // Restore preserves PLANNED (not converted to PENDING!) and effectiveStatus returns to OVERDUE
          const rst = await callApi(
            app,
            `/api/v1/entries/${plannedExp.id}/restore`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              idempotencyKey: "rst-key-001",
              body: {},
            },
          );
          assertEquals(rst.status, 200);
          const restored = rst.json.data as FinancialEntryDto;
          assertEquals(restored.status, "PLANNED");
          assertEquals(restored.effectiveStatus, "OVERDUE");

          // Restore again when not IGNORED -> 409 CONFLICTING_STATE
          const rstConflict = await callApi(
            app,
            `/api/v1/entries/${plannedExp.id}/restore`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              idempotencyKey: "rst-key-002",
              body: {},
            },
          );
          assertEquals(rstConflict.status, 409);

          // Check audit logs recorded exactly 1 ENTRY_IGNORED and 1 ENTRY_RESTORED
          const auditRows = await adminDb!.sql<Array<{ action: string }>>`
            SELECT action FROM audit_logs
            WHERE organization_id = ${orgId}::uuid
              AND entity_id = ${plannedExp.id}
              AND action IN ('ENTRY_IGNORED', 'ENTRY_RESTORED')
            ORDER BY occurred_at ASC
          `;
          assertEquals(
            auditRows.map((r) => r.action),
            ["ENTRY_IGNORED", "ENTRY_RESTORED"],
          );

          // Partial settlement blocked from ignore (RN-02)
          const partialSettle = await callApi(
            app,
            `/api/v1/entries/${plannedExp.id}/settle`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                accountId: brlAccount.id,
                amountMinor: 10000,
                settlementDate: "2026-12-24",
                mode: "PARTIAL",
              },
            },
          );
          assertEquals(partialSettle.status, 200);

          const igPartial = await callApi(
            app,
            `/api/v1/entries/${plannedExp.id}/ignore`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {},
            },
          );
          assertEquals(igPartial.status, 422);
          assertEquals(
            (igPartial.json.error as Record<string, string>).code,
            "IMMUTABLE_SETTLED_ENTRY",
          );

          // CANCELLED entry blocked from ignore
          const toCancelRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: "Cancelada definitiva",
                plannedAmountMinor: 5000,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: subMulti.id,
                competenceDate: "2026-12-10",
                dueDate: "2026-12-28",
              },
            },
          );
          assertEquals(toCancelRes.status, 201);
          const toCancel = toCancelRes.json.data as FinancialEntryDto;
          const cancelled = await callApi(
            app,
            `/api/v1/entries/${toCancel.id}/cancel`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: { reason: "Cancelamento definitivo" },
            },
          );
          assertEquals(cancelled.status, 200);
          const igCancelled = await callApi(
            app,
            `/api/v1/entries/${toCancel.id}/ignore`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {},
            },
          );
          assertEquals(igCancelled.status, 422);

          // COMMITMENT installment blocked from ignore (PD-05 = A)
          const commRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/commitments`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                name: "Parcelamento Notebook",
                commitmentType: "DIRECT_INSTALLMENT",
                direction: "PAYABLE",
                totalAmountMinor: 200000,
                installmentsCount: 2,
                nominalDay: 20,
                currencyCode: "BRL",
                startDate: "2026-12-20",
                categoryId: expRoot.id,
                subcategoryId: subMulti.id,
              },
            },
          );
          assertEquals(commRes.status, 201);
          const { installments } = commRes.json.data as {
            commitment: FinancialCommitmentDto;
            installments: FinancialEntryDto[];
          };
          const igComm = await callApi(
            app,
            `/api/v1/entries/${installments[0].id}/ignore`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {},
            },
          );
          assertEquals(igComm.status, 422);
          assertEquals(
            (igComm.json.error as Record<string, string>).code,
            "BUSINESS_RULE_VIOLATION",
          );
        },
      );

      // -----------------------------------------------------------------------
      // Step 4: Subcategory Uniqueness + Prefill + Default Listing + Ignored Summary + Zero Impact across all reports
      // -----------------------------------------------------------------------
      await t.step(
        "Uniqueness, Prefill, ListEntries default filter, IgnoredSummary (multi-currency BigInt), and Zero Impact across Balances, PlannedVsActual, DRE, CashFlow, Alerts, Cycles, Simulations, Consolidated",
        async () => {
          // Ensure 2026 annual cycle exists
          const cycleCreate = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/annual-cycles`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: { year: 2026 },
            },
          );
          assertEquals(cycleCreate.status, 201);

          // Create unique-subcategory forecast in 2026-12 (PENDING overdue)
          const uniqueExpRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: "Assinatura Mensal Dez",
                plannedAmountMinor: 20000,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: subAssinatura.id,
                costCenterId,
                expectedAccountId: brlAccount.id,
                competenceDate: "2026-12-01",
                dueDate: "2026-12-10",
                initialStatus: "PENDING",
              },
            },
          );
          assertEquals(uniqueExpRes.status, 201);
          const uniqueExp = uniqueExpRes.json.data as FinancialEntryDto;

          // Also create an ignored USD forecast in 2026-12
          const usdExpRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: "SaaS USD",
                plannedAmountMinor: 5000,
                currencyCode: "USD",
                categoryId: expRoot.id,
                subcategoryId: subMulti.id,
                expectedAccountId: usdAccount.id,
                competenceDate: "2026-12-15",
                dueDate: "2026-12-27",
                initialStatus: "PENDING",
              },
            },
          );
          assertEquals(usdExpRes.status, 201);
          const usdExp = usdExpRes.json.data as FinancialEntryDto;

          // Snapshot baseline balances & reports BEFORE ignoring uniqueExp & usdExp
          const balBeforeRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/balances-summary`,
            { token: ownerToken, orgId },
          );
          assertEquals(balBeforeRes.status, 200);
          const balBefore = balBeforeRes.json
            .data as ContextFourBalancesSummaryDto;

          // Ignore both
          assertEquals(
            (await callApi(app, `/api/v1/entries/${uniqueExp.id}/ignore`, {
              method: "POST",
              token: ownerToken,
              orgId,
              body: { reason: "Isenção dezembro" },
            })).status,
            200,
          );
          assertEquals(
            (await callApi(app, `/api/v1/entries/${usdExp.id}/ignore`, {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {},
            })).status,
            200,
          );

          // 4.1 ListEntries hides IGNORED by default, shows with includeIgnored=true or status=IGNORED
          const defaultListRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries?from=2026-12-01&to=2026-12-31&dateField=competence`,
            { token: ownerToken, orgId },
          );
          assertEquals(defaultListRes.status, 200);
          const defaultIds = (defaultListRes.json.data as FinancialEntryDto[])
            .map((e) => e.id);
          assert(!defaultIds.includes(uniqueExp.id));
          assert(!defaultIds.includes(usdExp.id));

          const inclListRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries?from=2026-12-01&to=2026-12-31&dateField=competence&includeIgnored=true`,
            { token: ownerToken, orgId },
          );
          assertEquals(inclListRes.status, 200);
          const inclIds = (inclListRes.json.data as FinancialEntryDto[]).map((
            e,
          ) => e.id);
          assert(inclIds.includes(uniqueExp.id));
          assert(inclIds.includes(usdExp.id));

          const statusIgnoredRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries?from=2026-12-01&to=2026-12-31&dateField=competence&status=IGNORED`,
            { token: ownerToken, orgId },
          );
          assertEquals(statusIgnoredRes.status, 200);
          const onlyIgnored = statusIgnoredRes.json.data as FinancialEntryDto[];
          assertEquals(onlyIgnored.length, 2);

          // 4.2 IgnoredSummary returns multi-currency totals in BigInt
          const sumRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries/ignored-summary?from=2026-12-01&to=2026-12-31&dateField=competence&dreEligibleOnly=true`,
            { token: ownerToken, orgId },
          );
          assertEquals(sumRes.status, 200);
          const summary = sumRes.json.data as IgnoredEntriesSummaryDto;
          assertEquals(summary.totalCount, 2);
          assertEquals(summary.byCurrency, [
            { currencyCode: "BRL", count: 1, totalPlannedMinor: 20000 },
            { currencyCode: "USD", count: 1, totalPlannedMinor: 5000 },
          ]);

          // 4.3 Balances Summary: committedBalanceMinor drops by 20000 (BRL) + 25000 (USD*5) = 45000
          const balAfterRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/balances-summary`,
            { token: ownerToken, orgId },
          );
          assertEquals(balAfterRes.status, 200);
          const balAfter = balAfterRes.json
            .data as ContextFourBalancesSummaryDto;
          assertEquals(
            balBefore.committedBalanceMinor - balAfter.committedBalanceMinor,
            45000,
          );

          // 4.4 Planned vs Actual: shape is array, excludes IGNORED
          const pvaRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/reports/planned-vs-actual?from=2026-12-01&to=2026-12-31&groupBy=entry`,
            { token: ownerToken, orgId },
          );
          assertEquals(pvaRes.status, 200);
          const pvaRows = pvaRes.json.data as PlannedVsActualRowDto[];
          assert(Array.isArray(pvaRows));
          assert(
            !pvaRows.some((r) => r.id === uniqueExp.id || r.id === usdExp.id),
          );

          // 4.5 DRE, Projected Cash Flow, Proactive Alerts, Annual Cycle, Simulation, Consolidated Summary
          const dreRes = await callApi(
            app,
            `/api/v1/reporting/dre?contextIds=${ctxId}&fromYearMonth=2026-12&toYearMonth=2026-12&mode=EFFECTIVE_COMPETENCE`,
            { token: ownerToken, orgId },
          );
          assertEquals(dreRes.status, 200);
          const dre = dreRes.json.data as DreReportDto;
          assert(
            !JSON.stringify(dre).includes("Assinatura Mensal Dez"),
          );

          const cfRes = await callApi(
            app,
            `/api/v1/reporting/cash-flow/projected?contextIds=${ctxId}&horizonDays=30`,
            { token: ownerToken, orgId },
          );
          assertEquals(cfRes.status, 200);
          const cf = cfRes.json.data as ProjectedCashFlowDto;
          const cfEvents = cf.days.flatMap((d) => d.events);
          assert(
            !cfEvents.some((ev) =>
              ev.sourceId === uniqueExp.id || ev.sourceId === usdExp.id
            ),
          );

          const dashRes = await callApi(
            app,
            `/api/v1/reporting/dashboard?contextIds=${ctxId}`,
            { token: ownerToken, orgId },
          );
          assertEquals(dashRes.status, 200);
          const dash = dashRes.json.data as ExecutiveDashboardDto;
          assert(
            !dash.alerts.some((a) =>
              a.entityId === uniqueExp.id || a.entityId === usdExp.id
            ),
          );

          const cyclesRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/annual-cycles`,
            { token: ownerToken, orgId },
          );
          assertEquals(cyclesRes.status, 200);
          const cycle2026 = (cyclesRes.json.data as AnnualCycleDto[]).find((
            c,
          ) => c.year === 2026)!;

          const cycleDetailRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/annual-cycles/2026`,
            { token: ownerToken, orgId },
          );
          assertEquals(cycleDetailRes.status, 200);
          const cycleDetail = cycleDetailRes.json.data as AnnualCycleDetailDto;
          const decSummary = cycleDetail.months.find((m) =>
            m.yearMonth === "2026-12"
          )!;
          // Verify cycle list matches cycle detail (neither counts IGNORED)
          assertEquals(
            cycle2026.plannedExpenseMinor ?? 0,
            cycleDetail.months.reduce(
              (s, m) => s + m.plannedExpenseMinor,
              0,
            ),
          );
          assert(decSummary.plannedExpenseMinor >= 0);

          const simCreateRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/simulations`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                baseAnnualCycleId: cycle2026.id,
                name: "Simulação 017",
              },
            },
          );
          assertEquals(simCreateRes.status, 201);
          const sim = simCreateRes.json.data as WhatIfSimulationDto;
          const simCompRes = await callApi(
            app,
            `/api/v1/simulations/${sim.id}`,
            { token: ownerToken, orgId },
          );
          assertEquals(simCompRes.status, 200);
          const simComp = simCompRes.json.data as SimulationComparisonDto;
          const decOfficial = simComp.official.months.find((m) =>
            m.yearMonth === "2026-12"
          )!;
          assertEquals(
            decOfficial.plannedExpenseMinor +
              decOfficial.committedExpenseMinor +
              decOfficial.realizedExpenseMinor,
            decSummary.plannedExpenseMinor,
          );

          const consRes = await callApi(
            app,
            "/api/v1/contexts/consolidated/summary",
            { token: ownerToken, orgId },
          );
          assertEquals(consRes.status, 200);
          const cons = consRes.json.data as ConsolidatedContextsSummaryDto;
          assertEquals(cons.contexts.length, 1);

          // 4.6 Uniqueness & Prefill: IGNORED releases unique subcategory slot; creating replacement blocks restore!
          const prefillRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries/classification-prefill?entryKind=EXPENSE&categoryId=${expRoot.id}&subcategoryId=${subAssinatura.id}&competenceMonth=2026-12`,
            { token: ownerToken, orgId },
          );
          assertEquals(prefillRes.status, 200);
          const prefill = prefillRes.json
            .data as EntryClassificationPrefillResponse;
          assert(prefill.state !== "OPEN_FORECAST");
          assert(prefill.state !== "SUBCATEGORY_OCCUPIED");

          const replacementRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: "Assinatura Substituta Dez",
                plannedAmountMinor: 18000,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: subAssinatura.id,
                competenceDate: "2026-12-12",
                dueDate: "2026-12-29",
              },
            },
          );
          assertEquals(replacementRes.status, 201);
          const replacement = replacementRes.json.data as FinancialEntryDto;

          // Attempting to restore uniqueExp while replacement is active -> 422 SUBCATEGORY_MONTHLY_ENTRY_EXISTS
          const restoreBlocked = await callApi(
            app,
            `/api/v1/entries/${uniqueExp.id}/restore`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {},
            },
          );
          assertEquals(restoreBlocked.status, 422);
          assertEquals(
            (restoreBlocked.json.error as Record<string, string>).code,
            "SUBCATEGORY_MONTHLY_ENTRY_EXISTS",
          );

          // Ignore replacement -> now restore uniqueExp succeeds!
          assertEquals(
            (await callApi(app, `/api/v1/entries/${replacement.id}/ignore`, {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {},
            })).status,
            200,
          );
          assertEquals(
            (await callApi(app, `/api/v1/entries/${uniqueExp.id}/restore`, {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {},
            })).status,
            200,
          );
        },
      );

      // -----------------------------------------------------------------------
      // Step 5: Recurrences + Calendar Change + Reconciliation + Virtual Cash Flow + Restore Window Re-evaluation
      // -----------------------------------------------------------------------
      await t.step(
        "Recurrence: ignoring 1 month prevents recreation across reconcile, generate, and nominalDay change, plus virtual Cash Flow",
        async () => {
          const subRec = await createSubcat(
            "Internet Recorrente",
            "EXPENSE",
            expRoot.id,
            false,
          );
          const ruleRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/recurrences`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: "Internet Fibra",
                accountNature: "FIXED_CONTRACT",
                defaultAmountMinor: 12000,
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 10,
                shortMonthPolicy: "LAST_CALENDAR_DAY",
                weekendPolicy: "KEEP",
                startDate: "2026-12-01",
                categoryId: expRoot.id,
                subcategoryId: subRec.id,
              },
            },
          );
          assertEquals(ruleRes.status, 201);
          const rule = ruleRes.json.data as RecurrenceRuleDto;

          // Generate Dec/2026 + Jan/2027 (note: Dec/2026 already generated on create if cycle active, let's generate up to 2027-02)
          const genRes = await callApi(
            app,
            `/api/v1/recurrences/${rule.id}/generate`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: { fromDate: "2026-12-01", toDate: "2027-02-28" },
            },
          );
          assertEquals(genRes.status, 200);

          const detail1 = await callApi(
            app,
            `/api/v1/recurrences/${rule.id}`,
            { token: ownerToken, orgId },
          );
          assertEquals(detail1.status, 200);
          const occs1 = (detail1.json.data as RecurrenceDetailDto).occurrences;
          const decOcc = occs1.find((o) =>
            o.competenceDate.startsWith("2026-12")
          )!;
          const janOcc = occs1.find((o) =>
            o.competenceDate.startsWith("2027-01")
          )!;
          assertExists(decOcc);
          assertExists(janOcc);

          // OPERATOR ignores only Jan/2027 occurrence (which was PLANNED, future month!)
          const opIgnoreJan = await callApi(
            app,
            `/api/v1/entries/${janOcc.id}/ignore`,
            {
              method: "POST",
              token: operatorToken,
              orgId,
              body: { reason: "Férias janeiro" },
            },
          );
          assertEquals(opIgnoreJan.status, 200);
          assertEquals(
            (opIgnoreJan.json.data as FinancialEntryDto).statusBeforeIgnore,
            "PLANNED",
          );

          // Edit series on IGNORED occurrence is blocked
          const editIgnoredOcc = await callApi(
            app,
            `/api/v1/recurrences/occurrences/${janOcc.id}`,
            {
              method: "PATCH",
              token: ownerToken,
              orgId,
              body: {
                scope: "THIS_AND_FUTURE",
                plannedAmountMinor: 15000,
              },
            },
          );
          assertEquals(editIgnoredOcc.status, 422);

          // Change nominalDay from 10 to 15 (ADR-048 calendar change test!)
          const updRuleRes = await callApi(
            app,
            `/api/v1/recurrences/${rule.id}`,
            {
              method: "PATCH",
              token: ownerToken,
              orgId,
              body: { nominalDay: 15 },
            },
          );
          assertEquals(updRuleRes.status, 200);

          // Run reconciliation dry-run and real CLI -> Jan/2027 MUST NOT be recreated!
          const dryRun = await runRecurrenceReconciliationCli(pg.adminUrl, {
            dryRun: true,
            contextId: ctxId,
          });
          assertEquals(dryRun.generatedCount, 0);

          const reconcileHttp = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/recurrences/reconcile`,
            { method: "POST", token: ownerToken, orgId, body: {} },
          );
          assertEquals(reconcileHttp.status, 200);
          assertEquals(
            (reconcileHttp.json.data as ReconcileRecurrencesResponse)
              .generatedCount,
            0,
          );

          // Projected Cash Flow for 60 days (covers 2027-01-15!) must NOT project a virtual recurrence for Jan/2027!
          const cfRes = await callApi(
            app,
            `/api/v1/reporting/cash-flow/projected?contextIds=${ctxId}&horizonDays=60`,
            { token: ownerToken, orgId },
          );
          assertEquals(cfRes.status, 200);
          const cfEvents = (cfRes.json.data as ProjectedCashFlowDto).days
            .flatMap((d) => d.events);
          assert(
            !cfEvents.some((ev) =>
              ev.sourceType === "VIRTUAL_RECURRENCE" &&
              ev.sourceId === rule.id &&
              ev.dueDate.startsWith("2027-01")
            ),
            "Ignored recurrence month must NOT appear as virtual recurrence even after nominalDay change!",
          );

          // Detail still shows Dec/2026 active, Jan/2027 IGNORED, no duplicate Jan/2027!
          const detail2 = await callApi(
            app,
            `/api/v1/recurrences/${rule.id}`,
            { token: ownerToken, orgId },
          );
          assertEquals(detail2.status, 200);
          const occs2 = (detail2.json.data as RecurrenceDetailDto).occurrences;
          const janOccs = occs2.filter((o) =>
            o.competenceDate.startsWith("2027-01")
          );
          assertEquals(janOccs.length, 1);
          assertEquals(janOccs[0].status, "IGNORED");

          // Restore Dec/2026 (if we ignore Dec/2026 which is inside operational window and was PENDING)
          assertEquals(
            (await callApi(app, `/api/v1/entries/${decOcc.id}/ignore`, {
              method: "POST",
              token: operatorToken,
              orgId,
              body: {},
            })).status,
            200,
          );
          const rstDec = await callApi(
            app,
            `/api/v1/entries/${decOcc.id}/restore`,
            {
              method: "POST",
              token: operatorToken,
              orgId,
              body: {},
            },
          );
          assertEquals(rstDec.status, 200);
          assertEquals(
            (rstDec.json.data as FinancialEntryDto).status,
            "PENDING",
          );
        },
      );

      // -----------------------------------------------------------------------
      // Step 6: Revenue Indexation Dual Cascade + Post-payment Divergence
      // -----------------------------------------------------------------------
      await t.step(
        "Revenue Indexation: ignoring INCOME zeroes open indexed expense & alerts paid indexed expense; restoring recomputes both directions",
        async () => {
          // 1. Base INCOME entry (R$ 1.000,00)
          const incRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                entryKind: "INCOME",
                description: "Contrato Mensal Base",
                plannedAmountMinor: 100_000,
                currencyCode: "BRL",
                categoryId: incRoot.id,
                subcategoryId: subConsultoria.id,
                competenceDate: "2026-12-01",
                dueDate: "2026-12-28",
                initialStatus: "PENDING",
              },
            },
          );
          assertEquals(incRes.status, 201);
          const baseInc = incRes.json.data as FinancialEntryDto;

          // 2. Open indexed EXPENSE (10% of baseInc => R$ 100,00 = 10_000)
          const idxOpenRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: "Comissão Aberta 10%",
                amountMode: "PERCENTAGE_OF_REVENUE",
                indexation: {
                  percentageBps: 1000,
                  targetType: "ENTRY",
                  baseEntryId: baseInc.id,
                },
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: subMulti.id,
                competenceDate: "2026-12-01",
                dueDate: "2026-12-29",
              },
            },
          );
          assertEquals(idxOpenRes.status, 201);
          const idxOpen = idxOpenRes.json.data as FinancialEntryDto;
          assertEquals(idxOpen.plannedAmountMinor, 10_000);

          // 3. Paid indexed EXPENSE (5% of baseInc => R$ 50,00 = 5_000, settled immediately)
          const idxPaidRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: "Taxa Paga 5%",
                amountMode: "PERCENTAGE_OF_REVENUE",
                indexation: {
                  percentageBps: 500,
                  targetType: "ENTRY",
                  baseEntryId: baseInc.id,
                },
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: subMulti.id,
                competenceDate: "2026-12-01",
                dueDate: "2026-12-29",
                immediateSettlement: {
                  accountId: brlAccount.id,
                  settledAmountMinor: 5_000,
                  settlementDate: "2026-12-24",
                },
              },
            },
          );
          assertEquals(idxPaidRes.status, 201);
          const idxPaid = idxPaidRes.json.data as FinancialEntryDto;
          assertEquals(idxPaid.status, "SETTLED");

          // Ignore base INCOME -> open indexed expense drops to 0n (awaitingBaseRevenue = true), paid emits divergence warning!
          const igIncRes = await callApi(
            app,
            `/api/v1/entries/${baseInc.id}/ignore`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: { reason: "Cliente suspendeu serviço" },
            },
          );
          assertEquals(igIncRes.status, 200);
          const warnings = (igIncRes.json.meta as {
            warnings: FinancialWarning[];
          }).warnings;
          assert(warnings.length > 0);

          // Check idxOpen is now 0 and awaitingBaseRevenue = true
          const listAfterIgInc = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries?from=2026-12-01&to=2026-12-31&dateField=competence`,
            { token: ownerToken, orgId },
          );
          const entriesAfterIgInc = listAfterIgInc.json
            .data as FinancialEntryDto[];
          const openAfter = entriesAfterIgInc.find((e) => e.id === idxOpen.id)!;
          const paidAfter = entriesAfterIgInc.find((e) => e.id === idxPaid.id)!;
          assertEquals(openAfter.plannedAmountMinor, 0);
          assertEquals(openAfter.indexation?.awaitingBaseRevenue, true);
          assertEquals(paidAfter.settledAmountMinor, 5_000);
          assertExists(paidAfter.indexation?.openDivergenceId);

          // Restore base INCOME -> open indexed expense recomputes back to 10_000!
          const rstIncRes = await callApi(
            app,
            `/api/v1/entries/${baseInc.id}/restore`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {},
            },
          );
          assertEquals(rstIncRes.status, 200);

          const listAfterRstInc = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries?from=2026-12-01&to=2026-12-31&dateField=competence`,
            { token: ownerToken, orgId },
          );
          const openRestored =
            (listAfterRstInc.json.data as FinancialEntryDto[]).find((e) =>
              e.id === idxOpen.id
            )!;
          assertEquals(openRestored.plannedAmountMinor, 10_000);
          assertEquals(openRestored.indexation?.awaitingBaseRevenue, false);

          // Dual cascade edge case: ignore idxOpen -> change baseInc to 200_000 -> restore idxOpen -> idxOpen immediately becomes 20_000!
          assertEquals(
            (await callApi(app, `/api/v1/entries/${idxOpen.id}/ignore`, {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {},
            })).status,
            200,
          );
          assertEquals(
            (await callApi(app, `/api/v1/entries/${baseInc.id}`, {
              method: "PATCH",
              token: ownerToken,
              orgId,
              body: { plannedAmountMinor: 200_000 },
            })).status,
            200,
          );
          const rstIdxOpen = await callApi(
            app,
            `/api/v1/entries/${idxOpen.id}/restore`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {},
            },
          );
          assertEquals(rstIdxOpen.status, 200);
          const recomputedIdxOpen = rstIdxOpen.json.data as FinancialEntryDto;
          assertEquals(recomputedIdxOpen.plannedAmountMinor, 20_000);
        },
      );

      // -----------------------------------------------------------------------
      // Step 7: Closed Annual Cycle Guard (OPERATOR denied 403, OWNER requires override reason)
      // -----------------------------------------------------------------------
      await t.step(
        "Closed Annual Cycle: OPERATOR denied (403); OWNER requires closedCycleOverrideReason (>= 5 chars) and audits override",
        async () => {
          // Create a 2025 cycle, put an entry in 2025, and close 2025
          const c2025 = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/annual-cycles`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: { year: 2025 },
            },
          );
          assertEquals(c2025.status, 201);

          const e2025Res = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: "Conta 2025",
                plannedAmountMinor: 12000,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: subMulti.id,
                competenceDate: "2025-11-10",
                dueDate: "2025-11-20",
                initialStatus: "PENDING",
              },
            },
          );
          assertEquals(e2025Res.status, 201);
          const e2025 = e2025Res.json.data as FinancialEntryDto;

          // Close 2025
          const prep = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/annual-cycles/2025/prepare-closure`,
            { method: "POST", token: ownerToken, orgId, body: {} },
          );
          assertEquals(prep.status, 200);
          const confirm = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/annual-cycles/2025/confirm-close`,
            { method: "POST", token: ownerToken, orgId, body: {} },
          );
          assertEquals(confirm.status, 200);

          // OPERATOR denied (422 CLOSED_CYCLE_MODIFICATION_DENIED)
          const opClosed = await callApi(
            app,
            `/api/v1/entries/${e2025.id}/ignore`,
            {
              method: "POST",
              token: operatorToken,
              orgId,
              body: { closedCycleOverrideReason: "Motivo operador" },
            },
          );
          assertEquals(opClosed.status, 422);
          assertEquals(
            (opClosed.json.error as Record<string, string>).code,
            "CLOSED_CYCLE_MODIFICATION_DENIED",
          );

          // OWNER without override reason -> 422 CLOSED_CYCLE_JUSTIFICATION_REQUIRED
          const ownerNoReason = await callApi(
            app,
            `/api/v1/entries/${e2025.id}/ignore`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {},
            },
          );
          assertEquals(ownerNoReason.status, 422);
          assertEquals(
            (ownerNoReason.json.error as Record<string, string>).code,
            "CLOSED_CYCLE_JUSTIFICATION_REQUIRED",
          );

          // OWNER with override reason -> 200
          const ownerOk = await callApi(
            app,
            `/api/v1/entries/${e2025.id}/ignore`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                reason: "Não ocorreu em 2025",
                closedCycleOverrideReason:
                  "Ajuste retroativo autorizado pelo contador",
              },
            },
          );
          assertEquals(ownerOk.status, 200);
          assertEquals(
            (ownerOk.json.data as FinancialEntryDto).status,
            "IGNORED",
          );

          // Restore in closed cycle also requires override reason
          const ownerRstNoReason = await callApi(
            app,
            `/api/v1/entries/${e2025.id}/restore`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {},
            },
          );
          assertEquals(ownerRstNoReason.status, 422);

          const ownerRstOk = await callApi(
            app,
            `/api/v1/entries/${e2025.id}/restore`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                closedCycleOverrideReason:
                  "Reabertura após conferência do extrato de 2025",
              },
            },
          );
          assertEquals(ownerRstOk.status, 200);
          assertEquals(
            (ownerRstOk.json.data as FinancialEntryDto).status,
            "PENDING",
          );
        },
      );

      // -----------------------------------------------------------------------
      // Step 8: QA Complement — MANAGER RBAC, SETTLED refusal, and Concurrent ignore/restore locks
      // -----------------------------------------------------------------------
      await t.step(
        "QA Complement: MANAGER can ignore/restore, SETTLED entry is refused (422), and parallel ignore/restore preserve invariants",
        async () => {
          // Invite MANAGER with entry:ignore
          const invMgr = await callApi(
            app,
            "/api/v1/organizations/current/invitations",
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                email: "gestor017@alfa.test",
                role: "MANAGER",
                contextGrants: [
                  {
                    contextId: ctxId,
                    permissions: [
                      "org:read",
                      "context:read",
                      "category:read",
                      "account:read",
                      "entry:read",
                      "entry:create",
                      "entry:update",
                      "entry:settle",
                      "entry:cancel",
                      "entry:ignore",
                      "recurrence:read",
                      "report:read",
                    ],
                  },
                ],
              },
            },
          );
          assertEquals(invMgr.status, 201);
          const mgrInvToken =
            (invMgr.json.data as Record<string, string>).inviteToken;
          assertEquals(
            (await callApi(app, `/api/v1/invitations/${mgrInvToken}/accept`, {
              method: "POST",
              body: {
                fullName: "Gestor 017",
                password: "StrongPassword!123",
              },
            })).status,
            200,
          );
          const loginMgr = await callApi(app, "/api/v1/auth/login", {
            method: "POST",
            body: {
              email: "gestor017@alfa.test",
              password: "StrongPassword!123",
            },
          });
          assertEquals(loginMgr.status, 200);
          const managerToken =
            (loginMgr.json.data as Record<string, string>).accessToken;

          // Create an open entry and test MANAGER ignore + restore
          const mgrEntryRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: "Previsão Gestor",
                plannedAmountMinor: 9500,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: subMulti.id,
                competenceDate: "2026-12-10",
                dueDate: "2026-12-28",
                initialStatus: "PENDING",
              },
            },
          );
          assertEquals(mgrEntryRes.status, 201);
          const mgrEntry = mgrEntryRes.json.data as FinancialEntryDto;

          // Parallel double-click ignore as MANAGER -> exactly 1x 200 and 1x 409 CONFLICTING_STATE
          const [p1, p2] = await Promise.all([
            callApi(app, `/api/v1/entries/${mgrEntry.id}/ignore`, {
              method: "POST",
              token: managerToken,
              orgId,
              body: { reason: "Duplo clique paralelo" },
            }),
            callApi(app, `/api/v1/entries/${mgrEntry.id}/ignore`, {
              method: "POST",
              token: managerToken,
              orgId,
              body: { reason: "Duplo clique paralelo" },
            }),
          ]);
          const statuses = [p1.status, p2.status].sort((a, b) => a - b);
          assertEquals(statuses, [200, 409]);

          const mgrAuditRows = await adminDb!.sql<Array<{ action: string }>>`
            SELECT action FROM audit_logs
            WHERE organization_id = ${orgId}::uuid
              AND entity_id = ${mgrEntry.id}
              AND action = 'ENTRY_IGNORED'
          `;
          assertEquals(mgrAuditRows.length, 1);

          // MANAGER restores successfully
          const mgrRestore = await callApi(
            app,
            `/api/v1/entries/${mgrEntry.id}/restore`,
            {
              method: "POST",
              token: managerToken,
              orgId,
              body: {},
            },
          );
          assertEquals(mgrRestore.status, 200);
          assertEquals(
            (mgrRestore.json.data as FinancialEntryDto).status,
            "PENDING",
          );

          // Fully SETTLED entry cannot be ignored (422 IMMUTABLE_SETTLED_ENTRY)
          const settleFull = await callApi(
            app,
            `/api/v1/entries/${mgrEntry.id}/settle`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                accountId: brlAccount.id,
                amountMinor: 9500,
                settlementDate: "2026-12-24",
                mode: "FINAL",
              },
            },
          );
          assertEquals(settleFull.status, 200);
          assertEquals(
            (settleFull.json.data as { entry: FinancialEntryDto }).entry.status,
            "SETTLED",
          );

          const igSettled = await callApi(
            app,
            `/api/v1/entries/${mgrEntry.id}/ignore`,
            {
              method: "POST",
              token: managerToken,
              orgId,
              body: {},
            },
          );
          assertEquals(igSettled.status, 422);
          assertEquals(
            (igSettled.json.error as Record<string, string>).code,
            "IMMUTABLE_SETTLED_ENTRY",
          );

          // Parallel race between createEntry and restoreEntry on unique subcategory (2026-11)
          const subRace = await createSubcat(
            "Subcategoria Concorrência",
            "EXPENSE",
            expRoot.id,
            false,
          );
          const raceOldRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: "Previsão Antiga Nov",
                plannedAmountMinor: 11000,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: subRace.id,
                competenceDate: "2026-11-05",
                dueDate: "2026-11-20",
              },
            },
          );
          assertEquals(raceOldRes.status, 201);
          const raceOld = raceOldRes.json.data as FinancialEntryDto;
          assertEquals(
            (await callApi(app, `/api/v1/entries/${raceOld.id}/ignore`, {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {},
            })).status,
            200,
          );

          const [raceRestore, raceCreate] = await Promise.all([
            callApi(app, `/api/v1/entries/${raceOld.id}/restore`, {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {},
            }),
            callApi(app, `/api/v1/contexts/${ctxId}/entries`, {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: "Nova Despesa Nov",
                plannedAmountMinor: 13000,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: subRace.id,
                competenceDate: "2026-11-10",
                dueDate: "2026-11-25",
              },
            }),
          ]);
          const raceCodes = [raceRestore.status, raceCreate.status];
          assert(
            (raceCodes[0] === 200 && raceCodes[1] === 422) ||
              (raceCodes[0] === 422 && raceCodes[1] === 200) ||
              (raceCodes[0] === 422 && raceCodes[1] === 201) ||
              (raceCodes[0] === 200 && raceCodes[1] === 409),
            `Expected mutually exclusive advisory lock outcome, got: ${
              JSON.stringify(raceCodes)
            }`,
          );

          const novList = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries?from=2026-11-01&to=2026-11-30&dateField=competence`,
            { token: ownerToken, orgId },
          );
          assertEquals(novList.status, 200);
          const activeInRaceSub = (novList.json.data as FinancialEntryDto[])
            .filter((e) => e.subcategoryId === subRace.id);
          assertEquals(activeInRaceSub.length, 1);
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

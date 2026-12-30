import type {
  CategoryDto,
  CommitmentDetailDto,
  ContextFourBalancesSummaryDto,
  DreReportDto,
  ExecutiveDashboardDto,
  FinancialAccountDto,
  FinancialEntryDto,
  FinancialWarning,
  LedgerMovementDto,
  PlannedVsActualRowDto,
  ProjectedCashFlowDto,
  ReconcileRecurrencesResponse,
  RecurrenceDetailDto,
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
    "TASK-018 E2E Backend Integration: Post-Reversal Disposition (KEEP_OPEN vs CANCEL), Batch Metadata, RBAC, Closed Cycle, Idempotency, Reserves, Indexation & Concurrency",
  sanitizeOps: false,
  sanitizeResources: false,
  async fn(t) {
    const pg = await startEphemeralPostgres();
    const storageDir = await Deno.makeTempDir({ prefix: "cf_task018_test_" });

    let appDb: DbConnection | undefined;
    let adminDb: DbConnection | undefined;

    try {
      const config = loadConfig({
        APP_ENV: "test",
        DATABASE_URL: pg.appUrl,
        ADMIN_DATABASE_URL: pg.adminUrl,
        JWT_SECRET: "task018-integration-secret-key-32chars!",
        CORS_ORIGIN: "http://localhost:5173",
        COOKIE_SECURE: "false",
        STORAGE_DIR: storageDir,
      });

      appDb = createDbConnection(pg.appUrl, { max: 10 });
      adminDb = createDbConnection(pg.adminUrl, { max: 2 });

      const clock = new FixedClock("2026-12-30T12:00:00Z");
      const { app } = createApp({ db: appDb, config, clock });

      // Setup Org A (Owner)
      const regA = await callApi(app, "/api/v1/auth/register", {
        method: "POST",
        body: {
          fullName: "Maria Proprietária",
          email: "maria018@alfa.test",
          password: "StrongPassword!123",
          organizationName: "Família 018",
          baseCurrencyCode: "BRL",
        },
      });
      assertEquals(regA.status, 201);
      const regAData = regA.json.data as Record<string, unknown>;
      const ownerToken = regAData.accessToken as string;
      const orgId = (regAData.activeOrganization as Record<string, string>).id;

      const ctxRes = await callApi(app, "/api/v1/contexts", {
        token: ownerToken,
        orgId,
      });
      assertEquals(ctxRes.status, 200);
      const ctxId = (ctxRes.json.data as Array<{ id: string }>)[0].id;

      // Setup Org B (Tenant isolation)
      const regB = await callApi(app, "/api/v1/auth/register", {
        method: "POST",
        body: {
          fullName: "Tenant B",
          email: "outro018@beta.test",
          password: "StrongPassword!123",
          organizationName: "Org Beta 018",
          baseCurrencyCode: "BRL",
        },
      });
      assertEquals(regB.status, 201);
      const regBData = regB.json.data as Record<string, unknown>;
      const otherToken = regBData.accessToken as string;
      const otherOrgId =
        (regBData.activeOrganization as Record<string, string>).id;

      // Accounts
      const accBrlRes = await callApi(
        app,
        `/api/v1/contexts/${ctxId}/accounts`,
        {
          method: "POST",
          token: ownerToken,
          orgId,
          body: {
            name: "Conta Itaú",
            accountType: "CHECKING",
            currencyCode: "BRL",
            initialBalanceMinor: 1_000_000,
            initialBalanceDate: "2025-01-01",
            isLiquid: true,
          },
        },
      );
      assertEquals(accBrlRes.status, 201);
      const brlAccount = accBrlRes.json.data as FinancialAccountDto;

      // Categories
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

      const subAlimentacao = await createSubcat(
        "Alimentação Única",
        "EXPENSE",
        expRoot.id,
        false,
      );
      const subMultiExp = await createSubcat(
        "Despesas Eventuais",
        "EXPENSE",
        expRoot.id,
        true,
      );
      const subMultiInc = await createSubcat(
        "Receitas Diversas",
        "INCOME",
        incRoot.id,
        true,
      );

      const inviteAndLogin = async (params: {
        email: string;
        fullName: string;
        role: "MANAGER" | "OPERATOR" | "VIEWER" | "CUSTOM";
        permissions: string[];
      }): Promise<string> => {
        const inv = await callApi(
          app,
          "/api/v1/organizations/current/invitations",
          {
            method: "POST",
            token: ownerToken,
            orgId,
            body: {
              email: params.email,
              role: params.role,
              contextGrants: [{
                contextId: ctxId,
                permissions: params.permissions,
              }],
            },
          },
        );
        assertEquals(inv.status, 201);
        const inviteToken = (inv.json.data as Record<string, string>)
          .inviteToken;
        const acc = await callApi(
          app,
          `/api/v1/invitations/${inviteToken}/accept`,
          {
            method: "POST",
            body: {
              fullName: params.fullName,
              password: "StrongPassword!123",
            },
          },
        );
        assertEquals(acc.status, 200);
        const login = await callApi(app, "/api/v1/auth/login", {
          method: "POST",
          body: {
            email: params.email,
            password: "StrongPassword!123",
          },
        });
        assertEquals(login.status, 200);
        return (login.json.data as Record<string, string>).accessToken;
      };

      // -----------------------------------------------------------------------
      // Step 1: Incident R$ 975,75 MANUAL entry — KEEP_OPEN (explicit & omitted) vs CANCEL
      // -----------------------------------------------------------------------
      await t.step(
        "MANUAL paid entry (R$ 975,75): omitted/KEEP_OPEN restores PENDING & clears lastSettlementDate; CANCEL zeroes Previsto, Committed, PVA, DRE, Cash Flow, Alerts, unlocks unique subcategory, preserves immutable trail + dual audit",
        async () => {
          const balStartRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/balances-summary`,
            { token: ownerToken, orgId },
          );
          assertEquals(balStartRes.status, 200);
          const balStart = balStartRes.json
            .data as ContextFourBalancesSummaryDto;

          // Create MANUAL entry already paid (97575 = R$ 975,75)
          const createRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: "Alimentação · Alimentação",
                plannedAmountMinor: 97575,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: subAlimentacao.id,
                competenceDate: "2026-12-05",
                dueDate: "2026-12-05",
                immediateSettlement: {
                  accountId: brlAccount.id,
                  settledAmountMinor: 97575,
                  settlementDate: "2026-12-05",
                },
              },
            },
          );
          assertEquals(createRes.status, 201);
          const created = createRes.json.data as FinancialEntryDto;
          assertEquals(created.status, "SETTLED");
          assertEquals(created.settledAmountMinor, 97575);
          assertEquals(created.lastSettlementDate, "2026-12-05");
          assertEquals(created.activeSettlementCount, 1);
          assertExists(created.latestSettlementMovementId);
          assertEquals(created.latestSettlementAmountMinor, 97575);
          assertEquals(created.latestSettlementCurrencyCode, "BRL");
          assertEquals(created.latestSettlementEntryCurrencyMinor, 97575);
          assertEquals(created.hasLinkedReserveMovement, false);

          // Invalid postReversalAction ("IGNORE") -> 400 VALIDATION_ERROR
          const invalidActionRes = await callApi(
            app,
            `/api/v1/entries/${created.id}/reverse`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                reason: "Tentativa invalida",
                postReversalAction: "IGNORE",
              },
            },
          );
          assertEquals(invalidActionRes.status, 400);
          assertEquals(
            (invalidActionRes.json.error as Record<string, string>).code,
            "VALIDATION_ERROR",
          );

          // Cross-tenant reverse -> 404 NOT_FOUND + ANOMALOUS_RESOURCE_ACCESS
          const crossRes = await callApi(
            app,
            `/api/v1/entries/${created.id}/reverse`,
            {
              method: "POST",
              token: otherToken,
              orgId: otherOrgId,
              body: { reason: "Acesso indevido", postReversalAction: "CANCEL" },
            },
          );
          assertEquals(crossRes.status, 404);

          // Legacy call omitting postReversalAction -> KEEP_OPEN (PENDING) & lastSettlementDate === null
          const revLegacyRes = await callApi(
            app,
            `/api/v1/entries/${created.id}/reverse`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: { reason: "ajustes legado" },
            },
          );
          assertEquals(revLegacyRes.status, 200);
          const revLegacyData = revLegacyRes.json.data as {
            entry: FinancialEntryDto;
            reversalMovement: LedgerMovementDto;
          };
          assertEquals(revLegacyData.entry.status, "PENDING");
          assertEquals(revLegacyData.entry.settledAmountMinor, 0);
          assertEquals(revLegacyData.entry.lastSettlementDate, null);
          assertEquals(revLegacyData.entry.activeSettlementCount, 0);
          assertEquals(revLegacyData.entry.latestSettlementMovementId, null);
          assertEquals(revLegacyData.entry.plannedAmountMinor, 97575);

          // Settle again, then reverse with explicit KEEP_OPEN
          const settle2Res = await callApi(
            app,
            `/api/v1/entries/${created.id}/settle`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                accountId: brlAccount.id,
                amountMinor: 97575,
                settlementDate: "2026-12-06",
                mode: "FINAL",
              },
            },
          );
          assertEquals(settle2Res.status, 200);

          const revKeepOpenRes = await callApi(
            app,
            `/api/v1/entries/${created.id}/reverse`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                reason: "ajustes keep open",
                postReversalAction: "KEEP_OPEN",
              },
            },
          );
          assertEquals(revKeepOpenRes.status, 200);
          const revKeepData = revKeepOpenRes.json.data as {
            entry: FinancialEntryDto;
          };
          assertEquals(revKeepData.entry.status, "PENDING");
          assertEquals(revKeepData.entry.lastSettlementDate, null);

          // Settle a 3rd time, then reverse atomically with postReversalAction: "CANCEL"
          const settle3Res = await callApi(
            app,
            `/api/v1/entries/${created.id}/settle`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                accountId: brlAccount.id,
                amountMinor: 97575,
                settlementDate: "2026-12-07",
                mode: "FINAL",
              },
            },
          );
          assertEquals(settle3Res.status, 200);
          const settle3Mov = (settle3Res.json.data as {
            movement: LedgerMovementDto;
          }).movement;

          const revCancelRes = await callApi(
            app,
            `/api/v1/entries/${created.id}/reverse`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                ledgerMovementId: settle3Mov.id,
                reason: "ajustes",
                postReversalAction: "CANCEL",
              },
            },
          );
          assertEquals(revCancelRes.status, 200);
          const revCancelData = revCancelRes.json.data as {
            entry: FinancialEntryDto;
            reversalMovement: LedgerMovementDto;
          };
          assertEquals(revCancelData.entry.status, "CANCELLED");
          assertEquals(revCancelData.entry.effectiveStatus, "CANCELLED");
          assertEquals(revCancelData.entry.settledAmountMinor, 0);
          assertEquals(revCancelData.entry.lastSettlementDate, null);
          assertEquals(revCancelData.entry.cancellationReason, "ajustes");
          assertExists(revCancelData.entry.cancelledAt);
          assertEquals(revCancelData.entry.activeSettlementCount, 0);
          assertEquals(revCancelData.entry.latestSettlementMovementId, null);
          assertEquals(
            revCancelData.reversalMovement.reversesMovementId,
            settle3Mov.id,
          );

          // Account balance restored to initial 1_000_000
          const accCheckRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/accounts`,
            { token: ownerToken, orgId },
          );
          const accAfter = (accCheckRes.json.data as FinancialAccountDto[])
            .find((a) => a.id === brlAccount.id)!;
          assertEquals(accAfter.derivedCurrentBalanceMinor, 1_000_000);

          // Committed balance & free balance match start (no phantom Previsto)
          const balAfterRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/balances-summary`,
            { token: ownerToken, orgId },
          );
          assertEquals(balAfterRes.status, 200);
          const balAfter = balAfterRes.json
            .data as ContextFourBalancesSummaryDto;
          assertEquals(
            balAfter.committedBalanceMinor,
            balStart.committedBalanceMinor,
          );
          assertEquals(balAfter.freeBalanceMinor, balStart.freeBalanceMinor);

          // Excluded from Planned vs Actual
          const pvaRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/reports/planned-vs-actual?from=2026-12-01&to=2026-12-31&groupBy=entry`,
            { token: ownerToken, orgId },
          );
          assertEquals(pvaRes.status, 200);
          const pvaRows = pvaRes.json.data as PlannedVsActualRowDto[];
          assert(!pvaRows.some((r) => r.id === created.id));

          // Excluded from open/pending listEntries
          const pendingListRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries?from=2026-12-01&to=2026-12-31&status=PLANNED,PENDING,PARTIALLY_SETTLED,OVERDUE`,
            { token: ownerToken, orgId },
          );
          assertEquals(pendingListRes.status, 200);
          assert(
            !(pendingListRes.json.data as FinancialEntryDto[]).some((e) =>
              e.id === created.id
            ),
          );

          // Excluded from DRE (both EFFECTIVE_COMPETENCE and SETTLED_ONLY)
          for (const mode of ["EFFECTIVE_COMPETENCE", "SETTLED_ONLY"]) {
            const dreRes = await callApi(
              app,
              `/api/v1/reporting/dre?contextIds=${ctxId}&fromYearMonth=2026-12&toYearMonth=2026-12&mode=${mode}`,
              { token: ownerToken, orgId },
            );
            assertEquals(dreRes.status, 200);
            const dre = dreRes.json.data as DreReportDto;
            assert(!JSON.stringify(dre).includes("97575"));
          }

          // Excluded from Projected Cash Flow & Dashboard Alerts
          const cfRes = await callApi(
            app,
            `/api/v1/reporting/cash-flow/projected?contextIds=${ctxId}&horizonDays=30`,
            { token: ownerToken, orgId },
          );
          assertEquals(cfRes.status, 200);
          const cfEvents = (cfRes.json.data as ProjectedCashFlowDto).days
            .flatMap((d) => d.events);
          assert(!cfEvents.some((ev) => ev.sourceId === created.id));

          const dashRes = await callApi(
            app,
            `/api/v1/reporting/dashboard?contextIds=${ctxId}`,
            { token: ownerToken, orgId },
          );
          assertEquals(dashRes.status, 200);
          const dash = dashRes.json.data as ExecutiveDashboardDto;
          assert(!dash.alerts.some((a) => a.entityId === created.id));

          // Physical DELETE remains forbidden (422 RESOURCE_HAS_MOVEMENTS)
          const delRes = await callApi(app, `/api/v1/entries/${created.id}`, {
            method: "DELETE",
            token: ownerToken,
            orgId,
          });
          assertEquals(delRes.status, 422);
          assertEquals(
            (delRes.json.error as Record<string, string>).code,
            "RESOURCE_HAS_MOVEMENTS",
          );

          // Audit trail contains ENTRY_REVERSED (with postReversalAction=CANCEL) + ENTRY_CANCELLED
          const auditRows = await adminDb!.sql<
            Array<{
              action: string;
              after_state: Record<string, unknown>;
              metadata: Record<string, unknown>;
            }>
          >`
            SELECT action, after_state, metadata
            FROM audit_logs
            WHERE organization_id = ${orgId}::uuid
              AND entity_id = ${created.id}
              AND action IN ('ENTRY_REVERSED', 'ENTRY_CANCELLED')
            ORDER BY occurred_at ASC
          `;
          const cancelRevAudit = auditRows.find((r) =>
            r.action === "ENTRY_REVERSED" &&
            r.metadata?.postReversalAction === "CANCEL"
          );
          assertExists(cancelRevAudit);
          assertEquals(cancelRevAudit.after_state?.status, "CANCELLED");
          assertEquals(cancelRevAudit.after_state?.lastSettlementDate, null);

          const cancelAudit = auditRows.find((r) =>
            r.action === "ENTRY_CANCELLED" &&
            r.metadata?.triggeredByReversalMovementId ===
              revCancelData.reversalMovement.id
          );
          assertExists(cancelAudit);

          // Unique subcategory monthly slot was unlocked -> can create new entry in same month!
          const slotRetryRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: "Substituta Alimentação",
                plannedAmountMinor: 50000,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: subAlimentacao.id,
                competenceDate: "2026-12-10",
                dueDate: "2026-12-20",
              },
            },
          );
          assertEquals(slotRetryRes.status, 201);
        },
      );

      // -----------------------------------------------------------------------
      // Step 2: Partial reversals (activeSettlementCount >= 2) & deterministic ordering
      // -----------------------------------------------------------------------
      await t.step(
        "Partial reversals: CANCEL refused with 422 PARTIAL_REVERSAL_CANNOT_CANCEL without writing REVERSAL; KEEP_OPEN reverses latest by movementDate DESC & recalculates lastSettlementDate; 2nd reversal with CANCEL succeeds",
        async () => {
          const entryRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: "Compra Parcelada Manual",
                plannedAmountMinor: 100_000,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: subMultiExp.id,
                competenceDate: "2026-12-10",
                dueDate: "2026-12-25",
              },
            },
          );
          assertEquals(entryRes.status, 201);
          const entry = entryRes.json.data as FinancialEntryDto;

          // Create mov1 first with LATER movementDate (2026-12-20)
          const s1Res = await callApi(
            app,
            `/api/v1/entries/${entry.id}/settle`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                accountId: brlAccount.id,
                amountMinor: 40_000,
                settlementDate: "2026-12-20",
                mode: "PARTIAL",
              },
            },
          );
          assertEquals(s1Res.status, 200);
          const mov1 = (s1Res.json.data as { movement: LedgerMovementDto })
            .movement;

          // Create mov2 second with EARLIER movementDate (2026-12-10)
          const s2Res = await callApi(
            app,
            `/api/v1/entries/${entry.id}/settle`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                accountId: brlAccount.id,
                amountMinor: 30_000,
                settlementDate: "2026-12-10",
                mode: "PARTIAL",
              },
            },
          );
          assertEquals(s2Res.status, 200);
          const mov2 = (s2Res.json.data as { movement: LedgerMovementDto })
            .movement;
          const s2Entry = (s2Res.json.data as { entry: FinancialEntryDto })
            .entry;

          // Deterministic ordering: mov1 (2026-12-20) MUST be latest despite mov2 being created later!
          assertEquals(s2Entry.activeSettlementCount, 2);
          assertEquals(s2Entry.latestSettlementMovementId, mov1.id);
          assertEquals(s2Entry.latestSettlementAmountMinor, 40_000);
          assertEquals(s2Entry.latestSettlementCurrencyCode, "BRL");
          assertEquals(s2Entry.latestSettlementEntryCurrencyMinor, 40_000);

          // Try CANCEL while 2 settlements exist -> 422 PARTIAL_REVERSAL_CANNOT_CANCEL
          const cancelBlockedRes = await callApi(
            app,
            `/api/v1/entries/${entry.id}/reverse`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                ledgerMovementId: mov1.id,
                reason: "Tentativa cancelar parcial",
                postReversalAction: "CANCEL",
              },
            },
          );
          assertEquals(cancelBlockedRes.status, 422);
          const cancelErr = cancelBlockedRes.json.error as {
            code: string;
            message: string;
            details?: Array<{ field?: string; code?: string; reason: string }>;
          };
          assertEquals(cancelErr.code, "BUSINESS_RULE_VIOLATION");
          assertEquals(
            cancelErr.details?.[0]?.code,
            "PARTIAL_REVERSAL_CANNOT_CANCEL",
          );
          assert(cancelErr.message.includes("pagos"));

          // Ensure NO REVERSAL movement was written on failure!
          const revCountRows = await adminDb!.sql<Array<{ cnt: number }>>`
            SELECT COUNT(*)::int AS cnt
            FROM ledger_movements
            WHERE financial_entry_id = ${entry.id}::uuid
              AND movement_type = 'REVERSAL'
          `;
          assertEquals(revCountRows[0].cnt, 0);

          // Reverse WITHOUT ledgerMovementId & KEEP_OPEN -> reverses mov1 (2026-12-20), leaving mov2 (2026-12-10)
          const rev1Res = await callApi(
            app,
            `/api/v1/entries/${entry.id}/reverse`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                reason: "Estorna primeira parcela",
                postReversalAction: "KEEP_OPEN",
              },
            },
          );
          assertEquals(rev1Res.status, 200);
          const rev1Data = rev1Res.json.data as {
            entry: FinancialEntryDto;
            reversalMovement: LedgerMovementDto;
          };
          assertEquals(rev1Data.reversalMovement.reversesMovementId, mov1.id);
          assertEquals(rev1Data.entry.status, "PARTIALLY_SETTLED");
          assertEquals(rev1Data.entry.settledAmountMinor, 30_000);
          assertEquals(rev1Data.entry.lastSettlementDate, "2026-12-10");
          assertEquals(rev1Data.entry.activeSettlementCount, 1);
          assertEquals(rev1Data.entry.latestSettlementMovementId, mov2.id);

          // Reverse remaining settlement (mov2) with CANCEL -> succeeds!
          const rev2Res = await callApi(
            app,
            `/api/v1/entries/${entry.id}/reverse`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                ledgerMovementId: mov2.id,
                reason: "Estorno final e cancelamento",
                postReversalAction: "CANCEL",
              },
            },
          );
          assertEquals(rev2Res.status, 200);
          const rev2Entry = (rev2Res.json.data as { entry: FinancialEntryDto })
            .entry;
          assertEquals(rev2Entry.status, "CANCELLED");
          assertEquals(rev2Entry.settledAmountMinor, 0);
          assertEquals(rev2Entry.lastSettlementDate, null);
          assertEquals(rev2Entry.activeSettlementCount, 0);
          assertEquals(rev2Entry.latestSettlementMovementId, null);
        },
      );

      // -----------------------------------------------------------------------
      // Step 3: RBAC (MANAGER, OPERATOR, CUSTOM, VIEWER) & Closed Annual Cycle
      // -----------------------------------------------------------------------
      await t.step(
        "RBAC & Closed Cycle: OPERATOR/VIEWER denied; CUSTOM without entry:cancel succeeds KEEP_OPEN and gets 403 on CANCEL (even in closed cycle); MANAGER/OWNER succeed CANCEL; Closed cycle requires override reason",
        async () => {
          const managerToken = await inviteAndLogin({
            email: "manager018@alfa.test",
            fullName: "Gestora 018",
            role: "MANAGER",
            permissions: [
              "org:read",
              "context:read",
              "category:read",
              "account:read",
              "entry:read",
              "entry:create",
              "entry:settle",
              "entry:reverse",
              "entry:cancel",
              "cycle:read",
              "cycle:override_closed",
            ],
          });

          const operatorToken = await inviteAndLogin({
            email: "operator018@alfa.test",
            fullName: "Operador 018",
            role: "OPERATOR",
            permissions: [
              "org:read",
              "context:read",
              "category:read",
              "account:read",
              "entry:read",
              "entry:create",
              "entry:settle",
              "entry:ignore",
            ],
          });

          const customToken = await inviteAndLogin({
            email: "custom018@alfa.test",
            fullName: "Custom Reverse Only",
            role: "CUSTOM",
            permissions: [
              "org:read",
              "context:read",
              "category:read",
              "account:read",
              "entry:read",
              "entry:create",
              "entry:settle",
              "entry:reverse",
              "cycle:override_closed",
            ],
          });

          const viewerToken = await inviteAndLogin({
            email: "viewer018@alfa.test",
            fullName: "Viewer 018",
            role: "VIEWER",
            permissions: ["org:read", "context:read", "entry:read"],
          });

          const createPaid = async (desc: string, competenceDate: string) => {
            const r = await callApi(app, `/api/v1/contexts/${ctxId}/entries`, {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: desc,
                plannedAmountMinor: 15_000,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: subMultiExp.id,
                competenceDate,
                dueDate: competenceDate,
                immediateSettlement: {
                  accountId: brlAccount.id,
                  settledAmountMinor: 15_000,
                  settlementDate: competenceDate,
                },
              },
            });
            assertEquals(r.status, 201);
            return r.json.data as FinancialEntryDto;
          };

          const eOpen = await createPaid("Despesa RBAC", "2026-12-15");

          // OPERATOR & VIEWER denied on KEEP_OPEN and CANCEL
          for (const tok of [operatorToken, viewerToken]) {
            for (const act of ["KEEP_OPEN", "CANCEL"]) {
              const denied = await callApi(
                app,
                `/api/v1/entries/${eOpen.id}/reverse`,
                {
                  method: "POST",
                  token: tok,
                  orgId,
                  body: { reason: "Sem permissão", postReversalAction: act },
                },
              );
              assertEquals(denied.status, 403);
            }
          }

          // CUSTOM (entry:reverse without entry:cancel) gets 403 on CANCEL, succeeds on KEEP_OPEN
          const customCancel = await callApi(
            app,
            `/api/v1/entries/${eOpen.id}/reverse`,
            {
              method: "POST",
              token: customToken,
              orgId,
              body: { reason: "Sem cancel", postReversalAction: "CANCEL" },
            },
          );
          assertEquals(customCancel.status, 403);

          const customKeep = await callApi(
            app,
            `/api/v1/entries/${eOpen.id}/reverse`,
            {
              method: "POST",
              token: customToken,
              orgId,
              body: {
                reason: "Com reverse ok",
                postReversalAction: "KEEP_OPEN",
              },
            },
          );
          assertEquals(customKeep.status, 200);
          assertEquals(
            (customKeep.json.data as { entry: FinancialEntryDto }).entry.status,
            "PENDING",
          );

          // MANAGER can CANCEL
          const eMgr = await createPaid("Despesa Manager", "2026-12-16");
          const mgrCancel = await callApi(
            app,
            `/api/v1/entries/${eMgr.id}/reverse`,
            {
              method: "POST",
              token: managerToken,
              orgId,
              body: {
                reason: "Cancelado pelo gestor",
                postReversalAction: "CANCEL",
              },
            },
          );
          assertEquals(mgrCancel.status, 200);
          assertEquals(
            (mgrCancel.json.data as { entry: FinancialEntryDto }).entry.status,
            "CANCELLED",
          );

          // Closed annual cycle 2025
          assertEquals(
            (await callApi(app, `/api/v1/contexts/${ctxId}/annual-cycles`, {
              method: "POST",
              token: ownerToken,
              orgId,
              body: { year: 2025 },
            })).status,
            201,
          );

          const e2025 = await createPaid("Despesa Ano 2025", "2025-10-10");
          const e2025Open = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: "Obrigação Parcial 2025",
                plannedAmountMinor: 20_000,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: subMultiExp.id,
                competenceDate: "2025-11-10",
                dueDate: "2025-11-20",
              },
            },
          );
          assertEquals(e2025Open.status, 201);
          const e2025OpenDto = e2025Open.json.data as FinancialEntryDto;
          assertEquals(
            (await callApi(app, `/api/v1/entries/${e2025OpenDto.id}/settle`, {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                accountId: brlAccount.id,
                amountMinor: 5_000,
                settlementDate: "2025-11-15",
                mode: "PARTIAL",
              },
            })).status,
            200,
          );

          // Also verify prepare-closure openObligations carry batch settlement metadata
          const prep = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/annual-cycles/2025/prepare-closure`,
            { method: "POST", token: ownerToken, orgId, body: {} },
          );
          assertEquals(prep.status, 200);
          const openObligations = (prep.json.data as {
            openObligations: FinancialEntryDto[];
          }).openObligations;
          const partialObl = openObligations.find((o) =>
            o.id === e2025OpenDto.id
          )!;
          assertExists(partialObl);
          assertEquals(partialObl.activeSettlementCount, 1);
          assertEquals(partialObl.latestSettlementAmountMinor, 5_000);
          assertEquals(partialObl.hasLinkedReserveMovement, false);

          assertEquals(
            (await callApi(
              app,
              `/api/v1/contexts/${ctxId}/annual-cycles/2025/confirm-close`,
              { method: "POST", token: ownerToken, orgId, body: {} },
            )).status,
            200,
          );

          // Fail-fast: CUSTOM without entry:cancel MUST get 403 BEFORE closedCycleGuard (no 422!)
          const customClosedCancel = await callApi(
            app,
            `/api/v1/entries/${e2025.id}/reverse`,
            {
              method: "POST",
              token: customToken,
              orgId,
              body: {
                reason: "Tentativa custom ano fechado",
                postReversalAction: "CANCEL",
              },
            },
          );
          assertEquals(customClosedCancel.status, 403);

          // OWNER without closedCycleOverrideReason -> 422 CLOSED_CYCLE_JUSTIFICATION_REQUIRED (zero writes)
          const ownerNoOverride = await callApi(
            app,
            `/api/v1/entries/${e2025.id}/reverse`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                reason: "Sem justificativa de ano fechado",
                postReversalAction: "CANCEL",
              },
            },
          );
          assertEquals(ownerNoOverride.status, 422);
          assertEquals(
            (ownerNoOverride.json.error as Record<string, string>).code,
            "CLOSED_CYCLE_JUSTIFICATION_REQUIRED",
          );

          const e2025RevCount = await adminDb!.sql<Array<{ cnt: number }>>`
            SELECT COUNT(*)::int AS cnt FROM ledger_movements
            WHERE financial_entry_id = ${e2025.id}::uuid AND movement_type = 'REVERSAL'
          `;
          assertEquals(e2025RevCount[0].cnt, 0);

          // OWNER WITH closedCycleOverrideReason -> 200 OK
          const ownerClosedOk = await callApi(
            app,
            `/api/v1/entries/${e2025.id}/reverse`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                reason: "Estorno autorizado 2025",
                postReversalAction: "CANCEL",
                closedCycleOverrideReason:
                  "Retificação contábil autorizada do exercício 2025",
              },
            },
          );
          assertEquals(ownerClosedOk.status, 200);
          const e2025After = (ownerClosedOk.json.data as {
            entry: FinancialEntryDto;
          }).entry;
          assertEquals(e2025After.status, "CANCELLED");
          assertEquals(e2025After.lastSettlementDate, null);
          assertEquals(
            e2025After.closedCycleOverrideReason,
            "Retificação contábil autorizada do exercício 2025",
          );
        },
      );

      // -----------------------------------------------------------------------
      // Step 4: Linked Reserves + Idempotency-Key preserving warnings
      // -----------------------------------------------------------------------
      await t.step(
        "Linked Reserves & Idempotency-Key: LedgerService emits ENTRY_REVERSAL_LINKED_RESERVE (preserved on idempotent replay, 409 on payload mismatch); ReserveService keeps KEEP_OPEN and suppresses ENTRY_REVERSAL_LINKED_RESERVE",
        async () => {
          // Create linked reserve on brlAccount and contribute 200_000
          const resCreate = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/reserves`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                name: "Reserva Viagem 018",
                linkedAccountId: brlAccount.id,
                targetAmountMinor: 500_000,
                initialContribution: {
                  mode: "VIRTUAL",
                  amountMinor: 200_000,
                  movementDate: "2026-12-30",
                  notes: "Saldo inicial reserva",
                },
              },
            },
          );
          assertEquals(resCreate.status, 201);
          const reserveId = (resCreate.json.data as { id: string }).id;

          // Utilize reserve in a new expense -> Entry 1 (reversed via LedgerService)
          const util1 = await callApi(
            app,
            `/api/v1/reserves/${reserveId}/utilize-expense`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                reserveAmountMinor: 50_000,
                totalSettlementAmountMinor: 50_000,
                paymentAccountId: brlAccount.id,
                settlementDate: "2026-12-30",
                mode: "FINAL",
                newExpense: {
                  description: "Hotel Reserva 1",
                  categoryId: expRoot.id,
                  subcategoryId: subMultiExp.id,
                  competenceDate: "2026-12-30",
                  dueDate: "2026-12-30",
                },
              },
            },
          );
          assertEquals(util1.status, 201);
          const entry1 = (util1.json.data as { entry: FinancialEntryDto })
            .entry;

          // Check listEntries reports hasLinkedReserveMovement === true
          const listCheck = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries?search=Hotel%20Reserva%201`,
            { token: ownerToken, orgId },
          );
          assertEquals(listCheck.status, 200);
          const listedEntry1 = (listCheck.json.data as FinancialEntryDto[])[0];
          assertEquals(listedEntry1.hasLinkedReserveMovement, true);

          // Reverse via LedgerService with Idempotency-Key + CANCEL
          const revKey = "task018-rev-idem-001";
          const rev1 = await callApi(
            app,
            `/api/v1/entries/${entry1.id}/reverse`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              idempotencyKey: revKey,
              body: {
                reason: "Cancelado pelo menu Lançamentos",
                postReversalAction: "CANCEL",
              },
            },
          );
          assertEquals(rev1.status, 200);
          const rev1Warnings = ((rev1.json.meta as Record<string, unknown>)
            .warnings ?? []) as FinancialWarning[];
          const linkedWarn = rev1Warnings.find((w) =>
            w.code === "ENTRY_REVERSAL_LINKED_RESERVE"
          );
          assertExists(linkedWarn);
          assertEquals(linkedWarn.metadata?.entryId, entry1.id);
          assertEquals(linkedWarn.metadata?.activeReserveMovementCount, 1);

          // Replay with SAME Idempotency-Key and SAME payload -> 200 preserving warnings!
          const rev1Replay = await callApi(
            app,
            `/api/v1/entries/${entry1.id}/reverse`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              idempotencyKey: revKey,
              body: {
                reason: "Cancelado pelo menu Lançamentos",
                postReversalAction: "CANCEL",
              },
            },
          );
          assertEquals(rev1Replay.status, 200);
          assertEquals(
            (rev1Replay.json.data as { reversalMovement: LedgerMovementDto })
              .reversalMovement.id,
            (rev1.json.data as { reversalMovement: LedgerMovementDto })
              .reversalMovement.id,
          );
          const replayWarnings = ((rev1Replay.json.meta as Record<
            string,
            unknown
          >).warnings ?? []) as FinancialWarning[];
          assert(
            replayWarnings.some((w) =>
              w.code === "ENTRY_REVERSAL_LINKED_RESERVE"
            ),
            "Idempotent replay MUST preserve ENTRY_REVERSAL_LINKED_RESERVE warning",
          );

          // Replay with SAME Idempotency-Key and DIFFERENT payload -> 409 CONFLICT
          const rev1Mismatch = await callApi(
            app,
            `/api/v1/entries/${entry1.id}/reverse`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              idempotencyKey: revKey,
              body: {
                reason: "Cancelado pelo menu Lançamentos",
                postReversalAction: "KEEP_OPEN",
              },
            },
          );
          assertEquals(rev1Mismatch.status, 409);

          // Utilize reserve in Entry 2, then reverse via ReserveService with alsoReverseLinkedEntry: true
          const util2 = await callApi(
            app,
            `/api/v1/reserves/${reserveId}/utilize-expense`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                reserveAmountMinor: 40_000,
                totalSettlementAmountMinor: 40_000,
                paymentAccountId: brlAccount.id,
                settlementDate: "2026-12-30",
                mode: "FINAL",
                newExpense: {
                  description: "Passeio Reserva 2",
                  categoryId: expRoot.id,
                  subcategoryId: subMultiExp.id,
                  competenceDate: "2026-12-30",
                  dueDate: "2026-12-30",
                },
              },
            },
          );
          assertEquals(util2.status, 201);
          const util2Data = util2.json.data as {
            movement: { id: string };
            entry: FinancialEntryDto;
          };

          const revReserve = await callApi(
            app,
            `/api/v1/reserves/${reserveId}/movements/${util2Data.movement.id}/reverse`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                reason: "Estorno vindo da tela de Reservas",
                alsoReverseLinkedEntry: true,
              },
            },
          );
          assertEquals(revReserve.status, 200);
          const resRevWarnings = ((revReserve.json.meta as Record<
            string,
            unknown
          >).warnings ?? []) as FinancialWarning[];
          assert(
            !resRevWarnings.some((w) =>
              w.code === "ENTRY_REVERSAL_LINKED_RESERVE"
            ),
            "ReserveService reversal MUST suppress ENTRY_REVERSAL_LINKED_RESERVE warning",
          );

          // Linked entry was kept open (PENDING) with lastSettlementDate === null
          const checkEntry2 = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries?search=Passeio%20Reserva%202`,
            { token: ownerToken, orgId },
          );
          const e2After = (checkEntry2.json.data as FinancialEntryDto[])[0];
          assertEquals(e2After.status, "PENDING");
          assertEquals(e2After.settledAmountMinor, 0);
          assertEquals(e2After.lastSettlementDate, null);
        },
      );

      // -----------------------------------------------------------------------
      // Step 5: Revenue Indexation (INCOME base & PERCENTAGE_OF_REVENUE expense), RECURRENCE & COMMITMENT
      // -----------------------------------------------------------------------
      await t.step(
        "Revenue Indexation, Recurrence & Commitment: base INCOME reverse+CANCEL recalculates dependents; indexed expense reverse+CANCEL auto-resolves OPEN divergence; RECURRENCE reverse+CANCEL is not recreated by reconciliation; COMMITMENT installment reverse+CANCEL succeeds",
        async () => {
          // 5A. Base INCOME settled -> reverse + CANCEL
          const incRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                entryKind: "INCOME",
                description: "Honorários Base 018",
                plannedAmountMinor: 100_000,
                currencyCode: "BRL",
                categoryId: incRoot.id,
                subcategoryId: subMultiInc.id,
                competenceDate: "2026-12-01",
                dueDate: "2026-12-10",
                immediateSettlement: {
                  accountId: brlAccount.id,
                  settledAmountMinor: 100_000,
                  settlementDate: "2026-12-10",
                },
              },
            },
          );
          assertEquals(incRes.status, 201);
          const baseIncome = incRes.json.data as FinancialEntryDto;

          // Open indexed expense (10% = 10_000)
          const idxOpenRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: "Comissão Aberta 018",
                amountMode: "PERCENTAGE_OF_REVENUE",
                indexation: {
                  percentageBps: 1000,
                  targetType: "ENTRY",
                  baseEntryId: baseIncome.id,
                },
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: subMultiExp.id,
                competenceDate: "2026-12-01",
                dueDate: "2026-12-20",
              },
            },
          );
          assertEquals(idxOpenRes.status, 201);
          const idxOpen = idxOpenRes.json.data as FinancialEntryDto;
          assertEquals(idxOpen.plannedAmountMinor, 10_000);

          // Paid indexed expense (5% = 5_000)
          const idxPaidRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: "Taxa Paga 018",
                amountMode: "PERCENTAGE_OF_REVENUE",
                indexation: {
                  percentageBps: 500,
                  targetType: "ENTRY",
                  baseEntryId: baseIncome.id,
                },
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: subMultiExp.id,
                competenceDate: "2026-12-01",
                dueDate: "2026-12-20",
                immediateSettlement: {
                  accountId: brlAccount.id,
                  settledAmountMinor: 5_000,
                  settlementDate: "2026-12-15",
                },
              },
            },
          );
          assertEquals(idxPaidRes.status, 201);
          const idxPaid = idxPaidRes.json.data as FinancialEntryDto;

          // Reverse + CANCEL base INCOME -> open indexed expense drops to 0, paid gets OPEN divergence
          const revBaseInc = await callApi(
            app,
            `/api/v1/entries/${baseIncome.id}/reverse`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                reason: "Receita estornada e cancelada",
                postReversalAction: "CANCEL",
              },
            },
          );
          assertEquals(revBaseInc.status, 200);
          const baseWarnings = ((revBaseInc.json.meta as Record<
            string,
            unknown
          >).warnings ?? []) as FinancialWarning[];
          assert(
            baseWarnings.some((w) =>
              w.code === "INDEXED_EXPENSE_POST_PAYMENT_DIVERGENCE"
            ),
          );

          const checkIdxRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries?from=2026-12-01&to=2026-12-31&dateField=competence`,
            { token: ownerToken, orgId },
          );
          const entriesAfterBase = checkIdxRes.json.data as FinancialEntryDto[];
          const idxOpenAfter = entriesAfterBase.find((e) =>
            e.id === idxOpen.id
          )!;
          const idxPaidAfter = entriesAfterBase.find((e) =>
            e.id === idxPaid.id
          )!;
          assertEquals(idxOpenAfter.plannedAmountMinor, 0);
          assertEquals(idxOpenAfter.indexation?.awaitingBaseRevenue, true);
          assertExists(idxPaidAfter.indexation?.openDivergenceId);

          // 5B. Reverse + CANCEL paid indexed expense -> auto-resolves its OPEN divergence!
          const revIdxPaid = await callApi(
            app,
            `/api/v1/entries/${idxPaid.id}/reverse`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                reason: "Despesa indexada desfeita em definitivo",
                postReversalAction: "CANCEL",
              },
            },
          );
          assertEquals(revIdxPaid.status, 200);
          assertEquals(
            (revIdxPaid.json.data as { entry: FinancialEntryDto }).entry.status,
            "CANCELLED",
          );

          const divRows = await adminDb!.sql<
            Array<{ status: string; difference_minor: string }>
          >`
            SELECT status, difference_minor::text
            FROM indexed_expense_divergences
            WHERE organization_id = ${orgId}::uuid
              AND expense_entry_id = ${idxPaid.id}::uuid
          `;
          assertEquals(divRows.length, 1);
          assertEquals(divRows[0].status, "AUTO_RESOLVED");
          assertEquals(divRows[0].difference_minor, "0");

          // 5C. RECURRENCE: settle Dec/2026, reverse + CANCEL -> reconciliation does NOT recreate Dec/2026
          const subRec = await createSubcat(
            "Streaming Recorrente 018",
            "EXPENSE",
            expRoot.id,
            false,
          );
          const recRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/recurrences`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: "Streaming Mensal",
                accountNature: "FIXED_CONTRACT",
                defaultAmountMinor: 5_990,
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
          assertEquals(recRes.status, 201);
          const rule = recRes.json.data as RecurrenceRuleDto;

          assertEquals(
            (await callApi(app, `/api/v1/recurrences/${rule.id}/generate`, {
              method: "POST",
              token: ownerToken,
              orgId,
              body: { fromDate: "2026-12-01", toDate: "2027-01-31" },
            })).status,
            200,
          );

          const recDetail1 = await callApi(
            app,
            `/api/v1/recurrences/${rule.id}`,
            { token: ownerToken, orgId },
          );
          const occs = (recDetail1.json.data as RecurrenceDetailDto)
            .occurrences;
          const decOcc = occs.find((o) =>
            o.competenceDate.startsWith("2026-12")
          )!;
          assertExists(decOcc);

          // Settle Dec/2026 occurrence then reverse + CANCEL
          assertEquals(
            (await callApi(app, `/api/v1/entries/${decOcc.id}/settle`, {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                accountId: brlAccount.id,
                amountMinor: 5_990,
                settlementDate: "2026-12-10",
                mode: "FINAL",
              },
            })).status,
            200,
          );

          const revRec = await callApi(
            app,
            `/api/v1/entries/${decOcc.id}/reverse`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                reason: "Cobrança indevida em dezembro",
                postReversalAction: "CANCEL",
              },
            },
          );
          assertEquals(revRec.status, 200);
          assertEquals(
            (revRec.json.data as { entry: FinancialEntryDto }).entry.status,
            "CANCELLED",
          );

          // Reconcile must NOT recreate Dec/2026
          const reconcileRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/recurrences/reconcile`,
            { method: "POST", token: ownerToken, orgId, body: {} },
          );
          assertEquals(reconcileRes.status, 200);
          assertEquals(
            (reconcileRes.json.data as ReconcileRecurrencesResponse)
              .generatedCount,
            0,
          );

          const recDetail2 = await callApi(
            app,
            `/api/v1/recurrences/${rule.id}`,
            { token: ownerToken, orgId },
          );
          const recDetail2Data = recDetail2.json.data as RecurrenceDetailDto;
          assertEquals(recDetail2Data.rule.status, "ACTIVE");
          const decOccsAfter = recDetail2Data.occurrences.filter((o) =>
            o.competenceDate.startsWith("2026-12")
          );
          assertEquals(decOccsAfter.length, 1);
          assertEquals(decOccsAfter[0].status, "CANCELLED");

          // 5D. COMMITMENT: settle installment #1 then reverse + CANCEL
          const comRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/commitments`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                name: "Parcelamento 018",
                commitmentType: "DIRECT_INSTALLMENT",
                direction: "PAYABLE",
                totalAmountMinor: 40_000,
                installmentsCount: 2,
                nominalDay: 15,
                currencyCode: "BRL",
                startDate: "2026-12-15",
                categoryId: expRoot.id,
                subcategoryId: subMultiExp.id,
              },
            },
          );
          assertEquals(comRes.status, 201);
          const comDetail = comRes.json.data as CommitmentDetailDto;
          const comDetailRes = await callApi(
            app,
            `/api/v1/commitments/${comDetail.commitment.id}`,
            { token: ownerToken, orgId },
          );
          assertEquals(comDetailRes.status, 200);
          const comEntries = (comDetailRes.json.data as CommitmentDetailDto)
            .installments;
          const inst1 = comEntries[0];

          assertEquals(
            (await callApi(app, `/api/v1/entries/${inst1.id}/settle`, {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                accountId: brlAccount.id,
                amountMinor: inst1.plannedAmountMinor,
                settlementDate: "2026-12-15",
                mode: "FINAL",
              },
            })).status,
            200,
          );

          const revInst1 = await callApi(
            app,
            `/api/v1/entries/${inst1.id}/reverse`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                reason: "Parcela quitada direto no credor",
                postReversalAction: "CANCEL",
              },
            },
          );
          assertEquals(revInst1.status, 200);
          assertEquals(
            (revInst1.json.data as { entry: FinancialEntryDto }).entry.status,
            "CANCELLED",
          );
        },
      );

      // -----------------------------------------------------------------------
      // Step 6: Concurrency race — settleEntry vs reverseEntry(CANCEL)
      // -----------------------------------------------------------------------
      await t.step(
        "Concurrency: parallel settleEntry vs reverseEntry(CANCEL) never leaves CANCELLED with settledAmountMinor > 0",
        async () => {
          const entryRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: "Teste Concorrência 018",
                plannedAmountMinor: 100_000,
                currencyCode: "BRL",
                categoryId: expRoot.id,
                subcategoryId: subMultiExp.id,
                competenceDate: "2026-12-20",
                dueDate: "2026-12-30",
              },
            },
          );
          assertEquals(entryRes.status, 201);
          const entry = entryRes.json.data as FinancialEntryDto;

          const s1 = await callApi(app, `/api/v1/entries/${entry.id}/settle`, {
            method: "POST",
            token: ownerToken,
            orgId,
            body: {
              accountId: brlAccount.id,
              amountMinor: 50_000,
              settlementDate: "2026-12-20",
              mode: "PARTIAL",
            },
          });
          assertEquals(s1.status, 200);
          const mov1Id = (s1.json.data as { movement: LedgerMovementDto })
            .movement.id;

          const [pSettle, pReverse] = await Promise.all([
            callApi(app, `/api/v1/entries/${entry.id}/settle`, {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                accountId: brlAccount.id,
                amountMinor: 50_000,
                settlementDate: "2026-12-30",
                mode: "FINAL",
              },
            }),
            callApi(app, `/api/v1/entries/${entry.id}/reverse`, {
              method: "POST",
              token: ownerToken,
              orgId,
              body: {
                ledgerMovementId: mov1Id,
                reason: "Concorrência estorno+cancelamento",
                postReversalAction: "CANCEL",
              },
            }),
          ]);

          const outcomes = [pSettle.status, pReverse.status];
          assert(
            (outcomes[0] === 200 && outcomes[1] === 422) ||
              (outcomes[0] === 422 && outcomes[1] === 200),
            `Expected mutually exclusive outcome [200, 422], got ${
              JSON.stringify(outcomes)
            }`,
          );

          const [row] = await adminDb!.sql<
            Array<{ status: string; settled_amount_minor: string }>
          >`
            SELECT status, settled_amount_minor::text
            FROM financial_entries
            WHERE id = ${entry.id}::uuid
          `;
          assert(
            !(row.status === "CANCELLED" &&
              Number(row.settled_amount_minor) > 0),
            "Invariant violated: CANCELLED entry has settled_amount_minor > 0",
          );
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

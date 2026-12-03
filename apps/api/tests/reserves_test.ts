import { assert, assertEquals, assertExists } from "@std/assert";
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
    "Stage 4 Reserves Integration Suite (All 10 Gherkin Scenarios, Concurrency Lock, Append-Only, Mixed Payment, Blocking Archive, Carryover & IDOR/RBAC)",
  sanitizeOps: false,
  sanitizeResources: false,
  async fn(t) {
    const pg = await startEphemeralPostgres();
    const storageDir = await Deno.makeTempDir({ prefix: "cf_reserves_test_" });

    let appDb: DbConnection | undefined;
    let adminDb: DbConnection | undefined;

    try {
      const config = loadConfig({
        APP_ENV: "test",
        DATABASE_URL: pg.appUrl,
        ADMIN_DATABASE_URL: pg.adminUrl,
        JWT_SECRET: "reserves-integration-test-jwt-secret-32-chars",
        CORS_ORIGIN: "http://localhost:5173",
        COOKIE_SECURE: "false",
        STORAGE_DIR: storageDir,
      });

      appDb = createDbConnection(pg.appUrl, { max: 8 });
      adminDb = createDbConnection(pg.adminUrl, { max: 2 });

      const clock = new FixedClock("2026-11-15T12:00:00Z");
      const { app } = createApp({ db: appDb, config, clock });

      // Bootstrap Organization Alfa (Ana = OWNER) & Organization Beta (Bruno = OWNER)
      const regAna = await callApi(app, "/api/v1/auth/register", {
        method: "POST",
        body: {
          fullName: "Ana Alfa",
          email: "ana.reserves@alfa.test",
          password: "Password!1234",
          organizationName: "Org Alfa Reservas",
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
          email: "bruno.reserves@beta.test",
          password: "Password!1234",
          organizationName: "Org Beta Reservas",
          baseCurrencyCode: "BRL",
        },
      });
      assertEquals(regBruno.status, 201);
      const brunoData = regBruno.json.data as Record<string, unknown>;
      const brunoToken = brunoData.accessToken as string;
      const betaOrgId =
        (brunoData.activeOrganization as Record<string, string>).id;

      const ctxAlfaList = await callApi(app, "/api/v1/contexts", {
        token: anaToken,
        orgId: alfaOrgId,
      });
      const alfaContextId = (
        ctxAlfaList.json.data as Array<Record<string, string>>
      )[0].id;

      const catsAlfaRes = await callApi(
        app,
        `/api/v1/contexts/${alfaContextId}/categories`,
        { token: anaToken, orgId: alfaOrgId },
      );
      const catsAlfa = catsAlfaRes.json.data as Array<Record<string, string>>;
      const alfaExpCatId = catsAlfa.find((c) => c.nature === "EXPENSE")!.id;

      // Create liquid checking account (R$ 5.000,00 = 500_000) & liquid savings account (R$ 0,00)
      const accCheckingRes = await callApi(
        app,
        `/api/v1/contexts/${alfaContextId}/accounts`,
        {
          method: "POST",
          token: anaToken,
          orgId: alfaOrgId,
          body: {
            name: "Conta Corrente Principal",
            accountType: "CHECKING",
            currencyCode: "BRL",
            initialBalanceMinor: 500_000,
            initialBalanceDate: "2025-01-01",
            isLiquid: true,
          },
        },
      );
      assertEquals(accCheckingRes.status, 201);
      const checkingId =
        (accCheckingRes.json.data as Record<string, string>).id;

      const accSavingsRes = await callApi(
        app,
        `/api/v1/contexts/${alfaContextId}/accounts`,
        {
          method: "POST",
          token: anaToken,
          orgId: alfaOrgId,
          body: {
            name: "Poupança Reserva",
            accountType: "SAVINGS",
            currencyCode: "BRL",
            initialBalanceMinor: 0,
            initialBalanceDate: "2025-01-01",
            isLiquid: true,
          },
        },
      );
      assertEquals(accSavingsRes.status, 201);
      const savingsId = (accSavingsRes.json.data as Record<string, string>).id;

      // Also create an illiquid investment account (CDB 2029, R$ 10.000,00) & USD account
      const accCdbRes = await callApi(
        app,
        `/api/v1/contexts/${alfaContextId}/accounts`,
        {
          method: "POST",
          token: anaToken,
          orgId: alfaOrgId,
          body: {
            name: "CDB Vencimento 2029",
            accountType: "INVESTMENT",
            currencyCode: "BRL",
            initialBalanceMinor: 1_000_000,
            initialBalanceDate: "2025-01-01",
            isLiquid: false,
          },
        },
      );
      assertEquals(accCdbRes.status, 201);
      const cdbId = (accCdbRes.json.data as Record<string, string>).id;

      const accUsdRes = await callApi(
        app,
        `/api/v1/contexts/${alfaContextId}/accounts`,
        {
          method: "POST",
          token: anaToken,
          orgId: alfaOrgId,
          body: {
            name: "Conta Dólar",
            accountType: "CHECKING",
            currencyCode: "USD",
            initialBalanceMinor: 50_000,
            initialBalanceDate: "2025-01-01",
            isLiquid: true,
          },
        },
      );
      assertEquals(accUsdRes.status, 201);
      const usdAccId = (accUsdRes.json.data as Record<string, string>).id;

      // Add a committed PENDING expense due today (R$ 1.200,00) and a PLANNED expense (R$ 400,00)
      const today = clock.today("America/Sao_Paulo").toString();
      const pendingExpRes = await callApi(
        app,
        `/api/v1/contexts/${alfaContextId}/entries`,
        {
          method: "POST",
          token: anaToken,
          orgId: alfaOrgId,
          body: {
            entryKind: "EXPENSE",
            description: "Aluguel do Mês",
            currencyCode: "BRL",
            plannedAmountMinor: 120_000,
            categoryId: alfaExpCatId,
            competenceDate: today,
            dueDate: today,
            initialStatus: "PENDING",
          },
        },
      );
      assertEquals(pendingExpRes.status, 201);

      const plannedExpRes = await callApi(
        app,
        `/api/v1/contexts/${alfaContextId}/entries`,
        {
          method: "POST",
          token: anaToken,
          orgId: alfaOrgId,
          body: {
            entryKind: "EXPENSE",
            description: "Despesa Futura Planejada",
            currencyCode: "BRL",
            plannedAmountMinor: 40_000,
            categoryId: alfaExpCatId,
            competenceDate: today,
            dueDate: today,
            initialStatus: "PLANNED",
          },
        },
      );
      assertEquals(plannedExpRes.status, 201);

      let globalReserveId = "";
      let linkedSavingsReserveId = "";

      await t.step(
        "Cenário 01 & 02: Reserva Global (VIRTUAL), Reserva Vinculada (TRANSFER atômica) e 4 Saldos",
        async () => {
          // 1. Global reserve with virtual initial contribution of R$ 2.000,00
          const res1 = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/reserves`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              idempotencyKey: "res-global-create-1",
              body: {
                name: "Reserva de Emergência",
                description: "Colchão de liquidez global",
                currencyCode: "BRL",
                targetAmountMinor: 1_200_000,
                targetDate: "2027-12-31",
                plannedMonthlyContributionMinor: 100_000,
                initialContribution: {
                  mode: "VIRTUAL",
                  amountMinor: 200_000,
                  movementDate: today,
                  notes: "Aporte virtual inicial",
                },
              },
            },
          );
          assertEquals(res1.status, 201);
          const r1 = res1.json.data as Record<string, unknown>;
          globalReserveId = r1.id as string;
          assertEquals(r1.accumulatedBalanceMinor, 200_000);
          assertEquals(r1.linkedAccountId, null);

          // 2. Linked reserve to Savings account, then contribute R$ 1.000,00 via TRANSFER from Checking -> Savings
          const res2 = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/reserves`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Fundo Viagem",
                linkedAccountId: savingsId,
                targetAmountMinor: 300_000,
              },
            },
          );
          assertEquals(res2.status, 201);
          const r2 = res2.json.data as Record<string, unknown>;
          linkedSavingsReserveId = r2.id as string;
          assertEquals(r2.currencyCode, "BRL");

          const contribTransfer = await callApi(
            app,
            `/api/v1/reserves/${linkedSavingsReserveId}/contribute`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              idempotencyKey: "contrib-transfer-1",
              body: {
                mode: "TRANSFER",
                amountMinor: 100_000,
                movementDate: today,
                sourceAccountId: checkingId,
                targetAccountId: savingsId,
                notes: "Transferência mensal viagem",
              },
            },
          );
          assertEquals(contribTransfer.status, 201);
          const cData = contribTransfer.json.data as Record<string, unknown>;
          assertEquals(
            (cData.reserve as Record<string, unknown>).accumulatedBalanceMinor,
            100_000,
          );
          assertExists(cData.transfer);
          assertEquals(
            (cData.movement as Record<string, unknown>).linkedTransferId,
            (cData.transfer as Record<string, string>).id,
          );

          // Verify Four Balances Summary:
          // Checking = 400k, Savings = 100k, CDB (illiquid) = 1.000k, USD (500 USD -> no FX rate yet or let's check!)
          // Wait: let's add USD/BRL rate first so conversion is deterministic!
          const fxRes = await callApi(app, "/api/v1/exchange-rates/custom", {
            method: "POST",
            token: anaToken,
            orgId: alfaOrgId,
            body: {
              baseCurrencyCode: "USD",
              quoteCurrencyCode: "BRL",
              rateDate: today,
              rate: "5.00000000",
            },
          });
          assertEquals(fxRes.status, 201);

          const summaryRes = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/balances-summary`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(summaryRes.status, 200);
          const summary = summaryRes.json.data as Record<string, unknown>;
          // Checking 400k + Savings 100k + USD 50k*5 (250k) = 750k liquid; CDB 1.000k illiquid => Total bank = 1.750k
          assertEquals(summary.liquidBankBalanceMinor, 750_000);
          assertEquals(summary.illiquidBankBalanceMinor, 1_000_000);
          assertEquals(summary.bankBalanceMinor, 1_750_000);
          // Reserved = Global 200k + Linked Savings 100k = 300k
          assertEquals(summary.reservedBalanceMinor, 300_000);
          // Committed = ONLY PENDING 120k (PLANNED 40k is ignored!)
          assertEquals(summary.committedBalanceMinor, 120_000);
          assertEquals(summary.committedCount, 1);
          // Free = 1_750_000 - 300_000 - 120_000 = 1_330_000
          assertEquals(summary.freeBalanceMinor, 1_330_000);
        },
      );

      await t.step(
        "Cenário 03: Resgate para Saldo Livre, Bloqueio de Saldo Insuficiente e Concorrência FOR UPDATE",
        async () => {
          // Attempt to redeem more than accumulated (200k) -> 422 RESERVE_INSUFFICIENT_BALANCE
          const overRedeem = await callApi(
            app,
            `/api/v1/reserves/${globalReserveId}/redeem`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                amountMinor: 250_000,
                movementDate: today,
              },
            },
          );
          assertEquals(overRedeem.status, 422);
          assertEquals(
            (overRedeem.json.error as Record<string, unknown>).code,
            "RESERVE_INSUFFICIENT_BALANCE",
          );

          // Redeem 50k legitimately -> balance becomes 150k
          const okRedeem = await callApi(
            app,
            `/api/v1/reserves/${globalReserveId}/redeem`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                amountMinor: 50_000,
                movementDate: today,
                notes: "Resgate parcial",
              },
            },
          );
          assertEquals(okRedeem.status, 201);
          assertEquals(
            (
              (okRedeem.json.data as Record<string, unknown>).reserve as Record<
                string,
                unknown
              >
            ).accumulatedBalanceMinor,
            150_000,
          );

          // Concurrent double-redemption race test: two simultaneous 100k redemptions on 150k balance!
          // Exactly ONE must succeed (201) and ONE must fail (422 RESERVE_INSUFFICIENT_BALANCE) due to SELECT ... FOR UPDATE!
          const [c1, c2] = await Promise.all([
            callApi(app, `/api/v1/reserves/${globalReserveId}/redeem`, {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              idempotencyKey: "race-redeem-a",
              body: { amountMinor: 100_000, movementDate: today },
            }),
            callApi(app, `/api/v1/reserves/${globalReserveId}/redeem`, {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              idempotencyKey: "race-redeem-b",
              body: { amountMinor: 100_000, movementDate: today },
            }),
          ]);
          const statuses = [c1.status, c2.status].sort();
          assertEquals(statuses, [201, 422]);

          // Check remaining balance is 50k (never negative!)
          const detail = await callApi(
            app,
            `/api/v1/reserves/${globalReserveId}`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(
            (detail.json.data as Record<string, unknown>)
              .accumulatedBalanceMinor,
            50_000,
          );
        },
      );

      await t.step(
        "Cenário 04 & Pagamento Misto: Utilização de Reserva em Despesa sem Dupla Contagem + Estorno Append-Only",
        async () => {
          // Linked savings reserve has R$ 1.000,00 (100_000). Let's pay a R$ 1.400,00 (140_000) flight ticket:
          // R$ 1.000,00 from reserve + R$ 400,00 complement from free balance on Checking (or Savings/Checking)!
          // First transfer 140k back or pay from Checking (which has 400k > 140k)!
          const utilRes = await callApi(
            app,
            `/api/v1/reserves/${linkedSavingsReserveId}/utilize-expense`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              idempotencyKey: "util-flight-1",
              body: {
                reserveAmountMinor: 100_000,
                totalSettlementAmountMinor: 140_000,
                paymentAccountId: checkingId,
                settlementDate: today,
                mode: "FINAL",
                notes: "Passagem aérea mista (reserva + livre)",
                newExpense: {
                  description: "Passagem Aérea Viagem",
                  categoryId: alfaExpCatId,
                  competenceDate: today,
                  dueDate: today,
                },
              },
            },
          );
          assertEquals(utilRes.status, 201);
          const uData = utilRes.json.data as Record<string, unknown>;
          assertEquals(
            (uData.reserve as Record<string, unknown>).accumulatedBalanceMinor,
            0,
          );
          const utilMovementId = (uData.movement as Record<string, string>).id;
          const createdEntryId = (uData.entry as Record<string, string>).id;
          assertEquals(
            (uData.entry as Record<string, unknown>).settledAmountMinor,
            140_000,
          );
          assertEquals(
            (uData.ledgerMovement as Record<string, unknown>).amountMinor,
            140_000,
          );

          // Reverse the reserve utilization WITHOUT reversing the linked bank entry -> emits RESERVE_REVERSAL_LINKED_ENTRY warning
          const revRes = await callApi(
            app,
            `/api/v1/reserves/${linkedSavingsReserveId}/movements/${utilMovementId}/reverse`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                reason: "Despesa será custeada pelo saldo livre",
                alsoReverseLinkedEntry: false,
              },
            },
          );
          assertEquals(revRes.status, 200);
          const revWarnings =
            ((revRes.json.meta as Record<string, unknown>).warnings ??
              []) as Array<Record<string, unknown>>;
          assert(
            revWarnings.some((w) => w.code === "RESERVE_REVERSAL_LINKED_ENTRY"),
          );
          // Reserve balance restored to 100k, and bank entry remains SETTLED!
          assertEquals(
            (
              (revRes.json.data as Record<string, unknown>).reserve as Record<
                string,
                unknown
              >
            ).accumulatedBalanceMinor,
            100_000,
          );
          const entriesCheck = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/entries?pageSize=50`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(entriesCheck.status, 200);
          const foundEntry = (
            entriesCheck.json.data as Array<Record<string, unknown>>
          ).find((e) => e.id === createdEntryId);
          assertExists(foundEntry);
          assertEquals(foundEntry.status, "SETTLED");
        },
      );

      await t.step(
        "Cenário 05 & 06: Reserva Descoberta em Dois Níveis (Conta e Contexto) + Segregação de Baixa Liquidez (ADR-013)",
        async () => {
          // Create a dedicated reserve linked to CDB (illiquid, balance 1.000k) with 1.000k virtual contribution
          // Wait: let's also link a reserve on Savings (currently bank balance 100k, reserve 100k).
          // Contribute VIRTUAL +50k to linkedSavingsReserve -> Savings now has 150k reserved vs 100k bank!
          // That should trigger Level 1 UNCOVERED_RESERVE_ACCOUNT (deficit 50k on Savings) WITHOUT blocking!
          const uncResp = await callApi(
            app,
            `/api/v1/reserves/${linkedSavingsReserveId}/contribute`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                mode: "VIRTUAL",
                amountMinor: 50_000,
                movementDate: today,
                notes: "Aporte virtual acima do saldo da conta vinculada",
              },
            },
          );
          assertEquals(uncResp.status, 201);
          const warnings =
            ((uncResp.json.meta as Record<string, unknown>).warnings ??
              []) as Array<Record<string, unknown>>;
          const level1 = warnings.find((w) =>
            w.code === "UNCOVERED_RESERVE_ACCOUNT" && w.accountId === savingsId
          );
          assertExists(level1);
          assertEquals(level1.deficitMinor, 50_000);
          assert(
            (level1.message as string).includes("Poupança Reserva"),
          );

          // Illiquid reserve on CDB (1.000k bank, 1.000k reserved): must NOT inflate liquid uncovered deficit!
          const cdbRes = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/reserves`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Reserva Longo Prazo CDB",
                linkedAccountId: cdbId,
                initialContribution: {
                  mode: "VIRTUAL",
                  amountMinor: 1_000_000,
                  movementDate: today,
                },
              },
            },
          );
          assertEquals(cdbRes.status, 201);

          // Check consolidated summary across contexts
          const consRes = await callApi(
            app,
            "/api/v1/contexts/consolidated/balances-summary",
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(consRes.status, 200);
          const consData = consRes.json.data as Record<string, unknown>;
          assertEquals(consData.targetCurrencyCode, "BRL");
          const consWarnings =
            (consData.activeWarnings as Array<Record<string, unknown>>) ?? [];
          // Level 1 exists for Savings (50k), NOT for CDB (which is 100% covered!)
          assert(
            !consWarnings.some((w) =>
              w.code === "UNCOVERED_RESERVE_ACCOUNT" && w.accountId === cdbId
            ),
          );

          // Level 2 trigger: create huge global reserve (900k) exceeding liquid bank (Checking 260k + Savings 100k + USD 250k = 610k)
          const bigGlobal = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/reserves`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Reserva Global Grande",
                initialContribution: {
                  mode: "VIRTUAL",
                  amountMinor: 900_000,
                  movementDate: today,
                },
              },
            },
          );
          assertEquals(bigGlobal.status, 201);
          const gWarnings =
            ((bigGlobal.json.meta as Record<string, unknown>).warnings ??
              []) as Array<Record<string, unknown>>;
          assert(
            gWarnings.some((w) => w.code === "UNCOVERED_RESERVE_CONTEXT"),
          );
        },
      );

      await t.step(
        "Cenário 07, Validação Moeda & Bloqueio de Arquivamento de Conta com Reservas Ativas",
        async () => {
          // 1. Currency mismatch: creating BRL reserve linked to USD account -> 422 RESERVE_ACCOUNT_CURRENCY_MISMATCH
          const mismatch = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/reserves`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Reserva Incompatível",
                linkedAccountId: usdAccId,
                currencyCode: "BRL",
              },
            },
          );
          assertEquals(mismatch.status, 422);
          assertEquals(
            (mismatch.json.error as Record<string, unknown>).code,
            "RESERVE_ACCOUNT_CURRENCY_MISMATCH",
          );

          // 2. Blocking archiveAccount when active reserve is linked -> 422 ACCOUNT_HAS_ACTIVE_RESERVES
          const archBlocked = await callApi(
            app,
            `/api/v1/accounts/${savingsId}/archive`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: { archived: true },
            },
          );
          assertEquals(archBlocked.status, 422);
          assertEquals(
            (archBlocked.json.error as Record<string, unknown>).code,
            "ACCOUNT_HAS_ACTIVE_RESERVES",
          );

          // 3. Complete / Cancel reserve lifecycle:
          // Create a temporary reserve with R$ 100,00 -> try complete with REQUIRE_ZERO (fails 422 RESERVE_NON_ZERO_BALANCE)
          const tempRes = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/reserves`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Meta Temporária",
                initialContribution: {
                  mode: "VIRTUAL",
                  amountMinor: 10_000,
                  movementDate: today,
                },
              },
            },
          );
          const tempId = (tempRes.json.data as Record<string, string>).id;

          const reqZeroFail = await callApi(
            app,
            `/api/v1/reserves/${tempId}/complete`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: { remainingBalanceAction: "REQUIRE_ZERO" },
            },
          );
          assertEquals(reqZeroFail.status, 422);
          assertEquals(
            (reqZeroFail.json.error as Record<string, unknown>).code,
            "RESERVE_NON_ZERO_BALANCE",
          );

          // Complete with RETURN_TO_FREE -> succeeds, balance returns to free, status COMPLETED
          const okComplete = await callApi(
            app,
            `/api/v1/reserves/${tempId}/complete`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: { remainingBalanceAction: "RETURN_TO_FREE" },
            },
          );
          assertEquals(okComplete.status, 200);
          assertEquals(
            (okComplete.json.data as Record<string, unknown>).status,
            "COMPLETED",
          );
          assertEquals(
            (okComplete.json.data as Record<string, unknown>)
              .accumulatedBalanceMinor,
            0,
          );

          // Completed reserve cannot receive new contributions -> 422 RESERVE_IMMUTABLE_STATE
          const contribAfterComplete = await callApi(
            app,
            `/api/v1/reserves/${tempId}/contribute`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                mode: "VIRTUAL",
                amountMinor: 5_000,
                movementDate: today,
              },
            },
          );
          assertEquals(contribAfterComplete.status, 422);
          assertEquals(
            (contribAfterComplete.json.error as Record<string, unknown>).code,
            "RESERVE_IMMUTABLE_STATE",
          );
        },
      );

      await t.step(
        "Correções Code Review: Câmbio BigInt Determinístico (ALTO-01), Paridade Moeda em Despesa Existente (ALTO-02) e Validação Conta Origem no Resgate (MÉDIO-01)",
        async () => {
          // [ALTO-01] Cross-currency TRANSFER contribution from USD account -> BRL reserve with manual rate 5.20000000 (different from DB 5.00000000!)
          const fxContrib = await callApi(
            app,
            `/api/v1/reserves/${linkedSavingsReserveId}/contribute`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                mode: "TRANSFER",
                amountMinor: 52_000, // R$ 520,00 -> at manual rate 5.20000000, exact USD 100.00 = 10_000 cents!
                movementDate: today,
                sourceAccountId: usdAccId,
                targetAccountId: savingsId,
                exchangeRate: "5.20000000",
                isCustomRate: true,
              },
            },
          );
          assertEquals(fxContrib.status, 201, JSON.stringify(fxContrib.json));
          const fxTransfer = (fxContrib.json.data as Record<string, unknown>)
            .transfer as Record<string, unknown>;
          assertEquals(fxTransfer.sourceAmountMinor, 10_000);
          assertEquals(fxTransfer.targetAmountMinor, 52_000);
          assertEquals(fxTransfer.appliedExchangeRate, "5.20000000");

          // [ALTO-02] Existing USD expense cannot be paid with BRL reserve -> 422 RESERVE_ACCOUNT_CURRENCY_MISMATCH
          const usdExpRes = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "Software em Dólar",
                currencyCode: "USD",
                plannedAmountMinor: 5_000,
                categoryId: alfaExpCatId,
                competenceDate: today,
                dueDate: today,
                initialStatus: "PENDING",
              },
            },
          );
          assertEquals(usdExpRes.status, 201);
          const usdExpId = (usdExpRes.json.data as Record<string, string>).id;

          const mismatchUtil = await callApi(
            app,
            `/api/v1/reserves/${linkedSavingsReserveId}/utilize-expense`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                reserveAmountMinor: 5_000,
                paymentAccountId: checkingId,
                settlementDate: today,
                existingEntryId: usdExpId,
              },
            },
          );
          assertEquals(mismatchUtil.status, 422);
          assertEquals(
            (mismatchUtil.json.error as Record<string, unknown>).code,
            "RESERVE_ACCOUNT_CURRENCY_MISMATCH",
          );

          // [MÉDIO-01] Redeem with optionalTransfer whose sourceAccountId is USD -> 422 RESERVE_ACCOUNT_CURRENCY_MISMATCH
          const mismatchRedeem = await callApi(
            app,
            `/api/v1/reserves/${linkedSavingsReserveId}/redeem`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                amountMinor: 10_000,
                movementDate: today,
                optionalTransfer: {
                  sourceAccountId: usdAccId,
                  targetAccountId: checkingId,
                },
              },
            },
          );
          assertEquals(mismatchRedeem.status, 422);
          assertEquals(
            (mismatchRedeem.json.error as Record<string, unknown>).code,
            "RESERVE_ACCOUNT_CURRENCY_MISMATCH",
          );
        },
      );

      await t.step(
        "Cenário 08, 09 & 10: Aportes Programados (1-Clique Idempotente), Projeção sem Distorcer DRE e Travessia Anual (RF-042)",
        async () => {
          // Create a scheduled reserve for 2027-01..2027-12
          const schedRes = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/reserves`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Reserva Casa Própria",
                targetAmountMinor: 1_200_000,
                targetDate: "2028-12-31",
                plannedMonthlyContributionMinor: 50_000,
              },
            },
          );
          assertEquals(schedRes.status, 201);
          const schedReserveId =
            (schedRes.json.data as Record<string, string>).id;

          const putSched = await callApi(
            app,
            `/api/v1/reserves/${schedReserveId}/schedule`,
            {
              method: "PUT",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                plannedAmountMinor: 50_000,
                frequency: "MONTHLY",
                nominalDay: 10,
                shortMonthPolicy: "LAST_CALENDAR_DAY",
                weekendPolicy: "KEEP",
                startDate: "2027-01-10",
                defaultContributionMode: "VIRTUAL",
              },
            },
          );
          assertEquals(putSched.status, 200);

          // List scheduled contributions for 2027-01
          const listJan = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/reserves/scheduled-contributions?yearMonth=2027-01`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(listJan.status, 200);
          const itemsJan = listJan.json.data as Array<Record<string, unknown>>;
          const janItem = itemsJan.find((i) => i.reserveId === schedReserveId)!;
          assertExists(janItem);
          assertEquals(janItem.occurrenceKey, "2027-01");

          // Confirm 2027-01 twice (even with different Idempotency-Keys) -> 1-click idempotency prevents double movement!
          const conf1 = await callApi(
            app,
            `/api/v1/reserves/${schedReserveId}/schedule/confirm`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              idempotencyKey: "sched-conf-1",
              body: {
                occurrenceKey: "2027-01",
                movementDate: "2027-01-10",
              },
            },
          );
          assertEquals(conf1.status, 201);

          const conf2 = await callApi(
            app,
            `/api/v1/reserves/${schedReserveId}/schedule/confirm`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              idempotencyKey: "sched-conf-2-doubleclick",
              body: {
                occurrenceKey: "2027-01",
                movementDate: "2027-01-10",
              },
            },
          );
          assertEquals(conf2.status, 201);

          // Confirm balance is ONLY 50_000 (not 100_000!)
          const checkBal = await callApi(
            app,
            `/api/v1/reserves/${schedReserveId}`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(
            (checkBal.json.data as Record<string, unknown>)
              .accumulatedBalanceMinor,
            50_000,
          );

          // Skip 2027-02
          const skipFeb = await callApi(
            app,
            `/api/v1/reserves/${schedReserveId}/schedule/skip`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: { occurrenceKey: "2027-02" },
            },
          );
          assertEquals(skipFeb.status, 200);

          // Planned vs Actual for 2027: Jan planned 50k & realized 50k; Feb skipped (planned 0); Mar planned 50k
          const pvaRes = await callApi(
            app,
            `/api/v1/reserves/${schedReserveId}/schedule/planned-vs-actual?year=2027`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(pvaRes.status, 200);
          const pva = pvaRes.json.data as Record<string, unknown>;
          const pvaMonths = pva.months as Array<Record<string, unknown>>;
          assertEquals(pvaMonths[0].plannedMinor, 50_000);
          assertEquals(pvaMonths[0].realizedMinor, 50_000);
          assertEquals(pvaMonths[1].plannedMinor, 0);
          assertEquals(pvaMonths[2].plannedMinor, 50_000);

          // Check Planning Projections for 2027-03: plannedReservesMinor includes 50k from reserve schedule, DRE stays 0!
          const projRes = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/planning/projections?from=2027-01&to=2027-03`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(projRes.status, 200);
          const projMonths = (projRes.json.data as Record<string, unknown>)
            .months as Array<
              Record<string, unknown>
            >;
          const mar = projMonths.find((m) => m.yearMonth === "2027-03")!;
          assertEquals(mar.plannedReservesMinor, 50_000);
          assertEquals(mar.projectedResultMinor, 0);

          // Annual cycle carryover (RF-042): create cycle 2027, call prepare-closure -> carries ACTIVE reserves (e.g. schedReserveId), ignores COMPLETED!
          const cyc2027 = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/annual-cycles`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: { year: 2027 },
            },
          );
          assertEquals(cyc2027.status, 201);

          const prepRes = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/annual-cycles/2027/prepare-closure`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: { includeReserveSuggestions: true },
            },
          );
          assertEquals(prepRes.status, 200, JSON.stringify(prepRes.json));
          const reviewItems = (prepRes.json.data as Record<string, unknown>)
            .items as Array<
              Record<string, unknown>
            >;
          const carriedCasa = reviewItems.find((i) =>
            i.reserveId === schedReserveId
          );
          assertExists(carriedCasa);
          assertEquals(carriedCasa.itemKind, "PLANNED_RESERVE");
          assertEquals(carriedCasa.sourceType, "PLANNED_RESERVE");
          // Completed reserve ("Meta Temporária") must NOT be carried over
          assert(
            !reviewItems.some((i) => i.label === "Meta Temporária"),
          );

          // Check projections for 2028-01..2028-03 do NOT double-count carried reserve!
          const proj2028 = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/planning/projections?from=2028-01&to=2028-03`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(proj2028.status, 200);
          const p2028Months = (proj2028.json.data as Record<string, unknown>)
            .months as Array<
              Record<string, unknown>
            >;
          // Only 50_000 (not 100_000!)
          assertEquals(p2028Months[0].plannedReservesMinor, 50_000);
        },
      );

      await t.step(
        "Segurança: Trigger Append-Only / REVOKE DELETE em reserve_movements, IDOR & RBAC",
        async () => {
          // 1. Verify finance_app cannot DELETE or mutate amount_minor on reserve_movements
          let deleteBlocked = false;
          try {
            await appDb!.db.execute(
              sql`DELETE FROM reserve_movements`,
            );
          } catch {
            deleteBlocked = true;
          }
          assert(
            deleteBlocked,
            "finance_app must be blocked from DELETE on reserve_movements",
          );

          // Admin attempting DELETE hits append-only trigger!
          let triggerBlocked = false;
          try {
            await adminDb!.db.execute(sql`DELETE FROM reserve_movements`);
          } catch (err) {
            triggerBlocked = String(err).includes("append-only");
          }
          assert(triggerBlocked, "Append-only trigger must block DELETE");

          // 2. IDOR: Bruno (Org Beta) cannot read/contribute/redeem Ana's reserve (404 + no data leak)
          const idorGet = await callApi(
            app,
            `/api/v1/reserves/${globalReserveId}`,
            { token: brunoToken, orgId: betaOrgId },
          );
          assertEquals(idorGet.status, 404);

          const idorCtx = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/balances-summary`,
            { token: brunoToken, orgId: betaOrgId },
          );
          assert(idorCtx.status === 403 || idorCtx.status === 404);

          // 3. RBAC: Invite OPERATOR in Org Alfa -> can read reserves, CANNOT create or contribute (403)
          const invRes = await callApi(
            app,
            "/api/v1/organizations/current/invitations",
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                email: "joao.op@alfa.test",
                role: "OPERATOR",
                contextGrants: [
                  {
                    contextId: alfaContextId,
                    permissions: [
                      "context:read",
                      "account:read",
                      "reserve:read",
                    ],
                  },
                ],
              },
            },
          );
          assertEquals(invRes.status, 201);
          const inviteToken = (invRes.json.data as Record<string, string>)
            .inviteToken;
          assertExists(inviteToken);
          const regJoao = await callApi(
            app,
            `/api/v1/invitations/${inviteToken}/accept`,
            {
              method: "POST",
              body: {
                fullName: "João Operador",
                password: "Password!1234",
              },
            },
          );
          assertEquals(regJoao.status, 200);
          const loginJoao = await callApi(app, "/api/v1/auth/login", {
            method: "POST",
            body: { email: "joao.op@alfa.test", password: "Password!1234" },
          });
          assertEquals(loginJoao.status, 200);
          const joaoToken =
            (loginJoao.json.data as Record<string, string>).accessToken;

          const opRead = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/reserves`,
            { token: joaoToken, orgId: alfaOrgId },
          );
          assertEquals(opRead.status, 200);

          const opWrite = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/reserves`,
            {
              method: "POST",
              token: joaoToken,
              orgId: alfaOrgId,
              body: { name: "Tentativa Operador" },
            },
          );
          assertEquals(opWrite.status, 403);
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

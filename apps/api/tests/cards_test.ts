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
    "Stage 5 Credit Cards Integration Suite (All 10 Gherkin Scenarios, PD-01..PD-06, 120x, Reopen, Reversal, RLS & IDOR/RBAC)",
  sanitizeOps: false,
  sanitizeResources: false,
  async fn(t) {
    const pg = await startEphemeralPostgres();
    const storageDir = await Deno.makeTempDir({ prefix: "cf_cards_test_" });

    let appDb: DbConnection | undefined;
    let adminDb: DbConnection | undefined;

    try {
      const config = loadConfig({
        APP_ENV: "test",
        DATABASE_URL: pg.appUrl,
        ADMIN_DATABASE_URL: pg.adminUrl,
        JWT_SECRET: "cards-integration-test-jwt-secret-32-chars",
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
          email: "ana.cards@alfa.test",
          password: "Password!1234",
          organizationName: "Org Alfa Cartões",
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
          email: "bruno.cards@beta.test",
          password: "Password!1234",
          organizationName: "Org Beta Cartões",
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

      const ctxBetaList = await callApi(app, "/api/v1/contexts", {
        token: brunoToken,
        orgId: betaOrgId,
      });
      const betaContextId = (
        ctxBetaList.json.data as Array<Record<string, string>>
      )[0].id;

      const catsAlfaRes = await callApi(
        app,
        `/api/v1/contexts/${alfaContextId}/categories`,
        { token: anaToken, orgId: alfaOrgId },
      );
      const catsAlfa = catsAlfaRes.json.data as Array<Record<string, string>>;
      const alfaExpCatId = catsAlfa.find((c) => c.nature === "EXPENSE")!.id;
      const alfaChargesCat = catsAlfa.find((c) =>
        c.systemCode === "CREDIT_CARD_CHARGES"
      );
      assertExists(
        alfaChargesCat,
        "Default category CREDIT_CARD_CHARGES must be seeded",
      );

      // Helper to create a clean context + checking account + expense category per isolated scenario
      const createIsolatedContext = async (
        name: string,
        initialBankMinor: number,
      ): Promise<
        { contextId: string; accountId: string; expenseCategoryId: string }
      > => {
        const ctxRes = await callApi(app, "/api/v1/contexts", {
          method: "POST",
          token: anaToken,
          orgId: alfaOrgId,
          body: {
            name,
            contextType: "PERSONAL",
            defaultCurrencyCode: "BRL",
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
              name: "Conta Corrente",
              accountType: "CHECKING",
              currencyCode: "BRL",
              initialBalanceMinor: initialBankMinor,
              initialBalanceDate: "2025-01-01",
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
        const cats = catsRes.json.data as Array<Record<string, string>>;
        const expenseCategoryId = cats.find((c) => c.nature === "EXPENSE")!.id;

        return { contextId, accountId, expenseCategoryId };
      };

      // Create Beta card for IDOR testing in Scenario 10
      const betaCardRes = await callApi(
        app,
        `/api/v1/contexts/${betaContextId}/credit-cards`,
        {
          method: "POST",
          token: brunoToken,
          orgId: betaOrgId,
          body: {
            name: "Cartão Beta Secreto",
            creditLimitMinor: 300_000,
            closingDay: 15,
            dueDay: 25,
          },
        },
      );
      assertEquals(betaCardRes.status, 201);
      const betaCardId = (betaCardRes.json.data as Record<string, string>).id;

      // =====================================================================
      // Cenário 01 + PD-05: Card creation, real-time limit & non-blocking warning
      // =====================================================================
      await t.step(
        "Cenário 01: Card creation, real-time limit calculation, and non-blocking limit exceeded warning (PD-05)",
        async () => {
          const { contextId, accountId, expenseCategoryId } =
            await createIsolatedContext("Cenário 01", 400_000);

          const cardRes = await callApi(
            app,
            `/api/v1/contexts/${contextId}/credit-cards`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Cartão Principal",
                issuer: "Banco Teste",
                holderName: "Ana Alfa",
                lastFourDigits: "1234",
                creditLimitMinor: 200_000,
                closingDay: 20,
                dueDay: 5,
                defaultPaymentAccountId: accountId,
                defaultMonthlyInterestRate: "12.5",
                defaultFineRate: "2.0",
                defaultIofAdditionalRate: "0.38",
                defaultIofDailyRate: "0.0082",
              },
            },
          );
          assertEquals(cardRes.status, 201);
          const card = cardRes.json.data as Record<string, unknown>;
          assertEquals(card.availableLimitMinor, 200_000);
          assertEquals(card.usedLimitMinor, 0);
          assertEquals(card.isLimitExceeded, false);

          const p1 = await callApi(
            app,
            `/api/v1/credit-cards/${card.id}/purchases`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              idempotencyKey: "c01-p1",
              body: {
                description: "Compra 1",
                originalAmountMinor: 150_000,
                installmentsCount: 1,
                purchaseDate: "2026-03-10",
                categoryId: expenseCategoryId,
              },
            },
          );
          assertEquals(p1.status, 201);
          const p1Card = (p1.json.data as Record<string, unknown>)
            .card as Record<string, unknown>;
          assertEquals(p1Card.usedLimitMinor, 150_000);
          assertEquals(p1Card.availableLimitMinor, 50_000);

          // Second purchase exceeds limit by R$ 200,00 -> MUST NOT block (201 + warning)
          const p2 = await callApi(
            app,
            `/api/v1/credit-cards/${card.id}/purchases`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              idempotencyKey: "c01-p2",
              body: {
                description: "Compra 2 Acima do Limite",
                originalAmountMinor: 70_000,
                installmentsCount: 1,
                purchaseDate: "2026-03-12",
                categoryId: expenseCategoryId,
              },
            },
          );
          assertEquals(p2.status, 201);
          const p2Card = (p2.json.data as Record<string, unknown>)
            .card as Record<string, unknown>;
          assertEquals(p2Card.usedLimitMinor, 220_000);
          assertEquals(p2Card.availableLimitMinor, -20_000);
          assertEquals(p2Card.isLimitExceeded, true);
          assertEquals(p2Card.exceededByMinor, 20_000);

          const warnings = (p2.json.meta as Record<string, unknown>)
            .warnings as Array<Record<string, unknown>>;
          assert(
            warnings.some((w) => w.code === "CREDIT_CARD_LIMIT_EXCEEDED"),
          );

          // Idempotency replay returns same purchase without duplicating
          const p2Replay = await callApi(
            app,
            `/api/v1/credit-cards/${card.id}/purchases`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              idempotencyKey: "c01-p2",
              body: {
                description: "Compra 2 Acima do Limite",
                originalAmountMinor: 70_000,
                installmentsCount: 1,
                purchaseDate: "2026-03-12",
                categoryId: expenseCategoryId,
              },
            },
          );
          assertEquals(p2Replay.status, 201);
          assertEquals(
            ((p2Replay.json.data as Record<string, unknown>).purchase as Record<
              string,
              unknown
            >).id,
            ((p2.json.data as Record<string, unknown>).purchase as Record<
              string,
              unknown
            >).id,
          );
        },
      );

      // =====================================================================
      // Cenário 02: Installments without repeating decimals + multi-year + 120x
      // =====================================================================
      await t.step(
        "Cenário 02: Installments (3x R$100 residual on 1st, 6x crossing 2026->2027, 120x bulk) & projections",
        async () => {
          const { contextId, expenseCategoryId } = await createIsolatedContext(
            "Cenário 02",
            500_000,
          );

          const cardRes = await callApi(
            app,
            `/api/v1/contexts/${contextId}/credit-cards`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Cartão Parcelas",
                creditLimitMinor: 500_000,
                closingDay: 25,
                dueDay: 5,
              },
            },
          );
          assertEquals(cardRes.status, 201);
          const cardId = (cardRes.json.data as Record<string, string>).id;

          // Smartphone R$ 100,00 in 3x on 2026-11-10 -> Dec/2026, Jan/2027, Feb/2027
          const phoneRes = await callApi(
            app,
            `/api/v1/credit-cards/${cardId}/purchases`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                description: "Smartphone",
                originalAmountMinor: 10_000,
                installmentsCount: 3,
                purchaseDate: "2026-11-10",
                categoryId: expenseCategoryId,
              },
            },
          );
          assertEquals(phoneRes.status, 201);
          const phoneItems = (phoneRes.json.data as Record<string, unknown>)
            .items as Array<Record<string, unknown>>;
          assertEquals(phoneItems.map((i) => i.amountMinor), [
            3_334,
            3_333,
            3_333,
          ]);

          // Notebook R$ 1.200,00 in 6x on 2026-11-10 -> Dec/2026 .. May/2027
          const nbRes = await callApi(
            app,
            `/api/v1/credit-cards/${cardId}/purchases`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                description: "Notebook",
                originalAmountMinor: 120_000,
                installmentsCount: 6,
                purchaseDate: "2026-11-10",
                categoryId: expenseCategoryId,
              },
            },
          );
          assertEquals(nbRes.status, 201);
          const nbCard = (nbRes.json.data as Record<string, unknown>)
            .card as Record<string, unknown>;
          assertEquals(nbCard.availableLimitMinor, 370_000);

          // Check invoices across 2026-12 .. 2027-05
          const invsRes = await callApi(
            app,
            `/api/v1/credit-cards/${cardId}/invoices?fromYearMonth=2026-12&toYearMonth=2027-05`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(invsRes.status, 200);
          const invs = invsRes.json.data as Array<Record<string, unknown>>;
          assertEquals(
            invs.map((i) => ({
              ym: i.referenceYearMonth,
              total: i.totalAmountMinor,
            })),
            [
              { ym: "2026-12", total: 23_334 },
              { ym: "2027-01", total: 23_333 },
              { ym: "2027-02", total: 23_333 },
              { ym: "2027-03", total: 20_000 },
              { ym: "2027-04", total: 20_000 },
              { ym: "2027-05", total: 20_000 },
            ],
          );

          // Projections in 2027 reflect exact installments without duplication
          const projRes = await callApi(
            app,
            `/api/v1/contexts/${contextId}/planning/projections?from=2026-11&to=2027-06`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(projRes.status, 200);
          const months = (projRes.json.data as Record<string, unknown>)
            .months as Array<Record<string, unknown>>;
          assertEquals(
            months.find((m) => m.yearMonth === "2026-12")?.plannedExpenseMinor,
            23_334,
          );
          assertEquals(
            months.find((m) => m.yearMonth === "2027-05")?.plannedExpenseMinor,
            20_000,
          );
          assertEquals(
            months.find((m) => m.yearMonth === "2027-06")?.plannedExpenseMinor,
            0,
          );

          // Also verify 120x installment purchase works fast and sums to exact cent
          const p120Res = await callApi(
            app,
            `/api/v1/credit-cards/${cardId}/purchases`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                description: "Compra 120x",
                originalAmountMinor: 1_000_000,
                installmentsCount: 120,
                purchaseDate: "2027-06-10",
                categoryId: expenseCategoryId,
              },
            },
          );
          assertEquals(p120Res.status, 201);
          const p120Items = (p120Res.json.data as Record<string, unknown>)
            .items as Array<Record<string, number>>;
          assertEquals(p120Items.length, 120);
          assertEquals(
            p120Items.reduce((acc, it) => acc + it.amountMinor, 0),
            1_000_000,
          );
        },
      );

      // =====================================================================
      // Cenário 03 + Retroactive + Reopen: DRE competence at due_date & no duplicate expense
      // =====================================================================
      await t.step(
        "Cenário 03 + Retroactive + Reopen: Post-closing competence, 1-click reopen, full payment without DRE duplication",
        async () => {
          const { contextId, accountId, expenseCategoryId } =
            await createIsolatedContext("Cenário 03", 300_000);

          const cardRes = await callApi(
            app,
            `/api/v1/contexts/${contextId}/credit-cards`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Cartão Competência",
                creditLimitMinor: 300_000,
                closingDay: 20,
                dueDay: 5,
                defaultPaymentAccountId: accountId,
              },
            },
          );
          assertEquals(cardRes.status, 201);
          const cardId = (cardRes.json.data as Record<string, string>).id;

          // Purchase on 2026-01-28 (after closingDay=20) -> resolves to 2026-03 (due 2026-03-05)
          const resolveRes = await callApi(
            app,
            `/api/v1/credit-cards/${cardId}/resolve-target-invoice?purchaseDate=2026-01-28`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(resolveRes.status, 200);
          const suggested = (resolveRes.json.data as Record<string, unknown>)
            .suggestedPeriod as Record<string, unknown>;
          assertEquals(suggested.referenceYearMonth, "2026-03");
          assertEquals(suggested.closingDate, "2026-02-20");
          assertEquals(suggested.dueDate, "2026-03-05");

          const pRes = await callApi(
            app,
            `/api/v1/credit-cards/${cardId}/purchases`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                description: "Alimentação",
                originalAmountMinor: 30_000,
                installmentsCount: 1,
                purchaseDate: "2026-01-28",
                categoryId: expenseCategoryId,
              },
            },
          );
          assertEquals(pRes.status, 201);

          // DRE projection: Jan=0, Feb=0, Mar=30_000
          const projBefore = await callApi(
            app,
            `/api/v1/contexts/${contextId}/planning/projections?from=2026-01&to=2026-03`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(projBefore.status, 200);
          const mBefore = (projBefore.json.data as Record<string, unknown>)
            .months as Array<Record<string, unknown>>;
          assertEquals(mBefore[0].plannedExpenseMinor, 0);
          assertEquals(mBefore[1].plannedExpenseMinor, 0);
          assertEquals(mBefore[2].plannedExpenseMinor, 30_000);

          const invsRes = await callApi(
            app,
            `/api/v1/credit-cards/${cardId}/invoices?fromYearMonth=2026-03&toYearMonth=2026-03`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const marInvId =
            (invsRes.json.data as Array<Record<string, string>>)[0].id;

          // Close March invoice
          const closeRes = await callApi(
            app,
            `/api/v1/credit-card-invoices/${marInvId}/close`,
            { method: "POST", token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(closeRes.status, 200);
          const closeResData = closeRes.json.data as Record<string, unknown>;
          assertEquals(
            (closeResData.closedInvoice as Record<string, unknown>).status,
            "CLOSED",
          );
          // [ALTO-01] Even though next OPEN invoice was created, currentInvoiceSummary points to pending CLOSED invoice
          assertEquals(
            ((closeResData.card as Record<string, unknown>)
              .currentInvoiceSummary as Record<string, unknown>).id,
            marInvId,
          );
          assertEquals(
            ((closeResData.card as Record<string, unknown>)
              .currentInvoiceSummary as Record<string, unknown>).status,
            "CLOSED",
          );

          // Direct reopen of unpaid/unrolled CLOSED invoice in 1 click (PO Flexibility Directive)
          const reopenRes = await callApi(
            app,
            `/api/v1/credit-card-invoices/${marInvId}/reopen`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: { reason: "Lançar compra esquecida" },
            },
          );
          assertEquals(reopenRes.status, 200);
          assertEquals(
            (reopenRes.json.data as Record<string, unknown>).status,
            "OPEN",
          );

          // Retroactive purchase manually targeting reopened March invoice
          const retroRes = await callApi(
            app,
            `/api/v1/credit-cards/${cardId}/purchases`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                description: "Compra Retroativa Esquecida",
                originalAmountMinor: 5_000,
                installmentsCount: 1,
                purchaseDate: "2026-02-15",
                categoryId: expenseCategoryId,
                targetInvoiceId: marInvId,
              },
            },
          );
          assertEquals(retroRes.status, 201);

          // Close again and pay full R$ 350,00
          const close2 = await callApi(
            app,
            `/api/v1/credit-card-invoices/${marInvId}/close`,
            { method: "POST", token: anaToken, orgId: alfaOrgId, body: {} },
          );
          assertEquals(close2.status, 200);

          const payRes = await callApi(
            app,
            `/api/v1/credit-card-invoices/${marInvId}/pay`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              idempotencyKey: "c03-pay-mar",
              body: {
                accountId,
                amountMinor: 35_000,
                paymentDate: "2026-03-05",
              },
            },
          );
          assertEquals(payRes.status, 201);
          const payData = payRes.json.data as Record<string, unknown>;
          assertEquals(
            (payData.invoice as Record<string, unknown>).status,
            "PAID",
          );
          assertEquals(
            (payData.ledgerMovement as Record<string, unknown>).movementType,
            "INVOICE_PAYMENT",
          );
          assertEquals(
            (payData.ledgerMovement as Record<string, unknown>).direction,
            "OUT",
          );
          assertEquals(
            (payData.card as Record<string, unknown>).availableLimitMinor,
            300_000,
          );

          // Cannot reopen PAID invoice
          const reopenPaid = await callApi(
            app,
            `/api/v1/credit-card-invoices/${marInvId}/reopen`,
            { method: "POST", token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(reopenPaid.status, 422);

          // Check bank balance reduced to R$ 2.650,00 and DRE remains R$ 350,00 (zero duplication)
          const accListRes = await callApi(
            app,
            `/api/v1/contexts/${contextId}/accounts`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(
            (accListRes.json.data as Array<Record<string, unknown>>)[0]
              .derivedCurrentBalanceMinor,
            265_000,
          );

          const projAfter = await callApi(
            app,
            `/api/v1/contexts/${contextId}/planning/projections?from=2026-01&to=2026-03`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const mAfter = (projAfter.json.data as Record<string, unknown>)
            .months as Array<Record<string, unknown>>;
          assertEquals(mAfter[2].realizedExpenseMinor, 35_000);
          assertEquals(mAfter[2].plannedExpenseMinor, 0);
        },
      );

      // =====================================================================
      // Cenário 04: International purchase (PTAX/custom rate) + FX Adjustment
      // =====================================================================
      await t.step(
        "Cenário 04: International USD purchase preserves original amount and creates audit FX_ADJUSTMENT on reconciliation",
        async () => {
          const { contextId, expenseCategoryId } = await createIsolatedContext(
            "Cenário 04",
            200_000,
          );

          // Register official rate 1 USD = 5.00 BRL for 2026-04-10
          const rateRes = await callApi(
            app,
            "/api/v1/exchange-rates/custom",
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                baseCurrencyCode: "USD",
                quoteCurrencyCode: "BRL",
                rateDate: "2026-04-10",
                rate: "5.00000000",
              },
            },
          );
          assertEquals(rateRes.status, 201);

          const cardRes = await callApi(
            app,
            `/api/v1/contexts/${contextId}/credit-cards`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Cartão Internacional",
                currencyCode: "BRL",
                creditLimitMinor: 200_000,
                closingDay: 20,
                dueDay: 5,
              },
            },
          );
          assertEquals(cardRes.status, 201);
          const cardId = (cardRes.json.data as Record<string, string>).id;

          // US$ 100.00 on 2026-04-10 -> estimated R$ 500,00 in May/2026 invoice
          const intlRes = await callApi(
            app,
            `/api/v1/credit-cards/${cardId}/purchases`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                description: "Assinatura Cloud",
                originalAmountMinor: 10_000,
                originalCurrencyCode: "USD",
                installmentsCount: 1,
                purchaseDate: "2026-04-10",
                categoryId: expenseCategoryId,
              },
            },
          );
          assertEquals(intlRes.status, 201);
          const intlData = intlRes.json.data as Record<string, unknown>;
          const purchase = intlData.purchase as Record<string, unknown>;
          assertEquals(purchase.isInternational, true);
          assertEquals(purchase.originalAmountMinor, 10_000);
          assertEquals(purchase.originalCurrencyCode, "USD");
          assertEquals(purchase.totalAmountMinor, 50_000);
          assertEquals(
            (intlData.card as Record<string, unknown>).usedLimitMinor,
            50_000,
          );

          const invsRes = await callApi(
            app,
            `/api/v1/credit-cards/${cardId}/invoices?fromYearMonth=2026-05&toYearMonth=2026-05`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const mayInvId =
            (invsRes.json.data as Array<Record<string, string>>)[0].id;

          // Close with final FX reconciliation of R$ 532,40 (+R$ 32,40 FX_ADJUSTMENT)
          const closeFx = await callApi(
            app,
            `/api/v1/credit-card-invoices/${mayInvId}/close`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                fxAdjustments: [
                  {
                    purchaseId: purchase.id,
                    finalCardAmountMinor: 53_240,
                  },
                ],
              },
            },
          );
          assertEquals(closeFx.status, 200);
          const closeData = closeFx.json.data as Record<string, unknown>;
          assertEquals(
            (closeData.closedInvoice as Record<string, unknown>)
              .totalAmountMinor,
            53_240,
          );
          assertEquals(
            (closeData.card as Record<string, unknown>).usedLimitMinor,
            53_240,
          );

          const invDetail = await callApi(
            app,
            `/api/v1/credit-card-invoices/${mayInvId}`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(invDetail.status, 200);
          const detailData = invDetail.json.data as Record<string, unknown>;
          const items = detailData.items as Array<Record<string, unknown>>;
          const fxItem = items.find((it) => it.itemType === "FX_ADJUSTMENT");
          assertExists(fxItem);
          assertEquals(fxItem.amountMinor, 3_240);
          assertEquals(fxItem.dreEligible, true);
          const intlSummary = (detailData.internationalPurchases as Array<
            Record<string, unknown>
          >)[0];
          assertEquals(intlSummary.originalAmountMinor, 10_000);
          assertEquals(intlSummary.effectiveCardAmountMinor, 53_240);
        },
      );

      // =====================================================================
      // Cenário 05 + PD-06 + Reversal: Saldo Comprometido, Pay with Reserve & Reverse
      // =====================================================================
      await t.step(
        "Cenário 05 + PD-06 + Reversal: Committed Balance integration, Reserve INVOICE_UTILIZATION & atomic reversal",
        async () => {
          const { contextId, accountId, expenseCategoryId } =
            await createIsolatedContext("Cenário 05", 500_000);

          // Create Reserve R$ 1.000,00 (100_000)
          const resCreate = await callApi(
            app,
            `/api/v1/contexts/${contextId}/reserves`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Reserva Cartão",
                currencyCode: "BRL",
                initialContribution: {
                  mode: "VIRTUAL",
                  amountMinor: 100_000,
                  movementDate: "2026-01-01",
                },
              },
            },
          );
          assertEquals(resCreate.status, 201);
          const reserveId = (resCreate.json.data as Record<string, string>).id;

          const cardRes = await callApi(
            app,
            `/api/v1/contexts/${contextId}/credit-cards`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Cartão 4 Saldos",
                creditLimitMinor: 300_000,
                closingDay: 20,
                dueDay: 5,
              },
            },
          );
          const cardId = (cardRes.json.data as Record<string, string>).id;

          const todayStr = clock.today("America/Sao_Paulo").toString();

          // Purchase R$ 800,00 in a past cycle + close it
          await callApi(app, `/api/v1/credit-cards/${cardId}/purchases`, {
            method: "POST",
            token: anaToken,
            orgId: alfaOrgId,
            body: {
              description: "Compra Fatura Atual",
              originalAmountMinor: 80_000,
              installmentsCount: 1,
              purchaseDate: "2026-10-10",
              categoryId: expenseCategoryId,
            },
          });

          const invsRes = await callApi(
            app,
            `/api/v1/credit-cards/${cardId}/invoices?fromYearMonth=2026-11&toYearMonth=2026-11`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const marInvId =
            (invsRes.json.data as Array<Record<string, string>>)[0].id;
          await callApi(
            app,
            `/api/v1/credit-card-invoices/${marInvId}/close`,
            { method: "POST", token: anaToken, orgId: alfaOrgId },
          );

          // Future purchase in 2x starting >= 6 months ahead (always excluded from today's Saldo Comprometido)
          const futurePurchaseDate = clock.today("America/Sao_Paulo")
            .addMonths(6)
            .toString();
          await callApi(app, `/api/v1/credit-cards/${cardId}/purchases`, {
            method: "POST",
            token: anaToken,
            orgId: alfaOrgId,
            body: {
              description: "Compra Futura 2x",
              originalAmountMinor: 40_000,
              installmentsCount: 2,
              purchaseDate: futurePurchaseDate,
              categoryId: expenseCategoryId,
            },
          });

          const balBefore = await callApi(
            app,
            `/api/v1/contexts/${contextId}/balances-summary`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(balBefore.status, 200);
          const bData = balBefore.json.data as Record<string, unknown>;
          assertEquals(bData.bankBalanceMinor, 500_000);
          assertEquals(bData.reservedBalanceMinor, 100_000);
          assertEquals(bData.committedBalanceMinor, 80_000);
          assertEquals(bData.freeBalanceMinor, 320_000);

          // 1) Cenário 05 direct payment: Bank 500_000 -> 420_000, Committed 80_000 -> 0, Free stays 320_000
          const directPayRes = await callApi(
            app,
            `/api/v1/credit-card-invoices/${marInvId}/pay`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              idempotencyKey: "c05-pay-direct",
              body: {
                accountId,
                amountMinor: 80_000,
                paymentDate: todayStr,
              },
            },
          );
          assertEquals(directPayRes.status, 201);
          const directPaymentId =
            ((directPayRes.json.data as Record<string, unknown>)
              .payment as Record<string, string>).id;

          const balAfterDirect = await callApi(
            app,
            `/api/v1/contexts/${contextId}/balances-summary`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const bDirect = balAfterDirect.json.data as Record<string, unknown>;
          assertEquals(bDirect.bankBalanceMinor, 420_000);
          assertEquals(bDirect.reservedBalanceMinor, 100_000);
          assertEquals(bDirect.committedBalanceMinor, 0);
          assertEquals(bDirect.freeBalanceMinor, 320_000);

          // Reverse direct payment to test PD-06 Reserve payment next
          const revDirectRes = await callApi(
            app,
            `/api/v1/credit-card-payments/${directPaymentId}/reverse`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: { reason: "Trocar para pagamento com reserva" },
            },
          );
          assertEquals(revDirectRes.status, 200);

          // 2) PD-06 Pay R$ 800,00 using Reserve (INVOICE_PAYMENT + INVOICE_UTILIZATION)
          const payWithRes = await callApi(
            app,
            `/api/v1/credit-card-invoices/${marInvId}/pay`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              idempotencyKey: "c05-pay-reserve",
              body: {
                accountId,
                amountMinor: 80_000,
                paymentDate: todayStr,
                reserveId,
                notes: "Pagamento usando reserva",
              },
            },
          );
          assertEquals(payWithRes.status, 201);
          const payResData = payWithRes.json.data as Record<string, unknown>;
          assertExists(payResData.reserveMovement);
          assertEquals(
            (payResData.reserveMovement as Record<string, unknown>)
              .movementType,
            "INVOICE_UTILIZATION",
          );
          const paymentId = (payResData.payment as Record<string, string>).id;

          // After paying with reserve: Bank = 420_000, Reserved = 20_000, Committed = 0, Free = 400_000 (no double reduction!)
          const balAfterPay = await callApi(
            app,
            `/api/v1/contexts/${contextId}/balances-summary`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const bAfter = balAfterPay.json.data as Record<string, unknown>;
          assertEquals(bAfter.bankBalanceMinor, 420_000);
          assertEquals(bAfter.reservedBalanceMinor, 20_000);
          assertEquals(bAfter.committedBalanceMinor, 0);
          assertEquals(bAfter.freeBalanceMinor, 400_000);

          // Reverse payment -> restores Bank=500_000, Reserved=100_000, Committed=80_000, Invoice=CLOSED
          const revRes = await callApi(
            app,
            `/api/v1/credit-card-payments/${paymentId}/reverse`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: { reason: "Lançado na conta errada" },
            },
          );
          assertEquals(revRes.status, 200);
          assertEquals(
            ((revRes.json.data as Record<string, unknown>).invoice as Record<
              string,
              unknown
            >).status,
            "CLOSED",
          );

          const balAfterRev = await callApi(
            app,
            `/api/v1/contexts/${contextId}/balances-summary`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const bRev = balAfterRev.json.data as Record<string, unknown>;
          assertEquals(bRev.bankBalanceMinor, 500_000);
          assertEquals(bRev.reservedBalanceMinor, 100_000);
          assertEquals(bRev.committedBalanceMinor, 80_000);
          assertEquals(bRev.freeBalanceMinor, 320_000);
        },
      );

      // =====================================================================
      // Cenário 06: Partial payment & rollover with editable charges (PD-03)
      // =====================================================================
      await t.step(
        "Cenário 06: Partial payment rollover transfers principal (dre_eligible=false) and editable charges (dre_eligible=true)",
        async () => {
          const { contextId, accountId, expenseCategoryId } =
            await createIsolatedContext("Cenário 06", 200_000);

          const cardRes = await callApi(
            app,
            `/api/v1/contexts/${contextId}/credit-cards`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Cartão Rolagem",
                creditLimitMinor: 300_000,
                closingDay: 20,
                dueDay: 5,
                defaultMonthlyInterestRate: "10.0",
                defaultFineRate: "2.0",
                defaultIofAdditionalRate: "0.38",
                defaultIofDailyRate: "0.0082",
              },
            },
          );
          const cardId = (cardRes.json.data as Record<string, string>).id;

          await callApi(app, `/api/v1/credit-cards/${cardId}/purchases`, {
            method: "POST",
            token: anaToken,
            orgId: alfaOrgId,
            body: {
              description: "Despesas Março",
              originalAmountMinor: 100_000,
              installmentsCount: 1,
              purchaseDate: "2026-02-10",
              categoryId: expenseCategoryId,
            },
          });

          const invsRes = await callApi(
            app,
            `/api/v1/credit-cards/${cardId}/invoices?fromYearMonth=2026-03&toYearMonth=2026-03`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const marInvId =
            (invsRes.json.data as Array<Record<string, string>>)[0].id;
          await callApi(
            app,
            `/api/v1/credit-card-invoices/${marInvId}/close`,
            { method: "POST", token: anaToken, orgId: alfaOrgId },
          );

          // Preview rollover paying R$ 600,00 -> suggests charges over R$ 400,00 (31 days)
          const prevRes = await callApi(
            app,
            `/api/v1/credit-card-invoices/${marInvId}/rollover-preview`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: { paidAmountMinor: 60_000 },
            },
          );
          assertEquals(prevRes.status, 200);
          const prev = prevRes.json.data as Record<string, number>;
          assertEquals(prev.rolledPrincipalMinor, 40_000);
          assertEquals(prev.daysBetweenDueDates, 31);
          assertEquals(prev.suggestedFineMinor, 800);
          assertEquals(prev.suggestedInterestMinor, 4_133);
          assertEquals(prev.suggestedIofAdditionalMinor, 152);
          assertEquals(prev.suggestedIofDailyMinor, 102);

          // User manually edits charges to exact R$ 45,00 (4_500) to match bank statement
          const rollRes = await callApi(
            app,
            `/api/v1/credit-card-invoices/${marInvId}/rollover`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              idempotencyKey: "c06-roll",
              body: {
                accountId,
                paidAmountMinor: 60_000,
                paymentDate: "2026-03-05",
                fineMinor: 800,
                interestMinor: 3_450,
                iofAdditionalMinor: 150,
                iofDailyMinor: 100,
              },
            },
          );
          assertEquals(rollRes.status, 200);
          const rollData = rollRes.json.data as Record<string, unknown>;
          const rolledInv = rollData.rolledInvoice as Record<string, unknown>;
          const nextInv = rollData.nextInvoice as Record<string, unknown>;
          const principalItem = rollData.principalItem as Record<
            string,
            unknown
          >;
          const chargesItem = rollData.chargesItem as Record<string, unknown>;
          const cardAfter = rollData.card as Record<string, unknown>;

          assertEquals(rolledInv.status, "ROLLED_OVER");
          assertEquals(rolledInv.paidAmountMinor, 60_000);
          assertEquals(rolledInv.remainingAmountMinor, 0);

          assertEquals(nextInv.referenceYearMonth, "2026-04");
          assertEquals(nextInv.totalAmountMinor, 44_500);
          assertEquals(principalItem.itemType, "ROLLOVER_PRINCIPAL");
          assertEquals(principalItem.amountMinor, 40_000);
          assertEquals(principalItem.dreEligible, false);
          assertEquals(chargesItem.itemType, "ROLLOVER_CHARGE");
          assertEquals(chargesItem.amountMinor, 4_500);
          assertEquals(chargesItem.dreEligible, true);

          // Card limit usage = 44_500 (no double counting with March!)
          assertEquals(cardAfter.usedLimitMinor, 44_500);

          // Bank debited exact R$ 600,00 -> R$ 1.400,00
          const accRes = await callApi(
            app,
            `/api/v1/contexts/${contextId}/accounts`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(
            (accRes.json.data as Array<Record<string, unknown>>)[0]
              .derivedCurrentBalanceMinor,
            140_000,
          );

          // DRE projection: March = 100_000 (realized), April = ONLY 4_500 (charges)
          const projRes = await callApi(
            app,
            `/api/v1/contexts/${contextId}/planning/projections?from=2026-03&to=2026-04`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const months = (projRes.json.data as Record<string, unknown>)
            .months as Array<Record<string, unknown>>;
          assertEquals(months[0].realizedExpenseMinor, 100_000);
          assertEquals(months[1].plannedExpenseMinor, 4_500);
        },
      );

      // =====================================================================
      // Cenário 07: Anticipation of future installments with discount
      // =====================================================================
      await t.step(
        "Cenário 07: Anticipate future installments with discount updates invoices, limit & DRE projections",
        async () => {
          const { contextId, expenseCategoryId } = await createIsolatedContext(
            "Cenário 07",
            300_000,
          );

          const cardRes = await callApi(
            app,
            `/api/v1/contexts/${contextId}/credit-cards`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Cartão Antecipação",
                creditLimitMinor: 200_000,
                closingDay: 20,
                dueDay: 5,
              },
            },
          );
          const cardId = (cardRes.json.data as Record<string, string>).id;

          // 6x of R$ 200,00 starting March/2026 (Mar, Apr, May, Jun, Jul, Aug)
          const pRes = await callApi(
            app,
            `/api/v1/credit-cards/${cardId}/purchases`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                description: "Móveis 6x",
                originalAmountMinor: 120_000,
                installmentsCount: 6,
                purchaseDate: "2026-02-10",
                categoryId: expenseCategoryId,
              },
            },
          );
          assertEquals(pRes.status, 201);
          const purchaseId =
            ((pRes.json.data as Record<string, unknown>).purchase as Record<
              string,
              string
            >).id;

          const invsRes = await callApi(
            app,
            `/api/v1/credit-cards/${cardId}/invoices?fromYearMonth=2026-03&toYearMonth=2026-08`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const invs = invsRes.json.data as Array<Record<string, string>>;
          // Close March & April (1/6 and 2/6)
          await callApi(
            app,
            `/api/v1/credit-card-invoices/${invs[0].id}/close`,
            { method: "POST", token: anaToken, orgId: alfaOrgId },
          );
          await callApi(
            app,
            `/api/v1/credit-card-invoices/${invs[1].id}/close`,
            { method: "POST", token: anaToken, orgId: alfaOrgId },
          );

          const mayInvId = invs[2].id;
          // [MÉDIO-02] Fetch anticipatable installments in 1 request (installments 3..6 are OPEN; 1..2 are CLOSED)
          const antListRes = await callApi(
            app,
            `/api/v1/credit-card-purchases/${purchaseId}/anticipatable-installments`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(antListRes.status, 200);
          const antListData = antListRes.json.data as Record<string, unknown>;
          const antInstallments = antListData.installments as Array<
            Record<string, unknown>
          >;
          assertEquals(
            antInstallments.map((it) => it.installmentNo),
            [3, 4, 5, 6],
          );
          assertEquals(antInstallments[0].invoiceStatus, "OPEN");
          assert(
            (antListData.availableTargetInvoices as Array<
              Record<string, unknown>
            >).some((inv) => inv.id === mayInvId),
          );

          // Anticipate 4, 5, 6 into May with R$ 30,00 discount
          const antRes = await callApi(
            app,
            `/api/v1/credit-card-purchases/${purchaseId}/anticipate`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                installmentNos: [4, 5, 6],
                targetInvoiceId: mayInvId,
                discountMinor: 3_000,
              },
            },
          );
          assertEquals(antRes.status, 200);
          const antData = antRes.json.data as Record<string, unknown>;
          assertEquals(
            (antData.targetInvoice as Record<string, unknown>)
              .totalAmountMinor,
            77_000,
          );
          assertEquals(
            (antData.discountItem as Record<string, unknown>).amountMinor,
            -3_000,
          );
          // Limit recovered by R$ 30,00 (used limit dropped from 120_000 to 117_000)
          assertEquals(
            (antData.card as Record<string, unknown>).usedLimitMinor,
            117_000,
          );

          // DRE projections: May=77_000, Jun=0, Jul=0, Aug=0
          const projRes = await callApi(
            app,
            `/api/v1/contexts/${contextId}/planning/projections?from=2026-05&to=2026-08`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const months = (projRes.json.data as Record<string, unknown>)
            .months as Array<Record<string, unknown>>;
          assertEquals(months[0].plannedExpenseMinor, 77_000);
          assertEquals(months[1].plannedExpenseMinor, 0);
          assertEquals(months[2].plannedExpenseMinor, 0);
          assertEquals(months[3].plannedExpenseMinor, 0);
        },
      );

      // =====================================================================
      // Cenário 08: Refund, direct invoice credit & Credit Carryover
      // =====================================================================
      await t.step(
        "Cenário 08: Direct invoice credit creates credit balance, closes as PAID and carries over with dre_eligible=false",
        async () => {
          const { contextId, expenseCategoryId } = await createIsolatedContext(
            "Cenário 08",
            200_000,
          );

          const cardRes = await callApi(
            app,
            `/api/v1/contexts/${contextId}/credit-cards`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Cartão Saldo Credor",
                creditLimitMinor: 100_000,
                closingDay: 20,
                dueDay: 5,
              },
            },
          );
          const cardId = (cardRes.json.data as Record<string, string>).id;

          // Purchase R$ 200,00 in June/2026
          const pRes = await callApi(
            app,
            `/api/v1/credit-cards/${cardId}/purchases`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                description: "Compra Junho",
                originalAmountMinor: 20_000,
                installmentsCount: 1,
                purchaseDate: "2026-05-10",
                categoryId: expenseCategoryId,
              },
            },
          );
          assertEquals(pRes.status, 201);

          const invsRes = await callApi(
            app,
            `/api/v1/credit-cards/${cardId}/invoices?fromYearMonth=2026-06&toYearMonth=2026-06`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const junInvId =
            (invsRes.json.data as Array<Record<string, string>>)[0].id;

          // Credit/refund of R$ 350,00 in June invoice -> net -150,00 (creditBalance = 15_000)
          const credRes = await callApi(
            app,
            `/api/v1/credit-card-invoices/${junInvId}/credits`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                description: "Devolução Compra Anterior",
                amountMinor: 35_000,
                categoryId: expenseCategoryId,
                occurredDate: "2026-05-15",
              },
            },
          );
          assertEquals(credRes.status, 201);
          const junAfterCredit = (credRes.json.data as Record<string, unknown>)
            .invoice as Record<string, unknown>;
          assertEquals(junAfterCredit.creditBalanceMinor, 15_000);
          assertEquals(junAfterCredit.remainingAmountMinor, 0);

          // Close June -> becomes PAID automatically, carries -15_000 to July (dre_eligible=false)
          const closeJun = await callApi(
            app,
            `/api/v1/credit-card-invoices/${junInvId}/close`,
            { method: "POST", token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(closeJun.status, 200);
          const closeData = closeJun.json.data as Record<string, unknown>;
          assertEquals(
            (closeData.closedInvoice as Record<string, unknown>).status,
            "PAID",
          );
          assertEquals(closeData.carriedCreditMinor, 15_000);
          const julInv = closeData.nextInvoice as Record<string, unknown>;
          assertEquals(julInv.referenceYearMonth, "2026-07");
          assertEquals(julInv.totalAmountMinor, -15_000);
          assertEquals(
            (closeData.card as Record<string, unknown>).availableLimitMinor,
            115_000,
          );

          // Check July detail: CREDIT_CARRYOVER must have dreEligible = false!
          const julDetail = await callApi(
            app,
            `/api/v1/credit-card-invoices/${julInv.id}`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const julItems = (julDetail.json.data as Record<string, unknown>)
            .items as Array<Record<string, unknown>>;
          const carryItem = julItems.find((it) =>
            it.itemType === "CREDIT_CARRYOVER"
          );
          assertExists(carryItem);
          assertEquals(carryItem.amountMinor, -15_000);
          assertEquals(carryItem.dreEligible, false);

          // Purchase cancellation & purchase refund flow
          const pToCancel = await callApi(
            app,
            `/api/v1/credit-cards/${cardId}/purchases`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                description: "Compra Cancelável",
                originalAmountMinor: 10_000,
                installmentsCount: 1,
                purchaseDate: "2026-06-10",
                categoryId: expenseCategoryId,
              },
            },
          );
          assertEquals(pToCancel.status, 201);
          const cancelId = ((pToCancel.json.data as Record<string, unknown>)
            .purchase as Record<string, string>).id;
          const cancelRes = await callApi(
            app,
            `/api/v1/credit-card-purchases/${cancelId}/cancel`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: { reason: "Lançamento duplicado" },
            },
          );
          assertEquals(cancelRes.status, 200);
          assertEquals(
            ((cancelRes.json.data as Record<string, unknown>)
              .purchase as Record<string, string>).status,
            "CANCELLED",
          );

          // [MÉDIO-01] Multiple partial refunds cannot exceed total purchase amount
          const pMultiRef = await callApi(
            app,
            `/api/v1/credit-cards/${cardId}/purchases`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                description: "Compra Estorno Parcial Múltiplo",
                originalAmountMinor: 10_000,
                installmentsCount: 1,
                purchaseDate: "2026-06-12",
                categoryId: expenseCategoryId,
              },
            },
          );
          assertEquals(pMultiRef.status, 201);
          const multiRefId = ((pMultiRef.json.data as Record<string, unknown>)
            .purchase as Record<string, string>).id;

          const r1 = await callApi(
            app,
            `/api/v1/credit-card-purchases/${multiRefId}/refund`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                amountMinor: 6_000,
                refundDate: "2026-06-13",
                reason: "Estorno parcial 1",
              },
            },
          );
          assertEquals(r1.status, 201);

          // 6_000 + 5_000 = 11_000 > 10_000 -> MUST reject with 422
          const rExceed = await callApi(
            app,
            `/api/v1/credit-card-purchases/${multiRefId}/refund`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                amountMinor: 5_000,
                refundDate: "2026-06-14",
                reason: "Estorno excedente",
              },
            },
          );
          assertEquals(rExceed.status, 422);

          // Remaining 4_000 succeeds; further refund fails
          const r2 = await callApi(
            app,
            `/api/v1/credit-card-purchases/${multiRefId}/refund`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                amountMinor: 4_000,
                refundDate: "2026-06-14",
                reason: "Estorno parcial 2",
              },
            },
          );
          assertEquals(r2.status, 201);

          const rAfterFull = await callApi(
            app,
            `/api/v1/credit-card-purchases/${multiRefId}/refund`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                amountMinor: 100,
                refundDate: "2026-06-15",
                reason: "Estorno extra indevido",
              },
            },
          );
          assertEquals(rAfterFull.status, 422);
        },
      );

      // =====================================================================
      // Cenário 09 + PD-05 Cancel: Blocked/Cancelled card blocks new purchases, allows paying invoices
      // =====================================================================
      await t.step(
        "Cenário 09 + PD-05: Blocked and Cancelled cards reject new purchases while allowing pending invoice payments",
        async () => {
          const { contextId, accountId, expenseCategoryId } =
            await createIsolatedContext("Cenário 09", 300_000);

          const cardRes = await callApi(
            app,
            `/api/v1/contexts/${contextId}/credit-cards`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Cartão Bloqueio",
                creditLimitMinor: 200_000,
                closingDay: 20,
                dueDay: 5,
              },
            },
          );
          const cardId = (cardRes.json.data as Record<string, string>).id;

          await callApi(app, `/api/v1/credit-cards/${cardId}/purchases`, {
            method: "POST",
            token: anaToken,
            orgId: alfaOrgId,
            body: {
              description: "Compra Pré-Bloqueio",
              originalAmountMinor: 50_000,
              installmentsCount: 1,
              purchaseDate: "2026-02-10",
              categoryId: expenseCategoryId,
            },
          });

          const invsRes = await callApi(
            app,
            `/api/v1/credit-cards/${cardId}/invoices?fromYearMonth=2026-03&toYearMonth=2026-03`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const marInvId =
            (invsRes.json.data as Array<Record<string, string>>)[0].id;
          await callApi(
            app,
            `/api/v1/credit-card-invoices/${marInvId}/close`,
            { method: "POST", token: anaToken, orgId: alfaOrgId },
          );

          // Block card
          const blkRes = await callApi(
            app,
            `/api/v1/credit-cards/${cardId}/status`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: { status: "BLOCKED" },
            },
          );
          assertEquals(blkRes.status, 200);

          // New purchase rejected with 422 CREDIT_CARD_BLOCKED_OR_CANCELLED
          const newPurchBlocked = await callApi(
            app,
            `/api/v1/credit-cards/${cardId}/purchases`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                description: "Tentativa Bloqueada",
                originalAmountMinor: 5_000,
                installmentsCount: 1,
                purchaseDate: "2026-03-10",
                categoryId: expenseCategoryId,
              },
            },
          );
          assertEquals(newPurchBlocked.status, 422);
          assertEquals(
            (newPurchBlocked.json.error as Record<string, string>).code,
            "CREDIT_CARD_BLOCKED_OR_CANCELLED",
          );

          // Cancel card even with open/closed invoice pending (PD-05) -> allowed!
          const cancelCard = await callApi(
            app,
            `/api/v1/credit-cards/${cardId}/status`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: { status: "CANCELLED" },
            },
          );
          assertEquals(cancelCard.status, 200);
          assertEquals(
            (cancelCard.json.data as Record<string, string>).status,
            "CANCELLED",
          );

          // Pending closed invoice can STILL be paid normally on a cancelled/blocked card
          const payRes = await callApi(
            app,
            `/api/v1/credit-card-invoices/${marInvId}/pay`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                accountId,
                amountMinor: 50_000,
                paymentDate: "2026-03-05",
              },
            },
          );
          assertEquals(payRes.status, 201);
          assertEquals(
            ((payRes.json.data as Record<string, unknown>).invoice as Record<
              string,
              unknown
            >).status,
            "PAID",
          );

          // [BAIXO-01] Archived context blocks card creation and purchases with CONTEXT_ARCHIVED
          const archRes = await callApi(
            app,
            `/api/v1/contexts/${contextId}/archive`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: { archived: true },
            },
          );
          assertEquals(archRes.status, 200);

          const createInArchived = await callApi(
            app,
            `/api/v1/contexts/${contextId}/credit-cards`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Cartão em Contexto Arquivado",
                creditLimitMinor: 100_000,
                closingDay: 10,
                dueDay: 20,
              },
            },
          );
          assertEquals(createInArchived.status, 422);
          assertEquals(
            (createInArchived.json.error as Record<string, string>).code,
            "CONTEXT_ARCHIVED",
          );
        },
      );

      // =====================================================================
      // Cenário 10: IDOR, RBAC (OPERATOR), RLS Fail-Closed & Security Audit
      // =====================================================================
      await t.step(
        "Cenário 10: Multi-tenant IDOR protection, OPERATOR RBAC restrictions, and PostgreSQL RLS fail-closed",
        async () => {
          const alfaCardRes = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/credit-cards`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Cartão Alfa RBAC",
                creditLimitMinor: 200_000,
                closingDay: 20,
                dueDay: 5,
              },
            },
          );
          assertEquals(alfaCardRes.status, 201);
          const alfaCardId =
            (alfaCardRes.json.data as Record<string, string>).id;

          // Invite Lucas as OPERATOR with card:read + card:purchase ONLY
          const invRes = await callApi(
            app,
            "/api/v1/organizations/current/invitations",
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                email: "lucas.op@alfa.test",
                role: "OPERATOR",
                contextGrants: [
                  {
                    contextId: alfaContextId,
                    permissions: [
                      "context:read",
                      "card:read",
                      "card:purchase",
                    ],
                  },
                ],
              },
            },
          );
          assertEquals(invRes.status, 201);
          const lucasInvToken = (invRes.json.data as Record<string, string>)
            .inviteToken;
          assertExists(lucasInvToken);
          const acceptRes = await callApi(
            app,
            `/api/v1/invitations/${lucasInvToken}/accept`,
            {
              method: "POST",
              body: {
                fullName: "Lucas Operador",
                password: "Password!1234",
              },
            },
          );
          assertEquals(acceptRes.status, 200);
          const loginLucas = await callApi(app, "/api/v1/auth/login", {
            method: "POST",
            body: { email: "lucas.op@alfa.test", password: "Password!1234" },
          });
          assertEquals(loginLucas.status, 200);
          const lucasToken =
            (loginLucas.json.data as Record<string, string>).accessToken;

          // 1. Lucas CAN read cards and register purchases in Org Alfa
          const opList = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/credit-cards`,
            { token: lucasToken, orgId: alfaOrgId },
          );
          assertEquals(opList.status, 200);

          const opPurch = await callApi(
            app,
            `/api/v1/credit-cards/${alfaCardId}/purchases`,
            {
              method: "POST",
              token: lucasToken,
              orgId: alfaOrgId,
              body: {
                description: "Compra do Operador",
                originalAmountMinor: 10_000,
                installmentsCount: 1,
                purchaseDate: "2026-03-10",
                categoryId: alfaExpCatId,
              },
            },
          );
          assertEquals(opPurch.status, 201);

          // 2. Lucas CANNOT create card (card:manage) or pay invoice (card:pay_invoice) -> 403
          const opCreateCard = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/credit-cards`,
            {
              method: "POST",
              token: lucasToken,
              orgId: alfaOrgId,
              body: {
                name: "Tentativa Operador",
                creditLimitMinor: 100_000,
                closingDay: 10,
                dueDay: 20,
              },
            },
          );
          assertEquals(opCreateCard.status, 403);

          const invsAlfa = await callApi(
            app,
            `/api/v1/credit-cards/${alfaCardId}/invoices`,
            { token: lucasToken, orgId: alfaOrgId },
          );
          const alfaInvId =
            (invsAlfa.json.data as Array<Record<string, string>>)[0].id;

          const opPay = await callApi(
            app,
            `/api/v1/credit-card-invoices/${alfaInvId}/pay`,
            {
              method: "POST",
              token: lucasToken,
              orgId: alfaOrgId,
              body: {
                accountId: alfaCardId,
                amountMinor: 10_000,
                paymentDate: "2026-04-05",
              },
            },
          );
          assertEquals(opPay.status, 403);

          // 3. IDOR: Lucas tries accessing Org Beta's card -> 404 + audit log ANOMALOUS_RESOURCE_ACCESS
          const idorCard = await callApi(
            app,
            `/api/v1/credit-cards/${betaCardId}`,
            { token: lucasToken, orgId: alfaOrgId },
          );
          assertEquals(idorCard.status, 404);

          const secEvents = await adminDb!.db.execute(sql`
            SELECT action, entity_type, entity_id
            FROM audit_logs
            WHERE organization_id = ${alfaOrgId}::uuid
              AND action = 'ANOMALOUS_RESOURCE_ACCESS'
              AND entity_id = ${betaCardId}
          `);
          assert(secEvents.length >= 1);

          // 4. PostgreSQL RLS fail-closed: unprivileged finance_app query without SET LOCAL returns 0 rows
          const failClosedCards = await appDb!.db.execute(
            sql`SELECT id FROM credit_cards`,
          );
          assertEquals(failClosedCards.length, 0);
          const failClosedInvoices = await appDb!.db.execute(
            sql`SELECT id FROM credit_card_invoices`,
          );
          assertEquals(failClosedInvoices.length, 0);
          const failClosedPayments = await appDb!.db.execute(
            sql`SELECT id FROM credit_card_payments`,
          );
          assertEquals(failClosedPayments.length, 0);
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

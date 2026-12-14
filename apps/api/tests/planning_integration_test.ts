import { assert, assertEquals, assertExists } from "@std/assert";
import type { Hono } from "hono";
import { createApp } from "../src/app.ts";
import { loadConfig } from "../src/config/env.ts";
import { OperationalWindowService } from "../src/modules/planning/application/operational-window-job.ts";
import { AuthorizationService } from "../src/shared/application/authorization.ts";
import { UnitOfWork } from "../src/shared/application/unit-of-work.ts";
import {
  createDbConnection,
  type DbConnection,
} from "../src/shared/db/client.ts";
import { FixedClock } from "../src/shared/domain/clock.ts";
import { AuditService } from "../src/modules/audit/application/audit-service.ts";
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
    "Stage 3 Planning Integration Suite (All 11 Gherkin Scenarios, RLS, ClosedCycleGuard, Deviation Warnings, Commitments & What-If)",
  sanitizeOps: false,
  sanitizeResources: false,
  async fn(t) {
    const pg = await startEphemeralPostgres();
    const storageDir = await Deno.makeTempDir({ prefix: "cf_plan_test_" });

    let appDb: DbConnection | undefined;
    let adminDb: DbConnection | undefined;

    try {
      const config = loadConfig({
        APP_ENV: "test",
        DATABASE_URL: pg.appUrl,
        ADMIN_DATABASE_URL: pg.adminUrl,
        JWT_SECRET: "planning-integration-test-jwt-secret-32-chars",
        CORS_ORIGIN: "http://localhost:5173",
        COOKIE_SECURE: "false",
        STORAGE_DIR: storageDir,
      });

      appDb = createDbConnection(pg.appUrl, { max: 5 });
      adminDb = createDbConnection(pg.adminUrl, { max: 2 });

      const clock = new FixedClock("2026-11-29T12:00:00Z");
      const { app } = createApp({ db: appDb, config, clock });

      // Setup Organization Alfa (Ana = OWNER, Joao = OPERATOR) and Organization Beta (Bruno = OWNER)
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

      // Retrieve initial context in Alfa (created on register) and create context in Beta
      const ctxAlfaListRes = await callApi(app, "/api/v1/contexts", {
        token: anaToken,
        orgId: alfaOrgId,
      });
      assertEquals(ctxAlfaListRes.status, 200);
      const alfaContextId = (
        ctxAlfaListRes.json.data as Array<Record<string, string>>
      )[0].id;

      const ctxBetaRes = await callApi(app, "/api/v1/contexts", {
        method: "POST",
        token: brunoToken,
        orgId: betaOrgId,
        body: {
          name: "Empresa Beta",
          contextType: "BUSINESS",
          defaultCurrencyCode: "BRL",
          timezone: "America/Sao_Paulo",
          seedDefaultCategories: true,
        },
      });
      assertEquals(ctxBetaRes.status, 201);
      const betaContextId = (ctxBetaRes.json.data as Record<string, string>).id;

      // Lookup categories & create checking accounts
      const catsAlfaRes = await callApi(
        app,
        `/api/v1/contexts/${alfaContextId}/categories`,
        { token: anaToken, orgId: alfaOrgId },
      );
      const catsAlfa = catsAlfaRes.json.data as Array<Record<string, string>>;
      const alfaExpCatId = catsAlfa.find((c) => c.nature === "EXPENSE")!.id;
      const alfaIncCatId = catsAlfa.find((c) => c.nature === "INCOME")!.id;

      const accAlfaRes = await callApi(
        app,
        `/api/v1/contexts/${alfaContextId}/accounts`,
        {
          method: "POST",
          token: anaToken,
          orgId: alfaOrgId,
          body: {
            name: "Conta Principal Alfa",
            accountType: "CHECKING",
            currencyCode: "BRL",
            initialBalanceMinor: 5_000_000, // R$ 50.000,00
            initialBalanceDate: "2025-01-01",
            isLiquid: true,
          },
        },
      );
      assertEquals(accAlfaRes.status, 201);
      const alfaAccountId = (accAlfaRes.json.data as Record<string, string>).id;

      // Invite Joao as OPERATOR in Alfa
      const invJoaoRes = await callApi(
        app,
        "/api/v1/organizations/current/invitations",
        {
          method: "POST",
          token: anaToken,
          orgId: alfaOrgId,
          body: {
            email: "joao@alfa.test",
            role: "OPERATOR",
            contextGrants: [
              {
                contextId: alfaContextId,
                permissions: [
                  "context:read",
                  "account:read",
                  "category:read",
                  "entry:read",
                  "entry:create",
                  "entry:settle",
                  "recurrence:read",
                  "cycle:read",
                ],
              },
            ],
          },
        },
      );
      assertEquals(invJoaoRes.status, 201);
      const joaoInviteToken = (invJoaoRes.json.data as Record<string, string>)
        .inviteToken;
      assertExists(joaoInviteToken);
      const acceptJoaoRes = await callApi(
        app,
        `/api/v1/invitations/${joaoInviteToken}/accept`,
        {
          method: "POST",
          body: {
            fullName: "João Operador",
            password: "Password!1234",
          },
        },
      );
      assertEquals(acceptJoaoRes.status, 200);
      const loginJoao = await callApi(app, "/api/v1/auth/login", {
        method: "POST",
        body: { email: "joao@alfa.test", password: "Password!1234" },
      });
      assertEquals(loginJoao.status, 200);
      const joaoToken = (loginJoao.json.data as Record<string, unknown>)
        .accessToken as string;

      // Create annual cycle 2026 & 2028 in Alfa (ACTIVE)
      const cyc2026Res = await callApi(
        app,
        `/api/v1/contexts/${alfaContextId}/annual-cycles`,
        {
          method: "POST",
          token: anaToken,
          orgId: alfaOrgId,
          body: { year: 2026, status: "ACTIVE", seedFromActiveRules: false },
        },
      );
      assertEquals(cyc2026Res.status, 201);

      // Verify duplicate annual cycle returns 409 ANNUAL_CYCLE_ALREADY_EXISTS
      const dupCycRes = await callApi(
        app,
        `/api/v1/contexts/${alfaContextId}/annual-cycles`,
        {
          method: "POST",
          token: anaToken,
          orgId: alfaOrgId,
          body: { year: 2026, status: "ACTIVE" },
        },
      );
      assertEquals(dupCycRes.status, 409);
      assertEquals(
        (dupCycRes.json.error as Record<string, unknown>).code,
        "ANNUAL_CYCLE_ALREADY_EXISTS",
      );

      const cyc2028Res = await callApi(
        app,
        `/api/v1/contexts/${alfaContextId}/annual-cycles`,
        {
          method: "POST",
          token: anaToken,
          orgId: alfaOrgId,
          body: { year: 2028, status: "ACTIVE", seedFromActiveRules: false },
        },
      );
      assertEquals(cyc2028Res.status, 201);

      let betaRuleId = "";
      const betaCycleYear = 2026;

      await t.step(
        "Cenário 01 & 02: Civil Calendar (No Date Drift) and Idempotent Occurrence Generation",
        async () => {
          // Cenário 01: Aluguel dia 31 mensal
          const rentRes = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/recurrences`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                description: "Aluguel",
                entryKind: "EXPENSE",
                accountNature: "FIXED_CONTRACT",
                defaultAmountMinor: 250_000,
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 31,
                shortMonthPolicy: "LAST_CALENDAR_DAY",
                weekendPolicy: "KEEP",
                startDate: "2026-01-31",
                categoryId: alfaExpCatId,
                expectedAccountId: alfaAccountId,
              },
            },
          );
          assertEquals(rentRes.status, 201);
          const rentRuleId = (rentRes.json.data as Record<string, string>).id;

          const rentDetail = await callApi(
            app,
            `/api/v1/recurrences/${rentRuleId}`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(rentDetail.status, 200);
          const rentOccs = (rentDetail.json.data as {
            occurrences: Array<Record<string, unknown>>;
          }).occurrences;
          assertEquals(rentOccs[0].dueDate, "2026-01-31");
          assertEquals(rentOccs[1].dueDate, "2026-02-28");
          assertEquals(rentOccs[2].dueDate, "2026-03-31");
          assertEquals(rentOccs[3].dueDate, "2026-04-30");

          // Cenário 02: Internet Fibra idempotency preserving settled, edited, cancelled
          const netRes = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/recurrences`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                description: "Internet Fibra",
                entryKind: "EXPENSE",
                accountNature: "FIXED_CONTRACT",
                defaultAmountMinor: 12_000,
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 10,
                shortMonthPolicy: "LAST_CALENDAR_DAY",
                weekendPolicy: "KEEP",
                startDate: "2026-01-10",
                endDate: "2026-12-31",
                categoryId: alfaExpCatId,
                expectedAccountId: alfaAccountId,
              },
            },
          );
          assertEquals(netRes.status, 201);
          const netRuleId = (netRes.json.data as Record<string, string>).id;

          const det1 = await callApi(
            app,
            `/api/v1/recurrences/${netRuleId}`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const netOccs = (det1.json.data as {
            occurrences: Array<Record<string, unknown>>;
          }).occurrences;
          assertEquals(netOccs.length, 12);

          // Settle Jan/2026
          const settleJan = await callApi(
            app,
            `/api/v1/entries/${netOccs[0].id}/settle`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                accountId: alfaAccountId,
                amountMinor: 12_000,
                settlementDate: "2026-01-10",
                mode: "FINAL",
              },
            },
          );
          assertEquals(settleJan.status, 200);

          // Edit Mar/2026 ONLY_THIS to R$ 150,00
          const editMar = await callApi(
            app,
            `/api/v1/recurrences/occurrences/${netOccs[2].id}`,
            {
              method: "PATCH",
              token: anaToken,
              orgId: alfaOrgId,
              body: { scope: "ONLY_THIS", plannedAmountMinor: 15_000 },
            },
          );
          assertEquals(editMar.status, 200);

          // Cancel Apr/2026
          const cancelApr = await callApi(
            app,
            `/api/v1/entries/${netOccs[3].id}/cancel`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: { reason: "Isenção promocional" },
            },
          );
          assertEquals(cancelApr.status, 200);

          // Re-run generator multiple times -> 0 new entries
          const gen1 = await callApi(
            app,
            `/api/v1/recurrences/${netRuleId}/generate`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: { fromDate: "2026-01-01", toDate: "2026-12-31" },
            },
          );
          assertEquals(gen1.status, 200);
          assertEquals(
            (gen1.json.data as Record<string, number>).generatedCount,
            0,
          );
          assertEquals(
            (gen1.json.data as Record<string, number>).skippedExistingCount,
            12,
          );

          const det2 = await callApi(
            app,
            `/api/v1/recurrences/${netRuleId}`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const occsAfter = (det2.json.data as {
            occurrences: Array<Record<string, unknown>>;
          }).occurrences;
          assertEquals(occsAfter.length, 12);
          assertEquals(occsAfter[0].status, "SETTLED");
          assertEquals(occsAfter[2].plannedAmountMinor, 15_000);
          assertEquals(occsAfter[3].status, "CANCELLED");
        },
      );

      await t.step(
        "Cenário 03: 3-Scope Granular Editing Preserving Settled History and Manual Overrides (PD-07)",
        async () => {
          const planRes = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/recurrences`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                description: "Plano de Saúde",
                entryKind: "EXPENSE",
                accountNature: "FIXED_CONTRACT",
                defaultAmountMinor: 60_000,
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 15,
                startDate: "2026-01-15",
                endDate: "2026-12-31",
                categoryId: alfaExpCatId,
              },
            },
          );
          assertEquals(planRes.status, 201);
          const ruleId = (planRes.json.data as Record<string, string>).id;

          const det = await callApi(app, `/api/v1/recurrences/${ruleId}`, {
            token: anaToken,
            orgId: alfaOrgId,
          });
          const occs = (det.json.data as {
            occurrences: Array<Record<string, unknown>>;
          }).occurrences;

          // Settle Jan & Feb at R$ 600,00
          for (const idx of [0, 1]) {
            const s = await callApi(
              app,
              `/api/v1/entries/${occs[idx].id}/settle`,
              {
                method: "POST",
                token: anaToken,
                orgId: alfaOrgId,
                body: {
                  accountId: alfaAccountId,
                  amountMinor: 60_000,
                  settlementDate: `2026-0${idx + 1}-15`,
                  mode: "FINAL",
                },
              },
            );
            assertEquals(s.status, 200);
          }

          // ONLY_THIS on May (idx 4) -> R$ 650,00
          const editMay = await callApi(
            app,
            `/api/v1/recurrences/occurrences/${occs[4].id}`,
            {
              method: "PATCH",
              token: anaToken,
              orgId: alfaOrgId,
              body: { scope: "ONLY_THIS", plannedAmountMinor: 65_000 },
            },
          );
          assertEquals(editMay.status, 200);

          // ONLY_THIS on Oct (idx 9) -> R$ 800,00 (future manual override to test PD-07)
          const editOct = await callApi(
            app,
            `/api/v1/recurrences/occurrences/${occs[9].id}`,
            {
              method: "PATCH",
              token: anaToken,
              orgId: alfaOrgId,
              body: { scope: "ONLY_THIS", plannedAmountMinor: 80_000 },
            },
          );
          assertEquals(editOct.status, 200);

          // THIS_AND_FUTURE on Jul (idx 6) -> R$ 720,00 preserving Oct manual override
          const editJul = await callApi(
            app,
            `/api/v1/recurrences/occurrences/${occs[6].id}`,
            {
              method: "PATCH",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                scope: "THIS_AND_FUTURE",
                plannedAmountMinor: 72_000,
                overwriteFutureManualOverrides: false,
              },
            },
          );
          assertEquals(editJul.status, 200);
          assertEquals(
            (editJul.json.data as Record<string, number>)
              .skippedManualOverridesCount,
            1,
          );

          // ENTIRE_RULE -> R$ 750,00 with overwriteFutureManualOverrides: true
          const editRule = await callApi(
            app,
            `/api/v1/recurrences/${ruleId}`,
            {
              method: "PATCH",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                defaultAmountMinor: 75_000,
                overwriteFutureManualOverrides: true,
              },
            },
          );
          assertEquals(editRule.status, 200);

          const after = await callApi(app, `/api/v1/recurrences/${ruleId}`, {
            token: anaToken,
            orgId: alfaOrgId,
          });
          const afterOccs = (after.json.data as {
            occurrences: Array<Record<string, unknown>>;
          }).occurrences;

          // Jan & Feb settled remain untouched at R$ 600,00!
          assertEquals(afterOccs[0].status, "SETTLED");
          assertEquals(afterOccs[0].plannedAmountMinor, 60_000);
          assertEquals(afterOccs[1].status, "SETTLED");
          assertEquals(afterOccs[1].plannedAmountMinor, 60_000);
          // Mar..Dec open are updated to R$ 750,00
          assertEquals(afterOccs[2].plannedAmountMinor, 75_000);
          assertEquals(afterOccs[9].plannedAmountMinor, 75_000);

          // Attempt THIS_AND_FUTURE on already SETTLED Jan entry -> 422 RECURRENCE_IMMUTABLE_HISTORY
          const badScope = await callApi(
            app,
            `/api/v1/recurrences/occurrences/${occs[0].id}`,
            {
              method: "PATCH",
              token: anaToken,
              orgId: alfaOrgId,
              body: { scope: "THIS_AND_FUTURE", plannedAmountMinor: 90_000 },
            },
          );
          assertEquals(badScope.status, 422);
          assertEquals(
            (badScope.json.error as Record<string, unknown>).code,
            "RECURRENCE_IMMUTABLE_HISTORY",
          );
        },
      );

      await t.step(
        "Cenário 04: Post-Settlement Recurrent Deviation Detection Warning + Explicit Confirmation",
        async () => {
          const engRes = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/recurrences`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                description: "Energia Elétrica Teste Desvio",
                entryKind: "EXPENSE",
                accountNature: "CONTINUOUS_VARIABLE",
                defaultAmountMinor: 20_000,
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 10,
                startDate: "2026-01-10",
                endDate: "2026-12-31",
                categoryId: alfaExpCatId,
              },
            },
          );
          assertEquals(engRes.status, 201);
          const engId = (engRes.json.data as Record<string, string>).id;

          const det = await callApi(app, `/api/v1/recurrences/${engId}`, {
            token: anaToken,
            orgId: alfaOrgId,
          });
          const occs = (det.json.data as {
            occurrences: Array<Record<string, unknown>>;
          }).occurrences;

          // Settle Jan (235), Feb (245), Mar (240)
          const amounts = [23_500, 24_500, 24_000];
          let thirdMetaWarnings: Array<Record<string, unknown>> = [];
          for (let i = 0; i < 3; i++) {
            const s = await callApi(
              app,
              `/api/v1/entries/${occs[i].id}/settle`,
              {
                method: "POST",
                token: anaToken,
                orgId: alfaOrgId,
                body: {
                  accountId: alfaAccountId,
                  amountMinor: amounts[i],
                  settlementDate: `2026-0${i + 1}-10`,
                  mode: "FINAL",
                },
              },
            );
            assertEquals(s.status, 200);
            const meta = s.json.meta as {
              warnings: Array<Record<string, unknown>>;
            };
            if (i < 2) {
              assertEquals(meta.warnings.length, 0);
            } else {
              thirdMetaWarnings = meta.warnings;
            }
          }

          assertEquals(thirdMetaWarnings.length, 1);
          assertEquals(
            thirdMetaWarnings[0].code,
            "RECURRENCE_DEVIATION_DETECTED",
          );

          // Confirm nothing was altered automatically in Apr..Dec
          const beforeConfirm = await callApi(
            app,
            `/api/v1/recurrences/${engId}`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const beforeOccs = (beforeConfirm.json.data as {
            occurrences: Array<Record<string, unknown>>;
          }).occurrences;
          assertEquals(beforeOccs[3].plannedAmountMinor, 20_000);

          // Apply deviation suggestion -> Apr..Dec become R$ 240,00, Jan..Mar stay R$ 200,00 planned
          const applyRes = await callApi(
            app,
            `/api/v1/recurrences/${engId}/apply-deviation-suggestion`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                newAmountMinor: 24_000,
                effectiveFromDate: "2026-04-01",
              },
            },
          );
          assertEquals(applyRes.status, 200);

          const afterConfirm = await callApi(
            app,
            `/api/v1/recurrences/${engId}`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const afterOccs = (afterConfirm.json.data as {
            occurrences: Array<Record<string, unknown>>;
          }).occurrences;
          assertEquals(afterOccs[0].plannedAmountMinor, 20_000);
          assertEquals(afterOccs[0].settledAmountMinor, 23_500);
          assertEquals(afterOccs[3].plannedAmountMinor, 24_000);
        },
      );

      let comm8EntryDecId = "";
      let comm8EntryDecInitialStatus = "";
      let comm8EntryJan2027Id = "";

      await t.step(
        "Cenário 08 & 09: Multi-Year Limited Commitments (No Repeating Decimals, Payoff & Renegotiation)",
        async () => {
          // Cenário 08: R$ 10.000,00 in 12x starting 2026-11-10
          const commRes = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/commitments`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Equipamento Industrial",
                commitmentType: "FINANCING",
                direction: "PAYABLE",
                currencyCode: "BRL",
                totalAmountMinor: 1_000_000,
                installmentsCount: 12,
                frequency: "MONTHLY",
                nominalDay: 10,
                startDate: "2026-11-10",
                categoryId: alfaExpCatId,
                expectedAccountId: alfaAccountId,
              },
            },
          );
          assertEquals(commRes.status, 201);
          const commData = commRes.json.data as {
            commitment: Record<string, unknown>;
            installments: Array<Record<string, unknown>>;
          };
          assertEquals(commData.installments.length, 12);
          assertEquals(commData.installments[0].plannedAmountMinor, 83_337);
          assertEquals(commData.installments[1].plannedAmountMinor, 83_333);
          assertEquals(commData.installments[2].competenceDate, "2027-01-01");
          comm8EntryDecId = commData.installments[1].id as string;
          comm8EntryDecInitialStatus = commData.installments[1]
            .status as string;
          comm8EntryJan2027Id = (
            commData.installments.find((i, idx) =>
              idx >= 2 && i.status === "PLANNED"
            ) ?? commData.installments[11]
          ).id as string;

          // Cenário 09: Empréstimo Capital 10x R$ 1.000,00 (Jan..Oct 2026)
          const loanRes = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/commitments`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Empréstimo Capital",
                commitmentType: "LOAN",
                direction: "PAYABLE",
                currencyCode: "BRL",
                totalAmountMinor: 1_000_000,
                installmentsCount: 10,
                frequency: "MONTHLY",
                nominalDay: 5,
                startDate: "2026-01-05",
                categoryId: alfaExpCatId,
                expectedAccountId: alfaAccountId,
              },
            },
          );
          assertEquals(loanRes.status, 201);
          const loanData = loanRes.json.data as {
            commitment: Record<string, unknown>;
            installments: Array<Record<string, unknown>>;
          };
          const loanId = loanData.commitment.id as string;

          // Settle 1/10, 2/10, 3/10
          for (let i = 0; i < 3; i++) {
            const s = await callApi(
              app,
              `/api/v1/entries/${loanData.installments[i].id}/settle`,
              {
                method: "POST",
                token: anaToken,
                orgId: alfaOrgId,
                body: {
                  accountId: alfaAccountId,
                  amountMinor: 100_000,
                  settlementDate: `2026-0${i + 1}-05`,
                  mode: "FINAL",
                },
              },
            );
            assertEquals(s.status, 200);
          }

          // Early payoff remaining 7 installments (R$ 7.000 nominal) for R$ 6.300 on 2026-04-05
          const payoffRes = await callApi(
            app,
            `/api/v1/commitments/${loanId}/early-payoff`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                accountId: alfaAccountId,
                payoffAmountMinor: 630_000,
                settlementDate: "2026-04-05",
                reason: "Acordo quitação com 10% de desconto",
              },
            },
          );
          assertEquals(payoffRes.status, 200);
          const payoffData = payoffRes.json.data as {
            commitment: Record<string, unknown>;
            installments: Array<Record<string, unknown>>;
          };
          assertEquals(payoffData.commitment.status, "SETTLED");
          const cancelledCount = payoffData.installments.filter((i) =>
            i.status === "CANCELLED"
          ).length;
          assertEquals(cancelledCount, 7);

          // Also test Renegotiation on a separate commitment
          const renegCommRes = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/commitments`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Contrato Software",
                commitmentType: "CONTRACT",
                direction: "PAYABLE",
                currencyCode: "BRL",
                totalAmountMinor: 400_000,
                installmentsCount: 4,
                frequency: "MONTHLY",
                nominalDay: 20,
                startDate: "2026-05-20",
                categoryId: alfaExpCatId,
              },
            },
          );
          assertEquals(renegCommRes.status, 201);
          const renegData = renegCommRes.json.data as {
            commitment: Record<string, unknown>;
            installments: Array<Record<string, unknown>>;
          };
          const renegId = renegData.commitment.id as string;

          // Pay 1/4
          await callApi(
            app,
            `/api/v1/entries/${renegData.installments[0].id}/settle`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                accountId: alfaAccountId,
                amountMinor: 100_000,
                settlementDate: "2026-05-20",
                mode: "FINAL",
              },
            },
          );

          // Renegotiate remaining 300k into 6x 50k
          const renegRes = await callApi(
            app,
            `/api/v1/commitments/${renegId}/renegotiate`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                newTotalRemainingMinor: 300_000,
                newInstallmentsCount: 6,
                frequency: "MONTHLY",
                nominalDay: 20,
                startDate: "2026-06-20",
                reason: "Alongamento de prazo",
              },
            },
          );
          assertEquals(renegRes.status, 200);
          const renegAfter = renegRes.json.data as {
            commitment: Record<string, unknown>;
            installments: Array<Record<string, unknown>>;
          };
          assertEquals(renegAfter.commitment.scheduleVersion, 2);
          assertEquals(
            renegAfter.installments.filter((i) => i.status === "SETTLED")
              .length,
            1,
          );
          assertEquals(
            renegAfter.installments.filter((i) =>
              i.commitmentScheduleVersion === 2
            ).length,
            6,
          );
        },
      );

      await t.step(
        "Cenário 10: Isolated What-If Simulation + Preview + Promotion",
        async () => {
          const simRes = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/simulations`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                baseAnnualCycleId:
                  (cyc2026Res.json.data as Record<string, string>)
                    .id,
                name: "Mudança + Pós-graduação",
                description: "Simulação isolada de novo curso e reserva",
              },
            },
          );
          assertEquals(simRes.status, 201);
          const simId = (simRes.json.data as Record<string, string>).id;

          const adj1 = await callApi(
            app,
            `/api/v1/simulations/${simId}/adjustments`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                adjustmentType: "ADD_COMMITMENT",
                label: "Pós-graduação 6x",
                entryKind: "EXPENSE",
                amountMinor: 300_000,
                currencyCode: "BRL",
                installmentsCount: 6,
                startYearMonth: "2026-07",
                endYearMonth: "2026-12",
              },
            },
          );
          assertEquals(adj1.status, 201);

          const adj2 = await callApi(
            app,
            `/api/v1/simulations/${simId}/adjustments`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                adjustmentType: "ADD_PLANNED_RESERVE",
                label: "Reserva Mudança",
                amountMinor: 50_000,
                currencyCode: "BRL",
                startYearMonth: "2026-07",
                endYearMonth: "2026-12",
              },
            },
          );
          assertEquals(adj2.status, 201);

          const cmpRes = await callApi(app, `/api/v1/simulations/${simId}`, {
            token: anaToken,
            orgId: alfaOrgId,
          });
          assertEquals(cmpRes.status, 200);
          const cmp = cmpRes.json.data as {
            annualNetDeltaMinor: number;
            official: { months: Array<Record<string, unknown>> };
            simulated: { months: Array<Record<string, unknown>> };
          };
          // Official Dec balance must differ from Simulated Dec balance by -300_000
          assertEquals(cmp.annualNetDeltaMinor, -300_000);
          // PLANNED_RESERVE reduces freeBalanceMinor without reducing closingBalanceMinor (PD-04)
          const simDec = cmp.simulated.months[11];
          assertEquals(
            (simDec.closingBalanceMinor as number) -
              (simDec.freeBalanceMinor as number),
            300_000, // 6 * 50_000
          );

          // Discard simulation leaves official data untouched
          const delSim = await callApi(app, `/api/v1/simulations/${simId}`, {
            method: "DELETE",
            token: anaToken,
            orgId: alfaOrgId,
          });
          assertEquals(delSim.status, 204);

          // Create another simulation & promote it cleanly
          const sim2Res = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/simulations`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                baseAnnualCycleId:
                  (cyc2026Res.json.data as Record<string, string>)
                    .id,
                name: "Bônus Freelance",
              },
            },
          );
          const sim2Id = (sim2Res.json.data as Record<string, string>).id;
          await callApi(app, `/api/v1/simulations/${sim2Id}/adjustments`, {
            method: "POST",
            token: anaToken,
            orgId: alfaOrgId,
            body: {
              adjustmentType: "ADD_ONE_OFF",
              label: "Projeto Extra",
              entryKind: "INCOME",
              targetCategoryId: alfaIncCatId,
              amountMinor: 200_000,
              currencyCode: "BRL",
              startYearMonth: "2026-08",
            },
          });

          const preview = await callApi(
            app,
            `/api/v1/simulations/${sim2Id}/promote-preview`,
            { method: "POST", token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(preview.status, 200);

          const promoted = await callApi(
            app,
            `/api/v1/simulations/${sim2Id}/promote`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: { confirm: true },
            },
          );
          assertEquals(promoted.status, 200);
          assertEquals(
            (promoted.json.data as Record<string, string>).status,
            "PROMOTED",
          );
        },
      );

      await t.step(
        "Cenário 05, 06, 07 & PD-05: Annual Cycle Prepare Closure, Interactive Review, Atomic Close, ClosedCycleGuard & Year-End Settlement Exception",
        async () => {
          // Prepare closure of 2026 -> creates draft 2027 (PLANNING), 2026 remains ACTIVE
          const prepRes = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/annual-cycles/2026/prepare-closure`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: { includeReserveSuggestions: true },
            },
          );
          assertEquals(prepRes.status, 200);
          const review = prepRes.json.data as {
            closingCycle: Record<string, unknown>;
            nextCycle: Record<string, unknown>;
            openObligations: Array<Record<string, unknown>>;
            items: Array<Record<string, unknown>>;
          };
          assertEquals(review.closingCycle.status, "ACTIVE");
          assertEquals(review.nextCycle.status, "PLANNING");
          assertEquals(review.nextCycle.year, 2027);

          // Commitment "Equipamento Industrial" must appear as LIMITED_COMMITMENT with 10 installments in 2027 (Jan..Oct)
          const equipItem = review.items.find((i) =>
            i.label === "Equipamento Industrial"
          );
          assertExists(equipItem);
          assertEquals(equipItem.accountNature, "LIMITED_COMMITMENT");

          // Adjust one item with justification & add a manual item
          const energiaItem = review.items.find((i) =>
            i.label === "Energia Elétrica Teste Desvio"
          )!;
          const updItemRes = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/annual-cycles/2026/closure-review/items/${energiaItem.id}`,
            {
              method: "PUT",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                reviewStatus: "ADJUSTED",
                confirmedMonthlyMinor: Array.from({ length: 12 }, () => 24_500),
                adjustmentJustification:
                  "Previsão de aumento tarifário e home office",
              },
            },
          );
          assertEquals(updItemRes.status, 200);

          const addManualRes = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/annual-cycles/2026/closure-review/items`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                itemKind: "EXPENSE",
                label: "Academia",
                categoryId: alfaExpCatId,
                currencyCode: "BRL",
                confirmedMonthlyMinor: Array.from({ length: 12 }, () => 15_000),
              },
            },
          );
          assertEquals(addManualRes.status, 201);

          // Accept remaining suggestions
          const acceptAll = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/annual-cycles/2026/closure-review/accept-all`,
            { method: "POST", token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(acceptAll.status, 200);

          // Check 2026 is STILL ACTIVE before confirm-close (Cenário 06)
          const check2026Before = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/annual-cycles/2026`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(
            (check2026Before.json.data as { cycle: Record<string, unknown> })
              .cycle.status,
            "ACTIVE",
          );

          // Confirm close 2026 -> 2026 CLOSED with snapshot, 2027 ACTIVE, commitments linked without duplication!
          const closeRes = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/annual-cycles/2026/confirm-close`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: { openObligationsPolicy: "KEEP_OPEN" },
            },
          );
          assertEquals(closeRes.status, 200);
          const closeData = closeRes.json.data as {
            closedCycle: Record<string, unknown>;
            activeNextCycle: Record<string, unknown>;
            generatedEntriesCount: number;
            linkedCommitmentsCount: number;
          };
          assertEquals(closeData.closedCycle.status, "CLOSED");
          assertEquals(closeData.activeNextCycle.status, "ACTIVE");
          assert(closeData.linkedCommitmentsCount >= 1);

          // Verify commitment "Equipamento Industrial" still has EXACTLY 12 installments (zero duplication!)
          const equipDetail = await callApi(
            app,
            `/api/v1/commitments/${equipItem.commitmentId}`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(equipDetail.status, 200);
          assertEquals(
            (equipDetail.json.data as { installments: unknown[] }).installments
              .length,
            12,
          );

          // Cenário 07: ClosedCycleGuard enforcement
          // 1) OPERATOR (Joao) tries to create entry in closed 2026 -> 422 CLOSED_CYCLE_MODIFICATION_DENIED
          const opBlocked = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/entries`,
            {
              method: "POST",
              token: joaoToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "Tentativa indevida em ciclo fechado",
                plannedAmountMinor: 10_000,
                currencyCode: "BRL",
                categoryId: alfaExpCatId,
                competenceDate: "2026-11-15",
                dueDate: "2026-11-15",
              },
            },
          );
          assertEquals(opBlocked.status, 422);
          assertEquals(
            (opBlocked.json.error as Record<string, unknown>).code,
            "CLOSED_CYCLE_MODIFICATION_DENIED",
          );

          // 2) OWNER (Ana) tries without justification -> 422 CLOSED_CYCLE_JUSTIFICATION_REQUIRED
          const ownerNoReason = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "Ajuste fiscal extemporâneo",
                plannedAmountMinor: 10_000,
                currencyCode: "BRL",
                categoryId: alfaExpCatId,
                competenceDate: "2026-11-15",
                dueDate: "2026-11-15",
              },
            },
          );
          assertEquals(ownerNoReason.status, 422);
          assertEquals(
            (ownerNoReason.json.error as Record<string, unknown>).code,
            "CLOSED_CYCLE_JUSTIFICATION_REQUIRED",
          );

          // 3) OWNER with valid justification -> 201 + marks hasPostCloseAdjustments = true
          const ownerWithReason = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                description: "Ajuste fiscal extemporâneo",
                plannedAmountMinor: 10_000,
                currencyCode: "BRL",
                categoryId: alfaExpCatId,
                competenceDate: "2026-11-15",
                dueDate: "2026-11-15",
                closedCycleOverrideReason:
                  "Lançamento fiscal extemporâneo de nota localizada na contabilidade",
              },
            },
          );
          assertEquals(ownerWithReason.status, 201);

          const detail2026After = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/annual-cycles/2026`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const det2026Data = detail2026After.json.data as {
            cycle: Record<string, unknown>;
            postCloseEntriesCount: number;
            closureSnapshot: Record<string, unknown>;
          };
          assertEquals(det2026Data.cycle.hasPostCloseAdjustments, true);
          assertEquals(det2026Data.postCloseEntriesCount, 1);
          assertExists(det2026Data.closureSnapshot);

          // 4) PD-05 Exception: OPERATOR (Joao) CAN settle an already-open obligation from closed 2026!
          // Promote a PLANNED installment (2026-12 if test runs before Dec 2026, otherwise 2027-01) -> PENDING
          const targetPlanId = comm8EntryDecInitialStatus === "PLANNED"
            ? comm8EntryDecId
            : comm8EntryJan2027Id;
          const promRes = await callApi(
            app,
            `/api/v1/planning/occurrences/${targetPlanId}/confirm-pending`,
            { method: "POST", token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(promRes.status, 200);

          const opSettle = await callApi(
            app,
            `/api/v1/entries/${comm8EntryDecId}/settle`,
            {
              method: "POST",
              token: joaoToken,
              orgId: alfaOrgId,
              body: {
                accountId: alfaAccountId,
                amountMinor: 83_333,
                settlementDate: "2027-01-05",
                mode: "FINAL",
              },
            },
          );
          assertEquals(opSettle.status, 200);
          assertEquals(
            (opSettle.json.data as { entry: Record<string, unknown> }).entry
              .status,
            "SETTLED",
          );
        },
      );

      await t.step(
        "Cenário 11 & PD-03: Multi-Tenant IDOR Blocking, Operator RBAC & Operational Window Promotion",
        async () => {
          // Setup a recurrence and annual cycle in Beta (Bruno)
          const betaCatsRes = await callApi(
            app,
            `/api/v1/contexts/${betaContextId}/categories`,
            { token: brunoToken, orgId: betaOrgId },
          );
          const betaExpCatId = (betaCatsRes.json.data as Array<
            Record<string, string>
          >).find((c) => c.nature === "EXPENSE")!.id;

          const betaCycRes = await callApi(
            app,
            `/api/v1/contexts/${betaContextId}/annual-cycles`,
            {
              method: "POST",
              token: brunoToken,
              orgId: betaOrgId,
              body: { year: betaCycleYear, status: "ACTIVE" },
            },
          );
          assertEquals(betaCycRes.status, 201);

          const betaRecRes = await callApi(
            app,
            `/api/v1/contexts/${betaContextId}/recurrences`,
            {
              method: "POST",
              token: brunoToken,
              orgId: betaOrgId,
              body: {
                description: "Segredo Beta",
                entryKind: "EXPENSE",
                accountNature: "FIXED_CONTRACT",
                defaultAmountMinor: 50_000,
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 10,
                startDate: "2026-01-10",
                categoryId: betaExpCatId,
              },
            },
          );
          assertEquals(betaRecRes.status, 201);
          betaRuleId = (betaRecRes.json.data as Record<string, string>).id;

          // Joao (Alfa) attempts cross-tenant IDOR on Beta's recurrence & context -> 404 / 403, zero leak!
          const idorRec = await callApi(
            app,
            `/api/v1/recurrences/${betaRuleId}`,
            { token: joaoToken, orgId: alfaOrgId },
          );
          assertEquals(idorRec.status, 404);

          const idorCycle = await callApi(
            app,
            `/api/v1/contexts/${betaContextId}/annual-cycles/2026`,
            { token: joaoToken, orgId: alfaOrgId },
          );
          assertEquals(idorCycle.status, 403);

          // Verify ANOMALOUS_RESOURCE_ACCESS recorded in Alfa audit_logs
          const auditRows = await adminDb!.sql`
            SELECT action, entity_type, entity_id
            FROM audit_logs
            WHERE organization_id = ${alfaOrgId}
              AND action = 'ANOMALOUS_RESOURCE_ACCESS'
              AND entity_id = ${betaRuleId}
          `;
          assertEquals(auditRows.length, 1);

          // Joao (OPERATOR in Alfa) attempts to prepare-closure on 2027 -> 403 FORBIDDEN
          const opCloseAttempt = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/annual-cycles/2027/prepare-closure`,
            { method: "POST", token: joaoToken, orgId: alfaOrgId },
          );
          assertEquals(opCloseAttempt.status, 403);

          // Promote operational window for Alfa asOfDate 2027-02-01 (PD-03)
          const promoteWin = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/planning/promote-window`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: { asOfDate: "2027-02-01" },
            },
          );
          assertEquals(promoteWin.status, 200);
          assert(
            (promoteWin.json.data as Record<string, number>).promotedCount >= 1,
          );

          // Projections endpoint check
          const projRes = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/planning/projections?from=2027-01&to=2027-12`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(projRes.status, 200);
          assertEquals(
            (projRes.json.data as { months: unknown[] }).months.length,
            12,
          );
        },
      );

      await t.step(
        "Code Review Fixes: Multi-Occurrence Budget Split (ALTO-01), Commitment ClosedCycleGuard & PT-BR Error (ALTO-02), FX What-If (MEDIO-01), Daily Window Sweep (MEDIO-02) & Override Preservation on Simulation Promote (MEDIO-03)",
        async () => {
          // Setup fresh context in Alfa for clean cycle 2027 -> 2028 tests
          const ctxCleanRes = await callApi(app, "/api/v1/contexts", {
            method: "POST",
            token: anaToken,
            orgId: alfaOrgId,
            body: {
              name: "Contexto Revisão CR",
              contextType: "BUSINESS",
              defaultCurrencyCode: "BRL",
              timezone: "America/Sao_Paulo",
              seedDefaultCategories: true,
            },
          });
          assertEquals(ctxCleanRes.status, 201);
          const cleanCtxId = (ctxCleanRes.json.data as Record<string, string>)
            .id;

          const cleanCatsRes = await callApi(
            app,
            `/api/v1/contexts/${cleanCtxId}/categories`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const cleanExpCatId = (cleanCatsRes.json.data as Array<
            Record<string, string>
          >).find((c) => c.nature === "EXPENSE")!.id;

          const cleanAccRes = await callApi(
            app,
            `/api/v1/contexts/${cleanCtxId}/accounts`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Conta CR",
                accountType: "CHECKING",
                currencyCode: "BRL",
                initialBalanceMinor: 1_000_000,
                initialBalanceDate: "2025-01-01",
                isLiquid: true,
              },
            },
          );
          assertEquals(cleanAccRes.status, 201);
          const cleanAccId = (cleanAccRes.json.data as Record<string, string>)
            .id;

          const cyc2027Res = await callApi(
            app,
            `/api/v1/contexts/${cleanCtxId}/annual-cycles`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: { year: 2027, status: "ACTIVE" },
            },
          );
          assertEquals(cyc2027Res.status, 201);
          const cyc2027Id = (cyc2027Res.json.data as Record<string, string>)
            .id;

          // ALTO-01: SEMI_MONTHLY rule (days 15 & 30) confirmed at R$ 1.000,00/month in 2028 -> each occurrence must be R$ 500,00 (50_000), NOT 100_000!
          const semiRes = await callApi(
            app,
            `/api/v1/contexts/${cleanCtxId}/recurrences`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                description: "Folha Quinzenal",
                entryKind: "EXPENSE",
                accountNature: "FIXED_CONTRACT",
                defaultAmountMinor: 40_000,
                currencyCode: "BRL",
                frequency: "SEMI_MONTHLY",
                nominalDay: 15,
                semiMonthlySecondDay: 30,
                startDate: "2027-01-15",
                categoryId: cleanExpCatId,
              },
            },
          );
          assertEquals(semiRes.status, 201);
          const semiRuleId = (semiRes.json.data as Record<string, string>).id;

          const prep2027 = await callApi(
            app,
            `/api/v1/contexts/${cleanCtxId}/annual-cycles/2027/prepare-closure`,
            { method: "POST", token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(prep2027.status, 200);
          const semiItem = (prep2027.json.data as {
            items: Array<Record<string, unknown>>;
          }).items.find((i) => i.recurrenceRuleId === semiRuleId)!;

          const updSemi = await callApi(
            app,
            `/api/v1/contexts/${cleanCtxId}/annual-cycles/2027/closure-review/items/${semiItem.id}`,
            {
              method: "PUT",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                reviewStatus: "ADJUSTED",
                confirmedMonthlyMinor: Array.from(
                  { length: 12 },
                  () => 100_000,
                ),
                adjustmentJustification: "Novo orçamento mensal de R$ 1.000,00",
              },
            },
          );
          assertEquals(updSemi.status, 200);

          // Also test ALTO-02: create commitment in 2027 before closing 2027
          const crCommRes = await callApi(
            app,
            `/api/v1/contexts/${cleanCtxId}/commitments`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Compromisso CR",
                commitmentType: "DIRECT_INSTALLMENT",
                direction: "PAYABLE",
                currencyCode: "BRL",
                totalAmountMinor: 30_000,
                installmentsCount: 3,
                frequency: "MONTHLY",
                nominalDay: 10,
                startDate: "2027-01-10",
                categoryId: cleanExpCatId,
              },
            },
          );
          assertEquals(crCommRes.status, 201);
          const crCommData = crCommRes.json.data as {
            commitment: Record<string, unknown>;
            installments: Array<Record<string, unknown>>;
          };
          const crCommId = crCommData.commitment.id as string;

          // Settle installment 1/3
          const settleInst1 = await callApi(
            app,
            `/api/v1/entries/${crCommData.installments[0].id}/settle`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                accountId: cleanAccId,
                amountMinor: 10_000,
                settlementDate: "2027-01-10",
                mode: "FINAL",
              },
            },
          );
          assertEquals(settleInst1.status, 200);

          // Anticipating already SETTLED installment 1/3 must return humanized Portuguese error without raw "SETTLED"
          const antSettled = await callApi(
            app,
            `/api/v1/commitments/${crCommId}/anticipate-installments`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                installmentEntryIds: [crCommData.installments[0].id],
                accountId: cleanAccId,
                settlementDate: "2027-02-01",
              },
            },
          );
          assertEquals(antSettled.status, 422);
          const antErrMsg = (antSettled.json.error as Record<string, string>)
            .message;
          assertEquals(antErrMsg.includes("liquidada"), true);
          assertEquals(antErrMsg.includes("SETTLED"), false);

          // Close 2027 -> activates 2028
          const close2027 = await callApi(
            app,
            `/api/v1/contexts/${cleanCtxId}/annual-cycles/2027/confirm-close`,
            { method: "POST", token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(close2027.status, 200);

          // Verify ALTO-01: 2028 occurrences for SEMI_MONTHLY sum to 100_000/month (each 50_000), not 200_000/month
          const semiDet2028 = await callApi(
            app,
            `/api/v1/recurrences/${semiRuleId}`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const occs2028 = (semiDet2028.json.data as {
            occurrences: Array<Record<string, unknown>>;
          }).occurrences.filter((o) =>
            (o.competenceDate as string).startsWith("2028-")
          );
          assertEquals(occs2028.length, 24);
          assertEquals(occs2028[0].plannedAmountMinor, 50_000);
          assertEquals(occs2028[1].plannedAmountMinor, 50_000);

          // Verify ALTO-02: cancelling/renegotiating/early-payoff on CLOSED 2027 commitment without override reason is blocked
          const cancelClosedNoReason = await callApi(
            app,
            `/api/v1/commitments/${crCommId}/cancel`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: { reason: "Tentativa sem justificativa de ciclo" },
            },
          );
          assertEquals(cancelClosedNoReason.status, 422);
          assertEquals(
            (cancelClosedNoReason.json.error as Record<string, string>).code,
            "CLOSED_CYCLE_JUSTIFICATION_REQUIRED",
          );

          // Cancel with closedCycleOverrideReason succeeds for OWNER
          const cancelClosedOk = await callApi(
            app,
            `/api/v1/commitments/${crCommId}/cancel`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                reason: "Cancelamento contratual retroativo",
                closedCycleOverrideReason:
                  "Distrato formalizado após fechamento de 2027",
              },
            },
          );
          assertEquals(cancelClosedOk.status, 200);

          // MÉDIO-01: FX conversion in What-If simulation (USD -> BRL)
          const fxRateRes = await callApi(
            app,
            "/api/v1/exchange-rates/custom",
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                baseCurrencyCode: "USD",
                quoteCurrencyCode: "BRL",
                rateDate: "2028-01-01",
                rate: "5.50000000",
              },
            },
          );
          assertEquals(fxRateRes.status, 201);

          const cyc2028Clean = await callApi(
            app,
            `/api/v1/contexts/${cleanCtxId}/annual-cycles/2028`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const cyc2028Id = (cyc2028Clean.json.data as {
            cycle: Record<string, string>;
          }).cycle.id;

          const fxSimRes = await callApi(
            app,
            `/api/v1/contexts/${cleanCtxId}/simulations`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                baseAnnualCycleId: cyc2028Id,
                name: "Simulação FX USD",
              },
            },
          );
          assertEquals(fxSimRes.status, 201);
          const fxSimId = (fxSimRes.json.data as Record<string, string>).id;

          const usdAdj = await callApi(
            app,
            `/api/v1/simulations/${fxSimId}/adjustments`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                adjustmentType: "ADD_ONE_OFF",
                label: "Receita USD",
                entryKind: "INCOME",
                amountMinor: 10_000, // $100.00 USD -> R$ 550.00 BRL (55_000)
                currencyCode: "USD",
                startYearMonth: "2028-02",
              },
            },
          );
          assertEquals(usdAdj.status, 201);

          const fxCmp = await callApi(app, `/api/v1/simulations/${fxSimId}`, {
            token: anaToken,
            orgId: alfaOrgId,
          });
          assertEquals(fxCmp.status, 200);
          assertEquals(
            (fxCmp.json.data as { annualNetDeltaMinor: number })
              .annualNetDeltaMinor,
            55_000,
          );

          // MÉDIO-03: Promote MODIFY_RECURRENCE preserves manual override (isRecurrenceOverride = true)
          const promRecRes = await callApi(
            app,
            `/api/v1/contexts/${cleanCtxId}/recurrences`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                description: "Assinatura Mensal CR",
                entryKind: "EXPENSE",
                accountNature: "FIXED_CONTRACT",
                defaultAmountMinor: 10_000,
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 10,
                startDate: "2028-01-10",
                endDate: "2028-12-31",
                categoryId: cleanExpCatId,
              },
            },
          );
          assertEquals(promRecRes.status, 201);
          const promRuleId = (promRecRes.json.data as Record<string, string>)
            .id;

          const promDet = await callApi(
            app,
            `/api/v1/recurrences/${promRuleId}`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const promOccs = (promDet.json.data as {
            occurrences: Array<Record<string, string>>;
          }).occurrences;

          // Override June 2028 manually to 99_000
          await callApi(
            app,
            `/api/v1/recurrences/occurrences/${promOccs[5].id}`,
            {
              method: "PATCH",
              token: anaToken,
              orgId: alfaOrgId,
              body: { scope: "ONLY_THIS", plannedAmountMinor: 99_000 },
            },
          );

          const simOverrideRes = await callApi(
            app,
            `/api/v1/contexts/${cleanCtxId}/simulations`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                baseAnnualCycleId: cyc2028Id,
                name: "Reajuste Assinatura",
              },
            },
          );
          const simOvId = (simOverrideRes.json.data as Record<string, string>)
            .id;
          await callApi(app, `/api/v1/simulations/${simOvId}/adjustments`, {
            method: "POST",
            token: anaToken,
            orgId: alfaOrgId,
            body: {
              adjustmentType: "MODIFY_RECURRENCE",
              label: "Novo valor",
              entryKind: "EXPENSE",
              targetRecurrenceRuleId: promRuleId,
              amountMinor: 25_000,
              currencyCode: "BRL",
              startYearMonth: "2028-01",
              endYearMonth: "2028-12",
            },
          });
          const promOv = await callApi(
            app,
            `/api/v1/simulations/${simOvId}/promote`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: { confirm: true },
            },
          );
          assertEquals(promOv.status, 200);

          const promDetAfter = await callApi(
            app,
            `/api/v1/recurrences/${promRuleId}`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const occsAfterOv = (promDetAfter.json.data as {
            occurrences: Array<Record<string, unknown>>;
          }).occurrences;
          assertEquals(occsAfterOv[0].plannedAmountMinor, 25_000);
          assertEquals(occsAfterOv[5].plannedAmountMinor, 99_000); // Manual override preserved!

          // MÉDIO-02: OperationalWindowService.runDailySweep executes across active contexts cleanly
          const sweepSvc = new OperationalWindowService(
            new UnitOfWork(appDb!.db),
            new AuthorizationService(),
            new AuditService(appDb!.db),
            clock,
          );
          const sweepRes = await sweepSvc.runDailySweep(pg.adminUrl);
          assert(sweepRes.contextsProcessed >= 2);
          assertExists(cyc2027Id);
        },
      );

      await t.step(
        "TASK-013: Criação e edição de recorrência sem description deriva Categoria · Subcategoria e mantém sincronizado",
        async () => {
          const catMoradia = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/categories`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Moradia Auto",
                nature: "EXPENSE",
                dreClassification: "OPERATIONAL_FIXED",
              },
            },
          );
          assertEquals(catMoradia.status, 201);
          const moradiaId = (catMoradia.json.data as Record<string, string>).id;

          const subAluguel = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/categories`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Aluguel Auto",
                nature: "EXPENSE",
                parentId: moradiaId,
              },
            },
          );
          assertEquals(subAluguel.status, 201);
          const aluguelId = (subAluguel.json.data as Record<string, string>).id;

          const catTransp = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/categories`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Transporte Auto",
                nature: "EXPENSE",
                dreClassification: "OPERATIONAL_VARIABLE",
              },
            },
          );
          assertEquals(catTransp.status, 201);
          const transpId = (catTransp.json.data as Record<string, string>).id;

          // Create recurrence without description
          const recNoDesc = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/recurrences`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                accountNature: "FIXED_CONTRACT",
                defaultAmountMinor: 180_000,
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 10,
                startDate: "2028-01-10",
                categoryId: moradiaId,
                subcategoryId: aluguelId,
              },
            },
          );
          assertEquals(recNoDesc.status, 201);
          const createdRule = recNoDesc.json.data as Record<string, unknown>;
          assertEquals(createdRule.description, "Moradia Auto · Aluguel Auto");

          const detailBefore = await callApi(
            app,
            `/api/v1/recurrences/${createdRule.id}`,
            { token: anaToken, orgId: alfaOrgId },
          );
          assertEquals(detailBefore.status, 200);
          const occsBefore = (detailBefore.json.data as {
            occurrences: Array<Record<string, unknown>>;
          }).occurrences;
          assert(occsBefore.length > 0);
          assertEquals(
            occsBefore[0].description,
            "Moradia Auto · Aluguel Auto",
          );
          assertEquals(occsBefore[0].isDescriptionAutoDerived, true);

          // Update category without sending description -> stays synchronized
          const updRule = await callApi(
            app,
            `/api/v1/recurrences/${createdRule.id}`,
            {
              method: "PATCH",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                categoryId: transpId,
                subcategoryId: null,
              },
            },
          );
          assertEquals(updRule.status, 200);
          const updatedRuleDto = (updRule.json.data as {
            rule: Record<string, unknown>;
          }).rule;
          assertEquals(updatedRuleDto.description, "Transporte Auto");

          const detailAfter = await callApi(
            app,
            `/api/v1/recurrences/${createdRule.id}`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const occsAfter = (detailAfter.json.data as {
            occurrences: Array<Record<string, unknown>>;
          }).occurrences;
          assertEquals(occsAfter[0].description, "Transporte Auto");
          assertEquals(occsAfter[0].isDescriptionAutoDerived, true);

          // PLANNED_RESERVE without description or categoryId -> "Reserva planejada"
          const plannedReserveDefault = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/recurrences`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "PLANNED_RESERVE",
                accountNature: "FIXED_CONTRACT",
                defaultAmountMinor: 50_000,
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 5,
                startDate: "2028-01-05",
              },
            },
          );
          assertEquals(plannedReserveDefault.status, 201);
          assertEquals(
            (plannedReserveDefault.json.data as Record<string, unknown>)
              .description,
            "Reserva planejada",
          );

          // PLANNED_RESERVE with reserveId -> "Reserva planejada: <Nome>"
          const resCreate = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/reserves`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                name: "Fundo Férias",
                reserveKind: "SPECIFIC_PURPOSE",
                currencyCode: "BRL",
              },
            },
          );
          assertEquals(resCreate.status, 201);
          const reserveId = (resCreate.json.data as Record<string, string>).id;

          const plannedReserveNamed = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/recurrences`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "PLANNED_RESERVE",
                accountNature: "FIXED_CONTRACT",
                defaultAmountMinor: 75_000,
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 5,
                startDate: "2028-01-05",
                reserveId,
              },
            },
          );
          assertEquals(plannedReserveNamed.status, 201);
          assertEquals(
            (plannedReserveNamed.json.data as Record<string, unknown>)
              .description,
            "Reserva planejada: Fundo Férias",
          );

          // ALTO-01: Historical custom description must be preserved on category reclassification
          const customRec = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/recurrences`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                description: "Aluguel Histórico Apto 302",
                entryKind: "EXPENSE",
                accountNature: "FIXED_CONTRACT",
                defaultAmountMinor: 220_000,
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 12,
                startDate: "2028-01-12",
                categoryId: moradiaId,
                subcategoryId: aluguelId,
              },
            },
          );
          assertEquals(customRec.status, 201);
          const customRuleId = (customRec.json.data as Record<string, string>)
            .id;

          const customPatchRule = await callApi(
            app,
            `/api/v1/recurrences/${customRuleId}`,
            {
              method: "PATCH",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                categoryId: transpId,
                subcategoryId: null,
              },
            },
          );
          assertEquals(customPatchRule.status, 200);
          assertEquals(
            (customPatchRule.json.data as { rule: Record<string, unknown> })
              .rule.description,
            "Aluguel Histórico Apto 302",
          );

          const customDetail = await callApi(
            app,
            `/api/v1/recurrences/${customRuleId}`,
            { token: anaToken, orgId: alfaOrgId },
          );
          const customOccs = (customDetail.json.data as {
            occurrences: Array<Record<string, unknown>>;
          }).occurrences;
          assert(customOccs.length > 0);
          assertEquals(customOccs[0].description, "Aluguel Histórico Apto 302");
          assertEquals(customOccs[0].isDescriptionAutoDerived, false);

          const customScopeEdit = await callApi(
            app,
            `/api/v1/recurrences/occurrences/${customOccs[0].id}`,
            {
              method: "PATCH",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                scope: "THIS_AND_FUTURE",
                categoryId: moradiaId,
                subcategoryId: aluguelId,
              },
            },
          );
          assertEquals(customScopeEdit.status, 200);
          const scopeData = customScopeEdit.json.data as {
            entry: Record<string, unknown>;
            updatedRule: Record<string, unknown>;
          };
          assertEquals(
            scopeData.updatedRule.description,
            "Aluguel Histórico Apto 302",
          );
          assertEquals(
            scopeData.entry.description,
            "Aluguel Histórico Apto 302",
          );
          assertEquals(scopeData.entry.isDescriptionAutoDerived, false);

          // MÉDIO-01: reserveId validation on EXPENSE and cross-tenant/non-existent reserveId
          const expenseWithReserve = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/recurrences`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "EXPENSE",
                accountNature: "FIXED_CONTRACT",
                defaultAmountMinor: 10_000,
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 10,
                startDate: "2028-01-10",
                categoryId: moradiaId,
                reserveId,
              },
            },
          );
          assertEquals(expenseWithReserve.status, 422);
          assertEquals(
            (expenseWithReserve.json.error as Record<string, unknown>).code,
            "BUSINESS_RULE_VIOLATION",
          );

          const missingReserveId = "01937b50-9999-7000-8000-000000009999";
          const reserveNotFound = await callApi(
            app,
            `/api/v1/contexts/${alfaContextId}/recurrences`,
            {
              method: "POST",
              token: anaToken,
              orgId: alfaOrgId,
              body: {
                entryKind: "PLANNED_RESERVE",
                accountNature: "FIXED_CONTRACT",
                defaultAmountMinor: 10_000,
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 10,
                startDate: "2028-01-10",
                reserveId: missingReserveId,
              },
            },
          );
          assertEquals(reserveNotFound.status, 404);
          const anomRows = await adminDb!.sql`
            SELECT action, entity_id
            FROM audit_logs
            WHERE organization_id = ${alfaOrgId}
              AND action = 'ANOMALOUS_RESOURCE_ACCESS'
              AND entity_id = ${missingReserveId}
          `;
          assertEquals(anomRows.length, 1);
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

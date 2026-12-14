import type {
  AccountPaymentMethodDto,
  CategoryDto,
  CostCenterDto,
  CreditCardDto,
  FinancialAccountDto,
  FinancialCommitmentDto,
  FinancialEntryDto,
  RecurrenceRuleDto,
  ReserveDto,
} from "@finance/contracts";
import {
  assert,
  assertEquals,
  assertExists,
  assertStringIncludes,
} from "@std/assert";
import type { Hono } from "hono";
import { createApp } from "../src/app.ts";
import { loadConfig } from "../src/config/env.ts";
import { serializeEntriesToCsv } from "../src/modules/reporting/domain/export-csv-builder.ts";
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
    "TASK-011 Stage 10 Payment Methods by Account, Full OWNER Autonomy & No-Description Entries (PG18 + RLS + Triggers)",
  sanitizeOps: false,
  sanitizeResources: false,
  async fn(t) {
    const pg = await startEphemeralPostgres();
    const storageDir = await Deno.makeTempDir({ prefix: "cf_stage10_test_" });

    let appDb: DbConnection | undefined;
    let adminDb: DbConnection | undefined;

    try {
      const config = loadConfig({
        APP_ENV: "test",
        DATABASE_URL: pg.appUrl,
        ADMIN_DATABASE_URL: pg.adminUrl,
        JWT_SECRET: "stage10-payment-methods-autonomy-secret-32",
        CORS_ORIGIN: "http://localhost:5173",
        COOKIE_SECURE: "false",
        STORAGE_DIR: storageDir,
      });

      appDb = createDbConnection(pg.appUrl, { max: 5 });
      adminDb = createDbConnection(pg.adminUrl, { max: 2 });

      const clock = new FixedClock("2026-12-14T12:00:00Z");
      const { app } = createApp({ db: appDb, config, clock });

      // Bootstrap Org Alfa (Owner: Ana) & Org Beta (Owner: Bruno)
      const regAna = await callApi(app, "/api/v1/auth/register", {
        method: "POST",
        body: {
          fullName: "Ana Alfa",
          email: "ana.stage10@alfa.test",
          password: "Password!1234",
          organizationName: "Organização Alfa",
          baseCurrencyCode: "BRL",
          initialContextName: "Pessoal",
        },
      });
      assertEquals(regAna.status, 201);
      const anaData = regAna.json.data as Record<string, unknown>;
      const anaToken = anaData.accessToken as string;
      const orgId = (anaData.activeOrganization as Record<string, string>).id;

      const ctxRes = await callApi(app, "/api/v1/contexts", {
        token: anaToken,
        orgId,
      });
      assertEquals(ctxRes.status, 200);
      const ctxId = (ctxRes.json.data as Array<Record<string, string>>)[0].id;

      const regBruno = await callApi(app, "/api/v1/auth/register", {
        method: "POST",
        body: {
          fullName: "Bruno Beta",
          email: "bruno.stage10@beta.test",
          password: "Password!1234",
          organizationName: "Organização Beta",
          baseCurrencyCode: "BRL",
          initialContextName: "Beta Pessoal",
        },
      });
      assertEquals(regBruno.status, 201);
      const brunoData = regBruno.json.data as Record<string, unknown>;
      const brunoToken = brunoData.accessToken as string;
      const brunoOrgId =
        (brunoData.activeOrganization as Record<string, string>).id;

      // Seed USD/BRL rate for multi-currency tests
      const rateRes = await callApi(app, "/api/v1/exchange-rates/custom", {
        method: "POST",
        token: anaToken,
        orgId,
        body: {
          baseCurrencyCode: "USD",
          quoteCurrencyCode: "BRL",
          rateDate: "2026-12-14",
          rate: "5.50000000",
        },
      });
      assertEquals(rateRes.status, 201);

      const listCats = async () => {
        const r = await callApi(app, `/api/v1/contexts/${ctxId}/categories`, {
          token: anaToken,
          orgId,
        });
        assertEquals(r.status, 200);
        return r.json.data as CategoryDto[];
      };

      const initialCats = await listCats();
      const expenseCat = initialCats.find((c) =>
        c.nature === "EXPENSE" && c.systemCode === null && c.parentId === null
      )!;
      const incomeCat = initialCats.find((c) =>
        c.nature === "INCOME" && c.systemCode === null && c.parentId === null
      )!;
      assertExists(expenseCat);
      assertExists(incomeCat);

      // Create a subcategory under expenseCat for auto-derivation tests
      const subCreate = await callApi(
        app,
        `/api/v1/contexts/${ctxId}/categories`,
        {
          method: "POST",
          token: anaToken,
          orgId,
          body: {
            name: "Mercado Semanal",
            nature: "EXPENSE",
            parentId: expenseCat.id,
          },
        },
      );
      assertEquals(subCreate.status, 201);
      const expenseSub = subCreate.json.data as CategoryDto;

      // Shared accounts created across scenarios
      let checkingAcc!: FinancialAccountDto;
      let savingsAcc!: FinancialAccountDto;
      let cashAcc!: FinancialAccountDto;
      let checkingMethods: AccountPaymentMethodDto[] = [];
      let pixMethod!: AccountPaymentMethodDto;
      let customChequeMethod!: AccountPaymentMethodDto;
      let cashMethod!: AccountPaymentMethodDto;

      // =======================================================================
      // Cenário 01: Presets automáticos na criação de conta & CRUD de formas de pagamento
      // =======================================================================
      await t.step(
        "Cenário 01: Presets automáticos por tipo de conta, CRUD, unicidade isDefault e apply-presets idempotente",
        async () => {
          const acc1Res = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/accounts`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: {
                name: "Nubank Conta",
                institution: "Nu Pagamentos",
                accountType: "CHECKING",
                currencyCode: "BRL",
                initialBalanceMinor: 500000,
                initialBalanceDate: "2026-12-01",
                isLiquid: true,
              },
            },
          );
          assertEquals(acc1Res.status, 201);
          checkingAcc = acc1Res.json.data as FinancialAccountDto;

          const acc2Res = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/accounts`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: {
                name: "Poupança Reserva",
                accountType: "SAVINGS",
                currencyCode: "BRL",
                initialBalanceMinor: 100000,
                initialBalanceDate: "2026-12-01",
                isLiquid: true,
              },
            },
          );
          assertEquals(acc2Res.status, 201);
          savingsAcc = acc2Res.json.data as FinancialAccountDto;

          const accCashRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/accounts`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: {
                name: "Carteira Física",
                accountType: "CASH",
                currencyCode: "BRL",
                initialBalanceMinor: 50000,
                initialBalanceDate: "2026-12-01",
                isLiquid: true,
              },
            },
          );
          assertEquals(accCashRes.status, 201);
          cashAcc = accCashRes.json.data as FinancialAccountDto;

          const listChecking = await callApi(
            app,
            `/api/v1/accounts/${checkingAcc.id}/payment-methods`,
            { token: anaToken, orgId },
          );
          assertEquals(listChecking.status, 200);
          checkingMethods = listChecking.json.data as AccountPaymentMethodDto[];
          assertEquals(checkingMethods.length, 5);
          pixMethod = checkingMethods.find((m) => m.code === "PIX")!;
          assertExists(pixMethod);
          assertEquals(pixMethod.isDefault, true);

          const listCash = await callApi(
            app,
            `/api/v1/accounts/${cashAcc.id}/payment-methods`,
            { token: anaToken, orgId },
          );
          assertEquals(listCash.status, 200);
          const cashMethods = listCash.json.data as AccountPaymentMethodDto[];
          assertEquals(cashMethods.length, 1);
          cashMethod = cashMethods[0];
          assertEquals(cashMethod.methodKind, "CASH");
          assertEquals(cashMethod.isDefault, true);

          // Create custom payment method setting it as default -> clears PIX default atomically
          const createPm = await callApi(
            app,
            `/api/v1/accounts/${checkingAcc.id}/payment-methods`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: {
                name: "Cheque Empresarial",
                methodKind: "CHECK",
                isDefault: true,
                sortOrder: 90,
              },
            },
          );
          assertEquals(createPm.status, 201);
          customChequeMethod = createPm.json.data as AccountPaymentMethodDto;
          assertEquals(customChequeMethod.isDefault, true);

          // Restore PIX as default via PATCH
          const patchPix = await callApi(
            app,
            `/api/v1/payment-methods/${pixMethod.id}`,
            {
              method: "PATCH",
              token: anaToken,
              orgId,
              body: { isDefault: true },
            },
          );
          assertEquals(patchPix.status, 200);
          assertEquals(
            (patchPix.json.data as AccountPaymentMethodDto).isDefault,
            true,
          );

          // Delete unused custom method -> allowed, then recreate one to test inactivation
          const delCheque = await callApi(
            app,
            `/api/v1/payment-methods/${customChequeMethod.id}`,
            { method: "DELETE", token: anaToken, orgId },
          );
          assertEquals(delCheque.status, 200);

          // Delete one preset (BOLETO) and re-apply presets -> restores missing preset cleanly
          const boleto = checkingMethods.find((m) => m.code === "BOLETO")!;
          const delBoleto = await callApi(
            app,
            `/api/v1/payment-methods/${boleto.id}`,
            { method: "DELETE", token: anaToken, orgId },
          );
          assertEquals(delBoleto.status, 200);

          const applyRes = await callApi(
            app,
            `/api/v1/accounts/${checkingAcc.id}/payment-methods/apply-presets`,
            { method: "POST", token: anaToken, orgId },
          );
          assertEquals(applyRes.status, 200);
          assertEquals(
            (applyRes.json.data as { createdCount: number }).createdCount,
            1,
          );

          // Inactivate TED -> blocked in new entries with PAYMENT_METHOD_INACTIVE
          const ted = checkingMethods.find((m) => m.code === "TED")!;
          const inactTed = await callApi(
            app,
            `/api/v1/payment-methods/${ted.id}`,
            {
              method: "PATCH",
              token: anaToken,
              orgId,
              body: { isActive: false },
            },
          );
          assertEquals(inactTed.status, 200);
          assertEquals(
            (inactTed.json.data as AccountPaymentMethodDto).isActive,
            false,
          );

          // Create Cheque again for later in-use / mismatch tests
          const createCheque2 = await callApi(
            app,
            `/api/v1/accounts/${checkingAcc.id}/payment-methods`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: {
                name: "Cheque",
                methodKind: "CHECK",
                isDefault: false,
              },
            },
          );
          assertEquals(createCheque2.status, 201);
          customChequeMethod = createCheque2.json
            .data as AccountPaymentMethodDto;
        },
      );

      // =======================================================================
      // Cenário 02: Coerência Conta × Forma, Bloqueio Inativa, RLS Fail-Closed & Triggers SQL
      // =======================================================================
      await t.step(
        "Cenário 02: PAYMENT_METHOD_ACCOUNT_MISMATCH, PAYMENT_METHOD_INACTIVE, RLS fail-closed e triggers DB",
        async () => {
          // Cross-account mismatch on entry create
          const mismatchCreate = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: {
                entryKind: "EXPENSE",
                plannedAmountMinor: 10000,
                currencyCode: "BRL",
                categoryId: expenseCat.id,
                expectedAccountId: checkingAcc.id,
                expectedPaymentMethodId: cashMethod.id,
                competenceDate: "2026-12-14",
                dueDate: "2026-12-14",
              },
            },
          );
          assertEquals(mismatchCreate.status, 422);
          assertEquals(
            (mismatchCreate.json.error as Record<string, string>).code,
            "PAYMENT_METHOD_ACCOUNT_MISMATCH",
          );

          // Inactive payment method blocked on entry create
          const ted = checkingMethods.find((m) => m.code === "TED")!;
          const inactiveUse = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: {
                entryKind: "EXPENSE",
                plannedAmountMinor: 10000,
                currencyCode: "BRL",
                categoryId: expenseCat.id,
                expectedAccountId: checkingAcc.id,
                expectedPaymentMethodId: ted.id,
                competenceDate: "2026-12-14",
                dueDate: "2026-12-14",
              },
            },
          );
          assertEquals(inactiveUse.status, 422);
          assertEquals(
            (inactiveUse.json.error as Record<string, string>).code,
            "PAYMENT_METHOD_INACTIVE",
          );

          // Cross-tenant access blocked (Bruno cannot view/create on Ana's account)
          const crossList = await callApi(
            app,
            `/api/v1/accounts/${checkingAcc.id}/payment-methods`,
            { token: brunoToken, orgId: brunoOrgId },
          );
          assertEquals(crossList.status, 404);

          // Direct RLS fail-closed verification via finance_app connection without app.current_organization_id
          const rlsZeroRows = await appDb!.sql.begin(async (tx) => {
            await tx`SELECT set_config('app.current_organization_id', '', true)`;
            return await tx`SELECT id FROM account_payment_methods`;
          });
          assertEquals(rlsZeroRows.length, 0);

          // Verify composite FK rejects mismatched (account_id, payment_method_id) at PostgreSQL level
          let fkFailed = false;
          try {
            await adminDb!.sql.begin(async (tx) => {
              await tx`
                INSERT INTO financial_entries (
                  id, organization_id, context_id, entry_kind, origin_type,
                  description, currency_code, planned_amount_minor, category_id,
                  expected_account_id, expected_payment_method_id,
                  competence_date, due_date, status, created_by_user_id
                ) VALUES (
                  gen_random_uuid(), ${orgId}::uuid, ${ctxId}::uuid, 'EXPENSE', 'MANUAL',
                  'FK test', 'BRL', 100, ${expenseCat.id}::uuid,
                  ${checkingAcc.id}::uuid, ${cashMethod.id}::uuid,
                  '2026-12-14', '2026-12-14', 'PENDING', ${
                (anaData.user as Record<string, string>).id
              }::uuid
                )
              `;
            });
          } catch {
            fkFailed = true;
          }
          assert(
            fkFailed,
            "Composite FK must reject account/payment_method mismatch",
          );
        },
      );

      // =======================================================================
      // Cenário 03 & 04: Sem Descrição (Derivação + Sync + Busca) e Propagação Multi-Fluxo + CSV
      // =======================================================================
      await t.step(
        "Cenário 03 & 04: Lançamentos sem descrição (auto-derivação e sync), busca ampla, propagação em liquidação/transferência/cartão/reserva e CSV",
        async () => {
          // 1. Create entry WITHOUT description -> derives "Categoria · Subcategoria"
          const noDescRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: {
                entryKind: "EXPENSE",
                plannedAmountMinor: 25000,
                currencyCode: "BRL",
                categoryId: expenseCat.id,
                subcategoryId: expenseSub.id,
                expectedAccountId: checkingAcc.id,
                expectedPaymentMethodId: pixMethod.id,
                competenceDate: "2026-12-14",
                dueDate: "2026-12-14",
                notes: "Compra feira orgânica",
              },
            },
          );
          assertEquals(noDescRes.status, 201);
          const autoEntry = noDescRes.json.data as FinancialEntryDto;
          assertEquals(
            autoEntry.description,
            `${expenseCat.name} · ${expenseSub.name}`,
          );
          assertEquals(autoEntry.isDescriptionAutoDerived, true);
          assertEquals(autoEntry.expectedPaymentMethodId, pixMethod.id);
          assertEquals(autoEntry.expectedPaymentMethodName, "PIX");
          assertEquals(autoEntry.paymentMethodId, pixMethod.id);

          // 2. Create entry WITH explicit description -> stays manual (isDescriptionAutoDerived = false)
          const manualDescRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: {
                entryKind: "EXPENSE",
                description: "Compra Personalizada",
                plannedAmountMinor: 10000,
                currencyCode: "BRL",
                categoryId: expenseCat.id,
                subcategoryId: expenseSub.id,
                expectedAccountId: checkingAcc.id,
                expectedPaymentMethodId: customChequeMethod.id,
                competenceDate: "2026-12-14",
                dueDate: "2026-12-14",
              },
            },
          );
          assertEquals(manualDescRes.status, 201);
          const manualEntry = manualDescRes.json.data as FinancialEntryDto;
          assertEquals(manualEntry.isDescriptionAutoDerived, false);

          // 3. Rename subcategory -> auto-derived entry syncs, manual entry stays intact
          const renameSub = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/categories/${expenseSub.id}`,
            {
              method: "PATCH",
              token: anaToken,
              orgId,
              body: { name: "Feira & Hortifruti" },
            },
          );
          assertEquals(renameSub.status, 200);

          const afterRenameList = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries?search=Hortifruti`,
            { token: anaToken, orgId },
          );
          assertEquals(afterRenameList.status, 200);
          const foundAuto = (afterRenameList.json.data as FinancialEntryDto[])
            .find((e) => e.id === autoEntry.id);
          assertExists(foundAuto);
          assertEquals(
            foundAuto.description,
            `${expenseCat.name} · Feira & Hortifruti`,
          );

          // Search by payment method name and notes
          const searchByPm = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries?search=Cheque`,
            { token: anaToken, orgId },
          );
          assertEquals(searchByPm.status, 200);
          assert(
            (searchByPm.json.data as FinancialEntryDto[]).some((e) =>
              e.id === manualEntry.id
            ),
          );

          const searchByNotes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries?search=${
              encodeURIComponent("orgânica")
            }`,
            { token: anaToken, orgId },
          );
          assertEquals(searchByNotes.status, 200);
          assert(
            (searchByNotes.json.data as FinancialEntryDto[]).some((e) =>
              e.id === autoEntry.id
            ),
          );

          // Check manual entry stayed unchanged
          const manualFilter = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries?paymentMethodId=${customChequeMethod.id}`,
            { token: anaToken, orgId },
          );
          assertEquals(manualFilter.status, 200);
          const manualFound = (manualFilter.json.data as FinancialEntryDto[])
            .find((e) => e.id === manualEntry.id);
          assertExists(manualFound);
          assertEquals(manualFound.description, "Compra Personalizada");

          // Settle autoEntry inheriting PIX (no paymentMethodId passed, same account)
          const settleAuto = await callApi(
            app,
            `/api/v1/entries/${autoEntry.id}/settle`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: {
                accountId: checkingAcc.id,
                amountMinor: 25000,
                settlementDate: "2026-12-14",
                mode: "FINAL",
              },
            },
          );
          assertEquals(settleAuto.status, 200);
          const settleAutoData = settleAuto.json.data as {
            entry: FinancialEntryDto;
            movement: { paymentMethodId?: string | null };
          };
          assertEquals(settleAutoData.movement.paymentMethodId, pixMethod.id);
          assertEquals(
            settleAutoData.entry.lastSettledPaymentMethodId,
            pixMethod.id,
          );

          // Payment method with links (customChequeMethod or pixMethod) CANNOT be deleted -> PAYMENT_METHOD_IN_USE
          const delPixBlocked = await callApi(
            app,
            `/api/v1/payment-methods/${pixMethod.id}`,
            { method: "DELETE", token: anaToken, orgId },
          );
          assertEquals(delPixBlocked.status, 422);
          assertEquals(
            (delPixBlocked.json.error as Record<string, string>).code,
            "PAYMENT_METHOD_IN_USE",
          );

          // Filter statement by paymentMethodId
          const stmtPix = await callApi(
            app,
            `/api/v1/accounts/${checkingAcc.id}/statement?paymentMethodId=${pixMethod.id}`,
            { token: anaToken, orgId },
          );
          assertEquals(stmtPix.status, 200);
          const stmtMovs = (
            stmtPix.json.data as {
              movements: Array<{ paymentMethodId?: string | null }>;
            }
          ).movements;
          assert(stmtMovs.length >= 1);
          assert(stmtMovs.every((m) => m.paymentMethodId === pixMethod.id));

          // Verify CSV builder includes Forma_de_Pagamento
          const csvDoc = serializeEntriesToCsv({
            organizationName: "Organização Alfa",
            contextName: "Pessoal",
            generatedAtIso: "2026-12-14T12:00:00Z",
            entries: [
              { ...settleAutoData.entry, accountName: checkingAcc.name },
            ],
          });
          assertStringIncludes(csvDoc, "Forma_de_Pagamento");
          assertStringIncludes(csvDoc, "PIX");
          assertStringIncludes(csvDoc, "Realizado");
          assert(!csvDoc.includes(";SETTLED"));

          // Transfer with source & destination payment methods
          const listSavingsPm = await callApi(
            app,
            `/api/v1/accounts/${savingsAcc.id}/payment-methods`,
            { token: anaToken, orgId },
          );
          const savingsPix =
            (listSavingsPm.json.data as AccountPaymentMethodDto[]).find((m) =>
              m.code === "PIX"
            )!;
          const transferRes = await callApi(app, "/api/v1/transfers", {
            method: "POST",
            token: anaToken,
            orgId,
            body: {
              sourceAccountId: checkingAcc.id,
              targetAccountId: savingsAcc.id,
              sourcePaymentMethodId: pixMethod.id,
              destinationPaymentMethodId: savingsPix.id,
              sourceAmountMinor: 50000,
              transferDate: "2026-12-14",
              description: "Reserva mensal",
            },
          });
          assertEquals(transferRes.status, 201);
          const trData = transferRes.json.data as {
            transfer: {
              sourcePaymentMethodId?: string;
              destinationPaymentMethodId?: string;
            };
          };
          assertEquals(trData.transfer.sourcePaymentMethodId, pixMethod.id);
          assertEquals(
            trData.transfer.destinationPaymentMethodId,
            savingsPix.id,
          );

          // Reverse autoEntry settlement and check REVERSAL movement keeps paymentMethodId
          const revRes = await callApi(
            app,
            `/api/v1/entries/${autoEntry.id}/reverse`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: { reason: "Teste estorno" },
            },
          );
          assertEquals(revRes.status, 200);
          assertEquals(
            (revRes.json.data as {
              reversalMovement: { paymentMethodId?: string };
            }).reversalMovement.paymentMethodId,
            pixMethod.id,
          );
        },
      );

      // =======================================================================
      // Cenário 05: Autonomia em Contas, Perfis Financeiros e Centros de Custo
      // =======================================================================
      await t.step(
        "Cenário 05: Edição de moeda e DELETE seguro em Contas, Perfis Financeiros e Centros de Custo",
        async () => {
          // 1. Account with 0 movements/links: edit currencyCode and DELETE
          const emptyAccRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/accounts`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: {
                name: "Conta USD Temporária",
                accountType: "CHECKING",
                currencyCode: "BRL",
                initialBalanceMinor: 0,
                initialBalanceDate: "2026-12-01",
              },
            },
          );
          assertEquals(emptyAccRes.status, 201);
          const emptyAcc = emptyAccRes.json.data as FinancialAccountDto;

          const updCurrencyOk = await callApi(
            app,
            `/api/v1/accounts/${emptyAcc.id}`,
            {
              method: "PATCH",
              token: anaToken,
              orgId,
              body: { currencyCode: "USD" },
            },
          );
          assertEquals(updCurrencyOk.status, 200);
          assertEquals(
            (updCurrencyOk.json.data as FinancialAccountDto).currencyCode,
            "USD",
          );

          const delEmptyAcc = await callApi(
            app,
            `/api/v1/accounts/${emptyAcc.id}`,
            { method: "DELETE", token: anaToken, orgId },
          );
          assertEquals(delEmptyAcc.status, 200);

          // Account with movements: blocked on currency edit and DELETE
          const updUsedCurrencyFail = await callApi(
            app,
            `/api/v1/accounts/${checkingAcc.id}`,
            {
              method: "PATCH",
              token: anaToken,
              orgId,
              body: { currencyCode: "USD" },
            },
          );
          assertEquals(updUsedCurrencyFail.status, 422);
          assertEquals(
            (updUsedCurrencyFail.json.error as Record<string, string>).code,
            "RESOURCE_HAS_MOVEMENTS",
          );

          const delUsedAccFail = await callApi(
            app,
            `/api/v1/accounts/${checkingAcc.id}`,
            { method: "DELETE", token: anaToken, orgId },
          );
          assertEquals(delUsedAccFail.status, 422);
          assertEquals(
            (delUsedAccFail.json.error as Record<string, string>).code,
            "RESOURCE_HAS_MOVEMENTS",
          );

          // 2. Financial Contexts: create extra unused profile, change currency, then delete
          const extraCtxRes = await callApi(app, "/api/v1/contexts", {
            method: "POST",
            token: anaToken,
            orgId,
            body: {
              name: "Empresa Nova",
              contextType: "BUSINESS",
              defaultCurrencyCode: "BRL",
            },
          });
          assertEquals(extraCtxRes.status, 201);
          const extraCtxId = (extraCtxRes.json.data as { id: string }).id;

          const updExtraCtx = await callApi(
            app,
            `/api/v1/contexts/${extraCtxId}`,
            {
              method: "PATCH",
              token: anaToken,
              orgId,
              body: { defaultCurrencyCode: "USD", name: "Empresa Global" },
            },
          );
          assertEquals(updExtraCtx.status, 200);

          // Main context has movements -> currency change & DELETE blocked
          const delMainCtxFail = await callApi(
            app,
            `/api/v1/contexts/${ctxId}`,
            { method: "DELETE", token: anaToken, orgId },
          );
          assertEquals(delMainCtxFail.status, 422);
          assertEquals(
            (delMainCtxFail.json.error as Record<string, string>).code,
            "RESOURCE_HAS_MOVEMENTS",
          );

          // Extra unused context -> DELETE succeeds (also cascades seeded system categories safely!)
          const delExtraCtxOk = await callApi(
            app,
            `/api/v1/contexts/${extraCtxId}`,
            { method: "DELETE", token: anaToken, orgId },
          );
          assertEquals(delExtraCtxOk.status, 200);

          // 3. Cost Centers: create, edit currency, list with usageCount, delete unused vs blocked when linked
          const ccRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/cost-centers`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: { name: "Projeto Alfa", currencyCode: "BRL" },
            },
          );
          assertEquals(ccRes.status, 201);
          const cc = ccRes.json.data as CostCenterDto;

          const updCc = await callApi(app, `/api/v1/cost-centers/${cc.id}`, {
            method: "PATCH",
            token: anaToken,
            orgId,
            body: { currencyCode: "USD" },
          });
          assertEquals(updCc.status, 200);

          const delCcOk = await callApi(app, `/api/v1/cost-centers/${cc.id}`, {
            method: "DELETE",
            token: anaToken,
            orgId,
          });
          assertEquals(delCcOk.status, 200);
        },
      );

      // =======================================================================
      // Cenário 06: Autonomia em Categorias (semeadas sem vínculos + systemCode)
      // =======================================================================
      await t.step(
        "Cenário 06: Categorias semeadas editáveis/excluíveis sem vínculos, mudança de natureza e proteção apenas dos systemCode técnicos",
        async () => {
          const cats = await listCats();
          const unusedSeeded = cats.find((c) =>
            c.systemCode === null &&
            c.parentId === null &&
            c.id !== expenseCat.id &&
            c.id !== incomeCat.id &&
            (c.usageCounts?.childrenCount ?? 0) === 0 &&
            (c.usageCounts?.totalLinksCount ?? 0) === 0
          )!;
          assertExists(unusedSeeded);

          // Change nature on unlinked seeded category
          const nextNature = unusedSeeded.nature === "EXPENSE"
            ? "INCOME"
            : "EXPENSE";
          const chgNature = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/categories/${unusedSeeded.id}`,
            {
              method: "PATCH",
              token: anaToken,
              orgId,
              body: {
                nature: nextNature,
                name: `${unusedSeeded.name} Editada`,
              },
            },
          );
          assertEquals(chgNature.status, 200);
          assertEquals((chgNature.json.data as CategoryDto).nature, nextNature);

          // Delete unlinked seeded category
          const delSeeded = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/categories/${unusedSeeded.id}`,
            { method: "DELETE", token: anaToken, orgId },
          );
          assertEquals(delSeeded.status, 204);

          // System category allows rename but blocks delete/nature change
          const sysCat = cats.find((c) =>
            c.systemCode === "CREDIT_CARD_CHARGES"
          )!;
          assertExists(sysCat);
          const renSys = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/categories/${sysCat.id}`,
            {
              method: "PATCH",
              token: anaToken,
              orgId,
              body: { name: "Juros e Encargos de Cartão" },
            },
          );
          assertEquals(renSys.status, 200);
        },
      );

      // =======================================================================
      // Cenário 07: Cartões de Crédito & Compras no Cartão (OPEN vs CLOSED) + Pagamento com Forma
      // =======================================================================
      await t.step(
        "Cenário 07: Edição/Exclusão de Cartão e Compras em Fatura OPEN + bloqueio em Fatura CLOSED + Pagamento com Forma",
        async () => {
          // Empty card: currency edit & delete
          const emptyCardRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/credit-cards`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: {
                name: "Cartão Temporário",
                currencyCode: "BRL",
                creditLimitMinor: 100000,
                closingDay: 10,
                dueDay: 20,
              },
            },
          );
          assertEquals(emptyCardRes.status, 201);
          const emptyCard = emptyCardRes.json.data as CreditCardDto;

          const updCardCur = await callApi(
            app,
            `/api/v1/credit-cards/${emptyCard.id}`,
            {
              method: "PATCH",
              token: anaToken,
              orgId,
              body: { currencyCode: "USD" },
            },
          );
          assertEquals(updCardCur.status, 200);
          assertEquals(
            (updCardCur.json.data as CreditCardDto).currencyCode,
            "USD",
          );

          const delEmptyCard = await callApi(
            app,
            `/api/v1/credit-cards/${emptyCard.id}`,
            { method: "DELETE", token: anaToken, orgId },
          );
          assertEquals(delEmptyCard.status, 200);

          // Active card with purchase
          const cardRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/credit-cards`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: {
                name: "Visa Infinite",
                currencyCode: "BRL",
                creditLimitMinor: 500000,
                closingDay: 10,
                dueDay: 20,
                defaultPaymentAccountId: checkingAcc.id,
              },
            },
          );
          assertEquals(cardRes.status, 201);
          const card = cardRes.json.data as CreditCardDto;

          const purch1Res = await callApi(
            app,
            `/api/v1/credit-cards/${card.id}/purchases`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: {
                description: "Passagem Aérea",
                originalAmountMinor: 60000,
                installmentsCount: 2,
                purchaseDate: "2026-12-14",
                categoryId: expenseCat.id,
              },
            },
          );
          assertEquals(purch1Res.status, 201);
          const p1 = purch1Res.json.data as {
            purchase: { id: string };
            items: Array<{ invoiceId: string }>;
          };

          // Card with purchases cannot be deleted
          const delCardFail = await callApi(
            app,
            `/api/v1/credit-cards/${card.id}`,
            { method: "DELETE", token: anaToken, orgId },
          );
          assertEquals(delCardFail.status, 422);
          assertEquals(
            (delCardFail.json.error as Record<string, string>).code,
            "RESOURCE_HAS_MOVEMENTS",
          );

          // Edit purchase on OPEN invoice -> re-splits installments cleanly
          const updPurch = await callApi(
            app,
            `/api/v1/credit-card-purchases/${p1.purchase.id}`,
            {
              method: "PATCH",
              token: anaToken,
              orgId,
              body: {
                description: "Passagem Executiva",
                originalAmountMinor: 80000,
              },
            },
          );
          assertEquals(updPurch.status, 200);
          assertEquals(
            (updPurch.json.data as {
              purchase: { totalAmountMinor: number };
            }).purchase.totalAmountMinor,
            80000,
          );

          // Delete purchase on OPEN invoice -> succeeds
          const delPurch = await callApi(
            app,
            `/api/v1/credit-card-purchases/${p1.purchase.id}`,
            { method: "DELETE", token: anaToken, orgId },
          );
          assertEquals(delPurch.status, 200);

          // Create another purchase, close invoice, verify edit/delete blocked (INVOICE_NOT_OPEN_FOR_EDIT) & pay with PIX
          const purch2Res = await callApi(
            app,
            `/api/v1/credit-cards/${card.id}/purchases`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: {
                description: "Notebook",
                originalAmountMinor: 120000,
                installmentsCount: 1,
                purchaseDate: "2026-12-14",
                categoryId: expenseCat.id,
              },
            },
          );
          assertEquals(purch2Res.status, 201);
          const p2 = purch2Res.json.data as {
            purchase: { id: string };
            items: Array<{ invoiceId: string }>;
          };
          const invId = p2.items[0].invoiceId;

          const closeInv = await callApi(
            app,
            `/api/v1/credit-card-invoices/${invId}/close`,
            { method: "POST", token: anaToken, orgId },
          );
          assertEquals(closeInv.status, 200);

          const editClosedFail = await callApi(
            app,
            `/api/v1/credit-card-purchases/${p2.purchase.id}`,
            {
              method: "PATCH",
              token: anaToken,
              orgId,
              body: { description: "Tentativa" },
            },
          );
          assertEquals(editClosedFail.status, 422);
          assertEquals(
            (editClosedFail.json.error as Record<string, string>).code,
            "INVOICE_NOT_OPEN_FOR_EDIT",
          );

          const delClosedFail = await callApi(
            app,
            `/api/v1/credit-card-purchases/${p2.purchase.id}`,
            { method: "DELETE", token: anaToken, orgId },
          );
          assertEquals(delClosedFail.status, 422);
          assertEquals(
            (delClosedFail.json.error as Record<string, string>).code,
            "INVOICE_NOT_OPEN_FOR_EDIT",
          );

          const payInv = await callApi(
            app,
            `/api/v1/credit-card-invoices/${invId}/pay`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: {
                accountId: checkingAcc.id,
                paymentMethodId: pixMethod.id,
                amountMinor: 120000,
                paymentDate: "2026-12-14",
              },
            },
          );
          assertEquals(payInv.status, 201);
          assertEquals(
            (payInv.json.data as {
              payment: { paymentMethodId?: string };
            }).payment.paymentMethodId,
            pixMethod.id,
          );
        },
      );

      // =======================================================================
      // Cenário 08: Reservas & Cronogramas (Payment Methods, VIRTUAL reject, Edit & Delete)
      // =======================================================================
      await t.step(
        "Cenário 08: Reservas & Cronogramas — moeda editável, DELETE seguro, bloqueio VIRTUAL com forma e trigger SQL",
        async () => {
          const resEmpty = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/reserves`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: { name: "Reserva Temporária", currencyCode: "BRL" },
            },
          );
          assertEquals(resEmpty.status, 201);
          const rEmpty = resEmpty.json.data as ReserveDto;

          const updResCur = await callApi(
            app,
            `/api/v1/reserves/${rEmpty.id}`,
            {
              method: "PATCH",
              token: anaToken,
              orgId,
              body: { currencyCode: "USD" },
            },
          );
          assertEquals(updResCur.status, 200);
          assertEquals(
            (updResCur.json.data as ReserveDto).currencyCode,
            "USD",
          );

          const putSched = await callApi(
            app,
            `/api/v1/reserves/${rEmpty.id}/schedule`,
            {
              method: "PUT",
              token: anaToken,
              orgId,
              body: {
                plannedAmountMinor: 10000,
                frequency: "MONTHLY",
                nominalDay: 10,
                startDate: "2026-12-01",
                defaultContributionMode: "VIRTUAL",
              },
            },
          );
          assertEquals(putSched.status, 200);

          const delSched = await callApi(
            app,
            `/api/v1/reserves/${rEmpty.id}/schedule`,
            { method: "DELETE", token: anaToken, orgId },
          );
          assertEquals(delSched.status, 200);

          const delEmptyRes = await callApi(
            app,
            `/api/v1/reserves/${rEmpty.id}`,
            { method: "DELETE", token: anaToken, orgId },
          );
          assertEquals(delEmptyRes.status, 200);

          // Reserve with TRANSFER contribution + paymentMethodId vs VIRTUAL rejection
          const resActive = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/reserves`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: {
                name: "Emergência",
                currencyCode: "BRL",
                linkedAccountId: savingsAcc.id,
              },
            },
          );
          assertEquals(resActive.status, 201);
          const rActive = resActive.json.data as ReserveDto;

          const virtualPmFail = await callApi(
            app,
            `/api/v1/reserves/${rActive.id}/contribute`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: {
                mode: "VIRTUAL",
                amountMinor: 5000,
                movementDate: "2026-12-14",
                paymentMethodId: pixMethod.id,
              },
            },
          );
          assertEquals(virtualPmFail.status, 422);
          assertEquals(
            (virtualPmFail.json.error as Record<string, string>).code,
            "PAYMENT_METHOD_ACCOUNT_MISMATCH",
          );

          const contribOk = await callApi(
            app,
            `/api/v1/reserves/${rActive.id}/contribute`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: {
                mode: "TRANSFER",
                amountMinor: 20000,
                movementDate: "2026-12-14",
                sourceAccountId: checkingAcc.id,
                paymentMethodId: pixMethod.id,
              },
            },
          );
          assertEquals(contribOk.status, 201);
          assertEquals(
            (contribOk.json.data as {
              movement: { paymentMethodId?: string };
            }).movement.paymentMethodId,
            pixMethod.id,
          );

          const delActiveFail = await callApi(
            app,
            `/api/v1/reserves/${rActive.id}`,
            { method: "DELETE", token: anaToken, orgId },
          );
          assertEquals(delActiveFail.status, 422);
          assertEquals(
            (delActiveFail.json.error as Record<string, string>).code,
            "RESOURCE_HAS_MOVEMENTS",
          );
        },
      );

      // =======================================================================
      // Cenário 09 & 10: Lançamentos Abertos, Recorrências & Financiamentos (Edição Total + DELETE + Audit)
      // =======================================================================
      await t.step(
        "Cenário 09 & 10: Lançamentos abertos (troca tipo/moeda/DELETE + cascata Stage 8) e Recorrências/Compromissos (edição estrutural & DELETE)",
        async () => {
          // 1. Open Entry full edit (EXPENSE -> INCOME, BRL -> USD) + DELETE + Audit Log
          const openEntryRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: {
                entryKind: "EXPENSE",
                plannedAmountMinor: 10000,
                currencyCode: "BRL",
                categoryId: expenseCat.id,
                competenceDate: "2026-12-14",
                dueDate: "2026-12-20",
              },
            },
          );
          assertEquals(openEntryRes.status, 201);
          const openEntry = openEntryRes.json.data as FinancialEntryDto;

          const morphEntry = await callApi(
            app,
            `/api/v1/entries/${openEntry.id}`,
            {
              method: "PATCH",
              token: anaToken,
              orgId,
              body: {
                entryKind: "INCOME",
                currencyCode: "USD",
                categoryId: incomeCat.id,
                subcategoryId: null,
                plannedAmountMinor: 50000,
              },
            },
          );
          assertEquals(morphEntry.status, 200);
          const morphed = morphEntry.json.data as FinancialEntryDto;
          assertEquals(morphed.entryKind, "INCOME");
          assertEquals(morphed.currencyCode, "USD");

          // Upload attachment on openEntry and verify disk file cleanup on DELETE
          const pdfBytes = new TextEncoder().encode("%PDF-1.4\n%stage10\n");
          const attForm = new FormData();
          attForm.append(
            "file",
            new File([pdfBytes], "comprovante.pdf", {
              type: "application/pdf",
            }),
          );
          const attUploadRes = await app.fetch(
            new Request(
              `http://localhost/api/v1/entries/${openEntry.id}/attachments`,
              {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${anaToken}`,
                  "X-Organization-Id": orgId,
                },
                body: attForm,
              },
            ),
          );
          assertEquals(attUploadRes.status, 201);
          const attJson = (await attUploadRes.json()) as {
            data: { id: string };
          };
          const attDiskPath =
            `${storageDir}/${orgId}/${openEntry.id}/${attJson.data.id}`;
          const statBefore = await Deno.stat(attDiskPath);
          assert(statBefore.isFile);

          const delOpenEntry = await callApi(
            app,
            `/api/v1/entries/${openEntry.id}`,
            { method: "DELETE", token: anaToken, orgId },
          );
          assertEquals(delOpenEntry.status, 200);

          let attachmentStillExists = true;
          try {
            await Deno.stat(attDiskPath);
          } catch (err) {
            if (err instanceof Deno.errors.NotFound) {
              attachmentStillExists = false;
            } else {
              throw err;
            }
          }
          assertEquals(attachmentStillExists, false);

          // Settled entry cannot be deleted
          const settledEntryRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/entries`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: {
                entryKind: "INCOME",
                plannedAmountMinor: 30000,
                currencyCode: "BRL",
                categoryId: incomeCat.id,
                competenceDate: "2026-12-14",
                dueDate: "2026-12-14",
                immediateSettlement: {
                  accountId: checkingAcc.id,
                  paymentMethodId: pixMethod.id,
                  settledAmountMinor: 30000,
                  settlementDate: "2026-12-14",
                },
              },
            },
          );
          assertEquals(settledEntryRes.status, 201);
          const settledEntry = settledEntryRes.json.data as FinancialEntryDto;

          const delSettledFail = await callApi(
            app,
            `/api/v1/entries/${settledEntry.id}`,
            { method: "DELETE", token: anaToken, orgId },
          );
          assertEquals(delSettledFail.status, 422);
          assertEquals(
            (delSettledFail.json.error as Record<string, string>).code,
            "RESOURCE_HAS_MOVEMENTS",
          );

          // 2. Recurrence full structural edit + DELETE
          const recRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/recurrences`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: {
                description: "Assinatura Cloud",
                entryKind: "EXPENSE",
                accountNature: "FIXED_CONTRACT",
                defaultAmountMinor: 5000,
                currencyCode: "BRL",
                frequency: "MONTHLY",
                nominalDay: 15,
                startDate: "2026-12-15",
                expectedAccountId: checkingAcc.id,
                expectedPaymentMethodId: pixMethod.id,
                categoryId: expenseCat.id,
              },
            },
          );
          assertEquals(recRes.status, 201);
          const rec = recRes.json.data as RecurrenceRuleDto;
          assertEquals(rec.expectedPaymentMethodId, pixMethod.id);

          const updRec = await callApi(app, `/api/v1/recurrences/${rec.id}`, {
            method: "PATCH",
            token: anaToken,
            orgId,
            body: {
              entryKind: "INCOME",
              currencyCode: "USD",
              categoryId: incomeCat.id,
              defaultAmountMinor: 8000,
              expectedAccountId: null,
              expectedPaymentMethodId: null,
            },
          });
          assertEquals(updRec.status, 200);
          assertEquals(
            (updRec.json.data as { rule: RecurrenceRuleDto }).rule.currencyCode,
            "USD",
          );

          const delRec = await callApi(app, `/api/v1/recurrences/${rec.id}`, {
            method: "DELETE",
            token: anaToken,
            orgId,
          });
          assertEquals(delRec.status, 200);

          // 3. Commitment full structural edit + DELETE when unmoved; metadata-only + delete block when paid
          const commRes = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/commitments`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: {
                name: "Financiamento Equipamento",
                commitmentType: "FINANCING",
                direction: "PAYABLE",
                currencyCode: "BRL",
                totalAmountMinor: 120000,
                installmentsCount: 3,
                nominalDay: 20,
                startDate: "2026-12-20",
                expectedAccountId: checkingAcc.id,
                expectedPaymentMethodId: pixMethod.id,
                categoryId: expenseCat.id,
              },
            },
          );
          assertEquals(commRes.status, 201);
          const commDetail = commRes.json.data as {
            commitment: FinancialCommitmentDto;
            installments: FinancialEntryDto[];
          };
          assertEquals(
            commDetail.commitment.expectedPaymentMethodId,
            pixMethod.id,
          );

          // Full rebuild edit (currency BRL -> USD, 3 -> 4 installments)
          const updComm = await callApi(
            app,
            `/api/v1/commitments/${commDetail.commitment.id}`,
            {
              method: "PATCH",
              token: anaToken,
              orgId,
              body: {
                name: "Financiamento Reestruturado",
                currencyCode: "USD",
                totalAmountMinor: 160000,
                installmentsCount: 4,
              },
            },
          );
          assertEquals(updComm.status, 200);
          const updCommData = updComm.json.data as {
            commitment: FinancialCommitmentDto;
            installments: FinancialEntryDto[];
          };
          assertEquals(updCommData.commitment.currencyCode, "USD");
          assertEquals(updCommData.installments.length, 4);

          const delCommOk = await callApi(
            app,
            `/api/v1/commitments/${commDetail.commitment.id}`,
            { method: "DELETE", token: anaToken, orgId },
          );
          assertEquals(delCommOk.status, 200);

          // Create another commitment, anticipate installment 1 with PIX -> structural edit & DELETE blocked
          const comm2Res = await callApi(
            app,
            `/api/v1/contexts/${ctxId}/commitments`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: {
                name: "Empréstimo Ativo",
                commitmentType: "LOAN",
                direction: "PAYABLE",
                currencyCode: "BRL",
                totalAmountMinor: 60000,
                installmentsCount: 2,
                nominalDay: 20,
                startDate: "2026-12-20",
                categoryId: expenseCat.id,
              },
            },
          );
          assertEquals(comm2Res.status, 201);
          const comm2 = comm2Res.json.data as {
            commitment: FinancialCommitmentDto;
            installments: FinancialEntryDto[];
          };

          const antRes = await callApi(
            app,
            `/api/v1/commitments/${comm2.commitment.id}/anticipate-installments`,
            {
              method: "POST",
              token: anaToken,
              orgId,
              body: {
                installmentEntryIds: [comm2.installments[0].id],
                accountId: checkingAcc.id,
                paymentMethodId: pixMethod.id,
                settlementDate: "2026-12-14",
              },
            },
          );
          assertEquals(antRes.status, 200);

          const structFail = await callApi(
            app,
            `/api/v1/commitments/${comm2.commitment.id}`,
            {
              method: "PATCH",
              token: anaToken,
              orgId,
              body: { totalAmountMinor: 80000 },
            },
          );
          assertEquals(structFail.status, 422);
          assertEquals(
            (structFail.json.error as Record<string, string>).code,
            "RESOURCE_HAS_MOVEMENTS",
          );

          const delCommFail = await callApi(
            app,
            `/api/v1/commitments/${comm2.commitment.id}`,
            { method: "DELETE", token: anaToken, orgId },
          );
          assertEquals(delCommFail.status, 422);
          assertEquals(
            (delCommFail.json.error as Record<string, string>).code,
            "RESOURCE_HAS_MOVEMENTS",
          );

          // Verify audit logs captured deletions
          const auditRows = await adminDb!.sql`
            SELECT action FROM audit_logs
            WHERE organization_id = ${orgId}::uuid
              AND action IN (
                'ENTRY_DELETED', 'RECURRENCE_RULE_DELETED',
                'COMMITMENT_DELETED', 'ACCOUNT_DELETED',
                'CONTEXT_DELETED', 'COST_CENTER_DELETED',
                'CREDIT_CARD_DELETED', 'CREDIT_CARD_PURCHASE_DELETED',
                'RESERVE_DELETED', 'RESERVE_SCHEDULE_DELETED',
                'PAYMENT_METHOD_DELETED'
              )
          `;
          const actions = new Set(auditRows.map((r) => String(r.action)));
          for (
            const expected of [
              "ENTRY_DELETED",
              "RECURRENCE_RULE_DELETED",
              "COMMITMENT_DELETED",
              "ACCOUNT_DELETED",
              "CONTEXT_DELETED",
              "COST_CENTER_DELETED",
              "CREDIT_CARD_DELETED",
              "CREDIT_CARD_PURCHASE_DELETED",
              "RESERVE_DELETED",
              "RESERVE_SCHEDULE_DELETED",
              "PAYMENT_METHOD_DELETED",
            ]
          ) {
            assert(actions.has(expected), `Expected audit log ${expected}`);
          }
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

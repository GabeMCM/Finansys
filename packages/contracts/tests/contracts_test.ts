import { assertEquals, assertThrows } from "@std/assert";
import { z } from "zod";
import {
  ApiErrorResponseSchema,
  CivilDateSchema,
  ConfirmReconciliationRequestSchema,
  ConvertCurrencyRequestSchema,
  CreateCustomExchangeRateRequestSchema,
  CreateEntryRequestSchema,
  createPaginatedEnvelopeSchema,
  CreateRecurrenceRequestSchema,
  createSuccessEnvelopeSchema,
  CreateTransferRequestSchema,
  PERMISSION_CODES,
  PreviewIndexedExpenseRequestSchema,
  RegisterRequestSchema,
  ROLE_PERMISSION_TEMPLATES,
  SettleEntryRequestSchema,
} from "../src/index.ts";

const VALID_UUID_1 = "01937b50-1111-7000-8000-000000000001";
const VALID_UUID_2 = "01937b50-2222-7000-8000-000000000002";

Deno.test("CivilDateSchema validates real calendar dates via @finance/money", () => {
  assertEquals(CivilDateSchema.parse("2024-02-29"), "2024-02-29");
  assertThrows(() => CivilDateSchema.parse("2026-02-29"));
  assertThrows(() => CivilDateSchema.parse("2026-11-27T12:00:00Z"));
});

Deno.test("RegisterRequestSchema normalizes email and currency code", () => {
  const parsed = RegisterRequestSchema.parse({
    fullName: "Ana Silva",
    email: "  ANA@Example.com ",
    password: "StrongPassword123!",
    organizationName: "Família Silva",
    baseCurrencyCode: "brl",
    initialContextName: "Pessoal",
  });

  assertEquals(parsed.email, "ana@example.com");
  assertEquals(parsed.baseCurrencyCode, "BRL");
  assertEquals(parsed.timezone, "America/Sao_Paulo");
});

Deno.test("Ledger schemas reject float amounts and identical transfer accounts", () => {
  assertThrows(() =>
    CreateEntryRequestSchema.parse({
      entryKind: "EXPENSE",
      description: "Energia",
      plannedAmountMinor: 200.5,
      currencyCode: "BRL",
      categoryId: VALID_UUID_1,
      competenceDate: "2026-11-01",
      dueDate: "2026-11-20",
    })
  );

  const validEntry = CreateEntryRequestSchema.parse({
    entryKind: "EXPENSE",
    description: "Energia Eletrica",
    plannedAmountMinor: 20000,
    currencyCode: "brl",
    categoryId: VALID_UUID_1,
    competenceDate: "2026-11-01",
    dueDate: "2026-11-20",
  });
  assertEquals(validEntry.currencyCode, "BRL");
  assertEquals(validEntry.initialStatus, "PENDING");

  assertThrows(() =>
    CreateTransferRequestSchema.parse({
      sourceAccountId: VALID_UUID_1,
      targetAccountId: VALID_UUID_1,
      sourceAmountMinor: 50000,
      transferDate: "2026-11-27",
      description: "Mesma conta",
    })
  );

  const validTransfer = CreateTransferRequestSchema.parse({
    sourceAccountId: VALID_UUID_1,
    targetAccountId: VALID_UUID_2,
    sourceAmountMinor: 110000,
    targetAmountMinor: 20000,
    exchangeRate: "5.50000000",
    transferDate: "2026-11-27",
    description: "Envio USD",
  });
  assertEquals(validTransfer.isCustomRate, false);

  const settle = SettleEntryRequestSchema.parse({
    accountId: VALID_UUID_1,
    amountMinor: 24000,
    settlementDate: "2026-11-20",
    mode: "FINAL",
  });
  assertEquals(settle.amountMinor, 24000);

  const recon = ConfirmReconciliationRequestSchema.parse({
    referenceDate: "2026-11-27",
    reportedBalanceMinor: 151500,
    impactMode: "PATRIMONIAL_NEUTRAL",
    justification: "Ajuste inicial de extrato",
  });
  assertEquals(recon.impactMode, "PATRIMONIAL_NEUTRAL");
});

Deno.test("Currency schemas validate exchange rate precision and distinct currencies", () => {
  assertThrows(() =>
    CreateCustomExchangeRateRequestSchema.parse({
      baseCurrencyCode: "USD",
      quoteCurrencyCode: "USD",
      rateDate: "2026-11-27",
      rate: "1.00000000",
    })
  );

  assertThrows(() =>
    CreateCustomExchangeRateRequestSchema.parse({
      baseCurrencyCode: "USD",
      quoteCurrencyCode: "BRL",
      rateDate: "2026-11-27",
      rate: "0.00000000",
    })
  );

  const conv = ConvertCurrencyRequestSchema.parse({
    amountMinor: 20000,
    fromCurrency: "usd",
    toCurrency: "brl",
    customRate: "5.5",
  });
  assertEquals(conv.fromCurrency, "USD");
  assertEquals(conv.toCurrency, "BRL");
});

Deno.test("Envelope, pagination, error response and permission templates validate properly", () => {
  const ItemSchema = z.object({ id: z.string() });
  const SuccessSchema = createSuccessEnvelopeSchema(ItemSchema);
  const PaginatedSchema = createPaginatedEnvelopeSchema(ItemSchema);

  const ok = SuccessSchema.parse({
    data: { id: "1" },
    meta: { requestId: "req_123" },
  });
  assertEquals(ok.meta.warnings.length, 0);

  const page = PaginatedSchema.parse({
    data: [{ id: "1" }],
    pagination: { page: 1, pageSize: 25, totalItems: 1, totalPages: 1 },
    meta: { requestId: "req_456", warnings: [] },
  });
  assertEquals(page.pagination.totalPages, 1);

  const err = ApiErrorResponseSchema.parse({
    error: {
      code: "INTERCONTEXT_DESCRIPTION_REQUIRED",
      message: "Descrição obrigatória em transferência intercontexto.",
      status: 422,
      requestId: "req_789",
    },
  });
  assertEquals(err.error.status, 422);

  assertEquals(ROLE_PERMISSION_TEMPLATES.OWNER.length, PERMISSION_CODES.length);
  assertEquals(
    ROLE_PERMISSION_TEMPLATES.VIEWER.includes("entry:create"),
    false,
  );
  assertEquals(
    ROLE_PERMISSION_TEMPLATES.OPERATOR.includes("entry:settle"),
    true,
  );
});

Deno.test("TASK-007 indexed expense schemas enforce INCOME-only expense indexation and single target", () => {
  const validIndexedEntry = CreateEntryRequestSchema.parse({
    entryKind: "EXPENSE",
    description: "Comissão Vendedor",
    amountMode: "PERCENTAGE_OF_REVENUE",
    indexation: {
      percentageBps: 1000,
      targetType: "ENTRY",
      baseEntryId: VALID_UUID_2,
    },
    currencyCode: "BRL",
    categoryId: VALID_UUID_1,
    competenceDate: "2026-12-10",
    dueDate: "2026-12-15",
  });
  assertEquals(validIndexedEntry.amountMode, "PERCENTAGE_OF_REVENUE");

  // INCOME cannot be percentage-indexed
  assertThrows(() =>
    CreateEntryRequestSchema.parse({
      entryKind: "INCOME",
      description: "Receita inválida",
      amountMode: "PERCENTAGE_OF_REVENUE",
      indexation: {
        percentageBps: 1000,
        targetType: "CATEGORY",
        baseCategoryId: VALID_UUID_2,
      },
      currencyCode: "BRL",
      categoryId: VALID_UUID_1,
      competenceDate: "2026-12-10",
      dueDate: "2026-12-15",
    })
  );

  // FIXED entry requires plannedAmountMinor
  assertThrows(() =>
    CreateEntryRequestSchema.parse({
      entryKind: "EXPENSE",
      description: "Sem valor",
      amountMode: "FIXED",
      currencyCode: "BRL",
      categoryId: VALID_UUID_1,
      competenceDate: "2026-12-10",
      dueDate: "2026-12-15",
    })
  );

  // Recurrence percentage mode
  const validRec = CreateRecurrenceRequestSchema.parse({
    description: "Pensão",
    entryKind: "EXPENSE",
    accountNature: "CONTINUOUS_VARIABLE",
    amountMode: "PERCENTAGE_OF_REVENUE",
    indexation: {
      percentageBps: 3000,
      targetType: "RECURRENCE_RULE",
      baseRecurrenceRuleId: VALID_UUID_2,
    },
    currencyCode: "BRL",
    frequency: "MONTHLY",
    nominalDay: 5,
    startDate: "2026-01-05",
    categoryId: VALID_UUID_1,
  });
  assertEquals(validRec.amountMode, "PERCENTAGE_OF_REVENUE");

  // Preview validates target exclusivity
  assertThrows(() =>
    PreviewIndexedExpenseRequestSchema.parse({
      currencyCode: "BRL",
      competenceDate: "2026-12-01",
      indexation: {
        percentageBps: 1500,
        targetType: "ENTRY",
        baseEntryId: VALID_UUID_1,
        baseCategoryId: VALID_UUID_2,
      },
    })
  );
});

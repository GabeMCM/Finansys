import { assertEquals, assertThrows } from "@std/assert";
import { z } from "zod";
import {
  AccountPaymentMethodDtoSchema,
  ApiErrorResponseSchema,
  CategoryColorTokenSchema,
  CategoryDtoSchema,
  CategoryIconNameSchema,
  CivilDateSchema,
  ConfirmReconciliationRequestSchema,
  ConvertCurrencyRequestSchema,
  CreateCategoryRequestSchema,
  CreateCustomExchangeRateRequestSchema,
  CreateEntryRequestSchema,
  createPaginatedEnvelopeSchema,
  CreateRecurrenceRequestSchema,
  createSuccessEnvelopeSchema,
  CreateTransferRequestSchema,
  DEFAULT_PAYMENT_METHODS_BY_ACCOUNT_TYPE,
  EntryClassificationPrefillQuerySchema,
  EntryClassificationPrefillResponseSchema,
  ErrorCodeSchema,
  FinancialEntryDtoSchema,
  FinancialWarningCodeSchema,
  IgnoredEntriesSummaryDtoSchema,
  IgnoredEntriesSummaryQuerySchema,
  IgnoreEntryRequestSchema,
  ListCategoriesQuerySchema,
  ListEntriesQuerySchema,
  MergeCategoryRequestSchema,
  NewExpenseFromReserveInputSchema,
  parseEntryStatusFilter,
  PERMISSION_CODES,
  PostReversalActionSchema,
  PreviewIndexedExpenseRequestSchema,
  ReconcileRecurrencesResponseSchema,
  RegisterRequestSchema,
  ReorderCategoriesRequestSchema,
  ReparentCategoryRequestSchema,
  RestoreEntryRequestSchema,
  ReverseEntryRequestSchema,
  ROLE_PERMISSION_TEMPLATES,
  SettleEntryRequestSchema,
  UpdateCardPurchaseRequestSchema,
  UpdateCategoryRequestSchema,
  UpdateCommitmentRequestSchema,
  UpdateEntryRequestSchema,
  UpdateRecurrenceRequestSchema,
  UpdateRecurrenceResponseSchema,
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

Deno.test("TASK-008 category management schemas validate colors, icons, boolean query flags, reorder, reparent, and merge", () => {
  assertEquals(CategoryColorTokenSchema.parse("teal"), "teal");
  assertThrows(() => CategoryColorTokenSchema.parse("#00FF00"));

  assertEquals(CategoryIconNameSchema.parse("home"), "home");
  assertThrows(() => CategoryIconNameSchema.parse("unknown-icon"));

  // Explicit false string query param MUST NOT coerce to true!
  const qFalse = ListCategoriesQuerySchema.parse({
    includeUsageCounts: "false",
    includeInactive: "false",
  });
  assertEquals(qFalse.includeUsageCounts, false);
  assertEquals(qFalse.includeInactive, false);

  const qDefault = ListCategoriesQuerySchema.parse({});
  assertEquals(qDefault.includeUsageCounts, true);
  assertEquals(qDefault.includeInactive, false);

  const created = CreateCategoryRequestSchema.parse({
    name: "  Moradia  ",
    nature: "EXPENSE",
    colorToken: "teal",
    iconName: "home",
    sortOrder: 1,
  });
  assertEquals(created.name, "Moradia");

  const updated = UpdateCategoryRequestSchema.parse({
    isActive: false,
    cascadeInactive: true,
    propagateDreToChildren: false,
  });
  assertEquals(updated.cascadeInactive, true);

  const reordered = ReorderCategoriesRequestSchema.parse({
    items: [{ categoryId: VALID_UUID_1, sortOrder: 2 }],
  });
  assertEquals(reordered.items[0].sortOrder, 2);

  const reparentNull = ReparentCategoryRequestSchema.parse({
    targetParentId: null,
  });
  assertEquals(reparentNull.targetParentId, null);

  const mergeDefault = MergeCategoryRequestSchema.parse({
    targetCategoryId: VALID_UUID_2,
  });
  assertEquals(
    mergeDefault.closedCyclesPolicy,
    "PRESERVE_CLOSED_AND_ARCHIVE_SOURCE",
  );
  assertEquals(mergeDefault.afterMergeAction, "ARCHIVE");

  const catDto = CategoryDtoSchema.parse({
    id: VALID_UUID_1,
    organizationId: VALID_UUID_2,
    contextId: VALID_UUID_2,
    parentId: null,
    name: "Moradia",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_FIXED",
    colorToken: "teal",
    iconName: "home",
    sortOrder: 1,
    systemCode: null,
    isActive: true,
    createdAt: "2026-12-04T12:00:00.000Z",
    updatedAt: "2026-12-04T12:00:00.000Z",
  });
  assertEquals(catDto.colorToken, "teal");
});

Deno.test("TASK-010 FinancialEntryDtoSchema supports optional lastSettledAccountId and settledAccountIds", () => {
  const baseEntry = {
    id: VALID_UUID_1,
    organizationId: VALID_UUID_1,
    contextId: VALID_UUID_1,
    entryKind: "EXPENSE" as const,
    originType: "MANUAL" as const,
    description: "Internet",
    notes: null,
    currencyCode: "BRL",
    plannedAmountMinor: 12000,
    settledAmountMinor: 12000,
    remainingAmountMinor: 0,
    categoryId: VALID_UUID_1,
    subcategoryId: null,
    expectedAccountId: null,
    competenceDate: "2026-12-01",
    dueDate: "2026-12-10",
    lastSettlementDate: "2026-12-10",
    status: "SETTLED" as const,
    effectiveStatus: "SETTLED" as const,
    dreEligible: true,
    recurrenceRuleId: null,
    commitmentId: null,
    commitmentInstallmentNo: null,
    createdByUserId: VALID_UUID_1,
    cancelledAt: null,
    cancellationReason: null,
    createdAt: "2026-12-01T12:00:00.000Z",
    updatedAt: "2026-12-10T12:00:00.000Z",
  };

  const withoutSettledFields = FinancialEntryDtoSchema.parse(baseEntry);
  assertEquals(withoutSettledFields.lastSettledAccountId, undefined);

  const withSettledFields = FinancialEntryDtoSchema.parse({
    ...baseEntry,
    lastSettledAccountId: VALID_UUID_2,
    settledAccountIds: [VALID_UUID_2, VALID_UUID_1],
  });
  assertEquals(withSettledFields.lastSettledAccountId, VALID_UUID_2);
  assertEquals(withSettledFields.settledAccountIds, [
    VALID_UUID_2,
    VALID_UUID_1,
  ]);
});

Deno.test("TASK-011 payment method presets, optional entry description, and autonomy schemas", () => {
  assertEquals(DEFAULT_PAYMENT_METHODS_BY_ACCOUNT_TYPE.CHECKING.length, 5);
  assertEquals(DEFAULT_PAYMENT_METHODS_BY_ACCOUNT_TYPE.CASH.length, 1);
  assertEquals(
    DEFAULT_PAYMENT_METHODS_BY_ACCOUNT_TYPE.CASH[0].methodKind,
    "CASH",
  );

  // CreateEntryRequest allows omitted/null/empty description and expectedPaymentMethodId
  const noDescEntry = CreateEntryRequestSchema.parse({
    entryKind: "EXPENSE",
    plannedAmountMinor: 5000,
    currencyCode: "BRL",
    categoryId: VALID_UUID_1,
    expectedAccountId: VALID_UUID_1,
    expectedPaymentMethodId: VALID_UUID_2,
    competenceDate: "2026-12-10",
    dueDate: "2026-12-15",
  });
  assertEquals(noDescEntry.description, undefined);
  assertEquals(noDescEntry.expectedPaymentMethodId, VALID_UUID_2);

  const nullDescUpdate = UpdateEntryRequestSchema.parse({
    entryKind: "INCOME",
    currencyCode: "USD",
    description: null,
    autoDeriveDescription: true,
  });
  assertEquals(nullDescUpdate.entryKind, "INCOME");
  assertEquals(nullDescUpdate.autoDeriveDescription, true);

  const reserveExp = NewExpenseFromReserveInputSchema.parse({
    categoryId: VALID_UUID_1,
    competenceDate: "2026-12-10",
    dueDate: "2026-12-10",
  });
  assertEquals(reserveExp.description, undefined);

  const pmDto = AccountPaymentMethodDtoSchema.parse({
    id: VALID_UUID_1,
    organizationId: VALID_UUID_1,
    contextId: VALID_UUID_1,
    accountId: VALID_UUID_2,
    code: "PIX",
    name: "PIX",
    methodKind: "PIX",
    isDefault: true,
    isActive: true,
    sortOrder: 10,
    usageCount: 3,
    createdAt: "2026-12-14T10:00:00.000Z",
    updatedAt: "2026-12-14T10:00:00.000Z",
  });
  assertEquals(pmDto.usageCount, 3);

  const updPurchase = UpdateCardPurchaseRequestSchema.parse({
    originalAmountMinor: 15000,
    notes: "Ajuste",
  });
  assertEquals(updPurchase.originalAmountMinor, 15000);

  const updCommit = UpdateCommitmentRequestSchema.parse({
    name: "Financiamento Atualizado",
    installmentsCount: 12,
  });
  assertEquals(updCommit.installmentsCount, 12);

  const errParsed = ApiErrorResponseSchema.parse({
    error: {
      code: "PAYMENT_METHOD_ACCOUNT_MISMATCH",
      message: "Forma de pagamento não pertence à conta.",
      status: 422,
      requestId: "req_11",
    },
  });
  assertEquals(errParsed.error.code, "PAYMENT_METHOD_ACCOUNT_MISMATCH");
});

Deno.test("TASK-012 matchPendingEntryId, isUnplannedExtra and multi-status ListEntriesQuery schemas", () => {
  // Valid matchPendingEntryId
  const matchReq = CreateEntryRequestSchema.parse({
    entryKind: "EXPENSE",
    currencyCode: "BRL",
    categoryId: VALID_UUID_1,
    competenceDate: "2026-12-10",
    dueDate: "2026-12-10",
    matchPendingEntryId: VALID_UUID_2,
    settlementMode: "PARTIAL",
    immediateSettlement: {
      accountId: VALID_UUID_1,
      settledAmountMinor: 15000,
      settlementDate: "2026-12-10",
    },
  });
  assertEquals(matchReq.matchPendingEntryId, VALID_UUID_2);
  assertEquals(matchReq.settlementMode, "PARTIAL");

  // Valid isUnplannedExtra
  const extraReq = CreateEntryRequestSchema.parse({
    entryKind: "EXPENSE",
    currencyCode: "BRL",
    categoryId: VALID_UUID_1,
    competenceDate: "2026-12-10",
    dueDate: "2026-12-10",
    isUnplannedExtra: true,
    immediateSettlement: {
      accountId: VALID_UUID_1,
      settledAmountMinor: 10000,
      settlementDate: "2026-12-10",
    },
  });
  assertEquals(extraReq.isUnplannedExtra, true);

  // Mutual exclusion
  assertThrows(() =>
    CreateEntryRequestSchema.parse({
      entryKind: "EXPENSE",
      currencyCode: "BRL",
      categoryId: VALID_UUID_1,
      competenceDate: "2026-12-10",
      dueDate: "2026-12-10",
      isUnplannedExtra: true,
      matchPendingEntryId: VALID_UUID_2,
      immediateSettlement: {
        accountId: VALID_UUID_1,
        settledAmountMinor: 10000,
        settlementDate: "2026-12-10",
      },
    })
  );

  // isUnplannedExtra without immediateSettlement fails
  assertThrows(() =>
    CreateEntryRequestSchema.parse({
      entryKind: "EXPENSE",
      currencyCode: "BRL",
      categoryId: VALID_UUID_1,
      competenceDate: "2026-12-10",
      dueDate: "2026-12-10",
      isUnplannedExtra: true,
    })
  );

  // matchPendingEntryId without immediateSettlement fails
  assertThrows(() =>
    CreateEntryRequestSchema.parse({
      entryKind: "EXPENSE",
      currencyCode: "BRL",
      categoryId: VALID_UUID_1,
      competenceDate: "2026-12-10",
      dueDate: "2026-12-10",
      matchPendingEntryId: VALID_UUID_2,
    })
  );

  // ListEntriesQuerySchema supports CSV statuses + subcategoryId
  const listQ = ListEntriesQuerySchema.parse({
    subcategoryId: VALID_UUID_2,
    status: "PLANNED,PENDING,PARTIALLY_SETTLED,OVERDUE",
  });
  assertEquals(listQ.subcategoryId, VALID_UUID_2);
  assertEquals(parseEntryStatusFilter(listQ.status), [
    "PLANNED",
    "PENDING",
    "PARTIALLY_SETTLED",
    "OVERDUE",
  ]);
  assertThrows(() =>
    ListEntriesQuerySchema.parse({ status: "PLANNED,INVALID_STATUS" })
  );

  const reserveExtra = NewExpenseFromReserveInputSchema.parse({
    categoryId: VALID_UUID_1,
    competenceDate: "2026-12-10",
    dueDate: "2026-12-10",
    isUnplannedExtra: true,
  });
  assertEquals(reserveExtra.isUnplannedExtra, true);
});

Deno.test("TASK-013 CreateRecurrenceRequestSchema and UpdateRecurrenceRequestSchema support optional/nullable description", () => {
  const withoutDesc = CreateRecurrenceRequestSchema.parse({
    entryKind: "EXPENSE",
    accountNature: "FIXED_CONTRACT",
    defaultAmountMinor: 15000,
    currencyCode: "BRL",
    frequency: "MONTHLY",
    startDate: "2026-12-01",
    categoryId: VALID_UUID_1,
  });
  assertEquals(withoutDesc.description, undefined);

  const nullDesc = CreateRecurrenceRequestSchema.parse({
    description: null,
    entryKind: "PLANNED_RESERVE",
    accountNature: "FIXED_CONTRACT",
    defaultAmountMinor: 25000,
    currencyCode: "BRL",
    frequency: "MONTHLY",
    startDate: "2026-12-01",
    reserveId: VALID_UUID_2,
  });
  assertEquals(nullDesc.description, null);
  assertEquals(nullDesc.reserveId, VALID_UUID_2);

  const emptyUpdate = UpdateRecurrenceRequestSchema.parse({
    description: "",
    categoryId: VALID_UUID_1,
    subcategoryId: VALID_UUID_2,
  });
  assertEquals(emptyUpdate.description, "");
});

Deno.test("TASK-014 EntryClassificationPrefillQuerySchema, isUnplannedExtra subcategory guard, and error codes", () => {
  const emptySub = EntryClassificationPrefillQuerySchema.parse({
    entryKind: "EXPENSE",
    categoryId: VALID_UUID_1,
    subcategoryId: "",
    competenceMonth: "2026-12",
  });
  assertEquals(emptySub.subcategoryId, null);

  const nullStrSub = EntryClassificationPrefillQuerySchema.parse({
    entryKind: "INCOME",
    categoryId: VALID_UUID_1,
    subcategoryId: "null",
    competenceMonth: "2026-12",
  });
  assertEquals(nullStrSub.subcategoryId, null);

  const validSub = EntryClassificationPrefillQuerySchema.parse({
    entryKind: "EXPENSE",
    categoryId: VALID_UUID_1,
    subcategoryId: VALID_UUID_2,
    competenceMonth: "2026-12",
  });
  assertEquals(validSub.subcategoryId, VALID_UUID_2);

  // TASK-015 (PD-02=A): isUnplannedExtra with subcategoryId is allowed at Zod layer
  // and validated contextually in domain against allowMultipleMonthlyEntries
  const subExtra = CreateEntryRequestSchema.parse({
    entryKind: "EXPENSE",
    currencyCode: "BRL",
    categoryId: VALID_UUID_1,
    subcategoryId: VALID_UUID_2,
    competenceDate: "2026-12-10",
    dueDate: "2026-12-10",
    isUnplannedExtra: true,
    immediateSettlement: {
      accountId: VALID_UUID_1,
      settledAmountMinor: 5000,
      settlementDate: "2026-12-10",
    },
  });
  assertEquals(subExtra.isUnplannedExtra, true);
  assertEquals(subExtra.subcategoryId, VALID_UUID_2);

  // isUnplannedExtra on Geral (subcategoryId: null) succeeds
  const geralExtra = CreateEntryRequestSchema.parse({
    entryKind: "EXPENSE",
    currencyCode: "BRL",
    categoryId: VALID_UUID_1,
    subcategoryId: null,
    competenceDate: "2026-12-10",
    dueDate: "2026-12-10",
    isUnplannedExtra: true,
    immediateSettlement: {
      accountId: VALID_UUID_1,
      settledAmountMinor: 5000,
      settlementDate: "2026-12-10",
    },
  });
  assertEquals(geralExtra.isUnplannedExtra, true);

  assertEquals(
    ErrorCodeSchema.parse("SUBCATEGORY_MONTHLY_ENTRY_EXISTS"),
    "SUBCATEGORY_MONTHLY_ENTRY_EXISTS",
  );
  assertEquals(
    ErrorCodeSchema.parse("SUBCATEGORY_RECURRENCE_CONFLICT"),
    "SUBCATEGORY_RECURRENCE_CONFLICT",
  );
});

Deno.test("TASK-015 contracts: allowMultipleMonthlyEntries, prefill monthActivitySummary, UpdateRecurrenceResponse, ReconcileRecurrencesResponse", () => {
  const createCatDefault = CreateCategoryRequestSchema.parse({
    name: "Farmácias",
    nature: "EXPENSE",
    parentId: VALID_UUID_1,
  });
  assertEquals(createCatDefault.allowMultipleMonthlyEntries, false);

  const createCatMulti = CreateCategoryRequestSchema.parse({
    name: "Supermercados",
    nature: "EXPENSE",
    parentId: VALID_UUID_1,
    allowMultipleMonthlyEntries: true,
  });
  assertEquals(createCatMulti.allowMultipleMonthlyEntries, true);

  const updCat = UpdateCategoryRequestSchema.parse({
    allowMultipleMonthlyEntries: true,
  });
  assertEquals(updCat.allowMultipleMonthlyEntries, true);

  const catDto = CategoryDtoSchema.parse({
    id: VALID_UUID_2,
    organizationId: VALID_UUID_1,
    contextId: VALID_UUID_1,
    parentId: VALID_UUID_1,
    name: "Supermercados",
    nature: "EXPENSE",
    systemCode: null,
    isActive: true,
    createdAt: "2026-12-17T10:00:00.000Z",
    updatedAt: "2026-12-17T10:00:00.000Z",
  });
  assertEquals(catDto.allowMultipleMonthlyEntries, false);

  const prefillRes = EntryClassificationPrefillResponseSchema.parse({
    state: "HISTORY_SUGGESTION",
    competenceMonth: "2026-12",
    allowMultipleMonthlyEntries: true,
    monthActivitySummary: {
      count: 2,
      settledCount: 2,
      openCount: 0,
      totalSettledMinor: 19540,
      currencyCode: "BRL",
    },
    openPendingEntry: null,
    openPendingCandidates: [],
    existingActiveEntry: null,
    suggestion: null,
  });
  assertEquals(prefillRes.allowMultipleMonthlyEntries, true);
  assertEquals(prefillRes.monthActivitySummary?.totalSettledMinor, 19540);

  const reconcileRes = ReconcileRecurrencesResponseSchema.parse({
    processedRulesCount: 3,
    generatedCount: 1,
    skippedExistingCount: 2,
  });
  assertEquals(reconcileRes.generatedCount, 1);

  const updRecRes = UpdateRecurrenceResponseSchema.parse({
    rule: {
      id: VALID_UUID_1,
      organizationId: VALID_UUID_1,
      contextId: VALID_UUID_1,
      description: "Despesas Pessoais · Mesada",
      entryKind: "EXPENSE",
      accountNature: "FIXED_CONTRACT",
      defaultAmountMinor: 50000,
      currencyCode: "BRL",
      frequency: "MONTHLY",
      customIntervalUnit: null,
      customIntervalValue: null,
      nominalDay: 1,
      semiMonthlySecondDay: null,
      weekday: null,
      shortMonthPolicy: "LAST_CALENDAR_DAY",
      weekendPolicy: "KEEP",
      startDate: "2026-12-01",
      endDate: null,
      pausedAt: null,
      endedAt: null,
      expectedAccountId: null,
      categoryId: VALID_UUID_1,
      subcategoryId: VALID_UUID_2,
      notes: null,
      status: "ACTIVE",
      deviationDismissedUntil: null,
      createdByUserId: VALID_UUID_1,
      createdAt: "2026-12-17T10:00:00.000Z",
      updatedAt: "2026-12-17T10:00:00.000Z",
    },
    updatedCount: 0,
    skippedManualOverridesCount: 0,
    generatedCount: 1,
    skippedConflictCount: 0,
  });
  assertEquals(updRecRes.generatedCount, 1);
  assertEquals(updRecRes.skippedConflictCount, 0);
});

Deno.test("TASK-017 contracts cover IGNORED status, entry:ignore RBAC, ignore/restore schemas, and ignored-summary", () => {
  assertEquals(ROLE_PERMISSION_TEMPLATES.OWNER.includes("entry:ignore"), true);
  assertEquals(
    ROLE_PERMISSION_TEMPLATES.MANAGER.includes("entry:ignore"),
    true,
  );
  assertEquals(
    ROLE_PERMISSION_TEMPLATES.OPERATOR.includes("entry:ignore"),
    true,
  );
  assertEquals(
    ROLE_PERMISSION_TEMPLATES.OPERATOR.includes("entry:cancel"),
    false,
  );
  assertEquals(
    ROLE_PERMISSION_TEMPLATES.VIEWER.includes("entry:ignore"),
    false,
  );

  assertEquals(parseEntryStatusFilter("PENDING,IGNORED"), [
    "PENDING",
    "IGNORED",
  ]);

  const defaultQuery = ListEntriesQuerySchema.parse({});
  assertEquals(defaultQuery.includeIgnored, false);
  const includedQuery = ListEntriesQuerySchema.parse({
    includeIgnored: "true",
  });
  assertEquals(includedQuery.includeIgnored, true);

  const emptyIgnore = IgnoreEntryRequestSchema.parse({ reason: "   " });
  assertEquals(emptyIgnore.reason, undefined);
  const reasonIgnore = IgnoreEntryRequestSchema.parse({
    reason: "  Não ocorreu neste mês  ",
  });
  assertEquals(reasonIgnore.reason, "Não ocorreu neste mês");

  const emptyRestore = RestoreEntryRequestSchema.parse({});
  assertEquals(emptyRestore.reason, undefined);

  const summaryQuery = IgnoredEntriesSummaryQuerySchema.parse({
    dreEligibleOnly: "1",
  });
  assertEquals(summaryQuery.dreEligibleOnly, true);
  assertEquals(summaryQuery.dateField, "competence");

  const summaryDto = IgnoredEntriesSummaryDtoSchema.parse({
    totalCount: 2,
    byCurrency: [
      { currencyCode: "BRL", count: 2, totalPlannedMinor: 35000 },
    ],
  });
  assertEquals(summaryDto.totalCount, 2);

  const dto = FinancialEntryDtoSchema.parse({
    id: VALID_UUID_1,
    organizationId: VALID_UUID_1,
    contextId: VALID_UUID_1,
    entryKind: "EXPENSE",
    originType: "RECURRENCE",
    description: "Assinatura",
    notes: null,
    currencyCode: "BRL",
    plannedAmountMinor: 5000,
    settledAmountMinor: 0,
    remainingAmountMinor: 5000,
    categoryId: VALID_UUID_1,
    subcategoryId: VALID_UUID_2,
    expectedAccountId: null,
    competenceDate: "2026-12-01",
    dueDate: "2026-12-10",
    lastSettlementDate: null,
    status: "IGNORED",
    effectiveStatus: "IGNORED",
    dreEligible: true,
    recurrenceRuleId: VALID_UUID_2,
    commitmentId: null,
    commitmentInstallmentNo: null,
    createdByUserId: VALID_UUID_1,
    cancelledAt: null,
    cancellationReason: null,
    ignoredAt: "2026-12-10T12:00:00.000Z",
    ignoredByUserId: VALID_UUID_1,
    ignoredByUserName: "Operador",
    ignoredReason: "Isenção",
    statusBeforeIgnore: "PENDING",
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-10T12:00:00.000Z",
  });
  assertEquals(dto.status, "IGNORED");
  assertEquals(dto.statusBeforeIgnore, "PENDING");
});

Deno.test("TASK-018 contracts cover PostReversalAction, ReverseEntryRequest backward compatibility, FinancialEntryDto settlement/reserve metadata, and ENTRY_REVERSAL_LINKED_RESERVE warning", () => {
  assertEquals(PostReversalActionSchema.parse("KEEP_OPEN"), "KEEP_OPEN");
  assertEquals(PostReversalActionSchema.parse("CANCEL"), "CANCEL");
  assertThrows(() => PostReversalActionSchema.parse("IGNORE"));
  assertThrows(() => PostReversalActionSchema.parse("DELETE"));

  const legacyReverse = ReverseEntryRequestSchema.parse({
    reason: "  ajustes  ",
  });
  assertEquals(legacyReverse.reason, "ajustes");
  assertEquals(legacyReverse.postReversalAction, undefined);

  const cancelReverse = ReverseEntryRequestSchema.parse({
    ledgerMovementId: VALID_UUID_1,
    reason: "Lançado por engano",
    postReversalAction: "CANCEL",
    closedCycleOverrideReason: "Correção aprovada",
  });
  assertEquals(cancelReverse.postReversalAction, "CANCEL");
  assertEquals(cancelReverse.ledgerMovementId, VALID_UUID_1);

  assertThrows(() =>
    ReverseEntryRequestSchema.parse({
      reason: "Teste inválido",
      postReversalAction: "IGNORE",
    })
  );

  assertEquals(
    FinancialWarningCodeSchema.parse("ENTRY_REVERSAL_LINKED_RESERVE"),
    "ENTRY_REVERSAL_LINKED_RESERVE",
  );

  const baseEntry = {
    id: VALID_UUID_1,
    organizationId: VALID_UUID_1,
    contextId: VALID_UUID_1,
    entryKind: "EXPENSE" as const,
    originType: "MANUAL" as const,
    description: "Alimentação · Alimentação",
    notes: null,
    currencyCode: "BRL",
    plannedAmountMinor: 97575,
    settledAmountMinor: 97575,
    remainingAmountMinor: 0,
    categoryId: VALID_UUID_1,
    subcategoryId: VALID_UUID_2,
    expectedAccountId: null,
    competenceDate: "2026-12-01",
    dueDate: "2026-12-10",
    lastSettlementDate: "2026-12-10",
    status: "SETTLED" as const,
    effectiveStatus: "SETTLED" as const,
    dreEligible: true,
    recurrenceRuleId: null,
    commitmentId: null,
    commitmentInstallmentNo: null,
    createdByUserId: VALID_UUID_1,
    cancelledAt: null,
    cancellationReason: null,
    createdAt: "2026-12-10T10:00:00.000Z",
    updatedAt: "2026-12-10T10:00:00.000Z",
  };

  const withoutNewMetadata = FinancialEntryDtoSchema.parse(baseEntry);
  assertEquals(withoutNewMetadata.activeSettlementCount, undefined);
  assertEquals(withoutNewMetadata.hasLinkedReserveMovement, undefined);

  const withNewMetadata = FinancialEntryDtoSchema.parse({
    ...baseEntry,
    activeSettlementCount: 1,
    latestSettlementMovementId: VALID_UUID_2,
    latestSettlementAmountMinor: 97575,
    latestSettlementCurrencyCode: "brl",
    latestSettlementEntryCurrencyMinor: 97575,
    hasLinkedReserveMovement: true,
  });
  assertEquals(withNewMetadata.activeSettlementCount, 1);
  assertEquals(withNewMetadata.latestSettlementMovementId, VALID_UUID_2);
  assertEquals(withNewMetadata.latestSettlementAmountMinor, 97575);
  assertEquals(withNewMetadata.latestSettlementCurrencyCode, "BRL");
  assertEquals(withNewMetadata.latestSettlementEntryCurrencyMinor, 97575);
  assertEquals(withNewMetadata.hasLinkedReserveMovement, true);

  const zeroActiveMetadata = FinancialEntryDtoSchema.parse({
    ...baseEntry,
    settledAmountMinor: 0,
    remainingAmountMinor: 97575,
    lastSettlementDate: null,
    status: "PENDING",
    effectiveStatus: "PENDING",
    activeSettlementCount: 0,
    latestSettlementMovementId: null,
    latestSettlementAmountMinor: null,
    latestSettlementCurrencyCode: null,
    latestSettlementEntryCurrencyMinor: null,
    hasLinkedReserveMovement: false,
  });
  assertEquals(zeroActiveMetadata.activeSettlementCount, 0);
  assertEquals(zeroActiveMetadata.latestSettlementMovementId, null);
  assertEquals(zeroActiveMetadata.hasLinkedReserveMovement, false);
});

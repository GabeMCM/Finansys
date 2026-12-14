import {
  AnticipateCardInstallmentsRequestSchema,
  CancelCardPurchaseRequestSchema,
  CloseInvoiceRequestSchema,
  ConfirmRolloverRequestSchema,
  CreateCardPurchaseRequestSchema,
  CreateCreditCardRequestSchema,
  CreateInvoiceCreditRequestSchema,
  FxReconciliationRequestSchema,
  ListCardInvoicesQuerySchema,
  ListCardPurchasesQuerySchema,
  ListCreditCardsQuerySchema,
  PayInvoiceRequestSchema,
  RefundCardPurchaseRequestSchema,
  ReopenInvoiceRequestSchema,
  ResolveTargetInvoiceQuerySchema,
  ReverseCardPaymentRequestSchema,
  RolloverPreviewRequestSchema,
  UpdateCardPurchaseRequestSchema,
  UpdateCreditCardRequestSchema,
  UpdateCreditCardStatusRequestSchema,
} from "@finance/contracts";
import { type Context, Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { z } from "zod";
import { ValidationError } from "../../../../shared/domain/errors.ts";
import { requireAuth } from "../../../../shared/http/auth-middleware.ts";
import {
  jsonPaginated,
  jsonSuccess,
} from "../../../../shared/http/envelope.ts";
import type { AppEnv } from "../../../../shared/http/types.ts";
import {
  parseJsonBody,
  parseQuery,
  parseUuidParam,
} from "../../../../shared/http/validate.ts";
import type { CreditCardService } from "../../application/credit-card-service.ts";
import type { InvoiceService } from "../../application/invoice-service.ts";

async function parseOptionalJsonBody<T>(
  c: Context<AppEnv>,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
): Promise<T> {
  const rawText = await c.req.text();
  let raw: unknown = {};
  if (rawText.trim().length > 0) {
    try {
      raw = JSON.parse(rawText);
    } catch {
      throw new ValidationError(
        "Corpo da requisição JSON inválido ou malformado.",
      );
    }
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new ValidationError(
      "Os dados enviados não passaram na validação.",
      result.error.issues.map((issue) => ({
        field: issue.path.length > 0 ? issue.path.join(".") : undefined,
        reason: issue.message,
        code: issue.code,
      })),
    );
  }
  return result.data;
}

export function createCreditRoutes(
  creditCardService: CreditCardService,
  invoiceService: InvoiceService,
): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  // Credit Cards CRUD & Lifecycle
  router.get("/contexts/:contextId/credit-cards", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const query = parseQuery(c, ListCreditCardsQuerySchema);
    const cards = await creditCardService.listCards(
      auth.organizationId,
      auth.userId,
      contextId,
      query,
    );
    return jsonSuccess(c, cards);
  });

  router.post("/contexts/:contextId/credit-cards", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const body = await parseJsonBody(c, CreateCreditCardRequestSchema);
    const card = await creditCardService.createCard(
      auth.organizationId,
      auth.userId,
      contextId,
      body,
    );
    return jsonSuccess(c, card, 201);
  });

  router.get("/credit-cards/:cardId", async (c) => {
    const auth = requireAuth(c);
    const cardId = parseUuidParam(c, "cardId");
    const detail = await creditCardService.getCardDetail(
      auth.organizationId,
      auth.userId,
      cardId,
    );
    return jsonSuccess(c, detail);
  });

  router.patch("/credit-cards/:cardId", async (c) => {
    const auth = requireAuth(c);
    const cardId = parseUuidParam(c, "cardId");
    const body = await parseJsonBody(c, UpdateCreditCardRequestSchema);
    const res = await creditCardService.updateCard(
      auth.organizationId,
      auth.userId,
      cardId,
      body,
    );
    return jsonSuccess(c, res.card, 200, res.warnings);
  });

  router.post("/credit-cards/:cardId/status", async (c) => {
    const auth = requireAuth(c);
    const cardId = parseUuidParam(c, "cardId");
    const body = await parseJsonBody(c, UpdateCreditCardStatusRequestSchema);
    const card = await creditCardService.updateCardStatus(
      auth.organizationId,
      auth.userId,
      cardId,
      body,
    );
    return jsonSuccess(c, card);
  });

  router.delete("/credit-cards/:cardId", async (c) => {
    const auth = requireAuth(c);
    const cardId = parseUuidParam(c, "cardId");
    const res = await creditCardService.deleteCard(
      auth.organizationId,
      auth.userId,
      cardId,
    );
    return jsonSuccess(c, res);
  });

  // Purchases, Target Invoice Resolution, Refunds & Anticipation
  router.get("/credit-cards/:cardId/resolve-target-invoice", async (c) => {
    const auth = requireAuth(c);
    const cardId = parseUuidParam(c, "cardId");
    const query = parseQuery(c, ResolveTargetInvoiceQuerySchema);
    const resolved = await creditCardService.resolveTargetInvoice(
      auth.organizationId,
      auth.userId,
      cardId,
      query.purchaseDate,
    );
    return jsonSuccess(c, resolved);
  });

  router.get("/credit-cards/:cardId/purchases", async (c) => {
    const auth = requireAuth(c);
    const cardId = parseUuidParam(c, "cardId");
    const query = parseQuery(c, ListCardPurchasesQuerySchema);
    const page = await creditCardService.listPurchases(
      auth.organizationId,
      auth.userId,
      cardId,
      query,
    );
    return jsonPaginated(c, page.items, page.pagination);
  });

  router.post("/credit-cards/:cardId/purchases", async (c) => {
    const auth = requireAuth(c);
    const cardId = parseUuidParam(c, "cardId");
    const body = await parseJsonBody(c, CreateCardPurchaseRequestSchema);
    const idempotencyKey = c.req.header("idempotency-key")?.trim();
    const res = await creditCardService.createPurchase(
      auth.organizationId,
      auth.userId,
      cardId,
      body,
      idempotencyKey,
    );
    return jsonSuccess(
      c,
      res.body,
      res.status as ContentfulStatusCode,
      res.warnings,
    );
  });

  router.patch("/credit-card-purchases/:purchaseId", async (c) => {
    const auth = requireAuth(c);
    const purchaseId = parseUuidParam(c, "purchaseId");
    const body = await parseJsonBody(c, UpdateCardPurchaseRequestSchema);
    const res = await creditCardService.updatePurchase(
      auth.organizationId,
      auth.userId,
      purchaseId,
      body,
    );
    return jsonSuccess(c, res);
  });

  router.delete("/credit-card-purchases/:purchaseId", async (c) => {
    const auth = requireAuth(c);
    const purchaseId = parseUuidParam(c, "purchaseId");
    const res = await creditCardService.deletePurchase(
      auth.organizationId,
      auth.userId,
      purchaseId,
    );
    return jsonSuccess(c, res);
  });

  router.post("/credit-card-purchases/:purchaseId/cancel", async (c) => {
    const auth = requireAuth(c);
    const purchaseId = parseUuidParam(c, "purchaseId");
    const body = await parseJsonBody(c, CancelCardPurchaseRequestSchema);
    const res = await creditCardService.cancelPurchase(
      auth.organizationId,
      auth.userId,
      purchaseId,
      body,
    );
    return jsonSuccess(c, res);
  });

  router.post("/credit-card-purchases/:purchaseId/refund", async (c) => {
    const auth = requireAuth(c);
    const purchaseId = parseUuidParam(c, "purchaseId");
    const body = await parseJsonBody(c, RefundCardPurchaseRequestSchema);
    const res = await creditCardService.refundPurchase(
      auth.organizationId,
      auth.userId,
      purchaseId,
      body,
    );
    return jsonSuccess(c, res, 201);
  });

  router.get(
    "/credit-card-purchases/:purchaseId/anticipatable-installments",
    async (c) => {
      const auth = requireAuth(c);
      const purchaseId = parseUuidParam(c, "purchaseId");
      const res = await creditCardService.listAnticipatableInstallments(
        auth.organizationId,
        auth.userId,
        purchaseId,
      );
      return jsonSuccess(c, res);
    },
  );

  router.post("/credit-card-purchases/:purchaseId/anticipate", async (c) => {
    const auth = requireAuth(c);
    const purchaseId = parseUuidParam(c, "purchaseId");
    const body = await parseJsonBody(
      c,
      AnticipateCardInstallmentsRequestSchema,
    );
    const res = await creditCardService.anticipateInstallments(
      auth.organizationId,
      auth.userId,
      purchaseId,
      body,
    );
    return jsonSuccess(c, res);
  });

  // Invoices, FX Reconciliation, Credits, Payments & Rollover
  router.get("/credit-cards/:cardId/invoices", async (c) => {
    const auth = requireAuth(c);
    const cardId = parseUuidParam(c, "cardId");
    const query = parseQuery(c, ListCardInvoicesQuerySchema);
    const invoices = await invoiceService.listInvoices(
      auth.organizationId,
      auth.userId,
      cardId,
      query,
    );
    return jsonSuccess(c, invoices);
  });

  router.get("/credit-card-invoices/:invoiceId", async (c) => {
    const auth = requireAuth(c);
    const invoiceId = parseUuidParam(c, "invoiceId");
    const detail = await invoiceService.getInvoiceDetail(
      auth.organizationId,
      auth.userId,
      invoiceId,
    );
    return jsonSuccess(c, detail);
  });

  router.post("/credit-card-invoices/:invoiceId/close", async (c) => {
    const auth = requireAuth(c);
    const invoiceId = parseUuidParam(c, "invoiceId");
    const body = await parseOptionalJsonBody(c, CloseInvoiceRequestSchema);
    const res = await invoiceService.closeInvoice(
      auth.organizationId,
      auth.userId,
      invoiceId,
      body,
    );
    return jsonSuccess(c, res.body, 200, res.warnings);
  });

  router.post("/credit-card-invoices/:invoiceId/reopen", async (c) => {
    const auth = requireAuth(c);
    const invoiceId = parseUuidParam(c, "invoiceId");
    const body = await parseOptionalJsonBody(c, ReopenInvoiceRequestSchema);
    const invoice = await invoiceService.reopenInvoice(
      auth.organizationId,
      auth.userId,
      invoiceId,
      body,
    );
    return jsonSuccess(c, invoice);
  });

  router.post("/credit-card-invoices/:invoiceId/fx-reconciliation", async (
    c,
  ) => {
    const auth = requireAuth(c);
    const invoiceId = parseUuidParam(c, "invoiceId");
    const body = await parseJsonBody(c, FxReconciliationRequestSchema);
    const res = await invoiceService.reconcileFx(
      auth.organizationId,
      auth.userId,
      invoiceId,
      body,
    );
    return jsonSuccess(c, res.detail, 200, res.warnings);
  });

  router.post("/credit-card-invoices/:invoiceId/credits", async (c) => {
    const auth = requireAuth(c);
    const invoiceId = parseUuidParam(c, "invoiceId");
    const body = await parseJsonBody(c, CreateInvoiceCreditRequestSchema);
    const res = await invoiceService.createInvoiceCredit(
      auth.organizationId,
      auth.userId,
      invoiceId,
      body,
    );
    return jsonSuccess(c, res, 201);
  });

  router.post("/credit-card-invoices/:invoiceId/pay", async (c) => {
    const auth = requireAuth(c);
    const invoiceId = parseUuidParam(c, "invoiceId");
    const body = await parseJsonBody(c, PayInvoiceRequestSchema);
    const idempotencyKey = c.req.header("idempotency-key")?.trim();
    const res = await invoiceService.payInvoice(
      auth.organizationId,
      auth.userId,
      invoiceId,
      body,
      idempotencyKey,
    );
    return jsonSuccess(
      c,
      res.body,
      res.status as ContentfulStatusCode,
      res.warnings,
    );
  });

  router.post("/credit-card-invoices/:invoiceId/rollover-preview", async (
    c,
  ) => {
    const auth = requireAuth(c);
    const invoiceId = parseUuidParam(c, "invoiceId");
    const body = await parseOptionalJsonBody(c, RolloverPreviewRequestSchema);
    const preview = await invoiceService.rolloverPreview(
      auth.organizationId,
      auth.userId,
      invoiceId,
      body,
    );
    return jsonSuccess(c, preview);
  });

  router.post("/credit-card-invoices/:invoiceId/rollover", async (c) => {
    const auth = requireAuth(c);
    const invoiceId = parseUuidParam(c, "invoiceId");
    const body = await parseJsonBody(c, ConfirmRolloverRequestSchema);
    const idempotencyKey = c.req.header("idempotency-key")?.trim();
    const res = await invoiceService.confirmRollover(
      auth.organizationId,
      auth.userId,
      invoiceId,
      body,
      idempotencyKey,
    );
    return jsonSuccess(
      c,
      res.body,
      res.status as ContentfulStatusCode,
      res.warnings,
    );
  });

  router.post("/credit-card-payments/:paymentId/reverse", async (c) => {
    const auth = requireAuth(c);
    const paymentId = parseUuidParam(c, "paymentId");
    const body = await parseJsonBody(c, ReverseCardPaymentRequestSchema);
    const res = await invoiceService.reversePayment(
      auth.organizationId,
      auth.userId,
      paymentId,
      body.reason,
    );
    return jsonSuccess(c, res.body, 200, res.warnings);
  });

  return router;
}

import {
  AccountBalanceQuerySchema,
  AccountStatementQuerySchema,
  ArchiveAccountRequestSchema,
  CancelEntryRequestSchema,
  ConfirmReconciliationRequestSchema,
  CreateAccountRequestSchema,
  CreateEntryRequestSchema,
  CreatePaymentMethodRequestSchema,
  CreateTransferRequestSchema,
  EntryClassificationPrefillQuerySchema,
  IgnoredEntriesSummaryQuerySchema,
  IgnoreEntryRequestSchema,
  ListAccountsQuerySchema,
  ListEntriesQuerySchema,
  ListPaymentMethodsQuerySchema,
  PaginationQuerySchema,
  PlannedVsActualQuerySchema,
  ReconciliationPreviewRequestSchema,
  RestoreEntryRequestSchema,
  ReverseEntryRequestSchema,
  ReverseTransferRequestSchema,
  SettleEntryRequestSchema,
  UpdateAccountRequestSchema,
  UpdateEntryRequestSchema,
  UpdatePaymentMethodRequestSchema,
} from "@finance/contracts";
import { type Context, Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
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
import type { LedgerService } from "../../application/ledger-service.ts";
import type { PaymentMethodService } from "../../application/payment-method-service.ts";

export function createLedgerRoutes(
  ledgerService: LedgerService,
  paymentMethodService?: PaymentMethodService,
): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  // Accounts
  router.get("/contexts/:contextId/accounts", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const query = parseQuery(c, ListAccountsQuerySchema);
    const items = await ledgerService.listAccounts(
      auth.organizationId,
      auth.userId,
      contextId,
      query.includeArchived,
    );
    return jsonSuccess(c, items);
  });

  router.post("/contexts/:contextId/accounts", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const body = await parseJsonBody(c, CreateAccountRequestSchema);
    const created = await ledgerService.createAccount(
      auth.organizationId,
      auth.userId,
      contextId,
      body,
    );
    return jsonSuccess(c, created, 201);
  });

  router.get("/accounts/:accountId", async (c) => {
    const auth = requireAuth(c);
    const accountId = parseUuidParam(c, "accountId");
    const account = await ledgerService.getAccount(
      auth.organizationId,
      auth.userId,
      accountId,
    );
    return jsonSuccess(c, account);
  });

  router.patch("/accounts/:accountId", async (c) => {
    const auth = requireAuth(c);
    const accountId = parseUuidParam(c, "accountId");
    const body = await parseJsonBody(c, UpdateAccountRequestSchema);
    const res = await ledgerService.updateAccount(
      auth.organizationId,
      auth.userId,
      accountId,
      body,
    );
    return jsonSuccess(c, res.account, 200, res.warnings);
  });

  router.post("/accounts/:accountId/archive", async (c) => {
    const auth = requireAuth(c);
    const accountId = parseUuidParam(c, "accountId");
    const body = await parseJsonBody(c, ArchiveAccountRequestSchema);
    const updated = await ledgerService.archiveAccount(
      auth.organizationId,
      auth.userId,
      accountId,
      body.archived,
    );
    return jsonSuccess(c, updated);
  });

  router.delete("/accounts/:accountId", async (c) => {
    const auth = requireAuth(c);
    const accountId = parseUuidParam(c, "accountId");
    const res = await ledgerService.deleteAccount(
      auth.organizationId,
      auth.userId,
      accountId,
    );
    return jsonSuccess(c, res);
  });

  if (paymentMethodService) {
    router.get("/accounts/:accountId/payment-methods", async (c) => {
      const auth = requireAuth(c);
      const accountId = parseUuidParam(c, "accountId");
      const query = parseQuery(c, ListPaymentMethodsQuerySchema);
      const items = await paymentMethodService.listByAccount(
        auth.organizationId,
        auth.userId,
        accountId,
        query.includeInactive,
      );
      return jsonSuccess(c, items);
    });

    router.post("/accounts/:accountId/payment-methods", async (c) => {
      const auth = requireAuth(c);
      const accountId = parseUuidParam(c, "accountId");
      const body = await parseJsonBody(c, CreatePaymentMethodRequestSchema);
      const created = await paymentMethodService.create(
        auth.organizationId,
        auth.userId,
        accountId,
        body,
      );
      return jsonSuccess(c, created, 201);
    });

    const handleApplyPresets = async (c: Context<AppEnv>) => {
      const auth = requireAuth(c);
      const accountId = parseUuidParam(c, "accountId");
      const res = await paymentMethodService.applyPresets(
        auth.organizationId,
        auth.userId,
        accountId,
      );
      return jsonSuccess(c, res);
    };

    router.post(
      "/accounts/:accountId/payment-methods/apply-defaults",
      handleApplyPresets,
    );
    router.post(
      "/accounts/:accountId/payment-methods/apply-presets",
      handleApplyPresets,
    );

    router.patch("/payment-methods/:paymentMethodId", async (c) => {
      const auth = requireAuth(c);
      const paymentMethodId = parseUuidParam(c, "paymentMethodId");
      const body = await parseJsonBody(c, UpdatePaymentMethodRequestSchema);
      const updated = await paymentMethodService.update(
        auth.organizationId,
        auth.userId,
        paymentMethodId,
        body,
      );
      return jsonSuccess(c, updated);
    });

    router.delete("/payment-methods/:paymentMethodId", async (c) => {
      const auth = requireAuth(c);
      const paymentMethodId = parseUuidParam(c, "paymentMethodId");
      const res = await paymentMethodService.delete(
        auth.organizationId,
        auth.userId,
        paymentMethodId,
      );
      return jsonSuccess(c, res);
    });
  }

  router.get("/accounts/:accountId/balance", async (c) => {
    const auth = requireAuth(c);
    const accountId = parseUuidParam(c, "accountId");
    const query = parseQuery(c, AccountBalanceQuerySchema);
    const bal = await ledgerService.getAccountBalance(
      auth.organizationId,
      auth.userId,
      accountId,
      query.asOfDate,
    );
    return jsonSuccess(c, bal);
  });

  router.get("/accounts/:accountId/statement", async (c) => {
    const auth = requireAuth(c);
    const accountId = parseUuidParam(c, "accountId");
    const query = parseQuery(c, AccountStatementQuerySchema);
    const { statement, pagination } = await ledgerService.getAccountStatement(
      auth.organizationId,
      auth.userId,
      accountId,
      query,
    );
    return jsonSuccess(c, { ...statement, pagination });
  });

  // Entries
  router.get(
    "/contexts/:contextId/entries/classification-prefill",
    async (c) => {
      const auth = requireAuth(c);
      const contextId = parseUuidParam(c, "contextId");
      const query = parseQuery(c, EntryClassificationPrefillQuerySchema);
      const res = await ledgerService.getClassificationPrefill(
        auth.organizationId,
        auth.userId,
        contextId,
        query,
      );
      return jsonSuccess(c, res);
    },
  );

  router.get("/contexts/:contextId/entries/ignored-summary", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const query = parseQuery(c, IgnoredEntriesSummaryQuerySchema);
    const res = await ledgerService.getIgnoredSummary(
      auth.organizationId,
      auth.userId,
      contextId,
      query,
    );
    return jsonSuccess(c, res);
  });

  router.get("/contexts/:contextId/entries", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const query = parseQuery(c, ListEntriesQuerySchema);
    const res = await ledgerService.listEntries(
      auth.organizationId,
      auth.userId,
      contextId,
      query,
    );
    return jsonPaginated(c, res.items, res.pagination);
  });

  router.post("/contexts/:contextId/entries", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const body = await parseJsonBody(c, CreateEntryRequestSchema);
    const res = await ledgerService.createEntry(
      auth.organizationId,
      auth.userId,
      contextId,
      body,
    );
    return jsonSuccess(c, res.entry, 201, res.warnings);
  });

  router.patch("/entries/:entryId", async (c) => {
    const auth = requireAuth(c);
    const entryId = parseUuidParam(c, "entryId");
    const body = await parseJsonBody(c, UpdateEntryRequestSchema);
    const res = await ledgerService.updateEntry(
      auth.organizationId,
      auth.userId,
      entryId,
      body,
    );
    return jsonSuccess(c, res.entry, 200, res.warnings);
  });

  router.post("/entries/:entryId/settle", async (c) => {
    const auth = requireAuth(c);
    const entryId = parseUuidParam(c, "entryId");
    const body = await parseJsonBody(c, SettleEntryRequestSchema);
    const idempotencyKey = c.req.header("idempotency-key")?.trim();
    const res = await ledgerService.settleEntry(
      auth.organizationId,
      auth.userId,
      entryId,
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

  router.post("/entries/:entryId/reverse", async (c) => {
    const auth = requireAuth(c);
    const entryId = parseUuidParam(c, "entryId");
    const body = await parseJsonBody(c, ReverseEntryRequestSchema);
    const idempotencyKey = c.req.header("idempotency-key")?.trim();
    const res = await ledgerService.reverseEntry(
      auth.organizationId,
      auth.userId,
      entryId,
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

  router.post("/entries/:entryId/cancel", async (c) => {
    const auth = requireAuth(c);
    const entryId = parseUuidParam(c, "entryId");
    const body = await parseJsonBody(c, CancelEntryRequestSchema);
    const res = await ledgerService.cancelEntry(
      auth.organizationId,
      auth.userId,
      entryId,
      body,
    );
    return jsonSuccess(c, res.entry, 200, res.warnings);
  });

  router.post("/entries/:entryId/ignore", async (c) => {
    const auth = requireAuth(c);
    const entryId = parseUuidParam(c, "entryId");
    const rawText = await c.req.text();
    let parsedRaw: unknown = {};
    if (rawText.trim().length > 0) {
      try {
        parsedRaw = JSON.parse(rawText);
      } catch {
        throw new ValidationError(
          "Corpo da requisição JSON inválido ou malformado.",
        );
      }
    }
    const parsed = IgnoreEntryRequestSchema.safeParse(parsedRaw);
    if (!parsed.success) {
      throw new ValidationError(
        "Os dados enviados não passaram na validação.",
        parsed.error.issues.map((issue) => ({
          field: issue.path.length > 0 ? issue.path.join(".") : undefined,
          reason: issue.message,
          code: issue.code,
        })),
      );
    }
    const idempotencyKey = c.req.header("idempotency-key")?.trim();
    const res = await ledgerService.ignoreEntry(
      auth.organizationId,
      auth.userId,
      entryId,
      parsed.data,
      idempotencyKey,
    );
    return jsonSuccess(
      c,
      res.body.entry,
      res.status as ContentfulStatusCode,
      res.body.warnings,
    );
  });

  router.post("/entries/:entryId/restore", async (c) => {
    const auth = requireAuth(c);
    const entryId = parseUuidParam(c, "entryId");
    const rawText = await c.req.text();
    let parsedRaw: unknown = {};
    if (rawText.trim().length > 0) {
      try {
        parsedRaw = JSON.parse(rawText);
      } catch {
        throw new ValidationError(
          "Corpo da requisição JSON inválido ou malformado.",
        );
      }
    }
    const parsed = RestoreEntryRequestSchema.safeParse(parsedRaw);
    if (!parsed.success) {
      throw new ValidationError(
        "Os dados enviados não passaram na validação.",
        parsed.error.issues.map((issue) => ({
          field: issue.path.length > 0 ? issue.path.join(".") : undefined,
          reason: issue.message,
          code: issue.code,
        })),
      );
    }
    const idempotencyKey = c.req.header("idempotency-key")?.trim();
    const res = await ledgerService.restoreEntry(
      auth.organizationId,
      auth.userId,
      entryId,
      parsed.data,
      idempotencyKey,
    );
    return jsonSuccess(
      c,
      res.body.entry,
      res.status as ContentfulStatusCode,
      res.body.warnings,
    );
  });

  router.delete("/entries/:entryId", async (c) => {
    const auth = requireAuth(c);
    const entryId = parseUuidParam(c, "entryId");
    const closedCycleOverrideReason =
      c.req.query("closedCycleOverrideReason")?.trim() || undefined;
    const res = await ledgerService.deleteEntry(
      auth.organizationId,
      auth.userId,
      entryId,
      closedCycleOverrideReason,
    );
    return jsonSuccess(c, res.result, 200, res.warnings);
  });

  router.get("/entries/:entryId/attachments", async (c) => {
    const auth = requireAuth(c);
    const entryId = parseUuidParam(c, "entryId");
    const items = await ledgerService.listAttachments(
      auth.organizationId,
      auth.userId,
      entryId,
    );
    return jsonSuccess(c, items);
  });

  router.post("/entries/:entryId/attachments", async (c) => {
    const auth = requireAuth(c);
    const entryId = parseUuidParam(c, "entryId");
    const form = await c.req.parseBody();
    const file = form["file"];
    if (!(file instanceof File)) {
      throw new ValidationError(
        "Envie o comprovante no campo multipart 'file'.",
      );
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const created = await ledgerService.uploadAttachment(
      auth.organizationId,
      auth.userId,
      entryId,
      {
        name: file.name,
        mimeType: file.type,
        bytes,
      },
    );
    return jsonSuccess(c, created, 201);
  });

  router.get("/attachments/:attachmentId", async (c) => {
    const auth = requireAuth(c);
    const attachmentId = parseUuidParam(c, "attachmentId");
    const att = await ledgerService.downloadAttachment(
      auth.organizationId,
      auth.userId,
      attachmentId,
    );
    const safeName = att.fileName.replace(/["\r\n]/g, "_");
    return new Response(new Uint8Array(att.bytes), {
      status: 200,
      headers: {
        "Content-Type": att.mimeType,
        "Content-Disposition": `attachment; filename="${safeName}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  });

  router.get("/contexts/:contextId/reports/planned-vs-actual", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const query = parseQuery(c, PlannedVsActualQuerySchema);
    const rows = await ledgerService.getPlannedVsActualReport(
      auth.organizationId,
      auth.userId,
      contextId,
      query,
    );
    return jsonSuccess(c, rows);
  });

  // Transfers
  router.post("/transfers", async (c) => {
    const auth = requireAuth(c);
    const body = await parseJsonBody(c, CreateTransferRequestSchema);
    const idempotencyKey = c.req.header("idempotency-key")?.trim();
    const res = await ledgerService.createTransfer(
      auth.organizationId,
      auth.userId,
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

  router.post("/transfers/:transferId/reverse", async (c) => {
    const auth = requireAuth(c);
    const transferId = parseUuidParam(c, "transferId");
    const body = await parseJsonBody(c, ReverseTransferRequestSchema);
    const res = await ledgerService.reverseTransfer(
      auth.organizationId,
      auth.userId,
      transferId,
      body,
    );
    return jsonSuccess(
      c,
      {
        transfer: res.transfer,
        reversalMovements: res.reversalMovements,
      },
      200,
      res.warnings,
    );
  });

  // Bank Reconciliations
  router.post("/accounts/:accountId/reconciliations/preview", async (c) => {
    const auth = requireAuth(c);
    const accountId = parseUuidParam(c, "accountId");
    const body = await parseJsonBody(c, ReconciliationPreviewRequestSchema);
    const preview = await ledgerService.previewReconciliation(
      auth.organizationId,
      auth.userId,
      accountId,
      body,
    );
    return jsonSuccess(c, preview);
  });

  router.post("/accounts/:accountId/reconciliations", async (c) => {
    const auth = requireAuth(c);
    const accountId = parseUuidParam(c, "accountId");
    const body = await parseJsonBody(c, ConfirmReconciliationRequestSchema);
    const idempotencyKey = c.req.header("idempotency-key")?.trim();
    const res = await ledgerService.confirmReconciliation(
      auth.organizationId,
      auth.userId,
      accountId,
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

  router.get("/accounts/:accountId/reconciliations", async (c) => {
    const auth = requireAuth(c);
    const accountId = parseUuidParam(c, "accountId");
    const query = parseQuery(c, PaginationQuerySchema);
    const res = await ledgerService.listReconciliations(
      auth.organizationId,
      auth.userId,
      accountId,
      query.page,
      query.pageSize,
    );
    return jsonPaginated(c, res.items, res.pagination);
  });

  return router;
}

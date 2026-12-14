import {
  BalancesSummaryQuerySchema,
  CancelReserveRequestSchema,
  CompleteReserveRequestSchema,
  ConfirmScheduledContributionRequestSchema,
  ConsolidatedBalancesSummaryQuerySchema,
  ContributeToReserveRequestSchema,
  CreateReserveRequestSchema,
  ListReserveMovementsQuerySchema,
  ListReservesQuerySchema,
  RedeemToFreeRequestSchema,
  ReverseReserveMovementRequestSchema,
  ScheduledContributionsQuerySchema,
  SchedulePlannedVsActualQuerySchema,
  SkipScheduledOccurrenceRequestSchema,
  UpdateReserveRequestSchema,
  UpdateReserveScheduleStatusRequestSchema,
  UpsertReserveScheduleRequestSchema,
  UtilizeReserveForExpenseRequestSchema,
} from "@finance/contracts";
import { Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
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
import type { BalanceSummaryService } from "../../application/balance-summary-service.ts";
import type { ReserveService } from "../../application/reserve-service.ts";

export function createReservesRoutes(
  reserveService: ReserveService,
  balanceSummaryService: BalanceSummaryService,
): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  // Four Balances Summary (must register /consolidated BEFORE /:contextId)
  router.get("/contexts/consolidated/balances-summary", async (c) => {
    const auth = requireAuth(c);
    const query = parseQuery(c, ConsolidatedBalancesSummaryQuerySchema);
    const summary = await balanceSummaryService
      .getConsolidatedBalancesSummary(
        auth.organizationId,
        auth.userId,
        query,
      );
    return jsonSuccess(c, summary, 200, summary.activeWarnings);
  });

  router.get("/contexts/:contextId/balances-summary", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const query = parseQuery(c, BalancesSummaryQuerySchema);
    const summary = await balanceSummaryService.getContextBalancesSummary(
      auth.organizationId,
      auth.userId,
      contextId,
      query,
    );
    return jsonSuccess(c, summary, 200, summary.activeWarnings);
  });

  // Scheduled Contributions Monthly Hub
  router.get("/contexts/:contextId/reserves/scheduled-contributions", async (
    c,
  ) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const query = parseQuery(c, ScheduledContributionsQuerySchema);
    const items = await reserveService.listScheduledContributions(
      auth.organizationId,
      auth.userId,
      contextId,
      query.yearMonth,
    );
    return jsonSuccess(c, items);
  });

  // Reserves CRUD & Lifecycle
  router.get("/contexts/:contextId/reserves", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const query = parseQuery(c, ListReservesQuerySchema);
    const items = await reserveService.listReserves(
      auth.organizationId,
      auth.userId,
      contextId,
      query,
    );
    return jsonSuccess(c, items);
  });

  router.post("/contexts/:contextId/reserves", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const body = await parseJsonBody(c, CreateReserveRequestSchema);
    const idempotencyKey = c.req.header("idempotency-key")?.trim();
    const res = await reserveService.createReserve(
      auth.organizationId,
      auth.userId,
      contextId,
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

  router.get("/reserves/:reserveId", async (c) => {
    const auth = requireAuth(c);
    const reserveId = parseUuidParam(c, "reserveId");
    const reserve = await reserveService.getReserveDetail(
      auth.organizationId,
      auth.userId,
      reserveId,
    );
    return jsonSuccess(c, reserve);
  });

  router.patch("/reserves/:reserveId", async (c) => {
    const auth = requireAuth(c);
    const reserveId = parseUuidParam(c, "reserveId");
    const body = await parseJsonBody(c, UpdateReserveRequestSchema);
    const res = await reserveService.updateReserve(
      auth.organizationId,
      auth.userId,
      reserveId,
      body,
    );
    return jsonSuccess(c, res.reserve, 200, res.warnings);
  });

  router.delete("/reserves/:reserveId", async (c) => {
    const auth = requireAuth(c);
    const reserveId = parseUuidParam(c, "reserveId");
    const res = await reserveService.deleteReserve(
      auth.organizationId,
      auth.userId,
      reserveId,
    );
    return jsonSuccess(c, res);
  });

  router.post("/reserves/:reserveId/complete", async (c) => {
    const auth = requireAuth(c);
    const reserveId = parseUuidParam(c, "reserveId");
    const body = await parseJsonBody(c, CompleteReserveRequestSchema);
    const res = await reserveService.completeReserve(
      auth.organizationId,
      auth.userId,
      reserveId,
      body,
    );
    return jsonSuccess(c, res.reserve, 200, res.warnings);
  });

  router.post("/reserves/:reserveId/cancel", async (c) => {
    const auth = requireAuth(c);
    const reserveId = parseUuidParam(c, "reserveId");
    const body = await parseJsonBody(c, CancelReserveRequestSchema);
    const res = await reserveService.cancelReserve(
      auth.organizationId,
      auth.userId,
      reserveId,
      body,
    );
    return jsonSuccess(c, res.reserve, 200, res.warnings);
  });

  // Movements
  router.get("/reserves/:reserveId/movements", async (c) => {
    const auth = requireAuth(c);
    const reserveId = parseUuidParam(c, "reserveId");
    const query = parseQuery(c, ListReserveMovementsQuerySchema);
    const page = await reserveService.listMovements(
      auth.organizationId,
      auth.userId,
      reserveId,
      query,
    );
    return jsonPaginated(c, page.items, page.pagination);
  });

  router.post("/reserves/:reserveId/contribute", async (c) => {
    const auth = requireAuth(c);
    const reserveId = parseUuidParam(c, "reserveId");
    const body = await parseJsonBody(c, ContributeToReserveRequestSchema);
    const idempotencyKey = c.req.header("idempotency-key")?.trim();
    const res = await reserveService.contribute(
      auth.organizationId,
      auth.userId,
      reserveId,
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

  router.post("/reserves/:reserveId/redeem", async (c) => {
    const auth = requireAuth(c);
    const reserveId = parseUuidParam(c, "reserveId");
    const body = await parseJsonBody(c, RedeemToFreeRequestSchema);
    const idempotencyKey = c.req.header("idempotency-key")?.trim();
    const res = await reserveService.redeemToFree(
      auth.organizationId,
      auth.userId,
      reserveId,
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

  router.post("/reserves/:reserveId/utilize-expense", async (c) => {
    const auth = requireAuth(c);
    const reserveId = parseUuidParam(c, "reserveId");
    const body = await parseJsonBody(c, UtilizeReserveForExpenseRequestSchema);
    const idempotencyKey = c.req.header("idempotency-key")?.trim();
    const res = await reserveService.utilizeForExpense(
      auth.organizationId,
      auth.userId,
      reserveId,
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

  router.post("/reserves/:reserveId/movements/:movementId/reverse", async (
    c,
  ) => {
    const auth = requireAuth(c);
    const reserveId = parseUuidParam(c, "reserveId");
    const movementId = parseUuidParam(c, "movementId");
    const body = await parseJsonBody(c, ReverseReserveMovementRequestSchema);
    const res = await reserveService.reverseMovement(
      auth.organizationId,
      auth.userId,
      reserveId,
      movementId,
      body,
    );
    return jsonSuccess(c, res.body, 200, res.warnings);
  });

  // Schedules
  router.put("/reserves/:reserveId/schedule", async (c) => {
    const auth = requireAuth(c);
    const reserveId = parseUuidParam(c, "reserveId");
    const body = await parseJsonBody(c, UpsertReserveScheduleRequestSchema);
    const schedule = await reserveService.upsertSchedule(
      auth.organizationId,
      auth.userId,
      reserveId,
      body,
    );
    return jsonSuccess(c, schedule);
  });

  router.delete("/reserves/:reserveId/schedule", async (c) => {
    const auth = requireAuth(c);
    const reserveId = parseUuidParam(c, "reserveId");
    const res = await reserveService.deleteScheduleByReserve(
      auth.organizationId,
      auth.userId,
      reserveId,
    );
    return jsonSuccess(c, res);
  });

  router.delete("/reserve-schedules/:scheduleId", async (c) => {
    const auth = requireAuth(c);
    const scheduleId = parseUuidParam(c, "scheduleId");
    const res = await reserveService.deleteSchedule(
      auth.organizationId,
      auth.userId,
      scheduleId,
    );
    return jsonSuccess(c, res);
  });

  router.patch("/reserves/:reserveId/schedule/status", async (c) => {
    const auth = requireAuth(c);
    const reserveId = parseUuidParam(c, "reserveId");
    const body = await parseJsonBody(
      c,
      UpdateReserveScheduleStatusRequestSchema,
    );
    const schedule = await reserveService.updateScheduleStatus(
      auth.organizationId,
      auth.userId,
      reserveId,
      body,
    );
    return jsonSuccess(c, schedule);
  });

  router.post("/reserves/:reserveId/schedule/confirm", async (c) => {
    const auth = requireAuth(c);
    const reserveId = parseUuidParam(c, "reserveId");
    const body = await parseJsonBody(
      c,
      ConfirmScheduledContributionRequestSchema,
    );
    const idempotencyKey = c.req.header("idempotency-key")?.trim();
    const res = await reserveService.confirmScheduledOccurrence(
      auth.organizationId,
      auth.userId,
      reserveId,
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

  router.post("/reserves/:reserveId/schedule/skip", async (c) => {
    const auth = requireAuth(c);
    const reserveId = parseUuidParam(c, "reserveId");
    const body = await parseJsonBody(c, SkipScheduledOccurrenceRequestSchema);
    const schedule = await reserveService.skipScheduledOccurrence(
      auth.organizationId,
      auth.userId,
      reserveId,
      body,
    );
    return jsonSuccess(c, schedule);
  });

  router.get("/reserves/:reserveId/schedule/planned-vs-actual", async (c) => {
    const auth = requireAuth(c);
    const reserveId = parseUuidParam(c, "reserveId");
    const query = parseQuery(c, SchedulePlannedVsActualQuerySchema);
    const pva = await reserveService.getSchedulePlannedVsActual(
      auth.organizationId,
      auth.userId,
      reserveId,
      query.year,
    );
    return jsonSuccess(c, pva);
  });

  return router;
}

import {
  AddSimulationAdjustmentRequestSchema,
  AnticipateInstallmentsRequestSchema,
  ApplyDeviationSuggestionRequestSchema,
  CancelCommitmentRequestSchema,
  CommitmentStatusSchema,
  ConfirmCloseCycleRequestSchema,
  CreateAnnualCycleRequestSchema,
  CreateCommitmentRequestSchema,
  CreateComplementFromDivergenceRequestSchema,
  CreateManualBudgetItemRequestSchema,
  CreateRecurrenceRequestSchema,
  CreateSimulationRequestSchema,
  DismissDeviationRequestSchema,
  DismissIndexedDivergenceRequestSchema,
  EarlyPayoffCommitmentRequestSchema,
  EditOccurrenceInScopeRequestSchema,
  EndRecurrenceRequestSchema,
  GenerateOccurrencesRequestSchema,
  ListIndexedDivergencesQuerySchema,
  ListRecurrencesQuerySchema,
  PauseRecurrenceRequestSchema,
  PrepareClosureRequestSchema,
  PreviewIndexedExpenseRequestSchema,
  ProjectionsQuerySchema,
  PromoteSimulationRequestSchema,
  PromoteWindowRequestSchema,
  RenegotiateCommitmentRequestSchema,
  UpdateBudgetItemRequestSchema,
  UpdateCommitmentRequestSchema,
  UpdateRecurrenceRequestSchema,
  YearMonthSchema,
} from "@finance/contracts";
import { type Context, Hono } from "hono";
import { z } from "zod";
import { ValidationError } from "../../../../shared/domain/errors.ts";
import { requireAuth } from "../../../../shared/http/auth-middleware.ts";
import { jsonSuccess } from "../../../../shared/http/envelope.ts";
import type { AppEnv } from "../../../../shared/http/types.ts";
import {
  parseJsonBody,
  parseQuery,
  parseUuidParam,
} from "../../../../shared/http/validate.ts";
import type { PlanningService } from "../../application/planning-service.ts";

const YearParamSchema = z.coerce.number().int().min(2000).max(2100);

const ListCommitmentsQuerySchema = z.object({
  status: CommitmentStatusSchema.optional(),
});

const SimulationComparisonQuerySchema = z.object({
  from: YearMonthSchema.optional(),
  to: YearMonthSchema.optional(),
});

function parseYearParam(c: Context<AppEnv>): number {
  const raw = c.req.param("year");
  const parsed = YearParamSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ValidationError(
      "Ano do ciclo anual inválido (esperado inteiro entre 2000 e 2100).",
      [{ field: "year", reason: "Ano inválido", code: "invalid_type" }],
    );
  }
  return parsed.data;
}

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

export function createPlanningRoutes(
  planning: PlanningService,
): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  // =========================================================================
  // Recurrences & Occurrences (RF-022 .. RF-026)
  // =========================================================================

  router.get("/contexts/:contextId/recurrences", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const query = parseQuery(c, ListRecurrencesQuerySchema);
    const items = await planning.recurrences.listRecurrences(
      auth.organizationId,
      auth.userId,
      contextId,
      query,
    );
    return jsonSuccess(c, items);
  });

  router.post("/contexts/:contextId/recurrences", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const body = await parseJsonBody(c, CreateRecurrenceRequestSchema);
    const created = await planning.recurrences.createRecurrence(
      auth.organizationId,
      auth.userId,
      contextId,
      body,
    );
    return jsonSuccess(c, created, 201);
  });

  router.post("/contexts/:contextId/recurrences/reconcile", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const res = await planning.reconciliation.reconcileContext(
      auth.organizationId,
      auth.userId,
      contextId,
    );
    return jsonSuccess(c, res);
  });

  // Register static prefix /recurrences/occurrences/:entryId before /recurrences/:ruleId
  router.patch("/recurrences/occurrences/:entryId", async (c) => {
    const auth = requireAuth(c);
    const entryId = parseUuidParam(c, "entryId");
    const body = await parseJsonBody(c, EditOccurrenceInScopeRequestSchema);
    const result = await planning.recurrences.editOccurrenceInScope(
      auth.organizationId,
      auth.userId,
      entryId,
      body,
    );
    return jsonSuccess(c, result);
  });

  router.get("/recurrences/:ruleId", async (c) => {
    const auth = requireAuth(c);
    const ruleId = parseUuidParam(c, "ruleId");
    const detail = await planning.recurrences.getRecurrenceDetail(
      auth.organizationId,
      auth.userId,
      ruleId,
    );
    return jsonSuccess(c, detail);
  });

  router.patch("/recurrences/:ruleId", async (c) => {
    const auth = requireAuth(c);
    const ruleId = parseUuidParam(c, "ruleId");
    const body = await parseJsonBody(c, UpdateRecurrenceRequestSchema);
    const updated = await planning.recurrences.updateRecurrence(
      auth.organizationId,
      auth.userId,
      ruleId,
      body,
    );
    return jsonSuccess(c, updated);
  });

  router.delete("/recurrences/:ruleId", async (c) => {
    const auth = requireAuth(c);
    const ruleId = parseUuidParam(c, "ruleId");
    const res = await planning.recurrences.deleteRecurrence(
      auth.organizationId,
      auth.userId,
      ruleId,
    );
    return jsonSuccess(c, res);
  });

  router.post("/recurrences/:ruleId/pause", async (c) => {
    const auth = requireAuth(c);
    const ruleId = parseUuidParam(c, "ruleId");
    const body = await parseOptionalJsonBody(c, PauseRecurrenceRequestSchema);
    const updated = await planning.recurrences.pauseRecurrence(
      auth.organizationId,
      auth.userId,
      ruleId,
      body,
    );
    return jsonSuccess(c, updated);
  });

  router.post("/recurrences/:ruleId/resume", async (c) => {
    const auth = requireAuth(c);
    const ruleId = parseUuidParam(c, "ruleId");
    const updated = await planning.recurrences.resumeRecurrence(
      auth.organizationId,
      auth.userId,
      ruleId,
    );
    return jsonSuccess(c, updated);
  });

  router.post("/recurrences/:ruleId/end", async (c) => {
    const auth = requireAuth(c);
    const ruleId = parseUuidParam(c, "ruleId");
    const body = await parseJsonBody(c, EndRecurrenceRequestSchema);
    const updated = await planning.recurrences.endRecurrence(
      auth.organizationId,
      auth.userId,
      ruleId,
      body,
    );
    return jsonSuccess(c, updated);
  });

  router.post("/recurrences/:ruleId/generate", async (c) => {
    const auth = requireAuth(c);
    const ruleId = parseUuidParam(c, "ruleId");
    const body = await parseOptionalJsonBody(
      c,
      GenerateOccurrencesRequestSchema,
    );
    const res = await planning.recurrences.generateOccurrences(
      auth.organizationId,
      auth.userId,
      ruleId,
      body,
    );
    return jsonSuccess(c, res);
  });

  router.post("/recurrences/:ruleId/apply-deviation-suggestion", async (c) => {
    const auth = requireAuth(c);
    const ruleId = parseUuidParam(c, "ruleId");
    const body = await parseJsonBody(c, ApplyDeviationSuggestionRequestSchema);
    const res = await planning.recurrences.applyDeviationSuggestion(
      auth.organizationId,
      auth.userId,
      ruleId,
      body,
    );
    return jsonSuccess(c, res);
  });

  router.post("/recurrences/:ruleId/dismiss-deviation", async (c) => {
    const auth = requireAuth(c);
    const ruleId = parseUuidParam(c, "ruleId");
    const body = await parseJsonBody(c, DismissDeviationRequestSchema);
    const res = await planning.recurrences.dismissDeviation(
      auth.organizationId,
      auth.userId,
      ruleId,
      body,
    );
    return jsonSuccess(c, res);
  });

  router.post("/contexts/:contextId/planning/promote-window", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const body = await parseOptionalJsonBody(c, PromoteWindowRequestSchema);
    const res = await planning.operationalWindow.promoteWindow(
      auth.organizationId,
      auth.userId,
      contextId,
      body.asOfDate,
    );
    return jsonSuccess(c, res);
  });

  router.post("/planning/occurrences/:entryId/confirm-pending", async (c) => {
    const auth = requireAuth(c);
    const entryId = parseUuidParam(c, "entryId");
    const res = await planning.operationalWindow.confirmEntryPending(
      auth.organizationId,
      auth.userId,
      entryId,
    );
    return jsonSuccess(c, res);
  });

  // =========================================================================
  // Annual Cycles & Closure Review (RF-027 .. RF-031)
  // =========================================================================

  router.get("/contexts/:contextId/annual-cycles", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const cycles = await planning.annualCycles.listAnnualCycles(
      auth.organizationId,
      auth.userId,
      contextId,
    );
    return jsonSuccess(c, cycles);
  });

  router.post("/contexts/:contextId/annual-cycles", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const body = await parseJsonBody(c, CreateAnnualCycleRequestSchema);
    const created = await planning.annualCycles.createAnnualCycle(
      auth.organizationId,
      auth.userId,
      contextId,
      body,
    );
    return jsonSuccess(c, created, 201);
  });

  router.get("/contexts/:contextId/annual-cycles/:year", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const year = parseYearParam(c);
    const detail = await planning.annualCycles.getAnnualCycleDetail(
      auth.organizationId,
      auth.userId,
      contextId,
      year,
    );
    return jsonSuccess(c, detail);
  });

  router.post(
    "/contexts/:contextId/annual-cycles/:year/prepare-closure",
    async (c) => {
      const auth = requireAuth(c);
      const contextId = parseUuidParam(c, "contextId");
      const year = parseYearParam(c);
      const body = await parseOptionalJsonBody(c, PrepareClosureRequestSchema);
      const review = await planning.annualCycles.prepareClosure(
        auth.organizationId,
        auth.userId,
        contextId,
        year,
        body,
      );
      return jsonSuccess(c, review);
    },
  );

  router.get(
    "/contexts/:contextId/annual-cycles/:year/closure-review",
    async (c) => {
      const auth = requireAuth(c);
      const contextId = parseUuidParam(c, "contextId");
      const year = parseYearParam(c);
      const review = await planning.annualCycles.getClosureReview(
        auth.organizationId,
        auth.userId,
        contextId,
        year,
      );
      return jsonSuccess(c, review);
    },
  );

  router.put(
    "/contexts/:contextId/annual-cycles/:year/closure-review/items/:itemId",
    async (c) => {
      const auth = requireAuth(c);
      const contextId = parseUuidParam(c, "contextId");
      const year = parseYearParam(c);
      const itemId = parseUuidParam(c, "itemId");
      const body = await parseJsonBody(c, UpdateBudgetItemRequestSchema);
      const updated = await planning.annualCycles.updateBudgetItem(
        auth.organizationId,
        auth.userId,
        contextId,
        year,
        itemId,
        body,
      );
      return jsonSuccess(c, updated);
    },
  );

  router.post(
    "/contexts/:contextId/annual-cycles/:year/closure-review/accept-all",
    async (c) => {
      const auth = requireAuth(c);
      const contextId = parseUuidParam(c, "contextId");
      const year = parseYearParam(c);
      const res = await planning.annualCycles.acceptAllBudgetItems(
        auth.organizationId,
        auth.userId,
        contextId,
        year,
      );
      return jsonSuccess(c, res);
    },
  );

  router.post(
    "/contexts/:contextId/annual-cycles/:year/closure-review/items",
    async (c) => {
      const auth = requireAuth(c);
      const contextId = parseUuidParam(c, "contextId");
      const year = parseYearParam(c);
      const body = await parseJsonBody(c, CreateManualBudgetItemRequestSchema);
      const created = await planning.annualCycles.createManualBudgetItem(
        auth.organizationId,
        auth.userId,
        contextId,
        year,
        body,
      );
      return jsonSuccess(c, created, 201);
    },
  );

  router.delete(
    "/contexts/:contextId/annual-cycles/:year/closure-review/items/:itemId",
    async (c) => {
      const auth = requireAuth(c);
      const contextId = parseUuidParam(c, "contextId");
      const year = parseYearParam(c);
      const itemId = parseUuidParam(c, "itemId");
      await planning.annualCycles.deleteBudgetItem(
        auth.organizationId,
        auth.userId,
        contextId,
        year,
        itemId,
      );
      return c.body(null, 204);
    },
  );

  router.post(
    "/contexts/:contextId/annual-cycles/:year/confirm-close",
    async (c) => {
      const auth = requireAuth(c);
      const contextId = parseUuidParam(c, "contextId");
      const year = parseYearParam(c);
      const body = await parseOptionalJsonBody(
        c,
        ConfirmCloseCycleRequestSchema,
      );
      const res = await planning.annualCycles.confirmCloseCycle(
        auth.organizationId,
        auth.userId,
        contextId,
        year,
        body,
      );
      return jsonSuccess(c, res);
    },
  );

  // =========================================================================
  // Limited Commitments (RF-032, RF-033)
  // =========================================================================

  router.get("/contexts/:contextId/commitments", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const query = parseQuery(c, ListCommitmentsQuerySchema);
    const items = await planning.commitments.listCommitments(
      auth.organizationId,
      auth.userId,
      contextId,
      query.status,
    );
    return jsonSuccess(c, items);
  });

  router.post("/contexts/:contextId/commitments", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const body = await parseJsonBody(c, CreateCommitmentRequestSchema);
    const created = await planning.commitments.createCommitment(
      auth.organizationId,
      auth.userId,
      contextId,
      body,
    );
    return jsonSuccess(c, created, 201);
  });

  router.get("/commitments/:commitmentId", async (c) => {
    const auth = requireAuth(c);
    const commitmentId = parseUuidParam(c, "commitmentId");
    const detail = await planning.commitments.getCommitmentDetail(
      auth.organizationId,
      auth.userId,
      commitmentId,
    );
    return jsonSuccess(c, detail);
  });

  router.patch("/commitments/:commitmentId", async (c) => {
    const auth = requireAuth(c);
    const commitmentId = parseUuidParam(c, "commitmentId");
    const body = await parseJsonBody(c, UpdateCommitmentRequestSchema);
    const detail = await planning.commitments.updateCommitment(
      auth.organizationId,
      auth.userId,
      commitmentId,
      body,
    );
    return jsonSuccess(c, detail);
  });

  router.delete("/commitments/:commitmentId", async (c) => {
    const auth = requireAuth(c);
    const commitmentId = parseUuidParam(c, "commitmentId");
    const res = await planning.commitments.deleteCommitment(
      auth.organizationId,
      auth.userId,
      commitmentId,
    );
    return jsonSuccess(c, res);
  });

  router.post(
    "/commitments/:commitmentId/anticipate-installments",
    async (c) => {
      const auth = requireAuth(c);
      const commitmentId = parseUuidParam(c, "commitmentId");
      const body = await parseJsonBody(c, AnticipateInstallmentsRequestSchema);
      const detail = await planning.commitments.anticipateInstallments(
        auth.organizationId,
        auth.userId,
        commitmentId,
        body,
      );
      return jsonSuccess(c, detail);
    },
  );

  router.post("/commitments/:commitmentId/early-payoff", async (c) => {
    const auth = requireAuth(c);
    const commitmentId = parseUuidParam(c, "commitmentId");
    const body = await parseJsonBody(c, EarlyPayoffCommitmentRequestSchema);
    const detail = await planning.commitments.earlyPayoff(
      auth.organizationId,
      auth.userId,
      commitmentId,
      body,
    );
    return jsonSuccess(c, detail);
  });

  router.post("/commitments/:commitmentId/renegotiate", async (c) => {
    const auth = requireAuth(c);
    const commitmentId = parseUuidParam(c, "commitmentId");
    const body = await parseJsonBody(c, RenegotiateCommitmentRequestSchema);
    const detail = await planning.commitments.renegotiate(
      auth.organizationId,
      auth.userId,
      commitmentId,
      body,
    );
    return jsonSuccess(c, detail);
  });

  router.post("/commitments/:commitmentId/cancel", async (c) => {
    const auth = requireAuth(c);
    const commitmentId = parseUuidParam(c, "commitmentId");
    const body = await parseJsonBody(c, CancelCommitmentRequestSchema);
    const detail = await planning.commitments.cancelCommitment(
      auth.organizationId,
      auth.userId,
      commitmentId,
      body,
    );
    return jsonSuccess(c, detail);
  });

  // =========================================================================
  // Projections & What-If Simulations (RF-034, RF-035)
  // =========================================================================

  router.get("/contexts/:contextId/planning/projections", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const query = parseQuery(c, ProjectionsQuerySchema);
    const projections = await planning.simulations.getProjections(
      auth.organizationId,
      auth.userId,
      contextId,
      query,
    );
    return jsonSuccess(c, projections);
  });

  router.get("/contexts/:contextId/simulations", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const sims = await planning.simulations.listSimulations(
      auth.organizationId,
      auth.userId,
      contextId,
    );
    return jsonSuccess(c, sims);
  });

  router.post("/contexts/:contextId/simulations", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const body = await parseJsonBody(c, CreateSimulationRequestSchema);
    const created = await planning.simulations.createSimulation(
      auth.organizationId,
      auth.userId,
      contextId,
      body,
    );
    return jsonSuccess(c, created, 201);
  });

  router.get("/simulations/:simulationId", async (c) => {
    const auth = requireAuth(c);
    const simulationId = parseUuidParam(c, "simulationId");
    const query = parseQuery(c, SimulationComparisonQuerySchema);
    const comparison = await planning.simulations.getSimulationComparison(
      auth.organizationId,
      auth.userId,
      simulationId,
      query,
    );
    return jsonSuccess(c, comparison);
  });

  router.post("/simulations/:simulationId/adjustments", async (c) => {
    const auth = requireAuth(c);
    const simulationId = parseUuidParam(c, "simulationId");
    const body = await parseJsonBody(c, AddSimulationAdjustmentRequestSchema);
    const created = await planning.simulations.addAdjustment(
      auth.organizationId,
      auth.userId,
      simulationId,
      body,
    );
    return jsonSuccess(c, created, 201);
  });

  router.delete(
    "/simulations/:simulationId/adjustments/:adjustmentId",
    async (c) => {
      const auth = requireAuth(c);
      const simulationId = parseUuidParam(c, "simulationId");
      const adjustmentId = parseUuidParam(c, "adjustmentId");
      await planning.simulations.deleteAdjustment(
        auth.organizationId,
        auth.userId,
        simulationId,
        adjustmentId,
      );
      return c.body(null, 204);
    },
  );

  router.post("/simulations/:simulationId/promote-preview", async (c) => {
    const auth = requireAuth(c);
    const simulationId = parseUuidParam(c, "simulationId");
    const preview = await planning.simulations.promotePreview(
      auth.organizationId,
      auth.userId,
      simulationId,
    );
    return jsonSuccess(c, preview);
  });

  router.post("/simulations/:simulationId/promote", async (c) => {
    const auth = requireAuth(c);
    const simulationId = parseUuidParam(c, "simulationId");
    const body = await parseJsonBody(c, PromoteSimulationRequestSchema);
    if (!body.confirm) {
      throw new ValidationError("Confirmação explícita obrigatória.");
    }
    const promoted = await planning.simulations.promoteSimulation(
      auth.organizationId,
      auth.userId,
      simulationId,
    );
    return jsonSuccess(c, promoted);
  });

  router.delete("/simulations/:simulationId", async (c) => {
    const auth = requireAuth(c);
    const simulationId = parseUuidParam(c, "simulationId");
    await planning.simulations.discardSimulation(
      auth.organizationId,
      auth.userId,
      simulationId,
    );
    return c.body(null, 204);
  });

  // =========================================================================
  // Revenue-Indexed Variable Expenses (Etapa 8 — TASK-007)
  // =========================================================================

  router.post("/contexts/:contextId/indexed-expenses/preview", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const body = await parseJsonBody(c, PreviewIndexedExpenseRequestSchema);
    const preview = await planning.revenueIndexations.previewIndexedExpense(
      auth.organizationId,
      auth.userId,
      contextId,
      body,
    );
    return jsonSuccess(c, preview, 200, preview.warnings);
  });

  router.get("/contexts/:contextId/indexed-expenses/divergences", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const query = parseQuery(c, ListIndexedDivergencesQuerySchema);
    const items = await planning.revenueIndexations.listDivergences(
      auth.organizationId,
      auth.userId,
      contextId,
      query,
    );
    return jsonSuccess(c, items);
  });

  router.post(
    "/indexed-expenses/divergences/:divergenceId/create-complement",
    async (c) => {
      const auth = requireAuth(c);
      const divergenceId = parseUuidParam(c, "divergenceId");
      const body = await parseOptionalJsonBody(
        c,
        CreateComplementFromDivergenceRequestSchema,
      );
      const res = await planning.revenueIndexations
        .createComplementFromDivergence(
          auth.organizationId,
          auth.userId,
          divergenceId,
          body,
        );
      return jsonSuccess(c, res, 201);
    },
  );

  router.post(
    "/indexed-expenses/divergences/:divergenceId/dismiss",
    async (c) => {
      const auth = requireAuth(c);
      const divergenceId = parseUuidParam(c, "divergenceId");
      const body = await parseOptionalJsonBody(
        c,
        DismissIndexedDivergenceRequestSchema,
      );
      const updated = await planning.revenueIndexations.dismissDivergence(
        auth.organizationId,
        auth.userId,
        divergenceId,
        body,
      );
      return jsonSuccess(c, updated);
    },
  );

  return router;
}

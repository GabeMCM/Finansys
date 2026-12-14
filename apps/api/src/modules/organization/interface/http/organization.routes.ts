import {
  ArchiveFinancialContextRequestSchema,
  ConsolidatedContextsSummaryQuerySchema,
  CreateCategoryRequestSchema,
  CreateCostCenterRequestSchema,
  CreateFinancialContextRequestSchema,
  ListCategoriesQuerySchema,
  ListContextsQuerySchema,
  ListCostCentersQuerySchema,
  MergeCategoryRequestSchema,
  ReorderCategoriesRequestSchema,
  ReparentCategoryRequestSchema,
  UpdateCategoryRequestSchema,
  UpdateCostCenterRequestSchema,
  UpdateFinancialContextRequestSchema,
} from "@finance/contracts";
import { Hono } from "hono";
import { requireAuth } from "../../../../shared/http/auth-middleware.ts";
import { jsonSuccess } from "../../../../shared/http/envelope.ts";
import type { AppEnv } from "../../../../shared/http/types.ts";
import {
  parseJsonBody,
  parseQuery,
  parseUuidParam,
} from "../../../../shared/http/validate.ts";
import type { OrganizationModuleService } from "../../application/organization-service.ts";

export function createOrganizationRoutes(
  orgService: OrganizationModuleService,
): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.get("/contexts", async (c) => {
    const auth = requireAuth(c);
    const query = parseQuery(c, ListContextsQuerySchema);
    const items = await orgService.listContexts(
      auth.organizationId,
      auth.userId,
      query.includeArchived,
    );
    return jsonSuccess(c, items);
  });

  router.post("/contexts", async (c) => {
    const auth = requireAuth(c);
    const body = await parseJsonBody(c, CreateFinancialContextRequestSchema);
    const created = await orgService.createContext(
      auth.organizationId,
      auth.userId,
      body,
    );
    return jsonSuccess(c, created, 201);
  });

  // Must be registered BEFORE /contexts/:contextId routes to avoid param collision
  // @deprecated Substituído por GET /api/v1/reporting/consolidated (Etapa 6/7)
  router.get("/contexts/consolidated/summary", async (c) => {
    const auth = requireAuth(c);
    const query = parseQuery(c, ConsolidatedContextsSummaryQuerySchema);
    const summary = await orgService.getConsolidatedSummary(
      auth.organizationId,
      auth.userId,
      query,
    );
    c.header("Deprecation", "true");
    c.header(
      "Link",
      '</api/v1/reporting/consolidated>; rel="successor-version"',
    );
    return jsonSuccess(c, summary);
  });

  router.patch("/contexts/:contextId", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const body = await parseJsonBody(c, UpdateFinancialContextRequestSchema);
    const updated = await orgService.updateContext(
      auth.organizationId,
      auth.userId,
      contextId,
      body,
    );
    return jsonSuccess(c, updated);
  });

  router.post("/contexts/:contextId/archive", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const body = await parseJsonBody(c, ArchiveFinancialContextRequestSchema);
    const updated = await orgService.archiveContext(
      auth.organizationId,
      auth.userId,
      contextId,
      body.archived,
    );
    return jsonSuccess(c, updated);
  });

  router.delete("/contexts/:contextId", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const res = await orgService.deleteContext(
      auth.organizationId,
      auth.userId,
      contextId,
    );
    return jsonSuccess(c, res);
  });

  router.get("/contexts/:contextId/categories", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const query = parseQuery(c, ListCategoriesQuerySchema);
    const items = await orgService.listCategories(
      auth.organizationId,
      auth.userId,
      contextId,
      query,
    );
    return jsonSuccess(c, items);
  });

  router.post("/contexts/:contextId/categories", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const body = await parseJsonBody(c, CreateCategoryRequestSchema);
    const created = await orgService.createCategory(
      auth.organizationId,
      auth.userId,
      contextId,
      body,
    );
    return jsonSuccess(c, created, 201);
  });

  router.put("/contexts/:contextId/categories/reorder", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const body = await parseJsonBody(c, ReorderCategoriesRequestSchema);
    const result = await orgService.reorderCategories(
      auth.organizationId,
      auth.userId,
      contextId,
      body,
    );
    return jsonSuccess(c, result);
  });

  router.patch("/contexts/:contextId/categories/:categoryId", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const categoryId = parseUuidParam(c, "categoryId");
    const body = await parseJsonBody(c, UpdateCategoryRequestSchema);
    const updated = await orgService.updateCategory(
      auth.organizationId,
      auth.userId,
      contextId,
      categoryId,
      body,
    );
    return jsonSuccess(c, updated);
  });

  router.post(
    "/contexts/:contextId/categories/:categoryId/reparent",
    async (c) => {
      const auth = requireAuth(c);
      const contextId = parseUuidParam(c, "contextId");
      const categoryId = parseUuidParam(c, "categoryId");
      const body = await parseJsonBody(c, ReparentCategoryRequestSchema);
      const result = await orgService.reparentCategory(
        auth.organizationId,
        auth.userId,
        contextId,
        categoryId,
        body.targetParentId,
      );
      return jsonSuccess(c, result);
    },
  );

  router.delete("/contexts/:contextId/categories/:categoryId", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const categoryId = parseUuidParam(c, "categoryId");
    await orgService.deleteCategory(
      auth.organizationId,
      auth.userId,
      contextId,
      categoryId,
    );
    return c.body(null, 204);
  });

  router.post(
    "/contexts/:contextId/categories/:categoryId/merge",
    async (c) => {
      const auth = requireAuth(c);
      const contextId = parseUuidParam(c, "contextId");
      const categoryId = parseUuidParam(c, "categoryId");
      const body = await parseJsonBody(c, MergeCategoryRequestSchema);
      const result = await orgService.mergeCategory(
        auth.organizationId,
        auth.userId,
        contextId,
        categoryId,
        body,
      );
      return jsonSuccess(c, result);
    },
  );

  // Cost Centers (Etapa 6)
  router.get("/contexts/:contextId/cost-centers", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const query = parseQuery(c, ListCostCentersQuerySchema);
    const items = await orgService.listCostCenters(
      auth.organizationId,
      auth.userId,
      contextId,
      query,
    );
    return jsonSuccess(c, items);
  });

  router.post("/contexts/:contextId/cost-centers", async (c) => {
    const auth = requireAuth(c);
    const contextId = parseUuidParam(c, "contextId");
    const body = await parseJsonBody(c, CreateCostCenterRequestSchema);
    const created = await orgService.createCostCenter(
      auth.organizationId,
      auth.userId,
      contextId,
      body,
    );
    return jsonSuccess(c, created, 201);
  });

  router.patch("/cost-centers/:costCenterId", async (c) => {
    const auth = requireAuth(c);
    const costCenterId = parseUuidParam(c, "costCenterId");
    const body = await parseJsonBody(c, UpdateCostCenterRequestSchema);
    const updated = await orgService.updateCostCenter(
      auth.organizationId,
      auth.userId,
      costCenterId,
      body,
    );
    return jsonSuccess(c, updated);
  });

  router.delete("/cost-centers/:costCenterId", async (c) => {
    const auth = requireAuth(c);
    const costCenterId = parseUuidParam(c, "costCenterId");
    const res = await orgService.deleteCostCenter(
      auth.organizationId,
      auth.userId,
      costCenterId,
    );
    return jsonSuccess(c, res);
  });

  return router;
}

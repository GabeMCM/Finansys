import {
  ConsolidatedReportQuerySchema,
  DashboardQuerySchema,
  DreDrillDownQuerySchema,
  DreQuerySchema,
  ExportCsvRequestSchema,
  ExportPdfSnapshotRequestSchema,
  ProjectedCashFlowQuerySchema,
  RealizedCashFlowQuerySchema,
  YoyComparisonQuerySchema,
} from "@finance/contracts";
import { Hono } from "hono";
import { requireAuth } from "../../../../shared/http/auth-middleware.ts";
import { jsonSuccess } from "../../../../shared/http/envelope.ts";
import type { AppEnv } from "../../../../shared/http/types.ts";
import { parseJsonBody, parseQuery } from "../../../../shared/http/validate.ts";
import type { ReportingService } from "../../application/reporting-service.ts";

export function createReportingRoutes(
  reportingService: ReportingService,
): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.get("/reporting/dashboard", async (c) => {
    const auth = requireAuth(c);
    const query = parseQuery(c, DashboardQuerySchema);
    const dashboard = await reportingService.getDashboard(
      auth.organizationId,
      auth.userId,
      query,
    );
    return jsonSuccess(c, dashboard);
  });

  router.get("/reporting/dre", async (c) => {
    const auth = requireAuth(c);
    const query = parseQuery(c, DreQuerySchema);
    const dre = await reportingService.getDre(
      auth.organizationId,
      auth.userId,
      query,
    );
    return jsonSuccess(c, dre);
  });

  router.get("/reporting/dre/drill-down", async (c) => {
    const auth = requireAuth(c);
    const query = parseQuery(c, DreDrillDownQuerySchema);
    const drillDown = await reportingService.getDreDrillDown(
      auth.organizationId,
      auth.userId,
      query,
    );
    return jsonSuccess(c, drillDown);
  });

  router.get("/reporting/cash-flow/realized", async (c) => {
    const auth = requireAuth(c);
    const query = parseQuery(c, RealizedCashFlowQuerySchema);
    const cashFlow = await reportingService.getRealizedCashFlow(
      auth.organizationId,
      auth.userId,
      query,
    );
    return jsonSuccess(c, cashFlow);
  });

  router.get("/reporting/cash-flow/projected", async (c) => {
    const auth = requireAuth(c);
    const query = parseQuery(c, ProjectedCashFlowQuerySchema);
    const projected = await reportingService.getProjectedCashFlow(
      auth.organizationId,
      auth.userId,
      query,
    );
    return jsonSuccess(c, projected);
  });

  router.get("/reporting/yoy", async (c) => {
    const auth = requireAuth(c);
    const query = parseQuery(c, YoyComparisonQuerySchema);
    const yoy = await reportingService.getYearOverYear(
      auth.organizationId,
      auth.userId,
      query,
    );
    return jsonSuccess(c, yoy);
  });

  router.get("/reporting/consolidated", async (c) => {
    const auth = requireAuth(c);
    const query = parseQuery(c, ConsolidatedReportQuerySchema);
    const consolidated = await reportingService.getConsolidated(
      auth.organizationId,
      auth.userId,
      query,
    );
    return jsonSuccess(c, consolidated);
  });

  router.post("/reporting/export/csv", async (c) => {
    const auth = requireAuth(c);
    const body = await parseJsonBody(c, ExportCsvRequestSchema);
    const exported = await reportingService.exportCsv(
      auth.organizationId,
      auth.userId,
      body,
    );
    return c.body(exported.content, 200, {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exported.filename}"`,
      "Cache-Control": "no-store",
    });
  });

  router.post("/reporting/export/pdf-snapshot", async (c) => {
    const auth = requireAuth(c);
    const body = await parseJsonBody(c, ExportPdfSnapshotRequestSchema);
    const snapshot = await reportingService.exportPdfSnapshot(
      auth.organizationId,
      auth.userId,
      body,
    );
    return jsonSuccess(c, snapshot);
  });

  return router;
}

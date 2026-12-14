import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { cors } from "hono/cors";
import type { AppConfig } from "./config/env.ts";
import { AuditService } from "./modules/audit/application/audit-service.ts";
import { createAuditRoutes } from "./modules/audit/interface/http/audit.routes.ts";
import { CreditCardService } from "./modules/credit/application/credit-card-service.ts";
import { InvoiceService } from "./modules/credit/application/invoice-service.ts";
import { CreditRepository } from "./modules/credit/infrastructure/credit-repository.ts";
import { createCreditRoutes } from "./modules/credit/interface/http/credit.routes.ts";
import { CurrencyService } from "./modules/currency/application/currency-service.ts";
import {
  BcbPtaxRateProvider,
  type ExchangeRateProviderPort,
  FrankfurterRateProvider,
} from "./modules/currency/infrastructure/rate-providers.ts";
import { createCurrencyRoutes } from "./modules/currency/interface/http/currency.routes.ts";
import { AuthService } from "./modules/identity/application/auth-service.ts";
import { OrganizationAdminService } from "./modules/identity/application/org-admin-service.ts";
import { JwtTokenService } from "./modules/identity/infrastructure/jwt-service.ts";
import {
  Argon2PasswordHasher,
  type PasswordHasher,
} from "./modules/identity/infrastructure/password-hasher.ts";
import { createAuthRoutes } from "./modules/identity/interface/http/auth.routes.ts";
import { createOrgAdminRoutes } from "./modules/identity/interface/http/org-admin.routes.ts";
import { LedgerService } from "./modules/ledger/application/ledger-service.ts";
import { PaymentMethodService } from "./modules/ledger/application/payment-method-service.ts";
import { LocalAttachmentStorage } from "./modules/ledger/infrastructure/attachment-storage.ts";
import { createLedgerRoutes } from "./modules/ledger/interface/http/ledger.routes.ts";
import { OrganizationModuleService } from "./modules/organization/application/organization-service.ts";
import { createOrganizationRoutes } from "./modules/organization/interface/http/organization.routes.ts";
import { PlanningService } from "./modules/planning/application/planning-service.ts";
import { createPlanningRoutes } from "./modules/planning/interface/http/planning.routes.ts";
import { ReportingService } from "./modules/reporting/application/reporting-service.ts";
import { ReportingRepository } from "./modules/reporting/infrastructure/reporting-repository.ts";
import { createReportingRoutes } from "./modules/reporting/interface/http/reporting.routes.ts";
import { BalanceSummaryService } from "./modules/reserves/application/balance-summary-service.ts";
import { ReserveService } from "./modules/reserves/application/reserve-service.ts";
import { ReserveRepository } from "./modules/reserves/infrastructure/reserve-repository.ts";
import { createReservesRoutes } from "./modules/reserves/interface/http/reserves.routes.ts";
import { AuthorizationService } from "./shared/application/authorization.ts";
import { UnitOfWork } from "./shared/application/unit-of-work.ts";
import type { DbConnection } from "./shared/db/client.ts";
import { type ClockPort, SystemClock } from "./shared/domain/clock.ts";
import { createAuthMiddleware } from "./shared/http/auth-middleware.ts";
import {
  ATTACHMENT_BODY_LIMIT_BYTES,
  createBodyLimitMiddleware,
  DEFAULT_JSON_BODY_LIMIT_BYTES,
} from "./shared/http/body-limit.ts";
import { errorHandler } from "./shared/http/error-handler.ts";
import { requestIdMiddleware } from "./shared/http/request-id.ts";
import { createApiSecurityHeaders } from "./shared/http/security-headers.ts";
import type { AppEnv } from "./shared/http/types.ts";

export interface AppDependencies {
  readonly db: DbConnection;
  readonly config: AppConfig;
  readonly hasher?: PasswordHasher;
  readonly rateProviders?: readonly ExchangeRateProviderPort[];
  readonly clock?: ClockPort;
}

export interface ComposedApp {
  readonly app: Hono<AppEnv>;
  readonly jwtService: JwtTokenService;
  readonly clock: ClockPort;
}

export function createApp(deps: AppDependencies): ComposedApp {
  const { db, config } = deps;
  const clock = deps.clock ?? new SystemClock();

  const uow = new UnitOfWork(db.db);
  const authz = new AuthorizationService();
  const auditService = new AuditService(db.db);
  const hasher = deps.hasher ?? new Argon2PasswordHasher();
  const jwtService = new JwtTokenService(config.JWT_SECRET, config.JWT_ISSUER);
  const rateProviders = deps.rateProviders ?? [
    new BcbPtaxRateProvider(),
    new FrankfurterRateProvider(),
  ];

  const currencyService = new CurrencyService(
    uow,
    authz,
    auditService,
    rateProviders,
    clock,
  );
  const authService = new AuthService(
    uow,
    authz,
    auditService,
    hasher,
    jwtService,
    clock,
  );
  const orgAdminService = new OrganizationAdminService(
    uow,
    authz,
    auditService,
    hasher,
    clock,
  );
  const creditRepo = new CreditRepository();
  const planningService = new PlanningService({
    uow,
    authz,
    audit: auditService,
    currencyService,
    creditCardProjectionPort: creditRepo,
    clock,
  });
  const orgModuleService = new OrganizationModuleService(
    uow,
    authz,
    auditService,
    currencyService,
    clock,
    planningService.closedCycleGuard,
    planningService.revenueIndexations,
  );
  const reserveRepo = new ReserveRepository();
  const balanceSummaryService = new BalanceSummaryService(
    uow,
    authz,
    currencyService,
    reserveRepo,
    creditRepo,
    clock,
  );
  const attachmentStorage = new LocalAttachmentStorage(config.STORAGE_DIR);
  const ledgerService = new LedgerService(
    uow,
    authz,
    auditService,
    currencyService,
    attachmentStorage,
    planningService.closedCycleGuard,
    planningService.recurrences,
    balanceSummaryService,
    balanceSummaryService,
    clock,
    planningService.revenueIndexations,
  );
  const paymentMethodService = new PaymentMethodService(
    uow,
    authz,
    auditService,
  );
  const reserveService = new ReserveService(
    uow,
    authz,
    auditService,
    currencyService,
    ledgerService,
    reserveRepo,
    balanceSummaryService,
    clock,
  );
  const creditCardService = new CreditCardService(
    uow,
    authz,
    auditService,
    currencyService,
    creditRepo,
    clock,
  );
  const invoiceService = new InvoiceService(
    uow,
    authz,
    auditService,
    creditRepo,
    creditCardService,
    ledgerService,
    reserveService,
    balanceSummaryService,
    clock,
  );
  const reportingRepo = new ReportingRepository();
  const reportingService = new ReportingService(
    uow,
    authz,
    auditService,
    currencyService,
    balanceSummaryService,
    reportingRepo,
    clock,
  );

  const authMiddleware = createAuthMiddleware(jwtService, auditService);

  const app = new Hono<AppEnv>();
  app.use("*", requestIdMiddleware);
  app.use("*", createApiSecurityHeaders(config.COOKIE_SECURE));

  const allowWildcardCors = config.allowedOrigins.includes("*");
  const allowedOriginSet = new Set(config.allowedOrigins);
  app.use(
    "/api/*",
    cors({
      origin: (origin) => {
        if (!origin) return undefined;
        if (allowWildcardCors) return origin;
        const normalized = origin.trim().replace(/\/+$/, "");
        return allowedOriginSet.has(normalized) ? origin : undefined;
      },
      credentials: true,
      allowHeaders: [
        "Authorization",
        "Content-Type",
        "X-Organization-Id",
        "Idempotency-Key",
      ],
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    }),
  );
  app.onError(errorHandler);

  const v1 = new Hono<AppEnv>();

  const defaultBodyLimit = createBodyLimitMiddleware(
    DEFAULT_JSON_BODY_LIMIT_BYTES,
    "O conteúdo enviado ultrapassa o limite máximo permitido.",
  );
  const attachmentBodyLimit = createBodyLimitMiddleware(
    ATTACHMENT_BODY_LIMIT_BYTES,
    "O arquivo enviado ultrapassa o limite máximo de 10 MB permitido.",
  );

  v1.use("*", async (c, next) => {
    if (
      c.req.method === "POST" &&
      /^\/api\/v1\/entries\/[^/]+\/attachments$/.test(c.req.path)
    ) {
      await next();
      return;
    }
    return await defaultBodyLimit(c, next);
  });
  v1.use("/entries/:entryId/attachments", async (c, next) => {
    if (c.req.method === "POST") {
      return await attachmentBodyLimit(c, next);
    }
    await next();
  });

  // Health & readiness probes (section 7.7)
  v1.get("/health/live", (c) => c.json({ status: "ok" }, 200));
  v1.get("/health/ready", async (c) => {
    try {
      await db.db.execute(sql`SELECT 1`);
      return c.json({ status: "ready", db: "up" }, 200);
    } catch {
      return c.json({ status: "not_ready", db: "down" }, 503);
    }
  });

  // Public & mixed-auth routes
  v1.route(
    "/",
    createAuthRoutes(authService, authMiddleware, jwtService, config),
  );
  v1.route(
    "/",
    createOrgAdminRoutes(orgAdminService, authMiddleware, jwtService, config),
  );

  // Strictly authenticated tenant routes (scoped to protected resource prefixes so unknown paths fall through to 404)
  const protectedRoutes = new Hono<AppEnv>();
  for (
    const prefix of [
      "/contexts",
      "/contexts/*",
      "/cost-centers",
      "/cost-centers/*",
      "/currencies",
      "/currencies/*",
      "/exchange-rates",
      "/exchange-rates/*",
      "/accounts",
      "/accounts/*",
      "/payment-methods",
      "/payment-methods/*",
      "/entries",
      "/entries/*",
      "/attachments",
      "/attachments/*",
      "/transfers",
      "/transfers/*",
      "/commitments",
      "/commitments/*",
      "/recurrences",
      "/recurrences/*",
      "/indexed-expenses",
      "/indexed-expenses/*",
      "/simulations",
      "/simulations/*",
      "/planning",
      "/planning/*",
      "/reserves",
      "/reserves/*",
      "/reserve-schedules",
      "/reserve-schedules/*",
      "/credit-cards",
      "/credit-cards/*",
      "/credit-card-purchases",
      "/credit-card-purchases/*",
      "/credit-card-invoices",
      "/credit-card-invoices/*",
      "/credit-card-payments",
      "/credit-card-payments/*",
      "/reporting",
      "/reporting/*",
      "/audit-logs",
      "/audit-logs/*",
    ]
  ) {
    protectedRoutes.use(prefix, authMiddleware);
  }
  protectedRoutes.route("/", createOrganizationRoutes(orgModuleService));
  protectedRoutes.route("/", createCurrencyRoutes(currencyService));
  protectedRoutes.route(
    "/",
    createLedgerRoutes(ledgerService, paymentMethodService),
  );
  protectedRoutes.route("/", createPlanningRoutes(planningService));
  protectedRoutes.route(
    "/",
    createReservesRoutes(reserveService, balanceSummaryService),
  );
  protectedRoutes.route(
    "/",
    createCreditRoutes(creditCardService, invoiceService),
  );
  protectedRoutes.route("/", createReportingRoutes(reportingService));
  protectedRoutes.route("/", createAuditRoutes(uow, authz));

  v1.route("/", protectedRoutes);

  app.route("/api/v1", v1);

  app.notFound((c) => {
    return c.json(
      {
        error: {
          code: "NOT_FOUND",
          message: "Rota não encontrada.",
          status: 404,
          requestId: c.get("requestId") ?? "req_unknown",
        },
      },
      404,
    );
  });

  return { app, jwtService, clock };
}

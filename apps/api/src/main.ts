import { createApp } from "./app.ts";
import { loadConfig } from "./config/env.ts";
import { AuditService } from "./modules/audit/application/audit-service.ts";
import {
  DailyFxSyncService,
  startDailyFxSyncScheduler,
} from "./modules/currency/application/daily-fx-sync-job.ts";
import {
  BcbPtaxRateProvider,
  FrankfurterRateProvider,
} from "./modules/currency/infrastructure/rate-providers.ts";
import {
  OperationalWindowService,
  startDailyOperationalWindowScheduler,
} from "./modules/planning/application/operational-window-job.ts";
import { AuthorizationService } from "./shared/application/authorization.ts";
import { UnitOfWork } from "./shared/application/unit-of-work.ts";
import { createDbConnection } from "./shared/db/client.ts";
import { SystemClock } from "./shared/domain/clock.ts";

if (import.meta.main) {
  const config = loadConfig();
  const clock = new SystemClock();
  const db = createDbConnection(config.DATABASE_URL);
  const { app } = createApp({ db, config, clock });

  const uow = new UnitOfWork(db.db);
  const authz = new AuthorizationService();
  const audit = new AuditService(db.db);
  const windowService = new OperationalWindowService(uow, authz, audit, clock);
  const windowScheduler = config.APP_ENV !== "test"
    ? startDailyOperationalWindowScheduler(windowService, {
      adminDatabaseUrl: config.ADMIN_DATABASE_URL,
      runImmediately: Boolean(config.ADMIN_DATABASE_URL),
    })
    : null;

  const fxSyncService = new DailyFxSyncService(
    [new BcbPtaxRateProvider(), new FrankfurterRateProvider()],
    clock,
  );
  const fxScheduler = config.APP_ENV !== "test" && config.FX_SYNC_ENABLED
    ? startDailyFxSyncScheduler(fxSyncService, {
      adminDatabaseUrl: config.ADMIN_DATABASE_URL,
      runImmediately: Boolean(config.ADMIN_DATABASE_URL),
    })
    : null;

  const abortController = new AbortController();

  const server = Deno.serve(
    {
      port: config.PORT,
      signal: abortController.signal,
      onListen: ({ port, hostname }) => {
        console.log(
          `[API] Servidor iniciado em http://${hostname}:${port} (${config.APP_ENV})`,
        );
      },
    },
    (req, info) => {
      const remoteAddr = info.remoteAddr.transport === "tcp"
        ? info.remoteAddr.hostname
        : undefined;
      return app.fetch(req, { remoteAddr });
    },
  );

  const shutdown = async () => {
    console.log("[API] Encerrando servidor...");
    windowScheduler?.stop();
    fxScheduler?.stop();
    abortController.abort();
    await server.finished;
    await db.close();
    Deno.exit(0);
  };

  Deno.addSignalListener("SIGINT", shutdown);
  Deno.addSignalListener("SIGTERM", shutdown);
}

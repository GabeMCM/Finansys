import {
  DAILY_FX_SYNC_LOCK_ID,
  tryRunWithAdvisoryLock,
} from "../../../shared/db/advisory-lock.ts";
import { createDbConnection } from "../../../shared/db/client.ts";
import { type ClockPort, SystemClock } from "../../../shared/domain/clock.ts";
import { generateUuidV7 } from "../../../shared/domain/entity-id.ts";
import type { ExchangeRateProviderPort } from "../infrastructure/rate-providers.ts";

/**
 * Global scheduled daily FX rate synchronizer (BCB PTAX + Frankfurter).
 * Runs exclusively when `FX_SYNC_ENABLED=true` and is coordinated across
 * instances via PostgreSQL session advisory lock (`DAILY_FX_SYNC_LOCK_ID`).
 */
export class DailyFxSyncService {
  constructor(
    private readonly providers: readonly ExchangeRateProviderPort[],
    private readonly clock: ClockPort = new SystemClock(),
  ) {}

  async runDailyGlobalSync(
    adminDatabaseUrl?: string,
  ): Promise<{
    syncedCount: number;
    targetDate: string;
    skippedDueToLock?: boolean;
  }> {
    const targetDate = this.clock.today("America/Sao_Paulo").toString();
    if (!adminDatabaseUrl) {
      return { syncedCount: 0, targetDate };
    }

    const lockResult = await tryRunWithAdvisoryLock(
      adminDatabaseUrl,
      DAILY_FX_SYNC_LOCK_ID,
      async () => {
        const adminConn = createDbConnection(adminDatabaseUrl, { max: 1 });
        let syncedCount = 0;

        try {
          for (const provider of this.providers) {
            const quotes = await provider.fetchDailyQuotes(targetDate);
            for (const q of quotes) {
              const id = generateUuidV7();
              await adminConn.sql`
                SELECT upsert_global_exchange_rate(
                  ${id}::uuid,
                  ${q.baseCurrencyCode}::char(3),
                  ${q.quoteCurrencyCode}::char(3),
                  ${q.rateDate}::date,
                  ${q.rate}::numeric(18,8),
                  ${q.source},
                  ${q.isFallbackHoliday},
                  ${q.effectiveFromDate}::date
                )
              `;
              syncedCount += 1;
            }
          }
          return { syncedCount, targetDate };
        } finally {
          await adminConn.close();
        }
      },
    );

    if (!lockResult.acquired) {
      return { syncedCount: 0, targetDate, skippedDueToLock: true };
    }

    return lockResult.result;
  }
}

export function startDailyFxSyncScheduler(
  service: DailyFxSyncService,
  options: {
    adminDatabaseUrl?: string;
    intervalMs?: number;
    runImmediately?: boolean;
  } = {},
): { stop: () => void } {
  const intervalMs = options.intervalMs ?? 24 * 60 * 60 * 1000;
  let stopped = false;

  const executeSync = async () => {
    if (stopped) return;
    try {
      const res = await service.runDailyGlobalSync(options.adminDatabaseUrl);
      if (res.syncedCount > 0) {
        console.log(
          `[FxSyncJob] ${res.syncedCount} cotação(ões) sincronizada(s) para ${res.targetDate}.`,
        );
      }
    } catch (err) {
      console.error("[FxSyncJob] Falha ao sincronizar cotações diárias:", err);
    }
  };

  if (options.runImmediately !== false) {
    queueMicrotask(() => {
      void executeSync();
    });
  }

  const timer = setInterval(() => {
    void executeSync();
  }, intervalMs);

  return {
    stop: () => {
      stopped = true;
      clearInterval(timer);
    },
  };
}

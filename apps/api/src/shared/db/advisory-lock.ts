import { createDbConnection } from "./client.ts";

export const OPERATIONAL_WINDOW_LOCK_ID = 4842901001n;
export const DAILY_FX_SYNC_LOCK_ID = 4842901002n;
export const RECURRENCE_RECONCILIATION_LOCK_ID = 4842901003n;

export type AdvisoryLockResult<T> =
  | { readonly acquired: true; readonly result: T }
  | { readonly acquired: false };

/**
 * Coordinates periodic multi-instance background jobs using PostgreSQL session
 * advisory locks (`pg_try_advisory_lock`), guaranteeing single-runner execution
 * and automatic kernel release on process crash (ADR-026, RF-080).
 */
export async function tryRunWithAdvisoryLock<T>(
  databaseUrl: string,
  lockId: bigint,
  work: () => Promise<T>,
): Promise<AdvisoryLockResult<T>> {
  const conn = createDbConnection(databaseUrl, { max: 1 });
  let acquired = false;

  try {
    const rows = await conn.sql<{ acquired: boolean }[]>`
      SELECT pg_try_advisory_lock(${lockId.toString()}::bigint) AS acquired
    `;
    acquired = Boolean(rows[0]?.acquired);
    if (!acquired) {
      return { acquired: false };
    }

    const result = await work();
    return { acquired: true, result };
  } finally {
    if (acquired) {
      await conn.sql`
        SELECT pg_advisory_unlock(${lockId.toString()}::bigint)
      `.catch(() => {});
    }
    await conn.close();
  }
}

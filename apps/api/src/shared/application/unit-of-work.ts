import { sql } from "drizzle-orm";
import type { PgTransaction } from "drizzle-orm/pg-core";
import type { PostgresJsQueryResultHKT } from "drizzle-orm/postgres-js";
import type { AppDatabase } from "../db/client.ts";
import type * as schema from "../db/schema.ts";

export type DrizzleTx = PgTransaction<
  PostgresJsQueryResultHKT,
  typeof schema,
  Record<string, never>
>;

declare const TENANT_TX_BRAND: unique symbol;

/**
 * Branded transaction wrapper guaranteeing at compile-time that PostgreSQL RLS
 * session variables (`app.current_organization_id` and `app.current_user_id`)
 * were injected via `SET LOCAL` (ADR-002).
 */
export interface TenantTransaction {
  readonly [TENANT_TX_BRAND]: true;
  readonly organizationId: string;
  readonly userId: string;
  readonly db: DrizzleTx;
}

export interface GlobalTransaction {
  readonly db: DrizzleTx;
}

export class UnitOfWork {
  constructor(private readonly database: AppDatabase) {}

  /**
   * Executes a work unit inside a PostgreSQL transaction with fail-closed RLS context (`SET LOCAL`).
   */
  async withTenant<T>(
    organizationId: string,
    userId: string,
    work: (tx: TenantTransaction) => Promise<T>,
  ): Promise<T> {
    return await this.database.transaction(async (rawTx) => {
      await rawTx.execute(
        sql`SELECT set_config('app.current_organization_id', ${organizationId}, true), set_config('app.current_user_id', ${userId}, true)`,
      );

      const tenantTx = {
        organizationId,
        userId,
        db: rawTx as unknown as DrizzleTx,
      } as TenantTransaction;

      return await work(tenantTx);
    });
  }

  /**
   * Executes global (non-tenant-scoped) work such as credential verification,
   * token refresh rotation, or password reset.
   */
  async withGlobal<T>(work: (tx: GlobalTransaction) => Promise<T>): Promise<T> {
    return await this.database.transaction(async (rawTx) => {
      return await work({ db: rawTx as unknown as DrizzleTx });
    });
  }

  /**
   * Executes a transaction where `app.current_user_id` is set without an active organization
   * (used for listing user's organizations or accepting invitations prior to tenant binding).
   */
  async withAuthenticatedUser<T>(
    userId: string,
    work: (tx: GlobalTransaction) => Promise<T>,
  ): Promise<T> {
    return await this.database.transaction(async (rawTx) => {
      await rawTx.execute(
        sql`SELECT set_config('app.current_user_id', ${userId}, true)`,
      );
      return await work({ db: rawTx as unknown as DrizzleTx });
    });
  }
}

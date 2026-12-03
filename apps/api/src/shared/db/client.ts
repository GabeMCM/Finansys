import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema.ts";

export type AppDatabase = PostgresJsDatabase<typeof schema>;
export type SqlClient = ReturnType<typeof postgres>;

export interface DbConnection {
  readonly sql: SqlClient;
  readonly db: AppDatabase;
  close(): Promise<void>;
}

export function createDbConnection(
  databaseUrl: string,
  options?: { max?: number },
): DbConnection {
  const sql = postgres(databaseUrl, {
    max: options?.max ?? 10,
    idle_timeout: 20,
    connect_timeout: 10,
    onnotice: () => {},
  });

  const db = drizzle(sql, { schema });

  return {
    sql,
    db,
    async close() {
      await sql.end({ timeout: 5 });
    },
  };
}

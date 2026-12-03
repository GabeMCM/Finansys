import { createDbConnection } from "./client.ts";

/**
 * Applies SQL migrations in order using a superuser/admin connection,
 * tracking applied files in `schema_migrations`.
 */
export async function runMigrations(
  adminDatabaseUrl: string,
  migrationsDir = new URL("../../../drizzle", import.meta.url).pathname,
): Promise<string[]> {
  const conn = createDbConnection(adminDatabaseUrl, { max: 1 });
  const applied: string[] = [];

  try {
    await conn.sql`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `;

    const existingRows = await conn.sql<{ filename: string }[]>`
      SELECT filename FROM schema_migrations
    `;
    const existing = new Set(existingRows.map((r) => r.filename));

    const entries: string[] = [];
    for await (const entry of Deno.readDir(migrationsDir)) {
      if (entry.isFile && entry.name.endsWith(".sql")) {
        entries.push(entry.name);
      }
    }
    entries.sort();

    for (const filename of entries) {
      if (existing.has(filename)) continue;
      const fullPath = `${migrationsDir}/${filename}`;
      const sqlContent = await Deno.readTextFile(fullPath);

      await conn.sql.begin(async (tx) => {
        await tx.unsafe(sqlContent);
        await tx.unsafe(
          "INSERT INTO schema_migrations (filename) VALUES ($1)",
          [filename],
        );
      });
      applied.push(filename);
    }

    return applied;
  } finally {
    await conn.close();
  }
}

if (import.meta.main) {
  const url = Deno.env.get("ADMIN_DATABASE_URL") ??
    Deno.env.get("DATABASE_URL");
  if (!url) {
    console.error("ADMIN_DATABASE_URL or DATABASE_URL is required.");
    Deno.exit(1);
  }
  const applied = await runMigrations(url);
  console.log(
    "Applied migrations:",
    applied.length > 0 ? applied : "none (up to date)",
  );
}

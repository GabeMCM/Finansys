import { runMigrations } from "../src/shared/db/migrate.ts";

export interface EphemeralPgInstance {
  readonly adminUrl: string;
  readonly appUrl: string;
  readonly tempDir: string;
  stop(): Promise<void>;
}

async function runCmd(
  cmd: string,
  args: string[],
  env?: Record<string, string>,
): Promise<void> {
  const command = new Deno.Command(cmd, {
    args,
    env,
    stdout: "piped",
    stderr: "piped",
  });
  const output = await command.output();
  if (!output.success) {
    const stderr = new TextDecoder().decode(output.stderr);
    const stdout = new TextDecoder().decode(output.stdout);
    throw new Error(
      `Command ${cmd} ${args.join(" ")} failed:\n${stdout}\n${stderr}`,
    );
  }
}

function findFreePort(): number {
  const listener = Deno.listen({ hostname: "127.0.0.1", port: 0 });
  const addr = listener.addr as Deno.NetAddr;
  const port = addr.port;
  listener.close();
  return port;
}

/**
 * Starts an isolated PostgreSQL 18 cluster in a temp directory,
 * runs SQL migrations (creating role `finance_app`, RLS, triggers, and seeds),
 * and returns connection strings for both admin and unprivileged `finance_app`.
 */
export async function startEphemeralPostgres(): Promise<EphemeralPgInstance> {
  const externalAdminUrl = Deno.env.get("TEST_ADMIN_DATABASE_URL");
  if (externalAdminUrl) {
    await runMigrations(externalAdminUrl);
    const parsed = new URL(externalAdminUrl);
    parsed.username = "finance_app";
    parsed.password = "finance_app_dev_password";
    return {
      adminUrl: externalAdminUrl,
      appUrl: parsed.toString(),
      tempDir: "",
      stop: async () => {},
    };
  }

  const tempDir = await Deno.makeTempDir({ prefix: "cf_pg_test_" });
  const port = findFreePort();

  try {
    await runCmd("initdb", [
      "-D",
      tempDir,
      "-U",
      "postgres",
      "--auth=trust",
      "-A",
      "trust",
      "--encoding=UTF8",
      "--locale=C",
    ]);

    await runCmd("pg_ctl", [
      "-D",
      tempDir,
      "-o",
      `-h 127.0.0.1 -p ${port} -k ${tempDir}`,
      "-l",
      `${tempDir}/pg.log`,
      "start",
    ]);

    await runCmd("psql", [
      "-h",
      "127.0.0.1",
      "-p",
      String(port),
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-c",
      "CREATE DATABASE controle_financeiro_test;",
    ]);

    const adminUrl =
      `postgres://postgres@127.0.0.1:${port}/controle_financeiro_test`;
    const appUrl =
      `postgres://finance_app:finance_app_dev_password@127.0.0.1:${port}/controle_financeiro_test`;

    await runMigrations(adminUrl);

    return {
      adminUrl,
      appUrl,
      tempDir,
      async stop() {
        try {
          await runCmd("pg_ctl", ["-D", tempDir, "-m", "immediate", "stop"]);
        } finally {
          await Deno.remove(tempDir, { recursive: true }).catch(() => {});
        }
      },
    };
  } catch (err) {
    await Deno.remove(tempDir, { recursive: true }).catch(() => {});
    throw err;
  }
}

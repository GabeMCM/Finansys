import { AuditService } from "../modules/audit/application/audit-service.ts";
import { CurrencyService } from "../modules/currency/application/currency-service.ts";
import {
  BcbPtaxRateProvider,
  FrankfurterRateProvider,
} from "../modules/currency/infrastructure/rate-providers.ts";
import { PlanningService } from "../modules/planning/application/planning-service.ts";
import { AuthorizationService } from "../shared/application/authorization.ts";
import { UnitOfWork } from "../shared/application/unit-of-work.ts";
import { createDbConnection } from "../shared/db/client.ts";
import { SystemClock } from "../shared/domain/clock.ts";

interface CliArgs {
  dryRun: boolean;
  all: boolean;
  contextId?: string;
  ruleId?: string;
  json: boolean;
}

function parseArgs(args: readonly string[]): CliArgs {
  const parsed: CliArgs = {
    dryRun: false,
    all: false,
    json: false,
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--dry-run") {
      parsed.dryRun = true;
    } else if (arg === "--all") {
      parsed.all = true;
    } else if (arg === "--json") {
      parsed.json = true;
    } else if (arg.startsWith("--context-id=")) {
      parsed.contextId = arg.slice("--context-id=".length);
    } else if (arg === "--context-id" && args[i + 1]) {
      parsed.contextId = args[++i];
    } else if (arg.startsWith("--rule-id=")) {
      parsed.ruleId = arg.slice("--rule-id=".length);
    } else if (arg === "--rule-id" && args[i + 1]) {
      parsed.ruleId = args[++i];
    }
  }
  return parsed;
}

export async function runRecurrenceReconciliationCli(
  databaseUrl: string,
  options: { contextId?: string; ruleId?: string; dryRun?: boolean },
) {
  const conn = createDbConnection(databaseUrl, { max: 2 });
  try {
    const clock = new SystemClock();
    const uow = new UnitOfWork(conn.db);
    const authz = new AuthorizationService();
    const audit = new AuditService(conn.db);
    const currencyService = new CurrencyService(
      uow,
      authz,
      audit,
      [new BcbPtaxRateProvider(), new FrankfurterRateProvider()],
      clock,
    );
    const planningService = new PlanningService({
      uow,
      authz,
      audit,
      currencyService,
      clock,
    });

    return await planningService.reconciliation.reconcileAllActiveContexts(
      databaseUrl,
      options,
    );
  } finally {
    await conn.close();
  }
}

if (import.meta.main) {
  const parsed = parseArgs(Deno.args);
  if (!parsed.all && !parsed.contextId && !parsed.ruleId) {
    console.error(
      "Uso: deno task reconcile:recurrences [--dry-run] [--all | --context-id=<uuid> | --rule-id=<uuid>] [--json]",
    );
    Deno.exit(1);
  }

  const dbUrl = Deno.env.get("ADMIN_DATABASE_URL") ??
    Deno.env.get("DATABASE_URL");
  if (!dbUrl) {
    console.error("ADMIN_DATABASE_URL ou DATABASE_URL é obrigatório.");
    Deno.exit(1);
  }

  try {
    const result = await runRecurrenceReconciliationCli(dbUrl, {
      contextId: parsed.contextId,
      ruleId: parsed.ruleId,
      dryRun: parsed.dryRun,
    });

    if (parsed.json) {
      console.log(JSON.stringify(result));
    } else if (result.skippedDueToLock) {
      console.log(
        "[RecurrenceReconciliation] Reconciliação já em execução por outro processo (advisory lock ocupado).",
      );
    } else {
      console.log(
        `[RecurrenceReconciliation]${
          parsed.dryRun ? " [DRY-RUN]" : ""
        } contexts=${result.contextsProcessed} rules=${result.processedRulesCount} generated=${result.generatedCount} skipped=${result.skippedExistingCount}`,
      );
    }
  } catch (err) {
    console.error(
      err instanceof Error ? err.message : "Erro ao reconciliar recorrências.",
    );
    Deno.exit(1);
  }
}

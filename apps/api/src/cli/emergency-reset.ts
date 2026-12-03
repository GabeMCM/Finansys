import { and, eq, isNull, sql } from "drizzle-orm";
import {
  generateOpaqueToken,
  hashOpaqueToken,
} from "../modules/identity/infrastructure/refresh-token-utils.ts";
import {
  passwordResetTokens,
  users,
} from "../modules/identity/infrastructure/schema.ts";
import { createDbConnection } from "../shared/db/client.ts";
import { type ClockPort, SystemClock } from "../shared/domain/clock.ts";
import { generateUuidV7 } from "../shared/domain/entity-id.ts";

export interface EmergencyResetLinkResult {
  readonly userId: string;
  readonly email: string;
  readonly resetToken: string;
  readonly resetPath: string;
  readonly expiresAt: string;
}

/**
 * Local emergency password recovery command (Layer 3 — RF-075.4, ADR-024).
 * Executed only by an operator with direct server/shell access.
 * Never persists the raw token in logs or `audit_logs`.
 */
export async function issueEmergencyLocalResetLink(
  databaseUrl: string,
  emailInput: string,
  clock: ClockPort = new SystemClock(),
): Promise<EmergencyResetLinkResult> {
  const email = emailInput.trim().toLowerCase();
  if (!email || !email.includes("@")) {
    throw new Error("Informe um e-mail válido usando --email=usuario@dominio.");
  }

  const conn = createDbConnection(databaseUrl, { max: 1 });
  const rawToken = generateOpaqueToken();
  const tokenHash = await hashOpaqueToken(rawToken);
  const now = clock.now();
  const expiresAt = new Date(now.getTime() + 60 * 60 * 1000); // 1 hour

  try {
    return await conn.db.transaction(async (tx) => {
      const userRows = await tx
        .select()
        .from(users)
        .where(sql`lower(${users.email}) = ${email}`)
        .for("update")
        .limit(1);

      const user = userRows[0];
      if (!user || user.status !== "ACTIVE") {
        throw new Error(
          `Nenhum usuário ativo encontrado com o identificador "${email}".`,
        );
      }

      await tx.execute(
        sql`SELECT set_config('app.current_user_id', ${user.id}, true)`,
      );

      await tx
        .update(passwordResetTokens)
        .set({ usedAt: now })
        .where(
          and(
            eq(passwordResetTokens.userId, user.id),
            isNull(passwordResetTokens.usedAt),
          ),
        );

      const tokenId = generateUuidV7();
      await tx.insert(passwordResetTokens).values({
        id: tokenId,
        userId: user.id,
        tokenHash,
        issuedByUserId: null,
        issuedOrganizationId: null,
        issueSource: "LOCAL_CLI",
        expiresAt,
      });

      await tx.execute(
        sql`SELECT record_security_audit_log(
          ${generateUuidV7()}::uuid,
          NULL::uuid,
          NULL::uuid,
          ${user.id}::uuid,
          'EMERGENCY_LOCAL_RESET_LINK_ISSUED',
          'password_reset_token',
          ${tokenId},
          ${
          JSON.stringify({
            issueSource: "LOCAL_CLI",
            expiresAt: expiresAt.toISOString(),
          })
        }::jsonb
        )`,
      );

      return {
        userId: user.id,
        email: user.email,
        resetToken: rawToken,
        resetPath: `/reset-password?token=${rawToken}`,
        expiresAt: expiresAt.toISOString(),
      };
    });
  } finally {
    await conn.close();
  }
}

function parseEmailArg(args: readonly string[]): string | null {
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith("--email=")) {
      return arg.slice("--email=".length);
    }
    if (arg === "--email" && args[i + 1]) {
      return args[i + 1];
    }
  }
  return null;
}

if (import.meta.main) {
  const email = parseEmailArg(Deno.args);
  if (!email) {
    console.error(
      "Uso: deno task recovery:reset-link --email=usuario@dominio.com.br",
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
    const result = await issueEmergencyLocalResetLink(dbUrl, email);
    console.log("Link único de redefinição emitido com sucesso (validade 1h):");
    console.log(`Usuário: ${result.email}`);
    console.log(`Expira em: ${result.expiresAt}`);
    console.log(`Caminho relativo: ${result.resetPath}`);
  } catch (err) {
    console.error(
      err instanceof Error ? err.message : "Erro ao gerar link de emergência.",
    );
    Deno.exit(1);
  }
}

import { and, eq } from "drizzle-orm";
import { idempotencyKeys } from "../../modules/audit/infrastructure/schema.ts";
import { generateUuidV7 } from "../domain/entity-id.ts";
import { IdempotencyConflictError } from "../domain/errors.ts";
import type { TenantTransaction } from "./unit-of-work.ts";

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(
    new Uint8Array(digest),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
}

export interface IdempotentResult<T> {
  readonly status: number;
  readonly body: T;
  readonly replayed: boolean;
}

/**
 * Executes an operation idempotently within an active RLS transaction using `idempotency_keys`.
 */
export async function executeIdempotent<T>(
  tx: TenantTransaction,
  params: {
    idempotencyKey?: string;
    method: string;
    path: string;
    payload: unknown;
    successStatus: number;
  },
  work: () => Promise<T>,
): Promise<IdempotentResult<T>> {
  if (!params.idempotencyKey) {
    const body = await work();
    return { status: params.successStatus, body, replayed: false };
  }

  const requestHash = await sha256Hex(JSON.stringify(params.payload ?? null));

  const existing = await tx.db
    .select()
    .from(idempotencyKeys)
    .where(
      and(
        eq(idempotencyKeys.organizationId, tx.organizationId),
        eq(idempotencyKeys.actorUserId, tx.userId),
        eq(idempotencyKeys.requestMethod, params.method),
        eq(idempotencyKeys.requestPath, params.path),
        eq(idempotencyKeys.idempotencyKey, params.idempotencyKey),
      ),
    )
    .limit(1);

  if (existing[0]) {
    if (existing[0].requestHash !== requestHash) {
      throw new IdempotencyConflictError();
    }
    return {
      status: existing[0].responseStatus,
      body: existing[0].responseBody as T,
      replayed: true,
    };
  }

  const body = await work();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  await tx.db.insert(idempotencyKeys).values({
    id: generateUuidV7(),
    organizationId: tx.organizationId,
    actorUserId: tx.userId,
    idempotencyKey: params.idempotencyKey,
    requestMethod: params.method,
    requestPath: params.path,
    requestHash,
    responseStatus: params.successStatus,
    responseBody: body,
    expiresAt,
  });

  return {
    status: params.successStatus,
    body,
    replayed: false,
  };
}

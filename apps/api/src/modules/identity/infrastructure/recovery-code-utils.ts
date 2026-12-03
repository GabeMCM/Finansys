import { and, eq, isNull } from "drizzle-orm";
import type { DrizzleTx } from "../../../shared/application/unit-of-work.ts";
import { generateUuidV7 } from "../../../shared/domain/entity-id.ts";
import { hashOpaqueToken } from "./refresh-token-utils.ts";
import { userRecoveryCodes } from "./schema.ts";

// 32 unambiguous Base32 characters (excludes 0, O, 1, I, L)
const SAFE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const CODE_LENGTH = 12; // 12 * 5 bits = 60 bits entropy -> XXXX-XXXX-XXXX
const TEMP_PASS_LENGTH = 16; // 16 * 5 bits = 80 bits entropy

function randomSafeChars(length: number): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < length; i++) {
    // 256 is an exact multiple of 32 (8 * 32 = 256), so % 32 has zero modulo bias
    out += SAFE_ALPHABET[bytes[i] % 32];
  }
  return out;
}

export function generateFormattedRecoveryCode(): string {
  const raw = randomSafeChars(CODE_LENGTH);
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

export function generateTemporaryPassword(): string {
  return randomSafeChars(TEMP_PASS_LENGTH);
}

export function normalizeRecoveryCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export async function hashRecoveryCode(
  userId: string,
  rawOrNormalizedCode: string,
): Promise<string> {
  const normalized = normalizeRecoveryCode(rawOrNormalizedCode);
  return await hashOpaqueToken(`${userId}:${normalized}`);
}

/**
 * Revokes any active unused recovery codes for `userId` and generates a new
 * batch of 6 single-use codes (`XXXX-XXXX-XXXX`).
 * Caller MUST ensure `app.current_user_id` is set to `userId` for RLS.
 */
export async function issueRecoveryCodesBatchInTx(
  db: DrizzleTx,
  userId: string,
  now: Date,
  count = 6,
): Promise<{
  batchId: string;
  recoveryCodes: string[];
  generatedAt: Date;
}> {
  await db
    .update(userRecoveryCodes)
    .set({ revokedAt: now })
    .where(
      and(
        eq(userRecoveryCodes.userId, userId),
        isNull(userRecoveryCodes.usedAt),
        isNull(userRecoveryCodes.revokedAt),
      ),
    );

  const batchId = generateUuidV7();
  const seen = new Set<string>();
  const recoveryCodes: string[] = [];
  const rows: Array<{
    id: string;
    userId: string;
    batchId: string;
    codeHash: string;
    createdAt: Date;
  }> = [];

  while (recoveryCodes.length < count) {
    const code = generateFormattedRecoveryCode();
    const norm = normalizeRecoveryCode(code);
    if (seen.has(norm)) continue;
    seen.add(norm);

    const codeHash = await hashRecoveryCode(userId, norm);
    recoveryCodes.push(code);
    rows.push({
      id: generateUuidV7(),
      userId,
      batchId,
      codeHash,
      createdAt: now,
    });
  }

  await db.insert(userRecoveryCodes).values(rows);

  return { batchId, recoveryCodes, generatedAt: now };
}

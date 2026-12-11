import type { FinancialEntryDto } from "@finance/contracts";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import type { TenantTransaction } from "../../../shared/application/unit-of-work.ts";
import { type financialEntries, ledgerMovements } from "./schema.ts";

export interface EntrySettledAccountsInfo {
  readonly lastSettledAccountId: string | null;
  readonly settledAccountIds: string[];
}

/**
 * Loads active (non-reversed) `ENTRY_SETTLEMENT` account IDs per entry ID
 * in a single batch query (zero N+1), ordered by most recent movement first.
 */
export async function loadSettledAccountsByEntryIdsInTx(
  tx: TenantTransaction,
  rows: ReadonlyArray<
    Pick<
      typeof financialEntries.$inferSelect,
      "id" | "settledAmountMinor" | "lastSettlementDate"
    >
  >,
): Promise<Map<string, EntrySettledAccountsInfo>> {
  const targetIds = rows
    .filter((r) => r.settledAmountMinor > 0n || r.lastSettlementDate !== null)
    .map((r) => r.id);

  const result = new Map<string, EntrySettledAccountsInfo>();
  if (targetIds.length === 0) return result;

  const movs = await tx.db
    .select({
      financialEntryId: ledgerMovements.financialEntryId,
      accountId: ledgerMovements.accountId,
    })
    .from(ledgerMovements)
    .where(
      and(
        eq(ledgerMovements.organizationId, tx.organizationId),
        inArray(ledgerMovements.financialEntryId, targetIds),
        eq(ledgerMovements.movementType, "ENTRY_SETTLEMENT"),
        isNull(ledgerMovements.reversedByMovementId),
      ),
    )
    .orderBy(
      desc(ledgerMovements.movementDate),
      desc(ledgerMovements.createdAt),
      desc(ledgerMovements.id),
    );

  for (const m of movs) {
    if (!m.financialEntryId) continue;
    let info = result.get(m.financialEntryId);
    if (!info) {
      info = {
        lastSettledAccountId: m.accountId,
        settledAccountIds: [m.accountId],
      };
      result.set(m.financialEntryId, info);
    } else if (!info.settledAccountIds.includes(m.accountId)) {
      info.settledAccountIds.push(m.accountId);
    }
  }

  return result;
}

export function applySettledAccountsToEntryDtos(
  dtos: readonly FinancialEntryDto[],
  settledMap: ReadonlyMap<string, EntrySettledAccountsInfo>,
): FinancialEntryDto[] {
  return dtos.map((dto) => {
    const info = settledMap.get(dto.id);
    return {
      ...dto,
      lastSettledAccountId: info?.lastSettledAccountId ?? null,
      settledAccountIds: info?.settledAccountIds ?? [],
    };
  });
}

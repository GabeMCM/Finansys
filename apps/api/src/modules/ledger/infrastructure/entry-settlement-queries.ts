import type { FinancialEntryDto } from "@finance/contracts";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import type { TenantTransaction } from "../../../shared/application/unit-of-work.ts";
import {
  loadCategoryNamesByIdsInTx,
  loadPaymentMethodNamesByIdsInTx,
} from "../application/payment-method-helper.ts";
import { type financialEntries, ledgerMovements } from "./schema.ts";

export interface EntrySettledAccountsInfo {
  readonly lastSettledAccountId: string | null;
  readonly settledAccountIds: string[];
  readonly lastSettledPaymentMethodId: string | null;
}

/**
 * Loads active (non-reversed) `ENTRY_SETTLEMENT` account & payment method IDs per entry ID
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
      paymentMethodId: ledgerMovements.paymentMethodId,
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
        lastSettledPaymentMethodId: m.paymentMethodId ?? null,
      };
      result.set(m.financialEntryId, info);
    } else {
      if (!info.settledAccountIds.includes(m.accountId)) {
        info.settledAccountIds.push(m.accountId);
      }
      if (!info.lastSettledPaymentMethodId && m.paymentMethodId) {
        info = {
          ...info,
          lastSettledPaymentMethodId: m.paymentMethodId,
        };
        result.set(m.financialEntryId, info);
      }
    }
  }

  return result;
}

export async function applySettledAccountsToEntryDtosInTx(
  tx: TenantTransaction,
  dtos: readonly FinancialEntryDto[],
  settledMap: ReadonlyMap<string, EntrySettledAccountsInfo>,
): Promise<FinancialEntryDto[]> {
  if (dtos.length === 0) return [];

  const pmIds: Array<string | null | undefined> = [];
  const catIds: Array<string | null | undefined> = [];
  for (const dto of dtos) {
    const info = settledMap.get(dto.id);
    pmIds.push(dto.expectedPaymentMethodId, info?.lastSettledPaymentMethodId);
    catIds.push(dto.categoryId, dto.subcategoryId);
  }

  const [pmNames, catNames] = await Promise.all([
    loadPaymentMethodNamesByIdsInTx(tx, pmIds),
    loadCategoryNamesByIdsInTx(tx, catIds),
  ]);

  return dtos.map((dto) => {
    const info = settledMap.get(dto.id);
    const expectedPmId = dto.expectedPaymentMethodId ?? null;
    const settledPmId = info?.lastSettledPaymentMethodId ?? null;
    const effectivePmId = settledPmId ?? expectedPmId;
    const effectivePmName = effectivePmId
      ? (pmNames.get(effectivePmId) ?? null)
      : null;

    return {
      ...dto,
      categoryName: catNames.get(dto.categoryId) ?? null,
      subcategoryName: dto.subcategoryId
        ? (catNames.get(dto.subcategoryId) ?? null)
        : null,
      expectedPaymentMethodId: expectedPmId,
      expectedPaymentMethodName: expectedPmId
        ? (pmNames.get(expectedPmId) ?? null)
        : null,
      lastSettledAccountId: info?.lastSettledAccountId ?? null,
      settledAccountIds: info?.settledAccountIds ?? [],
      lastSettledPaymentMethodId: settledPmId,
      lastSettledPaymentMethodName: settledPmId
        ? (pmNames.get(settledPmId) ?? null)
        : null,
      paymentMethodId: effectivePmId,
      paymentMethodName: effectivePmName,
    };
  });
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
      lastSettledPaymentMethodId: info?.lastSettledPaymentMethodId ?? null,
    };
  });
}

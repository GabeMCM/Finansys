import type { FinancialEntryDto } from "@finance/contracts";
import { convertMoney, ExchangeRate, Money } from "@finance/money";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import type { TenantTransaction } from "../../../shared/application/unit-of-work.ts";
import { users } from "../../identity/infrastructure/schema.ts";
import { reserveMovements } from "../../reserves/infrastructure/schema.ts";
import {
  loadCategoryNamesByIdsInTx,
  loadPaymentMethodNamesByIdsInTx,
} from "../application/payment-method-helper.ts";
import { type financialEntries, ledgerMovements } from "./schema.ts";

export interface EntrySettledAccountsInfo {
  readonly lastSettledAccountId: string | null;
  readonly settledAccountIds: string[];
  readonly lastSettledPaymentMethodId: string | null;
  readonly activeSettlementCount: number;
  readonly latestSettlementMovementId: string | null;
  readonly latestSettlementAmountMinor: number | null;
  readonly latestSettlementCurrencyCode: string | null;
  readonly latestSettlementEntryCurrencyMinor: number | null;
}

/**
 * Loads active (non-reversed) `ENTRY_SETTLEMENT` metadata per entry ID
 * in a single batch query (zero N+1), ordered by most recent movement first.
 */
export async function loadSettledAccountsByEntryIdsInTx(
  tx: TenantTransaction,
  rows: ReadonlyArray<
    Pick<
      typeof financialEntries.$inferSelect,
      "id" | "currencyCode" | "settledAmountMinor" | "lastSettlementDate"
    >
  >,
): Promise<Map<string, EntrySettledAccountsInfo>> {
  const targetRows = rows.filter(
    (r) => r.settledAmountMinor > 0n || r.lastSettlementDate !== null,
  );
  const targetIds = targetRows.map((r) => r.id);

  const result = new Map<string, EntrySettledAccountsInfo>();
  if (targetIds.length === 0) return result;

  const entryCurrencyById = new Map(
    targetRows.map((r) => [r.id, r.currencyCode.trim()]),
  );

  const movs = await tx.db
    .select({
      id: ledgerMovements.id,
      financialEntryId: ledgerMovements.financialEntryId,
      accountId: ledgerMovements.accountId,
      paymentMethodId: ledgerMovements.paymentMethodId,
      amountMinor: ledgerMovements.amountMinor,
      currencyCode: ledgerMovements.currencyCode,
      appliedExchangeRate: ledgerMovements.appliedExchangeRate,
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
      const remCurrency = m.currencyCode.trim();
      const entryCurrency = entryCurrencyById.get(m.financialEntryId) ??
        remCurrency;
      let entryCurrencyMinor = Number(m.amountMinor);
      if (remCurrency !== entryCurrency) {
        const converted = convertMoney(
          Money.fromMinor(m.amountMinor, remCurrency),
          entryCurrency,
          ExchangeRate.of(entryCurrency, remCurrency, m.appliedExchangeRate),
        );
        entryCurrencyMinor = Number(converted.amountMinor);
      }

      info = {
        lastSettledAccountId: m.accountId,
        settledAccountIds: [m.accountId],
        lastSettledPaymentMethodId: m.paymentMethodId ?? null,
        activeSettlementCount: 1,
        latestSettlementMovementId: m.id,
        latestSettlementAmountMinor: Number(m.amountMinor),
        latestSettlementCurrencyCode: remCurrency,
        latestSettlementEntryCurrencyMinor: entryCurrencyMinor,
      };
      result.set(m.financialEntryId, info);
    } else {
      if (!info.settledAccountIds.includes(m.accountId)) {
        info.settledAccountIds.push(m.accountId);
      }
      const nextPmId = !info.lastSettledPaymentMethodId && m.paymentMethodId
        ? m.paymentMethodId
        : info.lastSettledPaymentMethodId;
      info = {
        ...info,
        lastSettledPaymentMethodId: nextPmId,
        activeSettlementCount: info.activeSettlementCount + 1,
      };
      result.set(m.financialEntryId, info);
    }
  }

  return result;
}

/**
 * Loads entry IDs that currently have at least one active (non-reversed)
 * linked movement in `reserve_movements` in a single batch query.
 */
export async function loadActiveLinkedReserveEntryIdsInTx(
  tx: TenantTransaction,
  entryIds: readonly string[],
): Promise<Set<string>> {
  if (entryIds.length === 0) return new Set();

  const rows = await tx.db
    .selectDistinct({ linkedEntryId: reserveMovements.linkedEntryId })
    .from(reserveMovements)
    .where(
      and(
        eq(reserveMovements.organizationId, tx.organizationId),
        inArray(reserveMovements.linkedEntryId, [...entryIds]),
        isNull(reserveMovements.reversedByMovementId),
      ),
    );

  const set = new Set<string>();
  for (const row of rows) {
    if (row.linkedEntryId) set.add(row.linkedEntryId);
  }
  return set;
}

export async function applySettledAccountsToEntryDtosInTx(
  tx: TenantTransaction,
  dtos: readonly FinancialEntryDto[],
  settledMap: ReadonlyMap<string, EntrySettledAccountsInfo>,
): Promise<FinancialEntryDto[]> {
  if (dtos.length === 0) return [];

  const pmIds: Array<string | null | undefined> = [];
  const catIds: Array<string | null | undefined> = [];
  const ignoredUserIdSet = new Set<string>();
  const reserveCandidateIds: string[] = [];

  for (const dto of dtos) {
    const info = settledMap.get(dto.id);
    pmIds.push(dto.expectedPaymentMethodId, info?.lastSettledPaymentMethodId);
    catIds.push(dto.categoryId, dto.subcategoryId);
    if (dto.ignoredByUserId) {
      ignoredUserIdSet.add(dto.ignoredByUserId);
    }
    if (dto.settledAmountMinor > 0 || dto.lastSettlementDate !== null) {
      reserveCandidateIds.push(dto.id);
    }
  }

  const ignoredUserIds = Array.from(ignoredUserIdSet);
  const [pmNames, catNames, userRows, linkedReserveEntryIds] = await Promise
    .all([
      loadPaymentMethodNamesByIdsInTx(tx, pmIds),
      loadCategoryNamesByIdsInTx(tx, catIds),
      ignoredUserIds.length > 0
        ? tx.db
          .select({ id: users.id, fullName: users.fullName })
          .from(users)
          .where(inArray(users.id, ignoredUserIds))
        : Promise.resolve([]),
      loadActiveLinkedReserveEntryIdsInTx(tx, reserveCandidateIds),
    ]);
  const userNames = new Map(userRows.map((u) => [u.id, u.fullName]));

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
      activeSettlementCount: info?.activeSettlementCount ?? 0,
      latestSettlementMovementId: info?.latestSettlementMovementId ?? null,
      latestSettlementAmountMinor: info?.latestSettlementAmountMinor ?? null,
      latestSettlementCurrencyCode: info?.latestSettlementCurrencyCode ?? null,
      latestSettlementEntryCurrencyMinor:
        info?.latestSettlementEntryCurrencyMinor ?? null,
      hasLinkedReserveMovement: linkedReserveEntryIds.has(dto.id),
      paymentMethodId: effectivePmId,
      paymentMethodName: effectivePmName,
      ignoredByUserName: dto.ignoredByUserId
        ? (userNames.get(dto.ignoredByUserId) ?? dto.ignoredByUserName ?? null)
        : null,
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
      activeSettlementCount: info?.activeSettlementCount ?? 0,
      latestSettlementMovementId: info?.latestSettlementMovementId ?? null,
      latestSettlementAmountMinor: info?.latestSettlementAmountMinor ?? null,
      latestSettlementCurrencyCode: info?.latestSettlementCurrencyCode ?? null,
      latestSettlementEntryCurrencyMinor:
        info?.latestSettlementEntryCurrencyMinor ?? null,
    };
  });
}

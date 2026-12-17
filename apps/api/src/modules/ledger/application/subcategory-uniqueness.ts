import { CivilDate, CurrencyRegistry, daysInMonth } from "@finance/money";
import { and, asc, eq, gte, inArray, lte, ne, sql } from "drizzle-orm";
import type { TenantTransaction } from "../../../shared/application/unit-of-work.ts";
import { DomainInvariantError } from "../../../shared/domain/errors.ts";
import { categories } from "../../organization/infrastructure/schema.ts";
import { financialEntries } from "../infrastructure/schema.ts";

export interface SubcategoryMonthlySlotParams {
  contextId: string;
  entryKind: "INCOME" | "EXPENSE";
  subcategoryId: string | null | undefined;
  competenceMonth: string; // YYYY-MM
  excludeEntryId?: string;
  subcategoryName?: string;
}

export function monthBoundsFromYearMonth(yearMonth: string): {
  monthStart: string;
  monthEnd: string;
} {
  const year = Number(yearMonth.slice(0, 4));
  const month = Number(yearMonth.slice(5, 7));
  const monthStart = CivilDate.fromParts(year, month, 1).toString();
  const monthEnd = CivilDate.fromParts(
    year,
    month,
    daysInMonth(year, month),
  ).toString();
  return { monthStart, monthEnd };
}

export function formatPtBrMonthLabel(yearMonth: string): string {
  return `${yearMonth.slice(5, 7)}/${yearMonth.slice(0, 4)}`;
}

function formatPtBrAmount(minor: bigint, currencyCode: string): string {
  const meta = CurrencyRegistry.get(currencyCode.trim());
  const divisor = 10 ** meta.minorUnits;
  const numeric = Number(minor) / divisor;
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: meta.code,
    minimumFractionDigits: meta.minorUnits,
    maximumFractionDigits: meta.minorUnits,
  }).format(numeric);
}

function humanStatusLabel(
  status: string,
  entryKind: "INCOME" | "EXPENSE",
): string {
  switch (status) {
    case "SETTLED":
      return entryKind === "INCOME" ? "Recebido" : "Quitado";
    case "PARTIALLY_SETTLED":
      return entryKind === "INCOME"
        ? "Parcialmente recebido"
        : "Parcialmente pago";
    case "PLANNED":
      return "Previsto";
    default:
      return "Pendente";
  }
}

export function isSubMonthlyRecurrenceFrequency(
  frequency: string,
  customIntervalUnit?: string | null,
  customIntervalValue?: number | null,
): boolean {
  if (
    frequency === "DAILY" ||
    frequency === "WEEKLY" ||
    frequency === "BIWEEKLY_14D" ||
    frequency === "SEMI_MONTHLY"
  ) {
    return true;
  }
  if (frequency === "CUSTOM") {
    const unit = customIntervalUnit ?? "MONTH";
    const val = customIntervalValue ?? 1;
    if (unit === "DAY" && val < 28) return true;
    if (unit === "WEEK" && val < 4) return true;
  }
  return false;
}

export async function acquireSubcategoryMonthLockInTx(
  tx: TenantTransaction,
  params: {
    contextId: string;
    entryKind: "INCOME" | "EXPENSE";
    subcategoryId: string;
    competenceMonth: string;
  },
): Promise<void> {
  const primaryKey =
    `subcat_month:${tx.organizationId}:${params.contextId}:${params.entryKind}:${params.subcategoryId}:${params.competenceMonth}`;
  const secondaryKey = `${params.subcategoryId}:${params.competenceMonth}`;
  await tx.db.execute(sql`
    SELECT pg_advisory_xact_lock(
      hashtext(${primaryKey}),
      hashtext(${secondaryKey})
    )
  `);
}

export async function loadSubcategoryMultipleAllowedInTx(
  tx: TenantTransaction,
  subcategoryId: string | null | undefined,
): Promise<boolean> {
  if (!subcategoryId) return true;
  const rows = await tx.db
    .select({
      parentId: categories.parentId,
      allowMultipleMonthlyEntries: categories.allowMultipleMonthlyEntries,
    })
    .from(categories)
    .where(
      and(
        eq(categories.id, subcategoryId),
        eq(categories.organizationId, tx.organizationId),
      ),
    )
    .limit(1);
  const row = rows[0];
  if (!row) return false;
  return row.parentId === null ? true : row.allowMultipleMonthlyEntries;
}

export async function loadSubcategoryMultipleAllowedMapInTx(
  tx: TenantTransaction,
  subcategoryIds: readonly (string | null | undefined)[],
): Promise<Map<string, boolean>> {
  const distinct = [
    ...new Set(subcategoryIds.filter((id): id is string => Boolean(id))),
  ];
  const map = new Map<string, boolean>();
  if (distinct.length === 0) return map;

  const rows = await tx.db
    .select({
      id: categories.id,
      parentId: categories.parentId,
      allowMultipleMonthlyEntries: categories.allowMultipleMonthlyEntries,
    })
    .from(categories)
    .where(
      and(
        eq(categories.organizationId, tx.organizationId),
        inArray(categories.id, distinct),
      ),
    );
  for (const row of rows) {
    map.set(
      row.id,
      row.parentId === null ? true : row.allowMultipleMonthlyEntries,
    );
  }
  return map;
}

export async function findSubcategoryMonthConflictInTx(
  tx: TenantTransaction,
  params: {
    contextId: string;
    entryKind: "INCOME" | "EXPENSE";
    subcategoryId: string;
    competenceMonth: string;
    excludeEntryId?: string;
    lockRows?: boolean;
  },
): Promise<(typeof financialEntries.$inferSelect) | null> {
  const allowMultiple = await loadSubcategoryMultipleAllowedInTx(
    tx,
    params.subcategoryId,
  );
  if (allowMultiple) {
    return null;
  }

  await acquireSubcategoryMonthLockInTx(tx, {
    contextId: params.contextId,
    entryKind: params.entryKind,
    subcategoryId: params.subcategoryId,
    competenceMonth: params.competenceMonth,
  });

  const { monthStart, monthEnd } = monthBoundsFromYearMonth(
    params.competenceMonth,
  );
  const conditions = [
    eq(financialEntries.organizationId, tx.organizationId),
    eq(financialEntries.contextId, params.contextId),
    eq(financialEntries.entryKind, params.entryKind),
    eq(financialEntries.subcategoryId, params.subcategoryId),
    gte(financialEntries.competenceDate, monthStart),
    lte(financialEntries.competenceDate, monthEnd),
    ne(financialEntries.status, "CANCELLED"),
  ];
  if (params.excludeEntryId) {
    conditions.push(ne(financialEntries.id, params.excludeEntryId));
  }

  const baseQuery = tx.db
    .select()
    .from(financialEntries)
    .where(and(...conditions))
    .orderBy(asc(financialEntries.createdAt));

  const rows = params.lockRows === false
    ? await baseQuery.limit(1)
    : await baseQuery.for("update").limit(1);

  return rows[0] ?? null;
}

export async function assertSubcategoryMonthlySlotAvailableInTx(
  tx: TenantTransaction,
  params: SubcategoryMonthlySlotParams,
): Promise<void> {
  if (!params.subcategoryId) return;

  const conflict = await findSubcategoryMonthConflictInTx(tx, {
    contextId: params.contextId,
    entryKind: params.entryKind,
    subcategoryId: params.subcategoryId,
    competenceMonth: params.competenceMonth,
    excludeEntryId: params.excludeEntryId,
    lockRows: true,
  });

  if (!conflict) return;

  let subName = params.subcategoryName?.trim() ?? "";
  if (!subName) {
    const [subRow] = await tx.db
      .select({ name: categories.name })
      .from(categories)
      .where(
        and(
          eq(categories.id, params.subcategoryId),
          eq(categories.organizationId, tx.organizationId),
        ),
      )
      .limit(1);
    subName = subRow?.name ?? "Subcategoria";
  }

  const amountMinor = conflict.settledAmountMinor > 0n
    ? conflict.settledAmountMinor
    : conflict.plannedAmountMinor;
  const amountLabel = formatPtBrAmount(amountMinor, conflict.currencyCode);
  const statusLabel = humanStatusLabel(conflict.status, params.entryKind);
  const monthLabel = formatPtBrMonthLabel(params.competenceMonth);

  throw new DomainInvariantError(
    `A subcategoria "${subName}" já possui um lançamento ativo em ${monthLabel} (${statusLabel} · ${amountLabel}). Você pode dar baixa/editar o lançamento existente ou lançar na categoria raiz Geral.`,
    "SUBCATEGORY_MONTHLY_ENTRY_EXISTS",
    [
      {
        field: "subcategoryId",
        code: "SUBCATEGORY_MONTHLY_ENTRY_EXISTS",
        reason: "Subcategoria já possui lançamento ativo neste mês.",
      },
    ],
  );
}

export async function assertSubcategoryMonthlySlotsAvailableBatchInTx(
  tx: TenantTransaction,
  slots: readonly SubcategoryMonthlySlotParams[],
): Promise<void> {
  const allowMap = await loadSubcategoryMultipleAllowedMapInTx(
    tx,
    slots.map((s) => s.subcategoryId),
  );
  const deduped = new Map<string, SubcategoryMonthlySlotParams>();
  for (const slot of slots) {
    if (!slot.subcategoryId) continue;
    if (allowMap.get(slot.subcategoryId) === true) continue;
    const key =
      `${slot.contextId}:${slot.entryKind}:${slot.subcategoryId}:${slot.competenceMonth}:${
        slot.excludeEntryId ?? ""
      }`;
    if (!deduped.has(key)) {
      deduped.set(key, slot);
    }
  }
  const ordered = [...deduped.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, slot]) => slot);

  for (const slot of ordered) {
    await assertSubcategoryMonthlySlotAvailableInTx(tx, slot);
  }
}

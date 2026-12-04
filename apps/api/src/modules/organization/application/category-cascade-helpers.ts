import type { CategoryMutationCountsDto } from "@finance/contracts";
import { and, eq, inArray, isNull, not, sql } from "drizzle-orm";
import type { TenantTransaction } from "../../../shared/application/unit-of-work.ts";
import {
  creditCardInvoiceItems,
  creditCardPurchases,
} from "../../credit/infrastructure/schema.ts";
import { financialEntries } from "../../ledger/infrastructure/schema.ts";
import {
  annualBudgetItems,
  annualCycles,
  financialCommitments,
  recurrenceRules,
  whatIfAdjustments,
  whatIfSimulations,
} from "../../planning/infrastructure/schema.ts";

export interface ClosedCycleContextInfo {
  readonly closedCycleIds: string[];
  readonly closedCycleYears: number[];
  readonly cycleYearById: Map<string, number>;
}

export async function loadClosedCycleContextInfoInTx(
  tx: TenantTransaction,
  contextId: string,
): Promise<ClosedCycleContextInfo> {
  const rows = await tx.db
    .select({
      id: annualCycles.id,
      year: annualCycles.year,
    })
    .from(annualCycles)
    .where(
      and(
        eq(annualCycles.organizationId, tx.organizationId),
        eq(annualCycles.contextId, contextId),
        eq(annualCycles.status, "CLOSED"),
      ),
    );

  const cycleYearById = new Map<string, number>();
  for (const r of rows) {
    cycleYearById.set(r.id, r.year);
  }
  return {
    closedCycleIds: rows.map((r) => r.id),
    closedCycleYears: rows.map((r) => r.year),
    cycleYearById,
  };
}

export function emptyMutationCounts(): CategoryMutationCountsDto {
  return {
    entries: 0,
    recurrences: 0,
    commitments: 0,
    cardPurchases: 0,
    cardInvoiceItems: 0,
    budgets: 0,
    simulations: 0,
    indexedReferences: 0,
  };
}

export function addMutationCounts(
  a: CategoryMutationCountsDto,
  b: CategoryMutationCountsDto,
): CategoryMutationCountsDto {
  return {
    entries: a.entries + b.entries,
    recurrences: a.recurrences + b.recurrences,
    commitments: a.commitments + b.commitments,
    cardPurchases: a.cardPurchases + b.cardPurchases,
    cardInvoiceItems: a.cardInvoiceItems + b.cardInvoiceItems,
    budgets: a.budgets + b.budgets,
    simulations: a.simulations + b.simulations,
    indexedReferences: a.indexedReferences + b.indexedReferences,
  };
}

function isDateYearInClosed(
  isoDate: string,
  closedYears: ReadonlySet<number>,
): boolean {
  const y = Number(isoDate.slice(0, 4));
  return Number.isInteger(y) && closedYears.has(y);
}

/**
 * Propagates `(category_id, subcategory_id)` and `(index_base_category_id, index_base_subcategory_id)`
 * across all 6 referencing tables inside the same TenantTransaction after `categories.parent_id`
 * has already been updated.
 */
export async function cascadeReparentLinksInTx(params: {
  readonly tx: TenantTransaction;
  readonly contextId: string;
  readonly nodeId: string;
  readonly oldParentId: string | null;
  readonly newParentId: string | null;
  readonly closedInfo: ClosedCycleContextInfo;
  readonly now: Date;
}): Promise<{
  migratedCounts: CategoryMutationCountsDto;
  closedCycleLinksUpdatedCount: number;
  affectedIncomeMonths: string[];
}> {
  const { tx, contextId, nodeId, oldParentId, newParentId, closedInfo, now } =
    params;

  if (oldParentId === newParentId) {
    return {
      migratedCounts: emptyMutationCounts(),
      closedCycleLinksUpdatedCount: 0,
      affectedIncomeMonths: [],
    };
  }

  const destCategoryId = newParentId ?? nodeId;
  const destSubcategoryId = newParentId ? nodeId : null;

  const matchSub = oldParentId !== null;

  const entryWhere = matchSub
    ? and(
      eq(financialEntries.organizationId, tx.organizationId),
      eq(financialEntries.contextId, contextId),
      eq(financialEntries.subcategoryId, nodeId),
    )
    : and(
      eq(financialEntries.organizationId, tx.organizationId),
      eq(financialEntries.contextId, contextId),
      eq(financialEntries.categoryId, nodeId),
      isNull(financialEntries.subcategoryId),
    );

  const recWhere = matchSub
    ? and(
      eq(recurrenceRules.organizationId, tx.organizationId),
      eq(recurrenceRules.contextId, contextId),
      eq(recurrenceRules.subcategoryId, nodeId),
    )
    : and(
      eq(recurrenceRules.organizationId, tx.organizationId),
      eq(recurrenceRules.contextId, contextId),
      eq(recurrenceRules.categoryId, nodeId),
      isNull(recurrenceRules.subcategoryId),
    );

  const commWhere = matchSub
    ? and(
      eq(financialCommitments.organizationId, tx.organizationId),
      eq(financialCommitments.contextId, contextId),
      eq(financialCommitments.subcategoryId, nodeId),
    )
    : and(
      eq(financialCommitments.organizationId, tx.organizationId),
      eq(financialCommitments.contextId, contextId),
      eq(financialCommitments.categoryId, nodeId),
      isNull(financialCommitments.subcategoryId),
    );

  const ccPurchWhere = matchSub
    ? and(
      eq(creditCardPurchases.organizationId, tx.organizationId),
      eq(creditCardPurchases.contextId, contextId),
      eq(creditCardPurchases.subcategoryId, nodeId),
    )
    : and(
      eq(creditCardPurchases.organizationId, tx.organizationId),
      eq(creditCardPurchases.contextId, contextId),
      eq(creditCardPurchases.categoryId, nodeId),
      isNull(creditCardPurchases.subcategoryId),
    );

  const ccItemWhere = matchSub
    ? and(
      eq(creditCardInvoiceItems.organizationId, tx.organizationId),
      eq(creditCardInvoiceItems.contextId, contextId),
      eq(creditCardInvoiceItems.subcategoryId, nodeId),
    )
    : and(
      eq(creditCardInvoiceItems.organizationId, tx.organizationId),
      eq(creditCardInvoiceItems.contextId, contextId),
      eq(creditCardInvoiceItems.categoryId, nodeId),
      isNull(creditCardInvoiceItems.subcategoryId),
    );

  const budgetWhere = matchSub
    ? and(
      eq(annualBudgetItems.organizationId, tx.organizationId),
      eq(annualBudgetItems.contextId, contextId),
      eq(annualBudgetItems.subcategoryId, nodeId),
    )
    : and(
      eq(annualBudgetItems.organizationId, tx.organizationId),
      eq(annualBudgetItems.contextId, contextId),
      eq(annualBudgetItems.categoryId, nodeId),
      isNull(annualBudgetItems.subcategoryId),
    );

  const idxEntryWhere = matchSub
    ? and(
      eq(financialEntries.organizationId, tx.organizationId),
      eq(financialEntries.contextId, contextId),
      eq(financialEntries.amountMode, "PERCENTAGE_OF_REVENUE"),
      eq(financialEntries.indexTargetType, "CATEGORY"),
      eq(financialEntries.indexBaseSubcategoryId, nodeId),
    )
    : and(
      eq(financialEntries.organizationId, tx.organizationId),
      eq(financialEntries.contextId, contextId),
      eq(financialEntries.amountMode, "PERCENTAGE_OF_REVENUE"),
      eq(financialEntries.indexTargetType, "CATEGORY"),
      eq(financialEntries.indexBaseCategoryId, nodeId),
      isNull(financialEntries.indexBaseSubcategoryId),
    );

  const idxRecWhere = matchSub
    ? and(
      eq(recurrenceRules.organizationId, tx.organizationId),
      eq(recurrenceRules.contextId, contextId),
      eq(recurrenceRules.amountMode, "PERCENTAGE_OF_REVENUE"),
      eq(recurrenceRules.indexTargetType, "CATEGORY"),
      eq(recurrenceRules.indexBaseSubcategoryId, nodeId),
    )
    : and(
      eq(recurrenceRules.organizationId, tx.organizationId),
      eq(recurrenceRules.contextId, contextId),
      eq(recurrenceRules.amountMode, "PERCENTAGE_OF_REVENUE"),
      eq(recurrenceRules.indexTargetType, "CATEGORY"),
      eq(recurrenceRules.indexBaseCategoryId, nodeId),
      isNull(recurrenceRules.indexBaseSubcategoryId),
    );

  const idxBudgetWhere = matchSub
    ? and(
      eq(annualBudgetItems.organizationId, tx.organizationId),
      eq(annualBudgetItems.contextId, contextId),
      eq(annualBudgetItems.amountMode, "PERCENTAGE_OF_REVENUE"),
      eq(annualBudgetItems.indexTargetType, "CATEGORY"),
      eq(annualBudgetItems.indexBaseSubcategoryId, nodeId),
    )
    : and(
      eq(annualBudgetItems.organizationId, tx.organizationId),
      eq(annualBudgetItems.contextId, contextId),
      eq(annualBudgetItems.amountMode, "PERCENTAGE_OF_REVENUE"),
      eq(annualBudgetItems.indexTargetType, "CATEGORY"),
      eq(annualBudgetItems.indexBaseCategoryId, nodeId),
      isNull(annualBudgetItems.indexBaseSubcategoryId),
    );

  const [
    updatedEntries,
    updatedRecs,
    updatedComms,
    updatedCcPurch,
    updatedCcItems,
    updatedBudgets,
    updatedIdxEntries,
    updatedIdxRecs,
    updatedIdxBudgets,
  ] = await Promise.all([
    tx.db
      .update(financialEntries)
      .set({
        categoryId: destCategoryId,
        subcategoryId: destSubcategoryId,
        updatedAt: now,
      })
      .where(entryWhere)
      .returning({
        id: financialEntries.id,
        annualCycleId: financialEntries.annualCycleId,
        competenceDate: financialEntries.competenceDate,
        entryKind: financialEntries.entryKind,
      }),

    tx.db
      .update(recurrenceRules)
      .set({
        categoryId: destCategoryId,
        subcategoryId: destSubcategoryId,
        updatedAt: now,
      })
      .where(recWhere)
      .returning({ id: recurrenceRules.id }),

    tx.db
      .update(financialCommitments)
      .set({
        categoryId: destCategoryId,
        subcategoryId: destSubcategoryId,
        updatedAt: now,
      })
      .where(commWhere)
      .returning({ id: financialCommitments.id }),

    tx.db
      .update(creditCardPurchases)
      .set({
        categoryId: destCategoryId,
        subcategoryId: destSubcategoryId,
        updatedAt: now,
      })
      .where(ccPurchWhere)
      .returning({
        id: creditCardPurchases.id,
        purchaseDate: creditCardPurchases.purchaseDate,
      }),

    tx.db
      .update(creditCardInvoiceItems)
      .set({
        categoryId: destCategoryId,
        subcategoryId: destSubcategoryId,
        updatedAt: now,
      })
      .where(ccItemWhere)
      .returning({
        id: creditCardInvoiceItems.id,
        occurredDate: creditCardInvoiceItems.occurredDate,
      }),

    tx.db
      .update(annualBudgetItems)
      .set({
        categoryId: destCategoryId,
        subcategoryId: destSubcategoryId,
        updatedAt: now,
      })
      .where(budgetWhere)
      .returning({
        id: annualBudgetItems.id,
        annualCycleId: annualBudgetItems.annualCycleId,
      }),

    tx.db
      .update(financialEntries)
      .set({
        indexBaseCategoryId: destCategoryId,
        indexBaseSubcategoryId: destSubcategoryId,
        updatedAt: now,
      })
      .where(idxEntryWhere)
      .returning({
        id: financialEntries.id,
        annualCycleId: financialEntries.annualCycleId,
        competenceDate: financialEntries.competenceDate,
      }),

    tx.db
      .update(recurrenceRules)
      .set({
        indexBaseCategoryId: destCategoryId,
        indexBaseSubcategoryId: destSubcategoryId,
        updatedAt: now,
      })
      .where(idxRecWhere)
      .returning({ id: recurrenceRules.id }),

    tx.db
      .update(annualBudgetItems)
      .set({
        indexBaseCategoryId: destCategoryId,
        indexBaseSubcategoryId: destSubcategoryId,
        updatedAt: now,
      })
      .where(idxBudgetWhere)
      .returning({
        id: annualBudgetItems.id,
        annualCycleId: annualBudgetItems.annualCycleId,
      }),
  ]);

  const closedIdSet = new Set(closedInfo.closedCycleIds);
  const closedYearSet = new Set(closedInfo.closedCycleYears);
  let closedCount = 0;

  const affectedIncomeMonthsSet = new Set<string>();
  for (const e of updatedEntries) {
    if (e.entryKind === "INCOME") {
      affectedIncomeMonthsSet.add(e.competenceDate.slice(0, 7));
    }
    if (
      (e.annualCycleId && closedIdSet.has(e.annualCycleId)) ||
      isDateYearInClosed(e.competenceDate, closedYearSet)
    ) {
      closedCount++;
    }
  }
  for (const p of updatedCcPurch) {
    if (isDateYearInClosed(p.purchaseDate, closedYearSet)) closedCount++;
  }
  for (const ci of updatedCcItems) {
    if (isDateYearInClosed(ci.occurredDate, closedYearSet)) closedCount++;
  }
  for (const b of updatedBudgets) {
    if (closedIdSet.has(b.annualCycleId)) closedCount++;
  }
  for (const e of updatedIdxEntries) {
    if (
      (e.annualCycleId && closedIdSet.has(e.annualCycleId)) ||
      isDateYearInClosed(e.competenceDate, closedYearSet)
    ) {
      closedCount++;
    }
  }
  for (const b of updatedIdxBudgets) {
    if (closedIdSet.has(b.annualCycleId)) closedCount++;
  }

  return {
    migratedCounts: {
      entries: updatedEntries.length,
      recurrences: updatedRecs.length,
      commitments: updatedComms.length,
      cardPurchases: updatedCcPurch.length,
      cardInvoiceItems: updatedCcItems.length,
      budgets: updatedBudgets.length,
      simulations: 0,
      indexedReferences: updatedIdxEntries.length +
        updatedIdxRecs.length +
        updatedIdxBudgets.length,
    },
    closedCycleLinksUpdatedCount: closedCount,
    affectedIncomeMonths: [...affectedIncomeMonthsSet].sort(),
  };
}

export interface SourceClosedLinksInspection {
  readonly closedLinksCount: number;
  readonly impactedClosedYears: number[];
}

export async function inspectSourceClosedCycleLinksInTx(params: {
  readonly tx: TenantTransaction;
  readonly contextId: string;
  readonly sourceId: string;
  readonly sourceIsSubcategory: boolean;
  readonly closedInfo: ClosedCycleContextInfo;
}): Promise<SourceClosedLinksInspection> {
  const { tx, contextId, sourceId, sourceIsSubcategory, closedInfo } = params;
  if (closedInfo.closedCycleIds.length === 0) {
    return { closedLinksCount: 0, impactedClosedYears: [] };
  }

  const closedYearSet = new Set(closedInfo.closedCycleYears);
  const closedSimRows = await tx.db
    .select({
      id: whatIfSimulations.id,
      baseAnnualCycleId: whatIfSimulations.baseAnnualCycleId,
    })
    .from(whatIfSimulations)
    .where(
      and(
        eq(whatIfSimulations.organizationId, tx.organizationId),
        eq(whatIfSimulations.contextId, contextId),
        inArray(whatIfSimulations.baseAnnualCycleId, closedInfo.closedCycleIds),
      ),
    );
  const closedSimIds = closedSimRows.map((s) => s.id);
  const closedSimYearById = new Map<string, number>();
  for (const s of closedSimRows) {
    const y = closedInfo.cycleYearById.get(s.baseAnnualCycleId);
    if (y !== undefined) closedSimYearById.set(s.id, y);
  }

  const entryMatch = sourceIsSubcategory
    ? eq(financialEntries.subcategoryId, sourceId)
    : and(
      eq(financialEntries.categoryId, sourceId),
      isNull(financialEntries.subcategoryId),
    );

  const ccPurchMatch = sourceIsSubcategory
    ? eq(creditCardPurchases.subcategoryId, sourceId)
    : and(
      eq(creditCardPurchases.categoryId, sourceId),
      isNull(creditCardPurchases.subcategoryId),
    );

  const ccItemMatch = sourceIsSubcategory
    ? eq(creditCardInvoiceItems.subcategoryId, sourceId)
    : and(
      eq(creditCardInvoiceItems.categoryId, sourceId),
      isNull(creditCardInvoiceItems.subcategoryId),
    );

  const budgetMatch = sourceIsSubcategory
    ? eq(annualBudgetItems.subcategoryId, sourceId)
    : and(
      eq(annualBudgetItems.categoryId, sourceId),
      isNull(annualBudgetItems.subcategoryId),
    );

  const idxEntryMatch = sourceIsSubcategory
    ? eq(financialEntries.indexBaseSubcategoryId, sourceId)
    : and(
      eq(financialEntries.indexBaseCategoryId, sourceId),
      isNull(financialEntries.indexBaseSubcategoryId),
    );

  const idxBudgetMatch = sourceIsSubcategory
    ? eq(annualBudgetItems.indexBaseSubcategoryId, sourceId)
    : and(
      eq(annualBudgetItems.indexBaseCategoryId, sourceId),
      isNull(annualBudgetItems.indexBaseSubcategoryId),
    );

  const [entries, ccPurch, ccItems, budgets, sims, idxEntries, idxBudgets] =
    await Promise.all([
      tx.db
        .select({
          annualCycleId: financialEntries.annualCycleId,
          competenceDate: financialEntries.competenceDate,
        })
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            eq(financialEntries.contextId, contextId),
            entryMatch,
          ),
        ),
      tx.db
        .select({ purchaseDate: creditCardPurchases.purchaseDate })
        .from(creditCardPurchases)
        .where(
          and(
            eq(creditCardPurchases.organizationId, tx.organizationId),
            eq(creditCardPurchases.contextId, contextId),
            ccPurchMatch,
          ),
        ),
      tx.db
        .select({ occurredDate: creditCardInvoiceItems.occurredDate })
        .from(creditCardInvoiceItems)
        .where(
          and(
            eq(creditCardInvoiceItems.organizationId, tx.organizationId),
            eq(creditCardInvoiceItems.contextId, contextId),
            ccItemMatch,
          ),
        ),
      tx.db
        .select({ annualCycleId: annualBudgetItems.annualCycleId })
        .from(annualBudgetItems)
        .where(
          and(
            eq(annualBudgetItems.organizationId, tx.organizationId),
            eq(annualBudgetItems.contextId, contextId),
            budgetMatch,
          ),
        ),
      closedSimIds.length > 0
        ? tx.db
          .select({ simulationId: whatIfAdjustments.simulationId })
          .from(whatIfAdjustments)
          .where(
            and(
              eq(whatIfAdjustments.organizationId, tx.organizationId),
              eq(whatIfAdjustments.contextId, contextId),
              eq(whatIfAdjustments.targetCategoryId, sourceId),
              inArray(whatIfAdjustments.simulationId, closedSimIds),
            ),
          )
        : Promise.resolve([]),
      tx.db
        .select({
          annualCycleId: financialEntries.annualCycleId,
          competenceDate: financialEntries.competenceDate,
        })
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            eq(financialEntries.contextId, contextId),
            eq(financialEntries.amountMode, "PERCENTAGE_OF_REVENUE"),
            eq(financialEntries.indexTargetType, "CATEGORY"),
            idxEntryMatch,
          ),
        ),
      tx.db
        .select({ annualCycleId: annualBudgetItems.annualCycleId })
        .from(annualBudgetItems)
        .where(
          and(
            eq(annualBudgetItems.organizationId, tx.organizationId),
            eq(annualBudgetItems.contextId, contextId),
            eq(annualBudgetItems.amountMode, "PERCENTAGE_OF_REVENUE"),
            eq(annualBudgetItems.indexTargetType, "CATEGORY"),
            idxBudgetMatch,
          ),
        ),
    ]);

  let closedLinksCount = 0;
  const yearsSet = new Set<number>();

  const checkEntry = (
    annualCycleId: string | null,
    competenceDate: string,
  ) => {
    const cycleYear = annualCycleId
      ? closedInfo.cycleYearById.get(annualCycleId)
      : undefined;
    const compYear = Number(competenceDate.slice(0, 4));
    if (cycleYear !== undefined) {
      closedLinksCount++;
      yearsSet.add(cycleYear);
    } else if (Number.isInteger(compYear) && closedYearSet.has(compYear)) {
      closedLinksCount++;
      yearsSet.add(compYear);
    }
  };

  for (const e of entries) checkEntry(e.annualCycleId, e.competenceDate);
  for (const p of ccPurch) {
    const y = Number(p.purchaseDate.slice(0, 4));
    if (Number.isInteger(y) && closedYearSet.has(y)) {
      closedLinksCount++;
      yearsSet.add(y);
    }
  }
  for (const ci of ccItems) {
    const y = Number(ci.occurredDate.slice(0, 4));
    if (Number.isInteger(y) && closedYearSet.has(y)) {
      closedLinksCount++;
      yearsSet.add(y);
    }
  }
  for (const b of budgets) {
    const y = closedInfo.cycleYearById.get(b.annualCycleId);
    if (y !== undefined) {
      closedLinksCount++;
      yearsSet.add(y);
    }
  }
  for (const s of sims) {
    const y = closedSimYearById.get(s.simulationId);
    if (y !== undefined) {
      closedLinksCount++;
      yearsSet.add(y);
    }
  }
  for (const e of idxEntries) checkEntry(e.annualCycleId, e.competenceDate);
  for (const b of idxBudgets) {
    const y = closedInfo.cycleYearById.get(b.annualCycleId);
    if (y !== undefined) {
      closedLinksCount++;
      yearsSet.add(y);
    }
  }

  return {
    closedLinksCount,
    impactedClosedYears: [...yearsSet].sort((a, b) => a - b),
  };
}

export async function cascadeMergeDirectLinksInTx(params: {
  readonly tx: TenantTransaction;
  readonly contextId: string;
  readonly sourceId: string;
  readonly sourceIsSubcategory: boolean;
  readonly destCategoryId: string;
  readonly destSubcategoryId: string | null;
  readonly destTargetId: string;
  readonly migrateClosed: boolean;
  readonly closedInfo: ClosedCycleContextInfo;
  readonly now: Date;
}): Promise<{
  migratedCounts: CategoryMutationCountsDto;
  affectedIncomeMonths: string[];
}> {
  const {
    tx,
    contextId,
    sourceId,
    sourceIsSubcategory,
    destCategoryId,
    destSubcategoryId,
    destTargetId,
    migrateClosed,
    closedInfo,
    now,
  } = params;

  const hasClosed = closedInfo.closedCycleIds.length > 0 && !migrateClosed;

  const entryClosedFilter = hasClosed
    ? sql`NOT (
        (${financialEntries.annualCycleId} IS NOT NULL AND ${
      inArray(financialEntries.annualCycleId, closedInfo.closedCycleIds)
    })
        OR EXTRACT(YEAR FROM ${financialEntries.competenceDate})::int IN (${
      sql.join(closedInfo.closedCycleYears.map((y) => sql`${y}`), sql`, `)
    })
      )`
    : sql`true`;

  const ccPurchClosedFilter = hasClosed
    ? sql`NOT (EXTRACT(YEAR FROM ${creditCardPurchases.purchaseDate})::int IN (${
      sql.join(closedInfo.closedCycleYears.map((y) => sql`${y}`), sql`, `)
    }))`
    : sql`true`;

  const ccItemClosedFilter = hasClosed
    ? sql`NOT (EXTRACT(YEAR FROM ${creditCardInvoiceItems.occurredDate})::int IN (${
      sql.join(closedInfo.closedCycleYears.map((y) => sql`${y}`), sql`, `)
    }))`
    : sql`true`;

  const budgetClosedFilter = hasClosed
    ? not(inArray(annualBudgetItems.annualCycleId, closedInfo.closedCycleIds))
    : sql`true`;

  let closedSimIds: string[] = [];
  if (hasClosed) {
    const simRows = await tx.db
      .select({ id: whatIfSimulations.id })
      .from(whatIfSimulations)
      .where(
        and(
          eq(whatIfSimulations.organizationId, tx.organizationId),
          eq(whatIfSimulations.contextId, contextId),
          inArray(
            whatIfSimulations.baseAnnualCycleId,
            closedInfo.closedCycleIds,
          ),
        ),
      );
    closedSimIds = simRows.map((s) => s.id);
  }
  const simClosedFilter = closedSimIds.length > 0
    ? not(inArray(whatIfAdjustments.simulationId, closedSimIds))
    : sql`true`;

  const entrySourceCond = sourceIsSubcategory
    ? eq(financialEntries.subcategoryId, sourceId)
    : and(
      eq(financialEntries.categoryId, sourceId),
      isNull(financialEntries.subcategoryId),
    );

  const recSourceCond = sourceIsSubcategory
    ? eq(recurrenceRules.subcategoryId, sourceId)
    : and(
      eq(recurrenceRules.categoryId, sourceId),
      isNull(recurrenceRules.subcategoryId),
    );

  const commSourceCond = sourceIsSubcategory
    ? eq(financialCommitments.subcategoryId, sourceId)
    : and(
      eq(financialCommitments.categoryId, sourceId),
      isNull(financialCommitments.subcategoryId),
    );

  const ccPurchSourceCond = sourceIsSubcategory
    ? eq(creditCardPurchases.subcategoryId, sourceId)
    : and(
      eq(creditCardPurchases.categoryId, sourceId),
      isNull(creditCardPurchases.subcategoryId),
    );

  const ccItemSourceCond = sourceIsSubcategory
    ? eq(creditCardInvoiceItems.subcategoryId, sourceId)
    : and(
      eq(creditCardInvoiceItems.categoryId, sourceId),
      isNull(creditCardInvoiceItems.subcategoryId),
    );

  const budgetSourceCond = sourceIsSubcategory
    ? eq(annualBudgetItems.subcategoryId, sourceId)
    : and(
      eq(annualBudgetItems.categoryId, sourceId),
      isNull(annualBudgetItems.subcategoryId),
    );

  const idxEntrySourceCond = sourceIsSubcategory
    ? eq(financialEntries.indexBaseSubcategoryId, sourceId)
    : and(
      eq(financialEntries.indexBaseCategoryId, sourceId),
      isNull(financialEntries.indexBaseSubcategoryId),
    );

  const idxRecSourceCond = sourceIsSubcategory
    ? eq(recurrenceRules.indexBaseSubcategoryId, sourceId)
    : and(
      eq(recurrenceRules.indexBaseCategoryId, sourceId),
      isNull(recurrenceRules.indexBaseSubcategoryId),
    );

  const idxBudgetSourceCond = sourceIsSubcategory
    ? eq(annualBudgetItems.indexBaseSubcategoryId, sourceId)
    : and(
      eq(annualBudgetItems.indexBaseCategoryId, sourceId),
      isNull(annualBudgetItems.indexBaseSubcategoryId),
    );

  const [
    updatedEntries,
    updatedRecs,
    updatedComms,
    updatedCcPurch,
    updatedCcItems,
    updatedBudgets,
    updatedSims,
    updatedIdxEntries,
    updatedIdxRecs,
    updatedIdxBudgets,
  ] = await Promise.all([
    tx.db
      .update(financialEntries)
      .set({
        categoryId: destCategoryId,
        subcategoryId: destSubcategoryId,
        updatedAt: now,
      })
      .where(
        and(
          eq(financialEntries.organizationId, tx.organizationId),
          eq(financialEntries.contextId, contextId),
          entrySourceCond,
          entryClosedFilter,
        ),
      )
      .returning({
        id: financialEntries.id,
        entryKind: financialEntries.entryKind,
        competenceDate: financialEntries.competenceDate,
      }),

    tx.db
      .update(recurrenceRules)
      .set({
        categoryId: destCategoryId,
        subcategoryId: destSubcategoryId,
        updatedAt: now,
      })
      .where(
        and(
          eq(recurrenceRules.organizationId, tx.organizationId),
          eq(recurrenceRules.contextId, contextId),
          recSourceCond,
        ),
      )
      .returning({ id: recurrenceRules.id }),

    tx.db
      .update(financialCommitments)
      .set({
        categoryId: destCategoryId,
        subcategoryId: destSubcategoryId,
        updatedAt: now,
      })
      .where(
        and(
          eq(financialCommitments.organizationId, tx.organizationId),
          eq(financialCommitments.contextId, contextId),
          commSourceCond,
        ),
      )
      .returning({ id: financialCommitments.id }),

    tx.db
      .update(creditCardPurchases)
      .set({
        categoryId: destCategoryId,
        subcategoryId: destSubcategoryId,
        updatedAt: now,
      })
      .where(
        and(
          eq(creditCardPurchases.organizationId, tx.organizationId),
          eq(creditCardPurchases.contextId, contextId),
          ccPurchSourceCond,
          ccPurchClosedFilter,
        ),
      )
      .returning({ id: creditCardPurchases.id }),

    tx.db
      .update(creditCardInvoiceItems)
      .set({
        categoryId: destCategoryId,
        subcategoryId: destSubcategoryId,
        updatedAt: now,
      })
      .where(
        and(
          eq(creditCardInvoiceItems.organizationId, tx.organizationId),
          eq(creditCardInvoiceItems.contextId, contextId),
          ccItemSourceCond,
          ccItemClosedFilter,
        ),
      )
      .returning({ id: creditCardInvoiceItems.id }),

    tx.db
      .update(annualBudgetItems)
      .set({
        categoryId: destCategoryId,
        subcategoryId: destSubcategoryId,
        updatedAt: now,
      })
      .where(
        and(
          eq(annualBudgetItems.organizationId, tx.organizationId),
          eq(annualBudgetItems.contextId, contextId),
          budgetSourceCond,
          budgetClosedFilter,
        ),
      )
      .returning({ id: annualBudgetItems.id }),

    tx.db
      .update(whatIfAdjustments)
      .set({
        targetCategoryId: destTargetId,
        updatedAt: now,
      })
      .where(
        and(
          eq(whatIfAdjustments.organizationId, tx.organizationId),
          eq(whatIfAdjustments.contextId, contextId),
          eq(whatIfAdjustments.targetCategoryId, sourceId),
          simClosedFilter,
        ),
      )
      .returning({ id: whatIfAdjustments.id }),

    tx.db
      .update(financialEntries)
      .set({
        indexBaseCategoryId: destCategoryId,
        indexBaseSubcategoryId: destSubcategoryId,
        updatedAt: now,
      })
      .where(
        and(
          eq(financialEntries.organizationId, tx.organizationId),
          eq(financialEntries.contextId, contextId),
          eq(financialEntries.amountMode, "PERCENTAGE_OF_REVENUE"),
          eq(financialEntries.indexTargetType, "CATEGORY"),
          idxEntrySourceCond,
          entryClosedFilter,
        ),
      )
      .returning({ id: financialEntries.id }),

    tx.db
      .update(recurrenceRules)
      .set({
        indexBaseCategoryId: destCategoryId,
        indexBaseSubcategoryId: destSubcategoryId,
        updatedAt: now,
      })
      .where(
        and(
          eq(recurrenceRules.organizationId, tx.organizationId),
          eq(recurrenceRules.contextId, contextId),
          eq(recurrenceRules.amountMode, "PERCENTAGE_OF_REVENUE"),
          eq(recurrenceRules.indexTargetType, "CATEGORY"),
          idxRecSourceCond,
        ),
      )
      .returning({ id: recurrenceRules.id }),

    tx.db
      .update(annualBudgetItems)
      .set({
        indexBaseCategoryId: destCategoryId,
        indexBaseSubcategoryId: destSubcategoryId,
        updatedAt: now,
      })
      .where(
        and(
          eq(annualBudgetItems.organizationId, tx.organizationId),
          eq(annualBudgetItems.contextId, contextId),
          eq(annualBudgetItems.amountMode, "PERCENTAGE_OF_REVENUE"),
          eq(annualBudgetItems.indexTargetType, "CATEGORY"),
          idxBudgetSourceCond,
          budgetClosedFilter,
        ),
      )
      .returning({ id: annualBudgetItems.id }),
  ]);

  const affectedIncomeMonths = new Set<string>();
  for (const e of updatedEntries) {
    if (e.entryKind === "INCOME") {
      affectedIncomeMonths.add(e.competenceDate.slice(0, 7));
    }
  }

  return {
    migratedCounts: {
      entries: updatedEntries.length,
      recurrences: updatedRecs.length,
      commitments: updatedComms.length,
      cardPurchases: updatedCcPurch.length,
      cardInvoiceItems: updatedCcItems.length,
      budgets: updatedBudgets.length,
      simulations: updatedSims.length,
      indexedReferences: updatedIdxEntries.length +
        updatedIdxRecs.length +
        updatedIdxBudgets.length,
    },
    affectedIncomeMonths: [...affectedIncomeMonths].sort(),
  };
}

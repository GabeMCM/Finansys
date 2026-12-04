import type { CategoryUsageBreakdownDto } from "@finance/contracts";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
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
import { categories } from "../infrastructure/schema.ts";

export interface CategoryTreeNodeRef {
  readonly id: string;
  readonly parentId: string | null;
  readonly isActive: boolean;
}

interface MutableNodeAccumulator {
  entriesCount: number;
  recurrencesCount: number;
  commitmentsCount: number;
  cardPurchasesCount: number;
  cardInvoiceItemsCount: number;
  budgetsCount: number;
  simulationsCount: number;
  indexedReferencesCount: number;
  directClosedCycleLinksCount: number;
}

function emptyAcc(): MutableNodeAccumulator {
  return {
    entriesCount: 0,
    recurrencesCount: 0,
    commitmentsCount: 0,
    cardPurchasesCount: 0,
    cardInvoiceItemsCount: 0,
    budgetsCount: 0,
    simulationsCount: 0,
    indexedReferencesCount: 0,
    directClosedCycleLinksCount: 0,
  };
}

export function emptyUsageBreakdown(): CategoryUsageBreakdownDto {
  return {
    directLinksCount: 0,
    totalLinksCount: 0,
    childrenCount: 0,
    activeChildrenCount: 0,
    closedCycleLinksCount: 0,
    entriesCount: 0,
    recurrencesCount: 0,
    commitmentsCount: 0,
    cardPurchasesCount: 0,
    cardInvoiceItemsCount: 0,
    budgetsCount: 0,
    simulationsCount: 0,
    indexedReferencesCount: 0,
  };
}

/**
 * Computes exact, non-double-counted usage breakdown across all 8 category
 * reference origins in a single parallel batch inside the active RLS tenant tx.
 */
export async function computeCategoryUsageCountsInTx(
  tx: TenantTransaction,
  contextId: string,
  allContextCategories?: readonly CategoryTreeNodeRef[],
): Promise<Map<string, CategoryUsageBreakdownDto>> {
  const [catRefs, closedCycleRows] = await Promise.all([
    allContextCategories ? Promise.resolve(allContextCategories) : tx.db
      .select({
        id: categories.id,
        parentId: categories.parentId,
        isActive: categories.isActive,
      })
      .from(categories)
      .where(
        and(
          eq(categories.organizationId, tx.organizationId),
          eq(categories.contextId, contextId),
        ),
      ),
    tx.db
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
      ),
  ]);

  if (catRefs.length === 0) {
    return new Map();
  }

  const closedCycleIds = closedCycleRows.map((c) => c.id);
  const closedCycleYears = closedCycleRows.map((c) => c.year);

  const entryClosedExpr = closedCycleIds.length > 0
    ? sql<boolean>`(
        (${financialEntries.annualCycleId} IS NOT NULL AND ${
      inArray(financialEntries.annualCycleId, closedCycleIds)
    })
        OR EXTRACT(YEAR FROM ${financialEntries.competenceDate})::int IN (${
      sql.join(closedCycleYears.map((y) => sql`${y}`), sql`, `)
    })
      )`
    : sql<boolean>`false`;

  const ccPurchaseClosedExpr = closedCycleYears.length > 0
    ? sql<
      boolean
    >`EXTRACT(YEAR FROM ${creditCardPurchases.purchaseDate})::int IN (${
      sql.join(closedCycleYears.map((y) => sql`${y}`), sql`, `)
    })`
    : sql<boolean>`false`;

  const ccItemClosedExpr = closedCycleYears.length > 0
    ? sql<
      boolean
    >`EXTRACT(YEAR FROM ${creditCardInvoiceItems.occurredDate})::int IN (${
      sql.join(closedCycleYears.map((y) => sql`${y}`), sql`, `)
    })`
    : sql<boolean>`false`;

  const budgetClosedExpr = closedCycleIds.length > 0
    ? sql<boolean>`${inArray(annualBudgetItems.annualCycleId, closedCycleIds)}`
    : sql<boolean>`false`;

  const simClosedExpr = closedCycleIds.length > 0
    ? sql<boolean>`${
      inArray(whatIfSimulations.baseAnnualCycleId, closedCycleIds)
    }`
    : sql<boolean>`false`;

  const [
    entryRows,
    recRows,
    commRows,
    ccPurchRows,
    ccItemRows,
    budgetRows,
    simRows,
    idxEntryRows,
    idxRecRows,
    idxBudgetRows,
  ] = await Promise.all([
    tx.db
      .select({
        categoryId: financialEntries.categoryId,
        subcategoryId: financialEntries.subcategoryId,
        totalCnt: sql<string>`COUNT(*)::text`,
        closedCnt: sql<
          string
        >`COALESCE(SUM(CASE WHEN ${entryClosedExpr} THEN 1 ELSE 0 END), 0)::text`,
      })
      .from(financialEntries)
      .where(
        and(
          eq(financialEntries.organizationId, tx.organizationId),
          eq(financialEntries.contextId, contextId),
        ),
      )
      .groupBy(financialEntries.categoryId, financialEntries.subcategoryId),

    tx.db
      .select({
        categoryId: recurrenceRules.categoryId,
        subcategoryId: recurrenceRules.subcategoryId,
        totalCnt: sql<string>`COUNT(*)::text`,
      })
      .from(recurrenceRules)
      .where(
        and(
          eq(recurrenceRules.organizationId, tx.organizationId),
          eq(recurrenceRules.contextId, contextId),
          isNotNull(recurrenceRules.categoryId),
        ),
      )
      .groupBy(recurrenceRules.categoryId, recurrenceRules.subcategoryId),

    tx.db
      .select({
        categoryId: financialCommitments.categoryId,
        subcategoryId: financialCommitments.subcategoryId,
        totalCnt: sql<string>`COUNT(*)::text`,
      })
      .from(financialCommitments)
      .where(
        and(
          eq(financialCommitments.organizationId, tx.organizationId),
          eq(financialCommitments.contextId, contextId),
        ),
      )
      .groupBy(
        financialCommitments.categoryId,
        financialCommitments.subcategoryId,
      ),

    tx.db
      .select({
        categoryId: creditCardPurchases.categoryId,
        subcategoryId: creditCardPurchases.subcategoryId,
        totalCnt: sql<string>`COUNT(*)::text`,
        closedCnt: sql<
          string
        >`COALESCE(SUM(CASE WHEN ${ccPurchaseClosedExpr} THEN 1 ELSE 0 END), 0)::text`,
      })
      .from(creditCardPurchases)
      .where(
        and(
          eq(creditCardPurchases.organizationId, tx.organizationId),
          eq(creditCardPurchases.contextId, contextId),
        ),
      )
      .groupBy(
        creditCardPurchases.categoryId,
        creditCardPurchases.subcategoryId,
      ),

    tx.db
      .select({
        categoryId: creditCardInvoiceItems.categoryId,
        subcategoryId: creditCardInvoiceItems.subcategoryId,
        totalCnt: sql<string>`COUNT(*)::text`,
        closedCnt: sql<
          string
        >`COALESCE(SUM(CASE WHEN ${ccItemClosedExpr} THEN 1 ELSE 0 END), 0)::text`,
      })
      .from(creditCardInvoiceItems)
      .where(
        and(
          eq(creditCardInvoiceItems.organizationId, tx.organizationId),
          eq(creditCardInvoiceItems.contextId, contextId),
          isNotNull(creditCardInvoiceItems.categoryId),
        ),
      )
      .groupBy(
        creditCardInvoiceItems.categoryId,
        creditCardInvoiceItems.subcategoryId,
      ),

    tx.db
      .select({
        categoryId: annualBudgetItems.categoryId,
        subcategoryId: annualBudgetItems.subcategoryId,
        totalCnt: sql<string>`COUNT(*)::text`,
        closedCnt: sql<
          string
        >`COALESCE(SUM(CASE WHEN ${budgetClosedExpr} THEN 1 ELSE 0 END), 0)::text`,
      })
      .from(annualBudgetItems)
      .where(
        and(
          eq(annualBudgetItems.organizationId, tx.organizationId),
          eq(annualBudgetItems.contextId, contextId),
          isNotNull(annualBudgetItems.categoryId),
        ),
      )
      .groupBy(annualBudgetItems.categoryId, annualBudgetItems.subcategoryId),

    tx.db
      .select({
        targetCategoryId: whatIfAdjustments.targetCategoryId,
        totalCnt: sql<string>`COUNT(*)::text`,
        closedCnt: sql<
          string
        >`COALESCE(SUM(CASE WHEN ${simClosedExpr} THEN 1 ELSE 0 END), 0)::text`,
      })
      .from(whatIfAdjustments)
      .innerJoin(
        whatIfSimulations,
        eq(whatIfSimulations.id, whatIfAdjustments.simulationId),
      )
      .where(
        and(
          eq(whatIfAdjustments.organizationId, tx.organizationId),
          eq(whatIfAdjustments.contextId, contextId),
          isNotNull(whatIfAdjustments.targetCategoryId),
        ),
      )
      .groupBy(whatIfAdjustments.targetCategoryId),

    tx.db
      .select({
        categoryId: financialEntries.indexBaseCategoryId,
        subcategoryId: financialEntries.indexBaseSubcategoryId,
        totalCnt: sql<string>`COUNT(*)::text`,
        closedCnt: sql<
          string
        >`COALESCE(SUM(CASE WHEN ${entryClosedExpr} THEN 1 ELSE 0 END), 0)::text`,
      })
      .from(financialEntries)
      .where(
        and(
          eq(financialEntries.organizationId, tx.organizationId),
          eq(financialEntries.contextId, contextId),
          eq(financialEntries.amountMode, "PERCENTAGE_OF_REVENUE"),
          eq(financialEntries.indexTargetType, "CATEGORY"),
          isNotNull(financialEntries.indexBaseCategoryId),
        ),
      )
      .groupBy(
        financialEntries.indexBaseCategoryId,
        financialEntries.indexBaseSubcategoryId,
      ),

    tx.db
      .select({
        categoryId: recurrenceRules.indexBaseCategoryId,
        subcategoryId: recurrenceRules.indexBaseSubcategoryId,
        totalCnt: sql<string>`COUNT(*)::text`,
      })
      .from(recurrenceRules)
      .where(
        and(
          eq(recurrenceRules.organizationId, tx.organizationId),
          eq(recurrenceRules.contextId, contextId),
          eq(recurrenceRules.amountMode, "PERCENTAGE_OF_REVENUE"),
          eq(recurrenceRules.indexTargetType, "CATEGORY"),
          isNotNull(recurrenceRules.indexBaseCategoryId),
        ),
      )
      .groupBy(
        recurrenceRules.indexBaseCategoryId,
        recurrenceRules.indexBaseSubcategoryId,
      ),

    tx.db
      .select({
        categoryId: annualBudgetItems.indexBaseCategoryId,
        subcategoryId: annualBudgetItems.indexBaseSubcategoryId,
        totalCnt: sql<string>`COUNT(*)::text`,
        closedCnt: sql<
          string
        >`COALESCE(SUM(CASE WHEN ${budgetClosedExpr} THEN 1 ELSE 0 END), 0)::text`,
      })
      .from(annualBudgetItems)
      .where(
        and(
          eq(annualBudgetItems.organizationId, tx.organizationId),
          eq(annualBudgetItems.contextId, contextId),
          eq(annualBudgetItems.amountMode, "PERCENTAGE_OF_REVENUE"),
          eq(annualBudgetItems.indexTargetType, "CATEGORY"),
          isNotNull(annualBudgetItems.indexBaseCategoryId),
        ),
      )
      .groupBy(
        annualBudgetItems.indexBaseCategoryId,
        annualBudgetItems.indexBaseSubcategoryId,
      ),
  ]);

  const accMap = new Map<string, MutableNodeAccumulator>();
  for (const c of catRefs) {
    accMap.set(c.id, emptyAcc());
  }

  const getTarget = (
    catId: string | null,
    subId: string | null,
  ): MutableNodeAccumulator | undefined => {
    const targetId = subId ?? catId;
    return targetId ? accMap.get(targetId) : undefined;
  };

  for (const r of entryRows) {
    const acc = getTarget(r.categoryId, r.subcategoryId);
    if (!acc) continue;
    acc.entriesCount += Number(r.totalCnt);
    acc.directClosedCycleLinksCount += Number(r.closedCnt);
  }
  for (const r of recRows) {
    const acc = getTarget(r.categoryId, r.subcategoryId);
    if (!acc) continue;
    acc.recurrencesCount += Number(r.totalCnt);
  }
  for (const r of commRows) {
    const acc = getTarget(r.categoryId, r.subcategoryId);
    if (!acc) continue;
    acc.commitmentsCount += Number(r.totalCnt);
  }
  for (const r of ccPurchRows) {
    const acc = getTarget(r.categoryId, r.subcategoryId);
    if (!acc) continue;
    acc.cardPurchasesCount += Number(r.totalCnt);
    acc.directClosedCycleLinksCount += Number(r.closedCnt);
  }
  for (const r of ccItemRows) {
    const acc = getTarget(r.categoryId, r.subcategoryId);
    if (!acc) continue;
    acc.cardInvoiceItemsCount += Number(r.totalCnt);
    acc.directClosedCycleLinksCount += Number(r.closedCnt);
  }
  for (const r of budgetRows) {
    const acc = getTarget(r.categoryId, r.subcategoryId);
    if (!acc) continue;
    acc.budgetsCount += Number(r.totalCnt);
    acc.directClosedCycleLinksCount += Number(r.closedCnt);
  }
  for (const r of simRows) {
    const acc = r.targetCategoryId ? accMap.get(r.targetCategoryId) : undefined;
    if (!acc) continue;
    acc.simulationsCount += Number(r.totalCnt);
    acc.directClosedCycleLinksCount += Number(r.closedCnt);
  }
  for (const r of idxEntryRows) {
    const acc = getTarget(r.categoryId, r.subcategoryId);
    if (!acc) continue;
    acc.indexedReferencesCount += Number(r.totalCnt);
    acc.directClosedCycleLinksCount += Number(r.closedCnt);
  }
  for (const r of idxRecRows) {
    const acc = getTarget(r.categoryId, r.subcategoryId);
    if (!acc) continue;
    acc.indexedReferencesCount += Number(r.totalCnt);
  }
  for (const r of idxBudgetRows) {
    const acc = getTarget(r.categoryId, r.subcategoryId);
    if (!acc) continue;
    acc.indexedReferencesCount += Number(r.totalCnt);
    acc.directClosedCycleLinksCount += Number(r.closedCnt);
  }

  const childrenByParent = new Map<string, CategoryTreeNodeRef[]>();
  for (const c of catRefs) {
    if (c.parentId) {
      const list = childrenByParent.get(c.parentId) ?? [];
      list.push(c);
      childrenByParent.set(c.parentId, list);
    }
  }

  const directSum = (acc: MutableNodeAccumulator): number =>
    acc.entriesCount +
    acc.recurrencesCount +
    acc.commitmentsCount +
    acc.cardPurchasesCount +
    acc.cardInvoiceItemsCount +
    acc.budgetsCount +
    acc.simulationsCount +
    acc.indexedReferencesCount;

  const result = new Map<string, CategoryUsageBreakdownDto>();

  // First pass: compute leaves / subcategories
  for (const c of catRefs) {
    if (!c.parentId) continue;
    const acc = accMap.get(c.id)!;
    const direct = directSum(acc);
    result.set(c.id, {
      directLinksCount: direct,
      totalLinksCount: direct,
      childrenCount: 0,
      activeChildrenCount: 0,
      closedCycleLinksCount: acc.directClosedCycleLinksCount,
      entriesCount: acc.entriesCount,
      recurrencesCount: acc.recurrencesCount,
      commitmentsCount: acc.commitmentsCount,
      cardPurchasesCount: acc.cardPurchasesCount,
      cardInvoiceItemsCount: acc.cardInvoiceItemsCount,
      budgetsCount: acc.budgetsCount,
      simulationsCount: acc.simulationsCount,
      indexedReferencesCount: acc.indexedReferencesCount,
    });
  }

  // Second pass: compute root categories rolling up direct + children (no double count)
  for (const c of catRefs) {
    if (c.parentId) continue;
    const acc = accMap.get(c.id)!;
    const direct = directSum(acc);
    const children = childrenByParent.get(c.id) ?? [];
    let childrenLinks = 0;
    let childrenClosedLinks = 0;
    let activeChildrenCount = 0;
    for (const ch of children) {
      if (ch.isActive) activeChildrenCount++;
      const chUsage = result.get(ch.id);
      if (chUsage) {
        childrenLinks += chUsage.totalLinksCount;
        childrenClosedLinks += chUsage.closedCycleLinksCount;
      }
    }

    result.set(c.id, {
      directLinksCount: direct,
      totalLinksCount: direct + childrenLinks,
      childrenCount: children.length,
      activeChildrenCount,
      closedCycleLinksCount: acc.directClosedCycleLinksCount +
        childrenClosedLinks,
      entriesCount: acc.entriesCount,
      recurrencesCount: acc.recurrencesCount,
      commitmentsCount: acc.commitmentsCount,
      cardPurchasesCount: acc.cardPurchasesCount,
      cardInvoiceItemsCount: acc.cardInvoiceItemsCount,
      budgetsCount: acc.budgetsCount,
      simulationsCount: acc.simulationsCount,
      indexedReferencesCount: acc.indexedReferencesCount,
    });
  }

  return result;
}

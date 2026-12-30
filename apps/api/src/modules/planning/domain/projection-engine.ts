import type {
  MonthlyProjectionPointDto,
  WhatIfAdjustmentDto,
} from "@finance/contracts";
import {
  computeIndexedAmountMinor,
  divideBigIntRoundHalfUp,
  InstallmentSplitter,
} from "@finance/money";
import { resolveRevenueEntryBaseContributionMinor } from "./revenue-indexation-engine.ts";

export interface ProjectionEntryRecord {
  readonly entryId?: string;
  readonly entryKind: "INCOME" | "EXPENSE";
  readonly originType: string;
  readonly status: string;
  readonly plannedAmountMinor: bigint;
  readonly settledAmountMinor: bigint;
  readonly competenceDate: string; // YYYY-MM-DD
  readonly categoryId: string;
  readonly subcategoryId?: string | null;
  readonly recurrenceRuleId: string | null;
  readonly commitmentId: string | null;
  readonly dreEligible: boolean;
  readonly amountMode?: "FIXED" | "PERCENTAGE_OF_REVENUE";
  readonly indexPercentageBps?: number | null;
  readonly indexTargetType?: "ENTRY" | "RECURRENCE_RULE" | "CATEGORY" | null;
  readonly indexBaseEntryId?: string | null;
  readonly indexBaseRecurrenceRuleId?: string | null;
  readonly indexBaseCategoryId?: string | null;
  readonly indexBaseSubcategoryId?: string | null;
}

export interface ProjectionReserveBudgetRecord {
  readonly yearMonth: string; // YYYY-MM
  readonly amountMinor: bigint;
}

export interface ProjectionCreditCardItemRecord {
  readonly invoiceStatus: string;
  readonly dueDate: string; // YYYY-MM-DD
  readonly amountMinor: bigint;
  readonly categoryId: string | null;
}

export function enumerateYearMonths(fromYm: string, toYm: string): string[] {
  const [fy, fm] = fromYm.split("-").map(Number);
  const [ty, tm] = toYm.split("-").map(Number);
  const startIdx = fy * 12 + (fm - 1);
  const endIdx = ty * 12 + (tm - 1);
  if (endIdx < startIdx) return [];

  const list: string[] = [];
  for (let idx = startIdx; idx <= endIdx; idx++) {
    const y = Math.floor(idx / 12);
    const m = (idx % 12) + 1;
    list.push(`${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}`);
  }
  return list;
}

/**
 * Pure Projection & What-If Overlay Engine (RF-034, RF-035, ADR-011).
 * Evaluates official monthly cashflow/result projections and overlays hypothetical
 * What-If adjustments strictly in memory without touching database state.
 */
export function buildMonthlyProjections(params: {
  fromYearMonth: string;
  toYearMonth: string;
  openingBalanceMinor: bigint;
  entries: readonly ProjectionEntryRecord[];
  plannedReserves: readonly ProjectionReserveBudgetRecord[];
  creditCardItems?: readonly ProjectionCreditCardItemRecord[];
  adjustments?: readonly WhatIfAdjustmentDto[];
}): MonthlyProjectionPointDto[] {
  const monthsList = enumerateYearMonths(
    params.fromYearMonth,
    params.toYearMonth,
  );
  if (monthsList.length === 0) return [];

  interface Bucket {
    realizedIncome: bigint;
    committedIncome: bigint;
    plannedIncome: bigint;
    realizedExpense: bigint;
    committedExpense: bigint;
    plannedExpense: bigint;
    commitmentsIncome: bigint;
    commitmentsExpense: bigint;
    plannedReserves: bigint;
    byRecurrenceIncome: Map<string, bigint>;
    byRecurrenceExpense: Map<string, bigint>;
    byRecurrenceSettled: Set<string>;
    byCategoryIncome: Map<string, bigint>;
    byCategoryExpense: Map<string, bigint>;
    incomeBaseByRecurrence: Map<string, bigint>;
    incomeBaseByCategory: Map<string, bigint>;
    incomeBaseBySubcategory: Map<string, bigint>;
    incomeEntries: ProjectionEntryRecord[];
    recurrenceMetaByRuleId: Map<
      string,
      { categoryId: string; subcategoryId: string | null }
    >;
    indexedOpenExpenses: ProjectionEntryRecord[];
    overriddenExpenseRuleIds: Set<string>;
    overriddenExpenseCategoryIds: Set<string>;
  }

  const buckets = new Map<string, Bucket>();
  const globalIncomeBaseByEntry = new Map<string, bigint>();
  for (const ym of monthsList) {
    buckets.set(ym, {
      realizedIncome: 0n,
      committedIncome: 0n,
      plannedIncome: 0n,
      realizedExpense: 0n,
      committedExpense: 0n,
      plannedExpense: 0n,
      commitmentsIncome: 0n,
      commitmentsExpense: 0n,
      plannedReserves: 0n,
      byRecurrenceIncome: new Map(),
      byRecurrenceExpense: new Map(),
      byRecurrenceSettled: new Set(),
      byCategoryIncome: new Map(),
      byCategoryExpense: new Map(),
      incomeBaseByRecurrence: new Map(),
      incomeBaseByCategory: new Map(),
      incomeBaseBySubcategory: new Map(),
      incomeEntries: [],
      recurrenceMetaByRuleId: new Map(),
      indexedOpenExpenses: [],
      overriddenExpenseRuleIds: new Set(),
      overriddenExpenseCategoryIds: new Set(),
    });
  }

  for (const e of params.entries) {
    if (e.status === "CANCELLED" || e.status === "IGNORED" || !e.dreEligible) {
      continue;
    }
    const ym = e.competenceDate.slice(0, 7);
    const b = buckets.get(ym);
    if (!b) continue;

    const remaining = e.plannedAmountMinor > e.settledAmountMinor
      ? e.plannedAmountMinor - e.settledAmountMinor
      : 0n;

    if (e.entryKind === "INCOME") {
      b.realizedIncome += e.settledAmountMinor;
      if (e.status === "PENDING" || e.status === "PARTIALLY_SETTLED") {
        b.committedIncome += remaining;
      } else if (e.status === "PLANNED") {
        b.plannedIncome += remaining;
      }
      if (e.originType === "COMMITMENT") {
        b.commitmentsIncome += e.status === "SETTLED"
          ? e.settledAmountMinor
          : e.plannedAmountMinor;
      }
      if (e.recurrenceRuleId) {
        b.recurrenceMetaByRuleId.set(e.recurrenceRuleId, {
          categoryId: e.categoryId,
          subcategoryId: e.subcategoryId ?? null,
        });
        if (e.status === "SETTLED") {
          b.byRecurrenceSettled.add(e.recurrenceRuleId);
        } else {
          b.byRecurrenceIncome.set(
            e.recurrenceRuleId,
            (b.byRecurrenceIncome.get(e.recurrenceRuleId) ?? 0n) + remaining,
          );
        }
      }
      b.byCategoryIncome.set(
        e.categoryId,
        (b.byCategoryIncome.get(e.categoryId) ?? 0n) +
          (e.settledAmountMinor + remaining),
      );

      const baseContrib = resolveRevenueEntryBaseContributionMinor(e);
      b.incomeEntries.push(e);
      if (e.entryId) {
        globalIncomeBaseByEntry.set(e.entryId, baseContrib);
      }
      if (e.recurrenceRuleId) {
        b.incomeBaseByRecurrence.set(
          e.recurrenceRuleId,
          (b.incomeBaseByRecurrence.get(e.recurrenceRuleId) ?? 0n) +
            baseContrib,
        );
      }
      b.incomeBaseByCategory.set(
        e.categoryId,
        (b.incomeBaseByCategory.get(e.categoryId) ?? 0n) + baseContrib,
      );
      if (e.subcategoryId) {
        b.incomeBaseBySubcategory.set(
          e.subcategoryId,
          (b.incomeBaseBySubcategory.get(e.subcategoryId) ?? 0n) + baseContrib,
        );
      }
    } else {
      b.realizedExpense += e.settledAmountMinor;
      if (e.status === "PENDING" || e.status === "PARTIALLY_SETTLED") {
        b.committedExpense += remaining;
      } else if (e.status === "PLANNED") {
        b.plannedExpense += remaining;
      }
      if (
        e.amountMode === "PERCENTAGE_OF_REVENUE" &&
        e.indexPercentageBps &&
        e.indexTargetType &&
        (e.status === "PLANNED" || e.status === "PENDING")
      ) {
        b.indexedOpenExpenses.push(e);
      }
      if (e.originType === "COMMITMENT") {
        b.commitmentsExpense += e.status === "SETTLED"
          ? e.settledAmountMinor
          : e.plannedAmountMinor;
      }
      if (e.recurrenceRuleId) {
        if (e.status === "SETTLED") {
          b.byRecurrenceSettled.add(e.recurrenceRuleId);
        } else {
          b.byRecurrenceExpense.set(
            e.recurrenceRuleId,
            (b.byRecurrenceExpense.get(e.recurrenceRuleId) ?? 0n) + remaining,
          );
        }
      }
      b.byCategoryExpense.set(
        e.categoryId,
        (b.byCategoryExpense.get(e.categoryId) ?? 0n) +
          (e.settledAmountMinor + remaining),
      );
    }
  }

  for (const r of params.plannedReserves) {
    const b = buckets.get(r.yearMonth);
    if (b) b.plannedReserves += r.amountMinor;
  }

  for (const cc of params.creditCardItems ?? []) {
    const ym = cc.dueDate.slice(0, 7);
    const b = buckets.get(ym);
    if (!b) continue;

    if (cc.invoiceStatus === "PAID" || cc.invoiceStatus === "ROLLED_OVER") {
      b.realizedExpense += cc.amountMinor;
    } else if (
      cc.invoiceStatus === "CLOSED" ||
      cc.invoiceStatus === "PARTIALLY_PAID"
    ) {
      b.committedExpense += cc.amountMinor;
    } else {
      b.plannedExpense += cc.amountMinor;
    }

    if (cc.categoryId) {
      b.byCategoryExpense.set(
        cc.categoryId,
        (b.byCategoryExpense.get(cc.categoryId) ?? 0n) + cc.amountMinor,
      );
    }
  }

  // Apply isolated What-If adjustments in memory
  const adjustmentsList = params.adjustments ?? [];
  for (const adj of adjustmentsList) {
    const adjStart = adj.startYearMonth;
    const adjEnd = adj.endYearMonth ?? params.toYearMonth;
    const payloadSubcatId = typeof adj.payload?.subcategoryId === "string"
      ? adj.payload.subcategoryId
      : null;

    if (adj.adjustmentType === "ADD_ONE_OFF") {
      const b = buckets.get(adjStart);
      if (b && adj.amountMinor !== null) {
        const amt = BigInt(adj.amountMinor);
        if (adj.entryKind === "INCOME") {
          b.plannedIncome += amt;
          if (adj.targetCategoryId) {
            b.incomeBaseByCategory.set(
              adj.targetCategoryId,
              (b.incomeBaseByCategory.get(adj.targetCategoryId) ?? 0n) + amt,
            );
          }
          if (payloadSubcatId) {
            b.incomeBaseBySubcategory.set(
              payloadSubcatId,
              (b.incomeBaseBySubcategory.get(payloadSubcatId) ?? 0n) + amt,
            );
          }
        } else {
          b.plannedExpense += amt;
        }
      }
    } else if (adj.adjustmentType === "ADD_RECURRENCE") {
      const amt = BigInt(adj.amountMinor ?? 0);
      for (const ym of monthsList) {
        if (ym < adjStart || ym > adjEnd) continue;
        const b = buckets.get(ym)!;
        if (adj.entryKind === "INCOME") {
          b.plannedIncome += amt;
          if (adj.targetCategoryId) {
            b.incomeBaseByCategory.set(
              adj.targetCategoryId,
              (b.incomeBaseByCategory.get(adj.targetCategoryId) ?? 0n) + amt,
            );
          }
          if (payloadSubcatId) {
            b.incomeBaseBySubcategory.set(
              payloadSubcatId,
              (b.incomeBaseBySubcategory.get(payloadSubcatId) ?? 0n) + amt,
            );
          }
        } else {
          b.plannedExpense += amt;
        }
      }
    } else if (adj.adjustmentType === "ADD_COMMITMENT") {
      const total = BigInt(adj.amountMinor ?? 0);
      const count = adj.installmentsCount ?? 1;
      if (total > 0n && count >= 1) {
        const parts = InstallmentSplitter.splitMinor(total, count);
        const [sy, sm] = adjStart.split("-").map(Number);
        const startIdx = sy * 12 + (sm - 1);
        for (let i = 0; i < count; i++) {
          const idx = startIdx + i;
          const y = Math.floor(idx / 12);
          const m = (idx % 12) + 1;
          const ym = `${String(y).padStart(4, "0")}-${
            String(m).padStart(2, "0")
          }`;
          const b = buckets.get(ym);
          if (!b) continue;
          if (adj.entryKind === "INCOME") {
            b.plannedIncome += parts[i];
            b.commitmentsIncome += parts[i];
            if (adj.targetCategoryId) {
              b.incomeBaseByCategory.set(
                adj.targetCategoryId,
                (b.incomeBaseByCategory.get(adj.targetCategoryId) ?? 0n) +
                  parts[i],
              );
            }
            if (payloadSubcatId) {
              b.incomeBaseBySubcategory.set(
                payloadSubcatId,
                (b.incomeBaseBySubcategory.get(payloadSubcatId) ?? 0n) +
                  parts[i],
              );
            }
          } else {
            b.plannedExpense += parts[i];
            b.commitmentsExpense += parts[i];
          }
        }
      }
    } else if (
      adj.adjustmentType === "SUSPEND_RECURRENCE" && adj.targetRecurrenceRuleId
    ) {
      for (const ym of monthsList) {
        if (ym < adjStart || ym > adjEnd) continue;
        const b = buckets.get(ym)!;
        const inc = b.byRecurrenceIncome.get(adj.targetRecurrenceRuleId) ?? 0n;
        const exp = b.byRecurrenceExpense.get(adj.targetRecurrenceRuleId) ?? 0n;
        b.plannedIncome -= inc;
        b.plannedExpense -= exp;
        b.overriddenExpenseRuleIds.add(adj.targetRecurrenceRuleId);
        if (inc !== 0n) {
          b.incomeBaseByRecurrence.set(
            adj.targetRecurrenceRuleId,
            (b.incomeBaseByRecurrence.get(adj.targetRecurrenceRuleId) ?? 0n) -
              inc,
          );
          const meta = b.recurrenceMetaByRuleId.get(adj.targetRecurrenceRuleId);
          if (meta) {
            b.incomeBaseByCategory.set(
              meta.categoryId,
              (b.incomeBaseByCategory.get(meta.categoryId) ?? 0n) - inc,
            );
            if (meta.subcategoryId) {
              b.incomeBaseBySubcategory.set(
                meta.subcategoryId,
                (b.incomeBaseBySubcategory.get(meta.subcategoryId) ?? 0n) - inc,
              );
            }
          }
        }
      }
    } else if (
      adj.adjustmentType === "MODIFY_RECURRENCE" &&
      adj.targetRecurrenceRuleId &&
      adj.amountMinor !== null
    ) {
      const newAmt = BigInt(adj.amountMinor);
      for (const ym of monthsList) {
        if (ym < adjStart || ym > adjEnd) continue;
        const b = buckets.get(ym)!;
        if (b.byRecurrenceIncome.has(adj.targetRecurrenceRuleId)) {
          const prev = b.byRecurrenceIncome.get(adj.targetRecurrenceRuleId)!;
          const delta = newAmt - prev;
          b.plannedIncome += delta;
          b.incomeBaseByRecurrence.set(
            adj.targetRecurrenceRuleId,
            (b.incomeBaseByRecurrence.get(adj.targetRecurrenceRuleId) ?? 0n) +
              delta,
          );
          const meta = b.recurrenceMetaByRuleId.get(adj.targetRecurrenceRuleId);
          if (meta) {
            b.incomeBaseByCategory.set(
              meta.categoryId,
              (b.incomeBaseByCategory.get(meta.categoryId) ?? 0n) + delta,
            );
            if (meta.subcategoryId) {
              b.incomeBaseBySubcategory.set(
                meta.subcategoryId,
                (b.incomeBaseBySubcategory.get(meta.subcategoryId) ?? 0n) +
                  delta,
              );
            }
          }
        } else if (b.byRecurrenceExpense.has(adj.targetRecurrenceRuleId)) {
          const prev = b.byRecurrenceExpense.get(adj.targetRecurrenceRuleId)!;
          b.plannedExpense += newAmt - prev;
          b.overriddenExpenseRuleIds.add(adj.targetRecurrenceRuleId);
        } else if (!b.byRecurrenceSettled.has(adj.targetRecurrenceRuleId)) {
          // Only add projected amount if the rule has no settled occurrences already covering this month
          if (adj.entryKind === "INCOME") {
            b.plannedIncome += newAmt;
            b.incomeBaseByRecurrence.set(
              adj.targetRecurrenceRuleId,
              (b.incomeBaseByRecurrence.get(adj.targetRecurrenceRuleId) ??
                0n) + newAmt,
            );
            if (adj.targetCategoryId) {
              b.incomeBaseByCategory.set(
                adj.targetCategoryId,
                (b.incomeBaseByCategory.get(adj.targetCategoryId) ?? 0n) +
                  newAmt,
              );
            }
          } else {
            b.plannedExpense += newAmt;
            b.overriddenExpenseRuleIds.add(adj.targetRecurrenceRuleId);
          }
        }
      }
    } else if (
      adj.adjustmentType === "CATEGORY_DELTA" &&
      adj.targetCategoryId &&
      adj.deltaPercentBps !== null
    ) {
      const bps = BigInt(adj.deltaPercentBps);
      for (const ym of monthsList) {
        if (ym < adjStart || ym > adjEnd) continue;
        const b = buckets.get(ym)!;
        const incBase = b.byCategoryIncome.get(adj.targetCategoryId) ?? 0n;
        const expBase = b.byCategoryExpense.get(adj.targetCategoryId) ?? 0n;
        if (incBase !== 0n) {
          const deltaInc = divideBigIntRoundHalfUp(incBase * bps, 10_000n);
          b.plannedIncome += deltaInc;
          b.incomeBaseByCategory.set(
            adj.targetCategoryId,
            (b.incomeBaseByCategory.get(adj.targetCategoryId) ?? 0n) + deltaInc,
          );
          for (const e of b.incomeEntries) {
            if (e.categoryId !== adj.targetCategoryId) continue;
            const contrib = resolveRevenueEntryBaseContributionMinor(e);
            if (contrib === 0n) continue;
            const eDelta = divideBigIntRoundHalfUp(contrib * bps, 10_000n);
            if (e.entryId) {
              globalIncomeBaseByEntry.set(
                e.entryId,
                (globalIncomeBaseByEntry.get(e.entryId) ?? 0n) + eDelta,
              );
            }
            if (e.recurrenceRuleId) {
              b.incomeBaseByRecurrence.set(
                e.recurrenceRuleId,
                (b.incomeBaseByRecurrence.get(e.recurrenceRuleId) ?? 0n) +
                  eDelta,
              );
            }
            if (e.subcategoryId) {
              b.incomeBaseBySubcategory.set(
                e.subcategoryId,
                (b.incomeBaseBySubcategory.get(e.subcategoryId) ?? 0n) + eDelta,
              );
            }
          }
        }
        if (expBase !== 0n) {
          b.plannedExpense += divideBigIntRoundHalfUp(expBase * bps, 10_000n);
          b.overriddenExpenseCategoryIds.add(adj.targetCategoryId);
        }
      }
    } else if (adj.adjustmentType === "ADD_PLANNED_RESERVE") {
      const amt = BigInt(adj.amountMinor ?? 0);
      for (const ym of monthsList) {
        if (ym < adjStart || ym > adjEnd) continue;
        const b = buckets.get(ym)!;
        b.plannedReserves += amt;
      }
    }
  }

  // Propagate simulated revenue changes to open revenue-indexed expenses (ADR-031, Cenário 08)
  if (adjustmentsList.length > 0) {
    for (const ym of monthsList) {
      const b = buckets.get(ym)!;
      for (const exp of b.indexedOpenExpenses) {
        if (
          exp.recurrenceRuleId &&
          b.overriddenExpenseRuleIds.has(exp.recurrenceRuleId)
        ) {
          continue;
        }
        if (b.overriddenExpenseCategoryIds.has(exp.categoryId)) {
          continue;
        }

        let simBase = 0n;
        if (exp.indexTargetType === "ENTRY" && exp.indexBaseEntryId) {
          simBase = globalIncomeBaseByEntry.get(exp.indexBaseEntryId) ?? 0n;
        } else if (
          exp.indexTargetType === "RECURRENCE_RULE" &&
          exp.indexBaseRecurrenceRuleId
        ) {
          simBase =
            b.incomeBaseByRecurrence.get(exp.indexBaseRecurrenceRuleId) ?? 0n;
        } else if (
          exp.indexTargetType === "CATEGORY" && exp.indexBaseCategoryId
        ) {
          simBase = exp.indexBaseSubcategoryId
            ? (b.incomeBaseBySubcategory.get(exp.indexBaseSubcategoryId) ?? 0n)
            : (b.incomeBaseByCategory.get(exp.indexBaseCategoryId) ?? 0n);
        }

        const simAmt = computeIndexedAmountMinor(
          simBase,
          exp.indexPercentageBps!,
        );
        const diff = simAmt - exp.plannedAmountMinor;
        if (diff !== 0n) {
          if (exp.status === "PENDING" || exp.status === "PARTIALLY_SETTLED") {
            b.committedExpense += diff;
          } else {
            b.plannedExpense += diff;
          }
        }
      }
    }
  }

  let runningOpening = params.openingBalanceMinor;
  let runningReserves = 0n;
  const points: MonthlyProjectionPointDto[] = [];

  for (const ym of monthsList) {
    const b = buckets.get(ym)!;
    const totalInc = b.realizedIncome + b.committedIncome + b.plannedIncome;
    const totalExp = b.realizedExpense + b.committedExpense + b.plannedExpense;
    const projectedResult = totalInc - totalExp;
    const closingBalance = runningOpening + projectedResult;
    runningReserves += b.plannedReserves;
    const freeBalance = closingBalance - runningReserves;

    points.push({
      yearMonth: ym,
      openingBalanceMinor: Number(runningOpening),
      realizedIncomeMinor: Number(
        b.realizedIncome < 0n ? 0n : b.realizedIncome,
      ),
      committedIncomeMinor: Number(
        b.committedIncome < 0n ? 0n : b.committedIncome,
      ),
      plannedIncomeMinor: Number(b.plannedIncome < 0n ? 0n : b.plannedIncome),
      realizedExpenseMinor: Number(
        b.realizedExpense < 0n ? 0n : b.realizedExpense,
      ),
      committedExpenseMinor: Number(
        b.committedExpense < 0n ? 0n : b.committedExpense,
      ),
      plannedExpenseMinor: Number(
        b.plannedExpense < 0n ? 0n : b.plannedExpense,
      ),
      commitmentsExpenseMinor: Number(
        b.commitmentsExpense < 0n ? 0n : b.commitmentsExpense,
      ),
      commitmentsIncomeMinor: Number(
        b.commitmentsIncome < 0n ? 0n : b.commitmentsIncome,
      ),
      plannedReservesMinor: Number(
        b.plannedReserves < 0n ? 0n : b.plannedReserves,
      ),
      projectedResultMinor: Number(projectedResult),
      closingBalanceMinor: Number(closingBalance),
      freeBalanceMinor: Number(freeBalance),
      isNegativeBalance: closingBalance < 0n,
    });

    runningOpening = closingBalance;
  }

  return points;
}

import type {
  MonthlyProjectionPointDto,
  WhatIfAdjustmentDto,
} from "@finance/contracts";
import { divideBigIntRoundHalfUp, InstallmentSplitter } from "@finance/money";

export interface ProjectionEntryRecord {
  readonly entryKind: "INCOME" | "EXPENSE";
  readonly originType: string;
  readonly status: string;
  readonly plannedAmountMinor: bigint;
  readonly settledAmountMinor: bigint;
  readonly competenceDate: string; // YYYY-MM-DD
  readonly categoryId: string;
  readonly recurrenceRuleId: string | null;
  readonly commitmentId: string | null;
  readonly dreEligible: boolean;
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
  }

  const buckets = new Map<string, Bucket>();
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
    });
  }

  for (const e of params.entries) {
    if (e.status === "CANCELLED" || !e.dreEligible) continue;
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
    } else {
      b.realizedExpense += e.settledAmountMinor;
      if (e.status === "PENDING" || e.status === "PARTIALLY_SETTLED") {
        b.committedExpense += remaining;
      } else if (e.status === "PLANNED") {
        b.plannedExpense += remaining;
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
  for (const adj of params.adjustments ?? []) {
    const adjStart = adj.startYearMonth;
    const adjEnd = adj.endYearMonth ?? params.toYearMonth;

    if (adj.adjustmentType === "ADD_ONE_OFF") {
      const b = buckets.get(adjStart);
      if (b && adj.amountMinor !== null) {
        const amt = BigInt(adj.amountMinor);
        if (adj.entryKind === "INCOME") b.plannedIncome += amt;
        else b.plannedExpense += amt;
      }
    } else if (adj.adjustmentType === "ADD_RECURRENCE") {
      const amt = BigInt(adj.amountMinor ?? 0);
      for (const ym of monthsList) {
        if (ym < adjStart || ym > adjEnd) continue;
        const b = buckets.get(ym)!;
        if (adj.entryKind === "INCOME") b.plannedIncome += amt;
        else b.plannedExpense += amt;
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
          b.plannedIncome += newAmt - prev;
        } else if (b.byRecurrenceExpense.has(adj.targetRecurrenceRuleId)) {
          const prev = b.byRecurrenceExpense.get(adj.targetRecurrenceRuleId)!;
          b.plannedExpense += newAmt - prev;
        } else if (!b.byRecurrenceSettled.has(adj.targetRecurrenceRuleId)) {
          // Only add projected amount if the rule has no settled occurrences already covering this month
          if (adj.entryKind === "INCOME") b.plannedIncome += newAmt;
          else b.plannedExpense += newAmt;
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
          b.plannedIncome += divideBigIntRoundHalfUp(incBase * bps, 10_000n);
        }
        if (expBase !== 0n) {
          b.plannedExpense += divideBigIntRoundHalfUp(expBase * bps, 10_000n);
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

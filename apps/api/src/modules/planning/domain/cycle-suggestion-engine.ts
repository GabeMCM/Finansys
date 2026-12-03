import type {
  AccountNature,
  BudgetAccountNature,
  BudgetItemKind,
  BudgetReviewStatus,
  BudgetSourceType,
} from "@finance/contracts";
import {
  CivilDate,
  divideBigIntRoundHalfUp,
  generateRecurrenceSlots,
  Money,
  type RecurrenceCalendarSpec,
} from "@finance/money";

export interface CycleRuleInput {
  readonly id: string;
  readonly description: string;
  readonly entryKind: "INCOME" | "EXPENSE" | "PLANNED_RESERVE";
  readonly accountNature: AccountNature;
  readonly defaultAmountMinor: bigint;
  readonly currencyCode: string;
  readonly categoryId: string | null;
  readonly subcategoryId: string | null;
  readonly calendarSpec: RecurrenceCalendarSpec;
  readonly updatedAfterLastSettlement: boolean;
}

export interface CycleEntryInput {
  readonly recurrenceRuleId: string | null;
  readonly commitmentId: string | null;
  readonly categoryId: string | null;
  readonly entryKind: "INCOME" | "EXPENSE";
  readonly plannedAmountMinor: bigint;
  readonly settledAmountMinor: bigint;
  readonly competenceDate: string; // YYYY-MM-DD
  readonly dueDate: string; // YYYY-MM-DD
  readonly status: string;
}

export interface CarryoverCommitmentInput {
  readonly id: string;
  readonly name: string;
  readonly direction: "PAYABLE" | "RECEIVABLE";
  readonly categoryId: string;
  readonly subcategoryId: string | null;
  readonly currencyCode: string;
  readonly nextYearInstallments: ReadonlyArray<{
    readonly competenceDate: string;
    readonly amountMinor: bigint;
  }>;
}

export interface SuggestedBudgetItemPlan {
  readonly itemKind: BudgetItemKind;
  readonly sourceType: BudgetSourceType;
  readonly recurrenceRuleId: string | null;
  readonly commitmentId: string | null;
  readonly categoryId: string | null;
  readonly subcategoryId: string | null;
  readonly label: string;
  readonly accountNature: BudgetAccountNature;
  readonly currencyCode: string;
  readonly previousCycleProjectedMinor: bigint;
  readonly previousCycleRealizedMinor: bigint;
  readonly previousCycleMonthlyAvgMinor: bigint;
  readonly previousCycleOccurrencesCount: number;
  readonly suggestionReasonCode: string;
  readonly suggestionExplanation: string;
  readonly reviewStatus: BudgetReviewStatus;
  readonly monthlySuggestedMinor: readonly bigint[]; // length 12
}

const MONTH_NAMES_PT = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
] as const;

function empty12Months(): bigint[] {
  return Array.from({ length: 12 }, () => 0n);
}

function monthIndexFromIso(isoDate: string): number {
  return Number(isoDate.slice(5, 7)) - 1;
}

function formatMoney(minor: bigint, currency: string): string {
  return Money.fromMinor(minor, currency).format("pt-BR");
}

function computeActiveMonthsCountInYear(
  startDate: CivilDate,
  endDate: CivilDate | null | undefined,
  year: number,
  observedMonthsCount: number,
): number {
  const yearStart = CivilDate.fromParts(year, 1, 1);
  const yearEnd = CivilDate.fromParts(year, 12, 31);
  const effStart = startDate.isAfter(yearStart) ? startDate : yearStart;
  const effEnd = endDate && endDate.isBefore(yearEnd) ? endDate : yearEnd;

  if (effEnd.isBefore(effStart)) {
    return Math.max(1, observedMonthsCount);
  }
  const calendarSpan = (effEnd.year - effStart.year) * 12 +
    (effEnd.month - effStart.month) + 1;
  return Math.max(1, Math.min(12, Math.max(calendarSpan, observedMonthsCount)));
}

/**
 * Pure Annual Cycle Suggestion Engine (RF-030, PD-04, PD-06, RF-068).
 * Differentiates Continuous Variable, Fixed Contract, Annual Periodic, Seasonal,
 * No History, and Limited Commitments, producing human-readable Portuguese explanations.
 */
export function buildNextCycleSuggestions(params: {
  closingYear: number;
  nextYear: number;
  rules: readonly CycleRuleInput[];
  closingYearEntries: readonly CycleEntryInput[];
  commitments: readonly CarryoverCommitmentInput[];
  includeReserveSuggestions: boolean;
}): SuggestedBudgetItemPlan[] {
  const {
    closingYear,
    nextYear,
    rules,
    closingYearEntries,
    commitments,
    includeReserveSuggestions,
  } = params;

  const suggestions: SuggestedBudgetItemPlan[] = [];
  const nextYearStart = CivilDate.fromParts(nextYear, 1, 1);
  const nextYearEnd = CivilDate.fromParts(nextYear, 12, 31);

  for (const rule of rules) {
    const ruleEntries = closingYearEntries.filter((e) =>
      e.recurrenceRuleId === rule.id
    );
    const nonCancelled = ruleEntries.filter((e) => e.status !== "CANCELLED");
    const settledEntries = ruleEntries
      .filter((e) => e.status === "SETTLED" || e.settledAmountMinor > 0n)
      .sort((a, b) =>
        a.competenceDate.localeCompare(b.competenceDate) ||
        a.dueDate.localeCompare(b.dueDate)
      );

    let projectedTotal = 0n;
    for (const e of nonCancelled) projectedTotal += e.plannedAmountMinor;

    let realizedTotal = 0n;
    const realizedByMonth = empty12Months();
    const observedMonths = new Set<number>();
    for (const e of settledEntries) {
      realizedTotal += e.settledAmountMinor;
      const mIdx = monthIndexFromIso(e.competenceDate);
      if (mIdx >= 0 && mIdx < 12) {
        realizedByMonth[mIdx] += e.settledAmountMinor;
        observedMonths.add(mIdx);
      }
    }

    const activeMonthsCount = computeActiveMonthsCountInYear(
      rule.calendarSpec.startDate,
      rule.calendarSpec.endDate,
      closingYear,
      observedMonths.size,
    );
    const simpleAvg = settledEntries.length > 0
      ? divideBigIntRoundHalfUp(realizedTotal, BigInt(activeMonthsCount))
      : 0n;

    const nextSlots = generateRecurrenceSlots(
      rule.calendarSpec,
      nextYearStart,
      nextYearEnd,
    );
    const nextActiveMonthIndices = new Set(
      nextSlots.map((s) => s.competenceDate.month - 1),
    );

    if (rule.entryKind === "PLANNED_RESERVE") {
      const monthly = empty12Months();
      for (const mIdx of nextActiveMonthIndices) {
        monthly[mIdx] = rule.defaultAmountMinor;
      }
      suggestions.push({
        itemKind: "PLANNED_RESERVE",
        sourceType: "PLANNED_RESERVE",
        recurrenceRuleId: rule.id,
        commitmentId: null,
        categoryId: rule.categoryId,
        subcategoryId: rule.subcategoryId,
        label: rule.description,
        accountNature: rule.accountNature,
        currencyCode: rule.currencyCode,
        previousCycleProjectedMinor: projectedTotal,
        previousCycleRealizedMinor: realizedTotal,
        previousCycleMonthlyAvgMinor: simpleAvg,
        previousCycleOccurrencesCount: settledEntries.length,
        suggestionReasonCode: "PLANNED_RESERVE_CONTINUATION",
        suggestionExplanation: `Destinação planejada em reserva (${
          formatMoney(rule.defaultAmountMinor, rule.currencyCode)
        }/mês) mantida no orçamento de ${nextYear} sem impacto como despesa no DRE.`,
        reviewStatus: "PENDING_REVIEW",
        monthlySuggestedMinor: monthly,
      });
      continue;
    }

    // No history in closing year -> NO_HISTORY
    if (settledEntries.length === 0) {
      const monthly = empty12Months();
      for (const mIdx of nextActiveMonthIndices) {
        monthly[mIdx] = rule.defaultAmountMinor;
      }
      suggestions.push({
        itemKind: rule.entryKind,
        sourceType: "RECURRENCE_SUGGESTION",
        recurrenceRuleId: rule.id,
        commitmentId: null,
        categoryId: rule.categoryId,
        subcategoryId: rule.subcategoryId,
        label: rule.description,
        accountNature: "NO_HISTORY",
        currencyCode: rule.currencyCode,
        previousCycleProjectedMinor: projectedTotal,
        previousCycleRealizedMinor: 0n,
        previousCycleMonthlyAvgMinor: 0n,
        previousCycleOccurrencesCount: 0,
        suggestionReasonCode: "NO_HISTORY",
        suggestionExplanation:
          `Sem histórico suficiente em ${closingYear} para sugestão automática; revise e defina manualmente o planejamento para ${nextYear} (valor base cadastrado: ${
            formatMoney(rule.defaultAmountMinor, rule.currencyCode)
          }).`,
        reviewStatus: "PENDING_REVIEW",
        monthlySuggestedMinor: monthly,
      });
      continue;
    }

    if (rule.accountNature === "CONTINUOUS_VARIABLE") {
      const monthly = empty12Months();
      for (const mIdx of nextActiveMonthIndices) {
        monthly[mIdx] = simpleAvg;
      }
      const deltaStr = projectedTotal > 0n
        ? (() => {
          const bps = Number(
            divideBigIntRoundHalfUp(
              (realizedTotal - projectedTotal) * 10_000n,
              projectedTotal,
            ),
          );
          const pct = (Math.abs(bps) / 100).toFixed(1).replace(".", ",");
          return bps >= 0
            ? `${pct}% acima do projetado`
            : `${pct}% abaixo do projetado`;
        })()
        : "sem projeção anterior";

      suggestions.push({
        itemKind: rule.entryKind,
        sourceType: "RECURRENCE_SUGGESTION",
        recurrenceRuleId: rule.id,
        commitmentId: null,
        categoryId: rule.categoryId,
        subcategoryId: rule.subcategoryId,
        label: rule.description,
        accountNature: "CONTINUOUS_VARIABLE",
        currencyCode: rule.currencyCode,
        previousCycleProjectedMinor: projectedTotal,
        previousCycleRealizedMinor: realizedTotal,
        previousCycleMonthlyAvgMinor: simpleAvg,
        previousCycleOccurrencesCount: settledEntries.length,
        suggestionReasonCode: "CONTINUOUS_VARIABLE_AVG",
        suggestionExplanation: `Sugerido ${
          formatMoney(simpleAvg, rule.currencyCode)
        }/mês com base na média realizada nos ${activeMonthsCount} meses ativos em ${closingYear} (total de ${
          formatMoney(realizedTotal, rule.currencyCode)
        }, ${deltaStr}).`,
        reviewStatus: "PENDING_REVIEW",
        monthlySuggestedMinor: monthly,
      });
      continue;
    }

    if (rule.accountNature === "FIXED_CONTRACT") {
      const latestSettled = settledEntries[settledEntries.length - 1];
      const latestValue = rule.updatedAfterLastSettlement
        ? rule.defaultAmountMinor
        : latestSettled.settledAmountMinor;

      const monthly = empty12Months();
      for (const slot of nextSlots) {
        const mIdx = slot.competenceDate.month - 1;
        monthly[mIdx] += latestValue;
      }

      suggestions.push({
        itemKind: rule.entryKind,
        sourceType: "RECURRENCE_SUGGESTION",
        recurrenceRuleId: rule.id,
        commitmentId: null,
        categoryId: rule.categoryId,
        subcategoryId: rule.subcategoryId,
        label: rule.description,
        accountNature: "FIXED_CONTRACT",
        currencyCode: rule.currencyCode,
        previousCycleProjectedMinor: projectedTotal,
        previousCycleRealizedMinor: realizedTotal,
        previousCycleMonthlyAvgMinor: simpleAvg,
        previousCycleOccurrencesCount: settledEntries.length,
        suggestionReasonCode: "FIXED_CONTRACT_LATEST",
        suggestionExplanation: `Sugerido ${
          formatMoney(latestValue, rule.currencyCode)
        } por ocorrência considerando o valor contratual vigente mais recente em ${closingYear} (não utilizada média simples de ${
          formatMoney(simpleAvg, rule.currencyCode)
        }).`,
        reviewStatus: "PENDING_REVIEW",
        monthlySuggestedMinor: monthly,
      });
      continue;
    }

    if (rule.accountNature === "ANNUAL_PERIODIC") {
      const monthly = empty12Months();
      const monthNames: string[] = [];
      let annualTotal = 0n;

      for (let m = 0; m < 12; m++) {
        if (realizedByMonth[m] > 0n) {
          monthly[m] = realizedByMonth[m];
          annualTotal += realizedByMonth[m];
          monthNames.push(MONTH_NAMES_PT[m]);
        }
      }

      suggestions.push({
        itemKind: rule.entryKind,
        sourceType: "RECURRENCE_SUGGESTION",
        recurrenceRuleId: rule.id,
        commitmentId: null,
        categoryId: rule.categoryId,
        subcategoryId: rule.subcategoryId,
        label: rule.description,
        accountNature: "ANNUAL_PERIODIC",
        currencyCode: rule.currencyCode,
        previousCycleProjectedMinor: projectedTotal,
        previousCycleRealizedMinor: realizedTotal,
        previousCycleMonthlyAvgMinor: simpleAvg,
        previousCycleOccurrencesCount: settledEntries.length,
        suggestionReasonCode: "ANNUAL_PERIODIC_CONCENTRATED",
        suggestionExplanation: `Sugerido ${
          formatMoney(annualTotal, rule.currencyCode)
        } concentrado exclusivamente em ${
          monthNames.join(", ")
        }/${nextYear}, preservando a periodicidade observada em ${closingYear} (sem diluição em despesa mensal).`,
        reviewStatus: "PENDING_REVIEW",
        monthlySuggestedMinor: monthly,
      });

      if (includeReserveSuggestions && annualTotal > 0n) {
        const monthlyReserve = divideBigIntRoundHalfUp(annualTotal, 12n);
        const reserveMonths = Array.from({ length: 12 }, () => monthlyReserve);
        suggestions.push({
          itemKind: "PLANNED_RESERVE",
          sourceType: "PLANNED_RESERVE",
          recurrenceRuleId: null,
          commitmentId: null,
          categoryId: rule.categoryId,
          subcategoryId: rule.subcategoryId,
          label: `Reserva preparatória: ${rule.description}`,
          accountNature: "ANNUAL_PERIODIC",
          currencyCode: rule.currencyCode,
          previousCycleProjectedMinor: 0n,
          previousCycleRealizedMinor: 0n,
          previousCycleMonthlyAvgMinor: 0n,
          previousCycleOccurrencesCount: 0,
          suggestionReasonCode: "ANNUAL_RESERVE_SUGGESTION",
          suggestionExplanation: `Sugestão opcional de reserva mensal de ${
            formatMoney(monthlyReserve, rule.currencyCode)
          }/mês para provisionar "${rule.description}" em ${nextYear}, sem contabilizar como despesa no DRE.`,
          reviewStatus: "PENDING_REVIEW",
          monthlySuggestedMinor: reserveMonths,
        });
      }
      continue;
    }

    // SEASONAL
    const seasonalMonths = empty12Months();
    const activeNames: string[] = [];
    for (let m = 0; m < 12; m++) {
      if (realizedByMonth[m] > 0n) {
        seasonalMonths[m] = realizedByMonth[m];
        activeNames.push(MONTH_NAMES_PT[m]);
      }
    }

    suggestions.push({
      itemKind: rule.entryKind,
      sourceType: "RECURRENCE_SUGGESTION",
      recurrenceRuleId: rule.id,
      commitmentId: null,
      categoryId: rule.categoryId,
      subcategoryId: rule.subcategoryId,
      label: rule.description,
      accountNature: "SEASONAL",
      currencyCode: rule.currencyCode,
      previousCycleProjectedMinor: projectedTotal,
      previousCycleRealizedMinor: realizedTotal,
      previousCycleMonthlyAvgMinor: simpleAvg,
      previousCycleOccurrencesCount: settledEntries.length,
      suggestionReasonCode: "SEASONAL_HISTORICAL_MONTHS",
      suggestionExplanation: `Sugerido exclusivamente para ${
        activeNames.join(", ")
      }/${nextYear}, acompanhando os meses sazonais registrados em ${closingYear}.`,
      reviewStatus: "PENDING_REVIEW",
      monthlySuggestedMinor: seasonalMonths,
    });
  }

  // Limited Commitments carryover (RF-030.7) — NEVER calculated by average!
  for (const comm of commitments) {
    const monthly = empty12Months();
    for (const inst of comm.nextYearInstallments) {
      const mIdx = monthIndexFromIso(inst.competenceDate);
      if (mIdx >= 0 && mIdx < 12) {
        monthly[mIdx] += inst.amountMinor;
      }
    }

    const commEntriesInClosing = closingYearEntries.filter((e) =>
      e.commitmentId === comm.id
    );
    let prevProj = 0n;
    let prevReal = 0n;
    let prevCount = 0;
    for (const e of commEntriesInClosing) {
      if (e.status !== "CANCELLED") prevProj += e.plannedAmountMinor;
      if (e.settledAmountMinor > 0n) {
        prevReal += e.settledAmountMinor;
        prevCount += 1;
      }
    }

    const remainingCount = comm.nextYearInstallments.length;
    const explanation = remainingCount > 0
      ? `Transportadas exclusivamente as ${remainingCount} parcelas restantes de "${comm.name}" em seus vencimentos originais de ${nextYear} (sem cálculo por média).`
      : `Compromisso "${comm.name}" encerrado em ${closingYear} — ${
        formatMoney(0n, comm.currencyCode)
      } projetado para ${nextYear}.`;

    suggestions.push({
      itemKind: comm.direction === "RECEIVABLE" ? "INCOME" : "EXPENSE",
      sourceType: "COMMITMENT_CARRYOVER",
      recurrenceRuleId: null,
      commitmentId: comm.id,
      categoryId: comm.categoryId,
      subcategoryId: comm.subcategoryId,
      label: comm.name,
      accountNature: "LIMITED_COMMITMENT",
      currencyCode: comm.currencyCode,
      previousCycleProjectedMinor: prevProj,
      previousCycleRealizedMinor: prevReal,
      previousCycleMonthlyAvgMinor: 0n,
      previousCycleOccurrencesCount: prevCount,
      suggestionReasonCode: remainingCount > 0
        ? "COMMITMENT_CARRYOVER"
        : "COMMITMENT_COMPLETED",
      suggestionExplanation: explanation,
      reviewStatus: "ACCEPTED",
      monthlySuggestedMinor: monthly,
    });
  }

  return suggestions;
}

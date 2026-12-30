import type {
  AppliedExchangeRateDto,
  CashFlowGroupBy,
  ProjectedCashFlowDayDto,
  ProjectedCashFlowDto,
  ProjectedCashFlowEventDto,
  RealizedCashFlowDto,
  RealizedCashFlowPeriodDto,
} from "@finance/contracts";
import {
  CivilDate,
  daysInMonth,
  generateRecurrenceSlots,
  type RecurrenceCalendarSpec,
} from "@finance/money";
import {
  type IgnoredOccurrenceRef,
  shouldSkipSlotDueToIgnoredOccurrence,
} from "../../planning/domain/recurrence-calculator.ts";

export interface RealizedMovementRecord {
  readonly id: string;
  readonly contextId: string;
  readonly accountId: string;
  readonly movementType: string;
  readonly direction: "IN" | "OUT";
  readonly movementDate: string; // YYYY-MM-DD
  readonly convertedAmountMinor: bigint;
  readonly transferId: string | null;
}

export interface TransferScopeEndpoints {
  readonly transferId: string;
  readonly sourceContextId: string;
  readonly targetContextId: string;
  readonly sourceAccountId: string;
  readonly targetAccountId: string;
}

export interface ProjectedEntryInput {
  readonly id: string;
  readonly contextId: string;
  readonly contextName: string;
  readonly entryKind: "INCOME" | "EXPENSE";
  readonly description: string;
  readonly dueDate: string;
  readonly remainingOriginalMinor: bigint;
  readonly originalCurrencyCode: string;
  readonly remainingConvertedMinor: bigint;
  readonly categoryName: string | null;
}

export interface ProjectedRecurrenceRuleInput {
  readonly id: string;
  readonly contextId: string;
  readonly contextName: string;
  readonly entryKind: "INCOME" | "EXPENSE";
  readonly description: string;
  readonly defaultAmountOriginalMinor: bigint;
  readonly originalCurrencyCode: string;
  readonly defaultAmountConvertedMinor: bigint;
  readonly amountMode?: "FIXED" | "PERCENTAGE_OF_REVENUE";
  readonly categoryName: string | null;
  readonly frequency: RecurrenceCalendarSpec["frequency"];
  readonly customIntervalUnit: "DAY" | "WEEK" | "MONTH" | null;
  readonly customIntervalValue: number | null;
  readonly nominalDay: number | null;
  readonly semiMonthlySecondDay: number | null;
  readonly weekday: number | null;
  readonly shortMonthPolicy: "LAST_CALENDAR_DAY" | "LAST_BUSINESS_DAY";
  readonly weekendPolicy: "KEEP" | "PREVIOUS_FRIDAY" | "NEXT_MONDAY";
  readonly startDate: string;
  readonly endDate: string | null;
}

export interface ProjectedCardInvoiceInput {
  readonly invoiceId: string;
  readonly contextId: string;
  readonly contextName: string;
  readonly cardName: string;
  readonly referenceYearMonth: string;
  readonly dueDate: string;
  readonly remainingOriginalMinor: bigint;
  readonly originalCurrencyCode: string;
  readonly remainingConvertedMinor: bigint;
}

export interface ProjectedReserveScheduleInput {
  readonly scheduleId: string;
  readonly contextId: string;
  readonly contextName: string;
  readonly reserveName: string;
  readonly plannedAmountOriginalMinor: bigint;
  readonly originalCurrencyCode: string;
  readonly plannedAmountConvertedMinor: bigint;
  readonly frequency: RecurrenceCalendarSpec["frequency"];
  readonly customIntervalUnit: "DAY" | "WEEK" | "MONTH" | null;
  readonly customIntervalValue: number | null;
  readonly nominalDay: number;
  readonly semiMonthlySecondDay: number | null;
  readonly shortMonthPolicy: "LAST_CALENDAR_DAY" | "LAST_BUSINESS_DAY";
  readonly weekendPolicy: "KEEP" | "PREVIOUS_FRIDAY" | "NEXT_MONDAY";
  readonly startDate: string;
  readonly endDate: string | null;
  readonly skippedOccurrenceKeys: readonly string[];
}

function formatBrDateShort(d: CivilDate): string {
  return `${String(d.day).padStart(2, "0")}/${
    String(d.month).padStart(2, "0")
  }`;
}

function formatBrDateFull(d: CivilDate): string {
  return `${formatBrDateShort(d)}/${d.year}`;
}

function enumerateBuckets(
  from: CivilDate,
  to: CivilDate,
  groupBy: CashFlowGroupBy,
): Array<{
  key: string;
  label: string;
  startDate: string;
  endDate: string;
}> {
  if (from.compare(to) > 0) return [];
  const buckets: Array<{
    key: string;
    label: string;
    startDate: string;
    endDate: string;
  }> = [];

  if (groupBy === "DAY") {
    let cur = from;
    while (cur.compare(to) <= 0) {
      const s = cur.toString();
      buckets.push({
        key: s,
        label: formatBrDateFull(cur),
        startDate: s,
        endDate: s,
      });
      cur = cur.addDays(1);
    }
    return buckets;
  }

  if (groupBy === "WEEK") {
    const dow = from.dayOfWeek(); // 0=Sun, 1=Mon..6=Sat
    const backToMonday = dow === 0 ? -6 : 1 - dow;
    let weekStart = from.addDays(backToMonday);
    while (weekStart.compare(to) <= 0) {
      const weekEnd = weekStart.addDays(6);
      const clippedStart = weekStart.compare(from) < 0 ? from : weekStart;
      const clippedEnd = weekEnd.compare(to) > 0 ? to : weekEnd;
      buckets.push({
        key: weekStart.toString(),
        label: `${formatBrDateShort(clippedStart)} - ${
          formatBrDateShort(clippedEnd)
        }`,
        startDate: clippedStart.toString(),
        endDate: clippedEnd.toString(),
      });
      weekStart = weekStart.addDays(7);
    }
    return buckets;
  }

  // MONTH
  let curYear = from.year;
  let curMonth = from.month;
  while (
    curYear < to.year || (curYear === to.year && curMonth <= to.month)
  ) {
    const ym = `${String(curYear).padStart(4, "0")}-${
      String(curMonth).padStart(2, "0")
    }`;
    const monthStart = CivilDate.fromParts(curYear, curMonth, 1);
    const monthEnd = CivilDate.fromParts(
      curYear,
      curMonth,
      daysInMonth(curYear, curMonth),
    );
    const clippedStart = monthStart.compare(from) < 0 ? from : monthStart;
    const clippedEnd = monthEnd.compare(to) > 0 ? to : monthEnd;
    buckets.push({
      key: ym,
      label: `${String(curMonth).padStart(2, "0")}/${curYear}`,
      startDate: clippedStart.toString(),
      endDate: clippedEnd.toString(),
    });
    curMonth += 1;
    if (curMonth > 12) {
      curMonth = 1;
      curYear += 1;
    }
  }
  return buckets;
}

function getBucketKey(dateStr: string, groupBy: CashFlowGroupBy): string {
  if (groupBy === "DAY") return dateStr;
  if (groupBy === "MONTH") return dateStr.slice(0, 7);
  const d = CivilDate.parse(dateStr);
  const dow = d.dayOfWeek();
  const backToMonday = dow === 0 ? -6 : 1 - dow;
  return d.addDays(backToMonday).toString();
}

/**
 * Pure BigInt Realized Cash Flow Engine (RF-060, RF-065, ADR-022).
 * Eliminates transfers dynamically only when both source & destination belong to the selected scope.
 */
export function buildRealizedCashFlow(params: {
  organizationId: string;
  selectedContextIds: readonly string[];
  selectedAccountIds?: readonly string[];
  currencyCode: string;
  from: string;
  to: string;
  groupBy: CashFlowGroupBy;
  openingBalanceMinor: bigint;
  movements: readonly RealizedMovementRecord[];
  transfers: ReadonlyMap<string, TransferScopeEndpoints>;
  appliedRates: readonly AppliedExchangeRateDto[];
}): RealizedCashFlowDto {
  const ctxSet = new Set(params.selectedContextIds);
  const accSet = params.selectedAccountIds &&
      params.selectedAccountIds.length > 0
    ? new Set(params.selectedAccountIds)
    : null;

  const isEndpointInScope = (contextId: string, accountId: string): boolean => {
    if (!ctxSet.has(contextId)) return false;
    if (accSet && !accSet.has(accountId)) return false;
    return true;
  };

  const buckets = enumerateBuckets(
    CivilDate.parse(params.from),
    CivilDate.parse(params.to),
    params.groupBy,
  );
  const accMap = new Map<string, { inflows: bigint; outflows: bigint }>();
  for (const b of buckets) {
    accMap.set(b.key, { inflows: 0n, outflows: 0n });
  }

  let totalInflows = 0n;
  let totalOutflows = 0n;
  let eliminatedTransfers = 0n;

  for (const m of params.movements) {
    if (m.movementDate < params.from || m.movementDate > params.to) continue;
    if (!isEndpointInScope(m.contextId, m.accountId)) continue;

    if (m.transferId) {
      const tr = params.transfers.get(m.transferId);
      if (
        tr &&
        isEndpointInScope(tr.sourceContextId, tr.sourceAccountId) &&
        isEndpointInScope(tr.targetContextId, tr.targetAccountId)
      ) {
        if (m.direction === "OUT" && m.movementType === "TRANSFER_OUT") {
          eliminatedTransfers += m.convertedAmountMinor;
        }
        continue;
      }
    }

    const key = getBucketKey(m.movementDate, params.groupBy);
    const bucket = accMap.get(key);
    if (!bucket) continue;

    if (m.direction === "IN") {
      bucket.inflows += m.convertedAmountMinor;
      totalInflows += m.convertedAmountMinor;
    } else {
      bucket.outflows += m.convertedAmountMinor;
      totalOutflows += m.convertedAmountMinor;
    }
  }

  let running = params.openingBalanceMinor;
  const periods: RealizedCashFlowPeriodDto[] = buckets.map((b) => {
    const sums = accMap.get(b.key)!;
    const opening = running;
    const net = sums.inflows - sums.outflows;
    const closing = opening + net;
    running = closing;
    return {
      periodKey: b.key,
      label: b.label,
      startDate: b.startDate,
      endDate: b.endDate,
      openingBalanceMinor: Number(opening),
      inflowsMinor: Number(sums.inflows),
      outflowsMinor: Number(sums.outflows),
      netCashMinor: Number(net),
      closingBalanceMinor: Number(closing),
    };
  });

  const netGeneration = totalInflows - totalOutflows;
  return {
    organizationId: params.organizationId,
    contextIds: [...params.selectedContextIds],
    currencyCode: params.currencyCode,
    from: params.from,
    to: params.to,
    groupBy: params.groupBy,
    openingBalanceMinor: Number(params.openingBalanceMinor),
    totalInflowsMinor: Number(totalInflows),
    totalOutflowsMinor: Number(totalOutflows),
    netCashGenerationMinor: Number(netGeneration),
    closingBalanceMinor: Number(params.openingBalanceMinor + netGeneration),
    eliminatedTransfersMinor: Number(eliminatedTransfers),
    periods,
    appliedRates: [...params.appliedRates],
    missingExchangeRates: [],
    warnings: [],
  };
}

/**
 * Pure BigInt 30-365 day Projected Cash Flow Engine (RF-061, RF-062, PD-04, ADR-021).
 */
export function buildProjectedCashFlow(params: {
  organizationId: string;
  contextIds: readonly string[];
  currencyCode: string;
  asOfDate: string; // YYYY-MM-DD (Day 0)
  horizonDays: number;
  includeOverdueOnDayZero: boolean;
  includeReserveProjection: boolean;
  startingBankBalanceMinor: bigint;
  startingReservedBalanceMinor: bigint;
  openEntries: readonly ProjectedEntryInput[];
  activeRecurrences: readonly ProjectedRecurrenceRuleInput[];
  existingRecurrenceEntryKeys: ReadonlySet<string>; // `${ruleId}::${occurrenceKey}`
  ignoredOccurrencesByRuleId?: ReadonlyMap<
    string,
    readonly IgnoredOccurrenceRef[]
  >;
  cardInvoices: readonly ProjectedCardInvoiceInput[];
  reserveSchedules: readonly ProjectedReserveScheduleInput[];
  existingReserveScheduleKeys: ReadonlySet<string>; // `${scheduleId}::${occurrenceKey}`
  overrideVirtualRecurrenceAmounts?: ReadonlyMap<
    string,
    { readonly originalMinor: bigint; readonly convertedMinor: bigint }
  >;
  appliedRates: readonly AppliedExchangeRateDto[];
}): ProjectedCashFlowDto {
  const start = CivilDate.parse(params.asOfDate);
  const end = start.addDays(params.horizonDays);
  const endDateStr = end.toString();

  const eventsByDate = new Map<string, ProjectedCashFlowEventDto[]>();
  for (let d = 0; d <= params.horizonDays; d++) {
    eventsByDate.set(start.addDays(d).toString(), []);
  }

  const pushEvent = (
    dateKey: string,
    evt: ProjectedCashFlowEventDto,
  ) => {
    const list = eventsByDate.get(dateKey);
    if (list) list.push(evt);
  };

  // 1. Open financial entries (PENDING / PARTIALLY_SETTLED / PLANNED)
  for (const e of params.openEntries) {
    if (e.remainingConvertedMinor <= 0n) continue;
    const isOverdue = e.dueDate < params.asOfDate;
    if (isOverdue && !params.includeOverdueOnDayZero) continue;
    if (e.dueDate > endDateStr) continue;

    const targetDate = isOverdue ? params.asOfDate : e.dueDate;
    pushEvent(targetDate, {
      sourceType: "FINANCIAL_ENTRY",
      sourceId: e.id,
      contextId: e.contextId,
      contextName: e.contextName,
      title: e.description,
      dueDate: e.dueDate,
      isOverdueCarriedToDayZero: isOverdue,
      direction: e.entryKind === "INCOME" ? "IN" : "OUT",
      amountMinor: Number(e.remainingOriginalMinor),
      originalCurrencyCode: e.originalCurrencyCode,
      convertedAmountMinor: Number(e.remainingConvertedMinor),
      categoryName: e.categoryName,
    });
  }

  // 2. Virtual recurrence slots beyond materialized entries (ADR-021 & ADR-031)
  for (const r of params.activeRecurrences) {
    const isIndexed = r.amountMode === "PERCENTAGE_OF_REVENUE";
    if (!isIndexed && r.defaultAmountConvertedMinor <= 0n) continue;
    const slots = generateRecurrenceSlots(
      {
        frequency: r.frequency,
        customIntervalUnit: r.customIntervalUnit,
        customIntervalValue: r.customIntervalValue,
        nominalDay: r.nominalDay,
        semiMonthlySecondDay: r.semiMonthlySecondDay,
        weekday: r.weekday,
        shortMonthPolicy: r.shortMonthPolicy,
        weekendPolicy: r.weekendPolicy,
        startDate: CivilDate.parse(r.startDate),
        endDate: r.endDate ? CivilDate.parse(r.endDate) : null,
      },
      start,
      end,
    );

    for (const slot of slots) {
      const dueStr = slot.dueDate.toString();
      if (dueStr < params.asOfDate || dueStr > endDateStr) continue;
      const occKey = `${r.id}::${slot.occurrenceKey}`;
      if (params.existingRecurrenceEntryKeys.has(occKey)) {
        continue;
      }
      const ignoredForRule = params.ignoredOccurrencesByRuleId?.get(r.id);
      if (
        ignoredForRule &&
        shouldSkipSlotDueToIgnoredOccurrence({
          frequency: r.frequency,
          customIntervalUnit: r.customIntervalUnit,
          customIntervalValue: r.customIntervalValue,
          slot: {
            occurrenceKey: slot.occurrenceKey,
            competenceDate: slot.competenceDate.toString(),
            dueDate: dueStr,
          },
          ignoredOccurrences: ignoredForRule,
        })
      ) {
        continue;
      }

      const overrideAmt = params.overrideVirtualRecurrenceAmounts?.get(occKey);
      const origMinor = isIndexed
        ? (overrideAmt?.originalMinor ?? 0n)
        : r.defaultAmountOriginalMinor;
      const convMinor = isIndexed
        ? (overrideAmt?.convertedMinor ?? 0n)
        : r.defaultAmountConvertedMinor;
      if (convMinor <= 0n) continue;

      pushEvent(dueStr, {
        sourceType: "VIRTUAL_RECURRENCE",
        sourceId: r.id,
        contextId: r.contextId,
        contextName: r.contextName,
        title: r.description,
        dueDate: dueStr,
        isOverdueCarriedToDayZero: false,
        direction: r.entryKind === "INCOME" ? "IN" : "OUT",
        amountMinor: Number(origMinor),
        originalCurrencyCode: r.originalCurrencyCode,
        convertedAmountMinor: Number(convMinor),
        categoryName: r.categoryName,
      });
    }
  }

  // 3. Credit card invoices strictly by remaining balance on invoice.dueDate (RF-061 item 4)
  for (const inv of params.cardInvoices) {
    if (inv.remainingConvertedMinor <= 0n) continue;
    const isOverdue = inv.dueDate < params.asOfDate;
    if (isOverdue && !params.includeOverdueOnDayZero) continue;
    if (inv.dueDate > endDateStr) continue;

    const targetDate = isOverdue ? params.asOfDate : inv.dueDate;
    pushEvent(targetDate, {
      sourceType: "CREDIT_CARD_INVOICE",
      sourceId: inv.invoiceId,
      contextId: inv.contextId,
      contextName: inv.contextName,
      title: `Fatura ${inv.cardName} (${inv.referenceYearMonth})`,
      dueDate: inv.dueDate,
      isOverdueCarriedToDayZero: isOverdue,
      direction: "OUT",
      amountMinor: Number(inv.remainingOriginalMinor),
      originalCurrencyCode: inv.originalCurrencyCode,
      convertedAmountMinor: Number(inv.remainingConvertedMinor),
      categoryName: "Cartão de Crédito",
    });
  }

  // 4. Parallel reserve schedules for Free Balance curve (PD-04)
  if (params.includeReserveProjection) {
    for (const sch of params.reserveSchedules) {
      if (sch.plannedAmountConvertedMinor <= 0n) continue;
      const skipped = new Set(sch.skippedOccurrenceKeys);
      const slots = generateRecurrenceSlots(
        {
          frequency: sch.frequency,
          customIntervalUnit: sch.customIntervalUnit,
          customIntervalValue: sch.customIntervalValue,
          nominalDay: sch.nominalDay,
          semiMonthlySecondDay: sch.semiMonthlySecondDay,
          shortMonthPolicy: sch.shortMonthPolicy,
          weekendPolicy: sch.weekendPolicy,
          startDate: CivilDate.parse(sch.startDate),
          endDate: sch.endDate ? CivilDate.parse(sch.endDate) : null,
        },
        start,
        end,
      );

      for (const slot of slots) {
        const dueStr = slot.dueDate.toString();
        if (dueStr < params.asOfDate || dueStr > endDateStr) continue;
        if (skipped.has(slot.occurrenceKey)) continue;
        if (
          params.existingReserveScheduleKeys.has(
            `${sch.scheduleId}::${slot.occurrenceKey}`,
          )
        ) {
          continue;
        }

        pushEvent(dueStr, {
          sourceType: "RESERVE_SCHEDULE",
          sourceId: sch.scheduleId,
          contextId: sch.contextId,
          contextName: sch.contextName,
          title: `Aporte programado: ${sch.reserveName}`,
          dueDate: dueStr,
          isOverdueCarriedToDayZero: false,
          direction: "RESERVE_CONTRIBUTION",
          amountMinor: Number(sch.plannedAmountOriginalMinor),
          originalCurrencyCode: sch.originalCurrencyCode,
          convertedAmountMinor: Number(sch.plannedAmountConvertedMinor),
          categoryName: "Reserva Financeira",
        });
      }
    }
  }

  let runningBank = params.startingBankBalanceMinor;
  let runningReserved = params.includeReserveProjection
    ? params.startingReservedBalanceMinor
    : 0n;
  let totalInflows = 0n;
  let totalOutflows = 0n;

  let negativeDaysCount = 0;
  let firstNegativeDate: string | null = null;
  let lowestBankBalanceMinor = runningBank;
  let lowestBankBalanceDate = params.asOfDate;
  let uncoveredReserveDaysCount = 0;
  let firstUncoveredReserveDate: string | null = null;

  const days: ProjectedCashFlowDayDto[] = [];

  for (let d = 0; d <= params.horizonDays; d++) {
    const dateStr = start.addDays(d).toString();
    const dayEvents = eventsByDate.get(dateStr) ?? [];

    let dayInflows = 0n;
    let dayOutflows = 0n;
    let dayReserveAdds = 0n;

    for (const ev of dayEvents) {
      const amt = BigInt(ev.convertedAmountMinor);
      if (ev.direction === "IN") dayInflows += amt;
      else if (ev.direction === "OUT") dayOutflows += amt;
      else dayReserveAdds += amt;
    }

    totalInflows += dayInflows;
    totalOutflows += dayOutflows;

    const netDay = dayInflows - dayOutflows;
    runningBank += netDay;
    if (params.includeReserveProjection) {
      runningReserved += dayReserveAdds;
    }
    const runningFree = runningBank - runningReserved;

    const isNegBank = runningBank < 0n;
    const isUncovered = params.includeReserveProjection && runningFree < 0n;

    if (isNegBank) {
      negativeDaysCount += 1;
      if (!firstNegativeDate) firstNegativeDate = dateStr;
    }
    if (runningBank < lowestBankBalanceMinor) {
      lowestBankBalanceMinor = runningBank;
      lowestBankBalanceDate = dateStr;
    }
    if (isUncovered) {
      uncoveredReserveDaysCount += 1;
      if (!firstUncoveredReserveDate) firstUncoveredReserveDate = dateStr;
    }

    days.push({
      date: dateStr,
      dayOffset: d,
      inflowsMinor: Number(dayInflows),
      outflowsMinor: Number(dayOutflows),
      netDayMinor: Number(netDay),
      projectedBankBalanceMinor: Number(runningBank),
      projectedReservedBalanceMinor: Number(runningReserved),
      projectedFreeBalanceMinor: Number(runningFree),
      isNegativeBankBalance: isNegBank,
      isUncoveredReserveRisk: isUncovered,
      events: dayEvents,
    });
  }

  const positiveStartBank = params.startingBankBalanceMinor > 0n
    ? params.startingBankBalanceMinor
    : 0n;
  const breakEvenRequired = totalOutflows > positiveStartBank
    ? totalOutflows - positiveStartBank
    : 0n;

  const startingFree = params.startingBankBalanceMinor -
    (params.includeReserveProjection
      ? params.startingReservedBalanceMinor
      : 0n);

  return {
    organizationId: params.organizationId,
    contextIds: [...params.contextIds],
    currencyCode: params.currencyCode,
    asOfDate: params.asOfDate,
    horizonDays: params.horizonDays,
    endDate: endDateStr,
    startingBankBalanceMinor: Number(params.startingBankBalanceMinor),
    startingReservedBalanceMinor: Number(
      params.includeReserveProjection
        ? params.startingReservedBalanceMinor
        : 0n,
    ),
    startingFreeBalanceMinor: Number(startingFree),
    totalProjectedInflowsMinor: Number(totalInflows),
    totalProjectedOutflowsMinor: Number(totalOutflows),
    endingProjectedBankBalanceMinor: Number(runningBank),
    endingProjectedFreeBalanceMinor: Number(runningBank - runningReserved),
    breakEvenInflowsRequiredMinor: Number(breakEvenRequired),
    totalOutflowsCoverageTargetMinor: Number(totalOutflows),
    negativeRisk: {
      hasNegativeDays: negativeDaysCount > 0,
      negativeDaysCount,
      firstNegativeDate,
      lowestBankBalanceMinor: Number(lowestBankBalanceMinor),
      lowestBankBalanceDate,
      uncoveredReserveDaysCount,
      firstUncoveredReserveDate,
    },
    days,
    appliedRates: [...params.appliedRates],
    missingExchangeRates: [],
    warnings: [],
  };
}

import type {
  ConsolidatedContextDetailDto,
  ConsolidatedReportDto,
  ConsolidatedReportQuery,
  ContextFourBalancesSummaryDto,
  DashboardQuery,
  DreDrillDownDto,
  DreDrillDownQuery,
  DreGranularity,
  DreMode,
  DreQuery,
  DreReportDto,
  ExecutiveDashboardDto,
  ExportCsvRequest,
  ExportPdfSnapshotRequest,
  FinancialWarning,
  FxConsolidationMode,
  MissingExchangeRateDto,
  PermissionCode,
  PrintReportSnapshotDto,
  ProactiveAlertDto,
  ProjectedCashFlowDto,
  ProjectedCashFlowQuery,
  RealizedCashFlowDto,
  RealizedCashFlowQuery,
  YearOverYearComparisonDto,
  YoyComparisonQuery,
} from "@finance/contracts";
import {
  CivilDate,
  computeIndexedAmountMinor,
  convertMoney,
  CurrencyRegistry,
  daysInMonth,
  ExchangeRate,
  generateRecurrenceSlots,
  Money,
} from "@finance/money";
import { eq } from "drizzle-orm";
import type { AuthorizationService } from "../../../shared/application/authorization.ts";
import { shouldSkipSlotDueToIgnoredOccurrence } from "../../planning/domain/recurrence-calculator.ts";
import type {
  TenantTransaction,
  UnitOfWork,
} from "../../../shared/application/unit-of-work.ts";
import { type ClockPort, SystemClock } from "../../../shared/domain/clock.ts";
import {
  DomainInvariantError,
  ForbiddenError,
  ResourceNotFoundError,
} from "../../../shared/domain/errors.ts";
import type { AuditService } from "../../audit/application/audit-service.ts";
import type { CurrencyService } from "../../currency/application/currency-service.ts";
import { organizations, users } from "../../identity/infrastructure/schema.ts";
import { enumerateYearMonths } from "../../planning/domain/projection-engine.ts";
import {
  formatPostPaymentDivergenceMessagePT,
  resolveRevenueEntryBaseContributionMinor,
} from "../../planning/domain/revenue-indexation-engine.ts";
import type { BalanceSummaryService } from "../../reserves/application/balance-summary-service.ts";
import {
  type BudgetUsageCandidate,
  evaluateBudgetAlerts,
} from "../domain/budget-alert-evaluator.ts";
import {
  buildProjectedCashFlow,
  buildRealizedCashFlow,
  type TransferScopeEndpoints,
} from "../domain/cash-flow-engine.ts";
import {
  buildDreDrillDown,
  buildDreReport,
  computeDistributionSlices,
  computeEffectiveEntryDreAmount,
  computeNetMarginBps,
  type DreBudgetRecord,
  type DreCardItemRecord,
  type DreEntryRecord,
} from "../domain/dre-engine.ts";
import {
  serializeConsolidatedToCsv,
  serializeDreToCsv,
  serializeProjectedCashFlowToCsv,
  serializeRealizedCashFlowToCsv,
  serializeYoyToCsv,
} from "../domain/export-csv-builder.ts";
import {
  buildYoyComparison,
  computePercentDeltaBps,
} from "../domain/yoy-engine.ts";
import { FxBatchResolver } from "./fx-batch-resolver.ts";
import type {
  ReportingContextRef,
  ReportingRepositoryPort,
} from "./reporting-repository-port.ts";

function parseCommaList(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function monthBounds(ym: string): { start: string; end: string } {
  const [y, m] = ym.split("-").map(Number);
  return {
    start: `${ym}-01`,
    end: CivilDate.fromParts(y, m, daysInMonth(y, m)).toString(),
  };
}

function addCalendarMonthsYm(ym: string, offset: number): string {
  const [y, m] = ym.split("-").map(Number);
  const idx = y * 12 + (m - 1) + offset;
  const ny = Math.floor(idx / 12);
  const nm = ((idx % 12) + 12) % 12 + 1;
  return `${String(ny).padStart(4, "0")}-${String(nm).padStart(2, "0")}`;
}

export class ReportingService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly authz: AuthorizationService,
    private readonly audit: AuditService,
    private readonly currencyService: CurrencyService,
    private readonly balanceSummaryService: BalanceSummaryService,
    private readonly repo: ReportingRepositoryPort,
    private readonly clock: ClockPort = new SystemClock(),
  ) {}

  private async resolveOrgAndContextsInTx(
    tx: TenantTransaction,
    requestedIds: readonly string[],
    requiredPermission: PermissionCode,
  ): Promise<{
    orgName: string;
    baseCurrencyCode: string;
    contexts: ReportingContextRef[];
  }> {
    const [orgRows, orgContexts, access] = await Promise.all([
      tx.db
        .select({
          name: organizations.name,
          baseCurrencyCode: organizations.baseCurrencyCode,
        })
        .from(organizations)
        .where(eq(organizations.id, tx.organizationId))
        .limit(1),
      this.repo.listOrgContextsInTx(tx),
      this.authz.listAuthorizedContextIds(tx, requiredPermission),
    ]);

    const org = orgRows[0];
    if (!org) {
      throw new ResourceNotFoundError("Organização não encontrada.");
    }

    const orgCtxMap = new Map(orgContexts.map((c) => [c.id, c]));
    const allowedSet = new Set(access.contextIds);

    let selected: ReportingContextRef[];
    if (requestedIds.length > 0) {
      selected = [];
      const seen = new Set<string>();
      for (const reqId of requestedIds) {
        if (seen.has(reqId)) continue;
        seen.add(reqId);
        const found = orgCtxMap.get(reqId);
        if (!found) {
          await this.audit.recordSecurityEvent({
            organizationId: tx.organizationId,
            actorUserId: tx.userId,
            action: "ANOMALOUS_RESOURCE_ACCESS",
            entityType: "financial_context",
            entityId: reqId,
            metadata: { requiredPermission },
          });
          throw new ResourceNotFoundError(
            "Um ou mais contextos financeiros solicitados não foram encontrados.",
          );
        }
        if (!access.isOwner && !allowedSet.has(reqId)) {
          await this.audit.recordSecurityEvent({
            organizationId: tx.organizationId,
            actorUserId: tx.userId,
            action: "ANOMALOUS_RESOURCE_ACCESS",
            entityType: "financial_context",
            entityId: reqId,
            metadata: { requiredPermission },
          });
          throw new ForbiddenError(
            "Você não tem permissão para consultar ou exportar um ou mais contextos solicitados.",
          );
        }
        selected.push(found);
      }
    } else {
      selected = orgContexts.filter((c) =>
        c.status === "ACTIVE" && (access.isOwner || allowedSet.has(c.id))
      );
    }

    if (selected.length === 0) {
      if (requiredPermission === "report:export" && !access.isOwner) {
        throw new ForbiddenError(
          "Você não possui permissão de exportação de relatórios nos contextos disponíveis.",
        );
      }
      throw new ForbiddenError(
        "Nenhum contexto financeiro autorizado disponível para consulta.",
      );
    }

    return {
      orgName: org.name,
      baseCurrencyCode: org.baseCurrencyCode.trim(),
      contexts: selected,
    };
  }

  private resolveTargetCurrency(
    requested: string | undefined,
    contexts: readonly ReportingContextRef[],
    orgBaseCurrency: string,
  ): string {
    if (requested) return CurrencyRegistry.get(requested).code;
    if (contexts.length === 1) return contexts[0].defaultCurrencyCode;
    return orgBaseCurrency;
  }

  private async loadNormalizedDreSourcesInTx(params: {
    tx: TenantTransaction;
    contexts: readonly ReportingContextRef[];
    fromDate: string;
    toDate: string;
    years: readonly number[];
    fx: FxBatchResolver;
    includeBudgets: boolean;
  }): Promise<{
    entries: DreEntryRecord[];
    cardItems: DreCardItemRecord[];
    budgets: DreBudgetRecord[];
  }> {
    const contextIds = params.contexts.map((c) => c.id);
    const ctxMap = new Map(params.contexts.map((c) => [c.id, c]));

    const [cats, ccs, rawEntries, rawCardItems, rawBudgets] = await Promise.all(
      [
        this.repo.listCategoriesInTx(params.tx, contextIds),
        this.repo.listCostCentersInTx(params.tx, contextIds),
        this.repo.listEntriesForCompetenceRangeInTx(
          params.tx,
          contextIds,
          params.fromDate,
          params.toDate,
        ),
        this.repo.listCardItemsForDueRangeInTx(
          params.tx,
          contextIds,
          params.fromDate,
          params.toDate,
        ),
        params.includeBudgets
          ? this.repo.listAnnualBudgetsInTx(params.tx, contextIds, params.years)
          : Promise.resolve([]),
      ],
    );

    const catMap = new Map(cats.map((c) => [c.id, c]));
    const ccMap = new Map(ccs.map((c) => [c.id, c]));

    const entries: DreEntryRecord[] = [];
    for (const e of rawEntries) {
      const cat = catMap.get(e.categoryId);
      const sub = e.subcategoryId ? catMap.get(e.subcategoryId) : undefined;
      const cc = e.costCenterId ? ccMap.get(e.costCenterId) : undefined;
      const rateDate = params.fx.resolveRateDateForYearMonth(
        e.competenceDate.slice(0, 7),
      );
      const ctxName = ctxMap.get(e.contextId)?.name ?? "";
      const [convPlan, convSet] = await Promise.all([
        params.fx.convertMinor(
          e.plannedAmountMinor,
          e.currencyCode,
          rateDate,
          e.dreEligible &&
            e.status !== "CANCELLED" &&
            e.status !== "IGNORED" &&
            e.status !== "SETTLED"
            ? {
              scope: "DRE_LINE",
              contextId: e.contextId,
              contextName: ctxName,
              description: e.description,
            }
            : undefined,
        ),
        params.fx.convertMinor(
          e.settledAmountMinor,
          e.currencyCode,
          rateDate,
          e.dreEligible && e.status === "SETTLED"
            ? {
              scope: "DRE_LINE",
              contextId: e.contextId,
              contextName: ctxName,
              description: e.description,
            }
            : undefined,
        ),
      ]);

      entries.push({
        id: e.id,
        contextId: e.contextId,
        contextName: ctxMap.get(e.contextId)?.name ?? "",
        entryKind: e.entryKind,
        status: e.status,
        description: e.description,
        competenceDate: e.competenceDate,
        plannedAmountMinor: e.plannedAmountMinor,
        settledAmountMinor: e.settledAmountMinor,
        originalCurrencyCode: e.currencyCode,
        convertedPlannedAmountMinor: convPlan,
        convertedSettledAmountMinor: convSet,
        dreEligible: e.dreEligible,
        categoryId: e.categoryId,
        categoryName: cat?.name ?? "Sem categoria",
        subcategoryId: e.subcategoryId,
        subcategoryName: sub?.name ?? null,
        costCenterId: e.costCenterId,
        costCenterName: cc?.name ?? null,
        dreClassification: sub?.dreClassification ??
          cat?.dreClassification ??
          (e.entryKind === "INCOME" ? "GROSS_REVENUE" : "OPERATIONAL_VARIABLE"),
      });
    }

    const cardItems: DreCardItemRecord[] = [];
    for (const ci of rawCardItems) {
      const cat = ci.categoryId ? catMap.get(ci.categoryId) : undefined;
      const sub = ci.subcategoryId ? catMap.get(ci.subcategoryId) : undefined;
      const cc = ci.costCenterId ? ccMap.get(ci.costCenterId) : undefined;
      const rateDate = params.fx.resolveRateDateForYearMonth(
        ci.invoiceDueDate.slice(0, 7),
      );
      const convAmt = await params.fx.convertMinor(
        ci.amountMinor,
        ci.currencyCode,
        rateDate,
        ci.dreEligible && ci.itemStatus === "ACTIVE"
          ? {
            scope: "CREDIT_CARD",
            contextId: ci.contextId,
            contextName: ctxMap.get(ci.contextId)?.name ?? "",
            description: ci.description,
          }
          : undefined,
      );

      cardItems.push({
        id: ci.id,
        contextId: ci.contextId,
        contextName: ctxMap.get(ci.contextId)?.name ?? "",
        invoiceDueDate: ci.invoiceDueDate,
        invoiceStatus: ci.invoiceStatus,
        description: ci.description,
        originalAmountMinor: ci.amountMinor,
        originalCurrencyCode: ci.currencyCode,
        convertedAmountMinor: convAmt,
        dreEligible: ci.dreEligible,
        itemStatus: ci.itemStatus,
        categoryId: ci.categoryId,
        categoryName: cat?.name ?? "Cartão de Crédito",
        subcategoryId: ci.subcategoryId,
        subcategoryName: sub?.name ?? null,
        costCenterId: ci.costCenterId,
        costCenterName: cc?.name ?? null,
        dreClassification: sub?.dreClassification ??
          cat?.dreClassification ??
          "OPERATIONAL_VARIABLE",
      });
    }

    const budgets: DreBudgetRecord[] = [];
    for (const b of rawBudgets) {
      const cat = catMap.get(b.categoryId);
      if (!cat) continue;
      const sub = b.subcategoryId ? catMap.get(b.subcategoryId) : undefined;
      const ym = `${String(b.year).padStart(4, "0")}-${
        String(b.monthNumber).padStart(2, "0")
      }`;
      const rateDate = params.fx.resolveRateDateForYearMonth(ym);
      const convBudget = await params.fx.convertMinor(
        b.confirmedAmountMinor,
        b.currencyCode,
        rateDate,
      );
      budgets.push({
        yearMonth: ym,
        categoryId: b.categoryId,
        categoryName: cat.name,
        dreClassification: sub?.dreClassification ?? cat.dreClassification,
        convertedBudgetMinor: convBudget,
      });
    }

    return { entries, cardItems, budgets };
  }

  private async computeDreInTx(params: {
    tx: TenantTransaction;
    contexts: readonly ReportingContextRef[];
    fromYearMonth: string;
    toYearMonth: string;
    granularity: DreGranularity;
    mode: DreMode;
    targetCurrency: string;
    fxMode: FxConsolidationMode;
    asOfDate: string;
    categoryId?: string;
    costCenterId?: string;
  }): Promise<DreReportDto> {
    const months = enumerateYearMonths(
      params.fromYearMonth,
      params.toYearMonth,
    );
    if (months.length === 0) {
      throw new DomainInvariantError(
        "O mês inicial do DRE não pode ser posterior ao mês final.",
      );
    }

    const fromDate = monthBounds(params.fromYearMonth).start;
    const toDate = monthBounds(params.toYearMonth).end;
    const years = Array.from(
      new Set(months.map((m) => Number(m.slice(0, 4)))),
    );

    const fx = new FxBatchResolver(
      params.tx,
      this.currencyService,
      params.targetCurrency,
      params.fxMode,
      params.asOfDate,
    );

    const sources = await this.loadNormalizedDreSourcesInTx({
      tx: params.tx,
      contexts: params.contexts,
      fromDate,
      toDate,
      years,
      fx,
      includeBudgets: true,
    });

    const dre = buildDreReport({
      organizationId: params.tx.organizationId,
      contextIds: params.contexts.map((c) => c.id),
      currencyCode: params.targetCurrency,
      fromYearMonth: params.fromYearMonth,
      toYearMonth: params.toYearMonth,
      months,
      granularity: params.granularity,
      mode: params.mode,
      fxMode: params.fxMode,
      entries: sources.entries,
      cardItems: sources.cardItems,
      budgets: sources.budgets,
      appliedRates: fx.getAppliedRates(),
      categoryId: params.categoryId,
      costCenterId: params.costCenterId,
    });

    return {
      ...dre,
      missingExchangeRates: fx.getMissingExchangeRates(),
      warnings: fx.getWarnings(),
    };
  }

  private async computeRealizedCashFlowInTx(params: {
    tx: TenantTransaction;
    contexts: readonly ReportingContextRef[];
    accountIds?: readonly string[];
    from: string;
    to: string;
    groupBy: "DAY" | "WEEK" | "MONTH";
    targetCurrency: string;
    fxMode: FxConsolidationMode;
    asOfDate: string;
  }): Promise<RealizedCashFlowDto> {
    if (params.from > params.to) {
      throw new DomainInvariantError(
        "A data inicial do Fluxo de Caixa não pode ser posterior à data final.",
      );
    }
    const contextIds = params.contexts.map((c) => c.id);
    const fx = new FxBatchResolver(
      params.tx,
      this.currencyService,
      params.targetCurrency,
      params.fxMode,
      params.asOfDate,
    );

    const [accounts, movements] = await Promise.all([
      this.repo.listAccountsInTx(params.tx, contextIds, true),
      this.repo.listMovementsUpToInTx(
        params.tx,
        contextIds,
        params.to,
        params.accountIds,
      ),
    ]);

    const selectedAccounts = params.accountIds && params.accountIds.length > 0
      ? accounts.filter((a) => params.accountIds!.includes(a.id))
      : accounts;

    const transferIds = movements
      .map((m) => m.transferId)
      .filter((id): id is string => Boolean(id));
    const transferRows = await this.repo.listTransfersByIdsInTx(
      params.tx,
      transferIds,
    );
    const transferMap = new Map<string, TransferScopeEndpoints>(
      transferRows.map((t) => [
        t.id,
        {
          transferId: t.id,
          sourceContextId: t.sourceContextId,
          targetContextId: t.targetContextId,
          sourceAccountId: t.sourceAccountId,
          targetAccountId: t.targetAccountId,
        },
      ]),
    );

    // Opening balance = sum(initialBalance) + net movements < from
    const openRateDate = params.fxMode === "CONSTANT_AS_OF"
      ? params.asOfDate
      : CivilDate.parse(params.from).addDays(-1).toString();

    let openingBalanceMinor = 0n;
    for (const acc of selectedAccounts) {
      openingBalanceMinor += await fx.convertMinor(
        acc.initialBalanceMinor,
        acc.currencyCode,
        openRateDate,
      );
    }

    const periodMovements = [];
    for (const m of movements) {
      if (m.movementDate < params.from) {
        const conv = await fx.convertMinor(
          m.amountMinor,
          m.currencyCode,
          openRateDate,
        );
        openingBalanceMinor += m.direction === "IN" ? conv : -conv;
      } else {
        const rateDate = fx.resolveRateDateForYearMonth(
          m.movementDate.slice(0, 7),
        );
        const conv = await fx.convertMinor(
          m.amountMinor,
          m.currencyCode,
          rateDate,
        );
        periodMovements.push({
          id: m.id,
          contextId: m.contextId,
          accountId: m.accountId,
          movementType: m.movementType,
          direction: m.direction,
          movementDate: m.movementDate,
          convertedAmountMinor: conv,
          transferId: m.transferId,
        });
      }
    }

    const realized = buildRealizedCashFlow({
      organizationId: params.tx.organizationId,
      selectedContextIds: contextIds,
      selectedAccountIds: params.accountIds,
      currencyCode: params.targetCurrency,
      from: params.from,
      to: params.to,
      groupBy: params.groupBy,
      openingBalanceMinor,
      movements: periodMovements,
      transfers: transferMap,
      appliedRates: fx.getAppliedRates(),
    });

    return {
      ...realized,
      missingExchangeRates: fx.getMissingExchangeRates(),
      warnings: fx.getWarnings(),
    };
  }

  private async computeProjectedCashFlowInTx(params: {
    tx: TenantTransaction;
    contexts: readonly ReportingContextRef[];
    asOfDate: string;
    horizonDays: number;
    includeOverdueOnDayZero: boolean;
    liquidAccountsOnly: boolean;
    includeReserveProjection: boolean;
    targetCurrency: string;
  }): Promise<ProjectedCashFlowDto> {
    const contextIds = params.contexts.map((c) => c.id);
    const ctxMap = new Map(params.contexts.map((c) => [c.id, c]));
    const endDate = CivilDate.parse(params.asOfDate)
      .addDays(params.horizonDays)
      .toString();

    const fx = new FxBatchResolver(
      params.tx,
      this.currencyService,
      params.targetCurrency,
      "CONSTANT_AS_OF",
      params.asOfDate,
    );

    const [
      accounts,
      movements,
      cats,
      openEntries,
      recurrenceData,
      openCardInvoices,
      reserveData,
    ] = await Promise.all([
      this.repo.listAccountsInTx(params.tx, contextIds),
      this.repo.listMovementsUpToInTx(params.tx, contextIds, params.asOfDate),
      this.repo.listCategoriesInTx(params.tx, contextIds),
      this.repo.listOpenEntriesForCashFlowInTx(
        params.tx,
        contextIds,
        endDate,
      ),
      this.repo.listActiveRecurrencesInTx(params.tx, contextIds),
      this.repo.listOpenCardInvoicesInTx(params.tx, contextIds, endDate),
      this.repo.listReserveBalancesAndSchedulesInTx(
        params.tx,
        contextIds,
        params.asOfDate,
      ),
    ]);

    const filteredAccounts = params.liquidAccountsOnly
      ? accounts.filter((a) => a.isLiquid)
      : accounts;
    const accBalNative = new Map<string, bigint>();
    for (const acc of filteredAccounts) {
      accBalNative.set(acc.id, acc.initialBalanceMinor);
    }
    for (const m of movements) {
      if (!accBalNative.has(m.accountId)) continue;
      const cur = accBalNative.get(m.accountId)!;
      accBalNative.set(
        m.accountId,
        m.direction === "IN" ? cur + m.amountMinor : cur - m.amountMinor,
      );
    }

    let startingBankBalanceMinor = 0n;
    for (const acc of filteredAccounts) {
      startingBankBalanceMinor += await fx.convertMinor(
        accBalNative.get(acc.id) ?? 0n,
        acc.currencyCode,
        params.asOfDate,
      );
    }

    let startingReservedBalanceMinor = 0n;
    if (params.includeReserveProjection) {
      for (const r of reserveData.reserves) {
        if (params.liquidAccountsOnly && r.linkedAccountIsLiquid === false) {
          continue;
        }
        startingReservedBalanceMinor += await fx.convertMinor(
          r.balanceMinor,
          r.currencyCode,
          params.asOfDate,
        );
      }
    }

    const catMap = new Map(cats.map((c) => [c.id, c]));

    const entryInputs = [];
    for (const e of openEntries) {
      const rem = e.plannedAmountMinor > e.settledAmountMinor
        ? e.plannedAmountMinor - e.settledAmountMinor
        : 0n;
      if (rem <= 0n) continue;
      const convRem = await fx.convertMinor(
        rem,
        e.currencyCode,
        params.asOfDate,
      );
      entryInputs.push({
        id: e.id,
        contextId: e.contextId,
        contextName: ctxMap.get(e.contextId)?.name ?? "",
        entryKind: e.entryKind,
        description: e.description,
        dueDate: e.dueDate,
        remainingOriginalMinor: rem,
        originalCurrencyCode: e.currencyCode,
        remainingConvertedMinor: convRem,
        categoryName: catMap.get(e.categoryId)?.name ?? null,
      });
    }

    const recInputs = [];
    for (const r of recurrenceData.rules) {
      const convAmt = r.amountMode === "PERCENTAGE_OF_REVENUE"
        ? 0n
        : await fx.convertMinor(
          r.defaultAmountMinor,
          r.currencyCode,
          params.asOfDate,
        );
      recInputs.push({
        ...r,
        contextName: ctxMap.get(r.contextId)?.name ?? "",
        defaultAmountOriginalMinor: r.defaultAmountMinor,
        originalCurrencyCode: r.currencyCode,
        defaultAmountConvertedMinor: convAmt,
        amountMode: r.amountMode,
        categoryName: r.categoryId
          ? (catMap.get(r.categoryId)?.name ?? null)
          : null,
      });
    }

    const overrideVirtualRecurrenceAmounts = new Map<
      string,
      { readonly originalMinor: bigint; readonly convertedMinor: bigint }
    >();
    const indexedExpenseRules = recurrenceData.rules.filter(
      (r) =>
        r.entryKind === "EXPENSE" &&
        r.amountMode === "PERCENTAGE_OF_REVENUE" &&
        r.indexPercentageBps &&
        r.indexTargetType,
    );
    if (indexedExpenseRules.length > 0) {
      const horizonYmStart = `${params.asOfDate.slice(0, 7)}-01`;
      const horizonYmEnd = monthBounds(endDate.slice(0, 7)).end;
      const compEntries = await this.repo.listEntriesForCompetenceRangeInTx(
        params.tx,
        contextIds,
        horizonYmStart,
        horizonYmEnd,
      );

      // Virtual INCOME slots for months not yet materialized (ADR-031)
      interface VirtualIncomeItem {
        readonly contextId: string;
        readonly yearMonth: string;
        readonly recurrenceRuleId: string;
        readonly categoryId: string | null;
        readonly subcategoryId: string | null;
        readonly currencyCode: string;
        readonly amountMinor: bigint;
        readonly competenceDate: string;
      }
      const virtualIncomes: VirtualIncomeItem[] = [];
      const rangeStartDate = CivilDate.parse(horizonYmStart);
      const rangeEndDate = CivilDate.parse(horizonYmEnd);
      for (const incRule of recurrenceData.rules) {
        if (incRule.entryKind !== "INCOME") continue;
        const incSlots = generateRecurrenceSlots(
          {
            frequency: incRule.frequency,
            customIntervalUnit: incRule.customIntervalUnit,
            customIntervalValue: incRule.customIntervalValue,
            nominalDay: incRule.nominalDay,
            semiMonthlySecondDay: incRule.semiMonthlySecondDay,
            weekday: incRule.weekday,
            shortMonthPolicy: incRule.shortMonthPolicy,
            weekendPolicy: incRule.weekendPolicy,
            startDate: CivilDate.parse(incRule.startDate),
            endDate: incRule.endDate ? CivilDate.parse(incRule.endDate) : null,
          },
          rangeStartDate,
          rangeEndDate,
        );
        for (const sl of incSlots) {
          if (
            recurrenceData.existingKeys.has(
              `${incRule.id}::${sl.occurrenceKey}`,
            )
          ) {
            continue;
          }
          const ignoredForInc = recurrenceData.ignoredSlotsByRuleId.get(
            incRule.id,
          );
          if (
            ignoredForInc &&
            shouldSkipSlotDueToIgnoredOccurrence({
              frequency: incRule.frequency,
              customIntervalUnit: incRule.customIntervalUnit,
              customIntervalValue: incRule.customIntervalValue,
              slot: {
                occurrenceKey: sl.occurrenceKey,
                competenceDate: sl.competenceDate.toString(),
                dueDate: sl.dueDate.toString(),
              },
              ignoredOccurrences: ignoredForInc,
            })
          ) {
            continue;
          }
          const compStr = sl.competenceDate.toString();
          virtualIncomes.push({
            contextId: incRule.contextId,
            yearMonth: compStr.slice(0, 7),
            recurrenceRuleId: incRule.id,
            categoryId: incRule.categoryId,
            subcategoryId: incRule.subcategoryId,
            currencyCode: incRule.currencyCode,
            amountMinor: incRule.defaultAmountMinor,
            competenceDate: compStr,
          });
        }
      }

      const convertToRuleCurrency = async (
        amountMinor: bigint,
        fromCur: string,
        toCur: string,
        refDate: string,
      ): Promise<bigint> => {
        if (amountMinor <= 0n) return 0n;
        const f = fromCur.trim();
        const t = toCur.trim();
        if (f === t) return amountMinor;
        try {
          const resolved = await this.currencyService.resolveRateInTx(
            params.tx,
            f,
            t,
            refDate,
          );
          return convertMoney(
            Money.fromMinor(amountMinor, f),
            t,
            ExchangeRate.of(f, t, resolved.rate),
          ).amountMinor;
        } catch (err) {
          if (
            err instanceof DomainInvariantError &&
            err.code === "EXCHANGE_RATE_NOT_FOUND"
          ) {
            return 0n;
          }
          throw err;
        }
      };

      const startDateCivil = CivilDate.parse(params.asOfDate);
      const endDateCivil = CivilDate.parse(endDate);
      const baseByRuleMonthCache = new Map<string, bigint>();

      for (const expRule of indexedExpenseRules) {
        const slots = generateRecurrenceSlots(
          {
            frequency: expRule.frequency,
            customIntervalUnit: expRule.customIntervalUnit,
            customIntervalValue: expRule.customIntervalValue,
            nominalDay: expRule.nominalDay,
            semiMonthlySecondDay: expRule.semiMonthlySecondDay,
            weekday: expRule.weekday,
            shortMonthPolicy: expRule.shortMonthPolicy,
            weekendPolicy: expRule.weekendPolicy,
            startDate: CivilDate.parse(expRule.startDate),
            endDate: expRule.endDate ? CivilDate.parse(expRule.endDate) : null,
          },
          startDateCivil,
          endDateCivil,
        );

        for (const slot of slots) {
          const dueStr = slot.dueDate.toString();
          if (dueStr < params.asOfDate || dueStr > endDate) continue;
          const occKey = `${expRule.id}::${slot.occurrenceKey}`;
          if (recurrenceData.existingKeys.has(occKey)) continue;
          const ignoredForExp = recurrenceData.ignoredSlotsByRuleId.get(
            expRule.id,
          );
          if (
            ignoredForExp &&
            shouldSkipSlotDueToIgnoredOccurrence({
              frequency: expRule.frequency,
              customIntervalUnit: expRule.customIntervalUnit,
              customIntervalValue: expRule.customIntervalValue,
              slot: {
                occurrenceKey: slot.occurrenceKey,
                competenceDate: slot.competenceDate.toString(),
                dueDate: dueStr,
              },
              ignoredOccurrences: ignoredForExp,
            })
          ) {
            continue;
          }

          const ym = slot.competenceDate.toString().slice(0, 7);
          const cacheKey = `${expRule.id}::${ym}`;
          let origMinor = baseByRuleMonthCache.get(cacheKey);

          if (origMinor === undefined) {
            let baseMinor = 0n;
            for (const e of compEntries) {
              if (
                e.contextId !== expRule.contextId ||
                e.entryKind !== "INCOME" ||
                e.status === "CANCELLED" ||
                e.status === "IGNORED" ||
                e.competenceDate.slice(0, 7) !== ym
              ) {
                continue;
              }
              const matches = expRule.indexTargetType === "RECURRENCE_RULE"
                ? e.recurrenceRuleId === expRule.indexBaseRecurrenceRuleId
                : expRule.indexBaseSubcategoryId
                ? e.subcategoryId === expRule.indexBaseSubcategoryId
                : e.categoryId === expRule.indexBaseCategoryId;
              if (!matches) continue;
              const contrib = resolveRevenueEntryBaseContributionMinor({
                entryKind: e.entryKind,
                status: e.status,
                plannedAmountMinor: e.plannedAmountMinor,
                settledAmountMinor: e.settledAmountMinor,
              });
              baseMinor += await convertToRuleCurrency(
                contrib,
                e.currencyCode,
                expRule.currencyCode,
                e.competenceDate,
              );
            }

            for (const vi of virtualIncomes) {
              if (
                vi.contextId !== expRule.contextId ||
                vi.yearMonth !== ym
              ) {
                continue;
              }
              const matches = expRule.indexTargetType === "RECURRENCE_RULE"
                ? vi.recurrenceRuleId === expRule.indexBaseRecurrenceRuleId
                : expRule.indexBaseSubcategoryId
                ? vi.subcategoryId === expRule.indexBaseSubcategoryId
                : vi.categoryId === expRule.indexBaseCategoryId;
              if (!matches) continue;
              baseMinor += await convertToRuleCurrency(
                vi.amountMinor,
                vi.currencyCode,
                expRule.currencyCode,
                vi.competenceDate,
              );
            }

            origMinor = computeIndexedAmountMinor(
              baseMinor,
              expRule.indexPercentageBps!,
            );
            baseByRuleMonthCache.set(cacheKey, origMinor);
          }

          const convMinor = await fx.convertMinor(
            origMinor,
            expRule.currencyCode,
            params.asOfDate,
          );
          overrideVirtualRecurrenceAmounts.set(occKey, {
            originalMinor: origMinor,
            convertedMinor: convMinor,
          });
        }
      }
    }

    const invInputs = [];
    for (const inv of openCardInvoices) {
      const rem = inv.totalAmountMinor > inv.paidAmountMinor
        ? inv.totalAmountMinor - inv.paidAmountMinor
        : 0n;
      if (rem <= 0n) continue;
      const convRem = await fx.convertMinor(
        rem,
        inv.currencyCode,
        params.asOfDate,
      );
      invInputs.push({
        invoiceId: inv.id,
        contextId: inv.contextId,
        contextName: ctxMap.get(inv.contextId)?.name ?? "",
        cardName: inv.cardName,
        referenceYearMonth: `${String(inv.referenceYear).padStart(4, "0")}-${
          String(inv.referenceMonth).padStart(2, "0")
        }`,
        dueDate: inv.dueDate,
        remainingOriginalMinor: rem,
        originalCurrencyCode: inv.currencyCode,
        remainingConvertedMinor: convRem,
      });
    }

    const schInputs = [];
    if (params.includeReserveProjection) {
      for (const s of reserveData.schedules) {
        if (params.liquidAccountsOnly && s.linkedAccountIsLiquid === false) {
          continue;
        }
        const convAmt = await fx.convertMinor(
          s.plannedAmountMinor,
          s.currencyCode,
          params.asOfDate,
        );
        schInputs.push({
          scheduleId: s.id,
          contextId: s.contextId,
          contextName: ctxMap.get(s.contextId)?.name ?? "",
          reserveName: s.reserveName,
          plannedAmountOriginalMinor: s.plannedAmountMinor,
          originalCurrencyCode: s.currencyCode,
          plannedAmountConvertedMinor: convAmt,
          frequency: s.frequency,
          customIntervalUnit: s.customIntervalUnit,
          customIntervalValue: s.customIntervalValue,
          nominalDay: s.nominalDay,
          semiMonthlySecondDay: s.semiMonthlySecondDay,
          shortMonthPolicy: s.shortMonthPolicy,
          weekendPolicy: s.weekendPolicy,
          startDate: s.startDate,
          endDate: s.endDate,
          skippedOccurrenceKeys: s.skippedOccurrenceKeys,
        });
      }
    }

    const projected = buildProjectedCashFlow({
      organizationId: params.tx.organizationId,
      contextIds,
      currencyCode: params.targetCurrency,
      asOfDate: params.asOfDate,
      horizonDays: params.horizonDays,
      includeOverdueOnDayZero: params.includeOverdueOnDayZero,
      includeReserveProjection: params.includeReserveProjection,
      startingBankBalanceMinor,
      startingReservedBalanceMinor,
      openEntries: entryInputs,
      activeRecurrences: recInputs,
      existingRecurrenceEntryKeys: recurrenceData.existingKeys,
      ignoredOccurrencesByRuleId: recurrenceData.ignoredSlotsByRuleId,
      cardInvoices: invInputs,
      reserveSchedules: schInputs,
      existingReserveScheduleKeys: reserveData.existingScheduleKeys,
      overrideVirtualRecurrenceAmounts,
      appliedRates: fx.getAppliedRates(),
    });

    return {
      ...projected,
      missingExchangeRates: fx.getMissingExchangeRates(),
      warnings: fx.getWarnings(),
    };
  }

  // =========================================================================
  // Public Use Cases
  // =========================================================================

  async getDashboard(
    organizationId: string,
    userId: string,
    query: DashboardQuery,
  ): Promise<ExecutiveDashboardDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const requestedIds = parseCommaList(query.contextIds);
      const { baseCurrencyCode, contexts } = await this
        .resolveOrgAndContextsInTx(tx, requestedIds, "report:read");

      const primaryTz = contexts[0].timezone;
      const today = this.clock.today(primaryTz).toString();
      const targetCurrency = this.resolveTargetCurrency(
        query.targetCurrency,
        contexts,
        baseCurrencyCode,
      );

      const fromDate = query.from ?? `${today.slice(0, 7)}-01`;
      const toDate = query.to ??
        monthBounds(today.slice(0, 7)).end;
      if (fromDate > toDate) {
        throw new DomainInvariantError(
          "A data inicial do painel não pode ser posterior à data final.",
        );
      }

      const fromYm = fromDate.slice(0, 7);
      const toYm = toDate.slice(0, 7);
      const months = enumerateYearMonths(fromYm, toYm);

      // Compute previous equivalent period in calendar months
      const prevToYm = addCalendarMonthsYm(fromYm, -1);
      const prevFromYm = addCalendarMonthsYm(prevToYm, -(months.length - 1));

      // Compute DRE for current & previous periods (filtered by date bounds inside months if custom)
      const [curDre, prevDre] = await Promise.all([
        this.computeDreInTx({
          tx,
          contexts,
          fromYearMonth: fromYm,
          toYearMonth: toYm,
          granularity: "MONTHLY",
          mode: "EFFECTIVE_COMPETENCE",
          targetCurrency,
          fxMode: "HISTORICAL_PERIOD",
          asOfDate: today,
          costCenterId: query.costCenterId,
        }),
        this.computeDreInTx({
          tx,
          contexts,
          fromYearMonth: prevFromYm,
          toYearMonth: prevToYm,
          granularity: "TOTAL",
          mode: "EFFECTIVE_COMPETENCE",
          targetCurrency,
          fxMode: "HISTORICAL_PERIOD",
          asOfDate: today,
          costCenterId: query.costCenterId,
        }),
      ]);

      const readDreTotal = (dre: DreReportDto, key: string): bigint =>
        BigInt(dre.lines.find((l) => l.key === key)?.totalMinor ?? 0);

      const netRev = readDreTotal(curDre, "NET_REVENUE");
      const totalExp = readDreTotal(curDre, "OPERATIONAL_EXPENSES") +
        readDreTotal(curDre, "FINANCIAL_EXPENSE");
      const netRes = readDreTotal(curDre, "NET_OPERATIONAL_RESULT");

      const prevNetRev = readDreTotal(prevDre, "NET_REVENUE");
      const prevTotalExp = readDreTotal(prevDre, "OPERATIONAL_EXPENSES") +
        readDreTotal(prevDre, "FINANCIAL_EXPENSE");
      const prevNetRes = readDreTotal(prevDre, "NET_OPERATIONAL_RESULT");

      // 4 Balances across selected contexts using BalanceSummaryService (single source of truth)
      const contextSummaries: ContextFourBalancesSummaryDto[] = [];
      let bankSum = 0n;
      let liquidSum = 0n;
      let illiquidSum = 0n;
      let reservedSum = 0n;
      let committedSum = 0n;
      let freeSum = 0n;
      const alerts: ProactiveAlertDto[] = [];
      const ctxMap = new Map(contexts.map((c) => [c.id, c]));

      for (const ctx of contexts) {
        const sum = await this.balanceSummaryService.computeContextSummaryInTx(
          tx,
          ctx.id,
          { targetCurrency, asOfDate: today },
        );
        contextSummaries.push(sum);
        bankSum += BigInt(sum.bankBalanceMinor);
        liquidSum += BigInt(sum.liquidBankBalanceMinor);
        illiquidSum += BigInt(sum.illiquidBankBalanceMinor);
        reservedSum += BigInt(sum.reservedBalanceMinor);
        committedSum += BigInt(sum.committedBalanceMinor);
        freeSum += BigInt(sum.freeBalanceMinor);

        for (const w of sum.activeWarnings) {
          if (
            w.code === "UNCOVERED_RESERVE_ACCOUNT" ||
            w.code === "UNCOVERED_RESERVE_CONTEXT"
          ) {
            alerts.push({
              code: w.code,
              severity: "RED",
              title: w.code === "UNCOVERED_RESERVE_ACCOUNT"
                ? "Reserva descoberta em conta"
                : "Reserva descoberta no contexto",
              message: w.message,
              contextId: ctx.id,
              contextName: ctx.name,
              entityId: w.accountId ?? null,
              dueDate: null,
              amountMinor: w.deficitMinor ?? null,
              currencyCode: w.currencyCode ?? targetCurrency,
              usagePercentBps: null,
            });
          }
        }
      }

      // Evolution & 30d negative cash risk
      const realizedTo = toDate <= today ? toDate : today;
      const [realizedCf, proj30] = await Promise.all([
        fromDate <= today
          ? this.computeRealizedCashFlowInTx({
            tx,
            contexts,
            from: fromDate,
            to: realizedTo,
            groupBy: "MONTH",
            targetCurrency,
            fxMode: "HISTORICAL_PERIOD",
            asOfDate: today,
          })
          : Promise.resolve(null),
        this.computeProjectedCashFlowInTx({
          tx,
          contexts,
          asOfDate: today,
          horizonDays: 30,
          includeOverdueOnDayZero: true,
          liquidAccountsOnly: false,
          includeReserveProjection: true,
          targetCurrency,
        }),
      ]);

      const projByYm = new Map<
        string,
        { in: bigint; out: bigint; bal: bigint }
      >();
      for (const d of proj30.days) {
        const ym = d.date.slice(0, 7);
        const prev = projByYm.get(ym) ?? { in: 0n, out: 0n, bal: 0n };
        prev.in += BigInt(d.inflowsMinor);
        prev.out += BigInt(d.outflowsMinor);
        prev.bal = BigInt(d.projectedBankBalanceMinor);
        projByYm.set(ym, prev);
      }

      const realizedByYm = new Map(
        (realizedCf?.periods ?? []).map((p) => [p.periodKey, p]),
      );
      const currentYm = today.slice(0, 7);

      const evolution = months.map((ym) => {
        const p = ym <= currentYm ? realizedByYm.get(ym) : undefined;
        const pr = projByYm.get(ym);
        const label = p?.label ?? `${ym.slice(5, 7)}/${ym.slice(0, 4)}`;
        const closingBankBalanceMinor = p
          ? p.closingBalanceMinor
          : Number(pr?.bal ?? BigInt(proj30.endingProjectedBankBalanceMinor));
        return {
          periodKey: ym,
          label,
          realizedInflowsMinor: p?.inflowsMinor ?? 0,
          realizedOutflowsMinor: p?.outflowsMinor ?? 0,
          projectedInflowsMinor: Number(pr?.in ?? 0n),
          projectedOutflowsMinor: Number(pr?.out ?? 0n),
          closingBankBalanceMinor,
        };
      });

      // Category & Cost Center distributions
      const expenseCatsRaw: Array<{
        id: string | null;
        name: string;
        nature: "EXPENSE";
        dreClassification: DreReportDto["lines"][number]["categories"][number][
          "dreClassification"
        ];
        amountMinor: bigint;
        subcategories: Array<
          { id: string | null; name: string; amountMinor: bigint }
        >;
      }> = [];
      const incomeCatsRaw: Array<{
        id: string | null;
        name: string;
        nature: "INCOME";
        dreClassification: DreReportDto["lines"][number]["categories"][number][
          "dreClassification"
        ];
        amountMinor: bigint;
        subcategories: Array<
          { id: string | null; name: string; amountMinor: bigint }
        >;
      }> = [];

      const budgetCandidates: BudgetUsageCandidate[] = [];

      for (const line of curDre.lines) {
        for (const cat of line.categories) {
          const isInc = cat.dreClassification === "GROSS_REVENUE" ||
            cat.dreClassification === "FINANCIAL_INCOME";
          const amt = BigInt(cat.totalMinor);
          if (amt > 0n) {
            const subs = cat.subcategories.map((s) => ({
              id: s.subcategoryId,
              name: s.subcategoryName,
              amountMinor: BigInt(s.totalMinor),
            }));
            if (isInc) {
              incomeCatsRaw.push({
                id: cat.categoryId,
                name: cat.categoryName,
                nature: "INCOME",
                dreClassification: cat.dreClassification,
                amountMinor: amt,
                subcategories: subs,
              });
            } else {
              expenseCatsRaw.push({
                id: cat.categoryId,
                name: cat.categoryName,
                nature: "EXPENSE",
                dreClassification: cat.dreClassification,
                amountMinor: amt,
                subcategories: subs,
              });
            }
          }
          if (
            !isInc && cat.categoryId && cat.budgetTotalMinor > 0 && amt > 0n
          ) {
            budgetCandidates.push({
              kind: "CATEGORY",
              id: cat.categoryId,
              name: cat.categoryName,
              contextId: contexts[0].id,
              contextName: contexts.length === 1
                ? contexts[0].name
                : "Consolidado",
              currencyCode: targetCurrency,
              actualMinor: amt,
              budgetMinor: BigInt(cat.budgetTotalMinor),
            });
          }
        }
      }

      // Cost-center expense distribution + monthly budget alerts (PD-02, PD-07)
      const contextIds = contexts.map((c) => c.id);
      const fxDist = new FxBatchResolver(
        tx,
        this.currencyService,
        targetCurrency,
        "HISTORICAL_PERIOD",
        today,
      );
      const [ccs, rawEntries, rawCardItems] = await Promise.all([
        this.repo.listCostCentersInTx(tx, contextIds),
        this.repo.listEntriesForCompetenceRangeInTx(
          tx,
          contextIds,
          monthBounds(fromYm).start,
          monthBounds(toYm).end,
        ),
        this.repo.listCardItemsForDueRangeInTx(
          tx,
          contextIds,
          monthBounds(fromYm).start,
          monthBounds(toYm).end,
        ),
      ]);
      const ccMap = new Map(ccs.map((c) => [c.id, c]));
      const ccExpenseMap = new Map<
        string,
        { id: string | null; name: string; amountMinor: bigint }
      >();

      for (const e of rawEntries) {
        if (
          e.entryKind !== "EXPENSE" || !e.dreEligible ||
          e.status === "CANCELLED" || e.status === "IGNORED"
        ) {
          continue;
        }
        if (query.costCenterId && e.costCenterId !== query.costCenterId) {
          continue;
        }
        const rateDate = fxDist.resolveRateDateForYearMonth(
          e.competenceDate.slice(0, 7),
        );
        const convPlan = await fxDist.convertMinor(
          e.plannedAmountMinor,
          e.currencyCode,
          rateDate,
        );
        const convSet = await fxDist.convertMinor(
          e.settledAmountMinor,
          e.currencyCode,
          rateDate,
        );
        const eff = computeEffectiveEntryDreAmount(
          {
            status: e.status,
            dreEligible: e.dreEligible,
            plannedAmountMinor: e.plannedAmountMinor,
            settledAmountMinor: e.settledAmountMinor,
            convertedPlannedAmountMinor: convPlan,
            convertedSettledAmountMinor: convSet,
          },
          "EFFECTIVE_COMPETENCE",
        );
        if (!eff || eff.convertedMinor <= 0n) continue;
        const key = e.costCenterId ?? "__NONE__";
        const prev = ccExpenseMap.get(key) ?? {
          id: e.costCenterId,
          name: e.costCenterId
            ? (ccMap.get(e.costCenterId)?.name ?? "Centro de custo")
            : "Sem centro de custo",
          amountMinor: 0n,
        };
        prev.amountMinor += eff.convertedMinor;
        ccExpenseMap.set(key, prev);
      }

      for (const ci of rawCardItems) {
        if (!ci.dreEligible || ci.itemStatus !== "ACTIVE") continue;
        if (query.costCenterId && ci.costCenterId !== query.costCenterId) {
          continue;
        }
        const rateDate = fxDist.resolveRateDateForYearMonth(
          ci.invoiceDueDate.slice(0, 7),
        );
        const conv = await fxDist.convertMinor(
          ci.amountMinor,
          ci.currencyCode,
          rateDate,
        );
        const key = ci.costCenterId ?? "__NONE__";
        const prev = ccExpenseMap.get(key) ?? {
          id: ci.costCenterId,
          name: ci.costCenterId
            ? (ccMap.get(ci.costCenterId)?.name ?? "Centro de custo")
            : "Sem centro de custo",
          amountMinor: 0n,
        };
        prev.amountMinor += conv;
        ccExpenseMap.set(key, prev);
      }

      for (const cc of ccs) {
        if (cc.monthlyBudgetLimitMinor && cc.monthlyBudgetLimitMinor > 0n) {
          const actual = ccExpenseMap.get(cc.id)?.amountMinor ?? 0n;
          const limitConv = await fxDist.convertMinor(
            cc.monthlyBudgetLimitMinor * BigInt(months.length),
            cc.currencyCode,
            today,
          );
          if (actual > 0n && limitConv > 0n) {
            budgetCandidates.push({
              kind: "COST_CENTER",
              id: cc.id,
              name: cc.name,
              contextId: cc.contextId,
              contextName: ctxMap.get(cc.contextId)?.name ?? "",
              currencyCode: targetCurrency,
              actualMinor: actual,
              budgetMinor: limitConv,
            });
          }
        }
      }

      alerts.push(...evaluateBudgetAlerts(budgetCandidates));

      // Proactive Alerts: Negative cash risk, Due/Overdue invoices & entries
      if (proj30.negativeRisk.hasNegativeDays) {
        alerts.push({
          code: "NEGATIVE_CASH_RISK",
          severity: "RED",
          title: "Risco de saldo bancário negativo nos próximos 30 dias",
          message:
            `O fluxo de caixa projetado aponta saldo negativo a partir de ${proj30.negativeRisk.firstNegativeDate}, atingindo o menor vale em ${proj30.negativeRisk.lowestBankBalanceDate}.`,
          contextId: contexts.length === 1 ? contexts[0].id : null,
          contextName: contexts.length === 1 ? contexts[0].name : "Consolidado",
          entityId: null,
          dueDate: proj30.negativeRisk.firstNegativeDate,
          amountMinor: proj30.negativeRisk.lowestBankBalanceMinor,
          currencyCode: targetCurrency,
          usagePercentBps: null,
        });
      }

      const soon5 = CivilDate.parse(today).addDays(5).toString();
      const soon3 = CivilDate.parse(today).addDays(3).toString();
      const [openInvs, openEntries, openIndexedDivs] = await Promise.all([
        this.repo.listOpenCardInvoicesInTx(tx, contextIds, soon5),
        this.repo.listOpenEntriesForCashFlowInTx(tx, contextIds, soon3),
        this.repo.listOpenIndexedDivergencesInTx(tx, contextIds),
      ]);

      for (const inv of openInvs) {
        const rem = inv.totalAmountMinor > inv.paidAmountMinor
          ? inv.totalAmountMinor - inv.paidAmountMinor
          : 0n;
        if (rem <= 0n || inv.status === "OPEN") continue;
        const isOverdue = inv.dueDate < today;
        const conv = await fxDist.convertMinor(rem, inv.currencyCode, today);
        alerts.push({
          code: isOverdue ? "INVOICE_OVERDUE" : "INVOICE_DUE_SOON",
          severity: isOverdue ? "RED" : "AMBER",
          title: isOverdue
            ? `Fatura atrasada (${inv.cardName})`
            : `Fatura próxima do vencimento (${inv.cardName})`,
          message: isOverdue
            ? `A fatura de ${inv.cardName} venceu em ${inv.dueDate} e possui saldo em aberto.`
            : `A fatura de ${inv.cardName} vence em ${inv.dueDate}.`,
          contextId: inv.contextId,
          contextName: ctxMap.get(inv.contextId)?.name ?? "",
          entityId: inv.id,
          dueDate: inv.dueDate,
          amountMinor: Number(conv),
          currencyCode: targetCurrency,
          usagePercentBps: null,
        });
      }

      for (const ent of openEntries) {
        if (ent.status === "PLANNED" && ent.dueDate >= today) continue;
        const rem = ent.plannedAmountMinor > ent.settledAmountMinor
          ? ent.plannedAmountMinor - ent.settledAmountMinor
          : 0n;
        if (rem <= 0n) continue;
        const isOverdue = ent.dueDate < today;
        const conv = await fxDist.convertMinor(rem, ent.currencyCode, today);
        alerts.push({
          code: isOverdue ? "ENTRY_OVERDUE" : "ENTRY_DUE_SOON",
          severity: isOverdue ? "RED" : "AMBER",
          title: isOverdue
            ? `Conta atrasada: ${ent.description}`
            : `Conta a vencer: ${ent.description}`,
          message: isOverdue
            ? `"${ent.description}" venceu em ${ent.dueDate} e aguarda liquidação.`
            : `"${ent.description}" vence em ${ent.dueDate}.`,
          contextId: ent.contextId,
          contextName: ctxMap.get(ent.contextId)?.name ?? "",
          entityId: ent.id,
          dueDate: ent.dueDate,
          amountMinor: Number(conv),
          currencyCode: targetCurrency,
          usagePercentBps: null,
        });
      }

      for (const div of openIndexedDivs) {
        const absDiff = div.differenceMinor < 0n
          ? -div.differenceMinor
          : div.differenceMinor;
        const convAbsDiff = await fxDist.convertMinor(
          absDiff,
          div.currencyCode,
          today,
        );
        const signedConvDiff = div.differenceMinor < 0n
          ? -convAbsDiff
          : convAbsDiff;

        alerts.push({
          code: "INDEXED_EXPENSE_DIVERGENCE",
          severity: "AMBER",
          title: `Divergência pós-pagamento: ${div.expenseDescription}`,
          message: formatPostPaymentDivergenceMessagePT({
            expenseDescription: div.expenseDescription,
            competenceYearMonth: div.competenceDate.slice(0, 7),
            currencyCode: div.currencyCode,
            percentageBps: div.percentageBps,
            referenceAmountMinor: div.paidAmountMinor,
            theoreticalAmountMinor: div.theoreticalAmountMinor,
            differenceMinor: div.differenceMinor,
          }),
          contextId: div.contextId,
          contextName: ctxMap.get(div.contextId)?.name ?? "",
          entityId: div.expenseEntryId,
          dueDate: div.competenceDate,
          amountMinor: Number(signedConvDiff),
          currencyCode: targetCurrency,
          usagePercentBps: div.percentageBps,
        });
      }

      const dashMissingRates: MissingExchangeRateDto[] = [
        ...(curDre.missingExchangeRates ?? []),
        ...contextSummaries.flatMap((s) => s.missingExchangeRates ?? []),
        ...(realizedCf?.missingExchangeRates ?? []),
        ...(proj30.missingExchangeRates ?? []),
      ];
      const dashWarnings: FinancialWarning[] = [
        ...(curDre.warnings ?? []),
        ...contextSummaries.flatMap((s) =>
          s.activeWarnings.filter((w) => w.code === "FX_RATE_MISSING")
        ),
        ...(realizedCf?.warnings ?? []),
        ...(proj30.warnings ?? []),
      ];

      return {
        organizationId: tx.organizationId,
        contextIds,
        currencyCode: targetCurrency,
        from: fromDate,
        to: toDate,
        asOfDate: today,
        kpis: {
          netRevenueMinor: Number(netRev),
          totalExpensesMinor: Number(totalExp),
          netOperationalResultMinor: Number(netRes),
          netMarginBps: computeNetMarginBps(netRes, netRev),
          previousPeriodNetRevenueMinor: Number(prevNetRev),
          previousPeriodTotalExpensesMinor: Number(prevTotalExp),
          previousPeriodNetResultMinor: Number(prevNetRes),
          revenueDeltaMinor: Number(netRev - prevNetRev),
          revenueDeltaPercentBps: computePercentDeltaBps(netRev, prevNetRev),
          expenseDeltaMinor: Number(totalExp - prevTotalExp),
          expenseDeltaPercentBps: computePercentDeltaBps(
            totalExp,
            prevTotalExp,
          ),
          resultDeltaMinor: Number(netRes - prevNetRes),
          resultDeltaPercentBps: computePercentDeltaBps(netRes, prevNetRes),
        },
        balances: {
          bankBalanceMinor: Number(bankSum),
          liquidBankBalanceMinor: Number(liquidSum),
          illiquidBankBalanceMinor: Number(illiquidSum),
          reservedBalanceMinor: Number(reservedSum),
          committedBalanceMinor: Number(committedSum),
          freeBalanceMinor: Number(freeSum),
          contextSummaries,
        },
        evolution,
        expenseByCategory: computeDistributionSlices(expenseCatsRaw),
        incomeByCategory: computeDistributionSlices(incomeCatsRaw),
        expenseByCostCenter: computeDistributionSlices(
          Array.from(ccExpenseMap.values()),
        ),
        alerts,
        missingExchangeRates: dashMissingRates,
        warnings: dashWarnings,
      };
    });
  }

  async getDre(
    organizationId: string,
    userId: string,
    query: DreQuery,
  ): Promise<DreReportDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const { baseCurrencyCode, contexts } = await this
        .resolveOrgAndContextsInTx(
          tx,
          parseCommaList(query.contextIds),
          "report:read",
        );
      const today = this.clock.today(contexts[0].timezone).toString();
      const targetCurrency = this.resolveTargetCurrency(
        query.targetCurrency,
        contexts,
        baseCurrencyCode,
      );

      return await this.computeDreInTx({
        tx,
        contexts,
        fromYearMonth: query.fromYearMonth,
        toYearMonth: query.toYearMonth,
        granularity: query.granularity,
        mode: query.mode,
        targetCurrency,
        fxMode: query.fxMode,
        asOfDate: today,
        categoryId: query.categoryId,
        costCenterId: query.costCenterId,
      });
    });
  }

  async getDreDrillDown(
    organizationId: string,
    userId: string,
    query: DreDrillDownQuery,
  ): Promise<DreDrillDownDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const { baseCurrencyCode, contexts } = await this
        .resolveOrgAndContextsInTx(
          tx,
          parseCommaList(query.contextIds),
          "report:read",
        );
      const today = this.clock.today(contexts[0].timezone).toString();
      const targetCurrency = this.resolveTargetCurrency(
        query.targetCurrency,
        contexts,
        baseCurrencyCode,
      );

      const fromYm = query.yearMonth ?? query.fromYearMonth ??
        today.slice(0, 7);
      const toYm = query.yearMonth ?? query.toYearMonth ?? fromYm;
      const months = enumerateYearMonths(fromYm, toYm);
      if (months.length === 0) {
        throw new DomainInvariantError(
          "O período informado para detalhamento do DRE é inválido.",
        );
      }

      const fx = new FxBatchResolver(
        tx,
        this.currencyService,
        targetCurrency,
        query.fxMode,
        today,
      );

      const sources = await this.loadNormalizedDreSourcesInTx({
        tx,
        contexts,
        fromDate: monthBounds(fromYm).start,
        toDate: monthBounds(toYm).end,
        years: [],
        fx,
        includeBudgets: false,
      });

      return buildDreDrillDown({
        currencyCode: targetCurrency,
        months,
        entries: sources.entries,
        cardItems: sources.cardItems,
        mode: query.mode,
        dreLine: query.dreLine,
        categoryId: query.categoryId,
        subcategoryId: query.subcategoryId,
        costCenterId: query.costCenterId,
      });
    });
  }

  async getRealizedCashFlow(
    organizationId: string,
    userId: string,
    query: RealizedCashFlowQuery,
  ): Promise<RealizedCashFlowDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const { baseCurrencyCode, contexts } = await this
        .resolveOrgAndContextsInTx(
          tx,
          parseCommaList(query.contextIds),
          "report:read",
        );
      const today = this.clock.today(contexts[0].timezone).toString();
      const targetCurrency = this.resolveTargetCurrency(
        query.targetCurrency,
        contexts,
        baseCurrencyCode,
      );
      const accountIds = parseCommaList(query.accountIds);

      return await this.computeRealizedCashFlowInTx({
        tx,
        contexts,
        accountIds: accountIds.length > 0 ? accountIds : undefined,
        from: query.from,
        to: query.to,
        groupBy: query.groupBy,
        targetCurrency,
        fxMode: query.fxMode,
        asOfDate: today,
      });
    });
  }

  async getProjectedCashFlow(
    organizationId: string,
    userId: string,
    query: ProjectedCashFlowQuery,
  ): Promise<ProjectedCashFlowDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const { baseCurrencyCode, contexts } = await this
        .resolveOrgAndContextsInTx(
          tx,
          parseCommaList(query.contextIds),
          "report:read",
        );
      const today = this.clock.today(contexts[0].timezone).toString();
      const targetCurrency = this.resolveTargetCurrency(
        query.targetCurrency,
        contexts,
        baseCurrencyCode,
      );

      return await this.computeProjectedCashFlowInTx({
        tx,
        contexts,
        asOfDate: today,
        horizonDays: query.horizonDays,
        includeOverdueOnDayZero: query.includeOverdueOnDayZero,
        liquidAccountsOnly: query.liquidAccountsOnly,
        includeReserveProjection: query.includeReserveProjection,
        targetCurrency,
      });
    });
  }

  async getYearOverYear(
    organizationId: string,
    userId: string,
    query: YoyComparisonQuery,
  ): Promise<YearOverYearComparisonDto> {
    const parsedYears = Array.from(
      new Set(
        parseCommaList(query.years)
          .map((s) => Number(s))
          .filter((n) => Number.isInteger(n) && n >= 2000 && n <= 2100),
      ),
    ).sort((a, b) => a - b);

    if (parsedYears.length === 0) {
      throw new DomainInvariantError(
        "Informe ao menos um ano válido para o comparativo anual.",
      );
    }

    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const { baseCurrencyCode, contexts } = await this
        .resolveOrgAndContextsInTx(
          tx,
          parseCommaList(query.contextIds),
          "report:read",
        );
      const today = this.clock.today(contexts[0].timezone).toString();
      const targetCurrency = this.resolveTargetCurrency(
        query.targetCurrency,
        contexts,
        baseCurrencyCode,
      );

      return await this.computeYoyInTx({
        tx,
        contexts,
        years: parsedYears,
        targetCurrency,
        fxMode: query.fxMode,
        asOfDate: today,
        costCenterId: query.costCenterId,
      });
    });
  }

  private async computeYoyInTx(params: {
    tx: TenantTransaction;
    contexts: readonly ReportingContextRef[];
    years: readonly number[];
    targetCurrency: string;
    fxMode: FxConsolidationMode;
    asOfDate: string;
    costCenterId?: string;
  }): Promise<YearOverYearComparisonDto> {
    const fx = new FxBatchResolver(
      params.tx,
      this.currencyService,
      params.targetCurrency,
      params.fxMode,
      params.asOfDate,
    );

    const minYear = Math.min(...params.years);
    const maxYear = Math.max(...params.years);
    const sources = await this.loadNormalizedDreSourcesInTx({
      tx: params.tx,
      contexts: params.contexts,
      fromDate: `${String(minYear).padStart(4, "0")}-01-01`,
      toDate: `${String(maxYear).padStart(4, "0")}-12-31`,
      years: params.years,
      fx,
      includeBudgets: true,
    });

    const dreByYear = new Map<number, DreReportDto>();
    const contextIds = params.contexts.map((c) => c.id);
    const applied = fx.getAppliedRates();

    for (const yr of params.years) {
      const fromYm = `${String(yr).padStart(4, "0")}-01`;
      const toYm = `${String(yr).padStart(4, "0")}-12`;
      const months = enumerateYearMonths(fromYm, toYm);
      dreByYear.set(
        yr,
        buildDreReport({
          organizationId: params.tx.organizationId,
          contextIds,
          currencyCode: params.targetCurrency,
          fromYearMonth: fromYm,
          toYearMonth: toYm,
          months,
          granularity: "MONTHLY",
          mode: "EFFECTIVE_COMPETENCE",
          fxMode: params.fxMode,
          entries: sources.entries,
          cardItems: sources.cardItems,
          budgets: sources.budgets,
          appliedRates: applied,
          costCenterId: params.costCenterId,
        }),
      );
    }

    const yoy = buildYoyComparison({
      organizationId: params.tx.organizationId,
      contextIds,
      currencyCode: params.targetCurrency,
      fxMode: params.fxMode,
      years: params.years,
      dreByYear,
      appliedRates: applied,
    });
    return {
      ...yoy,
      missingExchangeRates: fx.getMissingExchangeRates(),
      warnings: fx.getWarnings(),
    };
  }

  async getConsolidated(
    organizationId: string,
    userId: string,
    query: ConsolidatedReportQuery,
  ): Promise<ConsolidatedReportDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const { baseCurrencyCode, contexts } = await this
        .resolveOrgAndContextsInTx(
          tx,
          parseCommaList(query.contextIds),
          "report:read",
        );
      const today = this.clock.today(contexts[0].timezone).toString();
      const asOfDate = query.asOfDate ?? today;
      const targetCurrency = CurrencyRegistry.get(
        query.targetCurrency ?? baseCurrencyCode,
      ).code;

      return await this.computeConsolidatedInTx({
        tx,
        contexts,
        fromYearMonth: query.fromYearMonth,
        toYearMonth: query.toYearMonth,
        asOfDate,
        targetCurrency,
        fxMode: query.fxMode,
      });
    });
  }

  private async computeConsolidatedInTx(params: {
    tx: TenantTransaction;
    contexts: readonly ReportingContextRef[];
    fromYearMonth: string;
    toYearMonth: string;
    asOfDate: string;
    targetCurrency: string;
    fxMode: FxConsolidationMode;
  }): Promise<ConsolidatedReportDto> {
    const months = enumerateYearMonths(
      params.fromYearMonth,
      params.toYearMonth,
    );
    if (months.length === 0) {
      throw new DomainInvariantError(
        "O período informado para consolidação é inválido.",
      );
    }

    const fromDate = monthBounds(params.fromYearMonth).start;
    const toDate = monthBounds(params.toYearMonth).end;
    const years = Array.from(
      new Set(months.map((m) => Number(m.slice(0, 4)))),
    );

    const fx = new FxBatchResolver(
      params.tx,
      this.currencyService,
      params.targetCurrency,
      params.fxMode,
      params.asOfDate,
    );

    const sources = await this.loadNormalizedDreSourcesInTx({
      tx: params.tx,
      contexts: params.contexts,
      fromDate,
      toDate,
      years,
      fx,
      includeBudgets: true,
    });

    const dre = buildDreReport({
      organizationId: params.tx.organizationId,
      contextIds: params.contexts.map((c) => c.id),
      currencyCode: params.targetCurrency,
      fromYearMonth: params.fromYearMonth,
      toYearMonth: params.toYearMonth,
      months,
      granularity: "MONTHLY",
      mode: "EFFECTIVE_COMPETENCE",
      fxMode: params.fxMode,
      entries: sources.entries,
      cardItems: sources.cardItems,
      budgets: sources.budgets,
      appliedRates: fx.getAppliedRates(),
    });

    // Compute eliminated internal transfers across the selected contexts in [fromDate, toDate]
    const realized = await this.computeRealizedCashFlowInTx({
      tx: params.tx,
      contexts: params.contexts,
      from: fromDate,
      to: toDate,
      groupBy: "MONTH",
      targetCurrency: params.targetCurrency,
      fxMode: params.fxMode,
      asOfDate: params.asOfDate,
    });

    let totalBank = 0n;
    let totalReserved = 0n;
    let totalCommitted = 0n;
    let totalFree = 0n;

    const contextDetails: ConsolidatedContextDetailDto[] = [];
    const consMissingRates: MissingExchangeRateDto[] = [
      ...fx.getMissingExchangeRates(),
      ...(realized.missingExchangeRates ?? []),
    ];
    const consWarnings: FinancialWarning[] = [
      ...fx.getWarnings(),
      ...(realized.warnings ?? []),
    ];

    for (const ctx of params.contexts) {
      const [balOrig, balConv] = await Promise.all([
        this.balanceSummaryService.computeContextSummaryInTx(
          params.tx,
          ctx.id,
          { asOfDate: params.asOfDate },
        ),
        this.balanceSummaryService.computeContextSummaryInTx(
          params.tx,
          ctx.id,
          { targetCurrency: params.targetCurrency, asOfDate: params.asOfDate },
        ),
      ]);

      consMissingRates.push(...(balConv.missingExchangeRates ?? []));
      consWarnings.push(
        ...balConv.activeWarnings.filter((w) => w.code === "FX_RATE_MISSING"),
      );

      // Ensure FX rate for asOfDate is also recorded in appliedRates
      if (ctx.defaultCurrencyCode !== params.targetCurrency) {
        await fx.resolveRate(ctx.defaultCurrencyCode, params.asOfDate);
      }

      totalBank += BigInt(balConv.bankBalanceMinor);
      totalReserved += BigInt(balConv.reservedBalanceMinor);
      totalCommitted += BigInt(balConv.committedBalanceMinor);
      totalFree += BigInt(balConv.freeBalanceMinor);

      const ctxEntries = sources.entries.filter((e) => e.contextId === ctx.id);
      const ctxCardItems = sources.cardItems.filter((ci) =>
        ci.contextId === ctx.id
      );
      const ctxDreConv = buildDreReport({
        organizationId: params.tx.organizationId,
        contextIds: [ctx.id],
        currencyCode: params.targetCurrency,
        fromYearMonth: params.fromYearMonth,
        toYearMonth: params.toYearMonth,
        months,
        granularity: "TOTAL",
        mode: "EFFECTIVE_COMPETENCE",
        fxMode: params.fxMode,
        entries: ctxEntries,
        cardItems: ctxCardItems,
        budgets: [],
        appliedRates: [],
      });

      const readLine = (r: DreReportDto, key: string): bigint =>
        BigInt(r.lines.find((l) => l.key === key)?.totalMinor ?? 0);

      const ctxNetRevConv = readLine(ctxDreConv, "NET_REVENUE");
      const ctxExpConv = readLine(ctxDreConv, "OPERATIONAL_EXPENSES") +
        readLine(ctxDreConv, "FINANCIAL_EXPENSE");
      const ctxResConv = readLine(ctxDreConv, "NET_OPERATIONAL_RESULT");

      // Original currency DRE totals for transparency
      let netRevOrig = 0n;
      let expOrig = 0n;
      for (const e of ctxEntries) {
        const eff = computeEffectiveEntryDreAmount(e, "EFFECTIVE_COMPETENCE");
        if (!eff) continue;
        if (
          e.dreClassification === "GROSS_REVENUE" ||
          e.dreClassification === "FINANCIAL_INCOME"
        ) {
          netRevOrig += eff.originalMinor;
        } else if (e.dreClassification === "REVENUE_DEDUCTION") {
          netRevOrig -= eff.originalMinor;
        } else {
          expOrig += eff.originalMinor;
        }
      }
      for (const ci of ctxCardItems) {
        if (!ci.dreEligible || ci.itemStatus !== "ACTIVE") continue;
        if (ci.dreClassification === "REVENUE_DEDUCTION") {
          netRevOrig -= ci.originalAmountMinor;
        } else {
          expOrig += ci.originalAmountMinor;
        }
      }

      contextDetails.push({
        contextId: ctx.id,
        contextName: ctx.name,
        contextType: ctx.contextType,
        originalCurrencyCode: ctx.defaultCurrencyCode,
        bankBalanceOriginalMinor: balOrig.bankBalanceMinor,
        bankBalanceConvertedMinor: balConv.bankBalanceMinor,
        reservedBalanceConvertedMinor: balConv.reservedBalanceMinor,
        committedBalanceConvertedMinor: balConv.committedBalanceMinor,
        freeBalanceConvertedMinor: balConv.freeBalanceMinor,
        netRevenueOriginalMinor: Number(netRevOrig),
        netRevenueConvertedMinor: Number(ctxNetRevConv),
        totalExpensesOriginalMinor: Number(expOrig),
        totalExpensesConvertedMinor: Number(ctxExpConv),
        netResultConvertedMinor: Number(ctxResConv),
      });
    }

    const totalNetRev = BigInt(
      dre.lines.find((l) => l.key === "NET_REVENUE")?.totalMinor ?? 0,
    );
    const totalExp = BigInt(
      dre.lines.find((l) => l.key === "OPERATIONAL_EXPENSES")?.totalMinor ??
        0,
    ) +
      BigInt(
        dre.lines.find((l) => l.key === "FINANCIAL_EXPENSE")?.totalMinor ?? 0,
      );
    const totalRes = BigInt(
      dre.lines.find((l) => l.key === "NET_OPERATIONAL_RESULT")?.totalMinor ??
        0,
    );

    // Merge appliedRates from both fx and realized
    const rateDedup = new Map<string, typeof dre.appliedRates[number]>();
    for (const r of [...fx.getAppliedRates(), ...realized.appliedRates]) {
      rateDedup.set(
        `${r.fromCurrencyCode}|${r.toCurrencyCode}|${r.rateDate}`,
        r,
      );
    }

    return {
      organizationId: params.tx.organizationId,
      targetCurrencyCode: params.targetCurrency,
      fromYearMonth: params.fromYearMonth,
      toYearMonth: params.toYearMonth,
      asOfDate: params.asOfDate,
      fxMode: params.fxMode,
      totalBankBalanceMinor: Number(totalBank),
      totalReservedBalanceMinor: Number(totalReserved),
      totalCommittedBalanceMinor: Number(totalCommitted),
      totalFreeBalanceMinor: Number(totalFree),
      totalNetRevenueMinor: Number(totalNetRev),
      totalExpensesMinor: Number(totalExp),
      totalNetResultMinor: Number(totalRes),
      netMarginBps: computeNetMarginBps(totalRes, totalNetRev),
      eliminatedInternalTransfersMinor: realized.eliminatedTransfersMinor,
      dre,
      contexts: contextDetails,
      appliedRates: Array.from(rateDedup.values()),
      missingExchangeRates: consMissingRates,
      warnings: consWarnings,
    };
  }

  // =========================================================================
  // Exportações (CSV PT-BR + PDF Snapshot com Auditoria Obrigatória)
  // =========================================================================

  private async buildExportPayloadInTx(
    tx: TenantTransaction,
    input: ExportCsvRequest | ExportPdfSnapshotRequest,
  ): Promise<{
    orgName: string;
    contextNames: string[];
    currencyCode: string;
    periodLabel: string;
    title: string;
    payload: PrintReportSnapshotDto["payload"];
  }> {
    const requestedIds = input.filters.contextIds ?? [];
    const { orgName, baseCurrencyCode, contexts } = await this
      .resolveOrgAndContextsInTx(tx, requestedIds, "report:export");
    const today = CivilDate.today(contexts[0].timezone).toString();
    const currentYm = today.slice(0, 7);
    const targetCurrency = this.resolveTargetCurrency(
      input.filters.targetCurrency,
      contexts,
      baseCurrencyCode,
    );
    const fxMode = input.filters.fxMode ?? "HISTORICAL_PERIOD";
    const contextNames = contexts.map((c) => c.name);

    switch (input.reportType) {
      case "DRE": {
        const fromYm = input.filters.fromYearMonth ?? currentYm;
        const toYm = input.filters.toYearMonth ?? fromYm;
        const dre = await this.computeDreInTx({
          tx,
          contexts,
          fromYearMonth: fromYm,
          toYearMonth: toYm,
          granularity: input.filters.granularity ?? "MONTHLY",
          mode: input.filters.mode ?? "EFFECTIVE_COMPETENCE",
          targetCurrency,
          fxMode,
          asOfDate: today,
          categoryId: input.filters.categoryId,
          costCenterId: input.filters.costCenterId,
        });
        return {
          orgName,
          contextNames,
          currencyCode: dre.currencyCode,
          periodLabel: `${fromYm} a ${toYm}`,
          title: "DRE Gerencial Operacional",
          payload: dre,
        };
      }
      case "CASH_FLOW_REALIZED": {
        const from = input.filters.from ?? `${currentYm}-01`;
        const to = input.filters.to ?? monthBounds(currentYm).end;
        const cf = await this.computeRealizedCashFlowInTx({
          tx,
          contexts,
          accountIds: input.filters.accountIds,
          from,
          to,
          groupBy: input.filters.groupBy ?? "MONTH",
          targetCurrency,
          fxMode,
          asOfDate: today,
        });
        return {
          orgName,
          contextNames,
          currencyCode: cf.currencyCode,
          periodLabel: `${from} a ${to}`,
          title: "Fluxo de Caixa Realizado",
          payload: cf,
        };
      }
      case "CASH_FLOW_PROJECTED": {
        const horizon = input.filters.horizonDays ?? 30;
        const proj = await this.computeProjectedCashFlowInTx({
          tx,
          contexts,
          asOfDate: today,
          horizonDays: horizon,
          includeOverdueOnDayZero: input.filters.includeOverdueOnDayZero ??
            true,
          liquidAccountsOnly: input.filters.liquidAccountsOnly ?? false,
          includeReserveProjection: input.filters.includeReserveProjection ??
            true,
          targetCurrency,
        });
        return {
          orgName,
          contextNames,
          currencyCode: proj.currencyCode,
          periodLabel: `${proj.asOfDate} a ${proj.endDate} (${horizon} dias)`,
          title: `Fluxo de Caixa Projetado (${horizon} dias)`,
          payload: proj,
        };
      }
      case "YOY": {
        const curYr = Number(today.slice(0, 4));
        const years = input.filters.years && input.filters.years.length > 0
          ? [...input.filters.years].sort((a, b) => a - b)
          : [curYr - 1, curYr];
        const yoy = await this.computeYoyInTx({
          tx,
          contexts,
          years,
          targetCurrency,
          fxMode,
          asOfDate: today,
          costCenterId: input.filters.costCenterId,
        });
        return {
          orgName,
          contextNames,
          currencyCode: yoy.currencyCode,
          periodLabel: years.join(" vs "),
          title: "Comparativo Anual (YoY)",
          payload: yoy,
        };
      }
      case "CONSOLIDATED": {
        const fromYm = input.filters.fromYearMonth ?? currentYm;
        const toYm = input.filters.toYearMonth ?? fromYm;
        const asOfDate = input.filters.asOfDate ?? today;
        const cons = await this.computeConsolidatedInTx({
          tx,
          contexts,
          fromYearMonth: fromYm,
          toYearMonth: toYm,
          asOfDate,
          targetCurrency: CurrencyRegistry.get(
            input.filters.targetCurrency ?? baseCurrencyCode,
          ).code,
          fxMode,
        });
        return {
          orgName,
          contextNames,
          currencyCode: cons.targetCurrencyCode,
          periodLabel: `${fromYm} a ${toYm}`,
          title: "Consolidador Multi-Contexto",
          payload: cons,
        };
      }
    }
  }

  async exportCsv(
    organizationId: string,
    userId: string,
    input: ExportCsvRequest,
  ): Promise<{ filename: string; content: string }> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const built = await this.buildExportPayloadInTx(tx, input);
      const generatedAtIso = new Date().toISOString();

      let content: string;
      switch (input.reportType) {
        case "DRE":
          content = serializeDreToCsv({
            organizationName: built.orgName,
            contextNames: built.contextNames,
            generatedAtIso,
            dre: built.payload as DreReportDto,
          });
          break;
        case "CASH_FLOW_REALIZED":
          content = serializeRealizedCashFlowToCsv({
            organizationName: built.orgName,
            contextNames: built.contextNames,
            generatedAtIso,
            cashFlow: built.payload as RealizedCashFlowDto,
          });
          break;
        case "CASH_FLOW_PROJECTED":
          content = serializeProjectedCashFlowToCsv({
            organizationName: built.orgName,
            contextNames: built.contextNames,
            generatedAtIso,
            projected: built.payload as ProjectedCashFlowDto,
          });
          break;
        case "YOY":
          content = serializeYoyToCsv({
            organizationName: built.orgName,
            contextNames: built.contextNames,
            generatedAtIso,
            yoy: built.payload as YearOverYearComparisonDto,
          });
          break;
        case "CONSOLIDATED":
          content = serializeConsolidatedToCsv({
            organizationName: built.orgName,
            generatedAtIso,
            consolidated: built.payload as ConsolidatedReportDto,
          });
          break;
      }

      await this.audit.log(tx, {
        contextId: input.filters.contextIds?.length === 1
          ? input.filters.contextIds[0]
          : null,
        action: "REPORT_EXPORTED",
        entityType: "financial_report",
        afterState: {
          reportType: input.reportType,
          format: "CSV",
          targetCurrencyCode: built.currencyCode,
          contextIds: input.filters.contextIds ?? [],
          filtersSummary: built.periodLabel,
        },
      });

      const slug = input.reportType.toLowerCase().replaceAll("_", "-");
      const filename = `relatorio-${slug}-${generatedAtIso.slice(0, 10)}.csv`;
      return { filename, content };
    });
  }

  async exportPdfSnapshot(
    organizationId: string,
    userId: string,
    input: ExportPdfSnapshotRequest,
  ): Promise<PrintReportSnapshotDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const [built, userRows] = await Promise.all([
        this.buildExportPayloadInTx(tx, input),
        tx.db
          .select({ fullName: users.fullName })
          .from(users)
          .where(eq(users.id, tx.userId))
          .limit(1),
      ]);

      await this.audit.log(tx, {
        contextId: input.filters.contextIds?.length === 1
          ? input.filters.contextIds[0]
          : null,
        action: "REPORT_EXPORTED",
        entityType: "financial_report",
        afterState: {
          reportType: input.reportType,
          format: "PDF",
          targetCurrencyCode: built.currencyCode,
          contextIds: input.filters.contextIds ?? [],
          filtersSummary: built.periodLabel,
        },
      });

      return {
        reportType: input.reportType,
        title: built.title,
        organizationName: built.orgName,
        contextNames: built.contextNames,
        currencyCode: built.currencyCode,
        periodLabel: built.periodLabel,
        generatedAt: new Date().toISOString(),
        generatedByName: userRows[0]?.fullName ?? "Usuário",
        payload: built.payload,
      };
    });
  }
}

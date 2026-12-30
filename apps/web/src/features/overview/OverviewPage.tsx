import { useRestoreEntry } from "@/features/ledger/useRestoreEntry.tsx";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  EyeOff,
  Landmark,
  Percent,
  Plus,
  Scale,
} from "lucide-react";
import type {
  ContextFourBalancesSummaryDto,
  CreditCardDto,
  CreditCardInvoiceSummaryDto,
  FinancialAccountDto,
  FinancialEntryDto,
  FinancialWarning,
  IgnoredEntriesSummaryDto,
  IndexedExpenseDivergenceDto,
  PlannedVsActualRowDto,
} from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { APP_ROUTES, cardInvoicePath, useRouter } from "@/app/router.tsx";
import { formatEntryDisplayHeader } from "@/shared/ui/entryDisplayLabel.ts";
import { MissingFxBanner } from "@/shared/ui/MissingFxBanner.tsx";
import {
  balancesSummaryApi,
  cardsApi,
  fetchAllEntriesPages,
  indexedExpensesApi,
  ledgerApi,
} from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  formatCivilDateBR,
  formatMinor,
  formatVariancePair,
  monthBoundsFromYearMonth,
  shiftYearMonth,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import {
  ContextDot,
  ContextTypeLabel,
  EntryStatusBadge,
  ToneBadge,
} from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { FourBalanceStrip } from "@/shared/ui/FourBalanceStrip.tsx";
import {
  IgnoreEntryModal,
  isEntryIgnorable,
  SettleEntryModal,
} from "@/features/ledger/EntryActionModals.tsx";
import { IndexedDivergenceBanner } from "@/features/planning/IndexedDivergenceBanner.tsx";
import {
  formatInvoiceMonthLabel,
  InvoiceStatusBadge,
} from "@/features/cards/cardLabels.tsx";
import { PayInvoiceDrawer } from "@/features/cards/PayInvoiceDrawer.tsx";

export function OverviewPage() {
  const { activeOrganization, hasPermission } = useAuth();
  const {
    activeContext,
    activeContextAccounts,
    activeContextCategories,
    warnings,
    loadingWorkspace,
    dataRevision,
    refreshWorkspace,
    notifyDataChanged,
    openQuickEntry,
    syncReserveWarnings,
  } = useFinanceWorkspace();
  const { pushToast } = useToast();
  const { restoreEntry, restoreDialog } = useRestoreEntry();
  const { navigate } = useRouter();

  const nowParts = useMemo(() => {
    const today = todayCivilDate(activeContext?.timezone);
    const [y, m] = today.split("-").map(Number);
    return { year: y, month: m };
  }, [activeContext?.timezone]);

  const [period, setPeriod] = useState(nowParts);
  const bounds = useMemo(
    () => monthBoundsFromYearMonth(period.year, period.month),
    [period],
  );

  const [pendingEntries, setPendingEntries] = useState<FinancialEntryDto[]>([]);
  const [plannedVsActual, setPlannedVsActual] = useState<
    PlannedVsActualRowDto[]
  >([]);
  const [balancesSummary, setBalancesSummary] = useState<
    ContextFourBalancesSummaryDto | null
  >(null);
  const [balanceWarnings, setBalanceWarnings] = useState<FinancialWarning[]>([]);
  const [openDivergences, setOpenDivergences] = useState<
    IndexedExpenseDivergenceDto[]
  >([]);
  const [cards, setCards] = useState<CreditCardDto[]>([]);
  const [payInvoiceTarget, setPayInvoiceTarget] = useState<{
    card: CreditCardDto;
    invoice: CreditCardInvoiceSummaryDto;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [settleTarget, setSettleTarget] = useState<FinancialEntryDto | null>(
    null,
  );
  const [settleUseReserve, setSettleUseReserve] = useState(false);
  const [ignoreTarget, setIgnoreTarget] = useState<FinancialEntryDto | null>(
    null,
  );
  const [ignoredSummary, setIgnoredSummary] = useState<IgnoredEntriesSummaryDto>(
    { totalCount: 0, byCurrency: [] },
  );
  const [showAllPending, setShowAllPending] = useState(false);

  useEffect(() => {
    setShowAllPending(false);
  }, [activeContext?.id, period.year, period.month]);

  const loadOverview = useCallback(async () => {
    if (!activeContext) return;
    setLoading(true);
    try {
      const canReadCards = hasPermission(activeContext.id, "card:read");
      const [
        overdueEntries,
        monthOpenEntries,
        pvaRes,
        balancesRes,
        cardsRes,
        divergencesRes,
        ignoredSummaryRes,
      ] = await Promise.all([
        fetchAllEntriesPages(activeContext.id, {
          dateField: "due",
          status: "OVERDUE",
        }),
        fetchAllEntriesPages(activeContext.id, {
          from: bounds.from,
          to: bounds.to,
          dateField: "due",
          status: "PENDING,PARTIALLY_SETTLED",
        }),
        ledgerApi
          .getPlannedVsActual(activeContext.id, {
            from: bounds.from,
            to: bounds.to,
            groupBy: "category",
          })
          .catch(() => ({ data: [] as PlannedVsActualRowDto[] })),
        balancesSummaryApi
          .getContextSummary(activeContext.id)
          .catch(() => null),
        canReadCards
          ? cardsApi.list(activeContext.id).catch(() => ({
            data: [] as CreditCardDto[],
          }))
          : Promise.resolve({ data: [] as CreditCardDto[] }),
        indexedExpensesApi
          .listDivergences(activeContext.id, { status: "OPEN" })
          .catch(() => ({ data: [] as IndexedExpenseDivergenceDto[] })),
        ledgerApi
          .getIgnoredSummary(activeContext.id, {
            from: bounds.from,
            to: bounds.to,
            dateField: "competence",
            dreEligibleOnly: true,
          })
          .catch(() => ({
            data: { totalCount: 0, byCurrency: [] } as IgnoredEntriesSummaryDto,
          })),
      ]);

      const mergedById = new Map<string, FinancialEntryDto>();
      for (const entry of [...overdueEntries, ...monthOpenEntries]) {
        if (
          entry.effectiveStatus === "OVERDUE" ||
          entry.effectiveStatus === "PENDING" ||
          entry.effectiveStatus === "PARTIALLY_SETTLED"
        ) {
          mergedById.set(entry.id, entry);
        }
      }

      const openEntries = Array.from(mergedById.values()).sort((a, b) => {
        const aOverdue = a.effectiveStatus === "OVERDUE" ? 0 : 1;
        const bOverdue = b.effectiveStatus === "OVERDUE" ? 0 : 1;
        if (aOverdue !== bOverdue) return aOverdue - bOverdue;
        const dueCmp = a.dueDate.localeCompare(b.dueDate);
        if (dueCmp !== 0) return dueCmp;
        const descCmp = a.description.localeCompare(b.description, "pt-BR");
        if (descCmp !== 0) return descCmp;
        return a.id.localeCompare(b.id);
      });
      setPendingEntries(openEntries);
      setPlannedVsActual(pvaRes.data);
      setIgnoredSummary(
        ignoredSummaryRes?.data &&
          typeof ignoredSummaryRes.data.totalCount === "number"
          ? ignoredSummaryRes.data
          : { totalCount: 0, byCurrency: [] },
      );
      setCards(Array.isArray(cardsRes.data) ? cardsRes.data : []);
      setOpenDivergences(
        Array.isArray(divergencesRes.data)
          ? divergencesRes.data.filter((d) => d.status === "OPEN")
          : [],
      );

      if (
        balancesRes?.data &&
        typeof balancesRes.data.bankBalanceMinor === "number"
      ) {
        setBalancesSummary(balancesRes.data);
        const liveWarnings = balancesRes.data.activeWarnings?.length
          ? balancesRes.data.activeWarnings
          : balancesRes.warnings;
        setBalanceWarnings(liveWarnings ?? []);
        syncReserveWarnings(activeContext.id, liveWarnings);
      } else {
        setBalancesSummary(null);
        setBalanceWarnings([]);
      }
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setLoading(false);
    }
  }, [activeContext, bounds.from, bounds.to, hasPermission, pushToast, syncReserveWarnings]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview, dataRevision]);

  const currencyCode = activeContext?.defaultCurrencyCode ??
    activeOrganization?.baseCurrencyCode ??
    "BRL";

  const { bankBalanceMinor, breakdowns } = useMemo(() => {
    const byCur = new Map<string, number>();
    let sameCurrencyTotal = 0;
    for (const acc of activeContextAccounts) {
      byCur.set(
        acc.currencyCode,
        (byCur.get(acc.currencyCode) ?? 0) + acc.derivedCurrentBalanceMinor,
      );
      if (acc.currencyCode === currencyCode) {
        sameCurrencyTotal += acc.derivedCurrentBalanceMinor;
      }
    }
    return {
      bankBalanceMinor: sameCurrencyTotal,
      breakdowns: Array.from(byCur.entries()).map(([code, amountMinor]) => ({
        currencyCode: code,
        amountMinor,
      })),
    };
  }, [activeContextAccounts, currencyCode]);

  const committedSummary = useMemo(() => {
    let total = 0;
    let count = 0;
    for (const e of pendingEntries) {
      if (e.entryKind !== "EXPENSE" || e.currencyCode !== currencyCode) continue;
      // PD-05 = A: Previsões manuais vencidas (PLANNED sem origem RECURRENCE/COMMITMENT)
      // aparecem como Atrasado na lista, mas não travam o Saldo Livre até confirmação.
      const isUncommittedPlanned =
        e.status === "PLANNED" &&
        e.originType !== "RECURRENCE" &&
        e.originType !== "COMMITMENT";
      if (isUncommittedPlanned) continue;
      total += Math.max(0, e.remainingAmountMinor);
      count += 1;
    }
    return { total, count };
  }, [pendingEntries, currencyCode]);

  const { overduePendingEntries, upcomingPendingEntries } = useMemo(() => {
    const overdue: FinancialEntryDto[] = [];
    const upcoming: FinancialEntryDto[] = [];
    for (const e of pendingEntries) {
      if (e.effectiveStatus === "OVERDUE") {
        overdue.push(e);
      } else {
        upcoming.push(e);
      }
    }
    return {
      overduePendingEntries: overdue,
      upcomingPendingEntries: upcoming,
    };
  }, [pendingEntries]);

  const COLLAPSED_MAX_VISIBLE = 8;
  const visiblePendingEntries = useMemo(() => {
    if (showAllPending) return pendingEntries;
    const upcomingLimit = Math.max(
      0,
      COLLAPSED_MAX_VISIBLE - overduePendingEntries.length,
    );
    return [
      ...overduePendingEntries,
      ...upcomingPendingEntries.slice(0, upcomingLimit),
    ];
  }, [
    showAllPending,
    pendingEntries,
    overduePendingEntries,
    upcomingPendingEntries,
  ]);
  const hiddenUpcomingCount =
    pendingEntries.length - visiblePendingEntries.length;
  const canToggleExpandPending =
    hiddenUpcomingCount > 0 ||
    (showAllPending &&
      pendingEntries.length > COLLAPSED_MAX_VISIBLE &&
      upcomingPendingEntries.length >
        Math.max(0, COLLAPSED_MAX_VISIBLE - overduePendingEntries.length));

  const monthResult = useMemo(() => {
    let plannedIncome = 0;
    let settledIncome = 0;
    let plannedExpense = 0;
    let settledExpense = 0;
    for (const row of plannedVsActual) {
      if (row.currencyCode !== currencyCode) continue;
      if (row.entryKind === "INCOME") {
        plannedIncome += row.plannedMinor;
        settledIncome += row.settledMinor;
      } else {
        plannedExpense += row.plannedMinor;
        settledExpense += row.settledMinor;
      }
    }
    return {
      plannedIncome,
      settledIncome,
      plannedExpense,
      settledExpense,
      netSettled: settledIncome - settledExpense,
    };
  }, [plannedVsActual, currencyCode]);

  const canCreate = activeContext
    ? hasPermission(activeContext.id, "entry:create")
    : false;
  const canUpdate = activeContext
    ? hasPermission(activeContext.id, "entry:update")
    : false;
  const canSettle = activeContext
    ? hasPermission(activeContext.id, "entry:settle")
    : false;
  const canIgnore = activeContext
    ? hasPermission(activeContext.id, "entry:ignore")
    : false;
  const canTransfer = activeContext
    ? hasPermission(activeContext.id, "transfer:create")
    : false;
  const canReconcile = activeContext
    ? hasPermission(activeContext.id, "account:reconcile")
    : false;
  const canManageReserves = activeContext
    ? hasPermission(activeContext.id, "reserve:manage")
    : false;
  const canPayInvoices = activeContext
    ? hasPermission(activeContext.id, "card:pay_invoice")
    : false;

  const cycleInvoices = useMemo(() => {
    return cards
      .map((card) => ({
        card,
        invoice: card.currentInvoiceSummary ?? null,
      }))
      .filter(
        (
          item,
        ): item is {
          card: CreditCardDto;
          invoice: CreditCardInvoiceSummaryDto;
        } =>
          Boolean(
            item.invoice &&
              item.invoice.remainingAmountMinor > 0 &&
              item.invoice.status !== "PAID" &&
              item.invoice.status !== "ROLLED_OVER",
          ),
      );
  }, [cards]);

  if (!activeContext) {
    if (loadingWorkspace) {
      return (
        <div className="space-y-4">
          <div className="h-12 w-56 bg-[var(--bg-surface-subtle)] rounded animate-pulse" />
          <FourBalanceStrip
            currencyCode={activeOrganization?.baseCurrencyCode ?? "BRL"}
            bankBalanceMinor={0}
            reservedMinor={0}
            committedMinor={0}
            freeBalanceMinor={0}
            activeAccountsCount={0}
            loading
          />
        </div>
      );
    }
    return (
      <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)]">
        <EmptyState
          icon={<Landmark className="w-5 h-5" aria-hidden="true" />}
          title="Nenhum perfil financeiro ativo"
          description="Crie um perfil financeiro (ex.: Pessoal, Família ou Empresa) para organizar contas, lançamentos e conferências."
          action={
            <Button
              variant="primary"
              onClick={() => navigate("/settings/contexts")}
            >
              Configurar perfis
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Cabeçalho da Página */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ContextDot contextType={activeContext.contextType} />
            <span className="text-[12px] font-medium text-[var(--text-secondary)]">
              {ContextTypeLabel(activeContext.contextType)} ·{" "}
              <span className="font-mono-ledger">
                {activeContext.defaultCurrencyCode}
              </span>
            </span>
          </div>
          <h1 className="mt-0.5 text-[20px] leading-7 font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            {activeContext.name}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Navegador de Mês Civil */}
          <div className="inline-flex items-center bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-sm)] h-9">
            <button
              type="button"
              onClick={() =>
                setPeriod((p) => shiftYearMonth(p.year, p.month, -1))}
              aria-label="Mês anterior"
              className="px-2 h-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] cursor-pointer rounded-l-[var(--radius-sm)]"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <span className="px-3 text-[13px] font-medium text-[var(--text-primary)] min-w-[148px] text-center">
              {bounds.label}
            </span>
            <button
              type="button"
              onClick={() =>
                setPeriod((p) => shiftYearMonth(p.year, p.month, 1))}
              aria-label="Próximo mês"
              className="px-2 h-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] cursor-pointer rounded-r-[var(--radius-sm)]"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {canTransfer && (
            <Button
              variant="secondary"
              size="md"
              iconLeft={<ArrowLeftRight className="w-4 h-4" aria-hidden="true" />}
              onClick={() => openQuickEntry({ tab: "TRANSFER" })}
            >
              Transferir
            </Button>
          )}

          {canCreate && (
            <Button
              variant="primary"
              size="md"
              iconLeft={<Plus className="w-4 h-4" aria-hidden="true" />}
              onClick={() => openQuickEntry()}
            >
              Novo Lançamento
            </Button>
          )}
        </div>
      </div>

      {/* Faixa dos Quatro Saldos */}
      <FourBalanceStrip
        currencyCode={balancesSummary?.currencyCode ?? currencyCode}
        bankBalanceMinor={balancesSummary?.bankBalanceMinor ?? bankBalanceMinor}
        reservedMinor={balancesSummary?.reservedBalanceMinor ?? 0}
        committedMinor={
          balancesSummary?.committedBalanceMinor ?? committedSummary.total
        }
        freeBalanceMinor={
          balancesSummary?.freeBalanceMinor ??
            bankBalanceMinor - committedSummary.total
        }
        activeAccountsCount={
          balancesSummary?.activeAccountsCount ?? activeContextAccounts.length
        }
        committedCount={
          balancesSummary?.committedCount ?? committedSummary.count
        }
        activeReservesCount={balancesSummary?.activeReservesCount}
        liquidBankBalanceMinor={balancesSummary?.liquidBankBalanceMinor}
        illiquidBankBalanceMinor={balancesSummary?.illiquidBankBalanceMinor}
        horizonLabel={
          activeOrganization?.committedHorizonMode === "NEXT_30_DAYS"
            ? "próximos 30 dias"
            : "fim do mês"
        }
        currencyBreakdowns={balancesSummary?.currencyBreakdowns ?? breakdowns}
        loading={loading && activeContextAccounts.length === 0}
        onClickReserved={
          hasPermission(activeContext.id, "reserve:read")
            ? () => navigate("/reserves")
            : undefined
        }
      />

      <MissingFxBanner
        missingRates={balancesSummary?.missingExchangeRates}
        warnings={balanceWarnings}
        targetCurrencyCode={balancesSummary?.currencyCode ?? currencyCode}
      />

      <IndexedDivergenceBanner
        divergences={openDivergences}
        canCreateEntry={canCreate}
        canUpdateEntry={canUpdate}
        onResolved={(_, resolved) => {
          setOpenDivergences((prev) =>
            prev.filter((d) => d.id !== resolved.id)
          );
          void refreshWorkspace();
          notifyDataChanged();
        }}
        onInspectExpense={() => navigate("/ledger")}
      />

      {/* Grid Funcional 65% / 35% */}
      <div className="grid grid-cols-1 xl:grid-cols-[1.85fr_1fr] gap-4 items-start">
        {/* Coluna Principal (65%) */}
        <div className="space-y-4">
          {/* 1. Pendências e Vencimentos Próximos */}
          <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                    Pendências e vencimentos do mês
                  </h2>
                  {overduePendingEntries.length > 0 && (
                    <ToneBadge tone="expense">
                      {overduePendingEntries.length}{" "}
                      {overduePendingEntries.length === 1
                        ? "atrasada"
                        : "atrasadas"}
                    </ToneBadge>
                  )}
                </div>
                <p className="text-[12px] text-[var(--text-secondary)]">
                  {pendingEntries.length === 0
                    ? "Contas em aberto com baixa rápida em 1 clique"
                    : overduePendingEntries.length > 0 &&
                        upcomingPendingEntries.length > 0
                    ? `${overduePendingEntries.length} ${
                        overduePendingEntries.length === 1
                          ? "atrasada"
                          : "atrasadas"
                      } · ${upcomingPendingEntries.length} a vencer · baixa rápida em 1 clique`
                    : overduePendingEntries.length > 0
                    ? `${overduePendingEntries.length} ${
                        overduePendingEntries.length === 1
                          ? "atrasada"
                          : "atrasadas"
                      } em aberto · baixa rápida em 1 clique`
                    : `${upcomingPendingEntries.length} a vencer em ${bounds.label} · baixa rápida em 1 clique`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate("/ledger")}
                className="text-[12px] font-medium text-[var(--accent-link)] hover:underline cursor-pointer"
              >
                Ver lançamentos
              </button>
            </div>

            {pendingEntries.length === 0 ? (
              <EmptyState
                icon={<Plus className="w-5 h-5" aria-hidden="true" />}
                title="Nenhuma pendência em aberto neste mês"
                description="Todas as contas atrasadas ou previstas para este período já foram pagas/recebidas ou ainda não foram lançadas."
                action={
                  canCreate ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => openQuickEntry()}
                    >
                      Registrar lançamento
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                <div className="divide-y divide-[var(--border-hairline)]">
                  {visiblePendingEntries.map((entry) => {
                    const displayHeader = formatEntryDisplayHeader(
                      entry,
                      activeContextCategories,
                    );
                    const isOverdue = entry.effectiveStatus === "OVERDUE";
                    const isOverdueForecast =
                      isOverdue && entry.status === "PLANNED";
                    return (
                      <div
                        key={entry.id}
                        className={`px-4 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 hover:bg-[var(--bg-surface-subtle)]/60 ${
                          isOverdue
                            ? "border-l-2 border-l-[var(--semantic-expense)]"
                            : ""
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                              {displayHeader.title}
                            </span>
                            <EntryStatusBadge
                              status={entry.effectiveStatus}
                              plannedMinor={entry.plannedAmountMinor}
                              settledMinor={entry.settledAmountMinor}
                            />
                          </div>
                          <div className="mt-0.5 text-[12px] text-[var(--text-secondary)] flex items-center gap-2 flex-wrap">
                            <span className="font-mono-ledger">
                              Venc. {formatCivilDateBR(entry.dueDate)}
                            </span>
                            {isOverdueForecast && (
                              <>
                                <span>·</span>
                                <span className="text-[var(--semantic-expense)] font-medium">
                                  Previsão vencida
                                </span>
                              </>
                            )}
                            {displayHeader.secondaryCategoryLabel && (
                              <>
                                <span>·</span>
                                <span className="truncate">
                                  {displayHeader.secondaryCategoryLabel}
                                </span>
                              </>
                            )}
                            {entry.amountMode === "PERCENTAGE_OF_REVENUE" &&
                              entry.indexation && (
                              <ToneBadge tone="accent">
                                <Percent className="w-2.5 h-2.5" aria-hidden="true" />
                                {entry.indexation.formulaLabelPT}
                              </ToneBadge>
                            )}
                            {entry.amountMode === "PERCENTAGE_OF_REVENUE" &&
                              entry.indexation?.awaitingBaseRevenue &&
                              entry.plannedAmountMinor === 0 && (
                              <ToneBadge tone="flow">
                                Aguardando receita base
                              </ToneBadge>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0 ml-auto">
                          <div className="text-right">
                            <div
                              className={`text-[13px] font-semibold tabular-nums ${
                                entry.entryKind === "INCOME"
                                  ? "text-[var(--semantic-income)]"
                                  : "text-[var(--text-primary)]"
                              }`}
                            >
                              {entry.entryKind === "INCOME" ? "+" : "−"}
                              {formatMinor(
                                entry.remainingAmountMinor,
                                entry.currencyCode,
                              )}
                            </div>
                            {entry.settledAmountMinor > 0 && (
                              <div className="text-[11px] tabular-nums text-[var(--text-muted)]">
                                Plan.{" "}
                                {formatMinor(
                                  entry.plannedAmountMinor,
                                  entry.currencyCode,
                                )}
                              </div>
                            )}
                          </div>

                          {(canIgnore && isEntryIgnorable(entry)) || canSettle ? (
                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              {canIgnore && isEntryIgnorable(entry) && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  aria-label={`Ignorar previsão ${displayHeader.title}`}
                                  title="Marcar como não ocorreu neste mês"
                                  iconLeft={
                                    <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                                  }
                                  onClick={() => setIgnoreTarget(entry)}
                                >
                                  Ignorar
                                </Button>
                              )}
                              {canSettle &&
                                canManageReserves &&
                                entry.entryKind === "EXPENSE" &&
                                (balancesSummary?.reservedBalanceMinor ?? 0) >
                                  0 && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    setSettleUseReserve(true);
                                    setSettleTarget(entry);
                                  }}
                                >
                                  Pagar com reserva
                                </Button>
                              )}
                              {canSettle && (
                                <Button
                                  variant="subtle"
                                  size="sm"
                                  onClick={() => {
                                    setSettleUseReserve(false);
                                    setSettleTarget(entry);
                                  }}
                                >
                                  {entry.entryKind === "INCOME" ? "Receber" : "Pagar"}
                                </Button>
                              )}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {canToggleExpandPending && (
                  <div className="px-4 py-2.5 bg-[var(--bg-surface-subtle)]/50 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12px] text-[var(--text-secondary)]">
                      {showAllPending
                        ? `Exibindo todas as ${pendingEntries.length} pendências em aberto`
                        : `Mostrando ${visiblePendingEntries.length} de ${pendingEntries.length} (${hiddenUpcomingCount} a vencer ${
                            hiddenUpcomingCount === 1 ? "oculta" : "ocultas"
                          } abaixo)`}
                    </span>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setShowAllPending((v) => !v)}
                    >
                      {showAllPending
                        ? "Recolher"
                        : `Ver todas as ${pendingEntries.length} pendências`}
                    </Button>
                  </div>
                )}
              </>
            )}
          </section>

          {/* 1b. Faturas de Cartão do Ciclo */}
          {cycleInvoices.length > 0 && (
            <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CreditCard
                    className="w-4 h-4 text-[var(--accent-link)]"
                    aria-hidden="true"
                  />
                  <div>
                    <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                      Faturas de cartão do ciclo
                    </h2>
                    <p className="text-[12px] text-[var(--text-secondary)]">
                      Incluídas automaticamente no Saldo Comprometido
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(APP_ROUTES.CARDS)}
                  className="text-[12px] font-medium text-[var(--accent-link)] hover:underline cursor-pointer"
                >
                  Ver cartões
                </button>
              </div>

              <div className="divide-y divide-[var(--border-hairline)]">
                {cycleInvoices.map(({ card, invoice }) => (
                  <div
                    key={invoice.id}
                    className="px-4 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 hover:bg-[var(--bg-surface-subtle)]/60"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[13px] font-medium text-[var(--text-primary)]">
                          {card.name} ·{" "}
                          {formatInvoiceMonthLabel(
                            invoice.referenceYearMonth,
                            "full",
                          )}
                        </span>
                        <InvoiceStatusBadge status={invoice.effectiveStatus} />
                      </div>
                      <div className="mt-0.5 text-[12px] text-[var(--text-secondary)] font-mono-ledger">
                        Venc. {formatCivilDateBR(invoice.dueDate)}
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0 ml-auto">
                      <span className="text-[13px] font-semibold tabular-nums text-[var(--text-primary)]">
                        {formatMinor(
                          invoice.remainingAmountMinor,
                          invoice.currencyCode,
                        )}
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => navigate(cardInvoicePath(invoice.id))}
                      >
                        Ver fatura
                      </Button>
                      {canPayInvoices && (
                        <Button
                          variant="subtle"
                          size="sm"
                          onClick={() => setPayInvoiceTarget({ card, invoice })}
                        >
                          Pagar
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 2. Planejado vs Realizado por Categoria */}
          <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
              <div>
                <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                  Planejado vs. Realizado por categoria
                </h2>
                <p className="text-[12px] text-[var(--text-secondary)]">
                  Comparativo preservando o orçamento original de {bounds.label}
                </p>
              </div>
            </div>

            {plannedVsActual.length === 0 ? (
              <div className="px-4 py-6 text-center text-[13px] text-[var(--text-secondary)]">
                Ainda não há movimentações classificadas por categoria para{" "}
                {bounds.label}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-hairline)]">
                      <th className="py-2 px-4 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                        Categoria
                      </th>
                      <th className="py-2 px-3 text-right text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                        Previsto
                      </th>
                      <th className="py-2 px-3 text-right text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                        Pago / Recebido
                      </th>
                      <th className="py-2 px-4 text-right text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                        Diferença
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hairline)]">
                    {plannedVsActual.map((row) => {
                      const ratio = row.plannedMinor > 0
                        ? Math.min(100, Math.round((row.settledMinor / row.plannedMinor) * 100))
                        : row.settledMinor > 0
                        ? 100
                        : 0;
                      const exceeded = row.entryKind === "EXPENSE" &&
                        row.settledMinor > row.plannedMinor;
                      const v = formatVariancePair(
                        row.plannedMinor,
                        row.settledMinor,
                        row.currencyCode,
                      );

                      return (
                        <tr key={`${row.id}-${row.currencyCode}`}>
                          <td className="py-2.5 px-4 text-[13px]">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium text-[var(--text-primary)]">
                                {row.label}
                              </span>
                              <span className="text-[11px] text-[var(--text-muted)]">
                                {row.entryKind === "INCOME"
                                  ? "Receita"
                                  : "Despesa"}
                              </span>
                            </div>
                            <div className="mt-1.5 h-[3px] w-full bg-[var(--bg-surface-subtle)] rounded-xs overflow-hidden">
                              <div
                                className="h-full"
                                style={{
                                  width: `${ratio}%`,
                                  backgroundColor: exceeded
                                    ? "var(--semantic-expense)"
                                    : row.entryKind === "INCOME"
                                    ? "var(--semantic-income)"
                                    : "var(--accent-primary)",
                                }}
                              />
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right text-[13px] tabular-nums text-[var(--text-secondary)]">
                            {formatMinor(row.plannedMinor, row.currencyCode)}
                          </td>
                          <td className="py-2.5 px-3 text-right text-[13px] font-medium tabular-nums text-[var(--text-primary)]">
                            {formatMinor(row.settledMinor, row.currencyCode)}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right text-[12px] font-medium tabular-nums ${
                              exceeded
                                ? "text-[var(--semantic-expense)]"
                                : "text-[var(--text-secondary)]"
                            }`}
                          >
                            {v.isZero
                              ? "No alvo"
                              : `${v.absoluteText} (${v.percentText})`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {ignoredSummary.totalCount > 0 && (
              <div className="px-4 py-2.5 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]/50 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1.5 flex-wrap">
                  <EyeOff
                    className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    {ignoredSummary.totalCount === 1
                      ? "1 previsão ignorada neste mês"
                      : `${ignoredSummary.totalCount} previsões ignoradas neste mês`}
                    {ignoredSummary.byCurrency.length > 0 && (
                      <>
                        {" "}
                        (total{" "}
                        <span className="tabular-nums font-medium text-[var(--text-primary)]">
                          {ignoredSummary.byCurrency
                            .map((item) =>
                              formatMinor(
                                item.totalPlannedMinor,
                                item.currencyCode,
                              )
                            )
                            .join(" · ")}
                        </span>
                        )
                      </>
                    )}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      `/ledger?status=IGNORED&from=${encodeURIComponent(bounds.from)}&to=${encodeURIComponent(bounds.to)}&dateField=competence`,
                    )}
                  className="text-[12px] font-medium text-[var(--accent-link)] hover:underline cursor-pointer"
                >
                  Ver ignoradas
                </button>
              </div>
            )}
          </section>
        </div>

        {/* Coluna Lateral Estrutural (35%) */}
        <div className="space-y-4">
          {/* Contas do Contexto */}
          <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                Contas &amp; Bancos
              </h2>
              <button
                type="button"
                onClick={() => navigate("/accounts")}
                className="text-[12px] font-medium text-[var(--accent-link)] hover:underline cursor-pointer"
              >
                Gerenciar
              </button>
            </div>

            {activeContextAccounts.length === 0 ? (
              <EmptyState
                icon={<Landmark className="w-5 h-5" aria-hidden="true" />}
                title="Sem contas ativas"
                description="Cadastre uma conta corrente, carteira ou dinheiro para acompanhar saldos."
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => navigate("/accounts")}
                  >
                    Cadastrar conta
                  </Button>
                }
              />
            ) : (
              <ul className="divide-y divide-[var(--border-hairline)]">
                {activeContextAccounts.map((acc: FinancialAccountDto) => {
                  const accountWarning = warnings.find(
                    (w) =>
                      w.code === "UNCOVERED_RESERVE_ACCOUNT" &&
                      w.accountId === acc.id,
                  );

                  return (
                    <li
                      key={acc.id}
                      className="px-4 py-3 hover:bg-[var(--bg-surface-subtle)]/50 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                            {acc.name}
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1.5 flex-wrap">
                            {acc.institution && <span>{acc.institution}</span>}
                            <span>·</span>
                            <span>
                              {acc.isLiquid
                                ? "Disponível na hora"
                                : "Aplicado / Com carência"}
                            </span>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div
                            className={`text-[14px] font-semibold tabular-nums ${
                              acc.derivedCurrentBalanceMinor < 0
                                ? "text-[var(--semantic-expense)]"
                                : "text-[var(--text-primary)]"
                            }`}
                          >
                            {formatMinor(
                              acc.derivedCurrentBalanceMinor,
                              acc.currencyCode,
                            )}
                          </div>
                          {accountWarning?.deficitMinor !== undefined && (
                            <ToneBadge tone="warning">
                              Déficit −
                              {formatMinor(
                                Math.abs(accountWarning.deficitMinor),
                                accountWarning.currencyCode ?? acc.currencyCode,
                              )}
                            </ToneBadge>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[12px]">
                        {canCreate && (
                          <button
                            type="button"
                            onClick={() =>
                              openQuickEntry({
                                contextId: acc.contextId,
                                accountId: acc.id,
                              })}
                            className="inline-flex items-center gap-1 font-medium text-[var(--accent-link)] hover:underline cursor-pointer"
                          >
                            <Plus className="w-3 h-3" aria-hidden="true" />
                            Lançar nesta conta
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            navigate(`/ledger?tab=statement&accountId=${acc.id}`)}
                          className="text-[var(--accent-link)] hover:underline cursor-pointer"
                        >
                          Ver extrato
                        </button>
                        {canReconcile && (
                          <button
                            type="button"
                            onClick={() =>
                              navigate(`/accounts/${acc.id}/reconcile`)}
                            className="inline-flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            <Scale className="w-3 h-3" aria-hidden="true" />
                            Conferir saldo
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Resultado Parcial do Mês */}
          <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4 space-y-3">
            <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
              Resultado do mês (DRE · {bounds.label})
            </h2>

            <div className="space-y-2 text-[13px]">
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">
                  Receitas realizadas
                </span>
                <span className="font-semibold tabular-nums text-[var(--semantic-income)]">
                  +{formatMinor(monthResult.settledIncome, currencyCode)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                <span>Receitas previstas</span>
                <span className="tabular-nums">
                  {formatMinor(monthResult.plannedIncome, currencyCode)}
                </span>
              </div>

              <div className="h-px bg-[var(--border-hairline)] my-1" />

              <div className="flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">
                  Despesas realizadas
                </span>
                <span className="font-semibold tabular-nums text-[var(--semantic-expense)]">
                  −{formatMinor(monthResult.settledExpense, currencyCode)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[12px] text-[var(--text-muted)]">
                <span>Despesas previstas</span>
                <span className="tabular-nums">
                  {formatMinor(monthResult.plannedExpense, currencyCode)}
                </span>
              </div>

              <div className="h-px bg-[var(--border-strong)] my-1" />

              <div className="flex items-center justify-between pt-0.5">
                <span className="font-semibold text-[var(--text-primary)]">
                  Resultado líquido realizado
                </span>
                <span
                  className={`font-semibold tabular-nums ${
                    monthResult.netSettled >= 0
                      ? "text-[var(--semantic-income)]"
                      : "text-[var(--semantic-expense)]"
                  }`}
                >
                  {formatMinor(monthResult.netSettled, currencyCode, {
                    signed: true,
                  })}
                </span>
              </div>
            </div>

            <p className="text-[11px] text-[var(--text-muted)] pt-1 border-t border-[var(--border-hairline)]">
              Transferências entre contas ou perfis apenas trocam o dinheiro de
              lugar e não entram neste resultado.
            </p>
          </section>
        </div>
      </div>

      <SettleEntryModal
        entry={settleTarget}
        accounts={activeContextAccounts}
        contextTimezone={activeContext.timezone}
        defaultUseReserve={settleUseReserve}
        canManageReserves={canManageReserves}
        onClose={() => {
          setSettleTarget(null);
          setSettleUseReserve(false);
        }}
        onSuccess={() => {
          void refreshWorkspace();
          notifyDataChanged();
        }}
      />

      <IgnoreEntryModal
        entry={ignoreTarget}
        onClose={() => setIgnoreTarget(null)}
        onSuccess={(updated) => {
          void refreshWorkspace();
          notifyDataChanged();
          pushToast({
            tone: "info",
            message: "Previsão ignorada (não ocorreu).",
            durationMs: 7000,
            action: {
              label: "Desfazer",
              onClick: () => {
                void restoreEntry(updated.id)
                  .then((restored) => {
                    if (!restored) return;
                    pushToast({
                      tone: "success",
                      message: "Previsão restaurada com sucesso.",
                    });
                    void refreshWorkspace();
                    notifyDataChanged();
                  })
                  .catch((err) => {
                    pushToast({
                      tone: "error",
                      message: humanizeUnknownError(err).message,
                    });
                  });
              },
            },
          });
        }}
      />

      <PayInvoiceDrawer
        open={Boolean(payInvoiceTarget)}
        onClose={() => setPayInvoiceTarget(null)}
        card={payInvoiceTarget?.card ?? null}
        invoice={payInvoiceTarget?.invoice ?? null}
        accounts={activeContextAccounts}
        contextTimezone={activeContext.timezone}
        onSuccess={() => {
          void refreshWorkspace();
          notifyDataChanged();
        }}
      />
      {restoreDialog}
    </div>
  );
}

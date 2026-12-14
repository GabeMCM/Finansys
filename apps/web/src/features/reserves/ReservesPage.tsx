import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownLeft,
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  List,
  Pencil,
  PiggyBank,
  Plus,
  Search,
  SkipForward,
  Trash2,
} from "lucide-react";
import type {
  ContextFourBalancesSummaryDto,
  ReserveDto,
  ReserveStatus,
  ScheduledContributionItemDto,
} from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { balancesSummaryApi, reservesApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  formatCivilDateBR,
  formatMinor,
  shiftYearMonth,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import { ContextDot, ToneBadge } from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { FourBalanceStrip } from "@/shared/ui/FourBalanceStrip.tsx";
import { SafeDeleteConfirmModal } from "@/shared/ui/SafeDeleteConfirmModal.tsx";
import { ContextRequiredNotice } from "@/features/planning/ContextRequiredNotice.tsx";
import { formatYearMonthPT } from "@/features/planning/planningLabels.ts";
import { ReserveClosingModal } from "./ReserveClosingModal.tsx";
import { ReserveContributionDrawer } from "./ReserveContributionDrawer.tsx";
import { ReserveDetailDrawer } from "./ReserveDetailDrawer.tsx";
import { ReserveDrawer } from "./ReserveDrawer.tsx";
import {
  describeRemainingTargetDate,
  formatReserveProgressBps,
  humanizeReserveStatus,
  humanizeScheduledItemStatus,
} from "./reserveLabels.ts";
import { ReserveRedemptionDrawer } from "./ReserveRedemptionDrawer.tsx";

export function ReservesPage() {
  const { activeOrganization, hasPermission } = useAuth();
  const {
    activeContext,
    activeContextAccounts,
    activeContextCategories,
    currencies,
    dataRevision,
    refreshWorkspace,
    notifyDataChanged,
    syncReserveWarnings,
  } = useFinanceWorkspace();
  const { pushToast } = useToast();

  const today = todayCivilDate(activeContext?.timezone);
  const initialYm = useMemo(() => {
    const [y, m] = today.split("-").map(Number);
    return { year: y, month: m };
  }, [today]);

  const [schedulePeriod, setSchedulePeriod] = useState(initialYm);
  const scheduleYearMonth = `${schedulePeriod.year}-${
    String(schedulePeriod.month).padStart(2, "0")
  }`;

  const [statusFilter, setStatusFilter] = useState<ReserveStatus | "ALL">(
    "ACTIVE",
  );
  const [allocationFilter, setAllocationFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"CARDS" | "TABLE">("CARDS");

  const [reserves, setReserves] = useState<ReserveDto[]>([]);
  const [scheduledItems, setScheduledItems] = useState<
    ScheduledContributionItemDto[]
  >([]);
  const [balancesSummary, setBalancesSummary] = useState<
    ContextFourBalancesSummaryDto | null
  >(null);
  const [loading, setLoading] = useState(false);
  const [busyScheduleKey, setBusyScheduleKey] = useState<string | null>(null);

  // Drawers & Modals
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingReserve, setEditingReserve] = useState<ReserveDto | null>(null);
  const [contributeTarget, setContributeTarget] = useState<ReserveDto | null>(
    null,
  );
  const [redeemTarget, setRedeemTarget] = useState<{
    reserve: ReserveDto;
    tab: "FREE" | "EXPENSE";
  } | null>(null);
  const [detailTarget, setDetailTarget] = useState<ReserveDto | null>(null);
  const [closingTarget, setClosingTarget] = useState<{
    reserve: ReserveDto;
    mode: "complete" | "cancel";
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ReserveDto | null>(null);

  const loadData = useCallback(async () => {
    if (!activeContext) return;
    setLoading(true);
    try {
      const [resRes, schRes, balRes] = await Promise.all([
        reservesApi.list(activeContext.id, {
          status: statusFilter === "ALL" ? undefined : statusFilter,
        }),
        reservesApi
          .listScheduledContributions(activeContext.id, {
            yearMonth: scheduleYearMonth,
          })
          .catch(() => ({ data: [] as ScheduledContributionItemDto[] })),
        balancesSummaryApi
          .getContextSummary(activeContext.id)
          .catch(() => null),
      ]);

      setReserves(resRes.data);
      setScheduledItems(schRes.data);
      if (balRes?.data && typeof balRes.data.bankBalanceMinor === "number") {
        setBalancesSummary(balRes.data);
        const liveWarnings = balRes.data.activeWarnings?.length
          ? balRes.data.activeWarnings
          : balRes.warnings;
        syncReserveWarnings(activeContext.id, liveWarnings);
      } else {
        setBalancesSummary(null);
      }
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setLoading(false);
    }
  }, [
    activeContext,
    statusFilter,
    scheduleYearMonth,
    pushToast,
    syncReserveWarnings,
  ]);

  useEffect(() => {
    void loadData();
  }, [loadData, dataRevision]);

  const handleAfterMutation = useCallback(() => {
    void refreshWorkspace();
    notifyDataChanged();
  }, [refreshWorkspace, notifyDataChanged]);

  const filteredReserves = useMemo(() => {
    return reserves.filter((r) => {
      if (allocationFilter === "GLOBAL" && r.linkedAccountId !== null) {
        return false;
      }
      if (
        allocationFilter !== "ALL" &&
        allocationFilter !== "GLOBAL" &&
        r.linkedAccountId !== allocationFilter
      ) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const hay = `${r.name} ${r.description ?? ""} ${
          r.linkedAccountName ?? ""
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [reserves, allocationFilter, searchQuery]);

  if (!activeContext) {
    return (
      <ContextRequiredNotice featureLabel="gerenciar suas reservas financeiras" />
    );
  }

  const canManage = hasPermission(activeContext.id, "reserve:manage");
  const actionableScheduledCount = scheduledItems.filter(
    (s) => s.status === "PLANNED" || s.status === "PENDING",
  ).length;

  async function handleConfirmScheduled(item: ScheduledContributionItemDto) {
    const key = `${item.scheduleId}:${item.occurrenceKey}`;
    setBusyScheduleKey(key);
    try {
      const sourceAccountId = item.defaultContributionMode === "TRANSFER"
        ? (item.suggestedSourceAccountId ??
          activeContextAccounts.find((a) => a.id !== item.linkedAccountId)?.id)
        : undefined;

      await reservesApi.confirmScheduledContribution(item.reserveId, {
        occurrenceKey: item.occurrenceKey,
        movementDate: today,
        mode: item.defaultContributionMode,
        amountMinor: item.plannedAmountMinor,
        sourceAccountId,
        targetAccountId: item.defaultContributionMode === "TRANSFER"
          ? (item.linkedAccountId ?? undefined)
          : undefined,
      });
      pushToast({
        tone: "success",
        message: `Depósito programado de ${
          formatMinor(item.plannedAmountMinor, item.currencyCode)
        } confirmado em "${item.reserveName}".`,
      });
      handleAfterMutation();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setBusyScheduleKey(null);
    }
  }

  async function handleSkipScheduled(item: ScheduledContributionItemDto) {
    const key = `${item.scheduleId}:${item.occurrenceKey}`;
    setBusyScheduleKey(key);
    try {
      await reservesApi.skipScheduledOccurrence(item.reserveId, {
        occurrenceKey: item.occurrenceKey,
      });
      pushToast({
        tone: "info",
        message: `Lembrete de "${item.reserveName}" pulado neste mês.`,
      });
      handleAfterMutation();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setBusyScheduleKey(null);
    }
  }

  const currencyCode = balancesSummary?.currencyCode ??
    activeContext.defaultCurrencyCode;
  const fallbackBankMinor = activeContextAccounts
    .filter((a) => a.currencyCode === currencyCode)
    .reduce((sum, a) => sum + a.derivedCurrentBalanceMinor, 0);

  return (
    <div className="space-y-4">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)]">
            <ContextDot contextType={activeContext.contextType} />
            <span>{activeContext.name}</span>
            <span>·</span>
            <span>Separação patrimonial e metas financeiras</span>
          </div>
          <h1 className="mt-0.5 text-[20px] leading-7 font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Reservas Financeiras
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Modo de visualização"
            className="inline-flex rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5"
          >
            <button
              type="button"
              onClick={() => setViewMode("CARDS")}
              aria-pressed={viewMode === "CARDS"}
              className={`px-2.5 py-1.5 rounded-[var(--radius-xs)] text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                viewMode === "CARDS"
                  ? "bg-[var(--bg-surface-subtle)] text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Cards</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("TABLE")}
              aria-pressed={viewMode === "TABLE"}
              className={`px-2.5 py-1.5 rounded-[var(--radius-xs)] text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                viewMode === "TABLE"
                  ? "bg-[var(--bg-surface-subtle)] text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <List className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Tabela</span>
            </button>
          </div>

          {canManage && (
            <Button
              variant="primary"
              size="md"
              iconLeft={<Plus className="w-4 h-4" aria-hidden="true" />}
              onClick={() => {
                setEditingReserve(null);
                setDrawerOpen(true);
              }}
            >
              Nova reserva
            </Button>
          )}
        </div>
      </div>

      {/* Faixa dos Quatro Saldos */}
      <FourBalanceStrip
        currencyCode={currencyCode}
        bankBalanceMinor={balancesSummary?.bankBalanceMinor ?? fallbackBankMinor}
        reservedMinor={balancesSummary?.reservedBalanceMinor ?? 0}
        committedMinor={balancesSummary?.committedBalanceMinor ?? 0}
        freeBalanceMinor={
          balancesSummary?.freeBalanceMinor ?? fallbackBankMinor
        }
        activeAccountsCount={
          balancesSummary?.activeAccountsCount ?? activeContextAccounts.length
        }
        committedCount={balancesSummary?.committedCount}
        activeReservesCount={balancesSummary?.activeReservesCount}
        liquidBankBalanceMinor={balancesSummary?.liquidBankBalanceMinor}
        illiquidBankBalanceMinor={balancesSummary?.illiquidBankBalanceMinor}
        horizonLabel={
          activeOrganization?.committedHorizonMode === "NEXT_30_DAYS"
            ? "próximos 30 dias"
            : "fim do mês"
        }
        currencyBreakdowns={balancesSummary?.currencyBreakdowns}
        loading={loading && !balancesSummary}
      />

      {/* Aportes Programados do Mês */}
      {(scheduledItems.length > 0 || actionableScheduledCount > 0) && (
        <section
          aria-label="Valores programados para guardar"
          className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-surface-subtle)]/50">
            <div className="flex items-center gap-2">
              <CalendarClock
                className="w-4 h-4 text-[var(--flow-neutral)]"
                aria-hidden="true"
              />
              <div>
                <h2 className="text-[13px] font-semibold text-[var(--text-primary)]">
                  Valores programados para guardar — {formatYearMonthPT(scheduleYearMonth)}
                </h2>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {actionableScheduledCount > 0
                    ? `${actionableScheduledCount} ${
                      actionableScheduledCount === 1
                        ? "depósito na reserva aguardando confirmação"
                        : "depósitos na reserva aguardando confirmação"
                    } em 1 clique`
                    : "Todos os lembretes programados do mês foram tratados"}
                </p>
              </div>
            </div>

            <div className="inline-flex items-center border border-[var(--border-hairline)] rounded-[var(--radius-sm)] h-8 bg-[var(--bg-surface)]">
              <button
                type="button"
                onClick={() =>
                  setSchedulePeriod((p) => shiftYearMonth(p.year, p.month, -1))}
                aria-label="Mês anterior"
                className="px-2 h-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <span className="px-2.5 text-[12px] font-medium min-w-[92px] text-center">
                {formatYearMonthPT(scheduleYearMonth)}
              </span>
              <button
                type="button"
                onClick={() =>
                  setSchedulePeriod((p) => shiftYearMonth(p.year, p.month, 1))}
                aria-label="Próximo mês"
                className="px-2 h-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <ul className="divide-y divide-[var(--border-hairline)]">
            {scheduledItems.map((item) => {
              const key = `${item.scheduleId}:${item.occurrenceKey}`;
              const isBusy = busyScheduleKey === key;
              const isActionable = canManage &&
                (item.status === "PLANNED" || item.status === "PENDING");
              return (
                <li
                  key={key}
                  className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-medium text-[var(--text-primary)]">
                        {item.reserveName}
                      </span>
                      <ToneBadge
                        tone={item.status === "CONFIRMED"
                          ? "income"
                          : item.status === "SKIPPED"
                          ? "neutral"
                          : "warning"}
                      >
                        {humanizeScheduledItemStatus(item.status)}
                      </ToneBadge>
                    </div>
                    <div className="text-[12px] text-[var(--text-secondary)] flex flex-wrap items-center gap-2 mt-0.5">
                      <span className="font-mono-ledger">
                        Previsto para {formatCivilDateBR(item.dueDate)}
                      </span>
                      <span>·</span>
                      <span>
                        {item.defaultContributionMode === "TRANSFER"
                          ? "Com transferência"
                          : "Separar saldo existente"}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 ml-auto">
                    <span className="text-[13px] font-semibold font-mono-ledger tabular-nums text-[var(--flow-neutral)] mr-1">
                      {formatMinor(item.plannedAmountMinor, item.currencyCode)}
                    </span>
                    {isActionable && (
                      <>
                        <Button
                          variant="primary"
                          size="sm"
                          loading={isBusy}
                          iconLeft={
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          }
                          onClick={() => handleConfirmScheduled(item)}
                        >
                          Confirmar agora
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={isBusy}
                          iconLeft={
                            <SkipForward
                              className="w-3.5 h-3.5"
                              aria-hidden="true"
                            />
                          }
                          onClick={() => handleSkipScheduled(item)}
                        >
                          Pular mês
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Filtros horizontais */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "ACTIVE", label: "Ativas" },
              { id: "COMPLETED", label: "Concluídas" },
              { id: "CANCELLED", label: "Canceladas" },
              { id: "ALL", label: "Todas" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-[12px] font-medium cursor-pointer transition-colors ${
                statusFilter === tab.id
                  ? "bg-[var(--accent-primary-subtle)] text-[var(--accent-link)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 flex-1 sm:flex-initial justify-end">
          <select
            aria-label="Filtrar por alocação"
            value={allocationFilter}
            onChange={(e) => setAllocationFilter(e.target.value)}
            className="ledger-input h-8 text-[12px]"
          >
            <option value="ALL">Todas as alocações</option>
            <option value="GLOBAL">Apenas Globais</option>
            {activeContextAccounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                Vinculada: {acc.name}
              </option>
            ))}
          </select>

          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar reserva..."
              aria-label="Buscar reserva por nome"
              className="ledger-input h-8 pl-8 text-[12px] w-44 sm:w-52"
            />
          </div>
        </div>
      </div>

      {/* Lista de Reservas */}
      {loading && reserves.length === 0 ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-8 text-center text-[13px] text-[var(--text-muted)]">
          Carregando reservas financeiras...
        </div>
      ) : filteredReserves.length === 0 ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)]">
          <EmptyState
            icon={<PiggyBank className="w-5 h-5" aria-hidden="true" />}
            title="Nenhuma reserva encontrada"
            description="Separe recursos do seu Saldo Livre para emergências, compras planejadas ou metas anuais sem alterar seu resultado mensal."
            action={
              canManage ? (
                <Button
                  variant="primary"
                  size="sm"
                  iconLeft={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
                  onClick={() => {
                    setEditingReserve(null);
                    setDrawerOpen(true);
                  }}
                >
                  Criar primeira reserva
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : viewMode === "CARDS" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredReserves.map((res) => {
            const fillPct = res.progressPercentBps !== null
              ? Math.min(100, res.progressPercentBps / 100)
              : 0;
            const horizon = describeRemainingTargetDate(res.targetDate, today);
            const isActive = res.status === "ACTIVE";

            return (
              <article
                key={res.id}
                className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4 flex flex-col justify-between gap-3.5 hover:border-[var(--border-strong)] transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => setDetailTarget(res)}
                        className="text-left text-[15px] font-semibold text-[var(--text-primary)] hover:text-[var(--accent-link)] truncate block max-w-full cursor-pointer"
                      >
                        {res.name}
                      </button>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                        <span className="px-1.5 py-0.5 rounded-[var(--radius-xs)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]">
                          {res.linkedAccountName
                            ? `Conta: ${res.linkedAccountName}`
                            : "Global no perfil"}
                        </span>
                        <span className="font-mono-ledger text-[var(--text-muted)]">
                          {res.currencyCode}
                        </span>
                      </div>
                    </div>

                    <ToneBadge
                      tone={res.status === "ACTIVE"
                        ? "neutral"
                        : res.status === "COMPLETED"
                        ? "income"
                        : "expense"}
                    >
                      {humanizeReserveStatus(res.status)}
                    </ToneBadge>
                  </div>

                  {/* Saldos e Progresso */}
                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[20px] font-semibold font-mono-ledger tabular-nums tracking-[-0.02em] text-[var(--flow-neutral)]">
                        {formatMinor(
                          res.accumulatedBalanceMinor,
                          res.currencyCode,
                        )}
                      </span>
                      {res.targetAmountMinor !== null && (
                        <span className="text-[12px] text-[var(--text-secondary)] tabular-nums">
                          de{" "}
                          {formatMinor(res.targetAmountMinor, res.currencyCode)}
                        </span>
                      )}
                    </div>

                    {res.targetAmountMinor !== null && (
                      <div className="mt-2 space-y-1">
                        <div
                          role="progressbar"
                          aria-valuenow={Math.round(fillPct)}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`Progresso da meta da reserva: ${
                            Math.round(fillPct)
                          }%`}
                          className="h-1.5 rounded-full bg-[var(--border-hairline)] overflow-hidden"
                        >
                          <div
                            className="h-full bg-[var(--flow-neutral)] transition-[width] duration-300"
                            style={{ width: `${fillPct}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] tabular-nums">
                          <span>
                            {formatReserveProgressBps(res.progressPercentBps)}{" "}
                            atingido
                          </span>
                          {horizon && <span>{horizon}</span>}
                        </div>
                      </div>
                    )}
                  </div>

                  {res.suggestedMonthlyContributionMinor !== null &&
                    res.suggestedMonthlyContributionMinor > 0 && (
                    <div className="text-[12px] text-[var(--text-secondary)] flex items-center justify-between pt-2 border-t border-[var(--border-hairline)]">
                      <span>Sugerido por mês</span>
                      <span className="font-semibold font-mono-ledger tabular-nums text-[var(--text-primary)]">
                        {formatMinor(
                          res.suggestedMonthlyContributionMinor,
                          res.currencyCode,
                        )}
                      </span>
                    </div>
                  )}
                </div>

                {/* Rodapé de Ações */}
                <div className="pt-2.5 border-t border-[var(--border-hairline)] flex flex-wrap items-center gap-2">
                  {canManage && isActive && (
                    <>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => setContributeTarget(res)}
                      >
                        Guardar
                      </Button>
                      <Button
                        variant="subtle"
                        size="sm"
                        disabled={res.accumulatedBalanceMinor === 0}
                        onClick={() =>
                          setRedeemTarget({ reserve: res, tab: "FREE" })}
                      >
                        Retirar
                      </Button>
                    </>
                  )}
                  {canManage && (
                    <>
                      <button
                        type="button"
                        aria-label={`Editar reserva ${res.name}`}
                        title="Editar reserva"
                        onClick={() => {
                          setEditingReserve(res);
                          setDrawerOpen(true);
                        }}
                        className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Excluir reserva ${res.name}`}
                        title="Excluir reserva definitivamente"
                        onClick={() => setDeleteTarget(res)}
                        className="p-1.5 text-[var(--text-muted)] hover:text-[var(--semantic-expense)] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setDetailTarget(res)}
                    className="ml-auto text-[12px] font-medium text-[var(--accent-link)] hover:underline cursor-pointer"
                  >
                    Ver detalhes
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-hairline)]">
                  <th className="py-2.5 px-4 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                    Reserva
                  </th>
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                    Alocação
                  </th>
                  <th className="py-2.5 px-3 text-right text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                    Acumulado
                  </th>
                  <th className="py-2.5 px-3 text-right text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                    Meta / Progresso
                  </th>
                  <th className="py-2.5 px-3 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                    Prazo / Sugerido
                  </th>
                  <th className="py-2.5 px-4 text-right text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                    Ações
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)] text-[13px]">
                {filteredReserves.map((res) => {
                  const horizon = describeRemainingTargetDate(
                    res.targetDate,
                    today,
                  );
                  const isActive = res.status === "ACTIVE";
                  return (
                    <tr
                      key={res.id}
                      className="hover:bg-[var(--bg-surface-subtle)]/50"
                    >
                      <td className="py-2.5 px-4">
                        <button
                          type="button"
                          onClick={() => setDetailTarget(res)}
                          className="font-semibold text-[var(--text-primary)] hover:text-[var(--accent-link)] cursor-pointer text-left"
                        >
                          {res.name}
                        </button>
                        <div className="mt-0.5">
                          <ToneBadge
                            tone={res.status === "ACTIVE"
                              ? "neutral"
                              : res.status === "COMPLETED"
                              ? "income"
                              : "expense"}
                          >
                            {humanizeReserveStatus(res.status)}
                          </ToneBadge>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-[12px] text-[var(--text-secondary)]">
                        <div>
                          {res.linkedAccountName ?? "Global no perfil"}
                        </div>
                        <div className="font-mono-ledger text-[11px] text-[var(--text-muted)]">
                          {res.currencyCode}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold font-mono-ledger tabular-nums text-[var(--flow-neutral)]">
                        {formatMinor(
                          res.accumulatedBalanceMinor,
                          res.currencyCode,
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-[12px] text-[var(--text-secondary)]">
                        {res.targetAmountMinor !== null ? (
                          <div>
                            <div className="font-mono-ledger">
                              {formatMinor(
                                res.targetAmountMinor,
                                res.currencyCode,
                              )}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)]">
                              {formatReserveProgressBps(res.progressPercentBps)}
                            </div>
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-[12px] text-[var(--text-secondary)]">
                        {res.targetDate ? (
                          <div>
                            <div>{formatCivilDateBR(res.targetDate)}</div>
                            {horizon && (
                              <div className="text-[11px] text-[var(--text-muted)]">
                                {horizon}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span>—</span>
                        )}
                        {res.suggestedMonthlyContributionMinor !== null &&
                          res.suggestedMonthlyContributionMinor > 0 && (
                          <div className="text-[11px] font-mono-ledger text-[var(--text-muted)]">
                            Sug.:{" "}
                            {formatMinor(
                              res.suggestedMonthlyContributionMinor,
                              res.currencyCode,
                            )}
                            /mês
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1.5">
                        {canManage && isActive && (
                          <>
                            <Button
                              variant="subtle"
                              size="sm"
                              onClick={() => setContributeTarget(res)}
                            >
                              Guardar
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={res.accumulatedBalanceMinor === 0}
                              iconLeft={
                                <ArrowDownLeft
                                  className="w-3.5 h-3.5"
                                  aria-hidden="true"
                                />
                              }
                              onClick={() =>
                                setRedeemTarget({ reserve: res, tab: "FREE" })}
                            >
                              Retirar
                            </Button>
                          </>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setDetailTarget(res)}
                        >
                          Detalhes
                        </Button>
                        {canManage && (
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Excluir reserva ${res.name}`}
                            iconLeft={
                              <Trash2
                                className="w-3.5 h-3.5 text-[var(--semantic-expense)]"
                                aria-hidden="true"
                              />
                            }
                            onClick={() => setDeleteTarget(res)}
                          >
                            Excluir
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Drawers e Modals da Etapa 4 */}
      <ReserveDrawer
        open={drawerOpen}
        onClose={() => {
          setDrawerOpen(false);
          setEditingReserve(null);
        }}
        contextId={activeContext.id}
        contextCurrencyCode={activeContext.defaultCurrencyCode}
        contextTimezone={activeContext.timezone}
        accounts={activeContextAccounts}
        currencies={currencies}
        editingReserve={editingReserve}
        onSuccess={handleAfterMutation}
        onRequestDelete={(r) => setDeleteTarget(r)}
      />

      <ReserveContributionDrawer
        reserve={contributeTarget}
        accounts={activeContextAccounts}
        contextFreeBalanceMinor={balancesSummary?.freeBalanceMinor}
        contextCurrencyCode={balancesSummary?.currencyCode ??
          activeContext.defaultCurrencyCode}
        contextTimezone={activeContext.timezone}
        onClose={() => setContributeTarget(null)}
        onSuccess={handleAfterMutation}
      />

      <ReserveRedemptionDrawer
        reserve={redeemTarget?.reserve ?? null}
        initialTab={redeemTarget?.tab}
        accounts={activeContextAccounts}
        categories={activeContextCategories}
        contextTimezone={activeContext.timezone}
        onClose={() => setRedeemTarget(null)}
        onSuccess={handleAfterMutation}
      />

      <ReserveDetailDrawer
        reserve={detailTarget}
        canManage={canManage}
        contextTimezone={activeContext.timezone}
        onClose={() => setDetailTarget(null)}
        onChanged={handleAfterMutation}
        onOpenContribute={(r) => setContributeTarget(r)}
        onOpenRedeem={(r, tab = "FREE") =>
          setRedeemTarget({ reserve: r, tab })}
        onOpenEdit={(r) => {
          setEditingReserve(r);
          setDrawerOpen(true);
        }}
        onOpenClosing={(r, mode) => setClosingTarget({ reserve: r, mode })}
        onRequestDelete={(r) => setDeleteTarget(r)}
      />

      <ReserveClosingModal
        reserve={closingTarget?.reserve ?? null}
        mode={closingTarget?.mode ?? "complete"}
        accounts={activeContextAccounts}
        contextTimezone={activeContext.timezone}
        onClose={() => setClosingTarget(null)}
        onSuccess={() => {
          setDetailTarget(null);
          handleAfterMutation();
        }}
      />

      <SafeDeleteConfirmModal
        open={Boolean(deleteTarget)}
        entityLabel="reserva financeira"
        itemName={deleteTarget?.name ?? ""}
        itemSummary={
          deleteTarget
            ? `Saldo acumulado: ${formatMinor(deleteTarget.accumulatedBalanceMinor, deleteTarget.currencyCode)}`
            : undefined
        }
        blockedReason={
          deleteTarget && deleteTarget.accumulatedBalanceMinor > 0
            ? "Esta reserva possui saldo acumulado ou histórico de movimentações vinculadas."
            : null
        }
        alternatives={
          deleteTarget && deleteTarget.status === "ACTIVE"
            ? [
                ...(deleteTarget.accumulatedBalanceMinor > 0
                  ? [
                      {
                        label: "Retirar / utilizar saldo",
                        variant: "secondary" as const,
                        onClick: () => {
                          const target = deleteTarget;
                          setDeleteTarget(null);
                          setRedeemTarget({ reserve: target, tab: "FREE" });
                        },
                      },
                    ]
                  : []),
                {
                  label: "Cancelar / encerrar reserva",
                  variant: "secondary" as const,
                  onClick: () => {
                    const target = deleteTarget;
                    setDeleteTarget(null);
                    setClosingTarget({ reserve: target, mode: "cancel" });
                  },
                },
              ]
            : []
        }
        onClose={() => setDeleteTarget(null)}
        onConfirmDelete={async () => {
          if (!deleteTarget) return;
          const deletedName = deleteTarget.name;
          await reservesApi.deleteReserve(deleteTarget.id);
          pushToast({
            tone: "success",
            title: "Reserva excluída",
            message: `A reserva "${deletedName}" foi excluída definitivamente.`,
          });
          if (detailTarget?.id === deleteTarget.id) {
            setDetailTarget(null);
          }
          setDeleteTarget(null);
          handleAfterMutation();
        }}
      />
    </div>
  );
}

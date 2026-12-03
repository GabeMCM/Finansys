import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  GitCompare,
  Lock,
  Percent,
  Plus,
  ShieldAlert,
} from "lucide-react";
import type {
  AnnualBudgetItemDto,
  AnnualCycleDetailDto,
  AnnualCycleDto,
  AnnualCycleMonthSummaryDto,
  RecurrenceRuleDto,
} from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { useRouter } from "@/app/router.tsx";
import { planningApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  currentOrganizationYear,
  formatDateTimeBR,
  formatMinor,
} from "@/shared/money/moneyFormatters.ts";
import {
  ContextDot,
  CycleStatusBadge,
  ToneBadge,
} from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { Drawer } from "@/shared/ui/Drawer.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";
import { ContextRequiredNotice } from "./ContextRequiredNotice.tsx";
import {
  humanizeBudgetNature,
  MONTH_FULL_PT,
  MONTH_SHORT_PT,
} from "./planningLabels.ts";

type MatrixViewMode = "planned" | "realized" | "comparative";

interface ClosureSnapshotTotals {
  plannedIncomeMinor?: number;
  realizedIncomeMinor?: number;
  plannedExpenseMinor?: number;
  realizedExpenseMinor?: number;
  plannedReserveMinor?: number;
}

export function AnnualCyclesPage() {
  const { activeOrganization, hasPermission } = useAuth();
  const {
    activeContext,
    dataRevision,
    notifyDataChanged,
  } = useFinanceWorkspace();
  const { pushToast } = useToast();
  const { navigate } = useRouter();
  const orgYear = currentOrganizationYear(
    activeContext?.timezone ?? activeOrganization?.defaultTimezone,
  );

  const [cycles, setCycles] = useState<AnnualCycleDto[]>([]);
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [detail, setDetail] = useState<AnnualCycleDetailDto | null>(null);
  const [budgetItems, setBudgetItems] = useState<AnnualBudgetItemDto[]>([]);
  const [indexedRecurrences, setIndexedRecurrences] = useState<
    RecurrenceRuleDto[]
  >([]);
  const [viewMode, setViewMode] = useState<MatrixViewMode>("comparative");
  const [mobileMonthIdx, setMobileMonthIdx] = useState<number>(0);

  const [loadingList, setLoadingList] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Modal Criar Ciclo
  const [createOpen, setCreateOpen] = useState(false);
  const [newCycleYear, setNewCycleYear] = useState(() => orgYear);
  const [newCycleStatus, setNewCycleStatus] = useState<"ACTIVE" | "PLANNING">(
    "ACTIVE",
  );
  const [seedRules, setSeedRules] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Drawer de Retrato Pós-Fechamento
  const [snapshotDrawerOpen, setSnapshotDrawerOpen] = useState(false);

  const canManage = activeContext
    ? hasPermission(activeContext.id, "cycle:manage")
    : false;
  const canClose = activeContext
    ? hasPermission(activeContext.id, "cycle:close")
    : false;

  const loadCycles = useCallback(async () => {
    if (!activeContext) return;
    setLoadingList(true);
    try {
      const { data } = await planningApi.listAnnualCycles(activeContext.id);
      const sorted = [...data].sort((a, b) => a.year - b.year);
      setCycles(sorted);
      setSelectedYear((prev) => {
        if (prev && sorted.some((c) => c.year === prev)) return prev;
        return (
          sorted.find((c) => c.status === "ACTIVE")?.year ??
            sorted[0]?.year ??
            null
        );
      });
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setLoadingList(false);
    }
  }, [activeContext, pushToast]);

  const loadCycleDetail = useCallback(async () => {
    if (!activeContext || selectedYear === null) {
      setDetail(null);
      setBudgetItems([]);
      setIndexedRecurrences([]);
      return;
    }
    setLoadingDetail(true);
    try {
      const [detailRes, recRes] = await Promise.all([
        planningApi.getAnnualCycleDetail(activeContext.id, selectedYear),
        planningApi
          .listRecurrences(activeContext.id, { status: "ACTIVE" })
          .catch(() => ({ data: [] as RecurrenceRuleDto[] })),
      ]);
      setDetail(detailRes.data);
      setIndexedRecurrences(
        Array.isArray(recRes.data)
          ? recRes.data.filter(
            (r) =>
              r.amountMode === "PERCENTAGE_OF_REVENUE" && Boolean(r.indexation),
          )
          : [],
      );

      // Tenta carregar itens orçamentários detalhados originados na revisão de (year - 1)
      try {
        const reviewRes = await planningApi.getClosureReview(
          activeContext.id,
          selectedYear - 1,
        );
        setBudgetItems(
          reviewRes.data.items.filter((i) => i.reviewStatus !== "EXCLUDED"),
        );
      } catch {
        setBudgetItems([]);
      }
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setLoadingDetail(false);
    }
  }, [activeContext, selectedYear, pushToast]);

  useEffect(() => {
    void loadCycles();
  }, [loadCycles, dataRevision]);

  useEffect(() => {
    void loadCycleDetail();
  }, [loadCycleDetail, dataRevision]);

  const totals = useMemo(() => {
    const months = detail?.months ?? [];
    return months.reduce(
      (acc, m) => ({
        plannedIncomeMinor: acc.plannedIncomeMinor + m.plannedIncomeMinor,
        realizedIncomeMinor: acc.realizedIncomeMinor + m.realizedIncomeMinor,
        plannedExpenseMinor: acc.plannedExpenseMinor + m.plannedExpenseMinor,
        realizedExpenseMinor: acc.realizedExpenseMinor + m.realizedExpenseMinor,
        plannedReserveMinor: acc.plannedReserveMinor + m.plannedReserveMinor,
        projectedResultMinor: acc.projectedResultMinor + m.projectedResultMinor,
        realizedResultMinor: acc.realizedResultMinor + m.realizedResultMinor,
      }),
      {
        plannedIncomeMinor: 0,
        realizedIncomeMinor: 0,
        plannedExpenseMinor: 0,
        realizedExpenseMinor: 0,
        plannedReserveMinor: 0,
        projectedResultMinor: 0,
        realizedResultMinor: 0,
      },
    );
  }, [detail]);

  const groupedBudgetItems = useMemo(() => {
    return {
      incomes: budgetItems.filter((i) => i.itemKind === "INCOME"),
      expenses: budgetItems.filter((i) => i.itemKind === "EXPENSE"),
      reserves: budgetItems.filter((i) => i.itemKind === "PLANNED_RESERVE"),
    };
  }, [budgetItems]);

  async function handleCreateCycle(e: FormEvent) {
    e.preventDefault();
    if (!activeContext) return;
    setCreating(true);
    setCreateError(null);
    try {
      const { data } = await planningApi.createAnnualCycle(activeContext.id, {
        year: newCycleYear,
        status: newCycleStatus,
        seedFromActiveRules: seedRules,
      });
      pushToast({
        tone: "success",
        title: `Ciclo ${data.year} criado`,
        message: newCycleStatus === "ACTIVE"
          ? "Ocorrências de regras ativas vinculadas ao ciclo."
          : "Ciclo adicionado em modo de planejamento.",
      });
      setCreateOpen(false);
      setSelectedYear(data.year);
      notifyDataChanged();
    } catch (err) {
      setCreateError(humanizeUnknownError(err).message);
    } finally {
      setCreating(false);
    }
  }

  if (!activeContext) {
    return <ContextRequiredNotice featureLabel="gerenciar ciclos e orçamentos" />;
  }

  const currency = activeContext.defaultCurrencyCode;
  const activeCycleObj = cycles.find((c) => c.year === selectedYear) ?? null;
  const hasDraftNextCycle = selectedYear !== null &&
    cycles.some((c) => c.year === selectedYear + 1 && c.status === "PLANNING");

  const snapshotTotals = (detail?.closureSnapshot?.totals ?? null) as
    | ClosureSnapshotTotals
    | null;
  const snapshotClosedAt = typeof detail?.closureSnapshot?.closedAt === "string"
    ? detail.closureSnapshot.closedAt
    : activeCycleObj?.closedAt ?? null;

  function renderSummaryCell(
    m: AnnualCycleMonthSummaryDto,
    kind: "income" | "expense" | "reserve" | "result",
  ) {
    if (kind === "reserve") {
      return (
        <span className="tabular-nums text-[var(--flow-neutral)]">
          {formatMinor(m.plannedReserveMinor, currency)}
        </span>
      );
    }
    if (kind === "result") {
      const planned = m.projectedResultMinor;
      const realized = m.realizedResultMinor;
      if (viewMode === "planned") {
        return (
          <span
            className={`tabular-nums font-semibold ${
              planned >= 0
                ? "text-[var(--semantic-income)]"
                : "text-[var(--semantic-expense)]"
            }`}
          >
            {formatMinor(planned, currency, { signed: true })}
          </span>
        );
      }
      if (viewMode === "realized") {
        return (
          <span
            className={`tabular-nums font-semibold ${
              realized >= 0
                ? "text-[var(--semantic-income)]"
                : "text-[var(--semantic-expense)]"
            }`}
          >
            {formatMinor(realized, currency, { signed: true })}
          </span>
        );
      }
      return (
        <div className="text-right">
          <div
            className={`text-[12px] font-semibold tabular-nums ${
              realized >= 0
                ? "text-[var(--semantic-income)]"
                : "text-[var(--semantic-expense)]"
            }`}
          >
            {formatMinor(realized, currency, { signed: true })}
          </div>
          <div className="text-[10px] text-[var(--text-muted)] tabular-nums">
            Prev. {formatMinor(planned, currency, { signed: true })}
          </div>
        </div>
      );
    }

    const planned = kind === "income"
      ? m.plannedIncomeMinor
      : m.plannedExpenseMinor;
    const realized = kind === "income"
      ? m.realizedIncomeMinor
      : m.realizedExpenseMinor;

    if (viewMode === "planned") {
      return (
        <span className="tabular-nums text-[var(--text-primary)]">
          {formatMinor(planned, currency)}
        </span>
      );
    }
    if (viewMode === "realized") {
      return (
        <span
          className={`tabular-nums ${
            kind === "income"
              ? "text-[var(--semantic-income)]"
              : "text-[var(--text-primary)]"
          }`}
        >
          {formatMinor(realized, currency)}
        </span>
      );
    }
    const overBudget = kind === "expense" && planned > 0 && realized > planned;
    return (
      <div className="text-right">
        <div
          className={`text-[12px] font-medium tabular-nums ${
            overBudget
              ? "text-[var(--semantic-expense)] font-semibold"
              : kind === "income"
              ? "text-[var(--semantic-income)]"
              : "text-[var(--text-primary)]"
          }`}
        >
          {formatMinor(realized, currency)}
        </div>
        <div className="text-[10px] text-[var(--text-muted)] tabular-nums">
          /{formatMinor(planned, currency)}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ContextDot contextType={activeContext.contextType} />
            <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Ciclos Anuais &amp; Orçamento · {activeContext.name}
            </h1>
          </div>
          <p className="text-[13px] text-[var(--text-secondary)]">
            Orçamento mensal de 12 meses com separação entre DRE operacional e
            destinação informativa para reservas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManage && (
            <Button
              variant="secondary"
              size="sm"
              iconLeft={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={() => {
                const maxYear = cycles.reduce(
                  (m, c) => Math.max(m, c.year),
                  orgYear - 1,
                );
                setNewCycleYear(maxYear + 1);
                setNewCycleStatus(cycles.length === 0 ? "ACTIVE" : "PLANNING");
                setCreateError(null);
                setCreateOpen(true);
              }}
            >
              Novo ciclo
            </Button>
          )}

          {canClose &&
            activeCycleObj &&
            activeCycleObj.status === "ACTIVE" && (
            <Button
              variant="primary"
              iconRight={<ArrowRight className="w-4 h-4" aria-hidden="true" />}
              onClick={() =>
                navigate(`/planning/cycles/${activeCycleObj.year}/closure`)}
            >
              {hasDraftNextCycle
                ? `Retomar fechamento de ${activeCycleObj.year}`
                : `Preparar fechamento ${activeCycleObj.year}`}
            </Button>
          )}
        </div>
      </div>

      {/* Seletor de Ciclos */}
      {loadingList ? (
        <div className="h-12 rounded-[var(--radius-md)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] animate-pulse" />
      ) : cycles.length === 0 ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)]">
          <EmptyState
            icon={<CalendarRange className="w-5 h-5" aria-hidden="true" />}
            title={`Nenhum ciclo anual iniciado em ${activeContext.name}`}
            description="Inicie o ciclo anual vigente para acompanhar o orçamento dos 12 meses, controlar reservas planejadas e preparar o fechamento da virada de ano."
            action={
              canManage ? (
                <Button
                  variant="primary"
                  iconLeft={<Plus className="w-4 h-4" aria-hidden="true" />}
                  onClick={() => {
                    setNewCycleYear(orgYear);
                    setNewCycleStatus("ACTIVE");
                    setCreateError(null);
                    setCreateOpen(true);
                  }}
                >
                  Iniciar ciclo {orgYear}
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {cycles.map((c) => {
              const selected = c.year === selectedYear;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedYear(c.year)}
                  className={`inline-flex items-center gap-2 px-3 py-2 rounded-[var(--radius-sm)] border text-[13px] font-medium cursor-pointer transition-colors ${
                    selected
                      ? "bg-[var(--bg-surface)] border-[var(--accent-primary)] text-[var(--text-primary)] shadow-xs"
                      : "bg-[var(--bg-surface-subtle)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <span className="font-mono-ledger font-semibold">{c.year}</span>
                  <CycleStatusBadge status={c.status} />
                  {c.hasPostCloseAdjustments && (
                    <ToneBadge tone="warning">Ajustado</ToneBadge>
                  )}
                </button>
              );
            })}
          </div>

          {detail && (
            <>
              {/* Banner de Proteção de Ciclo Fechado */}
              {detail.cycle.status === "CLOSED" && (
                <div className="bg-[var(--bg-surface-subtle)] border border-[var(--border-strong)] rounded-[var(--radius-md)] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-[13px]">
                    <Lock
                      className="w-4 h-4 mt-0.5 shrink-0 text-[var(--text-secondary)]"
                      aria-hidden="true"
                    />
                    <div>
                      <strong className="text-[var(--text-primary)]">
                        Ciclo {detail.cycle.year} fechado — histórico protegido
                      </strong>
                      <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                        Alterações retroativas exigem justificativa de
                        intervenção excepcional auditada. Obrigações mantidas em
                        aberto na virada podem ser liquidadas normalmente no
                        caixa.
                      </p>
                    </div>
                  </div>
                  {detail.closureSnapshot && (
                    <Button
                      variant="secondary"
                      size="sm"
                      iconLeft={
                        <GitCompare className="w-3.5 h-3.5" aria-hidden="true" />
                      }
                      onClick={() => setSnapshotDrawerOpen(true)}
                    >
                      {detail.cycle.hasPostCloseAdjustments
                        ? "Comparar com retrato original"
                        : "Ver retrato de fechamento"}
                    </Button>
                  )}
                </div>
              )}

              {detail.cycle.hasPostCloseAdjustments && (
                <div className="bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] border-l-[3px] border-l-[var(--semantic-warning-accent)] rounded-[var(--radius-md)] px-4 py-2.5 flex items-center gap-2 text-[12px] text-[var(--semantic-warning)]">
                  <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    Este ciclo possui{" "}
                    <strong>
                      {detail.postCloseEntriesCount}{" "}
                      {detail.postCloseEntriesCount === 1
                        ? "registro excepcional pós-fechamento"
                        : "registros excepcionais pós-fechamento"}
                    </strong>
                    , todos rastreados frente ao retrato original de
                    encerramento.
                  </span>
                </div>
              )}

              {/* Faixa Contínua de Resumo do Ciclo */}
              <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-hairline)]">
                <div className="p-4">
                  <span className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                    Receitas ({detail.cycle.year})
                  </span>
                  <div className="mt-1 text-[16px] font-semibold tabular-nums text-[var(--semantic-income)]">
                    {formatMinor(totals.realizedIncomeMinor, currency)}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                    Orçado: {formatMinor(totals.plannedIncomeMinor, currency)}
                  </div>
                </div>

                <div className="p-4">
                  <span className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                    Despesas ({detail.cycle.year})
                  </span>
                  <div className="mt-1 text-[16px] font-semibold tabular-nums text-[var(--text-primary)]">
                    {formatMinor(totals.realizedExpenseMinor, currency)}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                    Orçado: {formatMinor(totals.plannedExpenseMinor, currency)}
                  </div>
                </div>

                <div className="p-4">
                  <span className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                    Reserva Planejada (Info.)
                  </span>
                  <div className="mt-1 text-[16px] font-semibold tabular-nums text-[var(--flow-neutral)]">
                    {formatMinor(totals.plannedReserveMinor, currency)}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Não contabilizada como despesa no DRE
                  </div>
                </div>

                <div className="p-4">
                  <span className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                    Resultado do Ciclo
                  </span>
                  <div
                    className={`mt-1 text-[16px] font-semibold tabular-nums ${
                      totals.projectedResultMinor >= 0
                        ? "text-[var(--semantic-income)]"
                        : "text-[var(--semantic-expense)]"
                    }`}
                  >
                    {formatMinor(totals.projectedResultMinor, currency, {
                      signed: true,
                    })}{" "}
                    <span className="text-[11px] font-normal text-[var(--text-muted)]">
                      proj.
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                    Realizado:{" "}
                    {formatMinor(totals.realizedResultMinor, currency, {
                      signed: true,
                    })}
                  </div>
                </div>
              </div>

              {/* Barra de controles da grade 12 meses */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div
                  role="tablist"
                  aria-label="Modo de leitura da matriz orçamentária"
                  className="inline-flex p-1 bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] rounded-[var(--radius-sm)]"
                >
                  {(
                    [
                      { id: "comparative", label: "Comparativo" },
                      { id: "planned", label: "Planejado" },
                      { id: "realized", label: "Realizado" },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      role="tab"
                      aria-selected={viewMode === mode.id}
                      onClick={() => setViewMode(mode.id)}
                      className={`px-3 py-1 text-[12px] font-medium rounded-[4px] cursor-pointer transition-colors ${
                        viewMode === mode.id
                          ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>

                {detail.cycle.status === "PLANNING" && canClose && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      navigate(`/planning/cycles/${detail.cycle.year - 1}/closure`)}
                  >
                    Editar revisão de {detail.cycle.year}
                  </Button>
                )}
              </div>

              {(groupedBudgetItems.expenses.some(
                (i) => i.amountMode === "PERCENTAGE_OF_REVENUE",
              ) ||
                indexedRecurrences.length > 0) && (
                <div className="bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
                  <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                    <Percent
                      className="w-3.5 h-3.5 text-[var(--accent-link)] shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      Despesas vinculadas a percentual sobre receita acompanham
                      automaticamente alterações nas receitas base deste ciclo.
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(groupedBudgetItems.expenses.some(
                      (i) => i.amountMode === "PERCENTAGE_OF_REVENUE",
                    )
                      ? groupedBudgetItems.expenses.filter(
                        (i) =>
                          i.amountMode === "PERCENTAGE_OF_REVENUE" &&
                          Boolean(i.indexation),
                      )
                      : indexedRecurrences
                    ).map((entry) => (
                      <ToneBadge key={entry.id} tone="accent">
                        {"label" in entry ? entry.label : entry.description}:{" "}
                        {entry.indexation?.formulaLabelPT}
                      </ToneBadge>
                    ))}
                  </div>
                </div>
              )}

              {/* Visão Mobile Focada por Mês (< 768px) */}
              <div className="md:hidden bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    aria-label="Mês anterior"
                    onClick={() =>
                      setMobileMonthIdx((i) => (i === 0 ? 11 : i - 1))}
                    className="p-2 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] text-[var(--text-secondary)] cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <strong className="text-[14px] text-[var(--text-primary)]">
                    {MONTH_FULL_PT[mobileMonthIdx]} de {detail.cycle.year}
                  </strong>
                  <button
                    type="button"
                    aria-label="Próximo mês"
                    onClick={() =>
                      setMobileMonthIdx((i) => (i === 11 ? 0 : i + 1))}
                    className="p-2 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] text-[var(--text-secondary)] cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                {detail.months[mobileMonthIdx] && (
                  <div className="divide-y divide-[var(--border-hairline)] text-[13px]">
                    <div className="py-2 flex justify-between items-center">
                      <span className="text-[var(--text-secondary)]">
                        Receitas
                      </span>
                      {renderSummaryCell(
                        detail.months[mobileMonthIdx],
                        "income",
                      )}
                    </div>
                    <div className="py-2 flex justify-between items-center">
                      <span className="text-[var(--text-secondary)]">
                        Despesas
                      </span>
                      {renderSummaryCell(
                        detail.months[mobileMonthIdx],
                        "expense",
                      )}
                    </div>
                    <div className="py-2 flex justify-between items-center">
                      <span className="text-[var(--flow-neutral)]">
                        Reserva Planejada (Info.)
                      </span>
                      {renderSummaryCell(
                        detail.months[mobileMonthIdx],
                        "reserve",
                      )}
                    </div>
                    <div className="py-2 flex justify-between items-center font-semibold">
                      <span className="text-[var(--text-primary)]">
                        Resultado DRE
                      </span>
                      {renderSummaryCell(
                        detail.months[mobileMonthIdx],
                        "result",
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Grade Completa 12 Meses (Desktop / Tablet) */}
              <div className="hidden md:block bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
                {loadingDetail ? (
                  <div className="p-6 text-center text-[13px] text-[var(--text-muted)]">
                    Carregando matriz orçamentária dos 12 meses...
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table
                      aria-label={`Orçamento de 12 meses do ciclo ${detail.cycle.year}`}
                      className="w-full border-collapse text-left"
                    >
                      <thead>
                        <tr className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-hairline)]">
                          <th
                            scope="col"
                            className="sticky left-0 z-10 bg-[var(--bg-surface-subtle)] py-2.5 px-4 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)] min-w-[210px] border-r border-[var(--border-hairline)]"
                          >
                            Rubrica / Seção
                          </th>
                          {MONTH_SHORT_PT.map((label) => (
                            <th
                              key={label}
                              scope="col"
                              className="py-2.5 px-2.5 text-right text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)] min-w-[90px]"
                            >
                              {label}
                            </th>
                          ))}
                          <th
                            scope="col"
                            className="py-2.5 px-3 text-right text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-primary)] bg-[var(--bg-surface-active)]/50 min-w-[108px] border-l border-[var(--border-hairline)]"
                          >
                            Total Anual
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-hairline)] text-[12px]">
                        {/* Resumo Receitas */}
                        <tr className="bg-[var(--bg-surface)] font-semibold">
                          <th
                            scope="row"
                            className="sticky left-0 bg-[var(--bg-surface)] py-2.5 px-4 text-[var(--semantic-income)] border-r border-[var(--border-hairline)] font-semibold"
                          >
                            Receitas Orçadas
                          </th>
                          {detail.months.map((m) => (
                            <td key={m.yearMonth} className="py-2 px-2.5 text-right">
                              {renderSummaryCell(m, "income")}
                            </td>
                          ))}
                          <td className="py-2 px-3 text-right bg-[var(--bg-surface-subtle)] border-l border-[var(--border-hairline)] tabular-nums">
                            <div className="text-[var(--semantic-income)]">
                              {formatMinor(
                                viewMode === "planned"
                                  ? totals.plannedIncomeMinor
                                  : totals.realizedIncomeMinor,
                                currency,
                              )}
                            </div>
                            {viewMode === "comparative" && (
                              <div className="text-[10px] text-[var(--text-muted)] font-normal">
                                /{formatMinor(totals.plannedIncomeMinor, currency)}
                              </div>
                            )}
                          </td>
                        </tr>

                        {groupedBudgetItems.incomes.map((item) => {
                          const rowTotal = item.months.reduce(
                            (s, m) => s + m.confirmedAmountMinor,
                            0,
                          );
                          return (
                            <tr
                              key={item.id}
                              className="bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-subtle)]/40"
                            >
                              <th
                                scope="row"
                                title={item.suggestionExplanation}
                                className="sticky left-0 bg-[var(--bg-surface)] py-2 px-4 pl-6 font-normal text-[var(--text-primary)] border-r border-[var(--border-hairline)]"
                              >
                                <div>{item.label}</div>
                                <div className="text-[10px] text-[var(--text-muted)]">
                                  {humanizeBudgetNature(item.accountNature)}
                                </div>
                                {item.amountMode === "PERCENTAGE_OF_REVENUE" &&
                                  item.indexation && (
                                  <div className="mt-1 flex flex-wrap items-center gap-1">
                                    <ToneBadge tone="accent">
                                      <Percent
                                        className="w-2.5 h-2.5"
                                        aria-hidden="true"
                                      />
                                      {item.indexation.formulaLabelPT}
                                    </ToneBadge>
                                    {item.reviewStatus === "ADJUSTED" && (
                                      <ToneBadge tone="neutral">
                                        Ajuste manual
                                      </ToneBadge>
                                    )}
                                  </div>
                                )}
                              </th>
                              {item.months.map((m) => (
                                <td
                                  key={m.id}
                                  className="py-2 px-2.5 text-right tabular-nums text-[var(--text-secondary)]"
                                >
                                  {m.confirmedAmountMinor > 0
                                    ? formatMinor(
                                      m.confirmedAmountMinor,
                                      item.currencyCode,
                                    )
                                    : "—"}
                                </td>
                              ))}
                              <td className="py-2 px-3 text-right bg-[var(--bg-surface-subtle)]/70 border-l border-[var(--border-hairline)] tabular-nums font-medium text-[var(--text-primary)]">
                                {formatMinor(rowTotal, item.currencyCode)}
                              </td>
                            </tr>
                          );
                        })}

                        {/* Resumo Despesas */}
                        <tr className="bg-[var(--bg-surface)] font-semibold">
                          <th
                            scope="row"
                            className="sticky left-0 bg-[var(--bg-surface)] py-2.5 px-4 text-[var(--text-primary)] border-r border-[var(--border-hairline)] font-semibold"
                          >
                            Despesas Orçadas
                          </th>
                          {detail.months.map((m) => (
                            <td key={m.yearMonth} className="py-2 px-2.5 text-right">
                              {renderSummaryCell(m, "expense")}
                            </td>
                          ))}
                          <td className="py-2 px-3 text-right bg-[var(--bg-surface-subtle)] border-l border-[var(--border-hairline)] tabular-nums">
                            <div>
                              {formatMinor(
                                viewMode === "planned"
                                  ? totals.plannedExpenseMinor
                                  : totals.realizedExpenseMinor,
                                currency,
                              )}
                            </div>
                            {viewMode === "comparative" && (
                              <div className="text-[10px] text-[var(--text-muted)] font-normal">
                                /
                                {formatMinor(
                                  totals.plannedExpenseMinor,
                                  currency,
                                )}
                              </div>
                            )}
                          </td>
                        </tr>

                        {groupedBudgetItems.expenses.map((item) => {
                          const rowTotal = item.months.reduce(
                            (s, m) => s + m.confirmedAmountMinor,
                            0,
                          );
                          return (
                            <tr
                              key={item.id}
                              className="bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-subtle)]/40"
                            >
                              <th
                                scope="row"
                                title={item.suggestionExplanation}
                                className="sticky left-0 bg-[var(--bg-surface)] py-2 px-4 pl-6 font-normal text-[var(--text-primary)] border-r border-[var(--border-hairline)]"
                              >
                                <div>{item.label}</div>
                                <div className="text-[10px] text-[var(--text-muted)]">
                                  {humanizeBudgetNature(item.accountNature)}
                                </div>
                                {item.amountMode === "PERCENTAGE_OF_REVENUE" &&
                                  item.indexation && (
                                  <div className="mt-1 flex flex-wrap items-center gap-1">
                                    <ToneBadge tone="accent">
                                      <Percent
                                        className="w-2.5 h-2.5"
                                        aria-hidden="true"
                                      />
                                      {item.indexation.formulaLabelPT}
                                    </ToneBadge>
                                    {item.reviewStatus === "ADJUSTED" && (
                                      <ToneBadge tone="neutral">
                                        Ajuste manual
                                      </ToneBadge>
                                    )}
                                  </div>
                                )}
                              </th>
                              {item.months.map((m) => (
                                <td
                                  key={m.id}
                                  className="py-2 px-2.5 text-right tabular-nums text-[var(--text-secondary)]"
                                >
                                  {m.confirmedAmountMinor > 0
                                    ? formatMinor(
                                      m.confirmedAmountMinor,
                                      item.currencyCode,
                                    )
                                    : "—"}
                                </td>
                              ))}
                              <td className="py-2 px-3 text-right bg-[var(--bg-surface-subtle)]/70 border-l border-[var(--border-hairline)] tabular-nums font-medium text-[var(--text-primary)]">
                                {formatMinor(rowTotal, item.currencyCode)}
                              </td>
                            </tr>
                          );
                        })}

                        {/* Resultado DRE */}
                        <tr className="bg-[var(--bg-surface-subtle)]/60 font-semibold border-t-2 border-[var(--border-strong)]">
                          <th
                            scope="row"
                            className="sticky left-0 bg-[var(--bg-surface-subtle)] py-2.5 px-4 text-[var(--text-primary)] border-r border-[var(--border-hairline)]"
                          >
                            Resultado Operacional (DRE)
                          </th>
                          {detail.months.map((m) => (
                            <td key={m.yearMonth} className="py-2 px-2.5 text-right">
                              {renderSummaryCell(m, "result")}
                            </td>
                          ))}
                          <td className="py-2 px-3 text-right bg-[var(--bg-surface-active)]/60 border-l border-[var(--border-hairline)] tabular-nums">
                            <span
                              className={
                                (viewMode === "planned"
                                  ? totals.projectedResultMinor
                                  : totals.realizedResultMinor) >= 0
                                  ? "text-[var(--semantic-income)]"
                                  : "text-[var(--semantic-expense)]"
                              }
                            >
                              {formatMinor(
                                viewMode === "planned"
                                  ? totals.projectedResultMinor
                                  : totals.realizedResultMinor,
                                currency,
                                { signed: true },
                              )}
                            </span>
                          </td>
                        </tr>

                        {/* Seção Destinação / Reservas Planejadas (Informativo — PD-04) */}
                        <tr className="bg-[var(--flow-neutral-bg)]/60 border-t-2 border-[var(--flow-neutral-border)]">
                          <th
                            scope="row"
                            className="sticky left-0 bg-[var(--flow-neutral-bg)] py-2.5 px-4 text-[var(--flow-neutral)] border-r border-[var(--flow-neutral-border)]"
                          >
                            <div>Reserva Planejada (Informativo)</div>
                            <div className="text-[10px] font-normal">
                              Não altera o DRE como despesa
                            </div>
                          </th>
                          {detail.months.map((m) => (
                            <td key={m.yearMonth} className="py-2 px-2.5 text-right">
                              {renderSummaryCell(m, "reserve")}
                            </td>
                          ))}
                          <td className="py-2 px-3 text-right bg-[var(--flow-neutral-bg)] border-l border-[var(--flow-neutral-border)] tabular-nums font-semibold text-[var(--flow-neutral)]">
                            {formatMinor(totals.plannedReserveMinor, currency)}
                          </td>
                        </tr>

                        {groupedBudgetItems.reserves.map((item) => {
                          const rowTotal = item.months.reduce(
                            (s, m) => s + m.confirmedAmountMinor,
                            0,
                          );
                          return (
                            <tr
                              key={item.id}
                              className="bg-[var(--flow-neutral-bg)]/30"
                            >
                              <th
                                scope="row"
                                className="sticky left-0 bg-[var(--flow-neutral-bg)]/60 py-2 px-4 pl-6 font-normal text-[var(--flow-neutral)] border-r border-[var(--flow-neutral-border)]"
                              >
                                {item.label}
                              </th>
                              {item.months.map((m) => (
                                <td
                                  key={m.id}
                                  className="py-2 px-2.5 text-right tabular-nums text-[var(--flow-neutral)]"
                                >
                                  {m.confirmedAmountMinor > 0
                                    ? formatMinor(
                                      m.confirmedAmountMinor,
                                      item.currencyCode,
                                    )
                                    : "—"}
                                </td>
                              ))}
                              <td className="py-2 px-3 text-right bg-[var(--flow-neutral-bg)]/70 border-l border-[var(--flow-neutral-border)] tabular-nums font-medium text-[var(--flow-neutral)]">
                                {formatMinor(rowTotal, item.currencyCode)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </>
      )}

      {/* Modal Criar Ciclo Anual */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Criar ciclo anual"
        subtitle={activeContext.name}
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={creating}
              onClick={(e) => void handleCreateCycle(e)}
            >
              Criar ciclo
            </Button>
          </>
        }
      >
        <form onSubmit={(e) => void handleCreateCycle(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="cycle-year-input"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Ano civil
              </label>
              <input
                id="cycle-year-input"
                type="number"
                min={2000}
                max={2100}
                value={newCycleYear}
                onChange={(e) => setNewCycleYear(Number(e.target.value))}
                className="ledger-input tabular-nums"
              />
            </div>
            <div>
              <label
                htmlFor="cycle-status-input"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Situação inicial
              </label>
              <select
                id="cycle-status-input"
                value={newCycleStatus}
                onChange={(e) =>
                  setNewCycleStatus(e.target.value as "ACTIVE" | "PLANNING")}
                className="ledger-input text-[13px]"
              >
                <option value="ACTIVE">Ciclo Ativo</option>
                <option value="PLANNING">Em Planejamento</option>
              </select>
            </div>
          </div>

          <label className="flex items-start gap-2 text-[12px] text-[var(--text-primary)] cursor-pointer">
            <input
              type="checkbox"
              checked={seedRules}
              onChange={(e) => setSeedRules(e.target.checked)}
              className="mt-0.5 accent-[var(--accent-primary)]"
            />
            <span>
              Gerar automaticamente as ocorrências das regras recorrentes ativas
              para este ciclo
            </span>
          </label>

          {createError && (
            <div
              role="alert"
              className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] text-[13px] text-[var(--semantic-expense)]"
            >
              {createError}
            </div>
          )}
        </form>
      </Modal>

      {/* Drawer de Retrato Histórico de Fechamento */}
      <Drawer
        open={snapshotDrawerOpen}
        onClose={() => setSnapshotDrawerOpen(false)}
        title={`Retrato de fechamento · ${detail?.cycle.year ?? ""}`}
        subtitle={
          snapshotClosedAt
            ? `Encerrado em ${formatDateTimeBR(snapshotClosedAt)}`
            : undefined
        }
        widthClass="w-full sm:w-[460px]"
      >
        {detail && snapshotTotals && (
          <div className="space-y-4 text-[13px]">
            <p className="text-[var(--text-secondary)]">
              Comparação entre os totais congelados no momento do fechamento
              original e a posição atual após eventuais intervenções
              excepcionais ou liquidação de pendências mantidas em aberto.
            </p>

            <div className="border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden divide-y divide-[var(--border-hairline)]">
              {(
                [
                  {
                    label: "Receitas Realizadas",
                    snap: snapshotTotals.realizedIncomeMinor ?? 0,
                    curr: totals.realizedIncomeMinor,
                  },
                  {
                    label: "Despesas Realizadas",
                    snap: snapshotTotals.realizedExpenseMinor ?? 0,
                    curr: totals.realizedExpenseMinor,
                  },
                  {
                    label: "Receitas Planejadas",
                    snap: snapshotTotals.plannedIncomeMinor ?? 0,
                    curr: totals.plannedIncomeMinor,
                  },
                  {
                    label: "Despesas Planejadas",
                    snap: snapshotTotals.plannedExpenseMinor ?? 0,
                    curr: totals.plannedExpenseMinor,
                  },
                  {
                    label: "Reservas Planejadas (Info.)",
                    snap: snapshotTotals.plannedReserveMinor ?? 0,
                    curr: totals.plannedReserveMinor,
                  },
                ] as const
              ).map((row) => {
                const diff = row.curr - row.snap;
                return (
                  <div
                    key={row.label}
                    className="p-3 bg-[var(--bg-surface)] flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-medium text-[var(--text-primary)]">
                        {row.label}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                        No fechamento: {formatMinor(row.snap, currency)}
                      </div>
                    </div>
                    <div className="text-right tabular-nums">
                      <div className="font-semibold text-[var(--text-primary)]">
                        {formatMinor(row.curr, currency)}
                      </div>
                      {diff !== 0 && (
                        <div className="text-[11px] text-[var(--semantic-warning)] flex items-center justify-end gap-1">
                          <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                          {formatMinor(diff, currency, { signed: true })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}

import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  GitCompare,
  Layers,
  Percent,
  Plus,
  ShieldCheck,
  Trash2,
  TrendingUp,
} from "lucide-react";
import type {
  AnnualCycleDto,
  EntryKind,
  PlanningProjectionsDto,
  PromoteSimulationPreviewDto,
  RecurrenceRuleDto,
  SimulationComparisonDto,
  WhatIfAdjustmentType,
  WhatIfSimulationDto,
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
  SimulatedBadge,
  ToneBadge,
} from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";
import { ContextRequiredNotice } from "./ContextRequiredNotice.tsx";
import {
  formatYearMonthPT,
  humanizeAdjustmentType,
} from "./planningLabels.ts";

function ComparisonLineChart({
  comparison,
  currencyCode,
}: {
  comparison: SimulationComparisonDto["comparison"];
  currencyCode: string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (comparison.length === 0) return null;

  const width = 640;
  const height = 210;
  const padX = 22;
  const padY = 20;

  const values = comparison.flatMap((c) => [
    c.officialClosingBalanceMinor,
    c.simulatedClosingBalanceMinor,
    0,
  ]);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const span = Math.max(1, maxVal - minVal);

  const mapX = (idx: number) =>
    comparison.length === 1
      ? width / 2
      : padX + (idx / (comparison.length - 1)) * (width - padX * 2);
  const mapY = (val: number) =>
    height - padY - ((val - minVal) / span) * (height - padY * 2);

  const officialPath = comparison
    .map(
      (c, i) =>
        `${i === 0 ? "M" : "L"}${mapX(i).toFixed(1)},${
          mapY(c.officialClosingBalanceMinor).toFixed(1)
        }`,
    )
    .join(" ");

  const simulatedPath = comparison
    .map(
      (c, i) =>
        `${i === 0 ? "M" : "L"}${mapX(i).toFixed(1)},${
          mapY(c.simulatedClosingBalanceMinor).toFixed(1)
        }`,
    )
    .join(" ");

  const zeroY = mapY(0);
  const activePoint = hoveredIdx !== null
    ? comparison[hoveredIdx]
    : comparison[comparison.length - 1];

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-[var(--text-primary)] font-medium">
            <span className="w-4 h-0.5 bg-[var(--text-primary)] inline-block" />
            Planejamento Oficial
          </span>
          <span className="inline-flex items-center gap-1.5 text-[var(--sim-ink)] font-medium">
            <span className="w-4 h-0.5 border-t-2 border-dashed border-[var(--sim-ink)] inline-block" />
            Cenário Simulado
          </span>
        </div>

        {activePoint && (
          <div className="text-[11px] text-[var(--text-secondary)] tabular-nums">
            <strong>{formatYearMonthPT(activePoint.yearMonth)}:</strong> Oficial{" "}
            {formatMinor(activePoint.officialClosingBalanceMinor, currencyCode)}{" "}
            vs. Simulado{" "}
            <span className="text-[var(--sim-ink)] font-semibold">
              {formatMinor(
                activePoint.simulatedClosingBalanceMinor,
                currencyCode,
              )}
            </span>{" "}
            (
            {formatMinor(activePoint.deltaMinor, currencyCode, { signed: true })}
            )
          </div>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Gráfico comparativo de evolução do saldo oficial versus cenário simulado"
        className="w-full h-[190px] overflow-visible"
      >
        <line
          x1={padX}
          y1={zeroY}
          x2={width - padX}
          y2={zeroY}
          stroke="var(--border-strong)"
          strokeWidth={1}
          strokeDasharray="2 2"
        />
        <path
          d={officialPath}
          fill="none"
          stroke="var(--text-primary)"
          strokeWidth={2}
        />
        <path
          d={simulatedPath}
          fill="none"
          stroke="var(--sim-ink)"
          strokeWidth={2}
          strokeDasharray="5 4"
        />
        {comparison.map((pt, idx) => {
          const cx = mapX(idx);
          const cyOff = mapY(pt.officialClosingBalanceMinor);
          const cySim = mapY(pt.simulatedClosingBalanceMinor);
          const isFocused = hoveredIdx === idx;
          return (
            <g
              key={pt.yearMonth}
              tabIndex={0}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              onFocus={() => setHoveredIdx(idx)}
              onBlur={() => setHoveredIdx(null)}
              aria-label={`${formatYearMonthPT(pt.yearMonth)}: Oficial ${
                formatMinor(pt.officialClosingBalanceMinor, currencyCode)
              }, Simulado ${
                formatMinor(pt.simulatedClosingBalanceMinor, currencyCode)
              }`}
              className="cursor-pointer outline-none"
            >
              <circle
                cx={cx}
                cy={cyOff}
                r={isFocused ? 4.5 : 3}
                fill="var(--text-primary)"
              />
              <circle
                cx={cx}
                cy={cySim}
                r={isFocused ? 4.5 : 3}
                fill="var(--sim-ink)"
              />
              <text
                x={cx}
                y={height - 3}
                textAnchor="middle"
                fontSize="10"
                fill="var(--text-muted)"
              >
                {pt.yearMonth.slice(5, 7)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function ProjectionsSimulatorPage({
  initialTab = "projections",
}: {
  initialTab?: "projections" | "simulations";
}) {
  const { activeOrganization, hasPermission } = useAuth();
  const {
    activeContext,
    activeContextCategories,
    dataRevision,
    notifyDataChanged,
    refreshWorkspace,
  } = useFinanceWorkspace();
  const { pushToast } = useToast();
  const { navigate } = useRouter();

  const [tab, setTab] = useState<"projections" | "simulations">(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const currentYear = currentOrganizationYear(
    activeContext?.timezone ?? activeOrganization?.defaultTimezone,
  );
  const [fromYm, setFromYm] = useState(`${currentYear}-01`);
  const [toYm, setToYm] = useState(`${currentYear}-12`);

  const [cycles, setCycles] = useState<AnnualCycleDto[]>([]);
  const [recurrences, setRecurrences] = useState<RecurrenceRuleDto[]>([]);
  const [projections, setProjections] = useState<PlanningProjectionsDto | null>(
    null,
  );
  const [loadingProj, setLoadingProj] = useState(false);

  // Simulador What-If
  const [simulations, setSimulations] = useState<WhatIfSimulationDto[]>([]);
  const [selectedSimId, setSelectedSimId] = useState<string>("");
  const [comparison, setComparison] = useState<SimulationComparisonDto | null>(
    null,
  );
  const [loadingSim, setLoadingSim] = useState(false);

  // Modal Nova Simulação
  const [newSimOpen, setNewSimOpen] = useState(false);
  const [newSimName, setNewSimName] = useState("");
  const [newSimDesc, setNewSimDesc] = useState("");
  const [newSimCycleId, setNewSimCycleId] = useState("");
  const [creatingSim, setCreatingSim] = useState(false);

  // Builder de Hipóteses
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjType, setAdjType] =
    useState<WhatIfAdjustmentType>("MODIFY_RECURRENCE");
  const [adjLabel, setAdjLabel] = useState("");
  const [adjKind, setAdjKind] = useState<EntryKind>("EXPENSE");
  const [adjRuleId, setAdjRuleId] = useState("");
  const [adjCategoryId, setAdjCategoryId] = useState("");
  const [adjAmountMinor, setAdjAmountMinor] = useState<number | null>(null);
  const [adjDeltaPctStr, setAdjDeltaPctStr] = useState("10");
  const [adjInstallmentsCount, setAdjInstallmentsCount] = useState(6);
  const [adjStartYm, setAdjStartYm] = useState(`${currentYear}-06`);
  const [adjEndYm, setAdjEndYm] = useState(`${currentYear}-12`);
  const [addingAdj, setAddingAdj] = useState(false);

  // Efetivação Transacional em 2 etapas (PD-08)
  const [promotePreview, setPromotePreview] =
    useState<PromoteSimulationPreviewDto | null>(null);
  const [promoting, setPromoting] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);

  const canManageSim = activeContext
    ? hasPermission(activeContext.id, "cycle:manage")
    : false;
  const canPromoteSim = activeContext
    ? hasPermission(activeContext.id, "cycle:manage") &&
      hasPermission(activeContext.id, "recurrence:manage")
    : false;

  const indexedRecurrences = useMemo(
    () =>
      recurrences.filter(
        (r) => r.amountMode === "PERCENTAGE_OF_REVENUE" && Boolean(r.indexation),
      ),
    [recurrences],
  );
  const dependentIndexedForSelectedRule = useMemo(
    () =>
      adjRuleId
        ? indexedRecurrences.filter(
          (r) => r.indexation?.baseRecurrenceRuleId === adjRuleId,
        )
        : [],
    [adjRuleId, indexedRecurrences],
  );

  const loadBaseData = useCallback(async () => {
    if (!activeContext) return;
    setLoadingProj(true);
    try {
      const [cyclesRes, simsRes, projRes, recRes] = await Promise.all([
        planningApi
          .listAnnualCycles(activeContext.id)
          .catch(() => ({ data: [] as AnnualCycleDto[] })),
        planningApi
          .listSimulations(activeContext.id)
          .catch(() => ({ data: [] as WhatIfSimulationDto[] })),
        planningApi.getProjections(activeContext.id, {
          from: fromYm,
          to: toYm,
        }),
        planningApi
          .listRecurrences(activeContext.id, { status: "ACTIVE" })
          .catch(() => ({ data: [] as RecurrenceRuleDto[] })),
      ]);

      setCycles(cyclesRes.data);
      const activeCyc = cyclesRes.data.find((c) => c.status === "ACTIVE") ??
        cyclesRes.data[0];
      setNewSimCycleId((prev) => prev || activeCyc?.id || "");
      setRecurrences(recRes.data);
      setProjections(projRes.data);
      setSimulations(simsRes.data);
      setSelectedSimId((prev) => {
        if (prev && simsRes.data.some((s) => s.id === prev)) return prev;
        return (
          simsRes.data.find((s) => s.status === "DRAFT")?.id ??
            simsRes.data[0]?.id ??
            ""
        );
      });
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setLoadingProj(false);
    }
  }, [activeContext, fromYm, toYm, pushToast]);

  const loadComparison = useCallback(async () => {
    if (!selectedSimId || tab !== "simulations") {
      setComparison(null);
      return;
    }
    setLoadingSim(true);
    try {
      const { data } = await planningApi.getSimulationComparison(selectedSimId, {
        from: fromYm,
        to: toYm,
      });
      setComparison(data);
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setLoadingSim(false);
    }
  }, [selectedSimId, tab, fromYm, toYm, pushToast]);

  useEffect(() => {
    void loadBaseData();
  }, [loadBaseData, dataRevision]);

  useEffect(() => {
    void loadComparison();
  }, [loadComparison, dataRevision]);

  async function handleCreateSimulation(e: FormEvent) {
    e.preventDefault();
    if (!activeContext) return;
    if (!newSimCycleId) {
      pushToast({
        tone: "error",
        message:
          "Crie ao menos um ciclo anual antes de iniciar uma simulação What-If.",
      });
      return;
    }
    if (!newSimName.trim()) {
      pushToast({
        tone: "error",
        message: "Informe um nome para a simulação.",
      });
      return;
    }
    setCreatingSim(true);
    try {
      const { data } = await planningApi.createSimulation(activeContext.id, {
        baseAnnualCycleId: newSimCycleId,
        name: newSimName.trim(),
        description: newSimDesc.trim() || null,
      });
      setSelectedSimId(data.id);
      setNewSimOpen(false);
      setNewSimName("");
      setNewSimDesc("");
      setTab("simulations");
      pushToast({
        tone: "info",
        message:
          "Simulação isolada criada. Nenhum dado oficial será alterado enquanto você testa hipóteses.",
      });
      notifyDataChanged();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setCreatingSim(false);
    }
  }

  async function handleAddAdjustment(e: FormEvent) {
    e.preventDefault();
    if (!activeContext || !selectedSimId) return;
    if (!adjLabel.trim()) {
      pushToast({
        tone: "error",
        message: "Informe uma descrição para a hipótese.",
      });
      return;
    }

    const requiresRule =
      adjType === "MODIFY_RECURRENCE" || adjType === "SUSPEND_RECURRENCE";
    if (requiresRule && !adjRuleId) {
      pushToast({
        tone: "error",
        message: "Selecione a regra de recorrência alvo.",
      });
      return;
    }
    if (adjType === "CATEGORY_DELTA" && !adjCategoryId) {
      pushToast({
        tone: "error",
        message: "Selecione a categoria alvo da variação.",
      });
      return;
    }

    const parsedPct = Number(adjDeltaPctStr.replace(",", "."));
    if (adjType === "CATEGORY_DELTA" && Number.isNaN(parsedPct)) {
      pushToast({
        tone: "error",
        message: "Informe um percentual válido (ex.: 15 ou -10).",
      });
      return;
    }

    const requiresAmount =
      adjType !== "SUSPEND_RECURRENCE" && adjType !== "CATEGORY_DELTA";
    if (requiresAmount && (adjAmountMinor === null || adjAmountMinor < 0)) {
      pushToast({
        tone: "error",
        message: "Informe o valor da hipótese.",
      });
      return;
    }

    setAddingAdj(true);
    try {
      await planningApi.addSimulationAdjustment(selectedSimId, {
        adjustmentType: adjType,
        label: adjLabel.trim(),
        entryKind: adjType === "ADD_PLANNED_RESERVE" ? null : adjKind,
        targetRecurrenceRuleId: requiresRule ? adjRuleId : null,
        targetCategoryId: adjType === "CATEGORY_DELTA" ? adjCategoryId : null,
        amountMinor: requiresAmount ? adjAmountMinor : null,
        deltaPercentBps: adjType === "CATEGORY_DELTA"
          ? Math.round(parsedPct * 100)
          : null,
        currencyCode: activeContext.defaultCurrencyCode,
        installmentsCount:
          adjType === "ADD_COMMITMENT" ? adjInstallmentsCount : null,
        startYearMonth: adjStartYm,
        endYearMonth:
          adjType === "ADD_ONE_OFF" || adjType === "ADD_COMMITMENT"
            ? null
            : adjEndYm || null,
        payload: {},
      });
      setAdjOpen(false);
      setAdjLabel("");
      setAdjAmountMinor(null);
      notifyDataChanged();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setAddingAdj(false);
    }
  }

  async function handleRemoveAdjustment(adjustmentId: string) {
    if (!selectedSimId) return;
    try {
      await planningApi.deleteSimulationAdjustment(selectedSimId, adjustmentId);
      notifyDataChanged();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    }
  }

  async function handleOpenPromotePreview() {
    if (!selectedSimId) return;
    try {
      const { data } = await planningApi.previewPromoteSimulation(selectedSimId);
      setPromotePreview(data);
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    }
  }

  async function handleConfirmPromote() {
    if (!selectedSimId) return;
    setPromoting(true);
    try {
      await planningApi.promoteSimulation(selectedSimId);
      setPromotePreview(null);
      pushToast({
        tone: "success",
        title: "Simulação efetivada no planejamento oficial",
        message:
          "As regras, compromissos e ajustes foram aplicados com registro completo na auditoria.",
      });
      await refreshWorkspace();
      notifyDataChanged();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setPromoting(false);
    }
  }

  async function handleDiscardSimulation() {
    if (!selectedSimId) return;
    try {
      await planningApi.deleteSimulation(selectedSimId);
      setDiscardOpen(false);
      setSelectedSimId("");
      pushToast({
        tone: "info",
        message:
          "Simulação descartada. Seu planejamento oficial permaneceu 100% intacto.",
      });
      notifyDataChanged();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    }
  }

  if (!activeContext) {
    return (
      <ContextRequiredNotice featureLabel="visualizar projeções e simulações" />
    );
  }

  const currency = projections?.currencyCode ?? activeContext.defaultCurrencyCode;
  const lastOfficialMonth = projections?.months[projections.months.length - 1];
  const minSimulatedMonth = comparison?.comparison.reduce(
    (minPt, pt) =>
      !minPt || pt.simulatedClosingBalanceMinor < minPt.simulatedClosingBalanceMinor
        ? pt
        : minPt,
    null as SimulationComparisonDto["comparison"][number] | null,
  );
  const lastComp =
    comparison?.comparison[comparison.comparison.length - 1] ?? null;

  const activeCategories = activeContextCategories.filter(
    (c) => c.isActive && !c.parentId,
  );

  return (
    <div className="space-y-4">
      {/* Cabeçalho e Toggle Oficial vs Simulador */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ContextDot contextType={activeContext.contextType} />
            <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Projeções &amp; Simulador (E se...?) · {activeContext.name}
            </h1>
          </div>
          <p className="text-[13px] text-[var(--text-secondary)]">
            Fluxo projetado mensal e laboratório isolado de cenários com
            efetivação opcional auditada.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Modo de projeção"
            className="inline-flex p-1 bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] rounded-[var(--radius-sm)]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === "projections"}
              onClick={() => {
                setTab("projections");
                navigate("/planning/projections");
              }}
              className={`px-3 py-1.5 text-[12px] font-medium rounded-[4px] cursor-pointer ${
                tab === "projections"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              Projeção Oficial
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "simulations"}
              onClick={() => {
                setTab("simulations");
                navigate("/planning/simulations");
              }}
              className={`px-3 py-1.5 text-[12px] font-medium rounded-[4px] cursor-pointer inline-flex items-center gap-1.5 ${
                tab === "simulations"
                  ? "bg-[var(--bg-surface)] text-[var(--sim-ink)] shadow-xs"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              <GitCompare className="w-3.5 h-3.5" aria-hidden="true" />
              Simulador (E se...?)
            </button>
          </div>
        </div>
      </div>

      {/* Filtro de Horizonte Mensal */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-3 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label
              htmlFor="proj-from"
              className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
            >
              Mês inicial
            </label>
            <input
              id="proj-from"
              type="month"
              value={fromYm}
              onChange={(e) => setFromYm(e.target.value)}
              className="ledger-input h-8 font-mono-ledger text-[12px]"
            />
          </div>
          <div>
            <label
              htmlFor="proj-to"
              className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
            >
              Mês final
            </label>
            <input
              id="proj-to"
              type="month"
              value={toYm}
              onChange={(e) => setToYm(e.target.value)}
              className="ledger-input h-8 font-mono-ledger text-[12px]"
            />
          </div>
        </div>

        {tab === "projections" && (
          <Button
            variant="primary"
            size="sm"
            iconRight={<ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />}
            onClick={() => setTab("simulations")}
          >
            Testar cenários no Simulador (E se...?)
          </Button>
        )}
      </div>

      {tab === "projections" ? (
        /* PROJEÇÃO OFICIAL */
        <div className="space-y-4">
          {projections && (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-hairline)]">
              <div className="p-4">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                  Saldo Bancário Real Hoje
                </span>
                <strong className="mt-1 block text-[18px] tabular-nums text-[var(--text-primary)]">
                  {formatMinor(projections.currentBankBalanceMinor, currency)}
                </strong>
              </div>
              <div className="p-4">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                  Saldo Final Projetado ({formatYearMonthPT(toYm)})
                </span>
                <strong
                  className={`mt-1 block text-[18px] tabular-nums ${
                    (lastOfficialMonth?.closingBalanceMinor ?? 0) >= 0
                      ? "text-[var(--semantic-income)]"
                      : "text-[var(--semantic-expense)]"
                  }`}
                >
                  {lastOfficialMonth
                    ? formatMinor(lastOfficialMonth.closingBalanceMinor, currency)
                    : "—"}
                </strong>
              </div>
              <div className="p-4">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                  Saldo Livre Após Reservas Planejadas
                </span>
                <strong
                  className={`mt-1 block text-[18px] tabular-nums ${
                    (lastOfficialMonth?.freeBalanceMinor ?? 0) >= 0
                      ? "text-[var(--text-primary)]"
                      : "text-[var(--semantic-expense)]"
                  }`}
                >
                  {lastOfficialMonth
                    ? formatMinor(lastOfficialMonth.freeBalanceMinor, currency)
                    : "—"}
                </strong>
              </div>
            </div>
          )}

          {indexedRecurrences.length > 0 && (
            <div className="bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                <Percent
                  className="w-3.5 h-3.5 text-[var(--accent-link)] shrink-0"
                  aria-hidden="true"
                />
                <span>
                  Despesas percentuais acompanham dinamicamente a receita base
                  projetada em cada mês:
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {indexedRecurrences.map((r) => (
                  <ToneBadge key={r.id} tone="accent">
                    {r.description}: {r.indexation?.formulaLabelPT}
                  </ToneBadge>
                ))}
              </div>
            </div>
          )}

          <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
            {loadingProj ? (
              <div className="p-6 text-center text-[13px] text-[var(--text-muted)]">
                Calculando projeções do horizonte...
              </div>
            ) : !projections || projections.months.length === 0 ? (
              <EmptyState
                icon={<TrendingUp className="w-5 h-5" aria-hidden="true" />}
                title="Sem dados para este intervalo"
                description="Ajuste o período ou cadastre recorrências e compromissos para visualizar a evolução projetada."
              />
            ) : (
              <div className="overflow-x-auto">
                <table
                  aria-label="Série mensal de projeção oficial"
                  className="w-full border-collapse text-left"
                >
                  <thead>
                    <tr className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-hairline)] text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                      <th className="py-2.5 px-4">Mês</th>
                      <th className="py-2.5 px-3 text-right">Saldo Inicial</th>
                      <th className="py-2.5 px-3 text-right">Realizado Líq.</th>
                      <th className="py-2.5 px-3 text-right">
                        Previsto + Pendente
                      </th>
                      <th className="py-2.5 px-3 text-right">
                        Reserva Info.
                      </th>
                      <th className="py-2.5 px-3 text-right">Resultado Mês</th>
                      <th className="py-2.5 px-4 text-right">
                        Saldo Final Proj.
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hairline)] text-[12px]">
                    {projections.months.map((m) => {
                      const realizedNet =
                        m.realizedIncomeMinor - m.realizedExpenseMinor;
                      const futureNet =
                        m.committedIncomeMinor +
                        m.plannedIncomeMinor -
                        m.committedExpenseMinor -
                        m.plannedExpenseMinor;
                      return (
                        <tr
                          key={m.yearMonth}
                          className={
                            m.isNegativeBalance
                              ? "bg-[var(--semantic-expense-bg)]/45"
                              : "hover:bg-[var(--bg-surface-subtle)]/50"
                          }
                        >
                          <td className="py-2.5 px-4 font-medium text-[var(--text-primary)]">
                            {formatYearMonthPT(m.yearMonth)}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-[var(--text-secondary)]">
                            {formatMinor(m.openingBalanceMinor, currency)}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-[var(--text-secondary)]">
                            {formatMinor(realizedNet, currency, {
                              signed: true,
                            })}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-[var(--text-secondary)]">
                            {formatMinor(futureNet, currency, { signed: true })}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-[var(--flow-neutral)]">
                            {m.plannedReservesMinor > 0
                              ? formatMinor(m.plannedReservesMinor, currency)
                              : "—"}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right tabular-nums font-medium ${
                              m.projectedResultMinor >= 0
                                ? "text-[var(--semantic-income)]"
                                : "text-[var(--semantic-expense)]"
                            }`}
                          >
                            {formatMinor(m.projectedResultMinor, currency, {
                              signed: true,
                            })}
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right tabular-nums font-semibold ${
                              m.isNegativeBalance
                                ? "text-[var(--semantic-expense)]"
                                : "text-[var(--text-primary)]"
                            }`}
                          >
                            {formatMinor(m.closingBalanceMinor, currency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* SIMULADOR WHAT-IF ISOLADO */
        <div className="space-y-4">
          {/* Tarja Permanente de Isolamento */}
          <div
            role="status"
            className="bg-[var(--flow-neutral-bg)] border border-[var(--flow-neutral-border)] border-l-[3px] border-l-[var(--flow-neutral)] rounded-[var(--radius-md)] px-4 py-3 text-[var(--flow-neutral)] flex items-start gap-2.5"
          >
            <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <div className="text-[12px]">
              <strong>Modo Simulação Isolada:</strong> Nenhum ajuste testado
              nesta área modifica suas contas bancárias, saldos reais ou
              planejamento oficial até que você efetive explicitamente o
              cenário.
            </div>
          </div>

          {indexedRecurrences.length > 0 && (
            <div
              role="note"
              aria-label="Propagação dinâmica de despesas percentuais na simulação"
              className="bg-[var(--sim-surface)] border border-dashed border-[var(--sim-border)] rounded-[var(--radius-md)] px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 text-[12px]"
            >
              <div className="flex items-start gap-2 text-[var(--text-primary)]">
                <Percent
                  className="w-4 h-4 mt-0.5 shrink-0 text-[var(--sim-ink)]"
                  aria-hidden="true"
                />
                <div>
                  <strong className="text-[var(--sim-ink)]">
                    Despesas percentuais acompanham dinamicamente receitas simuladas:
                  </strong>{" "}
                  alterações testadas nas receitas base recalculam automaticamente
                  as despesas vinculadas abaixo apenas dentro desta simulação,
                  preservando o planejamento oficial.
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {indexedRecurrences.map((r) => (
                  <ToneBadge key={r.id} tone="sim">
                    {r.description}: {r.indexation?.formulaLabelPT}
                  </ToneBadge>
                ))}
              </div>
            </div>
          )}

          {/* Barra de cenários */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="sim-select"
                className="text-[12px] font-medium text-[var(--text-secondary)]"
              >
                Cenário:
              </label>
              <select
                id="sim-select"
                value={selectedSimId}
                onChange={(e) => setSelectedSimId(e.target.value)}
                className="ledger-input h-8 w-auto min-w-[220px] text-[13px]"
              >
                {simulations.length === 0 ? (
                  <option value="">Nenhuma simulação criada</option>
                ) : (
                  simulations.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} (
                      {s.status === "PROMOTED"
                        ? "Efetivada"
                        : s.status === "DISCARDED"
                        ? "Descartada"
                        : "Rascunho"}
                      )
                    </option>
                  ))
                )}
              </select>

              {comparison && (
                <SimulatedBadge
                  label={
                    comparison.simulation.status === "PROMOTED"
                      ? `Efetivada em ${
                        formatDateTimeBR(comparison.simulation.promotedAt)
                      }`
                      : "Simulado · Rascunho"
                  }
                />
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canManageSim && (
                <Button
                  variant="secondary"
                  size="sm"
                  iconLeft={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
                  onClick={() => setNewSimOpen(true)}
                >
                  Nova simulação
                </Button>
              )}
              {comparison?.simulation.status === "DRAFT" && canManageSim && (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setDiscardOpen(true)}
                  >
                    Descartar
                  </Button>
                  {canPromoteSim && (
                    <Button
                      variant="primary"
                      size="sm"
                      iconLeft={
                        <CheckCircle2
                          className="w-3.5 h-3.5"
                          aria-hidden="true"
                        />
                      }
                      onClick={() => void handleOpenPromotePreview()}
                    >
                      Efetivar no Planejamento Oficial
                    </Button>
                  )}
                </>
              )}
            </div>
          </div>

          {simulations.length === 0 ? (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)]">
              <EmptyState
                icon={<Layers className="w-5 h-5" aria-hidden="true" />}
                title="Crie seu primeiro cenário no Simulador (E se...?)"
                description="Teste mudanças de aluguel, novos financiamentos, cortes por categoria ou metas antes de assumir qualquer compromisso oficial."
                action={
                  canManageSim ? (
                    <Button
                      variant="primary"
                      iconLeft={<Plus className="w-4 h-4" aria-hidden="true" />}
                      onClick={() => setNewSimOpen(true)}
                    >
                      Criar simulação isolada
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : loadingSim || !comparison ? (
            <div className="p-6 text-center text-[13px] text-[var(--text-muted)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)]">
              Calculando comparativo lado a lado...
            </div>
          ) : (
            <>
              {/* Faixa KPI Comparativa */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-[var(--radius-md)] bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
                  <span className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                    Oficial ({formatYearMonthPT(toYm)})
                  </span>
                  <strong className="mt-1 block text-[17px] tabular-nums text-[var(--text-primary)]">
                    {lastComp
                      ? formatMinor(
                        lastComp.officialClosingBalanceMinor,
                        currency,
                      )
                      : "—"}
                  </strong>
                </div>

                <div className="p-3.5 rounded-[var(--radius-md)] bg-[var(--sim-surface)] border border-dashed border-[var(--sim-border)]">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--sim-ink)]">
                      Simulado ({formatYearMonthPT(toYm)})
                    </span>
                  </div>
                  <strong className="mt-1 block text-[17px] tabular-nums text-[var(--sim-ink)]">
                    {lastComp
                      ? formatMinor(
                        lastComp.simulatedClosingBalanceMinor,
                        currency,
                      )
                      : "—"}
                  </strong>
                </div>

                <div className="p-3.5 rounded-[var(--radius-md)] bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
                  <span className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                    Variação Líquida
                  </span>
                  <strong
                    className={`mt-1 block text-[17px] tabular-nums ${
                      comparison.annualNetDeltaMinor >= 0
                        ? "text-[var(--semantic-income)]"
                        : "text-[var(--semantic-expense)]"
                    }`}
                  >
                    {formatMinor(comparison.annualNetDeltaMinor, currency, {
                      signed: true,
                    })}
                  </strong>
                </div>

                <div className="p-3.5 rounded-[var(--radius-md)] bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
                  <span className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                    Menor Saldo Simulado
                  </span>
                  <strong
                    className={`mt-1 block text-[17px] tabular-nums ${
                      (minSimulatedMonth?.simulatedClosingBalanceMinor ?? 0) < 0
                        ? "text-[var(--semantic-expense)]"
                        : "text-[var(--text-primary)]"
                    }`}
                  >
                    {minSimulatedMonth
                      ? formatMinor(
                        minSimulatedMonth.simulatedClosingBalanceMinor,
                        currency,
                      )
                      : "—"}
                  </strong>
                  {minSimulatedMonth && (
                    <span className="text-[11px] text-[var(--text-muted)]">
                      em {formatYearMonthPT(minSimulatedMonth.yearMonth)}
                    </span>
                  )}
                </div>
              </div>

              {/* Split Builder (Esquerda) vs Gráfico & Tabela Lado a Lado (Direita) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                <div className="lg:col-span-4 bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                      Hipóteses ({comparison.adjustments.length})
                    </h2>
                    {comparison.simulation.status === "DRAFT" &&
                      canManageSim && (
                      <Button
                        variant="secondary"
                        size="sm"
                        iconLeft={
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        }
                        onClick={() => setAdjOpen(true)}
                      >
                        Adicionar
                      </Button>
                    )}
                  </div>

                  {comparison.adjustments.length === 0 ? (
                    <p className="text-[12px] text-[var(--text-muted)] py-3">
                      Nenhuma hipótese adicionada ainda. Adicione um reajuste,
                      novo parcelamento ou lançamento avulso para comparar com o
                      oficial.
                    </p>
                  ) : (
                    <div className="divide-y divide-[var(--border-hairline)]">
                      {comparison.adjustments.map((adj) => {
                        const propagatedDeps = indexedRecurrences.filter((r) => {
                          if (
                            adj.targetRecurrenceRuleId &&
                            r.indexation?.baseRecurrenceRuleId ===
                              adj.targetRecurrenceRuleId
                          ) {
                            return true;
                          }
                          if (
                            adj.targetCategoryId &&
                            r.indexation?.baseCategoryId === adj.targetCategoryId
                          ) {
                            return true;
                          }
                          return false;
                        });
                        const selfIndexedRule = adj.targetRecurrenceRuleId
                          ? indexedRecurrences.find(
                            (r) => r.id === adj.targetRecurrenceRuleId,
                          )
                          : undefined;

                        return (
                          <div
                            key={adj.id}
                            className="py-2.5 flex items-start justify-between gap-2 text-[12px]"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="font-medium text-[var(--text-primary)]">
                                {adj.label}
                              </div>
                              <div className="text-[11px] text-[var(--text-secondary)]">
                                {humanizeAdjustmentType(adj.adjustmentType)} ·{" "}
                                {formatYearMonthPT(adj.startYearMonth)}
                                {adj.endYearMonth
                                  ? ` a ${formatYearMonthPT(adj.endYearMonth)}`
                                  : ""}
                              </div>
                              <div className="text-[11px] font-mono-ledger text-[var(--sim-ink)]">
                                {adj.amountMinor !== null
                                  ? formatMinor(adj.amountMinor, adj.currencyCode)
                                  : adj.deltaPercentBps !== null
                                  ? `${(adj.deltaPercentBps / 100).toFixed(1)}%`
                                  : "Suspensa"}
                                {adj.installmentsCount
                                  ? ` (${adj.installmentsCount}x)`
                                  : ""}
                              </div>
                              {selfIndexedRule?.indexation && (
                                <div className="pt-1">
                                  <ToneBadge tone="accent">
                                    <Percent
                                      className="w-2.5 h-2.5"
                                      aria-hidden="true"
                                    />
                                    {selfIndexedRule.indexation.formulaLabelPT}
                                  </ToneBadge>
                                </div>
                              )}
                              {propagatedDeps.length > 0 && (
                                <div className="pt-1 flex flex-wrap gap-1">
                                  {propagatedDeps.map((dep) => (
                                    <ToneBadge key={dep.id} tone="sim">
                                      <Percent
                                        className="w-2.5 h-2.5"
                                        aria-hidden="true"
                                      />
                                      Propaga em {dep.description} (
                                      {dep.indexation?.formulaLabelPT})
                                    </ToneBadge>
                                  ))}
                                </div>
                              )}
                            </div>

                            {comparison.simulation.status === "DRAFT" &&
                              canManageSim && (
                              <button
                                type="button"
                                onClick={() => void handleRemoveAdjustment(adj.id)}
                                aria-label={`Remover hipótese ${adj.label}`}
                                className="p-1 text-[var(--text-muted)] hover:text-[var(--semantic-expense)] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-8 space-y-4">
                  <ComparisonLineChart
                    comparison={comparison.comparison}
                    currencyCode={currency}
                  />

                  <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
                    <div className="overflow-x-auto">
                      <table
                        aria-label="Comparativo mensal Oficial versus Simulado"
                        className="w-full border-collapse text-left"
                      >
                        <thead>
                          <tr className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-hairline)] text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                            <th className="py-2.5 px-4">Mês</th>
                            <th className="py-2.5 px-3 text-right">Oficial</th>
                            <th className="py-2.5 px-3 text-right bg-[var(--sim-surface)] text-[var(--sim-ink)] border-x border-dashed border-[var(--sim-border)]">
                              Simulado
                            </th>
                            <th className="py-2.5 px-4 text-right">
                              Diferença Acumulada
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-hairline)] text-[12px]">
                          {comparison.comparison.map((row) => (
                            <tr
                              key={row.yearMonth}
                              className={
                                row.isSimulatedNegative
                                  ? "bg-[var(--semantic-expense-bg)]/35"
                                  : ""
                              }
                            >
                              <td className="py-2 px-4 font-medium text-[var(--text-primary)]">
                                {formatYearMonthPT(row.yearMonth)}
                              </td>
                              <td className="py-2 px-3 text-right tabular-nums text-[var(--text-primary)]">
                                {formatMinor(
                                  row.officialClosingBalanceMinor,
                                  currency,
                                )}
                              </td>
                              <td
                                className={`py-2 px-3 text-right tabular-nums font-semibold bg-[var(--sim-surface)] border-x border-dashed border-[var(--sim-border)] ${
                                  row.isSimulatedNegative
                                    ? "text-[var(--semantic-expense)]"
                                    : "text-[var(--sim-ink)]"
                                }`}
                              >
                                {formatMinor(
                                  row.simulatedClosingBalanceMinor,
                                  currency,
                                )}
                              </td>
                              <td
                                className={`py-2 px-4 text-right tabular-nums font-medium ${
                                  row.deltaMinor > 0
                                    ? "text-[var(--semantic-income)]"
                                    : row.deltaMinor < 0
                                    ? "text-[var(--semantic-expense)]"
                                    : "text-[var(--text-muted)]"
                                }`}
                              >
                                {row.deltaMinor === 0
                                  ? "—"
                                  : formatMinor(row.deltaMinor, currency, {
                                    signed: true,
                                  })}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Modal Nova Simulação */}
      <Modal
        open={newSimOpen}
        onClose={() => setNewSimOpen(false)}
        title="Nova simulação isolada (E se...?)"
        subtitle={activeContext.name}
        footer={
          <>
            <Button variant="secondary" onClick={() => setNewSimOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={creatingSim}
              onClick={(e) => void handleCreateSimulation(e)}
            >
              Criar cenário
            </Button>
          </>
        }
      >
        <form
          onSubmit={(e) => void handleCreateSimulation(e)}
          className="space-y-4"
        >
          <div>
            <label
              htmlFor="sim-name"
              className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
            >
              Nome do cenário <span className="text-[var(--semantic-expense)]">*</span>
            </label>
            <input
              id="sim-name"
              type="text"
              value={newSimName}
              onChange={(e) => setNewSimName(e.target.value)}
              placeholder="Ex.: Mudança + Pós-graduação"
              className="ledger-input"
            />
          </div>

          <div>
            <label
              htmlFor="sim-cycle"
              className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
            >
              Ano base do planejamento
            </label>
            <select
              id="sim-cycle"
              value={newSimCycleId}
              onChange={(e) => setNewSimCycleId(e.target.value)}
              className="ledger-input text-[13px]"
            >
              {cycles.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.year} ({c.status === "ACTIVE" ? "Ativo" : "Planejamento"})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="sim-desc"
              className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
            >
              Descrição (opcional)
            </label>
            <textarea
              id="sim-desc"
              rows={2}
              value={newSimDesc}
              onChange={(e) => setNewSimDesc(e.target.value)}
              placeholder="Ex.: Avaliar impacto de aluguel maior e curso no 2º semestre"
              className="ledger-input min-h-[56px] text-[13px]"
            />
          </div>
        </form>
      </Modal>

      {/* Modal Adicionar Hipótese */}
      <Modal
        open={adjOpen}
        onClose={() => setAdjOpen(false)}
        title="Adicionar hipótese à simulação"
        subtitle={comparison?.simulation.name}
        footer={
          <>
            <Button variant="secondary" onClick={() => setAdjOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={addingAdj}
              onClick={(e) => void handleAddAdjustment(e)}
            >
              Adicionar ao comparativo
            </Button>
          </>
        }
      >
        <form
          onSubmit={(e) => void handleAddAdjustment(e)}
          className="space-y-4"
        >
          <div>
            <label
              htmlFor="adj-type"
              className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
            >
              Tipo de hipótese
            </label>
            <select
              id="adj-type"
              value={adjType}
              onChange={(e) =>
                setAdjType(e.target.value as WhatIfAdjustmentType)}
              className="ledger-input text-[13px]"
            >
              <option value="MODIFY_RECURRENCE">
                Alterar valor de recorrência existente
              </option>
              <option value="ADD_RECURRENCE">
                Nova receita ou despesa recorrente
              </option>
              <option value="ADD_COMMITMENT">
                Novo financiamento / parcelamento
              </option>
              <option value="ADD_ONE_OFF">
                Receita ou despesa avulsa em um mês
              </option>
              <option value="SUSPEND_RECURRENCE">
                Pausar / cancelar recorrência
              </option>
              <option value="CATEGORY_DELTA">
                Variação percentual (%) em categoria
              </option>
              <option value="ADD_PLANNED_RESERVE">
                Nova reserva planejada mensal (informativa)
              </option>
            </select>
          </div>

          <div>
            <label
              htmlFor="adj-label"
              className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
            >
              Descrição da hipótese{" "}
              <span className="text-[var(--semantic-expense)]">*</span>
            </label>
            <input
              id="adj-label"
              type="text"
              value={adjLabel}
              onChange={(e) => setAdjLabel(e.target.value)}
              placeholder="Ex.: Novo aluguel reajustado, Pós-graduação 6x"
              className="ledger-input"
            />
          </div>

          {(adjType === "ADD_RECURRENCE" ||
            adjType === "ADD_COMMITMENT" ||
            adjType === "ADD_ONE_OFF") && (
            <div>
              <label
                htmlFor="adj-kind"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                Tipo
              </label>
              <select
                id="adj-kind"
                value={adjKind}
                onChange={(e) => setAdjKind(e.target.value as EntryKind)}
                className="ledger-input text-[13px]"
              >
                <option value="EXPENSE">Despesa</option>
                <option value="INCOME">Receita</option>
              </select>
            </div>
          )}

          {(adjType === "MODIFY_RECURRENCE" ||
            adjType === "SUSPEND_RECURRENCE") && (
            <div>
              <label
                htmlFor="adj-rule"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Regra recorrente alvo
              </label>
              <select
                id="adj-rule"
                value={adjRuleId}
                onChange={(e) => {
                  const rid = e.target.value;
                  setAdjRuleId(rid);
                  const found = recurrences.find((r) => r.id === rid);
                  if (found && adjType === "MODIFY_RECURRENCE") {
                    setAdjAmountMinor(found.defaultAmountMinor);
                    if (!adjLabel) setAdjLabel(`Ajuste em ${found.description}`);
                  }
                }}
                className="ledger-input text-[13px]"
              >
                <option value="">Selecione...</option>
                {recurrences.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.description} (
                    {r.amountMode === "PERCENTAGE_OF_REVENUE" && r.indexation
                      ? `${r.indexation.formulaLabelPT} · ${formatMinor(
                        r.defaultAmountMinor,
                        r.currencyCode,
                      )}`
                      : formatMinor(r.defaultAmountMinor, r.currencyCode)}
                    )
                  </option>
                ))}
              </select>
              {dependentIndexedForSelectedRule.length > 0 && (
                <p className="mt-1.5 text-[11px] text-[var(--sim-ink)]">
                  Alterar esta receita recalculará automaticamente na simulação:{" "}
                  {dependentIndexedForSelectedRule
                    .map(
                      (d) =>
                        `${d.description} (${d.indexation?.formulaLabelPT})`,
                    )
                    .join(", ")}
                  .
                </p>
              )}
            </div>
          )}

          {adjType === "CATEGORY_DELTA" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="adj-cat"
                  className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
                >
                  Categoria
                </label>
                <select
                  id="adj-cat"
                  value={adjCategoryId}
                  onChange={(e) => setAdjCategoryId(e.target.value)}
                  className="ledger-input text-[13px]"
                >
                  <option value="">Selecione...</option>
                  {activeCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.nature === "INCOME" ? "Receita" : "Despesa"})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="adj-pct"
                  className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
                >
                  Variação (%)
                </label>
                <input
                  id="adj-pct"
                  type="text"
                  value={adjDeltaPctStr}
                  onChange={(e) => setAdjDeltaPctStr(e.target.value)}
                  placeholder="Ex.: -15 ou 10"
                  className="ledger-input font-mono-ledger text-right"
                />
              </div>
            </div>
          )}

          {adjType !== "SUSPEND_RECURRENCE" && adjType !== "CATEGORY_DELTA" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <CurrencyInput
                id="adj-amt"
                label={
                  adjType === "MODIFY_RECURRENCE"
                    ? "Novo valor mensal da regra"
                    : adjType === "ADD_COMMITMENT"
                    ? "Valor total do compromisso"
                    : "Valor"
                }
                required
                allowZero={adjType === "MODIFY_RECURRENCE"}
                currencyCode={currency}
                valueMinor={adjAmountMinor}
                onChangeMinor={setAdjAmountMinor}
              />

              {adjType === "ADD_COMMITMENT" && (
                <div>
                  <label
                    htmlFor="adj-inst"
                    className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
                  >
                    Parcelas
                  </label>
                  <input
                    id="adj-inst"
                    type="number"
                    min={1}
                    max={600}
                    value={adjInstallmentsCount}
                    onChange={(e) =>
                      setAdjInstallmentsCount(
                        Math.max(1, Number(e.target.value) || 1),
                      )}
                    className="ledger-input tabular-nums"
                  />
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="adj-start-ym"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                {adjType === "ADD_ONE_OFF" ? "Mês" : "A partir de"}
              </label>
              <input
                id="adj-start-ym"
                type="month"
                value={adjStartYm}
                onChange={(e) => setAdjStartYm(e.target.value)}
                className="ledger-input font-mono-ledger text-[13px]"
              />
            </div>

            {adjType !== "ADD_ONE_OFF" && adjType !== "ADD_COMMITMENT" && (
              <div>
                <label
                  htmlFor="adj-end-ym"
                  className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                >
                  Até o mês (opcional)
                </label>
                <input
                  id="adj-end-ym"
                  type="month"
                  value={adjEndYm}
                  onChange={(e) => setAdjEndYm(e.target.value)}
                  className="ledger-input font-mono-ledger text-[13px]"
                />
              </div>
            )}
          </div>
        </form>
      </Modal>

      {/* Modal Prévia e Efetivação Transacional (PD-08 — 2 etapas) */}
      <Modal
        open={Boolean(promotePreview)}
        onClose={() => setPromotePreview(null)}
        title="Efetivar simulação no planejamento oficial"
        subtitle={comparison?.simulation.name}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setPromotePreview(null)}
            >
              Voltar e revisar
            </Button>
            <Button
              variant="primary"
              loading={promoting}
              onClick={() => void handleConfirmPromote()}
            >
              Confirmar e aplicar ao oficial
            </Button>
          </>
        }
      >
        {promotePreview && (
          <div className="space-y-4">
            <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] flex items-start gap-2 text-[12px] text-[var(--semantic-warning)]">
              <AlertTriangle
                className="w-4 h-4 mt-0.5 shrink-0"
                aria-hidden="true"
              />
              <span>
                Revise abaixo o resumo das alterações que serão gravadas de
                forma atômica no planejamento oficial do perfil{" "}
                <strong>{activeContext.name}</strong>.
              </span>
            </div>

            {promotePreview.actions.length === 0 ? (
              <p className="text-[13px] text-[var(--text-secondary)]">
                Nenhuma hipótese pendente nesta simulação.
              </p>
            ) : (
              <ol className="space-y-2 list-decimal pl-5 text-[13px] text-[var(--text-primary)]">
                {promotePreview.actions.map((act) => (
                  <li key={act.adjustmentId}>{act.summary}</li>
                ))}
              </ol>
            )}
          </div>
        )}
      </Modal>

      {/* Modal Descartar Simulação */}
      <Modal
        open={discardOpen}
        onClose={() => setDiscardOpen(false)}
        title="Descartar simulação"
        subtitle={comparison?.simulation.name}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDiscardOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              onClick={() => void handleDiscardSimulation()}
            >
              Confirmar descarte
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-[var(--text-secondary)]">
          Esta ação remove apenas o rascunho simulado. Todas as recorrências,
          financiamentos e saldos do planejamento oficial permanecem 100%
          intactos.
        </p>
      </Modal>
    </div>
  );
}

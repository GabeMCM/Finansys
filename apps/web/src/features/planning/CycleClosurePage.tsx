import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Lock,
  Percent,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import type {
  AnnualBudgetItemDto,
  AnnualCycleReviewDto,
  BudgetItemKind,
  FinancialEntryDto,
} from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { useRouter } from "@/app/router.tsx";
import { ReasonActionModal, SettleEntryModal } from "@/features/ledger/EntryActionModals.tsx";
import { ledgerApi, planningApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  formatCivilDateBR,
  formatMinor,
} from "@/shared/money/moneyFormatters.ts";
import {
  ContextDot,
  EntryStatusBadge,
  ToneBadge,
} from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";
import { ContextRequiredNotice } from "./ContextRequiredNotice.tsx";
import {
  humanizeBudgetNature,
  humanizeBudgetReviewStatus,
  MONTH_SHORT_PT,
} from "./planningLabels.ts";

type ClosureStep = 1 | 2 | 3;

function BudgetItemReviewRow({
  item,
  nextYear,
  onSaveItem,
  onDeleteItem,
}: {
  item: AnnualBudgetItemDto;
  nextYear: number;
  onSaveItem: (
    itemId: string,
    payload: {
      reviewStatus: "ACCEPTED" | "ADJUSTED" | "EXCLUDED";
      confirmedMonthlyMinor: number[];
      adjustmentJustification?: string | null;
    },
  ) => Promise<void>;
  onDeleteItem: (itemId: string) => Promise<void>;
}) {
  const [expanded, setExpanded] = useState(
    item.accountNature === "NO_HISTORY" && item.reviewStatus === "PENDING_REVIEW",
  );
  const [monthlyValues, setMonthlyValues] = useState<number[]>(() =>
    Array.from(
      { length: 12 },
      (_, idx) =>
        item.months.find((m) => m.monthNumber === idx + 1)
          ?.confirmedAmountMinor ?? 0,
    )
  );
  const [justification, setJustification] = useState(
    item.adjustmentJustification ?? "",
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setMonthlyValues(
      Array.from(
        { length: 12 },
        (_, idx) =>
          item.months.find((m) => m.monthNumber === idx + 1)
            ?.confirmedAmountMinor ?? 0,
      ),
    );
    setJustification(item.adjustmentJustification ?? "");
  }, [item]);

  const suggestedMonths = useMemo(
    () =>
      Array.from(
        { length: 12 },
        (_, idx) =>
          item.months.find((m) => m.monthNumber === idx + 1)
            ?.suggestedAmountMinor ?? 0,
      ),
    [item.months],
  );

  const suggestedTotal = useMemo(
    () => suggestedMonths.reduce((s, v) => s + v, 0),
    [suggestedMonths],
  );
  const confirmedTotal = useMemo(
    () => monthlyValues.reduce((s, v) => s + v, 0),
    [monthlyValues],
  );

  const isCommitmentProtected = item.sourceType === "COMMITMENT_CARRYOVER";
  const isExcluded = item.reviewStatus === "EXCLUDED";

  async function handleAccept() {
    setSaving(true);
    try {
      const targetValues =
        item.accountNature === "NO_HISTORY" ? monthlyValues : suggestedMonths;
      await onSaveItem(item.id, {
        reviewStatus: "ACCEPTED",
        confirmedMonthlyMinor: targetValues,
        adjustmentJustification: null,
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveAdjustment() {
    setSaving(true);
    try {
      await onSaveItem(item.id, {
        reviewStatus: "ADJUSTED",
        confirmedMonthlyMinor: monthlyValues,
        adjustmentJustification: justification.trim() || null,
      });
      setExpanded(false);
    } finally {
      setSaving(false);
    }
  }

  async function handleExclude() {
    setSaving(true);
    try {
      await onSaveItem(item.id, {
        reviewStatus: "EXCLUDED",
        confirmedMonthlyMinor: Array(12).fill(0),
        adjustmentJustification:
          justification.trim() || "Excluído durante revisão anual",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className={`border rounded-[var(--radius-md)] overflow-hidden transition-colors ${
        isExcluded
          ? "bg-[var(--bg-surface-subtle)]/50 border-[var(--border-hairline)] opacity-75"
          : item.itemKind === "PLANNED_RESERVE"
          ? "bg-[var(--flow-neutral-bg)]/35 border-[var(--flow-neutral-border)]"
          : "bg-[var(--bg-surface)] border-[var(--border-hairline)]"
      }`}
    >
      <div className="p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
              className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[var(--text-primary)] hover:text-[var(--accent-link)] cursor-pointer text-left"
            >
              {expanded ? (
                <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>{item.label}</span>
            </button>

            <ToneBadge
              tone={
                item.itemKind === "INCOME"
                  ? "income"
                  : item.itemKind === "PLANNED_RESERVE"
                  ? "flow"
                  : "neutral"
              }
            >
              {item.itemKind === "INCOME"
                ? "Receita"
                : item.itemKind === "PLANNED_RESERVE"
                ? "Reserva (Informativo)"
                : "Despesa"}
            </ToneBadge>

            <ToneBadge tone="neutral">
              {humanizeBudgetNature(item.accountNature)}
            </ToneBadge>

            <ToneBadge
              tone={
                item.reviewStatus === "ACCEPTED" ||
                  item.reviewStatus === "MANUAL"
                  ? "income"
                  : item.reviewStatus === "ADJUSTED"
                  ? "accent"
                  : item.reviewStatus === "EXCLUDED"
                  ? "neutral"
                  : "warning"
              }
            >
              {humanizeBudgetReviewStatus(item.reviewStatus)}
            </ToneBadge>

            {item.amountMode === "PERCENTAGE_OF_REVENUE" && item.indexation && (
              <ToneBadge tone="accent">
                <Percent className="w-3 h-3" aria-hidden="true" />
                {item.indexation.formulaLabelPT}
              </ToneBadge>
            )}
          </div>

          {/* Explicação em português sempre visível (Cenário 05) */}
          <p className="text-[12px] text-[var(--text-secondary)] pl-5 leading-relaxed">
            {item.suggestionExplanation}
          </p>

          {item.amountMode === "PERCENTAGE_OF_REVENUE" &&
            item.reviewStatus === "ADJUSTED" && (
            <p className="text-[11px] text-[var(--text-muted)] pl-5">
              Ajuste manual ativo: valores confirmados manualmente são preservados mesmo que a projeção de receita seja alterada.
            </p>
          )}

          {item.adjustmentJustification && (
            <p className="text-[11px] text-[var(--accent-link)] pl-5">
              Justificativa: &ldquo;{item.adjustmentJustification}&rdquo;
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between lg:justify-end gap-4 pl-5 lg:pl-0">
          <div className="text-right tabular-nums">
            <div className="text-[11px] text-[var(--text-muted)]">
              Sugerido {nextYear}:{" "}
              {item.accountNature === "NO_HISTORY" && suggestedTotal === 0
                ? "Sem sugestão"
                : formatMinor(suggestedTotal, item.currencyCode)}
            </div>
            <div className="text-[14px] font-semibold text-[var(--text-primary)]">
              Confirmado: {formatMinor(confirmedTotal, item.currencyCode)}
              <span className="text-[11px] font-normal text-[var(--text-muted)]">
                /ano
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {!isExcluded &&
              !(
                item.accountNature === "NO_HISTORY" && confirmedTotal === 0
              ) && (
              <Button
                variant={
                  item.reviewStatus === "ACCEPTED" ? "subtle" : "secondary"
                }
                size="sm"
                disabled={saving}
                iconLeft={<Check className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => void handleAccept()}
              >
                Aceitar
              </Button>
            )}

            <Button
              variant="secondary"
              size="sm"
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? "Recolher meses" : "Ajustar meses"}
            </Button>

            {isCommitmentProtected ? (
              <span
                title="Gerenciado por Compromissos Limitados ativos. Use Quitação ou Renegociação para encerrar parcelas futuras."
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded-[var(--radius-xs)] bg-[var(--bg-surface-subtle)] text-[var(--text-muted)] border border-[var(--border-hairline)]"
              >
                <Lock className="w-3 h-3" aria-hidden="true" />
                Protegido
              </span>
            ) : item.sourceType === "MANUAL_BUDGET" ||
              item.sourceType === "PLANNED_RESERVE" ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => void onDeleteItem(item.id)}
                aria-label={`Remover projeção ${item.label}`}
                title="Remover item"
                className="p-1.5 rounded-[var(--radius-xs)] text-[var(--text-secondary)] hover:text-[var(--semantic-expense)] hover:bg-[var(--semantic-expense-bg)] cursor-pointer"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            ) : !isExcluded ? (
              <Button
                variant="ghost"
                size="sm"
                disabled={saving}
                onClick={() => void handleExclude()}
              >
                Excluir
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      {/* Edição granular dos 12 meses */}
      {expanded && (
        <div className="px-4 pb-4 pt-3 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]/60 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
              Distribuição mensal em {nextYear}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="subtle"
                size="sm"
                onClick={() =>
                  setMonthlyValues(Array(12).fill(monthlyValues[0] ?? 0))}
              >
                Repetir Jan nos 12 meses
              </Button>
              <Button
                variant="subtle"
                size="sm"
                onClick={() => setMonthlyValues(suggestedMonths)}
              >
                Restaurar sugestão
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
            {MONTH_SHORT_PT.map((mLabel, idx) => (
              <CurrencyInput
                key={mLabel}
                id={`closure-item-${item.id}-m-${idx + 1}`}
                label={`${mLabel}/${nextYear}`}
                allowZero
                currencyCode={item.currencyCode}
                valueMinor={monthlyValues[idx]}
                onChangeMinor={(val) =>
                  setMonthlyValues((prev) => {
                    const next = [...prev];
                    next[idx] = val ?? 0;
                    return next;
                  })}
              />
            ))}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="flex-1">
              <label
                htmlFor={`closure-just-${item.id}`}
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                Justificativa do ajuste (opcional — recomendada ao alterar a
                sugestão)
              </label>
              <input
                id={`closure-just-${item.id}`}
                type="text"
                value={justification}
                onChange={(e) => setJustification(e.target.value)}
                placeholder="Ex.: Previsão de reajuste tarifário ou nova meta"
                className="ledger-input h-9 text-[13px]"
              />
            </div>

            <Button
              variant="primary"
              loading={saving}
              onClick={() => void handleSaveAdjustment()}
            >
              Salvar ajuste em {nextYear}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function CycleClosurePage({ year }: { year: number }) {
  const { hasPermission } = useAuth();
  const {
    activeContext,
    activeContextAccounts,
    activeContextCategories,
    dataRevision,
    notifyDataChanged,
    refreshWorkspace,
  } = useFinanceWorkspace();
  const { pushToast } = useToast();
  const { navigate } = useRouter();

  const [step, setStep] = useState<ClosureStep>(1);
  const [review, setReview] = useState<AnnualCycleReviewDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmingClose, setConfirmingClose] = useState(false);
  const [acceptingAll, setAcceptingAll] = useState(false);

  // Modais de pendências (Passo 1)
  const [settleTarget, setSettleTarget] = useState<FinancialEntryDto | null>(
    null,
  );
  const [cancelTarget, setCancelTarget] = useState<FinancialEntryDto | null>(
    null,
  );

  // Modal Adicionar projeção ou reserva manual (Passo 2)
  const [manualOpen, setManualOpen] = useState(false);
  const [manualKind, setManualKind] = useState<BudgetItemKind>("EXPENSE");
  const [manualLabel, setManualLabel] = useState("");
  const [manualCategoryId, setManualCategoryId] = useState("");
  const [manualMonthlyMinor, setManualMonthlyMinor] = useState<number | null>(
    null,
  );
  const [manualSingleMonth, setManualSingleMonth] = useState<number>(0); // 0 = todos os 12 meses, 1..12 = mês específico
  const [manualJustification, setManualJustification] = useState("");
  const [savingManual, setSavingManual] = useState(false);

  const canClose = activeContext
    ? hasPermission(activeContext.id, "cycle:close")
    : false;
  const canSettle = activeContext
    ? hasPermission(activeContext.id, "entry:settle")
    : false;
  const canCancel = activeContext
    ? hasPermission(activeContext.id, "entry:cancel")
    : false;

  const initOrLoadReview = useCallback(
    async (forcePrepare = false) => {
      if (!activeContext || !Number.isInteger(year)) return;
      setLoading(true);
      setErrorMsg(null);
      try {
        if (forcePrepare) {
          const { data } = await planningApi.prepareClosure(
            activeContext.id,
            year,
            { includeReserveSuggestions: true },
          );
          setReview(data);
        } else {
          try {
            const { data } = await planningApi.getClosureReview(
              activeContext.id,
              year,
            );
            setReview(data);
          } catch {
            if (!canClose) {
              throw new Error(
                "Você não possui permissão para iniciar o fechamento deste ciclo.",
              );
            }
            const { data } = await planningApi.prepareClosure(
              activeContext.id,
              year,
              { includeReserveSuggestions: true },
            );
            setReview(data);
          }
        }
      } catch (err) {
        const msg = err instanceof Error && !("fieldErrors" in err)
          ? err.message
          : humanizeUnknownError(err).message;
        setErrorMsg(msg);
      } finally {
        setLoading(false);
      }
    },
    [activeContext, year, canClose],
  );

  useEffect(() => {
    void initOrLoadReview(false);
  }, [initOrLoadReview, dataRevision]);

  const manualCategories = useMemo(() => {
    if (manualKind === "PLANNED_RESERVE") return [];
    return activeContextCategories.filter(
      (c) => c.isActive && !c.parentId && c.nature === manualKind,
    );
  }, [activeContextCategories, manualKind]);

  useEffect(() => {
    if (manualKind === "PLANNED_RESERVE") {
      setManualCategoryId("");
      return;
    }
    if (!manualCategories.some((c) => c.id === manualCategoryId)) {
      setManualCategoryId(manualCategories[0]?.id ?? "");
    }
  }, [manualKind, manualCategories, manualCategoryId]);

  async function handleAcceptAll() {
    if (!activeContext) return;
    setAcceptingAll(true);
    try {
      const { data } = await planningApi.acceptAllBudgetItems(
        activeContext.id,
        year,
      );
      pushToast({
        tone: "success",
        message: `${data.acceptedCount} sugestão(ões) pendente(s) aceita(s) em lote.`,
      });
      notifyDataChanged();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setAcceptingAll(false);
    }
  }

  async function handleSaveItem(
    itemId: string,
    payload: {
      reviewStatus: "ACCEPTED" | "ADJUSTED" | "EXCLUDED";
      confirmedMonthlyMinor: number[];
      adjustmentJustification?: string | null;
    },
  ) {
    if (!activeContext) return;
    try {
      await planningApi.updateBudgetItem(activeContext.id, year, itemId, payload);
      pushToast({
        tone: "success",
        message: "Item orçamentário salvo no rascunho do próximo ciclo.",
      });
      notifyDataChanged();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    }
  }

  async function handleDeleteItem(itemId: string) {
    if (!activeContext) return;
    try {
      await planningApi.deleteBudgetItem(activeContext.id, year, itemId);
      pushToast({
        tone: "info",
        message: "Projeção removida da revisão do próximo ciclo.",
      });
      notifyDataChanged();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    }
  }

  async function handleCreateManualItem(e: FormEvent) {
    e.preventDefault();
    if (!activeContext) return;
    if (!manualLabel.trim()) {
      pushToast({
        tone: "error",
        message: "Informe o nome da projeção ou reserva planejada.",
      });
      return;
    }
    if (manualMonthlyMinor === null || manualMonthlyMinor < 0) {
      pushToast({
        tone: "error",
        message: "Informe um valor válido.",
      });
      return;
    }

    const monthlyArray = Array.from({ length: 12 }, (_, idx) =>
      manualSingleMonth === 0 || manualSingleMonth === idx + 1
        ? manualMonthlyMinor
        : 0
    );

    setSavingManual(true);
    try {
      await planningApi.createManualBudgetItem(activeContext.id, year, {
        itemKind: manualKind,
        label: manualLabel.trim(),
        categoryId: manualCategoryId || null,
        subcategoryId: null,
        currencyCode: activeContext.defaultCurrencyCode,
        confirmedMonthlyMinor: monthlyArray,
        adjustmentJustification: manualJustification.trim() || null,
      });
      pushToast({
        tone: "success",
        message: `"${manualLabel.trim()}" adicionada ao orçamento de ${year + 1}.`,
      });
      setManualOpen(false);
      setManualLabel("");
      setManualMonthlyMinor(null);
      setManualJustification("");
      notifyDataChanged();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setSavingManual(false);
    }
  }

  async function handleConfirmClose() {
    if (!activeContext) return;
    setConfirmingClose(true);
    try {
      const { data } = await planningApi.confirmCloseCycle(
        activeContext.id,
        year,
        { openObligationsPolicy: "KEEP_OPEN" },
      );
      pushToast({
        tone: "success",
        title: `Ano ${year} encerrado e ${data.activeNextCycle.year} ativado`,
        message: `${data.generatedEntriesCount} ocorrência(s) recorrente(s) geradas e ${data.linkedCommitmentsCount} financiamento(s) transportados.`,
      });
      await refreshWorkspace();
      notifyDataChanged();
      navigate("/planning/cycles");
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setConfirmingClose(false);
    }
  }

  if (!activeContext) {
    return <ContextRequiredNotice featureLabel="conduzir fechamento anual" />;
  }

  const currency = activeContext.defaultCurrencyCode;
  const nextYear = year + 1;

  return (
    <div className="space-y-4">
      {/* Cabeçalho & Stepper */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={() => navigate("/planning/cycles")}
            className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent-link)] hover:underline cursor-pointer mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Voltar para Planejamento Anual
          </button>
          <div className="flex items-center gap-2">
            <ContextDot contextType={activeContext.contextType} />
            <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Fechamento de {year} → Abertura de {nextYear}
            </h1>
          </div>
          <p className="text-[12px] text-[var(--text-secondary)]">
            Rascunho salvo automaticamente · O ano {year} permanece{" "}
            <strong>Ativo</strong> até a confirmação final na Etapa 3.
          </p>
        </div>

        {canClose && (
          <Button
            variant="secondary"
            size="sm"
            iconLeft={<RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />}
            onClick={() => void initOrLoadReview(true)}
          >
            Atualizar sugestões de {year}
          </Button>
        )}
      </div>

      {/* Stepper Editorial */}
      <nav
        aria-label="Etapas do fechamento anual"
        className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-hairline)]"
      >
        {(
          [
            {
              num: 1 as ClosureStep,
              title: `1. Pendências de ${year}`,
              desc: "Pagar, receber, cancelar ou manter em aberto",
            },
            {
              num: 2 as ClosureStep,
              title: `2. Planejamento ${nextYear}`,
              desc: "Revisar sugestões explicáveis de como estimar",
            },
            {
              num: 3 as ClosureStep,
              title: "3. Confirmação Solene",
              desc: `Encerrar ${year} e ativar ${nextYear}`,
            },
          ] as const
        ).map((s) => (
          <button
            key={s.num}
            type="button"
            onClick={() => setStep(s.num)}
            className={`p-3.5 text-left cursor-pointer transition-colors ${
              step === s.num
                ? "bg-[var(--accent-primary-subtle)]/50 border-b-2 sm:border-b-0 sm:border-t-2 border-[var(--accent-primary)]"
                : "hover:bg-[var(--bg-surface-subtle)]"
            }`}
          >
            <div
              className={`text-[13px] font-semibold ${
                step === s.num
                  ? "text-[var(--accent-link)]"
                  : "text-[var(--text-primary)]"
              }`}
            >
              {s.title}
            </div>
            <div className="text-[11px] text-[var(--text-secondary)]">
              {s.desc}
            </div>
          </button>
        ))}
      </nav>

      {errorMsg ? (
        <div className="p-4 rounded-[var(--radius-md)] bg-[var(--semantic-expense-bg)] border border-[var(--semantic-expense-border)] text-[13px] text-[var(--semantic-expense)]">
          {errorMsg}
        </div>
      ) : loading || !review ? (
        <div className="p-8 text-center text-[13px] text-[var(--text-muted)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)]">
          Analisando histórico realizado e preparando sugestões para {nextYear}...
        </div>
      ) : step === 1 ? (
        /* PASSO 1: Pendências em aberto no ciclo */
        <div className="space-y-4">
          <div className="p-3.5 rounded-[var(--radius-md)] bg-[var(--flow-neutral-bg)] border border-[var(--flow-neutral-border)] text-[13px] text-[var(--flow-neutral)]">
            <strong>Contas em aberto não impedem o encerramento.</strong>{" "}
            Contas mantidas em aberto preservam o mês de referência original de{" "}
            {year} e poderão ser pagas ou recebidas normalmente no caixa em{" "}
            {nextYear}.
          </div>

          {review.openObligations.length === 0 ? (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)]">
              <EmptyState
                icon={
                  <CheckCircle2
                    className="w-5 h-5 text-[var(--semantic-income)]"
                    aria-hidden="true"
                  />
                }
                title={`Nenhuma pendência em aberto em ${year}`}
                description={`Todas as contas de ${year} já estão pagas, recebidas ou encerradas. Você pode avançar para revisar o planejamento de ${nextYear}.`}
                action={
                  <Button
                    variant="primary"
                    iconRight={
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    }
                    onClick={() => setStep(2)}
                  >
                    Revisar sugestões de {nextYear}
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden divide-y divide-[var(--border-hairline)]">
              {review.openObligations.map((ob) => (
                <div
                  key={ob.id}
                  className="p-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-[13px] text-[var(--text-primary)]">
                        {ob.description}
                      </span>
                      <EntryStatusBadge
                        status={ob.effectiveStatus}
                        plannedMinor={ob.plannedAmountMinor}
                        settledMinor={ob.settledAmountMinor}
                      />
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      Vencimento {formatCivilDateBR(ob.dueDate)} · Padrão: manter
                      em aberto no mês de referência {year}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-semibold tabular-nums text-[var(--text-primary)] mr-2">
                      {formatMinor(ob.remainingAmountMinor, ob.currencyCode)}
                    </span>
                    {canSettle && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setSettleTarget(ob)}
                      >
                        {ob.entryKind === "INCOME" ? "Receber agora" : "Pagar agora"}
                      </Button>
                    )}
                    {canCancel && ob.settledAmountMinor === 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setCancelTarget(ob)}
                      >
                        Cancelar
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div
            data-sticky-action-bar="true"
            data-no-print="true"
            className="sticky bottom-14 lg:bottom-0 z-[20] bg-[var(--bg-surface)] border border-[var(--border-hairline)] border-t border-t-[var(--border-strong)] rounded-[var(--radius-md)] shadow-[var(--shadow-sticky-bar)] px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3"
          >
            <span className="text-[12px] text-[var(--text-secondary)] tabular-nums">
              {review.openObligations.length === 0
                ? "Nenhuma pendência em aberto"
                : `${review.openObligations.length} pendência(s) em aberto`}
            </span>
            <Button
              variant="primary"
              iconRight={<ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />}
              onClick={() => setStep(2)}
              className="ml-auto max-sm:whitespace-normal max-sm:text-center max-sm:h-auto max-sm:min-h-9 max-sm:py-1.5 max-w-full"
            >
              Avançar para Planejamento de {nextYear}
            </Button>
          </div>
        </div>
      ) : step === 2 ? (
        /* PASSO 2: Revisão Interativa das Sugestões Explicáveis */
        <div className="space-y-4">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap gap-6 text-[13px]">
              <div>
                <span className="block text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
                  Receitas {nextYear}
                </span>
                <strong className="tabular-nums text-[var(--semantic-income)]">
                  +{formatMinor(review.summary.projectedIncomeMinor, currency)}
                </strong>
              </div>
              <div>
                <span className="block text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
                  Despesas {nextYear}
                </span>
                <strong className="tabular-nums text-[var(--text-primary)]">
                  −{formatMinor(review.summary.projectedExpenseMinor, currency)}
                </strong>
              </div>
              <div>
                <span className="block text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
                  Reservas (Info.)
                </span>
                <strong className="tabular-nums text-[var(--flow-neutral)]">
                  {formatMinor(review.summary.plannedReservesMinor, currency)}
                </strong>
              </div>
              <div>
                <span className="block text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
                  Resultado Projetado
                </span>
                <strong
                  className={`tabular-nums ${
                    review.summary.projectedAnnualResultMinor >= 0
                      ? "text-[var(--semantic-income)]"
                      : "text-[var(--semantic-expense)]"
                  }`}
                >
                  {formatMinor(
                    review.summary.projectedAnnualResultMinor,
                    currency,
                    { signed: true },
                  )}
                </strong>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                loading={acceptingAll}
                onClick={() => void handleAcceptAll()}
              >
                Aceitar sugestões definidas em lote
              </Button>
              <Button
                variant="primary"
                size="sm"
                iconLeft={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => setManualOpen(true)}
              >
                Nova projeção / reserva
              </Button>
            </div>
          </div>

          {review.items.some((i) => i.amountMode === "PERCENTAGE_OF_REVENUE") && (
            <div className="p-3 rounded-[var(--radius-md)] bg-[var(--accent-primary-subtle)]/55 border border-[var(--border-hairline)] flex items-center gap-2 text-[12px] text-[var(--text-primary)]">
              <Percent
                className="w-4 h-4 text-[var(--accent-link)] shrink-0"
                aria-hidden="true"
              />
              <span>
                Despesas com regra percentual sobre receita recalculam sua sugestão automaticamente sempre que você altera a projeção da receita base nesta revisão (itens ajustados manualmente permanecem preservados).
              </span>
            </div>
          )}

          <div className="space-y-2.5">
            {review.items.map((item) => (
              <BudgetItemReviewRow
                key={item.id}
                item={item}
                nextYear={nextYear}
                onSaveItem={handleSaveItem}
                onDeleteItem={handleDeleteItem}
              />
            ))}
          </div>

          <div
            data-sticky-action-bar="true"
            data-no-print="true"
            className="sticky bottom-14 lg:bottom-0 z-[20] bg-[var(--bg-surface)] border border-[var(--border-hairline)] border-t border-t-[var(--border-strong)] rounded-[var(--radius-md)] shadow-[var(--shadow-sticky-bar)] px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3"
          >
            <div className="hidden sm:flex items-center gap-2 text-[12px] text-[var(--text-secondary)]">
              <span>Resultado projetado:</span>
              <strong
                className={`tabular-nums ${
                  review.summary.projectedAnnualResultMinor >= 0
                    ? "text-[var(--semantic-income)]"
                    : "text-[var(--semantic-expense)]"
                }`}
              >
                {formatMinor(
                  review.summary.projectedAnnualResultMinor,
                  currency,
                  { signed: true },
                )}
              </strong>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 ml-auto">
              <Button variant="secondary" onClick={() => setStep(1)}>
                Voltar às pendências
              </Button>
              <Button
                variant="primary"
                iconRight={<ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />}
                onClick={() => setStep(3)}
                className="max-sm:whitespace-normal max-sm:text-center max-sm:h-auto max-sm:min-h-9 max-sm:py-1.5 max-w-full"
              >
                Revisar e confirmar fechamento
              </Button>
            </div>
          </div>
        </div>
      ) : (
        /* PASSO 3: Confirmação Solene e Atômica */
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                  Encerramento de {year}
                </h2>
                <ToneBadge tone="neutral">
                  <Lock className="w-3 h-3" aria-hidden="true" />
                  Passará para Fechado
                </ToneBadge>
              </div>
              <p className="text-[12px] text-[var(--text-secondary)]">
                Será gravado um retrato histórico imutável do fechamento de{" "}
                {year}, preservando todos os pagamentos e recebimentos,
                planejamentos e taxas cambiais históricas.
              </p>
              <div className="pt-2 border-t border-[var(--border-hairline)] text-[13px] space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    Pendências mantidas em aberto:
                  </span>
                  <strong className="tabular-nums text-[var(--text-primary)]">
                    {review.openObligations.length}
                  </strong>
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  Estas contas continuarão disponíveis para pagamento ou
                  recebimento normal em {nextYear}, mantendo o mês de referência
                  em {year}.
                </div>
              </div>
            </div>

            <div className="bg-[var(--bg-surface)] border border-[var(--accent-primary)]/40 rounded-[var(--radius-md)] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                  Abertura Oficial de {nextYear}
                </h2>
                <ToneBadge tone="income">Passará para Ativo</ToneBadge>
              </div>
              <div className="space-y-1.5 text-[13px]">
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    Receitas Orçadas:
                  </span>
                  <strong className="tabular-nums text-[var(--semantic-income)]">
                    +{formatMinor(review.summary.projectedIncomeMinor, currency)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">
                    Despesas Orçadas:
                  </span>
                  <strong className="tabular-nums text-[var(--text-primary)]">
                    −
                    {formatMinor(review.summary.projectedExpenseMinor, currency)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--flow-neutral)]">
                    Reservas Planejadas (Informativas):
                  </span>
                  <strong className="tabular-nums text-[var(--flow-neutral)]">
                    {formatMinor(review.summary.plannedReservesMinor, currency)}
                  </strong>
                </div>
                <div className="pt-2 border-t border-[var(--border-hairline)] flex justify-between font-semibold">
                  <span>Resultado Anual Projetado:</span>
                  <span
                    className={`tabular-nums ${
                      review.summary.projectedAnnualResultMinor >= 0
                        ? "text-[var(--semantic-income)]"
                        : "text-[var(--semantic-expense)]"
                    }`}
                  >
                    {formatMinor(
                      review.summary.projectedAnnualResultMinor,
                      currency,
                      { signed: true },
                    )}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-[var(--radius-md)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] text-[13px] text-[var(--semantic-warning)]">
            <strong>Confirmação definitiva:</strong> Ao confirmar abaixo, o
            ano {year} será encerrado e o planejamento de {nextYear} será ativado
            imediatamente com geração das contas previstas.
          </div>

          <div
            data-sticky-action-bar="true"
            data-no-print="true"
            className="sticky bottom-14 lg:bottom-0 z-[20] bg-[var(--bg-surface)] border border-[var(--border-hairline)] border-t-2 border-t-[var(--semantic-warning-accent)] rounded-[var(--radius-md)] shadow-[var(--shadow-sticky-bar)] px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3"
          >
            <span className="text-[12px] font-medium text-[var(--semantic-warning)]">
              Encerra {year} e ativa {nextYear}
            </span>
            <div className="flex flex-wrap items-center justify-end gap-2 ml-auto">
              <Button variant="secondary" onClick={() => setStep(2)}>
                Voltar para revisão
              </Button>
              <Button
                variant="primary"
                loading={confirmingClose}
                onClick={() => void handleConfirmClose()}
                className="max-sm:whitespace-normal max-sm:text-center max-sm:h-auto max-sm:min-h-9 max-sm:py-1.5 max-w-full"
              >
                Confirmar fechamento de {year} e ativar {nextYear}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modais auxiliares Passo 1 & Passo 2 */}
      <SettleEntryModal
        entry={settleTarget}
        accounts={activeContextAccounts}
        contextTimezone={activeContext.timezone}
        onClose={() => setSettleTarget(null)}
        onSuccess={() => {
          void refreshWorkspace();
          notifyDataChanged();
        }}
      />

      <ReasonActionModal
        open={Boolean(cancelTarget)}
        title="Cancelar obrigação antes do fechamento"
        subtitle={cancelTarget?.description ?? ""}
        confirmLabel="Confirmar cancelamento"
        placeholder="Ex.: Serviço cancelado antes do encerramento do ano"
        danger
        onClose={() => setCancelTarget(null)}
        onConfirm={async (reason) => {
          if (!cancelTarget) return;
          await ledgerApi.cancelEntry(cancelTarget.id, { reason });
          pushToast({
            tone: "info",
            message: "Obrigação cancelada antes do fechamento.",
          });
          notifyDataChanged();
        }}
      />

      <Modal
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        title={`Adicionar projeção ou reserva para ${nextYear}`}
        subtitle={activeContext.name}
        footer={
          <>
            <Button variant="secondary" onClick={() => setManualOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={savingManual}
              onClick={(e) => void handleCreateManualItem(e)}
            >
              Adicionar ao orçamento de {nextYear}
            </Button>
          </>
        }
      >
        <form
          onSubmit={(e) => void handleCreateManualItem(e)}
          className="space-y-4"
        >
          <div className="grid grid-cols-3 gap-1 p-1 bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] rounded-[var(--radius-sm)]">
            {(
              [
                { id: "EXPENSE", label: "Despesa" },
                { id: "INCOME", label: "Receita" },
                { id: "PLANNED_RESERVE", label: "Reserva (Info.)" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setManualKind(opt.id)}
                className={`py-1.5 text-[12px] font-medium rounded-[4px] cursor-pointer ${
                  manualKind === opt.id
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div>
            <label
              htmlFor="man-label"
              className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
            >
              Descrição <span className="text-[var(--semantic-expense)]">*</span>
            </label>
            <input
              id="man-label"
              type="text"
              value={manualLabel}
              onChange={(e) => setManualLabel(e.target.value)}
              placeholder={
                manualKind === "PLANNED_RESERVE"
                  ? "Ex.: Reserva mensal para IPTU / Viagem"
                  : "Ex.: Academia, Consultoria prevista"
              }
              className="ledger-input"
            />
          </div>

          {manualKind !== "PLANNED_RESERVE" && (
            <div>
              <label
                htmlFor="man-cat"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Categoria
              </label>
              <select
                id="man-cat"
                value={manualCategoryId}
                onChange={(e) => setManualCategoryId(e.target.value)}
                className="ledger-input text-[13px]"
              >
                {manualCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <CurrencyInput
              id="man-amt"
              label="Valor"
              required
              allowZero
              currencyCode={currency}
              valueMinor={manualMonthlyMinor}
              onChangeMinor={setManualMonthlyMinor}
            />

            <div>
              <label
                htmlFor="man-freq"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Aplicação em {nextYear}
              </label>
              <select
                id="man-freq"
                value={manualSingleMonth}
                onChange={(e) => setManualSingleMonth(Number(e.target.value))}
                className="ledger-input text-[13px]"
              >
                <option value={0}>Valor mensal nos 12 meses</option>
                {MONTH_SHORT_PT.map((m, i) => (
                  <option key={m} value={i + 1}>
                    Somente em {m}/{nextYear}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="man-just"
              className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
            >
              Observação / Justificativa (opcional)
            </label>
            <input
              id="man-just"
              type="text"
              value={manualJustification}
              onChange={(e) => setManualJustification(e.target.value)}
              className="ledger-input text-[13px]"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}

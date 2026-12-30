import { useRestoreEntry } from "@/features/ledger/useRestoreEntry.tsx";
import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarCheck,
  Check,
  EyeOff,
  PauseCircle,
  Percent,
  PlayCircle,
  Plus,
  RefreshCw,
  Repeat,
  RotateCcw,
  Search,
  StopCircle,
  Trash2,
} from "lucide-react";
import type {
  AccountNature,
  FinancialEntryDto,
  PendingDeviationDto,
  RecurrenceDetailDto,
  RecurrenceEntryKind,
  RecurrenceRuleDto,
  RecurrenceStatus,
} from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { planningApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  formatBpsPercent,
  formatCivilDateBR,
  formatMinor,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import {
  ContextDot,
  EntryStatusBadge,
  RecurrenceTagBadge,
  ToneBadge,
} from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { DataLedgerTable, type LedgerColumn } from "@/shared/ui/DataLedgerTable.tsx";
import { Drawer } from "@/shared/ui/Drawer.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { formatRecurrenceDisplayHeader } from "@/shared/ui/entryDisplayLabel.ts";
import { Modal } from "@/shared/ui/Modal.tsx";
import { SafeDeleteConfirmModal } from "@/shared/ui/SafeDeleteConfirmModal.tsx";
import {
  IgnoreEntryModal,
  isEntryIgnorable,
} from "@/features/ledger/EntryActionModals.tsx";
import { ContextRequiredNotice } from "./ContextRequiredNotice.tsx";
import { OccurrenceScopeEditModal } from "./OccurrenceScopeEditModal.tsx";
import {
  ACCOUNT_NATURE_OPTIONS,
  humanizeBudgetNature,
  humanizeFrequencyLabel,
  humanizeRecurrenceKind,
  humanizeWeekendPolicy,
} from "./planningLabels.ts";
import { RecurrenceRuleDrawer } from "./RecurrenceRuleDrawer.tsx";

function DeviationReviewModal({
  rule,
  ruleDisplayTitle,
  deviation,
  onClose,
  onSuccess,
}: {
  rule: RecurrenceRuleDto | null;
  ruleDisplayTitle?: string;
  deviation: PendingDeviationDto | null;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const { pushToast } = useToast();
  const [newAmountMinor, setNewAmountMinor] = useState<number | null>(null);
  const [effectiveFromDate, setEffectiveFromDate] = useState("");
  const [overwriteOverrides, setOverwriteOverrides] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!rule || !deviation) return;
    setNewAmountMinor(deviation.suggestedAmountMinor);
    setEffectiveFromDate(deviation.effectiveFromDate ?? todayCivilDate());
    setOverwriteOverrides(false);
    setErrorMsg(null);
  }, [rule, deviation]);

  if (!rule || !deviation) return null;

  async function handleApply(e: FormEvent) {
    e.preventDefault();
    if (!rule) return;
    if (!newAmountMinor || newAmountMinor <= 0) {
      setErrorMsg("Informe um novo valor padrão maior que zero.");
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const { data } = await planningApi.applyDeviationSuggestion(rule.id, {
        newAmountMinor,
        effectiveFromDate: effectiveFromDate || undefined,
        overwriteFutureManualOverrides: overwriteOverrides,
      });
      const preserved = data.skippedManualOverridesCount > 0
        ? ` ${data.skippedManualOverridesCount} ajuste(s) manual(is) futuro(s) preservados.`
        : "";
      pushToast({
        tone: "success",
        title: "Valor padrão atualizado",
        message: `${data.updatedCount} ocorrência(s) futura(s) em aberto atualizadas para ${
          formatMinor(newAmountMinor, rule.currencyCode)
        }.${preserved}`,
      });
      onSuccess();
      onClose();
    } catch (err) {
      setErrorMsg(humanizeUnknownError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDismiss() {
    if (!rule) return;
    setSubmitting(true);
    try {
      await planningApi.dismissDeviation(rule.id, {
        dismissUntilDate: todayCivilDate(),
      });
      pushToast({
        tone: "info",
        message:
          "Aviso silenciado por enquanto. O valor padrão da regra permaneceu inalterado.",
      });
      onSuccess();
      onClose();
    } catch (err) {
      setErrorMsg(humanizeUnknownError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={Boolean(rule && deviation)}
      onClose={onClose}
      title="Revisar desvio recorrente detectado"
      subtitle={ruleDisplayTitle ?? rule.description}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <Button
            variant="ghost"
            disabled={submitting}
            onClick={() => void handleDismiss()}
          >
            Manter padrão e silenciar
          </Button>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={submitting}
              onClick={(e) => void handleApply(e)}
            >
              Atualizar futuras
            </Button>
          </div>
        </div>
      }
    >
      <form onSubmit={(e) => void handleApply(e)} className="space-y-4">
        <div className="p-3.5 rounded-[var(--radius-md)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] text-[13px] text-[var(--semantic-warning)] space-y-1.5">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              Variação de {formatBpsPercent(deviation.deviationPercentBps)} em{" "}
              {deviation.sampleCount} pagamentos/recebimentos consecutivos
            </span>
          </div>
          <p className="text-[12px] leading-relaxed">{deviation.explanation}</p>
        </div>

        <div className="grid grid-cols-2 gap-3 p-3 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[12px]">
          <div>
            <span className="block text-[var(--text-muted)]">
              Padrão atual da regra
            </span>
            <strong className="tabular-nums text-[var(--text-primary)]">
              {formatMinor(deviation.ruleDefaultAmountMinor, rule.currencyCode)}
            </strong>
          </div>
          <div>
            <span className="block text-[var(--text-muted)]">
              Média recente ({deviation.sampleCount} últimas)
            </span>
            <strong className="tabular-nums text-[var(--text-primary)]">
              {formatMinor(deviation.recentAverageMinor, rule.currencyCode)}
            </strong>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <CurrencyInput
            id="dev-new-amt"
            label="Novo valor padrão futuro"
            required
            currencyCode={rule.currencyCode}
            valueMinor={newAmountMinor}
            onChangeMinor={setNewAmountMinor}
          />
          <div>
            <label
              htmlFor="dev-eff-date"
              className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
            >
              Aplicar a partir de
            </label>
            <input
              id="dev-eff-date"
              type="date"
              value={effectiveFromDate}
              onChange={(e) => setEffectiveFromDate(e.target.value)}
              className="ledger-input font-mono-ledger text-[13px]"
            />
          </div>
        </div>

        <label className="flex items-start gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer">
          <input
            type="checkbox"
            checked={overwriteOverrides}
            onChange={(e) => setOverwriteOverrides(e.target.checked)}
            className="mt-0.5 accent-[var(--accent-primary)]"
          />
          <span>
            Aplicar também sobre ocorrências futuras já personalizadas
            manualmente (desmarcado por padrão).
          </span>
        </label>

        <p className="text-[11px] text-[var(--text-muted)]">
          Os lançamentos já pagos ou recebidos anteriormente permanecem
          integralmente preservados.
        </p>

        {errorMsg && (
          <div
            role="alert"
            className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] text-[13px] text-[var(--semantic-expense)]"
          >
            {errorMsg}
          </div>
        )}
      </form>
    </Modal>
  );
}

export function RecurrencesPage() {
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
  const { restoreEntry, restoreDialog } = useRestoreEntry();

  const [rules, setRules] = useState<RecurrenceRuleDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<RecurrenceStatus | "">("");
  const [kindFilter, setKindFilter] = useState<RecurrenceEntryKind | "">("");
  const [natureFilter, setNatureFilter] = useState<AccountNature | "">("");
  const [searchText, setSearchText] = useState("");

  // Drawers & Modals
  const [ruleDrawerOpen, setRuleDrawerOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<RecurrenceRuleDto | null>(null);
  const [detailRuleId, setDetailRuleId] = useState<string | null>(null);
  const [ruleDetail, setRuleDetail] = useState<RecurrenceDetailDto | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [editingOccurrence, setEditingOccurrence] =
    useState<FinancialEntryDto | null>(null);
  const [ignoreOccurrenceTarget, setIgnoreOccurrenceTarget] =
    useState<FinancialEntryDto | null>(null);
  const [deviationTarget, setDeviationTarget] =
    useState<RecurrenceRuleDto | null>(null);

  // Lifecycle modals (Pause / End)
  const [pauseTarget, setPauseTarget] = useState<RecurrenceRuleDto | null>(null);
  const [cancelFutureOnPause, setCancelFutureOnPause] = useState(false);
  const [endTarget, setEndTarget] = useState<RecurrenceRuleDto | null>(null);
  const [endDateInput, setEndDateInput] = useState(todayCivilDate());
  const [cancelAfterEndDate, setCancelAfterEndDate] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<RecurrenceRuleDto | null>(null);
  const [lifecycleBusy, setLifecycleBusy] = useState(false);
  const [reconciling, setReconciling] = useState(false);

  const multipleSubcategoryIdSet = useMemo(
    () =>
      new Set(
        activeContextCategories
          .filter((c) => c.allowMultipleMonthlyEntries)
          .map((c) => c.id),
      ),
    [activeContextCategories],
  );

  const canManage = activeContext
    ? hasPermission(activeContext.id, "recurrence:manage")
    : false;
  const canIgnore = activeContext
    ? hasPermission(activeContext.id, "entry:ignore")
    : false;
  const canOverrideClosed = activeContext
    ? hasPermission(activeContext.id, "cycle:override_closed")
    : false;

  const loadRules = useCallback(async () => {
    if (!activeContext) return;
    setLoading(true);
    try {
      const { data } = await planningApi.listRecurrences(activeContext.id, {
        status: statusFilter || undefined,
        entryKind: kindFilter || undefined,
      });
      setRules(data);
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setLoading(false);
    }
  }, [activeContext, statusFilter, kindFilter, pushToast]);

  const loadDetail = useCallback(async (ruleId: string) => {
    setLoadingDetail(true);
    try {
      const { data } = await planningApi.getRecurrenceDetail(ruleId);
      setRuleDetail(data);
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setLoadingDetail(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadRules();
  }, [loadRules, dataRevision]);

  useEffect(() => {
    if (detailRuleId) {
      void loadDetail(detailRuleId);
    } else {
      setRuleDetail(null);
    }
  }, [detailRuleId, loadDetail, dataRevision]);

  const filteredRules = useMemo(() => {
    const needle = searchText.trim().toLowerCase();
    return rules.filter((r) => {
      if (natureFilter && r.accountNature !== natureFilter) return false;
      if (needle) {
        const header = formatRecurrenceDisplayHeader(r, activeContextCategories);
        const matches =
          r.description.toLowerCase().includes(needle) ||
          header.title.toLowerCase().includes(needle) ||
          header.categoryLabel.toLowerCase().includes(needle);
        if (!matches) return false;
      }
      return true;
    });
  }, [rules, natureFilter, searchText, activeContextCategories]);

  function resolveRuleTitle(rule: RecurrenceRuleDto): string {
    return formatRecurrenceDisplayHeader(rule, activeContextCategories).title;
  }

  const rulesWithDeviations = useMemo(
    () => rules.filter((r) => Boolean(r.pendingDeviation)),
    [rules],
  );

  function resolveCategoryLabel(catId: string | null): string {
    if (!catId) return "Sem categoria";
    return (
      activeContextCategories.find((c) => c.id === catId)?.name ?? "Categoria"
    );
  }

  async function handlePromoteWindow() {
    if (!activeContext) return;
    try {
      const { data } = await planningApi.promoteOperationalWindow(
        activeContext.id,
      );
      pushToast({
        tone: "info",
        title: "Janela operacional atualizada",
        message: data.promotedCount > 0
          ? `${data.promotedCount} ocorrência(s) prevista(s) promovida(s) para Pendente até ${
            formatCivilDateBR(data.windowEnd)
          }.`
          : `Nenhuma ocorrência prevista pendente de promoção até ${
            formatCivilDateBR(data.windowEnd)
          }.`,
      });
      notifyDataChanged();
      void refreshWorkspace();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    }
  }

  async function handleReconcileRecurrences() {
    if (!activeContext || reconciling) return;
    setReconciling(true);
    try {
      const { data } = await planningApi.reconcileRecurrences(activeContext.id);
      pushToast({
        tone: "success",
        title: "Recorrências sincronizadas",
        message: data.generatedCount > 0
          ? `${data.generatedCount} ocorrência(s) faltante(s) gerada(s) em ${data.processedRulesCount} regra(s) ativa(s).`
          : `Todas as ${data.processedRulesCount} regra(s) ativa(s) já estão em dia nos ciclos ativos.`,
      });
      notifyDataChanged();
      void refreshWorkspace();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setReconciling(false);
    }
  }

  async function handleConfirmPending(entryId: string) {
    try {
      await planningApi.confirmOccurrencePending(entryId);
      pushToast({
        tone: "success",
        message:
          "Ocorrência confirmada como Pendente e incluída no saldo comprometido.",
      });
      notifyDataChanged();
      void refreshWorkspace();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    }
  }

  async function handleRestoreOccurrence(entryId: string) {
    try {
      if (!await restoreEntry(entryId)) return;
      pushToast({
        tone: "success",
        message: "Ocorrência restaurada para este mês.",
      });
      notifyDataChanged();
      void refreshWorkspace();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    }
  }

  async function handleResumeRule(rule: RecurrenceRuleDto) {
    try {
      await planningApi.resumeRecurrence(rule.id);
      pushToast({
        tone: "success",
        message: `Recorrência "${resolveRuleTitle(rule)}" retomada e ocorrências geradas.`,
      });
      notifyDataChanged();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    }
  }

  async function handleGenerateRule(ruleId: string) {
    try {
      const { data } = await planningApi.generateOccurrences(ruleId);
      pushToast({
        tone: "info",
        message: `${data.generatedCount} ocorrência(s) gerada(s); ${data.skippedExistingCount} já existente(s) preservada(s).`,
      });
      notifyDataChanged();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    }
  }

  async function handleConfirmPause() {
    if (!pauseTarget) return;
    setLifecycleBusy(true);
    try {
      await planningApi.pauseRecurrence(pauseTarget.id, {
        cancelFutureOpen: cancelFutureOnPause,
      });
      pushToast({
        tone: "info",
        message: `Recorrência "${resolveRuleTitle(pauseTarget)}" pausada.`,
      });
      setPauseTarget(null);
      notifyDataChanged();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setLifecycleBusy(false);
    }
  }

  async function handleConfirmEnd() {
    if (!endTarget) return;
    setLifecycleBusy(true);
    try {
      await planningApi.endRecurrence(endTarget.id, {
        endDate: endDateInput,
        cancelAfterEndDate,
      });
      pushToast({
        tone: "info",
        message: `Recorrência "${resolveRuleTitle(endTarget)}" encerrada em ${
          formatCivilDateBR(endDateInput)
        }.`,
      });
      setEndTarget(null);
      notifyDataChanged();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setLifecycleBusy(false);
    }
  }

  if (!activeContext) {
    return <ContextRequiredNotice featureLabel="gerenciar recorrências" />;
  }

  const columns: LedgerColumn<RecurrenceRuleDto>[] = [
    {
      key: "description",
      header: "Categoria / Identificação",
      renderCell: (row) => {
        const header = formatRecurrenceDisplayHeader(
          row,
          activeContextCategories,
        );
        return (
          <div className="min-w-[190px]">
            <button
              type="button"
              onClick={() => setDetailRuleId(row.id)}
              className="text-left font-medium text-[var(--text-primary)] hover:text-[var(--accent-link)] cursor-pointer"
            >
              {header.title}
            </button>
            <div className="text-[11px] text-[var(--text-secondary)]">
              {humanizeRecurrenceKind(row.entryKind)}
              {header.secondaryCategoryLabel
                ? ` · ${header.secondaryCategoryLabel}`
                : row.entryKind !== "PLANNED_RESERVE" &&
                    header.isAutoDerived &&
                    !row.categoryId
                  ? ` · ${resolveCategoryLabel(row.categoryId)}`
                  : ""}
            </div>
            {(row.subcategoryId && multipleSubcategoryIdSet.has(row.subcategoryId)) ||
              (row.amountMode === "PERCENTAGE_OF_REVENUE" && row.indexation) ? (
              <div className="mt-1 flex flex-wrap items-center gap-1">
                {row.subcategoryId &&
                  multipleSubcategoryIdSet.has(row.subcategoryId) && (
                  <ToneBadge tone="accent">Vários no mês</ToneBadge>
                )}
                {row.amountMode === "PERCENTAGE_OF_REVENUE" && row.indexation && (
                  <ToneBadge tone="accent">
                    <Percent className="w-2.5 h-2.5" aria-hidden="true" />
                    {row.indexation.formulaLabelPT}
                  </ToneBadge>
                )}
              </div>
            ) : null}
          </div>
        );
      },
    },
    {
      key: "nature",
      header: "Como estimar",
      renderCell: (row) => (
        <ToneBadge tone="neutral">
          {humanizeBudgetNature(row.accountNature)}
        </ToneBadge>
      ),
    },
    {
      key: "frequency",
      header: "Frequência & Calendário",
      renderCell: (row) => (
        <div className="text-[12px]">
          <div className="font-medium text-[var(--text-primary)]">
            {humanizeFrequencyLabel(row.frequency, row)}
          </div>
          <div className="text-[11px] text-[var(--text-muted)]">
            {humanizeWeekendPolicy(row.weekendPolicy)}
          </div>
        </div>
      ),
    },
    {
      key: "amount",
      header: "Valor Padrão",
      align: "right",
      renderCell: (row) => (
        <div className="text-right">
          <span
            className={`font-semibold tabular-nums ${
              row.entryKind === "INCOME"
                ? "text-[var(--semantic-income)]"
                : row.entryKind === "PLANNED_RESERVE"
                ? "text-[var(--flow-neutral)]"
                : "text-[var(--text-primary)]"
            }`}
          >
            {row.entryKind === "INCOME" ? "+" : ""}
            {formatMinor(row.defaultAmountMinor, row.currencyCode)}
          </span>
          {row.amountMode === "PERCENTAGE_OF_REVENUE" && (
            <div className="text-[10px] text-[var(--text-muted)]">
              {row.defaultAmountMinor === 0 ? "Aguardando base" : "Calculado (%)"}
            </div>
          )}
          {row.pendingDeviation && (
            <div className="mt-1 flex justify-end">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setDeviationTarget(row);
                }}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium rounded-[var(--radius-xs)] bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)] border border-[var(--semantic-warning-border)] hover:opacity-90 cursor-pointer"
              >
                <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                Desvio {formatBpsPercent(row.pendingDeviation.deviationPercentBps)}
              </button>
            </div>
          )}
        </div>
      ),
    },
    {
      key: "status",
      header: "Situação",
      renderCell: (row) =>
        row.status === "ACTIVE" ? (
          <ToneBadge tone="income">Ativa</ToneBadge>
        ) : row.status === "PAUSED" ? (
          <ToneBadge tone="warning">Pausada</ToneBadge>
        ) : (
          <ToneBadge tone="neutral">Encerrada</ToneBadge>
        ),
    },
    {
      key: "actions",
      header: "Ações",
      align: "right",
      renderCell: (row) => (
        <div
          className="inline-flex items-center gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          <Button
            variant="subtle"
            size="sm"
            onClick={() => setDetailRuleId(row.id)}
          >
            Ocorrências
          </Button>
          {canManage && row.pendingDeviation && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setDeviationTarget(row)}
            >
              Revisar desvio
            </Button>
          )}
          {canManage && row.status !== "ENDED" && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setEditingRule(row);
                setRuleDrawerOpen(true);
              }}
            >
              Editar
            </Button>
          )}
          {canManage && row.status === "ACTIVE" && (
            <button
              type="button"
              onClick={() => {
                setCancelFutureOnPause(false);
                setPauseTarget(row);
              }}
              aria-label={`Pausar ${resolveRuleTitle(row)}`}
              title="Pausar recorrência"
              className="p-1.5 rounded-[var(--radius-xs)] text-[var(--text-secondary)] hover:text-[var(--semantic-warning)] hover:bg-[var(--semantic-warning-bg)] cursor-pointer"
            >
              <PauseCircle className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
          {canManage && row.status === "PAUSED" && (
            <button
              type="button"
              onClick={() => void handleResumeRule(row)}
              aria-label={`Retomar ${resolveRuleTitle(row)}`}
              title="Retomar recorrência"
              className="p-1.5 rounded-[var(--radius-xs)] text-[var(--text-secondary)] hover:text-[var(--semantic-income)] hover:bg-[var(--semantic-income-bg)] cursor-pointer"
            >
              <PlayCircle className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
          {canManage && row.status !== "ENDED" && (
            <button
              type="button"
              onClick={() => {
                setEndDateInput(todayCivilDate(activeContext.timezone));
                setCancelAfterEndDate(true);
                setEndTarget(row);
              }}
              aria-label={`Encerrar ${resolveRuleTitle(row)}`}
              title="Encerrar recorrência"
              className="p-1.5 rounded-[var(--radius-xs)] text-[var(--text-secondary)] hover:text-[var(--semantic-expense)] hover:bg-[var(--semantic-expense-bg)] cursor-pointer"
            >
              <StopCircle className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
          {canManage && (
            <button
              type="button"
              onClick={() => setDeleteTarget(row)}
              aria-label={`Excluir ${resolveRuleTitle(row)}`}
              title="Excluir recorrência definitivamente"
              className="p-1.5 rounded-[var(--radius-xs)] text-[var(--text-secondary)] hover:text-[var(--semantic-expense)] hover:bg-[var(--semantic-expense-bg)] cursor-pointer"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ContextDot contextType={activeContext.contextType} />
            <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Recorrências · {activeContext.name}
            </h1>
          </div>
          <p className="text-[13px] text-[var(--text-secondary)]">
            Regras repetitivas com calendário civil sem deriva e proteção
            integral de ajustes pontuais e histórico pago.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManage && (
            <>
              {rules.some((r) => r.status === "ACTIVE") && (
                <Button
                  variant="secondary"
                  size="sm"
                  iconLeft={
                    <RefreshCw
                      className={`w-4 h-4 ${reconciling ? "motion-safe:animate-spin" : ""}`}
                      aria-hidden="true"
                    />
                  }
                  disabled={reconciling}
                  title="Verificar e gerar meses faltantes para todas as regras ativas"
                  onClick={() => void handleReconcileRecurrences()}
                >
                  {reconciling ? "Sincronizando..." : "Sincronizar faltantes"}
                </Button>
              )}
              <Button
                variant="secondary"
                size="sm"
                iconLeft={<CalendarCheck className="w-4 h-4" aria-hidden="true" />}
                onClick={() => void handlePromoteWindow()}
              >
                Promover janela atual
              </Button>
              <Button
                variant="primary"
                iconLeft={<Plus className="w-4 h-4" aria-hidden="true" />}
                onClick={() => {
                  setEditingRule(null);
                  setRuleDrawerOpen(true);
                }}
              >
                Nova recorrência
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Banner de Desvios Recorrentes (RF-026, PD-06) */}
      {rulesWithDeviations.length > 0 && (
        <div
          role="status"
          className="bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] border-l-[3px] border-l-[var(--semantic-warning-accent)] rounded-[var(--radius-md)] px-4 py-3 text-[var(--semantic-warning)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <AlertTriangle
                className="w-4 h-4 mt-0.5 shrink-0"
                aria-hidden="true"
              />
              <div className="text-[13px]">
                <strong>
                  {rulesWithDeviations.length}{" "}
                  {rulesWithDeviations.length === 1
                    ? "desvio recorrente identificado"
                    : "desvios recorrentes identificados"}
                </strong>
                <p className="text-[12px] mt-0.5">
                  {resolveRuleTitle(rulesWithDeviations[0])}:{" "}
                  {rulesWithDeviations[0].pendingDeviation?.explanation}
                </p>
              </div>
            </div>
            {canManage && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setDeviationTarget(rulesWithDeviations[0])}
              >
                Revisar sugestão
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Filtros */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-3 flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-[180px]">
          <label
            htmlFor="rec-search"
            className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
          >
            Buscar regra
          </label>
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-2.5"
              aria-hidden="true"
            />
            <input
              id="rec-search"
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Ex.: Aluguel, Energia..."
              className="ledger-input h-8 pl-8 text-[12px]"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="rec-status-filter"
            className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
          >
            Situação
          </label>
          <select
            id="rec-status-filter"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as RecurrenceStatus | "")}
            className="ledger-input h-8 text-[12px]"
          >
            <option value="">Todas</option>
            <option value="ACTIVE">Ativas</option>
            <option value="PAUSED">Pausadas</option>
            <option value="ENDED">Encerradas</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="rec-kind-filter"
            className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
          >
            Tipo
          </label>
          <select
            id="rec-kind-filter"
            value={kindFilter}
            onChange={(e) =>
              setKindFilter(e.target.value as RecurrenceEntryKind | "")}
            className="ledger-input h-8 text-[12px]"
          >
            <option value="">Todos</option>
            <option value="EXPENSE">Despesas</option>
            <option value="INCOME">Receitas</option>
            <option value="PLANNED_RESERVE">Reservas Planejadas</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="rec-nature-filter"
            className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
          >
            Como estimar no orçamento
          </label>
          <select
            id="rec-nature-filter"
            value={natureFilter}
            onChange={(e) =>
              setNatureFilter(e.target.value as AccountNature | "")}
            className="ledger-input h-8 text-[12px]"
          >
            <option value="">Todos</option>
            {ACCOUNT_NATURE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Tabela principal */}
      <DataLedgerTable
        ariaLabel="Lista de regras recorrentes"
        rows={filteredRules}
        getRowKey={(r) => r.id}
        columns={columns}
        loading={loading}
        onRowClick={(r) => setDetailRuleId(r.id)}
        renderMobileRow={(row) => {
          const header = formatRecurrenceDisplayHeader(
            row,
            activeContextCategories,
          );
          return (
            <div className="space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                    {header.title}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {header.secondaryCategoryLabel
                      ? `${header.secondaryCategoryLabel} · `
                      : ""}
                    {humanizeFrequencyLabel(row.frequency, row)}
                  </div>
                  {(row.subcategoryId && multipleSubcategoryIdSet.has(row.subcategoryId)) ||
                    (row.amountMode === "PERCENTAGE_OF_REVENUE" && row.indexation) ? (
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      {row.subcategoryId &&
                        multipleSubcategoryIdSet.has(row.subcategoryId) && (
                        <ToneBadge tone="accent">Vários no mês</ToneBadge>
                      )}
                      {row.amountMode === "PERCENTAGE_OF_REVENUE" && row.indexation && (
                        <ToneBadge tone="accent">
                          <Percent className="w-2.5 h-2.5" aria-hidden="true" />
                          {row.indexation.formulaLabelPT}
                        </ToneBadge>
                      )}
                    </div>
                  ) : null}
                </div>
                <span className="text-[13px] font-semibold tabular-nums shrink-0 text-[var(--text-primary)]">
                  {formatMinor(row.defaultAmountMinor, row.currencyCode)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <ToneBadge tone="neutral">
                  {humanizeBudgetNature(row.accountNature)}
                </ToneBadge>
                {row.pendingDeviation && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeviationTarget(row);
                    }}
                    className="text-[var(--semantic-warning)] font-medium underline cursor-pointer"
                  >
                    Desvio{" "}
                    {formatBpsPercent(row.pendingDeviation.deviationPercentBps)}
                  </button>
                )}
              </div>
            </div>
          );
        }}
        emptyState={
          <EmptyState
            icon={<Repeat className="w-5 h-5" aria-hidden="true" />}
            title={`Nenhuma regra de recorrência em ${activeContext.name}`}
            description="Cadastre receitas, despesas repetitivas ou reservas planejadas para projetar automaticamente seus próximos meses sem deriva de data."
            action={
              canManage ? (
                <Button
                  variant="primary"
                  iconLeft={<Plus className="w-4 h-4" aria-hidden="true" />}
                  onClick={() => {
                    setEditingRule(null);
                    setRuleDrawerOpen(true);
                  }}
                >
                  Nova recorrência
                </Button>
              ) : undefined
            }
          />
        }
      />

      {/* Drawer de Cadastro / Edição da Regra */}
      <RecurrenceRuleDrawer
        open={ruleDrawerOpen}
        context={activeContext}
        categories={activeContextCategories}
        accounts={activeContextAccounts}
        editingRule={editingRule}
        onClose={() => {
          setRuleDrawerOpen(false);
          setEditingRule(null);
        }}
        onSuccess={() => notifyDataChanged()}
        onRequestDelete={(rule) => setDeleteTarget(rule)}
      />

      {/* Drawer de Ocorrências da Regra */}
      <Drawer
        open={Boolean(detailRuleId)}
        onClose={() => setDetailRuleId(null)}
        title={
          ruleDetail
            ? resolveRuleTitle(ruleDetail.rule)
            : "Ocorrências da recorrência"
        }
        subtitle={
          ruleDetail
            ? `${humanizeFrequencyLabel(ruleDetail.rule.frequency, ruleDetail.rule)} · ${
              ruleDetail.rule.amountMode === "PERCENTAGE_OF_REVENUE" &&
                ruleDetail.rule.indexation
                ? ruleDetail.rule.indexation.formulaLabelPT
                : `Padrão ${formatMinor(
                  ruleDetail.rule.defaultAmountMinor,
                  ruleDetail.rule.currencyCode,
                )}`
            }`
            : undefined
        }
        widthClass="w-full sm:w-[540px]"
        footer={
          ruleDetail && canManage ? (
            <div className="flex items-center justify-between gap-2 w-full">
              <Button
                variant="secondary"
                size="sm"
                iconLeft={<RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => void handleGenerateRule(ruleDetail.rule.id)}
              >
                Gerar ocorrências do ano
              </Button>
              <Button variant="primary" onClick={() => setDetailRuleId(null)}>
                Fechar
              </Button>
            </div>
          ) : undefined
        }
      >
        {loadingDetail ? (
          <p className="text-[13px] text-[var(--text-muted)]">
            Carregando cronograma de ocorrências...
          </p>
        ) : !ruleDetail ? null : (
          <div className="space-y-4">
            {ruleDetail.pendingDeviation && (
              <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] text-[12px] text-[var(--semantic-warning)] flex items-center justify-between gap-2">
                <span>{ruleDetail.pendingDeviation.explanation}</span>
                {canManage && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setDeviationTarget(ruleDetail.rule)}
                  >
                    Revisar
                  </Button>
                )}
              </div>
            )}

            {ruleDetail.occurrences.length === 0 ? (
              <EmptyState
                icon={<Repeat className="w-5 h-5" aria-hidden="true" />}
                title="Nenhuma ocorrência gerada ainda"
                description="Use o botão abaixo para criar as ocorrências nos anos ativos deste perfil."
              />
            ) : (
              <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
                {ruleDetail.occurrences.map((occ) => {
                  const canEditOcc =
                    canManage &&
                    (occ.status === "PLANNED" || occ.status === "PENDING");
                  const canIgnoreOcc = canIgnore && isEntryIgnorable(occ);
                  const isIgnoredOcc = occ.status === "IGNORED";
                  return (
                    <div
                      key={occ.id}
                      className={`px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 ${
                        isIgnoredOcc
                          ? "bg-[var(--bg-surface-subtle)]/45 text-[var(--text-muted)]"
                          : "bg-[var(--bg-surface)]"
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-ledger text-[12px] font-medium text-[var(--text-primary)]">
                            {formatCivilDateBR(occ.dueDate)}
                          </span>
                          <EntryStatusBadge
                            status={occ.effectiveStatus}
                            plannedMinor={occ.plannedAmountMinor}
                            settledMinor={occ.settledAmountMinor}
                          />
                          {occ.isRecurrenceOverride && (
                            <RecurrenceTagBadge isOverride />
                          )}
                          {occ.amountMode === "PERCENTAGE_OF_REVENUE" &&
                            occ.indexation && (
                            <ToneBadge tone="accent">
                              <Percent className="w-2.5 h-2.5" aria-hidden="true" />
                              {occ.indexation.formulaLabelPT}
                            </ToneBadge>
                          )}
                          {occ.amountMode === "PERCENTAGE_OF_REVENUE" &&
                            occ.indexation?.awaitingBaseRevenue &&
                            occ.plannedAmountMinor === 0 && (
                            <ToneBadge tone="flow">
                              Aguardando receita base
                            </ToneBadge>
                          )}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          Mês ref. {formatCivilDateBR(occ.competenceDate)}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[13px] font-semibold tabular-nums text-[var(--text-primary)]">
                          {formatMinor(occ.plannedAmountMinor, occ.currencyCode)}
                        </span>
                        {isIgnoredOcc && canIgnore && (
                          <Button
                            variant="subtle"
                            size="sm"
                            iconLeft={<RotateCcw className="w-3 h-3" aria-hidden="true" />}
                            onClick={() => void handleRestoreOccurrence(occ.id)}
                          >
                            Restaurar mês
                          </Button>
                        )}
                        {canIgnoreOcc && (
                          <Button
                            variant="ghost"
                            size="sm"
                            iconLeft={<EyeOff className="w-3.5 h-3.5" aria-hidden="true" />}
                            onClick={() => setIgnoreOccurrenceTarget(occ)}
                          >
                            Ignorar mês
                          </Button>
                        )}
                        {canManage && occ.status === "PLANNED" && (
                          <Button
                            variant="subtle"
                            size="sm"
                            iconLeft={<Check className="w-3 h-3" aria-hidden="true" />}
                            onClick={() => void handleConfirmPending(occ.id)}
                          >
                            Confirmar conta
                          </Button>
                        )}
                        {canEditOcc && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setEditingOccurrence(occ)}
                          >
                            Editar
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* Modal de Edição Granular nos 3 Escopos */}
      <OccurrenceScopeEditModal
        entry={editingOccurrence}
        categories={activeContextCategories}
        accounts={activeContextAccounts}
        canOverrideClosedCycle={canOverrideClosed}
        onClose={() => setEditingOccurrence(null)}
        onSuccess={() => {
          notifyDataChanged();
          void refreshWorkspace();
        }}
      />

      <IgnoreEntryModal
        entry={ignoreOccurrenceTarget}
        variant="recurrence"
        onClose={() => setIgnoreOccurrenceTarget(null)}
        onSuccess={(updated) => {
          notifyDataChanged();
          void refreshWorkspace();
          pushToast({
            tone: "info",
            message: "Ocorrência ignorada para este mês.",
            durationMs: 7000,
            action: {
              label: "Desfazer",
              onClick: () => {
                void handleRestoreOccurrence(updated.id);
              },
            },
          });
        }}
      />

      {/* Modal Explicável de Desvio Recorrente */}
      <DeviationReviewModal
        rule={deviationTarget}
        ruleDisplayTitle={
          deviationTarget ? resolveRuleTitle(deviationTarget) : undefined
        }
        deviation={deviationTarget?.pendingDeviation ?? null}
        onClose={() => setDeviationTarget(null)}
        onSuccess={() => notifyDataChanged()}
      />

      {/* Modal Pausar Regra */}
      <Modal
        open={Boolean(pauseTarget)}
        onClose={() => setPauseTarget(null)}
        title="Pausar recorrência"
        subtitle={pauseTarget ? resolveRuleTitle(pauseTarget) : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPauseTarget(null)}>
              Voltar
            </Button>
            <Button
              variant="primary"
              loading={lifecycleBusy}
              onClick={() => void handleConfirmPause()}
            >
              Confirmar pausa
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-[13px] text-[var(--text-secondary)]">
          <p>
            Pausar interrompe novas gerações desta regra até que ela seja
            retomada manualmente. O histórico já pago permanece intacto.
          </p>
          <label className="flex items-start gap-2 text-[var(--text-primary)] cursor-pointer">
            <input
              type="checkbox"
              checked={cancelFutureOnPause}
              onChange={(e) => setCancelFutureOnPause(e.target.checked)}
              className="mt-0.5 accent-[var(--accent-primary)]"
            />
            <span>
              Cancelar também ocorrências futuras ainda em aberto (Previstas ou
              Pendentes)
            </span>
          </label>
        </div>
      </Modal>

      {/* Modal Encerrar Regra */}
      <Modal
        open={Boolean(endTarget)}
        onClose={() => setEndTarget(null)}
        title="Encerrar recorrência"
        subtitle={endTarget ? resolveRuleTitle(endTarget) : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEndTarget(null)}>
              Voltar
            </Button>
            <Button
              variant="danger"
              loading={lifecycleBusy}
              onClick={() => void handleConfirmEnd()}
            >
              Confirmar encerramento
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-[13px] text-[var(--text-secondary)]">
          <div>
            <label
              htmlFor="end-rule-date"
              className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
            >
              Data final da vigência
            </label>
            <input
              id="end-rule-date"
              type="date"
              value={endDateInput}
              onChange={(e) => setEndDateInput(e.target.value)}
              className="ledger-input font-mono-ledger text-[13px]"
            />
          </div>
          <label className="flex items-start gap-2 text-[var(--text-primary)] cursor-pointer">
            <input
              type="checkbox"
              checked={cancelAfterEndDate}
              onChange={(e) => setCancelAfterEndDate(e.target.checked)}
              className="mt-0.5 accent-[var(--accent-primary)]"
            />
            <span>
              Cancelar lançamentos em aberto com vencimento após esta data
            </span>
          </label>
        </div>
      </Modal>

      <SafeDeleteConfirmModal
        open={Boolean(deleteTarget)}
        entityLabel="regra recorrente"
        itemName={deleteTarget ? resolveRuleTitle(deleteTarget) : ""}
        itemSummary={
          deleteTarget
            ? `${humanizeFrequencyLabel(deleteTarget.frequency, deleteTarget)} · ${formatMinor(deleteTarget.defaultAmountMinor, deleteTarget.currencyCode)}`
            : undefined
        }
        cascadeNotice="As ocorrências futuras ainda em aberto serão removidas. Se já houver ocorrências liquidadas ou vinculadas a outros registros, você poderá pausar ou encerrar esta recorrência."
        alternatives={
          deleteTarget
            ? [
                ...(deleteTarget.status === "ACTIVE"
                  ? [
                      {
                        label: "Pausar recorrência",
                        variant: "secondary" as const,
                        onClick: () => {
                          const target = deleteTarget;
                          setDeleteTarget(null);
                          setCancelFutureOnPause(false);
                          setPauseTarget(target);
                        },
                      },
                    ]
                  : []),
                ...(deleteTarget.status !== "ENDED"
                  ? [
                      {
                        label: "Encerrar recorrência",
                        variant: "secondary" as const,
                        onClick: () => {
                          const target = deleteTarget;
                          setDeleteTarget(null);
                          setEndDateInput(
                            todayCivilDate(activeContext.timezone),
                          );
                          setCancelAfterEndDate(true);
                          setEndTarget(target);
                        },
                      },
                    ]
                  : []),
              ]
            : []
        }
        onClose={() => setDeleteTarget(null)}
        onConfirmDelete={async () => {
          if (!deleteTarget) return;
          const desc = resolveRuleTitle(deleteTarget);
          const res = await planningApi.deleteRecurrence(deleteTarget.id);
          const removedOpen =
            res.data &&
            typeof res.data === "object" &&
            typeof res.data.deletedOpenEntriesCount === "number"
              ? res.data.deletedOpenEntriesCount
              : 0;
          pushToast({
            tone: "success",
            title: "Recorrência excluída",
            message: `A regra "${desc}" foi excluída definitivamente${
              removedOpen > 0
                ? ` (${removedOpen} ocorrência(s) em aberto removida(s))`
                : ""
            }.`,
          });
          if (detailRuleId === deleteTarget.id) {
            setDetailRuleId(null);
          }
          setDeleteTarget(null);
          notifyDataChanged();
        }}
      />
      {restoreDialog}
    </div>
  );
}

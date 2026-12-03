import { type FormEvent, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Lock } from "lucide-react";
import type {
  AmountMode,
  CategoryDto,
  ExpenseIndexationInput,
  FinancialAccountDto,
  FinancialEntryDto,
  IndexTargetType,
  OccurrenceEditScope,
  PreviewIndexedExpenseResponse,
} from "@finance/contracts";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { planningApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  formatCivilDateBR,
  formatMinor,
  formatPercentageBpsBR,
  safeParsePercentageBps,
} from "@/shared/money/moneyFormatters.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";
import { IndexedExpenseConfigFields } from "./IndexedExpenseConfigFields.tsx";

export function OccurrenceScopeEditModal({
  entry,
  categories,
  accounts,
  futureManualOverridesCount = 0,
  canOverrideClosedCycle = false,
  onClose,
  onSuccess,
}: {
  entry: FinancialEntryDto | null;
  categories: CategoryDto[];
  accounts: FinancialAccountDto[];
  futureManualOverridesCount?: number;
  canOverrideClosedCycle?: boolean;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const { pushToast } = useToast();

  const [scope, setScope] = useState<OccurrenceEditScope>("ONLY_THIS");
  const [overwriteOverrides, setOverwriteOverrides] = useState(false);
  const [description, setDescription] = useState("");
  const [plannedAmountMinor, setPlannedAmountMinor] = useState<number | null>(
    null,
  );
  const [amountMode, setAmountMode] = useState<AmountMode>("FIXED");
  const [percentageText, setPercentageText] = useState("");
  const [indexTargetType, setIndexTargetType] =
    useState<IndexTargetType>("RECURRENCE_RULE");
  const [baseEntryId, setBaseEntryId] = useState("");
  const [baseRecurrenceRuleId, setBaseRecurrenceRuleId] = useState("");
  const [baseCategoryId, setBaseCategoryId] = useState("");
  const [baseSubcategoryId, setBaseSubcategoryId] = useState("");
  const [, setIndexedPreview] =
    useState<PreviewIndexedExpenseResponse | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [dueDate, setDueDate] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [subcategoryId, setSubcategoryId] = useState("");
  const [expectedAccountId, setExpectedAccountId] = useState("");
  const [notes, setNotes] = useState("");
  const [closedOverrideReason, setClosedOverrideReason] = useState("");
  const [needsClosedReason, setNeedsClosedReason] = useState(false);
  const [detectedOverridesCount, setDetectedOverridesCount] = useState(
    futureManualOverridesCount,
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!entry) return;
    const entryMode: AmountMode = entry.entryKind === "EXPENSE"
      ? (entry.amountMode ?? "FIXED")
      : "FIXED";
    setScope("ONLY_THIS");
    setOverwriteOverrides(false);
    setDescription(entry.description);
    setPlannedAmountMinor(entry.plannedAmountMinor);
    setAmountMode(entryMode);
    if (entryMode === "PERCENTAGE_OF_REVENUE" && entry.indexation) {
      setPercentageText(
        formatPercentageBpsBR(entry.indexation.percentageBps).replace("%", ""),
      );
      setIndexTargetType(entry.indexation.targetType);
      setBaseEntryId(entry.indexation.baseEntryId ?? "");
      setBaseRecurrenceRuleId(entry.indexation.baseRecurrenceRuleId ?? "");
      setBaseCategoryId(entry.indexation.baseCategoryId ?? "");
      setBaseSubcategoryId(entry.indexation.baseSubcategoryId ?? "");
    } else {
      setPercentageText("");
      setIndexTargetType("RECURRENCE_RULE");
      setBaseEntryId("");
      setBaseRecurrenceRuleId("");
      setBaseCategoryId("");
      setBaseSubcategoryId("");
    }
    setIndexedPreview(null);
    setFieldErrors({});
    setDueDate(entry.dueDate);
    setCategoryId(entry.categoryId);
    setSubcategoryId(entry.subcategoryId ?? "");
    setExpectedAccountId(entry.expectedAccountId ?? "");
    setNotes(entry.notes ?? "");
    setClosedOverrideReason("");
    setNeedsClosedReason(false);
    setDetectedOverridesCount(futureManualOverridesCount);
    setErrorMsg(null);

    if (entry.recurrenceRuleId) {
      let active = true;
      void planningApi
        .getRecurrenceDetail(entry.recurrenceRuleId)
        .then(({ data }) => {
          if (!active) return;
          const overrides = data.occurrences.filter(
            (occ) =>
              occ.id !== entry.id &&
              occ.dueDate > entry.dueDate &&
              (occ.status === "PLANNED" || occ.status === "PENDING") &&
              Boolean(occ.isRecurrenceOverride),
          ).length;
          setDetectedOverridesCount(overrides);
        })
        .catch(() => {
          // Mantém contagem inicial
        });
      return () => {
        active = false;
      };
    }
  }, [entry, futureManualOverridesCount]);

  const filteredCategories = useMemo(() => {
    if (!entry) return [];
    return categories.filter(
      (c) => c.isActive && c.nature === entry.entryKind,
    );
  }, [categories, entry]);

  const parentCategories = useMemo(
    () => filteredCategories.filter((c) => !c.parentId),
    [filteredCategories],
  );
  const subcategories = useMemo(
    () => filteredCategories.filter((c) => c.parentId === categoryId),
    [filteredCategories, categoryId],
  );

  if (!entry) return null;

  const isImmutableStatus =
    entry.status === "SETTLED" ||
    entry.status === "PARTIALLY_SETTLED" ||
    entry.status === "CANCELLED";

  const isIndexedExpense =
    entry.entryKind === "EXPENSE" && amountMode === "PERCENTAGE_OF_REVENUE";

  const activeAccounts = accounts.filter((a) => a.status === "ACTIVE");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!entry) return;
    setErrorMsg(null);
    setFieldErrors({});

    if (isImmutableStatus) {
      setErrorMsg(
        "Ocorrências já liquidadas ou canceladas permanecem intocáveis no histórico. Edite uma ocorrência futura em aberto.",
      );
      return;
    }
    if (!description.trim()) {
      setErrorMsg("Informe uma descrição válida.");
      return;
    }

    let resolvedIndexation: ExpenseIndexationInput | null = null;
    if (isIndexedExpense) {
      const parsedBps = safeParsePercentageBps(percentageText);
      if (parsedBps === null) {
        setFieldErrors({
          percentage: "Informe um percentual válido entre 0,01% e 100,00%.",
        });
        return;
      }
      if (indexTargetType === "ENTRY") {
        if (scope !== "ONLY_THIS") {
          setFieldErrors({
            indexTarget:
              "Alterações em série aceitam apenas regra recorrente ou categoria de receita.",
          });
          return;
        }
        if (!baseEntryId) {
          setFieldErrors({
            indexTarget: "Selecione o lançamento de receita base.",
          });
          return;
        }
        resolvedIndexation = {
          percentageBps: parsedBps,
          targetType: "ENTRY",
          baseEntryId,
        };
      } else if (indexTargetType === "RECURRENCE_RULE") {
        if (!baseRecurrenceRuleId) {
          setFieldErrors({
            indexTarget: "Selecione a regra recorrente de receita base.",
          });
          return;
        }
        resolvedIndexation = {
          percentageBps: parsedBps,
          targetType: "RECURRENCE_RULE",
          baseRecurrenceRuleId,
        };
      } else {
        if (!baseCategoryId) {
          setFieldErrors({
            indexTarget: "Selecione a categoria de receita base.",
          });
          return;
        }
        resolvedIndexation = {
          percentageBps: parsedBps,
          targetType: "CATEGORY",
          baseCategoryId,
          baseSubcategoryId: baseSubcategoryId || null,
        };
      }
    } else if (plannedAmountMinor === null || plannedAmountMinor < 0) {
      setErrorMsg("Informe um valor planejado válido.");
      return;
    }

    if (needsClosedReason && closedOverrideReason.trim().length < 5) {
      setErrorMsg(
        "Informe uma justificativa com pelo menos 5 caracteres para a intervenção em ciclo fechado.",
      );
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await planningApi.editOccurrenceInScope(entry.id, {
        scope,
        overwriteFutureManualOverrides:
          scope === "ONLY_THIS" ? false : overwriteOverrides,
        description: description.trim(),
        plannedAmountMinor: isIndexedExpense
          ? undefined
          : (plannedAmountMinor ?? 0),
        amountMode: entry.entryKind === "EXPENSE"
          ? (isIndexedExpense ? "PERCENTAGE_OF_REVENUE" : "FIXED")
          : undefined,
        indexation: entry.entryKind === "EXPENSE"
          ? (isIndexedExpense
            ? resolvedIndexation
            : entry.amountMode === "PERCENTAGE_OF_REVENUE"
            ? null
            : undefined)
          : undefined,
        dueDate: scope === "ONLY_THIS" ? dueDate : undefined,
        categoryId: categoryId || undefined,
        subcategoryId: subcategoryId || null,
        expectedAccountId: expectedAccountId || null,
        notes: notes.trim() || null,
        closedCycleOverrideReason: closedOverrideReason.trim() || undefined,
      });

      const preservedText = data.skippedManualOverridesCount > 0
        ? ` ${data.skippedManualOverridesCount} ajuste(s) manual(is) futuro(s) foram preservados.`
        : "";

      pushToast({
        tone: "success",
        title: scope === "ONLY_THIS"
          ? "Ajuste pontual salvo"
          : scope === "THIS_AND_FUTURE"
          ? "Série futura atualizada"
          : "Regra atualizada no ciclo",
        message: `${data.updatedCount} ${
          data.updatedCount === 1
            ? "ocorrência atualizada"
            : "ocorrências atualizadas"
        } preservando liquidações já realizadas.${preservedText}`,
      });
      onSuccess();
      onClose();
    } catch (err) {
      const h = humanizeUnknownError(err);
      if (
        h.message.toLowerCase().includes("intervenção excepcional") &&
        canOverrideClosedCycle
      ) {
        setNeedsClosedReason(true);
      }
      setErrorMsg(h.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={Boolean(entry)}
      onClose={onClose}
      title="Editar ocorrência da recorrência"
      subtitle={`${entry.description} · Vencimento ${formatCivilDateBR(entry.dueDate)}`}
      maxWidthClass="max-w-[560px]"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          {!isImmutableStatus && (
            <Button
              variant="primary"
              loading={submitting}
              onClick={(e) => void handleSubmit(e)}
            >
              Aplicar alteração
            </Button>
          )}
        </>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {isImmutableStatus ? (
          <div className="p-3.5 rounded-[var(--radius-md)] bg-[var(--bg-surface-subtle)] border border-[var(--border-strong)] flex items-start gap-2.5 text-[13px] text-[var(--text-primary)]">
            <Lock
              className="w-4 h-4 mt-0.5 shrink-0 text-[var(--text-secondary)]"
              aria-hidden="true"
            />
            <div>
              <strong>Histórico protegido contra alteração em série.</strong>
              <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
                Esta ocorrência já está{" "}
                {entry.status === "CANCELLED"
                  ? "cancelada"
                  : "liquidada no extrato"}{" "}
                ({formatMinor(entry.settledAmountMinor, entry.currencyCode)}).
                Para corrigir valores já pagos, utilize{" "}
                <strong>Estorno</strong> no extrato; para ajustar meses
                seguintes, selecione uma ocorrência futura em aberto.
              </p>
            </div>
          </div>
        ) : (
          <>
            <fieldset className="space-y-2">
              <legend className="text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1">
                Escopo da alteração
              </legend>

              <label
                className={`block p-3 rounded-[var(--radius-sm)] border cursor-pointer transition-colors ${
                  scope === "ONLY_THIS"
                    ? "border-[var(--accent-primary)] bg-[var(--accent-primary-subtle)]/40"
                    : "border-[var(--border-hairline)] hover:bg-[var(--bg-surface-subtle)]"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <input
                    type="radio"
                    name="occ-scope"
                    checked={scope === "ONLY_THIS"}
                    onChange={() => setScope("ONLY_THIS")}
                    className="mt-0.5 accent-[var(--accent-primary)]"
                  />
                  <div className="text-[13px]">
                    <span className="font-semibold text-[var(--text-primary)]">
                      Apenas esta ocorrência ({formatCivilDateBR(entry.dueDate)})
                    </span>
                    <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                      Marca somente este lançamento como ajuste pontual. A regra
                      padrão e os demais meses não mudam.
                    </p>
                  </div>
                </div>
              </label>

              <label
                className={`block p-3 rounded-[var(--radius-sm)] border cursor-pointer transition-colors ${
                  scope === "THIS_AND_FUTURE"
                    ? "border-[var(--accent-primary)] bg-[var(--accent-primary-subtle)]/40"
                    : "border-[var(--border-hairline)] hover:bg-[var(--bg-surface-subtle)]"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <input
                    type="radio"
                    name="occ-scope"
                    checked={scope === "THIS_AND_FUTURE"}
                    onChange={() => setScope("THIS_AND_FUTURE")}
                    className="mt-0.5 accent-[var(--accent-primary)]"
                  />
                  <div className="text-[13px]">
                    <span className="font-semibold text-[var(--text-primary)]">
                      Esta e as próximas (a partir de{" "}
                      {formatCivilDateBR(entry.dueDate)})
                    </span>
                    <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                      Atualiza o padrão futuro da regra e todas as ocorrências em
                      aberto desta data em diante, mantendo o passado intacto.
                    </p>
                  </div>
                </div>
              </label>

              <label
                className={`block p-3 rounded-[var(--radius-sm)] border cursor-pointer transition-colors ${
                  scope === "ENTIRE_RULE"
                    ? "border-[var(--accent-primary)] bg-[var(--accent-primary-subtle)]/40"
                    : "border-[var(--border-hairline)] hover:bg-[var(--bg-surface-subtle)]"
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <input
                    type="radio"
                    name="occ-scope"
                    checked={scope === "ENTIRE_RULE"}
                    onChange={() => setScope("ENTIRE_RULE")}
                    className="mt-0.5 accent-[var(--accent-primary)]"
                  />
                  <div className="text-[13px]">
                    <span className="font-semibold text-[var(--text-primary)]">
                      Toda a regra (ocorrências em aberto)
                    </span>
                    <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                      Aplica à regra inteira para todos os lançamentos Previstos
                      ou Pendentes, sem jamais alterar valores já liquidados.
                    </p>
                  </div>
                </div>
              </label>
            </fieldset>

            {(scope === "THIS_AND_FUTURE" || scope === "ENTIRE_RULE") &&
              detectedOverridesCount > 0 && (
                <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] text-[12px] text-[var(--semantic-warning)] space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle
                      className="w-4 h-4 mt-0.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      Existem{" "}
                      <strong>
                        {detectedOverridesCount}{" "}
                        {detectedOverridesCount === 1
                          ? "ocorrência futura personalizada manualmente"
                          : "ocorrências futuras personalizadas manualmente"}
                      </strong>{" "}
                      nesta série. Por segurança, elas são preservadas por padrão.
                    </span>
                  </div>
                  <label className="flex items-center gap-2 text-[var(--text-primary)] cursor-pointer pl-6">
                    <input
                      type="checkbox"
                      checked={overwriteOverrides}
                      onChange={(e) => setOverwriteOverrides(e.target.checked)}
                      className="accent-[var(--accent-primary)]"
                    />
                    <span>
                      Aplicar também sobre os {detectedOverridesCount} ajuste(s)
                      manual(is) futuro(s)
                    </span>
                  </label>
                </div>
              )}

            {entry.entryKind === "EXPENSE" && (
              <IndexedExpenseConfigFields
                contextId={entry.contextId}
                currencyCode={entry.currencyCode}
                competenceDate={entry.competenceDate}
                allowEntryTarget={scope === "ONLY_THIS"}
                excludeEntryId={entry.id}
                excludeRecurrenceRuleId={entry.recurrenceRuleId ?? undefined}
                categories={categories}
                amountMode={amountMode}
                onChangeAmountMode={(nextMode) => {
                  setAmountMode(nextMode);
                  setFieldErrors({});
                }}
                percentageText={percentageText}
                onChangePercentageText={setPercentageText}
                targetType={indexTargetType}
                onChangeTargetType={setIndexTargetType}
                baseEntryId={baseEntryId}
                onChangeBaseEntryId={setBaseEntryId}
                baseRecurrenceRuleId={baseRecurrenceRuleId}
                onChangeBaseRecurrenceRuleId={setBaseRecurrenceRuleId}
                baseCategoryId={baseCategoryId}
                onChangeBaseCategoryId={setBaseCategoryId}
                baseSubcategoryId={baseSubcategoryId}
                onChangeBaseSubcategoryId={setBaseSubcategoryId}
                onPreviewChange={setIndexedPreview}
                percentageError={fieldErrors.percentage}
                targetError={fieldErrors.indexTarget}
                idPrefix="occ-idx"
              />
            )}

            <div
              className={`grid grid-cols-1 ${
                isIndexedExpense ? "" : "sm:grid-cols-2"
              } gap-3`}
            >
              {!isIndexedExpense && (
                <CurrencyInput
                  id="occ-edit-amount"
                  label="Novo valor planejado"
                  required
                  allowZero
                  currencyCode={entry.currencyCode}
                  valueMinor={plannedAmountMinor}
                  onChangeMinor={setPlannedAmountMinor}
                />
              )}

              <div>
                <label
                  htmlFor="occ-edit-due"
                  className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
                >
                  Data de vencimento
                </label>
                <input
                  id="occ-edit-due"
                  type="date"
                  value={dueDate}
                  disabled={scope !== "ONLY_THIS"}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="ledger-input font-mono-ledger text-[13px]"
                />
                {scope !== "ONLY_THIS" && (
                  <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                    Datas em lote seguem a regra de calendário da série.
                  </p>
                )}
              </div>
            </div>

            <div>
              <label
                htmlFor="occ-edit-desc"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Descrição
              </label>
              <input
                id="occ-edit-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="ledger-input"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="occ-edit-cat"
                  className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
                >
                  Categoria
                </label>
                <select
                  id="occ-edit-cat"
                  value={categoryId}
                  onChange={(e) => {
                    setCategoryId(e.target.value);
                    setSubcategoryId("");
                  }}
                  className="ledger-input text-[13px]"
                >
                  {parentCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="occ-edit-acc"
                  className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
                >
                  Conta prevista
                </label>
                <select
                  id="occ-edit-acc"
                  value={expectedAccountId}
                  onChange={(e) => setExpectedAccountId(e.target.value)}
                  className="ledger-input text-[13px]"
                >
                  <option value="">Sem conta fixa</option>
                  {activeAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({acc.currencyCode})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {subcategories.length > 0 && (
              <div>
                <label
                  htmlFor="occ-edit-subcat"
                  className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                >
                  Subcategoria (opcional)
                </label>
                <select
                  id="occ-edit-subcat"
                  value={subcategoryId}
                  onChange={(e) => setSubcategoryId(e.target.value)}
                  className="ledger-input text-[13px]"
                >
                  <option value="">Nenhuma</option>
                  {subcategories.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {needsClosedReason && (
              <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] space-y-1.5">
                <label
                  htmlFor="occ-closed-reason"
                  className="block text-[12px] font-semibold text-[var(--semantic-warning)]"
                >
                  Justificativa da intervenção excepcional em ciclo fechado *
                </label>
                <textarea
                  id="occ-closed-reason"
                  rows={2}
                  value={closedOverrideReason}
                  onChange={(e) => setClosedOverrideReason(e.target.value)}
                  placeholder="Explique o motivo da correção neste período encerrado..."
                  className="ledger-input min-h-[60px] text-[13px]"
                />
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] border border-[var(--semantic-expense-border)] text-[13px] text-[var(--semantic-expense)]"
              >
                {errorMsg}
              </div>
            )}
          </>
        )}
      </form>
    </Modal>
  );
}

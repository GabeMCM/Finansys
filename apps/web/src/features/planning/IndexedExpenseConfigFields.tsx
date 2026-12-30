import { useEffect, useMemo, useRef, useState } from "react";
import { Calculator, Info, Link2, Loader2, Percent } from "lucide-react";
import type {
  AmountMode,
  CategoryDto,
  ExpenseIndexationInput,
  FinancialEntryDto,
  IndexTargetType,
  PreviewIndexedExpenseResponse,
  RecurrenceRuleDto,
} from "@finance/contracts";
import { indexedExpensesApi, ledgerApi, planningApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  formatCivilDateBR,
  formatMinor,
  safeParsePercentageBps,
} from "@/shared/money/moneyFormatters.ts";
import { ToneBadge } from "@/shared/ui/Badge.tsx";
import { HelpTip } from "@/shared/ui/HelpTip.tsx";
import { MissingFxBanner } from "@/shared/ui/MissingFxBanner.tsx";

export interface IndexedExpenseConfigFieldsProps {
  contextId: string;
  currencyCode: string;
  competenceDate: string;
  allowEntryTarget?: boolean;
  excludeEntryId?: string;
  excludeRecurrenceRuleId?: string;
  categories: CategoryDto[];
  amountMode: AmountMode;
  onChangeAmountMode: (mode: AmountMode) => void;
  percentageText: string;
  onChangePercentageText: (text: string) => void;
  targetType: IndexTargetType;
  onChangeTargetType: (type: IndexTargetType) => void;
  baseEntryId: string;
  onChangeBaseEntryId: (id: string) => void;
  baseRecurrenceRuleId: string;
  onChangeBaseRecurrenceRuleId: (id: string) => void;
  baseCategoryId: string;
  onChangeBaseCategoryId: (id: string) => void;
  baseSubcategoryId: string;
  onChangeBaseSubcategoryId: (id: string) => void;
  onPreviewChange?: (preview: PreviewIndexedExpenseResponse | null) => void;
  percentageError?: string;
  targetError?: string;
  idPrefix?: string;
}

export function IndexedExpenseConfigFields({
  contextId,
  currencyCode,
  competenceDate,
  allowEntryTarget = true,
  excludeEntryId,
  excludeRecurrenceRuleId,
  categories,
  amountMode,
  onChangeAmountMode,
  percentageText,
  onChangePercentageText,
  targetType,
  onChangeTargetType,
  baseEntryId,
  onChangeBaseEntryId,
  baseRecurrenceRuleId,
  onChangeBaseRecurrenceRuleId,
  baseCategoryId,
  onChangeBaseCategoryId,
  baseSubcategoryId,
  onChangeBaseSubcategoryId,
  onPreviewChange,
  percentageError,
  targetError,
  idPrefix = "idx",
}: IndexedExpenseConfigFieldsProps) {
  const [incomeEntries, setIncomeEntries] = useState<FinancialEntryDto[]>([]);
  const [incomeRecurrences, setIncomeRecurrences] = useState<
    RecurrenceRuleDto[]
  >([]);
  const [loadingTargets, setLoadingTargets] = useState(false);

  const [preview, setPreview] = useState<PreviewIndexedExpenseResponse | null>(
    null,
  );
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const onPreviewChangeRef = useRef(onPreviewChange);
  onPreviewChangeRef.current = onPreviewChange;

  const incomeRootCategories = useMemo(
    () => categories.filter((c) => c.isActive && c.nature === "INCOME" && !c.parentId),
    [categories],
  );

  const incomeSubcategories = useMemo(
    () =>
      categories.filter(
        (c) =>
          c.isActive &&
          c.nature === "INCOME" &&
          Boolean(baseCategoryId) &&
          c.parentId === baseCategoryId,
      ),
    [categories, baseCategoryId],
  );

  useEffect(() => {
    if (!allowEntryTarget && targetType === "ENTRY") {
      onChangeTargetType("RECURRENCE_RULE");
    }
  }, [allowEntryTarget, targetType, onChangeTargetType]);

  // Carrega alvos elegíveis de RECEITA apenas quando o usuário ativa "% sobre receita"
  useEffect(() => {
    if (amountMode !== "PERCENTAGE_OF_REVENUE" || !contextId) return;
    let active = true;
    setLoadingTargets(true);

    Promise.all([
      allowEntryTarget
        ? ledgerApi
            .listEntries(contextId, {
              entryKind: "INCOME",
              page: 1,
              pageSize: 50,
            })
            .catch(() => ({ data: [] as FinancialEntryDto[] }))
        : Promise.resolve({ data: [] as FinancialEntryDto[] }),
      planningApi
        .listRecurrences(contextId, { entryKind: "INCOME" })
        .catch(() => ({ data: [] as RecurrenceRuleDto[] })),
    ])
      .then(([entriesRes, recRes]) => {
        if (!active) return;
        const validEntries = entriesRes.data.filter(
          (e) =>
            e.entryKind === "INCOME" &&
            e.status !== "CANCELLED" &&
            e.status !== "IGNORED" &&
            e.id !== excludeEntryId,
        );
        const validRecs = recRes.data.filter(
          (r) =>
            r.entryKind === "INCOME" &&
            r.status !== "ENDED" &&
            r.id !== excludeRecurrenceRuleId,
        );
        setIncomeEntries(validEntries);
        setIncomeRecurrences(validRecs);
      })
      .finally(() => {
        if (active) setLoadingTargets(false);
      });

    return () => {
      active = false;
    };
  }, [
    amountMode,
    contextId,
    allowEntryTarget,
    excludeEntryId,
    excludeRecurrenceRuleId,
  ]);

  // Seleciona automaticamente primeiro alvo válido caso ainda vazio ao trocar tipo de vínculo
  useEffect(() => {
    if (amountMode !== "PERCENTAGE_OF_REVENUE") return;
    if (targetType === "ENTRY" && !baseEntryId && incomeEntries[0]) {
      onChangeBaseEntryId(incomeEntries[0].id);
    } else if (
      targetType === "RECURRENCE_RULE" &&
      !baseRecurrenceRuleId &&
      incomeRecurrences[0]
    ) {
      onChangeBaseRecurrenceRuleId(incomeRecurrences[0].id);
    } else if (
      targetType === "CATEGORY" &&
      !baseCategoryId &&
      incomeRootCategories[0]
    ) {
      onChangeBaseCategoryId(incomeRootCategories[0].id);
    }
  }, [
    amountMode,
    targetType,
    baseEntryId,
    baseRecurrenceRuleId,
    baseCategoryId,
    incomeEntries,
    incomeRecurrences,
    incomeRootCategories,
    onChangeBaseEntryId,
    onChangeBaseRecurrenceRuleId,
    onChangeBaseCategoryId,
  ]);

  const parsedBps = useMemo(
    () => safeParsePercentageBps(percentageText),
    [percentageText],
  );

  const builtIndexation: ExpenseIndexationInput | null = useMemo(() => {
    if (amountMode !== "PERCENTAGE_OF_REVENUE" || parsedBps === null) {
      return null;
    }
    if (targetType === "ENTRY") {
      if (!baseEntryId) return null;
      return {
        percentageBps: parsedBps,
        targetType: "ENTRY",
        baseEntryId,
      };
    }
    if (targetType === "RECURRENCE_RULE") {
      if (!baseRecurrenceRuleId) return null;
      return {
        percentageBps: parsedBps,
        targetType: "RECURRENCE_RULE",
        baseRecurrenceRuleId,
      };
    }
    if (!baseCategoryId) return null;
    return {
      percentageBps: parsedBps,
      targetType: "CATEGORY",
      baseCategoryId,
      baseSubcategoryId: baseSubcategoryId || null,
    };
  }, [
    amountMode,
    parsedBps,
    targetType,
    baseEntryId,
    baseRecurrenceRuleId,
    baseCategoryId,
    baseSubcategoryId,
  ]);

  // Prévia instantânea via backend (BigInt + ROUND_HALF_UP + câmbio sem fallback 1:1)
  useEffect(() => {
    if (amountMode !== "PERCENTAGE_OF_REVENUE") {
      setPreview(null);
      setPreviewError(null);
      onPreviewChangeRef.current?.(null);
      return;
    }
    if (!contextId || !builtIndexation || !/^\d{4}-\d{2}-\d{2}$/.test(competenceDate)) {
      setPreview(null);
      setPreviewError(null);
      onPreviewChangeRef.current?.(null);
      return;
    }

    let active = true;
    const timer = window.setTimeout(() => {
      setLoadingPreview(true);
      setPreviewError(null);
      indexedExpensesApi
        .preview(contextId, {
          currencyCode,
          competenceDate,
          indexation: builtIndexation,
        })
        .then((res) => {
          if (!active) return;
          setPreview(res.data);
          onPreviewChangeRef.current?.(res.data);
        })
        .catch((err) => {
          if (!active) return;
          setPreview(null);
          onPreviewChangeRef.current?.(null);
          setPreviewError(humanizeUnknownError(err).message);
        })
        .finally(() => {
          if (active) setLoadingPreview(false);
        });
    }, 150);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [
    amountMode,
    contextId,
    currencyCode,
    competenceDate,
    builtIndexation,
  ]);

  const targetOptions = useMemo(
    () =>
      (
        [
          ...(allowEntryTarget
            ? [{ id: "ENTRY" as const, label: "Lançamento específico" }]
            : []),
          { id: "RECURRENCE_RULE" as const, label: "Regra recorrente" },
          { id: "CATEGORY" as const, label: "Categoria no mês" },
        ]
      ),
    [allowEntryTarget],
  );

  return (
    <div className="space-y-3">
      {/* Alternador discreto em 1 clique: Valor fixo (padrão) vs % sobre receita */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-[12px] font-medium text-[var(--text-secondary)]">
            Formato da despesa:
          </span>
          <HelpTip topicId="entry.amountMode" />
        </div>
        <div
          role="radiogroup"
          aria-label="Modo de cálculo da despesa"
          className="inline-flex p-0.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] gap-0.5"
        >
          <button
            type="button"
            role="radio"
            aria-checked={amountMode === "FIXED"}
            onClick={() => onChangeAmountMode("FIXED")}
            className={`px-2.5 py-1 text-[12px] font-medium rounded-[4px] transition-colors cursor-pointer ${
              amountMode === "FIXED"
                ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs border border-[var(--border-hairline)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            Valor fixo
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={amountMode === "PERCENTAGE_OF_REVENUE"}
            onClick={() => onChangeAmountMode("PERCENTAGE_OF_REVENUE")}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-medium rounded-[4px] transition-colors cursor-pointer ${
              amountMode === "PERCENTAGE_OF_REVENUE"
                ? "bg-[var(--bg-surface)] text-[var(--accent-link)] shadow-xs border border-[var(--border-hairline)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Percent className="w-3 h-3" aria-hidden="true" />
            % sobre receita
          </button>
        </div>
      </div>

      {amountMode === "PERCENTAGE_OF_REVENUE" && (
        <div className="p-3.5 rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]/55 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] gap-3">
            <div>
              <div className="flex items-center gap-1.5 mb-1">
                <label
                  htmlFor={`${idPrefix}-pct`}
                  className="block text-[12px] font-medium text-[var(--text-primary)]"
                >
                  Percentual (%) <span className="text-[var(--semantic-expense)]">*</span>
                </label>
                <HelpTip topicId="entry.percentageBps" />
              </div>
              <div className="relative">
                <input
                  id={`${idPrefix}-pct`}
                  type="text"
                  inputMode="decimal"
                  value={percentageText}
                  onChange={(e) => onChangePercentageText(e.target.value)}
                  placeholder="Ex.: 30,00"
                  className="ledger-input pr-7 font-mono-ledger tabular-nums text-[13px]"
                />
                <span
                  aria-hidden="true"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[12px] text-[var(--text-muted)]"
                >
                  %
                </span>
              </div>
              {percentageError ? (
                <p className="mt-1 text-[11px] text-[var(--semantic-expense)]">
                  {percentageError}
                </p>
              ) : percentageText.trim() !== "" && parsedBps === null ? (
                <p className="mt-1 text-[11px] text-[var(--semantic-expense)]">
                  Informe entre 0,01% e 100,00% (até 2 casas decimais).
                </p>
              ) : (
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                  De 0,01% a 100,00%
                </p>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-1.5">
                <span className="block text-[12px] font-medium text-[var(--text-primary)]">
                  Receita base para o cálculo{" "}
                  <span className="text-[var(--semantic-expense)]">*</span>
                </span>
                <HelpTip topicId="entry.indexTargetType" />
              </div>

              <div
                role="radiogroup"
                aria-label="Tipo de vínculo da receita base"
                className="flex flex-wrap gap-1.5"
              >
                {targetOptions.map((opt) => {
                  const selected = targetType === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => onChangeTargetType(opt.id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-[var(--radius-xs)] border cursor-pointer transition-colors ${
                        selected
                          ? "border-[var(--accent-primary)] bg-[var(--accent-primary-subtle)] text-[var(--accent-link)]"
                          : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <Link2 className="w-3 h-3" aria-hidden="true" />
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Seletor específico conforme tipo de vínculo */}
          {targetType === "ENTRY" && allowEntryTarget && (
            <div>
              <label
                htmlFor={`${idPrefix}-base-entry`}
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                Lançamento de receita base (neste perfil)
              </label>
              <select
                id={`${idPrefix}-base-entry`}
                value={baseEntryId}
                onChange={(e) => onChangeBaseEntryId(e.target.value)}
                className="ledger-input text-[13px]"
              >
                {incomeEntries.length === 0 ? (
                  <option value="">
                    {loadingTargets
                      ? "Carregando receitas..."
                      : "Nenhuma receita encontrada neste perfil"}
                  </option>
                ) : (
                  incomeEntries.map((inc) => (
                    <option key={inc.id} value={inc.id}>
                      {inc.description} · {formatCivilDateBR(inc.competenceDate)} ·{" "}
                      {formatMinor(
                        inc.settledAmountMinor > 0 && inc.status === "SETTLED"
                          ? inc.settledAmountMinor
                          : inc.plannedAmountMinor,
                        inc.currencyCode,
                      )}
                    </option>
                  ))
                )}
              </select>
            </div>
          )}

          {targetType === "RECURRENCE_RULE" && (
            <div>
              <label
                htmlFor={`${idPrefix}-base-rule`}
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                Regra recorrente de receita (pareada pelo mesmo mês de referência)
              </label>
              <select
                id={`${idPrefix}-base-rule`}
                value={baseRecurrenceRuleId}
                onChange={(e) => onChangeBaseRecurrenceRuleId(e.target.value)}
                className="ledger-input text-[13px]"
              >
                {incomeRecurrences.length === 0 ? (
                  <option value="">
                    {loadingTargets
                      ? "Carregando recorrências de receita..."
                      : "Nenhuma regra recorrente de receita neste perfil"}
                  </option>
                ) : (
                  incomeRecurrences.map((rule) => (
                    <option key={rule.id} value={rule.id}>
                      {rule.description} ({formatMinor(rule.defaultAmountMinor, rule.currencyCode)})
                    </option>
                  ))
                )}
              </select>
            </div>
          )}

          {targetType === "CATEGORY" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor={`${idPrefix}-base-cat`}
                  className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                >
                  Categoria de receita (soma do mês)
                </label>
                <select
                  id={`${idPrefix}-base-cat`}
                  value={baseCategoryId}
                  onChange={(e) => {
                    onChangeBaseCategoryId(e.target.value);
                    onChangeBaseSubcategoryId("");
                  }}
                  className="ledger-input text-[13px]"
                >
                  {incomeRootCategories.length === 0 ? (
                    <option value="">Nenhuma categoria de receita ativa</option>
                  ) : (
                    incomeRootCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))
                  )}
                </select>
              </div>

              {incomeSubcategories.length > 0 && (
                <div>
                  <label
                    htmlFor={`${idPrefix}-base-subcat`}
                    className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                  >
                    Subcategoria (opcional)
                  </label>
                  <select
                    id={`${idPrefix}-base-subcat`}
                    value={baseSubcategoryId}
                    onChange={(e) => onChangeBaseSubcategoryId(e.target.value)}
                    className="ledger-input text-[13px]"
                  >
                    <option value="">Toda a categoria</option>
                    {incomeSubcategories.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {targetError && (
            <p className="text-[11px] text-[var(--semantic-expense)]">
              {targetError}
            </p>
          )}

          {/* Prévia Instantânea Explicável (RF-084.3, RF-091.1) */}
          <div
            aria-live="polite"
            className="rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                <Calculator className="w-3.5 h-3.5" aria-hidden="true" />
                Prévia instantânea do cálculo
              </span>
              {loadingPreview && (
                <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                  <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                  Calculando...
                </span>
              )}
            </div>

            {previewError ? (
              <p className="text-[12px] text-[var(--semantic-expense)]">
                {previewError}
              </p>
            ) : preview ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[12px] text-[var(--text-secondary)]">
                    <strong className="text-[var(--text-primary)]">
                      {preview.formulaLabelPT}
                    </strong>{" "}
                    · Base no mês de referência:{" "}
                    <span className="font-mono-ledger tabular-nums text-[var(--text-primary)]">
                      {formatMinor(preview.baseAmountMinor, currencyCode)}
                    </span>
                  </div>
                  <div className="text-[15px] font-semibold tabular-nums text-[var(--text-primary)]">
                    {formatMinor(preview.computedAmountMinor, currencyCode)}
                  </div>
                </div>

                {preview.awaitingBaseRevenue && (
                  <div className="flex items-center gap-2 text-[12px] text-[var(--flow-neutral)] bg-[var(--flow-neutral-bg)] border border-[var(--flow-neutral-border)] rounded-[var(--radius-xs)] px-2.5 py-1.5">
                    <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      <strong>Aguardando receita base no mês</strong> — a despesa será salva em{" "}
                      {formatMinor(0, currencyCode)} e atualizará automaticamente assim que houver receita no mês.
                    </span>
                  </div>
                )}

                {preview.contributors.length > 0 && (
                  <div className="text-[11px] text-[var(--text-muted)] border-t border-[var(--border-hairline)] pt-1.5 space-y-0.5">
                    {preview.contributors.slice(0, 3).map((c) => (
                      <div
                        key={c.entryId}
                        className="flex items-center justify-between gap-2"
                      >
                        <span className="truncate">
                          {c.description} ({formatCivilDateBR(c.competenceDate)})
                        </span>
                        <span className="tabular-nums shrink-0">
                          {c.originalCurrencyCode !== currencyCode
                            ? `${formatMinor(c.originalMinor, c.originalCurrencyCode)} → `
                            : ""}
                          {formatMinor(
                            c.contributionInExpenseCurrencyMinor,
                            currencyCode,
                          )}
                        </span>
                      </div>
                    ))}
                    {preview.contributors.length > 3 && (
                      <div>
                        + {preview.contributors.length - 3} outra(s) receita(s) na base
                      </div>
                    )}
                  </div>
                )}

                {preview.warnings.some((w) => w.code === "FX_RATE_MISSING") && (
                  <MissingFxBanner
                    warnings={preview.warnings}
                    targetCurrencyCode={currencyCode}
                  />
                )}
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2 text-[12px] text-[var(--text-muted)]">
                <span>
                  Informe percentual e receita base para visualizar o valor calculado antes de salvar.
                </span>
                <ToneBadge tone="neutral">Sem atrito</ToneBadge>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

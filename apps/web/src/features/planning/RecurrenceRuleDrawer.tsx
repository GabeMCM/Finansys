import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Calendar, Info, Trash2 } from "lucide-react";
import {
  CivilDate,
  CurrencyRegistry,
  generateRecurrenceSlots,
  type OccurrenceSlot,
} from "@finance/money";
import type {
  AccountNature,
  AmountMode,
  CategoryDto,
  CustomIntervalUnit,
  FinancialAccountDto,
  FinancialContextDto,
  IndexTargetType,
  PreviewIndexedExpenseResponse,
  RecurrenceEntryKind,
  RecurrenceFrequency,
  RecurrenceIndexationInput,
  RecurrenceRuleDto,
  ShortMonthPolicy,
  WeekendPolicy,
} from "@finance/contracts";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { planningApi } from "@/shared/api/services.ts";
import {
  humanizeUnknownError,
  humanizeWarningText,
} from "@/shared/errors/humanizeError.ts";
import {
  formatCivilDateBR,
  formatPercentageBpsBR,
  safeParsePercentageBps,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import { Button } from "@/shared/ui/Button.tsx";
import {
  CategorySubcategorySelector,
  useMergedInlineCategories,
} from "@/shared/ui/CategorySubcategorySelector.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { Drawer } from "@/shared/ui/Drawer.tsx";
import { formatRecurrenceDisplayHeader } from "@/shared/ui/entryDisplayLabel.ts";
import { HelpTip, LabelWithHelp } from "@/shared/ui/HelpTip.tsx";
import { PaymentMethodSelector } from "@/shared/ui/PaymentMethodSelector.tsx";
import { ProtectedFieldNotice } from "@/shared/ui/SafeDeleteConfirmModal.tsx";
import { IndexedExpenseConfigFields } from "./IndexedExpenseConfigFields.tsx";
import {
  ACCOUNT_NATURE_OPTIONS,
  WEEKDAY_PT,
} from "./planningLabels.ts";

type UiFrequencyGroup =
  | "DAILY"
  | "WEEKLY"
  | "BIWEEKLY"
  | "MONTHLY"
  | "BIMONTHLY"
  | "QUARTERLY"
  | "SEMIANNUAL"
  | "ANNUAL"
  | "CUSTOM";

function toUiFrequencyGroup(freq: RecurrenceFrequency): UiFrequencyGroup {
  if (freq === "BIWEEKLY_14D" || freq === "SEMI_MONTHLY") return "BIWEEKLY";
  return freq;
}

export function RecurrenceRuleDrawer({
  open,
  context,
  categories,
  accounts,
  editingRule,
  onClose,
  onSuccess,
  onRequestDelete,
}: {
  open: boolean;
  context: FinancialContextDto;
  categories: CategoryDto[];
  accounts: FinancialAccountDto[];
  editingRule: RecurrenceRuleDto | null;
  onClose: () => void;
  onSuccess: () => void;
  onRequestDelete?: (rule: RecurrenceRuleDto) => void;
}) {
  const { pushToast } = useToast();
  const availableCurrencies = useMemo(() => CurrencyRegistry.list(true), []);

  const [entryKind, setEntryKind] = useState<RecurrenceEntryKind>("EXPENSE");
  const [currencyCode, setCurrencyCode] = useState(context.defaultCurrencyCode);
  const [hasSettledOccurrences, setHasSettledOccurrences] = useState(false);
  const [accountNature, setAccountNature] =
    useState<AccountNature>("FIXED_CONTRACT");
  const [defaultAmountMinor, setDefaultAmountMinor] = useState<number | null>(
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
  const [indexedPreview, setIndexedPreview] =
    useState<PreviewIndexedExpenseResponse | null>(null);
  const [categoryId, setCategoryId] = useState("");
  const [subcategoryId, setSubcategoryId] = useState("");
  const [expectedAccountId, setExpectedAccountId] = useState("");
  const [expectedPaymentMethodId, setExpectedPaymentMethodId] = useState("");
  const [notes, setNotes] = useState("");

  // Frequência e Calendário (PD-01, PD-02)
  const [freqGroup, setFreqGroup] = useState<UiFrequencyGroup>("MONTHLY");
  const [biweeklyVariant, setBiweeklyVariant] = useState<
    "BIWEEKLY_14D" | "SEMI_MONTHLY"
  >("BIWEEKLY_14D");
  const [customIntervalUnit, setCustomIntervalUnit] =
    useState<CustomIntervalUnit>("MONTH");
  const [customIntervalValue, setCustomIntervalValue] = useState(2);
  const [nominalDay, setNominalDay] = useState(10);
  const [semiMonthlySecondDay, setSemiMonthlySecondDay] = useState(25);
  const [weekday, setWeekday] = useState(1);
  const [shortMonthPolicy, setShortMonthPolicy] =
    useState<ShortMonthPolicy>("LAST_CALENDAR_DAY");
  const [weekendPolicy, setWeekendPolicy] = useState<WeekendPolicy>("KEEP");
  const [startDate, setStartDate] = useState(() =>
    todayCivilDate(context.timezone)
  );
  const [endDate, setEndDate] = useState("");
  const [overwriteOverrides, setOverwriteOverrides] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const lastInitKeyRef = useRef<string | null>(null);
  const nominalDayManualRef = useRef(false);

  useEffect(() => {
    if (!open) {
      lastInitKeyRef.current = null;
      nominalDayManualRef.current = false;
      return;
    }
    const initKey = editingRule ? `EDIT:${editingRule.id}` : "CREATE";
    if (lastInitKeyRef.current === initKey) return;
    lastInitKeyRef.current = initKey;

    if (editingRule) {
      nominalDayManualRef.current = true;
      const ruleMode: AmountMode = editingRule.entryKind === "EXPENSE"
        ? editingRule.amountMode
        : "FIXED";
      setEntryKind(editingRule.entryKind);
      setCurrencyCode(editingRule.currencyCode);
      setHasSettledOccurrences(false);
      setAccountNature(editingRule.accountNature);
      setDefaultAmountMinor(editingRule.defaultAmountMinor);
      setAmountMode(ruleMode);
      if (ruleMode === "PERCENTAGE_OF_REVENUE" && editingRule.indexation) {
        setPercentageText(
          formatPercentageBpsBR(editingRule.indexation.percentageBps).replace(
            "%",
            "",
          ),
        );
        setIndexTargetType(editingRule.indexation.targetType);
        setBaseEntryId("");
        setBaseRecurrenceRuleId(
          editingRule.indexation.baseRecurrenceRuleId ?? "",
        );
        setBaseCategoryId(editingRule.indexation.baseCategoryId ?? "");
        setBaseSubcategoryId(editingRule.indexation.baseSubcategoryId ?? "");
      } else {
        setPercentageText("");
        setIndexTargetType("RECURRENCE_RULE");
        setBaseEntryId("");
        setBaseRecurrenceRuleId("");
        setBaseCategoryId("");
        setBaseSubcategoryId("");
      }
      setIndexedPreview(null);
      setCategoryId(editingRule.categoryId ?? "");
      setSubcategoryId(editingRule.subcategoryId ?? "");
      setExpectedAccountId(editingRule.expectedAccountId ?? "");
      setExpectedPaymentMethodId(editingRule.expectedPaymentMethodId ?? "");
      setNotes(editingRule.notes ?? "");
      setFreqGroup(toUiFrequencyGroup(editingRule.frequency));
      setBiweeklyVariant(
        editingRule.frequency === "SEMI_MONTHLY"
          ? "SEMI_MONTHLY"
          : "BIWEEKLY_14D",
      );
      setCustomIntervalUnit(editingRule.customIntervalUnit ?? "MONTH");
      setCustomIntervalValue(editingRule.customIntervalValue ?? 2);
      setNominalDay(
        editingRule.nominalDay ?? Number(editingRule.startDate.slice(8, 10)),
      );
      setSemiMonthlySecondDay(editingRule.semiMonthlySecondDay ?? 25);
      setWeekday(editingRule.weekday ?? 1);
      setShortMonthPolicy(editingRule.shortMonthPolicy);
      setWeekendPolicy(editingRule.weekendPolicy);
      setStartDate(editingRule.startDate);
      setEndDate(editingRule.endDate ?? "");
      setOverwriteOverrides(false);
    } else {
      nominalDayManualRef.current = false;
      const today = todayCivilDate(context.timezone);
      const dayNum = Number(today.slice(8, 10)) || 10;
      setEntryKind("EXPENSE");
      setCurrencyCode(context.defaultCurrencyCode);
      setHasSettledOccurrences(false);
      setAccountNature("FIXED_CONTRACT");
      setDefaultAmountMinor(null);
      setAmountMode("FIXED");
      setPercentageText("");
      setIndexTargetType("RECURRENCE_RULE");
      setBaseEntryId("");
      setBaseRecurrenceRuleId("");
      setBaseCategoryId("");
      setBaseSubcategoryId("");
      setIndexedPreview(null);
      setCategoryId("");
      setSubcategoryId("");
      setExpectedAccountId("");
      setExpectedPaymentMethodId("");
      setNotes("");
      setFreqGroup("MONTHLY");
      setBiweeklyVariant("BIWEEKLY_14D");
      setCustomIntervalUnit("MONTH");
      setCustomIntervalValue(2);
      setNominalDay(dayNum);
      setSemiMonthlySecondDay(dayNum <= 15 ? 30 : 15);
      setWeekday(1);
      setShortMonthPolicy("LAST_CALENDAR_DAY");
      setWeekendPolicy("KEEP");
      setStartDate(today);
      setEndDate("");
      setOverwriteOverrides(false);
    }
    setErrorMsg(null);
    setFieldErrors({});
  }, [open, editingRule, context.timezone, context.defaultCurrencyCode]);

  useEffect(() => {
    if (!open || !editingRule) return;
    let cancelled = false;
    void planningApi
      .getRecurrenceDetail(editingRule.id)
      .then((res) => {
        if (cancelled) return;
        const settled = res.data.occurrences.some(
          (o) =>
            o.settledAmountMinor > 0 ||
            o.effectiveStatus === "SETTLED" ||
            o.effectiveStatus === "PARTIALLY_SETTLED",
        );
        setHasSettledOccurrences(settled);
      })
      .catch(() => {
        // Mantém fallback conservador
      });
    return () => {
      cancelled = true;
    };
  }, [open, editingRule]);

  const canEditStructural = !editingRule || !hasSettledOccurrences;

  const effectiveFrequency: RecurrenceFrequency = freqGroup === "BIWEEKLY"
    ? biweeklyVariant
    : freqGroup;

  const activeAccounts = useMemo(
    () => accounts.filter((a) => a.status === "ACTIVE"),
    [accounts],
  );

  const {
    categories: mergedCategories,
    registerCreatedCategory: registerCreatedRecCategory,
  } = useMergedInlineCategories(categories);

  const filteredCategories = useMemo(() => {
    const nature = entryKind === "INCOME" ? "INCOME" : "EXPENSE";
    return mergedCategories.filter((c) => c.isActive && c.nature === nature);
  }, [mergedCategories, entryKind]);

  const parentCategories = useMemo(
    () => filteredCategories.filter((c) => !c.parentId),
    [filteredCategories],
  );

  useEffect(() => {
    if (!open || !canEditStructural) return;
    if (entryKind === "PLANNED_RESERVE") return;
    if (
      !categoryId || !parentCategories.some((c) => c.id === categoryId)
    ) {
      setCategoryId(parentCategories[0]?.id ?? "");
      setSubcategoryId("");
    }
  }, [open, canEditStructural, entryKind, categoryId, parentCategories]);

  const usesNominalDay =
    effectiveFrequency === "SEMI_MONTHLY" ||
    effectiveFrequency === "MONTHLY" ||
    effectiveFrequency === "BIMONTHLY" ||
    effectiveFrequency === "QUARTERLY" ||
    effectiveFrequency === "SEMIANNUAL" ||
    effectiveFrequency === "ANNUAL" ||
    (effectiveFrequency === "CUSTOM" && customIntervalUnit === "MONTH");

  // Prévia determinística em tempo real das próximas 6 ocorrências (Sem Date Drift)
  const previewDates: { slot: OccurrenceSlot; note: string | null }[] = useMemo(
    () => {
      try {
        const start = CivilDate.parse(startDate);
        const rawEnd = endDate ? CivilDate.parse(endDate) : null;
        const horizonEnd = start.addMonths(72);
        const rangeEnd = rawEnd && rawEnd.isBefore(horizonEnd)
          ? rawEnd
          : horizonEnd;

        const slots = generateRecurrenceSlots(
          {
            frequency: effectiveFrequency,
            customIntervalUnit:
              effectiveFrequency === "CUSTOM" ? customIntervalUnit : null,
            customIntervalValue:
              effectiveFrequency === "CUSTOM" ? customIntervalValue : null,
            nominalDay: usesNominalDay ? nominalDay : null,
            semiMonthlySecondDay: effectiveFrequency === "SEMI_MONTHLY"
              ? semiMonthlySecondDay
              : null,
            weekday: effectiveFrequency === "WEEKLY" ? weekday : null,
            shortMonthPolicy,
            weekendPolicy,
            startDate: start,
            endDate: rawEnd,
          },
          start,
          rangeEnd,
        ).slice(0, 6);

        return slots.map((slot) => {
          const dueStr = slot.dueDate.toString();
          const nomStr = slot.nominalDate.toString();
          const notesParts: string[] = [];
          if (usesNominalDay && slot.nominalDate.day < nominalDay) {
            notesParts.push("mês curto");
          }
          if (dueStr !== nomStr) {
            const dow = slot.nominalDate.dayOfWeek();
            const fromDow = dow === 6 ? "sáb" : dow === 0 ? "dom" : "";
            const targetDow = slot.dueDate.dayOfWeek();
            const toDow = targetDow === 5
              ? "sex"
              : targetDow === 1
              ? "seg"
              : "";
            if (fromDow && toDow) {
              notesParts.push(`${fromDow} → ${toDow}`);
            } else {
              notesParts.push("dia útil");
            }
          }
          return {
            slot,
            note: notesParts.length > 0 ? notesParts.join(" · ") : null,
          };
        });
      } catch {
        return [];
      }
    },
    [
      startDate,
      endDate,
      effectiveFrequency,
      customIntervalUnit,
      customIntervalValue,
      usesNominalDay,
      nominalDay,
      semiMonthlySecondDay,
      weekday,
      shortMonthPolicy,
      weekendPolicy,
    ],
  );

  const isIndexedExpense =
    entryKind === "EXPENSE" && amountMode === "PERCENTAGE_OF_REVENUE";

  const selectedSubcategoryObj = useMemo(
    () => mergedCategories.find((c) => c.id === subcategoryId) ?? null,
    [mergedCategories, subcategoryId],
  );

  const allowsMultipleMonthlyForSub =
    !subcategoryId || Boolean(selectedSubcategoryObj?.allowMultipleMonthlyEntries);

  const isSubmonthlyFrequency =
    effectiveFrequency === "DAILY" ||
    effectiveFrequency === "WEEKLY" ||
    effectiveFrequency === "BIWEEKLY_14D" ||
    effectiveFrequency === "SEMI_MONTHLY" ||
    (effectiveFrequency === "CUSTOM" &&
      ((customIntervalUnit === "DAY" && customIntervalValue < 28) ||
        (customIntervalUnit === "WEEK" && customIntervalValue < 4)));

  const hasSubmonthlySubcategoryConflict =
    canEditStructural &&
    entryKind !== "PLANNED_RESERVE" &&
    Boolean(subcategoryId) &&
    !allowsMultipleMonthlyForSub &&
    isSubmonthlyFrequency;

  // BUG-01: Aviso preventivo inline quando Data inicial > dia de vencimento pula o 1º mês
  const startDateMonthSkippedInfo = useMemo(() => {
    if (!canEditStructural || !usesNominalDay || startDate.length !== 10) {
      return null;
    }
    if (previewDates.length === 0) return null;
    const startYm = startDate.slice(0, 7);
    const firstSlotYm = previewDates[0].slot.nominalDate.toString().slice(0, 7);
    if (firstSlotYm <= startYm) return null;

    const firstSlotFormatted = formatCivilDateBR(
      previewDates[0].slot.dueDate.toString(),
    );
    const startMonthFormatted = `${startDate.slice(5, 7)}/${startDate.slice(0, 4)}`;
    const firstSlotMonthFormatted = `${firstSlotYm.slice(5, 7)}/${firstSlotYm.slice(0, 4)}`;
    return {
      startMonthFormatted,
      firstSlotMonthFormatted,
      firstSlotFormatted,
      suggestedStartDate: `${startYm}-01`,
    };
  }, [canEditStructural, usesNominalDay, startDate, previewDates]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setFieldErrors({});

    if (hasSubmonthlySubcategoryConflict) {
      setErrorMsg(
        'Recorrências diárias, semanais ou quinzenais geram mais de um lançamento por mês e não podem usar subcategoria específica única. Use a categoria Geral, ative "Permitir vários lançamentos no mesmo mês" na subcategoria ou escolha frequência mensal ou superior.',
      );
      return;
    }

    let resolvedIndexation: RecurrenceIndexationInput | null = null;
    if (isIndexedExpense) {
      const parsedBps = safeParsePercentageBps(percentageText);
      if (parsedBps === null) {
        setFieldErrors({
          percentage: "Informe um percentual válido entre 0,01% e 100,00%.",
        });
        return;
      }
      if (indexTargetType === "RECURRENCE_RULE") {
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
    } else if (defaultAmountMinor === null || defaultAmountMinor < 0) {
      setFieldErrors({
        defaultAmountMinor: "Informe o valor padrão da recorrência.",
      });
      return;
    }

    if (entryKind !== "PLANNED_RESERVE" && !categoryId) {
      setFieldErrors({
        categoryId: "Selecione uma categoria para classificar o orçamento.",
      });
      return;
    }
    if (endDate && endDate < startDate) {
      setFieldErrors({
        endDate: "A data final não pode ser anterior à data inicial.",
      });
      return;
    }

    setSubmitting(true);
    try {
      if (editingRule) {
        const { data, warnings: ruleWarnings } = await planningApi.updateRecurrence(
          editingRule.id,
          {
            ...(canEditStructural
              ? {
                  entryKind,
                  currencyCode,
                  frequency: effectiveFrequency,
                  customIntervalUnit:
                    effectiveFrequency === "CUSTOM" ? customIntervalUnit : null,
                  customIntervalValue:
                    effectiveFrequency === "CUSTOM" ? customIntervalValue : null,
                  nominalDay: usesNominalDay ? nominalDay : null,
                  semiMonthlySecondDay:
                    effectiveFrequency === "SEMI_MONTHLY"
                      ? semiMonthlySecondDay
                      : null,
                  weekday: effectiveFrequency === "WEEKLY" ? weekday : null,
                  startDate,
                }
              : {}),
            accountNature,
            defaultAmountMinor: isIndexedExpense
              ? undefined
              : (defaultAmountMinor ?? 0),
            amountMode: (canEditStructural ? entryKind : editingRule.entryKind) === "EXPENSE"
              ? (isIndexedExpense ? "PERCENTAGE_OF_REVENUE" : "FIXED")
              : undefined,
            indexation: (canEditStructural ? entryKind : editingRule.entryKind) === "EXPENSE"
              ? (isIndexedExpense ? resolvedIndexation : null)
              : undefined,
            expectedAccountId: expectedAccountId || null,
            expectedPaymentMethodId: expectedAccountId
              ? expectedPaymentMethodId || null
              : null,
            categoryId: categoryId || undefined,
            subcategoryId: subcategoryId || null,
            shortMonthPolicy,
            weekendPolicy,
            endDate: endDate || null,
            notes: notes.trim() || null,
            overwriteFutureManualOverrides: overwriteOverrides,
          },
        );
        const updatedMsg = `${data.updatedCount} ocorrência(s) em aberto atualizadas.`;
        const generatedMsg = data.generatedCount > 0
          ? ` ${data.generatedCount} nova(s) ocorrência(s) gerada(s).`
          : "";
        const conflictMsg = data.skippedConflictCount > 0
          ? ` ${data.skippedConflictCount} ocorrência(s) ignorada(s) por conflito de subcategoria no mês.`
          : "";
        const skippedMsg = data.skippedManualOverridesCount > 0
          ? ` ${data.skippedManualOverridesCount} ajuste(s) manual(is) futuro(s) preservados.`
          : "";
        for (const warn of ruleWarnings ?? []) {
          if (
            warn.code === "INDEXED_EXPENSE_ZERO_BASE" ||
            warn.code === "FX_RATE_MISSING"
          ) {
            pushToast({
              tone: "warning",
              message: humanizeWarningText(warn),
            });
          }
        }
        pushToast({
          tone: "success",
          title: "Regra recorrente atualizada",
          message: `${updatedMsg}${generatedMsg}${conflictMsg}${skippedMsg}`,
        });
      } else {
        const { warnings: ruleWarnings } = await planningApi.createRecurrence(
          context.id,
          {
            entryKind,
            accountNature,
            defaultAmountMinor: isIndexedExpense
              ? (indexedPreview?.computedAmountMinor ?? undefined)
              : (defaultAmountMinor ?? 0),
            amountMode: isIndexedExpense ? "PERCENTAGE_OF_REVENUE" : "FIXED",
            indexation: isIndexedExpense ? resolvedIndexation : null,
            currencyCode,
            frequency: effectiveFrequency,
            customIntervalUnit:
              effectiveFrequency === "CUSTOM" ? customIntervalUnit : null,
            customIntervalValue:
              effectiveFrequency === "CUSTOM" ? customIntervalValue : null,
            nominalDay: usesNominalDay ? nominalDay : null,
            semiMonthlySecondDay: effectiveFrequency === "SEMI_MONTHLY"
              ? semiMonthlySecondDay
              : null,
            weekday: effectiveFrequency === "WEEKLY" ? weekday : null,
            shortMonthPolicy,
            weekendPolicy,
            startDate,
            endDate: endDate || null,
            expectedAccountId: expectedAccountId || null,
            expectedPaymentMethodId: expectedAccountId
              ? expectedPaymentMethodId || null
              : null,
            categoryId: categoryId || null,
            subcategoryId: subcategoryId || null,
            notes: notes.trim() || null,
            generateForActiveCycles: true,
          },
        );
        for (const warn of ruleWarnings ?? []) {
          if (
            warn.code === "INDEXED_EXPENSE_ZERO_BASE" ||
            warn.code === "FX_RATE_MISSING"
          ) {
            pushToast({
              tone: "warning",
              message: humanizeWarningText(warn),
            });
          }
        }
        pushToast({
          tone: "success",
          title: "Recorrência cadastrada",
          message:
            "Ocorrências futuras geradas respeitando a janela operacional do contexto.",
        });
      }
      onSuccess();
      onClose();
    } catch (err) {
      const h = humanizeUnknownError(err);
      setErrorMsg(h.message);
      setFieldErrors(h.fieldErrors);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={editingRule ? "Editar regra recorrente" : "Nova recorrência"}
      subtitle={(() => {
        if (!editingRule) return `${context.name} (${currencyCode})`;
        const header = formatRecurrenceDisplayHeader(
          editingRule,
          mergedCategories,
        );
        return header.isAutoDerived
          ? `${context.name} (${currencyCode})`
          : `${context.name} (${currencyCode}) · ${header.title}`;
      })()}
      widthClass="w-full sm:w-[500px]"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div>
            {editingRule && onRequestDelete && (
              <Button
                variant="danger"
                size="sm"
                iconLeft={<Trash2 className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => {
                  onClose();
                  onRequestDelete(editingRule);
                }}
              >
                Excluir definitivamente
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={submitting}
              disabled={hasSubmonthlySubcategoryConflict}
              onClick={(e) => void handleSubmit(e)}
            >
              {editingRule ? "Salvar alterações na série" : "Salvar recorrência"}
            </Button>
          </div>
        </div>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
        {/* Bloco 1: Definição Financeira */}
        <section className="space-y-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
            1. Definição Financeira
          </h3>

          {canEditStructural ? (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <span className="text-[12px] font-medium text-[var(--text-secondary)]">
                  Tipo da recorrência
                </span>
                <HelpTip topicId="recurrence.entryKind" />
              </div>
              <div
                role="radiogroup"
                aria-label="Tipo da recorrência"
                className="grid grid-cols-3 gap-1 p-1 bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] rounded-[var(--radius-sm)]"
              >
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
                    role="radio"
                    aria-checked={entryKind === opt.id}
                    onClick={() => {
                      setEntryKind(opt.id);
                      if (opt.id !== "EXPENSE") {
                        setAmountMode("FIXED");
                      }
                      setFieldErrors({});
                    }}
                    className={`py-1.5 px-2 text-[12px] font-medium rounded-[4px] cursor-pointer transition-colors ${
                      entryKind === opt.id
                        ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <ProtectedFieldNotice message="Tipo, moeda, frequência e data inicial ficam bloqueados porque esta recorrência já possui ocorrências liquidadas." />
          )}

          {canEditStructural && (
            <div>
              <label
                htmlFor="rec-currency"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                Moeda
              </label>
              <select
                id="rec-currency"
                value={currencyCode}
                onChange={(e) => setCurrencyCode(e.target.value)}
                className="ledger-input text-[13px] font-mono-ledger"
              >
                {availableCurrencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} · {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {entryKind === "PLANNED_RESERVE" && (
            <div className="p-2.5 rounded-[var(--radius-xs)] bg-[var(--flow-neutral-bg)] border border-[var(--flow-neutral-border)] text-[12px] text-[var(--flow-neutral)]">
              Planejamento de reserva recorrente aparece como destinação
              informativa no orçamento anual sem contabilizar como despesa no
              DRE.
            </div>
          )}

          {entryKind === "EXPENSE" && (
            <IndexedExpenseConfigFields
              contextId={context.id}
              currencyCode={currencyCode}
              competenceDate={startDate}
              allowEntryTarget={false}
              excludeRecurrenceRuleId={editingRule?.id}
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
              idPrefix="rec-idx"
            />
          )}

          <div
            className={`grid grid-cols-1 ${
              isIndexedExpense ? "" : "sm:grid-cols-2"
            } gap-3`}
          >
            {!isIndexedExpense && (
              <CurrencyInput
                id="rec-amount"
                label="Valor padrão"
                helpId="entry.amount"
                required
                allowZero
                currencyCode={currencyCode}
                valueMinor={defaultAmountMinor}
                onChangeMinor={setDefaultAmountMinor}
                error={fieldErrors.defaultAmountMinor}
              />
            )}

            <div>
              <LabelWithHelp
                htmlFor="rec-nature"
                label="Como estimar no próximo ano"
                topicId="recurrence.accountNature"
              />
              <select
                id="rec-nature"
                value={accountNature}
                onChange={(e) =>
                  setAccountNature(e.target.value as AccountNature)}
                className="ledger-input text-[13px]"
              >
                {ACCOUNT_NATURE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <p className="text-[11px] text-[var(--text-secondary)] bg-[var(--bg-surface-subtle)] px-2.5 py-2 rounded-[var(--radius-xs)] border border-[var(--border-hairline)]">
            {ACCOUNT_NATURE_OPTIONS.find((o) => o.value === accountNature)?.hint}
          </p>

          <div className="space-y-1.5">
            <CategorySubcategorySelector
              contextId={context.id}
              contextName={context.name}
              nature={entryKind === "INCOME" ? "INCOME" : "EXPENSE"}
              categories={mergedCategories}
              categoryId={categoryId}
              subcategoryId={subcategoryId}
              onChangeCategoryId={(nextId) => {
                setCategoryId(nextId);
                setSubcategoryId("");
              }}
              onChangeSubcategoryId={setSubcategoryId}
              onCategoryCreated={registerCreatedRecCategory}
              categorySelectId="rec-cat"
              subcategorySelectId="rec-subcat"
              categoryLabel="Categoria"
              subcategoryLabel="Subcategoria (opcional)"
              categoryHelpId="entry.categoryAsTitle"
              emptySubcategoryOptionLabel="Nenhuma"
              emptyCategoryOptionLabel={
                entryKind === "PLANNED_RESERVE"
                  ? "Sem categoria (opcional)"
                  : undefined
              }
              required={entryKind !== "PLANNED_RESERVE"}
              hideCreateButtons={entryKind === "PLANNED_RESERVE"}
              subcategoryHelpId="entry.subcategoryMonthlyUniqueness"
              categoryError={fieldErrors.categoryId}
            />
            {Boolean(subcategoryId) &&
              Boolean(selectedSubcategoryObj?.allowMultipleMonthlyEntries) &&
              entryKind !== "PLANNED_RESERVE" && (
              <p
                role="note"
                className="text-[11px] text-[var(--accent-primary)] flex items-center gap-1.5"
              >
                <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Subcategoria múltipla: permite regras diárias, semanais,
                  quinzenais e mais de uma ocorrência no mesmo mês.
                </span>
              </p>
            )}
            {hasSubmonthlySubcategoryConflict && (
              <div
                role="status"
                className="p-2.5 rounded-[var(--radius-sm)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] text-[12px] text-[var(--semantic-warning)] space-y-2"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle
                    className="w-4 h-4 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>
                    Recorrências diárias, semanais ou quinzenais geram mais de
                    um lançamento no mesmo mês, o que conflita com a regra de 1
                    lançamento mensal por subcategoria. Deixe a subcategoria em{" "}
                    <strong>Nenhuma (Geral)</strong>, ative{" "}
                    <strong>Permitir vários lançamentos no mesmo mês</strong>{" "}
                    nesta subcategoria ou escolha frequência mensal ou superior.
                  </span>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSubcategoryId("");
                    setErrorMsg(null);
                  }}
                >
                  Usar categoria Geral
                </Button>
              </div>
            )}
            {(() => {
              const editingHeader = editingRule
                ? formatRecurrenceDisplayHeader(editingRule, mergedCategories)
                : null;
              if (
                editingRule &&
                editingHeader &&
                !editingHeader.isAutoDerived
              ) {
                return (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Identificação histórica preservada:{" "}
                    <strong className="text-[var(--text-secondary)]">
                      {editingHeader.title}
                    </strong>
                  </p>
                );
              }
              if (!categoryId && entryKind !== "PLANNED_RESERVE") return null;
              const cat = categoryId
                ? mergedCategories.find((c) => c.id === categoryId)
                : undefined;
              const sub =
                categoryId && subcategoryId
                  ? mergedCategories.find((c) => c.id === subcategoryId)
                  : undefined;
              const derivedLabel = categoryId
                ? sub
                  ? `${cat?.name ?? "Categoria"} · ${sub.name}`
                  : (cat?.name ?? "Categoria")
                : "Reserva planejada";
              return (
                <p className="text-[11px] text-[var(--text-muted)]">
                  Identificação na série:{" "}
                  <strong className="text-[var(--text-secondary)]">
                    {derivedLabel}
                  </strong>
                </p>
              );
            })()}
          </div>

          <div>
            <LabelWithHelp
              htmlFor="rec-account"
              label="Conta / Banco previsto (opcional)"
              topicId="recurrence.expectedAccount"
            />
            <select
              id="rec-account"
              value={expectedAccountId}
              onChange={(e) => setExpectedAccountId(e.target.value)}
              className="ledger-input text-[13px]"
            >
              <option value="">Definir ao pagar / receber</option>
              {activeAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({acc.currencyCode})
                </option>
              ))}
            </select>
          </div>

          {expectedAccountId && (
            <PaymentMethodSelector
              contextId={context.id}
              accountId={expectedAccountId}
              accountName={
                activeAccounts.find((a) => a.id === expectedAccountId)?.name
              }
              value={expectedPaymentMethodId}
              onChange={setExpectedPaymentMethodId}
              label="Forma de pagamento prevista (opcional)"
              allowEmptyOption
              emptyOptionLabel="Definir ao pagar / receber"
              helpId="entry.paymentMethod"
              selectId="rec-expected-pm"
            />
          )}
        </section>

        {/* Bloco 2: Frequência e Calendário Civil */}
        <section className="pt-4 border-t border-[var(--border-hairline)] space-y-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
            2. Frequência &amp; Calendário Civil
          </h3>

          {canEditStructural && (
            <div>
              <LabelWithHelp
                htmlFor="rec-freq"
                label="Frequência"
                topicId="recurrence.frequencyBiweekly"
              />
              <select
                id="rec-freq"
                value={freqGroup}
                onChange={(e) =>
                  setFreqGroup(e.target.value as UiFrequencyGroup)}
                className="ledger-input text-[13px]"
              >
                <option value="MONTHLY">Mensal</option>
                <option value="BIWEEKLY">Quinzenal</option>
                <option value="WEEKLY">Semanal</option>
                <option value="DAILY">Diária</option>
                <option value="BIMONTHLY">Bimestral</option>
                <option value="QUARTERLY">Trimestral</option>
                <option value="SEMIANNUAL">Semestral</option>
                <option value="ANNUAL">Anual</option>
                <option value="CUSTOM">Personalizada</option>
              </select>
            </div>
          )}

          {canEditStructural && freqGroup === "BIWEEKLY" && (
            <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] space-y-2">
              <span className="block text-[12px] font-semibold text-[var(--text-primary)]">
                Como funciona sua quinzena?
              </span>
              <label className="flex items-start gap-2 text-[12px] cursor-pointer">
                <input
                  type="radio"
                  name="biweekly-mode"
                  checked={biweeklyVariant === "BIWEEKLY_14D"}
                  onChange={() => setBiweeklyVariant("BIWEEKLY_14D")}
                  className="mt-0.5 accent-[var(--accent-primary)]"
                />
                <span>
                  <strong>A cada 14 dias corridos</strong> (semanas alternadas —
                  26 ocorrências ao ano)
                </span>
              </label>
              <label className="flex items-start gap-2 text-[12px] cursor-pointer">
                <input
                  type="radio"
                  name="biweekly-mode"
                  checked={biweeklyVariant === "SEMI_MONTHLY"}
                  onChange={() => setBiweeklyVariant("SEMI_MONTHLY")}
                  className="mt-0.5 accent-[var(--accent-primary)]"
                />
                <span>
                  <strong>2 vezes por mês em dias fixos</strong> (24
                  ocorrências ao ano, ex.: dia 15 e dia 30)
                </span>
              </label>
            </div>
          )}

          {canEditStructural && freqGroup === "CUSTOM" && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="rec-cust-val"
                  className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                >
                  Repetir a cada
                </label>
                <input
                  id="rec-cust-val"
                  type="number"
                  min={1}
                  max={366}
                  value={customIntervalValue}
                  onChange={(e) =>
                    setCustomIntervalValue(Math.max(1, Number(e.target.value)))}
                  className="ledger-input tabular-nums"
                />
              </div>
              <div>
                <label
                  htmlFor="rec-cust-unit"
                  className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                >
                  Unidade
                </label>
                <select
                  id="rec-cust-unit"
                  value={customIntervalUnit}
                  onChange={(e) =>
                    setCustomIntervalUnit(e.target.value as CustomIntervalUnit)}
                  className="ledger-input text-[13px]"
                >
                  <option value="DAY">Dia(s)</option>
                  <option value="WEEK">Semana(s)</option>
                  <option value="MONTH">Mês(es)</option>
                </select>
              </div>
            </div>
          )}

          {canEditStructural && freqGroup === "WEEKLY" && (
            <div>
              <label
                htmlFor="rec-weekday"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                Dia da semana
              </label>
              <select
                id="rec-weekday"
                value={weekday}
                onChange={(e) => setWeekday(Number(e.target.value))}
                className="ledger-input text-[13px]"
              >
                {WEEKDAY_PT.map((label, idx) => (
                  <option key={label} value={idx}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {canEditStructural && usesNominalDay && (
            <div
              className={`grid gap-3 ${
                effectiveFrequency === "SEMI_MONTHLY"
                  ? "grid-cols-2"
                  : "grid-cols-1 sm:grid-cols-2"
              }`}
            >
              <div>
                <LabelWithHelp
                  htmlFor="rec-nom-day"
                  label={
                    effectiveFrequency === "SEMI_MONTHLY"
                      ? "1º dia do mês"
                      : "Dia padrão de vencimento"
                  }
                  topicId="recurrence.nominalDayShortMonth"
                  labelClassName="block text-[12px] font-medium text-[var(--text-secondary)]"
                />
                <input
                  id="rec-nom-day"
                  type="number"
                  min={1}
                  max={31}
                  value={nominalDay}
                  onChange={(e) => {
                    nominalDayManualRef.current = true;
                    setNominalDay(
                      Math.min(31, Math.max(1, Number(e.target.value) || 1)),
                    );
                  }}
                  className="ledger-input tabular-nums"
                />
              </div>

              {effectiveFrequency === "SEMI_MONTHLY" && (
                <div>
                  <label
                    htmlFor="rec-semi-day"
                    className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                  >
                    2º dia do mês
                  </label>
                  <input
                    id="rec-semi-day"
                    type="number"
                    min={1}
                    max={31}
                    value={semiMonthlySecondDay}
                    onChange={(e) =>
                      setSemiMonthlySecondDay(
                        Math.min(31, Math.max(1, Number(e.target.value) || 1)),
                      )}
                    className="ledger-input tabular-nums"
                  />
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <LabelWithHelp
                htmlFor="rec-start"
                label="Data inicial"
                topicId="recurrence.dateRange"
                labelClassName="block text-[12px] font-medium text-[var(--text-secondary)]"
              />
              <input
                id="rec-start"
                type="date"
                value={startDate}
                disabled={!canEditStructural}
                onChange={(e) => {
                  const val = e.target.value;
                  setStartDate(val);
                  if (
                    canEditStructural &&
                    !nominalDayManualRef.current &&
                    val.length === 10
                  ) {
                    const d = Number(val.slice(8, 10));
                    if (d >= 1 && d <= 31) setNominalDay(d);
                  }
                }}
                className="ledger-input font-mono-ledger text-[13px]"
              />
            </div>

            <div>
              <LabelWithHelp
                htmlFor="rec-end"
                label="Data final (opcional)"
                topicId="recurrence.dateRange"
                labelClassName="block text-[12px] font-medium text-[var(--text-secondary)]"
              />
              <input
                id="rec-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="ledger-input font-mono-ledger text-[13px]"
              />
              {fieldErrors.endDate && (
                <p className="mt-1 text-[12px] text-[var(--semantic-expense)]">
                  {fieldErrors.endDate}
                </p>
              )}
            </div>
          </div>

          {startDateMonthSkippedInfo && (
            <div
              role="status"
              data-testid="start-date-after-nominal-day-warning"
              className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] text-[12px] text-[var(--semantic-warning)] space-y-2"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle
                  className="w-4 h-4 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>
                  Atenção ao 1º mês: como a Data inicial (
                  <strong>{formatCivilDateBR(startDate)}</strong>) já passou do
                  dia de vencimento escolhido (<strong>dia {nominalDay}</strong>
                  ), a primeira ocorrência será gerada apenas em{" "}
                  <strong>
                    {startDateMonthSkippedInfo.firstSlotMonthFormatted}
                  </strong>{" "}
                  ({startDateMonthSkippedInfo.firstSlotFormatted}).
                </span>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  nominalDayManualRef.current = true;
                  setStartDate(startDateMonthSkippedInfo.suggestedStartDate);
                }}
              >
                Ajustar início para{" "}
                {formatCivilDateBR(startDateMonthSkippedInfo.suggestedStartDate)}
                {" "}e incluir {startDateMonthSkippedInfo.startMonthFormatted}
              </Button>
            </div>
          )}

          {usesNominalDay && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <span className="block text-[12px] font-medium text-[var(--text-primary)]">
                  Quando o mês for menor (fev/30 dias)
                </span>
                <HelpTip topicId="recurrence.nominalDayShortMonth" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="flex items-start gap-2 p-2.5 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] text-[12px] cursor-pointer">
                  <input
                    type="radio"
                    name="short-month-policy"
                    checked={shortMonthPolicy === "LAST_CALENDAR_DAY"}
                    onChange={() => setShortMonthPolicy("LAST_CALENDAR_DAY")}
                    className="mt-0.5 accent-[var(--accent-primary)]"
                  />
                  <span>
                    <strong>Último dia corrido</strong>
                    <span className="block text-[11px] text-[var(--text-muted)]">
                      Ajusta em fevereiro e retorna ao dia original depois.
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2 p-2.5 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] text-[12px] cursor-pointer">
                  <input
                    type="radio"
                    name="short-month-policy"
                    checked={shortMonthPolicy === "LAST_BUSINESS_DAY"}
                    onChange={() => setShortMonthPolicy("LAST_BUSINESS_DAY")}
                    className="mt-0.5 accent-[var(--accent-primary)]"
                  />
                  <span>
                    <strong>Último dia útil</strong>
                    <span className="block text-[11px] text-[var(--text-muted)]">
                      Considera segunda a sexta-feira.
                    </span>
                  </span>
                </label>
              </div>
            </div>
          )}

          <div>
            <LabelWithHelp
              htmlFor="rec-weekend-policy"
              label="Se o vencimento cair em sábado ou domingo"
              topicId="recurrence.weekendPolicy"
              labelClassName="block text-[12px] font-medium text-[var(--text-primary)]"
            />
            <select
              id="rec-weekend-policy"
              value={weekendPolicy}
              onChange={(e) =>
                setWeekendPolicy(e.target.value as WeekendPolicy)}
              className="ledger-input text-[13px]"
            >
              <option value="KEEP">Manter a data original</option>
              <option value="PREVIOUS_FRIDAY">
                Antecipar para sexta-feira
              </option>
              <option value="NEXT_MONDAY">Postergar para segunda-feira</option>
            </select>
            <p className="mt-1.5 flex items-start gap-1.5 text-[11px] text-[var(--text-secondary)]">
              <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                Dias úteis consideram segunda a sexta-feira (não considera
                feriados locais; você pode ajustar qualquer ocorrência
                individual com &ldquo;Apenas esta&rdquo;).
              </span>
            </p>
          </div>
        </section>

        {/* Bloco 3: Prévia das próximas 6 ocorrências */}
        {!editingRule && previewDates.length > 0 && (
          <section className="pt-4 border-t border-[var(--border-hairline)] space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
              <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
              3. Prévia das próximas {previewDates.length} datas (sem deriva)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {previewDates.map((item) => (
                <div
                  key={item.slot.occurrenceKey}
                  className="px-2.5 py-2 rounded-[var(--radius-xs)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)]"
                >
                  <div className="font-mono-ledger text-[12px] font-medium text-[var(--text-primary)]">
                    {formatCivilDateBR(item.slot.dueDate.toString())}
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)] truncate">
                    {item.note ?? "Data nominal exata"}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {editingRule && (
          <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] space-y-2">
            <label className="flex items-start gap-2 text-[12px] text-[var(--text-primary)] cursor-pointer">
              <input
                type="checkbox"
                checked={overwriteOverrides}
                onChange={(e) => setOverwriteOverrides(e.target.checked)}
                className="mt-0.5 accent-[var(--accent-primary)]"
              />
              <span>
                Sobrescrever também ocorrências futuras com ajuste manual prévio
                (desmarcado por padrão para proteger exceções pontuais)
              </span>
            </label>
          </div>
        )}

        <div>
          <label
            htmlFor="rec-notes"
            className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
          >
            Observações (opcional)
          </label>
          <textarea
            id="rec-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Detalhes úteis sobre reajuste ou vencimento"
            className="ledger-input min-h-[56px] text-[13px]"
          />
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] border border-[var(--semantic-expense-border)] text-[13px] text-[var(--semantic-expense)]"
          >
            {errorMsg}
          </div>
        )}
      </form>
    </Drawer>
  );
}

import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CalendarClock, Info, Trash2 } from "lucide-react";
import {
  CivilDate,
  CurrencyRegistry,
  generateRecurrenceSlots,
  InstallmentSplitter,
} from "@finance/money";
import type {
  CategoryDto,
  CommitmentDirection,
  CommitmentType,
  CustomIntervalUnit,
  FinancialAccountDto,
  FinancialContextDto,
  ShortMonthPolicy,
  WeekendPolicy,
} from "@finance/contracts";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import {
  type FinancialCommitmentViewDto,
  planningApi,
} from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  formatCivilDateBR,
  formatMinor,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import { Button } from "@/shared/ui/Button.tsx";
import {
  CategorySubcategorySelector,
  useMergedInlineCategories,
} from "@/shared/ui/CategorySubcategorySelector.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { Drawer } from "@/shared/ui/Drawer.tsx";
import { HelpTip, LabelWithHelp } from "@/shared/ui/HelpTip.tsx";
import { PaymentMethodSelector } from "@/shared/ui/PaymentMethodSelector.tsx";
import { ProtectedFieldNotice } from "@/shared/ui/SafeDeleteConfirmModal.tsx";

type CommitmentFreqOption =
  | "MONTHLY"
  | "BIWEEKLY_14D"
  | "SEMI_MONTHLY"
  | "BIMONTHLY"
  | "QUARTERLY"
  | "SEMIANNUAL"
  | "ANNUAL"
  | "CUSTOM";

export function CommitmentDrawer({
  open,
  context,
  categories,
  accounts,
  editingCommitment = null,
  onClose,
  onSuccess,
  onRequestDelete,
}: {
  open: boolean;
  context: FinancialContextDto;
  categories: CategoryDto[];
  accounts: FinancialAccountDto[];
  editingCommitment?: FinancialCommitmentViewDto | null;
  onClose: () => void;
  onSuccess: () => void;
  onRequestDelete?: (commitment: FinancialCommitmentViewDto) => void;
}) {
  const { pushToast } = useToast();
  const isEditing = Boolean(editingCommitment);
  const availableCurrencies = useMemo(() => CurrencyRegistry.list(true), []);

  const [commitmentType, setCommitmentType] =
    useState<CommitmentType>("FINANCING");
  const [direction, setDirection] = useState<CommitmentDirection>("PAYABLE");
  const [currencyCode, setCurrencyCode] = useState(context.defaultCurrencyCode);
  const [hasPaidInstallments, setHasPaidInstallments] = useState(false);
  const [name, setName] = useState("");
  const [totalAmountMinor, setTotalAmountMinor] = useState<number | null>(null);
  const [installmentsCount, setInstallmentsCount] = useState(12);
  const [frequency, setFrequency] = useState<CommitmentFreqOption>("MONTHLY");
  const [customIntervalUnit, setCustomIntervalUnit] =
    useState<CustomIntervalUnit>("MONTH");
  const [customIntervalValue, setCustomIntervalValue] = useState(1);
  const [startDate, setStartDate] = useState(() =>
    todayCivilDate(context.timezone)
  );
  const [nominalDay, setNominalDay] = useState(10);
  const [shortMonthPolicy, setShortMonthPolicy] =
    useState<ShortMonthPolicy>("LAST_CALENDAR_DAY");
  const [weekendPolicy, setWeekendPolicy] = useState<WeekendPolicy>("KEEP");
  const [categoryId, setCategoryId] = useState("");
  const [subcategoryId, setSubcategoryId] = useState("");
  const [expectedAccountId, setExpectedAccountId] = useState("");
  const [expectedPaymentMethodId, setExpectedPaymentMethodId] = useState("");
  const [notes, setNotes] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const lastInitKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      lastInitKeyRef.current = null;
      return;
    }
    const initKey = editingCommitment
      ? `EDIT:${editingCommitment.id}`
      : "CREATE";
    if (lastInitKeyRef.current === initKey) return;
    lastInitKeyRef.current = initKey;

    if (editingCommitment) {
      setCommitmentType(editingCommitment.commitmentType);
      setDirection(editingCommitment.direction);
      setCurrencyCode(editingCommitment.currencyCode);
      setHasPaidInstallments(
        (editingCommitment.paidInstallmentsCount ?? 0) > 0,
      );
      setName(editingCommitment.name);
      setTotalAmountMinor(editingCommitment.totalAmountMinor);
      setInstallmentsCount(editingCommitment.installmentsCount);
      setFrequency(
        (editingCommitment.frequency === "DAILY" ||
        editingCommitment.frequency === "WEEKLY"
          ? "MONTHLY"
          : editingCommitment.frequency) as CommitmentFreqOption,
      );
      setCustomIntervalUnit(editingCommitment.customIntervalUnit ?? "MONTH");
      setCustomIntervalValue(editingCommitment.customIntervalValue ?? 1);
      setStartDate(editingCommitment.startDate);
      setNominalDay(editingCommitment.nominalDay);
      setShortMonthPolicy(editingCommitment.shortMonthPolicy);
      setWeekendPolicy(editingCommitment.weekendPolicy);
      setCategoryId(editingCommitment.categoryId);
      setSubcategoryId(editingCommitment.subcategoryId ?? "");
      setExpectedAccountId(editingCommitment.expectedAccountId ?? "");
      setExpectedPaymentMethodId(
        editingCommitment.expectedPaymentMethodId ?? "",
      );
      setNotes(editingCommitment.notes ?? "");
      setErrorMsg(null);
      return;
    }

    const today = todayCivilDate(context.timezone);
    setCommitmentType("FINANCING");
    setDirection("PAYABLE");
    setCurrencyCode(context.defaultCurrencyCode);
    setHasPaidInstallments(false);
    setName("");
    setTotalAmountMinor(null);
    setInstallmentsCount(12);
    setFrequency("MONTHLY");
    setCustomIntervalUnit("MONTH");
    setCustomIntervalValue(1);
    setStartDate(today);
    setNominalDay(Number(today.slice(8, 10)) || 10);
    setShortMonthPolicy("LAST_CALENDAR_DAY");
    setWeekendPolicy("KEEP");
    setExpectedAccountId("");
    setExpectedPaymentMethodId("");
    setNotes("");
    setErrorMsg(null);
  }, [
    open,
    editingCommitment,
    context.timezone,
    context.defaultCurrencyCode,
  ]);

  useEffect(() => {
    if (!open || !editingCommitment) return;
    let cancelled = false;
    void planningApi
      .getCommitmentDetail(editingCommitment.id)
      .then((res) => {
        if (cancelled) return;
        const anyPaid =
          (res.data.commitment.paidInstallmentsCount ?? 0) > 0 ||
          res.data.installments.some(
            (i) =>
              i.settledAmountMinor > 0 ||
              i.effectiveStatus === "SETTLED" ||
              i.effectiveStatus === "PARTIALLY_SETTLED",
          );
        setHasPaidInstallments(anyPaid);
      })
      .catch(() => {
        // Fallback conservador já calculado pelo resumo
      });
    return () => {
      cancelled = true;
    };
  }, [open, editingCommitment]);

  const canEditStructural = !editingCommitment || !hasPaidInstallments;

  const activeAccounts = useMemo(
    () => accounts.filter((a) => a.status === "ACTIVE"),
    [accounts],
  );

  const {
    categories: mergedCategories,
    registerCreatedCategory: registerCreatedCommitmentCategory,
  } = useMergedInlineCategories(categories);

  const filteredCategories = useMemo(() => {
    const nature = direction === "RECEIVABLE" ? "INCOME" : "EXPENSE";
    return mergedCategories.filter((c) => c.isActive && c.nature === nature);
  }, [mergedCategories, direction]);

  const parentCategories = useMemo(
    () => filteredCategories.filter((c) => !c.parentId),
    [filteredCategories],
  );

  useEffect(() => {
    if (!open) return;
    if (!categoryId || !parentCategories.some((c) => c.id === categoryId)) {
      setCategoryId(parentCategories[0]?.id ?? "");
      setSubcategoryId("");
    }
  }, [open, categoryId, parentCategories]);

  // Cálculo matemático determinístico sem dízimas (ADR-003, Cenário 08)
  const splitPreview = useMemo(() => {
    if (!totalAmountMinor || totalAmountMinor <= 0 || installmentsCount < 1) {
      return null;
    }
    try {
      const parts = InstallmentSplitter.splitMinor(
        BigInt(totalAmountMinor),
        installmentsCount,
      ).map((v) => Number(v));
      const first = parts[0];
      const regular = parts[1] ?? parts[0];
      const residual = first - regular;
      return {
        first,
        regular,
        residual,
        parts,
      };
    } catch {
      return null;
    }
  }, [totalAmountMinor, installmentsCount]);

  // Distribuição plurianual prevista antes de salvar
  const yearBreakdown = useMemo(() => {
    if (installmentsCount < 1) return [];
    try {
      const start = CivilDate.parse(startDate);
      const maxRangeEnd = start.addMonths(Math.max(24, installmentsCount * 12));
      const slots = generateRecurrenceSlots(
        {
          frequency,
          customIntervalUnit: frequency === "CUSTOM" ? customIntervalUnit : null,
          customIntervalValue:
            frequency === "CUSTOM" ? customIntervalValue : null,
          nominalDay,
          shortMonthPolicy,
          weekendPolicy,
          startDate: start,
        },
        start,
        maxRangeEnd,
      ).slice(0, installmentsCount);

      const byYear = new Map<number, number>();
      for (const s of slots) {
        byYear.set(s.competenceDate.year, (byYear.get(s.competenceDate.year) ?? 0) + 1);
      }
      return {
        years: Array.from(byYear.entries()).sort((a, b) => a[0] - b[0]),
        lastDate: slots[slots.length - 1]?.dueDate.toString() ?? null,
      };
    } catch {
      return { years: [], lastDate: null };
    }
  }, [
    startDate,
    installmentsCount,
    frequency,
    customIntervalUnit,
    customIntervalValue,
    nominalDay,
    shortMonthPolicy,
    weekendPolicy,
  ]);

  const selectedSubcategoryObj = useMemo(
    () => mergedCategories.find((c) => c.id === subcategoryId) ?? null,
    [mergedCategories, subcategoryId],
  );

  const allowsMultipleMonthlyForSub =
    !subcategoryId || Boolean(selectedSubcategoryObj?.allowMultipleMonthlyEntries);

  const isSubmonthlyCommitmentFreq =
    frequency === "BIWEEKLY_14D" ||
    frequency === "SEMI_MONTHLY" ||
    (frequency === "CUSTOM" &&
      ((customIntervalUnit === "DAY" && customIntervalValue < 28) ||
        (customIntervalUnit === "WEEK" && customIntervalValue < 4)));

  const hasSubmonthlySubcategoryConflict =
    canEditStructural &&
    Boolean(subcategoryId) &&
    !allowsMultipleMonthlyForSub &&
    isSubmonthlyCommitmentFreq;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (hasSubmonthlySubcategoryConflict) {
      setErrorMsg(
        "Parcelamentos quinzenais ou com intervalo menor que 1 mês geram mais de uma parcela no mesmo mês e exigem categoria Geral (sem subcategoria específica).",
      );
      return;
    }

    if (!name.trim()) {
      setErrorMsg("Informe um nome para o compromisso.");
      return;
    }
    if (!totalAmountMinor || totalAmountMinor <= 0) {
      setErrorMsg("Informe o valor total contratado maior que zero.");
      return;
    }
    if (installmentsCount < 1 || installmentsCount > 600) {
      setErrorMsg("A quantidade de parcelas deve ficar entre 1 e 600.");
      return;
    }
    if (!categoryId) {
      setErrorMsg("Selecione uma categoria para classificar as parcelas.");
      return;
    }

    setSubmitting(true);
    try {
      if (editingCommitment) {
        await planningApi.updateCommitment(editingCommitment.id, {
          name: name.trim(),
          ...(canEditStructural
            ? {
                commitmentType,
                direction,
                currencyCode,
                totalAmountMinor,
                installmentsCount,
                frequency,
                customIntervalUnit:
                  frequency === "CUSTOM" ? customIntervalUnit : null,
                customIntervalValue:
                  frequency === "CUSTOM" ? customIntervalValue : null,
                nominalDay,
                shortMonthPolicy,
                weekendPolicy,
                startDate,
                categoryId,
                subcategoryId: subcategoryId || null,
              }
            : {}),
          expectedAccountId: expectedAccountId || null,
          expectedPaymentMethodId: expectedAccountId
            ? expectedPaymentMethodId || null
            : null,
          notes: notes.trim() || null,
        });
        pushToast({
          tone: "success",
          title: "Financiamento / parcelamento atualizado",
          message: `Os dados e parcelas de "${name.trim()}" foram atualizados com sucesso.`,
        });
      } else {
        await planningApi.createCommitment(context.id, {
          name: name.trim(),
          commitmentType,
          direction,
          currencyCode,
          totalAmountMinor,
          installmentsCount,
          frequency,
          customIntervalUnit: frequency === "CUSTOM" ? customIntervalUnit : null,
          customIntervalValue:
            frequency === "CUSTOM" ? customIntervalValue : null,
          nominalDay,
          shortMonthPolicy,
          weekendPolicy,
          startDate,
          expectedAccountId: expectedAccountId || null,
          expectedPaymentMethodId: expectedAccountId
            ? expectedPaymentMethodId || null
            : null,
          categoryId,
          subcategoryId: subcategoryId || null,
          notes: notes.trim() || null,
        });
        pushToast({
          tone: "success",
          title: "Financiamento / parcelamento cadastrado",
          message: `${installmentsCount} parcela(s) geradas com soma exata de ${
            formatMinor(totalAmountMinor, currencyCode)
          }.`,
        });
      }
      onSuccess();
      onClose();
    } catch (err) {
      setErrorMsg(humanizeUnknownError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={
        isEditing
          ? `Editar financiamento · ${editingCommitment?.name}`
          : "Novo financiamento / parcelamento"
      }
      subtitle={`${context.name} (${currencyCode})`}
      widthClass="w-full sm:w-[500px]"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div>
            {isEditing && editingCommitment && onRequestDelete && (
              <Button
                variant="danger"
                size="sm"
                iconLeft={<Trash2 className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => {
                  onClose();
                  onRequestDelete(editingCommitment);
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
              {isEditing ? "Salvar alterações" : "Cadastrar financiamento"}
            </Button>
          </div>
        </div>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="p-2.5 rounded-[var(--radius-xs)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] flex items-start gap-2 text-[11px] text-[var(--text-secondary)]">
          <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            Ideal para financiamentos, empréstimos, consórcios, seguros e
            boletos parcelados. Compras na fatura do cartão de crédito terão
            módulo próprio na etapa de Cartões.
          </span>
        </div>

        {isEditing && !canEditStructural && (
          <ProtectedFieldNotice message="Este financiamento já possui parcelas liquidadas. Valores, datas e moeda ficam protegidos; use Renegociar para alterar o restante ou edite nome, conta prevista e forma de pagamento." />
        )}

        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5">
            <span className="text-[12px] font-medium text-[var(--text-secondary)]">
              Tipo
            </span>
            <HelpTip topicId="commitment.typeAndDirection" />
          </div>
          <div className="grid grid-cols-2 gap-1 p-1 bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] rounded-[var(--radius-sm)]">
            {(
              [
                { id: "PAYABLE", label: "A Pagar (Despesa)" },
                { id: "RECEIVABLE", label: "A Receber (Receita)" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={!canEditStructural}
                onClick={() => setDirection(opt.id)}
                className={`py-1.5 text-[12px] font-medium rounded-[4px] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                  direction === opt.id
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <LabelWithHelp
              htmlFor="comm-type"
              label="Modalidade"
              topicId="commitment.typeAndDirection"
            />
            <select
              id="comm-type"
              value={commitmentType}
              disabled={!canEditStructural}
              onChange={(e) =>
                setCommitmentType(e.target.value as CommitmentType)}
              className="ledger-input text-[13px]"
            >
              <option value="FINANCING">Financiamento</option>
              <option value="LOAN">Empréstimo</option>
              <option value="CONSORTIUM">Consórcio</option>
              <option value="CONTRACT">Contrato com Prazo</option>
              <option value="INSURANCE">Seguro</option>
              <option value="DIRECT_INSTALLMENT">Parcelamento Direto</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="comm-name"
              className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
            >
              Descrição <span className="text-[var(--semantic-expense)]">*</span>
            </label>
            <input
              id="comm-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Financiamento Auto"
              className="ledger-input"
            />
          </div>
        </div>

        {canEditStructural && (
          <div>
            <label
              htmlFor="comm-currency"
              className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
            >
              Moeda do contrato
            </label>
            <select
              id="comm-currency"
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <CurrencyInput
            id="comm-total"
            label="Valor total contratado"
            required
            disabled={!canEditStructural}
            currencyCode={currencyCode}
            valueMinor={totalAmountMinor}
            onChangeMinor={setTotalAmountMinor}
          />

          <div>
            <label
              htmlFor="comm-installments"
              className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
            >
              Quantidade de parcelas
            </label>
            <input
              id="comm-installments"
              type="number"
              min={1}
              max={600}
              disabled={!canEditStructural}
              value={installmentsCount}
              onChange={(e) =>
                setInstallmentsCount(
                  Math.min(600, Math.max(1, Number(e.target.value) || 1)),
                )}
              className="ledger-input tabular-nums"
            />
          </div>
        </div>

        {/* Prévia de divisão exata sem dízimas */}
        {splitPreview && (
          <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] space-y-1.5 text-[12px]">
            <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
              <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
              Rateio exato das parcelas (soma sem dízimas)
            </div>
            {splitPreview.residual !== 0 ? (
              <p className="text-[var(--text-secondary)]">
                Parcela <strong>1/{installmentsCount}</strong>:{" "}
                <strong className="tabular-nums text-[var(--text-primary)]">
                  {formatMinor(splitPreview.first, currencyCode)}
                </strong>{" "}
                (inclui{" "}
                {formatMinor(
                  Math.abs(splitPreview.residual),
                  currencyCode,
                )}{" "}
                residual) · Demais{" "}
                <strong>
                  2/{installmentsCount} a {installmentsCount}/{installmentsCount}
                </strong>
                :{" "}
                <strong className="tabular-nums text-[var(--text-primary)]">
                  {formatMinor(
                    splitPreview.regular,
                    currencyCode,
                  )}
                </strong>
                .
              </p>
            ) : (
              <p className="text-[var(--text-secondary)]">
                {installmentsCount}x iguais de{" "}
                <strong className="tabular-nums text-[var(--text-primary)]">
                  {formatMinor(
                    splitPreview.regular,
                    currencyCode,
                  )}
                </strong>{" "}
                (total exato:{" "}
                {formatMinor(
                  totalAmountMinor ?? 0,
                  currencyCode,
                )}
                ).
              </p>
            )}

            {"years" in yearBreakdown && yearBreakdown.years.length > 0 && (
              <p className="text-[11px] text-[var(--text-muted)]">
                Distribuição por ano:{" "}
                {yearBreakdown.years
                  .map(([yr, count]) => `${count} parcela(s) em ${yr}`)
                  .join(" · ")}
                {yearBreakdown.lastDate
                  ? ` · Último vencimento: ${
                    formatCivilDateBR(yearBreakdown.lastDate)
                  }`
                  : ""}
              </p>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label
              htmlFor="comm-freq"
              className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
            >
              Periodicidade
            </label>
            <select
              id="comm-freq"
              value={frequency}
              disabled={!canEditStructural}
              onChange={(e) =>
                setFrequency(e.target.value as CommitmentFreqOption)}
              className="ledger-input text-[13px]"
            >
              <option value="MONTHLY">Mensal</option>
              <option value="BIWEEKLY_14D">A cada 14 dias</option>
              <option value="SEMI_MONTHLY">2x por mês</option>
              <option value="BIMONTHLY">Bimestral</option>
              <option value="QUARTERLY">Trimestral</option>
              <option value="SEMIANNUAL">Semestral</option>
              <option value="ANNUAL">Anual</option>
              <option value="CUSTOM">Personalizada</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="comm-start"
              className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
            >
              1º vencimento
            </label>
            <input
              id="comm-start"
              type="date"
              value={startDate}
              disabled={!canEditStructural}
              onChange={(e) => {
                const v = e.target.value;
                setStartDate(v);
                if (v.length === 10) {
                  setNominalDay(Number(v.slice(8, 10)) || 1);
                }
              }}
              className="ledger-input font-mono-ledger text-[13px]"
            />
          </div>

          <div>
            <label
              htmlFor="comm-day"
              className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
            >
              Dia padrão de vencimento
            </label>
            <input
              id="comm-day"
              type="number"
              min={1}
              max={31}
              disabled={!canEditStructural}
              value={nominalDay}
              onChange={(e) =>
                setNominalDay(
                  Math.min(31, Math.max(1, Number(e.target.value) || 1)),
                )}
              className="ledger-input tabular-nums"
            />
          </div>
        </div>

        {frequency === "CUSTOM" && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="comm-cust-val"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                Intervalo
              </label>
              <input
                id="comm-cust-val"
                type="number"
                min={1}
                max={366}
                disabled={!canEditStructural}
                value={customIntervalValue}
                onChange={(e) =>
                  setCustomIntervalValue(Math.max(1, Number(e.target.value)))}
                className="ledger-input tabular-nums"
              />
            </div>
            <div>
              <label
                htmlFor="comm-cust-unit"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                Unidade
              </label>
              <select
                id="comm-cust-unit"
                value={customIntervalUnit}
                disabled={!canEditStructural}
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

        <CategorySubcategorySelector
          contextId={context.id}
          contextName={context.name}
          nature={direction === "RECEIVABLE" ? "INCOME" : "EXPENSE"}
          categories={mergedCategories}
          categoryId={categoryId}
          subcategoryId={subcategoryId}
          onChangeCategoryId={(nextId) => {
            setCategoryId(nextId);
            setSubcategoryId("");
          }}
          onChangeSubcategoryId={setSubcategoryId}
          onCategoryCreated={registerCreatedCommitmentCategory}
          categorySelectId="comm-cat"
          subcategorySelectId="comm-subcat"
          categoryLabel="Categoria"
          subcategoryLabel="Subcategoria (opcional)"
          emptySubcategoryOptionLabel="Nenhuma"
          subcategoryHelpId="entry.subcategoryMonthlyUniqueness"
        />
        {Boolean(subcategoryId) &&
          Boolean(selectedSubcategoryObj?.allowMultipleMonthlyEntries) && (
          <p
            role="note"
            className="text-[11px] text-[var(--accent-primary)] flex items-center gap-1.5"
          >
            <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              Subcategoria múltipla: permite parcelamentos quinzenais ou com
              intervalo menor que 1 mês.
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
                Parcelamentos quinzenais ou com intervalo menor que 1 mês geram
                mais de uma parcela no mesmo mês. Use a categoria{" "}
                <strong>Geral (sem subcategoria)</strong>, ative{" "}
                <strong>Permitir vários lançamentos no mesmo mês</strong>{" "}
                nesta subcategoria ou escolha periodicidade mensal ou superior.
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

        <div>
          <label
            htmlFor="comm-acc"
            className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
          >
            Conta / Banco previsto (opcional)
          </label>
          <select
            id="comm-acc"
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
            selectId="comm-expected-pm"
          />
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="comm-short-month"
              className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
            >
              Meses curtos
            </label>
            <select
              id="comm-short-month"
              value={shortMonthPolicy}
              disabled={!canEditStructural}
              onChange={(e) =>
                setShortMonthPolicy(e.target.value as ShortMonthPolicy)}
              className="ledger-input text-[13px]"
            >
              <option value="LAST_CALENDAR_DAY">Último dia corrido</option>
              <option value="LAST_BUSINESS_DAY">Último dia útil</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="comm-weekend"
              className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
            >
              Se cair no fim de semana
            </label>
            <select
              id="comm-weekend"
              value={weekendPolicy}
              disabled={!canEditStructural}
              onChange={(e) =>
                setWeekendPolicy(e.target.value as WeekendPolicy)}
              className="ledger-input text-[13px]"
            >
              <option value="KEEP">Manter data</option>
              <option value="PREVIOUS_FRIDAY">Antecipar sexta</option>
              <option value="NEXT_MONDAY">Postergar segunda</option>
            </select>
          </div>
        </div>

        <div>
          <label
            htmlFor="comm-notes"
            className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
          >
            Observações do contrato (opcional)
          </label>
          <textarea
            id="comm-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="ledger-input min-h-[54px] text-[13px]"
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

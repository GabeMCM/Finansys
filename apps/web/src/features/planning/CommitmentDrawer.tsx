import { type FormEvent, useEffect, useMemo, useState } from "react";
import { CalendarClock, Info } from "lucide-react";
import {
  CivilDate,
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
import { planningApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  formatCivilDateBR,
  formatMinor,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { Drawer } from "@/shared/ui/Drawer.tsx";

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
  onClose,
  onSuccess,
}: {
  open: boolean;
  context: FinancialContextDto;
  categories: CategoryDto[];
  accounts: FinancialAccountDto[];
  onClose: () => void;
  onSuccess: () => void;
}) {
  const { pushToast } = useToast();

  const [commitmentType, setCommitmentType] =
    useState<CommitmentType>("FINANCING");
  const [direction, setDirection] = useState<CommitmentDirection>("PAYABLE");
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
  const [notes, setNotes] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const today = todayCivilDate(context.timezone);
    setCommitmentType("FINANCING");
    setDirection("PAYABLE");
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
    setNotes("");
    setErrorMsg(null);
  }, [open, context.timezone]);

  const activeAccounts = useMemo(
    () => accounts.filter((a) => a.status === "ACTIVE"),
    [accounts],
  );

  const filteredCategories = useMemo(() => {
    const nature = direction === "RECEIVABLE" ? "INCOME" : "EXPENSE";
    return categories.filter((c) => c.isActive && c.nature === nature);
  }, [categories, direction]);

  const parentCategories = useMemo(
    () => filteredCategories.filter((c) => !c.parentId),
    [filteredCategories],
  );

  const subcategories = useMemo(
    () => filteredCategories.filter((c) => c.parentId === categoryId),
    [filteredCategories, categoryId],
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

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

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
      await planningApi.createCommitment(context.id, {
        name: name.trim(),
        commitmentType,
        direction,
        currencyCode: context.defaultCurrencyCode,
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
        categoryId,
        subcategoryId: subcategoryId || null,
        notes: notes.trim() || null,
      });
      pushToast({
        tone: "success",
        title: "Compromisso limitado cadastrado",
        message: `${installmentsCount} parcela(s) geradas com soma exata de ${
          formatMinor(totalAmountMinor, context.defaultCurrencyCode)
        }.`,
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
    <Drawer
      open={open}
      onClose={onClose}
      title="Novo compromisso limitado"
      subtitle={`${context.name} (${context.defaultCurrencyCode})`}
      widthClass="w-full sm:w-[500px]"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            loading={submitting}
            onClick={(e) => void handleSubmit(e)}
          >
            Cadastrar compromisso
          </Button>
        </>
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
              onClick={() => setDirection(opt.id)}
              className={`py-1.5 text-[12px] font-medium rounded-[4px] cursor-pointer ${
                direction === opt.id
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="comm-type"
              className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
            >
              Modalidade
            </label>
            <select
              id="comm-type"
              value={commitmentType}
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <CurrencyInput
            id="comm-total"
            label="Valor total contratado"
            required
            currencyCode={context.defaultCurrencyCode}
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
                  {formatMinor(splitPreview.first, context.defaultCurrencyCode)}
                </strong>{" "}
                (inclui{" "}
                {formatMinor(
                  Math.abs(splitPreview.residual),
                  context.defaultCurrencyCode,
                )}{" "}
                residual) · Demais{" "}
                <strong>
                  2/{installmentsCount} a {installmentsCount}/{installmentsCount}
                </strong>
                :{" "}
                <strong className="tabular-nums text-[var(--text-primary)]">
                  {formatMinor(
                    splitPreview.regular,
                    context.defaultCurrencyCode,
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
                    context.defaultCurrencyCode,
                  )}
                </strong>{" "}
                (total exato:{" "}
                {formatMinor(
                  totalAmountMinor ?? 0,
                  context.defaultCurrencyCode,
                )}
                ).
              </p>
            )}

            {"years" in yearBreakdown && yearBreakdown.years.length > 0 && (
              <p className="text-[11px] text-[var(--text-muted)]">
                Distribuição por ciclo:{" "}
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
              Dia nominal
            </label>
            <input
              id="comm-day"
              type="number"
              min={1}
              max={31}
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="comm-cat"
              className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
            >
              Categoria <span className="text-[var(--semantic-expense)]">*</span>
            </label>
            <select
              id="comm-cat"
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
              htmlFor="comm-acc"
              className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
            >
              Conta prevista (opcional)
            </label>
            <select
              id="comm-acc"
              value={expectedAccountId}
              onChange={(e) => setExpectedAccountId(e.target.value)}
              className="ledger-input text-[13px]"
            >
              <option value="">Definir no pagamento</option>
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
              htmlFor="comm-subcat"
              className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
            >
              Subcategoria (opcional)
            </label>
            <select
              id="comm-subcat"
              value={subcategoryId}
              onChange={(e) => setSubcategoryId(e.target.value)}
              className="ledger-input text-[13px]"
            >
              <option value="">Nenhuma</option>
              {subcategories.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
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

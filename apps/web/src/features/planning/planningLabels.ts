import type {
  AccountNature,
  BudgetAccountNature,
  BudgetReviewStatus,
  CommitmentType,
  CustomIntervalUnit,
  RecurrenceEntryKind,
  RecurrenceFrequency,
  ShortMonthPolicy,
  WeekendPolicy,
  WhatIfAdjustmentType,
} from "@finance/contracts";

export const MONTH_SHORT_PT = [
  "Jan",
  "Fev",
  "Mar",
  "Abr",
  "Mai",
  "Jun",
  "Jul",
  "Ago",
  "Set",
  "Out",
  "Nov",
  "Dez",
] as const;

export const MONTH_FULL_PT = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
] as const;

export const WEEKDAY_PT = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
] as const;

export function formatYearMonthPT(ym: string): string {
  const parts = ym.split("-");
  if (parts.length !== 2) return ym;
  const year = parts[0];
  const monthIdx = Number(parts[1]) - 1;
  const monthLabel = MONTH_SHORT_PT[monthIdx] ?? parts[1];
  return `${monthLabel}/${year}`;
}

export const ACCOUNT_NATURE_OPTIONS: readonly {
  value: AccountNature;
  label: string;
  hint: string;
}[] = [
  {
    value: "CONTINUOUS_VARIABLE",
    label: "Pela média dos gastos",
    hint:
      "Contas de consumo (energia, água, mercado). No fechamento anual, sugere a média pelos meses em que a conta esteve ativa.",
  },
  {
    value: "FIXED_CONTRACT",
    label: "Valor fixo do contrato",
    hint:
      "Aluguel, salário ou mensalidade fixa. No fechamento anual, utiliza o último valor vigente após eventual reajuste.",
  },
  {
    value: "ANNUAL_PERIODIC",
    label: "Conta anual em mês fixo (ex.: IPTU)",
    hint:
      "IPTU, IPVA, seguros ou anuidades. Mantém o valor concentrado no mês exato de pagamento, sem diluir mensalmente.",
  },
  {
    value: "SEASONAL",
    label: "Meses específicos (ex.: 13º)",
    hint:
      "13º salário, bônus ou despesas sazonais. Preserva a projeção exclusivamente nos meses históricos de ocorrência.",
  },
];

export function humanizeBudgetNature(nature: BudgetAccountNature): string {
  switch (nature) {
    case "CONTINUOUS_VARIABLE":
      return "Pela média dos gastos";
    case "FIXED_CONTRACT":
      return "Valor fixo do contrato";
    case "ANNUAL_PERIODIC":
      return "Conta anual em mês fixo";
    case "SEASONAL":
      return "Meses específicos";
    case "NO_HISTORY":
      return "Sem Histórico";
    case "LIMITED_COMMITMENT":
      return "Financiamento / Parcelamento";
  }
}

export function humanizeRecurrenceKind(kind: RecurrenceEntryKind): string {
  switch (kind) {
    case "INCOME":
      return "Receita";
    case "EXPENSE":
      return "Despesa";
    case "PLANNED_RESERVE":
      return "Reserva Planejada (Informativa)";
  }
}

export function humanizeFrequencyLabel(
  frequency: RecurrenceFrequency,
  options?: {
    nominalDay?: number | null;
    semiMonthlySecondDay?: number | null;
    weekday?: number | null;
    customIntervalUnit?: CustomIntervalUnit | null;
    customIntervalValue?: number | null;
  },
): string {
  switch (frequency) {
    case "DAILY":
      return "Diária";
    case "WEEKLY": {
      const wd = options?.weekday !== null && options?.weekday !== undefined
        ? WEEKDAY_PT[options.weekday]
        : null;
      return wd ? `Semanal · ${wd}` : "Semanal";
    }
    case "BIWEEKLY_14D":
      return "Quinzenal · A cada 14 dias (26x/ano)";
    case "SEMI_MONTHLY": {
      const d1 = options?.nominalDay ?? 15;
      const d2 = options?.semiMonthlySecondDay ?? 30;
      return `Quinzenal · 2x/mês (dias ${d1} e ${d2})`;
    }
    case "MONTHLY":
      return options?.nominalDay
        ? `Mensal · Dia ${options.nominalDay}`
        : "Mensal";
    case "BIMONTHLY":
      return options?.nominalDay
        ? `Bimestral · Dia ${options.nominalDay}`
        : "Bimestral";
    case "QUARTERLY":
      return options?.nominalDay
        ? `Trimestral · Dia ${options.nominalDay}`
        : "Trimestral";
    case "SEMIANNUAL":
      return options?.nominalDay
        ? `Semestral · Dia ${options.nominalDay}`
        : "Semestral";
    case "ANNUAL":
      return "Anual";
    case "CUSTOM": {
      const val = options?.customIntervalValue ?? 1;
      const unitMap: Record<CustomIntervalUnit, string> = {
        DAY: val === 1 ? "dia" : "dias",
        WEEK: val === 1 ? "semana" : "semanas",
        MONTH: val === 1 ? "mês" : "meses",
      };
      const unitLabel = options?.customIntervalUnit
        ? unitMap[options.customIntervalUnit]
        : "períodos";
      return `A cada ${val} ${unitLabel}`;
    }
  }
}

export function humanizeShortMonthPolicy(policy: ShortMonthPolicy): string {
  return policy === "LAST_BUSINESS_DAY"
    ? "Último dia útil (seg–sex)"
    : "Último dia corrido (sem deriva)";
}

export function humanizeWeekendPolicy(policy: WeekendPolicy): string {
  switch (policy) {
    case "KEEP":
      return "Manter data no fim de semana";
    case "PREVIOUS_FRIDAY":
      return "Antecipar para sexta-feira";
    case "NEXT_MONDAY":
      return "Postergar para segunda-feira";
  }
}

export function humanizeCommitmentType(type: CommitmentType): string {
  switch (type) {
    case "FINANCING":
      return "Financiamento";
    case "LOAN":
      return "Empréstimo";
    case "CONSORTIUM":
      return "Consórcio";
    case "CONTRACT":
      return "Contrato com Prazo";
    case "INSURANCE":
      return "Seguro";
    case "DIRECT_INSTALLMENT":
      return "Parcelamento Direto";
  }
}

export function humanizeBudgetReviewStatus(status: BudgetReviewStatus): string {
  switch (status) {
    case "PENDING_REVIEW":
      return "Aguardando revisão";
    case "ACCEPTED":
      return "Aceito";
    case "ADJUSTED":
      return "Ajustado";
    case "EXCLUDED":
      return "Excluído de Y+1";
    case "MANUAL":
      return "Manual";
  }
}

export function humanizeAdjustmentType(type: WhatIfAdjustmentType): string {
  switch (type) {
    case "MODIFY_RECURRENCE":
      return "Reajuste de recorrência";
    case "ADD_RECURRENCE":
      return "Nova recorrência simulada";
    case "ADD_COMMITMENT":
      return "Novo financiamento / parcelamento";
    case "ADD_ONE_OFF":
      return "Lançamento avulso";
    case "SUSPEND_RECURRENCE":
      return "Pausa de recorrência";
    case "CATEGORY_DELTA":
      return "Variação em categoria";
    case "ADD_PLANNED_RESERVE":
      return "Reserva planejada";
  }
}

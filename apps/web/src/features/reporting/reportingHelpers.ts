import { CivilDate } from "@finance/money";
import type {
  DreClassification,
  DreLineKey,
  DreMode,
  FxConsolidationMode,
  ProjectedCashFlowEventDto,
} from "@finance/contracts";

const SHORT_MONTHS_PT = [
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

const LONG_MONTHS_PT = [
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

export const DRE_CLASSIFICATION_OPTIONS: {
  value: DreClassification;
  label: string;
  nature: "INCOME" | "EXPENSE";
  hint: string;
}[] = [
  {
    value: "GROSS_REVENUE",
    label: "Receita Bruta",
    nature: "INCOME",
    hint: "Entradas operacionais principais antes de impostos ou deduções.",
  },
  {
    value: "REVENUE_DEDUCTION",
    label: "Deduções de Receita",
    nature: "EXPENSE",
    hint: "Impostos sobre faturamento, comissões diretas ou devoluções.",
  },
  {
    value: "FINANCIAL_INCOME",
    label: "Receitas Financeiras",
    nature: "INCOME",
    hint: "Rendimentos, juros recebidos ou descontos obtidos.",
  },
  {
    value: "OPERATIONAL_FIXED",
    label: "Despesas Operacionais Fixas",
    nature: "EXPENSE",
    hint: "Custos estruturais recorrentes (aluguel, folha, assinaturas).",
  },
  {
    value: "OPERATIONAL_VARIABLE",
    label: "Despesas Operacionais Variáveis",
    nature: "EXPENSE",
    hint: "Gastos do dia a dia ou proporcionais ao volume de atividade.",
  },
  {
    value: "FINANCIAL_EXPENSE",
    label: "Despesas Financeiras (Encargos e Juros)",
    nature: "EXPENSE",
    hint: "Juros rotativos, multa, IOF de cartão e encargos bancários.",
  },
];

export function defaultDreClassificationForNature(
  nature: "INCOME" | "EXPENSE",
): DreClassification {
  return nature === "INCOME" ? "GROSS_REVENUE" : "OPERATIONAL_VARIABLE";
}

export function humanizeDreClassification(
  classification: DreClassification | string | null | undefined,
): string {
  switch (classification) {
    case "GROSS_REVENUE":
      return "Receita Bruta";
    case "REVENUE_DEDUCTION":
      return "Deduções de Receita";
    case "FINANCIAL_INCOME":
      return "Receitas Financeiras";
    case "OPERATIONAL_FIXED":
      return "Despesas Operacionais Fixas";
    case "OPERATIONAL_VARIABLE":
      return "Despesas Operacionais Variáveis";
    case "FINANCIAL_EXPENSE":
      return "Despesas Financeiras (Encargos e Juros)";
    default:
      return "Classificação padrão";
  }
}

export function humanizeDreLineKey(key: DreLineKey | string): string {
  switch (key) {
    case "GROSS_REVENUE":
      return "(+) Receita Bruta";
    case "REVENUE_DEDUCTION":
      return "(-) Deduções de Receita";
    case "NET_REVENUE":
      return "(=) Receita Líquida";
    case "OPERATIONAL_EXPENSES":
      return "(-) Despesas Operacionais";
    case "OPERATIONAL_FIXED":
      return "Despesas Fixas";
    case "OPERATIONAL_VARIABLE":
      return "Despesas Variáveis";
    case "GROSS_OPERATIONAL_RESULT":
      return "(=) Resultado Antes dos Juros e Encargos";
    case "FINANCIAL_RESULT":
      return "(+/-) Resultado Financeiro Líquido";
    case "FINANCIAL_INCOME":
      return "(+) Receitas Financeiras";
    case "FINANCIAL_EXPENSE":
      return "(-) Despesas Financeiras (Encargos e Juros)";
    case "NET_OPERATIONAL_RESULT":
      return "(=) Resultado Operacional Líquido";
    default:
      return "Linha gerencial";
  }
}

export function humanizeDreMode(mode: DreMode): string {
  return mode === "SETTLED_ONLY"
    ? "Somente Liquidado (Efetivamente Pago/Recebido)"
    : "Competência Efetiva (Realizado + Confirmado)";
}

export function humanizeFxMode(mode: FxConsolidationMode): string {
  return mode === "CONSTANT_AS_OF"
    ? "Câmbio Constante na Data Base"
    : "Câmbio Histórico por Período";
}

export function humanizeCashFlowEventSource(
  sourceType: ProjectedCashFlowEventDto["sourceType"],
): string {
  switch (sourceType) {
    case "FINANCIAL_ENTRY":
      return "Lançamento confirmado";
    case "VIRTUAL_RECURRENCE":
      return "Recorrência projetada";
    case "CREDIT_CARD_INVOICE":
      return "Fatura de cartão";
    case "RESERVE_SCHEDULE":
      return "Aporte em reserva";
  }
}

export function formatYearMonthShortPT(ym: string): string {
  const parts = ym.split("-");
  if (parts.length !== 2) return ym;
  const year = parts[0];
  const monthIdx = Number(parts[1]) - 1;
  const monthLabel = SHORT_MONTHS_PT[monthIdx];
  if (!monthLabel) return ym;
  return `${monthLabel}/${year.slice(2)}`;
}

export function formatYearMonthLongPT(ym: string): string {
  const parts = ym.split("-");
  if (parts.length !== 2) return ym;
  const year = parts[0];
  const monthIdx = Number(parts[1]) - 1;
  const monthLabel = LONG_MONTHS_PT[monthIdx];
  if (!monthLabel) return ym;
  return `${monthLabel} de ${year}`;
}

export function formatPpDelta(bps: number | null): string {
  if (bps === null) return "—";
  const sign = bps > 0 ? "+" : bps < 0 ? "-" : "";
  const abs = Math.abs(bps);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  return `${sign}${whole},${frac} p.p.`;
}

export function currentYearMonth(timeZone = "America/Sao_Paulo"): string {
  try {
    return CivilDate.today(timeZone).toString().slice(0, 7);
  } catch {
    return CivilDate.today("UTC").toString().slice(0, 7);
  }
}

export function shiftYearMonth(ym: string, deltaMonths: number): string {
  const [yStr, mStr] = ym.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isInteger(y) || !Number.isInteger(m)) return ym;
  const total = y * 12 + (m - 1) + deltaMonths;
  const nextY = Math.floor(total / 12);
  const nextM = ((total % 12) + 12) % 12 + 1;
  return `${String(nextY).padStart(4, "0")}-${String(nextM).padStart(2, "0")}`;
}

export function monthStartEndDates(
  fromYearMonth: string,
  toYearMonth: string,
): { from: string; to: string } {
  const [fy, fm] = fromYearMonth.split("-").map(Number);
  const [ty, tm] = toYearMonth.split("-").map(Number);
  const start = CivilDate.fromParts(fy || 2026, fm || 1, 1);
  const end = CivilDate.fromParts(ty || 2026, tm || 12, 1).endOfMonth();
  return { from: start.toString(), to: end.toString() };
}

export function triggerTextFileDownload(
  content: string,
  filename: string,
  mimeType = "text/csv;charset=utf-8",
): void {
  const normalized = content.startsWith("\uFEFF")
    ? content
    : `\uFEFF${content}`;
  const blob = new Blob([normalized], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

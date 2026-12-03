import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileCheck,
  Lock,
  XCircle,
} from "lucide-react";
import {
  CivilDate,
  daysInMonth,
  InstallmentSplitter,
} from "@finance/money";
import type {
  CardPaymentKind,
  CardPaymentStatus,
  CreditCardStatus,
  EffectiveInvoiceStatus,
  InvoiceItemType,
  InvoiceStatus,
} from "@finance/contracts";
import { ToneBadge } from "@/shared/ui/Badge.tsx";
import {
  MONTH_FULL_PT,
  MONTH_SHORT_PT,
} from "@/features/planning/planningLabels.ts";

export function humanizeCardStatus(status: CreditCardStatus): string {
  switch (status) {
    case "ACTIVE":
      return "Ativo";
    case "BLOCKED":
      return "Bloqueado para novas compras";
    case "CANCELLED":
      return "Cancelado";
  }
}

export function humanizeInvoiceStatus(
  status: EffectiveInvoiceStatus | InvoiceStatus,
): string {
  switch (status) {
    case "OPEN":
      return "Aberta";
    case "CLOSED":
      return "Fechada";
    case "PARTIALLY_PAID":
      return "Parcialmente paga";
    case "ROLLED_OVER":
      return "Rolada";
    case "PAID":
      return "Paga";
    case "OVERDUE":
      return "Atrasada";
  }
}

export function humanizePaymentKind(kind: CardPaymentKind): string {
  switch (kind) {
    case "FULL":
      return "Quitação integral";
    case "PARTIAL":
      return "Pagamento parcial";
    case "ADVANCE":
      return "Pagamento antecipado";
  }
}

export function humanizePaymentStatus(status: CardPaymentStatus): string {
  switch (status) {
    case "COMPLETED":
      return "Confirmado";
    case "REVERSED":
      return "Estornado";
  }
}

export function humanizeInvoiceItemType(
  type: InvoiceItemType,
  installmentNo?: number | null,
  totalInstallments?: number | null,
): string {
  switch (type) {
    case "PURCHASE_INSTALLMENT":
      if (totalInstallments && totalInstallments > 1 && installmentNo) {
        return `Parcela ${String(installmentNo).padStart(2, "0")}/${String(totalInstallments).padStart(2, "0")}`;
      }
      return "Compra à vista";
    case "FX_ADJUSTMENT":
      return "Ajuste cambial / Encargo internacional";
    case "ROLLOVER_PRINCIPAL":
      return "Principal rolado da fatura anterior";
    case "ROLLOVER_CHARGE":
      return "Encargos de rolagem (juros, multa e IOF)";
    case "REFUND":
      return "Estorno / Reembolso";
    case "ANTICIPATION_DISCOUNT":
      return "Desconto por antecipação";
    case "CREDIT_CARRYOVER":
      return "Saldo credor da fatura anterior";
    case "CREDIT_CARRYOVER_TRANSFER":
      return "Crédito transferido para próxima fatura";
  }
}

export function isNeutralDreInvoiceItem(type: InvoiceItemType): boolean {
  return (
    type === "ROLLOVER_PRINCIPAL" ||
    type === "CREDIT_CARRYOVER" ||
    type === "CREDIT_CARRYOVER_TRANSFER"
  );
}

export function formatInvoiceMonthLabel(
  yearMonth: string,
  style: "short" | "full" = "full",
): string {
  const parts = yearMonth.split("-");
  if (parts.length !== 2) return yearMonth;
  const year = parts[0];
  const monthIdx = Number(parts[1]) - 1;
  const label =
    style === "short"
      ? (MONTH_SHORT_PT[monthIdx] ?? parts[1])
      : (MONTH_FULL_PT[monthIdx] ?? parts[1]);
  return style === "short" ? `${label}/${year.slice(-2)}` : `${label}/${year}`;
}

export function CardStatusBadge({ status }: { status: CreditCardStatus }) {
  switch (status) {
    case "ACTIVE":
      return <ToneBadge tone="income">Ativo</ToneBadge>;
    case "BLOCKED":
      return (
        <ToneBadge tone="warning">
          <Lock className="w-3 h-3" aria-hidden="true" />
          Bloqueado para novas compras
        </ToneBadge>
      );
    case "CANCELLED":
      return (
        <ToneBadge tone="neutral">
          <XCircle className="w-3 h-3" aria-hidden="true" />
          Cancelado
        </ToneBadge>
      );
  }
}

export function InvoiceStatusBadge({
  status,
  isFutureOpen = false,
}: {
  status: EffectiveInvoiceStatus | InvoiceStatus;
  isFutureOpen?: boolean;
}) {
  switch (status) {
    case "OPEN":
      if (isFutureOpen) {
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-[var(--radius-xs)] border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface-subtle)] text-[var(--text-secondary)]">
            <Clock className="w-3 h-3" aria-hidden="true" />
            Aberta (futura)
          </span>
        );
      }
      return (
        <ToneBadge tone="flow">
          <Clock className="w-3 h-3" aria-hidden="true" />
          Aberta
        </ToneBadge>
      );
    case "CLOSED":
      return (
        <ToneBadge tone="accent">
          <FileCheck className="w-3 h-3" aria-hidden="true" />
          Fechada
        </ToneBadge>
      );
    case "PARTIALLY_PAID":
      return <ToneBadge tone="warning">Parcialmente paga</ToneBadge>;
    case "ROLLED_OVER":
      return <ToneBadge tone="flow">Rolada</ToneBadge>;
    case "PAID":
      return (
        <ToneBadge tone="income">
          <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
          Paga
        </ToneBadge>
      );
    case "OVERDUE":
      return (
        <ToneBadge tone="expense">
          <AlertTriangle className="w-3 h-3" aria-hidden="true" />
          Atrasada
        </ToneBadge>
      );
  }
}

export function computeLimitUsagePercent(
  creditLimitMinor: number,
  usedLimitMinor: number,
): { clampedPct: number; formattedPct: string; isHighUsage: boolean } {
  if (usedLimitMinor <= 0) {
    return { clampedPct: 0, formattedPct: "0,0%", isHighUsage: false };
  }
  if (creditLimitMinor <= 0) {
    return { clampedPct: 100, formattedPct: "100,0%", isHighUsage: true };
  }
  const tenths = Math.round((usedLimitMinor / creditLimitMinor) * 1000);
  const whole = Math.floor(tenths / 10);
  const dec = Math.abs(tenths % 10);
  const clampedPct = Math.min(100, Math.max(0, Math.round(tenths / 10)));
  return {
    clampedPct,
    formattedPct: `${whole.toLocaleString("pt-BR")},${dec}%`,
    isHighUsage: tenths >= 850,
  };
}

function addCalendarMonthsLocal(
  year: number,
  month: number,
  offset: number,
): { year: number; month: number } {
  const total = year * 12 + (month - 1) + offset;
  const nextYear = Math.floor(total / 12);
  const nextMonth = ((total % 12) + 12) % 12 + 1;
  return { year: nextYear, month: nextMonth };
}

/**
 * Espelha exatamente a regra determinística PD-01 (ADR-016) do backend
 * para pré-visualização instantânea do ciclo de fechamento e vencimento no formulário.
 */
export function resolveCardCyclePreview(
  closingDay: number,
  dueDay: number,
  todayIso: string,
): {
  nextClosingDate: string;
  nextDueDate: string;
  referenceYearMonth: string;
} | null {
  if (
    !Number.isInteger(closingDay) ||
    !Number.isInteger(dueDay) ||
    closingDay < 1 ||
    closingDay > 31 ||
    dueDay < 1 ||
    dueDay > 31
  ) {
    return null;
  }
  try {
    const today = CivilDate.parse(todayIso);
    const closeInMonth = CivilDate.fromParts(
      today.year,
      today.month,
      Math.min(closingDay, daysInMonth(today.year, today.month)),
    );
    const closingPeriod = today.compare(closeInMonth) < 0
      ? { year: today.year, month: today.month }
      : addCalendarMonthsLocal(today.year, today.month, 1);

    const nextClosingDate = CivilDate.fromParts(
      closingPeriod.year,
      closingPeriod.month,
      Math.min(closingDay, daysInMonth(closingPeriod.year, closingPeriod.month)),
    );

    const duePeriod = dueDay > closingDay
      ? closingPeriod
      : addCalendarMonthsLocal(closingPeriod.year, closingPeriod.month, 1);

    const nextDueDate = CivilDate.fromParts(
      duePeriod.year,
      duePeriod.month,
      Math.min(dueDay, daysInMonth(duePeriod.year, duePeriod.month)),
    );

    const referenceYearMonth = `${String(duePeriod.year).padStart(4, "0")}-${
      String(duePeriod.month).padStart(2, "0")
    }`;

    return {
      nextClosingDate: nextClosingDate.toString(),
      nextDueDate: nextDueDate.toString(),
      referenceYearMonth,
    };
  } catch {
    return null;
  }
}

export function computeInstallmentsPreview(
  totalMinor: number,
  installmentsCount: number,
): {
  amountsMinor: number[];
  firstMinor: number;
  restMinor: number;
  hasRemainder: boolean;
} | null {
  if (
    !Number.isInteger(totalMinor) ||
    totalMinor <= 0 ||
    !Number.isInteger(installmentsCount) ||
    installmentsCount < 1 ||
    installmentsCount > 120
  ) {
    return null;
  }
  const split = InstallmentSplitter.splitMinor(
    BigInt(totalMinor),
    installmentsCount,
  ).map((v) => Number(v));
  const firstMinor = split[0] ?? totalMinor;
  const restMinor = split[1] ?? firstMinor;
  return {
    amountsMinor: split,
    firstMinor,
    restMinor,
    hasRemainder: installmentsCount > 1 && firstMinor !== restMinor,
  };
}

export function normalizePercentRateInput(raw: string): string | null {
  const trimmed = raw.trim().replace(/\s+/g, "").replace(",", ".");
  if (!trimmed) return "0";
  if (!/^\d{1,3}(\.\d{1,6})?$/.test(trimmed)) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0 || num > 100) return null;
  return trimmed;
}

export function formatPercentRateForInput(rateStr: string): string {
  const num = Number(rateStr);
  if (!Number.isFinite(num) || num === 0) return "0";
  return rateStr.replace(".", ",");
}

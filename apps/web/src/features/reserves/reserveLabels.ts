import { CivilDate } from "@finance/money";
import type {
  ReserveMovementType,
  ReserveScheduleFrequency,
  ReserveScheduleStatus,
  ReserveStatus,
  ScheduledContributionStatus,
} from "@finance/contracts";

export function humanizeReserveStatus(status: ReserveStatus): string {
  switch (status) {
    case "ACTIVE":
      return "Ativa";
    case "COMPLETED":
      return "Concluída";
    case "CANCELLED":
      return "Cancelada";
  }
}

export function humanizeReserveMovement(
  type: ReserveMovementType,
  hasLinkedTransfer = false,
): string {
  switch (type) {
    case "CONTRIBUTION":
      return hasLinkedTransfer
        ? "Guardar na reserva (com transferência)"
        : "Guardar na reserva (Aporte)";
    case "RETURN_TO_FREE":
      return "Devolver ao saldo livre";
    case "EXPENSE_UTILIZATION":
      return "Usar para pagar despesa";
    case "INVOICE_UTILIZATION":
      return "Usar para pagar fatura do cartão";
    case "REVERSAL":
      return "Desfazer movimentação (Estorno)";
  }
}

export function humanizeReserveScheduleStatus(
  status: ReserveScheduleStatus,
): string {
  switch (status) {
    case "ACTIVE":
      return "Ativo";
    case "PAUSED":
      return "Pausado";
    case "ENDED":
      return "Encerrado";
  }
}

export function humanizeScheduledItemStatus(
  status: ScheduledContributionStatus,
): string {
  switch (status) {
    case "PLANNED":
      return "Programado";
    case "PENDING":
      return "Aguardando confirmação";
    case "CONFIRMED":
      return "Confirmado";
    case "SKIPPED":
      return "Pulado neste mês";
  }
}

export const RESERVE_FREQUENCY_OPTIONS: readonly {
  value: ReserveScheduleFrequency;
  label: string;
}[] = [
  { value: "MONTHLY", label: "Mensal" },
  { value: "BIWEEKLY_14D", label: "Quinzenal · A cada 14 dias (26x/ano)" },
  { value: "SEMI_MONTHLY", label: "Quinzenal · 2x por mês (datas fixas)" },
  { value: "WEEKLY", label: "Semanal" },
  { value: "BIMONTHLY", label: "Bimestral" },
  { value: "QUARTERLY", label: "Trimestral" },
  { value: "SEMIANNUAL", label: "Semestral" },
  { value: "ANNUAL", label: "Anual" },
  { value: "CUSTOM", label: "Personalizada" },
];

export function formatReserveProgressBps(bps: number | null): string {
  if (bps === null) return "Sem meta definida";
  const whole = Math.floor(bps / 100);
  const tenth = Math.floor((bps % 100) / 10);
  return `${whole},${tenth}%`;
}

/**
 * Calcula meses e dias restantes de forma determinística usando datas civis puras.
 */
export function describeRemainingTargetDate(
  targetDateIso: string | null | undefined,
  todayIso: string,
): string | null {
  if (!targetDateIso) return null;
  try {
    const target = CivilDate.parse(targetDateIso);
    const today = CivilDate.parse(todayIso);
    const diffDays = target.diffDays(today);

    if (diffDays === 0) return "Data-alvo hoje";
    if (diffDays < 0) {
      const overdue = Math.abs(diffDays);
      return overdue === 1 ? "Prazo venceu ontem" : `Prazo venceu há ${overdue} dias`;
    }
    if (diffDays < 45) {
      return diffDays === 1 ? "Falta 1 dia" : `Faltam ${diffDays} dias`;
    }

    const months = (target.year - today.year) * 12 + (target.month - today.month) +
      (target.day > today.day ? 1 : 0);
    if (months <= 1) return "Falta cerca de 1 mês";
    return `Faltam ${months} meses`;
  } catch {
    return null;
  }
}

/**
 * Calcula o aporte mensal sugerido determinístico (teto em inteiros minoritários)
 * para exibição em tempo real durante o cadastro/edição da reserva.
 */
export function previewSuggestedMonthlyMinor(
  accumulatedMinor: number,
  targetAmountMinor: number | null,
  targetDateIso: string | null,
  todayIso: string,
): number | null {
  if (!targetAmountMinor || !targetDateIso) return null;
  const remainingGap = Math.max(0, targetAmountMinor - accumulatedMinor);
  if (remainingGap === 0) return 0;
  try {
    const target = CivilDate.parse(targetDateIso);
    const today = CivilDate.parse(todayIso);
    const diffMonths =
      (target.year - today.year) * 12 + (target.month - today.month);
    const monthsLeft = Math.max(1, diffMonths + (target.day >= today.day ? 1 : 0));
    return Math.ceil(remainingGap / monthsLeft);
  } catch {
    return null;
  }
}

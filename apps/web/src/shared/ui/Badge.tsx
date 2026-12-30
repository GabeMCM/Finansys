import type { ReactNode } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  ClockAlert,
  EyeOff,
  GitCompare,
  Lock,
  PencilLine,
  Repeat,
  RotateCcw,
  XCircle,
} from "lucide-react";
import type {
  AnnualCycleStatus,
  CommitmentStatus,
  ContextType,
  EffectiveEntryStatus,
  MovementType,
} from "@finance/contracts";

export function ContextDot({
  contextType,
  isConsolidated = false,
}: {
  contextType?: ContextType;
  isConsolidated?: boolean;
}) {
  const colorVar = isConsolidated
    ? "var(--ctx-consolidated)"
    : contextType === "PERSONAL"
    ? "var(--ctx-personal)"
    : contextType === "FAMILY"
    ? "var(--ctx-family)"
    : contextType === "BUSINESS"
    ? "var(--ctx-business)"
    : contextType === "FREELANCE"
    ? "var(--ctx-freelance)"
    : "var(--ctx-other)";

  return (
    <span
      className="inline-block w-2 h-2 rounded-[2px] shrink-0"
      style={{ backgroundColor: colorVar }}
      aria-hidden="true"
    />
  );
}

export function getContextColorVar(
  contextType?: ContextType,
  isConsolidated = false,
): string {
  if (isConsolidated) return "var(--ctx-consolidated)";
  switch (contextType) {
    case "PERSONAL":
      return "var(--ctx-personal)";
    case "FAMILY":
      return "var(--ctx-family)";
    case "BUSINESS":
      return "var(--ctx-business)";
    case "FREELANCE":
      return "var(--ctx-freelance)";
    default:
      return "var(--ctx-other)";
  }
}

export function ContextTypeLabel(type: ContextType): string {
  switch (type) {
    case "PERSONAL":
      return "Pessoal";
    case "FAMILY":
      return "Familiar";
    case "BUSINESS":
      return "Empresarial";
    case "FREELANCE":
      return "Autônomo";
    case "OTHER":
      return "Outro";
  }
}

export function EntryStatusBadge({
  status,
  plannedMinor,
  settledMinor,
  overdueDays,
}: {
  status: EffectiveEntryStatus;
  plannedMinor?: number;
  settledMinor?: number;
  overdueDays?: number;
}) {
  switch (status) {
    case "PLANNED":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-[var(--radius-xs)] border border-dashed border-[var(--border-strong)] text-[var(--text-secondary)]">
          <Clock className="w-3 h-3" aria-hidden="true" />
          Previsto
        </span>
      );
    case "PENDING":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-[var(--radius-xs)] border border-[var(--border-strong)] bg-[var(--bg-surface-subtle)] text-[var(--text-primary)]">
          <Clock className="w-3 h-3" aria-hidden="true" />
          Pendente
        </span>
      );
    case "PARTIALLY_SETTLED": {
      const pct = plannedMinor && plannedMinor > 0 && settledMinor !== undefined
        ? Math.min(99, Math.round((settledMinor / plannedMinor) * 100))
        : null;
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-[var(--radius-xs)] bg-[var(--accent-primary-subtle)] text-[var(--accent-link)]">
          <span
            className="w-1.5 h-1.5 rounded-[1px] bg-current"
            aria-hidden="true"
          />
          {pct !== null ? `Parcial (${pct}%)` : "Parcial"}
        </span>
      );
    }
    case "SETTLED":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-[var(--radius-xs)] bg-[var(--semantic-income-bg)] text-[var(--semantic-income)]">
          <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
          Realizado
        </span>
      );
    case "OVERDUE":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-[var(--radius-xs)] bg-[var(--semantic-expense-bg)] text-[var(--semantic-expense)]">
          <ClockAlert className="w-3 h-3" aria-hidden="true" />
          {overdueDays && overdueDays > 0
            ? `Atrasado (${overdueDays}d)`
            : "Atrasado"}
        </span>
      );
    case "CANCELLED":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-[var(--radius-xs)] bg-[var(--bg-surface-subtle)] text-[var(--text-muted)]">
          <XCircle className="w-3 h-3" aria-hidden="true" />
          Cancelado
        </span>
      );
    case "IGNORED":
      return (
        <span
          title="Não ocorreu neste mês"
          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-[var(--radius-xs)] bg-[var(--bg-surface-subtle)] text-[var(--text-secondary)] border border-[var(--border-hairline)]"
        >
          <EyeOff className="w-3 h-3" aria-hidden="true" />
          Ignorada
        </span>
      );
  }
}

export function NeutralDreBadge({
  label = "Neutra no Resultado (DRE)",
}: {
  label?: string;
}) {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-[var(--radius-xs)] bg-[var(--flow-neutral-bg)] text-[var(--flow-neutral)] border border-[var(--flow-neutral-border)]">
      <ArrowLeftRight className="w-3 h-3" aria-hidden="true" />
      {label}
    </span>
  );
}

export function MovementTypeBadge({ type }: { type: MovementType }) {
  switch (type) {
    case "ENTRY_SETTLEMENT":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-[var(--radius-xs)] bg-[var(--bg-surface-subtle)] text-[var(--text-secondary)]">
          Pagamento / Recebimento
        </span>
      );
    case "TRANSFER_IN":
    case "TRANSFER_OUT":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-[var(--radius-xs)] bg-[var(--flow-neutral-bg)] text-[var(--flow-neutral)]">
          <ArrowLeftRight className="w-3 h-3" aria-hidden="true" />
          Transferência
        </span>
      );
    case "RECONCILIATION_ADJUSTMENT":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-[var(--radius-xs)] bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)]">
          <AlertTriangle className="w-3 h-3" aria-hidden="true" />
          Ajuste de Conferência
        </span>
      );
    case "REVERSAL":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-[var(--radius-xs)] border border-[var(--semantic-warning-border)] bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)]">
          <RotateCcw className="w-3 h-3" aria-hidden="true" />
          Estorno
        </span>
      );
    case "INVOICE_PAYMENT":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-[var(--radius-xs)] bg-[var(--flow-neutral-bg)] text-[var(--flow-neutral)]">
          Pagamento Fatura
        </span>
      );
  }
}

export function ToneBadge({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "income" | "expense" | "warning" | "accent" | "flow" | "sim";
  children: ReactNode;
}) {
  const styles: Record<typeof tone, string> = {
    neutral:
      "bg-[var(--bg-surface-subtle)] text-[var(--text-secondary)] border border-[var(--border-hairline)]",
    income:
      "bg-[var(--semantic-income-bg)] text-[var(--semantic-income)] border border-[var(--semantic-income-border)]",
    expense:
      "bg-[var(--semantic-expense-bg)] text-[var(--semantic-expense)] border border-[var(--semantic-expense-border)]",
    warning:
      "bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)] border border-[var(--semantic-warning-border)]",
    accent:
      "bg-[var(--accent-primary-subtle)] text-[var(--accent-link)] border border-transparent",
    flow:
      "bg-[var(--flow-neutral-bg)] text-[var(--flow-neutral)] border border-[var(--flow-neutral-border)]",
    sim:
      "bg-[var(--sim-surface)] text-[var(--sim-ink)] border border-dashed border-[var(--sim-border)]",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-[var(--radius-xs)] ${styles[tone]}`}
    >
      {children}
    </span>
  );
}

export function CycleStatusBadge({ status }: { status: AnnualCycleStatus }) {
  switch (status) {
    case "ACTIVE":
      return (
        <ToneBadge tone="income">
          <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
          Ano Ativo
        </ToneBadge>
      );
    case "PLANNING":
      return (
        <ToneBadge tone="flow">
          <Clock className="w-3 h-3" aria-hidden="true" />
          Em Planejamento
        </ToneBadge>
      );
    case "CLOSED":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-[var(--radius-xs)] bg-[var(--bg-surface-active)] text-[var(--text-secondary)] border border-[var(--border-strong)]">
          <Lock className="w-3 h-3" aria-hidden="true" />
          Ano Encerrado
        </span>
      );
  }
}

export function SimulatedBadge({ label = "Simulado" }: { label?: string }) {
  return (
    <ToneBadge tone="sim">
      <GitCompare className="w-3 h-3" aria-hidden="true" />
      {label}
    </ToneBadge>
  );
}

export function RecurrenceTagBadge({
  isOverride = false,
}: {
  isOverride?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium rounded-[var(--radius-xs)] bg-[var(--bg-surface-subtle)] text-[var(--text-secondary)] border border-[var(--border-hairline)]">
        <Repeat className="w-2.5 h-2.5" aria-hidden="true" />
        Recorrente
      </span>
      {isOverride && (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium rounded-[var(--radius-xs)] bg-[var(--accent-primary-subtle)] text-[var(--accent-link)]">
          <PencilLine className="w-2.5 h-2.5" aria-hidden="true" />
          Ajuste pontual
        </span>
      )}
    </span>
  );
}

export function InstallmentTagBadge({
  current,
  total,
}: {
  current?: number | null;
  total?: number | null;
}) {
  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium rounded-[var(--radius-xs)] bg-[var(--bg-surface-subtle)] text-[var(--text-secondary)] border border-[var(--border-hairline)] font-mono-ledger">
      <CalendarClock className="w-2.5 h-2.5" aria-hidden="true" />
      {current ? (total ? `Parcela ${current}/${total}` : `Parcela ${current}`) : "Parcelamento"}
    </span>
  );
}

export function CommitmentStatusBadge({ status }: { status: CommitmentStatus }) {
  switch (status) {
    case "ACTIVE":
      return <ToneBadge tone="accent">Ativo</ToneBadge>;
    case "SETTLED":
      return (
        <ToneBadge tone="income">
          <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
          Quitado
        </ToneBadge>
      );
    case "RENEGOTIATED":
      return <ToneBadge tone="warning">Renegociado</ToneBadge>;
    case "CANCELLED":
      return <ToneBadge tone="neutral">Cancelado</ToneBadge>;
  }
}

import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarClock,
  CheckCircle2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { InstallmentSplitter } from "@finance/money";
import type {
  CommitmentDetailDto,
  CommitmentStatus,
  FinancialAccountDto,
  FinancialCommitmentDto,
} from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { ReasonActionModal } from "@/features/ledger/EntryActionModals.tsx";
import {
  type FinancialCommitmentViewDto,
  planningApi,
} from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  formatBpsPercent,
  formatCivilDateBR,
  formatMinor,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import {
  CommitmentStatusBadge,
  ContextDot,
  EntryStatusBadge,
  InstallmentTagBadge,
} from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { DataLedgerTable, type LedgerColumn } from "@/shared/ui/DataLedgerTable.tsx";
import { Drawer } from "@/shared/ui/Drawer.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";
import { PaymentMethodSelector } from "@/shared/ui/PaymentMethodSelector.tsx";
import { SafeDeleteConfirmModal } from "@/shared/ui/SafeDeleteConfirmModal.tsx";
import { CommitmentDrawer } from "./CommitmentDrawer.tsx";
import { ContextRequiredNotice } from "./ContextRequiredNotice.tsx";
import { humanizeCommitmentType } from "./planningLabels.ts";

function EarlyPayoffModal({
  open,
  detail,
  accounts,
  timezone,
  onClose,
  onSuccess,
}: {
  open: boolean;
  detail: CommitmentDetailDto | null;
  accounts: FinancialAccountDto[];
  timezone?: string;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const { pushToast } = useToast();
  const activeAccounts = accounts.filter((a) => a.status === "ACTIVE");

  const openInstallments = useMemo(
    () =>
      (detail?.installments ?? []).filter(
        (i) =>
          i.status === "PLANNED" ||
          i.status === "PENDING" ||
          i.status === "PARTIALLY_SETTLED",
      ),
    [detail],
  );
  const nominalRemainingMinor = useMemo(
    () =>
      openInstallments.reduce(
        (s, i) => s + (i.remainingAmountMinor || i.plannedAmountMinor),
        0,
      ),
    [openInstallments],
  );

  const [accountId, setAccountId] = useState("");
  const [paymentMethodId, setPaymentMethodId] = useState("");
  const [payoffAmountMinor, setPayoffAmountMinor] = useState<number | null>(
    null,
  );
  const [settlementDate, setSettlementDate] = useState(() =>
    todayCivilDate(timezone)
  );
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !detail) return;
    const defAcc = activeAccounts.find(
      (a) => a.id === detail.commitment.expectedAccountId,
    ) ??
      activeAccounts.find(
        (a) => a.currencyCode === detail.commitment.currencyCode,
      ) ??
      activeAccounts[0];
    setAccountId(defAcc?.id ?? "");
    setPaymentMethodId(
      (detail.commitment as FinancialCommitmentViewDto)
        .expectedPaymentMethodId ?? "",
    );
    setPayoffAmountMinor(nominalRemainingMinor > 0 ? nominalRemainingMinor : null);
    setSettlementDate(todayCivilDate(timezone));
    setReason("");
    setErrorMsg(null);
  }, [open, detail, nominalRemainingMinor, timezone]);

  if (!detail) return null;
  const { commitment } = detail;

  const discountMinor = payoffAmountMinor !== null
    ? nominalRemainingMinor - payoffAmountMinor
    : 0;
  const discountBps = nominalRemainingMinor > 0 && payoffAmountMinor !== null
    ? Math.round((discountMinor / nominalRemainingMinor) * 10000)
    : 0;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!accountId) {
      setErrorMsg("Selecione a conta financeira da quitação.");
      return;
    }
    if (!payoffAmountMinor || payoffAmountMinor <= 0) {
      setErrorMsg("Informe o valor negociado para quitação.");
      return;
    }
    if (reason.trim().length < 3) {
      setErrorMsg("Informe o motivo da quitação antecipada (mín. 3 caracteres).");
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await planningApi.earlyPayoffCommitment(commitment.id, {
        accountId,
        paymentMethodId: paymentMethodId || null,
        payoffAmountMinor,
        settlementDate,
        reason: reason.trim(),
      });
      pushToast({
        tone: "success",
        title: "Compromisso quitado antecipadamente",
        message: discountMinor > 0
          ? `Quitação confirmada com economia de ${
            formatMinor(discountMinor, commitment.currencyCode)
          }. Parcelas futuras removidas das próximas projeções.`
          : "Saldo restante quitado e parcelas futuras encerradas.",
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
    <Modal
      open={open}
      onClose={onClose}
      title="Quitação antecipada total"
      subtitle={`${commitment.name} · ${openInstallments.length} parcela(s) em aberto`}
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
            Confirmar quitação
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] space-y-1.5 text-[12px]">
          <div className="flex justify-between">
            <span className="text-[var(--text-secondary)]">
              Saldo nominal das {openInstallments.length} parcela(s) restantes:
            </span>
            <strong className="tabular-nums text-[var(--text-primary)]">
              {formatMinor(nominalRemainingMinor, commitment.currencyCode)}
            </strong>
          </div>
          {payoffAmountMinor !== null && discountMinor > 0 && (
            <div className="flex justify-between text-[var(--semantic-income)] font-semibold">
              <span>Desconto negociado / economia:</span>
              <span className="tabular-nums">
                {formatMinor(discountMinor, commitment.currencyCode)} (
                {formatBpsPercent(discountBps).replace("+", "")})
              </span>
            </div>
          )}
          {payoffAmountMinor !== null && discountMinor < 0 && (
            <div className="flex justify-between text-[var(--semantic-warning)] font-semibold">
              <span>Acréscimo / encargos sobre nominal:</span>
              <span className="tabular-nums">
                +{formatMinor(Math.abs(discountMinor), commitment.currencyCode)}
              </span>
            </div>
          )}
        </div>

        <CurrencyInput
          id="payoff-amount"
          label="Valor único negociado para quitação"
          required
          currencyCode={commitment.currencyCode}
          valueMinor={payoffAmountMinor}
          onChangeMinor={setPayoffAmountMinor}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="payoff-account"
              className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
            >
              Conta financeira
            </label>
            <select
              id="payoff-account"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="ledger-input text-[13px]"
            >
              {activeAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currencyCode})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="payoff-date"
              className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
            >
              Data da quitação
            </label>
            <input
              id="payoff-date"
              type="date"
              value={settlementDate}
              onChange={(e) => setSettlementDate(e.target.value)}
              className="ledger-input font-mono-ledger text-[13px]"
            />
          </div>
        </div>

        {accountId && (
          <PaymentMethodSelector
            contextId={commitment.contextId}
            accountId={accountId}
            accountName={activeAccounts.find((a) => a.id === accountId)?.name}
            value={paymentMethodId}
            onChange={setPaymentMethodId}
            label="Forma de pagamento"
            allowEmptyOption
            emptyOptionLabel="Não informar"
            autoSelectDefault
            helpId="entry.paymentMethod"
            selectId="payoff-payment-method"
          />
        )}

        <div>
          <label
            htmlFor="payoff-reason"
            className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
          >
            Motivo / Acordo <span className="text-[var(--semantic-expense)]">*</span>
          </label>
          <input
            id="payoff-reason"
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ex.: Desconto de 10% negociado para quitação à vista"
            className="ledger-input"
          />
        </div>

        <p className="text-[11px] text-[var(--text-muted)]">
          Parcelas já pagas permanecem integralmente preservadas. Parcelas
          futuras em aberto serão canceladas sem gerar dupla contagem nas
          projeções seguintes.
        </p>

        {errorMsg && (
          <div
            role="alert"
            className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] text-[13px] text-[var(--semantic-expense)]"
          >
            {errorMsg}
          </div>
        )}
      </form>
    </Modal>
  );
}

function RenegotiateModal({
  open,
  detail,
  timezone,
  onClose,
  onSuccess,
}: {
  open: boolean;
  detail: CommitmentDetailDto | null;
  timezone?: string;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const { pushToast } = useToast();
  const [newTotalRemainingMinor, setNewTotalRemainingMinor] = useState<
    number | null
  >(null);
  const [newInstallmentsCount, setNewInstallmentsCount] = useState(6);
  const [startDate, setStartDate] = useState(() => todayCivilDate(timezone));
  const [nominalDay, setNominalDay] = useState(10);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !detail) return;
    const openSum = detail.installments
      .filter(
        (i) =>
          i.status === "PLANNED" ||
          i.status === "PENDING" ||
          i.status === "PARTIALLY_SETTLED",
      )
      .reduce((s, i) => s + (i.remainingAmountMinor || i.plannedAmountMinor), 0);
    setNewTotalRemainingMinor(openSum > 0 ? openSum : null);
    setNewInstallmentsCount(
      Math.max(1, detail.commitment.openInstallmentsCount ?? 6),
    );
    const today = todayCivilDate(timezone);
    setStartDate(today);
    setNominalDay(detail.commitment.nominalDay);
    setReason("");
    setErrorMsg(null);
  }, [open, detail, timezone]);

  const previewSplit = useMemo(() => {
    if (!newTotalRemainingMinor || newTotalRemainingMinor <= 0) return null;
    try {
      const parts = InstallmentSplitter.splitMinor(
        BigInt(newTotalRemainingMinor),
        newInstallmentsCount,
      ).map((v) => Number(v));
      return { first: parts[0], regular: parts[1] ?? parts[0] };
    } catch {
      return null;
    }
  }, [newTotalRemainingMinor, newInstallmentsCount]);

  if (!detail) return null;
  const { commitment } = detail;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!newTotalRemainingMinor || newTotalRemainingMinor <= 0) {
      setErrorMsg("Informe o novo saldo total restante.");
      return;
    }
    if (reason.trim().length < 3) {
      setErrorMsg("Informe o motivo da renegociação (mín. 3 caracteres).");
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await planningApi.renegotiateCommitment(commitment.id, {
        newTotalRemainingMinor,
        newInstallmentsCount,
        frequency: "MONTHLY",
        nominalDay,
        startDate,
        shortMonthPolicy: commitment.shortMonthPolicy,
        weekendPolicy: commitment.weekendPolicy,
        reason: reason.trim(),
      });
      pushToast({
        tone: "success",
        title: "Financiamento renegociado",
        message: `Novo cronograma v${
          commitment.scheduleVersion + 1
        } gerado preservando todas as parcelas já pagas.`,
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
    <Modal
      open={open}
      onClose={onClose}
      title="Renegociar saldo restante"
      subtitle={`${commitment.name} · Cronograma atual v${commitment.scheduleVersion}`}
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
            Confirmar renegociação
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <p className="text-[12px] text-[var(--text-secondary)]">
          As parcelas já pagas permanecem preservadas. As parcelas futuras em
          aberto serão substituídas pelo novo cronograma{" "}
          <strong>v{commitment.scheduleVersion + 1}</strong>.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <CurrencyInput
            id="reneg-total"
            label="Novo valor total restante"
            required
            currencyCode={commitment.currencyCode}
            valueMinor={newTotalRemainingMinor}
            onChangeMinor={setNewTotalRemainingMinor}
          />
          <div>
            <label
              htmlFor="reneg-count"
              className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
            >
              Novas parcelas
            </label>
            <input
              id="reneg-count"
              type="number"
              min={1}
              max={600}
              value={newInstallmentsCount}
              onChange={(e) =>
                setNewInstallmentsCount(
                  Math.min(600, Math.max(1, Number(e.target.value) || 1)),
                )}
              className="ledger-input tabular-nums"
            />
          </div>
        </div>

        {previewSplit && (
          <div className="p-2.5 rounded-[var(--radius-xs)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-secondary)]">
            Novo plano: 1ª parcela de{" "}
            <strong className="tabular-nums text-[var(--text-primary)]">
              {formatMinor(previewSplit.first, commitment.currencyCode)}
            </strong>{" "}
            e demais de{" "}
            <strong className="tabular-nums text-[var(--text-primary)]">
              {formatMinor(previewSplit.regular, commitment.currencyCode)}
            </strong>
            .
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="reneg-start"
              className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
            >
              1º vencimento do acordo
            </label>
            <input
              id="reneg-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="ledger-input font-mono-ledger text-[13px]"
            />
          </div>
          <div>
            <label
              htmlFor="reneg-day"
              className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
            >
              Dia nominal
            </label>
            <input
              id="reneg-day"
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

        <div>
          <label
            htmlFor="reneg-reason"
            className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
          >
            Motivo do novo acordo <span className="text-[var(--semantic-expense)]">*</span>
          </label>
          <input
            id="reneg-reason"
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ex.: Alongamento de prazo e redução de parcela mensal"
            className="ledger-input"
          />
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] text-[13px] text-[var(--semantic-expense)]"
          >
            {errorMsg}
          </div>
        )}
      </form>
    </Modal>
  );
}

export function CommitmentsPage() {
  const { hasPermission } = useAuth();
  const {
    activeContext,
    activeContextAccounts,
    activeContextCategories,
    dataRevision,
    notifyDataChanged,
    refreshWorkspace,
  } = useFinanceWorkspace();
  const { pushToast } = useToast();

  const [commitments, setCommitments] = useState<FinancialCommitmentDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<CommitmentStatus | "">("");
  const [searchText, setSearchText] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [editingCommitment, setEditingCommitment] =
    useState<FinancialCommitmentViewDto | null>(null);
  const [deleteTarget, setDeleteTarget] =
    useState<FinancialCommitmentDto | null>(null);
  const [selectedCommitmentId, setSelectedCommitmentId] = useState<
    string | null
  >(null);
  const [detail, setDetail] = useState<CommitmentDetailDto | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Seleção múltipla para antecipação de parcelas
  const [selectedInstallmentIds, setSelectedInstallmentIds] = useState<
    string[]
  >([]);
  const [anticipateOpen, setAnticipateOpen] = useState(false);
  const [anticipateAccountId, setAnticipateAccountId] = useState("");
  const [anticipateDate, setAnticipateDate] = useState(todayCivilDate());
  const [anticipateReason, setAnticipateReason] = useState("");
  const [anticipating, setAnticipating] = useState(false);

  const [payoffOpen, setPayoffOpen] = useState(false);
  const [renegotiateOpen, setRenegotiateOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);

  const canManage = activeContext
    ? hasPermission(activeContext.id, "recurrence:manage")
    : false;
  const canSettle = activeContext
    ? hasPermission(activeContext.id, "entry:settle")
    : false;

  const loadCommitments = useCallback(async () => {
    if (!activeContext) return;
    setLoading(true);
    try {
      const { data } = await planningApi.listCommitments(
        activeContext.id,
        statusFilter || undefined,
      );
      setCommitments(data);
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setLoading(false);
    }
  }, [activeContext, statusFilter, pushToast]);

  const loadDetail = useCallback(async (commitmentId: string) => {
    setLoadingDetail(true);
    try {
      const { data } = await planningApi.getCommitmentDetail(commitmentId);
      setDetail(data);
      setSelectedInstallmentIds([]);
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setLoadingDetail(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadCommitments();
  }, [loadCommitments, dataRevision]);

  useEffect(() => {
    if (selectedCommitmentId) {
      void loadDetail(selectedCommitmentId);
    } else {
      setDetail(null);
    }
  }, [selectedCommitmentId, loadDetail, dataRevision]);

  const filteredCommitments = useMemo(() => {
    if (!searchText.trim()) return commitments;
    const q = searchText.trim().toLowerCase();
    return commitments.filter((c) => c.name.toLowerCase().includes(q));
  }, [commitments, searchText]);

  const activeAccounts = useMemo(
    () => activeContextAccounts.filter((a) => a.status === "ACTIVE"),
    [activeContextAccounts],
  );

  async function handleAnticipateSubmit(e: FormEvent) {
    e.preventDefault();
    if (!detail || selectedInstallmentIds.length === 0) return;
    if (!anticipateAccountId) {
      pushToast({
        tone: "error",
        message: "Selecione a conta ou banco do pagamento.",
      });
      return;
    }
    setAnticipating(true);
    try {
      await planningApi.anticipateInstallments(detail.commitment.id, {
        installmentEntryIds: selectedInstallmentIds,
        accountId: anticipateAccountId,
        settlementDate: anticipateDate,
        discountReason: anticipateReason.trim() || undefined,
      });
      pushToast({
        tone: "success",
        title: "Parcelas antecipadas",
        message: `${selectedInstallmentIds.length} parcela(s) paga(s) no caixa atual preservando o valor planejado original.`,
      });
      setAnticipateOpen(false);
      notifyDataChanged();
      void refreshWorkspace();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setAnticipating(false);
    }
  }

  if (!activeContext) {
    return (
      <ContextRequiredNotice featureLabel="gerenciar financiamentos e parcelamentos" />
    );
  }

  const columns: LedgerColumn<FinancialCommitmentDto>[] = [
    {
      key: "name",
      header: "Financiamento & Modalidade",
      renderCell: (row) => (
        <div className="min-w-[190px]">
          <button
            type="button"
            onClick={() => setSelectedCommitmentId(row.id)}
            className="text-left font-medium text-[var(--text-primary)] hover:text-[var(--accent-link)] cursor-pointer"
          >
            {row.name}
          </button>
          <div className="text-[11px] text-[var(--text-secondary)]">
            {humanizeCommitmentType(row.commitmentType)} ·{" "}
            {row.direction === "PAYABLE" ? "A pagar" : "A receber"} · Cronograma{" "}
            v{row.scheduleVersion}
          </div>
        </div>
      ),
    },
    {
      key: "progress",
      header: "Parcelas",
      renderCell: (row) => {
        const paid = row.paidInstallmentsCount ?? 0;
        const pct = row.installmentsCount > 0
          ? Math.round((paid / row.installmentsCount) * 100)
          : 0;
        return (
          <div className="min-w-[110px] space-y-1">
            <div className="text-[12px] font-mono-ledger text-[var(--text-primary)]">
              {paid}/{row.installmentsCount} pagas
            </div>
            <div className="w-24 h-1 rounded-full bg-[var(--bg-surface-active)] overflow-hidden">
              <div
                className="h-full bg-[var(--accent-primary)]"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      },
    },
    {
      key: "period",
      header: "Vigência",
      renderCell: (row) => (
        <span className="font-mono-ledger text-[12px] text-[var(--text-secondary)]">
          {formatCivilDateBR(row.startDate)} → {formatCivilDateBR(row.endDate)}
        </span>
      ),
    },
    {
      key: "remaining",
      header: "Saldo Restante",
      align: "right",
      renderCell: (row) => (
        <div className="text-right tabular-nums">
          <div className="font-semibold text-[var(--text-primary)]">
            {formatMinor(
              row.remainingAmountMinor ?? row.totalAmountMinor,
              row.currencyCode,
            )}
          </div>
          <div className="text-[11px] text-[var(--text-muted)]">
            de {formatMinor(row.totalAmountMinor, row.currencyCode)}
          </div>
        </div>
      ),
    },
    {
      key: "status",
      header: "Situação",
      renderCell: (row) => <CommitmentStatusBadge status={row.status} />,
    },
    {
      key: "actions",
      header: "Ações",
      align: "right",
      renderCell: (row) => (
        <div className="inline-flex items-center gap-1.5">
          {canManage && row.status === "ACTIVE" && (
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Editar ${row.name}`}
              onClick={(e) => {
                e.stopPropagation();
                setEditingCommitment(row);
                setCreateOpen(true);
              }}
            >
              Editar
            </Button>
          )}
          <Button
            variant="subtle"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedCommitmentId(row.id);
            }}
          >
            Cronograma
          </Button>
          {canManage && (
            <button
              type="button"
              aria-label={`Excluir ${row.name}`}
              title="Excluir financiamento definitivamente"
              onClick={(e) => {
                e.stopPropagation();
                setDeleteTarget(row);
              }}
              className="p-1.5 rounded-[var(--radius-xs)] text-[var(--text-muted)] hover:text-[var(--semantic-expense)] hover:bg-[var(--semantic-expense-bg)] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const selectedInstallmentTotalMinor = detail
    ? detail.installments
      .filter((i) => selectedInstallmentIds.includes(i.id))
      .reduce((s, i) => s + (i.remainingAmountMinor || i.plannedAmountMinor), 0)
    : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ContextDot contextType={activeContext.contextType} />
            <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Financiamentos &amp; Parcelamentos · {activeContext.name}
            </h1>
          </div>
          <p className="text-[13px] text-[var(--text-secondary)]">
            Financiamentos, empréstimos e contratos parcelados com soma exata
            atravessando anos do planejamento automaticamente.
          </p>
        </div>

        {canManage && (
          <Button
            variant="primary"
            iconLeft={<Plus className="w-4 h-4" aria-hidden="true" />}
            onClick={() => {
              setEditingCommitment(null);
              setCreateOpen(true);
            }}
          >
            Novo financiamento
          </Button>
        )}
      </div>

      {/* Filtros */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-3 flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-[200px]">
          <label
            htmlFor="comm-search"
            className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
          >
            Buscar financiamento
          </label>
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-2.5"
              aria-hidden="true"
            />
            <input
              id="comm-search"
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Ex.: Financiamento, Empréstimo..."
              className="ledger-input h-8 pl-8 text-[12px]"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="comm-status-filter"
            className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
          >
            Situação
          </label>
          <select
            id="comm-status-filter"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as CommitmentStatus | "")}
            className="ledger-input h-8 text-[12px]"
          >
            <option value="">Todos</option>
            <option value="ACTIVE">Ativos</option>
            <option value="SETTLED">Quitados</option>
            <option value="RENEGOTIATED">Renegociados</option>
            <option value="CANCELLED">Cancelados</option>
          </select>
        </div>
      </div>

      {/* Tabela principal */}
      <DataLedgerTable
        ariaLabel="Lista de compromissos limitados"
        rows={filteredCommitments}
        getRowKey={(r) => r.id}
        columns={columns}
        loading={loading}
        onRowClick={(r) => setSelectedCommitmentId(r.id)}
        renderMobileRow={(row) => (
          <div className="space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                  {row.name}
                </div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  {humanizeCommitmentType(row.commitmentType)} ·{" "}
                  {row.paidInstallmentsCount ?? 0}/{row.installmentsCount} pagas
                </div>
              </div>
              <span className="text-[13px] font-semibold tabular-nums text-[var(--text-primary)]">
                {formatMinor(
                  row.remainingAmountMinor ?? row.totalAmountMinor,
                  row.currencyCode,
                )}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <CommitmentStatusBadge status={row.status} />
              <span className="font-mono-ledger text-[var(--text-muted)]">
                Até {formatCivilDateBR(row.endDate)}
              </span>
            </div>
          </div>
        )}
        emptyState={
          <EmptyState
            icon={<CalendarClock className="w-5 h-5" aria-hidden="true" />}
            title="Nenhum financiamento ou parcelamento cadastrado"
            description="Controle financiamentos, empréstimos e contratos em parcelas exatas que atravessam os anos automaticamente sem distorcer o planejamento mensal."
            action={
              canManage ? (
                <Button
                  variant="primary"
                  iconLeft={<Plus className="w-4 h-4" aria-hidden="true" />}
                  onClick={() => {
                    setEditingCommitment(null);
                    setCreateOpen(true);
                  }}
                >
                  Novo financiamento
                </Button>
              ) : undefined
            }
          />
        }
      />

      {/* Drawer de Cadastro / Edição */}
      <CommitmentDrawer
        open={createOpen}
        context={activeContext}
        categories={activeContextCategories}
        accounts={activeContextAccounts}
        editingCommitment={editingCommitment}
        onClose={() => {
          setCreateOpen(false);
          setEditingCommitment(null);
        }}
        onSuccess={() => {
          notifyDataChanged();
          void refreshWorkspace();
        }}
        onRequestDelete={(c) => setDeleteTarget(c)}
      />

      {/* Drawer de Detalhe & Cronograma */}
      <Drawer
        open={Boolean(selectedCommitmentId)}
        onClose={() => setSelectedCommitmentId(null)}
        title={detail?.commitment.name ?? "Cronograma do financiamento"}
        subtitle={
          detail
            ? `${humanizeCommitmentType(detail.commitment.commitmentType)} · Cronograma v${detail.commitment.scheduleVersion}`
            : undefined
        }
        widthClass="w-full sm:w-[600px]"
      >
        {loadingDetail ? (
          <p className="text-[13px] text-[var(--text-muted)]">
            Carregando cronograma de parcelas...
          </p>
        ) : !detail ? null : (
          <div className="space-y-4">
            {/* Faixa resumo */}
            <div className="grid grid-cols-3 gap-2 p-3 rounded-[var(--radius-md)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[12px]">
              <div>
                <span className="block text-[var(--text-muted)]">
                  Contratado
                </span>
                <strong className="tabular-nums text-[var(--text-primary)]">
                  {formatMinor(
                    detail.commitment.totalAmountMinor,
                    detail.commitment.currencyCode,
                  )}
                </strong>
              </div>
              <div>
                <span className="block text-[var(--text-muted)]">
                  Restante em aberto
                </span>
                <strong className="tabular-nums text-[var(--text-primary)]">
                  {formatMinor(
                    detail.commitment.remainingAmountMinor ?? 0,
                    detail.commitment.currencyCode,
                  )}
                </strong>
              </div>
              <div>
                <span className="block text-[var(--text-muted)]">Situação</span>
                <div className="mt-0.5">
                  <CommitmentStatusBadge status={detail.commitment.status} />
                </div>
              </div>
            </div>

            {/* Ações do compromisso ativo */}
            {detail.commitment.status === "ACTIVE" && (
              <div className="flex flex-wrap items-center gap-2">
                {canSettle && selectedInstallmentIds.length > 0 && (
                  <Button
                    variant="primary"
                    size="sm"
                    iconLeft={
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    }
                    onClick={() => {
                      const defAcc = activeAccounts.find(
                        (a) => a.id === detail.commitment.expectedAccountId,
                      ) ?? activeAccounts[0];
                      setAnticipateAccountId(defAcc?.id ?? "");
                      setAnticipateDate(todayCivilDate(activeContext.timezone));
                      setAnticipateReason("");
                      setAnticipateOpen(true);
                    }}
                  >
                    Antecipar {selectedInstallmentIds.length} parcela(s)
                  </Button>
                )}

                {canSettle && canManage && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setPayoffOpen(true)}
                  >
                    Quitar antecipado c/ desconto
                  </Button>
                )}

                {canManage && (
                  <>
                    <Button
                      variant="secondary"
                      size="sm"
                      iconLeft={
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      }
                      onClick={() => {
                        setEditingCommitment(detail.commitment);
                        setCreateOpen(true);
                      }}
                    >
                      Editar
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      iconLeft={
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      }
                      onClick={() => setRenegotiateOpen(true)}
                    >
                      Renegociar saldo
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setCancelOpen(true)}
                    >
                      Cancelar
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      iconLeft={
                        <Trash2
                          className="w-3.5 h-3.5 text-[var(--semantic-expense)]"
                          aria-hidden="true"
                        />
                      }
                      onClick={() => setDeleteTarget(detail.commitment)}
                    >
                      Excluir
                    </Button>
                  </>
                )}
              </div>
            )}

            {detail.commitment.status !== "ACTIVE" && canManage && (
              <div className="flex justify-end">
                <Button
                  variant="danger"
                  size="sm"
                  iconLeft={<Trash2 className="w-3.5 h-3.5" aria-hidden="true" />}
                  onClick={() => setDeleteTarget(detail.commitment)}
                >
                  Excluir definitivamente
                </Button>
              </div>
            )}

            {/* Lista de parcelas */}
            <div className="border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden divide-y divide-[var(--border-hairline)]">
              {detail.installments.map((inst) => {
                const canAnticipate =
                  inst.status === "PLANNED" || inst.status === "PENDING";
                const isPartial = inst.status === "PARTIALLY_SETTLED";
                const checked = selectedInstallmentIds.includes(inst.id);
                return (
                  <div
                    key={inst.id}
                    className={`px-3.5 py-2.5 flex items-center justify-between gap-2 text-[12px] ${
                      inst.status === "CANCELLED" || inst.status === "IGNORED"
                        ? "bg-[var(--bg-surface-subtle)]/40 opacity-65"
                        : "bg-[var(--bg-surface)]"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {detail.commitment.status === "ACTIVE" &&
                        canAnticipate &&
                        canSettle && (
                        <input
                          type="checkbox"
                          checked={checked}
                          aria-label={`Selecionar parcela ${
                            inst.commitmentInstallmentNo ?? ""
                          }`}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedInstallmentIds((prev) => [
                                ...prev,
                                inst.id,
                              ]);
                            } else {
                              setSelectedInstallmentIds((prev) =>
                                prev.filter((id) => id !== inst.id)
                              );
                            }
                          }}
                          className="accent-[var(--accent-primary)]"
                        />
                      )}
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <InstallmentTagBadge
                            current={inst.commitmentInstallmentNo}
                            total={detail.commitment.installmentsCount}
                          />
                          <span className="font-mono-ledger text-[var(--text-primary)]">
                            {formatCivilDateBR(inst.dueDate)}
                          </span>
                          <EntryStatusBadge
                            status={inst.effectiveStatus}
                            plannedMinor={inst.plannedAmountMinor}
                            settledMinor={inst.settledAmountMinor}
                          />
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          Mês ref. {formatCivilDateBR(inst.competenceDate)}
                          {inst.lastSettlementDate
                            ? ` · Pago em ${
                              formatCivilDateBR(inst.lastSettlementDate)
                            }`
                            : ""}
                        </div>
                        {isPartial && (
                          <div className="text-[11px] text-[var(--accent-link)]">
                            Parcela já parcialmente paga — quite o restante diretamente em Lançamentos & Extrato.
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="text-right tabular-nums shrink-0">
                      <div className="font-semibold text-[var(--text-primary)]">
                        {formatMinor(inst.plannedAmountMinor, inst.currencyCode)}
                      </div>
                      {inst.settledAmountMinor > 0 &&
                        inst.settledAmountMinor !== inst.plannedAmountMinor && (
                        <div className="text-[10px] text-[var(--semantic-income)]">
                          Pago:{" "}
                          {formatMinor(
                            inst.settledAmountMinor,
                            inst.currencyCode,
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Drawer>

      {/* Modal Antecipar Parcelas Selecionadas */}
      <Modal
        open={anticipateOpen}
        onClose={() => setAnticipateOpen(false)}
        title="Antecipar parcelas selecionadas"
        subtitle={
          detail
            ? `${selectedInstallmentIds.length} parcela(s) · Nominal ${
              formatMinor(
                selectedInstallmentTotalMinor,
                detail.commitment.currencyCode,
              )
            }`
            : undefined
        }
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setAnticipateOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={anticipating}
              onClick={(e) => void handleAnticipateSubmit(e)}
            >
              Confirmar antecipação
            </Button>
          </>
        }
      >
        <form
          onSubmit={(e) => void handleAnticipateSubmit(e)}
          className="space-y-3"
        >
          <p className="text-[12px] text-[var(--text-secondary)]">
            As parcelas selecionadas serão pagas na data abaixo e seu mês de
            referência será ajustado para o mês do pagamento, preservando o
            valor planejado original.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="ant-account"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Conta / Banco
              </label>
              <select
                id="ant-account"
                value={anticipateAccountId}
                onChange={(e) => setAnticipateAccountId(e.target.value)}
                className="ledger-input text-[13px]"
              >
                {activeAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.currencyCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="ant-date"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Data do pagamento
              </label>
              <input
                id="ant-date"
                type="date"
                value={anticipateDate}
                onChange={(e) => setAnticipateDate(e.target.value)}
                className="ledger-input font-mono-ledger text-[13px]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="ant-reason"
              className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
            >
              Observação (opcional)
            </label>
            <input
              id="ant-reason"
              type="text"
              value={anticipateReason}
              onChange={(e) => setAnticipateReason(e.target.value)}
              placeholder="Ex.: Antecipação das últimas parcelas"
              className="ledger-input text-[13px]"
            />
          </div>
        </form>
      </Modal>

      <EarlyPayoffModal
        open={payoffOpen}
        detail={detail}
        accounts={activeContextAccounts}
        timezone={activeContext.timezone}
        onClose={() => setPayoffOpen(false)}
        onSuccess={() => {
          notifyDataChanged();
          void refreshWorkspace();
        }}
      />

      <RenegotiateModal
        open={renegotiateOpen}
        detail={detail}
        timezone={activeContext.timezone}
        onClose={() => setRenegotiateOpen(false)}
        onSuccess={() => {
          notifyDataChanged();
          void refreshWorkspace();
        }}
      />

      <ReasonActionModal
        open={cancelOpen}
        title="Cancelar financiamento / parcelamento"
        subtitle={detail?.commitment.name ?? ""}
        confirmLabel="Confirmar cancelamento"
        placeholder="Ex.: Contrato rescindido sem cobranças futuras"
        danger
        onClose={() => setCancelOpen(false)}
        onConfirm={async (reason) => {
          if (!detail) return;
          await planningApi.cancelCommitment(detail.commitment.id, { reason });
          pushToast({
            tone: "info",
            message:
              "Parcelas futuras canceladas e financiamento marcado como Cancelado.",
          });
          notifyDataChanged();
        }}
      />

      <SafeDeleteConfirmModal
        open={Boolean(deleteTarget)}
        entityLabel="financiamento / parcelamento"
        itemName={deleteTarget?.name ?? ""}
        itemSummary={
          deleteTarget
            ? `${humanizeCommitmentType(deleteTarget.commitmentType)} · ${deleteTarget.installmentsCount}x · Total ${formatMinor(deleteTarget.totalAmountMinor, deleteTarget.currencyCode)}`
            : undefined
        }
        blockedReason={
          deleteTarget && (deleteTarget.paidInstallmentsCount ?? 0) > 0
            ? `Este contrato já possui ${deleteTarget.paidInstallmentsCount} parcela(s) liquidada(s).`
            : null
        }
        cascadeNotice="Todas as parcelas em aberto serão removidas definitivamente das projeções e relatórios."
        alternatives={
          deleteTarget && deleteTarget.status === "ACTIVE"
            ? [
                {
                  label: "Cancelar parcelas futuras (mantém histórico)",
                  variant: "secondary",
                  onClick: () => {
                    setSelectedCommitmentId(deleteTarget.id);
                    setDeleteTarget(null);
                    setCancelOpen(true);
                  },
                },
              ]
            : []
        }
        onClose={() => setDeleteTarget(null)}
        onConfirmDelete={async () => {
          if (!deleteTarget) return;
          const deletedName = deleteTarget.name;
          await planningApi.deleteCommitment(deleteTarget.id);
          pushToast({
            tone: "success",
            title: "Financiamento excluído",
            message: `"${deletedName}" e suas parcelas em aberto foram excluídos definitivamente.`,
          });
          if (selectedCommitmentId === deleteTarget.id) {
            setSelectedCommitmentId(null);
          }
          setDeleteTarget(null);
          notifyDataChanged();
          void refreshWorkspace();
        }}
      />
    </div>
  );
}

import { useEffect, useState } from "react";
import {
  Download,
  Lock,
  Paperclip,
  Pencil,
  Percent,
  PiggyBank,
  RotateCcw,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  CategoryDto,
  EntryAttachmentDto,
  FinancialAccountDto,
  FinancialEntryDto,
  IndexedExpenseDivergenceDto,
} from "@finance/contracts";
import { useOptionalFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { indexedExpensesApi, ledgerApi } from "@/shared/api/services.ts";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  formatCivilDateBR,
  formatDateTimeBR,
  formatMinor,
  formatVariancePair,
} from "@/shared/money/moneyFormatters.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { Drawer } from "@/shared/ui/Drawer.tsx";
import {
  EntryStatusBadge,
  InstallmentTagBadge,
  RecurrenceTagBadge,
  ToneBadge,
} from "@/shared/ui/Badge.tsx";
import { formatEntryDisplayHeader } from "@/shared/ui/entryDisplayLabel.ts";
import { IndexedDivergenceBanner } from "@/features/planning/IndexedDivergenceBanner.tsx";
import { resolveEntryDisplayAccount } from "./entryAccountDisplay.ts";

export function EntryDetailDrawer({
  entry,
  categories,
  accounts,
  canSettle,
  canReverse,
  canCancel,
  canAttach,
  onClose,
  onRequestSettle,
  onRequestSettleWithReserve,
  onRequestReverse,
  onRequestCancel,
  onRequestDelete,
  onRequestEdit,
  onRequestEditScope,
  onRequestConfirmPending,
  canCreateEntry = true,
  canUpdateEntry = true,
  onDivergenceResolved,
}: {
  entry: FinancialEntryDto | null;
  categories: CategoryDto[];
  accounts: FinancialAccountDto[];
  canSettle: boolean;
  canReverse: boolean;
  canCancel: boolean;
  canAttach: boolean;
  onClose: () => void;
  onRequestSettle: (entry: FinancialEntryDto) => void;
  onRequestSettleWithReserve?: (entry: FinancialEntryDto) => void;
  onRequestReverse: (entry: FinancialEntryDto) => void;
  onRequestCancel: (entry: FinancialEntryDto) => void;
  onRequestDelete?: (entry: FinancialEntryDto) => void;
  onRequestEdit?: (entry: FinancialEntryDto) => void;
  onRequestEditScope?: (entry: FinancialEntryDto) => void;
  onRequestConfirmPending?: (entry: FinancialEntryDto) => void;
  canCreateEntry?: boolean;
  canUpdateEntry?: boolean;
  onDivergenceResolved?: () => void;
}) {
  const workspace = useOptionalFinanceWorkspace();
  const paymentMethodsByAccount = workspace?.paymentMethodsByAccount;
  const { pushToast } = useToast();
  const [attachmentsByEntry, setAttachmentsByEntry] = useState<
    Record<string, EntryAttachmentDto[]>
  >({});
  const [loadingAtt, setLoadingAtt] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [entryDivergences, setEntryDivergences] = useState<
    IndexedExpenseDivergenceDto[]
  >([]);

  useEffect(() => {
    if (!entry) return;
    const entryId = entry.id;
    let active = true;
    async function loadAttachments() {
      setLoadingAtt(true);
      try {
        const { data } = await ledgerApi.listAttachments(entryId);
        if (active) {
          setAttachmentsByEntry((prev) => ({ ...prev, [entryId]: data }));
        }
      } catch {
        // Mantém eventuais anexos da sessão se a consulta falhar
      } finally {
        if (active) setLoadingAtt(false);
      }
    }
    void loadAttachments();
    return () => {
      active = false;
    };
  }, [entry?.id]);

  useEffect(() => {
    if (
      !entry ||
      entry.amountMode !== "PERCENTAGE_OF_REVENUE" ||
      (!entry.indexation?.openDivergenceId &&
        entry.status !== "SETTLED" &&
        entry.status !== "PARTIALLY_SETTLED")
    ) {
      setEntryDivergences([]);
      return;
    }
    const targetEntryId = entry.id;
    let active = true;
    indexedExpensesApi
      .listDivergences(entry.contextId, { status: "OPEN" })
      .then((res) => {
        if (!active) return;
        setEntryDivergences(
          res.data.filter((d) => d.expenseEntryId === targetEntryId),
        );
      })
      .catch(() => {
        if (active) setEntryDivergences([]);
      });
    return () => {
      active = false;
    };
  }, [
    entry?.id,
    entry?.contextId,
    entry?.amountMode,
    entry?.status,
    entry?.indexation?.openDivergenceId,
  ]);

  if (!entry) return null;
  const attachments = attachmentsByEntry[entry.id] ?? [];

  const displayHeader = formatEntryDisplayHeader(entry, categories);
  const displayAccount = resolveEntryDisplayAccount(
    entry,
    accounts,
    paymentMethodsByAccount,
  );

  const variance = formatVariancePair(
    entry.plannedAmountMinor,
    entry.settledAmountMinor,
    entry.currencyCode,
  );

  const isSettleable = entry.status === "PLANNED" ||
    entry.status === "PENDING" ||
    entry.status === "PARTIALLY_SETTLED";
  const hasSettledValue = entry.settledAmountMinor > 0;
  const isCancellable = isSettleable && !hasSettledValue;
  const canEditStandalone = Boolean(
    canUpdateEntry &&
      onRequestEdit &&
      !entry.recurrenceRuleId &&
      !entry.commitmentId &&
      entry.status !== "CANCELLED",
  );
  const isIncome = entry.entryKind === "INCOME";

  async function handleFileUpload(file: File | undefined) {
    if (!file || !entry) return;
    if (file.size > 10_485_760) {
      pushToast({
        tone: "error",
        message: "O comprovante deve ter no máximo 10 MB.",
      });
      return;
    }
    setUploading(true);
    try {
      const { data } = await ledgerApi.uploadAttachment(entry.id, file);
      setAttachmentsByEntry((prev) => ({
        ...prev,
        [entry.id]: [data, ...(prev[entry.id] ?? [])],
      }));
      pushToast({
        tone: "success",
        message: "Comprovante anexado com segurança ao lançamento.",
      });
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setUploading(false);
    }
  }

  async function handleDownload(att: EntryAttachmentDto) {
    try {
      const blob = await ledgerApi.downloadAttachment(att.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = att.fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    }
  }

  return (
    <Drawer
      open={Boolean(entry)}
      onClose={onClose}
      title={displayHeader.title}
      subtitle={
        <div className="flex flex-wrap items-center gap-2 mt-1">
          <EntryStatusBadge
            status={entry.effectiveStatus}
            plannedMinor={entry.plannedAmountMinor}
            settledMinor={entry.settledAmountMinor}
          />
          {entry.recurrenceRuleId && (
            <RecurrenceTagBadge isOverride={entry.isRecurrenceOverride} />
          )}
          {entry.commitmentId && (
            <InstallmentTagBadge current={entry.commitmentInstallmentNo} />
          )}
          <span>
            {entry.entryKind === "INCOME" ? "Receita" : "Despesa"}
            {displayHeader.secondaryCategoryLabel
              ? ` · ${displayHeader.secondaryCategoryLabel}`
              : ""}
          </span>
        </div>
      }
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {canEditStandalone && onRequestEdit && (
              <Button
                variant="secondary"
                size="sm"
                iconLeft={<Pencil className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => onRequestEdit(entry)}
              >
                Editar lançamento
              </Button>
            )}
            {entry.recurrenceRuleId && isSettleable && onRequestEditScope && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onRequestEditScope(entry)}
              >
                Editar na série
              </Button>
            )}
            {entry.status === "PLANNED" && onRequestConfirmPending && (
              <Button
                variant="subtle"
                size="sm"
                onClick={() => onRequestConfirmPending(entry)}
              >
                Confirmar conta (Pendente)
              </Button>
            )}
            {hasSettledValue && canReverse && (
              <Button
                variant="subtle"
                size="sm"
                iconLeft={<RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => onRequestReverse(entry)}
              >
                Desfazer pagamento (Estorno)
              </Button>
            )}
            {isCancellable && canCancel && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onRequestCancel(entry)}
                className="text-[var(--semantic-expense)]"
              >
                Cancelar lançamento
              </Button>
            )}
            {canCancel &&
              onRequestDelete &&
              entry.settledAmountMinor === 0 &&
              entry.status !== "CANCELLED" && (
              <Button
                variant="ghost"
                size="sm"
                iconLeft={<Trash2 className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => onRequestDelete(entry)}
                className="text-[var(--semantic-expense)]"
              >
                Excluir definitivamente
              </Button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={onClose}>
              Fechar
            </Button>
            {isSettleable &&
              canSettle &&
              entry.entryKind === "EXPENSE" &&
              onRequestSettleWithReserve && (
              <Button
                variant="subtle"
                size="sm"
                iconLeft={<PiggyBank className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => onRequestSettleWithReserve(entry)}
              >
                Pagar utilizando reserva
              </Button>
            )}
            {isSettleable && canSettle && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => onRequestSettle(entry)}
              >
                {isIncome ? "Receber" : "Pagar"}
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        {entryDivergences.length > 0 && (
          <IndexedDivergenceBanner
            divergences={entryDivergences}
            canCreateEntry={canCreateEntry}
            canUpdateEntry={canUpdateEntry}
            compact
            onResolved={() => {
              setEntryDivergences([]);
              onDivergenceResolved?.();
            }}
          />
        )}

        {entry.amountMode === "PERCENTAGE_OF_REVENUE" && entry.indexation && (
          <div className="p-3.5 rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]/70 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                <Percent className="w-3.5 h-3.5 text-[var(--accent-link)]" aria-hidden="true" />
                Regra percentual sobre receita
              </span>
              {entry.indexation.awaitingBaseRevenue ? (
                <ToneBadge tone="flow">Aguardando receita base no mês</ToneBadge>
              ) : (
                <ToneBadge tone="accent">
                  {entry.indexation.formulaLabelPT}
                </ToneBadge>
              )}
            </div>
            <div className="text-[12px] text-[var(--text-secondary)] flex flex-wrap items-center justify-between gap-2">
              <span>{entry.indexation.formulaLabelPT}</span>
              {entry.indexation.lastComputedBaseMinor !== null && (
                <span className="tabular-nums">
                  Base apurada:{" "}
                  <strong className="text-[var(--text-primary)]">
                    {formatMinor(
                      entry.indexation.lastComputedBaseMinor,
                      entry.currencyCode,
                    )}
                  </strong>
                </span>
              )}
            </div>
          </div>
        )}

        {/* Bloco Previsto vs Pago/Recebido */}
        <div className="border border-[var(--border-hairline)] rounded-[var(--radius-md)] divide-y divide-[var(--border-hairline)]">
          <div className="px-3.5 py-2.5 flex items-center justify-between">
            <span className="text-[12px] text-[var(--text-secondary)] flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
              {entry.amountMode === "PERCENTAGE_OF_REVENUE"
                ? "Valor calculado / previsto"
                : "Valor previsto original"}
            </span>
            <span className="text-[14px] font-semibold tabular-nums text-[var(--text-primary)]">
              {formatMinor(entry.plannedAmountMinor, entry.currencyCode)}
            </span>
          </div>

          <div className="px-3.5 py-2.5 flex items-center justify-between">
            <span className="text-[12px] text-[var(--text-secondary)]">
              {isIncome ? "Valor recebido acumulado" : "Valor pago acumulado"}
            </span>
            <span className="text-[14px] font-semibold tabular-nums text-[var(--text-primary)]">
              {formatMinor(entry.settledAmountMinor, entry.currencyCode)}
            </span>
          </div>

          <div className="px-3.5 py-2.5 flex items-center justify-between bg-[var(--bg-surface-subtle)]/50">
            <span className="text-[12px] text-[var(--text-secondary)]">
              Diferença (Pago vs. Previsto)
            </span>
            <span className="text-[13px] font-semibold tabular-nums text-[var(--text-primary)]">
              {entry.settledAmountMinor === 0
                ? isIncome
                  ? "Aguardando recebimento"
                  : "Aguardando pagamento"
                : `${variance.absoluteText} (${variance.percentText})`}
            </span>
          </div>
        </div>

        {/* Dimensões Temporais */}
        <dl className="grid grid-cols-2 gap-3 text-[13px]">
          <div className="p-2.5 rounded-[var(--radius-sm)] border border-[var(--border-hairline)]">
            <dt className="text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
              Mês de referência (DRE)
            </dt>
            <dd className="mt-0.5 font-mono-ledger text-[var(--text-primary)]">
              {formatCivilDateBR(entry.competenceDate)}
            </dd>
          </div>
          <div className="p-2.5 rounded-[var(--radius-sm)] border border-[var(--border-hairline)]">
            <dt className="text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
              Vencimento
            </dt>
            <dd className="mt-0.5 font-mono-ledger text-[var(--text-primary)]">
              {formatCivilDateBR(entry.dueDate)}
            </dd>
          </div>
          <div className="p-2.5 rounded-[var(--radius-sm)] border border-[var(--border-hairline)]">
            <dt className="text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
              {isIncome ? "Data do recebimento" : "Data do pagamento"}
            </dt>
            <dd className="mt-0.5 font-mono-ledger text-[var(--text-primary)]">
              {formatCivilDateBR(entry.lastSettlementDate)}
            </dd>
          </div>
          <div className="p-2.5 rounded-[var(--radius-sm)] border border-[var(--border-hairline)]">
            <dt className="text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
              {hasSettledValue
                ? isIncome
                  ? "Conta / Banco de entrada"
                  : "Conta / Banco de saída"
                : isIncome
                ? "Conta prevista de entrada"
                : "Conta prevista de saída"}
            </dt>
            <dd className="mt-0.5 text-[var(--text-primary)] space-y-0.5">
              <div className="truncate font-medium">
                {displayAccount.accountName}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] truncate">
                Forma:{" "}
                {displayAccount.paymentMethodName ?? "Não informada"}
              </div>
              {displayAccount.kind === "SETTLED" &&
                displayAccount.expectedAccountName &&
                displayAccount.expectedAccountName !== displayAccount.accountName && (
                <div className="text-[11px] text-[var(--text-muted)] truncate">
                  Prevista: {displayAccount.expectedAccountName}
                </div>
              )}
            </dd>
          </div>
        </dl>

        {entry.notes && (
          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1">
              Observações
            </h3>
            <p className="text-[13px] text-[var(--text-secondary)] p-3 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)]">
              {entry.notes}
            </p>
          </div>
        )}

        {entry.closedCycleOverrideReason && (
          <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] text-[12px] text-[var(--semantic-warning)]">
            <strong>Motivo de alteração em ano já encerrado:</strong>{" "}
            {entry.closedCycleOverrideReason}
          </div>
        )}

        {entry.cancellationReason && (
          <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] border border-[var(--semantic-expense-border)] text-[12px] text-[var(--semantic-expense)]">
            <strong>Motivo do cancelamento:</strong> {entry.cancellationReason}
          </div>
        )}

        {/* Comprovantes / Anexos */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] flex items-center gap-1.5">
              <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />
              Comprovantes e anexos
            </h3>
            {canAttach && entry.status !== "CANCELLED" && (
              <label className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent-link)] hover:underline cursor-pointer">
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                {uploading ? "Enviando..." : "Anexar arquivo"}
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp"
                  disabled={uploading}
                  onChange={(e) => {
                    void handleFileUpload(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                  className="sr-only"
                />
              </label>
            )}
          </div>

          {loadingAtt ? (
            <p className="text-[12px] text-[var(--text-muted)] py-2">
              Carregando comprovantes...
            </p>
          ) : attachments.length === 0 ? (
            <p className="text-[12px] text-[var(--text-muted)] py-2">
              Anexe um comprovante em PDF ou imagem (máx. 10 MB) para vincular a
              este lançamento.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] rounded-[var(--radius-sm)]">
              {attachments.map((att) => (
                <li
                  key={att.id}
                  className="px-3 py-2 flex items-center justify-between gap-2 text-[12px]"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-[var(--text-primary)] truncate">
                      {att.fileName}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {Math.max(1, Math.round(att.sizeBytes / 1024))} KB ·{" "}
                      {formatDateTimeBR(att.createdAt)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDownload(att)}
                    aria-label={`Baixar ${att.fileName}`}
                    className="p-1.5 rounded-[var(--radius-xs)] text-[var(--accent-link)] hover:bg-[var(--bg-surface-subtle)] cursor-pointer shrink-0"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="pt-2 border-t border-[var(--border-hairline)] text-[11px] text-[var(--text-muted)]">
          Registrado em {formatDateTimeBR(entry.createdAt)} · Lançamentos já
          pagos ou recebidos preservam histórico imutável (utilize Desfazer
          pagamento se precisar corrigir).
        </div>
      </div>
    </Drawer>
  );
}

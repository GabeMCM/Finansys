import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, Plus, RotateCcw } from "lucide-react";
import type { StatementMovementLineDto } from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { ledgerApi, type LedgerMovementViewDto } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  formatCivilDateBR,
  formatMinor,
  formatRateBR,
} from "@/shared/money/moneyFormatters.ts";
import { NeutralDreBadge, ToneBadge } from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { DataLedgerTable, type LedgerColumn } from "@/shared/ui/DataLedgerTable.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { ReasonActionModal } from "@/features/ledger/EntryActionModals.tsx";

interface TransferViewRow {
  id: string;
  transferDate: string;
  sourceAccountId: string | null;
  sourceContextId: string | null;
  sourceAmountMinor: number | null;
  sourceCurrencyCode: string | null;
  targetAccountId: string | null;
  targetContextId: string | null;
  targetAmountMinor: number | null;
  targetCurrencyCode: string | null;
  appliedExchangeRate: string;
  description: string;
  sourcePaymentMethodName?: string | null;
  targetPaymentMethodName?: string | null;
  isIntercontext: boolean;
  status: "COMPLETED" | "REVERSED";
}

export function TransfersPage() {
  const { hasPermission } = useAuth();
  const {
    contexts,
    activeContext,
    accountsByContext,
    dataRevision,
    refreshWorkspace,
    notifyDataChanged,
    openQuickEntry,
  } = useFinanceWorkspace();
  const { pushToast } = useToast();

  const [transfers, setTransfers] = useState<TransferViewRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [reverseTarget, setReverseTarget] = useState<TransferViewRow | null>(
    null,
  );

  const allAccounts = useMemo(
    () => Object.values(accountsByContext).flat(),
    [accountsByContext],
  );

  const loadTransfers = useCallback(async () => {
    if (allAccounts.length === 0) {
      setTransfers([]);
      return;
    }

    setLoading(true);
    try {
      // Consulta movimentos de transferência diretamente do razão imutável das contas autorizadas
      const results = await Promise.all(
        allAccounts.map(async (acc) => {
          try {
            const res = await ledgerApi.getAccountStatement(acc.id, {
              page: 1,
              pageSize: 50,
            });
            return res.data.movements.filter(
              (m) =>
                (m.movementType === "TRANSFER_OUT" ||
                  m.movementType === "TRANSFER_IN") &&
                Boolean(m.transferId),
            );
          } catch {
            return [] as StatementMovementLineDto[];
          }
        }),
      );

      const byTransferId = new Map<string, TransferViewRow>();
      for (const line of results.flat()) {
        if (!line.transferId) continue;
        const existing = byTransferId.get(line.transferId) ?? {
          id: line.transferId,
          transferDate: line.movementDate,
          sourceAccountId: null,
          sourceContextId: null,
          sourceAmountMinor: null,
          sourceCurrencyCode: null,
          targetAccountId: null,
          targetContextId: null,
          targetAmountMinor: null,
          targetCurrencyCode: null,
          appliedExchangeRate: line.appliedExchangeRate,
          description: line.description,
          isIntercontext: false,
          status: "COMPLETED",
        };

        if (line.movementType === "TRANSFER_OUT") {
          existing.sourceAccountId = line.accountId;
          existing.sourceContextId = line.contextId;
          existing.sourceAmountMinor = line.amountMinor;
          existing.sourceCurrencyCode = line.currencyCode;
          existing.description = line.description;
          existing.sourcePaymentMethodName =
            (line as LedgerMovementViewDto).paymentMethodName ?? null;
        } else if (line.movementType === "TRANSFER_IN") {
          existing.targetAccountId = line.accountId;
          existing.targetContextId = line.contextId;
          existing.targetAmountMinor = line.amountMinor;
          existing.targetCurrencyCode = line.currencyCode;
          existing.targetPaymentMethodName =
            (line as LedgerMovementViewDto).paymentMethodName ?? null;
        }

        if (line.reversedByMovementId) {
          existing.status = "REVERSED";
        }
        if (
          existing.sourceContextId &&
          existing.targetContextId &&
          existing.sourceContextId !== existing.targetContextId
        ) {
          existing.isIntercontext = true;
        }

        byTransferId.set(line.transferId, existing);
      }

      const list = Array.from(byTransferId.values()).filter((t) =>
        !activeContext ||
        t.sourceContextId === activeContext.id ||
        t.targetContextId === activeContext.id
      );
      list.sort((a, b) => b.transferDate.localeCompare(a.transferDate));
      setTransfers(list);
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setLoading(false);
    }
  }, [allAccounts, activeContext, pushToast]);

  useEffect(() => {
    void loadTransfers();
  }, [loadTransfers, dataRevision]);

  function resolveAccountName(id: string | null): string {
    if (!id) return "Outra conta";
    return allAccounts.find((a) => a.id === id)?.name ?? "Conta";
  }

  function resolveContextName(id: string | null): string {
    if (!id) return "Perfil";
    return contexts.find((c) => c.id === id)?.name ?? "Perfil";
  }

  const canCreate = activeContext
    ? hasPermission(activeContext.id, "transfer:create")
    : true;
  const canReverse = activeContext
    ? hasPermission(activeContext.id, "transfer:reverse")
    : false;

  const columns: LedgerColumn<TransferViewRow>[] = [
    {
      key: "date",
      header: "Data",
      renderCell: (row) => (
        <span className="font-mono-ledger text-[12px] text-[var(--text-secondary)]">
          {formatCivilDateBR(row.transferDate)}
        </span>
      ),
    },
    {
      key: "route",
      header: "Origem → Destino",
      renderCell: (row) => (
        <div>
          <div className="font-medium text-[var(--text-primary)]">
            {resolveAccountName(row.sourceAccountId)}
            {row.sourcePaymentMethodName ? ` (${row.sourcePaymentMethodName})` : ""}{" "}
            → {resolveAccountName(row.targetAccountId)}
            {row.targetPaymentMethodName ? ` (${row.targetPaymentMethodName})` : ""}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1.5 flex-wrap mt-0.5">
            {row.isIntercontext ? (
              <ToneBadge tone="flow">
                {resolveContextName(row.sourceContextId)} →{" "}
                {resolveContextName(row.targetContextId)}
              </ToneBadge>
            ) : (
              <span>
                Mesmo contexto (
                {resolveContextName(
                  row.sourceContextId ?? row.targetContextId,
                )}
                )
              </span>
            )}
            <NeutralDreBadge />
          </div>
        </div>
      ),
    },
    {
      key: "description",
      header: "Justificativa / Descrição",
      renderCell: (row) => (
        <span
          className={`text-[13px] ${
            row.status === "REVERSED"
              ? "line-through text-[var(--text-muted)]"
              : "text-[var(--text-secondary)]"
          }`}
        >
          {row.description || "—"}
        </span>
      ),
    },
    {
      key: "amount",
      header: "Valor & Câmbio",
      align: "right",
      renderCell: (row) => {
        const mainMinor = row.sourceAmountMinor ?? row.targetAmountMinor ?? 0;
        const mainCur = row.sourceCurrencyCode ??
          row.targetCurrencyCode ??
          "BRL";
        const cross =
          row.sourceCurrencyCode &&
          row.targetCurrencyCode &&
          row.sourceCurrencyCode !== row.targetCurrencyCode;

        return (
          <div>
            <div className="font-semibold text-[var(--flow-neutral)]">
              {formatMinor(mainMinor, mainCur)}
            </div>
            {cross && row.targetAmountMinor !== null && row.targetCurrencyCode && (
              <div className="text-[11px] text-[var(--text-secondary)]">
                → {formatMinor(row.targetAmountMinor, row.targetCurrencyCode)}{" "}
                (taxa {formatRateBR(row.appliedExchangeRate, 4)})
              </div>
            )}
          </div>
        );
      },
    },
    {
      key: "status",
      header: "Situação",
      renderCell: (row) =>
        row.status === "REVERSED"
          ? <ToneBadge tone="warning">Desfeita (Estorno)</ToneBadge>
          : <ToneBadge tone="income">Concluída</ToneBadge>,
    },
    {
      key: "actions",
      header: "",
      align: "right",
      renderCell: (row) =>
        row.status === "COMPLETED" && canReverse ? (
          <button
            type="button"
            onClick={() => setReverseTarget(row)}
            aria-label="Desfazer transferência (Estorno)"
            title="Desfazer transferência (Estorno)"
            className="p-1.5 rounded-[var(--radius-xs)] text-[var(--text-secondary)] hover:text-[var(--semantic-warning)] hover:bg-[var(--semantic-warning-bg)] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[20px] leading-7 font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Transferências entre Contas e Perfis
          </h1>
          <p className="text-[13px] text-[var(--text-secondary)]">
            Apenas troca de conta (não altera lucro nem gastos no resultado).
          </p>
        </div>

        {canCreate && (
          <Button
            variant="primary"
            iconLeft={<Plus className="w-4 h-4" aria-hidden="true" />}
            onClick={() => openQuickEntry({ tab: "TRANSFER" })}
          >
            Nova Transferência
          </Button>
        )}
      </div>

      <DataLedgerTable
        ariaLabel="Histórico de transferências"
        rows={transfers}
        getRowKey={(r) => r.id}
        columns={columns}
        loading={loading}
        renderMobileRow={(row) => {
          const mainMinor = row.sourceAmountMinor ?? row.targetAmountMinor ?? 0;
          const mainCur = row.sourceCurrencyCode ??
            row.targetCurrencyCode ??
            "BRL";
          return (
            <div className="space-y-1">
              <div className="flex items-start justify-between gap-2">
                <span className="text-[13px] font-medium text-[var(--text-primary)]">
                  {resolveAccountName(row.sourceAccountId)}
                  {row.sourcePaymentMethodName
                    ? ` (${row.sourcePaymentMethodName})`
                    : ""}{" "}
                  → {resolveAccountName(row.targetAccountId)}
                  {row.targetPaymentMethodName
                    ? ` (${row.targetPaymentMethodName})`
                    : ""}
                </span>
                <span className="text-[13px] font-semibold tabular-nums text-[var(--flow-neutral)]">
                  {formatMinor(mainMinor, mainCur)}
                </span>
              </div>
              <div className="text-[12px] text-[var(--text-secondary)] flex items-center gap-2 flex-wrap">
                <span className="font-mono-ledger">
                  {formatCivilDateBR(row.transferDate)}
                </span>
                {row.isIntercontext && (
                  <ToneBadge tone="flow">Entre Perfis</ToneBadge>
                )}
                {row.description && <span>· {row.description}</span>}
              </div>
            </div>
          );
        }}
        emptyState={
          <EmptyState
            icon={<ArrowLeftRight className="w-5 h-5" aria-hidden="true" />}
            title="Nenhuma transferência registrada"
            description="Transfira recursos entre contas do mesmo perfil ou entre perfis diferentes sem alterar lucro nem gastos."
            action={
              canCreate ? (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => openQuickEntry({ tab: "TRANSFER" })}
                >
                  Fazer primeira transferência
                </Button>
              ) : undefined
            }
          />
        }
      />

      <ReasonActionModal
        open={Boolean(reverseTarget)}
        title="Desfazer transferência (Estorno)"
        subtitle="O estorno reverte atomicamente a saída na origem e a entrada no destino, preservando todo o histórico no extrato."
        confirmLabel="Confirmar estorno"
        placeholder="Ex.: Valor ou conta de destino informada incorretamente"
        onClose={() => setReverseTarget(null)}
        onConfirm={async (reason) => {
          if (!reverseTarget) return;
          await ledgerApi.reverseTransfer(reverseTarget.id, { reason });
          pushToast({
            tone: "info",
            message:
              "Transferência desfeita (Estorno) com atualização das contas.",
          });
          await refreshWorkspace();
          notifyDataChanged();
        }}
      />
    </div>
  );
}

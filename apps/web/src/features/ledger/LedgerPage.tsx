import { useRestoreEntry } from "@/features/ledger/useRestoreEntry.tsx";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Download,
  EyeOff,
  FileSpreadsheet,
  Percent,
  Plus,
  RotateCcw,
  Scale,
  Search,
  Trash2,
} from "lucide-react";
import type {
  AccountStatementDto,
  EffectiveEntryStatus,
  EntryKind,
  FinancialEntryDto,
  IgnoredEntriesSummaryDto,
  MovementType,
  StatementMovementLineDto,
} from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { useRouter } from "@/app/router.tsx";
import {
  type LedgerMovementViewDto,
  ledgerApi,
  planningApi,
} from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  formatCivilDateBR,
  formatMinor,
  formatVariancePair,
  monthBoundsFromYearMonth,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import {
  ContextDot,
  EntryStatusBadge,
  InstallmentTagBadge,
  MovementTypeBadge,
  RecurrenceTagBadge,
  ToneBadge,
} from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { DataLedgerTable, type LedgerColumn } from "@/shared/ui/DataLedgerTable.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { formatEntryDisplayHeader } from "@/shared/ui/entryDisplayLabel.ts";
import { SafeDeleteConfirmModal } from "@/shared/ui/SafeDeleteConfirmModal.tsx";
import {
  emitReversalFeedbackToasts,
  IgnoreEntryModal,
  isEntryIgnorable,
  ReasonActionModal,
  ReverseEntryModal,
  SettleEntryModal,
} from "@/features/ledger/EntryActionModals.tsx";
import { EditEntryModal } from "@/features/ledger/EditEntryModal.tsx";
import { resolveEntryDisplayAccount } from "@/features/ledger/entryAccountDisplay.ts";
import { EntryDetailDrawer } from "@/features/ledger/EntryDetailDrawer.tsx";
import { OccurrenceScopeEditModal } from "@/features/planning/OccurrenceScopeEditModal.tsx";

type LedgerTab = "entries" | "statement";

function sanitizeCsvCell(value: string): string {
  const safe = /^[\s]*[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

function entryStatusLabelPt(status: EffectiveEntryStatus): string {
  switch (status) {
    case "PLANNED":
      return "Previsto";
    case "PENDING":
      return "Pendente";
    case "PARTIALLY_SETTLED":
      return "Parcialmente realizado";
    case "SETTLED":
      return "Realizado";
    case "OVERDUE":
      return "Atrasado";
    case "CANCELLED":
      return "Cancelado";
    case "IGNORED":
      return "Ignorada (não ocorreu)";
  }
}

export function LedgerPage() {
  const { hasPermission } = useAuth();
  const {
    activeContext,
    activeContextAccounts,
    accountsByContext,
    paymentMethodsByAccount,
    activeContextCategories,
    loadingWorkspace,
    dataRevision,
    refreshWorkspace,
    notifyDataChanged,
    openQuickEntry,
  } = useFinanceWorkspace();
  const { pushToast } = useToast();
  const { restoreEntry, restoreDialog } = useRestoreEntry();
  const { search, navigate } = useRouter();

  const initialQuery = useMemo(() => new URLSearchParams(search), [search]);
  const [activeTab, setActiveTab] = useState<LedgerTab>(() =>
    initialQuery.get("tab") === "statement" ? "statement" : "entries"
  );

  const initialMonth = useMemo(() => {
    const today = todayCivilDate(activeContext?.timezone);
    const [y, m] = today.split("-").map(Number);
    return monthBoundsFromYearMonth(y, m);
  }, [activeContext?.timezone]);

  // Filtros Compartilhados / Obrigações
  const [fromDate, setFromDate] = useState(
    () => initialQuery.get("from") || initialMonth.from,
  );
  const [toDate, setToDate] = useState(
    () => initialQuery.get("to") || initialMonth.to,
  );
  const [dateField, setDateField] = useState<"competence" | "due" | "settlement">(
    () => {
      const df = initialQuery.get("dateField");
      if (df === "competence" || df === "settlement" || df === "due") return df;
      return "due";
    },
  );
  const [statusFilter, setStatusFilter] = useState<EffectiveEntryStatus | "">(
    () => {
      const st = initialQuery.get("status");
      if (
        st === "PLANNED" ||
        st === "PENDING" ||
        st === "PARTIALLY_SETTLED" ||
        st === "SETTLED" ||
        st === "OVERDUE" ||
        st === "CANCELLED" ||
        st === "IGNORED"
      ) {
        return st;
      }
      return "";
    },
  );
  const [showIgnored, setShowIgnored] = useState(
    () => initialQuery.get("status") === "IGNORED",
  );
  const [ignoredSummary, setIgnoredSummary] = useState<IgnoredEntriesSummaryDto>(
    { totalCount: 0, byCurrency: [] },
  );
  const [kindFilter, setKindFilter] = useState<EntryKind | "">("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [entryAccountFilter, setEntryAccountFilter] = useState("");
  const [paymentMethodFilter, setPaymentMethodFilter] = useState("");
  const [searchText, setSearchText] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [entriesPage, setEntriesPage] = useState(1);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchText);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  const [entries, setEntries] = useState<FinancialEntryDto[]>([]);
  const [entriesTotalPages, setEntriesTotalPages] = useState(1);
  const [loadingEntries, setLoadingEntries] = useState(false);

  // Razão Bancário (ledger_movements)
  const allCtxAccounts = activeContext
    ? accountsByContext[activeContext.id] ?? []
    : [];
  const [statementAccountId, setStatementAccountId] = useState<string>(() =>
    initialQuery.get("accountId") ?? ""
  );
  const [movementTypeFilter, setMovementTypeFilter] = useState<
    MovementType | ""
  >("");
  const [statementPage, setStatementPage] = useState(1);
  const [statementTotalPages, setStatementTotalPages] = useState(1);
  const [statementTotalItems, setStatementTotalItems] = useState(0);
  const [statement, setStatement] = useState<AccountStatementDto | null>(null);
  const [loadingStatement, setLoadingStatement] = useState(false);

  // Drawers & Modals de Ação
  const [selectedEntry, setSelectedEntry] = useState<FinancialEntryDto | null>(
    null,
  );
  const [settleTarget, setSettleTarget] = useState<FinancialEntryDto | null>(
    null,
  );
  const [settleUseReserve, setSettleUseReserve] = useState(false);
  const [editTarget, setEditTarget] = useState<FinancialEntryDto | null>(null);
  const [reverseTarget, setReverseTarget] = useState<FinancialEntryDto | null>(
    null,
  );
  const [cancelTarget, setCancelTarget] = useState<FinancialEntryDto | null>(
    null,
  );
  const [ignoreTarget, setIgnoreTarget] = useState<FinancialEntryDto | null>(
    null,
  );
  const [deleteTarget, setDeleteTarget] = useState<FinancialEntryDto | null>(
    null,
  );
  const [scopeEditTarget, setScopeEditTarget] = useState<
    FinancialEntryDto | null
  >(null);

  const ctxPaymentMethodOptions = useMemo(() => {
    const out: { id: string; label: string }[] = [];
    for (const acc of allCtxAccounts) {
      for (const pm of paymentMethodsByAccount[acc.id] ?? []) {
        out.push({
          id: pm.id,
          label: `${pm.name} · ${acc.name}`,
        });
      }
    }
    return out;
  }, [allCtxAccounts, paymentMethodsByAccount]);

  // Sincroniza conta default do Razão ao trocar contexto
  useEffect(() => {
    const paramAcc = initialQuery.get("accountId");
    if (paramAcc && allCtxAccounts.some((a) => a.id === paramAcc)) {
      setStatementAccountId(paramAcc);
      setActiveTab("statement");
      return;
    }
    if (!allCtxAccounts.some((a) => a.id === statementAccountId)) {
      setStatementAccountId(allCtxAccounts[0]?.id ?? "");
    }
  }, [allCtxAccounts, statementAccountId, initialQuery]);

  const loadEntries = useCallback(async () => {
    if (!activeContext) return;
    setLoadingEntries(true);
    try {
      const [res, summaryRes] = await Promise.all([
        ledgerApi.listEntries(activeContext.id, {
          from: fromDate || undefined,
          to: toDate || undefined,
          dateField,
          status: statusFilter || undefined,
          entryKind: kindFilter || undefined,
          categoryId: categoryFilter || undefined,
          accountId: entryAccountFilter || undefined,
          paymentMethodId: paymentMethodFilter || undefined,
          search: debouncedSearch.trim() || undefined,
          includeIgnored: showIgnored,
          page: entriesPage,
          pageSize: 25,
        }),
        ledgerApi
          .getIgnoredSummary(activeContext.id, {
            from: fromDate || undefined,
            to: toDate || undefined,
            dateField: dateField === "competence" ? "competence" : "due",
            entryKind: kindFilter || undefined,
            categoryId: categoryFilter || undefined,
            accountId: entryAccountFilter || undefined,
            paymentMethodId: paymentMethodFilter || undefined,
            search: debouncedSearch.trim() || undefined,
          })
          .catch(() => ({
            data: { totalCount: 0, byCurrency: [] } as IgnoredEntriesSummaryDto,
          })),
      ]);
      setEntries(res.data);
      setEntriesTotalPages(Math.max(1, res.pagination.totalPages));
      setIgnoredSummary(
        summaryRes?.data && typeof summaryRes.data.totalCount === "number"
          ? summaryRes.data
          : { totalCount: 0, byCurrency: [] },
      );
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setLoadingEntries(false);
    }
  }, [
    activeContext,
    fromDate,
    toDate,
    dateField,
    statusFilter,
    kindFilter,
    categoryFilter,
    entryAccountFilter,
    paymentMethodFilter,
    debouncedSearch,
    showIgnored,
    entriesPage,
    pushToast,
  ]);

  const loadStatement = useCallback(async () => {
    if (!statementAccountId) {
      setStatement(null);
      setStatementTotalPages(1);
      setStatementTotalItems(0);
      return;
    }
    setLoadingStatement(true);
    try {
      const res = await ledgerApi.getAccountStatement(statementAccountId, {
        from: fromDate || undefined,
        to: toDate || undefined,
        movementType: movementTypeFilter || undefined,
        paymentMethodId: paymentMethodFilter || undefined,
        search: debouncedSearch.trim() || undefined,
        page: statementPage,
        pageSize: 25,
      });
      setStatement(res.data);
      const pg = res.data.pagination ?? res.pagination;
      if (pg) {
        setStatementTotalPages(Math.max(1, pg.totalPages));
        setStatementTotalItems(pg.totalItems);
      } else {
        setStatementTotalPages(1);
        setStatementTotalItems(res.data.movements.length);
      }
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setLoadingStatement(false);
    }
  }, [
    statementAccountId,
    fromDate,
    toDate,
    movementTypeFilter,
    paymentMethodFilter,
    debouncedSearch,
    statementPage,
    pushToast,
  ]);

  useEffect(() => {
    if (activeTab === "entries") {
      void loadEntries();
    } else {
      void loadStatement();
    }
  }, [activeTab, loadEntries, loadStatement, dataRevision]);

  useEffect(() => {
    setSelectedEntry((prev) => {
      if (!prev) return null;
      return entries.find((e) => e.id === prev.id) ?? prev;
    });
  }, [entries]);

  const canCreate = activeContext
    ? hasPermission(activeContext.id, "entry:create")
    : false;
  const canSettle = activeContext
    ? hasPermission(activeContext.id, "entry:settle")
    : false;
  const canReverse = activeContext
    ? hasPermission(activeContext.id, "entry:reverse")
    : false;
  const canCancel = activeContext
    ? hasPermission(activeContext.id, "entry:cancel")
    : false;
  const canIgnore = activeContext
    ? hasPermission(activeContext.id, "entry:ignore")
    : false;
  const canUpdate = activeContext
    ? hasPermission(activeContext.id, "entry:update")
    : false;
  const canReconcile = activeContext
    ? hasPermission(activeContext.id, "account:reconcile")
    : false;
  const canManageRecurrence = activeContext
    ? hasPermission(activeContext.id, "recurrence:manage")
    : false;
  const canOverrideClosed = activeContext
    ? hasPermission(activeContext.id, "cycle:override_closed")
    : false;
  const canManageReserves = activeContext
    ? hasPermission(activeContext.id, "reserve:manage")
    : false;

  async function handleRestoreEntry(
    entry: FinancialEntryDto,
  ): Promise<boolean> {
    try {
      if (!await restoreEntry(entry.id)) return false;
      pushToast({
        tone: "success",
        message: "Previsão restaurada com sucesso.",
      });
      await refreshWorkspace();
      notifyDataChanged();
      return true;
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
      return false;
    }
  }

  function clearFilters() {
    setFromDate(initialMonth.from);
    setToDate(initialMonth.to);
    setStatusFilter("");
    setShowIgnored(false);
    setKindFilter("");
    setCategoryFilter("");
    setEntryAccountFilter("");
    setPaymentMethodFilter("");
    setMovementTypeFilter("");
    setSearchText("");
    setDebouncedSearch("");
    setEntriesPage(1);
    setStatementPage(1);
  }

  function exportEntriesCsv() {
    if (entries.length === 0) return;
    const header = [
      "Vencimento",
      "Mes_Referencia_DRE",
      "Tipo",
      "Identificacao",
      "Categoria",
      "Conta_Banco",
      "Forma_de_Pagamento",
      "Situacao",
      "Moeda",
      "Previsto",
      "Pago_ou_Recebido",
    ].join(";");
    const lines = entries.map((e) => {
      const display = resolveEntryDisplayAccount(
        e,
        allCtxAccounts,
        paymentMethodsByAccount,
      );
      const headerInfo = formatEntryDisplayHeader(e, activeContextCategories);
      return [
        formatCivilDateBR(e.dueDate),
        formatCivilDateBR(e.competenceDate),
        sanitizeCsvCell(e.entryKind === "INCOME" ? "Receita" : "Despesa"),
        sanitizeCsvCell(headerInfo.title),
        sanitizeCsvCell(headerInfo.categoryLabel),
        sanitizeCsvCell(display.accountName),
        sanitizeCsvCell(display.paymentMethodName ?? "Não informada"),
        sanitizeCsvCell(entryStatusLabelPt(e.effectiveStatus)),
        sanitizeCsvCell(e.currencyCode),
        formatMinor(e.plannedAmountMinor, e.currencyCode),
        formatMinor(e.settledAmountMinor, e.currencyCode),
      ].join(";");
    });
    const csv = `\uFEFF${[header, ...lines].join("\n")}`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `lancamentos-${fromDate || "periodo"}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  // Totais da tabela (quando mesma moeda no filtro)
  const entriesTotals = useMemo(() => {
    const currency = activeContext?.defaultCurrencyCode ?? "BRL";
    let planned = 0;
    let settled = 0;
    for (const e of entries) {
      if (
        e.currencyCode !== currency ||
        e.status === "CANCELLED" ||
        e.status === "IGNORED"
      ) {
        continue;
      }
      const sign = e.entryKind === "INCOME" ? 1 : -1;
      planned += sign * e.plannedAmountMinor;
      settled += sign * e.settledAmountMinor;
    }
    return { currency, planned, settled };
  }, [entries, activeContext?.defaultCurrencyCode]);

  const entryColumns: LedgerColumn<FinancialEntryDto>[] = [
    {
      key: "date",
      header: dateField === "competence"
        ? "Mês de referência"
        : dateField === "settlement"
        ? "Pago / Recebido em"
        : "Vencimento",
      renderCell: (row) => (
        <span className="font-mono-ledger text-[12px] text-[var(--text-secondary)]">
          {formatCivilDateBR(
            dateField === "competence"
              ? row.competenceDate
              : dateField === "settlement"
              ? row.lastSettlementDate ?? row.dueDate
              : row.dueDate,
          )}
        </span>
      ),
    },
    {
      key: "description",
      header: "Categoria / Identificação",
      renderCell: (row) => {
        const displayHeader = formatEntryDisplayHeader(
          row,
          activeContextCategories,
        );
        return (
          <div className="min-w-[180px]">
            <div
              className={`font-medium text-[var(--text-primary)] ${
                row.status === "CANCELLED" ? "line-through text-[var(--text-muted)]" : ""
              }`}
            >
              {displayHeader.title}
            </div>
            <div className="text-[11px] text-[var(--text-secondary)] flex flex-wrap items-center gap-1.5 mt-0.5">
              <span>
                {row.entryKind === "INCOME" ? "Receita" : "Despesa"}
                {displayHeader.secondaryCategoryLabel
                  ? ` · ${displayHeader.secondaryCategoryLabel}`
                  : ""}
              </span>
              {row.notes && (
                <span
                  className="text-[var(--text-muted)] truncate max-w-[220px]"
                  title={row.notes}
                >
                  · {row.notes}
                </span>
              )}
              {row.amountMode === "PERCENTAGE_OF_REVENUE" && row.indexation && (
                <ToneBadge tone="accent">
                  <Percent className="w-2.5 h-2.5" aria-hidden="true" />
                  {row.indexation.formulaLabelPT}
                </ToneBadge>
              )}
              {row.amountMode === "PERCENTAGE_OF_REVENUE" &&
                row.indexation?.awaitingBaseRevenue &&
                row.plannedAmountMinor === 0 && (
                <ToneBadge tone="flow">Aguardando receita base</ToneBadge>
              )}
              {row.recurrenceRuleId && (
                <RecurrenceTagBadge isOverride={row.isRecurrenceOverride} />
              )}
              {row.commitmentId && (
                <InstallmentTagBadge current={row.commitmentInstallmentNo} />
              )}
            </div>
          </div>
        );
      },
      footerCell: <span>Saldo líquido do filtro</span>,
    },
    {
      key: "account",
      header: "Conta / Banco",
      renderCell: (row) => {
        const display = resolveEntryDisplayAccount(
          row,
          allCtxAccounts,
          paymentMethodsByAccount,
        );
        return (
          <div className="text-[12px] text-[var(--text-secondary)]">
            <div className="font-medium text-[var(--text-primary)]">
              {display.accountName}
            </div>
            {display.paymentMethodName && (
              <div className="text-[11px] text-[var(--text-muted)]">
                {display.paymentMethodName}
              </div>
            )}
          </div>
        );
      },
    },
    {
      key: "status",
      header: "Situação",
      renderCell: (row) => (
        <EntryStatusBadge
          status={row.effectiveStatus}
          plannedMinor={row.plannedAmountMinor}
          settledMinor={row.settledAmountMinor}
        />
      ),
    },
    {
      key: "planned",
      header: "Previsto",
      align: "right",
      renderCell: (row) => (
        <span className="text-[var(--text-secondary)]">
          {row.entryKind === "INCOME" ? "+" : "−"}
          {formatMinor(row.plannedAmountMinor, row.currencyCode)}
        </span>
      ),
      footerCell: (
        <span>
          {formatMinor(entriesTotals.planned, entriesTotals.currency, {
            signed: true,
          })}
        </span>
      ),
    },
    {
      key: "settled",
      header: "Pago / Recebido",
      align: "right",
      renderCell: (row) =>
        row.settledAmountMinor === 0 ? (
          <span className="text-[var(--text-muted)]">—</span>
        ) : (
          <span
            className={`font-semibold ${
              row.entryKind === "INCOME"
                ? "text-[var(--semantic-income)]"
                : "text-[var(--text-primary)]"
            }`}
          >
            {row.entryKind === "INCOME" ? "+" : "−"}
            {formatMinor(row.settledAmountMinor, row.currencyCode)}
          </span>
        ),
      footerCell: (
        <span>
          {formatMinor(entriesTotals.settled, entriesTotals.currency, {
            signed: true,
          })}
        </span>
      ),
    },
    {
      key: "variance",
      header: "Diferença (Pago vs. Previsto)",
      align: "right",
      renderCell: (row) => {
        if (row.settledAmountMinor === 0) {
          return <span className="text-[var(--text-muted)]">—</span>;
        }
        const v = formatVariancePair(
          row.plannedAmountMinor,
          row.settledAmountMinor,
          row.currencyCode,
        );
        if (v.isZero) {
          return <span className="text-[12px] text-[var(--text-muted)]">0</span>;
        }
        const unfavorable =
          (row.entryKind === "EXPENSE" && v.diffMinor > 0) ||
          (row.entryKind === "INCOME" && v.diffMinor < 0);
        return (
          <span
            className={`text-[12px] ${
              unfavorable
                ? "text-[var(--semantic-expense)]"
                : "text-[var(--semantic-income)]"
            }`}
          >
            {v.absoluteText}
          </span>
        );
      },
    },
    {
      key: "actions",
      header: "Ações",
      align: "right",
      renderCell: (row) => {
        const settleable = row.status === "PLANNED" ||
          row.status === "PENDING" ||
          row.status === "PARTIALLY_SETTLED";
        const ignorable = canIgnore && isEntryIgnorable(row);
        const isIgnored = row.status === "IGNORED";
        return (
          <div
            className="inline-flex items-center gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            {isIgnored && canIgnore && (
              <Button
                variant="subtle"
                size="sm"
                iconLeft={<RotateCcw className="w-3 h-3" aria-hidden="true" />}
                onClick={() => void handleRestoreEntry(row)}
              >
                Restaurar
              </Button>
            )}
            {ignorable && (
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Ignorar previsão ${row.description}`}
                title="Marcar como não ocorreu neste mês"
                iconLeft={<EyeOff className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => setIgnoreTarget(row)}
              >
                Ignorar
              </Button>
            )}
            {settleable && canSettle && (
              <Button
                variant="subtle"
                size="sm"
                onClick={() => setSettleTarget(row)}
              >
                {row.entryKind === "INCOME" ? "Receber" : "Pagar"}
              </Button>
            )}
            {row.settledAmountMinor > 0 && canReverse && (
              <button
                type="button"
                onClick={() => setReverseTarget(row)}
                aria-label={
                  row.entryKind === "INCOME"
                    ? `Desfazer recebimento de ${row.description}`
                    : `Desfazer pagamento de ${row.description}`
                }
                title={
                  row.entryKind === "INCOME"
                    ? "Desfazer recebimento"
                    : "Desfazer pagamento"
                }
                className="p-1.5 rounded-[var(--radius-xs)] text-[var(--text-secondary)] hover:text-[var(--semantic-warning)] hover:bg-[var(--semantic-warning-bg)] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
            {canCancel &&
              row.settledAmountMinor === 0 &&
              row.status !== "CANCELLED" &&
              !isIgnored && (
              <button
                type="button"
                onClick={() => setDeleteTarget(row)}
                aria-label={`Excluir ${row.description}`}
                title="Excluir definitivamente"
                className="p-1.5 rounded-[var(--radius-xs)] text-[var(--text-muted)] hover:text-[var(--semantic-expense)] hover:bg-[var(--semantic-expense-bg)] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        );
      },
    },
  ];

  const statementColumns: LedgerColumn<StatementMovementLineDto>[] = [
    {
      key: "date",
      header: "Data mov.",
      renderCell: (row) => (
        <span className="font-mono-ledger text-[12px] text-[var(--text-secondary)]">
          {formatCivilDateBR(row.movementDate)}
        </span>
      ),
    },
    {
      key: "type",
      header: "Tipo",
      renderCell: (row) => <MovementTypeBadge type={row.movementType} />,
    },
    {
      key: "description",
      header: "Identificação no extrato",
      renderCell: (row) => {
        const mv = row as LedgerMovementViewDto;
        return (
          <div>
            <div className="font-medium text-[var(--text-primary)]">
              {row.description}
            </div>
            {mv.paymentMethodName && (
              <div className="text-[11px] text-[var(--text-secondary)]">
                Forma: {mv.paymentMethodName}
              </div>
            )}
            {row.reversedByMovementId && (
              <div className="text-[11px] text-[var(--semantic-warning)]">
                Movimentação desfeita posteriormente (Estorno)
              </div>
            )}
          </div>
        );
      },
    },
    {
      key: "amount",
      header: "Movimentação",
      align: "right",
      renderCell: (row) => (
        <span
          className={`font-semibold ${
            row.direction === "IN"
              ? "text-[var(--semantic-income)]"
              : "text-[var(--semantic-expense)]"
          }`}
        >
          {row.direction === "IN" ? "+" : "−"}
          {formatMinor(row.amountMinor, row.currencyCode)}
        </span>
      ),
    },
    {
      key: "runningBalance",
      header: "Saldo corrente",
      align: "right",
      renderCell: (row) => (
        <span className="font-mono-ledger font-semibold text-[var(--text-primary)]">
          {formatMinor(row.runningBalanceMinor, row.currencyCode)}
        </span>
      ),
    },
  ];

  if (!activeContext) {
    if (loadingWorkspace) {
      return (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-6 space-y-3 animate-pulse">
          <div className="h-5 w-48 bg-[var(--bg-surface-subtle)] rounded" />
          <div className="h-10 w-full bg-[var(--bg-surface-subtle)] rounded" />
          <div className="h-10 w-full bg-[var(--bg-surface-subtle)] rounded" />
        </div>
      );
    }
    return (
      <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)]">
        <EmptyState
          icon={<FileSpreadsheet className="w-5 h-5" aria-hidden="true" />}
          title="Selecione um perfil financeiro"
          description="Use o seletor no topo da página para consultar os lançamentos e o extrato de cada perfil."
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Cabeçalho + Seletor Segmentado das 2 Visões (ADR-006) */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[12px] text-[var(--text-secondary)]">
            <ContextDot contextType={activeContext.contextType} />
            <span>{activeContext.name}</span>
          </div>
          <h1 className="mt-0.5 text-[20px] leading-7 font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Lançamentos &amp; Extrato
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeTab === "entries" && entries.length > 0 && (
            <Button
              variant="secondary"
              size="sm"
              iconLeft={<Download className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={exportEntriesCsv}
            >
              Exportar CSV
            </Button>
          )}
          {canCreate && (
            <Button
              variant="primary"
              size="sm"
              iconLeft={<Plus className="w-4 h-4" aria-hidden="true" />}
              onClick={() => openQuickEntry()}
            >
              Novo Lançamento
            </Button>
          )}
        </div>
      </div>

      {/* Duas Visões Segregadas */}
      <div className="space-y-1.5">
        <div
          role="tablist"
          aria-label="Visões dos lançamentos e extrato"
          className="inline-flex flex-wrap p-1 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "entries"}
            onClick={() => setActiveTab("entries")}
            className={`px-3 py-1.5 text-[13px] font-medium rounded-[4px] cursor-pointer transition-colors ${
              activeTab === "entries"
                ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            Contas a Pagar / Receber &amp; Lançamentos
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "statement"}
            onClick={() => setActiveTab("statement")}
            className={`px-3 py-1.5 text-[13px] font-medium rounded-[4px] cursor-pointer transition-colors ${
              activeTab === "statement"
                ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            Movimentação Bancária Real (Por Conta)
          </button>
        </div>
        <p className="text-[12px] text-[var(--text-secondary)]">
          {activeTab === "entries"
            ? "Acompanhe o que já foi pago ou recebido e o que ainda está em aberto."
            : "Veja exatamente o que entrou e saiu em cada conta bancária e o saldo dia a dia."}
        </p>
      </div>

      {/* Barra de Filtros Persistente */}
      <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-3 flex flex-wrap items-end gap-2.5">
        {activeTab === "statement" && (
          <div className="min-w-[190px]">
            <label
              htmlFor="stmt-account"
              className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
            >
              Extrato do banco / conta
            </label>
            <select
              id="stmt-account"
              value={statementAccountId}
              onChange={(e) => {
                setStatementAccountId(e.target.value);
                setStatementPage(1);
              }}
              className="ledger-input h-8 text-[12px]"
            >
              {allCtxAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({acc.currencyCode})
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label
            htmlFor="flt-from"
            className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
          >
            De
          </label>
          <input
            id="flt-from"
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setEntriesPage(1);
              setStatementPage(1);
            }}
            className="ledger-input h-8 font-mono-ledger text-[12px]"
          />
        </div>

        <div>
          <label
            htmlFor="flt-to"
            className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
          >
            Até
          </label>
          <input
            id="flt-to"
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setEntriesPage(1);
              setStatementPage(1);
            }}
            className="ledger-input h-8 font-mono-ledger text-[12px]"
          />
        </div>

        {activeTab === "entries" ? (
          <>
            <div>
              <label
                htmlFor="flt-date-field"
                className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
              >
                Por data de
              </label>
              <select
                id="flt-date-field"
                value={dateField}
                onChange={(e) =>
                  setDateField(
                    e.target.value as "competence" | "due" | "settlement",
                  )}
                className="ledger-input h-8 text-[12px]"
              >
                <option value="due">Vencimento</option>
                <option value="competence">Mês de referência (DRE)</option>
                <option value="settlement">Data do pagamento / recebimento</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="flt-status"
                className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
              >
                Situação
              </label>
              <select
                id="flt-status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as EffectiveEntryStatus | "");
                  setEntriesPage(1);
                }}
                className="ledger-input h-8 text-[12px]"
              >
                <option value="">{showIgnored ? "Todas" : "Todas (exceto ignoradas)"}</option>
                <option value="OVERDUE">Atrasado</option>
                <option value="PENDING">Pendente</option>
                <option value="PARTIALLY_SETTLED">Parcialmente realizado</option>
                <option value="PLANNED">Previsto</option>
                <option value="SETTLED">Realizado</option>
                <option value="IGNORED">Ignorada (não ocorreu)</option>
                <option value="CANCELLED">Cancelado</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="flt-kind"
                className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
              >
                Tipo
              </label>
              <select
                id="flt-kind"
                value={kindFilter}
                onChange={(e) => {
                  setKindFilter(e.target.value as EntryKind | "");
                  setEntriesPage(1);
                }}
                className="ledger-input h-8 text-[12px]"
              >
                <option value="">Receitas e Despesas</option>
                <option value="EXPENSE">Despesas</option>
                <option value="INCOME">Receitas</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="flt-cat"
                className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
              >
                Categoria
              </label>
              <select
                id="flt-cat"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setEntriesPage(1);
                }}
                className="ledger-input h-8 text-[12px]"
              >
                <option value="">Todas</option>
                {activeContextCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="flt-payment-method"
                className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
              >
                Forma de pagamento
              </label>
              <select
                id="flt-payment-method"
                value={paymentMethodFilter}
                onChange={(e) => {
                  setPaymentMethodFilter(e.target.value);
                  setEntriesPage(1);
                }}
                className="ledger-input h-8 text-[12px]"
              >
                <option value="">Todas</option>
                {ctxPaymentMethodOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </>
        ) : (
          <div>
            <label
              htmlFor="flt-mtype"
              className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
            >
              Tipo de movimentação
            </label>
            <select
              id="flt-mtype"
              value={movementTypeFilter}
              onChange={(e) => {
                setMovementTypeFilter(e.target.value as MovementType | "");
                setStatementPage(1);
              }}
              className="ledger-input h-8 text-[12px]"
            >
              <option value="">Todas</option>
              <option value="ENTRY_SETTLEMENT">Pagamento / Recebimento</option>
              <option value="TRANSFER_IN">Transferência (Entrada)</option>
              <option value="TRANSFER_OUT">Transferência (Saída)</option>
              <option value="RECONCILIATION_ADJUSTMENT">
                Ajuste de conferência
              </option>
              <option value="REVERSAL">Estorno</option>
            </select>
          </div>
        )}

        <div className="flex-1 min-w-[180px]">
          <label
            htmlFor="flt-search"
            className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
          >
            Busca textual
          </label>
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              id="flt-search"
              type="text"
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value);
                setEntriesPage(1);
                setStatementPage(1);
              }}
              placeholder="Buscar por categoria, observação, forma..."
              className="ledger-input h-8 pl-8 text-[12px]"
            />
          </div>
        </div>

        {activeTab === "entries" && statusFilter !== "IGNORED" && (
          <label className="inline-flex items-center gap-1.5 h-8 px-2 text-[12px] text-[var(--text-secondary)] cursor-pointer select-none shrink-0">
            <input
              type="checkbox"
              checked={showIgnored}
              onChange={(e) => {
                setShowIgnored(e.target.checked);
                setEntriesPage(1);
              }}
              className="accent-[var(--accent-primary)]"
            />
            <span>
              Mostrar ignoradas
              {ignoredSummary.totalCount > 0
                ? ` (${ignoredSummary.totalCount})`
                : ""}
            </span>
          </label>
        )}

        <Button variant="ghost" size="sm" onClick={clearFilters}>
          Limpar
        </Button>
      </div>

      {/* Conteúdo por Aba */}
      {activeTab === "entries" ? (
        <div className="space-y-3">
          <DataLedgerTable
            ariaLabel="Lista de obrigações e movimentações planejadas e realizadas"
            rows={entries}
            getRowKey={(r) => r.id}
            columns={entryColumns}
            loading={loadingEntries}
            showFooter={entries.length > 0}
            onRowClick={(row) => setSelectedEntry(row)}
            renderMobileRow={(row) => {
              const displayHeader = formatEntryDisplayHeader(
                row,
                activeContextCategories,
              );
              const displayAccount = resolveEntryDisplayAccount(
                row,
                allCtxAccounts,
                paymentMethodsByAccount,
              );
              return (
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <span className="block text-[13px] font-medium text-[var(--text-primary)]">
                        {displayHeader.title}
                      </span>
                      {displayHeader.secondaryCategoryLabel && (
                        <span className="block text-[11px] text-[var(--text-secondary)]">
                          {displayHeader.secondaryCategoryLabel}
                        </span>
                      )}
                      {row.amountMode === "PERCENTAGE_OF_REVENUE" &&
                        row.indexation && (
                          <div className="flex flex-wrap items-center gap-1">
                            <ToneBadge tone="accent">
                              <Percent
                                className="w-2.5 h-2.5"
                                aria-hidden="true"
                              />
                              {row.indexation.formulaLabelPT}
                            </ToneBadge>
                            {row.indexation.awaitingBaseRevenue &&
                              row.plannedAmountMinor === 0 && (
                              <ToneBadge tone="flow">
                                Aguardando receita base
                              </ToneBadge>
                            )}
                          </div>
                        )}
                    </div>
                    <span
                      className={`text-[13px] font-semibold tabular-nums shrink-0 ${
                        row.entryKind === "INCOME"
                          ? "text-[var(--semantic-income)]"
                          : "text-[var(--text-primary)]"
                      }`}
                    >
                      {row.entryKind === "INCOME" ? "+" : "−"}
                      {formatMinor(
                        row.settledAmountMinor > 0
                          ? row.settledAmountMinor
                          : row.plannedAmountMinor,
                        row.currencyCode,
                      )}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-ledger">
                        {formatCivilDateBR(row.dueDate)}
                      </span>
                      <span>·</span>
                      <span>{displayAccount.combinedLabel}</span>
                      <EntryStatusBadge status={row.effectiveStatus} />
                    </div>
                    <div className="flex items-center gap-2">
                      {row.status === "IGNORED" && canIgnore && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleRestoreEntry(row);
                          }}
                          className="text-[12px] font-medium text-[var(--accent-link)] cursor-pointer"
                        >
                          Restaurar
                        </button>
                      )}
                      {canIgnore && isEntryIgnorable(row) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setIgnoreTarget(row);
                          }}
                          className="text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          Ignorar
                        </button>
                      )}
                      {(row.status === "PENDING" ||
                        row.status === "PLANNED" ||
                        row.status === "PARTIALLY_SETTLED") &&
                        canSettle && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSettleTarget(row);
                            }}
                            className="text-[12px] font-semibold text-[var(--accent-link)]"
                          >
                            {row.entryKind === "INCOME" ? "Receber" : "Pagar"}
                          </button>
                        )}
                    </div>
                  </div>
                </div>
              );
            }}
            emptyState={
              <EmptyState
                icon={
                  <FileSpreadsheet className="w-5 h-5" aria-hidden="true" />
                }
                title="Nenhuma movimentação encontrada neste filtro"
                description="Ajuste o período ou os filtros selecionados, ou registre um novo lançamento."
                action={
                  canCreate ? (
                    <Button variant="primary" size="sm" onClick={() => openQuickEntry()}>
                      Primeiro lançamento
                    </Button>
                  ) : undefined
                }
                secondaryAction={
                  <Button variant="secondary" size="sm" onClick={clearFilters}>
                    Resetar filtros
                  </Button>
                }
              />
            }
          />

          {entriesTotalPages > 1 && (
            <div className="flex items-center justify-end gap-2 text-[12px]">
              <Button
                variant="secondary"
                size="sm"
                disabled={entriesPage <= 1}
                onClick={() => setEntriesPage((p) => Math.max(1, p - 1))}
              >
                Anterior
              </Button>
              <span className="text-[var(--text-secondary)] tabular-nums">
                Página {entriesPage} de {entriesTotalPages}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={entriesPage >= entriesTotalPages}
                onClick={() =>
                  setEntriesPage((p) => Math.min(entriesTotalPages, p + 1))}
              >
                Próxima
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {statement && (
            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-6 text-[13px]">
                <div>
                  <span className="block text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
                    Saldo inicial do período
                  </span>
                  <strong className="tabular-nums text-[var(--text-primary)]">
                    {formatMinor(
                      statement.openingBalanceMinor,
                      statement.currencyCode,
                    )}
                  </strong>
                </div>
                <div>
                  <span className="block text-[11px] uppercase tracking-[0.04em] text-[var(--text-muted)]">
                    Saldo final no período
                  </span>
                  <strong className="tabular-nums text-[var(--text-primary)]">
                    {formatMinor(
                      statement.closingBalanceMinor,
                      statement.currencyCode,
                    )}
                  </strong>
                </div>
              </div>

              {canReconcile && statementAccountId && (
                <Button
                  variant="secondary"
                  size="sm"
                  iconLeft={<Scale className="w-3.5 h-3.5" aria-hidden="true" />}
                  onClick={() =>
                    navigate(`/accounts/${statementAccountId}/reconcile`)}
                >
                  Conferir saldo com o banco
                </Button>
              )}
            </div>
          )}

          <DataLedgerTable
            ariaLabel="Razão bancário cronológico imutável"
            rows={statement?.movements ?? []}
            getRowKey={(r) => r.id}
            columns={statementColumns}
            loading={loadingStatement}
            renderMobileRow={(row) => (
              <div className="space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[13px] font-medium text-[var(--text-primary)]">
                    {row.description}
                  </span>
                  <span
                    className={`text-[13px] font-semibold tabular-nums shrink-0 ${
                      row.direction === "IN"
                        ? "text-[var(--semantic-income)]"
                        : "text-[var(--semantic-expense)]"
                    }`}
                  >
                    {row.direction === "IN" ? "+" : "−"}
                    {formatMinor(row.amountMinor, row.currencyCode)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-ledger">
                      {formatCivilDateBR(row.movementDate)}
                    </span>
                    <MovementTypeBadge type={row.movementType} />
                  </div>
                  <span className="font-mono-ledger text-[var(--text-primary)]">
                    Saldo:{" "}
                    {formatMinor(row.runningBalanceMinor, row.currencyCode)}
                  </span>
                </div>
              </div>
            )}
            emptyState={
              <EmptyState
                icon={
                  <FileSpreadsheet className="w-5 h-5" aria-hidden="true" />
                }
                title="Nenhuma movimentação efetivada nesta conta"
                description="A movimentação bancária real exibe exclusivamente pagamentos, recebimentos, transferências, ajustes e estornos confirmados."
              />
            }
          />

          {statementTotalPages > 1 && (
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <span className="text-[var(--text-muted)] tabular-nums">
                {statementTotalItems}{" "}
                {statementTotalItems === 1 ? "movimento" : "movimentos"}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={statementPage <= 1}
                  onClick={() =>
                    setStatementPage((p) => Math.max(1, p - 1))}
                >
                  Anterior
                </Button>
                <span className="text-[var(--text-secondary)] tabular-nums">
                  Página {statementPage} de {statementTotalPages}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={statementPage >= statementTotalPages}
                  onClick={() =>
                    setStatementPage((p) =>
                      Math.min(statementTotalPages, p + 1)
                    )}
                >
                  Próxima
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      <EntryDetailDrawer
        entry={selectedEntry}
        categories={activeContextCategories}
        accounts={allCtxAccounts}
        canSettle={canSettle}
        canReverse={canReverse}
        canCancel={canCancel}
        canIgnore={canIgnore}
        canAttach={canUpdate}
        canCreateEntry={canCreate}
        canUpdateEntry={canUpdate}
        onDivergenceResolved={() => {
          void refreshWorkspace();
          notifyDataChanged();
        }}
        onClose={() => setSelectedEntry(null)}
        onRequestSettle={(e) => {
          setSelectedEntry(null);
          setSettleUseReserve(false);
          setSettleTarget(e);
        }}
        onRequestSettleWithReserve={canManageReserves
          ? (e) => {
            setSelectedEntry(null);
            setSettleUseReserve(true);
            setSettleTarget(e);
          }
          : undefined}
        onRequestReverse={(e) => {
          setSelectedEntry(null);
          setReverseTarget(e);
        }}
        onRequestCancel={(e) => {
          setSelectedEntry(null);
          setCancelTarget(e);
        }}
        onRequestIgnore={(e) => {
          setSelectedEntry(null);
          setIgnoreTarget(e);
        }}
        onRequestRestore={(e) => {
          void handleRestoreEntry(e).then((restored) => {
            if (restored) setSelectedEntry(null);
          });
        }}
        onRequestDelete={canCancel
          ? (e) => {
            setSelectedEntry(null);
            setDeleteTarget(e);
          }
          : undefined}
        onRequestEdit={canUpdate
          ? (e) => {
            setSelectedEntry(null);
            setEditTarget(e);
          }
          : undefined}
        onRequestEditScope={canManageRecurrence
          ? (e) => {
            setSelectedEntry(null);
            setScopeEditTarget(e);
          }
          : undefined}
        onRequestConfirmPending={canCreate || canManageRecurrence
          ? async (e) => {
            try {
              await planningApi.confirmOccurrencePending(e.id);
              setSelectedEntry(null);
              pushToast({
                tone: "success",
                message: "Ocorrência promovida para Pendente.",
              });
              await refreshWorkspace();
              notifyDataChanged();
            } catch (err) {
              pushToast({
                tone: "error",
                message: humanizeUnknownError(err).message,
              });
            }
          }
          : undefined}
      />

      <OccurrenceScopeEditModal
        entry={scopeEditTarget}
        categories={activeContextCategories}
        accounts={activeContextAccounts}
        canOverrideClosedCycle={canOverrideClosed}
        onClose={() => setScopeEditTarget(null)}
        onSuccess={() => {
          void refreshWorkspace();
          notifyDataChanged();
        }}
      />

      <SettleEntryModal
        entry={settleTarget}
        accounts={activeContextAccounts}
        contextTimezone={activeContext.timezone}
        defaultUseReserve={settleUseReserve}
        canManageReserves={canManageReserves}
        onClose={() => {
          setSettleTarget(null);
          setSettleUseReserve(false);
        }}
        onSuccess={() => {
          void refreshWorkspace();
          notifyDataChanged();
        }}
      />

      <EditEntryModal
        entry={editTarget}
        categories={activeContextCategories}
        accounts={allCtxAccounts}
        contextTimezone={activeContext.timezone}
        canDelete={canCancel}
        onClose={() => setEditTarget(null)}
        onRequestDelete={(e) => setDeleteTarget(e)}
        onRequestReverse={(e) => setReverseTarget(e)}
        onSuccess={(updated) => {
          setEditTarget(null);
          setSelectedEntry(updated);
          void refreshWorkspace();
          notifyDataChanged();
        }}
      />

      <SafeDeleteConfirmModal
        open={Boolean(deleteTarget)}
        entityLabel="lançamento"
        itemName={
          deleteTarget
            ? formatEntryDisplayHeader(deleteTarget, activeContextCategories).title
            : ""
        }
        itemSummary={
          deleteTarget
            ? formatMinor(deleteTarget.plannedAmountMinor, deleteTarget.currencyCode)
            : undefined
        }
        blockedReason={
          deleteTarget && deleteTarget.settledAmountMinor > 0
            ? `Este lançamento já possui pagamento/recebimento ativo no valor de ${formatMinor(deleteTarget.settledAmountMinor, deleteTarget.currencyCode)}.`
            : null
        }
        cascadeNotice={
          deleteTarget &&
          deleteTarget.recurrenceRuleId &&
          isEntryIgnorable(deleteTarget)
            ? "Atenção: excluir uma ocorrência recorrente permite que a sincronização automática a recrie como pendente depois. Para marcar que este mês não ocorreu sem afetar os próximos meses, prefira Ignorar em vez de excluir."
            : null
        }
        warningAction={
          deleteTarget &&
          deleteTarget.recurrenceRuleId &&
          canIgnore &&
          isEntryIgnorable(deleteTarget)
            ? {
                label: "Ignorar em vez de excluir",
                variant: "subtle",
                icon: <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />,
                onClick: () => setIgnoreTarget(deleteTarget),
              }
            : null
        }
        alternatives={
          deleteTarget
            ? [
                ...(deleteTarget.settledAmountMinor > 0 && canReverse
                  ? [
                      {
                        label:
                          deleteTarget.entryKind === "INCOME"
                            ? "Desfazer recebimento"
                            : "Desfazer pagamento",
                        icon: <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />,
                        onClick: () => setReverseTarget(deleteTarget),
                      },
                    ]
                  : []),
                ...(deleteTarget.settledAmountMinor === 0 && canCancel
                  ? [
                      {
                        label: "Cancelar mantendo histórico",
                        variant: "subtle" as const,
                        onClick: () => setCancelTarget(deleteTarget),
                      },
                    ]
                  : []),
              ]
            : []
        }
        onClose={() => setDeleteTarget(null)}
        onConfirmDelete={async () => {
          if (!deleteTarget) return;
          await ledgerApi.deleteEntry(deleteTarget.id);
          pushToast({
            tone: "success",
            message: "Lançamento excluído definitivamente.",
          });
          await refreshWorkspace();
          notifyDataChanged();
        }}
      />

      <ReverseEntryModal
        entry={reverseTarget}
        accounts={allCtxAccounts}
        canCancel={canCancel}
        onClose={() => setReverseTarget(null)}
        onSuccess={async (result) => {
          if (reverseTarget) {
            emitReversalFeedbackToasts(
              pushToast,
              reverseTarget,
              result,
              allCtxAccounts,
            );
          }
          await refreshWorkspace();
          notifyDataChanged();
        }}
      />

      <ReasonActionModal
        open={Boolean(cancelTarget)}
        title="Cancelar lançamento"
        subtitle={
          cancelTarget
            ? `Cancelar "${cancelTarget.description}" mantém o registro marcado como Cancelado para fins de histórico.`
            : ""
        }
        confirmLabel="Confirmar cancelamento"
        placeholder="Ex.: Serviço cancelado antes da cobrança"
        danger
        onClose={() => setCancelTarget(null)}
        onConfirm={async (reason, closedCycleOverrideReason) => {
          if (!cancelTarget) return;
          await ledgerApi.cancelEntry(cancelTarget.id, {
            reason,
            closedCycleOverrideReason,
          });
          pushToast({
            tone: "info",
            message: "Lançamento cancelado mantendo registro histórico.",
          });
          await refreshWorkspace();
          notifyDataChanged();
        }}
      />

      <IgnoreEntryModal
        entry={ignoreTarget}
        onClose={() => setIgnoreTarget(null)}
        onSuccess={async (updated) => {
          await refreshWorkspace();
          notifyDataChanged();
          pushToast({
            tone: "info",
            message: "Previsão ignorada (não ocorreu).",
            durationMs: 7000,
            action: {
              label: "Desfazer",
              onClick: () => {
                void handleRestoreEntry(updated);
              },
            },
          });
        }}
      />
      {restoreDialog}
    </div>
  );
}

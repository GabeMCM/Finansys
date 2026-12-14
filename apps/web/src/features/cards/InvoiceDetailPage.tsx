import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  FastForward,
  Globe,
  Pencil,
  PiggyBank,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import type {
  CreditCardInvoiceDetailDto,
  CreditCardInvoiceItemDto,
  CreditCardInvoiceSummaryDto,
  CreditCardPaymentDto,
  CreditCardPurchaseDto,
} from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { APP_ROUTES, cardInvoicePath, useRouter } from "@/app/router.tsx";
import { cardsApi } from "@/shared/api/services.ts";
import {
  humanizeUnknownError,
  humanizeWarningText,
} from "@/shared/errors/humanizeError.ts";
import {
  formatCivilDateBR,
  formatMinor,
  formatRateBR,
} from "@/shared/money/moneyFormatters.ts";
import { NeutralDreBadge, ToneBadge } from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";
import { SafeDeleteConfirmModal } from "@/shared/ui/SafeDeleteConfirmModal.tsx";
import { AnticipateInstallmentsModal } from "./AnticipateInstallmentsModal.tsx";
import {
  formatInvoiceMonthLabel,
  humanizeInvoiceItemType,
  humanizePaymentKind,
  humanizePaymentStatus,
  InvoiceStatusBadge,
  isNeutralDreInvoiceItem,
} from "./cardLabels.tsx";
import { CardPurchaseDrawer } from "./CardPurchaseDrawer.tsx";
import { FxReconciliationModal } from "./FxReconciliationModal.tsx";
import { PayInvoiceDrawer } from "./PayInvoiceDrawer.tsx";
import { RefundOrCreditModal } from "./RefundOrCreditModal.tsx";

export function InvoiceDetailPage({ invoiceId }: { invoiceId: string }) {
  const { hasPermission } = useAuth();
  const {
    activeContext,
    accountsByContext,
    categoriesByContext,
    currencies,
    dataRevision,
    refreshWorkspace,
    notifyDataChanged,
  } = useFinanceWorkspace();
  const { pushToast } = useToast();
  const { navigate } = useRouter();

  const [detail, setDetail] = useState<CreditCardInvoiceDetailDto | null>(null);
  const [ribbonInvoices, setRibbonInvoices] = useState<
    CreditCardInvoiceSummaryDto[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [reopening, setReopening] = useState(false);
  const [closing, setClosing] = useState(false);
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);

  // Modais e Drawers
  const [purchaseDrawerOpen, setPurchaseDrawerOpen] = useState(false);
  const [editingPurchase, setEditingPurchase] =
    useState<CreditCardPurchaseDto | null>(null);
  const [purchasesById, setPurchasesById] = useState<
    Record<string, CreditCardPurchaseDto>
  >({});
  const [payDrawerOpen, setPayDrawerOpen] = useState(false);
  const [fxModalOpen, setFxModalOpen] = useState(false);
  const [anticipateTarget, setAnticipateTarget] = useState<{
    purchaseId: string;
    description: string;
  } | null>(null);
  const [refundModalState, setRefundModalState] = useState<{
    open: boolean;
    mode: "PURCHASE_REFUND" | "INVOICE_CREDIT";
    purchase?: {
      purchaseId: string;
      description: string;
      suggestedAmountMinor?: number;
    } | null;
  }>({ open: false, mode: "INVOICE_CREDIT" });

  // Cancelamento ou exclusão definitiva de compra em fatura OPEN
  const [cancelPurchaseTarget, setCancelPurchaseTarget] =
    useState<CreditCardInvoiceItemDto | null>(null);
  const [deletePurchaseTarget, setDeletePurchaseTarget] =
    useState<CreditCardInvoiceItemDto | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancellingPurchase, setCancellingPurchase] = useState(false);

  // Estorno de pagamento
  const [reversePayTarget, setReversePayTarget] =
    useState<CreditCardPaymentDto | null>(null);
  const [reversePayReason, setReversePayReason] = useState("");
  const [reversingPay, setReversingPay] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    try {
      const detailRes = await cardsApi.getInvoiceDetail(invoiceId);
      setDetail(detailRes.data);
      const [invRes, purchasesRes] = await Promise.all([
        cardsApi.listInvoices(detailRes.data.card.id),
        cardsApi
          .listPurchases(detailRes.data.card.id, { page: 1, pageSize: 100 })
          .catch(() => null),
      ]);
      setRibbonInvoices(invRes.data);
      if (purchasesRes?.data) {
        const mapped: Record<string, CreditCardPurchaseDto> = {};
        for (const p of purchasesRes.data) {
          mapped[p.id] = p;
        }
        setPurchasesById(mapped);
      } else {
        setPurchasesById({});
      }
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setLoading(false);
    }
  }, [invoiceId, pushToast]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail, dataRevision]);

  const contextId = detail?.card.contextId ?? activeContext?.id ?? "";
  const contextAccounts = useMemo(
    () =>
      (accountsByContext[contextId] ?? []).filter((a) => a.status === "ACTIVE"),
    [accountsByContext, contextId],
  );
  const contextCategories = useMemo(
    () => categoriesByContext[contextId] ?? [],
    [categoriesByContext, contextId],
  );

  const canManage = contextId ? hasPermission(contextId, "card:manage") : false;
  const canPurchase = contextId
    ? hasPermission(contextId, "card:purchase")
    : false;
  const canPay = contextId
    ? hasPermission(contextId, "card:pay_invoice")
    : false;

  const sortedRibbon = useMemo(
    () =>
      [...ribbonInvoices].sort((a, b) =>
        a.referenceYearMonth.localeCompare(b.referenceYearMonth)
      ),
    [ribbonInvoices],
  );

  const openInvoices = useMemo(
    () => sortedRibbon.filter((i) => i.status === "OPEN"),
    [sortedRibbon],
  );

  const filteredItems = useMemo(() => {
    if (!detail) return [];
    if (!categoryFilter) return detail.items;
    return detail.items.filter((it) => it.categoryId === categoryFilter);
  }, [detail, categoryFilter]);

  const itemCategoriesPresent = useMemo(() => {
    if (!detail) return [];
    const ids = new Set(
      detail.items.map((it) => it.categoryId).filter((id): id is string =>
        Boolean(id)
      ),
    );
    return contextCategories.filter((c) => ids.has(c.id));
  }, [detail, contextCategories]);

  async function handleReopenInvoice() {
    if (!detail) return;
    setReopening(true);
    try {
      await cardsApi.reopenInvoice(detail.invoice.id, {});
      pushToast({
        tone: "success",
        title: "Fatura reaberta",
        message: "Fatura reaberta para novos lançamentos retroativos.",
      });
      notifyDataChanged();
      void loadDetail();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setReopening(false);
    }
  }

  async function handleCloseInvoiceDirect() {
    if (!detail) return;
    setClosing(true);
    try {
      const res = await cardsApi.closeInvoice(detail.invoice.id, {});
      setCloseConfirmOpen(false);
      const limitWarn = res.warnings.find(
        (w) => w.code === "CREDIT_CARD_LIMIT_EXCEEDED",
      );
      pushToast({
        tone: limitWarn ? "warning" : "success",
        title: "Fatura fechada",
        message: limitWarn
          ? humanizeWarningText(limitWarn)
          : res.data.carriedCreditMinor > 0
          ? `Saldo credor de ${formatMinor(res.data.carriedCreditMinor, detail.invoice.currencyCode)} transportado automaticamente para a próxima fatura.`
          : "Fatura consolidada e próxima competência aberta automaticamente.",
      });
      void refreshWorkspace();
      notifyDataChanged();
      void loadDetail();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setClosing(false);
    }
  }

  async function handleConfirmCancelPurchase() {
    if (!cancelPurchaseTarget?.purchaseId) return;
    if (cancelReason.trim().length < 3) {
      pushToast({
        tone: "error",
        message: "Informe o motivo do cancelamento (mínimo 3 caracteres).",
      });
      return;
    }
    setCancellingPurchase(true);
    try {
      await cardsApi.cancelPurchase(cancelPurchaseTarget.purchaseId, {
        reason: cancelReason.trim(),
      });
      pushToast({
        tone: "success",
        message: "Compra cancelada e limite disponível recomposto.",
      });
      setCancelPurchaseTarget(null);
      setCancelReason("");
      void refreshWorkspace();
      notifyDataChanged();
      void loadDetail();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setCancellingPurchase(false);
    }
  }

  async function handleConfirmReversePayment() {
    if (!reversePayTarget) return;
    if (reversePayReason.trim().length < 3) {
      pushToast({
        tone: "error",
        message: "Informe o motivo do estorno (mínimo 3 caracteres).",
      });
      return;
    }
    setReversingPay(true);
    try {
      await cardsApi.reversePayment(reversePayTarget.id, {
        reason: reversePayReason.trim(),
      });
      pushToast({
        tone: "success",
        message: "Pagamento estornado e saldo pendente da fatura restaurado.",
      });
      setReversePayTarget(null);
      setReversePayReason("");
      void refreshWorkspace();
      notifyDataChanged();
      void loadDetail();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setReversingPay(false);
    }
  }

  if (loading && !detail) {
    return (
      <div className="space-y-4">
        <div className="h-12 w-72 bg-[var(--bg-surface-subtle)] rounded animate-pulse" />
        <div className="h-24 bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] animate-pulse" />
        <div className="h-64 bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] animate-pulse" />
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)]">
        <EmptyState
          icon={<AlertTriangle className="w-5 h-5" aria-hidden="true" />}
          title="Fatura não encontrada"
          description="Esta fatura não está disponível neste perfil financeiro."
          action={
            <Button variant="primary" onClick={() => navigate(APP_ROUTES.CARDS)}>
              Voltar para Cartões
            </Button>
          }
        />
      </div>
    );
  }

  const { invoice, card, items, payments, internationalPurchases } = detail;
  const invLabel = formatInvoiceMonthLabel(invoice.referenceYearMonth, "full");
  const canReopen =
    canManage && invoice.status === "CLOSED" && invoice.paidAmountMinor === 0;
  const canClose = canManage && invoice.status === "OPEN";
  const canPayThis =
    canPay &&
    invoice.status !== "PAID" &&
    invoice.status !== "ROLLED_OVER" &&
    invoice.remainingAmountMinor > 0;
  const canReconcileFx =
    internationalPurchases.length > 0 &&
    (invoice.status === "OPEN" || invoice.status === "CLOSED") &&
    (canManage || canPay);

  const currentCycleId = card.currentInvoiceSummary?.id;

  return (
    <div className="space-y-4">
      {/* Cabeçalho da Fatura */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={() => navigate(APP_ROUTES.CARDS)}
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--accent-link)] hover:underline cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Cartões &amp; Faturas / {card.name}
            {card.lastFourDigits ? ` (•••• ${card.lastFourDigits})` : ""}
          </button>

          <div className="mt-1 flex flex-wrap items-center gap-2.5">
            <h1 className="text-[20px] leading-7 font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              Fatura de {invLabel} (Venc. {formatCivilDateBR(invoice.dueDate)})
            </h1>
            <InvoiceStatusBadge status={invoice.effectiveStatus} />
          </div>

          <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
            Fechamento:{" "}
            <span className="font-mono-ledger">
              {formatCivilDateBR(invoice.closingDate)}
            </span>{" "}
            · Limite disponível no cartão:{" "}
            <strong
              className={`tabular-nums ${
                card.availableLimitMinor < 0
                  ? "text-[var(--semantic-expense)]"
                  : "text-[var(--text-primary)]"
              }`}
            >
              {formatMinor(card.availableLimitMinor, card.currencyCode)}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canReopen && (
            <Button
              variant="secondary"
              size="md"
              loading={reopening}
              iconLeft={<RotateCcw className="w-4 h-4" aria-hidden="true" />}
              onClick={() => void handleReopenInvoice()}
            >
              Reabrir fatura
            </Button>
          )}

          {canClose && (
            <Button
              variant="secondary"
              size="md"
              loading={closing}
              iconLeft={<CheckCircle2 className="w-4 h-4" aria-hidden="true" />}
              onClick={() => {
                if (internationalPurchases.length > 0) {
                  setCloseConfirmOpen(true);
                } else {
                  void handleCloseInvoiceDirect();
                }
              }}
            >
              Fechar fatura
            </Button>
          )}

          {canPurchase && card.status === "ACTIVE" && (
            <Button
              variant="secondary"
              size="md"
              iconLeft={<Plus className="w-4 h-4" aria-hidden="true" />}
              onClick={() => {
                setEditingPurchase(null);
                setPurchaseDrawerOpen(true);
              }}
            >
              + Compra
            </Button>
          )}

          {canPayThis && (
            <Button
              variant="primary"
              size="md"
              onClick={() => setPayDrawerOpen(true)}
            >
              Pagar / Rolar fatura
            </Button>
          )}
        </div>
      </div>

      {/* Fita Cronológica de Faturas (Anterior, Atual, Próximas) */}
      {sortedRibbon.length > 0 && (
        <nav
          aria-label="Linha do tempo de faturas do cartão"
          className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-2 overflow-x-auto"
        >
          <div className="flex items-center gap-1.5 min-w-max">
            {sortedRibbon.map((inv) => {
              const isSelected = inv.id === invoice.id;
              const isCurrentCycle = inv.id === currentCycleId;
              const currentRef = card.currentInvoiceSummary?.referenceYearMonth;
              const relativeLabel = isCurrentCycle
                ? "Atual"
                : currentRef && inv.referenceYearMonth < currentRef
                ? "Anterior"
                : "Próxima";
              const isFutureOpen =
                inv.status === "OPEN" &&
                Boolean(currentRef && inv.referenceYearMonth > currentRef);

              return (
                <button
                  key={inv.id}
                  type="button"
                  aria-current={isSelected ? "page" : undefined}
                  onClick={() => navigate(cardInvoicePath(inv.id))}
                  className={`px-3 py-1.5 rounded-[var(--radius-sm)] text-left transition-colors cursor-pointer shrink-0 ${
                    isSelected
                      ? "bg-[var(--accent-primary-subtle)] border border-[var(--accent-primary)] text-[var(--accent-link)]"
                      : isFutureOpen
                      ? "bg-[var(--bg-surface-subtle)]/50 border border-dashed border-[var(--border-strong)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)]"
                      : "bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)]"
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold">
                    <span>
                      {formatInvoiceMonthLabel(inv.referenceYearMonth, "short")}
                    </span>
                    <span className="text-[10px] font-normal opacity-80">
                      · {relativeLabel}
                    </span>
                  </div>
                  <div className="text-[11px] tabular-nums opacity-90">
                    {formatMinor(inv.totalAmountMinor, inv.currencyCode)}
                  </div>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Alerta Não-Bloqueante de Limite Excedido (PD-05) */}
      {card.isLimitExceeded && (
        <div
          role="status"
          className="p-3 rounded-[var(--radius-md)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] text-[13px] text-[var(--semantic-warning)] flex items-start gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <strong>Limite do cartão excedido em{" "}
              {formatMinor(card.exceededByMinor, card.currencyCode)}:</strong>{" "}
            os lançamentos e parcelamentos seguem registrados normalmente sem
            bloqueios para refletir sua realidade financeira.
          </div>
        </div>
      )}

      {/* Alerta de Conferência Cambial Internacional (PD-04) */}
      {canReconcileFx && (
        <div className="p-3 rounded-[var(--radius-md)] bg-[var(--bg-surface)] border border-[var(--border-strong)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-[13px]">
            <Globe
              className="w-4 h-4 text-[var(--accent-link)] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div>
              <strong className="text-[var(--text-primary)]">
                Conferência cambial disponível:
              </strong>{" "}
              <span className="text-[var(--text-secondary)]">
                esta fatura possui {internationalPurchases.length}{" "}
                {internationalPurchases.length === 1
                  ? "compra internacional"
                  : "compras internacionais"}
                . Ajuste pelo valor real cobrado no extrato do banco sem perder
                o valor em moeda estrangeira.
              </span>
            </div>
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setFxModalOpen(true)}
          >
            Conferir câmbio agora
          </Button>
        </div>
      )}

      {/* Faixa de Resumo Financeiro da Fatura */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-hairline)]">
        <div className="p-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
            Total da fatura
          </div>
          <div className="mt-1 text-[18px] font-semibold tabular-nums text-[var(--text-primary)]">
            {formatMinor(invoice.totalAmountMinor, invoice.currencyCode)}
          </div>
        </div>

        <div className="p-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
            Já pago
          </div>
          <div className="mt-1 text-[18px] font-semibold tabular-nums text-[var(--semantic-income)]">
            {formatMinor(invoice.paidAmountMinor, invoice.currencyCode)}
          </div>
        </div>

        <div className="p-3.5">
          {invoice.creditBalanceMinor > 0 ? (
            <>
              <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--semantic-income)]">
                Saldo credor a favor
              </div>
              <div className="mt-1 text-[18px] font-semibold tabular-nums text-[var(--semantic-income)]">
                {formatMinor(invoice.creditBalanceMinor, invoice.currencyCode)}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                Valor a pagar: {formatMinor(0, invoice.currencyCode)} (transfere ao fechar)
              </div>
            </>
          ) : (
            <>
              <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                Saldo a pagar
              </div>
              <div className="mt-1 text-[18px] font-semibold tabular-nums text-[var(--text-primary)]">
                {formatMinor(invoice.remainingAmountMinor, invoice.currencyCode)}
              </div>
            </>
          )}
        </div>

        <div className="p-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
            Mês no resultado (DRE)
          </div>
          <div className="mt-1 text-[15px] font-semibold text-[var(--text-primary)]">
            {invoice.status === "ROLLED_OVER"
              ? "Transferida (compras já no DRE)"
              : invLabel}
          </div>
          <div className="text-[11px] text-[var(--text-muted)]">
            Itens pelo mês de referência
          </div>
        </div>
      </section>

      {/* Tabela de Itens da Fatura */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
              Itens da Fatura ({items.length})
            </h2>
            <p className="text-[12px] text-[var(--text-secondary)]">
              Separação entre compras do mês e saldos transferidos
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {itemCategoriesPresent.length > 0 && (
              <select
                aria-label="Filtrar itens por categoria"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="ledger-input h-8 text-[12px]"
              >
                <option value="">Todas as categorias</option>
                {itemCategoriesPresent.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}

            {canManage && invoice.status === "OPEN" && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  setRefundModalState({
                    open: true,
                    mode: "INVOICE_CREDIT",
                    purchase: null,
                  })}
              >
                Lançar crédito / reembolso
              </Button>
            )}
          </div>
        </div>

        {filteredItems.length === 0 ? (
          <div className="p-6 text-center text-[13px] text-[var(--text-secondary)]">
            Nenhum lançamento registrado nesta fatura até o momento.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-hairline)]">
                  <th className="py-2 px-4 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                    Data
                  </th>
                  <th className="py-2 px-3 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                    Descrição &amp; Parcela
                  </th>
                  <th className="py-2 px-3 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                    Categoria / Tipo
                  </th>
                  <th className="py-2 px-3 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                    Mês de referência (DRE)
                  </th>
                  <th className="py-2 px-3 text-right text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                    Valor
                  </th>
                  {canManage && (
                    <th className="py-2 px-4 text-right text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                      Ações
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)] text-[13px]">
                {filteredItems.map((item) => {
                  const isNeutral = isNeutralDreInvoiceItem(item.itemType) ||
                    !item.dreEligible;
                  const isCredit = item.amountMinor < 0;
                  const catName = item.categoryId
                    ? contextCategories.find((c) => c.id === item.categoryId)
                      ?.name ?? "Categoria"
                    : null;
                  const canAnticipateItem = Boolean(
                    canManage &&
                      item.itemType === "PURCHASE_INSTALLMENT" &&
                      item.purchaseId &&
                      item.totalInstallments &&
                      item.installmentNo &&
                      item.installmentNo < item.totalInstallments &&
                      openInvoices.length > 0,
                  );
                  const canRefundItem = Boolean(
                    canManage &&
                      item.itemType === "PURCHASE_INSTALLMENT" &&
                      item.purchaseId,
                  );
                  const isPurchaseItem = Boolean(
                    canManage &&
                      item.itemType === "PURCHASE_INSTALLMENT" &&
                      item.purchaseId,
                  );
                  const canEditOrDeletePurchase = Boolean(
                    isPurchaseItem &&
                      invoice.status === "OPEN" &&
                      invoice.paidAmountMinor === 0,
                  );
                  const canCancelItem = canEditOrDeletePurchase;

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-[var(--bg-surface-subtle)]/40"
                    >
                      <td className="py-2.5 px-4 font-mono-ledger text-[12px] text-[var(--text-secondary)] whitespace-nowrap">
                        {isNeutral
                          ? "—"
                          : formatCivilDateBR(item.occurredDate)}
                      </td>

                      <td className="py-2.5 px-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-[var(--text-primary)]">
                            {item.description}
                          </span>

                          {item.itemType === "PURCHASE_INSTALLMENT" &&
                            item.totalInstallments &&
                            item.totalInstallments > 1 &&
                            item.installmentNo && (
                            <span className="font-mono-ledger text-[11px] px-1.5 py-0.5 rounded-[var(--radius-xs)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[var(--text-secondary)]">
                              {String(item.installmentNo).padStart(2, "0")}/
                              {String(item.totalInstallments).padStart(2, "0")}
                            </span>
                          )}

                          {item.isInternational &&
                            item.originalAmountMinor &&
                            item.originalCurrencyCode && (
                            <ToneBadge tone="accent">
                              <Globe className="w-3 h-3" aria-hidden="true" />
                              {formatMinor(
                                item.originalAmountMinor,
                                item.originalCurrencyCode,
                              )}
                              {item.initialExchangeRate
                                ? ` · ${formatRateBR(item.initialExchangeRate, 4)}`
                                : ""}
                            </ToneBadge>
                          )}
                        </div>

                        {item.itemType !== "PURCHASE_INSTALLMENT" && (
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {humanizeInvoiceItemType(
                              item.itemType,
                              item.installmentNo,
                              item.totalInstallments,
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3">
                        {isNeutral ? (
                          <NeutralDreBadge label="Neutro no DRE" />
                        ) : catName ? (
                          <span className="text-[12px] text-[var(--text-secondary)]">
                            {catName}
                          </span>
                        ) : (
                          <span className="text-[12px] text-[var(--text-secondary)]">
                            {humanizeInvoiceItemType(item.itemType)}
                          </span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-[12px]">
                        {isNeutral ? (
                          <span className="text-[var(--flow-neutral)] font-medium">
                            Neutro no DRE (sem impacto novo)
                          </span>
                        ) : (
                          <span className="text-[var(--text-secondary)]">
                            DRE {formatInvoiceMonthLabel(invoice.referenceYearMonth, "short")}
                          </span>
                        )}
                      </td>

                      <td
                        className={`py-2.5 px-3 text-right font-semibold tabular-nums whitespace-nowrap ${
                          isCredit
                            ? "text-[var(--semantic-income)]"
                            : isNeutral
                            ? "text-[var(--flow-neutral)]"
                            : "text-[var(--text-primary)]"
                        }`}
                      >
                        {formatMinor(item.amountMinor, item.currencyCode)}
                      </td>

                      {canManage && (
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {canAnticipateItem && (
                              <button
                                type="button"
                                onClick={() =>
                                  setAnticipateTarget({
                                    purchaseId: item.purchaseId!,
                                    description: item.description,
                                  })}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-link)] hover:underline cursor-pointer"
                              >
                                <FastForward
                                  className="w-3 h-3"
                                  aria-hidden="true"
                                />
                                Antecipar
                              </button>
                            )}
                            {canRefundItem && (
                              <button
                                type="button"
                                onClick={() =>
                                  setRefundModalState({
                                    open: true,
                                    mode: "PURCHASE_REFUND",
                                    purchase: {
                                      purchaseId: item.purchaseId!,
                                      description: item.description,
                                      suggestedAmountMinor: item.amountMinor,
                                    },
                                  })}
                                className="text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline cursor-pointer"
                              >
                                Estornar
                              </button>
                            )}
                            {canEditOrDeletePurchase && (
                              <button
                                type="button"
                                aria-label={`Editar compra ${item.description}`}
                                title="Editar compra"
                                onClick={() => {
                                  const existing = item.purchaseId
                                    ? purchasesById[item.purchaseId]
                                    : undefined;
                                  const installments =
                                    item.totalInstallments ?? 1;
                                  const fallbackPurchase: CreditCardPurchaseDto =
                                    existing ?? {
                                      id: item.purchaseId!,
                                      organizationId: item.organizationId,
                                      contextId: item.contextId,
                                      creditCardId: item.creditCardId,
                                      categoryId: item.categoryId ?? "",
                                      subcategoryId: item.subcategoryId ?? null,
                                      costCenterId: item.costCenterId ?? null,
                                      description: item.description,
                                      notes: null,
                                      purchaseDate: item.occurredDate,
                                      currencyCode: item.currencyCode,
                                      totalAmountMinor:
                                        item.amountMinor * installments,
                                      originalAmountMinor:
                                        item.originalAmountMinor ??
                                        item.amountMinor * installments,
                                      originalCurrencyCode:
                                        item.originalCurrencyCode ??
                                        item.currencyCode,
                                      initialExchangeRate:
                                        item.initialExchangeRate ?? "1",
                                      exchangeRateId: null,
                                      isInternational: Boolean(
                                        item.isInternational,
                                      ),
                                      installmentsCount: installments,
                                      status: item.status,
                                      cancelledAt: null,
                                      cancellationReason: null,
                                      createdByUserId: card.createdByUserId,
                                      createdAt: item.createdAt,
                                      updatedAt: item.createdAt,
                                    };
                                  setEditingPurchase(fallbackPurchase);
                                  setPurchaseDrawerOpen(true);
                                }}
                                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                              >
                                <Pencil
                                  className="w-3.5 h-3.5"
                                  aria-hidden="true"
                                />
                              </button>
                            )}
                            {canCancelItem && (
                              <button
                                type="button"
                                aria-label={`Cancelar compra ${item.description}`}
                                title="Cancelar compra (mantém histórico)"
                                onClick={() => {
                                  setCancelPurchaseTarget(item);
                                  setCancelReason("");
                                }}
                                className="p-1 text-[var(--text-muted)] hover:text-[var(--semantic-warning)] cursor-pointer"
                              >
                                <Ban
                                  className="w-3.5 h-3.5"
                                  aria-hidden="true"
                                />
                              </button>
                            )}
                            {isPurchaseItem && (
                              <button
                                type="button"
                                aria-label={`Excluir compra ${item.description}`}
                                title="Excluir compra definitivamente"
                                onClick={() => setDeletePurchaseTarget(item)}
                                className="p-1 text-[var(--text-muted)] hover:text-[var(--semantic-expense)] cursor-pointer"
                              >
                                <Trash2
                                  className="w-3.5 h-3.5"
                                  aria-hidden="true"
                                />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Pagamentos Registrados */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border-hairline)]">
          <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
            Pagamentos Registrados ({payments.length})
          </h2>
          <p className="text-[12px] text-[var(--text-secondary)]">
            Pagamentos debitam a conta bancária sem duplicar a despesa no
            resultado (DRE)
          </p>
        </div>

        {payments.length === 0 ? (
          <div className="p-5 text-center text-[13px] text-[var(--text-muted)]">
            Nenhum pagamento registrado para esta fatura ainda.
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border-hairline)]">
            {payments.map((pay) => (
              <li
                key={pay.id}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2 text-[13px]">
                    <span className="font-mono-ledger text-[var(--text-secondary)]">
                      {formatCivilDateBR(pay.paymentDate)}
                    </span>
                    <span className="font-medium text-[var(--text-primary)]">
                      {pay.accountName ?? "Conta bancária"}
                      {pay.paymentMethodName
                        ? ` (${pay.paymentMethodName})`
                        : ""}
                    </span>
                    <ToneBadge tone="flow">
                      {humanizePaymentKind(pay.paymentKind)}
                    </ToneBadge>
                    {pay.reserveName && (
                      <ToneBadge tone="accent">
                        <PiggyBank className="w-3 h-3" aria-hidden="true" />
                        Via reserva: {pay.reserveName}
                      </ToneBadge>
                    )}
                    <ToneBadge
                      tone={pay.status === "COMPLETED" ? "income" : "warning"}
                    >
                      {humanizePaymentStatus(pay.status)}
                    </ToneBadge>
                  </div>
                  {pay.reversalReason && (
                    <p className="text-[12px] text-[var(--semantic-warning)]">
                      Motivo do estorno: {pay.reversalReason}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-[14px] font-semibold tabular-nums text-[var(--text-primary)]">
                    {formatMinor(pay.amountMinor, pay.currencyCode)}
                  </span>
                  {canPay &&
                    pay.status === "COMPLETED" &&
                    invoice.status !== "ROLLED_OVER" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setReversePayTarget(pay);
                        setReversePayReason("");
                      }}
                    >
                      Desfazer pagamento (Estornar)
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Drawers & Modais */}
      <CardPurchaseDrawer
        open={purchaseDrawerOpen}
        onClose={() => {
          setPurchaseDrawerOpen(false);
          setEditingPurchase(null);
        }}
        cards={[card]}
        categories={contextCategories}
        currencies={currencies}
        defaultCardId={card.id}
        defaultTargetInvoiceId={
          invoice.status === "OPEN" ? invoice.id : undefined
        }
        contextTimezone={activeContext?.timezone}
        canManageCards={canManage}
        editingPurchase={editingPurchase}
        onSuccess={() => {
          void refreshWorkspace();
          notifyDataChanged();
          void loadDetail();
        }}
      />

      <PayInvoiceDrawer
        open={payDrawerOpen}
        onClose={() => setPayDrawerOpen(false)}
        card={card}
        invoice={invoice}
        accounts={contextAccounts}
        contextTimezone={activeContext?.timezone}
        onSuccess={() => {
          void refreshWorkspace();
          notifyDataChanged();
          void loadDetail();
        }}
      />

      <FxReconciliationModal
        open={fxModalOpen}
        onClose={() => setFxModalOpen(false)}
        invoiceId={invoice.id}
        cardCurrencyCode={card.currencyCode}
        internationalPurchases={internationalPurchases}
        onSuccess={(updated) => {
          setDetail(updated);
          void refreshWorkspace();
          notifyDataChanged();
        }}
      />

      {anticipateTarget && (
        <AnticipateInstallmentsModal
          open={Boolean(anticipateTarget)}
          onClose={() => setAnticipateTarget(null)}
          purchaseId={anticipateTarget.purchaseId}
          purchaseDescription={anticipateTarget.description}
          card={card}
          invoices={sortedRibbon}
          defaultTargetInvoiceId={
            invoice.status === "OPEN"
              ? invoice.id
              : openInvoices[0]?.id ?? ""
          }
          onSuccess={() => {
            void refreshWorkspace();
            notifyDataChanged();
            void loadDetail();
          }}
        />
      )}

      <RefundOrCreditModal
        open={refundModalState.open}
        onClose={() =>
          setRefundModalState((s) => ({ ...s, open: false, purchase: null }))}
        mode={refundModalState.mode}
        invoiceId={invoice.id}
        currencyCode={invoice.currencyCode}
        openInvoices={openInvoices}
        categories={contextCategories}
        contextTimezone={activeContext?.timezone}
        purchase={refundModalState.purchase}
        onSuccess={() => {
          void refreshWorkspace();
          notifyDataChanged();
          void loadDetail();
        }}
      />

      {/* Confirmação de Fechamento com Compras Internacionais (PD-04) */}
      <Modal
        open={closeConfirmOpen}
        onClose={() => setCloseConfirmOpen(false)}
        title="Fechar fatura com compras internacionais"
        subtitle="Conferência cambial opcional antes de fechar"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setCloseConfirmOpen(false);
                setFxModalOpen(true);
              }}
            >
              Conferir câmbio antes
            </Button>
            <Button
              variant="primary"
              loading={closing}
              onClick={() => void handleCloseInvoiceDirect()}
            >
              Fechar fatura direto
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-[var(--text-secondary)]">
          Esta fatura possui {internationalPurchases.length}{" "}
          {internationalPurchases.length === 1
            ? "compra internacional"
            : "compras internacionais"}
          . Deseja ajustar pelo valor final do extrato antes de fechar, ou fechar
          direto com os valores atuais?
        </p>
      </Modal>

      {/* Modal de Cancelamento de Compra */}
      <Modal
        open={Boolean(cancelPurchaseTarget)}
        onClose={() => setCancelPurchaseTarget(null)}
        title={`Cancelar "${cancelPurchaseTarget?.description}"?`}
        subtitle="Remove as parcelas em faturas abertas e recompõe o limite"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setCancelPurchaseTarget(null)}
            >
              Voltar
            </Button>
            <Button
              variant="danger"
              loading={cancellingPurchase}
              onClick={() => void handleConfirmCancelPurchase()}
            >
              Confirmar Cancelamento
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <label
            htmlFor="cancel-purchase-reason"
            className="block text-[13px] font-medium text-[var(--text-primary)]"
          >
            Motivo do cancelamento{" "}
            <span className="text-[var(--semantic-expense)]">*</span>
          </label>
          <input
            id="cancel-purchase-reason"
            type="text"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Ex.: Lançamento em duplicidade"
            className="ledger-input text-[13px]"
          />
        </div>
      </Modal>

      {/* Modal de Estorno de Pagamento */}
      <Modal
        open={Boolean(reversePayTarget)}
        onClose={() => setReversePayTarget(null)}
        title="Desfazer pagamento de fatura (Estorno)"
        subtitle="Restaura o saldo pendente da fatura e devolve o valor à conta bancária"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setReversePayTarget(null)}
            >
              Voltar
            </Button>
            <Button
              variant="danger"
              loading={reversingPay}
              onClick={() => void handleConfirmReversePayment()}
            >
              Confirmar Estorno
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <label
            htmlFor="reverse-pay-reason"
            className="block text-[13px] font-medium text-[var(--text-primary)]"
          >
            Motivo do estorno{" "}
            <span className="text-[var(--semantic-expense)]">*</span>
          </label>
          <input
            id="reverse-pay-reason"
            type="text"
            value={reversePayReason}
            onChange={(e) => setReversePayReason(e.target.value)}
            placeholder="Ex.: Pagamento lançado na conta errada"
            className="ledger-input text-[13px]"
          />
        </div>
      </Modal>

      <SafeDeleteConfirmModal
        open={Boolean(deletePurchaseTarget)}
        entityLabel="compra no cartão"
        itemName={deletePurchaseTarget?.description ?? ""}
        itemSummary={
          deletePurchaseTarget
            ? `${formatMinor(deletePurchaseTarget.amountMinor, deletePurchaseTarget.currencyCode)}${deletePurchaseTarget.totalInstallments && deletePurchaseTarget.totalInstallments > 1 ? ` · Parcela ${deletePurchaseTarget.installmentNo}/${deletePurchaseTarget.totalInstallments}` : ""}`
            : undefined
        }
        blockedReason={
          deletePurchaseTarget &&
          (invoice.status !== "OPEN" || invoice.paidAmountMinor > 0)
            ? "Esta compra já compõe uma fatura fechada, paga ou rolada. Você pode estorná-la na fatura atual."
            : null
        }
        alternatives={
          deletePurchaseTarget
            ? [
                ...(invoice.status === "OPEN" && invoice.paidAmountMinor === 0
                  ? [
                      {
                        label: "Cancelar compra (mantém histórico)",
                        variant: "secondary" as const,
                        onClick: () => {
                          const target = deletePurchaseTarget;
                          setDeletePurchaseTarget(null);
                          setCancelPurchaseTarget(target);
                          setCancelReason("");
                        },
                      },
                    ]
                  : []),
                ...(deletePurchaseTarget.purchaseId
                  ? [
                      {
                        label: "Estornar compra na fatura",
                        variant: "secondary" as const,
                        onClick: () => {
                          const target = deletePurchaseTarget;
                          setDeletePurchaseTarget(null);
                          setRefundModalState({
                            open: true,
                            mode: "PURCHASE_REFUND",
                            purchase: {
                              purchaseId: target.purchaseId!,
                              description: target.description,
                              suggestedAmountMinor: target.amountMinor,
                            },
                          });
                        },
                      },
                    ]
                  : []),
              ]
            : []
        }
        onClose={() => setDeletePurchaseTarget(null)}
        onConfirmDelete={async () => {
          if (!deletePurchaseTarget?.purchaseId) return;
          const desc = deletePurchaseTarget.description;
          await cardsApi.deletePurchase(deletePurchaseTarget.purchaseId);
          pushToast({
            tone: "success",
            title: "Compra excluída",
            message: `A compra "${desc}" e suas parcelas abertas foram excluídas e o limite do cartão foi recomposto.`,
          });
          setDeletePurchaseTarget(null);
          void refreshWorkspace();
          notifyDataChanged();
          void loadDetail();
        }}
      />
    </div>
  );
}

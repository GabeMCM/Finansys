import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Ban,
  CreditCard,
  Lock,
  Pencil,
  Plus,
  Receipt,
  Trash2,
  Unlock,
} from "lucide-react";
import type {
  CreditCardDto,
  CreditCardInvoiceSummaryDto,
} from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { APP_ROUTES, cardInvoicePath, useRouter } from "@/app/router.tsx";
import { cardsApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  formatCivilDateBR,
  formatMinor,
} from "@/shared/money/moneyFormatters.ts";
import {
  ContextDot,
  ContextTypeLabel,
  getContextColorVar,
} from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";
import { SafeDeleteConfirmModal } from "@/shared/ui/SafeDeleteConfirmModal.tsx";
import { ContextRequiredNotice } from "@/features/planning/ContextRequiredNotice.tsx";
import { CardDrawer } from "./CardDrawer.tsx";
import {
  CardStatusBadge,
  computeLimitUsagePercent,
  formatInvoiceMonthLabel,
  InvoiceStatusBadge,
} from "./cardLabels.tsx";
import { CardPurchaseDrawer } from "./CardPurchaseDrawer.tsx";
import { PayInvoiceDrawer } from "./PayInvoiceDrawer.tsx";

export function CreditCardsPage() {
  const { activeOrganization, hasPermission } = useAuth();
  const {
    activeContext,
    isConsolidated,
    activeContextAccounts,
    activeContextCategories,
    currencies,
    dataRevision,
    refreshWorkspace,
    notifyDataChanged,
  } = useFinanceWorkspace();
  const { pushToast } = useToast();
  const { search, navigate } = useRouter();

  const [cards, setCards] = useState<CreditCardDto[]>([]);
  const [includeCancelled, setIncludeCancelled] = useState(false);
  const [loading, setLoading] = useState(false);

  // Drawers & Modais
  const [cardDrawerOpen, setCardDrawerOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<CreditCardDto | null>(null);
  const [purchaseDrawerOpen, setPurchaseDrawerOpen] = useState(false);
  const [purchaseDefaultCardId, setPurchaseDefaultCardId] = useState<
    string | undefined
  >(undefined);
  const [payTarget, setPayTarget] = useState<{
    card: CreditCardDto;
    invoice: CreditCardInvoiceSummaryDto;
  } | null>(null);
  const [cancelTarget, setCancelTarget] = useState<CreditCardDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CreditCardDto | null>(null);
  const [statusBusyId, setStatusBusyId] = useState<string | null>(null);

  const loadCards = useCallback(async () => {
    if (!activeContext) return;
    setLoading(true);
    try {
      const res = await cardsApi.list(activeContext.id, { includeCancelled });
      setCards(res.data);
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setLoading(false);
    }
  }, [activeContext, includeCancelled, pushToast]);

  useEffect(() => {
    void loadCards();
  }, [loadCards, dataRevision]);

  // Suporta atalho ?action=purchase vindo do QuickEntryDrawer
  useEffect(() => {
    if (!activeContext || loading) return;
    const params = new URLSearchParams(search);
    if (params.get("action") === "purchase") {
      const firstActive = cards.find((c) => c.status === "ACTIVE");
      if (firstActive) {
        setPurchaseDefaultCardId(firstActive.id);
        setPurchaseDrawerOpen(true);
      } else if (cards.length === 0) {
        setEditingCard(null);
        setCardDrawerOpen(true);
      }
      navigate(APP_ROUTES.CARDS, { replace: true });
    }
  }, [activeContext, loading, search, cards, navigate]);

  const canManage = activeContext
    ? hasPermission(activeContext.id, "card:manage")
    : false;
  const canPurchase = activeContext
    ? hasPermission(activeContext.id, "card:purchase")
    : false;
  const canPay = activeContext
    ? hasPermission(activeContext.id, "card:pay_invoice")
    : false;

  const contextCurrency = activeContext?.defaultCurrencyCode ??
    activeOrganization?.baseCurrencyCode ??
    "BRL";

  const totals = useMemo(() => {
    const activeSet = cards.filter((c) => c.status !== "CANCELLED");
    const sameCurrency = activeSet.filter(
      (c) => c.currencyCode === contextCurrency,
    );
    const totalLimitMinor = sameCurrency.reduce(
      (acc, c) => acc + c.creditLimitMinor,
      0,
    );
    const totalUsedMinor = sameCurrency.reduce(
      (acc, c) => acc + c.usedLimitMinor,
      0,
    );
    const totalAvailableMinor = totalLimitMinor - totalUsedMinor;
    const totalCurrentCycleMinor = sameCurrency.reduce(
      (acc, c) =>
        acc +
        (c.currentInvoiceSummary &&
          c.currentInvoiceSummary.status !== "ROLLED_OVER"
          ? c.currentInvoiceSummary.remainingAmountMinor
          : 0),
      0,
    );
    const usagePct = totalLimitMinor > 0
      ? ((totalUsedMinor / totalLimitMinor) * 100).toFixed(1).replace(".", ",")
      : "0,0";
    return {
      totalLimitMinor,
      totalUsedMinor,
      totalAvailableMinor,
      totalCurrentCycleMinor,
      usagePct,
      hasSameCurrencyCards: sameCurrency.length > 0,
    };
  }, [cards, contextCurrency]);

  async function handleToggleBlock(card: CreditCardDto) {
    const nextStatus = card.status === "BLOCKED" ? "ACTIVE" : "BLOCKED";
    setStatusBusyId(card.id);
    try {
      await cardsApi.updateStatus(card.id, { status: nextStatus });
      pushToast({
        tone: "success",
        message:
          nextStatus === "BLOCKED"
            ? `Cartão "${card.name}" bloqueado para novas compras. Faturas existentes seguem liberadas.`
            : `Cartão "${card.name}" desbloqueado para compras.`,
      });
      notifyDataChanged();
      void loadCards();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setStatusBusyId(null);
    }
  }

  async function handleConfirmCancelCard() {
    if (!cancelTarget) return;
    setStatusBusyId(cancelTarget.id);
    try {
      await cardsApi.updateStatus(cancelTarget.id, { status: "CANCELLED" });
      pushToast({
        tone: "info",
        title: "Cartão cancelado",
        message:
          "Novas compras foram bloqueadas. Todas as faturas e parcelas existentes permanecem acessíveis para pagamento.",
      });
      setCancelTarget(null);
      notifyDataChanged();
      void loadCards();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setStatusBusyId(null);
    }
  }

  async function handleOpenInvoicesFallback(card: CreditCardDto) {
    if (card.currentInvoiceSummary) {
      navigate(cardInvoicePath(card.currentInvoiceSummary.id));
      return;
    }
    try {
      const res = await cardsApi.listInvoices(card.id);
      const firstInv = res.data[0];
      if (firstInv) {
        navigate(cardInvoicePath(firstInv.id));
      } else {
        pushToast({
          tone: "info",
          message:
            "Este cartão ainda não possui faturas lançadas. Registre a primeira compra para abrir a fatura.",
        });
      }
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    }
  }

  if (isConsolidated || !activeContext) {
    return (
      <ContextRequiredNotice featureLabel="gerenciar cartões de crédito e faturas" />
    );
  }

  const activeCardsList = cards.filter((c) => c.status === "ACTIVE");
  const stripeColor = getContextColorVar(activeContext.contextType);

  return (
    <div className="space-y-4">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ContextDot contextType={activeContext.contextType} />
            <span className="text-[12px] font-medium text-[var(--text-secondary)]">
              {activeContext.name} ({ContextTypeLabel(activeContext.contextType)})
            </span>
          </div>
          <h1 className="mt-0.5 text-[20px] leading-7 font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Cartões de Crédito &amp; Faturas
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <label className="inline-flex items-center gap-1.5 text-[12px] text-[var(--text-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeCancelled}
              onChange={(e) => setIncludeCancelled(e.target.checked)}
              className="accent-[var(--accent-primary)]"
            />
            <span>Mostrar cancelados</span>
          </label>

          {canPurchase && activeCardsList.length > 0 && (
            <Button
              variant="secondary"
              size="md"
              iconLeft={<Plus className="w-4 h-4" aria-hidden="true" />}
              onClick={() => {
                setPurchaseDefaultCardId(activeCardsList[0].id);
                setPurchaseDrawerOpen(true);
              }}
            >
              Nova compra
            </Button>
          )}

          {canManage && (
            <Button
              variant="primary"
              size="md"
              iconLeft={<Plus className="w-4 h-4" aria-hidden="true" />}
              onClick={() => {
                setEditingCard(null);
                setCardDrawerOpen(true);
              }}
            >
              Novo cartão
            </Button>
          )}
        </div>
      </div>

      {/* Faixa de Resumo Consolidado dos Limites no Contexto */}
      {cards.length > 0 && totals.hasSameCurrencyCards && (
        <section
          aria-label="Resumo de limites e faturas no perfil"
          className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-hairline)]"
        >
          <div className="p-3.5">
            <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
              Limite total no perfil
            </div>
            <div className="mt-1 text-[18px] font-semibold tabular-nums text-[var(--text-primary)]">
              {formatMinor(totals.totalLimitMinor, contextCurrency)}
            </div>
          </div>

          <div className="p-3.5">
            <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
              Limite utilizado
            </div>
            <div className="mt-1 text-[18px] font-semibold tabular-nums text-[var(--text-primary)]">
              {formatMinor(totals.totalUsedMinor, contextCurrency)}{" "}
              <span className="text-[12px] font-normal text-[var(--text-secondary)]">
                ({totals.usagePct}%)
              </span>
            </div>
          </div>

          <div className="p-3.5">
            <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
              Limite disponível
            </div>
            <div
              className={`mt-1 text-[18px] font-semibold tabular-nums ${
                totals.totalAvailableMinor < 0
                  ? "text-[var(--semantic-expense)]"
                  : "text-[var(--semantic-income)]"
              }`}
            >
              {formatMinor(totals.totalAvailableMinor, contextCurrency)}
            </div>
          </div>

          <div className="p-3.5">
            <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
              Faturas do ciclo
            </div>
            <div className="mt-1 text-[18px] font-semibold tabular-nums text-[var(--text-primary)]">
              {formatMinor(totals.totalCurrentCycleMinor, contextCurrency)}
            </div>
          </div>
        </section>
      )}

      {/* Lista de Cartões */}
      {loading && cards.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-56 bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] animate-pulse"
            />
          ))}
        </div>
      ) : cards.length === 0 ? (
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)]">
          <EmptyState
            icon={<CreditCard className="w-5 h-5" aria-hidden="true" />}
            title="Nenhum cartão de crédito cadastrado neste perfil"
            description="Cadastre seu cartão informando limite, dia de fechamento e vencimento para controlar faturas, parcelamentos até 120x e pagamento parcial."
            action={
              canManage ? (
                <Button
                  variant="primary"
                  iconLeft={<Plus className="w-4 h-4" aria-hidden="true" />}
                  onClick={() => {
                    setEditingCard(null);
                    setCardDrawerOpen(true);
                  }}
                >
                  Cadastrar primeiro cartão
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {cards.map((card) => {
            const pct = computeLimitUsagePercent(
              card.creditLimitMinor,
              card.usedLimitMinor,
            );
            const barColor = card.isLimitExceeded
              ? "var(--semantic-expense)"
              : pct.isHighUsage
              ? "var(--semantic-warning-accent)"
              : "var(--accent-primary)";
            const currentInv = card.currentInvoiceSummary ?? null;
            const canPayCurrent = Boolean(
              canPay &&
                currentInv &&
                currentInv.remainingAmountMinor > 0 &&
                currentInv.status !== "ROLLED_OVER",
            );

            return (
              <article
                key={card.id}
                className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden flex flex-col"
                style={{
                  borderLeft: `3px solid ${
                    card.status === "ACTIVE"
                      ? stripeColor
                      : "var(--border-strong)"
                  }`,
                }}
              >
                <div className="p-4 space-y-3.5 flex-1">
                  {/* Cabeçalho do Cartão */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-[15px] font-semibold text-[var(--text-primary)] truncate">
                          {card.name}
                        </h2>
                        {card.lastFourDigits && (
                          <span className="font-mono-ledger text-[12px] text-[var(--text-muted)]">
                            •••• {card.lastFourDigits}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                        {[
                          card.issuer,
                          card.holderName ? `Titular: ${card.holderName}` : null,
                          card.currencyCode,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      <p className="mt-0.5 text-[12px] font-mono-ledger text-[var(--text-muted)]">
                        Corte: dia {String(card.closingDay).padStart(2, "0")} ·
                        Vencimento: dia {String(card.dueDay).padStart(2, "0")}
                      </p>
                    </div>
                    <div className="shrink-0">
                      <CardStatusBadge status={card.status} />
                    </div>
                  </div>

                  {/* Limite e Barra de Consumo em Tempo Real */}
                  <div className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-[12px]">
                      <span className="text-[var(--text-secondary)]">
                        Limite utilizado:{" "}
                        <strong className="tabular-nums text-[var(--text-primary)]">
                          {formatMinor(card.usedLimitMinor, card.currencyCode)}
                        </strong>
                      </span>
                      <span className="text-[var(--text-secondary)]">
                        Disponível:{" "}
                        <strong
                          className={`tabular-nums ${
                            card.availableLimitMinor < 0
                              ? "text-[var(--semantic-expense)]"
                              : "text-[var(--semantic-income)]"
                          }`}
                        >
                          {formatMinor(
                            card.availableLimitMinor,
                            card.currencyCode,
                          )}
                        </strong>
                      </span>
                    </div>

                    <div
                      role="progressbar"
                      aria-label={`Consumo do limite do cartão ${card.name}`}
                      aria-valuenow={pct.clampedPct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="h-1.5 w-full rounded-[2px] bg-[var(--bg-surface-active)] overflow-hidden"
                    >
                      <div
                        className="h-full transition-[width] duration-200"
                        style={{
                          width: `${pct.clampedPct}%`,
                          backgroundColor: barColor,
                        }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] tabular-nums">
                      <span>
                        {pct.formattedPct} de{" "}
                        {formatMinor(card.creditLimitMinor, card.currencyCode)}
                      </span>
                    </div>

                    {card.isLimitExceeded && (
                      <div
                        role="status"
                        className="p-2 rounded-[var(--radius-sm)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] text-[12px] text-[var(--semantic-warning)] flex items-center gap-1.5"
                      >
                        <AlertTriangle
                          className="w-3.5 h-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>
                          Limite excedido em{" "}
                          <strong>
                            {formatMinor(
                              card.exceededByMinor,
                              card.currencyCode,
                            )}
                          </strong>{" "}
                          (sem bloqueio de compras).
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Resumo da Fatura Atual */}
                  <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)]/60 border border-[var(--border-hairline)] space-y-1.5">
                    {currentInv ? (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[12px] font-medium text-[var(--text-primary)]">
                            Fatura atual ·{" "}
                            {formatInvoiceMonthLabel(
                              currentInv.referenceYearMonth,
                              "full",
                            )}{" "}
                            <span className="font-mono-ledger text-[var(--text-muted)]">
                              (Venc. {formatCivilDateBR(currentInv.dueDate)})
                            </span>
                          </span>
                          <InvoiceStatusBadge
                            status={currentInv.effectiveStatus}
                          />
                        </div>

                        <div className="flex items-center justify-between text-[12px] tabular-nums">
                          <span className="text-[var(--text-secondary)]">
                            Total:{" "}
                            <strong className="text-[var(--text-primary)]">
                              {formatMinor(
                                currentInv.totalAmountMinor,
                                currentInv.currencyCode,
                              )}
                            </strong>
                          </span>

                          {currentInv.creditBalanceMinor > 0 ? (
                            <span className="font-semibold text-[var(--semantic-income)]">
                              Saldo credor:{" "}
                              {formatMinor(
                                currentInv.creditBalanceMinor,
                                currentInv.currencyCode,
                              )}
                            </span>
                          ) : (
                            <span className="text-[var(--text-secondary)]">
                              Pendente:{" "}
                              <strong className="text-[var(--text-primary)]">
                                {formatMinor(
                                  currentInv.remainingAmountMinor,
                                  currentInv.currencyCode,
                                )}
                              </strong>
                            </span>
                          )}
                        </div>
                      </>
                    ) : (
                      <div className="text-[12px] text-[var(--text-muted)]">
                        Nenhuma fatura aberta no ciclo atual ainda.
                      </div>
                    )}
                  </div>
                </div>

                {/* Barra de Ações do Cartão */}
                <div className="px-4 py-2.5 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]/40 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {canPurchase && card.status === "ACTIVE" && (
                      <Button
                        size="sm"
                        variant="primary"
                        iconLeft={<Plus className="w-3.5 h-3.5" aria-hidden="true" />}
                        onClick={() => {
                          setPurchaseDefaultCardId(card.id);
                          setPurchaseDrawerOpen(true);
                        }}
                      >
                        Nova compra
                      </Button>
                    )}

                    <Button
                      size="sm"
                      variant="secondary"
                      iconLeft={<Receipt className="w-3.5 h-3.5" aria-hidden="true" />}
                      onClick={() => void handleOpenInvoicesFallback(card)}
                    >
                      Ver fatura
                    </Button>

                    {canPayCurrent && currentInv && (
                      <Button
                        size="sm"
                        variant="subtle"
                        onClick={() =>
                          setPayTarget({ card, invoice: currentInv })}
                      >
                        Pagar fatura
                      </Button>
                    )}
                  </div>

                  {canManage && (
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        iconLeft={<Pencil className="w-3.5 h-3.5" aria-hidden="true" />}
                        onClick={() => {
                          setEditingCard(card);
                          setCardDrawerOpen(true);
                        }}
                      >
                        Editar
                      </Button>

                      {card.status !== "CANCELLED" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={statusBusyId === card.id}
                          iconLeft={
                            card.status === "BLOCKED"
                              ? <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                              : <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                          }
                          onClick={() => void handleToggleBlock(card)}
                        >
                          {card.status === "BLOCKED" ? "Desbloquear" : "Bloquear"}
                        </Button>
                      )}

                      {card.status !== "CANCELLED" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Cancelar cartão ${card.name}`}
                          iconLeft={<Ban className="w-3.5 h-3.5" aria-hidden="true" />}
                          onClick={() => setCancelTarget(card)}
                        >
                          Cancelar
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Excluir cartão ${card.name}`}
                        iconLeft={
                          <Trash2
                            className="w-3.5 h-3.5 text-[var(--semantic-expense)]"
                            aria-hidden="true"
                          />
                        }
                        onClick={() => setDeleteTarget(card)}
                      >
                        Excluir
                      </Button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Drawer de Cadastro / Edição de Cartão */}
      <CardDrawer
        open={cardDrawerOpen}
        onClose={() => {
          setCardDrawerOpen(false);
          setEditingCard(null);
        }}
        contextId={activeContext.id}
        contextCurrencyCode={contextCurrency}
        contextTimezone={activeContext.timezone}
        accounts={activeContextAccounts}
        currencies={currencies}
        editingCard={editingCard}
        onSuccess={() => {
          notifyDataChanged();
          void loadCards();
        }}
        onRequestDelete={(card) => setDeleteTarget(card)}
      />

      {/* Drawer Rápido de Compra no Cartão */}
      <CardPurchaseDrawer
        open={purchaseDrawerOpen}
        onClose={() => setPurchaseDrawerOpen(false)}
        cards={cards}
        categories={activeContextCategories}
        currencies={currencies}
        defaultCardId={purchaseDefaultCardId}
        contextTimezone={activeContext.timezone}
        canManageCards={canManage}
        onSuccess={() => {
          void refreshWorkspace();
          notifyDataChanged();
          void loadCards();
        }}
      />

      {/* Drawer de Pagamento & Rolagem Parcial */}
      <PayInvoiceDrawer
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        card={payTarget?.card ?? null}
        invoice={payTarget?.invoice ?? null}
        accounts={activeContextAccounts}
        contextTimezone={activeContext.timezone}
        onSuccess={() => {
          void refreshWorkspace();
          notifyDataChanged();
          void loadCards();
        }}
      />

      {/* Modal de Confirmação de Cancelamento (PD-05 sem bloqueio de saldo) */}
      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title={`Cancelar cartão "${cancelTarget?.name}"?`}
        subtitle="Preservação de histórico e faturas em aberto"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelTarget(null)}>
              Voltar
            </Button>
            <Button
              variant="danger"
              loading={Boolean(cancelTarget && statusBusyId === cancelTarget.id)}
              onClick={() => void handleConfirmCancelCard()}
            >
              Confirmar Cancelamento
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-[var(--text-secondary)] leading-5">
          Este cartão deixará de aceitar novas compras, mas todas as faturas e
          parcelas futuras continuarão disponíveis para acompanhamento e
          pagamento até quitação total.
        </p>
      </Modal>

      {/* Exclusão definitiva de cartão sem vínculos */}
      <SafeDeleteConfirmModal
        open={Boolean(deleteTarget)}
        entityLabel="cartão de crédito"
        itemName={deleteTarget?.name ?? ""}
        itemSummary={
          deleteTarget
            ? `Limite de ${formatMinor(deleteTarget.creditLimitMinor, deleteTarget.currencyCode)}`
            : undefined
        }
        blockedReason={
          deleteTarget &&
          (deleteTarget.usedLimitMinor !== 0 ||
            (deleteTarget.currentInvoiceSummary &&
              (deleteTarget.currentInvoiceSummary.totalAmountMinor > 0 ||
                deleteTarget.currentInvoiceSummary.paidAmountMinor > 0 ||
                deleteTarget.currentInvoiceSummary.status !== "OPEN")))
            ? "Este cartão já possui compras ou faturas movimentadas vinculadas."
            : null
        }
        alternatives={
          deleteTarget
            ? [
                ...(deleteTarget.status === "ACTIVE"
                  ? [
                      {
                        label: "Bloquear cartão",
                        variant: "secondary" as const,
                        onClick: () => {
                          const target = deleteTarget;
                          setDeleteTarget(null);
                          void handleToggleBlock(target);
                        },
                      },
                    ]
                  : []),
                ...(deleteTarget.status !== "CANCELLED"
                  ? [
                      {
                        label: "Cancelar cartão",
                        variant: "secondary" as const,
                        onClick: () => {
                          const target = deleteTarget;
                          setDeleteTarget(null);
                          setCancelTarget(target);
                        },
                      },
                    ]
                  : []),
              ]
            : []
        }
        onClose={() => setDeleteTarget(null)}
        onConfirmDelete={async () => {
          if (!deleteTarget) return;
          const deletedName = deleteTarget.name;
          await cardsApi.deleteCard(deleteTarget.id);
          pushToast({
            tone: "success",
            title: "Cartão excluído",
            message: `O cartão "${deletedName}" foi excluído definitivamente.`,
          });
          setDeleteTarget(null);
          void refreshWorkspace();
          notifyDataChanged();
          void loadCards();
        }}
      />
    </div>
  );
}

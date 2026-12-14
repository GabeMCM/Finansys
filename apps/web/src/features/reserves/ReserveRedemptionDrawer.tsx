import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownLeft, ReceiptText, ShieldCheck } from "lucide-react";
import type {
  CategoryDto,
  FinancialAccountDto,
  FinancialEntryDto,
  ReserveDto,
} from "@finance/contracts";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { ledgerApi, reservesApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  formatCivilDateBR,
  formatMinor,
  normalizeRateInput,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import { EntryStatusBadge, NeutralDreBadge } from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import {
  CategorySubcategorySelector,
  useMergedInlineCategories,
} from "@/shared/ui/CategorySubcategorySelector.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { Drawer } from "@/shared/ui/Drawer.tsx";
import { HelpTip } from "@/shared/ui/HelpTip.tsx";
import { PaymentMethodSelector } from "@/shared/ui/PaymentMethodSelector.tsx";

export interface ReserveRedemptionDrawerProps {
  reserve: ReserveDto | null;
  initialTab?: "FREE" | "EXPENSE";
  prefilledEntry?: FinancialEntryDto | null;
  accounts: FinancialAccountDto[];
  categories: CategoryDto[];
  contextTimezone?: string;
  onClose: () => void;
  onSuccess: () => void;
}

export function ReserveRedemptionDrawer({
  reserve,
  initialTab = "FREE",
  prefilledEntry = null,
  accounts,
  categories,
  contextTimezone,
  onClose,
  onSuccess,
}: ReserveRedemptionDrawerProps) {
  const { pushToast } = useToast();
  const today = todayCivilDate(contextTimezone);

  const activeAccounts = useMemo(
    () => accounts.filter((a) => a.status === "ACTIVE"),
    [accounts],
  );
  const {
    categories: mergedCategories,
    registerCreatedCategory: registerCreatedReserveCategory,
  } = useMergedInlineCategories(categories);

  const expenseCategories = useMemo(
    () =>
      mergedCategories.filter(
        (c) => c.isActive && c.nature === "EXPENSE" && !c.parentId,
      ),
    [mergedCategories],
  );

  const [tab, setTab] = useState<"FREE" | "EXPENSE">(initialTab);

  // Aba 1: Devolver ao Saldo Livre
  const [freeAmountMinor, setFreeAmountMinor] = useState<number | null>(null);
  const [freeDate, setFreeDate] = useState(today);
  const [freeNotes, setFreeNotes] = useState("");
  const [doTransferBack, setDoTransferBack] = useState(false);
  const [transferSourceId, setTransferSourceId] = useState("");
  const [transferSourcePaymentMethodId, setTransferSourcePaymentMethodId] =
    useState("");
  const [transferTargetId, setTransferTargetId] = useState("");
  const [
    transferDestinationPaymentMethodId,
    setTransferDestinationPaymentMethodId,
  ] = useState("");
  const [transferRateInput, setTransferRateInput] = useState("");
  const [needTransferRate, setNeedTransferRate] = useState(false);

  // Aba 2: Utilizar em Despesa Real
  const [expenseSourceMode, setExpenseSourceMode] = useState<
    "EXISTING" | "NEW"
  >("EXISTING");
  const [openExpenses, setOpenExpenses] = useState<FinancialEntryDto[]>([]);
  const [loadingEntries, setLoadingEntries] = useState(false);
  const [selectedEntryId, setSelectedEntryId] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newCategoryId, setNewCategoryId] = useState("");
  const [newSubcategoryId, setNewSubcategoryId] = useState("");
  const [newCompetenceDate, setNewCompetenceDate] = useState(today);
  const [newDueDate, setNewDueDate] = useState(today);
  const [useMixedPayment, setUseMixedPayment] = useState(false);
  const [reserveUseMinor, setReserveUseMinor] = useState<number | null>(null);
  const [totalSettlementMinor, setTotalSettlementMinor] = useState<
    number | null
  >(null);
  const [paymentAccountId, setPaymentAccountId] = useState("");
  const [expensePaymentMethodId, setExpensePaymentMethodId] = useState("");
  const [settlementDate, setSettlementDate] = useState(today);
  const [settlementMode, setSettlementMode] = useState<"FINAL" | "PARTIAL">(
    "FINAL",
  );
  const [expenseNotes, setExpenseNotes] = useState("");
  const [exchangeRateOverride, setExchangeRateOverride] = useState("");
  const [needExpenseRate, setNeedExpenseRate] = useState(false);
  const [closedCycleReason, setClosedCycleReason] = useState("");
  const [needClosedReason, setNeedClosedReason] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const lastInitKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!reserve) {
      lastInitKeyRef.current = null;
      return;
    }
    const initKey = `${reserve.id}:${prefilledEntry?.id ?? ""}:${initialTab}`;
    if (lastInitKeyRef.current === initKey) return;
    lastInitKeyRef.current = initKey;

    setTab(prefilledEntry ? "EXPENSE" : initialTab);
    setErrorMsg(null);
    setNeedTransferRate(false);
    setNeedExpenseRate(false);
    setNeedClosedReason(false);
    setClosedCycleReason("");

    // Reset aba FREE
    setFreeAmountMinor(reserve.accumulatedBalanceMinor || null);
    setFreeDate(today);
    setFreeNotes("");
    setDoTransferBack(false);
    const defaultSrc = reserve.linkedAccountId ?? activeAccounts[0]?.id ?? "";
    const defaultDst =
      activeAccounts.find((a) => a.id !== defaultSrc)?.id ?? "";
    setTransferSourceId(defaultSrc);
    setTransferSourcePaymentMethodId("");
    setTransferTargetId(defaultDst);
    setTransferDestinationPaymentMethodId("");
    setTransferRateInput("");

    // Reset aba EXPENSE
    setExpenseSourceMode("EXISTING");
    setSelectedEntryId(prefilledEntry?.id ?? "");
    setNewDesc("");
    setNewCategoryId(expenseCategories[0]?.id ?? "");
    setNewSubcategoryId("");
    setNewCompetenceDate(today);
    setNewDueDate(today);
    setSettlementDate(today);
    setSettlementMode("FINAL");
    setExpenseNotes("");
    setExchangeRateOverride("");
    const defaultPayAcc = reserve.linkedAccountId ??
      activeAccounts.find((a) =>
        a.isLiquid && a.currencyCode === reserve.currencyCode
      )?.id ??
      activeAccounts[0]?.id ??
      "";
    setPaymentAccountId(defaultPayAcc);
    setExpensePaymentMethodId("");

    if (prefilledEntry) {
      const rem = prefilledEntry.remainingAmountMinor;
      const fromRes = Math.min(reserve.accumulatedBalanceMinor, rem);
      setReserveUseMinor(fromRes || null);
      if (rem > fromRes) {
        setUseMixedPayment(true);
        setTotalSettlementMinor(rem);
      } else {
        setUseMixedPayment(false);
        setTotalSettlementMinor(fromRes || null);
      }
    } else {
      setUseMixedPayment(false);
      setReserveUseMinor(reserve.accumulatedBalanceMinor || null);
      setTotalSettlementMinor(reserve.accumulatedBalanceMinor || null);
    }

    // Carregar despesas abertas do contexto
    setLoadingEntries(true);
    ledgerApi
      .listEntries(reserve.contextId, {
        entryKind: "EXPENSE",
        page: 1,
        pageSize: 50,
      })
      .then((res) => {
        const list = res.data.filter(
          (e) =>
            e.effectiveStatus === "PLANNED" ||
            e.effectiveStatus === "PENDING" ||
            e.effectiveStatus === "PARTIALLY_SETTLED" ||
            e.effectiveStatus === "OVERDUE",
        );
        if (prefilledEntry && !list.some((x) => x.id === prefilledEntry.id)) {
          list.unshift(prefilledEntry);
        }
        setOpenExpenses(list);
        const eligibleCount = list.filter(
          (e) => e.currencyCode === reserve.currencyCode,
        ).length;
        if (!prefilledEntry && eligibleCount === 0) {
          setExpenseSourceMode("NEW");
        }
      })
      .catch(() => {
        setOpenExpenses(prefilledEntry ? [prefilledEntry] : []);
      })
      .finally(() => setLoadingEntries(false));
  }, [
    reserve,
    initialTab,
    prefilledEntry,
    today,
    activeAccounts,
    expenseCategories,
  ]);

  const eligibleExpenses = useMemo(
    () =>
      reserve
        ? openExpenses.filter((e) => e.currencyCode === reserve.currencyCode)
        : [],
    [openExpenses, reserve],
  );

  const selectedEntry = useMemo(
    () => eligibleExpenses.find((e) => e.id === selectedEntryId) ?? null,
    [eligibleExpenses, selectedEntryId],
  );

  useEffect(() => {
    if (!reserve || !selectedEntry || expenseSourceMode !== "EXISTING") return;
    if (prefilledEntry?.id === selectedEntry.id) return;
    const rem = selectedEntry.remainingAmountMinor;
    const capped = Math.min(reserve.accumulatedBalanceMinor, rem);
    setReserveUseMinor(capped || null);
    if (rem > capped && capped > 0) {
      setUseMixedPayment(true);
      setTotalSettlementMinor(rem);
    } else {
      setUseMixedPayment(false);
      setTotalSettlementMinor(capped || null);
    }
  }, [reserve, selectedEntry, expenseSourceMode, prefilledEntry]);

  if (!reserve) return null;

  const transferSrcAcc = activeAccounts.find((a) => a.id === transferSourceId);
  const transferDstAcc = activeAccounts.find((a) => a.id === transferTargetId);
  const crossCurrencyTransfer = doTransferBack &&
    transferSrcAcc &&
    transferDstAcc &&
    transferSrcAcc.currencyCode !== transferDstAcc.currencyCode;

  const paymentAcc = activeAccounts.find((a) => a.id === paymentAccountId);
  const targetExpenseCurrency = expenseSourceMode === "EXISTING" && selectedEntry
    ? selectedEntry.currencyCode
    : reserve.currencyCode;
  const crossCurrencyExpense = Boolean(
    paymentAcc && paymentAcc.currencyCode !== targetExpenseCurrency,
  );

  const effectiveReserveUse = reserveUseMinor ?? 0;
  const effectiveTotalSettlement = useMixedPayment
    ? (totalSettlementMinor ?? effectiveReserveUse)
    : effectiveReserveUse;
  const additionalFreeImpact = Math.max(
    0,
    effectiveTotalSettlement - effectiveReserveUse,
  );

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!reserve) return;
    setErrorMsg(null);

    if (tab === "FREE") {
      if (!freeAmountMinor || freeAmountMinor <= 0) {
        setErrorMsg("Informe o valor a devolver ao Saldo Livre.");
        return;
      }
      if (freeAmountMinor > reserve.accumulatedBalanceMinor) {
        setErrorMsg(
          "O valor informado excede o saldo acumulado disponível nesta reserva.",
        );
        return;
      }
      let optionalTransfer;
      if (doTransferBack) {
        if (!transferSourceId || !transferTargetId) {
          setErrorMsg(
            "Selecione as contas de origem e destino para a transferência.",
          );
          return;
        }
        if (transferSourceId === transferTargetId) {
          setErrorMsg(
            "As contas de origem e destino devem ser diferentes.",
          );
          return;
        }
        let normalizedRate: string | undefined;
        if (transferRateInput.trim()) {
          const parsed = normalizeRateInput(transferRateInput);
          if (!parsed) {
            setErrorMsg("Informe uma taxa cambial válida maior que zero.");
            return;
          }
          normalizedRate = parsed;
        }
        optionalTransfer = {
          sourceAccountId: transferSourceId,
          targetAccountId: transferTargetId,
          sourcePaymentMethodId: transferSourcePaymentMethodId || null,
          destinationPaymentMethodId:
            transferDestinationPaymentMethodId || null,
          exchangeRate: normalizedRate,
          isCustomRate: Boolean(normalizedRate),
        };
      }

      setSubmitting(true);
      try {
        await reservesApi.redeemToFree(reserve.id, {
          amountMinor: freeAmountMinor,
          movementDate: freeDate,
          notes: freeNotes.trim() || null,
          optionalTransfer,
        });
        pushToast({
          tone: "success",
          message: `${
            formatMinor(freeAmountMinor, reserve.currencyCode)
          } devolvido ao Saldo Livre.`,
        });
        onSuccess();
        onClose();
      } catch (err) {
        const parsed = humanizeUnknownError(err);
        if (parsed.message.includes("cotação automática")) {
          setNeedTransferRate(true);
        }
        setErrorMsg(parsed.message);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Aba EXPENSE: Utilizar em despesa real
    if (!reserveUseMinor || reserveUseMinor <= 0) {
      setErrorMsg("Informe quanto deseja utilizar do saldo desta reserva.");
      return;
    }
    if (reserveUseMinor > reserve.accumulatedBalanceMinor) {
      setErrorMsg(
        "O valor selecionado supera o saldo disponível na reserva.",
      );
      return;
    }
    if (useMixedPayment && effectiveTotalSettlement < reserveUseMinor) {
      setErrorMsg(
        "No pagamento misto, o total pago na conta deve ser maior ou igual ao valor retirado da reserva.",
      );
      return;
    }
    if (!paymentAccountId) {
      setErrorMsg("Selecione a conta bancária usada no pagamento.");
      return;
    }
    if (expenseSourceMode === "EXISTING" && !selectedEntryId) {
      setErrorMsg("Selecione uma despesa em aberto ou cadastre uma nova.");
      return;
    }
    if (expenseSourceMode === "NEW") {
      if (!newDesc.trim()) {
        setErrorMsg("Informe a descrição da nova despesa.");
        return;
      }
      if (!newCategoryId) {
        setErrorMsg("Selecione a categoria da nova despesa.");
        return;
      }
    }

    let normalizedFx: string | undefined;
    if (exchangeRateOverride.trim()) {
      const parsed = normalizeRateInput(exchangeRateOverride);
      if (!parsed) {
        setErrorMsg("Informe uma taxa cambial válida maior que zero.");
        return;
      }
      normalizedFx = parsed;
    }

    setSubmitting(true);
    try {
      await reservesApi.utilizeForExpense(reserve.id, {
        reserveAmountMinor: reserveUseMinor,
        totalSettlementAmountMinor: useMixedPayment
          ? effectiveTotalSettlement
          : reserveUseMinor,
        paymentAccountId,
        paymentMethodId: expensePaymentMethodId || null,
        settlementDate,
        mode: settlementMode,
        exchangeRateOverride: normalizedFx,
        notes: expenseNotes.trim() || null,
        existingEntryId: expenseSourceMode === "EXISTING"
          ? selectedEntryId
          : undefined,
        newExpense: expenseSourceMode === "NEW"
          ? {
            description: newDesc.trim(),
            categoryId: newCategoryId,
            subcategoryId: newSubcategoryId || null,
            competenceDate: newCompetenceDate,
            dueDate: newDueDate,
            notes: expenseNotes.trim() || null,
            closedCycleOverrideReason: closedCycleReason.trim() || undefined,
          }
          : undefined,
      });

      pushToast({
        tone: "success",
        message: `Despesa paga utilizando ${
          formatMinor(reserveUseMinor, reserve.currencyCode)
        } da reserva "${reserve.name}".`,
      });
      onSuccess();
      onClose();
    } catch (err) {
      const parsed = humanizeUnknownError(err);
      if (parsed.message.includes("cotação automática")) {
        setNeedExpenseRate(true);
      }
      if (parsed.message.includes("ciclo anual fechado")) {
        setNeedClosedReason(true);
      }
      setErrorMsg(parsed.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Drawer
      open={Boolean(reserve)}
      onClose={onClose}
      title="Resgatar ou utilizar reserva"
      subtitle={
        <span className="inline-flex items-center gap-1.5 flex-wrap">
          <strong className="text-[var(--text-primary)]">{reserve.name}</strong>
          <span>·</span>
          <span className="font-mono-ledger tabular-nums">
            Disponível:{" "}
            {formatMinor(reserve.accumulatedBalanceMinor, reserve.currencyCode)}
          </span>
        </span>
      }
      widthClass="sm:max-w-[520px]"
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button
            type="submit"
            form="reserve-redeem-form"
            variant="primary"
            loading={submitting}
          >
            {tab === "FREE"
              ? "Devolver ao Saldo Livre"
              : "Confirmar pagamento com reserva"}
          </Button>
        </div>
      }
    >
      <form
        id="reserve-redeem-form"
        onSubmit={handleSubmit}
        className="space-y-4"
      >
        {/* Seletor de Operação */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5">
            <span className="text-[12px] font-medium text-[var(--text-secondary)]">
              Como deseja retirar da reserva
            </span>
            <HelpTip topicId="reserveRedemption.purpose" />
          </div>
          <div className="grid grid-cols-2 gap-2 p-1 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)]">
          <button
            type="button"
            onClick={() => {
              setTab("FREE");
              setErrorMsg(null);
            }}
            className={`px-3 py-2 rounded-[var(--radius-xs)] text-[12px] font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              tab === "FREE"
                ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <ArrowDownLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Devolver ao Saldo Livre</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("EXPENSE");
              setErrorMsg(null);
            }}
            className={`px-3 py-2 rounded-[var(--radius-xs)] text-[12px] font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              tab === "EXPENSE"
                ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <ReceiptText className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Utilizar em Despesa Real</span>
          </button>
          </div>
        </div>

        {tab === "FREE" ? (
          <div className="space-y-4">
            <p className="text-[12px] text-[var(--text-secondary)]">
              Libera parte ou todo o saldo desta reserva de volta para seu Saldo
              Livre disponível, sem gerar receita ou despesa no resultado mensal.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="redeem-free-amount"
                    className="text-[12px] font-medium text-[var(--text-secondary)]"
                  >
                    Valor a devolver ({reserve.currencyCode}) *
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setFreeAmountMinor(reserve.accumulatedBalanceMinor)}
                    className="text-[11px] font-medium text-[var(--accent-link)] hover:underline cursor-pointer"
                  >
                    Usar total
                  </button>
                </div>
                <CurrencyInput
                  id="redeem-free-amount"
                  currencyCode={reserve.currencyCode}
                  valueMinor={freeAmountMinor}
                  onChangeMinor={setFreeAmountMinor}
                />
              </div>

              <div>
                <label
                  htmlFor="redeem-free-date"
                  className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                >
                  Data da movimentação
                </label>
                <input
                  id="redeem-free-date"
                  type="date"
                  value={freeDate}
                  onChange={(e) => setFreeDate(e.target.value)}
                  className="ledger-input w-full font-mono-ledger"
                />
              </div>
            </div>

            {activeAccounts.length >= 2 && (
              <div className="border border-[var(--border-hairline)] rounded-[var(--radius-sm)] p-3 space-y-3">
                <label className="flex items-center gap-2 text-[12px] font-medium text-[var(--text-primary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={doTransferBack}
                    onChange={(e) => setDoTransferBack(e.target.checked)}
                    className="accent-[var(--accent-primary)]"
                  />
                  <span>
                    Também realizar transferência bancária entre contas do perfil
                  </span>
                </label>

                {doTransferBack && (
                  <div className="space-y-2.5 pt-2 border-t border-[var(--border-hairline)]">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label
                          htmlFor="redeem-src"
                          className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                        >
                          Conta de origem
                        </label>
                        <select
                          id="redeem-src"
                          value={transferSourceId}
                          onChange={(e) => setTransferSourceId(e.target.value)}
                          className="ledger-input w-full"
                        >
                          {activeAccounts.map((acc) => (
                            <option key={acc.id} value={acc.id}>
                              {acc.name} ({acc.currencyCode})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor="redeem-dst"
                          className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                        >
                          Conta de destino
                        </label>
                        <select
                          id="redeem-dst"
                          value={transferTargetId}
                          onChange={(e) => setTransferTargetId(e.target.value)}
                          className="ledger-input w-full"
                        >
                          {activeAccounts
                            .filter((a) => a.id !== transferSourceId)
                            .map((acc) => (
                              <option key={acc.id} value={acc.id}>
                                {acc.name} ({acc.currencyCode})
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>

                    {(transferSourceId || transferTargetId) && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {transferSourceId && (
                          <PaymentMethodSelector
                            contextId={reserve.contextId}
                            accountId={transferSourceId}
                            accountName={
                              activeAccounts.find(
                                (a) => a.id === transferSourceId,
                              )?.name
                            }
                            value={transferSourcePaymentMethodId}
                            onChange={setTransferSourcePaymentMethodId}
                            label="Forma na origem (opcional)"
                            allowEmptyOption
                            emptyOptionLabel="Não informar"
                            helpId="transfer.paymentMethods"
                            selectId="redeem-src-pm"
                            compact
                          />
                        )}
                        {transferTargetId && (
                          <PaymentMethodSelector
                            contextId={reserve.contextId}
                            accountId={transferTargetId}
                            accountName={
                              activeAccounts.find(
                                (a) => a.id === transferTargetId,
                              )?.name
                            }
                            value={transferDestinationPaymentMethodId}
                            onChange={setTransferDestinationPaymentMethodId}
                            label="Forma no destino (opcional)"
                            allowEmptyOption
                            emptyOptionLabel="Não informar"
                            helpId="transfer.paymentMethods"
                            selectId="redeem-dst-pm"
                            compact
                          />
                        )}
                      </div>
                    )}

                    {(crossCurrencyTransfer || needTransferRate) && (
                      <div>
                        <label
                          htmlFor="redeem-fx"
                          className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                        >
                          Taxa cambial manual (opcional)
                        </label>
                        <input
                          id="redeem-fx"
                          type="text"
                          value={transferRateInput}
                          onChange={(e) =>
                            setTransferRateInput(e.target.value)}
                          placeholder="Ex.: 5,45"
                          className="ledger-input w-full font-mono-ledger"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div>
              <label
                htmlFor="redeem-free-notes"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                Motivo / observação (opcional)
              </label>
              <input
                id="redeem-free-notes"
                type="text"
                value={freeNotes}
                onChange={(e) => setFreeNotes(e.target.value)}
                placeholder="Ex.: Realocação de saldo para despesa corrente"
                className="ledger-input w-full"
              />
            </div>

            <div className="p-3 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]/50 space-y-1 text-[12px]">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[var(--text-primary)]">
                  Resumo contábil
                </span>
                <NeutralDreBadge />
              </div>
              <div className="flex items-center justify-between text-[var(--text-secondary)]">
                <span>Saldo restante da reserva:</span>
                <span className="font-semibold tabular-nums">
                  {formatMinor(
                    Math.max(
                      0,
                      reserve.accumulatedBalanceMinor - (freeAmountMinor ?? 0),
                    ),
                    reserve.currencyCode,
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between text-[var(--text-secondary)]">
                <span>Incremento no Saldo Livre:</span>
                <span className="font-semibold tabular-nums text-[var(--semantic-income)]">
                  +{formatMinor(freeAmountMinor ?? 0, reserve.currencyCode)}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Submodo Despesa Existente vs Nova Despesa */}
            {!prefilledEntry && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setExpenseSourceMode("EXISTING")}
                  className={`px-2.5 py-2 rounded-[var(--radius-xs)] border text-[12px] font-medium cursor-pointer ${
                    expenseSourceMode === "EXISTING"
                      ? "bg-[var(--bg-surface-subtle)] border-[var(--accent-primary)] text-[var(--text-primary)]"
                      : "border-[var(--border-hairline)] text-[var(--text-secondary)]"
                  }`}
                >
                  Quitar despesa em aberto
                </button>
                <button
                  type="button"
                  onClick={() => setExpenseSourceMode("NEW")}
                  className={`px-2.5 py-2 rounded-[var(--radius-xs)] border text-[12px] font-medium cursor-pointer ${
                    expenseSourceMode === "NEW"
                      ? "bg-[var(--bg-surface-subtle)] border-[var(--accent-primary)] text-[var(--text-primary)]"
                      : "border-[var(--border-hairline)] text-[var(--text-secondary)]"
                  }`}
                >
                  Criar e pagar nova despesa
                </button>
              </div>
            )}

            {expenseSourceMode === "EXISTING" ? (
              <div className="space-y-2">
                <label
                  htmlFor="utilize-entry"
                  className="block text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  Despesa em aberto a quitar *
                </label>
                {loadingEntries ? (
                  <p className="text-[12px] text-[var(--text-muted)]">
                    Carregando despesas em aberto...
                  </p>
                ) : eligibleExpenses.length === 0 ? (
                  <div className="p-3 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] text-[12px] text-[var(--text-secondary)] flex items-center justify-between gap-2">
                    <span>
                      Nenhuma despesa pendente encontrada em{" "}
                      {reserve.currencyCode}.
                    </span>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setExpenseSourceMode("NEW")}
                    >
                      Criar nova despesa
                    </Button>
                  </div>
                ) : (
                  <>
                    <select
                      id="utilize-entry"
                      value={selectedEntryId}
                      disabled={Boolean(prefilledEntry)}
                      onChange={(e) => setSelectedEntryId(e.target.value)}
                      className="ledger-input w-full"
                    >
                      <option value="">Selecione a despesa...</option>
                      {eligibleExpenses.map((entry) => (
                        <option key={entry.id} value={entry.id}>
                          {entry.description} —{" "}
                          {formatMinor(
                            entry.remainingAmountMinor,
                            entry.currencyCode,
                          )}{" "}
                          (Venc. {formatCivilDateBR(entry.dueDate)})
                        </option>
                      ))}
                    </select>
                    {selectedEntry && (
                      <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                        <EntryStatusBadge
                          status={selectedEntry.effectiveStatus}
                        />
                        <span className="tabular-nums">
                          Em aberto:{" "}
                          <strong>
                            {formatMinor(
                              selectedEntry.remainingAmountMinor,
                              selectedEntry.currencyCode,
                            )}
                          </strong>
                        </span>
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : (
              <div className="space-y-3 border border-[var(--border-hairline)] rounded-[var(--radius-sm)] p-3 bg-[var(--bg-surface-subtle)]/30">
                <div>
                  <label
                    htmlFor="utilize-new-desc"
                    className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                  >
                    Descrição da despesa *
                  </label>
                  <input
                    id="utilize-new-desc"
                    type="text"
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    placeholder="Ex.: Renovação do Seguro Auto"
                    className="ledger-input w-full"
                  />
                </div>

                <CategorySubcategorySelector
                  contextId={reserve.contextId}
                  nature="EXPENSE"
                  categories={mergedCategories}
                  categoryId={newCategoryId}
                  subcategoryId={newSubcategoryId}
                  onChangeCategoryId={(nextId) => {
                    setNewCategoryId(nextId);
                    setNewSubcategoryId("");
                  }}
                  onChangeSubcategoryId={setNewSubcategoryId}
                  onCategoryCreated={registerCreatedReserveCategory}
                  categorySelectId="utilize-new-cat"
                  subcategorySelectId="utilize-new-sub"
                  categoryLabel="Categoria de despesa"
                  subcategoryLabel="Subcategoria (opcional)"
                  emptyCategoryOptionLabel="Selecione..."
                  emptySubcategoryOptionLabel="Nenhuma"
                />

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="utilize-comp-date"
                      className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                    >
                      Mês de referência
                    </label>
                    <input
                      id="utilize-comp-date"
                      type="date"
                      value={newCompetenceDate}
                      onChange={(e) => setNewCompetenceDate(e.target.value)}
                      className="ledger-input w-full font-mono-ledger"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="utilize-due-date"
                      className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                    >
                      Vencimento
                    </label>
                    <input
                      id="utilize-due-date"
                      type="date"
                      value={newDueDate}
                      onChange={(e) => setNewDueDate(e.target.value)}
                      className="ledger-input w-full font-mono-ledger"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Conta pagadora e data da liquidação */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="utilize-pay-acc"
                  className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                >
                  Conta bancária pagadora *
                </label>
                <select
                  id="utilize-pay-acc"
                  value={paymentAccountId}
                  onChange={(e) => setPaymentAccountId(e.target.value)}
                  className="ledger-input w-full"
                >
                  <option value="">Selecione...</option>
                  {activeAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} (
                      {formatMinor(
                        acc.derivedCurrentBalanceMinor,
                        acc.currencyCode,
                      )}
                      )
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="utilize-settle-date"
                  className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                >
                  Data do pagamento
                </label>
                <input
                  id="utilize-settle-date"
                  type="date"
                  value={settlementDate}
                  onChange={(e) => setSettlementDate(e.target.value)}
                  className="ledger-input w-full font-mono-ledger"
                />
              </div>
            </div>

            {paymentAccountId && (
              <PaymentMethodSelector
                contextId={reserve.contextId}
                accountId={paymentAccountId}
                accountName={
                  activeAccounts.find((a) => a.id === paymentAccountId)?.name
                }
                value={expensePaymentMethodId}
                onChange={setExpensePaymentMethodId}
                label="Forma de pagamento"
                allowEmptyOption
                emptyOptionLabel="Não informar"
                autoSelectDefault
                helpId="entry.paymentMethod"
                selectId="utilize-payment-method"
              />
            )}

            {/* Valores + Pagamento Misto */}
            <div className="space-y-3 border border-[var(--border-hairline)] rounded-[var(--radius-sm)] p-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <CurrencyInput
                  id="utilize-res-amount"
                  label={`Valor abatido da reserva (${reserve.currencyCode}) *`}
                  currencyCode={reserve.currencyCode}
                  valueMinor={reserveUseMinor}
                  onChangeMinor={(val) => {
                    setReserveUseMinor(val);
                    if (!useMixedPayment) {
                      setTotalSettlementMinor(val);
                    }
                  }}
                />
                <div>
                  <label
                    htmlFor="utilize-mode"
                    className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                  >
                    Tipo de baixa
                  </label>
                  <select
                    id="utilize-mode"
                    value={settlementMode}
                    onChange={(e) =>
                      setSettlementMode(e.target.value as "FINAL" | "PARTIAL")}
                    className="ledger-input w-full"
                  >
                    <option value="FINAL">Quitação total</option>
                    <option value="PARTIAL">
                      Pagar só uma parte (manter saldo restante)
                    </option>
                  </select>
                </div>
              </div>

              <div className="flex items-start gap-1.5 pt-1">
                <label className="flex items-start gap-2 text-[12px] text-[var(--text-primary)] cursor-pointer flex-1">
                  <input
                    type="checkbox"
                    checked={useMixedPayment}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setUseMixedPayment(checked);
                      if (!checked) {
                        setTotalSettlementMinor(reserveUseMinor);
                      } else if (
                        selectedEntry &&
                        selectedEntry.remainingAmountMinor >
                          (reserveUseMinor ?? 0)
                      ) {
                        setTotalSettlementMinor(
                          selectedEntry.remainingAmountMinor,
                        );
                      }
                    }}
                    className="mt-0.5 accent-[var(--accent-primary)]"
                  />
                  <span>
                    Pagamento misto: complementar valor maior usando meu Saldo
                    Livre
                  </span>
                </label>
                <HelpTip topicId="reserveRedemption.mixedPayment" />
              </div>

              {useMixedPayment && (
                <CurrencyInput
                  id="utilize-total-amount"
                  label={`Valor total pago na conta (${targetExpenseCurrency}) *`}
                  currencyCode={targetExpenseCurrency}
                  valueMinor={totalSettlementMinor}
                  onChangeMinor={setTotalSettlementMinor}
                  hint={`Diferença de ${
                    formatMinor(additionalFreeImpact, targetExpenseCurrency)
                  } sairá do Saldo Livre.`}
                />
              )}
            </div>

            {(crossCurrencyExpense || needExpenseRate) && (
              <div>
                <label
                  htmlFor="utilize-fx"
                  className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                >
                  Taxa cambial de conversão (opcional)
                </label>
                <input
                  id="utilize-fx"
                  type="text"
                  value={exchangeRateOverride}
                  onChange={(e) => setExchangeRateOverride(e.target.value)}
                  placeholder="Ex.: 5,45"
                  className="ledger-input w-full font-mono-ledger"
                />
              </div>
            )}

            {needClosedReason && (
              <div>
                <label
                  htmlFor="utilize-closed-reason"
                  className="block text-[12px] font-medium text-[var(--semantic-warning)] mb-1"
                >
                  Justificativa excepcional (ciclo anual fechado) *
                </label>
                <input
                  id="utilize-closed-reason"
                  type="text"
                  value={closedCycleReason}
                  onChange={(e) => setClosedCycleReason(e.target.value)}
                  placeholder="Informe o motivo da intervenção (mínimo 5 caracteres)"
                  className="ledger-input w-full"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="utilize-notes"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                Observação (opcional)
              </label>
              <input
                id="utilize-notes"
                type="text"
                value={expenseNotes}
                onChange={(e) => setExpenseNotes(e.target.value)}
                placeholder="Ex.: Quitação utilizando reserva programada"
                className="ledger-input w-full"
              />
            </div>

            {/* Confirmação Explícita Anti-Dupla Contagem */}
            <div className="p-3 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]/50 space-y-1.5 text-[12px]">
              <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                <ShieldCheck
                  className="w-4 h-4 text-[var(--semantic-income)]"
                  aria-hidden="true"
                />
                <span>Execução atômica sem dupla redução do Saldo Livre</span>
              </div>
              <div className="flex items-center justify-between text-[var(--text-secondary)]">
                <span>Débito bancário real na conta:</span>
                <span className="font-mono-ledger tabular-nums">
                  −{formatMinor(
                    effectiveTotalSettlement,
                    targetExpenseCurrency,
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between text-[var(--text-secondary)]">
                <span>Abatimento automático desta reserva:</span>
                <span className="font-mono-ledger tabular-nums text-[var(--flow-neutral)]">
                  −{formatMinor(effectiveReserveUse, reserve.currencyCode)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[var(--text-secondary)] pt-1 border-t border-[var(--border-hairline)]">
                <span>Impacto líquido no Saldo Livre:</span>
                <span className="font-semibold font-mono-ledger tabular-nums text-[var(--text-primary)]">
                  {additionalFreeImpact === 0
                    ? `${formatMinor(0, reserve.currencyCode)} (preservado)`
                    : `−${
                      formatMinor(additionalFreeImpact, targetExpenseCurrency)
                    } (complemento)`}
                </span>
              </div>
            </div>
          </div>
        )}

        {errorMsg && (
          <p
            role="alert"
            className="text-[12px] text-[var(--semantic-expense)] bg-[var(--semantic-expense-bg)] border border-[var(--semantic-expense-border)] rounded-[var(--radius-sm)] px-3 py-2"
          >
            {errorMsg}
          </p>
        )}
      </form>
    </Drawer>
  );
}

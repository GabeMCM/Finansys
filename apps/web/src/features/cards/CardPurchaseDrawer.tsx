import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CalendarCheck2,
  Globe,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import { CurrencyRegistry } from "@finance/money";
import type {
  CategoryDto,
  CreateCardPurchaseResponse,
  CreditCardDto,
  CreditCardPurchaseDto,
  CurrencyDto,
  ResolveTargetInvoiceResponse,
} from "@finance/contracts";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { cardsApi, currencyApi } from "@/shared/api/services.ts";
import {
  humanizeUnknownError,
  humanizeWarningText,
} from "@/shared/errors/humanizeError.ts";
import {
  convertMinorDeterministic,
  formatCivilDateBR,
  formatMinor,
  formatRateBR,
  normalizeRateInput,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import { Button } from "@/shared/ui/Button.tsx";
import {
  CategorySubcategorySelector,
  useMergedInlineCategories,
} from "@/shared/ui/CategorySubcategorySelector.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { Drawer } from "@/shared/ui/Drawer.tsx";
import { HelpTip, LabelWithHelp } from "@/shared/ui/HelpTip.tsx";
import {
  computeInstallmentsPreview,
  formatInvoiceMonthLabel,
  humanizeInvoiceStatus,
} from "./cardLabels.tsx";

const FALLBACK_CURRENCIES = CurrencyRegistry.list(true);
const QUICK_INSTALLMENT_PRESETS = [1, 2, 3, 6, 10, 12] as const;

function fxSourceLabel(source: string): string {
  switch (source) {
    case "BCB_PTAX":
      return "PTAX/BCB";
    case "FRANKFURTER":
      return "Frankfurter";
    default:
      return "Manual";
  }
}

export interface CardPurchaseDrawerProps {
  open: boolean;
  onClose: () => void;
  cards: CreditCardDto[];
  categories: CategoryDto[];
  currencies: CurrencyDto[];
  defaultCardId?: string;
  defaultTargetInvoiceId?: string;
  defaultPurchaseDate?: string;
  contextTimezone?: string;
  canManageCards: boolean;
  editingPurchase?: CreditCardPurchaseDto | null;
  onSuccess: (res: CreateCardPurchaseResponse) => void;
}

export function CardPurchaseDrawer({
  open,
  onClose,
  cards,
  categories,
  currencies,
  defaultCardId,
  defaultTargetInvoiceId,
  defaultPurchaseDate,
  contextTimezone,
  canManageCards,
  editingPurchase = null,
  onSuccess,
}: CardPurchaseDrawerProps) {
  const { pushToast } = useToast();
  const isEditing = Boolean(editingPurchase);
  const today = todayCivilDate(contextTimezone);

  const activeCards = useMemo(
    () => cards.filter((c) => c.status === "ACTIVE"),
    [cards],
  );
  const selectableCards = activeCards.length > 0 ? activeCards : cards;

  const availableCurrencies = currencies.length > 0
    ? currencies
    : FALLBACK_CURRENCIES;

  const [selectedCardId, setSelectedCardId] = useState("");
  const [description, setDescription] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(today);
  const [isInternational, setIsInternational] = useState(false);
  const [originalCurrencyCode, setOriginalCurrencyCode] = useState("USD");
  const [originalAmountMinor, setOriginalAmountMinor] = useState<number | null>(
    null,
  );

  // FX suggestion & override
  const [fxSuggestion, setFxSuggestion] = useState<{
    rate: string;
    targetAmountMinor: number;
    source: string;
    isFallbackHoliday: boolean;
    effectiveFromDate: string | null;
  } | null>(null);
  const [loadingFx, setLoadingFx] = useState(false);
  const [fxFetchError, setFxFetchError] = useState<string | null>(null);
  const [showFxOverride, setShowFxOverride] = useState(false);
  const [customRateInput, setCustomRateInput] = useState("");
  const [customConvertedMinor, setCustomConvertedMinor] = useState<
    number | null
  >(null);

  // Parcelamento
  const [installmentsCount, setInstallmentsCount] = useState(1);
  const [customInstallmentsOpen, setCustomInstallmentsOpen] = useState(false);
  const [customInstallments, setCustomInstallments] = useState<(number | null)[]>(
    [],
  );

  // Categoria & Fatura Alvo
  const [categoryId, setCategoryId] = useState("");
  const [subcategoryId, setSubcategoryId] = useState("");
  const [notes, setNotes] = useState("");

  const [targetResolution, setTargetResolution] = useState<
    ResolveTargetInvoiceResponse | null
  >(null);
  const [loadingTarget, setLoadingTarget] = useState(false);
  const [selectedTargetInvoiceId, setSelectedTargetInvoiceId] = useState("AUTO");
  const [reopeningInvoice, setReopeningInvoice] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const selectedCard = useMemo(
    () =>
      selectableCards.find((c) => c.id === selectedCardId) ??
      selectableCards[0] ??
      null,
    [selectableCards, selectedCardId],
  );

  const {
    categories: mergedCategories,
    registerCreatedCategory: registerCreatedCardCategory,
  } = useMergedInlineCategories(categories);

  const expenseCategories = useMemo(
    () => mergedCategories.filter((c) => c.isActive && c.nature === "EXPENSE"),
    [mergedCategories],
  );
  const rootCategories = useMemo(
    () => expenseCategories.filter((c) => !c.parentId),
    [expenseCategories],
  );

  const prevOpenRef = useRef(false);

  // Inicialização quando abre
  useEffect(() => {
    const wasOpen = prevOpenRef.current;
    prevOpenRef.current = open;
    if (!open || wasOpen) return;
    if (editingPurchase) {
      setSelectedCardId(editingPurchase.creditCardId);
      setDescription(editingPurchase.description);
      setPurchaseDate(editingPurchase.purchaseDate);
      setIsInternational(editingPurchase.isInternational);
      const fallbackOrigCur =
        editingPurchase.currencyCode === "USD" ? "EUR" : "USD";
      setOriginalCurrencyCode(
        editingPurchase.isInternational
          ? editingPurchase.originalCurrencyCode
          : fallbackOrigCur,
      );
      setOriginalAmountMinor(editingPurchase.originalAmountMinor);
      setFxSuggestion(null);
      setFxFetchError(null);
      setShowFxOverride(false);
      setCustomRateInput(editingPurchase.initialExchangeRate ?? "");
      setCustomConvertedMinor(editingPurchase.totalAmountMinor);
      setInstallmentsCount(editingPurchase.installmentsCount);
      setCustomInstallmentsOpen(false);
      setCustomInstallments([]);
      setCategoryId(editingPurchase.categoryId);
      setSubcategoryId(editingPurchase.subcategoryId ?? "");
      setNotes(editingPurchase.notes ?? "");
      setSelectedTargetInvoiceId(defaultTargetInvoiceId ?? "AUTO");
      setFormError(null);
      setFieldErrors({});
      return;
    }

    const initialCard =
      (defaultCardId
        ? selectableCards.find((c) => c.id === defaultCardId)
        : null) ??
      activeCards[0] ??
      selectableCards[0];

    setSelectedCardId(initialCard?.id ?? "");
    setDescription("");
    setPurchaseDate(defaultPurchaseDate ?? today);
    setIsInternational(false);
    const defaultOrigCur = initialCard?.currencyCode === "USD" ? "EUR" : "USD";
    setOriginalCurrencyCode(defaultOrigCur);
    setOriginalAmountMinor(null);
    setFxSuggestion(null);
    setFxFetchError(null);
    setShowFxOverride(false);
    setCustomRateInput("");
    setCustomConvertedMinor(null);
    setInstallmentsCount(1);
    setCustomInstallmentsOpen(false);
    setCustomInstallments([]);
    setCategoryId(rootCategories[0]?.id ?? "");
    setSubcategoryId("");
    setNotes("");
    setSelectedTargetInvoiceId(defaultTargetInvoiceId ?? "AUTO");
    setFormError(null);
    setFieldErrors({});
  }, [
    open,
    editingPurchase,
    defaultCardId,
    defaultTargetInvoiceId,
    defaultPurchaseDate,
    today,
  ]);

  // Ajusta categoria se lista carregou depois
  useEffect(() => {
    if (!open) return;
    if (!rootCategories.some((c) => c.id === categoryId)) {
      setCategoryId(rootCategories[0]?.id ?? "");
      setSubcategoryId("");
    }
  }, [open, rootCategories, categoryId]);

  // Ajusta moeda estrangeira para nunca ser igual à moeda do cartão quando internacional
  useEffect(() => {
    if (!isInternational || !selectedCard) return;
    if (originalCurrencyCode === selectedCard.currencyCode) {
      const alt = availableCurrencies.find(
        (c) => c.code !== selectedCard.currencyCode,
      )?.code;
      if (alt) setOriginalCurrencyCode(alt);
    }
  }, [isInternational, selectedCard, originalCurrencyCode, availableCurrencies]);

  // Busca sugestão automática de fatura alvo ao mudar cartão ou data da compra (PD-01)
  useEffect(() => {
    if (!open || !selectedCard) {
      setTargetResolution(null);
      return;
    }
    let active = true;
    setLoadingTarget(true);
    void cardsApi
      .resolveTargetInvoice(selectedCard.id, purchaseDate)
      .then((res) => {
        if (!active) return;
        setTargetResolution(res.data);
      })
      .catch(() => {
        if (active) setTargetResolution(null);
      })
      .finally(() => {
        if (active) setLoadingTarget(false);
      });
    return () => {
      active = false;
    };
  }, [open, selectedCard?.id, purchaseDate]);

  // Busca cotação oficial PTAX/Frankfurter para compras internacionais (PD-04)
  useEffect(() => {
    if (
      !open ||
      !isInternational ||
      !selectedCard ||
      !originalAmountMinor ||
      originalAmountMinor <= 0 ||
      originalCurrencyCode === selectedCard.currencyCode
    ) {
      setFxSuggestion(null);
      setFxFetchError(null);
      return;
    }
    let active = true;
    setLoadingFx(true);
    setFxFetchError(null);
    void currencyApi
      .convert({
        amountMinor: originalAmountMinor,
        fromCurrency: originalCurrencyCode,
        toCurrency: selectedCard.currencyCode,
        date: purchaseDate,
      })
      .then((res) => {
        if (!active) return;
        setFxSuggestion({
          rate: res.data.appliedRate,
          targetAmountMinor: res.data.targetAmountMinor,
          source: res.data.source,
          isFallbackHoliday: res.data.isFallbackHoliday,
          effectiveFromDate: res.data.effectiveFromDate,
        });
      })
      .catch((err) => {
        if (!active) return;
        setFxSuggestion(null);
        setFxFetchError(humanizeUnknownError(err).message);
        setShowFxOverride(true);
      })
      .finally(() => {
        if (active) setLoadingFx(false);
      });
    return () => {
      active = false;
    };
  }, [
    open,
    isInternational,
    selectedCard?.currencyCode,
    originalAmountMinor,
    originalCurrencyCode,
    purchaseDate,
  ]);

  const effectiveCardCurrency = selectedCard?.currencyCode ?? "BRL";

  const effectiveConvertedMinor = useMemo(() => {
    if (!originalAmountMinor || originalAmountMinor <= 0) return null;
    if (!isInternational) return originalAmountMinor;
    if (showFxOverride) {
      if (customConvertedMinor !== null && customConvertedMinor > 0) {
        return customConvertedMinor;
      }
      const normRate = normalizeRateInput(customRateInput);
      if (normRate) {
        try {
          return convertMinorDeterministic(
            originalAmountMinor,
            originalCurrencyCode,
            effectiveCardCurrency,
            normRate,
          );
        } catch {
          return null;
        }
      }
    }
    return fxSuggestion?.targetAmountMinor ?? null;
  }, [
    originalAmountMinor,
    isInternational,
    showFxOverride,
    customConvertedMinor,
    customRateInput,
    originalCurrencyCode,
    effectiveCardCurrency,
    fxSuggestion,
  ]);

  const installmentPreview = useMemo(() => {
    if (!effectiveConvertedMinor || effectiveConvertedMinor <= 0) return null;
    return computeInstallmentsPreview(
      effectiveConvertedMinor,
      installmentsCount,
    );
  }, [effectiveConvertedMinor, installmentsCount]);

  // Sincroniza array de parcelas editáveis quando usuário abre ajuste manual
  useEffect(() => {
    if (!customInstallmentsOpen || !installmentPreview) return;
    setCustomInstallments(installmentPreview.amountsMinor);
  }, [customInstallmentsOpen, installmentsCount, effectiveConvertedMinor]);

  const customInstallmentsSum = useMemo(
    () => customInstallments.reduce<number>((acc, v) => acc + (v ?? 0), 0),
    [customInstallments],
  );

  // Aviso não-bloqueante de limite (PD-05)
  const overLimitInfo = useMemo(() => {
    if (!selectedCard || !effectiveConvertedMinor || effectiveConvertedMinor <= 0) {
      return null;
    }
    const projectedAvailable =
      selectedCard.availableLimitMinor - effectiveConvertedMinor;
    if (projectedAvailable >= 0) return null;
    return {
      exceededByMinor: Math.abs(projectedAvailable),
    };
  }, [selectedCard, effectiveConvertedMinor]);

  async function handleReopenSuggested() {
    const suggestedId = targetResolution?.suggestedPeriod.suggestedInvoiceId;
    if (!suggestedId || !selectedCard) return;
    setReopeningInvoice(true);
    try {
      await cardsApi.reopenInvoice(suggestedId, {
        reason: "Reabertura rápida para compra retroativa",
      });
      const refreshed = await cardsApi.resolveTargetInvoice(
        selectedCard.id,
        purchaseDate,
      );
      setTargetResolution(refreshed.data);
      setSelectedTargetInvoiceId(suggestedId);
      pushToast({
        tone: "success",
        message: "Fatura reaberta e selecionada para receber esta compra.",
      });
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setReopeningInvoice(false);
    }
  }

  async function handleSubmit(e?: FormEvent) {
    e?.preventDefault();
    setFormError(null);
    const errors: Record<string, string> = {};

    if (!selectedCard) {
      errors.cardId = "Selecione um cartão de crédito.";
    }
    if (!description.trim()) {
      errors.description = "Informe a descrição da compra.";
    }
    if (!originalAmountMinor || originalAmountMinor <= 0) {
      errors.amount = "Informe um valor maior que zero.";
    }
    if (!categoryId) {
      errors.categoryId = "Selecione uma categoria de despesa.";
    }
    if (
      !Number.isInteger(installmentsCount) ||
      installmentsCount < 1 ||
      installmentsCount > 120
    ) {
      errors.installmentsCount = "Escolha entre 1 e 120 parcelas.";
    }

    if (isInternational) {
      if (!effectiveConvertedMinor || effectiveConvertedMinor <= 0) {
        errors.fx =
          "Informe a taxa de câmbio ou o valor convertido estimado na moeda do cartão.";
      }
    }

    if (customInstallmentsOpen && effectiveConvertedMinor) {
      if (
        customInstallments.length !== installmentsCount ||
        customInstallments.some((v) => v === null || v <= 0)
      ) {
        errors.customInstallments =
          "Todas as parcelas personalizadas devem ser maiores que zero.";
      } else if (customInstallmentsSum !== effectiveConvertedMinor) {
        errors.customInstallments = `A soma das parcelas (${formatMinor(customInstallmentsSum, effectiveCardCurrency)}) deve ser igual ao total (${formatMinor(effectiveConvertedMinor, effectiveCardCurrency)}).`;
      }
    }

    if (Object.keys(errors).length > 0 || !selectedCard || !originalAmountMinor) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const normalizedCustomRate =
        isInternational && showFxOverride && customRateInput.trim()
          ? normalizeRateInput(customRateInput)
          : null;

      if (editingPurchase) {
        const res = await cardsApi.updatePurchase(editingPurchase.id, {
          description: description.trim(),
          originalAmountMinor,
          originalCurrencyCode: isInternational
            ? originalCurrencyCode
            : selectedCard.currencyCode,
          customExchangeRate: normalizedCustomRate ?? undefined,
          convertedTotalAmountMinor:
            isInternational && showFxOverride && customConvertedMinor
              ? customConvertedMinor
              : undefined,
          installmentsCount,
          customInstallmentsMinor: customInstallmentsOpen
            ? (customInstallments as number[])
            : undefined,
          purchaseDate,
          categoryId,
          subcategoryId: subcategoryId || null,
          notes: notes.trim() || null,
        });
        const limitWarn = res.warnings.find(
          (w) => w.code === "CREDIT_CARD_LIMIT_EXCEEDED",
        );
        pushToast({
          tone: limitWarn ? "warning" : "success",
          title: "Compra atualizada",
          message: limitWarn
            ? humanizeWarningText(limitWarn)
            : `Parcelas e limite do cartão "${selectedCard.name}" recalculados em tempo real.`,
        });
        onSuccess(res.data);
        onClose();
        return;
      }

      const res = await cardsApi.createPurchase(selectedCard.id, {
        description: description.trim(),
        originalAmountMinor,
        originalCurrencyCode: isInternational
          ? originalCurrencyCode
          : selectedCard.currencyCode,
        customExchangeRate: normalizedCustomRate ?? undefined,
        convertedTotalAmountMinor:
          isInternational && showFxOverride && customConvertedMinor
            ? customConvertedMinor
            : undefined,
        installmentsCount,
        customInstallmentsMinor: customInstallmentsOpen
          ? (customInstallments as number[])
          : undefined,
        purchaseDate,
        categoryId,
        subcategoryId: subcategoryId || null,
        targetInvoiceId:
          selectedTargetInvoiceId !== "AUTO"
            ? selectedTargetInvoiceId
            : undefined,
        allocationPolicy: "NEXT_OPEN",
        notes: notes.trim() || null,
      });

      const limitWarn = res.warnings.find(
        (w) => w.code === "CREDIT_CARD_LIMIT_EXCEEDED",
      );
      pushToast({
        tone: limitWarn ? "warning" : "success",
        title:
          installmentsCount > 1
            ? `Compra parcelada em ${installmentsCount}x registrada`
            : "Compra no cartão registrada",
        message: limitWarn
          ? humanizeWarningText(limitWarn)
          : `Lançada na fatura e refletida em tempo real no limite de "${selectedCard.name}".`,
      });
      onSuccess(res.data);
      onClose();
    } catch (err) {
      const h = humanizeUnknownError(err);
      setFormError(h.message);
      setFieldErrors(h.fieldErrors);
    } finally {
      setSubmitting(false);
    }
  }

  const suggested = targetResolution?.suggestedPeriod;
  const foreignCurrencies = availableCurrencies.filter(
    (c) => c.code !== effectiveCardCurrency,
  );

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={
        isEditing
          ? `Editar Compra · ${editingPurchase?.description}`
          : "Nova Compra no Cartão"
      }
      subtitle={
        isEditing
          ? "Ajuste valor, parcelas, categoria ou data enquanto a fatura estiver aberta."
          : "Registro ágil à vista, parcelado em até 120x, internacional ou retroativo."
      }
      widthClass="sm:max-w-[540px]"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            loading={submitting}
            disabled={!selectedCard || selectedCard.status !== "ACTIVE"}
            onClick={() => void handleSubmit()}
          >
            {isEditing ? "Salvar alterações" : "Confirmar Compra"}
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {/* 1. Cartão & Descrição & Data */}
        <div className="space-y-3">
          <div>
            <label
              htmlFor="cp-card"
              className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
            >
              Cartão de crédito{" "}
              <span className="text-[var(--semantic-expense)]">*</span>
            </label>
            <select
              id="cp-card"
              value={selectedCard?.id ?? ""}
              disabled={isEditing}
              onChange={(e) => {
                setSelectedCardId(e.target.value);
                setSelectedTargetInvoiceId("AUTO");
              }}
              className="ledger-input text-[13px]"
            >
              {selectableCards.length === 0 && (
                <option value="">Nenhum cartão ativo disponível</option>
              )}
              {selectableCards.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.lastFourDigits ? ` (•••• ${c.lastFourDigits})` : ""} ·
                  Disponível: {formatMinor(c.availableLimitMinor, c.currencyCode)}
                  {c.status !== "ACTIVE" ? " · Bloqueado/Cancelado" : ""}
                </option>
              ))}
            </select>
            {selectedCard && selectedCard.status !== "ACTIVE" && (
              <p className="mt-1 text-[12px] text-[var(--semantic-expense)]">
                Este cartão não está ativo e não aceita novas compras. Selecione
                outro cartão ou desbloqueie-o.
              </p>
            )}
            {fieldErrors.cardId && (
              <p className="mt-1 text-[12px] text-[var(--semantic-expense)]">
                {fieldErrors.cardId}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1.5fr_1fr] gap-3">
            <div>
              <label
                htmlFor="cp-description"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Descrição{" "}
                <span className="text-[var(--semantic-expense)]">*</span>
              </label>
              <input
                id="cp-description"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ex.: Supermercado, Passagem, AWS"
                className="ledger-input"
              />
              {fieldErrors.description && (
                <p className="mt-1 text-[12px] text-[var(--semantic-expense)]">
                  {fieldErrors.description}
                </p>
              )}
            </div>

            <div>
              <LabelWithHelp
                htmlFor="cp-date"
                label="Data da compra"
                required
                topicId="cardPurchase.purchaseDate"
              />
              <input
                id="cp-date"
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="ledger-input font-mono-ledger text-[13px]"
              />
            </div>
          </div>
        </div>

        {/* 2. Moeda e Valor (Nacional vs Internacional — PD-04) */}
        <div className="p-3.5 rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]/40 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                Moeda da compra
              </span>
              <HelpTip topicId="cardPurchase.internationalFx" />
            </div>
            <div
              role="radiogroup"
              aria-label="Moeda da compra"
              className="inline-flex rounded-[var(--radius-xs)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5"
            >
              <button
                type="button"
                role="radio"
                aria-checked={!isInternational}
                onClick={() => setIsInternational(false)}
                className={`px-2.5 py-1 text-[12px] font-medium rounded-[3px] cursor-pointer ${
                  !isInternational
                    ? "bg-[var(--accent-primary)] text-white"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {effectiveCardCurrency} (Cartão)
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={isInternational}
                onClick={() => setIsInternational(true)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-medium rounded-[3px] cursor-pointer ${
                  isInternational
                    ? "bg-[var(--accent-primary)] text-white"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Globe className="w-3 h-3" aria-hidden="true" />
                Internacional
              </button>
            </div>
          </div>

          {!isInternational ? (
            <CurrencyInput
              id="cp-amount"
              label="Valor total da compra"
              required
              size="lg"
              currencyCode={effectiveCardCurrency}
              valueMinor={originalAmountMinor}
              onChangeMinor={setOriginalAmountMinor}
              error={fieldErrors.amount}
            />
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-[130px_1fr] gap-2.5 items-end">
                <div>
                  <label
                    htmlFor="cp-orig-currency"
                    className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                  >
                    Moeda original
                  </label>
                  <select
                    id="cp-orig-currency"
                    value={originalCurrencyCode}
                    onChange={(e) => setOriginalCurrencyCode(e.target.value)}
                    className="ledger-input text-[13px] font-mono-ledger"
                  >
                    {foreignCurrencies.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} ({c.symbol})
                      </option>
                    ))}
                  </select>
                </div>

                <CurrencyInput
                  id="cp-orig-amount"
                  label="Valor na moeda original"
                  required
                  size="lg"
                  currencyCode={originalCurrencyCode}
                  valueMinor={originalAmountMinor}
                  onChangeMinor={setOriginalAmountMinor}
                  error={fieldErrors.amount}
                />
              </div>

              {loadingFx ? (
                <div className="text-[12px] text-[var(--text-muted)]">
                  Consultando cotação oficial para {formatCivilDateBR(purchaseDate)}...
                </div>
              ) : fxSuggestion ? (
                <div className="p-2.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[12px] space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[var(--text-secondary)]">
                      Cotação sugerida ({fxSourceLabel(fxSuggestion.source)} em{" "}
                      {formatCivilDateBR(purchaseDate)}):{" "}
                      <strong className="font-mono-ledger text-[var(--text-primary)]">
                        1 {originalCurrencyCode} ={" "}
                        {formatRateBR(fxSuggestion.rate, 4)} {effectiveCardCurrency}
                      </strong>
                    </span>
                    <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                      Estimativa:{" "}
                      {formatMinor(
                        effectiveConvertedMinor ?? fxSuggestion.targetAmountMinor,
                        effectiveCardCurrency,
                      )}
                    </span>
                  </div>
                  {fxSuggestion.isFallbackHoliday && (
                    <p className="text-[11px] text-[var(--semantic-warning)]">
                      Data sem pregão bancário — utilizando última cotação útil
                      de {formatCivilDateBR(fxSuggestion.effectiveFromDate)}.
                    </p>
                  )}
                </div>
              ) : fxFetchError ? (
                <p className="text-[12px] text-[var(--semantic-warning)]">
                  {fxFetchError}
                </p>
              ) : null}

              <button
                type="button"
                onClick={() => setShowFxOverride((v) => !v)}
                className="text-[12px] font-medium text-[var(--accent-link)] hover:underline cursor-pointer"
              >
                {showFxOverride
                  ? "Ocultar ajuste inicial de taxa/valor"
                  : "Informar taxa ou valor convertido inicial diferente"}
              </button>

              {showFxOverride && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <div>
                    <label
                      htmlFor="cp-custom-rate"
                      className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                    >
                      Taxa aplicada (1 {originalCurrencyCode} →{" "}
                      {effectiveCardCurrency})
                    </label>
                    <input
                      id="cp-custom-rate"
                      type="text"
                      inputMode="decimal"
                      value={customRateInput}
                      onChange={(e) => {
                        setCustomRateInput(e.target.value);
                        setCustomConvertedMinor(null);
                      }}
                      placeholder={fxSuggestion?.rate ?? "5,0000"}
                      className="ledger-input font-mono-ledger text-[13px]"
                    />
                  </div>

                  <CurrencyInput
                    id="cp-custom-converted"
                    label={`Ou valor direto em ${effectiveCardCurrency}`}
                    currencyCode={effectiveCardCurrency}
                    valueMinor={customConvertedMinor}
                    onChangeMinor={(val) => {
                      setCustomConvertedMinor(val);
                      if (val !== null) setCustomRateInput("");
                    }}
                  />
                </div>
              )}

              {fieldErrors.fx && (
                <p className="text-[12px] text-[var(--semantic-expense)]">
                  {fieldErrors.fx}
                </p>
              )}
            </div>
          )}
        </div>

        {/* 3. Parcelamento Determinístico 1..120x sem Dízimas (PD-05) */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <LabelWithHelp
              htmlFor="cp-installments"
              label="Parcelamento (1 a 120x)"
              topicId="cardPurchase.installments"
              className="flex items-center gap-1.5"
              labelClassName="text-[13px] font-medium text-[var(--text-primary)]"
            />
            <div className="flex items-center gap-1.5 flex-wrap">
              {QUICK_INSTALLMENT_PRESETS.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setInstallmentsCount(n)}
                  className={`px-2 py-1 text-[12px] font-medium rounded-[var(--radius-xs)] border cursor-pointer transition-colors ${
                    installmentsCount === n
                      ? "bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]"
                      : "bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:bg-[var(--bg-surface-subtle)]"
                  }`}
                >
                  {n === 1 ? "À vista" : `${n}x`}
                </button>
              ))}
              <input
                id="cp-installments"
                type="number"
                min={1}
                max={120}
                aria-label="Número de parcelas"
                value={installmentsCount}
                onChange={(e) => {
                  const val = Math.max(
                    1,
                    Math.min(120, Math.floor(Number(e.target.value) || 1)),
                  );
                  setInstallmentsCount(val);
                }}
                className="ledger-input w-16 h-7 py-0 px-2 text-center font-mono-ledger text-[12px]"
              />
            </div>
          </div>

          {installmentPreview && installmentsCount > 1 && effectiveConvertedMinor && (
            <div className="p-2.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[12px] space-y-1.5">
              <div className="text-[var(--text-primary)] tabular-nums">
                {installmentPreview.hasRemainder ? (
                  <>
                    <strong>1ª parcela:</strong>{" "}
                    {formatMinor(
                      installmentPreview.firstMinor,
                      effectiveCardCurrency,
                    )}{" "}
                    · <strong>Demais {installmentsCount - 1} parcelas:</strong>{" "}
                    {formatMinor(
                      installmentPreview.restMinor,
                      effectiveCardCurrency,
                    )}{" "}
                    · <strong>Total exato:</strong>{" "}
                    {formatMinor(effectiveConvertedMinor, effectiveCardCurrency)}
                  </>
                ) : (
                  <>
                    <strong>{installmentsCount} parcelas iguais</strong> de{" "}
                    {formatMinor(
                      installmentPreview.firstMinor,
                      effectiveCardCurrency,
                    )}{" "}
                    · <strong>Total exato:</strong>{" "}
                    {formatMinor(effectiveConvertedMinor, effectiveCardCurrency)}
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => setCustomInstallmentsOpen((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-link)] hover:underline cursor-pointer"
              >
                <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
                {customInstallmentsOpen
                  ? "Voltar ao rateio automático sem dízimas"
                  : "Ajustar valores das parcelas manualmente"}
              </button>

              {customInstallmentsOpen && (
                <div className="pt-2 space-y-2 border-t border-[var(--border-hairline)]">
                  <div className="max-h-40 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-2 pr-1">
                    {customInstallments.map((val, idx) => (
                      <div key={idx}>
                        <label
                          htmlFor={`cp-inst-${idx}`}
                          className="block text-[10px] font-mono-ledger text-[var(--text-muted)] mb-0.5"
                        >
                          Parcela {idx + 1}/{installmentsCount}
                        </label>
                        <CurrencyInput
                          id={`cp-inst-${idx}`}
                          currencyCode={effectiveCardCurrency}
                          valueMinor={val}
                          onChangeMinor={(next) =>
                            setCustomInstallments((prev) =>
                              prev.map((item, i) => (i === idx ? next : item))
                            )}
                        />
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center justify-between text-[11px] tabular-nums">
                    <span className="text-[var(--text-secondary)]">
                      Soma das parcelas:
                    </span>
                    <span
                      className={
                        customInstallmentsSum === effectiveConvertedMinor
                          ? "font-semibold text-[var(--semantic-income)]"
                          : "font-semibold text-[var(--semantic-expense)]"
                      }
                    >
                      {formatMinor(customInstallmentsSum, effectiveCardCurrency)}{" "}
                      /{" "}
                      {formatMinor(
                        effectiveConvertedMinor,
                        effectiveCardCurrency,
                      )}
                    </span>
                  </div>
                  {fieldErrors.customInstallments && (
                    <p className="text-[11px] text-[var(--semantic-expense)]">
                      {fieldErrors.customInstallments}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 4. Categoria & Subcategoria (com criação rápida inline - PD-04) */}
        <CategorySubcategorySelector
          contextId={selectedCard?.contextId ?? ""}
          nature="EXPENSE"
          categories={mergedCategories}
          categoryId={categoryId}
          subcategoryId={subcategoryId}
          onChangeCategoryId={(nextId) => {
            setCategoryId(nextId);
            setSubcategoryId("");
          }}
          onChangeSubcategoryId={setSubcategoryId}
          onCategoryCreated={registerCreatedCardCategory}
          categorySelectId="cp-category"
          subcategorySelectId="cp-subcategory"
          categoryLabel="Categoria de despesa"
          subcategoryLabel="Subcategoria"
          emptySubcategoryOptionLabel="Geral"
          emptyCategoryOptionLabel={
            rootCategories.length === 0
              ? "Nenhuma categoria de despesa"
              : undefined
          }
          categoryError={fieldErrors.categoryId}
        />

        {/* 5. Fatura Alvo Inteligente & Retroativa (PD-01 + Diretriz PO) */}
        <div className="p-3.5 rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--text-primary)]">
                <CalendarCheck2
                  className="w-4 h-4 text-[var(--accent-link)]"
                  aria-hidden="true"
                />
                <span>Fatura de destino &amp; Mês de referência (DRE)</span>
              </span>
              <HelpTip topicId="cardPurchase.targetInvoice" />
            </div>
            {loadingTarget && (
              <span className="text-[11px] text-[var(--text-muted)]">
                Calculando...
              </span>
            )}
          </div>

          {suggested && selectedCard && (
            <p className="text-[12px] text-[var(--text-secondary)]">
              Sugestão pelo corte (dia {selectedCard.closingDay}):{" "}
              <strong className="text-[var(--text-primary)]">
                Fatura de{" "}
                {formatInvoiceMonthLabel(suggested.referenceYearMonth, "full")}
              </strong>{" "}
              (Venc. {formatCivilDateBR(suggested.dueDate)}) — impacta DRE de{" "}
              {formatInvoiceMonthLabel(suggested.referenceYearMonth, "full")}.
            </p>
          )}

          {suggested?.suggestedInvoiceStatus &&
            suggested.suggestedInvoiceStatus !== "OPEN" && (
            <div className="p-2.5 rounded-[var(--radius-sm)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] text-[12px] text-[var(--semantic-warning)] space-y-2">
              <p>
                A fatura de{" "}
                <strong>
                  {formatInvoiceMonthLabel(suggested.referenceYearMonth, "full")}
                </strong>{" "}
                está atualmente como{" "}
                <strong>
                  {humanizeInvoiceStatus(suggested.suggestedInvoiceStatus)}
                </strong>
                .
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {suggested.suggestedInvoiceStatus === "CLOSED" &&
                  suggested.suggestedInvoiceId &&
                  canManageCards && (
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={reopeningInvoice}
                    iconLeft={<RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />}
                    onClick={() => void handleReopenSuggested()}
                  >
                    Reabrir{" "}
                    {formatInvoiceMonthLabel(
                      suggested.referenceYearMonth,
                      "short",
                    )}{" "}
                    e lançar nela
                  </Button>
                )}
                {targetResolution &&
                  targetResolution.availableOpenInvoices.length > 0 && (
                  <Button
                    size="sm"
                    variant="subtle"
                    onClick={() => {
                      const nextOpen =
                        targetResolution.availableOpenInvoices[0];
                      if (nextOpen) setSelectedTargetInvoiceId(nextOpen.id);
                    }}
                  >
                    Lançar na próxima aberta (
                    {formatInvoiceMonthLabel(
                      targetResolution.availableOpenInvoices[0]
                        .referenceYearMonth,
                      "short",
                    )}
                    )
                  </Button>
                )}
              </div>
            </div>
          )}

          {!isEditing && (
            <div>
              <label
                htmlFor="cp-target-invoice"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                Fatura alvo (ajuste livre para compras retroativas)
              </label>
              <select
                id="cp-target-invoice"
                value={selectedTargetInvoiceId}
                onChange={(e) => setSelectedTargetInvoiceId(e.target.value)}
                className="ledger-input text-[13px]"
              >
                <option value="AUTO">
                  {suggested
                    ? `Automática (${formatInvoiceMonthLabel(suggested.referenceYearMonth, "full")} · Venc. ${formatCivilDateBR(suggested.dueDate)})`
                    : "Sugestão automática pelo corte"}
                </option>
                {(targetResolution?.availableOpenInvoices ?? []).map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {formatInvoiceMonthLabel(inv.referenceYearMonth, "full")} ·
                    Aberta (Venc. {formatCivilDateBR(inv.dueDate)})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* 6. Observações */}
        <div>
          <label
            htmlFor="cp-notes"
            className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
          >
            Observações (opcional)
          </label>
          <input
            id="cp-notes"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ex.: Compra online com entrega prevista"
            className="ledger-input text-[13px]"
          />
        </div>

        {/* 7. Aviso Não-Bloqueante de Limite Excedido (PD-05) */}
        {overLimitInfo && (
          <div
            role="status"
            className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] text-[12px] text-[var(--semantic-warning)] flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Esta compra excede seu limite disponível atual em{" "}
              <strong>
                {formatMinor(
                  overLimitInfo.exceededByMinor,
                  effectiveCardCurrency,
                )}
              </strong>
              . Você pode registrar normalmente sem bloqueios.
            </span>
          </div>
        )}

        {formError && (
          <div
            role="alert"
            className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] border border-[var(--semantic-expense-border)] text-[13px] text-[var(--semantic-expense)]"
          >
            {formError}
          </div>
        )}
      </form>
    </Drawer>
  );
}

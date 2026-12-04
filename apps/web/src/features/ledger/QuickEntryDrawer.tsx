import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  ChevronDown,
  ChevronRight,
  CreditCard,
  Paperclip,
  PiggyBank,
  ShieldCheck,
} from "lucide-react";
import type {
  AmountMode,
  AnnualCycleDto,
  CostCenterDto,
  EntryKind,
  ExpenseIndexationInput,
  FinancialContextDto,
  FinancialWarning,
  IndexTargetType,
  PreviewIndexedExpenseResponse,
  ReserveDto,
} from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { useRouter } from "@/app/router.tsx";
import {
  costCentersApi,
  currencyApi,
  ledgerApi,
  planningApi,
  reservesApi,
} from "@/shared/api/services.ts";
import {
  humanizeUnknownError,
  humanizeWarningText,
} from "@/shared/errors/humanizeError.ts";
import {
  convertMinorWithPairRate,
  formatCivilDateBR,
  formatMinor,
  formatRateBR,
  normalizeRateInput,
  safeParsePercentageBps,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import { NeutralDreBadge } from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import {
  CategorySubcategorySelector,
  useMergedInlineCategories,
} from "@/shared/ui/CategorySubcategorySelector.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { Drawer } from "@/shared/ui/Drawer.tsx";
import { HelpTip, LabelWithHelp } from "@/shared/ui/HelpTip.tsx";
import { IndexedExpenseConfigFields } from "@/features/planning/IndexedExpenseConfigFields.tsx";

type DrawerTab = "EXPENSE" | "INCOME" | "TRANSFER";

export function QuickEntryDrawer() {
  const { hasPermission } = useAuth();
  const {
    contexts,
    activeContext,
    isConsolidated,
    accountsByContext,
    allOrgAccounts,
    categoriesByContext,
    quickEntryOpen,
    quickEntryPrefill,
    closeQuickEntry,
    openFxConverter,
    refreshWorkspace,
    notifyDataChanged,
  } = useFinanceWorkspace();
  const { pushToast } = useToast();
  const { navigate } = useRouter();

  const [tab, setTab] = useState<DrawerTab>("EXPENSE");
  const [targetContextId, setTargetContextId] = useState<string>("");

  // Campos de Receita / Despesa
  const [amountMinor, setAmountMinor] = useState<number | null>(null);
  const [currencyCode, setCurrencyCode] = useState<string>("BRL");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [subcategoryId, setSubcategoryId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [settledNow, setSettledNow] = useState(true);
  const [actionDate, setActionDate] = useState(todayCivilDate());
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [competenceDate, setCompetenceDate] = useState(todayCivilDate());
  const [distinctPlannedMinor, setDistinctPlannedMinor] = useState<
    number | null
  >(null);
  const [initialStatus, setInitialStatus] = useState<"PENDING" | "PLANNED">(
    "PENDING",
  );
  const [notes, setNotes] = useState("");
  const [costCenterId, setCostCenterId] = useState("");
  const [costCenters, setCostCenters] = useState<CostCenterDto[]>([]);
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [closedCycles, setClosedCycles] = useState<AnnualCycleDto[]>([]);
  const [closedOverrideReason, setClosedOverrideReason] = useState("");
  const [forceClosedReason, setForceClosedReason] = useState(false);

  // Indexação a percentual sobre receita (Etapa 8 — padrão FIXED = zero atrito)
  const [amountMode, setAmountMode] = useState<AmountMode>("FIXED");
  const [percentageText, setPercentageText] = useState("");
  const [indexTargetType, setIndexTargetType] =
    useState<IndexTargetType>("CATEGORY");
  const [baseEntryId, setBaseEntryId] = useState("");
  const [baseRecurrenceRuleId, setBaseRecurrenceRuleId] = useState("");
  const [baseCategoryId, setBaseCategoryId] = useState("");
  const [baseSubcategoryId, setBaseSubcategoryId] = useState("");
  const [indexedPreview, setIndexedPreview] =
    useState<PreviewIndexedExpenseResponse | null>(null);
  const [manualIndexedPayOverride, setManualIndexedPayOverride] =
    useState(false);

  // Integração Etapa 4: Pagar despesa imediata utilizando reserva
  const [contextReserves, setContextReserves] = useState<ReserveDto[]>([]);
  const [useReserve, setUseReserve] = useState(false);
  const [selectedReserveId, setSelectedReserveId] = useState("");
  const [reserveUseMinor, setReserveUseMinor] = useState<number | null>(null);

  // Campos de Transferência
  const [sourceAccountId, setSourceAccountId] = useState("");
  const [targetAccountId, setTargetAccountId] = useState("");
  const [transferDate, setTransferDate] = useState(todayCivilDate());
  const [transferRateStr, setTransferRateStr] = useState("1.00000000");
  const [transferCustomRate, setTransferCustomRate] = useState(false);
  const [transferRateFallbackDate, setTransferRateFallbackDate] = useState<
    string | null
  >(null);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const wasOpenRef = useRef(false);
  const lastPrefillRef = useRef(quickEntryPrefill);

  // Inicializa estado somente na abertura (sem descartar campos se refreshWorkspace rodar com o drawer aberto)
  useEffect(() => {
    if (!quickEntryOpen) {
      wasOpenRef.current = false;
      return;
    }

    const isAlreadyOpenSamePrefill =
      wasOpenRef.current && lastPrefillRef.current === quickEntryPrefill;
    if (isAlreadyOpenSamePrefill) {
      if (!targetContextId) {
        const fallbackCtxId = activeContext?.id ?? contexts[0]?.id ?? "";
        if (fallbackCtxId) setTargetContextId(fallbackCtxId);
      }
      return;
    }

    wasOpenRef.current = true;
    lastPrefillRef.current = quickEntryPrefill;

    const initialCtxId = activeContext?.id ?? contexts[0]?.id ?? "";
    const ctxObj = contexts.find((c) => c.id === initialCtxId);
    const today = todayCivilDate(ctxObj?.timezone);
    const ctxAccounts = (accountsByContext[initialCtxId] ?? []).filter(
      (a) => a.status === "ACTIVE",
    );

    setTab(quickEntryPrefill?.tab ?? "EXPENSE");
    setTargetContextId(initialCtxId);
    setAmountMinor(quickEntryPrefill?.amountMinor ?? null);
    setCurrencyCode(
      quickEntryPrefill?.currencyCode ??
        ctxAccounts[0]?.currencyCode ??
        ctxObj?.defaultCurrencyCode ??
        "BRL",
    );
    setDescription(quickEntryPrefill?.description ?? "");
    setAccountId(ctxAccounts[0]?.id ?? "");
    setSettledNow(true);
    setActionDate(today);
    setCompetenceDate(today);
    setDistinctPlannedMinor(null);
    setInitialStatus("PENDING");
    setNotes("");
    setAttachmentFile(null);
    setClosedOverrideReason("");
    setForceClosedReason(false);
    setShowMoreOptions(false);
    setCostCenterId("");
    setUseReserve(false);
    setSelectedReserveId("");
    setReserveUseMinor(null);

    setAmountMode("FIXED");
    setPercentageText("");
    setIndexTargetType("CATEGORY");
    setBaseEntryId("");
    setBaseRecurrenceRuleId("");
    setBaseCategoryId("");
    setBaseSubcategoryId("");
    setIndexedPreview(null);
    setManualIndexedPayOverride(false);

    // Transferência defaults
    const srcAcc = quickEntryPrefill?.sourceAccountId ??
      ctxAccounts[0]?.id ??
      allOrgAccounts[0]?.id ??
      "";
    const dstAcc = quickEntryPrefill?.targetAccountId ??
      allOrgAccounts.find((a) => a.id !== srcAcc)?.id ??
      "";
    setSourceAccountId(srcAcc);
    setTargetAccountId(dstAcc);
    setTransferDate(today);
    setTransferRateStr(quickEntryPrefill?.exchangeRate ?? "1.00000000");
    setTransferCustomRate(Boolean(quickEntryPrefill?.isCustomRate));
    setTransferRateFallbackDate(null);

    setFormError(null);
    setFieldErrors({});
  }, [
    quickEntryOpen,
    quickEntryPrefill,
    activeContext?.id,
    contexts,
    accountsByContext,
    allOrgAccounts,
  ]);

  const effectiveContext: FinancialContextDto | undefined = useMemo(
    () => contexts.find((c) => c.id === targetContextId),
    [contexts, targetContextId],
  );

  useEffect(() => {
    if (!quickEntryOpen || !targetContextId) {
      setClosedCycles([]);
      return;
    }
    let active = true;
    void planningApi
      .listAnnualCycles(targetContextId)
      .then(({ data }) => {
        if (active) {
          setClosedCycles(data.filter((c) => c.status === "CLOSED"));
        }
      })
      .catch(() => {
        if (active) setClosedCycles([]);
      });
    return () => {
      active = false;
    };
  }, [quickEntryOpen, targetContextId]);

  useEffect(() => {
    if (!quickEntryOpen || !showMoreOptions || !targetContextId) {
      return;
    }
    let active = true;
    costCentersApi
      .listCostCenters(targetContextId, { includeInactive: false })
      .then((res) => {
        if (active && Array.isArray(res?.data)) {
          setCostCenters(res.data);
        }
      })
      .catch(() => {
        if (active) setCostCenters([]);
      });
    return () => {
      active = false;
    };
  }, [quickEntryOpen, showMoreOptions, targetContextId]);

  const effectiveCompetenceYear = Number(
    (competenceDate || actionDate).slice(0, 4),
  );
  const isClosedCompetenceCycle = closedCycles.some(
    (c) => c.year === effectiveCompetenceYear,
  );
  const canOverrideClosedCycle = targetContextId
    ? hasPermission(targetContextId, "cycle:override_closed")
    : false;
  const canManageReserves = targetContextId
    ? hasPermission(targetContextId, "reserve:manage")
    : false;

  useEffect(() => {
    if (
      !quickEntryOpen ||
      !targetContextId ||
      tab !== "EXPENSE" ||
      !canManageReserves
    ) {
      setContextReserves([]);
      return;
    }
    let active = true;
    reservesApi
      .list(targetContextId, { status: "ACTIVE" })
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res?.data)
          ? res.data.filter((r) => r.accumulatedBalanceMinor > 0)
          : [];
        setContextReserves(list);
        if (list.length > 0 && !list.some((r) => r.id === selectedReserveId)) {
          setSelectedReserveId(list[0].id);
        }
      })
      .catch(() => {
        if (active) setContextReserves([]);
      });
    return () => {
      active = false;
    };
  }, [quickEntryOpen, targetContextId, tab, canManageReserves, selectedReserveId]);

  const eligibleReserves = useMemo(
    () =>
      contextReserves.filter(
        (r) => r.accumulatedBalanceMinor > 0 && r.currencyCode === currencyCode,
      ),
    [contextReserves, currencyCode],
  );
  const selectedReserve = useMemo(
    () => eligibleReserves.find((r) => r.id === selectedReserveId) ?? null,
    [eligibleReserves, selectedReserveId],
  );

  const contextAccounts = useMemo(() => {
    if (!targetContextId) return [];
    return (accountsByContext[targetContextId] ?? []).filter(
      (a) => a.status === "ACTIVE",
    );
  }, [accountsByContext, targetContextId]);

  const {
    categories: mergedTargetCategories,
    registerCreatedCategory: registerCreatedQuickCategory,
  } = useMergedInlineCategories(
    targetContextId ? (categoriesByContext[targetContextId] ?? []) : [],
  );

  const contextCategories = useMemo(() => {
    if (!targetContextId) return [];
    const targetNature: EntryKind = tab === "INCOME" ? "INCOME" : "EXPENSE";
    return mergedTargetCategories.filter(
      (c) => c.isActive && c.nature === targetNature,
    );
  }, [mergedTargetCategories, targetContextId, tab]);

  const rootCategories = useMemo(
    () => contextCategories.filter((c) => !c.parentId),
    [contextCategories],
  );

  // Ajusta categoria padrão ao trocar contexto ou aba
  useEffect(() => {
    if (tab === "TRANSFER") return;
    if (!rootCategories.some((c) => c.id === categoryId)) {
      setCategoryId(rootCategories[0]?.id ?? "");
      setSubcategoryId("");
    }
  }, [tab, rootCategories, categoryId]);

  // Ajusta conta e moeda ao trocar contexto
  useEffect(() => {
    if (!targetContextId) return;
    const accs = (accountsByContext[targetContextId] ?? []).filter(
      (a) => a.status === "ACTIVE",
    );
    if (!accs.some((a) => a.id === accountId)) {
      const first = accs[0];
      setAccountId(first?.id ?? "");
      if (first) {
        setCurrencyCode(first.currencyCode);
      } else if (effectiveContext) {
        setCurrencyCode(effectiveContext.defaultCurrencyCode);
      }
    }
  }, [targetContextId, accountsByContext, accountId, effectiveContext]);

  const sourceAccObj = useMemo(
    () => allOrgAccounts.find((a) => a.id === sourceAccountId),
    [allOrgAccounts, sourceAccountId],
  );
  const targetAccObj = useMemo(
    () => allOrgAccounts.find((a) => a.id === targetAccountId),
    [allOrgAccounts, targetAccountId],
  );

  const isIntercontext = Boolean(
    sourceAccObj &&
      targetAccObj &&
      sourceAccObj.contextId !== targetAccObj.contextId,
  );
  const isCrossCurrency = Boolean(
    sourceAccObj &&
      targetAccObj &&
      sourceAccObj.currencyCode !== targetAccObj.currencyCode,
  );

  // Busca taxa automática para transferências multimoeda
  useEffect(() => {
    if (tab !== "TRANSFER" || !sourceAccObj || !targetAccObj) return;
    if (!isCrossCurrency) {
      setTransferRateStr("1.00000000");
      setTransferRateFallbackDate(null);
      return;
    }
    if (transferCustomRate && quickEntryPrefill?.exchangeRate) return;

    let cancelled = false;
    async function fetchPairRate() {
      if (!sourceAccObj || !targetAccObj) return;
      try {
        const { data } = await currencyApi.getExchangeRate({
          base: sourceAccObj.currencyCode,
          quote: targetAccObj.currencyCode,
          date: transferDate,
        });
        if (cancelled) return;
        setTransferRateStr(data.rate);
        setTransferRateFallbackDate(
          data.isFallbackHoliday ? data.effectiveFromDate : null,
        );
      } catch {
        if (!cancelled) {
          setTransferRateFallbackDate(null);
        }
      }
    }
    void fetchPairRate();
    return () => {
      cancelled = true;
    };
  }, [
    tab,
    sourceAccObj,
    targetAccObj,
    isCrossCurrency,
    transferDate,
    transferCustomRate,
    quickEntryPrefill?.exchangeRate,
  ]);

  const activeCurrencyForInput = tab === "TRANSFER"
    ? sourceAccObj?.currencyCode ?? currencyCode
    : currencyCode;

  const estimatedTargetMinor = useMemo(() => {
    if (
      tab !== "TRANSFER" ||
      amountMinor === null ||
      !sourceAccObj ||
      !targetAccObj
    ) {
      return null;
    }
    if (!isCrossCurrency) return amountMinor;
    const normalized = normalizeRateInput(transferRateStr);
    if (!normalized) return null;
    try {
      return convertMinorWithPairRate(
        amountMinor,
        sourceAccObj.currencyCode,
        targetAccObj.currencyCode,
        sourceAccObj.currencyCode,
        targetAccObj.currencyCode,
        normalized,
      );
    } catch {
      return null;
    }
  }, [
    tab,
    amountMinor,
    sourceAccObj,
    targetAccObj,
    isCrossCurrency,
    transferRateStr,
  ]);

  // Ao alterar a prévia percentual e se "Já pago" estiver marcado, pré-preenche valor a pagar (PD-04)
  useEffect(() => {
    if (
      tab === "EXPENSE" &&
      amountMode === "PERCENTAGE_OF_REVENUE" &&
      settledNow &&
      indexedPreview &&
      !manualIndexedPayOverride
    ) {
      setAmountMinor(
        indexedPreview.computedAmountMinor > 0
          ? indexedPreview.computedAmountMinor
          : null,
      );
    }
  }, [
    tab,
    amountMode,
    settledNow,
    indexedPreview,
    manualIndexedPayOverride,
  ]);

  const isIndexedExpense = tab === "EXPENSE" && amountMode === "PERCENTAGE_OF_REVENUE";

  async function handleSubmit(e?: FormEvent) {
    e?.preventDefault();
    setFormError(null);
    setFieldErrors({});

    if (!isIndexedExpense && (amountMinor === null || amountMinor <= 0)) {
      setFieldErrors({
        amount: "Informe um valor maior que zero para continuar.",
      });
      return;
    }

    if (tab === "TRANSFER") {
      if (amountMinor === null || amountMinor <= 0) {
        setFieldErrors({
          amount: "Informe um valor maior que zero para continuar.",
        });
        return;
      }
      if (!sourceAccountId || !targetAccountId) {
        setFormError("Selecione as contas de origem e destino.");
        return;
      }
      if (sourceAccountId === targetAccountId) {
        setFieldErrors({
          targetAccountId:
            "A conta de destino deve ser diferente da conta de origem.",
        });
        return;
      }
      if (isIntercontext && !description.trim()) {
        setFieldErrors({
          description:
            "Transferências entre contextos diferentes exigem uma descrição ou justificativa.",
        });
        return;
      }
      const normalizedRate = isCrossCurrency
        ? normalizeRateInput(transferRateStr)
        : "1.00000000";
      if (!normalizedRate) {
        setFieldErrors({
          exchangeRate: "Informe uma taxa de conversão positiva válida.",
        });
        return;
      }

      setSubmitting(true);
      try {
        await ledgerApi.createTransfer({
          sourceAccountId,
          targetAccountId,
          sourceAmountMinor: amountMinor,
          targetAmountMinor: estimatedTargetMinor ?? amountMinor,
          exchangeRate: normalizedRate,
          isCustomRate: isCrossCurrency ? transferCustomRate : false,
          transferDate,
          description: description.trim(),
          notes: notes.trim() || null,
        });
        await refreshWorkspace();
        notifyDataChanged();
        closeQuickEntry();
        pushToast({
          tone: "success",
          title: isIntercontext
            ? "Transferência intercontexto registrada"
            : "Transferência registrada",
          message:
            "Saldos atualizados preservando a neutralidade no resultado.",
          action: {
            label: "Ver transferências",
            onClick: () => navigate("/transfers"),
          },
        });
      } catch (err) {
        const h = humanizeUnknownError(err);
        setFormError(h.message);
        setFieldErrors(h.fieldErrors);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Receita ou Despesa
    if (!targetContextId) {
      setFormError("Selecione o contexto financeiro deste lançamento.");
      return;
    }
    if (!description.trim()) {
      setFieldErrors({ description: "Informe uma descrição para o lançamento." });
      return;
    }
    if (!categoryId) {
      setFieldErrors({ categoryId: "Selecione uma categoria." });
      return;
    }
    if (settledNow && !accountId) {
      setFieldErrors({
        accountId: "Selecione a conta onde o valor foi pago ou recebido.",
      });
      return;
    }

    let resolvedIndexation: ExpenseIndexationInput | null = null;
    if (isIndexedExpense) {
      const parsedBps = safeParsePercentageBps(percentageText);
      if (parsedBps === null) {
        setFieldErrors({
          percentage: "Informe um percentual válido entre 0,01% e 100,00%.",
        });
        return;
      }
      if (indexTargetType === "ENTRY" && !baseEntryId) {
        setFieldErrors({
          indexTarget: "Selecione o lançamento de receita base.",
        });
        return;
      }
      if (indexTargetType === "RECURRENCE_RULE" && !baseRecurrenceRuleId) {
        setFieldErrors({
          indexTarget: "Selecione a regra recorrente de receita base.",
        });
        return;
      }
      if (indexTargetType === "CATEGORY" && !baseCategoryId) {
        setFieldErrors({
          indexTarget: "Selecione a categoria de receita base.",
        });
        return;
      }

      resolvedIndexation =
        indexTargetType === "ENTRY"
          ? {
            percentageBps: parsedBps,
            targetType: "ENTRY",
            baseEntryId,
          }
          : indexTargetType === "RECURRENCE_RULE"
          ? {
            percentageBps: parsedBps,
            targetType: "RECURRENCE_RULE",
            baseRecurrenceRuleId,
          }
          : {
            percentageBps: parsedBps,
            targetType: "CATEGORY",
            baseCategoryId,
            baseSubcategoryId: baseSubcategoryId || null,
          };

      if (settledNow && (amountMinor === null || amountMinor <= 0)) {
        setFieldErrors({
          amount:
            "Informe o valor efetivamente pago para liquidar imediatamente (ou altere para A pagar).",
        });
        return;
      }
    }

    if (
      tab === "EXPENSE" &&
      !isIndexedExpense &&
      settledNow &&
      useReserve &&
      selectedReserve
    ) {
      if (!reserveUseMinor || reserveUseMinor <= 0) {
        setFormError("Informe o valor a utilizar da reserva selecionada.");
        return;
      }
      if (reserveUseMinor > selectedReserve.accumulatedBalanceMinor) {
        setFormError(
          "O valor informado excede o saldo acumulado nesta reserva.",
        );
        return;
      }
      if ((amountMinor ?? 0) < reserveUseMinor) {
        setFormError(
          "O valor pago na conta deve ser maior ou igual ao valor retirado da reserva.",
        );
        return;
      }
    }

    const plannedToSend = isIndexedExpense
      ? (indexedPreview?.computedAmountMinor ?? 0)
      : distinctPlannedMinor !== null && distinctPlannedMinor >= 0
      ? distinctPlannedMinor
      : (amountMinor ?? 0);

    setSubmitting(true);
    try {
      let createdEntryId: string;
      let createdWarnings: FinancialWarning[] = [];
      if (
        tab === "EXPENSE" &&
        !isIndexedExpense &&
        settledNow &&
        useReserve &&
        selectedReserve &&
        reserveUseMinor &&
        accountId &&
        amountMinor
      ) {
        const res = await reservesApi.utilizeForExpense(selectedReserve.id, {
          reserveAmountMinor: reserveUseMinor,
          totalSettlementAmountMinor: amountMinor,
          paymentAccountId: accountId,
          settlementDate: actionDate,
          mode: "FINAL",
          notes: notes.trim() || null,
          newExpense: {
            description: description.trim(),
            categoryId,
            subcategoryId: subcategoryId || null,
            competenceDate: competenceDate || actionDate,
            dueDate: actionDate,
            notes: notes.trim() || null,
            closedCycleOverrideReason: closedOverrideReason.trim() || undefined,
          },
        });
        createdEntryId = res.data.entry.id;
      } else {
        const { data: created, warnings: entryWarnings } = await ledgerApi.createEntry(
          targetContextId,
          {
            entryKind: tab,
            description: description.trim(),
            plannedAmountMinor: isIndexedExpense ? undefined : plannedToSend,
            amountMode: isIndexedExpense ? "PERCENTAGE_OF_REVENUE" : "FIXED",
            indexation: resolvedIndexation,
            currencyCode,
            categoryId,
            subcategoryId: subcategoryId || null,
            costCenterId: costCenterId || null,
            expectedAccountId: accountId || null,
            competenceDate: competenceDate || actionDate,
            dueDate: actionDate,
            notes: notes.trim() || null,
            initialStatus: settledNow ? "PENDING" : initialStatus,
            closedCycleOverrideReason: closedOverrideReason.trim() || undefined,
            immediateSettlement:
              settledNow && accountId && amountMinor && amountMinor > 0
                ? {
                  accountId,
                  settledAmountMinor: amountMinor,
                  settlementDate: actionDate,
                }
                : undefined,
          },
        );
        createdEntryId = created.id;
        createdWarnings = entryWarnings ?? [];
      }

      if (attachmentFile) {
        try {
          await ledgerApi.uploadAttachment(createdEntryId, attachmentFile);
        } catch {
          pushToast({
            tone: "warning",
            message:
              "Lançamento salvo, mas não foi possível anexar o comprovante agora.",
          });
        }
      }

      await refreshWorkspace();
      notifyDataChanged();
      closeQuickEntry();
      for (const warn of createdWarnings) {
        if (
          warn.code === "INDEXED_EXPENSE_ZERO_BASE" ||
          warn.code === "INDEXED_EXPENSE_POST_PAYMENT_DIVERGENCE" ||
          warn.code === "FX_RATE_MISSING"
        ) {
          pushToast({
            tone: "warning",
            message: humanizeWarningText(warn),
          });
        }
      }
      pushToast({
        tone: "success",
        title: tab === "INCOME"
          ? "Receita registrada"
          : useReserve && settledNow
          ? "Despesa paga com reserva"
          : "Despesa registrada",
        message: useReserve && settledNow
          ? "Reserva abatida e liquidação registrada sem dupla redução do Saldo Livre."
          : settledNow
          ? "Liquidação confirmada e saldo bancário atualizado."
          : "Obrigação registrada no planejamento do contexto.",
        action: {
          label: "Ver no extrato",
          onClick: () => navigate("/ledger"),
        },
      });
    } catch (err) {
      const h = humanizeUnknownError(err);
      if (h.message.toLowerCase().includes("intervenção excepcional")) {
        setForceClosedReason(true);
      }
      setFormError(h.message);
      setFieldErrors(h.fieldErrors);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Drawer
      open={quickEntryOpen}
      onClose={closeQuickEntry}
      title={
        tab === "TRANSFER"
          ? "Nova Transferência"
          : `Novo Lançamento${
            effectiveContext ? ` · ${effectiveContext.name}` : ""
          }`
      }
      subtitle={
        tab === "TRANSFER"
          ? "Movimentação patrimonial neutra entre contas da organização"
          : "Fluxo rápido sem formulários longos (Ctrl/Cmd + Enter para salvar)"
      }
      footer={
        <>
          <Button variant="secondary" onClick={closeQuickEntry}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            loading={submitting}
            onClick={() => void handleSubmit()}
          >
            {tab === "TRANSFER"
              ? "Confirmar Transferência"
              : settledNow
              ? "Salvar e Liquidar"
              : "Salvar Lançamento"}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
            e.preventDefault();
            void handleSubmit();
          }
        }}
        className="space-y-4"
      >
        {/* Atalho sutil para compras no cartão de crédito (anti-duplicidade DRE/Caixa) */}
        {tab === "EXPENSE" && (
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => {
                closeQuickEntry();
                navigate("/cards?action=purchase");
              }}
              className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--accent-link)] hover:underline cursor-pointer"
            >
              <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Compra no cartão? Registrar no cartão →</span>
            </button>
          </div>
        )}

        {/* Abas de Intenção */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5">
            <span className="text-[12px] font-medium text-[var(--text-secondary)]">
              Tipo de lançamento
            </span>
            <HelpTip topicId="entry.kind" />
          </div>
          <div
            role="tablist"
            aria-label="Tipo de lançamento"
            className="grid grid-cols-3 p-1 bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] rounded-[var(--radius-sm)] gap-1"
          >
          {(
            [
              ["EXPENSE", "Despesa"],
              ["INCOME", "Receita"],
              ["TRANSFER", "Transferência"],
            ] as const
          ).map(([key, label]) => {
            const active = tab === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setTab(key);
                  setFormError(null);
                  setFieldErrors({});
                }}
                className={`py-1.5 text-[13px] font-medium rounded-[4px] transition-colors cursor-pointer ${
                  active
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs border border-[var(--border-hairline)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {label}
              </button>
            );
          })}
          </div>
        </div>

        {/* Seletor explícito de Contexto quando estiver na Visão Consolidada */}
        {(() => {
          const contextHelpTopicId =
            tab === "TRANSFER"
              ? "entry.transferTargetContext"
              : "entry.consolidatedTargetContext";
          return tab !== "TRANSFER" && (isConsolidated || contexts.length > 1) ? (
            <div>
              <LabelWithHelp
                htmlFor="qe-context"
                label="Contexto financeiro destino"
                required
                topicId={contextHelpTopicId}
                labelClassName="block text-[12px] font-medium text-[var(--text-secondary)]"
              />
              <select
                id="qe-context"
                value={targetContextId}
                onChange={(e) => setTargetContextId(e.target.value)}
                className="ledger-input text-[13px]"
              >
                {contexts.map((ctx) => (
                  <option key={ctx.id} value={ctx.id}>
                    {ctx.name} ({ctx.defaultCurrencyCode})
                  </option>
                ))}
              </select>
            </div>
          ) : null;
        })()}

        {/* Seletor 1-clique Valor fixo vs % sobre receita (somente Despesa) */}
        {tab === "EXPENSE" && targetContextId && (
          <IndexedExpenseConfigFields
            contextId={targetContextId}
            currencyCode={currencyCode}
            competenceDate={competenceDate || actionDate}
            allowEntryTarget
            categories={categoriesByContext[targetContextId] ?? []}
            amountMode={amountMode}
            onChangeAmountMode={(nextMode) => {
              setAmountMode(nextMode);
              setManualIndexedPayOverride(false);
              setFieldErrors({});
            }}
            percentageText={percentageText}
            onChangePercentageText={setPercentageText}
            targetType={indexTargetType}
            onChangeTargetType={setIndexTargetType}
            baseEntryId={baseEntryId}
            onChangeBaseEntryId={setBaseEntryId}
            baseRecurrenceRuleId={baseRecurrenceRuleId}
            onChangeBaseRecurrenceRuleId={setBaseRecurrenceRuleId}
            baseCategoryId={baseCategoryId}
            onChangeBaseCategoryId={setBaseCategoryId}
            baseSubcategoryId={baseSubcategoryId}
            onChangeBaseSubcategoryId={setBaseSubcategoryId}
            onPreviewChange={setIndexedPreview}
            percentageError={fieldErrors.percentage}
            targetError={fieldErrors.indexTarget}
            idPrefix="qe-idx"
          />
        )}

        {/* Valor + Atalho Conversor FX */}
        {(!isIndexedExpense || settledNow) && (
          <div>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <CurrencyInput
                  id="qe-amount"
                  label={
                    tab === "TRANSFER"
                      ? "Valor a transferir"
                      : isIndexedExpense
                      ? "Valor pago agora (ajustável se divergir)"
                      : "Valor"
                  }
                  helpId="entry.amount"
                  required
                  size="lg"
                  currencyCode={activeCurrencyForInput}
                  valueMinor={amountMinor}
                  onChangeMinor={(val) => {
                    if (isIndexedExpense) setManualIndexedPayOverride(true);
                    setAmountMinor(val);
                  }}
                  error={fieldErrors.amount}
                  hint={
                    isIndexedExpense
                      ? "Pré-preenchido pela fórmula percentual; edite livremente se o pagamento real diferir."
                      : undefined
                  }
                />
              </div>
              <div className="flex items-center gap-1">
                <Button
                  variant="subtle"
                  size="lg"
                  onClick={() =>
                    openFxConverter({
                      amountMinor: amountMinor ?? undefined,
                      fromCurrency: activeCurrencyForInput,
                    })}
                  title="Abrir conversor interno de moedas"
                  aria-label="Abrir conversor interno de moedas"
                >
                  FX
                </Button>
                <HelpTip topicId="entry.fxConverter" />
              </div>
            </div>
          </div>
        )}

        {tab !== "TRANSFER" ? (
          <>
            {/* 2. Descrição */}
            <div>
              <label
                htmlFor="qe-description"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Descrição{" "}
                <span className="text-[var(--semantic-expense)]">*</span>
              </label>
              <input
                id="qe-description"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  tab === "INCOME"
                    ? "Ex.: Salário mensal, Prestação de serviço"
                    : "Ex.: Energia elétrica, Supermercado"
                }
                className="ledger-input"
              />
              {fieldErrors.description && (
                <p className="mt-1 text-[12px] text-[var(--semantic-expense)]">
                  {fieldErrors.description}
                </p>
              )}
            </div>

            {/* 3. Categoria & Subcategoria (com criação rápida inline - PD-04) */}
            <CategorySubcategorySelector
              contextId={targetContextId}
              contextName={effectiveContext?.name}
              nature={tab === "INCOME" ? "INCOME" : "EXPENSE"}
              categories={mergedTargetCategories}
              categoryId={categoryId}
              subcategoryId={subcategoryId}
              onChangeCategoryId={(nextId) => {
                setCategoryId(nextId);
                setSubcategoryId("");
              }}
              onChangeSubcategoryId={setSubcategoryId}
              onCategoryCreated={registerCreatedQuickCategory}
              categorySelectId="qe-category"
              subcategorySelectId="qe-subcategory"
              categoryLabel="Categoria"
              subcategoryLabel="Subcategoria"
              emptySubcategoryOptionLabel="Geral"
              emptyCategoryOptionLabel={
                rootCategories.length === 0
                  ? "Nenhuma categoria disponível"
                  : undefined
              }
              categoryError={fieldErrors.categoryId}
            />

            {/* 4. Liquidação Imediata vs Previsto + Conta + Data */}
            <div className="p-3 rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]/50 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-[12px] font-medium text-[var(--text-secondary)]">
                    Situação inicial:
                  </span>
                  <HelpTip topicId="entry.settledNow" />
                </div>
                <div className="inline-flex rounded-[var(--radius-xs)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5">
                  <button
                    type="button"
                    onClick={() => setSettledNow(true)}
                    className={`px-2.5 py-1 text-[12px] font-medium rounded-[3px] cursor-pointer ${
                      settledNow
                        ? "bg-[var(--accent-primary)] text-white"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    {tab === "INCOME" ? "Já recebido" : "Já pago"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettledNow(false)}
                    className={`px-2.5 py-1 text-[12px] font-medium rounded-[3px] cursor-pointer ${
                      !settledNow
                        ? "bg-[var(--accent-primary)] text-white"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    {tab === "INCOME" ? "A receber" : "A pagar"}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <LabelWithHelp
                    htmlFor="qe-account"
                    label={settledNow ? "Conta movimentada" : "Conta prevista"}
                    topicId="entry.account"
                    labelClassName="block text-[12px] font-medium text-[var(--text-secondary)]"
                  />
                  <select
                    id="qe-account"
                    value={accountId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setAccountId(nextId);
                      const found = contextAccounts.find((a) =>
                        a.id === nextId
                      );
                      if (found) setCurrencyCode(found.currencyCode);
                    }}
                    className="ledger-input text-[13px]"
                  >
                    {contextAccounts.length === 0 && (
                      <option value="">Sem conta cadastrada</option>
                    )}
                    {contextAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({acc.currencyCode})
                      </option>
                    ))}
                  </select>
                  {fieldErrors.accountId && (
                    <p className="mt-1 text-[12px] text-[var(--semantic-expense)]">
                      {fieldErrors.accountId}
                    </p>
                  )}
                </div>

                <div>
                  <LabelWithHelp
                    htmlFor="qe-action-date"
                    label={
                      settledNow ? "Data da liquidação" : "Data de vencimento"
                    }
                    topicId="entry.dueDateOrSettlementDate"
                    labelClassName="block text-[12px] font-medium text-[var(--text-secondary)]"
                  />
                  <input
                    id="qe-action-date"
                    type="date"
                    value={actionDate}
                    onChange={(e) => setActionDate(e.target.value)}
                    className="ledger-input font-mono-ledger text-[13px]"
                  />
                </div>
              </div>

              {tab === "EXPENSE" &&
                !isIndexedExpense &&
                settledNow &&
                canManageReserves &&
                eligibleReserves.length > 0 && (
                <div className="pt-2.5 border-t border-[var(--border-hairline)] space-y-2.5">
                  <div className="flex items-center gap-1.5">
                    <label className="flex items-center gap-2 text-[12px] font-medium text-[var(--text-primary)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={useReserve}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setUseReserve(checked);
                          if (checked) {
                            const res = selectedReserve ?? eligibleReserves[0];
                            if (res) {
                              setSelectedReserveId(res.id);
                              setReserveUseMinor(
                                Math.min(
                                  res.accumulatedBalanceMinor,
                                  amountMinor ?? res.accumulatedBalanceMinor,
                                ),
                              );
                            }
                          }
                        }}
                        className="accent-[var(--accent-primary)]"
                      />
                      <PiggyBank
                        className="w-3.5 h-3.5 text-[var(--flow-neutral)]"
                        aria-hidden="true"
                      />
                      <span>Pagar utilizando uma reserva financeira</span>
                    </label>
                    <HelpTip topicId="entry.useReserve" />
                  </div>

                  {useReserve && selectedReserve && (
                    <div className="space-y-2 pl-1">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label
                            htmlFor="qe-reserve-id"
                            className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1"
                          >
                            Reserva financeira
                          </label>
                          <select
                            id="qe-reserve-id"
                            value={selectedReserveId}
                            onChange={(e) => {
                              const id = e.target.value;
                              setSelectedReserveId(id);
                              const found = eligibleReserves.find((r) =>
                                r.id === id
                              );
                              if (found) {
                                setReserveUseMinor(
                                  Math.min(
                                    found.accumulatedBalanceMinor,
                                    amountMinor ?? found.accumulatedBalanceMinor,
                                  ),
                                );
                              }
                            }}
                            className="ledger-input text-[12px]"
                          >
                            {eligibleReserves.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.name} (
                                {formatMinor(
                                  r.accumulatedBalanceMinor,
                                  r.currencyCode,
                                )}
                                )
                              </option>
                            ))}
                          </select>
                        </div>

                        <CurrencyInput
                          id="qe-reserve-amount"
                          label="Abatido da reserva"
                          currencyCode={selectedReserve.currencyCode}
                          valueMinor={reserveUseMinor}
                          onChangeMinor={setReserveUseMinor}
                        />
                      </div>

                      {amountMinor !== null && reserveUseMinor !== null && (
                        <p className="flex items-start gap-1.5 text-[11px] text-[var(--text-secondary)]">
                          <ShieldCheck
                            className="w-3.5 h-3.5 text-[var(--semantic-income)] mt-0.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>
                            {amountMinor > reserveUseMinor
                              ? `Pagamento misto: ${
                                formatMinor(
                                  reserveUseMinor,
                                  selectedReserve.currencyCode,
                                )
                              } da reserva + ${
                                formatMinor(
                                  amountMinor - reserveUseMinor,
                                  currencyCode,
                                )
                              } do Saldo Livre.`
                              : "Quitado integralmente pela reserva sem dupla redução no Saldo Livre."}
                          </span>
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Disclosure: Mais opções */}
            <div>
              <button
                type="button"
                onClick={() => setShowMoreOptions((v) => !v)}
                aria-expanded={showMoreOptions}
                className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {showMoreOptions
                  ? <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                  : (
                    <ChevronRight
                      className="w-3.5 h-3.5"
                      aria-hidden="true"
                    />
                  )}
                Mais opções (competência, valor planejado, observações e anexo)
              </button>

              {showMoreOptions && (
                <div className="mt-3 pt-3 border-t border-[var(--border-hairline)] space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <LabelWithHelp
                        htmlFor="qe-competence"
                        label="Data de competência"
                        topicId="entry.competenceDate"
                        labelClassName="block text-[12px] font-medium text-[var(--text-secondary)]"
                      />
                      <input
                        id="qe-competence"
                        type="date"
                        value={competenceDate}
                        onChange={(e) => setCompetenceDate(e.target.value)}
                        className="ledger-input font-mono-ledger text-[13px]"
                      />
                    </div>

                    {!settledNow && (
                      <div>
                        <LabelWithHelp
                          htmlFor="qe-initial-status"
                          label="Estágio"
                          topicId="entry.initialStatus"
                          labelClassName="block text-[12px] font-medium text-[var(--text-secondary)]"
                        />
                        <select
                          id="qe-initial-status"
                          value={initialStatus}
                          onChange={(e) =>
                            setInitialStatus(
                              e.target.value as "PENDING" | "PLANNED",
                            )}
                          className="ledger-input text-[13px]"
                        >
                          <option value="PENDING">Pendente (Obrigação)</option>
                          <option value="PLANNED">Previsto (Orçamento)</option>
                        </select>
                      </div>
                    )}
                  </div>

                  {settledNow && !isIndexedExpense && (
                    <CurrencyInput
                      id="qe-planned-distinct"
                      label="Valor planejado original (opcional se diferente do pago)"
                      helpId="entry.distinctPlannedAmount"
                      currencyCode={currencyCode}
                      valueMinor={distinctPlannedMinor}
                      onChangeMinor={setDistinctPlannedMinor}
                      allowZero
                      hint="Preserva o orçamento inicial para comparar Planejado vs. Realizado."
                    />
                  )}

                  <div>
                    <LabelWithHelp
                      htmlFor="qe-cost-center"
                      label="Centro de custo (opcional)"
                      topicId="entry.costCenter"
                      labelClassName="block text-[12px] font-medium text-[var(--text-secondary)]"
                    />
                    <select
                      id="qe-cost-center"
                      value={costCenterId}
                      onChange={(e) => setCostCenterId(e.target.value)}
                      className="ledger-input text-[13px]"
                    >
                      <option value="">Sem centro de custo</option>
                      {costCenters.map((cc) => (
                        <option key={cc.id} value={cc.id}>
                          {cc.name}
                          {cc.code ? ` (${cc.code})` : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="qe-notes"
                      className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                    >
                      Observações
                    </label>
                    <textarea
                      id="qe-notes"
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Informações adicionais úteis para consulta futura"
                      className="ledger-input min-h-[60px]"
                    />
                  </div>

                  <div>
                    <LabelWithHelp
                      htmlFor="qe-attachment"
                      label="Comprovante (PDF, PNG, JPEG ou WEBP até 10 MB)"
                      topicId="entry.attachment"
                      labelClassName="block text-[12px] font-medium text-[var(--text-secondary)]"
                    />
                    <label
                      htmlFor="qe-attachment"
                      className="flex items-center gap-2 px-3 py-2 border border-dashed border-[var(--border-input)] rounded-[var(--radius-sm)] text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] cursor-pointer"
                    >
                      <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />
                      <span className="truncate">
                        {attachmentFile
                          ? attachmentFile.name
                          : "Selecionar arquivo comprovante"}
                      </span>
                      <input
                        id="qe-attachment"
                        type="file"
                        accept=".pdf,.png,.jpg,.jpeg,.webp"
                        onChange={(e) =>
                          setAttachmentFile(e.target.files?.[0] ?? null)}
                        className="sr-only"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          /* ABA TRANSFERÊNCIA (Intra / Intercontexto + Multimoeda) */
          <>
            <div className="grid grid-cols-1 gap-3">
              <div>
                <label
                  htmlFor="qe-src-account"
                  className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
                >
                  Conta de origem{" "}
                  <span className="text-[var(--semantic-expense)]">*</span>
                </label>
                <select
                  id="qe-src-account"
                  value={sourceAccountId}
                  onChange={(e) => setSourceAccountId(e.target.value)}
                  className="ledger-input text-[13px]"
                >
                  {contexts.map((ctx) => {
                    const accs = (accountsByContext[ctx.id] ?? []).filter(
                      (a) => a.status === "ACTIVE",
                    );
                    if (accs.length === 0) return null;
                    return (
                      <optgroup key={ctx.id} label={ctx.name}>
                        {accs.map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.name} ·{" "}
                            {formatMinor(
                              acc.derivedCurrentBalanceMinor,
                              acc.currencyCode,
                            )}
                          </option>
                        ))}
                      </optgroup>
                    );
                  })}
                </select>
              </div>

              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => {
                    setSourceAccountId(targetAccountId);
                    setTargetAccountId(sourceAccountId);
                  }}
                  aria-label="Inverter contas de origem e destino"
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] text-[var(--text-secondary)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] rounded-[var(--radius-sm)] cursor-pointer hover:text-[var(--text-primary)]"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
                  Inverter contas
                </button>
              </div>

              <div>
                <label
                  htmlFor="qe-dst-account"
                  className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
                >
                  Conta de destino{" "}
                  <span className="text-[var(--semantic-expense)]">*</span>
                </label>
                <select
                  id="qe-dst-account"
                  value={targetAccountId}
                  onChange={(e) => setTargetAccountId(e.target.value)}
                  className="ledger-input text-[13px]"
                >
                  {contexts.map((ctx) => {
                    const accs = (accountsByContext[ctx.id] ?? []).filter(
                      (a) => a.status === "ACTIVE",
                    );
                    if (accs.length === 0) return null;
                    return (
                      <optgroup key={ctx.id} label={ctx.name}>
                        {accs.map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.name} ·{" "}
                            {formatMinor(
                              acc.derivedCurrentBalanceMinor,
                              acc.currencyCode,
                            )}
                          </option>
                        ))}
                      </optgroup>
                    );
                  })}
                </select>
                {fieldErrors.targetAccountId && (
                  <p className="mt-1 text-[12px] text-[var(--semantic-expense)]">
                    {fieldErrors.targetAccountId}
                  </p>
                )}
              </div>
            </div>

            {isIntercontext && (
              <div className="p-3 rounded-[var(--radius-md)] bg-[var(--flow-neutral-bg)] border border-[var(--flow-neutral-border)] text-[12px] text-[var(--flow-neutral)] space-y-1">
                <div className="flex items-center gap-2">
                  <NeutralDreBadge label="Transferência Intercontexto · Neutra no DRE" />
                  <HelpTip topicId="entry.transferTargetContext" />
                </div>
                <p>
                  Esta transferência cruza contextos distintos. Para manter a
                  rastreabilidade patrimonial, o campo descrição abaixo é
                  obrigatório.
                </p>
              </div>
            )}

            {isCrossCurrency && sourceAccObj && targetAccObj && (
              <div className="p-3 rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]/70 space-y-2.5">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-medium text-[var(--text-primary)]">
                    Conversão {sourceAccObj.currencyCode} →{" "}
                    {targetAccObj.currencyCode}
                  </span>
                  <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                    Destino:{" "}
                    {estimatedTargetMinor !== null
                      ? formatMinor(
                        estimatedTargetMinor,
                        targetAccObj.currencyCode,
                      )
                      : "—"}
                  </span>
                </div>

                <div className="text-[12px] text-[var(--text-secondary)]">
                  Taxa aplicada:{" "}
                  <span className="font-mono-ledger text-[var(--text-primary)]">
                    1 {sourceAccObj.currencyCode} ={" "}
                    {formatRateBR(transferRateStr, 4)}{" "}
                    {targetAccObj.currencyCode}
                  </span>
                </div>

                {transferRateFallbackDate && (
                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--semantic-warning)]">
                    <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                    Usando última cotação útil de{" "}
                    {formatCivilDateBR(transferRateFallbackDate)}.
                  </div>
                )}

                <div className="flex items-center gap-1.5">
                  <label className="inline-flex items-center gap-2 text-[12px] text-[var(--text-primary)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={transferCustomRate}
                      onChange={(e) => setTransferCustomRate(e.target.checked)}
                      className="accent-[var(--accent-primary)]"
                    />
                    Informar taxa efetiva negociada
                  </label>
                  <HelpTip topicId="entry.transferCustomRate" />
                </div>

                {transferCustomRate && (
                  <div>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={transferRateStr}
                      onChange={(e) => setTransferRateStr(e.target.value)}
                      placeholder="Ex.: 0.18181818"
                      aria-label="Taxa efetiva de conversão"
                      className="ledger-input font-mono-ledger text-right text-[13px]"
                    />
                    {fieldErrors.exchangeRate && (
                      <p className="mt-1 text-[12px] text-[var(--semantic-expense)]">
                        {fieldErrors.exchangeRate}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="qe-transfer-date"
                  className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
                >
                  Data da transferência
                </label>
                <input
                  id="qe-transfer-date"
                  type="date"
                  value={transferDate}
                  onChange={(e) => setTransferDate(e.target.value)}
                  className="ledger-input font-mono-ledger text-[13px]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="qe-transfer-desc"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                {isIntercontext
                  ? "Descrição / Justificativa"
                  : "Descrição (opcional)"}
                {isIntercontext && (
                  <span className="text-[var(--semantic-expense)] ml-0.5">
                    *
                  </span>
                )}
              </label>
              <input
                id="qe-transfer-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  isIntercontext
                    ? "Ex.: Repasse de caixa empresarial para conta pessoal"
                    : "Ex.: Reserva em poupança, envio para conta global"
                }
                className="ledger-input"
              />
              {fieldErrors.description && (
                <p className="mt-1 text-[12px] text-[var(--semantic-expense)]">
                  {fieldErrors.description}
                </p>
              )}
            </div>
          </>
        )}

        {(isClosedCompetenceCycle || forceClosedReason) && tab !== "TRANSFER" && (
          <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] space-y-2">
            {canOverrideClosedCycle || forceClosedReason ? (
              <>
                <LabelWithHelp
                  htmlFor="qe-closed-override"
                  label="Justificativa da intervenção excepcional em ciclo fechado"
                  required
                  topicId="entry.closedCycleOverrideReason"
                  className="flex items-center gap-1.5"
                  labelClassName="block text-[12px] font-semibold text-[var(--semantic-warning)]"
                />
                <p className="text-[11px] text-[var(--semantic-warning)]">
                  A competência pertence ao ciclo encerrado de{" "}
                  {effectiveCompetenceYear}. O ajuste ficará destacado na
                  auditoria em relação ao retrato original.
                </p>
                <textarea
                  id="qe-closed-override"
                  rows={2}
                  value={closedOverrideReason}
                  onChange={(e) => setClosedOverrideReason(e.target.value)}
                  placeholder="Ex.: Lançamento fiscal extemporâneo de nota localizada na contabilidade"
                  className="ledger-input min-h-[56px] text-[13px]"
                />
              </>
            ) : (
              <p className="text-[12px] text-[var(--semantic-expense)]">
                O ciclo anual de {effectiveCompetenceYear} está fechado. Seu
                perfil não possui permissão para intervenções excepcionais nesta
                competência.
              </p>
            )}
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

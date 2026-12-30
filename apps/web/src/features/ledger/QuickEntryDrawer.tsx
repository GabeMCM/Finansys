import { useRestoreEntry } from "@/features/ledger/useRestoreEntry.tsx";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CreditCard,
  EyeOff,
  Info,
  Landmark,
  Lock,
  Paperclip,
  PiggyBank,
  RotateCcw,
  ShieldCheck,
  Sparkles,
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
  SettlementMode,
} from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { useRouter } from "@/app/router.tsx";
import {
  type ClassificationPrefillResponse,
  costCentersApi,
  currencyApi,
  type FinancialEntryViewDto,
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
import { NeutralDreBadge, ToneBadge } from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import {
  CategorySubcategorySelector,
  useMergedInlineCategories,
} from "@/shared/ui/CategorySubcategorySelector.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { Drawer } from "@/shared/ui/Drawer.tsx";
import { formatEntryDisplayHeader } from "@/shared/ui/entryDisplayLabel.ts";
import { HelpTip, LabelWithHelp } from "@/shared/ui/HelpTip.tsx";
import {
  InlineAccountCreateModal,
  useMergedInlineAccounts,
} from "@/shared/ui/InlineAccountCreateModal.tsx";
import { PaymentMethodSelector } from "@/shared/ui/PaymentMethodSelector.tsx";
import { SafeDeleteConfirmModal } from "@/shared/ui/SafeDeleteConfirmModal.tsx";
import { EditEntryModal } from "@/features/ledger/EditEntryModal.tsx";
import {
  emitReversalFeedbackToasts,
  IgnoreEntryModal,
  isEntryIgnorable,
  ReasonActionModal,
  ReverseEntryModal,
  SettleEntryModal,
} from "@/features/ledger/EntryActionModals.tsx";
import { EntryDetailDrawer } from "@/features/ledger/EntryDetailDrawer.tsx";
import { IndexedExpenseConfigFields } from "@/features/planning/IndexedExpenseConfigFields.tsx";

type DrawerTab = "EXPENSE" | "INCOME" | "TRANSFER";

function formatYearMonthBR(monthKey: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!m) return monthKey;
  return `${m[2]}/${m[1]}`;
}

function formatBpsForInput(percentageBps: number): string {
  return (percentageBps / 100).toFixed(2).replace(".", ",");
}

function isValidClassificationPrefillResponse(
  value: unknown,
): value is ClassificationPrefillResponse {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const rec = value as Record<string, unknown>;
  return (
    typeof rec.state === "string" &&
    Array.isArray(rec.openPendingCandidates)
  );
}

function monthRangeFromCivilDate(
  civilDate: string,
): { monthKey: string; from: string; to: string } | null {
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(civilDate.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, "0");
  const dd = String(lastDay).padStart(2, "0");
  return {
    monthKey: `${m[1]}-${mm}`,
    from: `${m[1]}-${mm}-01`,
    to: `${m[1]}-${mm}-${dd}`,
  };
}

function getEntryRemainingMinor(entry: FinancialEntryViewDto): number {
  return Math.max(
    0,
    entry.remainingAmountMinor ??
      entry.plannedAmountMinor - (entry.settledAmountMinor ?? 0),
  );
}

function humanizeEntryOriginBadge(entry: FinancialEntryViewDto): string {
  if (entry.originType === "RECURRENCE") return "Recorrência";
  if (entry.originType === "COMMITMENT") {
    return entry.commitmentInstallmentNo
      ? `Parcela ${entry.commitmentInstallmentNo}`
      : "Financiamento";
  }
  if (entry.originType === "RECONCILIATION") return "Conferência de saldo";
  return "Previsão";
}

export function QuickEntryDrawer() {
  const { hasPermission } = useAuth();
  const {
    contexts,
    activeContext,
    isConsolidated,
    accountsByContext,
    accountsLoadError,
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
  const { restoreEntry, restoreDialog } = useRestoreEntry();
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
  const [paymentMethodId, setPaymentMethodId] = useState("");
  const [hasActivePaymentMethods, setHasActivePaymentMethods] = useState(false);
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

  // Integração TASK-012, TASK-014 & TASK-015: Auto-preenchimento por classificação + baixa vs complementar/extra
  const [rawPendingMatches, setRawPendingMatches] = useState<
    FinancialEntryViewDto[]
  >([]);
  const [matchAction, setMatchAction] = useState<"MATCH" | "COMPLEMENT" | "EXTRA">("MATCH");
  const [selectedMatchId, setSelectedMatchId] = useState("");
  const [partialSettlementChoice, setPartialSettlementChoice] =
    useState<SettlementMode>("PARTIAL");
  const [unplannedExtraWithoutMatch, setUnplannedExtraWithoutMatch] =
    useState(false);
  const [unplannedExtraClearedHint, setUnplannedExtraClearedHint] =
    useState(false);
  const manualMatchPickRef = useRef(false);
  const [classificationPrefill, setClassificationPrefill] =
    useState<ClassificationPrefillResponse | null>(null);
  const [loadingPrefill, setLoadingPrefill] = useState(false);
  const [prefillRefreshNonce, setPrefillRefreshNonce] = useState(0);
  const [linkedDueDate, setLinkedDueDate] = useState<string | null>(null);
  const [baselineSuggestedAmountMinor, setBaselineSuggestedAmountMinor] =
    useState<number | null>(null);
  const [baselineAmountLabel, setBaselineAmountLabel] = useState<
    "previsto" | "sugerido"
  >("previsto");
  const [lastReferenceAmountMinor, setLastReferenceAmountMinor] = useState<{
    amountMinor: number;
    currencyCode: string;
    label?: string;
  } | null>(null);

  // Modais/drawers inline acionáveis diretamente do banner de duplicidade (TASK-014)
  const [inlineEditEntry, setInlineEditEntry] =
    useState<FinancialEntryViewDto | null>(null);
  const [inlineDetailEntry, setInlineDetailEntry] =
    useState<FinancialEntryViewDto | null>(null);
  const [inlineSettleEntry, setInlineSettleEntry] =
    useState<FinancialEntryViewDto | null>(null);
  const [inlineReverseEntry, setInlineReverseEntry] =
    useState<FinancialEntryViewDto | null>(null);
  const [inlineCancelEntry, setInlineCancelEntry] =
    useState<FinancialEntryViewDto | null>(null);
  const [inlineIgnoreEntry, setInlineIgnoreEntry] =
    useState<FinancialEntryViewDto | null>(null);
  const [inlineDeleteEntry, setInlineDeleteEntry] =
    useState<FinancialEntryViewDto | null>(null);

  // Campos de Transferência
  const [sourceAccountId, setSourceAccountId] = useState("");
  const [targetAccountId, setTargetAccountId] = useState("");
  const [sourcePaymentMethodId, setSourcePaymentMethodId] = useState("");
  const [destinationPaymentMethodId, setDestinationPaymentMethodId] = useState("");
  const [transferDate, setTransferDate] = useState(todayCivilDate());
  const [transferRateStr, setTransferRateStr] = useState("1.00000000");
  const [transferCustomRate, setTransferCustomRate] = useState(false);
  const [transferRateFallbackDate, setTransferRateFallbackDate] = useState<
    string | null
  >(null);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [createAccountOpen, setCreateAccountOpen] = useState(false);

  const wasOpenRef = useRef(false);
  const lastPrefillKeyRef = useRef<string | null>(null);
  const prefillRequestSeqRef = useRef(0);
  const appliedPrefillClassKeyRef = useRef<string | null>(null);
  const amountOriginRef = useRef<"EMPTY" | "MANUAL" | "AUTO_FILLED">("EMPTY");
  const autoFilledModeRef = useRef(false);
  const manualActionDateRef = useRef(false);
  const manualNotesRef = useRef(false);
  const manualCostCenterRef = useRef(false);
  const lastAppliedActionDateDueRef = useRef<string | null>(null);
  const pinnedOpenPrefillRef = useRef<{
    accountId: boolean;
    paymentMethodId: boolean;
    amount: boolean;
  }>({ accountId: false, paymentMethodId: false, amount: false });

  // Inicializa estado somente na abertura (sem descartar campos se refreshWorkspace rodar com o drawer aberto)
  useEffect(() => {
    if (!quickEntryOpen) {
      wasOpenRef.current = false;
      lastPrefillKeyRef.current = null;
      appliedPrefillClassKeyRef.current = null;
      amountOriginRef.current = "EMPTY";
      autoFilledModeRef.current = false;
      manualActionDateRef.current = false;
      manualNotesRef.current = false;
      manualCostCenterRef.current = false;
      lastAppliedActionDateDueRef.current = null;
      pinnedOpenPrefillRef.current = {
        accountId: false,
        paymentMethodId: false,
        amount: false,
      };
      setClassificationPrefill(null);
      setLoadingPrefill(false);
      setLinkedDueDate(null);
      setBaselineSuggestedAmountMinor(null);
      setLastReferenceAmountMinor(null);
      setInlineEditEntry(null);
      setInlineDetailEntry(null);
      setInlineSettleEntry(null);
      setInlineReverseEntry(null);
      setInlineCancelEntry(null);
      setInlineIgnoreEntry(null);
      setInlineDeleteEntry(null);
      return;
    }

    const prefillKey = quickEntryPrefill
      ? JSON.stringify(quickEntryPrefill)
      : "NONE";
    const isAlreadyOpenSamePrefill =
      wasOpenRef.current && lastPrefillKeyRef.current === prefillKey;
    if (isAlreadyOpenSamePrefill) {
      const fallbackCtxId =
        activeContext?.id ??
        contexts.find((c) =>
          (accountsByContext[c.id] ?? []).some((a) => a.status === "ACTIVE")
        )?.id ??
        contexts[0]?.id ??
        "";
      if (fallbackCtxId) {
        setTargetContextId((prev) => prev || fallbackCtxId);
      }
      return;
    }

    wasOpenRef.current = true;
    lastPrefillKeyRef.current = prefillKey;
    appliedPrefillClassKeyRef.current = null;
    pinnedOpenPrefillRef.current = {
      accountId: Boolean(quickEntryPrefill?.accountId),
      paymentMethodId: Boolean(quickEntryPrefill?.paymentMethodId),
      amount:
        quickEntryPrefill?.amountMinor !== undefined &&
        quickEntryPrefill?.amountMinor !== null,
    };
    amountOriginRef.current =
      quickEntryPrefill?.amountMinor !== undefined &&
      quickEntryPrefill?.amountMinor !== null
        ? "MANUAL"
        : "EMPTY";
    autoFilledModeRef.current = false;
    manualActionDateRef.current = false;
    manualNotesRef.current = false;
    manualCostCenterRef.current = false;
    lastAppliedActionDateDueRef.current = null;
    setClassificationPrefill(null);
    setLoadingPrefill(false);
    setLinkedDueDate(null);
    setBaselineSuggestedAmountMinor(null);
    setLastReferenceAmountMinor(null);
    setInlineEditEntry(null);
    setInlineDetailEntry(null);
    setInlineSettleEntry(null);
    setInlineReverseEntry(null);
    setInlineCancelEntry(null);
    setInlineIgnoreEntry(null);
    setInlineDeleteEntry(null);

    const prefillAccount = quickEntryPrefill?.accountId
      ? allOrgAccounts.find((a) => a.id === quickEntryPrefill.accountId)
      : undefined;
    const contextWithAccounts = contexts.find((c) =>
      (accountsByContext[c.id] ?? []).some((a) => a.status === "ACTIVE")
    );
    const initialCtxId =
      (quickEntryPrefill?.contextId &&
          contexts.some((c) => c.id === quickEntryPrefill.contextId)
        ? quickEntryPrefill.contextId
        : undefined) ??
      prefillAccount?.contextId ??
      activeContext?.id ??
      contextWithAccounts?.id ??
      contexts[0]?.id ??
      "";
    const ctxObj = contexts.find((c) => c.id === initialCtxId);
    const today = todayCivilDate(ctxObj?.timezone);
    const ctxAccounts = (accountsByContext[initialCtxId] ?? []).filter(
      (a) => a.status === "ACTIVE",
    );
    const initialAccount =
      (quickEntryPrefill?.accountId
        ? ctxAccounts.find((a) => a.id === quickEntryPrefill.accountId)
        : undefined) ??
      ctxAccounts[0];

    setTab(quickEntryPrefill?.tab ?? "EXPENSE");
    setTargetContextId(initialCtxId);
    setAmountMinor(quickEntryPrefill?.amountMinor ?? null);
    setCurrencyCode(
      quickEntryPrefill?.currencyCode ??
        initialAccount?.currencyCode ??
        ctxObj?.defaultCurrencyCode ??
        "BRL",
    );
    setDescription(quickEntryPrefill?.description ?? "");
    setAccountId(initialAccount?.id ?? "");
    setPaymentMethodId(quickEntryPrefill?.paymentMethodId ?? "");
    setSettledNow(true);
    setCreateAccountOpen(false);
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
    setRawPendingMatches([]);
    setMatchAction("MATCH");
    setSelectedMatchId("");
    setPartialSettlementChoice("PARTIAL");
    setUnplannedExtraWithoutMatch(false);
    setUnplannedExtraClearedHint(false);
    manualMatchPickRef.current = false;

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
      initialAccount?.id ??
      allOrgAccounts[0]?.id ??
      "";
    const dstAcc = quickEntryPrefill?.targetAccountId ??
      allOrgAccounts.find((a) => a.id !== srcAcc)?.id ??
      "";
    setSourceAccountId(srcAcc);
    setTargetAccountId(dstAcc);
    setSourcePaymentMethodId("");
    setDestinationPaymentMethodId("");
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
    if (!quickEntryOpen || !targetContextId || tab === "TRANSFER") {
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
  }, [quickEntryOpen, targetContextId, tab]);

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
  const canCreateAccount = targetContextId
    ? hasPermission(targetContextId, "account:write")
    : false;
  const canUpdateEntry = targetContextId
    ? hasPermission(targetContextId, "entry:update")
    : false;
  const canSettleEntry = targetContextId
    ? hasPermission(targetContextId, "entry:settle")
    : false;
  const canReverseEntry = targetContextId
    ? hasPermission(targetContextId, "entry:reverse")
    : false;
  const canCancelEntry = targetContextId
    ? hasPermission(targetContextId, "entry:cancel")
    : false;
  const canIgnoreEntry = targetContextId
    ? hasPermission(targetContextId, "entry:ignore")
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
        if (list.length > 0) {
          setSelectedReserveId((prev) =>
            list.some((r) => r.id === prev) ? prev : list[0].id
          );
        }
      })
      .catch(() => {
        if (active) setContextReserves([]);
      });
    return () => {
      active = false;
    };
  }, [quickEntryOpen, targetContextId, tab, canManageReserves]);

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

  const {
    accounts: mergedContextAccounts,
    registerCreatedAccount: registerCreatedQuickAccount,
  } = useMergedInlineAccounts(
    targetContextId ? (accountsByContext[targetContextId] ?? []) : [],
  );

  const contextAccounts = useMemo(() => {
    if (!targetContextId) return [];
    return mergedContextAccounts.filter((a) => a.status === "ACTIVE");
  }, [mergedContextAccounts, targetContextId]);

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

  // Ajusta conta e moeda ao trocar perfil ou alternar para "Já pago / Já recebi"
  useEffect(() => {
    if (!targetContextId) return;
    if (accountId === "" && !settledNow) {
      if (effectiveContext && contextAccounts.length === 0) {
        setCurrencyCode(effectiveContext.defaultCurrencyCode);
      }
      return;
    }
    if (!contextAccounts.some((a) => a.id === accountId)) {
      const first = settledNow || accountId !== "" ? contextAccounts[0] : undefined;
      setAccountId(first?.id ?? "");
      if (first) {
        setCurrencyCode(first.currencyCode);
      } else if (effectiveContext) {
        setCurrencyCode(effectiveContext.defaultCurrencyCode);
      }
    }
  }, [targetContextId, contextAccounts, accountId, settledNow, effectiveContext]);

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
  const effectiveCompetenceRefDate = competenceDate || actionDate;
  const matchMonthRange = useMemo(
    () => monthRangeFromCivilDate(effectiveCompetenceRefDate),
    [effectiveCompetenceRefDate],
  );

  const latestContextAccountsRef = useRef(contextAccounts);
  latestContextAccountsRef.current = contextAccounts;
  const latestTargetCategoriesRef = useRef(mergedTargetCategories);
  latestTargetCategoriesRef.current = mergedTargetCategories;
  const latestAccountIdRef = useRef(accountId);
  latestAccountIdRef.current = accountId;
  const latestSettledNowRef = useRef(settledNow);
  latestSettledNowRef.current = settledNow;
  const latestActionDateRef = useRef(actionDate);
  latestActionDateRef.current = actionDate;
  const latestTimezoneRef = useRef(effectiveContext?.timezone);
  latestTimezoneRef.current = effectiveContext?.timezone;

  // Consulta unificada de auto-preenchimento por Categoria/Subcategoria e unicidade mensal (TASK-014 & TASK-015)
  useEffect(() => {
    if (
      !quickEntryOpen ||
      tab === "TRANSFER" ||
      !targetContextId ||
      !categoryId ||
      !matchMonthRange
    ) {
      setClassificationPrefill(null);
      setRawPendingMatches([]);
      setLoadingPrefill(false);
      setLinkedDueDate(null);
      setBaselineSuggestedAmountMinor(null);
      setLastReferenceAmountMinor(null);
      return;
    }

    let active = true;
    const reqSeq = ++prefillRequestSeqRef.current;
    const monthKey = matchMonthRange.monthKey;
    const refreshKey = `${targetContextId}|${tab}|${categoryId}|${subcategoryId || "GERAL"}|${monthKey}#${prefillRefreshNonce}`;

    manualMatchPickRef.current = false;
    setMatchAction("MATCH");
    setPartialSettlementChoice("PARTIAL");
    setUnplannedExtraWithoutMatch(false);
    setUnplannedExtraClearedHint(false);
    setLoadingPrefill(true);

    async function loadPrefill(): Promise<ClassificationPrefillResponse> {
      const localSubObj = subcategoryId
        ? latestTargetCategoriesRef.current.find((c) => c.id === subcategoryId)
        : undefined;
      const fallbackAllowMultiple =
        !subcategoryId || Boolean(localSubObj?.allowMultipleMonthlyEntries);

      try {
        const res = await ledgerApi.getClassificationPrefill(targetContextId, {
          entryKind: tab as EntryKind,
          categoryId,
          subcategoryId: subcategoryId || null,
          competenceMonth: monthKey,
        });
        if (isValidClassificationPrefillResponse(res?.data)) {
          return res.data;
        }
      } catch {
        // Fallback compatível caso ambiente/mock ainda sirva apenas /entries
      }

      const fallbackRes = await ledgerApi.listEntries(targetContextId, {
        entryKind: tab as EntryKind,
        categoryId,
        dateField: "competence",
        from: matchMonthRange!.from,
        to: matchMonthRange!.to,
        status: "PLANNED,PENDING,PARTIALLY_SETTLED,OVERDUE",
        pageSize: 20,
      });
      const fallbackList = Array.isArray(fallbackRes?.data)
        ? fallbackRes.data
        : [];
      const matchingSub = subcategoryId
        ? fallbackList.filter((entry) => entry.subcategoryId === subcategoryId)
        : fallbackList.filter((entry) => !entry.subcategoryId);
      if (matchingSub.length > 0) {
        return {
          state: "OPEN_FORECAST",
          competenceMonth: monthKey,
          allowMultipleMonthlyEntries: fallbackAllowMultiple,
          monthActivitySummary: null,
          openPendingEntry: matchingSub[0],
          openPendingCandidates: matchingSub,
          existingActiveEntry: null,
          suggestion: null,
        };
      }
      return {
        state: "NONE",
        competenceMonth: monthKey,
        allowMultipleMonthlyEntries: fallbackAllowMultiple,
        monthActivitySummary: null,
        openPendingEntry: null,
        openPendingCandidates: [],
        existingActiveEntry: null,
        suggestion: null,
      };
    }

    void loadPrefill()
      .then((data) => {
        if (!active || prefillRequestSeqRef.current !== reqSeq) return;
        setClassificationPrefill(data);
        setLoadingPrefill(false);

        const openCandidates =
          data.state === "OPEN_FORECAST"
            ? data.openPendingCandidates.length > 0
              ? data.openPendingCandidates
              : data.openPendingEntry
              ? [data.openPendingEntry]
              : []
            : [];
        setRawPendingMatches(openCandidates);

        const nextLinkedDue =
          data.state === "OPEN_FORECAST"
            ? (data.openPendingEntry ?? openCandidates[0] ?? null)?.dueDate ?? null
            : data.state === "RECURRENCE_SUGGESTION" ||
                data.state === "HISTORY_SUGGESTION"
            ? data.suggestion?.dueDate ?? null
            : null;
        setLinkedDueDate(nextLinkedDue);

        const isNewClassification = appliedPrefillClassKeyRef.current !== refreshKey;
        if (!isNewClassification) return;
        appliedPrefillClassKeyRef.current = refreshKey;

        const currentAccounts = latestContextAccountsRef.current;
        const currentSettledNow = latestSettledNowRef.current;
        const currentActionDate = latestActionDateRef.current;
        const today = todayCivilDate(latestTimezoneRef.current);
        const subObj = subcategoryId
          ? latestTargetCategoriesRef.current.find((c) => c.id === subcategoryId)
          : undefined;
        const allowMultipleForSelection =
          !subcategoryId ||
          Boolean(
            data.allowMultipleMonthlyEntries ?? subObj?.allowMultipleMonthlyEntries,
          );

        if (data.state === "NONE" || data.state === "SUBCATEGORY_OCCUPIED") {
          setBaselineSuggestedAmountMinor(null);
          setLastReferenceAmountMinor(null);
          if (data.state === "NONE") {
            if (amountOriginRef.current === "AUTO_FILLED") {
              setAmountMinor(null);
              amountOriginRef.current = "EMPTY";
            }
            if (autoFilledModeRef.current) {
              setAmountMode("FIXED");
              setPercentageText("");
              setIndexedPreview(null);
              setManualIndexedPayOverride(false);
              autoFilledModeRef.current = false;
            }
            if (!manualActionDateRef.current && lastAppliedActionDateDueRef.current) {
              setActionDate(today);
              lastAppliedActionDateDueRef.current = null;
            }
          }
          return;
        }

        if (data.state === "OPEN_FORECAST") {
          const target = data.openPendingEntry ?? openCandidates[0] ?? null;
          if (!target) {
            setBaselineSuggestedAmountMinor(null);
            setLastReferenceAmountMinor(null);
            return;
          }
          if (autoFilledModeRef.current) {
            setAmountMode("FIXED");
            setPercentageText("");
            setIndexedPreview(null);
            setManualIndexedPayOverride(false);
            autoFilledModeRef.current = false;
          }
          const rem = getEntryRemainingMinor(target);
          const suggestedMinor = rem > 0 ? rem : target.plannedAmountMinor;
          const isMultipleNewForecast =
            !currentSettledNow &&
            Boolean(subcategoryId) &&
            allowMultipleForSelection;

          if (isMultipleNewForecast) {
            // PD-03 = A / RF-141.3 Caso B: Ao criar nova previsão complementar em subcategoria não única ("Ainda vou pagar/receber"),
            // mantém Valor e vencimento limpos e exibe o previsto aberto apenas como referência discreta.
            setBaselineSuggestedAmountMinor(null);
            if (
              !pinnedOpenPrefillRef.current.amount &&
              amountOriginRef.current === "AUTO_FILLED"
            ) {
              setAmountMinor(null);
              amountOriginRef.current = "EMPTY";
            }
            setLastReferenceAmountMinor(
              suggestedMinor > 0
                ? {
                    amountMinor: suggestedMinor,
                    currencyCode: target.currencyCode,
                    label: "Previsão em aberto neste mês",
                  }
                : null,
            );
          } else {
            setLastReferenceAmountMinor(null);
            setBaselineSuggestedAmountMinor(
              suggestedMinor > 0 ? suggestedMinor : null,
            );
            setBaselineAmountLabel("previsto");

            if (!pinnedOpenPrefillRef.current.amount && suggestedMinor > 0) {
              setAmountMinor(suggestedMinor);
              amountOriginRef.current = "AUTO_FILLED";
            }
          }
          const matchedOpenAcc = target.expectedAccountId
            ? currentAccounts.find((a) => a.id === target.expectedAccountId)
            : undefined;
          if (!pinnedOpenPrefillRef.current.accountId && matchedOpenAcc) {
            setAccountId(matchedOpenAcc.id);
            setCurrencyCode(matchedOpenAcc.currencyCode);
          }
          if (
            !pinnedOpenPrefillRef.current.paymentMethodId &&
            target.expectedPaymentMethodId &&
            matchedOpenAcc &&
            (!pinnedOpenPrefillRef.current.accountId ||
              latestAccountIdRef.current === matchedOpenAcc.id)
          ) {
            setPaymentMethodId(target.expectedPaymentMethodId);
          }
          if (!manualCostCenterRef.current) {
            setCostCenterId(target.costCenterId ?? "");
          }
          if (!manualNotesRef.current) {
            setNotes(isMultipleNewForecast ? "" : (target.notes ?? ""));
          }
          if (
            target.competenceDate &&
            target.competenceDate.slice(0, 7) === monthKey
          ) {
            setCompetenceDate(target.competenceDate);
          }

          // PD-04: Em "Sim, já paguei" ou nova previsão múltipla preserva Hoje; em "Ainda vou pagar" único preenche vencimento
          if (currentSettledNow || isMultipleNewForecast) {
            if (
              !manualActionDateRef.current &&
              lastAppliedActionDateDueRef.current &&
              currentActionDate === lastAppliedActionDateDueRef.current
            ) {
              setActionDate(today);
              lastAppliedActionDateDueRef.current = null;
            }
          } else if (target.dueDate && !manualActionDateRef.current) {
            setActionDate(target.dueDate);
            lastAppliedActionDateDueRef.current = target.dueDate;
          }
          return;
        }

        if (
          (data.state === "RECURRENCE_SUGGESTION" ||
            data.state === "HISTORY_SUGGESTION") &&
          data.suggestion
        ) {
          const sug = data.suggestion;
          const isMultipleHistoryMode =
            Boolean(subcategoryId) &&
            allowMultipleForSelection &&
            data.state === "HISTORY_SUGGESTION";

          if (isMultipleHistoryMode) {
            // PD-03 = A: Em subcategoria não única, pré-preenche apenas Conta, Forma de pagamento e Centro de custo,
            // mantendo o campo Valor limpo e exibindo o último valor apenas como referência discreta.
            setBaselineSuggestedAmountMinor(null);
            if (!pinnedOpenPrefillRef.current.amount && amountOriginRef.current === "AUTO_FILLED") {
              setAmountMinor(null);
              amountOriginRef.current = "EMPTY";
            }
            if (sug.suggestedAmountMinor > 0) {
              setLastReferenceAmountMinor({
                amountMinor: sug.suggestedAmountMinor,
                currencyCode: sug.currencyCode,
                label: sug.referenceYearMonth
                  ? `Último lançamento (${formatYearMonthBR(sug.referenceYearMonth)})`
                  : "Último lançamento",
              });
            } else if (
              data.monthActivitySummary &&
              data.monthActivitySummary.settledCount === 1 &&
              data.monthActivitySummary.totalSettledMinor > 0
            ) {
              setLastReferenceAmountMinor({
                amountMinor: data.monthActivitySummary.totalSettledMinor,
                currencyCode: data.monthActivitySummary.currencyCode,
                label: `Último lançamento em ${formatYearMonthBR(monthKey)}`,
              });
            } else {
              setLastReferenceAmountMinor(null);
            }
          } else {
            setLastReferenceAmountMinor(null);
            setBaselineSuggestedAmountMinor(
              sug.suggestedAmountMinor > 0 ? sug.suggestedAmountMinor : null,
            );
            setBaselineAmountLabel("sugerido");

            if (!pinnedOpenPrefillRef.current.amount) {
              if (sug.suggestedAmountMinor > 0) {
                setAmountMinor(sug.suggestedAmountMinor);
                amountOriginRef.current = "AUTO_FILLED";
              } else if (amountOriginRef.current === "AUTO_FILLED") {
                setAmountMinor(null);
                amountOriginRef.current = "EMPTY";
              }
            }
          }

          const matchedSugAcc = sug.expectedAccountId
            ? currentAccounts.find((a) => a.id === sug.expectedAccountId)
            : undefined;
          if (!pinnedOpenPrefillRef.current.accountId && matchedSugAcc) {
            setAccountId(matchedSugAcc.id);
            setCurrencyCode(matchedSugAcc.currencyCode);
          }
          if (
            !pinnedOpenPrefillRef.current.paymentMethodId &&
            sug.expectedPaymentMethodId &&
            matchedSugAcc &&
            (!pinnedOpenPrefillRef.current.accountId ||
              latestAccountIdRef.current === matchedSugAcc.id)
          ) {
            setPaymentMethodId(sug.expectedPaymentMethodId);
          }
          if (!manualCostCenterRef.current) {
            setCostCenterId(sug.costCenterId ?? "");
          }
          if (!manualNotesRef.current) {
            setNotes(isMultipleHistoryMode ? "" : (sug.notes ?? ""));
          }

          if (
            tab === "EXPENSE" &&
            sug.amountMode === "PERCENTAGE_OF_REVENUE" &&
            sug.indexation
          ) {
            const idx = sug.indexation;
            setAmountMode("PERCENTAGE_OF_REVENUE");
            setPercentageText(formatBpsForInput(idx.percentageBps));
            setIndexTargetType(idx.targetType);
            setBaseEntryId(idx.baseEntryId ?? "");
            setBaseRecurrenceRuleId(idx.baseRecurrenceRuleId ?? "");
            setBaseCategoryId(idx.baseCategoryId ?? "");
            setBaseSubcategoryId(idx.baseSubcategoryId ?? "");
            setManualIndexedPayOverride(false);
            autoFilledModeRef.current = true;
          } else if (autoFilledModeRef.current) {
            setAmountMode("FIXED");
            setPercentageText("");
            setIndexedPreview(null);
            setManualIndexedPayOverride(false);
            autoFilledModeRef.current = false;
          }

          if (currentSettledNow) {
            if (
              !manualActionDateRef.current &&
              lastAppliedActionDateDueRef.current &&
              currentActionDate === lastAppliedActionDateDueRef.current
            ) {
              setActionDate(today);
              lastAppliedActionDateDueRef.current = null;
            }
          } else if (sug.dueDate && !manualActionDateRef.current) {
            setActionDate(sug.dueDate);
            lastAppliedActionDateDueRef.current = sug.dueDate;
          }
        }
      })
      .catch(() => {
        if (!active || prefillRequestSeqRef.current !== reqSeq) return;
        setClassificationPrefill(null);
        setRawPendingMatches([]);
        setLoadingPrefill(false);
        setLinkedDueDate(null);
        setBaselineSuggestedAmountMinor(null);
        setLastReferenceAmountMinor(null);
      });

    return () => {
      active = false;
    };
  }, [
    quickEntryOpen,
    tab,
    targetContextId,
    categoryId,
    subcategoryId,
    matchMonthRange,
    prefillRefreshNonce,
  ]);

  useEffect(() => {
    manualMatchPickRef.current = false;
  }, [subcategoryId]);

  const sortedPendingMatches = useMemo(() => {
    if (
      !quickEntryOpen ||
      tab === "TRANSFER" ||
      !settledNow ||
      isIndexedExpense ||
      !categoryId
    ) {
      return [];
    }

    const filtered = rawPendingMatches.filter((entry) => {
      if (entry.entryKind !== tab) return false;
      if (entry.categoryId !== categoryId) return false;
      if (
        entry.status === "SETTLED" ||
        entry.status === "CANCELLED" ||
        entry.status === "IGNORED" ||
        entry.effectiveStatus === "SETTLED" ||
        entry.effectiveStatus === "CANCELLED" ||
        entry.effectiveStatus === "IGNORED"
      ) {
        return false;
      }
      if (getEntryRemainingMinor(entry) <= 0) return false;
      if (
        matchMonthRange &&
        entry.competenceDate &&
        entry.competenceDate.slice(0, 7) !== matchMonthRange.monthKey
      ) {
        return false;
      }
      if (
        subcategoryId &&
        entry.subcategoryId &&
        entry.subcategoryId !== subcategoryId
      ) {
        return false;
      }
      if (
        useReserve &&
        selectedReserve &&
        entry.currencyCode !== selectedReserve.currencyCode
      ) {
        return false;
      }
      return true;
    });

    const subRank = (entry: FinancialEntryViewDto): number => {
      if (subcategoryId) {
        return entry.subcategoryId === subcategoryId ? 0 : 1;
      }
      return entry.subcategoryId === null ? 0 : 1;
    };

    return [...filtered].sort((a, b) => {
      const rankDiff = subRank(a) - subRank(b);
      if (rankDiff !== 0) return rankDiff;

      const curA = a.currencyCode === currencyCode ? 0 : 1;
      const curB = b.currencyCode === currencyCode ? 0 : 1;
      if (curA !== curB) return curA - curB;

      if (amountMinor !== null && amountMinor > 0) {
        const distA = Math.abs(getEntryRemainingMinor(a) - amountMinor);
        const distB = Math.abs(getEntryRemainingMinor(b) - amountMinor);
        if (distA !== distB) return distA - distB;
      }

      return a.dueDate.localeCompare(b.dueDate);
    });
  }, [
    quickEntryOpen,
    tab,
    settledNow,
    isIndexedExpense,
    categoryId,
    subcategoryId,
    rawPendingMatches,
    matchMonthRange,
    currencyCode,
    amountMinor,
    useReserve,
    selectedReserve,
  ]);

  useEffect(() => {
    if (sortedPendingMatches.length === 0) {
      if (selectedMatchId !== "") setSelectedMatchId("");
      return;
    }
    const stillValid = sortedPendingMatches.some((e) => e.id === selectedMatchId);
    if (!stillValid || !manualMatchPickRef.current) {
      const topId = sortedPendingMatches[0].id;
      if (selectedMatchId !== topId) {
        setSelectedMatchId(topId);
        setPartialSettlementChoice("PARTIAL");
      }
    }
  }, [sortedPendingMatches, selectedMatchId]);

  const selectedMatch = useMemo(
    () => sortedPendingMatches.find((e) => e.id === selectedMatchId) ?? null,
    [sortedPendingMatches, selectedMatchId],
  );

  const selectedSubcategoryObj = useMemo(
    () =>
      subcategoryId
        ? mergedTargetCategories.find((c) => c.id === subcategoryId) ?? null
        : null,
    [subcategoryId, mergedTargetCategories],
  );

  const isMultipleAllowedForSelection =
    !subcategoryId ||
    Boolean(
      classificationPrefill?.allowMultipleMonthlyEntries ??
        selectedSubcategoryObj?.allowMultipleMonthlyEntries,
    );

  const isSingleMonthlySubcategory =
    Boolean(subcategoryId) && !isMultipleAllowedForSelection;

  const isSubcategoryOccupied =
    tab !== "TRANSFER" &&
    isSingleMonthlySubcategory &&
    classificationPrefill?.state === "SUBCATEGORY_OCCUPIED" &&
    Boolean(classificationPrefill.existingActiveEntry);

  const openForecastFallbackEntry =
    classificationPrefill?.state === "OPEN_FORECAST"
      ? classificationPrefill.openPendingEntry ??
        classificationPrefill.openPendingCandidates[0] ??
        null
      : null;

  const isSubcategoryOpenDuplicateUnpaid =
    tab !== "TRANSFER" &&
    isSingleMonthlySubcategory &&
    classificationPrefill?.state === "OPEN_FORECAST" &&
    !settledNow &&
    Boolean(openForecastFallbackEntry);

  const occupiedBlockingEntry: FinancialEntryViewDto | null =
    isSubcategoryOccupied
      ? classificationPrefill?.existingActiveEntry ?? null
      : isSubcategoryOpenDuplicateUnpaid
      ? openForecastFallbackEntry
      : null;

  const isSubmissionBlockedByUniqueness =
    isSubcategoryOccupied || isSubcategoryOpenDuplicateUnpaid;

  const isMatchSelected =
    tab !== "TRANSFER" &&
    !isIndexedExpense &&
    settledNow &&
    sortedPendingMatches.length > 0 &&
    (isSingleMonthlySubcategory || matchAction === "MATCH") &&
    Boolean(selectedMatch);

  const isNewMultipleForecastMode =
    !settledNow && Boolean(subcategoryId) && isMultipleAllowedForSelection;

  const effectiveLinkedDueDate = isNewMultipleForecastMode
    ? null
    : (settledNow && isMatchSelected ? selectedMatch?.dueDate : null) ??
      (isMatchSelected ? linkedDueDate : !settledNow ? linkedDueDate : null);

  // PD-02 = A: "Lançamento extra não previsto" disponível em Geral e em subcategorias não únicas
  const effectiveIsUnplannedExtra =
    tab !== "TRANSFER" &&
    isMultipleAllowedForSelection &&
    !isIndexedExpense &&
    settledNow &&
    ((sortedPendingMatches.length > 0 &&
      (matchAction === "EXTRA" ||
        (matchAction === "COMPLEMENT" && unplannedExtraWithoutMatch))) ||
      (sortedPendingMatches.length === 0 && unplannedExtraWithoutMatch));

  function handleSelectMatchAction(
    nextAction: "MATCH" | "COMPLEMENT" | "EXTRA",
  ) {
    setMatchAction(nextAction);
    if (nextAction !== "MATCH") {
      if (amountOriginRef.current === "AUTO_FILLED") {
        setAmountMinor(null);
        amountOriginRef.current = "EMPTY";
      }
      setBaselineSuggestedAmountMinor(null);
      if (selectedMatch) {
        const refAmt =
          getEntryRemainingMinor(selectedMatch) ||
          selectedMatch.plannedAmountMinor;
        setLastReferenceAmountMinor(
          refAmt > 0
            ? {
                amountMinor: refAmt,
                currencyCode: selectedMatch.currencyCode,
                label: "Previsão em aberto",
              }
            : null,
        );
      }
      if (!manualNotesRef.current) {
        setNotes("");
      }
      if (nextAction === "COMPLEMENT") {
        setUnplannedExtraWithoutMatch(false);
      }
      return;
    }

    setUnplannedExtraWithoutMatch(false);
    setUnplannedExtraClearedHint(false);
    setLastReferenceAmountMinor(null);
    if (selectedMatch) {
      const rem = getEntryRemainingMinor(selectedMatch);
      const suggestedMinor = rem > 0 ? rem : selectedMatch.plannedAmountMinor;
      setBaselineSuggestedAmountMinor(
        suggestedMinor > 0 ? suggestedMinor : null,
      );
      setBaselineAmountLabel("previsto");
      if (amountOriginRef.current !== "MANUAL" && suggestedMinor > 0) {
        setAmountMinor(suggestedMinor);
        amountOriginRef.current = "AUTO_FILLED";
      }
      if (!manualNotesRef.current) {
        setNotes(selectedMatch.notes ?? "");
      }
    }
  }

  const selectedMatchRemainingMinor = selectedMatch
    ? getEntryRemainingMinor(selectedMatch)
    : 0;
  const effectiveSettlementMode: SettlementMode =
    isMatchSelected &&
    amountMinor !== null &&
    amountMinor < selectedMatchRemainingMinor
      ? partialSettlementChoice
      : "FINAL";

  async function handleSubmit(e?: FormEvent) {
    e?.preventDefault();
    setFormError(null);
    setFieldErrors({});

    if (tab !== "TRANSFER" && isSubmissionBlockedByUniqueness) {
      setFormError(
        isSubcategoryOccupied
          ? "Esta subcategoria já possui um lançamento ativo neste mês. Edite o lançamento existente ou use a subcategoria Geral."
          : "Já existe uma previsão em aberto para esta subcategoria neste mês. Selecione \"Sim, já paguei\" para dar baixa nela ou edite a previsão existente.",
      );
      return;
    }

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
            "Transferências entre perfis diferentes exigem uma descrição ou justificativa.",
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
          sourcePaymentMethodId: sourcePaymentMethodId || null,
          destinationPaymentMethodId: destinationPaymentMethodId || null,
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
            ? "Transferência entre perfis registrada"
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
      setFormError("Selecione o perfil financeiro deste lançamento.");
      return;
    }
    if (!categoryId) {
      setFieldErrors({ categoryId: "Selecione uma categoria." });
      return;
    }
    if (settledNow && !accountId) {
      setFieldErrors({
        accountId: tab === "INCOME"
          ? "Selecione em qual conta ou banco o valor entrou."
          : "Selecione de qual conta ou banco o valor saiu.",
      });
      return;
    }
    if (
      settledNow &&
      accountId &&
      hasActivePaymentMethods &&
      !paymentMethodId
    ) {
      setFieldErrors({
        paymentMethodId:
          "Selecione a forma de pagamento utilizada nesta conta (ou clique em + Nova forma).",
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
          paymentMethodId: paymentMethodId || null,
          settlementDate: actionDate,
          mode: isMatchSelected ? effectiveSettlementMode : "FINAL",
          notes: notes.trim() || null,
          ...(isMatchSelected && selectedMatch
            ? { existingEntryId: selectedMatch.id }
            : {
              newExpense: {
                categoryId,
                subcategoryId: subcategoryId || null,
                competenceDate: competenceDate || actionDate,
                dueDate: actionDate,
                notes: notes.trim() || null,
                ...(effectiveIsUnplannedExtra ? { isUnplannedExtra: true } : {}),
                closedCycleOverrideReason: closedOverrideReason.trim() || undefined,
              },
            }),
        });
        createdEntryId = res.data.entry.id;
      } else {
        const { data: created, warnings: entryWarnings } = await ledgerApi.createEntry(
          targetContextId,
          {
            entryKind: tab,
            plannedAmountMinor: isIndexedExpense
              ? undefined
              : isMatchSelected
              ? undefined
              : effectiveIsUnplannedExtra
              ? 0
              : plannedToSend,
            amountMode: isIndexedExpense ? "PERCENTAGE_OF_REVENUE" : "FIXED",
            indexation: resolvedIndexation,
            currencyCode,
            categoryId,
            subcategoryId: subcategoryId || null,
            costCenterId: costCenterId || null,
            expectedAccountId: accountId || null,
            expectedPaymentMethodId: paymentMethodId || null,
            competenceDate: competenceDate || actionDate,
            dueDate: actionDate,
            notes: notes.trim() || null,
            initialStatus: settledNow ? "PENDING" : initialStatus,
            ...(isMatchSelected && selectedMatch
              ? {
                matchPendingEntryId: selectedMatch.id,
                settlementMode: effectiveSettlementMode,
              }
              : {}),
            ...(effectiveIsUnplannedExtra ? { isUnplannedExtra: true } : {}),
            closedCycleOverrideReason: closedOverrideReason.trim() || undefined,
            immediateSettlement:
              settledNow && accountId && amountMinor && amountMinor > 0
                ? {
                  accountId,
                  paymentMethodId: paymentMethodId || null,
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
        title: isMatchSelected
          ? tab === "INCOME"
            ? "Previsão recebida"
            : "Previsão baixada"
          : effectiveIsUnplannedExtra
          ? tab === "INCOME"
            ? "Receita extra registrada"
            : "Lançamento extra registrado"
          : tab === "INCOME"
          ? "Receita registrada"
          : useReserve && settledNow
          ? "Despesa paga com reserva"
          : "Despesa registrada",
        message: isMatchSelected
          ? effectiveSettlementMode === "PARTIAL"
            ? "Pagamento parcial abatido da previsão existente. O saldo restante segue em aberto."
            : "Previsão existente quitada sem duplicar o Previsto do mês."
          : effectiveIsUnplannedExtra
          ? "Registrado apenas em Pago / Realizado sem aumentar o Previsto do mês."
          : useReserve && settledNow
          ? "Reserva abatida e pagamento registrado sem dupla redução do Saldo Livre."
          : settledNow
          ? tab === "INCOME"
            ? "Recebimento confirmado e saldo bancário atualizado."
            : "Pagamento confirmado e saldo bancário atualizado."
          : "Lançamento salvo no planejamento do perfil.",
        action: {
          label: "Ver nos lançamentos",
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

  const hasInlineChildOverlay = Boolean(
    inlineEditEntry ||
      inlineDetailEntry ||
      inlineSettleEntry ||
      inlineReverseEntry ||
      inlineCancelEntry ||
      inlineIgnoreEntry ||
      inlineDeleteEntry,
  );

  const amountAndFxBlock = (!isIndexedExpense || settledNow) && (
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
              amountOriginRef.current = val === null ? "EMPTY" : "MANUAL";
              pinnedOpenPrefillRef.current.amount = false;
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
      {tab !== "TRANSFER" &&
        !isIndexedExpense &&
        baselineSuggestedAmountMinor !== null &&
        amountMinor !== baselineSuggestedAmountMinor && (
          <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
            <span>
              Valor {baselineAmountLabel}:{" "}
              <strong className="font-mono-ledger text-[var(--text-primary)]">
                {formatMinor(
                  baselineSuggestedAmountMinor,
                  activeCurrencyForInput,
                )}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => {
                setAmountMinor(baselineSuggestedAmountMinor);
                amountOriginRef.current = "AUTO_FILLED";
              }}
              className="font-semibold text-[var(--accent-link)] hover:underline cursor-pointer"
            >
              {baselineAmountLabel === "previsto"
                ? "Restaurar valor previsto"
                : "Restaurar valor sugerido"}
            </button>
          </div>
        )}
      {tab !== "TRANSFER" &&
        !isIndexedExpense &&
        baselineSuggestedAmountMinor === null &&
        lastReferenceAmountMinor !== null && (
          <div
            data-testid="last-reference-amount-hint"
            className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]"
          >
            <span>
              {lastReferenceAmountMinor.label ?? "Último lançamento"}:{" "}
              <strong className="font-mono-ledger text-[var(--text-primary)]">
                {formatMinor(
                  lastReferenceAmountMinor.amountMinor,
                  lastReferenceAmountMinor.currencyCode,
                )}
              </strong>
            </span>
            <span className="text-[var(--text-muted)]">
              Valor mantido limpo para digitação
            </span>
          </div>
        )}
    </div>
  );

  return (
    <>
    <Drawer
      open={quickEntryOpen && !hasInlineChildOverlay}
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
            disabled={tab !== "TRANSFER" && isSubmissionBlockedByUniqueness}
            onClick={() => void handleSubmit()}
          >
            {tab === "TRANSFER"
              ? "Confirmar Transferência"
              : settledNow
              ? tab === "INCOME"
                ? "Salvar e Receber"
                : "Salvar e Pagar"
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
                  setUnplannedExtraWithoutMatch(false);
                  setUnplannedExtraClearedHint(false);
                  if (matchAction === "EXTRA") setMatchAction("MATCH");
                  pinnedOpenPrefillRef.current = {
                    accountId: false,
                    paymentMethodId: false,
                    amount: false,
                  };
                  manualActionDateRef.current = false;
                  manualNotesRef.current = false;
                  manualCostCenterRef.current = false;
                  lastAppliedActionDateDueRef.current = null;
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

        {/* Seletor explícito de Perfil Financeiro quando estiver na Visão Consolidada */}
        {(() => {
          const contextHelpTopicId =
            tab === "TRANSFER"
              ? "entry.transferTargetContext"
              : "entry.consolidatedTargetContext";
          return tab !== "TRANSFER" && (isConsolidated || contexts.length > 1) ? (
            <div>
              <LabelWithHelp
                htmlFor="qe-context"
                label="Perfil financeiro destino"
                required
                topicId={contextHelpTopicId}
                labelClassName="block text-[12px] font-medium text-[var(--text-secondary)]"
              />
              <select
                id="qe-context"
                value={targetContextId}
                onChange={(e) => {
                  setTargetContextId(e.target.value);
                  pinnedOpenPrefillRef.current = {
                    accountId: false,
                    paymentMethodId: false,
                    amount: false,
                  };
                  manualActionDateRef.current = false;
                  manualNotesRef.current = false;
                  manualCostCenterRef.current = false;
                  lastAppliedActionDateDueRef.current = null;
                }}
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

        {tab !== "TRANSFER" ? (
          <>
            {/* 1. Categoria & Subcategoria no topo (Top-Down + identificação principal - PD-01 / PD-04) */}
            <div className="space-y-1.5">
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
                  pinnedOpenPrefillRef.current = {
                    accountId: false,
                    paymentMethodId: false,
                    amount: false,
                  };
                  manualActionDateRef.current = false;
                  manualNotesRef.current = false;
                  manualCostCenterRef.current = false;
                  lastAppliedActionDateDueRef.current = null;
                }}
                onChangeSubcategoryId={(nextSubId) => {
                  setSubcategoryId(nextSubId);
                  pinnedOpenPrefillRef.current = {
                    accountId: false,
                    paymentMethodId: false,
                    amount: false,
                  };
                  manualActionDateRef.current = false;
                  manualNotesRef.current = false;
                  manualCostCenterRef.current = false;
                  lastAppliedActionDateDueRef.current = null;
                }}
                onCategoryCreated={registerCreatedQuickCategory}
                categorySelectId="qe-category"
                subcategorySelectId="qe-subcategory"
                categoryLabel="Categoria"
                subcategoryLabel="Subcategoria"
                categoryHelpId="entry.categoryAsTitle"
                subcategoryHelpId="entry.subcategoryMonthlyUniqueness"
                emptySubcategoryOptionLabel="Geral"
                emptyCategoryOptionLabel={
                  rootCategories.length === 0
                    ? "Nenhuma categoria disponível"
                    : undefined
                }
                categoryError={fieldErrors.subcategoryId ?? fieldErrors.categoryId}
              />
              {categoryId && (
                <p className="text-[11px] text-[var(--text-muted)]">
                  Identificação no extrato:{" "}
                  <strong className="text-[var(--text-secondary)]">
                    {(() => {
                      const cat = mergedTargetCategories.find(
                        (c) => c.id === categoryId,
                      );
                      const sub = subcategoryId
                        ? mergedTargetCategories.find(
                            (c) => c.id === subcategoryId,
                          )
                        : undefined;
                      return sub
                        ? `${cat?.name ?? "Categoria"} · ${sub.name}`
                        : (cat?.name ?? "Categoria");
                    })()}
                  </strong>
                </p>
              )}
            </div>

            {/* Banner Contextual Imediato abaixo de Categoria/Subcategoria */}
            {loadingPrefill && !classificationPrefill && (
              <div
                data-testid="classification-prefill-skeleton"
                aria-hidden="true"
                className="p-3 rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] animate-pulse space-y-2"
              >
                <div className="h-3 w-2/3 rounded bg-[var(--border-hairline)]" />
                <div className="h-2.5 w-1/2 rounded bg-[var(--border-hairline)]" />
              </div>
            )}

            {(isSubcategoryOccupied || isSubcategoryOpenDuplicateUnpaid) &&
              occupiedBlockingEntry && (
              <div
                data-testid="subcategory-occupied-banner"
                role="status"
                className="p-3.5 rounded-[var(--radius-md)] border border-[var(--semantic-warning-border)] bg-[var(--semantic-warning-bg)] space-y-2.5"
              >
                <div className="flex items-start gap-2">
                  {isSubcategoryOccupied
                    ? (
                      <Lock
                        className="w-4 h-4 text-[var(--semantic-warning)] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                    )
                    : (
                      <AlertTriangle
                        className="w-4 h-4 text-[var(--semantic-warning)] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                    )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <p className="text-[12px] font-semibold text-[var(--text-primary)] leading-snug">
                        {isSubcategoryOccupied
                          ? `Esta subcategoria já possui um lançamento registrado em ${formatYearMonthBR(
                              classificationPrefill?.competenceMonth ??
                                matchMonthRange?.monthKey ??
                                "",
                            )}`
                          : `Já existe uma previsão em aberto nesta subcategoria em ${formatYearMonthBR(
                              classificationPrefill?.competenceMonth ??
                                matchMonthRange?.monthKey ??
                                "",
                            )}`}
                      </p>
                      <HelpTip topicId="entry.subcategoryMonthlyUniqueness" />
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      {formatEntryDisplayHeader(
                        occupiedBlockingEntry,
                        mergedTargetCategories,
                      ).title}{" "}
                      ·{" "}
                      <strong className="font-mono-ledger text-[var(--text-primary)]">
                        {occupiedBlockingEntry.settledAmountMinor > 0
                          ? `Pago: ${formatMinor(
                              occupiedBlockingEntry.settledAmountMinor,
                              occupiedBlockingEntry.currencyCode,
                            )}`
                          : `Previsto: ${formatMinor(
                              occupiedBlockingEntry.plannedAmountMinor,
                              occupiedBlockingEntry.currencyCode,
                            )}`}
                      </strong>{" "}
                      ·{" "}
                      {occupiedBlockingEntry.lastSettlementDate
                        ? `Em ${formatCivilDateBR(occupiedBlockingEntry.lastSettlementDate)}`
                        : `Vence em ${formatCivilDateBR(occupiedBlockingEntry.dueDate)}`}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      Cada subcategoria aceita apenas 1 lançamento ativo por mês para evitar duplicidade. Para múltiplos lançamentos no mesmo mês, utilize a subcategoria Geral, ative &ldquo;Permitir vários lançamentos no mesmo mês&rdquo; na subcategoria ou ajuste o existente.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pl-6">
                  {isSubcategoryOpenDuplicateUnpaid && (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        setSettledNow(true);
                        if (
                          !manualActionDateRef.current &&
                          lastAppliedActionDateDueRef.current &&
                          actionDate === lastAppliedActionDateDueRef.current
                        ) {
                          setActionDate(todayCivilDate(effectiveContext?.timezone));
                          lastAppliedActionDateDueRef.current = null;
                        }
                        if (!accountId && contextAccounts[0]) {
                          setAccountId(contextAccounts[0].id);
                          setCurrencyCode(contextAccounts[0].currencyCode);
                        }
                      }}
                    >
                      {tab === "INCOME"
                        ? "Dar baixa (Receber agora)"
                        : "Dar baixa (Pagar agora)"}
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="subtle"
                    size="sm"
                    onClick={() => setInlineEditEntry(occupiedBlockingEntry)}
                  >
                    Editar lançamento existente
                  </Button>
                  {isSubcategoryOpenDuplicateUnpaid &&
                    canIgnoreEntry &&
                    isEntryIgnorable(occupiedBlockingEntry) && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        iconLeft={<EyeOff className="w-3.5 h-3.5" aria-hidden="true" />}
                        onClick={() => setInlineIgnoreEntry(occupiedBlockingEntry)}
                      >
                        Ignorar esta previsão
                      </Button>
                    )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setInlineDetailEntry(occupiedBlockingEntry)}
                  >
                    Lançar pagamento complementar / Ver detalhes
                  </Button>
                </div>
              </div>
            )}

            {/* Banner Informativo Discreto para Subcategorias Múltiplas (FEAT-01 / RF-141.2) */}
            {!isSubcategoryOccupied &&
              !isSubcategoryOpenDuplicateUnpaid &&
              Boolean(subcategoryId) &&
              isMultipleAllowedForSelection &&
              classificationPrefill?.monthActivitySummary &&
              classificationPrefill.monthActivitySummary.count > 0 && (() => {
                const summary = classificationPrefill.monthActivitySummary;
                return (
                  <div
                    data-testid="multiple-monthly-summary-banner"
                    role="status"
                    className="p-3 rounded-[var(--radius-sm)] border border-[var(--flow-neutral-border)] bg-[var(--flow-neutral-bg)]/60 flex items-start justify-between gap-2.5"
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <Info
                        className="w-4 h-4 text-[var(--flow-neutral)] shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-[12px] font-medium text-[var(--text-primary)] leading-snug">
                            Você já tem {summary.count}{" "}
                            {summary.count === 1
                              ? "lançamento"
                              : "lançamentos"}{" "}
                            neste mês nesta subcategoria (total{" "}
                            <strong className="font-mono-ledger">
                              {formatMinor(
                                summary.totalSettledMinor,
                                summary.currencyCode,
                              )}
                            </strong>
                            ).
                          </p>
                          <ToneBadge tone="accent">Vários no mês</ToneBadge>
                        </div>
                        <p className="text-[11px] text-[var(--text-secondary)]">
                          {summary.openCount > 0 && summary.settledCount > 0
                            ? `${summary.settledCount} quitado(s) e ${summary.openCount} em aberto. Escolha abaixo entre dar baixa ou criar um lançamento complementar.`
                            : summary.openCount > 0
                            ? `${summary.openCount} previsão(ões) em aberto em ${formatYearMonthBR(
                                classificationPrefill.competenceMonth,
                              )}. ${
                                !settledNow
                                  ? "Você pode registrar uma nova previsão livremente neste mês."
                                  : "Escolha abaixo entre dar baixa ou registrar um novo lançamento complementar."
                              }`
                            : `Referência ${formatYearMonthBR(
                                classificationPrefill.competenceMonth,
                              )} · Esta subcategoria permite vários lançamentos no mesmo mês.`}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        closeQuickEntry();
                        navigate("/ledger");
                      }}
                      className="text-[11px] font-semibold text-[var(--accent-link)] hover:underline cursor-pointer shrink-0 mt-0.5"
                    >
                      Ver no extrato
                    </button>
                  </div>
                );
              })()}

            {/* Card de Baixa Automática em Previsão Existente vs Lançamento Complementar / Extra (TASK-012 / TASK-014 / TASK-015) */}
            {!isSubcategoryOccupied &&
              settledNow &&
              !isIndexedExpense &&
              sortedPendingMatches.length > 0 && (
              <div
                data-testid="pending-match-card"
                className="p-3.5 rounded-[var(--radius-md)] border border-[var(--accent-primary)]/40 bg-[var(--bg-surface-subtle)] space-y-3"
              >
                <div className="space-y-0.5">
                  <div className="flex items-start gap-1.5">
                    <CheckCircle2
                      className="w-4 h-4 text-[var(--accent-primary)] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span className="text-[12px] font-semibold text-[var(--text-primary)] leading-snug flex-1">
                      {sortedPendingMatches.length === 1
                        ? `Encontramos uma previsão em aberto de ${formatMinor(
                            getEntryRemainingMinor(sortedPendingMatches[0]),
                            sortedPendingMatches[0].currencyCode,
                          )} nesta categoria para este mês.`
                        : `Encontramos ${sortedPendingMatches.length} previsões em aberto nesta categoria para este mês.`}
                    </span>
                    <HelpTip topicId="entry.matchPendingOrExtra" />
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)] pl-5">
                    {isSingleMonthlySubcategory
                      ? "Os dados previstos foram preenchidos automaticamente. Confirme para dar baixa sem duplicar o Previsto do mês."
                      : Boolean(subcategoryId)
                      ? "Esta subcategoria aceita vários lançamentos no mês: escolha entre dar baixa na previsão existente ou registrar um novo lançamento complementar."
                      : "Para não duplicar o Previsto do mês, dê baixa na previsão abaixo ou marque como lançamento extra."}
                  </p>
                </div>

                <div className="space-y-2">
                  {/* Opção 1 (padrão): Dar baixa nesta previsão existente */}
                  <div
                    className={`p-2.5 rounded-[var(--radius-sm)] border ${
                      isSingleMonthlySubcategory || matchAction === "MATCH"
                        ? "border-[var(--accent-primary)] bg-[var(--bg-surface)]"
                        : "border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                    }`}
                  >
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="qe-pending-match-action"
                        checked={isSingleMonthlySubcategory || matchAction === "MATCH"}
                        onChange={() => handleSelectMatchAction("MATCH")}
                        className="mt-0.5 accent-[var(--accent-primary)]"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[12px] font-semibold text-[var(--text-primary)]">
                          Dar baixa nesta previsão existente
                        </span>
                        <span className="block text-[11px] text-[var(--text-muted)]">
                          Mantém o Previsto do mês intacto e liquida a previsão encontrada.
                        </span>
                      </span>
                    </label>

                    {(isSingleMonthlySubcategory || matchAction === "MATCH") && (
                      <div className="mt-2.5 pl-6 space-y-2">
                        {sortedPendingMatches.length === 1 && selectedMatch ? (
                          <div className="p-2 rounded-[var(--radius-xs)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[12px] flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-medium text-[var(--text-primary)]">
                                {formatEntryDisplayHeader(
                                  selectedMatch,
                                  mergedTargetCategories,
                                ).title}
                              </span>
                              <span className="text-[11px] text-[var(--text-muted)] ml-1.5">
                                · {humanizeEntryOriginBadge(selectedMatch)} · Vence em{" "}
                                {formatCivilDateBR(selectedMatch.dueDate)}
                              </span>
                              {selectedMatch.effectiveStatus === "OVERDUE" && (
                                <span className="ml-1.5 inline-block px-1.5 py-0.5 text-[10px] font-medium rounded bg-[var(--semantic-expense-bg)] text-[var(--semantic-expense)]">
                                  Vencida
                                </span>
                              )}
                            </div>
                            <span className="font-mono-ledger font-semibold text-[var(--text-primary)] shrink-0">
                              {selectedMatch.settledAmountMinor > 0
                                ? `Restante: ${formatMinor(
                                    getEntryRemainingMinor(selectedMatch),
                                    selectedMatch.currencyCode,
                                  )} (de ${formatMinor(
                                    selectedMatch.plannedAmountMinor,
                                    selectedMatch.currencyCode,
                                  )})`
                                : `Previsto: ${formatMinor(
                                    selectedMatch.plannedAmountMinor,
                                    selectedMatch.currencyCode,
                                  )}`}
                            </span>
                            {canIgnoreEntry && isEntryIgnorable(selectedMatch) && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                iconLeft={<EyeOff className="w-3.5 h-3.5" aria-hidden="true" />}
                                onClick={() => setInlineIgnoreEntry(selectedMatch)}
                              >
                                Ignorar esta previsão
                              </Button>
                            )}
                          </div>
                        ) : (
                          <div
                            className="space-y-1.5"
                            role="radiogroup"
                            aria-label="Escolha qual previsão baixar"
                          >
                            {sortedPendingMatches.map((candidate) => {
                              const candidateRemaining = getEntryRemainingMinor(candidate);
                              const candidateHeader = formatEntryDisplayHeader(
                                candidate,
                                mergedTargetCategories,
                              );
                              const isPicked = candidate.id === selectedMatchId;
                              return (
                                <label
                                  key={candidate.id}
                                  className={`flex items-center justify-between gap-2 p-2 rounded-[var(--radius-xs)] border text-[12px] cursor-pointer ${
                                    isPicked
                                      ? "border-[var(--accent-primary)] bg-[var(--bg-surface-subtle)]"
                                      : "border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                                  }`}
                                >
                                  <span className="flex items-center gap-2 min-w-0">
                                    <input
                                      type="radio"
                                      name="qe-pending-match-entry"
                                      checked={isPicked}
                                      onChange={() => {
                                        manualMatchPickRef.current = true;
                                        setSelectedMatchId(candidate.id);
                                        setPartialSettlementChoice("PARTIAL");
                                        if (matchAction === "MATCH") {
                                          const rem = getEntryRemainingMinor(candidate) || candidate.plannedAmountMinor;
                                          setBaselineSuggestedAmountMinor(rem > 0 ? rem : null);
                                          setBaselineAmountLabel("previsto");
                                          if (amountOriginRef.current !== "MANUAL" && rem > 0) {
                                            setAmountMinor(rem);
                                            amountOriginRef.current = "AUTO_FILLED";
                                          }
                                          const acc = candidate.expectedAccountId
                                            ? contextAccounts.find((a) => a.id === candidate.expectedAccountId)
                                            : undefined;
                                          if (acc) {
                                            setAccountId(acc.id);
                                            setCurrencyCode(acc.currencyCode);
                                          }
                                          if (candidate.expectedPaymentMethodId && acc) {
                                            setPaymentMethodId(candidate.expectedPaymentMethodId);
                                          }
                                        }
                                      }}
                                      className="accent-[var(--accent-primary)]"
                                    />
                                    <span className="truncate">
                                      <strong className="font-medium text-[var(--text-primary)]">
                                        {candidateHeader.title}
                                      </strong>
                                      <span className="text-[11px] text-[var(--text-muted)] ml-1.5">
                                        · {humanizeEntryOriginBadge(candidate)} · Vence{" "}
                                        {formatCivilDateBR(candidate.dueDate)}
                                      </span>
                                      {candidate.effectiveStatus === "OVERDUE" && (
                                        <span className="ml-1.5 inline-block px-1.5 py-0.5 text-[10px] font-medium rounded bg-[var(--semantic-expense-bg)] text-[var(--semantic-expense)]">
                                          Vencida
                                        </span>
                                      )}
                                    </span>
                                  </span>
                                  <span className="font-mono-ledger font-semibold text-[var(--text-primary)] shrink-0">
                                    {formatMinor(candidateRemaining, candidate.currencyCode)}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        )}

                        {selectedMatch &&
                          amountMinor !== null &&
                          amountMinor > 0 &&
                          amountMinor < getEntryRemainingMinor(selectedMatch) && (
                            <div className="p-2.5 rounded-[var(--radius-xs)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] space-y-1.5">
                              <p className="text-[11px] font-semibold text-[var(--semantic-warning)]">
                                Valor informado ({formatMinor(amountMinor, currencyCode)}) é menor que o saldo restante da previsão (
                                {formatMinor(
                                  getEntryRemainingMinor(selectedMatch),
                                  selectedMatch.currencyCode,
                                )}
                                ):
                              </p>
                              <label className="flex items-start gap-2 text-[12px] text-[var(--text-primary)] cursor-pointer">
                                <input
                                  type="radio"
                                  name="qe-match-settlement-mode"
                                  checked={partialSettlementChoice === "PARTIAL"}
                                  onChange={() => setPartialSettlementChoice("PARTIAL")}
                                  className="mt-0.5 accent-[var(--accent-primary)]"
                                />
                                <span>
                                  Abater como pagamento parcial (fica saldo restante de{" "}
                                  <strong className="font-mono-ledger">
                                    {formatMinor(
                                      Math.max(
                                        0,
                                        getEntryRemainingMinor(selectedMatch) - amountMinor,
                                      ),
                                      selectedMatch.currencyCode,
                                    )}
                                  </strong>
                                  )
                                </span>
                              </label>
                              <label className="flex items-start gap-2 text-[12px] text-[var(--text-primary)] cursor-pointer">
                                <input
                                  type="radio"
                                  name="qe-match-settlement-mode"
                                  checked={partialSettlementChoice === "FINAL"}
                                  onChange={() => setPartialSettlementChoice("FINAL")}
                                  className="mt-0.5 accent-[var(--accent-primary)]"
                                />
                                <span>
                                  Quitar totalmente pelo valor pago (encerrar previsão com economia/desconto)
                                </span>
                              </label>
                            </div>
                          )}
                      </div>
                    )}
                  </div>

                  {/* Opção 2a: Novo lançamento complementar (subcategoria não única - PD-02 & PD-03 = A) */}
                  {Boolean(subcategoryId) && isMultipleAllowedForSelection && (
                    <div
                      className={`p-2.5 rounded-[var(--radius-sm)] border ${
                        matchAction === "COMPLEMENT"
                          ? "border-[var(--accent-primary)] bg-[var(--bg-surface)]"
                          : "border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                      }`}
                    >
                      <label className="flex items-start gap-2 cursor-pointer">
                        <input
                          type="radio"
                          name="qe-pending-match-action"
                          checked={matchAction === "COMPLEMENT"}
                          onChange={() => handleSelectMatchAction("COMPLEMENT")}
                          className="mt-0.5 accent-[var(--accent-primary)]"
                        />
                        <span className="min-w-0">
                          <span className="block text-[12px] font-semibold text-[var(--text-primary)]">
                            Registrar novo lançamento complementar neste mês
                          </span>
                          <span className="block text-[11px] text-[var(--text-muted)]">
                            Cria um novo lançamento separado mantendo a previsão em aberto intacta (campo Valor fica limpo para digitação).
                          </span>
                        </span>
                      </label>
                    </div>
                  )}

                  {/* Opção 2b: Lançamento extra sem aumentar o Previsto (Geral - TASK-012) */}
                  {!subcategoryId && (
                    <label
                      className={`flex items-start gap-2 p-2.5 rounded-[var(--radius-sm)] border cursor-pointer ${
                        matchAction === "EXTRA"
                          ? "border-[var(--accent-primary)] bg-[var(--bg-surface)]"
                          : "border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                      }`}
                    >
                      <input
                        type="radio"
                        name="qe-pending-match-action"
                        checked={matchAction === "EXTRA"}
                        onChange={() => handleSelectMatchAction("EXTRA")}
                        className="mt-0.5 accent-[var(--accent-primary)]"
                      />
                      <span className="min-w-0">
                        <span className="block text-[12px] font-semibold text-[var(--text-primary)]">
                          É um lançamento extra (não dar baixa na previsão)
                        </span>
                        <span className="block text-[11px] text-[var(--text-muted)]">
                          Soma apenas no Realizado, sem aumentar o Previsto do mês, mantendo a previsão em aberto.
                        </span>
                      </span>
                    </label>
                  )}
                </div>
              </div>
            )}

            {/* Banner Discreto Caso C: Sugestão da Recorrência ou Histórico */}
            {!isSubcategoryOccupied &&
              !isSubcategoryOpenDuplicateUnpaid &&
              (classificationPrefill?.state === "RECURRENCE_SUGGESTION" ||
                classificationPrefill?.state === "HISTORY_SUGGESTION") &&
              classificationPrefill.suggestion && (() => {
                const isMultipleHistoryBanner =
                  Boolean(subcategoryId) &&
                  isMultipleAllowedForSelection &&
                  classificationPrefill.state === "HISTORY_SUGGESTION";
                return (
                  <div
                    data-testid="classification-suggestion-banner"
                    className="p-2.5 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] flex items-start gap-2"
                  >
                    <Sparkles
                      className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[12px] font-medium text-[var(--text-primary)]">
                          {classificationPrefill.state === "RECURRENCE_SUGGESTION"
                            ? "Sugestão baseada na recorrência ativa"
                            : isMultipleHistoryBanner
                            ? `Conta e forma de pagamento preenchidas com base no último lançamento${
                                classificationPrefill.suggestion.referenceYearMonth
                                  ? ` (${formatYearMonthBR(
                                      classificationPrefill.suggestion.referenceYearMonth,
                                    )})`
                                  : ""
                              }`
                            : `Sugestão baseada no último lançamento${
                                classificationPrefill.suggestion.referenceYearMonth
                                  ? ` (${formatYearMonthBR(
                                      classificationPrefill.suggestion.referenceYearMonth,
                                    )})`
                                  : ""
                              }`}
                        </span>
                        <HelpTip topicId="entry.autofillAndDateRule" />
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {isMultipleHistoryBanner
                          ? "Valor mantido limpo para o novo lançamento complementar — informe o valor desta operação."
                          : "Campos preenchidos automaticamente — ajuste valor, conta ou forma de pagamento livremente."}
                      </p>
                    </div>
                  </div>
                );
              })()}

            {/* 2. Pagamento/Recebimento, Conta/Banco, Data (com regra PD-04) e Forma de Pagamento */}
            <div className="p-3.5 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface-subtle)]/70 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                    {tab === "INCOME" ? "Já recebeu?" : "Já foi pago?"}
                  </span>
                  <HelpTip topicId="entry.settledNow" />
                </div>
                <div className="inline-flex rounded-[var(--radius-xs)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSettledNow(true);
                      setUnplannedExtraClearedHint(false);
                      if (
                        !manualActionDateRef.current &&
                        lastAppliedActionDateDueRef.current &&
                        actionDate === lastAppliedActionDateDueRef.current
                      ) {
                        setActionDate(todayCivilDate(effectiveContext?.timezone));
                        lastAppliedActionDateDueRef.current = null;
                      }
                      if (!accountId && contextAccounts[0]) {
                        setAccountId(contextAccounts[0].id);
                        setCurrencyCode(contextAccounts[0].currencyCode);
                      }
                      if (
                        Boolean(subcategoryId) &&
                        isMultipleAllowedForSelection &&
                        classificationPrefill?.state === "OPEN_FORECAST" &&
                        matchAction === "MATCH" &&
                        openForecastFallbackEntry
                      ) {
                        const rem = getEntryRemainingMinor(
                          openForecastFallbackEntry,
                        );
                        const suggestedMinor =
                          rem > 0
                            ? rem
                            : openForecastFallbackEntry.plannedAmountMinor;
                        setLastReferenceAmountMinor(null);
                        setBaselineSuggestedAmountMinor(
                          suggestedMinor > 0 ? suggestedMinor : null,
                        );
                        setBaselineAmountLabel("previsto");
                        if (
                          !pinnedOpenPrefillRef.current.amount &&
                          amountOriginRef.current !== "MANUAL" &&
                          suggestedMinor > 0
                        ) {
                          setAmountMinor(suggestedMinor);
                          amountOriginRef.current = "AUTO_FILLED";
                        }
                        if (!manualNotesRef.current) {
                          setNotes(openForecastFallbackEntry.notes ?? "");
                        }
                      }
                    }}
                    className={`px-2.5 py-1 text-[12px] font-medium rounded-[3px] cursor-pointer ${
                      settledNow
                        ? "bg-[var(--accent-primary)] text-white"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    {tab === "INCOME" ? "Sim, já recebi" : "Sim, já paguei"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSettledNow(false);
                      if (
                        unplannedExtraWithoutMatch ||
                        matchAction === "EXTRA"
                      ) {
                        setUnplannedExtraWithoutMatch(false);
                        if (matchAction === "EXTRA") setMatchAction("MATCH");
                        setUnplannedExtraClearedHint(true);
                      }
                      const isMultipleOpenForecast =
                        Boolean(subcategoryId) &&
                        isMultipleAllowedForSelection &&
                        classificationPrefill?.state === "OPEN_FORECAST";

                      if (isMultipleOpenForecast) {
                        const refEntry = openForecastFallbackEntry ?? selectedMatch;
                        if (
                          !pinnedOpenPrefillRef.current.amount &&
                          amountOriginRef.current === "AUTO_FILLED"
                        ) {
                          setAmountMinor(null);
                          amountOriginRef.current = "EMPTY";
                        }
                        setBaselineSuggestedAmountMinor(null);
                        if (refEntry) {
                          const refAmt =
                            getEntryRemainingMinor(refEntry) ||
                            refEntry.plannedAmountMinor;
                          setLastReferenceAmountMinor(
                            refAmt > 0
                              ? {
                                  amountMinor: refAmt,
                                  currencyCode: refEntry.currencyCode,
                                  label: "Previsão em aberto neste mês",
                                }
                              : null,
                          );
                        }
                        if (!manualNotesRef.current) {
                          setNotes("");
                        }
                        if (
                          !manualActionDateRef.current &&
                          lastAppliedActionDateDueRef.current &&
                          actionDate === lastAppliedActionDateDueRef.current
                        ) {
                          setActionDate(
                            todayCivilDate(effectiveContext?.timezone),
                          );
                          lastAppliedActionDateDueRef.current = null;
                        }
                      } else if (!manualActionDateRef.current && effectiveLinkedDueDate) {
                        setActionDate(effectiveLinkedDueDate);
                        lastAppliedActionDateDueRef.current = effectiveLinkedDueDate;
                      }
                    }}
                    className={`px-2.5 py-1 text-[12px] font-medium rounded-[3px] cursor-pointer ${
                      !settledNow
                        ? "bg-[var(--accent-primary)] text-white"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    {tab === "INCOME" ? "Ainda vou receber" : "Ainda vou pagar"}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <LabelWithHelp
                      htmlFor="qe-account"
                      label={
                        tab === "INCOME"
                          ? settledNow
                            ? "Conta / Banco de entrada"
                            : "Conta / Banco previsto de entrada"
                          : settledNow
                          ? "Conta / Banco de saída"
                          : "Conta / Banco previsto de saída"
                      }
                      required={settledNow}
                      topicId="entry.account"
                      className="flex items-center gap-1.5 min-w-0"
                      labelClassName="block text-[12px] font-semibold text-[var(--text-primary)] truncate"
                    />
                    {canCreateAccount && targetContextId && (
                      <button
                        type="button"
                        onClick={() => setCreateAccountOpen(true)}
                        aria-label="Cadastrar nova conta bancária"
                        className="text-[11px] font-semibold text-[var(--accent-link)] hover:underline cursor-pointer shrink-0"
                      >
                        + Nova
                      </button>
                    )}
                  </div>
                  <select
                    id="qe-account"
                    value={accountId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      pinnedOpenPrefillRef.current.accountId = false;
                      setAccountId(nextId);
                      const found = contextAccounts.find((a) => a.id === nextId);
                      if (found) {
                        setCurrencyCode(found.currencyCode);
                        if (
                          useReserve &&
                          selectedReserve &&
                          selectedReserve.currencyCode !== found.currencyCode
                        ) {
                          setUseReserve(false);
                          setReserveUseMinor(null);
                        }
                      }
                    }}
                    className="ledger-input text-[13px] font-medium"
                  >
                    {!settledNow && contextAccounts.length > 0 && (
                      <option value="">
                        {tab === "INCOME"
                          ? "Definir depois (no recebimento)"
                          : "Definir depois (no pagamento)"}
                      </option>
                    )}
                    {contextAccounts.length === 0 && (
                      <option value="">Sem conta cadastrada</option>
                    )}
                    {contextAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ·{" "}
                        {formatMinor(
                          acc.derivedCurrentBalanceMinor,
                          acc.currencyCode,
                        )}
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
                      settledNow
                        ? tab === "INCOME"
                          ? "Data do recebimento"
                          : "Data do pagamento"
                        : "Data de vencimento"
                    }
                    topicId="entry.dueDateOrSettlementDate"
                    labelClassName="block text-[12px] font-medium text-[var(--text-secondary)]"
                  />
                  <input
                    id="qe-action-date"
                    type="date"
                    value={actionDate}
                    onChange={(e) => {
                      setActionDate(e.target.value);
                      manualActionDateRef.current = true;
                      lastAppliedActionDateDueRef.current = null;
                    }}
                    className="ledger-input font-mono-ledger text-[13px]"
                  />
                  {settledNow && effectiveLinkedDueDate && (
                    <div
                      data-testid="linked-due-date-hint"
                      className="mt-1 flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-[var(--text-secondary)]"
                    >
                      <span>
                        Vencimento previsto: {formatCivilDateBR(effectiveLinkedDueDate)}
                      </span>
                      {actionDate !== effectiveLinkedDueDate && (
                        <button
                          type="button"
                          onClick={() => {
                            setActionDate(effectiveLinkedDueDate);
                            manualActionDateRef.current = true;
                            lastAppliedActionDateDueRef.current = null;
                          }}
                          className="font-semibold text-[var(--accent-link)] hover:underline cursor-pointer"
                        >
                          Usar vencimento
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {targetContextId && (
                <PaymentMethodSelector
                  contextId={targetContextId}
                  accountId={accountId}
                  accountName={contextAccounts.find((a) => a.id === accountId)?.name}
                  value={paymentMethodId}
                  onChange={(nextPm) => {
                    pinnedOpenPrefillRef.current.paymentMethodId = false;
                    setPaymentMethodId(nextPm);
                    if (fieldErrors.paymentMethodId) {
                      setFieldErrors((prev) => {
                        const next = { ...prev };
                        delete next.paymentMethodId;
                        return next;
                      });
                    }
                  }}
                  label={
                    settledNow
                      ? "Forma de pagamento"
                      : "Forma de pagamento prevista"
                  }
                  required={settledNow}
                  autoSelectDefault={settledNow}
                  allowEmptyOption={!settledNow}
                  emptyOptionLabel={
                    tab === "INCOME"
                      ? "Definir depois (no recebimento)"
                      : "Definir depois (no pagamento)"
                  }
                  helpId="entry.paymentMethod"
                  selectId="qe-payment-method"
                  error={fieldErrors.paymentMethodId}
                  onMethodsLoaded={(list) =>
                    setHasActivePaymentMethods(list.length > 0)}
                />
              )}

              {contextAccounts.length === 0 && targetContextId && (
                <div className="p-2.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-secondary)] space-y-2">
                  <p>
                    {accountsLoadError
                      ? "Não foi possível carregar as contas deste perfil."
                      : "Você ainda não cadastrou uma conta ou carteira neste perfil."}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {canCreateAccount && (
                      <Button
                        type="button"
                        variant="subtle"
                        size="sm"
                        iconLeft={<Landmark className="w-3.5 h-3.5" aria-hidden="true" />}
                        onClick={() => setCreateAccountOpen(true)}
                      >
                        + Cadastrar conta / banco
                      </Button>
                    )}
                    {accountsLoadError && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => void refreshWorkspace()}
                      >
                        Tentar recarregar contas
                      </Button>
                    )}
                  </div>
                </div>
              )}

              {/* Frente 2 (TASK-018, PD-06 = A / PD-07 = A): "Lançamento extra não previsto" em 1º nível */}
              {settledNow &&
                !(
                  sortedPendingMatches.length > 0 &&
                  !subcategoryId &&
                  !isIndexedExpense
                ) && (() => {
                  const isExtraDisabled =
                    isIndexedExpense || isSingleMonthlySubcategory;
                  const isExtraChecked =
                    !isExtraDisabled && unplannedExtraWithoutMatch;
                  const hintText = isIndexedExpense
                    ? "Indisponível para despesa calculada por % da receita."
                    : isSingleMonthlySubcategory
                    ? "Subcategorias únicas aceitam 1 lançamento por mês. Para lançar como extra sem aumentar o Previsto, use a categoria geral (sem subcategoria) ou ative 'Permitir vários lançamentos no mesmo mês' em Categorias."
                    : "Soma apenas no Realizado, sem aumentar o Previsto do mês.";

                  return (
                    <div
                      data-testid="unplanned-extra-first-level"
                      className={`p-2.5 rounded-[var(--radius-sm)] border transition-colors ${
                        isExtraDisabled
                          ? "border-[var(--border-hairline)] bg-[var(--bg-surface)]/70"
                          : isExtraChecked
                          ? "border-[var(--accent-primary)] bg-[var(--accent-primary-subtle)]/55"
                          : "border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <input
                          id="qe-unplanned-extra"
                          type="checkbox"
                          checked={isExtraChecked}
                          disabled={isExtraDisabled}
                          aria-describedby="qe-unplanned-extra-hint"
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setUnplannedExtraClearedHint(false);
                            if (
                              checked &&
                              sortedPendingMatches.length > 0 &&
                              Boolean(subcategoryId) &&
                              isMultipleAllowedForSelection &&
                              matchAction === "MATCH"
                            ) {
                              handleSelectMatchAction("COMPLEMENT");
                            }
                            setUnplannedExtraWithoutMatch(checked);
                          }}
                          className="mt-0.5 accent-[var(--accent-primary)] disabled:cursor-not-allowed cursor-pointer"
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <label
                            htmlFor="qe-unplanned-extra"
                            className={`block text-[12px] font-semibold leading-snug ${
                              isExtraDisabled
                                ? "text-[var(--text-secondary)] cursor-not-allowed"
                                : "text-[var(--text-primary)] cursor-pointer"
                            }`}
                          >
                            Lançamento extra não previsto
                          </label>
                          <p
                            id="qe-unplanned-extra-hint"
                            className="text-[11px] text-[var(--text-secondary)] leading-snug"
                          >
                            {hintText}
                          </p>
                          {isExtraChecked && (
                            <p
                              data-testid="unplanned-extra-zero-planned-badge"
                              className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[var(--radius-xs)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[11px] font-medium text-[var(--accent-link)]"
                            >
                              Previsto ficará {formatMinor(0, currencyCode)} ·
                              entra apenas no Realizado e no saldo da conta.
                            </p>
                          )}
                        </div>
                        <HelpTip topicId="entry.matchPendingOrExtra" />
                      </div>
                    </div>
                  );
                })()}

              {!settledNow &&
                unplannedExtraClearedHint && (
                  <p
                    data-testid="unplanned-extra-cleared-hint"
                    role="status"
                    className="flex items-start gap-1.5 text-[11px] text-[var(--text-secondary)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-xs)] px-2.5 py-1.5"
                  >
                    <Info
                      className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--text-muted)]"
                      aria-hidden="true"
                    />
                    <span>
                      Lançamento extra não previsto vale apenas para pagamentos
                      ou recebimentos já realizados.
                    </span>
                  </p>
                )}
            </div>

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
                  autoFilledModeRef.current = false;
                  if (nextMode === "PERCENTAGE_OF_REVENUE") {
                    setUnplannedExtraWithoutMatch(false);
                    setUnplannedExtraClearedHint(false);
                    if (matchAction === "EXTRA") setMatchAction("MATCH");
                  }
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

            {/* 3. Valor + Atalho Conversor FX */}
            {amountAndFxBlock}

            {/* 4. Reserva Financeira (quando despesa paga) */}
            {tab === "EXPENSE" &&
              !isIndexedExpense &&
              settledNow &&
              canManageReserves &&
              eligibleReserves.length > 0 && (
              <div className="p-3 rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]/50 space-y-2.5">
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
                            if (res.linkedAccountId) {
                              const linkedAcc = contextAccounts.find(
                                (a) => a.id === res.linkedAccountId,
                              );
                              if (linkedAcc) {
                                setAccountId(linkedAcc.id);
                                setCurrencyCode(linkedAcc.currencyCode);
                              }
                            }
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
                              if (found.linkedAccountId) {
                                const linkedAcc = contextAccounts.find(
                                  (a) => a.id === found.linkedAccountId,
                                );
                                if (linkedAcc) {
                                  setAccountId(linkedAcc.id);
                                  setCurrencyCode(linkedAcc.currencyCode);
                                }
                              }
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

                    {selectedReserve.linkedAccountId && (
                      <p className="text-[11px] text-[var(--accent-link)]">
                        Sugestão automática da conta vinculada à reserva ({selectedReserve.linkedAccountName ?? contextAccounts.find((a) => a.id === selectedReserve.linkedAccountId)?.name ?? "conta vinculada"}). Você pode trocar o banco acima livremente.
                      </p>
                    )}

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

            {/* 5. Disclosure: Mais opções */}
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
                {settledNow &&
                !isIndexedExpense &&
                sortedPendingMatches.length === 0 &&
                !effectiveIsUnplannedExtra
                  ? "Mais opções (mês de referência, centro de custo, valor previsto, observações e anexo)"
                  : "Mais opções (mês de referência, centro de custo, observações e anexo)"}
              </button>

              {showMoreOptions && (
                <div className="mt-3 pt-3 border-t border-[var(--border-hairline)] space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <LabelWithHelp
                        htmlFor="qe-competence"
                        label="Mês de referência (Resultado / DRE)"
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
                          label="Tipo de previsão"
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
                          <option value="PENDING">
                            Conta confirmada (desconta do Saldo Livre)
                          </option>
                          <option value="PLANNED">
                            Apenas previsão futura (não trava saldo hoje)
                          </option>
                        </select>
                      </div>
                    )}
                  </div>

                  {settledNow && !isIndexedExpense && sortedPendingMatches.length === 0 && (
                    <div className="space-y-2.5">
                      {effectiveIsUnplannedExtra ? (
                        <p
                          data-testid="more-options-extra-planned-note"
                          className="text-[12px] text-[var(--text-secondary)] p-2.5 rounded-[var(--radius-xs)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)]"
                        >
                          Como este lançamento está marcado como extra não previsto, o Previsto ficará{" "}
                          <strong className="tabular-nums text-[var(--text-primary)]">
                            {formatMinor(0, currencyCode)}
                          </strong>
                          .
                        </p>
                      ) : (
                        <CurrencyInput
                          id="qe-planned-distinct"
                          label="Valor previsto original (opcional se diferente do pago)"
                          helpId="entry.distinctPlannedAmount"
                          currencyCode={currencyCode}
                          valueMinor={distinctPlannedMinor}
                          onChangeMinor={setDistinctPlannedMinor}
                          allowZero
                          hint="Preserva o orçamento inicial para comparar Previsto vs. Realizado."
                        />
                      )}
                    </div>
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
                      onChange={(e) => {
                        manualCostCenterRef.current = true;
                        setCostCenterId(e.target.value);
                      }}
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
                      onChange={(e) => {
                        manualNotesRef.current = true;
                        setNotes(e.target.value);
                      }}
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
            {amountAndFxBlock}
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <PaymentMethodSelector
                  accountId={sourceAccountId}
                  value={sourcePaymentMethodId}
                  onChange={setSourcePaymentMethodId}
                  label="Forma na saída (opcional)"
                  allowEmptyOption
                  emptyOptionLabel="Não informar"
                  helpId="transfer.paymentMethods"
                  selectId="qe-src-pm"
                  compact
                />
                <PaymentMethodSelector
                  accountId={targetAccountId}
                  value={destinationPaymentMethodId}
                  onChange={setDestinationPaymentMethodId}
                  label="Forma na entrada (opcional)"
                  allowEmptyOption
                  emptyOptionLabel="Não informar"
                  helpId="transfer.paymentMethods"
                  selectId="qe-dst-pm"
                  compact
                />
              </div>
            </div>

            {isIntercontext && (
              <div className="p-3 rounded-[var(--radius-md)] bg-[var(--flow-neutral-bg)] border border-[var(--flow-neutral-border)] text-[12px] text-[var(--flow-neutral)] space-y-1">
                <div className="flex items-center gap-2">
                  <NeutralDreBadge label="Transferência entre Perfis · Apenas troca de conta" />
                  <HelpTip topicId="entry.transferTargetContext" />
                </div>
                <p>
                  Esta transferência cruza perfis financeiros distintos sem alterar lucro nem gastos. Para manter a rastreabilidade patrimonial, o campo descrição abaixo é obrigatório.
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
                  label="Motivo para alterar um ano já encerrado"
                  required
                  topicId="entry.closedCycleOverrideReason"
                  className="flex items-center gap-1.5"
                  labelClassName="block text-[12px] font-semibold text-[var(--semantic-warning)]"
                />
                <p className="text-[11px] text-[var(--semantic-warning)]">
                  O mês de referência pertence ao planejamento anual encerrado de{" "}
                  {effectiveCompetenceYear}. O ajuste ficará destacado no histórico de auditoria.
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

      {targetContextId && (
        <InlineAccountCreateModal
          open={createAccountOpen}
          contextId={targetContextId}
          contextName={effectiveContext?.name}
          defaultCurrencyCode={effectiveContext?.defaultCurrencyCode ?? currencyCode}
          contextTimezone={effectiveContext?.timezone}
          onClose={() => setCreateAccountOpen(false)}
          onCreated={(created) => {
            registerCreatedQuickAccount(created);
            setAccountId(created.id);
            setCurrencyCode(created.currencyCode);
            setFieldErrors((prev) => {
              const next = { ...prev };
              delete next.accountId;
              return next;
            });
          }}
        />
      )}
    </Drawer>

    <EditEntryModal
      entry={inlineEditEntry}
      categories={mergedTargetCategories}
      accounts={mergedContextAccounts}
      contextTimezone={effectiveContext?.timezone}
      canDelete={canCancelEntry}
      onClose={() => setInlineEditEntry(null)}
      onRequestDelete={(entry) => {
        setInlineEditEntry(null);
        setInlineDeleteEntry(entry as FinancialEntryViewDto);
      }}
      onRequestReverse={(entry) => {
        setInlineEditEntry(null);
        setInlineReverseEntry(entry as FinancialEntryViewDto);
      }}
      onSuccess={() => {
        setInlineEditEntry(null);
        appliedPrefillClassKeyRef.current = null;
        setPrefillRefreshNonce((n) => n + 1);
        void refreshWorkspace();
        notifyDataChanged();
      }}
    />

    <EntryDetailDrawer
      entry={inlineDetailEntry}
      categories={mergedTargetCategories}
      accounts={mergedContextAccounts}
      canSettle={canSettleEntry}
      canReverse={canReverseEntry}
      canCancel={canCancelEntry}
      canIgnore={canIgnoreEntry}
      canAttach={canUpdateEntry}
      canCreateEntry={Boolean(targetContextId)}
      canUpdateEntry={canUpdateEntry}
      onDivergenceResolved={() => {
        appliedPrefillClassKeyRef.current = null;
        setPrefillRefreshNonce((n) => n + 1);
        void refreshWorkspace();
        notifyDataChanged();
      }}
      onClose={() => setInlineDetailEntry(null)}
      onRequestSettle={(entry) => {
        setInlineDetailEntry(null);
        setInlineSettleEntry(entry as FinancialEntryViewDto);
      }}
      onRequestEdit={canUpdateEntry
        ? (entry) => {
          setInlineDetailEntry(null);
          setInlineEditEntry(entry as FinancialEntryViewDto);
        }
        : undefined}
      onRequestReverse={(entry) => {
        setInlineDetailEntry(null);
        setInlineReverseEntry(entry as FinancialEntryViewDto);
      }}
      onRequestCancel={(entry) => {
        setInlineDetailEntry(null);
        setInlineCancelEntry(entry as FinancialEntryViewDto);
      }}
      onRequestIgnore={(entry) => {
        setInlineDetailEntry(null);
        setInlineIgnoreEntry(entry as FinancialEntryViewDto);
      }}
      onRequestRestore={(entry) => {
        void restoreEntry(entry.id)
          .then((restored) => {
            if (!restored) return;
            setInlineDetailEntry(null);
            pushToast({
              tone: "success",
              message: "Previsão restaurada com sucesso.",
            });
            appliedPrefillClassKeyRef.current = null;
            setPrefillRefreshNonce((n) => n + 1);
            void refreshWorkspace();
            notifyDataChanged();
          })
          .catch((err) => {
            pushToast({
              tone: "error",
              message: humanizeUnknownError(err).message,
            });
          });
      }}
      onRequestDelete={canCancelEntry
        ? (entry) => {
          setInlineDetailEntry(null);
          setInlineDeleteEntry(entry as FinancialEntryViewDto);
        }
        : undefined}
    />

    <SettleEntryModal
      entry={inlineSettleEntry}
      accounts={mergedContextAccounts}
      contextTimezone={effectiveContext?.timezone}
      canManageReserves={canManageReserves}
      onClose={() => setInlineSettleEntry(null)}
      onSuccess={() => {
        setInlineSettleEntry(null);
        appliedPrefillClassKeyRef.current = null;
        setPrefillRefreshNonce((n) => n + 1);
        void refreshWorkspace();
        notifyDataChanged();
      }}
    />

    <SafeDeleteConfirmModal
      open={Boolean(inlineDeleteEntry)}
      entityLabel="lançamento"
      itemName={
        inlineDeleteEntry
          ? formatEntryDisplayHeader(
              inlineDeleteEntry,
              mergedTargetCategories,
            ).title
          : ""
      }
      itemSummary={
        inlineDeleteEntry
          ? formatMinor(
              inlineDeleteEntry.plannedAmountMinor,
              inlineDeleteEntry.currencyCode,
            )
          : undefined
      }
      blockedReason={
        inlineDeleteEntry && inlineDeleteEntry.settledAmountMinor > 0
          ? `Este lançamento já possui pagamento/recebimento ativo no valor de ${formatMinor(
              inlineDeleteEntry.settledAmountMinor,
              inlineDeleteEntry.currencyCode,
            )}.`
          : null
      }
      alternatives={
        inlineDeleteEntry
          ? [
              ...(inlineDeleteEntry.settledAmountMinor > 0 && canReverseEntry
                ? [
                    {
                      label:
                        inlineDeleteEntry.entryKind === "INCOME"
                          ? "Desfazer recebimento"
                          : "Desfazer pagamento",
                      icon: (
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      ),
                      onClick: () => setInlineReverseEntry(inlineDeleteEntry),
                    },
                  ]
                : []),
              ...(inlineDeleteEntry.settledAmountMinor === 0 && canCancelEntry
                ? [
                    {
                      label: "Cancelar mantendo histórico",
                      variant: "subtle" as const,
                      onClick: () => setInlineCancelEntry(inlineDeleteEntry),
                    },
                  ]
                : []),
            ]
          : []
      }
      onClose={() => setInlineDeleteEntry(null)}
      onConfirmDelete={async () => {
        if (!inlineDeleteEntry) return;
        await ledgerApi.deleteEntry(inlineDeleteEntry.id);
        pushToast({
          tone: "success",
          message: "Lançamento excluído definitivamente.",
        });
        appliedPrefillClassKeyRef.current = null;
        setPrefillRefreshNonce((n) => n + 1);
        await refreshWorkspace();
        notifyDataChanged();
      }}
    />

    <ReverseEntryModal
      entry={inlineReverseEntry}
      accounts={
        inlineReverseEntry
          ? (accountsByContext[inlineReverseEntry.contextId] ?? contextAccounts)
          : contextAccounts
      }
      canCancel={canCancelEntry}
      onClose={() => setInlineReverseEntry(null)}
      onSuccess={async (result) => {
        if (inlineReverseEntry) {
          emitReversalFeedbackToasts(
            pushToast,
            inlineReverseEntry,
            result,
            accountsByContext[inlineReverseEntry.contextId] ?? contextAccounts,
          );
        }
        appliedPrefillClassKeyRef.current = null;
        setPrefillRefreshNonce((n) => n + 1);
        await refreshWorkspace();
        notifyDataChanged();
      }}
    />

    <ReasonActionModal
      open={Boolean(inlineCancelEntry)}
      title="Cancelar lançamento"
      subtitle="Lançamentos cancelados saem da projeção futura e permanecem no histórico."
      confirmLabel="Confirmar cancelamento"
      placeholder="Ex.: Despesa descontinuada pelo fornecedor"
      danger
      onClose={() => setInlineCancelEntry(null)}
      onConfirm={async (reason, override) => {
        if (!inlineCancelEntry) return;
        await ledgerApi.cancelEntry(inlineCancelEntry.id, {
          reason,
          closedCycleOverrideReason: override,
        });
        pushToast({
          tone: "success",
          message: "Lançamento cancelado com histórico preservado.",
        });
        appliedPrefillClassKeyRef.current = null;
        setPrefillRefreshNonce((n) => n + 1);
        await refreshWorkspace();
        notifyDataChanged();
      }}
    />

    <IgnoreEntryModal
      entry={inlineIgnoreEntry}
      onClose={() => setInlineIgnoreEntry(null)}
      onSuccess={async (updated) => {
        setSelectedMatchId("");
        setMatchAction("MATCH");
        manualMatchPickRef.current = false;
        appliedPrefillClassKeyRef.current = null;
        setPrefillRefreshNonce((n) => n + 1);
        await refreshWorkspace();
        notifyDataChanged();
        pushToast({
          tone: "info",
          message: "Previsão ignorada (não ocorreu).",
          durationMs: 7000,
          action: {
            label: "Desfazer",
            onClick: () => {
              void restoreEntry(updated.id)
                .then((restored) => {
                  if (!restored) return;
                  pushToast({
                    tone: "success",
                    message: "Previsão restaurada com sucesso.",
                  });
                  appliedPrefillClassKeyRef.current = null;
                  setPrefillRefreshNonce((n) => n + 1);
                  void refreshWorkspace();
                  notifyDataChanged();
                })
                .catch((err) => {
                  pushToast({
                    tone: "error",
                    message: humanizeUnknownError(err).message,
                  });
                });
            },
          },
        });
      }}
    />
      {restoreDialog}
    </>
  );
}

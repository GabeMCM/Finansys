import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  CurrencyDto,
  FinancialAccountDto,
  FinancialContextDto,
  FinancialWarning,
} from "@finance/contracts";
import type { CategoryViewDto } from "@/shared/api/services.ts";
import { sessionState } from "@/shared/api/httpClient.ts";
import {
  contextsApi,
  currencyApi,
  ledgerApi,
} from "@/shared/api/services.ts";
import { useAuth } from "./AuthProvider.tsx";

export type ContextSelection = string | "CONSOLIDATED";

export interface QuickEntryPrefill {
  tab?: "EXPENSE" | "INCOME" | "TRANSFER";
  contextId?: string;
  accountId?: string;
  amountMinor?: number;
  currencyCode?: string;
  targetAmountMinor?: number;
  targetCurrencyCode?: string;
  exchangeRate?: string;
  isCustomRate?: boolean;
  sourceAccountId?: string;
  targetAccountId?: string;
  description?: string;
}

export interface FxConverterPrefill {
  amountMinor?: number;
  fromCurrency?: string;
  toCurrency?: string;
  date?: string;
}

interface FinanceWorkspaceContextValue {
  contexts: FinancialContextDto[];
  selectedContextId: ContextSelection;
  activeContext: FinancialContextDto | null;
  isConsolidated: boolean;
  setSelectedContextId: (next: ContextSelection) => void;
  accountsByContext: Record<string, FinancialAccountDto[]>;
  accountsLoadError: boolean;
  activeContextAccounts: FinancialAccountDto[];
  allOrgAccounts: FinancialAccountDto[];
  upsertAccountInContext: (
    contextId: string,
    account: FinancialAccountDto,
  ) => void;
  categoriesByContext: Record<string, CategoryViewDto[]>;
  activeContextCategories: CategoryViewDto[];
  upsertCategoryInContext: (contextId: string, category: CategoryViewDto) => void;
  currencies: CurrencyDto[];
  warnings: FinancialWarning[];
  dismissWarnings: () => void;
  syncReserveWarnings: (
    scopeContextId: string | "CONSOLIDATED",
    incomingReserveWarnings: FinancialWarning[],
  ) => void;
  loadingWorkspace: boolean;
  dataRevision: number;
  refreshWorkspace: () => Promise<void>;
  notifyDataChanged: () => void;
  quickEntryOpen: boolean;
  quickEntryPrefill: QuickEntryPrefill | null;
  openQuickEntry: (prefill?: QuickEntryPrefill) => void;
  closeQuickEntry: () => void;
  fxConverterOpen: boolean;
  fxConverterPrefill: FxConverterPrefill | null;
  openFxConverter: (prefill?: FxConverterPrefill) => void;
  closeFxConverter: () => void;
}

const FinanceWorkspaceContext = createContext<
  FinanceWorkspaceContextValue | null
>(null);

export function FinanceWorkspaceProvider(
  { children }: { children: ReactNode },
) {
  const { status, activeOrganization, singleKeyShortcutsEnabled } = useAuth();
  const [contexts, setContexts] = useState<FinancialContextDto[]>([]);
  const [selectedContextId, setSelectedContextId] = useState<ContextSelection>(
    "",
  );
  const [accountsByContext, setAccountsByContext] = useState<
    Record<string, FinancialAccountDto[]>
  >({});
  const [accountsLoadError, setAccountsLoadError] = useState(false);
  const [categoriesByContext, setCategoriesByContext] = useState<
    Record<string, CategoryViewDto[]>
  >({});
  const [currencies, setCurrencies] = useState<CurrencyDto[]>([]);
  const [warnings, setWarnings] = useState<FinancialWarning[]>([]);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [dataRevision, setDataRevision] = useState(0);

  const [quickEntryOpen, setQuickEntryOpen] = useState(false);
  const [quickEntryPrefill, setQuickEntryPrefill] = useState<
    QuickEntryPrefill | null
  >(null);

  const [fxConverterOpen, setFxConverterOpen] = useState(false);
  const [fxConverterPrefill, setFxConverterPrefill] = useState<
    FxConverterPrefill | null
  >(null);

  const openQuickEntry = useCallback((prefill?: QuickEntryPrefill) => {
    setQuickEntryPrefill(prefill ?? null);
    setQuickEntryOpen(true);
  }, []);

  const closeQuickEntry = useCallback(() => {
    setQuickEntryOpen(false);
    setQuickEntryPrefill(null);
  }, []);

  const openFxConverter = useCallback((prefill?: FxConverterPrefill) => {
    setFxConverterPrefill(prefill ?? null);
    setFxConverterOpen(true);
  }, []);

  const closeFxConverter = useCallback(() => {
    setFxConverterOpen(false);
    setFxConverterPrefill(null);
  }, []);

  const dismissWarnings = useCallback(() => {
    setWarnings([]);
  }, []);

  const syncReserveWarnings = useCallback(
    (
      scopeContextId: string | "CONSOLIDATED",
      incomingReserveWarnings: FinancialWarning[],
    ) => {
      const onlyReserveCodes = incomingReserveWarnings.filter(
        (w) =>
          w.code === "UNCOVERED_RESERVE_ACCOUNT" ||
          w.code === "UNCOVERED_RESERVE_CONTEXT",
      );
      setWarnings((prev) => {
        const preserved = prev.filter((w) => {
          const isReserveWarn =
            w.code === "UNCOVERED_RESERVE_ACCOUNT" ||
            w.code === "UNCOVERED_RESERVE_CONTEXT";
          if (!isReserveWarn) return true;
          if (scopeContextId === "CONSOLIDATED") return false;
          return w.contextId !== undefined && w.contextId !== scopeContextId;
        });
        return [...preserved, ...onlyReserveCodes];
      });
    },
    [],
  );

  const notifyDataChanged = useCallback(() => {
    setDataRevision((r) => r + 1);
  }, []);

  const upsertAccountInContext = useCallback(
    (contextId: string, account: FinancialAccountDto) => {
      setAccountsByContext((prev) => {
        const list = prev[contextId] ?? [];
        const existingIdx = list.findIndex((a) => a.id === account.id);
        const nextList = existingIdx >= 0
          ? list.map((a, i) => (i === existingIdx ? account : a))
          : [...list, account];
        return {
          ...prev,
          [contextId]: nextList,
        };
      });
    },
    [],
  );

  const upsertCategoryInContext = useCallback(
    (contextId: string, category: CategoryViewDto) => {
      setCategoriesByContext((prev) => {
        const list = prev[contextId] ?? [];
        const existingIdx = list.findIndex((c) => c.id === category.id);
        const nextList = existingIdx >= 0
          ? list.map((c, i) => (i === existingIdx ? category : c))
          : [...list, category];
        nextList.sort((a, b) => {
          const orderDiff = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
          if (orderDiff !== 0) return orderDiff;
          return a.name.localeCompare(b.name, "pt-BR");
        });
        return {
          ...prev,
          [contextId]: nextList,
        };
      });
    },
    [],
  );

  // Escuta avisos financeiros retornados em meta.warnings das requisições
  useEffect(() => {
    return sessionState.onWarnings((incoming) => {
      setWarnings((prev) => {
        const merged = [...prev];
        for (const w of incoming) {
          const idx = merged.findIndex(
            (existing) =>
              existing.code === w.code &&
              existing.contextId === w.contextId &&
              existing.accountId === w.accountId,
          );
          if (idx >= 0) {
            merged[idx] = w;
          } else {
            merged.push(w);
          }
        }
        return merged;
      });
    });
  }, []);

  const refreshWorkspace = useCallback(async () => {
    if (status !== "authenticated" || !activeOrganization) {
      setContexts([]);
      setAccountsByContext({});
      setCategoriesByContext({});
      return;
    }

    setLoadingWorkspace(true);
    setAccountsLoadError(false);
    try {
      const [ctxRes, curRes] = await Promise.all([
        contextsApi.list({ includeArchived: false }),
        currencyApi.listCurrencies().catch(() => ({ data: [] as CurrencyDto[] })),
      ]);

      const activeContexts = ctxRes.data;
      setContexts(activeContexts);
      if (curRes.data.length > 0) {
        setCurrencies(curRes.data);
      }

      setSelectedContextId((prev) => {
        if (prev === "CONSOLIDATED") return prev;
        if (prev && activeContexts.some((c) => c.id === prev)) return prev;
        return activeContexts[0]?.id ?? "";
      });

      let anyAccountError = false;
      const accEntries = await Promise.all(
        activeContexts.map(async (ctx) => {
          try {
            const res = await ledgerApi.listAccounts(ctx.id, {
              includeArchived: true,
            });
            return [ctx.id, res.data] as const;
          } catch {
            anyAccountError = true;
            return [ctx.id, null] as const;
          }
        }),
      );

      const catEntries = await Promise.all(
        activeContexts.map(async (ctx) => {
          try {
            const res = await contextsApi.listCategories(ctx.id, {
              includeInactive: false,
              includeUsageCounts: false,
            });
            return [ctx.id, res.data] as const;
          } catch {
            return [ctx.id, [] as CategoryViewDto[]] as const;
          }
        }),
      );

      setAccountsLoadError(anyAccountError);
      setAccountsByContext((prev) => {
        const next: Record<string, FinancialAccountDto[]> = {};
        for (const [ctxId, data] of accEntries) {
          next[ctxId] = data !== null ? data : (prev[ctxId] ?? []);
        }
        return next;
      });
      setCategoriesByContext(Object.fromEntries(catEntries));
    } catch {
      setAccountsLoadError(true);
    } finally {
      setLoadingWorkspace(false);
    }
  }, [status, activeOrganization]);

  const prevOrgIdRef = useRef<string | null>(null);

  // Limpa gavetas e recarrega dados somente ao sair da sessão ou trocar de organização
  useEffect(() => {
    const currentOrgId = activeOrganization?.id ?? null;
    if (status === "unauthenticated") {
      prevOrgIdRef.current = null;
      setQuickEntryOpen(false);
      setFxConverterOpen(false);
      setWarnings([]);
      setSelectedContextId("");
      return;
    }
    if (
      prevOrgIdRef.current !== null &&
      currentOrgId !== null &&
      prevOrgIdRef.current !== currentOrgId
    ) {
      setQuickEntryOpen(false);
      setFxConverterOpen(false);
      setWarnings([]);
      setSelectedContextId("");
    }
    if (currentOrgId !== null) {
      prevOrgIdRef.current = currentOrgId;
    }
    void refreshWorkspace();
  }, [activeOrganization?.id, status, refreshWorkspace]);

  // Atalhos globais seguros (N para Novo Lançamento, Alt+C para Conversor FX)
  useEffect(() => {
    if (status !== "authenticated") return;

    function handleGlobalKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isEditingText = tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        Boolean(target?.isContentEditable);

      if (e.altKey && (e.key === "c" || e.key === "C")) {
        e.preventDefault();
        setFxConverterOpen((open) => !open);
        return;
      }

      if (
        singleKeyShortcutsEnabled &&
        !isEditingText &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        (e.key === "n" || e.key === "N")
      ) {
        const hasModalOpen = Boolean(document.querySelector('[aria-modal="true"]'));
        if (!hasModalOpen) {
          e.preventDefault();
          openQuickEntry();
        }
      }
    }

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [status, singleKeyShortcutsEnabled, openQuickEntry]);

  const isConsolidated = selectedContextId === "CONSOLIDATED";
  const activeContext = useMemo(() => {
    if (isConsolidated) return null;
    return contexts.find((c) => c.id === selectedContextId) ?? contexts[0] ??
      null;
  }, [contexts, selectedContextId, isConsolidated]);

  const activeContextAccounts = useMemo(() => {
    if (!activeContext) return [];
    return (accountsByContext[activeContext.id] ?? []).filter(
      (a) => a.status === "ACTIVE",
    );
  }, [accountsByContext, activeContext]);

  const allOrgAccounts = useMemo(() => {
    return Object.values(accountsByContext)
      .flat()
      .filter((a) => a.status === "ACTIVE");
  }, [accountsByContext]);

  const activeContextCategories = useMemo(() => {
    if (!activeContext) return [];
    return categoriesByContext[activeContext.id] ?? [];
  }, [categoriesByContext, activeContext]);

  const value = useMemo(
    () => ({
      contexts,
      selectedContextId,
      activeContext,
      isConsolidated,
      setSelectedContextId,
      accountsByContext,
      accountsLoadError,
      activeContextAccounts,
      allOrgAccounts,
      upsertAccountInContext,
      categoriesByContext,
      activeContextCategories,
      upsertCategoryInContext,
      currencies,
      warnings,
      dismissWarnings,
      syncReserveWarnings,
      loadingWorkspace,
      dataRevision,
      refreshWorkspace,
      notifyDataChanged,
      quickEntryOpen,
      quickEntryPrefill,
      openQuickEntry,
      closeQuickEntry,
      fxConverterOpen,
      fxConverterPrefill,
      openFxConverter,
      closeFxConverter,
    }),
    [
      contexts,
      selectedContextId,
      activeContext,
      isConsolidated,
      accountsByContext,
      accountsLoadError,
      activeContextAccounts,
      allOrgAccounts,
      upsertAccountInContext,
      categoriesByContext,
      activeContextCategories,
      upsertCategoryInContext,
      currencies,
      warnings,
      dismissWarnings,
      syncReserveWarnings,
      loadingWorkspace,
      dataRevision,
      refreshWorkspace,
      notifyDataChanged,
      quickEntryOpen,
      quickEntryPrefill,
      openQuickEntry,
      closeQuickEntry,
      fxConverterOpen,
      fxConverterPrefill,
      openFxConverter,
      closeFxConverter,
    ],
  );

  return (
    <FinanceWorkspaceContext.Provider value={value}>
      {children}
    </FinanceWorkspaceContext.Provider>
  );
}

export function useFinanceWorkspace(): FinanceWorkspaceContextValue {
  const ctx = useContext(FinanceWorkspaceContext);
  if (!ctx) {
    throw new Error(
      "useFinanceWorkspace deve ser utilizado dentro de FinanceWorkspaceProvider",
    );
  }
  return ctx;
}

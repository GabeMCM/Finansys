import {
  createContext,
  type MouseEvent,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

export const APP_ROUTES = {
  FIRST_ACCESS: "/first-access",
  OVERVIEW: "/overview",
  CONSOLIDATED: "/reports/consolidated",
  DASHBOARD: "/dashboard",
  REPORTS_DRE: "/reports/dre",
  REPORTS_CASH_FLOW: "/reports/cash-flow",
  REPORTS_ANNUAL_COMPARISON: "/reports/annual-comparison",
  REPORTS_CONSOLIDATED: "/reports/consolidated",
  LEDGER: "/ledger",
  ACCOUNTS: "/accounts",
  ACCOUNT_RECONCILE: "/accounts/:accountId/reconcile",
  CARDS: "/cards",
  CARD_INVOICE_DETAIL: "/cards/invoices/:invoiceId",
  CARD_SCOPED_INVOICE_DETAIL: "/cards/:cardId/invoices/:invoiceId",
  TRANSFERS: "/transfers",
  RESERVES: "/reserves",
  RECURRENCES: "/planning/recurrences",
  ANNUAL_CYCLES: "/planning/cycles",
  CYCLE_CLOSURE: "/planning/cycles/:year/closure",
  COMMITMENTS: "/planning/commitments",
  PROJECTIONS: "/planning/projections",
  SIMULATIONS: "/planning/simulations",
  CURRENCIES: "/currencies",
  CONTEXTS: "/settings/contexts",
  CATEGORIES: "/settings/categories",
  COST_CENTERS: "/settings/cost-centers",
  TEAM: "/settings/team",
  PROFILE: "/settings/profile",
  AUDIT: "/audit",
} as const;

export function cardInvoicePath(invoiceId: string, cardId?: string): string {
  if (cardId) {
    return `/cards/${encodeURIComponent(cardId)}/invoices/${encodeURIComponent(invoiceId)}`;
  }
  return `/cards/invoices/${encodeURIComponent(invoiceId)}`;
}

interface RouterContextValue {
  pathname: string;
  search: string;
  navigate: (to: string, options?: { replace?: boolean }) => void;
}

const RouterContext = createContext<RouterContextValue | null>(null);

export function RouterProvider({ children }: { children: ReactNode }) {
  const [locationState, setLocationState] = useState(() => ({
    pathname: window.location.pathname || "/",
    search: window.location.search || "",
  }));

  useEffect(() => {
    const onPopState = () => {
      setLocationState({
        pathname: window.location.pathname || "/",
        search: window.location.search || "",
      });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const navigate = useCallback(
    (to: string, options?: { replace?: boolean }) => {
      const url = new URL(to, window.location.origin);
      if (options?.replace) {
        window.history.replaceState(null, "", url.pathname + url.search);
      } else {
        window.history.pushState(null, "", url.pathname + url.search);
      }
      setLocationState({
        pathname: url.pathname,
        search: url.search,
      });
    },
    [],
  );

  const value = useMemo(
    () => ({
      pathname: locationState.pathname,
      search: locationState.search,
      navigate,
    }),
    [locationState.pathname, locationState.search, navigate],
  );

  return (
    <RouterContext.Provider value={value}>{children}</RouterContext.Provider>
  );
}

export function useRouter(): RouterContextValue {
  const ctx = useContext(RouterContext);
  if (!ctx) {
    throw new Error("useRouter deve ser utilizado dentro de RouterProvider");
  }
  return ctx;
}

export function matchRoute(
  pathname: string,
  pattern: string,
): Record<string, string> | null {
  const pathParts = pathname.replace(/\/+$/, "").split("/").filter(Boolean);
  const patternParts = pattern.replace(/\/+$/, "").split("/").filter(Boolean);

  if (pathParts.length !== patternParts.length) return null;

  const params: Record<string, string> = {};
  for (let i = 0; i < patternParts.length; i++) {
    const pat = patternParts[i];
    const actual = pathParts[i];
    if (pat.startsWith(":")) {
      params[pat.slice(1)] = decodeURIComponent(actual);
    } else if (pat !== actual) {
      return null;
    }
  }
  return params;
}

export function AppLink({
  to,
  children,
  className = "",
  onClick,
  ariaLabel,
  ariaCurrent,
}: {
  to: string;
  children: ReactNode;
  className?: string;
  onClick?: () => void;
  ariaLabel?: string;
  ariaCurrent?: "page" | undefined;
}) {
  const { navigate } = useRouter();

  function handleClick(e: MouseEvent<HTMLAnchorElement>) {
    if (
      e.defaultPrevented ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey ||
      e.button !== 0
    ) {
      return;
    }
    e.preventDefault();
    onClick?.();
    navigate(to);
  }

  return (
    <a
      href={to}
      onClick={handleClick}
      className={className}
      aria-label={ariaLabel}
      aria-current={ariaCurrent}
    >
      {children}
    </a>
  );
}

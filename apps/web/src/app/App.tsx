import { useEffect } from "react";
import { Loader2 } from "lucide-react";
import { AuthProvider, useAuth } from "@/app/providers/AuthProvider.tsx";
import { FinanceWorkspaceProvider } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { ThemeProvider } from "@/app/providers/ThemeProvider.tsx";
import { ToastProvider } from "@/app/providers/ToastProvider.tsx";
import { UiScaleProvider } from "@/app/providers/UiScaleProvider.tsx";
import { matchRoute, RouterProvider, useRouter } from "@/app/router.tsx";
import { AppShell } from "@/shared/layout/AppShell.tsx";
import { AcceptInvitePage } from "@/features/auth/AcceptInvitePage.tsx";
import { FirstAccessPasswordPage } from "@/features/auth/FirstAccessPasswordPage.tsx";
import {
  ForgotPasswordPage,
  ResetPasswordPage,
} from "@/features/auth/ForgotResetPasswordPage.tsx";
import { LoginPage } from "@/features/auth/LoginPage.tsx";
import { RegisterPage } from "@/features/auth/RegisterPage.tsx";
import { AccountsPage } from "@/features/accounts/AccountsPage.tsx";
import { ReconciliationPage } from "@/features/accounts/ReconciliationPage.tsx";
import { AuditLogPage } from "@/features/audit/AuditLogPage.tsx";
import { CreditCardsPage } from "@/features/cards/CreditCardsPage.tsx";
import { InvoiceDetailPage } from "@/features/cards/InvoiceDetailPage.tsx";
import { CurrenciesPage } from "@/features/currencies/CurrenciesPage.tsx";
import { LedgerPage } from "@/features/ledger/LedgerPage.tsx";
import { OverviewPage } from "@/features/overview/OverviewPage.tsx";
import { AnnualCyclesPage } from "@/features/planning/AnnualCyclesPage.tsx";
import { CommitmentsPage } from "@/features/planning/CommitmentsPage.tsx";
import { CycleClosurePage } from "@/features/planning/CycleClosurePage.tsx";
import { ProjectionsSimulatorPage } from "@/features/planning/ProjectionsSimulatorPage.tsx";
import { RecurrencesPage } from "@/features/planning/RecurrencesPage.tsx";
import { ReservesPage } from "@/features/reserves/ReservesPage.tsx";
import { AnnualComparisonPage } from "@/features/reporting/AnnualComparisonPage.tsx";
import { CashFlowPage } from "@/features/reporting/CashFlowPage.tsx";
import { ConsolidatedAnalyticsPage } from "@/features/reporting/ConsolidatedAnalyticsPage.tsx";
import { DreReportPage } from "@/features/reporting/DreReportPage.tsx";
import { ExecutiveDashboardPage } from "@/features/reporting/ExecutiveDashboardPage.tsx";
import { CategoriesPage } from "@/features/settings/CategoriesPage.tsx";
import { ContextsCategoriesPage } from "@/features/settings/ContextsCategoriesPage.tsx";
import { CostCentersPage } from "@/features/settings/CostCentersPage.tsx";
import { ProfileSettingsPage } from "@/features/settings/ProfileSettingsPage.tsx";
import { TeamPermissionsPage } from "@/features/settings/TeamPermissionsPage.tsx";
import { TransfersPage } from "@/features/transfers/TransfersPage.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";

const WIDE_ROUTES = new Set([
  "/planning/cycles",
  "/reports/dre",
  "/ledger",
  "/reports/cash-flow",
  "/reports/annual-comparison",
  "/reports/consolidated",
  "/consolidated",
]);

function AuthenticatedRoutes() {
  const { pathname, navigate } = useRouter();

  useEffect(() => {
    if (
      pathname === "/" ||
      pathname === "/login" ||
      pathname === "/register" ||
      pathname === "/first-access"
    ) {
      navigate("/overview", { replace: true });
    } else if (pathname === "/consolidated") {
      navigate("/reports/consolidated", { replace: true });
    }
  }, [pathname, navigate]);

  const inviteMatch = matchRoute(pathname, "/invite/:token");
  if (inviteMatch) {
    return <AcceptInvitePage token={inviteMatch.token} />;
  }

  const reconcileMatch = matchRoute(pathname, "/accounts/:accountId/reconcile");
  const closureMatch = matchRoute(pathname, "/planning/cycles/:year/closure");
  const cardInvoiceMatch = matchRoute(pathname, "/cards/invoices/:invoiceId");
  const cardScopedInvoiceMatch = matchRoute(
    pathname,
    "/cards/:cardId/invoices/:invoiceId",
  );

  let page: React.ReactNode;
  if (reconcileMatch) {
    page = <ReconciliationPage accountId={reconcileMatch.accountId} />;
  } else if (cardInvoiceMatch) {
    page = <InvoiceDetailPage invoiceId={cardInvoiceMatch.invoiceId} />;
  } else if (cardScopedInvoiceMatch) {
    page = <InvoiceDetailPage invoiceId={cardScopedInvoiceMatch.invoiceId} />;
  } else if (pathname === "/cards") {
    page = <CreditCardsPage />;
  } else if (closureMatch) {
    page = <CycleClosurePage year={Number(closureMatch.year)} />;
  } else if (pathname === "/planning/recurrences") {
    page = <RecurrencesPage />;
  } else if (pathname === "/planning/cycles") {
    page = <AnnualCyclesPage />;
  } else if (pathname === "/planning/commitments") {
    page = <CommitmentsPage />;
  } else if (pathname === "/reserves") {
    page = <ReservesPage />;
  } else if (pathname === "/planning/projections") {
    page = <ProjectionsSimulatorPage initialTab="projections" />;
  } else if (pathname === "/planning/simulations") {
    page = <ProjectionsSimulatorPage initialTab="simulations" />;
  } else if (pathname === "/" || pathname === "/overview") {
    page = <OverviewPage />;
  } else if (pathname === "/dashboard") {
    page = <ExecutiveDashboardPage />;
  } else if (pathname === "/reports/dre") {
    page = <DreReportPage />;
  } else if (pathname === "/reports/cash-flow") {
    page = <CashFlowPage />;
  } else if (pathname === "/reports/annual-comparison") {
    page = <AnnualComparisonPage />;
  } else if (
    pathname === "/reports/consolidated" ||
    pathname === "/consolidated"
  ) {
    page = <ConsolidatedAnalyticsPage />;
  } else if (pathname === "/ledger") {
    page = <LedgerPage />;
  } else if (pathname === "/accounts") {
    page = <AccountsPage />;
  } else if (pathname === "/transfers") {
    page = <TransfersPage />;
  } else if (pathname === "/currencies") {
    page = <CurrenciesPage />;
  } else if (pathname === "/settings/contexts") {
    page = <ContextsCategoriesPage />;
  } else if (pathname === "/settings/categories") {
    page = <CategoriesPage />;
  } else if (pathname === "/settings/cost-centers") {
    page = <CostCentersPage />;
  } else if (pathname === "/settings/team") {
    page = <TeamPermissionsPage />;
  } else if (pathname === "/settings/profile") {
    page = <ProfileSettingsPage />;
  } else if (pathname === "/audit") {
    page = <AuditLogPage />;
  } else {
    page = (
      <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)]">
        <EmptyState
          icon={<span className="text-[14px] font-semibold">?</span>}
          title="Página não encontrada"
          description="O endereço acessado não corresponde a nenhuma tela disponível neste ambiente."
          action={
            <Button variant="primary" onClick={() => navigate("/overview")}>
              Ir para Painel do Perfil
            </Button>
          }
        />
      </div>
    );
  }

  const contentWidth = WIDE_ROUTES.has(pathname) ? "wide" : "standard";
  return <AppShell contentWidth={contentWidth}>{page}</AppShell>;
}

function AppRoutes() {
  const { status, firstAccessChallenge, pendingRecoveryCodes } = useAuth();
  const { pathname, navigate } = useRouter();

  const inviteMatch = matchRoute(pathname, "/invite/:token");

  if (status === "loading") {
    return (
      <div className="min-h-full bg-[var(--bg-canvas)] flex flex-col items-center justify-center gap-3 text-[var(--text-secondary)]">
        <Loader2
          className="w-6 h-6 animate-spin text-[var(--accent-primary)]"
          aria-hidden="true"
        />
        <span className="text-[13px]">Carregando ambiente financeiro...</span>
      </div>
    );
  }

  if (status === "unauthenticated") {
    if (firstAccessChallenge) {
      if (pathname !== "/first-access") {
        return (
          <RouteRedirector
            onRedirect={() => navigate("/first-access", { replace: true })}
          />
        );
      }
      return <FirstAccessPasswordPage />;
    }
    if (inviteMatch) {
      return <AcceptInvitePage token={inviteMatch.token} />;
    }
    if (pathname === "/register") {
      return <RegisterPage />;
    }
    if (pathname === "/forgot-password") {
      return <ForgotPasswordPage />;
    }
    if (pathname === "/reset-password") {
      return <ResetPasswordPage />;
    }
    if (pathname !== "/login") {
      return (
        <RouteRedirector
          onRedirect={() => navigate("/login", { replace: true })}
        />
      );
    }
    return <LoginPage />;
  }

  if (pendingRecoveryCodes && pendingRecoveryCodes.length > 0) {
    if (pathname === "/register") {
      return <RegisterPage />;
    }
    return <FirstAccessPasswordPage />;
  }

  return (
    <FinanceWorkspaceProvider>
      <AuthenticatedRoutes />
    </FinanceWorkspaceProvider>
  );
}

function RouteRedirector({ onRedirect }: { onRedirect: () => void }) {
  useEffect(() => {
    onRedirect();
  }, [onRedirect]);
  return null;
}

export function App() {
  return (
    <UiScaleProvider>
      <ThemeProvider>
        <ToastProvider>
          <RouterProvider>
            <AuthProvider>
              <AppRoutes />
            </AuthProvider>
          </RouterProvider>
        </ToastProvider>
      </ThemeProvider>
    </UiScaleProvider>
  );
}

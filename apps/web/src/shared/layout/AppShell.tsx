import { type ReactNode, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  Building2,
  CalendarClock,
  CalendarRange,
  ChevronDown,
  Coins,
  CreditCard,
  FileSpreadsheet,
  FolderTree,
  GitCompare,
  Landmark,
  LayoutDashboard,
  Layers,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PiggyBank,
  Plus,
  Repeat,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Tag,
  UserCog,
  Users,
  X,
} from "lucide-react";
import type { Role } from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useTheme } from "@/app/providers/ThemeProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import {
  UI_SCALE_OPTIONS,
  useOptionalUiScale,
} from "@/app/providers/UiScaleProvider.tsx";
import { AppLink, useRouter } from "@/app/router.tsx";
import {
  humanizeUnknownError,
  humanizeWarningText,
} from "@/shared/errors/humanizeError.ts";
import { formatMinor } from "@/shared/money/moneyFormatters.ts";
import { Button } from "@/shared/ui/Button.tsx";
import {
  ContextDot,
  getContextColorVar,
} from "@/shared/ui/Badge.tsx";
import { UncoveredReserveBanner } from "@/shared/ui/UncoveredReserveBanner.tsx";
import { closeAllHelpTips, HelpTip } from "@/shared/ui/HelpTip.tsx";
import { UserGuideDrawer } from "@/shared/ui/UserGuideDrawer.tsx";
import { QuickEntryDrawer } from "@/features/ledger/QuickEntryDrawer.tsx";
import { FXConverterDrawer } from "@/features/fx/FXConverterWidget.tsx";

function roleLabelPT(role: Role): string {
  switch (role) {
    case "OWNER":
      return "Proprietário";
    case "MANAGER":
      return "Gestor Financeiro";
    case "OPERATOR":
      return "Operador";
    case "VIEWER":
      return "Visualizador";
    case "CUSTOM":
      return "Personalizado";
  }
}

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  visible?: boolean;
}

export type AppShellContentWidth = "reading" | "standard" | "wide";

export interface AppShellProps {
  children: ReactNode;
  contentWidth?: AppShellContentWidth;
}

const CONTENT_WIDTH_CLASS: Record<AppShellContentWidth, string> = {
  reading: "max-w-[var(--content-max-reading)]",
  standard: "max-w-[var(--content-max-standard)]",
  wide: "max-w-[var(--content-max-wide)]",
};

export function AppShell({
  children,
  contentWidth = "standard",
}: AppShellProps) {
  const {
    user,
    activeOrganization,
    organizations,
    switchOrganization,
    logout,
    hasPermission,
    hasOrgPermission,
  } = useAuth();
  const {
    contexts,
    selectedContextId,
    activeContext,
    isConsolidated,
    setSelectedContextId,
    accountsByContext,
    warnings,
    dismissWarnings,
    openQuickEntry,
    openFxConverter,
  } = useFinanceWorkspace();
  const { theme, toggleTheme } = useTheme();
  const { preset: uiScalePreset, setPreset: setUiScalePreset } =
    useOptionalUiScale();
  const { pushToast } = useToast();
  const { pathname, navigate } = useRouter();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [orgPopoverOpen, setOrgPopoverOpen] = useState(false);
  const [ctxPopoverOpen, setCtxPopoverOpen] = useState(false);
  const [alertsPopoverOpen, setAlertsPopoverOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [userGuideOpen, setUserGuideOpen] = useState(false);
  const [switchingOrgId, setSwitchingOrgId] = useState<string | null>(null);

  const hasCtxPerm = (
    perm:
      | "recurrence:read"
      | "cycle:read"
      | "reserve:read"
      | "card:read"
      | "report:read"
      | "category:read",
  ) =>
    activeOrganization?.role === "OWNER"
      ? true
      : activeContext
      ? hasPermission(activeContext.id, perm)
      : contexts.some((c) => hasPermission(c.id, perm));

  const isConsolidatedRoute =
    pathname === "/consolidated" || pathname === "/reports/consolidated";

  const operationalNav: NavItem[] = useMemo(
    () => [
      {
        to: "/overview",
        label: "Painel do Perfil",
        icon: <LayoutDashboard className="w-[18px] h-[18px]" aria-hidden="true" />,
      },
      {
        to: "/reports/consolidated",
        label: "Visão Consolidada (Todos os Perfis)",
        icon: <Layers className="w-[18px] h-[18px]" aria-hidden="true" />,
      },
      {
        to: "/ledger",
        label: "Lançamentos & Extrato",
        icon: <FileSpreadsheet className="w-[18px] h-[18px]" aria-hidden="true" />,
      },
      {
        to: "/accounts",
        label: "Contas & Bancos",
        icon: <Landmark className="w-[18px] h-[18px]" aria-hidden="true" />,
      },
      {
        to: "/cards",
        label: "Cartões & Faturas",
        icon: <CreditCard className="w-[18px] h-[18px]" aria-hidden="true" />,
        visible: hasCtxPerm("card:read"),
      },
      {
        to: "/transfers",
        label: "Transferências",
        icon: <ArrowLeftRight className="w-[18px] h-[18px]" aria-hidden="true" />,
      },
    ],
    [activeContext, contexts, hasPermission],
  );

  // Grupo PLANEJAMENTO
  const planningNav: NavItem[] = useMemo(
    () => [
      {
        to: "/planning/recurrences",
        label: "Recorrências",
        icon: <Repeat className="w-[18px] h-[18px]" aria-hidden="true" />,
        visible: hasCtxPerm("recurrence:read"),
      },
      {
        to: "/planning/cycles",
        label: "Planejamento Anual",
        icon: <CalendarRange className="w-[18px] h-[18px]" aria-hidden="true" />,
        visible: hasCtxPerm("cycle:read"),
      },
      {
        to: "/planning/commitments",
        label: "Financiamentos & Parcelamentos",
        icon: <CalendarClock className="w-[18px] h-[18px]" aria-hidden="true" />,
        visible: hasCtxPerm("recurrence:read"),
      },
      {
        to: "/reserves",
        label: "Reservas",
        icon: <PiggyBank className="w-[18px] h-[18px]" aria-hidden="true" />,
        visible: hasCtxPerm("reserve:read"),
      },
      {
        to: "/planning/projections",
        label: "Simulador (E se...?)",
        icon: <GitCompare className="w-[18px] h-[18px]" aria-hidden="true" />,
        visible: hasCtxPerm("cycle:read"),
      },
    ],
    [activeContext, contexts, hasPermission],
  );

  const reportsNav: NavItem[] = useMemo(
    () => [
      {
        to: "/dashboard",
        label: "Relatórios & Resultado (DRE)",
        icon: <BarChart3 className="w-[18px] h-[18px]" aria-hidden="true" />,
        visible: hasCtxPerm("report:read"),
      },
    ],
    [activeContext, contexts, hasPermission],
  );

  const governanceNav: NavItem[] = useMemo(
    () => [
      {
        to: "/currencies",
        label: "Moedas & Cotações",
        icon: <Coins className="w-[18px] h-[18px]" aria-hidden="true" />,
        visible: true,
      },
      {
        to: "/settings/contexts",
        label: "Perfis Financeiros",
        icon: (
          <SlidersHorizontal className="w-[18px] h-[18px]" aria-hidden="true" />
        ),
        visible: true,
      },
      {
        to: "/settings/categories",
        label: "Categorias & Subcategorias",
        icon: <FolderTree className="w-[18px] h-[18px]" aria-hidden="true" />,
        visible: hasCtxPerm("category:read"),
      },
      {
        to: "/settings/cost-centers",
        label: "Centros de Custo",
        icon: <Tag className="w-[18px] h-[18px]" aria-hidden="true" />,
        visible: hasCtxPerm("category:read"),
      },
      {
        to: "/settings/team",
        label: "Equipe & Permissões",
        icon: <Users className="w-[18px] h-[18px]" aria-hidden="true" />,
        visible: hasOrgPermission("org:manage_users"),
      },
      {
        to: "/audit",
        label: "Auditoria",
        icon: <ShieldCheck className="w-[18px] h-[18px]" aria-hidden="true" />,
        visible: hasOrgPermission("audit:read"),
      },
    ],
    [activeContext, contexts, hasPermission, hasOrgPermission],
  );

  const allOrgAccounts = useMemo(
    () => Object.values(accountsByContext).flat(),
    [accountsByContext],
  );

  const contextHairlineColor = getContextColorVar(
    activeContext?.contextType,
    isConsolidated || isConsolidatedRoute,
  );

  async function handleSwitchOrg(orgId: string) {
    if (!activeOrganization || orgId === activeOrganization.id) {
      setOrgPopoverOpen(false);
      return;
    }
    setSwitchingOrgId(orgId);
    try {
      await switchOrganization(orgId);
      setOrgPopoverOpen(false);
      pushToast({
        tone: "info",
        message: "Organização alterada com isolamento de ambiente ativo.",
      });
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setSwitchingOrgId(null);
    }
  }

  function handleSelectContext(next: string) {
    setSelectedContextId(next);
    setCtxPopoverOpen(false);
    if (next === "CONSOLIDATED") {
      navigate("/reports/consolidated");
    } else if (
      pathname === "/consolidated" ||
      pathname === "/reports/consolidated"
    ) {
      navigate("/overview");
    }
  }

  const reserveWarningsCount = warnings.filter(
    (w) =>
      w.code === "UNCOVERED_RESERVE_ACCOUNT" ||
      w.code === "UNCOVERED_RESERVE_CONTEXT",
  ).length;

  return (
    <div
      data-app-shell="true"
      className="min-h-full lg:h-full lg:overflow-hidden flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      {/* Topbar Contextual Fixa (56px no desktop, adaptável sem sobreposição no mobile) */}
      <header
        data-no-print="true"
        className="sticky top-0 z-30 shrink-0 min-h-[var(--topbar-height)] sm:h-14 py-1.5 sm:py-0 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] flex flex-wrap sm:flex-nowrap items-center justify-between px-2.5 sm:px-3 lg:px-5 gap-x-2 sm:gap-x-3 gap-y-1.5"
        style={{
          boxShadow: `inset 0 -2px 0 0 ${contextHairlineColor}`,
        }}
      >
        {/* 1. Esquerda (Linha 1 no mobile): Menu Mobile + Organization Switcher */}
        <div className="order-1 flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1 sm:flex-initial">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Abrir menu de navegação"
            className="lg:hidden shrink-0 p-1.5 rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] cursor-pointer"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </button>

          {/* Organization Switcher */}
          <div className="relative min-w-0 flex-1 sm:flex-initial">
            <button
              type="button"
              onClick={() => {
                setOrgPopoverOpen((o) => !o);
                setCtxPopoverOpen(false);
                setAlertsPopoverOpen(false);
                setUserMenuOpen(false);
              }}
              aria-expanded={orgPopoverOpen}
              aria-label="Selecionar organização"
              className="inline-flex w-full sm:w-auto max-w-full sm:max-w-[140px] md:max-w-[180px] lg:max-w-[230px] items-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 py-1.5 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]/70 hover:bg-[var(--bg-surface-subtle)] text-left cursor-pointer min-w-0"
            >
              <Building2
                className="w-4 h-4 text-[var(--accent-link)] shrink-0"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <div className="text-[12px] font-semibold text-[var(--text-primary)] truncate">
                  {activeOrganization?.name ?? "Organização"}
                </div>
                <div className="hidden sm:block text-[10px] leading-3 text-[var(--text-muted)] truncate">
                  {activeOrganization
                    ? `${roleLabelPT(activeOrganization.role)} · ${activeOrganization.baseCurrencyCode}`
                    : ""}
                </div>
              </div>
              <ChevronDown
                className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0"
                aria-hidden="true"
              />
            </button>

            {orgPopoverOpen && (
              <div
                role="menu"
                aria-label="Organizações disponíveis"
                className="fixed inset-x-3 top-13 sm:inset-x-auto sm:top-auto sm:absolute sm:left-0 mt-1 sm:w-64 max-w-[calc(100vw-1.5rem)] max-h-[var(--popover-max-h)] overflow-y-auto overscroll-contain bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] shadow-[var(--shadow-popover)] py-1.5 z-40"
              >
                <div className="px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                  Suas organizações
                </div>
                {organizations.map((org) => {
                  const isCurrent = org.id === activeOrganization?.id;
                  return (
                    <button
                      key={org.id}
                      type="button"
                      role="menuitem"
                      disabled={switchingOrgId === org.id}
                      onClick={() => void handleSwitchOrg(org.id)}
                      className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-[13px] cursor-pointer hover:bg-[var(--bg-surface-subtle)] ${
                        isCurrent ? "bg-[var(--accent-primary-subtle)]/60" : ""
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-[var(--text-primary)] truncate">
                          {org.name}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          {roleLabelPT(org.role)} · {org.baseCurrencyCode}
                        </div>
                      </div>
                      {isCurrent && (
                        <span className="text-[11px] font-semibold text-[var(--accent-link)]">
                          Ativa
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* 2. Context Switcher (Anti-Mistura Patrimonial) — linha dedicada no mobile (<sm) para nunca colidir */}
        <div className="order-3 sm:order-2 flex items-center min-w-0 w-full sm:w-auto sm:flex-initial">
          <span
            className="hidden sm:inline-block h-5 w-px bg-[var(--border-hairline)] mr-2 lg:mr-3 shrink-0"
            aria-hidden="true"
          />

          <div className="relative min-w-0 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => {
                setCtxPopoverOpen((o) => !o);
                setOrgPopoverOpen(false);
                setAlertsPopoverOpen(false);
                setUserMenuOpen(false);
              }}
              aria-expanded={ctxPopoverOpen}
              aria-label="Alternar perfil financeiro"
              className="inline-flex w-full sm:w-auto sm:max-w-[165px] md:max-w-[210px] lg:max-w-[240px] items-center justify-between sm:justify-start gap-2 px-2.5 py-1 sm:py-1.5 rounded-[var(--radius-sm)] border border-[var(--border-input)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-subtle)] text-[12px] sm:text-[13px] font-medium cursor-pointer min-w-0"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <ContextDot
                  contextType={activeContext?.contextType}
                  isConsolidated={isConsolidated || isConsolidatedRoute}
                />
                <span className="truncate">
                  {isConsolidated || isConsolidatedRoute
                    ? "Visão Consolidada (Todos os Perfis)"
                    : activeContext
                    ? `${activeContext.name} (${activeContext.defaultCurrencyCode})`
                    : "Perfis"}
                </span>
              </span>
              <ChevronDown
                className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0"
                aria-hidden="true"
              />
            </button>

            {ctxPopoverOpen && (
              <div
                role="menu"
                aria-label="Perfis financeiros da organização"
                className="absolute left-0 mt-1.5 w-full sm:w-76 max-w-[calc(100vw-1.5rem)] max-h-[var(--popover-max-h)] overflow-y-auto overscroll-contain bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] shadow-[var(--shadow-popover)] py-1.5 z-40"
              >
                <div className="px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                  Perfis individuais
                </div>
                {contexts.map((ctx) => {
                  const selected =
                    !isConsolidated &&
                    !isConsolidatedRoute &&
                    selectedContextId === ctx.id;
                  return (
                    <button
                      key={ctx.id}
                      type="button"
                      role="menuitem"
                      onClick={() => handleSelectContext(ctx.id)}
                      className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-[13px] hover:bg-[var(--bg-surface-subtle)] cursor-pointer ${
                        selected ? "bg-[var(--bg-surface-active)]/70" : ""
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <ContextDot contextType={ctx.contextType} />
                        <span className="truncate font-medium text-[var(--text-primary)]">
                          {ctx.name}
                        </span>
                      </span>
                      <span className="text-[11px] font-mono-ledger text-[var(--text-muted)]">
                        {ctx.defaultCurrencyCode}
                      </span>
                    </button>
                  );
                })}
                <div className="my-1 border-t border-[var(--border-hairline)]" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleSelectContext("CONSOLIDATED")}
                  className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-[13px] hover:bg-[var(--bg-surface-subtle)] cursor-pointer ${
                    isConsolidated || isConsolidatedRoute
                      ? "bg-[var(--bg-surface-active)]/70"
                      : ""
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <ContextDot isConsolidated />
                    <span className="font-medium text-[var(--text-primary)] truncate">
                      Visão Consolidada (Todos os Perfis)
                    </span>
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)] shrink-0">
                    Comparar
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* 3. Direita: Conversor FX, Alertas, Tema, Lançamento Rápido, Usuário */}
        <div className="order-2 sm:order-3 sm:ml-auto flex items-center gap-1 sm:gap-1.5 lg:gap-2 shrink-0">
          <Button
            variant="subtle"
            size="sm"
            onClick={() => openFxConverter()}
            aria-label="Abrir conversor interno de moedas (Alt + C)"
            title="Conversor interno de moedas (Alt + C)"
            className="font-mono-ledger shrink-0 px-2"
          >
            FX
          </Button>

          {/* Indicador de Alertas Ativos */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                setAlertsPopoverOpen((o) => !o);
                setOrgPopoverOpen(false);
                setCtxPopoverOpen(false);
                setUserMenuOpen(false);
              }}
              aria-label={`Alertas financeiros (${warnings.length})`}
              className={`relative p-2 rounded-[var(--radius-sm)] border border-transparent hover:bg-[var(--bg-surface-subtle)] cursor-pointer ${
                reserveWarningsCount > 0
                  ? "text-[var(--semantic-warning)]"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              <AlertTriangle className="w-4 h-4" aria-hidden="true" />
              {warnings.length > 0 && (
                <span className="absolute top-0.5 right-0.5 min-w-[16px] h-[16px] px-1 rounded-[var(--radius-xs)] bg-[var(--semantic-warning-accent)] text-white text-[10px] leading-none font-semibold tabular-nums flex items-center justify-center pointer-events-none">
                  {warnings.length}
                </span>
              )}
            </button>

            {alertsPopoverOpen && (
              <div className="fixed inset-x-3 top-13 sm:inset-x-auto sm:top-auto sm:absolute sm:right-0 mt-1 sm:w-80 max-w-[calc(100vw-1.5rem)] max-h-[var(--popover-max-h)] overflow-y-auto overscroll-contain bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] shadow-[var(--shadow-popover)] p-3 z-40">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                    Alertas Financeiros
                  </span>
                  {warnings.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        dismissWarnings();
                        setAlertsPopoverOpen(false);
                      }}
                      className="text-[11px] text-[var(--accent-link)] hover:underline cursor-pointer"
                    >
                      Limpar avisos
                    </button>
                  )}
                </div>
                {warnings.length === 0 ? (
                  <p className="text-[12px] text-[var(--text-secondary)] py-2">
                    Nenhum alerta de cobertura ou pendência crítica detectado
                    nesta sessão.
                  </p>
                ) : (
                  <ul className="space-y-2 text-[12px] text-[var(--text-secondary)]">
                    {warnings.map((w, i) => {
                      const ctxName = contexts.find((c) =>
                        c.id === w.contextId
                      )?.name;
                      const accName = allOrgAccounts.find((a) =>
                        a.id === w.accountId
                      )?.name;
                      const deficitStr =
                        w.deficitMinor !== undefined && w.currencyCode
                          ? formatMinor(Math.abs(w.deficitMinor), w.currencyCode)
                          : undefined;
                      return (
                        <li
                          key={i}
                          className="p-2 rounded-[var(--radius-xs)] bg-[var(--semantic-warning-bg)] text-[var(--semantic-warning)]"
                        >
                          {humanizeWarningText(w, ctxName, accName, deficitStr)}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={
              theme === "light"
                ? "Ativar modo escuro"
                : "Ativar modo claro"
            }
            title={theme === "light" ? "Modo escuro" : "Modo claro"}
            className="shrink-0 p-2 rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {theme === "light"
              ? <Moon className="w-4 h-4" aria-hidden="true" />
              : <Sun className="w-4 h-4" aria-hidden="true" />}
          </button>

          <Button
            variant="primary"
            size="sm"
            onClick={() => openQuickEntry()}
            iconLeft={<Plus className="w-4 h-4" aria-hidden="true" />}
            className="hidden sm:inline-flex shrink-0"
            aria-label="Novo lançamento rápido (atalho N)"
            title="Novo lançamento rápido (atalho N)"
          >
            <span className="md:hidden">Lançar</span>
            <span className="hidden md:inline">
              Novo Lançamento
              {activeContext && !isConsolidated && (
                <span className="hidden xl:inline">{` · ${activeContext.name}`}</span>
              )}
            </span>
          </Button>

          {/* Menu Usuário */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                setUserMenuOpen((o) => !o);
                setOrgPopoverOpen(false);
                setCtxPopoverOpen(false);
                setAlertsPopoverOpen(false);
              }}
              aria-expanded={userMenuOpen}
              aria-label="Menu do usuário"
              className="h-8 px-2 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] hover:bg-[var(--bg-surface-active)] flex items-center gap-1.5 text-[12px] font-medium cursor-pointer shrink-0"
            >
              <span className="w-5 h-5 rounded-[3px] bg-[var(--accent-primary)] text-white flex items-center justify-center text-[11px] font-semibold">
                {(user?.fullName?.[0] ?? "U").toUpperCase()}
              </span>
              <span className="hidden md:inline max-w-[110px] truncate">
                {user?.fullName?.split(" ")[0] ?? "Conta"}
              </span>
            </button>

            {userMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-1.5 w-56 lg:w-[276px] max-w-[calc(100vw-1.5rem)] max-h-[var(--popover-max-h)] overflow-y-auto overscroll-contain bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] shadow-[var(--shadow-popover)] py-1.5 z-40"
              >
                <div className="px-3 py-1.5 border-b border-[var(--border-hairline)]">
                  <div className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                    {user?.fullName}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] truncate">
                    {user?.email}
                  </div>
                </div>
                <div className="hidden lg:block border-b border-[var(--border-hairline)] px-3 py-2 my-1">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-[12px] font-medium text-[var(--text-primary)]">
                      Tamanho da tela
                    </span>
                    <HelpTip topicId="profile.displayScale" />
                  </div>
                  <div
                    role="radiogroup"
                    aria-label="Tamanho da tela"
                    className="grid grid-cols-[1fr_1.18fr_0.92fr] p-0.5 gap-0.5 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]"
                  >
                    {UI_SCALE_OPTIONS.map((option) => {
                      const selected = uiScalePreset === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          title={option.description}
                          onClick={() => setUiScalePreset(option.value)}
                          className={`px-1 py-1 rounded-[4px] border flex flex-col items-center justify-center transition-colors cursor-pointer ${
                            selected
                              ? "bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold border-[var(--border-strong)] shadow-[0_1px_2px_rgba(20,23,26,0.06)]"
                              : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-active)]/50"
                          }`}
                        >
                          <span className="text-[11px] leading-4 font-medium whitespace-nowrap">
                            {option.shortLabel}
                          </span>
                          <span
                            className={`text-[10px] leading-3 tabular-nums ${
                              selected
                                ? "text-[var(--accent-link)] font-semibold"
                                : "text-[var(--text-muted)]"
                            }`}
                          >
                            {option.percentLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-1.5 text-[11px] leading-[15px] text-[var(--text-muted)]">
                    Vale neste navegador em telas de computador.
                  </p>
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setUserMenuOpen(false);
                    navigate("/settings/profile");
                  }}
                  className="w-full px-3 py-2 text-left text-[13px] text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] flex items-center gap-2 cursor-pointer"
                >
                  <UserCog className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />
                  Perfil, senha e preferências
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setUserMenuOpen(false);
                    closeAllHelpTips();
                    setUserGuideOpen(true);
                  }}
                  className="w-full px-3 py-2 text-left text-[13px] text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] flex items-center gap-2 cursor-pointer"
                >
                  <BookOpen className="w-4 h-4 text-[var(--accent-link)]" aria-hidden="true" />
                  Guia de Uso
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setUserMenuOpen(false);
                    void logout(false);
                  }}
                  className="w-full px-3 py-2 text-left text-[13px] text-[var(--semantic-expense)] hover:bg-[var(--semantic-expense-bg)] flex items-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                  Sair da conta
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="flex-1 flex min-h-0">
        {/* Sidebar Desktop */}
        <aside
          data-no-print="true"
          aria-label="Navegação lateral"
          className={`hidden lg:flex flex-col shrink-0 min-h-0 bg-[var(--bg-surface)] border-r border-[var(--border-hairline)] transition-[width] duration-150 ${
            sidebarCollapsed ? "w-16" : "w-60"
          }`}
        >
          <div className="flex-1 min-h-0 py-3 px-2.5 space-y-5 overflow-y-auto overscroll-contain">
            <div>
              {!sidebarCollapsed && (
                <div className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                  Operacional
                </div>
              )}
              <nav aria-label="Módulos operacionais" className="space-y-0.5">
                {operationalNav
                  .filter((i) => i.visible !== false)
                  .map((item) => {
                    const active = pathname === item.to ||
                      (item.to === "/accounts" && pathname.includes("/reconcile")) ||
                      (item.to === "/cards" && pathname.startsWith("/cards/"));
                    return (
                    <AppLink
                      key={item.to}
                      to={item.to}
                      ariaLabel={sidebarCollapsed ? item.label : undefined}
                      ariaCurrent={active ? "page" : undefined}
                      className={`flex items-center gap-2.5 px-2.5 py-2 rounded-[var(--radius-sm)] text-[13px] font-medium transition-colors ${
                        active
                          ? "bg-[var(--accent-primary-subtle)] text-[var(--accent-link)]"
                          : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
                      } ${sidebarCollapsed ? "justify-center" : ""}`}
                    >
                      <span className="shrink-0">{item.icon}</span>
                      {!sidebarCollapsed && (
                        <span className="truncate">{item.label}</span>
                      )}
                    </AppLink>
                  );
                })}
              </nav>
            </div>

            <div>
              {!sidebarCollapsed && (
                <div className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                  Planejamento
                </div>
              )}
              <nav aria-label="Planejamento financeiro" className="space-y-0.5">
                {planningNav
                  .filter((i) => i.visible !== false)
                  .map((item) => {
                    const active = pathname === item.to ||
                      (item.to === "/planning/cycles" &&
                        pathname.startsWith("/planning/cycles")) ||
                      (item.to === "/planning/projections" &&
                        pathname.startsWith("/planning/simulations"));
                    return (
                      <AppLink
                        key={item.to}
                        to={item.to}
                        ariaLabel={sidebarCollapsed ? item.label : undefined}
                        ariaCurrent={active ? "page" : undefined}
                        className={`flex items-center gap-2.5 px-2.5 py-2 rounded-[var(--radius-sm)] text-[13px] font-medium transition-colors ${
                          active
                            ? "bg-[var(--accent-primary-subtle)] text-[var(--accent-link)]"
                            : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
                        } ${sidebarCollapsed ? "justify-center" : ""}`}
                      >
                        <span className="shrink-0">{item.icon}</span>
                        {!sidebarCollapsed && (
                          <span className="truncate">{item.label}</span>
                        )}
                      </AppLink>
                    );
                  })}
              </nav>
            </div>

            {reportsNav.some((i) => i.visible !== false) && (
              <div>
                {!sidebarCollapsed && (
                  <div className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                    Relatórios e Inteligência
                  </div>
                )}
                <nav
                  aria-label="Relatórios e inteligência financeira"
                  className="space-y-0.5"
                >
                  {reportsNav
                    .filter((i) => i.visible !== false)
                    .map((item) => {
                      const active =
                        pathname === "/dashboard" ||
                        (pathname.startsWith("/reports/") &&
                          pathname !== "/reports/consolidated");
                      return (
                        <AppLink
                          key={item.to}
                          to={item.to}
                          ariaLabel={sidebarCollapsed ? item.label : undefined}
                          ariaCurrent={active ? "page" : undefined}
                          className={`flex items-center gap-2.5 px-2.5 py-2 rounded-[var(--radius-sm)] text-[13px] font-medium transition-colors ${
                            active
                              ? "bg-[var(--accent-primary-subtle)] text-[var(--accent-link)]"
                              : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
                          } ${sidebarCollapsed ? "justify-center" : ""}`}
                        >
                          <span className="shrink-0">{item.icon}</span>
                          {!sidebarCollapsed && (
                            <span className="truncate">{item.label}</span>
                          )}
                        </AppLink>
                      );
                    })}
                </nav>
              </div>
            )}

            <div>
              {!sidebarCollapsed && (
                <div className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                  Governança
                </div>
              )}
              <nav aria-label="Governança e configurações" className="space-y-0.5">
                {governanceNav
                  .filter((i) => i.visible !== false)
                  .map((item) => {
                    const active = pathname === item.to;
                    return (
                      <AppLink
                        key={item.to}
                        to={item.to}
                        ariaLabel={sidebarCollapsed ? item.label : undefined}
                        ariaCurrent={active ? "page" : undefined}
                        className={`flex items-center gap-2.5 px-2.5 py-2 rounded-[var(--radius-sm)] text-[13px] font-medium transition-colors ${
                          active
                            ? "bg-[var(--accent-primary-subtle)] text-[var(--accent-link)]"
                            : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
                        } ${sidebarCollapsed ? "justify-center" : ""}`}
                      >
                        <span className="shrink-0">{item.icon}</span>
                        {!sidebarCollapsed && (
                          <span className="truncate">{item.label}</span>
                        )}
                      </AppLink>
                    );
                  })}
              </nav>
            </div>
          </div>

          <div className="p-2.5 border-t border-[var(--border-hairline)] flex items-center justify-between shrink-0">
            {!sidebarCollapsed && (
              <span className="text-[11px] text-[var(--text-muted)] pl-1">
                Atalho: N (Lançar)
              </span>
            )}
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              aria-label={
                sidebarCollapsed
                  ? "Expandir barra lateral"
                  : "Recolher barra lateral"
              }
              className="p-1.5 rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] cursor-pointer ml-auto"
            >
              {sidebarCollapsed
                ? <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
                : <PanelLeftClose className="w-4 h-4" aria-hidden="true" />}
            </button>
          </div>
        </aside>

        {/* Mobile Drawer Navigation */}
        {mobileMenuOpen && (
          <div data-no-print="true" className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-[var(--overlay-backdrop)]"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Menu principal"
              className="relative z-10 w-72 max-w-[85vw] bg-[var(--bg-surface)] h-full border-r border-[var(--border-hairline)] flex flex-col"
            >
              <div className="px-4 py-3.5 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2 shrink-0">
                <span className="font-semibold text-[14px] min-w-0 truncate">
                  {activeOrganization?.name}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Fechar menu"
                  className="p-1.5 rounded text-[var(--text-secondary)] cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 space-y-5">
                <div>
                  <div className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                    Operacional
                  </div>
                  <div className="space-y-0.5">
                    {operationalNav
                      .filter((i) => i.visible !== false)
                      .map((item) => {
                        const active = pathname === item.to ||
                          (item.to === "/accounts" &&
                            pathname.includes("/reconcile")) ||
                          (item.to === "/cards" && pathname.startsWith("/cards/"));
                        return (
                          <AppLink
                            key={item.to}
                            to={item.to}
                            onClick={() => setMobileMenuOpen(false)}
                            className={`flex items-center gap-2.5 px-3 py-2.5 rounded-[var(--radius-sm)] text-[14px] font-medium ${
                              active
                                ? "bg-[var(--accent-primary-subtle)] text-[var(--accent-link)]"
                                : "text-[var(--text-secondary)]"
                            }`}
                          >
                            {item.icon}
                            <span>{item.label}</span>
                          </AppLink>
                        );
                      })}
                  </div>
                </div>
                <div>
                  <div className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                    Planejamento
                  </div>
                  <div className="space-y-0.5">
                    {planningNav
                      .filter((i) => i.visible !== false)
                      .map((item) => {
                        const active = pathname === item.to ||
                          (item.to === "/planning/cycles" &&
                            pathname.startsWith("/planning/cycles")) ||
                          (item.to === "/planning/projections" &&
                            pathname.startsWith("/planning/simulations"));
                        return (
                          <AppLink
                            key={item.to}
                            to={item.to}
                            onClick={() => setMobileMenuOpen(false)}
                            className={`flex items-center gap-2.5 px-3 py-2.5 rounded-[var(--radius-sm)] text-[14px] font-medium ${
                              active
                                ? "bg-[var(--accent-primary-subtle)] text-[var(--accent-link)]"
                                : "text-[var(--text-secondary)]"
                            }`}
                          >
                            {item.icon}
                            <span>{item.label}</span>
                          </AppLink>
                        );
                      })}
                  </div>
                </div>
                {reportsNav.some((i) => i.visible !== false) && (
                  <div>
                    <div className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                      Relatórios e Inteligência
                    </div>
                    <div className="space-y-0.5">
                      {reportsNav
                        .filter((i) => i.visible !== false)
                        .map((item) => {
                          const active = pathname === "/dashboard" ||
                            pathname.startsWith("/reports/");
                          return (
                            <AppLink
                              key={item.to}
                              to={item.to}
                              onClick={() => setMobileMenuOpen(false)}
                              className={`flex items-center gap-2.5 px-3 py-2.5 rounded-[var(--radius-sm)] text-[14px] font-medium ${
                                active
                                  ? "bg-[var(--accent-primary-subtle)] text-[var(--accent-link)]"
                                  : "text-[var(--text-secondary)]"
                              }`}
                            >
                              {item.icon}
                              <span>{item.label}</span>
                            </AppLink>
                          );
                        })}
                    </div>
                  </div>
                )}
                <div>
                  <div className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                    Governança
                  </div>
                  <div className="space-y-0.5">
                    {governanceNav
                      .filter((i) => i.visible !== false)
                      .map((item) => (
                        <AppLink
                          key={item.to}
                          to={item.to}
                          onClick={() => setMobileMenuOpen(false)}
                          className={`flex items-center gap-2.5 px-3 py-2.5 rounded-[var(--radius-sm)] text-[14px] font-medium ${
                            pathname === item.to
                              ? "bg-[var(--accent-primary-subtle)] text-[var(--accent-link)]"
                              : "text-[var(--text-secondary)]"
                          }`}
                        >
                          {item.icon}
                          <span>{item.label}</span>
                        </AppLink>
                      ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Conteúdo Principal */}
        <main
          data-app-main="true"
          className="flex-1 min-w-0 min-h-0 lg:overflow-y-auto pb-20 lg:pb-8"
        >
          <div
            className={`${CONTENT_WIDTH_CLASS[contentWidth]} mx-auto px-3.5 sm:px-6 py-4 sm:py-5 space-y-4`}
          >
            <UncoveredReserveBanner
              warnings={warnings}
              contexts={contexts}
              accounts={allOrgAccounts}
              onDismiss={dismissWarnings}
              onViewReserves={() => navigate("/reserves")}
              onStartCoverageTransfer={(accountId, deficitMinor) =>
                openQuickEntry({
                  tab: "TRANSFER",
                  targetAccountId: accountId,
                  amountMinor:
                    deficitMinor !== undefined
                      ? Math.abs(deficitMinor)
                      : undefined,
                })}
            />
            {children}
          </div>
        </main>
      </div>

      {/* Mobile Bottom Navigation + Quick Entry FAB */}
      <nav
        data-no-print="true"
        aria-label="Navegação rápida móvel"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-[var(--bg-surface)] border-t border-[var(--border-hairline)] grid grid-cols-5 items-center px-1"
      >
        <AppLink
          to="/overview"
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] ${
            pathname === "/overview"
              ? "text-[var(--accent-link)] font-semibold"
              : "text-[var(--text-secondary)]"
          }`}
        >
          <LayoutDashboard className="w-4 h-4" aria-hidden="true" />
          <span>Painel</span>
        </AppLink>
        <AppLink
          to="/ledger"
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] ${
            pathname === "/ledger"
              ? "text-[var(--accent-link)] font-semibold"
              : "text-[var(--text-secondary)]"
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
          <span>Lançamentos</span>
        </AppLink>
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => openQuickEntry()}
            aria-label="Novo lançamento rápido"
            className="w-11 h-10 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] text-white flex items-center justify-center shadow-sm cursor-pointer"
          >
            <Plus className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
        <AppLink
          to="/accounts"
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] ${
            pathname === "/accounts"
              ? "text-[var(--accent-link)] font-semibold"
              : "text-[var(--text-secondary)]"
          }`}
        >
          <Landmark className="w-4 h-4" aria-hidden="true" />
          <span>Contas</span>
        </AppLink>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 text-[11px] text-[var(--text-secondary)] cursor-pointer"
        >
          <Menu className="w-4 h-4" aria-hidden="true" />
          <span>Mais</span>
        </button>
      </nav>

      {/* Drawers Transversais */}
      <QuickEntryDrawer />
      <FXConverterDrawer />
      <UserGuideDrawer
        open={userGuideOpen}
        onClose={() => setUserGuideOpen(false)}
      />
    </div>
  );
}

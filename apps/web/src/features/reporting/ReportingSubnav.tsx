import {
  Activity,
  BarChart3,
  FileSpreadsheet,
  GitCompare,
  Layers,
} from "lucide-react";
import { AppLink, useRouter } from "@/app/router.tsx";

const SUITE_TABS = [
  {
    to: "/dashboard",
    label: "Dashboard Executivo",
    icon: BarChart3,
  },
  {
    to: "/reports/dre",
    label: "Lucro e Gastos (DRE)",
    icon: FileSpreadsheet,
  },
  {
    to: "/reports/cash-flow",
    label: "Fluxo de Caixa",
    icon: Activity,
  },
  {
    to: "/reports/annual-comparison",
    label: "Comparativo Anual",
    icon: GitCompare,
  },
  {
    to: "/reports/consolidated",
    label: "Visão Consolidada (Todos os Perfis)",
    icon: Layers,
  },
] as const;

export function ReportingSubnav() {
  const { pathname } = useRouter();

  return (
    <nav
      data-no-print="true"
      aria-label="Navegação da suíte de relatórios e inteligência"
      className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-1 flex items-center gap-1 overflow-x-auto"
    >
      {SUITE_TABS.map((tab) => {
        const Icon = tab.icon;
        const active = pathname === tab.to;
        return (
          <AppLink
            key={tab.to}
            to={tab.to}
            ariaCurrent={active ? "page" : undefined}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-[var(--radius-sm)] text-[13px] font-medium whitespace-nowrap transition-colors ${
              active
                ? "bg-[var(--accent-primary-subtle)] text-[var(--accent-link)] border border-[var(--border-hairline)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)] border border-transparent"
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{tab.label}</span>
          </AppLink>
        );
      })}
    </nav>
  );
}

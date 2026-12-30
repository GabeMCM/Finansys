import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type {
  CategoryDto,
  CreditCardDto,
  FinancialAccountDto,
  FinancialContextDto,
} from "@finance/contracts";
import { AuthProvider } from "@/app/providers/AuthProvider.tsx";
import {
  FinanceWorkspaceProvider,
  useFinanceWorkspace,
} from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { ThemeProvider } from "@/app/providers/ThemeProvider.tsx";
import { ToastProvider } from "@/app/providers/ToastProvider.tsx";
import { RouterProvider } from "@/app/router.tsx";
import { CardDrawer } from "@/features/cards/CardDrawer.tsx";
import { CurrenciesPage } from "@/features/currencies/CurrenciesPage.tsx";
import { QuickEntryDrawer } from "@/features/ledger/QuickEntryDrawer.tsx";
import { RecurrenceRuleDrawer } from "@/features/planning/RecurrenceRuleDrawer.tsx";
import {
  CategoryFormDrawer,
} from "@/features/settings/CategoryFormDrawer.tsx";
import { CostCenterDrawer } from "@/features/settings/CostCenterDrawer.tsx";
import { ProfileSettingsPage } from "@/features/settings/ProfileSettingsPage.tsx";
import { TeamPermissionsPage } from "@/features/settings/TeamPermissionsPage.tsx";
import type { CategoryViewDto } from "@/shared/api/services.ts";
import {
  HELP_CATALOG,
  HELP_ENTRIES_LIST,
} from "@/shared/help/helpCatalog.ts";
import { AppShell } from "@/shared/layout/AppShell.tsx";
import { closeAllHelpTips, HelpTip } from "@/shared/ui/HelpTip.tsx";

afterEach(() => {
  closeAllHelpTips();
  cleanup();
  vi.restoreAllMocks();
});

const ORG_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CTX_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ACC_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const USER_ID = "99999999-9999-4999-8999-999999999999";
const CAT_EXPENSE_ID = "11111111-1111-4111-8111-111111111111";
const CAT_INCOME_ID = "22222222-2222-4222-8222-222222222222";

const TECHNICAL_LEAK_REGEX =
  /(\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b|\b(?:PERCENTAGE_OF_REVENUE|PATRIMONIAL_NEUTRAL|OPERATIONAL_FIXED|OPERATIONAL_VARIABLE|LAST_CALENDAR_DAY|LAST_BUSINESS_DAY|BIWEEKLY_14D|SEMI_MONTHLY|PRESERVE_CLOSED_AND_ARCHIVE_SOURCE|MIGRATE_ALL_WITH_OVERRIDE|END_OF_MONTH|NEXT_30_DAYS|DIRECT_CREATE|INVITE_LINK)\b|\b(?:amountMode|percentageBps|targetType|expectedAccountId|accountNature|shortMonthPolicy|weekendPolicy|closedCycleOverrideReason|recoveryCodes|endpoint|backend|SQL|UUID|Prisma|Zod)\b)/i;

function ok(data: unknown, status = 200) {
  return new Response(
    JSON.stringify({
      data,
      pagination: {
        page: 1,
        pageSize: 50,
        totalItems: Array.isArray(data) ? data.length : 1,
        totalPages: 1,
      },
      meta: { requestId: "req_help_ui", warnings: [] },
    }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

const CONTEXT_FIXTURE: FinancialContextDto = {
  id: CTX_ID,
  organizationId: ORG_ID,
  name: "Casa & Família",
  contextType: "FAMILY",
  description: null,
  defaultCurrencyCode: "BRL",
  timezone: "America/Sao_Paulo",
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const ACCOUNT_FIXTURE: FinancialAccountDto = {
  id: ACC_ID,
  organizationId: ORG_ID,
  contextId: CTX_ID,
  name: "Conta Principal",
  institution: "Banco do Brasil",
  accountType: "CHECKING",
  currencyCode: "BRL",
  initialBalanceMinor: 350_000,
  initialBalanceDate: "2026-01-01",
  derivedCurrentBalanceMinor: 350_000,
  isLiquid: true,
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const CATEGORIES_FIXTURE: CategoryViewDto[] = [
  {
    id: CAT_EXPENSE_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    parentId: null,
    name: "Moradia",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_FIXED",
    systemCode: null,
    isActive: true,
    allowMultipleMonthlyEntries: false,
    colorToken: "teal",
    iconName: "home",
    sortOrder: 1,
    usageCounts: {
      directLinksCount: 0,
      totalLinksCount: 0,
      childrenCount: 0,
      activeChildrenCount: 0,
      closedCycleLinksCount: 0,
      entriesCount: 0,
      recurrencesCount: 0,
      commitmentsCount: 0,
      cardPurchasesCount: 0,
      cardInvoiceItemsCount: 0,
      budgetsCount: 0,
      simulationsCount: 0,
      indexedReferencesCount: 0,
    },
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: CAT_INCOME_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    parentId: null,
    name: "Salário",
    nature: "INCOME",
    dreClassification: "GROSS_REVENUE",
    systemCode: null,
    isActive: true,
    allowMultipleMonthlyEntries: false,
    colorToken: "emerald",
    iconName: "briefcase",
    sortOrder: 1,
    usageCounts: {
      directLinksCount: 0,
      totalLinksCount: 0,
      childrenCount: 0,
      activeChildrenCount: 0,
      closedCycleLinksCount: 0,
      entriesCount: 0,
      recurrencesCount: 0,
      commitmentsCount: 0,
      cardPurchasesCount: 0,
      cardInvoiceItemsCount: 0,
      budgetsCount: 0,
      simulationsCount: 0,
      indexedReferencesCount: 0,
    },
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

function mockBaseWorkspace(url: string): Response | null {
  if (url.includes("/auth/refresh")) {
    return ok({
      accessToken: "jwt-help",
      expiresIn: 900,
      activeOrganization: {
        id: ORG_ID,
        name: "Família Rocha",
        slug: "familia-rocha",
        baseCurrencyCode: "BRL",
        defaultTimezone: "America/Sao_Paulo",
        committedHorizonMode: "END_OF_MONTH",
        status: "ACTIVE",
        role: "OWNER",
      },
    });
  }
  if (url.includes("/auth/me")) {
    return ok({
      user: {
        id: USER_ID,
        email: "carla@familia.test",
        fullName: "Carla Gestora",
        preferredLocale: "pt-BR",
        preferredTimezone: "America/Sao_Paulo",
        status: "ACTIVE",
        emailVerifiedAt: "2026-01-01T00:00:00.000Z",
      },
      activeOrganization: {
        id: ORG_ID,
        name: "Família Rocha",
        slug: "familia-rocha",
        baseCurrencyCode: "BRL",
        defaultTimezone: "America/Sao_Paulo",
        committedHorizonMode: "END_OF_MONTH",
        status: "ACTIVE",
        role: "OWNER",
      },
      organizations: [],
      contextPermissions: {},
    });
  }
  if (url.includes("/auth/recovery-codes/status")) {
    return ok({
      remainingCount: 6,
      totalCount: 6,
      lastGeneratedAt: "2026-01-01T00:00:00.000Z",
    });
  }
  if (url.includes("/org/members")) {
    return ok([]);
  }
  if (url.includes("/org/invitations")) {
    return ok([]);
  }
  if (url.includes("/contexts?includeArchived=false")) {
    return ok([CONTEXT_FIXTURE]);
  }
  if (url.includes(`/contexts/${CTX_ID}/accounts`)) {
    return ok([ACCOUNT_FIXTURE]);
  }
  if (url.includes(`/contexts/${CTX_ID}/categories`)) {
    return ok(CATEGORIES_FIXTURE);
  }
  if (url.includes("/currencies/rates")) {
    return ok([]);
  }
  if (url.includes("/currencies")) {
    return ok([
      {
        code: "BRL",
        name: "Real Brasileiro",
        symbol: "R$",
        decimalPlaces: 2,
        isActive: true,
      },
      {
        code: "USD",
        name: "Dólar Americano",
        symbol: "$",
        decimalPlaces: 2,
        isActive: true,
      },
    ]);
  }
  return null;
}

function renderWithProviders(ui: React.ReactNode) {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <RouterProvider>
          <AuthProvider>
            <FinanceWorkspaceProvider>{ui}</FinanceWorkspaceProvider>
          </AuthProvider>
        </RouterProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}

function QuickEntryLauncherHarness() {
  const { activeContext, openQuickEntry, quickEntryOpen } =
    useFinanceWorkspace();
  return (
    <div>
      {activeContext && (
        <button
          type="button"
          onClick={() => openQuickEntry()}
        >
          Abrir Lançamento Teste
        </button>
      )}
      <span data-testid="qe-open-state">
        {quickEntryOpen ? "OPEN" : "CLOSED"}
      </span>
      <QuickEntryDrawer />
    </div>
  );
}

describe("TASK-009 — Guia Contextual (?) & Guia de Uso da Plataforma", () => {
  it("Catálogo único contém todas as 102 entradas válidas e 100% em linguagem humana", () => {
    expect(HELP_ENTRIES_LIST).toHaveLength(102);

    const uniqueIds = new Set(HELP_ENTRIES_LIST.map((e) => e.id));
    expect(uniqueIds.size).toBe(102);
    expect(Object.keys(HELP_CATALOG)).toHaveLength(102);
    expect(HELP_CATALOG["profile.singleKeyShortcuts"].whatIs).not.toMatch(
      /\bdrawer\b/i,
    );

    for (const entry of HELP_ENTRIES_LIST) {
      expect(entry.title.trim().length).toBeGreaterThan(2);
      expect(entry.screen.trim().length).toBeGreaterThan(2);
      expect(entry.whatIs.trim().length).toBeGreaterThan(10);
      expect(entry.impact.trim().length).toBeGreaterThan(10);

      const combined =
        `${entry.title} | ${entry.screen} | ${entry.whatIs} | ${entry.impact}`;
      expect(combined).not.toMatch(TECHNICAL_LEAK_REGEX);
    }
  });

  it("HelpTip possui tabIndex={-1}, type='button', não dispara submit nem marca checkbox vizinho e mantém apenas 1 balão aberto por vez", () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());

    function FormSandbox() {
      const [checked, setChecked] = useState(false);
      return (
        <form onSubmit={onSubmit}>
          <div className="flex items-center gap-1.5">
            <label>
              <input
                type="checkbox"
                checked={checked}
                onChange={(e) => setChecked(e.target.checked)}
              />
              <span>Pagar utilizando reserva</span>
            </label>
            <HelpTip topicId="entry.useReserve" />
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor="sb-account">Conta prevista</label>
            <HelpTip topicId="entry.account" />
            <input id="sb-account" type="text" />
          </div>
        </form>
      );
    }

    render(<FormSandbox />);

    const reserveHelpBtn = screen.getByTitle(
      /Explicação sobre Pagar utilizando uma reserva financeira/i,
    );
    const accountHelpBtn = screen.getByTitle(
      /Explicação sobre Conta \/ Banco de saída ou entrada/i,
    );

    expect(reserveHelpBtn.getAttribute("type")).toBe("button");
    expect(reserveHelpBtn.getAttribute("tabindex")).toBe("-1");
    expect(reserveHelpBtn.getAttribute("aria-label")).toBe("Ajuda contextual");
    expect(accountHelpBtn.getAttribute("type")).toBe("button");
    expect(accountHelpBtn.getAttribute("tabindex")).toBe("-1");
    expect(accountHelpBtn.getAttribute("aria-label")).toBe("Ajuda contextual");

    const checkbox = screen.getByRole("checkbox") as HTMLInputElement;
    expect(checkbox.checked).toBe(false);

    // Clicar no "?" não submete form nem altera checkbox vizinho
    fireEvent.click(reserveHelpBtn);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(checkbox.checked).toBe(false);
    expect(
      screen.getByRole("dialog", {
        name: /Guia: Pagar utilizando uma reserva financeira/i,
      }),
    ).toBeTruthy();

    // Clicar no segundo "?" fecha o primeiro e deixa só 1 aberto
    fireEvent.click(accountHelpBtn);
    expect(onSubmit).not.toHaveBeenCalled();

    const openHelpDialogs = screen.getAllByRole("dialog", { name: /^Guia:/i });
    expect(openHelpDialogs).toHaveLength(1);
    expect(openHelpDialogs[0]?.getAttribute("aria-label")).toMatch(
      /Conta \/ Banco de saída ou entrada/i,
    );

    // Re-clicar no mesmo "?" fecha o balão
    fireEvent.click(accountHelpBtn);
    expect(screen.queryAllByRole("dialog", { name: /^Guia:/i })).toHaveLength(0);
  });

  it("QuickEntryDrawer exibe '?' em Conta prevista, alterna balões exclusivamente e isola tecla Esc do Drawer pai", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const base = mockBaseWorkspace(String(input));
        if (base) return base;
        return ok([]);
      }),
    );

    renderWithProviders(<QuickEntryLauncherHarness />);

    const launchBtn = await screen.findByRole("button", {
      name: /Abrir Lançamento Teste/i,
    });
    fireEvent.click(launchBtn);

    await screen.findByLabelText(/^Conta \/ Banco de saída/i);

    // Alterna para "Ainda vou pagar" para exibir explicitamente o label "Conta / Banco previsto de saída"
    fireEvent.click(screen.getByRole("button", { name: /Ainda vou pagar/i }));
    await screen.findByLabelText(/^Conta \/ Banco previsto de saída/i);

    const accountHelpBtn = screen.getByTitle(
      /Explicação sobre Conta \/ Banco de saída ou entrada/i,
    );
    expect(accountHelpBtn.getAttribute("tabindex")).toBe("-1");
    expect(accountHelpBtn.getAttribute("type")).toBe("button");

    fireEvent.click(accountHelpBtn);

    const popover = screen.getByRole("dialog", {
      name: /Guia: Conta \/ Banco de saída ou entrada/i,
    });
    expect(
      within(popover).getByText(
        /Enquanto estiver marcado como Ainda vou pagar\/receber, a conta prevista serve apenas de planejamento e não altera o saldo bancário real\./i,
      ),
    ).toBeTruthy();
    expect(popover.textContent ?? "").not.toMatch(TECHNICAL_LEAK_REGEX);

    // 1º Esc fecha APENAS o balão "?" mantendo o QuickEntryDrawer aberto!
    fireEvent.keyDown(window, { key: "Escape" });

    expect(
      screen.queryByRole("dialog", {
        name: /Guia: Conta \/ Banco de saída ou entrada/i,
      }),
    ).toBeNull();
    expect(screen.getByTestId("qe-open-state").textContent).toBe("OPEN");

    // 2º Esc agora fecha o Drawer pai normalmente
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.getByTestId("qe-open-state").textContent).toBe("CLOSED");
    });
  });

  it("RecurrenceRuleDrawer exibe '?' em Natureza orçamentária e indexação (% sobre receita) e isola Esc", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const base = mockBaseWorkspace(String(input));
        if (base) return base;
        return ok([]);
      }),
    );

    const onClose = vi.fn();

    renderWithProviders(
      <RecurrenceRuleDrawer
        open
        editingRule={null}
        onClose={onClose}
        context={CONTEXT_FIXTURE}
        accounts={[ACCOUNT_FIXTURE]}
        categories={CATEGORIES_FIXTURE as CategoryDto[]}
        onSuccess={vi.fn()}
      />,
    );

    const natureHelpBtn = await screen.findByTitle(
      /Explicação sobre Como estimar no próximo ano/i,
    );
    fireEvent.click(natureHelpBtn);

    const popover = screen.getByRole("dialog", {
      name: /Guia: Como estimar no próximo ano/i,
    });
    expect(
      within(popover).getByText(
        /Pela média dos gastos, Valor fixo do contrato, Conta anual em mês fixo ou Meses específicos/i,
      ),
    ).toBeTruthy();

    // Esc fecha apenas o balão e NÃO chama onClose da RecurrenceRuleDrawer
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryAllByRole("dialog", { name: /^Guia:/i })).toHaveLength(0);

    // Alterna para % sobre receita e confere ? de percentual
    fireEvent.click(screen.getByRole("radio", { name: /% sobre receita/i }));
    const pctHelpBtn = screen.getByTitle(
      /Explicação sobre Percentual \(%\)/i,
    );
    fireEvent.click(pctHelpBtn);
    expect(
      screen.getByRole("dialog", {
        name: /Guia: Percentual \(%\)/i,
      }),
    ).toBeTruthy();
  });

  it("Telas de Configurações (Cartão, Categorias, Centro de Custo, Perfil, Equipe e Moedas) exibem ícones '?' nos labels esperados", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const base = mockBaseWorkspace(String(input));
        if (base) return base;
        return ok([]);
      }),
    );

    const emptyCards: CreditCardDto[] = [];
    void emptyCards;

    // 1. Cartão + Centro de Custo + Categoria Drawer
    const { unmount } = renderWithProviders(
      <>
        <CardDrawer
          open
          onClose={vi.fn()}
          contextId={CTX_ID}
          contextCurrencyCode="BRL"
          accounts={[ACCOUNT_FIXTURE]}
          currencies={[]}
          onSuccess={vi.fn()}
        />
        <CostCenterDrawer
          open
          contextId={CTX_ID}
          contextName={CONTEXT_FIXTURE.name}
          currencyCode="BRL"
          editingCostCenter={null}
          onClose={vi.fn()}
          onSaved={vi.fn()}
        />
        <CategoryFormDrawer
          open
          contextId={CTX_ID}
          contextName={CONTEXT_FIXTURE.name}
          mode={{ kind: "CREATE_ROOT", defaultNature: "EXPENSE" }}
          allCategories={CATEGORIES_FIXTURE}
          onClose={vi.fn()}
          onSaved={vi.fn()}
        />
      </>,
    );

    expect(
      await screen.findByTitle(
        /Explicação sobre Dia de fechamento \(1–31\)/i,
      ),
    ).toBeTruthy();
    expect(
      screen.getByTitle(/Explicação sobre Limite total de crédito/i),
    ).toBeTruthy();
    expect(
      screen.getByTitle(/Explicação sobre Teto orçamentário mensal/i),
    ).toBeTruthy();
    expect(
      screen.getByTitle(/Explicação sobre Classificação no Resultado \(DRE\)/i),
    ).toBeTruthy();

    unmount();

    // 2. Perfil & Organização + Equipe + Moedas
    renderWithProviders(
      <>
        <ProfileSettingsPage />
        <TeamPermissionsPage />
        <CurrenciesPage />
      </>,
    );

    expect(
      await screen.findByTitle(
        /Explicação sobre Prazo das contas a descontar do Saldo Livre/i,
      ),
    ).toBeTruthy();
    expect(
      screen.getByTitle(/Explicação sobre Códigos pessoais de recuperação/i),
    ).toBeTruthy();

    const addMemberBtn = await screen.findByRole("button", {
      name: /Adicionar Membro/i,
    });
    fireEvent.click(addMemberBtn);
    expect(
      await screen.findByTitle(
        /Explicação sobre Modalidade de integração de membro/i,
      ),
    ).toBeTruthy();

    const customRateBtn = await screen.findByRole("button", {
      name: /Cotação Personalizada/i,
    });
    fireEvent.click(customRateBtn);
    expect(
      await screen.findByTitle(
        /Explicação sobre Taxa personalizada da organização/i,
      ),
    ).toBeTruthy();
  });

  it("Menu do usuário no AppShell abre o 'Guia de Uso' completo com busca instantânea", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const base = mockBaseWorkspace(String(input));
        if (base) return base;
        return ok([]);
      }),
    );

    renderWithProviders(
      <AppShell>
        <div>Conteúdo principal</div>
      </AppShell>,
    );

    const userMenuBtn = await screen.findByRole("button", {
      name: /Menu do usuário/i,
    });
    fireEvent.click(userMenuBtn);

    const guideMenuItem = await screen.findByRole("menuitem", {
      name: /Guia de Uso/i,
    });
    fireEvent.click(guideMenuItem);

    const guideDialog = await screen.findByRole("dialog", {
      name: /Guia Rápido de Uso/i,
    });
    expect(
      within(guideDialog).getByText(/5 Pilares da Plataforma/i),
    ).toBeTruthy();
    expect(
      within(guideDialog).getByText(/Glossário de Campos \(102\)/i),
    ).toBeTruthy();

    const searchInput = within(guideDialog).getByRole("searchbox", {
      name: /Buscar assunto ou campo no Guia de Uso/i,
    });
    fireEvent.change(searchInput, {
      target: { value: "Como estimar no próximo ano" },
    });

    expect(
      within(guideDialog).getByText(/Glossário de Campos \(1\)/i),
    ).toBeTruthy();
    expect(
      within(guideDialog).getByText(
        /Indica como o sistema deve sugerir o orçamento desta conta na virada do ano/i,
      ),
    ).toBeTruthy();
    expect(guideDialog.textContent ?? "").not.toMatch(TECHNICAL_LEAK_REGEX);
  });
it("QA Cenários 04 e 06: fecha ao clicar fora (mantém aberto ao clicar dentro) e limita largura/posição em viewport mobile 375px", () => {
    const originalInnerWidth = window.innerWidth;
    try {
      const { unmount } = render(
        <div>
          <div data-testid="outside-area">Área externa</div>
          <label>
            Conta prevista
            <HelpTip topicId="entry.account" />
          </label>
        </div>,
      );

      const trigger = screen.getByRole("button", { name: /Ajuda contextual/i });
      fireEvent.click(trigger);

      const popover = screen.getByRole("dialog");
      expect(popover.parentElement).toBe(document.body);

      fireEvent.mouseDown(popover);
      expect(screen.getByRole("dialog")).toBeTruthy();

      fireEvent.mouseDown(screen.getByTestId("outside-area"));
      expect(screen.queryByRole("dialog")).toBeNull();
      unmount();

      Object.defineProperty(window, "innerWidth", {
        configurable: true,
        writable: true,
        value: 375,
      });
      const origRect = HTMLElement.prototype.getBoundingClientRect;
      vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
        function (this: HTMLElement) {
          if (this.getAttribute("data-help-topic") === "entry.useReserve") {
            return {
              left: 340,
              right: 356,
              top: 100,
              bottom: 116,
              width: 16,
              height: 16,
              x: 340,
              y: 100,
              toJSON: () => ({}),
            } as DOMRect;
          }
          return origRect.call(this);
        },
      );

      render(
        <label>
          Natureza orçamentária
          <HelpTip topicId="entry.useReserve" />
        </label>,
      );

      fireEvent.click(screen.getByRole("button", { name: /Ajuda contextual/i }));
      const mobileDialog = screen.getByRole("dialog");
      const width = Number.parseFloat(mobileDialog.style.width);
      const left = Number.parseFloat(mobileDialog.style.left);

      expect(mobileDialog.parentElement).toBe(document.body);
      expect(width).toBe(320);
      expect(left).toBeGreaterThanOrEqual(12);
      expect(left).toBeLessThanOrEqual(43);
      expect(left + width).toBeLessThanOrEqual(363);
    } finally {
      vi.restoreAllMocks();
      Object.defineProperty(window, "innerWidth", {
        configurable: true,
        writable: true,
        value: originalInnerWidth,
      });
    }
  });
});

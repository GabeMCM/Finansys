import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type {
  FinancialAccountDto,
  FinancialContextDto,
  FinancialEntryDto,
  PrintReportSnapshotDto,
} from "@finance/contracts";
import { AuthProvider } from "@/app/providers/AuthProvider.tsx";
import { FinanceWorkspaceProvider } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { ThemeProvider } from "@/app/providers/ThemeProvider.tsx";
import { ToastProvider, useToast } from "@/app/providers/ToastProvider.tsx";
import {
  UI_SCALE_CHANGE_EVENT,
  UI_SCALE_STORAGE_KEY,
  UiScaleProvider,
  useUiScale,
} from "@/app/providers/UiScaleProvider.tsx";
import { RouterProvider } from "@/app/router.tsx";
import { ReconciliationPage } from "@/features/accounts/ReconciliationPage.tsx";
import { EntryDetailDrawer } from "@/features/ledger/EntryDetailDrawer.tsx";
import { CycleClosurePage } from "@/features/planning/CycleClosurePage.tsx";
import { PrintReportLayout } from "@/features/reporting/PrintReportLayout.tsx";
import { ProfileSettingsPage } from "@/features/settings/ProfileSettingsPage.tsx";
import { HELP_CATALOG } from "@/shared/help/helpCatalog.ts";
import { AppShell } from "@/shared/layout/AppShell.tsx";
import { Drawer } from "@/shared/ui/Drawer.tsx";
import {
  closeAllHelpTips,
  getEffectiveCssZoom,
  HelpTip,
} from "@/shared/ui/HelpTip.tsx";
import { InlineAccountCreateModal } from "@/shared/ui/InlineAccountCreateModal.tsx";
import { InlineCategoryCreatePopover } from "@/shared/ui/InlineCategoryCreatePopover.tsx";
import { InlinePaymentMethodModal } from "@/shared/ui/InlinePaymentMethodModal.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";

const ORG_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CTX_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const USER_ID = "99999999-9999-4999-8999-999999999999";
const ACC_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const CAT_ID = "11111111-1111-4111-8111-111111111111";
const ENTRY_ID = "33333333-3333-4333-8333-333333333333";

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
      meta: { requestId: "req_task016_ui", warnings: [] },
    }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

const CONTEXT_MAIN: FinancialContextDto = {
  id: CTX_ID,
  organizationId: ORG_ID,
  name: "Família Rocha",
  contextType: "FAMILY",
  description: null,
  defaultCurrencyCode: "BRL",
  timezone: "America/Sao_Paulo",
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const ACCOUNT_MAIN: FinancialAccountDto = {
  id: ACC_ID,
  organizationId: ORG_ID,
  contextId: CTX_ID,
  name: "Conta Corrente Itaú",
  institution: "Itaú",
  accountType: "CHECKING",
  currencyCode: "BRL",
  initialBalanceMinor: 100_000,
  initialBalanceDate: "2026-01-01",
  derivedCurrentBalanceMinor: 250_000,
  isLiquid: true,
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function mockBaseWorkspace(url: string): Response | null {
  if (url.includes("/auth/refresh")) {
    return ok({
      accessToken: "jwt-task016",
      expiresIn: 900,
      activeOrganization: {
        id: ORG_ID,
        name: "Rocha Holdings",
        slug: "rocha-holdings",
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
        email: "maria@empresa.com.br",
        fullName: "Maria Oliveira",
        preferredLocale: "pt-BR",
        preferredTimezone: "America/Sao_Paulo",
        status: "ACTIVE",
        emailVerifiedAt: "2026-01-01T00:00:00.000Z",
        mustChangePassword: false,
        singleKeyShortcutsEnabled: true,
      },
      activeOrganization: {
        id: ORG_ID,
        name: "Rocha Holdings",
        slug: "rocha-holdings",
        baseCurrencyCode: "BRL",
        defaultTimezone: "America/Sao_Paulo",
        committedHorizonMode: "END_OF_MONTH",
        status: "ACTIVE",
        role: "OWNER",
      },
      organizations: [
        {
          id: ORG_ID,
          name: "Rocha Holdings",
          slug: "rocha-holdings",
          baseCurrencyCode: "BRL",
          defaultTimezone: "America/Sao_Paulo",
          committedHorizonMode: "END_OF_MONTH",
          status: "ACTIVE",
          role: "OWNER",
        },
      ],
      contextPermissions: {
        [CTX_ID]: [
          "context:read",
          "account:read",
          "account:create",
          "account:reconcile",
          "entry:read",
          "entry:create",
          "entry:update",
          "entry:settle",
          "entry:cancel",
          "entry:reverse",
          "entry:attach",
          "category:read",
          "category:create",
          "recurrence:read",
          "cycle:read",
          "cycle:close",
          "reserve:read",
          "card:read",
          "report:read",
        ],
      },
    });
  }
  if (url.includes("/currencies")) {
    return ok([
      {
        code: "BRL",
        name: "Real Brasileiro",
        symbol: "R$",
        decimals: 2,
        isActive: true,
      },
    ]);
  }
  if (url.includes("/contexts") && url.includes("/accounts")) {
    return ok([ACCOUNT_MAIN]);
  }
  if (url.includes("/contexts") && url.includes("/categories")) {
    return ok([]);
  }
  if (url.includes("/contexts") && url.includes("/cost-centers")) {
    return ok([]);
  }
  if (url.endsWith("/contexts") || url.includes("/contexts?")) {
    return ok([CONTEXT_MAIN]);
  }
  if (url.includes("/payment-methods")) {
    return ok([]);
  }
  if (url.includes("/recovery-codes/status")) {
    return ok({
      remainingCount: 6,
      totalCount: 6,
      lastGeneratedAt: "2026-01-01T10:00:00.000Z",
    });
  }
  return null;
}

function renderWithProviders(ui: React.ReactNode) {
  return render(
    <UiScaleProvider>
      <ThemeProvider>
        <ToastProvider>
          <RouterProvider>
            <AuthProvider>
              <FinanceWorkspaceProvider>{ui}</FinanceWorkspaceProvider>
            </AuthProvider>
          </RouterProvider>
        </ToastProvider>
      </ThemeProvider>
    </UiScaleProvider>,
  );
}

afterEach(() => {
  closeAllHelpTips();
  cleanup();
  window.localStorage.clear();
  document.documentElement.removeAttribute("data-ui-scale");
  document.documentElement.style.zoom = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("TASK-016 — Escala Visual em Desktop e Garantia Estrutural de Botões Visíveis", () => {
  it("UiScaleProvider aplica balanced (85%) por padrão, rejeita valor inválido, persiste alterações e dispara evento", () => {
    window.localStorage.setItem(UI_SCALE_STORAGE_KEY, "invalido");
    const events: CustomEvent<{ preset: string; factor: number }>[] = [];
    const listener = (ev: Event) => {
      events.push(ev as CustomEvent<{ preset: string; factor: number }>);
    };
    window.addEventListener(UI_SCALE_CHANGE_EVENT, listener);

    function Harness() {
      const { preset, factor, setPreset } = useUiScale();
      return (
        <div>
          <span data-testid="scale-readout">{`${preset}:${factor}`}</span>
          <button type="button" onClick={() => setPreset("compact")}>
            Compacta
          </button>
          <button type="button" onClick={() => setPreset("default")}>
            Padrão
          </button>
        </div>
      );
    }

    render(
      <UiScaleProvider>
        <Harness />
      </UiScaleProvider>,
    );

    expect(screen.getByTestId("scale-readout").textContent).toBe("balanced:0.85");
    expect(document.documentElement.getAttribute("data-ui-scale")).toBe(
      "balanced",
    );

    fireEvent.click(screen.getByRole("button", { name: "Compacta" }));
    expect(screen.getByTestId("scale-readout").textContent).toBe("compact:0.75");
    expect(window.localStorage.getItem(UI_SCALE_STORAGE_KEY)).toBe("compact");
    expect(document.documentElement.getAttribute("data-ui-scale")).toBe(
      "compact",
    );
    expect(events.some((e) => e.detail.preset === "compact" && e.detail.factor === 0.75)).toBe(true);

    act(() => {
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: UI_SCALE_STORAGE_KEY,
          newValue: "default",
        }),
      );
    });
    expect(screen.getByTestId("scale-readout").textContent).toBe("default:1");
    expect(document.documentElement.getAttribute("data-ui-scale")).toBe(
      "default",
    );

    window.removeEventListener(UI_SCALE_CHANGE_EVENT, listener);
  });

  it("Drawer, Modal, InlineCategoryCreatePopover, InlineAccountCreateModal, InlinePaymentMethodModal e PrintReportLayout garantem portais e rodapés fixos", () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const base = mockBaseWorkspace(String(input));
      return base ?? ok([]);
    }));

    const { unmount: unmountDrawer } = render(
      <Drawer
        open
        onClose={() => {}}
        title="Novo lançamento com título muito extenso para validar truncamento"
        footer={<button type="button">Salvar lançamento</button>}
      >
        <div>Corpo rolável</div>
      </Drawer>,
    );
    const drawerDialog = screen.getByRole("dialog");
    expect(drawerDialog.parentElement?.parentElement).toBe(document.body);
    expect(drawerDialog.className).toContain("max-h-[92dvh]");
    expect(drawerDialog.className).toContain("sm:max-h-full");
    expect(drawerDialog.className).toContain("sm:h-full");
    expect(drawerDialog.className).toContain("overflow-hidden");
    const drawerClose = within(drawerDialog).getByRole("button", {
      name: /Fechar painel/i,
    });
    expect(drawerClose.className).toContain("shrink-0");
    expect(drawerClose.parentElement?.className).toContain("shrink-0");
    const drawerBody = screen.getByText("Corpo rolável").parentElement;
    expect(drawerBody?.className).toContain("min-h-0");
    expect(drawerBody?.className).toContain("flex-1");
    expect(drawerBody?.className).toContain("overflow-y-auto");
    expect(drawerBody?.className).toContain("overscroll-contain");
    const drawerFooter = within(drawerDialog).getByRole("button", {
      name: "Salvar lançamento",
    }).parentElement;
    expect(drawerFooter?.className).toContain("shrink-0");
    expect(drawerFooter?.className).toContain("flex-wrap");
    unmountDrawer();

    const { unmount: unmountModal } = render(
      <Modal
        open
        onClose={() => {}}
        title="Janela central"
        footer={<button type="button">Confirmar</button>}
      >
        <div>Miolo modal</div>
      </Modal>,
    );
    const modalDialog = screen.getByRole("dialog");
    expect(modalDialog.parentElement?.parentElement).toBe(document.body);
    expect(modalDialog.className).toContain("max-h-full");
    expect(modalDialog.className).toContain("overflow-hidden");
    expect(
      within(modalDialog).getByRole("button", { name: /Fechar janela/i }).className,
    ).toContain("shrink-0");
    expect(screen.getByText("Miolo modal").parentElement?.className).toContain(
      "min-h-0",
    );
    expect(screen.getByText("Miolo modal").parentElement?.className).toContain(
      "overflow-y-auto",
    );
    expect(
      within(modalDialog).getByRole("button", { name: "Confirmar" }).parentElement
        ?.className,
    ).toContain("shrink-0");
    expect(
      within(modalDialog).getByRole("button", { name: "Confirmar" }).parentElement
        ?.className,
    ).toContain("flex-wrap");
    unmountModal();

    const { unmount: unmountCat } = render(
      <ToastProvider>
        <InlineCategoryCreatePopover
          open
          contextId={CTX_ID}
          contextName="Família"
          nature="EXPENSE"
          onClose={() => {}}
          onCreated={() => {}}
        />
      </ToastProvider>,
    );
    const catDialog = screen.getByRole("dialog");
    expect(catDialog.parentElement?.parentElement).toBe(document.body);
    expect(catDialog.parentElement?.className).toContain("z-[60]");
    expect(catDialog.className).toContain("max-h-full");
    expect(catDialog.className).toContain("overflow-hidden");
    fireEvent.click(
      within(catDialog).getByRole("button", {
        name: /Mais opções \(DRE e cor\)/i,
      }),
    );
    const catFooter = within(catDialog).getByRole("button", {
      name: /Criar e selecionar/i,
    }).parentElement;
    expect(catFooter?.className).toContain("shrink-0");
    expect(catFooter?.className).toContain("flex-wrap");
    const catBody = catDialog.children[1];
    expect(catBody.className).toContain("min-h-0");
    expect(catBody.className).toContain("flex-1");
    expect(catBody.className).toContain("overflow-y-auto");
    unmountCat();

    const { unmount: unmountAcc } = renderWithProviders(
      <InlineAccountCreateModal
        open
        contextId={CTX_ID}
        contextName="Família"
        onClose={() => {}}
        onCreated={() => {}}
      />,
    );
    const accDialog = screen.getByRole("dialog");
    expect(accDialog.parentElement?.className).toContain("z-[60]");
    expect(accDialog.className).toContain("max-h-full");
    expect(accDialog.className).toContain("overflow-hidden");
    expect(accDialog.children[0].className).toContain("shrink-0");
    expect(accDialog.children[1].className).toContain("min-h-0");
    expect(accDialog.children[1].className).toContain("overflow-y-auto");
    expect(accDialog.children[2].className).toContain("shrink-0");
    expect(accDialog.children[2].className).toContain("flex-wrap");
    unmountAcc();

    const { unmount: unmountPm } = renderWithProviders(
      <InlinePaymentMethodModal
        open
        accountId={ACC_ID}
        accountName="Itaú"
        onClose={() => {}}
        onCreated={() => {}}
      />,
    );
    const pmOverlay = screen.getByRole("dialog");
    expect(pmOverlay.className).toContain("z-[60]");
    const pmCard = pmOverlay.children[1];
    expect(pmCard.className).toContain("max-h-full");
    expect(pmCard.className).toContain("overflow-hidden");
    expect(pmCard.children[0].className).toContain("shrink-0");
    expect(pmCard.children[1].className).toContain("min-h-0");
    expect(pmCard.children[1].className).toContain("overflow-y-auto");
    expect(pmCard.children[2].className).toContain("shrink-0");
    expect(pmCard.children[2].className).toContain("flex-wrap");
    unmountPm();

    const printSnapshot: PrintReportSnapshotDto = {
      reportType: "CASH_FLOW_REALIZED",
      title: "Fluxo de Caixa Realizado",
      organizationName: "Rocha Holdings",
      contextNames: ["Família"],
      periodLabel: "2026",
      currencyCode: "BRL",
      generatedAt: "2026-04-10T12:00:00.000Z",
      generatedByName: "Maria Oliveira",
      payload: {
        organizationId: ORG_ID,
        contextIds: [CTX_ID],
        currencyCode: "BRL",
        groupBy: "MONTH",
        from: "2026-01-01",
        to: "2026-01-31",
        openingBalanceMinor: 1000,
        totalInflowsMinor: 500,
        totalOutflowsMinor: 200,
        netCashGenerationMinor: 300,
        closingBalanceMinor: 1300,
        eliminatedTransfersMinor: 0,
        periods: [],
        appliedRates: [],
        missingExchangeRates: [],
        warnings: [],
      },
    };
    const { unmount: unmountPrint } = render(
      <PrintReportLayout snapshot={printSnapshot} onClose={() => {}} />,
    );
    const printOverlay = screen.getByRole("dialog", {
      name: /Versão executiva para impressão/i,
    });
    expect(printOverlay.parentElement).toBe(document.body);
    const printPaper = printOverlay.firstElementChild as HTMLElement;
    expect(printPaper.className).toContain("max-h-full");
    expect(printPaper.children[0].className).toContain("shrink-0");
    expect(printPaper.children[0].className).toContain("flex-wrap");
    expect(printPaper.children[1].className).toContain("min-h-0");
    expect(printPaper.children[1].className).toContain("overflow-y-auto");
    unmountPrint();
  });

  it("ToastProvider desloca notificações para o topo direito quando overlay abre e restaura ao fechar", () => {
    function Harness() {
      const [drawerOpen, setDrawerOpen] = useState(false);
      const [modalOpen, setModalOpen] = useState(false);
      const { pushToast } = useToast();
      return (
        <div>
          <button type="button" onClick={() => setDrawerOpen((v) => !v)}>
            Toggle Drawer
          </button>
          <button type="button" onClick={() => setModalOpen((v) => !v)}>
            Toggle Modal
          </button>
          <button
            type="button"
            onClick={() => pushToast({ tone: "success", message: "Salvo!" })}
          >
            Disparar toast
          </button>
          <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} title="D">
            <div>Conteúdo D</div>
          </Drawer>
          <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="M">
            <div>Conteúdo M</div>
          </Modal>
        </div>
      );
    }

    render(
      <ToastProvider>
        <Harness />
      </ToastProvider>,
    );

    const container = document.querySelector("[data-toast-position]") as HTMLElement;
    expect(container).not.toBeNull();
    expect(container.getAttribute("data-no-print")).toBe("true");
    expect(container.getAttribute("data-toast-position")).toBe("bottom");
    expect(container.className).toContain("z-[80]");
    expect(container.className).toContain("bottom-[4.5rem]");
    expect(container.className).toContain("lg:bottom-4");

    fireEvent.click(screen.getByRole("button", { name: "Toggle Drawer" }));
    expect(container.getAttribute("data-toast-position")).toBe("top");
    expect(container.className).toContain(
      "sm:top-[calc(var(--topbar-height)+0.75rem)]",
    );

    fireEvent.click(screen.getByRole("button", { name: "Disparar toast" }));
    const toastNode = screen.getByText("Salvo!").closest("div.pointer-events-auto");
    expect(toastNode?.className).toContain("animate-toast-in-top");

    // Abrindo um segundo overlay e fechando só o primeiro mantém no topo
    fireEvent.click(screen.getByRole("button", { name: "Toggle Modal" }));
    fireEvent.click(screen.getByRole("button", { name: "Toggle Drawer" }));
    expect(container.getAttribute("data-toast-position")).toBe("top");

    // Fechando o último overlay volta para baixo
    fireEvent.click(screen.getByRole("button", { name: "Toggle Modal" }));
    expect(container.getAttribute("data-toast-position")).toBe("bottom");
  });

  it("HelpTip calcula posição com currentCSSZoom, posiciona acima sem transform e reage a ledger:ui-scale-change", () => {
    const originalInnerWidth = window.innerWidth;
    const originalInnerHeight = window.innerHeight;
    try {
      Object.defineProperty(window, "innerWidth", {
        configurable: true,
        writable: true,
        value: 1280,
      });
      Object.defineProperty(window, "innerHeight", {
        configurable: true,
        writable: true,
        value: 600,
      });

      const origRect = HTMLElement.prototype.getBoundingClientRect;
      vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
        function (this: HTMLElement) {
          if (this.getAttribute("data-help-topic") === "profile.displayScale") {
            return {
              left: 1180,
              right: 1196,
              top: 520,
              bottom: 536,
              width: 16,
              height: 16,
              x: 1180,
              y: 520,
              toJSON: () => ({}),
            } as DOMRect;
          }
          return origRect.call(this);
        },
      );

      render(<HelpTip topicId="profile.displayScale" />);
      const trigger = screen.getByRole("button", { name: /Ajuda contextual/i });
      Object.defineProperty(trigger, "currentCSSZoom", {
        configurable: true,
        value: 0.85,
      });
      expect(getEffectiveCssZoom(trigger)).toBe(0.85);

      fireEvent.click(trigger);
      const popover = screen.getByRole("dialog", { name: /Guia: Tamanho da tela/i });
      expect(popover.style.transform).toBe("");
      expect(popover.style.top).toBe("");
      expect(Number.parseFloat(popover.style.bottom)).toBeCloseTo(
        (600 - 520 + 8) / 0.85,
        1,
      );
      expect(Number.parseFloat(popover.style.maxHeight)).toBeGreaterThanOrEqual(
        120,
      );
      expect(popover.className).toContain("overflow-y-auto");
      expect(popover.className).toContain("animate-fade-in");

      // Simula troca de escala para 75% em tempo real
      Object.defineProperty(trigger, "currentCSSZoom", {
        configurable: true,
        value: 0.75,
      });
      act(() => {
        window.dispatchEvent(
          new CustomEvent(UI_SCALE_CHANGE_EVENT, {
            detail: { preset: "compact", factor: 0.75 },
          }),
        );
      });
      expect(Number.parseFloat(popover.style.bottom)).toBeCloseTo(
        (600 - 520 + 8) / 0.75,
        1,
      );
    } finally {
      Object.defineProperty(window, "innerWidth", {
        configurable: true,
        writable: true,
        value: originalInnerWidth,
      });
      Object.defineProperty(window, "innerHeight", {
        configurable: true,
        writable: true,
        value: originalInnerHeight,
      });
    }
  });

  it("EntryDetailDrawer organiza ações em 2 faixas sutis sem misturar ações destrutivas ao lado da ação principal", () => {
    vi.stubGlobal("fetch", vi.fn(async () => ok([])));

    const entry: FinancialEntryDto = {
      id: ENTRY_ID,
      organizationId: ORG_ID,
      contextId: CTX_ID,
      entryKind: "EXPENSE",
      originType: "MANUAL",
      amountMode: "FIXED",
      description: "Energia Elétrica",
      isDescriptionAutoDerived: false,
      categoryId: CAT_ID,
      categoryName: "Moradia",
      subcategoryId: null,
      subcategoryName: null,
      costCenterId: null,
      currencyCode: "BRL",
      plannedAmountMinor: 25_000,
      settledAmountMinor: 0,
      remainingAmountMinor: 25_000,
      competenceDate: "2026-04-01",
      dueDate: "2026-04-20",
      lastSettlementDate: null,
      expectedAccountId: ACC_ID,
      expectedPaymentMethodId: null,
      expectedPaymentMethodName: null,
      lastSettledAccountId: null,
      settledAccountIds: [],
      lastSettledPaymentMethodId: null,
      lastSettledPaymentMethodName: null,
      paymentMethodId: null,
      paymentMethodName: null,
      status: "PENDING",
      effectiveStatus: "PENDING",
      dreEligible: true,
      recurrenceRuleId: null,
      isRecurrenceOverride: false,
      commitmentId: null,
      commitmentInstallmentNo: null,
      annualCycleId: null,
      notes: null,
      closedCycleOverrideReason: null,
      cancelledAt: null,
      cancellationReason: null,
      indexation: null,
      createdByUserId: USER_ID,
      createdAt: "2026-04-01T10:00:00.000Z",
      updatedAt: "2026-04-01T10:00:00.000Z",
    };

    renderWithProviders(
      <EntryDetailDrawer
        entry={entry}
        categories={[]}
        accounts={[ACCOUNT_MAIN]}
        canSettle
        canReverse
        canCancel
        canAttach
        onClose={() => {}}
        onRequestSettle={() => {}}
        onRequestReverse={() => {}}
        onRequestCancel={() => {}}
        onRequestDelete={() => {}}
        onRequestEdit={() => {}}
      />,
    );

    const editBtn = screen.getByRole("button", { name: /Editar lançamento/i });
    const delBtn = screen.getByRole("button", {
      name: /Excluir definitivamente/i,
    });
    const closeBtn = screen.getByRole("button", { name: "Fechar" });
    const payBtn = screen.getByRole("button", { name: "Pagar" });

    expect(editBtn.parentElement).toBe(delBtn.parentElement);
    expect(closeBtn.parentElement).toBe(payBtn.parentElement);
    expect(editBtn.parentElement).not.toBe(payBtn.parentElement);
    expect(editBtn.parentElement?.className).toContain("border-b");
  });

  it("AppShell preserva topbar, exibe seletor 'Tamanho da tela', usa contentWidth wide e espelha em ProfileSettingsPage", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const base = mockBaseWorkspace(String(input));
      return base ?? ok([]);
    }));

    renderWithProviders(
      <AppShell contentWidth="wide">
        <ProfileSettingsPage />
      </AppShell>,
    );

    const userMenuBtn = await screen.findByRole("button", {
      name: /Menu do usuário/i,
    });
    const header = userMenuBtn.closest("header");
    expect(header?.className).toContain("min-h-[var(--topbar-height)]");
    expect(header?.className).toContain("flex-wrap");
    expect(header?.className).toContain("sm:flex-nowrap");
    expect(header?.className).toContain("shrink-0");

    const shell = document.querySelector("[data-app-shell='true']");
    expect(shell?.className).toContain("min-h-full");
    expect(shell?.className).toContain("lg:h-full");
    expect(shell?.className).not.toContain("min-h-screen");

    const main = document.querySelector("[data-app-main='true']");
    expect(main?.className).toContain("lg:overflow-y-auto");
    expect(main?.firstElementChild?.className).toContain(
      "max-w-[var(--content-max-wide)]",
    );

    // Seletor no menu do usuário (desktop hidden lg:block)
    fireEvent.click(userMenuBtn);
    const menuGroup = await screen.findByRole("radiogroup", {
      name: "Tamanho da tela",
    });
    expect(menuGroup.parentElement?.className).toContain("hidden lg:block");
    fireEvent.click(within(menuGroup).getByRole("radio", { name: /Compacta/i }));
    expect(document.documentElement.getAttribute("data-ui-scale")).toBe(
      "compact",
    );

    // Espelho em ProfileSettingsPage sincronizado automaticamente
    const pageGroup = screen.getByRole("radiogroup", {
      name: "Tamanho da tela no computador",
    });
    expect(
      within(pageGroup).getByRole("radio", { name: /Compacta/i }).getAttribute(
        "aria-checked",
      ),
    ).toBe("true");
    expect(HELP_CATALOG["profile.displayScale"]).toBeDefined();
    expect(HELP_CATALOG["profile.displayScale"].whatIs).not.toMatch(
      /\b(zoom|css|viewport|dpi|breakpoint|dvh|transform|z-index)\b/i,
    );
  });

  it("ReconciliationPage e CycleClosurePage mantêm barras inferiores aderentes (sticky bottom-14 lg:bottom-0)", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const base = mockBaseWorkspace(url);
      if (base) return base;
      if (url.includes(`/accounts/${ACC_ID}/statement`)) {
        return ok({
          accountId: ACC_ID,
          openingBalanceMinor: 100_000,
          closingBalanceMinor: 250_000,
          movements: [],
        });
      }
      if (url.includes(`/accounts/${ACC_ID}/reconciliations/preview`)) {
        return ok({
          calculatedBalanceMinor: 250_000,
          reportedBalanceMinor: 250_000,
          divergenceMinor: 0,
          requiresAdjustment: false,
        });
      }
      if (url.includes(`/accounts/${ACC_ID}/reconciliations`)) {
        return ok([]);
      }
      if (url.includes(`/accounts/${ACC_ID}`)) {
        return ok(ACCOUNT_MAIN);
      }
      if (url.includes("/closure-review")) {
        return ok({
          year: 2026,
          nextYear: 2027,
          openObligations: [],
          items: [],
          summary: {
            projectedIncomeMinor: 1_000_000,
            projectedExpenseMinor: 600_000,
            plannedReservesMinor: 100_000,
            projectedAnnualResultMinor: 400_000,
          },
        });
      }
      return ok([]);
    }));

    const { unmount } = renderWithProviders(
      <ReconciliationPage accountId={ACC_ID} />,
    );
    const recBtn = await screen.findByRole("button", {
      name: /Registrar conferência de saldo/i,
    });
    expect(recBtn.getAttribute("form")).toBe("reconciliation-form");
    const recBar = recBtn.closest("[data-sticky-action-bar='true']");
    expect(recBar).not.toBeNull();
    expect(recBar?.getAttribute("data-no-print")).toBe("true");
    expect(recBar?.className).toContain("sticky");
    expect(recBar?.className).toContain("bottom-14");
    expect(recBar?.className).toContain("lg:bottom-0");
    unmount();

    renderWithProviders(<CycleClosurePage year={2026} />);
    const step1Btn = await screen.findByRole("button", {
      name: /Avançar para Planejamento de 2027/i,
    });
    const step1Bar = step1Btn.closest("[data-sticky-action-bar='true']");
    expect(step1Bar?.className).toContain("sticky");
    expect(step1Bar?.className).toContain("bottom-14");
    expect(step1Bar?.className).toContain("lg:bottom-0");

    fireEvent.click(step1Btn);
    const step2Btn = await screen.findByRole("button", {
      name: /Revisar e confirmar fechamento/i,
    });
    expect(step2Btn.closest("[data-sticky-action-bar='true']")).not.toBeNull();

    fireEvent.click(step2Btn);
    const step3Btn = await screen.findByRole("button", {
      name: /Confirmar fechamento de 2026 e ativar 2027/i,
    });
    const step3Bar = step3Btn.closest("[data-sticky-action-bar='true']");
    expect(step3Bar).not.toBeNull();
    expect(step3Bar?.className).toContain("border-t-[var(--semantic-warning-accent)]");
    await waitFor(() => {
      expect(step3Btn).toBeEnabled();
    });
  });
});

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
  FinancialAccountDto,
  FinancialContextDto,
  FinancialEntryDto,
} from "@finance/contracts";
import { AuthProvider } from "@/app/providers/AuthProvider.tsx";
import {
  FinanceWorkspaceProvider,
  useFinanceWorkspace,
} from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { ThemeProvider } from "@/app/providers/ThemeProvider.tsx";
import { ToastProvider } from "@/app/providers/ToastProvider.tsx";
import { RouterProvider } from "@/app/router.tsx";
import { EditEntryModal } from "@/features/ledger/EditEntryModal.tsx";
import { ReverseEntryModal } from "@/features/ledger/EntryActionModals.tsx";
import { EntryDetailDrawer } from "@/features/ledger/EntryDetailDrawer.tsx";
import { LedgerPage } from "@/features/ledger/LedgerPage.tsx";
import { QuickEntryDrawer } from "@/features/ledger/QuickEntryDrawer.tsx";
import type {
  CategoryViewDto,
  ClassificationPrefillResponse,
} from "@/shared/api/services.ts";
import { closeAllHelpTips } from "@/shared/ui/HelpTip.tsx";

afterEach(() => {
  closeAllHelpTips();
  cleanup();
  vi.restoreAllMocks();
});

const ORG_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CTX_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const USER_ID = "99999999-9999-4999-8999-999999999999";
const ACC_ITAU_ID = "11111111-1111-4111-8111-111111111111";
const PM_PIX_ID = "22222222-2222-4222-8222-222222222222";
const CAT_ALIM_ID = "33333333-3333-4333-8333-333333333333";
const SUBCAT_UNICA_ID = "44444444-4444-4444-8444-444444444444";
const SUBCAT_MULT_ID = "55555555-5555-4555-8555-555555555555";
const CAT_INCOME_ID = "66666666-6666-4666-8666-666666666666";
const ENTRY_ID = "77777777-7777-4777-8777-777777777777";
const MOV_LATEST_ID = "88888888-8888-4888-8888-888888888888";
const REV_MOV_ID = "abababab-abab-4bab-8bab-abababababab";
const REC_RULE_ID = "cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcdcd";
const COMMITMENT_ID = "efefefef-efef-4fef-8fef-efefefefefef";

const FORBIDDEN_TECHNICAL_TERMS =
  /\b(?:PENDING|CANCELLED|IGNORED|REVERSAL|planned_amount_minor|origin_type|isUnplannedExtra|postReversalAction)\b|Justificativa auditável|movimento inverso auditável/i;

function ok(data: unknown, warnings: unknown[] = [], status = 200) {
  return new Response(
    JSON.stringify({
      data,
      pagination: {
        page: 1,
        pageSize: 50,
        totalItems: Array.isArray(data) ? data.length : 1,
        totalPages: 1,
      },
      meta: { requestId: "req_task018", warnings },
    }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

function apiError(code: string, message: string, status = 422) {
  return new Response(
    JSON.stringify({
      error: {
        code,
        message,
        status,
        requestId: "req_task018_err",
      },
    }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

const CONTEXT_FIXTURE: FinancialContextDto = {
  id: CTX_ID,
  organizationId: ORG_ID,
  name: "Pais",
  contextType: "FAMILY",
  description: null,
  defaultCurrencyCode: "BRL",
  timezone: "America/Sao_Paulo",
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const ACCOUNT_ITAU: FinancialAccountDto = {
  id: ACC_ITAU_ID,
  organizationId: ORG_ID,
  contextId: CTX_ID,
  name: "Itaú",
  institution: "Itaú",
  accountType: "CHECKING",
  currencyCode: "BRL",
  initialBalanceMinor: 500_000,
  initialBalanceDate: "2026-01-01",
  derivedCurrentBalanceMinor: 402_425,
  isLiquid: true,
  status: "ACTIVE",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const CATEGORIES_FIXTURE: CategoryViewDto[] = [
  {
    id: CAT_ALIM_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    parentId: null,
    name: "Alimentação",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_VARIABLE",
    systemCode: null,
    isActive: true,
    allowMultipleMonthlyEntries: false,
    colorToken: "teal",
    iconName: "utensils",
    sortOrder: 1,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: SUBCAT_UNICA_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    parentId: CAT_ALIM_ID,
    name: "Cesta Mensal",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_VARIABLE",
    systemCode: null,
    isActive: true,
    allowMultipleMonthlyEntries: false,
    colorToken: "teal",
    iconName: "tag",
    sortOrder: 1,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: SUBCAT_MULT_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    parentId: CAT_ALIM_ID,
    name: "Restaurante",
    nature: "EXPENSE",
    dreClassification: "OPERATIONAL_VARIABLE",
    systemCode: null,
    isActive: true,
    allowMultipleMonthlyEntries: true,
    colorToken: "amber",
    iconName: "utensils",
    sortOrder: 2,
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
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

function makeEntry(overrides: Partial<FinancialEntryDto> = {}): FinancialEntryDto {
  return {
    id: ENTRY_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    entryKind: "EXPENSE",
    originType: "MANUAL",
    description: "Alimentação · Cesta Mensal",
    notes: null,
    currencyCode: "BRL",
    plannedAmountMinor: 97_575,
    settledAmountMinor: 97_575,
    remainingAmountMinor: 0,
    categoryId: CAT_ALIM_ID,
    categoryName: "Alimentação",
    subcategoryId: SUBCAT_UNICA_ID,
    subcategoryName: "Cesta Mensal",
    costCenterId: null,
    expectedAccountId: ACC_ITAU_ID,
    lastSettledAccountId: ACC_ITAU_ID,
    settledAccountIds: [ACC_ITAU_ID],
    activeSettlementCount: 1,
    latestSettlementMovementId: MOV_LATEST_ID,
    latestSettlementAmountMinor: 97_575,
    latestSettlementCurrencyCode: "BRL",
    latestSettlementEntryCurrencyMinor: 97_575,
    hasLinkedReserveMovement: false,
    competenceDate: "2026-12-15",
    dueDate: "2026-12-15",
    lastSettlementDate: "2026-12-15",
    status: "SETTLED",
    effectiveStatus: "SETTLED",
    dreEligible: true,
    recurrenceRuleId: null,
    commitmentId: null,
    commitmentInstallmentNo: null,
    amountMode: "FIXED",
    indexation: null,
    createdByUserId: USER_ID,
    cancelledAt: null,
    cancellationReason: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-15T00:00:00.000Z",
    ...overrides,
  };
}

function makeReversalMovement() {
  return {
    id: REV_MOV_ID,
    organizationId: ORG_ID,
    contextId: CTX_ID,
    accountId: ACC_ITAU_ID,
    financialEntryId: ENTRY_ID,
    transferId: null,
    bankReconciliationId: null,
    movementType: "REVERSAL" as const,
    direction: "INFLOW" as const,
    amountMinor: 97_575,
    currencyCode: "BRL",
    appliedExchangeRate: "1.00000000",
    movementDate: "2026-12-30",
    description: "Estorno",
    notes: "ajustes",
    reversedByMovementId: null,
    createdByUserId: USER_ID,
    createdAt: "2026-12-30T12:00:00.000Z",
  };
}

function mockBaseWorkspace(url: string): Response | null {
  if (url.includes("/auth/refresh")) {
    return ok({
      accessToken: "jwt-task018",
      expiresIn: 900,
      activeOrganization: {
        id: ORG_ID,
        name: "Família",
        slug: "familia",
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
        email: "ana@familia.test",
        fullName: "Ana",
        preferredLocale: "pt-BR",
        preferredTimezone: "America/Sao_Paulo",
        status: "ACTIVE",
        emailVerifiedAt: "2026-01-01T00:00:00.000Z",
      },
      activeOrganization: {
        id: ORG_ID,
        name: "Família",
        slug: "familia",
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
  if (url.includes("/contexts?includeArchived=false")) {
    return ok([CONTEXT_FIXTURE]);
  }
  if (url.includes(`/accounts/${ACC_ITAU_ID}/payment-methods`)) {
    return ok([
      {
        id: PM_PIX_ID,
        organizationId: ORG_ID,
        contextId: CTX_ID,
        accountId: ACC_ITAU_ID,
        name: "PIX",
        methodKind: "PIX",
        isDefault: true,
        isActive: true,
        sortOrder: 1,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
  }
  if (url.includes(`/contexts/${CTX_ID}/accounts`)) {
    return ok([ACCOUNT_ITAU]);
  }
  if (url.includes(`/contexts/${CTX_ID}/categories`)) {
    return ok(CATEGORIES_FIXTURE);
  }
  if (url.includes(`/contexts/${CTX_ID}/entries/ignored-summary`)) {
    return ok({ totalCount: 0, byCurrency: [] });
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

function QuickEntryHarness() {
  const { activeContext, openQuickEntry } = useFinanceWorkspace();
  return (
    <div>
      {activeContext && (
        <button type="button" onClick={() => openQuickEntry({ tab: "EXPENSE" })}>
          Abrir Novo Lançamento
        </button>
      )}
      <QuickEntryDrawer />
    </div>
  );
}

describe("TASK-018 — Frente 1: ReverseEntryModal & Rótulos Desfazer Recebimento", () => {
  it("PD-02 = C: nenhuma opção vem pré-selecionada (MANUAL, RECURRENCE e COMMITMENT) e botão fica disabled até clique explícito", async () => {
    const fetchMock = vi.fn(async () => ok({}));
    vi.stubGlobal("fetch", fetchMock);

    const origins: Array<FinancialEntryDto> = [
      makeEntry({ originType: "MANUAL" }),
      makeEntry({ originType: "RECURRENCE", recurrenceRuleId: REC_RULE_ID }),
      makeEntry({ originType: "COMMITMENT", commitmentId: COMMITMENT_ID }),
    ];

    for (const item of origins) {
      const { unmount } = render(
        <ToastProvider>
          <ReverseEntryModal
            entry={item}
            accounts={[ACCOUNT_ITAU]}
            canCancel
            onClose={vi.fn()}
            onSuccess={vi.fn()}
          />
        </ToastProvider>,
      );

      const dialog = await screen.findByRole("dialog", {
        name: /Desfazer pagamento/i,
      });
      expect(dialog.textContent ?? "").not.toMatch(FORBIDDEN_TECHNICAL_TERMS);

      const cancelRadio = within(dialog).getByRole("radio", {
        name: /Estornar e cancelar/i,
      }) as HTMLInputElement;
      const keepOpenRadio = within(dialog).getByRole("radio", {
        name: /Estornar e manter em aberto/i,
      }) as HTMLInputElement;
      const confirmBtn = within(dialog).getByRole("button", {
        name: /Confirmar estorno/i,
      }) as HTMLButtonElement;

      expect(cancelRadio.checked).toBe(false);
      expect(keepOpenRadio.checked).toBe(false);
      expect(confirmBtn.disabled).toBe(true);
      expect(
        within(dialog).getByTestId("reverse-action-required-hint"),
      ).toHaveTextContent(/Escolha o destino acima para habilitar/i);

      if (item.recurrenceRuleId) {
        expect(dialog.textContent ?? "").toMatch(/12\/2026/);
      }
      if (item.commitmentId) {
        expect(dialog.textContent ?? "").toMatch(/não renegocia o contrato externo/i);
      }

      // Mesmo preenchendo motivo e submetendo o form, nada é enviado sem destino
      fireEvent.change(within(dialog).getByLabelText(/Por que você está desfazendo/i), {
        target: { value: "ajustes" },
      });
      fireEvent.submit(dialog.querySelector("form")!);
      expect(fetchMock).not.toHaveBeenCalled();

      unmount();
    }
  });

  it("envia ledgerMovementId, postReversalAction=CANCEL, reason e Idempotency-Key no caso real de R$ 975,75", async () => {
    const calls: Array<{ url: string; body: Record<string, unknown>; key: string | null }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const headers = new Headers(init?.headers);
        calls.push({
          url: String(input),
          body: JSON.parse(String(init?.body ?? "{}")),
          key: headers.get("Idempotency-Key"),
        });
        return ok({
          entry: makeEntry({
            status: "CANCELLED",
            effectiveStatus: "CANCELLED",
            settledAmountMinor: 0,
            lastSettlementDate: null,
            cancellationReason: "ajustes",
          }),
          reversalMovement: makeReversalMovement(),
        });
      }),
    );

    const onSuccess = vi.fn();
    const onClose = vi.fn();
    render(
      <ToastProvider>
        <ReverseEntryModal
          entry={makeEntry()}
          accounts={[ACCOUNT_ITAU]}
          canCancel
          onClose={onClose}
          onSuccess={onSuccess}
        />
      </ToastProvider>,
    );

    const dialog = await screen.findByRole("dialog", { name: /Desfazer pagamento/i });
    expect(within(dialog).getByTestId("reverse-balance-summary")).toHaveTextContent(
      /975,75.*voltarão para a conta Itaú/i,
    );

    fireEvent.click(within(dialog).getByRole("radio", { name: /Estornar e cancelar/i }));
    fireEvent.change(within(dialog).getByLabelText(/Por que você está desfazendo/i), {
      target: { value: "ajustes" },
    });

    const confirmBtn = within(dialog).getByRole("button", {
      name: /^Estornar e cancelar$/i,
    }) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(false);
    fireEvent.click(confirmBtn);

    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain(`/entries/${ENTRY_ID}/reverse`);
    expect(calls[0].body).toEqual({
      ledgerMovementId: MOV_LATEST_ID,
      postReversalAction: "CANCEL",
      reason: "ajustes",
    });
    expect(calls[0].key).toBeTruthy();
  });

  it("estorno parcial (PD-03 = A): desabilita cancelar explicando valor restante e mantém KEEP_OPEN selecionada", async () => {
    render(
      <ToastProvider>
        <ReverseEntryModal
          entry={makeEntry({
            plannedAmountMinor: 90_000,
            settledAmountMinor: 90_000,
            activeSettlementCount: 2,
            latestSettlementAmountMinor: 40_000,
            latestSettlementEntryCurrencyMinor: 40_000,
          })}
          accounts={[ACCOUNT_ITAU]}
          canCancel
          onClose={vi.fn()}
          onSuccess={vi.fn()}
        />
      </ToastProvider>,
    );

    const dialog = await screen.findByRole("dialog", { name: /Desfazer pagamento/i });
    const cancelRadio = within(dialog).getByRole("radio", {
      name: /Estornar e cancelar/i,
    }) as HTMLInputElement;
    const keepOpenRadio = within(dialog).getByRole("radio", {
      name: /Estornar e manter em aberto/i,
    }) as HTMLInputElement;

    expect(cancelRadio.disabled).toBe(true);
    expect(keepOpenRadio.checked).toBe(true);
    expect(
      within(dialog).getByTestId("reverse-partial-explanation"),
    ).toHaveTextContent(/500,00.*pagos/i);
    expect(
      within(dialog).getByRole("button", { name: /Estornar e manter em aberto/i }),
    ).toBeEnabled();
  });

  it("usuário CUSTOM sem entry:cancel (PD-04 = A): exibe apenas KEEP_OPEN selecionada e nota discreta de permissão", async () => {
    render(
      <ToastProvider>
        <ReverseEntryModal
          entry={makeEntry()}
          accounts={[ACCOUNT_ITAU]}
          canCancel={false}
          onClose={vi.fn()}
          onSuccess={vi.fn()}
        />
      </ToastProvider>,
    );

    const dialog = await screen.findByRole("dialog", { name: /Desfazer pagamento/i });
    expect(within(dialog).queryByTestId("reverse-action-cancel")).toBeNull();
    const keepOpenRadio = within(dialog).getByRole("radio", {
      name: /Estornar e manter em aberto/i,
    }) as HTMLInputElement;
    expect(keepOpenRadio.checked).toBe(true);
    expect(within(dialog).getByTestId("reverse-permission-note")).toHaveTextContent(
      /não cancelar o lançamento/i,
    );
  });

  it("receita INCOME (PD-05 = Sim): usa 'Desfazer recebimento', 'sairão da conta' e aviso de recálculo de despesa percentual", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockBaseWorkspace(url);
        if (base) return base;
        return ok([]);
      }),
    );

    const incomeEntry = makeEntry({
      entryKind: "INCOME",
      description: "Salário",
      categoryId: CAT_INCOME_ID,
      subcategoryId: null,
    });

    const { unmount } = render(
      <ToastProvider>
        <ReverseEntryModal
          entry={incomeEntry}
          accounts={[ACCOUNT_ITAU]}
          canCancel
          onClose={vi.fn()}
          onSuccess={vi.fn()}
        />
      </ToastProvider>,
    );

    const dialog = await screen.findByRole("dialog", { name: /Desfazer recebimento/i });
    expect(within(dialog).getByTestId("reverse-balance-summary")).toHaveTextContent(
      /975,75.*sairão da conta Itaú/i,
    );
    expect(dialog.textContent ?? "").toMatch(/recalculadas automaticamente/i);
    expect(within(dialog).getByRole("button", { name: /Recebido na conta errada/i })).toBeTruthy();
    unmount();

    // Confere rótulos em EntryDetailDrawer e EditEntryModal
    const { unmount: unmountDetail } = renderWithProviders(
      <EntryDetailDrawer
        entry={incomeEntry}
        categories={CATEGORIES_FIXTURE}
        accounts={[ACCOUNT_ITAU]}
        canSettle
        canReverse
        canCancel
        canAttach={false}
        onClose={vi.fn()}
        onRequestSettle={vi.fn()}
        onRequestReverse={vi.fn()}
        onRequestCancel={vi.fn()}
      />,
    );
    expect(
      await screen.findByRole("button", { name: /^Desfazer recebimento$/i }),
    ).toBeTruthy();
    unmountDetail();

    renderWithProviders(
      <EditEntryModal
        entry={incomeEntry}
        categories={CATEGORIES_FIXTURE}
        accounts={[ACCOUNT_ITAU]}
        onClose={vi.fn()}
        onSuccess={vi.fn()}
        onRequestReverse={vi.fn()}
      />,
    );
    expect(
      await screen.findByRole("button", { name: /Desfazer recebimento/i }),
    ).toBeTruthy();
  });

  it("aviso de reserva vinculada no modal e toast pós-ação na LedgerPage + ano encerrado preserva reason/selectedAction e troca Idempotency-Key", async () => {
    let attempt = 0;
    const keys: Array<string | null> = [];
    const bodies: Array<Record<string, unknown>> = [];

    const reservedEntry = makeEntry({ hasLinkedReserveMovement: true });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();
        if (url.includes(`/entries/${ENTRY_ID}/reverse`) && method === "POST") {
          attempt += 1;
          keys.push(new Headers(init?.headers).get("Idempotency-Key"));
          bodies.push(JSON.parse(String(init?.body ?? "{}")));
          if (attempt === 1) {
            return apiError(
              "CLOSED_CYCLE_JUSTIFICATION_REQUIRED",
              "Informe o motivo da intervenção excepcional.",
              422,
            );
          }
          return ok(
            {
              entry: { ...reservedEntry, status: "CANCELLED", effectiveStatus: "CANCELLED", settledAmountMinor: 0 },
              reversalMovement: makeReversalMovement(),
            },
            [
              {
                code: "ENTRY_REVERSAL_LINKED_RESERVE",
                message:
                  "O estorno alterou apenas a conta bancária. Revise a utilização na tela de Reservas.",
              },
            ],
          );
        }
        if (url.includes(`/contexts/${CTX_ID}/entries`) && method === "GET") {
          return ok([reservedEntry]);
        }
        const base = mockBaseWorkspace(url);
        if (base) return base;
        return ok([]);
      }),
    );

    renderWithProviders(<LedgerPage />);

    const reverseRowBtn = await screen.findByRole("button", {
      name: /Desfazer pagamento de Alimentação · Cesta Mensal/i,
    });
    fireEvent.click(reverseRowBtn);

    const dialog = await screen.findByRole("dialog", { name: /Desfazer pagamento/i });
    expect(within(dialog).getByTestId("reverse-linked-reserve-warning")).toHaveTextContent(
      /reserva financeira/i,
    );

    fireEvent.click(within(dialog).getByRole("radio", { name: /Estornar e cancelar/i }));
    fireEvent.change(within(dialog).getByLabelText(/Por que você está desfazendo/i), {
      target: { value: "Pago em duplicidade" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /^Estornar e cancelar$/i }));

    // Erro CLOSED_CYCLE_JUSTIFICATION_REQUIRED abre textarea preservando reason e selectedAction
    const overrideInput = await within(dialog).findByLabelText(
      /Motivo para alterar um ano já encerrado/i,
    );
    expect(
      (within(dialog).getByLabelText(/Por que você está desfazendo/i) as HTMLTextAreaElement).value,
    ).toBe("Pago em duplicidade");
    expect(
      (within(dialog).getByRole("radio", { name: /Estornar e cancelar/i }) as HTMLInputElement)
        .checked,
    ).toBe(true);

    fireEvent.change(overrideInput, { target: { value: "Ajuste contábil aprovado" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /^Estornar e cancelar$/i }));

    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBeTruthy();
    expect(keys[1]).not.toBe(keys[0]);
    expect(bodies[1].closedCycleOverrideReason).toBe("Ajuste contábil aprovado");

    // Toast de aviso humanizado de reserva vinculada exibido
    expect(await screen.findByText(/revise a utilização na tela de Reservas/i)).toBeTruthy();
  });

  it("bloqueia Escape, fechamento e duplo envio durante submitting", async () => {
    let resolveReq!: (res: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveReq = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const onClose = vi.fn();
    render(
      <ToastProvider>
        <ReverseEntryModal
          entry={makeEntry()}
          accounts={[ACCOUNT_ITAU]}
          canCancel
          onClose={onClose}
          onSuccess={vi.fn()}
        />
      </ToastProvider>,
    );

    const dialog = await screen.findByRole("dialog", { name: /Desfazer pagamento/i });
    fireEvent.click(within(dialog).getByRole("radio", { name: /Estornar e manter em aberto/i }));
    fireEvent.change(within(dialog).getByLabelText(/Por que você está desfazendo/i), {
      target: { value: "Erro de conta" },
    });

    const confirmBtn = within(dialog).getByRole("button", {
      name: /Estornar e manter em aberto/i,
    });
    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    // Escape e botões de voltar/fechar não fecham durante submitting
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.click(within(dialog).getByRole("button", { name: /Voltar/i }));
    fireEvent.click(within(dialog).getByRole("button", { name: /Fechar janela/i }));
    expect(onClose).not.toHaveBeenCalled();

    resolveReq(
      ok({
        entry: makeEntry({ status: "PENDING", effectiveStatus: "PENDING", settledAmountMinor: 0 }),
        reversalMovement: makeReversalMovement(),
      }),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});

describe("TASK-018 — Frente 2: Lançamento extra não previsto em 1º nível (QuickEntryDrawer)", () => {
  it("exibe em 1º nível (sem Mais opções), sem duplicar, esconde valor previsto quando marcado, desabilita em subcategoria única e desmarca ao trocar para 'Ainda vou pagar'", async () => {
    const createdPayloads: Array<Record<string, unknown>> = [];
    let prefillMode: "NONE" | "OPEN_ROOT" | "OPEN_MULT" = "NONE";

    const openEntryRoot = makeEntry({
      status: "PENDING",
      effectiveStatus: "PENDING",
      settledAmountMinor: 0,
      remainingAmountMinor: 20_000,
      plannedAmountMinor: 20_000,
      subcategoryId: null,
      subcategoryName: null,
      lastSettledAccountId: null,
      lastSettlementDate: null,
    });
    const openEntryMult = makeEntry({
      status: "PENDING",
      effectiveStatus: "PENDING",
      settledAmountMinor: 0,
      remainingAmountMinor: 15_000,
      plannedAmountMinor: 15_000,
      subcategoryId: SUBCAT_MULT_ID,
      subcategoryName: "Restaurante",
      lastSettledAccountId: null,
      lastSettlementDate: null,
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();
        if (url.includes("/entries/classification-prefill") && method === "GET") {
          const parsed = new URL(url, "http://localhost");
          const sub = parsed.searchParams.get("subcategoryId");
          const emptyResp: ClassificationPrefillResponse = {
            state: "NONE",
            competenceMonth: "2026-12",
            allowMultipleMonthlyEntries: sub !== SUBCAT_UNICA_ID,
            openPendingEntry: null,
            openPendingCandidates: [],
            existingActiveEntry: null,
            suggestion: null,
          };
          if (prefillMode === "OPEN_ROOT" && !sub) {
            return ok({
              ...emptyResp,
              state: "OPEN_FORECAST",
              openPendingEntry: openEntryRoot,
              openPendingCandidates: [openEntryRoot],
            });
          }
          if (prefillMode === "OPEN_MULT" && sub === SUBCAT_MULT_ID) {
            return ok({
              ...emptyResp,
              state: "OPEN_FORECAST",
              allowMultipleMonthlyEntries: true,
              openPendingEntry: openEntryMult,
              openPendingCandidates: [openEntryMult],
            });
          }
          return ok(emptyResp);
        }
        if (url.includes(`/contexts/${CTX_ID}/entries`) && method === "POST") {
          createdPayloads.push(JSON.parse(String(init?.body ?? "{}")));
          return ok(makeEntry({ plannedAmountMinor: 0 }));
        }
        const base = mockBaseWorkspace(url);
        if (base) return base;
        return ok([]);
      }),
    );

    renderWithProviders(<QuickEntryHarness />);
    fireEvent.click(await screen.findByRole("button", { name: /Abrir Novo Lançamento/i }));

    // 1. Em 1º nível dentro de "Sim, já paguei" (sem abrir "Mais opções")
    const extraBox = await screen.findByTestId("unplanned-extra-first-level");
    expect(extraBox).toHaveTextContent(/Soma apenas no Realizado, sem aumentar o Previsto do mês/i);
    const extraCheckbox = within(extraBox).getByRole("checkbox", {
      name: /Lançamento extra não previsto/i,
    }) as HTMLInputElement;
    expect(extraCheckbox.disabled).toBe(false);
    expect(extraCheckbox.checked).toBe(false);

    fireEvent.click(extraCheckbox);
    expect(screen.getByTestId("unplanned-extra-zero-planned-badge")).toHaveTextContent(/0,00/);

    // Sem duplicação em "Mais opções" e "Valor previsto original" oculto
    fireEvent.click(screen.getByRole("button", { name: /Mais opções/i }));
    expect(screen.getAllByLabelText(/Lançamento extra não previsto/i)).toHaveLength(1);
    expect(document.getElementById("qe-planned-distinct")).toBeNull();
    expect(screen.getByTestId("more-options-extra-planned-note")).toBeTruthy();

    // 2. RN-13: trocar para "Ainda vou pagar" desmarca automaticamente e exibe aviso discreto
    fireEvent.click(screen.getByRole("button", { name: /Ainda vou pagar/i }));
    expect(screen.queryByTestId("unplanned-extra-first-level")).toBeNull();
    expect(screen.getByTestId("unplanned-extra-cleared-hint")).toHaveTextContent(
      /apenas para pagamentos ou recebimentos já realizados/i,
    );

    // Volta para "Sim, já paguei" — continua desmarcado e aviso desaparece
    fireEvent.click(screen.getByRole("button", { name: /Sim, já paguei/i }));
    expect(screen.queryByTestId("unplanned-extra-cleared-hint")).toBeNull();
    expect(
      (screen.getByLabelText(/Lançamento extra não previsto/i) as HTMLInputElement).checked,
    ).toBe(false);

    // 3. RN-14: despesa percentual indexada desabilita com explicação humana
    fireEvent.click(screen.getByRole("radio", { name: /% sobre receita/i }));
    const indexedExtra = screen.getByLabelText(
      /Lançamento extra não previsto/i,
    ) as HTMLInputElement;
    expect(indexedExtra.disabled).toBe(true);
    expect(screen.getByTestId("unplanned-extra-first-level")).toHaveTextContent(
      /despesa calculada por % da receita/i,
    );
    fireEvent.click(screen.getByRole("radio", { name: /Valor fixo/i }));

    // 4. RNF-008: marcar extra e trocar para aba Receita desmarca automaticamente
    fireEvent.click(screen.getByLabelText(/Lançamento extra não previsto/i));
    expect(
      (screen.getByLabelText(/Lançamento extra não previsto/i) as HTMLInputElement).checked,
    ).toBe(true);
    fireEvent.click(screen.getByRole("tab", { name: /^Receita$/i }));
    await waitFor(() => {
      expect(
        (screen.getByLabelText(/Lançamento extra não previsto/i) as HTMLInputElement).checked,
      ).toBe(false);
    });
    fireEvent.click(screen.getByRole("tab", { name: /^Despesa$/i }));

    // 5. PD-07 = A: subcategoria única mantém opção visível e disabled com explicação
    fireEvent.change(screen.getByLabelText(/^Categoria/i), {
      target: { value: CAT_ALIM_ID },
    });
    fireEvent.change(await screen.findByLabelText(/^Subcategoria/i), {
      target: { value: SUBCAT_UNICA_ID },
    });
    await waitFor(() => {
      const cb = screen.getByLabelText(/Lançamento extra não previsto/i) as HTMLInputElement;
      expect(cb.disabled).toBe(true);
    });
    expect(screen.getByTestId("unplanned-extra-first-level")).toHaveTextContent(
      /Subcategorias únicas aceitam 1 lançamento por mês/i,
    );

    // 6. Categoria raiz com previsão aberta: rádio EXTRA no card, sem duplicar checkbox em 1º nível
    prefillMode = "OPEN_ROOT";
    fireEvent.change(screen.getByLabelText(/^Subcategoria/i), {
      target: { value: "" },
    });
    await screen.findByTestId("pending-match-card");
    expect(screen.queryByTestId("unplanned-extra-first-level")).toBeNull();
    expect(
      screen.getByRole("radio", { name: /É um lançamento extra/i }),
    ).toBeTruthy();

    // 7. Subcategoria múltipla com previsão aberta: checkbox em 1º nível visível antes de COMPLEMENT; marcar sincroniza para COMPLEMENT e envia extra
    prefillMode = "OPEN_MULT";
    fireEvent.change(screen.getByLabelText(/^Subcategoria/i), {
      target: { value: SUBCAT_MULT_ID },
    });
    await screen.findByTestId("pending-match-card");
    const multExtra = screen.getByLabelText(
      /Lançamento extra não previsto/i,
    ) as HTMLInputElement;
    expect(multExtra.disabled).toBe(false);
    expect(
      (screen.getByRole("radio", { name: /Dar baixa nesta previsão/i }) as HTMLInputElement)
        .checked,
    ).toBe(true);

    fireEvent.click(multExtra);
    expect(
      (
        screen.getByRole("radio", {
          name: /Registrar novo lançamento complementar neste mês/i,
        }) as HTMLInputElement
      ).checked,
    ).toBe(true);
    expect(multExtra.checked).toBe(true);

    const amountInput = document.getElementById("qe-amount") as HTMLInputElement;
    fireEvent.focus(amountInput);
    fireEvent.change(amountInput, { target: { value: "65,00" } });
    fireEvent.blur(amountInput);
    fireEvent.click(screen.getByRole("button", { name: /Salvar e Pagar/i }));

    await waitFor(() => expect(createdPayloads).toHaveLength(1));
    expect(createdPayloads[0]).toMatchObject({
      subcategoryId: SUBCAT_MULT_ID,
      plannedAmountMinor: 0,
      isUnplannedExtra: true,
      immediateSettlement: {
        settledAmountMinor: 6_500,
      },
    });
  });
});

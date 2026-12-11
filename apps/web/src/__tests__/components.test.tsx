import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { FourBalanceStrip } from "@/shared/ui/FourBalanceStrip.tsx";
import { UncoveredReserveBanner } from "@/shared/ui/UncoveredReserveBanner.tsx";
import { AppShell } from "@/shared/layout/AppShell.tsx";
import { ThemeProvider } from "@/app/providers/ThemeProvider.tsx";
import { ToastProvider } from "@/app/providers/ToastProvider.tsx";
import { RouterProvider } from "@/app/router.tsx";
import { AuthProvider } from "@/app/providers/AuthProvider.tsx";
import { FinanceWorkspaceProvider } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { LedgerPage } from "@/features/ledger/LedgerPage.tsx";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Componentes Críticos da UI Financeira", () => {
  it("FourBalanceStrip exibe os quatro saldos e explica a fórmula sem cards soltos", () => {
    render(
      <FourBalanceStrip
        currencyCode="BRL"
        bankBalanceMinor={500_000}
        reservedMinor={250_000}
        committedMinor={100_000}
        freeBalanceMinor={150_000}
        activeAccountsCount={2}
        committedCount={3}
      />,
    );

    expect(screen.getByText(/Saldo bancário \(real\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Saldo reservado/i)).toBeInTheDocument();
    expect(screen.getByText(/Saldo comprometido/i)).toBeInTheDocument();
    expect(screen.getByText(/^Saldo livre$/i)).toBeInTheDocument();

    const formulaBtn = screen.getByRole("button", {
      name: /Explicar cálculo do saldo livre/i,
    });
    fireEvent.click(formulaBtn);
    expect(
      screen.getByText(/Saldo Livre = Saldo Bancário − Saldo Reservado − Saldo Comprometido/i),
    ).toBeInTheDocument();
  });

  it("UncoveredReserveBanner exibe alerta sóbrio sem códigos técnicos ou UUIDs", () => {
    const ctxId = "11111111-1111-4111-8111-111111111111";
    const accId = "22222222-2222-4222-8222-222222222222";
    render(
      <UncoveredReserveBanner
        warnings={[
          {
            code: "UNCOVERED_RESERVE_CONTEXT",
            message: "UNCOVERED_RESERVE_CONTEXT raw",
            contextId: ctxId,
            deficitMinor: 60_000,
            currencyCode: "BRL",
          },
          {
            code: "UNCOVERED_RESERVE_ACCOUNT",
            message: "UNCOVERED_RESERVE_ACCOUNT raw",
            contextId: ctxId,
            accountId: accId,
            deficitMinor: 60_000,
            currencyCode: "BRL",
          },
        ]}
        contexts={[
          {
            id: ctxId,
            organizationId: "33333333-3333-4333-8333-333333333333",
            name: "Finanças Pessoais",
            contextType: "PERSONAL",
            description: null,
            defaultCurrencyCode: "BRL",
            timezone: "America/Sao_Paulo",
            status: "ACTIVE",
            createdAt: "2026-11-27T10:00:00.000Z",
            updatedAt: "2026-11-27T10:00:00.000Z",
          },
        ]}
        accounts={[
          {
            id: accId,
            organizationId: "33333333-3333-4333-8333-333333333333",
            contextId: ctxId,
            name: "Conta Corrente Principal",
            institution: "Banco Central",
            accountType: "CHECKING",
            currencyCode: "BRL",
            initialBalanceMinor: 250_000,
            initialBalanceDate: "2026-01-01",
            derivedCurrentBalanceMinor: 190_000,
            isLiquid: true,
            status: "ACTIVE",
            createdAt: "2026-11-27T10:00:00.000Z",
            updatedAt: "2026-11-27T10:00:00.000Z",
          },
        ]}
      />,
    );

    const banner = screen.getByRole("status");
    expect(banner).toHaveTextContent("Reserva Descoberta");
    expect(banner).toHaveTextContent("Finanças Pessoais");
    expect(banner).toHaveTextContent("600,00");
    expect(banner.textContent).not.toContain("UNCOVERED_RESERVE");
    expect(banner.textContent).not.toContain(ctxId);
    expect(banner.textContent).not.toContain(accId);
  });

  it("CurrencyInput converte entrada digitada para centavos inteiros sem float", () => {
    const onChange = vi.fn();
    render(
      <CurrencyInput
        id="test-money"
        label="Valor"
        currencyCode="BRL"
        valueMinor={null}
        onChangeMinor={onChange}
      />,
    );

    const input = screen.getByLabelText("Valor");
    fireEvent.change(input, { target: { value: "1.540,25" } });
    expect(onChange).toHaveBeenLastCalledWith(154025);
    fireEvent.blur(input);
    expect((input as HTMLInputElement).value).toBe("1.540,25");
  });

  it("AppShell oculta itens do Marco 2 na sidebar (Decisão 4 PO) e renderiza as 2 visões do Extrato", async () => {
    const orgId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const ctxPersonalId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const ctxBusinessId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const accPfId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const accPjId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const ok = (data: unknown) =>
        new Response(
          JSON.stringify({
            data,
            pagination: { page: 1, pageSize: 25, totalItems: 0, totalPages: 1 },
            meta: { requestId: "req_test", warnings: [] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );

      if (url.includes("/auth/refresh")) {
        return ok({
          accessToken: "jwt-memory-token",
          expiresIn: 900,
          activeOrganization: {
            id: orgId,
            name: "Grupo Silva",
            slug: "grupo-silva",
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
            id: "99999999-9999-4999-8999-999999999999",
            email: "carlos@silva.com.br",
            fullName: "Carlos Silva",
            preferredLocale: "pt-BR",
            preferredTimezone: "America/Sao_Paulo",
            status: "ACTIVE",
            emailVerifiedAt: "2026-01-01T00:00:00.000Z",
          },
          activeOrganization: {
            id: orgId,
            name: "Grupo Silva",
            slug: "grupo-silva",
            baseCurrencyCode: "BRL",
            defaultTimezone: "America/Sao_Paulo",
            committedHorizonMode: "END_OF_MONTH",
            status: "ACTIVE",
            role: "OWNER",
          },
          organizations: [
            {
              id: orgId,
              name: "Grupo Silva",
              slug: "grupo-silva",
              baseCurrencyCode: "BRL",
              defaultTimezone: "America/Sao_Paulo",
              committedHorizonMode: "END_OF_MONTH",
              status: "ACTIVE",
              role: "OWNER",
            },
          ],
          contextPermissions: {},
        });
      }
      if (url.endsWith("/contexts?includeArchived=false")) {
        return ok([
          {
            id: ctxPersonalId,
            organizationId: orgId,
            name: "Finanças Pessoais",
            contextType: "PERSONAL",
            description: null,
            defaultCurrencyCode: "BRL",
            timezone: "America/Sao_Paulo",
            status: "ACTIVE",
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
          {
            id: ctxBusinessId,
            organizationId: orgId,
            name: "Empresa Alpha",
            contextType: "BUSINESS",
            description: null,
            defaultCurrencyCode: "BRL",
            timezone: "America/Sao_Paulo",
            status: "ACTIVE",
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        ]);
      }
      if (url.includes(`/contexts/${ctxPersonalId}/accounts`)) {
        return ok([
          {
            id: accPfId,
            organizationId: orgId,
            contextId: ctxPersonalId,
            name: "Conta PF",
            institution: "Banco A",
            accountType: "CHECKING",
            currencyCode: "BRL",
            initialBalanceMinor: 100_000,
            initialBalanceDate: "2026-01-01",
            derivedCurrentBalanceMinor: 100_000,
            isLiquid: true,
            status: "ACTIVE",
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        ]);
      }
      if (url.includes(`/contexts/${ctxBusinessId}/accounts`)) {
        return ok([
          {
            id: accPjId,
            organizationId: orgId,
            contextId: ctxBusinessId,
            name: "Conta PJ",
            institution: "Banco B",
            accountType: "CHECKING",
            currencyCode: "BRL",
            initialBalanceMinor: 500_000,
            initialBalanceDate: "2026-01-01",
            derivedCurrentBalanceMinor: 500_000,
            isLiquid: true,
            status: "ACTIVE",
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        ]);
      }
      if (url.includes("/categories")) {
        return ok([]);
      }
      if (url.includes("/exchange-rates")) {
        return ok({
          id: null,
          baseCurrencyCode: "BRL",
          quoteCurrencyCode: "USD",
          rateDate: "2026-11-27",
          rate: "0.18181818",
          source: "BCB_PTAX",
          isFallbackHoliday: false,
          effectiveFromDate: "2026-11-27",
          isCustom: false,
        });
      }
      if (url.includes("/currencies")) {
        return ok([
          { code: "BRL", name: "Brazilian Real", symbol: "R$", minorUnits: 2, isActive: true },
          { code: "USD", name: "US Dollar", symbol: "$", minorUnits: 2, isActive: true },
        ]);
      }
      return ok([]);
    });

    vi.stubGlobal("fetch", fetchMock);

    render(
      <ThemeProvider>
        <ToastProvider>
          <RouterProvider>
            <AuthProvider>
              <FinanceWorkspaceProvider>
                <AppShell>
                  <LedgerPage />
                </AppShell>
              </FinanceWorkspaceProvider>
            </AuthProvider>
          </RouterProvider>
        </ToastProvider>
      </ThemeProvider>,
    );

    // Aguarda carregar contexto e as duas visões do Extrato (ADR-006)
    const entriesTab = await screen.findByRole("tab", {
      name: /Contas a Pagar \/ Receber & Lançamentos/i,
    });
    expect(entriesTab).toBeInTheDocument();
    expect(
      screen.getByRole("tab", {
        name: /Movimentação Bancária Real \(Por Conta\)/i,
      }),
    ).toBeInTheDocument();

    // Verifica ativação dos módulos incluindo Cartões & Faturas e Lucro, Caixa & Relatórios sem placeholders
    const sidebar = screen.getByLabelText("Navegação lateral");
    expect(sidebar.textContent).toMatch(/Cartões & Faturas/i);
    expect(sidebar.textContent).toMatch(/Relatórios & Resultado \(DRE\)/i);
    expect(sidebar.textContent).not.toMatch(/Em breve/i);
    expect(sidebar.textContent).toMatch(/Painel do Perfil/i);
    expect(sidebar.textContent).toMatch(/Contas & Bancos/i);

    // Testa atalho Alt+C abrindo o Conversor Interno de Moedas
    fireEvent.keyDown(window, { key: "c", altKey: true });
    expect(
      await screen.findByText(/Conversor Interno de Moedas/i),
    ).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });

    // Testa atalho N abrindo Quick Entry Drawer e obrigatoriedade de descrição em transferência intercontexto
    fireEvent.keyDown(window, { key: "n" });
    expect(
      await screen.findByRole("heading", { name: /Novo Lançamento/i }),
    ).toBeInTheDocument();

    const transferTab = screen.getByRole("tab", { name: /Transferência/i });
    fireEvent.click(transferTab);

    expect(
      await screen.findByText(/Transferência entre Perfis/i),
    ).toBeInTheDocument();

    // Preenche valor e tenta confirmar sem justificativa -> exige descrição humana sem código técnico
    const amountInput = screen.getByLabelText(/Valor a transferir/i);
    fireEvent.change(amountInput, { target: { value: "500,00" } });
    fireEvent.click(
      screen.getByRole("button", { name: /Confirmar Transferência/i }),
    );
    expect(
      await screen.findByText(
        /Transferências entre perfis diferentes exigem uma descrição ou justificativa/i,
      ),
    ).toBeInTheDocument();
  });

  it("ReconciliationPage renderiza layout Split-Check e opções Operacional vs Patrimonial Neutro", async () => {
    const { ReconciliationPage } = await import(
      "@/features/accounts/ReconciliationPage.tsx"
    );
    const orgId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const ctxId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const accId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const ok = (data: unknown) =>
        new Response(
          JSON.stringify({
            data,
            pagination: { page: 1, pageSize: 20, totalItems: 0, totalPages: 1 },
            meta: { requestId: "req_rec", warnings: [] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );

      if (url.includes("/auth/refresh")) {
        return ok({
          accessToken: "jwt",
          expiresIn: 900,
          activeOrganization: {
            id: orgId,
            name: "Grupo Silva",
            slug: "grupo-silva",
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
            id: "99999999-9999-4999-8999-999999999999",
            email: "carlos@silva.com.br",
            fullName: "Carlos Silva",
            preferredLocale: "pt-BR",
            preferredTimezone: "America/Sao_Paulo",
            status: "ACTIVE",
            emailVerifiedAt: "2026-01-01T00:00:00.000Z",
          },
          activeOrganization: {
            id: orgId,
            name: "Grupo Silva",
            slug: "grupo-silva",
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
      if (url.endsWith(`/accounts/${accId}`)) {
        return ok({
          id: accId,
          organizationId: orgId,
          contextId: ctxId,
          name: "Conta Corrente Principal",
          institution: "Banco A",
          accountType: "CHECKING",
          currencyCode: "BRL",
          initialBalanceMinor: 154_000,
          initialBalanceDate: "2026-01-01",
          derivedCurrentBalanceMinor: 154_000,
          isLiquid: true,
          status: "ACTIVE",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        });
      }
      if (url.includes("/statement")) {
        return ok({
          accountId: accId,
          currencyCode: "BRL",
          from: null,
          to: "2026-11-27",
          openingBalanceMinor: 154_000,
          closingBalanceMinor: 154_000,
          movements: [],
        });
      }
      if (url.includes("/reconciliations/preview")) {
        return ok({
          accountId: accId,
          referenceDate: "2026-11-27",
          currencyCode: "BRL",
          calculatedBalanceMinor: 154_000,
          reportedBalanceMinor: 151_500,
          divergenceMinor: -2_500,
          requiresAdjustment: true,
        });
      }
      return ok([]);
    });

    vi.stubGlobal("fetch", fetchMock);

    render(
      <ThemeProvider>
        <ToastProvider>
          <RouterProvider>
            <AuthProvider>
              <FinanceWorkspaceProvider>
                <ReconciliationPage accountId={accId} />
              </FinanceWorkspaceProvider>
            </AuthProvider>
          </RouterProvider>
        </ToastProvider>
      </ThemeProvider>,
    );

    expect(
      await screen.findByText(/Conferir saldo com o banco · Conta Corrente Principal/i),
    ).toBeInTheDocument();

    const bankBalanceInput = await screen.findByLabelText(
      /Saldo real constatado no extrato bancário/i,
    );
    fireEvent.change(bankBalanceInput, { target: { value: "1.515,00" } });

    expect(
      await screen.findByText(/Divergência identificada/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Contar como receita ou despesa do mês/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Apenas acertar o saldo antigo/i),
    ).toBeInTheDocument();
  });

  it("EntryDetailDrawer carrega anexos existentes via GET /entries/:id/attachments", async () => {
    const { EntryDetailDrawer } = await import(
      "@/features/ledger/EntryDetailDrawer.tsx"
    );
    const entryId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes(`/entries/${entryId}/attachments`)) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: "77777777-7777-4777-8777-777777777777",
                organizationId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
                financialEntryId: entryId,
                fileName: "comprovante-luz.pdf",
                mimeType: "application/pdf",
                sizeBytes: 24_576,
                uploadedByUserId: "99999999-9999-4999-8999-999999999999",
                createdAt: "2026-11-20T12:00:00.000Z",
              },
            ],
            meta: { requestId: "req_att", warnings: [] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ data: [], meta: { requestId: "req", warnings: [] } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    vi.stubGlobal("fetch", fetchMock);

    render(
      <ToastProvider>
        <EntryDetailDrawer
          entry={{
            id: entryId,
            organizationId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            contextId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
            entryKind: "EXPENSE",
            originType: "MANUAL",
            description: "Energia Elétrica",
            notes: null,
            currencyCode: "BRL",
            plannedAmountMinor: 20_000,
            settledAmountMinor: 24_000,
            remainingAmountMinor: 0,
            categoryId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
            subcategoryId: null,
            expectedAccountId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
            competenceDate: "2026-11-10",
            dueDate: "2026-11-20",
            lastSettlementDate: "2026-11-20",
            status: "SETTLED",
            effectiveStatus: "SETTLED",
            dreEligible: true,
            recurrenceRuleId: null,
            commitmentId: null,
            commitmentInstallmentNo: null,
            amountMode: "FIXED",
            indexation: null,
            createdByUserId: "99999999-9999-4999-8999-999999999999",
            cancelledAt: null,
            cancellationReason: null,
            createdAt: "2026-11-01T00:00:00.000Z",
            updatedAt: "2026-11-20T00:00:00.000Z",
          }}
          categories={[]}
          accounts={[]}
          canSettle={true}
          canReverse={true}
          canCancel={false}
          canAttach={true}
          onClose={vi.fn()}
          onRequestSettle={vi.fn()}
          onRequestReverse={vi.fn()}
          onRequestCancel={vi.fn()}
        />
      </ToastProvider>,
    );

    expect(await screen.findByText("comprovante-luz.pdf")).toBeInTheDocument();
  });

  it("AuditLogPage traduz chaves camelCase, transferências, contas e enums em português claro", async () => {
    const { AuditLogPage } = await import(
      "@/features/audit/AuditLogPage.tsx"
    );
    const orgId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const ctxId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const ok = (data: unknown) =>
        new Response(
          JSON.stringify({
            data,
            pagination: { page: 1, pageSize: 30, totalItems: 2, totalPages: 1 },
            meta: { requestId: "req_aud", warnings: [] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );

      if (url.includes("/auth/refresh")) {
        return ok({
          accessToken: "jwt",
          expiresIn: 900,
          activeOrganization: {
            id: orgId,
            name: "Grupo Silva",
            slug: "grupo-silva",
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
            id: "99999999-9999-4999-8999-999999999999",
            email: "carlos@silva.com.br",
            fullName: "Carlos Silva",
            preferredLocale: "pt-BR",
            preferredTimezone: "America/Sao_Paulo",
            status: "ACTIVE",
            emailVerifiedAt: "2026-01-01T00:00:00.000Z",
          },
          activeOrganization: {
            id: orgId,
            name: "Grupo Silva",
            slug: "grupo-silva",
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
        return ok([
          {
            id: ctxId,
            organizationId: orgId,
            name: "Finanças Pessoais",
            contextType: "PERSONAL",
            description: null,
            defaultCurrencyCode: "BRL",
            timezone: "America/Sao_Paulo",
            status: "ACTIVE",
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        ]);
      }
      if (url.includes("/audit-logs")) {
        return ok([
          {
            id: "55555555-5555-4555-8555-555555555555",
            organizationId: orgId,
            contextId: ctxId,
            actorUserId: "99999999-9999-4999-8999-999999999999",
            action: "ACCOUNT_CREATED",
            entityType: "financial_account",
            entityId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
            beforeState: null,
            afterState: {
              name: "Conta Corrente",
              accountType: "CHECKING",
              currencyCode: "BRL",
              initialBalanceMinor: 100_000,
            },
            metadata: {},
            occurredAt: "2026-11-27T11:00:00.000Z",
          },
          {
            id: "66666666-6666-4666-8666-666666666666",
            organizationId: orgId,
            contextId: ctxId,
            actorUserId: "99999999-9999-4999-8999-999999999999",
            action: "TRANSFER_CREATED",
            entityType: "transfer",
            entityId: "88888888-8888-4888-8888-888888888888",
            beforeState: null,
            afterState: {
              sourceAccountId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
              targetAccountId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
              sourceAmountMinor: 50_000,
              targetAmountMinor: 50_000,
              isIntercontext: true,
            },
            metadata: {},
            occurredAt: "2026-11-27T11:05:00.000Z",
          },
        ]);
      }
      return ok([]);
    });

    vi.stubGlobal("fetch", fetchMock);

    const { container } = render(
      <ThemeProvider>
        <ToastProvider>
          <RouterProvider>
            <AuthProvider>
              <FinanceWorkspaceProvider>
                <AuditLogPage />
              </FinanceWorkspaceProvider>
            </AuthProvider>
          </RouterProvider>
        </ToastProvider>
      </ThemeProvider>,
    );

    expect(
      await screen.findByText("Conta bancária cadastrada"),
    ).toBeInTheDocument();
    expect(screen.getByText("Transferência registrada")).toBeInTheDocument();

    const compareButtons = screen.getAllByRole("button", { name: /Comparar/i });
    fireEvent.click(compareButtons[0]);
    expect(container.textContent).toContain("Conta corrente");
    expect(container.textContent).toContain("Saldo inicial");
    expect(container.textContent).not.toContain("accountType");
    expect(container.textContent).not.toContain("initialBalanceMinor");
    expect(container.textContent).not.toContain("CHECKING");

    const nextCompareBtn = screen.getAllByRole("button", { name: /Comparar/i })[0];
    fireEvent.click(nextCompareBtn);
    expect(container.textContent).toContain("Valor enviado");
    expect(container.textContent).toContain("Transferência entre perfis");
    expect(container.textContent).not.toContain("sourceAmountMinor");
    expect(container.textContent).not.toContain("targetAmountMinor");
    expect(container.textContent).not.toContain("isIntercontext");
  });

  it("ConsolidatedAnalyticsPage não mistura moedas em contextos multimoeda e sinaliza ausência de cotação sem 1:1", async () => {
    const { ConsolidatedAnalyticsPage } = await import(
      "@/features/reporting/ConsolidatedAnalyticsPage.tsx"
    );
    const orgId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const ctxUsdId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const ctxEurId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbe";

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const ok = (data: unknown) =>
        new Response(
          JSON.stringify({
            data,
            meta: { requestId: "req_cons", warnings: [] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );

      if (url.includes("/auth/refresh")) {
        return ok({
          accessToken: "jwt",
          expiresIn: 900,
          activeOrganization: {
            id: orgId,
            name: "Grupo Silva",
            slug: "grupo-silva",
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
            id: "99999999-9999-4999-8999-999999999999",
            email: "carlos@silva.com.br",
            fullName: "Carlos Silva",
            preferredLocale: "pt-BR",
            preferredTimezone: "America/Sao_Paulo",
            status: "ACTIVE",
            emailVerifiedAt: null,
          },
          activeOrganization: {
            id: orgId,
            name: "Grupo Silva",
            slug: "grupo-silva",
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
        return ok([
          {
            id: ctxUsdId,
            organizationId: orgId,
            name: "Operação EUA",
            contextType: "BUSINESS",
            description: null,
            defaultCurrencyCode: "USD",
            timezone: "America/New_York",
            status: "ACTIVE",
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
          {
            id: ctxEurId,
            organizationId: orgId,
            name: "Operação Europa",
            contextType: "BUSINESS",
            description: null,
            defaultCurrencyCode: "EUR",
            timezone: "Europe/Lisbon",
            status: "ACTIVE",
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        ]);
      }
      if (url.includes("/reporting/consolidated")) {
        return ok({
          organizationId: orgId,
          targetCurrencyCode: "BRL",
          fromYearMonth: "2026-11",
          toYearMonth: "2026-11",
          asOfDate: "2026-11-30",
          fxMode: "HISTORICAL_PERIOD",
          totalBankBalanceMinor: 550_000,
          totalReservedBalanceMinor: 0,
          totalCommittedBalanceMinor: 0,
          totalFreeBalanceMinor: 550_000,
          totalNetRevenueMinor: 110_000,
          totalExpensesMinor: 55_000,
          totalNetResultMinor: 55_000,
          netMarginBps: 5000,
          eliminatedInternalTransfersMinor: 0,
          dre: {
            organizationId: orgId,
            contextIds: [ctxUsdId, ctxEurId],
            currencyCode: "BRL",
            fromYearMonth: "2026-11",
            toYearMonth: "2026-11",
            granularity: "TOTAL",
            mode: "COMPETENCE",
            fxMode: "HISTORICAL_PERIOD",
            months: ["2026-11"],
            lines: [
              {
                key: "NET_REVENUE",
                label: "Receita Líquida",
                level: 1,
                isSubtotal: true,
                monthlyAmountsMinor: { "2026-11": 110_000 },
                totalMinor: 110_000,
                monthlyBudgetMinor: null,
                totalBudgetMinor: null,
                budgetVarianceMinor: null,
                budgetVarianceBps: null,
                categories: [],
              },
            ],
            monthlyMarginsBps: { "2026-11": 5000 },
            netMarginBps: 5000,
            appliedRates: [],
            missingExchangeRates: [],
            warnings: [],
          },
          contexts: [
            {
              contextId: ctxUsdId,
              contextName: "Operação EUA",
              contextType: "BUSINESS",
              originalCurrencyCode: "USD",
              bankBalanceOriginalMinor: 100_000,
              bankBalanceConvertedMinor: 550_000,
              reservedBalanceConvertedMinor: 0,
              committedBalanceConvertedMinor: 0,
              freeBalanceConvertedMinor: 550_000,
              netRevenueOriginalMinor: 20_000,
              netRevenueConvertedMinor: 110_000,
              totalExpensesOriginalMinor: 10_000,
              totalExpensesConvertedMinor: 55_000,
              netResultConvertedMinor: 55_000,
            },
            {
              contextId: ctxEurId,
              contextName: "Operação Europa",
              contextType: "BUSINESS",
              originalCurrencyCode: "EUR",
              bankBalanceOriginalMinor: 25_000,
              bankBalanceConvertedMinor: 0,
              reservedBalanceConvertedMinor: 0,
              committedBalanceConvertedMinor: 0,
              freeBalanceConvertedMinor: 0,
              netRevenueOriginalMinor: 0,
              netRevenueConvertedMinor: 0,
              totalExpensesOriginalMinor: 0,
              totalExpensesConvertedMinor: 0,
              netResultConvertedMinor: 0,
            },
          ],
          appliedRates: [],
          missingExchangeRates: [
            {
              fromCurrencyCode: "EUR",
              toCurrencyCode: "BRL",
              referenceDate: "2026-11-30",
              scope: "ACCOUNT",
              unconvertedAmountOriginalMinor: 25_000,
              contextId: ctxEurId,
              contextName: "Operação Europa",
            },
          ],
          warnings: [
            {
              code: "FX_RATE_MISSING",
              message: "FX_RATE_MISSING EUR->BRL",
            },
          ],
        });
      }
      return ok([]);
    });

    vi.stubGlobal("fetch", fetchMock);

    const { container } = render(
      <ThemeProvider>
        <ToastProvider>
          <RouterProvider>
            <AuthProvider>
              <FinanceWorkspaceProvider>
                <ConsolidatedAnalyticsPage />
              </FinanceWorkspaceProvider>
            </AuthProvider>
          </RouterProvider>
        </ToastProvider>
      </ThemeProvider>,
    );

    expect(
      await screen.findByText(/Cotações cambiais pendentes/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/EUR → BRL/i)).toBeInTheDocument();
    expect(screen.getByText(/Aguardando cotação/i)).toBeInTheDocument();

    const rows = container.querySelectorAll("tbody tr");
    expect(rows.length).toBeGreaterThanOrEqual(2);
    expect(rows[0].textContent).toContain("US$");
    expect(rows[0].textContent).toContain("1.000,00");
    expect(rows[0].textContent).toContain("5.500,00");
    expect(rows[1].textContent).toContain("Sem conversão");
  });

  it("LedgerPage exibe controles de paginação no Razão Bancário e navega para próxima página", async () => {
    const orgId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const ctxId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const accId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

    const requestedPages: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const ok = (data: unknown, pagination?: unknown) =>
        new Response(
          JSON.stringify({
            data,
            pagination: pagination ??
              { page: 1, pageSize: 25, totalItems: 0, totalPages: 1 },
            meta: { requestId: "req_stmt", warnings: [] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );

      if (url.includes("/auth/refresh")) {
        return ok({
          accessToken: "jwt",
          expiresIn: 900,
          activeOrganization: {
            id: orgId,
            name: "Grupo Silva",
            slug: "grupo-silva",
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
            id: "99999999-9999-4999-8999-999999999999",
            email: "carlos@silva.com.br",
            fullName: "Carlos Silva",
            preferredLocale: "pt-BR",
            preferredTimezone: "America/Sao_Paulo",
            status: "ACTIVE",
            emailVerifiedAt: "2026-01-01T00:00:00.000Z",
          },
          activeOrganization: {
            id: orgId,
            name: "Grupo Silva",
            slug: "grupo-silva",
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
        return ok([
          {
            id: ctxId,
            organizationId: orgId,
            name: "Finanças Pessoais",
            contextType: "PERSONAL",
            description: null,
            defaultCurrencyCode: "BRL",
            timezone: "America/Sao_Paulo",
            status: "ACTIVE",
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        ]);
      }
      if (url.includes(`/contexts/${ctxId}/accounts`)) {
        return ok([
          {
            id: accId,
            organizationId: orgId,
            contextId: ctxId,
            name: "Conta Corrente",
            institution: "Banco A",
            accountType: "CHECKING",
            currencyCode: "BRL",
            initialBalanceMinor: 100_000,
            initialBalanceDate: "2026-01-01",
            derivedCurrentBalanceMinor: 120_000,
            isLiquid: true,
            status: "ACTIVE",
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        ]);
      }
      if (url.includes("/statement")) {
        const pageMatch = /page=(\d+)/.exec(url);
        const pageNo = pageMatch ? Number(pageMatch[1]) : 1;
        requestedPages.push(String(pageNo));
        return new Response(
          JSON.stringify({
            data: {
              accountId: accId,
              currencyCode: "BRL",
              from: "2026-11-01",
              to: "2026-11-30",
              openingBalanceMinor: 100_000,
              closingBalanceMinor: 120_000,
              movements: [
                {
                  id: `11111111-1111-4111-8111-11111111111${pageNo}`,
                  organizationId: orgId,
                  contextId: ctxId,
                  accountId: accId,
                  movementType: "ENTRY_SETTLEMENT",
                  direction: "IN",
                  amountMinor: 20_000,
                  currencyCode: "BRL",
                  baseAmountMinor: 20_000,
                  baseCurrencyCode: "BRL",
                  appliedExchangeRate: "1.00000000",
                  movementDate: "2026-11-10",
                  financialEntryId: null,
                  transferId: null,
                  creditCardPaymentId: null,
                  reconciliationId: null,
                  reversesMovementId: null,
                  reversedByMovementId: null,
                  description: `Movimento página ${pageNo}`,
                  createdByUserId: "99999999-9999-4999-8999-999999999999",
                  createdAt: "2026-11-10T10:00:00.000Z",
                  runningBalanceMinor: 120_000,
                },
              ],
              pagination: {
                page: pageNo,
                pageSize: 25,
                totalItems: 60,
                totalPages: 3,
              },
            },
            meta: {
              requestId: "req-test",
              timestamp: "2026-11-30T15:00:00.000Z",
              warnings: [],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return ok([]);
    });

    vi.stubGlobal("fetch", fetchMock);

    render(
      <ThemeProvider>
        <ToastProvider>
          <RouterProvider>
            <AuthProvider>
              <FinanceWorkspaceProvider>
                <LedgerPage />
              </FinanceWorkspaceProvider>
            </AuthProvider>
          </RouterProvider>
        </ToastProvider>
      </ThemeProvider>,
    );

    const stmtTab = await screen.findByRole("tab", {
      name: /Movimentação Bancária Real \(Por Conta\)/i,
    });
    fireEvent.click(stmtTab);

    expect(await screen.findByText("Página 1 de 3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
    expect(await screen.findByText("Página 2 de 3")).toBeInTheDocument();
    expect(requestedPages).toEqual(["1", "2"]);
  });

  it("AppShell popover de alertas usa humanizeWarningText sem expor mensagem crua técnica", async () => {
    const orgId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const ctxId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const body = (data: unknown, warnings: unknown[] = []) =>
        new Response(
          JSON.stringify({
            data,
            meta: { requestId: "req_warn", warnings },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );

      if (url.includes("/auth/refresh")) {
        return body({
          accessToken: "jwt",
          expiresIn: 900,
          activeOrganization: {
            id: orgId,
            name: "Grupo Silva",
            slug: "grupo-silva",
            baseCurrencyCode: "BRL",
            defaultTimezone: "America/Sao_Paulo",
            committedHorizonMode: "END_OF_MONTH",
            status: "ACTIVE",
            role: "OWNER",
          },
        });
      }
      if (url.includes("/auth/me")) {
        return body({
          user: {
            id: "99999999-9999-4999-8999-999999999999",
            email: "carlos@silva.com.br",
            fullName: "Carlos Silva",
            preferredLocale: "pt-BR",
            preferredTimezone: "America/Sao_Paulo",
            status: "ACTIVE",
            emailVerifiedAt: "2026-01-01T00:00:00.000Z",
          },
          activeOrganization: {
            id: orgId,
            name: "Grupo Silva",
            slug: "grupo-silva",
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
        return body(
          [
            {
              id: ctxId,
              organizationId: orgId,
              name: "Finanças Pessoais",
              contextType: "PERSONAL",
              description: null,
              defaultCurrencyCode: "BRL",
              timezone: "America/Sao_Paulo",
              status: "ACTIVE",
              createdAt: "2026-01-01T00:00:00.000Z",
              updatedAt: "2026-01-01T00:00:00.000Z",
            },
          ],
          [
            {
              code: "FX_FALLBACK_HOLIDAY",
              message: "RAW_FX_FALLBACK_HOLIDAY_CODE",
            },
          ],
        );
      }
      return body([]);
    });

    vi.stubGlobal("fetch", fetchMock);

    render(
      <ThemeProvider>
        <ToastProvider>
          <RouterProvider>
            <AuthProvider>
              <FinanceWorkspaceProvider>
                <AppShell>
                  <div>Conteúdo</div>
                </AppShell>
              </FinanceWorkspaceProvider>
            </AuthProvider>
          </RouterProvider>
        </ToastProvider>
      </ThemeProvider>,
    );

    const alertsBtn = await screen.findByRole("button", {
      name: /Alertas financeiros \(1\)/i,
    });
    fireEvent.click(alertsBtn);
    expect(
      await screen.findByText(/Data sem pregão bancário/i),
    ).toBeInTheDocument();
    expect(screen.queryByText("RAW_FX_FALLBACK_HOLIDAY_CODE")).toBeNull();
  });
});

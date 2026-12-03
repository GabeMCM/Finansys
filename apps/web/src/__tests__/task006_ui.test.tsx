import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import type {
  ConsolidatedReportDto,
  OrganizationMemberDto,
} from "@finance/contracts";
import { App } from "@/app/App.tsx";
import { AuthProvider } from "@/app/providers/AuthProvider.tsx";
import { FinanceWorkspaceProvider } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { ThemeProvider } from "@/app/providers/ThemeProvider.tsx";
import { ToastProvider } from "@/app/providers/ToastProvider.tsx";
import { RouterProvider } from "@/app/router.tsx";
import { AcceptInvitePage } from "@/features/auth/AcceptInvitePage.tsx";
import {
  ForgotPasswordPage,
  ResetPasswordPage,
} from "@/features/auth/ForgotResetPasswordPage.tsx";
import { RegisterPage } from "@/features/auth/RegisterPage.tsx";
import { AnnualCyclesPage } from "@/features/planning/AnnualCyclesPage.tsx";
import { ProfileSettingsPage } from "@/features/settings/ProfileSettingsPage.tsx";
import { TeamPermissionsPage } from "@/features/settings/TeamPermissionsPage.tsx";
import {
  humanizeApiError,
  humanizeAuditAction,
  humanizeAuditEntity,
} from "@/shared/errors/humanizeError.ts";
import {
  currentOrganizationYear,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import { MissingFxBanner } from "@/shared/ui/MissingFxBanner.tsx";

const ORG_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CTX_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const USER_ID = "99999999-9999-4999-8999-999999999999";
const MEMBER_USER_ID = "88888888-8888-4888-8888-888888888888";

const SAMPLE_CODES = [
  "A1B2-C3D4-E5F6",
  "G7H8-J9K2-M3N4",
  "P5Q6-R7S8-T9U2",
  "V3W4-X5Y6-Z7A8",
  "B9C2-D3E4-F5G6",
  "H7J8-K9M2-N3P4",
];

function ok(data: unknown, status = 200) {
  return new Response(
    JSON.stringify({
      data,
      meta: {
        requestId: "req-task006",
        timestamp: "2026-11-30T15:00:00.000Z",
        warnings: [],
      },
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
      },
      meta: {
        requestId: "req-task006-err",
        timestamp: "2026-11-30T15:00:00.000Z",
      },
    }),
    { status, headers: { "Content-Type": "application/json" } },
  );
}

const SAMPLE_ORG = {
  id: ORG_ID,
  name: "Grupo Alfa Ltda.",
  slug: "grupo-alfa",
  baseCurrencyCode: "BRL",
  defaultTimezone: "America/Sao_Paulo",
  committedHorizonMode: "END_OF_MONTH" as const,
  status: "ACTIVE" as const,
  role: "OWNER" as const,
};

const SAMPLE_USER = {
  id: USER_ID,
  email: "ana@empresa.com",
  fullName: "Ana Beatriz",
  preferredLocale: "pt-BR",
  preferredTimezone: "America/Sao_Paulo",
  mustChangePassword: false,
  status: "ACTIVE" as const,
  emailVerifiedAt: null,
};

function renderAuthenticated(node: React.ReactNode) {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <RouterProvider>
          <AuthProvider>
            <FinanceWorkspaceProvider>{node}</FinanceWorkspaceProvider>
          </AuthProvider>
        </RouterProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}

function renderPublic(node: React.ReactNode) {
  return render(
    <ThemeProvider>
      <ToastProvider>
        <RouterProvider>
          <AuthProvider>{node}</AuthProvider>
        </RouterProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}

function mockAuthenticatedBase(
  url: string,
  opts?: { timezone?: string },
): Response | null {
  const tz = opts?.timezone ?? "America/Sao_Paulo";
  const org = { ...SAMPLE_ORG, defaultTimezone: tz };

  if (url.includes("/auth/refresh")) {
    return ok({
      accessToken: "jwt-task006",
      expiresIn: 900,
      user: SAMPLE_USER,
      activeOrganization: org,
      organizations: [org],
    });
  }
  if (url.includes("/auth/me")) {
    return ok({
      user: SAMPLE_USER,
      activeOrganization: org,
      organizations: [org],
      contextPermissions: {
        [CTX_ID]: [
          "report:read",
          "report:export",
          "cycle:read",
          "cycle:manage",
          "entry:read",
          "entry:create",
        ],
      },
    });
  }
  if (url.includes("/contexts?includeArchived=false")) {
    return ok([
      {
        id: CTX_ID,
        organizationId: ORG_ID,
        name: "Empresa Alfa",
        contextType: "BUSINESS",
        description: null,
        defaultCurrencyCode: "BRL",
        timezone: tz,
        status: "ACTIVE",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ]);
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
        symbol: "US$",
        decimalPlaces: 2,
        isActive: true,
      },
    ]);
  }
  if (url.includes("/accounts")) return ok([]);
  if (url.includes("/categories")) return ok([]);
  return null;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-30T15:00:00.000Z"));
  window.history.replaceState(null, "", "/");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("TASK-006 (Etapa 7) — Auth Sem E-mail, 1º Acesso, Códigos Pessoais, Consolidador Unificado & Fuso", () => {
  it("Bloqueia rotas financeiras em 1º acesso, troca senha temporária, exibe 6 códigos (copiar/baixar .txt) e libera o painel", async () => {
    window.history.replaceState(null, "", "/login");

    const clipboardWrite = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: clipboardWrite },
    });
    const createObjectURLSpy = vi.fn().mockReturnValue("blob:codes-txt");
    const revokeObjectURLSpy = vi.fn();
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: createObjectURLSpy,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: revokeObjectURLSpy,
    });
    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    let completedFirstAccess = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/auth/refresh") && !completedFirstAccess) {
          return apiError("UNAUTHORIZED", "Sem sessão", 401);
        }
        if (url.includes("/auth/login") && init?.method === "POST") {
          return ok({
            requiresPasswordChange: true,
            challengeToken: "chal-token-001",
            expiresIn: 600,
            user: {
              ...SAMPLE_USER,
              email: "socio@empresa.com",
              fullName: "Carlos Sócio",
              mustChangePassword: true,
            },
          });
        }
        if (
          url.includes("/auth/first-access/change-password") &&
          init?.method === "POST"
        ) {
          const body = JSON.parse(String(init.body));
          expect(body.challengeToken).toBe("chal-token-001");
          expect(body.newPassword).toBe("NovaSenhaForte!2026");
          completedFirstAccess = true;
          return ok({
            accessToken: "jwt-after-first-access",
            expiresIn: 900,
            user: {
              ...SAMPLE_USER,
              email: "socio@empresa.com",
              fullName: "Carlos Sócio",
              mustChangePassword: false,
            },
            activeOrganization: SAMPLE_ORG,
            organizations: [SAMPLE_ORG],
            recoveryCodes: SAMPLE_CODES,
          });
        }
        const base = mockAuthenticatedBase(url);
        if (base) return base;
        if (url.includes("/balances-summary")) {
          return ok({
            contextId: CTX_ID,
            contextName: "Empresa Alfa",
            currencyCode: "BRL",
            asOfDate: "2026-11-30",
            horizonMode: "END_OF_MONTH",
            horizonEndDate: "2026-11-30",
            bankBalanceMinor: 100000,
            liquidBankBalanceMinor: 100000,
            illiquidBankBalanceMinor: 0,
            reservedBalanceMinor: 0,
            committedBalanceMinor: 0,
            freeBalanceMinor: 100000,
            activeAccountsCount: 1,
            activeReservesCount: 0,
            committedCount: 0,
            currencyBreakdowns: [],
            accountsCoverage: [],
            reservesSummary: [],
            activeWarnings: [],
            missingExchangeRates: [],
            unconvertedItems: [],
          });
        }
        return ok([]);
      }),
    );

    render(<App />);

    const emailInput = await screen.findByLabelText(/E-mail/i);
    const passInput = screen.getByLabelText(/^Senha$/i);
    fireEvent.change(emailInput, { target: { value: "socio@empresa.com" } });
    fireEvent.change(passInput, { target: { value: "TempPass!123" } });
    fireEvent.click(screen.getByRole("button", { name: /Entrar no sistema/i }));

    // Deve cair em /first-access sem renderizar AppShell financeiro
    expect(
      await screen.findByRole("heading", { name: /Defina sua senha definitiva/i }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe("/first-access");
    expect(screen.queryByText(/Visão Geral/i)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Nova senha pessoal/i), {
      target: { value: "NovaSenhaForte!2026" },
    });
    fireEvent.change(screen.getByLabelText(/Confirmar nova senha pessoal/i), {
      target: { value: "NovaSenhaForte!2026" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Salvar senha definitiva e continuar/i }),
    );

    // Exibe os 6 códigos uma única vez antes de liberar /overview
    expect(await screen.findByText("A1B2-C3D4-E5F6")).toBeInTheDocument();
    expect(screen.getByText("H7J8-K9M2-N3P4")).toBeInTheDocument();
    expect(screen.queryByText(/Visão Geral/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Copiar 6 códigos/i }));
    await waitFor(() => expect(clipboardWrite).toHaveBeenCalledTimes(1));
    expect(clipboardWrite.mock.calls[0][0]).toContain("A1B2-C3D4-E5F6");

    fireEvent.click(
      screen.getByRole("button", { name: /Baixar arquivo \(\.txt\)/i }),
    );
    expect(createObjectURLSpy).toHaveBeenCalledTimes(1);
    expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    revokeObjectURLSpy.mockClear();

    fireEvent.click(
      screen.getByRole("button", { name: /Ir para o Painel Financeiro/i }),
    );
    await waitFor(() => {
      expect(window.location.pathname).toBe("/overview");
    });
  });

  it("RegisterPage exibe os 6 códigos pessoais após cadastro e não menciona envio de e-mail", async () => {
    window.history.replaceState(null, "", "/register");

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/auth/refresh")) {
          return apiError("UNAUTHORIZED", "Sem sessão", 401);
        }
        if (url.includes("/auth/register") && init?.method === "POST") {
          return ok(
            {
              accessToken: "jwt-reg",
              expiresIn: 900,
              user: SAMPLE_USER,
              activeOrganization: SAMPLE_ORG,
              organizations: [SAMPLE_ORG],
              recoveryCodes: SAMPLE_CODES,
            },
            201,
          );
        }
        return ok([]);
      }),
    );

    renderPublic(<RegisterPage />);

    fireEvent.change(await screen.findByLabelText(/Nome completo/i), {
      target: { value: "Ana Beatriz" },
    });
    fireEvent.change(screen.getByLabelText(/^E-mail$/i), {
      target: { value: "ana@empresa.com" },
    });
    fireEvent.change(screen.getByLabelText(/Senha \(mínimo 8 caracteres\)/i), {
      target: { value: "SenhaSuperForte1" },
    });
    fireEvent.change(screen.getByLabelText(/Nome da organização/i), {
      target: { value: "Grupo Alfa" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Criar organização e começar/i }),
    );

    expect(await screen.findByText("A1B2-C3D4-E5F6")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(
      /enviamos um e-mail|verifique sua caixa/i,
    );
  });

  it("AcceptInvitePage aceita convite sem prometer e-mail e mostra 6 códigos para usuário novo", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/auth/refresh")) {
          return apiError("UNAUTHORIZED", "Sem sessão", 401);
        }
        if (
          url.includes("/invitations/tok-72h/accept") &&
          init?.method === "POST"
        ) {
          return ok({
            accepted: true,
            organizationId: ORG_ID,
            role: "OPERATOR",
            recoveryCodes: SAMPLE_CODES,
          });
        }
        return ok([]);
      }),
    );

    renderPublic(<AcceptInvitePage token="tok-72h" />);

    expect(document.body.textContent).not.toMatch(
      /e-mail de confirmação|enviamos um e-mail/i,
    );

    fireEvent.change(await screen.findByLabelText(/Seu nome completo/i), {
      target: { value: "Convidado Novo" },
    });
    fireEvent.change(screen.getByLabelText(/Defina uma senha/i), {
      target: { value: "SenhaConvidado123" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Confirmar e entrar na organização/i }),
    );

    expect(await screen.findByText("G7H8-J9K2-M3N4")).toBeInTheDocument();
  });

  it("ForgotPasswordPage e ResetPasswordPage são 100% livres de e-mail/SMTP e resgatam código pessoal", async () => {
    let redeemedBody: Record<string, unknown> | null = null;
    let resetBody: Record<string, unknown> | null = null;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/auth/refresh")) {
          return apiError("UNAUTHORIZED", "Sem sessão", 401);
        }
        if (
          url.includes("/auth/recovery-codes/redeem") &&
          init?.method === "POST"
        ) {
          redeemedBody = JSON.parse(String(init.body));
          return ok({ reset: true });
        }
        if (url.includes("/auth/password/reset") && init?.method === "POST") {
          resetBody = JSON.parse(String(init.body));
          return ok({ reset: true });
        }
        return ok([]);
      }),
    );

    renderPublic(<ForgotPasswordPage />);

    expect(document.body.textContent).toMatch(/sem envio de mensagens externas/i);
    expect(document.body.textContent).toMatch(/recovery:reset-link/i);
    expect(document.body.textContent).not.toMatch(
      /enviaremos um e-mail|clique no link enviado/i,
    );

    fireEvent.change(await screen.findByLabelText(/Identificador de login/i), {
      target: { value: "ana@empresa.com" },
    });
    fireEvent.change(screen.getByLabelText(/Código pessoal de recuperação/i), {
      target: { value: "A1B2-C3D4-E5F6" },
    });
    fireEvent.change(screen.getByLabelText(/^Nova senha \(mínimo 8 caracteres\)$/i), {
      target: { value: "SenhaRecuperada99" },
    });
    fireEvent.change(screen.getByLabelText(/Confirmar nova senha/i), {
      target: { value: "SenhaRecuperada99" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Redefinir senha com código pessoal/i }),
    );

    expect(
      await screen.findByText(/Sua senha foi redefinida com o código pessoal/i),
    ).toBeInTheDocument();
    expect(redeemedBody).toEqual({
      email: "ana@empresa.com",
      recoveryCode: "A1B2-C3D4-E5F6",
      newPassword: "SenhaRecuperada99",
    });

    cleanup();
    window.history.replaceState(null, "", "/reset-password?token=one-time-tok");
    renderPublic(<ResetPasswordPage />);

    fireEvent.change(await screen.findByLabelText(/^Nova senha \(mínimo 8 caracteres\)$/i), {
      target: { value: "SenhaViaLink123" },
    });
    fireEvent.change(screen.getByLabelText(/Confirmar nova senha/i), {
      target: { value: "SenhaViaLink123" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Salvar nova senha/i }));

    expect(
      await screen.findByText(/Sua senha foi atualizada com sucesso/i),
    ).toBeInTheDocument();
    expect(resetBody).toEqual({
      token: "one-time-tok",
      newPassword: "SenhaViaLink123",
    });
  });

  it("TeamPermissionsPage suporta link 72h, criação direta 24h, proteção multi-org (422) e link de redefinição 1h", async () => {
    const members: OrganizationMemberDto[] = [
      {
        membershipId: "mem-1",
        organizationId: ORG_ID,
        userId: MEMBER_USER_ID,
        email: "membro@empresa.com",
        fullName: "Lucas Operador",
        role: "OPERATOR",
        status: "ACTIVE",
        joinedAt: "2026-01-01T00:00:00.000Z",
        contextGrants: [],
      },
    ];
    let resetAttempt = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const base = mockAuthenticatedBase(url);
        if (base) return base;
        const method = (init?.method ?? "GET").toUpperCase();
        if (url.endsWith("/organizations/current/members") && method === "GET") {
          return ok(members);
        }
        if (url.endsWith("/organizations/current/invitations") && method === "GET") {
          return ok([]);
        }
        if (
          url.includes("/organizations/current/invitations") &&
          init?.method === "POST"
        ) {
          return ok(
            {
              invitation: {
                id: "inv-1",
                organizationId: ORG_ID,
                email: "novo@empresa.com",
                role: "OPERATOR",
                status: "PENDING",
                expiresAt: "2026-12-03T15:00:00.000Z",
                createdAt: "2026-11-30T15:00:00.000Z",
              },
              invitePath: "/invite/tok-copiavel",
            },
            201,
          );
        }
        if (
          url.includes("/organizations/current/members/direct") &&
          init?.method === "POST"
        ) {
          const body = JSON.parse(String(init.body));
          if (body.email === "multiorg@empresa.com") {
            return ok(
              {
                mode: "INVITATION_LINK_REQUIRED",
                membership: null,
                temporaryPassword: null,
                temporaryPasswordExpiresAt: null,
                invitation: {
                  id: "inv-multiorg",
                  organizationId: ORG_ID,
                  email: body.email,
                  role: body.role,
                  status: "PENDING",
                  expiresAt: "2026-12-03T15:00:00.000Z",
                  createdAt: "2026-11-30T15:00:00.000Z",
                },
                invitePath: "/invite/fallback-multiorg",
              },
              201,
            );
          }
          return ok(
            {
              mode: "DIRECT_CREATED",
              member: {
                membershipId: "mem-2",
                organizationId: ORG_ID,
                userId: "77777777-7777-4777-8777-777777777777",
                email: body.email,
                fullName: body.fullName,
                role: body.role,
                status: "ACTIVE",
                joinedAt: "2026-11-30T15:00:00.000Z",
                contextGrants: [],
              },
              temporaryPassword: "TMP-9988-XY",
              temporaryPasswordExpiresAt: "2026-12-01T15:00:00.000Z",
              invitation: null,
              invitePath: null,
            },
            201,
          );
        }
        if (url.includes("/password-reset-link") && init?.method === "POST") {
          resetAttempt += 1;
          if (resetAttempt === 1) {
            return ok(
              {
                resetPath: "/reset-password?token=adm-1h",
                expiresAt: "2026-11-30T16:00:00.000Z",
              },
              201,
            );
          }
          return apiError(
            "BUSINESS_RULE_VIOLATION",
            "Este usuário participa de mais de uma organização; por isolamento entre ambientes, solicite que ele use um código pessoal de recuperação.",
            422,
          );
        }
        return ok([]);
      }),
    );

    renderAuthenticated(<TeamPermissionsPage />);

    expect(await screen.findByText("Lucas Operador")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/enviar convite por e-mail/i);

    const ensureContextSelected = (dlg: HTMLElement) => {
      const cb = within(dlg).getByLabelText(/Empresa Alfa/i) as HTMLInputElement;
      if (!cb.checked) {
        fireEvent.click(cb);
      }
    };

    // 1. Adicionar membro por link de convite (72h)
    fireEvent.click(screen.getByRole("button", { name: /Adicionar Membro/i }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(
      within(dialog).getByLabelText(/Identificador de login \(e-mail\)/i),
      { target: { value: "novo@empresa.com" } },
    );
    ensureContextSelected(dialog);
    fireEvent.click(
      within(dialog).getByRole("button", { name: /Gerar link de convite \(72h\)/i }),
    );
    expect(
      await within(dialog).findByDisplayValue(
        "http://localhost:3000/invite/tok-copiavel",
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: /Copiar link de convite/i }),
    ).toBeInTheDocument();

    // Fecha modal e testa fallback multi-org (emite link de convite 72h sem criar senha)
    fireEvent.click(within(dialog).getByRole("button", { name: /^Concluir$/i }));
    fireEvent.click(screen.getByRole("button", { name: /Adicionar Membro/i }));
    const dialogMultiOrg = await screen.findByRole("dialog");
    fireEvent.click(
      within(dialogMultiOrg).getByRole("tab", {
        name: /Criar c\/ senha temporária \(24h\)/i,
      }),
    );
    fireEvent.change(
      within(dialogMultiOrg).getByLabelText(/Nome completo/i),
      { target: { value: "Marina MultiOrg" } },
    );
    fireEvent.change(
      within(dialogMultiOrg).getByLabelText(/Identificador de login \(e-mail\)/i),
      { target: { value: "multiorg@empresa.com" } },
    );
    ensureContextSelected(dialogMultiOrg);
    fireEvent.click(
      within(dialogMultiOrg).getByRole("button", {
        name: /Criar acesso temporário \(24h\)/i,
      }),
    );
    expect(
      await within(dialogMultiOrg).findByDisplayValue(
        "http://localhost:3000/invite/fallback-multiorg",
      ),
    ).toBeInTheDocument();
    fireEvent.click(
      within(dialogMultiOrg).getByRole("button", { name: /^Concluir$/i }),
    );

    // Criação direta 24h com senha temporária para usuário novo
    fireEvent.click(screen.getByRole("button", { name: /Adicionar Membro/i }));
    const dialogDirect = await screen.findByRole("dialog");
    fireEvent.click(
      within(dialogDirect).getByRole("tab", {
        name: /Criar c\/ senha temporária \(24h\)/i,
      }),
    );
    fireEvent.change(
      within(dialogDirect).getByLabelText(/Nome completo/i),
      { target: { value: "Marina Direta" } },
    );
    fireEvent.change(
      within(dialogDirect).getByLabelText(/Identificador de login \(e-mail\)/i),
      { target: { value: "marina@empresa.com" } },
    );
    ensureContextSelected(dialogDirect);
    fireEvent.click(
      within(dialogDirect).getByRole("button", {
        name: /Criar acesso temporário \(24h\)/i,
      }),
    );
    expect(
      await within(dialogDirect).findByText("TMP-9988-XY"),
    ).toBeInTheDocument();
    expect(
      within(dialogDirect).getByRole("button", {
        name: /Copiar dados de acesso/i,
      }),
    ).toBeInTheDocument();

    fireEvent.click(
      within(dialogDirect).getByRole("button", { name: /Concluir/i }),
    );

    // 2. Link de redefinição 1h (sucesso na 1ª tentativa e bloqueio 422 na 2ª)
    const resetButtons = screen.getAllByRole("button", {
      name: /Redefinir acesso \(1h\)/i,
    });
    fireEvent.click(resetButtons[0]);
    const resetModal = await screen.findByRole("dialog");
    expect(
      await within(resetModal).findByDisplayValue(
        "http://localhost:3000/reset-password?token=adm-1h",
      ),
    ).toBeInTheDocument();
    fireEvent.click(within(resetModal).getByRole("button", { name: /^Fechar$/i }));

    fireEvent.click(resetButtons[0]);
    const blockedModal = await screen.findByRole("dialog");
    expect(
      await within(blockedModal).findByText(
        /participa de mais de uma organização/i,
      ),
    ).toBeInTheDocument();
  });

  it("ProfileSettingsPage exibe contagem de códigos pessoais disponíveis e regenera 6 novos códigos", async () => {
    let available = 4;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const base = mockAuthenticatedBase(url);
        if (base) return base;
        if (url.includes("/auth/recovery-codes/status")) {
          return ok({
            remainingCount: available,
            totalCount: 6,
            lastGeneratedAt: "2026-11-15T12:00:00.000Z",
          });
        }
        if (
          url.includes("/auth/recovery-codes/regenerate") &&
          init?.method === "POST"
        ) {
          const body = JSON.parse(String(init.body));
          expect(body.currentPassword).toBe("MinhaSenhaAtual1");
          available = 6;
          return ok({
            recoveryCodes: SAMPLE_CODES,
            remainingCount: 6,
            totalCount: 6,
          });
        }
        return ok([]);
      }),
    );

    renderAuthenticated(<ProfileSettingsPage />);

    expect(
      await screen.findByText(/4 de 6 disponíveis/i),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /Gerar 6 novos códigos de recuperação/i }),
    );
    fireEvent.change(
      await screen.findByLabelText(/Confirme sua senha atual/i),
      { target: { value: "MinhaSenhaAtual1" } },
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Gerar 6 novos códigos agora/i }),
    );

    expect(await screen.findByText("A1B2-C3D4-E5F6")).toBeInTheDocument();
    expect(
      screen.getByText(/6 de 6 disponíveis/i),
    ).toBeInTheDocument();
  });

  it("Redireciona /consolidated para /reports/consolidated sem chamar rota legada e exibe MissingFxBanner sem fallback 1:1", async () => {
    window.history.replaceState(null, "", "/consolidated");
    const legacyCalls: string[] = [];

    const consolidatedWithMissingFx: ConsolidatedReportDto = {
      organizationId: ORG_ID,
      targetCurrencyCode: "BRL",
      fromYearMonth: "2026-11",
      toYearMonth: "2026-11",
      asOfDate: "2026-11-30",
      fxMode: "HISTORICAL_PERIOD",
      totalBankBalanceMinor: 0,
      totalReservedBalanceMinor: 0,
      totalCommittedBalanceMinor: 0,
      totalFreeBalanceMinor: 0,
      totalNetRevenueMinor: 0,
      totalExpensesMinor: 0,
      totalNetResultMinor: 0,
      netMarginBps: null,
      eliminatedInternalTransfersMinor: 0,
      dre: {
        organizationId: ORG_ID,
        contextIds: [CTX_ID],
        currencyCode: "BRL",
        fromYearMonth: "2026-11",
        toYearMonth: "2026-11",
        granularity: "TOTAL",
        mode: "EFFECTIVE_COMPETENCE",
        fxMode: "HISTORICAL_PERIOD",
        months: ["2026-11"],
        lines: [],
        monthlyMarginsBps: {},
        netMarginBps: null,
        appliedRates: [],
        missingExchangeRates: [],
        warnings: [],
      },
      contexts: [
        {
          contextId: CTX_ID,
          contextName: "Empresa Global USD",
          contextType: "BUSINESS",
          originalCurrencyCode: "USD",
          bankBalanceOriginalMinor: 50_000,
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
          fromCurrencyCode: "USD",
          toCurrencyCode: "BRL",
          referenceDate: "2026-11-30",
          scope: "ACCOUNT",
          unconvertedAmountOriginalMinor: 50_000,
          contextId: CTX_ID,
          contextName: "Empresa Global USD",
        },
      ],
      warnings: [
        {
          code: "FX_RATE_MISSING",
          message: "Cotação ausente USD -> BRL",
        },
      ],
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/contexts/consolidated/summary")) {
          legacyCalls.push(url);
        }
        const base = mockAuthenticatedBase(url);
        if (base) return base;
        if (url.includes("/reporting/consolidated")) {
          return ok(consolidatedWithMissingFx);
        }
        return ok([]);
      }),
    );

    render(<App />);

    await waitFor(() => {
      expect(window.location.pathname).toBe("/reports/consolidated");
    });
    expect(legacyCalls).toHaveLength(0);
    expect(
      await screen.findByText(/Cotações cambiais pendentes/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/USD → BRL/i)).toBeInTheDocument();
    expect(screen.getByText(/Aguardando cotação/i)).toBeInTheDocument();

    cleanup();

    renderPublic(
      <MissingFxBanner
        targetCurrencyCode="BRL"
        missingRates={[
          {
            fromCurrencyCode: "USD",
            toCurrencyCode: "BRL",
            referenceDate: "2026-11-30",
            scope: "DRE_LINE",
            unconvertedAmountOriginalMinor: 120_000,
          },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Cadastrar cotação/i }));
    expect(window.location.pathname).toBe("/currencies");
  });

  it("Calcula ano e data civil pelo fuso horário da organização na virada do ano e valida helpers/auditoria Etapa 7", async () => {
    // 2027-01-01T01:30:00Z = 2026-12-31 22:30 em America/Sao_Paulo (-03:00), mas já é 2027 em Europe/London
    vi.setSystemTime(new Date("2027-01-01T01:30:00.000Z"));
    expect(todayCivilDate("America/Sao_Paulo")).toBe("2026-12-31");
    expect(currentOrganizationYear("America/Sao_Paulo")).toBe(2026);
    expect(currentOrganizationYear("Europe/London")).toBe(2027);

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const base = mockAuthenticatedBase(url, { timezone: "America/Sao_Paulo" });
        if (base) return base;
        return ok([]);
      }),
    );

    renderAuthenticated(<AnnualCyclesPage />);
    expect(
      await screen.findByRole("button", { name: /Iniciar ciclo 2026/i }),
    ).toBeInTheDocument();

    expect(
      humanizeApiError({
        error: {
          code: "PASSWORD_CHANGE_REQUIRED",
          message: "PASSWORD_CHANGE_REQUIRED",
        },
      }).message,
    ).toMatch(/senha definitiva de primeiro acesso/i);
    expect(
      humanizeApiError({
        error: {
          code: "INVALID_RECOVERY_CODE",
          message: "INVALID_RECOVERY_CODE",
        },
      }).message,
    ).toMatch(/Código pessoal de recuperação inválido/i);
    expect(
      humanizeApiError({
        error: {
          code: "PAYLOAD_TOO_LARGE",
          message: "PAYLOAD_TOO_LARGE",
        },
      }).message,
    ).toMatch(/limite máximo permitido/i);
    expect(humanizeAuditAction("MEMBER_DIRECT_CREATED")).toMatch(
      /Acesso direto de membro criado/i,
    );
    expect(humanizeAuditAction("RECOVERY_CODES_REGENERATED")).toMatch(
      /Novo lote de 6 códigos/i,
    );
    expect(humanizeAuditAction("REFRESH_TOKEN_REUSE_DETECTED")).toMatch(
      /reutilização de sessão bloqueada/i,
    );
    expect(humanizeAuditEntity("user_recovery_code")).toMatch(
      /Código Pessoal de Recuperação/i,
    );
  });
});

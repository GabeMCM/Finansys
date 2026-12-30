import { type FormEvent, useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  KeyRound,
  Link2,
  Plus,
  Shield,
  UserPlus,
  Users,
} from "lucide-react";
import {
  type ContextPermissionGrant,
  type DirectCreateMemberResponse,
  type IssueMemberResetLinkResponse,
  type OrganizationInvitationDto,
  type OrganizationMemberDto,
  type PermissionCode,
  ROLE_PERMISSION_TEMPLATES,
  type Role,
} from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { orgApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { formatDateTimeBR } from "@/shared/money/moneyFormatters.ts";
import { ContextDot, ToneBadge } from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { HelpTip } from "@/shared/ui/HelpTip.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";

const ASSIGNABLE_MARCO1_PERMS: { code: PermissionCode; label: string }[] = [
  { code: "context:read", label: "Visualizar perfil" },
  { code: "account:read", label: "Ver contas e extratos" },
  { code: "account:write", label: "Criar/editar contas" },
  { code: "account:reconcile", label: "Conferir saldo com o banco" },
  { code: "entry:read", label: "Consultar lançamentos" },
  { code: "entry:create", label: "Criar receitas e despesas" },
  { code: "entry:update", label: "Editar lançamentos em aberto" },
  { code: "entry:settle", label: "Pagar / receber lançamentos" },
  { code: "entry:reverse", label: "Desfazer pagamentos (Estorno)" },
  { code: "entry:cancel", label: "Cancelar contas em aberto" },
  { code: "entry:ignore", label: "Ignorar e restaurar previsões em aberto" },
  { code: "transfer:create", label: "Realizar transferências" },
  { code: "transfer:reverse", label: "Desfazer transferências (Estorno)" },
  { code: "category:manage", label: "Gerenciar categorias" },
];

type OnboardingMode = "INVITE_LINK" | "DIRECT_CREATE";

type IssuedOnboardingCredential =
  | {
    kind: "INVITE_LINK";
    email: string;
    invitePath: string;
    expiresAt: string;
    multiOrgFallback?: boolean;
  }
  | {
    kind: "DIRECT_TEMP_PASSWORD";
    fullName: string;
    email: string;
    temporaryPassword: string;
    expiresAt: string;
  };

function roleLabel(role: Role): string {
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

function buildAbsoluteAppUrl(path: string): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}${path}`;
  }
  return path;
}

export function TeamPermissionsPage() {
  const { activeOrganization } = useAuth();
  const { contexts } = useFinanceWorkspace();
  const { pushToast } = useToast();

  const [members, setMembers] = useState<OrganizationMemberDto[]>([]);
  const [invitations, setInvitations] = useState<OrganizationInvitationDto[]>(
    [],
  );
  const [loading, setLoading] = useState(false);

  // Modal Adicionar Membro / Editar Permissões
  const [inviteOpen, setInviteOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<
    OrganizationMemberDto | null
  >(null);
  const [onboardingMode, setOnboardingMode] =
    useState<OnboardingMode>("INVITE_LINK");
  const [memberFullName, setMemberFullName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [selectedRole, setSelectedRole] = useState<Exclude<Role, "OWNER">>(
    "OPERATOR",
  );
  const [grantsByContext, setGrantsByContext] = useState<
    Record<string, PermissionCode[]>
  >({});
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [issuedCredential, setIssuedCredential] =
    useState<IssuedOnboardingCredential | null>(null);
  const [copiedCredential, setCopiedCredential] = useState(false);

  // Modal Link de Redefinição de Senha (1h) para Membro
  const [resetTarget, setResetTarget] =
    useState<OrganizationMemberDto | null>(null);
  const [resetLoading, setResetLoading] = useState(false);
  const [resetResult, setResetResult] =
    useState<IssueMemberResetLinkResponse | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);
  const [copiedReset, setCopiedReset] = useState(false);

  const loadTeam = useCallback(async () => {
    setLoading(true);
    try {
      const [mRes, iRes] = await Promise.all([
        orgApi.listMembers(),
        orgApi.listInvitations(),
      ]);
      setMembers(mRes.data);
      setInvitations(iRes.data);
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadTeam();
  }, [loadTeam, activeOrganization?.id]);

  function applyRoleTemplate(role: Exclude<Role, "OWNER">) {
    setSelectedRole(role);
    if (role === "CUSTOM") return;
    const template = ROLE_PERMISSION_TEMPLATES[role];
    const next: Record<string, PermissionCode[]> = {};
    for (const ctx of contexts) {
      if (
        grantsByContext[ctx.id]?.length ||
        Object.keys(grantsByContext).length === 0
      ) {
        next[ctx.id] = [...template];
      }
    }
    setGrantsByContext(next);
  }

  function openAddMemberModal() {
    setEditingMember(null);
    setOnboardingMode("INVITE_LINK");
    setMemberFullName("");
    setInviteEmail("");
    setSelectedRole("OPERATOR");
    const initial: Record<string, PermissionCode[]> = {};
    if (contexts[0]) {
      initial[contexts[0].id] = [...ROLE_PERMISSION_TEMPLATES.OPERATOR];
    }
    setGrantsByContext(initial);
    setFormError(null);
    setIssuedCredential(null);
    setCopiedCredential(false);
    setInviteOpen(true);
  }

  function openEditPermissions(member: OrganizationMemberDto) {
    setEditingMember(member);
    setSelectedRole(member.role === "OWNER" ? "MANAGER" : member.role);
    const map: Record<string, PermissionCode[]> = {};
    for (const g of member.contextGrants) {
      map[g.contextId] = [...g.permissions];
    }
    setGrantsByContext(map);
    setFormError(null);
    setIssuedCredential(null);
    setInviteOpen(true);
  }

  function toggleContextAccess(ctxId: string) {
    setGrantsByContext((prev) => {
      const copy = { ...prev };
      if (copy[ctxId]) {
        delete copy[ctxId];
      } else {
        const template = selectedRole === "CUSTOM"
          ? ROLE_PERMISSION_TEMPLATES.VIEWER
          : ROLE_PERMISSION_TEMPLATES[selectedRole];
        copy[ctxId] = [...template];
      }
      return copy;
    });
  }

  function toggleContextPerm(ctxId: string, perm: PermissionCode) {
    setSelectedRole("CUSTOM");
    setGrantsByContext((prev) => {
      const current = new Set(prev[ctxId] ?? []);
      if (current.has(perm)) {
        current.delete(perm);
      } else {
        current.add(perm);
      }
      if (current.size === 0) {
        const copy = { ...prev };
        delete copy[ctxId];
        return copy;
      }
      return { ...prev, [ctxId]: Array.from(current) };
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);

    const contextGrants: ContextPermissionGrant[] = Object.entries(
      grantsByContext,
    )
      .filter(([, perms]) => perms.length > 0)
      .map(([contextId, permissions]) => ({ contextId, permissions }));

    if (contextGrants.length === 0) {
      setFormError("Conceda acesso a pelo menos um perfil financeiro.");
      return;
    }

    if (!editingMember && !inviteEmail.trim()) {
      setFormError("Informe o identificador de acesso (e-mail).");
      return;
    }

    if (
      !editingMember &&
      onboardingMode === "DIRECT_CREATE" &&
      memberFullName.trim().length < 2
    ) {
      setFormError("Informe o nome completo do novo membro.");
      return;
    }

    setSubmitting(true);
    try {
      if (editingMember) {
        await orgApi.updateMemberPermissions(editingMember.membershipId, {
          role: selectedRole,
          contextGrants,
        });
        pushToast({
          tone: "success",
          message: `Permissões de ${editingMember.fullName} atualizadas.`,
        });
        setInviteOpen(false);
        await loadTeam();
      } else if (onboardingMode === "INVITE_LINK") {
        const { data } = await orgApi.createInvitation({
          email: inviteEmail.trim(),
          role: selectedRole,
          contextGrants,
        });
        setIssuedCredential({
          kind: "INVITE_LINK",
          email: data.invitation.email,
          invitePath: data.invitePath,
          expiresAt: data.invitation.expiresAt,
        });
        await loadTeam();
      } else {
        const { data }: { data: DirectCreateMemberResponse } =
          await orgApi.directCreateMember({
            fullName: memberFullName.trim(),
            email: inviteEmail.trim(),
            role: selectedRole,
            contextGrants,
          });
        if (data.mode === "DIRECT_CREATED") {
          setIssuedCredential({
            kind: "DIRECT_TEMP_PASSWORD",
            fullName: data.member.fullName,
            email: data.member.email,
            temporaryPassword: data.temporaryPassword,
            expiresAt: data.temporaryPasswordExpiresAt,
          });
        } else {
          setIssuedCredential({
            kind: "INVITE_LINK",
            email: data.invitation.email,
            invitePath: data.invitePath,
            expiresAt: data.invitation.expiresAt,
            multiOrgFallback: true,
          });
        }
        await loadTeam();
      }
    } catch (err) {
      setFormError(humanizeUnknownError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopyOnboardingCredential() {
    if (!issuedCredential) return;
    const text =
      issuedCredential.kind === "INVITE_LINK"
        ? `Convite para ${activeOrganization?.name ?? "a organização"}:\n${buildAbsoluteAppUrl(issuedCredential.invitePath)}\nVálido por 72 horas (uso único).`
        : `Acesso criado em ${activeOrganization?.name ?? "Razão & Gestão"}:\nEndereço: ${buildAbsoluteAppUrl("/login")}\nLogin: ${issuedCredential.email}\nSenha temporária (24h): ${issuedCredential.temporaryPassword}\nImportante: será solicitada troca obrigatória no 1º acesso.`;

    try {
      await navigator.clipboard?.writeText(text);
    } catch {
      // Fallback silencioso
    }
    setCopiedCredential(true);
    window.setTimeout(() => setCopiedCredential(false), 2500);
  }

  async function handleIssueResetLink(member: OrganizationMemberDto) {
    setResetTarget(member);
    setResetResult(null);
    setResetError(null);
    setCopiedReset(false);
    setResetLoading(true);
    try {
      const { data } = await orgApi.issueMemberResetLink(member.membershipId);
      setResetResult(data);
    } catch (err) {
      setResetError(humanizeUnknownError(err).message);
    } finally {
      setResetLoading(false);
    }
  }

  async function handleCopyResetLink() {
    if (!resetResult || !resetTarget) return;
    const fullUrl = buildAbsoluteAppUrl(resetResult.resetPath);
    const text = `Link único de redefinição de senha para ${resetTarget.fullName} (válido por 1 hora):\n${fullUrl}`;
    try {
      await navigator.clipboard?.writeText(text);
    } catch {
      // Fallback silencioso
    }
    setCopiedReset(true);
    window.setTimeout(() => setCopiedReset(false), 2500);
  }

  async function handleToggleMemberStatus(m: OrganizationMemberDto) {
    const nextStatus = m.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    try {
      await orgApi.updateMemberStatus(m.membershipId, { status: nextStatus });
      pushToast({
        tone: "info",
        message: nextStatus === "ACTIVE"
          ? `Acesso de ${m.fullName} reativado.`
          : `Acesso de ${m.fullName} suspenso.`,
      });
      await loadTeam();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    }
  }

  async function handleRevokeInvite(inv: OrganizationInvitationDto) {
    try {
      await orgApi.revokeInvitation(inv.id);
      pushToast({
        tone: "info",
        message: "Link de convite revogado.",
      });
      await loadTeam();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[20px] leading-7 font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Equipe, Convites &amp; Permissões por Perfil
          </h1>
          <p className="text-[13px] text-[var(--text-secondary)]">
            Gere links copiáveis ou acessos temporários sem depender de e-mail, definindo exatamente o que cada pessoa pode acessar.
          </p>
        </div>

        <Button
          variant="primary"
          size="sm"
          iconLeft={<Plus className="w-4 h-4" aria-hidden="true" />}
          onClick={openAddMemberModal}
        >
          Adicionar Membro
        </Button>
      </div>

      {/* Membros Ativos */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center gap-2">
          <Users className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />
          <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
            Membros da organização
          </h2>
        </div>

        {loading && members.length === 0 ? (
          <div className="p-6 text-center text-[13px] text-[var(--text-muted)]">
            Carregando equipe...
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)]">
            {members.map((member) => (
              <div
                key={member.membershipId}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[14px] font-semibold text-[var(--text-primary)]">
                      {member.fullName}
                    </span>
                    <ToneBadge
                      tone={member.role === "OWNER" ? "accent" : "neutral"}
                    >
                      {roleLabel(member.role)}
                    </ToneBadge>
                    {member.status !== "ACTIVE" && (
                      <ToneBadge tone="warning">
                        {member.status === "SUSPENDED" ? "Suspenso" : "Revogado"}
                      </ToneBadge>
                    )}
                  </div>
                  <div className="text-[12px] text-[var(--text-secondary)]">
                    {member.email} ·{" "}
                    {member.role === "OWNER"
                      ? "Acesso integral a todos os perfis e conferências"
                      : `${member.contextGrants.length} ${
                        member.contextGrants.length === 1
                          ? "perfil autorizado"
                          : "perfis autorizados"
                      }`}
                  </div>
                </div>

                {member.role !== "OWNER" && (
                  <div className="flex flex-wrap items-center gap-2">
                    {member.status === "ACTIVE" && (
                      <Button
                        variant="secondary"
                        size="sm"
                        iconLeft={
                          <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                        }
                        onClick={() => void handleIssueResetLink(member)}
                      >
                        Redefinir acesso (1h)
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      iconLeft={
                        <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                      }
                      onClick={() => openEditPermissions(member)}
                    >
                      Permissões
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void handleToggleMemberStatus(member)}
                    >
                      {member.status === "ACTIVE" ? "Suspender" : "Reativar"}
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Links de Convite */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />
            <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
              Links de convite
            </h2>
          </div>
          <span className="text-[11px] text-[var(--text-muted)]">
            Por segurança, links perdidos antes do aceite devem ser revogados e gerados novamente.
          </span>
        </div>

        {invitations.length === 0 ? (
          <EmptyState
            icon={<Link2 className="w-5 h-5" aria-hidden="true" />}
            title="Nenhum convite pendente"
            description="Adicione familiares, sócios ou operadores gerando um link único copiável ou criando acesso temporário direto."
          />
        ) : (
          <div className="divide-y divide-[var(--border-hairline)]">
            {invitations.map((inv) => (
              <div
                key={inv.id}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[13px]"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-[var(--text-primary)]">
                      {inv.email}
                    </span>
                    <ToneBadge tone="neutral">{roleLabel(inv.role)}</ToneBadge>
                    <ToneBadge
                      tone={
                        inv.status === "ACCEPTED"
                          ? "income"
                          : inv.status === "PENDING"
                          ? "accent"
                          : "warning"
                      }
                    >
                      {inv.status === "PENDING"
                        ? "Link ativo (uso único)"
                        : inv.status === "ACCEPTED"
                        ? "Aceito"
                        : inv.status === "EXPIRED"
                        ? "Expirado"
                        : "Revogado"}
                    </ToneBadge>
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Validade até {formatDateTimeBR(inv.expiresAt)}
                  </div>
                </div>

                {inv.status === "PENDING" && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void handleRevokeInvite(inv)}
                    className="text-[var(--semantic-expense)]"
                  >
                    Revogar link
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Modal Adicionar Membro / Matriz de Permissões */}
      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        maxWidthClass="max-w-[660px]"
        title={
          editingMember
            ? `Permissões de ${editingMember.fullName}`
            : issuedCredential
            ? "Credencial única gerada"
            : "Adicionar membro à organização"
        }
        subtitle={
          issuedCredential
            ? "Copie e envie agora — por segurança, estes dados não serão exibidos novamente."
            : "Escolha entre link único copiável (72h) ou criação direta com senha temporária (24h)."
        }
        footer={
          issuedCredential ? (
            <Button variant="primary" onClick={() => setInviteOpen(false)}>
              Concluir
            </Button>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setInviteOpen(false)}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                loading={submitting}
                onClick={(e) => void handleSubmit(e)}
              >
                {editingMember
                  ? "Salvar permissões"
                  : onboardingMode === "INVITE_LINK"
                  ? "Gerar link de convite (72h)"
                  : "Criar acesso temporário (24h)"}
              </Button>
            </>
          )
        }
      >
        {issuedCredential ? (
          <div className="space-y-4">
            {issuedCredential.kind === "INVITE_LINK" ? (
              <>
                {issuedCredential.multiOrgFallback ? (
                  <div className="p-3.5 rounded-[var(--radius-sm)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] flex items-start gap-2.5 text-[13px] text-[var(--semantic-warning)]">
                    <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                    <span>
                      <strong>Usuário já cadastrado em outra organização:</strong> por segurança, a senha dele foi preservada nos outros ambientes. Copie e envie este link único de convite (72h) para ele ingressar aqui.
                    </span>
                  </div>
                ) : (
                  <div className="p-3.5 rounded-[var(--radius-sm)] bg-[var(--semantic-income-bg)] border border-[var(--semantic-income-border)] text-[13px] text-[var(--semantic-income)]">
                    Link único gerado para{" "}
                    <strong>{issuedCredential.email}</strong> (válido até{" "}
                    {formatDateTimeBR(issuedCredential.expiresAt)}). Envie via WhatsApp ou pessoalmente.
                  </div>
                )}

                <div>
                  <div className="flex items-center gap-1.5 mb-1">
                    <label
                      htmlFor="generated-invite-url"
                      className="block text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]"
                    >
                      Link único de convite (exibido uma única vez)
                    </label>
                    <HelpTip topicId="team.singleUseLink" />
                  </div>
                  <input
                    id="generated-invite-url"
                    type="text"
                    readOnly
                    value={buildAbsoluteAppUrl(issuedCredential.invitePath)}
                    onFocus={(e) => e.currentTarget.select()}
                    className="ledger-input font-mono-ledger text-[12px]"
                  />
                </div>

                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  iconLeft={
                    copiedCredential
                      ? <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      : <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  }
                  onClick={() => void handleCopyOnboardingCredential()}
                >
                  {copiedCredential
                    ? "Link copiado!"
                    : "Copiar link de convite"}
                </Button>
              </>
            ) : (
              <>
                <div className="p-3.5 rounded-[var(--radius-sm)] bg-[var(--semantic-income-bg)] border border-[var(--semantic-income-border)] text-[13px] text-[var(--semantic-income)]">
                  Acesso direto criado para{" "}
                  <strong>{issuedCredential.fullName}</strong>. No primeiro login, o usuário será obrigado a definir uma nova senha pessoal.
                </div>

                <div className="p-3.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] space-y-2 text-[13px]">
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] block">
                      Identificador de login
                    </span>
                    <span className="font-medium text-[var(--text-primary)] select-all">
                      {issuedCredential.email}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] block">
                      Senha temporária (válida por 24h até {formatDateTimeBR(issuedCredential.expiresAt)})
                    </span>
                    <span className="font-mono-ledger text-[15px] font-semibold text-[var(--text-primary)] select-all">
                      {issuedCredential.temporaryPassword}
                    </span>
                  </div>
                </div>

                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  iconLeft={
                    copiedCredential
                      ? <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      : <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  }
                  onClick={() => void handleCopyOnboardingCredential()}
                >
                  {copiedCredential
                    ? "Dados copiados!"
                    : "Copiar dados de acesso"}
                </Button>
              </>
            )}
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            {!editingMember && (
              <>
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[12px] font-medium text-[var(--text-secondary)]">
                      Modalidade de inclusão de membro
                    </span>
                    <HelpTip topicId="team.onboardingMode" />
                  </div>
                  <div
                    role="tablist"
                    aria-label="Modalidade de inclusão de membro"
                    className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-1 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)]"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={onboardingMode === "INVITE_LINK"}
                      onClick={() => setOnboardingMode("INVITE_LINK")}
                      className={`flex items-center justify-center gap-1.5 py-2 px-3 text-[12px] font-medium rounded-[4px] cursor-pointer ${
                        onboardingMode === "INVITE_LINK"
                          ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)]"
                          : "text-[var(--text-secondary)]"
                      }`}
                    >
                      <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Link de convite (72h)
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={onboardingMode === "DIRECT_CREATE"}
                      onClick={() => setOnboardingMode("DIRECT_CREATE")}
                      className={`flex items-center justify-center gap-1.5 py-2 px-3 text-[12px] font-medium rounded-[4px] cursor-pointer ${
                        onboardingMode === "DIRECT_CREATE"
                          ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)]"
                          : "text-[var(--text-secondary)]"
                      }`}
                    >
                      <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                      Criar c/ senha temporária (24h)
                    </button>
                  </div>
                </div>

                {onboardingMode === "DIRECT_CREATE" && (
                  <div>
                    <label
                      htmlFor="inv-fullname"
                      className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
                    >
                      Nome completo <span className="text-[var(--semantic-expense)]">*</span>
                    </label>
                    <input
                      id="inv-fullname"
                      type="text"
                      required
                      value={memberFullName}
                      onChange={(e) => setMemberFullName(e.target.value)}
                      placeholder="Ex.: Carlos Alberto"
                      className="ledger-input"
                    />
                  </div>
                )}

                <div>
                  <div className="flex items-center gap-1.5 mb-1">
                    <label
                      htmlFor="inv-email"
                      className="block text-[13px] font-medium text-[var(--text-primary)]"
                    >
                      Identificador de login (e-mail) <span className="text-[var(--semantic-expense)]">*</span>
                    </label>
                    <HelpTip topicId="team.loginEmail" />
                  </div>
                  <input
                    id="inv-email"
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="socio@empresa.com.br"
                    className="ledger-input"
                  />
                  <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                    Nenhum e-mail será enviado; você receberá na tela os dados para copiar e compartilhar.
                  </p>
                </div>
              </>
            )}

            <div>
              <div className="flex items-center gap-1.5 mb-1.5">
                <span className="block text-[13px] font-medium text-[var(--text-primary)]">
                  Perfil base
                </span>
                <HelpTip topicId="team.roleAndContextPermissions" />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(["MANAGER", "OPERATOR", "VIEWER", "CUSTOM"] as const).map(
                  (r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => applyRoleTemplate(r)}
                      className={`py-2 px-2.5 text-[12px] font-medium rounded-[var(--radius-sm)] border cursor-pointer ${
                        selectedRole === r
                          ? "border-[var(--accent-primary)] bg-[var(--accent-primary-subtle)] text-[var(--accent-link)]"
                          : "border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)]"
                      }`}
                    >
                      {roleLabel(r)}
                    </button>
                  ),
                )}
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5">
                <span className="block text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                  Matriz de acesso por perfil
                </span>
                <HelpTip topicId="team.roleAndContextPermissions" />
              </div>

              {contexts.map((ctx) => {
                const ctxPerms = grantsByContext[ctx.id];
                const enabled = Boolean(ctxPerms);
                return (
                  <div
                    key={ctx.id}
                    className="border border-[var(--border-hairline)] rounded-[var(--radius-sm)] p-3 space-y-2"
                  >
                    <label className="flex items-center justify-between cursor-pointer">
                      <span className="flex items-center gap-2 text-[13px] font-semibold text-[var(--text-primary)]">
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={() => toggleContextAccess(ctx.id)}
                          className="accent-[var(--accent-primary)]"
                        />
                        <ContextDot contextType={ctx.contextType} />
                        {ctx.name}
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {enabled
                          ? `${ctxPerms.length} permissões`
                          : "Sem acesso"}
                      </span>
                    </label>

                    {enabled && (
                      <div className="pt-2 border-t border-[var(--border-hairline)] grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {ASSIGNABLE_MARCO1_PERMS.map((p) => (
                          <label
                            key={p.code}
                            className="inline-flex items-center gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={ctxPerms.includes(p.code)}
                              onChange={() => toggleContextPerm(ctx.id, p.code)}
                              className="accent-[var(--accent-primary)]"
                            />
                            {p.label}
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {formError && (
              <div
                role="alert"
                className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] text-[13px] text-[var(--semantic-expense)]"
              >
                {formError}
              </div>
            )}
          </form>
        )}
      </Modal>

      {/* Modal Link Temporário de Redefinição de Senha (1h) */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title={
          resetTarget
            ? `Redefinição assistida — ${resetTarget.fullName}`
            : "Redefinição de senha"
        }
        subtitle="Gera um link único válido por 1 hora para que o colaborador defina uma nova senha."
        footer={
          <Button variant="primary" onClick={() => setResetTarget(null)}>
            Fechar
          </Button>
        }
      >
        <div className="space-y-4">
          {resetLoading ? (
            <div className="py-4 text-center text-[13px] text-[var(--text-muted)]">
              Gerando link único de redefinição...
            </div>
          ) : resetError ? (
            <div
              role="alert"
              className="p-3.5 rounded-[var(--radius-sm)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] flex items-start gap-2.5 text-[13px] text-[var(--semantic-warning)]"
            >
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{resetError}</span>
            </div>
          ) : resetResult ? (
            <>
              <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-income-bg)] border border-[var(--semantic-income-border)] text-[13px] text-[var(--semantic-income)]">
                Link único válido até {formatDateTimeBR(resetResult.expiresAt)}. Ao concluir a troca, todas as sessões anteriores desse colaborador serão encerradas.
              </div>
              <div>
                <label
                  htmlFor="member-reset-url"
                  className="block text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
                >
                  Link de redefinição (exibido uma única vez)
                </label>
                <input
                  id="member-reset-url"
                  type="text"
                  readOnly
                  value={buildAbsoluteAppUrl(resetResult.resetPath)}
                  onFocus={(e) => e.currentTarget.select()}
                  className="ledger-input font-mono-ledger text-[12px]"
                />
              </div>
              <Button
                type="button"
                variant="primary"
                size="sm"
                iconLeft={
                  copiedReset
                    ? <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    : <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                }
                onClick={() => void handleCopyResetLink()}
              >
                {copiedReset ? "Link copiado!" : "Copiar link de redefinição"}
              </Button>
            </>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}

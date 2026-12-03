import type {
  AcceptInvitationRequest,
  AcceptInvitationResponse,
  ContextPermissionGrant,
  CreateInvitationRequest,
  CreateInvitationResponse,
  DirectCreateMemberRequest,
  DirectCreateMemberResponse,
  IssueMemberResetLinkResponse,
  OrganizationDto,
  OrganizationInvitationDto,
  OrganizationMemberDto,
  PermissionCode,
  Role,
  UpdateMemberPermissionsRequest,
  UpdateMemberStatusRequest,
  UpdateOrganizationRequest,
} from "@finance/contracts";
import { CurrencyRegistry } from "@finance/money";
import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type { AuthorizationService } from "../../../shared/application/authorization.ts";
import type {
  TenantTransaction,
  UnitOfWork,
} from "../../../shared/application/unit-of-work.ts";
import { type ClockPort, SystemClock } from "../../../shared/domain/clock.ts";
import { generateUuidV7 } from "../../../shared/domain/entity-id.ts";
import {
  DomainInvariantError,
  DuplicateResourceError,
  ForbiddenError,
  ResourceNotFoundError,
} from "../../../shared/domain/errors.ts";
import type { AuditService } from "../../audit/application/audit-service.ts";
import { financialContexts } from "../../organization/infrastructure/schema.ts";
import type { PasswordHasher } from "../infrastructure/password-hasher.ts";
import {
  generateTemporaryPassword,
  issueRecoveryCodesBatchInTx,
} from "../infrastructure/recovery-code-utils.ts";
import {
  generateOpaqueToken,
  hashOpaqueToken,
} from "../infrastructure/refresh-token-utils.ts";
import {
  membershipContextPermissions,
  organizationInvitations,
  organizationMemberships,
  organizations,
  passwordResetTokens,
  refreshTokens,
  users,
} from "../infrastructure/schema.ts";

function toOrgDto(row: typeof organizations.$inferSelect): OrganizationDto {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    baseCurrencyCode: row.baseCurrencyCode.trim(),
    defaultTimezone: row.defaultTimezone,
    ownerUserId: row.ownerUserId,
    committedHorizonMode: row
      .committedHorizonMode as OrganizationDto["committedHorizonMode"],
    status: row.status as OrganizationDto["status"],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toInvitationDto(
  row: typeof organizationInvitations.$inferSelect,
): OrganizationInvitationDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    email: row.email,
    role: row.role as Role,
    contextGrants: row.contextGrants.map((g) => ({
      contextId: g.contextId,
      permissions: g.permissions as PermissionCode[],
    })),
    status: row.status as OrganizationInvitationDto["status"],
    invitedByUserId: row.invitedByUserId,
    expiresAt: row.expiresAt.toISOString(),
    acceptedAt: row.acceptedAt ? row.acceptedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export class OrganizationAdminService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly authz: AuthorizationService,
    private readonly audit: AuditService,
    private readonly hasher: PasswordHasher,
    private readonly clock: ClockPort = new SystemClock(),
  ) {}

  async getCurrentOrganization(
    organizationId: string,
    userId: string,
  ): Promise<OrganizationDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireOrgPermission(tx, "org:read");
      const rows = await tx.db
        .select()
        .from(organizations)
        .where(eq(organizations.id, tx.organizationId))
        .limit(1);

      if (!rows[0]) {
        throw new ResourceNotFoundError("Organização não encontrada.");
      }
      return toOrgDto(rows[0]);
    });
  }

  async updateCurrentOrganization(
    organizationId: string,
    userId: string,
    input: UpdateOrganizationRequest,
  ): Promise<OrganizationDto> {
    const now = this.clock.now();
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireOrgPermission(tx, "org:manage_settings");
      const rows = await tx.db
        .select()
        .from(organizations)
        .where(eq(organizations.id, tx.organizationId))
        .limit(1);

      const existing = rows[0];
      if (!existing) {
        throw new ResourceNotFoundError("Organização não encontrada.");
      }

      const nextCurrency = input.baseCurrencyCode
        ? CurrencyRegistry.get(input.baseCurrencyCode).code
        : existing.baseCurrencyCode.trim();

      const [updated] = await tx.db
        .update(organizations)
        .set({
          name: input.name ?? existing.name,
          baseCurrencyCode: nextCurrency,
          defaultTimezone: input.defaultTimezone ?? existing.defaultTimezone,
          committedHorizonMode: input.committedHorizonMode ??
            existing.committedHorizonMode,
          updatedAt: now,
        })
        .where(eq(organizations.id, tx.organizationId))
        .returning();

      await this.audit.log(tx, {
        action: "ORGANIZATION_SETTINGS_UPDATED",
        entityType: "organization",
        entityId: tx.organizationId,
        beforeState: {
          name: existing.name,
          baseCurrencyCode: existing.baseCurrencyCode.trim(),
          committedHorizonMode: existing.committedHorizonMode,
        },
        afterState: {
          name: updated.name,
          baseCurrencyCode: updated.baseCurrencyCode.trim(),
          committedHorizonMode: updated.committedHorizonMode,
        },
      });

      return toOrgDto(updated);
    });
  }

  async listMembers(
    organizationId: string,
    userId: string,
  ): Promise<OrganizationMemberDto[]> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireOrgPermission(tx, "org:manage_users");

      const members = await tx.db
        .select({
          membership: organizationMemberships,
          user: users,
        })
        .from(organizationMemberships)
        .innerJoin(users, eq(users.id, organizationMemberships.userId))
        .where(eq(organizationMemberships.organizationId, tx.organizationId));

      const perms = await tx.db
        .select()
        .from(membershipContextPermissions)
        .where(
          eq(membershipContextPermissions.organizationId, tx.organizationId),
        );

      return members.map(({ membership, user }) => {
        const byContext = new Map<string, PermissionCode[]>();
        for (const p of perms) {
          if (p.membershipId !== membership.id) continue;
          const list = byContext.get(p.contextId) ?? [];
          list.push(p.permissionCode as PermissionCode);
          byContext.set(p.contextId, list);
        }

        const contextGrants: ContextPermissionGrant[] = Array.from(
          byContext.entries(),
        ).map(
          ([contextId, permissions]) => ({ contextId, permissions }),
        );

        return {
          membershipId: membership.id,
          organizationId: membership.organizationId,
          userId: user.id,
          email: user.email,
          fullName: user.fullName,
          role: membership.role as Role,
          status: membership.status as OrganizationMemberDto["status"],
          joinedAt: membership.joinedAt.toISOString(),
          contextGrants,
        };
      });
    });
  }

  private async validateContextGrantsInTx(
    tx: TenantTransaction,
    contextGrants: readonly ContextPermissionGrant[],
  ): Promise<void> {
    const requestedContextIds = contextGrants.map((g) => g.contextId);
    const validContexts = await tx.db
      .select({ id: financialContexts.id })
      .from(financialContexts)
      .where(
        and(
          eq(financialContexts.organizationId, tx.organizationId),
          inArray(financialContexts.id, requestedContextIds),
        ),
      );

    if (validContexts.length !== new Set(requestedContextIds).size) {
      throw new ResourceNotFoundError(
        "Um ou mais contextos financeiros informados não pertencem a esta organização.",
      );
    }
  }

  async createInvitation(
    organizationId: string,
    userId: string,
    input: CreateInvitationRequest,
  ): Promise<CreateInvitationResponse> {
    const rawToken = generateOpaqueToken();
    const tokenHash = await hashOpaqueToken(rawToken);
    const expiresAt = new Date(this.clock.nowMs() + 72 * 60 * 60 * 1000); // 72h

    const invitation = await this.uow.withTenant(
      organizationId,
      userId,
      async (tx) => {
        await this.authz.requireOrgPermission(tx, "org:manage_users");
        await this.validateContextGrantsInTx(tx, input.contextGrants);

        const id = generateUuidV7();
        const [created] = await tx.db
          .insert(organizationInvitations)
          .values({
            id,
            organizationId: tx.organizationId,
            email: input.email,
            role: input.role,
            contextGrants: input.contextGrants,
            tokenHash,
            status: "PENDING",
            invitedByUserId: tx.userId,
            expiresAt,
          })
          .returning();

        await this.audit.log(tx, {
          action: "INVITATION_CREATED",
          entityType: "organization_invitation",
          entityId: id,
          afterState: {
            email: input.email,
            role: input.role,
            contextGrants: input.contextGrants,
          },
        });

        return toInvitationDto(created);
      },
    );

    return {
      invitation,
      inviteToken: rawToken,
      invitePath: `/invite/${rawToken}`,
    };
  }

  async createDirectMember(
    organizationId: string,
    actorUserId: string,
    input: DirectCreateMemberRequest,
  ): Promise<DirectCreateMemberResponse> {
    const now = this.clock.now();
    const tempPassword = generateTemporaryPassword();
    const tempPasswordHash = await this.hasher.hash(tempPassword);
    const tempExpiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000); // 24h

    const rawInviteToken = generateOpaqueToken();
    const inviteTokenHash = await hashOpaqueToken(rawInviteToken);
    const inviteExpiresAt = new Date(now.getTime() + 72 * 60 * 60 * 1000); // 72h

    return await this.uow.withTenant(
      organizationId,
      actorUserId,
      async (tx) => {
        await this.authz.requireOrgPermission(tx, "org:manage_users");
        await this.validateContextGrantsInTx(tx, input.contextGrants);

        const existingUsers = await tx.db
          .select()
          .from(users)
          .where(sql`lower(${users.email}) = ${input.email}`)
          .limit(1);

        const existingUser = existingUsers[0];
        if (existingUser) {
          const existingMem = await tx.db
            .select({ id: organizationMemberships.id })
            .from(organizationMemberships)
            .where(
              and(
                eq(organizationMemberships.organizationId, tx.organizationId),
                eq(organizationMemberships.userId, existingUser.id),
              ),
            )
            .limit(1);

          if (existingMem[0]) {
            throw new DuplicateResourceError(
              "Este usuário já faz parte da organização.",
            );
          }

          // Multi-tenant safety (RF-074.2): never touch existing user's password in another org;
          // issue a copyable 72h invitation link instead.
          const invId = generateUuidV7();
          const [createdInv] = await tx.db
            .insert(organizationInvitations)
            .values({
              id: invId,
              organizationId: tx.organizationId,
              email: input.email,
              role: input.role,
              contextGrants: input.contextGrants,
              tokenHash: inviteTokenHash,
              status: "PENDING",
              invitedByUserId: tx.userId,
              expiresAt: inviteExpiresAt,
            })
            .returning();

          await this.audit.log(tx, {
            action: "INVITATION_CREATED",
            entityType: "organization_invitation",
            entityId: invId,
            afterState: {
              email: input.email,
              role: input.role,
              contextGrants: input.contextGrants,
              source: "DIRECT_MEMBER_EXISTING_USER",
            },
          });

          return {
            mode: "INVITATION_LINK_REQUIRED" as const,
            invitation: toInvitationDto(createdInv),
            inviteToken: rawInviteToken,
            invitePath: `/invite/${rawInviteToken}`,
            member: null,
            temporaryPassword: null,
            temporaryPasswordExpiresAt: null,
          };
        }

        const newUserId = generateUuidV7();
        const membershipId = generateUuidV7();

        const [createdUser] = await tx.db
          .insert(users)
          .values({
            id: newUserId,
            email: input.email,
            passwordHash: tempPasswordHash,
            fullName: input.fullName,
            status: "ACTIVE",
            mustChangePassword: true,
            temporaryPasswordExpiresAt: tempExpiresAt,
            temporaryPasswordIssuedByUserId: tx.userId,
            temporaryPasswordOrgId: tx.organizationId,
          })
          .returning();

        const [createdMembership] = await tx.db
          .insert(organizationMemberships)
          .values({
            id: membershipId,
            organizationId: tx.organizationId,
            userId: newUserId,
            role: input.role,
            status: "ACTIVE",
            invitedByUserId: tx.userId,
            joinedAt: now,
          })
          .returning();

        const permRows: Array<{
          id: string;
          organizationId: string;
          membershipId: string;
          contextId: string;
          permissionCode: string;
        }> = [];
        for (const grant of input.contextGrants) {
          for (const perm of grant.permissions) {
            permRows.push({
              id: generateUuidV7(),
              organizationId: tx.organizationId,
              membershipId,
              contextId: grant.contextId,
              permissionCode: perm,
            });
          }
        }
        if (permRows.length > 0) {
          await tx.db.insert(membershipContextPermissions).values(permRows);
        }

        await this.audit.log(tx, {
          action: "MEMBER_DIRECT_CREATED",
          entityType: "organization_membership",
          entityId: membershipId,
          afterState: {
            email: input.email,
            role: input.role,
            mustChangePassword: true,
            temporaryPasswordExpiresAt: tempExpiresAt.toISOString(),
            contextGrants: input.contextGrants,
          },
        });

        return {
          mode: "DIRECT_CREATED" as const,
          member: {
            membershipId,
            organizationId: tx.organizationId,
            userId: createdUser.id,
            email: createdUser.email,
            fullName: createdUser.fullName,
            role: createdMembership.role as Role,
            status: createdMembership
              .status as OrganizationMemberDto["status"],
            joinedAt: createdMembership.joinedAt.toISOString(),
            contextGrants: input.contextGrants.map((g) => ({
              contextId: g.contextId,
              permissions: [...g.permissions],
            })),
          },
          temporaryPassword: tempPassword,
          temporaryPasswordExpiresAt: tempExpiresAt.toISOString(),
          invitation: null,
          inviteToken: null,
          invitePath: null,
        };
      },
    );
  }

  async issueMemberResetLink(
    organizationId: string,
    actorUserId: string,
    membershipId: string,
  ): Promise<IssueMemberResetLinkResponse> {
    const rawToken = generateOpaqueToken();
    const tokenHash = await hashOpaqueToken(rawToken);
    const now = this.clock.now();
    const expiresAt = new Date(now.getTime() + 60 * 60 * 1000); // 1h

    await this.uow.withTenant(organizationId, actorUserId, async (tx) => {
      await this.authz.requireOrgPermission(tx, "org:manage_users");

      const memRows = await tx.db
        .select()
        .from(organizationMemberships)
        .where(
          and(
            eq(organizationMemberships.id, membershipId),
            eq(organizationMemberships.organizationId, tx.organizationId),
          ),
        )
        .limit(1);

      const member = memRows[0];
      if (!member) {
        throw new ResourceNotFoundError(
          "Membro não encontrado nesta organização.",
        );
      }

      if (member.status !== "ACTIVE") {
        throw new DomainInvariantError(
          "Apenas membros ativos podem receber um link de redefinição de senha.",
        );
      }

      // Multi-tenant sovereignty guard (RF-075.2): block if user belongs to > 1 organization
      await tx.db.execute(
        sql`SELECT set_config('app.current_user_id', ${member.userId}, true)`,
      );
      const otherOrgMemberships = await tx.db
        .select({ id: organizationMemberships.id })
        .from(organizationMemberships)
        .where(
          and(
            eq(organizationMemberships.userId, member.userId),
            ne(organizationMemberships.organizationId, tx.organizationId),
          ),
        )
        .limit(1);
      await tx.db.execute(
        sql`SELECT set_config('app.current_user_id', ${tx.userId}, true)`,
      );

      if (otherOrgMemberships.length > 0) {
        throw new DomainInvariantError(
          "Este usuário participa de outras organizações. Por segurança multiempresa, ele deve usar os códigos pessoais de recuperação ou o comando local de suporte.",
        );
      }

      // Invalidate any prior unused reset tokens for this user inside this org
      await tx.db
        .update(passwordResetTokens)
        .set({ usedAt: now })
        .where(
          and(
            eq(passwordResetTokens.userId, member.userId),
            isNull(passwordResetTokens.usedAt),
          ),
        );

      const tokenId = generateUuidV7();
      await tx.db.insert(passwordResetTokens).values({
        id: tokenId,
        userId: member.userId,
        tokenHash,
        issuedByUserId: tx.userId,
        issuedOrganizationId: tx.organizationId,
        issueSource: "ADMIN_LINK",
        expiresAt,
      });

      await this.audit.log(tx, {
        action: "MEMBER_RESET_LINK_ISSUED",
        entityType: "password_reset_token",
        entityId: tokenId,
        afterState: {
          targetUserId: member.userId,
          membershipId,
          expiresAt: expiresAt.toISOString(),
          issueSource: "ADMIN_LINK",
        },
      });
    });

    return {
      resetPath: `/reset-password?token=${rawToken}`,
      expiresAt: expiresAt.toISOString(),
    };
  }

  async listInvitations(
    organizationId: string,
    userId: string,
  ): Promise<OrganizationInvitationDto[]> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireOrgPermission(tx, "org:manage_users");

      const rows = await tx.db
        .select()
        .from(organizationInvitations)
        .where(eq(organizationInvitations.organizationId, tx.organizationId))
        .orderBy(desc(organizationInvitations.createdAt));

      return rows.map(toInvitationDto);
    });
  }

  async revokeInvitation(
    organizationId: string,
    userId: string,
    invitationId: string,
  ): Promise<void> {
    await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireOrgPermission(tx, "org:manage_users");

      const rows = await tx.db
        .select()
        .from(organizationInvitations)
        .where(
          and(
            eq(organizationInvitations.id, invitationId),
            eq(organizationInvitations.organizationId, tx.organizationId),
          ),
        )
        .limit(1);

      const existing = rows[0];
      if (!existing) {
        throw new ResourceNotFoundError("Convite não encontrado.");
      }

      if (existing.status !== "PENDING") {
        throw new DomainInvariantError(
          "Apenas convites pendentes podem ser revogados.",
        );
      }

      await tx.db
        .update(organizationInvitations)
        .set({ status: "REVOKED" })
        .where(eq(organizationInvitations.id, invitationId));

      await this.audit.log(tx, {
        action: "INVITATION_REVOKED",
        entityType: "organization_invitation",
        entityId: invitationId,
        beforeState: { status: existing.status },
        afterState: { status: "REVOKED" },
      });
    });
  }

  async acceptInvitation(
    rawToken: string,
    input: AcceptInvitationRequest,
    authenticatedUserId?: string,
  ): Promise<AcceptInvitationResponse> {
    const tokenHash = await hashOpaqueToken(rawToken);
    const passwordHashIfNew = input.password
      ? await this.hasher.hash(input.password)
      : null;
    const now = this.clock.now();

    return await this.uow.withGlobal(async (tx) => {
      const lookupRes = await tx.db.execute(
        sql`SELECT * FROM lookup_invitation_by_token_hash(${tokenHash})`,
      );
      const lookup = (lookupRes as unknown as Array<{
        id: string;
        organization_id: string;
      }>)[0];

      if (!lookup) {
        throw new ResourceNotFoundError("Convite não encontrado ou inválido.");
      }

      // Bind tenant RLS context to invitation's organization before FOR UPDATE lock
      await tx.db.execute(
        sql`SELECT set_config('app.current_organization_id', ${lookup.organization_id}, true)`,
      );

      // Pessimistic row lock prevents concurrent acceptance race conditions (ALTO-02, RF-076.1)
      const lockedInvRows = await tx.db
        .select()
        .from(organizationInvitations)
        .where(eq(organizationInvitations.id, lookup.id))
        .for("update")
        .limit(1);

      const invite = lockedInvRows[0];
      if (!invite) {
        throw new ResourceNotFoundError("Convite não encontrado ou inválido.");
      }
      if (invite.status !== "PENDING") {
        throw new DomainInvariantError("Este convite não está mais pendente.");
      }
      if (invite.expiresAt.getTime() <= now.getTime()) {
        throw new DomainInvariantError("Este convite expirou.");
      }

      let targetUserId: string;
      let recoveryCodes: string[] | null = null;
      const existingUsers = await tx.db
        .select()
        .from(users)
        .where(sql`lower(${users.email}) = ${invite.email.toLowerCase()}`)
        .limit(1);

      if (existingUsers[0]) {
        if (
          authenticatedUserId && authenticatedUserId !== existingUsers[0].id
        ) {
          throw new ForbiddenError(
            "O usuário autenticado não corresponde ao e-mail destinatário do convite.",
          );
        }
        targetUserId = existingUsers[0].id;
        await tx.db.execute(
          sql`SELECT set_config('app.current_user_id', ${targetUserId}, true)`,
        );
      } else {
        if (!input.fullName || !passwordHashIfNew) {
          throw new DomainInvariantError(
            "Nome completo e senha são obrigatórios para criar a conta ao aceitar o convite.",
          );
        }
        targetUserId = generateUuidV7();
        await tx.db.insert(users).values({
          id: targetUserId,
          email: invite.email.toLowerCase(),
          passwordHash: passwordHashIfNew,
          fullName: input.fullName,
          status: "ACTIVE",
          mustChangePassword: false,
        });

        await tx.db.execute(
          sql`SELECT set_config('app.current_user_id', ${targetUserId}, true)`,
        );
        const batch = await issueRecoveryCodesBatchInTx(
          tx.db,
          targetUserId,
          now,
        );
        recoveryCodes = batch.recoveryCodes;
      }

      const existingMembership = await tx.db
        .select({ id: organizationMemberships.id })
        .from(organizationMemberships)
        .where(
          and(
            eq(organizationMemberships.organizationId, invite.organizationId),
            eq(organizationMemberships.userId, targetUserId),
          ),
        )
        .limit(1);

      if (existingMembership[0]) {
        throw new DuplicateResourceError(
          "Usuário já é membro desta organização.",
        );
      }

      const membershipId = generateUuidV7();
      await tx.db.insert(organizationMemberships).values({
        id: membershipId,
        organizationId: invite.organizationId,
        userId: targetUserId,
        role: invite.role,
        status: "ACTIVE",
        invitedByUserId: invite.invitedByUserId,
        joinedAt: now,
      });

      const permissionRows: Array<{
        id: string;
        organizationId: string;
        membershipId: string;
        contextId: string;
        permissionCode: string;
      }> = [];

      for (const grant of invite.contextGrants ?? []) {
        for (const perm of grant.permissions) {
          permissionRows.push({
            id: generateUuidV7(),
            organizationId: invite.organizationId,
            membershipId,
            contextId: grant.contextId,
            permissionCode: perm,
          });
        }
      }

      if (permissionRows.length > 0) {
        await tx.db.insert(membershipContextPermissions).values(permissionRows);
      }

      await tx.db
        .update(organizationInvitations)
        .set({ status: "ACCEPTED", acceptedAt: now })
        .where(eq(organizationInvitations.id, invite.id));

      await this.audit.log(
        {
          organizationId: invite.organizationId,
          userId: targetUserId,
          db: tx.db,
        } as TenantTransaction,
        {
          action: "INVITATION_ACCEPTED",
          entityType: "organization_membership",
          entityId: membershipId,
          afterState: {
            role: invite.role,
            contextGrants: invite.contextGrants,
          },
        },
      );

      return {
        organizationId: invite.organizationId,
        membershipId,
        userId: targetUserId,
        recoveryCodes,
      };
    });
  }

  async updateMemberPermissions(
    organizationId: string,
    userId: string,
    membershipId: string,
    input: UpdateMemberPermissionsRequest,
  ): Promise<void> {
    const now = this.clock.now();
    await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireOrgPermission(tx, "org:manage_users");

      const rows = await tx.db
        .select()
        .from(organizationMemberships)
        .where(
          and(
            eq(organizationMemberships.id, membershipId),
            eq(organizationMemberships.organizationId, tx.organizationId),
          ),
        )
        .limit(1);

      const member = rows[0];
      if (!member) {
        throw new ResourceNotFoundError(
          "Membro não encontrado nesta organização.",
        );
      }
      if (member.role === "OWNER") {
        throw new DomainInvariantError(
          "O papel do proprietário (OWNER) não pode ser rebaixado.",
          "OWNER_ROLE_IMMUTABLE",
        );
      }

      await tx.db
        .update(organizationMemberships)
        .set({ role: input.role, updatedAt: now })
        .where(eq(organizationMemberships.id, membershipId));

      await tx.db
        .delete(membershipContextPermissions)
        .where(
          and(
            eq(membershipContextPermissions.organizationId, tx.organizationId),
            eq(membershipContextPermissions.membershipId, membershipId),
          ),
        );

      const newGrants: Array<{
        id: string;
        organizationId: string;
        membershipId: string;
        contextId: string;
        permissionCode: string;
      }> = [];

      for (const grant of input.contextGrants) {
        for (const perm of grant.permissions) {
          newGrants.push({
            id: generateUuidV7(),
            organizationId: tx.organizationId,
            membershipId,
            contextId: grant.contextId,
            permissionCode: perm,
          });
        }
      }

      if (newGrants.length > 0) {
        await tx.db.insert(membershipContextPermissions).values(newGrants);
      }

      await this.audit.log(tx, {
        action: "MEMBER_PERMISSIONS_UPDATED",
        entityType: "organization_membership",
        entityId: membershipId,
        beforeState: { role: member.role },
        afterState: { role: input.role, contextGrants: input.contextGrants },
      });
    });
  }

  async updateMemberStatus(
    organizationId: string,
    userId: string,
    membershipId: string,
    input: UpdateMemberStatusRequest,
  ): Promise<void> {
    const now = this.clock.now();
    await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireOrgPermission(tx, "org:manage_users");

      const rows = await tx.db
        .select()
        .from(organizationMemberships)
        .where(
          and(
            eq(organizationMemberships.id, membershipId),
            eq(organizationMemberships.organizationId, tx.organizationId),
          ),
        )
        .limit(1);

      const member = rows[0];
      if (!member) {
        throw new ResourceNotFoundError(
          "Membro não encontrado nesta organização.",
        );
      }
      if (member.role === "OWNER") {
        throw new DomainInvariantError(
          "O status do proprietário (OWNER) não pode ser alterado por esta operação.",
          "OWNER_ROLE_IMMUTABLE",
        );
      }

      await tx.db
        .update(organizationMemberships)
        .set({ status: input.status, updatedAt: now })
        .where(eq(organizationMemberships.id, membershipId));

      if (input.status !== "ACTIVE") {
        await tx.db
          .update(refreshTokens)
          .set({ revokedAt: now })
          .where(
            and(
              eq(refreshTokens.userId, member.userId),
              eq(refreshTokens.activeOrganizationId, tx.organizationId),
              isNull(refreshTokens.revokedAt),
            ),
          );
      }

      await this.audit.log(tx, {
        action: "MEMBER_STATUS_UPDATED",
        entityType: "organization_membership",
        entityId: membershipId,
        beforeState: { status: member.status },
        afterState: { status: input.status },
      });
    });
  }
}

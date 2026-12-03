import type {
  AuthMeResponse,
  AuthSessionResponse,
  ChangePasswordRequest,
  FirstAccessChallengeResponse,
  FirstAccessCompleteResponse,
  LoginRequest,
  OrganizationMembershipSummaryDto,
  PermissionCode,
  RecoveryCodesBatchDto,
  RecoveryCodesStatusDto,
  RedeemRecoveryCodeRequest,
  RefreshResponse,
  RegisterRequest,
  RegisterResponse,
  Role,
  UserSummaryDto,
} from "@finance/contracts";
import { CurrencyRegistry } from "@finance/money";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { AuthorizationService } from "../../../shared/application/authorization.ts";
import type {
  TenantTransaction,
  UnitOfWork,
} from "../../../shared/application/unit-of-work.ts";
import { type ClockPort, SystemClock } from "../../../shared/domain/clock.ts";
import { generateUuidV7 } from "../../../shared/domain/entity-id.ts";
import {
  AuthenticationError,
  DomainInvariantError,
  DuplicateResourceError,
  ForbiddenError,
} from "../../../shared/domain/errors.ts";
import { normalizeInetForDb } from "../../../shared/http/client-ip.ts";
import type { AuditService } from "../../audit/application/audit-service.ts";
import { seedDefaultCategoriesInTx } from "../../organization/application/seed-default-categories.ts";
import { financialContexts } from "../../organization/infrastructure/schema.ts";
import type { JwtTokenService } from "../infrastructure/jwt-service.ts";
import type { PasswordHasher } from "../infrastructure/password-hasher.ts";
import {
  hashRecoveryCode,
  issueRecoveryCodesBatchInTx,
  normalizeRecoveryCode,
} from "../infrastructure/recovery-code-utils.ts";
import {
  generateOpaqueToken,
  hashOpaqueToken,
  REFRESH_TOKEN_TTL_DAYS,
} from "../infrastructure/refresh-token-utils.ts";
import {
  membershipContextPermissions,
  organizationMemberships,
  organizations,
  passwordResetTokens,
  refreshTokens,
  userRecoveryCodes,
  users,
} from "../infrastructure/schema.ts";

function slugifyOrganization(name: string): string {
  const base = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const suffix = crypto.randomUUID().slice(0, 6);
  return `${base || "org"}-${suffix}`;
}

function toUserSummary(row: typeof users.$inferSelect): UserSummaryDto {
  return {
    id: row.id,
    email: row.email,
    fullName: row.fullName,
    preferredLocale: row.preferredLocale,
    preferredTimezone: row.preferredTimezone,
    status: row.status as UserSummaryDto["status"],
    mustChangePassword: Boolean(row.mustChangePassword),
    emailVerifiedAt: row.emailVerifiedAt
      ? row.emailVerifiedAt.toISOString()
      : null,
  };
}

function toOrgSummary(
  org: typeof organizations.$inferSelect,
  role: Role,
): OrganizationMembershipSummaryDto {
  return {
    id: org.id,
    name: org.name,
    slug: org.slug,
    baseCurrencyCode: org.baseCurrencyCode.trim(),
    defaultTimezone: org.defaultTimezone,
    committedHorizonMode: org
      .committedHorizonMode as OrganizationMembershipSummaryDto[
        "committedHorizonMode"
      ],
    status: org.status as OrganizationMembershipSummaryDto["status"],
    role,
  };
}

export interface AuthResultWithRefresh<T> {
  readonly response: T;
  readonly refreshToken?: string;
}

export class AuthService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly authz: AuthorizationService,
    private readonly audit: AuditService,
    private readonly hasher: PasswordHasher,
    private readonly jwtService: JwtTokenService,
    private readonly clock: ClockPort = new SystemClock(),
  ) {}

  async register(
    input: RegisterRequest,
    clientMeta?: { userAgent?: string; ipAddress?: string | null },
  ): Promise<AuthResultWithRefresh<RegisterResponse>> {
    const baseCurrency = CurrencyRegistry.get(input.baseCurrencyCode).code;
    const passwordHash = await this.hasher.hash(input.password);
    const rawRefreshToken = generateOpaqueToken();
    const refreshHash = await hashOpaqueToken(rawRefreshToken);

    const userId = generateUuidV7();
    const orgId = generateUuidV7();
    const membershipId = generateUuidV7();
    const contextId = generateUuidV7();
    const familyId = generateUuidV7();
    const refreshId = generateUuidV7();
    const now = this.clock.now();
    const expiresAt = new Date(
      now.getTime() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    );
    const safeIp = normalizeInetForDb(clientMeta?.ipAddress);

    const result = await this.uow.withGlobal(async (tx) => {
      const existing = await tx.db
        .select({ id: users.id })
        .from(users)
        .where(sql`lower(${users.email}) = ${input.email}`)
        .limit(1);

      if (existing[0]) {
        throw new DuplicateResourceError(
          "Já existe uma conta cadastrada com este e-mail.",
        );
      }

      const [createdUser] = await tx.db
        .insert(users)
        .values({
          id: userId,
          email: input.email,
          passwordHash,
          fullName: input.fullName,
          preferredLocale: "pt-BR",
          preferredTimezone: input.timezone,
          status: "ACTIVE",
          mustChangePassword: false,
        })
        .returning();

      // Bind tenant RLS session context inside this transaction before tenant-scoped inserts
      await tx.db.execute(
        sql`SELECT set_config('app.current_organization_id', ${orgId}, true), set_config('app.current_user_id', ${userId}, true)`,
      );

      const [createdOrg] = await tx.db
        .insert(organizations)
        .values({
          id: orgId,
          name: input.organizationName,
          slug: slugifyOrganization(input.organizationName),
          baseCurrencyCode: baseCurrency,
          defaultTimezone: input.timezone,
          ownerUserId: userId,
          committedHorizonMode: "END_OF_MONTH",
          status: "ACTIVE",
        })
        .returning();

      await tx.db.insert(organizationMemberships).values({
        id: membershipId,
        organizationId: orgId,
        userId,
        role: "OWNER",
        status: "ACTIVE",
      });

      await tx.db.insert(financialContexts).values({
        id: contextId,
        organizationId: orgId,
        name: input.initialContextName,
        contextType: "PERSONAL",
        description: "Contexto financeiro inicial",
        defaultCurrencyCode: baseCurrency,
        timezone: input.timezone,
        status: "ACTIVE",
      });

      const tenantTx = {
        organizationId: orgId,
        userId,
        db: tx.db,
      } as TenantTransaction;

      await seedDefaultCategoriesInTx(tenantTx, contextId);

      const recoveryBatch = await issueRecoveryCodesBatchInTx(
        tx.db,
        userId,
        now,
      );

      await tx.db.insert(refreshTokens).values({
        id: refreshId,
        userId,
        familyId,
        activeOrganizationId: orgId,
        tokenHash: refreshHash,
        userAgent: clientMeta?.userAgent ?? null,
        ipAddress: safeIp,
        expiresAt,
      });

      await this.audit.log(tenantTx, {
        contextId,
        action: "ORGANIZATION_REGISTERED",
        entityType: "organization",
        entityId: orgId,
        afterState: {
          organizationName: input.organizationName,
          baseCurrencyCode: baseCurrency,
          initialContextName: input.initialContextName,
        },
      });

      const orgSummary = toOrgSummary(createdOrg, "OWNER");
      return {
        user: toUserSummary(createdUser),
        activeOrganization: orgSummary,
        organizations: [orgSummary],
        recoveryCodes: recoveryBatch.recoveryCodes,
      };
    });

    const jwt = await this.jwtService.signAccessToken(userId, orgId);
    return {
      refreshToken: rawRefreshToken,
      response: {
        accessToken: jwt.token,
        expiresIn: jwt.expiresIn,
        user: result.user,
        activeOrganization: result.activeOrganization,
        organizations: result.organizations,
        recoveryCodes: result.recoveryCodes,
      },
    };
  }

  async login(
    input: LoginRequest,
    clientMeta?: { userAgent?: string; ipAddress?: string | null },
  ): Promise<
    AuthResultWithRefresh<AuthSessionResponse | FirstAccessChallengeResponse>
  > {
    const rawRefreshToken = generateOpaqueToken();
    const refreshHash = await hashOpaqueToken(rawRefreshToken);
    const now = this.clock.now();
    const safeIp = normalizeInetForDb(clientMeta?.ipAddress);

    const loginData = await this.uow.withGlobal(async (tx) => {
      const userRows = await tx.db
        .select()
        .from(users)
        .where(sql`lower(${users.email}) = ${input.email}`)
        .limit(1);

      const user = userRows[0];
      if (!user) {
        throw new AuthenticationError("E-mail ou senha inválidos.");
      }

      const validPassword = await this.hasher.verify(
        input.password,
        user.passwordHash,
      );
      if (!validPassword) {
        await this.audit.recordSecurityEvent({
          actorUserId: user.id,
          action: "LOGIN_FAILED",
          entityType: "user",
          entityId: user.id,
        });
        throw new AuthenticationError("E-mail ou senha inválidos.");
      }

      if (user.status !== "ACTIVE") {
        throw new ForbiddenError(
          "Sua conta está desativada. Entre em contato com o suporte.",
        );
      }

      if (
        user.mustChangePassword &&
        user.temporaryPasswordExpiresAt &&
        user.temporaryPasswordExpiresAt.getTime() <= now.getTime()
      ) {
        throw new AuthenticationError(
          "Sua senha temporária expirou. Peça um novo acesso ao administrador da organização.",
        );
      }

      await tx.db.execute(
        sql`SELECT set_config('app.current_user_id', ${user.id}, true)`,
      );

      const membershipRows = await tx.db
        .select({
          membership: organizationMemberships,
          org: organizations,
        })
        .from(organizationMemberships)
        .innerJoin(
          organizations,
          eq(organizations.id, organizationMemberships.organizationId),
        )
        .where(
          and(
            eq(organizationMemberships.userId, user.id),
            eq(organizationMemberships.status, "ACTIVE"),
            eq(organizations.status, "ACTIVE"),
          ),
        );

      if (membershipRows.length === 0) {
        throw new ForbiddenError(
          "Você não possui vínculo ativo em nenhuma organização.",
        );
      }

      const orgList = membershipRows.map((m) =>
        toOrgSummary(m.org, m.membership.role as Role)
      );

      let activeOrg = orgList[0];
      if (input.preferredOrganizationId) {
        const preferred = orgList.find((o) =>
          o.id === input.preferredOrganizationId
        );
        if (!preferred) {
          throw new ForbiddenError(
            "Você não possui vínculo ativo na organização solicitada.",
          );
        }
        activeOrg = preferred;
      }

      if (user.mustChangePassword) {
        return {
          requiresPasswordChange: true as const,
          user: toUserSummary(user),
          activeOrganization: activeOrg,
        };
      }

      const familyId = generateUuidV7();
      const refreshId = generateUuidV7();
      const expiresAt = new Date(
        now.getTime() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
      );

      await tx.db.insert(refreshTokens).values({
        id: refreshId,
        userId: user.id,
        familyId,
        activeOrganizationId: activeOrg.id,
        tokenHash: refreshHash,
        userAgent: clientMeta?.userAgent ?? null,
        ipAddress: safeIp,
        expiresAt,
      });

      await tx.db.execute(
        sql`SELECT set_config('app.current_organization_id', ${activeOrg.id}, true), set_config('app.current_user_id', ${user.id}, true)`,
      );
      await this.audit.log(
        {
          organizationId: activeOrg.id,
          userId: user.id,
          db: tx.db,
        } as TenantTransaction,
        {
          action: "USER_LOGGED_IN",
          entityType: "user",
          entityId: user.id,
        },
      );

      return {
        requiresPasswordChange: false as const,
        user: toUserSummary(user),
        activeOrganization: activeOrg,
        organizations: orgList,
      };
    });

    if (loginData.requiresPasswordChange) {
      const challenge = await this.jwtService.signFirstAccessChallengeToken(
        loginData.user.id,
        loginData.activeOrganization.id,
      );
      return {
        response: {
          requiresPasswordChange: true,
          challengeToken: challenge.token,
          expiresIn: challenge.expiresIn,
          user: loginData.user,
        },
      };
    }

    const jwt = await this.jwtService.signAccessToken(
      loginData.user.id,
      loginData.activeOrganization.id,
    );

    return {
      refreshToken: rawRefreshToken,
      response: {
        accessToken: jwt.token,
        expiresIn: jwt.expiresIn,
        user: loginData.user,
        activeOrganization: loginData.activeOrganization,
        organizations: loginData.organizations,
      },
    };
  }

  async completeFirstAccessPasswordChange(
    challengeToken: string,
    newPassword: string,
    clientMeta?: { userAgent?: string; ipAddress?: string | null },
  ): Promise<AuthResultWithRefresh<FirstAccessCompleteResponse>> {
    const challenge = await this.jwtService.verifyFirstAccessChallengeToken(
      challengeToken,
    );
    const newHash = await this.hasher.hash(newPassword);
    const rawRefreshToken = generateOpaqueToken();
    const refreshHash = await hashOpaqueToken(rawRefreshToken);
    const now = this.clock.now();
    const safeIp = normalizeInetForDb(clientMeta?.ipAddress);

    const data = await this.uow.withGlobal(async (tx) => {
      await tx.db.execute(
        sql`SELECT set_config('app.current_user_id', ${challenge.userId}, true)`,
      );

      const userRows = await tx.db
        .select()
        .from(users)
        .where(eq(users.id, challenge.userId))
        .for("update")
        .limit(1);

      const user = userRows[0];
      if (!user || user.status !== "ACTIVE") {
        throw new AuthenticationError("Usuário inválido ou desativado.");
      }

      if (!user.mustChangePassword) {
        throw new DomainInvariantError(
          "A senha definitiva deste usuário já foi configurada.",
        );
      }

      if (
        user.temporaryPasswordExpiresAt &&
        user.temporaryPasswordExpiresAt.getTime() <= now.getTime()
      ) {
        throw new AuthenticationError(
          "Sua senha temporária expirou. Peça um novo acesso ao administrador da organização.",
        );
      }

      const sameAsTemp = await this.hasher.verify(
        newPassword,
        user.passwordHash,
      );
      if (sameAsTemp) {
        throw new DomainInvariantError(
          "A nova senha não pode ser igual à senha temporária.",
        );
      }

      const [updatedUser] = await tx.db
        .update(users)
        .set({
          passwordHash: newHash,
          mustChangePassword: false,
          temporaryPasswordExpiresAt: null,
          updatedAt: now,
        })
        .where(eq(users.id, user.id))
        .returning();

      await tx.db
        .update(refreshTokens)
        .set({ revokedAt: now })
        .where(
          and(
            eq(refreshTokens.userId, user.id),
            isNull(refreshTokens.revokedAt),
          ),
        );

      const recoveryBatch = await issueRecoveryCodesBatchInTx(
        tx.db,
        user.id,
        now,
      );

      const membershipRows = await tx.db
        .select({
          membership: organizationMemberships,
          org: organizations,
        })
        .from(organizationMemberships)
        .innerJoin(
          organizations,
          eq(organizations.id, organizationMemberships.organizationId),
        )
        .where(
          and(
            eq(organizationMemberships.userId, user.id),
            eq(organizationMemberships.status, "ACTIVE"),
            eq(organizations.status, "ACTIVE"),
          ),
        );

      if (membershipRows.length === 0) {
        throw new ForbiddenError(
          "Você não possui vínculo ativo em nenhuma organização.",
        );
      }

      const orgList = membershipRows.map((m) =>
        toOrgSummary(m.org, m.membership.role as Role)
      );
      const activeOrg = orgList.find((o) =>
        o.id === challenge.organizationId
      ) ??
        orgList[0];

      const familyId = generateUuidV7();
      const refreshId = generateUuidV7();
      const expiresAt = new Date(
        now.getTime() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
      );

      await tx.db.insert(refreshTokens).values({
        id: refreshId,
        userId: user.id,
        familyId,
        activeOrganizationId: activeOrg.id,
        tokenHash: refreshHash,
        userAgent: clientMeta?.userAgent ?? null,
        ipAddress: safeIp,
        expiresAt,
      });

      await tx.db.execute(
        sql`SELECT set_config('app.current_organization_id', ${activeOrg.id}, true), set_config('app.current_user_id', ${user.id}, true)`,
      );

      await this.audit.log(
        {
          organizationId: activeOrg.id,
          userId: user.id,
          db: tx.db,
        } as TenantTransaction,
        {
          action: "FIRST_ACCESS_PASSWORD_COMPLETED",
          entityType: "user",
          entityId: user.id,
        },
      );

      return {
        user: toUserSummary(updatedUser),
        activeOrganization: activeOrg,
        organizations: orgList,
        recoveryCodes: recoveryBatch.recoveryCodes,
      };
    });

    const jwt = await this.jwtService.signAccessToken(
      data.user.id,
      data.activeOrganization.id,
    );

    return {
      refreshToken: rawRefreshToken,
      response: {
        accessToken: jwt.token,
        expiresIn: jwt.expiresIn,
        user: data.user,
        activeOrganization: data.activeOrganization,
        organizations: data.organizations,
        recoveryCodes: data.recoveryCodes,
      },
    };
  }

  async refresh(
    rawRefreshToken: string | undefined,
    clientMeta?: { userAgent?: string; ipAddress?: string | null },
  ): Promise<AuthResultWithRefresh<RefreshResponse>> {
    if (!rawRefreshToken) {
      throw new AuthenticationError("Refresh token ausente.");
    }

    const tokenHash = await hashOpaqueToken(rawRefreshToken);
    const nextRawToken = generateOpaqueToken();
    const nextHash = await hashOpaqueToken(nextRawToken);
    const now = this.clock.now();
    const safeIp = normalizeInetForDb(clientMeta?.ipAddress);

    const data = await this.uow.withGlobal(async (tx) => {
      // Pessimistic row lock prevents parallel refresh race conditions (ALTO-02, RF-076.1)
      const rows = await tx.db
        .select()
        .from(refreshTokens)
        .where(eq(refreshTokens.tokenHash, tokenHash))
        .for("update")
        .limit(1);

      const current = rows[0];
      if (!current) {
        throw new AuthenticationError("Sessão inválida ou expirada.");
      }

      // Reuse detection (ADR-005): revoke entire token family and commit before throwing
      if (current.revokedAt !== null || current.replacedById !== null) {
        await tx.db
          .update(refreshTokens)
          .set({ revokedAt: now })
          .where(
            and(
              eq(refreshTokens.familyId, current.familyId),
              isNull(refreshTokens.revokedAt),
            ),
          );

        await tx.db.execute(
          sql`SELECT record_security_audit_log(${generateUuidV7()}::uuid, ${
            current.activeOrganizationId ?? null
          }::uuid, NULL, ${current.userId}::uuid, 'REFRESH_TOKEN_REUSE_DETECTED', 'refresh_token', ${current.id}, ${
            JSON.stringify({ familyId: current.familyId })
          }::jsonb)`,
        );
        return { reuseDetected: true as const };
      }

      if (current.expiresAt.getTime() <= now.getTime()) {
        throw new AuthenticationError(
          "Sua sessão expirou. Faça login novamente.",
        );
      }

      const userRows = await tx.db
        .select()
        .from(users)
        .where(eq(users.id, current.userId))
        .limit(1);
      const user = userRows[0];
      if (!user || user.status !== "ACTIVE" || user.mustChangePassword) {
        throw new AuthenticationError("Usuário inválido ou desativado.");
      }

      await tx.db.execute(
        sql`SELECT set_config('app.current_user_id', ${user.id}, true)`,
      );

      const membershipRows = await tx.db
        .select({
          membership: organizationMemberships,
          org: organizations,
        })
        .from(organizationMemberships)
        .innerJoin(
          organizations,
          eq(organizations.id, organizationMemberships.organizationId),
        )
        .where(
          and(
            eq(organizationMemberships.userId, user.id),
            eq(organizationMemberships.status, "ACTIVE"),
            eq(organizations.status, "ACTIVE"),
          ),
        );

      if (membershipRows.length === 0) {
        throw new ForbiddenError(
          "Nenhum vínculo organizacional ativo encontrado.",
        );
      }

      const targetMatch = current.activeOrganizationId
        ? membershipRows.find((m) => m.org.id === current.activeOrganizationId)
        : undefined;
      const chosen = targetMatch ?? membershipRows[0];

      const nextId = generateUuidV7();
      const expiresAt = new Date(
        now.getTime() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
      );

      await tx.db.insert(refreshTokens).values({
        id: nextId,
        userId: user.id,
        familyId: current.familyId,
        activeOrganizationId: chosen.org.id,
        tokenHash: nextHash,
        userAgent: clientMeta?.userAgent ?? null,
        ipAddress: safeIp,
        expiresAt,
      });

      await tx.db
        .update(refreshTokens)
        .set({
          revokedAt: now,
          replacedById: nextId,
        })
        .where(eq(refreshTokens.id, current.id));

      return {
        reuseDetected: false as const,
        userId: user.id,
        activeOrganization: toOrgSummary(
          chosen.org,
          chosen.membership.role as Role,
        ),
      };
    });

    if (data.reuseDetected) {
      throw new AuthenticationError(
        "Sessão invalidada por detecção de reutilização de token. Faça login novamente.",
      );
    }

    const jwt = await this.jwtService.signAccessToken(
      data.userId,
      data.activeOrganization.id,
    );
    return {
      refreshToken: nextRawToken,
      response: {
        accessToken: jwt.token,
        expiresIn: jwt.expiresIn,
        activeOrganization: data.activeOrganization,
      },
    };
  }

  async logout(
    rawRefreshToken: string | undefined,
    userId: string | undefined,
    allSessions: boolean,
  ): Promise<void> {
    const now = this.clock.now();
    await this.uow.withGlobal(async (tx) => {
      const tokenHash = rawRefreshToken
        ? await hashOpaqueToken(rawRefreshToken)
        : null;

      let effectiveUserId = userId;
      let tokenFamilyId: string | undefined;

      if (tokenHash) {
        const rows = await tx.db
          .select({
            userId: refreshTokens.userId,
            familyId: refreshTokens.familyId,
          })
          .from(refreshTokens)
          .where(eq(refreshTokens.tokenHash, tokenHash))
          .limit(1);
        if (rows[0]) {
          effectiveUserId ??= rows[0].userId;
          tokenFamilyId = rows[0].familyId;
        }
      }

      if (allSessions && effectiveUserId) {
        await tx.db
          .update(refreshTokens)
          .set({ revokedAt: now })
          .where(
            and(
              eq(refreshTokens.userId, effectiveUserId),
              isNull(refreshTokens.revokedAt),
            ),
          );
        return;
      }

      if (tokenFamilyId) {
        await tx.db
          .update(refreshTokens)
          .set({ revokedAt: now })
          .where(
            and(
              eq(refreshTokens.familyId, tokenFamilyId),
              isNull(refreshTokens.revokedAt),
            ),
          );
      }
    });
  }

  async switchOrganization(
    currentUserId: string,
    currentOrgId: string,
    targetOrganizationId: string,
    rawRefreshToken?: string,
  ): Promise<RefreshResponse> {
    const refreshHash = rawRefreshToken
      ? await hashOpaqueToken(rawRefreshToken)
      : null;

    const switched = await this.uow.withAuthenticatedUser(
      currentUserId,
      async (tx) => {
        const rows = await tx.db
          .select({
            membership: organizationMemberships,
            org: organizations,
          })
          .from(organizationMemberships)
          .innerJoin(
            organizations,
            eq(organizations.id, organizationMemberships.organizationId),
          )
          .where(
            and(
              eq(organizationMemberships.userId, currentUserId),
              eq(organizationMemberships.organizationId, targetOrganizationId),
              eq(organizationMemberships.status, "ACTIVE"),
              eq(organizations.status, "ACTIVE"),
            ),
          )
          .limit(1);

        if (!rows[0]) {
          await this.audit.recordSecurityEvent({
            organizationId: currentOrgId,
            actorUserId: currentUserId,
            action: "CROSS_TENANT_ACCESS_ATTEMPT",
            entityType: "organization",
            entityId: targetOrganizationId,
            metadata: { attemptedOrganizationId: targetOrganizationId },
          });
          throw new ForbiddenError(
            "Você não possui acesso ativo à organização solicitada.",
          );
        }

        if (refreshHash) {
          await tx.db
            .update(refreshTokens)
            .set({ activeOrganizationId: targetOrganizationId })
            .where(
              and(
                eq(refreshTokens.tokenHash, refreshHash),
                eq(refreshTokens.userId, currentUserId),
              ),
            );
        }

        await tx.db.execute(
          sql`SELECT set_config('app.current_organization_id', ${targetOrganizationId}, true), set_config('app.current_user_id', ${currentUserId}, true)`,
        );

        await this.audit.log(
          {
            organizationId: targetOrganizationId,
            userId: currentUserId,
            db: tx.db,
          } as TenantTransaction,
          {
            action: "ORGANIZATION_SWITCHED",
            entityType: "organization",
            entityId: targetOrganizationId,
            metadata: { previousOrganizationId: currentOrgId },
          },
        );

        return toOrgSummary(rows[0].org, rows[0].membership.role as Role);
      },
    );

    const jwt = await this.jwtService.signAccessToken(
      currentUserId,
      targetOrganizationId,
    );
    return {
      accessToken: jwt.token,
      expiresIn: jwt.expiresIn,
      activeOrganization: switched,
    };
  }

  async changePassword(
    userId: string,
    organizationId: string,
    input: ChangePasswordRequest,
  ): Promise<void> {
    const newHash = await this.hasher.hash(input.newPassword);
    const now = this.clock.now();

    await this.uow.withTenant(organizationId, userId, async (tx) => {
      const userRows = await tx.db
        .select()
        .from(users)
        .where(eq(users.id, userId))
        .for("update")
        .limit(1);

      const user = userRows[0];
      if (!user) {
        throw new AuthenticationError("Usuário não encontrado.");
      }

      const valid = await this.hasher.verify(
        input.currentPassword,
        user.passwordHash,
      );
      if (!valid) {
        throw new AuthenticationError(
          "A senha atual informada está incorreta.",
        );
      }

      await tx.db
        .update(users)
        .set({
          passwordHash: newHash,
          mustChangePassword: false,
          temporaryPasswordExpiresAt: null,
          updatedAt: now,
        })
        .where(eq(users.id, userId));

      await tx.db
        .update(refreshTokens)
        .set({ revokedAt: now })
        .where(
          and(
            eq(refreshTokens.userId, userId),
            isNull(refreshTokens.revokedAt),
          ),
        );

      await this.audit.log(tx, {
        action: "PASSWORD_CHANGED",
        entityType: "user",
        entityId: userId,
      });
    });
  }

  async getRecoveryCodesStatus(
    userId: string,
  ): Promise<RecoveryCodesStatusDto> {
    return await this.uow.withAuthenticatedUser(userId, async (tx) => {
      const rows = await tx.db
        .select()
        .from(userRecoveryCodes)
        .where(
          and(
            eq(userRecoveryCodes.userId, userId),
            isNull(userRecoveryCodes.revokedAt),
          ),
        )
        .orderBy(desc(userRecoveryCodes.createdAt));

      const remainingCount = rows.filter((r) => r.usedAt === null).length;
      const lastGeneratedAt = rows[0]?.createdAt
        ? rows[0].createdAt.toISOString()
        : null;

      return {
        totalCount: rows.length,
        remainingCount,
        lastGeneratedAt,
      };
    });
  }

  async regenerateRecoveryCodes(
    organizationId: string,
    userId: string,
    currentPassword: string,
  ): Promise<RecoveryCodesBatchDto> {
    const now = this.clock.now();

    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const userRows = await tx.db
        .select()
        .from(users)
        .where(eq(users.id, userId))
        .for("update")
        .limit(1);

      const user = userRows[0];
      if (!user) {
        throw new AuthenticationError("Usuário não encontrado.");
      }

      const valid = await this.hasher.verify(
        currentPassword,
        user.passwordHash,
      );
      if (!valid) {
        throw new AuthenticationError(
          "A senha atual informada está incorreta.",
        );
      }

      const batch = await issueRecoveryCodesBatchInTx(tx.db, userId, now);

      await this.audit.log(tx, {
        action: "RECOVERY_CODES_REGENERATED",
        entityType: "user",
        entityId: userId,
        metadata: { batchId: batch.batchId, count: batch.recoveryCodes.length },
      });

      return {
        recoveryCodes: batch.recoveryCodes,
        generatedAt: batch.generatedAt.toISOString(),
      };
    });
  }

  async redeemRecoveryCode(input: RedeemRecoveryCodeRequest): Promise<void> {
    const normalizedInput = normalizeRecoveryCode(input.recoveryCode);
    if (!normalizedInput) {
      throw new AuthenticationError(
        "Código de recuperação inválido ou já utilizado.",
        "INVALID_RECOVERY_CODE",
      );
    }

    const newHash = await this.hasher.hash(input.newPassword);
    const now = this.clock.now();

    let failedUserId: string | null = null;
    try {
      await this.uow.withGlobal(async (tx) => {
        const userRows = await tx.db
          .select()
          .from(users)
          .where(sql`lower(${users.email}) = ${input.email}`)
          .for("update")
          .limit(1);

        const user = userRows[0];
        if (!user || user.status !== "ACTIVE") {
          throw new AuthenticationError(
            "E-mail ou código de recuperação inválido.",
            "INVALID_RECOVERY_CODE",
          );
        }

        await tx.db.execute(
          sql`SELECT set_config('app.current_user_id', ${user.id}, true)`,
        );

        const candidateHash = await hashRecoveryCode(user.id, normalizedInput);
        const codeRows = await tx.db
          .select()
          .from(userRecoveryCodes)
          .where(
            and(
              eq(userRecoveryCodes.userId, user.id),
              eq(userRecoveryCodes.codeHash, candidateHash),
              isNull(userRecoveryCodes.usedAt),
              isNull(userRecoveryCodes.revokedAt),
            ),
          )
          .for("update")
          .limit(1);

        const codeRow = codeRows[0];
        if (!codeRow) {
          failedUserId = user.id;
          throw new AuthenticationError(
            "Código de recuperação inválido ou já utilizado.",
            "INVALID_RECOVERY_CODE",
          );
        }

        await tx.db
          .update(userRecoveryCodes)
          .set({ usedAt: now })
          .where(eq(userRecoveryCodes.id, codeRow.id));

        await tx.db
          .update(users)
          .set({
            passwordHash: newHash,
            mustChangePassword: false,
            temporaryPasswordExpiresAt: null,
            updatedAt: now,
          })
          .where(eq(users.id, user.id));

        await tx.db
          .update(refreshTokens)
          .set({ revokedAt: now })
          .where(
            and(
              eq(refreshTokens.userId, user.id),
              isNull(refreshTokens.revokedAt),
            ),
          );

        await tx.db.execute(
          sql`SELECT record_security_audit_log(${generateUuidV7()}::uuid, NULL::uuid, NULL::uuid, ${user.id}::uuid, 'PASSWORD_RESET_BY_RECOVERY_CODE', 'user_recovery_code', ${codeRow.id}, ${
            JSON.stringify({ batchId: codeRow.batchId })
          }::jsonb)`,
        );
      });
    } catch (err) {
      // Gravado fora da transação (após rollback e liberação do lock FOR UPDATE em users)
      if (failedUserId) {
        await this.audit.recordSecurityEvent({
          actorUserId: failedUserId,
          action: "RECOVERY_CODE_REDEEM_FAILED",
          entityType: "user",
          entityId: failedUserId,
        });
      }
      throw err;
    }
  }

  async resetPassword(rawToken: string, newPassword: string): Promise<void> {
    const tokenHash = await hashOpaqueToken(rawToken);
    const newHash = await this.hasher.hash(newPassword);
    const now = this.clock.now();

    await this.uow.withGlobal(async (tx) => {
      const lookupRes = await tx.db.execute(
        sql`SELECT * FROM lookup_password_reset_by_token_hash(${tokenHash})`,
      );
      const lookup = (lookupRes as unknown as Array<{
        id: string;
        user_id: string;
        issued_organization_id: string | null;
        issue_source: string;
        expires_at: Date | string;
        used_at: Date | string | null;
      }>)[0];

      if (!lookup) {
        throw new DomainInvariantError(
          "Link de redefinição inválido ou expirado.",
        );
      }

      await tx.db.execute(
        sql`SELECT set_config('app.current_user_id', ${lookup.user_id}, true)`,
      );

      // Pessimistic locks on both reset token and user row prevent concurrent consumption (ALTO-02)
      const tokenRows = await tx.db
        .select()
        .from(passwordResetTokens)
        .where(eq(passwordResetTokens.id, lookup.id))
        .for("update")
        .limit(1);

      const resetRecord = tokenRows[0];
      if (
        !resetRecord ||
        resetRecord.usedAt !== null ||
        resetRecord.expiresAt.getTime() <= now.getTime()
      ) {
        throw new DomainInvariantError(
          "Link de redefinição inválido ou expirado.",
        );
      }

      const userRows = await tx.db
        .select()
        .from(users)
        .where(eq(users.id, resetRecord.userId))
        .for("update")
        .limit(1);
      const user = userRows[0];
      if (!user || user.status !== "ACTIVE") {
        throw new DomainInvariantError(
          "Usuário inválido ou desativado.",
        );
      }

      await tx.db
        .update(users)
        .set({
          passwordHash: newHash,
          mustChangePassword: false,
          temporaryPasswordExpiresAt: null,
          updatedAt: now,
        })
        .where(eq(users.id, resetRecord.userId));

      await tx.db
        .update(passwordResetTokens)
        .set({ usedAt: now })
        .where(
          and(
            eq(passwordResetTokens.userId, resetRecord.userId),
            isNull(passwordResetTokens.usedAt),
          ),
        );

      await tx.db
        .update(refreshTokens)
        .set({ revokedAt: now })
        .where(
          and(
            eq(refreshTokens.userId, resetRecord.userId),
            isNull(refreshTokens.revokedAt),
          ),
        );

      await tx.db.execute(
        sql`SELECT record_security_audit_log(${generateUuidV7()}::uuid, ${
          resetRecord.issuedOrganizationId ?? null
        }::uuid, NULL::uuid, ${resetRecord.userId}::uuid, 'PASSWORD_RESET_COMPLETED', 'password_reset_token', ${resetRecord.id}, ${
          JSON.stringify({ issueSource: resetRecord.issueSource })
        }::jsonb)`,
      );
    });
  }

  async getMe(organizationId: string, userId: string): Promise<AuthMeResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const sec = await this.authz.loadSecurityContext(tx);

      const userRows = await tx.db
        .select()
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      const user = userRows[0];
      if (!user) {
        throw new AuthenticationError("Usuário não encontrado.");
      }

      const memberships = await tx.db
        .select({
          membership: organizationMemberships,
          org: organizations,
        })
        .from(organizationMemberships)
        .innerJoin(
          organizations,
          eq(organizations.id, organizationMemberships.organizationId),
        )
        .where(
          and(
            eq(organizationMemberships.userId, userId),
            eq(organizationMemberships.status, "ACTIVE"),
            eq(organizations.status, "ACTIVE"),
          ),
        );

      const orgList = memberships.map((m) =>
        toOrgSummary(m.org, m.membership.role as Role)
      );
      const activeOrg = orgList.find((o) => o.id === organizationId) ??
        orgList[0];

      const contextPermissions: Record<string, PermissionCode[]> = {};
      if (sec.role === "OWNER") {
        const contexts = await tx.db
          .select({ id: financialContexts.id })
          .from(financialContexts)
          .where(eq(financialContexts.organizationId, organizationId));
        const { ROLE_PERMISSION_TEMPLATES } = await import(
          "@finance/contracts"
        );
        for (const ctx of contexts) {
          contextPermissions[ctx.id] = [...ROLE_PERMISSION_TEMPLATES.OWNER];
        }
      } else {
        const grants = await tx.db
          .select({
            contextId: membershipContextPermissions.contextId,
            permissionCode: membershipContextPermissions.permissionCode,
          })
          .from(membershipContextPermissions)
          .where(
            and(
              eq(membershipContextPermissions.organizationId, organizationId),
              eq(membershipContextPermissions.membershipId, sec.membershipId),
            ),
          );

        for (const g of grants) {
          if (!contextPermissions[g.contextId]) {
            contextPermissions[g.contextId] = [];
          }
          contextPermissions[g.contextId].push(
            g.permissionCode as PermissionCode,
          );
        }
      }

      return {
        user: toUserSummary(user),
        activeOrganization: activeOrg,
        organizations: orgList,
        contextPermissions,
      };
    });
  }
}

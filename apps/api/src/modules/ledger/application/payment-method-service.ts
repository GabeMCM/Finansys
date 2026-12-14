import type {
  AccountPaymentMethodDto,
  AccountType,
  ApplyPaymentMethodPresetsResponse,
  CreatePaymentMethodRequest,
  DeletePaymentMethodResponse,
  UpdatePaymentMethodRequest,
} from "@finance/contracts";
import { and, asc, eq, sql } from "drizzle-orm";
import type { AuthorizationService } from "../../../shared/application/authorization.ts";
import type {
  TenantTransaction,
  UnitOfWork,
} from "../../../shared/application/unit-of-work.ts";
import { generateUuidV7 } from "../../../shared/domain/entity-id.ts";
import {
  DomainInvariantError,
  ResourceNotFoundError,
} from "../../../shared/domain/errors.ts";
import type { AuditService } from "../../audit/application/audit-service.ts";
import {
  accountPaymentMethods,
  financialAccounts,
} from "../infrastructure/schema.ts";
import {
  clearDefaultPaymentMethodOnAccountInTx,
  loadPaymentMethodUsageCountsInTx,
  seedDefaultPaymentMethodsForAccountInTx,
} from "./payment-method-helper.ts";

function toPaymentMethodDto(
  row: typeof accountPaymentMethods.$inferSelect,
  usageCount = 0,
): AccountPaymentMethodDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    contextId: row.contextId,
    accountId: row.accountId,
    code: row.code,
    name: row.name,
    methodKind: row.methodKind as AccountPaymentMethodDto["methodKind"],
    isDefault: row.isDefault,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    usageCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function normalizeCodeFromName(
  name: string,
  methodKind: string,
  explicitCode?: string,
): string {
  const base = (explicitCode?.trim() || name.trim() || methodKind)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
  return base || methodKind;
}

export class PaymentMethodService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly authz: AuthorizationService,
    private readonly audit: AuditService,
  ) {}

  async listByAccount(
    organizationId: string,
    userId: string,
    accountId: string,
    includeInactive = false,
  ): Promise<AccountPaymentMethodDto[]> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const account = await this.findAccountOrAuditAnomaly(tx, accountId);
      await this.authz.requireContextPermission(
        tx,
        account.contextId,
        "account:read",
      );

      const conditions = [
        eq(accountPaymentMethods.organizationId, tx.organizationId),
        eq(accountPaymentMethods.accountId, accountId),
      ];
      if (!includeInactive) {
        conditions.push(eq(accountPaymentMethods.isActive, true));
      }

      const rows = await tx.db
        .select()
        .from(accountPaymentMethods)
        .where(and(...conditions))
        .orderBy(
          asc(accountPaymentMethods.sortOrder),
          asc(accountPaymentMethods.name),
        );

      const counts = await loadPaymentMethodUsageCountsInTx(
        tx,
        rows.map((r) => r.id),
      );
      return rows.map((r) => toPaymentMethodDto(r, counts.get(r.id) ?? 0));
    });
  }

  async create(
    organizationId: string,
    userId: string,
    accountId: string,
    input: CreatePaymentMethodRequest,
  ): Promise<AccountPaymentMethodDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const account = await this.findAccountOrAuditAnomaly(tx, accountId, true);
      await this.authz.requireContextPermission(
        tx,
        account.contextId,
        "account:write",
      );

      if (account.status !== "ACTIVE") {
        throw new DomainInvariantError(
          "Não é possível adicionar forma de pagamento em uma conta arquivada.",
          "ACCOUNT_ARCHIVED",
        );
      }

      const existing = await tx.db
        .select()
        .from(accountPaymentMethods)
        .where(
          and(
            eq(accountPaymentMethods.organizationId, tx.organizationId),
            eq(accountPaymentMethods.accountId, accountId),
          ),
        );

      const normalizedName = input.name.trim().toLowerCase();
      if (
        existing.some((e) => e.name.trim().toLowerCase() === normalizedName)
      ) {
        throw new DomainInvariantError(
          `Já existe uma forma de pagamento chamada "${input.name.trim()}" nesta conta.`,
          "CONFLICT",
        );
      }

      const baseCode = normalizeCodeFromName(
        input.name,
        input.methodKind,
        input.code,
      );
      const existingCodes = new Set(existing.map((e) => e.code.toUpperCase()));
      let code = baseCode;
      let suffix = 2;
      while (existingCodes.has(code)) {
        code = `${baseCode.slice(0, 26)}_${suffix}`;
        suffix += 1;
      }

      const shouldBeDefault = input.isDefault ||
        !existing.some((e) => e.isDefault && e.isActive);
      if (shouldBeDefault) {
        await clearDefaultPaymentMethodOnAccountInTx(tx, accountId);
      }

      const id = generateUuidV7();
      const [created] = await tx.db
        .insert(accountPaymentMethods)
        .values({
          id,
          organizationId: tx.organizationId,
          contextId: account.contextId,
          accountId,
          code,
          name: input.name.trim(),
          methodKind: input.methodKind,
          isDefault: shouldBeDefault,
          isActive: true,
          sortOrder: input.sortOrder ?? 100,
        })
        .returning();

      await this.audit.log(tx, {
        contextId: account.contextId,
        action: "PAYMENT_METHOD_CREATED",
        entityType: "account_payment_method",
        entityId: id,
        afterState: {
          accountId,
          name: created.name,
          methodKind: created.methodKind,
          isDefault: created.isDefault,
        },
      });

      return toPaymentMethodDto(created, 0);
    });
  }

  async applyPresets(
    organizationId: string,
    userId: string,
    accountId: string,
  ): Promise<ApplyPaymentMethodPresetsResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const account = await this.findAccountOrAuditAnomaly(tx, accountId, true);
      await this.authz.requireContextPermission(
        tx,
        account.contextId,
        "account:write",
      );

      const seeded = await seedDefaultPaymentMethodsForAccountInTx(tx, {
        contextId: account.contextId,
        accountId: account.id,
        accountType: account.accountType as AccountType,
      });

      const counts = await loadPaymentMethodUsageCountsInTx(
        tx,
        seeded.items.map((r) => r.id),
      );
      const sorted = [...seeded.items].sort((a, b) =>
        a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "pt-BR")
      );

      if (seeded.createdCount > 0) {
        await this.audit.log(tx, {
          contextId: account.contextId,
          action: "PAYMENT_METHOD_PRESETS_APPLIED",
          entityType: "financial_account",
          entityId: account.id,
          afterState: { createdCount: seeded.createdCount },
        });
      }

      return {
        createdCount: seeded.createdCount,
        items: sorted.map((r) => toPaymentMethodDto(r, counts.get(r.id) ?? 0)),
      };
    });
  }

  async update(
    organizationId: string,
    userId: string,
    paymentMethodId: string,
    input: UpdatePaymentMethodRequest,
  ): Promise<AccountPaymentMethodDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const existing = await this.findPaymentMethodOrAuditAnomaly(
        tx,
        paymentMethodId,
        true,
      );
      await this.authz.requireContextPermission(
        tx,
        existing.contextId,
        "account:write",
      );

      if (input.name !== undefined) {
        const normalized = input.name.trim().toLowerCase();
        const dupRows = await tx.db
          .select({ id: accountPaymentMethods.id })
          .from(accountPaymentMethods)
          .where(
            and(
              eq(accountPaymentMethods.organizationId, tx.organizationId),
              eq(accountPaymentMethods.accountId, existing.accountId),
              sql`lower(${accountPaymentMethods.name}) = ${normalized}`,
              sql`${accountPaymentMethods.id} <> ${paymentMethodId}`,
            ),
          )
          .limit(1);
        if (dupRows[0]) {
          throw new DomainInvariantError(
            `Já existe outra forma de pagamento chamada "${input.name.trim()}" nesta conta.`,
            "CONFLICT",
          );
        }
      }

      const nextIsActive = input.isActive !== undefined
        ? input.isActive
        : existing.isActive;
      let nextIsDefault = input.isDefault !== undefined
        ? input.isDefault
        : existing.isDefault;

      if (!nextIsActive) {
        if (input.isDefault === true) {
          throw new DomainInvariantError(
            "Não é possível definir uma forma de pagamento inativa como padrão.",
            "PAYMENT_METHOD_INACTIVE",
          );
        }
        nextIsDefault = false;
      }

      if (nextIsDefault) {
        await clearDefaultPaymentMethodOnAccountInTx(
          tx,
          existing.accountId,
          paymentMethodId,
        );
      }

      const [updated] = await tx.db
        .update(accountPaymentMethods)
        .set({
          name: input.name !== undefined ? input.name.trim() : existing.name,
          methodKind: input.methodKind ?? existing.methodKind,
          isActive: nextIsActive,
          isDefault: nextIsDefault,
          sortOrder: input.sortOrder ?? existing.sortOrder,
          updatedAt: new Date(),
        })
        .where(eq(accountPaymentMethods.id, paymentMethodId))
        .returning();

      await this.audit.log(tx, {
        contextId: existing.contextId,
        action: "PAYMENT_METHOD_UPDATED",
        entityType: "account_payment_method",
        entityId: paymentMethodId,
        beforeState: {
          name: existing.name,
          methodKind: existing.methodKind,
          isActive: existing.isActive,
          isDefault: existing.isDefault,
        },
        afterState: {
          name: updated.name,
          methodKind: updated.methodKind,
          isActive: updated.isActive,
          isDefault: updated.isDefault,
        },
      });

      const counts = await loadPaymentMethodUsageCountsInTx(tx, [
        paymentMethodId,
      ]);
      return toPaymentMethodDto(updated, counts.get(paymentMethodId) ?? 0);
    });
  }

  async delete(
    organizationId: string,
    userId: string,
    paymentMethodId: string,
  ): Promise<DeletePaymentMethodResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const existing = await this.findPaymentMethodOrAuditAnomaly(
        tx,
        paymentMethodId,
        true,
      );
      await this.authz.requireContextPermission(
        tx,
        existing.contextId,
        "account:write",
      );

      const counts = await loadPaymentMethodUsageCountsInTx(tx, [
        paymentMethodId,
      ]);
      const usageCount = counts.get(paymentMethodId) ?? 0;
      if (usageCount > 0) {
        throw new DomainInvariantError(
          `Não é possível excluir a forma de pagamento "${existing.name}" porque ela está vinculada a ${usageCount} registro(s) históricos ou previstos. Inative-a em vez de excluir.`,
          "PAYMENT_METHOD_IN_USE",
        );
      }

      await tx.db
        .delete(accountPaymentMethods)
        .where(eq(accountPaymentMethods.id, paymentMethodId));

      await this.audit.log(tx, {
        contextId: existing.contextId,
        action: "PAYMENT_METHOD_DELETED",
        entityType: "account_payment_method",
        entityId: paymentMethodId,
        beforeState: {
          accountId: existing.accountId,
          name: existing.name,
          methodKind: existing.methodKind,
        },
      });

      return { deletedPaymentMethodId: paymentMethodId };
    });
  }

  private async findAccountOrAuditAnomaly(
    tx: TenantTransaction,
    accountId: string,
    forUpdate = false,
  ) {
    const base = tx.db
      .select()
      .from(financialAccounts)
      .where(
        and(
          eq(financialAccounts.id, accountId),
          eq(financialAccounts.organizationId, tx.organizationId),
        ),
      );
    const rows = forUpdate ? await base.for("update") : await base.limit(1);
    if (!rows[0]) {
      await this.audit.recordSecurityEvent({
        organizationId: tx.organizationId,
        actorUserId: tx.userId,
        action: "ANOMALOUS_RESOURCE_ACCESS",
        entityType: "financial_account",
        entityId: accountId,
      });
      throw new ResourceNotFoundError("Conta financeira não encontrada.");
    }
    return rows[0];
  }

  private async findPaymentMethodOrAuditAnomaly(
    tx: TenantTransaction,
    paymentMethodId: string,
    forUpdate = false,
  ) {
    const base = tx.db
      .select()
      .from(accountPaymentMethods)
      .where(
        and(
          eq(accountPaymentMethods.id, paymentMethodId),
          eq(accountPaymentMethods.organizationId, tx.organizationId),
        ),
      );
    const rows = forUpdate ? await base.for("update") : await base.limit(1);
    if (!rows[0]) {
      await this.audit.recordSecurityEvent({
        organizationId: tx.organizationId,
        actorUserId: tx.userId,
        action: "ANOMALOUS_RESOURCE_ACCESS",
        entityType: "account_payment_method",
        entityId: paymentMethodId,
      });
      throw new ResourceNotFoundError("Forma de pagamento não encontrada.");
    }
    return rows[0];
  }
}

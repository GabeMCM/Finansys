import {
  type AccountType,
  DEFAULT_PAYMENT_METHODS_BY_ACCOUNT_TYPE,
} from "@finance/contracts";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { TenantTransaction } from "../../../shared/application/unit-of-work.ts";
import { generateUuidV7 } from "../../../shared/domain/entity-id.ts";
import {
  DomainInvariantError,
  ResourceNotFoundError,
} from "../../../shared/domain/errors.ts";
import { categories } from "../../organization/infrastructure/schema.ts";
import { accountPaymentMethods } from "../infrastructure/schema.ts";

export function deriveEntryDescription(
  categoryName: string,
  subcategoryName?: string | null,
): string {
  const cat = categoryName.trim();
  const sub = subcategoryName?.trim();
  return sub ? `${cat} · ${sub}` : cat;
}

export async function seedDefaultPaymentMethodsForAccountInTx(
  tx: TenantTransaction,
  params: {
    contextId: string;
    accountId: string;
    accountType: AccountType;
  },
): Promise<
  { createdCount: number; items: (typeof accountPaymentMethods.$inferSelect)[] }
> {
  const presets = DEFAULT_PAYMENT_METHODS_BY_ACCOUNT_TYPE[params.accountType] ??
    DEFAULT_PAYMENT_METHODS_BY_ACCOUNT_TYPE.OTHER;

  const existing = await tx.db
    .select()
    .from(accountPaymentMethods)
    .where(
      and(
        eq(accountPaymentMethods.organizationId, tx.organizationId),
        eq(accountPaymentMethods.accountId, params.accountId),
      ),
    );

  const existingCodes = new Set(existing.map((e) => e.code.toUpperCase()));
  const existingNames = new Set(
    existing.map((e) => e.name.trim().toLowerCase()),
  );
  const hasActiveDefault = existing.some((e) => e.isDefault && e.isActive);

  let createdCount = 0;
  let assignedDefault = hasActiveDefault;

  for (const preset of presets) {
    if (
      existingCodes.has(preset.code.toUpperCase()) ||
      existingNames.has(preset.name.trim().toLowerCase())
    ) {
      continue;
    }

    const shouldBeDefault = preset.isDefault && !assignedDefault;
    if (shouldBeDefault) assignedDefault = true;

    await tx.db.insert(accountPaymentMethods).values({
      id: generateUuidV7(),
      organizationId: tx.organizationId,
      contextId: params.contextId,
      accountId: params.accountId,
      code: preset.code,
      name: preset.name,
      methodKind: preset.methodKind,
      isDefault: shouldBeDefault,
      isActive: true,
      sortOrder: preset.sortOrder,
    });
    createdCount += 1;
  }

  const allRows = await tx.db
    .select()
    .from(accountPaymentMethods)
    .where(
      and(
        eq(accountPaymentMethods.organizationId, tx.organizationId),
        eq(accountPaymentMethods.accountId, params.accountId),
      ),
    );

  return { createdCount, items: allRows };
}

export async function resolveValidPaymentMethodForAccountInTx(
  tx: TenantTransaction,
  params: {
    contextId: string;
    accountId: string;
    paymentMethodId: string | null | undefined;
    allowInactive?: boolean;
  },
): Promise<typeof accountPaymentMethods.$inferSelect | null> {
  if (!params.paymentMethodId) return null;

  const rows = await tx.db
    .select()
    .from(accountPaymentMethods)
    .where(
      and(
        eq(accountPaymentMethods.id, params.paymentMethodId),
        eq(accountPaymentMethods.organizationId, tx.organizationId),
      ),
    )
    .limit(1);

  const pm = rows[0];
  if (!pm) {
    throw new ResourceNotFoundError("Forma de pagamento não encontrada.");
  }

  if (pm.contextId !== params.contextId || pm.accountId !== params.accountId) {
    throw new DomainInvariantError(
      "A forma de pagamento selecionada não pertence à conta informada.",
      "PAYMENT_METHOD_ACCOUNT_MISMATCH",
    );
  }

  if (!params.allowInactive && !pm.isActive) {
    throw new DomainInvariantError(
      `A forma de pagamento "${pm.name}" está inativa e não pode ser usada em novos lançamentos ou movimentações.`,
      "PAYMENT_METHOD_INACTIVE",
    );
  }

  return pm;
}

/**
 * Validates optional expectedPaymentMethodId against expectedAccountId:
 * - if expectedPaymentMethodId is null/undefined -> returns null
 * - if expectedAccountId is null/undefined -> throws validation error
 * - delegates to resolveValidPaymentMethodForAccountInTx
 */
export async function resolveOptionalExpectedPaymentMethodInTx(
  tx: TenantTransaction,
  params: {
    contextId: string;
    expectedAccountId: string | null | undefined;
    expectedPaymentMethodId: string | null | undefined;
  },
): Promise<typeof accountPaymentMethods.$inferSelect | null> {
  if (!params.expectedPaymentMethodId) return null;
  if (!params.expectedAccountId) {
    throw new DomainInvariantError(
      "Selecione uma conta prevista antes de definir a forma de pagamento prevista.",
      "PAYMENT_METHOD_ACCOUNT_MISMATCH",
    );
  }
  return await resolveValidPaymentMethodForAccountInTx(tx, {
    contextId: params.contextId,
    accountId: params.expectedAccountId,
    paymentMethodId: params.expectedPaymentMethodId,
  });
}

export async function loadPaymentMethodNamesByIdsInTx(
  tx: TenantTransaction,
  ids: readonly (string | null | undefined)[],
): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  const map = new Map<string, string>();
  if (unique.length === 0) return map;

  const rows = await tx.db
    .select({ id: accountPaymentMethods.id, name: accountPaymentMethods.name })
    .from(accountPaymentMethods)
    .where(
      and(
        eq(accountPaymentMethods.organizationId, tx.organizationId),
        inArray(accountPaymentMethods.id, unique),
      ),
    );
  for (const r of rows) map.set(r.id, r.name);
  return map;
}

export async function loadCategoryNamesByIdsInTx(
  tx: TenantTransaction,
  ids: readonly (string | null | undefined)[],
): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  const map = new Map<string, string>();
  if (unique.length === 0) return map;

  const rows = await tx.db
    .select({ id: categories.id, name: categories.name })
    .from(categories)
    .where(
      and(
        eq(categories.organizationId, tx.organizationId),
        inArray(categories.id, unique),
      ),
    );
  for (const r of rows) map.set(r.id, r.name);
  return map;
}

export async function loadPaymentMethodUsageCountsInTx(
  tx: TenantTransaction,
  paymentMethodIds: readonly string[],
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  for (const id of paymentMethodIds) map.set(id, 0);
  if (paymentMethodIds.length === 0) return map;

  const res = await tx.db.execute(sql`
    SELECT pm_id, COUNT(*)::int AS cnt FROM (
      SELECT expected_payment_method_id AS pm_id FROM financial_entries
        WHERE organization_id = ${tx.organizationId}
          AND expected_payment_method_id IN (${
    sql.join(paymentMethodIds.map((id) => sql`${id}::uuid`), sql`, `)
  })
      UNION ALL
      SELECT payment_method_id AS pm_id FROM ledger_movements
        WHERE organization_id = ${tx.organizationId}
          AND payment_method_id IN (${
    sql.join(paymentMethodIds.map((id) => sql`${id}::uuid`), sql`, `)
  })
      UNION ALL
      SELECT source_payment_method_id AS pm_id FROM transfers
        WHERE organization_id = ${tx.organizationId}
          AND source_payment_method_id IN (${
    sql.join(paymentMethodIds.map((id) => sql`${id}::uuid`), sql`, `)
  })
      UNION ALL
      SELECT destination_payment_method_id AS pm_id FROM transfers
        WHERE organization_id = ${tx.organizationId}
          AND destination_payment_method_id IN (${
    sql.join(paymentMethodIds.map((id) => sql`${id}::uuid`), sql`, `)
  })
      UNION ALL
      SELECT payment_method_id AS pm_id FROM credit_card_payments
        WHERE organization_id = ${tx.organizationId}
          AND payment_method_id IN (${
    sql.join(paymentMethodIds.map((id) => sql`${id}::uuid`), sql`, `)
  })
      UNION ALL
      SELECT payment_method_id AS pm_id FROM reserve_movements
        WHERE organization_id = ${tx.organizationId}
          AND payment_method_id IN (${
    sql.join(paymentMethodIds.map((id) => sql`${id}::uuid`), sql`, `)
  })
      UNION ALL
      SELECT suggested_source_payment_method_id AS pm_id FROM reserve_schedules
        WHERE organization_id = ${tx.organizationId}
          AND suggested_source_payment_method_id IN (${
    sql.join(paymentMethodIds.map((id) => sql`${id}::uuid`), sql`, `)
  })
      UNION ALL
      SELECT expected_payment_method_id AS pm_id FROM recurrence_rules
        WHERE organization_id = ${tx.organizationId}
          AND expected_payment_method_id IN (${
    sql.join(paymentMethodIds.map((id) => sql`${id}::uuid`), sql`, `)
  })
      UNION ALL
      SELECT expected_payment_method_id AS pm_id FROM financial_commitments
        WHERE organization_id = ${tx.organizationId}
          AND expected_payment_method_id IN (${
    sql.join(paymentMethodIds.map((id) => sql`${id}::uuid`), sql`, `)
  })
    ) sub
    GROUP BY pm_id
  `);

  const rows = res as unknown as Array<{ pm_id: string; cnt: number }>;
  for (const row of rows) {
    if (row.pm_id) {
      map.set(row.pm_id, Number(row.cnt ?? 0));
    }
  }
  return map;
}

export async function clearDefaultPaymentMethodOnAccountInTx(
  tx: TenantTransaction,
  accountId: string,
  excludePaymentMethodId?: string,
) {
  await tx.db
    .update(accountPaymentMethods)
    .set({ isDefault: false, updatedAt: new Date() })
    .where(
      and(
        eq(accountPaymentMethods.organizationId, tx.organizationId),
        eq(accountPaymentMethods.accountId, accountId),
        eq(accountPaymentMethods.isDefault, true),
        excludePaymentMethodId
          ? sql`${accountPaymentMethods.id} <> ${excludePaymentMethodId}`
          : isNull(sql`NULL`),
      ),
    );
}

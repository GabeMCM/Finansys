import { and, eq } from "drizzle-orm";
import type { TenantTransaction } from "../../../shared/application/unit-of-work.ts";
import {
  DomainInvariantError,
  ResourceNotFoundError,
} from "../../../shared/domain/errors.ts";
import { costCenters } from "../infrastructure/schema.ts";

export async function validateCostCenterInContextInTx(
  tx: TenantTransaction,
  contextId: string,
  costCenterId: string | null | undefined,
): Promise<void> {
  if (!costCenterId) return;
  const rows = await tx.db
    .select({ id: costCenters.id, isActive: costCenters.isActive })
    .from(costCenters)
    .where(
      and(
        eq(costCenters.id, costCenterId),
        eq(costCenters.organizationId, tx.organizationId),
        eq(costCenters.contextId, contextId),
      ),
    )
    .limit(1);

  if (!rows[0]) {
    throw new ResourceNotFoundError(
      "Centro de custo não encontrado neste contexto financeiro.",
    );
  }
  if (!rows[0].isActive) {
    throw new DomainInvariantError(
      "O centro de custo selecionado está inativo.",
    );
  }
}

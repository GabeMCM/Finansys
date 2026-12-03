import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { TenantTransaction } from "../../../shared/application/unit-of-work.ts";
import { computeReserveDerivedBalanceMinor } from "../domain/reserve-calculator.ts";
import {
  financialReserves,
  reserveMovements,
  reserveSchedules,
} from "./schema.ts";

export class ReserveRepository {
  async findReserveByIdInTx(
    tx: TenantTransaction,
    reserveId: string,
    forUpdate = false,
  ) {
    const q = tx.db
      .select()
      .from(financialReserves)
      .where(
        and(
          eq(financialReserves.id, reserveId),
          eq(financialReserves.organizationId, tx.organizationId),
        ),
      );
    const rows = forUpdate ? await q.for("update") : await q.limit(1);
    return rows[0] ?? null;
  }

  async deriveReserveBalanceInTx(
    tx: TenantTransaction,
    reserveId: string,
  ): Promise<bigint> {
    const rows = await tx.db
      .select({
        direction: reserveMovements.direction,
        amountMinor: reserveMovements.amountMinor,
      })
      .from(reserveMovements)
      .where(
        and(
          eq(reserveMovements.organizationId, tx.organizationId),
          eq(reserveMovements.reserveId, reserveId),
        ),
      );
    return computeReserveDerivedBalanceMinor(rows);
  }

  async deriveReserveBalancesMapInTx(
    tx: TenantTransaction,
    contextId: string,
    reserveIds?: readonly string[],
  ): Promise<Map<string, bigint>> {
    const conditions = [
      eq(reserveMovements.organizationId, tx.organizationId),
      eq(reserveMovements.contextId, contextId),
    ];
    if (reserveIds && reserveIds.length > 0) {
      conditions.push(inArray(reserveMovements.reserveId, [...reserveIds]));
    }

    const rows = await tx.db
      .select({
        reserveId: reserveMovements.reserveId,
        balanceMinor: sql<
          string
        >`COALESCE(SUM(CASE WHEN ${reserveMovements.direction} = 'IN' THEN ${reserveMovements.amountMinor} ELSE -${reserveMovements.amountMinor} END), 0)::text`,
      })
      .from(reserveMovements)
      .where(and(...conditions))
      .groupBy(reserveMovements.reserveId);

    const map = new Map<string, bigint>();
    for (const r of rows) {
      map.set(r.reserveId, BigInt(r.balanceMinor));
    }
    return map;
  }

  async deriveReserveBalancesMapForContextsInTx(
    tx: TenantTransaction,
    contextIds: readonly string[],
  ): Promise<Map<string, bigint>> {
    const map = new Map<string, bigint>();
    if (contextIds.length === 0) return map;

    const rows = await tx.db
      .select({
        reserveId: reserveMovements.reserveId,
        balanceMinor: sql<
          string
        >`COALESCE(SUM(CASE WHEN ${reserveMovements.direction} = 'IN' THEN ${reserveMovements.amountMinor} ELSE -${reserveMovements.amountMinor} END), 0)::text`,
      })
      .from(reserveMovements)
      .where(
        and(
          eq(reserveMovements.organizationId, tx.organizationId),
          inArray(reserveMovements.contextId, [...contextIds]),
        ),
      )
      .groupBy(reserveMovements.reserveId);

    for (const r of rows) {
      map.set(r.reserveId, BigInt(r.balanceMinor));
    }
    return map;
  }

  async findScheduleByReserveIdInTx(
    tx: TenantTransaction,
    reserveId: string,
  ) {
    const rows = await tx.db
      .select()
      .from(reserveSchedules)
      .where(
        and(
          eq(reserveSchedules.organizationId, tx.organizationId),
          eq(reserveSchedules.reserveId, reserveId),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async listSchedulesByContextInTx(
    tx: TenantTransaction,
    contextId: string,
    onlyActive = true,
  ) {
    const conditions = [
      eq(reserveSchedules.organizationId, tx.organizationId),
      eq(reserveSchedules.contextId, contextId),
    ];
    if (onlyActive) {
      conditions.push(eq(reserveSchedules.status, "ACTIVE"));
    }
    return await tx.db
      .select()
      .from(reserveSchedules)
      .where(and(...conditions))
      .orderBy(asc(reserveSchedules.createdAt));
  }
}

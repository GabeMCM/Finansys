import type { FinancialWarning } from "@finance/contracts";
import type { TenantTransaction } from "../../../shared/application/unit-of-work.ts";

/**
 * Port used by LedgerService & ReserveService to evaluate two-level Uncovered Reserve
 * warnings inside an active RLS transaction without creating circular dependencies.
 */
export interface UncoveredReserveEvaluatorPort {
  evaluateContextInTx(
    tx: TenantTransaction,
    contextId: string,
  ): Promise<FinancialWarning[]>;
}

/**
 * Port used by LedgerService.archiveAccount to prevent archiving an account
 * that still has ACTIVE linked reserves (422 ACCOUNT_HAS_ACTIVE_RESERVES).
 */
export interface ActiveReserveCheckPort {
  hasActiveReservesLinkedToAccountInTx(
    tx: TenantTransaction,
    accountId: string,
  ): Promise<boolean>;
}

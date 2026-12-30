import type {
  AccountBalanceDto,
  AccountStatementDto,
  AccountType,
  BankReconciliationDto,
  CancelEntryRequest,
  ConfirmReconciliationRequest,
  ConfirmReconciliationResponse,
  CreateAccountRequest,
  CreateEntryRequest,
  CreateTransferRequest,
  DeleteAccountResponse,
  DeleteEntryResponse,
  EntryAttachmentDto,
  EntryClassificationPrefillQuery,
  EntryClassificationPrefillResponse,
  EntryStatus,
  ExpenseIndexationInput,
  FinancialAccountDto,
  FinancialEntryDto,
  FinancialWarning,
  IgnoredEntriesSummaryDto,
  IgnoredEntriesSummaryQuery,
  IgnoreEntryRequest,
  LedgerMovementDto,
  ListEntriesQuery,
  PaginationMeta,
  PendingDeviationDto,
  PlannedVsActualQuery,
  PlannedVsActualRowDto,
  PostReversalAction,
  ReconciliationPreviewRequest,
  ReconciliationPreviewResponse,
  RestoreEntryRequest,
  ReverseEntryRequest,
  ReverseTransferRequest,
  SettleEntryRequest,
  SettleEntryResponse,
  StatementMovementLineDto,
  TransferDto,
  UpdateAccountRequest,
  UpdateEntryRequest,
} from "@finance/contracts";
import { parseEntryStatusFilter } from "@finance/contracts";
import {
  CivilDate,
  computeOperationalWindowEnd,
  convertMoney,
  CurrencyRegistry,
  ExchangeRate,
  Money,
} from "@finance/money";
import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  ne,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import type { AuthorizationService } from "../../../shared/application/authorization.ts";
import { executeIdempotent } from "../../../shared/application/idempotency.ts";
import type {
  TenantTransaction,
  UnitOfWork,
} from "../../../shared/application/unit-of-work.ts";
import { type ClockPort, SystemClock } from "../../../shared/domain/clock.ts";
import { generateUuidV7 } from "../../../shared/domain/entity-id.ts";
import {
  DomainInvariantError,
  DuplicateResourceError,
  ResourceNotFoundError,
} from "../../../shared/domain/errors.ts";
import type { AuditService } from "../../audit/application/audit-service.ts";
import type { CurrencyService } from "../../currency/application/currency-service.ts";
import { organizations } from "../../identity/infrastructure/schema.ts";
import { validateCostCenterInContextInTx } from "../../organization/application/cost-center-validator.ts";
import {
  categories,
  financialContexts,
} from "../../organization/infrastructure/schema.ts";
import type { ClosedCycleGuard } from "../../planning/application/closed-cycle-guard.ts";
import {
  extractAffectedScopeFromEntry,
  type RevenueIndexationCascadePort,
} from "../../planning/application/revenue-indexation-port.ts";
import { financialCommitments } from "../../planning/infrastructure/schema.ts";
import type {
  ActiveReserveCheckPort,
  UncoveredReserveEvaluatorPort,
} from "../../reserves/application/reserve-ports.ts";
import { reserveMovements } from "../../reserves/infrastructure/schema.ts";
import {
  computeDerivedBalanceMinor,
  computeEffectiveEntryStatus,
  computeEntrySettlementTransition,
  mapIgnoredFieldsFromRow,
} from "../domain/balance-calculator.ts";
import type { LocalAttachmentStorage } from "../infrastructure/attachment-storage.ts";
import {
  applySettledAccountsToEntryDtosInTx,
  type EntrySettledAccountsInfo,
  loadSettledAccountsByEntryIdsInTx,
} from "../infrastructure/entry-settlement-queries.ts";
import {
  loadClassificationPrefillInTx,
} from "./classification-prefill-queries.ts";
import {
  deriveEntryDescription,
  loadPaymentMethodNamesByIdsInTx,
  resolveOptionalExpectedPaymentMethodInTx,
  resolveValidPaymentMethodForAccountInTx,
  seedDefaultPaymentMethodsForAccountInTx,
} from "./payment-method-helper.ts";
import {
  assertSubcategoryMonthlySlotAvailableInTx,
  loadSubcategoryMultipleAllowedInTx,
} from "./subcategory-uniqueness.ts";
import {
  bankReconciliations,
  entryAttachments,
  financialAccounts,
  financialEntries,
  ledgerMovements,
  transfers,
} from "../infrastructure/schema.ts";

function toAccountDto(
  row: typeof financialAccounts.$inferSelect,
  derivedCurrentBalanceMinor: bigint,
): FinancialAccountDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    contextId: row.contextId,
    name: row.name,
    institution: row.institution,
    accountType: row.accountType as FinancialAccountDto["accountType"],
    currencyCode: row.currencyCode.trim(),
    initialBalanceMinor: Number(row.initialBalanceMinor),
    initialBalanceDate: row.initialBalanceDate,
    derivedCurrentBalanceMinor: Number(derivedCurrentBalanceMinor),
    isLiquid: row.isLiquid,
    status: row.status as FinancialAccountDto["status"],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toMovementDto(
  row: typeof ledgerMovements.$inferSelect,
  paymentMethodName?: string | null,
): LedgerMovementDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    contextId: row.contextId,
    accountId: row.accountId,
    movementType: row.movementType as LedgerMovementDto["movementType"],
    direction: row.direction as LedgerMovementDto["direction"],
    amountMinor: Number(row.amountMinor),
    currencyCode: row.currencyCode.trim(),
    baseAmountMinor: Number(row.baseAmountMinor),
    baseCurrencyCode: row.baseCurrencyCode.trim(),
    appliedExchangeRate: row.appliedExchangeRate,
    movementDate: row.movementDate,
    financialEntryId: row.financialEntryId,
    transferId: row.transferId,
    creditCardPaymentId: row.creditCardPaymentId,
    reconciliationId: row.reconciliationId,
    reversesMovementId: row.reversesMovementId,
    reversedByMovementId: row.reversedByMovementId,
    paymentMethodId: row.paymentMethodId ?? null,
    paymentMethodName: paymentMethodName ?? null,
    description: row.description,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt.toISOString(),
  };
}

function toEntryDto(
  row: typeof financialEntries.$inferSelect,
  todayInContextTz: string,
  settledInfo?: EntrySettledAccountsInfo,
): FinancialEntryDto {
  const status = row.status as EntryStatus;
  const remaining = row.plannedAmountMinor > row.settledAmountMinor
    ? row.plannedAmountMinor - row.settledAmountMinor
    : 0n;

  return {
    id: row.id,
    organizationId: row.organizationId,
    contextId: row.contextId,
    entryKind: row.entryKind as FinancialEntryDto["entryKind"],
    originType: row.originType as FinancialEntryDto["originType"],
    description: row.description,
    isDescriptionAutoDerived: row.isDescriptionAutoDerived,
    notes: row.notes,
    currencyCode: row.currencyCode.trim(),
    plannedAmountMinor: Number(row.plannedAmountMinor),
    settledAmountMinor: Number(row.settledAmountMinor),
    remainingAmountMinor: Number(remaining),
    categoryId: row.categoryId,
    subcategoryId: row.subcategoryId,
    costCenterId: row.costCenterId ?? null,
    expectedAccountId: row.expectedAccountId,
    expectedPaymentMethodId: row.expectedPaymentMethodId ?? null,
    lastSettledAccountId: settledInfo?.lastSettledAccountId ?? null,
    settledAccountIds: settledInfo?.settledAccountIds ?? [],
    lastSettledPaymentMethodId: settledInfo?.lastSettledPaymentMethodId ?? null,
    activeSettlementCount: settledInfo?.activeSettlementCount ?? 0,
    latestSettlementMovementId: settledInfo?.latestSettlementMovementId ?? null,
    latestSettlementAmountMinor: settledInfo?.latestSettlementAmountMinor ??
      null,
    latestSettlementCurrencyCode: settledInfo?.latestSettlementCurrencyCode ??
      null,
    latestSettlementEntryCurrencyMinor:
      settledInfo?.latestSettlementEntryCurrencyMinor ?? null,
    competenceDate: row.competenceDate,
    dueDate: row.dueDate,
    lastSettlementDate: row.lastSettlementDate,
    status,
    effectiveStatus: computeEffectiveEntryStatus(
      status,
      row.dueDate,
      todayInContextTz,
    ),
    dreEligible: row.dreEligible,
    recurrenceRuleId: row.recurrenceRuleId,
    isRecurrenceOverride: row.isRecurrenceOverride,
    commitmentId: row.commitmentId,
    commitmentScheduleVersion: row.commitmentScheduleVersion,
    commitmentInstallmentNo: row.commitmentInstallmentNo,
    annualCycleId: row.annualCycleId,
    closedCycleOverrideReason: row.closedCycleOverrideReason,
    amountMode: (row.amountMode as FinancialEntryDto["amountMode"]) ?? "FIXED",
    indexation: null,
    createdByUserId: row.createdByUserId,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    cancellationReason: row.cancellationReason,
    ...mapIgnoredFieldsFromRow(row),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toTransferDto(
  row: typeof transfers.$inferSelect,
  pmNames?: ReadonlyMap<string, string>,
): TransferDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    sourceContextId: row.sourceContextId,
    targetContextId: row.targetContextId,
    sourceAccountId: row.sourceAccountId,
    targetAccountId: row.targetAccountId,
    sourcePaymentMethodId: row.sourcePaymentMethodId ?? null,
    sourcePaymentMethodName: row.sourcePaymentMethodId
      ? (pmNames?.get(row.sourcePaymentMethodId) ?? null)
      : null,
    destinationPaymentMethodId: row.destinationPaymentMethodId ?? null,
    destinationPaymentMethodName: row.destinationPaymentMethodId
      ? (pmNames?.get(row.destinationPaymentMethodId) ?? null)
      : null,
    sourceAmountMinor: Number(row.sourceAmountMinor),
    sourceCurrencyCode: row.sourceCurrencyCode.trim(),
    targetAmountMinor: Number(row.targetAmountMinor),
    targetCurrencyCode: row.targetCurrencyCode.trim(),
    appliedExchangeRate: row.appliedExchangeRate,
    exchangeRateId: row.exchangeRateId,
    isCustomRate: row.isCustomRate,
    transferDate: row.transferDate,
    isIntercontext: row.isIntercontext,
    description: row.description,
    notes: row.notes,
    status: row.status as TransferDto["status"],
    reversedAt: row.reversedAt ? row.reversedAt.toISOString() : null,
    reversalReason: row.reversalReason,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt.toISOString(),
  };
}

function toReconciliationDto(
  row: typeof bankReconciliations.$inferSelect,
): BankReconciliationDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    contextId: row.contextId,
    accountId: row.accountId,
    referenceDate: row.referenceDate,
    calculatedBalanceMinor: Number(row.calculatedBalanceMinor),
    reportedBalanceMinor: Number(row.reportedBalanceMinor),
    divergenceMinor: Number(row.divergenceMinor),
    impactMode: row.impactMode as BankReconciliationDto["impactMode"],
    justification: row.justification,
    createdEntryId: row.createdEntryId,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt.toISOString(),
  };
}

export interface DeviationEvaluatorPort {
  evaluatePendingDeviationByRuleIdInTx(
    tx: TenantTransaction,
    ruleId: string,
  ): Promise<PendingDeviationDto | null>;
}

export interface ReverseEntryInTxOptions {
  readonly suppressLinkedReserveWarning?: boolean;
}

export class LedgerService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly authz: AuthorizationService,
    private readonly audit: AuditService,
    private readonly currencyService: CurrencyService,
    private readonly attachmentStorage: LocalAttachmentStorage,
    private readonly closedCycleGuard?: ClosedCycleGuard,
    private readonly deviationEvaluator?: DeviationEvaluatorPort,
    private readonly uncoveredEvaluator?: UncoveredReserveEvaluatorPort,
    private readonly activeReserveChecker?: ActiveReserveCheckPort,
    private readonly clock: ClockPort = new SystemClock(),
    private readonly revenueIndexationPort?: RevenueIndexationCascadePort,
  ) {}

  private async enrichEntriesInTx(
    tx: TenantTransaction,
    rows: readonly (typeof financialEntries.$inferSelect)[],
    todayInContextTz: string,
  ): Promise<FinancialEntryDto[]> {
    if (rows.length === 0) return [];
    const settledMap = await loadSettledAccountsByEntryIdsInTx(tx, rows);
    const baseDtos = this.revenueIndexationPort &&
        rows.some((r) => r.amountMode === "PERCENTAGE_OF_REVENUE")
      ? await this.revenueIndexationPort.enrichEntryDtosInTx(
        tx,
        rows,
        todayInContextTz,
      )
      : rows.map((r) => toEntryDto(r, todayInContextTz, settledMap.get(r.id)));
    return await applySettledAccountsToEntryDtosInTx(tx, baseDtos, settledMap);
  }

  private async enrichSingleEntryInTx(
    tx: TenantTransaction,
    row: typeof financialEntries.$inferSelect,
    todayInContextTz: string,
  ): Promise<FinancialEntryDto> {
    const [dto] = await this.enrichEntriesInTx(tx, [row], todayInContextTz);
    return dto;
  }

  // =========================================================================
  // Accounts
  // =========================================================================

  async listAccounts(
    organizationId: string,
    userId: string,
    contextId: string,
    includeArchived = false,
  ): Promise<FinancialAccountDto[]> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(tx, contextId, "account:read");

      const conditions = [
        eq(financialAccounts.organizationId, tx.organizationId),
        eq(financialAccounts.contextId, contextId),
      ];
      if (!includeArchived) {
        conditions.push(eq(financialAccounts.status, "ACTIVE"));
      }

      const accounts = await tx.db
        .select()
        .from(financialAccounts)
        .where(and(...conditions))
        .orderBy(asc(financialAccounts.name));

      const today = await this.getContextTodayInTx(tx, contextId);
      const dtos: FinancialAccountDto[] = [];
      for (const acc of accounts) {
        const balance = await this.computeAccountBalanceInTx(tx, acc, today);
        dtos.push(toAccountDto(acc, balance));
      }
      return dtos;
    });
  }

  async createAccount(
    organizationId: string,
    userId: string,
    contextId: string,
    input: CreateAccountRequest,
  ): Promise<FinancialAccountDto> {
    const currencyCode = CurrencyRegistry.get(input.currencyCode).code;
    Money.fromMinor(input.initialBalanceMinor, currencyCode);

    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(tx, contextId, "account:write");

      const ctxRows = await tx.db
        .select({ id: financialContexts.id, status: financialContexts.status })
        .from(financialContexts)
        .where(
          and(
            eq(financialContexts.id, contextId),
            eq(financialContexts.organizationId, tx.organizationId),
          ),
        )
        .limit(1);

      if (!ctxRows[0]) {
        throw new ResourceNotFoundError("Contexto financeiro não encontrado.");
      }
      if (ctxRows[0].status !== "ACTIVE") {
        throw new DomainInvariantError(
          "Não é possível criar conta em um contexto arquivado.",
          "CONTEXT_ARCHIVED",
        );
      }

      const id = generateUuidV7();
      const [created] = await tx.db
        .insert(financialAccounts)
        .values({
          id,
          organizationId: tx.organizationId,
          contextId,
          name: input.name,
          institution: input.institution ?? null,
          accountType: input.accountType,
          currencyCode,
          initialBalanceMinor: BigInt(input.initialBalanceMinor),
          initialBalanceDate: input.initialBalanceDate,
          isLiquid: input.isLiquid,
          status: "ACTIVE",
        })
        .returning();

      await seedDefaultPaymentMethodsForAccountInTx(tx, {
        contextId,
        accountId: id,
        accountType: input.accountType as AccountType,
      });

      await this.audit.log(tx, {
        contextId,
        action: "ACCOUNT_CREATED",
        entityType: "financial_account",
        entityId: id,
        afterState: {
          name: input.name,
          accountType: input.accountType,
          currencyCode,
          initialBalanceMinor: input.initialBalanceMinor,
        },
      });

      return toAccountDto(created, created.initialBalanceMinor);
    });
  }

  async getAccount(
    organizationId: string,
    userId: string,
    accountId: string,
  ): Promise<FinancialAccountDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const account = await this.findAccountOrAuditAnomaly(tx, accountId);
      await this.authz.requireContextPermission(
        tx,
        account.contextId,
        "account:read",
      );
      const today = await this.getContextTodayInTx(tx, account.contextId);
      const balance = await this.computeAccountBalanceInTx(tx, account, today);
      return toAccountDto(account, balance);
    });
  }

  async updateAccount(
    organizationId: string,
    userId: string,
    accountId: string,
    input: UpdateAccountRequest,
  ): Promise<{ account: FinancialAccountDto; warnings: FinancialWarning[] }> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const existing = await this.findAccountOrAuditAnomaly(
        tx,
        accountId,
        true,
      );
      await this.authz.requireContextPermission(
        tx,
        existing.contextId,
        "account:write",
      );

      if (
        input.initialBalanceMinor !== undefined ||
        input.initialBalanceDate !== undefined ||
        (input.currencyCode !== undefined &&
          input.currencyCode !== existing.currencyCode.trim())
      ) {
        const refCount = await this.countAccountReferencesInTx(tx, accountId);
        if (
          input.currencyCode !== undefined &&
          input.currencyCode !== existing.currencyCode.trim() &&
          refCount.total > 0
        ) {
          throw new DomainInvariantError(
            `Não é permitido alterar a moeda da conta "${existing.name}" porque ela já possui ${refCount.total} vínculo(s) ou movimentação(ões).`,
            "RESOURCE_HAS_MOVEMENTS",
          );
        }
        if (
          (input.initialBalanceMinor !== undefined ||
            input.initialBalanceDate !== undefined) &&
          refCount.movements > 0
        ) {
          throw new DomainInvariantError(
            "Não é permitido editar o saldo inicial após existirem movimentações confirmadas. Utilize a conciliação bancária.",
            "RESOURCE_HAS_MOVEMENTS",
          );
        }
      }

      const nextCurrencyCode = input.currencyCode
        ? CurrencyRegistry.get(input.currencyCode).code
        : existing.currencyCode.trim();
      const nextInitialMinor = input.initialBalanceMinor !== undefined
        ? BigInt(input.initialBalanceMinor)
        : existing.initialBalanceMinor;

      const [updated] = await tx.db
        .update(financialAccounts)
        .set({
          name: input.name ?? existing.name,
          institution: input.institution !== undefined
            ? input.institution
            : existing.institution,
          accountType: input.accountType ?? existing.accountType,
          currencyCode: nextCurrencyCode,
          isLiquid: input.isLiquid ?? existing.isLiquid,
          initialBalanceMinor: nextInitialMinor,
          initialBalanceDate: input.initialBalanceDate ??
            existing.initialBalanceDate,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(financialAccounts.id, accountId),
            eq(financialAccounts.organizationId, tx.organizationId),
          ),
        )
        .returning();

      const today = await this.getContextTodayInTx(tx, existing.contextId);
      const balance = await this.computeAccountBalanceInTx(tx, updated, today);

      await this.audit.log(tx, {
        contextId: existing.contextId,
        action: "ACCOUNT_UPDATED",
        entityType: "financial_account",
        entityId: accountId,
        beforeState: { name: existing.name, isLiquid: existing.isLiquid },
        afterState: { name: updated.name, isLiquid: updated.isLiquid },
      });

      const warnings = this.uncoveredEvaluator &&
          input.isLiquid !== undefined &&
          input.isLiquid !== existing.isLiquid
        ? await this.uncoveredEvaluator.evaluateContextInTx(
          tx,
          existing.contextId,
        )
        : [];

      return { account: toAccountDto(updated, balance), warnings };
    });
  }

  async archiveAccount(
    organizationId: string,
    userId: string,
    accountId: string,
    archived: boolean,
  ): Promise<FinancialAccountDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const existing = await this.findAccountOrAuditAnomaly(tx, accountId);
      await this.authz.requireContextPermission(
        tx,
        existing.contextId,
        "account:archive",
      );

      if (archived && this.activeReserveChecker) {
        const hasLinkedReserves = await this.activeReserveChecker
          .hasActiveReservesLinkedToAccountInTx(tx, accountId);
        if (hasLinkedReserves) {
          throw new DomainInvariantError(
            "Não é possível arquivar esta conta porque existem reservas financeiras ativas vinculadas a ela. Desvincule, transfira ou encerre essas reservas antes de arquivar.",
            "ACCOUNT_HAS_ACTIVE_RESERVES",
          );
        }
      }

      const nextStatus = archived ? "ARCHIVED" : "ACTIVE";
      const [updated] = await tx.db
        .update(financialAccounts)
        .set({ status: nextStatus, updatedAt: new Date() })
        .where(eq(financialAccounts.id, accountId))
        .returning();

      const today = await this.getContextTodayInTx(tx, existing.contextId);
      const balance = await this.computeAccountBalanceInTx(tx, updated, today);

      await this.audit.log(tx, {
        contextId: existing.contextId,
        action: archived ? "ACCOUNT_ARCHIVED" : "ACCOUNT_RESTORED",
        entityType: "financial_account",
        entityId: accountId,
        beforeState: { status: existing.status },
        afterState: { status: nextStatus },
      });

      return toAccountDto(updated, balance);
    });
  }

  async deleteAccount(
    organizationId: string,
    userId: string,
    accountId: string,
  ): Promise<DeleteAccountResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const existing = await this.findAccountOrAuditAnomaly(
        tx,
        accountId,
        true,
      );
      await this.authz.requireContextPermission(
        tx,
        existing.contextId,
        "account:write",
      );

      const refs = await this.countAccountReferencesInTx(tx, accountId);
      if (refs.total > 0) {
        throw new DomainInvariantError(
          `Não é possível excluir a conta "${existing.name}" porque ela possui ${refs.total} vínculo(s) ativo(s) ou histórico(s) (${refs.summary}). Arquive-a em vez de excluir.`,
          "RESOURCE_HAS_MOVEMENTS",
        );
      }

      await tx.db
        .delete(financialAccounts)
        .where(
          and(
            eq(financialAccounts.id, accountId),
            eq(financialAccounts.organizationId, tx.organizationId),
          ),
        );

      await this.audit.log(tx, {
        contextId: existing.contextId,
        action: "ACCOUNT_DELETED",
        entityType: "financial_account",
        entityId: accountId,
        beforeState: {
          name: existing.name,
          accountType: existing.accountType,
          currencyCode: existing.currencyCode.trim(),
        },
      });

      return { deletedAccountId: accountId };
    });
  }

  private async countAccountReferencesInTx(
    tx: TenantTransaction,
    accountId: string,
  ): Promise<{ total: number; movements: number; summary: string }> {
    const res = await tx.db.execute(sql`
      SELECT
        (SELECT COUNT(*)::int FROM ledger_movements WHERE organization_id = ${tx.organizationId} AND account_id = ${accountId}::uuid) AS movements,
        (SELECT COUNT(*)::int FROM financial_entries WHERE organization_id = ${tx.organizationId} AND expected_account_id = ${accountId}::uuid) AS entries,
        (SELECT COUNT(*)::int FROM transfers WHERE organization_id = ${tx.organizationId} AND (source_account_id = ${accountId}::uuid OR target_account_id = ${accountId}::uuid)) AS transfers,
        (SELECT COUNT(*)::int FROM bank_reconciliations WHERE organization_id = ${tx.organizationId} AND account_id = ${accountId}::uuid) AS reconciliations,
        (SELECT COUNT(*)::int FROM credit_cards WHERE organization_id = ${tx.organizationId} AND default_payment_account_id = ${accountId}::uuid) AS cards,
        (SELECT COUNT(*)::int FROM credit_card_payments WHERE organization_id = ${tx.organizationId} AND account_id = ${accountId}::uuid) AS card_payments,
        (SELECT COUNT(*)::int FROM financial_reserves WHERE organization_id = ${tx.organizationId} AND linked_account_id = ${accountId}::uuid) AS reserves,
        (SELECT COUNT(*)::int FROM reserve_schedules WHERE organization_id = ${tx.organizationId} AND suggested_source_account_id = ${accountId}::uuid) AS schedules,
        (SELECT COUNT(*)::int FROM recurrence_rules WHERE organization_id = ${tx.organizationId} AND expected_account_id = ${accountId}::uuid) AS recurrences,
        (SELECT COUNT(*)::int FROM financial_commitments WHERE organization_id = ${tx.organizationId} AND expected_account_id = ${accountId}::uuid) AS commitments
    `);
    const row = (res as unknown as Array<Record<string, number>>)[0] ?? {};
    const movements = Number(row.movements ?? 0);
    const total = movements +
      Number(row.entries ?? 0) +
      Number(row.transfers ?? 0) +
      Number(row.reconciliations ?? 0) +
      Number(row.cards ?? 0) +
      Number(row.card_payments ?? 0) +
      Number(row.reserves ?? 0) +
      Number(row.schedules ?? 0) +
      Number(row.recurrences ?? 0) +
      Number(row.commitments ?? 0);
    const parts: string[] = [];
    if (movements > 0) parts.push(`${movements} movimentação(ões)`);
    if (Number(row.entries ?? 0) > 0) {
      parts.push(`${row.entries} lançamento(s)`);
    }
    if (Number(row.transfers ?? 0) > 0) {
      parts.push(`${row.transfers} transferência(s)`);
    }
    if (Number(row.reserves ?? 0) > 0) parts.push(`${row.reserves} reserva(s)`);
    if (Number(row.cards ?? 0) + Number(row.card_payments ?? 0) > 0) {
      parts.push(
        `${
          Number(row.cards ?? 0) + Number(row.card_payments ?? 0)
        } cartão(ões)`,
      );
    }
    if (Number(row.recurrences ?? 0) + Number(row.commitments ?? 0) > 0) {
      parts.push(
        `${
          Number(row.recurrences ?? 0) + Number(row.commitments ?? 0)
        } recorrência(s)/compromisso(s)`,
      );
    }
    if (Number(row.reconciliations ?? 0) > 0) {
      parts.push(`${row.reconciliations} conciliação(ões)`);
    }
    return { total, movements, summary: parts.join(", ") };
  }

  async getAccountBalance(
    organizationId: string,
    userId: string,
    accountId: string,
    asOfDate?: string,
  ): Promise<AccountBalanceDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const account = await this.findAccountOrAuditAnomaly(tx, accountId);
      await this.authz.requireContextPermission(
        tx,
        account.contextId,
        "account:read",
      );

      const effectiveDate = asOfDate ??
        await this.getContextTodayInTx(tx, account.contextId);
      const balanceMinor = await this.computeAccountBalanceInTx(
        tx,
        account,
        effectiveDate,
      );

      return {
        accountId,
        asOfDate: effectiveDate,
        currencyCode: account.currencyCode.trim(),
        balanceMinor: Number(balanceMinor),
      };
    });
  }

  async getAccountStatement(
    organizationId: string,
    userId: string,
    accountId: string,
    query: {
      from?: string;
      to?: string;
      movementType?: string;
      paymentMethodId?: string;
      search?: string;
      page: number;
      pageSize: number;
    },
  ): Promise<{ statement: AccountStatementDto; pagination: PaginationMeta }> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const account = await this.findAccountOrAuditAnomaly(tx, accountId);
      await this.authz.requireContextPermission(
        tx,
        account.contextId,
        "account:read",
      );

      // Opening balance is initialBalance + all movements strictly before `from`
      let openingBalance = account.initialBalanceMinor;
      if (query.from) {
        const priorMovements = await tx.db
          .select({
            direction: ledgerMovements.direction,
            amountMinor: ledgerMovements.amountMinor,
          })
          .from(ledgerMovements)
          .where(
            and(
              eq(ledgerMovements.organizationId, tx.organizationId),
              eq(ledgerMovements.accountId, accountId),
              sql`${ledgerMovements.movementDate} < ${query.from}`,
            ),
          );
        openingBalance = computeDerivedBalanceMinor(
          account.initialBalanceMinor,
          priorMovements,
        );
      }

      const rangeConditions = [
        eq(ledgerMovements.organizationId, tx.organizationId),
        eq(ledgerMovements.accountId, accountId),
      ];
      if (query.from) {
        rangeConditions.push(gte(ledgerMovements.movementDate, query.from));
      }
      if (query.to) {
        rangeConditions.push(lte(ledgerMovements.movementDate, query.to));
      }

      // Compute running balances chronologically over the FULL date range so filters
      // never distort the real runningBalanceMinor of each ledger line.
      const allInRange = await tx.db
        .select()
        .from(ledgerMovements)
        .where(and(...rangeConditions))
        .orderBy(
          asc(ledgerMovements.movementDate),
          asc(ledgerMovements.createdAt),
        );

      const pmNames = await loadPaymentMethodNamesByIdsInTx(
        tx,
        allInRange.map((m) => m.paymentMethodId),
      );

      let running = openingBalance;
      const withRunning: StatementMovementLineDto[] = allInRange.map((m) => {
        running += m.direction === "IN" ? m.amountMinor : -m.amountMinor;
        const pmName = m.paymentMethodId
          ? (pmNames.get(m.paymentMethodId) ?? null)
          : null;
        return {
          ...toMovementDto(m, pmName),
          runningBalanceMinor: Number(running),
        };
      });

      const normalizedSearch = query.search?.trim().toLowerCase();
      const filteredLines = withRunning.filter((line) => {
        if (query.movementType && line.movementType !== query.movementType) {
          return false;
        }
        if (
          query.paymentMethodId &&
          line.paymentMethodId !== query.paymentMethodId
        ) {
          return false;
        }
        if (
          normalizedSearch &&
          !line.description.toLowerCase().includes(normalizedSearch) &&
          !(line.paymentMethodName ?? "").toLowerCase().includes(
            normalizedSearch,
          )
        ) {
          return false;
        }
        return true;
      });

      const totalItems = filteredLines.length;
      const totalPages = totalItems === 0
        ? 0
        : Math.ceil(totalItems / query.pageSize);
      const offset = (query.page - 1) * query.pageSize;
      const pagedLines = filteredLines.slice(offset, offset + query.pageSize);
      const pagination: PaginationMeta = {
        page: query.page,
        pageSize: query.pageSize,
        totalItems,
        totalPages,
      };

      return {
        statement: {
          accountId,
          currencyCode: account.currencyCode.trim(),
          from: query.from ?? null,
          to: query.to ?? null,
          openingBalanceMinor: Number(openingBalance),
          closingBalanceMinor: Number(running),
          movements: pagedLines,
          pagination,
        },
        pagination,
      };
    });
  }

  // =========================================================================
  // Financial Entries (Income / Expense)
  // =========================================================================

  async listEntries(
    organizationId: string,
    userId: string,
    contextId: string,
    query: ListEntriesQuery,
  ): Promise<{ items: FinancialEntryDto[]; pagination: PaginationMeta }> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(tx, contextId, "entry:read");
      const today = await this.getContextTodayInTx(tx, contextId);

      const conditions = [
        eq(financialEntries.organizationId, tx.organizationId),
        eq(financialEntries.contextId, contextId),
      ];

      const dateCol = query.dateField === "competence"
        ? financialEntries.competenceDate
        : query.dateField === "settlement"
        ? financialEntries.lastSettlementDate
        : financialEntries.dueDate;

      if (query.from) conditions.push(gte(dateCol, query.from));
      if (query.to) conditions.push(lte(dateCol, query.to));
      if (query.entryKind) {
        conditions.push(eq(financialEntries.entryKind, query.entryKind));
      }
      if (query.categoryId) {
        conditions.push(eq(financialEntries.categoryId, query.categoryId));
      }
      if (query.subcategoryId) {
        conditions.push(
          eq(financialEntries.subcategoryId, query.subcategoryId),
        );
      }
      if (query.accountId) {
        conditions.push(
          eq(financialEntries.expectedAccountId, query.accountId),
        );
      }
      if (query.paymentMethodId) {
        conditions.push(
          or(
            eq(
              financialEntries.expectedPaymentMethodId,
              query.paymentMethodId,
            ),
            sql`EXISTS (
              SELECT 1 FROM ledger_movements lm
              WHERE lm.organization_id = ${tx.organizationId}
                AND lm.financial_entry_id = ${financialEntries.id}
                AND lm.movement_type = 'ENTRY_SETTLEMENT'
                AND lm.reversed_by_movement_id IS NULL
                AND lm.payment_method_id = ${query.paymentMethodId}::uuid
            )`,
          )!,
        );
      }
      if (query.search) {
        const pattern = `%${query.search}%`;
        conditions.push(
          or(
            ilike(financialEntries.description, pattern),
            ilike(financialEntries.notes, pattern),
            sql`EXISTS (
              SELECT 1 FROM categories c
              WHERE c.organization_id = ${tx.organizationId}
                AND (c.id = ${financialEntries.categoryId} OR c.id = ${financialEntries.subcategoryId})
                AND c.name ILIKE ${pattern}
            )`,
            sql`EXISTS (
              SELECT 1 FROM account_payment_methods apm
              WHERE apm.organization_id = ${tx.organizationId}
                AND apm.id = ${financialEntries.expectedPaymentMethodId}
                AND apm.name ILIKE ${pattern}
            )`,
            sql`EXISTS (
              SELECT 1 FROM ledger_movements lm
              JOIN account_payment_methods apm ON apm.id = lm.payment_method_id
              WHERE lm.organization_id = ${tx.organizationId}
                AND lm.financial_entry_id = ${financialEntries.id}
                AND lm.reversed_by_movement_id IS NULL
                AND apm.name ILIKE ${pattern}
            )`,
          )!,
        );
      }

      const statuses = query.status ? parseEntryStatusFilter(query.status) : [];
      if (statuses.length > 0) {
        const hasOverdue = statuses.includes("OVERDUE");
        const statusPredicates = statuses.map((s) => {
          if (s === "OVERDUE") {
            return sql`${financialEntries.status} IN ('PLANNED', 'PENDING', 'PARTIALLY_SETTLED') AND ${financialEntries.dueDate} < ${today}`;
          }
          if (s === "PLANNED") {
            return sql`${financialEntries.status} = 'PLANNED' AND ${financialEntries.dueDate} >= ${today}`;
          }
          if (s === "PENDING" && hasOverdue) {
            return sql`${financialEntries.status} = 'PENDING' AND ${financialEntries.dueDate} >= ${today}`;
          }
          return eq(financialEntries.status, s);
        });
        if (statusPredicates.length === 1) {
          conditions.push(statusPredicates[0]);
        } else if (statusPredicates.length > 1) {
          conditions.push(or(...statusPredicates)!);
        }
      } else if (!query.includeIgnored) {
        conditions.push(ne(financialEntries.status, "IGNORED"));
      }

      const whereClause = and(...conditions);
      const offset = (query.page - 1) * query.pageSize;

      const [rows, countRows] = await Promise.all([
        tx.db
          .select()
          .from(financialEntries)
          .where(whereClause)
          .orderBy(
            desc(financialEntries.dueDate),
            desc(financialEntries.createdAt),
          )
          .limit(query.pageSize)
          .offset(offset),
        tx.db
          .select({ count: sql<number>`count(*)::int` })
          .from(financialEntries)
          .where(whereClause),
      ]);

      const totalItems = countRows[0]?.count ?? 0;
      const items = await this.enrichEntriesInTx(tx, rows, today);
      return {
        items,
        pagination: {
          page: query.page,
          pageSize: query.pageSize,
          totalItems,
          totalPages: totalItems === 0
            ? 0
            : Math.ceil(totalItems / query.pageSize),
        },
      };
    });
  }

  async getIgnoredSummary(
    organizationId: string,
    userId: string,
    contextId: string,
    query: IgnoredEntriesSummaryQuery,
  ): Promise<IgnoredEntriesSummaryDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(tx, contextId, "entry:read");

      const conditions = [
        eq(financialEntries.organizationId, tx.organizationId),
        eq(financialEntries.contextId, contextId),
        eq(financialEntries.status, "IGNORED"),
      ];

      const dateCol = query.dateField === "due"
        ? financialEntries.dueDate
        : financialEntries.competenceDate;

      if (query.from) conditions.push(gte(dateCol, query.from));
      if (query.to) conditions.push(lte(dateCol, query.to));
      if (query.entryKind) {
        conditions.push(eq(financialEntries.entryKind, query.entryKind));
      }
      if (query.categoryId) {
        conditions.push(eq(financialEntries.categoryId, query.categoryId));
      }
      if (query.subcategoryId) {
        conditions.push(
          eq(financialEntries.subcategoryId, query.subcategoryId),
        );
      }
      if (query.accountId) {
        conditions.push(
          eq(financialEntries.expectedAccountId, query.accountId),
        );
      }
      if (query.paymentMethodId) {
        conditions.push(
          eq(financialEntries.expectedPaymentMethodId, query.paymentMethodId),
        );
      }
      if (query.dreEligibleOnly) {
        conditions.push(eq(financialEntries.dreEligible, true));
      }
      if (query.search) {
        const pattern = `%${query.search}%`;
        conditions.push(
          or(
            ilike(financialEntries.description, pattern),
            ilike(financialEntries.notes, pattern),
            sql`EXISTS (
              SELECT 1 FROM categories c
              WHERE c.organization_id = ${tx.organizationId}
                AND (c.id = ${financialEntries.categoryId} OR c.id = ${financialEntries.subcategoryId})
                AND c.name ILIKE ${pattern}
            )`,
            sql`EXISTS (
              SELECT 1 FROM account_payment_methods apm
              WHERE apm.organization_id = ${tx.organizationId}
                AND apm.id = ${financialEntries.expectedPaymentMethodId}
                AND apm.name ILIKE ${pattern}
            )`,
          )!,
        );
      }

      const rows = await tx.db
        .select({
          currencyCode: financialEntries.currencyCode,
          plannedAmountMinor: financialEntries.plannedAmountMinor,
        })
        .from(financialEntries)
        .where(and(...conditions));

      const grouped = new Map<
        string,
        { count: number; totalPlannedMinor: bigint }
      >();
      let totalCount = 0;

      for (const row of rows) {
        const code = row.currencyCode.trim();
        const curr = grouped.get(code) ?? { count: 0, totalPlannedMinor: 0n };
        curr.count += 1;
        curr.totalPlannedMinor += row.plannedAmountMinor;
        grouped.set(code, curr);
        totalCount += 1;
      }

      const byCurrency = Array.from(grouped.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([currencyCode, stats]) => ({
          currencyCode,
          count: stats.count,
          totalPlannedMinor: Number(stats.totalPlannedMinor),
        }));

      return { totalCount, byCurrency };
    });
  }

  async getClassificationPrefill(
    organizationId: string,
    userId: string,
    contextId: string,
    query: EntryClassificationPrefillQuery,
  ): Promise<EntryClassificationPrefillResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(tx, contextId, "entry:read");
      const today = await this.getContextTodayInTx(tx, contextId);
      return await loadClassificationPrefillInTx(tx, {
        contextId,
        query,
        enrichEntries: (rows) => this.enrichEntriesInTx(tx, rows, today),
        auditAnomalousAccess: (entityType, entityId) =>
          this.audit.recordSecurityEvent({
            organizationId: tx.organizationId,
            actorUserId: tx.userId,
            action: "ANOMALOUS_RESOURCE_ACCESS",
            entityType,
            entityId,
          }),
        revenueIndexationPort: this.revenueIndexationPort,
      });
    });
  }

  async createEntryInTx(
    tx: TenantTransaction,
    contextId: string,
    input: CreateEntryRequest,
    warningsOut?: FinancialWarning[],
  ): Promise<FinancialEntryDto> {
    if (input.isUnplannedExtra && input.matchPendingEntryId) {
      throw new DomainInvariantError(
        "Não é possível combinar lançamento extra com baixa de previsão existente.",
        "VALIDATION_ERROR",
      );
    }

    if (input.matchPendingEntryId) {
      await this.authz.requireContextPermission(tx, contextId, "entry:settle");
      if (!input.immediateSettlement) {
        throw new DomainInvariantError(
          "Informe os dados de liquidação para dar baixa na previsão selecionada.",
          "VALIDATION_ERROR",
        );
      }
      const matched = await this.findEntryOrAuditAnomaly(
        tx,
        input.matchPendingEntryId,
        true,
      );
      if (matched.contextId !== contextId) {
        throw new DomainInvariantError(
          "A previsão selecionada não pertence ao perfil financeiro atual.",
          "VALIDATION_ERROR",
        );
      }
      if (matched.entryKind !== input.entryKind) {
        throw new DomainInvariantError(
          "A previsão selecionada possui tipo diferente (Receita/Despesa) do lançamento informado.",
          "VALIDATION_ERROR",
        );
      }
      if (
        matched.status !== "PLANNED" &&
        matched.status !== "PENDING" &&
        matched.status !== "PARTIALLY_SETTLED"
      ) {
        throw new DomainInvariantError(
          "Esta previsão já foi liquidada, cancelada ou ignorada por outra operação.",
          "IMMUTABLE_SETTLED_ENTRY",
        );
      }
      const settled = await this.settleEntryInTx(
        tx,
        matched.id,
        {
          accountId: input.immediateSettlement.accountId,
          paymentMethodId: input.immediateSettlement.paymentMethodId ?? null,
          amountMinor: input.immediateSettlement.settledAmountMinor,
          settlementDate: input.immediateSettlement.settlementDate,
          mode: input.settlementMode ?? "FINAL",
          exchangeRateOverride: input.immediateSettlement.exchangeRateOverride,
          notes: input.notes?.trim() || undefined,
        },
        warningsOut,
      );
      return settled.entry;
    }

    const currencyCode = CurrencyRegistry.get(input.currencyCode).code;
    const amountMode = input.amountMode ?? "FIXED";
    const isUnplannedExtra = Boolean(input.isUnplannedExtra);

    if (isUnplannedExtra) {
      if (!input.immediateSettlement) {
        throw new DomainInvariantError(
          "Lançamento extra exige liquidação imediata (pago/recebido).",
          "VALIDATION_ERROR",
        );
      }
      if (amountMode === "PERCENTAGE_OF_REVENUE") {
        throw new DomainInvariantError(
          "Lançamento extra não pode ser vinculado a percentual sobre receita.",
          "VALIDATION_ERROR",
        );
      }
    } else if (amountMode === "FIXED") {
      if (input.plannedAmountMinor === undefined) {
        throw new DomainInvariantError(
          "Informe o valor planejado do lançamento.",
          "VALIDATION_ERROR",
        );
      }
      Money.fromMinor(input.plannedAmountMinor, currencyCode);
    } else if (input.entryKind !== "EXPENSE" || !input.indexation) {
      throw new DomainInvariantError(
        "Apenas despesas podem ser vinculadas a percentual sobre receita.",
        "INDEXED_TARGET_MUST_BE_INCOME",
      );
    }

    await this.authz.requireContextPermission(tx, contextId, "entry:create");
    const today = await this.getContextTodayInTx(tx, contextId);

    const catNames = await this.validateCategoryForEntryInTx(
      tx,
      contextId,
      input.entryKind,
      input.categoryId,
      input.subcategoryId ?? null,
    );
    if (isUnplannedExtra && input.subcategoryId) {
      const allowMultiple = await loadSubcategoryMultipleAllowedInTx(
        tx,
        input.subcategoryId,
      );
      if (!allowMultiple) {
        throw new DomainInvariantError(
          "Lançamento extra não pode ser criado em uma subcategoria (limite de 1 lançamento por mês). Utilize pagamento complementar ou lance na categoria raiz Geral.",
          "SUBCATEGORY_MONTHLY_ENTRY_EXISTS",
        );
      }
    }
    await assertSubcategoryMonthlySlotAvailableInTx(tx, {
      contextId,
      entryKind: input.entryKind,
      subcategoryId: input.subcategoryId ?? null,
      competenceMonth: input.competenceDate.slice(0, 7),
      subcategoryName: catNames.subcategoryName ?? undefined,
    });
    await validateCostCenterInContextInTx(
      tx,
      contextId,
      input.costCenterId ?? null,
    );

    if (input.expectedAccountId) {
      await this.ensureAccountActiveInContextInTx(
        tx,
        input.expectedAccountId,
        contextId,
      );
    }
    const validatedExpectedPm = await resolveOptionalExpectedPaymentMethodInTx(
      tx,
      {
        contextId,
        expectedAccountId: input.expectedAccountId ?? null,
        expectedPaymentMethodId: input.expectedPaymentMethodId ?? null,
      },
    );

    const rawDesc = input.description?.trim() ?? "";
    const isDescriptionAutoDerived = rawDesc.length === 0;
    const effectiveDescription = isDescriptionAutoDerived
      ? deriveEntryDescription(catNames.categoryName, catNames.subcategoryName)
      : rawDesc;

    const entryId = generateUuidV7();
    let plannedAmountMinor = isUnplannedExtra
      ? 0n
      : amountMode === "FIXED"
      ? BigInt(input.plannedAmountMinor!)
      : 0n;
    const effectiveInitialStatus = isUnplannedExtra
      ? "PENDING"
      : input.initialStatus;
    let lastComputedBaseMinor: bigint | null = null;
    let lastComputedAt: Date | null = null;

    if (amountMode === "PERCENTAGE_OF_REVENUE" && input.indexation) {
      if (!this.revenueIndexationPort) {
        throw new DomainInvariantError(
          "Serviço de indexação de receitas indisponível.",
        );
      }
      const calc = await this.revenueIndexationPort
        .validateAndComputeForEntryInTx(tx, {
          contextId,
          entryKind: input.entryKind,
          currencyCode,
          competenceDate: input.competenceDate,
          indexation: input.indexation,
          selfEntryId: entryId,
        });
      plannedAmountMinor = calc.computedAmountMinor;
      lastComputedBaseMinor = calc.baseAmountMinor;
      lastComputedAt = new Date();
      if (warningsOut) warningsOut.push(...calc.warnings);
    }

    const cycleCheck = this.closedCycleGuard
      ? await this.closedCycleGuard.assertPeriodWritable(tx, {
        contextId,
        competenceDate: input.competenceDate,
        overrideReason: input.closedCycleOverrideReason,
        entityType: "financial_entry",
        entityId: entryId,
        actionSummary: "Criação de lançamento financeiro",
        afterState: {
          entryKind: input.entryKind,
          plannedAmountMinor: Number(plannedAmountMinor),
          amountMode,
          competenceDate: input.competenceDate,
        },
      })
      : { isClosedCycle: false, cycleId: null };

    const [created] = await tx.db
      .insert(financialEntries)
      .values({
        id: entryId,
        organizationId: tx.organizationId,
        contextId,
        entryKind: input.entryKind,
        originType: "MANUAL",
        description: effectiveDescription,
        isDescriptionAutoDerived,
        notes: input.notes ?? null,
        currencyCode,
        plannedAmountMinor,
        settledAmountMinor: 0n,
        categoryId: input.categoryId,
        subcategoryId: input.subcategoryId ?? null,
        costCenterId: input.costCenterId ?? null,
        expectedAccountId: input.expectedAccountId ?? null,
        expectedPaymentMethodId: validatedExpectedPm?.id ?? null,
        competenceDate: input.competenceDate,
        dueDate: input.dueDate,
        status: effectiveInitialStatus,
        dreEligible: true,
        annualCycleId: cycleCheck.cycleId,
        closedCycleOverrideReason: cycleCheck.isClosedCycle
          ? (input.closedCycleOverrideReason?.trim() ?? null)
          : null,
        amountMode,
        indexPercentageBps: amountMode === "PERCENTAGE_OF_REVENUE"
          ? input.indexation!.percentageBps
          : null,
        indexTargetType: amountMode === "PERCENTAGE_OF_REVENUE"
          ? input.indexation!.targetType
          : null,
        indexBaseEntryId: amountMode === "PERCENTAGE_OF_REVENUE"
          ? (input.indexation!.baseEntryId ?? null)
          : null,
        indexBaseRecurrenceRuleId: amountMode === "PERCENTAGE_OF_REVENUE"
          ? (input.indexation!.baseRecurrenceRuleId ?? null)
          : null,
        indexBaseCategoryId: amountMode === "PERCENTAGE_OF_REVENUE"
          ? (input.indexation!.baseCategoryId ?? null)
          : null,
        indexBaseSubcategoryId: amountMode === "PERCENTAGE_OF_REVENUE"
          ? (input.indexation!.baseSubcategoryId ?? null)
          : null,
        lastComputedBaseMinor,
        lastComputedAt,
        createdByUserId: tx.userId,
      })
      .returning();

    let finalEntry = created;

    if (input.immediateSettlement) {
      await this.authz.requireContextPermission(
        tx,
        contextId,
        "entry:settle",
      );
      const immPmId = input.immediateSettlement.paymentMethodId !== undefined
        ? input.immediateSettlement.paymentMethodId
        : (input.immediateSettlement.accountId ===
            (input.expectedAccountId ?? null)
          ? (validatedExpectedPm?.id ?? null)
          : null);
      const settled = await this.applySettlementInTx(tx, finalEntry, {
        accountId: input.immediateSettlement.accountId,
        paymentMethodId: immPmId,
        amountMinor: input.immediateSettlement.settledAmountMinor,
        settlementDate: input.immediateSettlement.settlementDate,
        mode: "FINAL",
        exchangeRateOverride: input.immediateSettlement.exchangeRateOverride,
      });
      finalEntry = settled.rawEntry;
    }

    if (finalEntry.entryKind === "INCOME" && this.revenueIndexationPort) {
      const cascadeWarnings = await this.revenueIndexationPort
        .recalculateForRevenueMutationInTx(
          tx,
          [extractAffectedScopeFromEntry(finalEntry)],
          { triggerEntryId: finalEntry.id },
        );
      if (warningsOut) warningsOut.push(...cascadeWarnings);
    }

    await this.audit.log(tx, {
      contextId,
      action: "ENTRY_CREATED",
      entityType: "financial_entry",
      entityId: entryId,
      afterState: {
        entryKind: input.entryKind,
        amountMode,
        ...(isUnplannedExtra ? { isUnplannedExtra: true } : {}),
        ...(amountMode === "PERCENTAGE_OF_REVENUE" && input.indexation
          ? {
            percentageBps: input.indexation.percentageBps,
            targetType: input.indexation.targetType,
            baseEntryId: input.indexation.baseEntryId ?? null,
            baseRecurrenceRuleId: input.indexation.baseRecurrenceRuleId ?? null,
            baseCategoryId: input.indexation.baseCategoryId ?? null,
            baseSubcategoryId: input.indexation.baseSubcategoryId ?? null,
          }
          : {}),
        plannedAmountMinor: Number(finalEntry.plannedAmountMinor),
        settledAmountMinor: Number(finalEntry.settledAmountMinor),
        status: finalEntry.status,
      },
    });

    return await this.enrichSingleEntryInTx(tx, finalEntry, today);
  }

  async createEntry(
    organizationId: string,
    userId: string,
    contextId: string,
    input: CreateEntryRequest,
  ): Promise<{ entry: FinancialEntryDto; warnings: FinancialWarning[] }> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const warnings: FinancialWarning[] = [];
      const entry = await this.createEntryInTx(tx, contextId, input, warnings);
      if (input.immediateSettlement && this.uncoveredEvaluator) {
        const uncovered = await this.uncoveredEvaluator.evaluateContextInTx(
          tx,
          contextId,
        );
        warnings.push(...uncovered);
      }
      return { entry, warnings };
    });
  }

  async updateEntry(
    organizationId: string,
    userId: string,
    entryId: string,
    input: UpdateEntryRequest,
  ): Promise<{ entry: FinancialEntryDto; warnings: FinancialWarning[] }> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const existing = await this.findEntryOrAuditAnomaly(tx, entryId, true);
      await this.authz.requireContextPermission(
        tx,
        existing.contextId,
        "entry:update",
      );

      if (existing.status === "CANCELLED") {
        throw new DomainInvariantError(
          "Não é possível editar um lançamento cancelado.",
        );
      }
      if (existing.status === "IGNORED") {
        throw new DomainInvariantError(
          "Não é possível editar uma previsão ignorada. Restaure-a antes de editar.",
        );
      }

      const nextEntryKind = (input.entryKind ?? existing.entryKind) as
        | "INCOME"
        | "EXPENSE";
      const nextCurrencyCode = input.currencyCode
        ? CurrencyRegistry.get(input.currencyCode).code
        : existing.currencyCode.trim();

      if (
        existing.settledAmountMinor > 0n &&
        ((input.amountMode !== undefined &&
          input.amountMode !== existing.amountMode) ||
          input.indexation !== undefined ||
          (input.entryKind !== undefined &&
            input.entryKind !== existing.entryKind) ||
          (input.currencyCode !== undefined &&
            nextCurrencyCode !== existing.currencyCode.trim()))
      ) {
        throw new DomainInvariantError(
          "Lançamentos com liquidação ativa não podem alterar tipo, moeda ou fórmula percentual.",
          "IMMUTABLE_SETTLED_ENTRY",
        );
      }

      if (
        nextEntryKind === "INCOME" &&
        (input.amountMode === "PERCENTAGE_OF_REVENUE" || input.indexation)
      ) {
        throw new DomainInvariantError(
          "Apenas despesas podem ser vinculadas a percentual sobre receita.",
          "INDEXED_TARGET_MUST_BE_INCOME",
        );
      }

      const nextCategoryId = input.categoryId ?? existing.categoryId;
      const nextSubcategoryId = input.subcategoryId !== undefined
        ? input.subcategoryId
        : existing.subcategoryId;

      const catNames = await this.validateCategoryForEntryInTx(
        tx,
        existing.contextId,
        nextEntryKind,
        nextCategoryId,
        nextSubcategoryId,
      );

      if (input.costCenterId !== undefined && input.costCenterId !== null) {
        await validateCostCenterInContextInTx(
          tx,
          existing.contextId,
          input.costCenterId,
        );
      }

      const nextExpectedAccountId = input.expectedAccountId !== undefined
        ? input.expectedAccountId
        : existing.expectedAccountId;
      if (
        input.expectedAccountId !== undefined &&
        input.expectedAccountId !== null
      ) {
        await this.ensureAccountActiveInContextInTx(
          tx,
          input.expectedAccountId,
          existing.contextId,
        );
      }

      let nextExpectedPaymentMethodId = existing.expectedPaymentMethodId;
      if (input.expectedPaymentMethodId !== undefined) {
        const pm = await resolveOptionalExpectedPaymentMethodInTx(tx, {
          contextId: existing.contextId,
          expectedAccountId: nextExpectedAccountId,
          expectedPaymentMethodId: input.expectedPaymentMethodId,
        });
        nextExpectedPaymentMethodId = pm?.id ?? null;
      } else if (
        input.expectedAccountId !== undefined &&
        input.expectedAccountId !== existing.expectedAccountId
      ) {
        nextExpectedPaymentMethodId = null;
      }

      if (input.plannedAmountMinor !== undefined) {
        Money.fromMinor(input.plannedAmountMinor, nextCurrencyCode);
      }

      const nextCompetenceDate = input.competenceDate ??
        existing.competenceDate;

      if (
        nextSubcategoryId &&
        (nextSubcategoryId !== existing.subcategoryId ||
          nextEntryKind !== existing.entryKind ||
          nextCompetenceDate.slice(0, 7) !==
            existing.competenceDate.slice(0, 7))
      ) {
        await assertSubcategoryMonthlySlotAvailableInTx(tx, {
          contextId: existing.contextId,
          entryKind: nextEntryKind,
          subcategoryId: nextSubcategoryId,
          competenceMonth: nextCompetenceDate.slice(0, 7),
          excludeEntryId: existing.id,
          subcategoryName: catNames.subcategoryName ?? undefined,
        });
      }

      const nextAmountMode = (input.amountMode ?? existing.amountMode) as
        | "FIXED"
        | "PERCENTAGE_OF_REVENUE";

      let nextPlannedAmountMinor = input.plannedAmountMinor !== undefined
        ? BigInt(input.plannedAmountMinor)
        : existing.plannedAmountMinor;
      let nextIndexPercentageBps = existing.indexPercentageBps;
      let nextIndexTargetType = existing.indexTargetType;
      let nextIndexBaseEntryId = existing.indexBaseEntryId;
      let nextIndexBaseRecurrenceRuleId = existing.indexBaseRecurrenceRuleId;
      let nextIndexBaseCategoryId = existing.indexBaseCategoryId;
      let nextIndexBaseSubcategoryId = existing.indexBaseSubcategoryId;
      let nextLastComputedBaseMinor = existing.lastComputedBaseMinor;
      let nextLastComputedAt = existing.lastComputedAt;
      const warnings: FinancialWarning[] = [];

      if (
        nextEntryKind === "EXPENSE" &&
        existing.settledAmountMinor === 0n
      ) {
        if (nextAmountMode === "PERCENTAGE_OF_REVENUE") {
          const spec: ExpenseIndexationInput | null = input.indexation
            ? input.indexation
            : existing.indexPercentageBps && existing.indexTargetType
            ? {
              percentageBps: existing.indexPercentageBps,
              targetType: existing
                .indexTargetType as ExpenseIndexationInput["targetType"],
              baseEntryId: existing.indexBaseEntryId,
              baseRecurrenceRuleId: existing.indexBaseRecurrenceRuleId,
              baseCategoryId: existing.indexBaseCategoryId,
              baseSubcategoryId: existing.indexBaseSubcategoryId,
            }
            : null;
          if (!spec) {
            throw new DomainInvariantError(
              "Informe o percentual e a receita base vinculada.",
              "INDEXED_TARGET_MUST_BE_INCOME",
            );
          }
          if (!this.revenueIndexationPort) {
            throw new DomainInvariantError(
              "Serviço de indexação de receitas indisponível.",
            );
          }
          const calc = await this.revenueIndexationPort
            .validateAndComputeForEntryInTx(tx, {
              contextId: existing.contextId,
              entryKind: "EXPENSE",
              currencyCode: nextCurrencyCode,
              competenceDate: nextCompetenceDate,
              indexation: spec,
              selfEntryId: entryId,
            });
          nextPlannedAmountMinor = calc.computedAmountMinor;
          nextIndexPercentageBps = spec.percentageBps;
          nextIndexTargetType = spec.targetType;
          nextIndexBaseEntryId = spec.baseEntryId ?? null;
          nextIndexBaseRecurrenceRuleId = spec.baseRecurrenceRuleId ?? null;
          nextIndexBaseCategoryId = spec.baseCategoryId ?? null;
          nextIndexBaseSubcategoryId = spec.baseSubcategoryId ?? null;
          nextLastComputedBaseMinor = calc.baseAmountMinor;
          nextLastComputedAt = new Date();
          warnings.push(...calc.warnings);
        } else if (existing.amountMode === "PERCENTAGE_OF_REVENUE") {
          // Converting from PERCENTAGE_OF_REVENUE back to FIXED
          nextIndexPercentageBps = null;
          nextIndexTargetType = null;
          nextIndexBaseEntryId = null;
          nextIndexBaseRecurrenceRuleId = null;
          nextIndexBaseCategoryId = null;
          nextIndexBaseSubcategoryId = null;
          nextLastComputedBaseMinor = null;
          nextLastComputedAt = null;
        }
      }

      let nextDescription = existing.description;
      let nextIsDescriptionAutoDerived = existing.isDescriptionAutoDerived;
      if (input.description !== undefined) {
        const trimmed = input.description?.trim() ?? "";
        if (trimmed.length === 0) {
          nextDescription = deriveEntryDescription(
            catNames.categoryName,
            catNames.subcategoryName,
          );
          nextIsDescriptionAutoDerived = true;
        } else {
          nextDescription = trimmed;
          nextIsDescriptionAutoDerived = false;
        }
      } else if (
        input.autoDeriveDescription === true ||
        (existing.isDescriptionAutoDerived &&
          (input.categoryId !== undefined || input.subcategoryId !== undefined))
      ) {
        nextDescription = deriveEntryDescription(
          catNames.categoryName,
          catNames.subcategoryName,
        );
        nextIsDescriptionAutoDerived = true;
      }

      if (this.closedCycleGuard) {
        await this.closedCycleGuard.assertPeriodWritable(tx, {
          contextId: existing.contextId,
          competenceDate: existing.competenceDate,
          overrideReason: input.closedCycleOverrideReason,
          entityType: "financial_entry",
          entityId: entryId,
          actionSummary: "Alteração de lançamento financeiro",
          beforeState: {
            plannedAmountMinor: Number(existing.plannedAmountMinor),
            competenceDate: existing.competenceDate,
            description: existing.description,
          },
          afterState: {
            plannedAmountMinor: Number(nextPlannedAmountMinor),
            competenceDate: nextCompetenceDate,
            description: nextDescription,
          },
        });

        if (
          input.competenceDate &&
          input.competenceDate !== existing.competenceDate
        ) {
          await this.closedCycleGuard.assertPeriodWritable(tx, {
            contextId: existing.contextId,
            competenceDate: input.competenceDate,
            overrideReason: input.closedCycleOverrideReason,
            entityType: "financial_entry",
            entityId: entryId,
            actionSummary:
              "Movimentação de competência de lançamento para ciclo fechado",
            beforeState: { competenceDate: existing.competenceDate },
            afterState: { competenceDate: input.competenceDate },
          });
        }
      }

      const [updated] = await tx.db
        .update(financialEntries)
        .set({
          entryKind: nextEntryKind,
          currencyCode: nextCurrencyCode,
          description: nextDescription,
          isDescriptionAutoDerived: nextIsDescriptionAutoDerived,
          plannedAmountMinor: nextPlannedAmountMinor,
          amountMode: nextAmountMode,
          indexPercentageBps: nextIndexPercentageBps,
          indexTargetType: nextIndexTargetType,
          indexBaseEntryId: nextIndexBaseEntryId,
          indexBaseRecurrenceRuleId: nextIndexBaseRecurrenceRuleId,
          indexBaseCategoryId: nextIndexBaseCategoryId,
          indexBaseSubcategoryId: nextIndexBaseSubcategoryId,
          lastComputedBaseMinor: nextLastComputedBaseMinor,
          lastComputedAt: nextLastComputedAt,
          categoryId: nextCategoryId,
          subcategoryId: nextSubcategoryId,
          costCenterId: input.costCenterId !== undefined
            ? input.costCenterId
            : existing.costCenterId,
          expectedAccountId: nextExpectedAccountId,
          expectedPaymentMethodId: nextExpectedPaymentMethodId,
          competenceDate: nextCompetenceDate,
          dueDate: input.dueDate ?? existing.dueDate,
          notes: input.notes !== undefined ? input.notes : existing.notes,
          status: input.status && existing.settledAmountMinor === 0n
            ? input.status
            : existing.status,
          closedCycleOverrideReason: input.closedCycleOverrideReason?.trim() ??
            existing.closedCycleOverrideReason,
          updatedAt: new Date(),
        })
        .where(eq(financialEntries.id, entryId))
        .returning();

      const incomeAffectsIndexation =
        (existing.entryKind === "INCOME" || updated.entryKind === "INCOME") && (
          existing.entryKind !== updated.entryKind ||
          existing.currencyCode.trim() !== updated.currencyCode.trim() ||
          existing.plannedAmountMinor !== updated.plannedAmountMinor ||
          existing.competenceDate !== updated.competenceDate ||
          existing.categoryId !== updated.categoryId ||
          existing.subcategoryId !== updated.subcategoryId
        );

      if (incomeAffectsIndexation && this.revenueIndexationPort) {
        const cascadeWarnings = await this.revenueIndexationPort
          .recalculateForRevenueMutationInTx(
            tx,
            [
              extractAffectedScopeFromEntry(existing),
              extractAffectedScopeFromEntry(updated),
            ],
            { triggerEntryId: updated.id },
          );
        warnings.push(...cascadeWarnings);
      }

      await this.audit.log(tx, {
        contextId: existing.contextId,
        action: "ENTRY_UPDATED",
        entityType: "financial_entry",
        entityId: entryId,
        beforeState: {
          plannedAmountMinor: Number(existing.plannedAmountMinor),
          amountMode: existing.amountMode,
          description: existing.description,
        },
        afterState: {
          plannedAmountMinor: Number(updated.plannedAmountMinor),
          amountMode: updated.amountMode,
          description: updated.description,
        },
      });

      const today = await this.getContextTodayInTx(tx, existing.contextId);
      const entry = await this.enrichSingleEntryInTx(tx, updated, today);
      return { entry, warnings };
    });
  }

  async settleEntryInTx(
    tx: TenantTransaction,
    entryId: string,
    input: SettleEntryRequest,
    warningsOut?: FinancialWarning[],
  ): Promise<SettleEntryResponse> {
    const entryRows = await tx.db
      .select()
      .from(financialEntries)
      .where(
        and(
          eq(financialEntries.id, entryId),
          eq(financialEntries.organizationId, tx.organizationId),
        ),
      )
      .for("update");

    const entry = entryRows[0];
    if (!entry) {
      await this.audit.recordSecurityEvent({
        organizationId: tx.organizationId,
        actorUserId: tx.userId,
        action: "ANOMALOUS_RESOURCE_ACCESS",
        entityType: "financial_entry",
        entityId: entryId,
      });
      throw new ResourceNotFoundError(
        "Lançamento financeiro não encontrado.",
      );
    }

    await this.authz.requireContextPermission(
      tx,
      entry.contextId,
      "entry:settle",
    );
    // Explicit PD-05 / ADR-009 exception: normal cash settlement of open obligations
    // from a CLOSED cycle is permitted with `entry:settle` (no ClosedCycleGuard block).
    const applied = await this.applySettlementInTx(tx, entry, input);
    const today = await this.getContextTodayInTx(tx, entry.contextId);

    // If this settled the final open installment of a limited commitment, mark it SETTLED
    if (
      applied.rawEntry.commitmentId &&
      applied.rawEntry.status === "SETTLED"
    ) {
      const remainingOpen = await tx.db
        .select({ id: financialEntries.id })
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            eq(
              financialEntries.commitmentId,
              applied.rawEntry.commitmentId,
            ),
            inArray(financialEntries.status, [
              "PLANNED",
              "PENDING",
              "PARTIALLY_SETTLED",
            ]),
          ),
        )
        .limit(1);
      if (remainingOpen.length === 0) {
        await tx.db
          .update(financialCommitments)
          .set({ status: "SETTLED", updatedAt: new Date() })
          .where(
            eq(financialCommitments.id, applied.rawEntry.commitmentId),
          );
      }
    }

    if (
      applied.rawEntry.entryKind === "INCOME" &&
      this.revenueIndexationPort
    ) {
      const cascadeWarnings = await this.revenueIndexationPort
        .recalculateForRevenueMutationInTx(
          tx,
          [extractAffectedScopeFromEntry(applied.rawEntry)],
          { triggerEntryId: applied.rawEntry.id },
        );
      if (warningsOut) warningsOut.push(...cascadeWarnings);
    }

    const plannedMoney = Money.fromMinor(
      applied.rawEntry.plannedAmountMinor,
      applied.rawEntry.currencyCode.trim(),
    );
    const settledMoney = Money.fromMinor(
      applied.rawEntry.settledAmountMinor,
      applied.rawEntry.currencyCode.trim(),
    );
    const variance = Money.variance(plannedMoney, settledMoney);

    await this.audit.log(tx, {
      contextId: entry.contextId,
      action: "ENTRY_SETTLED",
      entityType: "financial_entry",
      entityId: entryId,
      beforeState: {
        settledAmountMinor: Number(entry.settledAmountMinor),
        status: entry.status,
      },
      afterState: {
        plannedAmountMinor: Number(applied.rawEntry.plannedAmountMinor),
        settledAmountMinor: Number(applied.rawEntry.settledAmountMinor),
        status: applied.rawEntry.status,
        movementId: applied.movement.id,
      },
    });

    const entryDto = await this.enrichSingleEntryInTx(
      tx,
      applied.rawEntry,
      today,
    );
    const pmNames = await loadPaymentMethodNamesByIdsInTx(tx, [
      applied.movement.paymentMethodId,
    ]);
    const movPmName = applied.movement.paymentMethodId
      ? (pmNames.get(applied.movement.paymentMethodId) ?? null)
      : null;

    return {
      entry: entryDto,
      movement: toMovementDto(applied.movement, movPmName),
      variance: {
        absoluteMinor: variance.absolute.toSafeNumber(),
        percentageBps: variance.percentageBps,
      },
    };
  }

  async settleEntry(
    organizationId: string,
    userId: string,
    entryId: string,
    input: SettleEntryRequest,
    idempotencyKey?: string,
  ): Promise<{
    status: number;
    body: SettleEntryResponse;
    warnings: FinancialWarning[];
  }> {
    const warnings: FinancialWarning[] = [];

    const result = await this.uow.withTenant(
      organizationId,
      userId,
      async (tx) => {
        const res = await executeIdempotent(
          tx,
          {
            idempotencyKey,
            method: "POST",
            path: `/api/v1/entries/${entryId}/settle`,
            payload: input,
            successStatus: 200,
          },
          () => this.settleEntryInTx(tx, entryId, input, warnings),
        );

        // Evaluate non-blocking recurrence deviation warning (RF-026, PD-06)
        if (
          this.deviationEvaluator &&
          res.body.entry.recurrenceRuleId &&
          res.body.entry.status === "SETTLED"
        ) {
          const deviation = await this.deviationEvaluator
            .evaluatePendingDeviationByRuleIdInTx(
              tx,
              res.body.entry.recurrenceRuleId,
            );
          if (deviation) {
            warnings.push({
              code: "RECURRENCE_DEVIATION_DETECTED",
              message: deviation.explanation,
              contextId: res.body.entry.contextId,
              metadata: {
                recurrenceRuleId: res.body.entry.recurrenceRuleId,
                direction: deviation.direction,
                recentAverageMinor: deviation.recentAverageMinor,
                ruleDefaultAmountMinor: deviation.ruleDefaultAmountMinor,
                deviationPercentBps: deviation.deviationPercentBps,
                suggestedAmountMinor: deviation.suggestedAmountMinor,
                sampleCount: deviation.sampleCount,
                effectiveFromDate: deviation.effectiveFromDate,
              },
            });
          }
        }

        if (this.uncoveredEvaluator) {
          const uncovered = await this.uncoveredEvaluator.evaluateContextInTx(
            tx,
            res.body.entry.contextId,
          );
          warnings.push(...uncovered);
        }

        return res;
      },
    );

    return { status: result.status, body: result.body, warnings };
  }

  async reverseEntryInTx(
    tx: TenantTransaction,
    entryId: string,
    input: ReverseEntryRequest,
    warningsOut?: FinancialWarning[],
    options?: ReverseEntryInTxOptions,
  ): Promise<
    { entry: FinancialEntryDto; reversalMovement: LedgerMovementDto }
  > {
    const entryRows = await tx.db
      .select()
      .from(financialEntries)
      .where(
        and(
          eq(financialEntries.id, entryId),
          eq(financialEntries.organizationId, tx.organizationId),
        ),
      )
      .for("update");

    const entry = entryRows[0];
    if (!entry) {
      await this.audit.recordSecurityEvent({
        organizationId: tx.organizationId,
        actorUserId: tx.userId,
        action: "ANOMALOUS_RESOURCE_ACCESS",
        entityType: "financial_entry",
        entityId: entryId,
      });
      throw new ResourceNotFoundError(
        "Lançamento financeiro não encontrado.",
      );
    }

    await this.authz.requireContextPermission(
      tx,
      entry.contextId,
      "entry:reverse",
    );

    const postReversalAction: PostReversalAction = input.postReversalAction ??
      "KEEP_OPEN";

    if (postReversalAction === "CANCEL") {
      await this.authz.requireContextPermission(
        tx,
        entry.contextId,
        "entry:cancel",
      );
    }

    const activeSettlements = await tx.db
      .select()
      .from(ledgerMovements)
      .where(
        and(
          eq(ledgerMovements.organizationId, tx.organizationId),
          eq(ledgerMovements.financialEntryId, entryId),
          eq(ledgerMovements.movementType, "ENTRY_SETTLEMENT"),
          isNull(ledgerMovements.reversedByMovementId),
        ),
      )
      .orderBy(
        desc(ledgerMovements.movementDate),
        desc(ledgerMovements.createdAt),
        desc(ledgerMovements.id),
      );

    const original = input.ledgerMovementId
      ? activeSettlements.find((m) => m.id === input.ledgerMovementId)
      : activeSettlements[0];

    if (!original) {
      throw new DomainInvariantError(
        "Nenhuma liquidação ativa encontrada para estorno.",
      );
    }

    // Recalculate active settled amount strictly in entry's currency before any write
    // so partial reversals with postReversalAction === "CANCEL" fail fast.
    const entryCurrency = entry.currencyCode.trim();
    const remainingSettlements = activeSettlements.filter(
      (m) => m.id !== original.id,
    );

    let nextSettled = 0n;
    for (const rem of remainingSettlements) {
      const remCurrency = rem.currencyCode.trim();
      if (remCurrency === entryCurrency) {
        nextSettled += rem.amountMinor;
      } else {
        const converted = convertMoney(
          Money.fromMinor(rem.amountMinor, remCurrency),
          entryCurrency,
          ExchangeRate.of(
            entryCurrency,
            remCurrency,
            rem.appliedExchangeRate,
          ),
        );
        nextSettled += converted.amountMinor;
      }
    }

    if (
      postReversalAction === "CANCEL" &&
      (remainingSettlements.length > 0 || nextSettled > 0n)
    ) {
      const reasonMsg = nextSettled > 0n
        ? `Este lançamento ainda terá ${
          Money.fromMinor(nextSettled, entryCurrency).format("pt-BR")
        } ${
          entry.entryKind === "INCOME" ? "recebidos" : "pagos"
        } após este estorno. Escolha 'Estornar e manter em aberto' ou estorne os demais ${
          entry.entryKind === "INCOME" ? "recebimentos" : "pagamentos"
        } antes.`
        : "Este lançamento ainda possui outra liquidação ativa registrada. Escolha 'Estornar e manter em aberto' ou estorne as demais liquidações antes.";

      throw new DomainInvariantError(
        reasonMsg,
        "BUSINESS_RULE_VIOLATION",
        [{
          field: "postReversalAction",
          code: "PARTIAL_REVERSAL_CANNOT_CANCEL",
          reason: reasonMsg,
        }],
      );
    }

    const cycleCheck = this.closedCycleGuard
      ? await this.closedCycleGuard.assertPeriodWritable(tx, {
        contextId: entry.contextId,
        competenceDate: entry.competenceDate,
        overrideReason: input.closedCycleOverrideReason,
        entityType: "financial_entry",
        entityId: entryId,
        actionSummary: postReversalAction === "CANCEL"
          ? "Estorno e cancelamento de lançamento financeiro"
          : "Estorno de lançamento financeiro",
        beforeState: {
          settledAmountMinor: Number(entry.settledAmountMinor),
          status: entry.status,
          lastSettlementDate: entry.lastSettlementDate,
        },
        afterState: {
          reason: input.reason,
          postReversalAction,
          status: postReversalAction === "CANCEL" ? "CANCELLED" : undefined,
        },
      })
      : { isClosedCycle: false, cycleId: null };

    const reversalId = generateUuidV7();
    const oppositeDirection = original.direction === "IN" ? "OUT" : "IN";
    const today = await this.getContextTodayInTx(tx, entry.contextId);
    const now = this.clock.now();

    const [reversalMovement] = await tx.db
      .insert(ledgerMovements)
      .values({
        id: reversalId,
        organizationId: tx.organizationId,
        contextId: entry.contextId,
        accountId: original.accountId,
        movementType: "REVERSAL",
        direction: oppositeDirection,
        amountMinor: original.amountMinor,
        currencyCode: original.currencyCode,
        baseAmountMinor: original.baseAmountMinor,
        baseCurrencyCode: original.baseCurrencyCode,
        appliedExchangeRate: original.appliedExchangeRate,
        movementDate: today,
        financialEntryId: entryId,
        reversesMovementId: original.id,
        paymentMethodId: original.paymentMethodId ?? null,
        description: `Estorno: ${entry.description} (${input.reason})`,
        createdByUserId: tx.userId,
      })
      .returning();

    // Trigger allows updating reversedByMovementId exactly once from NULL -> UUID
    await tx.db
      .update(ledgerMovements)
      .set({ reversedByMovementId: reversalId })
      .where(eq(ledgerMovements.id, original.id));

    const nextLastSettlementDate =
      remainingSettlements.length === 0 || nextSettled === 0n
        ? null
        : remainingSettlements[0].movementDate;

    const nextStatus: EntryStatus = postReversalAction === "CANCEL"
      ? "CANCELLED"
      : nextSettled === 0n
      ? "PENDING"
      : nextSettled >= entry.plannedAmountMinor
      ? "SETTLED"
      : "PARTIALLY_SETTLED";

    const [updatedEntry] = await tx.db
      .update(financialEntries)
      .set({
        settledAmountMinor: nextSettled,
        lastSettlementDate: nextLastSettlementDate,
        status: nextStatus,
        ...(postReversalAction === "CANCEL"
          ? {
            cancelledAt: now,
            cancelledByUserId: tx.userId,
            cancellationReason: input.reason,
          }
          : {}),
        ...(cycleCheck.isClosedCycle && input.closedCycleOverrideReason
          ? {
            closedCycleOverrideReason: input.closedCycleOverrideReason.trim(),
          }
          : {}),
        updatedAt: now,
      })
      .where(eq(financialEntries.id, entryId))
      .returning();

    let finalUpdatedEntry = updatedEntry;

    if (this.revenueIndexationPort) {
      if (updatedEntry.entryKind === "INCOME") {
        const cascadeWarnings = await this.revenueIndexationPort
          .recalculateForRevenueMutationInTx(
            tx,
            [extractAffectedScopeFromEntry(updatedEntry)],
            { triggerEntryId: updatedEntry.id },
          );
        if (warningsOut) warningsOut.push(...cascadeWarnings);
      } else if (updatedEntry.amountMode === "PERCENTAGE_OF_REVENUE") {
        const revWarnings = await this.revenueIndexationPort
          .resolveExpenseReverseInTx(tx, updatedEntry.id);
        if (warningsOut) warningsOut.push(...revWarnings);
        const [reloaded] = await tx.db
          .select()
          .from(financialEntries)
          .where(eq(financialEntries.id, updatedEntry.id))
          .limit(1);
        if (reloaded) finalUpdatedEntry = reloaded;
      }
    }

    await this.audit.log(tx, {
      contextId: entry.contextId,
      action: "ENTRY_REVERSED",
      entityType: "financial_entry",
      entityId: entryId,
      beforeState: {
        settledAmountMinor: Number(entry.settledAmountMinor),
        status: entry.status,
        lastSettlementDate: entry.lastSettlementDate,
      },
      afterState: {
        settledAmountMinor: Number(nextSettled),
        status: nextStatus,
        lastSettlementDate: nextLastSettlementDate,
        reversalMovementId: reversalId,
        postReversalAction,
      },
      metadata: {
        reason: input.reason,
        reversedMovementId: original.id,
        postReversalAction,
      },
    });

    if (postReversalAction === "CANCEL") {
      await this.audit.log(tx, {
        contextId: entry.contextId,
        action: "ENTRY_CANCELLED",
        entityType: "financial_entry",
        entityId: entryId,
        beforeState: {
          status: entry.status,
          settledAmountMinor: Number(entry.settledAmountMinor),
        },
        afterState: {
          status: "CANCELLED",
          reason: input.reason,
        },
        metadata: {
          triggeredByReversalMovementId: reversalId,
          reversedMovementId: original.id,
        },
      });
    }

    if (!options?.suppressLinkedReserveWarning && warningsOut) {
      const activeReserveRows = await tx.db
        .select({ id: reserveMovements.id })
        .from(reserveMovements)
        .where(
          and(
            eq(reserveMovements.organizationId, tx.organizationId),
            eq(reserveMovements.linkedEntryId, entryId),
            isNull(reserveMovements.reversedByMovementId),
          ),
        );
      if (activeReserveRows.length > 0) {
        warningsOut.push({
          code: "ENTRY_REVERSAL_LINKED_RESERVE",
          contextId: entry.contextId,
          message:
            "O estorno alterou apenas a conta bancária. A utilização de reserva financeira vinculada não foi desfeita automaticamente — revise-a na tela de Reservas.",
          metadata: {
            entryId: entry.id,
            activeReserveMovementCount: activeReserveRows.length,
          },
        });
      }
    }

    const entryDto = await this.enrichSingleEntryInTx(
      tx,
      finalUpdatedEntry,
      today,
    );

    return {
      entry: entryDto,
      reversalMovement: toMovementDto(reversalMovement),
    };
  }

  async reverseEntry(
    organizationId: string,
    userId: string,
    entryId: string,
    input: ReverseEntryRequest,
    idempotencyKey?: string,
  ): Promise<{
    status: number;
    body: { entry: FinancialEntryDto; reversalMovement: LedgerMovementDto };
    warnings: FinancialWarning[];
  }> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const res = await executeIdempotent(
        tx,
        {
          idempotencyKey,
          method: "POST",
          path: `/api/v1/entries/${entryId}/reverse`,
          payload: input,
          successStatus: 200,
        },
        async () => {
          const txWarnings: FinancialWarning[] = [];
          const inner = await this.reverseEntryInTx(
            tx,
            entryId,
            input,
            txWarnings,
          );
          return {
            entry: inner.entry,
            reversalMovement: inner.reversalMovement,
            warnings: txWarnings,
          };
        },
      );

      const warnings: FinancialWarning[] = [...res.body.warnings];
      if (this.uncoveredEvaluator) {
        const uncovered = await this.uncoveredEvaluator.evaluateContextInTx(
          tx,
          res.body.entry.contextId,
        );
        warnings.push(...uncovered);
      }

      return {
        status: res.status,
        body: {
          entry: res.body.entry,
          reversalMovement: res.body.reversalMovement,
        },
        warnings,
      };
    });
  }

  async cancelEntry(
    organizationId: string,
    userId: string,
    entryId: string,
    input: CancelEntryRequest,
  ): Promise<{ entry: FinancialEntryDto; warnings: FinancialWarning[] }> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const existing = await this.findEntryOrAuditAnomaly(tx, entryId, true);
      await this.authz.requireContextPermission(
        tx,
        existing.contextId,
        "entry:cancel",
      );

      if (existing.status === "CANCELLED") {
        throw new DomainInvariantError("Este lançamento já está cancelado.");
      }
      if (existing.status === "IGNORED") {
        throw new DomainInvariantError(
          "Esta previsão está ignorada. Restaure-a antes de cancelar definitivamente.",
        );
      }
      if (existing.settledAmountMinor > 0n) {
        throw new DomainInvariantError(
          "Lançamentos com liquidação ativa não podem ser cancelados diretamente. Realize o estorno primeiro.",
        );
      }

      const cycleCheck = this.closedCycleGuard
        ? await this.closedCycleGuard.assertPeriodWritable(tx, {
          contextId: existing.contextId,
          competenceDate: existing.competenceDate,
          overrideReason: input.closedCycleOverrideReason,
          entityType: "financial_entry",
          entityId: entryId,
          actionSummary: "Cancelamento de lançamento financeiro",
          beforeState: { status: existing.status },
          afterState: { status: "CANCELLED", reason: input.reason },
        })
        : { isClosedCycle: false, cycleId: null };

      const [updated] = await tx.db
        .update(financialEntries)
        .set({
          status: "CANCELLED",
          cancelledAt: new Date(),
          cancelledByUserId: tx.userId,
          cancellationReason: input.reason,
          ...(cycleCheck.isClosedCycle && input.closedCycleOverrideReason
            ? {
              closedCycleOverrideReason: input.closedCycleOverrideReason.trim(),
            }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(financialEntries.id, entryId))
        .returning();

      const warnings: FinancialWarning[] = [];
      if (updated.entryKind === "INCOME" && this.revenueIndexationPort) {
        const cascadeWarnings = await this.revenueIndexationPort
          .recalculateForRevenueMutationInTx(
            tx,
            [extractAffectedScopeFromEntry(updated)],
            { triggerEntryId: updated.id },
          );
        warnings.push(...cascadeWarnings);
      }

      await this.audit.log(tx, {
        contextId: existing.contextId,
        action: "ENTRY_CANCELLED",
        entityType: "financial_entry",
        entityId: entryId,
        beforeState: { status: existing.status },
        afterState: { status: "CANCELLED", reason: input.reason },
      });

      const today = await this.getContextTodayInTx(tx, existing.contextId);
      const entry = await this.enrichSingleEntryInTx(tx, updated, today);
      return { entry, warnings };
    });
  }

  async ignoreEntry(
    organizationId: string,
    userId: string,
    entryId: string,
    input: IgnoreEntryRequest,
    idempotencyKey?: string,
  ): Promise<{
    status: number;
    body: { entry: FinancialEntryDto; warnings: FinancialWarning[] };
  }> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const res = await executeIdempotent(
        tx,
        {
          idempotencyKey,
          method: "POST",
          path: `/api/v1/entries/${entryId}/ignore`,
          payload: input,
          successStatus: 200,
        },
        () => this.ignoreEntryInTx(tx, entryId, input),
      );
      return { status: res.status, body: res.body };
    });
  }

  private async ignoreEntryInTx(
    tx: TenantTransaction,
    entryId: string,
    input: IgnoreEntryRequest,
  ): Promise<{ entry: FinancialEntryDto; warnings: FinancialWarning[] }> {
    const existing = await this.findEntryOrAuditAnomaly(tx, entryId, true);
    await this.authz.requireContextPermission(
      tx,
      existing.contextId,
      "entry:ignore",
    );

    if (existing.status === "IGNORED") {
      throw new DuplicateResourceError(
        "Esta previsão já está marcada como ignorada.",
        "CONFLICTING_STATE",
      );
    }
    if (existing.status === "CANCELLED") {
      throw new DomainInvariantError(
        "Este lançamento já foi cancelado definitivamente e não pode ser ignorado.",
        "BUSINESS_RULE_VIOLATION",
      );
    }
    if (
      existing.settledAmountMinor > 0n ||
      existing.status === "PARTIALLY_SETTLED" ||
      existing.status === "SETTLED"
    ) {
      throw new DomainInvariantError(
        "Não é possível ignorar um lançamento que já possui valor pago ou recebido. Desfaça o pagamento ou recebimento (estorno) antes de ignorar — ou finalize com o valor já pago.",
        "IMMUTABLE_SETTLED_ENTRY",
      );
    }
    if (
      existing.originType === "COMMITMENT" || existing.commitmentId !== null
    ) {
      throw new DomainInvariantError(
        "Parcelas de financiamentos ou parcelamentos seguem o contrato original. Para ajustar, isentar ou encerrar parcelas, use Renegociar ou Cancelar compromisso.",
        "BUSINESS_RULE_VIOLATION",
      );
    }
    if (existing.status !== "PLANNED" && existing.status !== "PENDING") {
      throw new DomainInvariantError(
        "Apenas previsões em aberto sem liquidação podem ser ignoradas.",
        "BUSINESS_RULE_VIOLATION",
      );
    }

    const cycleCheck = this.closedCycleGuard
      ? await this.closedCycleGuard.assertPeriodWritable(tx, {
        contextId: existing.contextId,
        competenceDate: existing.competenceDate,
        overrideReason: input.closedCycleOverrideReason,
        entityType: "financial_entry",
        entityId: entryId,
        actionSummary: "Previsão marcada como ignorada (não ocorreu)",
        beforeState: { status: existing.status },
        afterState: { status: "IGNORED", reason: input.reason ?? null },
      })
      : { isClosedCycle: false, cycleId: null };

    const now = new Date();
    const [updated] = await tx.db
      .update(financialEntries)
      .set({
        status: "IGNORED",
        statusBeforeIgnore: existing.status,
        ignoredAt: now,
        ignoredByUserId: tx.userId,
        ignoredReason: input.reason ?? null,
        ...(cycleCheck.isClosedCycle && input.closedCycleOverrideReason
          ? {
            closedCycleOverrideReason: input.closedCycleOverrideReason.trim(),
          }
          : {}),
        updatedAt: now,
      })
      .where(eq(financialEntries.id, entryId))
      .returning();

    const warnings: FinancialWarning[] = [];
    if (updated.entryKind === "INCOME" && this.revenueIndexationPort) {
      const cascadeWarnings = await this.revenueIndexationPort
        .recalculateForRevenueMutationInTx(
          tx,
          [extractAffectedScopeFromEntry(updated)],
          { triggerEntryId: updated.id },
        );
      warnings.push(...cascadeWarnings);
    }

    await this.audit.log(tx, {
      contextId: existing.contextId,
      action: "ENTRY_IGNORED",
      entityType: "financial_entry",
      entityId: entryId,
      beforeState: {
        status: existing.status,
        plannedAmountMinor: Number(existing.plannedAmountMinor),
      },
      afterState: {
        status: "IGNORED",
        statusBeforeIgnore: existing.status,
        reason: input.reason ?? null,
      },
      metadata: {
        originType: existing.originType,
        recurrenceRuleId: existing.recurrenceRuleId,
        entryKind: existing.entryKind,
        closedCycleOverride: cycleCheck.isClosedCycle,
      },
    });

    const today = await this.getContextTodayInTx(tx, existing.contextId);
    const entry = await this.enrichSingleEntryInTx(tx, updated, today);
    return { entry, warnings };
  }

  async restoreEntry(
    organizationId: string,
    userId: string,
    entryId: string,
    input: RestoreEntryRequest,
    idempotencyKey?: string,
  ): Promise<{
    status: number;
    body: { entry: FinancialEntryDto; warnings: FinancialWarning[] };
  }> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const res = await executeIdempotent(
        tx,
        {
          idempotencyKey,
          method: "POST",
          path: `/api/v1/entries/${entryId}/restore`,
          payload: input,
          successStatus: 200,
        },
        () => this.restoreEntryInTx(tx, entryId, input),
      );
      return { status: res.status, body: res.body };
    });
  }

  private async restoreEntryInTx(
    tx: TenantTransaction,
    entryId: string,
    input: RestoreEntryRequest,
  ): Promise<{ entry: FinancialEntryDto; warnings: FinancialWarning[] }> {
    const existing = await this.findEntryOrAuditAnomaly(tx, entryId, true);
    await this.authz.requireContextPermission(
      tx,
      existing.contextId,
      "entry:ignore",
    );

    if (existing.status !== "IGNORED") {
      throw new DuplicateResourceError(
        "Apenas previsões ignoradas podem ser restauradas.",
        "CONFLICTING_STATE",
      );
    }

    const prevStatus = (existing.statusBeforeIgnore === "PLANNED" ||
        existing.statusBeforeIgnore === "PENDING"
      ? existing.statusBeforeIgnore
      : "PENDING") as "PLANNED" | "PENDING";

    const today = await this.getContextTodayInTx(tx, existing.contextId);
    let nextStatus: "PLANNED" | "PENDING" = prevStatus;
    if (
      existing.originType === "RECURRENCE" ||
      existing.originType === "COMMITMENT"
    ) {
      if (prevStatus === "PLANNED") {
        const orgRows = await tx.db
          .select({ committedHorizonMode: organizations.committedHorizonMode })
          .from(organizations)
          .where(eq(organizations.id, tx.organizationId))
          .limit(1);
        const horizonMode = (orgRows[0]?.committedHorizonMode ??
          "END_OF_MONTH") as "END_OF_MONTH" | "NEXT_30_DAYS";
        const windowEnd = computeOperationalWindowEnd(
          CivilDate.parse(today),
          horizonMode,
        ).toString();
        nextStatus = existing.dueDate <= windowEnd ? "PENDING" : "PLANNED";
      } else {
        nextStatus = "PENDING";
      }
    }

    const cycleCheck = this.closedCycleGuard
      ? await this.closedCycleGuard.assertPeriodWritable(tx, {
        contextId: existing.contextId,
        competenceDate: existing.competenceDate,
        overrideReason: input.closedCycleOverrideReason,
        entityType: "financial_entry",
        entityId: entryId,
        actionSummary: "Restauração de previsão ignorada",
        beforeState: {
          status: "IGNORED",
          statusBeforeIgnore: existing.statusBeforeIgnore,
        },
        afterState: {
          status: nextStatus,
          reason: input.reason ?? null,
        },
      })
      : { isClosedCycle: false, cycleId: null };

    if (existing.subcategoryId) {
      await assertSubcategoryMonthlySlotAvailableInTx(tx, {
        contextId: existing.contextId,
        entryKind: existing.entryKind as "INCOME" | "EXPENSE",
        subcategoryId: existing.subcategoryId,
        competenceMonth: existing.competenceDate.slice(0, 7),
        excludeEntryId: existing.id,
      });
    }

    const now = new Date();
    const [updatedInitial] = await tx.db
      .update(financialEntries)
      .set({
        status: nextStatus,
        statusBeforeIgnore: null,
        ignoredAt: null,
        ignoredByUserId: null,
        ignoredReason: null,
        ...(cycleCheck.isClosedCycle && input.closedCycleOverrideReason
          ? {
            closedCycleOverrideReason: input.closedCycleOverrideReason.trim(),
          }
          : {}),
        updatedAt: now,
      })
      .where(eq(financialEntries.id, entryId))
      .returning();

    let finalRow = updatedInitial;
    const warnings: FinancialWarning[] = [];

    if (updatedInitial.entryKind === "INCOME" && this.revenueIndexationPort) {
      const cascadeWarnings = await this.revenueIndexationPort
        .recalculateForRevenueMutationInTx(
          tx,
          [extractAffectedScopeFromEntry(updatedInitial)],
          { triggerEntryId: updatedInitial.id },
        );
      warnings.push(...cascadeWarnings);
    } else if (
      updatedInitial.entryKind === "EXPENSE" &&
      updatedInitial.amountMode === "PERCENTAGE_OF_REVENUE" &&
      updatedInitial.indexPercentageBps &&
      updatedInitial.indexTargetType &&
      this.revenueIndexationPort
    ) {
      const calc = await this.revenueIndexationPort
        .validateAndComputeForEntryInTx(tx, {
          contextId: updatedInitial.contextId,
          entryKind: "EXPENSE",
          currencyCode: updatedInitial.currencyCode.trim(),
          competenceDate: updatedInitial.competenceDate,
          indexation: {
            percentageBps: updatedInitial.indexPercentageBps,
            targetType: updatedInitial.indexTargetType as
              | "ENTRY"
              | "RECURRENCE_RULE"
              | "CATEGORY",
            baseEntryId: updatedInitial.indexBaseEntryId,
            baseRecurrenceRuleId: updatedInitial.indexBaseRecurrenceRuleId,
            baseCategoryId: updatedInitial.indexBaseCategoryId,
            baseSubcategoryId: updatedInitial.indexBaseSubcategoryId,
          },
          selfEntryId: updatedInitial.id,
        });
      warnings.push(...calc.warnings);

      const recomputedAt = new Date();
      const [recomputed] = await tx.db
        .update(financialEntries)
        .set({
          plannedAmountMinor: calc.computedAmountMinor,
          lastComputedBaseMinor: calc.baseAmountMinor,
          lastComputedAt: recomputedAt,
          updatedAt: recomputedAt,
        })
        .where(eq(financialEntries.id, updatedInitial.id))
        .returning();
      finalRow = recomputed;
    }

    if (finalRow.commitmentId) {
      await tx.db
        .update(financialCommitments)
        .set({ status: "ACTIVE", updatedAt: new Date() })
        .where(
          and(
            eq(financialCommitments.id, finalRow.commitmentId),
            eq(financialCommitments.organizationId, tx.organizationId),
            eq(financialCommitments.status, "SETTLED"),
          ),
        );
    }

    await this.audit.log(tx, {
      contextId: existing.contextId,
      action: "ENTRY_RESTORED",
      entityType: "financial_entry",
      entityId: entryId,
      beforeState: {
        status: "IGNORED",
        statusBeforeIgnore: existing.statusBeforeIgnore,
        ignoredAt: existing.ignoredAt ? existing.ignoredAt.toISOString() : null,
        ignoredByUserId: existing.ignoredByUserId,
        ignoredReason: existing.ignoredReason,
      },
      afterState: {
        status: nextStatus,
        plannedAmountMinor: Number(finalRow.plannedAmountMinor),
        reason: input.reason ?? null,
      },
      metadata: {
        originType: existing.originType,
        recurrenceRuleId: existing.recurrenceRuleId,
        closedCycleOverride: cycleCheck.isClosedCycle,
      },
    });

    const entry = await this.enrichSingleEntryInTx(tx, finalRow, today);
    return { entry, warnings };
  }

  async deleteEntry(
    organizationId: string,
    userId: string,
    entryId: string,
    closedCycleOverrideReason?: string,
  ): Promise<{ result: DeleteEntryResponse; warnings: FinancialWarning[] }> {
    let attachmentKeysToDelete: string[] = [];
    const outcome = await this.uow.withTenant(
      organizationId,
      userId,
      async (tx) => {
        const existing = await this.findEntryOrAuditAnomaly(tx, entryId, true);
        await this.authz.requireContextPermission(
          tx,
          existing.contextId,
          "entry:cancel",
        );

        const refsRes = await tx.db.execute(sql`
        SELECT
          (SELECT COUNT(*)::int FROM ledger_movements WHERE organization_id = ${tx.organizationId} AND financial_entry_id = ${entryId}::uuid) AS ledger_movs,
          (SELECT COUNT(*)::int FROM reserve_movements WHERE organization_id = ${tx.organizationId} AND linked_entry_id = ${entryId}::uuid) AS reserve_movs,
          (SELECT COUNT(*)::int FROM financial_entries WHERE organization_id = ${tx.organizationId} AND index_base_entry_id = ${entryId}::uuid) AS indexed_dependents
      `);
        const refs = (refsRes as unknown as Array<Record<string, number>>)[0] ??
          {};
        const movsCount = Number(refs.ledger_movs ?? 0) +
          Number(refs.reserve_movs ?? 0);
        if (existing.settledAmountMinor > 0n || movsCount > 0) {
          throw new DomainInvariantError(
            `Não é possível excluir este lançamento porque ele já possui ${
              movsCount || 1
            } movimentação(ões) ou liquidação(ões) associada(s). Realize o estorno e cancele em vez de excluir.`,
            "RESOURCE_HAS_MOVEMENTS",
          );
        }

        if (Number(refs.indexed_dependents ?? 0) > 0) {
          throw new DomainInvariantError(
            `Não é possível excluir esta receita porque ${refs.indexed_dependents} despesa(s) variável(is) depende(m) dela por indexação percentual.`,
            "RESOURCE_HAS_LINKS",
          );
        }

        if (this.closedCycleGuard) {
          await this.closedCycleGuard.assertPeriodWritable(tx, {
            contextId: existing.contextId,
            competenceDate: existing.competenceDate,
            overrideReason: closedCycleOverrideReason,
            entityType: "financial_entry",
            entityId: entryId,
            actionSummary: "Exclusão definitiva de lançamento financeiro",
            beforeState: {
              description: existing.description,
              plannedAmountMinor: Number(existing.plannedAmountMinor),
              status: existing.status,
            },
          });
        }

        const attachmentRows = await tx.db
          .select({ storageKey: entryAttachments.storageKey })
          .from(entryAttachments)
          .where(
            and(
              eq(entryAttachments.organizationId, tx.organizationId),
              eq(entryAttachments.financialEntryId, entryId),
            ),
          );
        attachmentKeysToDelete = attachmentRows.map((row) => row.storageKey);

        await tx.db.execute(sql`
        UPDATE indexed_expense_divergences
        SET trigger_entry_id = NULL, updated_at = now()
        WHERE organization_id = ${tx.organizationId}
          AND trigger_entry_id = ${entryId}::uuid
      `);
        await tx.db.execute(sql`
        UPDATE indexed_expense_divergences
        SET complementary_entry_id = NULL, status = 'OPEN', updated_at = now()
        WHERE organization_id = ${tx.organizationId}
          AND complementary_entry_id = ${entryId}::uuid
      `);

        await tx.db
          .delete(financialEntries)
          .where(
            and(
              eq(financialEntries.id, entryId),
              eq(financialEntries.organizationId, tx.organizationId),
            ),
          );

        const warnings: FinancialWarning[] = [];
        if (existing.entryKind === "INCOME" && this.revenueIndexationPort) {
          const cascadeWarnings = await this.revenueIndexationPort
            .recalculateForRevenueMutationInTx(
              tx,
              [extractAffectedScopeFromEntry(existing)],
              { triggerEntryId: existing.id },
            );
          warnings.push(...cascadeWarnings);
        }

        await this.audit.log(tx, {
          contextId: existing.contextId,
          action: "ENTRY_DELETED",
          entityType: "financial_entry",
          entityId: entryId,
          beforeState: {
            entryKind: existing.entryKind,
            description: existing.description,
            plannedAmountMinor: Number(existing.plannedAmountMinor),
            status: existing.status,
          },
        });

        return { result: { deletedEntryId: entryId }, warnings };
      },
    );

    for (const storageKey of attachmentKeysToDelete) {
      try {
        await this.attachmentStorage.delete(storageKey);
      } catch {
        // Best-effort cleanup after commit so orphan files are not left on disk.
      }
    }

    return outcome;
  }

  async listAttachments(
    organizationId: string,
    userId: string,
    entryId: string,
  ): Promise<
    Array<
      EntryAttachmentDto & {
        entryId: string;
        contentType: string;
        byteSize: number;
      }
    >
  > {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const entry = await this.findEntryOrAuditAnomaly(tx, entryId);
      await this.authz.requireContextPermission(
        tx,
        entry.contextId,
        "entry:read",
      );

      const rows = await tx.db
        .select()
        .from(entryAttachments)
        .where(
          and(
            eq(entryAttachments.organizationId, tx.organizationId),
            eq(entryAttachments.financialEntryId, entryId),
          ),
        )
        .orderBy(asc(entryAttachments.createdAt));

      return rows.map((row) => ({
        id: row.id,
        organizationId: row.organizationId,
        financialEntryId: row.financialEntryId,
        entryId: row.financialEntryId,
        fileName: row.fileName,
        mimeType: row.mimeType,
        contentType: row.mimeType,
        sizeBytes: row.sizeBytes,
        byteSize: row.sizeBytes,
        uploadedByUserId: row.uploadedByUserId,
        createdAt: row.createdAt.toISOString(),
      }));
    });
  }

  async uploadAttachment(
    organizationId: string,
    userId: string,
    entryId: string,
    file: { name: string; mimeType: string; bytes: Uint8Array },
  ): Promise<EntryAttachmentDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const entry = await this.findEntryOrAuditAnomaly(tx, entryId);
      await this.authz.requireContextPermission(
        tx,
        entry.contextId,
        "entry:update",
      );

      if (entry.status === "IGNORED") {
        throw new DomainInvariantError(
          "Restaure esta previsão antes de anexar comprovantes.",
        );
      }

      const attachmentId = generateUuidV7();
      const storageKey = await this.attachmentStorage.save({
        organizationId: tx.organizationId,
        entryId,
        attachmentId,
        mimeType: file.mimeType,
        bytes: file.bytes,
      });

      const [created] = await tx.db
        .insert(entryAttachments)
        .values({
          id: attachmentId,
          organizationId: tx.organizationId,
          financialEntryId: entryId,
          fileName: file.name,
          mimeType: file.mimeType,
          sizeBytes: file.bytes.byteLength,
          storageKey,
          uploadedByUserId: tx.userId,
        })
        .returning();

      await this.audit.log(tx, {
        contextId: entry.contextId,
        action: "ENTRY_ATTACHMENT_UPLOADED",
        entityType: "entry_attachment",
        entityId: attachmentId,
        afterState: {
          fileName: file.name,
          mimeType: file.mimeType,
          sizeBytes: file.bytes.byteLength,
        },
      });

      return {
        id: created.id,
        organizationId: created.organizationId,
        financialEntryId: created.financialEntryId,
        fileName: created.fileName,
        mimeType: created.mimeType,
        sizeBytes: created.sizeBytes,
        uploadedByUserId: created.uploadedByUserId,
        createdAt: created.createdAt.toISOString(),
      };
    });
  }

  async downloadAttachment(
    organizationId: string,
    userId: string,
    attachmentId: string,
  ): Promise<{ fileName: string; mimeType: string; bytes: Uint8Array }> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const rows = await tx.db
        .select({
          attachment: entryAttachments,
          contextId: financialEntries.contextId,
        })
        .from(entryAttachments)
        .innerJoin(
          financialEntries,
          eq(financialEntries.id, entryAttachments.financialEntryId),
        )
        .where(
          and(
            eq(entryAttachments.id, attachmentId),
            eq(entryAttachments.organizationId, tx.organizationId),
          ),
        )
        .limit(1);

      if (!rows[0]) {
        throw new ResourceNotFoundError("Anexo não encontrado.");
      }

      await this.authz.requireContextPermission(
        tx,
        rows[0].contextId,
        "entry:read",
      );
      const bytes = await this.attachmentStorage.read(
        rows[0].attachment.storageKey,
      );

      return {
        fileName: rows[0].attachment.fileName,
        mimeType: rows[0].attachment.mimeType,
        bytes,
      };
    });
  }

  async getPlannedVsActualReport(
    organizationId: string,
    userId: string,
    contextId: string,
    query: PlannedVsActualQuery,
  ): Promise<PlannedVsActualRowDto[]> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(tx, contextId, "entry:read");

      const entries = await tx.db
        .select({
          entry: financialEntries,
          categoryName: categories.name,
        })
        .from(financialEntries)
        .innerJoin(categories, eq(categories.id, financialEntries.categoryId))
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            eq(financialEntries.contextId, contextId),
            eq(financialEntries.dreEligible, true),
            notInArray(financialEntries.status, ["CANCELLED", "IGNORED"]),
            gte(financialEntries.competenceDate, query.from),
            lte(financialEntries.competenceDate, query.to),
          ),
        );

      if (query.groupBy === "entry") {
        return entries.map(({ entry }) => {
          const code = entry.currencyCode.trim();
          const planned = Money.fromMinor(entry.plannedAmountMinor, code);
          const settled = Money.fromMinor(entry.settledAmountMinor, code);
          const v = Money.variance(planned, settled);
          return {
            id: entry.id,
            label: entry.description,
            entryKind: entry.entryKind as PlannedVsActualRowDto["entryKind"],
            currencyCode: code,
            plannedMinor: planned.toSafeNumber(),
            settledMinor: settled.toSafeNumber(),
            varianceMinor: v.absolute.toSafeNumber(),
            variancePercent: v.formattedPercent,
          };
        });
      }

      const grouped = new Map<
        string,
        {
          id: string;
          label: string;
          entryKind: "INCOME" | "EXPENSE";
          currencyCode: string;
          planned: bigint;
          settled: bigint;
        }
      >();

      for (const { entry, categoryName } of entries) {
        const code = entry.currencyCode.trim();
        const key = `${entry.categoryId}:${code}`;
        const existing = grouped.get(key) ?? {
          id: entry.categoryId,
          label: categoryName,
          entryKind: entry.entryKind as "INCOME" | "EXPENSE",
          currencyCode: code,
          planned: 0n,
          settled: 0n,
        };
        existing.planned += entry.plannedAmountMinor;
        existing.settled += entry.settledAmountMinor;
        grouped.set(key, existing);
      }

      return Array.from(grouped.values()).map((g) => {
        const planned = Money.fromMinor(g.planned, g.currencyCode);
        const settled = Money.fromMinor(g.settled, g.currencyCode);
        const v = Money.variance(planned, settled);
        return {
          id: g.id,
          label: g.label,
          entryKind: g.entryKind,
          currencyCode: g.currencyCode,
          plannedMinor: planned.toSafeNumber(),
          settledMinor: settled.toSafeNumber(),
          varianceMinor: v.absolute.toSafeNumber(),
          variancePercent: v.formattedPercent,
        };
      });
    });
  }

  // =========================================================================
  // Transfers (RF-017, RF-018, RF-063)
  // =========================================================================

  private async evaluateUncoveredContextsInTx(
    tx: TenantTransaction,
    contextIds: string[],
  ): Promise<FinancialWarning[]> {
    if (!this.uncoveredEvaluator) {
      return [];
    }
    const uniqueIds = Array.from(new Set(contextIds));
    const warnings: FinancialWarning[] = [];
    for (const ctxId of uniqueIds) {
      const ctxWarnings = await this.uncoveredEvaluator.evaluateContextInTx(
        tx,
        ctxId,
      );
      warnings.push(...ctxWarnings);
    }
    return warnings;
  }

  async createTransferInTx(
    tx: TenantTransaction,
    input: CreateTransferRequest,
  ): Promise<{ transfer: TransferDto; movements: LedgerMovementDto[] }> {
    // Lock accounts in deterministic ascending ID order to avoid deadlocks (section 6.2)
    const orderedIds = [input.sourceAccountId, input.targetAccountId].sort();
    const lockedRows = await tx.db
      .select()
      .from(financialAccounts)
      .where(
        and(
          eq(financialAccounts.organizationId, tx.organizationId),
          or(
            eq(financialAccounts.id, orderedIds[0]),
            eq(financialAccounts.id, orderedIds[1]),
          ),
        ),
      )
      .orderBy(asc(financialAccounts.id))
      .for("update");

    const sourceAcc = lockedRows.find((a) => a.id === input.sourceAccountId);
    const targetAcc = lockedRows.find((a) => a.id === input.targetAccountId);
    if (!sourceAcc || !targetAcc) {
      await this.audit.recordSecurityEvent({
        organizationId: tx.organizationId,
        actorUserId: tx.userId,
        action: "ANOMALOUS_RESOURCE_ACCESS",
        entityType: "financial_account",
        entityId: !sourceAcc ? input.sourceAccountId : input.targetAccountId,
      });
      throw new ResourceNotFoundError(
        "Conta de origem ou destino não encontrada.",
      );
    }

    await this.authz.requireContextPermission(
      tx,
      sourceAcc.contextId,
      "transfer:create",
    );
    if (targetAcc.contextId !== sourceAcc.contextId) {
      await this.authz.requireContextPermission(
        tx,
        targetAcc.contextId,
        "transfer:create",
      );
    }

    if (sourceAcc.status !== "ACTIVE" || targetAcc.status !== "ACTIVE") {
      throw new DomainInvariantError(
        "Contas arquivadas não podem participar de transferências.",
        "ACCOUNT_ARCHIVED",
      );
    }

    const srcPm = await resolveValidPaymentMethodForAccountInTx(tx, {
      contextId: sourceAcc.contextId,
      accountId: sourceAcc.id,
      paymentMethodId: input.sourcePaymentMethodId ?? null,
    });
    const dstPm = await resolveValidPaymentMethodForAccountInTx(tx, {
      contextId: targetAcc.contextId,
      accountId: targetAcc.id,
      paymentMethodId: input.destinationPaymentMethodId ?? null,
    });

    const isIntercontext = sourceAcc.contextId !== targetAcc.contextId;
    const trimmedDescription = input.description.trim();
    if (isIntercontext && trimmedDescription.length === 0) {
      throw new DomainInvariantError(
        "Descrição ou observação é obrigatória para transferências entre contextos financeiros distintos.",
        "INTERCONTEXT_DESCRIPTION_REQUIRED",
      );
    }

    const sourceCurrency = sourceAcc.currencyCode.trim();
    const targetCurrency = targetAcc.currencyCode.trim();
    const sourceMoney = Money.fromMinor(
      input.sourceAmountMinor,
      sourceCurrency,
    );

    let appliedRate = "1.00000000";
    let exchangeRateId: string | null = null;
    let targetMoney: Money;

    if (sourceCurrency === targetCurrency) {
      if (
        input.targetAmountMinor !== undefined &&
        input.targetAmountMinor !== input.sourceAmountMinor
      ) {
        throw new DomainInvariantError(
          "Para transferências na mesma moeda, o valor de destino deve ser igual ao de origem.",
        );
      }
      targetMoney = Money.fromMinor(sourceMoney.amountMinor, targetCurrency);
    } else {
      if (input.exchangeRate) {
        const exRate = ExchangeRate.of(
          sourceCurrency,
          targetCurrency,
          input.exchangeRate,
        );
        appliedRate = exRate.rateString;
        targetMoney = input.targetAmountMinor !== undefined
          ? Money.fromMinor(input.targetAmountMinor, targetCurrency)
          : convertMoney(sourceMoney, targetCurrency, exRate);
      } else {
        const resolved = await this.currencyService.resolveRateInTx(
          tx,
          sourceCurrency,
          targetCurrency,
          input.transferDate,
        );
        appliedRate = resolved.rate;
        exchangeRateId = resolved.id;
        targetMoney = input.targetAmountMinor !== undefined
          ? Money.fromMinor(input.targetAmountMinor, targetCurrency)
          : convertMoney(sourceMoney, targetCurrency, resolved.rate);
      }
    }

    const orgBaseCurrency = await this.getOrgBaseCurrencyInTx(tx);
    const sourceBase = await this.convertToBaseInTx(
      tx,
      sourceMoney,
      orgBaseCurrency,
      input.transferDate,
    );
    const targetBase = await this.convertToBaseInTx(
      tx,
      targetMoney,
      orgBaseCurrency,
      input.transferDate,
    );

    const transferId = generateUuidV7();
    const effectiveDesc = trimmedDescription || "Transferência entre contas";

    const [createdTransfer] = await tx.db
      .insert(transfers)
      .values({
        id: transferId,
        organizationId: tx.organizationId,
        sourceContextId: sourceAcc.contextId,
        targetContextId: targetAcc.contextId,
        sourceAccountId: sourceAcc.id,
        targetAccountId: targetAcc.id,
        sourcePaymentMethodId: srcPm?.id ?? null,
        destinationPaymentMethodId: dstPm?.id ?? null,
        sourceAmountMinor: sourceMoney.amountMinor,
        sourceCurrencyCode: sourceCurrency,
        targetAmountMinor: targetMoney.amountMinor,
        targetCurrencyCode: targetCurrency,
        appliedExchangeRate: appliedRate,
        exchangeRateId,
        isCustomRate: input.isCustomRate,
        transferDate: input.transferDate,
        description: effectiveDesc,
        notes: input.notes ?? null,
        status: "COMPLETED",
        createdByUserId: tx.userId,
      })
      .returning();

    const outMovementId = generateUuidV7();
    const inMovementId = generateUuidV7();

    const insertedMovements = await tx.db
      .insert(ledgerMovements)
      .values([
        {
          id: outMovementId,
          organizationId: tx.organizationId,
          contextId: sourceAcc.contextId,
          accountId: sourceAcc.id,
          movementType: "TRANSFER_OUT",
          direction: "OUT",
          amountMinor: sourceMoney.amountMinor,
          currencyCode: sourceCurrency,
          baseAmountMinor: sourceBase.amount.amountMinor > 0n
            ? sourceBase.amount.amountMinor
            : sourceMoney.amountMinor,
          baseCurrencyCode: orgBaseCurrency,
          appliedExchangeRate: sourceBase.rate,
          movementDate: input.transferDate,
          transferId,
          paymentMethodId: srcPm?.id ?? null,
          description: effectiveDesc,
          createdByUserId: tx.userId,
        },
        {
          id: inMovementId,
          organizationId: tx.organizationId,
          contextId: targetAcc.contextId,
          accountId: targetAcc.id,
          movementType: "TRANSFER_IN",
          direction: "IN",
          amountMinor: targetMoney.amountMinor,
          currencyCode: targetCurrency,
          baseAmountMinor: targetBase.amount.amountMinor > 0n
            ? targetBase.amount.amountMinor
            : targetMoney.amountMinor,
          baseCurrencyCode: orgBaseCurrency,
          appliedExchangeRate: targetBase.rate,
          movementDate: input.transferDate,
          transferId,
          paymentMethodId: dstPm?.id ?? null,
          description: effectiveDesc,
          createdByUserId: tx.userId,
        },
      ])
      .returning();

    await this.audit.log(tx, {
      contextId: sourceAcc.contextId,
      action: "TRANSFER_CREATED",
      entityType: "transfer",
      entityId: transferId,
      afterState: {
        sourceAccountId: sourceAcc.id,
        targetAccountId: targetAcc.id,
        sourceAmountMinor: Number(sourceMoney.amountMinor),
        targetAmountMinor: Number(targetMoney.amountMinor),
        isIntercontext,
      },
    });

    const transferPmNames = new Map<string, string>();
    if (srcPm) transferPmNames.set(srcPm.id, srcPm.name);
    if (dstPm) transferPmNames.set(dstPm.id, dstPm.name);

    return {
      transfer: toTransferDto(createdTransfer, transferPmNames),
      movements: insertedMovements.map((m) =>
        toMovementDto(
          m,
          m.paymentMethodId
            ? (transferPmNames.get(m.paymentMethodId) ?? null)
            : null,
        )
      ),
    };
  }

  async createTransfer(
    organizationId: string,
    userId: string,
    input: CreateTransferRequest,
    idempotencyKey?: string,
  ): Promise<
    {
      status: number;
      body: { transfer: TransferDto; movements: LedgerMovementDto[] };
      warnings: FinancialWarning[];
    }
  > {
    let warnings: FinancialWarning[] = [];
    const result = await this.uow.withTenant(
      organizationId,
      userId,
      async (tx) => {
        const res = await executeIdempotent(
          tx,
          {
            idempotencyKey,
            method: "POST",
            path: "/api/v1/transfers",
            payload: input,
            successStatus: 201,
          },
          () => this.createTransferInTx(tx, input),
        );
        warnings = await this.evaluateUncoveredContextsInTx(tx, [
          res.body.transfer.sourceContextId,
          res.body.transfer.targetContextId,
        ]);
        return res;
      },
    );

    return { status: result.status, body: result.body, warnings };
  }

  async reverseTransferInTx(
    tx: TenantTransaction,
    transferId: string,
    input: ReverseTransferRequest,
  ): Promise<
    { transfer: TransferDto; reversalMovements: LedgerMovementDto[] }
  > {
    const trRows = await tx.db
      .select()
      .from(transfers)
      .where(
        and(
          eq(transfers.id, transferId),
          eq(transfers.organizationId, tx.organizationId),
        ),
      )
      .for("update");

    const transfer = trRows[0];
    if (!transfer) {
      throw new ResourceNotFoundError("Transferência não encontrada.");
    }

    await this.authz.requireContextPermission(
      tx,
      transfer.sourceContextId,
      "transfer:reverse",
    );
    if (transfer.targetContextId !== transfer.sourceContextId) {
      await this.authz.requireContextPermission(
        tx,
        transfer.targetContextId,
        "transfer:reverse",
      );
    }

    if (transfer.status === "REVERSED") {
      throw new DomainInvariantError("Esta transferência já foi estornada.");
    }

    const movs = await tx.db
      .select()
      .from(ledgerMovements)
      .where(
        and(
          eq(ledgerMovements.organizationId, tx.organizationId),
          eq(ledgerMovements.transferId, transferId),
        ),
      );

    const today = await this.getContextTodayInTx(
      tx,
      transfer.sourceContextId,
    );
    const reversalRows = [];

    for (const m of movs) {
      const revId = generateUuidV7();
      const [rev] = await tx.db
        .insert(ledgerMovements)
        .values({
          id: revId,
          organizationId: tx.organizationId,
          contextId: m.contextId,
          accountId: m.accountId,
          movementType: "REVERSAL",
          direction: m.direction === "IN" ? "OUT" : "IN",
          amountMinor: m.amountMinor,
          currencyCode: m.currencyCode,
          baseAmountMinor: m.baseAmountMinor,
          baseCurrencyCode: m.baseCurrencyCode,
          appliedExchangeRate: m.appliedExchangeRate,
          movementDate: today,
          transferId,
          reversesMovementId: m.id,
          paymentMethodId: m.paymentMethodId ?? null,
          description:
            `Estorno transferência: ${transfer.description} (${input.reason})`,
          createdByUserId: tx.userId,
        })
        .returning();

      await tx.db
        .update(ledgerMovements)
        .set({ reversedByMovementId: revId })
        .where(eq(ledgerMovements.id, m.id));

      reversalRows.push(toMovementDto(rev));
    }

    const [updatedTransfer] = await tx.db
      .update(transfers)
      .set({
        status: "REVERSED",
        reversedAt: new Date(),
        reversedByUserId: tx.userId,
        reversalReason: input.reason,
      })
      .where(eq(transfers.id, transferId))
      .returning();

    await this.audit.log(tx, {
      contextId: transfer.sourceContextId,
      action: "TRANSFER_REVERSED",
      entityType: "transfer",
      entityId: transferId,
      beforeState: { status: transfer.status },
      afterState: { status: "REVERSED", reason: input.reason },
    });

    return {
      transfer: toTransferDto(updatedTransfer),
      reversalMovements: reversalRows,
    };
  }

  async reverseTransfer(
    organizationId: string,
    userId: string,
    transferId: string,
    input: ReverseTransferRequest,
  ): Promise<{
    transfer: TransferDto;
    reversalMovements: LedgerMovementDto[];
    warnings: FinancialWarning[];
  }> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const res = await this.reverseTransferInTx(tx, transferId, input);
      const warnings = await this.evaluateUncoveredContextsInTx(tx, [
        res.transfer.sourceContextId,
        res.transfer.targetContextId,
      ]);
      return { ...res, warnings };
    });
  }

  // =========================================================================
  // Bank Reconciliations (RF-020, RF-021, PD-04)
  // =========================================================================

  async previewReconciliation(
    organizationId: string,
    userId: string,
    accountId: string,
    input: ReconciliationPreviewRequest,
  ): Promise<ReconciliationPreviewResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const account = await this.findAccountOrAuditAnomaly(tx, accountId);
      await this.authz.requireContextPermission(
        tx,
        account.contextId,
        "account:reconcile",
      );

      const calculatedMinor = await this.computeAccountBalanceInTx(
        tx,
        account,
        input.referenceDate,
      );
      const reportedMinor = BigInt(input.reportedBalanceMinor);
      const divergenceMinor = reportedMinor - calculatedMinor;

      return {
        accountId,
        referenceDate: input.referenceDate,
        currencyCode: account.currencyCode.trim(),
        calculatedBalanceMinor: Number(calculatedMinor),
        reportedBalanceMinor: Number(reportedMinor),
        divergenceMinor: Number(divergenceMinor),
        requiresAdjustment: divergenceMinor !== 0n,
      };
    });
  }

  async confirmReconciliation(
    organizationId: string,
    userId: string,
    accountId: string,
    input: ConfirmReconciliationRequest,
    idempotencyKey?: string,
  ): Promise<{
    status: number;
    body: ConfirmReconciliationResponse;
    warnings: FinancialWarning[];
  }> {
    let warnings: FinancialWarning[] = [];
    const result = await this.uow.withTenant(
      organizationId,
      userId,
      async (tx) => {
        let contextIdForWarning: string | null = null;
        const res = await executeIdempotent(
          tx,
          {
            idempotencyKey,
            method: "POST",
            path: `/api/v1/accounts/${accountId}/reconciliations`,
            payload: input,
            successStatus: 201,
          },
          async () => {
            const accRows = await tx.db
              .select()
              .from(financialAccounts)
              .where(
                and(
                  eq(financialAccounts.id, accountId),
                  eq(financialAccounts.organizationId, tx.organizationId),
                ),
              )
              .for("update");

            const account = accRows[0];
            if (!account) {
              await this.audit.recordSecurityEvent({
                organizationId: tx.organizationId,
                actorUserId: tx.userId,
                action: "ANOMALOUS_RESOURCE_ACCESS",
                entityType: "financial_account",
                entityId: accountId,
              });
              throw new ResourceNotFoundError(
                "Conta financeira não encontrada.",
              );
            }

            await this.authz.requireContextPermission(
              tx,
              account.contextId,
              "account:reconcile",
            );
            if (account.status !== "ACTIVE") {
              throw new DomainInvariantError(
                "Contas arquivadas não aceitam novos ajustes de conciliação.",
                "ACCOUNT_ARCHIVED",
              );
            }
            contextIdForWarning = account.contextId;

            // Recalculate inside lock to eliminate preview->confirm race condition (section 6.4)
            const calculatedMinor = await this.computeAccountBalanceInTx(
              tx,
              account,
              input.referenceDate,
            );
            const reportedMinor = BigInt(input.reportedBalanceMinor);
            const divergenceMinor = reportedMinor - calculatedMinor;
            const absDivergence = divergenceMinor < 0n
              ? -divergenceMinor
              : divergenceMinor;

            const reconciliationId = generateUuidV7();
            let createdEntryRow: typeof financialEntries.$inferSelect | null =
              null;
            let adjustmentMovementRow:
              | typeof ledgerMovements.$inferSelect
              | null = null;

            if (
              divergenceMinor !== 0n && input.impactMode !== "NO_ADJUSTMENT"
            ) {
              const direction = divergenceMinor > 0n ? "IN" : "OUT";
              const currencyCode = account.currencyCode.trim();

              if (input.impactMode === "OPERATIONAL") {
                const cycleCheck = this.closedCycleGuard
                  ? await this.closedCycleGuard.assertPeriodWritable(tx, {
                    contextId: account.contextId,
                    competenceDate: input.referenceDate,
                    overrideReason: input.closedCycleOverrideReason,
                    entityType: "bank_reconciliation",
                    entityId: reconciliationId,
                    actionSummary:
                      "Conciliação operacional de conta em ciclo fechado",
                    afterState: {
                      referenceDate: input.referenceDate,
                      divergenceMinor: Number(divergenceMinor),
                    },
                  })
                  : { isClosedCycle: false, cycleId: null };

                const systemCode = divergenceMinor > 0n
                  ? "RECONCILIATION_ADJUSTMENT_INCOME"
                  : "RECONCILIATION_ADJUSTMENT_EXPENSE";
                const entryKind = divergenceMinor > 0n ? "INCOME" : "EXPENSE";

                const catRows = await tx.db
                  .select()
                  .from(categories)
                  .where(
                    and(
                      eq(categories.organizationId, tx.organizationId),
                      eq(categories.contextId, account.contextId),
                      eq(categories.systemCode, systemCode),
                    ),
                  )
                  .limit(1);

                let categoryId = catRows[0]?.id;
                if (!categoryId) {
                  const fallbackCat = await tx.db
                    .select({ id: categories.id })
                    .from(categories)
                    .where(
                      and(
                        eq(categories.organizationId, tx.organizationId),
                        eq(categories.contextId, account.contextId),
                        eq(categories.nature, entryKind),
                      ),
                    )
                    .limit(1);
                  categoryId = fallbackCat[0]?.id;
                }

                if (!categoryId) {
                  throw new DomainInvariantError(
                    "Categoria para ajuste operacional de conciliação não encontrada no contexto.",
                  );
                }

                const entryId = generateUuidV7();
                const [insertedEntry] = await tx.db
                  .insert(financialEntries)
                  .values({
                    id: entryId,
                    organizationId: tx.organizationId,
                    contextId: account.contextId,
                    entryKind,
                    originType: "RECONCILIATION",
                    description: `Ajuste de conciliação (${account.name})`,
                    notes: input.justification,
                    currencyCode,
                    plannedAmountMinor: absDivergence,
                    settledAmountMinor: absDivergence,
                    categoryId,
                    expectedAccountId: account.id,
                    competenceDate: input.referenceDate,
                    dueDate: input.referenceDate,
                    lastSettlementDate: input.referenceDate,
                    status: "SETTLED",
                    dreEligible: true,
                    annualCycleId: cycleCheck.cycleId,
                    closedCycleOverrideReason: cycleCheck.isClosedCycle
                      ? (input.closedCycleOverrideReason?.trim() ?? null)
                      : null,
                    createdByUserId: tx.userId,
                  })
                  .returning();
                createdEntryRow = insertedEntry;
              }

              // Insert reconciliation record first so ledger_movement FK references it cleanly
              const [createdRecon] = await tx.db
                .insert(bankReconciliations)
                .values({
                  id: reconciliationId,
                  organizationId: tx.organizationId,
                  contextId: account.contextId,
                  accountId: account.id,
                  referenceDate: input.referenceDate,
                  calculatedBalanceMinor: calculatedMinor,
                  reportedBalanceMinor: reportedMinor,
                  divergenceMinor,
                  impactMode: input.impactMode,
                  justification: input.justification,
                  createdEntryId: createdEntryRow?.id ?? null,
                  createdByUserId: tx.userId,
                })
                .returning();

              const orgBaseCurrency = await this.getOrgBaseCurrencyInTx(tx);
              const absMoney = Money.fromMinor(absDivergence, currencyCode);
              const baseConv = await this.convertToBaseInTx(
                tx,
                absMoney,
                orgBaseCurrency,
                input.referenceDate,
              );

              const [createdMov] = await tx.db
                .insert(ledgerMovements)
                .values({
                  id: generateUuidV7(),
                  organizationId: tx.organizationId,
                  contextId: account.contextId,
                  accountId: account.id,
                  movementType: "RECONCILIATION_ADJUSTMENT",
                  direction,
                  amountMinor: absDivergence,
                  currencyCode,
                  baseAmountMinor: baseConv.amount.amountMinor > 0n
                    ? baseConv.amount.amountMinor
                    : absDivergence,
                  baseCurrencyCode: orgBaseCurrency,
                  appliedExchangeRate: baseConv.rate,
                  movementDate: input.referenceDate,
                  financialEntryId: createdEntryRow?.id ?? null,
                  reconciliationId: createdRecon.id,
                  description:
                    `Conciliação (${input.impactMode}): ${input.justification}`,
                  createdByUserId: tx.userId,
                })
                .returning();
              adjustmentMovementRow = createdMov;

              const newBalance = await this.computeAccountBalanceInTx(
                tx,
                account,
                input.referenceDate,
              );
              const today = await this.getContextTodayInTx(
                tx,
                account.contextId,
              );

              await this.audit.log(tx, {
                contextId: account.contextId,
                action: "RECONCILIATION_CONFIRMED",
                entityType: "bank_reconciliation",
                entityId: createdRecon.id,
                beforeState: { balanceMinor: Number(calculatedMinor) },
                afterState: {
                  balanceMinor: Number(newBalance),
                  divergenceMinor: Number(divergenceMinor),
                  impactMode: input.impactMode,
                },
                metadata: { justification: input.justification },
              });

              return {
                reconciliation: toReconciliationDto(createdRecon),
                adjustmentMovement: toMovementDto(adjustmentMovementRow),
                createdEntry: createdEntryRow
                  ? toEntryDto(createdEntryRow, today)
                  : null,
                newAccountBalanceMinor: Number(newBalance),
              };
            }

            // Zero divergence or NO_ADJUSTMENT
            const [createdRecon] = await tx.db
              .insert(bankReconciliations)
              .values({
                id: reconciliationId,
                organizationId: tx.organizationId,
                contextId: account.contextId,
                accountId: account.id,
                referenceDate: input.referenceDate,
                calculatedBalanceMinor: calculatedMinor,
                reportedBalanceMinor: reportedMinor,
                divergenceMinor,
                impactMode: divergenceMinor === 0n
                  ? "NO_ADJUSTMENT"
                  : input.impactMode,
                justification: input.justification,
                createdEntryId: null,
                createdByUserId: tx.userId,
              })
              .returning();

            await this.audit.log(tx, {
              contextId: account.contextId,
              action: "RECONCILIATION_CONFIRMED",
              entityType: "bank_reconciliation",
              entityId: createdRecon.id,
              beforeState: { balanceMinor: Number(calculatedMinor) },
              afterState: {
                balanceMinor: Number(calculatedMinor),
                impactMode: createdRecon.impactMode,
              },
              metadata: { justification: input.justification },
            });

            return {
              reconciliation: toReconciliationDto(createdRecon),
              adjustmentMovement: null,
              createdEntry: null,
              newAccountBalanceMinor: Number(calculatedMinor),
            };
          },
        );

        if (this.uncoveredEvaluator && contextIdForWarning) {
          warnings = await this.uncoveredEvaluator.evaluateContextInTx(
            tx,
            contextIdForWarning,
          );
        }

        return res;
      },
    );

    return { status: result.status, body: result.body, warnings };
  }

  async listReconciliations(
    organizationId: string,
    userId: string,
    accountId: string,
    page: number,
    pageSize: number,
  ): Promise<{ items: BankReconciliationDto[]; pagination: PaginationMeta }> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const account = await this.findAccountOrAuditAnomaly(tx, accountId);
      await this.authz.requireContextPermission(
        tx,
        account.contextId,
        "account:read",
      );

      const offset = (page - 1) * pageSize;
      const whereClause = and(
        eq(bankReconciliations.organizationId, tx.organizationId),
        eq(bankReconciliations.accountId, accountId),
      );

      const [rows, countRows] = await Promise.all([
        tx.db
          .select()
          .from(bankReconciliations)
          .where(whereClause)
          .orderBy(
            desc(bankReconciliations.referenceDate),
            desc(bankReconciliations.createdAt),
          )
          .limit(pageSize)
          .offset(offset),
        tx.db
          .select({ count: sql<number>`count(*)::int` })
          .from(bankReconciliations)
          .where(whereClause),
      ]);

      const totalItems = countRows[0]?.count ?? 0;
      return {
        items: rows.map(toReconciliationDto),
        pagination: {
          page,
          pageSize,
          totalItems,
          totalPages: totalItems === 0 ? 0 : Math.ceil(totalItems / pageSize),
        },
      };
    });
  }

  // =========================================================================
  // Internal Helpers
  // =========================================================================

  private async applySettlementInTx(
    tx: TenantTransaction,
    entry: typeof financialEntries.$inferSelect,
    input: SettleEntryRequest,
  ): Promise<{
    rawEntry: typeof financialEntries.$inferSelect;
    movement: typeof ledgerMovements.$inferSelect;
  }> {
    const account = await this.ensureAccountActiveInContextInTx(
      tx,
      input.accountId,
      entry.contextId,
    );

    let resolvedPaymentMethodId: string | null = null;
    if (input.paymentMethodId !== undefined) {
      const pm = await resolveValidPaymentMethodForAccountInTx(tx, {
        contextId: entry.contextId,
        accountId: account.id,
        paymentMethodId: input.paymentMethodId,
      });
      resolvedPaymentMethodId = pm?.id ?? null;
    } else if (
      entry.expectedPaymentMethodId &&
      entry.expectedAccountId === account.id
    ) {
      const inheritedPm = await resolveValidPaymentMethodForAccountInTx(tx, {
        contextId: entry.contextId,
        accountId: account.id,
        paymentMethodId: entry.expectedPaymentMethodId,
        allowInactive: true,
      });
      if (inheritedPm?.isActive) {
        resolvedPaymentMethodId = inheritedPm.id;
      }
    }

    const transition = computeEntrySettlementTransition({
      currentStatus: entry.status as EntryStatus,
      plannedAmountMinor: entry.plannedAmountMinor,
      currentSettledAmountMinor: entry.settledAmountMinor,
      settlementAmountMinor: BigInt(input.amountMinor),
      mode: input.mode,
    });

    const accountCurrency = account.currencyCode.trim();
    const entryCurrency = entry.currencyCode.trim();
    const settlementMoneyInEntryCurrency = Money.fromMinor(
      input.amountMinor,
      entryCurrency,
    );

    let appliedRate = "1.00000000";
    let accountAmountMoney = settlementMoneyInEntryCurrency;
    if (accountCurrency !== entryCurrency) {
      if (input.exchangeRateOverride) {
        const rate = ExchangeRate.of(
          entryCurrency,
          accountCurrency,
          input.exchangeRateOverride,
        );
        appliedRate = rate.rateString;
        accountAmountMoney = convertMoney(
          settlementMoneyInEntryCurrency,
          accountCurrency,
          rate,
        );
      } else {
        const resolved = await this.currencyService.resolveRateInTx(
          tx,
          entryCurrency,
          accountCurrency,
          input.settlementDate,
        );
        appliedRate = resolved.rate;
        accountAmountMoney = convertMoney(
          settlementMoneyInEntryCurrency,
          accountCurrency,
          resolved.rate,
        );
      }
    }

    const orgBaseCurrency = await this.getOrgBaseCurrencyInTx(tx);
    const baseConv = await this.convertToBaseInTx(
      tx,
      accountAmountMoney,
      orgBaseCurrency,
      input.settlementDate,
    );

    const movementDirection = entry.entryKind === "INCOME" ? "IN" : "OUT";
    const movementId = generateUuidV7();

    const [createdMovement] = await tx.db
      .insert(ledgerMovements)
      .values({
        id: movementId,
        organizationId: tx.organizationId,
        contextId: entry.contextId,
        accountId: account.id,
        movementType: "ENTRY_SETTLEMENT",
        direction: movementDirection,
        amountMinor: accountAmountMoney.amountMinor,
        currencyCode: accountCurrency,
        baseAmountMinor: baseConv.amount.amountMinor > 0n
          ? baseConv.amount.amountMinor
          : accountAmountMoney.amountMinor,
        baseCurrencyCode: orgBaseCurrency,
        appliedExchangeRate: appliedRate,
        movementDate: input.settlementDate,
        financialEntryId: entry.id,
        paymentMethodId: resolvedPaymentMethodId,
        description: input.notes
          ? `${entry.description} (${input.notes})`
          : entry.description,
        createdByUserId: tx.userId,
      })
      .returning();

    const nextLastSettlement = !entry.lastSettlementDate ||
        input.settlementDate > entry.lastSettlementDate
      ? input.settlementDate
      : entry.lastSettlementDate;

    // Never mutates planned_amount_minor (RF-015)
    const [updatedEntry] = await tx.db
      .update(financialEntries)
      .set({
        settledAmountMinor: transition.nextSettledAmountMinor,
        lastSettlementDate: nextLastSettlement,
        status: transition.nextStatus,
        updatedAt: new Date(),
      })
      .where(eq(financialEntries.id, entry.id))
      .returning();

    return { rawEntry: updatedEntry, movement: createdMovement };
  }

  private async computeAccountBalanceInTx(
    tx: TenantTransaction,
    account: typeof financialAccounts.$inferSelect,
    asOfDate: string,
  ): Promise<bigint> {
    const movs = await tx.db
      .select({
        direction: ledgerMovements.direction,
        amountMinor: ledgerMovements.amountMinor,
      })
      .from(ledgerMovements)
      .where(
        and(
          eq(ledgerMovements.organizationId, tx.organizationId),
          eq(ledgerMovements.accountId, account.id),
          lte(ledgerMovements.movementDate, asOfDate),
        ),
      );

    return computeDerivedBalanceMinor(account.initialBalanceMinor, movs);
  }

  private async findAccountOrAuditAnomaly(
    tx: TenantTransaction,
    accountId: string,
    forUpdate = false,
  ) {
    const baseQuery = tx.db
      .select()
      .from(financialAccounts)
      .where(
        and(
          eq(financialAccounts.id, accountId),
          eq(financialAccounts.organizationId, tx.organizationId),
        ),
      );

    const rows = forUpdate
      ? await baseQuery.for("update")
      : await baseQuery.limit(1);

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

  private async findEntryOrAuditAnomaly(
    tx: TenantTransaction,
    entryId: string,
    forUpdate = false,
  ) {
    const baseQuery = tx.db
      .select()
      .from(financialEntries)
      .where(
        and(
          eq(financialEntries.id, entryId),
          eq(financialEntries.organizationId, tx.organizationId),
        ),
      );

    const rows = forUpdate
      ? await baseQuery.for("update")
      : await baseQuery.limit(1);

    if (!rows[0]) {
      await this.audit.recordSecurityEvent({
        organizationId: tx.organizationId,
        actorUserId: tx.userId,
        action: "ANOMALOUS_RESOURCE_ACCESS",
        entityType: "financial_entry",
        entityId: entryId,
      });
      throw new ResourceNotFoundError("Lançamento financeiro não encontrado.");
    }
    return rows[0];
  }

  private async ensureAccountActiveInContextInTx(
    tx: TenantTransaction,
    accountId: string,
    contextId: string,
  ) {
    const rows = await tx.db
      .select()
      .from(financialAccounts)
      .where(
        and(
          eq(financialAccounts.id, accountId),
          eq(financialAccounts.organizationId, tx.organizationId),
          eq(financialAccounts.contextId, contextId),
        ),
      )
      .limit(1);

    const acc = rows[0];
    if (!acc) {
      throw new ResourceNotFoundError(
        "Conta financeira não encontrada neste contexto.",
      );
    }
    if (acc.status !== "ACTIVE") {
      throw new DomainInvariantError(
        "Contas arquivadas não aceitam novas movimentações.",
        "ACCOUNT_ARCHIVED",
      );
    }
    return acc;
  }

  private async validateCategoryForEntryInTx(
    tx: TenantTransaction,
    contextId: string,
    entryKind: "INCOME" | "EXPENSE",
    categoryId: string,
    subcategoryId: string | null,
  ): Promise<{ categoryName: string; subcategoryName: string | null }> {
    const catRows = await tx.db
      .select()
      .from(categories)
      .where(
        and(
          eq(categories.id, categoryId),
          eq(categories.organizationId, tx.organizationId),
          eq(categories.contextId, contextId),
        ),
      )
      .limit(1);

    const cat = catRows[0];
    if (!cat) {
      throw new ResourceNotFoundError(
        "Categoria não encontrada neste contexto financeiro.",
      );
    }
    if (cat.nature !== entryKind) {
      const natureLabel = cat.nature === "INCOME" ? "Receita" : "Despesa";
      const kindLabel = entryKind === "INCOME" ? "Receita" : "Despesa";
      throw new DomainInvariantError(
        `Categoria "${cat.name}" (${natureLabel}) incompatível com lançamento do tipo ${kindLabel}.`,
      );
    }

    let subcategoryName: string | null = null;
    if (subcategoryId) {
      const subRows = await tx.db
        .select()
        .from(categories)
        .where(
          and(
            eq(categories.id, subcategoryId),
            eq(categories.organizationId, tx.organizationId),
            eq(categories.contextId, contextId),
          ),
        )
        .limit(1);
      const sub = subRows[0];
      if (!sub || sub.parentId !== categoryId) {
        throw new DomainInvariantError(
          "Subcategoria inválida ou não pertence à categoria principal informada.",
        );
      }
      subcategoryName = sub.name;
    }

    return { categoryName: cat.name, subcategoryName };
  }

  private async getContextTodayInTx(
    tx: TenantTransaction,
    contextId: string,
  ): Promise<string> {
    const rows = await tx.db
      .select({ timezone: financialContexts.timezone })
      .from(financialContexts)
      .where(
        and(
          eq(financialContexts.id, contextId),
          eq(financialContexts.organizationId, tx.organizationId),
        ),
      )
      .limit(1);
    return this.clock.today(rows[0]?.timezone ?? "America/Sao_Paulo")
      .toString();
  }

  private async getOrgBaseCurrencyInTx(tx: TenantTransaction): Promise<string> {
    const rows = await tx.db
      .select({ baseCurrencyCode: organizations.baseCurrencyCode })
      .from(organizations)
      .where(eq(organizations.id, tx.organizationId))
      .limit(1);
    return rows[0]?.baseCurrencyCode?.trim() ?? "BRL";
  }

  private async convertToBaseInTx(
    tx: TenantTransaction,
    amount: Money,
    baseCurrency: string,
    date: string,
  ): Promise<{ amount: Money; rate: string }> {
    if (amount.currencyCode === baseCurrency || amount.isZero()) {
      return {
        amount: amount.currencyCode === baseCurrency
          ? amount
          : Money.zero(baseCurrency),
        rate: "1.00000000",
      };
    }

    // RF-077.1 / PD-04: Never fallback silently to 1:1 on missing exchange rate
    const resolved = await this.currencyService.resolveRateInTx(
      tx,
      amount.currencyCode,
      baseCurrency,
      date,
    );
    return {
      amount: convertMoney(amount, baseCurrency, resolved.rate),
      rate: resolved.rate,
    };
  }

  /**
   * Records an atomic INVOICE_PAYMENT (OUT) ledger movement linked to a credit card payment
   * without ever creating a duplicate financial_entry in DRE (ADR-018, RF-049).
   */
  async createInvoicePaymentMovementInTx(
    tx: TenantTransaction,
    params: {
      contextId: string;
      accountId: string;
      paymentMethodId?: string | null;
      creditCardPaymentId: string;
      amountMinor: bigint;
      currencyCode: string;
      paymentDate: string;
      description: string;
    },
  ): Promise<LedgerMovementDto> {
    const account = await this.ensureAccountActiveInContextInTx(
      tx,
      params.accountId,
      params.contextId,
    );
    const pm = await resolveValidPaymentMethodForAccountInTx(tx, {
      contextId: params.contextId,
      accountId: account.id,
      paymentMethodId: params.paymentMethodId ?? null,
    });
    const accountCurrency = account.currencyCode.trim();
    const invoiceCurrency = params.currencyCode.trim();
    if (accountCurrency !== invoiceCurrency) {
      throw new DomainInvariantError(
        `A conta "${account.name}" possui moeda (${accountCurrency}) diferente da moeda da fatura (${invoiceCurrency}).`,
        "CURRENCY_MISMATCH",
      );
    }

    const money = Money.fromMinor(params.amountMinor, accountCurrency);
    const orgBaseCurrency = await this.getOrgBaseCurrencyInTx(tx);
    const baseConv = await this.convertToBaseInTx(
      tx,
      money,
      orgBaseCurrency,
      params.paymentDate,
    );

    const [created] = await tx.db
      .insert(ledgerMovements)
      .values({
        id: generateUuidV7(),
        organizationId: tx.organizationId,
        contextId: params.contextId,
        accountId: account.id,
        movementType: "INVOICE_PAYMENT",
        direction: "OUT",
        amountMinor: money.amountMinor,
        currencyCode: accountCurrency,
        baseAmountMinor: baseConv.amount.amountMinor > 0n
          ? baseConv.amount.amountMinor
          : money.amountMinor,
        baseCurrencyCode: orgBaseCurrency,
        appliedExchangeRate: baseConv.rate,
        movementDate: params.paymentDate,
        creditCardPaymentId: params.creditCardPaymentId,
        paymentMethodId: pm?.id ?? null,
        description: params.description,
        createdByUserId: tx.userId,
      })
      .returning();

    return toMovementDto(created, pm?.name ?? null);
  }

  /**
   * Reverses an INVOICE_PAYMENT ledger movement via compensating REVERSAL (IN) movement.
   */
  async reverseInvoicePaymentMovementInTx(
    tx: TenantTransaction,
    ledgerMovementId: string,
    reason: string,
    reversalDate: string,
  ): Promise<LedgerMovementDto> {
    const rows = await tx.db
      .select()
      .from(ledgerMovements)
      .where(
        and(
          eq(ledgerMovements.id, ledgerMovementId),
          eq(ledgerMovements.organizationId, tx.organizationId),
        ),
      )
      .for("update");

    const original = rows[0];
    if (!original) {
      throw new ResourceNotFoundError(
        "Movimentação bancária do pagamento da fatura não encontrada.",
      );
    }
    if (original.reversedByMovementId !== null) {
      throw new DomainInvariantError(
        "A movimentação bancária deste pagamento já foi estornada.",
      );
    }

    const reversalId = generateUuidV7();
    const [rev] = await tx.db
      .insert(ledgerMovements)
      .values({
        id: reversalId,
        organizationId: tx.organizationId,
        contextId: original.contextId,
        accountId: original.accountId,
        movementType: "REVERSAL",
        direction: original.direction === "OUT" ? "IN" : "OUT",
        amountMinor: original.amountMinor,
        currencyCode: original.currencyCode,
        baseAmountMinor: original.baseAmountMinor,
        baseCurrencyCode: original.baseCurrencyCode,
        appliedExchangeRate: original.appliedExchangeRate,
        movementDate: reversalDate,
        creditCardPaymentId: original.creditCardPaymentId,
        reversesMovementId: original.id,
        paymentMethodId: original.paymentMethodId ?? null,
        description:
          `Estorno pagamento de fatura: ${original.description} (${reason})`,
        createdByUserId: tx.userId,
      })
      .returning();

    await tx.db
      .update(ledgerMovements)
      .set({ reversedByMovementId: reversalId })
      .where(eq(ledgerMovements.id, original.id));

    return toMovementDto(rev);
  }
}

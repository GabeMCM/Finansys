import type {
  CancelReserveRequest,
  CompleteReserveRequest,
  ConfirmScheduledContributionRequest,
  ContributeToReserveRequest,
  ContributeToReserveResponse,
  CreateReserveRequest,
  DeleteReserveResponse,
  DeleteReserveScheduleResponse,
  FinancialWarning,
  ListReserveMovementsQuery,
  ListReservesQuery,
  RedeemToFreeRequest,
  RedeemToFreeResponse,
  ReserveContributionMode,
  ReserveDto,
  ReserveMovementDto,
  ReserveMovementsPageDto,
  ReserveScheduleDto,
  ReserveScheduleFrequency,
  ReverseReserveMovementRequest,
  ReverseReserveMovementResponse,
  ScheduledContributionItemDto,
  SchedulePlannedVsActualDto,
  SkipScheduledOccurrenceRequest,
  TransferDto,
  UpdateReserveRequest,
  UpdateReserveScheduleStatusRequest,
  UpsertReserveScheduleRequest,
  UtilizeReserveForExpenseRequest,
  UtilizeReserveForExpenseResponse,
} from "@finance/contracts";
import {
  CivilDate,
  computeOperationalWindowEnd,
  convertMoney,
  CurrencyRegistry,
  ExchangeRate,
  Money,
} from "@finance/money";
import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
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
import {
  loadPaymentMethodNamesByIdsInTx,
  resolveOptionalExpectedPaymentMethodInTx,
  resolveValidPaymentMethodForAccountInTx,
} from "../../ledger/application/payment-method-helper.ts";
import type { LedgerService } from "../../ledger/application/ledger-service.ts";
import { loadSubcategoryMultipleAllowedInTx } from "../../ledger/application/subcategory-uniqueness.ts";
import {
  financialAccounts,
  financialEntries,
  transfers,
} from "../../ledger/infrastructure/schema.ts";
import { financialContexts } from "../../organization/infrastructure/schema.ts";
import {
  computeProgressPercentBps,
  computeSuggestedMonthlyContributionMinor,
} from "../domain/reserve-calculator.ts";
import {
  computeScheduleMonthlyPlannedAmounts,
  generateScheduleSlotsForRange,
  yearMonthRangeDates,
} from "../domain/schedule-calculator.ts";
import type { ReserveRepository } from "../infrastructure/reserve-repository.ts";
import {
  financialReserves,
  reserveMovements,
  reserveSchedules,
} from "../infrastructure/schema.ts";
import type { BalanceSummaryService } from "./balance-summary-service.ts";

function toReserveScheduleDto(
  row: typeof reserveSchedules.$inferSelect,
): ReserveScheduleDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    contextId: row.contextId,
    reserveId: row.reserveId,
    plannedAmountMinor: Number(row.plannedAmountMinor),
    currencyCode: row.currencyCode.trim(),
    frequency: row.frequency as ReserveScheduleFrequency,
    customIntervalUnit:
      (row.customIntervalUnit as "DAY" | "WEEK" | "MONTH" | null) ?? null,
    customIntervalValue: row.customIntervalValue ?? null,
    nominalDay: row.nominalDay,
    semiMonthlySecondDay: row.semiMonthlySecondDay ?? null,
    shortMonthPolicy: row.shortMonthPolicy as
      | "LAST_CALENDAR_DAY"
      | "LAST_BUSINESS_DAY",
    weekendPolicy: row.weekendPolicy as
      | "KEEP"
      | "PREVIOUS_FRIDAY"
      | "NEXT_MONDAY",
    startDate: row.startDate,
    endDate: row.endDate ?? null,
    suggestedSourceAccountId: row.suggestedSourceAccountId ?? null,
    suggestedSourcePaymentMethodId: row.suggestedSourcePaymentMethodId ?? null,
    defaultContributionMode: row
      .defaultContributionMode as ReserveContributionMode,
    status: row.status as "ACTIVE" | "PAUSED" | "ENDED",
    skippedOccurrenceKeys: Array.isArray(row.skippedOccurrenceKeys)
      ? row.skippedOccurrenceKeys
      : [],
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toReserveMovementDto(
  row: typeof reserveMovements.$inferSelect,
  extras?: {
    linkedEntryDescription?: string | null;
    linkedTransferDescription?: string | null;
    paymentMethodName?: string | null;
  },
): ReserveMovementDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    contextId: row.contextId,
    reserveId: row.reserveId,
    movementType: row.movementType as ReserveMovementDto["movementType"],
    direction: row.direction as "IN" | "OUT",
    amountMinor: Number(row.amountMinor),
    currencyCode: row.currencyCode.trim(),
    movementDate: row.movementDate,
    notes: row.notes ?? null,
    linkedTransferId: row.linkedTransferId ?? null,
    linkedEntryId: row.linkedEntryId ?? null,
    linkedLedgerMovementId: row.linkedLedgerMovementId ?? null,
    linkedEntryDescription: extras?.linkedEntryDescription ?? null,
    linkedTransferDescription: extras?.linkedTransferDescription ?? null,
    reserveScheduleId: row.reserveScheduleId ?? null,
    scheduleOccurrenceKey: row.scheduleOccurrenceKey ?? null,
    appliedExchangeRate: row.appliedExchangeRate,
    reversesMovementId: row.reversesMovementId ?? null,
    reversedByMovementId: row.reversedByMovementId ?? null,
    paymentMethodId: row.paymentMethodId ?? null,
    paymentMethodName: extras?.paymentMethodName ?? null,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt.toISOString(),
  };
}

function toReserveDto(
  row: typeof financialReserves.$inferSelect,
  accumulatedBalanceMinor: bigint,
  referenceDate: CivilDate,
  extras?: {
    linkedAccountName?: string | null;
    linkedAccountIsLiquid?: boolean | null;
    activeSchedule?: ReserveScheduleDto | null;
  },
): ReserveDto {
  const suggested = computeSuggestedMonthlyContributionMinor({
    status: row.status,
    targetAmountMinor: row.targetAmountMinor,
    targetDate: row.targetDate ? CivilDate.parse(row.targetDate) : null,
    accumulatedBalanceMinor,
    referenceDate,
  });

  return {
    id: row.id,
    organizationId: row.organizationId,
    contextId: row.contextId,
    linkedAccountId: row.linkedAccountId ?? null,
    linkedAccountName: extras?.linkedAccountName ?? null,
    linkedAccountIsLiquid: extras?.linkedAccountIsLiquid ?? null,
    name: row.name,
    description: row.description ?? null,
    currencyCode: row.currencyCode.trim(),
    targetAmountMinor: row.targetAmountMinor !== null
      ? Number(row.targetAmountMinor)
      : null,
    targetDate: row.targetDate ?? null,
    plannedMonthlyContributionMinor:
      row.plannedMonthlyContributionMinor !== null
        ? Number(row.plannedMonthlyContributionMinor)
        : null,
    accumulatedBalanceMinor: Number(accumulatedBalanceMinor),
    suggestedMonthlyContributionMinor: suggested !== null
      ? Number(suggested)
      : null,
    progressPercentBps: computeProgressPercentBps(
      accumulatedBalanceMinor,
      row.targetAmountMinor,
    ),
    status: row.status as ReserveDto["status"],
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    cancellationReason: row.cancellationReason ?? null,
    activeSchedule: extras?.activeSchedule ?? null,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export class ReserveService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly authz: AuthorizationService,
    private readonly audit: AuditService,
    private readonly currencyService: CurrencyService,
    private readonly ledgerService: LedgerService,
    private readonly reserveRepo: ReserveRepository,
    private readonly balanceSummaryService: BalanceSummaryService,
    private readonly clock: ClockPort = new SystemClock(),
  ) {}

  private async getContextTodayInTx(
    tx: TenantTransaction,
    contextId: string,
  ): Promise<CivilDate> {
    const rows = await tx.db
      .select({
        timezone: financialContexts.timezone,
        defaultCurrencyCode: financialContexts.defaultCurrencyCode,
      })
      .from(financialContexts)
      .where(
        and(
          eq(financialContexts.id, contextId),
          eq(financialContexts.organizationId, tx.organizationId),
        ),
      )
      .limit(1);

    if (!rows[0]) {
      throw new ResourceNotFoundError("Contexto financeiro não encontrado.");
    }
    return this.clock.today(rows[0].timezone);
  }

  private async findReserveOrAuditAnomaly(
    tx: TenantTransaction,
    reserveId: string,
    forUpdate = false,
  ): Promise<typeof financialReserves.$inferSelect> {
    const reserve = await this.reserveRepo.findReserveByIdInTx(
      tx,
      reserveId,
      forUpdate,
    );
    if (!reserve) {
      await this.audit.recordSecurityEvent({
        organizationId: tx.organizationId,
        actorUserId: tx.userId,
        action: "ANOMALOUS_RESOURCE_ACCESS",
        entityType: "financial_reserve",
        entityId: reserveId,
      });
      throw new ResourceNotFoundError("Reserva financeira não encontrada.");
    }
    return reserve;
  }

  private async buildReserveDtoInTx(
    tx: TenantTransaction,
    reserve: typeof financialReserves.$inferSelect,
  ): Promise<ReserveDto> {
    const [balance, today, schedule] = await Promise.all([
      this.reserveRepo.deriveReserveBalanceInTx(tx, reserve.id),
      this.getContextTodayInTx(tx, reserve.contextId),
      this.reserveRepo.findScheduleByReserveIdInTx(tx, reserve.id),
    ]);

    let linkedAccountName: string | null = null;
    let linkedAccountIsLiquid: boolean | null = null;
    if (reserve.linkedAccountId) {
      const accRows = await tx.db
        .select({
          name: financialAccounts.name,
          isLiquid: financialAccounts.isLiquid,
        })
        .from(financialAccounts)
        .where(
          and(
            eq(financialAccounts.id, reserve.linkedAccountId),
            eq(financialAccounts.organizationId, tx.organizationId),
          ),
        )
        .limit(1);
      if (accRows[0]) {
        linkedAccountName = accRows[0].name;
        linkedAccountIsLiquid = accRows[0].isLiquid;
      }
    }

    return toReserveDto(reserve, balance, today, {
      linkedAccountName,
      linkedAccountIsLiquid,
      activeSchedule: schedule ? toReserveScheduleDto(schedule) : null,
    });
  }

  private async validateLinkedAccountInTx(
    tx: TenantTransaction,
    contextId: string,
    accountId: string,
    expectedCurrency?: string,
  ): Promise<typeof financialAccounts.$inferSelect> {
    const rows = await tx.db
      .select()
      .from(financialAccounts)
      .where(
        and(
          eq(financialAccounts.id, accountId),
          eq(financialAccounts.organizationId, tx.organizationId),
        ),
      )
      .limit(1);

    const acc = rows[0];
    if (!acc) {
      throw new ResourceNotFoundError(
        "Conta financeira vinculada não encontrada.",
      );
    }
    if (acc.contextId !== contextId) {
      throw new DomainInvariantError(
        "A conta vinculada deve pertencer ao mesmo contexto financeiro da reserva.",
        "RESERVE_CONTEXT_MISMATCH",
      );
    }
    if (acc.status !== "ACTIVE") {
      throw new DomainInvariantError(
        "Não é possível vincular reserva a uma conta arquivada.",
        "ACCOUNT_ARCHIVED",
      );
    }
    if (expectedCurrency && acc.currencyCode.trim() !== expectedCurrency) {
      throw new DomainInvariantError(
        "A moeda da reserva deve ser idêntica à moeda da conta vinculada.",
        "RESERVE_ACCOUNT_CURRENCY_MISMATCH",
      );
    }
    return acc;
  }

  private async executeContributionInTx(
    tx: TenantTransaction,
    reserve: typeof financialReserves.$inferSelect,
    input: {
      mode: ReserveContributionMode;
      amountMinor: number;
      movementDate: string;
      sourceAccountId?: string;
      targetAccountId?: string;
      paymentMethodId?: string | null;
      exchangeRate?: string;
      isCustomRate?: boolean;
      notes?: string | null;
      scheduleId?: string;
      scheduleOccurrenceKey?: string;
    },
  ): Promise<{
    movement: typeof reserveMovements.$inferSelect;
    transfer: TransferDto | null;
  }> {
    if (reserve.status !== "ACTIVE") {
      throw new DomainInvariantError(
        "Apenas reservas ativas aceitam novos aportes.",
        "RESERVE_IMMUTABLE_STATE",
      );
    }

    if (input.mode === "VIRTUAL" && input.paymentMethodId) {
      throw new DomainInvariantError(
        "Aportes virtuais não utilizam forma de pagamento bancária.",
        "PAYMENT_METHOD_ACCOUNT_MISMATCH",
      );
    }

    const reserveCurrency = reserve.currencyCode.trim();
    Money.fromMinor(input.amountMinor, reserveCurrency);

    let linkedTransferId: string | null = null;
    let appliedExchangeRate = "1.00000000";
    let transferDto: TransferDto | null = null;
    let resolvedPaymentMethodId: string | null = null;

    if (input.mode === "TRANSFER") {
      const targetAccountId = input.targetAccountId ?? reserve.linkedAccountId;
      if (!targetAccountId) {
        throw new DomainInvariantError(
          "Informe a conta de destino ou vincule uma conta à reserva para realizar aporte com transferência.",
        );
      }
      if (!input.sourceAccountId) {
        throw new DomainInvariantError(
          "A conta de origem é obrigatória para aporte com transferência.",
        );
      }
      if (input.sourceAccountId === targetAccountId) {
        throw new DomainInvariantError(
          "As contas de origem e destino da transferência devem ser distintas.",
        );
      }

      const accRows = await tx.db
        .select()
        .from(financialAccounts)
        .where(
          and(
            eq(financialAccounts.organizationId, tx.organizationId),
            inArray(financialAccounts.id, [
              input.sourceAccountId,
              targetAccountId,
            ]),
          ),
        );
      const sourceAcc = accRows.find((a) => a.id === input.sourceAccountId);
      const targetAcc = accRows.find((a) => a.id === targetAccountId);
      if (!sourceAcc || !targetAcc) {
        throw new ResourceNotFoundError(
          "Conta de origem ou destino não encontrada.",
        );
      }
      if (targetAcc.contextId !== reserve.contextId) {
        throw new DomainInvariantError(
          "A conta de destino do aporte deve pertencer ao contexto da reserva.",
          "RESERVE_CONTEXT_MISMATCH",
        );
      }
      if (targetAcc.currencyCode.trim() !== reserveCurrency) {
        throw new DomainInvariantError(
          "A moeda da conta de destino deve coincidir com a moeda da reserva.",
          "RESERVE_ACCOUNT_CURRENCY_MISMATCH",
        );
      }

      const sourceCurrency = sourceAcc.currencyCode.trim();
      let sourceAmountMinor = input.amountMinor;
      let targetAmountMinor: number | undefined;
      let resolvedRate = input.exchangeRate;

      if (sourceCurrency !== reserveCurrency) {
        targetAmountMinor = input.amountMinor;
        if (input.exchangeRate) {
          const rate = ExchangeRate.of(
            sourceCurrency,
            reserveCurrency,
            input.exchangeRate,
          );
          const invertedRate = rate.invert();
          const sourceMoney = convertMoney(
            Money.fromMinor(input.amountMinor, reserveCurrency),
            sourceCurrency,
            invertedRate,
          );
          sourceAmountMinor = Number(sourceMoney.amountMinor);
          resolvedRate = input.exchangeRate;
        } else {
          const resolved = await this.currencyService.resolveRateInTx(
            tx,
            reserveCurrency,
            sourceCurrency,
            input.movementDate,
          );
          const targetMoney = Money.fromMinor(
            input.amountMinor,
            reserveCurrency,
          );
          sourceAmountMinor = Number(
            convertMoney(targetMoney, sourceCurrency, resolved.rate)
              .amountMinor,
          );
          const forward = await this.currencyService.resolveRateInTx(
            tx,
            sourceCurrency,
            reserveCurrency,
            input.movementDate,
          );
          resolvedRate = forward.rate;
        }
      }

      const pm = await resolveValidPaymentMethodForAccountInTx(tx, {
        contextId: sourceAcc.contextId,
        accountId: sourceAcc.id,
        paymentMethodId: input.paymentMethodId ?? null,
      });
      resolvedPaymentMethodId = pm?.id ?? null;

      const trRes = await this.ledgerService.createTransferInTx(tx, {
        sourceAccountId: input.sourceAccountId,
        targetAccountId,
        sourcePaymentMethodId: resolvedPaymentMethodId,
        sourceAmountMinor,
        targetAmountMinor,
        exchangeRate: resolvedRate,
        isCustomRate: input.isCustomRate ?? false,
        transferDate: input.movementDate,
        description: `Aporte para reserva: ${reserve.name}`,
        notes: input.notes ?? null,
      });

      linkedTransferId = trRes.transfer.id;
      appliedExchangeRate = trRes.transfer.appliedExchangeRate;
      transferDto = trRes.transfer;
    }

    if (input.scheduleId && input.scheduleOccurrenceKey) {
      const existing = await tx.db
        .select({ id: reserveMovements.id })
        .from(reserveMovements)
        .where(
          and(
            eq(reserveMovements.organizationId, tx.organizationId),
            eq(reserveMovements.reserveScheduleId, input.scheduleId),
            eq(
              reserveMovements.scheduleOccurrenceKey,
              input.scheduleOccurrenceKey,
            ),
            sql`${reserveMovements.reversedByMovementId} IS NULL`,
          ),
        )
        .limit(1);
      if (existing.length > 0) {
        throw new DuplicateResourceError(
          "Esta parcela do cronograma de aporte já foi confirmada.",
        );
      }
    }

    const movementId = generateUuidV7();
    const [createdMovement] = await tx.db
      .insert(reserveMovements)
      .values({
        id: movementId,
        organizationId: tx.organizationId,
        contextId: reserve.contextId,
        reserveId: reserve.id,
        movementType: "CONTRIBUTION",
        direction: "IN",
        amountMinor: BigInt(input.amountMinor),
        currencyCode: reserveCurrency,
        movementDate: input.movementDate,
        notes: input.notes ?? null,
        linkedTransferId,
        reserveScheduleId: input.scheduleId ?? null,
        scheduleOccurrenceKey: input.scheduleOccurrenceKey ?? null,
        appliedExchangeRate,
        paymentMethodId: resolvedPaymentMethodId,
        createdByUserId: tx.userId,
      })
      .returning();

    return { movement: createdMovement, transfer: transferDto };
  }

  private async executeRedeemInTx(
    tx: TenantTransaction,
    reserve: typeof financialReserves.$inferSelect,
    input: {
      amountMinor: bigint;
      movementDate: string;
      notes?: string | null;
      optionalTransfer?: {
        sourceAccountId: string;
        targetAccountId: string;
        sourcePaymentMethodId?: string | null;
        destinationPaymentMethodId?: string | null;
        exchangeRate?: string;
        isCustomRate?: boolean;
      };
    },
  ): Promise<{
    movement: typeof reserveMovements.$inferSelect;
    transfer: TransferDto | null;
  }> {
    if (reserve.status !== "ACTIVE") {
      throw new DomainInvariantError(
        "Apenas reservas ativas aceitam resgates.",
        "RESERVE_IMMUTABLE_STATE",
      );
    }

    const currentBalance = await this.reserveRepo.deriveReserveBalanceInTx(
      tx,
      reserve.id,
    );
    if (input.amountMinor > currentBalance) {
      throw new DomainInvariantError(
        "Saldo insuficiente na reserva para o resgate solicitado.",
        "RESERVE_INSUFFICIENT_BALANCE",
      );
    }

    let linkedTransferId: string | null = null;
    let appliedExchangeRate = "1.00000000";
    let transferDto: TransferDto | null = null;
    let resolvedPaymentMethodId: string | null = null;

    if (input.optionalTransfer) {
      const sourceAccRows = await tx.db
        .select({
          id: financialAccounts.id,
          contextId: financialAccounts.contextId,
          currencyCode: financialAccounts.currencyCode,
        })
        .from(financialAccounts)
        .where(
          and(
            eq(financialAccounts.id, input.optionalTransfer.sourceAccountId),
            eq(financialAccounts.organizationId, tx.organizationId),
          ),
        )
        .limit(1);

      const sourceAccount = sourceAccRows[0];
      if (!sourceAccount) {
        throw new ResourceNotFoundError("Conta de origem não encontrada.");
      }
      if (sourceAccount.contextId !== reserve.contextId) {
        throw new DomainInvariantError(
          "A conta de origem da transferência de resgate deve pertencer ao mesmo contexto financeiro da reserva.",
          "RESERVE_CONTEXT_MISMATCH",
        );
      }
      if (sourceAccount.currencyCode.trim() !== reserve.currencyCode.trim()) {
        throw new DomainInvariantError(
          `A conta de origem possui moeda (${sourceAccount.currencyCode.trim()}) diferente da moeda da reserva (${reserve.currencyCode.trim()}).`,
          "RESERVE_ACCOUNT_CURRENCY_MISMATCH",
        );
      }

      const trRes = await this.ledgerService.createTransferInTx(tx, {
        sourceAccountId: input.optionalTransfer.sourceAccountId,
        targetAccountId: input.optionalTransfer.targetAccountId,
        sourcePaymentMethodId: input.optionalTransfer.sourcePaymentMethodId ??
          null,
        destinationPaymentMethodId:
          input.optionalTransfer.destinationPaymentMethodId ?? null,
        sourceAmountMinor: Number(input.amountMinor),
        exchangeRate: input.optionalTransfer.exchangeRate,
        isCustomRate: input.optionalTransfer.isCustomRate ?? false,
        transferDate: input.movementDate,
        description: `Resgate da reserva: ${reserve.name}`,
        notes: input.notes ?? null,
      });
      linkedTransferId = trRes.transfer.id;
      appliedExchangeRate = trRes.transfer.appliedExchangeRate;
      transferDto = trRes.transfer;
      resolvedPaymentMethodId = trRes.transfer.destinationPaymentMethodId ??
        trRes.transfer.sourcePaymentMethodId ??
        null;
    }

    const [createdMovement] = await tx.db
      .insert(reserveMovements)
      .values({
        id: generateUuidV7(),
        organizationId: tx.organizationId,
        contextId: reserve.contextId,
        reserveId: reserve.id,
        movementType: "RETURN_TO_FREE",
        direction: "OUT",
        amountMinor: input.amountMinor,
        currencyCode: reserve.currencyCode.trim(),
        movementDate: input.movementDate,
        notes: input.notes ?? null,
        linkedTransferId,
        appliedExchangeRate,
        paymentMethodId: resolvedPaymentMethodId,
        createdByUserId: tx.userId,
      })
      .returning();

    return { movement: createdMovement, transfer: transferDto };
  }

  // =========================================================================
  // CRUD & Lifecycle
  // =========================================================================

  async listReserves(
    organizationId: string,
    userId: string,
    contextId: string,
    query: ListReservesQuery,
  ): Promise<ReserveDto[]> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(tx, contextId, "reserve:read");
      const today = await this.getContextTodayInTx(tx, contextId);

      const conditions = [
        eq(financialReserves.organizationId, tx.organizationId),
        eq(financialReserves.contextId, contextId),
      ];
      if (query.status) {
        conditions.push(eq(financialReserves.status, query.status));
      }
      if (query.linkedAccountId) {
        conditions.push(
          eq(financialReserves.linkedAccountId, query.linkedAccountId),
        );
      }

      const rows = await tx.db
        .select()
        .from(financialReserves)
        .where(and(...conditions))
        .orderBy(financialReserves.createdAt);

      if (rows.length === 0) {
        return [];
      }

      const reserveIds = rows.map((r) => r.id);
      const balancesMap = await this.reserveRepo.deriveReserveBalancesMapInTx(
        tx,
        contextId,
        reserveIds,
      );

      const accountIds = Array.from(
        new Set(
          rows.map((r) => r.linkedAccountId).filter((id): id is string =>
            Boolean(id)
          ),
        ),
      );
      const accountsMap = new Map<
        string,
        { name: string; isLiquid: boolean }
      >();
      if (accountIds.length > 0) {
        const accRows = await tx.db
          .select({
            id: financialAccounts.id,
            name: financialAccounts.name,
            isLiquid: financialAccounts.isLiquid,
          })
          .from(financialAccounts)
          .where(
            and(
              eq(financialAccounts.organizationId, tx.organizationId),
              inArray(financialAccounts.id, accountIds),
            ),
          );
        for (const a of accRows) {
          accountsMap.set(a.id, { name: a.name, isLiquid: a.isLiquid });
        }
      }

      const scheduleRows = await tx.db
        .select()
        .from(reserveSchedules)
        .where(
          and(
            eq(reserveSchedules.organizationId, tx.organizationId),
            inArray(reserveSchedules.reserveId, reserveIds),
          ),
        );
      const schedulesMap = new Map<string, ReserveScheduleDto>();
      for (const s of scheduleRows) {
        schedulesMap.set(s.reserveId, toReserveScheduleDto(s));
      }

      return rows.map((r) => {
        const acc = r.linkedAccountId
          ? accountsMap.get(r.linkedAccountId)
          : undefined;
        return toReserveDto(r, balancesMap.get(r.id) ?? 0n, today, {
          linkedAccountName: acc?.name ?? null,
          linkedAccountIsLiquid: acc?.isLiquid ?? null,
          activeSchedule: schedulesMap.get(r.id) ?? null,
        });
      });
    });
  }

  async createReserve(
    organizationId: string,
    userId: string,
    contextId: string,
    input: CreateReserveRequest,
    idempotencyKey?: string,
  ): Promise<{
    status: number;
    body: ReserveDto;
    warnings: FinancialWarning[];
  }> {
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
            path: `/api/v1/contexts/${contextId}/reserves`,
            payload: input,
            successStatus: 201,
          },
          async () => {
            await this.authz.requireContextPermission(
              tx,
              contextId,
              "reserve:manage",
            );

            const ctxRows = await tx.db
              .select({
                defaultCurrencyCode: financialContexts.defaultCurrencyCode,
              })
              .from(financialContexts)
              .where(
                and(
                  eq(financialContexts.id, contextId),
                  eq(financialContexts.organizationId, tx.organizationId),
                ),
              )
              .limit(1);
            if (!ctxRows[0]) {
              throw new ResourceNotFoundError(
                "Contexto financeiro não encontrado.",
              );
            }

            let currencyCode = input.currencyCode
              ? CurrencyRegistry.get(input.currencyCode).code
              : ctxRows[0].defaultCurrencyCode.trim();

            if (input.linkedAccountId) {
              const acc = await this.validateLinkedAccountInTx(
                tx,
                contextId,
                input.linkedAccountId,
                input.currencyCode ? currencyCode : undefined,
              );
              currencyCode = acc.currencyCode.trim();
            }

            const reserveId = generateUuidV7();
            const [created] = await tx.db
              .insert(financialReserves)
              .values({
                id: reserveId,
                organizationId: tx.organizationId,
                contextId,
                linkedAccountId: input.linkedAccountId ?? null,
                name: input.name,
                description: input.description ?? null,
                currencyCode,
                targetAmountMinor: input.targetAmountMinor !== undefined &&
                    input.targetAmountMinor !== null
                  ? BigInt(input.targetAmountMinor)
                  : null,
                targetDate: input.targetDate ?? null,
                plannedMonthlyContributionMinor:
                  input.plannedMonthlyContributionMinor !== undefined &&
                    input.plannedMonthlyContributionMinor !== null
                    ? BigInt(input.plannedMonthlyContributionMinor)
                    : null,
                status: "ACTIVE",
                createdByUserId: tx.userId,
              })
              .returning();

            if (input.initialContribution) {
              await this.executeContributionInTx(
                tx,
                created,
                input.initialContribution,
              );
            }

            const dto = await this.buildReserveDtoInTx(tx, created);
            await this.audit.log(tx, {
              contextId,
              action: "RESERVE_CREATED",
              entityType: "financial_reserve",
              entityId: reserveId,
              afterState: {
                name: created.name,
                currencyCode,
                linkedAccountId: created.linkedAccountId,
                accumulatedBalanceMinor: dto.accumulatedBalanceMinor,
              },
            });

            return dto;
          },
        );

        warnings = await this.balanceSummaryService.evaluateContextInTx(
          tx,
          contextId,
        );
        return res;
      },
    );

    return { status: result.status, body: result.body, warnings };
  }

  async getReserveDetail(
    organizationId: string,
    userId: string,
    reserveId: string,
  ): Promise<ReserveDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const reserve = await this.findReserveOrAuditAnomaly(tx, reserveId);
      await this.authz.requireContextPermission(
        tx,
        reserve.contextId,
        "reserve:read",
      );
      return await this.buildReserveDtoInTx(tx, reserve);
    });
  }

  async updateReserve(
    organizationId: string,
    userId: string,
    reserveId: string,
    input: UpdateReserveRequest,
  ): Promise<{ reserve: ReserveDto; warnings: FinancialWarning[] }> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const reserve = await this.findReserveOrAuditAnomaly(tx, reserveId, true);
      await this.authz.requireContextPermission(
        tx,
        reserve.contextId,
        "reserve:manage",
      );

      if (reserve.status !== "ACTIVE") {
        throw new DomainInvariantError(
          "Apenas reservas ativas podem ser editadas.",
          "RESERVE_IMMUTABLE_STATE",
        );
      }

      const nextCurrencyCode = input.currencyCode
        ? CurrencyRegistry.get(input.currencyCode).code
        : reserve.currencyCode.trim();
      const currencyChanged = nextCurrencyCode !== reserve.currencyCode.trim();
      if (currencyChanged) {
        const refs = await this.countReserveReferencesInTx(tx, reserveId);
        if (refs.total > 0) {
          throw new DomainInvariantError(
            `Não é possível alterar a moeda da reserva "${reserve.name}" porque ela já possui ${refs.total} movimentação(ões) ou vínculo(s) (${refs.summary}).`,
            "RESOURCE_HAS_MOVEMENTS",
          );
        }
      }

      const nextLinkedAccountId = input.linkedAccountId !== undefined
        ? input.linkedAccountId
        : reserve.linkedAccountId;
      if (nextLinkedAccountId) {
        await this.validateLinkedAccountInTx(
          tx,
          reserve.contextId,
          nextLinkedAccountId,
          nextCurrencyCode,
        );
      }

      const [updated] = await tx.db
        .update(financialReserves)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined
            ? { description: input.description }
            : {}),
          ...(currencyChanged ? { currencyCode: nextCurrencyCode } : {}),
          ...(input.linkedAccountId !== undefined
            ? { linkedAccountId: input.linkedAccountId }
            : {}),
          ...(input.targetAmountMinor !== undefined
            ? {
              targetAmountMinor: input.targetAmountMinor !== null
                ? BigInt(input.targetAmountMinor)
                : null,
            }
            : {}),
          ...(input.targetDate !== undefined
            ? { targetDate: input.targetDate }
            : {}),
          ...(input.plannedMonthlyContributionMinor !== undefined
            ? {
              plannedMonthlyContributionMinor:
                input.plannedMonthlyContributionMinor !== null
                  ? BigInt(input.plannedMonthlyContributionMinor)
                  : null,
            }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(financialReserves.id, reserve.id))
        .returning();

      await this.audit.log(tx, {
        contextId: reserve.contextId,
        action: "RESERVE_UPDATED",
        entityType: "financial_reserve",
        entityId: reserve.id,
        beforeState: {
          name: reserve.name,
          linkedAccountId: reserve.linkedAccountId,
          targetAmountMinor: reserve.targetAmountMinor !== null
            ? Number(reserve.targetAmountMinor)
            : null,
        },
        afterState: {
          name: updated.name,
          linkedAccountId: updated.linkedAccountId,
          targetAmountMinor: updated.targetAmountMinor !== null
            ? Number(updated.targetAmountMinor)
            : null,
        },
      });

      const dto = await this.buildReserveDtoInTx(tx, updated);
      const warnings = await this.balanceSummaryService.evaluateContextInTx(
        tx,
        reserve.contextId,
      );
      return { reserve: dto, warnings };
    });
  }

  async deleteReserve(
    organizationId: string,
    userId: string,
    reserveId: string,
  ): Promise<DeleteReserveResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const reserve = await this.findReserveOrAuditAnomaly(tx, reserveId, true);
      await this.authz.requireContextPermission(
        tx,
        reserve.contextId,
        "reserve:manage",
      );

      const refs = await this.countReserveReferencesInTx(tx, reserveId);
      if (refs.total > 0) {
        throw new DomainInvariantError(
          `Não é possível excluir a reserva "${reserve.name}" porque ela possui ${refs.total} vínculo(s) ou movimentação(ões) (${refs.summary}). Cancele-a ou conclua-a em vez de excluir.`,
          "RESOURCE_HAS_MOVEMENTS",
        );
      }

      await tx.db
        .delete(financialReserves)
        .where(
          and(
            eq(financialReserves.id, reserveId),
            eq(financialReserves.organizationId, tx.organizationId),
          ),
        );

      await this.audit.log(tx, {
        contextId: reserve.contextId,
        action: "RESERVE_DELETED",
        entityType: "financial_reserve",
        entityId: reserveId,
        beforeState: {
          name: reserve.name,
          currencyCode: reserve.currencyCode.trim(),
          status: reserve.status,
        },
      });

      return { deletedReserveId: reserveId };
    });
  }

  private async countReserveReferencesInTx(
    tx: TenantTransaction,
    reserveId: string,
  ): Promise<{ total: number; summary: string }> {
    const res = await tx.db.execute(sql`
      SELECT
        (SELECT COUNT(*)::int FROM reserve_movements WHERE organization_id = ${tx.organizationId} AND reserve_id = ${reserveId}::uuid) AS movements,
        (SELECT COUNT(*)::int FROM reserve_schedules WHERE organization_id = ${tx.organizationId} AND reserve_id = ${reserveId}::uuid) AS schedules,
        (SELECT COUNT(*)::int FROM credit_card_payments WHERE organization_id = ${tx.organizationId} AND reserve_id = ${reserveId}::uuid) AS card_payments,
        (SELECT COUNT(*)::int FROM annual_budget_items WHERE organization_id = ${tx.organizationId} AND reserve_id = ${reserveId}::uuid) AS budget_items
    `);
    const r = (res as unknown as Array<Record<string, number>>)[0] ?? {};
    const movements = Number(r.movements ?? 0);
    const schedules = Number(r.schedules ?? 0);
    const cardPayments = Number(r.card_payments ?? 0);
    const budgetItems = Number(r.budget_items ?? 0);
    const total = movements + schedules + cardPayments + budgetItems;
    const parts: string[] = [];
    if (movements > 0) parts.push(`${movements} movimentação(ões)`);
    if (schedules > 0) parts.push(`${schedules} cronograma(s)`);
    if (cardPayments > 0) parts.push(`${cardPayments} pagamento(s) de fatura`);
    if (budgetItems > 0) parts.push(`${budgetItems} item(ns) de orçamento`);
    return { total, summary: parts.join(", ") };
  }

  async completeReserve(
    organizationId: string,
    userId: string,
    reserveId: string,
    input: CompleteReserveRequest,
  ): Promise<{ reserve: ReserveDto; warnings: FinancialWarning[] }> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const reserve = await this.findReserveOrAuditAnomaly(tx, reserveId, true);
      await this.authz.requireContextPermission(
        tx,
        reserve.contextId,
        "reserve:manage",
      );

      if (reserve.status !== "ACTIVE") {
        throw new DomainInvariantError(
          "Esta reserva já foi encerrada e não pode ser concluída novamente.",
          "RESERVE_IMMUTABLE_STATE",
        );
      }

      const currentBalance = await this.reserveRepo.deriveReserveBalanceInTx(
        tx,
        reserve.id,
      );
      const today = await this.getContextTodayInTx(tx, reserve.contextId);

      if (currentBalance > 0n) {
        if (input.remainingBalanceAction === "REQUIRE_ZERO") {
          throw new DomainInvariantError(
            "A reserva ainda possui saldo acumulado. Resgate ou utilize o saldo antes de concluir, ou escolha retornar o saldo restante ao saldo livre.",
            "RESERVE_NON_ZERO_BALANCE",
          );
        }

        const optionalTransfer = input.transferBackToAccountId &&
            reserve.linkedAccountId &&
            input.transferBackToAccountId !== reserve.linkedAccountId
          ? {
            sourceAccountId: reserve.linkedAccountId,
            targetAccountId: input.transferBackToAccountId,
          }
          : undefined;

        await this.executeRedeemInTx(tx, reserve, {
          amountMinor: currentBalance,
          movementDate: input.movementDate ?? today.toString(),
          notes: input.notes ??
            "Retorno automático ao saldo livre na conclusão da reserva.",
          optionalTransfer,
        });
      }

      const [updated] = await tx.db
        .update(financialReserves)
        .set({
          status: "COMPLETED",
          completedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(financialReserves.id, reserve.id))
        .returning();

      await tx.db
        .update(reserveSchedules)
        .set({ status: "ENDED", updatedAt: new Date() })
        .where(
          and(
            eq(reserveSchedules.organizationId, tx.organizationId),
            eq(reserveSchedules.reserveId, reserve.id),
            inArray(reserveSchedules.status, ["ACTIVE", "PAUSED"]),
          ),
        );

      await this.audit.log(tx, {
        contextId: reserve.contextId,
        action: "RESERVE_COMPLETED",
        entityType: "financial_reserve",
        entityId: reserve.id,
        beforeState: { status: reserve.status },
        afterState: { status: "COMPLETED" },
      });

      const dto = await this.buildReserveDtoInTx(tx, updated);
      const warnings = await this.balanceSummaryService.evaluateContextInTx(
        tx,
        reserve.contextId,
      );
      return { reserve: dto, warnings };
    });
  }

  async cancelReserve(
    organizationId: string,
    userId: string,
    reserveId: string,
    input: CancelReserveRequest,
  ): Promise<{ reserve: ReserveDto; warnings: FinancialWarning[] }> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const reserve = await this.findReserveOrAuditAnomaly(tx, reserveId, true);
      await this.authz.requireContextPermission(
        tx,
        reserve.contextId,
        "reserve:manage",
      );

      if (reserve.status !== "ACTIVE") {
        throw new DomainInvariantError(
          "Esta reserva já foi encerrada e não pode ser cancelada novamente.",
          "RESERVE_IMMUTABLE_STATE",
        );
      }

      const currentBalance = await this.reserveRepo.deriveReserveBalanceInTx(
        tx,
        reserve.id,
      );
      const today = await this.getContextTodayInTx(tx, reserve.contextId);

      if (currentBalance > 0n) {
        if (input.remainingBalanceAction === "REQUIRE_ZERO") {
          throw new DomainInvariantError(
            "A reserva ainda possui saldo acumulado. Resgate ou utilize o saldo antes de cancelar, ou escolha retornar o saldo restante ao saldo livre.",
            "RESERVE_NON_ZERO_BALANCE",
          );
        }

        const optionalTransfer = input.transferBackToAccountId &&
            reserve.linkedAccountId &&
            input.transferBackToAccountId !== reserve.linkedAccountId
          ? {
            sourceAccountId: reserve.linkedAccountId,
            targetAccountId: input.transferBackToAccountId,
          }
          : undefined;

        await this.executeRedeemInTx(tx, reserve, {
          amountMinor: currentBalance,
          movementDate: input.movementDate ?? today.toString(),
          notes: `Retorno ao saldo livre no cancelamento: ${input.reason}`,
          optionalTransfer,
        });
      }

      const [updated] = await tx.db
        .update(financialReserves)
        .set({
          status: "CANCELLED",
          cancelledAt: new Date(),
          cancellationReason: input.reason,
          updatedAt: new Date(),
        })
        .where(eq(financialReserves.id, reserve.id))
        .returning();

      await tx.db
        .update(reserveSchedules)
        .set({ status: "ENDED", updatedAt: new Date() })
        .where(
          and(
            eq(reserveSchedules.organizationId, tx.organizationId),
            eq(reserveSchedules.reserveId, reserve.id),
            inArray(reserveSchedules.status, ["ACTIVE", "PAUSED"]),
          ),
        );

      await this.audit.log(tx, {
        contextId: reserve.contextId,
        action: "RESERVE_CANCELLED",
        entityType: "financial_reserve",
        entityId: reserve.id,
        beforeState: { status: reserve.status },
        afterState: { status: "CANCELLED", reason: input.reason },
      });

      const dto = await this.buildReserveDtoInTx(tx, updated);
      const warnings = await this.balanceSummaryService.evaluateContextInTx(
        tx,
        reserve.contextId,
      );
      return { reserve: dto, warnings };
    });
  }

  // =========================================================================
  // Reserve Movements (Statement, Contribute, Redeem, Utilize, Reverse)
  // =========================================================================

  async listMovements(
    organizationId: string,
    userId: string,
    reserveId: string,
    query: ListReserveMovementsQuery,
  ): Promise<ReserveMovementsPageDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const reserve = await this.findReserveOrAuditAnomaly(tx, reserveId);
      await this.authz.requireContextPermission(
        tx,
        reserve.contextId,
        "reserve:read",
      );

      const conditions = [
        eq(reserveMovements.organizationId, tx.organizationId),
        eq(reserveMovements.reserveId, reserveId),
      ];
      if (query.from) {
        conditions.push(gte(reserveMovements.movementDate, query.from));
      }
      if (query.to) {
        conditions.push(lte(reserveMovements.movementDate, query.to));
      }
      if (query.movementType) {
        conditions.push(
          eq(reserveMovements.movementType, query.movementType),
        );
      }

      const countRows = await tx.db
        .select({ count: sql<number>`count(*)::int` })
        .from(reserveMovements)
        .where(and(...conditions));
      const totalItems = countRows[0]?.count ?? 0;

      const offset = (query.page - 1) * query.pageSize;
      const rows = await tx.db
        .select()
        .from(reserveMovements)
        .where(and(...conditions))
        .orderBy(
          desc(reserveMovements.movementDate),
          desc(reserveMovements.createdAt),
        )
        .limit(query.pageSize)
        .offset(offset);

      const entryIds = Array.from(
        new Set(
          rows.map((r) => r.linkedEntryId).filter((id): id is string =>
            Boolean(id)
          ),
        ),
      );
      const transferIds = Array.from(
        new Set(
          rows.map((r) => r.linkedTransferId).filter((id): id is string =>
            Boolean(id)
          ),
        ),
      );

      const entryDescMap = new Map<string, string>();
      if (entryIds.length > 0) {
        const entryRows = await tx.db
          .select({
            id: financialEntries.id,
            description: financialEntries.description,
          })
          .from(financialEntries)
          .where(
            and(
              eq(financialEntries.organizationId, tx.organizationId),
              inArray(financialEntries.id, entryIds),
            ),
          );
        for (const e of entryRows) {
          entryDescMap.set(e.id, e.description);
        }
      }

      const transferDescMap = new Map<string, string>();
      if (transferIds.length > 0) {
        const trRows = await tx.db
          .select({
            id: transfers.id,
            description: transfers.description,
          })
          .from(transfers)
          .where(
            and(
              eq(transfers.organizationId, tx.organizationId),
              inArray(transfers.id, transferIds),
            ),
          );
        for (const t of trRows) {
          transferDescMap.set(t.id, t.description);
        }
      }

      const pmNames = await loadPaymentMethodNamesByIdsInTx(
        tx,
        rows.map((r) => r.paymentMethodId),
      );

      return {
        items: rows.map((r) =>
          toReserveMovementDto(r, {
            linkedEntryDescription: r.linkedEntryId
              ? (entryDescMap.get(r.linkedEntryId) ?? null)
              : null,
            linkedTransferDescription: r.linkedTransferId
              ? (transferDescMap.get(r.linkedTransferId) ?? null)
              : null,
            paymentMethodName: r.paymentMethodId
              ? (pmNames.get(r.paymentMethodId) ?? null)
              : null,
          })
        ),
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

  async contribute(
    organizationId: string,
    userId: string,
    reserveId: string,
    input: ContributeToReserveRequest,
    idempotencyKey?: string,
  ): Promise<{
    status: number;
    body: ContributeToReserveResponse;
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
            path: `/api/v1/reserves/${reserveId}/contribute`,
            payload: input,
            successStatus: 201,
          },
          async () => {
            const reserve = await this.findReserveOrAuditAnomaly(
              tx,
              reserveId,
              true,
            );
            await this.authz.requireContextPermission(
              tx,
              reserve.contextId,
              "reserve:manage",
            );
            contextIdForWarning = reserve.contextId;

            const executed = await this.executeContributionInTx(
              tx,
              reserve,
              input,
            );
            const reserveDto = await this.buildReserveDtoInTx(tx, reserve);

            await this.audit.log(tx, {
              contextId: reserve.contextId,
              action: "RESERVE_CONTRIBUTION_CREATED",
              entityType: "reserve_movement",
              entityId: executed.movement.id,
              afterState: {
                reserveId: reserve.id,
                mode: input.mode,
                amountMinor: input.amountMinor,
                accumulatedBalanceMinor: reserveDto.accumulatedBalanceMinor,
                linkedTransferId: executed.movement.linkedTransferId,
              },
            });

            return {
              reserve: reserveDto,
              movement: toReserveMovementDto(executed.movement),
              transfer: executed.transfer,
            };
          },
        );

        const targetCtx = contextIdForWarning ?? res.body.reserve.contextId;
        warnings = await this.balanceSummaryService.evaluateContextInTx(
          tx,
          targetCtx,
        );
        return res;
      },
    );

    return { status: result.status, body: result.body, warnings };
  }

  async redeemToFree(
    organizationId: string,
    userId: string,
    reserveId: string,
    input: RedeemToFreeRequest,
    idempotencyKey?: string,
  ): Promise<{
    status: number;
    body: RedeemToFreeResponse;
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
            path: `/api/v1/reserves/${reserveId}/redeem`,
            payload: input,
            successStatus: 201,
          },
          async () => {
            const reserve = await this.findReserveOrAuditAnomaly(
              tx,
              reserveId,
              true,
            );
            await this.authz.requireContextPermission(
              tx,
              reserve.contextId,
              "reserve:manage",
            );
            contextIdForWarning = reserve.contextId;

            const executed = await this.executeRedeemInTx(tx, reserve, {
              amountMinor: BigInt(input.amountMinor),
              movementDate: input.movementDate,
              notes: input.notes ?? null,
              optionalTransfer: input.optionalTransfer,
            });
            const reserveDto = await this.buildReserveDtoInTx(tx, reserve);

            await this.audit.log(tx, {
              contextId: reserve.contextId,
              action: "RESERVE_REDEEMED",
              entityType: "reserve_movement",
              entityId: executed.movement.id,
              afterState: {
                reserveId: reserve.id,
                amountMinor: input.amountMinor,
                accumulatedBalanceMinor: reserveDto.accumulatedBalanceMinor,
                linkedTransferId: executed.movement.linkedTransferId,
              },
            });

            return {
              reserve: reserveDto,
              movement: toReserveMovementDto(executed.movement),
              transfer: executed.transfer,
            };
          },
        );

        const targetCtx = contextIdForWarning ?? res.body.reserve.contextId;
        warnings = await this.balanceSummaryService.evaluateContextInTx(
          tx,
          targetCtx,
        );
        return res;
      },
    );

    return { status: result.status, body: result.body, warnings };
  }

  async utilizeForExpense(
    organizationId: string,
    userId: string,
    reserveId: string,
    input: UtilizeReserveForExpenseRequest,
    idempotencyKey?: string,
  ): Promise<{
    status: number;
    body: UtilizeReserveForExpenseResponse;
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
            path: `/api/v1/reserves/${reserveId}/utilize-expense`,
            payload: input,
            successStatus: 201,
          },
          async () => {
            const reserve = await this.findReserveOrAuditAnomaly(
              tx,
              reserveId,
              true,
            );
            await this.authz.requireContextPermission(
              tx,
              reserve.contextId,
              "reserve:manage",
            );
            contextIdForWarning = reserve.contextId;

            if (reserve.status !== "ACTIVE") {
              throw new DomainInvariantError(
                "Apenas reservas ativas podem ser utilizadas para pagamento de despesas.",
                "RESERVE_IMMUTABLE_STATE",
              );
            }

            const currentBalance = await this.reserveRepo
              .deriveReserveBalanceInTx(
                tx,
                reserve.id,
              );
            const reserveAmount = BigInt(input.reserveAmountMinor);
            if (reserveAmount > currentBalance) {
              throw new DomainInvariantError(
                "Saldo insuficiente na reserva para a utilização solicitada.",
                "RESERVE_INSUFFICIENT_BALANCE",
              );
            }

            const totalSettlement = input.totalSettlementAmountMinor ??
              input.reserveAmountMinor;

            let targetEntryId: string;
            if (input.existingEntryId) {
              const existingRows = await tx.db
                .select({
                  id: financialEntries.id,
                  contextId: financialEntries.contextId,
                  entryKind: financialEntries.entryKind,
                  currencyCode: financialEntries.currencyCode,
                })
                .from(financialEntries)
                .where(
                  and(
                    eq(financialEntries.id, input.existingEntryId),
                    eq(financialEntries.organizationId, tx.organizationId),
                  ),
                )
                .limit(1);
              if (!existingRows[0]) {
                throw new ResourceNotFoundError(
                  "Lançamento financeiro não encontrado.",
                );
              }
              if (existingRows[0].contextId !== reserve.contextId) {
                throw new DomainInvariantError(
                  "A despesa deve pertencer ao mesmo contexto financeiro da reserva.",
                  "RESERVE_CONTEXT_MISMATCH",
                );
              }
              if (existingRows[0].entryKind !== "EXPENSE") {
                throw new DomainInvariantError(
                  "Apenas despesas podem ser pagas com utilização de reserva.",
                );
              }
              if (
                existingRows[0].currencyCode.trim() !==
                  reserve.currencyCode.trim()
              ) {
                throw new DomainInvariantError(
                  `A despesa selecionada possui moeda (${
                    existingRows[0].currencyCode.trim()
                  }) diferente da moeda da reserva (${reserve.currencyCode.trim()}).`,
                  "RESERVE_ACCOUNT_CURRENCY_MISMATCH",
                );
              }
              targetEntryId = existingRows[0].id;
            } else {
              const newExp = input.newExpense!;
              if (newExp.isUnplannedExtra && newExp.subcategoryId) {
                const allowMultiple = await loadSubcategoryMultipleAllowedInTx(
                  tx,
                  newExp.subcategoryId,
                );
                if (!allowMultiple) {
                  throw new DomainInvariantError(
                    "Lançamento extra não pode ser criado em uma subcategoria (limite de 1 lançamento por mês). Utilize pagamento complementar ou lance na categoria raiz Geral.",
                    "SUBCATEGORY_MONTHLY_ENTRY_EXISTS",
                  );
                }
              }
              const createdEntry = await this.ledgerService.createEntryInTx(
                tx,
                reserve.contextId,
                {
                  entryKind: "EXPENSE",
                  amountMode: "FIXED",
                  description: newExp.description,
                  currencyCode: reserve.currencyCode.trim(),
                  plannedAmountMinor: newExp.isUnplannedExtra
                    ? 0
                    : totalSettlement,
                  categoryId: newExp.categoryId,
                  subcategoryId: newExp.subcategoryId ?? null,
                  expectedAccountId: input.paymentAccountId,
                  competenceDate: newExp.competenceDate,
                  dueDate: newExp.dueDate,
                  initialStatus: "PENDING",
                  notes: newExp.notes ?? null,
                  closedCycleOverrideReason: newExp.closedCycleOverrideReason,
                },
              );
              targetEntryId = createdEntry.id;
            }

            const settled = await this.ledgerService.settleEntryInTx(
              tx,
              targetEntryId,
              {
                accountId: input.paymentAccountId,
                paymentMethodId: input.paymentMethodId ?? null,
                amountMinor: totalSettlement,
                settlementDate: input.settlementDate,
                mode: input.mode,
                exchangeRateOverride: input.exchangeRateOverride,
              },
            );

            const [createdMovement] = await tx.db
              .insert(reserveMovements)
              .values({
                id: generateUuidV7(),
                organizationId: tx.organizationId,
                contextId: reserve.contextId,
                reserveId: reserve.id,
                movementType: "EXPENSE_UTILIZATION",
                direction: "OUT",
                amountMinor: reserveAmount,
                currencyCode: reserve.currencyCode.trim(),
                movementDate: input.settlementDate,
                notes: input.notes ?? null,
                linkedEntryId: settled.entry.id,
                linkedLedgerMovementId: settled.movement.id,
                paymentMethodId: settled.movement.paymentMethodId ?? null,
                appliedExchangeRate: settled.movement.appliedExchangeRate,
                createdByUserId: tx.userId,
              })
              .returning();

            const reserveDto = await this.buildReserveDtoInTx(tx, reserve);

            await this.audit.log(tx, {
              contextId: reserve.contextId,
              action: "RESERVE_EXPENSE_UTILIZED",
              entityType: "reserve_movement",
              entityId: createdMovement.id,
              afterState: {
                reserveId: reserve.id,
                reserveAmountMinor: input.reserveAmountMinor,
                totalSettlementAmountMinor: totalSettlement,
                linkedEntryId: settled.entry.id,
                linkedLedgerMovementId: settled.movement.id,
                accumulatedBalanceMinor: reserveDto.accumulatedBalanceMinor,
              },
            });

            return {
              reserve: reserveDto,
              movement: toReserveMovementDto(createdMovement, {
                linkedEntryDescription: settled.entry.description,
              }),
              entry: settled.entry,
              ledgerMovement: settled.movement,
            };
          },
        );

        const targetCtx = contextIdForWarning ?? res.body.reserve.contextId;
        warnings = await this.balanceSummaryService.evaluateContextInTx(
          tx,
          targetCtx,
        );
        return res;
      },
    );

    return { status: result.status, body: result.body, warnings };
  }

  async reverseMovement(
    organizationId: string,
    userId: string,
    reserveId: string,
    movementId: string,
    input: ReverseReserveMovementRequest,
  ): Promise<{
    body: ReverseReserveMovementResponse;
    warnings: FinancialWarning[];
  }> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const reserve = await this.findReserveOrAuditAnomaly(tx, reserveId, true);
      await this.authz.requireContextPermission(
        tx,
        reserve.contextId,
        "reserve:manage",
      );

      if (reserve.status !== "ACTIVE") {
        throw new DomainInvariantError(
          "Movimentações de reservas encerradas não podem ser estornadas.",
          "RESERVE_IMMUTABLE_STATE",
        );
      }

      const movRows = await tx.db
        .select()
        .from(reserveMovements)
        .where(
          and(
            eq(reserveMovements.id, movementId),
            eq(reserveMovements.reserveId, reserve.id),
            eq(reserveMovements.organizationId, tx.organizationId),
          ),
        )
        .for("update");

      const original = movRows[0];
      if (!original) {
        throw new ResourceNotFoundError(
          "Movimentação de reserva não encontrada.",
        );
      }

      if (original.reversedByMovementId !== null) {
        throw new DomainInvariantError(
          "Esta movimentação de reserva já foi estornada.",
        );
      }
      if (original.movementType === "REVERSAL") {
        throw new DomainInvariantError(
          "Não é possível estornar um registro de estorno.",
        );
      }

      if (original.direction === "IN") {
        const currentBalance = await this.reserveRepo.deriveReserveBalanceInTx(
          tx,
          reserve.id,
        );
        if (currentBalance - original.amountMinor < 0n) {
          throw new DomainInvariantError(
            "Não é possível estornar este aporte porque parte do saldo já foi utilizada ou resgatada.",
            "RESERVE_INSUFFICIENT_BALANCE",
          );
        }
      }

      const today = await this.getContextTodayInTx(tx, reserve.contextId);
      const reversalId = generateUuidV7();
      const oppositeDirection = original.direction === "IN" ? "OUT" : "IN";

      const [reversalMovement] = await tx.db
        .insert(reserveMovements)
        .values({
          id: reversalId,
          organizationId: tx.organizationId,
          contextId: reserve.contextId,
          reserveId: reserve.id,
          movementType: "REVERSAL",
          direction: oppositeDirection,
          amountMinor: original.amountMinor,
          currencyCode: original.currencyCode,
          movementDate: today.toString(),
          notes: `Estorno: ${input.reason}`,
          appliedExchangeRate: original.appliedExchangeRate,
          reversesMovementId: original.id,
          createdByUserId: tx.userId,
        })
        .returning();

      await tx.db
        .update(reserveMovements)
        .set({ reversedByMovementId: reversalId })
        .where(eq(reserveMovements.id, original.id));

      const warnings: FinancialWarning[] = [];

      if (original.linkedEntryId) {
        if (input.alsoReverseLinkedEntry) {
          await this.ledgerService.reverseEntryInTx(
            tx,
            original.linkedEntryId,
            {
              reason: input.reason,
              ledgerMovementId: original.linkedLedgerMovementId ?? undefined,
              closedCycleOverrideReason: input.closedCycleOverrideReason,
            },
            warnings,
            { suppressLinkedReserveWarning: true },
          );
        } else {
          warnings.push({
            code: "RESERVE_REVERSAL_LINKED_ENTRY",
            contextId: reserve.contextId,
            message:
              "A utilização da reserva foi estornada, mas a despesa vinculada no razão bancário permanece liquidada. Estorne o lançamento manualmente caso o pagamento também tenha sido cancelado.",
          });
        }
      }

      if (original.linkedTransferId && input.alsoReverseTransfer) {
        await this.ledgerService.reverseTransferInTx(
          tx,
          original.linkedTransferId,
          { reason: input.reason },
        );
      }

      const reserveDto = await this.buildReserveDtoInTx(tx, reserve);

      await this.audit.log(tx, {
        contextId: reserve.contextId,
        action: "RESERVE_MOVEMENT_REVERSED",
        entityType: "reserve_movement",
        entityId: reversalId,
        beforeState: {
          originalMovementId: original.id,
          originalType: original.movementType,
          amountMinor: Number(original.amountMinor),
        },
        afterState: {
          reversalMovementId: reversalId,
          accumulatedBalanceMinor: reserveDto.accumulatedBalanceMinor,
        },
        metadata: { reason: input.reason },
      });

      const uncovered = await this.balanceSummaryService.evaluateContextInTx(
        tx,
        reserve.contextId,
      );
      warnings.push(...uncovered);

      return {
        body: {
          reserve: reserveDto,
          reversalMovement: toReserveMovementDto(reversalMovement),
        },
        warnings,
      };
    });
  }

  // =========================================================================
  // Reserve Schedules & 1-Click Confirmation (RF-041, ADR-015)
  // =========================================================================

  async upsertSchedule(
    organizationId: string,
    userId: string,
    reserveId: string,
    input: UpsertReserveScheduleRequest,
  ): Promise<ReserveScheduleDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const reserve = await this.findReserveOrAuditAnomaly(tx, reserveId, true);
      await this.authz.requireContextPermission(
        tx,
        reserve.contextId,
        "reserve:manage",
      );

      if (reserve.status !== "ACTIVE") {
        throw new DomainInvariantError(
          "Apenas reservas ativas podem configurar cronograma de aportes.",
          "RESERVE_IMMUTABLE_STATE",
        );
      }

      if (input.suggestedSourceAccountId) {
        const accRows = await tx.db
          .select({
            id: financialAccounts.id,
            contextId: financialAccounts.contextId,
            status: financialAccounts.status,
          })
          .from(financialAccounts)
          .where(
            and(
              eq(financialAccounts.id, input.suggestedSourceAccountId),
              eq(financialAccounts.organizationId, tx.organizationId),
            ),
          )
          .limit(1);
        if (!accRows[0]) {
          throw new ResourceNotFoundError(
            "Conta de origem sugerida não encontrada.",
          );
        }
        if (accRows[0].contextId !== reserve.contextId) {
          throw new DomainInvariantError(
            "A conta de origem sugerida deve pertencer ao mesmo contexto da reserva.",
            "RESERVE_CONTEXT_MISMATCH",
          );
        }
        if (accRows[0].status !== "ACTIVE") {
          throw new DomainInvariantError(
            "Não é possível sugerir uma conta arquivada no cronograma.",
            "ACCOUNT_ARCHIVED",
          );
        }
      }

      const validatedSuggestedPm =
        await resolveOptionalExpectedPaymentMethodInTx(
          tx,
          {
            contextId: reserve.contextId,
            expectedAccountId: input.suggestedSourceAccountId ?? null,
            expectedPaymentMethodId: input.suggestedSourcePaymentMethodId ??
              null,
          },
        );

      const existing = await this.reserveRepo.findScheduleByReserveIdInTx(
        tx,
        reserve.id,
      );

      const values = {
        plannedAmountMinor: BigInt(input.plannedAmountMinor),
        currencyCode: reserve.currencyCode.trim(),
        frequency: input.frequency,
        customIntervalUnit: input.customIntervalUnit ?? null,
        customIntervalValue: input.customIntervalValue ?? null,
        nominalDay: input.nominalDay,
        semiMonthlySecondDay: input.semiMonthlySecondDay ?? null,
        shortMonthPolicy: input.shortMonthPolicy,
        weekendPolicy: input.weekendPolicy,
        startDate: input.startDate,
        endDate: input.endDate ?? null,
        suggestedSourceAccountId: input.suggestedSourceAccountId ?? null,
        suggestedSourcePaymentMethodId: validatedSuggestedPm?.id ?? null,
        defaultContributionMode: input.defaultContributionMode,
        status: "ACTIVE" as const,
        updatedAt: new Date(),
      };

      const saved = existing
        ? (
          await tx.db
            .update(reserveSchedules)
            .set(values)
            .where(eq(reserveSchedules.id, existing.id))
            .returning()
        )[0]
        : (
          await tx.db
            .insert(reserveSchedules)
            .values({
              id: generateUuidV7(),
              organizationId: tx.organizationId,
              contextId: reserve.contextId,
              reserveId: reserve.id,
              ...values,
              skippedOccurrenceKeys: [],
              createdByUserId: tx.userId,
            })
            .returning()
        )[0];

      await this.audit.log(tx, {
        contextId: reserve.contextId,
        action: existing
          ? "RESERVE_SCHEDULE_UPDATED"
          : "RESERVE_SCHEDULE_CREATED",
        entityType: "reserve_schedule",
        entityId: saved.id,
        afterState: {
          reserveId: reserve.id,
          plannedAmountMinor: input.plannedAmountMinor,
          frequency: input.frequency,
          startDate: input.startDate,
        },
      });

      return toReserveScheduleDto(saved);
    });
  }

  async deleteSchedule(
    organizationId: string,
    userId: string,
    scheduleId: string,
  ): Promise<DeleteReserveScheduleResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const rows = await tx.db
        .select()
        .from(reserveSchedules)
        .where(
          and(
            eq(reserveSchedules.id, scheduleId),
            eq(reserveSchedules.organizationId, tx.organizationId),
          ),
        )
        .for("update");
      const schedule = rows[0];
      if (!schedule) {
        await this.audit.recordSecurityEvent({
          organizationId: tx.organizationId,
          actorUserId: tx.userId,
          action: "ANOMALOUS_RESOURCE_ACCESS",
          entityType: "reserve_schedule",
          entityId: scheduleId,
        });
        throw new ResourceNotFoundError(
          "Cronograma de reserva não encontrado.",
        );
      }

      await this.authz.requireContextPermission(
        tx,
        schedule.contextId,
        "reserve:manage",
      );

      return await this.deleteLockedScheduleInTx(tx, schedule);
    });
  }

  async deleteScheduleByReserve(
    organizationId: string,
    userId: string,
    reserveId: string,
  ): Promise<DeleteReserveScheduleResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const reserve = await this.findReserveOrAuditAnomaly(tx, reserveId, true);
      await this.authz.requireContextPermission(
        tx,
        reserve.contextId,
        "reserve:manage",
      );

      const rows = await tx.db
        .select()
        .from(reserveSchedules)
        .where(
          and(
            eq(reserveSchedules.organizationId, tx.organizationId),
            eq(reserveSchedules.reserveId, reserve.id),
          ),
        )
        .for("update");
      const schedule = rows[0];
      if (!schedule) {
        throw new ResourceNotFoundError(
          "Esta reserva não possui cronograma configurado.",
        );
      }

      return await this.deleteLockedScheduleInTx(tx, schedule);
    });
  }

  private async deleteLockedScheduleInTx(
    tx: TenantTransaction,
    schedule: typeof reserveSchedules.$inferSelect,
  ): Promise<DeleteReserveScheduleResponse> {
    const movCountRows = await tx.db
      .select({ count: sql<number>`count(*)::int` })
      .from(reserveMovements)
      .where(
        and(
          eq(reserveMovements.organizationId, tx.organizationId),
          eq(reserveMovements.reserveScheduleId, schedule.id),
        ),
      );
    const movCount = movCountRows[0]?.count ?? 0;
    if (movCount > 0) {
      throw new DomainInvariantError(
        `Não é possível excluir este cronograma porque já existem ${movCount} aporte(s) confirmado(s) vinculado(s) a ele. Pause ou encerre o cronograma.`,
        "RESOURCE_HAS_MOVEMENTS",
      );
    }

    await tx.db
      .delete(reserveSchedules)
      .where(
        and(
          eq(reserveSchedules.id, schedule.id),
          eq(reserveSchedules.organizationId, tx.organizationId),
        ),
      );

    await this.audit.log(tx, {
      contextId: schedule.contextId,
      action: "RESERVE_SCHEDULE_DELETED",
      entityType: "reserve_schedule",
      entityId: schedule.id,
      beforeState: {
        reserveId: schedule.reserveId,
        frequency: schedule.frequency,
        plannedAmountMinor: Number(schedule.plannedAmountMinor),
      },
    });

    return {
      deletedScheduleId: schedule.id,
      reserveId: schedule.reserveId,
    };
  }

  async updateScheduleStatus(
    organizationId: string,
    userId: string,
    reserveId: string,
    input: UpdateReserveScheduleStatusRequest,
  ): Promise<ReserveScheduleDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const reserve = await this.findReserveOrAuditAnomaly(tx, reserveId, true);
      await this.authz.requireContextPermission(
        tx,
        reserve.contextId,
        "reserve:manage",
      );

      const schedule = await this.reserveRepo.findScheduleByReserveIdInTx(
        tx,
        reserve.id,
      );
      if (!schedule) {
        throw new ResourceNotFoundError(
          "Cronograma de aporte não encontrado para esta reserva.",
        );
      }

      if (input.status === "ACTIVE" && reserve.status !== "ACTIVE") {
        throw new DomainInvariantError(
          "Não é possível reativar o cronograma de uma reserva encerrada.",
          "RESERVE_IMMUTABLE_STATE",
        );
      }

      const [updated] = await tx.db
        .update(reserveSchedules)
        .set({ status: input.status, updatedAt: new Date() })
        .where(eq(reserveSchedules.id, schedule.id))
        .returning();

      await this.audit.log(tx, {
        contextId: reserve.contextId,
        action: "RESERVE_SCHEDULE_STATUS_UPDATED",
        entityType: "reserve_schedule",
        entityId: schedule.id,
        beforeState: { status: schedule.status },
        afterState: { status: updated.status },
      });

      return toReserveScheduleDto(updated);
    });
  }

  async listScheduledContributions(
    organizationId: string,
    userId: string,
    contextId: string,
    yearMonth: string,
  ): Promise<ScheduledContributionItemDto[]> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(tx, contextId, "reserve:read");
      const [today, orgRows] = await Promise.all([
        this.getContextTodayInTx(tx, contextId),
        tx.db
          .select({ committedHorizonMode: organizations.committedHorizonMode })
          .from(organizations)
          .where(eq(organizations.id, tx.organizationId))
          .limit(1),
      ]);
      const windowEnd = computeOperationalWindowEnd(
        today,
        (orgRows[0]?.committedHorizonMode ?? "END_OF_MONTH") as
          | "END_OF_MONTH"
          | "NEXT_30_DAYS",
      );
      const range = yearMonthRangeDates(yearMonth);

      const schedules = await this.reserveRepo.listSchedulesByContextInTx(
        tx,
        contextId,
        true,
      );
      if (schedules.length === 0) {
        return [];
      }

      const reserveIds = schedules.map((s) => s.reserveId);
      const reserveRows = await tx.db
        .select()
        .from(financialReserves)
        .where(
          and(
            eq(financialReserves.organizationId, tx.organizationId),
            inArray(financialReserves.id, reserveIds),
            eq(financialReserves.status, "ACTIVE"),
          ),
        );
      const reservesMap = new Map(reserveRows.map((r) => [r.id, r]));

      const scheduleIds = schedules.map((s) => s.id);
      const confirmedMovements = await tx.db
        .select()
        .from(reserveMovements)
        .where(
          and(
            eq(reserveMovements.organizationId, tx.organizationId),
            inArray(reserveMovements.reserveScheduleId, scheduleIds),
            sql`${reserveMovements.scheduleOccurrenceKey} IS NOT NULL`,
            sql`${reserveMovements.reversedByMovementId} IS NULL`,
          ),
        );

      const confirmedMap = new Map<
        string,
        typeof reserveMovements.$inferSelect
      >();
      for (const m of confirmedMovements) {
        if (m.reserveScheduleId && m.scheduleOccurrenceKey) {
          confirmedMap.set(
            `${m.reserveScheduleId}:${m.scheduleOccurrenceKey}`,
            m,
          );
        }
      }

      const items: ScheduledContributionItemDto[] = [];
      for (const sched of schedules) {
        const reserve = reservesMap.get(sched.reserveId);
        if (!reserve) continue;

        const skipped = new Set(
          Array.isArray(sched.skippedOccurrenceKeys)
            ? sched.skippedOccurrenceKeys
            : [],
        );

        const slots = generateScheduleSlotsForRange(
          {
            frequency: sched.frequency as ReserveScheduleFrequency,
            customIntervalUnit:
              (sched.customIntervalUnit as "DAY" | "WEEK" | "MONTH" | null) ??
                null,
            customIntervalValue: sched.customIntervalValue ?? null,
            nominalDay: sched.nominalDay,
            semiMonthlySecondDay: sched.semiMonthlySecondDay ?? null,
            shortMonthPolicy: sched.shortMonthPolicy as
              | "LAST_CALENDAR_DAY"
              | "LAST_BUSINESS_DAY",
            weekendPolicy: sched.weekendPolicy as
              | "KEEP"
              | "PREVIOUS_FRIDAY"
              | "NEXT_MONDAY",
            startDate: sched.startDate,
            endDate: sched.endDate ?? null,
          },
          range.start,
          range.end,
        );

        for (const slot of slots) {
          const conf = confirmedMap.get(`${sched.id}:${slot.occurrenceKey}`);
          let status: ScheduledContributionItemDto["status"];
          if (conf) {
            status = "CONFIRMED";
          } else if (skipped.has(slot.occurrenceKey)) {
            status = "SKIPPED";
          } else if (slot.dueDate.compare(windowEnd) <= 0) {
            status = "PENDING";
          } else {
            status = "PLANNED";
          }

          items.push({
            scheduleId: sched.id,
            reserveId: reserve.id,
            reserveName: reserve.name,
            linkedAccountId: reserve.linkedAccountId ?? null,
            suggestedSourceAccountId: sched.suggestedSourceAccountId ?? null,
            suggestedSourcePaymentMethodId:
              sched.suggestedSourcePaymentMethodId ?? null,
            defaultContributionMode: sched
              .defaultContributionMode as ReserveContributionMode,
            occurrenceKey: slot.occurrenceKey,
            dueDate: slot.dueDate.toString(),
            plannedAmountMinor: Number(sched.plannedAmountMinor),
            realizedAmountMinor: conf ? Number(conf.amountMinor) : 0,
            currencyCode: reserve.currencyCode.trim(),
            status,
            movementId: conf?.id ?? null,
          });
        }
      }

      items.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      return items;
    });
  }

  async confirmScheduledOccurrence(
    organizationId: string,
    userId: string,
    reserveId: string,
    input: ConfirmScheduledContributionRequest,
    idempotencyKey?: string,
  ): Promise<{
    status: number;
    body: ContributeToReserveResponse;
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
            path: `/api/v1/reserves/${reserveId}/schedule/confirm`,
            payload: input,
            successStatus: 201,
          },
          async () => {
            const reserve = await this.findReserveOrAuditAnomaly(
              tx,
              reserveId,
              true,
            );
            await this.authz.requireContextPermission(
              tx,
              reserve.contextId,
              "reserve:manage",
            );
            contextIdForWarning = reserve.contextId;

            if (reserve.status !== "ACTIVE") {
              throw new DomainInvariantError(
                "Apenas reservas ativas aceitam confirmação de aportes.",
                "RESERVE_IMMUTABLE_STATE",
              );
            }

            const schedule = await this.reserveRepo.findScheduleByReserveIdInTx(
              tx,
              reserve.id,
            );
            if (!schedule || schedule.status === "ENDED") {
              throw new ResourceNotFoundError(
                "Nenhum cronograma de aporte ativo encontrado para esta reserva.",
              );
            }

            // 1-click idempotency check by (scheduleId, occurrenceKey)
            const existingRows = await tx.db
              .select()
              .from(reserveMovements)
              .where(
                and(
                  eq(reserveMovements.organizationId, tx.organizationId),
                  eq(reserveMovements.reserveScheduleId, schedule.id),
                  eq(
                    reserveMovements.scheduleOccurrenceKey,
                    input.occurrenceKey,
                  ),
                  sql`${reserveMovements.reversedByMovementId} IS NULL`,
                ),
              )
              .limit(1);

            if (existingRows[0]) {
              const reserveDto = await this.buildReserveDtoInTx(tx, reserve);
              return {
                reserve: reserveDto,
                movement: toReserveMovementDto(existingRows[0]),
                transfer: null,
              };
            }

            const skipped = Array.isArray(schedule.skippedOccurrenceKeys)
              ? schedule.skippedOccurrenceKeys
              : [];
            if (skipped.includes(input.occurrenceKey)) {
              await tx.db
                .update(reserveSchedules)
                .set({
                  skippedOccurrenceKeys: skipped.filter((k) =>
                    k !== input.occurrenceKey
                  ),
                  updatedAt: new Date(),
                })
                .where(eq(reserveSchedules.id, schedule.id));
            }

            const resolvedMode = input.mode ??
              (schedule.defaultContributionMode as ReserveContributionMode);
            const resolvedSourceAccId = input.sourceAccountId ??
              schedule.suggestedSourceAccountId ?? undefined;
            const resolvedPmId = resolvedMode === "TRANSFER"
              ? (input.paymentMethodId !== undefined
                ? input.paymentMethodId
                : (resolvedSourceAccId === schedule.suggestedSourceAccountId
                  ? schedule.suggestedSourcePaymentMethodId ?? undefined
                  : undefined))
              : undefined;

            const executed = await this.executeContributionInTx(tx, reserve, {
              mode: resolvedMode,
              amountMinor: input.amountMinor ??
                Number(schedule.plannedAmountMinor),
              movementDate: input.movementDate,
              sourceAccountId: resolvedSourceAccId,
              targetAccountId: input.targetAccountId ??
                reserve.linkedAccountId ?? undefined,
              paymentMethodId: resolvedPmId,
              notes: input.notes ??
                `Aporte programado (${input.occurrenceKey})`,
              scheduleId: schedule.id,
              scheduleOccurrenceKey: input.occurrenceKey,
            });

            const reserveDto = await this.buildReserveDtoInTx(tx, reserve);

            await this.audit.log(tx, {
              contextId: reserve.contextId,
              action: "RESERVE_SCHEDULE_CONFIRMED",
              entityType: "reserve_movement",
              entityId: executed.movement.id,
              afterState: {
                reserveId: reserve.id,
                scheduleId: schedule.id,
                occurrenceKey: input.occurrenceKey,
                amountMinor: Number(executed.movement.amountMinor),
              },
            });

            return {
              reserve: reserveDto,
              movement: toReserveMovementDto(executed.movement),
              transfer: executed.transfer,
            };
          },
        );

        const targetCtx = contextIdForWarning ?? res.body.reserve.contextId;
        warnings = await this.balanceSummaryService.evaluateContextInTx(
          tx,
          targetCtx,
        );
        return res;
      },
    );

    return { status: result.status, body: result.body, warnings };
  }

  async skipScheduledOccurrence(
    organizationId: string,
    userId: string,
    reserveId: string,
    input: SkipScheduledOccurrenceRequest,
  ): Promise<ReserveScheduleDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const reserve = await this.findReserveOrAuditAnomaly(tx, reserveId, true);
      await this.authz.requireContextPermission(
        tx,
        reserve.contextId,
        "reserve:manage",
      );

      const schedule = await this.reserveRepo.findScheduleByReserveIdInTx(
        tx,
        reserve.id,
      );
      if (!schedule) {
        throw new ResourceNotFoundError(
          "Cronograma de aporte não encontrado para esta reserva.",
        );
      }

      const existing = await tx.db
        .select({ id: reserveMovements.id })
        .from(reserveMovements)
        .where(
          and(
            eq(reserveMovements.organizationId, tx.organizationId),
            eq(reserveMovements.reserveScheduleId, schedule.id),
            eq(reserveMovements.scheduleOccurrenceKey, input.occurrenceKey),
            sql`${reserveMovements.reversedByMovementId} IS NULL`,
          ),
        )
        .limit(1);
      if (existing.length > 0) {
        throw new DomainInvariantError(
          "Esta parcela já foi confirmada e não pode ser marcada como pulada.",
        );
      }

      const prevSkipped = Array.isArray(schedule.skippedOccurrenceKeys)
        ? schedule.skippedOccurrenceKeys
        : [];
      const nextSkipped = Array.from(
        new Set([...prevSkipped, input.occurrenceKey]),
      );

      const [updated] = await tx.db
        .update(reserveSchedules)
        .set({
          skippedOccurrenceKeys: nextSkipped,
          updatedAt: new Date(),
        })
        .where(eq(reserveSchedules.id, schedule.id))
        .returning();

      await this.audit.log(tx, {
        contextId: reserve.contextId,
        action: "RESERVE_SCHEDULE_SKIPPED",
        entityType: "reserve_schedule",
        entityId: schedule.id,
        afterState: { occurrenceKey: input.occurrenceKey },
      });

      return toReserveScheduleDto(updated);
    });
  }

  async getSchedulePlannedVsActual(
    organizationId: string,
    userId: string,
    reserveId: string,
    year: number,
  ): Promise<SchedulePlannedVsActualDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const reserve = await this.findReserveOrAuditAnomaly(tx, reserveId);
      await this.authz.requireContextPermission(
        tx,
        reserve.contextId,
        "reserve:read",
      );

      const schedule = await this.reserveRepo.findScheduleByReserveIdInTx(
        tx,
        reserve.id,
      );

      const plannedByMonth = schedule
        ? computeScheduleMonthlyPlannedAmounts({
          spec: {
            frequency: schedule.frequency as ReserveScheduleFrequency,
            customIntervalUnit: (schedule.customIntervalUnit as
              | "DAY"
              | "WEEK"
              | "MONTH"
              | null) ??
              null,
            customIntervalValue: schedule.customIntervalValue ?? null,
            nominalDay: schedule.nominalDay,
            semiMonthlySecondDay: schedule.semiMonthlySecondDay ?? null,
            shortMonthPolicy: schedule.shortMonthPolicy as
              | "LAST_CALENDAR_DAY"
              | "LAST_BUSINESS_DAY",
            weekendPolicy: schedule.weekendPolicy as
              | "KEEP"
              | "PREVIOUS_FRIDAY"
              | "NEXT_MONDAY",
            startDate: schedule.startDate,
            endDate: schedule.endDate ?? null,
          },
          plannedAmountMinor: schedule.plannedAmountMinor,
          skippedOccurrenceKeys: Array.isArray(schedule.skippedOccurrenceKeys)
            ? schedule.skippedOccurrenceKeys
            : [],
          year,
        })
        : Array.from({ length: 12 }, () => 0n);

      const realizedByMonth = Array.from({ length: 12 }, () => 0n);
      const startDate = `${year}-01-01`;
      const endDate = `${year}-12-31`;
      const movRows = await tx.db
        .select({
          amountMinor: reserveMovements.amountMinor,
          movementDate: reserveMovements.movementDate,
        })
        .from(reserveMovements)
        .where(
          and(
            eq(reserveMovements.organizationId, tx.organizationId),
            eq(reserveMovements.reserveId, reserve.id),
            eq(reserveMovements.movementType, "CONTRIBUTION"),
            gte(reserveMovements.movementDate, startDate),
            lte(reserveMovements.movementDate, endDate),
            sql`${reserveMovements.reversedByMovementId} IS NULL`,
          ),
        );

      for (const m of movRows) {
        const monthIdx = Number(m.movementDate.slice(5, 7)) - 1;
        if (monthIdx >= 0 && monthIdx < 12) {
          realizedByMonth[monthIdx] += m.amountMinor;
        }
      }

      let totalPlanned = 0n;
      let totalRealized = 0n;
      const months = Array.from({ length: 12 }, (_, idx) => {
        const planned = plannedByMonth[idx];
        const realized = realizedByMonth[idx];
        totalPlanned += planned;
        totalRealized += realized;
        return {
          monthNumber: idx + 1,
          yearMonth: `${year}-${String(idx + 1).padStart(2, "0")}`,
          plannedMinor: Number(planned),
          realizedMinor: Number(realized),
          varianceMinor: Number(realized - planned),
        };
      });

      return {
        reserveId: reserve.id,
        reserveName: reserve.name,
        currencyCode: reserve.currencyCode.trim(),
        year,
        totalPlannedMinor: Number(totalPlanned),
        totalRealizedMinor: Number(totalRealized),
        months,
      };
    });
  }

  /**
   * Records an atomic INVOICE_UTILIZATION (OUT) reserve movement when a credit card
   * invoice is paid using funds from a financial reserve (PD-06, ADR-018).
   */
  async utilizeForInvoicePaymentInTx(
    tx: TenantTransaction,
    params: {
      contextId: string;
      reserveId: string;
      creditCardPaymentId: string;
      amountMinor: bigint;
      currencyCode: string;
      paymentDate: string;
      notes?: string | null;
    },
  ): Promise<{
    reserveName: string;
    movement: ReturnType<typeof toReserveMovementDto>;
  }> {
    await this.authz.requireContextPermission(
      tx,
      params.contextId,
      "reserve:manage",
    );

    const reserve = await this.findReserveOrAuditAnomaly(
      tx,
      params.reserveId,
      true,
    );
    if (reserve.contextId !== params.contextId) {
      throw new DomainInvariantError(
        "A reserva selecionada deve pertencer ao mesmo contexto financeiro do cartão.",
        "RESERVE_CONTEXT_MISMATCH",
      );
    }
    if (reserve.status !== "ACTIVE") {
      throw new DomainInvariantError(
        "Apenas reservas ativas podem ser utilizadas para pagamento de faturas.",
        "RESERVE_IMMUTABLE_STATE",
      );
    }
    if (reserve.currencyCode.trim() !== params.currencyCode.trim()) {
      throw new DomainInvariantError(
        `A reserva "${reserve.name}" possui moeda (${reserve.currencyCode.trim()}) diferente da moeda da fatura (${params.currencyCode.trim()}).`,
        "RESERVE_ACCOUNT_CURRENCY_MISMATCH",
      );
    }

    const currentBalance = await this.reserveRepo.deriveReserveBalanceInTx(
      tx,
      reserve.id,
    );
    if (params.amountMinor > currentBalance) {
      throw new DomainInvariantError(
        `Saldo insuficiente na reserva "${reserve.name}" para cobrir o pagamento da fatura.`,
        "RESERVE_INSUFFICIENT_BALANCE",
      );
    }

    const [createdMovement] = await tx.db
      .insert(reserveMovements)
      .values({
        id: generateUuidV7(),
        organizationId: tx.organizationId,
        contextId: reserve.contextId,
        reserveId: reserve.id,
        movementType: "INVOICE_UTILIZATION",
        direction: "OUT",
        amountMinor: params.amountMinor,
        currencyCode: reserve.currencyCode.trim(),
        movementDate: params.paymentDate,
        notes: params.notes ?? "Pagamento de fatura de cartão de crédito",
        linkedCreditCardPaymentId: params.creditCardPaymentId,
        appliedExchangeRate: "1.00000000",
        createdByUserId: tx.userId,
      })
      .returning();

    return {
      reserveName: reserve.name,
      movement: toReserveMovementDto(createdMovement),
    };
  }

  /**
   * Reverses an INVOICE_UTILIZATION reserve movement via compensating REVERSAL (IN).
   */
  async reverseLinkedInvoicePaymentInTx(
    tx: TenantTransaction,
    reserveMovementId: string,
    reason: string,
    reversalDate: string,
  ): Promise<void> {
    const rows = await tx.db
      .select()
      .from(reserveMovements)
      .where(
        and(
          eq(reserveMovements.id, reserveMovementId),
          eq(reserveMovements.organizationId, tx.organizationId),
        ),
      )
      .for("update");

    const original = rows[0];
    if (!original) {
      throw new ResourceNotFoundError(
        "Movimentação de reserva vinculada ao pagamento não encontrada.",
      );
    }
    if (original.reversedByMovementId !== null) {
      return;
    }

    const reversalId = generateUuidV7();
    await tx.db.insert(reserveMovements).values({
      id: reversalId,
      organizationId: tx.organizationId,
      contextId: original.contextId,
      reserveId: original.reserveId,
      movementType: "REVERSAL",
      direction: original.direction === "OUT" ? "IN" : "OUT",
      amountMinor: original.amountMinor,
      currencyCode: original.currencyCode,
      movementDate: reversalDate,
      notes: `Estorno pagamento de fatura: ${reason}`,
      linkedCreditCardPaymentId: original.linkedCreditCardPaymentId,
      appliedExchangeRate: original.appliedExchangeRate,
      reversesMovementId: original.id,
      createdByUserId: tx.userId,
    });

    await tx.db
      .update(reserveMovements)
      .set({ reversedByMovementId: reversalId })
      .where(eq(reserveMovements.id, original.id));
  }
}

import type {
  AnticipateInstallmentsRequest,
  CancelCommitmentRequest,
  CommitmentDetailDto,
  CreateCommitmentRequest,
  DeleteCommitmentResponse,
  EarlyPayoffCommitmentRequest,
  FinancialCommitmentDto,
  FinancialEntryDto,
  RenegotiateCommitmentRequest,
  UpdateCommitmentRequest,
} from "@finance/contracts";
import {
  CivilDate,
  computeOperationalWindowEnd,
  convertMoney,
  CurrencyRegistry,
  Money,
} from "@finance/money";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { AuthorizationService } from "../../../shared/application/authorization.ts";
import type {
  TenantTransaction,
  UnitOfWork,
} from "../../../shared/application/unit-of-work.ts";
import { type ClockPort, SystemClock } from "../../../shared/domain/clock.ts";
import { generateUuidV7 } from "../../../shared/domain/entity-id.ts";
import {
  DomainInvariantError,
  ResourceNotFoundError,
} from "../../../shared/domain/errors.ts";
import type { AuditService } from "../../audit/application/audit-service.ts";
import type { CurrencyService } from "../../currency/application/currency-service.ts";
import { organizations } from "../../identity/infrastructure/schema.ts";
import {
  computeEffectiveEntryStatus,
  mapIgnoredFieldsFromRow,
} from "../../ledger/domain/balance-calculator.ts";
import {
  applySettledAccountsToEntryDtosInTx,
  type EntrySettledAccountsInfo,
  loadSettledAccountsByEntryIdsInTx,
} from "../../ledger/infrastructure/entry-settlement-queries.ts";
import {
  loadPaymentMethodNamesByIdsInTx,
  resolveOptionalExpectedPaymentMethodInTx,
  resolveValidPaymentMethodForAccountInTx,
} from "../../ledger/application/payment-method-helper.ts";
import {
  assertSubcategoryMonthlySlotsAvailableBatchInTx,
  findSubcategoryMonthConflictInTx,
  isSubMonthlyRecurrenceFrequency,
  loadSubcategoryMultipleAllowedInTx,
} from "../../ledger/application/subcategory-uniqueness.ts";
import {
  financialAccounts,
  financialEntries,
  ledgerMovements,
} from "../../ledger/infrastructure/schema.ts";
import { validateCostCenterInContextInTx } from "../../organization/application/cost-center-validator.ts";
import {
  categories,
  financialContexts,
} from "../../organization/infrastructure/schema.ts";
import { buildCommitmentSchedule } from "../domain/commitment-calculator.ts";
import {
  annualCycles,
  financialCommitments,
} from "../infrastructure/schema.ts";
import type { ClosedCycleGuard } from "./closed-cycle-guard.ts";
import {
  extractAffectedScopeFromEntry,
  type RevenueAffectedScope,
  type RevenueIndexationCascadePort,
} from "./revenue-indexation-port.ts";

function entryStatusLabelPt(status: string): string {
  switch (status) {
    case "SETTLED":
      return "liquidada";
    case "PARTIALLY_SETTLED":
      return "parcialmente quitada";
    case "CANCELLED":
      return "cancelada";
    case "IGNORED":
      return "ignorada";
    case "PENDING":
      return "pendente";
    case "PLANNED":
      return "prevista";
    default:
      return "indisponível";
  }
}

function toCommitmentDto(
  row: typeof financialCommitments.$inferSelect,
  stats?: {
    paidInstallmentsCount: number;
    openInstallmentsCount: number;
    remainingAmountMinor: number;
    expectedPaymentMethodName?: string | null;
  },
): FinancialCommitmentDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    contextId: row.contextId,
    name: row.name,
    commitmentType: row
      .commitmentType as FinancialCommitmentDto["commitmentType"],
    direction: row.direction as FinancialCommitmentDto["direction"],
    currencyCode: row.currencyCode.trim(),
    totalAmountMinor: Number(row.totalAmountMinor),
    installmentsCount: row.installmentsCount,
    defaultInstallmentMinor: Number(row.defaultInstallmentMinor),
    frequency: row.frequency as FinancialCommitmentDto["frequency"],
    customIntervalUnit: row.customIntervalUnit as
      | FinancialCommitmentDto["customIntervalUnit"]
      | null,
    customIntervalValue: row.customIntervalValue,
    nominalDay: row.nominalDay,
    shortMonthPolicy: row.shortMonthPolicy as FinancialCommitmentDto[
      "shortMonthPolicy"
    ],
    weekendPolicy: row.weekendPolicy as FinancialCommitmentDto["weekendPolicy"],
    startDate: row.startDate,
    endDate: row.endDate,
    expectedAccountId: row.expectedAccountId,
    expectedPaymentMethodId: row.expectedPaymentMethodId ?? null,
    expectedPaymentMethodName: stats?.expectedPaymentMethodName ?? null,
    categoryId: row.categoryId,
    subcategoryId: row.subcategoryId,
    costCenterId: row.costCenterId ?? null,
    scheduleVersion: row.scheduleVersion,
    status: row.status as FinancialCommitmentDto["status"],
    notes: row.notes,
    ...(stats
      ? {
        paidInstallmentsCount: stats.paidInstallmentsCount,
        openInstallmentsCount: stats.openInstallmentsCount,
        remainingAmountMinor: stats.remainingAmountMinor,
      }
      : {}),
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toEntryDto(
  row: typeof financialEntries.$inferSelect,
  today: string,
  settledInfo?: EntrySettledAccountsInfo,
): FinancialEntryDto {
  const status = row.status as FinancialEntryDto["status"];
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
    effectiveStatus: computeEffectiveEntryStatus(status, row.dueDate, today),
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

export class CommitmentService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly authz: AuthorizationService,
    private readonly audit: AuditService,
    private readonly currencyService: CurrencyService,
    private readonly closedCycleGuard?: ClosedCycleGuard,
    private readonly clock: ClockPort = new SystemClock(),
    private readonly revenueIndexationPort?: RevenueIndexationCascadePort,
  ) {}

  private async enrichEntryDtosInTx(
    tx: TenantTransaction,
    rows: readonly (typeof financialEntries.$inferSelect)[],
    today: string,
  ): Promise<FinancialEntryDto[]> {
    if (rows.length === 0) return [];
    if (
      this.revenueIndexationPort &&
      rows.some((r) => r.amountMode === "PERCENTAGE_OF_REVENUE")
    ) {
      return await this.revenueIndexationPort.enrichEntryDtosInTx(
        tx,
        rows,
        today,
      );
    }
    const settledMap = await loadSettledAccountsByEntryIdsInTx(tx, rows);
    const baseDtos = rows.map((r) =>
      toEntryDto(r, today, settledMap.get(r.id))
    );
    return await applySettledAccountsToEntryDtosInTx(tx, baseDtos, settledMap);
  }

  async listCommitments(
    organizationId: string,
    userId: string,
    contextId: string,
    status?: string,
  ): Promise<FinancialCommitmentDto[]> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(
        tx,
        contextId,
        "recurrence:read",
      );

      const conditions = [
        eq(financialCommitments.organizationId, tx.organizationId),
        eq(financialCommitments.contextId, contextId),
      ];
      if (status) {
        conditions.push(eq(financialCommitments.status, status));
      }

      const rows = await tx.db
        .select()
        .from(financialCommitments)
        .where(and(...conditions))
        .orderBy(asc(financialCommitments.startDate));

      if (rows.length === 0) return [];

      const [entries, pmNames] = await Promise.all([
        tx.db
          .select()
          .from(financialEntries)
          .where(
            and(
              eq(financialEntries.organizationId, tx.organizationId),
              eq(financialEntries.contextId, contextId),
              inArray(
                financialEntries.commitmentId,
                rows.map((r) => r.id),
              ),
            ),
          ),
        loadPaymentMethodNamesByIdsInTx(
          tx,
          rows.map((r) => r.expectedPaymentMethodId),
        ),
      ]);

      return rows.map((row) => {
        const linked = entries.filter((e) =>
          e.commitmentId === row.id &&
          e.status !== "CANCELLED" &&
          e.status !== "IGNORED"
        );
        let paid = 0;
        let open = 0;
        let remaining = 0n;
        for (const e of linked) {
          if (e.status === "SETTLED") {
            paid += 1;
          } else {
            open += 1;
            if (e.plannedAmountMinor > e.settledAmountMinor) {
              remaining += e.plannedAmountMinor - e.settledAmountMinor;
            }
          }
        }
        return toCommitmentDto(row, {
          paidInstallmentsCount: paid,
          openInstallmentsCount: open,
          remainingAmountMinor: Number(remaining),
          expectedPaymentMethodName: row.expectedPaymentMethodId
            ? (pmNames.get(row.expectedPaymentMethodId) ?? null)
            : null,
        });
      });
    });
  }

  async createCommitment(
    organizationId: string,
    userId: string,
    contextId: string,
    input: CreateCommitmentRequest,
  ): Promise<CommitmentDetailDto> {
    const currencyCode = CurrencyRegistry.get(input.currencyCode).code;
    Money.fromMinor(input.totalAmountMinor, currencyCode);

    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(
        tx,
        contextId,
        "recurrence:manage",
      );

      const entryKind = input.direction === "RECEIVABLE" ? "INCOME" : "EXPENSE";
      await this.validateReferencesInTx(tx, {
        contextId,
        entryKind,
        categoryId: input.categoryId,
        subcategoryId: input.subcategoryId ?? null,
        expectedAccountId: input.expectedAccountId ?? null,
      });
      const validatedExpectedPm =
        await resolveOptionalExpectedPaymentMethodInTx(
          tx,
          {
            contextId,
            expectedAccountId: input.expectedAccountId ?? null,
            expectedPaymentMethodId: input.expectedPaymentMethodId ?? null,
          },
        );
      await validateCostCenterInContextInTx(
        tx,
        contextId,
        input.costCenterId ?? null,
      );

      if (
        input.subcategoryId &&
        isSubMonthlyRecurrenceFrequency(
          input.frequency,
          input.customIntervalUnit ?? null,
          input.customIntervalValue ?? null,
        )
      ) {
        const allowMultiple = await loadSubcategoryMultipleAllowedInTx(
          tx,
          input.subcategoryId,
        );
        if (!allowMultiple) {
          throw new DomainInvariantError(
            "Parcelamentos com frequência diária, semanal ou quinzenal geram múltiplas parcelas no mesmo mês. Para respeitar o limite de 1 lançamento por subcategoria/mês, utilize a categoria raiz Geral ou frequência Mensal ou superior.",
            "SUBCATEGORY_RECURRENCE_CONFLICT",
          );
        }
      }

      const schedule = buildCommitmentSchedule({
        totalAmountMinor: BigInt(input.totalAmountMinor),
        installmentsCount: input.installmentsCount,
        customInstallmentsMinor: input.customInstallmentsMinor,
        calendarSpec: {
          frequency: input.frequency,
          customIntervalUnit: input.customIntervalUnit ?? null,
          customIntervalValue: input.customIntervalValue ?? null,
          nominalDay: input.nominalDay,
          shortMonthPolicy: input.shortMonthPolicy,
          weekendPolicy: input.weekendPolicy,
          startDate: CivilDate.parse(input.startDate),
        },
      });

      const commitmentId = generateUuidV7();
      const [created] = await tx.db
        .insert(financialCommitments)
        .values({
          id: commitmentId,
          organizationId: tx.organizationId,
          contextId,
          name: input.name,
          commitmentType: input.commitmentType,
          direction: input.direction,
          currencyCode,
          totalAmountMinor: BigInt(input.totalAmountMinor),
          installmentsCount: input.installmentsCount,
          defaultInstallmentMinor: schedule.defaultInstallmentMinor,
          frequency: input.frequency,
          customIntervalUnit: input.customIntervalUnit ?? null,
          customIntervalValue: input.customIntervalValue ?? null,
          nominalDay: input.nominalDay,
          shortMonthPolicy: input.shortMonthPolicy,
          weekendPolicy: input.weekendPolicy,
          startDate: input.startDate,
          endDate: schedule.endDate,
          expectedAccountId: input.expectedAccountId ?? null,
          expectedPaymentMethodId: validatedExpectedPm?.id ?? null,
          categoryId: input.categoryId,
          subcategoryId: input.subcategoryId ?? null,
          costCenterId: input.costCenterId ?? null,
          scheduleVersion: 1,
          status: "ACTIVE",
          notes: input.notes ?? null,
          createdByUserId: tx.userId,
        })
        .returning();

      const insertedEntries = await this.insertInstallmentEntriesInTx(tx, {
        commitment: created,
        entryKind,
        scheduleVersion: 1,
        installments: schedule.installments,
      });

      if (
        created.direction === "RECEIVABLE" &&
        insertedEntries.length > 0 &&
        this.revenueIndexationPort
      ) {
        await this.revenueIndexationPort.recalculateForRevenueMutationInTx(
          tx,
          insertedEntries.map(extractAffectedScopeFromEntry),
        );
      }

      const today = await this.getContextTodayInTx(tx, contextId);

      await this.audit.log(tx, {
        contextId,
        action: "COMMITMENT_CREATED",
        entityType: "financial_commitment",
        entityId: commitmentId,
        afterState: {
          name: created.name,
          totalAmountMinor: Number(created.totalAmountMinor),
          installmentsCount: created.installmentsCount,
          endDate: created.endDate,
        },
      });

      return {
        commitment: toCommitmentDto(created, {
          paidInstallmentsCount: 0,
          openInstallmentsCount: insertedEntries.length,
          remainingAmountMinor: Number(created.totalAmountMinor),
          expectedPaymentMethodName: validatedExpectedPm?.name ?? null,
        }),
        installments: await this.enrichEntryDtosInTx(
          tx,
          insertedEntries,
          today,
        ),
      };
    });
  }

  async updateCommitment(
    organizationId: string,
    userId: string,
    commitmentId: string,
    input: UpdateCommitmentRequest,
  ): Promise<CommitmentDetailDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const commitment = await this.findCommitmentOrAuditAnomaly(
        tx,
        commitmentId,
        true,
      );
      await this.authz.requireContextPermission(
        tx,
        commitment.contextId,
        "recurrence:manage",
      );

      if (commitment.status !== "ACTIVE") {
        throw new DomainInvariantError(
          "Apenas financiamentos/compromissos ativos podem ser editados.",
          "COMMITMENT_ALREADY_SETTLED",
        );
      }

      const existingEntries = await tx.db
        .select()
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            eq(financialEntries.commitmentId, commitmentId),
          ),
        );

      const refsRes = await tx.db.execute(sql`
        SELECT COUNT(*)::int AS cnt
        FROM ledger_movements lm
        JOIN financial_entries fe ON fe.id = lm.financial_entry_id
        WHERE fe.organization_id = ${tx.organizationId}
          AND fe.commitment_id = ${commitmentId}::uuid
      `);
      const movsCount = Number(
        (refsRes as unknown as Array<{ cnt: number }>)[0]?.cnt ?? 0,
      );
      const hasPaidOrMoved = movsCount > 0 ||
        existingEntries.some((e) => e.settledAmountMinor > 0n);

      const nextCurrencyCode = input.currencyCode
        ? CurrencyRegistry.get(input.currencyCode).code
        : commitment.currencyCode.trim();

      const hasStructuralChange = (input.commitmentType !== undefined &&
        input.commitmentType !== commitment.commitmentType) ||
        (input.direction !== undefined &&
          input.direction !== commitment.direction) ||
        (input.currencyCode !== undefined &&
          nextCurrencyCode !== commitment.currencyCode.trim()) ||
        (input.totalAmountMinor !== undefined &&
          BigInt(input.totalAmountMinor) !== commitment.totalAmountMinor) ||
        (input.installmentsCount !== undefined &&
          input.installmentsCount !== commitment.installmentsCount) ||
        (input.frequency !== undefined &&
          input.frequency !== commitment.frequency) ||
        (input.nominalDay !== undefined &&
          input.nominalDay !== commitment.nominalDay) ||
        (input.startDate !== undefined &&
          input.startDate !== commitment.startDate) ||
        input.customInstallmentsMinor !== undefined;

      if (hasPaidOrMoved && hasStructuralChange) {
        throw new DomainInvariantError(
          "Este financiamento/compromisso já possui parcelas liquidadas. Utilize a renegociação para alterar saldo, prazo ou estrutura.",
          "RESOURCE_HAS_MOVEMENTS",
        );
      }

      const nextDirection = (input.direction ?? commitment.direction) as
        | "PAYABLE"
        | "RECEIVABLE";
      const nextEntryKind = nextDirection === "RECEIVABLE"
        ? "INCOME"
        : "EXPENSE";
      const nextCategoryId = input.categoryId ?? commitment.categoryId;
      const nextSubcategoryId = input.subcategoryId !== undefined
        ? input.subcategoryId
        : commitment.subcategoryId;
      const nextExpectedAccountId = input.expectedAccountId !== undefined
        ? input.expectedAccountId
        : commitment.expectedAccountId;
      const nextCostCenterId = input.costCenterId !== undefined
        ? input.costCenterId
        : commitment.costCenterId;

      await this.validateReferencesInTx(tx, {
        contextId: commitment.contextId,
        entryKind: nextEntryKind,
        categoryId: nextCategoryId,
        subcategoryId: nextSubcategoryId,
        expectedAccountId: nextExpectedAccountId,
      });

      let nextExpectedPaymentMethodId = commitment.expectedPaymentMethodId;
      if (input.expectedPaymentMethodId !== undefined) {
        const pm = await resolveOptionalExpectedPaymentMethodInTx(tx, {
          contextId: commitment.contextId,
          expectedAccountId: nextExpectedAccountId,
          expectedPaymentMethodId: input.expectedPaymentMethodId,
        });
        nextExpectedPaymentMethodId = pm?.id ?? null;
      } else if (
        input.expectedAccountId !== undefined &&
        input.expectedAccountId !== commitment.expectedAccountId
      ) {
        nextExpectedPaymentMethodId = null;
      }

      await validateCostCenterInContextInTx(
        tx,
        commitment.contextId,
        nextCostCenterId,
      );

      const nextName = input.name ?? commitment.name;
      const nextNotes = input.notes !== undefined
        ? input.notes
        : commitment.notes;

      if (!hasPaidOrMoved) {
        // Full edit: rebuild schedule if needed and replace open unmoved installments
        const nextTotalMinor = input.totalAmountMinor !== undefined
          ? BigInt(input.totalAmountMinor)
          : commitment.totalAmountMinor;
        Money.fromMinor(nextTotalMinor, nextCurrencyCode);

        const nextInstallmentsCount = input.installmentsCount ??
          commitment.installmentsCount;
        const nextFrequency = input.frequency ?? commitment.frequency;
        const nextCustomUnit = input.customIntervalUnit !== undefined
          ? input.customIntervalUnit
          : commitment.customIntervalUnit;
        const nextCustomVal = input.customIntervalValue !== undefined
          ? input.customIntervalValue
          : commitment.customIntervalValue;
        const nextNominalDay = input.nominalDay ?? commitment.nominalDay;
        const nextShortMonth = input.shortMonthPolicy ??
          commitment.shortMonthPolicy;
        const nextWeekend = input.weekendPolicy ?? commitment.weekendPolicy;
        const nextStartDate = input.startDate ?? commitment.startDate;

        if (
          nextSubcategoryId &&
          isSubMonthlyRecurrenceFrequency(
            nextFrequency,
            nextCustomUnit,
            nextCustomVal,
          )
        ) {
          const allowMultiple = await loadSubcategoryMultipleAllowedInTx(
            tx,
            nextSubcategoryId,
          );
          if (!allowMultiple) {
            throw new DomainInvariantError(
              "Parcelamentos com frequência diária, semanal ou quinzenal geram múltiplas parcelas no mesmo mês. Para respeitar o limite de 1 lançamento por subcategoria/mês, utilize a categoria raiz Geral ou frequência Mensal ou superior.",
              "SUBCATEGORY_RECURRENCE_CONFLICT",
            );
          }
        }

        const schedule = buildCommitmentSchedule({
          totalAmountMinor: nextTotalMinor,
          installmentsCount: nextInstallmentsCount,
          customInstallmentsMinor: input.customInstallmentsMinor,
          calendarSpec: {
            frequency: nextFrequency as CreateCommitmentRequest["frequency"],
            customIntervalUnit:
              nextCustomUnit as CreateCommitmentRequest["customIntervalUnit"],
            customIntervalValue: nextCustomVal,
            nominalDay: nextNominalDay,
            shortMonthPolicy:
              nextShortMonth as CreateCommitmentRequest["shortMonthPolicy"],
            weekendPolicy:
              nextWeekend as CreateCommitmentRequest["weekendPolicy"],
            startDate: CivilDate.parse(nextStartDate),
          },
        });

        const [updated] = await tx.db
          .update(financialCommitments)
          .set({
            name: nextName,
            commitmentType: input.commitmentType ?? commitment.commitmentType,
            direction: nextDirection,
            currencyCode: nextCurrencyCode,
            totalAmountMinor: nextTotalMinor,
            installmentsCount: nextInstallmentsCount,
            defaultInstallmentMinor: schedule.defaultInstallmentMinor,
            frequency: nextFrequency,
            customIntervalUnit: nextCustomUnit,
            customIntervalValue: nextCustomVal,
            nominalDay: nextNominalDay,
            shortMonthPolicy: nextShortMonth,
            weekendPolicy: nextWeekend,
            startDate: nextStartDate,
            endDate: schedule.endDate,
            expectedAccountId: nextExpectedAccountId,
            expectedPaymentMethodId: nextExpectedPaymentMethodId,
            categoryId: nextCategoryId,
            subcategoryId: nextSubcategoryId,
            costCenterId: nextCostCenterId,
            notes: nextNotes,
            updatedAt: new Date(),
          })
          .where(eq(financialCommitments.id, commitmentId))
          .returning();

        if (existingEntries.length > 0) {
          const oldEntryIds = existingEntries.map((e) => e.id);
          const idExpr = sql.join(
            oldEntryIds.map((id) => sql`${id}::uuid`),
            sql`, `,
          );
          const idxDeps = await tx.db.execute(sql`
            SELECT COUNT(*)::int AS cnt FROM financial_entries
            WHERE organization_id = ${tx.organizationId}
              AND index_base_entry_id IN (${idExpr})
          `);
          if (
            Number(
              (idxDeps as unknown as Array<{ cnt: number }>)[0]?.cnt ?? 0,
            ) > 0
          ) {
            throw new DomainInvariantError(
              "Não é possível regenerar as parcelas porque existem despesas indexadas apontando diretamente para uma parcela deste compromisso.",
              "RESOURCE_HAS_LINKS",
            );
          }
          await tx.db.execute(sql`
            UPDATE indexed_expense_divergences
            SET trigger_entry_id = NULL, updated_at = now()
            WHERE organization_id = ${tx.organizationId}
              AND trigger_entry_id IN (${idExpr})
          `);
          await tx.db
            .delete(financialEntries)
            .where(
              and(
                eq(financialEntries.organizationId, tx.organizationId),
                eq(financialEntries.commitmentId, commitmentId),
              ),
            );
        }

        const insertedEntries = await this.insertInstallmentEntriesInTx(tx, {
          commitment: updated,
          entryKind: nextEntryKind,
          scheduleVersion: updated.scheduleVersion,
          installments: schedule.installments,
        });

        if (
          (commitment.direction === "RECEIVABLE" ||
            updated.direction === "RECEIVABLE") &&
          this.revenueIndexationPort
        ) {
          const scopes = [
            ...existingEntries.map(extractAffectedScopeFromEntry),
            ...insertedEntries.map(extractAffectedScopeFromEntry),
          ];
          if (scopes.length > 0) {
            await this.revenueIndexationPort.recalculateForRevenueMutationInTx(
              tx,
              scopes,
            );
          }
        }
      } else {
        // Metadata-only update on commitment + open installments
        if (
          nextSubcategoryId && nextSubcategoryId !== commitment.subcategoryId
        ) {
          const openInstRows = await tx.db
            .select({
              id: financialEntries.id,
              competenceDate: financialEntries.competenceDate,
            })
            .from(financialEntries)
            .where(
              and(
                eq(financialEntries.organizationId, tx.organizationId),
                eq(financialEntries.commitmentId, commitmentId),
                inArray(financialEntries.status, ["PLANNED", "PENDING"]),
              ),
            );
          await assertSubcategoryMonthlySlotsAvailableBatchInTx(
            tx,
            openInstRows.map((e) => ({
              contextId: commitment.contextId,
              entryKind: nextEntryKind,
              subcategoryId: nextSubcategoryId,
              competenceMonth: e.competenceDate.slice(0, 7),
              excludeEntryId: e.id,
            })),
          );
        }

        await tx.db
          .update(financialCommitments)
          .set({
            name: nextName,
            expectedAccountId: nextExpectedAccountId,
            expectedPaymentMethodId: nextExpectedPaymentMethodId,
            categoryId: nextCategoryId,
            subcategoryId: nextSubcategoryId,
            costCenterId: nextCostCenterId,
            notes: nextNotes,
            updatedAt: new Date(),
          })
          .where(eq(financialCommitments.id, commitmentId));

        await tx.db
          .update(financialEntries)
          .set({
            categoryId: nextCategoryId,
            subcategoryId: nextSubcategoryId,
            costCenterId: nextCostCenterId,
            expectedAccountId: nextExpectedAccountId,
            expectedPaymentMethodId: nextExpectedPaymentMethodId,
            notes: nextNotes,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(financialEntries.organizationId, tx.organizationId),
              eq(financialEntries.commitmentId, commitmentId),
              inArray(financialEntries.status, ["PLANNED", "PENDING"]),
            ),
          );
      }

      await this.audit.log(tx, {
        contextId: commitment.contextId,
        action: "COMMITMENT_UPDATED",
        entityType: "financial_commitment",
        entityId: commitmentId,
        beforeState: {
          name: commitment.name,
          totalAmountMinor: Number(commitment.totalAmountMinor),
          installmentsCount: commitment.installmentsCount,
        },
        afterState: {
          name: nextName,
          totalAmountMinor: input.totalAmountMinor ??
            Number(commitment.totalAmountMinor),
          installmentsCount: input.installmentsCount ??
            commitment.installmentsCount,
        },
      });

      return await this.loadDetailInTx(tx, commitmentId);
    });
  }

  async deleteCommitment(
    organizationId: string,
    userId: string,
    commitmentId: string,
  ): Promise<DeleteCommitmentResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const commitment = await this.findCommitmentOrAuditAnomaly(
        tx,
        commitmentId,
        true,
      );
      await this.authz.requireContextPermission(
        tx,
        commitment.contextId,
        "recurrence:manage",
      );

      const entries = await tx.db
        .select({
          id: financialEntries.id,
          settledAmountMinor: financialEntries.settledAmountMinor,
          status: financialEntries.status,
          competenceDate: financialEntries.competenceDate,
          categoryId: financialEntries.categoryId,
          subcategoryId: financialEntries.subcategoryId,
        })
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            eq(financialEntries.commitmentId, commitmentId),
          ),
        );

      const refsRes = await tx.db.execute(sql`
        SELECT COUNT(*)::int AS cnt
        FROM ledger_movements lm
        JOIN financial_entries fe ON fe.id = lm.financial_entry_id
        WHERE fe.organization_id = ${tx.organizationId}
          AND fe.commitment_id = ${commitmentId}::uuid
      `);
      const movsCount = Number(
        (refsRes as unknown as Array<{ cnt: number }>)[0]?.cnt ?? 0,
      );
      if (
        movsCount > 0 ||
        entries.some((e) =>
          e.settledAmountMinor > 0n ||
          e.status === "SETTLED" ||
          e.status === "PARTIALLY_SETTLED"
        )
      ) {
        throw new DomainInvariantError(
          `Não é possível excluir "${commitment.name}" porque ele já possui movimentação(ões) ou parcela(s) liquidada(s). Cancele o compromisso em vez de excluir.`,
          "RESOURCE_HAS_MOVEMENTS",
        );
      }

      if (entries.length > 0) {
        const entryIdsExpr = sql.join(
          entries.map((e) => sql`${e.id}::uuid`),
          sql`, `,
        );
        const idxDeps = await tx.db.execute(sql`
          SELECT COUNT(*)::int AS cnt FROM financial_entries
          WHERE organization_id = ${tx.organizationId}
            AND index_base_entry_id IN (${entryIdsExpr})
        `);
        if (
          Number(
            (idxDeps as unknown as Array<{ cnt: number }>)[0]?.cnt ?? 0,
          ) > 0
        ) {
          throw new DomainInvariantError(
            `Não é possível excluir "${commitment.name}" porque existem despesas indexadas vinculadas às suas parcelas.`,
            "RESOURCE_HAS_LINKS",
          );
        }

        await tx.db.execute(sql`
          UPDATE indexed_expense_divergences
          SET trigger_entry_id = NULL, updated_at = now()
          WHERE organization_id = ${tx.organizationId}
            AND trigger_entry_id IN (${entryIdsExpr})
        `);
        await tx.db.execute(sql`
          UPDATE indexed_expense_divergences
          SET complementary_entry_id = NULL, status = 'OPEN', updated_at = now()
          WHERE organization_id = ${tx.organizationId}
            AND complementary_entry_id IN (${entryIdsExpr})
        `);
      }

      await tx.db.execute(sql`
        UPDATE annual_budget_items
        SET commitment_id = NULL, updated_at = now()
        WHERE organization_id = ${tx.organizationId}
          AND commitment_id = ${commitmentId}::uuid
      `);

      await tx.db
        .delete(financialEntries)
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            eq(financialEntries.commitmentId, commitmentId),
          ),
        );

      await tx.db
        .delete(financialCommitments)
        .where(
          and(
            eq(financialCommitments.id, commitmentId),
            eq(financialCommitments.organizationId, tx.organizationId),
          ),
        );

      if (commitment.direction === "RECEIVABLE" && this.revenueIndexationPort) {
        const scopes: RevenueAffectedScope[] = entries.map((e) => ({
          contextId: commitment.contextId,
          yearMonth: e.competenceDate.slice(0, 7),
          entryId: e.id,
          categoryId: e.categoryId,
          subcategoryId: e.subcategoryId,
        }));
        if (scopes.length > 0) {
          await this.revenueIndexationPort.recalculateForRevenueMutationInTx(
            tx,
            scopes,
          );
        }
      }

      await this.audit.log(tx, {
        contextId: commitment.contextId,
        action: "COMMITMENT_DELETED",
        entityType: "financial_commitment",
        entityId: commitmentId,
        beforeState: {
          name: commitment.name,
          totalAmountMinor: Number(commitment.totalAmountMinor),
          installmentsCount: commitment.installmentsCount,
        },
      });

      return { deletedCommitmentId: commitmentId };
    });
  }

  async getCommitmentDetail(
    organizationId: string,
    userId: string,
    commitmentId: string,
  ): Promise<CommitmentDetailDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const commitment = await this.findCommitmentOrAuditAnomaly(
        tx,
        commitmentId,
      );
      await this.authz.requireContextPermission(
        tx,
        commitment.contextId,
        "recurrence:read",
      );

      const today = await this.getContextTodayInTx(tx, commitment.contextId);
      const rows = await tx.db
        .select()
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            eq(financialEntries.commitmentId, commitmentId),
          ),
        )
        .orderBy(
          asc(financialEntries.commitmentScheduleVersion),
          asc(financialEntries.commitmentInstallmentNo),
          asc(financialEntries.dueDate),
        );

      let paid = 0;
      let open = 0;
      let remaining = 0n;
      for (const e of rows) {
        if (e.status === "CANCELLED" || e.status === "IGNORED") continue;
        if (e.status === "SETTLED") {
          paid += 1;
        } else {
          open += 1;
          if (e.plannedAmountMinor > e.settledAmountMinor) {
            remaining += e.plannedAmountMinor - e.settledAmountMinor;
          }
        }
      }

      return {
        commitment: toCommitmentDto(commitment, {
          paidInstallmentsCount: paid,
          openInstallmentsCount: open,
          remainingAmountMinor: Number(remaining),
        }),
        installments: await this.enrichEntryDtosInTx(tx, rows, today),
      };
    });
  }

  async anticipateInstallments(
    organizationId: string,
    userId: string,
    commitmentId: string,
    input: AnticipateInstallmentsRequest,
  ): Promise<CommitmentDetailDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const commitment = await this.findCommitmentOrAuditAnomaly(
        tx,
        commitmentId,
        true,
      );
      await this.authz.requireContextPermission(
        tx,
        commitment.contextId,
        "entry:settle",
      );

      if (commitment.status !== "ACTIVE") {
        throw new DomainInvariantError(
          "Apenas compromissos ativos permitem antecipação de parcelas.",
          "COMMITMENT_ALREADY_SETTLED",
        );
      }

      const account = await this.ensureActiveAccountInContextInTx(
        tx,
        input.accountId,
        commitment.contextId,
      );
      const pm = await resolveValidPaymentMethodForAccountInTx(tx, {
        contextId: commitment.contextId,
        accountId: account.id,
        paymentMethodId: input.paymentMethodId ?? null,
      });

      const entries = await tx.db
        .select()
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            eq(financialEntries.commitmentId, commitmentId),
            inArray(financialEntries.id, input.installmentEntryIds),
          ),
        )
        .for("update");

      if (entries.length !== new Set(input.installmentEntryIds).size) {
        throw new ResourceNotFoundError(
          "Uma ou mais parcelas selecionadas não pertencem a este compromisso.",
        );
      }

      const settlementYm = input.settlementDate.slice(0, 7);
      const affectedScopes: RevenueAffectedScope[] = [];
      const claimedMonthsForSubcategory = new Set<string>();

      for (const entry of entries) {
        if (entry.status === "PARTIALLY_SETTLED") {
          throw new DomainInvariantError(
            `A parcela ${
              entry.commitmentInstallmentNo ?? ""
            } está parcialmente quitada e não pode ser antecipada em lote; utilize a liquidação individual do saldo restante.`,
          );
        }
        if (entry.status !== "PLANNED" && entry.status !== "PENDING") {
          throw new DomainInvariantError(
            `A parcela ${entry.commitmentInstallmentNo ?? ""} já está ${
              entryStatusLabelPt(entry.status)
            } e não pode ser antecipada.`,
          );
        }

        let nextCompetence = entry.competenceDate.slice(0, 7) > settlementYm
          ? input.settlementDate
          : entry.competenceDate;

        if (
          entry.subcategoryId &&
          nextCompetence.slice(0, 7) !== entry.competenceDate.slice(0, 7)
        ) {
          const allowMultiple = await loadSubcategoryMultipleAllowedInTx(
            tx,
            entry.subcategoryId,
          );
          if (!allowMultiple) {
            const targetYm = nextCompetence.slice(0, 7);
            const subKey = `${entry.subcategoryId}:${targetYm}`;
            if (claimedMonthsForSubcategory.has(subKey)) {
              nextCompetence = entry.competenceDate;
            } else {
              const conflict = await findSubcategoryMonthConflictInTx(tx, {
                contextId: commitment.contextId,
                entryKind: entry.entryKind as "INCOME" | "EXPENSE",
                subcategoryId: entry.subcategoryId,
                competenceMonth: targetYm,
                excludeEntryId: entry.id,
                lockRows: true,
              });
              if (conflict) {
                nextCompetence = entry.competenceDate;
              } else {
                claimedMonthsForSubcategory.add(subKey);
              }
            }
          }
        }

        const datesToCheck = nextCompetence !== entry.competenceDate
          ? [entry.competenceDate, nextCompetence]
          : [entry.competenceDate];
        const closedOverride = await this.assertCommitmentPeriodsWritableInTx(
          tx,
          {
            contextId: commitment.contextId,
            commitmentId,
            competenceDates: datesToCheck,
            overrideReason: input.closedCycleOverrideReason,
            actionSummary: `Antecipação de parcela ${
              entry.commitmentInstallmentNo ?? ""
            } do compromisso "${commitment.name}"`,
          },
        );

        const customMinor = input.customAmountsMinor?.[entry.id];
        const payMinor = customMinor !== undefined
          ? BigInt(customMinor)
          : entry.plannedAmountMinor;

        await this.recordSettlementMovementInTx(tx, {
          entry,
          account,
          paymentMethodId: pm?.id ?? null,
          amountMinor: payMinor,
          settlementDate: input.settlementDate,
          notes: input.discountReason
            ? `Antecipação: ${input.discountReason}`
            : "Antecipação de parcela",
        });

        const [updatedEntry] = await tx.db
          .update(financialEntries)
          .set({
            settledAmountMinor: payMinor,
            lastSettlementDate: input.settlementDate,
            competenceDate: nextCompetence,
            status: "SETTLED",
            ...(closedOverride
              ? { closedCycleOverrideReason: closedOverride }
              : {}),
            updatedAt: new Date(),
          })
          .where(eq(financialEntries.id, entry.id))
          .returning();

        if (commitment.direction === "RECEIVABLE") {
          affectedScopes.push(extractAffectedScopeFromEntry(entry));
          if (updatedEntry) {
            affectedScopes.push(extractAffectedScopeFromEntry(updatedEntry));
          }
        }
      }

      if (
        commitment.direction === "RECEIVABLE" &&
        affectedScopes.length > 0 &&
        this.revenueIndexationPort
      ) {
        await this.revenueIndexationPort.recalculateForRevenueMutationInTx(
          tx,
          affectedScopes,
        );
      }

      await this.refreshCommitmentSettledStatusInTx(tx, commitment.id);

      await this.audit.log(tx, {
        contextId: commitment.contextId,
        action: "COMMITMENT_INSTALLMENTS_ANTICIPATED",
        entityType: "financial_commitment",
        entityId: commitmentId,
        metadata: {
          installmentEntryIds: input.installmentEntryIds,
          settlementDate: input.settlementDate,
          discountReason: input.discountReason ?? null,
        },
      });

      return await this.loadDetailInTx(tx, commitmentId);
    });
  }

  /**
   * Early full payoff of remaining commitment balance (RF-033.3, ADR-010).
   */
  async earlyPayoff(
    organizationId: string,
    userId: string,
    commitmentId: string,
    input: EarlyPayoffCommitmentRequest,
  ): Promise<CommitmentDetailDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const commitment = await this.findCommitmentOrAuditAnomaly(
        tx,
        commitmentId,
        true,
      );
      await this.authz.requireContextPermission(
        tx,
        commitment.contextId,
        "entry:settle",
      );
      await this.authz.requireContextPermission(
        tx,
        commitment.contextId,
        "recurrence:manage",
      );

      if (commitment.status !== "ACTIVE") {
        throw new DomainInvariantError(
          "Este compromisso já foi quitado ou encerrado.",
          "COMMITMENT_ALREADY_SETTLED",
        );
      }

      const account = await this.ensureActiveAccountInContextInTx(
        tx,
        input.accountId,
        commitment.contextId,
      );
      const pm = await resolveValidPaymentMethodForAccountInTx(tx, {
        contextId: commitment.contextId,
        accountId: account.id,
        paymentMethodId: input.paymentMethodId ?? null,
      });

      const openEntries = await tx.db
        .select()
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            eq(financialEntries.commitmentId, commitmentId),
            inArray(financialEntries.status, ["PLANNED", "PENDING"]),
          ),
        )
        .for("update");

      if (openEntries.length === 0) {
        throw new DomainInvariantError(
          "Não há parcelas em aberto para quitação antecipada.",
          "COMMITMENT_ALREADY_SETTLED",
        );
      }

      let nominalRemaining = 0n;
      for (const e of openEntries) {
        nominalRemaining += e.plannedAmountMinor - e.settledAmountMinor;
      }

      const closedOverride = await this.assertCommitmentPeriodsWritableInTx(
        tx,
        {
          contextId: commitment.contextId,
          commitmentId,
          competenceDates: [
            ...openEntries.map((e) => e.competenceDate),
            input.settlementDate,
          ],
          overrideReason: input.closedCycleOverrideReason,
          actionSummary:
            `Quitação antecipada do compromisso "${commitment.name}"`,
        },
      );

      await tx.db
        .update(financialEntries)
        .set({
          status: "CANCELLED",
          cancelledAt: new Date(),
          cancelledByUserId: tx.userId,
          cancellationReason:
            `Substituída por quitação antecipada: ${input.reason}`,
          ...(closedOverride
            ? { closedCycleOverrideReason: closedOverride }
            : {}),
          updatedAt: new Date(),
        })
        .where(inArray(financialEntries.id, openEntries.map((e) => e.id)));

      const entryKind = commitment.direction === "RECEIVABLE"
        ? "INCOME"
        : "EXPENSE";
      let payoffSubcategoryId = commitment.subcategoryId;
      if (payoffSubcategoryId) {
        const payoffConflict = await findSubcategoryMonthConflictInTx(tx, {
          contextId: commitment.contextId,
          entryKind,
          subcategoryId: payoffSubcategoryId,
          competenceMonth: input.settlementDate.slice(0, 7),
          lockRows: true,
        });
        if (payoffConflict) {
          payoffSubcategoryId = null;
        }
      }
      const payoffEntryId = generateUuidV7();
      const payoffMinor = BigInt(input.payoffAmountMinor);

      const cycleRows = await tx.db
        .select({ id: annualCycles.id })
        .from(annualCycles)
        .where(
          and(
            eq(annualCycles.organizationId, tx.organizationId),
            eq(annualCycles.contextId, commitment.contextId),
            eq(annualCycles.year, Number(input.settlementDate.slice(0, 4))),
          ),
        )
        .limit(1);

      const [payoffEntry] = await tx.db
        .insert(financialEntries)
        .values({
          id: payoffEntryId,
          organizationId: tx.organizationId,
          contextId: commitment.contextId,
          entryKind,
          originType: "COMMITMENT",
          description: `Quitação antecipada: ${commitment.name}`,
          notes: input.reason,
          currencyCode: commitment.currencyCode.trim(),
          plannedAmountMinor: nominalRemaining,
          settledAmountMinor: payoffMinor,
          categoryId: commitment.categoryId,
          subcategoryId: payoffSubcategoryId,
          costCenterId: commitment.costCenterId ?? null,
          expectedAccountId: account.id,
          expectedPaymentMethodId: pm?.id ?? null,
          competenceDate: input.settlementDate,
          dueDate: input.settlementDate,
          lastSettlementDate: input.settlementDate,
          status: "SETTLED",
          dreEligible: true,
          commitmentId: commitment.id,
          commitmentScheduleVersion: commitment.scheduleVersion,
          commitmentInstallmentNo: null,
          annualCycleId: cycleRows[0]?.id ?? null,
          closedCycleOverrideReason: closedOverride,
          createdByUserId: tx.userId,
        })
        .returning();

      await this.recordSettlementMovementInTx(tx, {
        entry: payoffEntry,
        account,
        paymentMethodId: pm?.id ?? null,
        amountMinor: payoffMinor,
        settlementDate: input.settlementDate,
        notes: input.reason,
      });

      await tx.db
        .update(financialCommitments)
        .set({ status: "SETTLED", updatedAt: new Date() })
        .where(eq(financialCommitments.id, commitmentId));

      if (
        commitment.direction === "RECEIVABLE" &&
        this.revenueIndexationPort
      ) {
        await this.revenueIndexationPort.recalculateForRevenueMutationInTx(
          tx,
          [
            ...openEntries.map(extractAffectedScopeFromEntry),
            extractAffectedScopeFromEntry(payoffEntry),
          ],
          { triggerEntryId: payoffEntry.id },
        );
      }

      await this.audit.log(tx, {
        contextId: commitment.contextId,
        action: "COMMITMENT_EARLY_PAYOFF",
        entityType: "financial_commitment",
        entityId: commitmentId,
        beforeState: {
          status: commitment.status,
          nominalRemainingMinor: Number(nominalRemaining),
          cancelledInstallmentsCount: openEntries.length,
        },
        afterState: {
          status: "SETTLED",
          payoffAmountMinor: input.payoffAmountMinor,
          discountMinor: Number(nominalRemaining - payoffMinor),
          payoffEntryId,
        },
        metadata: { reason: input.reason },
      });

      return await this.loadDetailInTx(tx, commitmentId);
    });
  }

  /**
   * Contractual renegotiation preserving settled installments and versioning new schedule (RF-033.4, ADR-010).
   */
  async renegotiate(
    organizationId: string,
    userId: string,
    commitmentId: string,
    input: RenegotiateCommitmentRequest,
  ): Promise<CommitmentDetailDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const commitment = await this.findCommitmentOrAuditAnomaly(
        tx,
        commitmentId,
        true,
      );
      await this.authz.requireContextPermission(
        tx,
        commitment.contextId,
        "recurrence:manage",
      );

      if (commitment.status !== "ACTIVE") {
        throw new DomainInvariantError(
          "Apenas compromissos ativos podem ser renegociados.",
        );
      }

      const openEntries = await tx.db
        .select()
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            eq(financialEntries.commitmentId, commitmentId),
            inArray(financialEntries.status, ["PLANNED", "PENDING"]),
          ),
        )
        .for("update");

      const nextVersion = commitment.scheduleVersion + 1;
      if (
        commitment.subcategoryId &&
        isSubMonthlyRecurrenceFrequency(
          input.frequency,
          input.customIntervalUnit ?? null,
          input.customIntervalValue ?? null,
        )
      ) {
        const allowMultiple = await loadSubcategoryMultipleAllowedInTx(
          tx,
          commitment.subcategoryId,
        );
        if (!allowMultiple) {
          throw new DomainInvariantError(
            "Parcelamentos com frequência diária, semanal ou quinzenal geram múltiplas parcelas no mesmo mês. Para respeitar o limite de 1 lançamento por subcategoria/mês, utilize a categoria raiz Geral ou frequência Mensal ou superior.",
            "SUBCATEGORY_RECURRENCE_CONFLICT",
          );
        }
      }

      const schedule = buildCommitmentSchedule({
        totalAmountMinor: BigInt(input.newTotalRemainingMinor),
        installmentsCount: input.newInstallmentsCount,
        customInstallmentsMinor: input.customInstallmentsMinor,
        calendarSpec: {
          frequency: input.frequency,
          customIntervalUnit: input.customIntervalUnit ?? null,
          customIntervalValue: input.customIntervalValue ?? null,
          nominalDay: input.nominalDay,
          shortMonthPolicy: input.shortMonthPolicy,
          weekendPolicy: input.weekendPolicy,
          startDate: CivilDate.parse(input.startDate),
        },
      });

      const closedOverride = await this.assertCommitmentPeriodsWritableInTx(
        tx,
        {
          contextId: commitment.contextId,
          commitmentId,
          competenceDates: [
            ...openEntries.map((e) => e.competenceDate),
            ...schedule.installments.map((i) => i.competenceDate),
          ],
          overrideReason: input.closedCycleOverrideReason,
          actionSummary: `Renegociação do compromisso "${commitment.name}"`,
        },
      );

      if (openEntries.length > 0) {
        await tx.db
          .update(financialEntries)
          .set({
            status: "CANCELLED",
            cancelledAt: new Date(),
            cancelledByUserId: tx.userId,
            cancellationReason: `Renegociado: ${input.reason}`,
            ...(closedOverride
              ? { closedCycleOverrideReason: closedOverride }
              : {}),
            updatedAt: new Date(),
          })
          .where(inArray(financialEntries.id, openEntries.map((e) => e.id)));
      }

      const [updatedCommitment] = await tx.db
        .update(financialCommitments)
        .set({
          totalAmountMinor: BigInt(input.newTotalRemainingMinor),
          installmentsCount: input.newInstallmentsCount,
          defaultInstallmentMinor: schedule.defaultInstallmentMinor,
          frequency: input.frequency,
          customIntervalUnit: input.customIntervalUnit ?? null,
          customIntervalValue: input.customIntervalValue ?? null,
          nominalDay: input.nominalDay,
          shortMonthPolicy: input.shortMonthPolicy,
          weekendPolicy: input.weekendPolicy,
          startDate: input.startDate,
          endDate: schedule.endDate,
          scheduleVersion: nextVersion,
          updatedAt: new Date(),
        })
        .where(eq(financialCommitments.id, commitmentId))
        .returning();

      const entryKind = commitment.direction === "RECEIVABLE"
        ? "INCOME"
        : "EXPENSE";
      const newInstallmentEntries = await this.insertInstallmentEntriesInTx(
        tx,
        {
          commitment: updatedCommitment,
          entryKind,
          scheduleVersion: nextVersion,
          installments: schedule.installments,
          closedCycleOverrideReason: closedOverride,
        },
      );

      if (
        commitment.direction === "RECEIVABLE" &&
        this.revenueIndexationPort
      ) {
        const scopes = [
          ...openEntries.map(extractAffectedScopeFromEntry),
          ...newInstallmentEntries.map(extractAffectedScopeFromEntry),
        ];
        if (scopes.length > 0) {
          await this.revenueIndexationPort.recalculateForRevenueMutationInTx(
            tx,
            scopes,
          );
        }
      }

      await this.audit.log(tx, {
        contextId: commitment.contextId,
        action: "COMMITMENT_RENEGOTIATED",
        entityType: "financial_commitment",
        entityId: commitmentId,
        beforeState: {
          scheduleVersion: commitment.scheduleVersion,
          totalAmountMinor: Number(commitment.totalAmountMinor),
          installmentsCount: commitment.installmentsCount,
        },
        afterState: {
          scheduleVersion: nextVersion,
          totalAmountMinor: input.newTotalRemainingMinor,
          installmentsCount: input.newInstallmentsCount,
          endDate: schedule.endDate,
        },
        metadata: { reason: input.reason },
      });

      return await this.loadDetailInTx(tx, commitmentId);
    });
  }

  async cancelCommitment(
    organizationId: string,
    userId: string,
    commitmentId: string,
    input: CancelCommitmentRequest,
  ): Promise<CommitmentDetailDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const commitment = await this.findCommitmentOrAuditAnomaly(
        tx,
        commitmentId,
        true,
      );
      await this.authz.requireContextPermission(
        tx,
        commitment.contextId,
        "recurrence:manage",
      );

      if (commitment.status === "CANCELLED") {
        throw new DomainInvariantError("Este compromisso já está cancelado.");
      }

      const openEntries = await tx.db
        .select()
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            eq(financialEntries.commitmentId, commitmentId),
            inArray(financialEntries.status, ["PLANNED", "PENDING"]),
          ),
        );

      if (openEntries.length > 0) {
        const closedOverride = await this.assertCommitmentPeriodsWritableInTx(
          tx,
          {
            contextId: commitment.contextId,
            commitmentId,
            competenceDates: openEntries.map((e) => e.competenceDate),
            overrideReason: input.closedCycleOverrideReason,
            actionSummary: `Cancelamento do compromisso "${commitment.name}"`,
          },
        );

        await tx.db
          .update(financialEntries)
          .set({
            status: "CANCELLED",
            cancelledAt: new Date(),
            cancelledByUserId: tx.userId,
            cancellationReason: input.reason,
            ...(closedOverride
              ? { closedCycleOverrideReason: closedOverride }
              : {}),
            updatedAt: new Date(),
          })
          .where(inArray(financialEntries.id, openEntries.map((e) => e.id)));
      }

      await tx.db
        .update(financialCommitments)
        .set({ status: "CANCELLED", updatedAt: new Date() })
        .where(eq(financialCommitments.id, commitmentId));

      if (
        commitment.direction === "RECEIVABLE" &&
        openEntries.length > 0 &&
        this.revenueIndexationPort
      ) {
        await this.revenueIndexationPort.recalculateForRevenueMutationInTx(
          tx,
          openEntries.map(extractAffectedScopeFromEntry),
        );
      }

      await this.audit.log(tx, {
        contextId: commitment.contextId,
        action: "COMMITMENT_CANCELLED",
        entityType: "financial_commitment",
        entityId: commitmentId,
        beforeState: { status: commitment.status },
        afterState: {
          status: "CANCELLED",
          cancelledInstallmentsCount: openEntries.length,
        },
        metadata: { reason: input.reason },
      });

      return await this.loadDetailInTx(tx, commitmentId);
    });
  }

  private async insertInstallmentEntriesInTx(
    tx: TenantTransaction,
    params: {
      commitment: typeof financialCommitments.$inferSelect;
      entryKind: "INCOME" | "EXPENSE";
      scheduleVersion: number;
      installments: ReadonlyArray<{
        installmentNo: number;
        amountMinor: bigint;
        competenceDate: string;
        dueDate: string;
      }>;
      closedCycleOverrideReason?: string | null;
    },
  ) {
    if (params.commitment.subcategoryId && params.installments.length > 0) {
      const allowMultiple = await loadSubcategoryMultipleAllowedInTx(
        tx,
        params.commitment.subcategoryId,
      );
      if (!allowMultiple) {
        const seenYm = new Set<string>();
        for (const inst of params.installments) {
          const ym = inst.competenceDate.slice(0, 7);
          if (seenYm.has(ym)) {
            throw new DomainInvariantError(
              "Não é possível gerar duas parcelas na mesma subcategoria dentro do mesmo mês. Utilize frequência Mensal ou superior, ou mantenha na categoria raiz Geral.",
              "SUBCATEGORY_MONTHLY_ENTRY_EXISTS",
            );
          }
          seenYm.add(ym);
        }
        await assertSubcategoryMonthlySlotsAvailableBatchInTx(
          tx,
          params.installments.map((inst) => ({
            contextId: params.commitment.contextId,
            entryKind: params.entryKind,
            subcategoryId: params.commitment.subcategoryId,
            competenceMonth: inst.competenceDate.slice(0, 7),
          })),
        );
      }
    }

    const [ctxRows, orgRows, cycleRows] = await Promise.all([
      tx.db
        .select({ timezone: financialContexts.timezone })
        .from(financialContexts)
        .where(
          and(
            eq(financialContexts.id, params.commitment.contextId),
            eq(financialContexts.organizationId, tx.organizationId),
          ),
        )
        .limit(1),
      tx.db
        .select({ committedHorizonMode: organizations.committedHorizonMode })
        .from(organizations)
        .where(eq(organizations.id, tx.organizationId))
        .limit(1),
      tx.db
        .select({ id: annualCycles.id, year: annualCycles.year })
        .from(annualCycles)
        .where(
          and(
            eq(annualCycles.organizationId, tx.organizationId),
            eq(annualCycles.contextId, params.commitment.contextId),
          ),
        ),
    ]);

    const today = this.clock.today(ctxRows[0]?.timezone ?? "America/Sao_Paulo");
    const mode = (orgRows[0]?.committedHorizonMode ?? "END_OF_MONTH") as
      | "END_OF_MONTH"
      | "NEXT_30_DAYS";
    const windowEnd = computeOperationalWindowEnd(today, mode);
    const cycleByYear = new Map(cycleRows.map((c) => [c.year, c.id]));

    const totalCount = params.installments.length;
    const values = params.installments.map((inst) => {
      const due = CivilDate.parse(inst.dueDate);
      const yr = Number(inst.competenceDate.slice(0, 4));
      return {
        id: generateUuidV7(),
        organizationId: tx.organizationId,
        contextId: params.commitment.contextId,
        entryKind: params.entryKind,
        originType: "COMMITMENT",
        description:
          `${params.commitment.name} (${inst.installmentNo}/${totalCount})`,
        notes: params.commitment.notes,
        currencyCode: params.commitment.currencyCode.trim(),
        plannedAmountMinor: inst.amountMinor,
        settledAmountMinor: 0n,
        categoryId: params.commitment.categoryId,
        subcategoryId: params.commitment.subcategoryId,
        costCenterId: params.commitment.costCenterId ?? null,
        expectedAccountId: params.commitment.expectedAccountId,
        expectedPaymentMethodId: params.commitment.expectedPaymentMethodId ??
          null,
        competenceDate: inst.competenceDate,
        dueDate: inst.dueDate,
        status: due.isOnOrBefore(windowEnd) ? "PENDING" : "PLANNED",
        dreEligible: true,
        commitmentId: params.commitment.id,
        commitmentScheduleVersion: params.scheduleVersion,
        commitmentInstallmentNo: inst.installmentNo,
        annualCycleId: cycleByYear.get(yr) ?? null,
        closedCycleOverrideReason: params.closedCycleOverrideReason ?? null,
        createdByUserId: tx.userId,
      };
    });

    return await tx.db.insert(financialEntries).values(values).returning();
  }

  private async recordSettlementMovementInTx(
    tx: TenantTransaction,
    params: {
      entry: typeof financialEntries.$inferSelect;
      account: typeof financialAccounts.$inferSelect;
      paymentMethodId?: string | null;
      amountMinor: bigint;
      settlementDate: string;
      notes: string;
    },
  ) {
    const entryCurrency = params.entry.currencyCode.trim();
    const accCurrency = params.account.currencyCode.trim();
    const moneyInEntry = Money.fromMinor(params.amountMinor, entryCurrency);

    let appliedRate = "1.00000000";
    let accountMoney = moneyInEntry;
    if (entryCurrency !== accCurrency) {
      const resolved = await this.currencyService.resolveRateInTx(
        tx,
        entryCurrency,
        accCurrency,
        params.settlementDate,
      );
      appliedRate = resolved.rate;
      accountMoney = convertMoney(moneyInEntry, accCurrency, resolved.rate);
    }

    const orgRows = await tx.db
      .select({ baseCurrencyCode: organizations.baseCurrencyCode })
      .from(organizations)
      .where(eq(organizations.id, tx.organizationId))
      .limit(1);
    const baseCurrency = orgRows[0]?.baseCurrencyCode?.trim() ?? "BRL";

    let baseMinor = accountMoney.amountMinor;
    if (accCurrency !== baseCurrency && !accountMoney.isZero()) {
      // RF-077.1 / PD-04: Never fallback silently to 1:1 on missing exchange rate
      const resolvedBase = await this.currencyService.resolveRateInTx(
        tx,
        accCurrency,
        baseCurrency,
        params.settlementDate,
      );
      baseMinor = convertMoney(accountMoney, baseCurrency, resolvedBase.rate)
        .amountMinor;
    }

    await tx.db.insert(ledgerMovements).values({
      id: generateUuidV7(),
      organizationId: tx.organizationId,
      contextId: params.entry.contextId,
      accountId: params.account.id,
      movementType: "ENTRY_SETTLEMENT",
      direction: params.entry.entryKind === "INCOME" ? "IN" : "OUT",
      amountMinor: accountMoney.amountMinor,
      currencyCode: accCurrency,
      baseAmountMinor: baseMinor > 0n ? baseMinor : accountMoney.amountMinor,
      baseCurrencyCode: baseCurrency,
      appliedExchangeRate: appliedRate,
      movementDate: params.settlementDate,
      financialEntryId: params.entry.id,
      paymentMethodId: params.paymentMethodId ?? null,
      description: `${params.entry.description} (${params.notes})`,
      createdByUserId: tx.userId,
    });
  }

  private async refreshCommitmentSettledStatusInTx(
    tx: TenantTransaction,
    commitmentId: string,
  ) {
    const remainingOpen = await tx.db
      .select({ id: financialEntries.id })
      .from(financialEntries)
      .where(
        and(
          eq(financialEntries.organizationId, tx.organizationId),
          eq(financialEntries.commitmentId, commitmentId),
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
        .where(eq(financialCommitments.id, commitmentId));
    }
  }

  private async loadDetailInTx(
    tx: TenantTransaction,
    commitmentId: string,
  ): Promise<CommitmentDetailDto> {
    const commitment = await this.findCommitmentOrAuditAnomaly(
      tx,
      commitmentId,
    );
    const today = await this.getContextTodayInTx(tx, commitment.contextId);
    const rows = await tx.db
      .select()
      .from(financialEntries)
      .where(
        and(
          eq(financialEntries.organizationId, tx.organizationId),
          eq(financialEntries.commitmentId, commitmentId),
        ),
      )
      .orderBy(
        asc(financialEntries.commitmentScheduleVersion),
        asc(financialEntries.commitmentInstallmentNo),
        asc(financialEntries.dueDate),
      );

    let paid = 0;
    let open = 0;
    let remaining = 0n;
    for (const e of rows) {
      if (e.status === "CANCELLED" || e.status === "IGNORED") continue;
      if (e.status === "SETTLED") paid += 1;
      else {
        open += 1;
        if (e.plannedAmountMinor > e.settledAmountMinor) {
          remaining += e.plannedAmountMinor - e.settledAmountMinor;
        }
      }
    }

    const pmNames = await loadPaymentMethodNamesByIdsInTx(tx, [
      commitment.expectedPaymentMethodId,
    ]);

    return {
      commitment: toCommitmentDto(commitment, {
        paidInstallmentsCount: paid,
        openInstallmentsCount: open,
        remainingAmountMinor: Number(remaining),
        expectedPaymentMethodName: commitment.expectedPaymentMethodId
          ? (pmNames.get(commitment.expectedPaymentMethodId) ?? null)
          : null,
      }),
      installments: await this.enrichEntryDtosInTx(tx, rows, today),
    };
  }

  private async findCommitmentOrAuditAnomaly(
    tx: TenantTransaction,
    commitmentId: string,
    forUpdate = false,
  ) {
    const q = tx.db
      .select()
      .from(financialCommitments)
      .where(
        and(
          eq(financialCommitments.id, commitmentId),
          eq(financialCommitments.organizationId, tx.organizationId),
        ),
      );
    const rows = forUpdate ? await q.for("update") : await q.limit(1);
    if (!rows[0]) {
      await this.audit.recordSecurityEvent({
        organizationId: tx.organizationId,
        actorUserId: tx.userId,
        action: "ANOMALOUS_RESOURCE_ACCESS",
        entityType: "financial_commitment",
        entityId: commitmentId,
      });
      throw new ResourceNotFoundError("Compromisso financeiro não encontrado.");
    }
    return rows[0];
  }

  private async ensureActiveAccountInContextInTx(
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
    if (!rows[0]) {
      throw new ResourceNotFoundError(
        "Conta financeira não encontrada neste contexto.",
      );
    }
    if (rows[0].status !== "ACTIVE") {
      throw new DomainInvariantError(
        "Contas arquivadas não aceitam movimentações.",
        "ACCOUNT_ARCHIVED",
      );
    }
    return rows[0];
  }

  private async validateReferencesInTx(
    tx: TenantTransaction,
    params: {
      contextId: string;
      entryKind: "INCOME" | "EXPENSE";
      categoryId: string;
      subcategoryId: string | null;
      expectedAccountId: string | null;
    },
  ) {
    const ctxRows = await tx.db
      .select({ id: financialContexts.id, status: financialContexts.status })
      .from(financialContexts)
      .where(
        and(
          eq(financialContexts.id, params.contextId),
          eq(financialContexts.organizationId, tx.organizationId),
        ),
      )
      .limit(1);
    if (!ctxRows[0]) {
      throw new ResourceNotFoundError("Contexto financeiro não encontrado.");
    }
    if (ctxRows[0].status !== "ACTIVE") {
      throw new DomainInvariantError(
        "Contextos arquivados não aceitam novos compromissos.",
        "CONTEXT_ARCHIVED",
      );
    }

    const catRows = await tx.db
      .select()
      .from(categories)
      .where(
        and(
          eq(categories.id, params.categoryId),
          eq(categories.organizationId, tx.organizationId),
          eq(categories.contextId, params.contextId),
        ),
      )
      .limit(1);
    const cat = catRows[0];
    if (!cat) {
      throw new ResourceNotFoundError(
        "Categoria não encontrada neste contexto financeiro.",
      );
    }
    if (cat.nature !== params.entryKind) {
      const natureLabel = cat.nature === "INCOME" ? "Receita" : "Despesa";
      const kindLabel = params.entryKind === "INCOME" ? "Receita" : "Despesa";
      throw new DomainInvariantError(
        `Categoria "${cat.name}" (${natureLabel}) incompatível com compromisso do tipo ${kindLabel}.`,
      );
    }
    if (params.subcategoryId) {
      const subRows = await tx.db
        .select()
        .from(categories)
        .where(
          and(
            eq(categories.id, params.subcategoryId),
            eq(categories.organizationId, tx.organizationId),
            eq(categories.contextId, params.contextId),
          ),
        )
        .limit(1);
      if (!subRows[0] || subRows[0].parentId !== params.categoryId) {
        throw new DomainInvariantError(
          "Subcategoria inválida ou não pertence à categoria principal.",
        );
      }
    }
    if (params.expectedAccountId) {
      await this.ensureActiveAccountInContextInTx(
        tx,
        params.expectedAccountId,
        params.contextId,
      );
    }
  }

  private async assertCommitmentPeriodsWritableInTx(
    tx: TenantTransaction,
    params: {
      contextId: string;
      commitmentId: string;
      competenceDates: readonly string[];
      overrideReason?: string;
      actionSummary: string;
    },
  ): Promise<string | null> {
    if (!this.closedCycleGuard || params.competenceDates.length === 0) {
      return null;
    }

    const seenYears = new Set<string>();
    let anyClosed = false;
    for (const dt of params.competenceDates) {
      const year = dt.slice(0, 4);
      if (seenYears.has(year)) continue;
      seenYears.add(year);

      const check = await this.closedCycleGuard.assertPeriodWritable(tx, {
        contextId: params.contextId,
        competenceDate: dt,
        overrideReason: params.overrideReason,
        entityType: "financial_commitment",
        entityId: params.commitmentId,
        actionSummary: params.actionSummary,
      });
      if (check.isClosedCycle) {
        anyClosed = true;
      }
    }

    return anyClosed ? (params.overrideReason?.trim() ?? null) : null;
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
}

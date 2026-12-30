import type {
  CategoryColorToken,
  CategoryDto,
  CategoryIconName,
  CategoryUsageBreakdownDto,
  ConsolidatedContextsSummaryDto,
  ConsolidatedContextsSummaryQuery,
  ContextBalanceBreakdownDto,
  CostCenterDto,
  CreateCategoryRequest,
  CreateCostCenterRequest,
  CreateFinancialContextRequest,
  DeleteCostCenterResponse,
  DeleteFinancialContextResponse,
  DreClassification,
  FinancialContextDto,
  ListCategoriesQuery,
  ListCostCentersQuery,
  MergeCategoryRequest,
  MergeCategoryResponse,
  ReorderCategoriesRequest,
  ReorderCategoriesResponse,
  ReparentCategoryResponse,
  UpdateCategoryRequest,
  UpdateCostCenterRequest,
  UpdateFinancialContextRequest,
} from "@finance/contracts";
import { CurrencyRegistry } from "@finance/money";
import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNull,
  lte,
  ne,
  notInArray,
  sql,
} from "drizzle-orm";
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
  ResourceNotFoundError,
} from "../../../shared/domain/errors.ts";
import type { AuditService } from "../../audit/application/audit-service.ts";
import {
  creditCardInvoiceItems,
  creditCardInvoices,
} from "../../credit/infrastructure/schema.ts";
import type { CurrencyService } from "../../currency/application/currency-service.ts";
import { organizations } from "../../identity/infrastructure/schema.ts";
import { isSubMonthlyRecurrenceFrequency } from "../../ledger/application/subcategory-uniqueness.ts";
import {
  financialAccounts,
  financialEntries,
  ledgerMovements,
  transfers,
} from "../../ledger/infrastructure/schema.ts";
import type { ClosedCycleGuard } from "../../planning/application/closed-cycle-guard.ts";
import type {
  RevenueAffectedScope,
  RevenueIndexationCascadePort,
} from "../../planning/application/revenue-indexation-port.ts";
import { recurrenceRules } from "../../planning/infrastructure/schema.ts";
import { FxBatchResolver } from "../../reporting/application/fx-batch-resolver.ts";
import {
  categories,
  costCenters,
  financialContexts,
} from "../infrastructure/schema.ts";
import {
  addMutationCounts,
  cascadeMergeDirectLinksInTx,
  cascadeReparentLinksInTx,
  emptyMutationCounts,
  inspectSourceClosedCycleLinksInTx,
  loadClosedCycleContextInfoInTx,
} from "./category-cascade-helpers.ts";
import {
  computeCategoryUsageCountsInTx,
  emptyUsageBreakdown,
} from "./category-usage-queries.ts";
import {
  resolveSmartDreClassification,
  seedDefaultCategoriesInTx,
} from "./seed-default-categories.ts";

function toContextDto(
  row: typeof financialContexts.$inferSelect,
): FinancialContextDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    name: row.name,
    contextType: row.contextType as FinancialContextDto["contextType"],
    description: row.description,
    defaultCurrencyCode: row.defaultCurrencyCode.trim(),
    timezone: row.timezone,
    status: row.status as FinancialContextDto["status"],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toCategoryDto(
  row: typeof categories.$inferSelect,
  usageCounts?: CategoryUsageBreakdownDto,
): CategoryDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    contextId: row.contextId,
    parentId: row.parentId,
    name: row.name,
    nature: row.nature as CategoryDto["nature"],
    dreClassification: (row.dreClassification as DreClassification | null) ??
      resolveSmartDreClassification({
        nature: row.nature as "INCOME" | "EXPENSE",
        name: row.name,
        systemCode: row.systemCode,
      }),
    colorToken: (row.colorToken as CategoryColorToken | null) ?? null,
    iconName: (row.iconName as CategoryIconName | null) ?? null,
    sortOrder: row.sortOrder ?? 0,
    systemCode: row.systemCode,
    allowMultipleMonthlyEntries: row.allowMultipleMonthlyEntries ?? false,
    isActive: row.isActive,
    ...(usageCounts !== undefined ? { usageCounts } : {}),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toCostCenterDto(
  row: typeof costCenters.$inferSelect,
  usageCount?: number,
): CostCenterDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    contextId: row.contextId,
    name: row.name,
    code: row.code ?? null,
    description: row.description ?? null,
    monthlyBudgetLimitMinor: row.monthlyBudgetLimitMinor !== null
      ? Number(row.monthlyBudgetLimitMinor)
      : null,
    currencyCode: row.currencyCode.trim(),
    isActive: row.isActive,
    ...(usageCount !== undefined ? { usageCount } : {}),
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function assertDreClassificationCompatible(
  nature: string,
  dreClassification: DreClassification,
): void {
  const incomeAllowed: DreClassification[] = [
    "GROSS_REVENUE",
    "FINANCIAL_INCOME",
  ];
  const expenseAllowed: DreClassification[] = [
    "REVENUE_DEDUCTION",
    "OPERATIONAL_FIXED",
    "OPERATIONAL_VARIABLE",
    "FINANCIAL_EXPENSE",
  ];
  if (nature === "INCOME" && !incomeAllowed.includes(dreClassification)) {
    throw new DomainInvariantError(
      "Categorias de receita só podem ser classificadas como Receita Bruta ou Receita Financeira.",
    );
  }
  if (nature === "EXPENSE" && !expenseAllowed.includes(dreClassification)) {
    throw new DomainInvariantError(
      "Categorias de despesa não podem usar classificação de receita no DRE.",
    );
  }
}

export class OrganizationModuleService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly authz: AuthorizationService,
    private readonly audit: AuditService,
    private readonly currencyService: CurrencyService,
    private readonly clock: ClockPort = new SystemClock(),
    private readonly closedCycleGuard?: ClosedCycleGuard,
    private readonly revenueIndexationPort?: RevenueIndexationCascadePort,
  ) {}

  async listContexts(
    organizationId: string,
    userId: string,
    includeArchived = false,
  ): Promise<FinancialContextDto[]> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const access = await this.authz.listAuthorizedContextIds(
        tx,
        "context:read",
      );
      if (!access.isOwner && access.contextIds.length === 0) {
        return [];
      }

      const conditions = [
        eq(financialContexts.organizationId, tx.organizationId),
      ];
      if (!includeArchived) {
        conditions.push(eq(financialContexts.status, "ACTIVE"));
      }
      if (!access.isOwner) {
        conditions.push(inArray(financialContexts.id, access.contextIds));
      }

      const rows = await tx.db
        .select()
        .from(financialContexts)
        .where(and(...conditions))
        .orderBy(asc(financialContexts.name));

      return rows.map(toContextDto);
    });
  }

  async createContext(
    organizationId: string,
    userId: string,
    input: CreateFinancialContextRequest,
  ): Promise<FinancialContextDto> {
    const defaultCurrency =
      CurrencyRegistry.get(input.defaultCurrencyCode).code;

    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireOrgPermission(tx, "context:manage");

      const id = generateUuidV7();
      const inserted = await tx.db
        .insert(financialContexts)
        .values({
          id,
          organizationId: tx.organizationId,
          name: input.name,
          contextType: input.contextType,
          description: input.description ?? null,
          defaultCurrencyCode: defaultCurrency,
          timezone: input.timezone,
          status: "ACTIVE",
        })
        .returning();

      if (input.seedDefaultCategories) {
        await seedDefaultCategoriesInTx(tx, id);
      }

      await this.audit.log(tx, {
        contextId: id,
        action: "CONTEXT_CREATED",
        entityType: "financial_context",
        entityId: id,
        afterState: {
          name: input.name,
          contextType: input.contextType,
          defaultCurrencyCode: defaultCurrency,
        },
      });

      return toContextDto(inserted[0]);
    });
  }

  async updateContext(
    organizationId: string,
    userId: string,
    contextId: string,
    input: UpdateFinancialContextRequest,
  ): Promise<FinancialContextDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(
        tx,
        contextId,
        "context:manage",
      );

      const existing = await this.findContextOrThrow(tx, contextId);
      const nextCurrency = input.defaultCurrencyCode
        ? CurrencyRegistry.get(input.defaultCurrencyCode).code
        : existing.defaultCurrencyCode.trim();

      if (nextCurrency !== existing.defaultCurrencyCode.trim()) {
        const refs = await this.countContextOperationalRecordsInTx(
          tx,
          contextId,
        );
        if (refs.total > 0) {
          throw new DomainInvariantError(
            `Não é possível alterar a moeda padrão de "${existing.name}" porque o perfil já possui ${refs.total} registro(s) operacional(is) (${refs.summary}).`,
            "RESOURCE_HAS_MOVEMENTS",
          );
        }
      }

      const updated = await tx.db
        .update(financialContexts)
        .set({
          name: input.name ?? existing.name,
          contextType: input.contextType ?? existing.contextType,
          description: input.description !== undefined
            ? input.description
            : existing.description,
          defaultCurrencyCode: nextCurrency,
          timezone: input.timezone ?? existing.timezone,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(financialContexts.id, contextId),
            eq(financialContexts.organizationId, tx.organizationId),
          ),
        )
        .returning();

      await this.audit.log(tx, {
        contextId,
        action: "CONTEXT_UPDATED",
        entityType: "financial_context",
        entityId: contextId,
        beforeState: {
          name: existing.name,
          contextType: existing.contextType,
          defaultCurrencyCode: existing.defaultCurrencyCode.trim(),
        },
        afterState: {
          name: updated[0].name,
          contextType: updated[0].contextType,
          defaultCurrencyCode: updated[0].defaultCurrencyCode.trim(),
        },
      });

      return toContextDto(updated[0]);
    });
  }

  async archiveContext(
    organizationId: string,
    userId: string,
    contextId: string,
    archived: boolean,
  ): Promise<FinancialContextDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(
        tx,
        contextId,
        "context:manage",
      );
      const existing = await this.findContextOrThrow(tx, contextId);
      const nextStatus = archived ? "ARCHIVED" : "ACTIVE";

      const updated = await tx.db
        .update(financialContexts)
        .set({ status: nextStatus, updatedAt: new Date() })
        .where(
          and(
            eq(financialContexts.id, contextId),
            eq(financialContexts.organizationId, tx.organizationId),
          ),
        )
        .returning();

      await this.audit.log(tx, {
        contextId,
        action: archived ? "CONTEXT_ARCHIVED" : "CONTEXT_RESTORED",
        entityType: "financial_context",
        entityId: contextId,
        beforeState: { status: existing.status },
        afterState: { status: nextStatus },
      });

      return toContextDto(updated[0]);
    });
  }

  async deleteContext(
    organizationId: string,
    userId: string,
    contextId: string,
  ): Promise<DeleteFinancialContextResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(
        tx,
        contextId,
        "context:manage",
      );

      const ctxRows = await tx.db
        .select()
        .from(financialContexts)
        .where(
          and(
            eq(financialContexts.id, contextId),
            eq(financialContexts.organizationId, tx.organizationId),
          ),
        )
        .for("update");
      const existing = ctxRows[0];
      if (!existing) {
        await this.audit.recordSecurityEvent({
          organizationId: tx.organizationId,
          actorUserId: tx.userId,
          action: "ANOMALOUS_RESOURCE_ACCESS",
          entityType: "financial_context",
          entityId: contextId,
        });
        throw new ResourceNotFoundError("Contexto financeiro não encontrado.");
      }

      const otherContexts = await tx.db
        .select({ id: financialContexts.id })
        .from(financialContexts)
        .where(
          and(
            eq(financialContexts.organizationId, tx.organizationId),
            ne(financialContexts.id, contextId),
          ),
        );
      if (otherContexts.length === 0) {
        throw new DomainInvariantError(
          "Não é possível excluir o único perfil financeiro da organização.",
          "RESOURCE_HAS_LINKS",
        );
      }

      const refs = await this.countContextOperationalRecordsInTx(tx, contextId);
      if (refs.total > 0) {
        throw new DomainInvariantError(
          `Não é possível excluir o perfil "${existing.name}" porque ele possui ${refs.total} vínculo(s) ou movimentação(ões) (${refs.summary}). Arquive-o em vez de excluir.`,
          "RESOURCE_HAS_MOVEMENTS",
        );
      }

      await tx.db.execute(
        sql`SELECT set_config('app.deleting_context_id', ${contextId}, true)`,
      );

      await tx.db
        .delete(financialContexts)
        .where(
          and(
            eq(financialContexts.id, contextId),
            eq(financialContexts.organizationId, tx.organizationId),
          ),
        );

      await this.audit.log(tx, {
        contextId: null,
        action: "CONTEXT_DELETED",
        entityType: "financial_context",
        entityId: contextId,
        beforeState: {
          name: existing.name,
          contextType: existing.contextType,
          defaultCurrencyCode: existing.defaultCurrencyCode.trim(),
        },
      });

      return { deletedContextId: contextId };
    });
  }

  private async countContextOperationalRecordsInTx(
    tx: TenantTransaction,
    contextId: string,
  ): Promise<{ total: number; summary: string }> {
    const res = await tx.db.execute(sql`
      SELECT
        (SELECT COUNT(*)::int FROM financial_accounts WHERE organization_id = ${tx.organizationId} AND context_id = ${contextId}::uuid) AS accounts,
        (SELECT COUNT(*)::int FROM financial_entries WHERE organization_id = ${tx.organizationId} AND context_id = ${contextId}::uuid) AS entries,
        (SELECT COUNT(*)::int FROM ledger_movements WHERE organization_id = ${tx.organizationId} AND context_id = ${contextId}::uuid) AS movements,
        (SELECT COUNT(*)::int FROM transfers WHERE organization_id = ${tx.organizationId} AND (source_context_id = ${contextId}::uuid OR target_context_id = ${contextId}::uuid)) AS transfers,
        (SELECT COUNT(*)::int FROM credit_cards WHERE organization_id = ${tx.organizationId} AND context_id = ${contextId}::uuid) AS cards,
        (SELECT COUNT(*)::int FROM financial_reserves WHERE organization_id = ${tx.organizationId} AND context_id = ${contextId}::uuid) AS reserves,
        (SELECT COUNT(*)::int FROM recurrence_rules WHERE organization_id = ${tx.organizationId} AND context_id = ${contextId}::uuid) AS recurrences,
        (SELECT COUNT(*)::int FROM financial_commitments WHERE organization_id = ${tx.organizationId} AND context_id = ${contextId}::uuid) AS commitments,
        (SELECT COUNT(*)::int FROM annual_cycles WHERE organization_id = ${tx.organizationId} AND context_id = ${contextId}::uuid) AS cycles,
        (SELECT COUNT(*)::int FROM cost_centers WHERE organization_id = ${tx.organizationId} AND context_id = ${contextId}::uuid) AS cost_centers
    `);
    const r = (res as unknown as Array<Record<string, number>>)[0] ?? {};
    const total = Number(r.accounts ?? 0) +
      Number(r.entries ?? 0) +
      Number(r.movements ?? 0) +
      Number(r.transfers ?? 0) +
      Number(r.cards ?? 0) +
      Number(r.reserves ?? 0) +
      Number(r.recurrences ?? 0) +
      Number(r.commitments ?? 0) +
      Number(r.cycles ?? 0) +
      Number(r.cost_centers ?? 0);
    const parts: string[] = [];
    if (Number(r.accounts ?? 0) > 0) parts.push(`${r.accounts} conta(s)`);
    if (Number(r.entries ?? 0) > 0) parts.push(`${r.entries} lançamento(s)`);
    if (Number(r.movements ?? 0) > 0) {
      parts.push(`${r.movements} movimentação(ões)`);
    }
    if (Number(r.cards ?? 0) > 0) parts.push(`${r.cards} cartão(ões)`);
    if (Number(r.reserves ?? 0) > 0) parts.push(`${r.reserves} reserva(s)`);
    if (Number(r.recurrences ?? 0) + Number(r.commitments ?? 0) > 0) {
      parts.push(
        `${
          Number(r.recurrences ?? 0) + Number(r.commitments ?? 0)
        } planejamento(s)`,
      );
    }
    if (Number(r.cycles ?? 0) > 0) parts.push(`${r.cycles} ciclo(s) anual(is)`);
    if (Number(r.cost_centers ?? 0) > 0) {
      parts.push(`${r.cost_centers} centro(s) de custo`);
    }
    return { total, summary: parts.join(", ") };
  }

  /**
   * @deprecated Substituído por `ReportingService.getConsolidated` (`GET /api/v1/reporting/consolidated`).
   * Mantido apenas para compatibilidade transitória, sem queries N+1, contemplando cartões
   * e sem fallback cambial silencioso 1:1 (PD-04, PD-05, RF-078).
   */
  async getConsolidatedSummary(
    organizationId: string,
    userId: string,
    query: ConsolidatedContextsSummaryQuery,
  ): Promise<ConsolidatedContextsSummaryDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const access = await this.authz.listAuthorizedContextIds(
        tx,
        "context:read",
      );

      const orgRow = await tx.db
        .select({
          baseCurrencyCode: organizations.baseCurrencyCode,
          defaultTimezone: organizations.defaultTimezone,
        })
        .from(organizations)
        .where(eq(organizations.id, tx.organizationId))
        .limit(1);

      const orgTz = orgRow[0]?.defaultTimezone ?? "America/Sao_Paulo";
      const asOfDate = query.asOfDate ?? this.clock.today(orgTz).toString();
      const targetCurrency = CurrencyRegistry.get(
        query.targetCurrency ?? orgRow[0]?.baseCurrencyCode?.trim() ?? "BRL",
      ).code;

      const requestedIds = query.contextIds
        ? query.contextIds.split(",").map((s) => s.trim()).filter(Boolean)
        : null;

      let ctxRows = await tx.db
        .select()
        .from(financialContexts)
        .where(
          and(
            eq(financialContexts.organizationId, tx.organizationId),
            eq(financialContexts.status, "ACTIVE"),
          ),
        )
        .orderBy(asc(financialContexts.name));

      if (!access.isOwner) {
        const allowedSet = new Set(access.contextIds);
        ctxRows = ctxRows.filter((c) => allowedSet.has(c.id));
      }
      if (requestedIds && requestedIds.length > 0) {
        const reqSet = new Set(requestedIds);
        ctxRows = ctxRows.filter((c) => reqSet.has(c.id));
      }

      if (ctxRows.length === 0) {
        return {
          targetCurrencyCode: targetCurrency,
          asOfDate,
          consolidatedBankBalanceMinor: 0,
          consolidatedIncomeMinor: 0,
          consolidatedExpenseMinor: 0,
          eliminatedIntercontextTransfersMinor: 0,
          contexts: [],
          missingExchangeRates: [],
          warnings: [],
        };
      }

      const ctxIds = ctxRows.map((c) => c.id);
      const fxTarget = new FxBatchResolver(
        tx,
        this.currencyService,
        targetCurrency,
        "CONSTANT_AS_OF",
        asOfDate,
      );
      const ctxResolvers = new Map<string, FxBatchResolver>();

      // Batch queries across all authorized contexts (zero N+1)
      const [
        allAccounts,
        accountNetMovRows,
        allSettledEntries,
        allPaidCardItems,
        allTransfers,
      ] = await Promise.all([
        tx.db
          .select()
          .from(financialAccounts)
          .where(
            and(
              eq(financialAccounts.organizationId, tx.organizationId),
              inArray(financialAccounts.contextId, ctxIds),
              eq(financialAccounts.status, "ACTIVE"),
            ),
          ),
        tx.db
          .select({
            accountId: ledgerMovements.accountId,
            netMinor: sql<
              string
            >`COALESCE(SUM(CASE WHEN ${ledgerMovements.direction} = 'IN' THEN ${ledgerMovements.amountMinor} ELSE -${ledgerMovements.amountMinor} END), 0)::text`,
          })
          .from(ledgerMovements)
          .where(
            and(
              eq(ledgerMovements.organizationId, tx.organizationId),
              inArray(ledgerMovements.contextId, ctxIds),
              lte(ledgerMovements.movementDate, asOfDate),
            ),
          )
          .groupBy(ledgerMovements.accountId),
        tx.db
          .select({
            contextId: financialEntries.contextId,
            entryKind: financialEntries.entryKind,
            description: financialEntries.description,
            currencyCode: financialEntries.currencyCode,
            settledAmountMinor: financialEntries.settledAmountMinor,
          })
          .from(financialEntries)
          .where(
            and(
              eq(financialEntries.organizationId, tx.organizationId),
              inArray(financialEntries.contextId, ctxIds),
              eq(financialEntries.dreEligible, true),
              notInArray(financialEntries.status, ["CANCELLED", "IGNORED"]),
              lte(financialEntries.competenceDate, asOfDate),
              gt(financialEntries.settledAmountMinor, 0n),
            ),
          ),
        tx.db
          .select({
            contextId: creditCardInvoiceItems.contextId,
            description: creditCardInvoiceItems.description,
            amountMinor: creditCardInvoiceItems.amountMinor,
            currencyCode: creditCardInvoiceItems.currencyCode,
          })
          .from(creditCardInvoiceItems)
          .innerJoin(
            creditCardInvoices,
            eq(creditCardInvoices.id, creditCardInvoiceItems.invoiceId),
          )
          .where(
            and(
              eq(creditCardInvoiceItems.organizationId, tx.organizationId),
              inArray(creditCardInvoiceItems.contextId, ctxIds),
              eq(creditCardInvoiceItems.dreEligible, true),
              eq(creditCardInvoiceItems.status, "ACTIVE"),
              eq(creditCardInvoices.status, "PAID"),
              lte(creditCardInvoices.dueDate, asOfDate),
            ),
          ),
        tx.db
          .select()
          .from(transfers)
          .where(
            and(
              eq(transfers.organizationId, tx.organizationId),
              eq(transfers.status, "COMPLETED"),
              eq(transfers.isIntercontext, true),
              lte(transfers.transferDate, asOfDate),
            ),
          ),
      ]);

      const netByAccount = new Map<string, bigint>(
        accountNetMovRows.map((r) => [r.accountId, BigInt(r.netMinor)]),
      );

      let consolidatedBank = 0n;
      let consolidatedIncome = 0n;
      let consolidatedExpense = 0n;
      const breakdowns: ContextBalanceBreakdownDto[] = [];

      const getCtxResolver = (defaultCurrency: string): FxBatchResolver => {
        let res = ctxResolvers.get(defaultCurrency);
        if (!res) {
          res = new FxBatchResolver(
            tx,
            this.currencyService,
            defaultCurrency,
            "CONSTANT_AS_OF",
            asOfDate,
          );
          ctxResolvers.set(defaultCurrency, res);
        }
        return res;
      };

      for (const ctx of ctxRows) {
        const defaultCurrency = ctx.defaultCurrencyCode.trim();
        const fxDefault = getCtxResolver(defaultCurrency);

        let ctxBankInTarget = 0n;
        let ctxBankInDefault = 0n;
        for (const acc of allAccounts) {
          if (acc.contextId !== ctx.id) continue;
          const bal = acc.initialBalanceMinor +
            (netByAccount.get(acc.id) ?? 0n);
          const accCurr = acc.currencyCode.trim();
          ctxBankInTarget += await fxTarget.convertMinor(
            bal,
            accCurr,
            asOfDate,
            {
              scope: "ACCOUNT",
              contextId: ctx.id,
              contextName: ctx.name,
              description: acc.name,
            },
          );
          ctxBankInDefault += await fxDefault.convertMinor(
            bal,
            accCurr,
            asOfDate,
          );
        }

        let ctxIncomeInDefault = 0n;
        let ctxExpenseInDefault = 0n;
        let ctxIncomeInTarget = 0n;
        let ctxExpenseInTarget = 0n;

        for (const e of allSettledEntries) {
          if (e.contextId !== ctx.id) continue;
          const curr = e.currencyCode.trim();
          const inTarget = await fxTarget.convertMinor(
            e.settledAmountMinor,
            curr,
            asOfDate,
            {
              scope: "DRE_LINE",
              contextId: ctx.id,
              contextName: ctx.name,
              description: e.description,
            },
          );
          const inDefault = await fxDefault.convertMinor(
            e.settledAmountMinor,
            curr,
            asOfDate,
          );

          if (e.entryKind === "INCOME") {
            ctxIncomeInTarget += inTarget;
            ctxIncomeInDefault += inDefault;
          } else {
            ctxExpenseInTarget += inTarget;
            ctxExpenseInDefault += inDefault;
          }
        }

        for (const ci of allPaidCardItems) {
          if (ci.contextId !== ctx.id) continue;
          const curr = ci.currencyCode.trim();
          const inTarget = await fxTarget.convertMinor(
            ci.amountMinor,
            curr,
            asOfDate,
            {
              scope: "CREDIT_CARD",
              contextId: ctx.id,
              contextName: ctx.name,
              description: ci.description,
            },
          );
          const inDefault = await fxDefault.convertMinor(
            ci.amountMinor,
            curr,
            asOfDate,
          );
          ctxExpenseInTarget += inTarget;
          ctxExpenseInDefault += inDefault;
        }

        consolidatedBank += ctxBankInTarget;
        consolidatedIncome += ctxIncomeInTarget;
        consolidatedExpense += ctxExpenseInTarget;

        breakdowns.push({
          contextId: ctx.id,
          contextName: ctx.name,
          contextType: ctx.contextType as FinancialContextDto["contextType"],
          originalCurrencyCode: defaultCurrency,
          bankBalanceMinor: Number(ctxBankInDefault),
          convertedBankBalanceMinor: Number(ctxBankInTarget),
          totalIncomeMinor: Number(ctxIncomeInDefault),
          totalExpenseMinor: Number(ctxExpenseInDefault),
          convertedTotalIncomeMinor: Number(ctxIncomeInTarget),
          convertedTotalExpenseMinor: Number(ctxExpenseInTarget),
        });
      }

      const selectedContextIds = new Set(ctxIds);
      let eliminated = 0n;
      for (const tr of allTransfers) {
        if (
          selectedContextIds.has(tr.sourceContextId) &&
          selectedContextIds.has(tr.targetContextId)
        ) {
          eliminated += await fxTarget.convertMinor(
            tr.sourceAmountMinor,
            tr.sourceCurrencyCode.trim(),
            asOfDate,
            {
              scope: "CASH_FLOW",
              contextId: tr.sourceContextId,
              description: tr.description,
            },
          );
        }
      }

      return {
        targetCurrencyCode: targetCurrency,
        asOfDate,
        consolidatedBankBalanceMinor: Number(consolidatedBank),
        consolidatedIncomeMinor: Number(consolidatedIncome),
        consolidatedExpenseMinor: Number(consolidatedExpense),
        eliminatedIntercontextTransfersMinor: Number(eliminated),
        contexts: breakdowns,
        missingExchangeRates: fxTarget.getMissingExchangeRates(),
        warnings: fxTarget.getWarnings(),
      };
    });
  }

  // Categories (Etapa 9 — TASK-008)
  async listCategories(
    organizationId: string,
    userId: string,
    contextId: string,
    options?: Partial<ListCategoriesQuery>,
  ): Promise<CategoryDto[]> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(tx, contextId, "category:read");
      await this.findContextOrThrow(tx, contextId);

      const conditions = [
        eq(categories.organizationId, tx.organizationId),
        eq(categories.contextId, contextId),
      ];
      if (options?.nature) {
        conditions.push(eq(categories.nature, options.nature));
      }

      const allRows = await tx.db
        .select()
        .from(categories)
        .where(and(...conditions))
        .orderBy(
          asc(categories.nature),
          asc(categories.sortOrder),
          sql`lower(${categories.name}) ASC`,
        );

      const includeUsageCounts = options?.includeUsageCounts !== false;
      const usageMap = includeUsageCounts
        ? await computeCategoryUsageCountsInTx(tx, contextId, allRows)
        : undefined;

      const includeInactive = options?.includeInactive === true;
      const searchNorm = options?.search?.trim().toLowerCase() ?? "";
      const dreFilter = options?.dreClassification;

      // Resolve effective DRE classification for each row
      const rowById = new Map(allRows.map((r) => [r.id, r]));
      const effectiveDreById = new Map<string, DreClassification>();
      for (const r of allRows) {
        const parent = r.parentId ? rowById.get(r.parentId) : undefined;
        const dre = (r.dreClassification as DreClassification | null) ??
          (parent?.dreClassification as DreClassification | null) ??
          resolveSmartDreClassification({
            nature: r.nature as "INCOME" | "EXPENSE",
            name: r.name,
            systemCode: r.systemCode,
          });
        effectiveDreById.set(r.id, dre);
      }

      // First pass: apply active, search, and DRE filters to find directly matching rows
      const matchingIds = new Set<string>();
      const parentIdsToKeep = new Set<string>();

      for (const r of allRows) {
        if (!includeInactive && !r.isActive) continue;
        if (searchNorm && !r.name.toLowerCase().includes(searchNorm)) continue;
        if (dreFilter && effectiveDreById.get(r.id) !== dreFilter) continue;

        matchingIds.add(r.id);
        if (r.parentId) {
          parentIdsToKeep.add(r.parentId);
        }
      }

      const filteredRows = allRows.filter((r) => {
        if (matchingIds.has(r.id)) return true;
        if (parentIdsToKeep.has(r.id)) {
          return includeInactive || r.isActive;
        }
        return false;
      });

      return filteredRows.map((row) =>
        toCategoryDto(
          row,
          usageMap
            ? (usageMap.get(row.id) ?? emptyUsageBreakdown())
            : undefined,
        )
      );
    });
  }

  async createCategory(
    organizationId: string,
    userId: string,
    contextId: string,
    input: CreateCategoryRequest,
  ): Promise<CategoryDto> {
    const trimmedName = input.name.trim();
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(
        tx,
        contextId,
        "category:manage",
      );
      const ctx = await this.findContextOrThrow(tx, contextId);
      if (ctx.status !== "ACTIVE") {
        throw new DomainInvariantError(
          "Contextos arquivados não permitem criar categorias.",
          "CONTEXT_ARCHIVED",
        );
      }

      if (!input.parentId && input.allowMultipleMonthlyEntries === true) {
        throw new DomainInvariantError(
          "A opção de múltiplos lançamentos mensais aplica-se apenas a subcategorias. Categorias raiz (Geral) já aceitam múltiplos lançamentos.",
          "VALIDATION_ERROR",
        );
      }

      let parent: typeof categories.$inferSelect | undefined;
      if (input.parentId) {
        const parentRows = await tx.db
          .select()
          .from(categories)
          .where(
            and(
              eq(categories.id, input.parentId),
              eq(categories.organizationId, tx.organizationId),
              eq(categories.contextId, contextId),
            ),
          )
          .limit(1);

        parent = parentRows[0];
        if (!parent) {
          await this.audit.recordSecurityEvent({
            organizationId: tx.organizationId,
            actorUserId: tx.userId,
            action: "ANOMALOUS_RESOURCE_ACCESS",
            entityType: "category",
            entityId: input.parentId,
          });
          throw new ResourceNotFoundError(
            "Categoria pai não encontrada neste contexto.",
          );
        }
        if (parent.parentId !== null) {
          throw new DomainInvariantError(
            "O sistema organiza categorias em no máximo 2 níveis (Categoria Pai e Subcategoria). Selecione uma categoria principal.",
            "CATEGORY_MAX_DEPTH_EXCEEDED",
          );
        }
        if (!parent.isActive) {
          throw new DomainInvariantError(
            `A categoria pai "${parent.name}" está inativa/arquivada. Reative-a antes de adicionar novas subcategorias.`,
            "CATEGORY_INACTIVE_PARENT",
          );
        }
        if (parent.nature !== input.nature) {
          throw new DomainInvariantError(
            "A subcategoria deve possuir a mesma natureza (Receita ou Despesa) da categoria pai.",
            "CATEGORY_NATURE_MISMATCH",
          );
        }
      }

      await this.assertCategoryNameUniqueInTx(tx, {
        contextId,
        parentId: input.parentId ?? null,
        nature: input.nature,
        name: trimmedName,
      });

      const dreClassification = parent
        ? (input.dreClassification ??
          (parent.dreClassification as DreClassification | null) ??
          resolveSmartDreClassification({
            nature: parent.nature as "INCOME" | "EXPENSE",
            name: parent.name,
            systemCode: parent.systemCode,
          }))
        : resolveSmartDreClassification({
          nature: input.nature,
          name: trimmedName,
          explicit: input.dreClassification ?? null,
        });
      assertDreClassificationCompatible(input.nature, dreClassification);

      const id = generateUuidV7();
      const colorToken = parent ? null : (input.colorToken ?? null);
      const iconName = input.iconName ?? null;
      const sortOrder = input.sortOrder ?? 0;
      const allowMultipleMonthlyEntries = parent
        ? Boolean(input.allowMultipleMonthlyEntries)
        : false;

      try {
        const inserted = await tx.db
          .insert(categories)
          .values({
            id,
            organizationId: tx.organizationId,
            contextId,
            parentId: input.parentId ?? null,
            name: trimmedName,
            nature: input.nature,
            dreClassification,
            colorToken,
            iconName,
            sortOrder,
            systemCode: null,
            allowMultipleMonthlyEntries,
            isActive: true,
          })
          .returning();

        await this.audit.log(tx, {
          contextId,
          action: "CATEGORY_CREATED",
          entityType: "category",
          entityId: id,
          afterState: {
            name: trimmedName,
            nature: input.nature,
            dreClassification,
            parentId: input.parentId ?? null,
            colorToken,
            iconName,
            sortOrder,
            allowMultipleMonthlyEntries,
          },
        });

        return toCategoryDto(inserted[0], emptyUsageBreakdown());
      } catch (err) {
        if (err instanceof Error && err.message.includes("cat_")) {
          throw new DuplicateResourceError(
            "Já existe uma categoria com esse nome neste nível.",
          );
        }
        throw err;
      }
    });
  }

  async updateCategory(
    organizationId: string,
    userId: string,
    contextId: string,
    categoryId: string,
    input: UpdateCategoryRequest,
  ): Promise<CategoryDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(
        tx,
        contextId,
        "category:manage",
      );
      const ctx = await this.findContextOrThrow(tx, contextId);
      if (ctx.status !== "ACTIVE") {
        throw new DomainInvariantError(
          "Contextos arquivados não permitem editar categorias.",
          "CONTEXT_ARCHIVED",
        );
      }

      const existing = await this.lockCategoryInContextOrThrow(
        tx,
        contextId,
        categoryId,
      );

      if (existing.systemCode !== null) {
        if (input.isActive === false) {
          throw new DomainInvariantError(
            `A categoria padrão do sistema "${existing.name}" não pode ser desativada.`,
            "SYSTEM_CATEGORY_IMMUTABLE",
          );
        }
        if (input.nature !== undefined && input.nature !== existing.nature) {
          throw new DomainInvariantError(
            `A natureza da categoria padrão do sistema "${existing.name}" é protegida.`,
            "SYSTEM_CATEGORY_IMMUTABLE",
          );
        }
        if (
          input.dreClassification !== undefined &&
          input.dreClassification !== existing.dreClassification
        ) {
          throw new DomainInvariantError(
            `A classificação no DRE da categoria padrão do sistema "${existing.name}" é protegida.`,
            "SYSTEM_CATEGORY_IMMUTABLE",
          );
        }
      }

      const nextNature = (input.nature ?? existing.nature) as
        | "INCOME"
        | "EXPENSE";
      if (nextNature !== existing.nature) {
        if (existing.parentId !== null) {
          throw new DomainInvariantError(
            "Subcategorias devem manter a mesma natureza da categoria principal.",
            "CATEGORY_NATURE_MISMATCH",
          );
        }
        const usageMap = await computeCategoryUsageCountsInTx(tx, contextId);
        const usage = usageMap.get(existing.id) ?? emptyUsageBreakdown();
        if (usage.childrenCount > 0 || usage.totalLinksCount > 0) {
          throw new DomainInvariantError(
            `Não é possível alterar a natureza da categoria "${existing.name}" porque ela possui ${usage.childrenCount} subcategoria(s) e ${usage.totalLinksCount} vínculo(s).`,
            "CATEGORY_HAS_LINKS",
          );
        }
      }

      const nextName = input.name !== undefined
        ? input.name.trim()
        : existing.name;
      if (nextName !== existing.name || nextNature !== existing.nature) {
        await this.assertCategoryNameUniqueInTx(tx, {
          contextId,
          parentId: existing.parentId,
          nature: nextNature,
          name: nextName,
          excludeCategoryId: existing.id,
        });
      }

      const oldEffectiveDre =
        (existing.dreClassification as DreClassification | null) ??
          resolveSmartDreClassification({
            nature: existing.nature as "INCOME" | "EXPENSE",
            name: existing.name,
            systemCode: existing.systemCode,
          });

      let nextDreClass: DreClassification;
      if (input.dreClassification !== undefined) {
        nextDreClass = input.dreClassification === null
          ? resolveSmartDreClassification({
            nature: nextNature,
            name: nextName,
            systemCode: existing.systemCode,
          })
          : input.dreClassification;
      } else if (nextNature !== existing.nature) {
        nextDreClass = resolveSmartDreClassification({
          nature: nextNature,
          name: nextName,
          systemCode: existing.systemCode,
        });
      } else {
        nextDreClass = oldEffectiveDre;
      }
      assertDreClassificationCompatible(nextNature, nextDreClass);

      const now = this.clock.now();
      const cascadedChildIds: string[] = [];
      let reactivatedParentId: string | null = null;

      // Coordinated cascade deactivation (children MUST be deactivated BEFORE parent for SQL trigger)
      if (
        input.isActive === false &&
        existing.isActive === true &&
        existing.parentId === null
      ) {
        const activeChildren = await tx.db
          .select()
          .from(categories)
          .where(
            and(
              eq(categories.organizationId, tx.organizationId),
              eq(categories.contextId, contextId),
              eq(categories.parentId, existing.id),
              eq(categories.isActive, true),
            ),
          )
          .for("update");

        if (activeChildren.length > 0) {
          if (!input.cascadeInactive) {
            throw new DomainInvariantError(
              `A categoria "${existing.name}" possui ${activeChildren.length} subcategoria(s) ativa(s). Confirme a inativação em cascata para inativar todas em conjunto.`,
              "CATEGORY_INACTIVE_PARENT",
            );
          }

          await tx.db
            .update(categories)
            .set({ isActive: false, updatedAt: now })
            .where(
              and(
                eq(categories.organizationId, tx.organizationId),
                eq(categories.contextId, contextId),
                eq(categories.parentId, existing.id),
                eq(categories.isActive, true),
              ),
            );
          for (const ch of activeChildren) {
            cascadedChildIds.push(ch.id);
          }
        }
      }

      // Coordinated reactivation of child whose parent is inactive (parent MUST be activated BEFORE child)
      if (
        input.isActive === true &&
        existing.isActive === false &&
        existing.parentId !== null
      ) {
        const parent = await this.lockCategoryInContextOrThrow(
          tx,
          contextId,
          existing.parentId,
        );
        if (!parent.isActive) {
          if (!input.reactivateParent) {
            throw new DomainInvariantError(
              `A categoria pai "${parent.name}" está inativa. Reative a categoria pai em conjunto ou ative-a primeiro.`,
              "CATEGORY_INACTIVE_PARENT",
            );
          }
          await tx.db
            .update(categories)
            .set({ isActive: true, updatedAt: now })
            .where(
              and(
                eq(categories.id, parent.id),
                eq(categories.organizationId, tx.organizationId),
                eq(categories.contextId, contextId),
              ),
            );
          reactivatedParentId = parent.id;
        }
      }

      const nextColorToken = existing.parentId !== null
        ? null
        : (input.colorToken !== undefined
          ? input.colorToken
          : existing.colorToken);
      const nextIconName = input.iconName !== undefined
        ? input.iconName
        : existing.iconName;
      const nextSortOrder = input.sortOrder !== undefined
        ? input.sortOrder
        : existing.sortOrder;

      if (
        existing.parentId === null &&
        input.allowMultipleMonthlyEntries === true
      ) {
        throw new DomainInvariantError(
          "A opção de múltiplos lançamentos mensais aplica-se apenas a subcategorias. Categorias raiz (Geral) já aceitam múltiplos lançamentos.",
          "VALIDATION_ERROR",
        );
      }

      const nextAllowMultiple = existing.parentId !== null
        ? (input.allowMultipleMonthlyEntries !== undefined
          ? input.allowMultipleMonthlyEntries
          : existing.allowMultipleMonthlyEntries)
        : false;

      // PD-01 = A: When reverting from multiple -> unique, preserve 100% of historical entries
      // (never block because of past/current months with 2+ entries). Only validate incompatible
      // active recurrence rules (sub-monthly or overlapping active rules).
      if (
        existing.parentId !== null &&
        existing.allowMultipleMonthlyEntries === true &&
        nextAllowMultiple === false
      ) {
        const activeSubRules = await tx.db
          .select()
          .from(recurrenceRules)
          .where(
            and(
              eq(recurrenceRules.organizationId, tx.organizationId),
              eq(recurrenceRules.contextId, contextId),
              eq(recurrenceRules.subcategoryId, existing.id),
              eq(recurrenceRules.status, "ACTIVE"),
            ),
          );
        this.assertActiveRulesValidForSubcategory(
          activeSubRules,
          [],
          `Não é possível restringir "${existing.name}" para 1 lançamento por mês`,
        );
      }

      const [updated] = await tx.db
        .update(categories)
        .set({
          name: nextName,
          nature: nextNature,
          dreClassification: nextDreClass,
          colorToken: nextColorToken,
          iconName: nextIconName,
          sortOrder: nextSortOrder,
          allowMultipleMonthlyEntries: nextAllowMultiple,
          isActive: input.isActive ?? existing.isActive,
          updatedAt: now,
        })
        .where(
          and(
            eq(categories.id, categoryId),
            eq(categories.organizationId, tx.organizationId),
            eq(categories.contextId, contextId),
          ),
        )
        .returning();

      if (nextName !== existing.name) {
        await this.syncAutoDerivedEntryDescriptionsInTx(tx, contextId, [
          existing.id,
        ]);
      }

      // Propagate DRE change to children that still matched the parent's previous DRE classification
      if (
        existing.parentId === null &&
        nextDreClass !== oldEffectiveDre &&
        input.propagateDreToChildren !== false
      ) {
        await tx.db
          .update(categories)
          .set({ dreClassification: nextDreClass, updatedAt: now })
          .where(
            and(
              eq(categories.organizationId, tx.organizationId),
              eq(categories.contextId, contextId),
              eq(categories.parentId, existing.id),
              sql`(${categories.dreClassification} IS NULL OR ${categories.dreClassification} = ${oldEffectiveDre})`,
            ),
          );
      }

      await this.audit.log(tx, {
        contextId,
        action: "CATEGORY_UPDATED",
        entityType: "category",
        entityId: categoryId,
        beforeState: {
          name: existing.name,
          dreClassification: existing.dreClassification,
          colorToken: existing.colorToken,
          iconName: existing.iconName,
          sortOrder: existing.sortOrder,
          allowMultipleMonthlyEntries: existing.allowMultipleMonthlyEntries,
          isActive: existing.isActive,
        },
        afterState: {
          name: updated.name,
          dreClassification: updated.dreClassification,
          colorToken: updated.colorToken,
          iconName: updated.iconName,
          sortOrder: updated.sortOrder,
          allowMultipleMonthlyEntries: updated.allowMultipleMonthlyEntries,
          isActive: updated.isActive,
        },
        metadata: {
          ...(cascadedChildIds.length > 0 ? { cascadedChildIds } : {}),
          ...(reactivatedParentId ? { reactivatedParentId } : {}),
        },
      });

      const usageMap = await computeCategoryUsageCountsInTx(tx, contextId);
      return toCategoryDto(
        updated,
        usageMap.get(updated.id) ?? emptyUsageBreakdown(),
      );
    });
  }

  async reorderCategories(
    organizationId: string,
    userId: string,
    contextId: string,
    input: ReorderCategoriesRequest,
  ): Promise<ReorderCategoriesResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(
        tx,
        contextId,
        "category:manage",
      );
      const ctx = await this.findContextOrThrow(tx, contextId);
      if (ctx.status !== "ACTIVE") {
        throw new DomainInvariantError(
          "Contextos arquivados não permitem reordenar categorias.",
          "CONTEXT_ARCHIVED",
        );
      }

      const requestedIds = [...new Set(input.items.map((i) => i.categoryId))];
      const existingRows = await tx.db
        .select({ id: categories.id })
        .from(categories)
        .where(
          and(
            eq(categories.organizationId, tx.organizationId),
            eq(categories.contextId, contextId),
            inArray(categories.id, requestedIds),
          ),
        )
        .orderBy(categories.id)
        .for("update");

      const foundIds = new Set(existingRows.map((r) => r.id));
      for (const id of requestedIds) {
        if (!foundIds.has(id)) {
          await this.audit.recordSecurityEvent({
            organizationId: tx.organizationId,
            actorUserId: tx.userId,
            action: "ANOMALOUS_RESOURCE_ACCESS",
            entityType: "category",
            entityId: id,
          });
          throw new ResourceNotFoundError(
            "Uma ou mais categorias informadas não pertencem a este contexto.",
          );
        }
      }

      const now = this.clock.now();
      for (const item of input.items) {
        await tx.db
          .update(categories)
          .set({ sortOrder: item.sortOrder, updatedAt: now })
          .where(
            and(
              eq(categories.id, item.categoryId),
              eq(categories.organizationId, tx.organizationId),
              eq(categories.contextId, contextId),
            ),
          );
      }

      await this.audit.log(tx, {
        contextId,
        action: "CATEGORIES_REORDERED",
        entityType: "financial_context",
        entityId: contextId,
        afterState: { items: input.items },
      });

      return { updatedCount: input.items.length };
    });
  }

  async reparentCategory(
    organizationId: string,
    userId: string,
    contextId: string,
    categoryId: string,
    targetParentId: string | null,
  ): Promise<ReparentCategoryResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(
        tx,
        contextId,
        "category:manage",
      );
      const ctx = await this.findContextOrThrow(tx, contextId);
      if (ctx.status !== "ACTIVE") {
        throw new DomainInvariantError(
          "Contextos arquivados não permitem reorganizar categorias.",
          "CONTEXT_ARCHIVED",
        );
      }

      // Deterministic lock ordering when targetParentId !== null
      let existing: typeof categories.$inferSelect;
      let targetParent: typeof categories.$inferSelect | undefined;

      if (targetParentId === null) {
        existing = await this.lockCategoryInContextOrThrow(
          tx,
          contextId,
          categoryId,
        );
      } else {
        if (targetParentId === categoryId) {
          throw new DomainInvariantError(
            "Uma categoria não pode ser subcategoria de si mesma.",
            "CATEGORY_MAX_DEPTH_EXCEEDED",
          );
        }
        const idsToLock = [categoryId, targetParentId].sort();
        const first = await this.lockCategoryInContextOrThrow(
          tx,
          contextId,
          idsToLock[0],
        );
        const second = await this.lockCategoryInContextOrThrow(
          tx,
          contextId,
          idsToLock[1],
        );
        existing = first.id === categoryId ? first : second;
        targetParent = first.id === targetParentId ? first : second;
      }

      if (existing.systemCode !== null) {
        throw new DomainInvariantError(
          `A categoria padrão do sistema "${existing.name}" não pode ter sua hierarquia alterada.`,
          "SYSTEM_CATEGORY_IMMUTABLE",
        );
      }

      const oldParentId = existing.parentId;
      if (oldParentId === targetParentId) {
        const usageMap = await computeCategoryUsageCountsInTx(tx, contextId);
        return {
          category: toCategoryDto(
            existing,
            usageMap.get(existing.id) ?? emptyUsageBreakdown(),
          ),
          migratedCounts: emptyMutationCounts(),
          closedCycleLinksUpdatedCount: 0,
        };
      }

      if (targetParent) {
        if (targetParent.parentId !== null) {
          throw new DomainInvariantError(
            "O sistema organiza categorias em no máximo 2 níveis (Categoria Pai e Subcategoria). Não é possível mover abaixo de outra subcategoria.",
            "CATEGORY_MAX_DEPTH_EXCEEDED",
          );
        }
        if (targetParent.nature !== existing.nature) {
          throw new DomainInvariantError(
            "Só é possível mover ou rebaixar para uma categoria pai da mesma natureza (Receita com Receita ou Despesa com Despesa).",
            "CATEGORY_NATURE_MISMATCH",
          );
        }
        if (!targetParent.isActive) {
          throw new DomainInvariantError(
            `A categoria pai de destino "${targetParent.name}" está inativa. Reative-a antes de mover subcategorias para ela.`,
            "CATEGORY_INACTIVE_PARENT",
          );
        }
        if (oldParentId === null) {
          const childRows = await tx.db
            .select({ id: categories.id })
            .from(categories)
            .where(
              and(
                eq(categories.organizationId, tx.organizationId),
                eq(categories.contextId, contextId),
                eq(categories.parentId, existing.id),
              ),
            )
            .for("update");
          if (childRows.length > 0) {
            throw new DomainInvariantError(
              `A categoria "${existing.name}" possui ${childRows.length} subcategoria(s) filha(s) e não pode ser rebaixada. O sistema permite no máximo 2 níveis.`,
              "CATEGORY_MAX_DEPTH_EXCEEDED",
            );
          }
        }
      }

      await this.assertCategoryNameUniqueInTx(tx, {
        contextId,
        parentId: targetParentId,
        nature: existing.nature,
        name: existing.name,
        excludeCategoryId: existing.id,
      });

      if (oldParentId === null && targetParentId !== null) {
        const dupMonthRes = await tx.db.execute(sql`
          SELECT to_char(competence_date, 'YYYY-MM') AS ym
          FROM financial_entries
          WHERE organization_id = ${tx.organizationId}
            AND context_id = ${contextId}::uuid
            AND category_id = ${existing.id}::uuid
            AND subcategory_id IS NULL
            AND status NOT IN ('CANCELLED', 'IGNORED')
          GROUP BY entry_kind, to_char(competence_date, 'YYYY-MM')
          HAVING COUNT(*) > 1
          LIMIT 1
        `);
        const firstDup = (
          dupMonthRes as unknown as Array<{ ym: string }>
        )[0];
        if (firstDup) {
          const mm = firstDup.ym.slice(5, 7);
          const yyyy = firstDup.ym.slice(0, 4);
          throw new DomainInvariantError(
            `Não é possível rebaixar "${existing.name}" para subcategoria porque ela possui múltiplos lançamentos ativos em ${mm}/${yyyy}. Subcategorias aceitam no máximo 1 lançamento ativo por mês.`,
            "SUBCATEGORY_MONTHLY_ENTRY_EXISTS",
          );
        }

        const rootActiveRules = await tx.db
          .select()
          .from(recurrenceRules)
          .where(
            and(
              eq(recurrenceRules.organizationId, tx.organizationId),
              eq(recurrenceRules.contextId, contextId),
              eq(recurrenceRules.categoryId, existing.id),
              isNull(recurrenceRules.subcategoryId),
              eq(recurrenceRules.status, "ACTIVE"),
            ),
          );
        this.assertActiveRulesValidForSubcategory(
          rootActiveRules,
          [],
          `Não é possível rebaixar "${existing.name}" para subcategoria`,
        );
      }

      const now = this.clock.now();
      const closedInfo = await loadClosedCycleContextInfoInTx(tx, contextId);

      // Update categories.parent_id FIRST so Stage 8 trigger `enforce_indexed_target_is_income()`
      // validates the updated parent relationship on indexed tables.
      const [updated] = await tx.db
        .update(categories)
        .set({
          parentId: targetParentId,
          colorToken: targetParentId !== null ? null : existing.colorToken,
          allowMultipleMonthlyEntries: targetParentId === null
            ? false
            : existing.allowMultipleMonthlyEntries,
          updatedAt: now,
        })
        .where(
          and(
            eq(categories.id, existing.id),
            eq(categories.organizationId, tx.organizationId),
            eq(categories.contextId, contextId),
          ),
        )
        .returning();

      const cascadeResult = await cascadeReparentLinksInTx({
        tx,
        contextId,
        nodeId: existing.id,
        oldParentId,
        newParentId: targetParentId,
        closedInfo,
        now,
      });

      await this.syncAutoDerivedEntryDescriptionsInTx(
        tx,
        contextId,
        [existing.id, oldParentId, targetParentId].filter(
          (v): v is string => Boolean(v),
        ),
      );

      if (
        existing.nature === "INCOME" &&
        this.revenueIndexationPort &&
        cascadeResult.affectedIncomeMonths.length > 0
      ) {
        const scopes: RevenueAffectedScope[] = [];
        const scopeCatIds = new Set<string>([existing.id]);
        if (oldParentId) scopeCatIds.add(oldParentId);
        if (targetParentId) scopeCatIds.add(targetParentId);

        for (const ym of cascadeResult.affectedIncomeMonths) {
          for (const catId of scopeCatIds) {
            scopes.push({
              contextId,
              yearMonth: ym,
              categoryId: catId,
            });
          }
        }
        await this.revenueIndexationPort.recalculateForRevenueMutationInTx(
          tx,
          scopes,
        );
      }

      await this.audit.log(tx, {
        contextId,
        action: "CATEGORY_REPARENTED",
        entityType: "category",
        entityId: existing.id,
        beforeState: { parentId: oldParentId },
        afterState: { parentId: targetParentId },
        metadata: {
          migratedCounts: cascadeResult.migratedCounts,
          closedCycleLinksUpdatedCount:
            cascadeResult.closedCycleLinksUpdatedCount,
        },
      });

      const usageMap = await computeCategoryUsageCountsInTx(tx, contextId);
      return {
        category: toCategoryDto(
          updated,
          usageMap.get(updated.id) ?? emptyUsageBreakdown(),
        ),
        migratedCounts: cascadeResult.migratedCounts,
        closedCycleLinksUpdatedCount:
          cascadeResult.closedCycleLinksUpdatedCount,
      };
    });
  }

  async deleteCategory(
    organizationId: string,
    userId: string,
    contextId: string,
    categoryId: string,
  ): Promise<void> {
    await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(
        tx,
        contextId,
        "category:manage",
      );
      const ctx = await this.findContextOrThrow(tx, contextId);
      if (ctx.status !== "ACTIVE") {
        throw new DomainInvariantError(
          "Contextos arquivados não permitem excluir categorias.",
          "CONTEXT_ARCHIVED",
        );
      }

      const existing = await this.lockCategoryInContextOrThrow(
        tx,
        contextId,
        categoryId,
      );

      if (existing.systemCode !== null) {
        throw new DomainInvariantError(
          `A categoria padrão do sistema "${existing.name}" é protegida e não pode ser excluída.`,
          "SYSTEM_CATEGORY_IMMUTABLE",
        );
      }

      const usageMap = await computeCategoryUsageCountsInTx(tx, contextId);
      const usage = usageMap.get(existing.id) ?? emptyUsageBreakdown();

      if (usage.childrenCount > 0) {
        throw new DomainInvariantError(
          `Não é possível excluir "${existing.name}" porque ela possui ${usage.childrenCount} subcategoria(s) vinculada(s). Exclua, mova ou mescle as subcategorias antes de excluí-la.`,
          "CATEGORY_HAS_LINKS",
        );
      }

      if (usage.totalLinksCount > 0) {
        throw new DomainInvariantError(
          `Não é possível excluir "${existing.name}" porque existem ${usage.totalLinksCount} vínculo(s) ativo(s) ou histórico(s) associado(s). Você pode inativar ou mesclar/substituir para outra categoria.`,
          "CATEGORY_HAS_LINKS",
        );
      }

      await tx.db
        .delete(categories)
        .where(
          and(
            eq(categories.id, existing.id),
            eq(categories.organizationId, tx.organizationId),
            eq(categories.contextId, contextId),
          ),
        );

      await this.audit.log(tx, {
        contextId,
        action: "CATEGORY_DELETED",
        entityType: "category",
        entityId: existing.id,
        beforeState: {
          name: existing.name,
          nature: existing.nature,
          parentId: existing.parentId,
          dreClassification: existing.dreClassification,
        },
      });
    });
  }

  async mergeCategory(
    organizationId: string,
    userId: string,
    contextId: string,
    sourceCategoryId: string,
    input: MergeCategoryRequest,
  ): Promise<MergeCategoryResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(
        tx,
        contextId,
        "category:manage",
      );
      const ctx = await this.findContextOrThrow(tx, contextId);
      if (ctx.status !== "ACTIVE") {
        throw new DomainInvariantError(
          "Contextos arquivados não permitem mesclar categorias.",
          "CONTEXT_ARCHIVED",
        );
      }

      if (sourceCategoryId === input.targetCategoryId) {
        throw new DomainInvariantError(
          "Selecione uma categoria ou subcategoria de destino diferente da origem.",
        );
      }

      const sortedIds = [sourceCategoryId, input.targetCategoryId].sort();
      const lockedA = await this.lockCategoryInContextOrThrow(
        tx,
        contextId,
        sortedIds[0],
      );
      const lockedB = await this.lockCategoryInContextOrThrow(
        tx,
        contextId,
        sortedIds[1],
      );
      const source = lockedA.id === sourceCategoryId ? lockedA : lockedB;
      const target = lockedA.id === input.targetCategoryId ? lockedA : lockedB;

      if (source.systemCode !== null) {
        throw new DomainInvariantError(
          `A categoria padrão do sistema "${source.name}" não pode ser mesclada para outra categoria.`,
          "SYSTEM_CATEGORY_IMMUTABLE",
        );
      }

      if (!target.isActive) {
        throw new DomainInvariantError(
          `A categoria de destino "${target.name}" está inativa. Escolha uma categoria ou subcategoria ativa.`,
          "CATEGORY_INACTIVE_PARENT",
        );
      }

      if (source.nature !== target.nature) {
        throw new DomainInvariantError(
          "Só é possível mesclar categorias da mesma natureza (Receita com Receita ou Despesa com Despesa).",
          "CATEGORY_NATURE_MISMATCH",
        );
      }

      const now = this.clock.now();
      const closedInfo = await loadClosedCycleContextInfoInTx(tx, contextId);

      const children = await tx.db
        .select()
        .from(categories)
        .where(
          and(
            eq(categories.organizationId, tx.organizationId),
            eq(categories.contextId, contextId),
            eq(categories.parentId, source.id),
          ),
        )
        .orderBy(categories.id)
        .for("update");

      let totalMigratedCounts = emptyMutationCounts();
      const allAffectedIncomeMonths = new Set<string>();

      if (children.length > 0) {
        if (target.parentId !== null) {
          throw new DomainInvariantError(
            `Não é possível mesclar "${source.name}" diretamente em uma subcategoria porque ela possui ${children.length} subcategoria(s) filha(s) e o sistema suporta no máximo 2 níveis. Mova ou mescle as subcategorias primeiro.`,
            "CATEGORY_MAX_DEPTH_EXCEEDED",
          );
        }
        if (input.childSubcategoriesPolicy !== "MOVE_TO_TARGET_PARENT") {
          throw new DomainInvariantError(
            `A categoria "${source.name}" possui ${children.length} subcategoria(s) filha(s). Mova ou mescle as subcategorias primeiro, ou confirme a transferência delas para "${target.name}".`,
            "CATEGORY_HAS_LINKS",
          );
        }

        for (const ch of children) {
          await this.assertCategoryNameUniqueInTx(tx, {
            contextId,
            parentId: target.id,
            nature: ch.nature,
            name: ch.name,
            excludeCategoryId: ch.id,
          });
        }

        for (const ch of children) {
          await tx.db
            .update(categories)
            .set({
              parentId: target.id,
              colorToken: null,
              updatedAt: now,
            })
            .where(
              and(
                eq(categories.id, ch.id),
                eq(categories.organizationId, tx.organizationId),
                eq(categories.contextId, contextId),
              ),
            );

          const reparentChildRes = await cascadeReparentLinksInTx({
            tx,
            contextId,
            nodeId: ch.id,
            oldParentId: source.id,
            newParentId: target.id,
            closedInfo,
            now,
          });
          totalMigratedCounts = addMutationCounts(
            totalMigratedCounts,
            reparentChildRes.migratedCounts,
          );
          for (const ym of reparentChildRes.affectedIncomeMonths) {
            allAffectedIncomeMonths.add(ym);
          }
        }
      }

      const destCategoryId = target.parentId ?? target.id;
      const destSubcategoryId = target.parentId ? target.id : null;
      const sourceIsSubcategory = source.parentId !== null;

      const closedInspection = await inspectSourceClosedCycleLinksInTx({
        tx,
        contextId,
        sourceId: source.id,
        sourceIsSubcategory,
        closedInfo,
      });

      const closedCyclesPolicy = input.closedCyclesPolicy ??
        "PRESERVE_CLOSED_AND_ARCHIVE_SOURCE";
      const afterMergeAction = input.afterMergeAction ?? "ARCHIVE";
      const migrateClosed = closedCyclesPolicy === "MIGRATE_ALL_WITH_OVERRIDE";

      if (!migrateClosed) {
        if (
          closedInspection.closedLinksCount > 0 &&
          afterMergeAction === "DELETE"
        ) {
          throw new DomainInvariantError(
            `Existem ${closedInspection.closedLinksCount} registro(s) preservado(s) em ciclos anuais fechados vinculados a "${source.name}". Para manter o histórico íntegro, arquive a categoria de origem ou solicite migração integral com justificativa.`,
            "CLOSED_CYCLE_MODIFICATION_DENIED",
          );
        }
      } else if (closedInspection.impactedClosedYears.length > 0) {
        if (!this.closedCycleGuard) {
          throw new DomainInvariantError(
            "Guarda de ciclos fechados indisponível para autorizar intervenção excepcional.",
            "CLOSED_CYCLE_MODIFICATION_DENIED",
          );
        }
        for (const year of closedInspection.impactedClosedYears) {
          await this.closedCycleGuard.assertPeriodWritable(tx, {
            contextId,
            competenceDate: `${year}-01-01`,
            overrideReason: input.closedCycleOverrideReason,
            entityType: "category",
            entityId: source.id,
            actionSummary:
              `Mesclagem de categoria "${source.name}" para "${target.name}"`,
            beforeState: {
              sourceCategoryId: source.id,
              sourceName: source.name,
            },
            afterState: {
              targetCategoryId: target.id,
              targetName: target.name,
            },
          });
        }
      }

      if (destSubcategoryId !== null && !target.allowMultipleMonthlyEntries) {
        const closedYearClause =
          !migrateClosed && closedInfo.closedCycleYears.length > 0
            ? sql`AND EXTRACT(YEAR FROM competence_date)::int NOT IN (${
              sql.join(
                closedInfo.closedCycleYears.map((y) => sql`${y}`),
                sql`, `,
              )
            })`
            : sql``;
        const sourceCondition = sourceIsSubcategory
          ? sql`subcategory_id = ${source.id}::uuid`
          : sql`(category_id = ${source.id}::uuid AND subcategory_id IS NULL)`;

        const collisionRes = await tx.db.execute(sql`
          SELECT s.ym
          FROM (
            SELECT entry_kind, to_char(competence_date, 'YYYY-MM') AS ym
            FROM financial_entries
            WHERE organization_id = ${tx.organizationId}
              AND context_id = ${contextId}::uuid
              AND status NOT IN ('CANCELLED', 'IGNORED')
              AND ${sourceCondition}
              ${closedYearClause}
          ) s
          INNER JOIN (
            SELECT entry_kind, to_char(competence_date, 'YYYY-MM') AS ym
            FROM financial_entries
            WHERE organization_id = ${tx.organizationId}
              AND context_id = ${contextId}::uuid
              AND status NOT IN ('CANCELLED', 'IGNORED')
              AND subcategory_id = ${destSubcategoryId}::uuid
          ) t ON t.entry_kind = s.entry_kind AND t.ym = s.ym
          LIMIT 1
        `);
        const firstCollision = (
          collisionRes as unknown as Array<{ ym: string }>
        )[0];
        if (firstCollision) {
          const mm = firstCollision.ym.slice(5, 7);
          const yyyy = firstCollision.ym.slice(0, 4);
          throw new DomainInvariantError(
            `Não é possível mesclar "${source.name}" em "${target.name}" porque ambas possuem lançamentos ativos no mês ${mm}/${yyyy}. Mova ou remova um dos lançamentos antes de mesclar.`,
            "SUBCATEGORY_MONTHLY_ENTRY_EXISTS",
          );
        }

        const [sourceRules, targetRules] = await Promise.all([
          tx.db
            .select()
            .from(recurrenceRules)
            .where(
              and(
                eq(recurrenceRules.organizationId, tx.organizationId),
                eq(recurrenceRules.contextId, contextId),
                eq(recurrenceRules.status, "ACTIVE"),
                sourceIsSubcategory
                  ? eq(recurrenceRules.subcategoryId, source.id)
                  : and(
                    eq(recurrenceRules.categoryId, source.id),
                    isNull(recurrenceRules.subcategoryId),
                  ),
              ),
            ),
          tx.db
            .select()
            .from(recurrenceRules)
            .where(
              and(
                eq(recurrenceRules.organizationId, tx.organizationId),
                eq(recurrenceRules.contextId, contextId),
                eq(recurrenceRules.status, "ACTIVE"),
                eq(recurrenceRules.subcategoryId, destSubcategoryId),
              ),
            ),
        ]);
        this.assertActiveRulesValidForSubcategory(
          sourceRules,
          targetRules,
          `Não é possível mesclar "${source.name}" em "${target.name}"`,
        );
      }

      const directMergeRes = await cascadeMergeDirectLinksInTx({
        tx,
        contextId,
        sourceId: source.id,
        sourceIsSubcategory,
        destCategoryId,
        destSubcategoryId,
        destTargetId: target.id,
        migrateClosed,
        closedInfo,
        now,
      });

      totalMigratedCounts = addMutationCounts(
        totalMigratedCounts,
        directMergeRes.migratedCounts,
      );
      for (const ym of directMergeRes.affectedIncomeMonths) {
        allAffectedIncomeMonths.add(ym);
      }

      const preservedClosedCycleLinksCount = migrateClosed
        ? 0
        : closedInspection.closedLinksCount;

      await this.syncAutoDerivedEntryDescriptionsInTx(tx, contextId, [
        target.id,
        source.id,
      ]);

      let sourceOutcome: "ARCHIVED" | "DELETED";
      if (afterMergeAction === "DELETE") {
        await tx.db
          .delete(categories)
          .where(
            and(
              eq(categories.id, source.id),
              eq(categories.organizationId, tx.organizationId),
              eq(categories.contextId, contextId),
            ),
          );
        sourceOutcome = "DELETED";
      } else {
        await tx.db
          .update(categories)
          .set({ isActive: false, updatedAt: now })
          .where(
            and(
              eq(categories.id, source.id),
              eq(categories.organizationId, tx.organizationId),
              eq(categories.contextId, contextId),
            ),
          );
        sourceOutcome = "ARCHIVED";
      }

      if (
        source.nature === "INCOME" &&
        this.revenueIndexationPort &&
        allAffectedIncomeMonths.size > 0
      ) {
        const scopeCatIds = new Set<string>([
          destCategoryId,
          source.parentId ?? source.id,
        ]);
        const scopes: RevenueAffectedScope[] = [];
        for (const ym of allAffectedIncomeMonths) {
          for (const catId of scopeCatIds) {
            scopes.push({
              contextId,
              yearMonth: ym,
              categoryId: catId,
            });
          }
        }
        await this.revenueIndexationPort.recalculateForRevenueMutationInTx(
          tx,
          scopes,
        );
      }

      await this.audit.log(tx, {
        contextId,
        action: "CATEGORY_MERGED",
        entityType: "category",
        entityId: target.id,
        beforeState: {
          sourceId: source.id,
          sourceName: source.name,
          targetId: target.id,
          targetName: target.name,
        },
        afterState: {
          mergedIntoCategoryId: target.id,
          sourceOutcome,
        },
        metadata: {
          sourceId: source.id,
          sourceName: source.name,
          targetId: target.id,
          targetName: target.name,
          closedCyclesPolicy,
          afterMergeAction,
          preservedClosedCycleLinksCount,
          migratedCounts: totalMigratedCounts,
        },
      });

      return {
        mergedIntoCategoryId: target.id,
        sourceOutcome,
        preservedClosedCycleLinksCount,
        migratedCounts: totalMigratedCounts,
      };
    });
  }

  private async lockCategoryInContextOrThrow(
    tx: TenantTransaction,
    contextId: string,
    categoryId: string,
  ): Promise<typeof categories.$inferSelect> {
    const rows = await tx.db
      .select()
      .from(categories)
      .where(
        and(
          eq(categories.id, categoryId),
          eq(categories.organizationId, tx.organizationId),
          eq(categories.contextId, contextId),
        ),
      )
      .for("update");

    if (!rows[0]) {
      await this.audit.recordSecurityEvent({
        organizationId: tx.organizationId,
        actorUserId: tx.userId,
        action: "ANOMALOUS_RESOURCE_ACCESS",
        entityType: "category",
        entityId: categoryId,
      });
      throw new ResourceNotFoundError("Categoria não encontrada.");
    }
    return rows[0];
  }

  private async assertCategoryNameUniqueInTx(
    tx: TenantTransaction,
    params: {
      contextId: string;
      parentId: string | null;
      nature: string;
      name: string;
      excludeCategoryId?: string;
    },
  ): Promise<void> {
    const conds = [
      eq(categories.organizationId, tx.organizationId),
      eq(categories.contextId, params.contextId),
      eq(categories.nature, params.nature),
      params.parentId === null
        ? isNull(categories.parentId)
        : eq(categories.parentId, params.parentId),
      sql`lower(${categories.name}) = lower(${params.name})`,
    ];
    if (params.excludeCategoryId) {
      conds.push(ne(categories.id, params.excludeCategoryId));
    }

    const dup = await tx.db
      .select({ id: categories.id })
      .from(categories)
      .where(and(...conds))
      .limit(1);

    if (dup.length > 0) {
      throw new DuplicateResourceError(
        `Já existe ${
          params.parentId ? "uma subcategoria" : "uma categoria"
        } com o nome "${params.name}" neste nível.`,
      );
    }
  }

  // =========================================================================
  // Cost Centers (Etapa 6 - PD-02 opcional)
  // =========================================================================

  async listCostCenters(
    organizationId: string,
    userId: string,
    contextId: string,
    query: ListCostCentersQuery,
  ): Promise<CostCenterDto[]> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(
        tx,
        contextId,
        "category:read",
      );
      await this.findContextOrThrow(tx, contextId);

      const conditions = [
        eq(costCenters.organizationId, tx.organizationId),
        eq(costCenters.contextId, contextId),
      ];
      if (!query.includeInactive) {
        conditions.push(eq(costCenters.isActive, true));
      }

      const rows = await tx.db
        .select()
        .from(costCenters)
        .where(and(...conditions))
        .orderBy(asc(costCenters.name));

      const usageMap = await this.loadCostCenterUsageCountsInTx(
        tx,
        rows.map((r) => r.id),
      );

      return rows.map((r) => toCostCenterDto(r, usageMap.get(r.id) ?? 0));
    });
  }

  async createCostCenter(
    organizationId: string,
    userId: string,
    contextId: string,
    input: CreateCostCenterRequest,
  ): Promise<CostCenterDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(
        tx,
        contextId,
        "category:manage",
      );
      const ctx = await this.findContextOrThrow(tx, contextId);
      if (ctx.status !== "ACTIVE") {
        throw new DomainInvariantError(
          "Contextos arquivados não permitem criar centros de custo.",
          "CONTEXT_ARCHIVED",
        );
      }

      const dup = await tx.db
        .select({ id: costCenters.id })
        .from(costCenters)
        .where(
          and(
            eq(costCenters.organizationId, tx.organizationId),
            eq(costCenters.contextId, contextId),
            sql`lower(${costCenters.name}) = lower(${input.name.trim()})`,
          ),
        )
        .limit(1);
      if (dup.length > 0) {
        throw new DuplicateResourceError(
          `Já existe um centro de custo chamado "${input.name.trim()}" neste contexto.`,
        );
      }

      const currencyCode = input.currencyCode
        ? CurrencyRegistry.get(input.currencyCode).code
        : ctx.defaultCurrencyCode.trim();
      const id = generateUuidV7();

      const [created] = await tx.db
        .insert(costCenters)
        .values({
          id,
          organizationId: tx.organizationId,
          contextId,
          name: input.name.trim(),
          code: input.code ?? null,
          description: input.description ?? null,
          monthlyBudgetLimitMinor:
            input.monthlyBudgetLimitMinor !== undefined &&
              input.monthlyBudgetLimitMinor !== null
              ? BigInt(input.monthlyBudgetLimitMinor)
              : null,
          currencyCode,
          isActive: true,
          createdByUserId: tx.userId,
        })
        .returning();

      await this.audit.log(tx, {
        contextId,
        action: "COST_CENTER_CREATED",
        entityType: "cost_center",
        entityId: id,
        afterState: {
          name: created.name,
          code: created.code,
          monthlyBudgetLimitMinor: created.monthlyBudgetLimitMinor !== null
            ? Number(created.monthlyBudgetLimitMinor)
            : null,
          currencyCode,
        },
      });

      return toCostCenterDto(created);
    });
  }

  async updateCostCenter(
    organizationId: string,
    userId: string,
    costCenterId: string,
    input: UpdateCostCenterRequest,
  ): Promise<CostCenterDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const rows = await tx.db
        .select()
        .from(costCenters)
        .where(
          and(
            eq(costCenters.id, costCenterId),
            eq(costCenters.organizationId, tx.organizationId),
          ),
        )
        .limit(1);

      const existing = rows[0];
      if (!existing) {
        await this.audit.recordSecurityEvent({
          organizationId: tx.organizationId,
          actorUserId: tx.userId,
          action: "ANOMALOUS_RESOURCE_ACCESS",
          entityType: "cost_center",
          entityId: costCenterId,
        });
        throw new ResourceNotFoundError("Centro de custo não encontrado.");
      }

      await this.authz.requireContextPermission(
        tx,
        existing.contextId,
        "category:manage",
      );

      const ctx = await this.findContextOrThrow(tx, existing.contextId);
      if (ctx.status !== "ACTIVE") {
        throw new DomainInvariantError(
          "Contextos arquivados não permitem alterar centros de custo.",
          "CONTEXT_ARCHIVED",
        );
      }

      const usageMap = await this.loadCostCenterUsageCountsInTx(tx, [
        existing.id,
      ]);
      const usageCount = usageMap.get(existing.id) ?? 0;
      const nextCurrencyCode = input.currencyCode
        ? CurrencyRegistry.get(input.currencyCode).code
        : existing.currencyCode.trim();
      if (
        nextCurrencyCode !== existing.currencyCode.trim() &&
        usageCount > 0
      ) {
        throw new DomainInvariantError(
          `Não é possível alterar a moeda do centro de custo "${existing.name}" porque ele já possui ${usageCount} vínculo(s).`,
          "RESOURCE_HAS_MOVEMENTS",
        );
      }

      if (
        input.name &&
        input.name.trim().toLowerCase() !== existing.name.toLowerCase()
      ) {
        const dup = await tx.db
          .select({ id: costCenters.id })
          .from(costCenters)
          .where(
            and(
              eq(costCenters.organizationId, tx.organizationId),
              eq(costCenters.contextId, existing.contextId),
              sql`lower(${costCenters.name}) = lower(${input.name.trim()})`,
              ne(costCenters.id, existing.id),
            ),
          )
          .limit(1);
        if (dup.length > 0) {
          throw new DuplicateResourceError(
            `Já existe outro centro de custo chamado "${input.name.trim()}" neste contexto.`,
          );
        }
      }

      const [updated] = await tx.db
        .update(costCenters)
        .set({
          ...(input.name !== undefined ? { name: input.name.trim() } : {}),
          ...(input.code !== undefined ? { code: input.code } : {}),
          ...(input.description !== undefined
            ? { description: input.description }
            : {}),
          ...(input.monthlyBudgetLimitMinor !== undefined
            ? {
              monthlyBudgetLimitMinor: input.monthlyBudgetLimitMinor !== null
                ? BigInt(input.monthlyBudgetLimitMinor)
                : null,
            }
            : {}),
          currencyCode: nextCurrencyCode,
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          updatedAt: new Date(),
        })
        .where(eq(costCenters.id, existing.id))
        .returning();

      await this.audit.log(tx, {
        contextId: existing.contextId,
        action: "COST_CENTER_UPDATED",
        entityType: "cost_center",
        entityId: existing.id,
        beforeState: {
          name: existing.name,
          isActive: existing.isActive,
          currencyCode: existing.currencyCode.trim(),
          monthlyBudgetLimitMinor: existing.monthlyBudgetLimitMinor !== null
            ? Number(existing.monthlyBudgetLimitMinor)
            : null,
        },
        afterState: {
          name: updated.name,
          isActive: updated.isActive,
          currencyCode: updated.currencyCode.trim(),
          monthlyBudgetLimitMinor: updated.monthlyBudgetLimitMinor !== null
            ? Number(updated.monthlyBudgetLimitMinor)
            : null,
        },
      });

      return toCostCenterDto(updated, usageCount);
    });
  }

  async deleteCostCenter(
    organizationId: string,
    userId: string,
    costCenterId: string,
  ): Promise<DeleteCostCenterResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const rows = await tx.db
        .select()
        .from(costCenters)
        .where(
          and(
            eq(costCenters.id, costCenterId),
            eq(costCenters.organizationId, tx.organizationId),
          ),
        )
        .for("update");
      const existing = rows[0];
      if (!existing) {
        await this.audit.recordSecurityEvent({
          organizationId: tx.organizationId,
          actorUserId: tx.userId,
          action: "ANOMALOUS_RESOURCE_ACCESS",
          entityType: "cost_center",
          entityId: costCenterId,
        });
        throw new ResourceNotFoundError("Centro de custo não encontrado.");
      }

      await this.authz.requireContextPermission(
        tx,
        existing.contextId,
        "category:manage",
      );

      const ctx = await this.findContextOrThrow(tx, existing.contextId);
      if (ctx.status !== "ACTIVE") {
        throw new DomainInvariantError(
          "Contextos arquivados não permitem excluir centros de custo.",
          "CONTEXT_ARCHIVED",
        );
      }

      const usageMap = await this.loadCostCenterUsageCountsInTx(tx, [
        existing.id,
      ]);
      const usageCount = usageMap.get(existing.id) ?? 0;
      if (usageCount > 0) {
        throw new DomainInvariantError(
          `Não é possível excluir o centro de custo "${existing.name}" porque ele possui ${usageCount} vínculo(s) em lançamentos, recorrências, compromissos ou compras no cartão. Inative-o em vez de excluir.`,
          "RESOURCE_HAS_LINKS",
        );
      }

      await tx.db
        .delete(costCenters)
        .where(
          and(
            eq(costCenters.id, existing.id),
            eq(costCenters.organizationId, tx.organizationId),
          ),
        );

      await this.audit.log(tx, {
        contextId: existing.contextId,
        action: "COST_CENTER_DELETED",
        entityType: "cost_center",
        entityId: existing.id,
        beforeState: {
          name: existing.name,
          code: existing.code,
          currencyCode: existing.currencyCode.trim(),
        },
      });

      return { deletedCostCenterId: costCenterId };
    });
  }

  private async loadCostCenterUsageCountsInTx(
    tx: TenantTransaction,
    costCenterIds: readonly string[],
  ): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    for (const id of costCenterIds) map.set(id, 0);
    if (costCenterIds.length === 0) return map;

    const idExpr = sql.join(
      costCenterIds.map((id) => sql`${id}::uuid`),
      sql`, `,
    );
    const res = await tx.db.execute(sql`
      SELECT cc_id, COUNT(*)::int AS cnt FROM (
        SELECT cost_center_id AS cc_id FROM financial_entries
          WHERE organization_id = ${tx.organizationId} AND cost_center_id IN (${idExpr})
        UNION ALL
        SELECT cost_center_id AS cc_id FROM recurrence_rules
          WHERE organization_id = ${tx.organizationId} AND cost_center_id IN (${idExpr})
        UNION ALL
        SELECT cost_center_id AS cc_id FROM financial_commitments
          WHERE organization_id = ${tx.organizationId} AND cost_center_id IN (${idExpr})
        UNION ALL
        SELECT cost_center_id AS cc_id FROM credit_card_purchases
          WHERE organization_id = ${tx.organizationId} AND cost_center_id IN (${idExpr})
        UNION ALL
        SELECT cost_center_id AS cc_id FROM credit_card_invoice_items
          WHERE organization_id = ${tx.organizationId} AND cost_center_id IN (${idExpr})
      ) sub
      GROUP BY cc_id
    `);
    const rows = res as unknown as Array<{ cc_id: string; cnt: number }>;
    for (const r of rows) {
      if (r.cc_id) map.set(r.cc_id, Number(r.cnt ?? 0));
    }
    return map;
  }

  private async syncAutoDerivedEntryDescriptionsInTx(
    tx: TenantTransaction,
    contextId: string,
    affectedCategoryIds: readonly string[],
  ) {
    const unique = [...new Set(affectedCategoryIds.filter(Boolean))];
    if (unique.length === 0) return;

    const idExpr = sql.join(unique.map((id) => sql`${id}::uuid`), sql`, `);
    await tx.db.execute(sql`
      UPDATE financial_entries fe
      SET
        description = (
          SELECT CASE
            WHEN sub.name IS NOT NULL THEN cat.name || ' · ' || sub.name
            ELSE cat.name
          END
          FROM categories cat
          LEFT JOIN categories sub ON sub.id = fe.subcategory_id
          WHERE cat.id = fe.category_id
        ),
        updated_at = now()
      WHERE fe.organization_id = ${tx.organizationId}
        AND fe.context_id = ${contextId}::uuid
        AND fe.is_description_auto_derived = true
        AND (fe.category_id IN (${idExpr}) OR fe.subcategory_id IN (${idExpr}))
    `);
  }

  private async findContextOrThrow(tx: TenantTransaction, contextId: string) {
    const rows = await tx.db
      .select()
      .from(financialContexts)
      .where(
        and(
          eq(financialContexts.id, contextId),
          eq(financialContexts.organizationId, tx.organizationId),
        ),
      )
      .limit(1);

    if (!rows[0]) {
      await this.audit.recordSecurityEvent({
        organizationId: tx.organizationId,
        actorUserId: tx.userId,
        action: "ANOMALOUS_RESOURCE_ACCESS",
        entityType: "financial_context",
        entityId: contextId,
      });
      throw new ResourceNotFoundError("Contexto financeiro não encontrado.");
    }
    return rows[0];
  }

  private assertActiveRulesValidForSubcategory(
    migratingRules: readonly (typeof recurrenceRules.$inferSelect)[],
    existingTargetRules: readonly (typeof recurrenceRules.$inferSelect)[],
    actionPrefix: string,
  ): void {
    for (const r of migratingRules) {
      if (
        isSubMonthlyRecurrenceFrequency(
          r.frequency,
          r.customIntervalUnit,
          r.customIntervalValue,
        )
      ) {
        throw new DomainInvariantError(
          `${actionPrefix} porque existe uma regra recorrente ativa ("${r.description}") com frequência sub-mensal incompatível com o limite de 1 lançamento por mês da subcategoria.`,
          "SUBCATEGORY_RECURRENCE_CONFLICT",
        );
      }
    }

    const overlaps = (
      a: typeof recurrenceRules.$inferSelect,
      b: typeof recurrenceRules.$inferSelect,
    ) =>
      a.entryKind === b.entryKind &&
      a.startDate <= (b.endDate ?? "9999-12-31") &&
      (a.endDate ?? "9999-12-31") >= b.startDate;

    for (let i = 0; i < migratingRules.length; i++) {
      const rule = migratingRules[i];
      for (const targetRule of existingTargetRules) {
        if (overlaps(rule, targetRule)) {
          throw new DomainInvariantError(
            `${actionPrefix} porque a regra recorrente "${rule.description}" conflita com "${targetRule.description}" na subcategoria de destino.`,
            "SUBCATEGORY_RECURRENCE_CONFLICT",
          );
        }
      }
      for (let j = i + 1; j < migratingRules.length; j++) {
        if (overlaps(rule, migratingRules[j])) {
          throw new DomainInvariantError(
            `${actionPrefix} porque há duas regras recorrentes ativas sobrepostas ("${rule.description}" e "${
              migratingRules[j].description
            }"), incompatíveis com o limite de 1 lançamento por mês da subcategoria.`,
            "SUBCATEGORY_RECURRENCE_CONFLICT",
          );
        }
      }
    }
  }
}

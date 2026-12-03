import type {
  CategoryDto,
  ConsolidatedContextsSummaryDto,
  ConsolidatedContextsSummaryQuery,
  ContextBalanceBreakdownDto,
  CostCenterDto,
  CreateCategoryRequest,
  CreateCostCenterRequest,
  CreateFinancialContextRequest,
  DreClassification,
  FinancialContextDto,
  ListCostCentersQuery,
  UpdateCategoryRequest,
  UpdateCostCenterRequest,
  UpdateFinancialContextRequest,
} from "@finance/contracts";
import { CurrencyRegistry } from "@finance/money";
import { and, asc, eq, gt, inArray, lte, ne, sql } from "drizzle-orm";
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
import {
  financialAccounts,
  financialEntries,
  ledgerMovements,
  transfers,
} from "../../ledger/infrastructure/schema.ts";
import { FxBatchResolver } from "../../reporting/application/fx-batch-resolver.ts";
import {
  categories,
  costCenters,
  financialContexts,
} from "../infrastructure/schema.ts";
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

function toCategoryDto(row: typeof categories.$inferSelect): CategoryDto {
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
    systemCode: row.systemCode,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toCostCenterDto(
  row: typeof costCenters.$inferSelect,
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
              ne(financialEntries.status, "CANCELLED"),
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

  // Categories
  async listCategories(
    organizationId: string,
    userId: string,
    contextId: string,
    options?: { nature?: "INCOME" | "EXPENSE"; includeInactive?: boolean },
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
      if (!options?.includeInactive) {
        conditions.push(eq(categories.isActive, true));
      }

      const rows = await tx.db
        .select()
        .from(categories)
        .where(and(...conditions))
        .orderBy(asc(categories.nature), asc(categories.name));

      return rows.map(toCategoryDto);
    });
  }

  async createCategory(
    organizationId: string,
    userId: string,
    contextId: string,
    input: CreateCategoryRequest,
  ): Promise<CategoryDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(
        tx,
        contextId,
        "category:manage",
      );
      await this.findContextOrThrow(tx, contextId);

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

        const parent = parentRows[0];
        if (!parent) {
          throw new ResourceNotFoundError(
            "Categoria pai não encontrada neste contexto.",
          );
        }
        if (parent.nature !== input.nature) {
          throw new DomainInvariantError(
            "A subcategoria deve possuir a mesma natureza (Receita/Despesa) da categoria pai.",
          );
        }
      }

      const dreClassification = resolveSmartDreClassification({
        nature: input.nature,
        name: input.name,
        explicit: input.dreClassification ?? null,
      });
      assertDreClassificationCompatible(input.nature, dreClassification);

      const id = generateUuidV7();
      try {
        const inserted = await tx.db
          .insert(categories)
          .values({
            id,
            organizationId: tx.organizationId,
            contextId,
            parentId: input.parentId ?? null,
            name: input.name,
            nature: input.nature,
            dreClassification,
            systemCode: null,
            isActive: true,
          })
          .returning();

        await this.audit.log(tx, {
          contextId,
          action: "CATEGORY_CREATED",
          entityType: "category",
          entityId: id,
          afterState: {
            name: input.name,
            nature: input.nature,
            dreClassification,
            parentId: input.parentId ?? null,
          },
        });

        return toCategoryDto(inserted[0]);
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
        .limit(1);

      const existing = rows[0];
      if (!existing) {
        throw new ResourceNotFoundError("Categoria não encontrada.");
      }

      if (existing.systemCode && input.isActive === false) {
        throw new DomainInvariantError(
          "Categorias de sistema não podem ser desativadas.",
          "SYSTEM_CATEGORY_IMMUTABLE",
        );
      }

      const nextName = input.name ?? existing.name;
      const nextDreClass = input.dreClassification !== undefined
        ? (input.dreClassification === null
          ? resolveSmartDreClassification({
            nature: existing.nature as "INCOME" | "EXPENSE",
            name: nextName,
            systemCode: existing.systemCode,
          })
          : input.dreClassification)
        : (existing.dreClassification as DreClassification | null) ??
          resolveSmartDreClassification({
            nature: existing.nature as "INCOME" | "EXPENSE",
            name: nextName,
            systemCode: existing.systemCode,
          });
      assertDreClassificationCompatible(existing.nature, nextDreClass);

      const updated = await tx.db
        .update(categories)
        .set({
          name: nextName,
          dreClassification: nextDreClass,
          isActive: input.isActive ?? existing.isActive,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(categories.id, categoryId),
            eq(categories.organizationId, tx.organizationId),
            eq(categories.contextId, contextId),
          ),
        )
        .returning();

      await this.audit.log(tx, {
        contextId,
        action: "CATEGORY_UPDATED",
        entityType: "category",
        entityId: categoryId,
        beforeState: {
          name: existing.name,
          dreClassification: existing.dreClassification,
          isActive: existing.isActive,
        },
        afterState: {
          name: updated[0].name,
          dreClassification: updated[0].dreClassification,
          isActive: updated[0].isActive,
        },
      });

      return toCategoryDto(updated[0]);
    });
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

      return rows.map(toCostCenterDto);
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
          monthlyBudgetLimitMinor: existing.monthlyBudgetLimitMinor !== null
            ? Number(existing.monthlyBudgetLimitMinor)
            : null,
        },
        afterState: {
          name: updated.name,
          isActive: updated.isActive,
          monthlyBudgetLimitMinor: updated.monthlyBudgetLimitMinor !== null
            ? Number(updated.monthlyBudgetLimitMinor)
            : null,
        },
      });

      return toCostCenterDto(updated);
    });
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
      throw new ResourceNotFoundError("Contexto financeiro não encontrado.");
    }
    return rows[0];
  }
}

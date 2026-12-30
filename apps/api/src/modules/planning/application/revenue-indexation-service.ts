import type {
  CreateComplementFromDivergenceRequest,
  CreateComplementFromDivergenceResponse,
  DismissIndexedDivergenceRequest,
  ExpenseIndexationDto,
  ExpenseIndexationInput,
  FinancialEntryDto,
  FinancialWarning,
  IndexedExpenseDivergenceDto,
  ListIndexedDivergencesQuery,
  PreviewIndexedExpenseContributorDto,
  PreviewIndexedExpenseRequest,
  PreviewIndexedExpenseResponse,
  RecurrenceIndexationDto,
  RecurrenceIndexationInput,
} from "@finance/contracts";
import {
  convertMoney,
  CurrencyRegistry,
  daysInMonth,
  ExchangeRate,
  Money,
} from "@finance/money";
import { and, desc, eq, gte, inArray, lte, notInArray, or } from "drizzle-orm";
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
import { findSubcategoryMonthConflictInTx } from "../../ledger/application/subcategory-uniqueness.ts";
import {
  computeEffectiveEntryStatus,
  mapIgnoredFieldsFromRow,
} from "../../ledger/domain/balance-calculator.ts";
import {
  applySettledAccountsToEntryDtosInTx,
  loadSettledAccountsByEntryIdsInTx,
} from "../../ledger/infrastructure/entry-settlement-queries.ts";
import { financialEntries } from "../../ledger/infrastructure/schema.ts";
import {
  categories,
  financialContexts,
} from "../../organization/infrastructure/schema.ts";
import {
  computeIndexedExpenseAmountMinor,
  evaluatePostPaymentDivergence,
  formatIndexedFormulaLabelPT,
  formatPostPaymentDivergenceMessagePT,
  formatYearMonthLabelPT,
  resolveRevenueEntryBaseContributionMinor,
} from "../domain/revenue-indexation-engine.ts";
import {
  indexedExpenseDivergences,
  recurrenceRules,
} from "../infrastructure/schema.ts";
import type { ClosedCycleGuard } from "./closed-cycle-guard.ts";
import type {
  ComputedEntryIndexationResult,
  RevenueAffectedScope,
  RevenueIndexationCascadePort,
} from "./revenue-indexation-port.ts";

function scopeMatchesExpense(
  scope: RevenueAffectedScope,
  exp: typeof financialEntries.$inferSelect,
): boolean {
  if (exp.contextId !== scope.contextId) return false;
  if (exp.indexTargetType === "ENTRY") {
    return Boolean(scope.entryId && exp.indexBaseEntryId === scope.entryId);
  }
  const expYm = exp.competenceDate.slice(0, 7);
  if (expYm !== scope.yearMonth) return false;
  if (exp.indexTargetType === "RECURRENCE_RULE") {
    return Boolean(
      scope.recurrenceRuleId &&
        exp.indexBaseRecurrenceRuleId === scope.recurrenceRuleId,
    );
  }
  if (exp.indexTargetType === "CATEGORY") {
    if (!scope.categoryId || exp.indexBaseCategoryId !== scope.categoryId) {
      return false;
    }
    if (exp.indexBaseSubcategoryId) {
      if (scope.subcategoryId === undefined) return true;
      return exp.indexBaseSubcategoryId === scope.subcategoryId;
    }
    return true;
  }
  return false;
}

function monthBounds(yearMonth: string): { from: string; to: string } {
  const [yStr, mStr] = yearMonth.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const last = daysInMonth(y, m);
  return {
    from: `${yearMonth}-01`,
    to: `${yearMonth}-${String(last).padStart(2, "0")}`,
  };
}

export class RevenueIndexationService implements RevenueIndexationCascadePort {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly authz: AuthorizationService,
    private readonly audit: AuditService,
    private readonly currencyService: CurrencyService,
    private readonly closedCycleGuard?: ClosedCycleGuard,
    private readonly clock: ClockPort = new SystemClock(),
  ) {}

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

  private async requirePreviewPermissionInTx(
    tx: TenantTransaction,
    contextId: string,
  ): Promise<void> {
    try {
      await this.authz.requireContextPermission(tx, contextId, "entry:read");
    } catch {
      await this.authz.requireContextPermission(
        tx,
        contextId,
        "recurrence:read",
      );
    }
  }

  async validateAndResolveTargetInTx(
    tx: TenantTransaction,
    contextId: string,
    spec: ExpenseIndexationInput | RecurrenceIndexationInput,
    selfIds?: { selfEntryId?: string; selfRuleId?: string },
  ): Promise<{ targetLabel: string }> {
    if (spec.targetType === "ENTRY") {
      const baseEntryId = spec.baseEntryId;
      if (!baseEntryId) {
        throw new DomainInvariantError(
          "Selecione o lançamento de receita base.",
          "INDEXED_TARGET_MUST_BE_INCOME",
        );
      }
      if (selfIds?.selfEntryId && baseEntryId === selfIds.selfEntryId) {
        throw new DomainInvariantError(
          "Uma despesa não pode ser vinculada a si mesma.",
          "INDEXED_CYCLE_FORBIDDEN",
        );
      }

      const rows = await tx.db
        .select({
          id: financialEntries.id,
          contextId: financialEntries.contextId,
          entryKind: financialEntries.entryKind,
          description: financialEntries.description,
        })
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            eq(financialEntries.id, baseEntryId),
          ),
        )
        .limit(1);

      const row = rows[0];
      if (!row) {
        await this.audit.recordSecurityEvent({
          organizationId: tx.organizationId,
          actorUserId: tx.userId,
          action: "ANOMALOUS_RESOURCE_ACCESS",
          entityType: "financial_entry",
          entityId: baseEntryId,
          metadata: { contextId, reason: "INDEXED_BASE_ENTRY_NOT_FOUND" },
        });
        throw new ResourceNotFoundError(
          "Lançamento de receita base não encontrado.",
        );
      }

      if (row.contextId !== contextId) {
        await this.audit.recordSecurityEvent({
          organizationId: tx.organizationId,
          actorUserId: tx.userId,
          action: "ANOMALOUS_RESOURCE_ACCESS",
          entityType: "financial_entry",
          entityId: baseEntryId,
          metadata: {
            expenseContextId: contextId,
            targetContextId: row.contextId,
            reason: "CROSS_CONTEXT_INDEXATION_BLOCKED",
          },
        });
        throw new DomainInvariantError(
          "Despesas percentuais só podem ser vinculadas a receitas do mesmo contexto financeiro.",
          "INDEXED_TARGET_MUST_BE_INCOME",
        );
      }

      if (row.entryKind !== "INCOME") {
        throw new DomainInvariantError(
          "Despesas percentuais só podem ser vinculadas a receitas do mesmo contexto.",
          "INDEXED_TARGET_MUST_BE_INCOME",
        );
      }

      return { targetLabel: row.description };
    }

    if (spec.targetType === "RECURRENCE_RULE") {
      const baseRuleId = spec.baseRecurrenceRuleId;
      if (!baseRuleId) {
        throw new DomainInvariantError(
          "Selecione a regra de recorrência de receita base.",
          "INDEXED_TARGET_MUST_BE_INCOME",
        );
      }
      if (selfIds?.selfRuleId && baseRuleId === selfIds.selfRuleId) {
        throw new DomainInvariantError(
          "Uma recorrência não pode ser vinculada a si mesma.",
          "INDEXED_CYCLE_FORBIDDEN",
        );
      }

      const rows = await tx.db
        .select({
          id: recurrenceRules.id,
          contextId: recurrenceRules.contextId,
          entryKind: recurrenceRules.entryKind,
          description: recurrenceRules.description,
        })
        .from(recurrenceRules)
        .where(
          and(
            eq(recurrenceRules.organizationId, tx.organizationId),
            eq(recurrenceRules.id, baseRuleId),
          ),
        )
        .limit(1);

      const row = rows[0];
      if (!row) {
        await this.audit.recordSecurityEvent({
          organizationId: tx.organizationId,
          actorUserId: tx.userId,
          action: "ANOMALOUS_RESOURCE_ACCESS",
          entityType: "recurrence_rule",
          entityId: baseRuleId,
          metadata: { contextId, reason: "INDEXED_BASE_RULE_NOT_FOUND" },
        });
        throw new ResourceNotFoundError(
          "Regra de recorrência de receita base não encontrada.",
        );
      }

      if (row.contextId !== contextId) {
        await this.audit.recordSecurityEvent({
          organizationId: tx.organizationId,
          actorUserId: tx.userId,
          action: "ANOMALOUS_RESOURCE_ACCESS",
          entityType: "recurrence_rule",
          entityId: baseRuleId,
          metadata: {
            expenseContextId: contextId,
            targetContextId: row.contextId,
            reason: "CROSS_CONTEXT_INDEXATION_BLOCKED",
          },
        });
        throw new DomainInvariantError(
          "Despesas percentuais só podem ser vinculadas a receitas do mesmo contexto financeiro.",
          "INDEXED_TARGET_MUST_BE_INCOME",
        );
      }

      if (row.entryKind !== "INCOME") {
        throw new DomainInvariantError(
          "Despesas percentuais só podem ser vinculadas a receitas do mesmo contexto.",
          "INDEXED_TARGET_MUST_BE_INCOME",
        );
      }

      return { targetLabel: row.description };
    }

    // CATEGORY
    const baseCategoryId = spec.baseCategoryId;
    if (!baseCategoryId) {
      throw new DomainInvariantError(
        "Selecione a categoria de receita base.",
        "INDEXED_TARGET_MUST_BE_INCOME",
      );
    }

    const catRows = await tx.db
      .select({
        id: categories.id,
        contextId: categories.contextId,
        nature: categories.nature,
        name: categories.name,
      })
      .from(categories)
      .where(
        and(
          eq(categories.organizationId, tx.organizationId),
          eq(categories.id, baseCategoryId),
        ),
      )
      .limit(1);

    const cat = catRows[0];
    if (!cat) {
      await this.audit.recordSecurityEvent({
        organizationId: tx.organizationId,
        actorUserId: tx.userId,
        action: "ANOMALOUS_RESOURCE_ACCESS",
        entityType: "category",
        entityId: baseCategoryId,
        metadata: { contextId, reason: "INDEXED_BASE_CATEGORY_NOT_FOUND" },
      });
      throw new ResourceNotFoundError(
        "Categoria de receita base não encontrada.",
      );
    }

    if (cat.contextId !== contextId) {
      await this.audit.recordSecurityEvent({
        organizationId: tx.organizationId,
        actorUserId: tx.userId,
        action: "ANOMALOUS_RESOURCE_ACCESS",
        entityType: "category",
        entityId: baseCategoryId,
        metadata: {
          expenseContextId: contextId,
          targetContextId: cat.contextId,
          reason: "CROSS_CONTEXT_INDEXATION_BLOCKED",
        },
      });
      throw new DomainInvariantError(
        "Despesas percentuais só podem ser vinculadas a receitas do mesmo contexto financeiro.",
        "INDEXED_TARGET_MUST_BE_INCOME",
      );
    }

    if (cat.nature !== "INCOME") {
      throw new DomainInvariantError(
        "Despesas percentuais só podem ser vinculadas a categorias de receita do mesmo contexto.",
        "INDEXED_TARGET_MUST_BE_INCOME",
      );
    }

    if (spec.baseSubcategoryId) {
      const subRows = await tx.db
        .select({
          id: categories.id,
          contextId: categories.contextId,
          nature: categories.nature,
          parentId: categories.parentId,
          name: categories.name,
        })
        .from(categories)
        .where(
          and(
            eq(categories.organizationId, tx.organizationId),
            eq(categories.id, spec.baseSubcategoryId),
          ),
        )
        .limit(1);

      const sub = subRows[0];
      if (!sub || sub.contextId !== contextId) {
        throw new DomainInvariantError(
          "Subcategoria de receita base inválida para este contexto.",
          "INDEXED_TARGET_MUST_BE_INCOME",
        );
      }
      if (sub.nature !== "INCOME" || sub.parentId !== baseCategoryId) {
        throw new DomainInvariantError(
          "Subcategoria base deve pertencer à categoria de receita selecionada.",
          "INDEXED_TARGET_MUST_BE_INCOME",
        );
      }
      return { targetLabel: `${cat.name} > ${sub.name}` };
    }

    return { targetLabel: cat.name };
  }

  private async computeBaseAndOutcomeInTx(
    tx: TenantTransaction,
    params: {
      readonly contextId: string;
      readonly expenseCurrencyCode: string;
      readonly competenceDate: string;
      readonly indexation: ExpenseIndexationInput;
    },
  ): Promise<{
    readonly baseAmountMinor: bigint;
    readonly computedAmountMinor: bigint;
    readonly awaitingBaseRevenue: boolean;
    readonly contributors: PreviewIndexedExpenseContributorDto[];
    readonly warnings: FinancialWarning[];
  }> {
    const expenseCurrency = CurrencyRegistry.get(params.expenseCurrencyCode)
      .code;
    const yearMonth = params.competenceDate.slice(0, 7);
    const { from, to } = monthBounds(yearMonth);
    const idx = params.indexation;

    let candidateRevenues: (typeof financialEntries.$inferSelect)[] = [];

    if (idx.targetType === "ENTRY" && idx.baseEntryId) {
      candidateRevenues = await tx.db
        .select()
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            eq(financialEntries.contextId, params.contextId),
            eq(financialEntries.id, idx.baseEntryId),
            eq(financialEntries.entryKind, "INCOME"),
          ),
        );
    } else if (
      idx.targetType === "RECURRENCE_RULE" &&
      idx.baseRecurrenceRuleId
    ) {
      candidateRevenues = await tx.db
        .select()
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            eq(financialEntries.contextId, params.contextId),
            eq(financialEntries.entryKind, "INCOME"),
            notInArray(financialEntries.status, ["CANCELLED", "IGNORED"]),
            eq(financialEntries.recurrenceRuleId, idx.baseRecurrenceRuleId),
            gte(financialEntries.competenceDate, from),
            lte(financialEntries.competenceDate, to),
          ),
        );
    } else if (idx.targetType === "CATEGORY" && idx.baseCategoryId) {
      const catFilter = idx.baseSubcategoryId
        ? eq(financialEntries.subcategoryId, idx.baseSubcategoryId)
        : eq(financialEntries.categoryId, idx.baseCategoryId);

      candidateRevenues = await tx.db
        .select()
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            eq(financialEntries.contextId, params.contextId),
            eq(financialEntries.entryKind, "INCOME"),
            notInArray(financialEntries.status, ["CANCELLED", "IGNORED"]),
            catFilter,
            gte(financialEntries.competenceDate, from),
            lte(financialEntries.competenceDate, to),
          ),
        );
    }

    let baseAmountMinor = 0n;
    const contributors: PreviewIndexedExpenseContributorDto[] = [];
    const warnings: FinancialWarning[] = [];

    for (const rev of candidateRevenues) {
      const originalContrib = resolveRevenueEntryBaseContributionMinor({
        entryKind: rev.entryKind,
        status: rev.status,
        plannedAmountMinor: rev.plannedAmountMinor,
        settledAmountMinor: rev.settledAmountMinor,
      });

      const revCurrency = rev.currencyCode.trim();
      let convertedContrib = originalContrib;

      if (originalContrib > 0n && revCurrency !== expenseCurrency) {
        try {
          const resolved = await this.currencyService.resolveRateInTx(
            tx,
            revCurrency,
            expenseCurrency,
            rev.competenceDate,
          );
          convertedContrib = convertMoney(
            Money.fromMinor(originalContrib, revCurrency),
            expenseCurrency,
            ExchangeRate.of(revCurrency, expenseCurrency, resolved.rate),
          ).amountMinor;
        } catch (err) {
          if (
            err instanceof DomainInvariantError &&
            err.code === "EXCHANGE_RATE_NOT_FOUND"
          ) {
            convertedContrib = 0n;
            warnings.push({
              code: "FX_RATE_MISSING",
              message:
                `Cotação ausente para ${revCurrency}/${expenseCurrency} na competência ${rev.competenceDate} ao calcular despesa indexada ("${rev.description}"). Cadastre a taxa em Moedas e Cotações.`,
              contextId: params.contextId,
              currencyCode: expenseCurrency,
              metadata: {
                fromCurrencyCode: revCurrency,
                toCurrencyCode: expenseCurrency,
                referenceDate: rev.competenceDate,
                scope: "OBLIGATION",
                unconvertedAmountOriginalMinor: Number(originalContrib),
                entryId: rev.id,
              },
            });
          } else {
            throw err;
          }
        }
      }

      baseAmountMinor += convertedContrib;
      contributors.push({
        entryId: rev.id,
        description: rev.description,
        status: rev.status as PreviewIndexedExpenseContributorDto["status"],
        competenceDate: rev.competenceDate,
        originalMinor: Number(originalContrib),
        originalCurrencyCode: revCurrency,
        contributionInExpenseCurrencyMinor: Number(convertedContrib),
      });
    }

    const computedAmountMinor = computeIndexedExpenseAmountMinor(
      baseAmountMinor,
      idx.percentageBps,
    );

    return {
      baseAmountMinor,
      computedAmountMinor,
      awaitingBaseRevenue: baseAmountMinor === 0n,
      contributors,
      warnings,
    };
  }

  async validateAndComputeForEntryInTx(
    tx: TenantTransaction,
    params: {
      readonly contextId: string;
      readonly entryKind: "INCOME" | "EXPENSE";
      readonly currencyCode: string;
      readonly competenceDate: string;
      readonly indexation: ExpenseIndexationInput;
      readonly selfEntryId?: string;
    },
  ): Promise<ComputedEntryIndexationResult> {
    if (params.entryKind !== "EXPENSE") {
      throw new DomainInvariantError(
        "Apenas despesas podem ser vinculadas a percentual sobre receita.",
        "INDEXED_TARGET_MUST_BE_INCOME",
      );
    }

    await this.validateAndResolveTargetInTx(
      tx,
      params.contextId,
      params.indexation,
      { selfEntryId: params.selfEntryId },
    );

    const calc = await this.computeBaseAndOutcomeInTx(tx, {
      contextId: params.contextId,
      expenseCurrencyCode: params.currencyCode,
      competenceDate: params.competenceDate,
      indexation: params.indexation,
    });

    const warnings = [...calc.warnings];
    if (calc.awaitingBaseRevenue) {
      warnings.push({
        code: "INDEXED_EXPENSE_ZERO_BASE",
        message:
          "Aguardando receita base no mês: valor calculado inicializado em R$ 0,00.",
        contextId: params.contextId,
        currencyCode: CurrencyRegistry.get(params.currencyCode).code,
      });
    }

    return {
      baseAmountMinor: calc.baseAmountMinor,
      computedAmountMinor: calc.computedAmountMinor,
      awaitingBaseRevenue: calc.awaitingBaseRevenue,
      warnings,
    };
  }

  async computeRecurrenceDefaultAmountInTx(
    tx: TenantTransaction,
    params: {
      readonly contextId: string;
      readonly currencyCode: string;
      readonly referenceDate: string;
      readonly indexation: RecurrenceIndexationInput;
    },
  ): Promise<bigint> {
    const expCurrency = CurrencyRegistry.get(params.currencyCode).code;
    if (
      params.indexation.targetType === "RECURRENCE_RULE" &&
      params.indexation.baseRecurrenceRuleId
    ) {
      const baseRows = await tx.db
        .select({
          defaultAmountMinor: recurrenceRules.defaultAmountMinor,
          currencyCode: recurrenceRules.currencyCode,
        })
        .from(recurrenceRules)
        .where(
          and(
            eq(recurrenceRules.organizationId, tx.organizationId),
            eq(recurrenceRules.contextId, params.contextId),
            eq(recurrenceRules.id, params.indexation.baseRecurrenceRuleId),
          ),
        )
        .limit(1);
      const baseRule = baseRows[0];
      if (!baseRule) return 0n;

      let baseMinor = baseRule.defaultAmountMinor;
      const baseCur = baseRule.currencyCode.trim();
      if (baseMinor > 0n && baseCur !== expCurrency) {
        try {
          const resolved = await this.currencyService.resolveRateInTx(
            tx,
            baseCur,
            expCurrency,
            params.referenceDate,
          );
          baseMinor = convertMoney(
            Money.fromMinor(baseMinor, baseCur),
            expCurrency,
            ExchangeRate.of(baseCur, expCurrency, resolved.rate),
          ).amountMinor;
        } catch (err) {
          if (
            err instanceof DomainInvariantError &&
            err.code === "EXCHANGE_RATE_NOT_FOUND"
          ) {
            baseMinor = 0n;
          } else {
            throw err;
          }
        }
      }
      return computeIndexedExpenseAmountMinor(
        baseMinor,
        params.indexation.percentageBps,
      );
    }

    const calc = await this.computeBaseAndOutcomeInTx(tx, {
      contextId: params.contextId,
      expenseCurrencyCode: expCurrency,
      competenceDate: params.referenceDate,
      indexation: {
        percentageBps: params.indexation.percentageBps,
        targetType: "CATEGORY",
        baseCategoryId: params.indexation.baseCategoryId,
        baseSubcategoryId: params.indexation.baseSubcategoryId,
      },
    });
    return calc.computedAmountMinor;
  }

  async syncIndexedRecurrenceDefaultsInTx(
    tx: TenantTransaction,
    contextId: string,
    baseRuleIds?: readonly string[],
  ): Promise<void> {
    const conds = [
      eq(recurrenceRules.organizationId, tx.organizationId),
      eq(recurrenceRules.contextId, contextId),
      eq(recurrenceRules.amountMode, "PERCENTAGE_OF_REVENUE"),
      eq(recurrenceRules.indexTargetType, "RECURRENCE_RULE"),
    ];
    if (baseRuleIds && baseRuleIds.length > 0) {
      conds.push(
        inArray(recurrenceRules.indexBaseRecurrenceRuleId, [...baseRuleIds]),
      );
    }

    const depRules = await tx.db
      .select()
      .from(recurrenceRules)
      .where(and(...conds))
      .orderBy(recurrenceRules.id)
      .for("update");

    if (depRules.length === 0) return;
    const today = await this.getContextTodayInTx(tx, contextId);
    const now = this.clock.now();

    for (const dep of depRules) {
      if (!dep.indexPercentageBps || !dep.indexBaseRecurrenceRuleId) continue;
      const nextDefault = await this.computeRecurrenceDefaultAmountInTx(tx, {
        contextId,
        currencyCode: dep.currencyCode.trim(),
        referenceDate: today,
        indexation: {
          percentageBps: dep.indexPercentageBps,
          targetType: "RECURRENCE_RULE",
          baseRecurrenceRuleId: dep.indexBaseRecurrenceRuleId,
        },
      });
      if (nextDefault !== dep.defaultAmountMinor) {
        await tx.db
          .update(recurrenceRules)
          .set({
            defaultAmountMinor: nextDefault,
            updatedAt: now,
          })
          .where(eq(recurrenceRules.id, dep.id));
      }
    }
  }

  async recalculateForCurrencyRateChangeInTx(
    tx: TenantTransaction,
    rateDate: string,
  ): Promise<FinancialWarning[]> {
    const monthStart = `${rateDate.slice(0, 7)}-01`;
    const openIndexed = await tx.db
      .select()
      .from(financialEntries)
      .where(
        and(
          eq(financialEntries.organizationId, tx.organizationId),
          eq(financialEntries.amountMode, "PERCENTAGE_OF_REVENUE"),
          inArray(financialEntries.status, ["PLANNED", "PENDING"]),
          gte(financialEntries.competenceDate, monthStart),
        ),
      )
      .orderBy(financialEntries.id)
      .for("update");

    if (openIndexed.length === 0) return [];
    const now = this.clock.now();
    const warnings: FinancialWarning[] = [];

    for (const exp of openIndexed) {
      if (!exp.indexPercentageBps || !exp.indexTargetType) continue;
      const calc = await this.computeBaseAndOutcomeInTx(tx, {
        contextId: exp.contextId,
        expenseCurrencyCode: exp.currencyCode.trim(),
        competenceDate: exp.competenceDate,
        indexation: {
          percentageBps: exp.indexPercentageBps,
          targetType: exp
            .indexTargetType as ExpenseIndexationInput["targetType"],
          baseEntryId: exp.indexBaseEntryId,
          baseRecurrenceRuleId: exp.indexBaseRecurrenceRuleId,
          baseCategoryId: exp.indexBaseCategoryId,
          baseSubcategoryId: exp.indexBaseSubcategoryId,
        },
      });
      warnings.push(...calc.warnings);

      if (
        exp.plannedAmountMinor !== calc.computedAmountMinor ||
        exp.lastComputedBaseMinor !== calc.baseAmountMinor ||
        exp.lastComputedAt === null
      ) {
        await tx.db
          .update(financialEntries)
          .set({
            plannedAmountMinor: calc.computedAmountMinor,
            lastComputedBaseMinor: calc.baseAmountMinor,
            lastComputedAt: now,
            updatedAt: now,
          })
          .where(eq(financialEntries.id, exp.id));
      }
    }

    return warnings;
  }

  async previewIndexedExpense(
    organizationId: string,
    userId: string,
    contextId: string,
    input: PreviewIndexedExpenseRequest,
  ): Promise<PreviewIndexedExpenseResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.requirePreviewPermissionInTx(tx, contextId);

      const { targetLabel } = await this.validateAndResolveTargetInTx(
        tx,
        contextId,
        input.indexation,
      );

      const calc = await this.computeBaseAndOutcomeInTx(tx, {
        contextId,
        expenseCurrencyCode: input.currencyCode,
        competenceDate: input.competenceDate,
        indexation: input.indexation,
      });

      const warnings = [...calc.warnings];
      if (calc.awaitingBaseRevenue) {
        warnings.push({
          code: "INDEXED_EXPENSE_ZERO_BASE",
          message: `Aguardando receita base no mês (${
            formatYearMonthLabelPT(input.competenceDate.slice(0, 7))
          }).`,
          contextId,
          currencyCode: CurrencyRegistry.get(input.currencyCode).code,
        });
      }

      return {
        percentageBps: input.indexation.percentageBps,
        baseAmountMinor: Number(calc.baseAmountMinor),
        computedAmountMinor: Number(calc.computedAmountMinor),
        targetLabel,
        formulaLabelPT: formatIndexedFormulaLabelPT(
          input.indexation.percentageBps,
          targetLabel,
        ),
        awaitingBaseRevenue: calc.awaitingBaseRevenue,
        contributors: calc.contributors,
        warnings,
      };
    });
  }

  async recalculateForRevenueMutationInTx(
    tx: TenantTransaction,
    scopes: readonly RevenueAffectedScope[],
    options?: { readonly triggerEntryId?: string | null },
  ): Promise<FinancialWarning[]> {
    if (scopes.length === 0) return [];

    // Group affected targets and scopes by contextId
    const byContext = new Map<
      string,
      {
        scopes: RevenueAffectedScope[];
        entryIds: Set<string>;
        months: Set<string>;
        ruleIds: Set<string>;
        categoryIds: Set<string>;
        subcategoryIds: Set<string>;
      }
    >();

    for (const s of scopes) {
      let bag = byContext.get(s.contextId);
      if (!bag) {
        bag = {
          scopes: [],
          entryIds: new Set(),
          months: new Set(),
          ruleIds: new Set(),
          categoryIds: new Set(),
          subcategoryIds: new Set(),
        };
        byContext.set(s.contextId, bag);
      }
      bag.scopes.push(s);
      if (s.yearMonth) bag.months.add(s.yearMonth);
      if (s.entryId) bag.entryIds.add(s.entryId);
      if (s.recurrenceRuleId) bag.ruleIds.add(s.recurrenceRuleId);
      if (s.categoryId) bag.categoryIds.add(s.categoryId);
      if (s.subcategoryId) bag.subcategoryIds.add(s.subcategoryId);
    }

    const allWarnings: FinancialWarning[] = [];
    const now = this.clock.now();

    for (const [contextId, bag] of byContext) {
      const targetMatchers = [];
      if (bag.entryIds.size > 0) {
        targetMatchers.push(
          inArray(financialEntries.indexBaseEntryId, [...bag.entryIds]),
        );
      }
      if (bag.ruleIds.size > 0) {
        targetMatchers.push(
          inArray(
            financialEntries.indexBaseRecurrenceRuleId,
            [...bag.ruleIds],
          ),
        );
      }
      if (bag.categoryIds.size > 0) {
        targetMatchers.push(
          inArray(financialEntries.indexBaseCategoryId, [...bag.categoryIds]),
        );
      }
      if (bag.subcategoryIds.size > 0) {
        targetMatchers.push(
          inArray(
            financialEntries.indexBaseSubcategoryId,
            [...bag.subcategoryIds],
          ),
        );
      }

      if (targetMatchers.length === 0) continue;

      const candidateRows = await tx.db
        .select()
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            eq(financialEntries.contextId, contextId),
            eq(financialEntries.amountMode, "PERCENTAGE_OF_REVENUE"),
            notInArray(financialEntries.status, ["CANCELLED", "IGNORED"]),
            or(...targetMatchers),
          ),
        )
        .orderBy(financialEntries.id)
        .for("update");

      const impactedRows = candidateRows.filter((exp) =>
        bag.scopes.some((s) => scopeMatchesExpense(s, exp))
      );

      for (const exp of impactedRows) {
        if (!exp.indexPercentageBps || !exp.indexTargetType) continue;

        const indexationInput: ExpenseIndexationInput = {
          percentageBps: exp.indexPercentageBps,
          targetType: exp
            .indexTargetType as ExpenseIndexationInput["targetType"],
          baseEntryId: exp.indexBaseEntryId,
          baseRecurrenceRuleId: exp.indexBaseRecurrenceRuleId,
          baseCategoryId: exp.indexBaseCategoryId,
          baseSubcategoryId: exp.indexBaseSubcategoryId,
        };

        const calc = await this.computeBaseAndOutcomeInTx(tx, {
          contextId,
          expenseCurrencyCode: exp.currencyCode.trim(),
          competenceDate: exp.competenceDate,
          indexation: indexationInput,
        });

        allWarnings.push(...calc.warnings);

        const evaluation = evaluatePostPaymentDivergence({
          status: exp.status,
          plannedAmountMinor: exp.plannedAmountMinor,
          settledAmountMinor: exp.settledAmountMinor,
          theoreticalAmountMinor: calc.computedAmountMinor,
        });

        if (!evaluation.isFrozen) {
          const prevPlanned = exp.plannedAmountMinor;
          if (
            prevPlanned !== calc.computedAmountMinor ||
            exp.lastComputedBaseMinor !== calc.baseAmountMinor ||
            exp.lastComputedAt === null
          ) {
            await tx.db
              .update(financialEntries)
              .set({
                plannedAmountMinor: calc.computedAmountMinor,
                lastComputedBaseMinor: calc.baseAmountMinor,
                lastComputedAt: now,
                updatedAt: now,
              })
              .where(eq(financialEntries.id, exp.id));
          }

          // Auto-resolve any stale OPEN divergence if it exists
          await tx.db
            .update(indexedExpenseDivergences)
            .set({
              status: "AUTO_RESOLVED",
              resolutionNotes:
                "Despesa voltou a ficar em aberto e foi recalculada automaticamente.",
              resolvedByUserId: tx.userId,
              resolvedAt: now,
              updatedAt: now,
            })
            .where(
              and(
                eq(indexedExpenseDivergences.organizationId, tx.organizationId),
                eq(indexedExpenseDivergences.expenseEntryId, exp.id),
                eq(indexedExpenseDivergences.status, "OPEN"),
              ),
            );

          if (
            calc.baseAmountMinor === 0n &&
            (prevPlanned > 0n || calc.contributors.length === 0)
          ) {
            allWarnings.push({
              code: "INDEXED_EXPENSE_ZERO_BASE",
              message:
                `A despesa "${exp.description}" foi recalculada para R$ 0,00 por ausência de receita base ativa em ${
                  formatYearMonthLabelPT(exp.competenceDate.slice(0, 7))
                }. Revise ou cancele a obrigação se necessário.`,
              contextId,
              currencyCode: exp.currencyCode.trim(),
              metadata: {
                expenseEntryId: exp.id,
                competenceDate: exp.competenceDate,
              },
            });
          }
          continue;
        }

        // Frozen expense (SETTLED or PARTIALLY_SETTLED) -> NEVER modify settled/planned amounts!
        const existingOpenRows = await tx.db
          .select()
          .from(indexedExpenseDivergences)
          .where(
            and(
              eq(indexedExpenseDivergences.organizationId, tx.organizationId),
              eq(indexedExpenseDivergences.expenseEntryId, exp.id),
              eq(indexedExpenseDivergences.status, "OPEN"),
            ),
          )
          .for("update")
          .limit(1);

        const existingOpen = existingOpenRows[0];

        if (evaluation.hasDivergence) {
          if (existingOpen) {
            await tx.db
              .update(indexedExpenseDivergences)
              .set({
                triggerEntryId: options?.triggerEntryId ??
                  existingOpen.triggerEntryId,
                percentageBps: exp.indexPercentageBps,
                computedBaseMinor: calc.baseAmountMinor,
                paidAmountMinor: exp.settledAmountMinor,
                previousPlannedAmountMinor: exp.plannedAmountMinor,
                theoreticalAmountMinor: calc.computedAmountMinor,
                differenceMinor: evaluation.differenceMinor,
                updatedAt: now,
              })
              .where(eq(indexedExpenseDivergences.id, existingOpen.id));
          } else {
            const divId = generateUuidV7();
            await tx.db.insert(indexedExpenseDivergences).values({
              id: divId,
              organizationId: tx.organizationId,
              contextId,
              expenseEntryId: exp.id,
              triggerEntryId: options?.triggerEntryId ?? null,
              currencyCode: exp.currencyCode.trim(),
              percentageBps: exp.indexPercentageBps,
              computedBaseMinor: calc.baseAmountMinor,
              paidAmountMinor: exp.settledAmountMinor,
              previousPlannedAmountMinor: exp.plannedAmountMinor,
              theoreticalAmountMinor: calc.computedAmountMinor,
              differenceMinor: evaluation.differenceMinor,
              status: "OPEN",
              detectedAt: now,
              updatedAt: now,
            });
          }

          const message = formatPostPaymentDivergenceMessagePT({
            expenseDescription: exp.description,
            competenceYearMonth: exp.competenceDate.slice(0, 7),
            currencyCode: exp.currencyCode.trim(),
            percentageBps: exp.indexPercentageBps,
            referenceAmountMinor: evaluation.referenceAmountMinor,
            theoreticalAmountMinor: calc.computedAmountMinor,
            differenceMinor: evaluation.differenceMinor,
          });

          await this.audit.log(tx, {
            contextId,
            action: "INDEXED_EXPENSE_DIVERGENCE_DETECTED",
            entityType: "financial_entry",
            entityId: exp.id,
            afterState: {
              paidAmountMinor: Number(exp.settledAmountMinor),
              theoreticalAmountMinor: Number(calc.computedAmountMinor),
              differenceMinor: Number(evaluation.differenceMinor),
              computedBaseMinor: Number(calc.baseAmountMinor),
            },
          });

          allWarnings.push({
            code: "INDEXED_EXPENSE_POST_PAYMENT_DIVERGENCE",
            message,
            contextId,
            currencyCode: exp.currencyCode.trim(),
            metadata: {
              expenseEntryId: exp.id,
              paidAmountMinor: Number(exp.settledAmountMinor),
              theoreticalAmountMinor: Number(calc.computedAmountMinor),
              differenceMinor: Number(evaluation.differenceMinor),
            },
          });
        } else if (existingOpen) {
          await tx.db
            .update(indexedExpenseDivergences)
            .set({
              status: "AUTO_RESOLVED",
              theoreticalAmountMinor: calc.computedAmountMinor,
              computedBaseMinor: calc.baseAmountMinor,
              differenceMinor: 0n,
              resolutionNotes:
                "Valor calculado voltou a coincidir com o valor liquidado.",
              resolvedByUserId: tx.userId,
              resolvedAt: now,
              updatedAt: now,
            })
            .where(eq(indexedExpenseDivergences.id, existingOpen.id));
        }
      }
    }

    return allWarnings;
  }

  async resolveExpenseReverseInTx(
    tx: TenantTransaction,
    entryId: string,
  ): Promise<FinancialWarning[]> {
    const rows = await tx.db
      .select()
      .from(financialEntries)
      .where(
        and(
          eq(financialEntries.organizationId, tx.organizationId),
          eq(financialEntries.id, entryId),
        ),
      )
      .limit(1);

    const exp = rows[0];
    if (
      !exp ||
      exp.amountMode !== "PERCENTAGE_OF_REVENUE" ||
      !exp.indexPercentageBps ||
      !exp.indexTargetType
    ) {
      return [];
    }

    const now = this.clock.now();
    if (exp.status === "PENDING" || exp.status === "PLANNED") {
      const calc = await this.computeBaseAndOutcomeInTx(tx, {
        contextId: exp.contextId,
        expenseCurrencyCode: exp.currencyCode.trim(),
        competenceDate: exp.competenceDate,
        indexation: {
          percentageBps: exp.indexPercentageBps,
          targetType: exp
            .indexTargetType as ExpenseIndexationInput["targetType"],
          baseEntryId: exp.indexBaseEntryId,
          baseRecurrenceRuleId: exp.indexBaseRecurrenceRuleId,
          baseCategoryId: exp.indexBaseCategoryId,
          baseSubcategoryId: exp.indexBaseSubcategoryId,
        },
      });

      await tx.db
        .update(financialEntries)
        .set({
          plannedAmountMinor: calc.computedAmountMinor,
          lastComputedBaseMinor: calc.baseAmountMinor,
          lastComputedAt: now,
          updatedAt: now,
        })
        .where(eq(financialEntries.id, exp.id));

      await tx.db
        .update(indexedExpenseDivergences)
        .set({
          status: "AUTO_RESOLVED",
          resolutionNotes:
            "Estorno devolveu a despesa para em aberto; valor recalculado automaticamente.",
          resolvedByUserId: tx.userId,
          resolvedAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(indexedExpenseDivergences.organizationId, tx.organizationId),
            eq(indexedExpenseDivergences.expenseEntryId, exp.id),
            eq(indexedExpenseDivergences.status, "OPEN"),
          ),
        );

      return calc.warnings;
    } else if (exp.status === "CANCELLED") {
      await tx.db
        .update(indexedExpenseDivergences)
        .set({
          status: "AUTO_RESOLVED",
          differenceMinor: 0n,
          resolutionNotes:
            "Estorno com cancelamento encerrou a despesa; divergência resolvida automaticamente.",
          resolvedByUserId: tx.userId,
          resolvedAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(indexedExpenseDivergences.organizationId, tx.organizationId),
            eq(indexedExpenseDivergences.expenseEntryId, exp.id),
            eq(indexedExpenseDivergences.status, "OPEN"),
          ),
        );
      return [];
    }

    return [];
  }

  async listDivergences(
    organizationId: string,
    userId: string,
    contextId: string,
    query: ListIndexedDivergencesQuery,
  ): Promise<IndexedExpenseDivergenceDto[]> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireContextPermission(tx, contextId, "entry:read");

      const conds = [
        eq(indexedExpenseDivergences.organizationId, tx.organizationId),
        eq(indexedExpenseDivergences.contextId, contextId),
      ];
      if (query.status === "OPEN") {
        conds.push(eq(indexedExpenseDivergences.status, "OPEN"));
      }

      const rows = await tx.db
        .select()
        .from(indexedExpenseDivergences)
        .where(and(...conds))
        .orderBy(desc(indexedExpenseDivergences.detectedAt));

      if (rows.length === 0) return [];

      const entryIds = [...new Set(rows.map((r) => r.expenseEntryId))];
      const expRows = await tx.db
        .select()
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            inArray(financialEntries.id, entryIds),
          ),
        );
      const expMap = new Map(expRows.map((e) => [e.id, e]));
      const labelMap = await this.resolveEntryTargetLabelsMapInTx(tx, expRows);

      return rows.map((r) =>
        this.toDivergenceDto(
          r,
          expMap.get(r.expenseEntryId) ?? null,
          labelMap.get(r.expenseEntryId) ?? "Receita vinculada",
        )
      );
    });
  }

  async createComplementFromDivergence(
    organizationId: string,
    userId: string,
    divergenceId: string,
    input: CreateComplementFromDivergenceRequest,
  ): Promise<CreateComplementFromDivergenceResponse> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const divRows = await tx.db
        .select()
        .from(indexedExpenseDivergences)
        .where(
          and(
            eq(indexedExpenseDivergences.organizationId, tx.organizationId),
            eq(indexedExpenseDivergences.id, divergenceId),
          ),
        )
        .for("update")
        .limit(1);

      const div = divRows[0];
      if (!div) {
        await this.audit.recordSecurityEvent({
          organizationId: tx.organizationId,
          actorUserId: tx.userId,
          action: "ANOMALOUS_RESOURCE_ACCESS",
          entityType: "indexed_expense_divergence",
          entityId: divergenceId,
        });
        throw new ResourceNotFoundError(
          "Divergência de despesa indexada não encontrada.",
        );
      }

      await this.authz.requireContextPermission(
        tx,
        div.contextId,
        "entry:create",
      );

      const ctxRows = await tx.db
        .select({ status: financialContexts.status })
        .from(financialContexts)
        .where(
          and(
            eq(financialContexts.id, div.contextId),
            eq(financialContexts.organizationId, tx.organizationId),
          ),
        )
        .limit(1);

      if (ctxRows[0]?.status === "ARCHIVED") {
        throw new DomainInvariantError(
          "Contextos arquivados não aceitam criação de despesa complementar.",
          "CONTEXT_ARCHIVED",
        );
      }

      if (div.status !== "OPEN") {
        throw new DomainInvariantError(
          "Esta divergência já foi resolvida anteriormente.",
          "INDEXED_DIVERGENCE_ALREADY_RESOLVED",
        );
      }

      if (div.differenceMinor <= 0n) {
        throw new DomainInvariantError(
          "Apenas divergências com diferença positiva permitem gerar despesa complementar. Para pagamento a maior, utilize o estorno.",
          "BUSINESS_RULE_VIOLATION",
        );
      }

      const expRows = await tx.db
        .select()
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            eq(financialEntries.id, div.expenseEntryId),
          ),
        )
        .for("update")
        .limit(1);

      const originalExp = expRows[0];
      if (!originalExp) {
        throw new ResourceNotFoundError(
          "Despesa de origem da divergência não encontrada.",
        );
      }

      const today = await this.getContextTodayInTx(tx, div.contextId);
      const compDate = input.competenceDate ?? originalExp.competenceDate;
      const dueDate = input.dueDate ?? today;
      const descText = input.description ??
        `Complemento: ${originalExp.description}`;
      const compId = generateUuidV7();
      const now = this.clock.now();
      let compSubcategoryId = originalExp.subcategoryId;
      if (compSubcategoryId) {
        const conflict = await findSubcategoryMonthConflictInTx(tx, {
          contextId: div.contextId,
          entryKind: "EXPENSE",
          subcategoryId: compSubcategoryId,
          competenceMonth: compDate.slice(0, 7),
          lockRows: true,
        });
        if (conflict) {
          compSubcategoryId = null;
        }
      }

      const cycleCheck = this.closedCycleGuard
        ? await this.closedCycleGuard.assertPeriodWritable(tx, {
          contextId: div.contextId,
          competenceDate: compDate,
          entityType: "financial_entry",
          entityId: compId,
          actionSummary: "Criação de despesa complementar por divergência",
          afterState: {
            plannedAmountMinor: Number(div.differenceMinor),
            divergenceId,
          },
        })
        : { isClosedCycle: false, cycleId: null };

      const [compEntry] = await tx.db
        .insert(financialEntries)
        .values({
          id: compId,
          organizationId: tx.organizationId,
          contextId: div.contextId,
          entryKind: "EXPENSE",
          originType: "MANUAL",
          description: descText,
          notes: input.notes ??
            `Despesa complementar gerada automaticamente a partir de divergência pós-pagamento de "${originalExp.description}".`,
          currencyCode: originalExp.currencyCode.trim(),
          plannedAmountMinor: div.differenceMinor,
          settledAmountMinor: 0n,
          categoryId: originalExp.categoryId,
          subcategoryId: compSubcategoryId,
          costCenterId: originalExp.costCenterId,
          expectedAccountId: originalExp.expectedAccountId,
          competenceDate: compDate,
          dueDate,
          status: "PENDING",
          dreEligible: true,
          annualCycleId: cycleCheck.cycleId,
          amountMode: "FIXED",
          createdByUserId: tx.userId,
        })
        .returning();

      const [updatedDiv] = await tx.db
        .update(indexedExpenseDivergences)
        .set({
          status: "COMPLEMENT_CREATED",
          complementaryEntryId: compEntry.id,
          resolvedByUserId: tx.userId,
          resolvedAt: now,
          updatedAt: now,
        })
        .where(eq(indexedExpenseDivergences.id, div.id))
        .returning();

      await this.audit.log(tx, {
        contextId: div.contextId,
        action: "INDEXED_EXPENSE_COMPLEMENT_CREATED",
        entityType: "indexed_expense_divergence",
        entityId: div.id,
        afterState: {
          complementaryEntryId: compEntry.id,
          amountMinor: Number(div.differenceMinor),
        },
      });

      const [enrichedEntry] = await this.enrichEntryDtosInTx(
        tx,
        [compEntry],
        today,
      );
      const labelMap = await this.resolveEntryTargetLabelsMapInTx(tx, [
        originalExp,
      ]);

      return {
        divergence: this.toDivergenceDto(
          updatedDiv,
          originalExp,
          labelMap.get(originalExp.id) ?? "Receita vinculada",
        ),
        complementaryEntry: enrichedEntry,
      };
    });
  }

  async dismissDivergence(
    organizationId: string,
    userId: string,
    divergenceId: string,
    input: DismissIndexedDivergenceRequest,
  ): Promise<IndexedExpenseDivergenceDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const divRows = await tx.db
        .select()
        .from(indexedExpenseDivergences)
        .where(
          and(
            eq(indexedExpenseDivergences.organizationId, tx.organizationId),
            eq(indexedExpenseDivergences.id, divergenceId),
          ),
        )
        .for("update")
        .limit(1);

      const div = divRows[0];
      if (!div) {
        await this.audit.recordSecurityEvent({
          organizationId: tx.organizationId,
          actorUserId: tx.userId,
          action: "ANOMALOUS_RESOURCE_ACCESS",
          entityType: "indexed_expense_divergence",
          entityId: divergenceId,
        });
        throw new ResourceNotFoundError(
          "Divergência de despesa indexada não encontrada.",
        );
      }

      await this.authz.requireContextPermission(
        tx,
        div.contextId,
        "entry:update",
      );

      if (div.status !== "OPEN") {
        throw new DomainInvariantError(
          "Esta divergência já foi resolvida anteriormente.",
          "INDEXED_DIVERGENCE_ALREADY_RESOLVED",
        );
      }

      const now = this.clock.now();
      const [updated] = await tx.db
        .update(indexedExpenseDivergences)
        .set({
          status: "DISMISSED",
          resolutionNotes: input.resolutionNotes ?? null,
          resolvedByUserId: tx.userId,
          resolvedAt: now,
          updatedAt: now,
        })
        .where(eq(indexedExpenseDivergences.id, div.id))
        .returning();

      await this.audit.log(tx, {
        contextId: div.contextId,
        action: "INDEXED_EXPENSE_DIVERGENCE_DISMISSED",
        entityType: "indexed_expense_divergence",
        entityId: div.id,
        afterState: { resolutionNotes: input.resolutionNotes ?? null },
      });

      const expRows = await tx.db
        .select()
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            eq(financialEntries.id, div.expenseEntryId),
          ),
        )
        .limit(1);
      const labelMap = await this.resolveEntryTargetLabelsMapInTx(tx, expRows);

      return this.toDivergenceDto(
        updated,
        expRows[0] ?? null,
        labelMap.get(div.expenseEntryId) ?? "Receita vinculada",
      );
    });
  }

  private toDivergenceDto(
    row: typeof indexedExpenseDivergences.$inferSelect,
    exp: typeof financialEntries.$inferSelect | null,
    targetLabel: string,
  ): IndexedExpenseDivergenceDto {
    return {
      id: row.id,
      organizationId: row.organizationId,
      contextId: row.contextId,
      expenseEntryId: row.expenseEntryId,
      expenseDescription: exp?.description ?? "Despesa indexada",
      expenseStatus: (exp?.status ??
        "SETTLED") as IndexedExpenseDivergenceDto["expenseStatus"],
      expenseCompetenceDate: exp?.competenceDate ??
        row.detectedAt.toISOString().slice(0, 10),
      expenseSettlementDate: exp?.lastSettlementDate ?? null,
      triggerEntryId: row.triggerEntryId,
      currencyCode: row.currencyCode.trim(),
      percentageBps: row.percentageBps,
      formulaLabelPT: formatIndexedFormulaLabelPT(
        row.percentageBps,
        targetLabel,
      ),
      computedBaseMinor: Number(row.computedBaseMinor),
      paidAmountMinor: Number(row.paidAmountMinor),
      previousPlannedAmountMinor: Number(row.previousPlannedAmountMinor),
      theoreticalAmountMinor: Number(row.theoreticalAmountMinor),
      differenceMinor: Number(row.differenceMinor),
      status: row.status as IndexedExpenseDivergenceDto["status"],
      complementaryEntryId: row.complementaryEntryId,
      resolutionNotes: row.resolutionNotes,
      resolvedByUserId: row.resolvedByUserId,
      resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
      detectedAt: row.detectedAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async resolveEntryTargetLabelsMapInTx(
    tx: TenantTransaction,
    rows: readonly (typeof financialEntries.$inferSelect)[],
  ): Promise<Map<string, string>> {
    const indexed = rows.filter((r) =>
      r.amountMode === "PERCENTAGE_OF_REVENUE"
    );
    const result = new Map<string, string>();
    if (indexed.length === 0) return result;

    const entryIds = [
      ...new Set(
        indexed.map((r) => r.indexBaseEntryId).filter((v): v is string =>
          Boolean(v)
        ),
      ),
    ];
    const ruleIds = [
      ...new Set(
        indexed.map((r) => r.indexBaseRecurrenceRuleId).filter((
          v,
        ): v is string => Boolean(v)),
      ),
    ];
    const catIds = [
      ...new Set(
        indexed.flatMap((r) =>
          [r.indexBaseCategoryId, r.indexBaseSubcategoryId].filter((
            v,
          ): v is string => Boolean(v))
        ),
      ),
    ];

    const entryMap = new Map<string, string>();
    if (entryIds.length > 0) {
      const eRows = await tx.db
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
      for (const e of eRows) entryMap.set(e.id, e.description);
    }

    const ruleMap = new Map<string, string>();
    if (ruleIds.length > 0) {
      const rRows = await tx.db
        .select({
          id: recurrenceRules.id,
          description: recurrenceRules.description,
        })
        .from(recurrenceRules)
        .where(
          and(
            eq(recurrenceRules.organizationId, tx.organizationId),
            inArray(recurrenceRules.id, ruleIds),
          ),
        );
      for (const r of rRows) ruleMap.set(r.id, r.description);
    }

    const catMap = new Map<string, string>();
    if (catIds.length > 0) {
      const cRows = await tx.db
        .select({ id: categories.id, name: categories.name })
        .from(categories)
        .where(
          and(
            eq(categories.organizationId, tx.organizationId),
            inArray(categories.id, catIds),
          ),
        );
      for (const c of cRows) catMap.set(c.id, c.name);
    }

    for (const r of indexed) {
      let label = "Receita vinculada";
      if (r.indexTargetType === "ENTRY" && r.indexBaseEntryId) {
        label = entryMap.get(r.indexBaseEntryId) ?? label;
      } else if (
        r.indexTargetType === "RECURRENCE_RULE" && r.indexBaseRecurrenceRuleId
      ) {
        label = ruleMap.get(r.indexBaseRecurrenceRuleId) ?? label;
      } else if (r.indexTargetType === "CATEGORY" && r.indexBaseCategoryId) {
        const catName = catMap.get(r.indexBaseCategoryId) ?? label;
        if (r.indexBaseSubcategoryId) {
          const subName = catMap.get(r.indexBaseSubcategoryId);
          label = subName ? `${catName} > ${subName}` : catName;
        } else {
          label = catName;
        }
      }
      result.set(r.id, label);
    }

    return result;
  }

  async enrichEntryDtosInTx(
    tx: TenantTransaction,
    rows: readonly (typeof financialEntries.$inferSelect)[],
    todayInContextTz: string,
  ): Promise<FinancialEntryDto[]> {
    const indexedIds = rows
      .filter((r) => r.amountMode === "PERCENTAGE_OF_REVENUE")
      .map((r) => r.id);

    const labelMap = indexedIds.length > 0
      ? await this.resolveEntryTargetLabelsMapInTx(tx, rows)
      : new Map<string, string>();

    const openDivMap = new Map<string, string>();
    if (indexedIds.length > 0) {
      const divRows = await tx.db
        .select({
          id: indexedExpenseDivergences.id,
          expenseEntryId: indexedExpenseDivergences.expenseEntryId,
        })
        .from(indexedExpenseDivergences)
        .where(
          and(
            eq(indexedExpenseDivergences.organizationId, tx.organizationId),
            inArray(indexedExpenseDivergences.expenseEntryId, indexedIds),
            eq(indexedExpenseDivergences.status, "OPEN"),
          ),
        );
      for (const d of divRows) openDivMap.set(d.expenseEntryId, d.id);
    }

    const settledMap = await loadSettledAccountsByEntryIdsInTx(tx, rows);

    const baseDtos = rows.map((row) => {
      const status = row.status as FinancialEntryDto["status"];
      const remaining = row.plannedAmountMinor > row.settledAmountMinor
        ? row.plannedAmountMinor - row.settledAmountMinor
        : 0n;
      const settledInfo = settledMap.get(row.id);

      let indexation: ExpenseIndexationDto | null = null;
      if (
        row.amountMode === "PERCENTAGE_OF_REVENUE" &&
        row.indexPercentageBps &&
        row.indexTargetType
      ) {
        const targetLabel = labelMap.get(row.id) ?? "Receita vinculada";
        indexation = {
          percentageBps: row.indexPercentageBps,
          targetType: row.indexTargetType as ExpenseIndexationDto["targetType"],
          baseEntryId: row.indexBaseEntryId,
          baseRecurrenceRuleId: row.indexBaseRecurrenceRuleId,
          baseCategoryId: row.indexBaseCategoryId,
          baseSubcategoryId: row.indexBaseSubcategoryId,
          targetLabel,
          formulaLabelPT: formatIndexedFormulaLabelPT(
            row.indexPercentageBps,
            targetLabel,
          ),
          lastComputedBaseMinor: row.lastComputedBaseMinor !== null
            ? Number(row.lastComputedBaseMinor)
            : null,
          lastComputedAt: row.lastComputedAt
            ? row.lastComputedAt.toISOString()
            : null,
          awaitingBaseRevenue: (row.lastComputedBaseMinor ?? 0n) === 0n,
          openDivergenceId: openDivMap.get(row.id) ?? null,
        };
      }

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
        lastSettledPaymentMethodId: settledInfo?.lastSettledPaymentMethodId ??
          null,
        activeSettlementCount: settledInfo?.activeSettlementCount ?? 0,
        latestSettlementMovementId: settledInfo?.latestSettlementMovementId ??
          null,
        latestSettlementAmountMinor: settledInfo?.latestSettlementAmountMinor ??
          null,
        latestSettlementCurrencyCode:
          settledInfo?.latestSettlementCurrencyCode ?? null,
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
        amountMode: row.amountMode as FinancialEntryDto["amountMode"],
        indexation,
        createdByUserId: row.createdByUserId,
        cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
        cancellationReason: row.cancellationReason,
        ...mapIgnoredFieldsFromRow(row),
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      };
    });

    return await applySettledAccountsToEntryDtosInTx(tx, baseDtos, settledMap);
  }

  async resolveRecurrenceTargetLabelsMapInTx(
    tx: TenantTransaction,
    rows: ReadonlyArray<{
      readonly id: string;
      readonly amountMode: string;
      readonly indexTargetType: string | null;
      readonly indexBaseRecurrenceRuleId: string | null;
      readonly indexBaseCategoryId: string | null;
      readonly indexBaseSubcategoryId: string | null;
    }>,
  ): Promise<Map<string, string>> {
    const indexed = rows.filter((r) =>
      r.amountMode === "PERCENTAGE_OF_REVENUE"
    );
    const result = new Map<string, string>();
    if (indexed.length === 0) return result;

    const ruleIds = [
      ...new Set(
        indexed.map((r) => r.indexBaseRecurrenceRuleId).filter((
          v,
        ): v is string => Boolean(v)),
      ),
    ];
    const catIds = [
      ...new Set(
        indexed.flatMap((r) =>
          [r.indexBaseCategoryId, r.indexBaseSubcategoryId].filter((
            v,
          ): v is string => Boolean(v))
        ),
      ),
    ];

    const ruleMap = new Map<string, string>();
    if (ruleIds.length > 0) {
      const rRows = await tx.db
        .select({
          id: recurrenceRules.id,
          description: recurrenceRules.description,
        })
        .from(recurrenceRules)
        .where(
          and(
            eq(recurrenceRules.organizationId, tx.organizationId),
            inArray(recurrenceRules.id, ruleIds),
          ),
        );
      for (const r of rRows) ruleMap.set(r.id, r.description);
    }

    const catMap = new Map<string, string>();
    if (catIds.length > 0) {
      const cRows = await tx.db
        .select({ id: categories.id, name: categories.name })
        .from(categories)
        .where(
          and(
            eq(categories.organizationId, tx.organizationId),
            inArray(categories.id, catIds),
          ),
        );
      for (const c of cRows) catMap.set(c.id, c.name);
    }

    for (const r of indexed) {
      let label = "Receita vinculada";
      if (
        r.indexTargetType === "RECURRENCE_RULE" && r.indexBaseRecurrenceRuleId
      ) {
        label = ruleMap.get(r.indexBaseRecurrenceRuleId) ?? label;
      } else if (r.indexTargetType === "CATEGORY" && r.indexBaseCategoryId) {
        const catName = catMap.get(r.indexBaseCategoryId) ?? label;
        if (r.indexBaseSubcategoryId) {
          const subName = catMap.get(r.indexBaseSubcategoryId);
          label = subName ? `${catName} > ${subName}` : catName;
        } else {
          label = catName;
        }
      }
      result.set(r.id, label);
    }

    return result;
  }

  buildRecurrenceIndexationDto(
    row: {
      readonly id: string;
      readonly amountMode: string;
      readonly indexPercentageBps: number | null;
      readonly indexTargetType: string | null;
      readonly indexBaseRecurrenceRuleId: string | null;
      readonly indexBaseCategoryId: string | null;
      readonly indexBaseSubcategoryId: string | null;
    },
    labelMap: ReadonlyMap<string, string>,
  ): RecurrenceIndexationDto | null {
    if (
      row.amountMode !== "PERCENTAGE_OF_REVENUE" ||
      !row.indexPercentageBps ||
      !row.indexTargetType
    ) {
      return null;
    }
    const targetLabel = labelMap.get(row.id) ?? "Receita vinculada";
    return {
      percentageBps: row.indexPercentageBps,
      targetType: row.indexTargetType as RecurrenceIndexationDto["targetType"],
      baseRecurrenceRuleId: row.indexBaseRecurrenceRuleId,
      baseCategoryId: row.indexBaseCategoryId,
      baseSubcategoryId: row.indexBaseSubcategoryId,
      targetLabel,
      formulaLabelPT: formatIndexedFormulaLabelPT(
        row.indexPercentageBps,
        targetLabel,
      ),
    };
  }
}

export function extractAffectedScopeFromEntry(
  row: typeof financialEntries.$inferSelect,
): RevenueAffectedScope {
  return {
    contextId: row.contextId,
    yearMonth: row.competenceDate.slice(0, 7),
    entryId: row.id,
    recurrenceRuleId: row.recurrenceRuleId,
    categoryId: row.categoryId,
    subcategoryId: row.subcategoryId,
  };
}

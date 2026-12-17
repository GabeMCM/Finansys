import type {
  BalancesSummaryQuery,
  ConsolidatedBalancesSummaryQuery,
  ConsolidatedFourBalancesSummaryDto,
  ContextFourBalancesSummaryDto,
  FinancialWarning,
  MissingExchangeRateDto,
  MissingExchangeRateScope,
  UnconvertedItemDto,
} from "@finance/contracts";
import {
  CivilDate,
  computeOperationalWindowEnd,
  convertMoney,
  CurrencyRegistry,
  Money,
} from "@finance/money";
import { and, asc, eq, inArray, lt, lte, or, sql } from "drizzle-orm";
import type { AuthorizationService } from "../../../shared/application/authorization.ts";
import type {
  TenantTransaction,
  UnitOfWork,
} from "../../../shared/application/unit-of-work.ts";
import { type ClockPort, SystemClock } from "../../../shared/domain/clock.ts";
import {
  DomainInvariantError,
  ResourceNotFoundError,
} from "../../../shared/domain/errors.ts";
import type {
  CurrencyService,
  ResolvedRate,
} from "../../currency/application/currency-service.ts";
import type {
  CommittedCardInvoiceRef,
  CreditCardCommittedPort,
} from "../../credit/application/credit-ports.ts";
import { organizations } from "../../identity/infrastructure/schema.ts";
import {
  financialAccounts,
  financialEntries,
  ledgerMovements,
} from "../../ledger/infrastructure/schema.ts";
import { financialContexts } from "../../organization/infrastructure/schema.ts";
import { computeFourBalances } from "../domain/four-balances-calculator.ts";
import {
  type AccountCoverageInput,
  detectUncoveredReserves,
} from "../domain/uncovered-detector.ts";
import type { ReserveRepository } from "../infrastructure/reserve-repository.ts";
import { financialReserves } from "../infrastructure/schema.ts";
import type {
  ActiveReserveCheckPort,
  UncoveredReserveEvaluatorPort,
} from "./reserve-ports.ts";

function formatPtBrAmountWithSymbol(
  minor: bigint,
  currencyCode: string,
): string {
  const info = CurrencyRegistry.get(currencyCode);
  const isNeg = minor < 0n;
  const abs = isNeg ? -minor : minor;
  const factor = 10n ** BigInt(info.minorUnits);
  const whole = abs / factor;
  const frac = abs % factor;
  const digits = whole.toString();
  let grouped = "";
  for (let i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 === 0) grouped += ".";
    grouped += digits[i];
  }
  const numStr = info.minorUnits > 0
    ? `${grouped},${frac.toString().padStart(info.minorUnits, "0")}`
    : grouped;
  return `${isNeg ? "-" : ""}${info.symbol} ${numStr}`;
}

function formatBrDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-");
  return d && m && y ? `${d}/${m}/${y}` : isoDate;
}

export class BalanceSummaryService
  implements UncoveredReserveEvaluatorPort, ActiveReserveCheckPort {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly authz: AuthorizationService,
    private readonly currencyService: CurrencyService,
    private readonly reserveRepo: ReserveRepository,
    private readonly creditCardCommittedPort?: CreditCardCommittedPort,
    private readonly clock: ClockPort = new SystemClock(),
  ) {}

  async hasActiveReservesLinkedToAccountInTx(
    tx: TenantTransaction,
    accountId: string,
  ): Promise<boolean> {
    const rows = await tx.db
      .select({ id: financialReserves.id })
      .from(financialReserves)
      .where(
        and(
          eq(financialReserves.organizationId, tx.organizationId),
          eq(financialReserves.linkedAccountId, accountId),
          eq(financialReserves.status, "ACTIVE"),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  /**
   * Non-blocking two-level Uncovered Reserve evaluator invoked inside active RLS transactions
   * by ReserveService and LedgerService (RF-040, PD-01 Option A, ADR-013).
   */
  async evaluateContextInTx(
    tx: TenantTransaction,
    contextId: string,
  ): Promise<FinancialWarning[]> {
    const summary = await this.computeContextSummaryInTx(tx, contextId, {});
    return summary.activeWarnings;
  }

  async getContextBalancesSummary(
    organizationId: string,
    userId: string,
    contextId: string,
    query: BalancesSummaryQuery,
  ): Promise<ContextFourBalancesSummaryDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const sec = await this.authz.loadSecurityContext(tx);
      if (sec.role !== "OWNER") {
        try {
          await this.authz.requireContextPermission(
            tx,
            contextId,
            "reserve:read",
          );
        } catch {
          await this.authz.requireContextPermission(
            tx,
            contextId,
            "account:read",
          );
        }
      }

      return await this.computeContextSummaryInTx(tx, contextId, query);
    });
  }

  async getConsolidatedBalancesSummary(
    organizationId: string,
    userId: string,
    query: ConsolidatedBalancesSummaryQuery,
  ): Promise<ConsolidatedFourBalancesSummaryDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const access = await this.authz.listAuthorizedContextIds(
        tx,
        "context:read",
      );

      const orgRow = await tx.db
        .select({
          baseCurrencyCode: organizations.baseCurrencyCode,
          defaultTimezone: organizations.defaultTimezone,
          committedHorizonMode: organizations.committedHorizonMode,
        })
        .from(organizations)
        .where(eq(organizations.id, tx.organizationId))
        .limit(1);

      const orgTz = orgRow[0]?.defaultTimezone ?? "America/Sao_Paulo";
      const targetCurrency = CurrencyRegistry.get(
        query.targetCurrency ?? orgRow[0]?.baseCurrencyCode?.trim() ?? "BRL",
      ).code;
      const horizonMode = (orgRow[0]?.committedHorizonMode ?? "END_OF_MONTH") as
        | "END_OF_MONTH"
        | "NEXT_30_DAYS";
      const asOfCivil = query.asOfDate
        ? CivilDate.parse(query.asOfDate)
        : this.clock.today(orgTz);
      const asOfDate = asOfCivil.toString();
      const horizonEndDate = computeOperationalWindowEnd(asOfCivil, horizonMode)
        .toString();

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

      const requestedIds = query.contextIds
        ? query.contextIds.split(",").map((s) => s.trim()).filter(Boolean)
        : null;
      if (requestedIds && requestedIds.length > 0) {
        const reqSet = new Set(requestedIds);
        ctxRows = ctxRows.filter((c) => reqSet.has(c.id));
      }

      if (ctxRows.length === 0) {
        return {
          targetCurrencyCode: targetCurrency,
          asOfDate,
          bankBalanceMinor: 0,
          liquidBankBalanceMinor: 0,
          illiquidBankBalanceMinor: 0,
          reservedBalanceMinor: 0,
          committedBalanceMinor: 0,
          freeBalanceMinor: 0,
          contexts: [],
          unconvertedItems: [],
          missingExchangeRates: [],
          activeWarnings: [],
        };
      }

      const ctxIds = ctxRows.map((c) => c.id);

      // Batch queries across all authorized contexts (ZERO N+1, RF-078)
      const [
        allAccounts,
        allAccountNetMovRows,
        allReserves,
        reserveBalMap,
        allOpenExpenses,
        cardsByContext,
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
          )
          .orderBy(asc(financialAccounts.name)),
        tx.db
          .select({
            contextId: ledgerMovements.contextId,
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
          .groupBy(ledgerMovements.contextId, ledgerMovements.accountId),
        tx.db
          .select()
          .from(financialReserves)
          .where(
            and(
              eq(financialReserves.organizationId, tx.organizationId),
              inArray(financialReserves.contextId, ctxIds),
              eq(financialReserves.status, "ACTIVE"),
            ),
          )
          .orderBy(asc(financialReserves.name)),
        this.reserveRepo.deriveReserveBalancesMapForContextsInTx(tx, ctxIds),
        tx.db
          .select({
            id: financialEntries.id,
            contextId: financialEntries.contextId,
            description: financialEntries.description,
            status: financialEntries.status,
            entryKind: financialEntries.entryKind,
            originType: financialEntries.originType,
            dueDate: financialEntries.dueDate,
            currencyCode: financialEntries.currencyCode,
            plannedAmountMinor: financialEntries.plannedAmountMinor,
            settledAmountMinor: financialEntries.settledAmountMinor,
          })
          .from(financialEntries)
          .where(
            and(
              eq(financialEntries.organizationId, tx.organizationId),
              inArray(financialEntries.contextId, ctxIds),
              eq(financialEntries.entryKind, "EXPENSE"),
              or(
                and(
                  inArray(financialEntries.status, [
                    "PENDING",
                    "PARTIALLY_SETTLED",
                  ]),
                  lte(financialEntries.dueDate, horizonEndDate),
                ),
                and(
                  eq(financialEntries.status, "PLANNED"),
                  inArray(financialEntries.originType, [
                    "RECURRENCE",
                    "COMMITMENT",
                  ]),
                  lt(financialEntries.dueDate, asOfDate),
                ),
              )!,
            ),
          ),
        this.loadCommittedCardsByContextInTx(tx, ctxIds, asOfDate),
      ]);

      const accountsByCtx = new Map<string, typeof allAccounts>();
      for (const acc of allAccounts) {
        const arr = accountsByCtx.get(acc.contextId) ?? [];
        arr.push(acc);
        accountsByCtx.set(acc.contextId, arr);
      }

      const netByAccount = new Map<string, bigint>();
      for (const row of allAccountNetMovRows) {
        netByAccount.set(row.accountId, BigInt(row.netMinor));
      }

      const reservesByCtx = new Map<string, typeof allReserves>();
      for (const res of allReserves) {
        const arr = reservesByCtx.get(res.contextId) ?? [];
        arr.push(res);
        reservesByCtx.set(res.contextId, arr);
      }

      const expensesByCtx = new Map<string, typeof allOpenExpenses>();
      for (const exp of allOpenExpenses) {
        const arr = expensesByCtx.get(exp.contextId) ?? [];
        arr.push(exp);
        expensesByCtx.set(exp.contextId, arr);
      }

      const fxCache = new Map<string, ResolvedRate | null>();

      let totalBank = 0n;
      let totalLiquidBank = 0n;
      let totalIlliquidBank = 0n;
      let totalReserved = 0n;
      let totalCommitted = 0n;
      let totalFree = 0n;

      const contextSummaries: ContextFourBalancesSummaryDto[] = [];
      const allUnconverted: UnconvertedItemDto[] = [];
      const allMissingRates: MissingExchangeRateDto[] = [];
      const allWarnings: FinancialWarning[] = [];

      for (const ctx of ctxRows) {
        const summary = await this.buildContextSummaryFromDataInTx({
          tx,
          ctx,
          viewCurrency: targetCurrency,
          asOfDate,
          horizonMode,
          horizonEndDate,
          accounts: accountsByCtx.get(ctx.id) ?? [],
          netByAccount,
          activeReserves: reservesByCtx.get(ctx.id) ?? [],
          reserveBalMap,
          openExpenses: expensesByCtx.get(ctx.id) ?? [],
          committedCards: cardsByContext.get(ctx.id) ?? [],
          fxCache,
        });
        contextSummaries.push(summary);
        totalBank += BigInt(summary.bankBalanceMinor);
        totalLiquidBank += BigInt(summary.liquidBankBalanceMinor);
        totalIlliquidBank += BigInt(summary.illiquidBankBalanceMinor);
        totalReserved += BigInt(summary.reservedBalanceMinor);
        totalCommitted += BigInt(summary.committedBalanceMinor);
        totalFree += BigInt(summary.freeBalanceMinor);
        allUnconverted.push(...(summary.unconvertedItems ?? []));
        allMissingRates.push(...(summary.missingExchangeRates ?? []));
        allWarnings.push(...summary.activeWarnings);
      }

      return {
        targetCurrencyCode: targetCurrency,
        asOfDate,
        bankBalanceMinor: Number(totalBank),
        liquidBankBalanceMinor: Number(totalLiquidBank),
        illiquidBankBalanceMinor: Number(totalIlliquidBank),
        reservedBalanceMinor: Number(totalReserved),
        committedBalanceMinor: Number(totalCommitted),
        freeBalanceMinor: Number(totalFree),
        contexts: contextSummaries,
        unconvertedItems: allUnconverted,
        missingExchangeRates: allMissingRates,
        activeWarnings: allWarnings,
      };
    });
  }

  private async loadCommittedCardsByContextInTx(
    tx: TenantTransaction,
    contextIds: readonly string[],
    asOfDate: string,
  ): Promise<Map<string, CommittedCardInvoiceRef[]>> {
    const map = new Map<string, CommittedCardInvoiceRef[]>();
    if (!this.creditCardCommittedPort || contextIds.length === 0) return map;

    if (this.creditCardCommittedPort.listCommittedInvoicesForContextsInTx) {
      return await this.creditCardCommittedPort
        .listCommittedInvoicesForContextsInTx(tx, contextIds, asOfDate);
    }

    for (const cid of contextIds) {
      map.set(
        cid,
        await this.creditCardCommittedPort.listCommittedInvoicesInTx(
          tx,
          cid,
          asOfDate,
        ),
      );
    }
    return map;
  }

  async computeContextSummaryInTx(
    tx: TenantTransaction,
    contextId: string,
    query: BalancesSummaryQuery,
  ): Promise<ContextFourBalancesSummaryDto> {
    const [ctxRows, orgRows] = await Promise.all([
      tx.db
        .select()
        .from(financialContexts)
        .where(
          and(
            eq(financialContexts.id, contextId),
            eq(financialContexts.organizationId, tx.organizationId),
          ),
        )
        .limit(1),
      tx.db
        .select({
          committedHorizonMode: organizations.committedHorizonMode,
        })
        .from(organizations)
        .where(eq(organizations.id, tx.organizationId))
        .limit(1),
    ]);

    const ctx = ctxRows[0];
    if (!ctx) {
      throw new ResourceNotFoundError("Contexto financeiro não encontrado.");
    }

    const contextCurrency = ctx.defaultCurrencyCode.trim();
    const viewCurrency = query.targetCurrency
      ? CurrencyRegistry.get(query.targetCurrency).code
      : contextCurrency;
    const horizonMode = (orgRows[0]?.committedHorizonMode ?? "END_OF_MONTH") as
      | "END_OF_MONTH"
      | "NEXT_30_DAYS";
    const today = this.clock.today(ctx.timezone);
    const asOfCivil = query.asOfDate ? CivilDate.parse(query.asOfDate) : today;
    const asOfDate = asOfCivil.toString();
    const horizonEndDate = computeOperationalWindowEnd(asOfCivil, horizonMode)
      .toString();

    const [
      accounts,
      accountNetMovRows,
      activeReserves,
      reserveBalMap,
      openExpenses,
      committedCards,
    ] = await Promise.all([
      tx.db
        .select()
        .from(financialAccounts)
        .where(
          and(
            eq(financialAccounts.organizationId, tx.organizationId),
            eq(financialAccounts.contextId, contextId),
            eq(financialAccounts.status, "ACTIVE"),
          ),
        )
        .orderBy(asc(financialAccounts.name)),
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
            eq(ledgerMovements.contextId, contextId),
            lte(ledgerMovements.movementDate, asOfDate),
          ),
        )
        .groupBy(ledgerMovements.accountId),
      tx.db
        .select()
        .from(financialReserves)
        .where(
          and(
            eq(financialReserves.organizationId, tx.organizationId),
            eq(financialReserves.contextId, contextId),
            eq(financialReserves.status, "ACTIVE"),
          ),
        )
        .orderBy(asc(financialReserves.name)),
      this.reserveRepo.deriveReserveBalancesMapInTx(tx, contextId),
      tx.db
        .select({
          id: financialEntries.id,
          contextId: financialEntries.contextId,
          description: financialEntries.description,
          status: financialEntries.status,
          entryKind: financialEntries.entryKind,
          originType: financialEntries.originType,
          dueDate: financialEntries.dueDate,
          currencyCode: financialEntries.currencyCode,
          plannedAmountMinor: financialEntries.plannedAmountMinor,
          settledAmountMinor: financialEntries.settledAmountMinor,
        })
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.organizationId, tx.organizationId),
            eq(financialEntries.contextId, contextId),
            eq(financialEntries.entryKind, "EXPENSE"),
            or(
              and(
                inArray(financialEntries.status, [
                  "PENDING",
                  "PARTIALLY_SETTLED",
                ]),
                lte(financialEntries.dueDate, horizonEndDate),
              ),
              and(
                eq(financialEntries.status, "PLANNED"),
                inArray(financialEntries.originType, [
                  "RECURRENCE",
                  "COMMITMENT",
                ]),
                lt(financialEntries.dueDate, asOfDate),
              ),
            )!,
          ),
        ),
      this.creditCardCommittedPort
        ? this.creditCardCommittedPort.listCommittedInvoicesInTx(
          tx,
          contextId,
          asOfDate,
        )
        : Promise.resolve([]),
    ]);

    const netByAccount = new Map<string, bigint>();
    for (const row of accountNetMovRows) {
      netByAccount.set(row.accountId, BigInt(row.netMinor));
    }

    return await this.buildContextSummaryFromDataInTx({
      tx,
      ctx,
      viewCurrency,
      asOfDate,
      horizonMode,
      horizonEndDate,
      accounts,
      netByAccount,
      activeReserves,
      reserveBalMap,
      openExpenses,
      committedCards,
      fxCache: new Map(),
    });
  }

  private async buildContextSummaryFromDataInTx(params: {
    tx: TenantTransaction;
    ctx: typeof financialContexts.$inferSelect;
    viewCurrency: string;
    asOfDate: string;
    horizonMode: "END_OF_MONTH" | "NEXT_30_DAYS";
    horizonEndDate: string;
    accounts: ReadonlyArray<typeof financialAccounts.$inferSelect>;
    netByAccount: ReadonlyMap<string, bigint>;
    activeReserves: ReadonlyArray<typeof financialReserves.$inferSelect>;
    reserveBalMap: ReadonlyMap<string, bigint>;
    openExpenses: ReadonlyArray<{
      id: string;
      description: string;
      status: string;
      entryKind: string;
      originType?: string;
      dueDate: string;
      currencyCode: string;
      plannedAmountMinor: bigint;
      settledAmountMinor: bigint;
    }>;
    committedCards: readonly CommittedCardInvoiceRef[];
    fxCache: Map<string, ResolvedRate | null>;
  }): Promise<ContextFourBalancesSummaryDto> {
    const { tx, ctx, viewCurrency, asOfDate, horizonMode, horizonEndDate } =
      params;
    const contextCurrency = ctx.defaultCurrencyCode.trim();

    const accountMap = new Map(params.accounts.map((a) => [a.id, a]));
    const nativeBankByAccount = new Map<string, bigint>();
    const currencyBreakdownMap = new Map<string, bigint>();

    const unconvertedItems: UnconvertedItemDto[] = [];
    const missingRatesMap = new Map<string, MissingExchangeRateDto>();
    const fxWarnings: FinancialWarning[] = [];
    const fxWarningKeys = new Set<string>();

    const resolveCachedRate = async (
      src: string,
      dst: string,
    ): Promise<ResolvedRate | null> => {
      const cacheKey = `${src}|${dst}|${asOfDate}`;
      if (params.fxCache.has(cacheKey)) {
        return params.fxCache.get(cacheKey)!;
      }
      try {
        const resolved = await this.currencyService.resolveRateInTx(
          tx,
          src,
          dst,
          asOfDate,
        );
        params.fxCache.set(cacheKey, resolved);
        return resolved;
      } catch (err) {
        if (
          err instanceof DomainInvariantError &&
          err.code === "EXCHANGE_RATE_NOT_FOUND"
        ) {
          params.fxCache.set(cacheKey, null);
          return null;
        }
        throw err;
      }
    };

    const convertOrTrackMissing = async (
      minor: bigint,
      fromCurrency: string,
      toCurrency: string,
      meta: {
        scope: MissingExchangeRateScope;
        entityId: string | null;
        name: string;
        recordMissing: boolean;
      },
    ): Promise<bigint> => {
      const src = fromCurrency.trim();
      const dst = toCurrency.trim();
      if (src === dst || minor === 0n) return minor;

      const resolved = await resolveCachedRate(src, dst);
      if (resolved) {
        return convertMoney(
          Money.fromMinor(minor, src),
          dst,
          resolved.rate,
        ).amountMinor;
      }

      // PD-04 Option A / RF-077.2: NEVER assume 1:1 on missing exchange rate!
      // Preserve original value in unconvertedItems / currencyBreakdowns and emit FX_RATE_MISSING.
      if (meta.recordMissing) {
        unconvertedItems.push({
          scope: meta.scope,
          entityId: meta.entityId,
          name: meta.name,
          currencyCode: src,
          amountOriginalMinor: Number(minor),
          referenceDate: asOfDate,
        });

        const mrKey = `${src}|${dst}|${asOfDate}|${meta.scope}|${ctx.id}`;
        const prev = missingRatesMap.get(mrKey);
        if (prev) {
          prev.unconvertedAmountOriginalMinor += Number(minor);
        } else {
          missingRatesMap.set(mrKey, {
            fromCurrencyCode: src,
            toCurrencyCode: dst,
            referenceDate: asOfDate,
            scope: meta.scope,
            unconvertedAmountOriginalMinor: Number(minor),
            contextId: ctx.id,
            contextName: ctx.name,
            description: meta.name,
          });
        }

        const warnKey = `${src}|${dst}|${asOfDate}|${ctx.id}|${meta.scope}`;
        if (!fxWarningKeys.has(warnKey)) {
          fxWarningKeys.add(warnKey);
          fxWarnings.push({
            code: "FX_RATE_MISSING",
            contextId: ctx.id,
            currencyCode: src,
            message: `Sem cotação de ${src} para ${dst} em ${
              formatBrDate(asOfDate)
            }: o valor original de ${
              formatPtBrAmountWithSymbol(minor, src)
            } (${meta.name}) não foi somado ao total em ${dst}. Cadastre a cotação em Moedas e Cotações.`,
            metadata: {
              fromCurrencyCode: src,
              toCurrencyCode: dst,
              referenceDate: asOfDate,
              originalAmountMinor: Number(minor),
              scope: meta.scope,
            },
          });
        }
      }

      return 0n;
    };

    const viewAccountsInput = [];
    let liquidBankInContextCurrency = 0n;

    for (const acc of params.accounts) {
      const nativeBal = acc.initialBalanceMinor +
        (params.netByAccount.get(acc.id) ?? 0n);
      nativeBankByAccount.set(acc.id, nativeBal);

      const accCurrency = acc.currencyCode.trim();
      currencyBreakdownMap.set(
        accCurrency,
        (currencyBreakdownMap.get(accCurrency) ?? 0n) + nativeBal,
      );

      const inView = await convertOrTrackMissing(
        nativeBal,
        accCurrency,
        viewCurrency,
        {
          scope: "ACCOUNT",
          entityId: acc.id,
          name: acc.name,
          recordMissing: true,
        },
      );
      viewAccountsInput.push({
        accountId: acc.id,
        isLiquid: acc.isLiquid,
        balanceInViewCurrencyMinor: inView,
      });

      if (acc.isLiquid) {
        const inCtx = viewCurrency === contextCurrency
          ? inView
          : await convertOrTrackMissing(
            nativeBal,
            accCurrency,
            contextCurrency,
            {
              scope: "ACCOUNT",
              entityId: acc.id,
              name: acc.name,
              recordMissing: false,
            },
          );
        liquidBankInContextCurrency += inCtx;
      }
    }

    const linkedReservedNativeByAccount = new Map<string, bigint>();
    const hasLinkedReservesByAccount = new Set<string>();
    const viewReservesInput = [];
    const reservesSummary = [];

    let globalReservedInContextCurrency = 0n;
    let linkedLiquidReservedInContextCurrency = 0n;

    for (const res of params.activeReserves) {
      const nativeBal = params.reserveBalMap.get(res.id) ?? 0n;
      const resCurrency = res.currencyCode.trim();
      const linkedAcc = res.linkedAccountId
        ? accountMap.get(res.linkedAccountId)
        : undefined;

      if (res.linkedAccountId) {
        hasLinkedReservesByAccount.add(res.linkedAccountId);
        linkedReservedNativeByAccount.set(
          res.linkedAccountId,
          (linkedReservedNativeByAccount.get(res.linkedAccountId) ?? 0n) +
            nativeBal,
        );
      }

      const inView = await convertOrTrackMissing(
        nativeBal,
        resCurrency,
        viewCurrency,
        {
          scope: "RESERVE",
          entityId: res.id,
          name: res.name,
          recordMissing: true,
        },
      );
      viewReservesInput.push({
        reserveId: res.id,
        linkedAccountId: res.linkedAccountId,
        linkedAccountIsLiquid: linkedAcc ? linkedAcc.isLiquid : null,
        balanceInViewCurrencyMinor: inView,
      });

      const inCtx = viewCurrency === contextCurrency
        ? inView
        : await convertOrTrackMissing(
          nativeBal,
          resCurrency,
          contextCurrency,
          {
            scope: "RESERVE",
            entityId: res.id,
            name: res.name,
            recordMissing: false,
          },
        );
      if (res.linkedAccountId === null) {
        globalReservedInContextCurrency += inCtx;
      } else if (linkedAcc?.isLiquid !== false) {
        linkedLiquidReservedInContextCurrency += inCtx;
      }

      reservesSummary.push({
        id: res.id,
        name: res.name,
        currencyCode: resCurrency,
        linkedAccountId: res.linkedAccountId,
        accumulatedBalanceMinor: Number(nativeBal),
        convertedBalanceMinor: Number(inView),
        targetAmountMinor: res.targetAmountMinor !== null
          ? Number(res.targetAmountMinor)
          : null,
      });
    }

    const viewExpensesInput = [];
    for (const exp of params.openExpenses) {
      const rem = exp.plannedAmountMinor > exp.settledAmountMinor
        ? exp.plannedAmountMinor - exp.settledAmountMinor
        : 0n;
      const remInView = await convertOrTrackMissing(
        rem,
        exp.currencyCode.trim(),
        viewCurrency,
        {
          scope: "OBLIGATION",
          entityId: exp.id,
          name: exp.description,
          recordMissing: true,
        },
      );
      viewExpensesInput.push({
        status: exp.status,
        entryKind: exp.entryKind,
        originType: exp.originType,
        dueDate: exp.dueDate,
        remainingInViewCurrencyMinor: remInView,
      });
    }

    const viewCardInvoicesInput = [];
    for (const inv of params.committedCards) {
      const remInView = await convertOrTrackMissing(
        inv.remainingAmountMinor,
        inv.currencyCode,
        viewCurrency,
        {
          scope: "CREDIT_CARD",
          entityId: inv.invoiceId,
          name: `Fatura ${inv.cardName}`,
          recordMissing: true,
        },
      );
      viewCardInvoicesInput.push({
        remainingInViewCurrencyMinor: remInView,
      });
    }

    const balances = computeFourBalances({
      accounts: viewAccountsInput,
      reserves: viewReservesInput,
      expenses: viewExpensesInput,
      creditCardInvoices: viewCardInvoicesInput,
      horizonEndDate,
      asOfDate,
    });

    const coverageInputs: AccountCoverageInput[] = params.accounts.map((
      acc,
    ) => ({
      accountId: acc.id,
      accountName: acc.name,
      currencyCode: acc.currencyCode.trim(),
      isLiquid: acc.isLiquid,
      bankBalanceNativeMinor: nativeBankByAccount.get(acc.id) ?? 0n,
      linkedReservedNativeMinor: linkedReservedNativeByAccount.get(acc.id) ??
        0n,
      hasLinkedActiveReserves: hasLinkedReservesByAccount.has(acc.id),
    }));

    const detection = detectUncoveredReserves({
      contextId: ctx.id,
      contextName: ctx.name,
      contextCurrencyCode: contextCurrency,
      accounts: coverageInputs,
      liquidBankInContextCurrencyMinor: liquidBankInContextCurrency,
      globalReservedInContextCurrencyMinor: globalReservedInContextCurrency,
      linkedLiquidReservedInContextCurrencyMinor:
        linkedLiquidReservedInContextCurrency,
    });

    const accountsCoverage = coverageInputs.map((acc) => {
      const st = detection.accountStatuses.find((s) =>
        s.accountId === acc.accountId
      )!;
      return {
        accountId: acc.accountId,
        accountName: acc.accountName,
        currencyCode: acc.currencyCode,
        isLiquid: acc.isLiquid,
        bankBalanceMinor: Number(acc.bankBalanceNativeMinor),
        linkedReservedMinor: Number(acc.linkedReservedNativeMinor),
        isUncovered: st.isUncovered,
        deficitMinor: Number(st.deficitMinor),
      };
    });

    const currencyBreakdowns = Array.from(currencyBreakdownMap.entries()).map(
      ([currencyCode, amountMinor]) => ({
        currencyCode,
        amountMinor: Number(amountMinor),
      }),
    );

    return {
      contextId: ctx.id,
      contextName: ctx.name,
      currencyCode: viewCurrency,
      asOfDate,
      horizonMode,
      horizonEndDate,
      bankBalanceMinor: Number(balances.bankBalanceMinor),
      liquidBankBalanceMinor: Number(balances.liquidBankBalanceMinor),
      illiquidBankBalanceMinor: Number(balances.illiquidBankBalanceMinor),
      reservedBalanceMinor: Number(balances.reservedBalanceMinor),
      globalReservedMinor: Number(balances.globalReservedMinor),
      linkedLiquidReservedMinor: Number(balances.linkedLiquidReservedMinor),
      linkedIlliquidReservedMinor: Number(balances.linkedIlliquidReservedMinor),
      committedBalanceMinor: Number(balances.committedBalanceMinor),
      committedCount: balances.committedCount,
      freeBalanceMinor: Number(balances.freeBalanceMinor),
      activeAccountsCount: params.accounts.length,
      activeReservesCount: params.activeReserves.length,
      currencyBreakdowns,
      accountsCoverage,
      reservesSummary,
      unconvertedItems,
      missingExchangeRates: Array.from(missingRatesMap.values()),
      activeWarnings: [...detection.warnings, ...fxWarnings],
    };
  }
}

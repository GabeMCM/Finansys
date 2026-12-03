import type {
  ConvertCurrencyRequest,
  ConvertCurrencyResponse,
  CreateCustomExchangeRateRequest,
  CurrencyDto,
  ExchangeRateDto,
} from "@finance/contracts";
import {
  convertMoney,
  CurrencyRegistry,
  ExchangeRate,
  formatScaledRate,
  Money,
} from "@finance/money";
import { and, desc, eq, isNull, lte, or, sql } from "drizzle-orm";
import type { AuthorizationService } from "../../../shared/application/authorization.ts";
import type {
  TenantTransaction,
  UnitOfWork,
} from "../../../shared/application/unit-of-work.ts";
import { type ClockPort, SystemClock } from "../../../shared/domain/clock.ts";
import { generateUuidV7 } from "../../../shared/domain/entity-id.ts";
import { DomainInvariantError } from "../../../shared/domain/errors.ts";
import type { AuditService } from "../../audit/application/audit-service.ts";
import { organizations } from "../../identity/infrastructure/schema.ts";
import type { RevenueIndexationCascadePort } from "../../planning/application/revenue-indexation-port.ts";
import type { ExchangeRateProviderPort } from "../infrastructure/rate-providers.ts";
import { currencies, exchangeRates } from "../infrastructure/schema.ts";

export interface ResolvedRate {
  readonly id: string | null;
  readonly baseCurrencyCode: string;
  readonly quoteCurrencyCode: string;
  readonly rateDate: string;
  readonly rate: string;
  readonly source: "BCB_PTAX" | "FRANKFURTER" | "MANUAL";
  readonly isFallbackHoliday: boolean;
  readonly effectiveFromDate: string | null;
  readonly isCustom: boolean;
}

export class CurrencyService {
  private revenueIndexationPort?: RevenueIndexationCascadePort;

  constructor(
    private readonly uow: UnitOfWork,
    private readonly authz: AuthorizationService,
    private readonly audit: AuditService,
    private readonly providers: readonly ExchangeRateProviderPort[],
    private readonly clock: ClockPort = new SystemClock(),
  ) {}

  setRevenueIndexationPort(port: RevenueIndexationCascadePort): void {
    this.revenueIndexationPort = port;
  }

  private async resolveOrgTodayInTx(tx: TenantTransaction): Promise<string> {
    const rows = await tx.db
      .select({ defaultTimezone: organizations.defaultTimezone })
      .from(organizations)
      .where(eq(organizations.id, tx.organizationId))
      .limit(1);
    const tz = rows[0]?.defaultTimezone ?? "America/Sao_Paulo";
    return this.clock.today(tz).toString();
  }

  async listCurrencies(
    organizationId: string,
    userId: string,
  ): Promise<CurrencyDto[]> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.loadSecurityContext(tx);
      const rows = await tx.db
        .select()
        .from(currencies)
        .where(eq(currencies.isActive, true))
        .orderBy(currencies.code);

      return rows.map((r) => ({
        code: r.code.trim(),
        name: r.name,
        symbol: r.symbol,
        minorUnits: r.minorUnits,
        isActive: r.isActive,
      }));
    });
  }

  /**
   * Resolves effective exchange rate for `base -> quote` on `targetDate` within an active RLS transaction.
   * Priority: org-custom on exact date -> org-custom latest fallback -> global direct/inverse on exact date -> global latest fallback.
   */
  async resolveRateInTx(
    tx: TenantTransaction,
    baseCurrency: string,
    quoteCurrency: string,
    targetDate: string,
  ): Promise<ResolvedRate> {
    const base = CurrencyRegistry.get(baseCurrency).code;
    const quote = CurrencyRegistry.get(quoteCurrency).code;

    if (base === quote) {
      return {
        id: null,
        baseCurrencyCode: base,
        quoteCurrencyCode: quote,
        rateDate: targetDate,
        rate: "1.00000000",
        source: "MANUAL",
        isFallbackHoliday: false,
        effectiveFromDate: targetDate,
        isCustom: false,
      };
    }

    // 1. Direct rate (org custom prioritized over global, exact date prioritized over fallback)
    const directRows = await tx.db
      .select()
      .from(exchangeRates)
      .where(
        and(
          or(
            eq(exchangeRates.organizationId, tx.organizationId),
            isNull(exchangeRates.organizationId),
          ),
          eq(exchangeRates.baseCurrencyCode, base),
          eq(exchangeRates.quoteCurrencyCode, quote),
          lte(exchangeRates.rateDate, targetDate),
        ),
      )
      .orderBy(
        desc(exchangeRates.rateDate),
        sql`CASE WHEN ${exchangeRates.organizationId} IS NOT NULL THEN 0 ELSE 1 END`,
        sql`CASE ${exchangeRates.source} WHEN 'MANUAL' THEN 0 WHEN 'BCB_PTAX' THEN 1 ELSE 2 END`,
      )
      .limit(1);

    // 2. Inverse rate fallback check
    const inverseRows = await tx.db
      .select()
      .from(exchangeRates)
      .where(
        and(
          or(
            eq(exchangeRates.organizationId, tx.organizationId),
            isNull(exchangeRates.organizationId),
          ),
          eq(exchangeRates.baseCurrencyCode, quote),
          eq(exchangeRates.quoteCurrencyCode, base),
          lte(exchangeRates.rateDate, targetDate),
        ),
      )
      .orderBy(
        desc(exchangeRates.rateDate),
        sql`CASE WHEN ${exchangeRates.organizationId} IS NOT NULL THEN 0 ELSE 1 END`,
        sql`CASE ${exchangeRates.source} WHEN 'MANUAL' THEN 0 WHEN 'BCB_PTAX' THEN 1 ELSE 2 END`,
      )
      .limit(1);

    const direct = directRows[0];
    const inverse = inverseRows[0];

    if (!direct && !inverse) {
      throw new DomainInvariantError(
        `Nenhuma cotação disponível para o par ${base}/${quote} até ${targetDate}. Informe uma taxa customizada.`,
        "EXCHANGE_RATE_NOT_FOUND",
      );
    }

    const useDirect = direct &&
      (!inverse || direct.rateDate >= inverse.rateDate);
    if (useDirect && direct) {
      const normalized = ExchangeRate.of(base, quote, direct.rate).rateString;
      const isFallback = direct.isFallbackHoliday ||
        direct.rateDate !== targetDate;
      return {
        id: direct.id,
        baseCurrencyCode: base,
        quoteCurrencyCode: quote,
        rateDate: targetDate,
        rate: normalized,
        source: direct.source as ResolvedRate["source"],
        isFallbackHoliday: isFallback,
        effectiveFromDate: direct.effectiveFromDate ?? direct.rateDate,
        isCustom: direct.organizationId !== null,
      };
    }

    // Invert quote->base rate deterministically with ROUND_HALF_UP
    const inv = inverse!;
    const inverted = ExchangeRate.of(quote, base, inv.rate).invert();
    const isFallback = inv.isFallbackHoliday || inv.rateDate !== targetDate;
    return {
      id: inv.id,
      baseCurrencyCode: base,
      quoteCurrencyCode: quote,
      rateDate: targetDate,
      rate: formatScaledRate(inverted.rateScaled),
      source: inv.source as ResolvedRate["source"],
      isFallbackHoliday: isFallback,
      effectiveFromDate: inv.effectiveFromDate ?? inv.rateDate,
      isCustom: inv.organizationId !== null,
    };
  }

  async getExchangeRate(
    organizationId: string,
    userId: string,
    base: string,
    quote: string,
    date?: string,
  ): Promise<ExchangeRateDto> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.loadSecurityContext(tx);
      const targetDate = date ?? (await this.resolveOrgTodayInTx(tx));
      return await this.resolveRateInTx(tx, base, quote, targetDate);
    });
  }

  async upsertCustomRate(
    organizationId: string,
    userId: string,
    input: CreateCustomExchangeRateRequest,
  ): Promise<ExchangeRateDto> {
    const validatedRate = ExchangeRate.of(
      input.baseCurrencyCode,
      input.quoteCurrencyCode,
      input.rate,
    );

    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.requireOrgPermission(tx, "currency:manage_rates");

      const existing = await tx.db
        .select()
        .from(exchangeRates)
        .where(
          and(
            eq(exchangeRates.organizationId, tx.organizationId),
            eq(exchangeRates.baseCurrencyCode, validatedRate.baseCurrency),
            eq(exchangeRates.quoteCurrencyCode, validatedRate.quoteCurrency),
            eq(exchangeRates.rateDate, input.rateDate),
          ),
        )
        .limit(1);

      let savedId: string;
      if (existing[0]) {
        savedId = existing[0].id;
        await tx.db
          .update(exchangeRates)
          .set({
            rate: validatedRate.rateString,
            source: "MANUAL",
            isFallbackHoliday: false,
            effectiveFromDate: input.rateDate,
            createdByUserId: tx.userId,
          })
          .where(eq(exchangeRates.id, savedId));
      } else {
        savedId = generateUuidV7();
        await tx.db.insert(exchangeRates).values({
          id: savedId,
          organizationId: tx.organizationId,
          baseCurrencyCode: validatedRate.baseCurrency,
          quoteCurrencyCode: validatedRate.quoteCurrency,
          rateDate: input.rateDate,
          rate: validatedRate.rateString,
          source: "MANUAL",
          isFallbackHoliday: false,
          effectiveFromDate: input.rateDate,
          createdByUserId: tx.userId,
        });
      }

      await this.audit.log(tx, {
        action: "CUSTOM_EXCHANGE_RATE_UPSERTED",
        entityType: "exchange_rate",
        entityId: savedId,
        beforeState: existing[0]
          ? { rate: existing[0].rate, rateDate: existing[0].rateDate }
          : null,
        afterState: {
          baseCurrencyCode: validatedRate.baseCurrency,
          quoteCurrencyCode: validatedRate.quoteCurrency,
          rateDate: input.rateDate,
          rate: validatedRate.rateString,
        },
      });

      if (this.revenueIndexationPort) {
        await this.revenueIndexationPort.recalculateForCurrencyRateChangeInTx(
          tx,
          input.rateDate,
        );
      }

      return {
        id: savedId,
        baseCurrencyCode: validatedRate.baseCurrency,
        quoteCurrencyCode: validatedRate.quoteCurrency,
        rateDate: input.rateDate,
        rate: validatedRate.rateString,
        source: "MANUAL",
        isFallbackHoliday: false,
        effectiveFromDate: input.rateDate,
        isCustom: true,
      };
    });
  }

  async convert(
    organizationId: string,
    userId: string,
    input: ConvertCurrencyRequest,
  ): Promise<ConvertCurrencyResponse> {
    const sourceMoney = Money.fromMinor(input.amountMinor, input.fromCurrency);
    const targetCode = CurrencyRegistry.get(input.toCurrency).code;

    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      await this.authz.loadSecurityContext(tx);
      const targetDate = input.date ?? (await this.resolveOrgTodayInTx(tx));

      if (sourceMoney.currencyCode === targetCode) {
        return {
          sourceAmountMinor: sourceMoney.toSafeNumber(),
          sourceCurrencyCode: sourceMoney.currencyCode,
          targetAmountMinor: sourceMoney.toSafeNumber(),
          targetCurrencyCode: targetCode,
          appliedRate: "1.00000000",
          rateDate: targetDate,
          source: "MANUAL",
          isFallbackHoliday: false,
          effectiveFromDate: targetDate,
        };
      }

      if (input.customRate) {
        const customExRate = ExchangeRate.of(
          sourceMoney.currencyCode,
          targetCode,
          input.customRate,
        );
        const converted = convertMoney(sourceMoney, targetCode, customExRate);
        return {
          sourceAmountMinor: sourceMoney.toSafeNumber(),
          sourceCurrencyCode: sourceMoney.currencyCode,
          targetAmountMinor: converted.toSafeNumber(),
          targetCurrencyCode: targetCode,
          appliedRate: customExRate.rateString,
          rateDate: targetDate,
          source: "MANUAL",
          isFallbackHoliday: false,
          effectiveFromDate: targetDate,
        };
      }

      const resolved = await this.resolveRateInTx(
        tx,
        sourceMoney.currencyCode,
        targetCode,
        targetDate,
      );
      const converted = convertMoney(sourceMoney, targetCode, resolved.rate);

      return {
        sourceAmountMinor: sourceMoney.toSafeNumber(),
        sourceCurrencyCode: sourceMoney.currencyCode,
        targetAmountMinor: converted.toSafeNumber(),
        targetCurrencyCode: targetCode,
        appliedRate: resolved.rate,
        rateDate: resolved.rateDate,
        source: resolved.source,
        isFallbackHoliday: resolved.isFallbackHoliday,
        effectiveFromDate: resolved.effectiveFromDate,
      };
    });
  }

  async syncDailyRates(
    organizationId: string,
    userId: string,
    targetDate = this.clock.today("America/Sao_Paulo").toString(),
  ): Promise<{ syncedCount: number; targetDate: string }> {
    return await this.uow.withTenant(organizationId, userId, async (tx) => {
      const sec = await this.authz.loadSecurityContext(tx);
      if (sec.role !== "OWNER") {
        await this.authz.requireOrgPermission(tx, "currency:manage_rates");
      }

      let syncedCount = 0;
      for (const provider of this.providers) {
        const quotes = await provider.fetchDailyQuotes(targetDate);
        for (const q of quotes) {
          const id = generateUuidV7();
          await tx.db.execute(
            sql`SELECT upsert_global_exchange_rate(
              ${id}::uuid,
              ${q.baseCurrencyCode}::char(3),
              ${q.quoteCurrencyCode}::char(3),
              ${q.rateDate}::date,
              ${q.rate}::numeric(18,8),
              ${q.source},
              ${q.isFallbackHoliday},
              ${q.effectiveFromDate}::date
            )`,
          );
          syncedCount += 1;
        }
      }

      await this.audit.log(tx, {
        action: "EXCHANGE_RATES_SYNCED",
        entityType: "exchange_rate",
        metadata: { targetDate, syncedCount },
      });

      return { syncedCount, targetDate };
    });
  }
}

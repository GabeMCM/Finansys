import type {
  AppliedExchangeRateDto,
  FinancialWarning,
  FxConsolidationMode,
  MissingExchangeRateDto,
  MissingExchangeRateScope,
} from "@finance/contracts";
import {
  CivilDate,
  convertMoney,
  CurrencyRegistry,
  daysInMonth,
  Money,
} from "@finance/money";
import type { TenantTransaction } from "../../../shared/application/unit-of-work.ts";
import { DomainInvariantError } from "../../../shared/domain/errors.ts";
import type {
  CurrencyService,
  ResolvedRate,
} from "../../currency/application/currency-service.ts";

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

export interface FxConversionMeta {
  readonly scope?: MissingExchangeRateScope;
  readonly contextId?: string | null;
  readonly contextName?: string | null;
  readonly description?: string | null;
}

/**
 * Per-transaction FX rate cache and converter supporting HISTORICAL_PERIOD vs CONSTANT_AS_OF
 * without N+1 exchange rate queries (ADR-022, RNF-045) and without 1:1 silent fallback (PD-04, RF-077.2).
 */
export class FxBatchResolver {
  private readonly cache = new Map<string, ResolvedRate | null>();
  private readonly applied = new Map<string, AppliedExchangeRateDto>();
  private readonly missingMap = new Map<string, MissingExchangeRateDto>();
  private readonly warningsMap = new Map<string, FinancialWarning>();

  constructor(
    private readonly tx: TenantTransaction,
    private readonly currencyService: CurrencyService,
    private readonly targetCurrency: string,
    private readonly fxMode: FxConsolidationMode,
    private readonly asOfDate: string,
  ) {}

  resolveRateDateForYearMonth(yearMonth: string): string {
    if (this.fxMode === "CONSTANT_AS_OF") {
      return this.asOfDate;
    }
    const [y, m] = yearMonth.split("-").map(Number);
    const eom = CivilDate.fromParts(y, m, daysInMonth(y, m)).toString();
    return eom > this.asOfDate ? this.asOfDate : eom;
  }

  async resolveRate(
    fromCurrency: string,
    rateDate: string,
  ): Promise<ResolvedRate | null> {
    const from = fromCurrency.trim();
    const key = `${from}|${this.targetCurrency}|${rateDate}`;
    if (this.cache.has(key)) {
      return this.cache.get(key) ?? null;
    }

    let resolved: ResolvedRate;
    try {
      resolved = await this.currencyService.resolveRateInTx(
        this.tx,
        from,
        this.targetCurrency,
        rateDate,
      );
    } catch (err) {
      if (
        err instanceof DomainInvariantError &&
        err.code === "EXCHANGE_RATE_NOT_FOUND"
      ) {
        this.cache.set(key, null);
        return null;
      }
      throw err;
    }

    this.cache.set(key, resolved);

    if (from !== this.targetCurrency) {
      const appKey = `${from}|${this.targetCurrency}|${rateDate}`;
      if (!this.applied.has(appKey)) {
        this.applied.set(appKey, {
          fromCurrencyCode: from,
          toCurrencyCode: this.targetCurrency,
          rateDate,
          effectiveFromDate: resolved.effectiveFromDate,
          rate: resolved.rate,
          source: resolved.source,
          isFallbackHoliday: resolved.isFallbackHoliday,
        });
      }
    }

    return resolved;
  }

  async convertMinor(
    amountMinor: bigint,
    fromCurrency: string,
    rateDate: string,
    meta?: FxConversionMeta,
  ): Promise<bigint> {
    const from = fromCurrency.trim();
    if (amountMinor === 0n || from === this.targetCurrency) {
      return amountMinor;
    }

    const resolved = await this.resolveRate(from, rateDate);
    if (!resolved) {
      const scope: MissingExchangeRateScope = meta?.scope ?? "DRE_LINE";
      const missingKey = `${from}|${this.targetCurrency}|${rateDate}|${scope}|${
        meta?.contextId ?? ""
      }`;
      const existing = this.missingMap.get(missingKey);
      if (existing) {
        existing.unconvertedAmountOriginalMinor += Number(amountMinor);
      } else {
        this.missingMap.set(missingKey, {
          fromCurrencyCode: from,
          toCurrencyCode: this.targetCurrency,
          referenceDate: rateDate,
          scope,
          unconvertedAmountOriginalMinor: Number(amountMinor),
          contextId: meta?.contextId ?? null,
          contextName: meta?.contextName ?? null,
          description: meta?.description ?? null,
        });
      }

      const warnKey = `${from}|${this.targetCurrency}|${rateDate}|${
        meta?.contextId ?? ""
      }`;
      const currentMissing = this.missingMap.get(missingKey)!;
      this.warningsMap.set(warnKey, {
        code: "FX_RATE_MISSING",
        ...(meta?.contextId ? { contextId: meta.contextId } : {}),
        currencyCode: from,
        message: `Sem cotação de ${from} para ${this.targetCurrency} em ${
          formatBrDate(rateDate)
        }: o valor original de ${
          formatPtBrAmountWithSymbol(
            BigInt(currentMissing.unconvertedAmountOriginalMinor),
            from,
          )
        } não foi somado ao total em ${this.targetCurrency}. Cadastre a cotação em Moedas e Cotações.`,
        metadata: {
          fromCurrencyCode: from,
          toCurrencyCode: this.targetCurrency,
          referenceDate: rateDate,
          originalAmountMinor: currentMissing.unconvertedAmountOriginalMinor,
          scope,
        },
      });

      // PD-04 Option A: never fallback 1:1 — exclude from target sum while preserving warning
      return 0n;
    }

    const isNeg = amountMinor < 0n;
    const abs = isNeg ? -amountMinor : amountMinor;
    const converted = convertMoney(
      Money.fromMinor(abs, from),
      this.targetCurrency,
      resolved.rate,
    ).amountMinor;
    return isNeg ? -converted : converted;
  }

  getAppliedRates(): AppliedExchangeRateDto[] {
    return Array.from(this.applied.values());
  }

  getMissingExchangeRates(): MissingExchangeRateDto[] {
    return Array.from(this.missingMap.values());
  }

  getWarnings(): FinancialWarning[] {
    return Array.from(this.warningsMap.values());
  }
}

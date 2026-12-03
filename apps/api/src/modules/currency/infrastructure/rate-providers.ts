import { ExchangeRate } from "@finance/money";

export interface ExternalRateQuote {
  readonly baseCurrencyCode: string;
  readonly quoteCurrencyCode: string;
  readonly rateDate: string;
  readonly rate: string;
  readonly source: "BCB_PTAX" | "FRANKFURTER";
  readonly isFallbackHoliday: boolean;
  readonly effectiveFromDate: string;
}

export interface ExchangeRateProviderPort {
  fetchDailyQuotes(targetDate: string): Promise<ExternalRateQuote[]>;
}

async function fetchWithRetry(
  url: string,
  timeoutMs = 5000,
  maxRetries = 3,
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (response.ok) return response;
      lastError = new Error(`HTTP ${response.status} from ${url}`);
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
    }
    if (attempt < maxRetries) {
      await new Promise((resolve) =>
        setTimeout(resolve, 150 * 2 ** (attempt - 1))
      );
    }
  }
  throw lastError;
}

function formatNumberAsScale8(value: number): string {
  // Used strictly at the external HTTP JSON boundary when external providers return JSON numbers
  return value.toFixed(8);
}

/**
 * Banco Central do Brasil Olinda PTAX adapter for pairs involving BRL (PD-06, section 8.2).
 */
export class BcbPtaxRateProvider implements ExchangeRateProviderPort {
  constructor(
    private readonly currencies: readonly string[] = [
      "USD",
      "EUR",
      "GBP",
      "CHF",
      "CAD",
      "AUD",
      "JPY",
    ],
  ) {}

  async fetchDailyQuotes(targetDate: string): Promise<ExternalRateQuote[]> {
    const [yyyy, mm, dd] = targetDate.split("-");
    const bcbDate = `${mm}-${dd}-${yyyy}`;
    const results: ExternalRateQuote[] = [];

    for (const currency of this.currencies) {
      try {
        const url =
          `https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoMoedaDia(moeda=@moeda,dataCotacao=@dataCotacao)?@moeda='${currency}'&@dataCotacao='${bcbDate}'&$top=1&$orderby=dataHoraCotacao%20desc&$format=json`;
        const res = await fetchWithRetry(url);
        const body = await res.json() as {
          value?: Array<{ cotacaoVenda?: number; dataHoraCotacao?: string }>;
        };
        const latest = body.value?.[0];
        if (
          latest && typeof latest.cotacaoVenda === "number" &&
          latest.cotacaoVenda > 0
        ) {
          const rateStr = formatNumberAsScale8(latest.cotacaoVenda);
          ExchangeRate.of(currency, "BRL", rateStr);
          results.push({
            baseCurrencyCode: currency,
            quoteCurrencyCode: "BRL",
            rateDate: targetDate,
            rate: rateStr,
            source: "BCB_PTAX",
            isFallbackHoliday: false,
            effectiveFromDate: targetDate,
          });
        }
      } catch {
        // Fallback handled gracefully by caller/historical lookup (section 8.2)
      }
    }

    return results;
  }
}

/**
 * European Central Bank / Frankfurter adapter for global pairs (PD-06, section 8.2).
 */
export class FrankfurterRateProvider implements ExchangeRateProviderPort {
  constructor(
    private readonly base = "EUR",
    private readonly symbols: readonly string[] = [
      "USD",
      "BRL",
      "GBP",
      "CHF",
      "CAD",
      "AUD",
      "JPY",
    ],
  ) {}

  async fetchDailyQuotes(targetDate: string): Promise<ExternalRateQuote[]> {
    try {
      const toParam = this.symbols.filter((s) => s !== this.base).join(",");
      const url =
        `https://api.frankfurter.app/${targetDate}?from=${this.base}&to=${toParam}`;
      const res = await fetchWithRetry(url);
      const body = await res.json() as {
        date?: string;
        rates?: Record<string, number>;
      };
      const effectiveDate = body.date ?? targetDate;
      const isFallback = effectiveDate !== targetDate;
      const quotes: ExternalRateQuote[] = [];

      for (const [quoteCode, rawRate] of Object.entries(body.rates ?? {})) {
        if (typeof rawRate === "number" && rawRate > 0) {
          const rateStr = formatNumberAsScale8(rawRate);
          ExchangeRate.of(this.base, quoteCode, rateStr);
          quotes.push({
            baseCurrencyCode: this.base,
            quoteCurrencyCode: quoteCode,
            rateDate: targetDate,
            rate: rateStr,
            source: "FRANKFURTER",
            isFallbackHoliday: isFallback,
            effectiveFromDate: effectiveDate,
          });
        }
      }
      return quotes;
    } catch {
      return [];
    }
  }
}

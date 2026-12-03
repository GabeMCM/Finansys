import {
  CivilDate,
  computeIndexedAmountMinor,
  convertMoney,
  CurrencyRegistry,
  ExchangeRate,
  formatPercentageBpsBR,
  Money,
  parsePercentageBps,
} from "@finance/money";

const MONTH_NAMES_PT = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
] as const;

export function formatMinor(
  amountMinor: number | bigint,
  currencyCode: string,
  options?: { signed?: boolean },
): string {
  const money = Money.fromMinor(amountMinor, currencyCode);
  const formatted = money.format("pt-BR");
  if (options?.signed && money.isPositive()) {
    return `+${formatted}`;
  }
  return formatted;
}

export function formatBpsPercent(bps: number | null): string {
  if (bps === null) return "—";
  const sign = bps > 0 ? "+" : bps < 0 ? "-" : "";
  const abs = Math.abs(bps);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  return `${sign}${whole},${frac}%`;
}

export function formatVariancePair(
  plannedMinor: number,
  settledMinor: number,
  currencyCode: string,
): { absoluteText: string; percentText: string; isZero: boolean; diffMinor: number } {
  const planned = Money.fromMinor(plannedMinor, currencyCode);
  const settled = Money.fromMinor(settledMinor, currencyCode);
  const variance = Money.variance(planned, settled);
  const diffMinor = Number(variance.absolute.amountMinor);
  return {
    absoluteText: diffMinor === 0
      ? "Sem desvio"
      : formatMinor(diffMinor, currencyCode, { signed: true }),
    percentText: formatBpsPercent(variance.percentageBps),
    isZero: diffMinor === 0,
    diffMinor,
  };
}

/**
 * Converte entrada digitada ou colada pelo usuário para subunidades mínimas inteiras (amountMinor)
 * sem utilizar parseFloat (ADR-003).
 */
export function parseUserMoneyToMinor(
  rawInput: string,
  currencyCode: string,
  options?: { allowZero?: boolean; allowNegative?: boolean },
): number | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const cleaned = trimmed.replace(/[^\d.,+-]/g, "");
  if (!cleaned || cleaned === "-" || cleaned === "+") return null;

  // Detecta separador decimal predominante quando o usuário cola "1540.25" ou "1.540,25"
  const lastComma = cleaned.lastIndexOf(",");
  const lastDot = cleaned.lastIndexOf(".");
  let decimalSep: "," | "." = ",";

  if (lastDot > lastComma) {
    const afterDot = cleaned.slice(lastDot + 1);
    const meta = CurrencyRegistry.get(currencyCode);
    if (afterDot.length <= meta.minorUnits && meta.minorUnits > 0) {
      decimalSep = ".";
    }
  }

  try {
    const money = Money.fromMaskedInput(cleaned, currencyCode, decimalSep);
    const minor = money.toSafeNumber();
    if (!options?.allowNegative && minor < 0) return null;
    if (!options?.allowZero && minor === 0) return null;
    return minor;
  } catch {
    return null;
  }
}

export function formatMinorForInput(
  amountMinor: number,
  currencyCode: string,
): string {
  const meta = CurrencyRegistry.get(currencyCode);
  const isNeg = amountMinor < 0;
  const abs = Math.abs(amountMinor);
  if (meta.minorUnits === 0) {
    return `${isNeg ? "-" : ""}${abs.toLocaleString("pt-BR")}`;
  }
  const base = 10 ** meta.minorUnits;
  const whole = Math.floor(abs / base);
  const frac = String(abs % base).padStart(meta.minorUnits, "0");
  return `${isNeg ? "-" : ""}${whole.toLocaleString("pt-BR")},${frac}`;
}

export function formatCivilDateBR(isoDate: string | null | undefined): string {
  if (!isoDate) return "—";
  try {
    const d = CivilDate.parse(isoDate);
    return `${String(d.day).padStart(2, "0")}/${String(d.month).padStart(2, "0")}/${d.year}`;
  } catch {
    return "—";
  }
}

export function formatDateTimeBR(isoTimestamp: string | null | undefined): string {
  if (!isoTimestamp) return "—";
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function todayCivilDate(timeZone = "America/Sao_Paulo"): string {
  try {
    return CivilDate.today(timeZone).toString();
  } catch {
    return CivilDate.today("UTC").toString();
  }
}

export function currentOrganizationYear(
  timeZone = "America/Sao_Paulo",
): number {
  try {
    return CivilDate.today(timeZone).year;
  } catch {
    return CivilDate.today("UTC").year;
  }
}

export function monthBoundsFromYearMonth(
  year: number,
  month: number,
): { from: string; to: string; label: string } {
  const start = CivilDate.fromParts(year, month, 1);
  const end = start.endOfMonth();
  return {
    from: start.toString(),
    to: end.toString(),
    label: `${MONTH_NAMES_PT[month - 1]} de ${year}`,
  };
}

export function shiftYearMonth(
  year: number,
  month: number,
  deltaMonths: number,
): { year: number; month: number } {
  const zeroBased = year * 12 + (month - 1) + deltaMonths;
  const nextYear = Math.floor(zeroBased / 12);
  const nextMonth = ((zeroBased % 12) + 12) % 12 + 1;
  return { year: nextYear, month: nextMonth };
}

export function formatRateBR(
  rateStr: string | null | undefined,
  maxDisplayDecimals = 4,
): string {
  if (!rateStr) return "—";
  const trimmed = rateStr.trim();
  if (!trimmed) return "—";
  const [wholePart, fracPart = ""] = trimmed.split(".");
  const wholeFormatted = Number(wholePart || "0").toLocaleString("pt-BR");
  if (!fracPart) return wholeFormatted;
  const trimmedRight = fracPart.replace(/0+$/, "");
  const padded = trimmedRight.length >= maxDisplayDecimals
    ? trimmedRight.slice(0, 8)
    : fracPart.slice(0, maxDisplayDecimals);
  return padded ? `${wholeFormatted},${padded}` : wholeFormatted;
}

export function normalizeRateInput(rawRate: string): string | null {
  const cleaned = rawRate.trim().replace(/\s+/g, "").replace(",", ".");
  if (!/^\d{1,10}(?:\.\d{1,8})?$/.test(cleaned)) return null;
  if (!/[1-9]/.test(cleaned)) return null;
  return cleaned;
}

export function convertMinorDeterministic(
  sourceMinor: number,
  fromCurrency: string,
  toCurrency: string,
  rateStr: string,
): number {
  const src = Money.fromMinor(sourceMinor, fromCurrency);
  if (fromCurrency === toCurrency) return sourceMinor;
  const rate = ExchangeRate.of(fromCurrency, toCurrency, rateStr);
  return convertMoney(src, toCurrency, rate).toSafeNumber();
}

export function convertMinorWithPairRate(
  sourceMinor: number,
  fromCurrency: string,
  toCurrency: string,
  pairBaseCurrency: string,
  pairQuoteCurrency: string,
  rateStr: string,
): number {
  const src = Money.fromMinor(sourceMinor, fromCurrency);
  if (fromCurrency === toCurrency) return sourceMinor;
  const rate = ExchangeRate.of(pairBaseCurrency, pairQuoteCurrency, rateStr);
  return convertMoney(src, toCurrency, rate).toSafeNumber();
}

export function getCurrencySymbol(currencyCode: string): string {
  try {
    return CurrencyRegistry.get(currencyCode).symbol;
  } catch {
    return currencyCode;
  }
}

export function getCurrencyNamePT(currencyCode: string): string {
  const names: Record<string, string> = {
    BRL: "Real Brasileiro",
    USD: "Dólar Americano",
    EUR: "Euro",
    GBP: "Libra Esterlina",
    JPY: "Iene Japonês",
    CHF: "Franco Suíço",
    CAD: "Dólar Canadense",
    AUD: "Dólar Australiano",
    ARS: "Peso Argentino",
    PYG: "Guarani Paraguaio",
    CLP: "Peso Chileno",
    UYU: "Peso Uruguaio",
    MXN: "Peso Mexicano",
    CNY: "Yuan Chinês",
    KWD: "Dinar Kuwaitiano",
  };
  return names[currencyCode] ?? currencyCode;
}

export {
  computeIndexedAmountMinor,
  formatPercentageBpsBR,
  parsePercentageBps,
};

/**
 * Converte string de percentual PT-BR ("30", "30,5", "33,33%") para basis points [1..10000].
 * Retorna null quando vazio ou inválido sem lançar exceção em digitação parcial.
 */
export function safeParsePercentageBps(raw: string): number | null {
  try {
    return parsePercentageBps(raw);
  } catch {
    return null;
  }
}

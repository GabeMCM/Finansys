import { MoneyError } from "./errors.ts";

export type MinorUnits = 0 | 1 | 2 | 3 | 4;

export interface CurrencyMetadata {
  readonly code: string;
  readonly name: string;
  readonly symbol: string;
  readonly minorUnits: MinorUnits;
  readonly isActive: boolean;
}

const DEFAULT_CURRENCY_LIST: readonly CurrencyMetadata[] = [
  {
    code: "BRL",
    name: "Brazilian Real",
    symbol: "R$",
    minorUnits: 2,
    isActive: true,
  },
  {
    code: "USD",
    name: "US Dollar",
    symbol: "$",
    minorUnits: 2,
    isActive: true,
  },
  { code: "EUR", name: "Euro", symbol: "€", minorUnits: 2, isActive: true },
  {
    code: "GBP",
    name: "British Pound",
    symbol: "£",
    minorUnits: 2,
    isActive: true,
  },
  {
    code: "JPY",
    name: "Japanese Yen",
    symbol: "¥",
    minorUnits: 0,
    isActive: true,
  },
  {
    code: "CHF",
    name: "Swiss Franc",
    symbol: "CHF",
    minorUnits: 2,
    isActive: true,
  },
  {
    code: "CAD",
    name: "Canadian Dollar",
    symbol: "CA$",
    minorUnits: 2,
    isActive: true,
  },
  {
    code: "AUD",
    name: "Australian Dollar",
    symbol: "A$",
    minorUnits: 2,
    isActive: true,
  },
  {
    code: "ARS",
    name: "Argentine Peso",
    symbol: "ARS",
    minorUnits: 2,
    isActive: true,
  },
  {
    code: "PYG",
    name: "Paraguayan Guarani",
    symbol: "₲",
    minorUnits: 0,
    isActive: true,
  },
  {
    code: "CLP",
    name: "Chilean Peso",
    symbol: "CLP$",
    minorUnits: 0,
    isActive: true,
  },
  {
    code: "UYU",
    name: "Uruguayan Peso",
    symbol: "$U",
    minorUnits: 2,
    isActive: true,
  },
  {
    code: "MXN",
    name: "Mexican Peso",
    symbol: "MX$",
    minorUnits: 2,
    isActive: true,
  },
  {
    code: "CNY",
    name: "Chinese Yuan",
    symbol: "¥",
    minorUnits: 2,
    isActive: true,
  },
  {
    code: "KWD",
    name: "Kuwaiti Dinar",
    symbol: "KD",
    minorUnits: 3,
    isActive: true,
  },
];

const CURRENCY_CATALOG: ReadonlyMap<string, CurrencyMetadata> = new Map(
  DEFAULT_CURRENCY_LIST.map((currency) => [currency.code, currency]),
);

const CURRENCY_CODE_REGEX = /^[A-Z]{3}$/;

/**
 * Registry of supported ISO-4217 currencies and their minor unit precisions.
 */
export class CurrencyRegistry {
  static normalizeCode(code: string): string {
    const normalized = code.trim().toUpperCase();
    if (!CURRENCY_CODE_REGEX.test(normalized)) {
      throw new MoneyError(
        "INVALID_CURRENCY",
        `Invalid ISO-4217 currency code: "${code}".`,
      );
    }
    return normalized;
  }

  static has(code: string): boolean {
    const normalized = code.trim().toUpperCase();
    return CURRENCY_CATALOG.has(normalized);
  }

  static get(code: string): CurrencyMetadata {
    const normalized = CurrencyRegistry.normalizeCode(code);
    const found = CURRENCY_CATALOG.get(normalized);
    if (!found) {
      throw new MoneyError(
        "INVALID_CURRENCY",
        `Unsupported currency code: "${normalized}".`,
      );
    }
    return found;
  }

  static getMinorUnits(code: string): MinorUnits {
    return CurrencyRegistry.get(code).minorUnits;
  }

  static list(onlyActive = true): readonly CurrencyMetadata[] {
    if (!onlyActive) {
      return DEFAULT_CURRENCY_LIST;
    }
    return DEFAULT_CURRENCY_LIST.filter((c) => c.isActive);
  }
}

export type CurrencyCode = string;

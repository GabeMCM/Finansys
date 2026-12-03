import { CurrencyRegistry } from "@finance/money";

const FORMULA_TRIGGER_REGEX = /^[\s]*[=+\-@\t\r]/;

/**
 * Sanitizes a textual CSV cell against Excel/Calc formula injection (RNF-041, ADR-023)
 * and escapes quotes per RFC 4180.
 */
export function sanitizeCsvTextCell(raw: string | null | undefined): string {
  const str = raw ?? "";
  const safe = FORMULA_TRIGGER_REGEX.test(str) ? `'${str}` : str;
  return `"${safe.replaceAll('"', '""')}"`;
}

/**
 * Formats an integer BigInt minor-unit amount deterministically into Brazilian
 * currency format (e.g. `123456n, "BRL"` -> `"R$ 1.234,56"`, `-45000n` -> `"-R$ 450,00"`)
 * without ever using binary floating point (RNF-042, PD-06).
 */
export function formatMinorToPtBrCsv(
  amountMinor: bigint,
  currencyCode: string,
  includeSymbol = true,
): string {
  const info = CurrencyRegistry.get(currencyCode);
  const isNeg = amountMinor < 0n;
  const abs = isNeg ? -amountMinor : amountMinor;
  const factor = 10n ** BigInt(info.minorUnits);
  const whole = abs / factor;
  const frac = abs % factor;

  const wholeDigits = whole.toString();
  let grouped = "";
  for (let i = 0; i < wholeDigits.length; i++) {
    if (i > 0 && (wholeDigits.length - i) % 3 === 0) {
      grouped += ".";
    }
    grouped += wholeDigits[i];
  }

  const numericStr = info.minorUnits > 0
    ? `${grouped},${frac.toString().padStart(info.minorUnits, "0")}`
    : grouped;

  const prefix = isNeg ? "-" : "";
  return includeSymbol
    ? `${prefix}${info.symbol} ${numericStr}`
    : `${prefix}${numericStr}`;
}

/**
 * Serializes header metadata rows + tabular data into UTF-8 BOM CSV with `;`
 * delimiter and CRLF line endings for seamless PT-BR Excel opening (PD-06, ADR-023).
 */
export function buildPtBrCsvDocument(params: {
  metadataRows: ReadonlyArray<readonly [string, string]>;
  headers: readonly string[];
  rows: ReadonlyArray<ReadonlyArray<{ kind: "text" | "raw"; value: string }>>;
}): string {
  const lines: string[] = [];

  for (const [k, v] of params.metadataRows) {
    lines.push(`${sanitizeCsvTextCell(k)};${sanitizeCsvTextCell(v)}`);
  }
  if (params.metadataRows.length > 0) {
    lines.push("");
  }

  lines.push(params.headers.map((h) => sanitizeCsvTextCell(h)).join(";"));

  for (const row of params.rows) {
    const serialized = row
      .map((cell) =>
        cell.kind === "raw"
          ? `"${cell.value.replaceAll('"', '""')}"`
          : sanitizeCsvTextCell(cell.value)
      )
      .join(";");
    lines.push(serialized);
  }

  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

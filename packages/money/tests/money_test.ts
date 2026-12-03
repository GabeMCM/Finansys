import { assertEquals, assertThrows } from "@std/assert";
import {
  CurrencyRegistry,
  divideBigIntRoundHalfUp,
  MAX_SAFE_MINOR_UNITS,
  Money,
  MoneyError,
} from "../src/index.ts";

Deno.test("Money eliminates classic 0.1 + 0.2 binary floating-point error", () => {
  const a = Money.fromDecimalString("0.10", "BRL");
  const b = Money.fromDecimalString("0.20", "BRL");
  const sum = a.add(b);

  assertEquals(sum.amountMinor, 30n);
  assertEquals(sum.toDecimalString(), "0.30");
  assertEquals(sum.equals(Money.fromDecimalString("0.30", "BRL")), true);
});

Deno.test("Money supports currencies with 0, 2, and 3 minor units", () => {
  const brl = Money.fromDecimalString("240.00", "BRL");
  assertEquals(brl.amountMinor, 24000n);
  assertEquals(brl.minorUnits, 2);
  assertEquals(brl.toDecimalString(), "240.00");

  const jpy = Money.fromDecimalString("1500", "JPY");
  assertEquals(jpy.amountMinor, 1500n);
  assertEquals(jpy.minorUnits, 0);
  assertEquals(jpy.toDecimalString(), "1500");

  assertThrows(
    () => Money.fromDecimalString("1500.50", "JPY"),
    MoneyError,
    "exceeding maximum scale 0",
  );

  const kwd = Money.fromDecimalString("12.345", "KWD");
  assertEquals(kwd.amountMinor, 12345n);
  assertEquals(kwd.minorUnits, 3);
  assertEquals(kwd.toDecimalString(), "12.345");
});

Deno.test("Money.fromMaskedInput parses localized values without parseFloat", () => {
  const brl = Money.fromMaskedInput("R$ 1.234,56", "BRL", ",");
  assertEquals(brl.amountMinor, 123456n);
  assertEquals(brl.currencyCode, "BRL");

  const usd = Money.fromMaskedInput("$1,234.56", "USD", ".");
  assertEquals(usd.amountMinor, 123456n);
  assertEquals(usd.currencyCode, "USD");

  const neg = Money.fromMaskedInput("-R$ 0,05", "BRL", ",");
  assertEquals(neg.amountMinor, -5n);
  assertEquals(neg.toDecimalString(), "-0.05");
});

Deno.test("divideBigIntRoundHalfUp applies commercial ROUND_HALF_UP (half away from zero)", () => {
  assertEquals(divideBigIntRoundHalfUp(5n, 2n), 3n);
  assertEquals(divideBigIntRoundHalfUp(-5n, 2n), -3n);
  assertEquals(divideBigIntRoundHalfUp(1n, 2n), 1n);
  assertEquals(divideBigIntRoundHalfUp(-1n, 2n), -1n);
  assertEquals(divideBigIntRoundHalfUp(7n, 3n), 2n);
  assertEquals(divideBigIntRoundHalfUp(8n, 3n), 3n);
  assertEquals(divideBigIntRoundHalfUp(-7n, 3n), -2n);
  assertEquals(divideBigIntRoundHalfUp(-8n, 3n), -3n);
  assertEquals(divideBigIntRoundHalfUp(0n, 3n), 0n);

  assertThrows(() => divideBigIntRoundHalfUp(10n, 0n), MoneyError);
});

Deno.test("Money deterministic decimal multiplication and percentage calculations", () => {
  const principal = Money.fromMinor(10005n, "BRL"); // R$ 100.05
  // 100.05 * 0.5 = 50.025 -> ROUND_HALF_UP -> 50.03 (5003n)
  assertEquals(principal.multiplyByDecimal("0.5").amountMinor, 5003n);

  const negative = Money.fromMinor(-10005n, "BRL");
  assertEquals(negative.multiplyByDecimal("0.5").amountMinor, -5003n);

  // 2.5% of R$ 100.00 = R$ 2.50
  const base = Money.fromDecimalString("100.00", "BRL");
  assertEquals(base.percentageDecimal("2.5").amountMinor, 250n);
  assertEquals(base.percentageBps(250).amountMinor, 250n);
});

Deno.test("Money.variance preserves planned vs actual independently (RF-015)", () => {
  const planned = Money.fromDecimalString("200.00", "BRL");
  const settled = Money.fromDecimalString("240.00", "BRL");
  const variance = Money.variance(planned, settled);

  assertEquals(planned.amountMinor, 20000n);
  assertEquals(settled.amountMinor, 24000n);
  assertEquals(variance.absolute.amountMinor, 4000n);
  assertEquals(variance.percentageBps, 2000);
  assertEquals(variance.formattedPercent, "+20.00%");
});

Deno.test("Money enforces currency matching and safe minor bounds", () => {
  const brl = Money.fromMinor(1000n, "BRL");
  const usd = Money.fromMinor(1000n, "USD");

  assertEquals(brl.equals(usd), false);
  assertThrows(() => brl.add(usd), MoneyError);
  assertThrows(() => brl.subtract(usd), MoneyError);
  assertThrows(() => brl.compare(usd), MoneyError);

  assertEquals(
    Money.fromMinor(MAX_SAFE_MINOR_UNITS, "BRL").amountMinor,
    MAX_SAFE_MINOR_UNITS,
  );
  assertThrows(
    () => Money.fromMinor(MAX_SAFE_MINOR_UNITS + 1n, "BRL"),
    MoneyError,
  );
  assertThrows(() => Money.fromMinor(12.34, "BRL"), MoneyError);
  assertThrows(() => CurrencyRegistry.get("XXX"), MoneyError);
});

Deno.test("CurrencyRegistry exposes expected ISO-4217 seed currencies", () => {
  const codes = CurrencyRegistry.list().map((c) => c.code);
  for (
    const expected of [
      "BRL",
      "USD",
      "EUR",
      "GBP",
      "JPY",
      "CHF",
      "CAD",
      "AUD",
      "ARS",
      "PYG",
    ]
  ) {
    assertEquals(codes.includes(expected), true);
  }
});

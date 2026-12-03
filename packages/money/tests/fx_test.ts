import { assertEquals, assertThrows } from "@std/assert";
import { convertMoney, ExchangeRate, Money, MoneyError } from "../src/index.ts";

Deno.test("convertMoney converts USD to BRL deterministically with scale 10^8", () => {
  const usd = Money.fromDecimalString("200.00", "USD");
  const rate = ExchangeRate.of("USD", "BRL", "5.50000000");

  const brl = convertMoney(usd, "BRL", rate);
  assertEquals(brl.currencyCode, "BRL");
  assertEquals(brl.amountMinor, 110000n);
  assertEquals(brl.toDecimalString(), "1100.00");
});

Deno.test("convertMoney accounts for differing minorUnits (USD 2 -> JPY 0 and JPY 0 -> KWD 3)", () => {
  const usd = Money.fromDecimalString("100.00", "USD");
  const jpy = convertMoney(usd, "JPY", "150.00000000");
  assertEquals(jpy.currencyCode, "JPY");
  assertEquals(jpy.amountMinor, 15000n);
  assertEquals(jpy.toDecimalString(), "15000");

  // 1 JPY = 0.002 KWD (with 3 minor units => 15000 * 0.002 = 30.000 KWD = 30000 minor)
  const kwd = convertMoney(jpy, "KWD", "0.00200000");
  assertEquals(kwd.currencyCode, "KWD");
  assertEquals(kwd.amountMinor, 30000n);
  assertEquals(kwd.toDecimalString(), "30.000");
});

Deno.test("convertMoney applies ROUND_HALF_UP on fractional minor subunit", () => {
  const usd = Money.fromMinor(100n, "USD"); // $1.00
  // 1.00 * 5.125 = 5.125 -> ROUND_HALF_UP -> 5.13 BRL (513n)
  const brl = convertMoney(usd, "BRL", "5.12500000");
  assertEquals(brl.amountMinor, 513n);
});

Deno.test("ExchangeRate supports inversion and validates identity/positive constraints", () => {
  const usdToBrl = ExchangeRate.of("USD", "BRL", "5.00000000");
  const brlToUsd = usdToBrl.invert();
  assertEquals(brlToUsd.baseCurrency, "BRL");
  assertEquals(brlToUsd.quoteCurrency, "USD");
  assertEquals(brlToUsd.rateString, "0.20000000");

  const brl = Money.fromDecimalString("550.00", "BRL");
  const convertedViaReverseRate = convertMoney(
    brl,
    "USD",
    ExchangeRate.of("USD", "BRL", "5.50"),
  );
  assertEquals(convertedViaReverseRate.amountMinor, 10000n);

  assertThrows(() => ExchangeRate.of("USD", "BRL", "0.00000000"), MoneyError);
  assertThrows(() => ExchangeRate.of("USD", "BRL", "-5.0"), MoneyError);
  assertThrows(() => ExchangeRate.of("BRL", "BRL", "1.5"), MoneyError);
});

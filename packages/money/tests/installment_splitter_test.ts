import { assertEquals, assertThrows } from "@std/assert";
import { InstallmentSplitter, Money, MoneyError } from "../src/index.ts";

Deno.test("InstallmentSplitter allocates residual minor units to the FIRST installment (PD-05)", () => {
  const total = Money.fromDecimalString("100.00", "BRL");
  const parts = InstallmentSplitter.split(total, 3);

  assertEquals(parts.map((p) => p.amountMinor), [3334n, 3333n, 3333n]);
  assertEquals(Money.sum(parts).equals(total), true);
});

Deno.test("InstallmentSplitter handles exact divisions (Teste 5: R$ 1.200 em 6x)", () => {
  const total = Money.fromDecimalString("1200.00", "BRL");
  const parts = InstallmentSplitter.split(total, 6);

  assertEquals(parts.length, 6);
  assertEquals(parts.map((p) => p.amountMinor), [
    20000n,
    20000n,
    20000n,
    20000n,
    20000n,
    20000n,
  ]);
  assertEquals(Money.sum(parts).equals(total), true);
});

Deno.test("InstallmentSplitter handles 0-decimal currencies and negative refunds preserving exact sum", () => {
  const jpyTotal = Money.fromMinor(100n, "JPY");
  const jpyParts = InstallmentSplitter.split(jpyTotal, 3);
  assertEquals(jpyParts.map((p) => p.amountMinor), [34n, 33n, 33n]);
  assertEquals(Money.sum(jpyParts).equals(jpyTotal), true);

  const refundTotal = Money.fromDecimalString("-100.00", "BRL");
  const refundParts = InstallmentSplitter.split(refundTotal, 3);
  assertEquals(refundParts.map((p) => p.amountMinor), [-3334n, -3333n, -3333n]);
  assertEquals(Money.sum(refundParts).equals(refundTotal), true);
});

Deno.test("InstallmentSplitter rejects invalid installment counts", () => {
  const total = Money.fromDecimalString("50.00", "BRL");
  assertThrows(() => InstallmentSplitter.split(total, 0), MoneyError);
  assertThrows(() => InstallmentSplitter.split(total, -2), MoneyError);
  assertThrows(() => InstallmentSplitter.split(total, 2.5), MoneyError);
});

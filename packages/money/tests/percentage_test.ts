import { assertEquals, assertThrows } from "@std/assert";
import {
  computeIndexedAmountMinor,
  computePercentageOfMinor,
  formatPercentageBpsBR,
  MoneyError,
  parsePercentageBps,
} from "../src/index.ts";

Deno.test("computeIndexedAmountMinor computes exact ROUND_HALF_UP BigInt results without float drift", () => {
  // 50,00% of R$ 100,05 (10005 minor) = 5002.5 -> ROUND_HALF_UP -> 5003 (R$ 50,03)
  assertEquals(computeIndexedAmountMinor(10_005n, 5000), 5_003n);
  // 33,33% of R$ 1.000,05 (100005 minor) = 33331.6665 -> 33332
  assertEquals(computeIndexedAmountMinor(100_005n, 3333), 33_332n);
  // 33,33% of R$ 1.000,15 (100015 minor) = 33334.9995 -> 33335
  assertEquals(computePercentageOfMinor(100_015n, 3333), 33_335n);
  // 30,00% of R$ 5.000,00 (500000 minor) = 150000
  assertEquals(computeIndexedAmountMinor(500_000n, 3000), 150_000n);
  // Zero or negative base clamps safely to 0n
  assertEquals(computeIndexedAmountMinor(0n, 3000), 0n);
  assertEquals(computeIndexedAmountMinor(-1_000n, 3000), 0n);
  // 0,01% of R$ 500,00 (50000) = 5
  assertEquals(computeIndexedAmountMinor(50_000n, 1), 5n);
  // 100,00% preserves exact base
  assertEquals(computeIndexedAmountMinor(123_456n, 10_000), 123_456n);
});

Deno.test("parsePercentageBps & formatPercentageBpsBR handle PT-BR and canonical strings cleanly", () => {
  assertEquals(parsePercentageBps("30"), 3000);
  assertEquals(parsePercentageBps("30,00%"), 3000);
  assertEquals(parsePercentageBps("12,5"), 1250);
  assertEquals(parsePercentageBps("33.33"), 3333);
  assertEquals(parsePercentageBps("0,01"), 1);
  assertEquals(parsePercentageBps("100,00%"), 10_000);
  assertEquals(parsePercentageBps(15.25), 1525);

  assertEquals(formatPercentageBpsBR(3000), "30,00%");
  assertEquals(formatPercentageBpsBR(3333), "33,33%");
  assertEquals(formatPercentageBpsBR(1), "0,01%");
  assertEquals(formatPercentageBpsBR(10_000), "100,00%");
});

Deno.test("percentage helpers reject zero, negative, >100%, or >2 decimal places", () => {
  assertThrows(() => computeIndexedAmountMinor(10_000n, 0), MoneyError);
  assertThrows(() => computeIndexedAmountMinor(10_000n, 10_001), MoneyError);
  assertThrows(() => parsePercentageBps("0"), MoneyError);
  assertThrows(() => parsePercentageBps("-5"), MoneyError);
  assertThrows(() => parsePercentageBps("100,01"), MoneyError);
  assertThrows(() => parsePercentageBps("12,345"), MoneyError);
});

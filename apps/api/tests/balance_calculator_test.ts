import { assertEquals, assertThrows } from "@std/assert";
import {
  computeDerivedBalanceMinor,
  computeEffectiveEntryStatus,
  computeEntrySettlementTransition,
} from "../src/modules/ledger/domain/balance-calculator.ts";
import { DomainInvariantError } from "../src/shared/domain/errors.ts";

Deno.test("computeDerivedBalanceMinor derives exact balance from initial balance and movements", () => {
  const balance = computeDerivedBalanceMinor(100000n, [
    { direction: "IN", amountMinor: 50000n },
    { direction: "OUT", amountMinor: 25000n },
    { direction: "IN", amountMinor: 25000n }, // reversal of OUT
  ]);
  assertEquals(balance, 150000n);
});

Deno.test("computeEffectiveEntryStatus dynamically computes OVERDUE without batch jobs", () => {
  assertEquals(
    computeEffectiveEntryStatus("PLANNED", "2026-11-26", "2026-11-27"),
    "OVERDUE",
  );
  assertEquals(
    computeEffectiveEntryStatus("PLANNED", "2026-11-27", "2026-11-27"),
    "PLANNED",
  );
  assertEquals(
    computeEffectiveEntryStatus("PENDING", "2026-11-26", "2026-11-27"),
    "OVERDUE",
  );
  assertEquals(
    computeEffectiveEntryStatus(
      "PARTIALLY_SETTLED",
      "2026-11-26",
      "2026-11-27",
    ),
    "OVERDUE",
  );
  assertEquals(
    computeEffectiveEntryStatus("PENDING", "2026-11-27", "2026-11-27"),
    "PENDING",
  );
  assertEquals(
    computeEffectiveEntryStatus("SETTLED", "2026-11-20", "2026-11-27"),
    "SETTLED",
  );
  assertEquals(
    computeEffectiveEntryStatus("CANCELLED", "2026-11-20", "2026-11-27"),
    "CANCELLED",
  );
});

Deno.test("computeEntrySettlementTransition handles partial, final, and immutable states", () => {
  const partial = computeEntrySettlementTransition({
    currentStatus: "PENDING",
    plannedAmountMinor: 20000n,
    currentSettledAmountMinor: 0n,
    settlementAmountMinor: 10000n,
    mode: "PARTIAL",
  });
  assertEquals(partial.nextSettledAmountMinor, 10000n);
  assertEquals(partial.nextStatus, "PARTIALLY_SETTLED");

  const finalDivergent = computeEntrySettlementTransition({
    currentStatus: "PARTIALLY_SETTLED",
    plannedAmountMinor: 20000n,
    currentSettledAmountMinor: 10000n,
    settlementAmountMinor: 14000n,
    mode: "FINAL",
  });
  assertEquals(finalDivergent.nextSettledAmountMinor, 24000n);
  assertEquals(finalDivergent.nextStatus, "SETTLED");

  assertThrows(
    () =>
      computeEntrySettlementTransition({
        currentStatus: "CANCELLED",
        plannedAmountMinor: 20000n,
        currentSettledAmountMinor: 0n,
        settlementAmountMinor: 10000n,
        mode: "FINAL",
      }),
    DomainInvariantError,
  );
});

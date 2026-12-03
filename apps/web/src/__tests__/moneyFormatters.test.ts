import { describe, expect, it } from "vitest";
import {
  convertMinorWithPairRate,
  formatCivilDateBR,
  formatMinor,
  formatVariancePair,
  parseUserMoneyToMinor,
} from "@/shared/money/moneyFormatters.ts";

describe("moneyFormatters (precisão monetária ADR-003 sem float)", () => {
  it("converte entradas mascaradas e coladas sem erro de ponto flutuante", () => {
    expect(parseUserMoneyToMinor("R$ 1.540,25", "BRL")).toBe(154025);
    expect(parseUserMoneyToMinor("1540.25", "BRL")).toBe(154025);
    expect(parseUserMoneyToMinor("240,00", "BRL")).toBe(24000);
    expect(parseUserMoneyToMinor("1.500", "JPY")).toBe(1500);
    expect(
      parseUserMoneyToMinor("-25,00", "BRL", { allowNegative: true }),
    ).toBe(-2500);
    expect(parseUserMoneyToMinor("-25,00", "BRL")).toBeNull();
  });

  it("calcula conversão multimoeda determinística sem dízimas", () => {
    // 1.100,00 BRL a 1 USD = 5.50 BRL => exatos US$ 200,00 (20000 minor)
    const targetUsd = convertMinorWithPairRate(
      110_000,
      "BRL",
      "USD",
      "USD",
      "BRL",
      "5.50000000",
    );
    expect(targetUsd).toBe(20_000);
  });

  it("preserva planejado vs realizado e calcula variação percentual", () => {
    const variance = formatVariancePair(20_000, 24_000, "BRL");
    expect(variance.diffMinor).toBe(4_000);
    expect(variance.percentText).toBe("+20,00%");
    expect(variance.isZero).toBe(false);
  });

  it("formata datas civis YYYY-MM-DD sem deslocamento de fuso horário UTC", () => {
    expect(formatCivilDateBR("2026-11-27")).toBe("27/11/2026");
    expect(formatCivilDateBR("2026-01-01")).toBe("01/01/2026");
    expect(formatMinor(24000, "BRL")).toContain("240,00");
  });
});

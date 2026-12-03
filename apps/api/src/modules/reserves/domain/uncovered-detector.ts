import type { FinancialWarning } from "@finance/contracts";
import { Money } from "@finance/money";

export interface AccountCoverageInput {
  readonly accountId: string;
  readonly accountName: string;
  readonly currencyCode: string;
  readonly isLiquid: boolean;
  readonly bankBalanceNativeMinor: bigint;
  readonly linkedReservedNativeMinor: bigint;
  readonly hasLinkedActiveReserves: boolean;
}

export interface UncoveredDetectionResult {
  readonly warnings: FinancialWarning[];
  readonly accountStatuses: ReadonlyArray<{
    readonly accountId: string;
    readonly isUncovered: boolean;
    readonly deficitMinor: bigint;
  }>;
}

/**
 * Pure Two-Level Uncovered Reserve Detector (RF-040, PD-01 Option A, ADR-013).
 *
 * - Level 1 (UNCOVERED_RESERVE_ACCOUNT): Evaluates every active account with linked active
 *   reserves in its native currency (regardless of isLiquid).
 * - Level 2 (UNCOVERED_RESERVE_CONTEXT): Compares liquid bank liquidity against
 *   (global reserves + reserves linked to liquid accounts) in context default currency,
 *   isolating illiquid dedicated reserves to Level 1 so no false alerts occur.
 *
 * Never throws or blocks real banking operations.
 */
export function detectUncoveredReserves(params: {
  contextId: string;
  contextName?: string;
  contextCurrencyCode: string;
  accounts: readonly AccountCoverageInput[];
  liquidBankInContextCurrencyMinor: bigint;
  globalReservedInContextCurrencyMinor: bigint;
  linkedLiquidReservedInContextCurrencyMinor: bigint;
}): UncoveredDetectionResult {
  const warnings: FinancialWarning[] = [];
  const accountStatuses: Array<{
    accountId: string;
    isUncovered: boolean;
    deficitMinor: bigint;
  }> = [];

  // Level 1: Per linked account in native currency
  for (const acc of params.accounts) {
    if (!acc.hasLinkedActiveReserves) {
      accountStatuses.push({
        accountId: acc.accountId,
        isUncovered: false,
        deficitMinor: 0n,
      });
      continue;
    }

    if (acc.bankBalanceNativeMinor < acc.linkedReservedNativeMinor) {
      const deficit = acc.linkedReservedNativeMinor -
        acc.bankBalanceNativeMinor;
      const reservedFmt = Money.fromMinor(
        acc.linkedReservedNativeMinor,
        acc.currencyCode,
      ).format("pt-BR");
      const balanceFmt = Money.fromMinor(
        acc.bankBalanceNativeMinor,
        acc.currencyCode,
      ).format("pt-BR");
      const deficitFmt = Money.fromMinor(deficit, acc.currencyCode).format(
        "pt-BR",
      );

      warnings.push({
        code: "UNCOVERED_RESERVE_ACCOUNT",
        message:
          `Reserva descoberta na conta "${acc.accountName}": há ${reservedFmt} reservados nela, mas o saldo atual é ${balanceFmt} (déficit de cobertura de ${deficitFmt}).`,
        contextId: params.contextId,
        accountId: acc.accountId,
        deficitMinor: Number(deficit),
        currencyCode: acc.currencyCode,
      });

      accountStatuses.push({
        accountId: acc.accountId,
        isUncovered: true,
        deficitMinor: deficit,
      });
    } else {
      accountStatuses.push({
        accountId: acc.accountId,
        isUncovered: false,
        deficitMinor: 0n,
      });
    }
  }

  // Level 2: Consolidated context liquidity (liquid accounts vs global + liquid-linked reserves)
  const dependentReserved = params.globalReservedInContextCurrencyMinor +
    params.linkedLiquidReservedInContextCurrencyMinor;

  if (
    dependentReserved > 0n &&
    params.liquidBankInContextCurrencyMinor < dependentReserved
  ) {
    const deficit = dependentReserved - params.liquidBankInContextCurrencyMinor;
    const reservedFmt = Money.fromMinor(
      dependentReserved,
      params.contextCurrencyCode,
    ).format("pt-BR");
    const liquidFmt = Money.fromMinor(
      params.liquidBankInContextCurrencyMinor,
      params.contextCurrencyCode,
    ).format("pt-BR");
    const deficitFmt = Money.fromMinor(deficit, params.contextCurrencyCode)
      .format("pt-BR");
    const ctxLabel = params.contextName
      ? `no contexto "${params.contextName}"`
      : "no contexto";

    warnings.push({
      code: "UNCOVERED_RESERVE_CONTEXT",
      message:
        `Reserva descoberta ${ctxLabel}: o total reservado dependente de liquidez imediata (${reservedFmt}) supera o saldo líquido disponível (${liquidFmt}) em ${deficitFmt}.`,
      contextId: params.contextId,
      deficitMinor: Number(deficit),
      currencyCode: params.contextCurrencyCode,
    });
  }

  return { warnings, accountStatuses };
}

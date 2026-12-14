import type {
  FinancialAccountDto,
  FinancialEntryDto,
} from "@finance/contracts";
import type {
  AccountPaymentMethodDto,
  FinancialEntryViewDto,
} from "@/shared/api/services.ts";

export type EntryWithSettledAccountFields = FinancialEntryViewDto & {
  lastSettledAccountId?: string | null;
  settledAccountIds?: string[];
  lastSettledAccountName?: string | null;
};

export interface EntryAccountDisplayInfo {
  kind: "SETTLED" | "EXPECTED" | "NONE";
  accountId: string | null;
  accountName: string;
  expectedAccountName: string | null;
  paymentMethodId: string | null;
  paymentMethodName: string | null;
  combinedLabel: string;
}

export function resolveEntryDisplayAccount(
  entry: FinancialEntryDto | FinancialEntryViewDto,
  accounts: readonly FinancialAccountDto[],
  paymentMethodsByAccount?: Record<string, AccountPaymentMethodDto[]>,
): EntryAccountDisplayInfo {
  const ext = entry as EntryWithSettledAccountFields;
  const expectedAcc = entry.expectedAccountId
    ? accounts.find((a) => a.id === entry.expectedAccountId) ?? null
    : null;
  const expectedName = expectedAcc?.name ?? null;

  function resolvePmName(
    accId: string | null | undefined,
    pmId: string | null | undefined,
    pmName: string | null | undefined,
  ): string | null {
    if (pmName && pmName.trim()) return pmName.trim();
    if (!pmId) return null;
    if (accId && paymentMethodsByAccount?.[accId]) {
      const found = paymentMethodsByAccount[accId].find((m) => m.id === pmId);
      if (found) return found.name;
    }
    if (paymentMethodsByAccount) {
      for (const list of Object.values(paymentMethodsByAccount)) {
        const found = list.find((m) => m.id === pmId);
        if (found) return found.name;
      }
    }
    return null;
  }

  if (entry.settledAmountMinor > 0) {
    const settledId =
      ext.lastSettledAccountId ??
      (ext.settledAccountIds && ext.settledAccountIds.length > 0
        ? ext.settledAccountIds[ext.settledAccountIds.length - 1]
        : null) ??
      entry.expectedAccountId ??
      null;

    const settledPmId =
      ext.lastSettledPaymentMethodId ??
      (ext.settledPaymentMethodIds && ext.settledPaymentMethodIds.length > 0
        ? ext.settledPaymentMethodIds[ext.settledPaymentMethodIds.length - 1]
        : null) ??
      (settledId === entry.expectedAccountId ? ext.expectedPaymentMethodId : null) ??
      null;

    const pmName = resolvePmName(
      settledId,
      settledPmId,
      ext.lastSettledPaymentMethodName ??
        (settledId === entry.expectedAccountId
          ? ext.expectedPaymentMethodName
          : null),
    );

    const settledAcc = settledId
      ? accounts.find((a) => a.id === settledId) ?? null
      : null;
    const accName =
      settledAcc?.name ??
      ext.lastSettledAccountName ??
      expectedName ??
      "Conta movimentada";

    return {
      kind: "SETTLED",
      accountId: settledId,
      accountName: accName,
      expectedAccountName: expectedName,
      paymentMethodId: settledPmId ?? null,
      paymentMethodName: pmName,
      combinedLabel: pmName ? `${accName} · ${pmName}` : accName,
    };
  }

  if (expectedAcc) {
    const expectedPmId = ext.expectedPaymentMethodId ?? null;
    const pmName = resolvePmName(
      expectedAcc.id,
      expectedPmId,
      ext.expectedPaymentMethodName,
    );
    return {
      kind: "EXPECTED",
      accountId: expectedAcc.id,
      accountName: expectedAcc.name,
      expectedAccountName: expectedAcc.name,
      paymentMethodId: expectedPmId,
      paymentMethodName: pmName,
      combinedLabel: pmName
        ? `${expectedAcc.name} · ${pmName}`
        : expectedAcc.name,
    };
  }

  return {
    kind: "NONE",
    accountId: null,
    accountName: "A definir",
    expectedAccountName: null,
    paymentMethodId: null,
    paymentMethodName: null,
    combinedLabel: "A definir",
  };
}

import type {
  FinancialAccountDto,
  FinancialEntryDto,
} from "@finance/contracts";

export type EntryWithSettledAccountFields = FinancialEntryDto & {
  lastSettledAccountId?: string | null;
  settledAccountIds?: string[];
  lastSettledAccountName?: string | null;
};

export interface EntryAccountDisplayInfo {
  kind: "SETTLED" | "EXPECTED" | "NONE";
  accountId: string | null;
  accountName: string;
  expectedAccountName: string | null;
}

export function resolveEntryDisplayAccount(
  entry: FinancialEntryDto,
  accounts: readonly FinancialAccountDto[],
): EntryAccountDisplayInfo {
  const ext = entry as EntryWithSettledAccountFields;
  const expectedAcc = entry.expectedAccountId
    ? accounts.find((a) => a.id === entry.expectedAccountId) ?? null
    : null;
  const expectedName = expectedAcc?.name ?? null;

  if (entry.settledAmountMinor > 0) {
    const settledId =
      ext.lastSettledAccountId ??
      (ext.settledAccountIds && ext.settledAccountIds.length > 0
        ? ext.settledAccountIds[ext.settledAccountIds.length - 1]
        : null) ??
      null;

    if (settledId) {
      const settledAcc = accounts.find((a) => a.id === settledId) ?? null;
      return {
        kind: "SETTLED",
        accountId: settledId,
        accountName:
          settledAcc?.name ??
          ext.lastSettledAccountName ??
          expectedName ??
          "Conta movimentada",
        expectedAccountName: expectedName,
      };
    }

    if (ext.lastSettledAccountName) {
      return {
        kind: "SETTLED",
        accountId: entry.expectedAccountId,
        accountName: ext.lastSettledAccountName,
        expectedAccountName: expectedName,
      };
    }

    if (expectedAcc) {
      return {
        kind: "SETTLED",
        accountId: expectedAcc.id,
        accountName: expectedAcc.name,
        expectedAccountName: expectedAcc.name,
      };
    }

    return {
      kind: "SETTLED",
      accountId: null,
      accountName: "Conta movimentada",
      expectedAccountName: null,
    };
  }

  if (expectedAcc) {
    return {
      kind: "EXPECTED",
      accountId: expectedAcc.id,
      accountName: expectedAcc.name,
      expectedAccountName: expectedAcc.name,
    };
  }

  return {
    kind: "NONE",
    accountId: null,
    accountName: "A definir",
    expectedAccountName: null,
  };
}

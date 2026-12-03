import type { TenantTransaction } from "../../../shared/application/unit-of-work.ts";

export interface CommittedCardInvoiceRef {
  readonly invoiceId: string;
  readonly creditCardId: string;
  readonly contextId?: string;
  readonly cardName: string;
  readonly currencyCode: string;
  readonly dueDate: string;
  readonly closingDate: string;
  readonly remainingAmountMinor: bigint;
}

export interface CreditCardProjectionItemRef {
  readonly invoiceId: string;
  readonly invoiceStatus: string;
  readonly dueDate: string;
  readonly currencyCode: string;
  readonly amountMinor: bigint;
  readonly categoryId: string | null;
}

export interface CreditCardCommittedPort {
  listCommittedInvoicesInTx(
    tx: TenantTransaction,
    contextId: string,
    asOfDate: string,
  ): Promise<CommittedCardInvoiceRef[]>;
  listCommittedInvoicesForContextsInTx?(
    tx: TenantTransaction,
    contextIds: readonly string[],
    asOfDate: string,
  ): Promise<Map<string, CommittedCardInvoiceRef[]>>;
}

export interface CreditCardProjectionPort {
  listProjectionItemsInTx(
    tx: TenantTransaction,
    contextId: string,
    fromYm: string,
    toYm: string,
  ): Promise<CreditCardProjectionItemRef[]>;
}

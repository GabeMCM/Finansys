import { z } from "zod";
import type { AccountType } from "./ledger.ts";

export const PaymentMethodKindSchema = z.enum([
  "PIX",
  "TED",
  "DOC",
  "BOLETO",
  "DEBIT_CARD",
  "CASH",
  "DIRECT_DEBIT",
  "CHECK",
  "VOUCHER",
  "DIGITAL_WALLET",
  "OTHER",
]);
export type PaymentMethodKind = z.infer<typeof PaymentMethodKindSchema>;

export interface AccountPaymentMethodPresetDto {
  code: string;
  name: string;
  methodKind: PaymentMethodKind;
  isDefault: boolean;
  sortOrder: number;
}

export const DEFAULT_PAYMENT_METHODS_BY_ACCOUNT_TYPE: Record<
  AccountType,
  readonly AccountPaymentMethodPresetDto[]
> = {
  CHECKING: [
    {
      code: "PIX",
      name: "PIX",
      methodKind: "PIX",
      isDefault: true,
      sortOrder: 10,
    },
    {
      code: "DEBIT_CARD",
      name: "Cartão de Débito",
      methodKind: "DEBIT_CARD",
      isDefault: false,
      sortOrder: 20,
    },
    {
      code: "TED",
      name: "TED",
      methodKind: "TED",
      isDefault: false,
      sortOrder: 30,
    },
    {
      code: "BOLETO",
      name: "Boleto Bancário",
      methodKind: "BOLETO",
      isDefault: false,
      sortOrder: 40,
    },
    {
      code: "DIRECT_DEBIT",
      name: "Débito Automático",
      methodKind: "DIRECT_DEBIT",
      isDefault: false,
      sortOrder: 50,
    },
  ],
  SAVINGS: [
    {
      code: "PIX",
      name: "PIX",
      methodKind: "PIX",
      isDefault: true,
      sortOrder: 10,
    },
    {
      code: "TED",
      name: "TED",
      methodKind: "TED",
      isDefault: false,
      sortOrder: 20,
    },
    {
      code: "DEBIT_CARD",
      name: "Cartão de Débito",
      methodKind: "DEBIT_CARD",
      isDefault: false,
      sortOrder: 30,
    },
  ],
  DIGITAL_WALLET: [
    {
      code: "PIX",
      name: "PIX",
      methodKind: "PIX",
      isDefault: true,
      sortOrder: 10,
    },
    {
      code: "WALLET_BALANCE",
      name: "Saldo da Carteira",
      methodKind: "DIGITAL_WALLET",
      isDefault: false,
      sortOrder: 20,
    },
    {
      code: "DEBIT_CARD",
      name: "Cartão de Débito",
      methodKind: "DEBIT_CARD",
      isDefault: false,
      sortOrder: 30,
    },
    {
      code: "BOLETO",
      name: "Boleto Bancário",
      methodKind: "BOLETO",
      isDefault: false,
      sortOrder: 40,
    },
  ],
  CASH: [
    {
      code: "CASH",
      name: "Dinheiro em Espécie",
      methodKind: "CASH",
      isDefault: true,
      sortOrder: 10,
    },
  ],
  INVESTMENT: [
    {
      code: "TED",
      name: "TED",
      methodKind: "TED",
      isDefault: true,
      sortOrder: 10,
    },
    {
      code: "PIX",
      name: "PIX",
      methodKind: "PIX",
      isDefault: false,
      sortOrder: 20,
    },
  ],
  OTHER: [
    {
      code: "PIX",
      name: "PIX",
      methodKind: "PIX",
      isDefault: true,
      sortOrder: 10,
    },
    {
      code: "CASH",
      name: "Dinheiro em Espécie",
      methodKind: "CASH",
      isDefault: false,
      sortOrder: 20,
    },
    {
      code: "TED",
      name: "TED",
      methodKind: "TED",
      isDefault: false,
      sortOrder: 30,
    },
  ],
};

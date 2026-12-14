import type { AccountType, PaymentMethodKind } from "@finance/contracts";

export type { PaymentMethodKind };

export interface PaymentMethodPresetItem {
  name: string;
  methodKind: PaymentMethodKind;
  isDefault: boolean;
  sortOrder: number;
}

export const PAYMENT_METHOD_KIND_OPTIONS: readonly {
  value: PaymentMethodKind;
  label: string;
}[] = [
  { value: "PIX", label: "PIX" },
  { value: "DEBIT_CARD", label: "Cartão de Débito" },
  { value: "TED", label: "TED / Transferência" },
  { value: "DOC", label: "DOC" },
  { value: "BOLETO", label: "Boleto Bancário" },
  { value: "DIRECT_DEBIT", label: "Débito Automático" },
  { value: "CASH", label: "Dinheiro em Espécie" },
  { value: "DIGITAL_WALLET", label: "Saldo da Carteira" },
  { value: "VOUCHER", label: "Vale / Voucher" },
  { value: "CHECK", label: "Cheque" },
  { value: "OTHER", label: "Outro meio" },
];

export function humanizePaymentMethodKind(
  kind: PaymentMethodKind | string | undefined,
): string {
  if (!kind) return "Outro meio";
  return (
    PAYMENT_METHOD_KIND_OPTIONS.find((item) => item.value === kind)?.label ??
    "Outro meio"
  );
}

export const DEFAULT_PAYMENT_METHODS_BY_ACCOUNT_TYPE: Record<
  AccountType,
  readonly PaymentMethodPresetItem[]
> = {
  CHECKING: [
    { name: "PIX", methodKind: "PIX", isDefault: true, sortOrder: 10 },
    {
      name: "Cartão de Débito",
      methodKind: "DEBIT_CARD",
      isDefault: false,
      sortOrder: 20,
    },
    {
      name: "TED",
      methodKind: "TED",
      isDefault: false,
      sortOrder: 30,
    },
    {
      name: "Boleto Bancário",
      methodKind: "BOLETO",
      isDefault: false,
      sortOrder: 40,
    },
    {
      name: "Débito Automático",
      methodKind: "DIRECT_DEBIT",
      isDefault: false,
      sortOrder: 50,
    },
  ],
  SAVINGS: [
    { name: "PIX", methodKind: "PIX", isDefault: true, sortOrder: 10 },
    {
      name: "TED",
      methodKind: "TED",
      isDefault: false,
      sortOrder: 20,
    },
    {
      name: "Cartão de Débito",
      methodKind: "DEBIT_CARD",
      isDefault: false,
      sortOrder: 30,
    },
  ],
  DIGITAL_WALLET: [
    { name: "PIX", methodKind: "PIX", isDefault: true, sortOrder: 10 },
    {
      name: "Saldo da Carteira",
      methodKind: "DIGITAL_WALLET",
      isDefault: false,
      sortOrder: 20,
    },
  ],
  CASH: [
    {
      name: "Dinheiro em Espécie",
      methodKind: "CASH",
      isDefault: true,
      sortOrder: 10,
    },
  ],
  INVESTMENT: [
    {
      name: "TED / Transferência",
      methodKind: "TED",
      isDefault: true,
      sortOrder: 10,
    },
    { name: "PIX", methodKind: "PIX", isDefault: false, sortOrder: 20 },
  ],
  OTHER: [
    { name: "PIX", methodKind: "PIX", isDefault: true, sortOrder: 10 },
    {
      name: "TED",
      methodKind: "TED",
      isDefault: false,
      sortOrder: 20,
    },
  ],
};

export function getSuggestedPaymentMethodsForAccountType(
  accountType: AccountType,
): PaymentMethodPresetItem[] {
  return (
    DEFAULT_PAYMENT_METHODS_BY_ACCOUNT_TYPE[accountType] ??
    DEFAULT_PAYMENT_METHODS_BY_ACCOUNT_TYPE.OTHER
  ).map((item) => ({ ...item }));
}

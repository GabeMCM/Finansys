import {
  generateRecurrenceSlots,
  InstallmentSplitter,
  type RecurrenceCalendarSpec,
} from "@finance/money";
import { DomainInvariantError } from "../../../shared/domain/errors.ts";

export interface PlannedInstallment {
  readonly installmentNo: number;
  readonly amountMinor: bigint;
  readonly competenceDate: string;
  readonly dueDate: string;
}

/**
 * Generates exact N installment dates and amounts without repeating decimals (RF-032, RF-033).
 * Residual minor units are allocated to installment 1/N (PD-05 Marco 1),
 * or custom amounts are accepted if their sum exactly equals totalAmountMinor.
 */
export function buildCommitmentSchedule(params: {
  totalAmountMinor: bigint;
  installmentsCount: number;
  customInstallmentsMinor?: readonly number[];
  calendarSpec: Omit<RecurrenceCalendarSpec, "endDate">;
}): {
  installments: PlannedInstallment[];
  defaultInstallmentMinor: bigint;
  endDate: string;
} {
  const {
    totalAmountMinor,
    installmentsCount,
    customInstallmentsMinor,
    calendarSpec,
  } = params;

  let amounts: readonly bigint[];
  if (customInstallmentsMinor && customInstallmentsMinor.length > 0) {
    if (customInstallmentsMinor.length !== installmentsCount) {
      throw new DomainInvariantError(
        `A lista de parcelas personalizadas deve conter exatamente ${installmentsCount} itens.`,
      );
    }
    const customBigInts = customInstallmentsMinor.map((n) => BigInt(n));
    let sum = 0n;
    for (const v of customBigInts) {
      if (v <= 0n) {
        throw new DomainInvariantError(
          "Todas as parcelas devem ter valor maior que zero.",
          "NEGATIVE_OR_ZERO_AMOUNT",
        );
      }
      sum += v;
    }
    if (sum !== totalAmountMinor) {
      throw new DomainInvariantError(
        "A soma das parcelas personalizadas deve ser exatamente igual ao valor total contratado.",
      );
    }
    amounts = customBigInts;
  } else {
    amounts = InstallmentSplitter.splitMinor(
      totalAmountMinor,
      installmentsCount,
    );
  }

  // Generate at least N slots cleanly by stepping horizon in chunks if needed
  let yearsAhead = Math.max(2, Math.ceil(installmentsCount / 12) + 2);
  if (calendarSpec.frequency === "ANNUAL") {
    yearsAhead = installmentsCount + 2;
  } else if (
    calendarSpec.frequency === "CUSTOM" &&
    calendarSpec.customIntervalUnit === "MONTH"
  ) {
    yearsAhead = Math.ceil(
      (installmentsCount * (calendarSpec.customIntervalValue ?? 1)) / 12,
    ) + 2;
  }

  let slots = generateRecurrenceSlots(
    calendarSpec,
    calendarSpec.startDate,
    calendarSpec.startDate.addMonths(yearsAhead * 12),
  );

  while (slots.length < installmentsCount) {
    yearsAhead *= 2;
    slots = generateRecurrenceSlots(
      calendarSpec,
      calendarSpec.startDate,
      calendarSpec.startDate.addMonths(yearsAhead * 12),
    );
  }

  const chosenSlots = slots.slice(0, installmentsCount);
  const installments: PlannedInstallment[] = chosenSlots.map((slot, idx) => ({
    installmentNo: idx + 1,
    amountMinor: amounts[idx],
    competenceDate: slot.competenceDate.toString(),
    dueDate: slot.dueDate.toString(),
  }));

  const defaultInstallmentMinor = amounts.length > 1 ? amounts[1] : amounts[0];
  const endDate = installments[installments.length - 1].dueDate;

  return {
    installments,
    defaultInstallmentMinor,
    endDate,
  };
}

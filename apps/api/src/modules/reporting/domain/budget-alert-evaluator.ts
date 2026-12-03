import type { ProactiveAlertDto } from "@finance/contracts";
import { divideBigIntRoundHalfUp } from "@finance/money";

export interface BudgetUsageCandidate {
  readonly kind: "CATEGORY" | "COST_CENTER";
  readonly id: string;
  readonly name: string;
  readonly contextId: string;
  readonly contextName: string;
  readonly currencyCode: string;
  readonly actualMinor: bigint;
  readonly budgetMinor: bigint;
}

/**
 * Non-blocking threshold evaluator for category budgets and cost-center monthly limits (PD-07):
 * - >= 100.00% (10000 bps) -> BUDGET_EXCEEDED_100 (RED)
 * - >= 85.00% (8500 bps)  -> BUDGET_WARNING_85 (AMBER)
 */
export function evaluateBudgetAlerts(
  candidates: readonly BudgetUsageCandidate[],
): ProactiveAlertDto[] {
  const alerts: ProactiveAlertDto[] = [];

  for (const c of candidates) {
    if (c.budgetMinor <= 0n || c.actualMinor <= 0n) continue;
    const usageBps = Number(
      divideBigIntRoundHalfUp(c.actualMinor * 10_000n, c.budgetMinor),
    );
    const kindLabel = c.kind === "CATEGORY" ? "categoria" : "centro de custo";

    if (usageBps >= 10_000) {
      const percentStr = (usageBps / 100).toFixed(2).replace(".", ",");
      alerts.push({
        code: "BUDGET_EXCEEDED_100",
        severity: "RED",
        title: `Orçamento excedido (${c.name})`,
        message:
          `A ${kindLabel} "${c.name}" atingiu ${percentStr}% do orçamento previsto no período (${c.contextName}).`,
        contextId: c.contextId,
        contextName: c.contextName,
        entityId: c.id,
        dueDate: null,
        amountMinor: Number(c.actualMinor - c.budgetMinor),
        currencyCode: c.currencyCode,
        usagePercentBps: usageBps,
      });
    } else if (usageBps >= 8_500) {
      const percentStr = (usageBps / 100).toFixed(2).replace(".", ",");
      alerts.push({
        code: "BUDGET_WARNING_85",
        severity: "AMBER",
        title: `Orçamento próximo do limite (${c.name})`,
        message:
          `A ${kindLabel} "${c.name}" atingiu ${percentStr}% do orçamento previsto no período (${c.contextName}).`,
        contextId: c.contextId,
        contextName: c.contextName,
        entityId: c.id,
        dueDate: null,
        amountMinor: Number(c.budgetMinor - c.actualMinor),
        currencyCode: c.currencyCode,
        usagePercentBps: usageBps,
      });
    }
  }

  return alerts;
}

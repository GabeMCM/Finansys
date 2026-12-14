import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Tag, Trash2 } from "lucide-react";
import type { DistributionSliceDto } from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import {
  costCentersApi,
  type CostCenterViewDto,
  reportingApi,
} from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  formatMinor,
  monthBoundsFromYearMonth,
} from "@/shared/money/moneyFormatters.ts";
import { ToneBadge } from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { SafeDeleteConfirmModal } from "@/shared/ui/SafeDeleteConfirmModal.tsx";
import { currentYearMonth } from "../reporting/reportingHelpers.ts";
import { CostCenterDrawer } from "./CostCenterDrawer.tsx";

export function CostCentersPage() {
  const { hasPermission } = useAuth();
  const { contexts, activeContext } = useFinanceWorkspace();
  const { pushToast } = useToast();

  const [selectedCtxId, setSelectedCtxId] = useState(activeContext?.id ?? "");
  const [includeInactive, setIncludeInactive] = useState(false);
  const [costCenters, setCostCenters] = useState<CostCenterViewDto[]>([]);
  const [spentByCostCenter, setSpentByCostCenter] = useState<
    Record<string, number>
  >({});
  const [loading, setLoading] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<CostCenterViewDto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CostCenterViewDto | null>(
    null,
  );

  useEffect(() => {
    if (!selectedCtxId && contexts[0]) {
      setSelectedCtxId(contexts[0].id);
    }
  }, [contexts, selectedCtxId]);

  const currentCtx = contexts.find((c) => c.id === selectedCtxId) ?? null;
  const canManage = currentCtx
    ? hasPermission(currentCtx.id, "category:manage")
    : false;
  const canReadReport = currentCtx
    ? hasPermission(currentCtx.id, "report:read")
    : false;

  const loadData = useCallback(async () => {
    if (!selectedCtxId || !currentCtx) return;
    setLoading(true);
    try {
      const ym = currentYearMonth(currentCtx.timezone);
      const [yStr, mStr] = ym.split("-");
      const bounds = monthBoundsFromYearMonth(Number(yStr), Number(mStr));

      const [ccRes, dashRes] = await Promise.all([
        costCentersApi.listCostCenters(selectedCtxId, { includeInactive }),
        canReadReport
          ? reportingApi
              .getDashboard({
                contextIds: selectedCtxId,
                from: bounds.from,
                to: bounds.to,
                targetCurrency: currentCtx.defaultCurrencyCode,
              })
              .catch(() => null)
          : Promise.resolve(null),
      ]);

      setCostCenters(ccRes.data);

      const spentMap: Record<string, number> = {};
      const slices: DistributionSliceDto[] =
        dashRes?.data?.expenseByCostCenter ?? [];
      for (const slice of slices) {
        if (slice.id) {
          spentMap[slice.id] = Math.abs(slice.amountMinor);
        }
      }
      setSpentByCostCenter(spentMap);
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setLoading(false);
    }
  }, [selectedCtxId, currentCtx, includeInactive, canReadReport, pushToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[20px] leading-7 font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Centros de Custo
          </h1>
          <p className="text-[13px] text-[var(--text-secondary)]">
            Agrupamentos opcionais por departamento, projeto ou unidade familiar, com teto mensal configurável.
          </p>
        </div>

        {canManage && currentCtx && (
          <Button
            variant="primary"
            size="sm"
            iconLeft={<Plus className="w-4 h-4" aria-hidden="true" />}
            onClick={() => {
              setEditing(null);
              setDrawerOpen(true);
            }}
          >
            Novo centro de custo
          </Button>
        )}
      </div>

      <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label
              htmlFor="cc-ctx-select"
              className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-1"
            >
              Perfil financeiro
            </label>
            <select
              id="cc-ctx-select"
              value={selectedCtxId}
              onChange={(e) => setSelectedCtxId(e.target.value)}
              className="ledger-input h-8 text-[13px] min-w-[200px]"
            >
              {contexts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.defaultCurrencyCode})
                </option>
              ))}
            </select>
          </div>

          <label className="inline-flex items-center gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer mt-4">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(e) => setIncludeInactive(e.target.checked)}
              className="accent-[var(--accent-primary)]"
            />
            <span>Mostrar arquivados</span>
          </label>
        </div>
      </div>

      <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
        {loading ? (
          <div className="p-6 text-center text-[13px] text-[var(--text-muted)]">
            Carregando centros de custo...
          </div>
        ) : costCenters.length === 0 ? (
          <EmptyState
            icon={<Tag className="w-5 h-5" aria-hidden="true" />}
            title="Nenhum centro de custo cadastrado"
            description="O uso é facultativo: quando cadastrados, permitem analisar despesas por projeto ou área no DRE e no Dashboard."
            action={
              canManage && currentCtx ? (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setEditing(null);
                    setDrawerOpen(true);
                  }}
                >
                  Criar primeiro centro de custo
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-hairline)] text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                  <th className="py-2.5 px-4">Centro de custo</th>
                  <th className="py-2.5 px-3">Situação</th>
                  <th className="py-2.5 px-3 text-right">Realizado no mês</th>
                  <th className="py-2.5 px-3 text-right">Teto mensal</th>
                  <th className="py-2.5 px-3 w-52">Consumo do teto</th>
                  {canManage && <th className="py-2.5 px-4 text-right">Ações</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)] text-[13px]">
                {costCenters.map((cc) => {
                  const spent = spentByCostCenter[cc.id] ?? 0;
                  const limit = cc.monthlyBudgetLimitMinor;
                  const pct = limit && limit > 0
                    ? Math.round((spent / limit) * 100)
                    : null;
                  const barWidth = pct !== null ? Math.min(100, pct) : 0;
                  const barColor =
                    pct !== null && pct >= 100
                      ? "var(--semantic-expense)"
                      : pct !== null && pct >= 85
                      ? "var(--semantic-warning)"
                      : "var(--accent-primary)";

                  return (
                    <tr key={cc.id} className="hover:bg-[var(--bg-surface-subtle)]">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[var(--text-primary)]">
                            {cc.name}
                          </span>
                          {cc.code && (
                            <span className="font-mono-ledger text-[11px] px-1.5 py-0.5 rounded bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[var(--text-secondary)]">
                              {cc.code}
                            </span>
                          )}
                        </div>
                        {cc.description && (
                          <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                            {cc.description}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <ToneBadge tone={cc.isActive ? "income" : "neutral"}>
                          {cc.isActive ? "Ativo" : "Arquivado"}
                        </ToneBadge>
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums font-medium text-[var(--text-primary)]">
                        {formatMinor(spent, cc.currencyCode)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-[var(--text-secondary)]">
                        {limit !== null
                          ? formatMinor(limit, cc.currencyCode)
                          : "Sem teto"}
                      </td>
                      <td className="py-3 px-3">
                        {pct !== null ? (
                          <div className="space-y-1">
                            <div
                              role="progressbar"
                              aria-label={`Consumo do teto mensal de ${cc.name}`}
                              aria-valuenow={pct}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              className="h-2 w-full rounded-full bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] overflow-hidden"
                            >
                              <div
                                className="h-full rounded-full transition-[width] duration-200"
                                style={{
                                  width: `${barWidth}%`,
                                  backgroundColor: barColor,
                                }}
                              />
                            </div>
                            <div
                              className={`text-[11px] tabular-nums text-right ${
                                pct >= 100
                                  ? "font-semibold text-[var(--semantic-expense)]"
                                  : pct >= 85
                                  ? "font-semibold text-[var(--semantic-warning)]"
                                  : "text-[var(--text-muted)]"
                              }`}
                            >
                              {pct}% consumido
                            </div>
                          </div>
                        ) : (
                          <span className="text-[12px] text-[var(--text-muted)]">
                            Sem limite configurado
                          </span>
                        )}
                      </td>
                      {canManage && (
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              iconLeft={
                                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                              }
                              onClick={() => {
                                setEditing(cc);
                                setDrawerOpen(true);
                              }}
                            >
                              Editar
                            </Button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(cc)}
                              aria-label={`Excluir ${cc.name}`}
                              title="Excluir definitivamente"
                              className="p-1.5 rounded-[var(--radius-xs)] text-[var(--text-secondary)] hover:text-[var(--semantic-expense)] hover:bg-[var(--semantic-expense-bg)] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {currentCtx && (
        <CostCenterDrawer
          open={drawerOpen}
          contextId={currentCtx.id}
          contextName={currentCtx.name}
          currencyCode={currentCtx.defaultCurrencyCode}
          editingCostCenter={editing}
          onClose={() => setDrawerOpen(false)}
          onSaved={loadData}
          onRequestDelete={(cc) => setDeleteTarget(cc)}
        />
      )}

      <SafeDeleteConfirmModal
        open={Boolean(deleteTarget)}
        entityLabel="centro de custo"
        itemName={deleteTarget?.name ?? ""}
        itemSummary={deleteTarget?.code ? `Código ${deleteTarget.code}` : undefined}
        blockedReason={
          deleteTarget && (deleteTarget.usageCount ?? 0) > 0
            ? `Existem ${deleteTarget.usageCount} lançamento(s), compras no cartão ou planejamentos vinculados a este centro de custo.`
            : null
        }
        alternatives={
          deleteTarget && deleteTarget.isActive
            ? [
                {
                  label: "Arquivar em vez de excluir",
                  onClick: async () => {
                    await costCentersApi.updateCostCenter(deleteTarget.id, {
                      isActive: false,
                    });
                    pushToast({
                      tone: "info",
                      message: `Centro de custo "${deleteTarget.name}" arquivado.`,
                    });
                    await loadData();
                  },
                },
              ]
            : []
        }
        onClose={() => setDeleteTarget(null)}
        onConfirmDelete={async () => {
          if (!deleteTarget) return;
          await costCentersApi.deleteCostCenter(deleteTarget.id);
          pushToast({
            tone: "success",
            message: `Centro de custo "${deleteTarget.name}" excluído definitivamente.`,
          });
          await loadData();
        }}
      />
    </div>
  );
}

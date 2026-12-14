import { useCallback, useEffect, useState } from "react";
import {
  ArrowDownLeft,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Lock,
  Pause,
  Pencil,
  PiggyBank,
  Play,
  RotateCcw,
  Square,
  Trash2,
  XCircle,
} from "lucide-react";
import type {
  PaginationMeta,
  ReserveDto,
  ReserveMovementDto,
  ReserveMovementType,
  SchedulePlannedVsActualDto,
} from "@finance/contracts";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { reservesApi } from "@/shared/api/services.ts";
import {
  humanizeUnknownError,
  humanizeWarningText,
} from "@/shared/errors/humanizeError.ts";
import {
  formatCivilDateBR,
  formatMinor,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import { ToneBadge } from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { Drawer } from "@/shared/ui/Drawer.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";
import { SafeDeleteConfirmModal } from "@/shared/ui/SafeDeleteConfirmModal.tsx";
import { MONTH_SHORT_PT } from "@/features/planning/planningLabels.ts";
import {
  describeRemainingTargetDate,
  formatReserveProgressBps,
  humanizeReserveMovement,
  humanizeReserveScheduleStatus,
  humanizeReserveStatus,
} from "./reserveLabels.ts";

export interface ReserveDetailDrawerProps {
  reserve: ReserveDto | null;
  canManage: boolean;
  contextTimezone?: string;
  onClose: () => void;
  onChanged: () => void;
  onOpenContribute: (reserve: ReserveDto) => void;
  onOpenRedeem: (reserve: ReserveDto, tab?: "FREE" | "EXPENSE") => void;
  onOpenEdit: (reserve: ReserveDto) => void;
  onOpenClosing: (reserve: ReserveDto, mode: "complete" | "cancel") => void;
  onRequestDelete?: (reserve: ReserveDto) => void;
}

export function ReserveDetailDrawer({
  reserve,
  canManage,
  contextTimezone,
  onClose,
  onChanged,
  onOpenContribute,
  onOpenRedeem,
  onOpenEdit,
  onOpenClosing,
  onRequestDelete,
}: ReserveDetailDrawerProps) {
  const { pushToast } = useToast();
  const today = todayCivilDate(contextTimezone);
  const currentYear = Number(today.slice(0, 4)) || new Date().getFullYear();

  const [detailTab, setDetailTab] = useState<"MOVEMENTS" | "SCHEDULE">(
    "MOVEMENTS",
  );
  const [liveReserve, setLiveReserve] = useState<ReserveDto | null>(reserve);
  const [movements, setMovements] = useState<ReserveMovementDto[]>([]);
  const [movFilter, setMovFilter] = useState<ReserveMovementType | "">("");
  const [movPage, setMovPage] = useState(1);
  const [movPagination, setMovPagination] = useState<PaginationMeta | null>(
    null,
  );
  const [loadingMovs, setLoadingMovs] = useState(false);

  const [pvaYear, setPvaYear] = useState(currentYear);
  const [pva, setPva] = useState<SchedulePlannedVsActualDto | null>(null);
  const [loadingPva, setLoadingPva] = useState(false);

  const [reverseTarget, setReverseTarget] =
    useState<ReserveMovementDto | null>(null);
  const [reverseReason, setReverseReason] = useState("");
  const [alsoReverseTransfer, setAlsoReverseTransfer] = useState(true);
  const [alsoReverseEntry, setAlsoReverseEntry] = useState(false);
  const [reversing, setReversing] = useState(false);
  const [reverseError, setReverseError] = useState<string | null>(null);
  const [updatingScheduleStatus, setUpdatingScheduleStatus] = useState(false);
  const [deleteScheduleOpen, setDeleteScheduleOpen] = useState(false);

  useEffect(() => {
    setLiveReserve(reserve);
    if (reserve) {
      setMovPage(1);
      setMovFilter("");
      setPvaYear(currentYear);
    }
  }, [reserve, currentYear]);

  const loadMovements = useCallback(async () => {
    if (!reserve) return;
    setLoadingMovs(true);
    try {
      const [resRes, movRes] = await Promise.all([
        reservesApi.getById(reserve.id).catch(() => null),
        reservesApi.listMovements(reserve.id, {
          movementType: movFilter || undefined,
          page: movPage,
          pageSize: 15,
        }),
      ]);
      if (resRes?.data) setLiveReserve(resRes.data);
      setMovements(movRes.data);
      setMovPagination(movRes.pagination);
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setLoadingMovs(false);
    }
  }, [reserve, movFilter, movPage, pushToast]);

  const loadPlannedVsActual = useCallback(async () => {
    if (!reserve) return;
    setLoadingPva(true);
    try {
      const res = await reservesApi.getPlannedVsActual(reserve.id, {
        year: pvaYear,
      });
      setPva(res.data);
    } catch {
      setPva(null);
    } finally {
      setLoadingPva(false);
    }
  }, [reserve, pvaYear]);

  useEffect(() => {
    if (!reserve) return;
    if (detailTab === "MOVEMENTS") {
      void loadMovements();
    } else {
      void loadPlannedVsActual();
    }
  }, [reserve, detailTab, loadMovements, loadPlannedVsActual]);

  if (!reserve) return null;
  const current = liveReserve ?? reserve;
  const isActive = current.status === "ACTIVE";
  const fillPct = current.progressPercentBps !== null
    ? Math.min(100, current.progressPercentBps / 100)
    : 0;
  const horizonText = describeRemainingTargetDate(current.targetDate, today);

  async function handleScheduleStatus(nextStatus: "ACTIVE" | "PAUSED" | "ENDED") {
    setUpdatingScheduleStatus(true);
    try {
      const res = await reservesApi.updateScheduleStatus(current.id, {
        status: nextStatus,
      });
      setLiveReserve((prev) =>
        prev ? { ...prev, activeSchedule: res.data } : prev
      );
      pushToast({
        tone: "success",
        message: nextStatus === "PAUSED"
          ? "Lembretes mensais pausados."
          : nextStatus === "ACTIVE"
          ? "Lembretes mensais retomados."
          : "Lembretes mensais encerrados.",
      });
      onChanged();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setUpdatingScheduleStatus(false);
    }
  }

  async function handleConfirmReverse() {
    if (!reverseTarget) return;
    setReverseError(null);
    if (reverseReason.trim().length < 3) {
      setReverseError(
        "Informe o motivo para desfazer a movimentação (mínimo de 3 caracteres).",
      );
      return;
    }

    setReversing(true);
    try {
      const res = await reservesApi.reverseMovement(current.id, reverseTarget.id, {
        reason: reverseReason.trim(),
        alsoReverseTransfer: Boolean(reverseTarget.linkedTransferId) &&
          alsoReverseTransfer,
        alsoReverseLinkedEntry: Boolean(reverseTarget.linkedEntryId) &&
          alsoReverseEntry,
      });
      setLiveReserve(res.data.reserve);
      setReverseTarget(null);
      setReverseReason("");

      const linkedEntryWarning = res.warnings.find(
        (w) => w.code === "RESERVE_REVERSAL_LINKED_ENTRY",
      );
      pushToast({
        tone: linkedEntryWarning ? "info" : "success",
        message: linkedEntryWarning
          ? humanizeWarningText(linkedEntryWarning)
          : "Movimentação da reserva desfeita (estornada) com histórico preservado.",
      });
      void loadMovements();
      onChanged();
    } catch (err) {
      setReverseError(humanizeUnknownError(err).message);
    } finally {
      setReversing(false);
    }
  }

  return (
    <>
      <Drawer
        open={Boolean(reserve)}
        onClose={onClose}
        title={current.name}
        subtitle={
          <div className="flex flex-wrap items-center gap-2 mt-1">
            <ToneBadge
              tone={current.status === "ACTIVE"
                ? "neutral"
                : current.status === "COMPLETED"
                ? "income"
                : "expense"}
            >
              {humanizeReserveStatus(current.status)}
            </ToneBadge>
            <span className="text-[12px] text-[var(--text-secondary)]">
              {current.linkedAccountName
                ? `Vinculada: ${current.linkedAccountName}`
                : "Global no perfil"}
            </span>
            <span className="font-mono-ledger text-[11px] text-[var(--text-muted)]">
              {current.currencyCode}
            </span>
          </div>
        }
        widthClass="sm:max-w-[580px]"
      >
        <div className="space-y-5">
          {/* Resumo Patrimonial da Reserva */}
          <div className="p-4 rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]/50 space-y-3">
            <div className="flex items-baseline justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                  Saldo acumulado na reserva
                </div>
                <div className="text-[22px] font-semibold tabular-nums tracking-[-0.02em] text-[var(--flow-neutral)]">
                  {formatMinor(
                    current.accumulatedBalanceMinor,
                    current.currencyCode,
                  )}
                </div>
              </div>
              {current.targetAmountMinor !== null && (
                <div className="text-right">
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Meta ({formatReserveProgressBps(current.progressPercentBps)})
                  </div>
                  <div className="text-[14px] font-semibold tabular-nums text-[var(--text-primary)]">
                    {formatMinor(current.targetAmountMinor, current.currencyCode)}
                  </div>
                </div>
              )}
            </div>

            {current.targetAmountMinor !== null && (
              <div
                className="h-2 rounded-full bg-[var(--border-hairline)] overflow-hidden"
                role="progressbar"
                aria-valuenow={Math.round(fillPct)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full bg-[var(--flow-neutral)] transition-[width] duration-300"
                  style={{ width: `${fillPct}%` }}
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--text-secondary)]">
              <div className="flex flex-wrap items-center gap-3">
                {current.targetDate && (
                  <span>
                    Prazo: {formatCivilDateBR(current.targetDate)}
                    {horizonText ? ` · ${horizonText}` : ""}
                  </span>
                )}
                {current.suggestedMonthlyContributionMinor !== null &&
                  current.suggestedMonthlyContributionMinor > 0 && (
                  <span className="tabular-nums">
                    Sugerido/mês:{" "}
                    <strong>
                      {formatMinor(
                        current.suggestedMonthlyContributionMinor,
                        current.currencyCode,
                      )}
                    </strong>
                  </span>
                )}
              </div>
              {!isActive && (
                <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                  <Lock className="w-3 h-3" aria-hidden="true" />
                  Somente leitura
                </span>
              )}
            </div>

            {current.description && (
              <p className="text-[12px] text-[var(--text-secondary)] pt-2 border-t border-[var(--border-hairline)]">
                {current.description}
              </p>
            )}
          </div>

          {/* Barra de Ações */}
          {canManage && isActive && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                size="sm"
                iconLeft={<PiggyBank className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => onOpenContribute(current)}
              >
                Guardar na reserva
              </Button>
              <Button
                variant="secondary"
                size="sm"
                iconLeft={
                  <ArrowDownLeft className="w-3.5 h-3.5" aria-hidden="true" />
                }
                disabled={current.accumulatedBalanceMinor === 0}
                onClick={() => onOpenRedeem(current, "FREE")}
              >
                Retirar / Usar
              </Button>
              <Button
                variant="subtle"
                size="sm"
                iconLeft={<Pencil className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => onOpenEdit(current)}
              >
                Editar
              </Button>
              <div className="ml-auto flex items-center gap-1.5">
                <Button
                  variant="ghost"
                  size="sm"
                  iconLeft={
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  }
                  onClick={() => onOpenClosing(current, "complete")}
                >
                  Concluir
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  iconLeft={
                    <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  }
                  onClick={() => onOpenClosing(current, "cancel")}
                >
                  Cancelar
                </Button>
                {onRequestDelete && (
                  <Button
                    variant="ghost"
                    size="sm"
                    iconLeft={
                      <Trash2
                        className="w-3.5 h-3.5 text-[var(--semantic-expense)]"
                        aria-hidden="true"
                      />
                    }
                    onClick={() => onRequestDelete(current)}
                  >
                    Excluir
                  </Button>
                )}
              </div>
            </div>
          )}

          {canManage && !isActive && onRequestDelete && (
            <div className="flex items-center justify-end">
              <Button
                variant="danger"
                size="sm"
                iconLeft={<Trash2 className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => onRequestDelete(current)}
              >
                Excluir definitivamente
              </Button>
            </div>
          )}

          {/* Abas internas */}
          <div className="flex border-b border-[var(--border-hairline)] gap-4">
            <button
              type="button"
              onClick={() => setDetailTab("MOVEMENTS")}
              className={`pb-2 text-[13px] font-medium border-b-2 transition-colors cursor-pointer ${
                detailTab === "MOVEMENTS"
                  ? "border-[var(--accent-primary)] text-[var(--text-primary)]"
                  : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Histórico de Movimentações
            </button>
            <button
              type="button"
              onClick={() => setDetailTab("SCHEDULE")}
              className={`pb-2 text-[13px] font-medium border-b-2 transition-colors cursor-pointer ${
                detailTab === "SCHEDULE"
                  ? "border-[var(--accent-primary)] text-[var(--text-primary)]"
                  : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Cronograma &amp; Planejado vs. Realizado
            </button>
          </div>

          {detailTab === "MOVEMENTS" ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] text-[var(--text-secondary)]">
                  Trilha contábil imutável desta reserva
                </span>
                <select
                  aria-label="Filtrar movimentações da reserva"
                  value={movFilter}
                  onChange={(e) => {
                    setMovFilter(e.target.value as ReserveMovementType | "");
                    setMovPage(1);
                  }}
                  className="ledger-input h-8 text-[12px]"
                >
                  <option value="">Todas as movimentações</option>
                  <option value="CONTRIBUTION">Valores guardados (Aportes)</option>
                  <option value="RETURN_TO_FREE">Devoluções ao Saldo Livre</option>
                  <option value="EXPENSE_UTILIZATION">
                    Pagamentos de despesas
                  </option>
                  <option value="INVOICE_UTILIZATION">
                    Pagamentos de fatura
                  </option>
                  <option value="REVERSAL">Estornos (Desfeitos)</option>
                </select>
              </div>

              {loadingMovs ? (
                <p className="py-6 text-center text-[13px] text-[var(--text-muted)]">
                  Carregando movimentações...
                </p>
              ) : movements.length === 0 ? (
                <p className="py-6 text-center text-[13px] text-[var(--text-secondary)] border border-dashed border-[var(--border-hairline)] rounded-[var(--radius-sm)]">
                  Nenhuma movimentação registrada ainda para este filtro.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] rounded-[var(--radius-sm)]">
                  {movements.map((mov) => {
                    const label = humanizeReserveMovement(
                      mov.movementType,
                      Boolean(mov.linkedTransferId),
                    );
                    const isOut = mov.direction === "OUT";
                    const canReverse = canManage &&
                      isActive &&
                      mov.movementType !== "REVERSAL" &&
                      !mov.reversedByMovementId;

                    return (
                      <li
                        key={mov.id}
                        className="px-3.5 py-2.5 flex items-start justify-between gap-3 hover:bg-[var(--bg-surface-subtle)]/40"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[13px] font-medium text-[var(--text-primary)]">
                              {label}
                            </span>
                            {mov.reversedByMovementId && (
                              <ToneBadge tone="warning">Desfeita</ToneBadge>
                            )}
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)] flex flex-wrap items-center gap-2">
                            <span className="font-mono-ledger">
                              {formatCivilDateBR(mov.movementDate)}
                            </span>
                            {mov.linkedEntryDescription && (
                              <span>· Despesa: {mov.linkedEntryDescription}</span>
                            )}
                            {mov.linkedTransferDescription && (
                              <span>· {mov.linkedTransferDescription}</span>
                            )}
                            {mov.paymentMethodName && (
                              <span>· {mov.paymentMethodName}</span>
                            )}
                          </div>
                          {mov.notes && (
                            <p className="text-[12px] text-[var(--text-muted)]">
                              {mov.notes}
                            </p>
                          )}
                        </div>

                        <div className="text-right shrink-0 space-y-1">
                          <div
                            className={`text-[13px] font-semibold tabular-nums font-mono-ledger ${
                              isOut
                                ? "text-[var(--text-primary)]"
                                : "text-[var(--flow-neutral)]"
                            }`}
                          >
                            {isOut ? "−" : "+"}
                            {formatMinor(mov.amountMinor, mov.currencyCode)}
                          </div>
                          {canReverse && (
                            <button
                              type="button"
                              onClick={() => {
                                setReverseTarget(mov);
                                setReverseReason("");
                                setAlsoReverseTransfer(true);
                                setAlsoReverseEntry(false);
                                setReverseError(null);
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-link)] hover:underline cursor-pointer"
                            >
                              <RotateCcw
                                className="w-3 h-3"
                                aria-hidden="true"
                              />
                              Desfazer (Estornar)
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              {movPagination && movPagination.totalPages > 1 && (
                <div className="flex items-center justify-between text-[12px] text-[var(--text-secondary)]">
                  <span>
                    Página {movPagination.page} de {movPagination.totalPages}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="subtle"
                      size="sm"
                      disabled={movPage <= 1}
                      onClick={() => setMovPage((p) => Math.max(1, p - 1))}
                    >
                      Anterior
                    </Button>
                    <Button
                      variant="subtle"
                      size="sm"
                      disabled={movPage >= movPagination.totalPages}
                      onClick={() => setMovPage((p) => p + 1)}
                    >
                      Próxima
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Cronograma Recorrente */}
              <div className="p-3.5 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]/40 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-primary)]">
                    <CalendarClock className="w-4 h-4" aria-hidden="true" />
                    <span>Lembretes programados para guardar</span>
                  </div>
                  {current.activeSchedule && (
                    <ToneBadge
                      tone={current.activeSchedule.status === "ACTIVE"
                        ? "income"
                        : current.activeSchedule.status === "PAUSED"
                        ? "warning"
                        : "neutral"}
                    >
                      {humanizeReserveScheduleStatus(
                        current.activeSchedule.status,
                      )}
                    </ToneBadge>
                  )}
                </div>

                {current.activeSchedule ? (
                  <>
                    <div className="text-[12px] text-[var(--text-secondary)] flex flex-wrap gap-x-4 gap-y-1">
                      <span>
                        Valor programado:{" "}
                        <strong className="tabular-nums text-[var(--text-primary)]">
                          {formatMinor(
                            current.activeSchedule.plannedAmountMinor,
                            current.activeSchedule.currencyCode,
                          )}
                        </strong>
                      </span>
                      <span>
                        Dia preferido: {current.activeSchedule.nominalDay}
                      </span>
                      <span>
                        Modalidade:{" "}
                        {current.activeSchedule.defaultContributionMode ===
                            "TRANSFER"
                          ? "Com transferência"
                          : "Separar saldo existente"}
                      </span>
                    </div>

                    {canManage && isActive && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Button
                          size="sm"
                          variant="subtle"
                          onClick={() => onOpenEdit(current)}
                        >
                          Editar cronograma
                        </Button>
                        {current.activeSchedule.status === "ACTIVE" && (
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={updatingScheduleStatus}
                            iconLeft={
                              <Pause className="w-3 h-3" aria-hidden="true" />
                            }
                            onClick={() => handleScheduleStatus("PAUSED")}
                          >
                            Pausar
                          </Button>
                        )}
                        {current.activeSchedule.status === "PAUSED" && (
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={updatingScheduleStatus}
                            iconLeft={
                              <Play className="w-3 h-3" aria-hidden="true" />
                            }
                            onClick={() => handleScheduleStatus("ACTIVE")}
                          >
                            Retomar
                          </Button>
                        )}
                        {current.activeSchedule.status !== "ENDED" && (
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={updatingScheduleStatus}
                            iconLeft={
                              <Square className="w-3 h-3" aria-hidden="true" />
                            }
                            onClick={() => handleScheduleStatus("ENDED")}
                          >
                            Encerrar
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          iconLeft={
                            <Trash2
                              className="w-3 h-3 text-[var(--semantic-expense)]"
                              aria-hidden="true"
                            />
                          }
                          onClick={() => setDeleteScheduleOpen(true)}
                        >
                          Excluir cronograma
                        </Button>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--text-secondary)]">
                    <span>
                      Nenhum cronograma recorrente configurado para esta reserva.
                    </span>
                    {canManage && isActive && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => onOpenEdit(current)}
                      >
                        Configurar cronograma
                      </Button>
                    )}
                  </div>
                )}
              </div>

              {/* Comparativo Anual Planejado vs Realizado */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                    Planejado vs. Realizado no ano
                  </span>
                  <div className="inline-flex items-center border border-[var(--border-hairline)] rounded-[var(--radius-sm)] h-8 bg-[var(--bg-surface)]">
                    <button
                      type="button"
                      onClick={() => setPvaYear((y) => y - 1)}
                      aria-label="Ano anterior"
                      className="px-2 h-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <span className="px-2.5 text-[12px] font-mono-ledger font-semibold">
                      {pvaYear}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPvaYear((y) => y + 1)}
                      aria-label="Próximo ano"
                      className="px-2 h-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <ChevronRight
                        className="w-3.5 h-3.5"
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                </div>

                {loadingPva ? (
                  <p className="py-4 text-center text-[12px] text-[var(--text-muted)]">
                    Calculando comparativo anual...
                  </p>
                ) : !pva ? (
                  <p className="py-4 text-center text-[12px] text-[var(--text-secondary)] border border-dashed border-[var(--border-hairline)] rounded-[var(--radius-sm)]">
                    Sem dados anuais disponíveis para este período.
                  </p>
                ) : (
                  <div className="border border-[var(--border-hairline)] rounded-[var(--radius-sm)] overflow-hidden">
                    <table className="w-full border-collapse text-left text-[12px]">
                      <thead>
                        <tr className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-hairline)]">
                          <th className="py-2 px-3 font-semibold text-[var(--text-secondary)]">
                            Mês
                          </th>
                          <th className="py-2 px-3 text-right font-semibold text-[var(--text-secondary)]">
                            Planejado
                          </th>
                          <th className="py-2 px-3 text-right font-semibold text-[var(--text-secondary)]">
                            Aportado
                          </th>
                          <th className="py-2 px-3 text-right font-semibold text-[var(--text-secondary)]">
                            Desvio
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-hairline)]">
                        {pva.months.map((row) => (
                          <tr key={row.yearMonth}>
                            <td className="py-1.5 px-3 text-[var(--text-primary)]">
                              {MONTH_SHORT_PT[row.monthNumber - 1] ??
                                row.yearMonth}
                            </td>
                            <td className="py-1.5 px-3 text-right tabular-nums text-[var(--text-secondary)]">
                              {formatMinor(row.plannedMinor, pva.currencyCode)}
                            </td>
                            <td className="py-1.5 px-3 text-right tabular-nums font-medium text-[var(--flow-neutral)]">
                              {formatMinor(row.realizedMinor, pva.currencyCode)}
                            </td>
                            <td
                              className={`py-1.5 px-3 text-right tabular-nums ${
                                row.varianceMinor < 0
                                  ? "text-[var(--semantic-warning)]"
                                  : row.varianceMinor > 0
                                  ? "text-[var(--semantic-income)]"
                                  : "text-[var(--text-muted)]"
                              }`}
                            >
                              {row.varianceMinor === 0
                                ? "—"
                                : formatMinor(
                                  row.varianceMinor,
                                  pva.currencyCode,
                                  { signed: true },
                                )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-[var(--bg-surface-subtle)] border-t border-[var(--border-strong)] font-semibold">
                          <td className="py-2 px-3">Total {pva.year}</td>
                          <td className="py-2 px-3 text-right tabular-nums">
                            {formatMinor(
                              pva.totalPlannedMinor,
                              pva.currencyCode,
                            )}
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums text-[var(--flow-neutral)]">
                            {formatMinor(
                              pva.totalRealizedMinor,
                              pva.currencyCode,
                            )}
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums">
                            {formatMinor(
                              pva.totalRealizedMinor - pva.totalPlannedMinor,
                              pva.currencyCode,
                              { signed: true },
                            )}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </Drawer>

      {/* Modal de Desfazer Movimentação da Reserva */}
      <Modal
        open={Boolean(reverseTarget)}
        onClose={() => setReverseTarget(null)}
        title="Desfazer movimentação da reserva (Estorno)"
        subtitle={
          reverseTarget
            ? `${
              humanizeReserveMovement(
                reverseTarget.movementType,
                Boolean(reverseTarget.linkedTransferId),
              )
            } · ${
              formatMinor(reverseTarget.amountMinor, reverseTarget.currencyCode)
            }`
            : undefined
        }
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setReverseTarget(null)}
              disabled={reversing}
            >
              Cancelar
            </Button>
            <Button
              variant="danger"
              loading={reversing}
              onClick={handleConfirmReverse}
            >
              Confirmar estorno
            </Button>
          </>
        }
      >
        {reverseTarget && (
          <div className="space-y-3">
            <p className="text-[12px] text-[var(--text-secondary)]">
              O estorno cria um registro de correção na reserva, preservando todo
              o histórico para auditoria.
            </p>

            <div>
              <label
                htmlFor="res-rev-reason"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                Motivo para desfazer *
              </label>
              <input
                id="res-rev-reason"
                type="text"
                value={reverseReason}
                onChange={(e) => setReverseReason(e.target.value)}
                placeholder="Ex.: Valor guardado na reserva errada"
                className="ledger-input w-full"
                required
              />
            </div>

            {reverseTarget.linkedTransferId && (
              <label className="flex items-start gap-2 text-[12px] text-[var(--text-primary)] cursor-pointer p-2.5 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]/40">
                <input
                  type="checkbox"
                  checked={alsoReverseTransfer}
                  onChange={(e) => setAlsoReverseTransfer(e.target.checked)}
                  className="mt-0.5 accent-[var(--accent-primary)]"
                />
                <span>
                  Também desfazer (estornar) a transferência bancária vinculada
                  no extrato das contas
                </span>
              </label>
            )}

            {reverseTarget.linkedEntryId && (
              <label className="flex items-start gap-2 text-[12px] text-[var(--text-primary)] cursor-pointer p-2.5 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]/40">
                <input
                  type="checkbox"
                  checked={alsoReverseEntry}
                  onChange={(e) => setAlsoReverseEntry(e.target.checked)}
                  className="mt-0.5 accent-[var(--accent-primary)]"
                />
                <span>
                  Também desfazer (estornar) o pagamento da despesa vinculada (
                  {reverseTarget.linkedEntryDescription ?? "lançamento real"})
                </span>
              </label>
            )}

            {reverseError && (
              <p
                role="alert"
                className="text-[12px] text-[var(--semantic-expense)] bg-[var(--semantic-expense-bg)] border border-[var(--semantic-expense-border)] rounded-[var(--radius-sm)] px-3 py-2"
              >
                {reverseError}
              </p>
            )}
          </div>
        )}
      </Modal>

      <SafeDeleteConfirmModal
        open={deleteScheduleOpen}
        entityLabel="cronograma da reserva"
        itemName={current?.name ?? ""}
        itemSummary="Remove apenas os lembretes programados; o saldo já guardado permanece intacto."
        alternatives={
          current?.activeSchedule && current.activeSchedule.status !== "ENDED"
            ? [
                {
                  label: "Encerrar cronograma (mantém histórico)",
                  variant: "secondary",
                  onClick: () => {
                    setDeleteScheduleOpen(false);
                    void handleScheduleStatus("ENDED");
                  },
                },
              ]
            : []
        }
        onClose={() => setDeleteScheduleOpen(false)}
        onConfirmDelete={async () => {
          if (!current) return;
          await reservesApi.deleteSchedule(current.id);
          pushToast({
            tone: "success",
            title: "Cronograma excluído",
            message: `Os lembretes programados de "${current.name}" foram excluídos.`,
          });
          setDeleteScheduleOpen(false);
          onChanged();
          void loadMovements();
        }}
      />
    </>
  );
}

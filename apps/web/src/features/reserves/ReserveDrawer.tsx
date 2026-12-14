import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { CalendarClock, Info, Lock, PiggyBank, Trash2 } from "lucide-react";
import { CurrencyRegistry } from "@finance/money";
import type {
  CurrencyDto,
  FinancialAccountDto,
  ReserveContributionMode,
  ReserveDto,
  ReserveScheduleFrequency,
} from "@finance/contracts";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { reservesApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  formatMinor,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import { NeutralDreBadge } from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { Drawer } from "@/shared/ui/Drawer.tsx";
import { HelpTip } from "@/shared/ui/HelpTip.tsx";
import { ProtectedFieldNotice } from "@/shared/ui/SafeDeleteConfirmModal.tsx";
import {
  previewSuggestedMonthlyMinor,
  RESERVE_FREQUENCY_OPTIONS,
} from "./reserveLabels.ts";

const FALLBACK_CURRENCIES = CurrencyRegistry.list(true);

export interface ReserveDrawerProps {
  open: boolean;
  onClose: () => void;
  contextId: string;
  contextCurrencyCode: string;
  contextTimezone?: string;
  accounts: FinancialAccountDto[];
  currencies: CurrencyDto[];
  editingReserve?: ReserveDto | null;
  onSuccess: () => void;
  onRequestDelete?: (reserve: ReserveDto) => void;
}

export function ReserveDrawer({
  open,
  onClose,
  contextId,
  contextCurrencyCode,
  contextTimezone,
  accounts,
  currencies,
  editingReserve = null,
  onSuccess,
  onRequestDelete,
}: ReserveDrawerProps) {
  const { pushToast } = useToast();
  const isEditing = Boolean(editingReserve);
  const today = todayCivilDate(contextTimezone);

  const activeAccounts = useMemo(
    () => accounts.filter((a) => a.status === "ACTIVE"),
    [accounts],
  );
  const availableCurrencies = currencies.length > 0
    ? currencies
    : FALLBACK_CURRENCIES;

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [allocationKind, setAllocationKind] = useState<"GLOBAL" | "LINKED">(
    "GLOBAL",
  );
  const [linkedAccountId, setLinkedAccountId] = useState("");
  const [currencyCode, setCurrencyCode] = useState(contextCurrencyCode);
  const [targetAmountMinor, setTargetAmountMinor] = useState<number | null>(
    null,
  );
  const [targetDate, setTargetDate] = useState("");
  const [plannedMonthlyMinor, setPlannedMonthlyMinor] = useState<number | null>(
    null,
  );

  // Aporte inicial opcional (apenas criação)
  const [includeInitial, setIncludeInitial] = useState(false);
  const [initialMode, setInitialMode] = useState<ReserveContributionMode>(
    "VIRTUAL",
  );
  const [initialAmountMinor, setInitialAmountMinor] = useState<number | null>(
    null,
  );
  const [initialDate, setInitialDate] = useState(today);
  const [initialSourceAccountId, setInitialSourceAccountId] = useState("");

  // Cronograma recorrente opcional
  const [includeSchedule, setIncludeSchedule] = useState(false);
  const [scheduleAmountMinor, setScheduleAmountMinor] = useState<number | null>(
    null,
  );
  const [scheduleFrequency, setScheduleFrequency] =
    useState<ReserveScheduleFrequency>("MONTHLY");
  const [scheduleNominalDay, setScheduleNominalDay] = useState(5);
  const [scheduleSecondDay, setScheduleSecondDay] = useState(20);
  const [scheduleStartDate, setScheduleStartDate] = useState(today);
  const [scheduleMode, setScheduleMode] = useState<ReserveContributionMode>(
    "VIRTUAL",
  );
  const [scheduleSourceAccountId, setScheduleSourceAccountId] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [hasMovements, setHasMovements] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const lastInitKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      lastInitKeyRef.current = null;
      return;
    }
    const initKey = editingReserve ? `EDIT:${editingReserve.id}` : "CREATE";
    if (lastInitKeyRef.current === initKey) return;
    lastInitKeyRef.current = initKey;

    setErrorMsg(null);
    setFieldErrors({});
    if (editingReserve) {
      setHasMovements(editingReserve.accumulatedBalanceMinor > 0);
      setName(editingReserve.name);
      setDescription(editingReserve.description ?? "");
      setAllocationKind(editingReserve.linkedAccountId ? "LINKED" : "GLOBAL");
      setLinkedAccountId(editingReserve.linkedAccountId ?? "");
      setCurrencyCode(editingReserve.currencyCode);
      setTargetAmountMinor(editingReserve.targetAmountMinor);
      setTargetDate(editingReserve.targetDate ?? "");
      setPlannedMonthlyMinor(editingReserve.plannedMonthlyContributionMinor);
      setIncludeInitial(false);
      setInitialAmountMinor(null);

      if (editingReserve.activeSchedule) {
        const s = editingReserve.activeSchedule;
        setIncludeSchedule(true);
        setScheduleAmountMinor(s.plannedAmountMinor);
        setScheduleFrequency(s.frequency);
        setScheduleNominalDay(s.nominalDay);
        setScheduleSecondDay(s.semiMonthlySecondDay ?? 20);
        setScheduleStartDate(s.startDate);
        setScheduleMode(s.defaultContributionMode);
        setScheduleSourceAccountId(s.suggestedSourceAccountId ?? "");
      } else {
        setIncludeSchedule(false);
        setScheduleAmountMinor(
          editingReserve.plannedMonthlyContributionMinor ?? null,
        );
        setScheduleFrequency("MONTHLY");
        setScheduleNominalDay(5);
        setScheduleSecondDay(20);
        setScheduleStartDate(today);
        setScheduleMode("VIRTUAL");
        setScheduleSourceAccountId(activeAccounts[0]?.id ?? "");
      }
    } else {
      setHasMovements(false);
      setName("");
      setDescription("");
      setAllocationKind("GLOBAL");
      setLinkedAccountId(activeAccounts[0]?.id ?? "");
      setCurrencyCode(contextCurrencyCode);
      setTargetAmountMinor(null);
      setTargetDate("");
      setPlannedMonthlyMinor(null);
      setIncludeInitial(false);
      setInitialMode("VIRTUAL");
      setInitialAmountMinor(null);
      setInitialDate(today);
      setInitialSourceAccountId(activeAccounts[0]?.id ?? "");
      setIncludeSchedule(false);
      setScheduleAmountMinor(null);
      setScheduleFrequency("MONTHLY");
      setScheduleNominalDay(5);
      setScheduleSecondDay(20);
      setScheduleStartDate(today);
      setScheduleMode("VIRTUAL");
      setScheduleSourceAccountId(activeAccounts[0]?.id ?? "");
    }
  }, [open, editingReserve, contextCurrencyCode, activeAccounts, today]);

  useEffect(() => {
    if (!open || !editingReserve) return;
    let cancelled = false;
    void reservesApi
      .listMovements(editingReserve.id, { page: 1, pageSize: 1 })
      .then((res) => {
        if (!cancelled) {
          setHasMovements(
            editingReserve.accumulatedBalanceMinor > 0 || res.data.length > 0,
          );
        }
      })
      .catch(() => {
        // Fallback conservador já calculado pelo saldo acumulado
      });
    return () => {
      cancelled = true;
    };
  }, [open, editingReserve]);

  const effectiveLinkedAccount = useMemo(
    () =>
      allocationKind === "LINKED"
        ? activeAccounts.find((a) => a.id === linkedAccountId) ?? null
        : null,
    [allocationKind, activeAccounts, linkedAccountId],
  );

  // PD-03: Quando vinculada a conta bancária, a moeda da reserva é herdada e travada
  const effectiveCurrency = effectiveLinkedAccount
    ? effectiveLinkedAccount.currencyCode
    : currencyCode;

  const suggestedMonthlyPreview = useMemo(() => {
    const acc = editingReserve?.accumulatedBalanceMinor ??
      (includeInitial && initialAmountMinor ? initialAmountMinor : 0);
    return previewSuggestedMonthlyMinor(
      acc,
      targetAmountMinor,
      targetDate || null,
      today,
    );
  }, [
    editingReserve?.accumulatedBalanceMinor,
    includeInitial,
    initialAmountMinor,
    targetAmountMinor,
    targetDate,
    today,
  ]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setFieldErrors({});

    if (!name.trim()) {
      setFieldErrors({ name: "Informe um nome identificador para a reserva." });
      return;
    }

    if (allocationKind === "LINKED" && !linkedAccountId) {
      setFieldErrors({
        linkedAccountId: "Selecione a conta bancária vinculada ou use alocação Global.",
      });
      return;
    }

    if (includeInitial && (!initialAmountMinor || initialAmountMinor <= 0)) {
      setFieldErrors({
        initialAmountMinor: "Informe um valor inicial maior que zero para guardar.",
      });
      return;
    }

    if (
      includeInitial &&
      initialMode === "TRANSFER" &&
      !initialSourceAccountId
    ) {
      setFieldErrors({
        initialSourceAccountId: "Selecione a conta de origem para transferir o valor inicial.",
      });
      return;
    }

    if (
      includeSchedule &&
      (!scheduleAmountMinor || scheduleAmountMinor <= 0)
    ) {
      setFieldErrors({
        scheduleAmountMinor: "Informe o valor mensal programado maior que zero.",
      });
      return;
    }

    setSubmitting(true);
    try {
      let savedReserve: ReserveDto;

      if (editingReserve) {
        const res = await reservesApi.update(editingReserve.id, {
          name: name.trim(),
          description: description.trim() || null,
          linkedAccountId: allocationKind === "LINKED" ? linkedAccountId : null,
          ...( !hasMovements && effectiveCurrency !== editingReserve.currencyCode
            ? { currencyCode: effectiveCurrency }
            : {}),
          targetAmountMinor: targetAmountMinor ?? null,
          targetDate: targetDate || null,
          plannedMonthlyContributionMinor: plannedMonthlyMinor ?? null,
        });
        savedReserve = res.data;
      } else {
        const res = await reservesApi.create(contextId, {
          name: name.trim(),
          description: description.trim() || null,
          linkedAccountId: allocationKind === "LINKED" ? linkedAccountId : null,
          currencyCode: effectiveCurrency,
          targetAmountMinor: targetAmountMinor ?? null,
          targetDate: targetDate || null,
          plannedMonthlyContributionMinor: plannedMonthlyMinor ?? null,
          initialContribution: includeInitial && initialAmountMinor
            ? {
              mode: initialMode,
              amountMinor: initialAmountMinor,
              movementDate: initialDate,
              sourceAccountId: initialMode === "TRANSFER"
                ? initialSourceAccountId
                : undefined,
              targetAccountId: initialMode === "TRANSFER" && allocationKind === "LINKED"
                ? linkedAccountId
                : undefined,
            }
            : undefined,
        });
        savedReserve = res.data;
      }

      if (includeSchedule && scheduleAmountMinor && scheduleAmountMinor > 0) {
        await reservesApi.upsertSchedule(savedReserve.id, {
          plannedAmountMinor: scheduleAmountMinor,
          frequency: scheduleFrequency,
          nominalDay: Math.max(1, Math.min(31, scheduleNominalDay)),
          semiMonthlySecondDay: scheduleFrequency === "SEMI_MONTHLY"
            ? Math.max(1, Math.min(31, scheduleSecondDay))
            : null,
          startDate: scheduleStartDate || today,
          suggestedSourceAccountId: scheduleMode === "TRANSFER" && scheduleSourceAccountId
            ? scheduleSourceAccountId
            : null,
          defaultContributionMode: scheduleMode,
        });
      }

      pushToast({
        tone: "success",
        message: isEditing
          ? `Reserva "${savedReserve.name}" atualizada.`
          : `Reserva "${savedReserve.name}" criada com sucesso.`,
      });
      onSuccess();
      onClose();
    } catch (err) {
      const parsed = humanizeUnknownError(err);
      setErrorMsg(parsed.message);
      setFieldErrors(parsed.fieldErrors);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={isEditing ? "Editar reserva financeira" : "Nova reserva financeira"}
      subtitle={
        <span className="inline-flex items-center gap-1.5">
          <span>Destinação patrimonial que reduz o Saldo Livre sem alterar a DRE</span>
          <NeutralDreBadge />
        </span>
      }
      widthClass="sm:max-w-[520px]"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div>
            {isEditing && editingReserve && onRequestDelete && (
              <Button
                variant="danger"
                size="sm"
                iconLeft={<Trash2 className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => {
                  onClose();
                  onRequestDelete(editingReserve);
                }}
              >
                Excluir definitivamente
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={onClose} disabled={submitting}>
              Cancelar
            </Button>
            <Button
              type="submit"
              form="reserve-form"
              variant="primary"
              loading={submitting}
              iconLeft={<PiggyBank className="w-4 h-4" aria-hidden="true" />}
            >
              {isEditing ? "Salvar alterações" : "Criar reserva"}
            </Button>
          </div>
        </div>
      }
    >
      <form id="reserve-form" onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="res-name"
            className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
          >
            Nome da reserva *
          </label>
          <input
            id="res-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex.: Reserva de Emergência, Troca do Carro, IPVA"
            className="ledger-input w-full"
            required
          />
          {fieldErrors.name && (
            <p className="mt-1 text-[12px] text-[var(--semantic-expense)]">
              {fieldErrors.name}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="res-desc"
            className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
          >
            Objetivo ou observações (opcional)
          </label>
          <input
            id="res-desc"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ex.: Equivalente a 6 meses de custo fixo"
            className="ledger-input w-full"
          />
        </div>

        {/* Alocação: Global no Contexto vs Vinculada a Conta */}
        <div className="space-y-2 border border-[var(--border-hairline)] rounded-[var(--radius-sm)] p-3 bg-[var(--bg-surface-subtle)]/40">
          <div className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-secondary)]">
            <span>Alocação e Lastro Bancário</span>
            <HelpTip topicId="reserve.scopeAndAccount" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setAllocationKind("GLOBAL")}
              className={`px-3 py-2 rounded-[var(--radius-sm)] border text-left transition-colors cursor-pointer ${
                allocationKind === "GLOBAL"
                  ? "bg-[var(--bg-surface)] border-[var(--accent-primary)] text-[var(--text-primary)]"
                  : "bg-transparent border-[var(--border-hairline)] text-[var(--text-secondary)]"
              }`}
            >
              <div className="text-[12px] font-semibold">Global no perfil</div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Lastreada pelo conjunto de contas do perfil
              </div>
            </button>
            <button
              type="button"
              onClick={() => setAllocationKind("LINKED")}
              disabled={activeAccounts.length === 0}
              className={`px-3 py-2 rounded-[var(--radius-sm)] border text-left transition-colors cursor-pointer disabled:opacity-50 ${
                allocationKind === "LINKED"
                  ? "bg-[var(--bg-surface)] border-[var(--accent-primary)] text-[var(--text-primary)]"
                  : "bg-transparent border-[var(--border-hairline)] text-[var(--text-secondary)]"
              }`}
            >
              <div className="text-[12px] font-semibold">
                Vinculada a uma conta
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                Herdará a moeda da conta selecionada
              </div>
            </button>
          </div>

          {allocationKind === "LINKED" && (
            <div className="pt-1">
              <label
                htmlFor="res-linked-account"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                Conta bancária vinculada *
              </label>
              <select
                id="res-linked-account"
                value={linkedAccountId}
                onChange={(e) => setLinkedAccountId(e.target.value)}
                className="ledger-input w-full"
              >
                <option value="">Selecione uma conta...</option>
                {activeAccounts.map((acc) => {
                  const currencyIncompatible = isEditing &&
                    hasMovements &&
                    editingReserve &&
                    acc.currencyCode !== editingReserve.currencyCode;
                  return (
                    <option
                      key={acc.id}
                      value={acc.id}
                      disabled={Boolean(currencyIncompatible)}
                    >
                      {acc.name} ({acc.currencyCode} ·{" "}
                      {formatMinor(
                        acc.derivedCurrentBalanceMinor,
                        acc.currencyCode,
                      )}
                      {currencyIncompatible ? " — moeda incompatível" : ""})
                    </option>
                  );
                })}
              </select>
              {fieldErrors.linkedAccountId && (
                <p className="mt-1 text-[12px] text-[var(--semantic-expense)]">
                  {fieldErrors.linkedAccountId}
                </p>
              )}
            </div>
          )}

          {/* Moeda (Herdada se vinculada; editável se global e sem movimentações) */}
          <div className="pt-1">
            <label
              htmlFor="res-currency"
              className="flex items-center justify-between text-[12px] font-medium text-[var(--text-secondary)] mb-1"
            >
              <span>Moeda da reserva</span>
              {allocationKind === "LINKED" && (
                <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                  <Lock className="w-3 h-3" aria-hidden="true" />
                  Herdada da conta vinculada
                </span>
              )}
            </label>
            <select
              id="res-currency"
              value={effectiveCurrency}
              disabled={allocationKind === "LINKED" || (isEditing && hasMovements)}
              onChange={(e) => setCurrencyCode(e.target.value)}
              className="ledger-input w-full font-mono-ledger disabled:opacity-75"
            >
              {availableCurrencies.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} ({c.symbol})
                </option>
              ))}
            </select>
            {isEditing && hasMovements && allocationKind !== "LINKED" && (
              <ProtectedFieldNotice message="Esta reserva já possui movimentações registradas." />
            )}
          </div>
        </div>

        {/* Meta e Prazo */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <CurrencyInput
            id="res-target-amount"
            label="Meta financeira (opcional)"
            helpId="reserve.goalAndTargetDate"
            currencyCode={effectiveCurrency}
            valueMinor={targetAmountMinor}
            onChangeMinor={setTargetAmountMinor}
            hint="Deixe em branco se não houver teto."
          />

          <div>
            <label
              htmlFor="res-target-date"
              className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
            >
              Data-alvo (opcional)
            </label>
            <input
              id="res-target-date"
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="ledger-input w-full font-mono-ledger"
            />
          </div>
        </div>

        {suggestedMonthlyPreview !== null && (
          <div className="px-3 py-2.5 rounded-[var(--radius-sm)] bg-[var(--flow-neutral-bg)] border border-[var(--flow-neutral-border)] flex items-start justify-between gap-2 text-[12px] text-[var(--flow-neutral)]">
            <div className="flex items-start gap-2">
              <Info className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                Para alcançar esta meta no prazo, sugerimos guardar por mês{" "}
                <strong className="font-mono-ledger tabular-nums">
                  {formatMinor(suggestedMonthlyPreview, effectiveCurrency)}
                </strong>
                .
              </span>
            </div>
            {suggestedMonthlyPreview > 0 &&
              plannedMonthlyMinor !== suggestedMonthlyPreview && (
              <button
                type="button"
                onClick={() => setPlannedMonthlyMinor(suggestedMonthlyPreview)}
                className="text-[11px] font-semibold underline shrink-0 cursor-pointer"
              >
                Usar sugestão
              </button>
            )}
          </div>
        )}

        <CurrencyInput
          id="res-planned-monthly"
          label="Referência mensal planejada (opcional)"
          helpId="reserve.monthlySchedule"
          currencyCode={effectiveCurrency}
          valueMinor={plannedMonthlyMinor}
          onChangeMinor={setPlannedMonthlyMinor}
          allowZero
          hint="Ajuda a acompanhar seu ritmo de poupança."
        />

        {/* Aporte inicial opcional na criação */}
        {!isEditing && (
          <div className="border border-[var(--border-hairline)] rounded-[var(--radius-sm)] p-3 space-y-3">
            <label className="flex items-center gap-2 text-[13px] font-medium text-[var(--text-primary)] cursor-pointer">
              <input
                type="checkbox"
                checked={includeInitial}
                onChange={(e) => setIncludeInitial(e.target.checked)}
                className="accent-[var(--accent-primary)]"
              />
              <span>Guardar valor inicial agora</span>
            </label>

            {includeInitial && (
              <div className="space-y-3 pt-2 border-t border-[var(--border-hairline)]">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setInitialMode("VIRTUAL")}
                    className={`px-2.5 py-1.5 rounded-[var(--radius-xs)] border text-[12px] font-medium cursor-pointer ${
                      initialMode === "VIRTUAL"
                        ? "bg-[var(--bg-surface-subtle)] border-[var(--accent-primary)] text-[var(--text-primary)]"
                        : "border-[var(--border-hairline)] text-[var(--text-secondary)]"
                    }`}
                  >
                    Separar saldo existente
                  </button>
                  <button
                    type="button"
                    onClick={() => setInitialMode("TRANSFER")}
                    disabled={activeAccounts.length === 0}
                    className={`px-2.5 py-1.5 rounded-[var(--radius-xs)] border text-[12px] font-medium cursor-pointer disabled:opacity-50 ${
                      initialMode === "TRANSFER"
                        ? "bg-[var(--bg-surface-subtle)] border-[var(--accent-primary)] text-[var(--text-primary)]"
                        : "border-[var(--border-hairline)] text-[var(--text-secondary)]"
                    }`}
                  >
                    Com transferência bancária
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <CurrencyInput
                    id="res-init-amount"
                    label="Valor inicial *"
                    currencyCode={effectiveCurrency}
                    valueMinor={initialAmountMinor}
                    onChangeMinor={setInitialAmountMinor}
                    error={fieldErrors.initialAmountMinor}
                  />
                  <div>
                    <label
                      htmlFor="res-init-date"
                      className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                    >
                      Data do depósito na reserva
                    </label>
                    <input
                      id="res-init-date"
                      type="date"
                      value={initialDate}
                      onChange={(e) => setInitialDate(e.target.value)}
                      className="ledger-input w-full font-mono-ledger"
                    />
                  </div>
                </div>

                {initialMode === "TRANSFER" && (
                  <div>
                    <label
                      htmlFor="res-init-src"
                      className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                    >
                      Conta de origem da transferência *
                    </label>
                    <select
                      id="res-init-src"
                      value={initialSourceAccountId}
                      onChange={(e) =>
                        setInitialSourceAccountId(e.target.value)}
                      className="ledger-input w-full"
                    >
                      <option value="">Selecione...</option>
                      {activeAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} (
                          {formatMinor(
                            acc.derivedCurrentBalanceMinor,
                            acc.currencyCode,
                          )}
                          )
                        </option>
                      ))}
                    </select>
                    {fieldErrors.initialSourceAccountId && (
                      <p className="mt-1 text-[12px] text-[var(--semantic-expense)]">
                        {fieldErrors.initialSourceAccountId}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Cronograma recorrente opcional */}
        <div className="border border-[var(--border-hairline)] rounded-[var(--radius-sm)] p-3 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-[13px] font-medium text-[var(--text-primary)] cursor-pointer">
              <input
                type="checkbox"
                checked={includeSchedule}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setIncludeSchedule(checked);
                  if (
                    checked &&
                    scheduleAmountMinor === null &&
                    (plannedMonthlyMinor ?? suggestedMonthlyPreview)
                  ) {
                    setScheduleAmountMinor(
                      plannedMonthlyMinor ?? suggestedMonthlyPreview ?? null,
                    );
                  }
                }}
                className="accent-[var(--accent-primary)]"
              />
              <span>Programar lembretes mensais para guardar</span>
            </label>
            <div className="flex items-center gap-1.5">
              <HelpTip topicId="reserve.monthlySchedule" />
              <CalendarClock
                className="w-4 h-4 text-[var(--text-muted)]"
                aria-hidden="true"
              />
            </div>
          </div>

          {includeSchedule && (
            <div className="space-y-3 pt-2 border-t border-[var(--border-hairline)]">
              <p className="text-[11px] text-[var(--text-secondary)]">
                Lembretes programados não debitam sua conta sozinhos: você
                confirma em 1 clique todo mês.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <CurrencyInput
                  id="res-sch-amount"
                  label="Valor programado *"
                  currencyCode={effectiveCurrency}
                  valueMinor={scheduleAmountMinor}
                  onChangeMinor={setScheduleAmountMinor}
                  error={fieldErrors.scheduleAmountMinor}
                />
                <div>
                  <label
                    htmlFor="res-sch-freq"
                    className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                  >
                    Periodicidade
                  </label>
                  <select
                    id="res-sch-freq"
                    value={scheduleFrequency}
                    onChange={(e) =>
                      setScheduleFrequency(
                        e.target.value as ReserveScheduleFrequency,
                      )}
                    className="ledger-input w-full"
                  >
                    {RESERVE_FREQUENCY_OPTIONS.filter((f) => f.value !== "CUSTOM")
                      .map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label
                    htmlFor="res-sch-day"
                    className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                  >
                    Dia preferido
                  </label>
                  <input
                    id="res-sch-day"
                    type="number"
                    min={1}
                    max={31}
                    value={scheduleNominalDay}
                    onChange={(e) =>
                      setScheduleNominalDay(Number(e.target.value) || 1)}
                    className="ledger-input w-full font-mono-ledger"
                  />
                </div>
                {scheduleFrequency === "SEMI_MONTHLY" && (
                  <div>
                    <label
                      htmlFor="res-sch-day2"
                      className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                    >
                      2º dia do mês
                    </label>
                    <input
                      id="res-sch-day2"
                      type="number"
                      min={1}
                      max={31}
                      value={scheduleSecondDay}
                      onChange={(e) =>
                        setScheduleSecondDay(Number(e.target.value) || 20)}
                      className="ledger-input w-full font-mono-ledger"
                    />
                  </div>
                )}
                <div>
                  <label
                    htmlFor="res-sch-start"
                    className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                  >
                    Início
                  </label>
                  <input
                    id="res-sch-start"
                    type="date"
                    value={scheduleStartDate}
                    onChange={(e) => setScheduleStartDate(e.target.value)}
                    className="ledger-input w-full font-mono-ledger"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="res-sch-mode"
                    className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                  >
                    Modalidade sugerida
                  </label>
                  <select
                    id="res-sch-mode"
                    value={scheduleMode}
                    onChange={(e) =>
                      setScheduleMode(e.target.value as ReserveContributionMode)}
                    className="ledger-input w-full"
                  >
                    <option value="VIRTUAL">Separar saldo existente</option>
                    <option value="TRANSFER">Com transferência bancária</option>
                  </select>
                </div>
                {scheduleMode === "TRANSFER" && activeAccounts.length > 0 && (
                  <div>
                    <label
                      htmlFor="res-sch-src"
                      className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
                    >
                      Conta de origem sugerida
                    </label>
                    <select
                      id="res-sch-src"
                      value={scheduleSourceAccountId}
                      onChange={(e) =>
                        setScheduleSourceAccountId(e.target.value)}
                      className="ledger-input w-full"
                    >
                      {activeAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} ({acc.currencyCode})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {errorMsg && (
          <p
            role="alert"
            className="text-[12px] text-[var(--semantic-expense)] bg-[var(--semantic-expense-bg)] border border-[var(--semantic-expense-border)] rounded-[var(--radius-sm)] px-3 py-2"
          >
            {errorMsg}
          </p>
        )}
      </form>
    </Drawer>
  );
}

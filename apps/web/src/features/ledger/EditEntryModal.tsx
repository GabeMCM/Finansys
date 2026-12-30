import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Landmark, Lock, Trash2 } from "lucide-react";
import { CurrencyRegistry } from "@finance/money";
import type {
  CategoryDto,
  CostCenterDto,
  EntryKind,
  FinancialAccountDto,
  FinancialEntryDto,
} from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import {
  costCentersApi,
  type FinancialEntryViewDto,
  ledgerApi,
  type PrefillMonthActivitySummaryDto,
} from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { formatMinor } from "@/shared/money/moneyFormatters.ts";
import { Button } from "@/shared/ui/Button.tsx";
import {
  CategorySubcategorySelector,
  useMergedInlineCategories,
} from "@/shared/ui/CategorySubcategorySelector.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { formatEntryDisplayHeader } from "@/shared/ui/entryDisplayLabel.ts";
import { HelpTip, LabelWithHelp } from "@/shared/ui/HelpTip.tsx";
import {
  InlineAccountCreateModal,
  useMergedInlineAccounts,
} from "@/shared/ui/InlineAccountCreateModal.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";
import { PaymentMethodSelector } from "@/shared/ui/PaymentMethodSelector.tsx";
import { ProtectedFieldNotice } from "@/shared/ui/SafeDeleteConfirmModal.tsx";

const FALLBACK_CURRENCIES = CurrencyRegistry.list(true);

export interface EditEntryModalProps {
  entry: FinancialEntryDto | null;
  categories: CategoryDto[];
  accounts: FinancialAccountDto[];
  contextTimezone?: string;
  canDelete?: boolean;
  onClose: () => void;
  onSuccess: (updated: FinancialEntryDto) => void;
  onRequestDelete?: (entry: FinancialEntryDto) => void;
  onRequestReverse?: (entry: FinancialEntryDto) => void;
}

export function EditEntryModal({
  entry,
  categories,
  accounts,
  contextTimezone,
  canDelete = false,
  onClose,
  onSuccess,
  onRequestDelete,
  onRequestReverse,
}: EditEntryModalProps) {
  const { hasPermission } = useAuth();
  const { contexts, currencies, accountsLoadError, refreshWorkspace } =
    useFinanceWorkspace();
  const { pushToast } = useToast();

  const {
    accounts: mergedAccounts,
    registerCreatedAccount,
  } = useMergedInlineAccounts(accounts);
  const activeAccounts = useMemo(
    () => mergedAccounts.filter((a) => a.status === "ACTIVE"),
    [mergedAccounts],
  );

  const {
    categories: mergedCategories,
    registerCreatedCategory,
  } = useMergedInlineCategories(categories);

  const [entryKind, setEntryKind] = useState<EntryKind>("EXPENSE");
  const [currencyCode, setCurrencyCode] = useState("BRL");
  const [plannedAmountMinor, setPlannedAmountMinor] = useState<number | null>(
    null,
  );
  const [expectedAccountId, setExpectedAccountId] = useState("");
  const [expectedPaymentMethodId, setExpectedPaymentMethodId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [subcategoryId, setSubcategoryId] = useState("");
  const [costCenterId, setCostCenterId] = useState("");
  const [costCenters, setCostCenters] = useState<CostCenterDto[]>([]);
  const [dueDate, setDueDate] = useState("");
  const [competenceDate, setCompetenceDate] = useState("");
  const [initialStatus, setInitialStatus] = useState<"PENDING" | "PLANNED">(
    "PENDING",
  );
  const [notes, setNotes] = useState("");
  const [closedOverrideReason, setClosedOverrideReason] = useState("");
  const [needsClosedOverride, setNeedsClosedOverride] = useState(false);
  const [createAccountOpen, setCreateAccountOpen] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [monthActivitySummary, setMonthActivitySummary] =
    useState<PrefillMonthActivitySummaryDto | null>(null);

  const lastEntryIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!entry) {
      lastEntryIdRef.current = null;
      setMonthActivitySummary(null);
      return;
    }
    if (lastEntryIdRef.current === entry.id) return;
    lastEntryIdRef.current = entry.id;

    const ext = entry as FinancialEntryViewDto;
    setEntryKind(entry.entryKind);
    setCurrencyCode(entry.currencyCode);
    setPlannedAmountMinor(entry.plannedAmountMinor);
    setExpectedAccountId(entry.expectedAccountId ?? "");
    setExpectedPaymentMethodId(ext.expectedPaymentMethodId ?? "");
    setCategoryId(entry.categoryId);
    setSubcategoryId(entry.subcategoryId ?? "");
    setCostCenterId(entry.costCenterId ?? "");
    setDueDate(entry.dueDate);
    setCompetenceDate(entry.competenceDate);
    setInitialStatus(entry.status === "PLANNED" ? "PLANNED" : "PENDING");
    setNotes(entry.notes ?? "");
    setClosedOverrideReason("");
    setNeedsClosedOverride(false);
    setCreateAccountOpen(false);
    setErrorMsg(null);
    setFieldErrors({});
    setMonthActivitySummary(null);

    let active = true;
    costCentersApi
      .listCostCenters(entry.contextId, { includeInactive: false })
      .then((res) => {
        if (active && Array.isArray(res?.data)) {
          setCostCenters(res.data);
        }
      })
      .catch(() => {
        if (active) setCostCenters([]);
      });
    return () => {
      active = false;
    };
  }, [entry]);

  const selectedSubcategoryObj = useMemo(
    () =>
      subcategoryId
        ? mergedCategories.find((c) => c.id === subcategoryId) ?? null
        : null,
    [subcategoryId, mergedCategories],
  );
  const allowsMultipleMonthly =
    !subcategoryId || Boolean(selectedSubcategoryObj?.allowMultipleMonthlyEntries);

  useEffect(() => {
    if (
      !entry ||
      !categoryId ||
      !subcategoryId ||
      !selectedSubcategoryObj?.allowMultipleMonthlyEntries ||
      competenceDate.length < 7
    ) {
      setMonthActivitySummary(null);
      return;
    }
    let active = true;
    const competenceMonth = competenceDate.slice(0, 7);
    ledgerApi
      .getClassificationPrefill(entry.contextId, {
        entryKind,
        categoryId,
        subcategoryId,
        competenceMonth,
      })
      .then((res) => {
        if (!active) return;
        const summary = res?.data?.monthActivitySummary ?? null;
        setMonthActivitySummary(summary);
      })
      .catch(() => {
        if (active) setMonthActivitySummary(null);
      });
    return () => {
      active = false;
    };
  }, [
    entry,
    entryKind,
    categoryId,
    subcategoryId,
    selectedSubcategoryObj?.allowMultipleMonthlyEntries,
    competenceDate,
  ]);

  if (!entry) return null;

  const isIncome = entryKind === "INCOME";
  const hasPartialOrFullSettlement = entry.settledAmountMinor > 0;
  const isManualOrigin = entry.originType === "MANUAL";
  const canEditKindAndCurrency = !hasPartialOrFullSettlement && isManualOrigin;
  const isIndexed = entry.amountMode === "PERCENTAGE_OF_REVENUE";
  const canCreateAccount = hasPermission(entry.contextId, "account:write");
  const contextObj = contexts.find((c) => c.id === entry.contextId);
  const availableCurrencies =
    currencies.length > 0 ? currencies : FALLBACK_CURRENCIES;
  const displayHeader = formatEntryDisplayHeader(entry, mergedCategories);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!entry) return;
    setErrorMsg(null);
    setFieldErrors({});

    if (!categoryId) {
      setErrorMsg("Selecione uma categoria.");
      return;
    }
    if (!hasPartialOrFullSettlement && !isIndexed && (plannedAmountMinor === null || plannedAmountMinor < 0)) {
      setErrorMsg("Informe um valor previsto válido.");
      return;
    }
    if (needsClosedOverride && closedOverrideReason.trim().length < 5) {
      setErrorMsg(
        "Informe o motivo para alterar um ano já encerrado (mín. 5 caracteres).",
      );
      return;
    }

    setSubmitting(true);
    try {
      const { data: updated } = await ledgerApi.updateEntry(entry.id, {
        ...(canEditKindAndCurrency
          ? {
              entryKind,
              currencyCode,
            }
          : {}),
        plannedAmountMinor:
          !hasPartialOrFullSettlement && !isIndexed && plannedAmountMinor !== null
            ? plannedAmountMinor
            : undefined,
        categoryId,
        subcategoryId: subcategoryId || null,
        costCenterId: costCenterId || null,
        expectedAccountId: expectedAccountId || null,
        expectedPaymentMethodId: expectedAccountId
          ? expectedPaymentMethodId || null
          : null,
        competenceDate,
        dueDate,
        notes: notes.trim() || null,
        status: !hasPartialOrFullSettlement ? initialStatus : undefined,
        closedCycleOverrideReason: closedOverrideReason.trim() || undefined,
      });

      pushToast({
        tone: "success",
        message: "Lançamento atualizado com sucesso.",
      });
      onSuccess(updated);
      onClose();
    } catch (err) {
      const h = humanizeUnknownError(err);
      if (h.message.toLowerCase().includes("intervenção excepcional")) {
        setNeedsClosedOverride(true);
      }
      setErrorMsg(h.message);
      setFieldErrors(
        h.code === "SUBCATEGORY_MONTHLY_ENTRY_EXISTS" &&
          !h.fieldErrors.subcategoryId
          ? { ...h.fieldErrors, subcategoryId: h.message }
          : h.fieldErrors,
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={Boolean(entry)}
      onClose={onClose}
      title="Editar lançamento"
      subtitle={
        displayHeader.isAutoDerived
          ? displayHeader.title
          : `Registro histórico: ${displayHeader.title}`
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <div>
            {canDelete && onRequestDelete && (
              <Button
                variant="ghost"
                size="sm"
                iconLeft={<Trash2 className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => {
                  const target = entry;
                  onClose();
                  onRequestDelete(target);
                }}
              >
                Excluir definitivamente
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={submitting}
              onClick={(e) => void handleSubmit(e)}
            >
              Salvar alterações
            </Button>
          </div>
        </div>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {hasPartialOrFullSettlement && (
          <ProtectedFieldNotice
            message="Este lançamento já possui pagamento/recebimento ativo no extrato; tipo, moeda e valor ficam protegidos."
            actionLabel={
              onRequestReverse
                ? isIncome
                  ? "Desfazer recebimento"
                  : "Desfazer pagamento"
                : undefined
            }
            onAction={
              onRequestReverse
                ? () => {
                    const target = entry;
                    onClose();
                    onRequestReverse(target);
                  }
                : undefined
            }
          />
        )}

        {canEditKindAndCurrency && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <LabelWithHelp
                htmlFor="edit-entry-kind"
                label="Tipo de lançamento"
                topicId="entry.kind"
                labelClassName="block text-[12px] font-medium text-[var(--text-secondary)]"
              />
              <select
                id="edit-entry-kind"
                value={entryKind}
                onChange={(e) => {
                  const nextKind = e.target.value as EntryKind;
                  setEntryKind(nextKind);
                  const currentCat = mergedCategories.find(
                    (c) => c.id === categoryId,
                  );
                  if (currentCat && currentCat.nature !== nextKind) {
                    setCategoryId("");
                    setSubcategoryId("");
                  }
                }}
                className="ledger-input text-[13px]"
              >
                <option value="EXPENSE">Despesa</option>
                <option value="INCOME">Receita</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="edit-entry-currency"
                className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
              >
                Moeda
              </label>
              <select
                id="edit-entry-currency"
                value={currencyCode}
                onChange={(e) => setCurrencyCode(e.target.value)}
                className="ledger-input font-mono-ledger text-[13px]"
              >
                {availableCurrencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol})
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        <div className="p-3 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]/50 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <LabelWithHelp
              htmlFor="edit-entry-account"
              label={
                isIncome
                  ? "Conta / Banco previsto de entrada"
                  : "Conta / Banco previsto de saída"
              }
              topicId="entry.account"
              className="flex items-center gap-1.5"
              labelClassName="block text-[13px] font-medium text-[var(--text-primary)]"
            />
            {canCreateAccount && (
              <button
                type="button"
                onClick={() => setCreateAccountOpen(true)}
                className="text-[11px] font-semibold text-[var(--accent-link)] hover:underline cursor-pointer shrink-0"
              >
                + Nova
              </button>
            )}
          </div>

          <select
            id="edit-entry-account"
            value={expectedAccountId}
            onChange={(e) => setExpectedAccountId(e.target.value)}
            className="ledger-input text-[13px]"
          >
            <option value="">
              {isIncome
                ? "Definir depois (no recebimento)"
                : "Definir depois (no pagamento)"}
            </option>
            {activeAccounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name} ·{" "}
                {formatMinor(acc.derivedCurrentBalanceMinor, acc.currencyCode)}
              </option>
            ))}
          </select>

          <PaymentMethodSelector
            contextId={entry.contextId}
            accountId={expectedAccountId}
            accountName={
              activeAccounts.find((a) => a.id === expectedAccountId)?.name
            }
            value={expectedPaymentMethodId}
            onChange={setExpectedPaymentMethodId}
            label="Forma de pagamento prevista"
            allowEmptyOption
            emptyOptionLabel={
              isIncome
                ? "Definir depois (no recebimento)"
                : "Definir depois (no pagamento)"
            }
            helpId="entry.paymentMethod"
            selectId="edit-entry-pm"
          />

          {activeAccounts.length === 0 && (
            <div className="p-2 rounded-[var(--radius-xs)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] space-y-1.5">
              <p>
                {accountsLoadError
                  ? "Não foi possível carregar as contas deste perfil."
                  : "Você ainda não cadastrou uma conta ou carteira neste perfil."}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {canCreateAccount && (
                  <Button
                    type="button"
                    variant="subtle"
                    size="sm"
                    iconLeft={<Landmark className="w-3.5 h-3.5" aria-hidden="true" />}
                    onClick={() => setCreateAccountOpen(true)}
                  >
                    + Cadastrar conta / banco
                  </Button>
                )}
                {accountsLoadError && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void refreshWorkspace()}
                  >
                    Tentar recarregar contas
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>

        {hasPartialOrFullSettlement || isIndexed ? (
          <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-secondary)] flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
              {isIndexed
                ? "Valor calculado por fórmula percentual (% sobre receita)"
                : "Valor previsto preservado (já possui pagamento registrado)"}
            </span>
            <strong className="tabular-nums text-[var(--text-primary)]">
              {formatMinor(entry.plannedAmountMinor, entry.currencyCode)}
            </strong>
          </div>
        ) : (
          <CurrencyInput
            id="edit-entry-amount"
            label="Valor previsto"
            helpId="entry.amount"
            required
            allowZero
            currencyCode={currencyCode}
            valueMinor={plannedAmountMinor}
            onChangeMinor={setPlannedAmountMinor}
          />
        )}

        <div className="space-y-1.5">
          <CategorySubcategorySelector
            contextId={entry.contextId}
            contextName={contextObj?.name}
            nature={entryKind}
            categories={mergedCategories}
            categoryId={categoryId}
            subcategoryId={subcategoryId}
            onChangeCategoryId={(nextId) => {
              setCategoryId(nextId);
              setSubcategoryId("");
            }}
            onChangeSubcategoryId={setSubcategoryId}
            onCategoryCreated={registerCreatedCategory}
            categorySelectId="edit-entry-category"
            subcategorySelectId="edit-entry-subcategory"
            categoryLabel="Categoria"
            subcategoryLabel="Subcategoria"
            categoryHelpId="entry.categoryAsTitle"
            subcategoryHelpId="entry.subcategoryMonthlyUniqueness"
            emptySubcategoryOptionLabel="Geral"
            categoryError={fieldErrors.subcategoryId ?? fieldErrors.categoryId}
            required
          />
          {Boolean(subcategoryId) && allowsMultipleMonthly && (
            <p className="text-[11px] text-[var(--accent-link)]">
              Esta subcategoria aceita vários lançamentos no mesmo mês
              {monthActivitySummary && monthActivitySummary.count > 0
                ? ` (${monthActivitySummary.count} no mês · total pago ${formatMinor(
                    monthActivitySummary.totalSettledMinor,
                    monthActivitySummary.currencyCode,
                  )}).`
                : "."}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <LabelWithHelp
              htmlFor="edit-entry-due"
              label="Data de vencimento"
              topicId="entry.dueDateOrSettlementDate"
              labelClassName="block text-[12px] font-medium text-[var(--text-secondary)]"
            />
            <input
              id="edit-entry-due"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="ledger-input font-mono-ledger text-[13px]"
            />
          </div>

          <div>
            <LabelWithHelp
              htmlFor="edit-entry-competence"
              label="Mês de referência (Resultado / DRE)"
              topicId="entry.competenceDate"
              labelClassName="block text-[12px] font-medium text-[var(--text-secondary)]"
            />
            <input
              id="edit-entry-competence"
              type="date"
              value={competenceDate}
              onChange={(e) => setCompetenceDate(e.target.value)}
              className="ledger-input font-mono-ledger text-[13px]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {!hasPartialOrFullSettlement && (
            <div>
              <LabelWithHelp
                htmlFor="edit-entry-status"
                label="Tipo de previsão"
                topicId="entry.initialStatus"
                labelClassName="block text-[12px] font-medium text-[var(--text-secondary)]"
              />
              <select
                id="edit-entry-status"
                value={initialStatus}
                onChange={(e) =>
                  setInitialStatus(e.target.value as "PENDING" | "PLANNED")
                }
                className="ledger-input text-[12px]"
              >
                <option value="PENDING">
                  Conta confirmada (desconta do Saldo Livre)
                </option>
                <option value="PLANNED">
                  Apenas previsão futura (não trava saldo hoje)
                </option>
              </select>
            </div>
          )}

          <div>
            <LabelWithHelp
              htmlFor="edit-entry-cc"
              label="Centro de custo (opcional)"
              topicId="entry.costCenter"
              labelClassName="block text-[12px] font-medium text-[var(--text-secondary)]"
            />
            <select
              id="edit-entry-cc"
              value={costCenterId}
              onChange={(e) => setCostCenterId(e.target.value)}
              className="ledger-input text-[12px]"
            >
              <option value="">Sem centro de custo</option>
              {costCenters.map((cc) => (
                <option key={cc.id} value={cc.id}>
                  {cc.name}
                  {cc.code ? ` (${cc.code})` : ""}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label
            htmlFor="edit-entry-notes"
            className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
          >
            Observações
          </label>
          <textarea
            id="edit-entry-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Informações adicionais úteis para consulta futura"
            className="ledger-input min-h-[56px] text-[13px]"
          />
        </div>

        {needsClosedOverride && (
          <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] space-y-1.5">
            <div className="flex items-center gap-1.5">
              <label
                htmlFor="edit-entry-closed-reason"
                className="block text-[12px] font-semibold text-[var(--semantic-warning)]"
              >
                Motivo para alterar um ano já encerrado *
              </label>
              <HelpTip topicId="entry.closedCycleOverrideReason" />
            </div>
            <textarea
              id="edit-entry-closed-reason"
              rows={2}
              value={closedOverrideReason}
              onChange={(e) => setClosedOverrideReason(e.target.value)}
              placeholder="Explique o motivo da correção neste mês de referência encerrado"
              className="ledger-input min-h-[56px] text-[13px]"
            />
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] border border-[var(--semantic-expense-border)] text-[13px] text-[var(--semantic-expense)]"
          >
            {errorMsg}
          </div>
        )}
      </form>

      <InlineAccountCreateModal
        open={createAccountOpen}
        contextId={entry.contextId}
        contextName={contextObj?.name}
        defaultCurrencyCode={currencyCode}
        contextTimezone={contextTimezone ?? contextObj?.timezone}
        onClose={() => setCreateAccountOpen(false)}
        onCreated={(created) => {
          registerCreatedAccount(created);
          setExpectedAccountId(created.id);
        }}
      />
    </Modal>
  );
}

import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Landmark, Lock } from "lucide-react";
import type {
  CategoryDto,
  CostCenterDto,
  FinancialAccountDto,
  FinancialEntryDto,
} from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { costCentersApi, ledgerApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { formatMinor } from "@/shared/money/moneyFormatters.ts";
import { Button } from "@/shared/ui/Button.tsx";
import {
  CategorySubcategorySelector,
  useMergedInlineCategories,
} from "@/shared/ui/CategorySubcategorySelector.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { HelpTip, LabelWithHelp } from "@/shared/ui/HelpTip.tsx";
import {
  InlineAccountCreateModal,
  useMergedInlineAccounts,
} from "@/shared/ui/InlineAccountCreateModal.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";

export interface EditEntryModalProps {
  entry: FinancialEntryDto | null;
  categories: CategoryDto[];
  accounts: FinancialAccountDto[];
  contextTimezone?: string;
  onClose: () => void;
  onSuccess: (updated: FinancialEntryDto) => void;
}

export function EditEntryModal({
  entry,
  categories,
  accounts,
  contextTimezone,
  onClose,
  onSuccess,
}: EditEntryModalProps) {
  const { hasPermission } = useAuth();
  const { contexts, accountsLoadError, refreshWorkspace } =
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

  const [description, setDescription] = useState("");
  const [plannedAmountMinor, setPlannedAmountMinor] = useState<number | null>(
    null,
  );
  const [expectedAccountId, setExpectedAccountId] = useState("");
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

  const lastEntryIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!entry) {
      lastEntryIdRef.current = null;
      return;
    }
    if (lastEntryIdRef.current === entry.id) return;
    lastEntryIdRef.current = entry.id;

    setDescription(entry.description);
    setPlannedAmountMinor(entry.plannedAmountMinor);
    setExpectedAccountId(entry.expectedAccountId ?? "");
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

  if (!entry) return null;

  const isIncome = entry.entryKind === "INCOME";
  const hasPartialOrFullSettlement = entry.settledAmountMinor > 0;
  const isIndexed = entry.amountMode === "PERCENTAGE_OF_REVENUE";
  const canCreateAccount = hasPermission(entry.contextId, "account:write");
  const contextObj = contexts.find((c) => c.id === entry.contextId);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!entry) return;
    setErrorMsg(null);

    if (!description.trim()) {
      setErrorMsg("Informe a descrição do lançamento.");
      return;
    }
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
        description: description.trim(),
        plannedAmountMinor:
          !hasPartialOrFullSettlement && !isIndexed && plannedAmountMinor !== null
            ? plannedAmountMinor
            : undefined,
        categoryId,
        subcategoryId: subcategoryId || null,
        costCenterId: costCenterId || null,
        expectedAccountId: expectedAccountId || null,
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
      const msg = humanizeUnknownError(err).message;
      if (msg.toLowerCase().includes("intervenção excepcional")) {
        setNeedsClosedOverride(true);
      }
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={Boolean(entry)}
      onClose={onClose}
      title="Editar lançamento"
      subtitle={entry.description}
      footer={
        <>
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
        </>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <label
            htmlFor="edit-entry-desc"
            className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
          >
            Descrição <span className="text-[var(--semantic-expense)]">*</span>
          </label>
          <input
            id="edit-entry-desc"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="ledger-input"
          />
        </div>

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
            currencyCode={entry.currencyCode}
            valueMinor={plannedAmountMinor}
            onChangeMinor={setPlannedAmountMinor}
          />
        )}

        <CategorySubcategorySelector
          contextId={entry.contextId}
          contextName={contextObj?.name}
          nature={entry.entryKind}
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
          emptySubcategoryOptionLabel="Geral"
          required
        />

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
        defaultCurrencyCode={entry.currencyCode}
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

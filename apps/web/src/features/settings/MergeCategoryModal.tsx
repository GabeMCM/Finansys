import { type FormEvent, useEffect, useId, useMemo, useState } from "react";
import { AlertTriangle, GitMerge, Lock } from "lucide-react";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { summarizeCategoryUsageRows } from "@/features/settings/categoryVisuals.tsx";
import {
  type CategoryViewDto,
  contextsApi,
  resolveCategoryUsage,
} from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { HelpTip } from "@/shared/ui/HelpTip.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";

export interface MergeCategoryModalProps {
  open: boolean;
  contextId: string;
  source: CategoryViewDto | null;
  allCategories: readonly CategoryViewDto[];
  onClose: () => void;
  onMerged: () => Promise<void> | void;
}

export function MergeCategoryModal({
  open,
  contextId,
  source,
  allCategories,
  onClose,
  onMerged,
}: MergeCategoryModalProps) {
  const { hasPermission } = useAuth();
  const { pushToast } = useToast();
  const targetSelectId = useId();
  const overrideReasonId = useId();

  const [targetCategoryId, setTargetCategoryId] = useState("");
  const [closedCyclesPolicy, setClosedCyclesPolicy] = useState<
    "PRESERVE_CLOSED_AND_ARCHIVE_SOURCE" | "MIGRATE_ALL_WITH_OVERRIDE"
  >("PRESERVE_CLOSED_AND_ARCHIVE_SOURCE");
  const [closedCycleOverrideReason, setClosedCycleOverrideReason] = useState("");
  const [afterMergeAction, setAfterMergeAction] = useState<"ARCHIVE" | "DELETE">(
    "ARCHIVE",
  );
  const [moveChildrenConfirmed, setMoveChildrenConfirmed] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canOverrideClosed = contextId
    ? hasPermission(contextId, "cycle:override_closed")
    : false;

  const sourceChildren = useMemo(() => {
    if (!source || source.parentId) return [];
    return allCategories.filter((c) => c.parentId === source.id);
  }, [source, allCategories]);

  const targetOptions = useMemo(() => {
    if (!source) return [];
    const childIds = new Set(sourceChildren.map((c) => c.id));
    const roots = allCategories.filter(
      (c) =>
        !c.parentId &&
        c.isActive &&
        c.nature === source.nature &&
        c.id !== source.id,
    );
    const items: { id: string; label: string; isSubcategory: boolean }[] = [];
    for (const root of roots) {
      items.push({ id: root.id, label: root.name, isSubcategory: false });
      const subs = allCategories.filter(
        (c) =>
          c.parentId === root.id &&
          c.isActive &&
          c.id !== source.id &&
          !childIds.has(c.id),
      );
      for (const sub of subs) {
        items.push({
          id: sub.id,
          label: `${root.name} > ${sub.name}`,
          isSubcategory: true,
        });
      }
    }
    return items;
  }, [allCategories, source, sourceChildren]);

  useEffect(() => {
    if (!open || !source) return;
    setErrorMsg(null);
    const defaultTarget = sourceChildren.length > 0
      ? targetOptions.find((t) => !t.isSubcategory)?.id ?? ""
      : targetOptions[0]?.id ?? "";
    setTargetCategoryId(defaultTarget);
    setClosedCyclesPolicy("PRESERVE_CLOSED_AND_ARCHIVE_SOURCE");
    setClosedCycleOverrideReason("");
    setAfterMergeAction("ARCHIVE");
    setMoveChildrenConfirmed(true);
  }, [open, source, sourceChildren.length, targetOptions]);

  if (!source) return null;

  const usage = resolveCategoryUsage(source);
  const closedLinksCount = usage?.closedCycleLinksCount ?? 0;
  const selectedTarget = targetOptions.find((t) => t.id === targetCategoryId) ?? null;
  const blockedChildIntoSubcategory = Boolean(
    sourceChildren.length > 0 && selectedTarget?.isSubcategory,
  );
  const deleteBlockedByClosedPreserve =
    closedLinksCount > 0 &&
    closedCyclesPolicy === "PRESERVE_CLOSED_AND_ARCHIVE_SOURCE";
  const usageRows = usage ? summarizeCategoryUsageRows(usage) : [];

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!source) return;
    setErrorMsg(null);

    if (!targetCategoryId) {
      setErrorMsg("Selecione uma categoria ou subcategoria ativa de destino.");
      return;
    }
    if (blockedChildIntoSubcategory) {
      setErrorMsg(
        "Mova ou mescle as subcategorias filhas antes de transferir para dentro de outra subcategoria.",
      );
      return;
    }
    if (sourceChildren.length > 0 && !moveChildrenConfirmed) {
      setErrorMsg(
        "Confirme a movimentação das subcategorias filhas para o destino ou reorganize-as antes.",
      );
      return;
    }
    if (
      closedCyclesPolicy === "MIGRATE_ALL_WITH_OVERRIDE" &&
      closedCycleOverrideReason.trim().length < 5
    ) {
      setErrorMsg(
        "Informe a justificativa para alterar registros em ciclos fechados (mínimo de 5 caracteres).",
      );
      return;
    }

    setSubmitting(true);
    try {
      const resolvedAfterAction = deleteBlockedByClosedPreserve
        ? "ARCHIVE"
        : afterMergeAction;

      const { data } = await contextsApi.mergeCategory(contextId, source.id, {
        targetCategoryId,
        afterMergeAction: resolvedAfterAction,
        closedCyclesPolicy,
        closedCycleOverrideReason:
          closedCyclesPolicy === "MIGRATE_ALL_WITH_OVERRIDE"
            ? closedCycleOverrideReason.trim()
            : undefined,
        childSubcategoriesPolicy:
          sourceChildren.length > 0 ? "MOVE_TO_TARGET_PARENT" : undefined,
      });

      const migratedTotal = Object.values(data.migratedCounts ?? {}).reduce(
        (acc, n) => acc + n,
        0,
      );

      pushToast({
        tone: "success",
        message: `Vínculos de "${source.name}" (${migratedTotal} registro(s)) transferidos para "${selectedTarget?.label}".`,
      });
      await onMerged();
      onClose();
    } catch (err) {
      setErrorMsg(humanizeUnknownError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Mesclar / Substituir "${source.name}"`}
      subtitle={`Transfira vínculos atomicamente para outro destino de ${source.nature === "INCOME" ? "Receita" : "Despesa"}.`}
      maxWidthClass="max-w-[560px]"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            loading={submitting}
            disabled={
              !targetCategoryId ||
              blockedChildIntoSubcategory ||
              (sourceChildren.length > 0 && !moveChildrenConfirmed)
            }
            iconLeft={<GitMerge className="w-3.5 h-3.5" aria-hidden="true" />}
            onClick={(e) => void handleSubmit(e)}
          >
            Confirmar mesclagem
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {/* Resumo da origem */}
        <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[13px]">
            <span className="font-semibold text-[var(--text-primary)]">
              Origem: {source.name}
            </span>
            <span className="tabular-nums text-[12px] text-[var(--text-secondary)]">
              {usage?.totalLinksCount ?? 0} vínculo(s)
            </span>
          </div>
          {usageRows.length > 0 ? (
            <p className="text-[11px] text-[var(--text-secondary)]">
              {usageRows.map((r) => `${r.count} ${r.label.toLowerCase()}`).join(" · ")}
            </p>
          ) : (
            <p className="text-[11px] text-[var(--text-muted)]">
              Nenhum registro vinculado no momento.
            </p>
          )}
        </div>

        {/* Destino ativo */}
        <div>
          <label
            htmlFor={targetSelectId}
            className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
          >
            Migrar tudo para o destino ativo{" "}
            <span className="text-[var(--semantic-expense)]">*</span>
          </label>
          <select
            id={targetSelectId}
            value={targetCategoryId}
            onChange={(e) => setTargetCategoryId(e.target.value)}
            className="ledger-input text-[13px]"
          >
            {targetOptions.length === 0 ? (
              <option value="">Nenhum destino ativo elegível</option>
            ) : (
              targetOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))
            )}
          </select>
        </div>

        {/* Tratamento de subcategorias filhas se origem for pai */}
        {sourceChildren.length > 0 && (
          <div
            className={`p-3 rounded-[var(--radius-sm)] border text-[12px] space-y-1.5 ${
              blockedChildIntoSubcategory
                ? "bg-[var(--semantic-expense-bg)] border-[var(--semantic-expense-border)] text-[var(--semantic-expense)]"
                : "bg-[var(--semantic-warning-bg)] border-[var(--semantic-warning-border)] text-[var(--semantic-warning)]"
            }`}
          >
            {blockedChildIntoSubcategory ? (
              <p>
                "{source.name}" possui {sourceChildren.length} subcategoria(s) filha(s). Escolha uma <strong>categoria principal</strong> como destino ou mova/mescle as subcategorias filhas primeiro (limite de 2 níveis).
              </p>
            ) : (
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={moveChildrenConfirmed}
                  onChange={(e) => setMoveChildrenConfirmed(e.target.checked)}
                  className="mt-0.5 accent-[var(--accent-primary)]"
                />
                <span>
                  Mover as {sourceChildren.length} subcategoria(s) filha(s) de "{source.name}" para dentro de{" "}
                  <strong>"{selectedTarget?.label}"</strong>.
                </span>
              </label>
            )}
          </div>
        )}

        {/* Política para ciclos fechados (PD-02) */}
        <div className="p-3 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
              <span>Anos anteriores já encerrados</span>
              <HelpTip topicId="category.mergeClosedPolicy" />
            </span>
            {closedLinksCount > 0 && (
              <span className="text-[11px] font-medium text-[var(--semantic-warning)] tabular-nums">
                {closedLinksCount} vínculo(s) em ano encerrado
              </span>
            )}
          </div>

          <label className="flex items-start gap-2 text-[12px] text-[var(--text-primary)] cursor-pointer">
            <input
              type="radio"
              name="merge-closed-policy"
              checked={
                closedCyclesPolicy === "PRESERVE_CLOSED_AND_ARCHIVE_SOURCE"
              }
              onChange={() => {
                setClosedCyclesPolicy("PRESERVE_CLOSED_AND_ARCHIVE_SOURCE");
                if (closedLinksCount > 0) {
                  setAfterMergeAction("ARCHIVE");
                }
              }}
              className="mt-0.5 accent-[var(--accent-primary)]"
            />
            <span>
              <strong>Preservar anos já encerrados intactos (Recomendado)</strong>
              <span className="block text-[11px] text-[var(--text-secondary)]">
                Migra lançamentos em aberto, anos ativos/planejados, cartões, recorrências e financiamentos, mantendo períodos já encerrados intocados.
              </span>
            </span>
          </label>

          <label
            className={`flex items-start gap-2 text-[12px] ${
              canOverrideClosed
                ? "text-[var(--text-primary)] cursor-pointer"
                : "text-[var(--text-muted)] cursor-not-allowed"
            }`}
          >
            <input
              type="radio"
              name="merge-closed-policy"
              disabled={!canOverrideClosed}
              checked={closedCyclesPolicy === "MIGRATE_ALL_WITH_OVERRIDE"}
              onChange={() =>
                setClosedCyclesPolicy("MIGRATE_ALL_WITH_OVERRIDE")}
              className="mt-0.5 accent-[var(--accent-primary)]"
            />
            <span>
              <strong>Migrar histórico integral (incluindo anos encerrados)</strong>
              <span className="block text-[11px] text-[var(--text-secondary)]">
                {canOverrideClosed
                  ? "Substitui também registros em anos encerrados com justificativa registrada na auditoria."
                  : "Exige permissão administrativa para alteração em ano encerrado."}
              </span>
            </span>
          </label>

          {closedCyclesPolicy === "MIGRATE_ALL_WITH_OVERRIDE" && (
            <div className="pt-1">
              <label
                htmlFor={overrideReasonId}
                className="block text-[12px] font-medium text-[var(--text-primary)] mb-1"
              >
                Justificativa de auditoria{" "}
                <span className="text-[var(--semantic-expense)]">*</span>
              </label>
              <input
                id={overrideReasonId}
                type="text"
                value={closedCycleOverrideReason}
                onChange={(e) => setClosedCycleOverrideReason(e.target.value)}
                placeholder="Ex.: Unificação de categoria duplicada após fechamento"
                className="ledger-input text-[12px]"
              />
            </div>
          )}
        </div>

        {/* Ação final sobre a origem */}
        <div className="space-y-2">
          <span className="block text-[12px] font-semibold text-[var(--text-primary)]">
            Após concluir a transferência:
          </span>
          <label className="flex items-center gap-2 text-[12px] text-[var(--text-primary)] cursor-pointer">
            <input
              type="radio"
              name="merge-after-action"
              checked={afterMergeAction === "ARCHIVE"}
              onChange={() => setAfterMergeAction("ARCHIVE")}
              className="accent-[var(--accent-primary)]"
            />
            <span>Arquivar "{source.name}" (recomendado para preservar histórico)</span>
          </label>
          <label
            className={`flex items-start gap-2 text-[12px] ${
              deleteBlockedByClosedPreserve
                ? "text-[var(--text-muted)] cursor-not-allowed"
                : "text-[var(--text-primary)] cursor-pointer"
            }`}
          >
            <input
              type="radio"
              name="merge-after-action"
              disabled={deleteBlockedByClosedPreserve}
              checked={!deleteBlockedByClosedPreserve && afterMergeAction === "DELETE"}
              onChange={() => setAfterMergeAction("DELETE")}
              className="mt-0.5 accent-[var(--accent-primary)]"
            />
            <span>
              Excluir "{source.name}" definitivamente após migrar 100% dos vínculos
              {deleteBlockedByClosedPreserve && (
                <span className="block text-[11px] text-[var(--semantic-warning)]">
                  Indisponível enquanto registros em ciclos fechados estiverem preservados na origem.
                </span>
              )}
            </span>
          </label>
        </div>

        {closedLinksCount > 0 &&
          closedCyclesPolicy === "PRESERVE_CLOSED_AND_ARCHIVE_SOURCE" && (
            <div className="p-2.5 rounded-[var(--radius-xs)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] flex items-start gap-2 text-[11px] text-[var(--text-secondary)]">
              <AlertTriangle className="w-3.5 h-3.5 text-[var(--semantic-warning)] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Os {closedLinksCount} vínculo(s) em ciclos fechados permanecerão ligados a "{source.name}" (arquivada) para preservar os demonstrativos já encerrados.
              </span>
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
    </Modal>
  );
}

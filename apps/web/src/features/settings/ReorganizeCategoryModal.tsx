import { type FormEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowRightLeft, ArrowUpRight, Info } from "lucide-react";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import {
  type CategoryViewDto,
  contextsApi,
  resolveCategoryUsage,
} from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { HelpTip, LabelWithHelp } from "@/shared/ui/HelpTip.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";

export interface ReorganizeCategoryModalProps {
  open: boolean;
  contextId: string;
  category: CategoryViewDto | null;
  allCategories: readonly CategoryViewDto[];
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}

export function ReorganizeCategoryModal({
  open,
  contextId,
  category,
  allCategories,
  onClose,
  onSaved,
}: ReorganizeCategoryModalProps) {
  const { pushToast } = useToast();
  const targetParentSelectId = useId();

  const isSubcategory = Boolean(category?.parentId);
  const [actionMode, setActionMode] = useState<
    "MOVE_TO_PARENT" | "PROMOTE_TO_ROOT"
  >("MOVE_TO_PARENT");
  const [targetParentId, setTargetParentId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const eligibleRootTargets = useMemo(() => {
    if (!category) return [];
    return allCategories.filter(
      (c) =>
        !c.parentId &&
        c.isActive &&
        c.nature === category.nature &&
        c.id !== category.id &&
        c.id !== category.parentId,
    );
  }, [allCategories, category]);

  const childrenCount = useMemo(() => {
    if (!category || category.parentId) return 0;
    const usage = resolveCategoryUsage(category);
    return (
      usage?.childrenCount ??
      allCategories.filter((c) => c.parentId === category.id).length
    );
  }, [category, allCategories]);

  const lastInitKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open || !category) {
      lastInitKeyRef.current = null;
      return;
    }
    if (lastInitKeyRef.current === category.id) return;
    lastInitKeyRef.current = category.id;

    setErrorMsg(null);
    if (category.parentId) {
      setActionMode(
        eligibleRootTargets.length > 0 ? "MOVE_TO_PARENT" : "PROMOTE_TO_ROOT",
      );
      setTargetParentId(eligibleRootTargets[0]?.id ?? "");
    } else {
      setActionMode("MOVE_TO_PARENT");
      setTargetParentId(eligibleRootTargets[0]?.id ?? "");
    }
  }, [open, category, eligibleRootTargets]);

  if (!category) return null;

  const currentParent = category.parentId
    ? allCategories.find((c) => c.id === category.parentId) ?? null
    : null;
  const usageTotal = resolveCategoryUsage(category)?.totalLinksCount ?? 0;
  const blockedDemotionByChildren = !isSubcategory && childrenCount > 0;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!category) return;
    setErrorMsg(null);

    if (blockedDemotionByChildren) return;

    const resolvedTargetParentId = isSubcategory && actionMode === "PROMOTE_TO_ROOT"
      ? null
      : targetParentId;

    if (
      (isSubcategory && actionMode === "MOVE_TO_PARENT" && !resolvedTargetParentId) ||
      (!isSubcategory && !resolvedTargetParentId)
    ) {
      setErrorMsg("Selecione uma categoria principal de destino.");
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await contextsApi.reparentCategory(
        contextId,
        category.id,
        { targetParentId: resolvedTargetParentId },
      );

      const movedCount = Object.values(data.migratedCounts ?? {}).reduce(
        (acc, n) => acc + n,
        0,
      );
      const targetName = resolvedTargetParentId
        ? allCategories.find((c) => c.id === resolvedTargetParentId)?.name ??
          "nova categoria"
        : null;

      pushToast({
        tone: "success",
        message: resolvedTargetParentId
          ? `"${category.name}" movida para dentro de "${targetName}" (${movedCount} vínculo(s) sincronizado(s)).`
          : `"${category.name}" promovida para categoria principal (${movedCount} vínculo(s) preservado(s)).`,
      });
      await onSaved();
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
      title={
        isSubcategory
          ? `Mover ou promover "${category.name}"`
          : `Rebaixar "${category.name}" para subcategoria`
      }
      subtitle="Hierarquia estrita de até 2 níveis na mesma natureza."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          {!blockedDemotionByChildren && (
            <Button
              variant="primary"
              loading={submitting}
              disabled={
                (isSubcategory &&
                  actionMode === "MOVE_TO_PARENT" &&
                  !targetParentId) ||
                (!isSubcategory && !targetParentId)
              }
              onClick={(e) => void handleSubmit(e)}
            >
              {isSubcategory && actionMode === "PROMOTE_TO_ROOT"
                ? "Promover para principal"
                : "Confirmar movimentação"}
            </Button>
          )}
        </>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {blockedDemotionByChildren ? (
          <div className="p-3.5 rounded-[var(--radius-sm)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] text-[13px] text-[var(--semantic-warning)] space-y-1">
            <p className="font-semibold">
              Não é possível transformar esta categoria em subcategoria
            </p>
            <p>
              "{category.name}" possui {childrenCount} subcategoria(s) filha(s). O sistema organiza categorias em no máximo 2 níveis (Categoria Principal e Subcategoria). Mova ou promova as subcategorias filhas antes de rebaixá-la.
            </p>
          </div>
        ) : (
          <>
            {isSubcategory && (
              <div className="space-y-2">
                {currentParent && (
                  <p className="text-[12px] text-[var(--text-secondary)]">
                    Posição atual:{" "}
                    <strong className="text-[var(--text-primary)]">
                      {currentParent.name} &gt; {category.name}
                    </strong>
                  </p>
                )}

                  <div className="flex items-center gap-1.5">
                    <span className="text-[12px] font-medium text-[var(--text-secondary)]">
                      Ação desejada
                    </span>
                    <HelpTip topicId="category.reorganize" />
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    <label
                      className={`flex items-start gap-2.5 p-3 rounded-[var(--radius-sm)] border cursor-pointer ${
                        actionMode === "MOVE_TO_PARENT"
                          ? "border-[var(--accent-primary)] bg-[var(--accent-primary-subtle)]/40"
                          : "border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                      }`}
                    >
                      <input
                        type="radio"
                        name="reorganize-mode"
                        checked={actionMode === "MOVE_TO_PARENT"}
                        onChange={() => setActionMode("MOVE_TO_PARENT")}
                        className="mt-0.5 accent-[var(--accent-primary)]"
                      />
                      <div className="text-[13px]">
                        <div className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                          <ArrowRightLeft className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Mover para outra categoria principal</span>
                        </div>
                        <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                          Transfere esta subcategoria e todos os lançamentos vinculados para outro pai de {category.nature === "INCOME" ? "Receita" : "Despesa"}.
                        </p>
                      </div>
                    </label>

                    <label
                      className={`flex items-start gap-2.5 p-3 rounded-[var(--radius-sm)] border cursor-pointer ${
                        actionMode === "PROMOTE_TO_ROOT"
                          ? "border-[var(--accent-primary)] bg-[var(--accent-primary-subtle)]/40"
                          : "border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                      }`}
                    >
                      <input
                        type="radio"
                        name="reorganize-mode"
                        checked={actionMode === "PROMOTE_TO_ROOT"}
                        onChange={() => setActionMode("PROMOTE_TO_ROOT")}
                        className="mt-0.5 accent-[var(--accent-primary)]"
                      />
                      <div className="text-[13px]">
                        <div className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Promover para categoria principal independente</span>
                        </div>
                        <p className="text-[12px] text-[var(--text-secondary)] mt-0.5">
                          Torna "{category.name}" uma categoria raiz própria (passa a poder receber novas subcategorias).
                        </p>
                      </div>
                    </label>
                  </div>
                </div>
              )}

            {(!isSubcategory || actionMode === "MOVE_TO_PARENT") && (
              <div>
                <LabelWithHelp
                  htmlFor={targetParentSelectId}
                  label="Nova categoria principal de destino"
                  topicId="category.reorganize"
                />
                <select
                  id={targetParentSelectId}
                  value={targetParentId}
                  onChange={(e) => setTargetParentId(e.target.value)}
                  className="ledger-input text-[13px]"
                >
                  {eligibleRootTargets.length === 0 ? (
                    <option value="">
                      Nenhuma outra categoria principal ativa desta natureza
                    </option>
                  ) : (
                    eligibleRootTargets.map((root) => (
                      <option key={root.id} value={root.id}>
                        {root.name}
                      </option>
                    ))
                  )}
                </select>
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                  Apenas categorias principais ativas da mesma natureza ({category.nature === "INCOME" ? "Receita" : "Despesa"}) podem receber subcategorias.
                </p>
              </div>
            )}

            <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] flex items-start gap-2 text-[12px] text-[var(--text-secondary)]">
              <Info className="w-4 h-4 text-[var(--accent-link)] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {usageTotal > 0
                  ? `Todos os ${usageTotal} vínculo(s) existentes em lançamentos, recorrências, cartões, financiamentos e planejamentos serão atualizados atomicamente.`
                  : "Esta alteração atualizará a posição na árvore instantaneamente preservando as regras do plano de contas."}
              </span>
            </div>
          </>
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

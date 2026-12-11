import { useEffect, useState } from "react";
import { AlertTriangle, Archive, RotateCcw } from "lucide-react";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { type CategoryViewDto, contextsApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";

export interface ArchiveCategoryModalProps {
  open: boolean;
  contextId: string;
  category: CategoryViewDto | null;
  allCategories: readonly CategoryViewDto[];
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}

export function ArchiveCategoryModal({
  open,
  contextId,
  category,
  allCategories,
  onClose,
  onSaved,
}: ArchiveCategoryModalProps) {
  const { pushToast } = useToast();
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) setErrorMsg(null);
  }, [open, category]);

  if (!category) return null;

  const isArchiving = category.isActive;
  const activeChildren = !category.parentId
    ? allCategories.filter((c) => c.parentId === category.id && c.isActive)
    : [];
  const parentCategory = category.parentId
    ? allCategories.find((c) => c.id === category.parentId) ?? null
    : null;
  const parentIsInactive = Boolean(parentCategory && !parentCategory.isActive);

  async function handleConfirm() {
    if (!category) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await contextsApi.updateCategory(contextId, category.id, {
        isActive: !isArchiving,
        cascadeInactive: isArchiving && activeChildren.length > 0 ? true : undefined,
        reactivateParent: !isArchiving && parentIsInactive ? true : undefined,
      });

      pushToast({
        tone: "info",
        message: isArchiving
          ? activeChildren.length > 0
            ? `Categoria "${category.name}" e ${activeChildren.length} subcategoria(s) arquivadas preservando o histórico.`
            : `"${category.name}" arquivada preservando todo o histórico.`
          : parentIsInactive && parentCategory
          ? `Categoria "${parentCategory.name}" e subcategoria "${category.name}" reativadas.`
          : `"${category.name}" reativada para novos lançamentos.`,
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
        isArchiving
          ? `Arquivar "${category.name}"`
          : `Reativar "${category.name}"`
      }
      subtitle="Lançamentos, faturas e relatórios históricos permanecem intactos."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            loading={submitting}
            iconLeft={
              isArchiving ? (
                <Archive className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              )
            }
            onClick={() => void handleConfirm()}
          >
            {isArchiving
              ? activeChildren.length > 0
                ? `Arquivar pai e ${activeChildren.length} subcategoria(s)`
                : "Confirmar arquivamento"
              : parentIsInactive
              ? "Reativar pai e subcategoria"
              : "Confirmar reativação"}
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-[13px] text-[var(--text-secondary)]">
        {isArchiving ? (
          <>
            <p>
              Ao arquivar{" "}
              <strong className="text-[var(--text-primary)]">
                "{category.name}"
              </strong>
              , ela deixa de aparecer nas listas de novos lançamentos, cartões, recorrências e financiamentos, mas todos os extratos e relatórios de DRE anteriores permanecem 100% preservados.
            </p>

            {activeChildren.length > 0 && (
              <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] text-[12px] text-[var(--semantic-warning)] space-y-1.5">
                <div className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    {activeChildren.length} subcategoria(s) ativa(s) também serão arquivadas em conjunto:
                  </span>
                </div>
                <ul className="list-disc pl-5 space-y-0.5">
                  {activeChildren.map((child) => (
                    <li key={child.id}>{child.name}</li>
                  ))}
                </ul>
              </div>
            )}
          </>
        ) : (
          <>
            <p>
              Ao reativar{" "}
              <strong className="text-[var(--text-primary)]">
                "{category.name}"
              </strong>
              , ela voltará a ficar disponível nos seletores de novos lançamentos e planejamentos.
            </p>
            {parentIsInactive && parentCategory && (
              <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] text-[12px] text-[var(--semantic-warning)]">
                A categoria principal{" "}
                <strong>"{parentCategory.name}"</strong> também está arquivada e será reativada junto com esta subcategoria.
              </div>
            )}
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
      </div>
    </Modal>
  );
}

import { useEffect, useState } from "react";
import { Archive, GitMerge, Trash2 } from "lucide-react";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import {
  type CategoryViewDto,
  contextsApi,
  resolveCategoryUsage,
} from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";

export interface DeleteCategoryModalProps {
  open: boolean;
  contextId: string;
  category: CategoryViewDto | null;
  childrenCount: number;
  onClose: () => void;
  onDeleted: () => Promise<void> | void;
  onSwitchToArchive: (cat: CategoryViewDto) => void;
  onSwitchToMerge: (cat: CategoryViewDto) => void;
}

export function DeleteCategoryModal({
  open,
  contextId,
  category,
  childrenCount,
  onClose,
  onDeleted,
  onSwitchToArchive,
  onSwitchToMerge,
}: DeleteCategoryModalProps) {
  const { pushToast } = useToast();
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) setErrorMsg(null);
  }, [open, category]);

  if (!category) return null;

  const usageTotal = resolveCategoryUsage(category)?.totalLinksCount ?? 0;
  const blocked = usageTotal > 0 || childrenCount > 0;

  async function handleDelete() {
    if (!category || blocked) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await contextsApi.deleteCategory(contextId, category.id);
      pushToast({
        tone: "success",
        message: `"${category.name}" excluída definitivamente.`,
      });
      await onDeleted();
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
        blocked
          ? `Exclusão bloqueada para "${category.name}"`
          : `Excluir definitivamente "${category.name}"`
      }
      subtitle={
        blocked
          ? "A integridade do histórico impede apagar itens com vínculos."
          : "Esta ação remove o cadastro definitivamente com registro em auditoria."
      }
      footer={
        blocked ? (
          <>
            <Button variant="secondary" onClick={onClose}>
              Fechar
            </Button>
            {category.isActive && (
              <Button
                variant="secondary"
                iconLeft={<Archive className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => {
                  onClose();
                  onSwitchToArchive(category);
                }}
              >
                Arquivar em vez de excluir
              </Button>
            )}
            <Button
              variant="primary"
              iconLeft={<GitMerge className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={() => {
                onClose();
                onSwitchToMerge(category);
              }}
            >
              Mesclar / Substituir
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              loading={submitting}
              iconLeft={<Trash2 className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={() => void handleDelete()}
            >
              Excluir definitivamente
            </Button>
          </>
        )
      }
    >
      <div className="space-y-3 text-[13px] text-[var(--text-secondary)]">
        {blocked ? (
          <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] text-[var(--semantic-warning)] space-y-1.5">
            <p className="font-semibold">
              Não é possível excluir "{category.name}" definitivamente.
            </p>
            <p>
              {childrenCount > 0 && usageTotal > 0
                ? `Existem ${childrenCount} subcategoria(s) filha(s) e ${usageTotal} vínculo(s) em lançamentos, recorrências, cartões ou planejamentos.`
                : childrenCount > 0
                ? `Existem ${childrenCount} subcategoria(s) vinculada(s) a esta categoria.`
                : `Existem ${usageTotal} vínculo(s) ativos ou históricos associados a ela.`}
            </p>
            <p>
              Para preservar extratos e relatórios, utilize{" "}
              <strong>Arquivar</strong> ou{" "}
              <strong>Mesclar / Substituir</strong> para outra categoria.
            </p>
          </div>
        ) : (
          <p>
            Confirmar exclusão definitiva de{" "}
            <strong className="text-[var(--text-primary)]">
              "{category.name}"
            </strong>
            ? Verificamos que ela possui <strong>0 vínculos</strong> e{" "}
            <strong>0 subcategorias</strong>.
          </p>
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

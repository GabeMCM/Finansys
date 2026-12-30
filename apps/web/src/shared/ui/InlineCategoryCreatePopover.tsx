import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronRight, X } from "lucide-react";
import type { CategoryNature, DreClassification } from "@finance/contracts";
import {
  useOptionalToastOverlay,
  useToast,
} from "@/app/providers/ToastProvider.tsx";
import {
  CATEGORY_COLOR_OPTIONS,
  CategoryColorDot,
} from "@/features/settings/categoryVisuals.tsx";
import {
  defaultDreClassificationForNature,
  DRE_CLASSIFICATION_OPTIONS,
} from "@/features/reporting/reportingHelpers.ts";
import {
  type CategoryColorToken,
  type CategoryViewDto,
  contextsApi,
} from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { isTopDialogLayer } from "@/shared/ui/dialogLayer.ts";
import { HelpTip } from "@/shared/ui/HelpTip.tsx";

export interface InlineCategoryCreatePopoverProps {
  open: boolean;
  contextId: string;
  contextName?: string;
  nature: CategoryNature;
  parentCategory?: CategoryViewDto | null;
  onClose: () => void;
  onCreated: (created: CategoryViewDto) => void;
}

export function InlineCategoryCreatePopover({
  open,
  contextId,
  contextName,
  nature,
  parentCategory = null,
  onClose,
  onCreated,
}: InlineCategoryCreatePopoverProps) {
  const { pushToast } = useToast();
  const titleId = useId();
  const nameInputId = useId();
  const dreSelectId = useId();
  const allowMultipleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  const isSubcategory = Boolean(parentCategory);
  const effectiveNature: CategoryNature = parentCategory?.nature ?? nature;

  const [name, setName] = useState("");
  const [allowMultipleMonthlyEntries, setAllowMultipleMonthlyEntries] =
    useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [dreClassification, setDreClassification] = useState<DreClassification>(
    () =>
      parentCategory?.dreClassification ??
      defaultDreClassificationForNature(effectiveNature),
  );
  const [colorToken, setColorToken] = useState<CategoryColorToken | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const lastInitKeyRef = useRef<string | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useOptionalToastOverlay(open);

  useEffect(() => {
    if (!open) {
      lastInitKeyRef.current = null;
      return;
    }
    const initKey = `${parentCategory?.id ?? "ROOT"}:${effectiveNature}`;
    if (lastInitKeyRef.current === initKey) return;
    lastInitKeyRef.current = initKey;

    setName("");
    setAllowMultipleMonthlyEntries(false);
    setShowOptions(false);
    setDreClassification(
      parentCategory?.dreClassification ??
        defaultDreClassificationForNature(effectiveNature),
    );
    setColorToken(null);
    setErrorMsg(null);
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 20);
    return () => window.clearTimeout(timer);
  }, [open, parentCategory, effectiveNature]);

  // Respeita a pilha global de camadas (e HelpTip em fase de captura) antes de fechar apenas este mini-modal
  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: globalThis.KeyboardEvent) {
      if (
        e.key === "Escape" &&
        !e.defaultPrevented &&
        isTopDialogLayer(dialogRef.current)
      ) {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  const dreOptions = DRE_CLASSIFICATION_OPTIONS.filter(
    (opt) => opt.nature === effectiveNature,
  );

  async function handleSubmit() {
    setErrorMsg(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setErrorMsg(
        isSubcategory
          ? "Informe o nome da nova subcategoria."
          : "Informe o nome da nova categoria.",
      );
      inputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const { data: created } = await contextsApi.createCategory(contextId, {
        name: trimmed,
        nature: effectiveNature,
        parentId: parentCategory ? parentCategory.id : null,
        dreClassification: dreClassification,
        colorToken: isSubcategory ? null : colorToken,
        allowMultipleMonthlyEntries: isSubcategory
          ? allowMultipleMonthlyEntries
          : false,
      });

      pushToast({
        tone: "success",
        message: isSubcategory
          ? `Subcategoria "${created.name}" criada e selecionada.`
          : `Categoria "${created.name}" criada e selecionada.`,
      });
      onCreated(created);
      onClose();
    } catch (err) {
      setErrorMsg(humanizeUnknownError(err).message);
      inputRef.current?.focus();
    } finally {
      setSubmitting(false);
    }
  }

  function handleNameKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      void handleSubmit();
    }
  }

  const title = isSubcategory
    ? `Nova subcategoria em "${parentCategory?.name}"`
    : effectiveNature === "INCOME"
    ? "Nova categoria de receita"
    : "Nova categoria de despesa";

  const content = (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4"
      role="presentation"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div
        className="fixed inset-0 bg-[var(--overlay-backdrop)]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={dialogRef}
        data-dialog-layer="true"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative z-10 w-full max-w-[420px] max-h-full overflow-hidden bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] shadow-[var(--shadow-modal)] flex flex-col animate-sheet-up"
      >
        <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1">
            <h3
              id={titleId}
              className="text-[14px] font-semibold text-[var(--text-primary)] leading-5 break-words"
            >
              {title}
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
              {contextName && (
                <span className="px-1.5 py-0.5 rounded-[var(--radius-xs)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)]">
                  Perfil: {contextName}
                </span>
              )}
              <span
                className={`px-1.5 py-0.5 rounded-[var(--radius-xs)] font-medium ${
                  effectiveNature === "INCOME"
                    ? "bg-[var(--semantic-income-bg)] text-[var(--semantic-income)]"
                    : "bg-[var(--semantic-expense-bg)] text-[var(--semantic-expense)]"
                }`}
              >
                {effectiveNature === "INCOME" ? "Receita" : "Despesa"}
              </span>
            </div>
          </div>
          <button
            type="button"
            data-dialog-close="true"
            onClick={onClose}
            aria-label="Fechar criação rápida de categoria"
            className="p-1 rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3.5 space-y-3">
          <p className="text-[12px] text-[var(--text-secondary)]">
            {isSubcategory
              ? "A subcategoria será criada e selecionada sem apagar os dados já preenchidos."
              : "A categoria será salva neste perfil e selecionada automaticamente no formulário."}
          </p>

          <div>
            <label
              htmlFor={nameInputId}
              className="block text-[12px] font-medium text-[var(--text-primary)] mb-1"
            >
              Nome{" "}
              <span className="text-[var(--semantic-expense)]">*</span>
            </label>
            <input
              ref={inputRef}
              id={nameInputId}
              type="text"
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={handleNameKeyDown}
              placeholder={
                isSubcategory
                  ? "Ex.: Farmácias, Postos, Supermercados"
                  : effectiveNature === "INCOME"
                  ? "Ex.: Honorários, Rendimentos"
                  : "Ex.: Pet, Alimentação, Transporte"
              }
              className="ledger-input text-[13px]"
            />
          </div>

          {isSubcategory && (
            <div className="p-2.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)]/70 border border-[var(--border-hairline)] space-y-1">
              <div className="flex items-start justify-between gap-2">
                <label
                  htmlFor={allowMultipleId}
                  className="flex items-start gap-2 text-[12px] font-medium text-[var(--text-primary)] cursor-pointer flex-1"
                >
                  <input
                    id={allowMultipleId}
                    type="checkbox"
                    checked={allowMultipleMonthlyEntries}
                    onChange={(e) =>
                      setAllowMultipleMonthlyEntries(e.target.checked)}
                    className="mt-0.5 accent-[var(--accent-primary)]"
                  />
                  <span>Permitir vários lançamentos no mesmo mês</span>
                </label>
                <HelpTip topicId="category.allowMultipleMonthlyEntries" />
              </div>
              <p className="text-[11px] text-[var(--text-muted)] pl-5">
                Ex.: Farmácias, Postos, Supermercados. Deixe desmarcado para
                contas únicas no mês.
              </p>
            </div>
          )}

          <div className="pt-0.5">
            <button
              type="button"
              onClick={() => setShowOptions((v) => !v)}
              aria-expanded={showOptions}
              className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent-link)] hover:underline cursor-pointer"
            >
              {showOptions ? (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>
                {isSubcategory
                  ? "Ajustar classificação no DRE (opcional)"
                  : "Mais opções (DRE e cor)"}
              </span>
            </button>

            {showOptions && (
              <div className="mt-2.5 p-2.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)]/70 border border-[var(--border-hairline)] space-y-2.5">
                <div>
                  <label
                    htmlFor={dreSelectId}
                    className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1"
                  >
                    Classificação no DRE
                  </label>
                  <select
                    id={dreSelectId}
                    value={dreClassification}
                    onChange={(e) =>
                      setDreClassification(e.target.value as DreClassification)}
                    className="ledger-input h-8 text-[12px] py-0"
                  >
                    {dreOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {!isSubcategory && (
                  <div>
                    <span className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1.5">
                      Cor identificadora (opcional)
                    </span>
                    <div
                      role="radiogroup"
                      aria-label="Cor identificadora da categoria"
                      className="flex flex-wrap items-center gap-1.5"
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={colorToken === null}
                        aria-label="Cor neutra automática"
                        onClick={() => setColorToken(null)}
                        className={`px-2 py-1 text-[11px] rounded-[var(--radius-xs)] border cursor-pointer ${
                          colorToken === null
                            ? "border-[var(--accent-primary)] bg-[var(--bg-surface)] font-semibold text-[var(--text-primary)]"
                            : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                        }`}
                      >
                        Neutra
                      </button>
                      {CATEGORY_COLOR_OPTIONS.map((opt) => {
                        const selected = colorToken === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            aria-label={`Cor ${opt.label}`}
                            title={opt.label}
                            onClick={() => setColorToken(opt.value)}
                            className={`p-1 rounded-[var(--radius-xs)] border cursor-pointer ${
                              selected
                                ? "border-[var(--accent-primary)] bg-[var(--bg-surface)] ring-1 ring-[var(--accent-primary)]"
                                : "border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                            }`}
                          >
                            <CategoryColorDot colorToken={opt.value} size="sm" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="p-2.5 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] border border-[var(--semantic-expense-border)] text-[12px] text-[var(--semantic-expense)]"
            >
              {errorMsg}
            </div>
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] flex flex-wrap items-center justify-end gap-2 rounded-b-[var(--radius-md)] shrink-0">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            size="sm"
            loading={submitting}
            onClick={() => void handleSubmit()}
          >
            Criar e selecionar
          </Button>
        </div>
      </div>
    </div>
  );

  return createPortal(content, document.body);
}

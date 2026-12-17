import { type FormEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import type { CategoryNature, DreClassification } from "@finance/contracts";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import {
  defaultDreClassificationForNature,
  DRE_CLASSIFICATION_OPTIONS,
  humanizeDreClassification,
} from "@/features/reporting/reportingHelpers.ts";
import {
  CATEGORY_COLOR_OPTIONS,
  CATEGORY_ICON_OPTIONS,
  CategoryColorDot,
  CategoryVisualChip,
} from "@/features/settings/categoryVisuals.tsx";
import {
  type CategoryColorToken,
  type CategoryIconName,
  type CategoryViewDto,
  contextsApi,
  resolveCategoryUsage,
} from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { ToneBadge } from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { Drawer } from "@/shared/ui/Drawer.tsx";
import { HelpTip, LabelWithHelp } from "@/shared/ui/HelpTip.tsx";

export type CategoryFormDrawerMode =
  | { kind: "CREATE_ROOT"; defaultNature: CategoryNature }
  | { kind: "CREATE_SUBCATEGORY"; parent: CategoryViewDto }
  | { kind: "EDIT"; category: CategoryViewDto; parent: CategoryViewDto | null };

export interface CategoryFormDrawerProps {
  open: boolean;
  contextId: string;
  contextName: string;
  mode: CategoryFormDrawerMode | null;
  allCategories: readonly CategoryViewDto[];
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}

export function CategoryFormDrawer({
  open,
  contextId,
  contextName,
  mode,
  allCategories,
  onClose,
  onSaved,
}: CategoryFormDrawerProps) {
  const { pushToast } = useToast();
  const nameInputId = useId();
  const parentSelectId = useId();
  const dreSelectId = useId();
  const sortInputId = useId();
  const allowMultipleId = useId();

  const [name, setName] = useState("");
  const [nature, setNature] = useState<CategoryNature>("EXPENSE");
  const [selectedParentId, setSelectedParentId] = useState("");
  const [inheritParentDre, setInheritParentDre] = useState(true);
  const [dreClassification, setDreClassification] = useState<DreClassification>(
    "OPERATIONAL_VARIABLE",
  );
  const [propagateDreToChildren, setPropagateDreToChildren] = useState(true);
  const [allowMultipleMonthlyEntries, setAllowMultipleMonthlyEntries] =
    useState(false);
  const [colorToken, setColorToken] = useState<CategoryColorToken | null>(null);
  const [iconName, setIconName] = useState<CategoryIconName | null>(null);
  const [sortOrderText, setSortOrderText] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeParentsForNature = useMemo(
    () =>
      allCategories.filter(
        (c) => !c.parentId && c.isActive && c.nature === nature,
      ),
    [allCategories, nature],
  );

  const effectiveParent = useMemo(() => {
    if (!mode) return null;
    if (mode.kind === "CREATE_SUBCATEGORY") {
      return (
        allCategories.find((c) => c.id === selectedParentId) ?? mode.parent
      );
    }
    if (mode.kind === "EDIT") {
      return mode.parent;
    }
    return null;
  }, [mode, allCategories, selectedParentId]);

  const isSubcategory = Boolean(effectiveParent);
  const isEditing = mode?.kind === "EDIT";
  const editingCategory = mode?.kind === "EDIT" ? mode.category : null;
  const lastModeKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open || !mode) {
      lastModeKeyRef.current = null;
      return;
    }
    const modeKey = mode.kind === "EDIT"
      ? `EDIT:${mode.category.id}`
      : mode.kind === "CREATE_SUBCATEGORY"
      ? `SUB:${mode.parent.id}`
      : `ROOT:${mode.defaultNature}`;
    if (lastModeKeyRef.current === modeKey) return;
    lastModeKeyRef.current = modeKey;

    setErrorMsg(null);

    if (mode.kind === "CREATE_ROOT") {
      setName("");
      setNature(mode.defaultNature);
      setSelectedParentId("");
      setInheritParentDre(false);
      setDreClassification(defaultDreClassificationForNature(mode.defaultNature));
      setPropagateDreToChildren(true);
      setAllowMultipleMonthlyEntries(false);
      setColorToken(null);
      setIconName(null);
      setSortOrderText("");
    } else if (mode.kind === "CREATE_SUBCATEGORY") {
      const pDre =
        mode.parent.dreClassification ??
        defaultDreClassificationForNature(mode.parent.nature);
      setName("");
      setNature(mode.parent.nature);
      setSelectedParentId(mode.parent.id);
      setInheritParentDre(true);
      setDreClassification(pDre);
      setPropagateDreToChildren(true);
      setAllowMultipleMonthlyEntries(false);
      setColorToken(null);
      setIconName(null);
      setSortOrderText("");
    } else {
      const cat = mode.category;
      const parentDre =
        mode.parent?.dreClassification ??
        defaultDreClassificationForNature(cat.nature);
      setName(cat.name);
      setNature(cat.nature);
      setSelectedParentId(cat.parentId ?? "");
      const inherits = Boolean(
        mode.parent &&
          (!cat.dreClassification || cat.dreClassification === parentDre),
      );
      setInheritParentDre(inherits);
      setDreClassification(
        cat.dreClassification ??
          (mode.parent
            ? parentDre
            : defaultDreClassificationForNature(cat.nature)),
      );
      setPropagateDreToChildren(true);
      setAllowMultipleMonthlyEntries(Boolean(cat.allowMultipleMonthlyEntries));
      setColorToken(cat.colorToken ?? null);
      setIconName(cat.iconName ?? null);
      setSortOrderText(
        cat.sortOrder !== undefined && cat.sortOrder > 0
          ? String(cat.sortOrder)
          : "",
      );
    }
  }, [open, mode]);

  const parentEffectiveDre: DreClassification = effectiveParent
    ? effectiveParent.dreClassification ??
      defaultDreClassificationForNature(effectiveParent.nature)
    : defaultDreClassificationForNature(nature);

  const dreOptions = DRE_CLASSIFICATION_OPTIONS.filter(
    (opt) => opt.nature === nature,
  );

  const editingUsage = resolveCategoryUsage(editingCategory);
  const editingHasChildren = Boolean(
    editingCategory &&
      !editingCategory.parentId &&
      ((editingUsage?.childrenCount ?? 0) > 0 ||
        allCategories.some((c) => c.parentId === editingCategory.id)),
  );
  const canEditNatureOnEdit = Boolean(
    isEditing &&
      !isSubcategory &&
      editingCategory &&
      !editingCategory.systemCode &&
      !editingHasChildren &&
      (editingUsage?.totalLinksCount ?? 0) === 0,
  );
  const editingRootDreChanged = Boolean(
    isEditing &&
      !isSubcategory &&
      editingCategory &&
      dreClassification !==
        (editingCategory.dreClassification ??
          defaultDreClassificationForNature(editingCategory.nature)),
  );

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!mode) return;
    setErrorMsg(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMsg("Informe um nome válido para continuar.");
      return;
    }

    const parsedSortOrder = sortOrderText.trim()
      ? Number.parseInt(sortOrderText.trim(), 10)
      : 0;
    if (
      !Number.isInteger(parsedSortOrder) ||
      parsedSortOrder < 0 ||
      parsedSortOrder > 9999
    ) {
      setErrorMsg("A ordem de exibição deve ser um número inteiro entre 0 e 9999.");
      return;
    }

    setSaving(true);
    try {
      if (mode.kind === "EDIT") {
        const nextDre = isSubcategory
          ? inheritParentDre
            ? null
            : dreClassification
          : dreClassification;

        await contextsApi.updateCategory(contextId, mode.category.id, {
          name: trimmedName,
          ...(canEditNatureOnEdit && nature !== mode.category.nature
            ? { nature }
            : {}),
          dreClassification: nextDre,
          colorToken: isSubcategory ? null : colorToken,
          iconName: isSubcategory ? null : iconName,
          sortOrder: parsedSortOrder,
          ...(isSubcategory ? { allowMultipleMonthlyEntries } : {}),
          propagateDreToChildren:
            !isSubcategory && editingHasChildren && editingRootDreChanged
              ? propagateDreToChildren
              : undefined,
        });

        pushToast({
          tone: "success",
          message: `"${trimmedName}" atualizada com sucesso.`,
        });
      } else if (mode.kind === "CREATE_SUBCATEGORY") {
        await contextsApi.createCategory(contextId, {
          name: trimmedName,
          nature: effectiveParent?.nature ?? nature,
          parentId: selectedParentId || mode.parent.id,
          dreClassification: inheritParentDre ? null : dreClassification,
          colorToken: null,
          iconName: null,
          sortOrder: parsedSortOrder,
          allowMultipleMonthlyEntries,
        });
        pushToast({
          tone: "success",
          message: `Subcategoria "${trimmedName}" adicionada em "${effectiveParent?.name}".`,
        });
      } else {
        await contextsApi.createCategory(contextId, {
          name: trimmedName,
          nature,
          parentId: null,
          dreClassification,
          colorToken,
          iconName,
          sortOrder: parsedSortOrder,
          allowMultipleMonthlyEntries: false,
        });
        pushToast({
          tone: "success",
          message: `Categoria "${trimmedName}" criada.`,
        });
      }

      await onSaved();
      onClose();
    } catch (err) {
      setErrorMsg(humanizeUnknownError(err).message);
    } finally {
      setSaving(false);
    }
  }

  const title = !mode
    ? ""
    : mode.kind === "EDIT"
    ? mode.parent
      ? "Editar subcategoria"
      : "Editar categoria"
    : mode.kind === "CREATE_SUBCATEGORY"
    ? "Nova subcategoria"
    : "Nova categoria";

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={title}
      subtitle={`Perfil: ${contextName}`}
      widthClass="sm:max-w-[500px]"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            loading={saving}
            onClick={(e) => void handleSubmit(e)}
          >
            {isEditing ? "Salvar alterações" : "Criar"}
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {/* Prévia Editorial ao vivo */}
        <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)]/70 border border-[var(--border-hairline)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <CategoryVisualChip
              colorToken={isSubcategory ? effectiveParent?.colorToken : colorToken}
              iconName={isSubcategory ? effectiveParent?.iconName : iconName}
            />
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                {name.trim() ||
                  (isSubcategory ? "Nome da subcategoria" : "Nome da categoria")}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] truncate">
                {isSubcategory
                  ? `${effectiveParent?.name ?? "Categoria pai"} · ${
                    inheritParentDre
                      ? `Herda ${humanizeDreClassification(parentEffectiveDre)}`
                      : humanizeDreClassification(dreClassification)
                  }`
                  : humanizeDreClassification(dreClassification)}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {isSubcategory && allowMultipleMonthlyEntries && (
              <ToneBadge tone="accent">Vários no mês</ToneBadge>
            )}
            <span
              className={`px-2 py-0.5 text-[11px] font-medium rounded-[var(--radius-xs)] ${
                nature === "INCOME"
                  ? "bg-[var(--semantic-income-bg)] text-[var(--semantic-income)]"
                  : "bg-[var(--semantic-expense-bg)] text-[var(--semantic-expense)]"
              }`}
            >
              {nature === "INCOME" ? "Receita" : "Despesa"}
            </span>
          </div>
        </div>

        {/* Natureza (criação raiz ou edição de raiz vazia sem vínculos) */}
        {(mode?.kind === "CREATE_ROOT" || canEditNatureOnEdit) && (
          <div>
            <span className="block text-[13px] font-medium text-[var(--text-primary)] mb-1">
              Natureza
            </span>
            <div
              role="radiogroup"
              aria-label="Natureza da categoria"
              className="grid grid-cols-2 gap-1 p-1 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)]"
            >
              {(["EXPENSE", "INCOME"] as const).map((nat) => {
                const selected = nature === nat;
                return (
                  <button
                    key={nat}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => {
                      setNature(nat);
                      setDreClassification(
                        defaultDreClassificationForNature(nat),
                      );
                    }}
                    className={`py-1.5 text-[13px] font-medium rounded-[4px] cursor-pointer transition-colors ${
                      selected
                        ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)]"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {nat === "EXPENSE" ? "Despesa" : "Receita"}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Categoria Pai quando subcategoria */}
        {isSubcategory && mode?.kind === "CREATE_SUBCATEGORY" && (
          <div>
            <LabelWithHelp
              htmlFor={parentSelectId}
              label="Categoria principal"
              topicId="category.parentHierarchy"
            />
            <select
              id={parentSelectId}
              value={selectedParentId}
              onChange={(e) => {
                setSelectedParentId(e.target.value);
                const nextP = activeParentsForNature.find(
                  (c) => c.id === e.target.value,
                );
                if (nextP) {
                  setDreClassification(
                    nextP.dreClassification ??
                      defaultDreClassificationForNature(nextP.nature),
                  );
                }
              }}
              className="ledger-input text-[13px]"
            >
              {activeParentsForNature.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              Subcategorias herdam a natureza e a cor identificadora da categoria principal (limite de 2 níveis).
            </p>
          </div>
        )}

        {isSubcategory && mode?.kind === "EDIT" && effectiveParent && (
          <div className="p-2.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] flex items-center justify-between gap-2 text-[12px]">
            <div className="flex items-center gap-1.5">
              <span className="text-[var(--text-secondary)]">
                Categoria principal:
              </span>
              <HelpTip topicId="category.parentHierarchy" />
            </div>
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
              <CategoryColorDot colorToken={effectiveParent.colorToken} size="xs" />
              {effectiveParent.name}
            </span>
          </div>
        )}

        {/* Nome */}
        <div>
          <label
            htmlFor={nameInputId}
            className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
          >
            Nome <span className="text-[var(--semantic-expense)]">*</span>
          </label>
          <input
            id={nameInputId}
            type="text"
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={
              isSubcategory
                ? "Ex.: Energia Elétrica, Farmácias, Postos"
                : nature === "INCOME"
                ? "Ex.: Honorários, Dividendos"
                : "Ex.: Moradia, Alimentação, Transporte"
            }
            className="ledger-input"
          />
        </div>

        {/* Regra mensal da subcategoria (FEAT-01 / PD-01) */}
        {isSubcategory && (
          <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)]/70 border border-[var(--border-hairline)] space-y-1.5">
            <div className="flex items-start justify-between gap-2">
              <label
                htmlFor={allowMultipleId}
                className="flex items-start gap-2.5 text-[13px] font-medium text-[var(--text-primary)] cursor-pointer flex-1"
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
            <p className="text-[11px] leading-[16px] text-[var(--text-secondary)] pl-6">
              Use para gastos ou ganhos que se repetem no mês, como{" "}
              <strong>Farmácias</strong>, <strong>Postos</strong> e{" "}
              <strong>Supermercados</strong>. Deixe desmarcado para contas
              únicas mensais como aluguel, internet, salário ou mesada.
            </p>
            {isEditing &&
              editingCategory?.allowMultipleMonthlyEntries === true &&
              !allowMultipleMonthlyEntries && (
                <p className="text-[11px] leading-[16px] text-[var(--semantic-warning)] pl-6">
                  Ao voltar para 1 lançamento por mês, todo o histórico já
                  registrado permanece intacto; apenas novos lançamentos
                  duplicados no mesmo mês passarão a ser bloqueados.
                </p>
              )}
          </div>
        )}

        {/* Classificação DRE (com herança/override na subcategoria - PD-03) */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5">
            <label
              htmlFor={dreSelectId}
              className="block text-[13px] font-medium text-[var(--text-primary)]"
            >
              Classificação no DRE
            </label>
            <HelpTip topicId="category.dreClassification" />
          </div>

          {isSubcategory && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-medium text-[var(--text-muted)]">
                  Regra de classificação desta subcategoria
                </span>
                <HelpTip topicId="category.dreInheritVsOverride" />
              </div>
              <label className="flex items-start gap-2 text-[12px] text-[var(--text-primary)] cursor-pointer">
                <input
                  type="radio"
                  name="subcat-dre-mode"
                  checked={inheritParentDre}
                  onChange={() => {
                    setInheritParentDre(true);
                    setDreClassification(parentEffectiveDre);
                  }}
                  className="mt-0.5 accent-[var(--accent-primary)]"
                />
                <span>
                  Herdar da categoria principal (
                  <strong>{humanizeDreClassification(parentEffectiveDre)}</strong>)
                </span>
              </label>
              <label className="flex items-start gap-2 text-[12px] text-[var(--text-primary)] cursor-pointer">
                <input
                  type="radio"
                  name="subcat-dre-mode"
                  checked={!inheritParentDre}
                  onChange={() => setInheritParentDre(false)}
                  className="mt-0.5 accent-[var(--accent-primary)]"
                />
                <span>Ajuste individual para esta subcategoria no DRE</span>
              </label>
            </div>
          )}

          {(!isSubcategory || !inheritParentDre) && (
            <select
              id={dreSelectId}
              aria-label="Classificação no DRE"
              value={dreClassification}
              onChange={(e) =>
                setDreClassification(e.target.value as DreClassification)}
              className="ledger-input text-[13px]"
            >
              {dreOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          )}

          {editingHasChildren && editingRootDreChanged && (
            <div className="flex items-start gap-2 p-2.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)]">
              <label className="flex items-start gap-2 text-[12px] text-[var(--text-secondary)] cursor-pointer flex-1">
                <input
                  type="checkbox"
                  checked={propagateDreToChildren}
                  onChange={(e) => setPropagateDreToChildren(e.target.checked)}
                  className="mt-0.5 accent-[var(--accent-primary)]"
                />
                <span>
                  Atualizar também as subcategorias filhas que ainda seguem a
                  classificação anterior (ajustes individuais serão preservados).
                </span>
              </label>
              <HelpTip topicId="category.propagateDreToChildren" />
            </div>
          )}
        </div>

        {/* Personalização Visual (Cor + Ícone para Categoria Raiz - PD-05) */}
        {!isSubcategory && (
          <>
            <div>
              <div className="flex items-center gap-1.5 mb-1.5">
                <span className="block text-[13px] font-medium text-[var(--text-primary)]">
                  Cor identificadora (paleta editorial)
                </span>
                <HelpTip topicId="category.colorAndSortOrder" />
              </div>
              <div
                role="radiogroup"
                aria-label="Cor identificadora da categoria"
                className="grid grid-cols-2 sm:grid-cols-3 gap-1.5"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={colorToken === null}
                  onClick={() => setColorToken(null)}
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-[var(--radius-sm)] border text-[12px] cursor-pointer ${
                    colorToken === null
                      ? "border-[var(--accent-primary)] bg-[var(--accent-primary-subtle)]/50 text-[var(--text-primary)] font-medium"
                      : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)]"
                  }`}
                >
                  <CategoryColorDot colorToken={null} size="sm" />
                  <span>Neutra</span>
                </button>
                {CATEGORY_COLOR_OPTIONS.map((opt) => {
                  const selected = colorToken === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setColorToken(opt.value)}
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-[var(--radius-sm)] border text-[12px] cursor-pointer ${
                        selected
                          ? "border-[var(--accent-primary)] bg-[var(--accent-primary-subtle)]/50 text-[var(--text-primary)] font-medium"
                          : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)]"
                      }`}
                    >
                      <CategoryColorDot colorToken={opt.value} size="sm" />
                      <span className="truncate">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span className="block text-[13px] font-medium text-[var(--text-primary)] mb-1.5">
                Ícone opcional
              </span>
              <div
                role="radiogroup"
                aria-label="Ícone opcional da categoria"
                className="flex flex-wrap gap-1.5"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={iconName === null}
                  onClick={() => setIconName(null)}
                  className={`px-2.5 py-1.5 rounded-[var(--radius-sm)] border text-[11px] cursor-pointer ${
                    iconName === null
                      ? "border-[var(--accent-primary)] bg-[var(--accent-primary-subtle)]/50 text-[var(--text-primary)] font-medium"
                      : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                  }`}
                >
                  Sem ícone
                </button>
                {CATEGORY_ICON_OPTIONS.map((opt) => {
                  const selected = iconName === opt.value;
                  const IconComp = opt.Icon;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={`Ícone ${opt.label}`}
                      title={opt.label}
                      onClick={() => setIconName(opt.value)}
                      className={`w-8 h-8 inline-flex items-center justify-center rounded-[var(--radius-sm)] border cursor-pointer ${
                        selected
                          ? "border-[var(--accent-primary)] bg-[var(--accent-primary-subtle)] text-[var(--accent-link)]"
                          : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-subtle)]"
                      }`}
                    >
                      <IconComp className="w-4 h-4" aria-hidden />
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* Ordem de exibição (PD-05) */}
        <div>
          <LabelWithHelp
            htmlFor={sortInputId}
            label="Ordem de exibição (opcional)"
            topicId="category.colorAndSortOrder"
          />
          <input
            id={sortInputId}
            type="number"
            min={0}
            max={9999}
            step={1}
            value={sortOrderText}
            onChange={(e) => setSortOrderText(e.target.value)}
            placeholder="0 (ordem alfabética)"
            className="ledger-input font-mono-ledger text-[13px] max-w-[200px]"
          />
          <p className="mt-1 text-[11px] text-[var(--text-muted)]">
            Deixe em branco ou 0 para seguir ordem alfabética padrão, ou use números (1, 2, 3...) para fixar no topo.
          </p>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] border border-[var(--semantic-expense-border)] text-[13px] text-[var(--semantic-expense)]"
          >
            {errorMsg}
          </div>
        )}
      </form>
    </Drawer>
  );
}

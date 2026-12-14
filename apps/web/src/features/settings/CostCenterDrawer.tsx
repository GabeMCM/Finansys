import { type FormEvent, useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { costCentersApi, type CostCenterViewDto } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { Drawer } from "@/shared/ui/Drawer.tsx";
import { HelpTip, LabelWithHelp } from "@/shared/ui/HelpTip.tsx";

export interface CostCenterDrawerProps {
  open: boolean;
  contextId: string;
  contextName: string;
  currencyCode: string;
  editingCostCenter: CostCenterViewDto | null;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
  onRequestDelete?: (cc: CostCenterViewDto) => void;
}

export function CostCenterDrawer({
  open,
  contextId,
  contextName,
  currencyCode,
  editingCostCenter,
  onClose,
  onSaved,
  onRequestDelete,
}: CostCenterDrawerProps) {
  const { pushToast } = useToast();

  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [description, setDescription] = useState("");
  const [monthlyBudgetLimitMinor, setMonthlyBudgetLimitMinor] = useState<
    number | null
  >(null);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingCostCenter) {
      setName(editingCostCenter.name);
      setCode(editingCostCenter.code ?? "");
      setDescription(editingCostCenter.description ?? "");
      setMonthlyBudgetLimitMinor(editingCostCenter.monthlyBudgetLimitMinor);
      setIsActive(editingCostCenter.isActive);
    } else {
      setName("");
      setCode("");
      setDescription("");
      setMonthlyBudgetLimitMinor(null);
      setIsActive(true);
    }
  }, [open, editingCostCenter]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError("Informe um nome para o centro de custo.");
      return;
    }

    setSaving(true);
    try {
      if (editingCostCenter) {
        await costCentersApi.updateCostCenter(editingCostCenter.id, {
          name: name.trim(),
          code: code.trim() ? code.trim() : null,
          description: description.trim() ? description.trim() : null,
          monthlyBudgetLimitMinor: monthlyBudgetLimitMinor,
          isActive,
        });
        pushToast({
          tone: "success",
          message: `Centro de custo "${name.trim()}" atualizado.`,
        });
      } else {
        await costCentersApi.createCostCenter(contextId, {
          name: name.trim(),
          code: code.trim() ? code.trim() : null,
          description: description.trim() ? description.trim() : null,
          monthlyBudgetLimitMinor: monthlyBudgetLimitMinor,
          currencyCode,
        });
        pushToast({
          tone: "success",
          message: `Centro de custo "${name.trim()}" criado.`,
        });
      }
      await onSaved();
      onClose();
    } catch (err) {
      setError(humanizeUnknownError(err).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={
        editingCostCenter
          ? "Editar Centro de Custo"
          : "Novo Centro de Custo"
      }
      subtitle={`Perfil: ${contextName} (${currencyCode})`}
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <div>
            {editingCostCenter && onRequestDelete && (
              <Button
                variant="ghost"
                size="sm"
                iconLeft={<Trash2 className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => {
                  const target = editingCostCenter;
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
              loading={saving}
              onClick={(e) => void handleSubmit(e)}
            >
              {editingCostCenter ? "Salvar alterações" : "Criar centro de custo"}
            </Button>
          </div>
        </div>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <p className="text-[12px] text-[var(--text-secondary)]">
          Centros de custo são totalmente opcionais e ajudam a acompanhar despesas por área, projeto ou dependente sem travar lançamentos rápidos.
        </p>

        <div>
          <label
            htmlFor="cc-name"
            className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
          >
            Nome <span className="text-[var(--semantic-expense)]">*</span>
          </label>
          <input
            id="cc-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex.: Administrativo, Comercial, Obra Casa"
            className="ledger-input"
          />
        </div>

        <div>
          <LabelWithHelp
            htmlFor="cc-code"
            label="Código curto (opcional)"
            topicId="costCenter.code"
          />
          <input
            id="cc-code"
            type="text"
            maxLength={40}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Ex.: ADM-01"
            className="ledger-input font-mono-ledger text-[13px]"
          />
        </div>

        <CurrencyInput
          id="cc-budget"
          label="Teto orçamentário mensal (opcional)"
          helpId="costCenter.monthlyBudgetLimit"
          currencyCode={currencyCode}
          valueMinor={monthlyBudgetLimitMinor}
          onChangeMinor={setMonthlyBudgetLimitMinor}
          allowZero={false}
          hint="Quando informado, dispara alertas preventivos em 85% (âmbar) e 100% (vermelho) sem bloquear lançamentos."
        />

        <div>
          <label
            htmlFor="cc-desc"
            className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
          >
            Descrição (opcional)
          </label>
          <textarea
            id="cc-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Finalidade deste agrupamento de despesas"
            className="ledger-input resize-y text-[13px]"
          />
        </div>

        {editingCostCenter && (
          <div className="flex items-center gap-1.5">
            <label className="flex items-center gap-2 text-[13px] text-[var(--text-primary)] cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="accent-[var(--accent-primary)]"
              />
              <span>Centro de custo ativo para novos lançamentos</span>
            </label>
            <HelpTip topicId="costCenter.isActive" />
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] border border-[var(--semantic-expense-border)] text-[13px] text-[var(--semantic-expense)]"
          >
            {error}
          </div>
        )}
      </form>
    </Drawer>
  );
}

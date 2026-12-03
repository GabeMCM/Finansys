import { Layers } from "lucide-react";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { ContextDot, ContextTypeLabel } from "@/shared/ui/Badge.tsx";

export function ContextRequiredNotice({
  featureLabel,
}: {
  featureLabel: string;
}) {
  const { contexts, setSelectedContextId } = useFinanceWorkspace();

  return (
    <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-6 space-y-4">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] flex items-center justify-center shrink-0 text-[var(--text-secondary)]">
          <Layers className="w-5 h-5" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-[18px] font-semibold text-[var(--text-primary)]">
            Selecione um contexto para {featureLabel}
          </h1>
          <p className="mt-1 text-[13px] text-[var(--text-secondary)] max-w-[640px]">
            Para preservar a separação patrimonial entre finanças pessoais,
            familiares e empresariais, recorrências, compromissos, ciclos anuais
            e simulações operam dentro de um contexto financeiro específico.
          </p>
        </div>
      </div>

      {contexts.length > 0 && (
        <div className="flex flex-wrap gap-2 pt-1">
          {contexts.map((ctx) => (
            <button
              key={ctx.id}
              type="button"
              onClick={() => setSelectedContextId(ctx.id)}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] hover:bg-[var(--bg-surface-active)] text-[13px] font-medium text-[var(--text-primary)] cursor-pointer transition-colors"
            >
              <ContextDot contextType={ctx.contextType} />
              <span>{ctx.name}</span>
              <span className="text-[11px] text-[var(--text-muted)]">
                ({ContextTypeLabel(ctx.contextType)} · {ctx.defaultCurrencyCode})
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

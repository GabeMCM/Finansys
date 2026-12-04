import { useState } from "react";
import { Check, CheckCircle2, Copy, Download, ShieldAlert } from "lucide-react";
import { Button } from "@/shared/ui/Button.tsx";
import { HelpTip } from "@/shared/ui/HelpTip.tsx";

export interface RecoveryCodesCardProps {
  codes: string[];
  title?: string;
  subtitle?: string;
  userEmail?: string;
  continueLabel?: string;
  onContinue?: () => void;
}

export function RecoveryCodesCard({
  codes,
  title = "Seus 6 códigos pessoais de recuperação",
  subtitle = "Guarde estes códigos em local seguro. Cada código funciona uma única vez para redefinir sua senha caso você a esqueça.",
  userEmail,
  continueLabel = "Ir para o Painel Financeiro →",
  onContinue,
}: RecoveryCodesCardProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    const text = [
      "Razão & Gestão — Códigos Pessoais de Recuperação (Uso Único)",
      userEmail ? `Conta: ${userEmail}` : null,
      "",
      ...codes.map((c, idx) => `${idx + 1}. ${c}`),
    ]
      .filter((line): line is string => line !== null)
      .join("\n");

    try {
      await navigator.clipboard?.writeText(text);
    } catch {
      // Fallback silencioso quando clipboard API não está disponível
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
  }

  function handleDownloadTxt() {
    const content = [
      "============================================================",
      "Razão & Gestão — Códigos Pessoais de Recuperação",
      "============================================================",
      userEmail ? `Identificador de acesso: ${userEmail}` : null,
      "",
      "IMPORTANTE:",
      "- Esta plataforma funciona 100% sem envio de e-mail.",
      "- Cada código abaixo pode ser usado UMA ÚNICA VEZ na tela 'Esqueci minha senha'.",
      "- Guarde este arquivo em local seguro (cofre de senhas ou mídia protegida).",
      "",
      ...codes.map((c, idx) => `${idx + 1}. ${c}`),
      "",
    ]
      .filter((line): line is string => line !== null)
      .join("\n");

    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "codigos-recuperacao-razao-gestao.txt";
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="space-y-4">
      <div className="p-3.5 rounded-[var(--radius-sm)] bg-[var(--semantic-income-bg)] border border-[var(--semantic-income-border)] flex items-start gap-2.5 text-[13px] text-[var(--semantic-income)]">
        <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
        <div>
          <strong className="block font-semibold">{title}</strong>
          <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
            {subtitle}
          </p>
        </div>
      </div>

      <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] flex items-start gap-2 text-[12px] text-[var(--semantic-warning)]">
        <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
        <span className="flex-1">
          <strong>Exibidos uma única vez:</strong> por segurança, estes códigos não poderão ser visualizados novamente depois que você sair desta tela.
        </span>
        <HelpTip topicId="profile.recoveryCodes" />
      </div>

      <div
        aria-label="Lista de 6 códigos pessoais de recuperação"
        className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)]"
      >
        {codes.map((code, idx) => (
          <div
            key={`${code}-${idx}`}
            className="flex items-center gap-2 px-2.5 py-1.5 rounded-[var(--radius-xs)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] font-mono-ledger text-[13px] font-semibold text-[var(--text-primary)] select-all"
          >
            <span className="text-[11px] text-[var(--text-muted)] w-4">
              {idx + 1}.
            </span>
            <span>{code}</span>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          iconLeft={
            copied
              ? <Check className="w-3.5 h-3.5 text-[var(--semantic-income)]" aria-hidden="true" />
              : <Copy className="w-3.5 h-3.5" aria-hidden="true" />
          }
          onClick={() => void handleCopy()}
        >
          {copied ? "Códigos copiados!" : "Copiar 6 códigos"}
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          iconLeft={<Download className="w-3.5 h-3.5" aria-hidden="true" />}
          onClick={handleDownloadTxt}
        >
          Baixar arquivo (.txt)
        </Button>
      </div>

      {onContinue && (
        <Button
          type="button"
          variant="primary"
          size="lg"
          className="w-full"
          onClick={onContinue}
        >
          {continueLabel}
        </Button>
      )}
    </div>
  );
}

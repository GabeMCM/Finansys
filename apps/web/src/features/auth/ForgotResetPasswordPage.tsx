import { type FormEvent, useState } from "react";
import { CheckCircle2, Eye, EyeOff, KeyRound, ShieldQuestion, Terminal } from "lucide-react";
import { authApi } from "@/shared/api/services.ts";
import { AppLink, useRouter } from "@/app/router.tsx";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { AuthShellLayout } from "./LoginPage.tsx";

export function ForgotPasswordPage() {
  const { navigate } = useRouter();
  const [email, setEmail] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleRedeem(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (!email.trim() || !recoveryCode.trim()) {
      setErrorMsg(
        "Informe seu identificador de login e um dos seus códigos pessoais de recuperação.",
      );
      return;
    }
    if (newPassword.length < 8) {
      setErrorMsg("A nova senha precisa ter pelo menos 8 caracteres.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg("A confirmação não confere com a nova senha digitada.");
      return;
    }

    setSubmitting(true);
    try {
      await authApi.redeemRecoveryCode({
        email: email.trim(),
        recoveryCode: recoveryCode.trim().toUpperCase(),
        newPassword,
      });
      setDone(true);
    } catch (err) {
      setErrorMsg(humanizeUnknownError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShellLayout
      title="Recuperar acesso à conta"
      subtitle="Este sistema funciona de forma autossuficiente sem envio de mensagens externas. Use um código pessoal ou solicite apoio ao proprietário."
    >
      {done ? (
        <div className="space-y-4">
          <div className="p-3.5 rounded-[var(--radius-sm)] bg-[var(--semantic-income-bg)] border border-[var(--semantic-income-border)] text-[13px] text-[var(--semantic-income)] flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              Sua senha foi redefinida com o código pessoal de recuperação e todas as sessões anteriores foram encerradas por segurança.
            </span>
          </div>
          <Button
            type="button"
            variant="primary"
            className="w-full"
            onClick={() => navigate("/login", { replace: true })}
          >
            Entrar com a nova senha
          </Button>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Camada 1: Auto-atendimento com Código Pessoal de Recuperação */}
          <form onSubmit={(e) => void handleRedeem(e)} className="space-y-3.5">
            <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
              <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
              <span>1. Redefinir na hora com Código Pessoal</span>
            </div>

            <div>
              <label
                htmlFor="rec-email"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Identificador de login (e-mail da conta)
              </label>
              <input
                id="rec-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nome@exemplo.com.br"
                className="ledger-input"
              />
            </div>

            <div>
              <label
                htmlFor="rec-code"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Código pessoal de recuperação (1 dos 6 códigos salvos)
              </label>
              <input
                id="rec-code"
                type="text"
                autoComplete="one-time-code"
                required
                value={recoveryCode}
                onChange={(e) => setRecoveryCode(e.target.value.toUpperCase())}
                placeholder="XXXX-XXXX-XXXX"
                className="ledger-input font-mono-ledger tracking-wider uppercase"
              />
            </div>

            <div>
              <label
                htmlFor="rec-pass"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Nova senha (mínimo 8 caracteres)
              </label>
              <div className="relative">
                <input
                  id="rec-pass"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="ledger-input pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] cursor-pointer"
                >
                  {showPassword
                    ? <EyeOff className="w-4 h-4" aria-hidden="true" />
                    : <Eye className="w-4 h-4" aria-hidden="true" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="rec-confirm"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Confirmar nova senha
              </label>
              <input
                id="rec-confirm"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="ledger-input"
              />
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] border border-[var(--semantic-expense-border)] text-[13px] text-[var(--semantic-expense)]"
              >
                {errorMsg}
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={submitting}
              className="w-full"
            >
              Redefinir senha com código pessoal
            </Button>
          </form>

          {/* Camadas 2 e 3: Link do Proprietário e Resgate Local */}
          <div className="pt-4 border-t border-[var(--border-hairline)] space-y-2.5">
            <div className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
              <ShieldQuestion className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Não possui mais seus códigos?</span>
            </div>

            <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-secondary)] space-y-2">
              <p>
                <strong className="text-[var(--text-primary)]">
                  Para membros de equipe ou família:
                </strong>{" "}
                solicite ao Proprietário da organização para gerar um{" "}
                <strong>link único de redefinição (válido por 1 hora)</strong> na tela{" "}
                <em>Equipe &amp; Permissões</em> e enviá-lo diretamente a você.
              </p>
              <p className="flex items-start gap-1.5">
                <Terminal className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                <span>
                  <strong className="text-[var(--text-primary)]">
                    Para titular único com acesso ao servidor:
                  </strong>{" "}
                  execute localmente{" "}
                  <code className="font-mono-ledger text-[11px] px-1 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
                    deno task recovery:reset-link --email=seu@login.com
                  </code>{" "}
                  para emitir um link temporário de 1 hora.
                </span>
              </p>
            </div>
          </div>

          <div className="text-center">
            <AppLink
              to="/login"
              className="text-[13px] font-medium text-[var(--accent-link)] hover:underline"
            >
              Voltar para a tela de entrada
            </AppLink>
          </div>
        </div>
      )}
    </AuthShellLayout>
  );
}

export function ResetPasswordPage() {
  const { search, navigate } = useRouter();
  const params = new URLSearchParams(search);
  const token = params.get("token") ?? "";

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (!token) {
      setErrorMsg("Link de redefinição incompleto ou inválido. Solicite um novo link de 1 hora.");
      return;
    }
    if (newPassword.length < 8) {
      setErrorMsg("A nova senha precisa ter pelo menos 8 caracteres.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg("A confirmação não confere com a nova senha digitada.");
      return;
    }

    setSubmitting(true);
    try {
      await authApi.resetPassword({ token, newPassword });
      setDone(true);
    } catch (err) {
      setErrorMsg(humanizeUnknownError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShellLayout
      title="Definir nova senha"
      subtitle="Utilize este link temporário de uso único para atualizar sua senha de acesso."
    >
      {done ? (
        <div className="space-y-4">
          <div className="p-3.5 rounded-[var(--radius-sm)] bg-[var(--semantic-income-bg)] border border-[var(--semantic-income-border)] text-[13px] text-[var(--semantic-income)] flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>
              Sua senha foi atualizada com sucesso e todas as sessões anteriores foram desconectadas. Entre novamente com a nova senha.
            </span>
          </div>
          <Button
            variant="primary"
            className="w-full"
            onClick={() => navigate("/login", { replace: true })}
          >
            Ir para o login
          </Button>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label
              htmlFor="reset-pass"
              className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
            >
              Nova senha (mínimo 8 caracteres)
            </label>
            <div className="relative">
              <input
                id="reset-pass"
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="ledger-input pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] cursor-pointer"
              >
                {showPassword
                  ? <EyeOff className="w-4 h-4" aria-hidden="true" />
                  : <Eye className="w-4 h-4" aria-hidden="true" />}
              </button>
            </div>
          </div>
          <div>
            <label
              htmlFor="reset-confirm"
              className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
            >
              Confirmar nova senha
            </label>
            <input
              id="reset-confirm"
              type={showPassword ? "text" : "password"}
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="ledger-input"
            />
          </div>
          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] border border-[var(--semantic-expense-border)] text-[13px] text-[var(--semantic-expense)]"
            >
              {errorMsg}
            </div>
          )}
          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={submitting}
            className="w-full"
          >
            Salvar nova senha
          </Button>
        </form>
      )}
    </AuthShellLayout>
  );
}

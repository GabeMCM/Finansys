import { type FormEvent, useState } from "react";
import { Eye, EyeOff, KeyRound, Lock } from "lucide-react";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useRouter } from "@/app/router.tsx";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { AuthShellLayout } from "./LoginPage.tsx";
import { RecoveryCodesCard } from "./RecoveryCodesCard.tsx";

export function FirstAccessPasswordPage() {
  const {
    firstAccessChallenge,
    pendingRecoveryCodes,
    completeFirstAccessPassword,
    acknowledgeRecoveryCodes,
    clearFirstAccessChallenge,
    user,
  } = useAuth();
  const { navigate } = useRouter();

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [localCodes, setLocalCodes] = useState<string[] | null>(null);

  const displayCodes = localCodes ?? pendingRecoveryCodes;

  if (displayCodes && displayCodes.length > 0) {
    return (
      <AuthShellLayout
        title="Primeiro acesso concluído"
        subtitle="Sua senha pessoal está ativa. Salve seus códigos de recuperação antes de acessar o painel."
      >
        <RecoveryCodesCard
          codes={displayCodes}
          userEmail={user?.email ?? firstAccessChallenge?.user.email}
          title="Senha definitiva salva com sucesso!"
          subtitle="Como a plataforma não envia e-mails, guarde estes 6 códigos de uso único caso precise recuperar sua senha no futuro."
          continueLabel="Ir para o Painel Financeiro →"
          onContinue={() => {
            acknowledgeRecoveryCodes();
            navigate("/overview", { replace: true });
          }}
        />
      </AuthShellLayout>
    );
  }

  if (!firstAccessChallenge) {
    return (
      <AuthShellLayout
        title="Troca de senha de primeiro acesso"
        subtitle="Entre primeiro com sua senha temporária para definir uma senha definitiva."
      >
        <div className="space-y-4">
          <p className="text-[13px] text-[var(--text-secondary)]">
            Nenhuma sessão temporária de primeiro acesso foi encontrada ou o tempo limite de 10 minutos expirou.
          </p>
          <Button
            type="button"
            variant="primary"
            className="w-full"
            onClick={() => navigate("/login", { replace: true })}
          >
            Voltar para o login
          </Button>
        </div>
      </AuthShellLayout>
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (newPassword.length < 8) {
      setErrorMsg("A nova senha pessoal deve ter pelo menos 8 caracteres.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg("A confirmação não confere com a nova senha digitada.");
      return;
    }

    setSubmitting(true);
    try {
      const codes = await completeFirstAccessPassword(newPassword);
      setLocalCodes(codes);
      if (codes.length === 0) {
        navigate("/overview", { replace: true });
      }
    } catch (err) {
      setErrorMsg(humanizeUnknownError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShellLayout
      title="Defina sua senha definitiva"
      subtitle="Por segurança no primeiro acesso, substitua a senha temporária antes de visualizar seus contextos financeiros."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[13px] text-[var(--text-secondary)] flex items-center gap-2">
          <KeyRound className="w-4 h-4 shrink-0 text-[var(--accent-link)]" aria-hidden="true" />
          <span>
            Conta:{" "}
            <strong className="text-[var(--text-primary)]">
              {firstAccessChallenge.user.email}
            </strong>
          </span>
        </div>

        <div>
          <label
            htmlFor="fa-new-pass"
            className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
          >
            Nova senha pessoal (mínimo 8 caracteres)
          </label>
          <div className="relative">
            <input
              id="fa-new-pass"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Escolha uma senha pessoal forte"
              className="ledger-input pr-10"
            />
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {showPassword
                ? <EyeOff className="w-4 h-4" aria-hidden="true" />
                : <Eye className="w-4 h-4" aria-hidden="true" />}
            </button>
          </div>
          <p className="mt-1 text-[11px] text-[var(--text-muted)]">
            A nova senha deve ser diferente da senha temporária recebida.
          </p>
        </div>

        <div>
          <label
            htmlFor="fa-confirm-pass"
            className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
          >
            Confirmar nova senha pessoal
          </label>
          <input
            id="fa-confirm-pass"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            required
            minLength={8}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Repita a nova senha"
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
          iconLeft={<Lock className="w-4 h-4" aria-hidden="true" />}
          className="w-full"
        >
          Salvar senha definitiva e continuar
        </Button>

        <div className="pt-2 text-center">
          <button
            type="button"
            onClick={() => {
              clearFirstAccessChallenge();
              navigate("/login", { replace: true });
            }}
            className="text-[12px] font-medium text-[var(--accent-link)] hover:underline cursor-pointer"
          >
            Entrar com outra conta
          </button>
        </div>
      </form>
    </AuthShellLayout>
  );
}

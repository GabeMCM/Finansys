import { type FormEvent, useState } from "react";
import { UserCheck } from "lucide-react";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { AppLink, useRouter } from "@/app/router.tsx";
import { authApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { AuthShellLayout } from "./LoginPage.tsx";
import { RecoveryCodesCard } from "./RecoveryCodesCard.tsx";

export function AcceptInvitePage({ token }: { token: string }) {
  const { status, user, switchOrganization, refreshProfile } = useAuth();
  const { navigate } = useRouter();

  const [isNewUser, setIsNewUser] = useState(true);
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [acceptedDone, setAcceptedDone] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const payload = status === "authenticated" || !isNewUser
        ? {}
        : { fullName: fullName.trim(), password };
      const { data } = await authApi.acceptInvitation(token, payload);
      if (status === "authenticated") {
        await refreshProfile();
        await switchOrganization(data.organizationId);
        navigate("/overview", { replace: true });
      } else {
        setRecoveryCodes(
          data.recoveryCodes && data.recoveryCodes.length > 0
            ? data.recoveryCodes
            : null,
        );
        setAcceptedDone(true);
      }
    } catch (err) {
      setErrorMsg(humanizeUnknownError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShellLayout
      title="Aceitar convite de organização"
      subtitle="Você foi convidado para colaborar em contextos financeiros autorizados."
    >
      {acceptedDone ? (
        recoveryCodes ? (
          <RecoveryCodesCard
            codes={recoveryCodes}
            title="Convite aceito e conta criada!"
            subtitle="Guarde seus 6 códigos pessoais de recuperação antes de fazer seu primeiro login."
            continueLabel="Entrar na conta →"
            onContinue={() => navigate("/login", { replace: true })}
          />
        ) : (
          <div className="space-y-4">
            <div className="p-3.5 rounded-[var(--radius-sm)] bg-[var(--semantic-income-bg)] border border-[var(--semantic-income-border)] text-[13px] text-[var(--semantic-income)]">
              Convite aceito com sucesso! Entre com seu login e senha para
              acessar os contextos autorizados desta organização.
            </div>
            <Button
              variant="primary"
              className="w-full"
              onClick={() => navigate("/login", { replace: true })}
            >
              Entrar na conta
            </Button>
          </div>
        )
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {status === "authenticated" && user ? (
          <div className="p-3.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[13px] text-[var(--text-secondary)]">
            Conectado como{" "}
            <strong className="text-[var(--text-primary)]">{user.email}</strong>.
            Ao confirmar, esta organização será adicionada ao seu seletor de
            ambientes.
          </div>
        ) : (
          <>
            <div className="flex gap-2 p-1 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)]">
              <button
                type="button"
                onClick={() => setIsNewUser(true)}
                className={`flex-1 py-1.5 text-[12px] font-medium rounded-[4px] cursor-pointer ${
                  isNewUser
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)]"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                Sou novo usuário
              </button>
              <button
                type="button"
                onClick={() => setIsNewUser(false)}
                className={`flex-1 py-1.5 text-[12px] font-medium rounded-[4px] cursor-pointer ${
                  !isNewUser
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)]"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                Já tenho conta
              </button>
            </div>

            {isNewUser ? (
              <>
                <div>
                  <label
                    htmlFor="inv-name"
                    className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
                  >
                    Seu nome completo
                  </label>
                  <input
                    id="inv-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="ledger-input"
                  />
                </div>
                <div>
                  <label
                    htmlFor="inv-pass"
                    className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
                  >
                    Defina uma senha (mínimo 8 caracteres)
                  </label>
                  <input
                    id="inv-pass"
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="ledger-input"
                  />
                </div>
              </>
            ) : (
              <p className="text-[13px] text-[var(--text-secondary)]">
                Faça login primeiro com o mesmo e-mail convidado ou clique
                abaixo caso sua sessão já esteja ativa.
              </p>
            )}
          </>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] text-[13px] text-[var(--semantic-expense)]"
          >
            {errorMsg}
          </div>
        )}

        <Button
          type="submit"
          variant="primary"
          size="lg"
          loading={submitting}
          iconLeft={<UserCheck className="w-4 h-4" aria-hidden="true" />}
          className="w-full"
        >
          Confirmar e entrar na organização
        </Button>

        {!isNewUser && status !== "authenticated" && (
          <div className="text-center">
            <AppLink
              to="/login"
              className="text-[13px] font-semibold text-[var(--accent-link)] hover:underline"
            >
              Ir para login primeiro
            </AppLink>
          </div>
        )}
      </form>
      )}
    </AuthShellLayout>
  );
}

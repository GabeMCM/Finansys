import { type FormEvent, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { CurrencyRegistry } from "@finance/money";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { AppLink, useRouter } from "@/app/router.tsx";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { getCurrencyNamePT } from "@/shared/money/moneyFormatters.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { AuthShellLayout } from "./LoginPage.tsx";
import { RecoveryCodesCard } from "./RecoveryCodesCard.tsx";

const SUPPORTED_CURRENCIES = CurrencyRegistry.list(true);

export function RegisterPage() {
  const { register, pendingRecoveryCodes, acknowledgeRecoveryCodes } =
    useAuth();
  const { navigate } = useRouter();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [organizationName, setOrganizationName] = useState("");
  const [baseCurrencyCode, setBaseCurrencyCode] = useState("BRL");
  const [initialContextName, setInitialContextName] = useState(
    "Finanças Pessoais",
  );

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [createdCodes, setCreatedCodes] = useState<string[] | null>(null);

  const displayCodes = createdCodes ?? pendingRecoveryCodes;

  if (displayCodes && displayCodes.length > 0) {
    return (
      <AuthShellLayout
        title="Organização criada com sucesso!"
        subtitle="Antes de entrar no painel, guarde seus 6 códigos pessoais de recuperação."
      >
        <RecoveryCodesCard
          codes={displayCodes}
          userEmail={email.trim() || undefined}
          title="Conta pronta — códigos de recuperação emitidos"
          subtitle="Como esta plataforma funciona 100% sem envio de e-mail, qualquer um destes 6 códigos permite recuperar sua senha caso você a esqueça."
          continueLabel="Ir para o Painel Financeiro →"
          onContinue={() => {
            acknowledgeRecoveryCodes();
            navigate("/overview", { replace: true });
          }}
        />
      </AuthShellLayout>
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setFieldErrors({});

    if (password.length < 8) {
      setFieldErrors({
        password: "A senha deve ter pelo menos 8 caracteres.",
      });
      return;
    }

    setSubmitting(true);
    try {
      const codes = await register({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        organizationName: organizationName.trim(),
        baseCurrencyCode,
        initialContextName: initialContextName.trim() || "Finanças Pessoais",
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone ||
          "America/Sao_Paulo",
      });
      if (codes.length > 0) {
        setCreatedCodes(codes);
      } else {
        navigate("/overview", { replace: true });
      }
    } catch (err) {
      const h = humanizeUnknownError(err);
      setErrorMsg(h.message);
      setFieldErrors(h.fieldErrors);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShellLayout
      title="Criar organização inicial"
      subtitle="Configure sua conta e o primeiro perfil financeiro em menos de 1 minuto."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="space-y-3">
          <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
            1. Seus dados de acesso
          </div>

          <div>
            <label
              htmlFor="reg-name"
              className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
            >
              Nome completo
            </label>
            <input
              id="reg-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Ex.: Carlos Eduardo Silva"
              className="ledger-input"
            />
          </div>

          <div>
            <label
              htmlFor="reg-email"
              className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
            >
              E-mail
            </label>
            <input
              id="reg-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nome@exemplo.com.br"
              className="ledger-input"
            />
            {fieldErrors.email && (
              <p className="mt-1 text-[12px] text-[var(--semantic-expense)]">
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="reg-password"
              className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
            >
              Senha (mínimo 8 caracteres)
            </label>
            <div className="relative">
              <input
                id="reg-password"
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Crie uma senha forte"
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
            {fieldErrors.password && (
              <p className="mt-1 text-[12px] text-[var(--semantic-expense)]">
                {fieldErrors.password}
              </p>
            )}
          </div>
        </div>

        <div className="pt-3 border-t border-[var(--border-hairline)] space-y-3">
          <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
            2. Estrutura financeira inicial
          </div>

          <div>
            <label
              htmlFor="reg-org"
              className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
            >
              Nome da organização
            </label>
            <input
              id="reg-org"
              type="text"
              required
              value={organizationName}
              onChange={(e) => setOrganizationName(e.target.value)}
              placeholder="Ex.: Família Silva ou Grupo Alfa"
              className="ledger-input"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="reg-currency"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Moeda base
              </label>
              <select
                id="reg-currency"
                value={baseCurrencyCode}
                onChange={(e) => setBaseCurrencyCode(e.target.value)}
                className="ledger-input text-[13px]"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} · {getCurrencyNamePT(c.code)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="reg-context"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Primeiro perfil financeiro
              </label>
              <input
                id="reg-context"
                type="text"
                required
                value={initialContextName}
                onChange={(e) => setInitialContextName(e.target.value)}
                placeholder="Finanças Pessoais"
                className="ledger-input"
              />
            </div>
          </div>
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
          Criar organização e começar
        </Button>

        <div className="pt-3 border-t border-[var(--border-hairline)] text-center text-[13px] text-[var(--text-secondary)]">
          Já possui conta?{" "}
          <AppLink
            to="/login"
            className="font-semibold text-[var(--accent-link)] hover:underline"
          >
            Voltar ao login
          </AppLink>
        </div>
      </form>
    </AuthShellLayout>
  );
}

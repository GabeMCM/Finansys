import { type FormEvent, useState } from "react";
import { Eye, EyeOff, Lock, ShieldCheck } from "lucide-react";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { AppLink, useRouter } from "@/app/router.tsx";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { Button } from "@/shared/ui/Button.tsx";

export function AuthShellLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-[44%_56%] bg-[var(--bg-canvas)]">
      {/* Coluna Editorial Sólida (Sem gradientes decorativos) */}
      <aside className="hidden lg:flex flex-col justify-between bg-[#164E63] text-white p-10 xl:p-12">
        <div>
          <div className="inline-flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-[6px] bg-white/15 border border-white/25 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4 text-white" aria-hidden="true" />
            </div>
            <span className="text-[16px] font-semibold tracking-[-0.02em]">
              Razão &amp; Gestão
            </span>
          </div>

          <h1 className="mt-10 text-[28px] leading-[36px] font-semibold tracking-[-0.025em] max-w-[420px]">
            Controle patrimonial preciso para finanças pessoais, familiares e
            empresariais.
          </h1>
          <p className="mt-4 text-[14px] leading-6 text-white/85 max-w-[440px]">
            Substitua planilhas fragmentadas por um controle único, com
            separação clara por perfil financeiro, cálculo exato em centavos e
            histórico completo.
          </p>
        </div>

        <div className="border-t border-white/20 pt-6 grid grid-cols-2 gap-4 text-[13px] text-white/90">
          <div>
            <div className="font-semibold text-white">
              Vários perfis sem mistura
            </div>
            <p className="mt-0.5 text-[12px] text-white/75">
              Separe dinheiro pessoal, família e empresa com transferências
              auditáveis.
            </p>
          </div>
          <div>
            <div className="font-semibold text-white">
              Planejado vs. Realizado
            </div>
            <p className="mt-0.5 text-[12px] text-white/75">
              Pagamentos preservam o orçamento original para você enxergar a
              diferença real.
            </p>
          </div>
          <div>
            <div className="font-semibold text-white">
              Precisão multimoeda
            </div>
            <p className="mt-0.5 text-[12px] text-white/75">
              Cotações diárias PTAX e BCE com conversor interno integrado.
            </p>
          </div>
          <div>
            <div className="font-semibold text-white">
              Conciliação auditável
            </div>
            <p className="mt-0.5 text-[12px] text-white/75">
              Extratos append-only com ajustes justificados e histórico
              preservado.
            </p>
          </div>
        </div>
      </aside>

      {/* Área do Formulário */}
      <main className="flex items-center justify-center p-5 sm:p-8">
        <div className="w-full max-w-[440px]">
          <div className="lg:hidden mb-6 flex items-center gap-2 text-[var(--accent-link)]">
            <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            <span className="text-[16px] font-semibold text-[var(--text-primary)]">
              Razão &amp; Gestão
            </span>
          </div>

          <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-6 sm:p-7">
            <h2 className="text-[20px] leading-7 font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
              {title}
            </h2>
            <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
              {subtitle}
            </p>
            <div className="mt-5">{children}</div>
          </div>
        </div>
      </main>
    </div>
  );
}

export function LoginPage() {
  const { login } = useAuth();
  const { navigate } = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (!email.trim() || !password) {
      setErrorMsg("Informe seu e-mail e sua senha para entrar.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await login({ email: email.trim(), password });
      if (result.requiresPasswordChange) {
        navigate("/first-access", { replace: true });
      } else {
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
      title="Acessar sua organização"
      subtitle="Entre com suas credenciais para gerenciar seus perfis financeiros."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <label
            htmlFor="login-email"
            className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
          >
            E-mail
          </label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="nome@empresa.com.br"
            className="ledger-input"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label
              htmlFor="login-password"
              className="block text-[13px] font-medium text-[var(--text-primary)]"
            >
              Senha
            </label>
            <AppLink
              to="/forgot-password"
              className="text-[12px] font-medium text-[var(--accent-link)] hover:underline"
            >
              Esqueci minha senha
            </AppLink>
          </div>
          <div className="relative">
            <input
              id="login-password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Digite sua senha"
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
          Entrar no sistema
        </Button>

        <div className="pt-3 border-t border-[var(--border-hairline)] text-center text-[13px] text-[var(--text-secondary)]">
          Ainda não possui uma organização?{" "}
          <AppLink
            to="/register"
            className="font-semibold text-[var(--accent-link)] hover:underline"
          >
            Criar conta e ambiente inicial
          </AppLink>
        </div>
      </form>
    </AuthShellLayout>
  );
}

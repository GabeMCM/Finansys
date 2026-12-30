import { type FormEvent, useCallback, useEffect, useState } from "react";
import { KeyRound, RefreshCw, Settings2, ShieldCheck } from "lucide-react";
import type {
  CommittedHorizonMode,
  RecoveryCodesStatusDto,
} from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useTheme } from "@/app/providers/ThemeProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import {
  UI_SCALE_OPTIONS,
  useOptionalUiScale,
} from "@/app/providers/UiScaleProvider.tsx";
import { authApi, orgApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { formatDateTimeBR } from "@/shared/money/moneyFormatters.ts";
import { ToneBadge } from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { HelpTip, LabelWithHelp } from "@/shared/ui/HelpTip.tsx";
import { RecoveryCodesCard } from "../auth/RecoveryCodesCard.tsx";

export function ProfileSettingsPage() {
  const {
    user,
    activeOrganization,
    singleKeyShortcutsEnabled,
    setSingleKeyShortcutsEnabled,
    refreshProfile,
  } = useAuth();
  const { theme, setTheme } = useTheme();
  const { preset: uiScalePreset, setPreset: setUiScalePreset } =
    useOptionalUiScale();
  const { pushToast } = useToast();

  const [orgName, setOrgName] = useState(activeOrganization?.name ?? "");
  const [horizonMode, setHorizonMode] = useState<CommittedHorizonMode>(
    activeOrganization?.committedHorizonMode ?? "END_OF_MONTH",
  );
  const [savingOrg, setSavingOrg] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [savingPass, setSavingPass] = useState(false);

  const [codesStatus, setCodesStatus] =
    useState<RecoveryCodesStatusDto | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [showRegenForm, setShowRegenForm] = useState(false);
  const [regenPassword, setRegenPassword] = useState("");
  const [regenerating, setRegenerating] = useState(false);
  const [freshCodes, setFreshCodes] = useState<string[] | null>(null);

  const isOwner = activeOrganization?.role === "OWNER";

  const loadCodesStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const { data } = await authApi.getRecoveryCodesStatus();
      setCodesStatus(data);
    } catch {
      setCodesStatus(null);
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    void loadCodesStatus();
  }, [loadCodesStatus]);

  async function handleSaveOrg(e: FormEvent) {
    e.preventDefault();
    if (!orgName.trim()) return;
    setSavingOrg(true);
    try {
      await orgApi.updateCurrent({
        name: orgName.trim(),
        committedHorizonMode: horizonMode,
      });
      await refreshProfile();
      pushToast({
        tone: "success",
        message: "Configurações da organização atualizadas.",
      });
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setSavingOrg(false);
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    if (newPassword.length < 8) {
      pushToast({
        tone: "error",
        message: "A nova senha deve possuir pelo menos 8 caracteres.",
      });
      return;
    }
    setSavingPass(true);
    try {
      await authApi.changePassword({ currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      pushToast({
        tone: "success",
        message: "Sua senha foi atualizada com segurança.",
      });
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setSavingPass(false);
    }
  }

  async function handleRegenerateCodes(e: FormEvent) {
    e.preventDefault();
    if (!regenPassword) {
      pushToast({
        tone: "error",
        message: "Informe sua senha atual para gerar novos códigos de recuperação.",
      });
      return;
    }
    setRegenerating(true);
    try {
      const { data } = await authApi.regenerateRecoveryCodes({
        currentPassword: regenPassword,
      });
      setFreshCodes(data.recoveryCodes);
      setRegenPassword("");
      setShowRegenForm(false);
      await loadCodesStatus();
      pushToast({
        tone: "success",
        message: "Novos 6 códigos pessoais gerados; os códigos anteriores não usados foram invalidados.",
      });
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setRegenerating(false);
    }
  }

  return (
    <div className="space-y-5 max-w-[820px]">
      <div>
        <h1 className="text-[20px] leading-7 font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
          Perfil, Segurança &amp; Preferências
        </h1>
        <p className="text-[13px] text-[var(--text-secondary)]">
          Gerencie sua conta pessoal ({user?.email}), aparência e regras de
          exibição.
        </p>
      </div>

      {/* Preferências de Interface & Acessibilidade */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Settings2 className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />
          <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
            Aparência e acessibilidade
          </h2>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[13px] font-medium text-[var(--text-primary)]">
              Tema visual da plataforma
            </div>
            <div className="text-[12px] text-[var(--text-secondary)]">
              Modo claro editorial padrão para longas conferências ou modo escuro
              ardósia.
            </div>
          </div>
          <div className="inline-flex rounded-[var(--radius-sm)] border border-[var(--border-hairline)] p-0.5 bg-[var(--bg-surface-subtle)]">
            <button
              type="button"
              onClick={() => setTheme("light")}
              className={`px-3 py-1 text-[12px] font-medium rounded-[4px] cursor-pointer ${
                theme === "light"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              Claro
            </button>
            <button
              type="button"
              onClick={() => setTheme("dark")}
              className={`px-3 py-1 text-[12px] font-medium rounded-[4px] cursor-pointer ${
                theme === "dark"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              Escuro
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-start justify-between gap-3 pt-2 border-t border-[var(--border-hairline)]">
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center gap-1.5">
              <span className="text-[13px] font-medium text-[var(--text-primary)]">
                Tamanho da tela no computador
              </span>
              <HelpTip topicId="profile.displayScale" />
            </div>
            <p className="text-[12px] text-[var(--text-secondary)]">
              Ajusta a proporção geral dos elementos apenas em telas de computador para mostrar mais informações de uma vez. Em celulares e na impressão, o tamanho original é sempre mantido.
            </p>
            <p className="hidden lg:block text-[11px] text-[var(--text-muted)] pt-0.5">
              {UI_SCALE_OPTIONS.find((opt) => opt.value === uiScalePreset)
                ?.description}
            </p>
            <p className="lg:hidden text-[11px] text-[var(--text-muted)] pt-0.5">
              Disponível em computadores. Em celulares e tablets, a tela permanece no tamanho padrão para facilitar a leitura e o toque.
            </p>
          </div>
          <div
            role="radiogroup"
            aria-label="Tamanho da tela no computador"
            className="hidden lg:inline-grid grid-cols-[auto_auto_auto] rounded-[var(--radius-sm)] border border-[var(--border-hairline)] p-0.5 gap-0.5 bg-[var(--bg-surface-subtle)] shrink-0"
          >
            {UI_SCALE_OPTIONS.map((option) => {
              const selected = uiScalePreset === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  title={option.description}
                  onClick={() => setUiScalePreset(option.value)}
                  className={`px-3 py-1.5 text-[12px] font-medium rounded-[4px] border flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    selected
                      ? "bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold border-[var(--border-strong)] shadow-[0_1px_2px_rgba(20,23,26,0.06)]"
                      : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-active)]/50"
                  }`}
                >
                  <span>{option.shortLabel}</span>
                  <span
                    className={`text-[11px] tabular-nums ${
                      selected
                        ? "text-[var(--accent-link)] font-semibold"
                        : "text-[var(--text-muted)]"
                    }`}
                  >
                    {option.percentLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-start justify-between gap-2 pt-2 border-t border-[var(--border-hairline)]">
          <label className="flex items-start gap-2.5 cursor-pointer flex-1">
            <input
              type="checkbox"
              checked={singleKeyShortcutsEnabled}
              onChange={(e) => setSingleKeyShortcutsEnabled(e.target.checked)}
              className="mt-0.5 accent-[var(--accent-primary)]"
            />
            <span className="text-[13px]">
              <strong className="block text-[var(--text-primary)]">
                Habilitar atalho rápido de tecla única (tecla N para novo
                lançamento)
              </strong>
              <span className="text-[12px] text-[var(--text-secondary)]">
                Desative esta opção caso utilize leitores de tela ou prefira
                evitar atalhos sem modificador.
              </span>
            </span>
          </label>
          <HelpTip topicId="profile.singleKeyShortcuts" />
        </div>
      </section>

      {/* Configurações da Organização (OWNER) */}
      {isOwner && (
        <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-5 space-y-4">
          <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
            Organização ativa ({activeOrganization?.name})
          </h2>
          <form onSubmit={(e) => void handleSaveOrg(e)} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="prof-org-name"
                  className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
                >
                  Nome da organização
                </label>
                <input
                  id="prof-org-name"
                  type="text"
                  required
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  className="ledger-input"
                />
              </div>

              <div>
                <LabelWithHelp
                  htmlFor="prof-horizon"
                  label="Horizonte do Saldo Comprometido"
                  topicId="profile.committedHorizon"
                />
                <select
                  id="prof-horizon"
                  value={horizonMode}
                  onChange={(e) =>
                    setHorizonMode(e.target.value as CommittedHorizonMode)}
                  className="ledger-input text-[13px]"
                >
                  <option value="END_OF_MONTH">Até o fim do mês corrente</option>
                  <option value="NEXT_30_DAYS">Próximos 30 dias corridos</option>
                </select>
              </div>
            </div>

            <Button type="submit" variant="primary" size="sm" loading={savingOrg}>
              Salvar configurações
            </Button>
          </form>
        </section>
      )}

      {/* Alteração de Senha */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />
          <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
            Alterar senha de acesso
          </h2>
        </div>

        <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="cur-pass"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Senha atual
              </label>
              <input
                id="cur-pass"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="ledger-input"
              />
            </div>
            <div>
              <label
                htmlFor="new-pass"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Nova senha (mínimo 8 caracteres)
              </label>
              <input
                id="new-pass"
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="ledger-input"
              />
            </div>
          </div>

          <Button type="submit" variant="secondary" size="sm" loading={savingPass}>
            Atualizar senha
          </Button>
        </form>
      </section>

      {/* Códigos Pessoais de Recuperação (100% Sem E-mail) */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />
            <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
              Códigos Pessoais de Recuperação
            </h2>
            <HelpTip topicId="profile.recoveryCodes" />
          </div>
          {codesStatus && (
            <ToneBadge
              tone={
                codesStatus.remainingCount === 0
                  ? "expense"
                  : codesStatus.remainingCount <= 2
                  ? "warning"
                  : "income"
              }
            >
              {codesStatus.remainingCount} de {codesStatus.totalCount} disponíveis
            </ToneBadge>
          )}
        </div>

        <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed">
          Esta plataforma não envia e-mails. Seus códigos pessoais de uso único permitem recuperar sua conta a qualquer momento diretamente na tela de entrada, sem depender de ninguém.
        </p>

        {loadingStatus ? (
          <div className="text-[12px] text-[var(--text-muted)]">
            Consultando status dos códigos...
          </div>
        ) : codesStatus ? (
          <div className="text-[12px] text-[var(--text-secondary)] space-y-1">
            {codesStatus.lastGeneratedAt && (
              <div>
                Última geração:{" "}
                <span className="font-medium text-[var(--text-primary)]">
                  {formatDateTimeBR(codesStatus.lastGeneratedAt)}
                </span>
              </div>
            )}
            <div className="text-[var(--text-muted)]">
              Por segurança, códigos emitidos anteriormente nunca ficam visíveis novamente.
            </div>
          </div>
        ) : null}

        {freshCodes && (
          <RecoveryCodesCard
            codes={freshCodes}
            userEmail={user?.email}
            title="Novo lote de 6 códigos pessoais emitido!"
            subtitle="Todos os códigos anteriores não utilizados foram revogados automaticamente."
          />
        )}

        {showRegenForm ? (
          <form
            onSubmit={(e) => void handleRegenerateCodes(e)}
            className="p-3.5 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] space-y-3"
          >
            <p className="text-[12px] text-[var(--text-secondary)]">
              Ao confirmar, todos os códigos anteriores ainda não utilizados serão cancelados e substituídos por 6 novos códigos.
            </p>
            <div>
              <label
                htmlFor="regen-cur-pass"
                className="block text-[12px] font-medium text-[var(--text-primary)] mb-1"
              >
                Confirme sua senha atual
              </label>
              <input
                id="regen-cur-pass"
                type="password"
                required
                value={regenPassword}
                onChange={(e) => setRegenPassword(e.target.value)}
                className="ledger-input max-w-sm"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={regenerating}
                iconLeft={<RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />}
              >
                Gerar 6 novos códigos agora
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setShowRegenForm(false);
                  setRegenPassword("");
                }}
              >
                Cancelar
              </Button>
            </div>
          </form>
        ) : (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            iconLeft={<RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />}
            onClick={() => setShowRegenForm(true)}
          >
            Gerar 6 novos códigos de recuperação
          </Button>
        )}
      </section>
    </div>
  );
}

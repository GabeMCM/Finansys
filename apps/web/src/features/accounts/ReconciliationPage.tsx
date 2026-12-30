import { type FormEvent, useCallback, useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, Lock, Scale } from "lucide-react";
import type {
  AccountStatementDto,
  BankReconciliationDto,
  FinancialAccountDto,
  ReconciliationImpactMode,
  ReconciliationPreviewResponse,
} from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { useRouter } from "@/app/router.tsx";
import { ledgerApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  formatCivilDateBR,
  formatDateTimeBR,
  formatMinor,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import { ToneBadge } from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { HelpTip, LabelWithHelp } from "@/shared/ui/HelpTip.tsx";

function impactModeLabel(mode: ReconciliationImpactMode): string {
  switch (mode) {
    case "NO_ADJUSTMENT":
      return "Sem divergência";
    case "OPERATIONAL":
      return "Entra no mês (DRE)";
    case "PATRIMONIAL_NEUTRAL":
      return "Apenas acerto de saldo";
  }
}

export function ReconciliationPage({ accountId }: { accountId: string }) {
  const { hasPermission } = useAuth();
  const {
    activeContext,
    refreshWorkspace,
    notifyDataChanged,
  } = useFinanceWorkspace();
  const { pushToast } = useToast();
  const { navigate } = useRouter();

  const [account, setAccount] = useState<FinancialAccountDto | null>(null);
  const [referenceDate, setReferenceDate] = useState(
    todayCivilDate(activeContext?.timezone),
  );
  const [statementPreview, setStatementPreview] = useState<
    AccountStatementDto | null
  >(null);
  const [reportedBalanceMinor, setReportedBalanceMinor] = useState<
    number | null
  >(null);
  const [preview, setPreview] = useState<ReconciliationPreviewResponse | null>(
    null,
  );
  const [impactMode, setImpactMode] = useState<ReconciliationImpactMode>(
    "OPERATIONAL",
  );
  const [justification, setJustification] = useState("");
  const [closedOverrideReason, setClosedOverrideReason] = useState("");
  const [needsClosedOverride, setNeedsClosedOverride] = useState(false);
  const [history, setHistory] = useState<BankReconciliationDto[]>([]);

  const [loadingPage, setLoadingPage] = useState(true);
  const [calculatingPreview, setCalculatingPreview] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAccountAndHistory = useCallback(async () => {
    setLoadingPage(true);
    setErrorMsg(null);
    try {
      const [accRes, stmtRes, histRes] = await Promise.all([
        ledgerApi.getAccount(accountId),
        ledgerApi.getAccountStatement(accountId, {
          to: referenceDate,
          page: 1,
          pageSize: 6,
        }),
        ledgerApi.listReconciliations(accountId, { page: 1, pageSize: 20 }),
      ]);
      setAccount(accRes.data);
      setStatementPreview(stmtRes.data);
      setHistory(histRes.data);
      if (reportedBalanceMinor === null) {
        setReportedBalanceMinor(stmtRes.data.closingBalanceMinor);
      }
    } catch (err) {
      setErrorMsg(humanizeUnknownError(err).message);
    } finally {
      setLoadingPage(false);
    }
  }, [accountId, referenceDate]);

  useEffect(() => {
    void loadAccountAndHistory();
  }, [loadAccountAndHistory]);

  const canReconcile = account
    ? hasPermission(account.contextId, "account:reconcile")
    : false;

  // Atualiza preview automaticamente quando data ou saldo informado mudam
  useEffect(() => {
    if (!account || reportedBalanceMinor === null || !canReconcile) {
      setPreview(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setCalculatingPreview(true);
      try {
        const { data } = await ledgerApi.previewReconciliation(accountId, {
          referenceDate,
          reportedBalanceMinor,
        });
        if (!cancelled) {
          setPreview(data);
        }
      } catch {
        if (!cancelled) setPreview(null);
      } finally {
        if (!cancelled) setCalculatingPreview(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [account, accountId, referenceDate, reportedBalanceMinor, canReconcile]);

  async function handleConfirm(e: FormEvent) {
    e.preventDefault();
    if (!account || reportedBalanceMinor === null) return;
    setErrorMsg(null);

    const requiresAdjustment = preview
      ? preview.requiresAdjustment
      : reportedBalanceMinor !== (statementPreview?.closingBalanceMinor ?? 0);

    if (justification.trim().length < 3) {
      setErrorMsg(
        "Informe uma justificativa clara com pelo menos 3 caracteres para a trilha de auditoria.",
      );
      return;
    }

    setConfirming(true);
    try {
      const { data } = await ledgerApi.confirmReconciliation(account.id, {
        referenceDate,
        reportedBalanceMinor,
        impactMode: requiresAdjustment ? impactMode : "NO_ADJUSTMENT",
        justification: justification.trim(),
        closedCycleOverrideReason: closedOverrideReason.trim() || undefined,
      });
      pushToast({
        tone: "success",
        title: "Conferência de saldo confirmada",
        message: data.reconciliation.divergenceMinor === 0
          ? "Conferência registrada sem diferença de saldo."
          : `Saldo ajustado com registro auditável para ${formatMinor(
            data.newAccountBalanceMinor,
            account.currencyCode,
          )}.`,
      });
      setJustification("");
      setClosedOverrideReason("");
      setNeedsClosedOverride(false);
      await Promise.all([refreshWorkspace(), loadAccountAndHistory()]);
      notifyDataChanged();
    } catch (err) {
      const msg = humanizeUnknownError(err).message;
      if (msg.toLowerCase().includes("intervenção excepcional")) {
        setNeedsClosedOverride(true);
      }
      setErrorMsg(msg);
    } finally {
      setConfirming(false);
    }
  }

  if (loadingPage && !account) {
    return (
      <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-6 animate-pulse space-y-4">
        <div className="h-5 w-64 bg-[var(--bg-surface-subtle)] rounded" />
        <div className="h-40 bg-[var(--bg-surface-subtle)] rounded" />
      </div>
    );
  }

  if (!account) {
    return (
      <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)]">
        <EmptyState
          icon={<Scale className="w-5 h-5" aria-hidden="true" />}
          title="Conta indisponível para conciliação"
          description={
            errorMsg ??
              "A conta solicitada não está acessível neste contexto."
          }
          action={
            <Button variant="secondary" onClick={() => navigate("/accounts")}>
              Voltar para Contas
            </Button>
          }
        />
      </div>
    );
  }

  const calculatedMinor = preview?.calculatedBalanceMinor ??
    statementPreview?.closingBalanceMinor ??
    account.derivedCurrentBalanceMinor;
  const divergenceMinor = preview?.divergenceMinor ??
    ((reportedBalanceMinor ?? calculatedMinor) - calculatedMinor);
  const hasDivergence = divergenceMinor !== 0;

  return (
    <div className="space-y-4">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={() => navigate("/accounts")}
            className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent-link)] hover:underline cursor-pointer mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Voltar para Contas &amp; Bancos
          </button>
          <h1 className="text-[20px] leading-7 font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Conferir saldo com o banco · {account.name}
          </h1>
          <p className="text-[13px] text-[var(--text-secondary)]">
            Compare o saldo calculado pelo sistema com o extrato real do banco e
            registre acertos auditáveis.
          </p>
        </div>
      </div>

      {/* Layout Split-Check + Barra de Confirmação Aderente */}
      <div className="space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        {/* Coluna 1: Realidade Calculada pelo Sistema */}
        <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
              1. Saldo calculado pelo sistema
            </h2>
            <span className="font-mono-ledger text-[11px] px-2 py-0.5 rounded bg-[var(--bg-surface-subtle)] text-[var(--text-secondary)]">
              {account.currencyCode}
            </span>
          </div>

          <div>
            <LabelWithHelp
              htmlFor="rec-ref-date"
              label="Data do extrato bancário"
              topicId="reconciliation.referenceDate"
              labelClassName="block text-[12px] font-medium text-[var(--text-secondary)]"
            />
            <input
              id="rec-ref-date"
              type="date"
              value={referenceDate}
              onChange={(e) =>
                setReferenceDate(e.target.value || todayCivilDate())}
              className="ledger-input font-mono-ledger text-[13px] max-w-[200px]"
            />
          </div>

          <div className="p-4 rounded-[var(--radius-md)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] space-y-2">
            <div className="flex items-center justify-between text-[12px] text-[var(--text-secondary)]">
              <span>
                Saldo inicial ({formatCivilDateBR(account.initialBalanceDate)})
              </span>
              <span className="tabular-nums">
                {formatMinor(account.initialBalanceMinor, account.currencyCode)}
              </span>
            </div>
            <div className="h-px bg-[var(--border-strong)]" />
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                Saldo calculado até {formatCivilDateBR(referenceDate)}
              </span>
              <span className="text-[18px] font-semibold tabular-nums text-[var(--text-primary)]">
                {formatMinor(calculatedMinor, account.currencyCode)}
              </span>
            </div>
          </div>

          <div>
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)] mb-2">
              Últimos movimentos considerados
            </h3>
            {!statementPreview || statementPreview.movements.length === 0 ? (
              <p className="text-[12px] text-[var(--text-muted)]">
                Sem movimentações confirmadas até esta data.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] rounded-[var(--radius-sm)]">
                {statementPreview.movements.slice(0, 5).map((m) => (
                  <li
                    key={m.id}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-[12px]"
                  >
                    <div className="min-w-0">
                      <div className="text-[var(--text-primary)] truncate">
                        {m.description}
                      </div>
                      <div className="text-[11px] font-mono-ledger text-[var(--text-muted)]">
                        {formatCivilDateBR(m.movementDate)}
                      </div>
                    </div>
                    <span
                      className={`font-semibold tabular-nums shrink-0 ${
                        m.direction === "IN"
                          ? "text-[var(--semantic-income)]"
                          : "text-[var(--semantic-expense)]"
                      }`}
                    >
                      {m.direction === "IN" ? "+" : "−"}
                      {formatMinor(m.amountMinor, m.currencyCode)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Coluna 2: Conferência Bancária e Ajuste Auditável */}
        <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-5 space-y-4">
          <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
            2. Conferência com o extrato bancário
          </h2>

          {!canReconcile ? (
            <div className="p-4 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] flex items-start gap-2.5 text-[13px] text-[var(--text-secondary)]">
              <Lock className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                Você possui acesso somente de consulta para esta conta. A
                execução de conciliações e ajustes é permitida apenas ao
                proprietário ou usuários autorizados.
              </span>
            </div>
          ) : (
            <form
              id="reconciliation-form"
              onSubmit={(e) => void handleConfirm(e)}
              className="space-y-4"
            >
              <CurrencyInput
                id="rec-reported"
                label="Saldo real constatado no extrato bancário"
                required
                size="lg"
                allowZero
                allowNegative
                currencyCode={account.currencyCode}
                valueMinor={reportedBalanceMinor}
                onChangeMinor={setReportedBalanceMinor}
              />

              {/* Resultado da Divergência */}
              {reportedBalanceMinor !== null && (
                <div
                  className={`p-3.5 rounded-[var(--radius-sm)] border ${
                    hasDivergence
                      ? "bg-[var(--semantic-warning-bg)] border-[var(--semantic-warning-border)] text-[var(--semantic-warning)]"
                      : "bg-[var(--semantic-income-bg)] border-[var(--semantic-income-border)] text-[var(--semantic-income)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-semibold uppercase tracking-[0.04em]">
                      {calculatingPreview
                        ? "Calculando diferença..."
                        : hasDivergence
                        ? "Divergência identificada"
                        : "Saldo 100% conciliado"}
                    </span>
                    <span className="text-[16px] font-semibold tabular-nums">
                      {hasDivergence
                        ? formatMinor(divergenceMinor, account.currencyCode, {
                          signed: true,
                        })
                        : formatMinor(0, account.currencyCode)}
                    </span>
                  </div>
                  {!hasDivergence && (
                    <p className="mt-1 text-[12px] flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      O saldo calculado confere exatamente com o extrato
                      bancário.
                    </p>
                  )}
                </div>
              )}

              {/* Escolha PD-04: Operacional (DRE) vs Patrimonial Neutro */}
              {hasDivergence && (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--text-primary)]">
                    <span>
                      Natureza do ajuste contábil{" "}
                      <span className="text-[var(--semantic-expense)]">*</span>
                    </span>
                    <HelpTip topicId="reconciliation.impactMode" />
                  </div>

                  <label
                    className={`block p-3 rounded-[var(--radius-sm)] border cursor-pointer transition-colors ${
                      impactMode === "OPERATIONAL"
                        ? "border-[var(--accent-primary)] bg-[var(--accent-primary-subtle)]/40"
                        : "border-[var(--border-hairline)] hover:bg-[var(--bg-surface-subtle)]"
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <input
                        type="radio"
                        name="impactMode"
                        checked={impactMode === "OPERATIONAL"}
                        onChange={() => setImpactMode("OPERATIONAL")}
                        className="mt-0.5 accent-[var(--accent-primary)]"
                      />
                      <div className="text-[12px]">
                        <div className="font-semibold text-[var(--text-primary)]">
                          Contar como receita ou despesa do mês (ex.: tarifa ou rendimento)
                        </div>
                        <p className="text-[var(--text-secondary)] mt-0.5">
                          Lança a diferença na categoria &ldquo;Ajuste de
                          Conferência&rdquo; compondo o resultado (DRE) do mês.
                        </p>
                      </div>
                    </div>
                  </label>

                  <label
                    className={`block p-3 rounded-[var(--radius-sm)] border cursor-pointer transition-colors ${
                      impactMode === "PATRIMONIAL_NEUTRAL"
                        ? "border-[var(--accent-primary)] bg-[var(--accent-primary-subtle)]/40"
                        : "border-[var(--border-hairline)] hover:bg-[var(--bg-surface-subtle)]"
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <input
                        type="radio"
                        name="impactMode"
                        checked={impactMode === "PATRIMONIAL_NEUTRAL"}
                        onChange={() => setImpactMode("PATRIMONIAL_NEUTRAL")}
                        className="mt-0.5 accent-[var(--accent-primary)]"
                      />
                      <div className="text-[12px]">
                        <div className="font-semibold text-[var(--text-primary)]">
                          Apenas acertar o saldo antigo (sem alterar resultado do mês)
                        </div>
                        <p className="text-[var(--text-secondary)] mt-0.5">
                          Corrige o saldo do banco sem distorcer receitas e
                          despesas do mês.
                        </p>
                      </div>
                    </div>
                  </label>
                </div>
              )}

              <div>
                <LabelWithHelp
                  htmlFor="rec-justification"
                  label="Justificativa para auditoria"
                  required
                  topicId="reconciliation.justification"
                />
                <textarea
                  id="rec-justification"
                  rows={2}
                  required
                  value={justification}
                  onChange={(e) => setJustification(e.target.value)}
                  placeholder={
                    hasDivergence
                      ? "Ex.: Tarifas bancárias não lançadas anteriormente"
                      : "Ex.: Conferência mensal de extrato sem pendências"
                  }
                  className="ledger-input min-h-[68px]"
                />
              </div>

              {reportedBalanceMinor !== null && (
                <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] text-[12px] text-[var(--text-secondary)] flex items-center justify-between">
                  <span>Prévia auditável:</span>
                  <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                    {formatMinor(calculatedMinor, account.currencyCode)} →{" "}
                    {formatMinor(reportedBalanceMinor, account.currencyCode)}
                  </span>
                </div>
              )}

              {needsClosedOverride && (
                <div className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] space-y-1.5">
                  <LabelWithHelp
                    htmlFor="rec-closed-override"
                    label="Justificativa da intervenção excepcional em ciclo fechado *"
                    topicId="entry.closedCycleOverrideReason"
                    className="flex items-center gap-1.5"
                    labelClassName="block text-[12px] font-semibold text-[var(--semantic-warning)]"
                  />
                  <textarea
                    id="rec-closed-override"
                    rows={2}
                    value={closedOverrideReason}
                    onChange={(e) => setClosedOverrideReason(e.target.value)}
                    placeholder="Explique o motivo da conciliação retroativa neste ciclo fechado"
                    className="ledger-input min-h-[60px] text-[13px]"
                  />
                </div>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] text-[13px] text-[var(--semantic-expense)]"
                >
                  {errorMsg}
                </div>
              )}
            </form>
          )}
        </section>
      </div>

        {canReconcile && (
          <div
            data-sticky-action-bar="true"
            data-no-print="true"
            className="sticky bottom-14 lg:bottom-0 z-[20] bg-[var(--bg-surface)] border border-[var(--border-hairline)] border-t border-t-[var(--border-strong)] rounded-[var(--radius-md)] shadow-[var(--shadow-sticky-bar)] px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3"
          >
            {reportedBalanceMinor === null ? (
              <span className="text-[12px] text-[var(--text-muted)]">
                Informe o saldo do extrato bancário para liberar a confirmação
              </span>
            ) : (
              <div className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--text-secondary)]">
                <span>Prévia:</span>
                <strong className="tabular-nums text-[var(--text-primary)]">
                  {formatMinor(calculatedMinor, account.currencyCode)} →{" "}
                  {formatMinor(reportedBalanceMinor, account.currencyCode)}
                </strong>
                {hasDivergence ? (
                  <ToneBadge tone="warning">
                    Ajuste{" "}
                    {formatMinor(divergenceMinor, account.currencyCode, {
                      signed: true,
                    })}
                  </ToneBadge>
                ) : (
                  <ToneBadge tone="income">Sem divergência</ToneBadge>
                )}
              </div>
            )}

            <Button
              type="submit"
              form="reconciliation-form"
              variant="primary"
              size="md"
              loading={confirming}
              disabled={reportedBalanceMinor === null}
              className="ml-auto max-sm:whitespace-normal max-sm:text-center max-sm:h-auto max-sm:min-h-9 max-sm:py-1.5 max-w-full"
            >
              {hasDivergence
                ? "Confirmar conferência e gerar ajuste"
                : "Registrar conferência de saldo"}
            </Button>
          </div>
        )}
      </div>

      {/* Histórico de Conferências */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border-hairline)]">
          <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
            Histórico de conferências desta conta
          </h2>
        </div>

        {history.length === 0 ? (
          <EmptyState
            icon={<Scale className="w-5 h-5" aria-hidden="true" />}
            title="Nenhuma conferência registrada anteriormente"
            description="Ao confirmar sua primeira conferência acima, o histórico completo ficará preservado aqui."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-hairline)]">
                  <th className="py-2 px-4 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                    Data ref.
                  </th>
                  <th className="py-2 px-3 text-right text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                    Calculado
                  </th>
                  <th className="py-2 px-3 text-right text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                    Informado
                  </th>
                  <th className="py-2 px-3 text-right text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                    Divergência
                  </th>
                  <th className="py-2 px-3 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                    Tratamento
                  </th>
                  <th className="py-2 px-4 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                    Justificativa &amp; Registro
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)] text-[13px]">
                {history.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5 px-4 font-mono-ledger text-[12px] text-[var(--text-secondary)]">
                      {formatCivilDateBR(item.referenceDate)}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-[var(--text-secondary)]">
                      {formatMinor(
                        item.calculatedBalanceMinor,
                        account.currencyCode,
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold tabular-nums text-[var(--text-primary)]">
                      {formatMinor(
                        item.reportedBalanceMinor,
                        account.currencyCode,
                      )}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-semibold tabular-nums ${
                        item.divergenceMinor === 0
                          ? "text-[var(--semantic-income)]"
                          : "text-[var(--semantic-warning)]"
                      }`}
                    >
                      {formatMinor(item.divergenceMinor, account.currencyCode, {
                        signed: true,
                      })}
                    </td>
                    <td className="py-2.5 px-3">
                      <ToneBadge
                        tone={
                          item.impactMode === "NO_ADJUSTMENT"
                            ? "income"
                            : item.impactMode === "PATRIMONIAL_NEUTRAL"
                            ? "flow"
                            : "warning"
                        }
                      >
                        {impactModeLabel(item.impactMode)}
                      </ToneBadge>
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="text-[var(--text-primary)]">
                        {item.justification}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Confirmada em {formatDateTimeBR(item.createdAt)}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

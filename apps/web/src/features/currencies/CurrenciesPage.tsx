import { type FormEvent, useCallback, useEffect, useState } from "react";
import { AlertTriangle, Coins, Plus, RefreshCw } from "lucide-react";
import { CivilDate, CurrencyRegistry } from "@finance/money";
import type { ExchangeRateDto } from "@finance/contracts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useToast } from "@/app/providers/ToastProvider.tsx";
import { currencyApi } from "@/shared/api/services.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import {
  formatCivilDateBR,
  formatRateBR,
  getCurrencyNamePT,
  normalizeRateInput,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import { ToneBadge } from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { Modal } from "@/shared/ui/Modal.tsx";
import { FXConverterPanel } from "@/features/fx/FXConverterWidget.tsx";

const FALLBACK_CURRENCIES = CurrencyRegistry.list(true);

function formatSourcePT(rate: ExchangeRateDto): string {
  if (rate.isCustom) return "Personalizada (Organização)";
  switch (rate.source) {
    case "BCB_PTAX":
      return "PTAX · Banco Central";
    case "FRANKFURTER":
      return "Frankfurter · BCE";
    case "MANUAL":
      return "Cotação Manual";
  }
}

export function CurrenciesPage() {
  const { activeOrganization, hasOrgPermission } = useAuth();
  const { currencies } = useFinanceWorkspace();
  const { pushToast } = useToast();

  const availableCurrencies = currencies.length > 0
    ? currencies
    : FALLBACK_CURRENCIES;

  const [basePair, setBasePair] = useState("USD");
  const [quotePair, setQuotePair] = useState(
    activeOrganization?.baseCurrencyCode === "USD" ? "EUR" : "BRL",
  );
  const [history, setHistory] = useState<ExchangeRateDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [customBase, setCustomBase] = useState("USD");
  const [customQuote, setCustomQuote] = useState("BRL");
  const orgTimezone = activeOrganization?.defaultTimezone;
  const [customDate, setCustomDate] = useState(() =>
    todayCivilDate(orgTimezone),
  );
  const [customRate, setCustomRate] = useState("");
  const [savingCustom, setSavingCustom] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);

  const canManageRates = hasOrgPermission("currency:manage_rates");
  const isOwner = activeOrganization?.role === "OWNER";

  const loadHistory = useCallback(async () => {
    if (basePair === quotePair) {
      setHistory([]);
      return;
    }
    setLoading(true);
    try {
      const today = CivilDate.parse(todayCivilDate(orgTimezone));
      const dates = Array.from({ length: 7 }, (_, i) =>
        today.addDays(-i).toString()
      );
      const responses = await Promise.all(
        dates.map((date) =>
          currencyApi
            .getExchangeRate({ base: basePair, quote: quotePair, date })
            .then((res) => res.data)
            .catch(() => null)
        ),
      );
      setHistory(
        responses.filter((item): item is ExchangeRateDto => item !== null),
      );
    } finally {
      setLoading(false);
    }
  }, [basePair, quotePair]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  async function handleSyncRates() {
    setSyncing(true);
    try {
      await currencyApi.syncRates();
      pushToast({
        tone: "success",
        message: "Cotações diárias atualizadas com sucesso.",
      });
      await loadHistory();
    } catch (err) {
      pushToast({
        tone: "error",
        message: humanizeUnknownError(err).message,
      });
    } finally {
      setSyncing(false);
    }
  }

  async function handleSaveCustomRate(e: FormEvent) {
    e.preventDefault();
    setCustomError(null);

    if (customBase === customQuote) {
      setCustomError("Selecione moedas diferentes para origem e destino.");
      return;
    }
    const normalized = normalizeRateInput(customRate);
    if (!normalized) {
      setCustomError(
        "Informe uma cotação positiva válida com até 8 casas decimais.",
      );
      return;
    }

    setSavingCustom(true);
    try {
      await currencyApi.createCustomRate({
        baseCurrencyCode: customBase,
        quoteCurrencyCode: customQuote,
        rateDate: customDate,
        rate: normalized,
      });
      pushToast({
        tone: "success",
        message: "Cotação personalizada salva para a organização.",
      });
      setCustomModalOpen(false);
      setBasePair(customBase);
      setQuotePair(customQuote);
      await loadHistory();
    } catch (err) {
      setCustomError(humanizeUnknownError(err).message);
    } finally {
      setSavingCustom(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[20px] leading-7 font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Moedas, Cotações &amp; Conversor Interno
          </h1>
          <p className="text-[13px] text-[var(--text-secondary)]">
            Moeda base da organização:{" "}
            <strong className="font-mono-ledger text-[var(--text-primary)]">
              {activeOrganization?.baseCurrencyCode}
            </strong>{" "}
            ·{" "}
            {activeOrganization
              ? getCurrencyNamePT(activeOrganization.baseCurrencyCode)
              : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isOwner && (
            <Button
              variant="secondary"
              size="sm"
              loading={syncing}
              iconLeft={<RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />}
              onClick={() => void handleSyncRates()}
            >
              Sincronizar Cotações
            </Button>
          )}
          {canManageRates && (
            <Button
              variant="primary"
              size="sm"
              iconLeft={<Plus className="w-4 h-4" aria-hidden="true" />}
              onClick={() => {
                setCustomBase(basePair);
                setCustomQuote(quotePair);
                setCustomDate(todayCivilDate(orgTimezone));
                setCustomRate("");
                setCustomError(null);
                setCustomModalOpen(true);
              }}
            >
              Cotação Personalizada
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[400px_1fr] gap-4 items-start">
        {/* Conversor Interno Embutido */}
        <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] p-4">
          <h2 className="text-[14px] font-semibold text-[var(--text-primary)] mb-3">
            Simulador e Conversor Rápido
          </h2>
          <FXConverterPanel embedded />
        </section>

        {/* Histórico de Cotações Diárias */}
        <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
              Histórico de cotações diárias
            </h2>

            <div className="flex items-center gap-2">
              <select
                aria-label="Moeda base da consulta"
                value={basePair}
                onChange={(e) => setBasePair(e.target.value)}
                className="ledger-input h-8 font-mono-ledger text-[12px] w-24"
              >
                {availableCurrencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code}
                  </option>
                ))}
              </select>
              <span className="text-[12px] text-[var(--text-muted)]">/</span>
              <select
                aria-label="Moeda cotada da consulta"
                value={quotePair}
                onChange={(e) => setQuotePair(e.target.value)}
                className="ledger-input h-8 font-mono-ledger text-[12px] w-24"
              >
                {availableCurrencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loading ? (
            <div className="p-6 text-center text-[13px] text-[var(--text-muted)]">
              Consultando histórico de cotações...
            </div>
          ) : history.length === 0 ? (
            <EmptyState
              icon={<Coins className="w-5 h-5" aria-hidden="true" />}
              title="Nenhuma cotação registrada para este par"
              description="Sincronize as taxas oficiais ou cadastre uma cotação personalizada para este par de moedas."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="bg-[var(--bg-surface-subtle)] border-b border-[var(--border-hairline)]">
                    <th className="py-2 px-4 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                      Data civil
                    </th>
                    <th className="py-2 px-3 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                      Par
                    </th>
                    <th className="py-2 px-3 text-right text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                      Taxa (1 Base)
                    </th>
                    <th className="py-2 px-4 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                      Origem &amp; Observação
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)] text-[13px]">
                  {history.map((item, idx) => (
                    <tr
                      key={`${item.rateDate}-${item.source}-${idx}`}
                      className="hover:bg-[var(--bg-surface-subtle)]/50"
                    >
                      <td className="py-2.5 px-4 font-mono-ledger text-[12px] text-[var(--text-secondary)]">
                        {formatCivilDateBR(item.rateDate)}
                      </td>
                      <td className="py-2.5 px-3 font-mono-ledger text-[12px] font-medium text-[var(--text-primary)]">
                        {item.baseCurrencyCode}/{item.quoteCurrencyCode}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-ledger font-semibold text-[var(--text-primary)]">
                        {formatRateBR(item.rate, 4)}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <ToneBadge tone={item.isCustom ? "accent" : "neutral"}>
                            {formatSourcePT(item)}
                          </ToneBadge>
                          {item.isFallbackHoliday && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-[var(--semantic-warning)]">
                              <AlertTriangle
                                className="w-3 h-3"
                                aria-hidden="true"
                              />
                              Último pregão (
                              {formatCivilDateBR(item.effectiveFromDate)})
                            </span>
                          )}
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

      <Modal
        open={customModalOpen}
        onClose={() => setCustomModalOpen(false)}
        title="Registrar cotação personalizada"
        subtitle="Válida apenas para sua organização. Cotações vinculadas a lançamentos liquidados permanecem imutáveis."
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setCustomModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              variant="primary"
              loading={savingCustom}
              onClick={(e) => void handleSaveCustomRate(e)}
            >
              Salvar cotação
            </Button>
          </>
        }
      >
        <form onSubmit={(e) => void handleSaveCustomRate(e)} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="cust-base"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Moeda base
              </label>
              <select
                id="cust-base"
                value={customBase}
                onChange={(e) => setCustomBase(e.target.value)}
                className="ledger-input font-mono-ledger"
              >
                {availableCurrencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="cust-quote"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Moeda destino
              </label>
              <select
                id="cust-quote"
                value={customQuote}
                onChange={(e) => setCustomQuote(e.target.value)}
                className="ledger-input font-mono-ledger"
              >
                {availableCurrencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="cust-date"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Data civil
              </label>
              <input
                id="cust-date"
                type="date"
                required
                value={customDate}
                onChange={(e) => setCustomDate(e.target.value)}
                className="ledger-input font-mono-ledger"
              />
            </div>

            <div>
              <label
                htmlFor="cust-rate"
                className="block text-[13px] font-medium text-[var(--text-primary)] mb-1"
              >
                Taxa (1 {customBase} em {customQuote})
              </label>
              <input
                id="cust-rate"
                type="text"
                inputMode="decimal"
                required
                value={customRate}
                onChange={(e) => setCustomRate(e.target.value)}
                placeholder="Ex.: 5,50"
                className="ledger-input font-mono-ledger text-right"
              />
            </div>
          </div>

          {customError && (
            <div
              role="alert"
              className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] text-[13px] text-[var(--semantic-expense)]"
            >
              {customError}
            </div>
          )}
        </form>
      </Modal>
    </div>
  );
}

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  RefreshCw,
} from "lucide-react";
import { CurrencyRegistry } from "@finance/money";
import type { ExchangeRateDto } from "@finance/contracts";
import { currencyApi } from "@/shared/api/services.ts";
import { useAuth } from "@/app/providers/AuthProvider.tsx";
import { useFinanceWorkspace } from "@/app/providers/FinanceWorkspaceProvider.tsx";
import { useRouter } from "@/app/router.tsx";
import {
  convertMinorWithPairRate,
  formatCivilDateBR,
  formatMinor,
  formatRateBR,
  normalizeRateInput,
  todayCivilDate,
} from "@/shared/money/moneyFormatters.ts";
import { humanizeUnknownError } from "@/shared/errors/humanizeError.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { CurrencyInput } from "@/shared/ui/CurrencyInput.tsx";
import { Drawer } from "@/shared/ui/Drawer.tsx";

const FALLBACK_CURRENCIES = CurrencyRegistry.list(true);

function sourceLabel(source: ExchangeRateDto["source"]): string {
  switch (source) {
    case "BCB_PTAX":
      return "PTAX · Banco Central";
    case "FRANKFURTER":
      return "Frankfurter · BCE";
    case "MANUAL":
      return "Cotação personalizada";
  }
}

export interface FXConverterPanelProps {
  initialAmountMinor?: number;
  initialFromCurrency?: string;
  initialToCurrency?: string;
  initialDate?: string;
  onCloseDrawer?: () => void;
  embedded?: boolean;
}

export function FXConverterPanel({
  initialAmountMinor,
  initialFromCurrency,
  initialToCurrency,
  initialDate,
  onCloseDrawer,
  embedded = false,
}: FXConverterPanelProps) {
  const { activeOrganization } = useAuth();
  const {
    currencies,
    activeContext,
    openQuickEntry,
  } = useFinanceWorkspace();
  const { navigate } = useRouter();
  const fxTimezone = activeContext?.timezone ?? activeOrganization?.defaultTimezone;

  const availableCurrencies = currencies.length > 0
    ? currencies
    : FALLBACK_CURRENCIES;

  const [fromCurrency, setFromCurrency] = useState<string>(
    initialFromCurrency ?? activeContext?.defaultCurrencyCode ?? "BRL",
  );
  const [toCurrency, setToCurrency] = useState<string>(
    initialToCurrency ?? (fromCurrency === "USD" ? "BRL" : "USD"),
  );
  const [amountMinor, setAmountMinor] = useState<number | null>(
    initialAmountMinor ?? 100_000,
  );
  const [rateDate, setRateDate] = useState<string>(
    initialDate ?? todayCivilDate(fxTimezone),
  );
  const [rateData, setRateData] = useState<ExchangeRateDto | null>(null);
  const [useCustomRate, setUseCustomRate] = useState(false);
  const [customRateText, setCustomRateText] = useState("");
  const [loadingRate, setLoadingRate] = useState(false);
  const [rateError, setRateError] = useState<string | null>(null);
  const [swapRotated, setSwapRotated] = useState(false);

  const loadRate = useCallback(async () => {
    if (fromCurrency === toCurrency) {
      setRateData({
        id: null,
        baseCurrencyCode: fromCurrency,
        quoteCurrencyCode: toCurrency,
        rateDate,
        rate: "1.00000000",
        source: "MANUAL",
        isFallbackHoliday: false,
        effectiveFromDate: rateDate,
        isCustom: false,
      });
      setRateError(null);
      return;
    }

    setLoadingRate(true);
    setRateError(null);
    try {
      const { data } = await currencyApi.getExchangeRate({
        base: fromCurrency,
        quote: toCurrency,
        date: rateDate,
      });
      if (data && typeof data.rate === "string") {
        setRateData(data);
        if (!useCustomRate) {
          setCustomRateText(data.rate);
        }
      } else {
        setRateData(null);
      }
    } catch (err) {
      setRateData(null);
      setRateError(humanizeUnknownError(err).message);
    } finally {
      setLoadingRate(false);
    }
  }, [fromCurrency, toCurrency, rateDate, useCustomRate]);

  useEffect(() => {
    void loadRate();
  }, [loadRate]);

  function handleSwap() {
    setSwapRotated((r) => !r);
    setFromCurrency(toCurrency);
    setToCurrency(fromCurrency);
  }

  const normalizedCustomRate = useCustomRate
    ? normalizeRateInput(customRateText)
    : null;

  const activeRateStr = useCustomRate
    ? normalizedCustomRate
    : rateData?.rate ?? null;

  let convertedMinor: number | null = null;
  if (amountMinor !== null && amountMinor > 0) {
    if (fromCurrency === toCurrency) {
      convertedMinor = amountMinor;
    } else if (activeRateStr) {
      try {
        convertedMinor = useCustomRate
          ? convertMinorWithPairRate(
            amountMinor,
            fromCurrency,
            toCurrency,
            fromCurrency,
            toCurrency,
            activeRateStr,
          )
          : convertMinorWithPairRate(
            amountMinor,
            fromCurrency,
            toCurrency,
            rateData?.baseCurrencyCode ?? fromCurrency,
            rateData?.quoteCurrencyCode ?? toCurrency,
            activeRateStr,
          );
      } catch {
        convertedMinor = null;
      }
    }
  }

  function handleBridge(tab: "TRANSFER" | "EXPENSE") {
    if (amountMinor === null) return;
    openQuickEntry({
      tab,
      amountMinor,
      currencyCode: fromCurrency,
      targetAmountMinor: convertedMinor ?? undefined,
      targetCurrencyCode: toCurrency,
      exchangeRate: activeRateStr ?? undefined,
      isCustomRate: useCustomRate,
    });
    onCloseDrawer?.();
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3">
        <div className="grid grid-cols-[110px_1fr] gap-2.5 items-end">
          <div>
            <label
              htmlFor="fx-from-currency"
              className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
            >
              De
            </label>
            <select
              id="fx-from-currency"
              value={fromCurrency}
              onChange={(e) => setFromCurrency(e.target.value)}
              className="ledger-input font-mono-ledger text-[13px]"
            >
              {availableCurrencies.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} ({c.symbol})
                </option>
              ))}
            </select>
          </div>
          <CurrencyInput
            id="fx-source-amount"
            label="Valor de origem"
            currencyCode={fromCurrency}
            valueMinor={amountMinor}
            onChangeMinor={setAmountMinor}
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="h-px flex-1 bg-[var(--border-hairline)]" />
          <button
            type="button"
            onClick={handleSwap}
            aria-label="Inverter moedas de origem e destino"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] rounded-[var(--radius-sm)] cursor-pointer"
          >
            <ArrowLeftRight
              className={`w-3.5 h-3.5 transition-transform duration-200 ${
                swapRotated ? "rotate-180" : "rotate-0"
              }`}
              aria-hidden="true"
            />
            Inverter
          </button>
          <div className="h-px flex-1 bg-[var(--border-hairline)]" />
        </div>

        <div className="grid grid-cols-[110px_1fr] gap-2.5 items-end">
          <div>
            <label
              htmlFor="fx-to-currency"
              className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1"
            >
              Para
            </label>
            <select
              id="fx-to-currency"
              value={toCurrency}
              onChange={(e) => setToCurrency(e.target.value)}
              className="ledger-input font-mono-ledger text-[13px]"
            >
              {availableCurrencies.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} ({c.symbol})
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="block text-[12px] font-medium text-[var(--text-secondary)] mb-1">
              Valor convertido
            </span>
            <div className="h-9 px-3 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] flex items-center justify-between">
              <span className="text-[11px] font-mono-ledger text-[var(--text-muted)]">
                {toCurrency}
              </span>
              <span className="text-[15px] font-semibold tabular-nums text-[var(--text-primary)]">
                {convertedMinor !== null
                  ? formatMinor(convertedMinor, toCurrency)
                  : "—"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Data da cotação + Taxa */}
      <div className="p-3 rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]/60 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <label
              htmlFor="fx-rate-date"
              className="text-[12px] font-medium text-[var(--text-secondary)]"
            >
              Data de referência:
            </label>
            <input
              id="fx-rate-date"
              type="date"
              value={rateDate}
              onChange={(e) =>
                setRateDate(e.target.value || todayCivilDate(fxTimezone))
              }
              className="h-7 px-2 text-[12px] font-mono-ledger rounded-[var(--radius-xs)] border border-[var(--border-input)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
            />
          </div>

          <button
            type="button"
            onClick={() => void loadRate()}
            aria-label="Atualizar cotação para a data selecionada"
            className="inline-flex items-center gap-1 text-[12px] text-[var(--accent-link)] hover:underline cursor-pointer"
          >
            <RefreshCw
              className={`w-3 h-3 ${loadingRate ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Atualizar
          </button>
        </div>

        {rateData && typeof rateData.rate === "string" &&
          fromCurrency !== toCurrency && (
          <div className="text-[12px] text-[var(--text-secondary)] flex flex-wrap items-center justify-between gap-1.5">
            <span>
              Taxa vigente:{" "}
              <strong className="font-mono-ledger text-[var(--text-primary)]">
                1 {rateData.baseCurrencyCode} = {formatRateBR(rateData.rate, 4)}{" "}
                {rateData.quoteCurrencyCode}
              </strong>
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">
              {sourceLabel(rateData.source)}
            </span>
          </div>
        )}

        {rateData?.isFallbackHoliday && (
          <div className="p-2 rounded-[var(--radius-xs)] bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] text-[12px] text-[var(--semantic-warning)] flex items-start gap-2">
            <AlertTriangle
              className="w-3.5 h-3.5 mt-0.5 shrink-0"
              aria-hidden="true"
            />
            <span>
              Data sem pregão bancário — utilizando a última cotação útil de{" "}
              <strong className="tabular-nums">
                {formatCivilDateBR(rateData.effectiveFromDate)}
              </strong>
              .
            </span>
          </div>
        )}

        {rateError && !useCustomRate && (
          <p className="text-[12px] text-[var(--semantic-warning)]">
            {rateError}
          </p>
        )}

        {fromCurrency !== toCurrency && (
          <div className="pt-1 border-t border-[var(--border-hairline)] space-y-2">
            <label className="inline-flex items-center gap-2 text-[12px] font-medium text-[var(--text-primary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={useCustomRate}
                onChange={(e) => {
                  setUseCustomRate(e.target.checked);
                  if (e.target.checked && rateData && !customRateText) {
                    setCustomRateText(rateData.rate);
                  }
                }}
                className="rounded border-[var(--border-input)] accent-[var(--accent-primary)]"
              />
              Informar taxa efetiva negociada (spread / IOF)
            </label>

            {useCustomRate && (
              <div>
                <label
                  htmlFor="fx-custom-rate"
                  className="block text-[11px] text-[var(--text-secondary)] mb-1"
                >
                  1 {fromCurrency} equivale a quantos {toCurrency}?
                </label>
                <input
                  id="fx-custom-rate"
                  type="text"
                  inputMode="decimal"
                  value={customRateText}
                  onChange={(e) => setCustomRateText(e.target.value)}
                  placeholder="Ex.: 5,52"
                  className="ledger-input font-mono-ledger text-right text-[13px]"
                />
                {customRateText && !normalizedCustomRate && (
                  <p className="mt-1 text-[11px] text-[var(--semantic-expense)]">
                    Informe uma taxa positiva válida com até 8 casas decimais.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Ponte direta para operações */}
      <div className="pt-1 flex flex-wrap items-center gap-2">
        <Button
          variant="primary"
          size="sm"
          disabled={amountMinor === null || convertedMinor === null}
          onClick={() => handleBridge("TRANSFER")}
          iconRight={<ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />}
        >
          Usar em Transferência
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={amountMinor === null}
          onClick={() => handleBridge("EXPENSE")}
        >
          Usar em Lançamento
        </Button>
        {!embedded && (
          <button
            type="button"
            onClick={() => {
              onCloseDrawer?.();
              navigate("/currencies");
            }}
            className="ml-auto text-[12px] font-medium text-[var(--accent-link)] hover:underline cursor-pointer"
          >
            Histórico de cotações
          </button>
        )}
      </div>
    </div>
  );
}

export function FXConverterDrawer() {
  const { fxConverterOpen, fxConverterPrefill, closeFxConverter } =
    useFinanceWorkspace();

  return (
    <Drawer
      open={fxConverterOpen}
      onClose={closeFxConverter}
      title="Conversor Interno de Moedas"
      subtitle="Cálculo exato com histórico diário PTAX / BCE e suporte a taxa efetiva"
      widthClass="sm:max-w-[420px]"
    >
      <FXConverterPanel
        initialAmountMinor={fxConverterPrefill?.amountMinor}
        initialFromCurrency={fxConverterPrefill?.fromCurrency}
        initialToCurrency={fxConverterPrefill?.toCurrency}
        initialDate={fxConverterPrefill?.date}
        onCloseDrawer={closeFxConverter}
      />
    </Drawer>
  );
}

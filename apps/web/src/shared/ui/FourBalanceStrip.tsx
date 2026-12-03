import { useState } from "react";
import { Info } from "lucide-react";
import { formatMinor } from "@/shared/money/moneyFormatters.ts";

export interface CurrencyBreakdownItem {
  currencyCode: string;
  amountMinor: number;
}

export interface FourBalanceStripProps {
  currencyCode: string;
  bankBalanceMinor: number;
  reservedMinor: number;
  committedMinor: number;
  freeBalanceMinor: number;
  activeAccountsCount: number;
  committedCount?: number;
  activeReservesCount?: number;
  liquidBankBalanceMinor?: number;
  illiquidBankBalanceMinor?: number;
  horizonLabel?: string;
  currencyBreakdowns?: CurrencyBreakdownItem[];
  loading?: boolean;
  onClickReserved?: () => void;
}

export function FourBalanceStrip({
  currencyCode,
  bankBalanceMinor,
  reservedMinor,
  committedMinor,
  freeBalanceMinor,
  activeAccountsCount,
  committedCount,
  activeReservesCount,
  liquidBankBalanceMinor,
  illiquidBankBalanceMinor,
  horizonLabel = "horizonte corrente",
  currencyBreakdowns = [],
  loading = false,
  onClickReserved,
}: FourBalanceStripProps) {
  const [showFormula, setShowFormula] = useState(false);

  if (loading) {
    return (
      <section
        aria-label="Resumo dos quatro saldos"
        className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-hairline)] min-h-[84px]"
      >
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="px-4 py-3.5 animate-pulse">
            <div className="h-3 w-28 bg-[var(--bg-surface-subtle)] rounded mb-2.5" />
            <div className="h-6 w-32 bg-[var(--bg-surface-subtle)] rounded mb-1.5" />
            <div className="h-3 w-24 bg-[var(--bg-surface-subtle)] rounded" />
          </div>
        ))}
      </section>
    );
  }

  const freeNegative = freeBalanceMinor < 0;
  const multiCurrencyItems = currencyBreakdowns.filter(
    (b) => b.currencyCode !== currencyCode,
  );

  return (
    <section
      aria-label="Composição dos quatro saldos"
      className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)]"
    >
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-hairline)]">
        {/* 1. Saldo Bancário */}
        <div className="px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
              Saldo bancário (real)
            </span>
            <span
              className="text-[11px] font-mono-ledger text-[var(--text-muted)] hidden lg:inline"
              aria-hidden="true"
            >
              −
            </span>
          </div>
          <p className="mt-1 text-[20px] leading-7 font-semibold tracking-[-0.02em] tabular-nums text-[var(--text-primary)]">
            {formatMinor(bankBalanceMinor, currencyCode)}
          </p>
          <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
            {activeAccountsCount}{" "}
            {activeAccountsCount === 1 ? "conta ativa" : "contas ativas"} ·{" "}
            <span className="font-mono-ledger">{currencyCode}</span>
            {multiCurrencyItems.length > 0 && (
              <span className="ml-1 text-[var(--text-muted)]">
                (+{multiCurrencyItems.length}{" "}
                {multiCurrencyItems.length === 1 ? "moeda" : "moedas"})
              </span>
            )}
          </p>
          {illiquidBankBalanceMinor !== undefined &&
            illiquidBankBalanceMinor > 0 &&
            liquidBankBalanceMinor !== undefined && (
              <p className="mt-0.5 text-[11px] text-[var(--text-muted)] tabular-nums">
                Liquidez imediata: {formatMinor(liquidBankBalanceMinor, currencyCode)} · Baixa liquidez:{" "}
                {formatMinor(illiquidBankBalanceMinor, currencyCode)}
              </p>
            )}
        </div>

        {/* 2. Saldo Reservado */}
        <div className="px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
              Saldo reservado
            </span>
            <span
              className="text-[11px] font-mono-ledger text-[var(--text-muted)] hidden lg:inline"
              aria-hidden="true"
            >
              −
            </span>
          </div>
          <p className="mt-1 text-[20px] leading-7 font-semibold tracking-[-0.02em] tabular-nums text-[var(--flow-neutral)]">
            {formatMinor(reservedMinor, currencyCode)}
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-[var(--text-secondary)]">
            <span>
              {activeReservesCount !== undefined
                ? activeReservesCount === 0
                  ? "Nenhuma reserva ativa"
                  : `${activeReservesCount} ${
                    activeReservesCount === 1 ? "reserva ativa" : "reservas ativas"
                  }`
                : reservedMinor === 0
                ? "Nenhuma reserva alocada"
                : "Destinação em reservas ativas"}
            </span>
            {onClickReserved && (
              <button
                type="button"
                onClick={onClickReserved}
                className="text-[11px] font-medium text-[var(--accent-link)] hover:underline cursor-pointer"
              >
                Ver reservas
              </button>
            )}
          </div>
        </div>

        {/* 3. Saldo Comprometido */}
        <div className="px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
              Saldo comprometido
            </span>
            <span
              className="text-[11px] font-mono-ledger text-[var(--text-muted)] hidden lg:inline"
              aria-hidden="true"
            >
              =
            </span>
          </div>
          <p className="mt-1 text-[20px] leading-7 font-semibold tracking-[-0.02em] tabular-nums text-[var(--text-primary)]">
            {formatMinor(committedMinor, currencyCode)}
          </p>
          <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
            {committedCount !== undefined
              ? `${committedCount} ${
                committedCount === 1
                  ? "obrigação pendente"
                  : "obrigações pendentes"
              } (${horizonLabel})`
              : `Contas em aberto (${horizonLabel})`}
          </p>
        </div>

        {/* 4. Saldo Livre */}
        <div className="px-4 py-3.5 bg-[var(--bg-surface-subtle)]/40 rounded-br-[var(--radius-md)] lg:rounded-tr-[var(--radius-md)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-primary)]">
              Saldo livre
            </span>
            <button
              type="button"
              onClick={() => setShowFormula((v) => !v)}
              aria-expanded={showFormula}
              aria-label="Explicar cálculo do saldo livre"
              className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Info className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          <p
            className={`mt-1 text-[20px] leading-7 font-semibold tracking-[-0.02em] tabular-nums ${
              freeNegative
                ? "text-[var(--semantic-expense)]"
                : "text-[var(--semantic-income)]"
            }`}
          >
            {formatMinor(freeBalanceMinor, currencyCode)}
          </p>
          <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
            {freeNegative
              ? "Comprometimentos excedem a liquidez"
              : "Disponível após reservas e contas"}
          </p>
        </div>
      </div>

      {showFormula && (
        <div className="px-4 py-2.5 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--text-secondary)]">
          <span>
            Fórmula contábil:{" "}
            <strong className="text-[var(--text-primary)]">
              Saldo Livre = Saldo Bancário − Saldo Reservado − Saldo Comprometido
            </strong>
          </span>
          {currencyBreakdowns.length > 0 && (
            <span className="tabular-nums">
              Contas por moeda original:{" "}
              {currencyBreakdowns
                .map((b) => formatMinor(b.amountMinor, b.currencyCode))
                .join(" · ")}
            </span>
          )}
        </div>
      )}
    </section>
  );
}

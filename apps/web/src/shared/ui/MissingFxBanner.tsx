import { AlertTriangle, ArrowRight } from "lucide-react";
import type {
  FinancialWarning,
  MissingExchangeRateDto,
  MissingExchangeRateScope,
} from "@finance/contracts";
import { useRouter } from "@/app/router.tsx";
import { humanizeWarningText } from "@/shared/errors/humanizeError.ts";
import { formatCivilDateBR, formatMinor } from "@/shared/money/moneyFormatters.ts";
import { Button } from "@/shared/ui/Button.tsx";

export interface MissingFxBannerProps {
  missingRates?: MissingExchangeRateDto[];
  warnings?: FinancialWarning[];
  targetCurrencyCode?: string;
}

function humanizeScope(scope: MissingExchangeRateScope): string {
  switch (scope) {
    case "ACCOUNT":
      return "Contas";
    case "RESERVE":
      return "Reservas";
    case "OBLIGATION":
      return "Obrigações";
    case "CREDIT_CARD":
      return "Cartões";
    case "DRE_LINE":
      return "DRE";
    case "CASH_FLOW":
      return "Fluxo de Caixa";
  }
}

export function MissingFxBanner({
  missingRates = [],
  warnings = [],
  targetCurrencyCode,
}: MissingFxBannerProps) {
  const { navigate } = useRouter();

  const fxWarnings = warnings.filter((w) => w.code === "FX_RATE_MISSING");
  if (missingRates.length === 0 && fxWarnings.length === 0) {
    return null;
  }

  return (
    <div
      role="status"
      data-no-print="true"
      className="bg-[var(--semantic-warning-bg)] border border-[var(--semantic-warning-border)] border-l-[3px] border-l-[var(--semantic-warning-accent)] rounded-[var(--radius-md)] px-4 py-3 text-[var(--semantic-warning)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <AlertTriangle
            className="w-4 h-4 mt-0.5 shrink-0"
            aria-hidden="true"
          />
          <div className="min-w-0 space-y-1.5">
            <div className="text-[13px] font-semibold">
              Cotações cambiais pendentes{" "}
              {targetCurrencyCode
                ? `para conversão em ${targetCurrencyCode}`
                : "para conversão completa"}
            </div>
            <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed">
              Para evitar somas falsas (1:1), os valores abaixo foram mantidos em sua moeda original e não entraram nos totais convertidos:
            </p>

            {missingRates.length > 0 ? (
              <ul className="space-y-1 text-[12px] text-[var(--text-primary)] tabular-nums">
                {missingRates.map((item, idx) => (
                  <li
                    key={`${item.fromCurrencyCode}-${item.toCurrencyCode}-${item.referenceDate}-${item.scope}-${idx}`}
                  >
                    <strong>
                      {item.fromCurrencyCode} → {item.toCurrencyCode}
                    </strong>{" "}
                    ({formatCivilDateBR(item.referenceDate)} ·{" "}
                    {humanizeScope(item.scope)}):{" "}
                    <span className="font-semibold">
                      {formatMinor(
                        item.unconvertedAmountOriginalMinor,
                        item.fromCurrencyCode,
                      )}
                    </span>
                    {item.contextName ? ` em ${item.contextName}` : ""} sem cotação cadastrada.
                  </li>
                ))}
              </ul>
            ) : (
              <ul className="space-y-1 text-[12px] text-[var(--text-primary)]">
                {fxWarnings.map((warn, idx) => (
                  <li key={`${warn.code}-${idx}`}>
                    {humanizeWarningText(warn)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          iconRight={<ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />}
          onClick={() => navigate("/currencies")}
          className="shrink-0"
        >
          Cadastrar cotação
        </Button>
      </div>
    </div>
  );
}

import { ArrowUpRight, CreditCard, FileText } from "lucide-react";
import type { DreDrillDownDto, DreDrillDownQuery } from "@finance/contracts";
import { useRouter } from "@/app/router.tsx";
import { formatCivilDateBR, formatMinor } from "@/shared/money/moneyFormatters.ts";
import { ToneBadge } from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { Drawer } from "@/shared/ui/Drawer.tsx";
import {
  formatYearMonthShortPT,
  humanizeDreClassification,
} from "./reportingHelpers.ts";

export interface DreDrillDownDrawerProps {
  open: boolean;
  title: string;
  subtitle?: string;
  loading: boolean;
  data: DreDrillDownDto | null;
  errorMessage: string | null;
  lastQuery: DreDrillDownQuery | null;
  onClose: () => void;
}

export function DreDrillDownDrawer({
  open,
  title,
  subtitle,
  loading,
  data,
  errorMessage,
  onClose,
}: DreDrillDownDrawerProps) {
  const { navigate } = useRouter();

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      widthClass="sm:max-w-[560px]"
      footer={
        <div className="flex items-center justify-between w-full gap-2">
          <Button
            variant="ghost"
            size="sm"
            iconRight={<ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />}
            onClick={() => {
              onClose();
              navigate("/ledger");
            }}
          >
            Abrir Extrato completo
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Fechar
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        {loading ? (
          <div className="py-10 text-center text-[13px] text-[var(--text-muted)]">
            Carregando composição analítica...
          </div>
        ) : errorMessage ? (
          <div
            role="alert"
            className="p-3 rounded-[var(--radius-sm)] bg-[var(--semantic-expense-bg)] border border-[var(--semantic-expense-border)] text-[13px] text-[var(--semantic-expense)]"
          >
            {errorMessage}
          </div>
        ) : !data || data.items.length === 0 ? (
          <div className="py-8 text-center text-[13px] text-[var(--text-muted)]">
            Nenhum lançamento ou item de fatura encontrado neste recorte do DRE.
          </div>
        ) : (
          <>
            <div className="bg-[var(--bg-surface-subtle)] border border-[var(--border-hairline)] rounded-[var(--radius-sm)] px-3.5 py-2.5 flex items-center justify-between gap-2 text-[13px]">
              <span className="text-[var(--text-secondary)] tabular-nums">
                {data.itemsCount}{" "}
                {data.itemsCount === 1
                  ? "registro encontrado"
                  : "registros encontrados"}
              </span>
              <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                Total: {formatMinor(data.totalAmountMinor, data.currencyCode)}
              </span>
            </div>

            <ul className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] rounded-[var(--radius-sm)] bg-[var(--bg-surface)]">
              {data.items.map((item) => {
                const isCard = item.sourceType === "CREDIT_CARD_ITEM";
                const convertedDiffersFromOriginal =
                  item.originalCurrencyCode !== item.targetCurrencyCode;

                return (
                  <li
                    key={`${item.sourceType}-${item.sourceId}`}
                    className="p-3 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] tabular-nums font-medium text-[var(--text-muted)]">
                            {formatCivilDateBR(item.competenceDate)} (
                            {formatYearMonthShortPT(item.yearMonth)})
                          </span>
                          <ToneBadge tone={isCard ? "accent" : "neutral"}>
                            {isCard ? (
                              <>
                                <CreditCard className="w-3 h-3" aria-hidden="true" />
                                Cartão
                              </>
                            ) : (
                              <>
                                <FileText className="w-3 h-3" aria-hidden="true" />
                                Extrato
                              </>
                            )}
                          </ToneBadge>
                          <ToneBadge tone="neutral">{item.statusLabel}</ToneBadge>
                        </div>

                        <p className="mt-1 text-[13px] font-medium text-[var(--text-primary)]">
                          {item.description}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className={`text-[13px] font-semibold tabular-nums ${
                            item.signedConvertedAmountMinor >= 0
                              ? "text-[var(--semantic-income)]"
                              : "text-[var(--semantic-expense)]"
                          }`}
                        >
                          {formatMinor(
                            item.signedConvertedAmountMinor,
                            item.targetCurrencyCode,
                            { signed: true },
                          )}
                        </div>
                        {convertedDiffersFromOriginal && (
                          <div className="text-[11px] tabular-nums text-[var(--text-muted)]">
                            Orig.:{" "}
                            {formatMinor(
                              item.signedOriginalAmountMinor,
                              item.originalCurrencyCode,
                              { signed: true },
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
                      <span>
                        {item.contextName} • {item.categoryName}
                        {item.subcategoryName ? ` / ${item.subcategoryName}` : ""}
                      </span>
                      <span>
                        {item.costCenterName ?? "Sem centro de custo"} •{" "}
                        {humanizeDreClassification(item.dreClassification)}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </Drawer>
  );
}

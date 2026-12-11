import { useMemo, useState } from "react";
import { BookOpen, ChevronDown, ChevronRight, Search, X } from "lucide-react";
import {
  HELP_ENTRIES_LIST,
  HELP_SECTIONS,
  type HelpSectionId,
} from "@/shared/help/helpCatalog.ts";
import { Button } from "@/shared/ui/Button.tsx";
import { Drawer } from "@/shared/ui/Drawer.tsx";

const SYSTEM_PILLARS = [
  {
    title: "1. Mês de referência (DRE) vs. Movimentação no Banco",
    summary:
      "O Mês de referência posiciona o valor no Resultado (DRE) e no Planejamento Anual; a Data do pagamento/recebimento registra quando o dinheiro realmente entrou ou saiu do banco.",
  },
  {
    title: "2. Os 4 Saldos do Painel",
    summary:
      "Saldo Bancário é o real hoje; Saldo Reservado soma suas metas separadas; Saldo Comprometido projeta contas confirmadas no prazo; Saldo Livre é o que realmente sobra para gastar.",
  },
  {
    title: "3. Cartão de Crédito sem Duplicidade no DRE",
    summary:
      "Compras no cartão entram no Resultado (DRE) no mês de vencimento da fatura. Quando você paga o boleto da fatura, o dinheiro sai do banco sem lançar a despesa uma segunda vez.",
  },
  {
    title: "4. Reservas Sem Dupla Contagem",
    summary:
      "Guardar na reserva (Aporte) apenas separa dinheiro do Saldo Livre para o Reservado (nunca é despesa). Ao pagar uma conta com a reserva, ela entra no DRE uma vez e abate a reserva junto.",
  },
  {
    title: "5. Equipe e Recuperação 100% Sem E-mail",
    summary:
      "Convites por link único (72h), senhas temporárias (24h) e os 6 códigos pessoais de recuperação funcionam na hora sem depender de servidor de e-mail.",
  },
] as const;

export interface UserGuideDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function UserGuideDrawer({ open, onClose }: UserGuideDrawerProps) {
  const [search, setSearch] = useState("");
  const [expandedSections, setExpandedSections] = useState<
    Record<HelpSectionId, boolean>
  >({
    entries: true,
    cards: false,
    planning: false,
    reserves: false,
    categories: false,
    governance: false,
  });

  const normalizedSearch = search.trim().toLowerCase();

  const entriesBySection = useMemo(() => {
    const grouped = new Map<HelpSectionId, typeof HELP_ENTRIES_LIST[number][]>();
    for (const sec of HELP_SECTIONS) {
      grouped.set(sec.id, []);
    }
    for (const entry of HELP_ENTRIES_LIST) {
      if (normalizedSearch) {
        const hay = `${entry.title} ${entry.screen} ${entry.whatIs} ${entry.impact}`.toLowerCase();
        if (!hay.includes(normalizedSearch)) continue;
      }
      grouped.get(entry.section)?.push(entry);
    }
    return grouped;
  }, [normalizedSearch]);

  const totalMatches = useMemo(() => {
    let count = 0;
    for (const items of entriesBySection.values()) {
      count += items.length;
    }
    return count;
  }, [entriesBySection]);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Guia Rápido de Uso"
      subtitle="Manual prático dos conceitos, campos e regras financeiras da plataforma."
      widthClass="sm:max-w-[560px]"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Fechar guia
        </Button>
      }
    >
      <div className="space-y-5">
        {/* Busca no guia */}
        <div className="relative">
          <Search
            className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Buscar assunto ou campo no Guia de Uso"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar dúvida (ex.: competência, rolagem, reserva, DRE)..."
            className="ledger-input pl-9 pr-8 h-9 text-[13px]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Limpar busca do guia"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* 5 Pilares (exibidos quando não há busca filtrando itens) */}
        {!normalizedSearch && (
          <section className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>5 Pilares da Plataforma</span>
            </div>
            <div className="rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]/50 divide-y divide-[var(--border-hairline)]">
              {SYSTEM_PILLARS.map((pillar) => (
                <div key={pillar.title} className="px-3.5 py-2.5 space-y-0.5">
                  <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                    {pillar.title}
                  </div>
                  <p className="text-[12px] leading-[17px] text-[var(--text-secondary)]">
                    {pillar.summary}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Dicionário completo agrupado por seção */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
            <span>Glossário de Campos ({totalMatches})</span>
            {!normalizedSearch && (
              <span className="font-normal normal-case">
                Dica: clique no botão <strong>?</strong> ao lado de qualquer campo
              </span>
            )}
          </div>

          {totalMatches === 0 ? (
            <div className="p-6 text-center rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]/40 text-[13px] text-[var(--text-secondary)]">
              Nenhum campo encontrado para "{search}". Tente termos como{" "}
              <em>competência</em>, <em>reserva</em>, <em>rolagem</em> ou <em>DRE</em>.
            </div>
          ) : (
            <div className="space-y-2">
              {HELP_SECTIONS.map((sec) => {
                const items = entriesBySection.get(sec.id) ?? [];
                if (items.length === 0) return null;
                const isExpanded =
                  Boolean(normalizedSearch) || expandedSections[sec.id];

                return (
                  <div
                    key={sec.id}
                    className="rounded-[var(--radius-md)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden"
                  >
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() =>
                        setExpandedSections((prev) => ({
                          ...prev,
                          [sec.id]: !prev[sec.id],
                        }))}
                      className="w-full px-3.5 py-2.5 bg-[var(--bg-surface-subtle)]/70 hover:bg-[var(--bg-surface-subtle)] flex items-center justify-between gap-2 text-left cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                          {sec.title}{" "}
                          <span className="text-[11px] font-normal text-[var(--text-muted)] tabular-nums">
                            ({items.length})
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--text-secondary)] truncate">
                          {sec.description}
                        </p>
                      </div>
                      {isExpanded ? (
                        <ChevronDown
                          className="w-4 h-4 text-[var(--text-secondary)] shrink-0"
                          aria-hidden="true"
                        />
                      ) : (
                        <ChevronRight
                          className="w-4 h-4 text-[var(--text-secondary)] shrink-0"
                          aria-hidden="true"
                        />
                      )}
                    </button>

                    {isExpanded && (
                      <ul className="divide-y divide-[var(--border-hairline)]">
                        {items.map((item) => (
                          <li key={item.id} className="px-3.5 py-3 space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <span className="text-[13px] font-semibold text-[var(--text-primary)]">
                                {item.title}
                              </span>
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-[var(--radius-xs)] bg-[var(--bg-surface-subtle)] text-[var(--text-muted)]">
                                {item.screen}
                              </span>
                            </div>
                            <p className="text-[12px] leading-[17px] text-[var(--text-secondary)]">
                              <strong className="text-[var(--text-primary)]">
                                O que é:{" "}
                              </strong>
                              {item.whatIs}
                            </p>
                            <p className="text-[12px] leading-[17px] text-[var(--text-secondary)]">
                              <strong className="text-[var(--text-primary)]">
                                No que interfere:{" "}
                              </strong>
                              {item.impact}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </Drawer>
  );
}

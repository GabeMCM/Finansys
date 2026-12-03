# TASK-002: Motor de Recorrências, Ocorrências Idempotentes e Ciclos Financeiros Anuais

- **Status:** COMPLETED
- **Data de Início:** 2026-11-27
- **Data de Conclusão:** 2026-11-27
- **Responsável Atual:** Dispatcher (Concluído)
- **Dispatcher:** antigravity

## Descrição da Demanda
Implementação do Marco 2 / Etapa 3 do SaaS de Gestão Financeira cobrindo:
1. Motor de recorrências determinístico sem deriva de datas (`CivilDate`), políticas de meses curtos e feriados (`PD-01`), suporte a quinzenal dual (`PD-02`);
2. Ocorrências idempotentes e promoção pela janela operacional (`PLANNED` -> `PENDING`, `PD-03`);
3. Ciclos financeiros anuais com fechamento guiado, snapshot imutável, `ClosedCycleGuard` e exceção de caixa (`PD-05`, `ADR-009`);
4. Sugestão automática orçamentária com base na média dos meses ativos (`PD-06`), linha de reserva planejada (`PD-04`) e compromissos limitados com quitação/renegociação antecipada;
5. Simulador What-If com sobreposição em memória, conversão cambial determinística e promoção atômica para o planejamento oficial (`PD-08`, `ADR-011`);
6. Isolamento multi-tenant PostgreSQL 18 RLS fail-closed em todas as novas tabelas e diretriz de linguagem 100% humana sem jargões ou enums crus.

## Entregas Realizadas
- Documento de Requisitos: [docs/product/TASK-002-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-002-requirements.md) (Aprovado pelo PO).
- Documento de Arquitetura Técnica: [docs/architecture/TASK-002-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-002-architecture.md) (Aprovado pelo PO).
- Registros de Decisões Arquiteturais: [docs/decisions/TASK-002-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-002-adr.md) (5 ADRs aprovados: ADR-007 a ADR-011).
- Proposta de Direção Visual: [docs/ui/TASK-002-design.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/ui/TASK-002-design.md) (Aprovada pelo PO).
- Backend de Planejamento (`apps/api` e `packages/*`):
  - Motor de calendário sem deriva em `packages/money` (`CivilDate`, `recurrence-calendar.ts`, `InstallmentSplitter`);
  - Migração Drizzle `0002_planning_stage3.sql` com 7 tabelas e RLS fail-closed;
  - `ClosedCycleGuard` ativo em `LedgerService` e `CommitmentService` com auditoria de intervenções excepcionais (`CLOSED_CYCLE_INTERVENTION`);
  - Scheduler diário de janela operacional com graceful shutdown em `main.ts`;
  - 41 testes Deno aprovados (22 steps integrados contra PostgreSQL 18.7 real).
- Frontend de Planejamento (`apps/web`):
  - Telas de Recorrências, Ciclos Anuais, Fechamento Guiado, Compromissos Limitados e Simulador What-If com identidade própria em `apps/web/src/features/planning/`;
  - AppShell atualizado com navegação do grupo Planejamento;
  - Blindagem completa de mensagens com `humanizeError.ts` (0 enums ou UUIDs expostos);
  - 30 testes Vitest aprovados (6 arquivos) e build de produção limpo.
- Homologação de Qualidade (QA Engineer): Veredito final **SUCCESS** em 100% dos cenários Gherkin e diretriz de linguagem humana.
- Auditoria Independente de Código (Code Reviewer): Parecer final **APPROVED** após correções de rateio multi-ocorrência (`ALTO-01`), proteção de ciclos em compromissos (`ALTO-02`), prevenção de dupla contagem em What-If (`ALTO-03`), conversão FX (`MÉDIO-01`), scheduler diário (`MÉDIO-02`), preservação de overrides (`MÉDIO-03`) e blindagem de enums (`BAIXO-01`).

## Decisões Aprovadas pelo PO
1. **PD-01 (Calendário Civil & Fins de Semana):** Escolha por regra entre último dia corrido e último dia útil para meses curtos, com ajuste opcional para fins de semana (manter / antecipar sexta / postergar segunda).
2. **PD-02 (Frequência Quinzenal):** Distinção explícita entre "a cada 14 dias (26x)" e "2x por mês em dias fixos (24x)".
3. **PD-03 (Transição Previsto ➔ Pendente):** Ocorrências futuras nascem como `Previsto` e são promovidas a `Pendente` ao ingressarem na janela operacional (mês corrente / 30 dias) ou por confirmação manual.
4. **PD-04 (Linha Orçamentária de Reserva):** Suporte orçamentário informativo a "Destinação / Reserva Planejada" na revisão anual, sem gerar despesa contábil no DRE.
5. **PD-05 (Pendências no Fechamento Anual):** Não bloqueia fechamento; painel com opções de liquidar, cancelar ou manter em aberto com competência original.
6. **PD-06 (Desvio Recorrente & Média Anual):** Sugestão de revisão após 3 ocorrências com variação >= 10%; divisor da média baseado nos meses em que a conta esteve ativa no ciclo.
7. **PD-07 (Escopo 'Esta e as Próximas'):** Preservação padrão de exceções manuais futuras prévias, com opção explícita para sobrescrever.
8. **PD-08 (Simulador What-If):** Rascunhos isolados com fluxo de efetivação transacional auditável no planejamento oficial.

## Histórico de Estados
- `INTAKE` (Registrado pelo Dispatcher)
- `INTAKE` -> `ANALYSIS` (Delegado para `product-analyst`)
- `ANALYSIS` -> `WAITING_APPROVAL` (Requisitos entregues; pendências submetidas ao PO)
- `WAITING_APPROVAL` -> `ARCHITECTURE` (Requisitos aprovados pelo PO com opções recomendadas; delegado para `solution-architect`)
- `ARCHITECTURE` -> `WAITING_APPROVAL` (Arquitetura Técnica e ADRs entregues; submetidos ao PO)
- `WAITING_APPROVAL` -> `DESIGN_PROPOSAL` (Arquitetura formalmente aprovada pelo PO; disparada formulação visual em `docs/ui/` e fundação de código)
- `DESIGN_PROPOSAL` -> `WAITING_APPROVAL` (Proposta visual entregue ao PO)
- `WAITING_APPROVAL` -> `IMPLEMENTATION` (Aprovada pelo PO; delegada implementação ao `developer` e `frontend-engineer`)
- `IMPLEMENTATION` -> `TESTING` (Delegado para `qa-engineer`; veredito `SUCCESS`)
- `TESTING` -> `REVIEW` (Delegado para `code-reviewer`; parecer `CHANGES_REQUESTED` com 7 apontamentos)
- `REVIEW` -> `IMPLEMENTATION` (Correções delegadas e implementadas pelo Developer e Frontend Engineer)
- `IMPLEMENTATION` -> `TESTING` (Revalidação completa pelo `qa-engineer`; veredito `SUCCESS`)
- `TESTING` -> `REVIEW` (Re-revisão pelo `code-reviewer`; veredito final `APPROVED`)
- `REVIEW` -> `COMPLETED` (Demanda homologada, validada e arquivada)

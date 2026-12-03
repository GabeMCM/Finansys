# TASK-003: Reservas Financeiras, Alocação por Contexto/Conta, Saldo Livre e Alertas de Reserva Descoberta

- **Status:** COMPLETED
- **Data de Início:** 2026-11-27
- **Data de Conclusão:** 2026-11-27
- **Responsável Atual:** Dispatcher (Concluído)
- **Dispatcher:** antigravity

## Descrição da Demanda
Implementação do Marco 3 / Etapa 4 do SaaS de Gestão Financeira cobrindo:
1. **Modelagem de Reservas Financeiras (RF-036 a RF-042):**
   - Criação de reservas vinculadas a um objetivo/meta (ex.: Reserva de Emergência, IPTU/IPVA, Viagem, Troca de Carro);
   - Suporte a reservas vinculadas a uma conta bancária específica (ex.: Poupança/CDB) ou globais ao contexto financeiro (alocação virtual de liquidez);
   - Metas de valor alvo (`targetAmountMinor`), prazo alvo e notas explicativas.
2. **Ciclo de Vida de Movimentações de Reservas (RF-037 e RF-038):**
   - **Aportes (`CONTRIBUTION`):**
     - Aporte virtual/contábil (apenas aloca saldo livre do contexto ou da conta para a reserva, sem gerar lançamento bancário nem despesa no DRE);
     - Aporte com transferência de liquidez entre contas (se vinculado a conta distinta).
   - **Resgates (`REDEMPTION`):**
     - Resgate para retorno ao Saldo Livre (`RETURN_TO_FREE`), sem despesa no DRE;
     - Resgate para utilização direta na quitação de despesa (`EXPENSE_UTILIZATION`), vinculando a uma `financial_entry` real para abater a obrigação sem causar dupla contagem contábil (RF-038).
3. **Cálculo Determinístico dos 4 Saldos do Contexto e por Conta (RF-039):**
   - `Saldo Bancário Real`: soma acumulada das movimentações em `ledger_movements`;
   - `Saldo Reservado`: soma dos saldos acumulados de todas as reservas ativas;
   - `Saldo Comprometido`: contas a pagar atrasadas + pendentes dentro da janela operacional do mês corrente (PD-01) + faturas de cartão abertas do ciclo atual;
   - `Saldo Livre = Saldo Bancário - Saldo Reservado - Saldo Comprometido` (evitando ilusão de liquidez).
4. **Detector e Alerta de "Reserva Descoberta" (RF-040 / PD-02):**
   - Nível de Conta Vinculada: alerta se o saldo bancário real da conta for menor que o total de reservas alocadas especificamente nela;
   - Nível de Contexto: alerta consolidado se a liquidez total disponível em todas as contas do contexto for menor que a soma de todas as reservas ativas do contexto;
   - Alerta visual informativo não-bloqueante (preserva a soberania do usuário de movimentar seu dinheiro real, mas com sinalização clara do déficit).
5. **Auditoria Imutável e Multi-Tenancy:** Trilha completa de auditoria (`audit_logs`) e isolamento PostgreSQL 18 RLS fail-closed.
6. **Diretriz de Linguagem 100% Humana (RF-068):** Zero exposição de códigos técnicos, UUIDs ou enums crus na interface.

## Entregas Realizadas
- Documento de Requisitos: [docs/product/TASK-003-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-003-requirements.md) (Aprovado pelo PO com todas as 5 recomendações).
- Documento de Arquitetura Técnica: [docs/architecture/TASK-003-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-003-architecture.md) (Aprovado pelo PO).
- Registros de Decisão Arquitetural: [docs/decisions/TASK-003-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-003-adr.md) (4 ADRs aprovados: ADR-012 a ADR-015).
- Proposta de Direção Visual: [docs/ui/TASK-003-design.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/ui/TASK-003-design.md) (Aprovada pelo PO).
- Backend de Reservas (`apps/api` e `packages/*`):
  - Contratos Zod em `packages/contracts/src/reserves.ts`;
  - Migração Drizzle `0003_reserves_stage4.sql` com RLS fail-closed para `financial_reserves`, `reserve_schedules` e `reserve_movements`;
  - Razão append-only de reservas com trigger PostgreSQL e `REVOKE DELETE`;
  - `ReserveService` com lock pessimista (`SELECT ... FOR UPDATE`) e cálculo de saldo derivado;
  - `BalanceSummaryService` e `UncoveredReserveDetector` em 2 níveis (`UNCOVERED_RESERVE_ACCOUNT` e `UNCOVERED_RESERVE_CONTEXT`) emitidos em `meta.warnings`;
  - `EXPENSE_UTILIZATION` atômico com suporte a pagamento misto e zero dupla contagem contábil;
  - Bloqueio de arquivamento de conta com reservas ativas vinculadas (`422 ACCOUNT_HAS_ACTIVE_RESERVES`);
  - 48 testes Deno aprovados (34 steps com PostgreSQL 18.7 real).
- Frontend de Reservas (`apps/web`):
  - Nova tela `ReservesPage.tsx` com alternador Cards vs. Tabela, barra de progresso determinística, fila de aportes do mês e cálculo mensal sugerido;
  - Drawers operacionais (`ReserveDrawer`, `ReserveContributionDrawer`, `ReserveRedemptionDrawer`, `ReserveDetailDrawer`, `ReserveClosingModal`);
  - Atalho "Pagar utilizando uma reserva" em `EntryDetailDrawer` e `SettleEntryModal`;
  - Ativação do item `Reservas` na sidebar do `AppShell.tsx` sob permissão `reserve:read` / `reserve:manage`;
  - 45 testes Vitest aprovados em 8 arquivos e build de produção Vite concluído em 3.97s.
- Homologação de Qualidade (QA Engineer): Veredito final **SUCCESS** em 100% dos 10 cenários Gherkin e linguagem humana.
- Auditoria Independente de Código (Code Reviewer): Parecer final **APPROVED** após correções de câmbio determinístico (`ALTO-01`), paridade de moeda em despesa (`ALTO-02`), validação de conta de origem no resgate (`MÉDIO-01`) e atributos ARIA (`BAIXO-01`).

## Decisões Aprovadas pelo PO (Etapa 4)
1. **PD-01 (Base Nível 2 de Reserva Descoberta):** Opção A — Nível 1 valida a conta vinculada; Nível 2 compara contas líquidas contra reservas globais + vinculadas líquidas, evitando falsos alertas com reservas em CDB/investimentos dedicados.
2. **PD-02 (Aportes Programados no Saldo Comprometido):** Opção A — Aportes programados não entram no Saldo Comprometido; passam a integrar o Saldo Reservado mediante confirmação em 1 clique.
3. **PD-03 (Moeda entre Reserva e Conta Vinculada):** Opção A — Reserva vinculada herda obrigatoriamente a moeda da conta vinculada; reservas globais aceitam qualquer moeda com conversão pela cotação vigente.
4. **PD-04 (Cronograma Recorrente de Aportes com Planejamento):** Opção A — Cronograma recorrente configurável alimentando a projeção anual e itens de confirmação em 1 clique no mês, sem gerar despesa no DRE.
5. **PD-05 (Tratamento de Saldo Comprometido com Reserva Existente):** Opção A — Manter estritamente `Saldo Livre = Bancário - Reservado - Comprometido` e prover atalho visual `"Pagar utilizando uma reserva"` nas despesas pendentes para abater os três saldos simultaneamente na baixa.

## Histórico de Estados
- `INTAKE` (Registrado pelo Dispatcher)
- `INTAKE` -> `ANALYSIS` (Delegado para `product-analyst`)
- `ANALYSIS` -> `WAITING_APPROVAL` (Requisitos entregues; decisões submetidas ao PO)
- `WAITING_APPROVAL` -> `ARCHITECTURE` (Requisitos e decisões aprovados pelo PO; delegado para `solution-architect`)
- `ARCHITECTURE` -> `WAITING_APPROVAL` (Arquitetura e ADRs entregues; submetidos ao PO)
- `WAITING_APPROVAL` -> `DESIGN_PROPOSAL` (Arquitetura formalmente aprovada pelo PO; formulada direção visual em `docs/ui/`)
- `DESIGN_PROPOSAL` -> `WAITING_APPROVAL` (Proposta visual entregue ao PO)
- `WAITING_APPROVAL` -> `IMPLEMENTATION` (Proposta visual aprovada pelo PO; disparada implementação frontend e backend)
- `IMPLEMENTATION` -> `TESTING` (Delegado para `qa-engineer`; veredito `SUCCESS`)
- `TESTING` -> `REVIEW` (Delegado para `code-reviewer`; `CHANGES_REQUESTED` com 2 ALTO, 1 MÉDIO, 1 BAIXO)
- `REVIEW` -> `IMPLEMENTATION` (Correções implementadas pelo Developer e Frontend Engineer)
- `IMPLEMENTATION` -> `TESTING` (Revalidação completa pelo `qa-engineer`; veredito `SUCCESS`)
- `TESTING` -> `REVIEW` (Re-revisão pelo `code-reviewer`; veredito final `APPROVED`)
- `REVIEW` -> `COMPLETED` (Demanda homologada, validada e arquivada)

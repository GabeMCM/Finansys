# TASK-002 — Registros de Decisão Arquitetural (Etapa 3: Planejamento Financeiro)

- **Projeto:** SaaS de Gestão Financeira Multiempresa / Multicontexto
- **Demanda:** TASK-002 (Etapa 3 — Recorrências, Ciclos Anuais, Compromissos Limitados e Simulações What-If)
- **Data:** 2026-11-27
- **Responsável:** Solution Architect
- **Documentos Relacionados:**
  - Requisitos Aprovados: [TASK-002-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-002-requirements.md)
  - Arquitetura Etapa 3: [TASK-002-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-002-architecture.md)
  - ADRs Marco 1: [TASK-001-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-001-adr.md)
  - Controle da Demanda: [TASK-002.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-002.md)

---

## Índice de Decisões

| ID | Título | Status | Origem / Regra Associada |
| :--- | :--- | :--- | :--- |
| **ADR-007** | Materialização Idempotente de Ocorrências em `financial_entries` com Promoção `PLANNED` ➔ `PENDING` por Janela Operacional | Proposto para Aprovação | `RF-024`, `RF-025`, `PD-03`, `RNF-018` |
| **ADR-008** | Motor de Calendário Civil Sem Deriva de Data (*No Date Drift*), Competência Nominal e Quinzenal Dual | Proposto para Aprovação | `RF-023`, `PD-01`, `PD-02`, `RNF-021` |
| **ADR-009** | Governança de Ciclos Anuais Fechados (`ClosedCycleGuard`), Snapshot Imutável e Baixa de Pendências na Virada | Proposto para Aprovação | `RF-027` a `RF-031`, `PD-05`, `RNF-017` |
| **ADR-010** | Versionamento de Cronograma em Compromissos Limitados (`schedule_version`) e Quitação Antecipada Sem Dupla Contagem | Proposto para Aprovação | `RF-032`, `RF-033`, `RNF-019`, `RNF-020` |
| **ADR-011** | Isolamento Estrutural do Simulador *What-If* por Sobreposição em Leitura e Promoção Transacional Auditada | Proposto para Aprovação | `RF-034`, `RF-035`, `PD-08` |

---

## ADR-007: Materialização Idempotente de Ocorrências em `financial_entries` com Promoção `PLANNED` ➔ `PENDING` por Janela Operacional

- **Status:** Proposto para Aprovação
- **Data:** 2026-11-27

### Contexto
O sistema precisa gerar ocorrências recorrentes para o horizonte do ciclo anual ativo (e ciclos futuros confirmados), permitindo liquidação total/parcial no razão bancário (`ledger_movements`), edição granular em 3 escopos (`Apenas esta`, `Esta e as próximas`, `Toda a regra`) e cálculo de `Saldo Comprometido` restrito ao curto prazo (mês corrente / 30 dias), sem jamais gerar duplicatas ou travar o saldo livre de hoje com contas de meses distantes (`RF-024`, `RF-025`, `PD-03`).

### Decisão Adotada
1. **Materialização na tabela `financial_entries`:** Cada ocorrência gerada de uma `recurrence_rules` é materializada como linha em `financial_entries` (`origin_type = 'RECURRENCE'`) utilizando as colunas e o índice único parcial já previstos na migração inicial [0001_initial_foundation.sql](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0001_initial_foundation.sql):
   - `(recurrence_rule_id, recurrence_occurrence_key) WHERE recurrence_rule_id IS NOT NULL` com `INSERT ... ON CONFLICT DO NOTHING`.
2. **Transição `PLANNED` (`Previsto`) ➔ `PENDING` (`Pendente`) (`PD-03`):**
   - Ocorrências futuras cuja `due_date > operationalWindowEnd` nascem com `status = 'PLANNED'`;
   - Ocorrências cuja `due_date <= operationalWindowEnd` (fim do mês corrente ou `today + 30 dias`, conforme `organizations.committed_horizon_mode` no fuso do contexto) nascem ou são promovidas idempotentemente para `status = 'PENDING'`;
   - Como `Saldo Comprometido` considera apenas `PENDING` e `PARTIALLY_SETTLED`, ocorrências distantes permanecem visíveis no planejamento anual e projeções sem distorcer a liquidez imediata.
3. **Marcação de Exceções (`is_recurrence_override`):** Edições individuais (`ONLY_THIS`) marcam `is_recurrence_override = true`, preservando ajustes manuais durante reprocessamentos e durante edições `"Esta e as próximas"` quando `overwriteFutureManualOverrides = false` (`PD-07`).

### Alternativas Consideradas e Motivo do Descarte
- **Ocorrências puramente virtuais calculadas em memória até a liquidação:** Exigiria modelagem paralela para liquidação parcial, anexos, estornos e edições pontuais de meses futuros antes do pagamento, quebrando a uniformidade de `financial_entries` e do extrato `Planejado vs. Realizado`.
- **Criar todas as ocorrências do ano já como `PENDING`:** Poluiria a fila operacional de pendências e obrigaria regras especiais em todos os cálculos de `Saldo Comprometido` para filtrar datas distantes, contrariando `PD-03` (Opção A aprovada).

### Consequências e Mitigações
- **Positivas:** Liquidação, estorno, anexos e conciliação do Marco 1 funcionam nativamente sobre ocorrências geradas; idempotência garantida pelo PostgreSQL mesmo sob concorrência; `Planejado vs. Realizado` mantém rastreabilidade automática por `recurrence_rule_id`.
- **Negativas / Riscos:** Requer promoção periódica de `PLANNED` ➔ `PENDING` conforme os dias avançam no calendário.
- **Mitigação:** Executar promoção idempotente tanto na geração da regra quanto em job diário no servidor (respeitando o fuso horário de cada contexto) e via endpoint dedicado `POST /contexts/:contextId/planning/promote-window` + promoção manual pontual `POST /planning/occurrences/:entryId/confirm-pending`.

---

## ADR-008: Motor de Calendário Civil Sem Deriva de Data (*No Date Drift*), Competência Nominal e Quinzenal Dual

- **Status:** Proposto para Aprovação
- **Data:** 2026-11-27

### Contexto
Regras com vencimento nos dias 29, 30 ou 31 sofrem truncamento em meses curtos e anos não bissextos. Além disso, ajustes de fim de semana (`PD-01`) podem deslocar um vencimento de sábado dia 31 para segunda-feira dia 2 do mês seguinte, e o termo "quinzenal" admite duas semânticas distintas no Brasil (`PD-02`).

### Decisão Adotada
1. **Cálculo ancorado no dia nominal (`No Date Drift`):** O gerador de datas residirá no domínio compartilhado (`packages/money` ou `planning/domain` usando exclusivamente `CivilDate` de [civil-date.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/money/src/civil-date.ts)). Para o período índice $k$, calcula-se primeiro `(targetYear, targetMonth)` e aplica-se `min(nominalDay, daysInMonth(targetYear, targetMonth))` sobre o `nominalDay` da regra — **nunca** somando meses sobre a data ajustada do mês anterior (`RF-023.3`).
2. **Políticas combináveis de calendário (`PD-01`):**
   - `shortMonthPolicy`: `'LAST_CALENDAR_DAY'` | `'LAST_BUSINESS_DAY'` (seg–sex);
   - `weekendPolicy`: `'KEEP'` | `'PREVIOUS_FRIDAY'` | `'NEXT_MONDAY'`.
3. **Separação de `competence_date` vs `due_date` (`RF-023.4`):** Mesmo que `weekendPolicy = 'NEXT_MONDAY'` desloque o `due_date` de `2026-10-31` para `2026-11-02`, a `competence_date` e o `recurrence_occurrence_key` permanecem ancorados no mês nominal (`"2026-10-01"` e `"2026-10"`), impedindo deslocamento contábil entre competências ou geração duplicada.
4. **Frequência Quinzenal Dual (`PD-02`):** Modelar explicitamente `BIWEEKLY_14D` (intervalo fixo de 14 dias corridos, ~26x/ano) e `SEMI_MONTHLY` (duas ocorrências por mês civil em `nominal_day` e `semi_monthly_second_day`, 24x/ano).

### Alternativas Consideradas e Motivo do Descarte
- **Usar `Date` JavaScript / `addMonths` encadeado:** Suscetível a deslocamentos por horário de verão/UTC e deriva permanente de `31 -> 28 -> 28` em março.
- **Unificar quinzenal apenas como 14 dias:** Impediria modelar folhas de pagamento e contas brasileiras que vencem exatamente nos dias 15 e 30/último dia útil.

### Consequências e Mitigações
- **Positivas:** Comportamento 100% determinístico e testável em unidade pura (`deno test`) para bissextos (`2024-02-29` ➔ `2026-02-27` ➔ `2028-02-29`) e competências de virada de mês.
- **Negativas / Riscos:** Dias úteis consideram seg–sex (sem calendário de feriados municipais/estaduais nesta etapa, conforme `PD-01`).
- **Mitigação:** Documentar explicitamente essa limitação na interface e manter edição individual (`ONLY_THIS`) para ajustes pontuais de feriados locais.

---

## ADR-009: Governança de Ciclos Anuais Fechados (`ClosedCycleGuard`), Snapshot Imutável e Baixa de Pendências na Virada

- **Status:** Proposto para Aprovação
- **Data:** 2026-11-27

### Contexto
Um ciclo anual fechado (`CLOSED`) deve congelar seu histórico planejado e realizado (`RF-028`), permitindo intervenções excepcionais apenas com permissão elevada (`cycle:override_closed`) e justificativa auditada. Ao mesmo tempo, conforme `PD-05` (Opção A), contas de dezembro ainda `PENDING` na virada do ano não devem bloquear o fechamento e devem poder ser pagas normalmente em janeiro sem exigir permissão excepcional de intervenção em ciclo fechado.

### Decisão Adotada
1. **Armazenamento do Retrato Congelado (`closure_snapshot`):** Ao confirmar o fechamento em `annual_cycles`, persiste-se em `closure_snapshot JSONB` o resumo imutável consolidado (totais planejados e realizados por categoria/regra/compromisso, valores mensais e lista de obrigações deixadas em aberto `KEEP_OPEN`).
2. **`ClosedCycleGuard` no Domínio/Aplicação:**
   - Toda mutação em `financial_entries`, `annual_budget_items`, `recurrence_rules` (impactando ocorrências passadas) ou `bank_reconciliations` verifica se a `competence_date` (ou `reference_date`) pertence a um ciclo `CLOSED`;
   - **Exceção explícita `PD-05`:** A operação **`settleEntry`** (baixa de caixa normal de uma obrigação já existente em `PENDING` ou `PARTIALLY_SETTLED`, sem alterar `planned_amount_minor`, `competence_date` ou `category_id`) é **permitida ordinariamente** com a permissão comum `entry:settle`, pois representa apenas a realização financeira posterior no razão bancário (`ledger_movements` na data real do pagamento);
   - Qualquer criação retroativa, alteração de valor planejado/categoria, cancelamento ou estorno em ciclo `CLOSED` exige permissão `cycle:override_closed` + justificativa obrigatória (`>= 5` caracteres), marca `annual_cycles.has_post_close_adjustments = true` e grava evento `CLOSED_CYCLE_INTERVENTION` em `audit_logs`, preservando o `closure_snapshot` original comparável (`RF-028.2`).
3. **Orçamento normalizado em `annual_budget_items` + `annual_budget_item_months`:** Mantém os 12 meses sugeridos e confirmados em `BIGINT` exato (`ADR-003`), diferenciando `item_kind IN ('INCOME', 'EXPENSE', 'PLANNED_RESERVE')` (`PD-04`) para nunca contabilizar reservas planejadas como despesa no DRE.

### Alternativas Consideradas e Motivo do Descarte
- **Bloquear inclusive `settleEntry` em ciclos fechados:** Inviabilizaria o pagamento normal no início de janeiro de uma conta de energia com competência dezembro sem conceder permissão administrativa crítica a operadores financeiros, violando `PD-05`.
- **Congelar via trigger SQL cego bloqueando qualquer `UPDATE` em `financial_entries`:** Impediria tanto a baixa de pendências (`PD-05`) quanto intervenções excepcionais auditadas do Proprietário (`RF-028.2`).

### Consequências e Mitigações
- **Positivas:** Concilia proteção histórica rigorosa (`RF-028`), comparabilidade fiel frente ao snapshot original de fechamento e fluidez operacional na virada de ano (`PD-05`).
- **Negativas / Riscos:** `LedgerService` passa a depender do `ClosedCycleGuard` para validar datas de competência antes de mutações.
- **Mitigação:** Integrar o `ClosedCycleGuard` como porta compartilhada testada especificamente na suíte de integração (Cenário 07 e `PD-05`).

---

## ADR-010: Versionamento de Cronograma em Compromissos Limitados (`schedule_version`) e Quitação Antecipada Sem Dupla Contagem

- **Status:** Proposto para Aprovação
- **Data:** 2026-11-27

### Contexto
Compromissos limitados (`financial_commitments`) materializam parcelas numeradas (`1/N .. N/N`) em `financial_entries` atravessando múltiplos anos (`RF-032`, `RF-033`). Na renegociação contratual (`RF-033.4`), parcelas já liquidadas devem permanecer intactas, parcelas futuras abertas são canceladas (preservando rastreabilidade) e um novo conjunto de parcelas (`1/M .. M/M`) precisa ser gerado. Um índice único ingênuo `(commitment_id, commitment_installment_no)` causaria colisão com as parcelas canceladas do cronograma anterior.

### Decisão Adotada
1. **Coluna `schedule_version` (`INT NOT NULL DEFAULT 1`):**
   - `financial_commitments` mantém `schedule_version`;
   - `financial_entries` recebe `commitment_schedule_version INT NOT NULL DEFAULT 1`;
   - Índice único idempotente: `UNIQUE (commitment_id, commitment_schedule_version, commitment_installment_no) WHERE commitment_id IS NOT NULL AND commitment_installment_no IS NOT NULL`.
2. **Rateio sem dízimas com `InstallmentSplitter` (`packages/money`):** Todas as parcelas de criação ou renegociação usam [installment-splitter.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/money/src/installment-splitter.ts), alocando centavos residuais na 1ª parcela (`PD-05` do Marco 1) e aceitando ajuste manual pré-confirmação desde que o somatório iguale o total contratado.
3. **Quitação Antecipada Integral (`RF-033.3`):** Cancela todas as parcelas futuras não pagas (`PENDING` / `PLANNED` -> `CANCELLED`) e cria atomicamente uma única entrada de quitação (`commitment_installment_no = NULL`, `planned_amount_minor = soma nominal das parcelas canceladas`, `settled_amount_minor = valor negociado pago`, `status = 'SETTLED'`) vinculada ao único `ledger_movement` debitado da conta bancária.

### Alternativas Consideradas e Motivo do Descarte
- **Deletar fisicamente parcelas futuras ao renegociar:** Quebraria a diretriz `RF-016` / `PROMPT.md` de não excluir lançamentos silenciosamente e apagaria o histórico original de planejamento pré-renegociação.
- **Marcar `settled` individualmente em cada parcela cancelada na quitação com desconto:** Fragmentaria um único débito bancário em dezenas de movimentos no extrato e dificultaria o rateio proporcional do desconto entre parcelas.

### Consequências e Mitigações
- **Positivas:** Histórico completo de renegociações preservado; soma exata no `Planejado vs. Realizado` (ex.: R$ 10.000 planejado vs. R$ 9.300 pago = -R$ 700 de desconto); apenas um débito real no razão bancário.
- **Negativas / Riscos:** Consultas de parcelas ativas de um compromisso precisam filtrar `status <> 'CANCELLED'` (ou `commitment_schedule_version = commitment.schedule_version`).
- **Mitigação:** Encapsular consulta do cronograma ativo em método de repositório único no módulo `planning`.

---

## ADR-011: Isolamento Estrutural do Simulador *What-If* por Sobreposição em Leitura e Promoção Transacional Auditada

- **Status:** Proposto para Aprovação
- **Data:** 2026-11-27

### Contexto
O simulador *What-If* (`RF-035`) deve permitir testar aumentos salariais, novos financiamentos, suspensões de recorrência e cortes em categorias comparando `Oficial vs. Simulado`, sem jamais alterar dados oficiais ou saldos bancários durante o experimento, permitindo porém efetivação explícita caso o usuário decida adotar o cenário (`PD-08` Opção A).

### Decisão Adotada
1. **Tabelas isoladas (`what_if_simulations` e `what_if_adjustments`):** O simulador nunca insere ou altera linhas em `financial_entries`, `recurrence_rules`, `financial_commitments`, `annual_cycles` ou `ledger_movements` enquanto estiver em `status = 'DRAFT'` ou `'DISCARDED'`.
2. **Motor de Projeção Comparativa Pura:** A comparação (`GET /simulations/:id/compare`) lê as projeções oficiais (via serviço puro de domínio) e aplica os `what_if_adjustments` em memória mês a mês, reutilizando `InstallmentSplitter` para financiamentos hipotéticos.
3. **Promoção Explícita em Duas Etapas (`PD-08`):**
   - `POST /simulations/:id/promote-preview` exibe o plano de impacto exato antes da gravação;
   - `POST /simulations/:id/promote` valida permissões (`cycle:manage` / `recurrence:manage`), verifica `ClosedCycleGuard`, executa atomicamente em `UnitOfWork` as criações/alterações oficiais, marca a simulação como `PROMOTED` e registra `SIMULATION_PROMOTED` em `audit_logs`.

### Alternativas Consideradas e Motivo do Descarte
- **Clonar todo o ciclo anual para simular:** Criaria cópias pesadas suscetíveis a ficarem defasadas em relação a novas liquidações reais ocorridas enquanto o usuário analisa a simulação.
- **Simular apenas no estado volátil do frontend:** Impediria salvar múltiplos cenários nomeados para revisão posterior (`RF-035.1`) e tornaria o cálculo dependente da UI (contrariando `PROMPT.md` §5).

### Consequências e Mitigações
- **Positivas:** Impossibilidade estrutural de contaminar saldos ou projeções oficiais; simulações sempre refletem a linha de base oficial atualizada; promoção rastreável e atômica.
- **Negativas / Riscos:** Regras modificadas posteriormente no oficial podem exigir validação antes de promover uma simulação antiga.
- **Mitigação:** No `promote-preview` e `promote`, validar existência e estado atual (`ACTIVE`) de quaisquer `target_recurrence_rule_id` e `target_category_id` referenciados pelos ajustes.

# TASK-003 — Registros de Decisão Arquitetural (Etapa 4: Reservas Financeiras)

- **Projeto:** SaaS de Gestão Financeira Multiempresa / Multicontexto
- **Demanda:** TASK-003 (Etapa 4 — Reservas Financeiras, Saldo Livre e Alertas de Reserva Descoberta)
- **Data:** 2026-11-27
- **Responsável:** Solution Architect
- **Documentos Relacionados:**
  - Requisitos Aprovados: [TASK-003-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-003-requirements.md)
  - Arquitetura Etapa 4: [TASK-003-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-003-architecture.md)
  - ADRs Anteriores: [TASK-001-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-001-adr.md) e [TASK-002-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-002-adr.md)
  - Controle da Demanda: [TASK-003.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-003.md)

---

## Índice de Decisões

| ID | Título | Status | Origem / Regra Associada |
| :--- | :--- | :--- | :--- |
| **ADR-012** | Razão Append-Only de Reservas (`reserve_movements`), Derivação Única de Saldo e Bloqueio Concorrente de Saldo Negativo | Proposto para Aprovação | `RF-036.1`, `RF-038.1`, `RF-038.4`, `RNF-027`, `RNF-030` |
| **ADR-013** | Cobertura de Reserva Descoberta em 2 Níveis com Isolamento de Baixa Liquidez (`PD-01`) e Moeda Herdada em Conta Vinculada (`PD-03`) | Proposto para Aprovação | `RF-039`, `RF-040`, `PD-01`, `PD-03` |
| **ADR-014** | Utilização Atômica em Despesa Real (`EXPENSE_UTILIZATION`) Sem Dupla Contagem e Fórmula Conservadora do Saldo Livre (`PD-05`) | Proposto para Aprovação | `RF-038.3`, `RF-039`, `PD-05`, `RNF-029` |
| **ADR-015** | Cronograma Recorrente de Aportes (`reserve_schedules`) Fora do Saldo Comprometido e do DRE (`PD-02`, `PD-04`) | Proposto para Aprovação | `RF-041`, `RF-042`, `PD-02`, `PD-04` |

---

## ADR-012: Razão Append-Only de Reservas (`reserve_movements`), Derivação Única de Saldo e Bloqueio Concorrente de Saldo Negativo

- **Status:** Proposto para Aprovação
- **Data:** 2026-11-27

### Contexto
O saldo acumulado de uma reserva financeira não pode ser editado diretamente de forma arbitrária (`RF-036.1`), nunca pode tornar-se negativo (`RF-038.1`), e movimentações já registradas (aportes, devoluções e utilizações) não podem ser apagadas silenciosamente (`RF-038.4`, `RNF-027`).

### Decisão Adotada
1. **Imutabilidade física de `reserve_movements`:** Adotar o mesmo padrão *append-only* de `ledger_movements` ([0001_initial_foundation.sql](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0001_initial_foundation.sql)):
   - `REVOKE DELETE ON reserve_movements FROM finance_app;`
   - Trigger PostgreSQL `BEFORE UPDATE OR DELETE` (`prevent_reserve_movement_mutation()`) impedindo exclusão ou edição de colunas financeiras, permitindo exclusivamente preencher `reversed_by_movement_id` uma única vez (`NULL` ➔ `UUID` do lançamento `REVERSAL`).
2. **Derivação Única de Saldo:** A tabela `financial_reserves` não armazena coluna mutável `current_balance_minor`. O saldo acumulado é sempre derivado deterministicamente pela soma algébrica (`SUM(IN) - SUM(OUT)`) sobre `reserve_movements` em `BigInt` (`RNF-028`, `RNF-030`).
3. **Proteção contra Condição de Corrida (Race Condition):** Toda operação de saída (`RETURN_TO_FREE`, `EXPENSE_UTILIZATION`, `REVERSAL` de `CONTRIBUTION`, `COMPLETED` ou `CANCELLED`) adquire lock pessimista `SELECT ... FROM financial_reserves WHERE id = $1 FOR UPDATE` antes de derivar o saldo na transação e validar `saldoAtual - valorSaida >= 0n`.

### Alternativas Consideradas e Motivo do Descarte
- **Coluna `accumulated_balance_minor` mutável em `financial_reserves`:** Criaria segunda fonte de verdade suscetível a dessincronização em falhas ou estornos concorrentes, violando `RNF-030`.
- **Soft-delete em `reserve_movements`:** Ocultaria o histórico original de auditoria exigido em `RF-038.4` e `RNF-027`.

### Consequências e Mitigações
- **Positivas:** Integridade matemática auditável; impossibilidade física de apagar histórico ou gerar saldo negativo mesmo sob requisições paralelas.
- **Negativas / Riscos:** Requer consulta agregada em `reserve_movements` a cada leitura de saldo.
- **Mitigação:** Índice composto `(organization_id, context_id, reserve_id)` garante leitura sub-milissegundo para o volume típico de movimentações de reservas por contexto (`RNF-031`).

---

## ADR-013: Cobertura de Reserva Descoberta em 2 Níveis com Isolamento de Baixa Liquidez (`PD-01`) e Moeda Herdada em Conta Vinculada (`PD-03`)

- **Status:** Proposto para Aprovação
- **Data:** 2026-11-27

### Contexto
Uma reserva pode ser vinculada a uma conta específica (inclusive uma conta de investimento marcada como `is_liquid = false`, ex.: CDB com carência) ou ser global do contexto. Misturar moedas entre reserva e conta vinculada ou comparar reservas imobilizadas apenas contra contas líquidas gera falsos alertas ou instabilidade cambial (`PD-01`, `PD-03`).

### Decisão Adotada
1. **Moeda Estrita em Reserva Vinculada (`PD-03`):**
   - Quando `linked_account_id IS NOT NULL`, `financial_reserves.currency_code` é obrigatoriamente idêntica a `financial_accounts.currency_code` da conta vinculada (validado na criação e em qualquer alteração de vínculo);
   - Reservas globais (`linked_account_id IS NULL`) aceitam qualquer moeda ativa do catálogo `currencies` (padrão: moeda do contexto) e são consolidadas pela taxa vigente na data de referência.
2. **Avaliação em Dois Níveis (`RF-040`, `PD-01`):**
   - **Nível 1 (Por Conta Vinculada):** Para toda conta financeira `ACTIVE` (líquida ou baixa liquidez) com reservas ativas vinculadas, compara `saldoConta(A) < SUM(reservasVinculadas(A))` diretamente em `BigInt` na moeda nativa da conta (zero ruído cambial). Emite `UNCOVERED_RESERVE_ACCOUNT`;
   - **Nível 2 (Liquidez do Contexto):** Compara `SUM(contas where is_liquid = true)` contra `SUM(reservas globais + reservas vinculadas a contas where is_liquid = true)` convertidos para a moeda padrão do contexto. Reservas vinculadas a contas `is_liquid = false` ficam isoladas ao monitoramento do Nível 1, evitando falsos alertas no Nível 2 (`PD-01`). Emite `UNCOVERED_RESERVE_CONTEXT`.
3. **Natureza Estritamente Não-Bloqueante (`RF-040.3`):** `UncoveredReserveEvaluator` roda dentro das transações de `LedgerService` e `ReserveService` e devolve os alertas em `meta.warnings` (e em `GET /contexts/:contextId/balances-summary`), sem jamais lançar exceção de bloqueio sobre despesas, transferências ou conciliações reais.

### Alternativas Consideradas e Motivo do Descarte
- **Comparar contas líquidas contra 100% das reservas no Nível 2:** Geraria falso alerta permanente sempre que o usuário alocasse corretamente uma reserva de longo prazo em um CDB marcado como baixa liquidez (`PD-01` Opção B descartada).
- **Permitir reserva vinculada em moeda diferente da conta:** Faria a cobertura oscilar diariamente sem nenhuma movimentação bancária (`PD-03` Opção B descartada).

### Consequências e Mitigações
- **Positivas:** Alertas precisos, zero falso positivo para investimentos dedicados, comparação Nível 1 exata sem conversão cambial.
- **Negativas / Riscos:** Exige impedir arquivamento de uma conta enquanto existirem reservas ativas vinculadas a ela, e reavaliar alertas quando `isLiquid` da conta for alterado.
- **Mitigação:** Bloquear `archiveAccount` com `ACCOUNT_HAS_ACTIVE_RESERVES` (`422`) caso haja reservas ativas vinculadas e acionar `UncoveredReserveEvaluator` também em `LedgerService.updateAccount`.

---

## ADR-014: Utilização Atômica em Despesa Real (`EXPENSE_UTILIZATION`) Sem Dupla Contagem e Fórmula Conservadora do Saldo Livre (`PD-05`)

- **Status:** Proposto para Aprovação
- **Data:** 2026-11-27

### Contexto
Quando o usuário usa uma reserva acumulada (ex.: R$ 1.200,00 para IPTU) para pagar uma despesa real, a contabilidade precisa refletir a saída bancária, a quitação da obrigação e a baixa da reserva **sem** contabilizar a despesa duas vezes no DRE e **sem** penalizar duplamente o Saldo Livre (`RF-038.3`, `PD-05`).

### Decisão Adotada
1. **Fórmula Conservadora Única dos 4 Saldos (`RF-039`, `PD-05`):**
   - Mantém estritamente `Saldo Livre = Saldo Bancário Real - Saldo Reservado - Saldo Comprometido`, onde `Saldo Comprometido` considera obrigações `PENDING` / `PARTIALLY_SETTLED` vencidas ou dentro do horizonte operacional (`END_OF_MONTH` / `NEXT_30_DAYS`). Não há abatimento implícito antes da liquidação.
2. **Transação Única de Utilização em Despesa (`EXPENSE_UTILIZATION`):**
   - Executa em única `UnitOfWork.withTenant`:
     1. Valida e bloqueia `financial_reserves` (`FOR UPDATE`) verificando `saldoReserva >= reserveAmountMinor`;
     2. Liquida a `financial_entry` existente (ou cria + liquida nova entrada em 1 passo) chamando `LedgerService.applySettlementInTx`, gerando um único `ledger_movement` (`ENTRY_SETTLEMENT`, `OUT`);
     3. Insere `reserve_movements` (`EXPENSE_UTILIZATION`, `OUT`, `reserveAmountMinor`) com chaves estrangeiras compostas `linked_entry_id` e `linked_ledger_movement_id`.
   - Com isso, `Saldo Bancário`, `Saldo Reservado` e `Saldo Comprometido` caem simultaneamente na liquidação, mantendo `Saldo Livre` íntegro e garantindo que o DRE registre a despesa uma única vez.
3. **Suporte a pagamento misto e estorno seguro (`RF-038.4`):** Permite que o valor liquidado na conta bancária (`totalSettlementAmountMinor`) seja maior ou igual ao valor resgatado da reserva (`reserveAmountMinor` + parcela vinda do saldo livre). Em caso de estorno da movimentação da reserva, emite `RESERVE_REVERSAL_LINKED_ENTRY` caso o usuário não solicite explicitamente o estorno conjunto da liquidação bancária.

### Alternativas Consideradas e Motivo do Descarte
- **Pré-alocar reserva para abater `Saldo Comprometido` antes do pagamento:** Introduziria estado ambíguo de "pré-baixa" e risco de o usuário gastar a reserva antes do vencimento da conta sem alerta adequado (`PD-05` Opção B descartada).
- **Lançar crédito no banco ou receita fictícia ao resgatar reserva e depois pagar a despesa:** Causaria movimentação falsa no extrato bancário e distorção no DRE.

### Consequências e Mitigações
- **Positivas:** Zero dupla contagem por construção; atalho direto `"Pagar utilizando uma reserva"` nas despesas pendentes elimina o duplo impacto temporário de forma explícita e auditável.
- **Negativas / Riscos:** Requer coordenação transacional entre `ReserveService` e `LedgerService` dentro da mesma `TenantTransaction`.
- **Mitigação:** `LedgerService` expõe método interno controlado `settleEntryInTx(tx, ...)` invocado por `ReserveService` dentro da mesma `UnitOfWork`, evitando transações aninhadas e garantindo rollback conjunto em caso de erro.

---

## ADR-015: Cronograma Recorrente de Aportes (`reserve_schedules`) Fora do Saldo Comprometido e do DRE (`PD-02`, `PD-04`)

- **Status:** Proposto para Aprovação
- **Data:** 2026-11-27

### Contexto
Reservas financeiras precisam suportar programação recorrente de aportes mensais/periódicos com comparativo `Planejado vs. Realizado`, integração com projeções de fluxo anual e travessia contínua entre anos, sem jamais confundir uma meta de poupança interna com uma conta a pagar no `Saldo Comprometido` ou com uma despesa no DRE (`RF-041`, `RF-042`, `PD-02`, `PD-04`).

### Decisão Adotada
1. **Tabela Dedicada `reserve_schedules` (separada de `financial_entries`):**
   - Aportes programados **não** materializam linhas em `financial_entries` e **não** somam em `Saldo Comprometido` (`PD-02`);
   - Cada `reserve_schedules` vincula-se a uma reserva (`reserve_id`), reutilizando as funções puras de calendário civil de [recurrence-calendar.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/money/src/recurrence-calendar.ts) (zero *date drift*) para calcular as datas programadas de aporte (`occurrenceKey`), permitindo confirmação em 1 clique (gerando `CONTRIBUTION` em `reserve_movements` com `(reserve_schedule_id, schedule_occurrence_key)`) ou omissão pontual (`skipped_occurrence_keys`).
2. **Integração com `ProjectionEngine` e `AnnualCycleService` (Etapa 3):**
   - `ProjectionEngine` (`apps/api/src/modules/planning/domain/projection-engine.ts`) passa a receber os aportes programados das reservas `ACTIVE` (substituindo/complementando linhas `PLANNED_RESERVE` do orçamento sem duplicar por `reserveId`), reduzindo exclusivamente `freeBalanceMinor` projetado sem afetar `projectedResultMinor` (DRE);
   - Na preparação do próximo ciclo anual (`prepareClosure`), apenas reservas `ACTIVE` são transportadas com saldo preservado e recálculo de necessidade mensal (`ceilDiv((target - accumulated), remainingMonths)`), enquanto reservas `COMPLETED` e `CANCELLED` são ignoradas (`RF-042.3`).

### Alternativas Consideradas e Motivo do Descarte
- **Materializar aportes programados em `financial_entries`:** Misturaria destinações internas de liquidez com obrigações reais de caixa/DRE e exigiria filtros de exceção em relatórios de contas a pagar e `Planejado vs. Realizado` de despesas.
- **Armazenar apenas valor estático mensal sem cronograma nem confirmação em 1 clique:** Não atenderia `PD-04` nem `RF-041.1` (comparativo `Planejado vs. Realizado` de aportes).

### Consequências e Mitigações
- **Positivas:** Separação ontológica limpa entre obrigação com terceiros (`financial_entries`) e meta de destinação interna (`reserve_schedules`); reuso completo do motor de calendário da Etapa 3; travessia anual transparente.
- **Negativas / Riscos:** Requer coordenação entre `reserve_schedules` e linhas `PLANNED_RESERVE` já existentes em `annual_budget_items` da Etapa 3.
- **Mitigação:** Adicionar coluna opcional `reserve_id UUID` em `annual_budget_items` na migração `0003_reserves_stage4.sql` para vincular linhas orçamentárias de reserva às respectivas `financial_reserves` sem contagem dupla na projeção anual.

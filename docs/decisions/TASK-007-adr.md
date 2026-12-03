# TASK-007 — Registros de Decisão Arquitetural (Despesas Variáveis Indexadas a Percentual sobre Receita)

- **Projeto:** SaaS de Gestão Financeira Multiempresa / Multicontexto
- **Demanda:** TASK-007 (Pensão Alimentícia, Comissões, Royalties e Repasses Indexados a Percentual sobre Receita)
- **Data:** 2026-12-03
- **Responsável:** Solution Architect
- **Documentos Relacionados:**
  - Requisitos Aprovados: [TASK-007-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-007-requirements.md)
  - Arquitetura Etapa 8: [TASK-007-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-007-architecture.md)
  - ADRs Anteriores: [TASK-001-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-001-adr.md) a [TASK-006-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-006-adr.md)
  - Controle da Demanda: [TASK-007.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-007.md)

---

## Índice de Decisões

| ID | Título | Status | Origem / Regra Associada |
| :--- | :--- | :--- | :--- |
| **ADR-028** | Modelagem em `financial_entries` e `recurrence_rules` com `basis_points`, FKs Compostas Intra-Contexto, Trigger Anti-Ciclo e Sincronização de `planned_amount_minor` | Proposto para Aprovação | `PD-01`, `PD-05`, `RF-084`, `RF-085`, `RNF-057`, `RNF-058` |
| **ADR-029** | Motor Determinístico `RevenueIndexationEngine` em `BigInt` (`ROUND_HALF_UP`), Regra de Base por Status (`PD-02`), Cascata Atômica e Multimoeda Sem Fallback `1:1` | Proposto para Aprovação | `PD-02`, `PD-05`, `RF-086`, `RF-087`, `RF-091`, `RNF-055`, `RNF-056` |
| **ADR-030** | Imutabilidade Pós-Liquidação via `indexed_expense_divergences` (RLS Fail-Closed) e Criação de Despesa Complementar em 1 Clique | Proposto para Aprovação | `PD-03`, `PD-04`, `RF-088`, `RF-089` |
| **ADR-031** | Preservação Dinâmica de Fórmulas Percentuais em Ciclos Anuais (`annual_budget_items`), Simulador *What-If* e Fluxo de Caixa de 365 Dias | Proposto para Aprovação | `RF-090` (itens 4 e 5), Cenário 08 |

---

## ADR-028: Modelagem em `financial_entries` e `recurrence_rules` com `basis_points`, FKs Compostas Intra-Contexto, Trigger Anti-Ciclo e Sincronização de `planned_amount_minor`

- **Status:** Proposto para Aprovação
- **Data:** 2026-12-03

### Contexto
Despesas variáveis como pensão alimentícia, comissões e repasses podem ser cadastradas como lançamentos avulsos ou regras de recorrência vinculadas a (1) um lançamento de receita específico, (2) uma regra de recorrência de receita ou (3) uma categoria/subcategoria de receitas na mesma competência mensal (`PD-01` Opção A). É necessário preservar zero atrito no fluxo padrão em valor fixo, assegurar isolamento estrito por organização e contexto no banco (`RNF-057`) e impedir ciclos ou encadeamento de despesa sobre despesa (`RNF-058`).

### Decisão Adotada
1. **Colunas Opcionais de Indexação Diretamente nas Entidades Centrais (`financial_entries` e `recurrence_rules`):**
   - Adicionar `amount_mode TEXT NOT NULL DEFAULT 'FIXED' CHECK (amount_mode IN ('FIXED', 'PERCENTAGE_OF_REVENUE'))`, `index_percentage_bps INT NULL CHECK (index_percentage_bps BETWEEN 1 AND 10000)` (`0,01%` a `100,00%` — `PD-05`), `index_target_type`, `index_base_entry_id` (em `financial_entries`), `index_base_recurrence_rule_id`, `index_base_category_id` e `index_base_subcategory_id`, além de `last_computed_base_minor` e `last_computed_at` em `financial_entries` para explicar imediatamente a fórmula aplicada na UI.
   - Todas as referências usam **chaves estrangeiras compostas `(col, organization_id, context_id)`**, tornando fisicamente impossível no PostgreSQL vincular uma despesa de um contexto/tenant a receita, regra ou categoria de outro contexto/tenant.
2. **Invariante Anti-Ciclo e Restrição Estrita `EXPENSE -> INCOME` em Camada Dupla (CHECK + Trigger SQL):**
   - Constraint `CHECK (entry_kind = 'EXPENSE' OR amount_mode = 'FIXED')` impede que receitas ou reservas planejadas sejam indexadas.
   - Trigger `BEFORE INSERT OR UPDATE` (`enforce_indexed_target_is_income()`) valida no banco que o alvo (`index_base_entry_id`, `index_base_recurrence_rule_id` ou `index_base_category_id`/`subcategory`) possui obrigatoriamente `entry_kind = 'INCOME'` / `nature = 'INCOME'`. Com apenas 2 níveis (`INCOME` ➔ `EXPENSE`), ciclos diretos ou indiretos são estruturalmente impossíveis.
3. **Sincronização Materializada de `planned_amount_minor`:**
   - Para despesas em aberto (`PLANNED` ou `PENDING`), o valor recalculado é gravado diretamente na coluna `financial_entries.planned_amount_minor` (que já aceita `>= 0` para meses sem receita base). Com isso, `FourBalancesCalculator`, `CashFlowEngine` (realizado/projetado), `DreEngine`, `ExecutiveDashboardEngine` e relatórios operam sobre uma **fonte única de verdade** sem recalcular fórmulas em consultas N+1 nem gerar divergência numérica entre módulos.

### Alternativas Consideradas e Motivo do Descarte
- **Deixar `planned_amount_minor = 0` e calcular o percentual apenas em tempo de leitura (query-time):** Exigiria reescrever todas as queries SQL agregadas de `BalanceSummaryService` (4 Saldos), `DreEngine`, `CashFlowEngine`, `AnnualCycleService` e `PlannedVsActual`, aumentando acoplamento entre módulos e quebrando ordenação/filtros por valor em SQL.
- **Criar uma tabela separada `expense_indexation_rules` desligada de `financial_entries`:** Dificultaria atomicidade por `FOR UPDATE` e edição de escopo individual (`ONLY_THIS`) em ocorrências recorrentes.

### Consequências e Mitigações
- **Positivas:** Despesas fixas comuns mantêm exatamente o mesmo fluxo sem campos extras (`amount_mode = 'FIXED'`); leitura O(1) em DRE, Caixa e 4 Saldos; isolamento multi-tenant e anti-ciclo garantidos no banco.
- **Negativas / Riscos:** Exige que toda mutação em lançamentos/recorrências/compromissos de receita invoque o propagador transacional `RevenueIndexationService`.
- **Mitigação:** Centralizar a porta `RevenueIndexationCascadePort` em todos os pontos de mutação de `financial_entries` (`LedgerService`, `RecurrenceService`, `CommitmentService`, `AnnualCycleService`, `SimulationService`).

---

## ADR-029: Motor Determinístico `RevenueIndexationEngine` em `BigInt` (`ROUND_HALF_UP`), Regra de Base por Status (`PD-02`), Cascata Atômica e Multimoeda Sem Fallback `1:1`

- **Status:** Proposto para Aprovação
- **Data:** 2026-12-03

### Contexto
Quando uma receita prevista realiza por valor diferente (horas extras, bônus, aditivo contratual, glosa ou recebimento parcial) ou é editada/cancelada, as despesas percentuais vinculadas em aberto precisam recalcular determinística e atomicamente (`RNF-055`, `RNF-056`), suportando ainda cenários raros em que receitas e despesas da mesma categoria estejam em moedas diferentes (`PD-05`).

### Decisão Adotada
1. **Aritmética Inteira em `BigInt` com `ROUND_HALF_UP`:**
   - Percentuais armazenados exclusivamente como inteiros `percentageBps` (`1..10000`, onde `30,00% = 3000`).
   - Cálculo de valor via helper existente [divideBigIntRoundHalfUp](file:///home/capgestec/projetos/Controle_Financeiro/packages/money/src/money.ts#L20): `divideBigIntRoundHalfUp(baseAmountMinor * BigInt(percentageBps), 10_000n)`.
2. **Regra de Contribuição da Receita Base por Status (`PD-02` Opção A):**
   - `PLANNED` / `PENDING` ➔ `plannedAmountMinor`;
   - `SETTLED` ➔ `settledAmountMinor`;
   - `PARTIALLY_SETTLED` ➔ `max(plannedAmountMinor, settledAmountMinor)`;
   - `CANCELLED` ➔ `0n`.
   - Para competência mensal (`RECURRENCE_RULE` e `CATEGORY`), soma a contribuição de todas as receitas elegíveis com `competence_date` dentro do mesmo `AAAA-MM` da despesa.
3. **Execução em Cascata Dentro da Mesma `TenantTransaction` e Ordem Fixa de Locks:**
   - Toda mutação em receita chama `RevenueIndexationService` na mesma transação RLS antes do `commit`. Quando um lançamento de receita muda de `competence_date` ou `category_id` (`updateEntry`), tanto o mês/categoria anterior quanto o novo são recalculados.
   - Locks `.for("update")` nas despesas indexadas afetadas são adquiridos em ordem determinística (`ORDER BY id ASC`) com DAG estrito de 2 níveis (`INCOME -> EXPENSE`), eliminando risco de deadlocks.
4. **Multimoeda Sem Fallback `1:1` (`PD-05` Opção A, `RF-091.2`):**
   - Se uma receita base possuir moeda diferente da despesa indexada, a conversão para a moeda da despesa usa `CurrencyService.resolveRateInTx` na `competence_date` da receita.
   - Caso não haja cotação disponível, **jamais** aplica razão `1:1`: aquela receita estrangeira contribui provisoriamente `0n` no somatório convertido e é retornado `FinancialWarning` (`code: "FX_RATE_MISSING"`) em linguagem humana clara indicando o par e a data faltantes.

### Alternativas Consideradas e Motivo do Descarte
- **Recálculo assíncrono em fila/background job após mutação da receita:** Criaria inconsistência eventual onde o usuário veria Saldo Comprometido ou Saldo Livre desatualizados logo após liquidar um salário (`RNF-056`).
- **Usar somente `plannedAmountMinor` na base (`PD-02` Opção B):** Exigiria ajuste manual todo mês quando o salário variasse por bônus ou horas extras.

### Consequências e Mitigações
- **Positivas:** Consistência imediata ao centavo em toda a plataforma; zero ponto flutuante; transparência total na conversão multimoeda.
- **Negativas / Riscos:** Uma categoria com muitas receitas e várias despesas indexadas na mesma competência realiza recálculo em lote na mesma transação.
- **Mitigação:** Índices compostos dedicados (`entries_ctx_idx_target_comp_idx`, `entries_ctx_cat_comp_idx`) mantendo a consulta abaixo de poucos milissegundos (`RNF-059` p95 < 400 ms).

---

## ADR-030: Imutabilidade Pós-Liquidação via `indexed_expense_divergences` (RLS Fail-Closed) e Criação de Despesa Complementar em 1 Clique

- **Status:** Proposto para Aprovação
- **Data:** 2026-12-03

### Contexto
Se o usuário já pagou a pensão ou comissão (`SETTLED` ou `PARTIALLY_SETTLED`) e posteriormente lançar uma receita extra, editar ou estornar uma receita naquela competência, o razão bancário e o valor liquidado **não** podem ser reescritos (`PD-03` Opção A, `RF-088`), mas o usuário precisa ser alertado sobre a diferença e ter flexibilidade tanto para quitar valores manuais divergentes (`PD-04` Opção A) quanto para lançar um complemento opcional pela diferença positiva.

### Decisão Adotada
1. **Congelamento Total de Despesas com Liquidação Ativa (`SETTLED` / `PARTIALLY_SETTLED`):**
   - Apenas despesas com `status IN ('PLANNED', 'PENDING')` têm `planned_amount_minor` atualizado automaticamente em cascata.
   - Se uma despesa indexada já estiver `SETTLED` ou `PARTIALLY_SETTLED` e a alteração na receita base produzir `theoreticalAmountMinor !== referenceAmountMinor` (onde `referenceAmountMinor` é `settledAmountMinor` quando `SETTLED` ou `plannedAmountMinor` quando `PARTIALLY_SETTLED`), `planned_amount_minor`, `settled_amount_minor` e `ledger_movements` permanecem **100% imutáveis**.
2. **Tabela Auditável `indexed_expense_divergences` (PostgreSQL 18 RLS Fail-Closed):**
   - Registra/atualiza exatamente uma divergência `OPEN` por despesa afetada (índice único parcial `WHERE status = 'OPEN'`) contendo `paid_amount_minor`, `previous_planned_amount_minor`, `theoretical_amount_minor` e `difference_minor`.
   - Se mudanças subsequentes na receita igualarem o teórico ao valor pago (`difference_minor = 0`), o registro `OPEN` é fechado automaticamente como `AUTO_RESOLVED`; se uma despesa `SETTLED` sofrer estorno integral voltando a `PENDING`, o alerta `OPEN` fecha como `AUTO_RESOLVED` e a despesa volta a recalcular normalmente.
   - Emite `FinancialWarning` (`INDEXED_EXPENSE_POST_PAYMENT_DIVERGENCE`) na resposta da operação que alterou a receita e alerta proativo no Dashboard Executivo (`ProactiveAlertCode`), com endpoint dedicado `POST /indexed-expenses/divergences/:divergenceId/create-complement` que cria em 1 clique uma despesa avulsa fixa `PENDING` pela diferença positiva (vinculada na mesma categoria/centro de custo e marcando a divergência como `COMPLEMENT_CREATED`).
3. **Liberdade na Liquidação (`PD-04` Opção A):**
   - A liquidação de despesa indexada preserva exatamente o fluxo já existente de `LedgerService.applySettlementInTx` (pré-sugere `remainingAmountMinor` calculado, aceita qualquer `amountMinor` informado pelo usuário mantendo `planned_amount_minor` como referência e exibindo `variance`).

### Alternativas Consideradas e Motivo do Descarte
- **Bloquear edições/adições em receitas após pagamento da despesa vinculada (`PD-03` Opção B):** Impediria registrar 13º salário, bônus ou retificações reais na conta bancária, violando a diretriz de liberdade do PO.
- **Emitir alerta efêmero apenas no toast HTTP da criação da receita:** O alerta se perderia após fechar a notificação; persistir em `indexed_expense_divergences` mantém visibilidade contínua no extrato, detalhes da despesa e painel executivo até resolução ou dispensa explícita.

### Consequências e Mitigações
- **Positivas:** Extrato bancário e `ledger_movements` permanecem 100% fiéis à realidade; controle claro de diferenças pós-pagamento com ação em 1 clique.
- **Negativas / Riscos:** Criação repetida acidental de complemento pela mesma divergência.
- **Mitigação:** Consumo da divergência sob `SELECT ... FOR UPDATE` verificando `status = 'OPEN'` e gravando `complementary_entry_id` atomicamente.

---

## ADR-031: Preservação Dinâmica de Fórmulas Percentuais em Ciclos Anuais (`annual_budget_items`), Simulador *What-If* e Fluxo de Caixa de 365 Dias

- **Status:** Proposto para Aprovação
- **Data:** 2026-12-03

### Contexto
No encerramento anual (`AnnualCycleService.prepareClosure`), despesas recorrentes comuns são sugeridas com base na média realizada ou último valor do ano encerrado (`cycle-suggestion-engine.ts`). Se uma regra recorrente indexada (ex.: `Pensão 30% sobre Salário`) for convertida em média fixa, o planejamento do ano seguinte fica incorreto sempre que o gestor projeta reajuste salarial (`RF-090.4`). Da mesma forma, o Simulador *What-If* (`ProjectionEngine`) e o Fluxo de Caixa de 365 dias precisam propagar alterações em receitas para despesas indexadas.

### Decisão Adotada
1. **Persistência da Fórmula Percentual em `annual_budget_items`:**
   - Estender `annual_budget_items` com `amount_mode`, `index_percentage_bps`, `index_target_type`, `index_base_recurrence_rule_id`, `index_base_category_id` e `index_base_subcategory_id`.
   - Em `buildNextCycleSuggestions()` ([cycle-suggestion-engine.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/domain/cycle-suggestion-engine.ts)), processar primeiro receitas/reservas e depois calcular os 12 meses sugeridos das regras indexadas aplicando `index_percentage_bps` diretamente sobre os meses projetados da regra/categoria de receita correspondente (usando razão `'REVENUE_INDEXED_FORMULA'` e explicação humana detalhada), somente nos meses com slot ativo no calendário da regra.
   - Em `AnnualCycleService.updateBudgetItem` / `addManualBudgetItem` / `deleteBudgetItem`: sempre que um item orçamentário de `INCOME` no ciclo `PLANNING` for alterado durante a revisão, recalcular atomicamente os itens orçamentários dependentes (`amount_mode = 'PERCENTAGE_OF_REVENUE'` em `PENDING_REVIEW` ou `ACCEPTED`) mantendo `suggested_amount_minor`, `confirmed_amount_minor` e `suggestion_explanation` sincronizados.
   - Na ativação do novo ciclo (`confirmCloseCycle`): materializar/ajustar primeiro receitas e em seguida executar o motor `RevenueIndexationService` para o ciclo recém-ativado.
2. **Propagação Dinâmica no Simulador *What-If* (`ProjectionEngine`):**
   - Estender `ProjectionEntryRecord` e o algoritmo puro `buildMonthlyProjections()` ([projection-engine.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/domain/projection-engine.ts)) para manter mapas simulados de receita por `entryId`, `recurrenceRuleId`, `categoryId` e `subcategoryId` após todos os ajustes (`ADD_ONE_OFF`, `ADD_RECURRENCE`, `MODIFY_RECURRENCE`, `SUSPEND_RECURRENCE`, `CATEGORY_DELTA`, `ADD_COMMITMENT`) e recomputar dinamicamente, em memória, as despesas indexadas em aberto (`PLANNED` / `PENDING`) daquele cenário simulado sem tocar o banco oficial.
3. **Projeção de Slots Virtuais no Fluxo de Caixa de 365 Dias (`CashFlowEngine`):**
   - Para meses futuros ainda sem ocorrências materializadas no horizonte de até 365 dias (`ReportingService.computeProjectedCashFlowInTx`), regras de despesa com `amount_mode = 'PERCENTAGE_OF_REVENUE'` resolvem seu valor projetado mensal combinando ocorrências de receita já materializadas com os slots virtuais das regras de receita ativas naquela mesma competência mensal.

### Alternativas Consideradas e Motivo do Descarte
- **Recalcular itens de revisão anual apenas no frontend sem persistir a fórmula em `annual_budget_items`:** Faria com que `getClosureReview`, `acceptAllBudgetItems` e `confirmCloseCycle` divergissem da tela, além de perder a explicabilidade auditada no banco.

### Consequências e Mitigações
- **Positivas:** Continuidade perfeita da regra percentual entre ciclos anuais, simulações *What-If* realistas e fluxo de caixa de 365 dias preciso além do ano corrente.
- **Negativas / Riscos:** Caso o usuário edite manualmente o valor mensal de uma despesa indexada específica na revisão (`reviewStatus = 'ADJUSTED'`), um recálculo subsequente na receita não deve sobrescrever à força a escolha explícita do gestor.
- **Mitigação:** Recalcular automaticamente apenas itens da revisão em `PENDING_REVIEW` ou `ACCEPTED`, preservando itens explicitamente marcados como `ADJUSTED` ou `EXCLUDED` (e exibindo indicação visual na UI caso queira ressincronizar com a fórmula).

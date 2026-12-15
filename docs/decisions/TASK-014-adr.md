# TASK-014 — Registros de Decisão Arquitetural (Auto-Preenchimento por Categoria/Subcategoria e Unicidade Mensal por Subcategoria)

- **Projeto:** SaaS de Gestão Financeira Multiempresa / Multicontexto
- **Demanda:** TASK-014 (Auto-Preenchimento Guiado por Categoria/Subcategoria e Regra de Unicidade Mensal por Subcategoria)
- **Data:** 2026-12-15
- **Responsável:** Solution Architect
- **Documentos Relacionados:**
  - Requisitos Aprovados: [TASK-014-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-014-requirements.md)
  - Arquitetura Etapa 11: [TASK-014-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-014-architecture.md)
  - ADRs Anteriores: [TASK-001-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-001-adr.md) a [TASK-011-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-011-adr.md)
  - Controle da Demanda: [TASK-014.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-014.md)

---

## Índice de Decisões

| ID | Título | Status | Origem / Regra Associada |
| :--- | :--- | :--- | :--- |
| **ADR-040** | Endpoint Unificado `GET /contexts/:contextId/entries/classification-prefill` com Hierarquia de Fontes (`Previsão Aberta ➔ Recorrência/Histórico`) e Regra Dual de Data (`PD-04`) | Aprovado em Arquitetura (`PD-01`, `PD-04`) | `PD-01`, `PD-04`, `RF-127`–`RF-129`, `RNF-081` |
| **ADR-041** | Unicidade Mensal por Subcategoria (`SUBCATEGORY_MONTHLY_ENTRY_EXISTS`) via `pg_advisory_xact_lock` + Guarda Transacional Multi-Módulo Preservando Legado Histórico | Aprovado em Arquitetura (`PD-02`, `PD-03`) | `PD-02`, `PD-03`, `RF-130`–`RF-133`, `RNF-082` |

---

## ADR-040: Endpoint Unificado `GET /contexts/:contextId/entries/classification-prefill` com Hierarquia de Fontes (`Previsão Aberta ➔ Recorrência/Histórico`) e Regra Dual de Data (`PD-04`)

- **Status:** Proposto conforme Decisões PO Aprovadas (`PD-01` Opção A, `PD-04` Opção A)
- **Data:** 2026-12-15

### Contexto
No fluxo anterior, `QuickEntryDrawer` apenas buscava lançamentos abertos para exibir um cartão passivo ao final do formulário, obrigando o usuário a redigitar valor, banco, forma de pagamento, centro de custo e observações — além de não aproveitar regras de recorrência nem o histórico recente quando ainda não existia lançamento gerado no mês.

### Decisão Adotada
1. **Resolução em 1 Chamada Sem N+1 (`GET /contexts/:contextId/entries/classification-prefill`):**
   - Recebe `entryKind`, `categoryId`, `subcategoryId?` e `competenceMonth` (`YYYY-MM`) sob `UnitOfWork.withTenant` e permissão `entry:read`.
   - Executa no máximo 3 consultas indexadas na mesma transação e devolve estado explícito (`state`):
     - **`SUBCATEGORY_OCCUPIED`:** quando `subcategoryId` informada já possui lançamento `SETTLED` (ou quando em modo de criação de previsão já existe lançamento ativo) no mês `YYYY-MM`, trazendo snapshot completo (`existingActiveEntry`) para exibição imediata dos botões **"Ver / Editar lançamento existente"** ou orientar outra subcategoria/`Geral`.
     - **`OPEN_FORECAST` (Prioridade 1):** quando existe previsão em aberto (`PLANNED`, `PENDING`, `PARTIALLY_SETTLED`, `OVERDUE`) compatível no mês, retornando `openPendingEntry` (e `openPendingCandidates` na raiz `Geral`) com `remainingAmountMinor`, `plannedAmountMinor`, `dueDate`, `expectedAccountId`, `expectedPaymentMethodId`, `costCenterId`, `notes` e metadados de indexação `%`.
     - **`RECURRENCE_SUGGESTION` / `HISTORY_SUGGESTION` (Prioridade 2 — `PD-01` Opção A):** quando `0` lançamentos ativos existem naquela classificação/mês, verifica regra de recorrência `ACTIVE` compatível (sugerindo `defaultAmountMinor`, conta, forma, centro de custo e vencimento nominal no mês) ou, se ausente, o último lançamento não cancelado daquela classificação (`competenceDate DESC, createdAt DESC LIMIT 1`).
     - **`NONE`:** primeira vez na classificação sem histórico nem previsão.
2. **Semântica Dual de Data (`PD-04` Opção A):**
   - O endpoint sempre retorna `dueDate` da previsão (ou calculada pela recorrência no mês) separada da data de pagamento: no frontend, se `settledNow === true`, o campo de data mantém **Hoje** para fidelidade do extrato bancário exibindo o selo *"Vencimento previsto: DD/MM/AAAA"* com botão 1-clique **`"Usar vencimento"`** e alinhando automaticamente `competenceDate` ao mês de referência da previsão; se `settledNow === false`, o campo de data assume automaticamente `dueDate`.

### Alternativas Consideradas e Motivo do Descarte
- **Fazer múltiplas chamadas separadas no frontend (`entries` + `recurrences` + `lastHistory`):** Causaria latência múltipla ao trocar categoria, condição de corrida visual entre respostas fora de ordem e lógica de prioridade duplicada no cliente.

### Consequências e Mitigações
- **Positivas:** Resposta única determinística (< 30 ms), zero risco de divergência entre frontend/backend na escolha da fonte e estabilidade de UI durante digitação (`RNF-081`).
- **Negativas / Riscos:** Respostas de requisições lentas anteriores chegarem após nova troca de categoria/subcategoria.
- **Mitigação:** No frontend, utilizar `AbortController` / token sequencial por seleção (`(entryKind, categoryId, subcategoryId, competenceMonth)`) e controle de campos editados manualmente (`userDirtyFields`) impedindo sobrescrita após interação do usuário (`RF-129.3`).

---

## ADR-041: Unicidade Mensal por Subcategoria (`SUBCATEGORY_MONTHLY_ENTRY_EXISTS`) via `pg_advisory_xact_lock` + Guarda Transacional Multi-Módulo Preservando Legado Histórico

- **Status:** Proposto conforme Decisão PO Aprovada (`PD-02` Opção A, `PD-03` Opção A)
- **Data:** 2026-12-15

### Contexto
O PO estabeleceu que cada **Subcategoria** (`subcategoryId IS NOT NULL`) deve comportar **no máximo 1 lançamento ativo** (`status <> 'CANCELLED'`) por Perfil Financeiro, Natureza e Mês de competência (`YYYY-MM`), garantindo relacionamento 1-para-1 entre orçamento/conta prevista e execução mensal (inclusive suportando múltiplos pagamentos parciais sobre esse único lançamento), enquanto **Categoria Raiz `Geral`** (`subcategoryId IS NULL`) e **Compras no Cartão de Crédito** continuam livres para múltiplos lançamentos no mês. Adicionalmente, `RF-133.2` proíbe apagar ou alterar registros históricos legados anteriores à `TASK-014` que eventualmente já possuam múltiplos lançamentos em um mesmo mês passado.

### Decisão Adotada
1. **Estratégia Atômica Sem Quebra de Legado (`pg_advisory_xact_lock` + Índice Não-Único):**
   - **Descartado `CREATE UNIQUE INDEX` direto no PostgreSQL:** Em bancos com dados prévios à `TASK-014`, múltiplos lançamentos legados na mesma subcategoria/mês fariam a migração falhar ou exigiriam expurgo de histórico (`RF-133.2`).
   - Criar na migração leve `0010_subcategory_uniqueness_and_prefill_stage11.sql` apenas o índice parcial **não-único** `entries_subcat_month_lookup_idx` sobre `(organization_id, context_id, entry_kind, subcategory_id, competence_date) WHERE subcategory_id IS NOT NULL AND status <> 'CANCELLED'` (sem alterar número de tabelas em `restore.sh`).
   - Implementar guarda compartilhada `assertSubcategoryMonthlySlotAvailableInTx(tx, params)` que, quando `subcategoryId !== null`:
     1. Adquire **`pg_advisory_xact_lock`** escopado por hash determinístico de `(organizationId, contextId, entryKind, subcategoryId, yearMonth)` — serializando inserções/edições simultâneas para a mesma vaga mensal mesmo quando há `0` linhas prévias (eliminando *phantom reads* e condições de corrida no `Cenário 10`);
     2. Consulta se já existe registro ativo (`status <> 'CANCELLED'`, excluindo `excludeEntryId`) naquela `(subcategoryId, YYYY-MM)` com `FOR UPDATE` e, havendo conflito, lança `DomainInvariantError` (`422 SUBCATEGORY_MONTHLY_ENTRY_EXISTS`) com detalhes estruturados do registro conflitante.
2. **Cobertura Completa de Todos os Pontos de Escrita e Exceções Seguras:**
   - **Aplicar a guarda em:** `LedgerService.createEntryInTx` (proibindo também `isUnplannedExtra = true` quando `subcategoryId != null`), `LedgerService.updateEntry` (ao trocar `subcategoryId`, `entryKind` ou mês de `competenceDate`), `RecurrenceService` (bloqueando criação/edição/reativação de 2ª regra `ACTIVE` sobreposta e frequências sub-mensais `DAILY`/`WEEKLY`/`BIWEEKLY_14D`/`SEMI_MONTHLY` com `subcategoryId != null`), `CommitmentService` (bloqueando frequências sub-mensais e colisão de parcelas com meses já ocupados), `SimulationService` (na promoção) e `OrganizationModuleService.mergeCategory` (ao mesclar duas subcategorias com colisão no mesmo mês).
   - **Preservar fluxos legítimos:**
     - `matchPendingEntryId` (baixa na própria entrada existente);
     - Pagamentos parciais múltiplos via `settleEntryInTx` sobre a única entrada;
     - Categoria Raiz `Geral` (`subcategoryId IS NULL`) e `CreditCardService`;
     - Antecipação de parcelas (`CommitmentService.anticipateInstallments`) preservando o mês de competência original caso o mês da liquidação já tenha parcela da mesma subcategoria;
     - Despesa complementar pós-liquidação da Etapa 8 (`RevenueIndexationService.createComplementaryAdjustment`) alocada na categoria raiz (`subcategoryId: null`) quando a subcategoria original já estiver ocupada no mês.

### Alternativas Consideradas e Motivo do Descarte
- **`CREATE UNIQUE INDEX ... WHERE created_at >= '...'` com data de corte fixa:** Embora possível, geraria falhas de banco (`23505`) caso alguma operação antiga fosse editada/reclassificada para o mesmo mês sem tratamento amigável, além de exigir tratamento duplo na aplicação; o advisory lock + índice de leitura oferece mensagem rica com metadados do lançamento existente (`id`, valor, status) e zero risco na migração de produção.
- **Permitir criação simultânea validando apenas no frontend:** Vulnerável a duplo clique, abas simultâneas e chamadas diretas de API (`RNF-082`, `Cenário 10`).

### Consequências e Mitigações
- **Positivas:** 100% imune a duplicidade concorrente, preservação total de lançamentos anteriores à `TASK-014`, suporte nativo a múltiplas liquidações parciais na subcategoria e mensagens acionáveis no frontend.
- **Negativas / Riscos:** Serialização de transações concorrentes para a exata mesma subcategoria e mês por alguns milissegundos durante `pg_advisory_xact_lock`.
- **Mitigação:** Escopo do lock restrito à chave granular `(org, ctx, kind, subcategoryId, YYYY-MM)` e duração limitada à transação curta, liberado automaticamente no commit/rollback com zero deadlocks (se múltiplas subcategorias/meses forem gravados em lote, como em `CommitmentService`, ordenar chaves antes de adquirir os locks!).

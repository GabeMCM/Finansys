# TASK-017 — Especificação de Requisitos de Produto: Ignorar Previsões (Despesa ou Recebimento que Não Ocorreu)

- **ID da Demanda:** TASK-017
- **Natureza:** Nova capacidade de gestão operacional de previsões + simplificação de fluxo (Backend + Frontend)
- **Produto:** SaaS de Gestão Financeira Multiempresa / Multicontexto (`Razão & Gestão`)
- **Status:** Aguardando Aprovação do Product Owner (PO)
- **Data:** 2026-12-24
- **Responsável:** Product Analyst
- **Documentos de Referência:**
  - Definição da Demanda: [TASK-017.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-017.md)
  - Continuidade do Projeto: [CURRENT_STATE.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/CURRENT_STATE.md)
  - Requisitos Relacionados: [TASK-016-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-016-requirements.md) (densidade visual e visibilidade de ações em desktop)

---

## 1. Mapeamento de Contexto

### 1.1. Relato do Product Owner
> *"Precisa ter como ignorar previsões para casos onde o pagamento(despesa ou recebimento) não ocorrer."*

### 1.2. Problema de Negócio Central
No cotidiano financeiro (pessoal, familiar ou empresarial), é comum existir uma **previsão** — seja manual, gerada por uma **recorrência** ou associada a um planejamento — que simplesmente **não acontece naquele mês** (por exemplo: um cliente que não contratou um serviço avulso previsto, um reembolso que não foi acionado, uma despesa eventual que deixou de existir, uma assinatura isenta em um mês específico, ou uma visita técnica cancelada).

Hoje, quando isso acontece, o usuário fica sem uma saída simples e segura:
1. Não existe um botão **"Ignorar"** no **Painel do Perfil** nem na tabela de **Lançamentos & Extrato** nem no **Drawer de Ocorrências da Recorrência** nem no aviso de previsão em aberto do **Novo Lançamento**.
2. A única alternativa parecida é **"Cancelar lançamento"**, que está escondida dentro do painel lateral de detalhes (`EntryDetailDrawer`), exige **justificativa obrigatória** de pelo menos 3 caracteres em linguagem burocrática ("Justificativa auditável"), é definitiva (**não permite desfazer/restaurar**) e **não está disponível para o perfil Operador (`OPERATOR`)**.
3. O botão de **Excluir definitivamente** (ícone de lixeira) está exposto diretamente na linha da tabela de lançamentos, induzindo o usuário ao erro: se ele **excluir** uma ocorrência recorrente que não ocorreu, **a reconciliação automática recria essa previsão depois**, fazendo a conta voltar como pendente/atrasada!
4. Previsões que não ocorreram ficam presas como **Atrasadas** ou **Pendentes**, poluindo a lista do mês, gerando alertas falsos e distorcendo o **Saldo Comprometido**, o **Saldo Livre**, o **Fluxo de Caixa**, o **Planejado vs. Realizado** e o cálculo de **despesas vinculadas a percentual sobre receita**.

### 1.3. Usuários-Alvo e Personas Beneficiadas
- **Proprietário (`OWNER`) / Gestor Financeiro (`MANAGER`):** precisa encerrar previsões que não se concretizaram sem perder rastreabilidade, mantendo o Saldo Livre, os relatórios e os alertas fiéis à realidade, e podendo restaurar em caso de clique acidental.
- **Operador (`OPERATOR`):** faz a conciliação e a baixa do dia a dia (pagar/receber contas). Hoje **não possui a permissão `entry:cancel`**, ficando impedido de limpar previsões que não ocorreram *(ponto aberto em `PD-06`)*.
- **Personalizado (`CUSTOM`):** depende das permissões explicitamente concedidas no perfil financeiro.
- **Visualizador (`VIEWER`):** nunca pode ignorar nem restaurar; apenas consulta (com clareza visual sobre o que não ocorreu).

### 1.4. Objetivos da Funcionalidade
1. Permitir marcar rapidamente (em **1 a 2 cliques**) uma previsão de **despesa ou recebimento** sem liquidação como **ignorada ("Não ocorreu")**, tanto no **Painel do Perfil** quanto em **Lançamentos & Extrato**, **Recorrências** e no fluxo de **Novo Lançamento**.
2. Garantir que a previsão ignorada **zere imediatamente seu impacto financeiro** (Saldo Comprometido, Saldo Livre, Fluxo de Caixa, DRE, Planejado vs. Realizado, Alertas, Ciclos Anuais e base de despesas indexadas) e **libere a subcategoria no mês**.
3. Em **recorrências**, ignorar **somente aquele mês/ocorrência**, sem cancelar meses futuros e **sem que a reconciliação automática recrie** a ocorrência ignorada.
4. Permitir **desfazer / restaurar** uma previsão ignorada por engano, preservando histórico de auditoria e validando invariantes de negócio (unicidade de subcategoria e ano encerrado).
5. Adotar **linguagem 100% humana** em toda a interface, sem jargões técnicos ou burocracia desnecessária.

---

## 2. Diagnóstico Real do Código Atual (O que Já Existe vs. Lacunas)

A inspeção direta do backend (`apps/api/src/`, `packages/contracts/src/`, `apps/api/drizzle/`) e do frontend (`apps/web/src/`) revelou que **grande parte da fundação financeira já reage corretamente ao status `CANCELLED`**, enquanto as lacunas concentram-se em **semântica, reversibilidade, permissões, fricção de uso e pontos de entrada na interface**.

### 2.1. Backend — Comportamento Atual Verificado

| Área / Módulo | O que JÁ existe hoje (Evidências) | Lacuna / Ponto de Atenção |
| :--- | :--- | :--- |
| **1. Status de `financial_entries`** | Status persistidos: `PLANNED`, `PENDING`, `PARTIALLY_SETTLED`, `SETTLED`, `CANCELLED` ([ledger.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/ledger.ts#L44-L64), [0001_initial_foundation.sql](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0001_initial_foundation.sql#L259-L260)). Status efetivo `OVERDUE` é calculado dinamicamente para `PLANNED`/`PENDING`/`PARTIALLY_SETTLED` com `dueDate < today` ([balance-calculator.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/domain/balance-calculator.ts#L31-L45)). | **Não existe** status `IGNORED` (nem `SKIPPED`) para lançamentos financeiros. *Precedente no próprio sistema:* agendamentos de reservas já usam `SKIPPED` e `RESERVE_SCHEDULE_SKIPPED` ([reserves.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/reserves.ts#L618), [reserve-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/reserves/application/reserve-service.ts#L2400)). |
| **2. `LedgerService.cancelEntry`** | Exige permissão `entry:cancel`, recusa se já `CANCELLED` ou se `settledAmountMinor > 0n` (pede estorno primeiro), exige motivo obrigatório (`min(3).max(500)`), valida ano encerrado (`closedCycleGuard`), grava `cancelledAt`, `cancelledByUserId`, `cancellationReason`, registra `ENTRY_CANCELLED` na auditoria e dispara recálculo de despesas indexadas se for `INCOME` ([ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L2220-L2297)). | (a) Motivo obrigatório de 3+ chars impede fluxo ágil de 1–2 cliques; (b) `OPERATOR` **não tem** `entry:cancel` ([permissions.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/permissions.ts#L111-L127)); (c) não distingue "cancelamento administrativo / regra encerrada" de "previsão que não ocorreu neste mês". |
| **3. Painel do Perfil / Saldo Comprometido / Quatro Saldos** | `computeFourBalances` considera apenas despesas `PENDING`/`PARTIALLY_SETTLED` no horizonte e `PLANNED` vencidas de `RECURRENCE`/`COMMITMENT`; `CANCELLED` já é ignorado nas consultas ([four-balances-calculator.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/reserves/domain/four-balances-calculator.ts#L45-L100), [balance-summary-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/reserves/application/balance-summary-service.ts#L292-L316)). | Se criado novo status `IGNORED`, ele também deve permanecer excluído (não deve comprometer saldo nem contar como atrasada). |
| **4. Planejado vs. Realizado** | `getPlannedVsActualReport` filtra `ne(status, "CANCELLED")` ([ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L2586-L2611)). O valor previsto **desaparece** totalmente do `Previsto` do mês. | Não há informação visível de que houve previsões ignoradas (quantidade ou valor ignorado no mês). Decisão pendente em `PD-02`. |
| **5. Fluxo de Caixa / DRE / Centros de Custo / Alertas / Ciclos Anuais / Simulação** | Todos excluem `CANCELLED`: `listEntriesForCompetenceRangeInTx` ([reporting-repository.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/reporting/infrastructure/reporting-repository.ts#L148)), `listOpenEntriesForCashFlowInTx` ([reporting-repository.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/reporting/infrastructure/reporting-repository.ts#L379-L383)), `computeEffectiveEntryDreAmount` ([dre-engine.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/reporting/domain/dre-engine.ts#L81)), alertas `ENTRY_OVERDUE`/`ENTRY_DUE_SOON` ([reporting-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/reporting/application/reporting-service.ts#L1458-L1515)), `annual-cycle-service.ts` ([197](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/annual-cycle-service.ts#L197), [1478](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/annual-cycle-service.ts#L1478)), `projection-engine.ts` ([140](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/domain/projection-engine.ts#L140)), `cycle-suggestion-engine.ts` ([176](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/domain/cycle-suggestion-engine.ts#L176), [477](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/domain/cycle-suggestion-engine.ts#L477), [519](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/domain/cycle-suggestion-engine.ts#L519)) e `simulation-service.ts` ([1089](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/simulation-service.ts#L1089)). **Detalhe positivo:** `listActiveRecurrencesInTx` monta `existingKeys` **sem excluir `CANCELLED`** ([reporting-repository.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/reporting/infrastructure/reporting-repository.ts#L434-L452)), impedindo que uma recorrência cancelada volte como projeção virtual no fluxo de caixa! | Se introduzido novo status `IGNORED`, **todos** os filtros `status <> 'CANCELLED'` (incluindo os 5 índices parciais SQL em `0005`, `0007` e `0010`) e `organization-service.ts` precisarão ser atualizados de forma consistente; e `existingKeys` no fluxo de caixa virtual **deve continuar incluindo** registros ignorados. |
| **6. Unicidade de Subcategoria e Prefill** | `findSubcategoryMonthConflictInTx` ([subcategory-uniqueness.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/subcategory-uniqueness.ts#L199)), `loadClassificationPrefillInTx` ([classification-prefill-queries.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/classification-prefill-queries.ts#L223)) e o índice `entries_subcat_month_lookup_idx` ([0010_subcategory_uniqueness_and_prefill_stage11.sql](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0010_subcategory_uniqueness_and_prefill_stage11.sql#L6-L8)) excluem `CANCELLED`. | Quando ignorada, a previsão libera o mês para um novo lançamento da mesma subcategoria. **Atenção na restauração:** se já houver outro lançamento ativo no mês em subcategoria única, restaurar a ignorada deve ser recusado com mensagem clara (ou orientar o usuário). |
| **7. Recorrências e Reconciliação** | Índice único `entries_rec_idemp_uq (recurrence_rule_id, recurrence_occurrence_key)` ([0001_initial_foundation.sql](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0001_initial_foundation.sql#L286-L288)) + `.onConflictDoNothing(...)` ([recurrence-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/recurrence-service.ts#L2496-L2505)) + `existingKeys` em `RecurrenceReconciliationService` ([309–321](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/recurrence-reconciliation-service.ts#L309-L321)) **impedem ressuscitar** uma ocorrência `CANCELLED`. Em `propagateRuleChangesToOpenEntriesInTx` ([2554](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/recurrence-service.ts#L2554)) só `PLANNED`/`PENDING` são propagadas. Em `editOccurrenceInScope` ([1495–1525](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/recurrence-service.ts#L1495-L1525)), `CANCELLED` é protegida contra edição e propagação. | (a) **Não existe** ação/endpoint `skipOccurrence` (pular/ignorar ocorrência recorrente). (b) **Risco de borda:** se o usuário **excluir** (`deleteEntry`) em vez de ignorar, a reconciliação **recria** a ocorrência. (c) **Risco de borda adicional:** em `generateForRangeInTx` ([2368–2392](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/recurrence-service.ts#L2368-L2392)), se o usuário editar posteriormente o calendário/frequência da regra gerando uma nova `recurrenceOccurrenceKey` para um mês já ignorado em subcategoria única, o check de conflito não vê a ignorada e poderia recriar o mês — a arquitetura deve prever proteção desse cenário. |
| **8. Despesas Indexadas a Receita (`PERCENTAGE_OF_REVENUE`)** | `resolveRevenueEntryBaseContributionMinor` retorna `0n` para `CANCELLED` ([revenue-indexation-engine.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/domain/revenue-indexation-engine.ts#L28-L48)). Consultas por `RECURRENCE_RULE` e `CATEGORY` filtram `ne(status, "CANCELLED")`, e a consulta por `ENTRY` carrega o registro e zera sua contribuição para `0n` ([revenue-indexation-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/revenue-indexation-service.ts#L440-L482)). Ao cancelar `INCOME`, `LedgerService.cancelEntry` dispara o recálculo em cascata ([ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L2274-L2282)). | Caso a receita base ignorada **seja restaurada**, a cascata de recálculo **também precisa ser disparada** para recompor a despesa indexada vinculada. Caso uma despesa indexada vinculada já esteja paga/parcialmente paga, ignorar a receita base pode abrir um alerta de divergência pós-pagamento — o usuário deve ser avisado com clareza. |
| **9. Parcelas / Compromissos (`CommitmentService`)** | Parcelas `CANCELLED` são desconsideradas na contagem de abertas e no saldo restante do compromisso ([commitment-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/commitment-service.ts#L283), [1017](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/commitment-service.ts#L1017), [1955](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/commitment-service.ts#L1955)). | Não há ação individual para ignorar/pular parcela (e ignorar uma parcela de financiamento/contrato normalmente não quita a dívida — apenas em casos excepcionais como perdão/isenção). Decisão pendente em `PD-05`. |
| **10. Reversibilidade (Restaurar / Reabrir)** | **Inexistente.** Não há endpoint nem serviço para restaurar um lançamento cancelado; `updateEntry` recusa explicitamente ([ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L1422-L1426)). | **Lacuna crítica:** se o usuário ignorar a previsão errada (especialmente em ação rápida de 1–2 cliques), hoje não consegue desfazer! |
| **11. Listagem de Lançamentos (`listEntries`)** | Sem filtro `status`, retorna todos os registros **incluindo** `CANCELLED` ([ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L985-L1005)). | Não há opção nativa para ocultar ignoradas por padrão na visão do dia a dia (decisão pendente em `PD-07`). |

### 2.2. Frontend — Comportamento Atual Verificado

| Tela / Componente | Como está hoje (Evidências) | Lacuna / Problema de Usabilidade |
| :--- | :--- | :--- |
| **`OverviewPage.tsx`** *(Painel do Perfil)* | Lista *"Pendências e vencimentos do mês"* ([536–748](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/overview/OverviewPage.tsx#L536-L748)) exibe apenas botões **`Pagar` / `Receber`** (e `Pagar com reserva`). A consulta `monthOpenEntries` ([134–139](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/overview/OverviewPage.tsx#L134-L139)) busca apenas `PENDING,PARTIALLY_SETTLED`, e `overdueEntries` ([130–133](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/overview/OverviewPage.tsx#L130-L133)) busca `OVERDUE`. | (a) **Não existe** botão **Ignorar** nas linhas. (b) Previsões `PLANNED` do mês ainda **a vencer** nem aparecem nessa lista até vencerem (decisão pendente em `PD-07`). |
| **`LedgerPage.tsx`** *(Lançamentos & Extrato)* | Na coluna **Ações** ([596–645](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/LedgerPage.tsx#L596-L645)) exibe `Pagar/Receber`, `Estornar` e **Excluir definitivamente (lixeira)**. Filtro de situação ([923–930](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/LedgerPage.tsx#L923-L930)) tem `Cancelado`, e em *"Todas"* mistura cancelados riscados. | (a) **Não existe** botão **Ignorar** nem **Cancelar** direto na tabela. (b) Botão de lixeira visível incentiva exclusão definitiva (que faz recorrências voltarem!). (c) Falta opção de **Restaurar** e de filtrar/ocultar ignoradas. |
| **`EntryDetailDrawer.tsx`** *(Detalhes do Lançamento)* | Único local com `Cancelar lançamento` ([297–306](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/EntryDetailDrawer.tsx#L297-L306)), no meio de até 7+ botões no rodapé. Exibe `Motivo do cancelamento:` em destaque vermelho (`semantic-expense`, [509–513](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/EntryDetailDrawer.tsx#L509-L513)). | (a) Ação pouco visível e com rótulo pesado para algo corriqueiro ("previsão que não ocorreu"). (b) Sem botão **Restaurar** quando já ignorada/cancelada. (c) Destaque vermelho sugere "erro" em vez de status neutro informativo. |
| **`EntryActionModals.tsx`** *(Modais de Ação)* | `ReasonActionModal` ([708–848](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/EntryActionModals.tsx#L708-L848)) exige `Justificativa auditável` obrigatória (`min 3 chars`), texto burocrático e botão de perigo vermelho (`danger`). | Fricção alta e linguagem técnica para ignorar uma conta/receita que simplesmente não ocorreu. |
| **`QuickEntryDrawer.tsx`** *(Novo Lançamento)* | Quando há `OPEN_FORECAST` ([2360–2450](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L2360-L2450)) ou banner de subcategoria ocupada por previsão aberta `isSubcategoryOpenDuplicateUnpaid` ([2158–2225](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L2158-L2225)), só permite dar baixa, complementar (se permitido) ou registrar extra. | Se a previsão antiga **não ocorreu** e o usuário abriu o Novo Lançamento para registrar o valor real do mês (em outro contexto/categoria ou substituindo uma previsão aberta antiga), **não consegue ignorá-la ali mesmo**. |
| **`RecurrencesPage.tsx`** *(Recorrências)* | No Drawer de **Ocorrências da recorrência** ([1132–1200](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/planning/RecurrencesPage.tsx#L1132-L1200)), cada ocorrência aberta só tem `Confirmar conta` e `Editar`. | **Não existe** botão **Ignorar este mês** (nem **Restaurar** para ocorrências já ignoradas). |
| **`CommitmentsPage.tsx`** *(Financiamentos / Parcelas)* | Exibe parcelas canceladas esmaecidas ([1145–1190](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/planning/CommitmentsPage.tsx#L1145-L1190)). | Sem ação rápida de ignorar/restaurar parcela individual. |
| **`AnnualCyclesPage.tsx`** *(Planejamento Anual)* | Gerencia metas e orçamento por categoria/mês; não exibe lançamentos individuais. | Sem necessidade de botão próprio — apenas deve refletir os totais sem as previsões ignoradas. |
| **`Badge.tsx` e `humanizeError.ts`** | `EntryStatusBadge` exibe `CANCELLED` como `"Cancelado"` ([Badge.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/ui/Badge.tsx#L142-L148)). `humanizeError.ts` traduz `ENTRY_CANCELLED` -> `"Lançamento cancelado"` ([395](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/errors/humanizeError.ts#L395)). | Faltam rótulos, ícones/badges neutros e traduções humanas para "Ignorada (não ocorreu)" e "Restaurar previsão". |

---

## 3. Decisões de Produto Pendentes para o Product Owner (`PD`)

Antes de iniciar a arquitetura técnica (`ARCHITECTURE`), o Product Owner precisa confirmar ou ajustar os pontos abaixo. Cada decisão já traz opções, consequências e a recomendação do Product Analyst.

### `PD-01` — Modelo de Estado: Novo status `IGNORED` vs. Reutilizar `CANCELLED`
- **Dúvida:** No sistema, uma previsão que "não ocorreu" deve ser um **status próprio (`IGNORED`)** ou reutilizar o status **`CANCELLED`** já existente mudando apenas o rótulo visual?
- **Opções:**
  - **Opção A — Novo status `IGNORED` (distinto de `CANCELLED`) *(Recomendada)*:**
    - *Significado claro:* `IGNORED` = previsão operacional que **não aconteceu neste mês** (ex.: assinatura isenta, visita não realizada, receita avulsa não recebida); `CANCELLED` = lançamento/regra **cancelado definitivamente** (ex.: serviço cancelado, erro de lançamento, pausa/encerramento de recorrência).
    - *Consequências positivas:* permite filtrar separadamente *"Ignoradas"* vs. *"Canceladas"*, exibir contagem/valor próprio no Planejado vs. Realizado (`PD-02`), diferenciar auditoria (`ENTRY_IGNORED` vs. `ENTRY_CANCELLED`) e aplicar tom visual neutro (cinza suave) em vez de aparência de erro/cancelamento. Alinha-se ao precedente de reservas (`SKIPPED`).
    - *Custo:* esforço técnico moderado/amplo e cuidadoso no backend (atualização dos filtros de exclusão em ~20 pontos, restrições/índices no banco e testes de regressão em todos os módulos — finanças, relatórios, recorrências, indexação e ciclos).
  - **Opção B — Reutilizar `CANCELLED` (com rótulo/copy humana e marcador de "não ocorreu"):**
    - *Consequências positivas:* impacto técnico muito menor; reaproveita automaticamente todos os filtros, índices parciais e garantias existentes de `CANCELLED` em relatórios, recorrências, unicidade e indexação.
    - *Consequências negativas:* mistura no mesmo estado casos conceitualmente diferentes (pular 1 mês vs. cancelar uma conta/regra), dificultando filtros e relatórios futuros caso não haja campo de subtipo.
- **Recomendação:** **Opção A** (novo status `IGNORED`, com **máxima semântica e clareza** para o usuário e relatórios), aceitando a **Opção B apenas** se o PO priorizar entrega mínima imediata em vez de separação histórica definitiva. *(Nota: caso o PO escolha Opção A, recomenda-se envolver o `solution-architect` com checklist completo de cobertura dos pontos `status <> 'CANCELLED'` e índices parciais).*

### `PD-02` — Impacto no `Planejado vs. Realizado` e Relatórios
- **Dúvida:** Quando uma previsão é ignorada, como ela deve aparecer no **Planejado vs. Realizado** e nos resumos do mês?
- **Opções:**
  - **Opção A — Sai do `Previsto` do mês (impacto zero) + indicador discreto de resumo *(Recomendada)*:**
    - O valor previsto da categoria/mês **não inclui** a previsão ignorada (ex.: se havia R$ 1.000 previsto e R$ 200 foi ignorado, o `Previsto` efetivo do mês passa a ser **R$ 800**, evitando falsa "economia" ou "receita frustrada" distorcendo metas e variações %).
    - Opcionalmente/discretamente, exibe-se um aviso informativo no resumo ou rodapé (ex.: *"1 previsão ignorada neste mês · R$ 200,00"*) com atalho para vê-las em `Lançamentos & Extrato`.
  - **Opção B — Sai totalmente do `Previsto` sem nenhum indicador extra:**
    - Mais simples, mas o usuário perde visibilidade rápida do que deixou de ocorrer no mês ao revisar o planejamento.
  - **Opção C — Mantém no `Previsto` original e mostra diferença negativa contra Realizado = R$ 0,00:**
    - *Não recomendada:* distorce a taxa de realização e faz o usuário achar que ainda "falta pagar/receber" ou que "sobrou orçamento".
- **Recomendação:** **Opção A** (zera o impacto no `Previsto` e na variação, mantendo visibilidade discreta em resumo/contador quando houver ≥ 1 ignorada no período).

### `PD-03` — Fluxo de Confirmação e Motivo ao Ignorar
- **Dúvida:** O usuário precisa digitar um motivo obrigatório toda vez que ignorar uma previsão?
- **Opções:**
  - **Opção A — Motivo opcional + confirmação leve em 1–2 cliques + "Desfazer" no aviso *(Recomendada)*:**
    - Ao clicar em **Ignorar** (no Painel do Perfil, Lançamentos, Recorrências ou Novo Lançamento), abre um diálogo compacto e leve (em linguagem natural: *"Ignorar esta previsão?"*, explicando em 1 linha que ela sai das pendências, do saldo comprometido e do previsto do mês, sem cancelar os próximos meses se for recorrente), com campo **"Motivo (opcional)"** e atalho opcional de motivo sugerido (ex.: *"Não ocorreu neste mês"*), além de aviso rápido após confirmar com botão **"Desfazer"**.
    - Se for **ano encerrado**, exige normalmente o motivo de alteração de ano já encerrado (mín. 5 caracteres).
  - **Opção B — Ignorar direto em 1 clique sem diálogo + botão "Desfazer" no aviso (toast):**
    - Ainda mais rápido, mas eleva risco de clique acidental em contas importantes (principalmente em lista densa ao lado de `Pagar`).
  - **Opção C — Motivo obrigatório (mín. 3 caracteres, como hoje em `cancelEntry`):**
    - *Não recomendada:* burocrático demais para a rotina diária e contraria a expectativa de agilidade.
- **Recomendação:** **Opção A** (diálogo enxuto com motivo opcional + botão **Desfazer** no aviso pós-ação).

### `PD-04` — Reabertura / Restauração de Previsão Ignorada
- **Dúvida:** É permitido **restaurar / desfazer** uma previsão ignorada por engano? Em que estado ela volta?
- **Opções:**
  - **Opção A — Sim, restaurar a qualquer momento (com validações de segurança) *(Recomendada)*:**
    - A previsão retorna ao seu **estado operacional original anterior** (`PLANNED` ou `PENDING` — voltando a aparecer como `OVERDUE`/`Atrasado` automaticamente se o vencimento já tiver passado!).
    - Validações obrigatórias antes de restaurar:
      1. Se a subcategoria for **única no mês** e já existir outro lançamento ativo naquele mês, **recusar** com explicação humana clara e atalho para ver o lançamento que está ocupando o mês.
      2. Se o ano estiver **encerrado**, exigir motivo de alteração de ano encerrado (ou negar se sem permissão `cycle:override_closed`).
      3. Se for **receita**, recalcular automaticamente eventuais **despesas indexadas a essa receita**.
      4. Se for **recorrência**, restaurar apenas aquela ocorrência (sem duplicar).
  - **Opção B — Permitir "Desfazer" apenas por alguns segundos (toast) e bloquear depois:**
    - *Não recomendada:* se o usuário perceber o engano minutos ou dias depois (ex.: o pagamento atrasado afinal ocorreu!), teria que criar um lançamento manual novo e perderia o vínculo com a recorrência original.
  - **Opção C — Irreversível:**
    - *Não recomendada.*
- **Recomendação:** **Opção A**.

### `PD-05` — Quais Tipos e Estados Podem Ser Ignorados
- **Dúvida:** A ação **"Ignorar"** deve valer apenas para previsões sem nenhum pagamento/recebimento, e como tratar **parcelas de financiamentos/compromissos (`COMMITMENT`)** e **despesas indexadas**?
- **Opções:**
  - **Opção A — Abranger Despesas e Receitas sem liquidação (`PLANNED`, `PENDING` e `OVERDUE` com valor pago/recebido = 0), incluindo recorrências e despesas indexadas; para `PARTIALLY_SETTLED`, `SETTLED` e parcelas de `COMMITMENT` aplicar regras protetivas *(Recomendada)*:**
    - `PLANNED`, `PENDING` e `OVERDUE` (com `settledAmountMinor = 0`) de **Despesa** e **Receita** (manuais, recorrentes e indexadas): **podem ser ignoradas**.
    - `SETTLED` e `PARTIALLY_SETTLED` (valor pago/recebido > 0): **bloqueadas** — mensagem clara orientando *"Desfaça o pagamento/recebimento (estorno) antes de ignorar"*. (Se o usuário realmente só pagou uma parte e o restante não vai mais ocorrer, o caminho existente é encerrar com baixa final pelo valor pago — nota informativa útil na mensagem!).
    - **Parcelas de `COMMITMENT` (financiamento/parcelamento):** **Decisão fina para o PO:** permitir ignorar individualmente (ex.: carência/isenção de 1 parcela) **com alerta extra** de que *"isso ignora apenas esta parcela do cronograma e não altera o saldo devedor com o credor nem renegocia o contrato"*, **OU** bloquear para forçar o fluxo de renegociação/cancelamento do compromisso.
  - **Opção B — Permitir apenas para `PLANNED` (não para `PENDING` nem `OVERDUE`):**
    - *Não recomendada:* no sistema, previsões recorrentes e contas do mês entram como `PENDING` no horizonte operacional e viram `OVERDUE` após o vencimento — justamente os casos mais comuns em que o usuário precisa dizer "não ocorreu"!
- **Recomendação:** **Opção A**, permitindo também ignorar **parcela individual de `COMMITMENT`** apenas com alerta explícito (ou, se o PO preferir maior rigidez contábil para dívidas parceladas, restringir `COMMITMENT` à tela de renegociação/cancelamento).

### `PD-06` — Quem Tem Permissão para Ignorar e Restaurar Previsões
- **Dúvida:** O perfil **Operador (`OPERATOR`)** deve poder ignorar/restaurar previsões em aberto (sem pagamento), ou essa ação deve continuar restrita a `OWNER`, `MANAGER` e `CUSTOM` com `entry:cancel`?
- **Contexto verificado:** Hoje `OPERATOR` tem `entry:create`, `entry:update` e `entry:settle`, mas **NÃO** tem `entry:cancel` ([permissions.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/permissions.ts#L111-L127)).
- **Opções:**
  - **Opção A — Manter restrito a quem tem `entry:cancel` (`OWNER`, `MANAGER` e `CUSTOM` autorizado):**
    - Maior controle de governança (evita que um operador apague/esconda contas a pagar sem aval do gestor), porém trava o fluxo diário do operador.
  - **Opção B — Liberar ignorar/restaurar previsões abertas (sem liquidação) também para `OPERATOR` (mantendo `entry:cancel` para cancelamento definitivo e exclusão) *(Recomendada para times operacionais ágeis; exige atenção a conflito de interesse)*:**
    - Atenção ao **conflito de interesse**: em empresas com segregação de funções, permitir que um operador esconda uma despesa/receita prevista pode reduzir visibilidade de inadimplência ou cobrança. Por isso, **toda** ação de ignorar/restaurar deve ficar auditada e visível em filtro/resumo para o gestor (`PD-02`).
  - **Opção C — Criar permissão granular específica (`entry:ignore`) ativada em `OWNER`/`MANAGER` e opcionalmente em `OPERATOR`/`CUSTOM`:**
    - Mais flexível, porém adiciona mais um item na tela de permissões da equipe.
- **Recomendação:** **Opção A** se a prioridade for **governança rígida / segregação de funções** (evitar ocultação de pendências por operador); **Opção C** (ou **Opção B** com auditoria e indicador no resumo do gestor) se o PO quiser que operadores também resolvam previsões que não ocorreram no dia a dia. *(Aguardo definição explícita do PO).*

### `PD-07` — Visibilidade Padrão em `Lançamentos & Extrato` e `PLANNED` a Vencer no `Painel do Perfil`
- **Dúvida:** (1) Na lista de `Lançamentos & Extrato` com filtro de situação em **"Todas"**, as previsões ignoradas devem ficar **ocultas por padrão** (com opção rápida para mostrar) ou **visíveis esmaecidas/riscadas**? (2) No `Painel do Perfil` (`OverviewPage`), previsões `PLANNED` do mês ainda **a vencer** também devem aparecer para permitir ignorar antes de vencer?
- **Opções:**
  - **Visibilidade em `Lançamentos & Extrato`:**
    - **A1 — Ocultar ignoradas no filtro padrão *"Ativas"* / *"Todas (exceto ignoradas)"*, com filtro dedicado *"Ignoradas (não ocorreram)"* e/ou alternador *"Mostrar ignoradas"* *(Recomendada)*:** mantém a lista operacional limpa e sem ruído visual, sem esconder nada permanentemente (e com contagem clara quando houver ignoradas no período).
    - **A2 — Exibir misturadas na tabela esmaecidas/riscadas (como ocorre hoje com `Cancelado`):** mais parecido com o comportamento atual, mas polui meses com várias exceções.
  - **Previsões `PLANNED` a vencer no `Painel do Perfil`:**
    - **B1 — Manter no `Painel do Perfil` apenas `OVERDUE`, `PENDING` e `PARTIALLY_SETTLED` (comportamento atual) e acessar `PLANNED` a vencer em `Lançamentos & Extrato` / `Recorrências`:** menor impacto na lista compacta do painel (não aumenta a poluição com contas futuras ainda não confirmadas).
    - **B2 — Incluir também `PLANNED` do mês atual na lista do `Painel do Perfil` (com badge discreto "Previsto"):** permite ignorar antecipadamente sem sair da tela inicial, mas pode encher a seção em perfis com muitas previsões manuais/anuais.
- **Recomendação:** **A1** (ocultas por padrão com atalho/filtro claro *"Mostrar ignoradas"* / *"Ignorada"*) e **B1** (ou incluir no painel apenas se o PO sentir falta de ignorar previsões `PLANNED` futuras direto da página inicial).

---

## 4. Regras de Negócio e Matriz de Autorização / Recuperação (`RN`)

> *Nota: regras marcadas com `[PD-XX]` assumem a opção recomendada acima e serão ajustadas automaticamente se o PO escolher outra opção.*

| ID | Ator | Contexto / Empresa | Recurso | Estado Atual | Ação | Resultado Esperado | Recusa / Exceção & Recuperação |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`RN-01`** | Usuário autorizado `[PD-06]` | Mesmo tenant e perfil ativo | Previsão (`EXPENSE` ou `INCOME`, manual, recorrente ou indexada) | `PLANNED`, `PENDING` ou `OVERDUE`, com valor pago/recebido `= 0` | **Ignorar previsão** | Marca como `IGNORED` `[PD-01]`, registra data/hora, autor, estado anterior e motivo opcional `[PD-03]`, grava trilha de auditoria (`ENTRY_IGNORED`), remove de pendências/alertas e zera impacto financeiro. | **403** se sem permissão no perfil; **404** se outro tenant (com evento de segurança anômalo). |
| **`RN-02`** | Qualquer ator | Mesmo perfil | Lançamento | `PARTIALLY_SETTLED` ou `SETTLED` (valor pago/recebido `> 0`) | **Ignorar previsão** | Recusada integralmente; estado e saldos inalterados. | Mensagem humana: *"Não é possível ignorar um lançamento que já possui valor pago/recebido. Desfaça o pagamento/recebimento (estorno) antes de ignorar — ou finalize com o valor já pago."* |
| **`RN-03`** | Qualquer ator | Mesmo perfil | Lançamento | `IGNORED` | **Ignorar novamente** | Operação idempotente/recusa amigável sem duplicar auditoria de mudança inexistente nem erro técnico. | Mensagem: *"Esta previsão já está marcada como ignorada."* (interface oculta o botão Ignorar e exibe **Restaurar**). |
| **`RN-04`** | Usuário autorizado | Mesmo perfil | Lançamento em **ano encerrado** | `PLANNED`, `PENDING` ou `OVERDUE` (sem liquidação) ou `IGNORED` | **Ignorar** ou **Restaurar** | Exige permissão `cycle:override_closed` e motivo de alteração em ano já encerrado (mín. 5 caracteres), auditado em trilha própria. | **403/422** se sem permissão ou sem motivo; UI exibe campo de motivo de ano encerrado (fluxo já existente em modais). |
| **`RN-05`** | Usuário autorizado | Mesmo perfil | Ocorrência de **recorrência** (`RECURRENCE`) | `PLANNED`, `PENDING` ou `OVERDUE` (sem liquidação) | **Ignorar apenas este mês** | Marca **apenas** aquela ocorrência como `IGNORED`. Meses anteriores e futuros não são alterados. A regra permanece `ACTIVE`. A reconciliação automática, geração manual, retomada e propagação de série **não recriam** nem reativam essa ocorrência (nem no fluxo de caixa virtual). | Se o usuário clicar em **Excluir definitivamente**, deve ver alerta explicando que excluir uma recorrência permite que ela seja recriada depois, sugerindo **Ignorar** em vez de excluir! |
| **`RN-06`** | Usuário autorizado | Mesmo perfil | Previsão de subcategoria **única no mês** (`allowMultipleMonthlyEntries = false`) | `IGNORED` | Novo lançamento ativo na mesma subcategoria e mês | **Permitido:** a previsão ignorada não ocupa o slot mensal nem bloqueia o `QuickEntryDrawer`. | Ao tentar **restaurar** a previsão ignorada enquanto o novo lançamento estiver ativo, recusa conforme `RN-09`. |
| **`RN-07`** | Usuário autorizado | Mesmo perfil | Receita (`INCOME`) base de **despesa indexada** (`PERCENTAGE_OF_REVENUE`) | `PLANNED`, `PENDING` ou `OVERDUE` (sem liquidação) | **Ignorar receita** | Contribuição dessa receita cai para `0n` no cálculo da base. Despesas indexadas em aberto no mês são recalculadas automaticamente (podendo cair para `0` / *"Aguardando receita base"*). | Se houver despesa indexada **já paga/parcialmente paga**, o sistema **não altera** o valor pago e emite alerta explicável de divergência pós-pagamento (com opção de revisar ou silenciar). |
| **`RN-08`** | Usuário autorizado `[PD-06]` | Mesmo perfil | Previsão | `IGNORED` | **Restaurar previsão** `[PD-04]` | Volta ao estado anterior salvo (`PLANNED` ou `PENDING`; exibe como `OVERDUE` se `dueDate < hoje`). Recalcula despesas indexadas se for `INCOME`. Registra `ENTRY_RESTORED` na auditoria. Volta a impactar saldos/relatórios conforme o status restaurado. | Recusa se ano encerrado sem override (`RN-04`) ou se conflitar com subcategoria única (`RN-09`). |
| **`RN-09`** | Usuário autorizado | Mesmo perfil | Previsão de subcategoria única no mês | `IGNORED` | **Restaurar previsão** quando já existe lançamento ativo no mesmo mês | **Recusa** para preservar a regra de unicidade mensal; previsão permanece `IGNORED`. | Mensagem humana indicando o lançamento que ocupa o mês (status e valor) e orientando a editar/estornar/ignorar o outro lançamento antes de restaurar. |
| **`RN-10`** | Usuário autorizado | Mesmo perfil | Previsão | `IGNORED` | Editar valor/data, dar baixa (`settle`), confirmar como `PENDING`, anexar arquivo | **Recusado** enquanto estiver ignorada. | Orientação clara na UI: *"Restaure esta previsão para editar, anexar comprovantes ou registrar o pagamento/recebimento."* |
| **`RN-11`** | Sistema (cálculos e relatórios) | Mesmo perfil ou consolidado | `Saldo Comprometido`, `Saldo Livre`, `Planejado vs. Realizado`, `Fluxo de Caixa`, `DRE`, `Centros de Custo`, `Ciclos Anuais`, `Alertas`, `Simulações` | Previsão `IGNORED` | Consultar/calcular indicadores | Contribuição financeira = **`0n`** (exatamente zero em BigInt). Não dispara alertas `ENTRY_OVERDUE`/`ENTRY_DUE_SOON`. Não entra como projeção virtual de recorrência. No Planejado vs. Realizado `[PD-02]`, sai do `Previsto` e aparece apenas no resumo informativo de ignoradas. | N/A — invariante determinística. |
| **`RN-12`** | Usuário autorizado | Mesmo perfil | Parcela de `COMMITMENT` (financiamento/parcelamento) | `PLANNED`, `PENDING` ou `OVERDUE` (sem liquidação) | **Ignorar parcela** `[PD-05]` | Se permitido pelo PO: marca apenas aquela parcela como `IGNORED`, reduz saldo restante/contagem aberta do compromisso no app, mas exibe aviso explícito de que não altera o contrato externo. Não desloca datas das demais parcelas. | Se o PO optar por bloquear `COMMITMENT`, exibe mensagem orientando usar **Renegociar** ou **Cancelar compromisso**. |

### Conflitos de Interesse, Prazos e Responsáveis por Pendências
- **Conflito de interesse (segregação de funções):** em contextos empresariais com múltiplos membros, um usuário que ignora contas a pagar ou receitas previstas reduz visibilidade imediata de obrigações e cobranças. Mitigação: trilha de auditoria imutável (quem ignorou, quando, estado anterior e motivo), indicador resumido no período `[PD-02]`, filtro dedicado *"Ignoradas"* e decisão explícita sobre o perfil `OPERATOR` em `PD-06`.
- **Prazos operacionais:** não há prazo automático de expiração para uma previsão ignorada (ela permanece ignorada até que alguém restaure manualmente). Uma previsão ignorada não recebe mais alertas de vencimento nem aparece como atrasada.
- **Quem assume pendências após restauração:** ao restaurar uma previsão cujo vencimento já passou, ela volta imediatamente a aparecer em **"Atrasadas"** no Painel do Perfil e nos alertas do gestor/responsável do perfil.

---

## 5. Requisitos Funcionais (`RF`)

### 5.1. Regras de Domínio e Backend

- **`RF-001` — Ignorar Previsão (Despesa ou Receita):**
  O sistema deve permitir ignorar qualquer previsão de `EXPENSE` ou `INCOME` nos estados `PLANNED`, `PENDING` ou `OVERDUE` com valor liquidado igual a zero (`settledAmountMinor = 0`), registrando:
  - novo status `IGNORED` `[PD-01]`;
  - estado anterior (`PLANNED` ou `PENDING`) para restauração fiel `[PD-04]`;
  - data/hora da ação, usuário responsável e **motivo opcional** (texto curto, até 500 caracteres) `[PD-03]`;
  - preservação integral dos valores originais planejados (`plannedAmountMinor`), datas, categoria, subcategoria, centro de custo, conta/forma prevista e vínculo de recorrência ou compromisso.

- **`RF-002` — Recusas e Proteções de Integridade:**
  O sistema deve impedir ignorar:
  - lançamentos com liquidação parcial ou total (`PARTIALLY_SETTLED`, `SETTLED`, ou qualquer `settledAmountMinor > 0`);
  - lançamentos já `CANCELLED` (mantidos separados de `IGNORED` caso `PD-01 = A`) ou já `IGNORED`;
  - registros de ano encerrado sem permissão `cycle:override_closed` e sem motivo mínimo de 5 caracteres;
  - registros de outro tenant/organização ou sem permissão no perfil financeiro `[PD-06]`.

- **`RF-003` — Restaurar / Desfazer Previsão Ignorada:**
  O sistema deve permitir restaurar uma previsão `IGNORED` para seu estado operacional anterior (`PLANNED` ou `PENDING`; calculando `OVERDUE` automaticamente se a data de vencimento já tiver passado), respeitando:
  - unicidade mensal de subcategoria (`RN-09`);
  - proteção de ano encerrado (`RN-04`);
  - recálculo automático de despesas indexadas se for uma receita (`INCOME`);
  - preservação de vínculo com regra de recorrência/compromisso (sem criar cópias);
  - registro de auditoria (`ENTRY_RESTORED`) com estado antes/depois e eventual histórico de que já foi ignorada e restaurada.

- **`RF-004` — Isolamento de Recorrências e Proteção contra Recriação:**
  Ao ignorar uma ocorrência vinculada a uma regra de recorrência:
  - apenas aquela ocorrência é afetada; ocorrências anteriores, futuras e o status `ACTIVE` da regra permanecem inalterados;
  - `RecurrenceReconciliationService`, geração manual de ocorrências, retomada de regra pausada e projeção virtual do Fluxo de Caixa **nunca devem recriar** nem reexibir a ocorrência ignorada;
  - alterações de escopo *"Esta e futuras"* ou *"Toda a regra"* **não devem** reativar nem alterar ocorrências `IGNORED`;
  - **caso de borda obrigatório:** se a regra recorrente tiver seu calendário/frequência alterado posteriormente, o sistema não deve ressuscitar automaticamente um mês que já possui ocorrência ignorada (quando identificável pela regra/competência em subcategoria única).

- **`RF-005` — Impacto Financeiro Zero em Todos os Cálculos e Relatórios:**
  Previsões `IGNORED` devem ter contribuição exatamente igual a `0n` (zero) em:
  - **Quatro Saldos:** Saldo Bancário, Saldo Reservado, **Saldo Comprometido** e **Saldo Livre**;
  - **Planejado vs. Realizado** `[PD-02]`: excluídas do `Previsto` do mês e da variação percentual, retornando (ou permitindo consultar) resumo informativo de quantidade e soma ignorada no período por moeda;
  - **Fluxo de Caixa** (realizado e projetado, inclusive sem projeção virtual da recorrência);
  - **DRE** (ambos os regimes) e **Distribuição por Centro de Custo**;
  - **Alertas** (`ENTRY_OVERDUE`, `ENTRY_DUE_SOON`);
  - **Ciclos Anuais** (planejado/realizado/sugestões) e **Simulador de Projeções**.

- **`RF-006` — Liberação da Unicidade de Subcategoria e Prefill:**
  Uma previsão `IGNORED`:
  - **não** ocupa a trava mensal da subcategoria única (`allowMultipleMonthlyEntries = false`);
  - **não** aparece como `OPEN_FORECAST` nem como `SUBCATEGORY_OCCUPIED` no auto-preenchimento do `Novo Lançamento`;
  - **não** é usada como referência de valor/conta no histórico (`HISTORY_SUGGESTION`).

- **`RF-007` — Cascata em Despesas Indexadas a Receita:**
  - Ignorar uma `INCOME` vinculada (por `ENTRY`, `RECURRENCE_RULE` ou `CATEGORY`) zera sua contribuição na base e recalcula automaticamente despesas indexadas em aberto do mesmo mês (exibindo *"Aguardando receita base"* se a base chegar a zero).
  - Se houver despesa indexada vinculada já paga ou parcialmente paga, mantém o pagamento imutável e emite alerta de divergência pós-pagamento.
  - Restaurar a `INCOME` refaz o recálculo em cascata na direção inversa.
  - Ignorar uma **despesa** indexada em aberto (sem pagamento) é permitido normalmente sem afetar a receita base.

- **`RF-008` — Listagem, Filtros e Exportação CSV:**
  - A listagem de lançamentos deve aceitar `IGNORED` como valor de filtro de situação, além de suportar ocultar ignoradas por padrão na visão operacional `[PD-07]`.
  - A exportação CSV de `Lançamentos & Extrato` deve rotular claramente como `"Ignorada (não ocorreu)"` (em vez de `"Cancelado"`), sem incluir ignoradas nos totais líquidos financeiros do filtro.

- **`RF-009` — Diferenciação Clara entre Ignorar e Excluir Definitivamente:**
  Sempre que o usuário acionar **"Excluir definitivamente"** em um lançamento que **pertence a uma recorrência** ou é uma previsão aberta, o diálogo de confirmação deve explicar de forma simples: *"Excluir apaga este registro (e se for recorrente, ele pode ser recriado automaticamente). Se o pagamento apenas não aconteceu neste mês, prefira **Ignorar**."* — oferecendo botão direto para **"Ignorar em vez de excluir"**.

### 5.2. Experiência e Interface (Frontend)

- **`RF-010` — Ação Rápida no `Painel do Perfil` (`OverviewPage`):**
  Na seção **"Pendências e vencimentos do mês"**, cada linha de previsão sem liquidação (`settledAmountMinor = 0`) deve oferecer ação rápida **Ignorar** (discreta, secundária em relação a `Pagar`/`Receber`, com boa área de clique e sem parecer erro/exclusão).
  - Ao confirmar `[PD-03]`, a linha some imediatamente da lista, o aviso de `atrasadas` é atualizado, os **Quatro Saldos** (`Saldo Comprometido` / `Saldo Livre`) e o resumo **Planejado vs. Realizado** são atualizados, e surge notificação temporária com botão **"Desfazer"** (`restore`).
  - Se a previsão for `PARTIALLY_SETTLED` (valor pago > 0), o botão **Ignorar** não deve ser clicável (ou não deve ser exibido).

- **`RF-011` — Gestão Completa em `Lançamentos & Extrato` (`LedgerPage` e `EntryDetailDrawer`):**
  - Na tabela de **Lançamentos**, adicionar ação rápida **Ignorar** para linhas elegíveis (`settledAmountMinor = 0` e status aberto) — priorizando `Ignorar` sobre a lixeira (**Excluir definitivamente**), que pode permanecer no menu/detalhe ou com menor destaque visual para evitar clique acidental.
  - Para linhas `IGNORED`, exibir badge neutro (ex.: **"Ignorada"** ou **"Não ocorreu"**), texto suavizado sem tom vermelho de erro, e ação **Restaurar**.
  - No filtro **Situação**, adicionar a opção **"Ignorada (não ocorreu)"** e aplicar a política de visibilidade padrão aprovada em `PD-07` (ex.: alternador *"Mostrar ignoradas"* ou opção padrão *"Ativas (sem ignoradas)"* com contagem discreta quando houver ignoradas no período).
  - No **`EntryDetailDrawer`**, oferecer:
    - botão **"Ignorar previsão"** (quando elegível, separado de **"Cancelar lançamento"** se `PD-01 = A`);
    - bloco neutro informativo quando `IGNORED`, exibindo *"Ignorada em [data] por [usuário]"* + motivo (se informado) e botão **"Restaurar previsão"**;
    - manter organização compacta do rodapé compatível com telas de desktop menores ([TASK-016-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-016-requirements.md)).

- **`RF-012` — Atalho no `Novo Lançamento` (`QuickEntryDrawer`):**
  Quando o usuário selecionar uma categoria/subcategoria e o sistema encontrar previsão(ões) em aberto no mês (`OPEN_FORECAST`) ou o banner de subcategoria ocupada por previsão não paga (`isSubcategoryOpenDuplicateUnpaid`), deve existir um botão/link **"Ignorar esta previsão"** (visível apenas se o usuário tiver permissão e a previsão tiver `settledAmountMinor = 0`), que após confirmação leve atualiza o estado do formulário imediatamente (liberando a subcategoria no mês ou removendo o candidato da lista de baixa!).

- **`RF-013` — Ação no Drawer de Ocorrências em `Recorrências` (`RecurrencesPage`):**
  No painel **"Ocorrências da recorrência"**:
  - cada ocorrência aberta sem pagamento (`PLANNED`, `PENDING` ou `OVERDUE`) deve oferecer ação **"Ignorar mês"** (com explicação clara no diálogo: *"Ignora apenas [mês/ano]. Os próximos meses da recorrência continuam normalmente."*);
  - cada ocorrência já `IGNORED` deve exibir badge neutro **"Ignorada"** e ação **"Restaurar mês"**.

- **`RF-014` — Linguagem 100% Humana e Ajuda Contextual:**
  - Nenhuma mensagem, badge, modal, toast, erro ou dica pode expor códigos internos (`IGNORED`, `CANCELLED`, `ENTRY_IGNORED`, `SUBCATEGORY_MONTHLY_ENTRY_EXISTS`, etc.).
  - O catálogo de erros e auditoria (`humanizeError.ts`) deve traduzir os novos códigos e eventos para português brasileiro natural (ex.: *"Previsão ignorada (não ocorreu)"*, *"Previsão restaurada"*, *"Não é possível ignorar porque já houve pagamento registrado."*).
  - Rótulos recomendados:
    - Ação rápida: **"Ignorar"** (com `aria-label` acessível: *"Ignorar previsão [descrição]"*)
    - Em recorrências: **"Ignorar mês"** / **"Restaurar mês"**
    - Badge: **"Ignorada"** (tooltip/subtítulo: *"Não ocorreu neste mês"*)
    - Ação de reversão: **"Restaurar"** / **"Desfazer"** (no aviso temporário logo após ignorar)

---

## 6. Requisitos Não Funcionais (`RNF`)

- **`RNF-001` — Precisão Financeira Absoluta (BigInt):** todos os cálculos impactados por ignorar/restaurar (Saldo Comprometido, Saldo Livre, Planejado vs. Realizado, base de despesas indexadas e totais do mês) devem manter aritmética exata em unidade mínima inteira (`BigInt`), com contribuição exatamente `0n` para previsões ignoradas (zero uso de ponto flutuante).
- **`RNF-002` — Atomicidade, Concorrência e Idempotência:** ignorar e restaurar devem ocorrer em transação única (atualização de status + auditoria + eventual recálculo em cascata de despesas indexadas + lock de subcategoria mensal na restauração), evitando condições de corrida em duplo clique ou duas abas abertas. Cliques repetidos em ignorar não geram estado inconsistente nem duplicam alertas.
- **`RNF-003` — Isolamento Multiempresa e Multicontexto:** toda leitura/ação respeita estritamente `organization_id` e `context_id` (fail-closed com auditoria de tentativa anômala).
- **`RNF-004` — Tempo de Resposta:** ignorar ou restaurar uma previsão (incluindo recálculo imediato em cascata de despesas indexadas e atualização de indicadores na tela) deve concluir em `< 500 ms` (p95) em condições normais; atualização de listas e saldos na UI deve ocorrer sem recarregar a página inteira.
- **`RNF-005` — Ergonomia e Responsividade em Desktop e Mobile:** botões de ação rápida (`Ignorar`, `Restaurar`) e diálogo enxuto de confirmação devem respeitar altura útil reduzida em notebooks (compatível com `TASK-016`), nunca esconder o botão de confirmar/voltar e permanecer utilizáveis por toque em telas móveis (`>= 320px`, sem sobrepor valores monetários).
- **`RNF-006` — Acessibilidade:** botões com `aria-label` descritivo contendo o título da previsão, foco gerenciado nos diálogos (`Esc` fecha sem ignorar), contraste mínimo AA para o badge neutro **"Ignorada"**, e não depender apenas de cor para diferenciar `Ignorada` de `Realizado`/`Atrasado`.
- **`RNF-007` — Auditoria Completa:** toda ação de ignorar ou restaurar deve gravar autor, data/hora, perfil financeiro, estado anterior/posterior, motivo (quando fornecido) e eventual motivo de ano encerrado.
- **`RNF-008` — Compatibilidade Retroativa:** nenhum lançamento `CANCELLED` existente no banco deve ser alterado silenciosamente ou perdido; migrações (caso `PD-01 = A`) devem ser estritamente aditivas e reversíveis sem downtime ou corrupção de histórico.

---

## 7. Premissas, Riscos, Dependências e Fora de Escopo

### 7.1. Premissas
1. Previsões **sem pagamento/recebimento** que não ocorreram nunca geram `ledger_movements` (portanto não tocam no extrato bancário nem no saldo real das contas).
2. A data/hora de referência para definir se uma previsão restaurada volta como `OVERDUE` é o dia civil atual no fuso horário do perfil financeiro (`context.timezone`).
3. Uma ocorrência recorrente ignorada mantém seu registro lógico (`recurrence_rule_id`, `recurrence_occurrence_key`) — é essa persistência que impede sua recriação pela reconciliação.

### 7.2. Riscos e Mitigações
| Risco | Impacto | Mitigação |
| :--- | :--- | :--- |
| **Se `PD-01 = A`, algum filtro legado esquecer de excluir `IGNORED`** | Previsão ignorada "vazar" no DRE, Fluxo de Caixa, Ciclo Anual, Alertas ou Simulação | Exigir levantamento exaustivo em arquitetura e suíte de testes de integração cobrindo todos os relatórios/serviços com uma previsão `IGNORED` presente no banco. |
| **Clique acidental em `Ignorar` ao lado de `Pagar` no Painel do Perfil** | Conta real deixar de ser paga no prazo | Separação visual clara (`Ignorar` secundário/discreto, `Pagar` primário), diálogo leve de confirmação `[PD-03]` e botão **Desfazer** / **Restaurar** a qualquer momento `[PD-04]`. |
| **Usuário continuar clicando na lixeira (`Excluir`) em recorrências** | Ocorrência voltar a aparecer após reconciliação | Reduzir destaque da lixeira na linha, priorizar **Ignorar**, e alertar dentro do modal de exclusão oferecendo **Ignorar em vez de excluir** (`RF-009`). |
| **Alteração de calendário da recorrência recriar mês ignorado** | Quebra da expectativa do usuário ("mas eu já ignorei esse mês!") | Documentado em `RF-004` para tratamento dedicado pelo `solution-architect`. |
| **Ignorar receita base com despesa indexada já paga** | Dúvida do usuário sobre o que fazer com a diferença | Mensagem explicativa clara + alerta de divergência pós-pagamento já existente (`RF-007`). |
| **Ocultar pendência indevidamente por perfil operacional** | Perda de controle de inadimplência/pagamentos | Auditoria completa, indicador discreto de ignoradas no mês `[PD-02]` e decisão explícita de permissão `[PD-06]`. |

### 7.3. Dependências
- **Aprovação das decisões `PD-01` a `PD-07`** pelo Product Owner antes da etapa de arquitetura.
- **Alinhamento visual com `TASK-016`** (rodapé compacto de `EntryDetailDrawer`, modais sem corte em notebooks, notificações sem cobrir botões inferiores).
- *(Opcional sob demanda)* Caso o PO identifique dúvidas terminológicas entre *Ignorar*, *Pular* e *Cancelar* entre áreas contábeis/financeiras, o `domain-modeler` pode ser consultado rapidamente para consolidar o glossário oficial; e se houver aprovação em duas etapas (operador sugere ignorar -> gestor aprova), encaminhar ao `business-process-analyst`. **Por padrão, não há fluxo interdepartamental multi-aprovação nesta demanda.**

### 7.4. Explicitamente Fora de Escopo (Nesta Tarefa)
- Ignorar **faturas de cartão de crédito** ou compras individuais no cartão (regra de negócio distinta ligada a limite e fechamento bancário).
- Ignorar **depósitos programados de reservas** (já existe ação própria `SKIPPED` / *"Pular mês"* em `ReservesPage`).
- **Ação em lote** ("ignorar várias previsões selecionadas de uma vez") — pode ser avaliada em demanda futura se houver volume alto.
- **Ignorar parcialmente** o saldo restante de um lançamento `PARTIALLY_SETTLED` (já atendido hoje pelo modo de baixa `FINAL` pelo valor efetivamente pago/recebido).
- **Fluxo de aprovação** em duas etapas (solicitar ignorar -> gestor aprovar).
- **Auto-ignorar** previsões vencidas após X dias sem ação do usuário.

---

## 8. Critérios de Aceitação (Gherkin)

```gherkin
Cenário 1: Ignorar despesa prevista em aberto pelo Painel do Perfil
  Dado que estou no Painel do Perfil de uma conta empresarial com permissão para ignorar previsões
  E existe uma despesa prevista "Visita técnica eventual" no valor de R$ 500,00 com status "Atrasado" e zero valor pago
  E o Saldo Comprometido atual inclui esses R$ 500,00
  Quando clico em "Ignorar" nessa linha e confirmo no diálogo sem preencher motivo obrigatório
  Então a previsão deixa de aparecer na lista "Pendências e vencimentos do mês"
  E o Saldo Comprometido reduz exatamente em R$ 500,00 e o Saldo Livre aumenta exatamente em R$ 500,00
  E o contador de atrasadas diminui em 1
  E aparece uma confirmação amigável com opção "Desfazer"
  E nenhum código técnico é exibido na interface

Cenário 2: Ignorar recebimento previsto e zerar impacto em relatórios e alertas
  Dado que existe uma receita prevista "Consultoria avulsa" no valor de R$ 2.000,00 para o mês corrente sem recebimento registrado
  Quando ignoro essa previsão
  Então o valor de R$ 2.000,00 deixa de compor o "Previsto" de receitas no Planejado vs. Realizado do mês
  E o resumo exibe discretamente "1 previsão ignorada neste mês (R$ 2.000,00)"
  E a receita não entra no Fluxo de Caixa projetado, na DRE nem nos alertas de atraso/vencimento
  E no CSV exportado a situação aparece como "Ignorada (não ocorreu)"

Cenário 3: Ignorar apenas uma ocorrência de recorrência sem afetar próximos meses nem recriar na reconciliação
  Dado que existe uma regra de recorrência mensal ativa "Manutenção predial" com ocorrências em março, abril e maio
  Quando abro o painel de ocorrências dessa recorrência e clico em "Ignorar mês" na ocorrência de abril
  Então apenas a ocorrência de abril fica com status "Ignorada"
  E as ocorrências de março e maio permanecem inalteradas e a regra continua "Ativa"
  E quando a reconciliação automática ou a geração manual de ocorrências do ano é executada
  Então a ocorrência de abril NÃO é recriada e continua marcada como "Ignorada"
  E o Fluxo de Caixa projetado NÃO projeta virtualmente abril para essa recorrência

Cenário 4: Restaurar uma previsão ignorada por engano (caminho de recuperação)
  Dado que uma despesa recorrente vencida no mês passado foi marcada como "Ignorada" por engano
  E a subcategoria no mês não possui outro lançamento ativo
  Quando clico em "Restaurar" na previsão ignorada (ou em "Desfazer" logo após ignorar)
  Então ela volta ao estado operacional original e reaparece como "Atrasada"
  E volta a compor o Saldo Comprometido, o Previsto do mês e os alertas
  E o histórico de auditoria registra tanto a ação de ignorar quanto a restauração

Cenário 5: Liberar subcategoria única no mês ao ignorar e impedir restauração conflitante
  Dado que a subcategoria "Internet" permite apenas 1 lançamento ativo por mês
  E existe uma previsão aberta "Internet" de R$ 150,00 em outubro
  Quando ignoro essa previsão de R$ 150,00
  Então consigo abrir "Novo Lançamento" e registrar uma nova despesa "Internet" de R$ 180,00 em outubro sem bloqueio
  E quando posteriormente tento clicar em "Restaurar" na previsão ignorada de R$ 150,00
  Então o sistema recusa a restauração com mensagem em linguagem natural informando que já existe um lançamento ativo em "Internet" neste mês (com status e valor)
  E a previsão de R$ 150,00 permanece "Ignorada"

Cenário 6: Ignorar receita base de despesa indexada a percentual sobre receita
  Dado que existe uma receita prevista de R$ 10.000,00 no mês e uma despesa vinculada a 10% dessa receita (R$ 1.000,00) ainda em aberto
  Quando ignoro a receita de R$ 10.000,00
  Então a despesa vinculada é recalculada automaticamente para R$ 0,00 com o aviso "Aguardando receita base"
  E se a despesa vinculada já tivesse sido paga anteriormente, o valor pago permanece intacto e é exibido alerta de divergência pós-pagamento
  E se eu restaurar a receita de R$ 10.000,00, a despesa em aberto volta automaticamente para R$ 1.000,00

Cenário 7: Ignorar previsão diretamente a partir do aviso no Novo Lançamento
  Dado que abro "Novo Lançamento" e seleciono uma subcategoria única que já possui uma previsão aberta antiga do mês que não ocorreu
  Quando visualizo o aviso de previsão em aberto no formulário
  Então encontro a opção "Ignorar esta previsão" (desde que tenha permissão e não haja pagamento registrado)
  E ao confirmar, o aviso desaparece imediatamente e o formulário fica liberado para continuar o novo lançamento

Cenário 8: Recusar ignorar lançamento com pagamento parcial ou total
  Dado que existe uma despesa com status "Parcialmente pago" ou "Realizado" (valor pago > R$ 0,00)
  Quando o usuário tenta ignorar esse lançamento (inclusive por chamada direta à API)
  Então a ação é recusada e nenhum saldo ou movimento bancário é alterado
  E a mensagem orienta desfazer o pagamento (estorno) antes de ignorar ou finalizar com o valor já pago

Cenário 9: Proteger ano encerrado e isolamento de permissões/tenant
  Dado que uma previsão pertence a um ano já encerrado
  Quando um usuário com permissão de alteração excepcional tenta ignorá-la ou restaurá-la
  Então o sistema exige o motivo de alteração em ano já encerrado (mín. 5 caracteres) e grava auditoria
  E quando um usuário "Visualizador" (ou de outro perfil/organização sem permissão) tenta ignorar ou restaurar
  Então a interface não exibe o botão e a API recusa com proteção fail-closed

Cenário 10: Alertar diferença entre Excluir e Ignorar em ocorrências recorrentes
  Dado que uma previsão em aberto pertence a uma recorrência ativa
  Quando o usuário clica em "Excluir definitivamente"
  Então o modal de confirmação alerta em linguagem simples que excluir pode fazer a previsão voltar automaticamente na reconciliação
  E oferece botão direto "Ignorar em vez de excluir"
```

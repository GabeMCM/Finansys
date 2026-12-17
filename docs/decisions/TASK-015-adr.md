# Architecture Decision Records — TASK-015

**Task:** [TASK-015](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-015.md)  
**Requisitos:** [TASK-015-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-015-requirements.md)  
**Arquitetura:** [TASK-015-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-015-architecture.md)  
**Data:** 2026-12-17  
**Status:** Proposto para Aprovação Humana (`WAITING_APPROVAL`)

---

## ADR-042 — Materialização Idempotente de Recorrências em Edição, Ativação de Ciclo e Reconciliação de Produção (`BUG-01`)

### Contexto
Em produção, uma regra recorrente ativa (`status = 'ACTIVE'`, ex.: `Despesas Pessoais · Mesada` na organização/contexto `Pais` da usuária `aline`, ID `01a28199-dba2-71c9-b438-65c38c531e3e`, `EXPENSE`, `MONTHLY`, `nominal_day = 1`, `start_date = 2026-12-01`, `default_amount_minor = 50000`) permaneceu com `0` ocorrências geradas nos ciclos existentes (`2026` `ACTIVE`, `2027` `PLANNING`). A análise da base de código revelou três lacunas estruturais:

1. `RecurrenceService.updateRecurrence` ([recurrence-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/recurrence-service.ts)) executava exclusivamente `propagateRuleChangesToOpenEntriesInTx` sobre lançamentos já existentes e jamais invocava a materialização de ocorrências faltantes no(s) ciclo(s) ativo(s) quando a regra não possuía lançamentos ou quando parâmetros de vigência/calendário/classificação (`startDate`, `endDate`, `frequency`, `nominalDay`, `categoryId`, `subcategoryId`) eram corrigidos.
2. `propagateRuleChangesToOpenEntriesInTx` não atualizava `dueDate`/`competenceDate` nem removia ocorrências futuras não liquidadas fora da nova janela caso o calendário ou `endDate` fossem reajustados antes da liquidação.
3. `AnnualCycleService.confirmCloseCycle` ([annual-cycle-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/annual-cycle-service.ts)) materializava apenas os itens presentes em `reviewItems` (`sourceType === "RECURRENCE_SUGGESTION"`), omitindo regras `ACTIVE` criadas ou reativadas entre `prepareClosure` e `confirmCloseCycle`.

Além disso, os registros históricos afetados em produção exigem reconciliação automática e re-executável sem risco de duplicação ou recriação de ocorrências canceladas.

### Decisão
Adotar materialização idempotente complementar guiada por estado e mudança estrutural + reconciliador reutilizável em TypeScript:

1. **Edição de Regra (`RecurrenceService.updateRecurrence`)**:
   - Detectar mudanças estruturais de calendário/classificação (`startDate`, `endDate`, `frequency`, `customIntervalUnit`, `customIntervalValue`, `nominalDay`, `semiMonthlySecondDay`, `weekday`, `shortMonthPolicy`, `weekendPolicy`, `entryKind`, `categoryId`, `subcategoryId`, `amountMode` ou `indexation`) e verificar se a regra `ACTIVE` já possui lançamentos não cancelados no(s) ciclo(s) ativo(s).
   - Recalcular `dueDate`/`competenceDate`/janela operacional em ocorrências abertas não sobrescritas manualmente (`!isRecurrenceOverride || overwriteFutureManualOverrides`) quando o calendário mudar, e podar apenas lançamentos `PLANNED`/`PENDING` não liquidados (`settledAmountMinor = 0n`, `!isRecurrenceOverride`) em ciclos não fechados que passaram a ficar fora da nova vigência/frequência.
   - Invocar `generateForActiveCyclesInTx(tx, updated)` quando houver mudança de calendário/classificação **ou** quando a regra `ACTIVE` possuir `0` lançamentos ativos no ciclo ativo; em edições estritamente não estruturais (`defaultAmountMinor`, `notes`, `expectedAccountId`, `costCenterId`) quando a regra já possui ocorrências ativas no ciclo, materializar apenas ocorrências futuras (`rangeStart >= today`), nunca recriando ocorrências de meses passados excluídas manualmente (`RF-134.2`).
   - Estender o retorno de `PATCH /recurrences/:ruleId` de forma aditiva com `generatedCount` (e `skippedConflictCount`).
2. **Ativação e Criação de Ciclos (`AnnualCycleService`)**:
   - Em `confirmCloseCycle`, após processar os `reviewItems`, consultar todas as regras `ACTIVE` (`entryKind !== 'PLANNED_RESERVE'`) do contexto que não estejam em `reviewItems` (respeitando integralmente itens marcados como `EXCLUDED`) e invocar `generateForRangeInTx` para o ciclo `Y+1` recém-ativado, na ordem `INCOME` -> `EXPENSE (FIXED)` -> `EXPENSE (PERCENTAGE_OF_REVENUE)`.
   - Garantir que `createAnnualCycle` com `status = "ACTIVE"` respeite a mesma semântica via helper compartilhado `materializeMissingActiveRecurrencesForCycleInTx`.
3. **Reconciliação de Produção (`RecurrenceReconciliationService` + Boot Hook + CLI + Endpoint)**:
   - Implementar `RecurrenceReconciliationService` reutilizando `generateForActiveCyclesInTx` dentro de `uow.withTenant(...)`, garantido pelo índice `entries_rec_idemp_uq` (`(recurrence_rule_id, recurrence_occurrence_key) WHERE recurrence_rule_id IS NOT NULL`).
   - Executar automaticamente uma passada idempotente na inicialização da API (`apps/api/src/main.ts` protegido por `pg_try_advisory_lock` usando `ADMIN_DATABASE_URL`, sem impactar startup caso já esteja em execução em outra réplica) e disponibilizar o comando explícito `deno task reconcile:recurrences` (`apps/api/src/cli/reconcile-recurrences.ts`, com suporte a `--dry-run`, `--context-id`, `--rule-id`), além do endpoint administrativo por contexto `POST /contexts/:contextId/recurrences/reconcile` (`recurrence:manage`).

### Alternativas Consideradas
- **Reconciliação exclusivamente via SQL puro em migration**: Descartada porque o cálculo exato de slots recorrentes (`BIWEEKLY_14D`, `SEMI_MONTHLY`, `CUSTOM`, `LAST_BUSINESS_DAY`, `PREVIOUS_FRIDAY`, `NEXT_MONDAY`, indexação percentual sobre receita e derivação de descrição) reside em `@finance/money` e `RecurrenceService`. Duplicá-lo em PL/pgSQL violaria modularidade e introduziria risco de divergência nas datas/chaves de idempotência.
- **Executar apenas endpoint HTTP manual**: Descartada porque não curaria automaticamente bancos de produção já afetados imediatamente após o deploy sem intervenção manual.

### Consequências
- **Positivas:** Correção determinística e permanente de regras com `0` ocorrências (incluindo `01a28199-dba2-71c9-b438-65c38c531e3e`), proteção estrita contra recriação de ocorrências `CANCELLED` (via `entries_rec_idemp_uq`) e contra recriação de meses passados manualmente deletados em edições simples, além de observabilidade via `AuditLog` e retorno HTTP aditivo.
- **Negativas / Trade-offs:** Em `main.ts`, a reconciliação assíncrona inicial usa `ADMIN_DATABASE_URL` para listar organizações/contextos ativos (padrão já adotado por `OperationalWindowService` e `DailyFxSyncService`).

---

## ADR-043 — Promoção Universal de `PLANNED` Vencidos para `OVERDUE`, Comprometimento Dinâmico (`PD-05 = A`) e Listagem Integral de Pendências (`BUG-02`)

### Contexto
Até `TASK-014`, `computeEffectiveEntryStatus` ([balance-calculator.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/domain/balance-calculator.ts)) — e uma cópia duplicada em `revenue-indexation-service.ts` — convertiam para `"OVERDUE"` apenas registros em `"PENDING"` ou `"PARTIALLY_SETTLED"` com `dueDate < today`, mantendo `"PLANNED"` vencidos como `"PLANNED"`. Como consequência:
1. Ocorrências de recorrência ainda `PLANNED` cujo vencimento passou sem que o job diário de janela operacional rodasse (ou previsões manuais vencidas) não exibiam o selo `"Atrasado"`, não geravam alertas `ENTRY_OVERDUE` em `ReportingService` e eram filtradas fora de `status=OVERDUE`.
2. O painel `OverviewPage.tsx` consultava `GET /contexts/:contextId/entries` com `{ from: bounds.from, to: bounds.to, page: 1, pageSize: 50 }`, descartava `PLANNED` no filtro cliente e cortava a lista em `.slice(0, 8)` — ocultando completamente pendências de meses anteriores ou itens além da 8ª/50ª posição.
3. No cálculo dos quatro saldos (`BalanceSummaryService` e `computeFourBalances`), havia necessidade de decidir se previsões `PLANNED` vencidas impactariam o `Saldo Comprometido`.

### Decisão
Adotar a **Decisão de Produto `PD-05 = Opção A`** com unificação de domínio e consulta sem truncamento no painel:

1. **Domínio Unificado de `effectiveStatus`**:
   - Atualizar `computeEffectiveEntryStatus` em `apps/api/src/modules/ledger/domain/balance-calculator.ts` para retornar `"OVERDUE"` quando `status` for `"PLANNED"`, `"PENDING"` ou `"PARTIALLY_SETTLED"` e `dueDate < todayInContextTz`.
   - Remover a função privada duplicada `computeEffectiveStatus` em [revenue-indexation-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/revenue-indexation-service.ts) e importar `computeEffectiveEntryStatus`.
2. **Filtros SQL e Alertas Coerentes (`LedgerService`, `ReportingService`)**:
   - Em `LedgerService.listEntries`: ajustar o predicado SQL para `s === "OVERDUE"` para incluir `status IN ('PLANNED', 'PENDING', 'PARTIALLY_SETTLED') AND due_date < ${today}`; ajustar `s === "PLANNED"` para `status = 'PLANNED' AND due_date >= ${today}` (garantindo que o filtro "Previsto" não liste atrasados); manter o comportamento legado quando `status=PENDING` for filtrado isoladamente sem `OVERDUE` (`task012_auto_match_test.ts`), mantendo `status = 'PENDING' AND due_date >= ${today}` quando combinado com `OVERDUE`.
   - Em `ReportingService.getExecutiveDashboard`: substituir `if (ent.status === "PLANNED") continue;` por `if (ent.status === "PLANNED" && ent.dueDate >= today) continue;`, emitindo alertas `ENTRY_OVERDUE` (`severity: "RED"`) para todos os `PLANNED` vencidos.
3. **Regra `PD-05 = A` no `Saldo Comprometido` (`BalanceSummaryService` e `computeFourBalances`)**:
   - Incluir no cálculo de `committedBalanceMinor` e `committedCount` apenas despesas `PLANNED` vencidas (`dueDate < asOfDate`) cuja origem seja compromisso assumido (`originType IN ('RECURRENCE', 'COMMITMENT')`), além das despesas já confirmadas (`PENDING` / `PARTIALLY_SETTLED`) dentro do horizonte (`dueDate <= horizonEndDate`).
   - Despesas `PLANNED` manuais (`originType === 'MANUAL'`) vencidas passam a aparecer como `"OVERDUE"` nas listagens, alertas e painel operacional **sem** reduzir `Saldo Livre`.
4. **Carregamento Completo e Deduplicado em `OverviewPage.tsx`**:
   - Substituir a requisição única `{ from: bounds.from, to: bounds.to, pageSize: 50 }` + `.slice(0, 8)` por duas buscas paginadas completas (`pageSize = 100` iterando até `pagination.totalPages`, via helper `fetchAllEntriesPages`) executadas em paralelo:
     1. **Atrasados globais do perfil:** `{ status: "OVERDUE", dateField: "due" }` (sem `from`/`to`, capturando todos os meses anteriores e mês atual).
     2. **Pendências do período selecionado:** `{ from: bounds.from, to: bounds.to, dateField: "due", status: "PENDING,PARTIALLY_SETTLED" }`.
   - Deduplicar por `entry.id`, ordenar priorizando `OVERDUE` em ordem cronológica ascendente de `dueDate` (atraso mais antigo no topo) seguida pelos demais vencimentos do período, e renderizar todos os itens sem `.slice(0, 8)`.

### Alternativas Consideradas
- **`PD-05 = Opção B` (toda previsão manual `PLANNED` vencida compromete saldo)**: Rejeitada pelo Product Owner; previsões manuais não confirmadas são hipóteses orçamentárias e não devem bloquear `Saldo Livre`.
- **Criar um novo endpoint dedicado apenas para a lista de pendências do `OverviewPage`**: Avaliado como desnecessário para a escala por contexto (`RNF-088`) uma vez que `GET /contexts/:contextId/entries` já possui suporte a múltiplos status, filtro sem data (`from`/`to` opcionais) e índice `(context_id, status, due_date)`.

### Consequências
- **Positivas:** Visibilidade imediata e consistente de todo `PLANNED` vencido em listagens, painel, alertas e CSV; contas recorrentes/parceladas vencidas não somem do saldo comprometido mesmo em janelas antes do job diário; zero truncamento silencioso no painel.
- **Negativas / Trade-offs:** Em contextos com > 100 itens em atraso simultâneos, o cliente executará `ceil(N/100)` chamadas sequenciais após a página 1; mitigado pela ordenação e pelo limite típico de dezenas de pendências por perfil.

---

## ADR-044 — Subcategorias Não Únicas (`categories.allow_multiple_monthly_entries`), Lançamento Extra em Subcategoria (`PD-02 = A`), Auto-Preenchimento Seguro (`PD-03 = A`) e Recorrências Frequentes (`PD-04 = A`) (`FEAT-01`)

### Contexto
Na `TASK-014`, a unicidade mensal estrita (`1` lançamento ativo por `(context_id, entry_kind, subcategory_id, YYYY-MM)`) foi aplicada incondicionalmente a todas as subcategorias, gerando bloqueio operacional para subcategorias naturalmente recorrentes no mesmo mês (ex.: `Supermercado`, `Combustível`, `Transporte`, `Frete`). A especificação `TASK-015` aprovou as decisões `PD-01 = A`, `PD-02 = A`, `PD-03 = A` e `PD-04 = A`.

### Decisão
1. **Schema e Contrato Organizacional (`PD-01 = A`)**:
   - Adicionar a coluna `allow_multiple_monthly_entries BOOLEAN NOT NULL DEFAULT FALSE` diretamente à tabela `categories` via migration `0011_task015_multiple_monthly_subcategories.sql`, mantendo exatamente as 35 tabelas com RLS verificadas por `deploy/scripts/restore.sh`.
   - Atualizar `CategoryDto`, `CreateCategoryRequest` (`default(false)`) e `UpdateCategoryRequest` em `packages/contracts/src/organization.ts`.
   - A opção aplica-se apenas a subcategorias (`parentId !== null`); solicitações explícitas com `allowMultipleMonthlyEntries: true` em categorias raiz (`parentId === null`) são rejeitadas com `VALIDATION_ERROR` (`422`), pois a raiz (`Geral`) já opera livremente sem limite mensal.
   - Alteração de `false -> true` é imediata; alteração de `true -> false` preserva 100% dos lançamentos históricos e do mês atual já existentes em `financial_entries` (passando a bloquear apenas novas criações ou edições colidentes no mês), sendo bloqueada transacionalmente com erro explícito (`SUBCATEGORY_RECURRENCE_CONFLICT`) apenas caso exista regra de recorrência ativa incompatível (frequência sub-mensal ou múltiplas regras ativas sobrepostas naquela subcategoria).
2. **Validação Condicional em Lançamentos, Reservas e Lançamento Extra (`PD-02 = A`)**:
   - Remover o bloqueio estático de `isUnplannedExtra && subcategoryId` em `CreateEntryRequestSchema.superRefine` (`packages/contracts/src/ledger.ts`), transferindo-o para `LedgerService.createEntryInTx` e `ReserveService.utilizeForExpense` após carregar a subcategoria: permitido (`plannedAmountMinor = 0`, `isUnplannedExtra = true`) quando `allowMultipleMonthlyEntries === true` e bloqueado com `SUBCATEGORY_MONTHLY_ENTRY_EXISTS` quando `allowMultipleMonthlyEntries === false`.
   - Em `subcategory-uniqueness.ts`, tornar `acquireSubcategoryMonthLockInTx` + verificação de conflito em `findSubcategoryMonthConflictInTx` e `assertSubcategoryMonthlySlotAvailableInTx` condicionais à flag `categories.allow_multiple_monthly_entries`: quando `true`, a criação, edição ou geração em lote **não** é bloqueada nem marcada como conflito mensal.
3. **Auto-Preenchimento Seguro sem Duplicação Acidental (`PD-03 = A`)**:
   - Estender `EntryClassificationPrefillResponseSchema` (`packages/contracts/src/ledger.ts`) com `allowMultipleMonthlyEntries: z.boolean().default(false)` e `monthActivitySummary: { count, settledCount, openCount, totalSettledMinor, currencyCode } | null`.
   - Quando `allowMultipleMonthlyEntries === true`, `loadClassificationPrefillInTx` **nunca** retorna `state: "SUBCATEGORY_OCCUPIED"`:
     - Se houver lançamentos em aberto no mês (`PLANNED`, `PENDING`, `PARTIALLY_SETTLED`), retorna `state: "OPEN_FORECAST"` para baixa opcional ou registro separado/extra;
     - Se não houver previsão em aberto e já houver lançamentos quitados no mesmo mês (`settledCount > 0`), retorna resumo em `monthActivitySummary` e sugestão de metadados preferenciais (conta, forma de pagamento, centro de custo) com `suggestedAmountMinor = 0` para que a UI **não** pré-preencha o campo `Valor` com o valor do último pagamento.
4. **Recorrências Frequentes, Parcelamentos e Mesclagem (`PD-04 = A`)**:
   - Quando `subcategory.allowMultipleMonthlyEntries === true`:
     - `RecurrenceService.validateRecurrenceSubcategoryPolicyInTx` libera frequências sub-mensais (`DAILY`, `WEEKLY`, `BIWEEKLY_14D`, `SEMI_MONTHLY`, `CUSTOM < 1 mês`) e múltiplas regras ativas simultâneas na mesma subcategoria.
     - `RecurrenceService.generateForRangeInTx` libera materialização de múltiplas ocorrências no mesmo mês (removendo o filtro `seenMonthsInBatch` / `findSubcategoryMonthConflictInTx`), mantendo apenas idempotência por regra/ocorrência (`entries_rec_idemp_uq`).
     - `CommitmentService` libera parcelamentos sub-mensais (`seenYm`) e pagamentos/quitação na mesma subcategoria.
     - `SimulationService`, `RevenueIndexationService` e `OrganizationModuleService.mergeCategory` respeitam `allowMultipleMonthlyEntries` da subcategoria de destino.

### Alternativas Consideradas
- **Tornar `allow_multiple_monthly_entries` uma tabela separada `subcategory_policies`**: Descartada por introduzir joins extras e impactar a asserção operacional de 35 tabelas RLS em `deploy/scripts/restore.sh`. A coluna booleana `NOT NULL DEFAULT FALSE` na própria tabela `categories` oferece leitura O(1) e retrocompatibilidade imediata para todas as subcategorias legadas.

### Consequências
- **Positivas:** Todas as subcategorias existentes mantêm `allowMultipleMonthlyEntries = false` por padrão sem regressão; usuários passam a modelar `Supermercado`, `Transporte`, `Lazer` e recorrências semanais/quinzenais com múltiplas entradas no mês; contratos de resposta são puramente aditivos.
- **Negativas / Trade-offs:** Exige atualizar todos os pontos de validação transacional (`ledger`, `planning`, `reserves`, `organization`) a partir de uma fonte única de verdade em `subcategory-uniqueness.ts` e `organization-service.ts`.

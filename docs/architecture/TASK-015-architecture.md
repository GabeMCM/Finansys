# Especificação de Arquitetura Técnica — TASK-015

**Task:** [TASK-015](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-015.md)  
**Requisitos Aprovados:** [TASK-015-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-015-requirements.md)  
**ADRs Associadas:** [TASK-015-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-015-adr.md) (`ADR-042`, `ADR-043`, `ADR-044`)  
**Status:** Proposto para Aprovação Humana (`WAITING_APPROVAL`)  
**Data:** 2026-12-17

---

## 1. Visão Geral e Decisões Aprovadas

Esta arquitetura especifica a correção de dois defeitos críticos de consistência e visibilidade em produção (**BUG-01** e **BUG-02**) e a implementação da evolução funcional de subcategorias com múltiplos lançamentos mensais (**FEAT-01**), incorporando integralmente as cinco Decisões de Produto aprovadas (`PD-01`..`PD-05 = Opção A`):

| Frente | Requisitos / Decisões | Causa Raiz / Escopo Principal | Decisão Arquitetural |
| :--- | :--- | :--- | :--- |
| **BUG-01** | `RF-134`, `RF-135`, `RF-136`, `RNF-085` | `updateRecurrence` não materializava ocorrências faltantes no ciclo ativo; `confirmCloseCycle` ignorava regras `ACTIVE` ausentes em `reviewItems`; falta de reconciliador idempotente em produção (`01a28199-dba2-71c9-b438-65c38c531e3e`). | Materialização idempotente complementar em `updateRecurrence` e `AnnualCycleService`, propagação de calendário/vigência em ocorrências abertas e `RecurrenceReconciliationService` executado no boot + CLI + endpoint (`ADR-042`). |
| **BUG-02** | `RF-137`, `RF-138`, `RF-139`, `RNF-086`, `RNF-088`, `PD-05 = A` | `computeEffectiveEntryStatus` (e cópia em `revenue-indexation-service.ts`) excluía `PLANNED` de `OVERDUE`; `ReportingService` ignorava `PLANNED`; `BalanceSummaryService` não incluía recorrências/financiamentos `PLANNED` vencidos; `OverviewPage.tsx` cortava por `from..to`, `pageSize: 50` e `.slice(0, 8)`. | Promoção dinâmica universal de `PLANNED` vencido para `OVERDUE`; inclusão seletiva de `originType IN ('RECURRENCE','COMMITMENT')` em `Saldo Comprometido` (`PD-05=A`); busca integral em `OverviewPage.tsx` (`ADR-043`). |
| **FEAT-01** | `RF-140`, `RF-141`, `RF-142`, `RF-143`, `RNF-086`, `RNF-087`, `RNF-089`, `PD-01..PD-04 = A` | Unicidade mensal estrita bloqueava subcategorias variáveis (`Supermercado`, `Transporte`, `Frete`) em lançamentos extras, recorrências sub-mensais e múltiplas regras. | Nova coluna `categories.allow_multiple_monthly_entries BOOLEAN NOT NULL DEFAULT FALSE`; liberação condicional em Ledger, Prefill, Reservas, Recorrências, Parcelamentos, Simulações e Categorias (`ADR-044`). |

```mermaid
flowchart LR
  subgraph BUG01["BUG-01: Materializacao de Recorrencias"]
    UR["RecurrenceService.updateRecurrence"] -->|"Zero entradas no ciclo OU mudanca estrutural"| GEN["generateForActiveCyclesInTx"]
    UR -->|"Apenas valor/notas com entradas existentes"| FUT["generateForRangeInTx (from >= today)"]
    CC["AnnualCycleService.createAnnualCycle / confirmCloseCycle"] --> GEN
    REC["RecurrenceReconciliationService (Boot + CLI + POST /reconcile)"] --> GEN
    GEN -->|"ON CONFLICT DO NOTHING (entries_rec_idemp_uq)"| FE[(financial_entries)]
  end

  subgraph BUG02["BUG-02: OVERDUE, Saldos e Painel"]
    FE --> CES["computeEffectiveEntryStatus (PLANNED/PENDING/PARTIALLY_SETTLED + dueDate < today -> OVERDUE)"]
    FE --> BAL["BalanceSummaryService + computeFourBalances (PD-05=A: PLANNED vencido só se RECURRENCE/COMMITMENT)"]
    FE --> RPT["ReportingService (Alerta ENTRY_OVERDUE p/ PLANNED vencido)"]
    CES --> OVP["OverviewPage.tsx (Busca global OVERDUE + mes selecionado PENDING, paginacao completa, sem slice(0,8))"]
  end

  subgraph FEAT01["FEAT-01: allowMultipleMonthlyEntries (PD-01..04=A)"]
    CAT["categories.allow_multiple_monthly_entries (FALSE default)"] --> UNI["subcategory-uniqueness.ts (Bypass se TRUE)"]
    CAT --> PRE["loadClassificationPrefillInTx (PD-03=A: monthActivitySummary sem auto-preencher Valor)"]
    CAT --> EXTRA["CreateEntry / ReserveService (PD-02=A: permite isUnplannedExtra se TRUE)"]
    CAT --> PLAN["Recurrence / Commitment / Simulation / Organization (PD-04=A: sub-mensal & multi-regra)"]
  end
```

---

## 2. Inventário de Arquivos Impactados

### 2.1 Banco de Dados, Contratos e CLI
- **Nova migration SQL:** `apps/api/drizzle/0011_task015_multiple_monthly_subcategories.sql`
- **Novo script CLI:** `apps/api/src/cli/reconcile-recurrences.ts`
- **Workspace tasks:** `deno.json` (registrar task `reconcile:recurrences` e incluir em `check`)
- **Contratos compartilhados:**
  - `packages/contracts/src/organization.ts` (`CategoryDtoSchema`, `CreateCategoryRequestSchema`, `UpdateCategoryRequestSchema`)
  - `packages/contracts/src/ledger.ts` (`CreateEntryRequestSchema`, `PrefillMonthActivitySummaryDtoSchema`, `EntryClassificationPrefillResponseSchema`)
  - `packages/contracts/src/planning.ts` (`UpdateRecurrenceResponseSchema`, `ReconcileRecurrencesResponseSchema`)

### 2.2 Backend (`apps/api/src/`)
- **Infraestrutura / Boot:**
  - `apps/api/src/shared/db/advisory-lock.ts` (`RECURRENCE_RECONCILIATION_LOCK_ID = 4842901003n`)
  - `apps/api/src/main.ts` (disparar reconciliação idempotente no startup sob advisory lock via `ADMIN_DATABASE_URL`)
- **Organization (`modules/organization/`):**
  - `apps/api/src/modules/organization/infrastructure/schema.ts`
  - `apps/api/src/modules/organization/application/organization-service.ts`
  - `apps/api/src/modules/organization/application/seed-default-categories.ts` (permanece padrão `false`, documentar explicitamente)
- **Ledger (`modules/ledger/`):**
  - `apps/api/src/modules/ledger/domain/balance-calculator.ts`
  - `apps/api/src/modules/ledger/application/subcategory-uniqueness.ts`
  - `apps/api/src/modules/ledger/application/classification-prefill-queries.ts`
  - `apps/api/src/modules/ledger/application/ledger-service.ts`
- **Planning (`modules/planning/`):**
  - `apps/api/src/modules/planning/application/recurrence-service.ts`
  - `apps/api/src/modules/planning/application/recurrence-reconciliation-service.ts` *(novo serviço ou método dedicado exportado pelo módulo planning)*
  - `apps/api/src/modules/planning/application/annual-cycle-service.ts`
  - `apps/api/src/modules/planning/application/commitment-service.ts`
  - `apps/api/src/modules/planning/application/simulation-service.ts`
  - `apps/api/src/modules/planning/application/revenue-indexation-service.ts`
  - `apps/api/src/modules/planning/application/planning-service.ts`
  - `apps/api/src/modules/planning/interface/http/planning.routes.ts`
- **Reserves & Reporting (`modules/reserves/`, `modules/reporting/`):**
  - `apps/api/src/modules/reserves/domain/four-balances-calculator.ts`
  - `apps/api/src/modules/reserves/application/balance-summary-service.ts`
  - `apps/api/src/modules/reserves/application/reserve-service.ts`
  - `apps/api/src/modules/reporting/application/reporting-service.ts`

### 2.3 Frontend (`apps/web/src/`)
- **API & Erros:**
  - `apps/web/src/shared/api/services.ts`
  - `apps/web/src/shared/errors/humanizeError.ts` *(revisar mensagens caso código `SUBCATEGORY_RECURRENCE_CONFLICT` apareça ao reverter subcategoria com regra de recorrência ativa incompatível)*
- **Settings & Shared UI:**
  - `apps/web/src/features/settings/CategoryFormDrawer.tsx`
  - `apps/web/src/features/settings/CategoriesPage.tsx`
  - `apps/web/src/shared/ui/InlineCategoryCreatePopover.tsx`
  - `apps/web/src/shared/help/helpCatalog.ts`
- **Overview, Ledger & Planning:**
  - `apps/web/src/features/overview/OverviewPage.tsx`
  - `apps/web/src/features/ledger/QuickEntryDrawer.tsx`
  - `apps/web/src/features/ledger/EditEntryModal.tsx`
  - `apps/web/src/features/planning/RecurrenceRuleDrawer.tsx`
  - `apps/web/src/features/planning/RecurrencesPage.tsx`
  - `apps/web/src/features/planning/CommitmentDrawer.tsx`

---

## 3. Especificação Detalhada — BUG-01: Materialização Confiável de Recorrências

### 3.1 Diagnóstico do Bug de Produção (`aline` / `Pais` / `01a28199-dba2-71c9-b438-65c38c531e3e`)
Em [recurrence-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/recurrence-service.ts), `RecurrenceService.updateRecurrence` (linhas 795-803) atualizava o registro em `recurrence_rules` e chamava exclusivamente `propagateRuleChangesToOpenEntriesInTx(...)`. Quando a regra foi inicialmente salva sem gerar slots no mês corrente (por exemplo, `startDate` posterior ao `nominalDay = 1` ou criação com vigência ajustada posteriormente para `2026-12-01`) e em seguida corrigida via `PATCH /recurrences/:ruleId`, `propagateRuleChangesToOpenEntriesInTx` encontrava `0` linhas em `financial_entries` e retornava `{ updatedCount: 0 }`, deixando a regra `ACTIVE` sem nenhuma ocorrência materializada mesmo no ciclo `2026` (`ACTIVE`).

Adicionalmente, em [annual-cycle-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/annual-cycle-service.ts):
- `confirmCloseCycle` (linhas 1271-1359) iterava apenas sobre `orderedReviewItems` onde `sourceType === "RECURRENCE_SUGGESTION"`, deixando de materializar regras `ACTIVE` criadas ou corrigidas depois de `prepareClosure`.
- `generateForRangeInTx` (linhas 2143-2182) aplicava bloqueio mensal cego a toda `rule.subcategoryId` sem consultar `allowMultipleMonthlyEntries`.

### 3.2 Regras Exatas de Edição em `RecurrenceService.updateRecurrence`

No método `RecurrenceService.updateRecurrence` (com `rule` bloqueado via `.for("update")` antes de atualizar):

1. **Detecção de estado prévio e mudanças estruturais (antes do `UPDATE`):**
   - `calendarChanged`: alterado qualquer um entre `startDate`, `endDate`, `frequency`, `customIntervalUnit`, `customIntervalValue`, `nominalDay`, `semiMonthlySecondDay`, `weekday`, `shortMonthPolicy`, `weekendPolicy`.
   - `classificationChanged`: alterado qualquer um entre `entryKind`, `categoryId`, `subcategoryId`, `amountMode`, `indexPercentageBps`, `indexTargetType`, `indexBaseRecurrenceRuleId`, `indexBaseCategoryId`, `indexBaseSubcategoryId`.
   - Carregar `activeCycleRows`: ciclos de `annual_cycles` do contexto com `status = 'ACTIVE'`.
   - Calcular `hasNonCancelledEntriesInActiveCycles`:
     - Se `activeCycleRows.length > 0`, verificar existência em `financial_entries` de ao menos `1` linha com `recurrenceRuleId = rule.id`, `status <> 'CANCELLED'` e `competenceDate` dentro de `[min(cycle.startDate), max(cycle.endDate)]`.
     - Se `activeCycleRows.length === 0`, verificar em `financial_entries` para o ano civil de `updated.startDate`.

2. **Sincronização do calendário e poda segura de ocorrências abertas (`propagateRuleChangesToOpenEntriesInTx`):**
   - Quando `calendarChanged === true`, construir um mapa `slotByOccurrenceKey` a partir de `planOccurrencesForRange(...)` cobrindo o intervalo das ocorrências abertas existentes intersectado com `[updated.startDate, updated.endDate ?? maxOpenDate]` (respeitando `windowEnd` e `todayInContextTz`).
   - **Atualização de datas em ocorrências existentes (`status IN ('PLANNED', 'PENDING')`, ciclo não `CLOSED`, respeitando `isRecurrenceOverride` / `overwriteFutureManualOverrides`):**
     - Se `slotByOccurrenceKey.has(entry.recurrenceOccurrenceKey)`: atualizar `dueDate = slot.dueDate`, `competenceDate = slot.competenceDate` e `status = slot.dueDate <= windowEnd ? "PENDING" : "PLANNED"` (apenas se `entry.settledAmountMinor === 0n`; se já promovido a `PENDING`, manter `PENDING` quando `slot.dueDate <= windowEnd`, permitindo voltar para `PLANNED` apenas se `settledAmountMinor === 0n` e `slot.dueDate > windowEnd` em ajuste de calendário futuro).
   - **Limpeza segura de ocorrências fora da nova vigência/frequência:**
     - Apenas quando `calendarChanged === true` e para ocorrências do mesmo `rule.id` em ciclos **não** `CLOSED` onde:
       - `entry.status IN ('PLANNED', 'PENDING')`
       - `entry.settledAmountMinor === 0n`
       - `(!entry.isRecurrenceOverride || input.overwriteFutureManualOverrides === true)`
       - **e** `!slotByOccurrenceKey.has(entry.recurrenceOccurrenceKey)` (ex.: usuário encurtou `endDate` ou avançou `startDate` ou alterou `MONTHLY` -> `BIWEEKLY_14D` antes de qualquer baixa)
     - Remover `revenue_indexation_links` / referências dependentes de entrada deletável (se aplicável, seguindo o padrão de `deleteEntry`) e deletar essas ocorrências órfãs antes da geração complementar, disparando recálculo em cascata (`revenueIndexationPort`) para os escopos afetados caso `entryKind === "INCOME"`.
     - **Invariante estrita:** NUNCA deletar ocorrências `SETTLED`, `PARTIALLY_SETTLED`, `CANCELLED`, com `settledAmountMinor > 0n`, com movimentos em `ledger_movements`, em ciclo `CLOSED`, ou `isRecurrenceOverride = true` sem `overwriteFutureManualOverrides`.

3. **Materialização idempotente complementar pós-propagação (`updated.status === "ACTIVE" && updated.entryKind !== "PLANNED_RESERVE"`):**
   - **Caso A (`!hasNonCancelledEntriesInActiveCycles || calendarChanged || classificationChanged`):**
     - Executar `genRes = await this.generateForActiveCyclesInTx(tx, updated)`.
     - Cobre integralmente todo o período de cada ciclo `ACTIVE` dentro de `[updated.startDate, updated.endDate]`, preenchendo meses faltantes (incluindo retroativos dentro do ciclo ativo quando a regra tinha `0` lançamentos ou quando a vigência/calendário foi ampliada).
     - Ocorrências pré-existentes ou `CANCELLED` são preservadas intactas por `entries_rec_idemp_uq` (`ON CONFLICT DO NOTHING` em `(recurrence_rule_id, recurrence_occurrence_key) WHERE recurrence_rule_id IS NOT NULL`).
   - **Caso B (`hasNonCancelledEntriesInActiveCycles && !calendarChanged && !classificationChanged` — edição não estrutural, ex.: `defaultAmountMinor`, `notes`, `expectedAccountId`, `costCenterId`):**
     - Para cada ciclo `ACTIVE` (ou ano de `startDate` se não houver ciclos): definir `effectiveStart = max(CivilDate.parse(cycle.startDate), CivilDate.parse(today))`. Se `effectiveStart <= CivilDate.parse(cycle.endDate)`, executar `generateForRangeInTx(tx, updated, effectiveStart, CivilDate.parse(cycle.endDate), cycle.id)`.
     - **Garantia `RF-134.2`:** Ocorrências de meses passados (`competenceDate < today`) que o usuário excluiu manualmente (`DELETE /entries/:id`) **não** são recriadas ao alterar apenas valor ou observações.
   - Registrar `generatedCount` no `AuditService.log(...)` (`RECURRENCE_RULE_UPDATED`).

4. **Atualização também em `editOccurrenceInScope` (`THIS_AND_FUTURE` / `ENTIRE_RULE`):**
   - Se a edição em escopo alterar `categoryId` ou `subcategoryId` desbloqueando meses anteriormente em conflito enquanto `rule.status === "ACTIVE"`, executar a mesma chamada complementar `generateForActiveCyclesInTx` (limitada a `fromDueDate >= entry.dueDate` quando `scope === "THIS_AND_FUTURE"`).

### 3.3 Contrato de Resposta Aditivo (`UpdateRecurrenceResponseSchema`)

Em `packages/contracts/src/planning.ts`, formalizar `UpdateRecurrenceResponseSchema`:
```ts
export const UpdateRecurrenceResponseSchema = z.object({
  rule: RecurrenceRuleDtoSchema,
  updatedCount: z.number().int().nonnegative(),
  skippedManualOverridesCount: z.number().int().nonnegative(),
  generatedCount: z.number().int().nonnegative().default(0),
  skippedConflictCount: z.number().int().nonnegative().default(0),
});
export type UpdateRecurrenceResponse = z.infer<
  typeof UpdateRecurrenceResponseSchema
>;
```
Em `generateForRangeInTx` / `generateForActiveCyclesInTx`, garantir contagem acurada:
- `generatedCount`: linhas efetivamente inseridas (`returning({ id: financialEntries.id })`).
- `skippedExistingCount`: linhas ignoradas por `ON CONFLICT DO NOTHING` (`plannedCandidateSlots.length - insertedRows.length`) + `skippedOccupiedCount`.
- Se `skippedOccupiedCount > 0` ao editar ou gerar, adicionar warning no envelope via `res` / `RecurrenceDetailDto` ou toast informativo (sem falhar a transação da regra).

### 3.4 Ativação e Criação de Ciclos (`AnnualCycleService`)

Em [annual-cycle-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/annual-cycle-service.ts):
1. Extrair helper interno `materializeMissingActiveRecurrencesForCycleInTx(tx, contextId, cycle, excludedRuleIds = new Set<string>())`:
   - Busca todas as `recurrence_rules` do `contextId` com `status = 'ACTIVE'` e `entryKind <> 'PLANNED_RESERVE'` cujo `id` **não** esteja em `excludedRuleIds`.
   - Ordena deterministicamente: `INCOME` (0) -> `EXPENSE FIXED` (1) -> `EXPENSE PERCENTAGE_OF_REVENUE` (2).
   - Para cada regra, executa `this.recurrenceService.generateForRangeInTx(tx, rule, CivilDate.parse(cycle.startDate), CivilDate.parse(cycle.endDate), cycle.id)`.
2. Em `createAnnualCycle`: manter uso do helper quando `input.status === "ACTIVE" && input.seedFromActiveRules`. *(Nota: `CreateAnnualCycleRequestSchema` já define `seedFromActiveRules` com `.default(true)`.)*
3. Em `confirmCloseCycle`:
   - Montar `reviewedRuleIds = new Set<string>()` com todos os `item.recurrenceRuleId` presentes em `orderedReviewItems` (inclusive os de `reviewStatus === "EXCLUDED"`!).
   - Após o loop de `orderedReviewItems`, chamar `materializeMissingActiveRecurrencesForCycleInTx(tx, contextId, activeNextCycle, reviewedRuleIds)` e somar ao `generatedEntriesCount`.
   - Com isso, regras `ACTIVE` criadas ou alteradas após `prepareClosure` passam a ser automaticamente materializadas no ciclo recém-ativado `Y+1`, respeitando regras explicitamente marcadas como `EXCLUDED`.

### 3.5 Reconciliação Idempotente para Produção (`RF-136`)

Criar `RecurrenceReconciliationService` (`apps/api/src/modules/planning/application/recurrence-reconciliation-service.ts`) injetado no módulo `planning`:

1. **Método por contexto (`reconcileContextInTx(tx, contextId, options?: { ruleId?: string; dryRun?: boolean })`):**
   - Seleciona regras `recurrence_rules` do contexto (`status = 'ACTIVE'`, `entryKind <> 'PLANNED_RESERVE'`, filtrando `ruleId` se informado).
   - Ordena `INCOME` -> `EXPENSE FIXED` -> `EXPENSE PERCENTAGE_OF_REVENUE`.
   - Para `dryRun === true`: calcula os slots esperados pelos ciclos `ACTIVE` (ou ano de `startDate` se `0` ciclos ativos) com `planOccurrencesForRange(...)` e retorna contagem de ocorrências faltantes sem gravar (`ROLLBACK` ou consulta pura).
   - Para `dryRun !== true`: executa `recurrenceService.generateForActiveCyclesInTx(tx, rule)` por regra.
   - Se `totalGenerated > 0`, registra log de auditoria `RECURRENCE_ACTIVE_RECONCILED` via `AuditService` (`entityType: "financial_context"`, `metadata: { processedRulesCount, generatedCount, skippedExistingCount, ruleIdsAffected }`).

2. **Método global para produção (`reconcileAllActiveContexts(adminDatabaseUrl, options?)`):**
   - Conecta com `createDbConnection(adminDatabaseUrl, { max: 1 })` para listar os pares distintos `(organizationId, contextId, createdByUserId)` que possuem ao menos 1 regra `ACTIVE` (ou contexto filtrado via `--context-id`/`--rule-id`).
   - Para cada organização/contexto, abre `this.uow.withTenant(organizationId, actorUserId, ...)` — respeitando integralmente RLS, advisory locks de subcategoria (`WHEN allowMultipleMonthlyEntries = false`) e cálculos de indexação/moeda.

3. **Três canais de execução (deploy automático + operador CLI + UI/API):**
   - **Boot automático em produção (`apps/api/src/main.ts`):**
     - Quando `config.APP_ENV !== "test" && Boolean(config.ADMIN_DATABASE_URL)`, disparar em background no startup (logo antes ou junto a `startDailyOperationalWindowScheduler`) via `tryRunWithAdvisoryLock(config.ADMIN_DATABASE_URL, RECURRENCE_RECONCILIATION_LOCK_ID, ...)` (`RECURRENCE_RECONCILIATION_LOCK_ID = 4842901003n` em `apps/api/src/shared/db/advisory-lock.ts`).
     - Loga resumo estruturado em stdout (`[RecurrenceReconciliation] rules=... generated=... skipped=...`) e não bloqueia o healthcheck HTTP. No primeiro deploy após o release, cura automaticamente todas as regras afetadas em produção, incluindo `aline` (`01a26188-6de7-7d96-be33-62cf05ea007c`) / contexto `Pais` (`01a2815c-c9c1-71dd-a804-4bf7f894e1a1`) / regra `01a28199-dba2-71c9-b438-65c38c531e3e`, gerando a ocorrência `2026-12` (`R$ 500,00`, vencimento `2026-12-01`) no ciclo `2026` (`ACTIVE`) e mantendo `2027` (`PLANNING`) intocado.
   - **CLI operacional explícito (`apps/api/src/cli/reconcile-recurrences.ts`):**
     - Task em `deno.json`: `"reconcile:recurrences": "deno run --allow-net --allow-env --allow-read apps/api/src/cli/reconcile-recurrences.ts"`.
     - Suporta `--dry-run`, `--all`, `--context-id=<uuid>`, `--rule-id=<uuid>`, `--json`. Usa `ADMIN_DATABASE_URL ?? DATABASE_URL` (exigindo conexão com bypass ou admin se multi-tenant) e executa sob `RECURRENCE_RECONCILIATION_LOCK_ID`.
   - **Endpoint HTTP administrativo por contexto (`planning.routes.ts`):**
     - `POST /api/v1/contexts/:contextId/recurrences/reconcile` (permissão `recurrence:manage`), retornando `ReconcileRecurrencesResponseSchema`: `{ processedRulesCount, generatedCount, skippedExistingCount }`. Útil também para testes de integração e suporte operacional sem SSH.

### 3.6 UX Preventiva na Criação/Edição (`RecurrenceRuleDrawer.tsx`)

Em [RecurrenceRuleDrawer.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/planning/RecurrenceRuleDrawer.tsx):
- **Aviso informativo antes de salvar (`RF-134.3`):** Quando `effectiveFrequency` usa `nominalDay` (`MONTHLY`, `QUARTERLY`, `SEMI_ANNUAL`, `ANNUAL`, ou `CUSTOM` com `MONTH`/`YEAR`) e `Number(startDate.slice(8, 10)) > nominalDay`:
  - Calcular `firstOccurrencePreview = previewDates[0]?.slot.nominalDate` e exibir alerta inline não bloqueante (`tone="info"` / estilo warning suave): *"Como a data inicial (<startDate BR>) é posterior ao dia de vencimento (<nominalDay>), a primeira ocorrência será gerada apenas em <MM/AAAA>. Para incluir o mês atual (<startMonth/YYYY>), ajuste a data de início para o dia <01/MM/YYYY> ou anterior ao dia <nominalDay>."*
- **Feedback pós-edição:** Ao receber `data.generatedCount > 0` de `planningApi.updateRecurrence`, incluir no toast de sucesso quantas ocorrências faltantes foram materializadas (ex.: `"${data.generatedCount} ocorrência(s) materializada(s) no ciclo ativo."`).

---

## 4. Especificação Detalhada — BUG-02: `PLANNED` Vencido como `OVERDUE`, Comprometimento (`PD-05 = A`) e Painel Completo

### 4.1 Promoção Dinâmica Universal de `PLANNED` Vencidos

Em [balance-calculator.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/domain/balance-calculator.ts):
```ts
export function computeEffectiveEntryStatus(
  status: EntryStatus,
  dueDate: string,
  todayInContextTz: string,
): EffectiveEntryStatus {
  if (
    (status === "PLANNED" ||
      status === "PENDING" ||
      status === "PARTIALLY_SETTLED") &&
    dueDate < todayInContextTz
  ) {
    return "OVERDUE";
  }
  return status;
}
```
- **Remoção de duplicação (`revenue-indexation-service.ts`):** Remover a função privada `computeEffectiveStatus` (linhas 107-119 de `apps/api/src/modules/planning/application/revenue-indexation-service.ts`) e passar a importar `computeEffectiveEntryStatus` de `../../ledger/domain/balance-calculator.ts`. Isso garante que TODOS os DTOs de lançamento em `LedgerService`, `RecurrenceService`, `CommitmentService`, `AnnualCycleService` e `RevenueIndexationService` compartilhem uma única regra pura.

### 4.2 Filtros SQL em `LedgerService.listEntries` (`RF-137.3`)

Em [ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts) (linhas 982-999):
```ts
const statuses = parseEntryStatusFilter(query.status);
const hasOverdue = statuses.includes("OVERDUE");
const statusPredicates = statuses.map((s) => {
  if (s === "OVERDUE") {
    return sql`${financialEntries.status} IN ('PLANNED', 'PENDING', 'PARTIALLY_SETTLED') AND ${financialEntries.dueDate} < ${today}`;
  }
  if (s === "PLANNED") {
    return sql`${financialEntries.status} = 'PLANNED' AND ${financialEntries.dueDate} >= ${today}`;
  }
  if (s === "PENDING" && hasOverdue) {
    return sql`${financialEntries.status} = 'PENDING' AND ${financialEntries.dueDate} >= ${today}`;
  }
  return eq(financialEntries.status, s);
});
```
- **`status=OVERDUE`:** Retorna `PLANNED`, `PENDING` e `PARTIALLY_SETTLED` com `due_date < today`.
- **`status=PLANNED`:** Retorna exclusivamente previsões não vencidas (`due_date >= today`), coerente com `effectiveStatus === "PLANNED"`.
- **`status=PENDING` (isolado):** Mantém retrocompatibilidade explícita exigida em `task012_auto_match_test.ts:480` quando consultado isoladamente sem `OVERDUE`, e exclui atrasados (`due_date >= today`) quando combinado com `OVERDUE` (`status=PENDING,OVERDUE`).

### 4.3 Alertas Proativos em `ReportingService` (`RF-137.2`)

Em [reporting-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/reporting/application/reporting-service.ts) (linha 1491):
- `repo.listOpenEntriesForCashFlowInTx` já seleciona `PENDING`, `PARTIALLY_SETTLED` e `PLANNED` com `dueDate <= soon3`.
- Alterar a linha 1491 de:
  `if (ent.status === "PLANNED") continue;`
  para:
  `if (ent.status === "PLANNED" && ent.dueDate >= today) continue;`
- **Resultado:** Previsões futuras (`dueDate >= today`) ainda `PLANNED` continuam sem gerar ruído de `ENTRY_DUE_SOON`, enquanto qualquer previsão/ocorrência `PLANNED` com `dueDate < today` passa a emitir alerta `ENTRY_OVERDUE` com severidade `"RED"`.

### 4.4 Impacto no `Saldo Comprometido` (`PD-05 = A`)

Conforme aprovado na **Decisão `PD-05 = A`**, despesas `PLANNED` vencidas (`dueDate < asOfDate`) diferenciam-se pela origem (`financial_entries.origin_type`):
- **Compromissos assumidos (`originType IN ('RECURRENCE', 'COMMITMENT')`) vencidos em `PLANNED`:** ENTREM no `Saldo Comprometido` (`committedBalanceMinor`) e em `committedCount`, reduzindo `Saldo Livre` (`freeBalanceMinor`), mesmo antes da execução diária de `OperationalWindowService`.
- **Previsões manuais (`originType = 'MANUAL'`, ou `INVOICE`/`RESERVE` fora do escopo) vencidas em `PLANNED`:** Aparecem como `"OVERDUE"` em listagens, alertas e painel operacional, mas **não** travam `Saldo Livre` enquanto permanecerem com status persistido `PLANNED`.

Alterações exatas:
1. **`apps/api/src/modules/reserves/domain/four-balances-calculator.ts`:**
   - Adicionar `readonly originType?: string;` em `CommittedExpenseInput`.
   - Adicionar `readonly asOfDate?: string;` (opcional para preservar retrocompatibilidade de testes unitários puros) aos parâmetros de `computeFourBalances`.
   - Na iteração sobre `params.expenses`:
     ```ts
     const isConfirmedInHorizon =
       (exp.status === "PENDING" || exp.status === "PARTIALLY_SETTLED") &&
       exp.dueDate <= params.horizonEndDate;
     const isOverdueCommittedForecast =
       exp.status === "PLANNED" &&
       (exp.originType === "RECURRENCE" || exp.originType === "COMMITMENT") &&
       params.asOfDate !== undefined &&
       exp.dueDate < params.asOfDate;
     if (!isConfirmedInHorizon && !isOverdueCommittedForecast) continue;
     ```
2. **`apps/api/src/modules/reserves/application/balance-summary-service.ts`:**
   - Em ambas as queries (`getOrganizationBalanceSummary` ~linha 285 e `computeContextBalanceSummaryInTx` ~linha 515), adicionar `originType: financialEntries.originType` ao `.select(...)` e atualizar o filtro `.where(...)` para:
     ```ts
     or(
       and(
         inArray(financialEntries.status, ["PENDING", "PARTIALLY_SETTLED"]),
         lte(financialEntries.dueDate, horizonEndDate),
       ),
       and(
         eq(financialEntries.status, "PLANNED"),
         inArray(financialEntries.originType, ["RECURRENCE", "COMMITMENT"]),
         lt(financialEntries.dueDate, asOfDate),
       ),
     )
     ```
   - Encaminhar `originType: exp.originType` em `viewExpensesInput` e `asOfDate` na chamada a `computeFourBalances(...)`.
3. **Alinhamento do fallback visual em `OverviewPage.tsx` (`committedSummary`):**
   - No `useMemo` de fallback (usado apenas se `balancesSummaryApi.getContextSummary` falhar), somar apenas `effectiveStatus !== "OVERDUE"` OU `status !== "PLANNED"` OU `originType === "RECURRENCE" || originType === "COMMITMENT"`, mantendo paridade absoluta com `PD-05 = A`.

### 4.5 Listagem Completa no Painel Principal (`OverviewPage.tsx` — `RF-138`, `RNF-088`)

Em [OverviewPage.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/overview/OverviewPage.tsx):

1. **Helper de paginação integral (`fetchAllEntriesPages`):**
   ```ts
   async function fetchAllEntriesPages(
     contextId: string,
     query: Omit<Parameters<typeof ledgerApi.listEntries>[1], "page" | "pageSize">,
   ): Promise<FinancialEntryDto[]> {
     const pageSize = 100; // Limite máximo de PaginationQuerySchema
     const first = await ledgerApi.listEntries(contextId, {
       ...query,
       page: 1,
       pageSize,
     });
     const items = [...first.data];
     const totalPages = first.pagination?.totalPages ?? 1;
     for (let p = 2; p <= totalPages; p++) {
       const next = await ledgerApi.listEntries(contextId, {
         ...query,
         page: p,
         pageSize,
       });
       items.push(...next.data);
     }
     return items;
   }
   ```
   *(Proteção contra sobrecarga: se `totalPages > 1`, executa páginas seguintes; em cenários típicos `< 100`, executa 1 único request).*

2. **Substituição da busca atual em `refreshWorkspace`:**
   Executar em paralelo dentro do `Promise.all` principal:
   - `overdueEntriesPromise`: `fetchAllEntriesPages(activeContext.id, { dateField: "due", status: "OVERDUE" })` — **sem `from` nem `to`**, trazendo **todas** as contas atrasadas de qualquer mês anterior ou mês atual (`PLANNED`, `PENDING` ou `PARTIALLY_SETTLED` vencidas).
   - `monthOpenEntriesPromise`: `fetchAllEntriesPages(activeContext.id, { from: bounds.from, to: bounds.to, dateField: "due", status: "PENDING,PARTIALLY_SETTLED" })` — trazendo todas as contas pendentes/parciais do mês selecionado no painel (sem perda quando houver mais de 50 lançamentos no mês).

3. **Deduplicação, ordenação e renderização sem `.slice(0, 8)`:**
   - Mesclar ambos os arrays em um `Map<string, FinancialEntryDto>` por `entry.id`.
   - Filtrar defensivamente garantindo `effectiveStatus === "OVERDUE" || effectiveStatus === "PENDING" || effectiveStatus === "PARTIALLY_SETTLED"`.
   - Ordenar:
     1. Primeiro todos os itens com `effectiveStatus === "OVERDUE"`, por `dueDate` ascendente (atraso mais antigo no topo);
     2. Em seguida os demais (`PENDING`, `PARTIALLY_SETTLED`), por `dueDate` ascendente e `description` determinística.
   - Remover `.slice(0, 8)` na renderização da lista (`pendingEntries.map(...)`), permitindo visualização completa com altura confortável/rolagem vertical quando houver listas longas (`max-h-[540px] overflow-y-auto` opcional mantendo todos os nós no DOM acessíveis e testáveis).
   - Exibir indicador explícito no cabeçalho da seção quando `overdueCount > 0` (ex.: badge vermelho `"N atrasada(s)"`) mantendo o título `"Pendências e vencimentos do mês"` para compatibilidade com navegação e suítes existentes.

---

## 5. Especificação Detalhada — FEAT-01: Subcategorias Não Únicas (`allowMultipleMonthlyEntries`)

### 5.1 Modelagem de Dados e Migration (`PD-01 = A`)

**Arquivo de migration:** `apps/api/drizzle/0011_task015_multiple_monthly_subcategories.sql`
```sql
ALTER TABLE categories
  ADD COLUMN IF NOT EXISTS allow_multiple_monthly_entries BOOLEAN NOT NULL DEFAULT FALSE;
```
- **Invariante operacional (`deploy/scripts/restore.sh`):** Mantém exatamente `35` tabelas com RLS habilitado (nenhuma nova tabela criada).
- **Retrocompatibilidade:** Todas as subcategorias e categorias existentes nas organizações/contextos passam a ter `allow_multiple_monthly_entries = false` (`DEFAULT FALSE`), preservando `100%` o comportamento anterior da `TASK-014` onde o usuário não ativar a opção.
- **Schema Drizzle (`apps/api/src/modules/organization/infrastructure/schema.ts`):**
  Adicionar em `categories`:
  ```ts
  allowMultipleMonthlyEntries: boolean("allow_multiple_monthly_entries")
    .notNull()
    .default(false),
  ```

### 5.2 Contratos Públicos (`packages/contracts/src/`)

1. **`packages/contracts/src/organization.ts`:**
   - `CategoryDtoSchema`: adicionar `allowMultipleMonthlyEntries: z.boolean().default(false)`.
   - `CreateCategoryRequestSchema`: adicionar `allowMultipleMonthlyEntries: z.boolean().optional().default(false)`.
   - `UpdateCategoryRequestSchema`: adicionar `allowMultipleMonthlyEntries: z.boolean().optional()`.

2. **`packages/contracts/src/ledger.ts`:**
   - **Remover bloqueio estático no Zod de `CreateEntryRequestSchema.superRefine` (linhas 499-506):**
     Remover `if (data.subcategoryId) { ctx.addIssue(...); }` dentro de `if (data.isUnplannedExtra)`. A validação passa a ser contextual no domínio (`LedgerService.createEntryInTx` e `ReserveService.utilizeForExpense`) consultando `categories.allow_multiple_monthly_entries` (`PD-02 = A`).
   - **Enriquecer `EntryClassificationPrefillResponseSchema` (`PD-03 = A`):**
     ```ts
     export const PrefillMonthActivitySummaryDtoSchema = z.object({
       count: z.number().int().nonnegative(),
       settledCount: z.number().int().nonnegative(),
       openCount: z.number().int().nonnegative(),
       totalSettledMinor: NonNegativeAmountMinorSchema,
       currencyCode: CurrencyCodeSchema,
     });
     export type PrefillMonthActivitySummaryDto = z.infer<
       typeof PrefillMonthActivitySummaryDtoSchema
     >;

     export const EntryClassificationPrefillResponseSchema = z.object({
       state: ClassificationPrefillStateSchema,
       competenceMonth: YearMonthSchema,
       allowMultipleMonthlyEntries: z.boolean().default(false),
       monthActivitySummary: PrefillMonthActivitySummaryDtoSchema.nullable().default(null),
       openPendingEntry: PrefillEntrySnapshotDtoSchema.nullable(),
       openPendingCandidates: z.array(PrefillEntrySnapshotDtoSchema),
       existingActiveEntry: PrefillEntrySnapshotDtoSchema.nullable(),
       suggestion: PrefillSuggestionDtoSchema.nullable(),
     });
     ```

### 5.3 Regras de Negócio e Domínio por Módulo

#### A. Organization (`apps/api/src/modules/organization/application/organization-service.ts`)
1. **`createCategory`:**
   - Se `!input.parentId && input.allowMultipleMonthlyEntries === true`: lançar `DomainInvariantError("A opção de múltiplos lançamentos mensais aplica-se apenas a subcategorias. Categorias raiz (Geral) já aceitam múltiplos lançamentos.", "VALIDATION_ERROR")`.
   - Persistir `allowMultipleMonthlyEntries: input.parentId ? Boolean(input.allowMultipleMonthlyEntries) : false` e retornar no `CategoryDto`.
2. **`updateCategory`:**
   - Se `existing.parentId === null` e `input.allowMultipleMonthlyEntries === true`: lançar o mesmo `DomainInvariantError(..., "VALIDATION_ERROR")`.
   - Se `existing.parentId !== null` e `input.allowMultipleMonthlyEntries !== undefined` e `input.allowMultipleMonthlyEntries !== existing.allowMultipleMonthlyEntries`:
     - **Transição `false -> true`:** Permitida imediatamente sem restrições.
     - **Transição `true -> false` (tornar novamente única — `PD-01 = A`):**
       1. **Preservação integral do histórico (`RF-140.3`):** **Não** bloquear a reversão devido a múltiplos lançamentos já existentes em `financial_entries` (meses passados ou mês atual); todo o histórico permanece íntegro e inalterado, e a trava de 1 lançamento por mês passa a valer apenas para novas criações ou edições futuras colidentes.
       2. Consultar `recurrence_rules` ativas com `subcategory_id = existing.id` e validar com `assertActiveRulesValidForSubcategory(activeSubRules, [], ...)`; caso haja regra de recorrência ativa incompatível com a restrição mensal (frequência sub-mensal ou múltiplas regras ativas sobrepostas), bloquear com `DomainInvariantError(..., "SUBCATEGORY_RECURRENCE_CONFLICT")`.
3. **`reparentCategory`:**
   - Quando uma subcategoria não única (`allowMultipleMonthlyEntries === true`) troca de categoria pai (`source -> novoPai`), preservar seu atributo `allowMultipleMonthlyEntries` (`organization-service.ts`). Ao rebaixar raiz -> subcategoria (`existing.parentId === null`), `allowMultipleMonthlyEntries` inicia `false` e mantém as travas atuais contra múltiplos lançamentos/regras existentes.
4. **`mergeCategory`:**
   - Quando `target` for subcategoria (`destSubcategoryId !== null`), consultar `target.allowMultipleMonthlyEntries`. Se `target.allowMultipleMonthlyEntries === true`, **pular** a verificação de colisão mensal (`firstCollision`) e **pular** `assertActiveRulesValidForSubcategory`, pois a subcategoria destino suporta múltiplos lançamentos e regras no mês. Se `source` for convertida/mesclada para uma subcategoria destino única (`!target.allowMultipleMonthlyEntries`), preservar integralmente ambos os bloqueios atuais.
   - Em `listCategories` / `toCategoryDto`: sempre mapear `allowMultipleMonthlyEntries: row.allowMultipleMonthlyEntries`.

#### B. Unicidade Condicional (`apps/api/src/modules/ledger/application/subcategory-uniqueness.ts`)
Centralizar a consulta da política da subcategoria em um helper reutilizável:
```ts
export async function loadSubcategoryMultipleAllowedInTx(
  tx: TenantTransaction,
  subcategoryId: string | null | undefined,
): Promise<boolean> {
  if (!subcategoryId) return true; // Geral (raiz) sempre permite múltiplos
  const rows = await tx.db
    .select({
      parentId: categories.parentId,
      allowMultipleMonthlyEntries: categories.allowMultipleMonthlyEntries,
    })
    .from(categories)
    .where(
      and(
        eq(categories.id, subcategoryId),
        eq(categories.organizationId, tx.organizationId),
      ),
    )
    .limit(1);
  const row = rows[0];
  if (!row) return false;
  return row.parentId === null ? true : row.allowMultipleMonthlyEntries;
}
```
Alterar os pontos em `subcategory-uniqueness.ts`:
- **`findSubcategoryMonthConflictInTx`:** Se `!params.subcategoryId`, retorna `null` (como hoje). Caso contrário, verificar `allowMultiple = await loadSubcategoryMultipleAllowedInTx(tx, params.subcategoryId)`. Se `allowMultiple === true`, retornar `null` **sem adquirir lock exclusivo por mês nem bloquear**. *(Nota: quando `false`, continua chamando `acquireSubcategoryMonthLockInTx` e verificando conflito exatamente como antes).*
- **`assertSubcategoryMonthlySlotAvailableInTx` & `assertSubcategoryMonthlySlotsAvailableBatchInTx`:** Respeitam `loadSubcategoryMultipleAllowedInTx` por `subcategoryId` único no batch (com 1 única query `inArray(categories.id, distinctSubIds)` no modo batch para zero N+1). Se `allowMultiple === true`, retornam imediatamente sem bloquear.

#### C. Lançamentos e Lançamento Extra (`LedgerService` e `ReserveService` — `PD-02 = A`)
1. **`LedgerService.createEntryInTx` (`apps/api/src/modules/ledger/application/ledger-service.ts`):**
   - Mover a validação de `if (isUnplannedExtra && input.subcategoryId)` para **após** `validateCategoryForEntryInTx(...)`:
     - Carregar `allowMultiple = await loadSubcategoryMultipleAllowedInTx(tx, input.subcategoryId ?? null)`.
     - Se `isUnplannedExtra && input.subcategoryId && !allowMultiple`: lançar `DomainInvariantError("Lançamento extra não pode ser criado em uma subcategoria (limite de 1 lançamento por mês). Utilize pagamento complementar ou lance na categoria raiz Geral.", "SUBCATEGORY_MONTHLY_ENTRY_EXISTS")`.
     - Se `isUnplannedExtra && allowMultiple`: fluxo idêntico ao de `Geral` — `plannedAmountMinor = 0n`, `effectiveInitialStatus = "PENDING"`, registra `isUnplannedExtra: true` no metadado de auditoria (`LEDGER_ENTRY_CREATED`) e liquida imediatamente com `mode: "FINAL"`, entrando em Pago/Realizado sem inflar o Previsto do mês (`PlannedVsActual` / ciclo anual)!
   - `assertSubcategoryMonthlySlotAvailableInTx` automaticamente permitirá múltiplos lançamentos normais no mês (previstos, pendentes ou quitados) quando `allowMultiple === true`, mantendo erro `422 SUBCATEGORY_MONTHLY_ENTRY_EXISTS` quando `allowMultiple === false`.
2. **`ReserveService.utilizeForExpense` (`apps/api/src/modules/reserves/application/reserve-service.ts`, linha 1707):**
   - Substituir o `if (newExp.isUnplannedExtra && newExp.subcategoryId)` estático pela mesma verificação consultando `loadSubcategoryMultipleAllowedInTx(tx, newExp.subcategoryId)`: bloqueia apenas se `!allowMultiple`.

#### D. Auto-Preenchimento Seguro (`classification-prefill-queries.ts` — `PD-03 = A`)
Em `apps/api/src/modules/ledger/application/classification-prefill-queries.ts`:
1. Determinar `allowMultiple` na abertura da query:
   - Se `subId === null`: `allowMultiple = true` (comportamento de `Geral`).
   - Se `subId !== null`: consultar `categories.allowMultipleMonthlyEntries` da subcategoria selecionada.
2. Computar `monthActivitySummary` sobre `activeEntries` (já carregados para o mês `competenceMonth`, onde `status !== 'CANCELLED'`):
   - Se `activeEntries.length > 0`:
     `monthActivitySummary = { count: activeEntries.length, settledCount, openCount: openCandidates.length, totalSettledMinor: sum(settledAmountMinor), currencyCode }`.
   - Caso contrário: `null`.
3. Regras de decisão quando `subId !== null && allowMultiple === true` (`PD-03 = A`):
   - **Nunca** retornar `state: "SUBCATEGORY_OCCUPIED"`.
   - **Se `openCandidates.length > 0`:** retornar `state: "OPEN_FORECAST"`, `openPendingEntry: openCandidates[0]`, `openPendingCandidates: openCandidates`, `allowMultipleMonthlyEntries: true`, `monthActivitySummary` (para a UI mostrar simultaneamente a previsão em aberto para baixa e o contexto de que a subcategoria aceita múltiplos lançamentos ou extra!).
   - **Se `openCandidates.length === 0` e já existem lançamentos quitados no mês (`settledEntries.length > 0`):**
     - **Não** pré-preencher o valor monetário (`suggestedAmountMinor = 0`), evitando duplicação acidental do valor pago anteriormente (`PD-03 = A`).
     - Retornar metadados opcionais úteis (última conta usada, forma de pagamento, centro de custo, moeda) em `suggestion` (`state: "HISTORY_SUGGESTION"`, `suggestedAmountMinor: 0`, `dueDate: null`, `notes: null`) + `monthActivitySummary` (para exibição do resumo discreto `"Você já tem N lançamento(s) no mês totalizando R$ X nesta subcategoria em MM/AAAA"`), **ou** se não houver histórico algum, retornar `state: "NONE"`.
     - *(Nota verificada em `QuickEntryDrawer.tsx:995-1001`: quando `sug.suggestedAmountMinor === 0`, o drawer já limpa/mantém `amountMinor = null` sem preencher `0,00` e aplica apenas conta/forma de pagamento/centro de custo!)*
   - **Se `openCandidates.length === 0` e `settledEntries.length === 0`:** mantém o fluxo padrão `RECURRENCE_SUGGESTION` -> `HISTORY_SUGGESTION` -> `NONE` normalmente.
4. Quando `subId !== null && allowMultiple === false`: comportamento 100% preservado (`OPEN_FORECAST` -> `SUBCATEGORY_OCCUPIED` -> `RECURRENCE_SUGGESTION` -> `HISTORY_SUGGESTION` -> `NONE`), com `allowMultipleMonthlyEntries: false`.

#### E. Recorrências Frequentes, Parcelamentos e Simulações (`PD-04 = A`)
1. **`RecurrenceService.validateRecurrenceSubcategoryPolicyInTx` (`recurrence-service.ts`, linha 2688):**
   - Carregar `allowMultiple = await loadSubcategoryMultipleAllowedInTx(tx, params.subcategoryId)`.
   - Se `!params.subcategoryId || allowMultiple`: retornar imediatamente (libera `DAILY`, `WEEKLY`, `BIWEEKLY_14D`, `SEMI_MONTHLY`, `CUSTOM` sub-mensal e múltiplas regras ativas na mesma subcategoria).
   - Se `!allowMultiple`: manter integralmente a trava de frequência sub-mensal e de regras sobrepostas (`SUBCATEGORY_RECURRENCE_CONFLICT`).
2. **`RecurrenceService.generateForRangeInTx` (`recurrence-service.ts`, linha 2143):**
   - Carregar `allowMultiple = await loadSubcategoryMultipleAllowedInTx(tx, rule.subcategoryId)`.
   - Executar o bloqueio por `occupiedMonths` / `seenMonthsInBatch` **apenas** quando `rule.subcategoryId && !allowMultiple && (rule.entryKind === "INCOME" || rule.entryKind === "EXPENSE")`.
   - Quando `allowMultiple === true`, todos os `writableSlots` (ex.: 4 ou 5 ocorrências semanais no mês, ou duas regras distintas na mesma subcategoria) são inseridos preservando apenas `onConflictDoNothing` em `(recurrence_rule_id, recurrence_occurrence_key)`.
3. **`CommitmentService` (`apps/api/src/modules/planning/application/commitment-service.ts`):**
   - Em geração/criação/renegociação/quitação antecipada de parcelas (`createCommitment`, `renegotiateCommitment`, `earlyPayoffCommitment`), consultar `allowMultiple = await loadSubcategoryMultipleAllowedInTx(tx, commitment.subcategoryId)`.
   - Pular verificação `seenYm.has(ym)` (linha 1709) e troca forçada para `Geral` (linhas 1113/1316) quando `allowMultiple === true` (`findSubcategoryMonthConflictInTx` já retornará `null`).
4. **`SimulationService` e `RevenueIndexationService`:**
   - `SimulationService` já delega a `assertSubcategoryMonthlySlotAvailableInTx` / `assertSubcategoryMonthlySlotsAvailableBatchInTx` — passa a respeitar automaticamente `allowMultipleMonthlyEntries`. Em cenários que simulam múltiplas ocorrências sub-mensais da mesma subcategoria não única, verificar também se há validação explícita de frequência no modo simulado e condicionar ao `!allowMultiple`.
   - `RevenueIndexationService` (`linha 1383`) já usa `findSubcategoryMonthConflictInTx`, permitindo complemento indexado na mesma subcategoria se `allowMultiple === true`.

### 5.4 Arquitetura de Interface Frontend (`FEAT-01`)

1. **`CategoryFormDrawer.tsx` & `InlineCategoryCreatePopover.tsx`:**
   - Exibir o campo/checkbox/switch `"Permitir múltiplos lançamentos por mês"` **apenas** quando tratando subcategoria (`isSubcategory` = `Boolean(selectedParentId)` ou `mode.kind === "create-child"` ou `Boolean(parentCategory)` no popover).
   - Default em criação: `false` (com microcopy clara: *"Por padrão, uma subcategoria representa uma conta/receita única no mês. Ative para gastos variáveis ou recorrentes como Supermercado, Transporte ou Frete."*).
   - Em edição (`CategoryFormDrawer` modo `edit` para subcategoria), bind com `editingCategory.allowMultipleMonthlyEntries ?? false` e enviar no payload de `updateCategory` / `createCategory`.
   - Ao desmarcar a flag em edição (`true -> false`), exibir alerta informativo discreto explicando que o histórico já registrado permanece intacto; se o backend retornar erro `422` (`SUBCATEGORY_RECURRENCE_CONFLICT`) por existir regra de recorrência ativa incompatível, exibir mensagem amigável inline (sem fechar o drawer).
2. **`CategoriesPage.tsx`:**
   - Na renderização de cada subcategoria (bloco ~linhas 1100-1122), quando `sub.allowMultipleMonthlyEntries === true`, exibir `ToneBadge` discreto (ex.: `<ToneBadge tone="accent">Múltiplos/mês</ToneBadge>` com tooltip explicativo).
3. **`QuickEntryDrawer.tsx` (`PD-02 = A` e `PD-03 = A`):**
   - Substituir checks baseados apenas em `!subcategoryId` por:
     ```ts
     const selectedSubcategoryObj = subcategoryId
       ? subcategories.find((c) => c.id === subcategoryId) ?? null
       : null;
     const isMultipleAllowedForSelection =
       !subcategoryId ||
       Boolean(
         classificationPrefill?.allowMultipleMonthlyEntries ??
           selectedSubcategoryObj?.allowMultipleMonthlyEntries,
       );
     const isSingleMonthlySubcategory = Boolean(subcategoryId) && !isMultipleAllowedForSelection;
     ```
   - **Bloqueio (`SUBCATEGORY_OCCUPIED` / duplicidade não paga):** ativo **somente** quando `isSingleMonthlySubcategory === true`.
   - **Escolha Baixa vs Novo Lançamento/Extra (`OPEN_FORECAST`):** Quando `isMultipleAllowedForSelection === true` e houver `sortedPendingMatches.length > 0`, permitir alternar livremente entre `"Dar baixa em uma previsão existente"` (`MATCH`), `"Novo lançamento separado"` (ou criar novo lançamento previsto/pago normal — atenção: se `isMultipleAllowedForSelection === true` e o usuário NÃO marcar `"É um lançamento extra"`, ele pode criar um segundo lançamento normal previsto/realizado sem ser forçado a marcar extra nem dar baixa no anterior!) e `"É um lançamento extra (não aumentar o Previsto do mês)"` (`EXTRA`).
     - *Nota de UX importante:* Quando `settledNow === true` e `sortedPendingMatches.length > 0` em subcategoria não única, oferecer 3 opções claras (ou Baixar previsão / Novo lançamento normal / Lançamento extra não previsto) e, quando `sortedPendingMatches.length === 0`, exibir o checkbox `"Lançamento extra não previsto (não aumentar o Previsto do mês)"` sempre que `isMultipleAllowedForSelection === true`!
   - **Resumo de atividade do mês (`PD-03 = A`):** Quando `classificationPrefill?.monthActivitySummary && isMultipleAllowedForSelection`, renderizar banner informativo discreto (ex.: `"Você já tem ${count} lançamento(s) nesta subcategoria em ${MM/AAAA} (${settledCount} quitado(s) · ${formatCurrency(totalSettledMinor)})"`) — mantendo o campo `Valor` em branco caso não haja previsão selecionada para baixa.
4. **`EditEntryModal.tsx`:**
   - Ao editar a classificação (`subcategoryId`) de um lançamento já existente em uma subcategoria não única, respeitar que não há trava de unicidade caso `targetSub.allowMultipleMonthlyEntries === true` (atualizando tratamento de erro se tentar mover para subcategoria única já ocupada).
5. **`RecurrenceRuleDrawer.tsx` & `CommitmentDrawer.tsx`:**
   - Verificar `selectedSubcategory.allowMultipleMonthlyEntries`:
     - Quando `!subcategoryId || selectedSubcategory.allowMultipleMonthlyEntries`: liberar todas as frequências (`DAILY`, `WEEKLY`, `BIWEEKLY_14D`, `SEMI_MONTHLY`, `MONTHLY`, etc.) sem desabilitar nem exibir aviso de restrição.
     - Quando `selectedSubcategory && !selectedSubcategory.allowMultipleMonthlyEntries`: manter aviso e seleção restrita à regra de 1/mês.
6. **`helpCatalog.ts`:**
   - Atualizar tópicos `"entry.subcategoryMonthlyUniqueness"` e `"entry.matchPendingOrExtra"` documentando que subcategorias podem ser configuradas individualmente com `"Permitir múltiplos lançamentos por mês"` e suportar `"Lançamento extra"`.

---

## 6. Concorrência, Tratamento de Erros e Resiliência

| Risco / Cenário | Mecanismo Arquitetural | Código / Comportamento Esperado |
| :--- | :--- | :--- |
| Duas requisições simultâneas criando entrada em subcategoria **única** (`allowMultiple = false`) no mesmo mês | `acquireSubcategoryMonthLockInTx` (`pg_advisory_xact_lock` determinístico por `(contextId, entryKind, subcategoryId, YYYY-MM)`) dentro da transação | Serializa criação e a segunda falha com HTTP `422` (`SUBCATEGORY_MONTHLY_ENTRY_EXISTS`). |
| Duas requisições simultâneas em subcategoria **não única** (`allowMultiple = true`) | Lock por mês da subcategoria **não** é adquirido; apenas concorrência normal no `financial_entries` e saldo de conta | Ambas completam com sucesso sem contenção artificial. |
| Reconciliação automática rodando ao mesmo tempo em múltiplas réplicas ou CLI + API | `tryRunWithAdvisoryLock(..., RECURRENCE_RECONCILIATION_LOCK_ID)` + índice parcial `entries_rec_idemp_uq` + `ON CONFLICT DO NOTHING` | Apenas 1 executor roda por vez; múltiplas execuções nunca geram duplicatas nem ressuscitam `CANCELLED`. |
| Desativação de `allowMultipleMonthlyEntries` (`true -> false`) com histórico múltiplo ou regra ativa incompatível (`PD-01 = A`) | Preserva 100% do histórico existente em `financial_entries` (trava vale apenas para novas criações/edições colidentes) e valida `recurrence_rules` ativas via `assertActiveRulesValidForSubcategory` antes do `UPDATE` | Reversão permitida quando houver apenas múltiplos lançamentos históricos; bloqueada com HTTP `422` (`SUBCATEGORY_RECURRENCE_CONFLICT`) apenas se houver regra ativa sub-mensal ou sobreposta. |
| Ocorrência única com valor planejado vs extra em subcategoria **única** | Validação transacional no `LedgerService.createEntryInTx` e `ReserveService.utilizeForExpense` após carregar `categories` | HTTP `422` (`SUBCATEGORY_MONTHLY_ENTRY_EXISTS`) se `allowMultipleMonthlyEntries === false`. |

---

## 7. Plano de Deploy e Runbook de Produção (`BUG-01`)

1. **Migration (`0011_task015_multiple_monthly_subcategories.sql`):** executada pelo serviço `migrate` no `docker-compose.yml` antes do boot da `api`. Verifica zero impacto na contagem de 35 tabelas RLS de `deploy/scripts/restore.sh`.
2. **Reconciliação Automática pós-Deploy:** ao subir o container `api`, `main.ts` executa `RecurrenceReconciliationService.reconcileAllActiveContexts(config.ADMIN_DATABASE_URL)` protegido por `RECURRENCE_RECONCILIATION_LOCK_ID`.
3. **Verificação / Dry-run manual em produção (opcional para operador):**
   - Dry-run focado no caso reportado:  
     `deno task reconcile:recurrences --dry-run --rule-id=01a28199-dba2-71c9-b438-65c38c531e3e`
   - Execução manual explícita (se necessário fora do boot):  
     `deno task reconcile:recurrences --all`
4. **Resultado Esperado para o Caso `aline` (`01a26188-6de7-7d96-be33-62cf05ea007c`):**
   - Contexto `Pais` (`01a2815c-c9c1-71dd-a804-4bf7f894e1a1`), Regra `01a28199-dba2-71c9-b438-65c38c531e3e` (`Despesas Pessoais · Mesada`, `EXPENSE`, `MONTHLY`, `nominal_day = 1`, `start_date = 2026-12-01`, `default_amount_minor = 50000`, `status = ACTIVE`):
   - Ciclo `2026` (`ACTIVE`): materializa ocorrência `recurrenceOccurrenceKey = '2026-12'`, `dueDate = '2026-12-01'`, `competenceDate = '2026-12-01'`, `plannedAmountMinor = 50000n`.
   - Ciclo `2027` (`PLANNING`): permanece sem materialização até o fechamento/ativação do ciclo, quando `confirmCloseCycle` materializará `2027`.
   - Por efeito de **BUG-02** (`PD-05 = A`), em data atual `> 2026-12-01`, essa ocorrência vencida será exibida no topo do painel `OverviewPage.tsx` com badge `"Atrasado"` (`effectiveStatus === "OVERDUE"`), gerará alerta `ENTRY_OVERDUE` e integrará `Saldo Comprometido` (`committedBalanceMinor`).

---

## 8. Matriz de Verificação (Rastreabilidade com Cenários de Aceitação)

| Cenário (`TASK-015-requirements.md`) | Camada / Teste Responsável | Verificação Principal |
| :--- | :--- | :--- |
| **Cenário 01** (`updateRecurrence` com `startDate`/`nominalDay` gera ocorrência) | API Integration (`recurrences`) + UI (`planning_ui`) | `PATCH /recurrences/:id` retorna `generatedCount >= 1`; mês `2026-12` criado sem duplicatas; ocorrência `CANCELLED` nunca é recriada; edição apenas de valor não recria mês passado hard-deleted. |
| **Cenário 02** (Reconciliador idempotente em `aline` / `01a28199-...`) | API Integration / CLI Test | Reconciliador cria exatamente 1 ocorrência em `2026` (`ACTIVE`), 0 em `2027` (`PLANNING`), 2ª execução gera `0` novas linhas. |
| **Cenário 03** (`PLANNED` vencido -> `OVERDUE` + `PD-05 = A`) | Domain (`balance_calculator_test.ts`, `reserves_domain_test.ts`) + API Integration | `computeEffectiveEntryStatus("PLANNED", past, today) === "OVERDUE"`; `status=OVERDUE` lista; `ENTRY_OVERDUE` emitido; `RECURRENCE`/`COMMITMENT` vencido soma em `committedBalanceMinor` e `MANUAL` `PLANNED` vencido não reduz `freeBalanceMinor`. |
| **Cenário 04** (`OverviewPage` sem truncamento nem perda entre meses) | UI Test (`OverviewPage`) | Conta `PLANNED` atrasada de mês anterior + > 50 itens no mês atual exibidos integralmente com atrasados ordenados no topo e sem corte `.slice(0, 8)`. |
| **Cenário 05** (Criar/editar subcategoria com `allowMultipleMonthlyEntries = true` e reverter preservando histórico — `PD-01 = A`) | API Integration (`categories`) + UI (`CategoryFormDrawer`, `CategoriesPage`) | Flag persistida e exibida com badge; reverter `true -> false` preserva 100% dos lançamentos existentes e aplica trava apenas para novos lançamentos/edições, bloqueando com `422` (`SUBCATEGORY_RECURRENCE_CONFLICT`) apenas se houver regra de recorrência ativa incompatível. |
| **Cenário 06** (Múltiplos lançamentos normais no mês na subcategoria não única) | API Integration (`ledger`) + UI (`QuickEntryDrawer`) | 2+ lançamentos previstos/pagos no mesmo mês aceitos sem `422`; subcategoria única (`false`) mantém `422`. |
| **Cenário 07** (`isUnplannedExtra` na subcategoria não única — `PD-02 = A`) | Contracts + API Integration + UI (`QuickEntryDrawer`) | `plannedAmountMinor = 0`, `isUnplannedExtra = true` aceito em subcategoria `true`, bloqueado com `422` em subcategoria `false`. |
| **Cenário 08** (Auto-preenchimento `PD-03 = A`) | API Integration (`classification-prefill`) + UI (`QuickEntryDrawer`) | Após quitado no mês, não bloqueia (`SUBCATEGORY_OCCUPIED` ausente), retorna `monthActivitySummary`, não preenche `Valor` anterior automaticamente. |
| **Cenário 09** (Recorrências frequentes e múltiplas regras — `PD-04 = A`) | API Integration (`recurrences`) + UI (`RecurrenceRuleDrawer`) | Regra `WEEKLY` / 2 regras na mesma subcategoria `true` materializam todas as ocorrências do mês no ciclo ativo. |
| **Cenário 10** (`confirmCloseCycle` ativa regras pós-`prepareClosure`) | API Integration (`annual_cycles`) | Regra `ACTIVE` criada entre `prepareClosure` e `confirmCloseCycle` gera ocorrências em `Y+1`; regra `EXCLUDED` continua excluída. |
| **Cenário 11** (`RecurrenceRuleDrawer` aviso `startDate > nominalDay`) | UI Test (`planning_ui` / `RecurrenceRuleDrawer`) | Aviso informativo renderizado antes de salvar quando `day(startDate) > nominalDay`. |

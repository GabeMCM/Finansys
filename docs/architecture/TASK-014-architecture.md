# TASK-014 — Arquitetura Técnica: Auto-Preenchimento por Categoria/Subcategoria e Unicidade Mensal por Subcategoria

- **ID da Demanda:** TASK-014
- **Etapa do Roadmap:** Etapa 11 — Lançamento Guiado por Classificação (Auto-Preenchimento) & Regra de Unicidade Mensal por Subcategoria
- **Status:** Arquitetura Concluída (`PD-01` a `PD-04` Opção A Aprovadas pelo PO)
- **Data:** 2026-12-15
- **Responsável:** Solution Architect
- **Referências:**
  - Requisitos Aprovados: [TASK-014-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-014-requirements.md)
  - ADRs Etapa 11: [TASK-014-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-014-adr.md) (`ADR-040`, `ADR-041`)
  - Controle da Demanda: [TASK-014.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-014.md)

---

## 1. Visão Geral e Mapeamento das Decisões Aprovadas (`PD-01` a `PD-04`)

A **TASK-014** inverte e simplifica o fluxo de registro financeiro colocando **Categoria / Subcategoria** no centro do lançamento: ao escolher a classificação e o mês de competência, o sistema resolve em **uma única chamada HTTP** se existe previsão em aberto para baixa imediata, se a subcategoria já está ocupada no mês ou se há sugestão de recorrência/histórico; e garante atomicamente que cada **Subcategoria** tenha no máximo **1 lançamento ativo por mês/natureza/perfil**.

```mermaid
flowchart TD
    UI["QuickEntryDrawer (1o Categoria + Subcategoria -> CompetenceMonth)"] -->|"1 chamada HTTP"| Prefill["GET /contexts/:ctx/entries/classification-prefill"]

    Prefill -->|"1. Subcategoria c/ SETTLED no mes"| Occ["SUBCATEGORY_OCCUPIED (banner + atalho Editar/Ver)"]
    Prefill -->|"2. Previsao aberta no mes"| Open["OPEN_FORECAST (auto-preenche valor, conta, forma, CC, notas, vencimento)"]
    Prefill -->|"3. 0 previsoes no mes"| Hist{"Regra recorrente ou ultimo lancamento?"}
    Hist -->|Sim| Sug["RECURRENCE_SUGGESTION / HISTORY_SUGGESTION (PD-01)"]
    Hist -->|Nao| Free["NONE (campos livres)"]

    UI -->|"Salvar"| Write["POST /entries | PATCH /entries/:id | Recurrence | Commitment"]
    Write --> Guard["assertSubcategoryMonthlySlotAvailableInTx (pg_advisory_xact_lock + FOR UPDATE)"]
    Guard -->|"matchPendingEntryId"| Settle["Baixa atomica na previsao unica (PARTIAL ou FINAL)"]
    Guard -->|"isUnplannedExtra com subcategoryId != null"| BlockExtra["422 SUBCATEGORY_MONTHLY_ENTRY_EXISTS"]
    Guard -->|"Geral (subcategoryId = null)"| AllowMulti["Multiplos lancamentos livres (PD-03)"]
```

| Decisão Aprovada (`PO`) | Diretriz Arquitetural |
| :--- | :--- |
| **`PD-01` Opção A (Sugestão Fallback)** | Quando não houver previsão em aberto no mês `YYYY-MM`, sugerir Valor, Conta, Forma e Centro de Custo pela regra recorrente ativa ou pelo último lançamento realizado na mesma classificação, indicando a origem claramente. |
| **`PD-02` Opção A (Unicidade Estrita em Subcategoria)** | Máximo 1 lançamento ativo (`status <> 'CANCELLED'`) por `(organizationId, contextId, entryKind, subcategoryId, YYYY-MM)` quando `subcategoryId IS NOT NULL`. Bloqueia 2ª previsão e `isUnplannedExtra` na subcategoria, preservando múltiplos pagamentos parciais sobre o único lançamento e dados históricos legados. |
| **`PD-03` Opção A (`Geral`, Recorrências & Cartão)** | Categoria Raiz `Geral` (`subcategoryId IS NULL`) e Compras no Cartão continuam aceitando múltiplos lançamentos no mês; recorrências/compromissos sub-mensais (`DAILY`, `WEEKLY`, `BIWEEKLY_14D`, `SEMI_MONTHLY`) exigem `subcategoryId = null`. |
| **`PD-04` Opção A (Semântica de Data na Baixa)** | Em `"Sim, já paguei/recebi"`, mantém a data padrão em **Hoje** exibindo `"Vencimento previsto: DD/MM/AAAA"` + botão 1-clique `"Usar vencimento"` (e alinha `competenceDate` ao mês da previsão); em `"Ainda vou pagar/receber"`, assume automaticamente o `dueDate` da previsão/sugestão. |

---

## 2. Estrutura de Arquivos e Camadas DDD

```text
packages/contracts/src/
├── common/
│   └── errors.ts                     # + ErrorCode: SUBCATEGORY_MONTHLY_ENTRY_EXISTS
└── ledger.ts                         # + ClassificationPrefillQuerySchema, ClassificationPrefillResponseSchema,
                                      #   PrefillEntrySnapshotDtoSchema, PrefillSuggestionDtoSchema;
                                      # + superRefine em CreateEntryRequestSchema bloqueando isUnplannedExtra + subcategoryId

apps/api/
├── drizzle/
│   └── 0010_subcategory_uniqueness_and_prefill_stage11.sql  # Apenas índice não-único de lookup rápido (sem alterar restore.sh)
└── src/modules/
    ├── ledger/
    │   ├── application/subcategory-uniqueness.ts            # Guarda atômica pg_advisory_xact_lock + FOR UPDATE + metadata de conflito
    │   ├── application/classification-prefill-queries.ts    # Consultas em paralelo sem N+1 p/ endpoint /classification-prefill
    │   ├── application/ledger-service.ts                    # getClassificationPrefill, createEntryInTx, updateEntry
    │   └── interface/http/ledger.routes.ts                  # GET /contexts/:contextId/entries/classification-prefill
    ├── planning/
    │   ├── application/recurrence-service.ts                # Bloqueio frequência sub-mensal, regra duplicada e geração em mês ocupado
    │   ├── application/commitment-service.ts                # Bloqueio frequência sub-mensal, colisão de parcelas e ajuste em anticipateInstallments
    │   ├── application/simulation-service.ts                # Guarda na promoção de ADD_ONE_OFF / ADD_RECURRENCE
    │   ├── application/annual-cycle-service.ts              # Respeito à unicidade ao materializar itens manuais na virada
    │   └── application/revenue-indexation-service.ts        # createComplementaryAdjustment aloca em subcategoryId = null se mês já ocupado
    ├── reserves/
    │   └── application/reserve-service.ts                   # utilizeForExpense: repassar/validar isUnplannedExtra vs subcategoryId
    └── organization/
        └── application/organization-service.ts              # mergeCategory entre subcategorias valida ausência de colisão no mês

apps/web/src/
├── shared/
│   ├── api/services.ts               # ledgerApi.getClassificationPrefill(contextId, query)
│   ├── errors/humanizeError.ts       # Mensagem humana p/ SUBCATEGORY_MONTHLY_ENTRY_EXISTS + extração de metadados de ação
│   └── help/helpCatalog.ts           # RNF-084 / RF-133.3: guia ? atualizado com auto-preenchimento e regra 1/mês por subcategoria
└── features/
    ├── ledger/
    │   ├── QuickEntryDrawer.tsx      # Ordem Top-Down, chamada prefill, anti-sobrescrita, "Usar vencimento", "Restaurar valor", banners PD-02
    │   └── EditEntryModal.tsx        # Mensagem/detalhe claro se alterar subcategoria/mês colidir com outro lançamento
    └── planning/
        ├── RecurrenceRuleDrawer.tsx  # Validação preventiva de frequência semanal/quinzenal/diária quando subcategoryId != null
        └── CommitmentDrawer.tsx      # Idem em financiamentos sub-mensais + aviso de conflito
```

---

## 3. Endpoint Unificado `GET /contexts/:contextId/entries/classification-prefill`

### 3.1. Execução Determinística Sem N+1 (`classification-prefill-queries.ts`)

Dentro de `uow.withTenant(organizationId, userId)` com permissão `entry:read` no `contextId` (e proteção anti-IDOR caso `categoryId` / `subcategoryId` não pertençam ao `(organizationId, contextId)`):

1. **Validação de Classificação no Contexto:**
   - Busca `categoryId` (e opcional `subcategoryId`) em `categories`. Se `categoryId` não existir no `(organizationId, contextId)`, registra `ANOMALOUS_RESOURCE_ACCESS` e retorna `404`. Se `category.nature !== query.entryKind` (ex.: durante alternância rápida de aba na UI antes de limpar seleção), retorna `{ state: "NONE", ... }` limpo em vez de erro ruidoso.
   - Se `subcategoryId != null`, valida `sub.parentId === categoryId`.
2. **Busca de Ocupação e Previsões no Mês (`competenceMonth = YYYY-MM`):**
   - Calcula `monthStart = "${YYYY}-${MM}-01"` e `monthEnd` (`CivilDate.fromParts(year, month, daysInMonth(year, month))`).
   - Busca em `financial_entries` onde:
     `organization_id = orgId AND context_id = contextId AND entry_kind = query.entryKind AND status <> 'CANCELLED' AND competence_date BETWEEN monthStart AND monthEnd`
     e:
     - Se `subcategoryId != null`: `subcategory_id = query.subcategoryId`;
     - Se `subcategoryId == null` (`Geral`): `category_id = query.categoryId AND subcategory_id IS NULL`.
   - Enriquece as entradas encontradas em lote (`enrichEntriesInTx` + nomes de conta prevista e forma de pagamento prevista/liquidada).
3. **Resolução de Estado (`state`):**
   - **Caso A (`subcategoryId != null` e existe entrada já `SETTLED`):**
     Retorna `state: "SUBCATEGORY_OCCUPIED"`, `existingActiveEntry: <entrada enriquecida>`, `openPendingEntry: null`, `openPendingCandidates: []`, `suggestion: null`.
   - **Caso B (Existem uma ou mais entradas abertas `status IN ('PLANNED', 'PENDING', 'PARTIALLY_SETTLED')`):**
     Ordena por `dueDate ASC, createdAt ASC`. Retorna `state: "OPEN_FORECAST"`, `openPendingEntry: candidates[0]`, `openPendingCandidates: candidates`, `existingActiveEntry: null`, `suggestion: null`.
     *(Se `subcategoryId != null`, existe no máximo 1 candidata; se `subcategoryId == null`, `openPendingCandidates` lista todas as previsões abertas de `Geral` naquele mês para escolha explícita no drawer!)*
   - **Caso C (`0` lançamentos ativos no mês ➔ Fallback `PD-01`):**
     Executa em `Promise.all`:
     1. Busca regra ativa em `recurrence_rules` com `status = 'ACTIVE'`, `entry_kind = query.entryKind`, `category_id = query.categoryId`, `subcategory_id IS NOT DISTINCT FROM query.subcategoryId`, `start_date <= monthEnd` e `(end_date IS NULL OR end_date >= monthStart)` (`LIMIT 1`).
        - Se encontrada: calcula a data nominal esperada no mês `competenceMonth` via motor civil (`nominalDay`, respeitando `shortMonthPolicy` / `weekendPolicy`), resolve nome de conta/forma prevista e retorna `state: "RECURRENCE_SUGGESTION"` (`suggestedAmountMinor = defaultAmountMinor`, `dueDate` calculada, `amountMode`, `indexation`).
     2. Busca último lançamento não cancelado (`status <> 'CANCELLED'`) na mesma `(contextId, entryKind, categoryId, subcategoryId)` ordenado por `competence_date DESC, created_at DESC LIMIT 1`.
        - Se encontrado: retorna `state: "HISTORY_SUGGESTION"` usando `suggestedAmountMinor = last.settledAmountMinor > 0n ? last.settledAmountMinor : last.plannedAmountMinor`, última conta/forma efetiva (priorizando última liquidação ativa no `ledger_movements` ou `expectedAccountId`/`expectedPaymentMethodId`), `costCenterId`, `referenceYearMonth = last.competenceDate.slice(0, 7)` e `sourceLabel = "Sugerido com base no último lançamento de MM/AAAA"`.
     3. Se ambos ausentes: retorna `state: "NONE"`.

---

## 4. Garantia Atômica de Unicidade Mensal por Subcategoria (`PD-02`, `PD-03`)

### 4.1. Migração Leve `0010_subcategory_uniqueness_and_prefill_stage11.sql`
Não cria nenhuma tabela nova (preservando `v_expected_count := 35` em `deploy/scripts/restore.sh`) e **não** aplica `CREATE UNIQUE INDEX` sobre histórico legado (`RF-133.2`):

```sql
-- ============================================================================
-- Stage 11: Índice de Lookup Rápido para Unicidade e Prefill (TASK-014)
-- Nota: Preserva 100% dos registros legados anteriores sem falha de migração (RF-133.2)
-- ============================================================================

CREATE INDEX IF NOT EXISTS entries_subcat_month_lookup_idx
  ON financial_entries (organization_id, context_id, entry_kind, subcategory_id, competence_date)
  WHERE subcategory_id IS NOT NULL AND status <> 'CANCELLED';

CREATE INDEX IF NOT EXISTS rec_ctx_subcat_active_idx
  ON recurrence_rules (organization_id, context_id, entry_kind, subcategory_id)
  WHERE subcategory_id IS NOT NULL AND status = 'ACTIVE';
```

### 4.2. Guarda Atômica `assertSubcategoryMonthlySlotAvailableInTx` (`subcategory-uniqueness.ts`)
```ts
// Algoritmo determinístico executado dentro da TenantTransaction
export async function assertSubcategoryMonthlySlotAvailableInTx(
  tx: TenantTransaction,
  params: {
    contextId: string;
    entryKind: "INCOME" | "EXPENSE";
    subcategoryId: string | null | undefined;
    competenceMonth: string; // YYYY-MM
    excludeEntryId?: string;
    subcategoryName?: string;
  },
): Promise<void>
```
1. Se `!params.subcategoryId`: retorna imediatamente (`Geral` permite múltiplos lançamentos — `PD-03`).
2. Calcula `monthStart` e `monthEnd` de `params.competenceMonth` (`YYYY-MM`).
3. Adquire lock transacional exclusivo por chave no PostgreSQL:
   ```sql
   SELECT pg_advisory_xact_lock(
     hashtext('subcat_month:' || $orgId || ':' || $contextId || ':' || $entryKind || ':' || $subcategoryId || ':' || $ym),
     hashtext($subcategoryId || ':' || $ym)
   )
   ```
   *(Uso de dois hashes `int4` reduz colisão a ~$2^{-64}$ e serializa concorrência mesmo quando ainda há `0` linhas na tabela, evitando phantom inserts no `Cenário 10`!)*
4. Consulta em `financial_entries` com `.for("update")` `LIMIT 1`:
   - `organization_id = tx.organizationId`
   - `context_id = params.contextId`
   - `entry_kind = params.entryKind`
   - `subcategory_id = params.subcategoryId`
   - `competence_date BETWEEN monthStart AND monthEnd`
   - `status <> 'CANCELLED'`
   - `AND id <> params.excludeEntryId` (quando aplicável)
5. Se existir `conflict`: lança `DomainInvariantError`:
   - `code`: `"SUBCATEGORY_MONTHLY_ENTRY_EXISTS"` (`status: 422`)
   - `message`: em português cotidiano claro (ex.: `"A subcategoria \"Aluguel\" já possui um lançamento ativo em 12/2026 (Quitado · R$ 1.800,00). Você pode editar o lançamento existente ou lançar na categoria raiz Geral."`)
   - `details`: metadados estruturados (`field: "subcategoryId"`, `code: "SUBCATEGORY_MONTHLY_ENTRY_EXISTS"`, `reason: JSON` ou campos no erro/reason para inspeção programática + vínculo no frontend se desejar).

> **Ordenação de Locks em Lote (`CommitmentService` / `AnnualCycleService`):** Quando uma operação verificar e inserir múltiplas `(subcategoryId, YYYY-MM)` na mesma transação (ex.: financiamento de 12 meses), ordenar os slots lexicograficamente por `${subcategoryId}:${yearMonth}` antes de adquirir `pg_advisory_xact_lock`, eliminando qualquer possibilidade de deadlock.

### 4.3. Cobertura Completa nos Pontos de Escrita & Exceções Seguras

| Ponto de Escrita | Regra Aplicada | Exceção / Fluxo Permitido |
| :--- | :--- | :--- |
| **`LedgerService.createEntryInTx`** | Se `input.matchPendingEntryId` estiver presente: executa `settleEntryInTx` sobre a entrada única (não cria nova linha).<br>Se `!input.matchPendingEntryId`: rejeita `isUnplannedExtra = true` quando `input.subcategoryId != null` (`422 SUBCATEGORY_MONTHLY_ENTRY_EXISTS`); caso contrário chama `assertSubcategoryMonthlySlotAvailableInTx`. | `matchPendingEntryId` (baixa na previsão existente), múltiplos lançamentos em `Geral` (`subcategoryId = null`) e `isUnplannedExtra = true` apenas em `Geral`. |
| **`LedgerService.updateEntry`** | Se `nextSubcategoryId !== null` e houve alteração de `subcategoryId`, `entryKind` ou mês (`YYYY-MM`) de `competenceDate`, chama `assertSubcategoryMonthlySlotAvailableInTx(..., { excludeEntryId: existing.id })`. | Editar valor, conta, forma, notas, dia dentro do mesmo mês, ou mover para `Geral` (`subcategoryId = null`). |
| **`LedgerService.settleEntryInTx`** | Permite múltiplas liquidações parciais (`PARTIALLY_SETTLED`) sobre o único lançamento da subcategoria (`RF-131.4`, `Cenário 07`). | Pagamento em 2+ parcelas no mesmo único lançamento. |
| **`RecurrenceService`** | 1. Se `subcategoryId != null` e frequência puder gerar `> 1` ocorrência no mês (`DAILY`, `WEEKLY`, `BIWEEKLY_14D`, `SEMI_MONTHLY`, ou `CUSTOM` `< 28` dias / `< 4` semanas): bloqueia criação/edição com `422` orientando usar `Geral` ou frequência `Mensal+`.<br>2. Ao criar/editar/retomar regra `ACTIVE` com `subcategoryId != null`, valida ausência de outra regra `ACTIVE` com mesma `(contextId, entryKind, subcategoryId)` e vigência sobreposta.<br>3. Em `generateForRangeInTx`: antes de inserir cada mês com `subcategoryId != null`, adquire `pg_advisory_xact_lock` e verifica se o mês já está ocupado por lançamento ativo (ex.: manual/compromisso), pulando/avisando ou bloqueando conforme contexto sem duplicar! | Regras em `Geral` (`subcategoryId = null`) ou em meses/vigências sem sobreposição. |
| **`CommitmentService`** | 1. Bloqueia frequências sub-mensais (`BIWEEKLY_14D`, `SEMI_MONTHLY`, `CUSTOM < 28d`) com `subcategoryId != null`.<br>2. Em `createCommitment`, `updateCommitment` e `renegotiate`, chama `assertSubcategoryMonthlySlotAvailableInTx` em ordem determinística para cada parcela aberta.<br>3. Em `anticipateInstallments`: ao antecipar parcela futura com `subcategoryId != null`, preserva o `competenceDate` original caso o mês da `settlementDate` já esteja ocupado por outra parcela da mesma subcategoria. | Parcelas mensais+ em meses distintos e quitação/antecipação múltipla sem colisão de competência. |
| **`RevenueIndexationService`** | Em `createComplementaryAdjustment` (Etapa 8), se `originalExp.subcategoryId !== null` e `compDate.slice(0, 7)` estiver ocupado por `originalExp`, aloca o ajuste complementar na categoria pai (`subcategoryId: null`, mantendo `categoryId` para DRE/orçamento). | Preserva 100% os ajustes pós-pagamento da Etapa 8. |
| **`SimulationService` & `AnnualCycleService` & `OrganizationModuleService`** | `SimulationService.promoteSimulation` e `AnnualCycleService` validam `assertSubcategoryMonthlySlotAvailableInTx`; `OrganizationModuleService.mergeCategory` entre duas subcategorias verifica antes do `UPDATE` se há colisão no mesmo `(entryKind, YYYY-MM)` em ciclos abertos (`422 SUBCATEGORY_MONTHLY_ENTRY_EXISTS`). | Mesclagem de subcategoria para categoria raiz (`Geral`) sempre livre. |
| **`CreditCardService`** | Nenhuma restrição de unicidade mensal em `credit_card_purchases` / `credit_card_invoice_items` (`PD-03`, `RF-132.3`). | Múltiplas compras no cartão na mesma subcategoria/mês. |

---

## 5. Contratos Zod e Erros (`packages/contracts/src/`)

### 5.1. `packages/contracts/src/common/errors.ts`
Adicionar `"SUBCATEGORY_MONTHLY_ENTRY_EXISTS"` ao `ErrorCodeSchema` e traduzir em `apps/web/src/shared/errors/humanizeError.ts` com linguagem 100% humana (`RF-133`, `RNF-084`).

### 5.2. `packages/contracts/src/common/primitives.ts` & `ledger.ts`
> **Prevenção de Ciclo ES Module:** Como `planning.ts` importa `ledger.ts`, mover `YearMonthSchema` (`/^\d{4}-(0[1-9]|1[0-2])$/`) para `common/primitives.ts` e re-exportá-la em `planning.ts` (sem quebrar imports existentes).

```ts
export const PrefillEntrySnapshotDtoSchema = FinancialEntryDtoSchema;
export type PrefillEntrySnapshotDto = z.infer<typeof PrefillEntrySnapshotDtoSchema>;

export const PrefillSuggestionDtoSchema = z.object({
  source: z.enum(["RECURRENCE_RULE", "LAST_ENTRY"]),
  sourceLabel: z.string(),
  referenceYearMonth: YearMonthSchema.nullable(),
  suggestedAmountMinor: NonNegativeAmountMinorSchema,
  currencyCode: CurrencyCodeSchema,
  dueDate: CivilDateSchema.nullable(),
  expectedAccountId: UuidSchema.nullable(),
  expectedAccountName: z.string().nullable(),
  expectedPaymentMethodId: UuidSchema.nullable(),
  expectedPaymentMethodName: z.string().nullable(),
  costCenterId: UuidSchema.nullable(),
  notes: z.string().nullable(),
  amountMode: AmountModeSchema.default("FIXED"),
  indexation: ExpenseIndexationDtoSchema.nullable().default(null),
  recurrenceRuleId: UuidSchema.nullable(),
});
export type PrefillSuggestionDto = z.infer<typeof PrefillSuggestionDtoSchema>;

export const ClassificationPrefillStateSchema = z.enum([
  "SUBCATEGORY_OCCUPIED",
  "OPEN_FORECAST",
  "RECURRENCE_SUGGESTION",
  "HISTORY_SUGGESTION",
  "NONE",
]);

export const ClassificationPrefillQuerySchema = z.object({
  entryKind: EntryKindSchema,
  categoryId: UuidSchema,
  subcategoryId: z.preprocess(
    (v) => (v === "" ? null : v),
    UuidSchema.nullable().optional(),
  ),
  competenceMonth: YearMonthSchema,
});

export const ClassificationPrefillResponseSchema = z.object({
  state: ClassificationPrefillStateSchema,
  competenceMonth: YearMonthSchema,
  openPendingEntry: PrefillEntrySnapshotDtoSchema.nullable(),
  openPendingCandidates: z.array(PrefillEntrySnapshotDtoSchema),
  existingActiveEntry: PrefillEntrySnapshotDtoSchema.nullable(),
  suggestion: PrefillSuggestionDtoSchema.nullable(),
});
```

- **Validação em `CreateEntryRequestSchema`:** adicionar no `.superRefine` que `if (data.isUnplannedExtra && data.subcategoryId)` falha com `path: ["subcategoryId"]` e mensagem `"Lançamento extra não pode ser criado em uma subcategoria (limite de 1 lançamento por mês). Utilize pagamento complementar ou lance na categoria raiz Geral."`.
- **Rota HTTP (`apps/api/src/modules/ledger/interface/http/ledger.routes.ts`):** registrar `router.get("/contexts/:contextId/entries/classification-prefill", ...)` (antes de eventuais rotas dinâmicas sob `/contexts/:contextId/entries/:id`).

---

## 6. Diretrizes de Interface Web & Plano de Verificação

1. **Ordem Top-Down & Preenchimento Seguro (`QuickEntryDrawer.tsx`):**
   - Ordem visual: `Tipo (Despesa/Receita)` ➔ `Perfil` ➔ **`Categoria & Subcategoria`** ➔ **Card Contextual de Prefill** ➔ `Valor` ➔ `Situação + Data` ➔ `Conta + Forma` ➔ `Mais opções` (`Centro de custo`, `Mês de referência DRE`, `Observações`, `Comprovante`).
   - Ao receber resposta de `classification-prefill` (usando `AbortController`/sequenciador por chave `entryKind:catId:subId:competenceMonth` para evitar respostas fora de ordem):
     - Se `state === "OPEN_FORECAST"` e usuário não editou manualmente o valor nessa seleção (`!dirtyValueForSelection`): preenche `Valor = remainingAmountMinor`, `Conta = expectedAccountId`, `Forma = expectedPaymentMethodId` (ou padrão da conta), `Centro de custo`, `Observações` (se ainda vazio), alinha `competenceDate` ao mês da previsão e define `matchPendingEntryId = openPendingEntry.id` quando `settledNow = true`.
     - **Regra de Data (`PD-04`):** em `settledNow = true`, `actionDate` permanece em **Hoje**, exibindo badge `"Vencimento previsto: DD/MM/AAAA"` com botão **`"Usar vencimento"`**; ao alternar para `"Ainda vou pagar / receber"`, assume automaticamente `dueDate`.
     - **Anti-Sobrescrita (`RF-129.3`, `RF-129.4`):** trocar banco, forma, observações ou expandir *Mais opções* **nunca** sobrescreve valor editado manualmente; se valor ≠ `suggestedAmount`, exibir link discreto `"Restaurar valor previsto (R$ ...)"`.
     - **`SUBCATEGORY_OCCUPIED` / Previsão com `settledNow = false` (`PD-02`, `RF-131`):** desabilita o submit duplicado e exibe no card contextual botões diretos: **`"Dar baixa (Pagar/Receber agora)"`** (se em aberto) ou **`"Ver / Editar lançamento existente"`** (abrindo `EditEntryModal` / `EntryDetailDrawer`).
     - **`isUnplannedExtra` (`PD-02`):** checkbox exibida apenas quando `subcategoryId` está vazia (`Geral`), oculta/orientada quando uma subcategoria está selecionada.
2. **Gate de Verificação:**
   - **Backend (Deno Integration Tests — PostgreSQL 18):** testar todos os estados do endpoint `/classification-prefill` (`OPEN_FORECAST`, `SUBCATEGORY_OCCUPIED`, `RECURRENCE_SUGGESTION`, `HISTORY_SUGGESTION`, `NONE`), bloqueio atômico concorrente com `Promise.all` (`Cenário 10` — 1 passa e 1 falha com `422 SUBCATEGORY_MONTHLY_ENTRY_EXISTS`), edição de entrada colidindo em subcategoria/mês, bloqueio de recorrência/compromisso semanal em subcategoria, preservação de dados legados anteriores à `TASK-014`, pagamento parcial múltiplo e liberdade total em `Geral` + Cartão de Crédito.
   - **Frontend (Vitest / Testing Library):** testar `QuickEntryDrawer` cobrindo ordem top-down, auto-preenchimento, regra de data `PD-04`, proteção contra sobrescrita ao trocar banco (`Cenário 03`), bloqueios guiados (`Cenário 05` e `Cenário 06`) e atualização do `helpCatalog.ts`.

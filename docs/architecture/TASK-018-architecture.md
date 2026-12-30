# TASK-018 — Arquitetura Técnica: Escolha de Destino Pós-Estorno e Destaque de "Lançamento Extra Não Previsto"

- **Task:** [TASK-018](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-018.md)
- **Requisitos de Origem:** [TASK-018-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-018-requirements.md)
- **ADRs Associados:** [TASK-018-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-018-adr.md) (`ADR-049` a `ADR-052`)
- **Status:** Aguardando Aprovação do Product Owner (`WAITING_APPROVAL`)
- **Data:** 2026-12-30
- **Responsável:** Solution Architect
- **Migração SQL Necessária:** **Nenhuma (zero migrações SQL).** Todas as colunas, constraints, índices de integridade e gatilhos imutáveis necessários já existem em produção.

> **Aviso de Prevalência de Decisão (`PD-02 = C`):** O rascunho de [TASK-018-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-018-requirements.md) ainda descreve nos cenários 1 e 2 e em `RF-008.4` a recomendação pré-aprovação (`PD-02 = A`, pré-seleção por origem). Conforme aprovado formalmente pelo PO em `2026-12-30` em [TASK-018.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-018.md), **prevalece `PD-02 = C`: nenhuma opção vem pré-selecionada quando ambas (*Estornar e cancelar* e *Estornar e manter em aberto*) estiverem elegíveis.** O usuário deve clicar explicitamente em uma delas para habilitar o botão de confirmação.

---

## 1. Resumo das Decisões Aprovadas do PO (`2026-12-30`)

| Decisão | Opção Aprovada | Efeito Arquitetural |
| :--- | :--- | :--- |
| **`PD-01`** | **A** — Estornar e cancelar (`CANCELLED`) | `postReversalAction` aceita apenas `"KEEP_OPEN" \| "CANCEL"`. `IGNORE` não é aceito no estorno. Trilha contábil imutável (`ledger_movements` + `audit_logs`) 100% preservada; `DELETE` físico permanece vedado. |
| **`PD-02`** | **C** — **Sem pré-seleção na UI** | Quando ambas as opções forem elegíveis, `selectedAction` inicia `null` e o botão de confirmar permanece `disabled`. Quando apenas *Manter em aberto* for elegível (estorno parcial com saldo restante > 0 ou usuário `CUSTOM` sem `entry:cancel`), inicia em `"KEEP_OPEN"` com explicação clara. No backend, `postReversalAction` é opcional com padrão `"KEEP_OPEN"` para 100% de retrocompatibilidade. |
| **`PD-03`** | **A** — 1 movimentação por vez | `CANCEL` só é aceito quando o estorno zera todas as liquidações ativas (`remainingSettlements.length === 0 && nextSettled === 0n`), senão retorna `422`. `FinancialEntryDto` expõe metadados em lote (zero N+1) para a tela antecipar o efeito. |
| **`PD-04`** | **A** — Matriz RBAC da `TASK-017` | `entry:reverse` sempre obrigatório; `postReversalAction === "CANCEL"` exige adicionalmente `entry:cancel` na mesma transação. Nenhuma mudança em `PERMISSION_CODES`, templates, `membership_context_permissions` ou `TeamPermissionsPage.tsx`. |
| **`PD-05`** | **Sim** | Limpar `lastSettlementDate = null` ao zerar (e recalcular para a maior `movementDate` ativa quando `nextSettled > 0n`); manter `KEEP_OPEN` no `ReserveService`; auto-resolver divergências abertas ao estornar+cancelar despesa `PERCENTAGE_OF_REVENUE` e recalcular dependentes ao estornar+cancelar receita base; textos adaptados (*"Desfazer pagamento"* / *"Desfazer recebimento"*); aviso claro quando houver reserva vinculada fora de *Reservas*. |
| **`PD-06`** | **A** — 1º nível em `QuickEntryDrawer` | Promover *"Lançamento extra não previsto"* para o 1º nível dentro de *"Sim, já paguei / já recebi"*, sem duplicar em *"Mais opções"*, com explicação instantânea. |
| **`PD-07`** | **A** — Manter regra do backend + transparência | Em subcategoria única (`allowMultipleMonthlyEntries === false`), manter bloqueio intacto no backend e exibir o controle em 1º nível **`disabled`** com explicação humana (sem sumir em silêncio). |

---

## 2. Análise de Viabilidade, Banco de Dados e Reuso

### 2.1. Confirmação de Zero Migração SQL

Inspeção direta em [schema.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/infrastructure/schema.ts#L64-L133), [0001_initial_foundation.sql](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0001_initial_foundation.sql#L241-L288), [0012_task017_ignored_entry_status.sql](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0012_task017_ignored_entry_status.sql#L40-L60) e [0013_task017_ignored_previous_status_required.sql](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0013_task017_ignored_previous_status_required.sql#L6-L26):

| Objeto de Banco | Estado Atual Verificado | Adequação à `TASK-018` |
| :--- | :--- | :--- |
| `financial_entries.status` | `CHECK (status IN ('PLANNED', 'PENDING', 'PARTIALLY_SETTLED', 'SETTLED', 'CANCELLED', 'IGNORED'))` | Suporta `'CANCELLED'` nativamente. |
| `financial_entries.cancelled_at`, `cancelled_by_user_id`, `cancellation_reason` | Já existem (`TIMESTAMPTZ`, `UUID REFERENCES users(id)`, `TEXT`) | Reaproveitadas integralmente no estorno com `CANCEL`. |
| `financial_entries.last_settlement_date` | `DATE` anulável | Permite `NULL` quando `nextSettled === 0n` e recálculo para maior `movement_date` quando `nextSettled > 0n`. |
| `financial_entries_ignored_consistency_chk` | Exige `ignored_*` e `status_before_ignore` como `NULL` sempre que `status <> 'IGNORED'` | Lançamentos liquidados já mantêm essas 4 colunas nulas; transição para `'CANCELLED'` ou `'PENDING'` satisfaz a constraint sem alteração. |
| `entries_rec_idemp_uq` | Índice único em `(recurrence_rule_id, recurrence_occurrence_key)` **sem** filtro de status | Garante que ocorrência `RECURRENCE` cancelada no estorno **não seja recriada** naquele mês. |
| `entries_subcat_month_lookup_idx` e os demais 4 índices parciais | Já filtram `status NOT IN ('CANCELLED', 'IGNORED')` | Liberam automaticamente o slot de subcategoria única e excluem de indexação/custos. |
| `trg_ledger_movements_immutable` | Bloqueia `DELETE`; permite `reversed_by_movement_id` `NULL → UUID` uma única vez | Mantido intacto; garante imutabilidade e bloqueia estorno duplicado concorrente. |
| `trg_audit_logs_immutable` | Impede `UPDATE` e `DELETE` em `audit_logs` | Mantido intacto; `ENTRY_REVERSED` e `ENTRY_CANCELLED` já são ações padrão registradas no serviço. |
| `reserve_movements.linked_entry_id` | Já existe (`UUID`, FK composta em `0003_reserves_stage4.sql:108`) | Sem índice específico hoje; consulta em lote filtrada por `(organization_id, linked_entry_id IN (...), reversed_by_movement_id IS NULL)` funciona sem migração para páginas típicas (`<= 100`). **Nota de escala:** caso `EXPLAIN ANALYZE` futuro aponte sequential scan em bases com dezenas de milhares de movimentações de reserva por organização, criar migração isolada com `CREATE INDEX CONCURRENTLY reserve_movements_org_linked_entry_active_idx ON reserve_movements (organization_id, linked_entry_id) WHERE linked_entry_id IS NOT NULL AND reversed_by_movement_id IS NULL`. |
| **35 tabelas RLS** | Políticas e grants inalterados | Nenhuma alteração em policies, roles ou grants. |

### 2.2. Módulos Proprietários e Fronteiras de Impacto

| Domínio / Dado | Proprietário | Impacto na `TASK-018` |
| :--- | :--- | :--- |
| Contratos compartilhados (`@finance/contracts`) | `packages/contracts` | **Aditivo retrocompatível:** `PostReversalActionSchema`, `postReversalAction?` em `ReverseEntryRequestSchema`, campos opcionais de metadados de liquidação/reserva em `FinancialEntryDtoSchema` e novo código `ENTRY_REVERSAL_LINKED_RESERVE` em `FinancialWarningCodeSchema`. |
| Razão bancário e ciclo de vida do lançamento | `apps/api/src/modules/ledger` | Evolução de `entry-settlement-queries.ts`, `ledger-service.ts` (`reverseEntryInTx`, `reverseEntry`, `toEntryDto`), `ledger.routes.ts` (leitura de `idempotency-key`). |
| Indexação de receitas/despesas | `apps/api/src/modules/planning` | `revenue-indexation-service.ts` (`resolveExpenseReverseInTx` passa a auto-resolver divergências abertas também em `status === "CANCELLED"`); `annual-cycle-service.ts` alinhado ao enriquecimento em lote. |
| Reservas financeiras | `apps/api/src/modules/reserves` | `reserve-service.ts` mantém `postReversalAction` omitido (`KEEP_OPEN`) e passa `{ suppressLinkedReserveWarning: true }` para evitar aviso circular dentro de *Reservas*. |
| Relatórios / Fluxo de Caixa / DRE / Saldo Livre | `apps/api/src/modules/reporting` & `reserves` | **Nenhuma mudança de código necessária** — todos já excluem `status = 'CANCELLED'` e recalculam saldos a partir de `ledger_movements`. |
| Frente 2 (`isUnplannedExtra`) | Backend (`ledger`, `reserves`) | **Nenhuma mudança de backend nem de contrato.** Regras existentes (`packages/contracts/src/ledger.ts:481-505`, `ledger-service.ts:1250-1308`, `reserve-service.ts:1708-1719`) preservadas integralmente. |
| Frontend (`@finance/web`) | `apps/web` | Novo `ReverseEntryModal` em `EntryActionModals.tsx` conectado aos 4 pontos de entrada; textos adaptados `EXPENSE`/`INCOME`; suporte a `ENTRY_REVERSAL_LINKED_RESERVE` em `humanizeError.ts`; reorganização de 1º nível em `QuickEntryDrawer.tsx`. |

---

## 3. Contratos e Interfaces (`packages/contracts`)

### 3.1. Destino Pós-Estorno em `ReverseEntryRequestSchema`

Arquivo: [packages/contracts/src/ledger.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/ledger.ts#L677-L682)

```ts
export const PostReversalActionSchema = z.enum(["KEEP_OPEN", "CANCEL"]);
export type PostReversalAction = z.infer<typeof PostReversalActionSchema>;

export const ReverseEntryRequestSchema = z.object({
  ledgerMovementId: UuidSchema.optional(),
  reason: z.string().trim().min(3).max(500),
  postReversalAction: PostReversalActionSchema.optional(),
  closedCycleOverrideReason: z.string().trim().min(5).max(500).optional(),
});
export type ReverseEntryRequest = z.infer<typeof ReverseEntryRequestSchema>;
```

- **Compatibilidade retroativa:** `postReversalAction` é `.optional()` no Zod e no TypeScript (`postReversalAction?: "KEEP_OPEN" | "CANCEL"`). Clientes legados e chamadas internas (ex.: `ReserveService`) que omitam o campo recebem o comportamento seguro `"KEEP_OPEN"` dentro de `reverseEntryInTx`.
- **Rejeição estrita:** qualquer valor diferente de `"KEEP_OPEN"` / `"CANCEL"` (ex.: `"IGNORE"`, `"DELETE"`) falha na validação Zod com `400 VALIDATION_ERROR`.
- **Corpo da resposta HTTP `POST /api/v1/entries/:entryId/reverse`:** mantido **inalterado**:
  ```json
  {
    "data": {
      "entry": "FinancialEntryDto",
      "reversalMovement": "LedgerMovementDto"
    },
    "meta": {
      "requestId": "...",
      "warnings": []
    }
  }
  ```

### 3.2. Metadados Aditivos em `FinancialEntryDtoSchema`

Arquivo: [packages/contracts/src/ledger.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/ledger.ts#L389-L442)

Todos os campos abaixo são `.optional()` para preservar 100% de compatibilidade com fixtures e consumidores existentes, e serão preenchidos consistentemente pelos mappers em lote no backend:

```ts
activeSettlementCount: z.number().int().nonnegative().optional(),
latestSettlementMovementId: UuidSchema.nullable().optional(),
latestSettlementAmountMinor: PositiveAmountMinorSchema.nullable().optional(),
latestSettlementCurrencyCode: CurrencyCodeSchema.nullable().optional(),
latestSettlementEntryCurrencyMinor: PositiveAmountMinorSchema.nullable().optional(),
hasLinkedReserveMovement: z.boolean().optional(),
```

| Campo | Semântica | Uso no Frontend |
| :--- | :--- | :--- |
| `activeSettlementCount` | Total de `ENTRY_SETTLEMENT` com `reversed_by_movement_id IS NULL`. | `> 1` indica estorno parcial (bloqueia `"CANCEL"` na janela); `<= 1` indica estorno total. |
| `latestSettlementMovementId` | UUID da liquidação ativa mais recente na ordenação determinística (`movement_date DESC, created_at DESC, id DESC`). | Enviado como `ledgerMovementId` pelo `ReverseEntryModal` para garantir que será estornado **exatamente** o pagamento exibido na confirmação (proteção contra concorrência). |
| `latestSettlementAmountMinor` | Valor original da liquidação mais recente na moeda da conta bancária. | Exibe `"R$ 975,75 voltarão para a conta [Nome]"` (ou `"sairão da conta [Nome]"` em receita). |
| `latestSettlementCurrencyCode` | Moeda da conta da liquidação mais recente (`CHAR(3)` trimmed). | Garante formatação correta em estorno multimoeda. |
| `latestSettlementEntryCurrencyMinor` | Equivalente da liquidação mais recente na moeda do lançamento (mesma conversão `convertMoney` de `reverseEntryInTx`). | Permite antecipar `remainingAfterReversalMinor = max(0, settledAmountMinor - latestSettlementEntryCurrencyMinor)` com exatidão. |
| `hasLinkedReserveMovement` | `true` se existir ao menos 1 linha ativa em `reserve_movements` com `linked_entry_id = entry.id` e `reversed_by_movement_id IS NULL`. | Exibe banner de alerta sobre reserva vinculada na abertura do `ReverseEntryModal` (antes da confirmação). |

### 3.3. Novo Código de Aviso Simétrico em `FinancialWarningCodeSchema`

Arquivo: [packages/contracts/src/common/envelope.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/common/envelope.ts#L9-L22)

Adicionar o valor aditivo:
- `"ENTRY_REVERSAL_LINKED_RESERVE"` — emitido apenas quando o estorno ocorre fora de *Reservas* e existe pelo menos 1 movimentação ativa em `reserve_movements` com `linked_entry_id = entry.id` e `reversed_by_movement_id IS NULL`. Simétrico ao código já existente `"RESERVE_REVERSAL_LINKED_ENTRY"`.

Payload do aviso:
```ts
{
  code: "ENTRY_REVERSAL_LINKED_RESERVE",
  contextId: entry.contextId,
  message:
    "O estorno alterou apenas a conta bancária. A utilização de reserva financeira vinculada não foi desfeita automaticamente — revise-a na tela de Reservas.",
  metadata: {
    entryId: entry.id,
    activeReserveMovementCount,
  },
}
```

### 3.4. Tratamento de Erros e Códigos HTTP

Nenhum novo valor é necessário em `ErrorCodeSchema` ([errors.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/common/errors.ts)). O endpoint `POST /api/v1/entries/:entryId/reverse` retorna:

| Cenário | HTTP | `error.code` | Comportamento / Recuperação |
| :--- | :--- | :--- | :--- |
| `postReversalAction` inválido (ex.: `"IGNORE"`) ou `reason.trim().length < 3` | `400` | `VALIDATION_ERROR` | Nada gravado; UI destaca o campo. |
| Usuário sem `entry:reverse` no contexto | `403` | `FORBIDDEN` | Nada gravado; botão oculto na UI. |
| `postReversalAction === "CANCEL"` e usuário sem `entry:cancel` | `403` | `FORBIDDEN` | Nada gravado; UI mostra apenas *Manter em aberto* com nota de permissão. |
| Lançamento inexistente ou de outro tenant (RLS + verificação explícita) | `404` | `NOT_FOUND` | Grava `ANOMALOUS_RESOURCE_ACCESS` e não altera dados. |
| Mesmo `Idempotency-Key` com payload diferente | `409` | `CONFLICT` | Rejeitado por `executeIdempotent`. |
| Nenhuma liquidação ativa encontrada (ou `ledgerMovementId` já estornado) | `422` | `BUSINESS_RULE_VIOLATION` | `"Nenhuma liquidação ativa encontrada para estorno."` |
| `postReversalAction === "CANCEL"` com liquidação remanescente após este estorno | `422` | `BUSINESS_RULE_VIOLATION` | `details: [{ field: "postReversalAction", code: "PARTIAL_REVERSAL_CANNOT_CANCEL", reason: "..." }]`. Mensagem humana exibe valor remanescente formatado e verbo `"pagos"`/`"recebidos"`. *(Nota: `humanizeApiError` em `humanizeError.ts:197` já preserva `err.message` para `BUSINESS_RULE_VIOLATION`!)* |
| Ano encerrado sem `cycle:override_closed` | `422` | `CLOSED_CYCLE_MODIFICATION_DENIED` | Nada gravado; UI exibe erro claro. |
| Ano encerrado sem motivo (`< 5` chars) | `422` | `CLOSED_CYCLE_JUSTIFICATION_REQUIRED` | Nada gravado; UI abre campo de motivo de ano encerrado **preservando** o motivo e o destino escolhidos. |

---

## 4. Desenho Técnico do Backend (Frente 1)

### 4.1. Enriquecimento em Lote Sem N+1 (`entry-settlement-queries.ts`)

Arquivo: [entry-settlement-queries.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/infrastructure/entry-settlement-queries.ts)

1. Ampliar `EntrySettledAccountsInfo`:
   ```ts
   export interface EntrySettledAccountsInfo {
     readonly lastSettledAccountId: string | null;
     readonly settledAccountIds: string[];
     readonly lastSettledPaymentMethodId: string | null;
     readonly activeSettlementCount: number;
     readonly latestSettlementMovementId: string | null;
     readonly latestSettlementAmountMinor: number | null;
     readonly latestSettlementCurrencyCode: string | null;
     readonly latestSettlementEntryCurrencyMinor: number | null;
   }
   ```
2. Em `loadSettledAccountsByEntryIdsInTx`:
   - Incluir `"currencyCode"` no `Pick<typeof financialEntries.$inferSelect, "id" | "currencyCode" | "settledAmountMinor" | "lastSettlementDate">` (compatível com todos os 5 chamadores atuais, que já passam linhas completas de `financialEntries`).
   - Na **mesma consulta em lote** já existente em `ledger_movements` (com `organization_id`, `inArray(financialEntryId, targetIds)`, `movementType = 'ENTRY_SETTLEMENT'`, `reversedByMovementId IS NULL`, ordenada por `desc(movementDate), desc(createdAt), desc(id)`), selecionar também: `id`, `amountMinor`, `currencyCode`, `appliedExchangeRate`.
   - Para a **primeira linha** de cada `financialEntryId` (a mais recente), preencher `latestSettlementMovementId`, `latestSettlementAmountMinor`, `latestSettlementCurrencyCode` e `latestSettlementEntryCurrencyMinor` (via `convertMoney` quando `remCurrency !== entryCurrency`, com fallback seguro para `Number(rem.amountMinor)` se mesma moeda).
   - Incrementar `activeSettlementCount` para cada linha ativa do mesmo `financialEntryId`.
3. Criar helper em lote na mesma unidade:
   ```ts
   export async function loadActiveLinkedReserveEntryIdsInTx(
     tx: TenantTransaction,
     entryIds: readonly string[],
   ): Promise<Set<string>>
   ```
   - Executa **1 única consulta** `SELECT DISTINCT linked_entry_id` em `reserve_movements` onde `organization_id = tx.organizationId`, `inArray(reserveMovements.linkedEntryId, candidateIds)` e `isNull(reserveMovements.reversedByMovementId)`.
   - Chamada dentro de `applySettledAccountsToEntryDtosInTx` apenas para `dtos` onde `dto.settledAmountMinor > 0 || dto.lastSettlementDate !== null` (mesmo filtro de `targetIds` — zero custo extra em listagens de previsões abertas!).
   - Como `ledger-service.ts:339`, `revenue-indexation-service.ts:1820`, `commitment-service.ts:235` e `recurrence-service.ts:305` **já chamam** `applySettledAccountsToEntryDtosInTx`, todos passam a retornar automaticamente os 6 novos metadados sem N+1.
   - Em `annual-cycle-service.ts:1598-1605`, substituir o `map(toEntryDto)` isolado por `applySettledAccountsToEntryDtosInTx(tx, baseDtos, settledMap)` (ou popular os campos a partir de `settledMap` para manter paridade total).

> **Observação de consistência de importação:** `entry-settlement-queries.ts` pode importar `reserveMovements` diretamente de `../../reserves/infrastructure/schema.ts` (mesmo padrão já usado em [ledger-service.ts:2805](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L2805)), sem criar dependência circular (pois `reserves/infrastructure/schema.ts` importa apenas `currencies` e `users`).

### 4.2. Ordenação Determinística Única e Fluxo Transacional (`ledger-service.ts`)

Arquivo: [ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L2089-L2337)

**Correção de divergência detectada na inspeção:** Hoje `reverseEntryInTx` ([linha 2160](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L2160)) ordena apenas por `desc(ledgerMovements.createdAt)`, enquanto `entry-settlement-queries.ts` ([linhas 52-56](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/infrastructure/entry-settlement-queries.ts#L52-L56)) ordena por `desc(movementDate), desc(createdAt), desc(id)`. **Ambos** passam a usar a mesma ordem determinística: `desc(movementDate), desc(createdAt), desc(id)`.

#### Assinatura retrocompatível de `reverseEntryInTx`:

```ts
export interface ReverseEntryInTxOptions {
  readonly suppressLinkedReserveWarning?: boolean;
}

async reverseEntryInTx(
  tx: TenantTransaction,
  entryId: string,
  input: ReverseEntryRequest,
  warningsOut?: FinancialWarning[],
  options?: ReverseEntryInTxOptions,
): Promise<{ entry: FinancialEntryDto; reversalMovement: LedgerMovementDto }>
```

#### Fluxo Transacional Atômico (passo a passo, fail-fast antes de qualquer escrita):

```mermaid
flowchart TD
  A["BEGIN TenantTransaction + SET LOCAL org_id"] --> B["SELECT financial_entries FOR UPDATE"]
  B -->|Nao existe| E404["Audit ANOMALOUS + 404 NOT_FOUND"]
  B -->|Existe| C["authz.requireContextPermission('entry:reverse')"]
  C -->|Sem permissao| E403a["403 FORBIDDEN"]
  C --> D["postReversalAction = input.postReversalAction ?? 'KEEP_OPEN'"]
  D -->|CANCEL| F["authz.requireContextPermission('entry:cancel')"]
  F -->|Sem permissao| E403b["403 FORBIDDEN (sem tocar annual_cycles)"]
  D -->|KEEP_OPEN| G["SELECT ENTRY_SETTLEMENT ativos (ORDER BY movement_date DESC, created_at DESC, id DESC)"]
  F --> G
  G --> H{"original encontrado?"}
  H -->|Nao| E422a["422 BUSINESS_RULE_VIOLATION"]
  H -->|Sim| I["Calcular remainingSettlements, nextSettled (BigInt), nextLastSettlementDate"]
  I --> J{"CANCEL e (remaining > 0 ou nextSettled > 0n)?"}
  J -->|Sim| E422b["422 PARTIAL_REVERSAL_CANNOT_CANCEL (nada gravado)"]
  J -->|Nao| K["closedCycleGuard.assertPeriodWritable (validacao unica)"]
  K -->|Falha| E422c["422 CLOSED_CYCLE_* (nada gravado)"]
  K --> L["INSERT REVERSAL + UPDATE original.reversed_by_movement_id"]
  L --> M["UPDATE financial_entries: settledAmountMinor, lastSettlementDate, status, cancelled*"]
  M --> N{"Indexacao de receita/despesa?"}
  N -->|INCOME| N1["recalculateForRevenueMutationInTx (CANCELLED ja excluido da base)"]
  N -->|EXPENSE PERCENTAGE_OF_REVENUE| N2["resolveExpenseReverseInTx (auto-resolve OPEN em PENDING/PLANNED/CANCELLED)"]
  N -->|Outros| O["audit.log ENTRY_REVERSED (+ ENTRY_CANCELLED se CANCEL)"]
  N1 --> O
  N2 --> O
  O --> P{"!suppressLinkedReserveWarning e reserve_movements ativo > 0?"}
  P -->|Sim| P1["Push warning ENTRY_REVERSAL_LINKED_RESERVE"]
  P -->|Nao| Q["enrichSingleEntryInTx + COMMIT"]
  P1 --> Q
```

#### Detalhes críticos de implementação em `reverseEntryInTx`:

1. **Validação dupla antes de `closedCycleGuard`:** verificar `entry:cancel` antes de `closedCycleGuard.assertPeriodWritable` impede um usuário `CUSTOM` sem `entry:cancel` de receber erro enganoso de ano encerrado ou acionar escrita de `hasPostCloseAdjustments`.
2. **Invariante de estorno parcial (`PD-03 = A`):**
   - `remainingSettlements = activeSettlements.filter((m) => m.id !== original.id)`.
   - Bloquear `CANCEL` se `remainingSettlements.length > 0 || nextSettled > 0n` (verificar também `remainingSettlements.length > 0` protege contra o caso extremo de valor estrangeiro minúsculo que arredonde para `0n` na moeda do lançamento!).
   - Mensagem humana formatada:
     - Se `nextSettled > 0n`: `Este lançamento ainda terá ${formatted} ${entry.entryKind === "INCOME" ? "recebidos" : "pagos"} após este estorno. Escolha 'Estornar e manter em aberto' ou estorne os demais ${entry.entryKind === "INCOME" ? "recebimentos" : "pagamentos"} antes.`
     - Se `nextSettled === 0n && remainingSettlements.length > 0`: `Este lançamento ainda possui outra liquidação ativa registrada. Escolha 'Estornar e manter em aberto' ou estorne as demais liquidações antes.`
   - Incluir `details: [{ field: "postReversalAction", code: "PARTIAL_REVERSAL_CANNOT_CANCEL", reason: message }]`.
3. **Recálculo / limpeza de `lastSettlementDate` (`PD-05 = Sim`):**
   - Como `remainingSettlements` já está ordenado por `movementDate DESC, createdAt DESC, id DESC`:
     ```ts
     const nextLastSettlementDate =
       remainingSettlements.length === 0 || nextSettled === 0n
         ? null
         : remainingSettlements[0].movementDate;
     ```
4. **Cálculo de `nextStatus` e colunas de cancelamento:**
   - Se `postReversalAction === "CANCEL"`:
     - `status = "CANCELLED"`
     - `cancelledAt = now`
     - `cancelledByUserId = tx.userId`
     - `cancellationReason = input.reason`
   - Se `postReversalAction === "KEEP_OPEN"`:
     - `status = nextSettled === 0n ? "PENDING" : nextSettled >= entry.plannedAmountMinor ? "SETTLED" : "PARTIALLY_SETTLED"`
     - Colunas `cancelled*` permanecem `null`.
5. **Auditoria imutável (`audit_logs`):**
   - Sempre gravar **`ENTRY_REVERSED`**:
     - `beforeState`: `{ settledAmountMinor: Number(entry.settledAmountMinor), status: entry.status, lastSettlementDate: entry.lastSettlementDate }`
     - `afterState`: `{ settledAmountMinor: Number(nextSettled), status: nextStatus, lastSettlementDate: nextLastSettlementDate, reversalMovementId: reversalId, postReversalAction }`
     - `metadata`: `{ reason: input.reason, reversedMovementId: original.id, postReversalAction }`
   - Quando `postReversalAction === "CANCEL"`, gravar adicionalmente na mesma transação **`ENTRY_CANCELLED`**:
     - `beforeState`: `{ status: entry.status, settledAmountMinor: Number(entry.settledAmountMinor) }`
     - `afterState`: `{ status: "CANCELLED", reason: input.reason }`
     - `metadata`: `{ triggeredByReversalMovementId: reversalId, reversedMovementId: original.id }`
6. **Compatibilidade de `ReserveService` ([reserve-service.ts:1918-1926](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/reserves/application/reserve-service.ts#L1918-L1926)):**
   - Continua omitindo `postReversalAction` (portanto `"KEEP_OPEN"`).
   - Passa `{ suppressLinkedReserveWarning: true }` como 5º argumento para não emitir `ENTRY_REVERSAL_LINKED_RESERVE` quando o usuário já está dentro do módulo *Reservas*.
7. **Aviso de reserva vinculada fora de *Reservas*:**
   - Se `!options?.suppressLinkedReserveWarning`: contar linhas em `reserve_movements` onde `organization_id = tx.organizationId AND linked_entry_id = entryId AND reversed_by_movement_id IS NULL`. Se `count > 0`, empurrar `ENTRY_REVERSAL_LINKED_RESERVE` em `warningsOut` (não bloqueante!).
8. **Idempotência opcional em `POST /api/v1/entries/:entryId/reverse`:**
   - Em [ledger.routes.ts:313-329](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/interface/http/ledger.routes.ts#L313-L329): ler `const idempotencyKey = c.req.header("idempotency-key")?.trim();` e repassar para `ledgerService.reverseEntry`.
   - Em `LedgerService.reverseEntry`: envolver a execução em `executeIdempotent` (`path: /api/v1/entries/${entryId}/reverse`, `method: "POST"`, `payload: input`, `successStatus: 200`), armazenando `{ entry, reversalMovement, warnings }` no registro de idempotência para que **mesmo um retry idempotente** preserve os avisos de reserva/indexação — e desempacotar `{ entry, reversalMovement }` no `data` HTTP e `warnings` em `meta.warnings` (zero alteração no contrato externo!). Em seguida rodar `uncoveredEvaluator.evaluateContextInTx` se configurado, igual a `settleEntry`.
   - Duplo clique sem `Idempotency-Key` continua serializado por `SELECT ... FOR UPDATE` em `financial_entries`: a 2ª chamada enxerga `reversed_by_movement_id IS NOT NULL` e falha com `422` sem duplicar `REVERSAL` nem `audit_logs`.
9. **Atualizar `toEntryDto` em [ledger-service.ts:185-242](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L185-L242)** (e `revenue-indexation-service.ts:1770-1818`, `commitment-service.ts`, `recurrence-service.ts`, `annual-cycle-service.ts`) para expor os campos opcionais de `settledInfo` (`activeSettlementCount`, `latestSettlementMovementId`, `latestSettlementAmountMinor`, `latestSettlementCurrencyCode`, `latestSettlementEntryCurrencyMinor`), com `hasLinkedReserveMovement` preenchido por `applySettledAccountsToEntryDtosInTx`.

### 4.3. Indexação de Receitas e Despesas (`revenue-indexation-service.ts`)

Arquivo: [revenue-indexation-service.ts:1150-1224](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/revenue-indexation-service.ts#L1150-L1224)

- **Receita base (`INCOME`) estornada + cancelada:** já coberta! `recalculateForRevenueMutationInTx` é acionado em `reverseEntryInTx` e as consultas de base nas linhas `460`, `479` e `942` já excluem `["CANCELLED", "IGNORED"]`. Contribuição cai para `0n`; despesas indexadas abertas são recalculadas (emitindo `INDEXED_EXPENSE_ZERO_BASE` quando apropriado) e despesas já liquidadas geram `INDEXED_EXPENSE_POST_PAYMENT_DIVERGENCE`.
- **Despesa indexada (`PERCENTAGE_OF_REVENUE`) estornada + cancelada:** estender `resolveExpenseReverseInTx(tx, entryId)` (assinatura inalterada em `revenue-indexation-port.ts`):
  ```ts
  } else if (exp.status === "CANCELLED") {
    await tx.db
      .update(indexedExpenseDivergences)
      .set({
        status: "AUTO_RESOLVED",
        differenceMinor: 0n,
        resolutionNotes:
          "Estorno com cancelamento encerrou a despesa; divergência resolvida automaticamente.",
        resolvedByUserId: tx.userId,
        resolvedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(indexedExpenseDivergences.organizationId, tx.organizationId),
          eq(indexedExpenseDivergences.expenseEntryId, exp.id),
          eq(indexedExpenseDivergences.status, "OPEN"),
        ),
      );
    return [];
  }
  ```
  Elimina qualquer alerta/divergência órfã em despesas indexadas encerradas no estorno.

---

## 5. Desenho Técnico do Frontend

### 5.1. Frente 1 — `ReverseEntryModal` em `EntryActionModals.tsx`

Arquivo: [EntryActionModals.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/EntryActionModals.tsx) *(ao lado de `IgnoreEntryModal` e `SettleEntryModal`; `ReasonActionModal` permanece intacto para `CommitmentsPage`, `CycleClosurePage` e `TransfersPage`).*

#### Assinatura do componente:

```ts
export interface ReverseEntryModalProps {
  entry: FinancialEntryDto | null;
  accounts: ReadonlyArray<FinancialAccountDto>;
  canCancel: boolean;
  onClose: () => void;
  onSuccess: (result: {
    entry: FinancialEntryDto;
    reversalMovement: LedgerMovementDto;
    postReversalAction: PostReversalAction;
    warnings: FinancialWarning[];
  }) => void | Promise<void>;
}
```

#### Regras de Estado e Experiência (100% linguagem humana, sem jargões):

1. **Adaptação por `entryKind` (`PD-05 = Sim`):**
   - `EXPENSE`: título **"Desfazer pagamento"**, substantivo *"pagamento/pagamentos"*, particípio *"pago/pagos"*, efeito no saldo **"voltarão para a conta [Nome]"**.
   - `INCOME`: título **"Desfazer recebimento"**, substantivo *"recebimento/recebimentos"*, particípio *"recebido/recebidos"*, efeito no saldo **"sairão da conta [Nome]"**.
   - Resolução do nome da conta: busca `entry.lastSettledAccountId` em `accounts` (fallback genérico *"a conta bancária"* se conta arquivada não estiver carregada).
   - Valor exibido no resumo do saldo: `entry.latestSettlementAmountMinor` na moeda `entry.latestSettlementCurrencyCode ?? entry.currencyCode` (fallback: `entry.settledAmountMinor` na moeda `entry.currencyCode` caso metadado venha ausente). Se multimoeda (`latestSettlementCurrencyCode !== entry.currencyCode`), exibe também o equivalente na moeda do lançamento.

2. **Cálculo de estorno total vs. parcial (`PD-03 = A`):**
   ```ts
   const activeCount = entry.activeSettlementCount ?? 1;
   const reversalInEntryCurrency =
     entry.latestSettlementEntryCurrencyMinor ?? entry.settledAmountMinor;
   const remainingAfterReversalMinor = Math.max(
     0,
     entry.settledAmountMinor - reversalInEntryCurrency,
   );
   const isPartialReversal = activeCount > 1 || remainingAfterReversalMinor > 0;
   const canChooseCancel = canCancel && !isPartialReversal;
   ```

3. **Os 3 Estados Exatos de Seleção (`PD-02 = C`, `PD-03 = A`, `PD-04 = A`):**

| Condição | Estado Inicial de `selectedAction` | Cartão *Estornar e cancelar* | Cartão *Estornar e manter em aberto* | Botão de Confirmar |
| :--- | :--- | :--- | :--- | :--- |
| **A.** `canChooseCancel === true` *(ambas elegíveis)* | **`null` (sem pré-seleção!)** | Habilitado, desmarcado. Texto: *"O dinheiro [volta para/sai da] conta, o lançamento sai do Previsto e das pendências do mês e fica guardado no histórico como Cancelado."* | Habilitado, desmarcado. Texto: *"O dinheiro [volta para/sai da] conta e o lançamento volta para Pendente para você [pagar/receber] de novo depois."* | **`disabled`** enquanto `selectedAction === null`, com texto *"Escolha o destino acima para habilitar a confirmação."* |
| **B.** `canCancel && isPartialReversal` *(estorno parcial)* | **`"KEEP_OPEN"`** *(única elegível)* | **`disabled`**, com explicação: *"Indisponível porque ainda restarão R$ X,XX [pagos/recebidos] após este estorno. Estorne os demais [pagamentos/recebimentos] antes ou mantenha em aberto."* | Habilitado e **selecionado**. | Habilitado (*"Estornar e manter em aberto"*). |
| **C.** `!canCancel` *(usuário `CUSTOM` sem `entry:cancel`)* | **`"KEEP_OPEN"`** *(única elegível)* | **Não clicável / oculto** (evita sugerir que cancelar seria liberado após estornar parcelas), com nota discreta: *"Seu perfil permite desfazer o [pagamento/recebimento], mas não cancelar o lançamento. Ele voltará para em aberto."* | Habilitado e **selecionado**. | Habilitado (*"Estornar e manter em aberto"*). |

4. **Avisos contextuais discretos:**
   - **`entry.hasLinkedReserveMovement === true` (`PD-05`, `RN-11`):** banner de atenção âmbar: *"Este lançamento foi pago com uso de reserva financeira. O estorno aqui altera apenas a conta bancária — revise a utilização na tela de Reservas."*
   - **`entry.recurrenceRuleId !== null` (`RN-06`):** *"Ao cancelar, apenas MM/AAAA é encerrado; os próximos meses da recorrência continuam normalmente."*
   - **`entry.originType === "COMMITMENT" || entry.commitmentId !== null` (`RN-07`):** *"Atenção: cancelar esta parcela remove apenas o registro deste mês e não renegocia o contrato externo."*
   - **`entry.entryKind === "INCOME"` (`RN-08`):** *"Despesas vinculadas a percentual desta receita serão recalculadas automaticamente."*

5. **Campo de motivo humano e sugestões rápidas:**
   - Rótulo: **"Por que você está desfazendo?"** (obrigatório, mín. 3 / máx. 500 chars; sem *"Justificativa auditável"*).
   - Chips clicáveis: `"Lançado por engano"`, `"Duplicado"`, `isIncome ? "Recebido na conta errada" : "Pago na conta errada"`, `"Ajuste de valor"`.

6. **Idempotência, concorrência, `Escape` e ano encerrado:**
   - Enviar `ledgerMovementId: entry.latestSettlementMovementId ?? undefined` e `postReversalAction: selectedAction` para `ledgerApi.reverseEntry(entry.id, payload, idempotencyKey)` (mantendo `submittingRef.current` + `mountedRef.current`, no mesmo padrão de `IgnoreEntryModal`).
   - Em `services.ts:1101`, adicionar `idempotencyKey?: string` opcional (padrão `generateIdempotencyKey()`, igual a `ignoreEntry` em `services.ts:1122`).
   - Se o erro retornar `uiErr.code === "CLOSED_CYCLE_JUSTIFICATION_REQUIRED"` (sem comparação frágil por substring!), exibir o textarea *"Motivo para alterar um ano já encerrado \*"* preservando `reason` e `selectedAction`.
   - Ao abrir para um novo `entry.id`, resetar `selectedAction`, `reason`, `closedOverrideReason`, `needsClosedOverride`, `errorMsg` e `idempotencyKeyRef`.
   - Bloquear fechamento via `Escape`/backdrop enquanto `submittingRef.current === true`.

7. **Botão dinâmico e toast pós-ação:**
   - `selectedAction === null`: `"Confirmar estorno"` (`disabled`).
   - `selectedAction === "CANCEL"`: `"Estornar e cancelar"` (`variant="danger"`).
   - `selectedAction === "KEEP_OPEN"`: `"Estornar e manter em aberto"` (`variant="primary"`).
   - Toast pós-ação reforça o efeito no saldo e no Previsto (ex.: *"R$ 975,75 voltaram para a conta Itaú. O lançamento foi cancelado e saiu do Previsto do mês."* ou *"...voltou para em aberto para você pagar depois."*). Se `warnings` contiver `ENTRY_REVERSAL_LINKED_RESERVE`, exibe toast adicional de atenção (`tone: "warning"`) via `humanizeWarningText` orientando revisar *Reservas*.

8. **Padronização nos 4 pontos de entrada (e rótulos adaptados `INCOME` vs `EXPENSE`):**
   - [LedgerPage.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/LedgerPage.tsx):
     - Linhas `738-739`: `aria-label` e `title` adaptados (*"Desfazer recebimento"* / *"Desfazer pagamento"*).
     - Linha `1675`: alternativa no `SafeDeleteConfirmModal` adaptada.
     - Linhas `1706-1730`: substituir `ReasonActionModal` por `ReverseEntryModal` passando `accounts={allCtxAccounts}` e `canCancel={canCancel}`.
   - [EntryDetailDrawer.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/EntryDetailDrawer.tsx#L334-L343): adaptar texto do botão para `entry.entryKind === "INCOME" ? "Desfazer recebimento" : "Desfazer pagamento"`.
   - [QuickEntryDrawer.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L3895-L3961): adaptar alternativa no `SafeDeleteConfirmModal` e substituir `ReasonActionModal` (linhas `3930-3961`) por `ReverseEntryModal` passando `accounts={contextAccounts}` e `canCancel={canCancelEntry}`.
   - [EditEntryModal.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/EditEntryModal.tsx#L337): adaptar `actionLabel` da faixa de campo protegido para `entry.entryKind === "INCOME" ? "Desfazer recebimento" : "Desfazer pagamento"`.

9. **Atualização em `humanizeError.ts`:**
   - [humanizeError.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/errors/humanizeError.ts): adicionar `case "ENTRY_REVERSAL_LINKED_RESERVE":` em `humanizeWarningText` e incluir `ENTRY_REVERSAL_LINKED_RESERVE` no regex sanitizador da linha `138` (e no teste `humanizeError.test.ts`).

10. **Termos proibidos na UI (`RF-009`):** nunca exibir `PENDING`, `CANCELLED`, `IGNORED`, `REVERSAL`, `planned_amount_minor`, `origin_type`, `isUnplannedExtra`, `postReversalAction`, `"Justificativa auditável"` ou `"movimento inverso auditável"` no fluxo de estorno.

---

### 5.2. Frente 2 — Destaque de "Lançamento extra não previsto" em `QuickEntryDrawer.tsx`

Arquivo: [QuickEntryDrawer.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx) *(nenhuma alteração de backend ou contrato).*

#### Objetivo de Arquitetura da UI:
**Single source of truth sem duplicação (`RF-011`)**: o controle **"Lançamento extra não previsto"** deixa de existir dentro de *"Mais opções"* ([linhas 3317-3336](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L3317-L3336)) e deixa de ficar aninhado dentro do rádio `COMPLEMENT` ([linhas 2635-2654](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L2635-L2654)), sendo promovido para o **1º nível** dentro do bloco *"Sim, já paguei / Sim, já recebi"* ([linhas 2741-3067](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L2741-L3067)), logo após Conta, Data e Forma de pagamento.

#### Matriz Completa dos Estados (consolidação com `TASK-012`, `TASK-014` e `TASK-015`):

Quando `tab !== "TRANSFER"` e `settledNow === true`:

| Cenário | Controle no `pending-match-card` | Controle em 1º nível no card *"Sim, já paguei / já recebi"* | Estado / Efeito |
| :--- | :--- | :--- | :--- |
| **1. `isIndexedExpense === true`** (`PERCENTAGE_OF_REVENUE`) | N/A | Visível **`disabled`** (ou nota discreta com checkbox desabilitado): *"Indisponível para despesa calculada por % da receita."* | `effectiveIsUnplannedExtra = false` (`RN-14`). |
| **2. `sortedPendingMatches.length === 0`** + **Geral** ou **subcategoria múltipla** (`isMultipleAllowedForSelection === true`) | Não há card | **Checkbox habilitado em 1º nível:** **"Lançamento extra não previsto"** · subtítulo *"Soma apenas no Realizado, sem aumentar o Previsto do mês."* + `<HelpTip topicId="entry.matchPendingOrExtra" />`. Ao marcar, exibe selo *"Previsto ficará R$ 0,00 · entra apenas no Realizado e no saldo da conta."* | `unplannedExtraWithoutMatch` -> envia `{ isUnplannedExtra: true, plannedAmountMinor: 0 }` (`RN-12`). |
| **3. `sortedPendingMatches.length === 0`** + **subcategoria única** (`isSingleMonthlySubcategory === true`) | Não há card | **Checkbox visível e `disabled`** (`PD-07 = A`): *"Subcategorias únicas aceitam 1 lançamento por mês. Para lançar como extra sem aumentar o Previsto, use a categoria geral (sem subcategoria) ou ative 'Permitir vários lançamentos no mesmo mês' em Categorias."* | `checked={false}`, `effectiveIsUnplannedExtra = false` (`RN-15`). Backend inalterado (`SUBCATEGORY_MONTHLY_ENTRY_EXISTS`). |
| **4. `sortedPendingMatches.length > 0`** + **subcategoria múltipla** (`Boolean(subcategoryId) && isMultipleAllowedForSelection`) | Rádios `MATCH` e `COMPLEMENT` *(checkbox **removido** de dentro de `COMPLEMENT`!)* | **Checkbox habilitado em 1º nível** (sempre à vista, mesmo antes de clicar no rádio `COMPLEMENT`!). **Sincronia bidirecional:**<br>• Marcar estando em `MATCH` → chama `handleSelectMatchAction("COMPLEMENT")` e `setUnplannedExtraWithoutMatch(true)` (limpa valor auto-preenchido e mantém `lastReferenceAmountMinor`, compatível com `TASK-015`!).<br>• Clicar em `COMPLEMENT` primeiro → checkbox continua visível e desmarcado (complementar normal continua sem `isUnplannedExtra` se não marcar!).<br>• Voltar para `MATCH` → desmarca `unplannedExtraWithoutMatch = false`. | Zero duplicação; 1 clique para extra complementar ou 2 passos tradicionais de `TASK-015` preservados. |
| **5. `sortedPendingMatches.length > 0`** + **subcategoria única** (`isSingleMonthlySubcategory`) | Apenas opção de dar baixa (`MATCH`) | **Checkbox visível e `disabled`** (`PD-07 = A`) com a mesma explicação de subcategoria única. | Zero omissão silenciosa; `TASK-014` atualizado conforme `PD-07 = A`. |
| **6. `sortedPendingMatches.length > 0`** + **categoria Geral** (`!subcategoryId`) | Rádios `MATCH` e **`EXTRA`** (*"É um lançamento extra (não dar baixa na previsão)"*, com subtítulo *"Soma apenas no Realizado, sem aumentar o Previsto do mês."*) | **Oculto** *(para não duplicar o rádio `EXTRA`, que já está em 1º nível no `pending-match-card` — `RF-011` + 100% compatível com `TASK-012`!)*. | Zero duplicação; `matchAction === "EXTRA"` mantém `effectiveIsUnplannedExtra = true`. |

#### Comportamento ao alternar `settledNow` (`RN-13`) e Garantias de Reset (`RNF-008`):

- Novo estado UI local: `const [unplannedExtraClearedHint, setUnplannedExtraClearedHint] = useState(false);`
- Ao clicar em **"Ainda vou pagar / Ainda vou receber"** (`settledNow = false`):
  - Se `unplannedExtraWithoutMatch === true` ou `matchAction === "EXTRA"`: desmarcar automaticamente (`setUnplannedExtraWithoutMatch(false)`, se `matchAction === "EXTRA"` chamar `setMatchAction("MATCH")`) e ativar `setUnplannedExtraClearedHint(true)`.
  - O checkbox desaparece (não aplicável para previsão futura), e uma nota discreta no bloco exibe: *"Lançamento extra não previsto vale apenas para pagamentos ou recebimentos já realizados."*
- Limpeza garantida de `unplannedExtraWithoutMatch = false` e `unplannedExtraClearedHint = false`:
  1. Ao abrir/resetar o drawer ([linha 436](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L436));
  2. Ao trocar de aba `EXPENSE` / `INCOME` / `TRANSFER` ([linha 2023](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L2023) — lacuna atual corrigida!);
  3. Ao trocar `targetContextId`, `categoryId`, `subcategoryId` ou `competenceMonth` ([linha 830](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L830));
  4. Ao alternar `amountMode` para `"PERCENTAGE_OF_REVENUE"` ([linha 3078](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L3078));
  5. Ao clicar em *"Sim, já paguei / já recebi"* ([linha 2753](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L2753)) → limpa `unplannedExtraClearedHint = false`;
  6. Ao selecionar rádio `MATCH` ([linhas 1413/1418](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L1413-L1418)).

#### Sincronia com `"Mais opções"` (`RF-011`, `RF-013`):

- Rótulo dinâmico do acordeão ([linha 3265](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L3265)):
  - Quando `settledNow && !isIndexedExpense && sortedPendingMatches.length === 0 && !effectiveIsUnplannedExtra`: `"Mais opções (mês de referência, centro de custo, valor previsto, observações e anexo)"`.
  - Caso contrário: `"Mais opções (mês de referência, centro de custo, observações e anexo)"`.
- Dentro de `"Mais opções"` ([linhas 3315-3351](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L3315-L3351)):
  - **Remover** completamente o checkbox `"Lançamento extra não previsto"`.
  - Se `effectiveIsUnplannedExtra` estiver `true` (e `sortedPendingMatches.length === 0`): ocultar o `CurrencyInput` `"Valor previsto original"` e exibir nota informativa discreta: *"Como este lançamento está marcado como extra não previsto, o Previsto ficará R$ 0,00."*
  - Caso contrário (`!effectiveIsUnplannedExtra`), manter o `CurrencyInput` `"Valor previsto original"` exatamente como hoje.

#### Densidade visual e responsividade (`RNF-007`, `TASK-016`):
- O bloco promovido ocupa ~44–56px verticais em desktop (compacto, `p-2.5 rounded-[var(--radius-sm)] border`), mantendo `QuickEntryDrawer` equilibrado em desktop e celular sem exigir rolagem extra excessiva.
- Em `disabled` (`isSingleMonthlySubcategory` ou `isIndexedExpense`), usar contraste acessível (AA), `aria-describedby` apontando para o texto explicativo e `cursor-not-allowed`.

---

## 6. Segurança, Concorrência e Resiliência

| Aspecto | Garantia Arquitetural |
| :--- | :--- |
| **Isolamento Multi-Tenant (RLS)** | Toda leitura/escrita em `financial_entries`, `ledger_movements`, `reserve_movements`, `indexed_expense_divergences` e `audit_logs` roda dentro de `uow.withTenant` (`SET LOCAL`) com filtro explícito `organization_id = tx.organizationId`. |
| **Autorização Dupla (`PD-04 = A`)** | `entry:reverse` sempre verificado; `entry:cancel` verificado adicionalmente quando `postReversalAction === "CANCEL"` — antes de `closedCycleGuard` e antes de qualquer `INSERT`/`UPDATE`. |
| **Concorrência (`FOR UPDATE` + `ledgerMovementId`)** | Linha de `financial_entries` travada `FOR UPDATE`. Frontend envia `ledgerMovementId` específico do resumo exibido. Se um 2º pagamento entrar em paralelo antes do usuário confirmar *Estornar e cancelar*, a transação vê `remainingSettlements.length > 0` e recusa com `422` sem reverter nada. |
| **Duplo Clique / Retry Seguro** | `executeIdempotent` opcional via `Idempotency-Key` em `POST /entries/:entryId/reverse` + `submittingRef.current` no `ReverseEntryModal` + `trg_ledger_movements_immutable` impedindo estornar o mesmo movimento duas vezes. |
| **Atomicidade e Rollback** | Criação do `REVERSAL`, marcação de `reversed_by_movement_id`, atualização de `financial_entries`, cascatas de indexação e registros em `audit_logs` ocorrem na **mesma transação PostgreSQL**. Qualquer exceção reverte 100%. |
| **Imutabilidade Contábil** | `DELETE` físico em lançamentos com movimentação ou estorno permanece recusado tanto pela aplicação (`RESOURCE_HAS_MOVEMENTS`) quanto pelos gatilhos PostgreSQL. |

---

## 7. Plano de Implementação e Impacto em Testes Existentes

### 7.1. Ordem Recomendada de Implementação (sem migração SQL)

1. **`packages/contracts`:** atualizar `ledger.ts` (`PostReversalActionSchema`, `ReverseEntryRequestSchema`, campos opcionais em `FinancialEntryDtoSchema`), `common/envelope.ts` (`ENTRY_REVERSAL_LINKED_RESERVE`) e `packages/contracts/tests/contracts_test.ts`.
2. **`apps/api`:**
   - `modules/ledger/infrastructure/entry-settlement-queries.ts` (enriquecimento em lote + `loadActiveLinkedReserveEntryIdsInTx`).
   - `modules/planning/application/revenue-indexation-service.ts` (branch `exp.status === "CANCELLED"` em `resolveExpenseReverseInTx` + repasse dos novos campos).
   - `modules/planning/application/annual-cycle-service.ts`, `commitment-service.ts`, `recurrence-service.ts` (alinhamento de DTO com `applySettledAccountsToEntryDtosInTx`).
   - `modules/ledger/application/ledger-service.ts` (`toEntryDto`, `reverseEntryInTx` fail-fast + ordenação determinística + limpeza/recálculo de `lastSettlementDate` + `ENTRY_REVERSED`/`ENTRY_CANCELLED` + aviso `ENTRY_REVERSAL_LINKED_RESERVE`, `reverseEntry` com `executeIdempotent`).
   - `modules/ledger/interface/http/ledger.routes.ts` (leitura do header `idempotency-key`).
   - `modules/reserves/application/reserve-service.ts` (passar `{ suppressLinkedReserveWarning: true }`, mantendo `postReversalAction` omitido = `"KEEP_OPEN"`).
3. **`apps/web`:**
   - `shared/api/services.ts` (`idempotencyKey?: string` em `reverseEntry`).
   - `shared/errors/humanizeError.ts` (`ENTRY_REVERSAL_LINKED_RESERVE` em `humanizeWarningText` e regex sanitizador).
   - `features/ledger/EntryActionModals.tsx` (`ReverseEntryModal` seguindo `PD-02 = C`, `PD-03 = A`, `PD-04 = A`, `PD-05 = Sim`).
   - `features/ledger/LedgerPage.tsx`, `EntryDetailDrawer.tsx`, `EditEntryModal.tsx`, `QuickEntryDrawer.tsx` (integração dos 4 pontos de entrada da Frente 1 + textos adaptados `INCOME`/`EXPENSE`).
   - `features/ledger/QuickEntryDrawer.tsx` (Frente 2 — promoção para 1º nível, consolidação com `pending-match-card`, `disabled` explicativo em subcategoria única, `RN-13`/`RN-14`/`RNF-008`, rótulo dinâmico de `"Mais opções"`).
4. **Atualização de Testes Existentes & Novas Suítes:** conforme seção 7.2.

### 7.2. Testes Existentes Impactados (Revisão Obrigatória)

| Arquivo de Teste | Motivo da Atualização |
| :--- | :--- |
| [task012_auto_match_ui.test.tsx:623-627](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/__tests__/task012_auto_match_ui.test.tsx#L623-L627) | Com `PD-06 = A`, o checkbox `"Lançamento extra não previsto"` está em 1º nível (sem abrir `"Mais opções"`). Atualizar o teste para localizar em 1º nível e verificar que **não** há cópia dentro de `"Mais opções"`. |
| [task014_prefill_and_uniqueness_ui.test.tsx:569](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/__tests__/task014_prefill_and_uniqueness_ui.test.tsx#L569) | Com `PD-07 = A`, em subcategoria única o checkbox **não** é mais omitido em silêncio — atualizar asserção de `toBeNull()` para verificar visibilidade + `disabled` + explicação humana. |
| [task015_ui.test.tsx:716-722](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/__tests__/task015_ui.test.tsx#L716-L722) | O checkbox saiu de dentro do rádio `COMPLEMENT` e subiu para 1º nível com rótulo `"Lançamento extra não previsto"` e subtítulo `"Soma apenas no Realizado, sem aumentar o Previsto do mês."`. Ajustar matcher de `getByLabelText` se necessário e manter verificação do fluxo `COMPLEMENT` normal vs extra. |
| [humanizeError.test.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/__tests__/humanizeError.test.ts) | Incluir `ENTRY_REVERSAL_LINKED_RESERVE` na regex de termos técnicos e testar tradução humana em `humanizeWarningText`. |

### 7.3. Novas Suítes de Verificação Recomendadas (QA)

- **`apps/api/tests/task018_reverse_destination_test.ts`:**
  - `MANUAL` pago (`R$ 975,75`) estornado com `CANCEL`: devolve saldo, grava `REVERSAL`, `status = 'CANCELLED'`, `lastSettlementDate = null`, `cancellationReason = 'ajustes'`, `ENTRY_REVERSED` + `ENTRY_CANCELLED`, zera impacto em `planned-vs-actual` / `balances-summary` / `DRE` / `Cash Flow`, libera subcategoria única, e `DELETE` segue recusado (`RESOURCE_HAS_MOVEMENTS`).
  - Chamada legada omitindo `postReversalAction` continua resultando em `KEEP_OPEN` (`PENDING`).
  - Valor inválido (`"IGNORE"`) retorna `400 VALIDATION_ERROR`.
  - Estorno parcial (2 liquidações ativas): `CANCEL` retorna `422` (`PARTIAL_REVERSAL_CANNOT_CANCEL`) sem gravar `REVERSAL`; `KEEP_OPEN` recalcula `settledAmountMinor`, `lastSettlementDate` para a `movementDate` mais recente remanescente e mantém `PARTIALLY_SETTLED`.
  - RBAC: `OPERATOR` recebe `403` em ambos; `CUSTOM` com `entry:reverse` sem `entry:cancel` consegue `KEEP_OPEN` e recebe `403` em `CANCEL` (inclusive em ano encerrado, sem tocar `annual_cycles`).
  - Ano encerrado: falha com `422 CLOSED_CYCLE_JUSTIFICATION_REQUIRED` sem gravar `REVERSAL`; com justificativa ≥ 5 chars grava ambos atomicamente.
  - `RECURRENCE`: `CANCEL` cancela apenas o mês; reconciliação não recria aquele mês e cria os demais.
  - `COMMITMENT`: `CANCEL` aceito mantendo trilha auditável.
  - `INCOME` base de despesa indexada: `CANCEL` zera contribuição na base, recalcula aberta e cria divergência em já paga.
  - Despesa `PERCENTAGE_OF_REVENUE` com divergência `OPEN`: estorno com `CANCEL` auto-resolve a divergência (`AUTO_RESOLVED`).
  - `ReserveService.reverseMovement` com `alsoReverseLinkedEntry: true`: mantém `KEEP_OPEN` e **não** emite `ENTRY_REVERSAL_LINKED_RESERVE`.
  - Estorno via `LedgerService.reverseEntry` de despesa com reserva ativa: emite `ENTRY_REVERSAL_LINKED_RESERVE` (inclusive em retry com mesmo `Idempotency-Key`).
  - Concorrência: `settleEntry` paralelo vs `reverseEntry(CANCEL)` garante ausência de `CANCELLED` com `settledAmountMinor > 0`.
  - Verificação de lote nos metadados (`activeSettlementCount`, `latestSettlementMovementId`, `latestSettlementAmountMinor`, `latestSettlementCurrencyCode`, `latestSettlementEntryCurrencyMinor`, `hasLinkedReserveMovement`).
- **`apps/web/src/__tests__/task018_reverse_and_extra_ui.test.tsx`:**
  - `PD-02 = C`: ao abrir `ReverseEntryModal` (tanto `MANUAL` quanto `RECURRENCE`/`COMMITMENT`) com ambas as opções elegíveis, nenhuma vem pré-selecionada e o botão fica `disabled` até clique explícito.
  - Estorno parcial: *Estornar e cancelar* `disabled` com valor restante formatado; *Manter em aberto* já selecionada.
  - `CUSTOM` sem `entry:cancel`: apenas *Manter em aberto* selecionada + nota de permissão.
  - `INCOME` usa *"Desfazer recebimento"* e *"sairão da conta"*; `EXPENSE` usa *"Desfazer pagamento"* e *"voltarão para a conta"*.
  - Aviso de reserva vinculada no modal e no toast pós-ação.
  - Ano encerrado (`CLOSED_CYCLE_JUSTIFICATION_REQUIRED`) abre campo preservando `reason` e `selectedAction`.
  - Todos os 4 pontos de entrada (`LedgerPage`, `EntryDetailDrawer`, `QuickEntryDrawer`, `EditEntryModal`).
  - Varredura de linguagem humana (zero termos técnicos).
  - Frente 2: os 6 estados do `QuickEntryDrawer`, alternância `settledNow: true → false` (`RN-13` desmarca e exibe aviso), `isIndexedExpense` (`RN-14`), reset ao trocar abas (`RNF-008`), e ausência de duplicidade dentro de `"Mais opções"` + `CurrencyInput` `"Valor previsto original"` oculto quando extra marcado.

---

## 8. Critérios de Retorno Seguro (Rollback)

Como a `TASK-018` **não possui migração SQL** e mantém 100% de retrocompatibilidade nos endpoints e DTOs existentes:
- **Reversão segura imediata:** basta reverter a versão da aplicação (API + Web). Nenhuma tabela, coluna, índice ou policy precisa ser desfeita.
- **Lançamentos já estornados e cancelados** durante o uso permanecem íntegros em `financial_entries` (`status = 'CANCELLED'`), `ledger_movements` e `audit_logs`, totalmente legíveis pela versão anterior.

# TASK-012 — Arquitetura Técnica: Baixa Automática em Previsão Existente & Lançamento Extra Sem Inflar o Previsto

- **ID da Demanda:** TASK-012
- **Status:** Arquitetura Concluída (Regra Aprovada pelo PO)
- **Data:** 2026-12-14
- **Responsável:** Solution Architect
- **Referências:**
  - Controle da Demanda: [TASK-012.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-012.md)
  - Schema Base: [0001_initial_foundation.sql](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0001_initial_foundation.sql#L241-L284)
  - Contratos Ledger: [ledger.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/ledger.ts#L447-L566)
  - Serviço Ledger: [ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L888-L1253)

---

## 1. Contexto e Decisão Técnica

Ao registrar um lançamento como pago/recebido (`settledNow = true`) em **Novo Lançamento** (`QuickEntryDrawer`) na mesma categoria/competência de uma recorrência ou previsão já materializada (ex.: R$ 400,00), a criação incondicional de um novo registro com `plannedAmountMinor = 400_00` duplicava o total **Previsto** (`800,00` vs `400,00`) em *Planejamento vs. Realizado*.

**Solução Arquitetural (Zero Migração SQL Necessária):**
- A tabela `financial_entries` já possui `CHECK (planned_amount_minor >= 0)` em [0001_initial_foundation.sql](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0001_initial_foundation.sql#L251), não exigindo nova migração nem alteração no contador RLS de `deploy/scripts/restore.sh`.
- O pareamento de previsões em aberto passa a ser explicitamente apresentado no `QuickEntryDrawer` via `GET /contexts/:contextId/entries`, permitindo:
  1. **Baixa na previsão existente (padrão)** via `matchPendingEntryId` (ou `reservesApi.utilizeForExpense({ existingEntryId })` quando utilizar reserva), mantendo `Previsto = 400,00` e `Pago = 400,00`;
  2. **Lançamento extra sem inflar o Previsto (`isUnplannedExtra = true`)**, gravando uma nova entrada já liquidada com **`plannedAmountMinor = 0n`**, `settledAmountMinor = amountMinor` e `status = "SETTLED"`.

```mermaid
flowchart TD
    UI["QuickEntryDrawer (settledNow = true)"] --> MatchQuery["GET /contexts/:ctx/entries (categoryId, entryKind, competence YYYY-MM, status=PLANNED,PENDING,PARTIALLY_SETTLED,OVERDUE)"]
    MatchQuery --> Found{"Há previsão em aberto compatível?"}
    Found -->|Sim + Padrão| Settle["POST /entries com matchPendingEntryId (ou utilizeForExpense existingEntryId)"]
    Found -->|Sim + Usuário escolhe Lançamento Extra| Extra["POST /entries com isUnplannedExtra = true"]
    Found -->|Não| Normal["POST /entries padrão (planned = valor informado, settled = valor pago)"]

    Settle -->|"Tx FOR UPDATE -> settleEntryInTx"| Kept["Previsto mantido (400) · Pago atualizado (400)"]
    Extra -->|"plannedAmountMinor = 0n, settled = X, status = SETTLED"| SumOnlyActual["Soma apenas no Realizado/Pago · Previsto inalterado"]
```

---

## 2. Extensões de Contrato (`packages/contracts/src/ledger.ts`)

### 2.1. `CreateEntryRequestSchema` e `NewExpenseFromReserveInputSchema`
- Adicionar ao `CreateEntryRequestSchema`:
  - `isUnplannedExtra: z.boolean().optional().default(false)`
  - `matchPendingEntryId: UuidSchema.optional()`
  - `settlementMode: SettlementModeSchema.optional().default("FINAL")` *(usado quando `matchPendingEntryId` estiver presente)*
- **Regras de `.superRefine`:**
  1. Se `isUnplannedExtra === true`:
     - Exigir `immediateSettlement` presente (lançamento extra precisa ser efetivado; não faz sentido criar previsão futura planejada com `planned = 0` sem pagamento);
     - Proibir `matchPendingEntryId` simultâneo (`"Não é possível combinar lançamento extra com baixa de previsão existente."`);
     - Proibir `amountMode === "PERCENTAGE_OF_REVENUE"` (despesa indexada já possui previsão dinâmica pela receita);
     - Dispensar obrigatoriedade de `plannedAmountMinor` na requisição (ou ignorar valor diferente de `0`), pois o backend força `plannedAmountMinor = 0n`.
  2. Se `matchPendingEntryId` estiver presente:
     - Exigir `immediateSettlement` presente.
- Em `packages/contracts/src/reserves.ts` (`NewExpenseFromReserveInputSchema`): adicionar `isUnplannedExtra: z.boolean().optional().default(false)` para que o fluxo *"Já foi pago + Utilizar reserva + Lançamento extra"* também grave `plannedAmountMinor = 0n`.

### 2.2. `ListEntriesQuerySchema` (Pareamento Preciso)
Estender `ListEntriesQuerySchema` em [ledger.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/ledger.ts#L552-L565):
- Adicionar `subcategoryId: UuidSchema.optional()`;
- Permitir múltiplos status em `status` (mantendo 100% compatível com valor único existente), ex. via pré-processamento de string separada por vírgula (`?status=PLANNED,PENDING,OVERDUE` ou `?status=PLANNED,PENDING,PARTIALLY_SETTLED,OVERDUE`) para `statuses: EffectiveEntryStatus[]`.

---

## 3. Comportamento no Backend (`LedgerService`) & Impacto nos Motores

### 3.1. `LedgerService.createEntryInTx`
1. **Fluxo `matchPendingEntryId` (Baixa Atômica em Previsão Existente):**
   - Adquirir `SELECT ... FOR UPDATE` sobre `matchPendingEntryId` dentro da mesma `TenantTransaction` (`findEntryOrAuditAnomaly(tx, input.matchPendingEntryId, true)`).
   - Validar invariantes antes de liquidar:
     - Pertence ao mesmo `contextId`, mesma `entryKind` e `status IN ('PLANNED', 'PENDING', 'PARTIALLY_SETTLED')` (se já liquidada ou cancelada por outra aba concorrente, lançar `422 IMMUTABLE_SETTLED_ENTRY` com mensagem humana clara);
     - Requer permissão `entry:settle`.
   - Executar `this.settleEntryInTx(tx, matched.id, { accountId, paymentMethodId, amountMinor: immediateSettlement.settledAmountMinor, settlementDate: immediateSettlement.settlementDate, mode: input.settlementMode ?? "FINAL", exchangeRateOverride: immediateSettlement.exchangeRateOverride, notes: input.notes ?? undefined })`.
   - Caso `input.notes` tenha sido preenchido e seja diferente do existente (ou `costCenterId` estivesse nulo na previsão e informado agora), registrar na auditoria/observação da liquidação sem mutar `planned_amount_minor` (`RF-015`).
2. **Fluxo `isUnplannedExtra = true`:**
   - Forçar **`plannedAmountMinor = 0n`** na inserção de `financial_entries`, ignorando eventual valor maior no payload;
   - Inserir com `status = "PENDING"`, `originType = "MANUAL"` e invocar imediatamente `this.applySettlementInTx(tx, created, { ..., mode: "FINAL" })`;
   - Em `computeEntrySettlementTransition` ([balance-calculator.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/domain/balance-calculator.ts#L77-L83)), como `settledAmountMinor >= 0n` e `mode = "FINAL"`, a entrada transiciona atomicamente para **`status = "SETTLED"`**, **`plannedAmountMinor = 0n`** e **`settledAmountMinor = amountMinor`**.
   - Se `entryKind === "INCOME"`, disparar `RevenueIndexationCascadePort.recalculateForRevenueMutationInTx` normalmente (já que receitas `SETTLED` usam `settledAmountMinor` na base `PD-02` da Etapa 8).
   - Gravar `isUnplannedExtra: true` no `afterState` de `audit_logs` (`ENTRY_CREATED`).
   - Em `ReserveService.utilizeForExpense`, se `newExpense.isUnplannedExtra === true`, repassar `plannedAmountMinor: 0, isUnplannedExtra: true` ao `createEntryInTx`.

### 3.2. Impacto nos Demais Motores e Relatórios (Verificado)
| Motor / Relatório | Comportamento com `isUnplannedExtra = true` (`planned = 0n, settled = X, status = SETTLED`) | Resultado |
| :--- | :--- | :--- |
| **`getPlannedVsActualReport`** (`ledger-service.ts:2416-2475`) | Soma `planned += 0n` e `settled += X` no agrupamento por categoria (`Money.variance(0n, X)` retorna `formattedPercent: null` sem divisão por zero quando `planned = 0n`). | Soma apenas em **Realizado/Pago**; **Previsto** permanece intacto. |
| **`DreEngine`** (`dre-engine.ts:83-102`) | Em `SETTLED_ONLY` e `EFFECTIVE_COMPETENCE`, entradas `SETTLED` com `dreEligible = true` usam `settledAmountMinor` (`X`), comparando-se ao orçado anual (`annual_budget_items`). | Reflete despesa/receita real no DRE sem distorcer orçado. |
| **`CashFlowEngine`** (`cash-flow-engine.ts:366-389`) | Fluxo Realizado lê `ledger_movements` (`X`); Fluxo Projetado lê apenas `openEntries` com `remainingMinor > 0n` (e `toEntryDto` já limita `remaining = max(0n, planned - settled) = 0n`). | Impacta saldo inicial bancário sem duplicar projeções futuras. |
| **`FourBalancesCalculator`** (`four-balances-calculator.ts:83-93`) | `committedBalanceMinor` considera apenas despesas `PENDING`/`PARTIALLY_SETTLED` com `remaining > 0n`. Baixa zera a previsão e extra nasce `SETTLED`. | `Saldo Comprometido` e `Saldo Livre` 100% exatos. |

---

## 4. Critérios de Pareamento e Casos Parcial vs. Total (`QuickEntryDrawer`)

### 4.1. Consulta de Previsões Compatíveis
Quando `settledNow === true` e o usuário estiver na aba **Despesa** ou **Receita** com `categoryId` e `competenceDate` (`YYYY-MM-DD`) preenchidos (e `!isIndexedExpense`):
- Consultar `GET /contexts/:contextId/entries` com:
  - `entryKind`: `"EXPENSE" | "INCOME"`
  - `categoryId`: categoria selecionada
  - `dateField`: `"competence"`
  - `from`: `YYYY-MM-01` e `to`: último dia do mês `YYYY-MM` de `competenceDate`
  - `status`: `"PLANNED,PENDING,PARTIALLY_SETTLED,OVERDUE"` *(inclui também previsões com liquidação parcial prévia para quitar o saldo restante)*
  - `pageSize`: `20`
- **Ordenação de prioridade no pareamento (em memória sobre o mês):**
  1. Se `subcategoryId` estiver preenchida no formulário: priorizar previsões com `entry.subcategoryId === subcategoryId` (correspondência exata), seguidas por previsões na mesma categoria-pai com `entry.subcategoryId === null` (`Geral`);
  2. Se `subcategoryId` estiver vazia (`Geral`): priorizar `entry.subcategoryId === null`, depois eventuais subcategorias da mesma categoria;
  3. Dentro da mesma prioridade, ordenar por proximidade do saldo restante (`remainingAmountMinor`) ao valor digitado e por `dueDate ASC`.

### 4.2. Experiência no Drawer e Liquidação Parcial vs. Total
1. **0 previsões em aberto encontradas:** fluxo atual normal (sem exibir painel extra; cria lançamento único `planned = settled = amountMinor`).
2. **1 ou mais previsões encontradas:** exibir card discreto acima do botão confirmar com:
   - Opção selecionada por padrão: **"Dar baixa na previsão existente"** (mostrando rótulo, vencimento, valor previsto/restante e origem `Recorrência` / `Parcela X/Y`; se houver `>= 2` candidatas, lista de rádio/seletor para o usuário escolher qual baixar);
   - Checkbox/alternativa explícita: **"É um lançamento extra (não dar baixa na previsão)"** (`isUnplannedExtra = true`), explicando que somará apenas em *Pago/Realizado* sem somar ao *Previsto*.
3. **Diferença entre valor digitado (`A`) e saldo restante da previsão (`R`):**
   - **`A === R` (Total):** envia `settlementMode: "FINAL"` ➔ previsão passa a `SETTLED` (`Previsto = R, Pago = R`).
   - **`A < R` (Parcial):** exibe duas escolhas objetivas junto ao card de baixa:
     - *Padrão:* **"Abater como pagamento parcial (manter R$ {R - A} em aberto)"** (`settlementMode: "PARTIAL"`, previsão vai a `PARTIALLY_SETTLED`);
     - *Alternativa:* **"Quitar previsão pelo valor pago (encerrar conta com desconto/economia)"** (`settlementMode: "FINAL"`, previsão vai a `SETTLED` com `planned = R, settled = A`).
   - **`A > R` (Acima do previsto):** envia `settlementMode: "FINAL"` ➔ quita a previsão preservando `plannedAmountMinor` original e gravando `settledAmountMinor = A` (`Previsto = R, Pago = A`, variação positiva registrada sem duplicar previsto).

### 4.3. Suporte em `listEntries` (`apps/api/src/modules/ledger/application/ledger-service.ts`)
No método `listEntries` ([ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L970-L976)):
- Adicionar filtro opcional `if (query.subcategoryId) conditions.push(eq(financialEntries.subcategoryId, query.subcategoryId));`;
- Substituir o bloco único de `query.status` por `or(...)` mapeando cada item de `statuses`:
  - `"OVERDUE"` ➔ `status IN ('PENDING', 'PARTIALLY_SETTLED') AND due_date < today`
  - `"PENDING"` ➔ `status = 'PENDING' AND due_date >= today` (ou `status = 'PENDING'` quando `status` único legado for usado sem `OVERDUE`, preservando retrocompatibilidade)
  - `"PLANNED"` / `"PARTIALLY_SETTLED"` / `"SETTLED"` / `"CANCELLED"` ➔ `status = <valor>`.

---

## 5. Plano de Implementação & Gate de Verificação

1. **Backend & Contratos (`packages/contracts` + `apps/api`):**
   - Atualizar `CreateEntryRequestSchema`, `ListEntriesQuerySchema` (`ledger.ts`) e `NewExpenseFromReserveInputSchema` (`reserves.ts`);
   - Estender `LedgerService.listEntries` (`subcategoryId` + múltiplos status), `LedgerService.createEntryInTx` (`matchPendingEntryId` com lock `FOR UPDATE` + `isUnplannedExtra` forçando `plannedAmountMinor = 0n`) e `ReserveService.utilizeForExpense`;
   - **Testes de Integração:** validar criação de recorrência R$ 400 + baixa via `matchPendingEntryId` (`Previsto = 400, Pago = 400`), lançamento extra `isUnplannedExtra = true` (`Previsto = 400, Pago = 800`, `remaining = 0`, `DRE` e `FourBalances` corretos), baixa parcial vs final e concorrência (`422` se outra sessão já baixou a previsão).
2. **Frontend (`apps/web`):**
   - Atualizar `QuickEntryDrawer.tsx` para buscar previsões abertas do mês/categoria quando `settledNow = true`, exibir card de baixa automática (com seleção quando houver múltiplas e opção `PARTIAL` vs `FINAL` quando `A < R`) e checkbox `"É um lançamento extra (não dar baixa na previsão)"`;
   - Testar via Vitest/Testing Library os fluxos de baixa automática, escolha entre múltiplas previsões e lançamento extra.

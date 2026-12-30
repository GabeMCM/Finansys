---
task_id: "TASK-018"
status: "APPROVED"
reviewer: "code-reviewer"
date: "2026-12-30"
round: 1
base_commit: "cc66660452e35e627c614900d8f0c86d0c2c8e19"
code_fingerprint_sha256_source_277: "a0f6adbb27cbd28cf260d320e94de8f195bfda734a3bddbdfcd0c54522e8b154"
code_fingerprint_sha256_broad_327: "3babc4472d54820a60ae165981b67ce912a9d9faa99a8c775234f245b8910b22"
---

# Revisão Independente de Código — TASK-018 (Destino Pós-Estorno e Destaque de "Lançamento Extra Não Previsto")

## 1. Resumo Executivo e Veredicto Final

- **Veredicto:** **`APPROVED`** *(0 Crítico, 0 Alto, 0 Médio; 6 Baixos não bloqueantes)*
- **Integridade confirmada independentemente (SHA-256 recalculado):**
  - Código-fonte (`277` arquivos em `apps/api/src`, `apps/api/drizzle`, `packages/contracts/src`, `apps/web/src`, `apps/web/public`, `apps/web/index.html`): `a0f6adbb27cbd28cf260d320e94de8f195bfda734a3bddbdfcd0c54522e8b154` — **correspondência exata** com [TASK-018-qa-report.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/qa/TASK-018-qa-report.md).
  - Escopo amplo (`327` arquivos em `apps`, `packages`, `deno.json`, `deno.lock`): `3babc4472d54820a60ae165981b67ce912a9d9faa99a8c775234f245b8910b22` — **correspondência exata** com [TASK-018-qa-report.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/qa/TASK-018-qa-report.md).
- **Escopo inspecionado:** leitura direta e independente dos diffs e arquivos criados/modificados em `packages/contracts`, `apps/api/src`, `apps/api/tests`, `apps/web/src`, `apps/web/public`, `apps/web/index.html` e `apps/web/dist/index.html`, confrontando cada ponto com [TASK-018.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-018.md), [TASK-018-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-018-requirements.md), [TASK-018-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-018-architecture.md) e [TASK-018-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-018-adr.md).
- **Nota:** nenhum arquivo de código-fonte ou teste foi modificado durante esta revisão. Implantação em produção continua exigindo autorização explícita separada.

---

## 2. Auditoria de Segurança, RBAC, Multi-Tenancy e Idempotência

| Item Auditado | Evidência Direta no Código | Resultado |
| :--- | :--- | :---: |
| **Fail-fast em `reverseEntryInTx`** | [ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L2113-L2254): ordem exata `SELECT ... FOR UPDATE` (`L2113–L2122`) → auditoria `ANOMALOUS_RESOURCE_ACCESS` + `404` se ausente (`L2125–L2136`) → `entry:reverse` (`L2138–L2142`) → se `postReversalAction === "CANCEL"`, `entry:cancel` (`L2147–L2153`) **antes** de `activeSettlements` (`L2155–L2170`), do bloqueio de estorno parcial (`L2208–L2231`) e de `closedCycleGuard.assertPeriodWritable` (`L2233–L2254`). Zero escrita ocorre antes de todas as guardas passarem. | **OK** |
| **Isolamento por `organizationId` / `contextId`** | `financialEntries` (`L2118–L2119`), `ledgerMovements` (`L2160–L2163` e `entry-settlement-queries.ts:62–65`), `reserveMovements` (`ledger-service.ts:2401–2403` e `entry-settlement-queries.ts:136–138`), `indexedExpenseDivergences` (`revenue-indexation-service.ts:1235–1237`) e `idempotencyKeys` (`idempotency.ts:48–52`) aplicam filtro explícito por `tx.organizationId` sob RLS. `ledgerMovementId` de outro lançamento ou tenant não é encontrado em `activeSettlements` e falha com `422`. | **OK** |
| **`Idempotency-Key` preservando `warnings`** | [ledger.routes.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/interface/http/ledger.routes.ts#L317) lê e aplica `.trim()` ao header `idempotency-key`. [ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L2444-L2485) executa `executeIdempotent` persistindo `{ entry, reversalMovement, warnings: txWarnings }` e desempacota `entry`/`reversalMovement` em `data` e `warnings` em `meta.warnings` (preservando `ENTRY_REVERSAL_LINKED_RESERVE` em replay e retornando `409` para payload divergente). | **OK** |
| **Zero regressão em `ReserveService`** | Diff de [reserve-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/reserves/application/reserve-service.ts#L1918-L1928) restringe-se exatamente às 2 linhas que passam `warnings` e `{ suppressLinkedReserveWarning: true }`, mantendo `postReversalAction` omitido (`KEEP_OPEN`). O registro `REVERSAL` em `reserve_movements` (`L1890–L1906`) não preenche `linkedEntryId`. | **OK** |
| **Injeção SQL, XSS, segredos e CSP** | Consultas 100% parametrizadas via Drizzle ORM; zero `dangerouslySetInnerHTML`; zero credenciais hardcoded; [index.html](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/index.html#L22), [ui-scale-init.js](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/public/ui-scale-init.js#L1-L12) e [dist/index.html](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/dist/index.html#L22-L24) preservam build sem `<script>` inline (`TASK-016`). | **OK** |
| **Sanitização de códigos técnicos** | [humanizeError.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/errors/humanizeError.ts#L139-L140) inclui `ENTRY_REVERSAL_LINKED_RESERVE` e `PARTIAL_REVERSAL_CANNOT_CANCEL` em `TECHNICAL_PATTERN`, e `humanizeWarningText` (`L320–L324`) usa `sanitizeUserMessage` com fallback humano. | **OK** |

---

## 3. Auditoria de Integridade Financeira, Trilha Imutável e Desempenho

| Item Auditado | Evidência Direta no Código | Resultado |
| :--- | :--- | :---: |
| **`BigInt` determinístico** | [ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L2189-L2206) e [entry-settlement-queries.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/infrastructure/entry-settlement-queries.ts#L81-L89) acumulam e convertem valores em `BigInt` via `convertMoney` (`packages/money/src/fx.ts:133–185`, que inverte `ExchangeRate` automaticamente com precisão escalada e `ROUND_HALF_UP`). | **OK** |
| **Bloqueio de estorno parcial em `CANCEL`** | [ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L2208-L2231) recusa `CANCEL` com `422 BUSINESS_RULE_VIOLATION` (`details[].code = "PARTIAL_REVERSAL_CANNOT_CANCEL"`) sempre que `remainingSettlements.length > 0 || nextSettled > 0n` (protegendo inclusive contra arredondamento FX extremo para `0n`), sem gravar `REVERSAL`. | **OK** |
| **Ordenação determinística unificada** | [entry-settlement-queries.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/infrastructure/entry-settlement-queries.ts#L68-L72) e [ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L2166-L2170) usam exatamente `desc(ledgerMovements.movementDate), desc(ledgerMovements.createdAt), desc(ledgerMovements.id)`. | **OK** |
| **`lastSettlementDate`** | [ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L2290-L2293) define `null` quando `remainingSettlements.length === 0 || nextSettled === 0n` e `remainingSettlements[0].movementDate` nos demais casos. | **OK** |
| **Auditoria dupla e imutabilidade** | `ledger_movements` recebe `INSERT REVERSAL` (`L2261–L2282`) e transição única `reversedByMovementId: NULL → reversalId` (`L2285–L2288`). `audit_logs` grava `ENTRY_REVERSED` sempre (`L2350–L2372`) e `ENTRY_CANCELLED` adicionalmente em `CANCEL` (`L2374–L2393`) na mesma transação. Exclusão física segue vedada. | **OK** |
| **Despesas indexadas e divergências `OPEN`** | Receita `INCOME` aciona `recalculateForRevenueMutationInTx` (`L2330–L2336`), que já exclui `CANCELLED`/`IGNORED` (`revenue-indexation-service.ts:460, 479, 942`). Despesa `PERCENTAGE_OF_REVENUE` aciona `resolveExpenseReverseInTx` (`L1221–L1241`), que marca divergências `OPEN` como `AUTO_RESOLVED` com `differenceMinor: 0n` quando `exp.status === "CANCELLED"`. | **OK** |
| **Zero N+1 no enriquecimento em lote** | [entry-settlement-queries.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/infrastructure/entry-settlement-queries.ts#L28-L227) consolida metadados de liquidação em 1 consulta em lote e `loadActiveLinkedReserveEntryIdsInTx` (`selectDistinct`) em 1 consulta em lote via `Promise.all` (apenas para entradas com `settledAmountMinor > 0 || lastSettlementDate !== null`). Confirmado por `grep` que todos os 5 serviços (`ledger-service`, `annual-cycle-service`, `commitment-service`, `recurrence-service`, `revenue-indexation-service`) invocam `applySettledAccountsToEntryDtosInTx`. | **OK** |
| **Contratos retrocompatíveis** | [ledger.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/ledger.ts#L414-L420) e [L684–L692](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/ledger.ts#L684-L692): todos os novos campos em `FinancialEntryDtoSchema` e `postReversalAction` em `ReverseEntryRequestSchema` são `.optional()`; `PostReversalActionSchema` aceita exclusivamente `"KEEP_OPEN" | "CANCEL"`. [envelope.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/common/envelope.ts#L17) adiciona `ENTRY_REVERSAL_LINKED_RESERVE`. | **OK** |
| **Concorrência (`settle` vs `reverse(CANCEL)`)** | Travamento `FOR UPDATE` em `financial_entries` serializa operações paralelas; validado em [task018_post_reversal_disposition_test.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/tests/task018_post_reversal_disposition_test.ts#L1655-L1741) exigindo resultado mutuamente exclusivo `[200, 422]` / `[422, 200]` e ausência de `CANCELLED` com `settled_amount_minor > 0`. | **OK** |

---

## 4. Aderência Estrita às Decisões do PO (`PD-01` a `PD-07`)

| Decisão | Aprovação do PO | Verificação no Código | Status |
| :--- | :--- | :--- | :---: |
| **`PD-01 = A`** | Estornar e cancelar (`CANCELLED`), sem `IGNORE` e sem `DELETE` físico | `PostReversalActionSchema = z.enum(["KEEP_OPEN", "CANCEL"])` (`ledger.ts:684`); `CANCEL` grava `cancelledAt`, `cancelledByUserId`, `cancellationReason` e preserva trilha imutável (`ledger-service.ts:2295–2324`). | **OK** |
| **`PD-02 = C`** | **Sem pré-seleção** quando ambas as opções forem elegíveis | `ReverseEntryModal` inicia `setSelectedAction(canChooseCancel ? null : "KEEP_OPEN")` ([EntryActionModals.tsx:1233](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/EntryActionModals.tsx#L1233)); botão fica `disabled={submitting || selectedAction === null}` (`L1369`) e `handleConfirm` rejeita envio se `selectedAction === null` (`L1286–L1291`). `initKey` (`L1228`) preserva `reason` e `selectedAction` em re-renders e em `CLOSED_CYCLE_JUSTIFICATION_REQUIRED` (`L1344–L1346`). | **OK** |
| **`PD-03 = A`** | 1 pagamento por vez; desabilitar cancelar se restar valor pago > 0 | `isPartialReversal = activeCount > 1 || remainingAfterReversalMinor > 0` (`EntryActionModals.tsx:1118`); rádio cancelar fica `disabled={!canChooseCancel || submitting}` (`L1502`) com explicação do saldo restante formatado (`L1259–L1267`); backend valida a mesma invariante (`ledger-service.ts:2208–2231`). | **OK** |
| **`PD-04 = A`** | Matriz RBAC da `TASK-017` preservada | `permissions.ts` inalterado para `TASK-018`; backend exige `entry:reverse` + `entry:cancel` para `CANCEL`; UI oculta opção cancelar e mostra nota de permissão quando `!canCancel` (`EntryActionModals.tsx:1486, 1571–1586`). | **OK** |
| **`PD-05 = Sim`** | Copy `EXPENSE`/`INCOME`, limpar `lastSettlementDate`, aviso de reserva e `KEEP_OPEN` no `ReserveService` | Títulos/chips/resumo adaptados em [EntryActionModals.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/EntryActionModals.tsx#L1092-L1164), [LedgerPage.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/LedgerPage.tsx#L740-L749), [EntryDetailDrawer.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/EntryDetailDrawer.tsx#L341), [EditEntryModal.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/EditEntryModal.tsx#L338-L342) e [QuickEntryDrawer.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L3995-L3998); banner âmbar no modal (`L1417–L1433`) e toast warning via `emitReversalFeedbackToasts` (`L1181–L1189`); `submittingRef` bloqueia duplo clique e fechamento por `Escape`/backdrop/`Voltar`/`X` (`L1276–L1279`, `Modal.tsx:38–47, 82, 110`). | **OK** |
| **`PD-06 = A`** | Promover *"Lançamento extra não previsto"* para 1º nível em *"Sim, já paguei / já recebi"* sem duplicar em *"Mais opções"* | [QuickEntryDrawer.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L3067-L3148) renderiza `#qe-unplanned-extra` em 1º nível (ocultando apenas quando `sortedPendingMatches.length > 0 && !subcategoryId && !isIndexedExpense`, onde o rádio `EXTRA` de `pending-match-card` em `L2648–L2672` já está em 1º nível). Removido de *"Mais opções"* e de dentro de `COMPLEMENT`; quando marcado, oculta `#qe-planned-distinct` e exibe `more-options-extra-planned-note` (`L3425–L3451`) com rótulo dinâmico (`L3370–L3375`). Desmarca com aviso `role="status"` ao mudar para *"Ainda vou pagar / receber"* (`L2798–L2807`, `L3150–L3166`), desabilita em `% da receita` (`L3073–L3081`, `L3182–L3186`) e reseta na troca de aba (`L2029–L2035`). | **OK** |
| **`PD-07 = A`** | Subcategoria única mantém regra do backend e exibe opção `disabled` com explicação humana | `isSingleMonthlySubcategory` mantém `#qe-unplanned-extra` visível, `disabled`, `checked={false}` e com `aria-describedby="qe-unplanned-extra-hint"` explicando o motivo (`QuickEntryDrawer.tsx:3073–3133`). Backend inalterado. | **OK** |

---

## 5. Apontamentos Encontrados (Apenas Severidade Baixa — Não Bloqueantes)

Nenhum apontamento **Crítico**, **Alto** ou **Médio** foi encontrado. As observações abaixo são melhorias opcionais de higiene e clareza:

### `[BAIXO-018-01]` Corrida teórica no mesmo `Idempotency-Key` e ausência de limite de tamanho no header
- **Arquivo / Trecho:** [ledger.routes.ts:317](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/interface/http/ledger.routes.ts#L317) e [idempotency.ts:43–82](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/shared/application/idempotency.ts#L43-L82).
- **Descrição / Impacto:** Infraestrutura compartilhada pré-existente (`executeIdempotent`) não trava a chave antes de executar `work()` e não impõe limite máximo de caracteres no header `idempotency-key` (coluna `text`). **Não há risco de estorno duplicado**, pois `SELECT ... FOR UPDATE` em `financial_entries` serializa chamadas paralelas (a 2ª chamada recebe `422` e reverte sem gravar `REVERSAL` nem `audit_logs`).
- **Sugestão futura:** limitar tamanho do header (ex.: `<= 128` chars) e considerar advisory lock/upsert por `(org, actor, method, path, key)` em evolução transversal de `idempotency.ts`.

### `[BAIXO-018-02]` `PositiveAmountMinorSchema` em `latestSettlementEntryCurrencyMinor` (caso extremo FX)
- **Arquivo / Trecho:** [ledger.ts:418–419](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/ledger.ts#L418-L419) e [entry-settlement-queries.ts:81–89](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/infrastructure/entry-settlement-queries.ts#L81-L89).
- **Descrição / Impacto:** Em conversão multimoeda extrema (ex.: `1` unidade menor de moeda fraca convertida para moeda forte arredondando para `0n`), `entryCurrencyMinor` seria `0`, enquanto `PositiveAmountMinorSchema` exige `> 0`. Não afeta o runtime atual da API (DTO não é re-parseado na saída) nem a lógica de bloqueio de `CANCEL` (que já verifica `remainingSettlements.length > 0`).
- **Sugestão futura:** alterar para `NonNegativeAmountMinorSchema.nullable().optional()` para consistência estrita de schema.

### `[BAIXO-018-03]` `hasLinkedReserveMovement` no DTO pós-estorno total
- **Arquivo / Trecho:** [entry-settlement-queries.ts:168–170](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/infrastructure/entry-settlement-queries.ts#L168-L170) e [ledger-service.ts:2420–2424](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L2420-L2424).
- **Descrição / Impacto:** Quando um estorno total (`KEEP_OPEN` ou `CANCEL`) zera `settledAmountMinor` e limpa `lastSettlementDate`, o aviso `ENTRY_REVERSAL_LINKED_RESERVE` é emitido corretamente em `meta.warnings`, porém o DTO retornado na mesma resposta traz `hasLinkedReserveMovement: false` (devido à otimização de filtrar `reserveCandidateIds` por `settledAmountMinor > 0 || lastSettlementDate !== null`). Sem bug funcional, pois o lançamento zerado não pode ser estornado novamente e, ao ser re-liquidado, o flag volta a `true`.

### `[BAIXO-018-04]` Sincronização implícita `handleSelectMatchAction("COMPLEMENT")` + `setUnplannedExtraWithoutMatch(true)`
- **Arquivo / Trecho:** [QuickEntryDrawer.tsx:1418–1420](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L1418-L1420) e [L3104–L3114](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L3104-L3114).
- **Descrição / Impacto:** Ao marcar `#qe-unplanned-extra` estando em `MATCH` (subcategoria múltipla com previsão aberta), `handleSelectMatchAction("COMPLEMENT")` chama `setUnplannedExtraWithoutMatch(false)` e a linha seguinte chama `setUnplannedExtraWithoutMatch(true)`. Funciona corretamente no batching atual do React, porém é uma dependência sutil para futuras refatorações.
- **Sugestão futura:** aceitar opção `preserveUnplannedExtra?: boolean` em `handleSelectMatchAction`.

### `[BAIXO-018-05]` `canCancel` no `ReverseEntryModal` de `QuickEntryDrawer` e textos legados fora do modal
- **Arquivo / Trecho:**
  - [QuickEntryDrawer.tsx:4033–4040](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L4033-L4040): `accounts` usa `inlineReverseEntry.contextId`, enquanto `canCancel` usa `canCancelEntry` (derivado de `targetContextId`). Hoje são sempre iguais porque ações inline provêm de `targetContextId`; derivar `hasPermission(inlineReverseEntry.contextId, "entry:cancel")` deixaria ambos simétricos.
  - [humanizeError.ts:37](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/errors/humanizeError.ts#L37) (`IMMUTABLE_SETTLED_ENTRY`) e [OccurrenceScopeEditModal.tsx:352](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/planning/OccurrenceScopeEditModal.tsx#L352) ainda citam *"Desfazer pagamento (Estorno)"* (strings pré-existentes fora do modal de estorno).

### `[BAIXO-018-06]` Nota de escala para índice em `reserve_movements.linked_entry_id` e atualização documental de `PD-02`
- **Referências:** [TASK-018-architecture.md:45](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-018-architecture.md#L45) (ausência intencional de migração SQL — acompanhar `EXPLAIN ANALYZE` caso o volume de `reserve_movements` cresça significativamente) e [TASK-018-requirements.md:273, 284](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-018-requirements.md#L273) (rascunho pré-aprovação com `PD-02 = A`, já ressalvado pelo aviso de prevalência `PD-02 = C` em `TASK-018-architecture.md:11`).

---

## 6. Conclusão e Próximo Passo

A implementação da **TASK-018** atende integralmente aos requisitos funcionais, contratos retrocompatíveis, critérios de segurança/RBAC/multi-tenancy, integridade contábil `BigInt`, imutabilidade, build CSP-safe e todas as decisões aprovadas pelo Product Owner (`PD-01 = A`, **`PD-02 = C`**, `PD-03 = A`, `PD-04 = A`, `PD-05 = Sim`, `PD-06 = A`, `PD-07 = A`), sobre os mesmos fingerprints SHA-256 validados pelo QA.

- **Status Final:** **`APPROVED`** — pronto para encerramento da tarefa (`COMPLETED`) pelo Dispatcher e eventual decisão futura de publicação pelo PO.

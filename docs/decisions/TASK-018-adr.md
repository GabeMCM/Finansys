# Architecture Decision Records — TASK-018

- **Task:** [TASK-018](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-018.md)
- **Requisitos:** [TASK-018-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-018-requirements.md)
- **Arquitetura:** [TASK-018-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-018-architecture.md)
- **Data:** 2026-12-30
- **Status:** Aguardando Aprovação do Product Owner (`WAITING_APPROVAL`)
- **Nota de Numeração:** Os arquivos [TASK-016-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-016-adr.md) e [TASK-017-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-017-adr.md) compartilharam historicamente `ADR-045`–`ADR-047`, sendo `ADR-048` o último identificador registrado em `docs/decisions/`. A `TASK-018` inicia em **`ADR-049`** sem alterar documentos históricos já aprovados.

---

## ADR-049 — Destino Pós-Estorno Atômico (`KEEP_OPEN` vs. `CANCEL`) com Opcionalidade Retrocompatível e Escolha Explícita Sem Pré-Seleção (`PD-01 = A`, `PD-02 = C`)

### Contexto
No incidente que originou a `TASK-018`, um lançamento manual já pago de `R$ 975,75` foi estornado e voltou automaticamente para `PENDING`, continuando a somar no **Previsto** do mês sem recorrência associada. O fluxo atual de `POST /api/v1/entries/:entryId/reverse` ([ledger.routes.ts:313-329](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/interface/http/ledger.routes.ts#L313-L329), [ledger-service.ts:2241-2245](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L2241-L2245)) força `status = 'PENDING'` quando `nextSettled === 0n`. O PO aprovou `PD-01 = A` (estornar e cancelar preservando trilha imutável) e **`PD-02 = C`** (nenhuma opção pré-selecionada na UI quando ambas estiverem disponíveis, divergindo intencionalmente da recomendação inicial `A` do rascunho de requisitos).

### Decisão Adotada
1. Adicionar o campo opcional `postReversalAction?: "KEEP_OPEN" | "CANCEL"` em `ReverseEntryRequestSchema` (sem incluir `"IGNORE"`).
2. No backend (`LedgerService.reverseEntryInTx`), quando omitido, assumir o padrão seguro `"KEEP_OPEN"` para 100% de retrocompatibilidade com `ReserveService` e clientes antigos.
3. Executar a criação do movimento `REVERSAL`, a marcação de `reversed_by_movement_id`, a transição para `CANCELLED` (com `cancelled_at`, `cancelled_by_user_id`, `cancellation_reason = input.reason`), as cascatas de indexação e os registros `ENTRY_REVERSED` + `ENTRY_CANCELLED` em `audit_logs` na **mesma transação PostgreSQL** (com suporte opcional a `Idempotency-Key` via `executeIdempotent`, preservando a estrutura exata do envelope de resposta HTTP).
4. Na interface (`ReverseEntryModal`), quando **ambas** as opções forem elegíveis, iniciar com `selectedAction = null` e botão de confirmar **`disabled`** até clique explícito do usuário (`PD-02 = C`). Quando apenas *Manter em aberto* for elegível (estorno parcial ou usuário `CUSTOM` sem `entry:cancel`), iniciar em `"KEEP_OPEN"` com explicação clara.
5. **Zero migração SQL:** reaproveitar integralmente as colunas `cancelled_*` e a constraint `financial_entries_status_chk` existentes.

### Alternativas Consideradas e Motivo do Descarte
- **Exclusão física (`DELETE`) após estorno:** Descartada porque existem ao menos 2 registros imutáveis (`ENTRY_SETTLEMENT` e `REVERSAL`) protegidos por `trg_ledger_movements_immutable` e `trg_audit_logs_immutable`; apagar quebraria conciliação e rastreabilidade contábil.
- **Incluir `IGNORED` como destino pós-estorno (`PD-01 = B/C`):** Descartada pelo PO — mistura previsões não pagas com pagamentos reais desfeitos, complica a tela e é vedada para parcelas de `COMMITMENT`.
- **Pré-seleção inteligente por origem (`PD-02 = A`):** Descartada pelo PO — como lançamentos `MANUAL` não distinguem no banco os que nasceram já pagos dos que nasceram como previsão, exigir escolha explícita elimina cancelamento ou reabertura acidental.
- **Tornar `postReversalAction` obrigatório na API:** Descartada porque quebraria clientes antigos e exigiria alterar `ReserveService`.

### Consequências e Mitigações
- **Positivas:** operação indivisível (tudo ou nada), zero pendências fantasmas no Previsto após estorno definitivo, zero risco de escolha automática equivocada e zero migração de banco.
- **Custo/Risco:** um clique adicional obrigatório no modal quando ambas as opções são elegíveis.
- **Mitigação:** microcopy objetiva explicando o efeito real no saldo e no Previsto + chips rápidos de motivo.

---

## ADR-050 — Metadados de Liquidação e Vínculo com Reserva em Lote no `FinancialEntryDto` (Zero N+1), Ordenação Determinística e Limpeza de `lastSettlementDate` (`PD-03 = A`, `PD-05 = Sim`)

### Contexto
Hoje o `FinancialEntryDto` não expõe quantas liquidações ativas existem, qual é a liquidação que será estornada nem se há movimentação ativa de reserva vinculada — impedindo o frontend de bloquear `"CANCEL"` em estornos parciais ou exibir avisos antecipados antes da confirmação. Além disso, `reverseEntryInTx` ([ledger-service.ts:2160](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L2160)) ordena por `desc(createdAt)` enquanto `entry-settlement-queries.ts` ([linhas 52-56](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/infrastructure/entry-settlement-queries.ts#L52-L56)) ordena por `desc(movementDate), desc(createdAt), desc(id)`, e `reverseEntryInTx` nunca limpa `lastSettlementDate` ao zerar o valor pago.

### Decisão Adotada
1. Adicionar 6 campos **opcionais** em `FinancialEntryDtoSchema`: `activeSettlementCount`, `latestSettlementMovementId`, `latestSettlementAmountMinor`, `latestSettlementCurrencyCode`, `latestSettlementEntryCurrencyMinor` e `hasLinkedReserveMovement`.
2. Computar os 5 primeiros na **mesma consulta em lote** já existente em `loadSettledAccountsByEntryIdsInTx`, e `hasLinkedReserveMovement` via 1 consulta em lote (`loadActiveLinkedReserveEntryIdsInTx`) em `applySettledAccountsToEntryDtosInTx` (apenas para IDs com `settledAmountMinor > 0 || lastSettlementDate !== null`). Cobre automaticamente `ledger-service`, `revenue-indexation-service`, `commitment-service` e `recurrence-service` (e alinhar `annual-cycle-service.ts`).
3. Unificar a ordenação determinística de liquidações ativas em `desc(movementDate), desc(createdAt), desc(id)` tanto no enriquecimento quanto em `reverseEntryInTx`. O `ReverseEntryModal` envia `ledgerMovementId: entry.latestSettlementMovementId ?? undefined` para proteger contra corridas concorrentes.
4. Bloquear `postReversalAction === "CANCEL"` em `reverseEntryInTx` com `422 BUSINESS_RULE_VIOLATION` (`details[].code = "PARTIAL_REVERSAL_CANNOT_CANCEL"`) **antes de qualquer escrita** sempre que `remainingSettlements.length > 0 || nextSettled > 0n`.
5. Atualizar `lastSettlementDate` em `reverseEntryInTx` para `null` quando `remainingSettlements.length === 0 || nextSettled === 0n`, e para `remainingSettlements[0].movementDate` (a maior data ativa restante) caso contrário.

### Alternativas Consideradas e Motivo do Descarte
- **Criar um novo endpoint `GET /entries/:entryId/reversal-preview`:** Descartada porque exigiria round-trip extra ao abrir o modal; os dados já cabem nas consultas em lote existentes com impacto desprezível e cobrem qualquer ponto de entrada.
- **Implementar estorno em lote de todos os pagamentos (`PD-03 = B`):** Descartada pelo PO para manter o MVP simples, auditável e focado em 1 movimentação por vez.
- **Adicionar índice SQL em `reserve_movements.linked_entry_id` agora:** Dispensada para manter zero migração SQL na `TASK-018`; registrada em `TASK-018-architecture.md` como otimização futura caso o volume cresça.

### Consequências e Mitigações
- **Positivas:** zero N+1, prévia do modal sempre idêntica ao movimento efetivamente estornado, `lastSettlementDate` consistente após estorno total ou parcial e zero race condition silenciosa em liquidações concorrentes.
- **Risco:** pequenas divergências de arredondamento multimoeda caso valor restante seja minúsculo.
- **Mitigação:** guarda dupla `remainingSettlements.length > 0 || nextSettled > 0n` + mesma função `convertMoney` nos dois lados.

---

## ADR-051 — Autorização Combinada (`entry:reverse` + `entry:cancel`), Aviso Simétrico `ENTRY_REVERSAL_LINKED_RESERVE` e Auto-Resolução de Divergências Indexadas (`PD-04 = A`, `PD-05 = Sim`)

### Contexto
Estornar e cancelar combina duas operações sensíveis (movimentação bancária inversa + encerramento definitivo da obrigação). Ao mesmo tempo, `ReserveService` reutiliza `reverseEntryInTx` quando estorna uma utilização de reserva com `alsoReverseLinkedEntry = true` ([reserve-service.ts:1918](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/reserves/application/reserve-service.ts#L1918)), e `resolveExpenseReverseInTx` ([revenue-indexation-service.ts:1150-1224](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/revenue-indexation-service.ts#L1150-L1224)) só auto-resolve divergências quando a despesa volta para `PENDING` ou `PLANNED`.

### Decisão Adotada
1. Preservar integralmente a matriz RBAC da `TASK-017`: `entry:reverse` obrigatório em toda chamada a `reverseEntryInTx`; `entry:cancel` verificado adicionalmente quando `postReversalAction === "CANCEL"`, **antes** de `closedCycleGuard.assertPeriodWritable` (evitando erro enganoso de ano encerrado e escrita indevida em `annual_cycles`).
2. Adicionar o código aditivo `ENTRY_REVERSAL_LINKED_RESERVE` em `FinancialWarningCodeSchema` (simétrico a `RESERVE_REVERSAL_LINKED_ENTRY`), tratado em `humanizeWarningText` e no regex sanitizador de `humanizeError.ts`. Emitido por `reverseEntryInTx` quando houver `reserve_movements` ativo com `linked_entry_id = entry.id` e `!options?.suppressLinkedReserveWarning`.
3. Em `ReserveService.reverseMovement`, omitir `postReversalAction` (`KEEP_OPEN`) e passar `{ suppressLinkedReserveWarning: true }` para não gerar aviso circular dentro de *Reservas*.
4. Estender `resolveExpenseReverseInTx` com branch `else if (exp.status === "CANCELLED")` para auto-resolver (`AUTO_RESOLVED`, `differenceMinor: 0n`) qualquer divergência `OPEN` em `indexed_expense_divergences`. Para receitas base (`INCOME`), reaproveitar `recalculateForRevenueMutationInTx`, que já exclui `CANCELLED`.

### Alternativas Consideradas e Motivo do Descarte
- **Liberar `entry:reverse` / `entry:cancel` para `OPERATOR` (`PD-04 = B`):** Descartada pelo PO por risco de conflito de interesse / quebra de segregação de funções.
- **Estornar automaticamente a reserva ao estornar pelo menu *Lançamentos*:** Descartada por risco de devolver saldo em reserva sem revisão do usuário (ex.: quando o pagamento foi fatiado ou parcialmente coberto por reserva).
- **Bloquear estorno+cancelamento quando houver reserva vinculada:** Descartada porque impediria corrigir lançamentos legítimos; aviso explícito antes e depois preserva autonomia com transparência.

### Consequências e Mitigações
- **Positivas:** segregação de funções intacta, zero alertas órfãos em despesas indexadas encerradas, zero aviso circular em *Reservas* e transparência total em lançamentos pagos com reserva.
- **Risco:** esquecer de tratar `ENTRY_REVERSAL_LINKED_RESERVE` no sanitizador de `humanizeError.ts` faria o código técnico aparecer filtrado.
- **Mitigação:** previsto explicitamente na arquitetura e no teste `humanizeError.test.ts`.

---

## ADR-052 — Promoção de "Lançamento extra não previsto" ao 1º Nível em `QuickEntryDrawer.tsx` sem Duplicação e com Estado Desabilitado Explicativo (`PD-06 = A`, `PD-07 = A`)

### Contexto
No `QuickEntryDrawer.tsx`, a opção **"Lançamento extra não previsto"** fica escondida dentro do acordeão recolhido `"Mais opções"` ([linhas 3317-3336](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L3317-L3336)) quando não há previsão aberta, fica aninhada dentro do rádio `COMPLEMENT` ([linhas 2635-2654](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L2635-L2654)) em subcategoria múltipla com previsão aberta, e desaparece em silêncio em subcategorias únicas (`allowMultipleMonthlyEntries === false`). O PO aprovou `PD-06 = A` e `PD-07 = A`.

### Decisão Adotada
1. **Zero alteração no backend ou contratos** para a Frente 2 — manter intactas as regras já aprovadas na `TASK-012`, `TASK-014` e `TASK-015` (incluindo o bloqueio `SUBCATEGORY_MONTHLY_ENTRY_EXISTS` em subcategoria única).
2. Remover o checkbox de dentro de `"Mais opções"` e de dentro do rádio `COMPLEMENT`, posicionando-o em **1º nível** dentro do card *"Sim, já paguei / Sim, já recebi"* (single source of truth, zero duplicação).
3. Quando `sortedPendingMatches.length > 0 && !subcategoryId` (categoria Geral), manter apenas o rádio `"É um lançamento extra (não dar baixa na previsão)"` já visível em 1º nível no `pending-match-card` (preservando `TASK-012` sem duplicar o checkbox).
4. Quando `sortedPendingMatches.length > 0 && Boolean(subcategoryId) && isMultipleAllowedForSelection`, sincronizar o checkbox de 1º nível bidirecionalmente com `matchAction` (marcar ativa `COMPLEMENT` + `unplannedExtraWithoutMatch = true`; voltar para `MATCH` desmarca).
5. Quando `isSingleMonthlySubcategory === true` (`PD-07 = A`), manter o checkbox visível em 1º nível em estado **`disabled`** com explicação humana orientando usar a categoria geral ou ativar múltiplos lançamentos em Categorias.
6. Garantir reset consistente (`RNF-008`) em abertura, troca de aba (`EXPENSE`/`INCOME`/`TRANSFER`), mudança de classificação/mês, `amountMode = PERCENTAGE_OF_REVENUE` e troca para `"Ainda vou pagar / receber"` (com aviso discreto — `RN-13`).

### Alternativas Consideradas e Motivo do Descarte
- **Transformar *"Já foi pago?"* em 3 abas no topo (`PD-06 = B`):** Descartada pelo PO por apertar o layout mobile e misturar status de pagamento com natureza de planejamento.
- **Liberar `isUnplannedExtra` em subcategoria única quando o mês estiver livre (`PD-07 = B`):** Descartada pelo PO para preservar integralmente a regra de negócio vigente no backend (`LedgerService` e `ReserveService`).
- **Manter cópia do checkbox também dentro de `"Mais opções"`:** Descartada por gerar duplicação visual e confusão de estado (`RF-011`).

### Consequências e Mitigações
- **Positivas:** descoberta imediata da opção no fluxo mais comum do dia a dia, explicação clara quando indisponível e preservação total das regras de negócio do backend.
- **Custo:** atualização pontual dos 3 testes de UI que validavam o posicionamento antigo (`task012_auto_match_ui.test.tsx`, `task014_prefill_and_uniqueness_ui.test.tsx`, `task015_ui.test.tsx`).
- **Mitigação:** todos os 3 pontos foram mapeados na seção 7.2 de [TASK-018-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-018-architecture.md).

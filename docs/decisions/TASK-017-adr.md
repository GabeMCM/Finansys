# Architecture Decision Records — TASK-017

- **Task:** [TASK-017](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-017.md)
- **Requisitos:** [TASK-017-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-017-requirements.md)
- **Arquitetura:** [TASK-017-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-017-architecture.md)
- **Data:** 2026-12-24
- **Status:** Aprovado pelo PO em 2026-12-25 (`APPROVED`)

---

## ADR-045 — Novo Status `IGNORED` em `financial_entries` (Separado de `CANCELLED`)

### Contexto
Até a `TASK-016`, `financial_entries.status` suportava apenas `PLANNED`, `PENDING`, `PARTIALLY_SETTLED`, `SETTLED` e `CANCELLED` ([0001_initial_foundation.sql](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0001_initial_foundation.sql#L259-L260)). Quando uma despesa ou receita prevista não ocorria em um mês específico, o usuário precisava cancelar definitivamente (`CANCELLED` — irreversível, com motivo obrigatório e indisponível para `OPERATOR`) ou excluir o registro (permitindo que a reconciliação de recorrências o recriasse). O PO aprovou `PD-01 = A` e `PD-04 = A`.

### Decisão Adotada
1. Adicionar o valor **`IGNORED`** ao domínio de `financial_entries.status` (e `EntryStatusSchema`/`EffectiveEntryStatusSchema`), estritamente distinto de `CANCELLED`.
2. Adicionar 4 colunas anuláveis em `financial_entries` na migração aditiva `0012_task017_ignored_entry_status.sql`: `ignored_at`, `ignored_by_user_id`, `ignored_reason` e `status_before_ignore` (`IN ('PLANNED', 'PENDING')`), com constraint de consistência `financial_entries_ignored_consistency_chk`.
3. Ao restaurar (`POST /entries/:entryId/restore`), limpar as 4 colunas e registrar o estado anterior completo em `audit_logs` (`ENTRY_RESTORED.beforeState`), mantendo invariante espelhada à de `cancelled_*`.
4. Atualizar os **5 índices parciais SQL** (`entries_ctx_cost_comp_idx`, `entries_idx_base_entry_idx`, `entries_idx_base_rule_comp_idx`, `entries_idx_base_cat_comp_idx`, `entries_subcat_month_lookup_idx`) para `status NOT IN ('CANCELLED', 'IGNORED')`, mantendo `entries_rec_idemp_uq` **sem** filtro de status.
5. Atualizar integralmente todos os filtros `status <> 'CANCELLED'` / `ne(status, 'CANCELLED')` em `ledger`, `reporting`, `planning` e `organization` (incluindo os 4 pontos em `organization-service.ts`).
6. Preservar as **35 tabelas RLS** existentes sem alterações de policies ou grants.

### Alternativas Consideradas e Motivo do Descarte
- **Reutilizar `CANCELLED` com flag booleana `is_ignored` (`PD-01 = B`):** Teria menor custo imediato de filtros, porém misturaria no mesmo estado conceitual encerramentos definitivos e exceções reversíveis de um mês, dificultando auditoria, filtros, badges neutros, relatórios e futuras regras de governança. Descartada conforme decisão do PO.
- **Criar tabela separada `ignored_forecast_markers` (excluindo `financial_entries`):** Descartada porque exigiria remover o registro original (perdendo histórico do valor previsto, vínculo direto e compatibilidade com restauração instantânea) e complicaria `existingKeys` de fluxo de caixa e indexação.

### Consequências e Mitigações
- **Positivas:** semântica cristalina (`Ignorada` vs. `Cancelada`), trilha de auditoria separada (`ENTRY_IGNORED` / `ENTRY_RESTORED`), filtragem dedicada e restauração determinística.
- **Risco:** algum leitor legado esquecer de filtrar `IGNORED`, fazendo previsão ignorada vazar em relatório/cálculo.
- **Mitigação:** inventário linha-a-linha concluído na seção 6.1 de `TASK-017-architecture.md` + suíte de testes de integração inserindo uma linha `IGNORED` e validando contribuição `0n` em todos os módulos.

---

## ADR-046 — Permissão Granular `entry:ignore` para `OPERATOR` e Restrição de Parcelas `COMMITMENT`

### Contexto
Em [permissions.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/permissions.ts#L111-L127), `OPERATOR` possui `entry:read`, `entry:create`, `entry:update` e `entry:settle`, mas **não** possui `entry:cancel`. Hoje, `entry:cancel` protege simultaneamente `POST /entries/:entryId/cancel` e `DELETE /entries/:entryId` ([ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts#L2231)). O PO aprovou `PD-06 = B` (liberar ignorar/restaurar também para `OPERATOR`) e `PD-05 = A` (parcelas de compromisso seguem o fluxo do compromisso).

### Decisão Adotada
1. Criar a permissão escopada por contexto **`entry:ignore`** em `PERMISSION_CODES` e incluí-la nos templates `OWNER`, `MANAGER` e `OPERATOR` (nunca em `VIEWER`).
2. Fazer **backfill idempotente** em `membership_context_permissions` dentro da migração `0012` para todos os vínculos `MANAGER`/`OPERATOR` com `entry:settle` ou `entry:cancel`, e para vínculos `CUSTOM` que já possuam `entry:cancel`.
3. Exigir `entry:ignore` em `POST /entries/:entryId/ignore` e `POST /entries/:entryId/restore`, mantendo `entry:cancel` exclusivo para cancelamento definitivo e exclusão física (`DELETE /entries/:entryId`).
4. Expor `entry:ignore` em `TeamPermissionsPage.tsx` para concessão/revogação granular em perfis `CUSTOM` e outros.
5. Em `ignoreEntry`, **bloquear** parcelas de compromisso (`originType === 'COMMITMENT' || commitmentId !== null`) com `422 BUSINESS_RULE_VIOLATION`, direcionando o usuário aos fluxos de **Renegociar** ou **Cancelar compromisso**. Defensivamente, manter `IGNORED` excluído nas agregações de `commitment-service.ts` e `cycle-suggestion-engine.ts`.

### Alternativas Consideradas e Motivo do Descarte
- **Conceder `entry:cancel` ao `OPERATOR`:** Descartada por grave quebra de segregação de funções — permitiria que operadores cancelassem definitivamente lançamentos e executassem `DELETE` físico.
- **Autorizar `ignore`/`restore` verificando `role === 'OPERATOR'` hardcoded no serviço:** Descartada porque quebra o modelo declarativo baseado em `membership_context_permissions` e impede revogação ou atribuição para perfis `CUSTOM`.
- **Liberar ignorar parcela individual de `COMMITMENT` com alerta:** Mantida como evolução futura opcional; por ora o PO priorizou seguir o fluxo contratual do compromisso (`PD-05 = A`), e o custo de ligar essa opção posteriormente será mínimo graças ao tratamento defensivo já previsto em `commitment-service.ts`.

### Consequências e Mitigações
- **Positivas:** `OPERATOR` ganha autonomia para limpar previsões do dia a dia (inclusive ocorrências em `RecurrencesPage`), sem poder excluir nem cancelar definitivamente; revogação granular suportada.
- **Risco:** conflito de interesse (operador esconder conta a pagar/receber).
- **Mitigação:** toda ação grava trilha imutável em `audit_logs` (autor, data, estado anterior, motivo), `OPERATOR` continua bloqueado em anos `CLOSED` (`cycle:override_closed`), e gestores sempre enxergam `ignoredSummary` discreto no Painel do Perfil e o toggle em `Lançamentos & Extrato`.

---

## ADR-047 — Endpoint Aditivo `ignored-summary` e Visibilidade Padrão `includeIgnored = false`

### Contexto
O PO aprovou `PD-02 = A` (excluir previsões ignoradas do `Previsto` do mês e exibir resumo discreto de quantidade e soma ignorada) e `PD-07 = A1 + B1` (ocultar ignoradas por padrão na tabela de `Lançamentos & Extrato`, com filtro/toggle dedicado). Hoje, `GET /contexts/:contextId/reports/planned-vs-actual` retorna diretamente um array no envelope padrão `jsonSuccess` (`{ data: PlannedVsActualRowDto[], meta: { requestId, warnings } }`) definido em [envelope.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/shared/http/envelope.ts).

### Decisão Adotada
1. **Preservar o contrato de `GET /contexts/:contextId/reports/planned-vs-actual`:** manter `data: PlannedVsActualRowDto[]` inalterado (apenas passando a excluir `IGNORED` da agregação), evitando qualquer breaking change para consumidores e testes existentes (`OverviewPage`, `reserves_ui.test.tsx`, `task015_ui.test.tsx`).
2. **Criar endpoint aditivo `GET /contexts/:contextId/entries/ignored-summary`:** aceita os filtros de período/categoria/busca e `dreEligibleOnly` (`boolean`), retorna `{ totalCount, byCurrency: [{ currencyCode, count, totalPlannedMinor }] }` calculado com aritmética exata `BigInt` agrupada por moeda (nunca somando moedas distintas).
3. **Adicionar `includeIgnored` (default `false`) em `GET /contexts/:contextId/entries`:** quando `query.status` não é informado e `includeIgnored` é `false`, oculta `IGNORED`. Quando `query.status` inclui `"IGNORED"` explicitamente, retorna os registros ignorados mesmo com `includeIgnored = false`.
4. **Manter `OverviewPage.tsx` com escopo `B1` + botão `Ignorar`:** não adicionar `PLANNED` futuro na lista compacta; exibir botão discreto `Ignorar` nas linhas elegíveis de *"Pendências e vencimentos do mês"*, mais rodapé discreto sob *"Planejado vs. Realizado"* com deep link para `/ledger?status=IGNORED&...`.

### Alternativas Consideradas e Motivo do Descarte
- **Alterar `planned-vs-actual` para retornar `{ rows, ignoredSummary }`:** Descartada por quebrar compatibilidade retroativa com clientes/testes existentes que esperam um array em `data`.
- **Estender `envelope.ts` (`meta.ignoredSummary`) especificamente para um endpoint:** Descartada por acoplar o envelope HTTP genérico a um conceito de domínio de `ledger`.

### Consequências e Mitigações
- **Positivas:** zero breaking change em relatórios; `LedgerPage` reutiliza exatamente o mesmo endpoint para exibir a contagem real no toggle `Mostrar ignoradas (N)` independentemente da paginação.
- **Custo:** 1 requisição `GET` leve adicional em paralelo no carregamento de `OverviewPage` e `LedgerPage` (mitigado pelo índice parcial `entries_ctx_due_status_idx` / `entries_ctx_comp_idx`).

---

## ADR-048 — Proteção de Recorrências Ignoradas Pós-Mudança de Calendário e Restauração Segura

### Contexto
A proteção atual contra recriação de ocorrências em recorrências depende do índice único `entries_rec_idemp_uq (recurrence_rule_id, recurrence_occurrence_key)` ([0001_initial_foundation.sql:286-288](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0001_initial_foundation.sql#L286-L288)). Entretanto, se o usuário ignorar uma ocorrência mensal (ex.: `nominalDay = 10`, chave `2026-04-10`) e posteriormente alterar o calendário da regra para `nominalDay = 15` (nova chave `2026-04-15`), nem `entries_rec_idemp_uq` nem `findSubcategoryMonthConflictInTx` (que exclui `IGNORED`) impediriam a recriação de abril (`RF-004`). Além disso, ao restaurar uma previsão ignorada (`PD-04 = A`), é necessário proteger a unicidade mensal e manter valores de despesas indexadas coerentes.

### Decisão Adotada
1. **Guarda `shouldSkipSlotDueToIgnoredOccurrence` em domínio puro (`recurrence-calculator.ts`):**
   - Qualquer frequência: pula se houver `IGNORED` da mesma regra com mesma `occurrenceKey`.
   - Frequências **não sub-mensais** (`MONTHLY`, `QUARTERLY`, `SEMI_ANNUAL`, `ANNUAL`, `CUSTOM >= 28d/4w/1m`): pula se houver `IGNORED` da mesma regra no mesmo mês `YYYY-MM` de `competenceDate`, independentemente de `nominalDay` ou `allowMultipleMonthlyEntries`.
   - Frequência `SEMI_MONTHLY`: pula se houver `IGNORED` da mesma regra no mesmo `YYYY-MM` e mesma quinzena (`<= 15` vs. `> 15`).
   - Frequências sub-mensais (`DAILY`, `WEEKLY`, `BIWEEKLY_14D`): protege por `occurrenceKey` exata (não suprime as demais ocorrências do mês).
   - Aplicada igualmente em `RecurrenceService.generateForRangeInTx`, `RecurrenceReconciliationService` (dry-run) e `ReportingService` (projeção virtual do Fluxo de Caixa).
2. **Restauração determinística (`restoreEntry`):**
   - `MANUAL` e `RECONCILIATION`: restauram exatamente `status_before_ignore` (não alteram indevidamente previsão manual vencida para `PENDING`, preservando `ADR-043` / `PD-05 = A`).
   - `RECURRENCE` e `COMMITMENT`: se `status_before_ignore === 'PLANNED'` e `dueDate <= computeOperationalWindowEnd(today, committedHorizonMode)`, restauram diretamente como `PENDING` (coerente com `OperationalWindowJob`).
   - Em todos os casos, `assertSubcategoryMonthlySlotAvailableInTx` serializa concorrência via `pg_advisory_xact_lock`.
   - **Cascata dupla:** restaurar `INCOME` recalcula despesas indexadas vinculadas; restaurar uma `EXPENSE` com `amountMode = 'PERCENTAGE_OF_REVENUE'` recalcula imediatamente sua própria base e `plannedAmountMinor` antes de concluir a transação.
3. **Concorrência de duplo clique:** suportar `Idempotency-Key` opcional em `/ignore` e `/restore` + `SELECT ... FOR UPDATE` em `financial_entries`, retornando `409 CONFLICTING_STATE` em requisições concorrentes com chaves distintas — zero auditoria duplicada e zero cascata repetida.

### Alternativas Consideradas e Motivo do Descarte
- **Restringir todas as frequências por mês inteiro (`YYYY-MM`):** Descartada porque ignorar 1 ocorrência semanal bloquearia indevidamente as outras 3 semanas do mês.
- **Sempre restaurar como `PENDING`:** Descartada porque uma previsão manual `PLANNED` vencida voltaria comprometendo o `Saldo Livre` do usuário mesmo sem nunca ter sido confirmada (`PD-05 = A` da `TASK-015`).
- **Não recalcular despesa indexada ao restaurá-la:** Descartada porque enquanto esteve `IGNORED` ela foi pulada por `recalculateForRevenueMutationInTx`, podendo ressuscitar com valor obsoleto se a receita base tiver mudado nesse intervalo.

### Consequências e Mitigações
- **Positivas:** elimina integralmente a recriação fantasma pós-mudança de calendário, alinha dry-run de reconciliação com geração real e projeção virtual de fluxo de caixa, e previne valores obsoletos após restauração de despesas indexadas.
- **Custo:** 1 consulta adicional leve filtrando `status = 'IGNORED'` por `recurrence_rule_id` no intervalo gerado (apoiada pelo índice parcial `entries_ctx_rec_ignored_idx`).
- **Consequência de borda aceita:** em regras `WEEKLY`/`BIWEEKLY_14D`/`DAILY`, se o usuário alterar o dia da semana/âncora após ignorar uma ocorrência específica, a nova data terá outra `occurrenceKey` e poderá gerar uma ocorrência nova naquele dia; essa escolha evita suprimir semanas válidas do mês e fica documentada para QA.

## Registro de aprovação da retomada

2026-12-25 — O PO confirmou nesta conversa: “Confirmo, pode continuar”, em resposta à aprovação das arquiteturas TASK-016/017, direção visual TASK-016 e correções descritas nos pareceres de revisão. Escopo aprovado: corrigir Escape, justificativa de restauração e invariante no banco, seguido de QA e revisão independente. Publicação exige decisão separada.

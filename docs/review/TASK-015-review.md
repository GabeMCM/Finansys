---
task_id: TASK-015
status: "APPROVED"
reviewer: "code-reviewer"
date: "2026-12-17"
summary: "Re-verificação independente confirmou a resolução integral de ALTO-01, MÉDIO-01, MÉDIO-02 e BAIXO-01. Segurança/RLS, integridade BigInt, aderência às decisões PD-01..PD-05=A e linguagem 100% humana na UI aprovados sem ressalvas."
---

# Parecer Independente de Code Review — TASK-015

- **Demanda:** `TASK-015` — Materialização Confiável de Recorrências (`BUG-01`), Classificação/Visibilidade de Atrasadas (`BUG-02` / `PD-05 = A`) e Subcategorias Não Únicas (`FEAT-01` / `PD-01..PD-04 = A`)
- **Documentos de Referência:**
  - [TASK-015-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-015-requirements.md)
  - [TASK-015-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-015-architecture.md)
  - [TASK-015-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-015-adr.md)
  - [TASK-015-qa-report.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/qa/TASK-015-qa-report.md)
- **Veredicto Final:** **`APPROVED`**

---

## 1. Resumo Executivo da Re-Verificação

Na 1ª rodada de revisão (`CHANGES_REQUESTED`), foram apontados 1 defeito de severidade ALTA (`ALTO-01`), 2 apontamentos MÉDIOS (`MÉDIO-01`, `MÉDIO-02`) e 3 ajustes BAIXOS (`BAIXO-01`).

Na 2ª rodada, a inspeção direta dos arquivos alterados e a execução independente das verificações de compilação, lint, formatação e testes comprovaram que **todos os apontamentos foram corrigidos adequadamente e sem regressões**, liberando a entrega.

### Evidências de Execução Executadas pelo Code Reviewer (Pós-Correções)
- `deno task check && deno task lint && deno task fmt:check`: **PASS** (`164` arquivos no lint, `178` arquivos no fmt, código de saída `0`).
- `deno test -A apps/api/tests/task015_recurrence_overdue_and_multi_subcategory_test.ts apps/api/tests/balance_calculator_test.ts apps/api/tests/reserves_domain_test.ts packages/contracts/tests/contracts_test.ts`: **PASS** (`23 passed (5 steps), 0 failed`).
- `cd apps/web && ./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/vitest run src/__tests__/task015_ui.test.tsx`: **PASS** (`1 test file passed, 9 tests passed`, código de saída `0`).

---

## 2. Verificação da Resolução dos Apontamentos

| ID | Severidade | Correção Verificada & Evidência Exata | Status |
| :--- | :---: | :--- | :---: |
| **`ALTO-01`** | Alto | Em [recurrence-service.ts#L2348-L2407](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/recurrence-service.ts#L2348-L2407) e [L2518-L2523](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/recurrence-service.ts#L2518-L2523) (`generateForRangeInTx`), entradas já existentes pertencentes à própria regra (`existingConflict.recurrenceRuleId === rule.id`) agora incrementam `skippedSelfExistingCount`, enquanto apenas conflitos reais com terceiros ou colisões no lote (`seenMonthsInBatch`) incrementam `skippedOccupiedCount` (`skippedConflictCount`). Validado em [task015_recurrence_overdue_and_multi_subcategory_test.ts#L243-L374](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/tests/task015_recurrence_overdue_and_multi_subcategory_test.ts#L243-L374) tanto para edição estrutural `nominalDay: 2` (`skippedConflictCount === 0`) quanto para conflito real em `2026-11` (`skippedConflictCount === 1`). | **RESOLVIDO** |
| **`MÉDIO-01`** | Médio | Em [QuickEntryDrawer.tsx#L959-L1039](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L959-L1039) e [L2724-L2814](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L2724-L2814), ao selecionar ou alternar para `"Ainda vou pagar / receber"` em subcategoria não única com `OPEN_FORECAST`, o formulário mantém `Valor` (`null`), observações e vencimento (`TODAY`) limpos, exibindo a previsão aberta apenas como referência discreta (`"Previsão em aberto neste mês"`) e restaurando o valor previsto caso o usuário retorne para `"Sim, já paguei"` no modo `MATCH`. Coberto pelo 9º teste em [task015_ui.test.tsx#L1276-L1420](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/__tests__/task015_ui.test.tsx#L1276-L1420). | **RESOLVIDO** |
| **`MÉDIO-02`** | Médio | [TASK-015-architecture.md#L429-L431](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-015-architecture.md#L429-L431), [L558](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-015-architecture.md#L558) e [TASK-015-adr.md#L93](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-015-adr.md#L93) alinhados integralmente à decisão aprovada `PD-01 = A` (reversão `true -> false` preserva 100% do histórico de `financial_entries`, bloqueando apenas regras de recorrência `ACTIVE` incompatíveis). | **RESOLVIDO** |
| **`BAIXO-01`** | Baixo | Textos humanos alinhados em [RecurrenceRuleDrawer.tsx#L452](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/planning/RecurrenceRuleDrawer.tsx#L452), [QuickEntryDrawer.tsx#L2219](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/QuickEntryDrawer.tsx#L2219) e [RecurrencesPage.tsx#L436](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/planning/RecurrencesPage.tsx#L436) (`"já estão em dia nos ciclos ativos"`). | **RESOLVIDO** |

---

## 3. Checklist Final de Conformidade

| Pilar Auditado | Arquivos Verificados | Parecer |
| :--- | :--- | :--- |
| **Segurança, Multi-Tenant / RLS, Advisory Lock & Permissões** | `planning.routes.ts`, `recurrence-reconciliation-service.ts`, `advisory-lock.ts`, `main.ts`, `reconcile-recurrences.ts`, `organization-service.ts`, `subcategory-uniqueness.ts`, `ledger-service.ts`, `reserve-service.ts`, `0011_task015_multiple_monthly_subcategories.sql` | **APROVADO.** Isolamento estrito por `organizationId`/`contextId`, RLS fail-closed via `uow.withTenant`, checagens de permissão (`recurrence:manage`, `category:manage`, `entry:create`/`entry:update`/`entry:settle`), `RECURRENCE_RECONCILIATION_LOCK_ID = 4842901003n` com `ADMIN_DATABASE_URL`, SQL parametrizado e preservação das 35 tabelas RLS. |
| **Integridade Financeira (`BigInt`, Histórico, `CANCELLED`, `SETTLED`, Overrides)** | `recurrence-service.ts`, `annual-cycle-service.ts`, `balance-summary-service.ts`, `four-balances-calculator.ts`, `balance-calculator.ts`, `classification-prefill-queries.ts`, `commitment-service.ts` | **APROVADO.** Aritmética 100% em `BigInt`, proteção integral contra recriação de `CANCELLED` (`entries_rec_idemp_uq`), preservação de ciclos `CLOSED`, `SETTLED` e `isRecurrenceOverride` em `propagateRuleChangesToOpenEntriesInTx`, e contagem exata de `skippedConflictCount`. |
| **Decisões PO (`PD-01`..`PD-05 = A`)** | `organization-service.ts`, `ledger.ts` (contracts), `ledger-service.ts`, `classification-prefill-queries.ts`, `recurrence-service.ts`, `four-balances-calculator.ts`, `balance-summary-service.ts`, `OverviewPage.tsx`, `QuickEntryDrawer.tsx`, `CategoryFormDrawer.tsx` | **APROVADO.** Código, contratos e documentação 100% alinhados às 5 decisões aprovadas (`PD-01`..`PD-05 = A`). |
| **Linguagem 100% Humana & Regressões UI** | `OverviewPage.tsx`, `QuickEntryDrawer.tsx`, `EditEntryModal.tsx`, `CategoryFormDrawer.tsx`, `CategoriesPage.tsx`, `InlineCategoryCreatePopover.tsx`, `RecurrenceRuleDrawer.tsx`, `RecurrencesPage.tsx`, `CommitmentDrawer.tsx`, `helpCatalog.ts`, `humanizeError.ts` | **APROVADO.** Zero termos técnicos vazados para interface, remoção da duplicação de `computeEffectiveEntryStatus`, e busca integral no `OverviewPage.tsx` sem `.slice(0, 8)`. |

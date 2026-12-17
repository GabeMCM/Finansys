# Relatório de Garantia de Qualidade (QA) — TASK-015

- **ID da Tarefa:** `TASK-015`
- **Escopo:** Materialização Confiável de Recorrências (`BUG-01`), Classificação e Visibilidade Integral de Contas Atrasadas no Painel do Perfil (`BUG-02` / `PD-05 = A`) e Subcategorias Não Únicas com Múltiplos Lançamentos no Mês (`FEAT-01` / `PD-01..PD-04 = A`)
- **Especificação de Requisitos:** [TASK-015-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-015-requirements.md)
- **Arquitetura Técnica:** [TASK-015-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-015-architecture.md)
- **ADRs Associadas:** [TASK-015-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-015-adr.md)
- **Data da Validação:** 2026-12-17
- **Status Final:** **APROVADO (`SUCCESS`)**

---

## 1. Resumo Executivo

A validação completa de QA para a `TASK-015` foi concluída com **100% de aprovação** em todas as suítes de backend (Deno + PostgreSQL 18 + Drizzle + RLS) e frontend (TypeScript, Vite production build e Vitest + React Testing Library), após complementação de cobertura automatizada para garantir rastreabilidade explícita de todos os **11 cenários Gherkin** definidos em [TASK-015-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-015-requirements.md).

- **Nenhuma alteração em código de produção** foi realizada pelo QA.
- **Complementos de QA adicionados apenas em suítes de teste:**
  - Backend: [task015_recurrence_overdue_and_multi_subcategory_test.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/tests/task015_recurrence_overdue_and_multi_subcategory_test.ts) (adicionado step 5 cobrindo criação de ciclo ativo pós-regra, proteção de ciclo `2025` `CLOSED`, preservação de exclusão manual passada em edição simples, `calendarChanged`, `pause`/`resume`, `PATCH /entries/:id` entre subcategorias e recorrência `DAILY`).
  - Frontend: [task015_ui.test.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/__tests__/task015_ui.test.tsx) (adicionados 3 testes cobrindo `OverviewPage` com Despesa + Receita atrasadas de meses anteriores e botões `Pagar`/`Receber`, filtro `Atrasado` na `LedgerPage` exibindo `PLANNED` vencida, marcador `Vencida` + lançamento complementar normal no `QuickEntryDrawer` e edição `true -> false` com tratamento inline de `422` em `CategoriesPage`).

---

## 2. Matriz de Cobertura dos 11 Cenários Gherkin & Decisões de Produto

| Cenário / Frente | Descrição & Decisão (`PD`) | Camadas Validadas & Evidências | Status |
| :--- | :--- | :--- | :---: |
| **Cenário 01 (`BUG-01`)** | Edição de regra ativa (`startDate` retroativo `16/12 -> 01/12`, `calendarChanged`, regras sem lançamentos) materializa `12/2026`, informa `generatedCount = 1`, exibe `Atrasado`, preserva `CANCELLED` e não recria passado excluído manualmente em edição apenas de valor; `RecurrenceRuleDrawer` exibe aviso preventivo quando `startDate > nominalDay` e toast pós-edição com ocorrências geradas; `pause` -> `resume` materializa faltantes. | Backend E2E (`task015_recurrence_overdue_and_multi_subcategory_test.ts` steps 1 e 5) + UI (`task015_ui.test.tsx` teste 5). | **PASS** |
| **Cenário 02 (`BUG-01`)** | Criação de ciclo anual `ACTIVE` após regra já cadastrada (`createAnnualCycle`) e ativação de ciclo em planejamento (`confirmCloseCycle` inclusive com regra criada após `prepareClosure`, respeitando regras `EXCLUDED`) materializam todas as ocorrências devidas sem duplicidade. | Backend E2E (`task015_recurrence_overdue_and_multi_subcategory_test.ts` steps 4 e 5). | **PASS** |
| **Cenário 03 (`BUG-01`)** | `RecurrenceReconciliationService` (CLI `--dry-run`, execução real, endpoint `POST /contexts/:contextId/recurrences/reconcile` e boot em `main.ts` com `RECURRENCE_RECONCILIATION_LOCK_ID`) materializa regras ativas sem ocorrências de forma idempotente, preserva ocorrências `CANCELLED` e nunca insere/altera lançamentos em ciclo `CLOSED` (`2025` / `2026` após fechamento). | Backend E2E (`task015_recurrence_overdue_and_multi_subcategory_test.ts` steps 4 e 5) + inspeção de `main.ts` e `reconcile-recurrences.ts`. | **PASS** |
| **Cenário 04 (`BUG-02`)** | `OverviewPage` exibe no topo despesas (`Moradia · Aluguel`, `10/11`) e receitas (`Receitas · Consultoria`, `25/11`) atrasadas de meses anteriores com selo `Atrasado`, data original (`Venc. DD/MM/AAAA`), botões 1-clique `Pagar`/`Receber` e sem incluir receitas no `Saldo Comprometido`. | UI (`task015_ui.test.tsx` testes 1 e 6). | **PASS** |
| **Cenário 05 (`BUG-02`, `PD-05 = A`)** | Previsões (`PLANNED`) vencidas assumem `effectiveStatus = "OVERDUE"` em `computeEffectiveEntryStatus`, aparecem em `status=OVERDUE` (e ficam fora de `status=PLANNED`), geram alerta `ENTRY_OVERDUE` no Dashboard, exibem selo `Atrasado` na `OverviewPage`/`LedgerPage` e marcador `Vencida` no `QuickEntryDrawer`. Conforme `PD-05 = A`, apenas `PLANNED` vencidos de `RECURRENCE`/`COMMITMENT` compõem `Saldo Comprometido`; `MANUAL` `PLANNED` vencido não trava `Saldo Livre`. | Unitário (`balance_calculator_test.ts`, `reserves_domain_test.ts`) + Backend E2E (`task015_recurrence_overdue_and_multi_subcategory_test.ts` step 2) + UI (`task015_ui.test.tsx` testes 1, 6 e 7). | **PASS** |
| **Cenário 06 (`BUG-02`)** | `OverviewPage` carrega todas as páginas (`pageSize=100`, sem `from`/`to` para `OVERDUE`), remove truncamento `.slice(0, 8)`, mantém todas as atrasadas visíveis no topo ordenadas da mais antiga para a mais recente, indica contagem no cabeçalho e oferece expansão explícita (`Ver todas as X pendências` / `Recolher`) para itens a vencer excedentes. | UI (`task015_ui.test.tsx` teste 1). | **PASS** |
| **Cenário 07 (`FEAT-01`, `PD-01 = A`)** | `CategoryFormDrawer` e `InlineCategoryCreatePopover` exibem `"Permitir vários lançamentos no mesmo mês"` apenas para subcategorias (nunca para categoria raiz, rejeitada com `422` no backend); subcategorias existentes e novas nascem únicas (`false`) por padrão; subcategorias marcadas exibem badge `"Vários no mês"` em `CategoriesPage`. | Contracts (`contracts_test.ts`) + Backend E2E (`task015_recurrence_overdue_and_multi_subcategory_test.ts` step 3) + UI (`task015_ui.test.tsx` testes 2 e 8). | **PASS** |
| **Cenário 08 (`FEAT-01`, `PD-02 = A`, `PD-03 = A`)** | Em subcategoria não única já quitada no mês (`HISTORY_SUGGESTION`), `classification-prefill` não retorna `SUBCATEGORY_OCCUPIED`, envia `monthActivitySummary` (contagem e total pago) e `suggestedAmountMinor = 0`; `QuickEntryDrawer` exibe o banner resumo discreto, pré-preenche conta/forma de pagamento mantendo **Valor limpo** com dica do último valor e permite múltiplos lançamentos no mesmo mês (normais e `isUnplannedExtra = true`). | Backend E2E (`task015_recurrence_overdue_and_multi_subcategory_test.ts` step 3) + UI (`task015_ui.test.tsx` teste 4). | **PASS** |
| **Cenário 09 (`FEAT-01`, `PD-02 = A`)** | Em subcategoria não única com previsão em aberto (`OPEN_FORECAST`), `QuickEntryDrawer` oferece escolha explícita entre `"Dar baixa nesta previsão existente"` e `"Registrar novo lançamento complementar neste mês"`; ao escolher complementar normal, cria novo lançamento com `plannedAmountMinor` igual ao valor digitado (sem `isUnplannedExtra` e sem `matchPendingEntryId`) preservando a previsão original em aberto; também suporta marcar `"Lançamento extra não previsto"` (`plannedAmountMinor = 0`, `isUnplannedExtra = true`). | Backend E2E (`task015_recurrence_overdue_and_multi_subcategory_test.ts` step 3) + UI (`task015_ui.test.tsx` testes 3 e 7). | **PASS** |
| **Cenário 10 (`FEAT-01`, `PD-01 = A`)** | Subcategorias únicas (`allowMultipleMonthlyEntries = false`) mantêm integralmente bloqueio atômico contra duplicidade (`422 SUBCATEGORY_MONTHLY_ENTRY_EXISTS` e `SUBCATEGORY_OCCUPIED`) e auto-preenchimento completo de Valor, Conta, Forma de pagamento e Centro de custo em `OPEN_FORECAST`. | Backend E2E (`task014_prefill_and_uniqueness_test.ts`, `task015_recurrence_overdue_and_multi_subcategory_test.ts` step 3) + UI (`task014_prefill_and_uniqueness_ui.test.tsx`). | **PASS** |
| **Cenário 11 (`FEAT-01`, `PD-01 = A`, `PD-04 = A`)** | Recorrências `DAILY`, `WEEKLY` e parcelamento `BIWEEKLY_14D` são liberadas e materializam todas as ocorrências em subcategorias não únicas; `PATCH /entries/:id` move lançamento livremente para subcategoria não única já ocupada (e bloqueia em única ocupada); reversão `true -> false` preserva integralmente histórico existente sem apagar registros e bloqueia novos lançamentos duplicados (`422 SUBCATEGORY_MONTHLY_ENTRY_EXISTS`), ou bloqueia a própria reversão (`422 SUBCATEGORY_RECURRENCE_CONFLICT`) se houver regra sub-mensal ativa; erro `422` é exibido inline em `CategoryFormDrawer` sem fechar o drawer. | Backend E2E (`task015_recurrence_overdue_and_multi_subcategory_test.ts` steps 3, 4 e 5) + UI (`task015_ui.test.tsx` testes 5 e 8). | **PASS** |

---

## 3. Verificações Adicionais de Qualidade, Migração e Linguagem Humana (`RNF-085`..`RNF-089`)

- **Migration SQL (`RNF-085`, ADR-044):** [0011_task015_multiple_monthly_subcategories.sql](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0011_task015_multiple_monthly_subcategories.sql) adiciona apenas a coluna `allow_multiple_monthly_entries BOOLEAN NOT NULL DEFAULT FALSE` em `categories`, preservando todas as subcategorias existentes como únicas por padrão e mantendo a contagem de tabelas RLS.
- **Linguagem 100% Humana (`RNF-089`, `RF-143.4`):** Inspeção em [helpCatalog.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/help/helpCatalog.ts), [humanizeError.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/errors/humanizeError.ts), [CategoryFormDrawer.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/settings/CategoryFormDrawer.tsx) e [OverviewPage.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/overview/OverviewPage.tsx) confirmou ausência de termos técnicos expostos ao usuário final e presença dos tópicos de ajuda `?` atualizados (`category.allowMultipleMonthlyEntries`, `entry.matchPendingOrExtra`, `entry.subcategoryMonthlyUniqueness`).

---

## 4. Evidências Reais de Execução (Pós-Edição Final)

### 4.1. Backend (`deno task check`, `lint`, `fmt:check`, `test`)

Comando executado na raiz `/home/capgestec/projetos/Controle_Financeiro`:

```bash
deno task check && deno task lint && deno task fmt:check && deno task test
```

Resultados observados (código de saída `0`):

```text
Task check deno check packages/money/src/index.ts packages/money/tests/*.ts packages/contracts/src/index.ts packages/contracts/tests/*.ts apps/api/src/main.ts apps/api/src/app.ts apps/api/src/cli/emergency-reset.ts apps/api/src/cli/reconcile-recurrences.ts apps/api/tests/*.ts
Task lint deno lint packages apps/api
Checked 164 files
Task fmt:check deno fmt --check packages apps/api
Checked 178 files
Task test deno test -A packages/money/tests packages/contracts/tests apps/api/tests
...
running 1 test from ./apps/api/tests/task015_recurrence_overdue_and_multi_subcategory_test.ts
TASK-015 (BUG-01, BUG-02 PD-05=A, FEAT-01 PD-01..04=A) E2E Backend Integration ...
  BUG-01: updateRecurrence materializa ocorrências faltantes ao recuar startDate (caso aline / Mesada) e preserva CANCELLED e hard-deleted passados ... ok (431ms)
  BUG-02 & PD-05=A: PLANNED vencido vira OVERDUE em listEntries, Dashboard alerts e BalanceSummary (só RECURRENCE/COMMITMENT compromete saldo) ... ok (457ms)
  FEAT-01: Subcategorias múltiplas, isUnplannedExtra, prefill sem valor (PD-03=A), merge e reversão preservando histórico (PD-01=A) ... ok (585ms)
  BUG-01 + PD-04=A: Reconciliador (CLI --dry-run + endpoint + idempotência), confirmCloseCycle e recorrências semanais/quinzenais no ciclo 2027 ... ok (1s)
  QA Complemento BUG-01 & FEAT-01: Ciclo criado pós-regra, ciclo 2025 CLOSED intocado, calendarChanged, resume, PATCH /entries e DAILY ... ok (608ms)
TASK-015 (BUG-01, BUG-02 PD-05=A, FEAT-01 PD-01..04=A) E2E Backend Integration ... ok (7s)

ok | 90 passed (102 steps) | 0 failed (2m33s)
```

### 4.2. Frontend (`tsc`, `vite build`, `vitest run`)

Comando executado em `/home/capgestec/projetos/Controle_Financeiro/apps/web`:

```bash
./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/tsc -b && ./node_modules/.bin/vite build && ./node_modules/.bin/vitest run
```

Resultados observados (código de saída `0`):

```text
vite v7.3.8 building client environment for production...
✓ 1733 modules transformed.
dist/index.html                     1.25 kB │ gzip:   0.67 kB
dist/assets/index-DgPPmMLm.css     58.12 kB │ gzip:  10.99 kB
dist/assets/index-BeQVqqp7.js   1,564.49 kB │ gzip: 371.80 kB
✓ built in 7.98s

 RUN  v3.2.7 /home/capgestec/projetos/Controle_Financeiro/apps/web
...
 Test Files  19 passed (19)
      Tests  125 passed (125)
   Start at  11:44:44
   Duration  112.78s (transform 4.46s, setup 1.85s, collect 31.78s, tests 57.30s, environment 13.73s, prepare 2.43s)
```

Detalhe da suíte específica `src/__tests__/task015_ui.test.tsx`: **8 passed (8)** (`2195ms`).

---

## 5. Parecer Final

Todos os critérios de aceitação (`Cenário 01` ao `Cenário 11`), decisões de produto aprovadas (`PD-01` a `PD-05 = A`), requisitos não funcionais e verificações de regressão em backend e frontend passaram sem falhas ou pendências.

- **Decisão de QA:** **`SUCCESS` — Aprovado para Code Review / Entrega.**

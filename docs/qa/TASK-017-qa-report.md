# Relatório de Garantia de Qualidade (QA) — TASK-017

- **ID da Tarefa:** `TASK-017`
- **Escopo:** Ignorar Previsões que Não Ocorreram (`IGNORED` distinto de `CANCELLED`, `entry:ignore` em RBAC, `POST /entries/:id/ignore`, `POST /entries/:id/restore`, `GET /contexts/:id/entries/ignored-summary`, `includeIgnored=false` padrão, isolamento de recorrências e mudança de `nominalDay`, unicidade de subcategoria, cascata dupla em despesas indexadas, impacto zero em relatórios/saldos/alertas e integração completa no frontend)
- **Especificação de Requisitos:** [TASK-017-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-017-requirements.md)
- **Arquitetura Técnica:** [TASK-017-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-017-architecture.md)
- **Data da Validação Final:** 2026-12-28 (`2026-12-28T14:54:27-03:00`)
- **Status histórico das rodadas anteriores:** `2026-12-24` (`SUCCESS` inicial / `CHANGES_REQUESTED` na retomada); `2026-12-25` (migração `0013` em [TASK-017-migration-recovery.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/qa/TASK-017-migration-recovery.md))
- **Parecer vigente (Versão Unificada Final):** **`SUCCESS` — Aprovado para Re-revisão Final (ver seção `2026-12-28` ao final)**

---

## 1. Resumo Executivo

A validação completa de QA para a `TASK-017` foi concluída com **100% de aprovação** em todas as camadas: contratos (`@finance/contracts`), banco de dados e migration `0012` em PostgreSQL 18 efêmero com RLS, regras de domínio puras, integração E2E da API backend, compilação TypeScript, build Vite e suíte completa do frontend (`Vitest`).

- **Nenhuma alteração em código de produção** foi realizada pelo QA.
- **Complementos de QA adicionados apenas em suítes de teste** para cobrir explicitamente todas as lacunas identificadas na matriz de requisitos:
  - Backend ([task017_ignore_forecasts_test.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/tests/task017_ignore_forecasts_test.ts)): adicionado **Step 8** validando fluxo HTTP para papel `MANAGER` (`POST /ignore` e `POST /restore`), recusa `422 IMMUTABLE_SETTLED_ENTRY` para lançamento `SETTLED` (liquidado integralmente), concorrência paralela (`Promise.all`) em duplo clique de `ignore` (`1x 200` + `1x 409 CONFLICTING_STATE` e apenas 1 evento `ENTRY_IGNORED` auditado) e corrida paralela `createEntry` vs `restoreEntry` em subcategoria única com `pg_advisory_xact_lock`.
  - Frontend ([task017_ignore_forecasts_ui.test.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/__tests__/task017_ignore_forecasts_ui.test.tsx)): adicionado **teste 7** validando `OverviewPage` deep link `"Ver ignoradas"` (`/ledger?status=IGNORED&...&dateField=competence`), `TeamPermissionsPage` listando `"Ignorar e restaurar previsões em aberto"` (`entry:ignore`) ativo no template `Operador` (com `entry:cancel` desmarcado), `AuditLogPage` traduzindo `ENTRY_IGNORED`, `ENTRY_RESTORED`, `IGNORED` e `statusBeforeIgnore` em português humano, e `humanizeApiError`/`humanizeAuditAction` sem vazamento de códigos técnicos.

---

## 2. Matriz de Cobertura Backend, Migration `0012` e Contratos

| Critério / Regra | Verificação Executada | Evidência | Status |
| :--- | :--- | :--- | :---: |
| **Migration `0012` & RLS** | `35` tabelas com `relrowsecurity = true AND relforcerowsecurity = true` preservadas; 5 índices parciais (`entries_ctx_cost_comp_idx`, `entries_idx_base_entry_idx`, `entries_idx_base_rule_comp_idx`, `entries_idx_base_cat_comp_idx`, `entries_subcat_month_lookup_idx`) recriados com `NOT IN ('CANCELLED', 'IGNORED')`; `entries_rec_idemp_uq` mantido sem filtro de status; `entries_ctx_rec_ignored_idx` criado; `financial_entries_ignored_consistency_chk` rejeita linha `IGNORED` inconsistente; backfill SQL idempotente (`MANAGER`/`OPERATOR` recebem `entry:ignore`, `VIEWER` = `0`). | [0012_task017_ignored_entry_status.sql](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0012_task017_ignored_entry_status.sql), `task017_ignore_forecasts_test.ts` (steps 1 e 2) | **PASS** |
| **Contratos `@finance/contracts`** | Schemas de `EntryStatusSchema` (`IGNORED`), `EffectiveEntryStatusSchema`, `entry:ignore` em `PERMISSION_CODES` / `MANAGER` / `OPERATOR` (ausente em `VIEWER`), `IgnoreEntryRequestSchema`, `RestoreEntryRequestSchema`, `ListEntriesQuerySchema` (`includeIgnored=false` padrão), `IgnoredEntriesSummaryDtoSchema`. | [contracts_test.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/tests/contracts_test.ts) (`14 passed`) | **PASS** |
| **Endpoints HTTP & Idempotência** | `POST /entries/:id/ignore`, `POST /entries/:id/restore`, `GET /contexts/:id/entries/ignored-summary` (multi-moeda em `BigInt`), `GET /contexts/:id/entries` com `includeIgnored=false` por padrão (`includeIgnored=true` e `status=IGNORED` retornam ignoradas). Idempotency-Key (`200` replay sem auditoria duplicada, `409` payload divergente), `409 CONFLICTING_STATE` em duplo ignore ou restore de não ignorada. | `task017_ignore_forecasts_test.ts` (steps 3, 4 e 8) | **PASS** |
| **RBAC `entry:ignore` & Isolamento** | `OWNER`, `MANAGER` e `OPERATOR` podem ignorar e restaurar em ciclo aberto; `OPERATOR` continua bloqueado (`403`) em `POST /entries/:id/cancel` e `DELETE /entries/:id`; `VIEWER` negado (`403`) em `ignore` e `restore`; outro tenant recebe `404` fail-closed. | `task017_ignore_forecasts_test.ts` (steps 2 e 8) | **PASS** |
| **Recusas de Domínio & Imutabilidade (`RN-02`, `RN-10`, `PD-05`)** | Recusa `COMMITMENT` (`422 BUSINESS_RULE_VIOLATION`), `CANCELLED` (`422`), `PARTIALLY_SETTLED` (`422 IMMUTABLE_SETTLED_ENTRY`) e `SETTLED` (`422 IMMUTABLE_SETTLED_ENTRY`); bloqueia `PATCH`, `settle` e `cancel` enquanto `IGNORED`. | `task017_ignore_forecasts_test.ts` (steps 3 e 8) | **PASS** |
| **Ciclo `CLOSED` (`RN-04`)** | `OPERATOR` negado (`422 CLOSED_CYCLE_MODIFICATION_DENIED`); `OWNER` exige `closedCycleOverrideReason >= 5 chars` (`422 CLOSED_CYCLE_JUSTIFICATION_REQUIRED` sem motivo) e audita override em `ignore` e `restore`. | `task017_ignore_forecasts_test.ts` (step 7) | **PASS** |
| **Recorrências & Mudança de `nominalDay` (`RF-004`)** | Ignorar ocorrência de mês específico (`PLANNED` ou `PENDING`) preserva regra `ACTIVE` e demais meses; bloqueia edição de série na ocorrência `IGNORED` (`422`); após alterar `nominalDay` (`10 -> 15`), reconciliação (`--dry-run` CLI + `POST /recurrences/reconcile`), `generate` e Fluxo de Caixa virtual **não recriam** nem projetam o mês ignorado; restaurar preserva `PLANNED`/`PENDING` (reavaliando janela operacional). `shouldSkipSlotDueToIgnoredOccurrence` coberto para `MONTHLY`, `SEMI_MONTHLY` e sub-mensais. | `task017_ignore_forecasts_test.ts` (domain test 2 + step 5) | **PASS** |
| **Unicidade de Subcategoria & Concorrência (`RF-006`, `RN-09`)** | Ignorar libera slot mensal em subcategoria única (`allowMultipleMonthlyEntries = false`) e zera bloqueio em `classification-prefill`; criar substituta bloqueia `restore` da ignorada com `422 SUBCATEGORY_MONTHLY_ENTRY_EXISTS`; corrida paralela `restore` vs `create` respeita `pg_advisory_xact_lock` mantendo exatamente 1 ativo no mês. | `task017_ignore_forecasts_test.ts` (steps 4 e 8) | **PASS** |
| **Cascata Dupla em Despesas Indexadas (`RF-007`)** | Ignorar `INCOME` base zera despesa indexada em aberto (`0n`, `awaitingBaseRevenue = true`) e mantém despesa paga intacta com alerta de divergência; restaurar `INCOME` recompõe a despesa aberta; ignorar despesa indexada, alterar base e restaurar a despesa recalcula imediatamente contra a nova base. | `task017_ignore_forecasts_test.ts` (step 6) | **PASS** |
| **Impacto Zero em Relatórios & Saldos (`RF-005`)** | Saldo Comprometido reduz exatamente o valor ignorado (`BRL` + `USD`), Planejado vs. Realizado exclui `IGNORED` mantendo array compatível, DRE (`EFFECTIVE_COMPETENCE` e `SETTLED_ONLY`), Fluxo de Caixa projetado, Alertas de dashboard, Ciclos Anuais, Simulações, Consolidado, Projeções e Sugestões de Ciclo têm contribuição `0n`; CSV rotula `"Ignorada (não ocorreu)"`. | `task017_ignore_forecasts_test.ts` (domain test 1 + step 4) | **PASS** |

---

## 3. Matriz de Cobertura Frontend (`TASK-017`)

| Tela / Componente | Critério Verificado | Evidência (`task017_ignore_forecasts_ui.test.tsx`) | Status |
| :--- | :--- | :--- | :---: |
| **`OverviewPage.tsx`** | Botão discreto **`Ignorar`** diretamente em **"Pendências e vencimentos do mês"** apenas para `entry:ignore` (`OPERATOR`/`MANAGER`/`OWNER`) e apenas em previsões sem liquidação e não-`COMMITMENT` (oculto para `VIEWER`, `PARTIALLY_SETTLED` e `COMMITMENT`); toast pós-ação com **`Desfazer`** (`restoreEntry`); resumo discreto sob *Planejado vs. Realizado* com link **`Ver ignoradas`** navegando para `/ledger?status=IGNORED&...&dateField=competence`. | Testes 1, 2 e 7 | **PASS** |
| **`IgnoreEntryModal`** (`EntryActionModals.tsx`) | Título contextual (`Ignorar esta previsão?` / `Ignorar este mês?`), campo motivo opcional, chips clicáveis (`"Não ocorreu neste mês"`, etc.), botão neutro confirmar sem estilo `danger` e disparo de `POST /ignore`. | Testes 1, 3, 5 e 6 | **PASS** |
| **`LedgerPage.tsx`** | Envia `includeIgnored=false` por padrão ocultando ignoradas; toggle `Mostrar ignoradas (N)` exibe ignoradas e permite **`Restaurar`**; exclusão definitiva de ocorrência recorrente exibe alerta de recriação com atalho **`Ignorar em vez de excluir`** abrindo `IgnoreEntryModal`. | Teste 3 | **PASS** |
| **`EntryDetailDrawer.tsx`** | Exibe botão **`Ignorar previsão`** para elegíveis (inclusive sem `entry:cancel`); quando `IGNORED`, exibe metadados neutros (autor, data, motivo) + **`Restaurar previsão`** e oculta edição/pagamento. | Teste 4 | **PASS** |
| **`QuickEntryDrawer.tsx`** | Botão **`Ignorar esta previsão`** no banner de previsão aberta / subcategoria única dispara `IgnoreEntryModal`, recarrega `classification-prefill` liberando o formulário e exibe toast **`Desfazer`**. | Teste 5 | **PASS** |
| **`RecurrencesPage.tsx`** | `OPERATOR` consegue acionar **`Ignorar mês`** e **`Restaurar mês`** no drawer de ocorrências da recorrência. | Teste 6 | **PASS** |
| **`TeamPermissionsPage.tsx`, `AuditLogPage.tsx`, `humanizeError.ts`** | `TeamPermissionsPage` exibe permissão `"Ignorar e restaurar previsões em aberto"` (`entry:ignore`) marcada por padrão em `Operador` (com `entry:cancel` desmarcada); `AuditLogPage` e `humanizeError` traduzem `ENTRY_IGNORED`, `ENTRY_RESTORED`, `IGNORED` e `statusBeforeIgnore` em português humano sem vazar códigos técnicos. | Teste 7 | **PASS** |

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
Checked 165 files
Task fmt:check deno fmt --check packages apps/api
Checked 180 files
Task test deno test -A packages/money/tests packages/contracts/tests apps/api/tests
...
running 3 tests from ./apps/api/tests/task017_ignore_forecasts_test.ts
TASK-017 domain: IGNORED status never turns OVERDUE, contributes 0n in DRE/Indexation/Projections/Cycles/CSV ... ok (50ms)
TASK-017 domain: shouldSkipSlotDueToIgnoredOccurrence covers MONTHLY, SEMI_MONTHLY, and sub-monthly frequencies ... ok (832µs)
TASK-017 E2E Backend Integration: Migration 0012, Ignore/Restore, RBAC, Recurrences, Uniqueness, Reports & Indexation ...
  Migration 0012 preserves 35 RLS tables, recreates 5 partial indices, keeps entries_rec_idemp_uq, enforces consistency CHECK ... ok (34ms)
  RBAC: OPERATOR can ignore/restore in open cycle (denied cancel/delete/closed); VIEWER denied; SQL backfill idempotent ... ok (4s)
  Core ignore/restore lifecycle: PLANNED overdue preservation, idempotency, 409 double-ignore, RN-02/RN-10/COMMITMENT refusals ... ok (671ms)
  Uniqueness, Prefill, ListEntries default filter, IgnoredSummary (multi-currency BigInt), and Zero Impact across Balances, PlannedVsActual, DRE, CashFlow, Alerts, Cycles, Simulations, Consolidated ... ok (941ms)
  Recurrence: ignoring 1 month prevents recreation across reconcile, generate, and nominalDay change, plus virtual Cash Flow ... ok (446ms)
  Revenue Indexation: ignoring INCOME zeroes open indexed expense & alerts paid indexed expense; restoring recomputes both directions ... ok (340ms)
  Closed Annual Cycle: OPERATOR denied (403); OWNER requires closedCycleOverrideReason (>= 5 chars) and audits override ... ok (380ms)
  QA Complement: MANAGER can ignore/restore, SETTLED entry is refused (422), and parallel ignore/restore preserve invariants ... ok (2s)
TASK-017 E2E Backend Integration: Migration 0012, Ignore/Restore, RBAC, Recurrences, Uniqueness, Reports & Indexation ... ok (14s)

ok | 94 passed (110 steps) | 0 failed (3m27s)
```

### 4.2. Frontend (`tsc`, `vite build`, `vitest run`)

Comando executado em `/home/capgestec/projetos/Controle_Financeiro/apps/web`:

```bash
./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/tsc -b && ./node_modules/.bin/vite build && ./node_modules/.bin/vitest run
```

Resultados observados (código de saída `0`):

```text
vite v7.3.8 building client environment for production...
✓ 1734 modules transformed.
dist/index.html                     1.30 kB │ gzip:   0.68 kB
dist/assets/index-Blca2FvU.css     62.37 kB │ gzip:  11.92 kB
dist/assets/index-BKmO942v.js   1,594.94 kB │ gzip: 379.17 kB
✓ built in 13.61s

 RUN  v3.2.7 /home/capgestec/projetos/Controle_Financeiro/apps/web

 ✓ src/__tests__/task017_ignore_forecasts_ui.test.tsx (7 tests) 4111ms
 ...
 Test Files  21 passed (21)
      Tests  140 passed (140)
   Start at  11:56:37
   Duration  170.91s (transform 7.53s, setup 2.52s, collect 44.64s, tests 91.73s, environment 20.08s, prepare 3.67s)
```

---

## 5. Parecer Final

Todos os requisitos de domínio, contratos, migração `0012` (35 tabelas RLS), segurança RBAC (`entry:ignore`), proteção contra recriação em recorrências, concorrência com advisory lock, cascata em despesas indexadas, impacto zero em relatórios/saldos e fluxos completos de interface em linguagem 100% humana passaram sem falhas ou regressões.

- **Decisão de QA (`TASK-017`):** **`SUCCESS` — Aprovado para Code Review / Entrega.**


---

## Revalidação independente na retomada — 2026-12-24

Esta seção prevalece sobre o parecer histórico acima. Validação executada por agente padrão independente designado pelo Dispatcher; o perfil `qa-engineer` estava indisponível nesta sessão. Nenhum código de produção ou teste foi alterado nesta rodada.

### Versão e ambiente

Base Git `cc66660452e35e627c614900d8f0c86d0c2c8e19`, com alterações locais. Fingerprint SHA-256 do código: `4be644fd382233a482097c291893c68faf09258ca32f1962e9f14bd4f9dd4089`, idêntico ao da revisão independente. Calculado sobre 321 arquivos existentes retornados por `git ls-files --cached --others --exclude-standard apps packages deno.json deno.lock`, caminhos únicos ordenados, concatenando caminho UTF-8, NUL, conteúdo e NUL. Identidade reconfirmada ao fim da execução; documentação excluída.

Ambiente Linux local, Deno 2.9.8, Node 24.21.0, PostgreSQL 18.7 efêmero. `TEST_ADMIN_DATABASE_URL` foi removida do ambiente dos testes para impedir uso de banco externo. Nenhuma publicação ou acesso à produção.

### Evidências novas

| Verificação | Resultado observado |
| --- | --- |
| `deno task check` | Saída 0 |
| `deno task lint` | Saída 0; 165 arquivos |
| `deno task fmt:check` | Saída 0; 180 arquivos |
| `env -u TEST_ADMIN_DATABASE_URL deno task test` | 94 testes e 110 etapas aprovados; 0 falhas; 5m20s; saída 0 |
| `./node_modules/.bin/tsc --noEmit` e `tsc -b`, em apps/web | Saída 0 |
| `./node_modules/.bin/vite build`, em apps/web | Saída 0; 17,58s; aviso de bundle maior que 500 kB |
| `./node_modules/.bin/vitest run`, em apps/web | 21 arquivos / 140 testes aprovados; 253,91s; saída 0 |

A primeira tentativa backend no sandbox resultou em 78 aprovados e 16 falhas de infraestrutura: `PermissionDenied: Operation not permitted` em `Deno.listen({ hostname: "127.0.0.1", port: 0 })`, antes de iniciar o PostgreSQL. A execução foi repetida com escalonamento autorizado e passou integralmente, usando somente banco efêmero local. Essa tentativa não é evidência de falha funcional.

Logs locais de execução: `/tmp/task016017-qa-check.log`, `/tmp/task016017-qa-lint.log`, `/tmp/task016017-qa-fmt.log`, `/tmp/task016017-qa-backend-unrestricted.log`, `/tmp/task016017-qa-tsc.log`, `/tmp/task016017-qa-build.log`, `/tmp/task016017-qa-frontend.log`. Esses arquivos temporários podem não sobreviver à limpeza do ambiente; os resultados essenciais estão registrados nesta seção.

### Alcance, lacunas e decisão atual

- A suíte backend executou API integrada com PostgreSQL efêmero, migração 0012, isolamento entre organizações sintéticas, permissões, idempotência, concorrência, recorrências, unicidade, relatórios e indexação. A suíte específica TASK-017 concluiu suas oito etapas integradas em 15s.
- Frontend validado por Vitest/jsdom com serviços simulados. Não equivale a jornada ponta a ponta em navegador conectado à API real.
- RNF-004: latência p95 menor que 500ms não foi medida; duração total de testes não demonstra esse requisito.
- RNF-005: responsividade visual real depende da matriz pendente da TASK-016.
- Não executados ensaio de recuperação/reversão da migração, jornada de restauração via interface com justificativa em ano fechado, nem caso SQL que isole `status_before_ignore = NULL`. A revisão identifica lacunas nesses dois últimos pontos mesmo com a suíte atual aprovada.

**Resultado da suíte automatizada: SUCCESS. Parecer de entrega: não aprovado nesta rodada**, devido aos achados em [revisão independente](../review/TASK-017-review.md) e à dependência de overlays da TASK-016. A aprovação dos testes existentes não elimina esses defeitos/lacunas. Após correções autorizadas, complementar casos ausentes e repetir QA/revisão da mesma versão.


---

## Revalidação Unificada Final (Versão Pós-Correções) — 2026-12-28

Esta seção **prevalece** sobre os pareceres históricos anteriores e consolida as entregas da migração `0013`, correções `ALTO-017-01`, `MÉDIO-017-02`, `MEDIO-017-03` e a dependência visual da `TASK-016`. Nenhum código de produção foi modificado pelo QA.

### Versão, Timestamp e Integridade (SHA-256)

- **Data/Hora da Validação:** `2026-12-28T14:54:27-03:00`
- **Base Git:** `cc66660452e35e627c614900d8f0c86d0c2c8e19` + alterações locais finais.
- **Fingerprint SHA-256 (código-fonte — 276 arquivos em `apps/api/src`, `apps/api/drizzle`, `packages/contracts/src`, `apps/web/src`, `apps/web/public`, `apps/web/index.html`):**
  `9962e2826acd40ee61239be71c7f0e01442f2edf5f6423e3f312c0c67dfdd82c`
- **Fingerprint SHA-256 (escopo amplo de revisão — 325 arquivos em `apps`, `packages`, `deno.json`, `deno.lock`):**
  `9660cb409054a955d2e21b55570caea5df5a36542dc881a34490165cf9903b08`
- **Ambiente:** Linux x86_64, Deno `2.9.8`, Node `24.21.0`, PostgreSQL `18.7` efêmero (com `TEST_ADMIN_DATABASE_URL` explicitamente removida), Google Chrome `157.0.8103.38`, Mozilla Firefox `161.0`.

### Evidências Completas Backend, Contratos, Migração `0013` e Frontend

| Verificação | Comando | Resultado Observado | Status |
| :--- | :--- | :--- | :---: |
| **Typecheck Backend/Contratos** | `deno task check` | Saída `0` | **PASS** |
| **Lint Backend/Contratos** | `deno task lint` | Saída `0` (`Checked 165 files`) | **PASS** |
| **Formatação Backend/Contratos** | `deno task fmt:check` | Saída `0` (`Checked 181 files`) | **PASS** |
| **Suíte Backend + Domínio + Contratos** | `env -u TEST_ADMIN_DATABASE_URL deno task test` | Saída `0` — **`94 passed (111 steps) | 0 failed (2m29s)`**; inclui `task017_ignore_forecasts_test.ts` (`3 passed / 10 steps`, cobrindo `Migration 0012`, `Migration 0013` rollback/recuperação/reexecução, RBAC, recorrências, indexação, unicidade, ciclo `CLOSED` e concorrência) | **PASS** |
| **Typecheck Frontend** | `./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/tsc -b` | Saída `0` | **PASS** |
| **Build de Produção Frontend** | `./node_modules/.bin/vite build` | Saída `0` (`1736` módulos, `dist/index.html 1.30 kB`, `built in 10.94s`; zero `<script>` inline; referencia `/ui-scale-init.js`) | **PASS** |
| **Suíte Vitest Completa** | `./node_modules/.bin/vitest run` | Saída `0` — **`Test Files 22 passed (22) | Tests 149 passed (149) | Duration 133.36s`** (inclui `task017_ignore_forecasts_ui.test.tsx` `7/7` e `task016_017_review_regressions_ui.test.tsx` `9/9` validando `useRestoreEntry`, `IgnoreEntryModal` e `Escape` em camadas) | **PASS** |

### Medição Real de Latência `RNF-004` (Alvo `p95 < 500 ms`)

Medição executada sobre servidor HTTP real (`Deno.serve` em `127.0.0.1:0`, chamadas `fetch`) conectado a PostgreSQL `18.7` efêmero com todas as migrações (`0001..0013`) e RLS ativo (`finance_app`), após 3 iterações de aquecimento e **`n = 30` amostras medidas** por operação:

| Operação | Amostras (`n`) | Mínimo | `p50` | `p95` | Média | Máximo | Alvo `< 500 ms` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `POST /api/v1/entries/:id/ignore` | 30 | `7.11 ms` | `9.12 ms` | **`11.59 ms`** | `9.36 ms` | `15.51 ms` | **PASS** |
| `POST /api/v1/entries/:id/restore` | 30 | `6.85 ms` | `8.44 ms` | **`11.36 ms`** | `8.62 ms` | `12.05 ms` | **PASS** |
| `GET /api/v1/contexts/:id/entries/ignored-summary` | 30 | `2.21 ms` | `2.78 ms` | **`3.83 ms`** | `2.93 ms` | `3.95 ms` | **PASS** |

### Regressão `MEDIO-017-03` e Dependência Visual `RNF-005` (`TASK-016`)

- **`MEDIO-017-03` (`IgnoreEntryModal`) em Chrome 157 real (CDP):** ao clicar `Confirmar e ignorar` com latência simulada (`500 ms`), confirmado `Voltar` `disabled = true`, `Escape` bloqueado enquanto `submitting = true`, e fechamento limpo após conclusão da resposta.
- **`RNF-005` (Responsividade real vinculada à `TASK-016`):** validada integralmente no relatório [TASK-016-qa-report.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/qa/TASK-016-qa-report.md) (**`192 / 192`** verificações em Chrome `157.0.8103.38` e **`14 / 14`** em Firefox `161.0`; Edge e Safari indisponíveis no ambiente Linux).
- **Migração `0013`:** consolidada na execução completa da suíte backend (`task017_ignore_forecasts_test.ts`) e detalhada em [TASK-017-migration-recovery.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/qa/TASK-017-migration-recovery.md).

### Parecer Final (`TASK-017`)
- **Decisão de QA:** **`SUCCESS`** sobre os fingerprints `9962e282...` / `9660cb40...` (pronto para re-revisão independente; implantação/migração em produção segue condicionada ao checklist de `TASK-017-migration-recovery.md` e autorização explícita).

---
task_id: "TASK-017"
status: "APPROVED"
reviewer: "code-reviewer"
date: "2026-12-28"
round: 2
base_commit: "cc66660452e35e627c614900d8f0c86d0c2c8e19"
code_fingerprint_sha256_source_276: "9962e2826acd40ee61239be71c7f0e01442f2edf5f6423e3f312c0c67dfdd82c"
code_fingerprint_sha256_broad_325: "9660cb409054a955d2e21b55570caea5df5a36542dc881a34490165cf9903b08"
---

# Revisão Independente de Código — TASK-017 (Ignorar Previsões)

## 1. Resumo Executivo e Veredicto Final (Rodada 2)

- **Veredicto:** **`APPROVED`** *(0 Crítico, 0 Alto, 0 Médio; 3 Baixos não bloqueantes)*
- **Integridade confirmada independentemente (SHA-256):**
  - Código-fonte (276 arquivos em `apps/api/src`, `apps/api/drizzle`, `packages/contracts/src`, `apps/web/src`, `apps/web/public`, `apps/web/index.html`): `9962e2826acd40ee61239be71c7f0e01442f2edf5f6423e3f312c0c67dfdd82c`
  - Escopo amplo (325 arquivos em `apps`, `packages`, `deno.json`, `deno.lock`): `9660cb409054a955d2e21b55570caea5df5a36542dc881a34490165cf9903b08`
- **Artefatos conferidos diretamente:** `EntryActionModals.tsx` (`IgnoreEntryModal`), `LedgerPage.tsx:399-418,1542-1546`, `QuickEntryDrawer.tsx:3818-3838`, `RecurrencesPage.tsx` (import não usado `ledgerApi` removido — confirmado por `grep`), `task016_017_review_regressions_ui.test.tsx:451-584`, `apps/web/dist/index.html` (`2026-12-28 14:31:11`), `docs/qa/TASK-017-qa-report.md` (`2026-12-28 14:55:21`) e `docs/qa/TASK-017-migration-recovery.md`.
- **Autorização de publicação:** este parecer aprova o código/QA da versão inspecionada; **implantação em produção e aplicação das migrações `0012` e `0013` continuam exigindo autorização explícita separada**, seguindo obrigatoriamente o checklist de `docs/qa/TASK-017-migration-recovery.md`.

*(Nota: nenhum código de produção ou teste foi modificado durante esta revisão.)*

---

## 2. Rastreabilidade Completa de Achados (Rodadas 1 e 2)

| ID | Severidade Original | Status Final | Evidência Independente Conferida |
| :--- | :---: | :---: | :--- |
| **`ALTO-017-01`** | Alto | **RESOLVIDO** | `useRestoreEntry.tsx:11-155` centraliza restauração com justificativa de ano encerrado somente em `CLOSED_CYCLE_JUSTIFICATION_REQUIRED` (preservando negação dura em `CLOSED_CYCLE_MODIFICATION_DENIED`), integrado em `OverviewPage`, `LedgerPage`, `RecurrencesPage` e `QuickEntryDrawer`. Coberto por `task016_017_review_regressions_ui.test.tsx:87-181`. |
| **`MÉDIO-017-02`** | Médio | **RESOLVIDO** | `0013_task017_ignored_previous_status_required.sql:19-20` exige `status_before_ignore IS NOT NULL AND status_before_ignore IN ('PLANNED', 'PENDING')` em transação atômica (`migrate.ts:40-46`), sem mutar `0012`. Recuperação/rollback/reexecução aprovados em `task017_ignore_forecasts_test.ts:680-790` e consolidados na suíte backend completa (`94 passed / 111 steps`). |
| **`ALTO-017-02`** | Alto | **RESOLVIDO** | Validação unificada na mesma versão (`9962e282...` / `9660cb40...`): `deno task check`, `deno task lint` (`165`), `deno task fmt:check` (`181`), `env -u TEST_ADMIN_DATABASE_URL deno task test` (`94 passed / 111 steps / 0 failed`), `tsc --noEmit && tsc -b && vite build` (`dist/` `2026-12-28 14:31:11`), `vitest run` (`22/22` arquivos / `149/149` testes). `RNF-004` medido em servidor HTTP real + PostgreSQL 18 efêmero com RLS (`n = 30`): `ignore` p95 **`11.59 ms`**, `restore` p95 **`11.36 ms`**, `ignored-summary` p95 **`3.83 ms`** (alvo `< 500 ms`). `RNF-005` coberto pela matriz aprovada da `TASK-016` (Chrome 157 `192/192` e Firefox 161 `14/14`; Edge/Safari indisponíveis no Linux). |
| **`MEDIO-017-03`** | Médio | **RESOLVIDO** | [EntryActionModals.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/EntryActionModals.tsx#L883-L1045): `submittingRef` e `mountedRef` adicionados; `handleClose` e `handleConfirm` bloqueiam fechamento/reenvio durante requisição em voo; `disabled={submitting}` em `"Voltar"`, chips e textareas; detecção de ano encerrado agora usa exclusivamente `uiErr.code === "CLOSED_CYCLE_JUSTIFICATION_REQUIRED"` (linhas `940-942`, zero substrings PT-BR). Coberto por `task016_017_review_regressions_ui.test.tsx:451-584` e Chrome 157 real. |
| **`BAIXO-017-01`** | Baixo | **ABERTO (não bloqueante)** | Fallback defensivo `: "PENDING"` em `ledger-service.ts:2613-2616` (inalcançável com a constraint da migração `0013` ativa). Melhoria futura opcional: lançar `DomainInvariantError` em caso anômalo. |
| **`BAIXO-017-02`** | Baixo | **ABERTO (não bloqueante)** | `Number(stats.totalPlannedMinor)` em `ledger-service.ts:1150` (padrão global `NonNegativeAmountMinorSchema`) e corrida teórica no mesmo `Idempotency-Key` em `idempotency.ts:43-82` (helper compartilhado pré-existente; `FOR UPDATE` impede mutação/auditoria duplicada). |
| **`BAIXO-017-03`** | Baixo | **PARCIALMENTE RESOLVIDO (não bloqueante)** | **Corrigido:** `LedgerPage.tsx:1542-1546` e `QuickEntryDrawer.tsx:3818-3838` agora só fecham `EntryDetailDrawer` quando `restoreEntry` retorna `true`; import não usado `ledgerApi` removido de `RecurrencesPage.tsx`. Permanecem apenas notas opcionais: `.catch` de degradação graciosa em `OverviewPage.tsx:180-182` e omissão do campo opcional `reason` no modal de restauração em ano fechado. |

---

## 3. Verificações Mantidas da Rodada 1

- **Segurança & RLS:** 35 tabelas `FORCE ROW LEVEL SECURITY` intactas; `0012` backfill idempotente de `entry:ignore` (`OWNER`/`MANAGER`/`OPERATOR`, negado a `VIEWER`, `entry:cancel`/`DELETE` protegidos fora de `OPERATOR`); queries parametrizadas e `findEntryOrAuditAnomaly(tx, entryId, true)` com `SELECT ... FOR UPDATE`.
- **Integridade financeira & recorrências:** `BigInt` exato, bloqueio de `COMMITMENT`/`PARTIALLY_SETTLED`/`SETTLED`/`CANCELLED`/`IGNORED`/ciclo `CLOSED`, advisory lock na restauração de subcategoria única, cascata dupla em despesas indexadas e `shouldSkipSlotDueToIgnoredOccurrence` nas 4 camadas.
- **Zero vazamento de `IGNORED` & UX:** varredura global em `apps/api/src/` e `apps/web/src/` confirmou exclusão em relatórios, saldos, DRE, Fluxo de Caixa, projeções, ciclos, alertas, CSV e pré-preenchimento; botão **`Ignorar`** presente diretamente em *"Pendências e vencimentos do mês"* no `OverviewPage.tsx`, motivo opcional + toast **"Desfazer"** e linguagem 100% humana.

---

## 4. Conclusão e Condições de Publicação

A **TASK-017** está tecnicamente aprovada sobre o fingerprint final unificado (`9962e282...` / `9660cb40...`), sem apontamentos Críticos, Altos ou Médios abertos.

- **Status Final:** **`APPROVED`**
- **Antes de publicar (autorização separada obrigatória):** conferir `schema_migrations`, verificar ausência de linhas `IGNORED` com `status_before_ignore IS NULL`, aplicar `0012` e `0013` antes de liberar o frontend e nunca inferir `PLANNED`/`PENDING` automaticamente nem remover colunas enquanto existirem registros `IGNORED`.

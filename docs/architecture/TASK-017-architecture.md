# TASK-017 — Arquitetura Técnica: Ignorar Previsões (Despesa ou Recebimento que Não Ocorreu)

- **Task:** [TASK-017](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-017.md)
- **Requisitos Aprovados:** [TASK-017-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-017-requirements.md)
- **ADRs Relacionados:** [TASK-017-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-017-adr.md) (`ADR-045` a `ADR-048`)
- **Status:** Aprovado pelo PO em 2026-12-25 (`APPROVED`)
- **Data:** 2026-12-24
- **Responsável:** Solution Architect

### Decisões de Produto Incorporadas (Aprovadas pelo PO em 2026-12-24)
- `PD-01 = A`: Novo status persistido `IGNORED` em `financial_entries` (distinto de `CANCELLED`).
- `PD-02 = A`: Remoção do `Previsto` do mês (impacto `0n` em Quatro Saldos, Planejado vs. Realizado, Fluxo de Caixa, DRE, Centros de Custo, Alertas, Ciclos Anuais e Simulação) + resumo discreto de previsões ignoradas no período.
- `PD-03 = A`: Diálogo compacto com motivo opcional em 1–2 cliques + botão **Desfazer** no toast pós-ação.
- `PD-04 = A`: Restauração/reabertura a qualquer momento (`POST /entries/:entryId/restore`), validando ano encerrado (`CLOSED`), unicidade mensal de subcategoria (com lock), recálculo seguro de status (`PLANNED` vs. `PENDING`) e cascata em despesas indexadas.
- `PD-05 = A`: Elegível para `EXPENSE` e `INCOME` em `PLANNED`/`PENDING` (incluindo efetivo `OVERDUE`) com `settledAmountMinor === 0n`; recusa `PARTIALLY_SETTLED`/`SETTLED`; não afeta demais meses da recorrência nem é recriada em reconciliação/edição de calendário; parcelas de `COMMITMENT` seguem fluxo restrito do compromisso.
- `PD-06 = B`: Liberar ignorar e restaurar também para `OPERATOR` (além de `OWNER` e `MANAGER`), via **nova permissão granular `entry:ignore`**, mantendo `entry:cancel` e `DELETE /entries/:entryId` restritos a `OWNER`/`MANAGER`/`CUSTOM` autorizado.
- `PD-07 = A1 + B1`: Ocultar `IGNORED` por padrão na listagem de `Lançamentos & Extrato` (com toggle/filtro dedicado e contagem), manter `Painel do Perfil` exibindo apenas `OVERDUE`, `PENDING` e `PARTIALLY_SETTLED`, e adicionar botão rápido **Ignorar** diretamente na seção **"Pendências e vencimentos do mês"** (`OverviewPage.tsx`), além de `LedgerPage.tsx`, `EntryDetailDrawer.tsx`, `QuickEntryDrawer.tsx` e drawer de ocorrências em `RecurrencesPage.tsx`.

---

## 1. Visão Geral Arquitetural e Fluxo de Dados

A solução estende os módulos existentes sem criar novos microsserviços nem novas tabelas. O proprietário único do estado de previsões ignoradas permanece sendo o módulo **`ledger`** (tabela `financial_entries`), com leitura coordenada pelos módulos `reserves`, `reporting`, `planning` e `organization`.

```mermaid
flowchart LR
  subgraph UI["Frontend (apps/web)"]
    OV["OverviewPage\n(Pendências + Resumo)"]
    LD["LedgerPage\n(Tabela + Toggle + CSV)"]
    DR["EntryDetailDrawer"]
    QE["QuickEntryDrawer"]
    RC["RecurrencesPage\n(Ocorrências)"]
    MD["IgnoreEntryModal\n(motivo opcional)"]
    TP["ToastProvider\n(Desfazer)"]
  end

  subgraph API["Backend (apps/api)"]
    LR["ledger.routes.ts\n/ignore, /restore,\n/ignored-summary"]
    LS["LedgerService\n(transação + lock + audit)"]
    AZ["AuthorizationService\n(entry:ignore)"]
    CG["ClosedCycleGuard\n(cycle:override_closed)"]
    SU["subcategory-uniqueness\n(pg_advisory_xact_lock)"]
    RI["RevenueIndexationService\n(cascata dupla)"]
    REC["RecurrenceService &\nReconciliationService"]
    REP["Reporting / Reserves /\nCycles / Simulation"]
  end

  subgraph DB["PostgreSQL (35 tabelas RLS intactas)"]
    FE["financial_entries\nstatus=IGNORED\nstatus_before_ignore\nignored_*"]
    MCP["membership_context_permissions\n+ entry:ignore backfill"]
    AL["audit_logs\nENTRY_IGNORED / ENTRY_RESTORED"]
    IK["idempotency_keys"]
  end

  OV & LD & DR & QE & RC --> MD
  MD --> LR
  TP -->|"POST /restore"| LR
  LR --> LS
  LS --> AZ --> MCP
  LS --> CG
  LS --> SU
  LS --> RI
  LS --> IK
  LS --> FE
  LS --> AL
  REC --> FE
  REP --> FE
```

### Princípios Arquiteturais
1. **Isolamento de Status (`IGNORED ≠ CANCELLED`):** `IGNORED` significa *"previsão operacional reversível que não ocorreu neste período"*; `CANCELLED` significa *"lançamento/regra encerrado definitivamente"*. Ambos produzem impacto financeiro `0n`, porém mantêm trilhas de auditoria, permissões, rótulos e reversibilidade separados.
2. **Segurança RBAC sem Escalação de Privilégio:** A nova permissão `entry:ignore` permite ao `OPERATOR` ignorar/restaurar previsões abertas sem liquidação, sem lhe conceder `entry:cancel` (cancelamento permanente e exclusão física).
3. **Retrocompatibilidade de API:** `GET /contexts/:contextId/reports/planned-vs-actual` mantém exatamente o formato atual (`data: PlannedVsActualRowDto[]`). O resumo discreto de previsões ignoradas é servido pelo endpoint aditivo `GET /contexts/:contextId/entries/ignored-summary`.
4. **Zero Regressão em Leitores e Índices:** Todos os filtros `status <> 'CANCELLED'` / `ne(status, 'CANCELLED')` e os 5 índices parciais SQL de `financial_entries` são atualizados em bloco, enquanto os lookups de não-recriação de recorrência (`entries_rec_idemp_uq` e `existingKeys`) permanecem **intencionalmente sem filtro de status**.

---

## 2. Banco de Dados e Migração (`0012_task017_ignored_entry_status.sql`)

### 2.1. Arquivo de Migração
- **Novo arquivo:** `apps/api/drizzle/0012_task017_ignored_entry_status.sql`
- **Padrão de schema Drizzle:** atualizar [schema.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/infrastructure/schema.ts#L64-L129) em `financialEntries`.
- **Tabelas RLS:** nenhuma tabela nova é criada; as **35 tabelas com RLS (`ENABLE` + `FORCE ROW LEVEL SECURITY`) permanecem 100% intactas**, sem alteração em policies nem grants existentes.
  - Verificação de contagem atual nas migrações: `0001` (15) + `0002` (7) + `0003` (3) + `0004` (5) + `0005` (1) + `0006` (2) + `0007` (1) + `0009` (1) = **35 tabelas RLS**.

### 2.2. Alterações em `financial_entries`
Em [0001_initial_foundation.sql](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0001_initial_foundation.sql#L259-L271), o `CHECK` de `status` foi criado inline (nome padrão PostgreSQL `financial_entries_status_check`). A migração deve removê-lo dinamicamente via `pg_constraint` (tolerante a diferenças de nomenclatura) e criar constraints explícitas e nomeadas:

| Coluna Nova | Tipo | Nulo | Default | Constraint / Observação |
| :--- | :--- | :--- | :--- | :--- |
| `ignored_at` | `TIMESTAMPTZ` | Sim | `NULL` | Preenchido apenas quando `status = 'IGNORED'`. Limpo ao restaurar. |
| `ignored_by_user_id` | `UUID` | Sim | `NULL` | `REFERENCES users(id)`. Limpo ao restaurar. |
| `ignored_reason` | `TEXT` | Sim | `NULL` | Opcional (`<= 500` chars validado na API/CHECK). Limpo ao restaurar. |
| `status_before_ignore` | `TEXT` | Sim | `NULL` | `IN ('PLANNED', 'PENDING')`. Usado na restauração fiel (`PD-04 = A`). |

Constraints em `financial_entries`:
1. `financial_entries_status_chk`:
   ```sql
   CHECK (status IN ('PLANNED', 'PENDING', 'PARTIALLY_SETTLED', 'SETTLED', 'CANCELLED', 'IGNORED'))
   ```
2. `financial_entries_ignored_consistency_chk`:
   ```sql
   CHECK (
     (status <> 'IGNORED' AND status_before_ignore IS NULL AND ignored_at IS NULL AND ignored_by_user_id IS NULL AND ignored_reason IS NULL)
     OR (
       status = 'IGNORED'
       AND status_before_ignore IN ('PLANNED', 'PENDING')
       AND settled_amount_minor = 0
       AND ignored_at IS NOT NULL
       AND ignored_by_user_id IS NOT NULL
       AND (ignored_reason IS NULL OR char_length(ignored_reason) <= 500)
     )
   )
   ```

> **Nota sobre limpeza ao restaurar:** limpar `ignored_at`, `ignored_by_user_id`, `ignored_reason` e `status_before_ignore` na restauração mantém a tabela coerente com o padrão já adotado por `cancelled_*` e evita exibir texto antigo `"Ignorada em..."` em um lançamento ativo. Todo o histórico anterior permanece imutável em `audit_logs` (`ENTRY_IGNORED` e `ENTRY_RESTORED.beforeState`).

### 2.3. Inventário Completo de Índices SQL em `financial_entries`

| Índice | Migração Original | Predicado Atual | Ação em `0012` |
| :--- | :--- | :--- | :--- |
| `entries_rec_idemp_uq` | [0001_initial_foundation.sql:286-288](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0001_initial_foundation.sql#L286-L288) | `WHERE recurrence_rule_id IS NOT NULL` | **MANTER INALTERADO** (propositalmente inclui `IGNORED` para impedir recriação!) |
| `entries_ctx_comp_idx` | `0001:290-291` | completo | MANTER |
| `entries_ctx_due_status_idx` | `0001:293-294` | completo | MANTER |
| `entries_commitment_idemp_uq` | `0002:235-236` | `commitment_id IS NOT NULL` | MANTER |
| `entries_ctx_cost_comp_idx` | [0005_reporting_stage6.sql:97-99](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0005_reporting_stage6.sql#L97-L99) | `WHERE status <> 'CANCELLED'` | **RECRIAR** com `WHERE status NOT IN ('CANCELLED', 'IGNORED')` |
| `entries_idx_base_entry_idx` | [0007_revenue_indexed_expenses_stage8.sql:95-97](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0007_revenue_indexed_expenses_stage8.sql#L95-L97) | `WHERE amount_mode = 'PERCENTAGE_OF_REVENUE' AND status <> 'CANCELLED'` | **RECRIAR** com `status NOT IN ('CANCELLED', 'IGNORED')` |
| `entries_idx_base_rule_comp_idx` | [0007_revenue_indexed_expenses_stage8.sql:99-101](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0007_revenue_indexed_expenses_stage8.sql#L99-L101) | `WHERE amount_mode = 'PERCENTAGE_OF_REVENUE' AND status <> 'CANCELLED'` | **RECRIAR** com `status NOT IN ('CANCELLED', 'IGNORED')` |
| `entries_idx_base_cat_comp_idx` | [0007_revenue_indexed_expenses_stage8.sql:103-105](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0007_revenue_indexed_expenses_stage8.sql#L103-L105) | `WHERE amount_mode = 'PERCENTAGE_OF_REVENUE' AND status <> 'CANCELLED'` | **RECRIAR** com `status NOT IN ('CANCELLED', 'IGNORED')` |
| `entries_subcat_month_lookup_idx` | [0010_subcategory_uniqueness_and_prefill_stage11.sql:6-8](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0010_subcategory_uniqueness_and_prefill_stage11.sql#L6-L8) | `WHERE subcategory_id IS NOT NULL AND status <> 'CANCELLED'` | **RECRIAR** com `status NOT IN ('CANCELLED', 'IGNORED')` |
| `entries_ctx_cat_sub_idx` / `entries_ctx_subcat_idx` / `entries_expected_pm_idx` | `0008` / `0009` | sem filtro de status | MANTER |
| **Novo opcional** `entries_ctx_rec_ignored_idx` | — | `(organization_id, context_id, recurrence_rule_id, competence_date) WHERE status = 'IGNORED' AND recurrence_rule_id IS NOT NULL` | **CRIAR** (lookup rápido em `generateForRangeInTx` e `listActiveRecurrencesInTx`) |

### 2.4. Backfill RBAC (`entry:ignore`) em `membership_context_permissions`
A migração `0012` deve inserir `entry:ignore` de forma idempotente para vínculos existentes:
- Para **`MANAGER`** e **`OPERATOR`**: em todo contexto onde já possuem `entry:settle` ou `entry:cancel`.
- Para **`CUSTOM`**: em todo contexto onde já possuem `entry:cancel` (evita regressão funcional para perfis personalizados existentes; nunca concede automaticamente a `VIEWER` nem a `CUSTOM` sem `entry:cancel`).
- **`OWNER`** não exige linhas em `membership_context_permissions` (acesso irrestrito em [authorization.ts:118-121](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/shared/application/authorization.ts#L118-L121) e [auth-service.ts:1302-1306](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/identity/application/auth-service.ts#L1302-L1306)).

```sql
INSERT INTO membership_context_permissions (
  id, organization_id, membership_id, context_id, permission_code
)
SELECT
  gen_random_uuid(),
  mcp.organization_id,
  mcp.membership_id,
  mcp.context_id,
  'entry:ignore'
FROM membership_context_permissions mcp
JOIN organization_memberships om
  ON om.id = mcp.membership_id
 AND om.organization_id = mcp.organization_id
WHERE (
    (om.role IN ('MANAGER', 'OPERATOR') AND mcp.permission_code IN ('entry:settle', 'entry:cancel'))
    OR (om.role = 'CUSTOM' AND mcp.permission_code = 'entry:cancel')
  )
GROUP BY mcp.organization_id, mcp.membership_id, mcp.context_id
ON CONFLICT (membership_id, context_id, permission_code) DO NOTHING;
```

> *Nota sobre `gen_random_uuid()`:* verificar se o banco usa `pgcrypto` ou built-in PostgreSQL 13+ (`gen_random_uuid()` é nativo desde PG 13; `0012` não requer extensão adicional). *Demais tabelas que possuem `'CANCELLED'` (`financial_commitments`, `financial_reserves`, `credit_cards`, `credit_card_purchases`, `credit_card_invoice_items`) NÃO sofrem alteração.*

### 2.5. Plano de Migração, Locks, Rollback e Verificação
- **Bloqueios estimados:** `ALTER TABLE financial_entries ADD COLUMN ... NULL` é instantâneo (somente metadados no PG 11+); `ADD CONSTRAINT ... CHECK` e `DROP/CREATE INDEX` dos 5 índices parciais executam varredura rápida em `financial_entries` (milissegundos em bases pequenas/médias). Caso alguma instalação de produção supere 1M linhas, executar a recriação dos índices via `CREATE INDEX CONCURRENTLY` fora de transação + `ADD CONSTRAINT ... NOT VALID` seguido de `VALIDATE CONSTRAINT`.
- **Ordem obrigatória de deploy:**
  1. Aplicar migração `0012_task017_ignored_entry_status.sql` (expansão compatível — nenhum leitor antigo quebra porque ainda não existem linhas `IGNORED`).
  2. Publicar `@finance/contracts` + `apps/api`.
  3. Publicar `apps/web`.
- **Critério de parada / rollback:**
  - Antes da primeira linha `IGNORED` existir: rollback imediato de `apps/api` e `apps/web` sem necessidade de reverter `0012`.
  - Após existirem linhas `IGNORED` (**ponto sem retorno parcial**): não remover `'IGNORED'` do `CHECK` sem antes restaurar ou converter explicitamente cada linha `IGNORED` (decisão humana obrigatória — nunca converter silenciosamente).
- **Verificação pré/pós-migração:**
  - Contagem de linhas em `financial_entries` por `status` idêntica antes e depois.
  - Somas `SUM(planned_amount_minor)` e `SUM(settled_amount_minor)` idênticas.
  - Contagem de tabelas com `relrowsecurity = true AND relforcerowsecurity = true` igual a **35**.
  - Verificar `SELECT COUNT(*) FROM membership_context_permissions WHERE permission_code = 'entry:ignore'` compatível com membros `MANAGER`/`OPERATOR` ativos e `0` para `VIEWER`.

---

## 3. Contratos Compartilhados (`packages/contracts/src/`)

### 3.1. `packages/contracts/src/permissions.ts`
- Adicionar `"entry:ignore"` em `PERMISSION_CODES` (logo após `"entry:cancel"`).
- Incluir `"entry:ignore"` em `ROLE_PERMISSION_TEMPLATES.MANAGER` e `ROLE_PERMISSION_TEMPLATES.OPERATOR`.
- `OWNER` herda automaticamente via `[...PERMISSION_CODES]`.
- `VIEWER` **NÃO** recebe `"entry:ignore"`.
- `ORG_LEVEL_PERMISSIONS_BY_ROLE` em [authorization.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/shared/application/authorization.ts#L17-L39) **não** muda (`entry:ignore` é estritamente escopada por contexto financeiro).

### 3.2. `packages/contracts/src/ledger.ts`
1. **Enums de Status:**
   - `EntryStatusSchema`: adicionar `"IGNORED"`.
   - `EffectiveEntryStatusSchema`: adicionar `"IGNORED"`.
2. **`FinancialEntryDtoSchema` (campos aditivos — `.nullable().optional()` para compatibilidade com fixtures/clientes antigos; API sempre retorna `null` explícito quando não ignorado):**
   ```ts
   ignoredAt: IsoTimestampSchema.nullable().optional(),
   ignoredByUserId: UuidSchema.nullable().optional(),
   ignoredByUserName: z.string().nullable().optional(),
   ignoredReason: z.string().nullable().optional(),
   statusBeforeIgnore: z.enum(["PLANNED", "PENDING"]).nullable().optional(),
   ```
3. **`ListEntriesQuerySchema`:**
   ```ts
   includeIgnored: z
     .preprocess(
       (v) => v === true || v === "true" || v === "1",
       z.boolean(),
     )
     .optional()
     .default(false),
   ```
   - **Semântica exata de `includeIgnored`:**
     - Se `query.status` contiver `"IGNORED"` explicitamente (`?status=IGNORED` ou `?status=PENDING,IGNORED`): retorna `IGNORED` mesmo com `includeIgnored=false`.
     - Se `query.status` estiver preenchido sem `"IGNORED"`: filtra apenas os status pedidos (naturalmente exclui `IGNORED`).
     - Se `query.status` estiver ausente/vazio:
       - `includeIgnored === false` (padrão — `PD-07 = A1`): aplica `ne(financialEntries.status, "IGNORED")`.
       - `includeIgnored === true`: retorna todos os status incluindo `IGNORED`.
4. **Requests de Ignorar e Restaurar:**
   ```ts
   const OptionalShortReasonSchema = z.preprocess(
     (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
     z.string().trim().max(500).optional(),
   );

   export const IgnoreEntryRequestSchema = z.object({
     reason: OptionalShortReasonSchema,
     closedCycleOverrideReason: z.string().trim().min(5).max(500).optional(),
   });
   export type IgnoreEntryRequest = z.infer<typeof IgnoreEntryRequestSchema>;

   export const RestoreEntryRequestSchema = z.object({
     reason: OptionalShortReasonSchema,
     closedCycleOverrideReason: z.string().trim().min(5).max(500).optional(),
   });
   export type RestoreEntryRequest = z.infer<typeof RestoreEntryRequestSchema>;
   ```
5. **Resumo Discreto de Ignoradas (`PD-02 = A`):**
   ```ts
   export const IgnoredEntriesSummaryQuerySchema = z.object({
     from: CivilDateSchema.optional(),
     to: CivilDateSchema.optional(),
     dateField: z.enum(["competence", "due"]).optional().default("competence"),
     entryKind: EntryKindSchema.optional(),
     categoryId: UuidSchema.optional(),
     subcategoryId: UuidSchema.optional(),
     accountId: UuidSchema.optional(),
     paymentMethodId: UuidSchema.optional(),
     search: z.string().trim().max(120).optional(),
     dreEligibleOnly: z
       .preprocess(
         (v) => v === true || v === "true" || v === "1",
         z.boolean(),
       )
       .optional()
       .default(false),
   });

   export const IgnoredEntriesCurrencySummarySchema = z.object({
     currencyCode: CurrencyCodeSchema,
     count: z.number().int().nonnegative(),
     totalPlannedMinor: NonNegativeAmountMinorSchema,
   });

   export const IgnoredEntriesSummaryDtoSchema = z.object({
     totalCount: z.number().int().nonnegative(),
     byCurrency: z.array(IgnoredEntriesCurrencySummarySchema),
   });
   ```

> **Separação entre ausente e nulo:** `reason` ausente ou `""` significa *"nenhum motivo informado"* (`ignored_reason = NULL`); quando informado, é trimado e limitado a `500` caracteres. Códigos de erro reutilizam `ErrorCodeSchema` existente em [errors.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/common/errors.ts) (nenhum enum de erro quebrado).

---

## 4. Contratos HTTP (`apps/api/src/modules/ledger/interface/http/ledger.routes.ts`)

| Método e Rota | Permissão | Idempotência | Entrada | Resposta (`200`) | Erros Principais |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `POST /entries/:entryId/ignore` | `entry:ignore` (no contexto do lançamento) | Header opcional `Idempotency-Key` (escopo org+user+entryId) | `IgnoreEntryRequest` (`{ reason?, closedCycleOverrideReason? }`) | `jsonSuccess(c, entry, 200, warnings)` | `403` sem `entry:ignore` / ano encerrado sem `cycle:override_closed`; `404` outro tenant (auditoria anômala); `409 CONFLICTING_STATE` se já `IGNORED`; `422 BUSINESS_RULE_VIOLATION` se `CANCELLED` ou `COMMITMENT`; `422 IMMUTABLE_SETTLED_ENTRY` se `settledAmountMinor > 0n`; `422 CLOSED_CYCLE_JUSTIFICATION_REQUIRED` |
| `POST /entries/:entryId/restore` | `entry:ignore` (no contexto do lançamento) | Header opcional `Idempotency-Key` (escopo org+user+entryId) | `RestoreEntryRequest` (`{ reason?, closedCycleOverrideReason? }`) | `jsonSuccess(c, entry, 200, warnings)` | `403` sem `entry:ignore` / ano encerrado sem `cycle:override_closed`; `404` outro tenant; `409 CONFLICTING_STATE` se não estiver `IGNORED`; `422 SUBCATEGORY_MONTHLY_ENTRY_EXISTS` se subcategoria única ocupada no mês; `422 CLOSED_CYCLE_JUSTIFICATION_REQUIRED` |
| `GET /contexts/:contextId/entries/ignored-summary` | `entry:read` | N/A (leitura) | `IgnoredEntriesSummaryQuery` | `jsonSuccess(c, IgnoredEntriesSummaryDto)` | `403` sem `entry:read`; `422 VALIDATION_ERROR` |
| `GET /contexts/:contextId/entries` | `entry:read` | N/A (leitura) | `ListEntriesQuery` (`+ includeIgnored`) | `jsonPaginated(c, items, pagination)` (inalterado) | Sem breaking change |
| `GET /contexts/:contextId/reports/planned-vs-actual` | `entry:read` | N/A (leitura) | `PlannedVsActualQuery` (inalterado) | `jsonSuccess(c, PlannedVsActualRowDto[])` (exclui `IGNORED`, shape **inalterado**) | Sem breaking change |

- **Ordem de registro de rota:** registrar `/contexts/:contextId/entries/ignored-summary` próximo a `/contexts/:contextId/entries/classification-prefill`.
- **Reuso para recorrências:** a UI de `RecurrencesPage.tsx` chama diretamente `POST /entries/:entryId/ignore` e `POST /entries/:entryId/restore` (cada ocorrência é um registro em `financial_entries`), permitindo que `OPERATOR` (que tem `recurrence:read` + `entry:ignore`) opere sem exigir `recurrence:manage`.

### Matriz de Autorização e Negação

| Papel | `entry:ignore` (ignorar/restaurar) | `entry:cancel` (cancelar/excluir) | Ano `CLOSED` (`cycle:override_closed`) | Outro Tenant / Contexto sem grant |
| :--- | :--- | :--- | :--- | :--- |
| `OWNER` | ✅ Permitido (todos os contextos da org) | ✅ Permitido | ✅ Permitido (com motivo >= 5 chars) | ❌ `404` + evento `ANOMALOUS_RESOURCE_ACCESS` |
| `MANAGER` | ✅ Permitido (contextos concedidos) | ✅ Permitido | ❌ `403 CLOSED_CYCLE_MODIFICATION_DENIED` (salvo grant explícito) | ❌ `403` / `404` |
| `OPERATOR` | ✅ Permitido (`PD-06 = B`) | ❌ `403 FORBIDDEN` (isolamento preservado) | ❌ `403 CLOSED_CYCLE_MODIFICATION_DENIED` | ❌ `403` / `404` |
| `CUSTOM` | ✅ Somente se `entry:ignore` concedido (backfill se já tinha `entry:cancel`) | ✅ Somente se `entry:cancel` concedido | ✅ Somente se `cycle:override_closed` concedido | ❌ `403` / `404` |
| `VIEWER` | ❌ `403 FORBIDDEN` | ❌ `403 FORBIDDEN` | ❌ `403 FORBIDDEN` | ❌ `403` / `404` |

---

## 5. Regras Transacionais, Concorrência e Auditoria

### 5.1. `LedgerService.ignoreEntry(orgId, userId, entryId, input, idempotencyKey?)`
Executar em uma única transação `uow.withTenant(...)`:
1. Se `idempotencyKey` fornecido, checar/reservar via mecanismo de `idempotency_keys` (mesmo padrão de `settleEntry` — replay retorna o mesmo `200`, chave reutilizada com payload diferente retorna `409 CONFLICT`).
2. `const existing = await this.findEntryOrAuditAnomaly(tx, entryId, true);` (adquire `SELECT ... FOR UPDATE`).
3. `await this.authz.requireContextPermission(tx, existing.contextId, "entry:ignore");`
4. Validações de elegibilidade (ordem determinística):
   - Se `existing.status === "IGNORED"`: lançar `ConflictError("Esta previsão já está marcada como ignorada.", "CONFLICTING_STATE")` (`409`) — zero auditoria duplicada e zero cascata duplicada em duplo clique entre abas!
   - Se `existing.status === "CANCELLED"`: lançar `DomainInvariantError("Este lançamento já foi cancelado definitivamente e não pode ser ignorado.", "BUSINESS_RULE_VIOLATION")` (`422`).
   - Se `existing.settledAmountMinor > 0n || existing.status === "PARTIALLY_SETTLED" || existing.status === "SETTLED"`: lançar `DomainInvariantError("Não é possível ignorar um lançamento que já possui valor pago ou recebido. Desfaça o pagamento ou recebimento (estorno) antes de ignorar — ou finalize com o valor já pago.", "IMMUTABLE_SETTLED_ENTRY")` (`422`).
   - Se `existing.originType === "COMMITMENT" || existing.commitmentId !== null`: lançar `DomainInvariantError("Parcelas de financiamentos ou parcelamentos seguem o contrato original. Para ajustar, isentar ou encerrar parcelas, use Renegociar ou Cancelar compromisso.", "BUSINESS_RULE_VIOLATION")` (`422`).
   - Validar que `existing.status === "PLANNED" || existing.status === "PENDING"` (fail-safe).
5. `this.closedCycleGuard.assertPeriodWritable(...)` — se ano `CLOSED`, exige `cycle:override_closed` + `closedCycleOverrideReason` (>= 5 chars).
6. `UPDATE financial_entries SET status = 'IGNORED', status_before_ignore = existing.status, ignored_at = now, ignored_by_user_id = tx.userId, ignored_reason = input.reason ?? null, closed_cycle_override_reason = ..., updated_at = now WHERE id = entryId`.
7. Se `updated.entryKind === "INCOME"` e `this.revenueIndexationPort`: chamar `recalculateForRevenueMutationInTx(tx, [extractAffectedScopeFromEntry(updated)], { triggerEntryId: updated.id })` (despesas indexadas em aberto caem para `0n` / *"Aguardando receita base"*; despesas já pagas/parciais geram alerta de divergência pós-pagamento sem alterar o valor pago).
8. `audit.log(tx, { contextId, action: "ENTRY_IGNORED", entityType: "financial_entry", entityId: entryId, beforeState: { status: existing.status, plannedAmountMinor: Number(existing.plannedAmountMinor) }, afterState: { status: "IGNORED", statusBeforeIgnore: existing.status, reason: input.reason ?? null }, metadata: { originType: existing.originType, recurrenceRuleId: existing.recurrenceRuleId, entryKind: existing.entryKind, closedCycleOverride: cycleCheck.isClosedCycle } })`.
9. Retornar `{ entry: enrichSingleEntryInTx(...), warnings }`.

### 5.2. `LedgerService.restoreEntry(orgId, userId, entryId, input, idempotencyKey?)`
Executar em uma única transação `uow.withTenant(...)`:
1. Verificação opcional de `idempotencyKey`.
2. `const existing = await this.findEntryOrAuditAnomaly(tx, entryId, true);` (`FOR UPDATE`).
3. `await this.authz.requireContextPermission(tx, existing.contextId, "entry:ignore");`
4. Se `existing.status !== "IGNORED"`: lançar `ConflictError("Apenas previsões ignoradas podem ser restauradas.", "CONFLICTING_STATE")` (`409`).
5. `this.closedCycleGuard.assertPeriodWritable(...)`.
6. Se `existing.subcategoryId`: chamar `assertSubcategoryMonthlySlotAvailableInTx(tx, { contextId: existing.contextId, entryKind: existing.entryKind, subcategoryId: existing.subcategoryId, competenceMonth: existing.competenceDate.slice(0, 7), excludeEntryId: existing.id })` — adquire `pg_advisory_xact_lock` e recusa com `SUBCATEGORY_MONTHLY_ENTRY_EXISTS` (`422`) caso já exista outro lançamento ativo em subcategoria única!
7. **Ordem de lock anti-deadlock (concorrência):** se duas abas executarem `createEntry` e `restoreEntry` simultaneamente na mesma subcategoria única/mês, ambos adquirem o mesmo `pg_advisory_xact_lock` por `(org, ctx, entryKind, subcategoryId, YYYY-MM)`, serializando perfeitamente a verificação! (Em `restoreEntry`, o lock da linha de `financial_entries` já foi tomado em `existing` — se uma criação concorrente não tocar nessa linha `IGNORED`, nunca há ciclo de deadlock).
8. **Determinação segura de `nextStatus` (`PD-04 = A`):**
   - Base: `prevStatus = (existing.statusBeforeIgnore ?? "PENDING") as "PLANNED" | "PENDING"`.
   - Para `originType === "MANUAL" || originType === "RECONCILIATION"`: restaurar **`prevStatus` exatamente** (não transforma previsão manual `PLANNED` em `PENDING`, preservando a regra `PD-05 = A` de Saldo Comprometido da `TASK-015`).
   - Para `originType === "RECURRENCE" || originType === "COMMITMENT"`: se `prevStatus === "PENDING"` mantém `"PENDING"`; se `prevStatus === "PLANNED"`, reavalia `dueDate <= computeOperationalWindowEnd(today, org.committedHorizonMode) ? "PENDING" : "PLANNED"`.
   - Em ambos os casos, `computeEffectiveEntryStatus(nextStatus, dueDate, today)` devolve `"OVERDUE"` automaticamente quando `dueDate < today`.
9. `UPDATE financial_entries SET status = nextStatus, status_before_ignore = NULL, ignored_at = NULL, ignored_by_user_id = NULL, ignored_reason = NULL, closed_cycle_override_reason = ..., updated_at = now WHERE id = entryId`.
10. **Cascata bidirecional:**
    - Se `updated.entryKind === "INCOME"` e `this.revenueIndexationPort`: chamar `recalculateForRevenueMutationInTx(...)` (recompõe despesas indexadas abertas vinculadas).
    - **Caso de borda (despesa indexada restaurada):** se `updated.entryKind === "EXPENSE"` e `updated.amountMode === "PERCENTAGE_OF_REVENUE"` e `updated.indexPercentageBps` e `updated.indexTargetType` e `this.revenueIndexationPort`: recalcular `plannedAmountMinor`, `lastComputedBaseMinor` e `lastComputedAt` via `validateAndComputeForEntryInTx` (pois enquanto estava `IGNORED`, o recálculo automático a pulou!).
11. **Consistência defensiva de compromisso:** se `updated.commitmentId` e o compromisso pai estiver com `status = 'SETTLED'`, reabrir `financial_commitments.status` para `'ACTIVE'`.
12. `audit.log(tx, { contextId, action: "ENTRY_RESTORED", entityType: "financial_entry", entityId: entryId, beforeState: { status: "IGNORED", statusBeforeIgnore: existing.statusBeforeIgnore, ignoredAt: existing.ignoredAt?.toISOString() ?? null, ignoredByUserId: existing.ignoredByUserId, ignoredReason: existing.ignoredReason }, afterState: { status: nextStatus, plannedAmountMinor: Number(updated.plannedAmountMinor), reason: input.reason ?? null }, metadata: { originType: existing.originType, recurrenceRuleId: existing.recurrenceRuleId, closedCycleOverride: cycleCheck.isClosedCycle } })`.

---

## 6. Inventário Exaustivo de Pontos Backend (`CANCELLED` / `IGNORED` / Mappers)

### 6.1. Matriz de Mudanças por Módulo e Arquivo

| Arquivo | Linha(s) | Comportamento Atual | Mudança Necessária |
| :--- | :--- | :--- | :--- |
| [schema.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/infrastructure/schema.ts#L64-L129) | `64-129` | Sem colunas `ignored_*` / `status_before_ignore` | Adicionar `ignoredAt`, `ignoredByUserId`, `ignoredReason`, `statusBeforeIgnore` |
| [balance-calculator.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/domain/balance-calculator.ts#L31-L87) | `31-45`, `61-70` | `computeEffectiveEntryStatus` devolve `status` se não aberto; `computeEntrySettlementTransition` recusa com código cru `status` | Manter retorno `"IGNORED"` (nunca `OVERDUE`); humanizar rótulo de erro em `computeEntrySettlementTransition` |
| [subcategory-uniqueness.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/subcategory-uniqueness.ts#L199) | `199` | `ne(financialEntries.status, "CANCELLED")` | Trocar para `notInArray(financialEntries.status, ["CANCELLED", "IGNORED"])` |
| [classification-prefill-queries.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/classification-prefill-queries.ts#L223) | `223`, `251`, `383` | Exclui apenas `"CANCELLED"` em lookup do mês, `openCandidates` e histórico | Trocar `223` e `383` para `notInArray(..., ["CANCELLED", "IGNORED"])`; em `251`, adicionar `&& s.status !== "IGNORED"` |
| [ledger-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/application/ledger-service.ts) | `176-232` | `toEntryDto` sem campos `ignored*` | Mapear `ignoredAt`, `ignoredByUserId`, `ignoredReason`, `statusBeforeIgnore`; resolver `ignoredByUserName` em batch em `enrichEntriesInTx` quando houver `ignoredByUserId` não nulo (sem N+1) |
| `ledger-service.ts` | `898-1040` | `listEntries` retorna `CANCELLED` por padrão | Aplicar `includeIgnored` (default `false` salvo se `query.status` contiver `"IGNORED"`); criar método `getIgnoredSummary` (soma `BigInt` por moeda) |
| `ledger-service.ts` | `1108-1116` | `matchPendingEntryId` allowlist | Mensagem humana: `"Esta previsão já foi liquidada, cancelada ou ignorada por outra operação."` |
| `ledger-service.ts` | `1422-1426` | `updateEntry` bloqueia `CANCELLED` | Bloquear também `existing.status === "IGNORED"` (`RN-10`) |
| `ledger-service.ts` | `2234` | `cancelEntry` bloqueia `CANCELLED` | Bloquear também `existing.status === "IGNORED"` (orientar restaurar se quiser cancelar definitivamente) |
| `ledger-service.ts` | `2479-2539` | `uploadAttachment` não checa status | Bloquear `entry.status === "IGNORED"` (`RN-10`) |
| `ledger-service.ts` | `2607` | `getPlannedVsActualReport`: `ne(status, "CANCELLED")` | Trocar para `notInArray(financialEntries.status, ["CANCELLED", "IGNORED"])` |
| `ledger-service.ts` | novo | Inexistente | Adicionar `ignoreEntry` e `restoreEntry` (seções 5.1 e 5.2) |
| `ledger-service.ts` | `1816`, `2314` | `applySettlementInTx` allowlist; `deleteEntry` exige `entry:cancel` | Manter inalterados (`entry:cancel` continua restrito) |
| [four-balances-calculator.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/reserves/domain/four-balances-calculator.ts#L45-L95) | `47`, `89-95` | Allowlist `PENDING`/`PARTIALLY_SETTLED`/`PLANNED` | Atualizar comentário (linha 47); `IGNORED` já contribui `0n` |
| [balance-summary-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/reserves/application/balance-summary-service.ts#L298-L316) | `298-316`, `540-557` | Allowlist `PENDING`/`PARTIALLY_SETTLED`/`PLANNED` | Já exclui `IGNORED` no SQL — cobrir com teste de regressão |
| [reporting-repository.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/reporting/infrastructure/reporting-repository.ts#L148) | `148` | `listEntriesForCompetenceRangeInTx`: `ne(status, "CANCELLED")` | Trocar para `notInArray(financialEntries.status, ["CANCELLED", "IGNORED"])` |
| `reporting-repository.ts` | `379-383` | `listOpenEntriesForCashFlowInTx` allowlist | Já exclui `IGNORED` (protege Fluxo de Caixa e Alertas) |
| `reporting-repository.ts` | `434-453` | `listActiveRecurrencesInTx` monta `existingKeys` sem filtro de status | **MANTER sem filtro de status** + também coletar `ignoredSlotsByRuleId` (registros `status = 'IGNORED'`) para barrar projeção virtual pós-mudança de calendário |
| [dre-engine.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/reporting/domain/dre-engine.ts#L81) | `81` | `entry.status === "CANCELLED"` | Trocar para `entry.status === "CANCELLED" \|\| entry.status === "IGNORED"` |
| [export-csv-builder.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/reporting/domain/export-csv-builder.ts#L381) | `372-382` | `ENTRY_STATUS_LABELS` sem `IGNORED` | Adicionar `IGNORED: "Ignorada (não ocorreu)"` |
| [reporting-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/reporting/application/reporting-service.ts#L286) | `286`, `873-905`, `1344`, `1490-1515` | Verifica `!== "CANCELLED"` / `=== "CANCELLED"` | Incluir `"IGNORED"` em `286`, `889`, `1344`; aplicar `shouldSkipSlotDueToIgnoredOccurrence` em `876-877` (antes de emitir projeção virtual); `1490-1515` já fica protegido por `listOpenEntriesForCashFlowInTx` |
| [organization-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/organization/application/organization-service.ts#L646) | `646`, `1624`, `2045`, `2054` | `ne(status, "CANCELLED")` / `status <> 'CANCELLED'` *(achado adicional de varredura completa!)* | `646`: `notInArray(..., ["CANCELLED", "IGNORED"])`; `1624`, `2045`, `2054`: `status NOT IN ('CANCELLED', 'IGNORED')` |
| [recurrence-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/recurrence-service.ts) | `196-197` | `toEntryDto` sem `ignored*` | Mapear `ignoredAt`, `ignoredByUserId`, `ignoredReason`, `statusBeforeIgnore` |
| `recurrence-service.ts` | `811` | `hasNonCancelledEntriesInActiveCycles`: `ne(status, "CANCELLED")` | Trocar para `notInArray(financialEntries.status, ["CANCELLED", "IGNORED"])` |
| `recurrence-service.ts` | `1496`, `1518` | `editOccurrenceInScope` bloqueia `SETTLED`/`CANCELLED` | Adicionar `entry.status === "IGNORED"` (orientar restaurar antes de editar na série) |
| `recurrence-service.ts` | `1198`, `1346`, `2554` | `pauseRecurrence` / `endRecurrence` / `propagateRuleChangesToOpenEntriesInTx` allowlist `PLANNED`/`PENDING` | Já protegem `IGNORED` contra cancelamento em massa, overwrite e poda de órfãos |
| `recurrence-service.ts` | `2350-2407` | `generateForRangeInTx` protege apenas via `entries_rec_idemp_uq` e conflito de subcategoria ativa | Adicionar guarda `shouldSkipSlotDueToIgnoredOccurrence` (seção 6.2 abaixo) para proteger mudança de calendário/frequência |
| [recurrence-reconciliation-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/recurrence-reconciliation-service.ts#L309-L380) | `309-380` | `existingRows` sem filtro de status | **MANTER sem filtro**; selecionar também `status` e `competenceDate` (`dueDate`) e reutilizar `shouldSkipSlotDueToIgnoredOccurrence` no dry-run |
| [annual-cycle-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/annual-cycle-service.ts) | `154-155`, `197`, `1478` | `toEntryDto` sem `ignored*`; `ne(status, "CANCELLED")` em `listCycles` e `buildCycleDetailInTx` | Mapear `ignored*`; trocar `197` e `1478` para `notInArray(..., ["CANCELLED", "IGNORED"])`; `453`, `1295`, `1790` já são allowlists |
| [simulation-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/simulation-service.ts#L1089) | `1089` | `ne(status, "CANCELLED")` | Trocar para `notInArray(financialEntries.status, ["CANCELLED", "IGNORED"])`; `721`, `763`, `875` já são allowlists |
| [projection-engine.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/domain/projection-engine.ts#L140) | `140` | `e.status === "CANCELLED"` | Trocar para `e.status === "CANCELLED" \|\| e.status === "IGNORED"` |
| [cycle-suggestion-engine.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/domain/cycle-suggestion-engine.ts#L176) | `176`, `477`, `519` | `status !== "CANCELLED"` | Trocar para `status !== "CANCELLED" && status !== "IGNORED"` |
| [revenue-indexation-engine.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/domain/revenue-indexation-engine.ts#L26-L47) | `26`, `44` | `case "CANCELLED":` (default já retorna `0n`) | Adicionar `case "IGNORED":` explícito retornando `0n` e atualizar comentário |
| [revenue-indexation-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/revenue-indexation-service.ts) | `457`, `476`, `939`, `1809-1810` | `ne(status, "CANCELLED")` + `enrichEntryDtosInTx` sem `ignored*` | Trocar `457`, `476`, `939` para `notInArray(..., ["CANCELLED", "IGNORED"])`; mapear `ignored*` em `1809-1810`; `757` já é allowlist `PLANNED`/`PENDING` |
| [commitment-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/commitment-service.ts) | `80`, `191-192`, `283`, `1955` | `entryStatusLabelPt`, `toEntryDto`, contagem de abertas/saldo | Adicionar `case "IGNORED": return "ignorada"`, mapear `ignored*`, excluir `"IGNORED"` defensivamente em `283` e `1955` (`759`, `803`, `1283`, `1478`, `1651`, `1910` já são allowlists) |
| [operational-window-job.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/application/operational-window-job.ts#L73) | `73`, `167` | Filtra `status = 'PLANNED'` | Nenhuma mudança necessária (`IGNORED` nunca é promovido) |

> **Observação arquitetural de limpeza (opcional, sem bloquear escopo):** existem 5 mappers `toEntryDto` duplicados (`ledger-service.ts`, `recurrence-service.ts`, `annual-cycle-service.ts`, `commitment-service.ts`, `revenue-indexation-service.ts`). O Developer pode apenas adicionar os 4 campos em todos ou extrair um helper compartilhado `mapIgnoredFieldsFromRow(row)` em `apps/api/src/modules/ledger/domain/`.

### 6.2. Helper Puro de Proteção de Recorrência em Mudança de Calendário (`RF-004`)
Criar função pura em `apps/api/src/modules/planning/domain/recurrence-calculator.ts`:

```ts
export interface IgnoredOccurrenceRef {
  readonly occurrenceKey: string | null;
  readonly competenceDate: string; // YYYY-MM-DD
  readonly dueDate: string;        // YYYY-MM-DD
}

export function shouldSkipSlotDueToIgnoredOccurrence(params: {
  frequency: string;
  customIntervalUnit?: string | null;
  customIntervalValue?: number | null;
  slot: { occurrenceKey: string; competenceDate: string; dueDate: string };
  ignoredOccurrences: readonly IgnoredOccurrenceRef[];
}): boolean
```

Regras determinísticas:
1. Se algum registro ignorado tiver `occ.occurrenceKey === slot.occurrenceKey`: **`true`** (todas as frequências — também reforçado no banco por `entries_rec_idemp_uq`).
2. Se **não sub-mensal** (`!isSubMonthlyRecurrenceFrequency(...)` — `MONTHLY`, `QUARTERLY`, `SEMI_ANNUAL`, `ANNUAL`, `CUSTOM >= 28d/4w/1m`): se existir ocorrência `IGNORED` da **mesma `recurrence_rule_id`** com `occ.competenceDate.slice(0, 7) === slot.competenceDate.slice(0, 7)`: **`true`** — independe de `allowMultipleMonthlyEntries` ou `subcategoryId` ou novo `nominalDay`!
3. Se **`SEMI_MONTHLY`**: se existir ocorrência `IGNORED` da mesma regra no mesmo `YYYY-MM` e mesma quinzena (`Number(day) <= 15` vs `> 15`): **`true`**.
4. Se **`DAILY` / `WEEKLY` / `BIWEEKLY_14D`**: protege exclusivamente por `occurrenceKey` exata (não suprime as demais semanas/dias do mês!).

**Reutilizado em 3 locais:**
- `RecurrenceService.generateForRangeInTx` (inserção real);
- `RecurrenceReconciliationService` (contagem `--dry-run`);
- `ReportingService` / `listActiveRecurrencesInTx` (projeção virtual do Fluxo de Caixa).

---

## 7. Arquitetura de Frontend (`apps/web/src/`)

### 7.1. Camada de Serviços e Infraestrutura Compartilhada
- **[services.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/api/services.ts#L1080-L1143)** (`ledgerApi`):
  - `ignoreEntry(entryId: string, payload: IgnoreEntryRequest)` -> `POST /entries/:id/ignore` (envia `idempotencyKey: generateIdempotencyKey()`).
  - `restoreEntry(entryId: string, payload?: RestoreEntryRequest)` -> `POST /entries/:id/restore` (envia `idempotencyKey: generateIdempotencyKey()`).
  - `getIgnoredSummary(contextId: string, query: IgnoredEntriesSummaryQuery)` -> `GET /contexts/:id/entries/ignored-summary`.
  - `listEntries`: tipar e encaminhar `includeIgnored?: boolean`.
- **[ToastProvider.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/app/providers/ToastProvider.tsx#L19-L57)**:
  - Adicionar `durationMs?: number` opcional em `ToastItem` (default `4200`; toasts de **Desfazer** usam `7000` ms para janela confortável de clique, mantendo pausa no hover).
- **[Badge.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/ui/Badge.tsx#L142-L148)**:
  - Novo `case "IGNORED"` com ícone `EyeOff` (`lucide-react`), rótulo `"Ignorada"`, `title="Não ocorreu neste mês"`, cor neutra suave (`bg-[var(--bg-surface-subtle)] text-[var(--text-secondary)] border border-[var(--border-hairline)]`, contraste mínimo AA, sem vermelho).
- **[humanizeError.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/errors/humanizeError.ts)**:
  - Em `AUDIT_ACTION_LABELS`: `ENTRY_IGNORED: "Previsão ignorada (não ocorreu)"`, `ENTRY_RESTORED: "Previsão restaurada"`.
  - No regex de sanitização (linha 138): incluir `ENTRY_IGNORED|ENTRY_RESTORED|IGNORED` (com `\b`, garantindo nunca bloquear `"ignorada"`/`"ignorado"` em PT-BR).
- **[AuditLogPage.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/audit/AuditLogPage.tsx#L185-L195)**:
  - Adicionar `IGNORED: "Ignorada (não ocorreu)"` em `ENUM_VALUE_LABELS` e rótulos humanos para `ignoredReason`, `statusBeforeIgnore`, `ignoredAt`.
- **[TeamPermissionsPage.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/settings/TeamPermissionsPage.tsx#L35-L49)**:
  - Adicionar `{ code: "entry:ignore", label: "Ignorar e restaurar previsões em aberto" }` em `ASSIGNABLE_MARCO1_PERMS`.

### 7.2. Novo Componente Modal Reutilizável (`IgnoreEntryModal`)
Em [EntryActionModals.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/EntryActionModals.tsx):
- **Props:**
  - `entry: FinancialEntryDto | null`
  - `variant?: "default" | "recurrence"`
  - `onClose: () => void`
  - `onSuccess: (updated: FinancialEntryDto) => void | Promise<void>`
- **Comportamento & Ergonomia (`PD-03 = A`, `TASK-016`):**
  - Compacto, compatível com notebooks menores (`max-h` e rodapé fixo visível sem scroll interno excessivo).
  - Título: `"Ignorar esta previsão?"` (`variant="recurrence"` -> `"Ignorar este mês?"`).
  - Subtítulo: título do lançamento + valor formatado + vencimento.
  - Texto explicativo de 1–2 linhas:
    - Padrão: *"Ela sai das pendências, do saldo comprometido e do previsto do mês. Você pode restaurar quando quiser."*
    - Se `entry.recurrenceRuleId`: *"Ignora apenas MM/AAAA. Os próximos meses da recorrência continuam normalmente."*
    - Se `entry.entryKind === "INCOME"`: *"Despesas vinculadas a % desta receita serão recalculadas automaticamente."*
  - Campo **"Motivo (opcional)"** (`maxLength={500}`) + 3 chips clicáveis de preenchimento rápido (`"Não ocorreu neste mês"`, `"Isenção / cortesia"`, `"Adiado sem nova data"`).
  - Campo **"Motivo para alterar ano já encerrado"** (mín. 5 chars): exibido dinamicamente caso a API responda `CLOSED_CYCLE_JUSTIFICATION_REQUIRED`.
  - Botões: **`Voltar`** (`secondary`) e **`Confirmar e ignorar`** (`subtle` / neutro — **nunca vermelho `danger`**).
  - Foco inicial gerenciado e `Esc` fecha sem ignorar (`RNF-006`).

### 7.3. Integração nas Telas

| Tela / Arquivo | Comportamento Especificado |
| :--- | :--- |
| **`OverviewPage.tsx`** (`PD-07 = B1` + pedido explícito do PO) | - Mantém busca atual (`OVERDUE` + `PENDING,PARTIALLY_SETTLED` do mês — **sem** incluir `PLANNED` futuro).<br>- Busca `ledgerApi.getIgnoredSummary(ctxId, { from, to, dateField: "competence", dreEligibleOnly: true })` em paralelo em `loadOverview()`.<br>- Na seção **"Pendências e vencimentos do mês"**: renderiza botão discreto **`Ignorar`** (`variant="ghost"`, `size="sm"`, `aria-label="Ignorar previsão [título]"`) em cada linha elegível (`canIgnore && entry.settledAmountMinor === 0 && !entry.commitmentId && (entry.status === "PLANNED" \|\| entry.status === "PENDING")`). Nunca exibido em `PARTIALLY_SETTLED` ou `COMMITMENT`.<br>- Ao confirmar: fecha modal, atualiza overview + workspace + `notifyDataChanged()`, e exibe toast *"Previsão ignorada (não ocorreu)."* com ação **`Desfazer`** (`restoreEntry`, `durationMs: 7000`).<br>- Na seção **"Planejado vs. Realizado"**: se `ignoredSummary.totalCount > 0`, exibe rodapé discreto por moeda (ex.: *"1 previsão ignorada neste mês (R$ 200,00)"*) com link **`Ver ignoradas`** para `/ledger?status=IGNORED&from=${from}&to=${to}&dateField=competence`. |
| **`LedgerPage.tsx`** (`PD-07 = A1`) | - Lê `status`, `from`, `to`, `dateField` da URL inicial para suportar deep link do Painel.<br>- Novo estado `showIgnored` (default `false`), enviado como `includeIgnored: showIgnored`.<br>- `<select id="flt-status">`: rótulo `""` -> `"Todas (exceto ignoradas)"` (ou `"Todas"` se `showIgnored`), adiciona `<option value="IGNORED">Ignorada (não ocorreu)</option>`.<br>- Toggle/checkbox na barra de filtros: **`Mostrar ignoradas (N)`**, alimentado por `getIgnoredSummary` do filtro atual (ocultando contador quando `0`).<br>- Coluna **Ações**: prioriza botão **`Ignorar`** para elegíveis (`canIgnore`) e **`Restaurar`** para linhas `IGNORED` (`canIgnore`); reduz destaque visual da lixeira (**Excluir**) para evitar clique acidental.<br>- Estilo da linha `IGNORED`: texto suavizado neutro (sem vermelho, sem riscado agressivo de erro) + badge **`Ignorada`**.<br>- `entriesTotals` (`:401`): ignorar `e.status === "IGNORED"` junto com `CANCELLED`.<br>- `entryStatusLabelPt` (`:66`) / CSV (`:379`): `IGNORED` -> `"Ignorada (não ocorreu)"`.<br>- `SafeDeleteConfirmModal` (`RF-009`): quando `deleteTarget.recurrenceRuleId` (ou previsão elegível), exibe alerta humano explicando que excluir pode recriar a recorrência na reconciliação e adiciona alternativa **`Ignorar em vez de excluir`** (abre `IgnoreEntryModal`). |
| **`EntryDetailDrawer.tsx`** | - Permissão `canIgnore = hasPermission(contextId, "entry:ignore")`.<br>- Quando elegível (`!hasSettledValue && !entry.commitmentId && (PLANNED \|\| PENDING)`): botão **`Ignorar previsão`** separado de **`Cancelar lançamento`** (`entry:cancel`) e **`Excluir definitivamente`** (`entry:cancel`), mantendo rodapé compacto compatível com `TASK-016`.<br>- Quando `IGNORED`: exibe bloco informativo neutro (sem vermelho!) *"Ignorada em [data] por [usuário]"* + motivo (se houver) + botão **`Restaurar previsão`** (`canIgnore`).<br>- Bloqueia edição, baixa, confirmação e upload de comprovantes quando `IGNORED` (`RN-10`), com dica clara *"Restaure esta previsão para editar, anexar comprovantes ou dar baixa."* |
| **`QuickEntryDrawer.tsx`** | - Em `rawPendingMatches` (`:1202-1209`): excluir `IGNORED` (`entry.status` e `entry.effectiveStatus`).<br>- Nos banners `OPEN_FORECAST` (`:2402+`) e `isSubcategoryOpenDuplicateUnpaid` (`:2158+`): botão **`Ignorar esta previsão`** (quando `canIgnore && settledAmountMinor === 0 && !commitmentId`). Ao confirmar: dispara recarga imediata do `classification-prefill`, limpa `selectedMatch`, remove o bloqueio no formulário e exibe toast com **`Desfazer`**. *(Atenção: `IgnoreEntryModal` renderizado com `z-index` acima do Drawer).* |
| **`RecurrencesPage.tsx`** | - No drawer **Ocorrências da recorrência** (`:1132-1200`): usa `canIgnore = hasPermission(activeContext.id, "entry:ignore")` (habilita `OPERATOR`).<br>- Ocorrência elegível: botão **`Ignorar mês`** -> `IgnoreEntryModal` (`variant="recurrence"`).<br>- Ocorrência `IGNORED`: estilo neutro + badge **`Ignorada`** + botão **`Restaurar mês`** (chama `restoreEntry` + toast + recarrega detalhe da regra). |
| **`OccurrenceScopeEditModal.tsx`** | - Adicionar `entry.status === "IGNORED"` em `isImmutableStatus` (`:160`) com mensagem humana (`:342`): *"Esta previsão está ignorada. Restaure-a antes de editar na série."* |
| **`IndexedExpenseConfigFields.tsx`** | - Em `:140`: filtrar `e.status !== "IGNORED"` junto com `CANCELLED`. |
| **`CommitmentsPage.tsx`** | - Em `:1154`: adicionar `inst.status === "IGNORED"` junto com `CANCELLED` para estilo esmaecido defensivo. |

---

## 8. Matriz de Erros Humanos e Prevenção de Vazamento Técnico (`RF-014`)

| Situação / Erro API | Código HTTP / Interno | Mensagem Humana Exibida |
| :--- | :--- | :--- |
| Já está ignorada (aba concorrente) | `409 CONFLICTING_STATE` | *"Esta previsão já está marcada como ignorada."* |
| Lançamento já cancelado | `422 BUSINESS_RULE_VIOLATION` | *"Este lançamento já foi cancelado definitivamente e não pode ser ignorado."* |
| Valor pago/recebido > 0 | `422 IMMUTABLE_SETTLED_ENTRY` | *"Não é possível ignorar um lançamento que já possui valor pago ou recebido. Desfaça o pagamento ou recebimento (estorno) antes de ignorar — ou finalize com o valor já pago."* |
| Parcela de financiamento/compromisso | `422 BUSINESS_RULE_VIOLATION` | *"Parcelas de financiamentos ou parcelamentos seguem o contrato original. Para ajustar, isentar ou encerrar parcelas, use Renegociar ou Cancelar compromisso."* |
| Restaurar subcategoria única ocupada | `422 SUBCATEGORY_MONTHLY_ENTRY_EXISTS` | Mensagem existente com nome da subcategoria, mês, status e valor do lançamento que ocupa o slot. |
| Ano encerrado sem justificativa | `422 CLOSED_CYCLE_JUSTIFICATION_REQUIRED` | Modal exibe campo de motivo obrigatório (mín. 5 caracteres) para alteração em ano encerrado. |
| Sem permissão (`VIEWER` ou sem `entry:ignore` / `cycle:override_closed`) | `403 FORBIDDEN` / `CLOSED_CYCLE_MODIFICATION_DENIED` | *"Você não tem permissão para ignorar ou restaurar previsões neste perfil."* / *"Apenas quem tem permissão pode alterar anos já encerrados."* |
| Restaurar não ignorada | `409 CONFLICTING_STATE` | *"Apenas previsões ignoradas podem ser restauradas."* |

---

## 9. Estratégia de Testes e Critérios de Verificação (QA)

1. **Migração e Banco:** testar `0012` em banco sintético com dados `PLANNED`/`PENDING`/`PARTIALLY_SETTLED`/`SETTLED`/`CANCELLED` e membros `OWNER`/`MANAGER`/`OPERATOR`/`CUSTOM`/`VIEWER`; validar 35 tabelas RLS, 5 índices parciais recriados, `entries_rec_idemp_uq` inalterado, constraint `financial_entries_ignored_consistency_chk` e backfill de `entry:ignore`.
2. **Testes Unitários (Domain):**
   - `computeEffectiveEntryStatus("IGNORED", passado, hoje) === "IGNORED"` (nunca `OVERDUE`).
   - `computeFourBalances` com despesa `IGNORED` -> `committedBalanceMinor` e `freeBalanceMinor` inalterados.
   - `computeEffectiveEntryDreAmount` (`EFFECTIVE_COMPETENCE` e `SETTLED_ONLY`) -> `null`.
   - `resolveRevenueEntryBaseContributionMinor` -> `0n`.
   - `shouldSkipSlotDueToIgnoredOccurrence` cobrindo `MONTHLY` (dia mudou de 10 para 15), `SEMI_MONTHLY` (quinzena 1 vs. quinzena 2), `WEEKLY`/`BIWEEKLY_14D`/`DAILY` (chave exata).
   - `cycle-suggestion-engine` e `projection-engine` ignorando `IGNORED`.
   - `serializeEntriesToCsv` -> `"Ignorada (não ocorreu)"`.
3. **Testes de Integração (API + PostgreSQL Real + RLS):**
   - Ignorar despesa e receita `PLANNED`, `PENDING` e `OVERDUE` (com e sem motivo); validar `audit_logs` (`ENTRY_IGNORED`), `ignored_*`, `status_before_ignore`.
   - Recusar `PARTIALLY_SETTLED`, `SETTLED`, `CANCELLED`, `COMMITMENT`, `VIEWER` (`403`), outro tenant (`404` + evento de segurança), `OPERATOR` chamando `cancel`/`delete` (`403`).
   - Permitir `OPERATOR` chamar `ignore` e `restore` em ano aberto; negar `OPERATOR` em ano `CLOSED` (`403`).
   - Validar `OWNER` em ano `CLOSED` exigindo motivo >= 5 chars e gravando override auditado.
   - Validar **regressão zero** com 1 previsão `IGNORED` em: Quatro Saldos, Planejado vs. Realizado, `ignored-summary`, Fluxo de Caixa (realizado + projetado + projeção virtual de recorrência), DRE, Centros de Custo, Alertas, Ciclos Anuais, Simulações, `organization-service` (consolidado, rebaixar categoria, mesclar categoria), `classification-prefill`.
   - **Recorrências:** ignorar 1 mês -> reconciliação / geração manual / retomada / edição de regra (`nominalDay` alterado!) não recriam o mês e não afetam os demais meses.
   - **Unicidade & Concorrência:** ignorar subcategoria única -> criar novo lançamento no mês -> tentar restaurar em paralelo -> 1 sucesso ou recusa `422 SUBCATEGORY_MONTHLY_ENTRY_EXISTS` sem estado inconsistente; duplo clique simultâneo em `ignore` gera 1 `ENTRY_IGNORED` e 1 `409`.
   - **Indexação em cascata (dupla):** ignorar receita base -> despesa aberta cai para `0n` (`awaitingBaseRevenue`) e despesa paga gera divergência; restaurar receita -> despesa aberta recompõe valor; restaurar despesa indexada -> recalcula contra base atual!
   - **Listagem padrão:** `GET /entries` sem `status` e sem `includeIgnored` omite `IGNORED`; `?includeIgnored=true` e `?status=IGNORED` retornam.
4. **Testes Frontend (Vitest / Testing Library):**
   - `OverviewPage`: botão **Ignorar** aparece para `OPERATOR`/`MANAGER`/`OWNER` apenas em `settledAmountMinor === 0` e não-`COMMITMENT`; confirmação sem motivo; saldo comprometido/livre e contador atualizam; toast exibe **Desfazer**; resumo discreto aparece quando `ignoredSummary.totalCount > 0` com link para `/ledger`.
   - `LedgerPage`: oculta `IGNORED` por padrão, toggle `Mostrar ignoradas (N)` e `<option value="IGNORED">`, `Restaurar`, alerta em `SafeDeleteConfirmModal` para recorrência com botão **Ignorar em vez de excluir**, CSV com `"Ignorada (não ocorreu)"`.
   - `QuickEntryDrawer`: botão **Ignorar esta previsão** no banner de previsão aberta / subcategoria única libera imediatamente o formulário.
   - `RecurrencesPage`: `Ignorar mês` e `Restaurar mês` acessíveis para `OPERATOR`.
   - `EntryDetailDrawer`: bloco neutro com autor/data/motivo e botão `Restaurar previsão`; edição/anexo bloqueados quando `IGNORED`.
   - Zero exposição de códigos internos (`IGNORED`, `ENTRY_IGNORED`, `SUBCATEGORY_MONTHLY_ENTRY_EXISTS`, etc.) via `humanizeError`.

## Registro de aprovação da retomada

2026-12-25 — O PO confirmou nesta conversa: “Confirmo, pode continuar”, em resposta à aprovação das arquiteturas TASK-016/017, direção visual TASK-016 e correções descritas nos pareceres de revisão. Escopo aprovado: corrigir Escape, justificativa de restauração e invariante no banco, seguido de QA e revisão independente. Publicação exige decisão separada.

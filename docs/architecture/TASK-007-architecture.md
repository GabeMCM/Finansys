# TASK-007 — Arquitetura Técnica: Despesas Variáveis Indexadas a Percentual sobre Receita

- **ID da Demanda:** TASK-007
- **Etapa do Roadmap:** Etapa 8 — Despesas Variáveis Indexadas (`Pensão Alimentícia`, `Comissões`, `Royalties`, `Repasses`)
- **Status:** Proposta Arquitetural para Aprovação do PO (`WAITING_APPROVAL`)
- **Data:** 2026-12-03
- **Responsável:** Solution Architect
- **Referências:**
  - Requisitos Aprovados: [TASK-007-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-007-requirements.md)
  - ADRs Etapa 8: [TASK-007-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-007-adr.md) (`ADR-028` a `ADR-031`)
  - Controle da Demanda: [TASK-007.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-007.md)

---

## 1. Visão Geral e Integração Transversal

A **TASK-007** introduz o formato **`PERCENTAGE_OF_REVENUE`** (`% sobre receita`) em **despesas avulsas** (`financial_entries`) e **regras de recorrência de despesa** (`recurrence_rules`), mantendo o formato padrão **`FIXED`** 100% livre de burocracia e preservando **fonte única de verdade** ao manter `financial_entries.planned_amount_minor` sincronizado atomicamente em cascata para despesas em aberto (`PLANNED` / `PENDING`), enquanto protege de forma absoluta despesas já liquidadas (`SETTLED` / `PARTIALLY_SETTLED`) por meio da tabela dedicada de divergências pós-pagamento (`indexed_expense_divergences`).

```mermaid
flowchart TD
    Mutation["Mutacao em Receita Base (Ledger / Recurrence / Commitment / Simulation)"] -->|"Mesma TenantTransaction RLS"| Cascade["RevenueIndexationService (Cascade Port)"]

    Cascade --> Engine["RevenueIndexationEngine (Puro BigInt + ROUND_HALF_UP)"]
    Currency["CurrencyService (Cotacao da competencia, zero fallback 1:1)"] -->|"Se moeda distinta"| Engine

    Engine --> Branch{"Status da Despesa Indexada"}
    Branch -->|"PLANNED ou PENDING"| Sync["Atualiza planned_amount_minor + last_computed_base_minor atomicamente"]
    Branch -->|"SETTLED ou PARTIALLY_SETTLED"| Freeze["Preserva valor pago e movimentacao intactos -> Upsert em indexed_expense_divergences"]

    Sync --> Consumers["Consumidores Unificados sem Duplicacao"]
    Consumers --> FourBal["BalanceSummaryService (Saldo Comprometido & Livre)"]
    Consumers --> CF["CashFlowEngine (Caixa Projetado 30-365d + Slots Virtuais)"]
    Consumers --> DRE["DreEngine (Competencia)"]
    Consumers --> Dash["ExecutiveDashboardEngine (KPIs + Alertas)"]
    Freeze --> Dash
```

### Princípios Arquiteturais Inegociáveis
1. **Zero Atrito no Padrão (`RF-084.1`):** `amount_mode = 'FIXED'` continua padrão; campos percentuais e de vínculo permanecem nulos quando o usuário lança despesas comuns.
2. **Apenas `EXPENSE -> INCOME` Intra-Contexto (`RNF-057`, `RNF-058`):** Garantido em tripla camada (Zod, `CHECK` SQL + FKs compostas `(..., organization_id, context_id)` e trigger PostgreSQL `enforce_indexed_target_is_income()`), eliminando qualquer possibilidade de ciclo ou vínculo cruzado entre organizações/contextos.
3. **Precisão Absoluta em `BigInt` (`RNF-055`, `PD-05`):** Percentual em `basis_points` (`1..10000`, onde `30,00% = 3000`, `0,01% = 1`, `100,00% = 10000`) com cálculo via `divideBigIntRoundHalfUp(baseMinor * BigInt(bps), 10_000n)` e zero ponto flutuante.
4. **Imutabilidade Bancária Pós-Liquidação (`PD-03`):** Despesas já `SETTLED` ou `PARTIALLY_SETTLED` nunca são reescritas automaticamente; diferenças pós-pagamento geram alerta auditável não-bloqueante em `indexed_expense_divergences` com ação de despesa complementar em 1 clique.

---

## 2. Estrutura de Arquivos e Camadas DDD

```text
packages/money/src/
├── percentage.ts                         # parsePercentageBps, formatPercentageBpsBR, computeIndexedAmountMinor (BigInt)
└── index.ts                              # Reexporta helpers percentuais

packages/contracts/src/
├── common/
│   ├── envelope.ts                       # + FinancialWarningCode: INDEXED_EXPENSE_POST_PAYMENT_DIVERGENCE,
│   │                                     #   INDEXED_EXPENSE_ZERO_BASE, INDEXED_RECURRENCE_UPDATED
│   └── errors.ts                         # + ErrorCode: INDEXED_TARGET_MUST_BE_INCOME, INDEXED_CYCLE_FORBIDDEN,
│                                         #   INDEXED_DIVERGENCE_ALREADY_RESOLVED
├── ledger.ts                             # + AmountModeSchema, IndexTargetTypeSchema, IndexationSpecSchema,
│                                         #   IndexationMetadataDtoSchema em FinancialEntryDto, Create/UpdateEntryRequest
├── planning.ts                           # + IndexationSpec em RecurrenceRuleDto / CreateRecurrenceRequest /
│                                         #   UpdateRecurrenceRequest / EditOccurrenceInScopeRequest / AnnualBudgetItemDto;
│                                         #   PreviewIndexedExpenseRequest/Response; IndexedExpenseDivergenceDto;
│                                         #   CreateComplementFromDivergenceRequest/Response
└── reporting.ts                          # + ProactiveAlertCode: INDEXED_EXPENSE_POST_PAYMENT_DIVERGENCE

apps/api/
├── drizzle/
│   └── 0007_revenue_indexed_expenses_stage8.sql
└── src/
    ├── shared/db/schema.ts               # Reexporta indexedExpenseDivergences
    ├── app.ts                            # Instancia RevenueIndexationService e conecta nas portas de Ledger/Planning/Reporting
    └── modules/
        ├── planning/
        │   ├── domain/
        │   │   ├── revenue-indexation-engine.ts   # Motor puro BigInt (base por status, preview, explicação PT-BR)
        │   │   ├── cycle-suggestion-engine.ts     # Preserva fórmula percentual em sugestões do próximo ciclo (PD-04/RF-090)
        │   │   └── projection-engine.ts           # Propagação dinâmica de receitas simuladas no What-If
        │   ├── application/
        │   │   ├── revenue-indexation-port.ts     # Interface RevenueIndexationCascadePort desacoplada para LedgerService
        │   │   ├── revenue-indexation-service.ts  # Motor transacional: preview, cálculo, cascata FOR UPDATE, divergências e complemento
        │   │   ├── recurrence-service.ts          # Suporte a regras percentuais e propagação em escopos (ONLY_THIS / THIS_AND_FUTURE / ENTIRE_RULE)
        │   │   ├── annual-cycle-service.ts        # Revisão reativa de itens orçamentários percentuais e ativação ordenada
        │   │   ├── commitment-service.ts          # Disparo de cascata quando compromisso RECEIVABLE cria/altera/liquida/cancela receita
        │   │   └── simulation-service.ts          # Passagem de indexação para ProjectionEngine e cascata após promoteSimulation
        │   ├── infrastructure/
        │   │   └── schema.ts                      # Colunas indexadas em recurrence_rules, annual_budget_items + indexed_expense_divergences
        │   └── interface/http/
        │       └── planning.routes.ts             # Rotas /indexed-expenses/preview, /divergences, /create-complement, /dismiss
        ├── ledger/
        │   ├── infrastructure/schema.ts           # Colunas indexadas em financial_entries
        │   └── application/ledger-service.ts      # Suporte em create/update + disparo da porta de cascata em mutações de receita/liquidação/estorno
        └── reporting/
            └── application/reporting-service.ts   # Slots virtuais percentuais no Fluxo 365d + alertas proativos de divergência no Dashboard

apps/web/src/
├── shared/
│   ├── api/services.ts                   # indexedExpensesApi (preview, divergências, complemento, dismiss) + campos em entriesApi/planningApi
│   └── errors/humanizeError.ts           # Mensagens 100% humanas (RF-093) para erros e avisos da Etapa 8
└── features/                             # Detalhamento visual na etapa DESIGN_PROPOSAL (QuickEntry, Recurrence, Divergências, AnnualCycle, What-If)
```

---

## 3. Modelagem de Dados PostgreSQL 18 RLS Fail-Closed (`0007_revenue_indexed_expenses_stage8.sql`)

### 3.1. Diagrama Entidade-Relacionamento

```mermaid
erDiagram
    financial_contexts ||--o{ financial_entries : "contexto"
    financial_contexts ||--o{ recurrence_rules : "contexto"
    financial_contexts ||--o{ indexed_expense_divergences : "isolado RLS"

    recurrence_rules ||--o{ recurrence_rules : "index_base_recurrence_rule_id (EXPENSE->INCOME)"
    categories ||--o{ recurrence_rules : "index_base_category_id (EXPENSE->INCOME)"

    financial_entries ||--o{ financial_entries : "index_base_entry_id (EXPENSE->INCOME)"
    recurrence_rules ||--o{ financial_entries : "index_base_recurrence_rule_id (EXPENSE->INCOME)"
    categories ||--o{ financial_entries : "index_base_category_id (EXPENSE->INCOME)"

    financial_entries ||--o{ indexed_expense_divergences : "expense_entry_id (1 OPEN por despesa)"
    financial_entries ||--o| indexed_expense_divergences : "complementary_entry_id"

    indexed_expense_divergences {
        uuid id PK
        uuid organization_id
        uuid context_id
        uuid expense_entry_id FK
        uuid trigger_entry_id FK
        int percentage_bps
        bigint computed_base_minor
        bigint paid_amount_minor
        bigint previous_planned_amount_minor
        bigint theoretical_amount_minor
        bigint difference_minor
        text status "OPEN | COMPLEMENT_CREATED | DISMISSED | AUTO_RESOLVED"
        uuid complementary_entry_id FK
    }
```

### 3.2. Especificação SQL da Migração `0007_revenue_indexed_expenses_stage8.sql`

1. **Extensão em `recurrence_rules` (`PD-01`, `PD-05`, `RNF-057`, `RNF-058`):**
   ```sql
   ALTER TABLE recurrence_rules
     ADD COLUMN IF NOT EXISTS amount_mode TEXT NOT NULL DEFAULT 'FIXED',
     ADD COLUMN IF NOT EXISTS index_percentage_bps INT,
     ADD COLUMN IF NOT EXISTS index_target_type TEXT,
     ADD COLUMN IF NOT EXISTS index_base_recurrence_rule_id UUID,
     ADD COLUMN IF NOT EXISTS index_base_category_id UUID,
     ADD COLUMN IF NOT EXISTS index_base_subcategory_id UUID;

   ALTER TABLE recurrence_rules
     ADD CONSTRAINT rec_amount_mode_chk CHECK (amount_mode IN ('FIXED', 'PERCENTAGE_OF_REVENUE')),
     ADD CONSTRAINT rec_only_expense_indexed_chk CHECK (entry_kind = 'EXPENSE' OR amount_mode = 'FIXED'),
     ADD CONSTRAINT rec_index_bps_chk CHECK (index_percentage_bps IS NULL OR index_percentage_bps BETWEEN 1 AND 10000),
     ADD CONSTRAINT rec_index_target_type_chk CHECK (index_target_type IS NULL OR index_target_type IN ('RECURRENCE_RULE', 'CATEGORY')),
     ADD CONSTRAINT rec_index_no_self_ref_chk CHECK (index_base_recurrence_rule_id IS NULL OR index_base_recurrence_rule_id <> id),
     ADD CONSTRAINT rec_index_mode_consistency_chk CHECK (
       (
         amount_mode = 'FIXED'
         AND index_percentage_bps IS NULL
         AND index_target_type IS NULL
         AND index_base_recurrence_rule_id IS NULL
         AND index_base_category_id IS NULL
         AND index_base_subcategory_id IS NULL
       )
       OR (
         amount_mode = 'PERCENTAGE_OF_REVENUE'
         AND index_percentage_bps BETWEEN 1 AND 10000
         AND (
           (index_target_type = 'RECURRENCE_RULE' AND index_base_recurrence_rule_id IS NOT NULL AND index_base_category_id IS NULL AND index_base_subcategory_id IS NULL)
           OR (index_target_type = 'CATEGORY' AND index_base_category_id IS NOT NULL AND index_base_recurrence_rule_id IS NULL)
         )
       )
     ),
     ADD CONSTRAINT rec_index_base_rule_ctx_fk FOREIGN KEY (index_base_recurrence_rule_id, organization_id, context_id)
       REFERENCES recurrence_rules(id, organization_id, context_id),
     ADD CONSTRAINT rec_index_base_cat_ctx_fk FOREIGN KEY (index_base_category_id, organization_id, context_id)
       REFERENCES categories(id, organization_id, context_id),
     ADD CONSTRAINT rec_index_base_subcat_ctx_fk FOREIGN KEY (index_base_subcategory_id, organization_id, context_id)
       REFERENCES categories(id, organization_id, context_id);
   ```

2. **Extensão em `financial_entries` (`PD-01`, `RNF-057`, `RNF-058`):**
   ```sql
   ALTER TABLE financial_entries
     ADD COLUMN IF NOT EXISTS amount_mode TEXT NOT NULL DEFAULT 'FIXED',
     ADD COLUMN IF NOT EXISTS index_percentage_bps INT,
     ADD COLUMN IF NOT EXISTS index_target_type TEXT,
     ADD COLUMN IF NOT EXISTS index_base_entry_id UUID,
     ADD COLUMN IF NOT EXISTS index_base_recurrence_rule_id UUID,
     ADD COLUMN IF NOT EXISTS index_base_category_id UUID,
     ADD COLUMN IF NOT EXISTS index_base_subcategory_id UUID,
     ADD COLUMN IF NOT EXISTS last_computed_base_minor BIGINT,
     ADD COLUMN IF NOT EXISTS last_computed_at TIMESTAMPTZ;

   ALTER TABLE financial_entries
     ADD CONSTRAINT entries_amount_mode_chk CHECK (amount_mode IN ('FIXED', 'PERCENTAGE_OF_REVENUE')),
     ADD CONSTRAINT entries_only_expense_indexed_chk CHECK (entry_kind = 'EXPENSE' OR amount_mode = 'FIXED'),
     ADD CONSTRAINT entries_index_bps_chk CHECK (index_percentage_bps IS NULL OR index_percentage_bps BETWEEN 1 AND 10000),
     ADD CONSTRAINT entries_index_target_type_chk CHECK (index_target_type IS NULL OR index_target_type IN ('ENTRY', 'RECURRENCE_RULE', 'CATEGORY')),
     ADD CONSTRAINT entries_index_no_self_ref_chk CHECK (index_base_entry_id IS NULL OR index_base_entry_id <> id),
     ADD CONSTRAINT entries_last_base_nonneg_chk CHECK (last_computed_base_minor IS NULL OR last_computed_base_minor >= 0),
     ADD CONSTRAINT entries_index_mode_consistency_chk CHECK (
       (
         amount_mode = 'FIXED'
         AND index_percentage_bps IS NULL
         AND index_target_type IS NULL
         AND index_base_entry_id IS NULL
         AND index_base_recurrence_rule_id IS NULL
         AND index_base_category_id IS NULL
         AND index_base_subcategory_id IS NULL
       )
       OR (
         amount_mode = 'PERCENTAGE_OF_REVENUE'
         AND index_percentage_bps BETWEEN 1 AND 10000
         AND (
           (index_target_type = 'ENTRY' AND index_base_entry_id IS NOT NULL AND index_base_recurrence_rule_id IS NULL AND index_base_category_id IS NULL AND index_base_subcategory_id IS NULL)
           OR (index_target_type = 'RECURRENCE_RULE' AND index_base_recurrence_rule_id IS NOT NULL AND index_base_entry_id IS NULL AND index_base_category_id IS NULL AND index_base_subcategory_id IS NULL)
           OR (index_target_type = 'CATEGORY' AND index_base_category_id IS NOT NULL AND index_base_entry_id IS NULL AND index_base_recurrence_rule_id IS NULL)
         )
       )
     ),
     ADD CONSTRAINT entries_index_base_entry_ctx_fk FOREIGN KEY (index_base_entry_id, organization_id, context_id)
       REFERENCES financial_entries(id, organization_id, context_id),
     ADD CONSTRAINT entries_index_base_rule_ctx_fk FOREIGN KEY (index_base_recurrence_rule_id, organization_id, context_id)
       REFERENCES recurrence_rules(id, organization_id, context_id),
     ADD CONSTRAINT entries_index_base_cat_ctx_fk FOREIGN KEY (index_base_category_id, organization_id, context_id)
       REFERENCES categories(id, organization_id, context_id),
     ADD CONSTRAINT entries_index_base_subcat_ctx_fk FOREIGN KEY (index_base_subcategory_id, organization_id, context_id)
       REFERENCES categories(id, organization_id, context_id);

   -- Índices para recálculo em cascata < 400ms (RNF-059)
   CREATE INDEX entries_idx_base_entry_idx
     ON financial_entries (organization_id, context_id, index_base_entry_id)
     WHERE amount_mode = 'PERCENTAGE_OF_REVENUE' AND status <> 'CANCELLED';

   CREATE INDEX entries_idx_base_rule_comp_idx
     ON financial_entries (organization_id, context_id, index_base_recurrence_rule_id, competence_date)
     WHERE amount_mode = 'PERCENTAGE_OF_REVENUE' AND status <> 'CANCELLED';

   CREATE INDEX entries_idx_base_cat_comp_idx
     ON financial_entries (organization_id, context_id, index_base_category_id, competence_date)
     WHERE amount_mode = 'PERCENTAGE_OF_REVENUE' AND status <> 'CANCELLED';
   ```

3. **Trigger Estrutural Anti-Ciclo e Validação `INCOME` no Banco (`RNF-058`):**
   ```sql
   CREATE OR REPLACE FUNCTION enforce_indexed_target_is_income() RETURNS trigger AS $$
   DECLARE
     v_entry_kind TEXT;
     v_cat_nature TEXT;
     v_subcat_nature TEXT;
     v_subcat_parent UUID;
   BEGIN
     IF NEW.amount_mode <> 'PERCENTAGE_OF_REVENUE' THEN
       RETURN NEW;
     END IF;

     IF NEW.entry_kind <> 'EXPENSE' THEN
       RAISE EXCEPTION 'Only EXPENSE items can be indexed to revenue' USING ERRCODE = '23514';
     END IF;

     IF NEW.index_target_type = 'ENTRY' THEN
       SELECT entry_kind INTO v_entry_kind
       FROM financial_entries
       WHERE id = NEW.index_base_entry_id
         AND organization_id = NEW.organization_id
         AND context_id = NEW.context_id;
       IF v_entry_kind IS DISTINCT FROM 'INCOME' THEN
         RAISE EXCEPTION 'Indexed expense base entry must be INCOME in the same context' USING ERRCODE = '23514';
       END IF;
     ELSIF NEW.index_target_type = 'RECURRENCE_RULE' THEN
       SELECT entry_kind INTO v_entry_kind
       FROM recurrence_rules
       WHERE id = NEW.index_base_recurrence_rule_id
         AND organization_id = NEW.organization_id
         AND context_id = NEW.context_id;
       IF v_entry_kind IS DISTINCT FROM 'INCOME' THEN
         RAISE EXCEPTION 'Indexed expense base recurrence rule must be INCOME in the same context' USING ERRCODE = '23514';
       END IF;
     ELSIF NEW.index_target_type = 'CATEGORY' THEN
       SELECT nature INTO v_cat_nature
       FROM categories
       WHERE id = NEW.index_base_category_id
         AND organization_id = NEW.organization_id
         AND context_id = NEW.context_id;
       IF v_cat_nature IS DISTINCT FROM 'INCOME' THEN
         RAISE EXCEPTION 'Indexed expense base category must have INCOME nature' USING ERRCODE = '23514';
       END IF;

       IF NEW.index_base_subcategory_id IS NOT NULL THEN
         SELECT nature, parent_id INTO v_subcat_nature, v_subcat_parent
         FROM categories
         WHERE id = NEW.index_base_subcategory_id
           AND organization_id = NEW.organization_id
           AND context_id = NEW.context_id;
         IF v_subcat_nature IS DISTINCT FROM 'INCOME' OR v_subcat_parent IS DISTINCT FROM NEW.index_base_category_id THEN
           RAISE EXCEPTION 'Indexed expense base subcategory must belong to parent INCOME category' USING ERRCODE = '23514';
         END IF;
       END IF;
     END IF;

     RETURN NEW;
   END;
   $$ LANGUAGE plpgsql;

   CREATE TRIGGER trg_recurrence_rules_indexed_income
     BEFORE INSERT OR UPDATE ON recurrence_rules
     FOR EACH ROW EXECUTE FUNCTION enforce_indexed_target_is_income();

   CREATE TRIGGER trg_financial_entries_indexed_income
     BEFORE INSERT OR UPDATE ON financial_entries
     FOR EACH ROW EXECUTE FUNCTION enforce_indexed_target_is_income();
   ```

4. **Extensão em `annual_budget_items` (Preservação da Regra Percentual nos Ciclos Anuais — `RF-090.4`):**
   ```sql
   ALTER TABLE annual_budget_items
     ADD COLUMN IF NOT EXISTS amount_mode TEXT NOT NULL DEFAULT 'FIXED'
       CHECK (amount_mode IN ('FIXED', 'PERCENTAGE_OF_REVENUE')),
     ADD COLUMN IF NOT EXISTS index_percentage_bps INT
       CHECK (index_percentage_bps IS NULL OR index_percentage_bps BETWEEN 1 AND 10000),
     ADD COLUMN IF NOT EXISTS index_target_type TEXT
       CHECK (index_target_type IS NULL OR index_target_type IN ('RECURRENCE_RULE', 'CATEGORY')),
     ADD COLUMN IF NOT EXISTS index_base_recurrence_rule_id UUID,
     ADD COLUMN IF NOT EXISTS index_base_category_id UUID,
     ADD COLUMN IF NOT EXISTS index_base_subcategory_id UUID,
     ADD CONSTRAINT abi_index_base_rule_ctx_fk FOREIGN KEY (index_base_recurrence_rule_id, organization_id, context_id)
       REFERENCES recurrence_rules(id, organization_id, context_id),
     ADD CONSTRAINT abi_index_base_cat_ctx_fk FOREIGN KEY (index_base_category_id, organization_id, context_id)
       REFERENCES categories(id, organization_id, context_id),
     ADD CONSTRAINT abi_index_base_subcat_ctx_fk FOREIGN KEY (index_base_subcategory_id, organization_id, context_id)
       REFERENCES categories(id, organization_id, context_id);
   ```

5. **Tabela `indexed_expense_divergences` com RLS Fail-Closed (`PD-03`, `RF-088`):**
   ```sql
   CREATE TABLE indexed_expense_divergences (
     id UUID PRIMARY KEY,
     organization_id UUID NOT NULL,
     context_id UUID NOT NULL,
     expense_entry_id UUID NOT NULL,
     trigger_entry_id UUID,
     currency_code CHAR(3) NOT NULL REFERENCES currencies(code),
     percentage_bps INT NOT NULL CHECK (percentage_bps BETWEEN 1 AND 10000),
     computed_base_minor BIGINT NOT NULL CHECK (computed_base_minor >= 0),
     paid_amount_minor BIGINT NOT NULL CHECK (paid_amount_minor >= 0),
     previous_planned_amount_minor BIGINT NOT NULL CHECK (previous_planned_amount_minor >= 0),
     theoretical_amount_minor BIGINT NOT NULL CHECK (theoretical_amount_minor >= 0),
     difference_minor BIGINT NOT NULL,
     status TEXT NOT NULL DEFAULT 'OPEN'
       CHECK (status IN ('OPEN', 'COMPLEMENT_CREATED', 'DISMISSED', 'AUTO_RESOLVED')),
     complementary_entry_id UUID,
     resolution_notes TEXT,
     resolved_by_user_id UUID REFERENCES users(id),
     resolved_at TIMESTAMPTZ,
     detected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     UNIQUE (id, organization_id),
     FOREIGN KEY (context_id, organization_id)
       REFERENCES financial_contexts(id, organization_id),
     FOREIGN KEY (expense_entry_id, organization_id, context_id)
       REFERENCES financial_entries(id, organization_id, context_id) ON DELETE CASCADE,
     FOREIGN KEY (trigger_entry_id, organization_id, context_id)
       REFERENCES financial_entries(id, organization_id, context_id),
     FOREIGN KEY (complementary_entry_id, organization_id, context_id)
       REFERENCES financial_entries(id, organization_id, context_id)
   );

   CREATE UNIQUE INDEX idx_exp_div_open_entry_uq
     ON indexed_expense_divergences (organization_id, expense_entry_id)
     WHERE status = 'OPEN';

   CREATE INDEX idx_exp_div_ctx_status_idx
     ON indexed_expense_divergences (organization_id, context_id, status, detected_at DESC);

   ALTER TABLE indexed_expense_divergences ENABLE ROW LEVEL SECURITY;
   ALTER TABLE indexed_expense_divergences FORCE ROW LEVEL SECURITY;
   CREATE POLICY tenant_isolation_policy ON indexed_expense_divergences
     USING (organization_id = app_current_org_id())
     WITH CHECK (organization_id = app_current_org_id());

   GRANT SELECT, INSERT, UPDATE ON indexed_expense_divergences TO finance_app;
   REVOKE DELETE ON indexed_expense_divergences FROM finance_app;
   ```

---

## 4. Motor Determinístico (`RevenueIndexationEngine`) e Cascata Transacional

### 4.1. Aritmética Exata em `BigInt` (`packages/money/src/percentage.ts`)

- **Escala:** `100,00% = 10_000 bps` (`1..10_000`, aceitando entrada decimal de até 2 casas `0,01`..`100,00` ou inteiro `basisPoints`).
- **Arredondamento Comercial (`ROUND_HALF_UP`):**
  ```ts
  export function computeIndexedAmountMinor(
    baseAmountMinor: bigint,
    percentageBps: number,
  ): bigint {
    if (baseAmountMinor <= 0n) return 0n;
    return divideBigIntRoundHalfUp(
      baseAmountMinor * BigInt(percentageBps),
      10_000n,
    );
  }
  ```
  - Ex.: Receita = `10005` (`R$ 100,05`), `50,00%` (`5000 bps`): `10005n * 5000n = 50025000n`, `divideBigIntRoundHalfUp(50025000n, 10000n) = 5003n` (`R$ 50,03`).
  - Ex.: Receita = `100005` (`R$ 1.000,05`), `33,33%` (`3333 bps`): `100005n * 3333n = 333316665n`, `divideBigIntRoundHalfUp(333316665n, 10000n) = 33332n` (`R$ 333,32` — arredondamento exato de `33331,6665`).

### 4.2. Regra Determinística de Apuração da Base por Status e Vínculo (`PD-01`, `PD-02`, `PD-05`)

1. **Contribuição de cada receita (`resolveRevenueEntryBaseContributionMinor`):**
   - `PLANNED` ou `PENDING` ➔ `entry.plannedAmountMinor`
   - `SETTLED` ➔ `entry.settledAmountMinor`
   - `PARTIALLY_SETTLED` ➔ `entry.settledAmountMinor > entry.plannedAmountMinor ? entry.settledAmountMinor : entry.plannedAmountMinor`
   - `CANCELLED` ➔ `0n`

2. **Seleção do conjunto de receitas na competência da despesa (`expenseYm = competenceDate.slice(0, 7)`):**
   - **`ENTRY`:** busca exclusivamente `financial_entries.id = indexBaseEntryId` (mesmo `organizationId` e `contextId`, `entryKind = 'INCOME'`).
   - **`RECURRENCE_RULE`:** soma todas as receitas não canceladas (`entryKind = 'INCOME'`, `status <> 'CANCELLED'`) com `recurrenceRuleId = indexBaseRecurrenceRuleId` e `competenceDate` dentro de `expenseYm` (suporta múltiplas ocorrências no mês, ex.: salários quinzenais!).
   - **`CATEGORY`:** soma todas as receitas não canceladas (`entryKind = 'INCOME'`, `status <> 'CANCELLED'`) com `competenceDate` dentro de `expenseYm` onde `subcategoryId = indexBaseSubcategoryId` (se informada) ou `categoryId = indexBaseCategoryId` (capturando a categoria-pai e todas suas subcategorias!).

3. **Conversão Multimoeda Sem Fallback `1:1` (`PD-05`, `RF-091.2`):**
   - Para cada receita contribuinte com `rev.currencyCode !== expense.currencyCode`:
     - Chama `CurrencyService.resolveRateInTx(tx, rev.currencyCode, expense.currencyCode, rev.competenceDate)`.
     - Se existir taxa oficial ou customizada na competência: converte via `convertMoney(Money.fromMinor(contrib, rev.currencyCode), expense.currencyCode, rate.rate).amountMinor`.
     - Se lançar `EXCHANGE_RATE_NOT_FOUND`: **nunca** aplica `1:1`; soma `0n` para aquela parcela estrangeira, registra `MissingExchangeRateDto` e adiciona `FinancialWarning` (`code: "FX_RATE_MISSING"`) orientando cadastrar a cotação em *Moedas e Cotações*.

### 4.3. Propagação Transacional em Cascata (`RevenueIndexationService`)

```mermaid
sequenceDiagram
    participant Caller as "Ledger / Recurrence / Commitment / Simulation"
    participant Cascade as "RevenueIndexationService"
    participant DB as "PostgreSQL 18 (Tx RLS)"

    Caller->>DB: "Mutacao na Receita (CREATE/UPDATE/SETTLE/REVERSE/CANCEL)"
    Caller->>Cascade: "recalculateForRevenueMutationInTx(tx, affectedScopes)"
    Cascade->>DB: "SELECT * FROM financial_entries WHERE amount_mode='PERCENTAGE_OF_REVENUE' AND ... ORDER BY id ASC FOR UPDATE"
    Cascade->>DB: "Carrega receitas base da competencia + resolve FX sem fallback 1:1"
    loop "Para cada despesa indexada impactada"
        alt "status IN (PLANNED, PENDING)"
            Cascade->>DB: "UPDATE financial_entries SET planned_amount_minor=computed, last_computed_base_minor=base"
        else "status IN (SETTLED, PARTIALLY_SETTLED)"
            Cascade->>DB: "Preserva valor pago; se theoretical != reference -> UPSERT indexed_expense_divergences (status=OPEN)"
        end
    end
    Cascade-->>Caller: "Retorna financialWarnings[] (divergencias, base zero, FX_RATE_MISSING)"
```

#### Pontos Obrigatórios de Disparo da Cascata na Mesma Transação (`RNF-056`)
1. **`LedgerService`:**
   - `createEntryInTx`: se `INCOME`, dispara `recalculateForRevenueMutationInTx` (e se `EXPENSE` com `amountMode = 'PERCENTAGE_OF_REVENUE'`, calcula `plannedAmountMinor` e `lastComputedBaseMinor` antes do `INSERT` — garantindo que até uma liquidação imediata `immediateSettlement` pré-calcule o planejado correto!).
   - `updateEntry`:
     - Se `INCOME`: dispara para **ambas** as janelas afetadas (combinação `(competenceDate, categoryId, subcategoryId)` **anterior** e **nova**), cobrindo inclusive mudança de mês ou recategorização de uma receita!
     - Se `EXPENSE` em aberto (`PLANNED` / `PENDING`): se `amountMode = 'PERCENTAGE_OF_REVENUE'`, recalcula ao atualizar `%`, vínculo ou competência; se alternar de `PERCENTAGE_OF_REVENUE` para `FIXED`, limpa os campos de indexação e aplica o `plannedAmountMinor` manual.
   - `settleEntryInTx`:
     - Se `INCOME`: dispara `recalculateForRevenueMutationInTx` para o novo `status`/`settledAmountMinor`.
     - Se `EXPENSE`: conclui liquidação normal (`PD-04` — permite valor divergente mantendo `plannedAmountMinor` de referência e `variance` visível!) e, se estiver saindo de divergência, atualiza estado se aplicável.
   - `reverseEntryInTx`:
     - Se `INCOME`: dispara `recalculateForRevenueMutationInTx` refletindo redução/estorno do realizado.
     - Se `EXPENSE` indexada voltar de `SETTLED` para `PENDING`: marca eventual divergência `OPEN` como `AUTO_RESOLVED` e recalcula `plannedAmountMinor` imediatamente pela base vigente!
   - `cancelEntry`:
     - Se `INCOME`: dispara `recalculateForRevenueMutationInTx` (contribuição cai a `0n`; despesas indexadas em aberto atualizam para `0n` emitindo aviso `INDEXED_EXPENSE_ZERO_BASE`, ou registram divergência se já pagas).
2. **`RecurrenceService`:**
   - `createRecurrence` / `updateRecurrence` / `pauseRecurrence` / `endRecurrence` / `editOccurrenceInScope`:
     - Quando a regra for `INCOME`: após criar/alterar/cancelar ocorrências, dispara `recalculateForRevenueMutationInTx` para todas as competências afetadas — **e** sincroniza `recurrence_rules.default_amount_minor` das regras de `EXPENSE` vinculadas via `index_base_recurrence_rule_id` (`RF-087`).
     - Quando a regra for `EXPENSE` com `amountMode = 'PERCENTAGE_OF_REVENUE'`: em `generateForRangeInTx` e `editOccurrenceInScope`, computa o valor de cada ocorrência gerada pela base da respectiva competência mensal (nunca usando `defaultAmountMinor` fixo desatualizado).
     - Em `editOccurrenceInScope` (`ONLY_THIS`): permite converter uma única ocorrência de volta para `FIXED` (`isRecurrenceOverride = true`), ou ajustar seu percentual/vínculo sem afetar as demais ocorrências.
3. **`CommitmentService`:**
   - Qualquer criação, edição/renegociação, liquidação, estorno ou cancelamento de compromisso `direction = 'RECEIVABLE'` (`entryKind = 'INCOME'`) dispara `recalculateForRevenueMutationInTx` para as competências afetadas.
4. **`CurrencyService.upsertCustomRate` (Bônus de Coerência):**
   - Ao cadastrar/atualizar cotação customizada para a organização em uma data `rateDate`, opcionalmente invoca recálculo das despesas indexadas em aberto daquela competência mensal que tenham vínculo multimoeda, eliminando avisos `FX_RATE_MISSING` antigos automaticamente.

---

## 5. Integração nos Módulos Financeiros (`RF-090`)

### 5.1. Ciclos Financeiros Anuais & Motor de Sugestões (`AnnualCycleService` + `cycle-suggestion-engine.ts`)
1. **Revisão para Novo Ciclo (`prepareClosure` & `buildNextCycleSuggestions`):**
   - Itens de receita são calculados antes dos itens de despesa indexada.
   - Regras de despesa com `amountMode = 'PERCENTAGE_OF_REVENUE'` **ignoram** média simples do ano anterior (`CONTINUOUS_VARIABLE_AVG`) ou último valor fixo (`FIXED_CONTRACT_LATEST`).
   - Em vez disso, `buildNextCycleSuggestions` encontra os `monthlySuggestedMinor[0..11]` dos itens de receita correspondentes (`indexBaseRecurrenceRuleId` ou `indexBaseCategoryId`/`SubcategoryId`), soma a base mensal projetada de cada mês `m` de `nextYear`, aplica `computeIndexedAmountMinor(baseMonthMinor, rule.indexPercentageBps)` apenas nos meses em que a regra de despesa possui ocorrência no calendário (`generateRecurrenceSlots`), grava `suggestionReasonCode = 'REVENUE_INDEXED_FORMULA'` e preenche a explicação humana:
     `"Calculado automaticamente como 30,00% da projeção de Salário CLT (R$ 5.500,00) = R$ 1.650,00/mês."`
2. **Recálculo Reativo na Tela de Revisão (`AnnualCycleService.updateBudgetItem` / `addManualBudgetItem` / `deleteBudgetItem`):**
   - Quando o Gestor ajusta a projeção de receita na revisão do ciclo `PLANNING` (ex.: altera `"Salário CLT"` para `R$ 5.500,00/mês`), `AnnualCycleService` recalcula na mesma transação todos os `annual_budget_items` dependentes daquele ciclo que estejam com `amount_mode = 'PERCENTAGE_OF_REVENUE'` e `review_status IN ('PENDING_REVIEW', 'ACCEPTED')`, atualizando seus 12 registros em `annual_budget_item_months` e `suggestion_explanation`.
3. **Ativação do Ciclo (`confirmCloseCycle` & `createAnnualCycle`):**
   - Materializa/ajusta primeiro itens de receita e depois regras de despesa indexada, invocando `RevenueIndexationService` para que todas as 12 ocorrências já nasçam sincronizadas com a receita projetada oficial de `Y+1`.

### 5.2. Simulador *What-If* (`SimulationService` + `projection-engine.ts`)
- **`ProjectionEntryRecord`** passa a incluir `entryId`, `amountMode`, `indexPercentageBps`, `indexTargetType`, `indexBaseEntryId`, `indexBaseRecurrenceRuleId`, `indexBaseCategoryId`, `indexBaseSubcategoryId`, `subcategoryId` e `status`.
- **`buildMonthlyProjections()` (`projection-engine.ts`):**
  1. Agrega lançamentos realizados e abertos, depois aplica todos os ajustes de `INCOME` da simulação (`ADD_ONE_OFF`, `ADD_RECURRENCE`, `MODIFY_RECURRENCE`, `SUSPEND_RECURRENCE`, `CATEGORY_DELTA`, `ADD_COMMITMENT`), mantendo o saldo mensal simulado de receitas por `entryId`, `recurrenceRuleId`, `categoryId` e `subcategoryId`.
  2. Se a simulação também contiver `ADD_RECURRENCE` / `MODIFY_RECURRENCE` / `SUSPEND_RECURRENCE` / `ADD_ONE_OFF` diretamente sobre a despesa indexada, respeita a alteração explícita da simulação sobre ela; caso contrário, recalcula dinamicamente cada ocorrência em aberto (`PLANNED` / `PENDING`) da despesa indexada aplicando `computeIndexedAmountMinor(simulatedBaseMonthMinor, bps)` e ajusta `plannedExpense` / `committedExpense` do mês sem tocar o banco oficial.
- **`promoteSimulation()`:** Após efetivar ajustes em receitas no planejamento oficial, chama `recalculateForRevenueMutationInTx` para atualizar despesas indexadas abertas impactadas.

### 5.3. `Saldo Comprometido`, `Saldo Livre`, DRE e Fluxo de Caixa 30–365 Dias
- **`BalanceSummaryService` (`FourBalancesCalculator`) e `DreEngine`:** Como `financial_entries.planned_amount_minor` está sempre atualizado atomicamente para `PLANNED` / `PENDING` e protegido em `SETTLED` / `PARTIALLY_SETTLED`, `Saldo Comprometido`, `Saldo Livre` e `DRE` já refletem instantaneamente ao centavo toda alteração na receita base (`Cenário 05`).
- **`CashFlowEngine` (Horizonte de 30–365 dias além do ciclo anual aberto):** Em `ReportingService.computeProjectedCashFlowInTx`, quando uma regra de despesa ativa `PERCENTAGE_OF_REVENUE` gerar slots virtuais para meses futuros ainda sem ciclo anual materializado (ex.: próximo ano dentro dos 365 dias), `ReportingService` calcula o valor de cada slot futuro usando a base projetada da competência mensal (entradas já materializadas + slots virtuais de regras de receita ativas naquele `AAAA-MM`), garantindo projeção fiel de 365 dias!

---

## 6. Contratos HTTP/Zod (`/api/v1`) e Fluxos de UI

### 6.1. Extensões nos Contratos Existentes (`packages/contracts/src/`)
- **`IndexationSpecSchema` (`ledger.ts`):**
  ```ts
  export const AmountModeSchema = z.enum(["FIXED", "PERCENTAGE_OF_REVENUE"]);
  export const IndexTargetTypeSchema = z.enum(["ENTRY", "RECURRENCE_RULE", "CATEGORY"]);

  export const ExpenseIndexationInputSchema = z.object({
    percentageBps: z.number().int().min(1).max(10_000),
    targetType: IndexTargetTypeSchema,
    baseEntryId: UuidSchema.nullable().optional(),
    baseRecurrenceRuleId: UuidSchema.nullable().optional(),
    baseCategoryId: UuidSchema.nullable().optional(),
    baseSubcategoryId: UuidSchema.nullable().optional(),
  }); // com .superRefine validando alvo único correspondente ao targetType

  export const ExpenseIndexationDtoSchema = ExpenseIndexationInputSchema.extend({
    targetLabel: z.string(),              // Ex.: "Salário CLT" ou "Salário e Pró-Labore"
    formulaLabelPT: z.string(),           // Ex.: "30,00% sobre Salário CLT"
    lastComputedBaseMinor: NonNegativeAmountMinorSchema.nullable(),
    lastComputedAt: IsoTimestampSchema.nullable(),
    awaitingBaseRevenue: z.boolean(),     // true quando base == 0n (RF-091.1)
    openDivergenceId: UuidSchema.nullable().optional(),
  });
  ```
- **Em `CreateEntryRequestSchema` / `UpdateEntryRequestSchema` (`ledger.ts`):**
  - `amountMode`: `"FIXED" | "PERCENTAGE_OF_REVENUE"` (default `"FIXED"`).
  - `plannedAmountMinor`: obrigatório quando `amountMode === "FIXED"`; opcional (calculado server-side) quando `amountMode === "PERCENTAGE_OF_REVENUE"`.
  - `indexation`: `ExpenseIndexationInputSchema.nullable().optional()` (proibido quando `entryKind === "INCOME"`).
  - `FinancialEntryDto` inclui `amountMode` e `indexation: ExpenseIndexationDto | null`.
- **Em `CreateRecurrenceRequestSchema` / `UpdateRecurrenceRequestSchema` / `EditOccurrenceInScopeRequestSchema` / `RecurrenceRuleDto` (`planning.ts`):**
  - `amountMode`: `"FIXED" | "PERCENTAGE_OF_REVENUE"` (default `"FIXED"`).
  - `defaultAmountMinor`: opcional quando `amountMode === "PERCENTAGE_OF_REVENUE"` (servidor calcula/inicializa).
  - `indexation`: `ExpenseIndexationInputSchema` com `targetType: "RECURRENCE_RULE" | "CATEGORY"` para regras recorrentes.

### 6.2. Novos Endpoints REST (`/api/v1`)

| Método e Rota | Permissão | Payload Request / Query | Resposta `2xx` |
| :--- | :--- | :--- | :--- |
| `POST /contexts/:contextId/indexed-expenses/preview` | `entry:read` ou `recurrence:read` | `{ currencyCode, competenceDate, indexation: ExpenseIndexationInput }` | `200`: `{ percentageBps, baseAmountMinor, computedAmountMinor, formulaLabelPT, awaitingBaseRevenue, contributors: [{ entryId, description, status, competenceDate, originalMinor, originalCurrencyCode, contributionInExpenseCurrencyMinor }], warnings }` (`RF-084.3`). |
| `GET /contexts/:contextId/indexed-expenses/divergences` | `entry:read` | `?status=OPEN\|ALL` | `200`: Lista de `IndexedExpenseDivergenceDto` (com descrição da despesa, data do pagamento, valor pago, teórico atualizado, diferença `BigInt` e fórmula humana). |
| `POST /indexed-expenses/divergences/:divergenceId/create-complement` | `entry:create` | `{ description?, dueDate?, competenceDate?, notes? }` | `201`: `{ divergence: IndexedExpenseDivergenceDto, complementaryEntry: FinancialEntryDto }` — cria despesa fixa `PENDING` pela diferença positiva (`differenceMinor > 0`) sob `FOR UPDATE`. |
| `POST /indexed-expenses/divergences/:divergenceId/dismiss` | `entry:update` | `{ resolutionNotes? }` | `200`: `IndexedExpenseDivergenceDto` (`status: "DISMISSED"`). |

---

## 7. Segurança, Auditoria e Linguagem 100% Humana (`RF-092`, `RF-093`)

1. **Anti-IDOR e Isolamento Estrito (`RNF-057`):**
   - Todo cálculo, preview, criação e resolução de divergência valida `contextId` + `organizationId` dentro de `UnitOfWork.withTenant` (RLS ativo), registrando `ANOMALOUS_RESOURCE_ACCESS` em `audit_logs` caso `entryId`, `ruleId`, `categoryId` ou `divergenceId` não pertença ao tenant/contexto autorizado.
   - As FKs compostas `(..., organization_id, context_id)` impedem em nível físico qualquer vínculo cross-context.
2. **Auditoria Imutável (`RF-092`):**
   - Eventos auditados com `AuditService.log`: criação/edição com fórmula percentual (`ENTRY_CREATED`, `RECURRENCE_RULE_CREATED`, `OCCURRENCE_EDITED_IN_SCOPE` incluindo `amountMode`, `percentageBps`, `targetType`, `targetId`), detecção de divergência pós-pagamento (`INDEXED_EXPENSE_DIVERGENCE_DETECTED`), criação de complemento (`INDEXED_EXPENSE_COMPLEMENT_CREATED`) e dispensa (`INDEXED_EXPENSE_DIVERGENCE_DISMISSED`).
3. **Linguagem 100% Humana (`RF-093` & [humanizeError.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/errors/humanizeError.ts)):**
   - Mapear os novos `ErrorCode` (`INDEXED_TARGET_MUST_BE_INCOME`, `INDEXED_CYCLE_FORBIDDEN`, `INDEXED_DIVERGENCE_ALREADY_RESOLVED`) e avisos (`INDEXED_EXPENSE_POST_PAYMENT_DIVERGENCE`, `INDEXED_EXPENSE_ZERO_BASE`, `INDEXED_RECURRENCE_UPDATED`) em português natural claro sem exibir enums técnicos (`PERCENTAGE_OF_REVENUE`, `RECURRENCE_RULE`, etc.) ao usuário final.

---

## 8. Plano de Implementação e Gate de Verificação

1. **Fase 8A — Migração, Engine Pura, Contratos & API (`0007_revenue_indexed_expenses_stage8.sql`):**
   - Publicar `packages/money/src/percentage.ts`, atualizar `packages/contracts`, aplicar `0007`, implementar `RevenueIndexationEngine` + `RevenueIndexationService`, conectar nas mutações de `LedgerService`, `RecurrenceService`, `CommitmentService`, `AnnualCycleService`, `SimulationService`, `ReportingService` e `CurrencyService`.
   - **Gate:** Testes unitários puros (`BigInt`, `ROUND_HALF_UP`, multimoeda, projeções What-If) + suíte de integração PostgreSQL cobrindo **todos os 10 Cenários Gherkin** de [TASK-007-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-007-requirements.md) (incluindo RLS, trigger SQL rejeitando `EXPENSE -> EXPENSE` e cross-context, cascata em `updateEntry`/`settleEntry`/`reverseEntry`/`cancelEntry`, divergência pós-pagamento + complemento em 1 clique, revisão anual e What-If).
2. **Fase 8B — Proposta Visual (`DESIGN_PROPOSAL`) & Interface React (`apps/web`):**
   - Submeter `docs/ui/TASK-007-design.md` ao PO cobrindo: seletor discreto `Valor fixo | % sobre receita` + prévia instantânea no `QuickEntryDrawer` e formulário de Recorrências, selo explicativo nas tabelas de Lançamentos/Planejamento, card de alerta + botão **"Lançar complemento"** para divergências pós-pagamento, coluna/etiqueta dinâmica na Revisão Anual e propagação no Simulador *What-If*.

---

## 9. Pontos de Atenção para Aprovação do Product Owner (`WAITING_APPROVAL`)

1. **Verificação Aritmética de Arredondamento (`Cenário 04`):** Seguindo rigorosamente a regra `ROUND_HALF_UP` sobre `basis_points` (`divideBigIntRoundHalfUp(baseMinor * BigInt(bps), 10_000n)`), uma base de `R$ 1.000,05` (`100005` centavos) multiplicada por `33,33%` (`3333 bps`) produz exatamente `33331,6665` centavos, que arredondam para **`R$ 333,32`** (`33332` centavos) — enquanto `R$ 333,35` ocorre quando a fração exata é `1/3` (`100005 / 3`) ou quando a base é `R$ 1.000,15`. Para `R$ 100,05 × 50,00%`, o resultado exato é **`R$ 50,03`** (`5002,5 -> 5003`).
2. **Itens Editados Manualmente na Revisão do Ciclo Anual:** Na tela de fechamento/revisão anual, alterações na projeção da receita recalculam automaticamente os itens indexados que estejam com revisão pendente ou aceita (`PENDING_REVIEW` / `ACCEPTED`), preservando intocados itens em que o gestor definiu valores manuais customizados (`ADJUSTED` / `EXCLUDED`).
3. **Imutabilidade de Despesas com Liquidação Ativa (`SETTLED` / `PARTIALLY_SETTLED`):** Alterações posteriores na receita base nunca modificam `settled_amount_minor` nem `planned_amount_minor` de despesas já parcial ou totalmente liquidadas, registrando a diferença na fila de alertas `indexed_expense_divergences` com ação opcional em 1 clique.

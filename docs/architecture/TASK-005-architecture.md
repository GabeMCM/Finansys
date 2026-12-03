# TASK-005 — Arquitetura Técnica da Etapa 6 (Inteligência Financeira, DRE, Fluxo de Caixa Projetado, Comparativos e Consolidador)

- **ID da Demanda:** TASK-005
- **Etapa do Roadmap:** Etapa 6 — Inteligência Financeira (Entrega Final da Plataforma Financeira)
- **Status:** Proposta Arquitetural para Aprovação do PO
- **Data:** 2026-11-30
- **Responsável:** Solution Architect
- **Referências:**
  - Requisitos Aprovados: [TASK-005-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-005-requirements.md)
  - ADRs Etapa 6: [TASK-005-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-005-adr.md)
  - Arquiteturas Anteriores: [TASK-001-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-001-architecture.md), [TASK-002-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-002-architecture.md), [TASK-003-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-003-architecture.md) e [TASK-004-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-004-architecture.md)
  - Controle da Demanda: [TASK-005.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-005.md)

---

## 1. Visão Geral e Integração Transversal

A Etapa 6 entrega o módulo `reporting` (`apps/api/src/modules/reporting/`) e amplia `organization` / `categories` com classificação gerencial opcional de DRE (`PD-01`) e centros de custo opcionais (`PD-02`), mantendo **fonte única de verdade** sem duplicação contábil nem tabelas paralelas de cache passíveis de divergência (`RNF-043`).

```mermaid
flowchart LR
    Web["Frontend React (Dashboard, DRE, Fluxo 365d, YoY, Consolidador, Print PDF)"] -->|HTTP JSON / CSV| ApiV1["Hono Router /api/v1 (apps/api)"]

    subgraph ReportingModule["Modulo reporting (apps/api/src/modules/reporting)"]
        direction TB
        DashEng["ExecutiveDashboardEngine"]
        DreEng["DreEngine (Competencia)"]
        CfEng["CashFlowEngine (Caixa 30-365d)"]
        ConsEng["ConsolidationEngine e YoY"]
        ExpSvc["ExportService (CSV PT-BR + PDF Snapshot)"]
    end

    ApiV1 --> ReportingModule

    subgraph TransactionalSources["Fontes Transacionais RLS (Etapas 1 a 5)"]
        Ledger["ledger (accounts, ledger_movements, financial_entries, transfers)"]
        Planning["planning (recurrence_rules, annual_cycles, annual_budget_items, commitments)"]
        Reserves["reserves (BalanceSummaryService, financial_reserves, reserve_schedules)"]
        Credit["credit (credit_card_invoices, credit_card_invoice_items)"]
        Org["organization (categories, cost_centers)"]
        Currency["currency (CurrencyService PTAX/Frankfurter)"]
        Audit["audit (AuditService append-only)"]
    end

    ReportingModule --> Ledger
    ReportingModule --> Planning
    ReportingModule --> Reserves
    ReportingModule --> Credit
    ReportingModule --> Org
    ReportingModule --> Currency
    ExpSvc -->|"REPORT_EXPORTED"| Audit
```

### Princípios Arquiteturais Inegociáveis da Etapa 6
1. **Separação Estrita Competência (DRE) vs. Caixa (Fluxo de Caixa):**
   - `DreEngine` consome exclusivamente `financial_entries` elegíveis (`dre_eligible = true`) por `competence_date` e `credit_card_invoice_items` elegíveis (`dre_eligible = true`) pelo **`due_date` da fatura** (`RF-058.1`), ignorando completamente `transfers`, `reserve_movements` (`CONTRIBUTION`/`RETURN_TO_FREE`), `INVOICE_PAYMENT`, `ROLLOVER_PRINCIPAL`, `CREDIT_CARRYOVER` e conciliações `PATRIMONIAL_NEUTRAL`.
   - `CashFlowEngine` opera estritamente sobre entrada e saída real/prevista de dinheiro nas contas (`ledger_movements` no realizado; obrigações em aberto, recorrências, compromissos e **saldo a pagar das faturas de cartão no `due_date`** no projetado — nunca descontando compras avulsas no cartão fora do vencimento!).
2. **Zero Burocracia (`PD-01`, `PD-02`):** Classificação DRE nas categorias possui padrão automático inteligente e Centros de Custo são 100% opcionais em todos os lançamentos.
3. **Zero Ponto Flutuante (`RNF-042`):** Todos os cálculos monetários, margens percentuais (em `bps` — pontos base `10000 = 100,00%`) e formatações brasileiras de exportação operam em `BigInt` (`minorUnits`) com `divideBigIntRoundHalfUp`.

---

## 2. Estrutura de Arquivos e Camadas DDD

```text
packages/contracts/src/
├── organization.ts                  # DreClassificationSchema, CostCenterDtoSchema, Create/UpdateCostCenterRequestSchema; dreClassification em Category
├── ledger.ts                        # Campo opcional costCenterId em CreateEntryRequestSchema / UpdateEntryRequestSchema / EntryDto
├── planning.ts                      # Campo opcional costCenterId em CreateRecurrenceRequestSchema / CreateCommitmentRequestSchema
├── cards.ts                         # Campo opcional costCenterId em CreateCreditCardPurchaseRequestSchema
├── reporting.ts                     # Todos schemas Zod e DTOs da Etapa 6 (Dashboard, DRE, Drill-down, CashFlow, YoY, Consolidated, Export)
└── index.ts                         # Reexporta reporting.ts

apps/api/
├── drizzle/
│   └── 0005_reporting_stage6.sql    # cost_centers, categories.dre_classification, cost_center_id FKs, índices analíticos e RLS fail-closed
└── src/
    ├── shared/db/schema.ts          # Exporta costCenters (via organization/infrastructure/schema.ts)
    ├── app.ts                       # Instancia ReportingService e monta createReportingRoutes()
    └── modules/
        ├── organization/            # Extensão: CostCenterService + dreClassification inteligente em categories
        ├── audit/                   # Ação REPORT_EXPORTED + eventos anti-IDOR em consultas consolidadas
        └── reporting/
            ├── domain/
            │   ├── dre-engine.ts                # Motor puro BigInt do DRE multinível + comparação orçado + drill-down
            │   ├── cash-flow-engine.ts          # Motor puro BigInt de Caixa Realizado + Projetado 30..365d + Break-even + Risco negativo
            │   ├── yoy-engine.ts                # Motor puro BigInt de comparativo anual mês a mês e por categoria/centro de custo
            │   ├── budget-alert-evaluator.ts    # Detector de limiares 85% (AMBER) e 100% (RED) sem bloqueio (PD-07)
            │   └── csv-formatter.ts             # Serialização UTF-8 BOM, ';', decimal PT-BR BigInt e sanitização anti-fórmula (PD-06)
            ├── application/
            │   ├── reporting-repository-port.ts # Contrato de leitura tipado dentro de TenantTransaction
            │   ├── reporting-service.ts         # Orquestração Dashboard, DRE, CashFlow, YoY, Consolidador e Exportações com Authz & Auditoria
            │   └── fx-batch-resolver.ts         # Resolução em lote de taxas PTAX/Frankfurter (HISTORICAL_PERIOD vs CONSTANT_AS_OF)
            ├── infrastructure/
            │   └── reporting-repository.ts      # Queries indexadas Drizzle consolidadas sob RLS fail-closed
            └── interface/http/
                └── reporting.routes.ts          # Rotas Hono /api/v1/reporting/*

apps/web/src/
├── shared/
│   ├── api/services.ts              # reportingApi + costCentersApi
│   ├── errors/humanizeError.ts      # Mensagens PT-BR (RF-073) para relatórios, exportações e auditoria
│   └── layout/AppShell.tsx          # Links de navegação Etapa 6 (detalhados na fase DESIGN_PROPOSAL)
└── features/
    ├── overview/                    # Evolução para Dashboard Executivo completo (ou /dashboard)
    └── reporting/                   # Páginas: DRE Gerencial, Fluxo de Caixa 30-365d, Comparativo YoY, Consolidador e PrintView
```

---

## 3. Modelagem de Dados Relacional (`0005_reporting_stage6.sql`) e RLS

### 3.1. Diagrama de Extensões Relacionais da Etapa 6

```mermaid
erDiagram
    financial_contexts ||--o{ cost_centers : "centros opcionais"
    currencies ||--o{ cost_centers : "moeda"
    cost_centers ||--o{ financial_entries : "atribui opcional"
    cost_centers ||--o{ recurrence_rules : "atribui opcional"
    cost_centers ||--o{ financial_commitments : "atribui opcional"
    cost_centers ||--o{ credit_card_purchases : "atribui opcional"
    cost_centers ||--o{ credit_card_invoice_items : "propaga item"

    categories {
        uuid id PK
        text nature
        text dre_classification "PD-01 padrao inteligente"
        text system_code
    }
    cost_centers {
        uuid id PK
        uuid organization_id
        uuid context_id
        text name
        text code
        bigint monthly_budget_limit_minor "PD-07 opcional"
        char currency_code
        boolean is_active
    }
```

### 3.2. Especificação da Migração `0005_reporting_stage6.sql`

1. **Classificação Gerencial de Categorias (`PD-01`):**
   ```sql
   ALTER TABLE categories
     ADD COLUMN IF NOT EXISTS dre_classification TEXT;

   ALTER TABLE categories
     ADD CONSTRAINT categories_dre_class_chk CHECK (
       dre_classification IS NULL
       OR dre_classification IN (
         'GROSS_REVENUE',
         'REVENUE_DEDUCTION',
         'FINANCIAL_INCOME',
         'OPERATIONAL_FIXED',
         'OPERATIONAL_VARIABLE',
         'FINANCIAL_EXPENSE'
       )
     ),
     ADD CONSTRAINT categories_dre_nature_chk CHECK (
       dre_classification IS NULL
       OR (nature = 'INCOME' AND dre_classification IN ('GROSS_REVENUE', 'FINANCIAL_INCOME'))
       OR (nature = 'EXPENSE' AND dre_classification IN ('REVENUE_DEDUCTION', 'OPERATIONAL_FIXED', 'OPERATIONAL_VARIABLE', 'FINANCIAL_EXPENSE'))
     );

   -- Backfill inteligente não-destrutivo em categorias existentes:
   UPDATE categories
   SET dre_classification = CASE
     WHEN nature = 'INCOME' AND lower(name) LIKE '%rendimento%' THEN 'FINANCIAL_INCOME'
     WHEN nature = 'INCOME' THEN 'GROSS_REVENUE'
     WHEN system_code = 'CREDIT_CARD_CHARGES' THEN 'FINANCIAL_EXPENSE'
     WHEN nature = 'EXPENSE' AND lower(name) IN ('moradia') THEN 'OPERATIONAL_FIXED'
     ELSE 'OPERATIONAL_VARIABLE'
   END
   WHERE dre_classification IS NULL;
   ```
   *(Atualizar também [seed-default-categories.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/organization/application/seed-default-categories.ts) para novos contextos já nascerem com `dreClassification` preenchida conforme esse padrão inteligente!)*

2. **Tabela `cost_centers` (`PD-02`):**
   ```sql
   CREATE TABLE cost_centers (
     id UUID PRIMARY KEY,
     organization_id UUID NOT NULL,
     context_id UUID NOT NULL,
     name TEXT NOT NULL,
     code TEXT,
     description TEXT,
     monthly_budget_limit_minor BIGINT CHECK (monthly_budget_limit_minor IS NULL OR monthly_budget_limit_minor >= 0),
     currency_code CHAR(3) NOT NULL REFERENCES currencies(code),
     is_active BOOLEAN NOT NULL DEFAULT true,
     created_by_user_id UUID NOT NULL REFERENCES users(id),
     created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     UNIQUE (id, organization_id, context_id),
     UNIQUE (id, organization_id),
     FOREIGN KEY (context_id, organization_id)
       REFERENCES financial_contexts(id, organization_id)
   );

   CREATE UNIQUE INDEX cc_org_ctx_name_uq
     ON cost_centers (organization_id, context_id, lower(name));

   CREATE INDEX cc_ctx_active_idx
     ON cost_centers (organization_id, context_id, is_active);
   ```

3. **Coluna opcional `cost_center_id` nas entidades financeiras (FKs compostas intra-tenant/intra-contexto):**
   - Adicionada como `UUID NULL` com `FOREIGN KEY (cost_center_id, organization_id, context_id) REFERENCES cost_centers(id, organization_id, context_id)` em:
     - `financial_entries`
     - `recurrence_rules`
     - `financial_commitments`
     - `credit_card_purchases`
     - `credit_card_invoice_items`

4. **Índices Analíticos de Desempenho (`RNF-045` — p95 < 1,5s):**
   ```sql
   CREATE INDEX entries_ctx_cost_comp_idx
     ON financial_entries (organization_id, context_id, competence_date, status)
     WHERE status <> 'CANCELLED';

   CREATE INDEX ledger_ctx_date_idx
     ON ledger_movements (organization_id, context_id, movement_date);

   CREATE INDEX cc_items_dre_idx
     ON credit_card_invoice_items (organization_id, context_id, dre_eligible, status, invoice_id);
   ```

5. **RLS Fail-Closed e Permissões em `cost_centers` (`RNF-040`):**
   ```sql
   ALTER TABLE cost_centers ENABLE ROW LEVEL SECURITY;
   ALTER TABLE cost_centers FORCE ROW LEVEL SECURITY;
   CREATE POLICY tenant_isolation_policy ON cost_centers
     USING (organization_id = app_current_org_id())
     WITH CHECK (organization_id = app_current_org_id());

   GRANT SELECT, INSERT, UPDATE, DELETE ON cost_centers TO finance_app;
   ```

---

## 4. Especificação dos Motores Determinísticos (`BigInt`)

### 4.1. `DreEngine` (`RF-057`, `RF-058`, `RF-059`, `PD-01`, `PD-03`)

```mermaid
flowchart TD
    Src1["financial_entries (dre_eligible=true, status!=CANCELLED)"] --> FilterMode{"Modo DRE (PD-03)"}
    Src2["credit_card_invoice_items JOIN invoices (dre_eligible=true, item.status=ACTIVE)"] --> FilterMode
    Excl["Excluidos: transfers, reserve_movements, INVOICE_PAYMENT, ROLLOVER_PRINCIPAL, CREDIT_CARRYOVER, conc. PATRIMONIAL_NEUTRAL"] -.->|"Nunca entram"| FilterMode

    FilterMode -->|"EFFECTIVE_COMPETENCE (padrao)"| Eff["Entradas: SETTLED usa settled_amount; PENDING usa planned_amount; PARTIAL usa settled + restante. Cartao: itens por invoice.due_date"]
    FilterMode -->|"SETTLED_ONLY"| Set["Entradas: settled_amount_minor. Cartao: itens de faturas status=PAID"]

    Eff --> Group["Agrupa por dre_classification, category, subcategory, cost_center e YYYY-MM"]
    Set --> Group
    Bud["annual_budget_item_months + entries PLANNED sem regra no orcamento"] --> Group
    Group --> Calc["Calcula Receita Liquida, Resultado Operacional Bruto, Resultado Liquido e Margem bps"]
```

**Estrutura hierárquica exata das 7 linhas (`DreLineKey`):**
1. **`GROSS_REVENUE` (`(+) Receita Bruta Operacional`)**
2. **`REVENUE_DEDUCTION` (`(-) Deduções sobre Receitas`)**
3. **`NET_REVENUE` (`(=) Receita Líquida` = `GROSS_REVENUE - REVENUE_DEDUCTION`)**
4. **`OPERATIONAL_EXPENSES` (`(-) Custos e Despesas Operacionais`)**, subdividida em:
   - `OPERATIONAL_FIXED` (`Custos e Despesas Fixas`)
   - `OPERATIONAL_VARIABLE` (`Custos e Despesas Variáveis`)
5. **`GROSS_OPERATIONAL_RESULT` (`(=) Resultado Antes dos Juros e Encargos` = `NET_REVENUE - OPERATIONAL_EXPENSES`)**
6. **`FINANCIAL_RESULT` (`(+/-) Receitas e Despesas Financeiras`)**, subdividida em:
   - `FINANCIAL_INCOME` (`(+) Receitas Financeiras`)
   - `FINANCIAL_EXPENSE` (`(-) Despesas Financeiras e Encargos`)
7. **`NET_OPERATIONAL_RESULT` (`(=) Resultado Operacional Líquido` = `GROSS_OPERATIONAL_RESULT + FINANCIAL_INCOME - FINANCIAL_EXPENSE`)** e **`netMarginBps`**:
   - Se `NET_REVENUE <= 0n`: `netMarginBps = null` (exibido na UI como `"—"` — `RF-053`);
   - Se `NET_REVENUE > 0n`: `divideBigIntRoundHalfUp(NET_OPERATIONAL_RESULT * 10_000n, NET_REVENUE)` (ex.: `+325000 * 10000 / 940000 = 3457` bps = `34,57%` — Cenário 01!).

**Reconciliação de Faturas no DRE (`RF-058.1`):**
- Itens de cartão com `amountMinor > 0` (`PURCHASE_INSTALLMENT`, `FX_ADJUSTMENT` positivo, `ROLLOVER_CHARGE`) somam nas respectivas categorias (`OPERATIONAL_*`, `REVENUE_DEDUCTION` ou `FINANCIAL_EXPENSE`);
- Itens redutores (`REFUND`, `ANTICIPATION_DISCOUNT`, `FX_ADJUSTMENT` negativo) possuem `amountMinor < 0`, abatendo diretamente da categoria correspondente na competência do `due_date` da fatura.

### 4.2. `CashFlowEngine` (`RF-060` a `RF-062`, `PD-04`)

#### A. Fluxo de Caixa Realizado (`realized`)
- Calcula `openingBalanceMinor` somando `accounts.initialBalanceMinor` + soma líquida de `ledger_movements` anteriores a `fromDate` (convertidos para `targetCurrency`).
- Varre `ledger_movements` entre `fromDate` e `toDate`:
  - Verifica neutralidade de transferências por `transfer_id`: se **ambas as pontas** (`TRANSFER_OUT` e `TRANSFER_IN`) pertencem ao conjunto selecionado `(selectedContextIds, selectedAccountIds)`, o par é **eliminado** das entradas/saídas e contabilizado em `eliminatedTransfersMinor`; caso apenas uma ponta esteja no filtro, contabiliza normalmente como entrada/saída externa ao recorte (`RF-060`, `RF-065`).
  - Inclui `ENTRY_SETTLEMENT`, `INVOICE_PAYMENT`, `RECONCILIATION_ADJUSTMENT` e `REVERSAL` exatamente na `movement_date`.
  - Agrupa por `DAY`, `WEEK` (segunda a domingo) ou `MONTH` (`YYYY-MM`).

#### B. Fluxo de Caixa Projetado 30–365 Dias (`projected` — `PD-04`)

```mermaid
flowchart TD
    Start["Saldo Bancario Real Hoje (Dia 0)"] --> Overdue{"includeOverdueOnDayZero = true?"}
    Overdue -->|Sim| DedDia0["Soma/Subtrai entradas e faturas vencidas < today no Dia 0"]
    Overdue -->|Nao| Timeline["Varre dia a dia d = today .. today + horizonDays"]
    DedDia0 --> Timeline

    Timeline --> SrcA["Entradas PENDING/PARTIAL/PLANNED por due_date"]
    Timeline --> SrcB["Recorrencias ATIVAS nao materializadas deduplicadas por ruleId+key"]
    Timeline --> SrcC["Faturas de cartao abertas/futuras pelo saldo restante no due_date"]
    Timeline --> SrcD["Aportes de reserve_schedules na curva paralela de Saldo Livre"]

    SrcA --> Daily["Consolida entradas, saídas, saldo bancario e saldo livre do dia d"]
    SrcB --> Daily
    SrcC --> Daily
    SrcD --> Daily

    Daily --> Risk{"saldoBancario(d) < 0?"}
    Risk -->|Sim| FlagNeg["Registra primeiro dia critico, menor vale e contagem de dias no vermelho"]
    Risk -->|Nao| NextDay["Proximo dia ate 365d"]
    FlagNeg --> NextDay
```

- **Regra Anti-Duplicação de Cartões (`RF-061` item 4):** Nenhuma compra avulsa de cartão entra na curva de caixa projetado; somente o **saldo líquido restante de cada fatura** (`status NOT IN ('PAID', 'ROLLED_OVER')`, `remainingAmountMinor > 0`) entra exatamente no `invoice.due_date` (ou no Dia 0 se `due_date < today` e `includeOverdueOnDayZero = true`).
- **Indicador de Ponto de Equilíbrio (`RF-062.2`):**
  - `totalProjectedInflowsMinor`: total de entradas previstas no horizonte;
  - `totalProjectedOutflowsMinor`: total de saídas previstas no horizonte (incluindo atrasados se ativos);
  - `breakEvenInflowsRequiredMinor`: `max(0n, totalProjectedOutflowsMinor - max(0n, startingBankBalanceMinor))` (quanto precisa entrar no horizonte para cobrir todas as saídas considerando o caixa inicial) e `totalOutflowsCoverageTargetMinor = totalProjectedOutflowsMinor` (fluxo de equilíbrio operacional entradas = saídas).

### 4.3. `ExecutiveDashboardEngine` & Alertas Proativos (`RF-053` a `RF-056`, `PD-07`)

Calcula em uma transação RLS:
1. **KPIs e Tendência:** Chama `DreEngine` para `[from..to]` e para o período equivalente imediatamente anterior (ex.: mês anterior quando `THIS_MONTH`), computando variações absolutas e percentuais (`bps`).
2. **4 Saldos:** Reutiliza diretamente `BalanceSummaryService.computeContextSummaryInTx` (ou `getConsolidatedBalancesSummary` quando multi-contexto), garantindo 100% de consistência (`RNF-043`).
3. **Distribuições (% em `bps` somando 100,00%):** Por Categoria/Subcategoria e por Centro de Custo (`costCenterId` ou `"Sem centro de custo"`). Para evitar erro de soma (`99,99%` ou `100,01%`) na distribuição percentual, calcula cada fatia com `BigInt` (`roundHalfUp(part * 10_000n, total)`) alocando eventual `1 bps` residual na maior categoria (ou exibindo total exato de `100,00%` conforme Cenário 01!).
4. **Alertas Proativos (`ProactiveAlertDto[]`):**
   - `UNCOVERED_RESERVE_ACCOUNT` / `UNCOVERED_RESERVE_CONTEXT` (Etapa 4);
   - `INVOICE_DUE_SOON` (`CLOSED`/`PARTIALLY_PAID` vencendo em até 5 dias) e `INVOICE_OVERDUE`;
   - `ENTRY_DUE_SOON` / `ENTRY_OVERDUE`;
   - `BUDGET_WARNING_85` (`severity: "AMBER"`, uso $\ge 85\%$ e $< 100\%$ do orçamento mensal de categoria ou centro de custo) e `BUDGET_EXCEEDED_100` (`severity: "RED"`, uso $\ge 100\%$ — `PD-07`);
   - `NEGATIVE_CASH_RISK` (quando `CashFlowEngine` de 30 dias detectar `negativeDaysCount > 0`).

### 4.4. `ConsolidationEngine` e `YearOverYearEngine` (`RF-063` a `RF-065`, `PD-05`)

- **Autorização Estrita (`RNF-040`, Cenário 10):**
  - Se o caller informar `contextIds`, valida se TODOS pertencem à organização ativa e possuem grant `report:read` para `userId` (`AuthorizationService.listAuthorizedContextIds`).
  - Se qualquer `contextId` solicitado não existir na organização (outro tenant) ou não estiver autorizado ao usuário, grava evento `ANOMALOUS_RESOURCE_ACCESS` / `CROSS_TENANT_ACCESS_ATTEMPT` em `audit_logs` via `AuditService.recordSecurityEvent` e lança `403 FORBIDDEN` (`"Você não tem permissão para consultar um ou mais contextos solicitados."`) ou `404`.
  - Se `contextIds` for omitido, consolida exclusivamente os contextos ativos autorizados ao usuário (`report:read`).
- **Conversão Cambial (`PD-05`):**
  - `HISTORICAL_PERIOD` (padrão): fluxos do mês `YYYY-MM` usam taxa oficial de `endOfMonth(YYYY-MM)` (limitado a `asOfDate` se mês corrente/futuro); saldos patrimoniais usam taxa de `asOfDate`.
  - `CONSTANT_AS_OF`: fluxos e saldos convertidos pela taxa única de `asOfDate`.
  - Retorna `appliedRates[]` completo para transparência.
- **Comparativo YoY (`RF-063`):**
  - Recebe `years` (ex.: `[2025, 2026]`), executa `DreEngine` para os 12 meses de cada ano e calcula variação mês a mês e anual de Receita Líquida, Despesas Totais, Resultado Líquido, Margem (`p.p.`), Categorias e Centros de Custo.

### 4.5. `ExportService` (`RF-066`, `RF-067`, `PD-06`, `RNF-041`)

- **Permissão:** Requer `report:export` em **todos** os `contextIds` do recorte (`OPERATOR` sem `report:export` recebe `403 FORBIDDEN`).
- **Auditoria Obrigatória (`RF-067`):** Grava em `audit_logs` dentro da transação `UnitOfWork`:
  - `action: "REPORT_EXPORTED"`, `entityType: "financial_report"`, `afterState: { reportType, format: "CSV" | "PDF", targetCurrencyCode, contextIds, filtersSummary }`.
- **CSV Determinístico Brasileiro (`PD-06`):**
  - Prefixo UTF-8 BOM `\uFEFF`, separador `;`, CRLF `\r\n`;
  - Formatação monetária exata por `BigInt` (`minorUnits` e `currency.minorUnits`): separador de milhar `.` e decimal `,` (ex.: `R$ 1.234,56` ou `-R$ 450,00`, ou conforme formato numérico com símbolo);
  - **Sanitização Anti-Fórmula (`RNF-041`):** Em qualquer campo textual (`descrição`, `categoria`, `centro de custo`, `contexto`), se iniciar com `=`, `+`, `-`, `@`, `\t` ou `\r` (mesmo após espaços iniciais), prefixa `'` e escapa aspas duplas `"`.

---

## 5. Contratos de API HTTP/JSON (`packages/contracts/src/reporting.ts`)

### 5.1. Extensões em Contratos Existentes
- **`packages/contracts/src/organization.ts`:**
  - `DreClassificationSchema`: `"GROSS_REVENUE" | "REVENUE_DEDUCTION" | "FINANCIAL_INCOME" | "OPERATIONAL_FIXED" | "OPERATIONAL_VARIABLE" | "FINANCIAL_EXPENSE"`.
  - `CostCenterDtoSchema`, `CreateCostCenterRequestSchema`, `UpdateCostCenterRequestSchema`.
  - `dreClassification?: DreClassification | null` opcional em criação/edição de categoria e resolvido em `CategoryDto`.
- **`packages/contracts/src/ledger.ts`, `planning.ts`, `cards.ts`:**
  - Campo opcional `costCenterId?: Uuid | null` em entradas, recorrências, compromissos e compras no cartão.

### 5.2. Endpoints da Etapa 6 (`/api/v1`)

#### Centros de Custo (`organization`)
| Método e Rota | Permissão | Payload Request / Query | Resposta `2xx` |
| :--- | :--- | :--- | :--- |
| `GET /contexts/:contextId/cost-centers` | `category:read` | `?includeInactive=false` | `200`: Lista de `CostCenterDto`. |
| `POST /contexts/:contextId/cost-centers` | `category:manage` | `{ name, code?, description?, monthlyBudgetLimitMinor?, currencyCode? }` | `201`: `CostCenterDto`. |
| `PATCH /cost-centers/:costCenterId` | `category:manage` | `{ name?, code?, description?, monthlyBudgetLimitMinor?, isActive? }` | `200`: `CostCenterDto`. |

#### Inteligência Financeira e Relatórios (`reporting`)
| Método e Rota | Permissão | Query / Payload | Resposta `2xx` e Regras |
| :--- | :--- | :--- | :--- |
| `GET /reporting/dashboard` | `report:read` | `?contextIds=&from=YYYY-MM-DD&to=YYYY-MM-DD&targetCurrency=&costCenterId=` | `200`: `ExecutiveDashboardDto` (KPIs, comparação período anterior, 4 saldos, evolução, distribuição por categoria e centro de custo, alertas proativos). |
| `GET /reporting/dre` | `report:read` | `?contextIds=&fromYearMonth=YYYY-MM&toYearMonth=YYYY-MM&granularity=MONTHLY\|TOTAL&mode=EFFECTIVE_COMPETENCE\|SETTLED_ONLY&targetCurrency=&fxMode=HISTORICAL_PERIOD\|CONSTANT_AS_OF&categoryId=&costCenterId=` | `200`: `DreReportDto` (7 níveis hierárquicos, colunas mensais + total + orçado ciclo anual + desvio). |
| `GET /reporting/dre/drill-down` | `report:read` | `?contextIds=&yearMonth=&fromYearMonth=&toYearMonth=&dreLine=&categoryId=&subcategoryId=&costCenterId=&mode=&targetCurrency=&fxMode=` | `200`: `DreDrillDownDto` (lista de entradas e itens de fatura somando o valor exato da célula). |
| `GET /reporting/cash-flow/realized` | `report:read` | `?contextIds=&accountIds=&from=YYYY-MM-DD&to=YYYY-MM-DD&groupBy=DAY\|WEEK\|MONTH&targetCurrency=&fxMode=` | `200`: `RealizedCashFlowDto` (regime de caixa estrito com neutralização de transferências do recorte). |
| `GET /reporting/cash-flow/projected` | `report:read` | `?contextIds=&horizonDays=30\|60\|90\|180\|365&includeOverdueOnDayZero=true&liquidAccountsOnly=false&includeReserveProjection=true&targetCurrency=` | `200`: `ProjectedCashFlowDto` (curva diária de Saldo Bancário + Saldo Livre Projetado, dias negativos, ponto de equilíbrio e eventos por dia). |
| `GET /reporting/yoy` | `report:read` | `?contextIds=&years=2025,2026&targetCurrency=&fxMode=HISTORICAL_PERIOD\|CONSTANT_AS_OF&costCenterId=` | `200`: `YearOverYearComparisonDto` (mês a mês, total anual, variação absoluta/%, margem em `p.p.`, categorias e centros de custo). |
| `GET /reporting/consolidated` | `report:read` | `?contextIds=&fromYearMonth=YYYY-MM&toYearMonth=YYYY-MM&asOfDate=YYYY-MM-DD&targetCurrency=&fxMode=HISTORICAL_PERIOD\|CONSTANT_AS_OF` | `200`: `ConsolidatedReportDto` (patrimônio, resultado DRE, cotações aplicadas, `eliminatedInternalTransfersMinor` e detalhamento por contexto). |
| `POST /reporting/export/csv` | `report:export` | `{ reportType, filters }` | `200 text/csv; charset=utf-8` (UTF-8 BOM, `;`, decimal PT-BR, anti-fórmula) + grava `REPORT_EXPORTED` em `audit_logs`. |
| `POST /reporting/export/pdf-snapshot` | `report:export` | `{ reportType, filters }` | `200`: `PrintReportSnapshotDto` (dados e metadados limpos para layout print-ready) + grava `REPORT_EXPORTED` (`format: "PDF"`) em `audit_logs`. |

---

## 6. Segurança, Linguagem Humana e Desempenho

1. **Proteção Anti-IDOR Multi-Contexto e Multi-Organização (`RNF-040`):**
   - `ReportingService.resolveAuthorizedContextsInTx(tx, requestedContextIds, requiredPermission)` valida pertencimento à organização ativa (via RLS) e permissão (`report:read` ou `report:export`) em **cada** contexto pedido. Qualquer divergência grava evento de auditoria de segurança (`ANOMALOUS_RESOURCE_ACCESS` / `CROSS_TENANT_ACCESS_ATTEMPT`) e rejeita a operação integralmente sem vazar dados parciais.
2. **Linguagem 100% Humana (`RF-073` / [humanizeError.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/errors/humanizeError.ts)):**
   - Todos os níveis do DRE (`"Receita Bruta"`, `"Deduções sobre Receitas"`, `"Receita Líquida"`, `"Custos e Despesas Fixas"`, `"Custos e Despesas Variáveis"`, `"Receitas Financeiras"`, `"Despesas Financeiras e Encargos"`, `"Resultado Operacional Líquido"`), alertas proativos, rótulos CSV/PDF e ações de auditoria (`REPORT_EXPORTED` ➔ `"Relatório financeiro exportado"`, `COST_CENTER_*`) utilizam exclusivamente português claro.
3. **Desempenho (`RNF-045` < 1,5 s / Export < 3 s):**
   - Índices compostos adicionados na migração `0005` + `FxBatchResolver` evitando queries repetidas de câmbio por linha; geração em streaming/string buffer de CSV em memória com `BigInt` para milhares de linhas em poucos milissegundos.

---

## 7. Plano de Implementação e Critérios de Verificação

1. **Fase 6A — Migração, Categorias/Centros de Custo e Contratos (`0005_reporting_stage6.sql`):**
   - Aplicar `dre_classification` em `categories`, criar `cost_centers` com RLS fail-closed e índices analíticos, e publicar `packages/contracts/src/reporting.ts` + extensões em `organization.ts`, `ledger.ts`, `planning.ts`, `cards.ts`.
2. **Fase 6B — Motores Puros e API `reporting` + Testes de Integração:**
   - Implementar `DreEngine`, `CashFlowEngine`, `ExecutiveDashboardEngine`, `ConsolidationEngine`, `YearOverYearEngine`, `ExportService` e `CostCenterService`.
   - **Gate:** Testes unitários puros (`BigInt`, margens, fórmulas anti-injeção CSV, dia negativo 30–365d) + suíte de integração PostgreSQL cobrindo **todos os 10 Cenários Gherkin** de [TASK-005-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-005-requirements.md) (incluindo neutralidade de cartão/transferências/reservas, eliminação intercontexto, CSV BOM/anti-fórmula, auditoria de exportação, IDOR e bloqueio de exportação ao `Operador`).
3. **Fase 6C — Proposta Visual (`DESIGN_PROPOSAL`) e Interface React:**
   - Submeter `docs/ui/TASK-005-design.md` ao PO antes da codificação do Dashboard Executivo, DRE Gerencial, Fluxo de Caixa 30–365 dias, Comparativo YoY, Consolidador Multi-Contexto, Centros de Custo e layout `@media print` (PDF).

---

## 8. Pontos de Atenção para Aprovação do Product Owner

1. **Permissão Reutilizada para Centros de Custo:** Para evitar necessidade de backfill em permissões já emitidas de usuários secundários em organizações existentes, a gestão de `cost_centers` reutiliza `"category:manage"` / `"category:read"` (já atribuídas a Proprietário/Gestor e leitura a Operador/Visualizador), mantendo `"report:read"` e `"report:export"` estritos para os demonstrativos e exportações.
2. **Auditoria Obrigatória também na Impressão Executiva (PDF):** O botão de gerar relatório PDF/impressão dispara `POST /api/v1/reporting/export/pdf-snapshot` antes de abrir a visualização limpa `@media print`, garantindo que 100% das exportações PDF sejam validadas contra `report:export` e registradas em `audit_logs` (`RF-067`, Cenário 09).
3. **Projeção de 365 Dias Além do Ciclo Anual Aberto:** Caso os 365 dias avancem para um ano cujo ciclo anual ainda não tenha sido aberto/materializado, o `CashFlowEngine` projeta automaticamente em memória os slots das recorrências ativas (deduplicando contra entradas já materializadas/canceladas), evitando falhas ou buracos na curva de caixa longo.

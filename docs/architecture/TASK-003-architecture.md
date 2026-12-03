# TASK-003 — Arquitetura Técnica da Etapa 4 (Reservas Financeiras, Saldo Livre e Reserva Descoberta)

- **ID da Demanda:** TASK-003
- **Etapa do Roadmap:** Etapa 4 — Reservas Financeiras
- **Status:** Proposta Arquitetural para Aprovação do PO
- **Data:** 2026-11-27
- **Responsável:** Solution Architect
- **Referências:**
  - Requisitos Aprovados: [TASK-003-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-003-requirements.md)
  - ADRs Etapa 4: [TASK-003-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-003-adr.md)
  - Arquitetura Base (Marco 1): [TASK-001-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-001-architecture.md)
  - Arquitetura Etapa 3 (Planejamento): [TASK-002-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-002-architecture.md)
  - Controle da Demanda: [TASK-003.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-003.md)

---

## 1. Visão Geral e Integração com as Etapas 1, 2 e 3

A Etapa 4 implanta o módulo `reserves` (`apps/api/src/modules/reserves/`) e o conecta diretamente às fundações e hooks já preparados na plataforma:

1. **Banco de Dados e RLS (`apps/api/drizzle/0003_reserves_stage4.sql`):**
   - Cria as três tabelas centrais `financial_reserves`, `reserve_movements` (*append-only*) e `reserve_schedules` com chaves estrangeiras compostas para `financial_contexts`, `financial_accounts`, `transfers`, `financial_entries` e `ledger_movements`, sob `FORCE ROW LEVEL SECURITY` fail-closed (`app_current_org_id()`).
   - Adiciona coluna opcional `reserve_id` em `annual_budget_items` para eliminar dupla contagem entre reservas planejadas da Etapa 3 e cronogramas recorrentes de reservas da Etapa 4.
2. **Permissões Existentes (`packages/contracts/src/permissions.ts`):**
   - Utiliza integralmente os códigos `reserve:read` e `reserve:manage` já provisionados em [permissions.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/permissions.ts) (`OWNER` e `MANAGER` têm `reserve:read` + `reserve:manage`; `OPERATOR` e `VIEWER` têm exclusivamente `reserve:read`, atendendo `RF-069` e Cenário 10).
3. **Motor Monetário e Calendário Civil (`packages/money`):**
   - Reutiliza [Money](file:///home/capgestec/projetos/Controle_Financeiro/packages/money/src/money.ts), [CivilDate](file:///home/capgestec/projetos/Controle_Financeiro/packages/money/src/civil-date.ts), [convertMoney](file:///home/capgestec/projetos/Controle_Financeiro/packages/money/src/fx.ts) e `recurrence-calendar.ts` (sem ponto flutuante e sem *date drift*).
4. **Sinalização Não-Bloqueante em Tempo Real (`meta.warnings`):**
   - Aproveita a infraestrutura já existente de [envelope.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/shared/http/envelope.ts), [FinanceWorkspaceProvider.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/app/providers/FinanceWorkspaceProvider.tsx) e [UncoveredReserveBanner.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/ui/UncoveredReserveBanner.tsx), que já escutam `UNCOVERED_RESERVE_ACCOUNT` e `UNCOVERED_RESERVE_CONTEXT`!
   - Atualiza [FourBalanceStrip.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/ui/FourBalanceStrip.tsx) / `OverviewPage.tsx` para consumir os 4 saldos calculados deterministicamente no servidor (`GET /contexts/:contextId/balances-summary`).

```mermaid
flowchart LR
    Web["Frontend React (features/reserves e OverviewPage)"] -->|HTTP JSON| ApiV1["Hono Router /api/v1 (apps/api)"]

    subgraph Modules["Modulos Backend (apps/api/src/modules)"]
        Reserves["reserves (Reservas, Movimentos, 4 Saldos, Detector 2 Niveis)"]
        Ledger["ledger (Contas, Entradas, Transferencias, Conciliacao)"]
        Planning["planning (Ciclos Anuais e Projecoes)"]
        Currency["currency (Taxas FX)"]
        Audit["audit (Trilha Append-Only)"]
    end

    ApiV1 --> Reserves
    ApiV1 --> Ledger
    Reserves -->|"Aporte c/ Transferencia / Liquidacao EXPENSE_UTILIZATION"| Ledger
    Ledger -->|"Avalia Reserva Descoberta em cada mutacao bancaria"| Reserves
    Planning -->|"Projeta aportes recorrentes e transporta reservas ativas"| Reserves
    Reserves --> Currency
    Reserves --> Audit
    Reserves -->|"UnitOfWork (SET LOCAL RLS)"| Pg[("PostgreSQL 18")]
```

---

## 2. Estrutura de Arquivos e Camadas DDD

```text
packages/contracts/src/
├── common/
│   ├── errors.ts                     # Novos ErrorCodes: RESERVE_INSUFFICIENT_BALANCE, RESERVE_NON_ZERO_BALANCE, etc.
│   └── envelope.ts                   # Novo FinancialWarningCode: RESERVE_REVERSAL_LINKED_ENTRY
├── reserves.ts                       # Todos schemas Zod e DTOs da Etapa 4
└── index.ts                          # Reexporta reserves.ts

apps/api/
├── drizzle/
│   └── 0003_reserves_stage4.sql      # financial_reserves, reserve_movements, reserve_schedules, triggers, RLS e grants
└── src/
    ├── shared/db/schema.ts           # Exporta schema de reserves
    ├── app.ts                        # Instancia ReserveService e injeta UncoveredReserveEvaluator + Ledger integration
    └── modules/
        ├── reserves/
        │   ├── domain/
        │   │   ├── reserve-calculator.ts       # Saldo derivado da reserva, progresso e aporte mensal sugerido (ceilDiv BigInt)
        │   │   ├── four-balances-calculator.ts # Cálculo puro dos 4 Saldos (Bancário, Reservado, Comprometido, Livre)
        │   │   ├── uncovered-detector.ts       # Detector puro em 2 níveis (PD-01 Opção A)
        │   │   └── schedule-calculator.ts      # Projeção de ocorrências do cronograma usando recurrence-calendar.ts
        │   ├── application/
        │   │   ├── reserve-ports.ts            # Portas leves (UncoveredReserveEvaluatorPort, ReservePlanningPort)
        │   │   ├── balance-summary-service.ts  # Leitura dos 4 saldos por contexto e consolidado + cobertura
        │   │   └── reserve-service.ts          # Casos de uso atômicos (CRUD, Aporte Virtual/Transf, Resgate, Utilização em Despesa, Estorno, Cronograma)
        │   ├── infrastructure/
        │   │   ├── schema.ts                   # Schemas Drizzle: financialReserves, reserveMovements, reserveSchedules
        │   │   └── reserve-repository.ts       # Consultas e locks pessimistas em TenantTransaction
        │   └── interface/http/
        │       └── reserves.routes.ts          # Rotas Hono /api/v1/contexts/:contextId/reserves, /reserves/*, /balances-summary
        ├── ledger/application/
        │   └── ledger-service.ts               # Expõe applySettlementInTx / createTransferInTx; chama UncoveredReserveEvaluatorPort e bloqueia arquivamento de conta com reservas ativas
        ├── organization/application/
        │   └── organization-service.ts         # Enriquece resumo consolidado com 4 saldos e alertas de cobertura
        └── planning/application/
            ├── annual-cycle-service.ts         # Travessia de reservas ATIVAS na virada do ciclo (RF-042)
            └── simulation-service.ts           # Integra reserve_schedules nas projeções anuais oficiais (RF-041.3)

apps/web/src/
├── shared/
│   ├── api/services.ts               # Cliente reservasApi e balancesSummaryApi
│   ├── errors/humanizeError.ts       # Mensagens PT-BR (RF-070) para erros, warnings e auditoria de reservas
│   └── layout/AppShell.tsx           # Ativa navegação "Reservas" (a ser detalhada na fase DESIGN_PROPOSAL)
└── features/
    ├── overview/OverviewPage.tsx     # Consome balances-summary real (substitui reservedMinor={0})
    └── reserves/                     # Telas de Reservas, Aportes/Resgates e Cronograma (DESIGN_PROPOSAL)
```

---

## 3. Modelagem de Domínio e Algoritmos Determinísticos

### 3.1. Entidades e Ciclo de Vida

```mermaid
stateDiagram-v2
    [*] --> ACTIVE : Reserva criada (Global ou Vinculada a Conta)
    ACTIVE --> COMPLETED : Concluir reserva (exige saldo 0 ou devolucao atomica)
    ACTIVE --> CANCELLED : Cancelar reserva (exige saldo 0 ou devolucao atomica)
    COMPLETED --> [*] : Preservada no historico (nao recriada na virada de ciclo)
    CANCELLED --> [*] : Preservada no historico
```

**Regras invariantes de `FinancialReserve` (`RF-036`, `PD-03`):**
1. Se `linkedAccountId !== null`:
   - A conta deve existir no mesmo `(organizationId, contextId)` e estar `ACTIVE`;
   - `reserve.currencyCode` **deve ser obrigatoriamente igual** a `account.currencyCode` (`PD-03` Opção A). Ao vincular posteriormente uma reserva global a uma conta de moeda distinta, rejeitar com `422 RESERVE_ACCOUNT_CURRENCY_MISMATCH`.
2. **Aporte Mensal Sugerido (`RF-036.1` / Cenário 08):**
   - Sempre que `targetAmountMinor !== null && targetDate !== null && status === 'ACTIVE'`:
     - Se `accumulatedBalanceMinor >= targetAmountMinor`: `suggestedMonthlyContributionMinor = 0n`;
     - Caso contrário, `remainingMinor = targetAmountMinor - accumulatedBalanceMinor`;
     - `monthsRemaining = max(1, (targetDate.year - refDate.year) * 12 + (targetDate.month - refDate.month) + 1)`;
     - Divisão teto exata em `BigInt`: `(remainingMinor + BigInt(monthsRemaining) - 1n) / BigInt(monthsRemaining)`.
     - *Exemplo (Cenário 08):* Meta `600000n` (R$ 6.000,00), Acumulado `240000n` (R$ 2.400,00), `refDate = 2027-01-01`, `targetDate = 2027-12-31` ➔ `months = 12`, `remaining = 360000n` ➔ `(360000n + 11n) / 12n = 30000n` (R$ 300,00/mês).

### 3.2. Algoritmo Determinístico dos Quatro Saldos (`RF-039`, `PD-01`, `PD-02`, `PD-05`)

Todos os cálculos operam em subunidades mínimas inteiras (`BigInt`) e são convertidos para a moeda de visualização (`viewCurrency`, padrão `context.defaultCurrencyCode`) com [convertMoney](file:///home/capgestec/projetos/Controle_Financeiro/packages/money/src/fx.ts) usando a taxa vigente em `asOfDate` (`today` no fuso horário do contexto).

Para o contexto $C$:

1. **Saldo Bancário Real (`bankBalanceMinor`):**
   - Para cada conta financeira `ACTIVE` $A \in C$:
     $$\text{bal}(A) = A.\text{initial\_balance\_minor} + \sum_{\substack{m \in \text{ledger\_movements}(A) \\ m.\text{movement\_date} \le \text{today}}} \begin{cases} +m.\text{amount\_minor} & \text{se } m.\text{direction} = \text{IN} \\ -m.\text{amount\_minor} & \text{se } m.\text{direction} = \text{OUT} \end{cases}$$
   - Converte $\text{bal}(A)$ para `viewCurrency`:
     - `liquidBankBalanceMinor` = $\sum_{A.\text{is\_liquid}=\text{true}} \text{conv}(\text{bal}(A))$
     - `illiquidBankBalanceMinor` = $\sum_{A.\text{is\_liquid}=\text{false}} \text{conv}(\text{bal}(A))$
     - `bankBalanceMinor = liquidBankBalanceMinor + illiquidBankBalanceMinor`.

2. **Saldo Reservado (`reservedBalanceMinor`):**
   - Para cada reserva `ACTIVE` $R \in C$:
     $$\text{resBal}(R) = \sum_{m \in \text{reserve\_movements}(R)} \begin{cases} +m.\text{amount\_minor} & \text{se } m.\text{direction} = \text{IN} \\ -m.\text{amount\_minor} & \text{se } m.\text{direction} = \text{OUT} \end{cases}$$
   - Agrupa em `viewCurrency`:
     - `globalReservedMinor` = $\sum_{R.\text{linked\_account\_id} = \text{NULL}} \text{conv}(\text{resBal}(R))$
     - `linkedLiquidReservedMinor` = $\sum_{A(R).\text{is\_liquid}=\text{true}} \text{conv}(\text{resBal}(R))$
     - `linkedIlliquidReservedMinor` = $\sum_{A(R).\text{is\_liquid}=\text{false}} \text{conv}(\text{resBal}(R))$
     - `reservedBalanceMinor = globalReservedMinor + linkedLiquidReservedMinor + linkedIlliquidReservedMinor`.

3. **Saldo Comprometido (`committedBalanceMinor` — `PD-01` Marco 1 + `PD-02`/`PD-05` Etapa 4):**
   - Calcula `windowEnd` segundo `organization.committed_horizon_mode`:
     - `END_OF_MONTH` ➔ `today.endOfMonth()`
     - `NEXT_30_DAYS` ➔ `today.addDays(30)`
   - Seleciona `financial_entries` em $C$ com:
     - `entry_kind = 'EXPENSE'`
     - `status IN ('PENDING', 'PARTIALLY_SETTLED')` *(exclui `PLANNED`, `SETTLED` e `CANCELLED`!)*
     - `due_date <= windowEnd` *(inclui atrasadas `due_date < today` e vencimentos até `windowEnd`)*
   - Para cada entrada $E$: $\text{rem}(E) = \max(0, E.\text{planned\_amount\_minor} - E.\text{settled\_amount\_minor})$.
   - `committedBalanceMinor` = $\sum \text{conv}(\text{rem}(E))$.
   - **Regra `PD-02`:** Cronogramas `reserve_schedules` **não** entram em `committedBalanceMinor`.
   - *(Hook Etapa 5: quando o módulo de Cartões existir, somar saldo em aberto de faturas do ciclo vigente.)*

4. **Saldo Livre (`freeBalanceMinor` — `PD-05`):**
   $$\text{freeBalanceMinor} = \text{bankBalanceMinor} - \text{reservedBalanceMinor} - \text{committedBalanceMinor}$$

### 3.3. Detector de Reserva Descoberta em Dois Níveis (`RF-040`, `PD-01` Opção A)

```mermaid
flowchart TD
    Start["Avaliacao Pos-Mutacao (Contexto C)"] --> L1Loop["Nivel 1: Para cada conta ACTIVE A com reservas ATIVAS vinculadas"]
    L1Loop --> L1Check{"bal(A) < sum(resBal(R) vinculadas a A)?"}
    L1Check -->|Sim| EmitL1["Adiciona warning UNCOVERED_RESERVE_ACCOUNT (deficit = sumLinked - bal(A), moeda de A)"]
    L1Check -->|Nao| L2Prep
    EmitL1 --> L2Prep["Nivel 2: Liquidez do Contexto (moeda padrao do contexto)"]
    L2Prep --> L2Calc["liquidAvailable = sum(bal contas is_liquid=true); dependentReserved = globalReserved + linkedLiquidReserved"]
    L2Calc --> L2Check{"liquidAvailable < dependentReserved?"}
    L2Check -->|Sim| EmitL2["Adiciona warning UNCOVERED_RESERVE_CONTEXT (deficit = dependentReserved - liquidAvailable)"]
    L2Check -->|Nao| Done["Retorna meta.warnings (sem bloquear operacoes reais)"]
    EmitL2 --> Done
```

**Regras críticas do Detector:**
- **Nível 1 (`UNCOVERED_RESERVE_ACCOUNT`):** Avalia **toda** conta vinculada (`is_liquid = true` ou `false`) diretamente na moeda nativa da conta (`PD-03` garante mesma moeda). Mesmo se houver sobra de dinheiro em outra conta do contexto (Cenário 06), dispara o alerta específico naquela conta!
- **Nível 2 (`UNCOVERED_RESERVE_CONTEXT`):** Compara contas com `is_liquid = true` frente a reservas globais (`linked_account_id IS NULL`) + reservas vinculadas a contas `is_liquid = true`. Reservas vinculadas a contas `is_liquid = false` ficam isoladas ao Nível 1 (`PD-01` Opção A).
- **Gatilhos Automáticos:** Executado dentro da mesma `UnitOfWork` em:
  - `ReserveService`: `createReserve`, `updateReserve`, `contribute`, `redeemToFree`, `utilizeForExpense`, `reverseMovement`, `completeReserve`, `cancelReserve`;
  - `LedgerService`: `createEntry` (com `immediateSettlement`), `settleEntry`, `reverseEntry`, `createTransfer`, `reverseTransfer`, `confirmReconciliation`, `updateAccount` (alteração de `isLiquid`).

---

## 4. Modelo de Dados Relacional (PostgreSQL 18 + Drizzle ORM + RLS)

### 4.1. Diagrama Entidade-Relacionamento da Etapa 4

```mermaid
erDiagram
    financial_contexts ||--o{ financial_reserves : "agrupa reservas"
    financial_accounts ||--o{ financial_reserves : "vinculo opcional"
    currencies ||--o{ financial_reserves : "moeda"

    financial_reserves ||--o{ reserve_movements : "razao append-only"
    financial_reserves ||--o{ reserve_schedules : "cronograma aportes"
    reserve_schedules ||--o{ reserve_movements : "confirmacao 1 clique"

    transfers ||--o{ reserve_movements : "aporte ou resgate c/ transferencia"
    financial_entries ||--o{ reserve_movements : "utilizacao em despesa"
    ledger_movements ||--o{ reserve_movements : "baixa bancaria vinculada"

    financial_reserves ||--o{ annual_budget_items : "vinculo orcamentario"
```

### 4.2. Especificação das Tabelas (`apps/api/drizzle/0003_reserves_stage4.sql`)

| Tabela | Colunas e Tipos PostgreSQL / Drizzle | Constraints, Chaves Compostas, Índices e Proteções |
| :--- | :--- | :--- |
| **`financial_reserves`** | `id UUID PK`, `organization_id UUID NOT NULL`, `context_id UUID NOT NULL`, `linked_account_id UUID`, `name TEXT NOT NULL`, `description TEXT`, `currency_code CHAR(3) NOT NULL FK->currencies`, `target_amount_minor BIGINT`, `target_date DATE`, `planned_monthly_contribution_minor BIGINT`, `status TEXT NOT NULL DEFAULT 'ACTIVE'`, `completed_at TIMESTAMPTZ`, `cancelled_at TIMESTAMPTZ`, `cancellation_reason TEXT`, `created_by_user_id UUID NOT NULL FK->users`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ` | `UNIQUE (id, organization_id, context_id)`; `UNIQUE (id, organization_id)`; FK composta `(context_id, organization_id) -> financial_contexts`; FK composta `(linked_account_id, organization_id, context_id) -> financial_accounts`; `CHECK (target_amount_minor IS NULL OR target_amount_minor > 0)`; `CHECK (planned_monthly_contribution_minor IS NULL OR planned_monthly_contribution_minor >= 0)`; `CHECK (status IN ('ACTIVE','COMPLETED','CANCELLED'))`; `UNIQUE INDEX reserves_active_name_uq ON (organization_id, context_id, lower(name)) WHERE status = 'ACTIVE'`; `INDEX reserves_ctx_status_idx ON (organization_id, context_id, status)`; `INDEX reserves_linked_acc_idx ON (organization_id, linked_account_id) WHERE linked_account_id IS NOT NULL AND status = 'ACTIVE'` |
| **`reserve_schedules`** | `id UUID PK`, `organization_id UUID NOT NULL`, `context_id UUID NOT NULL`, `reserve_id UUID NOT NULL`, `planned_amount_minor BIGINT NOT NULL`, `currency_code CHAR(3) NOT NULL FK->currencies`, `frequency TEXT NOT NULL`, `custom_interval_unit TEXT`, `custom_interval_value INT`, `nominal_day SMALLINT NOT NULL`, `semi_monthly_second_day SMALLINT`, `short_month_policy TEXT NOT NULL DEFAULT 'LAST_CALENDAR_DAY'`, `weekend_policy TEXT NOT NULL DEFAULT 'KEEP'`, `start_date DATE NOT NULL`, `end_date DATE`, `suggested_source_account_id UUID`, `default_contribution_mode TEXT NOT NULL DEFAULT 'VIRTUAL'`, `status TEXT NOT NULL DEFAULT 'ACTIVE'`, `skipped_occurrence_keys JSONB NOT NULL DEFAULT '[]'::jsonb`, `created_by_user_id UUID NOT NULL FK->users`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ` | `UNIQUE (id, organization_id, context_id)`; `UNIQUE (id, organization_id)`; FK composta `(reserve_id, organization_id, context_id) -> financial_reserves ON DELETE CASCADE`; FK composta `(suggested_source_account_id, organization_id, context_id) -> financial_accounts`; `CHECK (planned_amount_minor > 0)`; `CHECK (frequency IN ('WEEKLY','BIWEEKLY_14D','SEMI_MONTHLY','MONTHLY','BIMONTHLY','QUARTERLY','SEMIANNUAL','ANNUAL','CUSTOM'))`; `CHECK (nominal_day BETWEEN 1 AND 31)`; `CHECK (default_contribution_mode IN ('VIRTUAL','TRANSFER'))`; `CHECK (status IN ('ACTIVE','PAUSED','ENDED'))`; `CHECK (end_date IS NULL OR end_date >= start_date)`; `INDEX rsched_ctx_status_idx ON (organization_id, context_id, status)` |
| **`reserve_movements`** *(Append-Only)* | `id UUID PK`, `organization_id UUID NOT NULL`, `context_id UUID NOT NULL`, `reserve_id UUID NOT NULL`, `movement_type TEXT NOT NULL`, `direction TEXT NOT NULL`, `amount_minor BIGINT NOT NULL`, `currency_code CHAR(3) NOT NULL FK->currencies`, `movement_date DATE NOT NULL`, `notes TEXT`, `linked_transfer_id UUID`, `linked_entry_id UUID`, `linked_ledger_movement_id UUID`, `reserve_schedule_id UUID`, `schedule_occurrence_key TEXT`, `applied_exchange_rate NUMERIC(18,8) NOT NULL DEFAULT 1`, `reverses_movement_id UUID`, `reversed_by_movement_id UUID`, `created_by_user_id UUID NOT NULL FK->users`, `created_at TIMESTAMPTZ NOT NULL DEFAULT now()` | `UNIQUE (id, organization_id)`; FK composta `(reserve_id, organization_id, context_id) -> financial_reserves`; FKs compostas para `transfers`, `financial_entries`, `ledger_movements` e `reserve_schedules`; `CHECK (amount_minor > 0 AND applied_exchange_rate > 0)`; `CHECK (direction IN ('IN','OUT'))`; `CHECK (movement_type IN ('CONTRIBUTION','RETURN_TO_FREE','EXPENSE_UTILIZATION','REVERSAL'))`; `CHECK ((movement_type = 'CONTRIBUTION' AND direction = 'IN') OR (movement_type IN ('RETURN_TO_FREE','EXPENSE_UTILIZATION') AND direction = 'OUT') OR (movement_type = 'REVERSAL'))`; `UNIQUE INDEX rmov_sched_idemp_uq ON (reserve_schedule_id, schedule_occurrence_key) WHERE reserve_schedule_id IS NOT NULL AND schedule_occurrence_key IS NOT NULL AND reversed_by_movement_id IS NULL`; `INDEX rmov_res_date_idx ON (organization_id, context_id, reserve_id, movement_date DESC, created_at DESC)` |

#### Extensão em `annual_budget_items` (Etapa 3 ➔ Etapa 4)
```sql
ALTER TABLE annual_budget_items
  ADD COLUMN IF NOT EXISTS reserve_id UUID;

ALTER TABLE annual_budget_items
  ADD CONSTRAINT budget_items_reserve_fk
    FOREIGN KEY (reserve_id, organization_id, context_id)
    REFERENCES financial_reserves(id, organization_id, context_id);
```

### 4.3. Trigger Append-Only, RLS Fail-Closed e Permissões `finance_app`

1. **Imutabilidade de `reserve_movements` (`ADR-012`):**
   ```sql
   CREATE OR REPLACE FUNCTION prevent_reserve_movement_mutation() RETURNS trigger AS $$
   BEGIN
     IF TG_OP = 'DELETE' THEN
       RAISE EXCEPTION 'reserve_movements is append-only and cannot be deleted' USING ERRCODE = '42501';
     END IF;
     IF OLD.reversed_by_movement_id IS NULL
        AND NEW.reversed_by_movement_id IS NOT NULL
        AND NEW.id IS NOT DISTINCT FROM OLD.id
        AND NEW.organization_id IS NOT DISTINCT FROM OLD.organization_id
        AND NEW.context_id IS NOT DISTINCT FROM OLD.context_id
        AND NEW.reserve_id IS NOT DISTINCT FROM OLD.reserve_id
        AND NEW.movement_type IS NOT DISTINCT FROM OLD.movement_type
        AND NEW.direction IS NOT DISTINCT FROM OLD.direction
        AND NEW.amount_minor IS NOT DISTINCT FROM OLD.amount_minor
        AND NEW.currency_code IS NOT DISTINCT FROM OLD.currency_code
        AND NEW.movement_date IS NOT DISTINCT FROM OLD.movement_date
        AND NEW.linked_transfer_id IS NOT DISTINCT FROM OLD.linked_transfer_id
        AND NEW.linked_entry_id IS NOT DISTINCT FROM OLD.linked_entry_id
        AND NEW.linked_ledger_movement_id IS NOT DISTINCT FROM OLD.linked_ledger_movement_id
        AND NEW.reserve_schedule_id IS NOT DISTINCT FROM OLD.reserve_schedule_id
        AND NEW.schedule_occurrence_key IS NOT DISTINCT FROM OLD.schedule_occurrence_key
        AND NEW.applied_exchange_rate IS NOT DISTINCT FROM OLD.applied_exchange_rate
        AND NEW.reverses_movement_id IS NOT DISTINCT FROM OLD.reverses_movement_id
        AND NEW.created_by_user_id IS NOT DISTINCT FROM OLD.created_by_user_id
        AND NEW.created_at IS NOT DISTINCT FROM OLD.created_at
     THEN
       RETURN NEW;
     END IF;
     RAISE EXCEPTION 'reserve_movements financial columns are immutable' USING ERRCODE = '42501';
   END;
   $$ LANGUAGE plpgsql;

   CREATE TRIGGER trg_reserve_movements_immutable
     BEFORE UPDATE OR DELETE ON reserve_movements
     FOR EACH ROW EXECUTE FUNCTION prevent_reserve_movement_mutation();
   ```
2. **RLS Fail-Closed em todas as 3 tabelas (`ADR-002`):**
   - `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY` em `financial_reserves`, `reserve_movements`, `reserve_schedules` com `USING (organization_id = app_current_org_id())` e `WITH CHECK (organization_id = app_current_org_id())`.
   - `GRANT SELECT, INSERT, UPDATE, DELETE ON financial_reserves, reserve_schedules TO finance_app;`
   - `GRANT SELECT, INSERT, UPDATE ON reserve_movements TO finance_app;` (`REVOKE DELETE ON reserve_movements FROM finance_app;`).

---

## 5. Fluxos Transacionais Atômicos (`UnitOfWork` + RLS)

### 5.1. Utilização Direta de Reserva para Quitação de Despesa Real (`EXPENSE_UTILIZATION` — `RF-038.3`, `PD-05`)

```mermaid
sequenceDiagram
    actor User as Gestor Financeiro
    participant Api as ReservesRoutes (Hono)
    participant ResSvc as ReserveService
    participant LedSvc as LedgerService
    participant Det as UncoveredReserveDetector
    participant Pg as PostgreSQL 18 (RLS)

    User->>Api: POST /reserves/:reserveId/utilize-for-expense (Idempotency-Key)
    Api->>ResSvc: utilizeForExpense(orgId, userId, reserveId, input)
    ResSvc->>Pg: BEGIN + SET LOCAL app.current_organization_id + user_id
    ResSvc->>Pg: Authz(reserve:manage + entry:settle [+ entry:create se nova])
    ResSvc->>Pg: SELECT financial_reserves FOR UPDATE
    ResSvc->>Pg: Deriva saldo atual e valida saldo >= reserveAmountMinor
    alt existingEntryId informado
        ResSvc->>Pg: SELECT financial_entries FOR UPDATE (valida mesmo contexto e EXPENSE)
    else newExpense informada
        ResSvc->>LedSvc: createPendingEntryInTx (valida ClosedCycleGuard)
    end
    ResSvc->>LedSvc: applySettlementInTx (debita conta bancaria e atualiza settled_amount_minor sem alterar planned_amount_minor)
    LedSvc-->>ResSvc: ledgerMovementId + updatedEntry
    ResSvc->>Pg: INSERT reserve_movements (EXPENSE_UTILIZATION, OUT, linked_entry_id, linked_ledger_movement_id)
    ResSvc->>Det: evaluateInTx(tx, contextId)
    ResSvc->>Pg: INSERT audit_logs (RESERVE_EXPENSE_UTILIZATION + ENTRY_SETTLED)
    ResSvc->>Pg: COMMIT
    ResSvc-->>User: 200 { reserve, movement, entry, ledgerMovement, meta.warnings }
```

### 5.2. Aporte com Transferência Simultânea (`CONTRIBUTION` + `TRANSFER` — `RF-037.2`)

1. Valida permissões `reserve:manage` e `transfer:create` no contexto da reserva.
2. Lock `financial_reserves FOR UPDATE` verificando `status === 'ACTIVE'`.
3. Valida contas origem e destino (`ACTIVE`, mesmo contexto, `sourceAccountId !== targetAccountId`; se `reserve.linkedAccountId` existir, exige `targetAccountId === reserve.linkedAccountId`).
4. Executa `LedgerService.createTransferInTx(tx, ...)` (criando `transfers` + `TRANSFER_OUT` + `TRANSFER_IN`, aplicando cotação vigente ou taxa customizada se moedas divergirem).
5. Calcula valor creditado na moeda da reserva (`targetMoney` direto se mesma moeda — sempre verdadeiro para reservas vinculadas por `PD-03`; ou convertido via `appliedRate` se reserva global em moeda distinta).
6. Insere `reserve_movements` (`CONTRIBUTION`, `IN`, `linked_transfer_id = transfer.id`, opcional `reserve_schedule_id` + `schedule_occurrence_key`).
7. Avalia `UncoveredReserveDetector` (`meta.warnings`), grava auditoria e executa `COMMIT`.

---

## 6. Contratos de API HTTP/JSON (`packages/contracts/src/reserves.ts`)

Todos os payloads trafegam valores monetários como `amountMinor: integer` (`SafeInt`, zero ponto flutuante) + `currencyCode: string`, datas civis `"YYYY-MM-DD"`, e respostas no envelope padrão `{ data, meta: { requestId, warnings } }`.

### 6.1. Novos `ErrorCode` e `FinancialWarningCode`
- **`packages/contracts/src/common/errors.ts`:**
  - `RESERVE_INSUFFICIENT_BALANCE` (`422`)
  - `RESERVE_NON_ZERO_BALANCE` (`422`)
  - `RESERVE_IMMUTABLE_STATE` (`422`)
  - `RESERVE_ACCOUNT_CURRENCY_MISMATCH` (`422`)
  - `RESERVE_CONTEXT_MISMATCH` (`422`)
  - `ACCOUNT_HAS_ACTIVE_RESERVES` (`422`)
- **`packages/contracts/src/common/envelope.ts`:**
  - `RESERVE_REVERSAL_LINKED_ENTRY` (alerta informativo ao estornar utilização sem estornar a liquidação da despesa).

### 6.2. Inventário Completo de Endpoints (`/api/v1`)

#### Resumo dos 4 Saldos e Cobertura
| Método e Rota | Permissão | Query / Request | Resposta `2xx` |
| :--- | :--- | :--- | :--- |
| `GET /contexts/:contextId/balances-summary` | `account:read` ou `reserve:read` | `?targetCurrency=&asOfDate=` | `200`: `ContextFourBalancesSummaryDto` (`bankBalanceMinor`, `liquidBankBalanceMinor`, `illiquidBankBalanceMinor`, `reservedBalanceMinor`, `committedBalanceMinor`, `freeBalanceMinor`, `currencyBreakdowns`, `accountsCoverage`, `reservesSummary`, `activeWarnings`). |
| `GET /contexts/consolidated/balances-summary` | `context:read` | `?contextIds=&targetCurrency=&asOfDate=` | `200`: Visão consolidada dos 4 saldos e alertas ativos em múltiplos contextos autorizados (`RF-039`). |

#### Reservas e Ciclo de Vida
| Método e Rota | Permissão | Payload Request (Resumo) | Resposta `2xx` e Regras |
| :--- | :--- | :--- | :--- |
| `GET /contexts/:contextId/reserves` | `reserve:read` | `?status=ACTIVE\|COMPLETED\|CANCELLED&linkedAccountId=` | `200`: Lista de `ReserveDto` com `accumulatedBalanceMinor`, `suggestedMonthlyContributionMinor`, `progressPercentBps` e `activeSchedule`. |
| `POST /contexts/:contextId/reserves` | `reserve:manage` | `{ name, description?, linkedAccountId?, currencyCode?, targetAmountMinor?, targetDate?, plannedMonthlyContributionMinor?, initialContribution?: { mode, amountMinor, movementDate, sourceAccountId?, notes? } }` | `201`: Cria reserva (herdando moeda da conta se vinculada — `PD-03`), registra eventual aporte inicial atomicamente e avalia detector (`meta.warnings`). |
| `GET /reserves/:reserveId` | `reserve:read` | — | `200`: Detalhe da reserva + saldo derivado + cronograma ativo. Retorna `404` uniforme + evento de segurança se de outro tenant (Cenário 10). |
| `PATCH /reserves/:reserveId` | `reserve:manage` | `{ name?, description?, linkedAccountId?, targetAmountMinor?, targetDate?, plannedMonthlyContributionMinor? }` | `200`: Atualiza metadados e vínculo (validando moeda da nova conta `PD-03`), reavalia detector (`meta.warnings`) e grava auditoria. |
| `POST /reserves/:reserveId/complete` | `reserve:manage` | `{ remainingBalanceAction?: 'REQUIRE_ZERO'\|'RETURN_TO_FREE', movementDate?, transferBackToAccountId?, notes? }` | `200`: Conclui reserva (`COMPLETED`), devolvendo eventual saldo restante ao Saldo Livre atomicamente se autorizado (`RF-036.3`). |
| `POST /reserves/:reserveId/cancel` | `reserve:manage` | `{ remainingBalanceAction?: 'REQUIRE_ZERO'\|'RETURN_TO_FREE', movementDate?, transferBackToAccountId?, reason }` | `200`: Cancela reserva (`CANCELLED`) garantindo saldo final zero (`RF-036.3`, Cenário 09). |

#### Aportes, Resgates, Utilizações e Estornos
| Método e Rota | Permissão | Payload Request (Resumo) | Resposta `2xx` e Regras |
| :--- | :--- | :--- | :--- |
| `GET /reserves/:reserveId/movements` | `reserve:read` | `?from=&to=&movementType=&page=&pageSize=` | `200`: Extrato paginado append-only de `ReserveMovementDto` com descrição da despesa/transferência vinculada. |
| `POST /reserves/:reserveId/contribute` | `reserve:manage` (+ `transfer:create` se `TRANSFER`) | `{ mode: 'VIRTUAL'\|'TRANSFER', amountMinor, movementDate, sourceAccountId?, targetAccountId?, exchangeRate?, isCustomRate?, notes?, scheduleId?, scheduleOccurrenceKey? }` *(suporta `Idempotency-Key`)* | `201`: Registra aporte sem gerar despesa no DRE (`RF-037`) e retorna `meta.warnings` se descoberta. |
| `POST /reserves/:reserveId/redeem-to-free` | `reserve:manage` (+ `transfer:create` se transferência opcional) | `{ amountMinor, movementDate, notes?, optionalTransfer?: { sourceAccountId, targetAccountId, exchangeRate?, isCustomRate? } }` *(suporta `Idempotency-Key`)* | `201`: Deduz reserva e libera Saldo Livre sem gerar receita (`RF-038.2`), rejeitando `422 RESERVE_INSUFFICIENT_BALANCE` se exceder saldo. |
| `POST /reserves/:reserveId/utilize-for-expense` | `reserve:manage` + `entry:settle` (+ `entry:create` se nova) | `{ reserveAmountMinor, totalSettlementAmountMinor?, paymentAccountId, settlementDate, mode: 'PARTIAL'\|'FINAL', exchangeRateOverride?, notes?, existingEntryId?, newExpense?: { description, categoryId, subcategoryId?, competenceDate, dueDate, notes? } }` *(suporta `Idempotency-Key`)* | `200`: Liquida despesa uma única vez no DRE e abate reserva atomicamente (`RF-038.3`, Cenário 04), retornando `{ reserve, movement, entry, ledgerMovement }` + `meta.warnings`. |
| `POST /reserves/movements/:movementId/reverse` | `reserve:manage` (+ `entry:reverse`/`transfer:reverse` se flags opcionais ativas) | `{ reason, alsoReverseLinkedEntry?: false, alsoReverseTransfer?: false }` | `200`: Insere `REVERSAL` append-only impedindo saldo negativo (`RF-038.4`). |

#### Cronogramas Programados e Planejamento (`PD-04`)
| Método e Rota | Permissão | Payload Request / Query | Resposta `2xx` e Regras |
| :--- | :--- | :--- | :--- |
| `PUT /reserves/:reserveId/schedule` | `reserve:manage` | `{ plannedAmountMinor, frequency, customIntervalUnit?, customIntervalValue?, nominalDay, semiMonthlySecondDay?, shortMonthPolicy, weekendPolicy, startDate, endDate?, suggestedSourceAccountId?, defaultContributionMode }` | `200`: Cria/atualiza cronograma recorrente de aportes (`reserve_schedules`), sem impactar `Saldo Comprometido` (`PD-02`). |
| `POST /reserves/:reserveId/schedule/status` | `reserve:manage` | `{ status: 'ACTIVE'\|'PAUSED'\|'ENDED' }` | `200`: Pausa, reativa ou encerra o cronograma recorrente. |
| `GET /contexts/:contextId/reserves/scheduled-contributions` | `reserve:read` | `?yearMonth=YYYY-MM` | `200`: Lista aportes programados do mês para confirmação em 1 clique (`PD-04`). |
| `POST /reserves/:reserveId/schedule/confirm-occurrence` | `reserve:manage` | `{ occurrenceKey, movementDate, mode?, amountMinor?, sourceAccountId?, targetAccountId?, notes? }` | `201`: Confirma aporte em 1 clique com idempotência `(reserve_schedule_id, schedule_occurrence_key)`. |
| `POST /reserves/:reserveId/schedule/skip-occurrence` | `reserve:manage` | `{ occurrenceKey }` | `200`: Registra omissão pontual no mês sem gerar aporte. |
| `GET /reserves/:reserveId/schedule/planned-vs-actual` | `reserve:read` | `?year=2026` | `200`: Comparativo mensal `Planejado vs. Realizado` de aportes da reserva (`RF-041.1`). |

---

## 7. Linguagem Humana, Desempenho e Critérios de Verificação

1. **Linguagem 100% Humana (`RF-070` / [humanizeError.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/errors/humanizeError.ts)):**
   - Todos os novos códigos (`RESERVE_INSUFFICIENT_BALANCE`, `RESERVE_NON_ZERO_BALANCE`, `RESERVE_ACCOUNT_CURRENCY_MISMATCH`, `ACCOUNT_HAS_ACTIVE_RESERVES`, etc.), tipos de movimentação (`CONTRIBUTION` ➔ `"Aporte na reserva"`, `RETURN_TO_FREE` ➔ `"Devolução ao saldo livre"`, `EXPENSE_UTILIZATION` ➔ `"Utilização em despesa"`, `REVERSAL` ➔ `"Estorno de movimentação"`), fórmulas dos 4 saldos e alertas de cobertura utilizam exclusivamente português claro sem expor UUIDs ou enums crus.
2. **Desempenho (`RNF-031` < 300 ms):**
   - `BalanceSummaryService` executa no máximo 3 agregações indexadas em SQL dentro da mesma transação RLS (`financial_accounts` + `ledger_movements`, `financial_reserves` + `reserve_movements`, `financial_entries` pendentes na janela), computando todos os 4 saldos e o detector de 2 níveis em poucos milissegundos.
3. **Plano de Implementação e Gates (Etapa 4):**
   - **Fase 4A — Contratos, Migração RLS e Domínio Puro:** `packages/contracts/src/reserves.ts`, `0003_reserves_stage4.sql` + `schema.ts`, `reserve-calculator.ts`, `four-balances-calculator.ts`, `uncovered-detector.ts` e testes unitários puros.
   - **Fase 4B — Serviços Transacionais e Integrações:** `ReserveService`, `BalanceSummaryService`, hooks em `LedgerService` (`UncoveredReserveEvaluatorPort` + `applySettlementInTx`), `AnnualCycleService` (`RF-042`) e `SimulationService` (`RF-041.3`) + suíte de integração PostgreSQL cobrindo **todos os 10 Cenários Gherkin** de [TASK-003-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-003-requirements.md) (incluindo corrida concorrente, IDOR e permissões do `Operador`).
   - **Fase 4C — Proposta Visual (`DESIGN_PROPOSAL`) e Interface React:** Submissão de `docs/ui/TASK-003-design.md` ao PO antes da codificação de `apps/web/src/features/reserves/` e atualização de `OverviewPage.tsx`.

---

## 8. Pontos de Atenção para Aprovação do Product Owner

1. **Bloqueio de Arquivamento de Conta com Reservas Ativas Vinculadas:** Para preservar a integridade do Nível 1 (`RF-040.1`), uma conta financeira não poderá ser arquivada enquanto houver reservas `ACTIVE` vinculadas diretamente a ela (`422 ACCOUNT_HAS_ACTIVE_RESERVES`), orientando o usuário a desvincular, transferir ou concluir tais reservas antes do arquivamento.
2. **Pagamento Misto em `EXPENSE_UTILIZATION`:** Ao quitar uma despesa real utilizando uma reserva, o usuário pode liquidar com valor bancário total igual ou superior ao resgatado da reserva (ex.: pagar R$ 1.200,00 usando R$ 900,00 da reserva + R$ 300,00 do saldo livre) em uma única operação atômica sem dupla contagem.
3. **Travessia entre Ciclos Anuais (`RF-042`):** Reservas `ACTIVE` atravessam automaticamente com saldo acumulado e histórico intactos e cálculo de aporte mensal sugerido (`ceilDiv`) exibido na revisão anual; reservas `COMPLETED` e `CANCELLED` jamais são reativadas.

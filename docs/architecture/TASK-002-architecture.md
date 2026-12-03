# TASK-002 — Arquitetura Técnica da Etapa 3 (Recorrências, Ciclos Anuais, Compromissos Limitados e Simulações What-If)

- **ID da Demanda:** TASK-002
- **Etapa do Roadmap:** Etapa 3 — Planejamento Financeiro
- **Status:** Proposta Arquitetural para Aprovação do PO
- **Data:** 2026-11-27
- **Responsável:** Solution Architect
- **Referências:**
  - Requisitos Aprovados: [TASK-002-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-002-requirements.md)
  - ADRs da Etapa 3: [TASK-002-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-002-adr.md)
  - Arquitetura Base (Marco 1): [TASK-001-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-001-architecture.md)
  - ADRs Marco 1: [TASK-001-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-001-adr.md)
  - Controle da Demanda: [TASK-002.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-002.md)

---

## 1. Visão Geral de Integração com o Marco 1

A Etapa 3 estende a plataforma sem quebrar os contratos e invariantes construídos no Marco 1, acoplando-se aos pontos de extensão já preparados na fundação:

1. **Banco de Dados e RLS (`apps/api/drizzle/0002_planning_stage3.sql`):**
   - A tabela `financial_entries` em [schema.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/infrastructure/schema.ts) já possui as colunas `recurrence_rule_id`, `recurrence_occurrence_key`, `is_recurrence_override`, `commitment_id`, `commitment_installment_no` e `annual_cycle_id`, bem como o índice parcial `entries_rec_idemp_uq`;
   - A Etapa 3 cria `recurrence_rules`, `annual_cycles`, `annual_budget_items`, `annual_budget_item_months`, `financial_commitments`, `what_if_simulations` e `what_if_adjustments`, adiciona `commitment_schedule_version` e chaves estrangeiras compostas em `financial_entries`, aplicando `FORCE ROW LEVEL SECURITY` e políticas fail-closed idênticas à migração [0001_initial_foundation.sql](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0001_initial_foundation.sql).
2. **Permissões Granulares (`packages/contracts/src/permissions.ts`):**
   - Os códigos `recurrence:read`, `recurrence:manage`, `cycle:read`, `cycle:manage`, `cycle:close` e `cycle:override_closed` já existem em [permissions.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/permissions.ts) e nos templates `OWNER`, `MANAGER`, `OPERATOR` e `VIEWER`, sendo consumidos diretamente via [AuthorizationService](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/shared/application/authorization.ts).
3. **Domínio Monetário e Calendário Civil (`packages/money`):**
   - Reaproveita [CivilDate](file:///home/capgestec/projetos/Controle_Financeiro/packages/money/src/civil-date.ts), [Money](file:///home/capgestec/projetos/Controle_Financeiro/packages/money/src/money.ts), [InstallmentSplitter](file:///home/capgestec/projetos/Controle_Financeiro/packages/money/src/installment-splitter.ts) e `divideBigIntRoundHalfUp` com zero ponto flutuante binário (`RNF-020`, `RNF-021`).
4. **Governança Transversal com `LedgerService`:**
   - Introduz o componente `ClosedCycleGuard` para proteger competências de ciclos `CLOSED` contra mutações ordinárias (preservando a baixa normal de pendências na virada de ano conforme `PD-05`);
   - Integra a avaliação automática do detector de desvios recorrentes (`RF-026`, `PD-06`) após liquidações vinculadas a recorrências.

```mermaid
flowchart LR
    Web["Frontend React (apps/web/src/features/planning)"] -->|HTTP JSON| ApiV1["Hono Router /api/v1 (apps/api)"]

    subgraph ApiModules["Modulos Backend (apps/api/src/modules)"]
        Planning["planning (Recorrencias, Ciclos, Compromissos, Simulacoes)"]
        Ledger["ledger (Contas, Lancamentos, Extrato)"]
        Currency["currency (Taxas FX)"]
        Audit["audit (Trilha Append-Only)"]
    end

    ApiV1 --> Planning
    ApiV1 --> Ledger
    Planning -->|"Materializa e atualiza ocorrencias/parcelas"| LedgerSchema[("financial_entries")]
    Ledger -->|"ClosedCycleGuard + Detector Desvios"| Planning
    Planning --> Currency
    Planning --> Audit
    Planning -->|"UnitOfWork + SET LOCAL RLS"| Pg[("PostgreSQL 18")]
```

---

## 2. Estrutura de Módulos e Camadas DDD

### 2.1. Organização de Arquivos na Etapa 3

```text
packages/
├── money/src/
│   ├── recurrence-calendar.ts        # Resolução pura de datas civis sem Date Drift (PD-01, PD-02)
│   └── index.ts                      # Reexporta helpers de calendário recorrente
└── contracts/src/
    ├── common/errors.ts              # Novos ErrorCodes (CLOSED_CYCLE_*, ANNUAL_CYCLE_*, etc.)
    ├── common/envelope.ts            # Novo FinancialWarningCode: RECURRENCE_DEVIATION_DETECTED
    ├── planning.ts                   # Todos DTOs, Zod schemas e enums da Etapa 3
    └── index.ts                      # Reexporta planning.ts

apps/api/
├── drizzle/
│   └── 0002_planning_stage3.sql      # Tabelas, FKs compostas, índices, RLS e grants finance_app
└── src/
    ├── shared/db/schema.ts           # Exporta schema de planning
    ├── main.ts                       # Scheduler diário idempotente (promote-window para cada contexto)
    ├── app.ts                        # Instancia PlanningService, ClosedCycleGuard e monta planning.routes.ts
    └── modules/planning/
        ├── domain/
        │   ├── recurrence-calculator.ts      # Geração de slots/chaves de ocorrência e janela operacional (PD-03)
        │   ├── deviation-detector.ts         # Análise de 3 liquidações consecutivas >= 10% (PD-06)
        │   ├── cycle-suggestion-engine.ts    # Motor de sugestões explicáveis por natureza em PT-BR (RF-030)
        │   ├── projection-engine.ts          # Consolidação de fluxo projetado + sobreposição What-If (RF-034, RF-035)
        │   └── commitment-calculator.ts      # Cronograma plurianual, quitação antecipada e renegociação (RF-032, RF-033)
        ├── application/
        │   ├── closed-cycle-guard.ts         # Validação transversal de ciclo fechado + override auditável (RF-028, PD-05)
        │   ├── planning-service.ts           # Casos de uso orquestrados via UnitOfWork + AuthorizationService + AuditService
        │   └── operational-window-job.ts     # Rotina diária idempotente de promoção PLANNED -> PENDING
        ├── infrastructure/
        │   ├── schema.ts                     # Tabelas Drizzle da Etapa 3
        │   └── planning-repository.ts        # Queries e mutações tipadas recebendo TenantTransaction
        └── interface/http/
            └── planning.routes.ts            # Rotas Hono validadas com Zod

apps/web/src/
├── shared/
│   ├── api/services.ts               # Clientes tipados do módulo planning
│   ├── errors/humanizeError.ts       # Mensagens humanas PT-BR para ErrorCodes e Audit actions da Etapa 3
│   └── layout/AppShell.tsx           # Ativa navegação de Planejamento (Recorrências, Compromissos, Ciclos, Simulações)
└── features/planning/                # Páginas e componentes (design visual definido na fase DESIGN_PROPOSAL)
```

### 2.2. Regra de Dependência e Integração `LedgerService` ⇄ `Planning`
- A pasta `modules/planning/domain/` contém **apenas funções e classes puras** (recebem valores e entidades em memória, zero dependência de Drizzle ou HTTP).
- `ClosedCycleGuard` atua como serviço de aplicação compartilhado (injetado em `LedgerService` e `PlanningService`) recebendo `TenantTransaction`:
  - Consulta se `competenceDate` pertence a algum `annual_cycles` com `status = 'CLOSED'` naquele `(organizationId, contextId)`.
  - **Exceção explícita `PD-05`:** `LedgerService.settleEntry` (baixa de obrigação `PENDING`/`PARTIALLY_SETTLED` em caixa sem alterar competência, categoria ou valor planejado) **não** é bloqueada por ciclo fechado e não requer `cycle:override_closed`.
  - Mutações estruturais (`createEntry`, `updateEntry`, `cancelEntry`, `reverseEntry` e `reconcileAccount` modo `OPERATIONAL`) em competência de ciclo `CLOSED` exigem `cycle:override_closed` + justificativa (`closedCycleOverrideReason`) e marcam `annual_cycles.has_post_close_adjustments = true` + auditoria `CLOSED_CYCLE_INTERVENTION`.

---

## 3. Modelagem de Domínio e Regras Algorítmicas

### 3.1. Entidades e Relacionamentos da Etapa 3

```mermaid
classDiagram
    class RecurrenceRule {
        +UUID id
        +UUID contextId
        +EntryKind entryKind
        +AccountNature accountNature
        +Money defaultAmount
        +Frequency frequency
        +ShortMonthPolicy shortMonthPolicy
        +WeekendPolicy weekendPolicy
        +CivilDate startDate
        +CivilDate endDate
        +RecurrenceStatus status
    }
    class FinancialCommitment {
        +UUID id
        +UUID contextId
        +CommitmentType commitmentType
        +CommitmentDirection direction
        +Money totalAmount
        +Int installmentsCount
        +Int scheduleVersion
        +CommitmentStatus status
    }
    class AnnualCycle {
        +UUID id
        +UUID contextId
        +Int year
        +CivilDate startDate
        +CivilDate endDate
        +CycleStatus status
        +JSONB closureSnapshot
        +Boolean hasPostCloseAdjustments
    }
    class AnnualBudgetItem {
        +UUID id
        +UUID annualCycleId
        +BudgetItemKind itemKind
        +AccountNature accountNature
        +String suggestionExplanation
        +ReviewStatus reviewStatus
    }
    class AnnualBudgetItemMonth {
        +UUID budgetItemId
        +Int monthNumber
        +Money suggestedAmount
        +Money confirmedAmount
    }
    class WhatIfSimulation {
        +UUID id
        +UUID baseAnnualCycleId
        +String name
        +SimulationStatus status
    }
    class WhatIfAdjustment {
        +UUID id
        +UUID simulationId
        +AdjustmentType adjustmentType
        +String startYearMonth
        +String endYearMonth
        +BigInt amountMinor
        +Int deltaPercentBps
    }
    class FinancialEntry {
        +UUID id
        +UUID recurrenceRuleId
        +String recurrenceOccurrenceKey
        +Boolean isRecurrenceOverride
        +UUID commitmentId
        +Int commitmentScheduleVersion
        +Int commitmentInstallmentNo
        +UUID annualCycleId
        +EntryStatus status
    }

    RecurrenceRule "1" --> "0..*" FinancialEntry : materializa
    FinancialCommitment "1" --> "1..*" FinancialEntry : parcela
    AnnualCycle "1" --> "0..*" FinancialEntry : agrupa
    AnnualCycle "1" --> "0..*" AnnualBudgetItem : planeja
    AnnualBudgetItem "1" --> "12" AnnualBudgetItemMonth : detalha meses
    AnnualCycle "1" --> "0..*" WhatIfSimulation : baseia
    WhatIfSimulation "1" --> "0..*" WhatIfAdjustment : compoe
```

### 3.2. Máquina de Estados dos Agregados da Etapa 3

```mermaid
stateDiagram-v2
    state "Regra de Recorrencia (RecurrenceRule)" as RR {
        [*] --> ACTIVE : Cadastro ativo
        ACTIVE --> PAUSED : Pausar geracao futura
        PAUSED --> ACTIVE : Reativar regra
        ACTIVE --> ENDED : Encerramento definitivo
        PAUSED --> ENDED : Encerramento definitivo
    }

    state "Ciclo Anual (AnnualCycle)" as AC {
        [*] --> PLANNING : Rascunho de revisao gerado
        [*] --> ACTIVE : Ciclo inicial criado diretamente
        PLANNING --> ACTIVE : Confirmacao explicita do usuario
        ACTIVE --> CLOSED : Fechamento anual confirmado com snapshot
    }

    state "Compromisso Limitado (FinancialCommitment)" as FC {
        [*] --> FC_ACTIVE : Parcelas 1/N a N/N geradas
        FC_ACTIVE --> FC_SETTLED : Todas parcelas liquidadas ou quitacao antecipada
        FC_ACTIVE --> FC_RENEGOTIATED : Renegociacao gera novo schedule_version
        FC_ACTIVE --> FC_CANCELLED : Cancelamento de saldo aberto
    }
```

### 3.3. Algoritmo 1 — Calendário Civil Sem Deriva (*No Date Drift*) e Janela Operacional (`RF-023`, `PD-01`, `PD-02`, `PD-03`)

#### Cálculo Determinístico de Slots (`packages/money/src/recurrence-calendar.ts`)
1. **Frequências baseadas em dias/semanas (`DAILY`, `WEEKLY`, `BIWEEKLY_14D`, `CUSTOM(DAY|WEEK)`):**
   - `DAILY`: `slotDate = startDate.addDays(k)` ($k = 0, 1, 2, \dots$).
   - `WEEKLY`: primeiro dia $\ge \text{startDate}$ cujo `dayOfWeek() === rule.weekday` (ou `startDate.dayOfWeek()`), depois $+ 7k$ dias.
   - `BIWEEKLY_14D` (`PD-02` — 26x/ano): `startDate.addDays(14 * k)`.
   - `CUSTOM(DAY|WEEK)`: `startDate.addDays(k * N)` ou `startDate.addDays(k * 7 * N)`.
   - `recurrenceOccurrenceKey`: `nominalDate.toString()` (`"YYYY-MM-DD"`).
   - `competenceDate`: `dueDate` (para diária/semanal/14d) ou mês nominal se `weekendPolicy` aplicada.
2. **Frequência `SEMI_MONTHLY` (`PD-02` — 2x/mês em dias fixos, 24x/ano):**
   - Para cada mês civil `(Y, M)` a partir do mês de `startDate`:
     - Gera até 2 slots ordenados: `d1 = resolveMonthlyDay(Y, M, nominalDay, shortMonthPolicy, weekendPolicy)` e `d2 = resolveMonthlyDay(Y, M, semiMonthlySecondDay, shortMonthPolicy, weekendPolicy)` (descartando slots cuja data nominal seja `< startDate` ou `> endDate`).
   - `recurrenceOccurrenceKey`: `"YYYY-MM-1"` e `"YYYY-MM-2"`.
   - `competenceDate`: `"YYYY-MM-01"`.
3. **Frequências mensais/plurianuais (`MONTHLY`, `BIMONTHLY`, `QUARTERLY`, `SEMIANNUAL`, `ANNUAL`, `CUSTOM(MONTH)`):**
   - Passo em meses: $S \in \{1, 2, 3, 6, 12, N\}$.
   - Para índice $k = 0, 1, 2, \dots$:
     - Calcula mês-alvo a partir do mês âncora `(startDate.year, startDate.month)` $+ k \cdot S$ meses (sem jamais usar a data ajustada do mês anterior — **zero date drift**).
     - Se `nominalDay > daysInMonth(targetYear, targetMonth)`:
       - `date = CivilDate.fromParts(targetYear, targetMonth, daysInMonth(targetYear, targetMonth))`.
       - Se `shortMonthPolicy === 'LAST_BUSINESS_DAY'`: enquanto `date.isWeekend()`, retrocede 1 dia (`date = date.addDays(-1)`).
     - Senão: `date = CivilDate.fromParts(targetYear, targetMonth, nominalDay)`.
     - Em seguida aplica `weekendPolicy` (`KEEP` | `PREVIOUS_FRIDAY` | `NEXT_MONDAY`):
       - `PREVIOUS_FRIDAY`: sábado `-1` dia, domingo `-2` dias;
       - `NEXT_MONDAY`: sábado `+2` dias, domingo `+1` dia.
   - `competenceDate`: `"YYYY-MM-01"` do mês nominal `(targetYear, targetMonth)` (`RF-023.4`).
   - `recurrenceOccurrenceKey`: `"YYYY-MM"` (`"2026-02"`).

#### Janela Operacional (`PD-03` — `PLANNED` ➔ `PENDING`)
- Dada `today = CivilDate.today(context.timezone)`:
  - Se `organization.committedHorizonMode === 'END_OF_MONTH'`: `windowEnd = today.endOfMonth()`.
  - Se `organization.committedHorizonMode === 'NEXT_30_DAYS'`: `windowEnd = today.addDays(30)`.
- Na materialização (tanto de `recurrence_rules` quanto de `financial_commitments`), toda nova entrada recebe `status = dueDate.isOnOrBefore(windowEnd) ? 'PENDING' : 'PLANNED'`.
- Um job diário idempotente (`operational-window-job.ts`) e o endpoint sob demanda `POST /contexts/:contextId/planning/promote-window` executam em transação RLS:
  ```sql
  UPDATE financial_entries
  SET status = 'PENDING', updated_at = now()
  WHERE organization_id = $1
    AND context_id = $2
    AND status = 'PLANNED'
    AND origin_type IN ('RECURRENCE', 'COMMITMENT')
    AND due_date <= $3;
  ```

### 3.4. Algoritmo 2 — Edição Granular em 3 Escopos (`RF-025`, `PD-07`)

| Escopo | Alvo na Tabela `recurrence_rules` | Ocorrências Afetadas em `financial_entries` | Tratamento de Exceções Futuras (`is_recurrence_override = true`) | Proteção Histórica |
| :--- | :--- | :--- | :--- | :--- |
| **`ONLY_THIS`** | Inalterada | Apenas a `entryId` selecionada (marca `is_recurrence_override = true`). | N/A | Se `SETTLED`/`CANCELLED`, bloqueia alteração de valor planejado/liquidado (`IMMUTABLE_SETTLED_ENTRY`); se `PARTIALLY_SETTLED`, `plannedAmountMinor >= settledAmountMinor`. |
| **`THIS_AND_FUTURE`** | Atualiza defaults da regra (`defaultAmountMinor`, `description`, `categoryId`, `subcategoryId`, `expectedAccountId`, políticas de data se informadas). | A ocorrência selecionada (exigindo `status IN ('PLANNED','PENDING')`) e ocorrências com `due_date > target.due_date` e `status IN ('PLANNED','PENDING')`. | Por padrão **preserva** (`AND is_recurrence_override = false`) e retorna `skippedManualOverridesCount`; só sobrescreve se `overwriteFutureManualOverrides = true` (`PD-07`). | Ocorrências anteriores ou com `status IN ('SETTLED','PARTIALLY_SETTLED','CANCELLED')` e ciclos `CLOSED` ficam 100% intocados. |
| **`ENTIRE_RULE`** | Atualiza globalmente os atributos da regra. | Todas as ocorrências vinculadas com `status IN ('PLANNED','PENDING')` fora de ciclos `CLOSED`. | Mesmo critério explícito de `overwriteFutureManualOverrides` (`PD-07`). | Ocorrências `SETTLED`, `PARTIALLY_SETTLED`, `CANCELLED` e razão bancário permanecem 100% intocados (`RF-025.3`). |

### 3.5. Algoritmo 3 — Detector de Desvio Recorrente (`RF-026`, `PD-06`)
Executado ao liquidar (`settleEntry`) uma entrada com `recurrence_rule_id IS NOT NULL` e consultado em `GET /contexts/:contextId/recurrences`:
1. Seleciona as 3 últimas ocorrências com `status = 'SETTLED'` da regra ordenadas por `(competence_date DESC, due_date DESC)`.
2. Verifica se todas possuem `due_date > rule.deviation_dismissed_until` (quando existir).
3. Para cada uma das 3 ocorrências $i \in \{1,2,3\}$:
   - Calcula variação relativa absoluta contra `rule.defaultAmountMinor` usando aritmética inteira:
     `abs(settledMinor[i] - ruleDefaultMinor) * 10000n >= ruleDefaultMinor * 1000n` ($\ge 10{,}00\%$).
4. Se as 3 consecutivas atingirem $\ge 10\%$ no mesmo sentido (todas acima ou todas abaixo da regra):
   - Calcula `suggestedAmountMinor = divideBigIntRoundHalfUp(s1 + s2 + s3, 3n)`.
   - Emite `FinancialWarning` (`code: "RECURRENCE_DEVIATION_DETECTED"`) com explicação em PT-BR (`RF-068`) e **sem aplicar nenhuma alteração automática** até confirmação em `POST /recurrences/:ruleId/apply-deviation-suggestion`.

### 3.6. Algoritmo 4 — Fechamento Anual e Motor de Sugestões Explicáveis (`RF-029` a `RF-031`, `PD-04`, `PD-05`, `PD-06`)

Ao acionar `POST /contexts/:contextId/annual-cycles/:year/prepare-closure` para o ciclo `Y`:

1. **Verificação de Pendências (`PD-05`):**
   - Lista entradas de `Y` com `status IN ('PENDING', 'PARTIALLY_SETTLED')` no painel de pendências (`openObligations`), permitindo ao usuário liquidar, cancelar ou manter em aberto (`KEEP_OPEN`) sem bloquear o fechamento.
2. **Apuração por Conta / Regra / Compromisso / Categoria em `Y`:**
   - Calcula na moeda original da regra/conta (`RF-030.8`):
     - `previousCycleProjectedMinor`: soma de `planned_amount_minor` não cancelado em `Y`;
     - `previousCycleRealizedMinor`: soma de `settled_amount_minor` em `Y`;
     - `previousCycleOccurrencesCount`: quantidade de ocorrências liquidadas;
     - `activeMonthsCount`: número de meses $[1..12]$ de vigência da regra em `Y` (`max(1, meses entre max(startDate, Y-01-01) e min(endDate, Y-12-31))` ou meses distintos com ocorrência — `PD-06`).
3. **Geração de Sugestão Mensal (`suggested[1..12]`) e Texto Explicativo Humano (`RF-030`, `RF-068`):**

| Natureza (`account_nature`) | Regra Matemática (`BigInt` / `ROUND_HALF_UP`) | Template de Explicação Humana (PT-BR) |
| :--- | :--- | :--- |
| **`CONTINUOUS_VARIABLE`** | `avg = divideBigIntRoundHalfUp(totalRealizedMinor, BigInt(activeMonthsCount))`; aplica `avg` nos 12 meses ativos da regra em `Y+1`. *(Se 0 realizado em `Y`, cai para `NO_HISTORY`.)* | `"Sugerido {avg}/mês com base na média realizada nos {activeMonthsCount} meses ativos em {Y} (total de {totalRealized}, variação de {delta%} frente ao projetado)."` |
| **`FIXED_CONTRACT`** | Toma o `settled_amount_minor` da última ocorrência `SETTLED` em `Y` (ou `rule.defaultAmountMinor` se alterado via `THIS_AND_FUTURE` posteriormente); replica conforme frequência para `Y+1`. | `"Sugerido {valor}/mês considerando o valor contratual vigente mais recente em {Y} (sem diluição pela média simples de {mediaSimples})."` |
| **`ANNUAL_PERIODIC`** | Identifica os meses $M$ em que houve realização (ou mês nominal cadastrado) em `Y`; aloca o valor cheio **exclusivamente** nos meses $M$ (`0` nos demais). Gera também linha opcional `PLANNED_RESERVE` (`valor / 12`) sem impacto no DRE (`PD-04`). | `"Sugerido {valor} concentrado exclusivamente em {meses}/{Y+1}, preservando a periodicidade observada em {Y} (sem diluir em despesa mensal)."` |
| **`SEASONAL`** | Mapeia $R_m = \text{realizado no mês } m$ para cada $m \in [1..12]$; preenche apenas os meses onde $R_m > 0$ (`0` nos demais). | `"Sugerido exclusivamente para {mesesComOcorrencia}/{Y+1}, acompanhando os meses sazonais registrados em {Y}."` |
| **`NO_HISTORY`** | Quando não houver realizações em `Y`; pré-preenche com `defaultAmountMinor` da regra (ou `0` se categoria avulsa) e `reviewStatus = 'PENDING_REVIEW'`. | `"Sem histórico suficiente em {Y} para sugestão automática; revise e defina manualmente o planejamento para {Y+1}."` |
| **`LIMITED_COMMITMENT`** | Consulta parcelas já materializadas de `financial_commitments` com competência em `Y+1` (`status IN ('PLANNED','PENDING')`). Se 0 parcelas restantes, exibe item informativo `0` em todos os meses. | `"Transportadas exclusivamente as {N} parcelas restantes de {nome} em seus vencimentos originais de {Y+1} (sem cálculo por média)."` ou `"Compromisso encerrado em {Y} — R$ 0,00 projetado para {Y+1}."` |

4. **Efetivação Atômica (`POST /contexts/:contextId/annual-cycles/:year/confirm-close`):**
   - Exige que nenhum item obrigatório permaneça sem definição se aplicável; executa em única `UnitOfWork`:
     1. Gera `closure_snapshot` JSONB de `Y` e congela `annual_cycles(Y).status = 'CLOSED'`;
     2. Ativa `annual_cycles(Y+1).status = 'ACTIVE'`;
     3. Para cada `annual_budget_items` não excluído (`review_status <> 'EXCLUDED'`):
        - Se `RECURRENCE_SUGGESTION`: gera idempotentemente ocorrências em `Y+1` ajustando os meses cujo valor foi editado na revisão (`is_recurrence_override = true` quando diferente da regra);
        - Se `COMMITMENT_CARRYOVER`: apenas vincula `annual_cycle_id = cycleYPlus1.id` às parcelas já existentes em `Y+1` (zero duplicação!);
        - Se `MANUAL_BUDGET` (`INCOME`/`EXPENSE`): cria entradas `PLANNED` nos meses com valor $> 0$;
        - Se `PLANNED_RESERVE` (`PD-04`): mantém exclusivamente em `annual_budget_items` / `annual_budget_item_months`, **jamais** criando `EXPENSE` em `financial_entries`.
     4. Registra `ANNUAL_CYCLE_CLOSED` e `ANNUAL_CYCLE_CREATED` em `audit_logs`.

### 3.7. Algoritmo 5 — Compromissos Limitados, Quitação Antecipada e Renegociação (`RF-032`, `RF-033`)
- **Criação:** `InstallmentSplitter.splitMinor(totalAmountMinor, installmentsCount)` divide exatamente sem dízimas alocando o residual na parcela `1/N` (`Cenário 08`: R$ 10.000,00 / 12 ➔ `1/12` = R$ 833,37; `2/12`..`12/12` = R$ 833,33). Permite que o usuário envie `customInstallments[]` desde que `SUM(customInstallments) === totalAmountMinor` e respeite o limite máximo permitido. Todas as `N` parcelas são inseridas em `financial_entries` (`origin_type = 'COMMITMENT'`, `commitment_schedule_version = 1`, `commitment_installment_no = 1..N`), atravessando ciclos anuais automaticamente.
- **Antecipação de Parcelas (`RF-033.2`):** Permite liquidar uma ou mais parcelas futuras (`amountPaidMinor <= plannedAmountMinor` caso haja desconto), atualizando `competence_date` para a data da liquidação antecipada (quando antecipada de mês futuro para o mês atual) e preservando `planned_amount_minor` intacto (`Planejado vs. Realizado`). Atualiza o compromisso para `SETTLED` se não restarem parcelas abertas.
- **Quitação Antecipada Total (`RF-033.3`):** Cancela todas as parcelas futuras `PLANNED`/`PENDING` (`status = 'CANCELLED'`) somando seu valor nominal restante (`nominalRemainingMinor`), cria uma única entrada consolidada `SETTLED` com `planned_amount_minor = nominalRemainingMinor`, `settled_amount_minor = negotiatedPayoffMinor`, gera um único `ledger_movement` no valor `negotiatedPayoffMinor` e marca `financial_commitments.status = 'SETTLED'`.
- **Renegociação (`RF-033.4`):** Preserva intactas parcelas `SETTLED` e `PARTIALLY_SETTLED`, cancela as parcelas `PLANNED`/`PENDING` remanescentes, incrementa `schedule_version = schedule_version + 1` e gera as novas `M` parcelas (`1/M..M/M`) com o novo valor total/vencimentos usando `InstallmentSplitter`, gravando `COMMITMENT_RENEGOTIATED` em `audit_logs`.

---

## 4. Modelo de Dados Relacional (PostgreSQL 18 + Drizzle ORM + RLS)

### 4.1. Diagrama Entidade-Relacionamento da Etapa 3

```mermaid
erDiagram
    financial_contexts ||--o{ recurrence_rules : "possui regras"
    financial_contexts ||--o{ annual_cycles : "organiza ciclos"
    financial_contexts ||--o{ financial_commitments : "possui compromissos"
    financial_contexts ||--o{ what_if_simulations : "simula cenarios"

    recurrence_rules ||--o{ financial_entries : "gera ocorrencias"
    financial_commitments ||--o{ financial_entries : "materializa parcelas"
    annual_cycles ||--o{ financial_entries : "enquadra"

    annual_cycles ||--o{ annual_budget_items : "planejamento mensal"
    annual_budget_items ||--o{ annual_budget_item_months : "12 meses BIGINT"
    recurrence_rules ||--o{ annual_budget_items : "origina sugestao"
    financial_commitments ||--o{ annual_budget_items : "transporta saldo"

    annual_cycles ||--o{ what_if_simulations : "linha base oficial"
    what_if_simulations ||--o{ what_if_adjustments : "ajustes hipoteticos"
```

### 4.2. Especificação de Tabelas da Etapa 3 (`0002_planning_stage3.sql`)

| Tabela | Colunas e Tipos PostgreSQL / Drizzle | Constraints, Chaves Compostas e Índices |
| :--- | :--- | :--- |
| **`recurrence_rules`** | `id UUID PK`, `organization_id UUID NOT NULL`, `context_id UUID NOT NULL`, `description TEXT NOT NULL`, `entry_kind TEXT NOT NULL`, `account_nature TEXT NOT NULL`, `default_amount_minor BIGINT NOT NULL`, `currency_code CHAR(3) NOT NULL FK->currencies`, `frequency TEXT NOT NULL`, `custom_interval_unit TEXT`, `custom_interval_value INT`, `nominal_day SMALLINT`, `semi_monthly_second_day SMALLINT`, `weekday SMALLINT`, `short_month_policy TEXT NOT NULL DEFAULT 'LAST_CALENDAR_DAY'`, `weekend_policy TEXT NOT NULL DEFAULT 'KEEP'`, `start_date DATE NOT NULL`, `end_date DATE`, `paused_at TIMESTAMPTZ`, `ended_at DATE`, `expected_account_id UUID`, `category_id UUID`, `subcategory_id UUID`, `notes TEXT`, `status TEXT NOT NULL DEFAULT 'ACTIVE'`, `deviation_dismissed_until DATE`, `created_by_user_id UUID NOT NULL FK->users`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ` | `UNIQUE (id, organization_id, context_id)`; `UNIQUE (id, organization_id)`; FK composta `(context_id, organization_id) -> financial_contexts`; FKs compostas para `financial_accounts` e `categories`; `CHECK (default_amount_minor >= 0)`; `CHECK (entry_kind = 'PLANNED_RESERVE' OR category_id IS NOT NULL)`; `CHECK (end_date IS NULL OR end_date >= start_date)`; `INDEX rec_ctx_status_idx ON (organization_id, context_id, status)` |
| **`annual_cycles`** | `id UUID PK`, `organization_id UUID NOT NULL`, `context_id UUID NOT NULL`, `year INT NOT NULL`, `start_date DATE NOT NULL`, `end_date DATE NOT NULL`, `status TEXT NOT NULL DEFAULT 'PLANNING'`, `closed_at TIMESTAMPTZ`, `closed_by_user_id UUID FK->users`, `closure_snapshot JSONB`, `has_post_close_adjustments BOOLEAN NOT NULL DEFAULT false`, `created_by_user_id UUID NOT NULL FK->users`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ` | `UNIQUE (organization_id, context_id, year)`; `UNIQUE (id, organization_id, context_id)`; `UNIQUE (id, organization_id)`; FK composta `(context_id, organization_id) -> financial_contexts`; `CHECK (year BETWEEN 2000 AND 2100)`; `CHECK (status IN ('PLANNING','ACTIVE','CLOSED'))`; `CHECK (end_date >= start_date)` |
| **`financial_commitments`** | `id UUID PK`, `organization_id UUID NOT NULL`, `context_id UUID NOT NULL`, `name TEXT NOT NULL`, `commitment_type TEXT NOT NULL`, `direction TEXT NOT NULL`, `currency_code CHAR(3) NOT NULL FK->currencies`, `total_amount_minor BIGINT NOT NULL`, `installments_count INT NOT NULL`, `default_installment_minor BIGINT NOT NULL`, `frequency TEXT NOT NULL`, `custom_interval_unit TEXT`, `custom_interval_value INT`, `nominal_day SMALLINT NOT NULL`, `short_month_policy TEXT NOT NULL DEFAULT 'LAST_CALENDAR_DAY'`, `weekend_policy TEXT NOT NULL DEFAULT 'KEEP'`, `start_date DATE NOT NULL`, `end_date DATE NOT NULL`, `expected_account_id UUID`, `category_id UUID NOT NULL`, `subcategory_id UUID`, `schedule_version INT NOT NULL DEFAULT 1`, `status TEXT NOT NULL DEFAULT 'ACTIVE'`, `notes TEXT`, `created_by_user_id UUID NOT NULL FK->users`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ` | `UNIQUE (id, organization_id, context_id)`; `UNIQUE (id, organization_id)`; FKs compostas para `financial_contexts`, `financial_accounts` e `categories`; `CHECK (total_amount_minor > 0 AND installments_count BETWEEN 1 AND 600)`; `CHECK (commitment_type IN ('FINANCING','LOAN','CONSORTIUM','CONTRACT','INSURANCE','DIRECT_INSTALLMENT'))`; `CHECK (direction IN ('PAYABLE','RECEIVABLE'))`; `CHECK (status IN ('ACTIVE','SETTLED','RENEGOTIATED','CANCELLED'))`; `INDEX comm_ctx_status_idx ON (organization_id, context_id, status)` |
| **`annual_budget_items`** | `id UUID PK`, `organization_id UUID NOT NULL`, `context_id UUID NOT NULL`, `annual_cycle_id UUID NOT NULL`, `item_kind TEXT NOT NULL`, `source_type TEXT NOT NULL`, `recurrence_rule_id UUID`, `commitment_id UUID`, `category_id UUID`, `subcategory_id UUID`, `label TEXT NOT NULL`, `account_nature TEXT NOT NULL`, `currency_code CHAR(3) NOT NULL FK->currencies`, `previous_cycle_projected_minor BIGINT NOT NULL DEFAULT 0`, `previous_cycle_realized_minor BIGINT NOT NULL DEFAULT 0`, `previous_cycle_monthly_avg_minor BIGINT NOT NULL DEFAULT 0`, `previous_cycle_occurrences_count INT NOT NULL DEFAULT 0`, `suggestion_reason_code TEXT NOT NULL`, `suggestion_explanation TEXT NOT NULL`, `adjustment_justification TEXT`, `review_status TEXT NOT NULL DEFAULT 'PENDING_REVIEW'`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ` | `UNIQUE (id, organization_id)`; FK composta `(annual_cycle_id, organization_id, context_id) -> annual_cycles ON DELETE CASCADE`; FKs compostas opcionais para `recurrence_rules`, `financial_commitments` e `categories`; `CHECK (item_kind IN ('INCOME','EXPENSE','PLANNED_RESERVE'))`; `CHECK (review_status IN ('PENDING_REVIEW','ACCEPTED','ADJUSTED','EXCLUDED','MANUAL'))`; `INDEX budget_cycle_idx ON (organization_id, annual_cycle_id)` |
| **`annual_budget_item_months`** | `id UUID PK`, `organization_id UUID NOT NULL`, `budget_item_id UUID NOT NULL`, `month_number SMALLINT NOT NULL`, `suggested_amount_minor BIGINT NOT NULL DEFAULT 0`, `confirmed_amount_minor BIGINT NOT NULL DEFAULT 0` | `UNIQUE (budget_item_id, month_number)`; FK composta `(budget_item_id, organization_id) -> annual_budget_items ON DELETE CASCADE`; `CHECK (month_number BETWEEN 1 AND 12)`; `CHECK (suggested_amount_minor >= 0 AND confirmed_amount_minor >= 0)` |
| **`what_if_simulations`** | `id UUID PK`, `organization_id UUID NOT NULL`, `context_id UUID NOT NULL`, `base_annual_cycle_id UUID NOT NULL`, `name TEXT NOT NULL`, `description TEXT`, `status TEXT NOT NULL DEFAULT 'DRAFT'`, `promoted_at TIMESTAMPTZ`, `promoted_by_user_id UUID FK->users`, `created_by_user_id UUID NOT NULL FK->users`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ` | `UNIQUE (id, organization_id, context_id)`; `UNIQUE (id, organization_id)`; FK composta `(base_annual_cycle_id, organization_id, context_id) -> annual_cycles`; `CHECK (status IN ('DRAFT','PROMOTED','DISCARDED'))` |
| **`what_if_adjustments`** | `id UUID PK`, `organization_id UUID NOT NULL`, `context_id UUID NOT NULL`, `simulation_id UUID NOT NULL`, `adjustment_type TEXT NOT NULL`, `label TEXT NOT NULL`, `entry_kind TEXT`, `target_recurrence_rule_id UUID`, `target_category_id UUID`, `amount_minor BIGINT`, `delta_percent_bps INT`, `currency_code CHAR(3) NOT NULL FK->currencies`, `installments_count INT`, `start_year_month CHAR(7) NOT NULL`, `end_year_month CHAR(7)`, `payload JSONB NOT NULL DEFAULT '{}'::jsonb`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ` | FK composta `(simulation_id, organization_id, context_id) -> what_if_simulations ON DELETE CASCADE`; FKs compostas opcionais para `recurrence_rules` e `categories`; `CHECK (adjustment_type IN ('ADD_ONE_OFF','ADD_RECURRENCE','MODIFY_RECURRENCE','SUSPEND_RECURRENCE','ADD_COMMITMENT','CATEGORY_DELTA','ADD_PLANNED_RESERVE'))` |

#### Alterações em `financial_entries` (`0002_planning_stage3.sql`)
- Novas colunas: `commitment_schedule_version INT NOT NULL DEFAULT 1` e `closed_cycle_override_reason TEXT`.
- Novas FKs compostas garantindo integridade intra-tenant e intra-contexto:
  - `FOREIGN KEY (recurrence_rule_id, organization_id, context_id) REFERENCES recurrence_rules(id, organization_id, context_id)`
  - `FOREIGN KEY (commitment_id, organization_id, context_id) REFERENCES financial_commitments(id, organization_id, context_id)`
  - `FOREIGN KEY (annual_cycle_id, organization_id, context_id) REFERENCES annual_cycles(id, organization_id, context_id)`
- Novo índice de idempotência para compromissos (`ADR-010`):
  `CREATE UNIQUE INDEX entries_commitment_idemp_uq ON financial_entries (commitment_id, commitment_schedule_version, commitment_installment_no) WHERE commitment_id IS NOT NULL AND commitment_installment_no IS NOT NULL;`

### 4.3. Segurança Multi-Tenant RLS (Fail-Closed)
Todas as 7 novas tabelas (`recurrence_rules`, `annual_cycles`, `financial_commitments`, `annual_budget_items`, `annual_budget_item_months`, `what_if_simulations`, `what_if_adjustments`) recebem:
1. `ENABLE ROW LEVEL SECURITY` e `FORCE ROW LEVEL SECURITY`;
2. Política padrão fail-closed idêntica ao Marco 1:
   ```sql
   CREATE POLICY tenant_isolation_policy ON <tabela>
     USING (organization_id = app_current_org_id())
     WITH CHECK (organization_id = app_current_org_id());
   ```
3. `GRANT SELECT, INSERT, UPDATE, DELETE ON <tabela> TO finance_app;` (mantendo `finance_app` sem `SUPERUSER` e sem `BYPASSRLS`).

---

## 5. Fluxos Transacionais Atômicos

### 5.1. Edição em Escopo `THIS_AND_FUTURE` Preservando Exceções e Histórico (`RF-025`, `PD-07`)

```mermaid
sequenceDiagram
    actor User as Gestor Financeiro
    participant Api as PlanningRoutes (Hono)
    participant Svc as PlanningService
    participant Guard as ClosedCycleGuard
    participant UoW as UnitOfWork (SET LOCAL)
    participant Pg as PostgreSQL 18

    User->>Api: PATCH /api/v1/recurrences/occurrences/:entryId (THIS_AND_FUTURE)
    Api->>Svc: editOccurrenceInScope(orgId, userId, entryId, input)
    Svc->>UoW: withTenant(orgId, userId)
    UoW->>Pg: SELECT set_config('app.current_organization_id', orgId, true)
    Svc->>Pg: SELECT entry FOR UPDATE + authz(recurrence:manage)
    alt entry.status em SETTLED / PARTIALLY_SETTLED / CANCELLED
        Svc-->>User: 422 RECURRENCE_IMMUTABLE_HISTORY
    end
    Svc->>Guard: ensurePeriodWritable(entry.competenceDate)
    Svc->>Pg: Conta overrides manuais futuros (is_recurrence_override = true)
    Svc->>Pg: UPDATE recurrence_rules SET default_amount_minor = newAmount
    Svc->>Pg: UPDATE financial_entries WHERE status IN ('PLANNED','PENDING') AND due_date >= entry.dueDate AND (overwriteOverrides OR is_recurrence_override = false)
    Svc->>Pg: INSERT audit_logs (OCCURRENCE_EDITED_IN_SCOPE)
    UoW->>Pg: COMMIT
    Svc-->>User: 200 { updatedCount, skippedManualOverridesCount, updatedRule }
```

### 5.2. Fechamento Anual e Ativação Atômica do Próximo Ciclo (`RF-031.3`, `PD-05`)

```mermaid
sequenceDiagram
    actor User as Gestor / Proprietario
    participant Svc as PlanningService
    participant Engine as CycleSuggestionEngine
    participant UoW as UnitOfWork (RLS)
    participant Pg as PostgreSQL 18

    User->>Svc: POST /contexts/:ctxId/annual-cycles/2026/prepare-closure
    Svc->>UoW: withTenant (perm: cycle:close)
    Svc->>Pg: Carrega ciclo 2026, regras, compromissos, realizados e pendencias em aberto
    Svc->>Engine: Calcula sugestoes por natureza (Variavel, Fixa, Anual, Sazonal, Sem Historico, Compromisso)
    Svc->>Pg: Persiste rascunho em annual_cycles(2027, PLANNING) + annual_budget_items
    Svc-->>User: 200 { openObligations, budgetReviewItems }

    Note over User,Svc: Usuario revisa, ajusta itens com justificativa ou aceita em lote

    User->>Svc: POST /contexts/:ctxId/annual-cycles/2026/confirm-close
    Svc->>UoW: withTenant (perm: cycle:close)
    Svc->>Pg: SELECT annual_cycles(2026) FOR UPDATE
    Svc->>Pg: Grava closure_snapshot JSONB e status = 'CLOSED' em 2026
    Svc->>Pg: Atualiza annual_cycles(2027) para status = 'ACTIVE'
    Svc->>Pg: Materializa ocorrencias de 2027 (ON CONFLICT DO NOTHING) e vincula parcelas de compromissos existentes
    Svc->>Pg: INSERT audit_logs (ANNUAL_CYCLE_CLOSED + ANNUAL_CYCLE_CREATED)
    UoW->>Pg: COMMIT
    Svc-->>User: 200 { closedCycle, activeNextCycle, generatedEntriesCount }
```

---

## 6. Contratos de API HTTP/JSON (`packages/contracts/src/planning.ts`)

Todos os endpoints seguem o envelope padrão existente em [envelope.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/common/envelope.ts) (`{ data, meta: { requestId, warnings } }`), valores inteiros `amountMinor` e datas civis `"YYYY-MM-DD"`.

### 6.1. Novos Códigos de Erro e Avisos
- **Em [errors.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/common/errors.ts):**
  - `CLOSED_CYCLE_MODIFICATION_DENIED` (`422`)
  - `CLOSED_CYCLE_JUSTIFICATION_REQUIRED` (`422`)
  - `ANNUAL_CYCLE_ALREADY_EXISTS` (`409`)
  - `ANNUAL_CYCLE_NOT_CLOSABLE` (`422`)
  - `RECURRENCE_IMMUTABLE_HISTORY` (`422`)
  - `COMMITMENT_ALREADY_SETTLED` (`422`)
  - `SIMULATION_ALREADY_PROMOTED` (`422`)
- **Em [envelope.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/common/envelope.ts):**
  - `RECURRENCE_DEVIATION_DETECTED` (aviso não bloqueante quando 3 ocorrências seguidas variarem $\ge 10\%$).
- **Em [Ledger](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/ledger.ts):**
  - Adicionar campo opcional `closedCycleOverrideReason: z.string().trim().min(5).max(500).optional()` em `CreateEntryRequestSchema`, `UpdateEntryRequestSchema`, `ReverseEntryRequestSchema`, `CancelEntryRequestSchema` e `ConfirmReconciliationRequestSchema` para suportar intervenções excepcionais em ciclos fechados (`RF-028.2`).

### 6.2. Endpoints de Recorrências e Ocorrências

| Método e Rota | Permissão | Payload Request (Resumo) | Resposta `2xx` e Regras |
| :--- | :--- | :--- | :--- |
| `GET /contexts/:contextId/recurrences` | `recurrence:read` | `?status=ACTIVE\|PAUSED\|ENDED&entryKind=` | `200`: Lista de `RecurrenceRuleDto` incluindo `pendingDeviation` quando detectado desvio (`PD-06`). |
| `POST /contexts/:contextId/recurrences` | `recurrence:manage` | `{ description, entryKind, accountNature, defaultAmountMinor, currencyCode, frequency, customIntervalUnit?, customIntervalValue?, nominalDay?, semiMonthlySecondDay?, weekday?, shortMonthPolicy, weekendPolicy, startDate, endDate?, expectedAccountId?, categoryId?, subcategoryId?, notes?, generateForActiveCycles?: true }` | `201`: Cria regra e gera idempotentemente ocorrências nos ciclos ativos/planejados confirmados, classificando janela operacional (`PENDING` vs `PLANNED`). |
| `GET /recurrences/:ruleId` | `recurrence:read` | — | `200`: Regra + ocorrências futuras/passadas vinculadas + resumo de desvio recorrente. |
| `PATCH /recurrences/:ruleId` | `recurrence:manage` | `{ description?, accountNature?, defaultAmountMinor?, expectedAccountId?, categoryId?, subcategoryId?, shortMonthPolicy?, weekendPolicy?, endDate?, notes?, overwriteFutureManualOverrides?: false }` | `200`: Aplica alteração global (`ENTIRE_RULE`), preservando integralmente ocorrências `SETTLED` / `PARTIALLY_SETTLED` / `CANCELLED` e ciclos `CLOSED`. |
| `POST /recurrences/:ruleId/pause` | `recurrence:manage` | `{ cancelFutureOpen?: boolean }` | `200`: Marca `PAUSED`; opcionalmente cancela ocorrências futuras `PLANNED`/`PENDING` mantendo liquidadas intactas. |
| `POST /recurrences/:ruleId/resume` | `recurrence:manage` | — | `200`: Marca `ACTIVE` e executa geração idempotente no horizonte vigente. |
| `POST /recurrences/:ruleId/end` | `recurrence:manage` | `{ endDate, cancelAfterEndDate?: true }` | `200`: Marca `ENDED` e opcionalmente cancela ocorrências não liquidadas após `endDate`. |
| `POST /recurrences/:ruleId/generate` | `recurrence:manage` | `{ fromDate?, toDate? }` | `200`: Execução idempotente (`{ generatedCount, skippedExistingCount }`). |
| `PATCH /recurrences/occurrences/:entryId` | `recurrence:manage` | `{ scope: 'ONLY_THIS'\|'THIS_AND_FUTURE'\|'ENTIRE_RULE', overwriteFutureManualOverrides?: false, description?, plannedAmountMinor?, dueDate?, categoryId?, subcategoryId?, expectedAccountId?, notes? }` | `200`: Executa algoritmo da Seção 3.4 retornando `{ entry, updatedCount, skippedManualOverridesCount }`. |
| `POST /recurrences/:ruleId/apply-deviation-suggestion` | `recurrence:manage` | `{ newAmountMinor, effectiveFromDate?, overwriteFutureManualOverrides?: false }` | `200`: Atualiza regra e futuras abertas após confirmação explícita (`RF-026.2`). |
| `POST /recurrences/:ruleId/dismiss-deviation` | `recurrence:manage` | `{ dismissUntilDate }` | `200`: Silencia o alerta até ocorrer nova liquidação posterior a `dismissUntilDate`. |
| `POST /contexts/:contextId/planning/promote-window` | `entry:create` / `recurrence:manage` | `{ asOfDate? }` | `200`: Promove idempotentemente ocorrências `PLANNED -> PENDING` dentro da janela operacional (`PD-03`). |
| `POST /planning/occurrences/:entryId/confirm-pending` | `entry:create` / `recurrence:manage` | — | `200`: Promove manualmente uma ocorrência `PLANNED` específica para `PENDING`. |

### 6.3. Endpoints de Ciclos Anuais e Revisão de Fechamento

| Método e Rota | Permissão | Payload Request (Resumo) | Resposta `2xx` e Regras |
| :--- | :--- | :--- | :--- |
| `GET /contexts/:contextId/annual-cycles` | `cycle:read` | — | `200`: Lista ciclos anuais do contexto ordenados por ano com totais resumidos. |
| `POST /contexts/:contextId/annual-cycles` | `cycle:manage` | `{ year, status?: 'ACTIVE'\|'PLANNING', seedFromActiveRules?: true }` | `201`: Criação direta de ciclo inicial ou futuro (`RF-027.3`), gerando ocorrências se `ACTIVE`. |
| `GET /contexts/:contextId/annual-cycles/:year` | `cycle:read` | — | `200`: Detalhamento mês a mês (`Planejado vs Realizado`), snapshot se `CLOSED` e flag `hasPostCloseAdjustments`. |
| `POST /contexts/:contextId/annual-cycles/:year/prepare-closure` | `cycle:close` | `{ includeReserveSuggestions?: true }` | `200`: Analisa `Y`, lista pendências em aberto (`PD-05`) e gera/atualiza rascunho de revisão `Y+1` com explicações em PT-BR (`RF-030`). |
| `GET /contexts/:contextId/annual-cycles/:year/closure-review` | `cycle:read` | — | `200`: Retorna `AnnualCycleReviewDto` (`openObligations`, `items[]` com 12 meses sugeridos e confirmados, totais comparativos). |
| `PUT /contexts/:contextId/annual-cycles/:year/closure-review/items/:itemId` | `cycle:close` | `{ reviewStatus: 'ACCEPTED'\|'ADJUSTED'\|'EXCLUDED', confirmedMonthlyMinor: number[12], adjustmentJustification? }` | `200`: Salva rascunho da revisão sem fechar `Y` nem ativar `Y+1` (`RF-031.2`). Impede exclusão silenciosa de `LIMITED_COMMITMENT` ativo (`422`). |
| `POST /contexts/:contextId/annual-cycles/:year/closure-review/accept-all` | `cycle:close` | — | `200`: Aceita em lote itens `PENDING_REVIEW` que possuam histórico/sugestão definida. |
| `POST /contexts/:contextId/annual-cycles/:year/closure-review/items` | `cycle:close` | `{ itemKind: 'INCOME'\|'EXPENSE'\|'PLANNED_RESERVE', label, categoryId?, subcategoryId?, currencyCode, confirmedMonthlyMinor: number[12], adjustmentJustification? }` | `201`: Adiciona nova projeção manual ou reserva planejada para `Y+1` (`RF-031.2`, `PD-04`). |
| `DELETE /contexts/:contextId/annual-cycles/:year/closure-review/items/:itemId` | `cycle:close` | — | `204`: Remove projeção manual ou recorrente da revisão de `Y+1`. |
| `POST /contexts/:contextId/annual-cycles/:year/confirm-close` | `cycle:close` | `{ openObligationsPolicy?: 'KEEP_OPEN' }` | `200`: Efetiva atomicamente fechamento de `Y` (com `closure_snapshot`) + ativação de `Y+1` + materialização idempotente de ocorrências e vínculo de compromissos. |

### 6.4. Endpoints de Compromissos Limitados (`financial_commitments`)

| Método e Rota | Permissão | Payload Request (Resumo) | Resposta `2xx` e Regras |
| :--- | :--- | :--- | :--- |
| `GET /contexts/:contextId/commitments` | `recurrence:read` | `?status=ACTIVE\|SETTLED\|RENEGOTIATED\|CANCELLED` | `200`: Lista compromissos com contagem de parcelas pagas/abertas e saldo restante. |
| `POST /contexts/:contextId/commitments` | `recurrence:manage` | `{ name, commitmentType, direction, currencyCode, totalAmountMinor, installmentsCount, frequency, customIntervalUnit?, customIntervalValue?, nominalDay, shortMonthPolicy, weekendPolicy, startDate, expectedAccountId?, categoryId, subcategoryId?, customInstallmentsMinor?, notes? }` | `201`: Gera exatamente `installmentsCount` parcelas sem dízimas (`InstallmentSplitter`, residual na 1ª parcela) atravessando anos. |
| `GET /commitments/:commitmentId` | `recurrence:read` | — | `200`: Detalhe do compromisso + cronograma completo (`1/N .. N/N` com status e `scheduleVersion`). |
| `POST /commitments/:commitmentId/anticipate-installments` | `entry:settle` | `{ installmentEntryIds[], accountId, settlementDate, customAmountsMinor?, discountReason? }` | `200`: Liquida antecipadamente parcelas selecionadas preservando `plannedAmountMinor` original e atualizando `competenceDate` para o mês de liquidação (`RF-033.2`). |
| `POST /commitments/:commitmentId/early-payoff` | `entry:settle` + `recurrence:manage` | `{ accountId, payoffAmountMinor, settlementDate, reason }` | `200`: Cancela parcelas futuras em aberto, registra quitação consolidada única debitando `payoffAmountMinor` e marca compromisso como `SETTLED` (`RF-033.3`). |
| `POST /commitments/:commitmentId/renegotiate` | `recurrence:manage` | `{ newTotalRemainingMinor, newInstallmentsCount, frequency, nominalDay, startDate, shortMonthPolicy, weekendPolicy, reason, customInstallmentsMinor? }` | `200`: Preserva parcelas já pagas, cancela futuras abertas, incrementa `scheduleVersion` e gera novo cronograma exato com auditoria (`RF-033.4`). |
| `POST /commitments/:commitmentId/cancel` | `recurrence:manage` | `{ reason }` | `200`: Cancela parcelas ainda não liquidadas e encerra saldo aberto do compromisso. |

### 6.5. Endpoints de Projeções e Simulador What-If

| Método e Rota | Permissão | Payload Request / Query | Resposta `2xx` e Regras |
| :--- | :--- | :--- | :--- |
| `GET /contexts/:contextId/planning/projections` | `cycle:read` | `?from=YYYY-MM&to=YYYY-MM` | `200`: Série mensal (`openingBalance`, `realized`, `committed`, `planned`, `commitments`, `plannedReserves`, `projectedResult`, `closingBalance`, `freeBalance`, `isNegativeBalance`). |
| `GET /contexts/:contextId/simulations` | `cycle:read` | — | `200`: Lista simulações do contexto. |
| `POST /contexts/:contextId/simulations` | `cycle:manage` | `{ baseAnnualCycleId, name, description? }` | `201`: Cria simulação isolada `DRAFT`. |
| `GET /simulations/:simulationId` | `cycle:read` | `?from=YYYY-MM&to=YYYY-MM` | `200`: Detalhes, ajustes e comparativo lado a lado `Oficial vs. Simulado` (`RF-035.2`). |
| `POST /simulations/:simulationId/adjustments` | `cycle:manage` | `{ adjustmentType, label, entryKind?, targetRecurrenceRuleId?, targetCategoryId?, amountMinor?, deltaPercentBps?, currencyCode, installmentsCount?, startYearMonth, endYearMonth?, payload? }` | `201`: Adiciona hipótese sem tocar nenhum dado oficial (`RF-035.3`). |
| `DELETE /simulations/:simulationId/adjustments/:adjustmentId` | `cycle:manage` | — | `204`: Remove ajuste da simulação. |
| `POST /simulations/:simulationId/promote-preview` | `cycle:manage` | — | `200`: Lista legível em PT-BR das ações que serão aplicadas caso efetivada. |
| `POST /simulations/:simulationId/promote` | `cycle:manage` | `{ confirm: true }` | `200`: Promove atomicamente regras, compromissos e ajustes ao planejamento oficial com auditoria `SIMULATION_PROMOTED` (`PD-08`). |
| `DELETE /simulations/:simulationId` | `cycle:manage` | — | `204`: Descarta simulação mantendo planejamento oficial 100% intacto. |

---

## 7. Desempenho, Resiliência, Linguagem Humana e Segurança

1. **Desempenho (`RNF-022` p95 < 500ms / `RNF-023` p95 < 1,5s):**
   - Geração de até 366 ocorrências diárias ou 60 parcelas utiliza **bulk insert único** em PostgreSQL (`INSERT INTO financial_entries (...) VALUES ... ON CONFLICT DO NOTHING`).
   - Consultas de fechamento e projeção agregam no PostgreSQL por mês/categoria/regra utilizando o índice existente `entries_ctx_comp_idx (organization_id, context_id, competence_date)` e `budget_cycle_idx`.
2. **Linguagem 100% Humana (`RF-068`):**
   - Todas as explicações do motor de sugestões (`suggestion_explanation`), avisos de desvio recorrente e novos códigos de erro em [humanizeError.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/errors/humanizeError.ts) serão entregues em português claro, sem vazar UUIDs, códigos técnicos ou termos em inglês para a interface.
3. **Isolamento Multi-Tenant e IDOR (`RNF-016`, Cenário 11):**
   - Lookups diretos (`/recurrences/:ruleId`, `/commitments/:commitmentId`, `/simulations/:simulationId`, `/recurrences/occurrences/:entryId`) dentro de `UnitOfWork.withTenant` gravam `ANOMALOUS_RESOURCE_ACCESS` via `AuditService.recordSecurityEvent` e retornam `404` uniforme quando ocultados por RLS.
   - `Operator` que tentar fechar ciclo (`cycle:close`) ou `Manager` sem `cycle:override_closed` que tentar alterar ciclo fechado recebem `403 FORBIDDEN` ou `422 CLOSED_CYCLE_MODIFICATION_DENIED`.

---

## 8. Plano de Implementação e Critérios de Verificação

1. **Fase 3A — Fundação de Calendário, Schema, RLS e Contratos:**
   - Implementar `recurrence-calendar.ts` em `packages/money` + `planning.ts` em `packages/contracts`.
   - Aplicar `0002_planning_stage3.sql` e schemas Drizzle + `ClosedCycleGuard`.
   - **Gate:** Testes unitários de calendário civil (`31 -> 28/29 -> 31`, `2024-02-29 -> 2026-02-27 -> 2028-02-29`, `BIWEEKLY_14D` vs `SEMI_MONTHLY`).
2. **Fase 3B — Backend (`planning` + integração `ledger`):**
   - Implementar recorrências, 3 escopos, detector de desvios, compromissos limitados (antecipação, quitação, renegociação), ciclos anuais, motor de sugestões, projeções e simulador What-If + promoção.
   - **Gate:** Suíte de integração PostgreSQL cobrindo integralmente todos os **11 cenários Gherkin** de [TASK-002-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-002-requirements.md) (incluindo IDOR cross-tenant e `Operador` bloqueado no fechamento).
3. **Fase 3C — Proposta Visual (`DESIGN_PROPOSAL`) e Interface React:**
   - Após aprovação da arquitetura, acionar `frontend-engineer` (`design-craft`) para `docs/ui/TASK-002-design.md` (submetido à aprovação do PO) e implementar `apps/web/src/features/planning/`.

---

## 9. Pontos de Atenção para Aprovação do Product Owner

1. **Exceção Operacional para Liquidação de Pendências de Ciclo Fechado (`PD-05` + `ADR-009`):** Obrigações mantidas em aberto (`PENDING` / `PARTIALLY_SETTLED`) na virada de ano podem ser baixadas normalmente no caixa (`entry:settle`) mesmo com o ciclo de competência já `CLOSED`, sem exigir permissão administrativa elevada (`cycle:override_closed`), preservando intocável o valor planejado e a competência original.
2. **Normalização de Orçamento Anual (`annual_budget_item_months`):** Armazena os 12 valores mensais em `BIGINT` para garantir exatidão matemática e resposta < 1,5s em projeções e comparativos (`ADR-003`).
3. **Versionamento de Cronograma em Renegociações (`schedule_version`):** Permite cancelar parcelas futuras antigas mantendo 100% do histórico rastreável e gerando novo cronograma idempotente sem colisão de chaves (`ADR-010`).
4. **Reserva Planejada Orçamentária (`PD-04`):** Suportada em `annual_budget_items` (`item_kind = 'PLANNED_RESERVE'`) reduzindo o saldo livre projetado sem nunca contaminar o DRE como despesa até a ativação completa da Etapa 4.

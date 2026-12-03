# TASK-004 — Arquitetura Técnica da Etapa 5 (Cartões de Crédito, Faturas, Parcelamentos, Rolagem e Compras Internacionais)

- **ID da Demanda:** TASK-004
- **Etapa do Roadmap:** Etapa 5 — Crédito
- **Status:** Proposta Arquitetural para Aprovação do PO
- **Data:** 2026-11-27
- **Responsável:** Solution Architect
- **Referências:**
  - Requisitos Aprovados: [TASK-004-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-004-requirements.md)
  - ADRs Etapa 5: [TASK-004-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-004-adr.md)
  - Arquiteturas Anteriores: [TASK-001-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-001-architecture.md), [TASK-002-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-002-architecture.md) e [TASK-003-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-003-architecture.md)
  - Controle da Demanda: [TASK-004.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-004.md)

---

## 1. Diretriz Central do PO e Visão Geral de Integração

### 1.1. Princípio Arquitetural de Liberdade e Zero Burocracia
Por diretriz mandatória do Product Owner, a arquitetura do módulo `credit` evita travas artificiais e atrito operacional:
1. **Lançamentos retroativos desimpedidos (`PD-01`):** A data da compra (`purchaseDate`) pode ser livremente passada (dias, semanas ou meses atrás). O sistema sugere a fatura correspondente pelo corte (`closingDay`), mas permite ao usuário escolher ou trocar a fatura aberta de destino em 1 clique — além de permitir **reabrir** uma fatura fechada que ainda não tenha recebido pagamento nem rolagem (`POST /credit-card-invoices/:id/reopen`).
2. **Limite não-bloqueante (`PD-05`):** Compras ou encargos que excedam o limite do cartão são registrados normalmente, emitindo apenas `FinancialWarning` informativo (`CREDIT_CARD_LIMIT_EXCEEDED`).
3. **Ajustes livres ao centavo (`PD-03`, `PD-04`):** Encargos de rolagem (`juros`, `multa`, `IOF`) e valores finais em moeda do cartão de compras internacionais são pré-calculados automaticamente pela plataforma e 100% editáveis antes da confirmação.
4. **Cancelamento sem trava de saldo (`PD-05`):** Cartões podem ser marcados como `CANCELLED` mesmo possuindo faturas e parcelas futuras pendentes, travando apenas novas compras enquanto mantêm pagamentos, estornos e antecipações operacionais até a quitação final.

### 1.2. Integração com as Etapas 1, 2, 3 e 4

```mermaid
flowchart LR
    Web["Frontend React (features/cards e OverviewPage)"] -->|HTTP JSON| ApiV1["Hono Router /api/v1 (apps/api)"]

    subgraph Modules["Modulos Backend (apps/api/src/modules)"]
        Credit["credit (Cartoes, Compras, Faturas, Rolagem, Antecipacoes)"]
        Ledger["ledger (ledger_movements INVOICE_PAYMENT e Estornos)"]
        Reserves["reserves (FourBalancesCalculator e INVOICE_UTILIZATION)"]
        Planning["planning (ProjectionEngine e Ciclos Anuais)"]
        Currency["currency (PTAX/BCB e Frankfurter)"]
        Audit["audit (Trilha Append-Only)"]
    end

    ApiV1 --> Credit
    Credit -->|"Debita conta (INVOICE_PAYMENT) sem gerar financial_entry"| Ledger
    Credit -->|"Quita fatura usando reserva (PD-06)"| Reserves
    Reserves -->|"CreditCardCommittedPort: inclui faturas correntes no Saldo Comprometido"| Credit
    Planning -->|"Projeta parcelas futuras dre_eligible por invoice.due_date"| Credit
    Credit --> Currency
    Credit --> Audit
    Credit -->|"UnitOfWork (SET LOCAL RLS)"| Pg[("PostgreSQL 18")]
```

1. **Com o Razão Bancário (`Ledger`):** Utiliza a coluna `credit_card_payment_id` e o tipo `INVOICE_PAYMENT` já preparados em [0001_initial_foundation.sql](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/drizzle/0001_initial_foundation.sql) e [schema.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/ledger/infrastructure/schema.ts), adicionando FK composta para `credit_card_payments`. Nunca cria `financial_entries` ao pagar fatura (`RF-049`).
2. **Com as Reservas e 4 Saldos (`Reserves`):**
   - Implementa `CreditCardCommittedPort` injetada em [BalanceSummaryService](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/reserves/application/balance-summary-service.ts) e [four-balances-calculator.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/reserves/domain/four-balances-calculator.ts) para somar faturas em aberto no `Saldo Comprometido` (`PD-02`);
   - Suporta quitação de fatura utilizando reserva (`PD-06`), estendendo `reserve_movements` com `INVOICE_UTILIZATION` e `linked_credit_card_payment_id`;
   - Reavalia `UncoveredReserveEvaluatorPort` após todo pagamento de fatura (`RF-049.1`).
3. **Com o Planejamento (`Planning`):** Expõe parcelas futuras (`dre_eligible = true`) agrupadas por `invoice.due_date` para [projection-engine.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/planning/domain/projection-engine.ts) (`RF-045.2`) e consolidação de fechamento anual.
4. **Com Permissões (`packages/contracts/src/permissions.ts`):** Utiliza os códigos `card:read`, `card:manage`, `card:purchase` e `card:pay_invoice` já definidos nos perfis em [permissions.ts](file:///home/capgestec/projetos/Controle_Financeiro/packages/contracts/src/permissions.ts) (`RF-071`, Cenário 10).

---

## 2. Estrutura de Arquivos e Camadas DDD

```text
packages/contracts/src/
├── common/
│   ├── errors.ts                     # Novos ErrorCodes (CREDIT_CARD_BLOCKED_OR_CANCELLED, INVOICE_IMMUTABLE_STATE, etc.)
│   └── envelope.ts                   # Novo FinancialWarningCode: CREDIT_CARD_LIMIT_EXCEEDED
├── reserves.ts                       # Adiciona "INVOICE_UTILIZATION" e linkedCreditCardPaymentId opcional
├── cards.ts                          # Todos schemas Zod, enums e DTOs da Etapa 5
└── index.ts                          # Reexporta cards.ts

apps/api/
├── drizzle/
│   └── 0004_credit_cards_stage5.sql  # Tabelas de cartões, extensões em ledger_movements/reserve_movements, RLS e grants
└── src/
    ├── shared/db/schema.ts           # Exporta schema de credit
    ├── app.ts                        # Instancia CreditCardService e conecta portas com Ledger, Reserves e Planning
    └── modules/
        ├── credit/
        │   ├── domain/
        │   │   ├── invoice-cycle-resolver.ts   # Resolução de datas closing_date / due_date (29/30/31) e fatura alvo (PD-01)
        │   │   ├── card-limit-calculator.ts    # Cálculo puro de Limite Utilizado / Disponível e Saldo Credor (RF-046)
        │   │   ├── rollover-calculator.ts      # Cálculo puro BigInt de juros, multa e IOF proporcional em dias (PD-03)
        │   │   └── invoice-totals.ts           # Consolidação líquida da fatura, effectiveStatus (OVERDUE) e saldo restante
        │   ├── application/
        │   │   ├── credit-ports.ts             # CreditCardCommittedPort e CreditCardProjectionPort
        │   │   ├── credit-card-service.ts      # Casos de uso CRUD Cartões, Compras, Parcelas, Estornos, Antecipações
        │   │   └── invoice-service.ts          # Casos de uso Fechamento, Reabertura, Ajuste Cambial, Pagamento, Rolagem e Estorno de Pagamento
        │   ├── infrastructure/
        │   │   ├── schema.ts                   # creditCards, creditCardPurchases, creditCardInvoices, creditCardInvoiceItems, creditCardPayments
        │   │   └── credit-repository.ts        # Queries e locks pessimistas em TenantTransaction
        │   └── interface/http/
        │       └── credit.routes.ts            # Rotas Hono /api/v1/contexts/:contextId/credit-cards, /credit-cards/*, /credit-card-invoices/*
        ├── ledger/application/
        │   └── ledger-service.ts               # Métodos internos createInvoicePaymentMovementInTx / reverseInvoicePaymentMovementInTx
        ├── organization/application/
        │   └── seed-default-categories.ts      # Categoria sistema "Encargos e Juros de Cartão" (systemCode: CREDIT_CARD_CHARGES)
        ├── reserves/
        │   ├── domain/four-balances-calculator.ts   # Aceita creditCardInvoices[] no Saldo Comprometido (PD-02)
        │   ├── application/balance-summary-service.ts # Consulta CreditCardCommittedPort
        │   └── application/reserve-service.ts         # Método interno utilizeForInvoicePaymentInTx / reverseLinkedInvoicePaymentInTx (PD-06)
        └── planning/
            ├── domain/projection-engine.ts     # Soma itens dre_eligible de faturas por invoice.due_date
            └── application/simulation-service.ts

apps/web/src/
├── shared/
│   ├── api/services.ts               # Cliente cardsApi / invoicesApi
│   ├── errors/humanizeError.ts       # Mensagens PT-BR (RF-072) para erros, avisos e auditoria da Etapa 5
│   └── layout/AppShell.tsx           # Ativa navegação "Cartões de Crédito" (detalhada na fase DESIGN_PROPOSAL)
└── features/
    ├── overview/OverviewPage.tsx     # Exibe faturas correntes no resumo de obrigações
    └── cards/                        # Telas de Cartões, Faturas, Lançamento Rápido e Rolagem (DESIGN_PROPOSAL)
```

---

## 3. Modelagem de Domínio e Algoritmos Determinísticos

### 3.1. Ciclo de Vida de Cartão e Fatura

```mermaid
stateDiagram-v2
    state "Situacao do Cartao" as CC {
        [*] --> CC_ACTIVE : Cadastro ativo
        CC_ACTIVE --> CC_BLOCKED : Bloquear novas compras
        CC_BLOCKED --> CC_ACTIVE : Desbloquear cartao
        CC_ACTIVE --> CC_CANCELLED : Cancelar (preserva faturas abertas)
        CC_BLOCKED --> CC_CANCELLED : Cancelar (preserva faturas abertas)
    }

    state "Situacao da Fatura (reference_year/month = vencimento)" as INV {
        [*] --> OPEN : Criada sob demanda (compras ou parcelas)
        OPEN --> CLOSED : Fechamento manual ou por data
        CLOSED --> OPEN : Reabertura livre (se zero pagamentos e zero rolagem)
        CLOSED --> PAID : Pagamento integral ou saldo credor transportado
        OPEN --> PAID : Antecipacao integral ou saldo credor no fechamento
        CLOSED --> PARTIALLY_PAID : Pagamento parcial sem rolagem ainda
        PARTIALLY_PAID --> PAID : Quitacao do saldo restante
        CLOSED --> ROLLED_OVER : Pagamento parcial + confirmacao de rolagem
        PARTIALLY_PAID --> ROLLED_OVER : Confirmacao de rolagem do restante
    }
```

> **Estado Operacional Calculado `OVERDUE` (`Atrasada`):** Sempre que `status IN ('OPEN', 'CLOSED', 'PARTIALLY_PAID')`, `remainingAmountMinor > 0` e `today > due_date`, o campo `effectiveStatus` da fatura é retornado como `"OVERDUE"` (`Atrasada`) sem exigir batch job noturno.

### 3.2. Algoritmo 1 — Resolução de Datas de Fatura e Corte de Compras (`PD-01`, `RF-043.1`, `RF-044.1`)

Dado um cartão com `(closingDay, dueDay)` e um ciclo de vencimento `(refYear, refMonth)`:
1. **`dueDate`:** `CivilDate.fromParts(refYear, refMonth, min(dueDay, daysInMonth(refYear, refMonth)))` *(clamped para dias 29/30/31 sem date drift)*.
2. **Mês de fechamento:**
   - Se `dueDay > closingDay` (ex.: fecha `05`, vence `15`): fechamento ocorre no **mesmo mês** `(refYear, refMonth)`;
   - Se `dueDay <= closingDay` (ex.: fecha `20`, vence `05` ou fecha `25`, vence `05`): fechamento ocorre no **mês civil anterior** `(prevYear, prevMonth)`.
3. **`closingDate`:** `CivilDate.fromParts(closeYear, closeMonth, min(closingDay, daysInMonth(closeYear, closeMonth)))`.
4. **Determinação da Fatura Sugerida para `purchaseDate` (`PD-01`):**
   - Localiza o par `(closeYear, closeMonth)` onde `purchaseDate` se encontra:
     - Se `purchaseDate < closingDateOf(purchaseDate.year, purchaseDate.month)`: a compra entra na fatura que fecha nesse mês (`purchaseDate < closingDate`, padrão brasileiro de compra antes do corte);
     - Se `purchaseDate >= closingDateOf(purchaseDate.year, purchaseDate.month)` (incluindo compras exatamente no dia do fechamento — `PD-01` Opção A): a compra entra na fatura que fecha no mês seguinte!
   - A partir do mês de fechamento encontrado, deriva `(refYear, refMonth)` do vencimento (`+1 mês` se `dueDay <= closingDay`, ou `+0 mês` se `dueDay > closingDay`).
   - **Verificação:**
     - Cenário 03: `closingDay = 20`, `dueDay = 5`, `purchaseDate = 2026-01-28` (`>= 2026-01-20`) ➔ fecha em `2026-02-20` ➔ vence em **`2026-03-05`** (`reference = 2026-03`, DRE = março/2026)!
     - Cenário 02: `closingDay = 25`, `dueDay = 5`, `purchaseDate = 2026-11-10` (`< 2026-11-25`) ➔ fecha em `2026-11-25` ➔ vence em **`2026-12-05`** (`reference = 2026-12`) ➔ 6 parcelas de `2026-12` até `2027-05`!
5. **Flexibilidade para Compras Retroativas (`RF-044.1` + Diretriz PO):**
   - Se a fatura sugerida tiver `status IN ('CLOSED', 'PARTIALLY_PAID', 'ROLLED_OVER', 'PAID')` e o usuário não tiver especificado `targetInvoiceId` nem `allocationPolicy`:
     - Quando `allocationPolicy === 'NEXT_OPEN'` (padrão seguro sem alterar faturas já pagas/fechadas), avança sequencialmente mês a mês até a primeira fatura `OPEN`;
     - Quando o usuário envia `targetReferenceYear/Month` ou `targetInvoiceId` (qualquer fatura `OPEN`), respeita integralmente a escolha manual;
     - Se a fatura da data retroativa estiver apenas `CLOSED` (sem pagamentos e sem rolagem), a UI/API permite reabri-la antes ou informar facilmente!

### 3.3. Algoritmo 2 — Parcelamento Exato, Limite Disponível e Saldo Credor (`RF-045`, `RF-046`, `RF-051.3`)

1. **Parcelamento (`1` a `120`x):**
   - Usa `InstallmentSplitter.splitMinor(totalAmountMinor, installmentsCount)` (residual na 1ª parcela).
   - Se o usuário fornecer `customInstallmentsMinor[]`, valida `length === installmentsCount`, todos `> 0` e `SUM === totalAmountMinor`.
   - Para parcela $k \in [1..N]$: localiza/cria idempotentemente a fatura correspondente ao mês $(k - 1)$ após a fatura inicial (`INSERT INTO credit_card_invoices ... ON CONFLICT DO NOTHING`) e insere `PURCHASE_INSTALLMENT` com `dre_eligible = true` e `category_id` da compra.
2. **Totais de Cada Fatura $I$:**
   - `totalAmountMinor(I)` = $\sum_{x \in \text{ACTIVE items}(I)} x.\text{amount\_minor}$
   - `paidAmountMinor(I)` = $\sum_{p \in \text{COMPLETED payments}(I)} p.\text{amount\_minor}$
   - Se `I.status === 'ROLLED_OVER'`: `remainingAmountMinor(I) = 0n`, `creditBalanceMinor(I) = 0n` (saldo foi transferido para próxima fatura).
   - Senão, `net = totalAmountMinor(I) - paidAmountMinor(I)`:
     - Se `net >= 0n`: `remainingAmountMinor = net`, `creditBalanceMinor = 0n`;
     - Se `net < 0n`: `remainingAmountMinor = 0n`, `creditBalanceMinor = -net` (Saldo Credor a favor do titular).
3. **Limite Utilizado e Disponível (`ADR-016`):**
   $$\text{usedLimitMinor}(C) = \sum_{\substack{I \in \text{invoices}(C) \\ I.\text{status} \neq \text{'ROLLED\_OVER'}}} (\text{totalAmountMinor}(I) - \text{paidAmountMinor}(I))$$
   $$\text{availableLimitMinor}(C) = C.\text{credit\_limit\_minor} - \text{usedLimitMinor}(C)$$
   - Se `availableLimitMinor(C) < 0n`: emite `FinancialWarning` (`CREDIT_CARD_LIMIT_EXCEEDED`, `exceededByMinor = -availableLimitMinor(C)`) sem bloquear nenhuma operação!
4. **Fechamento com Saldo Credor (`RF-051.3`, Cenário 08):**
   - Ao fechar uma fatura cujo saldo líquido `net < 0n` (`creditBalance = -net > 0n`):
     - Insere item de transferência de saída na fatura atual: `CREDIT_CARRYOVER_TRANSFER`, `amount_minor = +creditBalance`, `dre_eligible = false`;
     - Cria/obtém a fatura `OPEN` do mês seguinte e insere: `CREDIT_CARRYOVER`, `amount_minor = -creditBalance`, `dre_eligible = false`;
     - Marca a fatura atual como `PAID` (zero pagamento bancário exigido, zero dupla dedução no DRE de julho e limite mantido exato!).

### 3.4. Algoritmo 3 — Encargos Sugeridos na Rolagem Parcial (`PD-03` Opção A, `RF-050`)

Dado `rolledPrincipalMinor` ($P = \text{remainingBeforeRollover} - \text{paidAmountMinor} > 0$) entre `currentInvoice.dueDate` e `nextInvoice.dueDate`:
- `days` = $\max(1, \text{nextDueDate.diffDays(currentDueDate)})$.
- Taxas cadastradas no cartão armazenadas com 6 casas decimais (`NUMERIC(9,6)`); convertidas para inteiro escalado `10^6` (ex.: `12.500000%` ➔ `12_500_000n`), dividindo por `100_000_000n` (`100 * 10^6`) via `divideBigIntRoundHalfUp`:
  - `fineMinor = divideBigIntRoundHalfUp(P * fineScaled, 100_000_000n)`
  - `interestMinor = divideBigIntRoundHalfUp(P * interestScaled * BigInt(days), 3_000_000_000n)` *(equivale a $P \times \%_{\text{mês}} \times \text{Dias}/30$)*
  - `iofAdditionalMinor = divideBigIntRoundHalfUp(P * iofAddScaled, 100_000_000n)`
  - `effectiveDays = BigInt(Math.min(days, 365))`
  - `iofDailyMinor = divideBigIntRoundHalfUp(P * iofDailyScaled * effectiveDays, 100_000_000n)`
- Na confirmação da rolagem, o usuário pode enviar os valores editados (`fineMinor`, `interestMinor`, `iofAdditionalMinor`, `iofDailyMinor` — inclusive zerando ou ajustando ao centavo):
  - Fatura atual recebe pagamento parcial `paidAmountMinor` (se informado no ato) e passa a `ROLLED_OVER` (`rolled_to_invoice_id = nextInvoice.id`);
  - `nextInvoice` (`rolled_from_invoice_id = currentInvoice.id`) recebe:
    1. `ROLLOVER_PRINCIPAL`: `amount_minor = P`, **`dre_eligible = false`** (neutro no DRE);
    2. `ROLLOVER_CHARGE` (quando `totalChargesMinor > 0n`): `amount_minor = totalChargesMinor`, **`dre_eligible = true`**, `category_id` = categoria `"Encargos e Juros de Cartão"` (`systemCode = 'CREDIT_CARD_CHARGES'`), `metadata` guardando os 4 componentes discriminados.

### 3.5. Algoritmo 4 — Integração com `Saldo Comprometido` (`PD-02` Opção A, `ADR-019`)

Em `BalanceSummaryService.computeContextSummaryInTx`:
- Para cada cartão do contexto (`status IN ('ACTIVE', 'BLOCKED', 'CANCELLED')`):
  - Seleciona faturas com `remainingAmountMinor > 0n`:
    1. Todas com `status IN ('CLOSED', 'PARTIALLY_PAID')`;
    2. Todas com `status = 'OPEN'` e `closing_date < today` (ciclos vencidos ainda não fechados manualmente pelo usuário);
    3. A **primeira** fatura com `status = 'OPEN'` e `closing_date >= today` (ordenada por `closing_date ASC LIMIT 1` — fatura aberta do ciclo em curso).
  - Converte cada `remainingAmountMinor` para a moeda de visualização e passa para `computeFourBalances(..., creditCardInvoices)` somando em `committedBalanceMinor` e `committedCount`.
- Faturas `OPEN` posteriores (parcelas futuras 2/N..N/N) **não** compõem o `Saldo Comprometido` imediato (`PD-02`).

---

## 4. Modelo de Dados Relacional (PostgreSQL 18 + Drizzle ORM + RLS)

### 4.1. Diagrama Entidade-Relacionamento da Etapa 5

```mermaid
erDiagram
    financial_contexts ||--o{ credit_cards : "possui cartoes"
    financial_accounts ||--o{ credit_cards : "conta padrao pagamento"
    currencies ||--o{ credit_cards : "moeda principal"

    credit_cards ||--o{ credit_card_purchases : "registra compras"
    categories ||--o{ credit_card_purchases : "classifica despesa"
    exchange_rates ||--o{ credit_card_purchases : "cotacao internacional"

    credit_cards ||--o{ credit_card_invoices : "consolida faturas"
    credit_card_invoices ||--o{ credit_card_invoice_items : "contem itens"
    credit_card_purchases ||--o{ credit_card_invoice_items : "parcelas e ajustes"

    credit_card_invoices ||--o{ credit_card_payments : "recebe pagamentos"
    financial_accounts ||--o{ credit_card_payments : "debita conta"
    ledger_movements ||--o| credit_card_payments : "INVOICE_PAYMENT"
    financial_reserves ||--o{ credit_card_payments : "uso opcional PD-06"
    reserve_movements ||--o| credit_card_payments : "INVOICE_UTILIZATION"
```

### 4.2. Especificação das Tabelas (`apps/api/drizzle/0004_credit_cards_stage5.sql`)

| Tabela | Colunas e Tipos PostgreSQL / Drizzle | Constraints, Chaves Compostas e Índices |
| :--- | :--- | :--- |
| **`credit_cards`** | `id UUID PK`, `organization_id UUID NOT NULL`, `context_id UUID NOT NULL`, `name TEXT NOT NULL`, `issuer TEXT`, `holder_name TEXT`, `last_four_digits CHAR(4)`, `currency_code CHAR(3) NOT NULL FK->currencies`, `credit_limit_minor BIGINT NOT NULL`, `closing_day SMALLINT NOT NULL`, `due_day SMALLINT NOT NULL`, `default_payment_account_id UUID`, `default_monthly_interest_rate NUMERIC(9,6) NOT NULL DEFAULT 0`, `default_fine_rate NUMERIC(9,6) NOT NULL DEFAULT 0`, `default_iof_daily_rate NUMERIC(9,6) NOT NULL DEFAULT 0`, `default_iof_additional_rate NUMERIC(9,6) NOT NULL DEFAULT 0`, `status TEXT NOT NULL DEFAULT 'ACTIVE'`, `created_by_user_id UUID NOT NULL FK->users`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ` | `UNIQUE (id, organization_id, context_id)`; `UNIQUE (id, organization_id)`; FK composta `(context_id, organization_id) -> financial_contexts`; FK composta `(default_payment_account_id, organization_id, context_id) -> financial_accounts`; `CHECK (credit_limit_minor >= 0)`; `CHECK (closing_day BETWEEN 1 AND 31 AND due_day BETWEEN 1 AND 31)`; `CHECK (status IN ('ACTIVE','BLOCKED','CANCELLED'))`; `UNIQUE INDEX ccards_active_name_uq ON (organization_id, context_id, lower(name)) WHERE status IN ('ACTIVE','BLOCKED')` |
| **`credit_card_invoices`** | `id UUID PK`, `organization_id UUID NOT NULL`, `context_id UUID NOT NULL`, `credit_card_id UUID NOT NULL`, `reference_year INT NOT NULL`, `reference_month SMALLINT NOT NULL`, `closing_date DATE NOT NULL`, `due_date DATE NOT NULL`, `currency_code CHAR(3) NOT NULL FK->currencies`, `status TEXT NOT NULL DEFAULT 'OPEN'`, `closed_at TIMESTAMPTZ`, `rolled_from_invoice_id UUID`, `rolled_to_invoice_id UUID`, `paid_at TIMESTAMPTZ`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ` | `UNIQUE (id, organization_id, context_id)`; `UNIQUE (id, organization_id)`; `UNIQUE (credit_card_id, reference_year, reference_month)`; FK composta `(credit_card_id, organization_id, context_id) -> credit_cards`; `CHECK (reference_month BETWEEN 1 AND 12)`; `CHECK (due_date >= closing_date)`; `CHECK (status IN ('OPEN','CLOSED','PARTIALLY_PAID','ROLLED_OVER','PAID'))`; `INDEX cc_inv_ctx_due_idx ON (organization_id, context_id, due_date, status)` |
| **`credit_card_purchases`** | `id UUID PK`, `organization_id UUID NOT NULL`, `context_id UUID NOT NULL`, `credit_card_id UUID NOT NULL`, `category_id UUID NOT NULL`, `subcategory_id UUID`, `description TEXT NOT NULL`, `notes TEXT`, `purchase_date DATE NOT NULL`, `currency_code CHAR(3) NOT NULL FK->currencies`, `total_amount_minor BIGINT NOT NULL`, `original_amount_minor BIGINT NOT NULL`, `original_currency_code CHAR(3) NOT NULL FK->currencies`, `initial_exchange_rate NUMERIC(18,8) NOT NULL DEFAULT 1`, `exchange_rate_id UUID FK->exchange_rates`, `is_international BOOLEAN NOT NULL DEFAULT false`, `installments_count INT NOT NULL DEFAULT 1`, `status TEXT NOT NULL DEFAULT 'ACTIVE'`, `cancelled_at TIMESTAMPTZ`, `cancelled_by_user_id UUID FK->users`, `cancellation_reason TEXT`, `created_by_user_id UUID NOT NULL FK->users`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ` | `UNIQUE (id, organization_id, context_id)`; `UNIQUE (id, organization_id)`; FKs compostas para `credit_cards` e `categories`; `CHECK (total_amount_minor > 0 AND original_amount_minor > 0 AND initial_exchange_rate > 0)`; `CHECK (installments_count BETWEEN 1 AND 120)`; `CHECK (status IN ('ACTIVE','CANCELLED'))`; `INDEX cc_purch_card_date_idx ON (organization_id, credit_card_id, purchase_date DESC)` |
| **`credit_card_invoice_items`** | `id UUID PK`, `organization_id UUID NOT NULL`, `context_id UUID NOT NULL`, `credit_card_id UUID NOT NULL`, `invoice_id UUID NOT NULL`, `purchase_id UUID`, `item_type TEXT NOT NULL`, `installment_no INT`, `total_installments INT`, `description TEXT NOT NULL`, `amount_minor BIGINT NOT NULL`, `currency_code CHAR(3) NOT NULL FK->currencies`, `category_id UUID`, `subcategory_id UUID`, `occurred_date DATE NOT NULL`, `dre_eligible BOOLEAN NOT NULL`, `metadata JSONB NOT NULL DEFAULT '{}'::jsonb`, `status TEXT NOT NULL DEFAULT 'ACTIVE'`, `created_by_user_id UUID NOT NULL FK->users`, `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ` | `UNIQUE (id, organization_id)`; FKs compostas para `credit_cards`, `credit_card_invoices`, `credit_card_purchases` e `categories`; `CHECK (amount_minor <> 0)`; `CHECK (item_type IN ('PURCHASE_INSTALLMENT','FX_ADJUSTMENT','ROLLOVER_PRINCIPAL','ROLLOVER_CHARGE','REFUND','ANTICIPATION_DISCOUNT','CREDIT_CARRYOVER','CREDIT_CARRYOVER_TRANSFER'))`; `CHECK (status IN ('ACTIVE','CANCELLED'))`; `UNIQUE INDEX cc_items_inst_idemp_uq ON (purchase_id, installment_no) WHERE purchase_id IS NOT NULL AND item_type = 'PURCHASE_INSTALLMENT' AND status = 'ACTIVE'`; `INDEX cc_items_invoice_idx ON (organization_id, invoice_id, status)`; `INDEX cc_items_card_active_idx ON (organization_id, credit_card_id, status)` |
| **`credit_card_payments`** | `id UUID PK`, `organization_id UUID NOT NULL`, `context_id UUID NOT NULL`, `credit_card_id UUID NOT NULL`, `invoice_id UUID NOT NULL`, `account_id UUID NOT NULL`, `ledger_movement_id UUID NOT NULL`, `reserve_id UUID`, `reserve_movement_id UUID`, `amount_minor BIGINT NOT NULL`, `currency_code CHAR(3) NOT NULL FK->currencies`, `payment_date DATE NOT NULL`, `payment_kind TEXT NOT NULL`, `notes TEXT`, `status TEXT NOT NULL DEFAULT 'COMPLETED'`, `reversed_at TIMESTAMPTZ`, `reversed_by_user_id UUID FK->users`, `reversal_reason TEXT`, `created_by_user_id UUID NOT NULL FK->users`, `created_at TIMESTAMPTZ` | `UNIQUE (id, organization_id)`; FKs compostas para `credit_cards`, `credit_card_invoices`, `financial_accounts`, `ledger_movements`, `financial_reserves` e `reserve_movements`; `CHECK (amount_minor > 0)`; `CHECK (payment_kind IN ('FULL','PARTIAL','ADVANCE'))`; `CHECK (status IN ('COMPLETED','REVERSED'))`; `INDEX cc_pay_inv_idx ON (organization_id, invoice_id, status)` |

#### Extensões em Tabelas Existentes (`0004_credit_cards_stage5.sql`)
1. **`ledger_movements`:**
   ```sql
   ALTER TABLE ledger_movements
     ADD CONSTRAINT ledger_cc_payment_fk
       FOREIGN KEY (credit_card_payment_id, organization_id)
       REFERENCES credit_card_payments(id, organization_id);
   ```
   *(Nota: `credit_card_payment_id` já existe na tabela e é preenchido no momento do pagamento ou inserido antes/em deferrable ou atualizando após insert? Atenção: como `ledger_movements` possui trigger append-only que impede atualizar `credit_card_payment_id` depois do INSERT, deve-se inserir `credit_card_payments` ou `ledger_movements` na ordem certa! Como `credit_card_payments.ledger_movement_id` aponta para `ledger_movements` e `ledger_movements.credit_card_payment_id` aponta para `credit_card_payments`, definir `ledger_cc_payment_fk` como `DEFERRABLE INITIALLY DEFERRED` — ou armazenar o vínculo em apenas `credit_card_payments.ledger_movement_id` e preencher `ledger_movements.credit_card_payment_id` com `DEFERRABLE INITIALLY DEFERRED` — permite inserir ambos na mesma transação sem `UPDATE` em `ledger_movements`! **Excelente detalhe técnico!**)*
2. **`reserve_movements` (`PD-06`):**
   - Adiciona coluna `linked_credit_card_payment_id UUID` (sem `NOT NULL`, FK composta `DEFERRABLE INITIALLY DEFERRED` para `credit_card_payments(id, organization_id)`);
   - Atualiza `CHECK` de `movement_type` e `direction` para incluir `('INVOICE_UTILIZATION', 'OUT')`;
   - Atualiza `prevent_reserve_movement_mutation()` para também tornar `linked_credit_card_payment_id` imutável.
3. **RLS Fail-Closed (`ADR-002`) e Grants `finance_app`:**
   - `ENABLE ROW LEVEL SECURITY` e `FORCE ROW LEVEL SECURITY` em todas as 5 novas tabelas (`organization_id = app_current_org_id()`);
   - `GRANT SELECT, INSERT, UPDATE, DELETE` (exceto `credit_card_payments` com `REVOKE DELETE` — histórico de pagamentos corrigido via estorno) para `finance_app`.

---

## 5. Fluxos Transacionais Atômicos (`UnitOfWork` + RLS)

### 5.1. Compra Parcelada ou Internacional (`POST /credit-cards/:cardId/purchases`)

```mermaid
sequenceDiagram
    actor User as Operador ou Gestor
    participant Api as CreditRoutes (Hono)
    participant Svc as CreditCardService
    participant Cur as CurrencyService
    participant UoW as UnitOfWork (RLS)
    participant Pg as PostgreSQL 18

    User->>Api: POST /credit-cards/:cardId/purchases (Idempotency-Key)
    Api->>Svc: createPurchase(orgId, userId, cardId, input)
    Svc->>UoW: withTenant(orgId, userId)
    Svc->>Pg: Authz(card:purchase) + SELECT credit_cards FOR UPDATE
    alt card.status != ACTIVE
        Svc-->>User: 422 CREDIT_CARD_BLOCKED_OR_CANCELLED
    end
    opt originalCurrencyCode != card.currencyCode
        Svc->>Cur: Resolve cotacao PTAX/Frankfurter em purchaseDate (ou usa customRate/customConverted)
    end
    Svc->>Svc: Resolve fatura inicial (targetInvoiceId manual ou auto closingDay PD-01)
    Svc->>Svc: InstallmentSplitter.splitMinor(totalAmountMinor, installmentsCount)
    loop k = 1..installmentsCount
        Svc->>Pg: Garante fatura (OPEN) para mes (k-1) e insere PURCHASE_INSTALLMENT (dre_eligible=true)
    end
    Svc->>Pg: Recalcula limite usado; se excedido gera warning CREDIT_CARD_LIMIT_EXCEEDED
    Svc->>Pg: INSERT audit_logs (CREDIT_CARD_PURCHASE_CREATED)
    UoW->>Pg: COMMIT
    Svc-->>User: 201 { purchase, items, card, meta.warnings }
```

### 5.2. Pagamento Integral / com Reserva (`PD-06`) e Rolagem Parcial (`PD-03`, `RF-049`, `RF-050`)

```mermaid
sequenceDiagram
    actor User as Gestor Financeiro
    participant Svc as InvoiceService
    participant Led as LedgerService
    participant Res as ReserveService
    participant Det as UncoveredReserveEvaluator
    participant Pg as PostgreSQL 18

    User->>Svc: POST /credit-card-invoices/:invoiceId/rollover
    Svc->>Pg: BEGIN + SET LOCAL + Authz(card:pay_invoice [+ reserve:manage se usar reserva])
    Svc->>Pg: SELECT invoice FOR UPDATE + valida status em CLOSED/PARTIALLY_PAID/OPEN
    opt paidAmountMinor > 0
        Svc->>Led: Insere ledger_movement (INVOICE_PAYMENT, OUT, credit_card_payment_id)
        opt reserveId informado (PD-06)
            Svc->>Res: Insere reserve_movement (INVOICE_UTILIZATION, OUT, linked_credit_card_payment_id)
        end
        Svc->>Pg: Insere credit_card_payments (COMPLETED)
    end
    Svc->>Pg: Calcula principal = remainingBefore - paidAmountMinor
    Svc->>Pg: Atualiza fatura atual status = ROLLED_OVER (rolled_to_invoice_id = nextInvoice.id)
    Svc->>Pg: Garante fatura mes seguinte (rolled_from_invoice_id = current.id)
    Svc->>Pg: Insere ROLLOVER_PRINCIPAL (dre_eligible = false) na fatura seguinte
    opt totalChargesMinor > 0 (juros/multa/IOF editaveis)
        Svc->>Pg: Insere ROLLOVER_CHARGE (dre_eligible = true, cat CREDIT_CARD_CHARGES) na fatura seguinte
    end
    Svc->>Det: Avalia cobertura Reserva Descoberta (meta.warnings)
    Svc->>Pg: INSERT audit_logs (INVOICE_ROLLED_OVER)
    Svc->>Pg: COMMIT
    Svc-->>User: 200 { rolledInvoice, nextInvoice, payment, meta.warnings }
```

---

## 6. Contratos de API HTTP/JSON (`packages/contracts/src/cards.ts`)

Todos os valores monetários trafegam como `amountMinor: integer` (`SafeInt`, zero ponto flutuante) + `currencyCode`, datas civis `"YYYY-MM-DD"`, e respostas no envelope `{ data, meta: { requestId, warnings } }`.

### 6.1. Novos `ErrorCode` e `FinancialWarningCode`
- **`packages/contracts/src/common/errors.ts`:** `CREDIT_CARD_BLOCKED_OR_CANCELLED`, `INVOICE_IMMUTABLE_STATE`, `INVOICE_PAYMENT_EXCEEDS_DUE`, `INVOICE_ALREADY_ROLLED_OVER`, `INVOICE_CANNOT_REOPEN`, `INSTALLMENT_NOT_ANTICIPATABLE`.
- **`packages/contracts/src/common/envelope.ts`:** `CREDIT_CARD_LIMIT_EXCEEDED`.

### 6.2. Inventário Completo de Endpoints (`/api/v1`)

#### Gestão de Cartões (`/credit-cards`)
| Método e Rota | Permissão | Payload Request / Query | Resposta `2xx` e Regras |
| :--- | :--- | :--- | :--- |
| `GET /contexts/:contextId/credit-cards` | `card:read` | `?includeCancelled=false` | `200`: Lista de `CreditCardDto` com `usedLimitMinor`, `availableLimitMinor`, `isLimitExceeded`, `currentInvoiceSummary`. |
| `POST /contexts/:contextId/credit-cards` | `card:manage` | `{ name, issuer?, holderName?, lastFourDigits?, currencyCode?, creditLimitMinor, closingDay, dueDay, defaultPaymentAccountId?, defaultMonthlyInterestRate?, defaultFineRate?, defaultIofDailyRate?, defaultIofAdditionalRate? }` | `201`: Cria cartão (`ACTIVE`). |
| `GET /credit-cards/:cardId` | `card:read` | — | `200`: Detalhes do cartão + faturas recentes/futuras. Retorna `404` uniforme + log de segurança se de outro tenant (Cenário 10). |
| `PATCH /credit-cards/:cardId` | `card:manage` | `{ name?, issuer?, holderName?, lastFourDigits?, creditLimitMinor?, closingDay?, dueDay?, defaultPaymentAccountId?, defaultMonthlyInterestRate?, defaultFineRate?, defaultIofDailyRate?, defaultIofAdditionalRate? }` | `200`: Atualiza parâmetros; alterações de `closingDay`/`dueDay` afetam somente faturas futuras ainda `OPEN` não consolidadas (`RF-043.2`). |
| `POST /credit-cards/:cardId/status` | `card:manage` | `{ status: 'ACTIVE'\|'BLOCKED'\|'CANCELLED' }` | `200`: Bloqueia, desbloqueia ou cancela (permitido mesmo com faturas/parcelas abertas — `PD-05`). |

#### Compras, Parcelamentos, Estornos e Antecipações (`/credit-cards/:cardId/purchases`, `/credit-card-purchases`)
| Método e Rota | Permissão | Payload Request / Query | Resposta `2xx` e Regras |
| :--- | :--- | :--- | :--- |
| `GET /credit-cards/:cardId/resolve-target-invoice` | `card:purchase` / `card:read` | `?purchaseDate=YYYY-MM-DD` | `200`: Retorna fatura sugerida pela regra de corte (`PD-01`) + lista de faturas `OPEN` disponíveis para seleção manual. |
| `GET /credit-cards/:cardId/purchases` | `card:read` | `?from=&to=&categoryId=&invoiceId=&includeCancelled=false&page=&pageSize=` | `200`: Lista paginada de `CreditCardPurchaseDto` preservando moeda original e taxa cambial inicial. |
| `POST /credit-cards/:cardId/purchases` | `card:purchase` | `{ description, originalAmountMinor, originalCurrencyCode?, customExchangeRate?, convertedTotalAmountMinor?, installmentsCount: 1..120, customInstallmentsMinor?, purchaseDate, categoryId, subcategoryId?, targetInvoiceId?, targetReferenceYear?, targetReferenceMonth?, notes? }` *(suporta `Idempotency-Key`)* | `201`: Registra compra (retroativa ou atual), gera `1..N` parcelas sem dízimas (`InstallmentSplitter`, residual na 1ª), emite `CREDIT_CARD_LIMIT_EXCEEDED` em `meta.warnings` se exceder limite (`PD-05`). |
| `POST /credit-card-purchases/:purchaseId/cancel` | `card:manage` | `{ reason }` | `200`: Cancela compra cujas parcelas estejam somente em faturas `OPEN` sem pagamentos (`RF-044.2`). |
| `POST /credit-card-purchases/:purchaseId/refund` | `card:manage` | `{ amountMinor?, targetInvoiceId?, refundDate, reason }` | `201`: Estorna compra total ou parcialmente (`RF-051.1`): cancela parcelas em faturas `OPEN` ou lança item `REFUND` negativo na fatura aberta vigente quando a fatura original já estiver `CLOSED`/`PAID`. |
| `POST /credit-card-purchases/:purchaseId/anticipate` | `card:manage` | `{ installmentNos: number[], targetInvoiceId, discountMinor?, notes? }` | `200`: Move parcelas futuras selecionadas (`OPEN`) para `targetInvoiceId` e lança `ANTICIPATION_DISCOUNT` negativo se `discountMinor > 0`, recompondo limite e ajustando DRE (`RF-052`, Cenário 07). |

#### Faturas, Conferência Cambial, Pagamentos e Rolagem (`/credit-card-invoices`)
| Método e Rota | Permissão | Payload Request / Query | Resposta `2xx` e Regras |
| :--- | :--- | :--- | :--- |
| `GET /credit-cards/:cardId/invoices` | `card:read` | `?fromYearMonth=&toYearMonth=` | `200`: Lista faturas passadas, atual e futuras (`OPEN` até último parcelamento) com `totalAmountMinor`, `paidAmountMinor`, `remainingAmountMinor`, `creditBalanceMinor`, `effectiveStatus`. |
| `GET /credit-card-invoices/:invoiceId` | `card:read` | — | `200`: Detalhe da fatura, todos os itens discriminados (indicando `dreEligible` / `neutro no DRE`), resumo de compras internacionais e pagamentos efetuados. |
| `POST /credit-card-invoices/:invoiceId/close` | `card:manage` | `{ fxAdjustments?: [{ purchaseId, finalCardAmountMinor }] }` | `200`: Aplica eventuais ajustes cambiais (`PD-04`), fecha fatura (`CLOSED`), transporta eventual saldo credor (`CREDIT_CARRYOVER`) para a fatura seguinte (`PAID` se credora — Cenário 08) e garante abertura da próxima fatura. |
| `POST /credit-card-invoices/:invoiceId/reopen` | `card:manage` | `{ reason? }` | `200`: Reabre fatura `CLOSED` sem pagamentos e sem rolagem (`422 INVOICE_CANNOT_REOPEN` se já paga/rolada), facilitando lançamentos retroativos (Diretriz PO). |
| `POST /credit-card-invoices/:invoiceId/fx-reconciliation` | `card:manage` / `card:pay_invoice` | `{ items: [{ purchaseId, finalCardAmountMinor, notes? }] }` | `200`: Registra/atualiza conferência cambial de compras internacionais gerando `FX_ADJUSTMENT` (`dre_eligible = true`) sem alterar `originalAmountMinor` (`PD-04`, Cenário 04). |
| `POST /credit-card-invoices/:invoiceId/credits` | `card:manage` | `{ description, amountMinor, categoryId, occurredDate, notes? }` | `201`: Lança crédito/reembolso avulso (`REFUND`, negativo) na fatura `OPEN` (`RF-051.2`). |
| `POST /credit-card-invoices/:invoiceId/pay` | `card:pay_invoice` (+ `reserve:manage` se usar reserva) | `{ accountId, amountMinor, paymentDate, reserveId?, notes? }` *(suporta `Idempotency-Key`)* | `201`: Liquida fatura integral, parcial (`PARTIALLY_PAID`) ou antecipada (`ADVANCE`) via `INVOICE_PAYMENT` (e `INVOICE_UTILIZATION` se `reserveId` informado — `PD-06`), sem duplicar despesa no DRE e avaliando `Reserva Descoberta`. |
| `POST /credit-card-invoices/:invoiceId/rollover-preview` | `card:pay_invoice` | `{ paidAmountMinor?: number, paymentDate? }` | `200`: Calcula `rolledPrincipalMinor`, `daysBetweenDueDates` e sugestão discriminada de `fineMinor`, `interestMinor`, `iofAdditionalMinor`, `iofDailyMinor` pelas taxas do cartão (`PD-03`). |
| `POST /credit-card-invoices/:invoiceId/rollover` | `card:pay_invoice` (+ `reserve:manage` se usar reserva) | `{ accountId?, paidAmountMinor: >= 0, paymentDate, reserveId?, fineMinor, interestMinor, iofAdditionalMinor, iofDailyMinor, notes? }` *(suporta `Idempotency-Key`)* | `200`: Debita eventual pagamento parcial, marca fatura como `ROLLED_OVER`, cria `ROLLOVER_PRINCIPAL` (`dre_eligible = false`) e `ROLLOVER_CHARGE` (`dre_eligible = true`) na fatura seguinte (`RF-050`, Cenário 06). |
| `POST /credit-card-payments/:paymentId/reverse` | `card:pay_invoice` | `{ reason }` | `200`: Estorna pagamento via `REVERSAL` em `ledger_movements` (e `reserve_movements` se pago com reserva), restaurando saldo pendente da fatura. |

---

## 7. Linguagem Humana, Desempenho e Critérios de Verificação

1. **Linguagem 100% Humana (`RF-072` / [humanizeError.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/errors/humanizeError.ts)):**
   - Todos os estados (`Aberta`, `Fechada`, `Parcialmente paga`, `Rolada`, `Paga`, `Atrasada`), tipos de itens (`Compra à vista`, `Parcela X/N`, `Principal rolado da fatura anterior`, `Encargos de rolagem`, `Ajuste cambial`, `Desconto por antecipação`, `Estorno / Crédito`, `Saldo credor anterior`), alertas e novos `ErrorCode`s serão mapeados exclusivamente para português claro.
2. **Desempenho (`RNF-038` < 400 ms / < 1s para 120x):**
   - Compras de até 120 parcelas executam inserção em lote (*bulk insert*) tanto para criação idempotente das faturas futuras (`ON CONFLICT DO NOTHING`) quanto para os 120 itens em `credit_card_invoice_items`.
3. **Plano de Implementação e Gates (Etapa 5):**
   - **Fase 5A — Contratos, Domínio Puro e Migração RLS:** `packages/contracts/src/cards.ts`, `0004_credit_cards_stage5.sql`, `invoice-cycle-resolver.ts`, `card-limit-calculator.ts`, `rollover-calculator.ts`, `invoice-totals.ts` + testes unitários puros.
   - **Fase 5B — Serviços Transacionais e Integrações:** `CreditCardService`, `InvoiceService`, extensão em `LedgerService`, `ReserveService` (`PD-06`), `BalanceSummaryService` (`PD-02`), `ProjectionEngine` e `AnnualCycleService` + suíte de integração PostgreSQL cobrindo **todos os 10 Cenários Gherkin** de [TASK-004-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-004-requirements.md) (incluindo IDOR, `Operador` e pagamento com reserva).
   - **Fase 5C — Proposta Visual (`DESIGN_PROPOSAL`) e Interface React:** Submissão de `docs/ui/TASK-004-design.md` ao PO antes da implementação em `apps/web/src/features/cards/`.

---

## 8. Pontos de Atenção para Aprovação do Product Owner

1. **Reabertura de Fatura Fechada Não Paga (`POST /credit-card-invoices/:id/reopen`):** Seguindo a diretriz de flexibilidade para lançamentos retroativos, faturas `CLOSED` sem nenhum pagamento nem rolagem podem ser reabertas em 1 clique para receber compras retroativas esquecidas antes do pagamento; faturas já `PAID` ou `ROLLED_OVER` permanecem protegidas e usam estorno/próxima fatura.
2. **Transporte Automático de Saldo Credor (`CREDIT_CARRYOVER`, `dre_eligible = false`):** Quando estornos superam compras em uma fatura fechada (Cenário 08), o saldo credor excedente quita a fatura atual sem pagamento bancário e abate automaticamente a fatura seguinte como item `dre_eligible = false`, impedindo dupla dedução do crédito no DRE do mês subsequente.
3. **Chaves Estrangeiras Compostas `DEFERRABLE` com `ledger_movements` e `reserve_movements`:** Garante rastreabilidade bidirecional no PostgreSQL mesmo mantendo ambas as tabelas de razão estritamente *append-only* (`triggers` preservados).

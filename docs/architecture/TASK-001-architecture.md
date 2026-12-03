# TASK-001 — Arquitetura Técnica da Plataforma de Gestão Financeira

- **ID da Demanda:** TASK-001
- **Produto:** SaaS de Gestão Financeira Multiempresa / Multicontexto
- **Status:** Proposta Arquitetural para Aprovação do PO
- **Data:** 2026-11-27
- **Responsável:** Solution Architect
- **Referências:**
  - Requisitos Aprovados: [TASK-001-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-001-requirements.md)
  - ADRs Formais: [TASK-001-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-001-adr.md)
  - Controle da Tarefa: [TASK-001.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-001.md)
  - Especificação Original: [Especificação-do-projeto.md](file:///home/capgestec/projetos/Controle_Financeiro/Especificação-do-projeto.md) e [PROMPT.md](file:///home/capgestec/projetos/Controle_Financeiro/PROMPT.md)

---

## 1. Visão Geral da Arquitetura e Premissas de Plataforma

### 1.1. Contexto Atual do Repositório
Na inspeção inicial do workspace foram identificados:
- Ambiente Nix ([flake.nix](file:///home/capgestec/projetos/Controle_Financeiro/flake.nix)) provisionando `deno 2.9.8` (TypeScript 6.0.3 / V8 15.0), `postgresql 18.7` e `python3`.
- Skeleton mínimo em [deno.json](file:///home/capgestec/projetos/Controle_Financeiro/deno.json) e [src/main.ts](file:///home/capgestec/projetos/Controle_Financeiro/src/main.ts), sem código de negócio ou banco implementado ainda.

Na transição para o **Marco 1 (Etapas 1 e 2)**, o skeleton atual será promovido a um **Monorepo Workspace** mantendo compatibilidade com o `flake.nix` local e pronto para containerização via **Docker + NGINX** sob `.gamass.com.br`.

### 1.2. Arquitetura Lógica e de Implantação

```mermaid
flowchart LR
    Browser["Navegador Web (React SPA)"] -->|HTTPS / .gamass.com.br| Nginx["NGINX Reverse Proxy"]
    Nginx -->|"/ (Static Assets)"| WebAssets["Build Vite + React"]
    Nginx -->|"/api/v1/*"| Api["Backend Deno 2 + Hono"]

    subgraph ApiRuntime["Backend Modular DDD (apps/api)"]
        direction TB
        Http["Interface HTTP (Hono + Zod)"]
        App["Aplicacao (UseCases + UnitOfWork + RBAC)"]
        Domain["Dominio (Entidades + Money + Invariantes)"]
        Infra["Infraestrutura (Drizzle + Adapters)"]
        Http --> App
        App --> Domain
        App --> Infra
        Infra --> Domain
    end

    Api --> ApiRuntime
    Infra -->|"Role finance_app (RLS + SET LOCAL)"| Pg[("PostgreSQL 18")]
    Infra -->|"Cotacoes BRL"| Bcb["API PTAX Banco Central"]
    Infra -->|"Cotacoes Globais"| Frank["API Frankfurter BCE"]
    Infra -->|"Convites e Reset"| Smtp["Servidor SMTP"]
    Infra -->|"Comprovantes por Org"| Storage["Storage Local / S3"]
```

### 1.3. Escopo de Entrega por Marco
Seguindo a decisão PO #14 (PD-08):
- **Marco 1 (Foco Imediato de Implementação — Etapas 1 e 2 + Núcleo Multimoeda):**
  - **Etapa 1 (Fundação):** Organizações, Usuários multi-organização (PD-07), Autenticação própria (Argon2id + JWT + Refresh Rotation), Permissões granulares por contexto, Contextos financeiros, Categorias/Subcategorias, Trilha de Auditoria imutável e Núcleo Multimoeda (PTAX/BCB + Frankfurter + Conversor).
  - **Etapa 2 (Núcleo Financeiro):** Contas financeiras (com flag `is_liquid`), Saldos derivados, Receitas/Despesas (Planejado vs. Realizado independente), Liquidação total/parcial, Estorno/Cancelamento auditável, Anexos, Transferências intra/intercontexto (neutras, descrição obrigatória em intercontexto), Extrato filtrado e Conciliação bancária auditável (Operacional vs. Patrimonial Neutro).
- **Marco 2 (Blueprint Estrutural Definido Agora; Implementação Subsequente — Etapas 3 a 6):**
  - **Etapa 3:** Recorrências idempotentes, Ciclos anuais com fechamento e sugestões explicáveis, Compromissos limitados e Simulações What-If isoladas.
  - **Etapa 4:** Reservas financeiras, Aportes/Utilizações sem dupla contagem, Diferenciação dos 4 saldos e Alerta de Reserva Descoberta em 2 níveis.
  - **Etapa 5:** Cartões de crédito, Parcelamento exato sem dízimas (residual na 1ª parcela), Faturas com impacto no DRE no mês de vencimento e Pagamento parcial com rolagem e encargos.
  - **Etapa 6:** Dashboard executivo, Fluxo de caixa, DRE gerencial completo, Relatórios comparativos multicontexto/multiciclo e Exportação CSV/PDF.
- **Marco 3 (Fora de Escopo Atual — Etapa 7):** Planos SaaS, faturamento/assinaturas, importação OFX/CSV e migração Finansys.

---

## 2. Estrutura do Monorepo

```text
Controle_Financeiro/
├── deno.json                              # Workspace root ("./apps/api", "./packages/*") e tasks globais
├── package.json                           # Scripts auxiliares de build/test para apps/web (Vite)
├── flake.nix                              # DevShell (deno 2.9.8, postgresql 18.7, python3)
├── .env.example                           # Variáveis obrigatórias (DATABASE_URL, JWT_SECRET, SMTP_*, etc.)
├── docker/
│   ├── docker-compose.yml                 # postgres:18-alpine, api, nginx, pg_backup
│   ├── Dockerfile.api                     # Multi-stage Deno 2 -> runtime non-root
│   ├── Dockerfile.web                     # Build Vite -> artefatos estáticos
│   └── nginx/
│       └── default.conf                   # TLS/Headers segurança, SPA fallback e proxy /api -> api:8000
├── packages/
│   ├── money/                             # TS puro (zero dependência de runtime Deno ou DOM)
│   │   ├── deno.json
│   │   └── src/
│   │       ├── currency.ts                # Catálogo ISO-4217 (BRL, USD, EUR, GBP, JPY, etc.) e minor_units
│   │       ├── money.ts                   # Value Object Money (BigInt minorUnits + CurrencyCode + ROUND_HALF_UP)
│   │       ├── fx.ts                      # Conversão determinística com taxa scale 10^8
│   │       ├── installment-splitter.ts    # Rateio sem dízimas: residual alocado na 1ª parcela (PD-05)
│   │       ├── civil-date.ts              # CivilDate ("YYYY-MM-DD") imune a timezone UTC (RNF-014)
│   │       └── index.ts
│   └── contracts/                         # Contratos compartilhados API <-> Web (Zod + Tipos)
│       ├── deno.json
│       └── src/
│           ├── common/                    # Paginação, ErrorCode enum, FinancialWarning, Envelope
│           ├── permissions.ts             # Catálogo extensível de permissões e templates de perfis
│           ├── auth.ts                    # Schemas Register, Login, Refresh, SwitchOrg, ResetPassword
│           ├── organization.ts            # Schemas Org, Members, Invites, Contexts, Categories
│           ├── ledger.ts                  # Schemas Accounts, Entries, Settlements, Transfers, Reconciliations
│           ├── currency.ts                # Schemas Currencies, ExchangeRates, ConvertRequest
│           ├── audit.ts                   # Schemas AuditLogQuery & DTO
│           └── index.ts
├── apps/
│   ├── api/                               # Backend Deno + Hono + Drizzle ORM
│   │   ├── deno.json
│   │   ├── drizzle.config.ts
│   │   ├── drizzle/                       # Migrações SQL versionadas + RLS + triggers + seeds moedas
│   │   └── src/
│   │       ├── main.ts                    # Bootstrap servidor HTTP, graceful shutdown, scheduler cotações
│   │       ├── app.ts                     # Composição Hono, middlewares globais e montagem de rotas /api/v1
│   │       ├── config/                    # Validação Zod de variáveis de ambiente
│   │       ├── shared/
│   │       │   ├── domain/                # Entity, AggregateRoot, EntityId (UUIDv7), DomainError
│   │       │   ├── application/           # UnitOfWork, TenantContext, SecurityContext, AuthorizationService
│   │       │   ├── db/                    # Pool postgres.js, Drizzle client, barrel schema.ts, RLS executor
│   │       │   └── http/                  # Middlewares (RequestId, Auth, TenantGuard, ErrorHandler, RateLimit)
│   │       └── modules/
│   │           ├── identity/              # Auth, Users, Organizations, Memberships, Invitations, RBAC
│   │           ├── organization/          # FinancialContexts, Categories
│   │           ├── ledger/                # FinancialAccounts, FinancialEntries, LedgerMovements, Transfers, Reconciliations
│   │           ├── currency/              # Currencies, ExchangeRates, BcbPtaxAdapter, FrankfurterAdapter
│   │           ├── audit/                 # AuditService (append-only) & SecurityEventRecorder
│   │           ├── planning/              # [Marco 2 - Etapa 3] Recurrences, AnnualCycles, Commitments, Simulations
│   │           ├── reserves/              # [Marco 2 - Etapa 4] Reserves, Allocations, UncoveredReserveDetector
│   │           ├── credit/                # [Marco 2 - Etapa 5] CreditCards, Purchases, Invoices, Rollover
│   │           └── reporting/             # [Marco 2 - Etapa 6] Dashboard, CashFlow, DRE, Comparisons, Exports
│   └── web/                               # Frontend React 19 + TypeScript + Vite
│       ├── package.json
│       ├── vite.config.ts                 # Aliases @finance/money e @finance/contracts -> ../../packages/*
│       ├── tsconfig.json
│       └── src/
│           ├── app/                       # Router, AuthProvider (JWT em memória), Org/Context Switcher
│           ├── shared/                    # Fetch client (single-flight refresh), UI primitives, Formatters
│           └── features/                  # Features alinhadas aos bounded contexts (auth, accounts, entries, etc.)
└── docs/
    ├── product/
    ├── architecture/
    ├── decisions/
    └── ui/
```

> **Nota de migração do repositório inicial:** Na primeira task de implementação, o atual `src/main.ts` e `deno.json` na raiz serão substituídos pela configuração de workspace acima e movidos para `apps/api/src/main.ts`, atualizando a task `"dev"` em `deno.json` para apontar ao workspace `apps/api`.

---

## 3. Arquitetura Modular DDD e Regra de Dependência

Cada módulo de negócio em `apps/api/src/modules/<modulo>/` segue uma separação estrita em quatro camadas, evitando abstrações vazias e mantendo regras financeiras puras no domínio:

```mermaid
flowchart TD
    Interface["Interface (interface/http/*.routes.ts)"]
    Application["Aplicacao (application/use-cases/*.ts e ports/*.ts)"]
    Domain["Dominio (domain/entities, value-objects, services, errors)"]
    Infra["Infraestrutura (infrastructure/schema.ts, repositories, adapters)"]

    Interface -->|"Valida payload Zod e extrai Auth/TenantContext"| Application
    Application -->|"Orquestra UnitOfWork, Autorizacao e Auditoria"| Domain
    Application -->|"Depende apenas de Ports tipados"| Application
    Infra -.->|"Implementa Ports com Drizzle + TenantTransaction"| Application
    Infra -->|"Mapeia rows para Entidades/VOs"| Domain
```

### 3.1. Responsabilidades por Camada

1. **Camada de Domínio (`domain/`):**
   - **Zero dependências** de Hono, Drizzle, HTTP, `process.env` ou banco de dados.
   - **Entidades & Agregados:** Encapsulam invariantes de estado e métodos de transição (ex.: `FinancialEntry.settlePartial(...)` impede liquidar entrada `CANCELLED` e preserva `plannedAmount` intacto).
   - **Value Objects:** `Money`, `CurrencyCode`, `CivilDate`, `ExchangeRate`, `EntityId` (UUIDv7), `PermissionSet`.
   - **Serviços de Domínio Puros:**
     - `InstallmentSplitter` (`packages/money`): rateio de parcelas com residual na 1ª parcela.
     - `BalanceCalculator`: derivação determinística de saldo em data de referência.
     - `ReconciliationDiffer`: cálculo de divergência e criação de movimento/entrada conforme modo (`OPERATIONAL` vs `PATRIMONIAL_NEUTRAL`).
     - `UncoveredReserveEvaluator` (Etapa 4): comparação em 2 níveis (conta vinculada + liquidez do contexto).
     - `InvoiceCycleResolver` & `InvoiceRolloverCalculator` (Etapa 5): determinação de fatura por data de fechamento e cálculo de saldo rolado + encargos sugeridos.
     - `CycleSuggestionEngine` (Etapa 3): heurística explicável por natureza da conta.

2. **Camada de Aplicação (`application/`):**
   - **Casos de Uso:** Um arquivo por operação de negócio (ex.: `CreateTransferUseCase`, `SettleEntryUseCase`, `ReconcileAccountUseCase`, `SwitchOrganizationUseCase`).
   - **Autorização Explícita (`AuthorizationPolicy`):** Verifica se o usuário autenticado possui vínculo `ACTIVE` na organização e a permissão granular requerida no `context_id` alvo (com passe livre integral garantido ao `OWNER` da organização conforme RF-021).
   - **Unit of Work (`UnitOfWork`):** Abre transação no PostgreSQL, injeta `SET LOCAL` para RLS, executa o Caso de Uso sobre repositórios vinculados ao `TenantTransaction`, registra trilha de auditoria e comita tudo atomicamente (RNF-005).

3. **Camada de Infraestrutura (`infrastructure/`):**
   - Schemas Drizzle (`schema.ts`) consolidados em `apps/api/src/shared/db/schema.ts` para o `drizzle-kit`.
   - Repositórios recebendo obrigatoriamente `TenantTransaction` no construtor/método (tornando impossível em TypeScript executar queries de domínio sem transação RLS ativa).
   - Adaptadores externos: `Argon2PasswordHasher`, `JwtTokenService`, `BcbPtaxRateProvider`, `FrankfurterRateProvider`, `SmtpMailerAdapter`, `LocalAttachmentStorage`.

4. **Camada de Interface (`interface/http/`):**
   - Rotas Hono tipadas com `@hono/zod-validator` consumindo DTOs de `packages/contracts`.
   - Nenhum cálculo financeiro ou regra de status reside em controladores HTTP.

---

## 4. Modelagem de Domínio e Regras de Integridade

### 4.1. Mapa de Agregados e Relacionamentos

```mermaid
classDiagram
    class Organization {
        +UUID id
        +String name
        +CurrencyCode baseCurrency
        +UUID ownerUserId
        +CommittedHorizonMode horizonMode
    }
    class User {
        +UUID id
        +Email email
        +String passwordHash
    }
    class OrganizationMembership {
        +UUID id
        +UUID organizationId
        +UUID userId
        +Role role
        +MembershipStatus status
    }
    class FinancialContext {
        +UUID id
        +UUID organizationId
        +String name
        +ContextType type
        +CurrencyCode defaultCurrency
    }
    class FinancialAccount {
        +UUID id
        +UUID contextId
        +AccountType type
        +CurrencyCode currency
        +Money initialBalance
        +Boolean isLiquid
        +AccountStatus status
    }
    class FinancialEntry {
        +UUID id
        +UUID contextId
        +EntryKind kind
        +Money plannedAmount
        +Money settledAmount
        +CivilDate competenceDate
        +CivilDate dueDate
        +EntryStatus status
        +Boolean dreEligible
    }
    class LedgerMovement {
        +UUID id
        +UUID accountId
        +MovementType type
        +Direction direction
        +Money amount
        +Money baseAmount
        +Decimal appliedExchangeRate
        +CivilDate movementDate
    }
    class Transfer {
        +UUID id
        +UUID sourceAccountId
        +UUID targetAccountId
        +Money sourceAmount
        +Money targetAmount
        +Decimal appliedExchangeRate
        +Boolean isIntercontext
        +String description
    }
    class BankReconciliation {
        +UUID id
        +UUID accountId
        +CivilDate referenceDate
        +Money calculatedBalance
        +Money reportedBalance
        +Money divergence
        +ReconciliationImpactMode impactMode
    }
    class Reserve {
        +UUID id
        +UUID contextId
        +UUID linkedAccountId
        +Money targetAmount
        +ReserveStatus status
    }
    class CreditCard {
        +UUID id
        +UUID contextId
        +Money creditLimit
        +Int closingDay
        +Int dueDay
    }
    class CreditCardInvoice {
        +UUID id
        +UUID creditCardId
        +CivilDate closingDate
        +CivilDate dueDate
        +InvoiceStatus status
    }

    User "1" --> "0..*" OrganizationMembership
    Organization "1" --> "1..*" OrganizationMembership
    Organization "1" --> "1..*" FinancialContext
    FinancialContext "1" --> "0..*" FinancialAccount
    FinancialContext "1" --> "0..*" FinancialEntry
    FinancialAccount "1" --> "0..*" LedgerMovement
    FinancialEntry "1" --> "0..*" LedgerMovement : settles
    Transfer "1" --> "2" LedgerMovement : atomic pair
    BankReconciliation "1" --> "0..1" LedgerMovement : adjusts
    FinancialContext "1" --> "0..*" Reserve
    FinancialContext "1" --> "0..*" CreditCard
    CreditCard "1" --> "0..*" CreditCardInvoice
```

### 4.2. Máquinas de Estado Financeiras

#### A. Ciclo de Vida de `FinancialEntry` (Receita / Despesa — RF-013, RF-014, RF-016)
> Nota de desenho: `ATRASADO` (`OVERDUE`) é um estado operacional **calculado em leitura/projeção** sempre que `status IN ('PENDING', 'PARTIALLY_SETTLED')` e `due_date < data_civil_atual_do_contexto`. Isso garante que contas vencidas na virada da meia-noite sejam imediatamente refletidas sem depender de jobs batch propensos a falhas.

```mermaid
stateDiagram-v2
    [*] --> PLANNED : Cadastro previsto (orcamento/recorrencia)
    [*] --> PENDING : Lancamento a pagar ou receber
    [*] --> SETTLED : Lancamento rapido ja liquidado

    PLANNED --> PENDING : Confirmacao como obrigacao pendente
    PLANNED --> CANCELLED : Cancelamento

    PENDING --> PARTIALLY_SETTLED : Liquidacao parcial (cria LedgerMovement)
    PENDING --> SETTLED : Liquidacao total (cria LedgerMovement)
    PENDING --> CANCELLED : Cancelamento sem movimentacao

    PARTIALLY_SETTLED --> SETTLED : Liquidacao do saldo restante
    PARTIALLY_SETTLED --> PENDING : Estorno da liquidacao parcial

    SETTLED --> PARTIALLY_SETTLED : Estorno parcial
    SETTLED --> PENDING : Estorno total (cria LedgerMovement REVERSAL)

    CANCELLED --> [*]
```

#### B. Ciclo de Vida de `CreditCardInvoice` (Fatura — Etapa 5 / RF-047, RF-050)

```mermaid
stateDiagram-v2
    [*] --> OPEN : Primeira compra ou abertura do ciclo
    OPEN --> CLOSED : Data de fechamento atingida
    CLOSED --> PAID : Pagamento integral (INVOICE_PAYMENT)
    CLOSED --> PARTIALLY_PAID : Pagamento parcial registrado
    PARTIALLY_PAID --> PAID : Quitacao do saldo restante no ciclo
    PARTIALLY_PAID --> ROLLED_OVER : Confirmacao de rolagem para fatura seguinte
    CLOSED --> OVERDUE : Vencimento ultrapassado sem quitacao
    OVERDUE --> PAID : Quitacao integral
    OVERDUE --> PARTIALLY_PAID : Pagamento parcial com atraso
    ROLLED_OVER --> [*]
    PAID --> [*]
```

### 4.3. Fórmulas Invariantes dos Saldos e DRE

1. **Saldo Derivado de Conta Bancária na Data $D$ (RF-011):**
   $$\text{SaldoConta}(D) = \text{initial\_balance\_minor} + \sum_{\substack{m \in \text{ledger\_movements} \\ m.\text{movement\_date} \le D}} \begin{cases} +m.\text{amount\_minor} & \text{se } m.\text{direction} = \text{IN} \\ -m.\text{amount\_minor} & \text{se } m.\text{direction} = \text{OUT} \end{cases}$$
   *(Obs.: Estornos inserem um registro `REVERSAL` com direção oposta e mesmo valor, anulando matematicamente o efeito líquido sem apagar histórico.)*

2. **Os Quatro Saldos do Contexto (RF-039, PD-01 Opção A, PD-02 Opção A):**
   - **Saldo Bancário:** $\sum \text{SaldoConta}(\text{hoje})$ de todas as contas `ACTIVE` do contexto (convertido para moeda de visualização se multimoeda).
   - **Saldo Reservado:** $\sum \text{SaldoReserva}$ de todas as reservas `ACTIVE` do contexto.
   - **Saldo Comprometido:** Soma de:
     - `financial_entries` (`EXPENSE`, `status IN ('PENDING', 'PARTIALLY_SETTLED')`) vencidas (`due_date < hoje`) + a vencer no horizonte configurado (`END_OF_MONTH` ou `NEXT_30_DAYS`): $\sum (\text{planned\_amount\_minor} - \text{settled\_amount\_minor})$ (limitado a `>= 0`).
     - Saldo em aberto (`total_amount - paid_amount`) de faturas `OPEN | CLOSED | PARTIALLY_PAID | OVERDUE` do ciclo corrente (quando Etapa 5 estiver ativa).
   - **Saldo Livre:** $\text{Saldo Bancário} - \text{Saldo Reservado} - \text{Saldo Comprometido}$.

3. **Detecção de Reserva Descoberta (RF-040, PD-02 Opção A):**
   - **Nível 1 (Conta Vinculada):** Para toda conta $A$ com reservas vinculadas, se $\text{SaldoConta}(A) < \sum \text{ReservasVinculadas}(A)$, emite alerta `UNCOVERED_RESERVE_ACCOUNT` com `deficitMinor = sumReserves - accountBalance`.
   - **Nível 2 (Liquidez do Contexto):** Se $\sum_{A.\text{is\_liquid}=\text{true}} \text{SaldoConta}(A) < \sum \text{TodasReservasAtivasContexto}$, emite alerta `UNCOVERED_RESERVE_CONTEXT` com `deficitMinor = totalReserved - liquidBankBalance`.
   - **Regra de ouro:** O alerta é **informativo e imediato** (retornado no `meta.warnings` das mutações e no resumo de saldos), **nunca bloqueando** o registro de uma despesa ou movimentação real já ocorrida.

4. **Regras de Competência do DRE Gerencial (PO #6, #7, #8, #10):**
   - **Entram no DRE:**
     - `financial_entries` elegíveis (`dre_eligible = true`) agrupados por mês de `competence_date` (e comparativo realizado pelo `settled_amount_minor` vs `planned_amount_minor`).
     - `bank_reconciliations` somente quando `impact_mode = 'OPERATIONAL'`.
     - `credit_card_invoice_items` com `dre_eligible = true` (`PURCHASE_INSTALLMENT`, `REFUND`, `ROLLOVER_CHARGE`), alocados obrigatoriamente ao **mês do `due_date` da fatura** (RF-048, RF-050).
   - **NUNCA entram no DRE:**
     - `transfers` (`TRANSFER_OUT` / `TRANSFER_IN`) intra ou intercontexto (RF-017, RF-018).
     - `reserve_movements` do tipo `CONTRIBUTION` ou `RETURN_TO_FREE` (RF-037, RF-038). *(Utilização em despesa contabiliza exclusivamente via `financial_entry` vinculada, uma única vez.)*
     - `credit_card_payments` (`INVOICE_PAYMENT`) (RF-049).
     - `credit_card_invoice_items` do tipo `ROLLOVER_PRINCIPAL` (`dre_eligible = false`) (RF-050).
     - `bank_reconciliations` com `impact_mode = 'PATRIMONIAL_NEUTRAL'` (PD-04).

---

## 5. Modelo de Dados Relacional (PostgreSQL 18 + Drizzle ORM + RLS)

### 5.1. Diagrama Entidade-Relacionamento Completo

```mermaid
erDiagram
    users ||--o{ refresh_tokens : "possui"
    users ||--o{ organization_memberships : "participa"
    organizations ||--o{ organization_memberships : "tem membros"
    organizations ||--o{ organization_invitations : "convida"
    organizations ||--o{ financial_contexts : "isola contextos"
    organizations ||--o{ audit_logs : "registra"
    currencies ||--o{ organizations : "moeda base"
    currencies ||--o{ exchange_rates : "cotacao"

    financial_contexts ||--o{ membership_context_permissions : "permissoes"
    organization_memberships ||--o{ membership_context_permissions : "concede"
    financial_contexts ||--o{ categories : "possui"
    categories ||--o{ categories : "subcategoria"
    financial_contexts ||--o{ financial_accounts : "possui contas"

    financial_contexts ||--o{ financial_entries : "lancamentos"
    categories ||--o{ financial_entries : "classifica"
    financial_accounts ||--o{ ledger_movements : "extrato real"
    financial_entries ||--o{ ledger_movements : "liquidacoes"
    financial_entries ||--o{ entry_attachments : "anexos"

    transfers ||--o{ ledger_movements : "par atomico"
    financial_accounts ||--o{ bank_reconciliations : "concilia"
    bank_reconciliations ||--o| ledger_movements : "ajusta"

    financial_contexts ||--o{ recurrence_rules : "recorrencias"
    recurrence_rules ||--o{ financial_entries : "gera"
    financial_contexts ||--o{ commitments : "compromissos"
    commitments ||--o{ financial_entries : "parcela"
    financial_contexts ||--o{ annual_cycles : "ciclos anuais"
    annual_cycles ||--o{ annual_cycle_budget_items : "orcamento"
    annual_cycles ||--o{ simulations : "simula"
    simulations ||--o{ simulation_adjustments : "cenarios"

    financial_contexts ||--o{ reserves : "reservas"
    financial_accounts ||--o{ reserves : "conta vinculada"
    reserves ||--o{ reserve_movements : "movimenta"

    financial_contexts ||--o{ credit_cards : "cartoes"
    credit_cards ||--o{ credit_card_purchases : "compras"
    credit_cards ||--o{ credit_card_invoices : "faturas"
    credit_card_invoices ||--o{ credit_card_invoice_items : "itens e parcelas"
    credit_card_purchases ||--o{ credit_card_invoice_items : "origina"
    credit_card_invoices ||--o{ credit_card_payments : "pagamentos"
    ledger_movements ||--o| credit_card_payments : "debita conta"
```

### 5.2. Especificação Completa de Tabelas (Marco 1: Etapas 1 e 2 + Multimoeda + Auditoria)

> **Convenção de tipos PostgreSQL / Drizzle:**
> - Chaves primárias: `uuid('id').primaryKey()` (UUIDv7 gerado na criação da entidade no domínio).
> - Valores monetários: `bigint('..._amount_minor', { mode: 'bigint' })`.
> - Taxas de câmbio: `numeric('rate', { precision: 18, scale: 8 })`.
> - Datas civis: `date('...', { mode: 'string' })` (`YYYY-MM-DD`, RNF-014).
> - Timestamps de sistema: `timestamp('...', { withTimezone: true, mode: 'date' })`.

#### Grupo A — Identidade, Organizações e Permissões (Etapa 1)

| Tabela | Colunas Principais e Tipos | Constraints, Chaves Compostas e Índices |
| :--- | :--- | :--- |
| **`users`** *(Global)* | `id UUID PK`, `email TEXT NOT NULL`, `password_hash TEXT NOT NULL`, `full_name TEXT NOT NULL`, `preferred_locale TEXT NOT NULL DEFAULT 'pt-BR'`, `preferred_timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo'`, `status TEXT NOT NULL DEFAULT 'ACTIVE'`, `email_verified_at TIMESTAMPTZ`, `created_at`, `updated_at` | `UNIQUE INDEX users_email_lower_uq ON users (lower(email))`; `CHECK (status IN ('ACTIVE','DISABLED'))` |
| **`refresh_tokens`** *(Global)* | `id UUID PK`, `user_id UUID NOT NULL FK->users`, `family_id UUID NOT NULL`, `active_organization_id UUID FK->organizations`, `token_hash TEXT NOT NULL UNIQUE`, `user_agent TEXT`, `ip_address INET`, `expires_at TIMESTAMPTZ NOT NULL`, `revoked_at TIMESTAMPTZ`, `replaced_by_id UUID FK->refresh_tokens`, `created_at` | `INDEX refresh_tokens_family_idx ON (family_id)`; `INDEX refresh_tokens_user_idx ON (user_id)` |
| **`password_reset_tokens`** *(Global)* | `id UUID PK`, `user_id UUID NOT NULL FK->users`, `token_hash TEXT NOT NULL UNIQUE`, `expires_at TIMESTAMPTZ NOT NULL`, `used_at TIMESTAMPTZ`, `created_at` | `INDEX password_reset_user_idx ON (user_id)` |
| **`organizations`** *(Tenant Root)* | `id UUID PK`, `name TEXT NOT NULL`, `slug TEXT NOT NULL UNIQUE`, `base_currency_code CHAR(3) NOT NULL FK->currencies`, `default_timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo'`, `owner_user_id UUID NOT NULL FK->users`, `committed_horizon_mode TEXT NOT NULL DEFAULT 'END_OF_MONTH'`, `status TEXT NOT NULL DEFAULT 'ACTIVE'`, `created_at`, `updated_at` | `CHECK (committed_horizon_mode IN ('END_OF_MONTH','NEXT_30_DAYS'))`; `CHECK (status IN ('ACTIVE','SUSPENDED','ARCHIVED'))` |
| **`organization_memberships`** | `id UUID PK`, `organization_id UUID NOT NULL FK->organizations`, `user_id UUID NOT NULL FK->users`, `role TEXT NOT NULL`, `status TEXT NOT NULL DEFAULT 'ACTIVE'`, `invited_by_user_id UUID FK->users`, `joined_at TIMESTAMPTZ NOT NULL`, `created_at`, `updated_at` | `UNIQUE (organization_id, user_id)`; `UNIQUE (id, organization_id)`; `CHECK (role IN ('OWNER','MANAGER','OPERATOR','VIEWER','CUSTOM'))`; `CHECK (status IN ('ACTIVE','SUSPENDED','REVOKED'))` |
| **`organization_invitations`** | `id UUID PK`, `organization_id UUID NOT NULL FK->organizations`, `email TEXT NOT NULL`, `role TEXT NOT NULL`, `context_grants JSONB NOT NULL DEFAULT '[]'`, `token_hash TEXT NOT NULL UNIQUE`, `status TEXT NOT NULL DEFAULT 'PENDING'`, `invited_by_user_id UUID NOT NULL FK->users`, `expires_at TIMESTAMPTZ NOT NULL`, `accepted_at TIMESTAMPTZ`, `created_at` | `INDEX org_invites_org_email_idx ON (organization_id, lower(email))`; `CHECK (status IN ('PENDING','ACCEPTED','EXPIRED','REVOKED'))` |
| **`financial_contexts`** | `id UUID PK`, `organization_id UUID NOT NULL FK->organizations`, `name TEXT NOT NULL`, `context_type TEXT NOT NULL`, `description TEXT`, `default_currency_code CHAR(3) NOT NULL FK->currencies`, `timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo'`, `status TEXT NOT NULL DEFAULT 'ACTIVE'`, `created_at`, `updated_at` | `UNIQUE (id, organization_id)`; `UNIQUE INDEX ctx_org_name_uq ON (organization_id, lower(name))`; `CHECK (context_type IN ('PERSONAL','FAMILY','BUSINESS','FREELANCE','OTHER'))`; `CHECK (status IN ('ACTIVE','ARCHIVED'))` |
| **`membership_context_permissions`** | `id UUID PK`, `organization_id UUID NOT NULL`, `membership_id UUID NOT NULL`, `context_id UUID NOT NULL`, `permission_code TEXT NOT NULL`, `created_at` | FK composta `(membership_id, organization_id) -> organization_memberships(id, organization_id) ON DELETE CASCADE`; FK composta `(context_id, organization_id) -> financial_contexts(id, organization_id) ON DELETE CASCADE`; `UNIQUE (membership_id, context_id, permission_code)` |
| **`categories`** | `id UUID PK`, `organization_id UUID NOT NULL`, `context_id UUID NOT NULL`, `parent_id UUID`, `name TEXT NOT NULL`, `nature TEXT NOT NULL`, `system_code TEXT`, `is_active BOOLEAN NOT NULL DEFAULT true`, `created_at`, `updated_at` | `UNIQUE (id, organization_id, context_id)`; FK composta `(context_id, organization_id) -> financial_contexts`; FK composta `(parent_id, organization_id, context_id) -> categories`; `CHECK (nature IN ('INCOME','EXPENSE'))`; `UNIQUE INDEX cat_root_uq` e `cat_sub_uq` impedindo nomes duplicados no mesmo nível |

#### Grupo B — Moedas e Cotações (Nativo desde o Marco 1)

| Tabela | Colunas Principais e Tipos | Constraints e Índices |
| :--- | :--- | :--- |
| **`currencies`** *(Catálogo Global)* | `code CHAR(3) PK`, `name TEXT NOT NULL`, `symbol TEXT NOT NULL`, `minor_units SMALLINT NOT NULL`, `is_active BOOLEAN NOT NULL DEFAULT true` | `CHECK (minor_units BETWEEN 0 AND 4)` — seed inicial: BRL (2), USD (2), EUR (2), GBP (2), JPY (0), CHF (2), CAD (2), AUD (2), ARS (2), PYG (0), etc. |
| **`exchange_rates`** *(Global ou Org-Custom)* | `id UUID PK`, `organization_id UUID FK->organizations`, `base_currency_code CHAR(3) NOT NULL FK->currencies`, `quote_currency_code CHAR(3) NOT NULL FK->currencies`, `rate_date DATE NOT NULL`, `rate NUMERIC(18,8) NOT NULL`, `source TEXT NOT NULL`, `is_fallback_holiday BOOLEAN NOT NULL DEFAULT false`, `effective_from_date DATE`, `created_by_user_id UUID FK->users`, `created_at` | `CHECK (rate > 0 AND base_currency_code <> quote_currency_code)`; `CHECK (source IN ('BCB_PTAX','FRANKFURTER','MANUAL'))`; `UNIQUE INDEX fx_global_uq ON (base_currency_code, quote_currency_code, rate_date, source) WHERE organization_id IS NULL`; `UNIQUE INDEX fx_org_uq ON (organization_id, base_currency_code, quote_currency_code, rate_date) WHERE organization_id IS NOT NULL` |

#### Grupo C — Núcleo Financeiro (Etapa 2)

| Tabela | Colunas Principais e Tipos | Constraints, Chaves Compostas e Índices |
| :--- | :--- | :--- |
| **`financial_accounts`** | `id UUID PK`, `organization_id UUID NOT NULL`, `context_id UUID NOT NULL`, `name TEXT NOT NULL`, `institution TEXT`, `account_type TEXT NOT NULL`, `currency_code CHAR(3) NOT NULL FK->currencies`, `initial_balance_minor BIGINT NOT NULL DEFAULT 0`, `initial_balance_date DATE NOT NULL`, `is_liquid BOOLEAN NOT NULL DEFAULT true`, `status TEXT NOT NULL DEFAULT 'ACTIVE'`, `created_at`, `updated_at` | `UNIQUE (id, organization_id, context_id)`; `UNIQUE (id, organization_id)`; FK composta `(context_id, organization_id) -> financial_contexts`; `CHECK (account_type IN ('CHECKING','SAVINGS','DIGITAL_WALLET','CASH','INVESTMENT','OTHER'))`; `CHECK (status IN ('ACTIVE','ARCHIVED'))` |
| **`financial_entries`** | `id UUID PK`, `organization_id UUID NOT NULL`, `context_id UUID NOT NULL`, `entry_kind TEXT NOT NULL`, `origin_type TEXT NOT NULL DEFAULT 'MANUAL'`, `description TEXT NOT NULL`, `notes TEXT`, `currency_code CHAR(3) NOT NULL FK->currencies`, `planned_amount_minor BIGINT NOT NULL`, `settled_amount_minor BIGINT NOT NULL DEFAULT 0`, `category_id UUID NOT NULL`, `subcategory_id UUID`, `expected_account_id UUID`, `competence_date DATE NOT NULL`, `due_date DATE NOT NULL`, `last_settlement_date DATE`, `status TEXT NOT NULL`, `dre_eligible BOOLEAN NOT NULL DEFAULT true`, `recurrence_rule_id UUID`, `recurrence_occurrence_key TEXT`, `is_recurrence_override BOOLEAN NOT NULL DEFAULT false`, `commitment_id UUID`, `commitment_installment_no INT`, `annual_cycle_id UUID`, `created_by_user_id UUID NOT NULL FK->users`, `cancelled_at TIMESTAMPTZ`, `cancelled_by_user_id UUID`, `cancellation_reason TEXT`, `created_at`, `updated_at` | `UNIQUE (id, organization_id, context_id)`; `UNIQUE (id, organization_id)`; FKs compostas obrigando `context_id`, `category_id`, `subcategory_id` e `expected_account_id` a pertencerem à mesma `organization_id` e mesmo `context_id`; `CHECK (planned_amount_minor >= 0 AND settled_amount_minor >= 0)`; `CHECK (entry_kind IN ('INCOME','EXPENSE'))`; `CHECK (status IN ('PLANNED','PENDING','PARTIALLY_SETTLED','SETTLED','CANCELLED'))`; `UNIQUE INDEX entries_rec_idemp_uq ON (recurrence_rule_id, recurrence_occurrence_key) WHERE recurrence_rule_id IS NOT NULL`; `INDEX entries_ctx_comp_idx ON (organization_id, context_id, competence_date)`; `INDEX entries_ctx_due_status_idx ON (organization_id, context_id, status, due_date)` |
| **`transfers`** | `id UUID PK`, `organization_id UUID NOT NULL FK->organizations`, `source_context_id UUID NOT NULL`, `target_context_id UUID NOT NULL`, `source_account_id UUID NOT NULL`, `target_account_id UUID NOT NULL`, `source_amount_minor BIGINT NOT NULL`, `source_currency_code CHAR(3) NOT NULL FK->currencies`, `target_amount_minor BIGINT NOT NULL`, `target_currency_code CHAR(3) NOT NULL FK->currencies`, `applied_exchange_rate NUMERIC(18,8) NOT NULL DEFAULT 1`, `exchange_rate_id UUID FK->exchange_rates`, `is_custom_rate BOOLEAN NOT NULL DEFAULT false`, `transfer_date DATE NOT NULL`, `is_intercontext BOOLEAN GENERATED ALWAYS AS (source_context_id <> target_context_id) STORED`, `description TEXT NOT NULL`, `notes TEXT`, `status TEXT NOT NULL DEFAULT 'COMPLETED'`, `reversed_at TIMESTAMPTZ`, `reversed_by_user_id UUID`, `reversal_reason TEXT`, `created_by_user_id UUID NOT NULL FK->users`, `created_at` | `UNIQUE (id, organization_id)`; FKs compostas `(source_account_id, organization_id, source_context_id)` e `(target_account_id, organization_id, target_context_id)`; `CHECK (source_account_id <> target_account_id)`; `CHECK (source_amount_minor > 0 AND target_amount_minor > 0 AND applied_exchange_rate > 0)`; `CHECK (source_context_id = target_context_id OR length(btrim(description)) > 0)` (Regra PO #7 no banco!) |
| **`bank_reconciliations`** | `id UUID PK`, `organization_id UUID NOT NULL`, `context_id UUID NOT NULL`, `account_id UUID NOT NULL`, `reference_date DATE NOT NULL`, `calculated_balance_minor BIGINT NOT NULL`, `reported_balance_minor BIGINT NOT NULL`, `divergence_minor BIGINT NOT NULL`, `impact_mode TEXT NOT NULL`, `justification TEXT NOT NULL`, `created_entry_id UUID`, `created_by_user_id UUID NOT NULL FK->users`, `created_at` | `UNIQUE (id, organization_id)`; FK composta `(account_id, organization_id, context_id) -> financial_accounts`; `CHECK (impact_mode IN ('NO_ADJUSTMENT','OPERATIONAL','PATRIMONIAL_NEUTRAL'))`; `CHECK (length(btrim(justification)) > 0)` |
| **`ledger_movements`** *(Append-Only)* | `id UUID PK`, `organization_id UUID NOT NULL`, `context_id UUID NOT NULL`, `account_id UUID NOT NULL`, `movement_type TEXT NOT NULL`, `direction TEXT NOT NULL`, `amount_minor BIGINT NOT NULL`, `currency_code CHAR(3) NOT NULL FK->currencies`, `base_amount_minor BIGINT NOT NULL`, `base_currency_code CHAR(3) NOT NULL FK->currencies`, `applied_exchange_rate NUMERIC(18,8) NOT NULL DEFAULT 1`, `movement_date DATE NOT NULL`, `financial_entry_id UUID`, `transfer_id UUID`, `credit_card_payment_id UUID`, `reconciliation_id UUID`, `reverses_movement_id UUID`, `reversed_by_movement_id UUID`, `description TEXT NOT NULL`, `created_by_user_id UUID NOT NULL FK->users`, `created_at` | `UNIQUE (id, organization_id)`; FK composta `(account_id, organization_id, context_id) -> financial_accounts`; FKs compostas opcionais para `financial_entries`, `transfers`, `bank_reconciliations`; `CHECK (amount_minor > 0 AND direction IN ('IN','OUT'))`; `CHECK (movement_type IN ('ENTRY_SETTLEMENT','TRANSFER_OUT','TRANSFER_IN','INVOICE_PAYMENT','RECONCILIATION_ADJUSTMENT','REVERSAL'))`; `INDEX ledger_acc_date_idx ON (organization_id, account_id, movement_date DESC, created_at DESC)` |
| **`entry_attachments`** | `id UUID PK`, `organization_id UUID NOT NULL`, `financial_entry_id UUID NOT NULL`, `file_name TEXT NOT NULL`, `mime_type TEXT NOT NULL`, `size_bytes INT NOT NULL`, `storage_key TEXT NOT NULL`, `uploaded_by_user_id UUID NOT NULL FK->users`, `created_at` | FK composta `(financial_entry_id, organization_id) -> financial_entries ON DELETE CASCADE`; `CHECK (size_bytes > 0 AND size_bytes <= 10485760)` |

#### Grupo D — Auditoria Imutável e Idempotência

| Tabela | Colunas Principais e Tipos | Regras de Proteção |
| :--- | :--- | :--- |
| **`audit_logs`** *(Append-Only)* | `id UUID PK`, `organization_id UUID`, `context_id UUID`, `actor_user_id UUID FK->users`, `action TEXT NOT NULL`, `entity_type TEXT NOT NULL`, `entity_id TEXT`, `before_state JSONB`, `after_state JSONB`, `metadata JSONB NOT NULL DEFAULT '{}'`, `occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()` | `REVOKE UPDATE, DELETE ON audit_logs FROM finance_app`; Trigger `BEFORE UPDATE OR DELETE` lançando exceção SQLSTATE `42501`; `INDEX audit_org_occurred_idx ON (organization_id, occurred_at DESC)` |
| **`idempotency_keys`** | `id UUID PK`, `organization_id UUID NOT NULL`, `actor_user_id UUID NOT NULL`, `idempotency_key TEXT NOT NULL`, `request_method TEXT NOT NULL`, `request_path TEXT NOT NULL`, `request_hash TEXT NOT NULL`, `response_status INT NOT NULL`, `response_body JSONB NOT NULL`, `expires_at TIMESTAMPTZ NOT NULL`, `created_at` | `UNIQUE (organization_id, actor_user_id, request_method, request_path, idempotency_key)` |

### 5.3. Blueprint Estrutural do Marco 2 (Etapas 3, 4 e 5)

Para garantir evolução incremental sem quebras de schema no Marco 2, as tabelas abaixo compõem o blueprint oficial do Drizzle (criadas nas migrações das Etapas 3–5 e referenciadas opcionalmente pelas chaves estrangeiras já previstas em `financial_entries` e `ledger_movements`):

| Etapa | Tabela | Campos-Chave e Invariantes Arquiteturais |
| :---: | :--- | :--- |
| **3** | **`recurrence_rules`** | `id`, `organization_id`, `context_id`, `description`, `entry_kind`, `default_amount_minor`, `currency_code`, `frequency` (`DAILY..CUSTOM`), `custom_interval_days`, `custom_interval_months`, `due_day`, `short_month_policy` (`LAST_DAY` \| `LAST_BUSINESS_DAY`), `account_nature` (`CONTINUOUS_VARIABLE` \| `FIXED_CONTRACT` \| `ANNUAL_PERIODIC` \| `SEASONAL`), `start_date`, `end_date`, `account_id`, `category_id`, `subcategory_id`, `status` (`ACTIVE` \| `PAUSED` \| `ENDED`). |
| **3** | **`commitments`** | `id`, `organization_id`, `context_id`, `name`, `commitment_type` (`FINANCING` \| `LOAN` \| `CONSORTIUM` \| `CONTRACT` \| `INSURANCE`), `total_amount_minor`, `installment_amount_minor`, `installments_count`, `frequency`, `start_date`, `end_date`, `account_id`, `category_id`, `status` (`ACTIVE` \| `SETTLED` \| `RENEGOTIATED` \| `CANCELLED`). |
| **3** | **`annual_cycles`** & **`annual_cycle_budget_items`** | `annual_cycles`: `id`, `organization_id`, `context_id`, `year INT`, `start_date`, `end_date`, `status` (`PLANNING` \| `ACTIVE` \| `CLOSED`), `closed_at`, `closed_by_user_id`, `closure_snapshot JSONB`, `UNIQUE (organization_id, context_id, year)`. `annual_cycle_budget_items`: `id`, `organization_id`, `cycle_id`, `category_id`, `recurrence_rule_id`, `commitment_id`, `month_number`, `suggested_amount_minor`, `suggestion_reason_code`, `suggestion_explanation`, `confirmed_amount_minor`, `adjustment_reason`. |
| **3** | **`simulations`** & **`simulation_adjustments`** | Completamente isoladas de `financial_entries` e `ledger_movements`. `simulations`: `id`, `organization_id`, `context_id`, `base_cycle_id`, `name`, `status` (`DRAFT` \| `PROMOTED` \| `DISCARDED`). `simulation_adjustments`: `id`, `organization_id`, `simulation_id`, `adjustment_type` (`ADD_INCOME` \| `ADD_EXPENSE` \| `MODIFY_RECURRENCE` \| `ADD_INSTALLMENT` \| `ADD_RESERVE`), `payload JSONB`, `start_month`, `end_month`. |
| **4** | **`reserves`** & **`reserve_movements`** | `reserves`: `id`, `organization_id`, `context_id`, `linked_account_id` (FK opcional -> `financial_accounts`), `name`, `description`, `currency_code`, `target_amount_minor`, `target_date`, `planned_contribution_minor`, `status` (`ACTIVE` \| `COMPLETED` \| `CANCELLED`). `reserve_movements`: `id`, `organization_id`, `reserve_id`, `movement_type` (`CONTRIBUTION` \| `RETURN_TO_FREE` \| `EXPENSE_UTILIZATION` \| `ADJUSTMENT`), `amount_minor`, `movement_date`, `linked_entry_id` (FK opcional -> `financial_entries`), `notes`. |
| **5** | **`credit_cards`** | `id`, `organization_id`, `context_id`, `name`, `issuer`, `holder_name`, `currency_code`, `credit_limit_minor`, `closing_day`, `due_day`, `default_payment_account_id`, `default_monthly_interest_rate NUMERIC(9,6)`, `default_fine_rate NUMERIC(9,6)`, `default_iof_daily_rate NUMERIC(9,6)`, `default_iof_additional_rate NUMERIC(9,6)`, `status` (`ACTIVE` \| `BLOCKED` \| `CANCELLED`). |
| **5** | **`credit_card_purchases`** | `id`, `organization_id`, `context_id`, `credit_card_id`, `category_id`, `subcategory_id`, `description`, `total_amount_minor`, `original_amount_minor`, `original_currency_code`, `applied_exchange_rate NUMERIC(18,8)`, `installments_count`, `purchase_date`, `status` (`ACTIVE` \| `CANCELLED`). |
| **5** | **`credit_card_invoices`** | `id`, `organization_id`, `context_id`, `credit_card_id`, `reference_year`, `reference_month`, `closing_date`, `due_date`, `status` (`OPEN` \| `CLOSED` \| `PARTIALLY_PAID` \| `PAID` \| `OVERDUE` \| `ROLLED_OVER`), `rolled_from_invoice_id`, `UNIQUE (credit_card_id, reference_year, reference_month)`. |
| **5** | **`credit_card_invoice_items`** | `id`, `organization_id`, `invoice_id`, `purchase_id`, `item_type` (`PURCHASE_INSTALLMENT` \| `REFUND` \| `ROLLOVER_PRINCIPAL` \| `ROLLOVER_CHARGE` \| `ANTICIPATION_DISCOUNT`), `installment_no`, `description`, `amount_minor`, `category_id`, `dre_eligible BOOLEAN NOT NULL`. |
| **5** | **`credit_card_payments`** | `id`, `organization_id`, `invoice_id`, `account_id`, `ledger_movement_id`, `amount_minor`, `payment_date`. |

### 5.4. Políticas de Segurança Row-Level Security (RLS) e Proteção Append-Only

1. **Role de Execução da API (`finance_app`):**
   ```sql
   CREATE ROLE finance_app NOINHERIT LOGIN PASSWORD '...';
   -- Nunca conceder SUPERUSER ou BYPASSRLS
   GRANT USAGE ON SCHEMA public TO finance_app;
   GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO finance_app;
   -- Restrições estritas de imutabilidade:
   REVOKE UPDATE, DELETE ON audit_logs FROM finance_app;
   REVOKE DELETE ON ledger_movements FROM finance_app;
   ```
2. **Política Padrão Fail-Closed para Tabelas de Tenant:**
   Aplicada a `organization_memberships`, `organization_invitations`, `financial_contexts`, `membership_context_permissions`, `categories`, `financial_accounts`, `financial_entries`, `transfers`, `bank_reconciliations`, `ledger_movements`, `entry_attachments`, `idempotency_keys` e todas as tabelas do Marco 2:
   ```sql
   ALTER TABLE financial_accounts ENABLE ROW LEVEL SECURITY;
   ALTER TABLE financial_accounts FORCE ROW LEVEL SECURITY;

   CREATE POLICY tenant_isolation_policy ON financial_accounts
     USING (
       organization_id = NULLIF(current_setting('app.current_organization_id', true), '')::uuid
     )
     WITH CHECK (
       organization_id = NULLIF(current_setting('app.current_organization_id', true), '')::uuid
     );
   ```
3. **Políticas Especiais:**
   - **`organizations`:** Leitura autorizada quando `id = current_org_id()` OU durante listagem/troca de organização do usuário (`EXISTS (SELECT 1 FROM organization_memberships m WHERE m.organization_id = organizations.id AND m.user_id = current_user_id() AND m.status = 'ACTIVE')`). Escrita apenas quando `id = current_org_id()`.
   - **`exchange_rates`:** Leitura quando `organization_id IS NULL OR organization_id = current_org_id()`. Escrita via API apenas quando `organization_id = current_org_id()` (cotações customizadas da organização; sincronização global utiliza role dedicada `finance_rates_sync` no worker interno).
   - **`audit_logs`:** Leitura quando `organization_id = current_org_id()`. Inserção permitida para eventos do tenant (ou eventos de segurança pré-organização via função controlada `SECURITY DEFINER` com escopo estrito de insert). Bloqueio físico de `UPDATE`/`DELETE` via trigger:
     ```sql
     CREATE OR REPLACE FUNCTION prevent_audit_log_mutation() RETURNS trigger AS $$
     BEGIN
       RAISE EXCEPTION 'audit_logs is append-only and immutable' USING ERRCODE = '42501';
     END;
     $$ LANGUAGE plpgsql;

     CREATE TRIGGER trg_audit_logs_immutable
       BEFORE UPDATE OR DELETE ON audit_logs
       FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();
     ```
   - **`ledger_movements`:** Bloqueio físico de `DELETE` e de `UPDATE` em colunas financeiras (`amount_minor`, `direction`, `account_id`, `movement_date`, `movement_type`, `currency_code`, `base_amount_minor`) via trigger — permitindo apenas preencher uma única vez `reversed_by_movement_id` de `NULL` para o UUID do lançamento de estorno!

---

## 6. Fluxos Transacionais Atômicos e Sequência de Execução

### 6.1. Pipeline de Autenticação, Tenant Context e `SET LOCAL` (RLS)

```mermaid
sequenceDiagram
    actor User as Cliente React
    participant Middleware as Auth & Tenant Middleware
    participant UoW as UnitOfWork
    participant Pg as PostgreSQL (finance_app)
    participant Audit as AuditLog

    User->>Middleware: GET /api/v1/accounts/CONTA-BETA-01/statement (Bearer JWT org_alfa)
    Middleware->>Middleware: Valida JWT (sub=Ana, org_id=org_alfa)
    alt Header X-Organization-Id diverge do JWT org_id
        Middleware->>Audit: Grava CROSS_TENANT_ACCESS_ATTEMPT
        Middleware-->>User: 403 FORBIDDEN
    end
    Middleware->>UoW: Inicia transacao
    UoW->>Pg: BEGIN
    UoW->>Pg: SELECT set_config('app.current_organization_id', org_alfa, true), set_config('app.current_user_id', Ana, true)
    UoW->>Pg: Verifica membership ACTIVE e permissao account:read no context
    UoW->>Pg: SELECT * FROM financial_accounts WHERE id = CONTA-BETA-01
    Pg-->>UoW: 0 linhas (RLS oculta Org Beta)
    UoW->>Audit: INSERT ANOMALOUS_RESOURCE_ACCESS (org_alfa, Ana, CONTA-BETA-01)
    UoW->>Pg: COMMIT
    Middleware-->>User: 404 ACCOUNT_NOT_FOUND (sem oraculo de existencia)
```

### 6.2. Fluxo de Transferência Inter-Contexto Multimoeda (RF-018, RF-063)
1. Validar payload Zod (`sourceAccountId`, `targetAccountId`, `sourceAmountMinor`, `exchangeRate` opcional/calculada, `transferDate`, `description`).
2. Se `sourceAccount.contextId !== targetAccount.contextId`, validar que `description.trim().length > 0`; caso contrário retornar `422 INTERCONTEXT_DESCRIPTION_REQUIRED` (PO #7).
3. Abrir transação `UnitOfWork` (`SET LOCAL`).
4. Validar permissões `transfer:create` tanto no `sourceContextId` quanto no `targetContextId`.
5. Lock pessimista opcional nas contas (`SELECT ... FOR UPDATE` ordenado por `id` ascendente para evitar deadlocks) verificando que ambas estão `ACTIVE`.
6. Resolver taxa cambial se `sourceAccount.currencyCode !== targetAccount.currencyCode`: usar taxa custom informada ou buscar cotação diária em `exchange_rates` para `transferDate` (com fallback último dia útil anterior + flag `isFallbackHoliday`), calculando `targetAmountMinor` via `packages/money` (`ROUND_HALF_UP`).
7. Inserir em `transfers`, inserir dois registros vinculados em `ledger_movements` (`TRANSFER_OUT` em `sourceAccount` e `TRANSFER_IN` em `targetAccount`), gravar `audit_logs` (`TRANSFER_CREATED`) e `COMMIT`.
8. Se etapa posterior (Marco 2) estiver ativa, avaliar alerta de Reserva Descoberta na conta/contexto de origem e anexar em `meta.warnings`.

### 6.3. Fluxo de Liquidação Parcial/Total e Preservação do Planejado (RF-014, RF-015)
1. Abrir `UnitOfWork` (`SET LOCAL`), carregar `financial_entry` com `FOR UPDATE` e validar que a conta alvo está `ACTIVE` e tem a mesma moeda da entrada (ou registra taxa de câmbio aplicada caso moeda divergente).
2. Validar que `entry.status` está em `PLANNED | PENDING | PARTIALLY_SETTLED`.
3. Inserir registro imutável em `ledger_movements` (`ENTRY_SETTLEMENT`, `direction = INCOME ? 'IN' : 'OUT'`, `amount_minor = settledValue`, `movement_date = settlementDate`).
4. Atualizar `financial_entry`:
   - `settled_amount_minor += settledValue` (**NUNCA altera `planned_amount_minor`** — RF-015!).
   - `last_settlement_date = max(last_settlement_date, settlementDate)`.
   - `status`: se `mode === 'FINAL_SETTLEMENT'` ou `settled_amount_minor >= planned_amount_minor`, passa para `SETTLED`; se `mode === 'PARTIAL'`, passa para `PARTIALLY_SETTLED`.
5. Gravar `audit_logs` (`ENTRY_SETTLED`) e `COMMIT`.

### 6.4. Fluxo de Conciliação Bancária com Ajuste Auditável (RF-020, RF-021, PD-04)
1. Verificar permissão: `OWNER` tem acesso irrestrito; usuário secundário requer `account:reconcile` no `context_id` da conta.
2. Em `preview`: calcular saldo derivado até `referenceDate` e retornar `{ calculatedBalanceMinor, reportedBalanceMinor, divergenceMinor }`.
3. Em `confirm`:
   - Abrir `UnitOfWork` (`SET LOCAL`) com lock na conta.
   - Recalcular `calculatedBalanceMinor` dentro da transação para prevenir race condition entre preview e confirmação!
   - Inserir `bank_reconciliations` com `justification` obrigatória.
   - Se `divergenceMinor !== 0`:
     - Inserir `ledger_movements` (`RECONCILIATION_ADJUSTMENT`, `direction = divergence > 0 ? 'IN' : 'OUT'`, `amount_minor = abs(divergence)`).
     - Se `impactMode === 'OPERATIONAL'`: criar também `financial_entry` já liquidada (`origin_type = 'RECONCILIATION'`, `dre_eligible = true`, categoria de sistema `Ajuste de Conciliação`, `planned_amount_minor = abs(divergence)`, `settled_amount_minor = abs(divergence)`).
     - Se `impactMode === 'PATRIMONIAL_NEUTRAL'`: `created_entry_id = NULL` (corrige saldo bancário e extrato sem distorcer o DRE).
   - Gravar `audit_logs` (`RECONCILIATION_CONFIRMED`) com `before_state` (saldo anterior) e `after_state` (saldo conciliado), `COMMIT`.

### 6.5. Fluxo de Pagamento Parcial e Rolagem de Fatura (Blueprint Etapa 5 — RF-050, PD-03)
1. Abrir `UnitOfWork` (`SET LOCAL`).
2. Validar pagamento `paidAmountMinor < invoiceRemainingMinor`.
3. Debitar conta bancária criando `ledger_movements` (`INVOICE_PAYMENT`, `OUT`, `paidAmountMinor`) + `credit_card_payments`.
4. Calcular `rolledPrincipalMinor = invoiceRemainingMinor - paidAmountMinor`.
5. Calcular sugestões de encargos com as taxas configuradas no cartão (`default_monthly_interest_rate`, `default_fine_rate`, `default_iof_*`), aplicando eventuais ajustes manuais fornecidos pelo usuário.
6. Localizar ou criar `credit_card_invoices` do mês subsequente (`status = 'OPEN'`).
7. Inserir em `credit_card_invoice_items` da fatura subsequente:
   - Item `ROLLOVER_PRINCIPAL`: `amount_minor = rolledPrincipalMinor`, **`dre_eligible = false`** (nunca duplica despesa já contabilizada na fatura original!).
   - Item(ns) `ROLLOVER_CHARGE` (se > 0): `amount_minor = chargesMinor`, **`dre_eligible = true`** (nova despesa financeira contabilizada no vencimento da fatura subsequente!).
8. Atualizar fatura atual para `ROLLED_OVER` (ou `PARTIALLY_PAID` se rolagem ainda não fechada) mantendo trilha em `audit_logs` e `COMMIT`.

---

## 7. Contratos de API HTTP/JSON — Marco 1 (Fundação + Núcleo Financeiro)

### 7.1. Convenções Globais
- **Base URL:** `/api/v1`
- **Headers Obrigatórios (rotas autenticadas):**
  - `Authorization: Bearer <access_token>`
  - `X-Organization-Id: <uuid>` *(recomendado pelo cliente web; obrigatoriamente igual ao `org_id` do JWT ou resulta em `403` + log de segurança)*
  - `Idempotency-Key: <uuid>` *(suportado em `POST /entries/:id/settle`, `POST /transfers`, `POST /accounts/:id/reconciliations`)*
- **Representação Monetária e Datas em JSON:**
  - Valores monetários: `amountMinor: integer` (ex.: `24000` para R$ 240,00) + `currencyCode: string` (`"BRL"`).
  - Datas civis: `"YYYY-MM-DD"`. Timestamps: ISO-8601 UTC (`"2026-11-27T12:55:00.000Z"`).
- **Envelope Padrão:**
  - Sucesso: `{ "data": { ... }, "meta": { "requestId": "req_...", "warnings": [] } }`
  - Lista Paginada: `{ "data": [...], "pagination": { "page": 1, "pageSize": 25, "totalItems": 120, "totalPages": 5 }, "meta": { "requestId": "req_..." } }`
  - Erro Padronizado:
    ```json
    {
      "error": {
        "code": "CONFLICTING_STATE",
        "message": "Mensagem legivel para o usuario.",
        "status": 422,
        "details": [{ "field": "description", "reason": "required" }],
        "requestId": "req_01J..."
      }
    }
    ```

### 7.2. Catálogo de Permissões Granulares (RF-004)
- **Organização & Usuários:** `org:read`, `org:manage_settings`, `org:manage_users`, `audit:read`
- **Contextos & Categorias:** `context:read`, `context:manage`, `category:read`, `category:manage`
- **Contas & Conciliação:** `account:read`, `account:write`, `account:archive`, `account:reconcile`
- **Movimentações & Transferências:** `entry:read`, `entry:create`, `entry:update`, `entry:settle`, `entry:reverse`, `entry:cancel`, `transfer:create`, `transfer:reverse`
- **Cotações Customizadas:** `currency:manage_rates`
- *(Futuro Marco 2)*: `recurrence:*`, `cycle:read`, `cycle:manage`, `cycle:close`, `cycle:override_closed`, `reserve:*`, `card:*`, `report:read`, `report:export`.

> **Templates padrão de perfis:**
> - `OWNER`: irrestrito em todos os contextos atuais e futuros (RF-021).
> - `MANAGER`: todas as permissões operacionais, conciliação e planejamento nos contextos atribuídos (exceto `org:manage_users` / `org:manage_settings`).
> - `OPERATOR`: `*:read`, `entry:create`, `entry:update`, `entry:settle`, `transfer:create`, `card:purchase` nos contextos atribuídos.
> - `VIEWER`: apenas `*:read` e `report:export` nos contextos atribuídos.
> - `CUSTOM`: conjunto explícito de `permission_code` por `context_id`.

### 7.3. Endpoints de Autenticação e Multi-Organização (`identity`)

| Método e Rota | Permissão | Payload Request (Resumo) | Resposta `2xx` e Regras |
| :--- | :--- | :--- | :--- |
| `POST /auth/register` | Pública (Rate Limit) | `{ fullName, email, password, organizationName, baseCurrencyCode, initialContextName, timezone }` | `201`: Cria `user`, `organization`, `membership(OWNER)`, contexto inicial e categorias padrão atomicamente. Retorna `{ accessToken, expiresIn, user, activeOrganization, organizations }` + Set-Cookie `refresh_token` (`HttpOnly`). |
| `POST /auth/login` | Pública (Rate Limit) | `{ email, password, preferredOrganizationId? }` | `200`: Valida Argon2id, emite JWT ligado à `activeOrganization` e `refresh_token` `HttpOnly`. `401` em credenciais inválidas. |
| `POST /auth/refresh` | Cookie `refresh_token` + `Origin` | *(vazio)* | `200`: Rotaciona `refresh_token`, detecta reuso revogando família, retorna novo `{ accessToken, expiresIn, activeOrganization }`. |
| `POST /auth/logout` | Autenticada / Cookie | `{ allSessions?: boolean }` | `204`: Revoga token/família atual (ou todas do usuário) e limpa cookie. |
| `POST /auth/switch-organization` | Autenticada | `{ organizationId }` | `200`: Valida `membership ACTIVE` na org destino, atualiza sessão de refresh e emite novo JWT vinculado ao novo `org_id`. `403` + log se não membro. |
| `POST /auth/password/change` | Autenticada | `{ currentPassword, newPassword }` | `204`: Valida senha atual, atualiza hash Argon2id, revoga demais sessões. |
| `POST /auth/password/forgot` | Pública (Rate Limit) | `{ email }` | `202`: Resposta uniforme anti-enumeração; envia token SHA-256 via SMTP se usuário existir. |
| `POST /auth/password/reset` | Pública | `{ token, newPassword }` | `204`: Valida token único não expirado, redefine senha e revoga sessões ativas. |
| `GET /auth/me` | Autenticada | — | `200`: Perfil do usuário, `activeOrganization`, lista de `organizations` e mapa de permissões por `contextId`. |

### 7.4. Endpoints de Organizações, Membros e Convites (`identity`)

| Método e Rota | Permissão | Payload Request (Resumo) | Resposta `2xx` e Regras |
| :--- | :--- | :--- | :--- |
| `GET /organizations/current` | `org:read` | — | `200`: Dados da organização ativa (`name`, `baseCurrencyCode`, `committedHorizonMode`, `status`). |
| `PATCH /organizations/current` | `org:manage_settings` | `{ name?, baseCurrencyCode?, defaultTimezone?, committedHorizonMode? }` | `200`: Atualiza configurações com registro em `audit_logs`. |
| `GET /organizations/current/members` | `org:manage_users` | — | `200`: Lista membros e suas permissões por contexto. |
| `POST /organizations/current/invitations` | `org:manage_users` | `{ email, role, contextGrants: [{ contextId, permissions[] }] }` | `201`: Gera convite com token 72h, grava auditoria e dispara e-mail SMTP. |
| `GET /organizations/current/invitations` | `org:manage_users` | — | `200`: Lista convites (`PENDING`, `ACCEPTED`, `EXPIRED`, `REVOKED`). |
| `DELETE /organizations/current/invitations/:id` | `org:manage_users` | — | `204`: Revoga convite pendente. |
| `POST /invitations/:token/accept` | Pública ou Autenticada | `{ fullName?, password? }` *(obrigatório se novo usuário)* | `200`: Vincula usuário existente (exigindo match de e-mail se autenticado) ou cria novo usuário + `membership` + `membership_context_permissions`. |
| `PUT /organizations/current/members/:membershipId/permissions` | `org:manage_users` | `{ role, contextGrants: [{ contextId, permissions[] }] }` | `200`: Atualiza permissões sem permitir rebaixar o `OWNER` único. Grava `audit_logs`. |
| `PATCH /organizations/current/members/:membershipId/status` | `org:manage_users` | `{ status: 'ACTIVE' \| 'SUSPENDED' \| 'REVOKED' }` | `200`: Bloqueia ou reativa acesso; revoga refresh tokens do membro na org ao suspender/revogar. |

### 7.5. Endpoints de Contextos Financeiros e Categorias (`organization`)

| Método e Rota | Permissão | Payload Request / Query | Resposta `2xx` e Regras |
| :--- | :--- | :--- | :--- |
| `GET /contexts` | Autenticada | `?includeArchived=false` | `200`: Lista contextos em que o usuário possui ao menos permissão `context:read`. |
| `POST /contexts` | `OWNER` / `context:manage` | `{ name, contextType, description?, defaultCurrencyCode, timezone? }` | `201`: Cria contexto e categorias base iniciais se solicitado. |
| `PATCH /contexts/:contextId` | `context:manage` | `{ name?, contextType?, description?, defaultCurrencyCode?, timezone? }` | `200`: Atualiza metadados do contexto. |
| `POST /contexts/:contextId/archive` | `context:manage` | `{ archived: boolean }` | `200`: Arquiva/reativa contexto preservando histórico. |
| `GET /contexts/consolidated/summary` | `context:read` | `?contextIds=a,b&targetCurrency=BRL&asOfDate=YYYY-MM-DD` | `200`: Resumo consolidado e comparativo por contexto autorizado, convertendo multimoeda para `targetCurrency` e anulando transferências intercontexto nos totais (RF-006, RF-058). |
| `GET /contexts/:contextId/categories` | `category:read` | `?nature=EXPENSE&includeInactive=false` | `200`: Árvore de categorias e subcategorias do contexto. |
| `POST /contexts/:contextId/categories` | `category:manage` | `{ name, nature: 'INCOME'\|'EXPENSE', parentId? }` | `201`: Valida `parentId` no mesmo contexto e mesma `nature`. |
| `PATCH /contexts/:contextId/categories/:categoryId` | `category:manage` | `{ name?, isActive? }` | `200`: Inativação preserva histórico (RF-007); impede desativar categorias `system_code`. |

### 7.6. Endpoints de Contas, Lançamentos, Transferências e Conciliação (`ledger`)

#### Contas Financeiras (`/accounts`)
- `GET /contexts/:contextId/accounts` (`account:read`): lista contas ativas/arquivadas com `derivedCurrentBalanceMinor`, `currencyCode`, `isLiquid`.
- `POST /contexts/:contextId/accounts` (`account:write`):
  - Body: `{ name, institution?, accountType, currencyCode, initialBalanceMinor, initialBalanceDate, isLiquid? }`
  - Resposta `201`: Conta criada com saldo derivado inicial = `initialBalanceMinor`.
- `GET /accounts/:accountId` (`account:read`): Detalhes e saldo atual. Retorna `404` + log de segurança se de outra organização (Cenário 01).
- `PATCH /accounts/:accountId` (`account:write`): Atualiza `name`, `institution`, `accountType`, `isLiquid`. *(Proíbe edição direta do saldo — RF-011; permite corrigir `initialBalanceMinor` apenas se nenhuma movimentação confirmada existir, ou via conciliação auditável.)*
- `POST /accounts/:accountId/archive` (`account:archive`): `{ archived: boolean }`. Contas arquivadas bloqueiam novos lançamentos (`422 ACCOUNT_ARCHIVED`).
- `GET /accounts/:accountId/balance` (`account:read`): Query `?asOfDate=YYYY-MM-DD` -> retorna saldo calculado exato na data de referência (RF-011).
- `GET /accounts/:accountId/statement` (`account:read`): Query `?from=YYYY-MM-DD&to=YYYY-MM-DD&movementType=&search=&page=&pageSize=`:
  - Retorna extrato cronológico de `ledger_movements` com `openingBalanceMinor`, `closingBalanceMinor`, `runningBalanceMinor` por linha, referência para `financialEntryId` / `transferId` / `reconciliationId`.

#### Movimentações — Receitas e Despesas (`/entries`)
- `GET /contexts/:contextId/entries` (`entry:read`): Filtros `?from=&to=&dateField=competence|due|settlement&status=PLANNED|PENDING|PARTIALLY_SETTLED|SETTLED|OVERDUE|CANCELLED&entryKind=&categoryId=&accountId=&search=&page=&pageSize=`.
- `POST /contexts/:contextId/entries` (`entry:create`):
  - Body:
    ```json
    {
      "entryKind": "EXPENSE",
      "description": "Energia Eletrica",
      "plannedAmountMinor": 20000,
      "currencyCode": "BRL",
      "categoryId": "0193...",
      "subcategoryId": null,
      "expectedAccountId": "0193...",
      "competenceDate": "2026-11-01",
      "dueDate": "2026-11-20",
      "notes": "Fatura referente a novembro",
      "immediateSettlement": {
        "accountId": "0193...",
        "settledAmountMinor": 20000,
        "settlementDate": "2026-11-20"
      }
    }
    ```
  - Regra: Se `immediateSettlement` omitido -> nasce `PENDING` (ou `PLANNED` se `initialStatus: 'PLANNED'`). Se fornecido -> cria `financial_entry` + `ledger_movement` atomicamente em 1 passo (fluxo rápido RF-019).
- `PATCH /entries/:entryId` (`entry:update`): Edita descrição, categoria, datas, `plannedAmountMinor` (apenas enquanto não liquidado ou mediante auditoria explícita de planejamento, jamais sobrescrito automaticamente pela liquidação).
- `POST /entries/:entryId/settle` (`entry:settle`):
  - Body: `{ accountId, amountMinor, settlementDate, mode: "PARTIAL" | "FINAL", exchangeRateOverride?, notes? }`
  - Regra (RF-014, RF-015): Preserva `plannedAmountMinor` intacto, incrementa `settledAmountMinor`, gera `ledger_movement(ENTRY_SETTLEMENT)`, atualiza status para `PARTIALLY_SETTLED` ou `SETTLED` e retorna `{ entry, movement, variance: { absoluteMinor, percentageBps } }`.
- `POST /entries/:entryId/reverse` (`entry:reverse`):
  - Body: `{ ledgerMovementId?, reason }` (exige justificativa obrigatória).
  - Regra (RF-016): Cria `ledger_movement(REVERSAL)` com direção oposta, recalcula `settledAmountMinor` e regride status da `financial_entry` para `PENDING` ou `PARTIALLY_SETTLED`, registrando antes/depois em `audit_logs`.
- `POST /entries/:entryId/cancel` (`entry:cancel`): `{ reason }`. Cancela entradas sem liquidações líquidas ativas (`settledAmountMinor === 0`, ou exige estorno prévio).
- `POST /entries/:entryId/attachments` / `GET /attachments/:attachmentId` (`entry:update` / `entry:read`): Upload multipart (máx 10 MB, tipos MIME seguros: PDF/PNG/JPEG/WEBP) e download autenticado com verificação de tenant.
- `GET /contexts/:contextId/reports/planned-vs-actual` (`entry:read`): Query `?from=YYYY-MM-DD&to=YYYY-MM-DD&groupBy=category|entry`:
  - Retorna por categoria/item: `plannedMinor`, `settledMinor`, `varianceMinor`, `variancePercent` (ex.: `+20.00%`), preservando ambos os valores (Cenário 04).

#### Transferências (`/transfers`)
- `POST /transfers` (`transfer:create`):
  - Body:
    ```json
    {
      "sourceAccountId": "0193...",
      "targetAccountId": "0193...",
      "sourceAmountMinor": 110000,
      "targetAmountMinor": 20000,
      "exchangeRate": "5.50000000",
      "isCustomRate": false,
      "transferDate": "2026-11-27",
      "description": "Envio para conta global USD",
      "notes": "Conversao via app"
    }
    ```
  - Regras:
    - Exige `transfer:create` no contexto origem e destino.
    - Se `sourceContextId !== targetContextId` e `description` vazia -> `422 INTERCONTEXT_DESCRIPTION_REQUIRED`.
    - Se mesma moeda: `targetAmountMinor` deve igualar `sourceAmountMinor` e `exchangeRate = "1.00000000"`.
    - Se moedas distintas: valida ou calcula `targetAmountMinor` com taxa diária de `exchange_rates` ou `exchangeRate` informada no conversor (RF-063).
- `POST /transfers/:transferId/reverse` (`transfer:reverse`): `{ reason }`. Estorna atomicamente ambas as pontas (`TRANSFER_OUT` e `TRANSFER_IN`) via par de `REVERSAL` em `ledger_movements` e marca `transfers.status = 'REVERSED'`.

#### Conciliação Bancária (`/accounts/:accountId/reconciliations`)
- `POST /accounts/:accountId/reconciliations/preview` (`account:reconcile`):
  - Body: `{ referenceDate: "2026-11-27", reportedBalanceMinor: 151500 }`
  - Resposta `200`: `{ accountId, referenceDate, currencyCode, calculatedBalanceMinor: 154000, reportedBalanceMinor: 151500, divergenceMinor: -2500, requiresAdjustment: true }`
- `POST /accounts/:accountId/reconciliations` (`account:reconcile`):
  - Body: `{ referenceDate: "2026-11-27", reportedBalanceMinor: 151500, impactMode: "OPERATIONAL" | "PATRIMONIAL_NEUTRAL" | "NO_ADJUSTMENT", justification: "Tarifas bancarias nao lancadas" }`
  - Resposta `201`: `{ reconciliation, adjustmentMovement, createdEntry?, newAccountBalanceMinor: 151500 }`.
- `GET /accounts/:accountId/reconciliations` (`account:read`): Histórico paginado de conciliações e justificativas.

### 7.7. Endpoints de Moedas, Cotações, Auditoria e Saúde

| Método e Rota | Permissão | Descrição e Contrato |
| :--- | :--- | :--- |
| `GET /currencies` | Autenticada | Lista moedas ISO-4217 suportadas com `code`, `name`, `symbol`, `minorUnits`. |
| `GET /exchange-rates` | Autenticada | Query `?base=USD&quote=BRL&date=YYYY-MM-DD`: retorna cotação org-custom (se existir) ou global diária; se fim de semana/feriado, retorna última disponível com `isFallbackHoliday: true` e `effectiveFromDate` (PD-06). |
| `POST /exchange-rates/custom` | `currency:manage_rates` | `{ baseCurrencyCode, quoteCurrencyCode, rateDate, rate }`: cria/atualiza cotação customizada restrita à organização; proíbe alterar cotações já vinculadas a períodos fechados (RF-061). |
| `POST /currencies/convert` | Autenticada | `{ amountMinor, fromCurrency, toCurrency, date?, customRate? }`: cálculo determinístico via `packages/money` para o conversor interno (RF-062). |
| `POST /exchange-rates/sync` | `OWNER` / Worker | Dispara atualização sob demanda dos provedores PTAX/BCB e Frankfurter (idempotente). |
| `GET /audit-logs` | `audit:read` | Query `?contextId=&entityType=&action=&actorUserId=&from=&to=&page=`: consulta trilha imutável da organização. |
| `GET /health/live` | Pública | `200 { status: "ok" }` (liveness container). |
| `GET /health/ready` | Pública | `200 { status: "ready", db: "up" }` ou `503` (readiness NGINX/Docker). |

### 7.8. Fronteira de Endpoints Planejada para Marco 2 (Etapas 3–6)
- **Etapa 3 (Planejamento):** `/contexts/:id/recurrences`, `/recurrences/:id/generate`, `/recurrences/:id/occurrences/:entryId` (edição granular `ONLY_THIS | THIS_AND_FUTURE | ENTIRE_RULE`), `/contexts/:id/commitments`, `/contexts/:id/annual-cycles/:year/close`, `/annual-cycles/:id/review`, `/contexts/:id/simulations`.
- **Etapa 4 (Reservas):** `/contexts/:id/reserves`, `/reserves/:id/contributions`, `/reserves/:id/redemptions` (`RETURN_TO_FREE | EXPENSE_UTILIZATION`), `/contexts/:id/balances-summary` (4 saldos + alertas `Reserva Descoberta`).
- **Etapa 5 (Cartões):** `/contexts/:id/credit-cards`, `/credit-cards/:id/purchases` (parcelamento exato), `/credit-cards/:id/invoices`, `/invoices/:id/pay` (integral ou parcial + rolagem), `/invoices/:id/refunds`, `/purchases/:id/anticipate`.
- **Etapa 6 (Inteligência):** `/dashboard`, `/reports/cash-flow`, `/reports/dre`, `/reports/annual-comparison`, `/reports/export`.

---

## 8. Segurança, Resiliência, Multimoeda e Infraestrutura Local

### 8.1. Segurança e Proteção contra Falhas
- **Isolamento Multi-Tenant e IDOR:** Garantido simultaneamente por JWT + Tenant Middleware + `AuthorizationPolicy` + chaves estrangeiras compostas + PostgreSQL RLS (`SET LOCAL` + `NOBYPASSRLS`). Qualquer divergência de tenant retorna `403` ou `404` uniforme e grava evento anômalo em `audit_logs` (Cenário 01).
- **Rate Limiting:** Middleware em memória/PostgreSQL para endpoints sensíveis (`/auth/login`, `/auth/register`, `/auth/password/forgot`, `/invitations/*/accept`) prevenindo brute force.
- **Proteção XSS/CSRF:** Access Token JWT mantido somente em memória no React (nunca em `localStorage`); Refresh Token em cookie `HttpOnly; Secure; SameSite=Lax; Path=/api/v1/auth` com validação de cabeçalho `Origin` no refresh e detecção de reuso por `family_id`.
- **Upload Seguro de Anexos:** Validação por assinatura mágica (magic bytes) além do MIME header, limite de 10 MB, armazenamento fora da raiz web pública isolado em `storage/<organization_id>/<entry_id>/<uuid>`, servido apenas via endpoint autorizado com `Content-Disposition: attachment` e `X-Content-Type-Options: nosniff`.

### 8.2. Resiliência da Integração Cambial (PTAX / BCB + Frankfurter)
- **Estratégia Dual-Provider (PD-06):**
  - Pares envolvendo `BRL`: consulta primária à API Olinda PTAX do Banco Central do Brasil; fallback para Frankfurter (BCE).
  - Demais pares (ex.: `USD/EUR`, `EUR/GBP`): consulta à API Frankfurter com derivação cruzada determinística se necessário.
- **Resiliência e Feriados/Finais de Semana:**
  - Job agendado diário no worker do backend (`apps/api`) com `timeout = 5s`, `retry` com backoff exponencial (3 tentativas) e execução idempotente (`ON CONFLICT DO NOTHING`).
  - Se o dia alvo for fim de semana/feriado ou houver indisponibilidade temporária do provedor externo, o sistema utiliza a **última cotação diária anterior disponível** marcando `isFallbackHoliday: true` e exibindo aviso explícito na UI/API (sem jamais travar lançamentos), permitindo também entrada manual auditável da cotação efetiva.

### 8.3. Tratamento Padronizado de Erros
Hierarquia de `DomainError` mapeada centralmente no `ErrorHandlerMiddleware` do Hono:
- `ValidationError` / `ZodError` -> `400` (`VALIDATION_ERROR`)
- `AuthenticationError` -> `401` (`UNAUTHORIZED` / `TOKEN_EXPIRED`)
- `ForbiddenError` / `TenantMismatchError` -> `403` (`FORBIDDEN`)
- `ResourceNotFoundError` -> `404` (`NOT_FOUND` — usada também em lookups cross-tenant ocultados por RLS)
- `IdempotencyConflictError` / `DuplicateResourceError` -> `409` (`CONFLICT`)
- `DomainInvariantError` (ex.: `INTERCONTEXT_DESCRIPTION_REQUIRED`, `ACCOUNT_ARCHIVED`, `IMMUTABLE_SETTLED_ENTRY`, `NEGATIVE_OR_ZERO_AMOUNT`) -> `422` (`BUSINESS_RULE_VIOLATION`)
- Erros inesperados -> `500` (`INTERNAL_ERROR`), logando stack trace completo estruturado no servidor (`requestId`, `organizationId`, `userId`) sem expor detalhes internos ao cliente.

### 8.4. Implantação Docker + NGINX e Backup (RNF-008, RNF-015)
- **NGINX (`docker/nginx/default.conf`):**
  - Terminação HTTPS sob subdomínio dedicado (ex.: `finance.gamass.com.br`), cabeçalhos de segurança (`Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Content-Security-Policy` restrita).
  - `/api/` roteado via `proxy_pass http://api:8000` preservando `X-Real-IP`, `X-Forwarded-For` e `X-Forwarded-Proto`.
  - `/` servindo bundle estático Vite (`apps/web/dist`) com cache imutável para assets hashados e `try_files $uri /index.html` para rotas SPA.
- **Backup e Recuperação (RNF-008):**
  - Container/cron diário executando `pg_dump --format=custom --no-owner` com retenção configurável (ex.: 7 diários, 4 semanais, 6 mensais) + teste periódico automatizado de `pg_restore` em banco efêmero de verificação.

---

## 9. Plano de Implementação Faseado e Critérios de Verificação

1. **Fase 1A — Workspace, Banco, RLS e Identidade (Etapa 1):**
   - Configurar Monorepo (`deno.json` workspace, `packages/money`, `packages/contracts`, `apps/api`, `apps/web`).
   - Implementar `packages/money` com cobertura de testes unitários de precisão (`0.1 + 0.2`, `ROUND_HALF_UP`, rateio 100/3 em `[3334, 3333, 3333]`, JPY 0 casas, `CivilDate`).
   - Provisionar Drizzle schema + migração inicial PostgreSQL 18 com role `finance_app` (`NOBYPASSRLS`), políticas RLS, triggers append-only e seed de moedas ISO-4217.
   - Implementar módulo `identity` (Auth Argon2id + JWT + Refresh Rotation + SwitchOrg + Convites + RBAC por Contexto) e `audit`.
   - **Gate:** Testes automatizados de isolamento multi-tenant / IDOR (Cenário 01 / Teste 9).

2. **Fase 1B — Contextos, Categorias, Multimoeda e Núcleo Financeiro (Etapa 2):**
   - Implementar módulos `organization` (`contexts`, `categories`) e `currency` (PTAX + Frankfurter + Conversor + Cotações custom).
   - Implementar módulo `ledger` (`accounts`, `entries`, `settle` parcial/total, `reverse`, `cancel`, `transfers` intra/intercontexto, `reconciliations` operacional/neutra, `attachments`, `planned-vs-actual`).
   - **Gate:** Testes de integração cobrindo Cenários 02, 03, 04, 12 e 13 (Testes 1, 3, 9 e 10 do `PROMPT.md`) + `deno check` + build frontend inicial (após aprovação da proposta visual `DESIGN_PROPOSAL`).

3. **Fase 2 — Planejamento, Reservas, Cartões e Inteligência (Marco 2 — Etapas 3 a 6):**
   - Evolução incremental sobre os schemas já previstos na Seção 5.3, validando Cenários 05–11 e 14.

---

## 10. Pontos de Atenção para Aprovação do Product Owner

Antes de avançar para `DESIGN_PROPOSAL` (Frontend) e `IMPLEMENTATION` (Backend), destacam-se os seguintes pontos arquiteturais para ciência e validação:
1. **Contrato Monetário em JSON:** Valores monetários trafegam em subunidades mínimas inteiras (`amountMinor: integer` + `currencyCode`, ex.: `24000` para R$ 240,00) evitando conversão com ponto flutuante entre browser e API (ADR-003).
2. **Modelo de Sessão Web:** Access Token JWT (15 min) mantido apenas em memória no React + Refresh Token opaco rotacionado em cookie `HttpOnly` com `SameSite=Lax` e troca explícita de organização via `/auth/switch-organization` (ADR-005).
3. **Imutabilidade de Extrato e Auditoria:** Movimentações liquidadas nunca sofrem `DELETE` físico; correções são sempre registradas como `REVERSAL` ou `RECONCILIATION_ADJUSTMENT`, preservando 100% do extrato histórico e da auditoria (ADR-006).
4. **Escopo do Marco 1:** Foco imediato nas tabelas e APIs das Etapas 1 e 2 + núcleo multimoeda, com schema de Etapas 3–5 já arquitetado para evolução sem quebras estruturais.

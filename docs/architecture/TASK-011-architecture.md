# TASK-011 — Arquitetura Técnica: Formas de Pagamento por Conta, Autonomia Completa ao `OWNER` e Remoção de Descrição nos Lançamentos

- **ID da Demanda:** TASK-011
- **Etapa do Roadmap:** Etapa 10 — Formas de Pagamento por Conta/Banco, Autonomia Segura de Edição/Exclusão (`OWNER`) e Simplificação de Lançamentos
- **Status:** Arquitetura Concluída (`PD-01` a `PD-04` Opção A Aprovadas pelo PO)
- **Data:** 2026-12-14
- **Responsável:** Solution Architect
- **Referências:**
  - Requisitos Aprovados: [TASK-011-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-011-requirements.md)
  - ADRs Etapa 10: [TASK-011-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-011-adr.md) (`ADR-036` a `ADR-039`)
  - Controle da Demanda: [TASK-011.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-011.md)

---

## 1. Visão Geral e Mapeamento das Decisões Aprovadas (`PD-01` a `PD-04`)

A **TASK-011** integra três evoluções estruturais sobre a fundação multi-tenant com RLS fail-closed e razão imutável:
1. **Formas de Pagamento por Conta Bancária (`account_payment_methods`):** cada conta gerencia seu próprio catálogo de meios de pagamento com sugestões padrão por tipo de conta, seleção reativa atrelada ao banco nos lançamentos e operações financeiras, filtro e exportação CSV;
2. **Autonomia Plena com Proteção Contábil (`OWNER`):** destravamento de edições (valores iniciais, moedas, datas, tipos, parâmetros de recorrência/compromisso e compras em fatura aberta) e novos fluxos de exclusão definitiva (`DELETE`) protegidos por locks `FOR UPDATE` sempre que não houver impacto em movimentações bancárias ou faturas fechadas/pagas;
3. **Lançamentos Sem Redundância de `Descrição`:** remoção do campo `Descrição` nos lançamentos avulsos (`Despesa`/`Receita`), derivando o rótulo automaticamente pela classificação (`Categoria · Subcategoria` ou `Categoria`) com compatibilidade total para o histórico existente.

```mermaid
flowchart TD
    UI["Frontend (Accounts, QuickEntry, EditEntry, Settle, PayInvoice, Transfers, Reserves, Commitments)"] -->|"HTTP JSON /v1"| Routes["Routes (ledger, organization, credit, reserves, planning)"]

    Routes -->|"PaymentMethod CRUD & Defaults"| PM["account_payment_methods (RLS + UNIQUE por conta)"]
    Routes -->|"Derivacao sem Descricao + Busca"| Entries["financial_entries (expected_payment_method_id, is_description_auto_derived)"]
    Routes -->|"Movimentos Bancarios"| BankFlows["ledger_movements / transfers / credit_card_payments / reserve_movements"]

    PM -->|"FK Composta (id, org, ctx, account)"| Entries
    PM -->|"FK Composta + Trigger Reserva"| BankFlows

    Routes -->|"PATCH ampliado & DELETE seguro"| Guards["Guardas Transacionais FOR UPDATE (0 movimentos / fatura aberta)"]
    Guards -->|"Protegido"| Audit["AuditService (append-only) + 422 Humanizado"]
    Guards -->|"Se INCOME afetado"| Cascade["RevenueIndexationCascadePort"]
```

| Decisão Aprovada (`PO`) | Diretriz Arquitetural |
| :--- | :--- |
| **`PD-01` Opção A (Alcance Multi-Fluxo)** | Formas de pagamento vinculadas à conta disponíveis em Lançamentos (`Despesa`/`Receita`), Liquidação de contas, Pagamento/Rolagem de Fatura de Cartão, Transferências entre contas, Quitação Antecipada de Financiamento e Movimentações bancárias de Reservas. |
| **`PD-02` Opção A (Presets & Regras de Seleção)** | Criação de conta já traz sugestões padrão marcadas pelo `accountType`; operações já pagas/recebidas pré-selecionam a forma padrão da conta (ou solicitam seleção via UI com atalho `+ Nova forma`); contas futuras (`PLANNED`/`PENDING`) e fluxos complementares mantêm seleção opcional. |
| **`PD-03` Opção A (Autonomia + Fronteira Segura)** | Edição completa e `DELETE` definitivo liberados ao `OWNER` (e perfis com permissão) para registros com `0` movimentações bancárias e faturas exclusivamente `OPEN` sem pagamentos/rolagens; histórico efetivado exige *Estorno*, *Conciliação* ou *Arquivar/Cancelar*, com atalho direto na mensagem de bloqueio. |
| **`PD-04` Opção A (Remoção de `Descrição`)** | Remoção do campo `Descrição` apenas em **Novo Lançamento** e **Editar lançamento**, gerando rótulo automático `Categoria · Subcategoria` (ou `Categoria`) e preservando `Observações` em *Mais opções*, histórico antigo, Transferências, Compras no Cartão, Recorrências e Financiamentos. |

---

## 2. Estrutura de Arquivos e Camadas DDD

```text
packages/contracts/src/
├── common/
│   └── errors.ts                     # + ErrorCode: RESOURCE_HAS_LINKS, PAYMENT_METHOD_ACCOUNT_MISMATCH, PAYMENT_METHOD_INACTIVE
├── payment-method-presets.ts         # + PaymentMethodKindSchema, DEFAULT_PAYMENT_METHODS_BY_ACCOUNT_TYPE (compartilhado API/Web)
├── ledger.ts                         # + AccountPaymentMethodDto & CRUD schemas; UpdateAccountRequest (+currencyCode);
│                                     #   CreateEntry/UpdateEntry (description opcional/nullable, entryKind, currencyCode, expectedPaymentMethodId);
│                                     #   Settle/ImmediateSettlement/CreateTransfer (+paymentMethodId/source/destination);
│                                     #   ListEntriesQuery (+paymentMethodId), AccountStatementQuery (+paymentMethodId)
├── organization.ts                   # + CostCenterDto (+usageCount); UpdateCategoryRequest (+nature quando 0 vínculos)
├── cards.ts                          # + UpdateCreditCardRequest (+currencyCode); UpdateCardPurchaseRequest;
│                                     #   PayInvoiceRequest & ConfirmRolloverRequest (+paymentMethodId)
├── reserves.ts                       # + UpdateReserveRequest (+currencyCode); Contribute/Redeem/Utilize (+paymentMethodId/source/destination)
└── planning.ts                       # + UpdateRecurrenceRequest (campos estruturais se 0 pagas + expectedPaymentMethodId);
                                      #   UpdateCommitmentRequest (+campos estruturais se 0 pagas + expectedPaymentMethodId);
                                      #   EarlyPayoffCommitmentRequest (+paymentMethodId)

apps/api/
├── drizzle/
│   └── 0009_payment_methods_and_autonomy_stage10.sql
└── src/modules/
    ├── ledger/
    │   ├── infrastructure/schema.ts                # accountPaymentMethods + colunas FK/derivação em entries/movements/transfers
    │   ├── application/payment-method-service.ts   # CRUD, presets, applyDefaults, contagem 7 origens e deletePaymentMethod
    │   ├── application/ledger-service.ts           # deriveEntryDescription, search expandida, updateAccount/updateEntry ampliados,
    │   │                                           # deleteAccount, deleteEntry, validação paymentMethodId em settle/transfer/invoice
    │   └── interface/http/ledger.routes.ts         # rotas de payment-methods + DELETE /accounts/:id + DELETE /entries/:id
    ├── organization/
    │   ├── application/organization-service.ts     # updateContext (trava moeda c/ histórico), deleteContext, deleteCostCenter,
    │   │                                           # rename técnico permitido em system_code e sync is_description_auto_derived
    │   └── interface/http/organization.routes.ts   # DELETE /contexts/:contextId + DELETE /cost-centers/:costCenterId
    ├── credit/
    │   ├── infrastructure/schema.ts                # paymentMethodId em creditCardPayments
    │   ├── application/credit-card-service.ts      # updateCard (+currencyCode), deleteCard, updatePurchase, deletePurchase
    │   ├── application/invoice-service.ts          # executePaymentInTx propagando paymentMethodId p/ ledger/payment/reserve
    │   └── interface/http/credit.routes.ts         # DELETE /credit-cards/:cardId + PATCH/DELETE /credit-card-purchases/:purchaseId
    ├── reserves/
    │   ├── infrastructure/schema.ts                # paymentMethodId em reserveMovements
    │   ├── application/reserve-service.ts          # updateReserve (+currencyCode), deleteReserve, deleteSchedule,
    │   │                                           # propagação de paymentMethodId em contribute/redeem/utilize
    │   └── interface/http/reserves.routes.ts       # DELETE /reserves/:reserveId + DELETE /reserves/:reserveId/schedule
    └── planning/
        ├── infrastructure/schema.ts                # expectedPaymentMethodId em recurrenceRules e financialCommitments
        ├── application/recurrence-service.ts       # updateRecurrence estrutural (0 pagas) + deleteRecurrence
        ├── application/commitment-service.ts       # updateCommitment + deleteCommitment + earlyPayoff (+paymentMethodId)
        └── interface/http/planning.routes.ts       # DELETE /recurrences/:ruleId + PATCH/DELETE /commitments/:commitmentId

deploy/scripts/
└── restore.sh                                      # v_expected_count := 35 + incluir 'account_payment_methods'

apps/web/src/
├── shared/
│   ├── api/services.ts                             # paymentMethodsApi + métodos update/delete das 10 entidades
│   ├── errors/humanizeError.ts                     # tradução humana + extração de ação sugerida (Arquivar/Inativar/Estornar)
│   ├── help/helpCatalog.ts                         # RNF-080: guia ? atualizado com formas por banco e regras de exclusão
│   └── ui/
│       ├── PaymentMethodSelector.tsx               # Seletor reativo por conta + "+ Nova forma" inline sem perda de estado
│       ├── SafeDeleteConfirmModal.tsx              # Modal explícito de exclusão definitiva ou desvio guiado p/ alternativa segura
│       └── entryDisplayLabel.ts                    # formatEntryDisplayTitle() evitando duplicidade Categoria vs Descrição
└── features/
    ├── accounts/AccountsPage.tsx                   # Presets por tipo na criação, CRUD de formas por banco, editar tudo c/ 0 movs, Excluir conta
    ├── ledger/
    │   ├── QuickEntryDrawer.tsx                    # Sem Descrição; c/ PaymentMethodSelector reativo e "Observações" em Mais opções
    │   ├── EditEntryModal.tsx                      # Sem Descrição; c/ PaymentMethodSelector, tipo/moeda destravados se 0 pagtos, Excluir
    │   ├── EntryActionModals.tsx                   # Pagar/Receber com PaymentMethodSelector + atalho de Estorno
    │   ├── EntryDetailDrawer.tsx                   # Exibição limpa sem repetição + forma de pagamento + botão Excluir/Estornar
    │   └── LedgerPage.tsx                          # Filtro paymentMethodId, busca ampla, sem repetição visual e CSV +Forma_de_Pagamento
    ├── cards/                                      # CardDrawer (+moeda/Excluir), CardPurchaseDrawer (editar), InvoiceDetailPage (editar/excluir compra), PayInvoiceDrawer (+PaymentMethodSelector)
    ├── transfers/TransfersPage.tsx                 # sourcePaymentMethodId / destinationPaymentMethodId
    ├── reserves/                                   # ReserveDrawer (+moeda/Excluir/Excluir cronograma), ReserveContributionDrawer, ReserveRedemptionDrawer, ReserveDetailDrawer (+PaymentMethodSelector)
    ├── planning/                                   # RecurrenceRuleDrawer & RecurrencesPage + CommitmentDrawer & CommitmentsPage (editar/excluir/pagamento previsto)
    └── settings/                                   # ContextsCategoriesPage (Excluir perfil vazio) & CostCentersPage (Excluir centro de custo vazio)
```

---

## 3. Modelagem PostgreSQL 18 RLS Fail-Closed & Migração `0009`

### 3.1. Nova Tabela `account_payment_methods` & RLS (`deploy/scripts/restore.sh`)

```sql
-- ============================================================================
-- Stage 10: Formas de Pagamento por Conta, Autonomia Segura & Sem Descrição (TASK-011)
-- ADR-036 a ADR-039
-- ============================================================================

CREATE TABLE account_payment_methods (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL,
  context_id UUID NOT NULL,
  account_id UUID NOT NULL,
  name TEXT NOT NULL CHECK (length(btrim(name)) > 0),
  kind TEXT NOT NULL CHECK (kind IN (
    'PIX',
    'DEBIT_CARD',
    'BANK_TRANSFER',
    'BOLETO',
    'AUTO_DEBIT',
    'CASH',
    'WALLET_BALANCE',
    'CHECK',
    'OTHER'
  )),
  is_default BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INT NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id, context_id, account_id),
  UNIQUE (id, organization_id, context_id),
  FOREIGN KEY (account_id, organization_id, context_id)
    REFERENCES financial_accounts(id, organization_id, context_id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX apm_acc_name_uq
  ON account_payment_methods (organization_id, account_id, lower(name));

CREATE UNIQUE INDEX apm_acc_default_uq
  ON account_payment_methods (organization_id, account_id)
  WHERE is_default = true AND is_active = true;

CREATE INDEX apm_ctx_acc_active_idx
  ON account_payment_methods (organization_id, context_id, account_id, is_active, sort_order, lower(name));

ALTER TABLE account_payment_methods ENABLE ROW LEVEL SECURITY;
ALTER TABLE account_payment_methods FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON account_payment_methods
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON account_payment_methods TO finance_app;
```

> **Atualização Obrigatória em `deploy/scripts/restore.sh`:** Incrementar `v_expected_count INT := 35;` (antes `34`) e adicionar `'account_payment_methods'` na lista `c.relname IN (...)` de verificação de `relrowsecurity` / `relforcerowsecurity`, mantendo o restore em produção 100% aderente ao CI de segurança.

### 3.2. Backfill Não-Destrutivo para Contas Existentes (`0009`)

Logo após criar `account_payment_methods`, popular apenas contas pré-existentes sem formas cadastradas usando `gen_random_uuid()` com base no `account_type`:

| `account_type` | Formas Inseridas (`sort_order`) | Padrão (`is_default = true`) |
| :--- | :--- | :--- |
| `CHECKING` | `PIX` (`0`, `PIX`), `Cartão de Débito` (`1`, `DEBIT_CARD`), `TED / Transferência` (`2`, `BANK_TRANSFER`), `Boleto Bancário` (`3`, `BOLETO`), `Débito Automático` (`4`, `AUTO_DEBIT`) | `PIX` |
| `SAVINGS` | `PIX` (`0`, `PIX`), `Transferência / TED` (`1`, `BANK_TRANSFER`) | `PIX` |
| `DIGITAL_WALLET` | `PIX` (`0`, `PIX`), `Saldo da Carteira` (`1`, `WALLET_BALANCE`) | `PIX` |
| `CASH` | `Dinheiro em Espécie` (`0`, `CASH`) | `Dinheiro em Espécie` |
| `INVESTMENT` | `Transferência / Resgate` (`0`, `BANK_TRANSFER`), `PIX` (`1`, `PIX`) | `Transferência / Resgate` |
| `OTHER` | `PIX` (`0`, `PIX`), `Transferência` (`1`, `BANK_TRANSFER`) | `PIX` |

*(Cláusula `WHERE NOT EXISTS (SELECT 1 FROM account_payment_methods m WHERE m.account_id = fa.id)` + `ON CONFLICT DO NOTHING` garantindo idempotência em reexecuções.)*

### 3.3. Colunas em Módulos Consumidores, FKs Compostas e Triggers

```sql
-- 1. financial_entries (+ forma prevista & flag de derivação da descrição)
ALTER TABLE financial_entries
  ADD COLUMN IF NOT EXISTS expected_payment_method_id UUID,
  ADD COLUMN IF NOT EXISTS is_description_auto_derived BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE financial_entries
  ADD CONSTRAINT entries_exp_pm_account_chk
    CHECK (expected_payment_method_id IS NULL OR expected_account_id IS NOT NULL),
  ADD CONSTRAINT entries_exp_pm_fk
    FOREIGN KEY (expected_payment_method_id, organization_id, context_id, expected_account_id)
    REFERENCES account_payment_methods(id, organization_id, context_id, account_id);

-- 2. ledger_movements (+ forma efetivamente utilizada na movimentação bancária)
ALTER TABLE ledger_movements
  ADD COLUMN IF NOT EXISTS payment_method_id UUID;

ALTER TABLE ledger_movements
  ADD CONSTRAINT lmov_pm_fk
    FOREIGN KEY (payment_method_id, organization_id, context_id, account_id)
    REFERENCES account_payment_methods(id, organization_id, context_id, account_id);

-- 3. transfers (+ forma de origem e forma de destino — suportando intercontexto)
ALTER TABLE transfers
  ADD COLUMN IF NOT EXISTS source_payment_method_id UUID,
  ADD COLUMN IF NOT EXISTS destination_payment_method_id UUID;

ALTER TABLE transfers
  ADD CONSTRAINT transfers_src_pm_fk
    FOREIGN KEY (source_payment_method_id, organization_id, source_context_id, source_account_id)
    REFERENCES account_payment_methods(id, organization_id, context_id, account_id),
  ADD CONSTRAINT transfers_dst_pm_fk
    FOREIGN KEY (destination_payment_method_id, organization_id, target_context_id, target_account_id)
    REFERENCES account_payment_methods(id, organization_id, context_id, account_id);

-- 4. credit_card_payments (+ forma utilizada no pagamento da fatura)
ALTER TABLE credit_card_payments
  ADD COLUMN IF NOT EXISTS payment_method_id UUID;

ALTER TABLE credit_card_payments
  ADD CONSTRAINT cc_pay_pm_fk
    FOREIGN KEY (payment_method_id, organization_id, context_id, account_id)
    REFERENCES account_payment_methods(id, organization_id, context_id, account_id);

-- 5. reserve_movements (+ forma bancária validada por trigger contra a conta vinculada)
ALTER TABLE reserve_movements
  ADD COLUMN IF NOT EXISTS payment_method_id UUID;

ALTER TABLE reserve_movements
  ADD CONSTRAINT rmov_pm_fk
    FOREIGN KEY (payment_method_id, organization_id, context_id)
    REFERENCES account_payment_methods(id, organization_id, context_id);

-- 6. recurrence_rules & financial_commitments (+ forma prevista propagada para parcelas/ocorrências)
ALTER TABLE recurrence_rules
  ADD COLUMN IF NOT EXISTS expected_payment_method_id UUID;

ALTER TABLE recurrence_rules
  ADD CONSTRAINT rec_exp_pm_account_chk
    CHECK (expected_payment_method_id IS NULL OR expected_account_id IS NOT NULL),
  ADD CONSTRAINT rec_exp_pm_fk
    FOREIGN KEY (expected_payment_method_id, organization_id, context_id, expected_account_id)
    REFERENCES account_payment_methods(id, organization_id, context_id, account_id);

ALTER TABLE financial_commitments
  ADD COLUMN IF NOT EXISTS expected_payment_method_id UUID;

ALTER TABLE financial_commitments
  ADD CONSTRAINT comm_exp_pm_account_chk
    CHECK (expected_payment_method_id IS NULL OR expected_account_id IS NOT NULL),
  ADD CONSTRAINT comm_exp_pm_fk
    FOREIGN KEY (expected_payment_method_id, organization_id, context_id, expected_account_id)
    REFERENCES account_payment_methods(id, organization_id, context_id, account_id);
```

- **Trigger em `reserve_movements` (`enforce_reserve_movement_payment_method_account()`):**
  - Executada `BEFORE INSERT ON reserve_movements`: se `NEW.payment_method_id IS NOT NULL`, valida que:
    - Não seja aporte puramente `VIRTUAL` (`linked_transfer_id IS NULL AND linked_ledger_movement_id IS NULL AND linked_credit_card_payment_id IS NULL` -> `RAISE EXCEPTION`);
    - Se `linked_ledger_movement_id IS NOT NULL`, `apm.account_id` deve coincidir com `ledger_movements.account_id`;
    - Se `linked_credit_card_payment_id IS NOT NULL`, `apm.account_id` deve coincidir com `credit_card_payments.account_id`;
    - Se `linked_transfer_id IS NOT NULL`, `apm.account_id` deve pertencer a `transfers.source_account_id` ou `transfers.target_account_id`.
- **Atualização das triggers append-only (`prevent_ledger_movement_mutation()` e `prevent_reserve_movement_mutation()`):** incluir `AND NEW.payment_method_id IS NOT DISTINCT FROM OLD.payment_method_id` para impedir mutação retroativa da forma de pagamento durante `UPDATE` (que só é permitido para preencher `reversed_by_movement_id`).
- **Índices auxiliares para `DELETE` rápido:** `entries_exp_pm_idx`, `lmov_pm_idx`, `transfers_src_pm_idx`, `transfers_dst_pm_idx`, `cc_pay_pm_idx`, `rmov_pm_idx`, `rec_exp_pm_idx`, `comm_exp_pm_idx` (índices parciais `WHERE ... IS NOT NULL`).

---

## 4. Formas de Pagamento Multi-Módulo & Remoção de Descrição nos Lançamentos

### 4.1. Gestão de Formas de Pagamento por Conta (`PaymentMethodService`)
1. **Criação de Conta (`LedgerService.createAccount`):**
   - Aceita `paymentMethods?: CreateAccountPaymentMethodInput[]` em `CreateAccountRequest`.
   - Se omitido, aplica `DEFAULT_PAYMENT_METHODS_BY_ACCOUNT_TYPE[input.accountType]`; se enviado, valida unicidade case-insensitive de nomes e exatamente `<= 1` `isDefault = true` (se mais de um, erro de validação; se usuário não marcou padrão e há ao menos 1 ativo, mantém sem padrão ou marca conforme input).
2. **Operações Dedicadas (`RF-117`, `RF-118`):**
   - `GET /accounts/:accountId/payment-methods` (`account:read`): retorna formas ordenadas por `sort_order ASC, lower(name) ASC` com `usageCount` agregado em paralelo nas 7 tabelas consumidoras para habilitar com precisão `Excluir` vs `Inativar`.
   - `POST /accounts/:accountId/payment-methods` (`account:write`): cria forma personalizada (e alimenta o fluxo `+ Nova forma` *inline*); se `isDefault: true`, adquire lock `FOR UPDATE` nas formas da conta e limpa o padrão anterior antes de inserir.
   - `POST /accounts/:accountId/payment-methods/apply-defaults` (`account:write`): insere sugestões faltantes do `accountType` em contas pré-`TASK-011` (`RF-117.4`) sem sobrescrever formas já existentes.
   - `PATCH /payment-methods/:paymentMethodId` (`account:write`): altera `name`, `kind`, `isDefault`, `isActive`, `sortOrder` (garantindo que se `isActive = false` em uma forma que era `isDefault = true`, desmarca `is_default = false` automaticamente).
   - `DELETE /payment-methods/:paymentMethodId` (`account:write`): lock `FOR UPDATE`, conta referências em `financial_entries`, `ledger_movements`, `transfers`, `credit_card_payments`, `reserve_movements`, `recurrence_rules` e `financial_commitments`. Com `usageCount > 0`, retorna `422 RESOURCE_HAS_LINKS` sugerindo **Inativar**. Com `0`, apaga definitivamente e grava `PAYMENT_METHOD_DELETED` em `audit_logs`.

### 4.2. Validação Conta×Forma nos Fluxos Bancários (`PD-01`, `PD-02`)
Criar helper compartilhado `resolveValidPaymentMethodForAccountInTx(tx, { accountId, contextId, paymentMethodId })`:
- Se `paymentMethodId` não pertencente ao `(accountId, contextId)`: lança `422 PAYMENT_METHOD_ACCOUNT_MISMATCH` (`"A forma de pagamento selecionada não pertence à conta bancária escolhida."`).
- Se `isActive === false`: lança `422 PAYMENT_METHOD_INACTIVE` (`"Esta forma de pagamento está inativa e não pode ser usada em novos lançamentos."`).
- **Propagação por fluxo:**
  - `createEntryInTx` / `updateEntry`: valida `expectedPaymentMethodId` contra `expectedAccountId`. Ao trocar `expectedAccountId` no `PATCH /entries/:id` sem enviar novo `expectedPaymentMethodId`, limpa automaticamente `expected_payment_method_id = null` se o anterior pertencia a outra conta.
  - `settleEntryInTx` / `immediateSettlement`: valida `paymentMethodId` contra `input.accountId`; se omitido no `settleEntry`, herda `entry.expectedPaymentMethodId` automaticamente **apenas se** pertencer à mesma `input.accountId` e ainda estiver ativa!
  - `createTransferInTx`: valida `sourcePaymentMethodId` na conta origem e `destinationPaymentMethodId` na conta destino (inclusive intercontexto!).
  - `InvoiceService.executePaymentInTx` (`payInvoice` e `confirmRollover` com `paidAmountMinor > 0`): grava `paymentMethodId` simultaneamente em `credit_card_payments`, `ledger_movements` e (se `reserveId`) `reserve_movements`.
  - `ReserveService`: propaga `sourcePaymentMethodId` / `destinationPaymentMethodId` em `contribute`/`redeem` (`TRANSFER`) e `paymentMethodId` em `utilizeForExpense` (tanto em `reserve_movements` quanto em `ledger_movements`), rejeitando `paymentMethodId` se `mode === "VIRTUAL"`.
  - `CommitmentService.earlyPayoff`: propaga `paymentMethodId` para o `ledger_movements` da quitação antecipada.
  - **Estornos (`reverseEntry`, `reverseTransfer`, `reversePayment`, `reverseMovement`):** copiam o `paymentMethodId` da movimentação original para a linha compensatória `REVERSAL` garantindo conciliação fiel no extrato.
  - **Filtros & CSV (`RF-119.2`):** `GET /contexts/:contextId/entries?paymentMethodId=...` filtra lançamentos onde `expected_payment_method_id = X` **ou** exista liquidação ativa (`reversed_by_movement_id IS NULL`) com `payment_method_id = X`; `GET /accounts/:accountId/statement?paymentMethodId=...` filtra o extrato por `payment_method_id`; `LedgerPage.exportEntriesCsv` adiciona a coluna `Forma_de_Pagamento` sanitizada contra fórmula CSV.

### 4.3. Derivação Sem Campo `Descrição` (`RF-124` a `RF-126`, `PD-04`)
```mermaid
flowchart LR
    In["CreateEntry / UpdateEntry"] --> CheckDesc{"description enviada e não-vazia?"}
    CheckDesc -->|Sim| Manual["Grava description + is_description_auto_derived = false"]
    CheckDesc -->|Nao / Null / Omitida| Derive["Resolve Categoria (+ Subcategoria) no Tx -> 'Cat · Sub' ou 'Cat' + is_description_auto_derived = true"]
    EditCat["PATCH /entries/:id (troca Categoria/Subcategoria)"] --> AutoChk{"is_description_auto_derived = true e description omitida?"}
    AutoChk -->|Sim| Recompute["Recalcula description automaticamente (RF-125.2)"]
    AutoChk -->|Nao| Preserve["Preserva descrição histórica manual ex.: 'Padaria do Zé' (RF-126.1)"]
```

- **Sincronização na Gestão de Categorias (Etapa 9):** Ao renomear, reordenar hierarquia (`reparent`) ou mesclar (`merge`) uma categoria em `OrganizationModuleService`, executar atualização em lote de `financial_entries.description` para os registros afetados que possuem `is_description_auto_derived = true` (respeitando ciclos fechados conforme política do `merge`).
- **Busca Abrangente (`RF-125.4`):** `LedgerService.listEntries` expande `query.search` via `OR` sobre: `financial_entries.description`, `financial_entries.notes`, `categories.name` (tanto `categoryId` quanto `subcategoryId`) e `account_payment_methods.name` (tanto `expectedPaymentMethodId` quanto `ledger_movements.payment_method_id` ativo).
- **Enriquecimento DTO & Sem Repetição Visual (`RF-125.3`):** `FinancialEntryDto` inclui `isDescriptionAutoDerived`, `expectedPaymentMethodId`, `expectedPaymentMethodName`, `lastSettledPaymentMethodId` e `lastSettledPaymentMethodName`. Na UI, `formatEntryDisplayTitle` exibe `Categoria · Subcategoria` uma única vez quando `isDescriptionAutoDerived === true` (ou quando coincidir exatamente com o rótulo da categoria), destacando `Observações` quando existir e preservando descrições próprias históricas.

---

## 5. Autonomia Plena ao `OWNER`, Edição Ampliada e Exclusão Segura (`RF-120` a `RF-123`)

O papel **`OWNER`** já possui acesso irrestrito em todos os contextos atuais e futuros via `AuthorizationService.requireContextPermission` (`RF-123.1`), e todas as mutações adquirem lock transacional **`SELECT ... FOR UPDATE`** garantindo atomicidade (`RNF-077`) e trilha completa em `audit_logs` (`RF-123.3`).

### 5.1. Matriz de Edição Ampliada & Exclusão Definitiva por Entidade

| Entidade | Rota `PATCH` / Edição Ampliada | Rota `DELETE` & Pré-Condições Estritas (`FOR UPDATE`) | Mensagem + Alternativa Segura (`RF-122.2`) |
| :--- | :--- | :--- | :--- |
| **1. Contas / Bancos** | `PATCH /accounts/:accountId`: libera `currencyCode`, `initialBalanceMinor`, `initialBalanceDate` se `0` `ledger_movements` (e para moeda também `0` entradas, transferências, conciliações, reservas, cartões, recorrências e compromissos). | `DELETE /accounts/:accountId` (`account:write`): `0` `ledger_movements`, `0` `financial_entries`, `0` `transfers`, `0` `bank_reconciliations`, `0` `financial_reserves`, `0` `reserve_schedules`, `0` `credit_cards`, `0` `credit_card_payments`, `0` `recurrence_rules`, `0` `financial_commitments`. Remove `account_payment_methods` em cascata. | `422 RESOURCE_HAS_LINKS` com contagens reais + botão **Arquivar conta** / **Conferir saldo**. |
| **2. Formas de Pagamento** | `PATCH /payment-methods/:paymentMethodId`: nome, tipo, padrão, ativa, ordem. | `DELETE /payment-methods/:paymentMethodId` (`account:write`): `0` vínculos nas 7 tabelas consumidoras. | `422 RESOURCE_HAS_LINKS` + botão **Inativar forma**. |
| **3. Perfis Financeiros** | `PATCH /contexts/:contextId`: trava alteração de `defaultCurrencyCode` / `timezone` se houver `> 0` histórico consolidado (`entries`, `accounts` com movimento, `cards`, `reserves`, `annual_cycles`, `recurrences`, `commitments`). | `DELETE /contexts/:contextId` (`context:manage`): lock nos perfis da org, exige `>= 1` outro perfil `ACTIVE`, `0` contas/lançamentos/cartões/reservas/recorrências/compromissos/ciclos/simulações/divergências. Remove `cost_centers` vazios e cascatas (`categories`, permissões). | `422` informando quantidade de registros ou último perfil + botão **Arquivar perfil**. |
| **4. Categorias** | `PATCH` / `reparent` / `merge` existentes + libera editar `nature` se `0` filhas, `0` vínculos e `systemCode = null`. Nas 3 técnicas (`systemCode != null`), libera renomear/cor/ícone/ordem mantendo código/natureza/ativa. | `DELETE /contexts/:contextId/categories/:categoryId` (`category:manage`): mantém `0` filhas, `0` vínculos nas 8 origens e proteção apenas para os 3 `system_code` técnicos. | `422 CATEGORY_HAS_LINKS` + **Inativar** / **Mesclar**. |
| **5. Centros de Custo** | `PATCH /cost-centers/:costCenterId` (mantém completo + `GET` retorna `usageCount`). | `DELETE /cost-centers/:costCenterId` (`category:manage`): `0` em `financial_entries`, `recurrence_rules`, `financial_commitments`, `credit_card_purchases`, `credit_card_invoice_items`. | `422 RESOURCE_HAS_LINKS` + botão **Arquivar centro de custo**. |
| **6. Cartões de Crédito** | `PATCH /credit-cards/:cardId`: libera `currencyCode` se `0` compras, `0` pagamentos, `0` itens e `0` faturas não-`OPEN` (sincronizando `currency_code` nas faturas `OPEN` vazias e validando conta padrão). | `DELETE /credit-cards/:cardId` (`card:manage`): `0` compras, `0` pagamentos, `0` itens e `0` faturas não-`OPEN`. Apaga faturas `OPEN` vazias antes de excluir o cartão. | `422 RESOURCE_HAS_LINKS` + **Bloquear** / **Cancelar cartão**. |
| **7. Compras no Cartão** | `PATCH /credit-card-purchases/:purchaseId` (`card:manage`): se compra `ACTIVE` e **todas** parcelas em faturas `OPEN` com `0` pagamentos e `0` rolagens; recalcula parcelas via `InstallmentSplitter.splitMinor` e atualiza limite. | `DELETE /credit-card-purchases/:purchaseId` (`card:manage`): todas parcelas exclusivamente em faturas `OPEN` com `0` pagamentos e `0` rolagens; remove `credit_card_invoice_items` e a compra atomicamente. | `422 INVOICE_IMMUTABLE_STATE` + **Cancelar compra** / **Registrar estorno**. |
| **8. Reservas Financeiras** | `PATCH /reserves/:reserveId`: libera `currencyCode` se `0` `reserve_movements` e `0` `credit_card_payments` (sincroniza `reserve_schedules` e valida `linkedAccountId`). | `DELETE /reserves/:reserveId` (`reserve:manage`): `0` `reserve_movements` (saldo zero), `0` `credit_card_payments`, `0` orçamentos em ciclos fechados. Apaga `reserve_schedules` (cascade) + `DELETE /reserves/:reserveId/schedule` se `0` movimentos no cronograma. | `422 RESOURCE_HAS_LINKS` + **Concluir** / **Cancelar reserva**. |
| **9. Lançamentos Avulsos** | `PATCH /entries/:entryId` (`entry:update`): se `settledAmountMinor === 0n`, `0` `ledger_movements` e `originType === 'MANUAL'`, libera trocar `entryKind` e `currencyCode` (revalidando categoria e recalculando indexações se `INCOME`). | `DELETE /entries/:entryId` (`entry:cancel`): `settledAmountMinor === 0n` **e** `0` `ledger_movements`, `0` `bank_reconciliations`, `0` `reserve_movements`, `0` dependentes `index_base_entry_id` / divergências, respeitando `ClosedCycleGuard` e recalculando indexações por categoria/regra se `INCOME`. Limpa anexos em disco. | `422 IMMUTABLE_SETTLED_ENTRY` + atalho **Desfazer pagamento (Estorno)** ou **Cancelar**. |
| **10. Recorrências & Financiamentos** | `PATCH /recurrences/:ruleId`: se `0` parcelas liquidadas/no razão, libera `entryKind`, `currencyCode`, `frequency`, `nominalDay`, `weekday`, `startDate` e regenera ocorrências abertas.<br>`PATCH /commitments/:commitmentId` *(novo)*: edita metadados + se `0` parcelas pagas, edita `direction`, `currencyCode`, `totalAmountMinor`, `installmentsCount`, `frequency`, datas e recalcula parcelas. | `DELETE /recurrences/:ruleId` e `DELETE /commitments/:commitmentId` (`recurrence:manage`): `0` ocorrências/parcelas liquidadas ou com movimentos no razão, `0` dependentes `index_base_*`, `0` ciclos fechados (ou override auditado), `0` simulações `PROMOTED`. Apaga ocorrências/parcelas abertas e orçamentos em aberto atomicamente. | `422 RESOURCE_HAS_LINKS` + **Pausar / Encerrar recorrência** ou **Cancelar / Renegociar financiamento**. |

> **Observação Crítica sobre Estornos Prévios:** Se um lançamento ou parcela já teve um pagamento que foi posteriormente estornado, o razão `ledger_movements` ainda preserva os dois lançamentos append-only vinculados (`ENTRY_SETTLEMENT` + `REVERSAL`). Para nunca violar `REVOKE DELETE ON ledger_movements` nem apagar trilha contábil, o backend bloqueia `DELETE` físico nesses casos explicando o histórico no extrato e orientando o uso de **Cancelar**, enquanto todo lançamento errado **nunca liquidado** é excluído de forma definitiva e limpa (`RF-121`).

---

## 6. Contratos Zod (`packages/contracts/src/`) e Rotas HTTP (`/api/v1`)

### 6.1. Novos Tipos & Schemas em `packages/contracts`
- **`common/errors.ts`:** adicionar `"RESOURCE_HAS_LINKS"`, `"PAYMENT_METHOD_ACCOUNT_MISMATCH"`, `"PAYMENT_METHOD_INACTIVE"` ao `ErrorCodeSchema`.
- **`payment-method-presets.ts`:** `PaymentMethodKindSchema`, `AccountPaymentMethodPresetDto` e `DEFAULT_PAYMENT_METHODS_BY_ACCOUNT_TYPE`.
- **`ledger.ts`:**
  - `AccountPaymentMethodDtoSchema` (`id, organizationId, contextId, accountId, name, kind, isDefault, isActive, sortOrder, usageCount?, createdAt, updatedAt`);
  - `CreateAccountPaymentMethodInputSchema`, `CreateAccountPaymentMethodRequestSchema`, `UpdateAccountPaymentMethodRequestSchema`;
  - `CreateAccountRequestSchema` adiciona `paymentMethods?: CreateAccountPaymentMethodInput[]`;
  - `UpdateAccountRequestSchema` adiciona `currencyCode?: CurrencyCode`;
  - `CreateEntryRequestSchema` & `UpdateEntryRequestSchema`: `description: z.string().trim().max(200).nullable().optional()`, `expectedPaymentMethodId: UuidSchema.nullable().optional()`; `UpdateEntryRequestSchema` adiciona `entryKind`, `currencyCode`, `autoDeriveDescription?: boolean`;
  - `ImmediateSettlementInputSchema`, `SettleEntryRequestSchema` adicionam `paymentMethodId?: Uuid | null`; `CreateTransferRequestSchema` adiciona `sourcePaymentMethodId?: Uuid | null`, `destinationPaymentMethodId?: Uuid | null`;
  - `FinancialEntryDtoSchema` & `LedgerMovementDtoSchema` & `TransferDtoSchema` adicionam os respectivos campos `paymentMethodId` / `paymentMethodName` + `isDescriptionAutoDerived` + `categoryName` / `subcategoryName`.
- **`cards.ts`, `reserves.ts`, `planning.ts`, `organization.ts`:** adicionam `paymentMethodId` / `expectedPaymentMethodId`, `currencyCode` nas edições elegíveis, `UpdateCardPurchaseRequestSchema`, `UpdateCommitmentRequestSchema`, campos estruturais opcionais em `UpdateRecurrenceRequestSchema`, `usageCount` opcional em `CostCenterDtoSchema` e `nature` opcional em `UpdateCategoryRequestSchema`.

### 6.2. Novos e Estendidos Endpoints HTTP (`/api/v1`)

| Módulo | Método e Rota | Permissão | Regra Principal / Resposta `2xx` |
| :--- | :--- | :--- | :--- |
| **Ledger** | `GET /accounts/:accountId/payment-methods` | `account:read` | `200`: lista formas da conta com `usageCount`. |
| **Ledger** | `POST /accounts/:accountId/payment-methods` | `account:write` | `201`: cria forma (usado também no `+ Nova forma` *inline*). |
| **Ledger** | `POST /accounts/:accountId/payment-methods/apply-defaults` | `account:write` | `200`: aplica sugestões faltantes do `accountType` (`RF-117.4`). |
| **Ledger** | `PATCH /payment-methods/:paymentMethodId` | `account:write` | `200`: edita nome, tipo, padrão, ativa ou ordem. |
| **Ledger** | `DELETE /payment-methods/:paymentMethodId` | `account:write` | `204` se `0` vínculos; senão `422 RESOURCE_HAS_LINKS`. |
| **Ledger** | `DELETE /accounts/:accountId` | `account:write` | `204` se `0` movimentos/reservas/cartões/lançamentos/recorrências/compromissos. |
| **Ledger** | `DELETE /entries/:entryId` | `entry:cancel` | `204` se `settledAmountMinor = 0` e `0` vínculos no razão/conciliação/reserva. |
| **Organization** | `DELETE /contexts/:contextId` | `context:manage` | `204` se vazio e houver outro perfil `ACTIVE` na org. |
| **Organization** | `DELETE /cost-centers/:costCenterId` | `category:manage` | `204` se `0` vínculos nos 5 módulos. |
| **Credit** | `DELETE /credit-cards/:cardId` | `card:manage` | `204` se `0` compras, `0` pagamentos e `0` faturas fechadas/pagas. |
| **Credit** | `PATCH /credit-card-purchases/:purchaseId` | `card:manage` | `200`: edita compra e recalcula parcelas se todas faturas estiverem `OPEN` sem pagamento. |
| **Credit** | `DELETE /credit-card-purchases/:purchaseId` | `card:manage` | `204` nas mesmas condições de fatura `OPEN` sem pagamento. |
| **Reserves** | `DELETE /reserves/:reserveId` | `reserve:manage` | `204` se saldo `0` e `0` `reserve_movements` / pagamentos. |
| **Reserves** | `DELETE /reserves/:reserveId/schedule` | `reserve:manage` | `204` se `0` `reserve_movements` ligados ao cronograma. |
| **Planning** | `DELETE /recurrences/:ruleId` | `recurrence:manage` | `204` se `0` ocorrências liquidadas e `0` dependentes externos. |
| **Planning** | `PATCH /commitments/:commitmentId` | `recurrence:manage` | `200`: edita metadados sempre; edita valores/datas/parcelas se `0` pagas. |
| **Planning** | `DELETE /commitments/:commitmentId` | `recurrence:manage` | `204` se `0` parcelas liquidadas/ligadas no razão. |

---

## 7. Diretrizes de Interface Web, Guia `?` e Plano de Implementação

1. **Seletor Reativo `PaymentMethodSelector` & Fluxo Limpo Sem `Descrição` (`PD-01`, `PD-02`, `PD-04`):**
   - `PaymentMethodSelector.tsx` recebe `accountId`, `value`, `onChange`, `requiredHintMode` (`SETTLED` vs `PLANNED`), lista em memória do workspace/cache (< 50 ms ao trocar banco — `RNF-078`) e exibe popover *inline* `+ Nova forma` sem resetar qualquer campo preenchido.
   - `QuickEntryDrawer.tsx` e `EditEntryModal.tsx` removem integralmente o input `Descrição`, ordenando o formulário principal conforme `RF-124.2` (*Valor/Regra % ➔ Categoria/Subcategoria ➔ Situação + Data ➔ Conta + Forma de pagamento ➔ Mais opções recolhido com Observações*).
   - `LedgerPage.tsx`, `EntryDetailDrawer.tsx`, `OverviewPage.tsx`, `CashFlowPage.tsx` e `DreDrillDownDrawer.tsx` utilizam `formatEntryDisplayTitle` evitando repetição visual (`RF-125.3`) e preservando descrições próprias anteriores à `TASK-011` (`RF-126.1`).
2. **Exclusão Segura Guiada & Desvio Educativo (`SafeDeleteConfirmModal`, `RF-122.2`):**
   - Todas as 10 telas cadastrais/operacionais expõem o botão **`Excluir`** separado de *Arquivar*/*Cancelar*, abrindo diálogo explícito com nome/valor e aviso de irreversibilidade (`RNF-079`). Quando o backend retornar `422 RESOURCE_HAS_LINKS` / `IMMUTABLE_SETTLED_ENTRY` / `INVOICE_IMMUTABLE_STATE`, a UI exibe a explicação humana e o botão imediato da alternativa segura (*Arquivar*, *Inativar*, *Desfazer pagamento (Estorno)* ou *Conferir saldo*).
3. **Atualização do Guia `?` (`RNF-080`):** Atualizar `apps/web/src/shared/help/helpCatalog.ts` documentando formas de pagamento por conta, lançamentos guiados por categoria e o fluxo correto de editar/excluir vs estornar/arquivar.
4. **Fases de Entrega e Gate de Verificação:**
   - **Fase 10A (Design Visual — `DESIGN_PROPOSAL`):** Elaboração de [TASK-011-design.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/ui/TASK-011-design.md) pelo `frontend-engineer` para aprovação visual antes da codificação de telas.
   - **Fase 10B (Backend & Migração `0009` — `developer`):** Migração `0009`, `deploy/scripts/restore.sh` (`v_expected_count := 35`), contratos `@finance/contracts`, serviços e endpoints + suíte de integração PostgreSQL cobrindo **todos os 10 Cenários Gherkin** de [TASK-011-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-011-requirements.md).
   - **Fase 10C (Frontend React — `frontend-engineer`):** Implementação de `PaymentMethodSelector`, remoção de `Descrição`, filtros/CSV, modais de edição ampliada e exclusão segura nas 10 telas + atualização do guia `?` com testes Vitest/Testing Library.

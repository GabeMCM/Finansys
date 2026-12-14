# TASK-011 — Registros de Decisão Arquitetural (Formas de Pagamento por Banco, Autonomia Completa ao `OWNER` e Remoção de Descrição nos Lançamentos)

- **Projeto:** SaaS de Gestão Financeira Multiempresa / Multicontexto
- **Demanda:** TASK-011 (Formas de Pagamento Vinculadas à Conta Bancária, Autonomia de Edição/Exclusão Segura ao `OWNER` e Derivação de Lançamentos por Categoria)
- **Data:** 2026-12-14
- **Responsável:** Solution Architect
- **Documentos Relacionados:**
  - Requisitos Aprovados: [TASK-011-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-011-requirements.md)
  - Arquitetura Etapa 10: [TASK-011-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-011-architecture.md)
  - ADRs Anteriores: [TASK-001-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-001-adr.md) a [TASK-008-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-008-adr.md)
  - Controle da Demanda: [TASK-011.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-011.md)

---

## Índice de Decisões

| ID | Título | Status | Origem / Regra Associada |
| :--- | :--- | :--- | :--- |
| **ADR-036** | Tabela `account_payment_methods` Sob PostgreSQL 18 RLS Fail-Closed (`v_expected_count := 35`), FKs Compostas por Conta e Presets Inteligentes por `AccountType` | Aprovado em Arquitetura (`PD-02`) | `PD-02`, `RF-117`, `RNF-078` |
| **ADR-037** | Alcance Multi-Módulo das Formas de Pagamento Bancárias (Lançamentos, Liquidações, Faturas, Transferências, Reservas, Recorrências e Compromissos) | Aprovado em Arquitetura (`PD-01`, `PD-02`) | `PD-01`, `PD-02`, `RF-118`, `RF-119` |
| **ADR-038** | Autonomia Completa de Edição e Exclusão Definitiva Segura ao `OWNER` via Fronteira de Imutabilidade Contábil (`0` Movimentações / Fatura Aberta) + Lock `FOR UPDATE` | Aprovado em Arquitetura (`PD-03`) | `PD-03`, `RF-120`–`RF-123`, `RNF-077`, `RNF-079` |
| **ADR-039** | Remoção do Campo `Descrição` nos Lançamentos com Derivação Determinística via Categoria/Subcategoria (`is_description_auto_derived`), Busca Abrangente e Zero Repetição Visual | Aprovado em Arquitetura (`PD-04`) | `PD-04`, `RF-124`–`RF-126`, `RNF-080` |

---

## ADR-036: Tabela `account_payment_methods` Sob PostgreSQL 18 RLS Fail-Closed (`v_expected_count := 35`), FKs Compostas por Conta e Presets Inteligentes por `AccountType`

- **Status:** Proposto conforme Decisão PO Aprovada (`PD-02` Opção A)
- **Data:** 2026-12-14

### Contexto
Até a Etapa 9, o cadastro de `financial_accounts` não possuía meios/formas de pagamento aceitos por conta bancária (ex.: PIX, Cartão de Débito, TED/Transferência, Boleto, Dinheiro em Espécie). Era necessário estruturar o vínculo estrito entre cada conta e suas formas de pagamento disponíveis, permitindo sugestões padrão inteligentes por tipo de conta, definição de forma padrão por conta, criação rápida *inline*, inativação e exclusão segura, sem quebrar isolamento multi-tenant nem o verificador de restore (`deploy/scripts/restore.sh`).

### Decisão Adotada
1. **Entidade Relacional Própria (`account_payment_methods`):**
   - Criar `account_payment_methods` na migração `0009_payment_methods_and_autonomy_stage10.sql` vinculada via chave composta `(account_id, organization_id, context_id) REFERENCES financial_accounts(id, organization_id, context_id) ON DELETE CASCADE`.
   - Expor chaves únicas `UNIQUE (id, organization_id, context_id, account_id)` e `UNIQUE (id, organization_id, context_id)` para que tabelas consumidoras garantam integridade física entre banco e forma de pagamento dentro do mesmo tenant e contexto.
   - Garantir unicidade de nome case-insensitive por conta (`apm_acc_name_uq`) e no máximo uma forma padrão ativa por conta via índice parcial único (`apm_acc_default_uq` `WHERE is_default = true AND is_active = true`).
   - Aplicar `ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY` (`organization_id = app_current_org_id()`), `GRANT SELECT, INSERT, UPDATE, DELETE TO finance_app` e atualizar `deploy/scripts/restore.sh` (`v_expected_count := 35` + inclusão de `'account_payment_methods'`).
2. **Presets Compartilhados & Backfill Não-Destrutivo (`PD-02` Opção A):**
   - Definir catálogo determinístico compartilhado em `@finance/contracts` (`DEFAULT_PAYMENT_METHODS_BY_ACCOUNT_TYPE`):
     - `CHECKING`: *PIX* (padrão), *Cartão de Débito*, *TED / Transferência*, *Boleto Bancário*, *Débito Automático*;
     - `SAVINGS`: *PIX* (padrão), *Transferência / TED*;
     - `DIGITAL_WALLET`: *PIX* (padrão), *Saldo da Carteira*;
     - `CASH`: *Dinheiro em Espécie* (padrão);
     - `INVESTMENT`: *Transferência / Resgate* (padrão), *PIX*;
     - `OTHER`: *PIX* (padrão), *Transferência*.
   - Na criação de conta (`POST /contexts/:contextId/accounts`), aceitar lista opcional customizada pelo usuário (`paymentMethods[]`) ou aplicar os presets do `accountType` automaticamente quando omitida.
   - Em `0009`, executar *backfill* idempotente apenas para contas pré-existentes que possuam `0` formas cadastradas, além de endpoint explícito `POST /accounts/:accountId/payment-methods/apply-defaults` (`RF-117.4`).

### Alternativas Consideradas e Motivo do Descarte
- **Armazenar formas de pagamento como array `TEXT[]` ou `JSONB` em `financial_accounts`:** Impediria FK composta nas tabelas de movimentações/lançamentos, inviabilizaria contagem rápida de vínculos antes de excluir/renomear com preservação histórica e complicaria filtros indexados no extrato.
- **Catálogo global único compartilhado por todas as contas:** Violaria o requisito central do PO de que cada conta possui suas próprias formas (ex.: Carteira só tem *Dinheiro*, Itaú tem *PIX* e *Boleto*).

### Consequências e Mitigações
- **Positivas:** Integridade referencial física entre `account_id` e `payment_method_id`, filtragem instantânea, exclusão segura quando sem histórico e inativação preservando relatórios passados.
- **Negativas / Riscos:** Concorrência ao alternar `is_default = true` em duas abas.
- **Mitigação:** Adquirir lock `FOR UPDATE` sobre as linhas de `account_payment_methods` da conta, desmarcar o padrão anterior antes de marcar o novo padrão na mesma transação e respaldar com o índice único parcial `apm_acc_default_uq`.

---

## ADR-037: Alcance Multi-Módulo das Formas de Pagamento Bancárias (Lançamentos, Liquidações, Faturas, Transferências, Reservas, Recorrências e Compromissos)

- **Status:** Proposto conforme Decisões PO Aprovadas (`PD-01` Opção A, `PD-02` Opção A)
- **Data:** 2026-12-14

### Contexto
Operações que movimentam contas bancárias estão distribuídas entre Lançamentos (`financial_entries` / `ledger_movements`), Transferências (`transfers`), Faturas de Cartão (`credit_card_payments`), Reservas (`reserve_movements`), Recorrências (`recurrence_rules`) e Compromissos (`financial_commitments`).

### Decisão Adotada
1. **Colunas com FK Composta de Conta×Forma:**
   - `financial_entries.expected_payment_method_id` + `recurrence_rules.expected_payment_method_id` + `financial_commitments.expected_payment_method_id` com FK composta `(..., organization_id, context_id, expected_account_id)` e `CHECK (expected_payment_method_id IS NULL OR expected_account_id IS NOT NULL)`.
   - `ledger_movements.payment_method_id` e `credit_card_payments.payment_method_id` com FK composta `(payment_method_id, organization_id, context_id, account_id)`.
   - `transfers.source_payment_method_id` (FK composta para `(source_context_id, source_account_id)`) e `transfers.destination_payment_method_id` (FK composta para `(target_context_id, target_account_id)`).
   - `reserve_movements.payment_method_id` com FK composta `(payment_method_id, organization_id, context_id)` validada por trigger SQL `enforce_reserve_movement_payment_method_account()` contra a conta vinculada ao movimento bancário/transferência/pagamento de fatura (e proibida em aportes puramente `VIRTUAL`).
   - Atualizar `prevent_ledger_movement_mutation()` e `prevent_reserve_movement_mutation()` para preservar imutabilidade de `payment_method_id`, propagando automaticamente `payment_method_id` para linhas compensatórias de `REVERSAL` (estorno).
2. **Compatibilidade de Contrato vs. Fluxo Guiado na UI (`PD-02`):**
   - Nos contratos Zod da API, os campos `paymentMethodId` / `expectedPaymentMethodId` permanecem opcionais (`nullable().optional()`) para preservar 100% de retrocompatibilidade com registros anteriores à `TASK-011`, integrações programáticas e suítes existentes. Quando informados, o backend exige que a forma esteja **ativa** e pertença exatamente à `accountId` e `contextId` da operação (`422 PAYMENT_METHOD_ACCOUNT_MISMATCH` / `PAYMENT_METHOD_INACTIVE`).
   - No `settleEntryInTx`, caso `paymentMethodId` não seja enviado explicitamente mas `entry.expectedPaymentMethodId` pertença à mesma `accountId` da liquidação (e esteja ativo), o sistema herda automaticamente essa forma prevista; no frontend (`QuickEntryDrawer`, `EntryActionModals`, `PayInvoiceDrawer`), ao selecionar conta bancária em operações já pagas/recebidas (`PD-02`), a UI pré-seleciona automaticamente a forma padrão da conta (ou exige escolha quando houver formas ativas sem padrão, oferecendo `+ Nova forma` *inline*). Nos fluxos complementares (`TransfersPage`, `ReserveContributionDrawer`, `ReserveRedemptionDrawer`, `ReserveDetailDrawer`, `CommitmentDrawer`, `PLANNED`/`PENDING`), a seleção permanece opcional sem burocratizar.

### Alternativas Consideradas e Motivo do Descarte
- **Exigir `paymentMethodId NOT NULL` no banco de dados e na API para todo pagamento:** Impediria migrar histórico sem inventar formas falsas nos lançamentos antigos e quebraria clientes/fluxos de contas sem formas configuradas.
- **Armazenar `payment_method_id` apenas em `financial_entries`:** Não registraria quando uma despesa prevista como *Boleto* no Banco A acabou sendo paga via *PIX* no Banco B (`RF-119.1`), nem cobriria Transferências, Faturas e Reservas (`PD-01`).

### Consequências e Mitigações
- **Positivas:** Rastreabilidade fiel por conta em todo o sistema, filtro de extrato/lançamentos e coluna `Forma_de_Pagamento` no CSV (`RF-119.2`), com zero regressão em dados legados.
- **Negativas / Riscos:** Troca de `expectedAccountId` no `PATCH /entries/:id` deixando `expectedPaymentMethodId` antigo inconsistente.
- **Mitigação:** Sempre que `expectedAccountId` mudar sem envio explícito de `expectedPaymentMethodId`, validar compatibilidade ou limpar `expectedPaymentMethodId = null` (ou re-aplicar padrão se desejado na UI) antes do `UPDATE`, garantindo aderência ao `CHECK` e FK composta.

---

## ADR-038: Autonomia Completa de Edição e Exclusão Definitiva Segura ao `OWNER` via Fronteira de Imutabilidade Contábil (`0` Movimentações / Fatura Aberta) + Lock `FOR UPDATE`

- **Status:** Proposto conforme Decisão PO Aprovada (`PD-03` Opção A)
- **Data:** 2026-12-14

### Contexto
Diversas entidades impediam edições legítimas (ex.: corrigir moeda ou saldo inicial de conta vazia, moeda de cartão/reserva sem uso, dados de compra no cartão em fatura aberta, `entryKind`/`currencyCode` de lançamento nunca pago, parâmetros de financiamento/recorrência sem parcelas pagas) e não possuíam ação `DELETE` segura, acumulando registros arquivados ou cancelados indesejados. O PO determinou autonomia total ao `OWNER` para editar e excluir definitivamente qualquer cadastro/lançamento que não fira saldos bancários reais ou faturas fechadas/pagas.

### Decisão Adotada
1. **Fronteira Única de Integridade Contábil (`0` Vínculos no Razão / Fatura Não-Paga):**
   - **Permitida Edição Ampliada e Exclusão Física (`DELETE`)** exclusivamente sob lock transacional `SELECT ... FOR UPDATE` garantindo:
     - **Contas (`financial_accounts`):** `0` `ledger_movements` para editar saldo inicial/data inicial/moeda (moeda também exige `0` entradas/reservas/cartões/recorrências/compromissos vinculados); para `DELETE`, `0` em todas essas referências (`transfers`, `bank_reconciliations`, `reserve_schedules`, `credit_card_payments`, etc.) — `account_payment_methods` é removida em cascata.
     - **Formas de Pagamento (`account_payment_methods`):** `DELETE` permitido com `0` vínculos nas 7 tabelas de referência (`financial_entries`, `ledger_movements`, `transfers`, `credit_card_payments`, `reserve_movements`, `recurrence_rules`, `financial_commitments`).
     - **Perfis Financeiros (`financial_contexts`):** edição de moeda/timezone com `0` histórico operacional; `DELETE` exigindo outro perfil `ACTIVE` restante na organização e `0` contas/lançamentos/cartões/reservas/recorrências/compromissos/ciclos/simulações/divergências (limpando apenas `cost_centers` vazios antes da exclusão em cascata de `categories`).
     - **Categorias (`categories`):** manter proteção exclusiva das 3 categorias técnicas (`systemCode IN ('RECONCILIATION_ADJUSTMENT_INCOME', 'RECONCILIATION_ADJUSTMENT_EXPENSE', 'CREDIT_CARD_CHARGES')`) contra `DELETE`, inativação, rebaixamento e troca de natureza, permitindo ao `OWNER` inclusive personalizar nome/cor/ícone/ordem delas (já que o motor consulta `systemCode`); demais categorias seguem `ADR-034`.
     - **Centros de Custo (`cost_centers`):** `DELETE` quando `0` vínculos nos 5 módulos (`entries`, `recurrences`, `commitments`, `card_purchases`, `card_invoice_items`).
     - **Cartões e Compras (`credit_cards`, `credit_card_purchases`):** troca de moeda / `DELETE /credit-cards/:id` com `0` compras/pagamentos/faturas não-abertas (apagando faturas `OPEN` vazias criadas no onboarding); `PATCH` e `DELETE /credit-card-purchases/:id` quando todas as parcelas estiverem exclusivamente em faturas `OPEN` com `0` pagamentos e `0` rolagens.
     - **Reservas (`financial_reserves`, `reserve_schedules`):** troca de moeda / `DELETE /reserves/:id` com `0` `reserve_movements` (saldo zero e sem histórico), `0` `credit_card_payments` e sem orçamento em ciclo fechado; `DELETE /reserves/:id/schedule` quando `0` movimentos vinculados ao cronograma.
     - **Lançamentos (`financial_entries`):** edição de `entryKind` e `currencyCode` (para `originType = 'MANUAL'`) e `DELETE /entries/:id` apenas quando `settledAmountMinor === 0n` **e** `0` linhas em `ledger_movements`, `bank_reconciliations`, `reserve_movements` e `index_base_entry_id` (lote estornado mantém histórico no `ledger_movements`, devendo usar `Cancelar`), respeitando `ClosedCycleGuard` e recalculando despesas indexadas por categoria/regra se `INCOME`.
     - **Recorrências e Financiamentos (`recurrence_rules`, `financial_commitments`):** com `0` parcelas liquidadas/ligadas no razão, permitir editar estrutura (`tipo`, `moeda`, `valor`, `frequência`, `parcelas`, `datas` — regenerando parcelas abertas) e `DELETE` definitivo removendo em cascata as parcelas em aberto (desde que sem dependentes `index_base_recurrence_rule_id` ou ciclos fechados).
2. **Privilégio Estrito ao `OWNER` + Auditoria Imutável + Bloqueio Educativo (`RF-122`, `RF-123`):**
   - O papel `OWNER` continua com passe livre em `AuthorizationService.requireContextPermission`, enquanto `MANAGER`/`OPERATOR`/`CUSTOM` obedecem às permissões granulares já existentes (`account:write`, `entry:cancel`, `card:manage`, etc.).
   - Quando um vínculo impedir edição/exclusão, retornar HTTP `422` (`RESOURCE_HAS_LINKS`, `IMMUTABLE_SETTLED_ENTRY`, `INVOICE_IMMUTABLE_STATE`, etc.) com contagem exata e atalho visual na UI para a alternativa segura (**Arquivar**, **Inativar**, **Desfazer pagamento (Estorno)**, **Conferir saldo**).
   - Todas as edições estruturais e exclusões definitivas gravam evento auditável em `audit_logs` com `beforeState` completo.

### Alternativas Consideradas e Motivo do Descarte
- **Exclusão em cascata ignorando `ledger_movements` ou faturas fechadas:** Corromperia saldos bancários históricos e demonstrativos já fechados, além de colidir com `REVOKE DELETE` em PostgreSQL nas tabelas append-only.
- **Permitir edição/exclusão sem verificação explícita de todas as FKs secundárias:** Resultaria em erros crus `23503 foreign key violation` de banco em vez de mensagens humanas com atalho seguro.

### Consequências e Mitigações
- **Positivas:** Zero acúmulo de registros errados/de teste, máxima produtividade ao `OWNER` e proteção 100% determinística do razão bancário e DRE.
- **Negativas / Riscos:** Complexidade maior na verificação de dependências antes do `DELETE`.
- **Mitigação:** Encapsular contagens de dependência e bloqueios `FOR UPDATE` em helpers dedicados por módulo com testes de integração cobrindo cenários com `0` vs `>= 1` vínculos e estornos prévios.

---

## ADR-039: Remoção do Campo `Descrição` nos Lançamentos com Derivação Determinística via Categoria/Subcategoria (`is_description_auto_derived`), Busca Abrangente e Zero Repetição Visual

- **Status:** Proposto conforme Decisão PO Aprovada (`PD-04` Opção A)
- **Data:** 2026-12-14

### Contexto
Nos formulários de **Novo Lançamento** e **Editar Lançamento** (`Despesa` e `Receita`), o campo obrigatório `Descrição` repetia a informação já expressa por `Categoria · Subcategoria`, tornando o registro mais lento e causando redundância visual na tabela de Lançamentos.

### Decisão Adotada
1. **Remoção do Campo na UI de Lançamentos (`RF-124`, `PD-04`):**
   - Remover o input `Descrição` de `QuickEntryDrawer` e `EditEntryModal`, mantendo `Observações` opcional dentro do bloco `"Mais opções"`. Preservar o campo identificador em Transferências, Compras no Cartão (`Estabelecimento`), Financiamentos (`Nome do contrato`) e Recorrências (`Nome da conta fixa`).
2. **Derivação Backend com Rastreamento `is_description_auto_derived` (`RF-125`, `RF-126`):**
   - Manter `financial_entries.description TEXT NOT NULL` no banco (garantindo compatibilidade total com `ledger_movements`, alertas, DRE, Fluxo de Caixa e CSV) e adicionar `is_description_auto_derived BOOLEAN NOT NULL DEFAULT false`.
   - Em `CreateEntryRequest` e `UpdateEntryRequest`, tornar `description` opcional/nulável. Quando omitida ou vazia na criação, o backend deriva automaticamente **`Categoria · Subcategoria`** (ou **`Categoria`** se sem subcategoria) e grava `is_description_auto_derived = true`.
   - Na edição (`PATCH /entries/:id`), se `is_description_auto_derived === true` e a categoria/subcategoria mudar (sem envio de `description` manual), o backend recalcula automaticamente `description` para refletir a nova classificação (`RF-125.2`). Lançamentos legados com descrição própria (`is_description_auto_derived = false`, ex.: `"Padaria do Zé"`) permanecem preservados (`RF-126.1`).
3. **Busca Multicampo e Apresentação Sem Duplicidade:**
   - Expandir `LedgerService.listEntries` (`search`) para pesquisar em `description`, `notes`, `categories.name` (pai e subcategoria) e `account_payment_methods.name` (`RF-125.4`).
   - Padronizar no frontend o helper `formatEntryDisplayTitle`, ocultando a linha secundária redundante quando `isDescriptionAutoDerived` for verdadeiro ou quando `description` coincidir com `Categoria · Subcategoria` (`RF-125.3`).

### Alternativas Consideradas e Motivo do Descarte
- **Tornar `financial_entries.description` `NULL` ou removê-la do banco:** Exigiria dezenas de `COALESCE` em relatórios DRE, Fluxo de Caixa, Movimentações Bancárias, Alertas de Vencimento e Divergências Indexadas, arriscando células em branco.

### Consequências e Mitigações
- **Positivas:** Lançamentos em segundos com zero redundância visual, atualização automática coerente ao reclassificar categoria e 100% de compatibilidade com histórico, extratos e exportações.
- **Negativas / Riscos:** Quando uma categoria for renomeada ou mesclada (`OrganizationModuleService`), lançamentos com `is_description_auto_derived = true` manteriam o texto derivado anterior se não forem sincronizados.
- **Mitigação:** Na extensão de `updateCategory` (ao renomear) e `reparentCategory` / `mergeCategory` (Etapa 9), sincronizar em conjunto `financial_entries.description` nos registros onde `is_description_auto_derived = true`!

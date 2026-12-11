# TASK-010 — Direção Visual, Estabilidade de Digitação e Glossário Claro

- **Demanda:** TASK-010
- **Referência de Produto:** [TASK-010-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-010-requirements.md) (`RF-110` a `RF-116`, `RNF-072` a `RNF-075`, `PD-01` a `PD-05`)
- **Identidade Visual:** *Precision Ledger Editorial* (tons neutros de papel e ardósia, alto contraste tipográfico, zero ruído decorativo)

---

## 1. Estabilidade Absoluta de Foco e Digitação (`RNF-074`)

1. **Contêineres `Drawer` e `Modal`:**
   - Separação estrita entre o ciclo de abertura/fechamento (`[open]`) e a referência do callback `onClose` (armazenada em `onCloseRef`), eliminando re-execuções do `useEffect` de foco durante re-renders do componente pai enquanto o painel permanece aberto.
   - Restauração de foco para `previousFocusRef` executada exclusivamente no fechamento efetivo (`open: true -> false`).
   - Foco inicial prioriza o primeiro campo de formulário editável dentro do conteúdo (`input:not([type="hidden"]), select, textarea`) e marca o botão de fechar (`×`) com `data-dialog-close="true"`, evitando roubar o cursor para o cabeçalho.
2. **`CurrencyInput`:**
   - Proteção combinada (`isFocused` + `document.activeElement === inputRef.current`) no efeito de sincronização de `textValue`, impedindo re-formatações ou apagamento parcial durante digitação rápida.
3. **Hooks de Inicialização e Debounce:**
   - Padronização de `prevOpenRef` / chave primitiva estável nos efeitos de abertura/reset em todos os drawers e modais (`QuickEntryDrawer`, `SettleEntryModal`, `ReserveDrawer`, `ReserveContributionDrawer`, `ReserveRedemptionDrawer`, `ReserveClosingModal`, `OccurrenceScopeEditModal`, `CardPurchaseDrawer`, `RecurrenceRuleDrawer`, `CommitmentDrawer`, `CategoryFormDrawer`, `ReorganizeCategoryModal`, `InlineCategoryCreatePopover`).
   - Debounce de `250ms` na busca textual de `LedgerPage` e no cálculo `rolloverPreview` de `PayInvoiceDrawer`.

---

## 2. Destaque da Conta / Banco e Criação *Inline* (`RF-110`, `RF-111`, `RF-112`)

1. **Hierarquia Visual no `QuickEntryDrawer`:**
   - O seletor de conta financeira sai da seção secundária e passa a ocupar card destacado logo após o seletor de situação (`Já foi pago?` / `Já recebeu?`), visível imediatamente na abertura sem expandir `"Mais opções"`.
   - Rótulos contextuais diretos:
     - Despesa paga: **`Conta / Banco de saída`**
     - Despesa a pagar: **`Conta / Banco previsto de saída`**
     - Receita recebida: **`Conta / Banco de entrada`**
     - Receita a receber: **`Conta / Banco previsto de entrada`**
   - Cada opção exibe `Nome da conta · Saldo atual` (ex.: `Nubank · R$ 2.500,00`), com atualização coerente da moeda.
   - No modo `"Ainda vou pagar"` / `"Ainda vou receber"`, permite explicitamente `"Definir depois (no pagamento)"` / `"Definir depois (no recebimento)"` (`value=""`) sem forçar seleção automática.
   - Quando utilizado `"Pagar utilizando uma reserva financeira"`, pré-seleciona automaticamente a conta bancária vinculada à reserva (mantendo edição livre e destaque explicativo).
2. **Criação Rápida *Inline* (`InlineAccountCreateModal` em Portal `z-[60]`):**
   - Exibida tanto quando não há conta ativa cadastrada no perfil (`+ Cadastrar conta / banco`) quanto ao lado do rótulo (`+ Nova`), no `QuickEntryDrawer`, no `SettleEntryModal` e no `PayInvoiceDrawer`.
   - Cria a conta sem desmontar ou limpar nenhum dado já preenchido no formulário pai e a seleciona automaticamente.
3. **Edição de Lançamento Avulso e Conta Real Movimentada:**
   - Novo `EditEntryModal` acionado em `EntryDetailDrawer` (`"Editar lançamento"`) para lançamentos avulsos não cancelados, respeitando restrições de valores já pagos e intervenção em ano encerrado.
   - Exibição prioritária da **conta real movimentada** (`lastSettledAccountId` / `settledAccountIds` com fallback em `expectedAccountId`) na tabela de lançamentos e na ficha de detalhes.
   - Atalho direto **`"+ Lançar nesta conta"`** em `AccountsPage` e `OverviewPage`.

---

## 3. Padronização Completa do Vocabulário Claro (`PD-02`, `PD-03`, `PD-05`)

Substituição uniforme em toda a UI, mensagens de erro/toast, histórico de auditoria, exportações CSV/impressão, `Badge` e `helpCatalog.ts` + `UserGuideDrawer.tsx`:
- `Contextos Financeiros` → **`Perfis Financeiros`**
- `Visão Geral` → **`Painel do Perfil`** | `Visão Consolidada` → **`Visão Consolidada (Todos os Perfis)`**
- `Extrato & Movimentações` → **`Lançamentos & Extrato`** (`Contas a Pagar / Receber & Lançamentos` e `Movimentação Bancária Real (Por Conta)`)
- `Contas & Conciliação` → **`Contas & Bancos`** / **`Conferir saldo com o banco`**
- `Compromissos` → **`Financiamentos & Parcelamentos`**
- `Ciclos Anuais` → **`Planejamento Anual`** | `Simulador What-If` → **`Simulador (E se...?)`**
- `Relatórios & DRE` → **`Relatórios & Resultado (DRE)`** (com subseção **`Lucro e Gastos (DRE)`**)
- `Liquidar / Liquidação` → **`Pagar / Receber`** | `Estornar` → **`Desfazer pagamento (Estorno)`**
- `Data de competência` → **`Mês de referência (Resultado / DRE)`**
- `Natureza orçamentária` → **`Como estimar no próximo ano`**
- `Aporte / Resgate` → **`Guardar na reserva (Aporte)` / `Retirar da reserva (Resgate)`**

---
task_id: "TASK-004"
status: "WAITING_APPROVAL"
agent: "frontend-engineer"
skill: "design-craft"
design_direction: "Precision Ledger Editorial — Extensão Etapa 5 (Cartões de Crédito, Faturas, Parcelamentos até 120x, Rolagem Editável e Compras Internacionais)"
related_documents:
  - "docs/product/TASK-004-requirements.md"
  - "docs/architecture/TASK-004-architecture.md"
  - "docs/decisions/TASK-004-adr.md"
  - "docs/ui/TASK-001-design.md"
  - "docs/ui/TASK-002-design.md"
  - "docs/ui/TASK-003-design.md"
  - ".tasks/active/TASK-004.md"
---

# Proposta de Direção Visual e Arquitetura de Interface — Etapa 5 (Cartões de Crédito & Faturas)

> **Estado:** Aguardando aprovação explícita do Product Owner (`WAITING_APPROVAL`) antes de iniciar a implementação em `apps/web/src/features/cards/` e integrações correlatas.

---

## 1. Sumário Executivo, Diretriz de Agilidade do PO e Continuidade Estética

Esta especificação estende o sistema visual **`Precision Ledger Editorial`** definido em [TASK-001-design.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/ui/TASK-001-design.md), [TASK-002-design.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/ui/TASK-002-design.md) e [TASK-003-design.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/ui/TASK-003-design.md) para materializar a **Etapa 5 — Cartões de Crédito, Gestão de Faturas, Parcelamentos sem Dízimas, Rolagem Parcial e Compras Internacionais**:

1. **Painel de Cartões (`CreditCardsPage.tsx` em `/cards`):** Visão consolidada dos cartões do contexto ativo com limite total/utilizado/disponível, barra de consumo limpa, dia de corte/vencimento, resumo imediato da fatura atual e botão rápido **`+ Nova compra`**;
2. **Detalhamento Cronológico da Fatura (`InvoiceDetailPage.tsx` em `/cards/invoices/:invoiceId`):** Seletor horizontal de faturas (`Anterior`, `Atual`, `Próximas`), composição por categoria e parcelas (`3/10`), distinção explícita entre despesas do vencimento e itens neutros no DRE (`Principal rolado` / `Saldo credor`), alerta não-bloqueante de limite excedido e **reabertura em 1 clique** de fatura fechada ainda não paga;
3. **Lançamento Ágil e Retroativo (`CardPurchaseDrawer.tsx`):** Compra à vista ou parcelada em `1` a `120` parcelas com prévia exata dos centavos residuais na 1ª parcela (`PD-05`), compra internacional com moeda original + cotação PTAX/Frankfurter sugerida (`PD-06` / `PD-04`) e sugestão automática da fatura alvo com troca livre entre faturas abertas para compras retroativas (`PD-01`);
4. **Pagamento & Rolagem Assistida (`PayInvoiceDrawer.tsx`):** Quitação integral (ou antecipada), quitação direta utilizando uma **Reserva Financeira** (`PD-06` sem dupla contagem) e pagamento parcial com rolagem calculada linha a linha (`Multa`, `Juros rotativos pro-rata`, `IOF adicional`, `IOF diário`) totalmente editável pelo usuário (`PD-03`);
5. **Fluxos Complementares Diretos (`FxReconciliationModal.tsx`, `AnticipateInstallmentsModal.tsx`, `RefundOrCreditModal.tsx`):** Conferência cambial direta pelo valor real do extrato (`PD-04`), antecipação de parcelas futuras com desconto (`RF-052`) e estornos/reembolsos (`RF-051`);
6. **Ativação de `Cartões & Faturas` (`/cards`) no [AppShell.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/layout/AppShell.tsx)** e reflexão imediata das faturas correntes no `Saldo Comprometido` ([FourBalanceStrip.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/ui/FourBalanceStrip.tsx) / [OverviewPage.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/overview/OverviewPage.tsx)), mantendo apenas `Relatórios & DRE` (Etapa 6) oculto até a entrega final.

### 1.1. Tradução da Diretriz Mandatória do PO ("Livre, Ágil e Sem Burocracia") em UX

| Regra de Liberdade (PO / ADR-016 / ADR-017) | Materialização Direta na Interface |
| :--- | :--- |
| **Compras ocorridas dias atrás (retroativas)** | Campo `Data da compra` aceita livremente qualquer data passada; ao alterar a data, a fatura alvo sugerida atualiza na hora via `GET /resolve-target-invoice`, mas um `<select>` aberto permite trocar para qualquer outra fatura `Aberta` em 1 clique. |
| **Fatura acabou de fechar antes de lançar compra esquecida** | Em faturas `Fechada` sem pagamentos nem rolagem, o cabeçalho exibe o botão direto **`Reabrir fatura`** em 1 clique (sem formulário longo de justificativa); e dentro do `CardPurchaseDrawer`, se a data retroativa apontar para uma fatura recém-fechada, um atalho inline oferece **`Reabrir esta fatura e lançar nela`** ou **`Lançar na próxima aberta`**. |
| **Limite excedido não trava a vida real (`PD-05`)** | Se uma compra ou encargo ultrapassar o limite disponível, o botão de confirmar **permanece habilitado**. Exibe apenas um aviso informativo discreto acima do botão (*"Esta compra excede o limite disponível em R$ X, mas será registrada normalmente"*). |
| **Encargos e câmbio 100% editáveis ao centavo (`PD-03`, `PD-04`)** | Na rolagem parcial, os 4 encargos vêm pré-calculados em campos numéricos independentes editáveis (com botão `Zerar encargos` em 1 clique). Na conferência cambial, basta digitar o **valor final cobrado na fatura** para o sistema calcular o ajuste automaticamente. |
| **Separação nítida: Cartão vs. Caixa/DRE** | Ao cadastrar ou abrir o `QuickEntryDrawer` (`+ Lançamento`), mantemos o foco de caixa/obrigações diretas com um link sutil no topo (*"Foi no cartão de crédito? Registrar no cartão →"*), evitando que o usuário lance compra de cartão como despesa avulsa em conta corrente e acabe duplicando o gasto ao pagar a fatura. |

---

## 2. Exploração Criativa e Direção Visual (`design-craft`)

### 2.1. Alternativas Visuais Avaliadas

| Alternativa | Abordagem | Decisão |
| :--- | :--- | :--- |
| **A. Mockups 3D "Cartão Plástico" com Gradientes Neon/Glass** *(Descartada)* | Ilustrações grandes simulando cartões físicos com gradientes roxo/azul, efeitos brilhantes e chips decorativos que ocupam metade da tela | Clichê visual de fintech genérica; consome espaço vertical valioso sem informar competência de fatura nem encargos; dificulta comparar 3 ou 4 cartões simultaneamente. |
| **B. Grade Contábil Cinzenta Estilo ERP Legado** *(Descartada)* | Tabelas sem respiro com sub-abas aninhadas para cadastro, taxas, parcelas e rolagem em popups em cascata | Alta fricção cognitiva para registrar compras cotidianas ou corrigir compras retroativas; afasta-se da agilidade esperada pelo PO. |
| **C. Precision Ledger Editorial — Cartões Estruturados & Fita de Faturas** *(Escolhida)* | **Cartões contidos delimitados por `1px` hairline e filete lateral identificador (`3px`), barra de limite horizontal limpa (`4px`), seletor cronológico contínuo de faturas e tabela tabular de alta legibilidade com selos ontológicos de DRE** | Entrega densidade e rigor financeiro sem ruído decorativo; evidencia de imediato quanto do limite está livre, em qual fatura a despesa entra no DRE e quanto do saldo rolado já foi contabilizado antes. |

### 2.2. Princípios Estéticos Específicos da Etapa 5

1. **Zero Clichês Decorativos:** Sem gradientes chamativos, sem sombras flutuantes exageradas e sem badges em pílula (`rounded-full`) excessivas. Cada cartão na grade utiliza `--bg-surface`, borda `1px solid var(--border-hairline)` e um **filete vertical discreto (`3px`)** na lateral esquerda com a cor do contexto ou petróleo institucional (`--accent-primary`), usando `--radius-md` (`8px`).
2. **Tipografia Tabular Rigorosa (`tabular-nums lining-nums`):** Finais do cartão (`•••• 4821`), dias de corte/vencimento, taxas (`12,50% a.m.`), frações de parcela (`03/10`), valores em moeda estrangeira (`US$ 100,00 × 5,0000`) e totais de fatura usam alinhamento tabular rigoroso para leitura vertical instantânea.
3. **Distinção Ontológica Entre Despesa do Ciclo vs. Movimento Neutro no DRE:**
   - **Itens que compõem o DRE no vencimento da fatura** (`Compra à vista`, `Parcela X/N`, `Encargos de rolagem`, `Ajuste cambial`): exibição padrão em `--text-primary` / `--semantic-expense` quando positivo, ou `--semantic-income` quando crédito redutor (`Estorno`, `Desconto por antecipação`).
   - **Itens estritamente neutros no DRE** (`Principal rolado da fatura anterior`, `Saldo credor da fatura anterior`, `Pagamento de fatura`): recebem o registro ardósia neutro (`--flow-neutral` + `--flow-neutral-bg`) e o selo explícito **`Neutro no DRE`**, educando visualmente que não há dupla contagem.

---

## 3. Design System, Tokens e Catálogo de Linguagem 100% Humana (`RF-072`)

### 3.1. Tokens Aplicados (100% Reutilizados de [tokens.css](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/styles/tokens.css))

Não são necessários novos hexes fora da paleta WCAG 2.1 AA+ já auditada em [tokens.css](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/styles/tokens.css):

| Elemento Visual | Token CSS | Uso Semântico na Etapa 5 |
| :--- | :--- | :--- |
| **Barra de Consumo de Limite (< 85%)** | Trilha `--bg-surface-active`, preenchimento `--accent-primary` | Utilização saudável do limite |
| **Barra de Consumo de Limite (85% – 100%)** | Preenchimento `--semantic-warning-accent` (`#b45309`) | Alerta visual discreto de proximidade do teto |
| **Limite Excedido (> 100% / Disponível < 0)** | Preenchimento `--semantic-expense` + banner `--semantic-warning-bg` | Aviso não-bloqueante com valor excedido explícito |
| **Fatura Paga / Saldo Credor / Economia** | `--semantic-income` + `--semantic-income-bg` | Fatura quitada, desconto de antecipação e estorno |
| **Fatura Atrasada / Limite Estourado** | `--semantic-expense` + `--semantic-expense-bg` | Alerta prioritário de vencimento em aberto |
| **Principal Rolado / Pagamento / Fatura Rolada** | `--flow-neutral` + `--flow-neutral-bg` | Neutralidade no DRE preservada |
| **Fatura Fechada / Encargos / Atenção** | `--semantic-warning` + `--semantic-warning-bg` | Fatura fechada aguardando pagamento ou atenção cambial |
| **Faturas Futuras Parceladas** | `--bg-surface-subtle` + borda tracejada `--border-strong` | Projeções futuras ainda abertas (`04/12`, `05/12`) |

### 3.2. Catálogo de Estados e Rótulos Humanos (`RF-068` / `RF-072`)

**Regra absoluta:** Nenhum enum em inglês (`OPEN`, `CLOSED`, `PARTIALLY_PAID`, `ROLLED_OVER`, `OVERDUE`, `PURCHASE_INSTALLMENT`, `ROLLOVER_PRINCIPAL`, `ROLLOVER_CHARGE`, `FX_ADJUSTMENT`, `ANTICIPATION_DISCOUNT`, `CREDIT_CARRYOVER`, `INVOICE_UTILIZATION`), status HTTP ou UUID pode aparecer para o usuário.

| Código / Enum Interno | Rótulo na UI (PT-BR) | Badge / Indicador Visual |
| :--- | :--- | :--- |
| Cartão `ACTIVE` | `Ativo` | `ToneBadge` `income` |
| Cartão `BLOCKED` | `Bloqueado para novas compras` | `ToneBadge` `warning` + ícone `Lock` |
| Cartão `CANCELLED` | `Cancelado` *(faturas abertas preservadas)* | `ToneBadge` `neutral` |
| Fatura `OPEN` | `Aberta` | `ToneBadge` `flow` (borda tracejada quando futura) |
| Fatura `CLOSED` | `Fechada` | `ToneBadge` `accent` + ícone `FileCheck` |
| Fatura `PARTIALLY_PAID` | `Parcialmente paga` | `ToneBadge` `warning` |
| Fatura `ROLLED_OVER` | `Rolada para próxima fatura` | `ToneBadge` `flow` (`Neutro no DRE`) |
| Fatura `PAID` | `Paga` | `ToneBadge` `income` + ícone `CheckCircle2` |
| Fatura `OVERDUE` (`effectiveStatus`) | `Atrasada` | `ToneBadge` `expense` + ícone `AlertTriangle` |
| Item `PURCHASE_INSTALLMENT` (`1/1`) | `Compra à vista` | Texto padrão + categoria |
| Item `PURCHASE_INSTALLMENT` (`X/N`) | `Parcela X/N` | Chip monoespaçado `03/10` |
| Item `ROLLOVER_PRINCIPAL` | `Principal rolado da fatura anterior` | `ToneBadge` `flow`: `Neutro no DRE` |
| Item `ROLLOVER_CHARGE` | `Encargos de rolagem (juros, multa e IOF)` | Tag `Despesa financeira` (DRE no vencimento) |
| Item `FX_ADJUSTMENT` | `Ajuste cambial / Encargo internacional` | Ícone `Globe` + referência `US$ -> BRL` |
| Item `ANTICIPATION_DISCOUNT` | `Desconto por antecipação` | Valor negativo em `--semantic-income` |
| Item `REFUND` | `Estorno / Reembolso` | Valor negativo em `--semantic-income` |
| Item `CREDIT_CARRYOVER` | `Saldo credor da fatura anterior` | `ToneBadge` `flow`: `Neutro no DRE` |
| Item `CREDIT_CARRYOVER_TRANSFER` | `Crédito transferido para próxima fatura` | `ToneBadge` `flow`: `Neutro no DRE` |
| Pagamento `INVOICE_PAYMENT` *(Extrato)* | `Pagamento de fatura` | `MovementTypeBadge` neutro (`--flow-neutral`) |
| Reserva `INVOICE_UTILIZATION` *(Extrato Reserva)* | `Quitação de fatura de cartão` | Texto claro com link à fatura quitada |

### 3.3. Humanização de Erros, Avisos e Auditoria (`humanizeError.ts` & `AuditLogPage.tsx`)

| Código Técnico | Mensagem Humana na Interface (PT-BR) |
| :--- | :--- |
| `CREDIT_CARD_BLOCKED_OR_CANCELLED` | *"Este cartão está bloqueado ou cancelado e não aceita novas compras. Desbloqueie o cartão ou selecione outro cartão ativo; faturas já existentes continuam liberadas para pagamento."* |
| `INVOICE_IMMUTABLE_STATE` | *"Esta fatura já foi paga ou rolada e não permite alterações diretas. Para ajustes em compras já fechadas, utilize Estorno / Crédito na fatura aberta atual."* |
| `INVOICE_PAYMENT_EXCEEDS_DUE` | *"O valor informado para pagamento é maior do que o saldo pendente desta fatura. Ajuste o valor antes de confirmar."* |
| `INVOICE_ALREADY_ROLLED_OVER` | *"O saldo restante desta fatura já foi transferido para a fatura seguinte."* |
| `INVOICE_CANNOT_REOPEN` | *"Não é possível reabrir uma fatura que já recebeu pagamentos ou rolagem. Caso precise ajustar valores, estorne o pagamento primeiro ou lance o ajuste na fatura aberta atual."* |
| `INSTALLMENT_NOT_ANTICIPATABLE` | *"Apenas parcelas futuras pertencentes a faturas ainda abertas podem ser antecipadas."* |
| `CREDIT_CARD_LIMIT_EXCEEDED` *(aviso)* | *"Limite do cartão [Nome] excedido em [Valor]. A compra foi registrada normalmente sem bloqueio."* |

- **Trilha de Auditoria (`/audit`):** Incluir entidades `credit_card` (*"Cartão de Crédito"*), `credit_card_purchase` (*"Compra no Cartão"*), `credit_card_invoice` (*"Fatura de Cartão"*), `credit_card_payment` (*"Pagamento de Fatura"*) e traduzir todas as ações (`CREDIT_CARD_CREATED`, `CREDIT_CARD_PURCHASE_CREATED`, `INVOICE_CLOSED`, `INVOICE_REOPENED`, `INVOICE_PAID`, `INVOICE_ROLLED_OVER`, `INSTALLMENTS_ANTICIPATED`, `PURCHASE_REFUNDED`, `INVOICE_FX_RECONCILED`, `INVOICE_PAYMENT_REVERSED`), formatando todos os valores em `*Minor`, taxas percentuais e datas civis `dd/mm/aaaa`.

---

## 4. Arquitetura de Navegação (`AppShell.tsx`) & Rotas (`App.tsx`)

### 4.1. Ativação de `Cartões & Faturas` na Sidebar

No [AppShell.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/layout/AppShell.tsx):
- **Grupo Operacional / Financeiro (`operationalNav`):** Ativar **`Cartões & Faturas`** (`/cards`, ícone `CreditCard`, `visible: hasCtxPerm("card:read")`), posicionado logo após `Contas & Conciliação` (ou `Transferências`).
  > *Nota de alinhamento:* Hoje o grupo superior no `AppShell.tsx` tem o rótulo visual `"Operacional"` (com `aria-label="Módulos operacionais"`). Como a especificação desta etapa sugere o grupo `FINANCEIRO`, submetemos no item 7.1 a confirmação do PO entre **manter o título `"Operacional"`** (preservando continuidade exata com os Marcos 1–4) ou **renomear o cabeçalho visual desse grupo para `"Financeiro"`**.
- **Ativo em rota filha:** O item `Cartões & Faturas` permanece destacado (`aria-current="page"`) tanto em `/cards` quanto em `/cards/invoices/:invoiceId`.
- **Menu Mobile ("Mais") e Navegação Móvel:** `Cartões & Faturas` aparece automaticamente no menu móvel dentro do mesmo grupo, mantendo apenas `Relatórios & DRE` (Etapa 6) oculto até a última entrega.
- **Rotas em [App.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/app/App.tsx):**
  - `/cards` → `<CreditCardsPage />`
  - `/cards/invoices/:invoiceId` → `<InvoiceDetailPage invoiceId={...} />`

---

## 5. Especificação Detalhada das Telas, Modais e Drawers

### 5.1. Tela Principal de Cartões (`CreditCardsPage.tsx` — `/cards`)

> Se o workspace estiver no modo `Consolidado`, exibe `ContextRequiredNotice` com chips clicáveis para escolher o contexto financeiro desejado (preservando separação patrimonial).

```text
+---------------------------------------------------------------------------------------------------+
| ● Pessoal · Cartões de Crédito & Faturas             [ ] Mostrar cancelados    [+ Novo cartão]    |
+---------------------------------------------------------------------------------------------------+
| LIMITE TOTAL NO CONTEXTO     | LIMITE UTILIZADO          | LIMITE DISPONÍVEL      | FATURAS CICLO |
| R$ 15.000,00                 | R$ 4.250,00 (28,3%)       | R$ 10.750,00           | R$ 1.850,00   |
+---------------------------------------------------------------------------------------------------+
|                                                                                                   |
| +-- Cartão Principal ····· 4821 ----------------------------------+  +-- Cartão Viagem ···· 9012 -+
| | Itaú Unibanco · Titular: Carlos               [Ativo]           |  | Wise · USD     [Bloqueado] |
| | Corte: dia 20 · Vencimento: dia 05                              |  | Corte: dia 10 · Venc: 18   |
| |                                                                 |  |                            |
| | Limite utilizado: R$ 4.050,00        Disponível: R$ 5.950,00    |  | Limite: US$ 2.500,00       |
| | [████████████░░░░░░░░░░░░░░░░░░░░]   40,5% de R$ 10.000,00      |  | Disponível: -US$ 120,00    |
| |                                                                 |  | [!] Limite excedido em     |
| | Fatura atual · Março/2026 (Venc. 05/03)           [Fechada]     |  |     US$ 120,00             |
| | Total fechado: R$ 1.850,00          Pendente: R$ 1.850,00       |  |                            |
| |-----------------------------------------------------------------|  |----------------------------|
| | [+ Nova compra]   [Ver / Pagar fatura]   [Editar] [Bloquear]    |  | [Ver faturas] [Desbloquear]|
| +-----------------------------------------------------------------+  +----------------------------+
```

- **Comportamento por Permissões (`RBAC`):**
  - `card:purchase`: habilita **`+ Nova compra`** em cartões `Ativo`.
  - `card:pay_invoice`: habilita atalho **`Pagar fatura`** diretamente no resumo da fatura atual quando fechada/parcial/atrasada.
  - `card:manage`: habilita **`+ Novo cartão`**, **`Editar`**, **`Bloquear` / `Desbloquear`** e **`Cancelar cartão`**.
  - `card:read` (`Visualizador`): oculta botões de mutação, mantendo visualização limpa de limites, faturas e histórico.
- **Cancelamento de Cartão com Saldo (`PD-05`):** Ao clicar em `Cancelar cartão`, abre `Modal` leve de confirmação explicando: *"Este cartão deixará de aceitar novas compras, mas todas as faturas e parcelas futuras continuarão disponíveis para pagamento até quitação total."* (zero bloqueio rígido).
- **Mini-timeline de Faturas por Cartão:** Abaixo do resumo do cartão (ou via chips `Fev/2026 (Paga)`, `Mar/2026 (Fechada)`, `Abr/2026 (Aberta)`), o usuário clica diretamente na competência desejada para abrir `InvoiceDetailPage`.

---

### 5.2. Cadastro e Edição de Cartão (`CardDrawer.tsx`)

Drawer lateral (`sm:max-w-[500px]`) dividido em dois blocos objetivos (sem abas burocráticas):
1. **Identidade e Ciclo do Cartão:**
   - `Nome do cartão *` (ex.: `Cartão Principal`, `Nubank Empresa`), `Instituição emissora`, `Titular`, `4 últimos dígitos` (opcional, ajuda quem tem múltiplos cartões).
   - `Moeda principal` (`BRL`, `USD`, `EUR`, ... — imutável após criação se já houver faturas/compras).
   - `Limite total de crédito *` (`CurrencyInput`).
   - Grade 2 colunas: `Dia de fechamento (1–31) *` e `Dia de vencimento (1–31) *` com **micro-explicação dinâmica ao vivo**, ex.: *"Compras a partir do dia 20 entram na fatura seguinte. Próximo fechamento: 20/03/2026 · Vencimento: 05/04/2026. Em meses curtos (fev), ajusta para o último dia sem alterar os meses seguintes."*
   - `Conta padrão para pagamento` (select opcional com contas ativas da mesma moeda no contexto).
2. **Parâmetros de Encargos para Rolagem (`PD-03` — Seção Recolhível/Opcional):**
   - `Juros rotativo mensal (%)`, `Multa por atraso (%)`, `IOF adicional (%)`, `IOF diário (%)`.
   - Microcopy orientativo: *"Estes percentuais servem apenas para pré-preencher a sugestão quando você precisar rolar parte de uma fatura. Você sempre poderá editar cada valor manualmente."*

---

### 5.3. Detalhamento da Fatura (`InvoiceDetailPage.tsx` — `/cards/invoices/:invoiceId`)

```text
+---------------------------------------------------------------------------------------------------+
| ← Cartões & Faturas / Cartão Principal                                                            |
| Fatura de Março/2026 (Venc. 05/03/2026)  [Fechada]                   [Reabrir fatura]  [+ Compra] |
|                                                                      [Pagar / Rolar fatura]       |
+---------------------------------------------------------------------------------------------------+
| ◀ Jan/26 (Paga) | Fev/26 (Paga) | ● Mar/26 (Fechada · R$ 1.850,00) | Abr/26 (Aberta · R$ 420) ▶   |
+---------------------------------------------------------------------------------------------------+
| [!] CONFERÊNCIA CAMBIAL: Esta fatura possui 1 compra internacional estimada em R$ 500,00.          |
|     Confira o valor real cobrado no extrato do banco antes de pagar.      [Conferir câmbio agora] |
+---------------------------------------------------------------------------------------------------+
| TOTAL DA FATURA        | JÁ PAGO              | SALDO A PAGAR           | COMPETÊNCIA NO DRE      |
| R$ 1.850,00            | R$ 0,00              | R$ 1.850,00             | Março de 2026           |
+---------------------------------------------------------------------------------------------------+
| Itens da Fatura (5 lançamentos)                      Filtro: [Todas categorias v] [Lançar crédito]|
|---------------------------------------------------------------------------------------------------|
| Data       | Descrição & Parcela          | Categoria         | Competência DRE     |       Valor |
| 28/01/2026 | Supermercado Central         | Alimentação       | DRE Mar/2026        |   R$ 300,00 |
| 10/11/2025 | Notebook Dell   [04/06]      | Equipamentos      | DRE Mar/2026        |   R$ 200,00 |
|            |                              |                   | [Antecipar] [Estorno]|             |
| 12/02/2026 | Amazon AWS      [USD 100,00] | Assinaturas       | DRE Mar/2026        |   R$ 500,00 |
| --         | Principal rolado (Fev/2026)  | [Neutro no DRE]   | Sem impacto novo    |   R$ 800,00 |
| --         | Encargos da rolagem anterior | Encargos Cartão   | DRE Mar/2026        |    R$ 50,00 |
+---------------------------------------------------------------------------------------------------+
| Pagamentos Registrados                                                                            |
| (Nenhum pagamento registrado para esta fatura ainda)                                              |
+---------------------------------------------------------------------------------------------------+
```

- **Fita de Faturas (`◀ | Jan | Fev | Mar | Abr | ▶`):** Carregada via `GET /credit-cards/:cardId/invoices`, permite navegar entre faturas passadas, a fatura atual e parcelas futuras (`OPEN`) até `120` meses sem sair da tela.
- **Reabertura em 1 Clique (Diretriz PO):** Quando `invoice.status === "CLOSED"` e `invoice.paidAmountMinor === 0`, o botão **`Reabrir fatura`** aparece diretamente no cabeçalho; ao clicar, chama `POST /credit-card-invoices/:invoiceId/reopen` imediatamente (com toast discreto *"Fatura reaberta para novos lançamentos retroativos"*), liberando a fatura instantaneamente para receber compras esquecidas!
- **Fechamento Rápido (`OPEN`):** Botão **`Fechar fatura`**; caso existam compras internacionais na fatura ainda sem conferência cambial final, oferece uma confirmação rápida com atalho opcional para conferir câmbio no próprio fluxo antes de fechar (`PD-04`), sem obrigar o usuário se ele quiser fechar direto.
- **Saldo Credor (`creditBalanceMinor > 0`):** Quando estornos superam compras, o bloco de Saldo A Pagar mostra em verde sereno (`--semantic-income`): **`Saldo credor a favor: R$ 150,00 (Valor a pagar: R$ 0,00)`**, explicando que ao fechar a fatura o crédito será transportado automaticamente para abater a próxima fatura (`Neutro no DRE`).
- **Ações Inline na Tabela de Itens:**
  - `Compra à vista` / `Parcela X/N`: menu compacto ou botões sutis `[Antecipar]` (abre `AnticipateInstallmentsModal` pré-focado na compra se houver parcelas futuras em faturas `OPEN`), `[Estornar]` (abre `RefundOrCreditModal`), `[Cancelar]` (apenas se a compra pertence exclusivamente a faturas `OPEN` sem pagamentos).
  - **`Pagamentos Registrados`:** Lista conta bancária, data, se usou Reserva Financeira (`Via reserva: [Nome]`), valor pago e botão **`Estornar pagamento`** (`POST /credit-card-payments/:paymentId/reverse` com motivo simples).

---

### 5.4. Drawer de Compra no Cartão (`CardPurchaseDrawer.tsx`)

Desenhado para **velocidade máxima no dia a dia e flexibilidade total em compras retroativas**:

1. **Linha Principal (Foco Imediato):**
   - `Cartão *` (select com limite disponível em tempo real ao lado de cada opção).
   - `Descrição *` (ex.: `Mercado`, `Passagem Aérea`, `AWS`).
   - `Data da compra *` (data civil, pré-preenchida com hoje, **100% livre para datas passadas/retroativas**).
2. **Moeda e Valor (Nacional vs. Internacional — `PD-04`):**
   - Toggle compacto ou select ao lado do valor: `BRL (Cartão)` ou `Compra Internacional (USD, EUR, ...)`.
   - Quando internacional:
     - `Valor na moeda original *` (`US$ 100,00`);
     - Linha de conversão automática ao vivo (`GET /currencies/convert` na `purchaseDate`): *"Cotação sugerida em 10/04/2026: 1 USD = 5,0000 BRL → Estimativa: R$ 500,00"* (+ badge discreto caso feriado/fim de semana);
     - Campo recolhível opcional `Informar taxa ou valor convertido inicial diferente` (para quem já sabe quanto o banco cobrou na hora).
3. **Parcelamento Determinístico (`1` a `120`x — `PD-05`):**
   - Chips de clique único: `[À vista]` `[2x]` `[3x]` `[6x]` `[10x]` `[12x]` + input numérico `[   ]` (`1..120`).
   - **Prévia Instantânea Exata (sem dízimas):** Assim que `N > 1`, exibe logo abaixo usando exatamente o mesmo `InstallmentSplitter.splitMinor` do backend:
     - Ex. `100,00 em 3x`: *"1ª parcela: R$ 33,34 · Demais 2 parcelas: R$ 33,33 · Total exato: R$ 100,00"*.
     - Link sutil `Ajustar valores das parcelas manualmente` (caso o usuário queira editar linha a linha mantendo a soma exata).
4. **Categoria & Fatura Alvo Inteligente (`PD-01`):**
   - `Categoria de despesa *` (e `Subcategoria` condicional).
   - **Caixa de Fatura Alvo (`resolve-target-invoice`):**
     - Exibe claramente: *"Sugestão pelo corte (dia 20): Fatura de Março/2026 (Venc. 05/03/2026) — impacta DRE de Março/2026"*.
     - `<select>` sempre editável permitindo trocar livremente para qualquer outra fatura `Aberta` (ex.: compras no dia do fechamento ou retroativas).
     - **Caso especial retroativo amigável:** Se a fatura da data informada estiver `Fechada` sem pagamentos, exibe alerta informativo suave com 2 botões em linha: **`Reabrir Fev/2026 e lançar nela`** (chama `/reopen` + `/purchases` na sequência) ou **`Manter na próxima aberta (Mar/2026)`**!
5. **Aviso Não-Bloqueante de Limite (`PD-05`):**
   - Se `totalCartao > availableLimitMinor`, exibe banner `--semantic-warning-bg`: *"Esta compra excede seu limite disponível atual em R$ X,XX. Você pode registrar normalmente sem bloqueios."*

---

### 5.5. Drawer de Pagamento e Rolagem Parcial (`PayInvoiceDrawer.tsx`)

Unifica **Pagamento Integral**, **Pagamento com Reserva (`PD-06`)** e **Rolagem Parcial com Encargos Editáveis (`PD-03`)**:

1. **Resumo Superior da Fatura:** `Saldo pendente: R$ 1.000,00 · Vencimento: 05/03/2026`.
2. **Dados do Pagamento:**
   - `Valor pago agora *` (`CurrencyInput` pré-preenchido com o saldo pendente total, com atalho `Pagar valor total`);
   - `Conta bancária debitada *` (pré-seleciona `card.defaultPaymentAccountId` quando definida);
   - `Data do pagamento *` (livre para pagamentos retroativos!).
3. **Integração Direta com Reserva Financeira (`PD-06`):**
   - Checkbox: `[ ] Quitar utilizando uma Reserva Financeira` (exibido quando há reservas ativas com saldo na mesma moeda).
   - Select da Reserva (mostrando saldo disponível) + quadro de confirmação anti-dupla contagem:
     - *"Debita a conta bancária, abate a reserva escolhida e liquida a fatura em 1 passo. O Saldo Livre não sofre redução dupla e o DRE não é duplicado."*
4. **Bloco Automático de Rolagem Parcial (`PD-03` — Ativado quando `valorPago < saldoPendente`):**
   - Segmented choice claro:
     - **`Deixar como Parcialmente Paga (vou pagar o resto ainda neste ciclo)`** → chama `POST /pay`.
     - **`Rolar saldo restante (R$ 400,00) para a fatura seguinte`** → chama `POST /rollover-preview` e exibe o painel editável:
       - **Principal rolado para Abr/2026:** `R$ 400,00` + badge **`Neutro no DRE`** (*"Já contabilizado no DRE de Mar/2026"*).
       - **Encargos financeiros sugeridos para Abr/2026** *(100% editáveis linha a linha)*:
         - `Multa (2,00%)`: `[ R$ 8,00 ]`
         - `Juros rotativos pro-rata (10,00%/mês · 31 dias)`: `[ R$ 41,33 ]`
         - `IOF adicional (0,38%)`: `[ R$ 1,52 ]`
         - `IOF diário (0,0082% · 31 dias)`: `[ R$ 1,02 ]`
         - Ação rápida: `[Recalcular sugestão]` · `[Zerar todos encargos]`
       - **Resumo da Próxima Fatura (`Abr/2026`):** `Total rolado: R$ 451,87` (`R$ 400,00` neutro no DRE + `R$ 51,87` em `Encargos e Juros de Cartão` elegível no DRE de Abr/2026).

---

### 5.6. Modais Complementares (`FxReconciliationModal`, `AnticipateInstallmentsModal`, `RefundOrCreditModal`)

1. **`FxReconciliationModal.tsx` (`PD-04` — Conferência Cambial da Fatura):**
   - Lista as compras internacionais presentes na fatura em tabela compacta de 4 colunas:
     `Compra & Data` | `Valor Original` (`US$ 100,00`) | `Estimativa / Ajustado Atual` (`R$ 500,00`) | `Valor Final Cobrado na Fatura *` (`CurrencyInput`).
   - Mostra ao vivo a coluna calculada **`Ajuste Cambial resultante`**: ex.: `+R$ 32,40` (ou `−R$ 12,10` se o dólar caiu).
   - Preserva o valor original em `USD`/`EUR` intacto e gera/atualiza um único item auditável `Ajuste Cambial / Encargo Internacional` (`dre_eligible = true`) via `POST /credit-card-invoices/:id/fx-reconciliation`.
2. **`AnticipateInstallmentsModal.tsx` (`RF-052`):**
   - Lista exclusivamente parcelas futuras em faturas `OPEN` posteriores à fatura alvo (`04/06 Mai/26`, `05/06 Jun/26`, `06/06 Jul/26`) com checkbox por parcela + botão `Selecionar todas futuras`.
   - `Fatura alvo (Aberta)` (padrão: fatura aberta mais próxima/atual).
   - `Desconto obtido na antecipação (opcional)` (`CurrencyInput`).
   - Prévia explícita antes de confirmar:
     - `Soma das parcelas selecionadas`: `R$ 600,00`
     - `Desconto por antecipação`: `−R$ 30,00` *(recompõe o limite imediatamente e abate o DRE do vencimento alvo)*
     - `Impacto líquido na fatura alvo`: `+R$ 570,00`.
3. **`RefundOrCreditModal.tsx` (`RF-051`):**
   - **Modo Estorno de Compra:** Seleciona se é estorno integral ou parcial (`amountMinor`), data e motivo; explica de forma humana: *"Parcelas futuras ainda abertas serão removidas. Valores referentes a faturas já fechadas/pagas entrarão como crédito abatendo a fatura aberta atual."*
   - **Modo Crédito / Reembolso Avulso:** Descrição, valor, categoria, data e observação; aplica redução direta na fatura `OPEN` atual.

---

## 6. Integração Transversal (`OverviewPage` e `FourBalanceStrip`)

- **Cálculo dos Quatro Saldos (`PD-02`):** O backend (`BalanceSummaryService`) já incluirá faturas fechadas/parciais/atrasadas + fatura aberta do ciclo atual no `committedBalanceMinor` e `committedCount`.
- **Detalhe na `OverviewPage.tsx`:**
  - O card `Saldo Comprometido` em `FourBalanceStrip` mantém exatamente a mesma equação clara (`Saldo Bancário − Saldo Reservado − Saldo Comprometido = Saldo Livre`), passando a contar obrigações + faturas do ciclo.
  - Na seção de **Pendências do mês / Compromissos do ciclo** da `OverviewPage.tsx`, exibir um bloco limpo (ou sublista dedicada acima/abaixo das contas avulsas) com **Faturas de Cartão do Ciclo** (somente quando existirem faturas `Fechada`, `Parcialmente paga`, `Atrasada` ou `Aberta` com saldo `> 0`), contendo atalhos diretos **`Ver fatura`** e **`Pagar`**.
- **Pós-pagamento (`Reserva Descoberta`):** Como `POST /credit-card-invoices/:id/pay` e `/rollover` retornam `meta.warnings` da avaliação `UncoveredReserveEvaluator`, o interceptor global `httpClient.ts` + `FinanceWorkspaceProvider` exibe o `UncoveredReserveBanner` imediatamente sem código extra duplicado.

---

## 7. Responsividade, Acessibilidade e Pontos de Validação do PO

### 7.1. Pontos de Validação Rápida Solicitados ao PO

1. **Rótulo do Grupo na Sidebar do [AppShell.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/layout/AppShell.tsx):**
   - Deseja manter o título do primeiro grupo da sidebar como **`Operacional`** (incluindo **`Cartões & Faturas`** logo após `Contas & Conciliação`) ou renomear o cabeçalho do grupo para **`Financeiro`**? *(Recomendamos manter **`Operacional`** ou ajustar para **`Financeiro`** conforme sua preferência — a rota `/cards` e o item `Cartões & Faturas` funcionam identicamente em ambos).*
2. **Atalho no `+ Novo Lançamento` (`QuickEntryDrawer`):**
   - Concorda com a abordagem proposta de manter o `QuickEntryDrawer` focado em caixa/obrigações diretas exibindo um **atalho claro de 1 clique no topo (`"Compra no cartão? Abrir lançamento no cartão →"`)**, em vez de transformar o `QuickEntryDrawer` em uma 4ª aba superlotada com 12 campos de parcelamento/corte/câmbio? *(Recomendamos o atalho de 1 clique + acesso direto em `/cards` e no botão `+ Nova compra` para preservar leveza cognitiva e agilidade máxima).*

### 7.2. Requisitos de Acessibilidade e Responsividade na Implementação
- **Mobile (`360px–480px`) & Tablet (`768px`):**
  - Cartões empilham em 1 coluna (`grid-cols-1 md:grid-cols-2`);
  - Drawers abrem em formato *bottom-sheet* (`max-h-[92dvh]`) no mobile e gaveta lateral direita no desktop (`sm:max-w-[520px]`);
  - Fita de faturas possui rolagem horizontal tátil confortável sem quebra de layout.
- **Acessibilidade WCAG 2.1 AA+:**
  - Todas as barras de limite têm `role="progressbar"`, `aria-valuenow`, `aria-valuemin={0}`, `aria-valuemax={100}` e `aria-label` descritivo;
  - Navegação integral por teclado (`Tab`, `Enter`, `Escape` fechando drawers/modais com devolução de foco) e suporte completo a `@media (prefers-reduced-motion: reduce)`.

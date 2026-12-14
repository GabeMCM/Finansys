---
task_id: "TASK-011"
title: "Direção Visual e Experiência do Usuário — Formas de Pagamento por Conta, Autonomia Segura ao OWNER e Remoção de Descrição nos Lançamentos"
status: "WAITING_APPROVAL"
agent: "frontend-engineer"
skill: "design-craft"
design_direction: "Precision Ledger Editorial — Controle Bancário por Meio de Pagamento, Autonomia Transparente de Edição/Exclusão e Lançamentos Enxutos Guiados por Categoria"
related_documents:
  - "docs/product/TASK-011-requirements.md"
  - ".tasks/active/TASK-011.md"
  - "docs/ui/TASK-008-design.md"
  - "docs/ui/TASK-010-design.md"
---

# Proposta de Direção Visual e Experiência do Usuário — TASK-011

> **Estado:** `WAITING_APPROVAL` — Proposta visual elaborada conforme `AGENTS.md` (Regra Estrita de Aprovação Humana #3) e skill `design-craft`. Decisões `PD-01` a `PD-04` (Opções A) aprovadas pelo Product Owner; nenhuma codificação frontend será iniciada antes do alinhamento com os contratos técnicos do **Solution Architect** (`docs/architecture/TASK-011-architecture.md`) e liberação final do fluxo.

---

## 1. Resumo Executivo e Alinhamento com Decisões (`PD-01` a `PD-04`)

A **TASK-011** consolida três melhorias estruturais de usabilidade cotidiana mantendo integralmente a identidade visual **Precision Ledger Editorial** (`tokens.css`, alto contraste WCAG AA+, zero neon, zero gradientes decorativos, zero cards aninhados sem função e estabilidade absoluta de foco `RNF-074`):

| Decisão PO Aprovada | Tradução Visual & Ergonomia na Interface |
| :--- | :--- |
| **`PD-01` — Alcance Amplo das Formas de Pagamento (`RF-118`)** | Seletor dinâmico vinculado ao banco selecionado nos fluxos centrais (**Novo Lançamento**, **Editar lançamento**, **Pagar / Receber**) com indicação clara quando opcional/obrigatório, e seletor opcional discreto nos demais fluxos bancários (**Pagar Fatura de Cartão**, **Transferências**, **Aporte/Retirada de Reserva** e **Quitação Antecipada de Financiamento**). |
| **`PD-02` — Sugestões Inteligentes & Obrigatoriedade (`RF-117`, `RF-118`)** | Cadastro de nova conta já exibe sugestões padrão marcáveis conforme o tipo da conta (com destaque da forma **Padrão**). No lançamento **Já pago / recebido**, pré-seleciona a forma padrão da conta (ou solicita escolha oferecendo `+ Nova forma` *inline*); em contas **Ainda vou pagar**, permite `"Definir depois (no pagamento)"`. |
| **`PD-03` — Autonomia Segura do `OWNER` (`RF-120` a `RF-123`)** | Edição plena (incluindo valores, datas e moeda) e exclusão definitiva explícita para todo registro sem movimentações bancárias ou faturas fechadas/pagas, usando diálogo padrão **`SafeDeleteModal`**. Quando houver vínculo histórico real, bloqueia com explicação quantitativa e oferece ali mesmo o botão da saída segura (`Arquivar`, `Inativar`, `Desfazer pagamento (Estorno)` ou `Conferir saldo`). |
| **`PD-04` — Remoção de `Descrição` nos Lançamentos (`RF-124` a `RF-126`)** | Remove integralmente o input `Descrição` em **Novo Lançamento (`Despesa` / `Receita`)** e **Editar lançamento**, promovendo `Categoria · Subcategoria` como identificação principal sem repetição visual na tabela (`LedgerPage`) e preservando `Observações` em *Mais opções*, além de manter identificadores próprios em Compras no Cartão, Financiamentos, Recorrências e Transferências entre perfis. |

### 1.1. Exploração de Alternativas (`design-craft`)

| Critério | Alternativa A *(Descartada)*: Formulários Inline com Badges/Dropdowns Espalhados nas Linhas | Alternativa B *(Descartada)*: Subpáginas Separadas para Formas de Pagamento e Exclusões | Alternativa C *(Escolhida)*: *Precision Ledger Editorial* — Seções Contidas + Drawer de Formas por Conta + Diálogo Unificado `SafeDeleteModal` |
| :--- | :--- | :--- | :--- |
| **Legibilidade em `AccountsPage`** | Baixa — polui a lista de bancos com inputs de CRUD dentro de cada linha | Fragmentada — afasta a forma de pagamento da conta correspondente | **Alta** — exibe chips textuais limpos na linha do banco e abre `PaymentMethodsDrawer` focado ao clicar em **Formas** |
| **Velocidade no Lançamento** | Média — usuário precisa sair do lançamento se faltar forma | Baixa — obriga abandonar preenchimento para ir em Contas | **Máxima** — `PaymentMethodSelector` reage em `< 50ms` à troca de banco e oferece **`+ Nova forma`** em Portal `z-[60]` sem perder campos |
| **Segurança em Ações Destrutivas** | Alto risco de cliques acidentais ou botões vermelhos excessivos na tabela | Esconde a autonomia de exclusão do `OWNER` | **Equilibrada** — ações discretas com confirmação explícita e orientação imediata quando há vínculos históricos |

---

## 2. Pilar 1 — Gestão de Formas de Pagamento em `AccountsPage.tsx` (`RF-117`)

### 2.1. Criação e Edição de Conta (`Modal` em `AccountsPage.tsx`)

1. **Na criação de uma nova conta (`Nova conta em <Perfil>`):**
   - Logo abaixo de `Tipo de conta` e `Instituição financeira`, incluir bloco limpo delimitado por `border-[var(--border-hairline)]`:
     - Cabeçalho: **`Formas de pagamento desta conta`** + botão `?` (`account.paymentMethods`) + legenda sutil *"Sugestões preenchidas automaticamente pelo tipo de conta; marque, remova ou escolha a padrão."*
     - Pré-sugestão automática reativa ao `accountType` (somente enquanto usuário ainda não personalizou manualmente a lista):
       - **Conta Corrente (`CHECKING`):** `PIX` *(padrão)*, `Cartão de Débito`, `TED / Transferência`, `Boleto Bancário`, `Débito Automático`
       - **Poupança (`SAVINGS`):** `PIX` *(padrão)*, `Transferência`
       - **Carteira Digital (`DIGITAL_WALLET`):** `PIX` *(padrão)*, `Saldo da Carteira`
       - **Dinheiro Físico (`CASH`):** `Dinheiro em Espécie` *(padrão)*
       - **Investimentos (`INVESTMENT`):** `Transferência / Resgate` *(padrão)*
       - **Outra (`OTHER`):** `PIX` *(padrão)*, `Transferência`
     - Cada sugestão aparece como item em lista compacta (`divide-y` ou grade flexível limpa sem excesso de bordas) com:
       - Checkbox de seleção;
       - Nome da forma;
       - Controle discreto tipo rádio/estrela **`Padrão`** (apenas 1 por conta, marcado em `--accent-primary`).
     - Linha final compacta **`+ Adicionar forma personalizada`** (input texto + botão `Adicionar`, evitando nomes duplicados case-insensitive).
2. **Na edição de conta existente (`Editar conta · <Nome>`):**
   - Resumo enxuto das formas vinculadas com botão direto **`Gerenciar formas de pagamento →`** (abre `PaymentMethodsDrawer` sem perder clareza) ou acesso direto na linha da conta.
   - Campos de **Saldo inicial**, **Data do saldo inicial** e **Moeda** passam a obedecer à regra de autonomia (`RF-120.1`, detalhada na Seção 5.2).

### 2.2. Exibição na Lista e `PaymentMethodsDrawer.tsx`

- **Na listagem de `AccountsPage.tsx`:**
  - Abaixo dos metadados (`Conta Corrente · Nubank · Saldo inicial...`), exibir uma linha discreta de metadado:
    - Ex.: `Formas aceitas: PIX (Padrão) · Débito · TED · Boleto` (ou para contas legadas sem formas: `Nenhuma forma configurada` com ação sutil **`Aplicar sugestões padrão`**).
  - Na barra de ações à direita de cada conta:
    - Botões existentes mantidos (`+ Lançar nesta conta`, `Ver extrato`, `Conferir saldo`, `Editar`), adicionando botão **`Formas (N)`** (`CreditCard` / `SlidersHorizontal` discreto) e ação **`Excluir`** (`Trash2` discreto para `OWNER` / permissão equivalente, ao lado de `Arquivar`).
- **`PaymentMethodsDrawer.tsx` (`Drawer` direito `480px–540px`):**
  - **Cabeçalho:** Nome da conta + tipo + moeda + `?` (`account.paymentMethods`).
  - **Barra de Adição Rápida no topo:** Input `"Ex.: PIX, Cheque, Link de pagamento"` + checkbox opcional `"Definir como padrão"` + botão `Adicionar` (`Enter` adiciona sem fechar o drawer).
  - **Lista das formas da conta:**
    - Para cada forma:
      - **Nome editável inline** (clique em `Renomear` abre input com foco preservado e botões `Salvar` / `Cancelar`, sem perda de cursor por `RNF-074`);
      - **Badge `Padrão`** em `--accent-primary-subtle` ou botão discreto **`Tornar padrão`**;
      - **Contagem real de vínculos** em texto secundário (`"12 lançamentos"` ou `"Sem vínculos"`);
      - **Status** (`Ativa` vs. `Inativa` com filtro rápido `"Mostrar inativas"` no topo se houver);
      - **Ações:**
        - **Inativar / Reativar** (sempre liberado, tirando ou devolvendo a opção nos novos lançamentos mantendo histórico);
        - **Excluir** (abre `SafeDeleteModal`: exclui definitivamente quando `0` vínculos; quando houver vínculos, explica a quantidade exata e oferece **`Inativar agora`** diretamente no modal).
  - **Rodapé / Aviso para contas antigas:** Se a conta tiver `0` formas cadastradas, card neutro de orientação com botão 1-clique **`Aplicar sugestões padrão para <Tipo da Conta>`**.

---

## 3. Pilar 2 — Seleção Dinâmica de Forma de Pagamento nos Fluxos Bancários (`RF-118`, `RF-119`)

### 3.1. Componente Compartilhado `PaymentMethodSelector.tsx` + `InlinePaymentMethodModal.tsx`

Seguindo exatamente a engenharia de foco estável (`RNF-074`) de `CategorySubcategorySelector.tsx` e `InlineAccountCreateModal.tsx`:

1. **`PaymentMethodSelector.tsx`:**
   - Props principais: `contextId`, `accountId`, `accountName`, `paymentMethods`, `value`, `onChange`, `label`, `required`, `allowEmptyOption`, `emptyOptionLabel`, `helpId`, `canCreate`, `onMethodCreated`, `error`.
   - **Estados Visuais Claros:**
     - **Sem conta selecionada (`!accountId`):** `<select disabled>` exibindo `"Escolha uma conta / banco primeiro"` e dica discreta abaixo sem poluição visual.
     - **Conta selecionada com formas ativas:** `<select>` lista **exclusivamente** as formas ativas da conta selecionada (marcando a padrão como `"PIX (Padrão)"`).
       - Quando `allowEmptyOption = true` (ex.: *"Ainda vou pagar"* ou fluxos opcionais `PD-01`): primeira opção `"Definir depois (no pagamento)"` ou `"Não informar"`.
       - Quando `required = true` (ex.: *"Já foi pago / recebido"* ou no `SettleEntryModal` quando há formas cadastradas): pré-seleciona automaticamente a **forma padrão** (ou a única ativa) ao escolher a conta; se houver múltiplas ativas sem nenhuma marcada como padrão, inicia em `"Selecione a forma..."` exigindo escolha clara.
     - **Conta selecionada com 0 formas ativas:** exibe opção neutra `"Nenhuma forma cadastrada nesta conta"` + botão destacado **`+ Cadastrar forma agora`** ao lado/abaixo.
     - **Botão `+ Nova forma`:** sempre discreto à direita do rótulo quando `accountId && canCreate`, acionando `InlinePaymentMethodModal`.
   - **Reatividade ao trocar a conta (`< 50ms`, `RNF-078`):**
     - Ao trocar de `accountId`, filtra em memória a lista do novo banco;
     - Se a nova conta possuir forma ativa com o **mesmo nome** (ex.: `PIX` no Itaú ➔ `PIX` no Nubank) ou uma forma padrão, atualiza coerentemente sem apagar `valor`, `categoria`, `datas` ou `observações`;
     - Se a conta antiga era `"Definir depois"`, mantém opcional.

2. **`InlinePaymentMethodModal.tsx` (Portal `z-[60]`):**
   - Renderizado via `createPortal(..., document.body)` **sem `<form>` aninhado** ao formulário pai (evitando `submit` acidental do lançamento) e com listener `Escape` isolado na fase de captura (`stopImmediatePropagation`).
   - Mostra o banco de destino em leitura (`Conta selecionada: Nubank`), input **`Nome da forma de pagamento`** (com foco automático após `20ms`), checkbox `"Definir como forma padrão desta conta"`, validação de duplicidade e botão **`Criar forma e usar agora`**.
   - Ao salvar, atualiza o cache local da conta/workspace via `onMethodCreated(newMethod)` e já deixa a forma recém-criada selecionada no formulário pai.

### 3.2. Mapa Completo de Integração nos Fluxos Bancários (`PD-01`)

| Fluxo / Componente | Rótulo Contextual | Comportamento & Regra (`PD-01` / `PD-02`) |
| :--- | :--- | :--- |
| **`QuickEntryDrawer.tsx`** (`Despesa` / `Receita` pago agora) | **`Forma de pagamento`** | Exibida no bloco destacado do topo junto à `Conta / Banco` e `Data`. Pré-seleciona padrão da conta; obrigatória se a conta possuir formas ativas (ou oferece `+ Nova forma`). |
| **`QuickEntryDrawer.tsx`** (`Ainda vou pagar / receber`) | **`Forma de pagamento prevista`** | Opcional (`"Definir depois (no pagamento)"` / `"Definir depois (no recebimento)"`). Desabilitada se conta estiver em `"Definir depois"`. |
| **`EditEntryModal.tsx`** | **`Forma de pagamento prevista`** | Sincronizada à `Conta / Banco previsto`; se já liquidado, exibe a forma usada na liquidação com bloqueio explicativo + atalho para estornar. |
| **`SettleEntryModal`** (`EntryActionModals.tsx`) | **`Forma de pagamento`** | Ao escolher o banco para pagar/receber conta em aberto (`Cenário 04`), pré-seleciona a forma prevista (se válida para o banco) ou a forma padrão do banco, com `+ Nova forma` inline. |
| **`PayInvoiceDrawer.tsx`** | **`Forma de pagamento da conta (opcional)`** | Abaixo de `Conta bancária para débito`, permite escolher a forma da conta debitada (ex.: `Débito Automático`, `PIX`, `TED`) com `+ Nova forma` inline. |
| **`TransfersPage.tsx`** & aba `Transferência` (`QuickEntryDrawer`) | **`Forma na saída (opcional)`** / **`Forma na entrada (opcional)`** | Seletores compactos abaixo das contas de origem e destino, pré-sugerindo formas compatíveis (ex.: `TED / Transferência` ou `PIX`) sem tornar obrigatório. |
| **`ReserveContributionDrawer.tsx`** & **`ReserveRedemptionDrawer.tsx`** | **`Forma de pagamento bancária (opcional)`** | Exibida de forma discreta vinculada à conta usada no aporte ou resgate/pagamento de despesa pela reserva. |
| **`CommitmentsPage.tsx`** (Quitação antecipada bancária) | **`Forma de pagamento bancária (opcional)`** | Exibida junto à escolha da conta bancária no modal de quitação antecipada de parcelas. |

### 3.3. Exibição Contextual, Filtros e Exportação (`RF-119`)

- **Tabela `LedgerPage.tsx` (Contas a Pagar / Receber) & `Movimentação Bancária Real`:**
  - Na coluna **`Conta / Banco`**, exibir o banco em linha principal e a forma de pagamento logo abaixo ou separada por ponto médio (`Nubank · PIX`), priorizando a **forma efetivamente utilizada na liquidação** (`lastSettledPaymentMethod` / `settledPaymentMethod`) quando paga, com fallback na prevista; se não informada (histórico antigo ou em aberto sem definição), exibir apenas o nome da conta (ou `"Não informada"` nos detalhes) sem poluição visual.
- **Filtro em `LedgerPage.tsx`:**
  - Novo `<select id="flt-payment-method">` **`Forma de pagamento`** (opções: `Todas`, `Sem forma informada`, e nomes de formas cadastradas nas contas do perfil ativo).
- **`EntryDetailDrawer.tsx`:**
  - Card de detalhes financeiros exibe `Conta / Banco` + `Forma de pagamento` (exibindo `"Prevista"` vs. `"Utilizada no pagamento"` quando aplicável).
- **Exportação CSV (`exportEntriesCsv`):**
  - Nova coluna **`Forma_de_Pagamento`** após `Conta_Banco`, passando obrigatoriamente por `sanitizeCsvCell(...)` (proteção anti-CSV-injection).

---

## 4. Pilar 3 — Remoção do Campo `Descrição` nos Lançamentos (`RF-124` a `RF-126`)

### 4.1. Nova Ordem Limpa no `QuickEntryDrawer.tsx` (`Despesa` / `Receita`) e `EditEntryModal.tsx`

Removemos **completamente** o input `Descrição` nas abas `Despesa` e `Receita` do `QuickEntryDrawer` e no `EditEntryModal`:

```
+-------------------------------------------------------------------------+
| Novo Lançamento                                                     [×] |
+-------------------------------------------------------------------------+
| [ Despesa ]  [ Receita ]  [ Transferência ]                             |
| Perfil financeiro destino: [ Pessoal (BRL) v ]            (se aplicável)|
|                                                                         |
| +---------------------------------------------------------------------+ |
| | Já foi pago? (*)  [ Sim, já paguei ]  [ Ainda vou pagar ]           | |
| |                                                                     | |
| | Conta / Banco de saída *  [+ Nova]   | Data do pagamento *          | |
| | [ Nubank · R$ 3.450,00 v ]           | [ 14/12/2026        ]        | |
| |                                                                     | |
| | Forma de pagamento *  [+ Nova forma]                                | |
| | [ PIX (Padrão)             v ]                                      | |
| +---------------------------------------------------------------------+ |
|                                                                         |
| Valor * (?)                                                [ FX ] (?)   |
| [ R$   350,00                                                      ]   |
|                                                                         |
| Categoria *  [+ Nova]              | Subcategoria  [+ Nova]             |
| [ Alimentação                v ]   | [ Supermercado            v ]      |
|   ↳ Identificação gerada: "Alimentação · Supermercado"                  |
|                                                                         |
| ▸ Mais opções (Observações, Centro de custo, Mês DRE, Comprovante)      |
+-------------------------------------------------------------------------+
| [ Cancelar ]                                        [ Salvar lançamento ] |
+-------------------------------------------------------------------------+
```

- **Prévia sutil de identificação:** uma linha discreta (`11px`, `--text-muted`) abaixo de Categoria/Subcategoria confirma ao usuário como o lançamento aparecerá no extrato (ex.: `Identificação no extrato: Alimentação · Supermercado`).
- **`Observações` preservada:** dentro de *Mais opções* (recolhido por padrão para máxima agilidade), o textarea/input **`Observações (opcional)`** permite anotar detalhes pontuais (`"Compra da semana"`, nº de nota fiscal, etc.).
- **Escopo preservado (`PD-04` Opção A):**
  - Aba `Transferência` (`QuickEntryDrawer`) e `TransfersPage`: mantêm descrição opcional / justificativa entre perfis;
  - `CardPurchaseDrawer` (`Estabelecimento / Descrição`), `RecurrenceRuleDrawer` (`Nome identificador`) e `CommitmentDrawer` (`Nome do financiamento / contrato`): permanecem intactos.

### 4.2. Exibição Limpa Sem Repetição Visual (`RF-125.3`, `RF-126`)

Na tabela de `LedgerPage.tsx`, nos cards de `OverviewPage.tsx` e no cabeçalho de `EntryDetailDrawer.tsx`, aplicamos um helper único **`resolveEntryDisplayHeader(entry, categories)`**:

| Caso do Registro | Título Principal (`13px font-medium`) | Linha Secundária (`11px --text-secondary`) |
| :--- | :--- | :--- |
| **Lançamento novo sem descrição manual** (com subcategoria) | `Alimentação · Supermercado` | `Despesa` · *(badges de Recorrência / Parcela / %)* · *(trecho discreto de Observações se houver)* |
| **Lançamento novo sem subcategoria** (`Geral`) | `Salário` | `Receita` · *(badges / Observações se houver)* |
| **Lançamento histórico antigo com descrição própria** (diferente da categoria) | `Padaria do Zé` | `Despesa · Alimentação` · *(preserva 100% o histórico!)* |

- **Cabeçalho da coluna na `LedgerPage`:** deixa de ser `"Descrição & Categoria"` e passa a ser **`Categoria / Identificação`** (ou **`Lançamento & Categoria`**), eliminando o peso conceitual de "Descrição" e evitando duplicar o nome da categoria em duas linhas.
- **Placeholder da busca textual:** `"Buscar por categoria, observação, forma ou histórico..."`.
- **Retrocompatibilidade:** na edição (`EditEntryModal`) de um registro histórico que possuía `description` distinta da categoria, exibir um aviso discreto no subtítulo (`"Registro histórico: Padaria do Zé"`) informando que ao alterar a categoria o rótulo seguirá a nova classificação (ou preservará conforme contrato da API).

---

## 5. Pilar 4 — Autonomia Segura do Usuário Principal (`OWNER`) para Edição e Exclusão (`RF-120` a `RF-123`)

### 5.1. Padrão Visual Universal: `SafeDeleteModal` & `ProtectedFieldNotice`

Para garantir **autonomia máxima sem ruído visual** (evitando "Síndrome do Card Infinito" e poluição de botões vermelhos gritantes):

1. **Posicionamento discreto do botão `Excluir`:**
   - **Em listas/cards (`AccountsPage`, `CostCentersPage`, `CreditCardsPage`, `ReservesPage`, `ContextsCategoriesPage`, `RecurrencesPage`, `CommitmentsPage`, `InvoiceDetailPage`):** ícone discreto `Trash2` (`ghost` em `--text-secondary` com hover `--semantic-expense` e `bg-[var(--semantic-expense-bg)]`) acompanhado de `aria-label="Excluir <nome>"` e `title="Excluir definitivamente"`, separado visualmente de `Arquivar` / `Cancelar`.
   - **Nos painéis/modais de detalhe e edição (`EntryDetailDrawer`, `EditEntryModal`, `ReserveDetailDrawer`, `CardDrawer`, `CostCenterDrawer`):** link/botão discreto `Excluir definitivamente` alinhado à esquerda do rodapé (mantendo `Cancelar` e a ação primária `Salvar` agrupadas à direita).
2. **`SafeDeleteModal.tsx` (Componente Compartilhado em `shared/ui/`):**
   - **Quando elegível (`blocked = false`):**
     - Título: `Excluir definitivamente "<Nome>"`
     - Corpo: resumo conciso + confirmação clara de impacto (ex.: `"Esta ação remove o cadastro permanentemente e gera registro na Auditoria. Para ocultar preservando histórico, utilize Arquivar."` ou `"Serão removidos também 8 lançamentos futuros em aberto (0 pagos)."`).
     - Rodapé: `[ Cancelar ]` + `[ Excluir definitivamente ]` (`variant="danger"`).
   - **Quando protegido por vínculos financeiros (`blocked = true`):**
     - Título: `Exclusão bloqueada para "<Nome>"`
     - Bloco semântico `--semantic-warning-bg` / `--semantic-warning-border` informando **exatamente qual vínculo e quantos registros existem** (ex.: `"Esta conta possui 14 movimentações confirmadas no extrato e 2 lançamentos em aberto."`).
     - Rodapé com a **saída prática imediata ali mesmo no diálogo**: `[ Fechar ]` + `[ Arquivar conta ]` ou `[ Desfazer pagamento (Estorno) ]` ou `[ Inativar forma ]` ou `[ Conferir saldo ]`.
3. **`ProtectedFieldNotice` (Dentro de Formulários de Edição):**
   - Em vez de esconder campos (como saldo inicial e moeda na edição de conta), os campos ficam **visíveis e editáveis** sempre que não houver movimentação impeditiva.
   - Quando houver movimentação impeditiva, exibem estado `disabled` limpo acompanhado de nota objetiva abaixo (`Lock` `12px` + texto em português cotidiano + link de ação direta como `"Desfazer pagamento (Estorno) →"` ou `"Conferir saldo com o banco →"`).

### 5.2. Matriz Visual por Entidade na Plataforma

| Módulo / Tela | Edição Liberada Quando Sem Movimentos (`RF-120`) | Exclusão Definitiva Segura (`RF-121`) | Saída Segura Quando Houver Vínculos (`RF-122`) |
| :--- | :--- | :--- | :--- |
| **1. Contas / Bancos** (`AccountsPage.tsx`) | `Editar conta` passa a exibir **Saldo inicial, Data inicial e Moeda** editáveis quando `0` movimentações/faturas/reservas vinculadas. | Botão `Excluir` no card/modal quando `0` movimentações, lançamentos, transferências, conciliações, reservas e cartões. | Aviso com contagem de vínculos + atalho para **`Arquivar conta`** ou **`Conferir saldo com o banco`**. |
| **2. Formas de Pagamento** (`PaymentMethodsDrawer.tsx`) | Renomear, marcar padrão e inativar sempre. | `Excluir` quando `0` lançamentos e `0` movimentações vinculadas. | Aviso com contagem de usos + botão **`Inativar forma`**. |
| **3. Perfis Financeiros** (`ContextsCategoriesPage.tsx`) | Editar nome, finalidade, descrição sempre; editar **Moeda padrão e Fuso horário** quando vazio de histórico. | Botão `Excluir` quando `0` lançamentos/contas com movimento/cartões/reservas/ciclos e houver outro perfil ativo na org. | Aviso explicando vínculos (ou regra de último perfil) + botão **`Arquivar perfil`**. |
| **4. Categorias & Subcategorias** (`CategoriesPage.tsx`) | Editar nome/DRE/cor/ícone/ordem; `OWNER` pode editar/excluir categorias iniciais não técnicas sem uso. | `DeleteCategoryModal` já existente (`0` vínculos e `0` filhas). | Botões **`Arquivar em vez de excluir`** e **`Mesclar / Substituir`**. |
| **5. Centros de Custo** (`CostCentersPage.tsx` / `CostCenterDrawer.tsx`) | Editar nome, código, descrição, teto mensal e ativo/arquivado sempre. | Novo botão `Excluir` no card e no rodapé de `CostCenterDrawer` quando `0` vínculos. | Aviso com contagem de vínculos + botão **`Arquivar centro de custo`**. |
| **6. Cartões de Crédito** (`CreditCardsPage.tsx` / `CardDrawer.tsx`) | `CardDrawer` libera troca de **Moeda** quando `0` compras e `0` faturas fechadas/pagas (além de todos os outros campos). | Novo botão `Excluir cartão` distinto de `Cancelar cartão`, liberado quando `0` compras/pagamentos/rolagens. | Aviso com contagem de compras/faturas + botões **`Bloquear cartão`** / **`Cancelar cartão`**. |
| **7. Compras no Cartão** (`InvoiceDetailPage.tsx` / `CardPurchaseDrawer.tsx`) | Nova ação **`Editar compra`** na linha da fatura aberta (abre `CardPurchaseDrawer` em modo edição para estabelecimento, categoria, subcategoria, centro de custo, valor, data e parcelas). | Nova ação **`Excluir compra`** removendo parcelas abertas e recompondo fatura/limite imediatamente quando todas as parcelas estiverem em faturas **abertas sem pagamento/rolagem**. | Orientação direta para **`Cancelar compra`** ou **`Estorno / Reembolso`** em fatura fechada/paga. |
| **8. Reservas Financeiras** (`ReservesPage.tsx` / `ReserveDetailDrawer.tsx` / `ReserveDrawer.tsx`) | `ReserveDrawer` libera edição de **Moeda** quando `0` movimentações registradas (além de nome, meta, data, conta, aporte). | Nova ação **`Excluir reserva`** no `ReserveDetailDrawer` (e listagem) quando saldo `= 0` e `0` movimentações. | Aviso com saldo/movimentos + atalho para **`Retirar da reserva`** e **`Concluir / Cancelar`**. |
| **9. Lançamentos Avulsos** (`EditEntryModal.tsx` / `EntryDetailDrawer.tsx` / `LedgerPage.tsx`) | Com `0` liquidações: libera inclusive seletor **Tipo (`Despesa` / `Receita`)** e **Moeda**, além de valor, datas, conta, forma, categoria, subcategoria, centro de custo, estágio e observações. | Nova ação **`Excluir definitivamente`** em `LedgerPage` e `EntryDetailDrawer` quando `0` liquidações/movimentações (sem deixar registro riscado; avisa se houver despesa `%` dependente). | Com pagamento ativo: mostra bloqueio educativo com data/valor e botão direto **`Desfazer pagamento (Estorno)`** para destravar edição/exclusão. |
| **10. Recorrências & Financiamentos** (`RecurrencesPage.tsx` / `RecurrenceRuleDrawer.tsx` / `CommitmentsPage.tsx` / `CommitmentDrawer.tsx`) | **Recorrência (0 pagas):** libera tipo, moeda, frequência, dia e data início.<br>**Financiamento:** nova ação **`Editar financiamento`** (metadados sempre; valor total, parcelas, frequência e datas se `0` pagas). | Nova ação **`Excluir`** nos dois módulos quando `0` parcelas pagas/liquidadas, apagando regra/contrato + parcelas abertas em conjunto com resumo claro no modal. | Aviso com contagem de parcelas pagas + atalho **`Pausar / Encerrar`** (recorrência) ou **`Encerrar / Renegociar`** (financiamento). |
| **11. Transferências** (`TransfersPage.tsx`) | Preserva edição via estorno auditado. | Transferência efetivada **nunca é apagada silenciosamente** (protege os 2 bancos simultaneamente). | Mensagem clara + botão **`Desfazer transferência (Estorno)`**. |

---

## 6. Pilar 5 — Balões Contextuais `?` (`helpCatalog.ts`) e Guia de Uso (`UserGuideDrawer.tsx`) (`RNF-080`)

### 6.1. Novos Tópicos no Catálogo Único (`apps/web/src/shared/help/helpCatalog.ts`)

Todos os novos tópicos seguem o padrão editorial (`title`, `whatIs`, `impact`, seção correspondente no `UserGuideDrawer.tsx`), botão `type="button"` com `tabIndex={-1}` e fechamento isolado em Portal `z-[70]`:

| `topicId` | Seção no Guia | Título Humano | O que explica (`whatIs` + `impact`) |
| :--- | :--- | :--- | :--- |
| **`account.paymentMethods`** | Contas / Lançamentos | *Formas de pagamento da conta* | Cada banco aceita meios próprios (PIX, Débito, TED, Boleto). Cadastrar as formas aceitas torna os lançamentos exatos, habilita filtros no extrato e permite marcar uma forma padrão automática. |
| **`entry.paymentMethod`** | Lançamentos | *Forma de pagamento utilizada ou prevista* | Indica qual meio daquela conta foi usado (ou será usado) para pagar ou receber. Atualiza na hora conforme o banco selecionado e aparece no extrato e na exportação CSV. |
| **`entry.categoryAsTitle`** | Lançamentos | *Identificação automática pela Categoria* | Em Despesas e Receitas, a Categoria e a Subcategoria já identificam o lançamento sem precisar repetir uma descrição manual. Para anotações extras pontuais, utilize `Observações` em *Mais opções*. |
| **`transfer.paymentMethods`** | Lançamentos | *Formas de pagamento na transferência* | Registro opcional de como o valor saiu do banco de origem e entrou no banco de destino (ex.: PIX ou TED) para facilitar conferência posterior no extrato. |
| **`governance.safeDeleteVsArchive`** | Governança / Autonomia | *Excluir definitivamente vs. Arquivar / Estornar* | Registros sem movimentações bancárias ou faturas pagas podem ser excluídos definitivamente sem deixar rastro na tela. Quando já existe movimento real no banco, o sistema protege seu saldo e orienta a Arquivar ou Desfazer o pagamento (Estorno). |
| **`card.editOrDeletePurchase`** | Cartões | *Editar ou excluir compra no cartão* | Compras cujas parcelas estejam em faturas ainda abertas e sem pagamentos podem ser editadas ou excluídas livremente, recalculando na hora o total da fatura e o limite. Após fechamento ou pagamento, utilize Cancelar ou Estorno. |
| **`planning.editOrDeleteRule`** | Recorrências & Ciclos | *Editar ou excluir recorrência e financiamento* | Antes da primeira parcela paga, valores, datas, frequência e exclusão do contrato inteiro são livres. Após pagamentos confirmados, edições preservam o histórico e ajustes futuros ocorrem via atualização de parcelas abertas ou encerramento. |
| **`owner.fullAutonomyScope`** | Equipe & Segurança | *Autonomia do Proprietário e Auditoria* | O Proprietário (`OWNER`) tem acesso automático para editar e excluir cadastros elegíveis em qualquer perfil da organização, com todas as alterações gravadas na trilha de Auditoria. |

### 6.2. Revisão de Textos Existentes em `helpCatalog.ts`

Atualizar menções ao antigo fluxo de descrição manual nos tópicos de lançamento (`entry.amount`, `entry.settledNow`, `entry.notes`), reforçando o uso de **Categoria / Subcategoria** como título principal e **Observações** para detalhes adicionais.

---

## 7. Garantias Técnicas de UI, Foco, Acessibilidade e Responsividade (`design-craft`)

1. **Estabilidade Absoluta de Digitação (`RNF-074` & `RNF-078`):**
   - `PaymentMethodsDrawer`, `InlinePaymentMethodModal` (`z-[60]`) e `SafeDeleteModal` serão implementados com `Drawer.tsx` / `Modal.tsx` corrigidos na `TASK-010` (`onCloseRef`, foco inicial no input após `20ms`, restauração somente ao fechar) e `prevOpenRef` / chave primitiva estável, garantindo **zero perda de foco durante digitação**.
   - Nenhum subcomponente interativo será declarado dentro da função de outro componente React.
   - Troca de conta no `QuickEntryDrawer`, `EditEntryModal`, `SettleEntryModal` ou `PayInvoiceDrawer` recalcula formas de pagamento em memória (`< 50ms`) sem reiniciar `amountMinor`, `categoryId`, `subcategoryId`, `dueDate` ou `notes`.
2. **Responsividade (`360px` Mobile → `1440px+` Desktop):**
   - No `QuickEntryDrawer` (`480px–560px`), o bloco principal organiza `Conta / Banco` + `Data` lado a lado em `sm:grid-cols-2` e `Forma de pagamento` em largura total ou grade harmônica para evitar truncamento em celulares `360px`.
   - Botões de ação nas tabelas (`AccountsPage`, `LedgerPage`, `InvoiceDetailPage`, `CommitmentsPage`, `RecurrencesPage`) mantêm quebra responsiva (`flex-wrap gap-1.5`) e versão mobile em card no `DataLedgerTable`.
3. **Acessibilidade & Motion:**
   - Todos os botões de ícone (`Excluir`, `Editar`, `Inativar`, `Tornar padrão`, `+ Nova forma`, `?`) terão `aria-label` descritivo com o nome do registro e anéis `:focus-visible`.
   - Transições mantidas exclusivamente via GPU (`transform`, `opacity`, `150ms–220ms`, `--ease-precision`) com respeito obrigatório a `@media (prefers-reduced-motion: reduce)`.
4. **Checklist de Compatibilidade com Contratos (`Solution Architect`):**
   - Esta proposta visual será sincronizada diretamente com os endpoints, DTOs de `PaymentMethodDto`, campos de contagem de vínculos / elegibilidade de exclusão (`canDelete` / `deleteBlockedReason` / `linksCount`), payloads de edição ampliada e eventos de auditoria definidos em `docs/architecture/TASK-011-architecture.md`.

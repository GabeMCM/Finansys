# TASK-010 — Especificação de Requisitos de Produto (Escolha de Conta no Lançamento, Auditoria de Nomenclaturas e Fluidez de Digitação)

- **ID da Demanda:** TASK-010
- **Natureza:** Correção Crítica de Usabilidade, Revisão Completa de Nomenclaturas e Experiência Sem Atrito
- **Produto:** SaaS de Gestão Financeira Multiempresa / Multicontexto
- **Status:** Aguardando Aprovação do Product Owner (PO)
- **Data:** 2026-12-11
- **Responsável:** Product Analyst
- **Documentos de Referência:**
  - Definição da Demanda: [TASK-010.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-010.md)
  - Diretrizes do Produto: [PROMPT.md](file:///home/capgestec/projetos/Controle_Financeiro/PROMPT.md) (§9 e Diretriz Final)
  - Requisitos Anteriores: [TASK-001-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-001-requirements.md) a [TASK-009-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-009-requirements.md)

---

## 1. Mapeamento de Contexto e Diagnóstico de Uso Real

### 1.1. Problemas Relatados pelo Product Owner
Durante o uso real da plataforma em ambiente ativo, o Product Owner identificou três problemas urgentes que prejudicam a compreensão e a operação cotidiana do produto:

1. **Incapacidade/dificuldade de escolher a conta financeira no lançamento:**
   > *"Percebi hoje durante o uso que não consigo escolher a conta financeira na qual o lançamento está sendo realizado. Preciso que o usuário consiga informar de qual conta/banco está sendo retirado ou entrado o valor que está sendo lançado."*
2. **Nomenclaturas confusas em diversas partes do sistema:**
   > *"Percebi que as nomenclaturas estão confusas em diversas partes do sistema, deixando o usuário confuso quanto à utilização de features."*
3. **Interrupção de digitação em diversos inputs:**
   > *"Outro detalhe é o mesmo bug de interrupção de digitação em diversos inputs, algo que já havia sido mencionado anteriormente."* *(Diagnóstico técnico conduzido em conjunto com Frontend Engineer; requisito de qualidade garantido em `RNF-074`.)*

---

### 1.2. Diagnóstico Detalhado: Por Que a Escolha da Conta no Lançamento Falha ou Confunde Hoje?

A inspeção completa das telas de lançamento, detalhes, pagamentos, contas e visão geral (`QuickEntryDrawer`, `EntryDetailDrawer`, `EntryActionModals`, `LedgerPage`, `AccountsPage`, `OverviewPage` e estado global de contas) revelou **6 causas concretas** para o problema relatado pelo PO:

1. **Rótulo hermético e posição secundária no Lançamento Rápido (`QuickEntryDrawer`):**
   - O seletor de conta não está visível como campo principal do lançamento (junto a *Valor*, *Descrição* e *Categoria*). Fica recolhido lá embaixo dentro do bloco secundário `"Situação inicial"`, com o rótulo confuso **`"Conta movimentada"`** (quando *Já pago*) ou **`"Conta prevista"`** (quando *A pagar*), exibindo apenas `Nome (BRL)` sem mostrar o saldo da conta e passando totalmente despercebido para quem procura *"De qual banco saiu ou entrou?"*.
2. **Falta de saída quando não há conta bancária cadastrada no perfil/contexto (`QuickEntryDrawer` e `SettleEntryModal`):**
   - Quando o perfil selecionado ainda não possui contas bancárias ativas, o campo exibe apenas `"Sem conta cadastrada"` (ou um seletor completamente vazio na tela de pagamento de conta em `EntryActionModals`), sem orientar o usuário e sem oferecer **criação rápida inline da conta/banco** ali mesmo — obrigando o usuário a fechar o lançamento e navegar até outra página.
3. **Impossibilidade de editar a conta (ou outros dados) de um lançamento avulso já criado (`EntryDetailDrawer` / `LedgerPage`):**
   - Embora o sistema suporte atualização de lançamentos, a interface de detalhes (`EntryDetailDrawer`) só oferece botão `"Editar na série"` para lançamentos vindos de recorrência. Para lançamentos avulsos em aberto (criados sem conta ou na conta errada), **não há botão de editar** para informar ou corrigir a conta financeira antes de pagar/receber!
4. **Cegueira da conta real utilizada após o pagamento (`LedgerPage` e `EntryDetailDrawer`):**
   - Quando uma obrigação nasce sem conta prevista (comum em recorrências, parcelamentos ou contas lançadas antes de decidir por qual banco pagar) e o usuário a paga selecionando `"Banco Itaú"`, tanto a coluna `Conta` da lista de lançamentos quanto a ficha de detalhes (`EntryDetailDrawer`) continuam exibindo **`"—"`** ou **`"Conta prevista: Não definida"`**, dando a clara sensação de que o banco selecionado foi ignorado!
5. **Desalinhamento ao utilizar Reserva Financeira no Lançamento Rápido (`QuickEntryDrawer`):**
   - Ao marcar `"Pagar utilizando uma reserva financeira"`, quando a reserva é vinculada a uma conta bancária específica (ex.: Poupança), o formulário não pré-seleciona nem destaca qual conta bancária está sendo debitada.
6. **Falta de atalho contextual nas próprias contas (`AccountsPage` e `OverviewPage`):**
   - Ao visualizar a lista de bancos/contas na tela principal ou em Contas & Bancos, não há ação direta `"+ Lançar nesta conta"` para abrir o lançamento já apontando para aquele banco específico.

---

### 1.3. Auditoria Completa de Nomenclaturas Confusas (De ➔ Para)

O levantamento em todo o aplicativo (`AppShell`, `OverviewPage`, `LedgerPage`, `QuickEntryDrawer`, `EntryDetailDrawer`, `EntryActionModals`, `AccountsPage`, `ReconciliationPage`, `RecurrenceRuleDrawer`, `CommitmentDrawer`, `CardPurchaseDrawer`, `PayInvoiceDrawer`, `ReserveDrawer`, `DreReportPage`, `CashFlowPage`, `AnnualCyclesPage`, `ProjectionsSimulatorPage`, `ProfileSettingsPage`, `Badge` e `helpCatalog`) mapeou os termos técnicos ou contábeis que afastam o usuário comum, propondo tradução clara para **português cotidiano direto**:

#### A. Navegação e Estrutura Geral (`AppShell` e Conceito Base)

| Onde Aparece | Termo Confuso Atual | Novo Termo Claro (Português do Dia a Dia) | Motivo da Melhoria |
| :--- | :--- | :--- | :--- |
| Menu / Seletor superior | `Contextos Financeiros` / `Contextos` | **`Perfis Financeiros`** *(ou `Empresas & Perfis` — `PD-02`)* | "Contexto" é jargão técnico; o usuário pensa em "Meu perfil pessoal", "Família" ou "Minha empresa". |
| Menu Operacional | `Visão Geral` | **`Painel do Perfil`** *(ou `Resumo do Mês`)* | Diferencia claramente da `Visão Consolidada (Tudo Junto)`. |
| Menu Operacional | `Visão Consolidada` | **`Visão Consolidada (Todos os Perfis)`** | Deixa explícito que soma vários perfis/empresas juntos. |
| Menu Operacional | `Extrato & Movimentações` | **`Lançamentos & Extrato`** | Linguagem direta que todo usuário reconhece imediatamente. |
| Menu Operacional | `Contas & Conciliação` | **`Contas & Bancos`** *(subtítulo: Conferência de Saldo)* | "Conciliação" assusta usuários pessoais; "Contas & Bancos" é óbvio. |
| Menu Planejamento | `Compromissos` | **`Financiamentos & Parcelamentos`** | "Compromisso" é vago; o usuário procura financiamentos, empréstimos e contratos parcelados. |
| Menu Planejamento | `Ciclos Anuais` | **`Planejamento Anual`** | Muito mais intuitivo que "Ciclo Anual". |
| Menu Planejamento | `Simulador What-If` | **`Simulador (E se...?)`** | Termo inglês *What-If* afasta quem não fala inglês ou não conhece finanças corporativas. |
| Menu Relatórios | `Relatórios & DRE` | **`Relatórios & Resultado (DRE)`** | Traduz a sigla contábil DRE para todo mundo entender de cara. |

#### B. Lançamentos, Contas Bancárias, Pagamentos e Extrato

| Onde Aparece | Termo Confuso Atual | Novo Termo Claro (Português do Dia a Dia) | Motivo da Melhoria |
| :--- | :--- | :--- | :--- |
| Lançamento Rápido (Despesa) | `Conta movimentada` / `Conta prevista` | **`Conta / Banco de saída`** *(ou `Conta / Banco previsto de saída`)* | Responde diretamente à pergunta: *"De qual banco está saindo esse valor?"* |
| Lançamento Rápido (Receita) | `Conta movimentada` / `Conta prevista` | **`Conta / Banco de entrada`** *(ou `Conta / Banco previsto de entrada`)* | Responde diretamente à pergunta: *"Em qual banco esse valor vai entrar?"* |
| Lançamento Rápido (Situação) | `Situação inicial: Já pago / A pagar` | **`Já foi pago?`** (`Sim, já paguei` / `Ainda vou pagar`) · Receita: **`Já recebeu?`** (`Sim, já recebi` / `Ainda vou receber`) | Elimina dúvida sobre se é passado ou conta em aberto. |
| Lançamento Rápido / Filtros | `Estágio: Pendente (Obrigação) vs. Previsto (Orçamento)` | **`Tipo de previsão: Conta confirmada (desconta do Saldo Livre)`** vs. **`Apenas previsão futura (não trava saldo hoje)`** | Explica na prática o efeito no Saldo Livre sem jargão. |
| Lançamento / Detalhes / Filtro | `Data de competência` / `Competência (DRE)` | **`Mês de referência (Resultado / DRE)`** | Todo brasileiro entende "A qual mês essa conta pertence" melhor que "Competência". |
| Lançamento / Detalhes / Modal | `Data da liquidação` | **`Data do pagamento`** (despesa) / **`Data do recebimento`** (receita) | "Liquidação" parece termo jurídico ou de liquidação de loja. |
| Botões / Ações / Modal | `Liquidar` / `Liquidar movimentação` / `Confirmar liquidação` | **`Pagar`** (despesa) / **`Receber`** (receita) / **`Registrar pagamento`** *(ou `Baixar`)* | Ação natural cotidiana do usuário. |
| Modal de Pagamento (< valor) | `Quitação final` vs. `Liquidação parcial` | **`Quitar conta totalmente (encerra com este valor)`** vs. **`Pagar só uma parte (fica saldo restante)`** | Elimina dúvida sobre o que acontece com a diferença. |
| Ações / Badges / Extrato | `Estornar` / `Estornar liquidação` / `Estorno` | **`Desfazer pagamento (Estorno)`** / **`Pagamento desfeito (Estorno)`** | Mantém "Estorno" entre parênteses pela precisão bancária, mas diz em português simples o que faz. |
| Detalhes / Ações | `Cancelar obrigação` | **`Cancelar lançamento`** | Unifica o vocabulário com "Lançamento". |
| Abas de Lançamentos & Extrato | `Obrigações & Planejado vs. Realizado` | **`Contas a Pagar / Receber & Lançamentos`** | Nome claro e direto do que está listado na aba. |
| Abas de Lançamentos & Extrato | `Razão Bancário Real (Por Conta)` / `Conta do razão` / `Histórico do Razão` | **`Movimentação Bancária Real (Por Conta)`** / **`Extrato do banco`** / **`Descrição no extrato`** | "Razão" é termo exclusivamente contábil desconhecido pela maioria dos usuários. |
| Tabela / Coluna | `Desvio` | **`Diferença (Pago vs. Previsto)`** | Mais imediato que "Desvio". |
| Filtro de Movimentos | `Natureza: Liquidação` | **`Tipo: Pagamento / Recebimento`** | Muito mais compreensível na conferência de extrato. |

#### C. Contas, Conferência de Saldo e Reservas

| Onde Aparece | Termo Confuso Atual | Novo Termo Claro (Português do Dia a Dia) | Motivo da Melhoria |
| :--- | :--- | :--- | :--- |
| Cadastro de Conta | `Conta de liquidez imediata` (`Líquida` / `Baixa liquidez`) | **`Dinheiro disponível para uso imediato`** (`Disponível na hora` vs. `Aplicado / Com carência`) | Explica exatamente o critério sem jargão financeiro. |
| Conferência de Saldo | `Conciliar saldo` / `Conciliar esta conta` / `Data de referência da conferência` | **`Conferir saldo com o banco`** / **`Data do extrato bancário`** | "Conciliar" é um dos termos que mais confunde usuários iniciantes. |
| Conferência de Saldo | `Movimentação Operacional (Impacta DRE)` vs. `Ajuste Patrimonial Neutro (Não altera DRE)` | **`Contar como receita ou despesa do mês (ex.: tarifa ou rendimento)`** vs. **`Apenas acertar o saldo antigo (sem alterar resultado do mês)`** | Traduz imediatamente a consequência prática da escolha. |
| Reservas | `Aporte` / `Resgate` / `Aporte virtual` | **`Guardar na reserva (Aporte)`** / **`Retirar da reserva (Resgate)`** / **`Separar do Saldo Livre (mesma conta)`** | Linguagem direta; mantém o termo clássico entre parênteses. |
| Transferências / Reservas | `Movimentação patrimonial neutra` / `Neutra no DRE` | **`Apenas troca de conta (não altera lucro nem gastos)`** | Explica o conceito sem soar técnico. |

#### D. Planejamento, Cartões, Relatórios e Configurações

| Onde Aparece | Termo Confuso Atual | Novo Termo Claro (Português do Dia a Dia) | Motivo da Melhoria |
| :--- | :--- | :--- | :--- |
| Recorrências | `Natureza orçamentária` (`Variável Contínua`, `Fixa Contratual`, `Anual/Periódica`, `Sazonal`) | **`Como estimar no próximo ano`** (*`Pela média dos gastos`*, *`Valor fixo do contrato`*, *`Conta anual em mês fixo (ex.: IPTU)`*, *`Meses específicos (ex.: 13º)`*) | O usuário entende na hora para que serve a opção. |
| Recorrências / Parcelamentos | `Dia nominal` / `Política para meses curtos` | **`Dia padrão de vencimento`** / **`Quando o mês for menor (fev/30 dias)`** | "Nominal" soa confuso no dia a dia. |
| Compromissos | `Novo compromisso limitado` / `Direção do compromisso` | **`Novo financiamento ou parcelamento`** / **`Tipo: Tenho a pagar` vs. `Tenho a receber`** | Direto ao ponto. |
| Cartões (Compra / Fatura) | `Fatura alvo` / `Rolar saldo` / `Rolada` / `Conferência cambial` | **`Cobrar em qual fatura?`** / **`Jogar saldo restante para o próximo mês (Rolagem)`** / **`Saldo jogado p/ próximo mês`** / **`Acertar valor final em moeda estrangeira`** | Evita que o usuário se pergunte o que significa "rolar" ou "fatura alvo". |
| DRE & Relatórios | `DRE Gerencial Operacional` / `Regime de apuração: Competência Efetiva vs. Somente Liquidado` | **`Resultado do Período (Lucro e Gastos — DRE)`** / **`Considerar no cálculo: Contas do mês (pagas + a pagar)`** vs. **`Somente o que já foi pago/recebido`** | Deixa cristalina a diferença entre os dois modos de leitura. |
| Fluxo de Caixa | `Regime de Caixa` / `Deduzir contas atrasadas no Dia 0` | **`Entradas e Saídas Bancárias`** / **`Descontar contas atrasadas já no saldo de hoje`** | Elimina "Dia 0" e "Regime de Caixa". |
| Configurações | `Horizonte do Saldo Comprometido` | **`Prazo das contas a descontar do Saldo Livre`** | Explica exatamente o efeito no painel principal. |
| Ciclo Fechado | `Justificativa da intervenção excepcional em ciclo fechado` | **`Motivo para alterar um ano já encerrado`** | Claro, humano e sem tom burocrático. |

---

## 2. Requisitos Funcionais (RF)

> **Convenção de Rastreabilidade:** Os requisitos `RF-110` a `RF-116` dão sequência direta à numeração do catálogo de produto (`TASK-001` a `TASK-009`).

### 2.1. Escolha Clara, Visível e Completa da Conta Financeira (`RF-110` a `RF-112`)

#### **RF-110 — Seletor Explícito e Destacado de Conta / Banco no Lançamento (`PD-01`)**
Ao registrar qualquer Receita ou Despesa no Lançamento Rápido (ou em fluxos equivalentes de criação):
- **RF-110.1 (Rótulo Direto e Visibilidade Principal):** O campo de escolha da conta bancária deve aparecer com destaque claro no formulário principal (não oculto em seções secundárias) usando rótulo inequívoco conforme a natureza e estado:
  - Despesa já paga: **`Conta / Banco de saída`**;
  - Despesa a pagar: **`Conta / Banco previsto de saída`**;
  - Receita já recebida: **`Conta / Banco de entrada`**;
  - Receita a receber: **`Conta / Banco previsto de entrada`**.
- **RF-110.2 (Exibição de Saldo e Troca Livre):** Cada opção no seletor deve mostrar **Nome da conta + Moeda + Saldo atual** (ex.: `Nubank · R$ 2.450,00`), permitindo trocar livremente entre todas as contas ativas do perfil/contexto selecionado (com atualização coerente da moeda caso o usuário escolha uma conta em moeda diferente).
- **RF-110.3 (Obrigatoriedade Coerente e Pré-Seleção Inteligente):**
  - Quando marcado como **Já foi pago / Já recebi**, a seleção de uma conta ativa é obrigatória antes de salvar;
  - Quando marcado como **Ainda vou pagar / Ainda vou receber**, o usuário pode escolher a conta prevista ou deixar explicitamente `"Definir depois (no pagamento)"`, sem gerar ambiguidade;
  - Se o usuário marcar `"Pagar utilizando uma reserva financeira"` vinculada a uma conta bancária específica, o sistema sugere automaticamente aquela conta vinculada como conta de saída (permitindo alteração manual livre);
  - Se houver apenas uma conta ativa no perfil, ela pode vir pré-selecionada mantendo o seletor **habilitado e visível**; se houver múltiplas contas, nenhuma seleção pode ficar oculta ou bloqueada.

#### **RF-111 — Cadastro Rápido *Inline* de Conta Bancária Quando Não Houver Contas Disponíveis (`PD-01`)**
- Quando o perfil/contexto selecionado não possuir nenhuma conta financeira ativa cadastrada (tanto no **Lançamento Rápido** quanto no **Modal de Pagamento/Recebimento** ou **Pagamento de Fatura**):
  - O sistema não pode apenas mostrar um seletor vazio ou `"Sem conta cadastrada"`;
  - Deve exibir uma orientação humana clara (*"Você ainda não cadastrou uma conta ou carteira neste perfil"*) acompanhada de um botão rápido **`"+ Cadastrar conta / banco"`** (para usuários com permissão de criar contas) que abre um mini-formulário sobreposto, cria a conta na hora e **a seleciona automaticamente sem perder os dados já digitados no lançamento**.

#### **RF-112 — Edição de Lançamentos Avulsos, Visibilidade da Conta Real Movimentada e Atalho Contextual (`PD-01`, `PD-04`)**
- **RF-112.1 (Edição de Lançamento Avulso nos Detalhes):** Para lançamentos avulsos (não vinculados a séries bloqueadas ou cartões), a tela de detalhes do lançamento deve oferecer ação clara **"Editar lançamento"** permitindo alterar conta prevista, descrição, valor planejado, datas, categoria, centro de custo e observações enquanto ainda não encerrado em ciclo fechado.
- **RF-112.2 (Exibição Fiel da Conta Movimentada Após Pagamento/Recebimento):** Na lista de lançamentos e na ficha de detalhes do lançamento:
  - Se o lançamento já foi pago ou recebido (`Realizado` ou `Parcialmente realizado`), exibir prioritariamente a **conta real onde o dinheiro efetivamente saiu/entrou** (inclusive se o lançamento nasceu sem conta prevista e a conta foi escolhida apenas na hora de pagar/receber!), evitando exibir `"—"` ou `"Não definida"` após a quitação;
  - Se ainda estiver em aberto, exibir a conta prevista configurada (ou `"A definir"` quando opcionalmente deixada em aberto).
- **RF-112.3 (Atalho `"+ Lançar nesta conta"`):** Na listagem de contas da tela **Contas & Bancos** e no painel lateral do perfil, oferecer atalho rápido para abrir o Lançamento Rápido já com aquela conta pré-selecionada (`PD-04`).

---

### 2.2. Revisão Completa e Padronização de Nomenclaturas (`RF-113` a `RF-116`)

#### **RF-113 — Substituição Completa de Jargões Confusos por Português do Dia a Dia (`PD-02`, `PD-03`)**
O sistema deve aplicar consistentemente em toda a interface web o glossário claro especificado na tabela da Seção 1.3 (conforme aprovação de `PD-02` e `PD-03`), cobrindo:
- Itens e títulos do menu lateral;
- Rótulos de campos, abas, botões de ação (`Pagar`, `Receber`, `Desfazer pagamento (Estorno)`, `Conferir saldo com o banco`), colunas de tabelas e badges de situação;
- Opções de filtros em `Lançamentos & Extrato`, `DRE`, `Fluxo de Caixa`, `Planejamento Anual`, `Recorrências`, `Financiamentos & Parcelamentos`, `Reservas` e `Cartões`.

#### **RF-114 — Coerência Total em Notificações, Erros, Relatórios e Guia `?` (`PD-05`)**
- Todas as mensagens de confirmação/alerta (*toasts*), descrições de erro, textos do catálogo do guia contextual `?` (`TASK-009`), títulos e colunas de arquivos exportados (CSV/PDF) e textos da trilha de auditoria exibida ao usuário devem ser atualizados simultaneamente para usar exatamente os mesmos novos termos definidos na `TASK-010`, garantindo zero contradição entre rótulos de tela e explicações de ajuda.

#### **RF-115 — Clareza na Distinção Entre Contas Previstas vs. Movimentações Reais e Resultado (DRE) vs. Caixa**
- Em telas de leitura crítica (`Lançamentos & Extrato`, `Relatórios & Resultado (DRE)`, `Fluxo de Caixa` e `Conferência de Saldo`), os títulos de abas e subtextos orientativos devem explicar em 1 frase simples a finalidade da visão (ex.: na aba *Contas a Pagar / Receber & Lançamentos*: *"Acompanhe o que já foi pago/recebido e o que ainda está em aberto"*; na aba *Movimentação Bancária Real*: *"Veja exatamente o que entrou e saiu em cada conta bancária e o saldo dia a dia"*).

#### **RF-116 — Preservação de Precisão e Auditoria**
- A simplificação das nomenclaturas na camada visual **não altera nenhuma regra de integridade financeira** já consolidada (`BigInt` sem ponto flutuante, independência `Planejado vs. Realizado`, neutralidade de transferências e reservas, competência de cartão no vencimento da fatura e trilha de auditoria imutável).

---

## 3. Requisitos Não Funcionais (RNF)

- **RNF-072 (Consistência Terminológica Global):** Um mesmo conceito financeiro deve possuir exatamente a mesma nomenclatura humana em todas as telas, menus, filtros, notificações e dicas de ajuda (`?`), proibindo termos mistos antigos e novos na mesma jornada.
- **RNF-073 (Descoberta Imediata e Zero Cliques Extras para Escolher Conta):** A escolha da conta/banco de saída ou entrada deve ser visível logo na abertura do Lançamento Rápido sem exigir expandir painéis ocultos (`"Mais opções"`).
- **RNF-074 (Estabilidade Absoluta de Foco e Digitação Contínua em Inputs):** Nenhum campo de digitação de texto, valor monetário, data, busca ou justificativa em qualquer tela, drawer ou modal do sistema pode perder o foco do cursor, reiniciar o valor digitado ou interromper a digitação do usuário durante atualizações de estado, validações ou carregamentos em segundo plano.
- **RNF-075 (Acessibilidade e Linguagem 100% Humana):** Todos os novos rótulos, atalhos e mensagens mantêm conformidade WCAG (rótulos associados aos campos, contraste adequado, navegação por teclado e ausência absoluta de códigos técnicos ou enums crus).

---

## 4. Matriz de Rastreabilidade (Dores do PO ➔ Requisitos ➔ Critérios Gherkin)

| Dor Relatada pelo PO | Requisitos Relacionados | Critérios Gherkin |
| :--- | :--- | :--- |
| Não conseguir escolher conta/banco de saída ou entrada no lançamento | `RF-110`, `RNF-073` | Cenário 01, Cenário 03 |
| Falta de conta cadastrada ou dificuldade para criar/editar conta do lançamento | `RF-111`, `RF-112` | Cenário 02, Cenário 04, Cenário 05 |
| Nomenclaturas confusas em menus, botões, abas, reservas, planejamento e relatórios | `RF-113`, `RF-115`, `RNF-072` | Cenário 06, Cenário 07, Cenário 08 |
| Coerência entre novos termos e guia `?` / toasts / exportações | `RF-114`, `RNF-075` | Cenário 09 |
| Bug recorrente de interrupção de digitação em inputs | `RNF-074` | Cenário 10 |

---

## 5. Premissas, Restrições e Fora de Escopo

### 5.1. Premissas
- Todas as regras de negócio de banco de dados, cálculo monetário em `BigInt`, RLS multi-tenant e API das Etapas 1 a 6 e `TASK-006`..`TASK-009` permanecem válidas e íntegras; a `TASK-010` aprimora a camada de apresentação, fluxos de seleção/edição de conta e nomenclatura humana (com eventual complemento na resposta de leitura caso o lançamento liquidado precise exibir facilmente o nome da conta onde foi pago).

### 5.2. Restrições de Negócio
- **Zero Alteração de Semântica Financeira:** Trocar `"Liquidar"` para `"Pagar / Receber"` ou `"Competência"` para `"Mês de referência (DRE)"` não muda como os cálculos de saldo, fluxo de caixa ou DRE funcionam internamente — apenas torna o significado óbvio ao usuário.
- **Compatibilidade com Ciclos Fechados e Permissões:** Editar um lançamento avulso para informar ou trocar conta respeita integralmente permissões (`entry:update`) e proteção de ciclos fechados (`cycle:override_closed`).

### 5.3. Explicitamente Fora de Escopo nesta Tarefa
- Novas funcionalidades contábeis/financeiras além de escolha/edição de conta, revisão de nomenclaturas e correção do bug de interrupção de digitação em inputs.
- Alterações de regras de cálculo de câmbio, cartão de crédito, reservas ou fechamento anual.

---

## 6. Critérios de Aceitação (Gherkin)

### Cenário 01 — Escolha Clara de Conta / Banco de Saída e Entrada no Lançamento Rápido
```gherkin
Cenário: Usuário visualiza e escolhe claramente de qual conta/banco sai ou entra o valor no Lançamento Rápido
Dado que o perfil "Finanças Pessoais" possui duas contas ativas ("Nubank" com R$ 2.500,00 e "Itaú" com R$ 1.200,00)
Quando o usuário abre o "Novo Lançamento" na aba "Despesa"
Então o seletor de conta deve estar visível diretamente no formulário principal com o rótulo claro "Conta / Banco de saída" exibindo as contas com seus respectivos saldos
Quando o usuário seleciona "Itaú · R$ 1.200,00", informa R$ 200,00 com "Sim, já paguei" marcado e salva
Então o valor deve ser debitado exatamente da conta "Itaú" (passando para R$ 1.000,00) mantendo "Nubank" intacto em R$ 2.500,00
Quando o usuário abre "Novo Lançamento" na aba "Receita"
Então o mesmo seletor deve exibir o rótulo claro "Conta / Banco de entrada" permitindo escolher exatamente em qual banco o dinheiro entrou
```

### Cenário 02 — Cadastro Rápido *Inline* de Conta Bancária Quando Não Houver Conta Cadastrada
```gherkin
Cenário: Usuário sem contas cadastradas cria uma conta bancária direto no lançamento ou pagamento sem perder o preenchimento
Dado que um perfil recém-criado possui zero contas financeiras ativas
Quando o usuário abre "Novo Lançamento", digita descrição "Aluguel", valor R$ 1.800,00 e visualiza o campo "Conta / Banco de saída"
Então o sistema deve informar claramente que não há conta cadastrada neste perfil e exibir o botão "+ Cadastrar conta / banco"
Quando o usuário clica em "+ Cadastrar conta / banco", informa "Conta Corrente Principal" e salva
Então a conta "Conta Corrente Principal" deve ser criada e selecionada automaticamente no lançamento mantendo "Aluguel" e "R$ 1.800,00" intactos para conclusão imediata
```

### Cenário 03 — Escolha da Conta ao Utilizar Reserva Financeira no Lançamento
```gherkin
Cenário: Lançamento pago utilizando reserva sugere conta vinculada permitindo troca explícita pelo usuário
Dado que o perfil possui as contas "Conta Corrente" e "Poupança", e a reserva "Viagem" (R$ 1.000,00) vinculada à "Poupança"
Quando o usuário registra uma despesa paga de R$ 400,00 no Lançamento Rápido e marca "Pagar utilizando uma reserva financeira" selecionando "Viagem"
Então o campo "Conta / Banco de saída" deve pré-selecionar a "Poupança" com indicação clara, permitindo ao usuário alterá-la manualmente caso o pagamento físico tenha saído da "Conta Corrente"
```

### Cenário 04 — Edição de Conta em Lançamento Existente e Exibição da Conta Real Movimentada
```gherkin
Cenário: Lançamento criado sem conta prevista exibe corretamente a conta real usada após o pagamento e permite edição quando em aberto
Dado que o usuário criou uma despesa avulsa "Internet" de R$ 120,00 como "Ainda vou pagar" deixando a conta como "Definir depois (no pagamento)"
Quando o usuário abre os detalhes de "Internet" antes de pagar e clica em "Editar lançamento"
Então o sistema deve permitir selecionar ou alterar a conta prevista (ex.: para "Nubank") mantendo os demais dados
Quando o usuário registra o pagamento dessa conta escolhendo "Itaú"
Então tanto na coluna "Conta / Banco" da tabela quanto na tela de detalhes do lançamento, o sistema deve exibir claramente "Itaú" (a conta real movimentada) em vez de "Não definida" ou "—"
```

### Cenário 05 — Atalho Direto `"+ Lançar nesta conta"` em Contas e Painel
```gherkin
Cenário: Usuário inicia lançamento diretamente a partir de um banco específico na tela de Contas
Dado que o usuário visualiza o cartão da conta "Carteira Digital" na tela "Contas & Bancos" (ou no Painel)
Quando clica em "Lançar nesta conta"
Então o formulário de Lançamento Rápido deve abrir com "Carteira Digital" já selecionada como conta de saída/entrada (mantendo liberdade para trocar de conta)
```

### Cenário 06 — Nomenclaturas Claras na Navegação e Menus (`PD-02`, `PD-03`)
```gherkin
Cenário: Menus principais utilizam termos do cotidiano em português claro sem jargões técnicos
Dado que o usuário autenticado acessa a aplicação web
Quando visualiza a barra lateral de navegação e o seletor superior
Então os itens devem usar exclusivamente nomenclaturas claras em português cotidiano (ex.: "Lançamentos & Extrato", "Contas & Bancos", "Financiamentos & Parcelamentos", "Planejamento Anual", "Simulador (E se...?)", "Relatórios & Resultado (DRE)", e "Perfis Financeiros" conforme decisão aprovada)
```

### Cenário 07 — Nomenclaturas Claras em Lançamentos, Pagamentos e Extrato
```gherkin
Cenário: Ações, filtros e colunas de Lançamentos & Extrato usam termos claros como Pagar/Receber, Mês de referência e Desfazer pagamento
Dado que o usuário acessa a tela "Lançamentos & Extrato"
Quando visualiza as abas, filtros, colunas e botões de ação
Então deve encontrar termos claros e compreensíveis:
  - Abas: "Contas a Pagar / Receber & Lançamentos" e "Movimentação Bancária Real (Por Conta)";
  - Ações em contas a pagar/receber: "Pagar" (ou "Receber") e "Desfazer pagamento (Estorno)" em vez de termos herméticos isolados como "Liquidar" ou "Estornar";
  - Datas: "Mês de referência (DRE)", "Vencimento" e "Data do pagamento / recebimento".
```

### Cenário 08 — Nomenclaturas Claras em Conferência de Saldo, Reservas, Cartões e Relatórios
```gherkin
Cenário: Telas de Contas, Reservas, Cartões e DRE apresentam opções traduzidas para linguagem cotidiana
Dado que o usuário abre as telas de "Contas & Bancos", "Reservas", "Cartões" ou "Relatórios & Resultado (DRE)"
Quando visualiza os controles e explicações
Então deve ler termos claros do dia a dia (ex.: "Dinheiro disponível na hora" no cadastro de conta; "Conferir saldo com o banco" na conciliação; "Guardar na reserva" / "Retirar da reserva"; "Cobrar em qual fatura?" e "Jogar saldo restante para o próximo mês" no cartão; "Incluir contas do mês (pagas + a pagar)" vs. "Somente o que já foi pago/recebido" no DRE)
```

### Cenário 09 — Coerência Entre Novos Termos, Guia `?`, Notificações e Exportações
```gherkin
Cenário: Textos de ajuda "?", notificações e cabeçalhos exportados acompanham integralmente as novas nomenclaturas
Dado que o usuário abre o balão de ajuda "?" ao lado de "Conta / Banco de saída" ou "Mês de referência (DRE)", ou exporta um extrato CSV
Quando lê a explicação no balão, recebe confirmação toast após pagar uma conta ou abre o CSV exportado
Então todos os textos devem refletir exatamente os mesmos termos claros atualizados na interface, sem contradições com termos antigos removidos
```

### Cenário 10 — Fluidez Contínua de Digitação Sem Interrupção ou Perda de Foco em Inputs
```gherkin
Cenário: Digitação rápida em campos de texto, valor monetário e busca ocorre sem perda de foco ou apagamento parcial
Dado que o usuário abriu qualquer formulário da aplicação (ex.: Lançamento Rápido, Compra no Cartão, Regra de Recorrência, Categorias, Busca no Extrato ou Valor Monetário)
Quando o usuário digita continuamente palavras ou valores com múltiplas teclas em sequência rápida
Então nenhum caractere deve ser descartado, o foco do cursor deve permanecer estável no campo até o usuário sair intencionalmente e nenhum carregamento em segundo plano pode reiniciar o valor digitado
```

---

## 7. Decisões Pendentes para o Product Owner (`pending_decisions`)

Para que possamos atualizar a interface e eventuais contratos de apoio com total alinhamento ao que você espera ao usar o sistema no dia a dia, submetemos **5 Decisões de Produto** para sua aprovação:

1. **PD-01 (TASK-010) — Solução Completa para Escolha e Edição da Conta Financeira no Lançamento (`RF-110`, `RF-111`, `RF-112`):**
   - *Contexto:* Identificamos 6 motivos pelos quais escolher/visualizar a conta falha ou confunde hoje (rótulo `"Conta movimentada"`/`"Conta prevista"` escondido em bloco secundário, ausência de botão de criar conta quando vazio, impossibilidade de editar conta em lançamento avulso existente e exibição de `"Não definida"`/`"—"` na tabela/detalhes mesmo após pagar uma conta que nasceu sem conta prevista).
   - *Opções:*
     - **(A — Recomendada):** Aplicar a correção completa: (1) Mover o seletor para destaque principal como **`"Conta / Banco de saída"`** (Despesa) e **`"Conta / Banco de entrada"`** (Receita) mostrando o saldo de cada banco; (2) Botão rápido **`"+ Cadastrar conta / banco"`** inline quando não houver conta cadastrada; (3) Pré-selecionar conta vinculada ao usar Reserva mantendo troca livre; (4) Permitir **editar lançamentos avulsos** em aberto (incluindo trocar/definir o banco) e mostrar sempre na lista/detalhes o **banco real em que foi pago/recebido**.
     - **(B):** Apenas renomear o campo no Lançamento Rápido e mantê-lo visível como obrigatório ao pagar/receber, sem edição de lançamento avulso nem criação inline de conta.

2. **PD-02 (TASK-010) — Termo Principal para Substituir `"Contextos Financeiros"` (`RF-113`):**
   - *Contexto:* O sistema separa finanças pessoais, familiares e empresariais em áreas isoladas hoje chamadas de *"Contextos Financeiros"*.
   - *Opções:*
     - **(A — Recomendada):** Renomear na interface para **`Perfis Financeiros`** (ex.: *Perfil Pessoal*, *Perfil Família*, *Perfil Empresa*), mantendo descrição explicativa simples onde necessário (*"Áreas separadas para vida pessoal, família ou empresas"*).
     - **(B):** Renomear para **`Empresas & Perfis`** (foco mais empresarial).
     - **(C):** Manter **`Contextos Financeiros`**, apenas adicionando subtítulo claro *"Pessoal, Família ou Empresa"*.

3. **PD-03 (TASK-010) — Grau de Simplificação das Nomenclaturas Financeiras em Todo o Sistema (`RF-113`):**
   - *Contexto:* Termos como *"Liquidação"*, *"Competência"*, *"Estornar"*, *"Razão Bancário"*, *"Natureza orçamentária"*, *"Obrigações"*, *"Aporte/Resgate"* e *"Simulador What-If"* geram dúvida em usuários não-contadores.
   - *Opções:*
     - **(A — Recomendada):** Substituir **todos os termos confusos mapeados na tabela da Seção 1.3** por português do dia a dia (ex.: `Pagar / Receber`, `Mês de referência (DRE)`, `Desfazer pagamento (Estorno)`, `Contas a Pagar/Receber & Lançamentos`, `Movimentação Bancária Real`, `Conferir saldo com o banco`, `Guardar / Retirar da reserva`, `Como estimar no próximo ano`, `Financiamentos & Parcelamentos`, `Simulador (E se...?)`), mantendo os termos contábeis clássicos entre parênteses apenas quando úteis para contadores/auditoria.
     - **(B):** Trocar apenas os rótulos mais críticos (`Conta movimentada`, `Liquidação`, `Contexto`) e manter `Competência`, `Razão Bancário`, `Estorno` e `Aporte` como estão.

4. **PD-04 (TASK-010) — Atalho `"+ Lançar nesta conta"` na Tela de Contas & Bancos e no Painel (`RF-112.3`):**
   - *Contexto:* Quando o usuário está olhando seus bancos na tela inicial ou em `Contas & Bancos`, muitas vezes deseja registrar um gasto ou entrada diretamente naquela conta.
   - *Opções:*
     - **(A — Recomendada):** Incluir ação rápida **"Lançar nesta conta"** em cada conta bancária listada, abrindo o Lançamento Rápido já com aquele banco selecionado (e editável).
     - **(B):** Manter o início de lançamentos apenas pelos botões globais `"Novo Lançamento"`.

5. **PD-05 (TASK-010) — Sincronização do Guia `?`, Notificações e Exportações com as Novas Nomenclaturas (`RF-114`):**
   - *Contexto:* Na `TASK-009` acabamos de incluir balões `?` em todos os campos usando alguns termos antigos (*Liquidação*, *Competência*, *Conta prevista*).
   - *Opções:*
     - **(A — Recomendada):** Atualizar em conjunto **todos os textos do guia `?` (`helpCatalog`), mensagens de erro/sucesso e cabeçalhos de exportação** para refletirem 100% as novas nomenclaturas escolhidas.
     - **(B):** Atualizar apenas os labels visíveis das telas agora e ajustar o guia `?` em outra etapa.

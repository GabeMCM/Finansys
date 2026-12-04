# TASK-009 — Especificação de Requisitos de Produto (Guia Contextual de Uso "?" nas Telas de Lançamento e Configurações)

- **ID da Demanda:** TASK-009
- **Natureza:** Usabilidade, Onboarding Contínuo e Guia Contextual de Produto
- **Produto:** SaaS de Gestão Financeira Multiempresa / Multicontexto
- **Status:** Aguardando Aprovação do Product Owner (PO)
- **Data:** 2026-12-04
- **Responsável:** Product Analyst
- **Documentos de Referência:**
  - Definição da Demanda: [TASK-009.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-009.md)
  - Diretrizes do Produto: [PROMPT.md](file:///home/capgestec/projetos/Controle_Financeiro/PROMPT.md) (§9 e Diretriz Final)
  - Requisitos Anteriores: [TASK-001-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-001-requirements.md) a [TASK-008-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-008-requirements.md)

---

## 1. Mapeamento de Contexto

### 1.1. Problema de Negócio Central
O Product Owner solicitou: **"Coloca um botão de '?' ao lado do label com as explicações de cada item em cada tela de lançamento e configurações, para servir como um manual/guia de uso"**.

Ao longo das Etapas 1 a 6 e evoluções recentes (`TASK-007` e `TASK-008`), o produto consolidou regras financeiras altamente precisas que o diferenciam de aplicativos genéricos: separação entre `Data de competência`, `Data de vencimento` e `Data da liquidação`; diferença entre `Previsto` e `Pendente`; distinção entre `Movimentação Operacional (Impacta DRE)` e `Ajuste Patrimonial Neutro` na conciliação; `Natureza orçamentária` para sugestões de fechamento anual; `Indexação % sobre receita`; `Utilização de reserva sem dupla contagem`; `Rolagem parcial de fatura com juros/multa/IOF`; `Classificação no DRE`; `Teto mensal de Centro de Custo`; `Horizonte do Saldo Comprometido`; e `Códigos pessoais de recuperação sem e-mail`.

Embora essas regras tornem o sistema extremamente confiável, usuários novos, familiares convidados, operadores ou empreendedores sem formação contábil frequentemente hesitam diante dos campos:
- Não sabem ao certo **o que cada termo significa na prática**;
- Ficam inseguros sobre **no que a escolha interfere** (se altera o DRE, se mexe no saldo bancário hoje, se dispara alerta de Reserva Descoberta ou se afeta o ano seguinte);
- Precisam interromper o trabalho para perguntar ao administrador ou adivinhar uma opção — correndo risco de classificar incorretamente uma movimentação ou configuração.

Ao mesmo tempo, usuários experientes que fazem dezenas de lançamentos por semana precisam de **agilidade absoluta, tela limpa e zero interrupção**. Portanto, a plataforma precisa de um **guia contextual sob demanda (`?`)** discreto ao lado dos rótulos dos campos, funcionando como um manual vivo diretamente no ponto de decisão.

### 1.2. Usuários-Alvo e Personas

| Persona | Papel no Contexto | Benefício do Guia Contextual (`?`) |
| :--- | :--- | :--- |
| **Proprietário / Empreendedor** | Configura organização, contextos, cartões, reservas e ciclos | Configura taxas de rolagem, horizonte do Saldo Comprometido, fuso, liquidez de contas e classificação no DRE com total segurança na primeira tentativa. |
| **Gestor Financeiro** | Opera lançamentos, conciliações, faturas e planejamento anual | Entende imediatamente os impactos de conciliação operacional vs. neutra, rolagem parcial, antecipação com desconto, mesclagem de categorias e despesas indexadas. |
| **Operador Financeiro** | Registra despesas, receitas e compras cotidianas | Sabe distinguir rapidamente `Competência` de `Vencimento`, `Conta prevista` de `Conta movimentada` e `Previsto` de `Pendente` sem depender de treinamento manual. |
| **Familiar Convidado / Usuário Pessoal** | Uso doméstico simples e acompanhamento | Compreende conceitos sem jargão contábil, em linguagem humana acolhedora, ganhando autonomia para usar o sistema sem planilhas paralelas. |

### 1.3. Objetivos da Entrega (TASK-009)
1. Disponibilizar um botão discreto de ajuda contextual **`?`** ao lado dos labels nas **telas de lançamento e operação** e nas **telas de configurações e governança**.
2. Produzir um **catálogo completo, unificado e 100% humano** de explicações práticas (respondendo sempre **"O que é"** e **"No que interfere"**), cobrindo todos os campos reais mapeados na aplicação.
3. Garantir comportamento interativo impecável em **desktop e dispositivos móveis** (abertura por clique/toque, fechamento por `Esc`/clique fora, apenas um balão aberto por vez, sem corte nas bordas).
4. Garantir **zero impacto negativo** na velocidade de quem já domina o sistema (zero envio acidental de formulário ao clicar no `?`, `Esc` não fecha o formulário pai enquanto houver dica aberta, e sem atravancar o fluxo rápido de digitação por teclado conforme `PD-02`).

---

## 2. Requisitos Funcionais (RF)

> **Convenção de Rastreabilidade:** Os requisitos `RF-104` a `RF-109` dão sequência direta à numeração do catálogo de produto (`TASK-001` a `TASK-008`).

### 2.1. Presença e Cobertura das Dicas Contextuais (`RF-104` e `RF-105`)

#### **RF-104 — Botão `?` nos Formulários de Lançamento e Operação Financeira**
O sistema deve exibir o botão discreto de ajuda contextual **`?`** imediatamente ao lado do rótulo (`label`) dos campos relevantes *(conforme escopo validado em `PD-01`)* em todos os fluxos de lançamento e operação diária:
1. **Lançamento Rápido e Edição de Lançamento** (Receita, Despesa, Transferência e Despesa Indexada `% sobre receita`);
2. **Ações sobre Obrigações** (Liquidação Total/Parcial, Estorno, Cancelamento);
3. **Contas Financeiras e Conciliação Bancária** (Cadastro/Edição de conta e Conferência de saldo);
4. **Cartões de Crédito — Operações** (Compra à Vista/Parcelada/Internacional, Pagamento/Rolagem de Fatura, Conferência Cambial, Antecipação de Parcelas e Estorno/Reembolso);
5. **Planejamento & Recorrências** (Regra de Recorrência, Edição em Escopo de Ocorrência, Cadastro/Renegociação de Compromisso Limitado e Abertura/Revisão de Ciclo Anual);
6. **Reservas Financeiras** (Cadastro/Edição de Reserva, Aporte Virtual/com Transferência e Resgate para Saldo Livre/Utilização em Despesa).

#### **RF-105 — Botão `?` nas Telas de Configurações e Governança**
O sistema deve exibir igualmente o botão discreto **`?`** ao lado dos rótulos relevantes em todas as telas e painéis de configuração:
1. **Contextos Financeiros** (Cadastro/Edição de contexto e finalidade);
2. **Categorias & Subcategorias** (Cadastro, Edição, Classificação DRE, Herança/Override, Reorganização Hierárquica e Mesclagem);
3. **Centros de Custo** (Cadastro, Código curto, Teto orçamentário mensal e Situação);
4. **Cadastro de Cartão de Crédito** (Limite, Fechamento, Vencimento, Conta padrão e Taxas de rolagem);
5. **Equipe e Permissões** (Convite por link, Cadastro direto com senha temporária, Redefinição assistida e Permissões por contexto);
6. **Perfil, Organização e Segurança** (Organização, Fuso horário, Horizonte do Saldo Comprometido, Atalhos de teclado e Códigos pessoais de recuperação);
7. **Moedas e Cotações** (Cadastro/Ajuste manual de taxa cambial entre pares).

---

### 2.2. Padrão de Conteúdo, Comportamento Interativo e Governança Editorial (`RF-106` a `RF-109`)

#### **RF-106 — Estrutura Didática e Linguagem 100% Humana (`RF-068`)**
- Cada texto de ajuda exibido pelo botão `?` deve seguir estrutura simples, direta e escaneável (máximo de 2 a 4 linhas curtas):
  1. **O que é:** definição objetiva em português cotidiano;
  2. **No que interfere:** explicação prática de qual módulo ou número é afetado (ex.: Saldo Bancário, Saldo Livre, DRE, Fluxo de Caixa, Reserva Descoberta ou Próximo Ciclo Anual), com exemplo curto quando esclarecer dúvida comum.
- **Proibição estrita:** Nenhum texto de ajuda pode citar nomes de tabelas, variáveis técnicas, enums crus ou termos contábeis herméticos sem tradução clara.

#### **RF-107 — Comportamento Interativo Seguro dos Balões de Ajuda**
- **Abertura e Fechamento:** Acionado por clique ou toque no botão `?` (funcionando de maneira idêntica no desktop e em telas touch); clicar novamente fecha o balão.
- **Exclusividade de Exibição:** Apenas um balão de ajuda permanece aberto por vez; ao clicar em outro `?`, o anterior fecha automaticamente para não poluir a tela.
- **Fechamento Contextual (`Esc` e Clique Fora):**
  - Clicar ou tocar em qualquer área externa ao balão fecha o guia aberto;
  - Pressionar a tecla **`Esc`** quando um balão `?` estiver aberto deve fechar **exclusivamente o balão de ajuda**, **jamais** fechando acidentalmente o drawer, modal ou formulário em preenchimento!
- **Isolamento de Formulário:** Clicar no botão `?` (ou dentro do balão explicativo) **jamais** pode disparar envio (`submit`) do formulário, nem alternar checkboxes/radios vizinhos por propagação acidental do rótulo (`label`).

#### **RF-108 — Consistência Terminológica Entre Todas as Telas**
- Conceitos compartilhados em múltiplos pontos do sistema (ex.: `Data de competência`, `Data de vencimento`, `Classificação no DRE`, `Conta prevista`, `Reserva vinculada`, `Justificativa excepcional em ciclo fechado`) devem utilizar definições consistentes e padronizadas a partir de um **catálogo único centralizado** de textos de ajuda (Seção 4 deste documento).

#### **RF-109 — Guia Rápido Consolidado Complementar (`PD-03`)**
- Caso aprovado em `PD-03`, além dos botões `?` individuais por campo, o sistema disponibiliza um acesso discreto (`"Guia de Uso"` no cabeçalho/menu do usuário) apresentando de forma resumida os pilares de funcionamento da plataforma (Competência vs. Caixa, os 4 Saldos, Cartão no DRE, Reservas sem Dupla Contagem e Fluxo Sem E-mail).

---

## 3. Requisitos Não Funcionais (RNF)

- **RNF-067 (Acessibilidade e Preservação da Agilidade de Teclado — `PD-02`):**
  - Todo botão `?` deve possuir rótulo acessível descritivo para tecnologias assistivas (ex.: *"Explicação sobre Data de competência"*);
  - A estratégia de navegação via tecla `Tab` deve obedecer ao definido em `PD-02` para **não desacelerar o preenchimento rápido** pelo teclado enquanto preserva leitura acessível do texto de ajuda;
  - Contraste adequado WCAG AA+ entre texto explicativo e fundo do balão nos modos claro e escuro.
- **RNF-068 (Posicionamento Inteligente e Responsividade Mobile/Desktop):**
  - Em telas estreitas de celular ou dentro de drawers laterais próximos à borda da janela, o balão explicativo deve ajustar automaticamente sua direção/largura (ou exibir-se como painel contido legível) de modo que **100% do texto permaneça visível na tela sem corte horizontal nem barra de rolagem quebrada**.
- **RNF-069 (Sobriedade Visual — *Precision Ledger Editorial*):**
  - O ícone `?` em repouso deve ser pequeno, circular/discreto e com peso visual suave, mantendo a hierarquia tipográfica limpa dos formulários e evitando poluição visual ou animações exageradas.
- **RNF-070 (Abertura Instantânea Offline/Local):**
  - O conteúdo do guia contextual é carregado localmente com a interface, abrindo instantaneamente (< 50 ms) sem depender de requisições de rede.
- **RNF-071 (Rastreabilidade e Manutenibilidade Editorial):**
  - Todos os textos do guia são mantidos em catálogo único estruturado, facilitando revisão linguística contínua e garantindo coerência 100% humana em todo o produto.

---

## 4. Catálogo Completo de Textos de Ajuda por Tela e Campo (Manual Oficial de Uso)

> Este catálogo constitui o conteúdo funcional oficial aprovado para os botões `?` em todas as telas de **Lançamento** e **Configurações**.

### 4.1. Parte A — Telas de Lançamento e Operação Financeira

#### A1. Lançamento Rápido e Edição de Lançamento (`QuickEntryDrawer`)

| Campo / Rótulo | Texto Explicativo (`O que é` + `No que interfere`) |
| :--- | :--- |
| **Tipo de lançamento** (`Despesa` / `Receita` / `Transferência`) | Define se o registro é um gasto (`Despesa`), uma entrada de dinheiro (`Receita`) ou uma movimentação entre contas suas (`Transferência`). *Interfere no DRE:* receitas e despesas entram no resultado; transferências são sempre neutras e não contam como gasto nem ganho. |
| **Contexto financeiro destino** *(Transferência)* | Permite enviar dinheiro para uma conta de outro contexto seu (ex.: da Empresa para Pessoal). *No que interfere:* exige descrição obrigatória para rastreabilidade e continua neutro na Visão Consolidada da organização. |
| **Modo de cálculo da despesa** (`Valor fixo` / `% sobre receita`) | Escolha `Valor fixo` para contas com valor em reais ou `% sobre receita` quando a despesa variar conforme um ganho (ex.: pensão alimentícia ou comissão). *No que interfere:* no modo percentual, o valor da despesa atualiza sozinho se a receita vinculada mudar antes do pagamento. |
| **Percentual (%)** *(Despesa indexada)* | Informe a porcentagem aplicada sobre a receita escolhida (ex.: 30% ou 12,50%). *No que interfere:* é usada para calcular automaticamente quanto você deve pagar ou projetar em cada mês. |
| **Tipo de vínculo da receita base** | Define de onde vem o valor base: de um único lançamento específico, de uma receita mensal recorrente (ex.: Salário) ou da soma de toda uma categoria de receitas no mês (ex.: Salário + 13º). |
| **Valor / Valor pago agora** | Valor monetário do lançamento na moeda da conta. *No que interfere:* se já estiver marcado como liquidado, este valor altera imediatamente o saldo real da conta no extrato bancário. |
| **Conversor interno de moedas** | Abre a calculadora cambial com a cotação oficial do dia para converter valores entre moedas sem precisar sair do lançamento. |
| **Já liquidado agora?** | Marque quando o dinheiro já entrou ou saiu efetivamente da sua conta hoje ou em data passada. *No que interfere:* se marcado, movimenta o saldo bancário real na hora; se desmarcado, fica apenas como conta a pagar/receber em aberto. |
| **Estágio** (`Pendente` / `Previsto`) | `Pendente` é uma conta confirmada que já compromete seu Saldo Livre de curto prazo; `Previsto` é apenas uma previsão futura no planejamento que ainda não trava o Saldo Livre de hoje. |
| **Conta prevista / Conta movimentada** | Conta financeira onde a entrada ou saída ocorreu (ou deverá ocorrer). *No que interfere:* enquanto não for liquidada, `Conta prevista` serve apenas de planejamento e **não** altera o saldo bancário real. |
| **Pagar utilizando uma reserva financeira** | Vincula o pagamento desta despesa ao dinheiro que você já havia separado em uma reserva (ex.: reserva de IPTU ou Viagem). *No que interfere:* baixa a reserva junto com a conta bancária para que o gasto entre no DRE uma única vez e não reduza seu Saldo Livre em dobro. |
| **Valor planejado original** *(quando divergente)* | Mantém registrado o quanto você havia previsto gastar antes do pagamento efetivo (ex.: previu R$ 200 e pagou R$ 240). *No que interfere:* preserva o comparativo fiel de *Planejado vs. Realizado* sem apagar o orçamento original. |
| **Data de competência** | Mês/data a que essa receita ou despesa pertence economicamente (ex.: energia consumida em outubro, mesmo paga em novembro). *No que interfere:* define em qual mês o valor aparece no **DRE Gerencial** e nos **Ciclos Anuais**. |
| **Data de vencimento / Data da liquidação** | Quando ainda está em aberto, é o dia limite para pagar/receber (marca como `Atrasado` se passar sem quitação); quando já pago, é o dia exato em que o dinheiro mexeu no banco. *No que interfere:* rege o **Fluxo de Caixa** e o **Saldo Comprometido**. |
| **Categoria / Subcategoria** | Agrupamento do gasto ou ganho (ex.: Moradia > Energia). *No que interfere:* organiza gráficos do Dashboard, orçamento anual e linhas do DRE. Você pode criar uma nova na hora clicando em `+ Nova`. |
| **Centro de custo (opcional)** | Classificação extra para separar projetos, departamentos ou pessoas dentro do mesmo contexto (ex.: Obra Centro, Comercial). *No que interfere:* permite filtrar relatórios e acompanhar o teto mensal por centro de custo. |
| **Informar taxa efetiva negociada** *(Transferência intermoeda)* | Marque quando o banco ou corretora usou uma taxa diferente da cotação oficial (incluindo spread/IOF). *No que interfere:* garante que os valores debitados na origem e creditados no destino batam exatamente com seus extratos reais. |
| **Comprovante** | Anexo opcional (PDF ou imagem até 10 MB) vinculado ao lançamento para conferência e auditoria futura. |
| **Justificativa da intervenção em ciclo fechado** | Motivo obrigatório ao alterar ou lançar movimentação pertencente a um ano cujo Ciclo Anual já foi encerrado. *No que interfere:* preserva a transparência na trilha de auditoria sem apagar o retrato original de fechamento. |

#### A2. Liquidação, Estorno e Cancelamento (`EntryActionModals`)

| Campo / Rótulo | Texto Explicativo (`O que é` + `No que interfere`) |
| :--- | :--- |
| **Modo de liquidação** (`Quitação final` / `Liquidação parcial`) | `Quitação final` encerra toda a obrigação mesmo que você tenha pago com desconto ou acréscimo; `Liquidação parcial` abate só o valor pago agora e mantém a diferença em aberto para quitar depois. |
| **Conta financeira** *(Liquidação)* | Conta bancária ou carteira de onde o dinheiro efetivamente saiu ou onde entrou nesta operação. *No que interfere:* gera o lançamento real no extrato e atualiza o saldo derivado na data da liquidação. |
| **Data da liquidação** | Data real em que o pagamento ou recebimento aconteceu no banco. *No que interfere:* determina o dia exato no extrato e no Fluxo de Caixa Realizado. |
| **Justificativa auditável** *(Estorno / Cancelamento)* | Explicação obrigatória do motivo do estorno ou cancelamento. *No que interfere:* como movimentações reais nunca são apagadas silenciosamente, cria um registro inverso rastreável na auditoria e no extrato. |

#### A3. Contas Bancárias e Conciliação (`AccountsPage` & `ReconciliationPage`)

| Campo / Rótulo | Texto Explicativo (`O que é` + `No que interfere`) |
| :--- | :--- |
| **Tipo de conta** | Classifica onde o dinheiro está guardado (Conta corrente, Poupança, Carteira digital, Dinheiro físico ou Investimentos). *No que interfere:* ajuda a organizar saldos e sugerir o comportamento de liquidez. |
| **Saldo inicial e Data do saldo inicial** | Quanto existia na conta no dia em que você começou a controlá-la no sistema. *No que interfere:* todo o saldo atual da conta é calculado somando as movimentações confirmadas a partir deste marco. |
| **Conta de liquidez imediata** | Indica se o dinheiro dessa conta pode ser usado a qualquer momento (como conta corrente ou poupança) ou se tem carência/bloqueio (como certas aplicações). *No que interfere:* compõe a verificação consolidada de cobertura das suas reservas (*Reserva Descoberta*). |
| **Data de referência da conferência** *(Conciliação)* | Dia do extrato bancário real que você está conferindo. *No que interfere:* o sistema compara o saldo calculado exatamente até esta data com o valor que você informar do banco. |
| **Modo de impacto do ajuste** (`Operacional` / `Patrimonial Neutro`) | `Movimentação Operacional` lança a diferença no DRE do mês (use para tarifas bancárias, IOF ou rendimentos esquecidos); `Ajuste Patrimonial Neutro` acerta apenas o saldo bancário sem distorcer receitas ou despesas no DRE (use para acertos antigos). |
| **Justificativa para auditoria** *(Conciliação)* | Registro obrigatório explicando o motivo da diferença encontrada entre o sistema e o banco (ex.: *"Tarifa de manutenção não lançada"*). |

#### A4. Cartões de Crédito: Compra, Fatura, Rolagem, Antecipação e Estorno

| Tela | Campo / Rótulo | Texto Explicativo (`O que é` + `No que interfere`) |
| :--- | :--- | :--- |
| **Compra no Cartão** | **Data da compra** | Dia em que a compra foi passada no cartão. *No que interfere:* o sistema compara com o dia de fechamento do cartão para sugerir automaticamente em qual fatura a compra entra. |
| **Compra no Cartão** | **Moeda original & Taxa aplicada** | Para compras internacionais, informe o valor na moeda estrangeira. *No que interfere:* converte pela cotação oficial do dia como estimativa inicial; depois você pode ajustar pelo valor exato em reais fechado pelo banco. |
| **Compra no Cartão** | **Parcelamento (1 a 120x)** | Quantidade de parcelas da compra. *No que interfere:* divide sem dízimas (eventual centavo de diferença vai na 1ª parcela), reduz o limite disponível pelo total e projeta as parcelas futuras mesmo através de viradas de ano. |
| **Compra no Cartão** | **Fatura alvo** | Fatura mensal sugerida pelo fechamento do cartão (editável livremente). *No que interfere:* define o mês de vencimento da fatura — e é **neste mês do vencimento** que a compra impacta o seu DRE Gerencial. |
| **Pagar Fatura** | **Conta bancária debitada** | Conta de onde sairá o pagamento do boleto/fatura. *No que interfere:* reduz seu saldo bancário e recompõe o limite do cartão, **sem** lançar uma segunda despesa no DRE. |
| **Pagar Fatura** | **Quitar utilizando uma Reserva** | Permite usar saldo separado em uma reserva para abater esta fatura. *No que interfere:* baixa a reserva e o banco juntos sem penalizar duplamente o Saldo Livre nem duplicar despesa no DRE. |
| **Pagar Fatura** | **Deixar Parcialmente Paga vs. Rolar Saldo** | `Parcialmente Paga` mantém o restante para quitar ainda neste ciclo; `Rolar saldo` transfere o saldo não pago para a fatura do mês seguinte (sem duplicar a despesa original no DRE) e sugere os encargos financeiros editáveis. |
| **Pagar Fatura** | **Encargos da rolagem** (`Juros`, `Multa`, `IOF`) | Sugestão calculada com as taxas configuradas no cartão sobre o saldo rolado — você pode editar livremente para bater ao centavo com o banco. *No que interfere:* apenas estes novos encargos entram como despesa financeira no DRE da próxima fatura. |
| **Conferência Cambial** | **Valor final cobrado na fatura** | Valor exato em reais (com dólar do fechamento, spread e IOF) cobrado pelo seu banco para compras internacionais. *No que interfere:* gera um ajuste cambial transparente na fatura mantendo preservado o valor original em moeda estrangeira. |
| **Antecipar Parcelas** | **Fatura alvo & Desconto por antecipação** | Move parcelas futuras selecionadas para uma fatura aberta próxima aplicando eventual desconto negociado. *No que interfere:* reduz o valor a pagar, libera imediatamente o valor economizado no limite e ajusta o DRE líquido para o vencimento da fatura alvo. |
| **Estorno / Reembolso** | **Estorno integral vs. parcial** | Cancela ou reduz o valor de uma compra lançada no cartão. *No que interfere:* remove parcelas futuras ainda abertas ou gera crédito redutor na fatura atual aberta se a compra já tiver fechado. |
| **Estorno / Reembolso** | **Categoria redutora no DRE** *(Crédito avulso)* | Categoria de despesa onde esse reembolso ou cashback será abatido no DRE do mês de vencimento da fatura. |

#### A5. Planejamento: Recorrências, Escopos, Compromissos e Ciclos Anuais

| Tela | Campo / Rótulo | Texto Explicativo (`O que é` + `No que interfere`) |
| :--- | :--- | :--- |
| **Recorrência** | **Tipo da recorrência** | Define se a regra gera receitas, despesas ou aportes programados em reservas. |
| **Recorrência** | **Natureza orçamentária** | Orienta como o sistema sugere o orçamento do ano seguinte no fechamento anual: `Variável Contínua` (usa média realizada, ex.: energia), `Fixa Contratual` (usa o último valor vigente, ex.: salário/aluguel), `Anual/Periódica` (preserva o mês exato sem diluir por mês, ex.: IPTU) e `Sazonal` (projeta apenas nos meses em que ocorreu, ex.: 13º). |
| **Recorrência** | **Frequência & Opção Quinzenal** | Define o ritmo de repetição. Na quinzenal, escolha entre `A cada 14 dias` (26 vezes no ano) ou `2x por mês em dias fixos` (24 vezes no ano, ex.: dias 15 e 30). |
| **Recorrência** | **Conta prevista (opcional)** | Conta financeira padrão sugerida nas ocorrências geradas. *No que interfere:* ajuda na organização sem debitar o banco antes da liquidação real. |
| **Recorrência** | **Dia nominal & Meses curtos (29/30/31)** | Dia de referência do vencimento. Em meses como fevereiro ou abril, ajusta para o `Último dia corrido` ou `Último dia útil` e volta sempre ao dia original no mês seguinte (sem perder o dia 31). |
| **Recorrência** | **Se cair em sábado ou domingo** | Define se vencimentos em fim de semana mantêm a data original, antecipam para sexta-feira ou postergam para segunda-feira. |
| **Recorrência** | **Data inicial / Data final (opcional)** | Define quando a série começa e, se houver prazo conhecido, quando para de gerar novas ocorrências futuras. |
| **Edição em Escopo** | **Apenas esta / Esta e próximas / Toda a regra** | `Apenas esta` muda só o mês clicado; `Esta e próximas` atualiza daqui para frente; `Toda a regra` atualiza todas as ocorrências em aberto. *Proteção:* lançamentos já pagos/realizados **nunca** são alterados. |
| **Edição em Escopo** | **Sobrescrever ajustes manuais futuros** | Quando marcado, substitui também meses futuros que você já havia editado pontualmente antes; desmarcado por padrão para proteger suas exceções manuais. |
| **Compromisso** | **Modalidade & Direção** | Classifica parcelamentos fora do cartão (`Financiamento`, `Empréstimo`, `Consórcio`, `Contrato`, `Seguro`) como `A pagar` ou `A receber`. *No que interfere:* compromissos atravessam viradas de ano preservando todas as parcelas restantes sem recriação por média. |
| **Ciclo Anual** | **Ano civil & Situação inicial** | Cria o painel orçamentário de janeiro a dezembro para o ano escolhido no fuso da organização (`Ativo` para acompanhar o ano em curso; `Em Planejamento` para anos futuros). |

#### A6. Reservas Financeiras (`ReserveDrawer`, Aporte e Resgate)

| Tela | Campo / Rótulo | Texto Explicativo (`O que é` + `No que interfere`) |
| :--- | :--- | :--- |
| **Reserva** | **Tipo / Conta bancária vinculada** | `Global no contexto` usa a liquidez geral de suas contas líquidas; `Vinculada a uma conta` associa a reserva a uma conta específica (como Poupança ou CDB) na mesma moeda. *No que interfere:* se o saldo da conta vinculada cair abaixo da reserva, dispara alerta de *Reserva Descoberta*. |
| **Reserva** | **Meta financeira & Data-alvo (opcionais)** | Quanto você deseja acumular e até quando. *No que interfere:* calcula automaticamente o aporte mensal sugerido até o prazo sem travar seu caixa. |
| **Reserva** | **Referência mensal / Cronograma de aportes** | Planejamento periódico de quanto pretende poupar por mês para este objetivo. *No que interfere:* aparece nas projeções de longo prazo como destinação planejada, **não** conta como despesa no DRE e **não** soma no Saldo Comprometido. |
| **Aporte** | **Modalidade** (`Virtual` / `Com transferência`) | `Aporte virtual` apenas separa um dinheiro que já está no banco (reduz o Saldo Livre e aumenta o Reservado sem gerar lançamento bancário); `Com transferência` move primeiro o dinheiro entre duas contas suas e já aloca na reserva — ambas **nunca** geram despesa no DRE. |
| **Resgate** | **Finalidade** (`Devolver ao Saldo Livre` / `Utilizar em despesa`) | `Devolver ao Saldo Livre` libera o dinheiro reservado de volta para uso livre sem gerar receita no DRE; `Utilizar em despesa` quita uma conta real usando a reserva (contabilizando a despesa no DRE uma única vez sem reduzir o Saldo Livre duas vezes). |
| **Resgate** | **Pagamento misto** | Aparece quando a despesa escolhida custa mais que o saldo da reserva: usa toda a reserva disponível e completa o restante automaticamente com seu Saldo Livre bancário. |

---

### 4.2. Parte B — Telas de Configurações e Governança

#### B1. Contextos Financeiros (`ContextsCategoriesPage`)

| Campo / Rótulo | Texto Explicativo (`O que é` + `No que interfere`) |
| :--- | :--- |
| **Nome e Finalidade do contexto** (`Pessoal`, `Familiar`, `Empresarial`, `Autônomo`) | Contextos separam completamente contas, categorias, cartões e patrimônio dentro da mesma organização (para não misturar finanças da empresa com as pessoais). |
| **Moeda padrão do contexto** | Moeda principal usada para exibir saldos, metas, orçamentos e relatórios deste contexto (conversões com outras moedas usam a cotação oficial registrada). |

#### B2. Categorias & Subcategorias (`CategoriesPage`, `CategoryFormDrawer` e Modais)

| Campo / Rótulo | Texto Explicativo (`O que é` + `No que interfere`) |
| :--- | :--- |
| **Categoria principal / Hierarquia de 2 níveis** | Agrupamento superior (`Categoria`) que pode conter detalhamentos filhos (`Subcategorias`, ex.: `Alimentação > Supermercado`). Limite máximo de 2 níveis para manter lançamentos ágeis. |
| **Classificação no DRE** | Define em qual bloco do Demonstrativo de Resultado a categoria entra (`Receita Bruta`, `Deduções`, `Despesa Operacional Fixa`, `Despesa Operacional Variável` ou `Despesa Financeira`). *Dica:* já vem sugerida automaticamente, ajuste apenas se desejar separar custos fixos, variáveis ou impostos sobre venda. |
| **Herdar da categoria principal vs. Ajuste individual** *(Subcategoria)* | Por padrão, a subcategoria segue a mesma linha do DRE da sua categoria pai; escolha `Ajuste individual` apenas se quiser destacar uma subcategoria em outra linha do DRE (ex.: despesa fixa dentro de categoria variável). |
| **Atualizar subcategorias filhas** *(Edição de Categoria Pai)* | Ao mudar a classificação DRE da categoria pai, propaga a mudança para as subcategorias que ainda seguiam o padrão anterior (preservando as que tiverem ajuste individual). |
| **Cor identificadora e Ordem de exibição** | Cor discreta e número opcional de ordenação para facilitar a leitura visual rápida em extratos, gráficos e listas (menor número aparece primeiro; sem número segue ordem alfabética). |
| **Reorganização (`Mover para outro pai` / `Promover` / `Rebaixar`)** | Reorganiza a árvore de 2 níveis com segurança. *No que interfere:* atualiza automaticamente todos os lançamentos, cartões, recorrências e orçamentos vinculados sem perder histórico. |
| **Política de ciclos fechados e Ação após migrar** *(Mesclagem)* | Na mesclagem, `Preservar ciclos fechados` mantém intactos anos já encerrados; `Migrar histórico integral` altera inclusive anos fechados (exige permissão elevada e justificativa). Depois de transferir tudo para o destino, escolha entre `Arquivar` ou `Excluir` a antiga. |

#### B3. Centros de Custo (`CostCentersPage` & `CostCenterDrawer`)

| Campo / Rótulo | Texto Explicativo (`O que é` + `No que interfere`) |
| :--- | :--- |
| **Código curto (opcional)** | Sigla prática de até 40 caracteres (ex.: `ADM`, `COM`, `OBRA-01`) exibida ao lado do nome em filtros e relatórios gerenciais. |
| **Teto orçamentário mensal (opcional)** | Limite de referência mensal para despesas neste centro de custo. *No que interfere:* o Dashboard emite alerta preventivo âmbar ao atingir **85%** do teto e alerta vermelho ao ultrapassar **100%**, sem jamais bloquear seus lançamentos. |
| **Centro de custo ativo para novos lançamentos** | Desmarque para arquivar um projeto ou departamento encerrado: ele deixa de aparecer nos formulários novos, preservando 100% dos relatórios passados. |

#### B4. Cadastro e Taxas de Cartão de Crédito (`CardDrawer`)

| Campo / Rótulo | Texto Explicativo (`O que é` + `No que interfere`) |
| :--- | :--- |
| **Moeda principal do cartão** | Moeda na qual a fatura do cartão é fechada e paga (ex.: `BRL`). Compras em outras moedas são convertidas para ela. |
| **Limite total de crédito** | Limite total concedido pelo banco. *No que interfere:* o sistema desconta automaticamente faturas abertas e parcelas futuras para mostrar o limite disponível em tempo real (apenas alerta se ultrapassar, sem bloquear compras reais). |
| **Dia de fechamento (1–31)** | Dia do mês em que a fatura fecha para novas compras. *No que interfere:* compras registradas a partir deste dia já caem automaticamente na fatura do mês seguinte (ajustável manualmente se necessário). |
| **Dia de vencimento (1–31)** | Dia de pagamento do boleto da fatura. *No que interfere:* define tanto o dia da saída no **Fluxo de Caixa Projetado** quanto o **mês exato em que as compras entram no DRE**. |
| **Conta padrão para pagamento** | Conta bancária pré-selecionada como sugestão rápida sempre que você for quitar uma fatura deste cartão. |
| **Juros rotativo mensal / Multa / IOF adicional / IOF diário (%)** | Taxas contratuais opcionais do seu cartão. *No que interfere:* quando você fizer um pagamento parcial com rolagem de fatura, o sistema usa estas taxas para pré-calcular os encargos sugeridos na fatura seguinte — e você sempre pode editar o valor final na hora. |

#### B5. Equipe e Permissões (`TeamPermissionsPage` — Modelo 100% Sem E-mail)

| Campo / Rótulo | Texto Explicativo (`O que é` + `No que interfere`) |
| :--- | :--- |
| **Modalidade de integração** (`Link de convite` / `Acesso direto com senha temporária`) | `Link de convite` gera um link copiável válido por 72h onde a pessoa cria sua própria senha; `Acesso direto` cria o usuário na hora com senha temporária (24h) e troca obrigatória no 1º login. Nenhum e-mail automático é enviado pelo sistema. |
| **Identificador de login (e-mail)** | Usado exclusivamente como nome único de usuário para entrar na conta (o sistema nunca envia mensagens para este endereço). |
| **Papel / Perfil e Permissões por contexto** | Define exatamente quais contextos financeiros (`Empresa`, `Família`, `Pessoal`) a pessoa pode acessar e quais ações pode executar em cada um (ex.: Operador lança contas, mas não fecha ciclos nem vê contextos não autorizados). |
| **Link único de convite / Redefinição assistida** | Exibido **uma única vez** por segurança para você copiar em 1 clique e enviar pelo WhatsApp ou outro canal seguro. Nunca fica salvo em texto aberto após fechar a janela. |

#### B6. Perfil, Organização e Segurança (`ProfileSettingsPage`)

| Campo / Rótulo | Texto Explicativo (`O que é` + `No que interfere`) |
| :--- | :--- |
| **Fuso horário padrão da organização** | Fuso oficial usado para virar dias, calcular vencimentos, fechar ciclos anuais e sincronizar cotações cambiais no calendário certo sem adiantamento por horário UTC. |
| **Horizonte do Saldo Comprometido** (`Fim do mês corrente` / `Próximos 30 dias`) | Define até que data futura as contas a pagar `Pendentes` entram no **Saldo Comprometido** (abatendo o **Saldo Livre** de hoje) e quando ocorrências `Previstas` de recorrências viram `Pendentes`. |
| **Habilitar atalho rápido de tecla única (`N`)** | Permite abrir o Lançamento Rápido apertando apenas a tecla `N` fora de campos de texto. Desative se utilizar leitor de tela ou preferir evitar atalhos de tecla única. |
| **Códigos pessoais de recuperação (6 códigos de uso único)** | Chaves de emergência para recuperar sua senha na tela de login sem depender de e-mail nem de administrador. Cada código só funciona uma vez; guarde em local seguro ou gere novos códigos caso perca. |

#### B7. Moedas e Cotações (`CurrenciesPage`)

| Campo / Rótulo | Texto Explicativo (`O que é` + `No que interfere`) |
| :--- | :--- |
| **Moeda base, Moeda destino e Data civil** | Define o par de moedas e o dia exato de validade da taxa cambial (`1 Moeda Base = X Moeda Destino`). |
| **Taxa personalizada da organização** | Quando cadastrada manualmente, tem prioridade sobre a cotação automática oficial (`PTAX/BCB` e `Frankfurter`) para aquela data na sua organização, garantindo exatidão com taxas negociadas ou fechamentos históricos (nunca aplicamos conversão 1:1 falsa). |

---

## 5. Matriz de Rastreabilidade (Objetivos ➔ Requisitos ➔ Critérios Gherkin)

| Objetivo / Diretriz do PO | Requisitos Relacionados | Critérios Gherkin |
| :--- | :--- | :--- |
| Botão `?` presente ao lado dos labels em telas de lançamento e configurações | `RF-104`, `RF-105` | Cenário 01, Cenário 02 |
| Manual de uso em linguagem 100% humana ("O que é" + "No que interfere") | `RF-106`, `RF-108`, `RNF-071` | Cenário 01, Cenário 02, Cenário 07 |
| Interação isolada: sem disparo de submit, fechamento com `Esc` / clique fora, 1 aberto por vez | `RF-107` | Cenário 03, Cenário 04 |
| Não atrapalhar digitação rápida por teclado (`Tab`) e acessibilidade para leitores de tela | `RNF-067` (`PD-02`) | Cenário 05 |
| Posicionamento limpo sem corte em celulares e drawers estreitos | `RNF-068` | Cenário 06 |
| Zero poluição visual e resposta instantânea local | `RNF-069`, `RNF-070`, `RF-109` | Cenário 08 |

---

## 6. Premissas, Restrições e Fora de Escopo

### 6.1. Premissas
- Todos os formulários de lançamento, modais financeiros e telas de configurações listados na Seção 4 já estão implementados e operacionais no frontend.
- Os textos explicativos refletem fielmente as regras de negócio já aprovadas pelas Etapas 1 a 6, `TASK-006`, `TASK-007` e `TASK-008`.

### 6.2. Restrições de Negócio
- **Zero Quebra de Fluxo:** Nenhum botão `?` pode bloquear o preenchimento, impedir envio de formulário ou fechar janelas pai ao pressionar `Esc`.
- **Linguagem 100% Humana:** Explicações nunca exibem termos de código, nomes de campos técnicos, enums em inglês ou códigos de erro crus.

### 6.3. Explicitamente Fora de Escopo nesta Tarefa
- Tours guiados interativos com bloqueio de tela passo a passo (onboarding tipo *coachmarks* que escurecem toda a aplicação).
- Vídeos tutoriais incorporados, base de conhecimento externa ou chatbot/assistente com IA.
- Edição dos textos de ajuda pelo próprio usuário final dentro da aplicação.

---

## 7. Critérios de Aceitação (Gherkin)

### Cenário 01 — Exibição Discreta do `?` e Explicação Prática em Telas de Lançamento
```gherkin
Cenário: Usuário tira dúvida sobre campo financeiro no Lançamento Rápido usando o botão de ajuda "?"
Dado que o usuário abriu o formulário "Lançamento Rápido" (ou "Compra no Cartão", "Regra de Recorrência", "Compromisso" ou "Resgate de Reserva")
Quando o usuário visualiza os rótulos dos campos conceituais como "Data de competência", "Conta prevista" e "Modo de cálculo da despesa"
Então cada um desses rótulos deve exibir discretamente ao lado o botão de ajuda "?"
Quando o usuário clica ou toca no "?" ao lado de "Data de competência"
Então deve abrir imediatamente um balão explicativo em português humano explicando o que é a competência e que ela define em qual mês o valor entra no DRE Gerencial e nos Ciclos Anuais
```

### Cenário 02 — Cobertura Completa nas Telas de Configurações e Governança
```gherkin
Cenário: Usuário consulta explicações nos campos das telas de Configurações
Dado que o Proprietário acessa telas de configuração como "Cartões" (Cadastro/Taxas), "Categorias & Subcategorias", "Centros de Custo", "Perfil e Segurança" ou "Moedas e Cotações"
Quando o Proprietário clica no botão "?" ao lado de campos como "Juros rotativo mensal (%)", "Classificação no DRE", "Teto orçamentário mensal", "Horizonte do Saldo Comprometido" ou "Códigos pessoais de recuperação"
Então o sistema deve exibir explicações claras e fiéis às regras reais do produto (ex.: informando que taxas do cartão são apenas sugestão editável na rolagem e que o teto mensal dispara alerta preventivo em 85% e crítico acima de 100% sem bloquear lançamentos)
```

### Cenário 03 — Isolamento Total de Submit e Preservação de Preenchimento no Formulário
```gherkin
Cenário: Clicar no botão "?" nunca envia o formulário nem altera campos vizinhos
Dado que o usuário está preenchendo um formulário de lançamento ou configuração com campos obrigatórios ainda vazios ou já preenchidos
Quando o usuário clica no botão "?" ao lado de um label (incluindo labels próximos a checkboxes ou seletores)
Então o formulário não deve ser submetido nem disparar erros de validação prematura
E nenhum checkbox ou radio vizinho deve ser marcado ou desmarcado acidentalmente
E todos os dados previamente digitados no formulário devem permanecer intactos
```

### Cenário 04 — Fechamento Contextual com `Esc`, Clique Fora e Apenas Um Balão Aberto
```gherkin
Cenário: Tecla Esc fecha apenas o balão de ajuda sem fechar o drawer pai e mantém apenas um balão ativo
Dado que o usuário está com o drawer "Regra de Recorrência" aberto e abriu o balão de ajuda "?" de "Natureza orçamentária"
Quando o usuário clica no botão "?" de outro campo ("Política para meses curtos")
Então o balão de "Natureza orçamentária" deve fechar automaticamente enquanto o novo balão abre
Quando o usuário pressiona a tecla "Esc" com o balão de ajuda aberto
Então somente o balão de ajuda "?" deve ser fechado, mantendo o drawer "Regra de Recorrência" aberto com o preenchimento preservado
E clicar fora do balão aberto também deve fechar o balão de ajuda mantendo o formulário ativo
```

### Cenário 05 — Agilidade de Teclado (`Tab`) e Acessibilidade para Leitores de Tela (`PD-02`)
```gherkin
Cenário: Botões "?" oferecem leitura acessível sem travar a navegação rápida entre campos via Tab
Dado que um usuário experiente navega rapidamente entre "Descrição", "Valor" e "Categoria" utilizando a tecla Tab
Quando o usuário pressiona Tab repetidamente para avançar pelos campos do formulário
Então a navegação rápida de preenchimento deve fluir sem interrupções excessivas conforme política aprovada em PD-02
E todo campo acompanhado de "?" deve possuir rótulo acessível e vinculação semântica para que leitores de tela anunciem corretamente tanto o botão quanto o conteúdo explicativo
```

### Cenário 06 — Responsividade em Telas Móveis e Drawers Estreitos
```gherkin
Cenário: Balão explicativo se adapta em celulares e drawers estreitos sem cortar texto nas bordas
Dado que o usuário acessa a aplicação em um dispositivo móvel (largura 375px) ou dentro de um drawer lateral estreito
Quando o usuário toca no botão "?" próximo à margem direita ou esquerda da tela
Então o balão explicativo deve ajustar sua posição e largura automaticamente dentro da área visível
E 100% do texto explicativo deve permanecer legível sem transbordar ou exigir rolagem horizontal da página
```

### Cenário 07 — Linguagem 100% Humana e Consistência de Glossário
```gherkin
Cenário: Todos os textos do guia contextual usam linguagem simples sem termos técnicos ou inconsistências
Dado o catálogo completo de mensagens exibidas pelos botões "?" nas telas de lançamento e configurações
Quando qualquer usuário inspeciona os textos exibidos nos balões de ajuda
Então nenhuma explicação deve conter códigos técnicos internos, nomes de tabelas, variáveis ou enums em inglês
E termos compartilhados (como "Data de competência", "Conta prevista" e "Reserva vinculada") devem manter explicações consistentes entre todas as telas onde aparecem
```

### Cenário 08 — Abertura Instantânea e Discrição Visual
```gherkin
Cenário: Botão "?" permanece visualmente discreto em repouso e abre instantaneamente sob demanda
Dado que o usuário abre qualquer tela de lançamento ou configurações sem precisar de ajuda
Quando visualiza o formulário em uso normal
Então todos os textos explicativos devem permanecer ocultos até que o usuário os acione, com ícones "?" discretos alinhados aos labels
E ao clicar em qualquer "?" mesmo sem conexão temporária adicional, a explicação deve abrir instantaneamente a partir do catálogo local
```

---

## 8. Decisões Pendentes para o Product Owner (`pending_decisions`)

Para que o Frontend Engineer possa desenhar o componente e aplicar os botões `?` de forma fiel às preferências de usabilidade do Product Owner, submetemos **3 Decisões de Produto** curtas e objetivas:

1. **PD-01 (TASK-009) — Abrangência dos Botões `?` nos Campos dos Formulários (`RF-104`, `RF-105`):**
   - *Contexto:* Os formulários possuem tanto campos com regras de negócio/impacto financeiro (`Data de competência`, `Estágio`, `Conta prevista`, `Classificação DRE`, `Teto mensal`, `Taxas de rolagem`, `Horizonte`) quanto campos puramente triviais (`Observações`, `Descrição`, `Nome`).
   - *Opções:*
     - **(A — Recomendada):** Colocar o botão `?` em **todos os campos com regra de negócio, impacto financeiro, efeito em relatórios ou dúvida comum** (todo o catálogo mapeado na Seção 4 — mais de 70 pontos cobrindo 100% das telas de lançamento e configurações), deixando campos triviais autoevidentes (`Observações`, `Confirmar senha`) limpos sem ruído redundante.
     - **(B):** Colocar o botão `?` ao lado de **100% de todos os labels do sistema sem exceção**, inclusive campos simples como `"Observações"` e `"Descrição"`.

2. **PD-02 (TASK-009) — Navegação por Teclado (`Tab`) vs. Agilidade para Usuários Experientes (`RNF-067`):**
   - *Contexto:* Um formulário com 8 campos teria 16 paradas de `Tab` se cada `?` parar o cursor durante o preenchimento rápido pelo teclado.
   - *Opções:*
     - **(A — Recomendada):** O botão `?` é acionado por clique/toque e vinculado semanticamente ao campo via atributos de acessibilidade (`aria-describedby`), permitindo que leitores de tela anunciem a dica automaticamente ao entrar no campo **sem adicionar paradas extras no `Tab` rápido** entre inputs — mantendo a velocidade máxima de digitação para quem já domina o sistema.
     - **(B):** Manter cada botão `?` dentro da ordem sequencial padrão do `Tab` (exigindo 1 `Tab` extra a cada campo para passar pelo ícone `?` antes de chegar ao próximo campo).

3. **PD-03 (TASK-009) — Acesso Complementar a um "Guia Rápido de Uso" Consolidado (`RF-109`):**
   - *Contexto:* Além dos `?` individuais ao lado de cada campo, usuários recém-chegados podem querer ler em um único lugar os 5 pilares do sistema (Caixa vs. DRE, os 4 Saldos, Cartões, Reservas e Acesso sem E-mail).
   - *Opções:*
     - **(A — Recomendada):** Entregar todos os botões `?` nas telas de lançamento e configurações **e** incluir um link discreto `"Guia de Uso"` no menu do usuário abrindo um painel resumo limpo utilizando os mesmos textos claros do catálogo único.
     - **(B):** Implementar exclusivamente os botões `?` ao lado dos labels nos formulários e telas de configurações, sem painel centralizado de guia geral.

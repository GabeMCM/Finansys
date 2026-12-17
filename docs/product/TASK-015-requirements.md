# TASK-015 — Especificação de Requisitos de Produto (Materialização Confiável de Recorrências, Contas Atrasadas no Painel do Perfil e Subcategorias Não Únicas)

- **ID da Demanda:** TASK-015
- **Natureza:** Correção de Falhas Críticas em Produção (BUG-01, BUG-02) e Evolução de Governança de Categorias (FEAT-01)
- **Produto:** SaaS de Gestão Financeira Multiempresa / Multicontexto
- **Status:** Aguardando Aprovação do Product Owner (PO)
- **Data:** 2026-12-17
- **Responsável:** Product Analyst
- **Documentos de Referência:**
  - Definição da Demanda: [TASK-015.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-015.md)
  - Diretrizes do Produto: [PROMPT.md](file:///home/capgestec/projetos/Controle_Financeiro/PROMPT.md)
  - Requisitos Anteriores: [TASK-014-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-014-requirements.md), [TASK-011-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-011-requirements.md)

---

## 1. Mapeamento de Contexto e Diagnóstico das Dores Atuais

### 1.1. Demanda do Product Owner e Evidências Reais
Esta especificação endereça **3 frentes prioritárias** identificadas a partir de uso real em produção e solicitação direta do Product Owner (PO):

1. **BUG-01 — Regra Recorrente Criada/Editada Sem Geração de Lançamentos no Ciclo Ativo:**
   - **Caso real confirmado em produção:** A usuária **`aline`**, no perfil financeiro **`Pais`**, cadastrou a regra recorrente ativa **`Despesas Pessoais · Mesada`** (despesa mensal, todo dia 1, início em `01/12/2026`, valor padrão `R$ 500,00`, criada em `16/12/2026`). Posteriormente, o ciclo anual **`2026`** foi criado como **Ano Ativo** (em `17/12/2026`), o ciclo **`2027`** como **Em Planejamento**, e a regra passou por **4 edições** em `17/12/2026`.
   - **Dor observada:** A regra possui **0 lançamentos gerados** na lista de lançamentos e no Painel do Perfil, fazendo a despesa de `Mesada` de `12/2026` desaparecer da rotina operacional de pagamentos mesmo após múltiplas edições.

2. **BUG-02 — Despesas Atrasadas (e Previsões Vencidas) Ocultas no `Painel do Perfil`:**
   - **Dor observada:** Contas a pagar ou a receber cujo vencimento já passou e que continuam em aberto somem da área de pendências do **Painel do Perfil** em três situações concretas:
     1. Quando o vencimento ocorreu em **meses anteriores** ao mês atualmente exibido no painel (ao virar o mês, as contas atrasadas do mês anterior deixam de aparecer);
     2. Quando o lançamento ainda está marcado como **Previsto** (por exemplo, previsão futura ou ocorrência recorrente/parcela cujo dia venceu sem atualização de estágio para pendente), ficando invisível como **Atrasado** tanto no Painel do Perfil quanto nos filtros de atraso e alertas;
     3. Quando há mais de 8 lançamentos abertos no painel, itens excedentes — inclusive atrasados — podem ficar ocultos sem indicação visual.

3. **FEAT-01 — Subcategorias Não Únicas / Lançamento Complementar no Mesmo Mês:**
   - **Contexto atual (`TASK-014`):** A plataforma bloqueia a existência de mais de 1 lançamento ativo por subcategoria dentro do mesmo mês e perfil financeiro (tanto em Despesas quanto em Receitas), exigindo lançar na categoria raiz `Geral` caso haja mais de um gasto no mês.
   - **Necessidade do PO:** Enquanto contas fixas como *Aluguel*, *Energia*, *Internet*, *Salário* e *Mesada* devem manter a trava de **1 lançamento por mês**, categorias de uso variável e frequente — como **`Farmácias`**, **`Postos`** e **`Supermercados`** — precisam permitir **múltiplos lançamentos no mesmo mês**. O usuário deve poder configurar, ao criar ou editar a subcategoria, que ela aceita vários lançamentos no mês (não única) e registrar lançamentos complementares avulsos diretamente nela sem perder o auto-preenchimento/baixa rápida nas subcategorias únicas.

### 1.2. Usuários Beneficiados e Jornadas Impactadas
- **Proprietário / Usuário Principal e Membros com Permissão de Lançamentos e Planejamento:**
  - **Jornada de Planejamento Recorrente:** Criar e ajustar contas fixas mensais (incluindo datas retroativas dentro do mês ou ciclos anuais criados posteriormente) com garantia de que os lançamentos apareçam imediatamente na agenda financeira.
  - **Jornada Diária no Painel do Perfil:** Abrir o sistema e visualizar de imediato **todas** as contas atrasadas e a vencer que exigem pagamento ou recebimento, sem risco de esquecimento na virada do mês.
  - **Jornada de Lançamento Rápido e Organização de Categorias:** Cadastrar subcategorias como *Farmácias*, *Postos* e *Supermercados* sem burocracia, escolhendo facilmente entre dar baixa em uma previsão aberta ou lançar um novo gasto complementar no mesmo mês.

### 1.3. Diagnóstico Objetivo das Lacunas por Frente

| Frente | Comportamento Atual | Causa Funcional da Falha / Lacuna | Comportamento Esperado (`TASK-015`) |
| :--- | :--- | :--- | :--- |
| **BUG-01** | Regra ativa `Despesas Pessoais · Mesada` ficou com 0 lançamentos mesmo após 4 edições e criação do ciclo `2026` ativo. | 1) Ao editar uma regra recorrente, o sistema apenas atualiza lançamentos já existentes e **nunca gera** ocorrências faltantes no ciclo ativo (ex.: quando `Data de início` é ajustada para trás ou não havia ciclo na criação).<br>2) Criação de ciclo anual **Ano Ativo** posterior à regra (ou ativação de ciclo) pode ocorrer sem materializar todas as regras ativas vigentes.<br>3) Quando a `Data de início` padrão (hoje, ex.: `16/12`) é posterior ao `Dia do vencimento` (ex.: dia `1`), o usuário não é avisado de que o mês atual não será gerado. | Criação, edição e ativação de ciclo materializam automaticamente ocorrências faltantes de regras ativas nos ciclos ativos vigentes; retorno explícito e aviso preventivo no formulário; reconciliação automática de regras ativas em produção. |
| **BUG-02** | Contas atrasadas de meses anteriores, previsões vencidas e listas longas não aparecem no Painel do Perfil. | 1) A busca do painel restringe os vencimentos ao intervalo de datas do mês exibido, cortando todo atrasado anterior ao dia 1º do mês.<br>2) Lançamentos em estágio `Previsto` com vencimento passado não são classificados dinamicamente como `Atrasado`.<br>3) O recorte visual de 8 itens oculta itens excedentes sem aviso nem separação de atrasados. | Todas as despesas e receitas atrasadas (inclusive de meses anteriores e previsões vencidas) são classificadas como `Atrasado` e exibidas em destaque no topo do Painel do Perfil sem perda por busca paginada curta ou corte silencioso. |
| **FEAT-01** | Toda subcategoria bloqueia o 2º lançamento no mesmo mês, obrigando o uso da categoria raiz `Geral`. | Não existe configuração por subcategoria para diferenciar rubricas únicas (*Aluguel*, *Salário*) de rubricas múltiplas (*Farmácias*, *Postos*, *Supermercados*). | Subcategoria ganha opção humana *"Permitir vários lançamentos no mesmo mês"* (padrão desmarcado = única). Quando marcada, permite múltiplos lançamentos e escolha clara entre baixa de previsão aberta ou novo lançamento complementar. |

---

## 2. Requisitos Funcionais (RF)

> **Convenção de Rastreabilidade:** Os requisitos `RF-134` a `RF-143` dão sequência direta ao catálogo de produto (`RF-133` em `TASK-014`).

### 2.1. Frente BUG-01 — Materialização Confiável de Recorrências e Reconciliação (`RF-134` a `RF-136`)

#### **RF-134 — Materialização Automática na Criação, Edição e Reativação de Regras Recorrentes**
- **RF-134.1 (Criação de regra ativa):** Ao cadastrar uma nova regra recorrente ativa de **Despesa** ou **Receita**, o sistema deve materializar automaticamente todas as ocorrências correspondentes à sua vigência (`Data de início` até `Data final`, quando houver) nos ciclos anuais **Ativos** existentes (ou no ano civil da `Data de início` caso ainda não exista ciclo anual cadastrado naquele perfil financeiro), ignorando ciclos já **Encerrados** (`Fechados`).
- **RF-134.2 (Materialização faltante ao editar regra ativa):** Ao salvar alterações em uma regra recorrente **Ativa** (por exemplo: recuar a `Data de início` de `16/12` ou `01/01/2027` para `01/12/2026`, estender a `Data final`, ajustar o dia de vencimento/frequência, alterar categoria/subcategoria ou salvar regra que ainda não possuía lançamentos gerados):
  - Além de propagar os novos valores/dados para os lançamentos em aberto já existentes (preservando edições individuais marcadas como ajuste manual conforme regra vigente), o sistema **deve materializar automaticamente** todas as ocorrências faltantes devidas nos ciclos anuais **Ativos** vigentes (ou no ano da data inicial caso não haja ciclo ativo).
  - **Proteção contra recriação indevida:** Ocorrências que já tenham sido **Canceladas** pelo usuário permanecem canceladas e não devem ser recriadas. Caso a regra já possua lançamentos ativos gerados e o usuário edite apenas campos não estruturais (como valor ou observações), ocorrências de meses passados que já tenham sido excluídas manualmente pelo usuário não devem ser recriadas retroativamente — garantindo geração retroativa completa sempre que a regra estiver **sem lançamentos no ciclo ativo** ou quando a **vigência / calendário** (`Data de início`, `Data final`, `Frequência` ou `Dia de vencimento`) for alterada para cobrir aquele período.
- **RF-134.3 (Reativação de regra pausada):** Ao retomar uma regra recorrente que estava **Pausada**, o sistema deve verificar os ciclos anuais **Ativos** vigentes e gerar automaticamente quaisquer ocorrências faltantes dentro da vigência atual.
- **RF-134.4 (Transparência no retorno e orientação preventiva na tela):**
  - Ao salvar a edição de uma regra recorrente, a confirmação na tela deve informar de maneira humana quantas ocorrências em aberto foram atualizadas **e** quantas novas ocorrências foram geradas (ex.: *"Regra atualizada: 1 nova ocorrência gerada e 11 ocorrências futuras atualizadas."*).
  - No formulário de criação/edição da regra, sempre que a `Data de início` informada for posterior ao vencimento do mês inicial (ex.: criar em `16/12` uma conta mensal com vencimento todo dia `1` sem recuar a data inicial para `01/12`), exibir aviso preventivo claro em português cotidiano informando qual será a **1ª ocorrência gerada** e orientando que, para incluir o mês atual, basta ajustar a `Data de início` para o dia 1º do mês.

#### **RF-135 — Materialização Automática na Criação e Ativação de Ciclos Anuais**
- **RF-135.1 (Ciclo criado como Ativo após regras já existentes):** Sempre que um ciclo anual for criado diretamente com situação **Ano Ativo** após regras recorrentes já terem sido cadastradas no perfil (cenário reproduzido no perfil `Pais`), todas as regras recorrentes **Ativas** de Receita e Despesa com vigência naquele ano devem ter suas ocorrências materializadas automaticamente (mantendo a opção visível na criação do ciclo marcada como ativa por padrão).
- **RF-135.2 (Ativação de ciclo em planejamento / virada de ano):** Ao promover um ciclo da situação **Em Planejamento** para **Ano Ativo** (inclusive durante o encerramento de um ano e ativação do ano seguinte), o sistema deve garantir que **todas as regras recorrentes ativas** vigentes no novo ano ativo tenham suas ocorrências materializadas, inclusive regras criadas ou editadas após a abertura inicial do planejamento daquele ano (exceto se o usuário as tiver marcado explicitamente como *Excluídas* na revisão orçamentária).
- **RF-135.3 (Respeito à unicidade e a ciclos encerrados):** Em toda geração automática (criação, edição ou ativação de ciclo), se uma ocorrência colidir com outro lançamento ativo já existente no mesmo mês em subcategoria configurada como **única**, essa ocorrência específica é pulada sem travar o salvamento das demais (registrando resumo claro para o usuário quando aplicável), enquanto em subcategorias não únicas (`RF-140`) a materialização ocorre normalmente. Nenhuma geração automática pode gravar lançamentos em ciclos já **Encerrados**.

#### **RF-136 — Reconciliação de Regras Ativas Sem Ocorrências no Ciclo Ativo Atual (Saneamento em Produção)**
- **RF-136.1 (Saneamento idempotente de produção):** Como parte da entrega desta tarefa, deve ser executada uma reconciliação segura e idempotente sobre os dados de produção para materializar ocorrências faltantes de todas as regras recorrentes **Ativas** (Receita e Despesa) que possuam período devido dentro do ciclo anual **Ativo** atual e estejam sem os respectivos lançamentos — corrigindo expressamente o caso da usuária **`aline`** no perfil **`Pais`** (`Despesas Pessoais · Mesada`, início `01/12/2026`, `R$ 500,00` no ciclo `2026`).
- **RF-136.2 (Proteções do saneamento):** A reconciliação deve respeitar estritamente: (a) nenhuma duplicação de ocorrências já existentes; (b) respeito a ocorrências já canceladas; (c) respeito à unicidade mensal em subcategorias únicas caso já exista outro lançamento ativo no mês; e (d) preservação integral de ciclos **Encerrados**.
- **RF-136.3 (Situação imediata de ocorrências retroativas no ciclo ativo):** Ocorrências geradas pela reconciliação (ou por edição retroativa) cujo vencimento já tenha passado em relação à data atual do perfil financeiro (ex.: `01/12/2026` no ciclo `2026`) devem nascer imediatamente como contas em aberto passíveis de baixa rápida e exibir situação visual **`Atrasado`** no Painel do Perfil e em Lançamentos & Extrato.

---

### 2.2. Frente BUG-02 — Exibição Confiável de Atrasadas e Previsões Vencidas no Painel do Perfil (`RF-137` a `RF-139`)

#### **RF-137 — Classificação Operacional de Atraso para Previsões e Contas em Aberto Vencidas (`PD-05`)**
- **RF-137.1 (Reconhecimento universal de vencimento em aberto como Atrasado):** Todo lançamento ativo de **Despesa** ou **Receita** que ainda não tenha sido quitado nem cancelado — independentemente de seu estágio de registro ser **Confirmado (`Pendente`)**, **Parcialmente pago/recebido** ou **Apenas previsão (`Previsto`)** — passa a assumir dinamicamente a situação operacional **`Atrasado`** sempre que sua data de vencimento for anterior à data de hoje no fuso horário do perfil financeiro.
- **RF-137.2 (Coerência transversal em telas, filtros e alertas):**
  - **Painel do Perfil:** exibe esses lançamentos na área de pendências com selo visual **`Atrasado`**;
  - **Lançamentos & Extrato:** exibe o selo **`Atrasado`** e inclui também previsões (`Previsto`) vencidas ao filtrar por situação **`Atrasado`**;
  - **Alertas de Orçamento / Painel Executivo:** inclui ocorrências vencidas de obrigações e alertas de conta atrasada de forma consistente;
  - **Novo Lançamento (Baixa rápida):** exibe o marcador **`Vencida`** quando a conta encontrada para baixa estiver nessa condição.
- **RF-137.3 (Consistência com o Saldo Comprometido — `PD-05`):** Definir, mediante aprovação da `PD-05`, como previsões vencidas (`Previsto` com vencimento anterior a hoje) impactam o indicador **Saldo Comprometido** na faixa superior de saldos do Painel do Perfil (distinguindo, se aprovado, ocorrências de recorrência/financiamento cujo prazo já venceu vs. previsões manuais opcionais).

#### **RF-138 — Visibilidade de Todas as Contas Atrasadas de Meses Anteriores no Painel do Perfil**
- **RF-138.1 (Desacoplamento das atrasadas do corte mensal):** Ao carregar o **Painel do Perfil**, o sistema não pode mais limitar as contas atrasadas às datas de início e fim do mês selecionado no cabeçalho. **Todas as despesas e receitas atrasadas em aberto** (com vencimento anterior à data atual, mesmo pertencentes a meses ou anos anteriores) devem ser buscadas e exibidas no Painel do Perfil junto aos vencimentos em aberto do mês visualizado.
- **RF-138.2 (Carregamento integral sem perda por limite de busca):** A busca de pendências e atrasadas no Painel do Perfil deve recuperar integralmente todos os itens em aberto aplicáveis ao perfil, eliminando a perda silenciosa que ocorre hoje quando o perfil possui grande volume de lançamentos no período.
- **RF-138.3 (Comportamento ao navegar para outros meses):** Ao alternar o seletor de mês civil do Painel do Perfil (ex.: para o mês anterior ou próximo mês):
  - Os cards de resultado do mês e comparativo *Planejado vs. Realizado* continuam refletindo o mês escolhido no seletor;
  - As **contas atrasadas acumuladas em aberto até hoje** permanecem visíveis para que nenhuma obrigação vencida suma do radar do usuário, com exibição clara da data de vencimento original (`Venc. DD/MM/AAAA`), enquanto os itens a vencer refletem os compromissos em aberto do mês selecionado (evitando duplicar o mesmo item nas duas listas quando o mês selecionado for o mês atual).

#### **RF-139 — Priorização, Ordenação e Fim do Corte Silencioso de Itens no Painel do Perfil**
- **RF-139.1 (Ordenação prioritária de risco):** Na seção de pendências do Painel do Perfil, todos os lançamentos **`Atrasado`** (despesas e receitas) devem aparecer **sempre no topo**, ordenados do vencimento mais antigo/atrasado para o mais recente, seguidos pelos lançamentos a vencer do mês em ordem crescente de vencimento.
- **RF-139.2 (Proibição de ocultação silenciosa de atrasadas ou pendentes):**
  - Remover o corte silencioso que descartava itens após o 8º registro;
  - **Todas as contas atrasadas** devem estar visíveis imediatamente (com destaque claro da quantidade de itens atrasados no cabeçalho da seção, ex.: *"3 atrasadas · 6 a vencer"*);
  - Caso a quantidade total de lançamentos futuros a vencer do mês ultrapasse o limite visual confortável do cartão (ex.: 8 itens a vencer), o painel deve manter **todas as atrasadas visíveis** e exibir um botão explícito na própria seção para expandir todos os itens restantes (ex.: **`"Ver todas as X pendências do mês"`** / **`"Recolher"`**), nunca omitindo lançamentos sem aviso e controle imediato.
- **RF-139.3 (Ações rápidas preservadas):** Cada item atrasado ou pendente exibido no painel mantém todas as informações essenciais em português claro (Categoria/Subcategoria, selo `Atrasado` ou `Pendente`/`Parcial`, data `Venc. DD/MM/AAAA`, valor restante em aberto, valor originalmente planejado quando parcial) e botões diretos de 1 clique (**`Pagar`** / **`Receber`** e **`Pagar com reserva`** quando houver reserva disponível para despesa).

---

### 2.3. Frente FEAT-01 — Subcategorias Não Únicas e Lançamento Complementar no Mesmo Mês (`RF-140` a `RF-143`)

#### **RF-140 — Configuração de Subcategoria Para Permitir Múltiplos Lançamentos no Mês (`PD-01`)**
- **RF-140.1 (Opção humana ao criar e editar subcategoria):** Nos formulários de **Nova subcategoria** e **Editar subcategoria** (em *Categorias & Subcategorias* e opcionalmente na criação rápida `+ Nova` dentro dos formulários de lançamento), disponibilizar uma opção clara em linguagem cotidiana — ex.: **`"Permitir vários lançamentos no mesmo mês"`** — acompanhada de texto explicativo simples (*"Use para gastos que se repetem várias vezes no mês, como farmácias, postos e supermercados. Deixe desmarcado para contas únicas mensais como aluguel, internet, salário ou mesada."*).
- **RF-140.2 (Escopo exclusivo para subcategorias e padrão conservador — `PD-01`):**
  - Essa configuração aplica-se apenas a **Subcategorias** (categorias raiz sem subcategoria — `Geral` — já permitem múltiplos lançamentos no mesmo mês naturalmente);
  - Conforme `PD-01`, toda subcategoria existente antes da `TASK-015` e toda nova subcategoria criada sem marcar a opção mantém o comportamento padrão de **1 lançamento único por mês**.
- **RF-140.3 (Mudança de regra com proteção ao histórico — `PD-01`):**
  - O usuário pode alterar uma subcategoria de *Única no mês* para *Vários lançamentos no mês* a qualquer momento, liberando imediatamente múltiplos lançamentos futuros ou no mês corrente;
  - Ao alterar de *Vários lançamentos no mês* para *Única no mês*, todos os lançamentos já existentes em meses passados e no mês atual permanecem íntegros e inalterados; a trava de 1 lançamento por mês passa a valer apenas para novas criações ou edições que gerem nova colisão (exibindo alerta informativo discreto caso o mês atual já possua 2 ou mais lançamentos ativos naquela subcategoria).
- **RF-140.4 (Indicador visual na gestão de categorias):** Na árvore de **Categorias & Subcategorias**, exibir um marcador sutil e compreensível ao lado do nome das subcategorias configuradas para múltiplos lançamentos (ex.: badge **`Vários no mês`**), sem poluir visualmente as subcategorias únicas padrão.

#### **RF-141 — Lançamento Complementar Avulso e Múltiplos Lançamentos no Mesmo Mês (`PD-02`)**
- **RF-141.1 (Múltiplos lançamentos livres na subcategoria configurada):** Ao selecionar uma subcategoria configurada com **`"Permitir vários lançamentos no mesmo mês"`** no formulário de **Novo Lançamento** (tanto em **Despesa** quanto em **Receita**), o sistema **não bloqueia** a criação do 2º, 3º ou N-ésimo lançamento no mesmo mês, perfil financeiro e natureza.
- **RF-141.2 (Resumo contextual amigável do mês):** Quando a subcategoria não única selecionada já possuir 1 ou mais lançamentos ativos no mês de referência selecionado, exibir abaixo do seletor de Categoria/Subcategoria um card informativo limpo resumindo o acumulado no mês (ex.: *"Você já tem 2 lançamentos em Saúde · Farmácias em 12/2026 (somando R$ 195,40)."*), com atalho discreto para consultar/ver os lançamentos do mês sem impedir o novo registro.
- **RF-141.3 (Escolha explícita entre baixa de previsão aberta vs. novo lançamento complementar):**
  - **Caso A — Existem 1 ou mais previsões/contas em aberto na subcategoria não única no mês e o usuário está em `"Sim, já paguei / já recebi"`:** exibir escolha clara no card contextual entre:
    1. **`Dar baixa em uma previsão em aberto`** *(listando as previsões em aberto disponíveis no mês para seleção, caso haja mais de uma)*; ou
    2. **`Registrar novo lançamento complementar neste mês`** *(cria um novo lançamento independente na mesma subcategoria e mês, mantendo a previsão em aberto intacta para pagamentos futuros ou outros gastos)*.
  - **Caso B — Usuário está em `"Ainda vou pagar / receber"` em subcategoria não única:** permitir criar uma nova previsão futura no mês normalmente (mesmo que já existam lançamentos quitados ou outra previsão no mês, exibindo apenas lembrete discreto sem cadeado de bloqueio caso já haja previsão aberta no mesmo mês).
  - **Caso C — Existem apenas lançamentos já quitados no mês na subcategoria não única:** não exibir bloqueio; permitir salvar diretamente o novo lançamento complementar pago/recebido ou previsto.
- **RF-141.4 (Impacto no orçamento Previsto vs. Realizado — `PD-02`):** Conforme aprovação de `PD-02`, ao criar um lançamento complementar avulso já pago/recebido em subcategoria não única:
  - Por padrão, entra como lançamento normal (`Previsto = Valor` e `Pago/Recebido = Valor`, refletindo tanto no orçamento previsto quanto no realizado);
  - Mantém opcionalmente em *Mais opções* (ou no bloco de lançamento extra quando houver previsão aberta) a opção **`"Lançamento extra não previsto (não aumentar o Previsto do mês)"`** para cenários em que o usuário possui um orçamento prévio fechado (ex.: previu `R$ 800,00` de `Supermercados`, já quitou ou reservou e quer registrar um extra sem inflar o `Previsto`).

#### **RF-142 — Auto-preenchimento Seguro em Subcategorias Não Únicas vs. Subcategorias Únicas (`PD-03`)**
- **RF-142.1 (Preservação integral em subcategorias únicas):** Todas as subcategorias **únicas** continuam operando exatamente conforme a `TASK-014` (`RF-127` a `RF-131`): auto-preenchimento completo de Valor, Conta/Banco, Forma de pagamento e Centro de custo; baixa direta na previsão única; pagamentos parciais acumulados no mesmo lançamento; e bloqueio claro contra segundo lançamento ativo no mês.
- **RF-142.2 (Auto-preenchimento contextual seguro em subcategorias não únicas — `PD-03`):**
  - Se o usuário escolher **dar baixa em uma previsão em aberto** no card contextual, o formulário preenche automaticamente Valor restante, Conta/Banco, Forma de pagamento, Centro de custo e vencimento dessa previsão escolhida (respeitando proteção contra sobrescrita manual da `TASK-014`);
  - Se o usuário estiver criando um **novo lançamento complementar** (ou quando não houver previsão em aberto no mês para baixa, havendo apenas lançamentos já pagos ou recorrência), o sistema **pré-preenche apenas Conta/Banco, Forma de pagamento e Centro de custo mais recentes/usuais**, mantendo o campo **Valor limpo** por padrão (exibindo opcionalmente uma referência textual discreta do último valor, ex.: *"Último gasto: R$ 142,00 em 10/12"*) para agilizar sem induzir erro de repetir o valor da compra anterior em compras variáveis como farmácia, posto ou mercado (`PD-03`).

#### **RF-143 — Consistência em Edição, Recorrências, Parcelamentos, Cartão de Crédito e Ajuda Contextual `?` (`PD-04`)**
- **RF-143.1 (Validação na edição de lançamentos):** Ao editar um lançamento e alterar sua subcategoria, natureza ou mês de referência, a trava de unicidade mensal só bloqueia a alteração se a subcategoria de destino for **única no mês** e já possuir outro lançamento ativo naquele mês. Subcategorias marcadas para múltiplos lançamentos aceitam receber o lançamento editado livremente.
- **RF-143.2 (Recorrências frequentes e múltiplas regras/parcelamentos — `PD-04`):**
  - Para subcategorias configuradas com **`"Permitir vários lançamentos no mesmo mês"`**, liberar o cadastro e edição de regras recorrentes com frequência diária, semanal ou quinzenal (bem como múltiplas regras recorrentes ativas ou parcelamentos sobrepostos na mesma subcategoria no mês), permitindo que todas as ocorrências sejam geradas normalmente;
  - Para subcategorias **únicas no mês**, manter integralmente as proteções da `TASK-014` (impedir duas regras recorrentes sobrepostas e orientar uso da categoria raiz `Geral` ou frequência mensal ou superior).
- **RF-143.3 (Geração automática e saneamento coerentes com a configuração da subcategoria):** O motor de materialização de recorrências (`RF-134`, `RF-135`, `RF-136`) verifica se a subcategoria permite múltiplos lançamentos: se permitir, gera todas as ocorrências do calendário sem considerar outros lançamentos do mês como conflito (apenas deduplicando por ocorrência da própria regra); se for única, continua evitando colisão mensal com outro lançamento ativo.
- **RF-143.4 (Cartão de crédito e Guia `?`):** Compras no cartão de crédito permanecem livres para múltiplos registros na mesma subcategoria em qualquer caso. Atualizar os tópicos de ajuda contextual `?` nos formulários de *Categorias & Subcategorias*, *Novo Lançamento*, *Editar Lançamento* e *Recorrências* explicando em linguagem 100% humana a diferença entre subcategorias únicas e subcategorias com vários lançamentos no mês.

---

## 3. Requisitos Não Funcionais (RNF)

> **Convenção de Rastreabilidade:** Os requisitos `RNF-085` a `RNF-089` dão sequência direta ao catálogo de produto (`RNF-084` em `TASK-014`).

- **RNF-085 (Idempotência Absoluta e Segurança em Saneamento):** A materialização automática de ocorrências (na criação, edição, ativação de ciclo e reconciliação de produção) deve ser estritamente idempotente (executar novamente não cria duplicidades), isolada por organização e perfil financeiro, preservando ocorrências canceladas e ciclos fechados.
- **RNF-086 (Precisão Monetária em Centavos Inteiros):** Todos os cálculos de somatório mensal de múltiplos lançamentos, médias/totais exibidos nos resumos contextuais, saldos em aberto atrasados, pagamentos parciais e comparações Previsto vs. Realizado devem ser executados exclusivamente em centavos inteiros (`BigInt`), sem perda de centavos ou erros de ponto flutuante.
- **RNF-087 (Atomicidade e Proteção Contra Concorrência):** A verificação de unicidade mensal para subcategorias únicas e a criação/baixa simultânea em subcategorias não únicas, bem como a geração automática ao editar regras ou ativar ciclos, devem ser executadas de forma atômica, protegidas contra duplo clique e requisições paralelas.
- **RNF-088 (Desempenho e Completude no Painel do Perfil):** O carregamento de pendências e contas atrasadas no Painel do Perfil deve retornar todos os itens atrasados e pendentes sem truncamentos silenciosos por limites internos curtos nem degradar o tempo de abertura da tela inicial.
- **RNF-089 (Linguagem 100% Humana e Acessibilidade WCAG):** Todos os novos textos, badges, seletores, confirmações e ajudas `?` devem usar português simples e cotidiano, sendo estritamente proibido expor termos técnicos (ex.: *singleton*, *boolean*, *backfill*, *PLANNED*, *OVERDUE*, *flag*, *null*, códigos internos). Controles de escolha, botões de expansão e mensagens de status devem cumprir contraste WCAG AA, foco por teclado e atributos semânticos para leitores de tela (`role="status"` / `role="alert"`).

---

## 4. Matriz de Rastreabilidade

| Demanda do PO (`TASK-015`) | Requisitos Relacionados | Decisões (`PD`) | Cenários Gherkin |
| :--- | :--- | :--- | :--- |
| **BUG-01:** Recorrência `aline` (`Despesas Pessoais · Mesada`) e geração em criação, edição, ciclo ativo e reconciliação | `RF-134`, `RF-135`, `RF-136`, `RNF-085` | — | Cenário 01, Cenário 02, Cenário 03 |
| **BUG-02:** Despesas/receitas atrasadas de meses anteriores, previstas vencidas e sem corte silencioso no Painel do Perfil | `RF-137`, `RF-138`, `RF-139`, `RNF-086`, `RNF-088`, `RNF-089` | `PD-05` | Cenário 04, Cenário 05, Cenário 06 |
| **FEAT-01:** Opção de marcar subcategoria como não única (múltiplos lançamentos no mês) e preservar subcategorias únicas | `RF-140`, `RNF-087`, `RNF-089` | `PD-01` | Cenário 07, Cenário 10, Cenário 11 |
| **FEAT-01:** Lançamento complementar avulso, escolha entre baixa/complementar e auto-preenchimento seguro | `RF-141`, `RF-142`, `RNF-086`, `RNF-087` | `PD-02`, `PD-03` | Cenário 08, Cenário 09, Cenário 10 |
| **FEAT-01:** Edição de lançamentos, recorrências frequentes/múltiplas e consistência geral | `RF-143`, `RNF-085`, `RNF-089` | `PD-04` | Cenário 11 |

---

## 5. Premissas, Restrições e Fora de Escopo

### 5.1. Premissas
- A hierarquia de categorias em 2 níveis (**Categoria raiz ➔ Subcategoria**), a geração automática do título sem campo `Descrição` nos lançamentos (`TASK-011`) e o fluxo top-down de **Novo Lançamento** (`TASK-014`) permanecem como base estrutural.
- Lançamentos **Cancelados** ou **Excluídos** nunca ocupam vaga em subcategorias únicas e nunca aparecem como pendência atrasada.

### 5.2. Restrições de Negócio
- **Preservação Integral do Histórico:** Nenhum lançamento antigo (quitado, parcial ou cancelado) nem ciclos anuais **Encerrados** podem ser apagados ou alterados retroativamente pela mudança de regra de subcategorias ou pela rotina de saneamento de recorrências.
- **Não Ressurreição de Cancelamentos:** Ocorrências de recorrências expressamente canceladas pelo usuário em meses anteriores nunca são reabertas ou recriadas automaticamente.

### 5.3. Explicitamente Fora de Escopo nesta Tarefa
- Criação de sub-subcategorias (3º nível hierárquico de categorias).
- Alteração na regra de compras no cartão de crédito (que já permitem múltiplos lançamentos livremente por fatura).
- Criação de ferramenta de edição em massa para reclassificar dezenas de subcategorias simultaneamente (a alteração é feita subcategoria a subcategoria no fluxo normal de edição).

---

## 6. Critérios de Aceitação (Gherkin)

### Cenário 01 — Materialização Automática ao Editar Regra Recorrente Ativa (Caso `aline`: `Despesas Pessoais · Mesada`)
```gherkin
Cenário: Editar regra recorrente ativa ajustando a data de início para incluir o mês atual gera imediatamente a ocorrência faltante
Dado que o perfil "Pais" possui um ciclo anual "2026" com situação "Ano Ativo" e uma regra recorrente ativa "Despesas Pessoais · Mesada" de R$ 500,00, todo dia 1, atualmente com 0 lançamentos gerados e data de início "16/12/2026"
Quando a usuária edita a regra ajustando a Data de início para "01/12/2026" e salva as alterações (considerando que hoje é "17/12/2026")
Então o sistema deve materializar automaticamente a ocorrência de "12/2026" para "Despesas Pessoais · Mesada" no valor de R$ 500,00 com vencimento em "01/12/2026"
E deve exibir confirmação clara informando que 1 nova ocorrência foi gerada
E essa despesa de R$ 500,00 deve aparecer imediatamente com situação visual "Atrasado" na lista de lançamentos e no Painel do Perfil
```

### Cenário 02 — Materialização Automática ao Criar Ciclo Anual Ativo Depois da Regra ou Ativar Ciclo em Planejamento
```gherkin
Cenário: Criar ciclo anual ativo após a criação da regra ou ativar ciclo em planejamento gera as ocorrências faltantes das regras ativas
Dado que o perfil "Pais" possui a regra recorrente ativa "Despesas Pessoais · Mesada" (início "01/12/2026", mensal dia 1, R$ 500,00) cadastrada antes de existir o ciclo anual de "2026"
Quando o usuário cria o ciclo anual de "2026" como "Ano Ativo" com geração inicial habilitada (ou ativa um ciclo "2027" que estava "Em Planejamento")
Então o sistema deve gerar automaticamente todas as ocorrências faltantes aplicáveis da regra "Despesas Pessoais · Mesada" dentro do respectivo ciclo ativo
E não deve duplicar ocorrências caso já tenham sido geradas anteriormente para os mesmos meses
```

### Cenário 03 — Reconciliação Segura em Produção Sem Ressuscitar Cancelamentos nem Tocar Ciclos Fechados
```gherkin
Cenário: Rotina de reconciliação corrige regras ativas sem ocorrências preservando cancelamentos, duplicidades e ciclos fechados
Dado que em produção existem:
  - A regra ativa "Despesas Pessoais · Mesada" do perfil "Pais" (ciclo "2026" Ativo, início "01/12/2026") com 0 lançamentos
  - Outra regra ativa "Moradia · Condomínio" (ciclo "2026" Ativo) cuja ocorrência de "10/2026" foi explicitamente cancelada pelo usuário
  - Um ciclo "2025" com situação "Encerrado"
Quando a rotina de reconciliação é executada (inclusive se executada duas vezes seguidas)
Então a ocorrência de "12/2026" da regra "Despesas Pessoais · Mesada" deve ser criada exatamente uma vez (sem duplicidade na segunda execução)
E a ocorrência cancelada de "10/2026" de "Moradia · Condomínio" deve permanecer cancelada sem ser recriada
E nenhum lançamento deve ser inserido ou modificado no ciclo "2025" Encerrado
```

### Cenário 04 — Despesa e Receita Atrasadas de Meses Anteriores Aparecem no Painel do Perfil
```gherkin
Cenário: Painel do Perfil exibe contas atrasadas de meses anteriores mesmo ao visualizar o mês atual
Dado que a data atual do perfil financeiro é "17/12/2026" e existem uma despesa "Moradia · Aluguel" vencida em "10/11/2026" (Pendente, R$ 1.800,00) e uma receita "Receitas · Consultoria" vencida em "25/11/2026" (Pendente, R$ 900,00), além de uma despesa de "20/12/2026" (Pendente, R$ 150,00)
Quando o usuário abre o "Painel do Perfil" exibindo "Dezembro de 2026"
Então a seção de pendências deve exibir no topo tanto "Moradia · Aluguel" (Venc. 10/11/2026) quanto "Receitas · Consultoria" (Venc. 25/11/2026) com o selo "Atrasado"
E deve permitir dar baixa em 1 clique diretamente pelo botão "Pagar" ou "Receber" de cada item atrasado
```

### Cenário 05 — Previsão (`Previsto`) com Vencimento Passado Aparece como `Atrasado` em Todas as Telas Operacionais
```gherkin
Cenário: Lançamento marcado como previsão futura cujo vencimento já passou passa a ser exibido como Atrasado
Dado que a data atual é "17/12/2026" e existe uma despesa em estágio "Previsto" ("Despesas Pessoais · Mesada" ou previsão manual) com vencimento em "01/12/2026" e valor de R$ 500,00 ainda não quitada nem cancelada
Quando o usuário acessa o "Painel do Perfil", a tela "Lançamentos & Extrato" filtrando por situação "Atrasado" ou o painel de alertas
Então o lançamento deve aparecer com o selo visual "Atrasado" no Painel do Perfil e em Lançamentos & Extrato
E deve ser incluído no filtro "Atrasado" de Lançamentos & Extrato e nos alertas de conta atrasada
```

### Cenário 06 — Lista Longa de Pendências Não Esconde Atrasadas em Corte Silencioso de 8 Itens
```gherkin
Cenário: Painel do Perfil com mais de 8 lançamentos abertos exibe todas as atrasadas no topo e oferece expansão explícita sem ocultar itens
Dado que existem 5 despesas atrasadas (vencidas entre 01/11/2026 e 15/12/2026) e 7 despesas a vencer entre 18/12/2026 e 30/12/2026 (totalizando 12 pendências)
Quando o usuário acessa o "Painel do Perfil"
Então todas as 5 contas atrasadas devem estar imediatamente visíveis no topo da lista, ordenadas da mais antiga para a mais recente
E o cabeçalho da seção deve indicar claramente a contagem de atrasadas e a vencer
E os itens excedentes a vencer devem permanecer acessíveis na própria tela por meio de botão explícito como "Ver todas as 12 pendências", sem ocultação silenciosa
```

### Cenário 07 — Configuração de Subcategoria Para Múltiplos Lançamentos no Mês e Padrão Único Preservado
```gherkin
Cenário: Usuário marca uma subcategoria como não única ao criar ou editar enquanto subcategorias existentes permanecem únicas
Dado que a subcategoria "Moradia · Aluguel" já existe (padrão único no mês) e o usuário está na tela "Categorias & Subcategorias"
Quando o usuário cria a subcategoria "Farmácias" dentro de "Saúde" e marca a opção "Permitir vários lançamentos no mesmo mês"
Então "Saúde · Farmácias" deve ser salva com indicador visual discreto "Vários no mês"
E "Moradia · Aluguel" deve permanecer configurada como lançamento único por mês sem alteração
```

### Cenário 08 — Lançamento Complementar Avulso em Subcategoria Não Única Já Quitada no Mês
```gherkin
Cenário: Usuário registra múltiplos lançamentos pagos no mesmo mês em subcategoria não única sem bloqueio
Dado que a subcategoria "Saúde · Farmácias" permite vários lançamentos no mesmo mês e já possui 1 despesa quitada em "12/2026" no valor de R$ 85,00 (paga em 05/12/2026)
Quando o usuário abre "Novo Lançamento" para "12/2026", seleciona Categoria "Saúde" e Subcategoria "Farmácias", informa o valor "R$ 42,50" em "Sim, já paguei" e salva
Então o sistema não deve bloquear nem exigir mudar para a categoria raiz Geral
E deve exibir antes de salvar um resumo informativo indicando que já existe 1 lançamento no mês (R$ 85,00) nesta subcategoria
E após salvar, "Saúde · Farmácias" em "12/2026" deve possuir 2 lançamentos ativos distintos somando R$ 127,50 no mês
```

### Cenário 09 — Subcategoria Não Única com Previsão em Aberto Oferece Escolha Entre Dar Baixa ou Lançar Complementar
```gherkin
Cenário: Ao encontrar previsão aberta em subcategoria não única, usuário escolhe claramente entre dar baixa ou criar novo lançamento complementar
Dado que a subcategoria "Alimentação · Supermercados" permite vários lançamentos no mesmo mês e possui 1 previsão em aberto de R$ 600,00 para "12/2026"
Quando o usuário abre "Novo Lançamento" em "Despesa", seleciona "Alimentação · Supermercados" em modo "Sim, já paguei"
Então o card contextual deve apresentar as duas escolhas claras: "Dar baixa nesta previsão existente" e "Registrar novo lançamento complementar neste mês"
Quando o usuário escolhe "Registrar novo lançamento complementar neste mês", digita "R$ 95,00" e salva
Então o sistema deve criar um novo lançamento separado de R$ 95,00 mantendo a previsão original de R$ 600,00 ainda em aberto para baixa posterior
```

### Cenário 10 — Preservação Rigorosa da Unicidade e Auto-preenchimento nas Subcategorias Únicas
```gherkin
Cenário: Subcategorias únicas no mês mantêm integralmente o auto-preenchimento e o bloqueio de duplicidade da TASK-014
Dado que "Moradia · Aluguel" continua configurada como lançamento único no mês e já possui 1 lançamento pago de R$ 1.800,00 em "12/2026"
Quando o usuário tenta criar um segundo lançamento em "Moradia · Aluguel" para o mesmo mês "12/2026"
Então o sistema deve exibir o aviso de subcategoria já ocupada no mês e impedir o salvamento do segundo lançamento
E se houver 1 previsão em aberto nessa subcategoria única, o formulário deve continuar auto-preenchendo Valor, Banco, Forma de pagamento e Centro de custo para baixa imediata
```

### Cenário 11 — Edição de Lançamento, Recorrência Semanal em Subcategoria Não Única e Preservação Histórica ao Reverter
```gherkin
Cenário: Sistema permite editar lançamentos e criar recorrências semanais em subcategoria não única e preserva histórico se ela voltar a ser única
Dado que a subcategoria "Transporte · Postos" permite vários lançamentos no mesmo mês e já possui 3 despesas registradas em "12/2026"
Quando o usuário cadastra uma recorrência semanal na subcategoria "Transporte · Postos"
Então o sistema deve permitir salvar e materializar as ocorrências semanais no mês sem bloquear por limite mensal
E se posteriormente o usuário editar "Transporte · Postos" desmarcando "Permitir vários lançamentos no mesmo mês"
Então todos os 3 lançamentos históricos já existentes em "12/2026" devem permanecer integralmente preservados
E apenas novas tentativas de criar ou mover outro lançamento para "Transporte · Postos" em um mês já ocupado devem ser bloqueadas
```

---

## 7. Decisões Pendentes para o Product Owner (`pending_decisions`)

Para garantir aderência exata às suas expectativas antes da arquitetura e da implementação, submetemos **5 Decisões de Produto** com nossas recomendações:

1. **PD-01 (FEAT-01) — Padrão das Subcategorias e Retorno de "Múltiplos" para "Única" (`RF-140`):**
   - *Contexto:* Precisamos confirmar como nascem as subcategorias novas/atuais e o que acontece se você desmarcar *"Permitir vários lançamentos no mesmo mês"* em uma subcategoria que já possui 2+ lançamentos no histórico.
   - *Opções:*
     - **(A — Recomendada):** Subcategorias existentes e novas nascem como **únicas no mês por padrão** (protegendo contas fixas como *Aluguel*, *Energia*, *Internet*, *Salário*, *Mesada*), sendo necessário marcar **`"Permitir vários lançamentos no mesmo mês"`** apenas nas variáveis (*Farmácias*, *Postos*, *Supermercados*). Ao reverter uma subcategoria para única, **preservar 100% do histórico existente** sem apagar nada, aplicando a trava apenas para novos lançamentos/edições futuras.
     - **(B):** Novas subcategorias passam a permitir múltiplos lançamentos por padrão, exigindo marcar manualmente *"Apenas 1 lançamento por mês"* nas novas contas fixas.
     - **(C):** Impedir alterar uma subcategoria de *Múltiplos* para *Única* caso exista qualquer mês com mais de 1 lançamento.

2. **PD-02 (FEAT-01) — Reflexo no "Previsto" do Mês para Lançamentos Complementares em Subcategorias Não Únicas (`RF-141.4`):**
   - *Contexto:* Quando você registra um 2º ou 3º gasto já pago em uma subcategoria não única (ex.: segunda compra do mês em `Farmácias` ou `Supermercados`), ele pode entrar no cálculo de *Planejado vs. Realizado* de duas formas:
   - *Opções:*
     - **(A — Recomendada):** Por padrão, o novo lançamento complementar soma tanto no **Realizado (`Pago`)** quanto no **Previsto** (`Previsto = Valor`), mantendo opcionalmente a caixa **`"Lançamento extra não previsto (não aumentar o Previsto do mês)"`** em *Mais opções* (ou ao lado da escolha no card) caso você já tenha fechado um orçamento mensal e não queira inflar o `Previsto`.
     - **(B):** Todo 2º ou posterior lançamento na mesma subcategoria/mês entra automaticamente sem alterar o `Previsto` do mês (`Previsto = R$ 0,00`, somando apenas no `Realizado`).
     - **(C):** Sempre somar no `Previsto` (`Previsto = Valor`), sem opção de marcar como extra não previsto nessa subcategoria.

3. **PD-03 (FEAT-01) — Auto-preenchimento ao Lançar em Subcategoria Não Única Sem Baixa Selecionada (`RF-142.2`):**
   - *Contexto:* Em subcategorias únicas (ex.: `Internet` de `R$ 120,00`), repetir o valor do mês passado agiliza o lançamento. Mas em subcategorias múltiplas (ex.: `Farmácias`, `Postos`, `Supermercados`), cada visita ao estabelecimento costuma ter um valor diferente.
   - *Opções:*
     - **(A — Recomendada):** Em subcategorias **não únicas**, quando você estiver criando um lançamento avulso/complementar (sem selecionar uma previsão em aberto para dar baixa), pré-preencher automaticamente apenas a **Conta/Banco e a Forma de pagamento** usuais, deixando o **Valor limpo** para digitação rápida (mostrando o último valor apenas como referência discreta, sem preencher o campo para evitar clicar em salvar com o valor errado da compra anterior). Ao selecionar uma previsão em aberto para baixa, preenche tudo normalmente.
     - **(B):** Mesmo em subcategorias não únicas, preencher o campo **Valor** automaticamente com o valor do último lançamento realizado naquela subcategoria.

4. **PD-04 (FEAT-01) — Recorrências Frequentes (Diária, Semanal, Quinzenal) e Múltiplas Regras em Subcategorias Não Únicas (`RF-143.2`):**
   - *Contexto:* Na `TASK-014`, bloqueamos recorrências semanais/quinzenais/diárias em qualquer subcategoria porque só cabia 1 lançamento por mês. Agora que existirão subcategorias marcadas para múltiplos lançamentos:
   - *Opções:*
     - **(A — Recomendada):** Liberar também **recorrências diárias, semanais, quinzenais e múltiplas regras recorrentes/parcelamentos no mesmo mês** para subcategorias marcadas com *"Permitir vários lançamentos no mesmo mês"* (ex.: feira ou abastecimento semanal em `Transporte · Postos`), mantendo o bloqueio apenas nas subcategorias únicas.
     - **(B):** Manter recorrências diárias/semanais/quinzenais bloqueadas em todas as subcategorias (exigindo categoria raiz `Geral`), liberando múltiplos lançamentos apenas para registros manuais/avulsos.

5. **PD-05 (BUG-02) — Impacto de Lançamentos `Previsto` Já Vencidos no `Saldo Comprometido` (`RF-137.3`):**
   - *Contexto:* Lançamentos em estágio `Previsto` cujo vencimento já passou passarão a aparecer como **`Atrasado`** no Painel do Perfil, em Lançamentos & Extrato e nos Alertas. Precisamos definir se essas despesas vencidas também devem reduzir o **Saldo Livre** (entrando no **Saldo Comprometido**) na faixa superior do Painel do Perfil:
   - *Opções:*
     - **(A — Recomendada):** Toda ocorrência vencida vinda de **Regra Recorrente ou Financiamento/Parcela** cuja janela já chegou entra automaticamente em aberto confirmado (`Pendente`/`Atrasado`) e passa a compor o **Saldo Comprometido** (resolvendo o descompasso com a fila de pendências); já uma **previsão manual marcada como "Apenas previsão futura"** aparece claramente como **`Atrasado`** na lista e nos alertas sem travar o **Saldo Livre** até você confirmá-la ou pagá-la.
     - **(B):** Toda e qualquer despesa vencida em aberto (vencimento anterior à data atual), mesmo previsão futura manual, passa a contar imediatamente no **Saldo Comprometido** para que o valor total da lista atrasada bata exatamente com o indicador.
     - **(C):** Previsões (`Previsto`) vencidas apenas exibem o selo **`Atrasado`** na lista do Painel do Perfil, extrato e alertas, sem alterar o cálculo atual do **Saldo Comprometido**.

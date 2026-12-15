# TASK-014 — Especificação de Requisitos de Produto (Auto-preenchimento Guiado por Categoria/Subcategoria e Regra de Unicidade Mensal por Subcategoria)

- **ID da Demanda:** TASK-014
- **Natureza:** Simplificação Inteligente do Fluxo de Lançamentos e Governança por Subcategoria
- **Produto:** SaaS de Gestão Financeira Multiempresa / Multicontexto
- **Status:** Aguardando Aprovação do Product Owner (PO)
- **Data:** 2026-12-15
- **Responsável:** Product Analyst
- **Documentos de Referência:**
  - Definição da Demanda: [TASK-014.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-014.md)
  - Diretrizes do Produto: [PROMPT.md](file:///home/capgestec/projetos/Controle_Financeiro/PROMPT.md)
  - Requisitos Anteriores: [TASK-011-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-011-requirements.md), [TASK-012.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/completed/TASK-012.md), [TASK-013.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/completed/TASK-013.md)

---

## 1. Mapeamento de Contexto e Diagnóstico do Comportamento Atual

### 1.1. Solicitação do Product Owner
> *"Eu acho mais interessante, que ao colocar categoria/subcategoria, o sistema já puxe o valor, da mesma forma, que só pode haver um lançamento de subcategoria. Tornando a gestão de gastos, receita, etc., mais vinculado a categorias e subcategorias. Assim, ao lançar, o usuário escolhe categoria/subcategoria e o sistema já puxa o dado (valor, data, etc...) para dar baixa."*

### 1.2. Diagnóstico das Lacunas no Fluxo Atual

A análise do fluxo atual de **Novo Lançamento**, **Baixa de Previsão em Aberto**, **Recorrências** e **Categorias & Subcategorias** revelou **5 pontos de atrito concretos** que impedem o modelo desejado pelo PO:

1. **Ordem invertida do formulário de Lançamento Rápido:**
   - Hoje, ao abrir *Novo Lançamento*, aparecem primeiro o bloco *Já foi pago? / Conta / Data / Forma de pagamento*, depois **Valor** e só então **Categoria / Subcategoria** (ficando o cartão de previsão em aberto encontrado lá no final da tela).
   - Como o usuário pensa primeiro *"o que estou pagando/recebendo?"* (**Categoria / Subcategoria**), ele acaba tendo que digitar valor e escolher banco às cegas antes de ver que já existia previsão pronta.

2. **Ausência de auto-preenchimento real ao selecionar Categoria / Subcategoria:**
   - Mesmo após detectar uma previsão ou recorrência em aberto naquele mês (ex.: `R$ 400,00` previstos em `Moradia · Energia Elétrica` no banco `Itaú` via `Débito Automático`), o sistema hoje **apenas exibe o valor no cartão informativo abaixo** — **não preenche automaticamente** o campo `Valor`, **não preenche** `Conta / Banco`, **não preenche** `Forma de pagamento`, `Centro de custo` nem `Observações`, e **não destaca** o vencimento original para comparação. O usuário precisa ler embaixo e redigitar em cima.

3. **Falta de sugestão quando ainda não há previsão em aberto no mês:**
   - Quando não existe conta em aberto gerada para aquele mês, mas o usuário já possui uma regra recorrente ou histórico recente naquela Categoria/Subcategoria (ex.: mês passado pagou `Internet` de `R$ 120,00` no `Nubank`), os campos permanecem vazios sem aproveitar o histórico para agilizar o preenchimento.

4. **Permissão silenciosa de múltiplos lançamentos na mesma Subcategoria e mês:**
   - Hoje é possível cadastrar 2, 3 ou mais lançamentos distintos na mesma Subcategoria dentro do mesmo mês (ex.: criar duas previsões de `Aluguel` ou lançar uma compra *"extra"* separada em `Energia Elétrica` no mesmo mês em que a conta já foi prevista ou paga), quebrando a lógica desejada pelo PO de vincular cada Subcategoria a um único lançamento controlado no mês.

5. **Falta de prevenção em Recorrências, Financiamentos e Edição de Lançamentos:**
   - Atualmente, nada impede criar duas regras recorrentes diferentes apontando para a mesma Subcategoria no mesmo mês, nem criar uma recorrência semanal com Subcategoria específica (o que geraria 4 lançamentos no mesmo mês), nem editar um lançamento antigo movendo-o para uma Subcategoria já ocupada naquele mês.

---

## 2. Requisitos Funcionais (RF)

> **Convenção de Rastreabilidade:** Os requisitos `RF-127` a `RF-133` dão sequência direta ao catálogo de produto (`RF-126` em `TASK-011`).

### 2.1. Fluxo e Auto-preenchimento Guiado por Categoria / Subcategoria (`RF-127` a `RF-129`)

#### **RF-127 — Ordem Top-Down do Lançamento Guiado por Categoria / Subcategoria**
Ao abrir **Novo Lançamento** nas abas **Despesa** ou **Receita**:
- **RF-127.1 (Categoria e Subcategoria no Topo):** Logo após a seleção da aba (`Despesa` / `Receita`) e do perfil financeiro (quando aplicável), exibir em primeiro destaque os campos **`Categoria`** e **`Subcategoria`** (com criação rápida `+ Nova`).
- **RF-127.2 (Retorno Visual Imediato Abaixo da Seleção):** Imediatamente abaixo de Categoria/Subcategoria, exibir um card contextual limpo informando um dos 3 estados encontrados para aquele mês de referência:
  1. **Previsão / conta em aberto encontrada:** resumo do valor previsto/restante, vencimento e origem (ex.: *Recorrência*, *Parcela X/Y* ou *Previsão manual*), já selecionada para baixa;
  2. **Lançamento já quitado no mês (quando Subcategoria ocupada — `RF-131`):** aviso claro de unicidade com atalhos diretos para visualizar/editar;
  3. **Sugestão de histórico/recorrência (quando não há previsão no mês — `PD-01`):** indicação discreta da origem do valor sugerido (*Baseado na recorrência* ou *Baseado no último lançamento*).
- **RF-127.3 (Campos Pré-preenchidos em Sequência):** Em seguida, apresentar **Valor**, **Situação (`Sim, já paguei / recebi` vs. `Ainda vou pagar / receber`) + Data**, **Conta / Banco** e **Forma de pagamento**, já preenchidos automaticamente para conferência e confirmação rápida em 1 clique — mantendo o bloco recolhido *"Mais opções"* com Centro de custo, Mês de referência (DRE), Observações e Comprovante.

#### **RF-128 — Auto-preenchimento Instantâneo Multi-Campo e Hierarquia de Fontes (`PD-01`, `PD-04`)**
Ao selecionar ou alterar a **Categoria** e/ou **Subcategoria** (assim como ao alternar a aba `Despesa`/`Receita` ou o `Mês de referência`):
- **RF-128.1 (Prioridade 1 — Previsão / Ocorrência em Aberto no Mês):** Havendo uma previsão ou ocorrência em aberto (*Prevista*, *Pendente*, *Parcialmente paga/recebida* ou *Vencida*) compatível no mesmo Perfil Financeiro, Tipo e Mês de referência (`AAAA-MM`), priorizando correspondência exata de Subcategoria, o sistema preenche automaticamente no formulário:
  - **Valor:** saldo restante em aberto (ou valor previsto total caso ainda não tenha pagamento parcial);
  - **Conta / Banco:** a conta prevista naquela previsão (quando definida);
  - **Forma de pagamento:** a forma prevista naquela previsão (quando compatível e ativa na conta; senão mantém a forma padrão da conta);
  - **Centro de custo e Observações:** herda os da previsão caso estejam preenchidos (sem apagar observação recém-digitada pelo usuário);
  - **Mês de referência (Resultado / DRE):** alinha automaticamente com o mês de referência da previsão vinculada para manter consistência contábil;
  - **Modo de Baixa:** quando marcado *"Sim, já paguei / já recebi"*, já deixa a baixa nessa previsão selecionada por padrão.
- **RF-128.2 (Prioridade 2 — Regra de Recorrência ou Último Lançamento Quando Não Houver Previsão no Mês — `PD-01`):** Caso não exista previsão em aberto no mês para aquela Categoria/Subcategoria e a Subcategoria ainda não esteja ocupada no mês:
  - Se houver regra de recorrência ativa compatível ou último lançamento histórico naquela Categoria/Subcategoria, sugerir automaticamente **Valor padrão/último**, **Conta/Banco**, **Forma de pagamento** e **Centro de custo**, identificando claramente a origem da sugestão;
  - Se for a primeira vez que o usuário utiliza aquela combinação sem histórico nem previsão, manter os campos limpos para preenchimento livre.
- **RF-128.3 (Regra de Data no Auto-preenchimento — `PD-04`):** Conforme aprovação de `PD-04`:
  - Em modo **"Sim, já paguei / já recebi"**: manter a **Data do pagamento/recebimento** padrão em **Hoje** (data efetiva no banco), exibindo logo junto ao campo um selo informativo *"Vencimento previsto: DD/MM/AAAA"* com botão 1-clique **`"Usar vencimento"`**;
  - Em modo **"Ainda vou pagar / receber"**: preencher automaticamente o campo de vencimento com a data prevista da ocorrência/previsão (ou dia padrão sugerido pela recorrência).

#### **RF-129 — Liberdade de Ajuste Manual, Pagamento Parcial e Proteção Contra Sobrescrita**
- **RF-129.1 (Ajuste Livre na Baixa):** O usuário pode editar livremente o **Valor**, a **Conta/Banco**, a **Forma de pagamento** e a **Data** mesmo após o auto-preenchimento (ex.: conta de energia prevista em `R$ 150,00` veio `R$ 168,40`).
- **RF-129.2 (Baixa Menor Que o Previsto — Pagamento Parcial vs. Quitação Total):** Se o usuário reduzir manualmente o valor abaixo do saldo restante da previsão, o sistema mantém as duas escolhas claras diretamente no fluxo: **Abater como pagamento parcial** *(mantendo este único lançamento aberto pelo saldo restante)* ou **Quitar totalmente pelo valor pago** *(encerrando com economia/desconto)*.
- **RF-129.3 (Proteção Contra Sobrescrita de Digitação Manual):** Se o usuário já digitou manualmente um novo valor para aquela Categoria/Subcategoria atual, ações secundárias no mesmo formulário (como trocar banco, escolher forma de pagamento, expandir *Mais opções* ou anexar comprovante) **nunca podem** resetar o valor de volta para o sugerido.
- **RF-129.4 (Atalho `"Restaurar valor sugerido"` e Troca de Categoria):** Caso o usuário altere o valor e deseje voltar ao original da previsão/sugestão, exibir atalho discreto **`"Restaurar valor previsto"`**. Somente ao trocar intencionalmente para **outra Categoria, Subcategoria ou Mês de referência**, o sistema recarrega o auto-preenchimento correspondente à nova escolha.

---

### 2.2. Regra de Unicidade de Lançamento por Subcategoria (`RF-130` a `RF-133`)

#### **RF-130 — Unicidade Mensal por Subcategoria no Perfil Financeiro (`PD-02`)**
- **RF-130.1 (Regra de Unicidade — `PD-02`):** Quando um lançamento possuir uma **Subcategoria informada** (diferente de `Geral`), só é permitido existir **no máximo 1 (um) lançamento ativo** (com situação diferente de *Cancelado* e não *Excluído*) para a combinação:
  - **Perfil Financeiro** + **Natureza (`Despesa` ou `Receita`)** + **Subcategoria** + **Mês de referência (`AAAA-MM`)**.
- **RF-130.2 (Abrangência nas Entradas e Saídas):** A mesma regra vale tanto para **Despesas** quanto para **Receitas** (ex.: apenas 1 lançamento mensal por subcategoria como `Salário CLT` ou `Pró-labore`, ou `Moradia · Aluguel` ou `Moradia · Energia Elétrica`), garantindo controle 1-para-1 entre o orçamento/conta prevista e sua execução no mês.
- **RF-130.3 (Renovação Automática a Cada Mês):** Em meses diferentes (`2026-12` vs. `2027-01`) ou perfis financeiros diferentes (`Pessoal` vs. `Empresa`), a mesma Subcategoria pode possuir 1 lançamento independente em cada mês e perfil.

#### **RF-131 — Experiência Guiada ao Encontrar Lançamento Existente na Subcategoria (`PD-02`)**
Quando o usuário selecionar uma Subcategoria que já possui 1 lançamento ativo naquele mês:
- **RF-131.1 (Previsão em Aberto + Baixa Imediata = Liquida o Único Lançamento):**
  - Se o lançamento existente no mês está em aberto (*Previsto*, *Pendente*, *Parcialmente pago/recebido* ou *Vencido*) e o usuário está no modo **"Sim, já paguei / já recebi"**, o formulário executa a **baixa sobre esse único lançamento existente** (preservando exatamente 1 lançamento na subcategoria);
  - Conforme `PD-02(A)`, a opção *"É um lançamento extra"* não deve criar um 2º lançamento separado nessa Subcategoria no mesmo mês.
- **RF-131.2 (Tentativa de Criar 2ª Previsão em Aberto na Mesma Subcategoria):**
  - Se o usuário alternar para **"Ainda vou pagar / receber"** enquanto já existe 1 previsão em aberto naquela Subcategoria/mês, o sistema bloqueia a criação de um segundo lançamento e exibe ações imediatas no próprio card: **`"Dar baixa (Pagar/Receber agora)"`** ou **`"Editar previsão existente"`**.
- **RF-131.3 (Subcategoria Já Integralmente Liquidada no Mês):**
  - Se o único lançamento da Subcategoria no mês já está **integralmente pago/recebido (`Quitado`)**, o formulário exibe imediatamente um **banner claro abaixo da Subcategoria** (*"A subcategoria X já possui lançamento quitado em MM/AAAA — Valor: R$ ... em Conta ..."*), bloqueia o envio duplicado e oferece botões diretos:
    - **`"Ver / Editar lançamento existente"`** (ex.: para ajustar observações ou desfazer pagamento/estornar se lançado errado);
    - Orientação para escolher **outra Subcategoria** (ou `+ Nova subcategoria`) ou lançar na **Categoria raiz (`Geral`)** quando for um gasto extra avulso.
- **RF-131.4 (Suporte Nativo a Pagamento em Múltiplas Vezes):** Caso o usuário pague ou receba uma mesma Subcategoria em 2 ou mais parcelas dentro do mês (ex.: adiantamento e complemento), isso ocorre como **pagamentos parciais sobre o mesmo único lançamento** — mantendo a contagem estrita de 1 lançamento na subcategoria/mês enquanto soma todas as saídas reais no extrato bancário.

#### **RF-132 — Categoria Raiz (`Geral`), Recorrências, Financiamentos e Cartão de Crédito (`PD-03`)**
- **RF-132.1 (Múltiplos Lançamentos na Categoria Raiz `Geral` — `PD-03`):** Lançamentos criados apenas na Categoria pai sem Subcategoria específica (**`Geral`**) continuam aceitando múltiplos lançamentos no mesmo mês para acomodar despesas ou receitas pulverizadas do dia a dia (ex.: múltiplos gastos em `Alimentação · Geral` ou `Transporte · Geral`), salvo se decisão contrária for escolhida em `PD-03`.
- **RF-132.2 (Consistência em Recorrências e Financiamentos):**
  - Não permitir cadastrar ou ativar duas regras recorrentes diferentes nem financiamentos/parcelamentos cujas ocorrências mensais colidam na **mesma Subcategoria dentro de um mesmo mês**;
  - Se o usuário configurar uma recorrência com frequência **Diária, Semanal ou Quinzenal** (mais de 1 ocorrência no mesmo mês), exigir que permaneça na Categoria raiz (`Geral`) ou alertar antes de salvar que a Subcategoria selecionada só comporta 1 lançamento por mês.
- **RF-132.3 (Cartão de Crédito Fora da Trava Mensal):** Compras no cartão de crédito representam transações de fatura (múltiplas compras no mês no mesmo estabelecimento ou subcategoria, liquidadas depois em conjunto na fatura mensal), permanecendo livres para múltiplos registros na mesma Subcategoria dentro da fatura.

#### **RF-133 — Validação na Edição de Lançamentos, Preservação Histórica e Guia `?`**
- **RF-133.1 (Edição Sem Duplicidade):** Ao editar um lançamento existente e alterar sua **Subcategoria**, **Natureza** ou **Mês de referência**, aplicar a mesma regra de unicidade mensal: se já existir outro lançamento ativo ocupando aquela Subcategoria no mês de destino, bloquear com mensagem clara apontando qual lançamento já existe lá. *(Se o lançamento anterior foi Cancelado ou Excluído, a vaga está livre.)*
- **RF-133.2 (Compatibilidade com Dados Históricos):** Registros criados antes da `TASK-014` que eventualmente já possuam mais de 1 lançamento na mesma Subcategoria em um mês passado permanecem integralmente preservados para leitura, extrato, DRE e auditoria sem perda de dados; novas criações ou edições para aquela Subcategoria/mês seguem a regra nova.
- **RF-133.3 (Atualização do Guia `?`):** Atualizar as dicas contextuais `?` no Lançamento Rápido e em Categorias/Subcategorias explicando em linguagem humana o funcionamento do auto-preenchimento guiado e o motivo da regra de 1 lançamento por subcategoria/mês.

---

## 3. Requisitos Não Funcionais (RNF)

- **RNF-081 (Reatividade Sem Travamento e Estabilidade de Foco):** A busca e o auto-preenchimento ao selecionar Categoria ou Subcategoria devem acontecer de forma assíncrona e suave sem bloquear ou perder o foco do cursor caso o usuário já esteja interagindo com outro campo do formulário (`RNF-074`).
- **RNF-082 (Garantia Atômica Anti-Duplicidade):** A regra de unicidade mensal por Subcategoria deve ser garantida de forma atômica no processamento final da operação (protegendo contra duplo clique, abas abertas simultaneamente e condições de corrida), impedindo a criação de dois lançamentos ativos iguais.
- **RNF-083 (Precisão Monetária em Centavos Inteiros):** Todos os valores puxados automaticamente, saldos restantes, pagamentos parciais e comparações Previsto vs. Realizado permanecem operados exclusivamente em centavos inteiros (`BigInt`), sem erros de arredondamento.
- **RNF-084 (Linguagem 100% Humana e Acessibilidade WCAG):** Todos os avisos de unicidade, banners de previsão encontrada, rótulos de origem da sugestão e botões de ação direta devem usar português simples do cotidiano, respeitando contraste WCAG e leitores de tela (`role="status"` / `role="alert"`).

---

## 4. Matriz de Rastreabilidade

| Necessidade do PO (`TASK-014`) | Requisitos Relacionados | Cenários Gherkin |
| :--- | :--- | :--- |
| Escolher Categoria/Subcategoria primeiro e puxar dados automaticamente para baixa | `RF-127`, `RF-128`, `RNF-081` | Cenário 01, Cenário 02 |
| Sugerir valor/conta/forma via recorrência ou último lançamento quando não há previsão | `RF-128.2`, `PD-01` | Cenário 04 |
| Ajustar valor na hora sem sobrescrita e dar baixa parcial/total | `RF-129`, `RNF-083` | Cenário 03, Cenário 07 |
| Permitir apenas 1 lançamento ativo por Subcategoria/mês no perfil financeiro | `RF-130`, `RF-131`, `RNF-082` | Cenário 05, Cenário 06, Cenário 10 |
| Suportar categoria raiz `Geral`, múltiplos meses, recorrências e cartão sem engessar | `RF-132`, `RF-133`, `RNF-084` | Cenário 08, Cenário 09 |

---

## 5. Premissas, Restrições e Fora de Escopo

### 5.1. Premissas
- A estrutura de 2 níveis (**Categoria raiz ➔ Subcategoria**) já implementada na `TASK-008` e a remoção do campo `Descrição` nos lançamentos (`TASK-011` / `TASK-013`) continuam vigentes como base deste fluxo.
- Lançamentos **Cancelados** ou **Excluídos** (`TASK-011`) não ocupam a vaga única mensal da Subcategoria.

### 5.2. Restrições de Negócio
- **Preservação do Previsto Original na Baixa:** Puxar e editar o valor ao dar baixa altera apenas o **Valor efetivamente pago/recebido** naquela liquidação (preservando o **Valor previsto original** no histórico para análise de variação Previsto vs. Realizado), nunca distorcendo orçamentos fechados.
- **Integridade de Dados Antigos:** Nenhum lançamento histórico anterior à `TASK-014` será apagado ou mesclado automaticamente em migração.

### 5.3. Explicitamente Fora de Escopo nesta Tarefa
- Alterações na hierarquia de categorias para mais de 2 níveis (sub-subcategorias).
- Alteração na regra de unicidade para compras no cartão de crédito (que seguem agrupadas por fatura mensal).

---

## 6. Critérios de Aceitação (Gherkin)

### Cenário 01 — Auto-preenchimento Completo ao Selecionar Categoria e Subcategoria com Previsão no Mês
```gherkin
Cenário: Ao escolher Categoria e Subcategoria com previsão em aberto no mês, formulário puxa todos os dados automaticamente para baixa
Dado que o perfil financeiro possui em 12/2026 uma despesa prevista em aberto na categoria "Moradia" e subcategoria "Energia Elétrica" de R$ 245,00, vencimento em 18/12/2026, conta prevista "Itaú", forma de pagamento "Débito Automático" e centro de custo "Casa"
Quando o usuário abre "Novo Lançamento" na aba "Despesa", e seleciona Categoria "Moradia" e Subcategoria "Energia Elétrica" no topo do formulário
Então o sistema deve preencher automaticamente Valor = "R$ 245,00", Conta = "Itaú", Forma de pagamento = "Débito Automático" e Centro de custo = "Casa"
E deve selecionar automaticamente "Dar baixa nesta previsão existente" exibindo o resumo da previsão encontrada
Quando o usuário clica em salvar
Então a previsão existente de "Moradia · Energia Elétrica" deve ser integralmente paga sem criar um segundo lançamento duplicado
```

### Cenário 02 — Regra de Data na Baixa com Vencimento Visível e Atalho 1-Clique (`PD-04`)
```gherkin
Cenário: Baixa mantém data real de pagamento hoje por padrão e oferece atalho para usar o vencimento original
Dado que a conta prevista de "Moradia · Internet" vence em "10/12/2026" e a data atual é "15/12/2026"
Quando o usuário seleciona "Moradia · Internet" no "Novo Lançamento" estando em "Sim, já paguei"
Então o campo "Data do pagamento" deve manter "15/12/2026" (hoje) para refletir corretamente o extrato bancário
E deve exibir ao lado "Vencimento previsto: 10/12/2026" com o botão "Usar vencimento"
Quando o usuário alterna para "Ainda vou pagar"
Então o campo de data deve assumir automaticamente o vencimento previsto "10/12/2026"
```

### Cenário 03 — Ajuste Manual de Valor na Baixa, Proteção Contra Sobrescrita e Restauração
```gherkin
Cenário: Usuário ajusta o valor puxado sem que o sistema o sobrescreva e pode restaurar se desejar
Dado que o sistema auto-preencheu R$ 245,00 ao selecionar "Moradia · Energia Elétrica"
Quando o usuário edita o Valor manualmente para R$ 262,80 e em seguida troca o banco para "Nubank" e a forma para "PIX"
Então o Valor "R$ 262,80" digitado pelo usuário deve permanecer preservado sem voltar para R$ 245,00
E o sistema deve exibir o atalho "Restaurar valor previsto (R$ 245,00)" caso queira reverter
Quando o usuário salva com R$ 262,80
Então a conta é quitada por R$ 262,80 mantendo o Previsto original em R$ 245,00 e registrando a diferença de +R$ 17,80
```

### Cenário 04 — Sugestão por Recorrência ou Último Lançamento Quando Não Há Previsão Aberta no Mês (`PD-01`)
```gherkin
Cenário: Quando não há previsão aberta no mês, sistema sugere valor e conta com base no último lançamento ou recorrência
Dado que não existe previsão aberta para "Transporte · Combustível" em 12/2026, mas o último lançamento pago dessa subcategoria em 11/2026 foi de R$ 200,00 no "Itaú" via "Cartão de Débito"
Quando o usuário seleciona "Transporte · Combustível" em "Novo Lançamento"
Então o sistema deve preencher automaticamente Valor = "R$ 200,00", Conta = "Itaú" e Forma de pagamento = "Cartão de Débito"
E deve exibir indicação clara "Sugerido com base no último lançamento de 11/2026" permitindo livre edição antes de salvar
```

### Cenário 05 — Bloqueio Imediato Quando Subcategoria Já Possui Lançamento Pago no Mês (`PD-02`)
```gherkin
Cenário: Sistema impede segundo lançamento em subcategoria já quitada no mesmo mês e orienta o usuário
Dado que já existe 1 lançamento pago na categoria "Moradia" e subcategoria "Aluguel" referente ao mês 12/2026 (R$ 1.800,00)
Quando o usuário abre "Novo Lançamento" para 12/2026 e seleciona "Moradia · Aluguel"
Então o sistema deve exibir imediatamente um aviso claro informando que "Moradia · Aluguel" já possui lançamento neste mês (R$ 1.800,00 pago)
E deve impedir salvar um segundo lançamento na mesma subcategoria/mês, oferecendo botão direto "Ver / Editar lançamento existente"
```

### Cenário 06 — Bloqueio de Segunda Previsão em Aberto na Mesma Subcategoria / Mês (`PD-02`)
```gherkin
Cenário: Sistema bloqueia criação de segunda previsão na mesma subcategoria oferecendo baixa ou edição da existente
Dado que já existe 1 previsão em aberto de "Receitas · Salário" (R$ 5.000,00) para 12/2026
Quando o usuário abre "Novo Lançamento" em "Receita", seleciona "Receitas · Salário" e marca "Ainda vou receber" tentando criar nova previsão
Então o sistema deve impedir duplicar a previsão na mesma subcategoria/mês
E deve oferecer ações diretas "Registrar recebimento agora" (dando baixa na previsão única) ou "Editar previsão existente"
```

### Cenário 07 — Pagamento em 2 Vezes no Mês Mantendo 1 Único Lançamento na Subcategoria
```gherkin
Cenário: Usuário paga conta da subcategoria em duas parcelas no mês usando pagamento parcial sem violar unicidade
Dado que existe 1 previsão de "Serviços · Contabilidade" de R$ 600,00 para 12/2026
Quando o usuário seleciona "Serviços · Contabilidade" em 05/12/2026, ajusta Valor para R$ 300,00 e escolhe "Abater como pagamento parcial"
Então o lançamento único passa a "Parcialmente pago" com saldo restante de R$ 300,00
Quando em 20/12/2026 o usuário seleciona novamente "Serviços · Contabilidade" em "Novo Lançamento"
Então o sistema deve auto-preencher o saldo restante de "R$ 300,00" para dar baixa complementar no mesmo único lançamento, fechando o mês com 1 lançamento e 2 pagamentos no extrato
```

### Cenário 08 — Categoria Raiz `Geral`, Meses Diferentes e Perfis Financeiros Diferentes (`PD-03`)
```gherkin
Cenário: Unicidade aplica-se por subcategoria dentro de cada mês e perfil, mantendo múltiplos lançamentos livres na categoria raiz Geral
Dado que já existe 1 lançamento pago em 12/2026 na subcategoria "Moradia · Aluguel" no perfil "Pessoal" e 2 lançamentos em "Alimentação · Geral" (sem subcategoria)
Quando o usuário registra um 3º lançamento de "Alimentação · Geral" em 12/2026 no perfil "Pessoal"
Então o sistema deve salvar normalmente pois lançamentos sem subcategoria específica permitem múltiplos registros no mês
Quando o usuário registra "Moradia · Aluguel" para o mês "01/2027" no perfil "Pessoal", ou para "12/2026" no perfil "Empresa"
Então o sistema deve permitir normalmente pois trata-se de outro mês de referência ou outro perfil financeiro
```

### Cenário 09 — Validação na Edição de Lançamento e Conflito em Recorrências / Financiamentos
```gherkin
Cenário: Edição de lançamento e criação de recorrência respeitam a unicidade mensal por subcategoria
Dado que já existe 1 lançamento ativo em "Moradia · Condomínio" no mês 12/2026
Quando o usuário tenta editar outro lançamento de 12/2026 alterando sua subcategoria para "Moradia · Condomínio"
Então o sistema deve bloquear a alteração informando que já existe lançamento para essa subcategoria em 12/2026
E quando o usuário tenta cadastrar uma nova recorrência semanal vinculada à subcategoria "Transporte · Combustível"
Então o sistema deve alertar que recorrências semanais geram múltiplas ocorrências no mesmo mês e orientar deixar a subcategoria em "Geral" ou usar frequência mensal
```

### Cenário 10 — Consistência Contra Duplicidade Simultânea e Clareza Humana (`RNF-082`, `RNF-084`)
```gherkin
Cenário: Tentativa simultânea de criação na mesma subcategoria/mês falha de forma atômica e com mensagem clara
Dado que dois usuários ou abas tentam criar simultaneamente um novo lançamento para "Saúde · Plano de Saúde" no mesmo mês 12/2026
Quando ambas as confirmações são submetidas
Então apenas o primeiro lançamento deve ser gravado com sucesso
E o segundo deve ser recusado atomicamente exibindo mensagem clara em português cotidiano sem jargões técnicos ou códigos crus
```

---

## 7. Decisões Pendentes para o Product Owner (`pending_decisions`)

Para alinharmos exatamente o nível de automação e o rigor da regra de unicidade ao seu uso diário antes da arquitetura e da implementação, submetemos **4 Decisões de Produto**:

1. **PD-01 (TASK-014) — Auto-preenchimento Quando Não Houver Previsão em Aberto no Mês (`RF-128.2`):**
   - *Contexto:* Quando existir uma conta prevista/recorrência em aberto naquele mês, o sistema sempre puxará os dados dela. Mas e se naquele mês você ainda **não** criou previsão para aquela Categoria/Subcategoria?
   - *Opções:*
     - **(A — Recomendada):** Se não houver previsão em aberto no mês, **sugerir automaticamente o Valor, Banco e Forma de pagamento com base na regra recorrente ou no último lançamento realizado** daquela Categoria/Subcategoria (com aviso discreto *"Baseado no último lançamento"*), sempre editável antes de salvar.
     - **(B):** Auto-preencher **somente** quando existir uma previsão/ocorrência em aberto naquele mês; caso contrário, deixar Valor em branco para digitação manual.

2. **PD-02 (TASK-014) — Rigor da Regra "Só Pode Haver 1 Lançamento de Subcategoria" e Lançamento Extra (`RF-130`, `RF-131`):**
   - *Contexto:* Na `TASK-012`, criamos a opção *"É um lançamento extra"* caso aparecesse outro gasto na mesma categoria. Com sua nova regra de **1 lançamento por subcategoria no mês**, precisamos definir se o bloqueio é estrito ou configurável:
   - *Opções:*
     - **(A — Recomendada):** **Unicidade estrita por mês em toda Subcategoria:** dentro de cada mês e perfil financeiro, cada Subcategoria aceita apenas **1 lançamento ativo** (com suporte a vários pagamentos parciais sobre ele). Bloquear criação de 2ª previsão ou "lançamento extra" na mesma Subcategoria/mês, exibindo botões diretos para **dar baixa na previsão**, **complementar pagamento parcial** ou **editar o lançamento do mês**.
     - **(B):** Unicidade padrão em todas as subcategorias, adicionando no cadastro da subcategoria uma opção *"Permitir vários lançamentos no mês"* para casos pontuais.
     - **(C):** Apenas avisar que já existe lançamento no mês, permitindo confirmar um segundo lançamento como exceção manual.

3. **PD-03 (TASK-014) — Tratamento de Categoria Raiz Sem Subcategoria (`Geral`), Recorrências Frequentes e Cartão de Crédito (`RF-132`):**
   - *Contexto:* Gastos do dia a dia às vezes se repetem no mesmo mês (ex.: várias compras de supermercado, Uber, ou compras no cartão de crédito, ou recorrência semanal).
   - *Opções:*
     - **(A — Recomendada):** Aplicar a regra de **1 lançamento por mês exclusivamente quando uma Subcategoria é escolhida**; manter livres múltiplos lançamentos quando o usuário escolher apenas a Categoria raiz (**`Geral`**, sem subcategoria) e nas **Compras no Cartão de Crédito**. Recorrências semanais/quinzenais/diárias orientam uso sem subcategoria (`Geral`).
     - **(B):** Aplicar a trava de 1 lançamento por mês também quando lançado apenas na Categoria raiz (`Geral`).

4. **PD-04 (TASK-014) — Comportamento da Data ao Puxar a Previsão para Baixa (`RF-128.3`):**
   - *Contexto:* Quando você escolhe Categoria/Subcategoria para dar baixa em uma conta prevista (ex.: vencia dia 10/12 e você está pagando hoje dia 15/12):
   - *Opções:*
     - **(A — Recomendada):**
       - Em **"Sim, já paguei / já recebi"**: manter a data do pagamento como **Hoje** (data real da saída/entrada no banco, mantendo o extrato bancário exato), exibindo junto ao campo **`"Vencimento previsto: 10/12/2026"`** com botão 1-clique **`"Usar vencimento"`** (e preservando automaticamente o Mês de referência da previsão no Resultado/DRE);
       - Em **"Ainda vou pagar / receber"**: puxar automaticamente a **data de vencimento** da previsão.
     - **(B):** Mesmo em *"Sim, já paguei"*, preencher automaticamente o campo com a **data de vencimento** da previsão (exigindo alteração manual caso tenha pago em outra data).

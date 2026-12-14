# TASK-011 — Especificação de Requisitos de Produto (Formas de Pagamento por Banco, Autonomia Completa de Edição/Exclusão e Remoção de Descrição nos Lançamentos)

- **ID da Demanda:** TASK-011
- **Natureza:** Evolução Funcional, Governança com Autonomia ao Usuário Principal e Simplificação de Lançamentos
- **Produto:** SaaS de Gestão Financeira Multiempresa / Multicontexto
- **Status:** Aguardando Aprovação do Product Owner (PO)
- **Data:** 2026-12-14
- **Responsável:** Product Analyst
- **Documentos de Referência:**
  - Definição da Demanda: [TASK-011.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-011.md)
  - Diretrizes do Produto: [PROMPT.md](file:///home/capgestec/projetos/Controle_Financeiro/PROMPT.md)
  - Requisitos Anteriores: [TASK-001-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-001-requirements.md) a [TASK-010-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-010-requirements.md)

---

## 1. Mapeamento de Contexto e Auditoria Completa do Produto

### 1.1. Solicitação do Product Owner
O Product Owner definiu três melhorias prioritárias decorrentes do uso cotidiano da plataforma:

1. **Formas de Pagamento Vinculadas ao Banco / Conta:**
   > *"Agora precisa ter como lançar junto com o banco, qual a forma de pagamento usada, levando em consideração as cadastradas para o banco."*
2. **Autonomia Plena de Edição e Exclusão ao Usuário Principal (`OWNER`) Sem Ferir a Integridade:**
   > *"Precisamos dar mais autonomia para o usuário principal, permitindo-o editar/excluir toda e qualquer informação que não esteja vinculada com algum dado que possa ferir o sistema, desde valores a nomenclaturas de cadastros."*
3. **Remoção do Campo `Descrição` nos Lançamentos:**
   > *"Na aba de lançamentos, remova a opção de descrição, pois ela executa a mesma função das categorias."*

---

### 1.2. Diagnóstico Real das Lacunas por Pilar

#### Pilar A — Formas de Pagamento por Conta / Banco (Hoje Inexistente)
- Hoje, ao cadastrar uma conta em **Contas & Bancos**, o usuário informa apenas nome, tipo da conta, instituição, moeda e saldo inicial. Não existe nenhum cadastro de **formas de pagamento** aceitas por aquela conta (como *PIX*, *Cartão de Débito*, *TED / Transferência*, *Boleto*, *Débito Automático*, *Dinheiro em Espécie*).
- Nos fluxos de **Novo Lançamento**, **Editar lançamento**, **Pagar / Receber conta**, **Pagar fatura de cartão** e **Transferências**, o usuário escolhe de qual banco o dinheiro sai ou entra, mas não consegue informar **por qual meio/forma** aquela movimentação ocorreu na conta escolhida, nem filtrar o extrato por forma de pagamento.

#### Pilar B — Auditoria Completa de Autonomia (Edição e Exclusão Segura Entidade por Entidade)
A inspeção integral de todos os cadastros e módulos da plataforma mostrou que, embora o **Proprietário (`OWNER`)** deva ter poder máximo, hoje diversas telas **bloqueiam edições legítimas** (mesmo quando não há movimentação financeira associada) e **não oferecem exclusão definitiva** (forçando o usuário a apenas "Arquivar" ou "Cancelar", o que acumula cadastros errados ou de teste na interface):

| Entidade / Cadastro | O Que Já Permite Hoje | Lacunas Reais Encontradas Hoje | Regra de Autonomia Segura Proposta (`TASK-011`) |
| :--- | :--- | :--- | :--- |
| **1. Contas / Bancos** | Edita nome, instituição, tipo e disponibilidade imediata; arquiva/reativa. | Na tela de edição, **oculta/impede alterar saldo inicial e data inicial** mesmo em conta vazia; **nunca altera moeda**; **não possui botão de Excluir** (só arquivar). | **Editar tudo** (inclusive saldo inicial, data inicial e moeda) enquanto houver **0 movimentações bancárias confirmadas**; **Excluir definitivamente** se tiver 0 movimentações, 0 lançamentos, 0 reservas e 0 cartões vinculados. Com histórico, manter arquivamento e conferência de saldo. |
| **2. Formas de Pagamento da Conta** *(Novo)* | Inexistente hoje. | Inexistente hoje. | Criar, renomear, definir como padrão da conta e inativar sempre; **Excluir definitivamente** se tiver **0 lançamentos/movimentações vinculadas**. |
| **3. Perfis Financeiros** | Edita nome, finalidade, descrição e moeda padrão; arquiva/reativa. | **Não existe exclusão** de perfil financeiro vazio; falta trava clara contra troca de moeda quando já há histórico financeiro. | Editar nome/finalidade/descrição sempre; editar moeda padrão e fuso horário enquanto tiver **0 lançamentos, contas com movimento, cartões, reservas ou ciclos**; **Excluir definitivamente** se estiver vazio e não for o último perfil da organização. |
| **4. Categorias & Subcategorias** | Cria, renomeia, edita classificação DRE/cor/ícone, reordena, move subcategoria, mescla, arquiva e exclui comuns sem vínculos. | Natureza (Receita/Despesa) bloqueada após vínculos; categorias padrão iniciais do sistema bloqueiam exclusão mesmo quando vazias e substituíveis. | Manter edição, mesclagem e exclusão com 0 vínculos; liberar ao `OWNER` editar ou excluir categorias iniciais não essenciais quando sem vínculos (protegendo apenas categorias técnicas indispensáveis a juros/multa de cartão e ajustes automáticos). |
| **5. Centros de Custo** | Cria e edita nome, código, descrição, teto mensal e status ativo/arquivado. | **Não possui opção de Excluir** mesmo quando não usado em nenhum lançamento ou cartão. | Editar todos os campos sempre; **Excluir definitivamente** quando possuir **0 vínculos** em lançamentos, compras no cartão, recorrências e financiamentos. |
| **6. Cartões de Crédito** | Edita nome, emissor, titular, 4 últimos dígitos, limite, datas de fechamento/vencimento, conta padrão e taxas; bloqueia e cancela. | **Não permite alterar moeda** mesmo antes da primeira compra; **não possui Excluir cartão** (só *Cancelar*, que é irreversível e mantém o cartão no histórico). | Editar todos os atributos (inclusive **moeda** se houver 0 compras/faturas fechadas ou pagas); **Excluir definitivamente** se possuir **0 compras e 0 pagamentos/rolagens**. Com compras/pagamentos, manter Bloquear / Cancelar. |
| **7. Compras no Cartão** | Lança compra (inclusive internacional/parcelada), antecipa parcelas, estorna/reembolsa e cancela compra. | **Não possui botão de Editar compra** nem **Excluir compra** quando foi digitada errada em fatura ainda aberta e sem pagamento — obriga a cancelar e relançar, deixando rastro riscado. | Se todas as parcelas estiverem em faturas **abertas e sem pagamento/rolagem**, permitir **Editar** (descrição, categoria, subcategoria, centro de custo, valor, data e parcelas) e **Excluir definitivamente** sem deixar lixo "Cancelado". Com fatura fechada/paga, manter Cancelar / Estornar. |
| **8. Reservas Financeiras** | Cria, edita nome, descrição, conta vinculada, meta, data alvo e aporte mensal; conclui e cancela. | **Não permite editar moeda** mesmo com 0 movimentações; **não possui Excluir reserva** (só Concluir/Cancelar exigindo motivo); cronograma não tem exclusão simples quando não usado. | Editar nome, meta, data, conta vinculada sempre (e **moeda** se 0 movimentações); **Excluir definitivamente** reserva (e cronograma) se tiver **saldo zero e 0 movimentações registradas**. Com movimentações, manter Concluir / Cancelar. |
| **9. Lançamentos (`Despesa` / `Receita`)** | Em aberto: edita valor previsto, fórmula %, conta prevista, categoria, subcategoria, centro de custo, datas, observações e estágio; cancela. | Em aberto: **não permite alterar tipo (`Receita`/`Despesa`) nem moeda**, **não possui Excluir definitivo** (só *Cancelar*, que deixa item riscado na tabela), e lançamentos vindos de recorrência/parcelamento têm fluxo restrito. Após pago: bloqueia correções sem instruir claramente o estorno. | Com **0 pagamentos/recebimentos ativos**: editar **todos os campos** (tipo, moeda, valor, datas, conta, forma de pagamento, categoria, centro de custo, observações) e permitir **Excluir definitivamente** (além de *Cancelar*). Se já pago/recebido: proteger o valor bancário auditável, permitir editar metadados classificatórios e oferecer atalho/instrução direta para **Desfazer pagamento (Estorno)** antes de corrigir valor/banco/data/forma ou excluir. |
| **10. Recorrências & Financiamentos / Parcelamentos** | Recorrência: edita nome, natureza orçamentária, valor, conta, categoria, centro de custo, políticas e data fim; pausa/encerra. Financiamento: antecipa, quita, renegocia e cancela. | **Recorrência:** oculta/bloqueia alteração de frequência, dia de vencimento, data de início, moeda e tipo mesmo sem nenhuma parcela paga, e **não permite Excluir** regra sem uso.<br>**Financiamento:** **não possui edição simples** (ex.: corrigir nome, categoria, centro de custo, conta prevista ou valor antes do 1º pagamento) nem **Excluir definitivamente**. | **Recorrência:** editar parâmetros e metadados; com 0 parcelas pagas, permitir editar frequência/dias/data início/moeda/tipo e **Excluir definitivamente** regra + parcelas abertas.<br>**Financiamento:** permitir **Editar** metadados sempre; com 0 parcelas pagas, permitir editar valor total/parcelas/datas/calendário e **Excluir definitivamente** contrato + parcelas abertas. Com parcelas pagas, manter Encerrar / Renegociar / Cancelar. |
| **11. Transferências entre Contas** | Cria e desfaz transferência por Estorno. | Sem lacuna estrutural de edição; apagar transferência paga feriria o saldo de duas contas simultaneamente. | Manter regra contábil segura: transferências efetivadas no extrato são desfeitas exclusivamente por **Desfazer transferência (Estorno)**, nunca apagadas silenciosamente. |

#### Pilar C — Remoção do Campo `Descrição` nos Lançamentos
- Atualmente, ao abrir **Novo Lançamento** (`Despesa` ou `Receita`) ou **Editar lançamento**, o sistema exige o preenchimento obrigatório do campo **`Descrição`**, logo acima de `Categoria` e `Subcategoria`.
- Na prática de uso relatada pelo PO, como as categorias e subcategorias já identificam o gasto ou entrada (ex.: *Moradia · Aluguel*, *Transporte · Combustível*, *Salário*), ter de digitar `Descrição` repetidamente torna o lançamento mais lento e redundante — além de gerar duplicação visual na tabela de **Lançamentos & Extrato**, que exibe a `Descrição` em cima e a `Categoria · Subcategoria` logo abaixo.
- Ao remover o campo `Descrição` dos formulários de lançamento (`Despesa` e `Receita`), o sistema passa a derivar o título automaticamente pela **Categoria / Subcategoria**, mantendo o campo opcional **`Observações`** em *"Mais opções"* para eventuais detalhes pontuais e preservando 100% dos registros históricos antigos, recorrências, parcelamentos, extratos bancários, relatórios DRE/Fluxo de Caixa e exportações CSV.

---

## 2. Requisitos Funcionais (RF)

> **Convenção de Rastreabilidade:** Os requisitos `RF-117` a `RF-126` dão sequência direta ao catálogo de produto (`TASK-001` a `TASK-010`).

### 2.1. Formas de Pagamento por Conta / Banco (`RF-117` a `RF-119`)

#### **RF-117 — Cadastro e Gestão de Formas de Pagamento Vinculadas a Cada Conta Bancária (`PD-02`)**
Dentro do cadastro e gerenciamento de cada conta em **Contas & Bancos** (com atalho de criação rápida durante lançamentos/pagamentos):
- **RF-117.1 (Lista Própria por Conta):** Cada conta bancária ou carteira possui seu conjunto independente de **Formas de Pagamento** (ex.: `PIX`, `Cartão de Débito`, `TED / Transferência`, `Boleto Bancário`, `Débito Automático`, `Dinheiro em Espécie`, `Cheque` ou nomes personalizados).
- **RF-117.2 (Sugestões Padrão Inteligentes na Criação — `PD-02`):** Ao cadastrar uma nova conta, o sistema pré-sugere automaticamente formas compatíveis com o tipo da conta selecionada (ex.: *Conta Corrente*: PIX, Cartão de Débito, Transferência/TED, Boleto, Débito Automático; *Poupança*: PIX, Transferência; *Carteira Digital*: PIX, Saldo da Carteira; *Dinheiro Físico*: Dinheiro em Espécie; *Investimentos*: Transferência/Resgate), permitindo ao usuário marcar, desmarcar, renomear ou adicionar formas antes mesmo de salvar.
- **RF-117.3 (Operações Completas e Forma Padrão):** Para cada conta, o usuário autorizado pode:
  - Adicionar novas formas personalizadas (evitando nomes duplicados dentro da mesma conta);
  - Renomear uma forma existente;
  - Definir opcionalmente **uma forma padrão** daquela conta (ex.: `PIX` como padrão no Nubank) para agilizar lançamentos;
  - **Ativar / Inativar** formas que já possuem histórico;
  - **Excluir definitivamente** qualquer forma que não possua lançamentos ou movimentações vinculadas.
- **RF-117.4 (Retrocompatibilidade com Contas Já Existentes):** Para contas criadas antes da `TASK-011`, o sistema deve oferecer ação rápida *"Aplicar sugestões padrão"* (ou preencher sugestões iniciais compatíveis sem quebrar lançamentos históricos anteriores sem forma informada).

#### **RF-118 — Seleção Dinâmica da Forma de Pagamento no Lançamento, Edição e Pagamento/Recebimento (`PD-01`, `PD-02`)**
- **RF-118.1 (Vinculação Exclusiva à Conta Selecionada):** Em **Novo Lançamento** (`Despesa` / `Receita`), **Editar lançamento** e **Pagar / Receber conta em aberto**, o campo **`Forma de pagamento`** (ou `Forma de pagamento prevista` quando ainda não pago/recebido) exibe **exclusivamente as formas de pagamento ativas cadastradas para a conta bancária selecionada**.
- **RF-118.2 (Reatividade ao Trocar de Banco):**
  - Se nenhuma conta estiver selecionada (`Definir depois`), o campo fica desabilitado com orientação clara: *"Escolha uma conta / banco primeiro para selecionar a forma de pagamento"*;
  - Ao escolher uma conta, se ela tiver apenas uma forma ativa ou uma marcada como padrão, o sistema a pré-seleciona mantendo troca livre;
  - Ao trocar de banco durante o preenchimento, o campo atualiza imediatamente para a lista do novo banco (redefinindo ou mantendo forma equivalente caso exista, ou voltando à opção neutra/padrão sem apagar os outros campos do formulário).
- **RF-118.3 (Criação Rápida *Inline* de Forma de Pagamento):** Quando a conta selecionada não possuir nenhuma forma ativa (ou não possuir a forma que o usuário precisa na hora), exibir ação **`"+ Nova forma"`** diretamente junto ao seletor (para usuários com permissão de gerenciar contas) permitindo cadastrar na hora e já selecioná-la no lançamento/pagamento.
- **RF-118.4 (Alcance Além dos Lançamentos Avulsos — `PD-01`):** Conforme aprovação de `PD-01`, o seletor de forma de pagamento da conta bancária também fica disponível nos demais fluxos que debitam/creditam uma conta bancária: **Pagamento de Fatura de Cartão**, **Transferências entre Contas**, **Quitação Antecipada de Financiamento** e **Movimentações bancárias de Reservas**.

#### **RF-119 — Exibição, Filtros e Exportação da Forma de Pagamento**
- **RF-119.1 (Exibição Contextual):**
  - Na tabela de **Lançamentos & Extrato**, exibir a forma de pagamento utilizada (ou prevista) junto às informações da conta/banco (e, quando pago/recebido em banco distinto ou com forma distinta da prevista, priorizar a **forma efetivamente usada no pagamento/recebimento**);
  - Na ficha **Detalhes do lançamento** e na aba **Movimentação Bancária Real (Por Conta)**, exibir claramente a conta e a forma de pagamento associada;
  - Lançamentos anteriores à `TASK-011` ou sem forma informada exibem estado neutro limpo (ex.: `"Não informada"`).
- **RF-119.2 (Filtro e Exportação CSV):** Permitir filtrar **Lançamentos & Extrato** por forma de pagamento e incluir a coluna **`Forma_de_Pagamento`** na exportação CSV.

---

### 2.2. Autonomia Completa de Edição e Exclusão Segura ao Usuário Principal (`RF-120` a `RF-123`)

#### **RF-120 — Autonomia Plena de Edição de Valores, Datas, Moedas e Nomenclaturas Sem Ferir Integridade (`PD-03`)**
O sistema deve liberar edição completa na interface e nas regras de negócio para **todas as entidades** conforme a fronteira de integridade:
- **RF-120.1 (Contas / Bancos):** Permitir editar **Nome, Instituição, Tipo da conta, Disponibilidade imediata e Formas de pagamento** a qualquer momento; permitir editar **Saldo inicial, Data do saldo inicial e Moeda** diretamente na tela de edição sempre que a conta possuir **0 movimentações bancárias confirmadas** (e 0 faturas/reservas que dependam da moeda).
- **RF-120.2 (Perfis Financeiros):** Permitir editar **Nome, Finalidade e Descrição** sempre; permitir editar **Moeda padrão e Fuso horário** quando o perfil ainda não possuir histórico financeiro consolidado (ou alertar/bloquear de forma clara caso já existam lançamentos/contas/ciclos vinculados que seriam distorcidos).
- **RF-120.3 (Cartões de Crédito e Compras no Cartão):**
  - **Cartão:** Permitir editar todos os parâmetros do cartão sempre, liberando também a troca de **Moeda** enquanto houver 0 compras e 0 faturas fechadas/pagas;
  - **Compra no Cartão:** Permitir **Editar compra** (estabelecimento/descrição, categoria, subcategoria, centro de custo, valor total, data da compra, quantidade de parcelas e valores das parcelas) sempre que todas as parcelas da compra estiverem exclusivamente em faturas **abertas sem pagamentos nem rolagens**.
- **RF-120.4 (Reservas Financeiras e Cronogramas):** Permitir editar nome, descrição, meta, data alvo, aporte mensal, cronograma e conta vinculada (com compatibilidade de moeda), liberando também a troca de **Moeda** quando a reserva tiver **0 movimentações**.
- **RF-120.5 (Lançamentos Avulsos):** Enquanto o lançamento tiver **0 pagamentos/recebimentos ativos** (e não pertencer a ciclo anual bloqueado sem justificativa), permitir editar **todos os seus dados**: tipo (`Despesa` / `Receita`), moeda, valor previsto (ou regra % sobre receita), vencimento, mês de referência (DRE), conta prevista, forma de pagamento prevista, categoria, subcategoria, centro de custo, estágio (`Conta confirmada` / `Previsão futura`) e observações.
- **RF-120.6 (Recorrências e Financiamentos / Parcelamentos):**
  - **Recorrências:** Permitir editar nomenclatura, categoria, subcategoria, centro de custo, conta, forma de pagamento, natureza orçamentária, valor/regra %, políticas de calendário e data fim (propagando para parcelas futuras em aberto); e quando houver **0 ocorrências liquidadas**, liberar também edição de **tipo (`Receita`/`Despesa`), moeda, frequência, dia padrão e data de início** (regenerando as ocorrências abertas).
  - **Financiamentos / Parcelamentos:** Adicionar ação explícita **"Editar financiamento / parcelamento"** permitindo editar nome, tipo, categoria, subcategoria, centro de custo, conta prevista, forma de pagamento prevista e observações em parcelas abertas; quando houver **0 parcelas pagas/recebidas**, permitir editar também **valor total, quantidade de parcelas, frequência e datas** (recalculando sem dízimas o cronograma aberto).

#### **RF-121 — Exclusão Definitiva e Segura para Qualquer Cadastro Sem Vínculos Críticos (`PD-03`)**
O sistema deve oferecer ação explícita **`Excluir`** (separada de *Arquivar* ou *Cancelar*) para todas as entidades abaixo **exclusivamente quando não houver vínculos financeiros que comprometam saldos, extratos ou auditoria**:
- **Contas / Bancos:** Excluir definitivamente se tiver **0 movimentações no extrato bancário**, **0 lançamentos**, **0 transferências**, **0 conciliações**, **0 reservas vinculadas** e **0 cartões vinculados como conta padrão**.
- **Formas de Pagamento da Conta:** Excluir definitivamente se tiver **0 lançamentos e 0 movimentações** vinculadas.
- **Perfis Financeiros:** Excluir definitivamente se possuir **0 lançamentos, 0 movimentações bancárias, 0 cartões, 0 reservas, 0 recorrências, 0 financiamentos e 0 ciclos anuais** (removendo em conjunto apenas categorias/centros de custo vazios sem uso criados por padrão) e **se houver ao menos outro perfil ativo restante na organização**.
- **Categorias & Subcategorias:** Manter exclusão quando houver **0 subcategorias e 0 vínculos**; permitir ao `OWNER` excluir também categorias iniciais criadas automaticamente no cadastro do perfil que não tenham uso nem sejam categorias técnicas obrigatórias do motor contábil (como encargos de rolagem/ajuste).
- **Centros de Custo:** Excluir definitivamente quando houver **0 lançamentos, 0 compras no cartão, 0 recorrências e 0 financiamentos** vinculados.
- **Cartões de Crédito:** Excluir definitivamente quando houver **0 compras e 0 pagamentos/rolagens** (removendo eventuais faturas vazias abertas criadas automaticamente para aquele cartão).
- **Compras no Cartão:** Excluir definitivamente quando todas as suas parcelas estiverem em faturas **abertas e sem pagamentos/rolagens** (atualizando na hora o total da fatura e o limite disponível do cartão).
- **Reservas Financeiras:** Excluir definitivamente quando o saldo acumulado for **zero** e houver **0 movimentações registradas** na reserva (removendo também eventual cronograma ainda não executado).
- **Lançamentos (`Despesa` / `Receita`):** Excluir definitivamente qualquer lançamento com **0 pagamentos/recebimentos ativos** e **0 movimentações bancárias ligadas** (ex.: criado por erro de digitação), sem gerar registro riscado "Cancelado". *(Caso já exista um lançamento dependente como despesa indexada em %, recalcular ou avisar claramente antes de confirmar.)*
- **Recorrências e Financiamentos / Parcelamentos:** Excluir definitivamente a regra/contrato **e suas parcelas ainda em aberto** quando **nenhuma ocorrência/parcela gerada tiver liquidação ou movimentação bancária ativa**.

#### **RF-122 — Proteção Contábil Clara e Caminho Guiado Quando Houver Vínculos Reais (`PD-03`)**
Para garantir a diretriz *"sem ferir o sistema"*:
- **RF-122.1 (Fronteira Inviolável de Integridade):** Registros que já possuem **movimentações bancárias confirmadas no extrato, transferências efetivadas, faturas fechadas/pagas ou reservas com aportes/resgates** nunca podem ser apagados fisicamente de forma silenciosa nem ter seu valor/moeda passados adulterados por cima do extrato, sob pena de corromper saldos bancários e demonstrativos históricos.
- **RF-122.2 (Bloqueio Educativo + Saída Prática Imediata):** Sempre que o usuário tentar editar um campo protegido ou excluir um cadastro que possui vínculos históricos:
  - Exibir mensagem clara em português cotidiano informando **exatamente qual vínculo impede a ação e quantos registros existem** (ex.: *"Não é possível excluir o banco Itaú porque existem 14 movimentações no extrato e 2 lançamentos em aberto. Você pode Arquivar o banco para tirá-lo do uso diário mantendo o histórico."* ou *"Este lançamento já foi pago em 10/12. Para alterar o valor ou o banco, clique em Desfazer pagamento (Estorno)."*);
  - Apresentar o **botão da alternativa segura** ali mesmo no aviso/modal (**`Arquivar`**, **`Desfazer pagamento (Estorno)`**, **`Conferir saldo`** ou **`Substituir / Mesclar`**).

#### **RF-123 — Privilégio Pleno ao Usuário Principal (`OWNER`) e Confirmação Auditada**
- **RF-123.1 (Acesso Total do `OWNER`):** O usuário com papel **`Proprietário (OWNER)`** possui permissão automática e irrestrita para executar todas as edições e exclusões seguras descritas em `RF-120` e `RF-121` em todos os perfis atuais e futuros da organização, sem necessidade de configuração extra de permissões. *(Gestores/Operadores respeitam as permissões atribuídas pelo Proprietário.)*
- **RF-123.2 (Confirmação Explícita Antes de Excluir):** Toda exclusão definitiva deve abrir confirmação clara informando o nome/valor do registro e avisando que a exclusão é permanente e irreversível (diferenciando claramente de *Arquivar* ou *Cancelar*).
- **RF-123.3 (Auditoria Completa):** Toda edição de valor/data/moeda/nomenclatura e toda exclusão definitiva deve gravar registro imutável na trilha de **Auditoria** com usuário responsável, data/hora e estado anterior/posterior.

---

### 2.3. Remoção do Campo `Descrição` na Aba de Lançamentos (`RF-124` a `RF-126`)

#### **RF-124 — Remoção do Campo `Descrição` no Formulário de Lançamentos e Edição (`PD-04`)**
- **RF-124.1 (Remoção Visual nos Lançamentos `Despesa` e `Receita`):** Nos formulários de **Novo Lançamento** (abas **Despesa** e **Receita**) e **Editar lançamento**, remover integralmente o campo **`Descrição`**, tornando **Categoria** (e opcionalmente **Subcategoria**) a definição principal do que está sendo lançado.
- **RF-124.2 (Ordem Limpa do Formulário):** Ao abrir **Novo Lançamento** em Despesa ou Receita, os campos principais ficam enxutos e diretos:
  1. Valor (`R$`) *(ou regra `%` quando despesa indexada)*;
  2. Categoria e Subcategoria *(com criação rápida `+ Nova`)*;
  3. Situação (`Já foi pago / recebido` vs. `Ainda vou pagar / receber`) + Data;
  4. Conta / Banco de saída/entrada + **Forma de pagamento**;
  5. Bloco recolhido *"Mais opções"* mantendo **`Observações`** (opcional), Centro de custo, Mês de referência (DRE) e Comprovante.
- **RF-124.3 (Escopo Preservado Conforme `PD-04`):** Transferências entre contas/perfis mantêm o campo opcional de descrição/justificativa (obrigatório quando entre perfis diferentes); Compras no Cartão (`Estabelecimento / Descrição`), Financiamentos (`Nome do contrato`) e Recorrências (`Nome identificador`) mantêm seus identificadores próprios caso aprovado em `PD-04(A)`.

#### **RF-125 — Derivação Automática do Rótulo pela Categoria/Subcategoria e Zero Redundância Visual (`PD-04`)**
- **RF-125.1 (Identificação Automática):** Todo lançamento criado sem descrição manual passa a ser identificado automaticamente pela combinação de sua classificação escolhida:
  - Com subcategoria selecionada: **`Nome da Categoria · Nome da Subcategoria`** *(ex.: `Moradia · Energia Elétrica`)*;
  - Sem subcategoria (`Geral`): **`Nome da Categoria`** *(ex.: `Salário`)*.
- **RF-125.2 (Atualização Coerente na Edição):** Ao editar a Categoria ou Subcategoria de um lançamento que não possui descrição manual personalizada (ou cuja descrição foi derivada automaticamente), o rótulo exibido atualiza automaticamente para refletir a nova Categoria/Subcategoria escolhida.
- **RF-125.3 (Fim da Repetição na Tabela e nos Cartões):** Em **Lançamentos & Extrato**, **Painel do Perfil** e **Detalhes do lançamento**, se o título do lançamento corresponder à própria Categoria/Subcategoria, exibir a identificação de forma limpa **sem repetir o mesmo nome duas vezes** na mesma célula, dando destaque às eventuais `Observações`, origem (*Recorrência*, *Parcela X/Y*, *% sobre receita*) e à **Conta / Banco + Forma de pagamento**.
- **RF-125.4 (Busca Abrangente):** A barra de busca textual em **Lançamentos & Extrato** passa a pesquisar simultaneamente por **Nome da Categoria, Nome da Subcategoria, Observações, Nome da Forma de Pagamento e Descrição histórica**, para que o usuário encontre qualquer lançamento digitando o nome da categoria/subcategoria ou observação.

#### **RF-126 — Compatibilidade Retroativa com Histórico, Movimentações Bancárias, Relatórios e Exportação**
- **RF-126.1 (Preservação de Lançamentos Antigos):** Lançamentos já existentes criados antes da `TASK-011` que possuam uma descrição manual diferente da categoria mantêm seu texto original preservado para consulta no histórico e na auditoria (exibindo como título principal acompanhado da Categoria/Subcategoria).
- **RF-126.2 (Extrato Bancário, DRE, Fluxo de Caixa, Alertas e CSV):** Ao liquidar/pagar/receber um lançamento criado sem descrição manual, a **Movimentação Bancária Real**, os **Alertas de contas a vencer**, o **Drill-down do DRE**, o **Fluxo de Caixa** e a **Exportação CSV** passam a exibir automaticamente a identificação limpa derivada da Categoria/Subcategoria (e eventual número de parcela ou observação resumida), sem jamais exibir campos em branco.

---

## 3. Requisitos Não Funcionais (RNF)

- **RNF-076 (Integridade Monetária e Zero Ponto Flutuante):** Todos os cálculos financeiros envolvendo saldos iniciais editáveis, compras no cartão editadas, liquidações por forma de pagamento e estornos continuam executados exclusivamente em centavos inteiros (`BigInt`), sem arredondamentos imprecisos nem sobras de centavos.
- **RNF-077 (Consistência Atômica em Exclusões e Edições):** Toda exclusão definitiva ou edição que afete múltiplos registros relacionados (ex.: exclusão de compra e atualização do limite do cartão; exclusão de lançamento e recálculo de despesa indexada; alteração de saldo inicial e saldo derivado da conta) deve ocorrer de forma atômica (tudo ou nada), sem deixar dados órfãos ou dessincronizados.
- **RNF-078 (Reatividade Instantânea de Formas de Pagamento e Foco Estável):** A troca de conta bancária deve atualizar a lista de formas de pagamento na hora (< 50 ms em memória), e a criação rápida *inline* de conta ou forma de pagamento não pode descartar valores, categorias ou datas já preenchidos no formulário nem interromper a digitação em inputs.
- **RNF-079 (Prevenção a Perda Acidental e Rastreabilidade):** Exclusões definitivas exigem diálogo de confirmação explícito (nunca exclusão silenciosa em 1 clique), mantendo registro imutável de quem excluiu/editou e qual era o estado anterior na trilha de Auditoria.
- **RNF-080 (Linguagem 100% Humana, Acessibilidade WCAG e Guia `?` Atualizado):** Todos os rótulos, confirmações, mensagens de bloqueio de vínculo e o catálogo de ajuda contextual `?` (`TASK-009` / `TASK-010`) devem usar português cotidiano claro, sem termos técnicos ou códigos crus, com contraste adequado e navegação acessível por teclado.

---

## 4. Matriz de Rastreabilidade

| Demanda do PO (`TASK-011`) | Requisitos Relacionados | Cenários Gherkin |
| :--- | :--- | :--- |
| Cadastrar e gerir formas de pagamento por banco/conta | `RF-117`, `RNF-078` | Cenário 01, Cenário 02 |
| Escolher forma de pagamento vinculada ao banco no lançamento/pagamento e filtrar/exportar | `RF-118`, `RF-119`, `RNF-078` | Cenário 03, Cenário 04 |
| Remover campo `Descrição` nos lançamentos mantendo histórico e clareza | `RF-124`, `RF-125`, `RF-126`, `RNF-077` | Cenário 05, Cenário 06 |
| Editar valores, datas, moedas e nomenclaturas sem ferir integridade | `RF-120`, `RNF-076` | Cenário 07, Cenário 09 |
| Excluir definitivamente registros sem vínculos críticos e guiar quando houver vínculos | `RF-121`, `RF-122`, `RNF-077`, `RNF-079` | Cenário 08, Cenário 09 |
| Autonomia plena ao Usuário Principal (`OWNER`), auditoria e guia `?` | `RF-123`, `RNF-079`, `RNF-080` | Cenário 10 |

---

## 5. Premissas, Restrições e Fora de Escopo

### 5.1. Premissas
- Todas as regras anteriores de multi-tenant/perfis, saldos derivados, reservas, parcelamento de cartão em `BigInt`, ciclos anuais e linguagem clara da `TASK-010` permanecem válidas.
- Contas bancárias e lançamentos já existentes em produção serão migrados/compatibilizados de forma não destrutiva: nenhuma conta existente perderá lançamentos e nenhum lançamento antigo ficará sem texto identificável.

### 5.2. Restrições de Negócio
- **Preservação do Razão Bancário:** Nenhuma ação de edição ou exclusão pode alterar ou apagar diretamente movimentações já confirmadas no extrato bancário sem passar pelo fluxo auditável de **Desfazer pagamento (Estorno)** ou **Conferência de saldo (Conciliação)**.
- **Ciclos Anuais Encerrados:** Edições ou exclusões de lançamentos pertencentes a um ano já encerrado continuam exigindo motivo explícito de intervenção em ano encerrado.

### 5.3. Explicitamente Fora de Escopo nesta Tarefa
- Integração bancária automática (*Open Finance* / importação automática de extrato OFX/CSV).
- Emissão de boletos reais ou cobrança PIX bancária via gateway externo — as formas de pagamento são classificatórias para controle gerencial financeiro dentro do SaaS.
- Alterações nas regras de cálculo de câmbio, rolagem de fatura ou sugestão orçamentária anual.

---

## 6. Critérios de Aceitação (Gherkin)

### Cenário 01 — Cadastro e Gestão de Formas de Pagamento por Conta Bancária
```gherkin
Cenário: Usuário cadastra uma nova conta recebendo sugestões padrão e personaliza suas formas de pagamento
Dado que o usuário acessa "Contas & Bancos" como Proprietário (OWNER)
Quando inicia o cadastro de uma conta tipo "Conta Corrente" chamada "Banco Inter"
Então o sistema deve sugerir automaticamente formas compatíveis como "PIX", "Cartão de Débito", "TED / Transferência", "Boleto Bancário" e "Débito Automático"
Quando o usuário desmarca "Boleto Bancário", adiciona uma forma personalizada "Link de Pagamento" e marca "PIX" como forma padrão dessa conta
Então ao salvar a conta "Banco Inter", apenas as formas escolhidas devem ficar vinculadas a ela, com "PIX" destacada como padrão
Quando o usuário cria uma conta tipo "Dinheiro Físico" chamada "Carteira"
Então o sistema deve sugerir apenas "Dinheiro em Espécie" como forma padrão dessa conta
```

### Cenário 02 — Proteção ao Excluir Forma de Pagamento Com Histórico vs. Sem Vínculos
```gherkin
Cenário: Sistema permite excluir forma de pagamento nunca usada e protege forma já utilizada em lançamentos
Dado que a conta "Nubank" possui as formas "PIX" (já usada em 3 despesas pagas) e "Cheque" (0 lançamentos vinculados)
Quando o usuário abre a edição de formas de pagamento do "Nubank" e solicita excluir "Cheque"
Então o sistema deve confirmar e excluir "Cheque" definitivamente
Quando o usuário solicita excluir "PIX"
Então o sistema deve bloquear a exclusão definitiva explicando que existem 3 lançamentos vinculados e oferecer a ação "Inativar" para tirá-la de novos lançamentos preservando o histórico
```

### Cenário 03 — Seleção Dinâmica de Forma de Pagamento Vinculada ao Banco no Lançamento
```gherkin
Cenário: Lançamento Rápido exibe somente as formas de pagamento da conta selecionada e reage à troca de banco
Dado que a conta "Itaú" possui formas ("PIX", "Boleto Bancário") e a conta "Carteira" possui apenas ("Dinheiro em Espécie")
Quando o usuário abre "Novo Lançamento" na aba "Despesa", seleciona a conta "Itaú"
Então o seletor "Forma de pagamento" deve listar exclusivamente "PIX" e "Boleto Bancário"
Quando o usuário altera a conta selecionada para "Carteira"
Então o seletor "Forma de pagamento" deve atualizar imediatamente exibindo exclusivamente "Dinheiro em Espécie", sem apagar valor, categoria ou datas preenchidas
```

### Cenário 04 — Forma de Pagamento no Pagamento Posterior, Criação Inline, Filtro e CSV
```gherkin
Cenário: Usuário paga conta em aberto escolhendo a forma de pagamento da conta e consulta no extrato e CSV
Dado que existe uma despesa em aberto "Energia Elétrica" de R$ 240,00 sem forma de pagamento definida
Quando o usuário clica em "Pagar", escolhe a conta "Nubank" e cria na hora via "+ Nova forma" a opção "Débito Automático" para finalizar o pagamento
Então o pagamento deve ser confirmado gravando "Nubank · Débito Automático" na movimentação bancária e nos detalhes do lançamento
E ao filtrar "Lançamentos & Extrato" por "Débito Automático" ou exportar CSV, a despesa deve aparecer corretamente identificada com essa forma de pagamento
```

### Cenário 05 — Remoção do Campo Descrição nos Lançamentos e Derivação Limpa pela Categoria
```gherkin
Cenário: Novo lançamento e edição funcionam sem campo Descrição usando Categoria e Subcategoria sem repetição visual
Dado que o usuário abre "Novo Lançamento" na aba "Despesa" (ou "Receita")
Quando visualiza os campos do formulário principal
Então não deve existir nenhum campo "Descrição" obrigatório ou visível no formulário
Quando o usuário seleciona Categoria "Alimentação" e Subcategoria "Supermercado", valor R$ 350,00, escolhe conta/forma e salva
Então o lançamento deve ser salvo com sucesso sem exigir descrição manual
E na lista de "Lançamentos & Extrato" deve exibir "Alimentação · Supermercado" de forma limpa, sem repetir o mesmo texto em duplicidade
Quando o usuário deseja anotar um detalhe específico como "Compra da semana"
Então pode preencher opcionalmente o campo "Observações" em "Mais opções"
```

### Cenário 06 — Compatibilidade Retroativa com Histórico, Busca e DRE
```gherkin
Cenário: Lançamentos antigos com descrição própria permanecem íntegros e busca encontra por categoria ou observação
Dado que existem lançamentos históricos criados anteriormente com descrição "Padaria do Zé" (Categoria "Alimentação") e novos lançamentos sem descrição na Categoria "Moradia · Aluguel"
Quando o usuário consulta o extrato, o Drill-down do DRE e realiza uma busca por "Aluguel" ou por "Padaria"
Então os lançamentos antigos continuam exibindo "Padaria do Zé", os novos exibem "Moradia · Aluguel" e a busca retorna ambos corretamente conforme os termos pesquisados
```

### Cenário 07 — Edição Completa pelo OWNER Quando Não Há Movimentações Bancárias / Pagamentos
```gherkin
Cenário: Proprietário corrige saldo inicial de conta vazia, moeda de cartão sem compras, compra em fatura aberta e dados de lançamento em aberto
Dado que o usuário está autenticado como Proprietário (OWNER)
E possui uma conta "Banco X" com 0 movimentações cadastrada por engano com saldo inicial US$ 100,00 em USD
Quando abre "Editar" na conta "Banco X"
Então deve poder alterar livremente saldo inicial, data do saldo inicial e moeda para R$ 500,00 em BRL e salvar
E quando possui um lançamento em aberto nunca pago nem recebido (Receita de R$ 200,00 lançada por erro como Despesa)
Então ao abrir "Editar lançamento" deve poder alterar inclusive tipo (Despesa/Receita), valor, moeda, data, conta, forma de pagamento e categoria
E quando possui uma compra em fatura de cartão ainda aberta e sem pagamentos
Então deve poder clicar em "Editar compra" para corrigir valor, data, categoria ou parcelas diretamente
```

### Cenário 08 — Exclusão Definitiva Segura de Registros Sem Vínculos Críticos
```gherkin
Cenário: Proprietário exclui definitivamente cadastros e lançamentos errados que não possuem movimentações vinculadas
Dado que existem no perfil: uma conta vazia sem movimentações, um centro de custo sem uso, uma reserva com saldo zero e 0 movimentações, um cartão sem compras e um financiamento com 0 parcelas pagas
Quando o Proprietário solicita "Excluir" em qualquer um desses itens e confirma no diálogo explícito
Então o registro deve ser removido definitivamente (sem permanecer na listagem como arquivado ou cancelado)
E no caso de um financiamento ou recorrência sem parcelas pagas, as parcelas em aberto geradas por ele devem ser removidas em conjunto de forma atômica
```

### Cenário 09 — Bloqueio Transparente e Caminho Guiado Quando Houver Vínculos Reais
```gherkin
Cenário: Sistema protege integridade ao impedir edição/exclusão destrutiva em registro com movimentação confirmada
Dado que uma conta "Itaú" já possui 5 movimentações no extrato bancário e uma despesa "Aluguel" já foi integralmente paga
Quando o Proprietário abre a edição da conta "Itaú" ou tenta excluir a despesa "Aluguel" já paga
Então a edição direta de saldo inicial/moeda na conta "Itaú" deve exibir explicação clara indicando que existem movimentações no extrato e direcionar para "Conferir saldo com o banco"
E a tentativa de excluir a despesa "Aluguel" deve informar que ela já possui pagamento ativo no extrato e oferecer ali mesmo o botão "Desfazer pagamento (Estorno)" como caminho seguro
```

### Cenário 10 — Autonomia Plena do OWNER e Registro na Trilha de Auditoria
```gherkin
Cenário: Toda edição relevante e exclusão definitiva executada pelo OWNER gera registro auditável
Dado que o Proprietário (OWNER) edita o valor total de um financiamento sem parcelas pagas e exclui um centro de custo sem vínculos
Quando a operação é confirmada
Então o sistema deve concluir imediatamente sem bloquear por permissões secundárias
E deve registrar eventos na tela de "Auditoria" contendo usuário, data/hora e resumo dos valores anteriores e removidos
```

---

## 7. Decisões Pendentes para o Product Owner (`pending_decisions`)

Submetemos **4 Decisões de Produto** com nossas recomendações fundamentadas para sua aprovação antes do desenho da arquitetura e das telas:

1. **PD-01 (TASK-011) — Alcance das Formas de Pagamento nas Operações Bancárias (`RF-118`):**
   - *Contexto:* As formas de pagamento da conta bancária certamente estarão nos **Lançamentos (`Despesa`/`Receita`)** e no **Pagamento/Recebimento de contas em aberto**. Porém, **Pagamento de Fatura de Cartão**, **Transferências entre contas**, **Quitação Antecipada de Financiamentos** e **Aportes/Pagamentos bancários em Reservas** também movimentam dinheiro em uma conta bancária.
   - *Opções:*
     - **(A — Recomendada):** Disponibilizar a seleção da forma de pagamento da conta escolhida nos **Lançamentos (`Despesa`/`Receita`), Pagamentos/Recebimentos de contas, Pagamento de Fatura de Cartão, Transferências e Movimentações bancárias de Reserva/Financiamento** (como opcional nos fluxos complementares para não burocratizar).
     - **(B):** Disponibilizar **apenas nos Lançamentos (`Despesa`/`Receita`) e no Pagamento/Recebimento de contas em aberto**, deixando Fatura de Cartão, Transferências e Reservas sem seleção de forma de pagamento.

2. **PD-02 (TASK-011) — Sugestões Automáticas e Obrigatoriedade da Forma de Pagamento (`RF-117`, `RF-118`):**
   - *Contexto:* Precisamos definir como novas contas nascem e se a escolha da forma de pagamento no lançamento/pagamento deve ser obrigatória ou opcional.
   - *Opções:*
     - **(A — Recomendada):** Ao criar uma conta, já vir com **sugestões padrão inteligentes marcadas pelo tipo da conta** (ex.: Conta Corrente ➔ *PIX, Cartão de Débito, TED/Transferência, Boleto, Débito Automático*; Dinheiro ➔ *Dinheiro em Espécie*), editáveis livremente. Ao lançar algo **Já pago/recebido** (ou ao clicar em *Pagar/Receber* uma conta aberta), se a conta tiver formas ativas, pré-selecionar a forma padrão (ou exigir seleção quando não houver padrão definido, oferecendo `+ Nova forma` inline); em contas **Ainda vou pagar**, deixar opcional (`"Definir no pagamento"`).
     - **(B):** Conta nasce vazia (usuário cadastra manualmente suas formas) e a seleção da forma de pagamento no lançamento/pagamento é sempre opcional.

3. **PD-03 (TASK-011) — Fronteira entre Exclusão Definitiva Segura vs. Cancelamento/Arquivamento (`RF-120` a `RF-123`):**
   - *Contexto:* Para atender seu pedido de dar autonomia máxima ao `OWNER` sem ferir saldos ou relatórios já consolidados, definimos exatamente o que pode ser **apagado definitivamente** vs. o que passa por **Estorno / Arquivamento**.
   - *Opções:*
     - **(A — Recomendada):** Liberar **Edição completa e Exclusão definitiva** para **todo registro sem movimentação bancária ou fatura fechada/paga** (Contas vazias, Formas sem uso, Centros de Custo sem uso, Cartões sem compras, Compras em fatura aberta sem pagamento, Reservas zeradas sem movimentações, Perfis vazios, Lançamentos nunca pagos, Recorrências/Financiamentos sem parcelas pagas). Quando **já houver movimentação financeira efetiva**, proteger o extrato e oferecer na hora **Desfazer pagamento (Estorno)** ou **Arquivar/Inativar**.
     - **(B):** Liberar exclusão definitiva apenas para cadastros (Contas, Cartões, Centros de Custo, Reservas), mantendo Lançamentos e Financiamentos somente com *Cancelar* (sem exclusão física).

4. **PD-04 (TASK-011) — Escopo Exato da Remoção do Campo `Descrição` (`RF-124` a `RF-126`):**
   - *Contexto:* Você pediu: *"Na aba de lançamentos, remova a opção de descrição, pois ela executa a mesma função das categorias."*
   - *Opções:*
     - **(A — Recomendada):** Remover o campo **`Descrição`** exclusivamente nos formulários de **Novo Lançamento (`Despesa`/`Receita`)** e **Editar lançamento**, gerando o título automaticamente pela **Categoria / Subcategoria** (e preservando `Observações` opcional em *Mais opções* + descrições antigas do histórico). Manter o campo identificador onde ele não repete a categoria: **Compras no Cartão** (nome da loja/estabelecimento), **Financiamentos** (nome do contrato), **Recorrências** (nome da conta fixa) e **Transferências entre perfis** (justificativa).
     - **(B):** Remover `Descrição` também de **Recorrências** e **Compras no Cartão**, passando esses módulos a usarem apenas Categoria e Subcategoria.

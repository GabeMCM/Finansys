# TASK-002 — Especificação de Requisitos de Produto (Etapa 3: Recorrências e Ciclos Financeiros Anuais)

- **ID da Demanda:** TASK-002
- **Etapa do Roadmap:** Etapa 3 — Planejamento Financeiro (Recorrências, Ocorrências Idempotentes, Ciclos Anuais, Compromissos Limitados e Simulações)
- **Produto:** SaaS de Gestão Financeira Multiempresa / Multicontexto
- **Status:** Aguardando Aprovação do Product Owner (PO)
- **Data:** 2026-11-27
- **Responsável:** Product Analyst
- **Documentos de Referência:**
  - Diretrizes do Produto: [PROMPT.md](file:///home/capgestec/projetos/Controle_Financeiro/PROMPT.md) (§6 e §7)
  - Especificação Funcional: [Especificação-do-projeto.md](file:///home/capgestec/projetos/Controle_Financeiro/Especificação-do-projeto.md) (§6, §7 e §10)
  - Especificação Geral & Marco 1: [TASK-001-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-001-requirements.md)
  - Entrega do Marco 1: [TASK-001.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/completed/TASK-001.md)
  - Definição da Demanda: [TASK-002.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-002.md)

---

## 1. Mapeamento de Contexto

### 1.1. Contexto Atual e Problema de Negócio Central
Com a conclusão do Marco 1 (Etapas 1 e 2), a plataforma já opera com isolamento multi-tenant rigoroso, autenticação própria, múltiplos contextos financeiros independentes, categorias por contexto, contas financeiras com saldo derivado, movimentações com preservação independente de `Planejado vs. Realizado`, transferências neutras, conciliação auditável, trilha de auditoria e suporte nativo multimoeda.

Entretanto, para substituir efetivamente as planilhas financeiras independentes no cotidiano e no médio/longo prazo, o usuário ainda enfrenta uma lacuna crítica de **previsibilidade contínua e gestão plurianual**:
1. **Lançamento manual repetitivo:** Receitas e despesas frequentes (salário, aluguel, energia, internet, assinaturas, impostos anuais) exigem digitação manual todo mês, aumentando o risco de esquecimento ou de quebra de continuidade;
2. **Risco de corrupção histórica ao reajustar contratos:** Em planilhas ou ferramentas simples, alterar o valor de uma despesa recorrente após um reajuste acaba sobrescrevendo valores planejados ou pagos de meses passados;
3. **Armadilhas de calendário civil:** Contas com vencimento nos dias 29, 30 ou 31 frequentemente falham em meses mais curtos (como fevereiro ou abril) ou sofrem deslocamento permanente de dia ("deriva de data") nos meses subsequentes;
4. **Orçamentos anuais ingênuos baseados em média simples:** Na virada do ano, ferramentas simplistas dividem impostos anuais (como IPTU) em médias mensais fictícias, ignoram reajustes salariais recentes ao fazer média do ano inteiro ou recriam parcelas de financiamentos que já estão prestes a terminar;
5. **Falta de isolamento para testar cenários:** Usuários que desejam simular mudanças de vida ou de negócio (ex.: mudança de aluguel, contratação, novo financiamento ou aumento salarial) acabam editando a própria planilha oficial e perdendo a linha de base original.

A **Etapa 3** resolve essas dores ao entregar o **Motor de Recorrências com Ocorrências Idempotentes**, a **Gestão de Ciclos Financeiros Anuais com Sugestões Explicáveis e Revisão Assistida**, os **Compromissos Limitados com Travessia entre Anos** e o **Simulador What-If Isolado**.

### 1.2. Usuários-Alvo e Personas

| Persona | Papel no Contexto | Objetivos na Etapa 3 |
| :--- | :--- | :--- |
| **Proprietário / Titular** | Controle integral da organização e seus contextos | Cadastrar regras recorrentes e financiamentos, conduzir o fechamento anual, revisar/confirmar o orçamento do próximo ano, realizar intervenções excepcionais auditáveis em ciclos fechados e simular cenários futuros. |
| **Gestor Financeiro** | Administração dos contextos financeiros autorizados | Criar e editar regras de recorrência, gerenciar compromissos limitados (incluindo antecipações/renegociações), preparar a revisão de fechamento anual e confirmar novos ciclos nos contextos permitidos. |
| **Operador Financeiro** | Execução operacional diária nos contextos autorizados | Consultar ocorrências previstas/pendentes geradas pelo motor e liquidar vencimentos do mês, sem permissão para encerrar ciclos anuais ou alterar ciclos já fechados. |
| **Visualizador / Auditor** | Acompanhamento e conferência (somente leitura) | Consultar séries recorrentes, projeções mensais/anuais, comparativo Planejado vs. Realizado entre ciclos, compromissos vigentes e memória explicável das sugestões, sem poder editar dados. |

### 1.3. Dores Atuais Endereçadas
- Retrabalho mensal para lançar contas fixas, variáveis e impostos periódicos.
- Duplicidade acidental de lançamentos futuros quando o usuário ou uma rotina reprocessa um período.
- Descaracterização do histórico financeiro ao corrigir ou reajustar uma série recorrente.
- Distorção do orçamento do ano seguinte por aplicação indiscriminada de média simples sobre contas de naturezas distintas (salário reajustado, IPTU anual, receita sazonal, financiamento prestes a terminar).
- Perda de rastreabilidade de financiamentos e contratos parcelados na virada de dezembro para janeiro.
- Impossibilidade de simular impactos de decisões futuras sem contaminar o planejamento oficial.

### 1.4. Objetivos da Entrega (Etapa 3)
1. Separar claramente **Regras de Recorrência** (modelo) de **Ocorrências Financeiras** (lançamentos previstos/pendentes individuais), garantindo geração **idempotente** e respeito absoluto às regras de **calendário civil**.
2. Prover **edição granular em 3 escopos** (`Apenas esta ocorrência`, `Esta e as próximas`, `Toda a regra`) sem jamais sobrescrever ou alterar movimentações já realizadas.
3. Organizar o planejamento ordinário de cada contexto em **Ciclos Financeiros Anuais** independentes, com **preservação histórica imutável** após o fechamento.
4. Disponibilizar um **Motor de Fechamento e Sugestões Orçamentárias Explicáveis** que respeite a natureza de cada conta e exija **revisão interativa e confirmação explícita** do usuário para criar o novo ciclo.
5. Garantir continuidade natural de **Compromissos Limitados** (financiamentos, empréstimos, contratos e seguros) através de múltiplos anos, incluindo suporte a **antecipação, quitação e renegociação**.
6. Oferecer **Visão de Projeções (Mensal e Anual)** e **Simulações What-If** completamente isoladas do planejamento oficial e dos saldos reais.

### 1.5. Jornadas Principais de Uso
1. **Configuração de Recorrências:** O usuário cadastra suas receitas e despesas recorrentes (ex.: Salário como `Fixa Contratual`, Energia como `Variável Contínua`, IPTU como `Anual / Periódica`, Bônus de fim de ano como `Sazonal`), define frequência e política para dias 29/30/31, e o sistema materializa de forma idempotente as ocorrências previstas no horizonte do ciclo ativo.
2. **Manutenção e Reajuste de Série:** Quando o valor da internet sobe a partir de março, o usuário edita a ocorrência de março escolhendo `"Esta e as próximas"`. Os pagamentos realizados de janeiro e fevereiro permanecem intactos, enquanto março a dezembro são atualizados sem duplicações.
3. **Acompanhamento de Desvios:** Ao pagar R$ 245,00 por três meses seguidos em uma conta de energia planejada em R$ 200,00, o sistema sinaliza o desvio recorrente e sugere atualizar as próximas previsões, aguardando confirmação.
4. **Controle de Compromissos Multianuais:** Em novembro/2026, o usuário registra um financiamento de veículo em 24 parcelas mensais. As 2 primeiras parcelas compõem 2026, as 12 seguintes compõem 2027 e as 10 últimas compõem 2028, atravessando os fechamentos anuais sem recriação artificial.
5. **Fechamento e Revisão do Próximo Ciclo Anual:** Ao encerrar 2026, o sistema consolida planejado vs. realizado, calcula sugestões explicáveis para 2027 conforme a natureza de cada conta, apresenta a tela de revisão para ajustes manuais e justificativas e, somente após confirmação explícita do usuário autorizado, congela 2026 e cria o ciclo 2027.
6. **Simulação What-If:** Antes de assinar um novo contrato de aluguel ou assumir um empréstimo, o usuário cria uma simulação sobre o ciclo ativo, avalia mês a mês o saldo projetado comparando "Oficial vs. Simulado" e descarta ou efetiva somente se decidir seguir em frente.

---

## 2. Requisitos Funcionais (RF)

> **Convenção de Rastreabilidade:** Os identificadores `RF-022` a `RF-035` correspondem diretamente aos módulos de **Recorrências** e **Ciclos Anuais / Compromissos / Simulações** estabelecidos na especificação geral do produto ([TASK-001-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-001-requirements.md)), detalhados aqui em regras verificáveis para a Etapa 3.

### 2.1. Módulo 3 — Motor de Recorrências e Ocorrências Idempotentes (`RF-022` a `RF-026`)

#### **RF-022 — Cadastro e Ciclo de Vida de Regras de Recorrência**
O sistema deve permitir criar, consultar, editar, pausar, reativar e encerrar regras de recorrência de forma desacoplada dos lançamentos financeiros individuais, por contexto financeiro.
- **RF-022.1 (Atributos da Regra):** Cada regra de recorrência deve contemplar:
  - Descrição clara;
  - Tipo da operação (`Receita`, `Despesa` ou, quando aplicável após integração com reservas, `Aporte Programado em Reserva`);
  - Natureza orçamentária da conta para orientação de planejamento anual: `Variável Contínua`, `Fixa Contratual`, `Anual / Periódica Específica` ou `Sazonal`;
  - Valor padrão e moeda (suportando multimoeda do produto);
  - Frequência e parâmetros de periodicidade;
  - Data inicial de vigência e data final opcional;
  - Dia de vencimento (ou referência periódica);
  - Política de ajuste de calendário civil para meses curtos e fins de semana;
  - Contexto financeiro, Conta financeira relacionada opcional, Categoria e Subcategoria opcional;
  - Observações opcionais e Situação (`Ativa`, `Pausada`, `Encerrada`).
- **RF-022.2 (Separação Estrutural):** A regra atua como modelo gerador e referência orçamentária; as movimentações financeiras ocorrem exclusivamente sobre as **ocorrências geradas** vinculadas à regra.
- **RF-022.3 (Pausa e Encerramento):**
  - **Pausar regra:** Impede a geração de novas ocorrências futuras a partir da pausa, preservando integralmente ocorrências já realizadas/liquidadas e permitindo ao usuário escolher se deseja cancelar/remover ocorrências futuras ainda não liquidadas (`Previsto`/`Pendente`).
  - **Encerrar regra:** Define data de término efetivo e encerra definitivamente a regra (`Encerrada`), preservando todo o histórico realizado/cancelado anterior à data de encerramento.

#### **RF-023 — Frequências Suportadas e Tratamento Rigoroso de Calendário Civil**
O sistema deve calcular corretamente todas as datas de vencimento e competência respeitando o calendário civil real sem deslocamento por fuso horário.
- **RF-023.1 (Frequências Suportadas):**
  - `Diária`;
  - `Semanal` (a cada 7 dias ou dia fixo da semana);
  - `Quinzenal` *(ver Decisão Pendente `PD-02` sobre definição entre 14 dias corridos vs. 2x ao mês em dias fixos)*;
  - `Mensal`;
  - `Bimestral` (a cada 2 meses);
  - `Trimestral` (a cada 3 meses);
  - `Semestral` (a cada 6 meses);
  - `Anual`;
  - `Personalizada` (intervalo configurável a cada `N` dias, `N` semanas ou `N` meses).
- **RF-023.2 (Tratamento de Dias 29, 30, 31 e Anos Bissextos):**
  - Em frequências baseadas em mês (`Mensal`, `Bimestral`, `Trimestral`, `Semestral`, `Anual`, `Personalizada em meses`), quando o dia de vencimento configurado for `29`, `30` ou `31` e o mês-alvo não possuir esse dia (ex.: fevereiro com 28 dias, fevereiro de ano bissexto com 29 dias, ou abril/junho/setembro/novembro com 30 dias), o sistema deve aplicar a política configurada na regra:
    1. **Último dia corrido do mês:** ex.: vencimento nominal dia 31 ajusta para `28/02` (ou `29/02` em ano bissexto) e `30/04`;
    2. **Último dia útil (segunda a sexta) do mês:** se o dia ajustado ou último dia cair em sábado ou domingo, antecipa para a sexta-feira útil imediatamente anterior *(ver `PD-01` para ajuste opcional em fins de semana nos demais dias)*.
- **RF-023.3 (Proibição de Deriva de Data / *No Date Drift*):** O cálculo da data de cada ocorrência deve partir sempre do **dia de vencimento nominal cadastrado na regra** combinado ao mês/ano-alvo, jamais somando dias sobre a ocorrência ajustada anterior. Exemplo obrigatório: uma regra mensal com dia nominal `31` gera `31/01/2026`, `28/02/2026` e obrigatoriamente retorna a `31/03/2026` (nunca `28/03/2026`). Da mesma forma, uma regra anual em `29/02/2024` (bissexto) gera `28/02/2025`, `28/02/2026`, `28/02/2027` e retorna a `29/02/2028`.
- **RF-023.4 (Competência da Ocorrência):** Cada ocorrência gerada deve registrar explicitamente sua **data de vencimento** e sua **data de competência** no calendário civil (`AAAA-MM-DD`), preservando a integridade do mês de referência mesmo quando o dia útil for ajustado na virada de mês.

#### **RF-024 — Geração Idempotente de Ocorrências Financeiras**
O sistema deve materializar ocorrências financeiras individuais dentro do horizonte de planejamento configurado de forma estritamente idempotente.
- **RF-024.1 (Horizonte de Materialização):** Para cada regra `Ativa`, o sistema deve gerar as ocorrências dentro do ciclo anual `Ativo` vigente e de eventual ciclo futuro já confirmado (`Em Planejamento` confirmado / ativo), respeitando a data inicial e a data final opcional da regra.
- **RF-024.2 (Garantia de Idempotência):** Cada ocorrência prevista derivada de uma regra deve possuir identidade única por período/sequência dentro daquela regra. Reexecutar o motor de geração (manualmente, ao editar/reativar regra, ao abrir um novo ciclo ou por retentativa automática) **jamais deve criar lançamentos duplicados** para um período já gerado.
- **RF-024.3 (Respeito a Ocorrências Já Tratadas pelo Usuário):** Caso uma ocorrência já gerada para determinado período tenha sido liquidada (`Realizado`, `Parcialmente realizado`), editada individualmente (`Apenas esta ocorrência`) ou `Cancelado` pelo usuário, uma nova execução do motor de geração para o mesmo período **não deve** gerar uma nova ocorrência paralela nem reverter as alterações realizadas pelo usuário naquela ocorrência.
- **RF-024.4 (Situação Inicial e Janela Operacional):** As ocorrências futuras geradas pelo motor devem nascer como `Previsto` (visíveis no planejamento anual e nas projeções de fluxo de caixa) e evoluir para `Pendente` dentro da janela operacional configurada *(ver `PD-03`)* ou por confirmação do usuário, preservando sempre o `Valor Planejado` original quando liquidadas.

#### **RF-025 — Edição Granular de Ocorrências com 3 Escopos e Proteção ao Histórico Realizado**
Ao editar uma ocorrência vinculada a uma regra de recorrência (valor planejado, descrição, data de vencimento, categoria, subcategoria ou conta prevista), o usuário deve escolher explicitamente entre três escopos de aplicação:
- **RF-025.1 (Escopo 1 — `Apenas esta ocorrência`):**
  - Altera exclusivamente a ocorrência selecionada (sinalizando-a visualmente como ajuste pontual / exceção da série);
  - Não altera o valor padrão da regra nem as ocorrências passadas ou futuras;
  - Se a ocorrência já estiver `Realizado` ou `Parcialmente realizado`, não permite alterar o valor já liquidado nem apagar a liquidação (correções financeiras em valor pago continuam exigindo estorno ou ajuste auditável conforme `RF-016`), permitindo apenas edição de metadados permitidos ou ajuste limitado ao saldo ainda não liquidado conforme regra do núcleo financeiro.
- **RF-025.2 (Escopo 2 — `Esta e as próximas`):**
  - Aplica as alterações à ocorrência selecionada (desde que ainda não esteja integralmente `Realizado` ou `Cancelado`) e a todas as ocorrências futuras cronologicamente posteriores à ocorrência selecionada que ainda estejam em aberto não liquidadas (`Previsto` ou `Pendente`);
  - Atualiza os atributos correspondentes da regra de recorrência para futuras gerações no horizonte;
  - **Jamais altera ou sobrescreve** ocorrências anteriores à data selecionada ou qualquer ocorrência que já possua estado `Realizado`, `Parcialmente realizado` ou `Cancelado`;
  - Quando houver ocorrências futuras já personalizadas manualmente antes desta operação, aplica política transparente ao usuário *(ver `PD-07`)*.
- **RF-025.3 (Escopo 3 — `Toda a regra`):**
  - Atualiza os atributos da regra de recorrência de forma global e propaga para as ocorrências vinculadas ainda não liquidadas (`Previsto` ou `Pendente`);
  - **Regra inegociável:** Toda e qualquer movimentação ou ocorrência que já esteja `Realizado` ou `Parcialmente realizado` (incluindo seus valores planejados históricos associados à liquidação, datas originais e registros bancários) **deve ser integralmente preservada sem qualquer sobrescrita**.
- **RF-025.4 (Auditoria de Edição em Escopo):** Edições nos escopos `"Esta e as próximas"` e `"Toda a regra"` devem registrar entrada na trilha de auditoria informando o escopo escolhido, os valores anteriores e posteriores da regra e a quantidade de ocorrências futuras afetadas.

#### **RF-026 — Sinalização Explicável de Desvio Recorrente**
O sistema deve monitorar continuamente o comportamento realizado frente ao planejado das regras de recorrência.
- **RF-026.1 (Detecção de Desvio Persistente):** Quando uma regra de recorrência acumular desvios consecutivos relevantes entre o `Valor Realizado` e o `Valor Planejado` padrão (conforme critério definido em `PD-06`, ex.: 3 ocorrências consecutivas com variação igual ou superior a 10%), o sistema deve emitir um **aviso informativo e explicável** sugerindo a revisão do valor padrão para as ocorrências futuras.
- **RF-026.2 (Alteração Condicionada à Confirmação):** O sistema **nunca** deve alterar o valor padrão da regra nem as ocorrências futuras automaticamente sem confirmação expressa do usuário. Ao confirmar a sugestão, aplicam-se integralmente as proteções do escopo `"Esta e as próximas"`, mantendo intacto todo o histórico realizado anterior.

---

### 2.2. Módulo 4A — Ciclos Financeiros Anuais, Fechamento e Motor de Sugestões (`RF-027` a `RF-031`)

#### **RF-027 — Gestão de Ciclos Financeiros Anuais por Contexto**
Cada contexto financeiro deve organizar seu planejamento financeiro ordinário em ciclos anuais independentes (ex.: `2026`, `2027`, `2028`).
- **RF-027.1 (Estrutura do Ciclo Anual):** Cada ciclo anual deve possuir:
  - Contexto financeiro proprietário e Ano de referência (único por ano e contexto);
  - Data inicial e data final (padrão civil de `01/01/AAAA` a `31/12/AAAA`);
  - Situação do ciclo: `Em Planejamento`, `Ativo` ou `Fechado`;
  - Planejamento mensal (janeiro a dezembro) de receitas e despesas por categoria, regra de recorrência e itens planejados manuais;
  - Compromissos limitados vigentes distribuídos nos respectivos meses do ano;
  - Projeção de destinações/reservas planejadas;
  - Visão contínua de `Planejado vs. Realizado` acumulada e mês a mês;
  - Relatório e retrato consolidado de fechamento (quando encerrado).
- **RF-027.2 (Consultas Multiano):** O usuário deve poder navegar livremente entre ciclos `Fechado`, `Ativo` e `Em Planejamento` do contexto para consultar o histórico de anos anteriores e comparar desempenho entre ciclos sem qualquer perda de dados.
- **RF-027.3 (Criação Direta de Ciclo Inicial):** Para contextos recém-criados ou anos iniciais sem ciclo anterior encerrado, o usuário autorizado deve poder criar e ativar o primeiro ciclo anual diretamente (a partir das regras de recorrência, compromissos já cadastrados e lançamentos manuais previstos).

#### **RF-028 — Preservação Histórica e Imutabilidade em Ciclos Fechados**
O fechamento de um ciclo anual é um marco contábil e gerencial dentro do contexto financeiro.
- **RF-028.1 (Congelamento de Histórico):** Ao confirmar o fechamento de um ciclo anual (`Fechado`), o sistema deve preservar integralmente e congelar contra alterações ordinárias:
  - Todos os valores originalmente planejados de receitas, despesas e metas do ciclo;
  - Todos os valores realizados e datas originais de competência, vencimento e liquidação;
  - Compromissos já liquidados e ocorrências concluídas;
  - O retrato consolidado (snapshot) do relatório de fechamento anual.
- **RF-028.2 (Bloqueio Ordinário e Correção Excepcional Auditada):**
  - Após o fechamento do ciclo, usuários comuns (Operador, Visualizador e Gestor sem permissão especial) ficam impedidos de criar, alterar, estornar ou cancelar lançamentos e planejamentos pertencentes àquele ciclo fechado;
  - Correções excepcionais em ciclos fechados somente podem ser executadas por usuário com **permissão explícita elevada para intervenção em ciclo fechado** (ex.: Proprietário ou papel autorizado), exigindo preenchimento obrigatório de **justificativa**;
  - Toda intervenção excepcional em ciclo fechado gera registro obrigatório na trilha de auditoria imutável contendo autor, data/hora, justificativa, registro alterado e valores antes/depois, além de sinalizar no relatório do ciclo que houve ajuste posterior ao fechamento (preservando o retrato original de fechamento comparável).
- **RF-028.3 (Pendências na Virada do Ano):** O sistema deve tratar de forma transparente eventuais obrigações do fim do ciclo que ainda estejam `Pendente` ou `Atrasada` no momento do fechamento *(ver `PD-05`)*.

#### **RF-029 — Análise e Consolidação de Fechamento Anual**
Ao iniciar o procedimento de fechamento de um ciclo anual `Ativo`, o sistema deve analisar todas as movimentações, regras de recorrência, compromissos e categorias do período.
- **RF-029.1 (Métricas por Conta/Regra/Categoria):** Para cada conta recorrente a pagar ou receber (bem como categorias com lançamentos relevantes não vinculados a regras), o sistema deve calcular e apresentar:
  - Valor originalmente projetado para o ciclo;
  - Total efetivamente realizado no ciclo;
  - Média mensal realizada (calculada conforme base ativa explicável — ver `PD-06`);
  - Quantidade de ocorrências previstas vs. realizadas vs. canceladas;
  - Diferença absoluta (na moeda do item/contexto) e diferença percentual entre projetado e realizado;
  - Histórico detalhado de variação mês a mês (janeiro a dezembro), destacando oscilações atípicas e sazonalidades.

#### **RF-030 — Motor de Sugestões Orçamentárias Explicáveis por Natureza de Conta**
Para preparar o orçamento do próximo ciclo anual a partir do ciclo em fechamento, o motor de sugestões **jamais deve aplicar média simples indistintamente a todas as contas**. Cada sugestão deve obedecer à natureza da conta/regra e apresentar explicação clara em linguagem humana:
- **RF-030.1 (Despesas ou Receitas Variáveis Contínuas — ex.: Energia elétrica, Água, Telefone, Supermercado):**
  - Analisa o histórico efetivamente realizado no ciclo anterior;
  - Calcula a média mensal realizada considerando os meses em que a conta esteve ativa/vigente no período (`PD-06`);
  - Sugere esse valor mensal para os 12 meses do próximo ciclo;
  - *Exemplo de explicação exibida:* `"Sugerido R$ 220,00/mês com base na média dos 12 pagamentos realizados em 2026 (total de R$ 2.640,00, 10% acima dos R$ 200,00 projetados originalmente)."`
- **RF-030.2 (Receitas ou Despesas Fixas Contratuais — ex.: Salário, Aluguel, Mensalidade Escolar, Assinatura Fixa):**
  - Considera a frequência configurada e o **último valor contratual vigente** (ou último recebimento/pagamento regular vigente após reajuste contratual), evitando diluir o valor atual pela média com meses pré-reajuste;
  - Permite que o usuário ajuste diretamente a sugestão em razão de alteração contratual prevista;
  - *Exemplo de explicação exibida:* `"Sugerido R$ 5.500,00/mês considerando o valor vigente atualizado do salário após o reajuste de setembro/2026 (não utilizada média anual de R$ 5.166,67)."`
- **RF-030.3 (Obrigações Anuais ou Periódicas Específicas — ex.: IPTU, IPVA, Seguro Anual):**
  - Preserva o valor anual realizado/vigente e o(s) **mês(es) real(is) de vencimento/ocorrência** (ex.: pagamento único de R$ 1.200,00 concentrado em março, ou cota parcelada apenas nos meses específicos);
  - **Regra inegociável:** O sistema **não deve** dividir automaticamente o pagamento anual em uma despesa mensal realizada/prevista fictícia (ex.: proibido transformar IPTU anual de R$ 1.200,00 em despesa mensal de R$ 100,00/mês no orçamento);
  - Opcionalmente, deve oferecer a indicação/planejamento mensal de **reserva** preparatória (ex.: sugestão de reservar R$ 100,00/mês para cobrir o vencimento de março, sem contabilizar como despesa mensal — alinhado à integração com a Etapa 4);
  - *Exemplo de explicação exibida:* `"Sugerido R$ 1.200,00 concentrado em março/2027 preservando o vencimento anual observado em 2026 (sem diluição em despesa mensal)."`
- **RF-030.4 (Receitas ou Despesas Sazonais — ex.: 13º Salário, Bônus Anual, Material Escolar, Vendas Sazonais):**
  - Identifica exclusivamente os meses históricos em que houve ocorrência no ciclo anterior;
  - Sugere projeções **apenas nesses meses específicos** com base nos respectivos valores realizados, **nunca presumindo ocorrência nos 12 meses do ano**;
  - *Exemplo de explicação exibida:* `"Sugerido apenas para novembro e dezembro/2027, refletindo os meses sazonais de ocorrência registrados em 2026."`
- **RF-030.5 (Contas ou Categorias Sem Histórico Suficiente):**
  - Quando uma conta, regra recém-cadastrada ou categoria não possuir histórico realizado no ciclo anterior (ou possuir lançamentos isolados não recorrentes insuficientes para inferência), o sistema deve sinalizar explicitamente `"Sem histórico suficiente para sugestão automática"` e apresentar o valor base cadastrado na regra (se existir) ou deixar pendente de definição manual pelo usuário.
- **RF-030.6 (Objetivos Financeiros Finitos — ex.: Viagem, Compra Planejada):**
  - Não projeta automaticamente como despesa contínua perpétua do novo ano; identifica e apresenta na seção de **Objetivos / Planejamento de Reservas** para que o usuário decida se o objetivo foi concluído ou se deseja manter planejamento de aportes no novo ciclo *(ver `PD-04`)*.
- **RF-030.7 (Compromissos Limitados e Parcelamentos):**
  - **Estritamente proibido** recalcular por média ou recriar compromissos encerrados;
  - Transporta para o novo ciclo **exclusivamente as parcelas restantes** do compromisso ainda em aberto até sua data de término natural, preservando os valores e vencimentos originais;
  - Compromissos já totalmente quitados no ciclo anterior são listados como `"Encerrado no ciclo anterior — R$ 0,00 projetado para o novo ciclo"`.
- **RF-030.8 (Transparência Multimoeda nas Sugestões):**
  - Regras e contas em moeda distinta da moeda padrão do contexto têm suas sugestões calculadas na **própria moeda original da conta/regra**, evitando distorções por variação cambial passada, sendo convertidas apenas nos totalizadores consolidados do ciclo com indicação clara da moeda original e taxa de referência utilizada.

#### **RF-031 — Tela de Revisão Interativa e Confirmação Obrigatória do Próximo Ciclo**
O fechamento e a criação do planejamento do próximo ciclo jamais podem ocorrer silenciosamente; devem passar por uma tela estruturada de revisão e confirmação explícita.
- **RF-031.1 (Conteúdo da Tela de Revisão):** Para cada item orçamentário sugerido para o próximo ciclo, a tela deve apresentar:
  - Descrição da conta/regra/categoria e sua classificação de natureza;
  - Valor originalmente projetado e total realizado no ciclo anterior;
  - Média mensal realizada (quando aplicável) e quantidade de ocorrências;
  - Valor/distribuição mensal sugerida para o próximo ciclo acompanhada da **explicação da sugestão** em linguagem humana;
  - Campo de ajuste manual (permitindo editar valor único para todos os meses aplicáveis ou editar mês a mês individualmente);
  - Campo de justificativa opcional para registrar o motivo do ajuste (ex.: `"Reajuste contratual acordado de 6%"`, `"Instalação de ar-condicionado"`).
- **RF-031.2 (Ações do Usuário na Revisão):**
  - Aceitar todas as sugestões pendentes em lote;
  - Aceitar sugestões individualmente;
  - Ajustar manualmente valores sugeridos (preservando visível o valor original sugerido pelo motor para comparação);
  - Excluir projeções que não se repetirão no novo ano (impedindo exclusão acidental de compromissos limitados ativos sem alerta/renegociação apropriada);
  - Adicionar novas projeções/metas inéditas para o próximo ano;
  - Salvar rascunho da revisão em andamento sem ainda fechar oficialmente o ciclo atual ou efetivar o próximo.
- **RF-031.3 (Resumo e Confirmação Explícita Obrigatória):** Antes da efetivação final, o sistema deve exibir o resumo anual comparativo do novo ciclo (Receitas Previstas, Despesas Previstas, Compromissos Limitados Transportados, Reservas Planejadas e Resultado Anual Projetado). Somente após a **confirmação explícita do usuário autorizado**, o sistema executa atomicamente:
  1. Encerramento oficial do ciclo anterior (gerando retrato de fechamento e congelamento histórico);
  2. Criação/ativação do novo ciclo anual com os valores confirmados;
  3. Geração idempotente das ocorrências previstas do novo ciclo.

---

### 2.3. Módulo 4B — Compromissos Limitados, Travessia de Anos e Simulações What-If (`RF-032` a `RF-035`)

#### **RF-032 — Cadastro e Gestão de Compromissos Limitados e Parcelamentos Diretos**
O sistema deve suportar compromissos financeiros com valor total ou prazo/quantidade de parcelas previamente definidos (distintos de recorrências contínuas sem prazo final).
- **RF-032.1 (Tipos Abrangidos):** Financiamentos, empréstimos, consórcios, contratos com vigência determinada, seguros parcelados e parcelamentos diretos (não vinculados a cartão de crédito).
- **RF-032.2 (Atributos do Compromisso):**
  - Nome/descrição;
  - Tipo do compromisso (`Financiamento`, `Empréstimo`, `Consórcio`, `Contrato`, `Seguro`, `Parcelamento Direto`);
  - Direção (`Obrigação a Pagar` ou `Contrato a Receber`);
  - Moeda e Valor total contratado;
  - Quantidade total de parcelas (ou duração definida) e valor padrão por parcela;
  - Data inicial (vencimento da 1ª parcela), data final calculada automaticamente e frequência (`Mensal`, `Anual`, `Quinzenal`, `Personalizada`);
  - Política de calendário civil para dias 29/30/31;
  - Contexto financeiro, Conta financeira prevista opcional, Categoria e Subcategoria opcional;
  - Situação (`Ativo`, `Quitado`, `Renegociado`, `Cancelado`) e histórico completo de liquidações.
- **RF-032.3 (Precisão Monetária na Geração das Parcelas):** Ao dividir o valor total em `N` parcelas, o somatório exato de todas as parcelas deve ser matematicamente igual ao valor total informado, sem dízimas ou perda de centavos, aplicando a regra oficial já aprovada no produto (alocação de eventual centavo residual na **primeira parcela**, permitindo ao usuário revisar/ajustar manualmente valores específicos de parcelas antes da confirmação mantendo a soma conferida).

#### **RF-033 — Travessia Contínua entre Ciclos Anuais, Antecipação e Renegociação**
- **RF-033.1 (Continuidade Plurianual Sem Duplicação):** Todas as parcelas geradas de um compromisso limitado que ultrapassem o ano corrente (ex.: financiamento em 12x iniciado em novembro/2026 terminando em outubro/2027, ou financiamento imobiliário de 60 meses atravessando 5 ciclos anuais) devem preservar suas numerações (`Parcela X/N`), datas de vencimento e valores originais nos ciclos futuros correspondentes, sem jamais serem recriadas por média ou duplicadas na virada de ano.
- **RF-033.2 (Antecipação de Parcelas):** O usuário deve poder selecionar uma ou mais parcelas futuras ainda em aberto para liquidação antecipada (na data atual ou data escolhida), podendo informar eventual **desconto por antecipação**. O sistema deve:
  - Preservar o valor originalmente planejado na parcela (`Planejado vs. Realizado` independente);
  - Registrar o valor efetivamente pago na liquidação e contabilizar corretamente no extrato da conta bancária e resultado do período da liquidação;
  - Atualizar o saldo restante de parcelas futuras em aberto e a situação geral do compromisso (passando a `Quitado` automaticamente quando todas as parcelas forem liquidadas).
- **RF-033.3 (Quitação Antecipada Total):** O usuário deve poder registrar a quitação antecipada integral do compromisso remanescente mediante pagamento único acordado, preservando todas as parcelas já pagas anteriormente, cancelando as parcelas futuras não vencidas substituídas pela quitação, registrando o pagamento único de liquidação e alterando a situação do compromisso para `Quitado`.
- **RF-033.4 (Renegociação Contratual):** Em caso de renegociação (alteração de valor das parcelas restantes, redução/alongamento de prazo ou alteração de vencimentos), o sistema deve preservar integralmente todas as parcelas já `Realizado` ou `Parcialmente realizado`, cancelar/substituir exclusivamente as parcelas futuras em aberto conforme os novos termos acordados e registrar o histórico completo da renegociação na trilha de auditoria.

#### **RF-034 — Visão Consolidada de Projeções Mensais, Anuais e Plurianuais**
O sistema deve disponibilizar uma visão analítica de planejamento e fluxo futuro abrangendo qualquer mês ou ano selecionado (incluindo projeções além do ciclo atual quando houver regras ativas ou compromissos de longo prazo).
- **RF-034.1 (Indicadores Obrigatórios por Mês/Ano):**
  - Saldo inicial projetado do período (encadeado a partir do saldo real atual das contas do contexto);
  - Receitas previstas vs. Receitas realizadas;
  - Despesas previstas vs. Despesas realizadas (excluindo transferências neutras);
  - Obrigações de compromissos limitados do período;
  - Aportes planejados em reservas (sem contabilizar como despesa no resultado/DRE);
  - Resultado mensal projetado e realizado;
  - Saldo final projetado e Saldo livre projetado do período.
- **RF-034.2 (Clareza entre Realizado, Comprometido e Previsto):** A interface deve distinguir visual e numericamente o que já ocorreu no caixa (`Realizado`), o que já é obrigação confirmada (`Pendente`/`Atrasado`) e o que é projeção orçamentária (`Previsto`), respeitando a moeda de visualização e exibindo alertas quando houver projeção de **saldo negativo** em meses futuros.

#### **RF-035 — Simulações Financeiras (*What-If*) Totalmente Isoladas**
O sistema deve permitir criar, salvar e comparar cenários hipotéticos de planejamento sem qualquer risco de contaminação aos dados reais ou ao orçamento oficial.
- **RF-035.1 (Cenários Suportados):** Sobre a base de um ciclo (`Ativo` ou `Em Planejamento`), o usuário deve poder criar múltiplas simulações nomeadas adicionando combinações de ajustes hipotéticos:
  - Inclusão de nova receita pontual ou recorrente (com mês de início e término opcional);
  - Inclusão de nova despesa pontual ou recorrente (com mês de início e término opcional);
  - Alteração de valor, suspensão temporária ou encerramento de uma regra de recorrência existente (ex.: simular aumento salarial ou mudança de aluguel);
  - Simulação de novo compromisso parcelado/financiamento (valor, número de parcelas e mês inicial, inclusive atravessando anos);
  - Simulação de corte percentual ou absoluto em categoria de despesa ou inclusão de meta mensal de reserva.
- **RF-035.2 (Visão Comparativa):** O simulador deve apresentar lado a lado o **Planejamento Oficial** e o **Cenário Simulado**, mês a mês e no acumulado anual, destacando a variação líquida gerada pelas hipóteses e sinalizando meses em que o saldo projetado ficaria negativo ou crítico.
- **RF-035.3 (Isolamento Absoluto — Regra Inegociável):** Nenhuma operação dentro do simulador pode criar, editar ou apagar lançamentos reais, ocorrências geradas, regras de recorrência oficiais, compromissos oficiais ou saldos de contas bancárias. O descarte ou fechamento da simulação deixa o planejamento oficial 100% intacto. Caso o usuário decida adotar as alterações simuladas, a efetivação depende de fluxo explícito de revisão e confirmação *(ver `PD-08`)*.

---

### 2.4. Requisitos Transversais da Etapa 3 (Permissões, Auditoria e Comunicação)

- **RF-067 (Permissões Granulares da Etapa 3):** Todas as operações do módulo de planejamento devem respeitar as permissões granulares por contexto financeiro da organização:
  - `Visualizador`: consulta apenas leitura de recorrências, ciclos, compromissos, projeções e simulações pessoais de leitura *(se permitidas no contexto, sem alterar dados)*;
  - `Operador`: visualiza recorrências, ciclos e compromissos para operacionalizar liquidações do dia a dia, mas **não pode** criar/editar regras em lote, encerrar ciclos anuais nem alterar ciclos fechados;
  - `Gestor Financeiro`: gerencia recorrências, compromissos, cria/revisa/fecha ciclos anuais nos contextos autorizados (exceto intervir em ciclos já fechados, salvo permissão explícita concedida);
  - `Proprietário / Titular`: acesso integral irrestrito, incluindo permissão para intervenções excepcionais auditadas em ciclos fechados quando necessário.
- **RF-068 (Comunicação em Linguagem 100% Humana):** Em aderência às diretrizes consolidadas do produto, todas as explicações de sugestões anuais, políticas de calendário, escopos de edição de recorrências, avisos de desvio recorrente e mensagens de validação/erro na interface devem utilizar exclusivamente linguagem clara e humana em português (ex.: `"Média de R$ 220,00 nos 12 meses realizados de 2026"`), jamais expondo identificadores técnicos internos, códigos de erro crus ou termos de infraestrutura ao usuário final.

---

## 3. Requisitos Não Funcionais (RNF)

### 3.1. Segurança, Isolamento Multi-Tenant e Auditoria
- **RNF-016 (Isolamento Multi-Tenant Estrito no Planejamento):** Regras de recorrência, ocorrências, ciclos anuais, itens de orçamento, sugestões de fechamento, compromissos limitados e simulações pertencem estritamente a uma única organização e contexto financeiro; tentativas de consulta ou alteração cruzada entre organizações (IDOR) devem ser bloqueadas na camada de negócio e banco de dados e registradas nos logs de segurança.
- **RNF-017 (Auditoria Imutável de Operações de Planejamento):** A trilha de auditoria append-only deve registrar obrigatoriamente: edições de recorrência nos escopos `"Esta e as próximas"` e `"Toda a regra"`, pausa/encerramento de regras, fechamento de ciclo anual (com referência ao retrato de fechamento), criação/ativação de novo ciclo, intervenções excepcionais em ciclos fechados (com justificativa obrigatória), renegociações/quitações de compromissos e eventuais efetivações de simulações.

### 3.2. Integridade Financeira, Idempotência e Atomicidade
- **RNF-018 (Idempotência Absoluta na Geração):** O processo de geração de ocorrências recorrentes e de parcelas de compromissos deve suportar execuções concorrentes ou repetidas sem jamais produzir duplicidade de lançamentos financeiros ou perda de edições individuais prévias.
- **RNF-019 (Atomicidade de Operações Compostas):** Operações de edição em lote (`"Esta e as próximas"` / `"Toda a regra"`), criação de compromisso com todas as suas parcelas multianuais, renegociação/quitação antecipada e fechamento de ciclo com criação do próximo ciclo devem ser executadas de forma atômica (tudo ou nada), impedindo estados parciais inconsistentes.
- **RNF-020 (Precisão Monetária Exata e Sem Dízimas):** Todo cálculo de média mensal de fechamento, variação percentual, rateio de parcelas de financiamentos/compromissos e simulação What-If deve manter precisão decimal exata sem ponto flutuante binário e sem geração de dízimas ou diferença de centavos entre a soma das parcelas e o valor total.
- **RNF-021 (Fidelidade de Datas Civis):** Datas civis de recorrências, dias 29/30/31, competências de ciclos e vencimentos de parcelas devem operar imunes a deslocamentos por fuso horário (`UTC` vs. fuso local), garantindo que uma data configurada como dia 1º nunca retroceda para o último dia do mês anterior.

### 3.3. Desempenho e Escalabilidade
- **RNF-022 (Agilidade na Geração e Edição de Séries):** O cadastro de uma regra mensal/diária com geração de ocorrências para um horizonte anual (até 366 ocorrências diárias ou 12–60 parcelas) e edições em escopo devem completar em tempo ágil para o usuário (meta p95 < 500 ms).
- **RNF-023 (Eficiência do Motor de Fechamento e Simulador):** A consolidação de fechamento anual com análise de 12 meses de histórico e cálculo de sugestões explicáveis para dezenas de contas, bem como o recálculo comparativo em tempo real no simulador What-If, devem responder em tempo fluido (meta p95 < 1,5 s).

### 3.4. Usabilidade, Experiência e Acessibilidade
- **RNF-024 (Clareza Editorial e Densidade Útil):** Seguindo a estética sóbria e profissional da plataforma (*Precision Ledger Editorial*), a tela de Revisão de Ciclo Anual e a Visão de Projeções devem privilegiar tabelas funcionais legíveis com alinhamento numérico tabular rigoroso, distinção visual clara entre `Oficial`, `Realizado`, `Sugerido` e `Simulado`, e explicações acessíveis sem poluição visual.
- **RNF-025 (Fluxos Sem Atrito e Segurança contra Ações Acidentais):** A escolha do escopo ao editar uma ocorrência recorrente, a confirmação de encerramento de ciclo anual e os avisos antes de sobrescrever ajustes manuais devem ser explícitos, claros e sem atalhos destrutivos acidentais, mantendo navegação responsiva em desktop e dispositivos móveis e conformidade de acessibilidade (navegação por teclado e contraste adequado).

---

## 4. Matriz de Rastreabilidade das Regras Inegociáveis na Etapa 3

| # | Regra Inegociável (`PROMPT.md` / `Especificação-do-projeto.md`) | Requisitos Relacionados | Critérios Gherkin |
| :---: | :--- | :--- | :--- |
| 1 | Recorrência separada dos lançamentos individuais; geração idempotente sem duplicar | `RF-022`, `RF-023`, `RF-024`, `RNF-018` | Cenário 01, Cenário 02 |
| 2 | Edição nos 3 escopos preservando integralmente movimentações já realizadas | `RF-025`, `RF-026`, `RNF-019` | Cenário 03, Cenário 04 |
| 3 | Histórico planejado e realizado preservado e congelado no fechamento anual | `RF-027`, `RF-028`, `RF-067`, `RNF-017` | Cenário 06, Cenário 07 |
| 4 | Sugestões explicáveis por natureza de conta (proibido média simples indistinta; IPTU sem diluição mensal fictícia; salário contratual) | `RF-029`, `RF-030`, `RF-068` | Cenário 05 |
| 5 | Tela de revisão interativa com confirmação explícita obrigatória do usuário | `RF-031`, `RNF-024`, `RNF-025` | Cenário 06 |
| 6 | Compromissos limitados e parcelamentos atravessando ciclos anuais sem recriação por média nem dízimas | `RF-032`, `RF-033`, `RNF-020` | Cenário 05, Cenário 08, Cenário 09 |
| 7 | Simulações What-If isoladas sem alterar planejamento oficial ou saldos reais | `RF-034`, `RF-035` | Cenário 10 |
| 8 | Isolamento multi-tenant e autorização granular por contexto | `RF-067`, `RNF-016` | Cenário 11 |

---

## 5. Premissas, Restrições, Dependências e Fora de Escopo

### 5.1. Premissas
- Os contextos financeiros, categorias, contas financeiras e permissões granulares do Marco 1 já estão ativos e servem como base estrutural para o módulo de planejamento.
- A taxa cambial histórica registrada em operações liquidadas no ciclo encerrado é imutável, conforme regra definida no Marco 1 (`RF-061`), servindo de base estável para relatórios de fechamento em contextos multimoeda.
- Os usuários classificam a natureza orçamentária de suas regras recorrentes (ex.: `Variável Contínua`, `Fixa Contratual`, `Anual / Periódica`, `Sazonal`) com padrões inteligentes sugeridos pelo sistema para orientar o motor de sugestões anuais.

### 5.2. Restrições de Negócio
- **Zero Alteração Silenciosa:** Nem o detector de desvios recorrentes (`RF-026`), nem o motor de sugestões anuais (`RF-030`), nem o simulador What-If (`RF-035`) podem alterar ocorrências futuras ou o planejamento oficial sem confirmação explícita do usuário autorizado.
- **Imutabilidade de Liquidações:** Nenhuma edição em série recorrente, renegociação de compromisso ou virada de ciclo pode modificar valores realizados ou lançamentos já liquidados no razão bancário.
- **Precisão Monetária:** Cálculos de rateio, médias e projeções utilizam precisão decimal exata sem ponto flutuante binário (`RNF-020`).

### 5.3. Dependências com Outras Etapas
- **Marco 1 (Concluído — Dependência atendida):** Contextos financeiros, contas, categorias, movimentações (`Planejado vs. Realizado`), trilha de auditoria, multimoeda e catálogo de permissões (`recurrence:*`, `cycle:*`).
- **Etapa 4 (Futura — Reservas Financeiras):** O módulo completo de gestão de saldos de reserva, resgates e alerta de Reserva Descoberta será entregue na Etapa 4; na Etapa 3, o planejamento anual e recorrências preparam a estrutura de destinação planejada em reservas sem contabilizá-las como despesas *(ver `PD-04`)*.
- **Etapa 5 (Futura — Cartões de Crédito):** Compras parceladas em cartão de crédito pertencem ao módulo de cartões (Etapa 5); compromissos limitados da Etapa 3 cobrem financiamentos, empréstimos, contratos e parcelamentos diretos em conta/boleto.

### 5.4. Explicitamente Fora de Escopo na Etapa 3
- Gestão completa de metas/saldos acumulados de reservas, resgates e alerta de Reserva Descoberta (Etapa 4).
- Cadastro de cartões de crédito, faturas, rolagem de saldo devedor e parcelamentos na fatura do cartão (Etapa 5).
- Exportação de relatórios consolidados em PDF/CSV e comparativos avançados multicontexto da Etapa 6 (exceto a visualização dedicada de projeções, fechamento e revisão do ciclo previstas nesta Etapa 3).
- Integração bancária automática (Open Finance), leitura de boletos DDA ou geração automática de guias fiscais.

---

## 6. Critérios de Aceitação (Gherkin)

### Cenário 01 — Regra de Recorrência com Calendário Civil (Dias 29, 30 e 31 sem *Date Drift*)
```gherkin
Cenário: Regra mensal com vencimento dia 31 ajusta-se em meses curtos e retorna ao dia 31 sem deriva de data
Dado que o contexto "Finanças Pessoais" possui um ciclo ativo para 2026 e 2028
Quando o usuário cadastra uma regra de recorrência "Aluguel" do tipo "Despesa" no valor de R$ 2.500,00 com frequência "Mensal", dia de vencimento "31", data inicial "2026-01-31" e política "Último dia corrido do mês"
Então o sistema deve gerar a ocorrência de janeiro/2026 com vencimento em "2026-01-31"
E a ocorrência de fevereiro/2026 (ano não bissexto) deve ser ajustada para "2026-02-28"
E a ocorrência de março/2026 deve retornar exatamente para "2026-03-31" (sem permanecer presa no dia 28)
E a ocorrência de abril/2026 deve ser ajustada para "2026-04-30"
E para uma regra anual cadastrada em "2024-02-29" com política "Último dia útil do mês" em 2026 (onde 28/02/2026 é sábado), o vencimento de 2026 deve ajustar para sexta-feira "2026-02-27" e retornar para "2028-02-29" no ano bissexto
```

### Cenário 02 — Geração Idempotente de Ocorrências Preservando Edições e Liquidações
```gherkin
Cenário: Reexecução do gerador de ocorrências nunca duplica lançamentos nem sobrescreve exceções do usuário
Dado que existe uma regra de recorrência ativa "Internet Fibra" de R$ 120,00 mensais para o ciclo 2026 com 12 ocorrências geradas (janeiro a dezembro/2026)
E a ocorrência de janeiro/2026 já foi liquidada como "Realizado" no valor de R$ 120,00
E o usuário editou pontualmente apenas a ocorrência de março/2026 para R$ 150,00 (escopo "Apenas esta ocorrência") e cancelou a ocorrência de abril/2026
Quando o processo gerador de ocorrências é executado novamente múltiplas vezes para o ciclo 2026
Então o contexto deve continuar possuindo exatamente uma única ocorrência vinculada à regra para cada mês de janeiro a dezembro/2026
E a ocorrência de janeiro/2026 deve permanecer "Realizado" em R$ 120,00
E a ocorrência de março/2026 deve manter o ajuste manual de R$ 150,00
E a ocorrência de abril/2026 deve permanecer "Cancelado", sem criação de nova ocorrência duplicada
```

### Cenário 03 — Edição Granular em 3 Escopos sem Alterar Movimentações Realizadas
```gherkin
Cenário: Edição nos escopos "Apenas esta", "Esta e as próximas" e "Toda a regra" preserva o histórico já realizado
Dado que a regra mensal "Plano de Saúde" no valor padrão de R$ 600,00 possui ocorrências de janeiro a dezembro/2026
E as ocorrências de janeiro e fevereiro/2026 já estão na situação "Realizado" com R$ 600,00 pagos cada
Quando o usuário edita a ocorrência de maio/2026 para R$ 650,00 escolhendo o escopo "Apenas esta ocorrência"
Então somente maio/2026 deve passar a R$ 650,00, enquanto março, abril e junho a dezembro permanecem em R$ 600,00
Quando o usuário edita a ocorrência de julho/2026 para R$ 720,00 escolhendo o escopo "Esta e as próximas"
Então as ocorrências de julho a dezembro/2026 devem ser atualizadas para R$ 720,00
E maio/2026 deve permanecer em R$ 650,00 (anterior a julho) e janeiro/fevereiro permanecem intactos em R$ 600,00
Quando o usuário altera a categoria padrão da regra e o valor para R$ 750,00 escolhendo o escopo "Toda a regra"
Então apenas as ocorrências não liquidadas (Previsto/Pendente) de março a dezembro devem refletir a nova regra conforme política definida
E as ocorrências já liquidadas de janeiro e fevereiro/2026 devem permanecer 100% inalteradas em valor realizado, valor planejado histórico, categoria original e razão bancário
```

### Cenário 04 — Sinalização Explicável de Desvio Recorrente
```gherkin
Cenário: Sistema sinaliza desvio recorrente e atualiza futuras ocorrências apenas após confirmação do usuário
Dado que existe uma regra de recorrência mensal "Energia Elétrica" com valor padrão de R$ 200,00
E as ocorrências de janeiro, fevereiro e março/2026 foram liquidadas como "Realizado" nos valores de R$ 235,00, R$ 245,00 e R$ 240,00 (três desvios consecutivos acima de 10%)
Quando o sistema avalia o histórico da regra após a terceira liquidação divergente
Então o sistema deve exibir um aviso explicável informando que a média realizada recente (R$ 240,00) supera em 20,0% o valor padrão (R$ 200,00)
E deve sugerir atualizar as ocorrências futuras a partir de abril/2026 para R$ 240,00 sem alterar automaticamente nada antes da confirmação
Quando o usuário confirma a atualização sugerida
Então as ocorrências futuras não liquidadas (abril a dezembro/2026) devem ser atualizadas para valor planejado de R$ 240,00
E as ocorrências já realizadas de janeiro a março/2026 devem permanecer com valor planejado original de R$ 200,00 e respectivos valores realizados preservados
```

### Cenário 05 — Motor de Sugestões Orçamentárias Explicáveis por Natureza de Conta
```gherkin
Cenário: Fechamento de ciclo gera sugestões diferenciadas e explicáveis conforme a natureza de cada conta
Dado que o contexto "Finanças Pessoais" encerra o ciclo ativo de 2026 com os seguintes registros realizados:
  | Item / Regra | Natureza | Realizado em 2026 |
  | Energia Elétrica | Variável Contínua | 12 pagamentos de jan a dez somando R$ 2.640,00 |
  | Salário CLT | Fixa Contratual | R$ 5.000,00 de jan a ago e R$ 5.500,00 de set a dez após reajuste |
  | IPTU Residencial | Anual / Periódica Específica | 1 pagamento de R$ 1.200,00 em março/2026 |
  | 13º Salário / Bônus | Sazonal | R$ 2.750,00 em nov e R$ 2.750,00 em dez (0 nos demais meses) |
  | Financiamento Auto | Compromisso Limitado (12x iniciado em set/2026) | 4 parcelas pagas de R$ 1.000,00 (set a dez/2026) |
  | Curso de Idiomas (nova regra) | Sem Histórico | Cadastrada para 2027 sem pagamentos em 2026 |
Quando o Gestor Financeiro gera o fechamento de 2026 e visualiza as sugestões para 2027
Então para "Energia Elétrica" o sistema deve sugerir R$ 220,00/mês de jan a dez/2027 explicando a média dos 12 meses realizados
E para "Salário CLT" o sistema deve sugerir R$ 5.500,00/mês considerando o valor contratual vigente após o reajuste (e não a média de R$ 5.166,67)
E para "IPTU Residencial" o sistema deve sugerir R$ 1.200,00 concentrado exclusivamente em março/2027 (proibido diluir como despesa mensal de R$ 100,00)
E para "13º Salário / Bônus" o sistema deve sugerir projeções exclusivamente em novembro e dezembro/2027 (R$ 0,00 de jan a out)
E para "Financiamento Auto" o sistema deve transportar exatamente as 8 parcelas restantes (jan a ago/2027 de R$ 1.000,00) e projetar R$ 0,00 de set a dez/2027
E para "Curso de Idiomas" o sistema deve sinalizar explicitamente ausência de histórico suficiente para definição/confirmação manual
```

### Cenário 06 — Tela de Revisão Interativa, Ajustes e Confirmação Obrigatória do Próximo Ciclo
```gherkin
Cenário: Usuário revisa sugestões, ajusta valores com justificativa e confirma a criação do novo ciclo preservando o histórico
Dado que o usuário autorizado acessou a tela de revisão do fechamento de 2026 para o ciclo 2027
Quando o usuário aceita individualmente a sugestão do "Salário CLT" (R$ 5.500,00/mês)
E ajusta manualmente a sugestão de "Energia Elétrica" de R$ 220,00/mês para R$ 245,00/mês preenchendo a justificativa "Previsão de aumento tarifário e home office"
E adiciona uma nova projeção manual de "Academia" no valor de R$ 150,00/mês para 2027
E fecha a tela antes de clicar em confirmar oficialmente o ciclo
Então o ciclo 2026 deve permanecer "Ativo" e o ciclo 2027 não deve ter sido efetivado ainda
Quando o usuário retorna à revisão e confirma explicitamente o fechamento de 2026 e a criação do ciclo 2027
Então o ciclo 2026 deve passar para a situação "Fechado" com seu snapshot consolidado e todo o histórico planejado e realizado preservado
E o ciclo 2027 deve ser criado como "Ativo" com os valores confirmados e ocorrências geradas de forma idempotente
E a trilha de auditoria deve registrar o fechamento de 2026 e a criação de 2027
```

### Cenário 07 — Proteção contra Alteração de Ciclo Fechado e Correção Excepcional Auditável
```gherkin
Cenário: Bloqueio ordinário de ciclo fechado e autorização excepcional auditada para correção crítica
Dado que o ciclo anual 2025 do contexto "Empresa" está na situação "Fechado"
E um usuário com papel "Operador" tenta lançar ou alterar uma despesa com data de competência em "2025-11-15"
Então o sistema deve rejeitar a operação com mensagem clara informando que o ciclo 2025 está fechado
Quando o "Proprietário" (com permissão elevada para intervir em ciclo fechado) realiza um lançamento de ajuste referente a "2025-11-15" tentando deixar a justificativa em branco
Então o sistema deve exigir o preenchimento obrigatório da justificativa da intervenção excepcional
Quando o "Proprietário" informa a justificativa "Lançamento fiscal extemporâneo de nota localizada na contabilidade" e confirma
Então o ajuste deve ser registrado preservando rastreabilidade em relação ao retrato original de fechamento de 2025
E a trilha de auditoria deve registrar o autor, a justificativa e os valores antes e depois da intervenção em ciclo fechado
```

### Cenário 08 — Compromisso Limitado Atravessando Anos sem Dízimas ou Recriação
```gherkin
Cenário: Financiamento iniciado em novembro atravessa ciclos anuais com soma exata e sem recriação artificial
Dado que o contexto "Empresa" está no ciclo ativo 2026
Quando o Gestor Financeiro cadastra um compromisso limitado "Equipamento Industrial" do tipo "Financiamento" no valor total de R$ 10.000,00 em 12 parcelas mensais iniciando em "2026-11-10"
Então o sistema deve gerar exatamente 12 parcelas numeradas de "1/12" a "12/12" cuja soma matemática seja exatamente R$ 10.000,00 (com eventual centavo residual alocado na parcela 1/12: R$ 833,37 na 1ª e R$ 833,33 da 2ª à 12ª)
E as parcelas "1/12" (nov/2026) e "2/12" (dez/2026) devem constar nas projeções do ciclo 2026
E as parcelas "3/12" (jan/2027) até "12/12" (out/2027) devem constar automaticamente nas projeções de 2027
Quando o ciclo 2026 é fechado e o ciclo 2027 é criado
Então o ciclo 2027 deve conter exatamente as 10 parcelas restantes ("3/12" a "12/12") em seus vencimentos originais, sem duplicar nem recalcular por média
```

### Cenário 09 — Antecipação, Quitação Antecipada e Renegociação de Compromisso Limitado
```gherkin
Cenário: Antecipação ou quitação de parcelas futuras preserva histórico pago e atualiza projeções seguintes
Dado que existe o compromisso limitado "Empréstimo Capital" em 10 parcelas de R$ 1.000,00 (jan a out/2026)
E as parcelas "1/10", "2/10" e "3/10" (jan a mar/2026) já estão liquidadas como "Realizado"
Quando o usuário solicita quitação antecipada das 7 parcelas restantes (abr a out/2026, total nominal R$ 7.000,00) negociando pagamento único de R$ 6.300,00 (desconto de R$ 700,00) na data "2026-04-05"
Então a conta financeira selecionada deve ser debitada em exatos R$ 6.300,00 na data "2026-04-05"
E as parcelas já pagas "1/10" a "3/10" devem permanecer integralmente preservadas
E as parcelas futuras "5/10" a "10/10" não devem mais impactar as projeções futuras de maio a outubro/2026
E a situação do compromisso deve passar para "Quitado", com registro completo na trilha de auditoria
```

### Cenário 10 — Simulação Financeira (*What-If*) Isolada do Planejamento Oficial
```gherkin
Cenário: Simulador What-If projeta cenários comparativos sem modificar o planejamento oficial nem saldos reais
Dado que o contexto "Finanças Pessoais" possui ciclo ativo 2026 com saldo final projetado oficial em dezembro/2026 de R$ 15.000,00
Quando o usuário cria uma simulação chamada "Mudança + Pós-graduação" sobre o ciclo 2026
E adiciona na simulação um aumento de aluguel de R$ 800,00/mês de junho a dezembro/2026 (7 meses = -R$ 5.600,00) e um parcelamento simulado de curso em 6x de R$ 500,00 de julho a dezembro/2026 (6 meses = -R$ 3.000,00)
Então o painel comparativo da simulação deve exibir o planejamento oficial (dez/2026 em R$ 15.000,00) ao lado do cenário simulado (dez/2026 em R$ 6.400,00, variação líquida de -R$ 8.600,00)
Quando o usuário fecha ou descarta a simulação sem efetivá-la
Então todas as ocorrências, regras de recorrência, compromissos, saldo bancário real e projeção oficial de dezembro/2026 devem permanecer exatamente intactos em R$ 15.000,00
```

### Cenário 11 — Isolamento Multi-Tenant e Autorização Granular por Contexto no Planejamento
```gherkin
Cenário: Bloqueio de acesso cruzado entre organizações e restrição de fechamento de ciclo para Operador
Dado que existem duas organizações isoladas "Organização Alfa" e "Organização Beta"
E "João" possui perfil "Operador" no contexto "Empresa Alfa" da "Organização Alfa" e não tem vínculo com a "Organização Beta"
Quando "João" tenta consultar uma regra de recorrência ou ciclo anual pertencente à "Organização Beta" informando diretamente seu identificador
Então o sistema deve bloquear a requisição sem retornar nenhum dado da "Organização Beta" e registrar o evento na auditoria de segurança
Quando "João" tenta iniciar ou confirmar o fechamento do ciclo anual 2026 do contexto "Empresa Alfa"
Então o sistema deve negar a ação por ausência de permissão de fechamento de ciclo, mantendo o ciclo 2026 intacto
```

---

## 7. Decisões Pendentes para o Product Owner (`pending_decisions`)

As decisões abaixo definem comportamentos de cálculo, datas de projeção, fronteiras entre etapas ou regras de entrada do usuário. Solicitamos validação do PO antes da etapa de Arquitetura Técnica (`solution-architect`):

1. **PD-01 — Política Padrão para Vencimentos em Dias 29, 30, 31 e Fins de Semana (`RF-023`):**
   - *Contexto:* Meses curtos exigem ajuste para dias 29, 30 e 31. Além disso, muitas contas (como aluguel ou salário) sofrem ajuste quando caem em sábado ou domingo.
   - *Opções:*
     - **(A — Recomendada):** Permitir escolher por regra entre **"Último dia corrido do mês"** (padrão) e **"Último dia útil (segunda a sexta)"** para dias 29/30/31 inexistentes, e disponibilizar opção complementar opcional **"Se cair em fim de semana: manter dia / antecipar para sexta / postergar para segunda"**, considerando dias úteis padrão (seg–sex) sem dependência de calendários municipais/estaduais de feriados nesta etapa.
     - **(B):** Ajustar apenas dias inexistentes (29/30/31) para o último dia corrido do mês, sem tratamento opcional para fins de semana.

2. **PD-02 — Definição Operacional da Frequência `Quinzenal` (`RF-023`):**
   - *Contexto:* Na gestão financeira pessoal/empresarial brasileira, "quinzenal" pode significar a cada 14 dias (26 ocorrências no ano) ou duas vezes por mês em dias fixos, como dia 15 e último dia do mês (24 ocorrências no ano).
   - *Opções:*
     - **(A — Recomendada):** Na seleção de frequência `Quinzenal`, permitir distinguir claramente entre **"A cada 14 dias (semanas alternadas)"** e **"2x por mês (ex.: dia 15 e dia 30/último dia)"**, eliminando divergência de quantidade de ocorrências nas projeções anuais.
     - **(B):** Tratar `Quinzenal` exclusivamente como intervalo fixo de 14 dias corridos (e usar a frequência `Personalizada` caso alguém queira dias fixos mensais).

3. **PD-03 — Transição de Ocorrências `Previsto` para `Pendente` e Efeito no `Saldo Comprometido` (`RF-024` / Marco 1):**
   - *Contexto:* Conforme definido no Marco 1, o `Saldo Comprometido` (que abate o `Saldo Livre`) contabiliza apenas obrigações `Pendente` ou `Parcialmente realizada` dentro do horizonte de curto prazo configurado (fim do mês ou próximos 30 dias), excluindo itens `Previsto`.
   - *Opções:*
     - **(A — Recomendada):** As ocorrências futuras de recorrências e parcelas futuras de compromissos nascem como `Previsto` (entrando no planejamento anual e projeções de fluxo sem travar o saldo livre de hoje pelos próximos 11 meses) e passam automaticamente a `Pendente` quando sua data de vencimento ingressa na janela operacional do contexto (mês corrente ou próximos 30 dias configurados na organização), ou mediante confirmação manual antecipada do usuário.
     - **(B):** Gerar todas as ocorrências do ciclo ativo já no estado `Pendente` desde o primeiro dia do ano, confiando unicamente no filtro da janela de vencimento para não distorcer o `Saldo Comprometido` hoje.

4. **PD-04 — Alcance de "Aportes / Planejamento de Reservas" na Etapa 3 Antes da Entrega da Etapa 4 (`RF-022`, `RF-030`):**
   - *Contexto:* O módulo operacional completo de Reservas (cadastro de reservas, saldo reservado, resgates e alerta de Reserva Descoberta) está previsto na Etapa 4 do roadmap, enquanto `Especificação §6` e `§7.2` citam aportes recorrentes e planejamento mensal de reservas (ex.: guardar todo mês para o IPTU ou Viagem).
   - *Opções:*
     - **(A — Recomendada):** Na Etapa 3, o planejamento anual e a tela de revisão já suportam a linha informativa/orçamentária **"Destinação / Reserva Planejada"** (permitindo planejar reservas mensais no orçamento de IPTU/objetivos sem contabilizá-las como despesa no DRE), deixando o vínculo operacional com contas de reserva e geração efetiva de aportes programados para ativação na Etapa 4.
     - **(B):** Postergar inteiramente qualquer planejamento ou recorrência ligada a reservas para a Etapa 4, restringindo a Etapa 3 estritamente a Receitas e Despesas (recorrentes e compromissos limitados).

5. **PD-05 — Tratamento de Obrigações em Aberto (`Pendente` / `Atrasado`) no Momento do Fechamento Anual (`RF-028`):**
   - *Contexto:* Ao executar o fechamento do ciclo 2026 no início de janeiro/2027, podem existir contas de dezembro/2026 vencidas e ainda não pagas/recebidas.
   - *Opções:*
     - **(A — Recomendada):** Não bloquear o fechamento do ciclo. Exibir na tela de fechamento um painel **"Pendências em Aberto no Ciclo"** permitindo ao usuário: (1) liquidar agora, (2) cancelar se não ocorreu, ou (3) **manter em aberto para liquidação posterior** (preservando a competência histórica em 2026 e permitindo a liquidação real no caixa em 2027 sem exigir permissão especial de intervenção em ciclo fechado para uma baixa normal).
     - **(B):** Bloquear o fechamento oficial do ciclo enquanto houver qualquer obrigação `Pendente` ou `Atrasado` pertencente ao ano que está sendo fechado.

6. **PD-06 — Parâmetros do Detector de Desvio Recorrente (`RF-026`) e Divisor da Média Anual (`RF-030`):**
   - *Contexto:* Precisamos confirmar o limiar padrão de disparo do aviso de desvio recorrente e a regra de cálculo da média mensal para contas iniciadas no meio do ano.
   - *Opções:*
     - **(A — Recomendada):** (1) Sugerir revisão do valor padrão da recorrência após **3 ocorrências consecutivas realizadas** com variação absoluta igual ou superior a **10%** em relação ao valor planejado da regra; e (2) Na sugestão por média mensal de conta `Variável Contínua` no fechamento anual, dividir o total realizado pela **quantidade de meses em que a conta esteve vigente/ativa no ciclo** (ex.: iniciada em julho = 6 meses -> divide por 6, e não por 12), exibindo o cálculo na explicação.
     - **(B):** Utilizar limiar de 2 ocorrências com variação > 5% e dividir a média anual sempre por 12 meses fixos.

7. **PD-07 — Comportamento de `"Esta e as próximas"` Sobre Ocorrências Futuras Editadas Manualmente Antes (`RF-025`):**
   - *Contexto:* Se o usuário ajustou pontualmente a ocorrência de outubro para R$ 350,00 (`Apenas esta`) e depois edita maio escolhendo `"Esta e as próximas"` para R$ 250,00, há conflito potencial em outubro.
   - *Opções:*
     - **(A — Recomendada):** Preservar por padrão as ocorrências futuras já personalizadas manualmente, exibindo na confirmação da edição quantas exceções existem e oferecendo caixa de seleção explícita (desmarcada por padrão): *"Aplicar também sobre as X ocorrências futuras já ajustadas manualmente"*.
     - **(B):** Sobrescrever automaticamente todas as ocorrências futuras não liquidadas, inclusive as que tiveram edição manual prévia.

8. **PD-08 — Efetivação de Cenários Simulados (*What-If*) no Planejamento Oficial (`RF-035`):**
   - *Contexto:* A regra de produto define que simulações não podem alterar o planejamento oficial *sem confirmação*.
   - *Opções:*
     - **(A — Recomendada):** Permitir salvar simulações nomeadas como rascunho isolado e oferecer um fluxo explícito **"Efetivar Simulação no Planejamento Oficial"**, que apresenta resumo detalhado de todas as regras/compromissos/ajustes a serem criados ou alterados e exige confirmação final antes de aplicar atomicamente (registrando em auditoria).
     - **(B):** Manter o simulador estritamente para comparação visual (sem botão de promoção automática, cabendo ao usuário aplicar manualmente nas telas oficiais as mudanças desejadas).

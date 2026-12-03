# TASK-001 — Especificação de Requisitos de Produto

- **ID da Demanda:** TASK-001
- **Produto:** SaaS de Gestão Financeira Multiempresa / Multicontexto
- **Status:** Aguardando Aprovação do Product Owner (PO)
- **Data:** 2026-11-27
- **Responsável:** Product Analyst
- **Documentos de Referência:** `PROMPT.md`, `Especificação-do-projeto.md`, `.tasks/active/TASK-001.md`

---

## 1. Mapeamento de Contexto

### 1.1. Problema de Negócio Central
Pessoas físicas, famílias, profissionais autônomos e pequenas empresas frequentemente gerenciam suas finanças por meio de planilhas fragmentadas e independentes (uma planilha para gastos pessoais, outra para despesas da família, outra para o negócio, além de controles paralelos de cartões de crédito e metas). Essa fragmentação gera retrabalho, perda de rastreabilidade histórica, mistura patrimonial entre pessoa física e jurídica, erros de cálculo em parcelamentos/juros e incapacidade de responder, com segurança e em tempo real:
1. Quanto dinheiro realmente existe hoje;
2. Quanto desse dinheiro está reservado para objetivos ou comprometido com obrigações;
3. Qual é o resultado real (DRE) versus o planejado;
4. Qual será a situação financeira nos próximos meses e nos próximos ciclos anuais, inclusive envolvendo múltiplas moedas.

O sistema tem como objetivo substituir planilhas independentes por uma plataforma única, comercializável e financeiramente íntegra, integrando **movimentações reais, compromissos futuros, reservas, cartões de crédito, multimoeda e planejamento financeiro em ciclos anuais**.

### 1.2. Usuários-Alvo e Personas

| Persona | Perfil / Papel | Contexto de Uso | Principais Necessidades |
| :--- | :--- | :--- | :--- |
| **Proprietário / Usuário Principal** | Pessoa física ou empreendedor titular da organização | Administra simultaneamente finanças pessoais, familiares, autônomas e/ou pequena empresa | Visão consolidada e separada por contexto; controle total de contas, conciliação, cartões, reservas e fechamento anual; convite e controle de usuários secundários. |
| **Gestor Financeiro (Usuário Secundário)** | Cônjuge, sócio ou responsável financeiro convidado | Administra um ou mais contextos autorizados (ex.: finanças familiares ou da empresa) | Lançar e conciliar movimentações, gerenciar faturas e recorrências e acompanhar planejamento dentro dos contextos permitidos. |
| **Operador Financeiro (Usuário Secundário)** | Assistente administrativo ou membro familiar com escopo limitado | Lança despesas/receitas do dia a dia | Fluxos rápidos de lançamento de entradas, saídas e compras no cartão, sem alterar fechamentos anuais ou permissões da organização. |
| **Visualizador / Auditor (Usuário Secundário)** | Sócio não operacional, familiar ou contador | Consulta relatórios, extratos e DRE | Acesso somente leitura aos contextos autorizados, com rastreabilidade clara entre planejado, realizado e transferências. |

### 1.3. Dores Atuais
- **Mistura patrimonial:** Dificuldade em separar contas pessoais das contas familiares ou empresariais sem perder a visão consolidada da organização.
- **Distorção de resultado por transferências e reservas:** Planilhas comuns frequentemente tratam transferências entre contas ou aportes em poupança/reservas como despesas ou receitas, distorcendo o resultado mensal.
- **Dupla contagem no cartão de crédito:** Contabilizar a compra parcelada e novamente o pagamento integral da fatura como duas despesas distintas.
- **Sobrescrita do planejamento:** Atualizar o valor previsto de uma conta variável (ex.: energia) pelo valor pago apaga a referência original, impedindo análise de desvios.
- **Perda de continuidade entre anos:** Ao virar o ano, planilhas novas perdem parcelamentos em andamento, reservas acumuladas e o histórico de variação para embasar o orçamento do novo ano.
- **Falta de controle de liquidez real vs. reservas:** Sensação falsa de saldo disponível quando o dinheiro na conta já está destinado a metas ou reservas, sem alerta de cobertura.
- **Imprecisão monetária e falta de suporte multimoeda:** Erros de arredondamento/dízimas em parcelamentos e dificuldade em operar contas e gastos em moedas diferentes com conversão consistente.

### 1.4. Objetivos do Produto
- Centralizar múltiplos contextos financeiros independentes dentro de uma organização com isolamento estrito entre clientes (tenants).
- Garantir integridade financeira absoluta: transferências neutras, reservas não contabilizadas como despesas, faturas sem dupla contagem e precisão monetária exata.
- Integrar o dia a dia operacional (extrato, conciliação, cartões) à gestão estratégica (reservas, projeções futuras, simulações e ciclos anuais explicáveis).
- Suportar múltiplas moedas nativamente, com histórico de cotação diária e conversor interno.

### 1.5. Jornadas Principais de Uso
1. **Implantação e Estruturação:** Usuário principal cria a organização, define a moeda base, configura contextos financeiros (ex.: Pessoal, Família, Empresa), cadastra contas, categorias e cartões, e convida usuários secundários com permissões específicas por contexto.
2. **Rotina Operacional e Conciliação:** Usuário lança ou confirma receitas, despesas, compras no cartão (à vista ou parceladas) e transferências; compara o saldo calculado com o saldo bancário real na conciliação, gerando ajustes auditáveis quando houver divergência.
3. **Gestão de Reservas e Liquidez:** Usuário cria metas/reservas, realiza aportes (destinações) e monitora o saldo livre real; caso a liquidez bancária caia abaixo do reservado, recebe alerta imediato de **Reserva Descoberta**.
4. **Ciclo de Cartão de Crédito:** Usuário acompanha faturas abertas e futuras, verifica impacto no DRE no mês do vencimento da fatura e realiza pagamento integral ou parcial (com rolagem do saldo remanescente e encargos/juros para o mês subsequente).
5. **Planejamento e Fechamento Anual:** Usuário revisa o ciclo anual encerrado com sugestões inteligentes por natureza de conta, ajusta valores manualmente se desejar, confirma o próximo ciclo e acompanha projeções e simulações sem alterar o histórico.

---

## 2. Requisitos Funcionais (RF)

### Módulo 1 — Fundação, Multi-Tenancy, Autenticação, Permissões e Categorias

- **RF-001 (Organizações / Tenants Isolados):** O sistema deve permitir o cadastro e gerenciamento de organizações independentes, cada qual atuando como fronteira estrita de isolamento para usuários, contextos financeiros, contas, movimentações, cartões, reservas, planejamentos, cotações customizadas e relatórios.
- **RF-002 (Autenticação Própria):** O sistema deve prover fluxo próprio de autenticação por credenciais (cadastro inicial da conta/organização, login, logout, alteração e recuperação segura de senha), sem dependência obrigatória de provedores externos de identidade.
- **RF-003 (Gestão de Usuários da Organização):** O usuário principal (proprietário da organização) deve poder convidar usuários secundários, visualizar o status dos convites, ativar, desativar ou revogar acessos a qualquer momento.
- **RF-004 (Permissões Granulares e Extensíveis):** O sistema deve suportar perfis iniciais (Proprietário/Administrador, Gestor Financeiro, Operador e Visualizador) associados a permissões específicas por contexto financeiro e por tipo de operação (ex.: visualizar, lançar, editar, estornar, conciliar, fechar ciclo, gerenciar usuários), permitindo evolução de regras sem rigidez exclusiva a perfis fixos.
- **RF-005 (Gestão de Contextos Financeiros):** Dentro de uma organização, o sistema deve permitir criar, editar, arquivar e alternar entre múltiplos contextos financeiros independentes (ex.: Finanças Pessoais, Finanças Familiares, Pequena Empresa, Profissional Autônomo), definindo nome, tipo/finalidade, moeda padrão do contexto e fuso horário de referência.
- **RF-006 (Visão Individual, Consolidada e Comparativa de Contextos):** O sistema deve permitir consultar um contexto isoladamente, visualizar informações consolidadas de múltiplos contextos autorizados da organização ou compará-los lado a lado, mantendo a separação patrimonial (identificando a qual contexto pertence cada conta, reserva e obrigação).
- **RF-007 (Categorias e Subcategorias por Contexto):** Cada contexto financeiro deve possuir árvore própria de categorias e subcategorias personalizadas classificadas por natureza (Receita ou Despesa), permitindo criação, edição e inativação (preservando o vínculo em lançamentos históricos).
- **RF-008 (Separação Semântica de Categorias):** O sistema deve impedir que categorias sejam utilizadas em substituição a contas financeiras ou contextos (ex.: receitas, despesas e transferências devem sempre explicitar conta e contexto de origem/destino, independentemente da categoria).
- **RF-009 (Trilha de Auditoria Imutável):** O sistema deve registrar automaticamente log de auditoria para operações críticas (criação/alteração/cancelamento/estorno de movimentações realizadas, ajustes de conciliação, transferências intercontexto, alterações de fatura/rolagem, fechamento/abertura de ciclos anuais, alterações em ciclos fechados e alterações de permissões), registrando usuário ator, data/hora, organização, contexto, ação e resumo dos valores antes/depois.

### Módulo 2 — Núcleo Financeiro (Contas, Movimentações, Transferências, Conciliação e Planejado vs. Realizado)

- **RF-010 (Cadastro e Ciclo de Vida de Contas Financeiras):** O sistema deve permitir criar, editar e arquivar contas financeiras (conta corrente, conta poupança, carteira digital, dinheiro físico, conta de investimentos e outras contas patrimoniais), informando nome, instituição financeira, tipo, contexto financeiro, moeda da conta, saldo inicial, data do saldo inicial e situação (`Ativa` ou `Arquivada`). Contas arquivadas não aceitam novos lançamentos operacionais, preservando integralmente o histórico.
- **RF-011 (Saldo Calculado Derivado):** O saldo atual e o saldo em qualquer data de referência de uma conta financeira devem ser calculados exclusivamente a partir do saldo inicial mais todas as movimentações confirmadas/liquidadas até aquela data, sendo vedada a edição direta do saldo sem registro de movimentação ou ajuste auditável.
- **RF-012 (Registro de Receitas e Despesas):** O sistema deve permitir registrar receitas e despesas contendo: descrição, valor planejado, valor realizado, moeda, tipo, contexto financeiro, conta financeira, categoria, subcategoria (opcional), data de competência, data de vencimento, data de pagamento/recebimento (liquidação), situação, referência de recorrência/compromisso (quando aplicável), observações e anexos (comprovantes).
- **RF-013 (Estados e Dimensões Temporais das Movimentações):** O sistema deve manter distinção explícita entre data de competência, data de vencimento e data de liquidação, gerenciando as situações: `Previsto`, `Pendente`, `Parcialmente realizado`, `Realizado`, `Atrasado` e `Cancelado`.
- **RF-014 (Liquidação Total e Parcial):** O sistema deve permitir liquidar total ou parcialmente uma conta a pagar ou a receber. Na liquidação parcial, o valor efetivamente pago/recebido sensibiliza o saldo bancário na data da liquidação, o status passa a `Parcialmente realizado` e o saldo remanescente permanece rastreável para quitação posterior.
- **RF-015 (Preservação Independente de Planejado vs. Realizado):** O sistema deve manter o valor planejado e o valor realizado de forma independente em todas as movimentações e projeções. A confirmação de um valor realizado divergente (ex.: planejado R$ 200,00 e realizado R$ 240,00) jamais pode sobrescrever o valor planejado original, devendo calcular e exibir a variação absoluta e percentual.
- **RF-016 (Proibição de Exclusão Silenciosa e Correções Auditáveis):** Movimentações já realizadas/liquidadas não podem ser removidas fisicamente de forma silenciosa. Correções devem ser executadas por meio de cancelamento rastreável, estorno (lançamento inverso vinculado) ou lançamento de ajuste auditável, preservando a integridade do extrato e da auditoria.
- **RF-017 (Transferências Intra-Contexto):** O sistema deve permitir transferências entre contas do mesmo contexto financeiro gerando, de forma atômica, duas pontas vinculadas (saída na conta origem e entrada na conta destino), sem contabilizar a operação como receita ou despesa no resultado/DRE.
- **RF-018 (Transferências Entre Contextos — Regra PO #7):** O sistema deve permitir transferências entre contas pertencentes a contextos financeiros distintos da mesma organização, gerando atomicamente duas movimentações relacionadas e rastreáveis entre origem e destino, mantendo a operação **patrimonialmente neutra** (não contabilizada como receita nem despesa na consolidação) e **exigindo preenchimento obrigatório do campo de descrição/observação** para justificar a movimentação intercontexto.
- **RF-019 (Extrato e Fluxos Rápidos de Lançamento):** O sistema deve oferecer consulta de extrato por conta e por contexto com filtros por período, situação, categoria, tipo e busca textual, além de fluxos rápidos de lançamento, duplicação e liquidação em poucos passos.
- **RF-020 (Conciliação Bancária e Ajuste Auditável — Regra PO #10):** O sistema deve prover módulo de conciliação por conta financeira, permitindo ao usuário informar o saldo real constatado no banco/extrato em uma data de referência. O sistema deve comparar o saldo calculado com o saldo informado e, caso haja divergência, permitir gerar um **lançamento de ajuste de conciliação auditável** (positivo ou negativo, com justificativa e valores antes/depois registrados em auditoria) para alinhar o saldo calculado à realidade.
- **RF-021 (Permissão do Usuário Principal na Conciliação — Regra PO #10):** O usuário principal (proprietário da organização/conta) deve possuir permissão integral e irrestrita para executar conciliações e confirmar lançamentos de ajuste de saldo; usuários secundários dependem de permissão explícita atribuída ao respectivo contexto/operação.

### Módulo 3 — Recorrências

- **RF-022 (Cadastro de Regras de Recorrência):** O sistema deve permitir cadastrar regras de recorrência separadas dos lançamentos individuais, aplicáveis a receitas, despesas e aportes programados em reservas, contendo: descrição, tipo, valor padrão, moeda, frequência, data inicial, data final opcional, dia de vencimento, contexto financeiro, conta relacionada opcional, categoria/subcategoria e situação (`Ativa`, `Pausada`, `Encerrada`).
- **RF-023 (Frequências Suportadas e Calendário):** O sistema deve suportar as frequências `Diária`, `Semanal`, `Quinzenal`, `Mensal`, `Bimestral`, `Trimestral`, `Semestral`, `Anual` e `Personalizada` (ex.: a cada N dias ou meses), tratando adequadamente vencimentos em dias 29, 30 ou 31 em meses mais curtos (ajustando para o último dia útil ou último dia do mês conforme configuração da regra).
- **RF-024 (Geração Idempotente de Ocorrências):** O sistema deve gerar automaticamente ocorrências financeiras previstas/pendentes vinculadas à regra dentro do horizonte de planejamento configurado (ou ciclo anual ativo), garantindo idempotência para nunca gerar lançamentos duplicados para o mesmo período de competência/ocorrência.
- **RF-025 (Edição Granular de Ocorrências):** Ao editar uma ocorrência oriunda de regra de recorrência, o usuário deve poder escolher explicitamente o escopo da alteração:
  1. `Apenas esta ocorrência`;
  2. `Esta e as próximas ocorrências futuras não realizadas`;
  3. `Toda a regra`, atualizando o modelo e ocorrências futuras sem jamais sobrescrever ou alterar ocorrências já liquidadas/realizadas.
- **RF-026 (Sinalização de Desvio Recorrente):** Quando múltiplas ocorrências consecutivas realizadas apresentarem variação relevante em relação ao valor padrão da recorrência, o sistema poderá sugerir a revisão do valor padrão para ocorrências futuras, aplicando a alteração apenas mediante confirmação expressa do usuário.

### Módulo 4 — Ciclos Anuais, Planejamento, Compromissos Limitados e Simulações

- **RF-027 (Gestão de Ciclos Financeiros Anuais):** Cada contexto financeiro deve organizar seu planejamento ordinário em ciclos anuais (ex.: 2026, 2027), com data inicial, data final, situação (`Em Planejamento`, `Ativo`, `Fechado`), metas de receitas, metas de despesas, projeções de reservas, compromissos vinculados e relatório de fechamento.
- **RF-028 (Preservação Histórica em Ciclos Fechados):** O fechamento de um ciclo anual deve congelar o histórico de valores planejados, valores realizados, datas originais e compromissos liquidados, impedindo sobrescritas silenciosas. Correções excepcionais em ciclos fechados devem exigir permissão elevada e gerar registro explícito na trilha de auditoria.
- **RF-029 (Análise de Fechamento Anual):** No processo de encerramento de um ciclo, o sistema deve consolidar automaticamente todas as contas/recorrências a pagar e receber do período, apresentando para cada item: valor originalmente projetado, total realizado no ciclo, média mensal realizada, quantidade de ocorrências, diferença entre projetado e realizado e histórico de variação ao longo dos meses.
- **RF-030 (Motor de Sugestões Explicáveis por Natureza da Conta):** Ao gerar sugestões de orçamento para o próximo ciclo anual, o sistema não deve aplicar média simples indistintamente; deve respeitar a natureza da conta/regra e exibir ao usuário a justificativa da sugestão:
  - *Despesas variáveis contínuas (ex.: energia, água):* sugerir média mensal realizada no ciclo anterior;
  - *Receitas/despesas contratuais fixas (ex.: salário, aluguel):* considerar o valor vigente/contratual e frequência configurada;
  - *Obrigações anuais ou periódicas específicas (ex.: IPTU, IPVA):* preservar o valor total e os meses reais de vencimento (sem diluir em despesa mensal realizada fictícia, permitindo vincular planejamento mensal de reserva);
  - *Receitas/despesas sazonais:* considerar apenas os meses históricos de ocorrência;
  - *Contas sem histórico suficiente:* sinalizar explicitamente como sem histórico para definição manual;
  - *Objetivos finitos (ex.: viagem):* tratar como reserva/objetivo, não como despesa contínua perpétua;
  - *Compromissos limitados e parcelamentos:* não recriar por média; transportar apenas as parcelas restantes até o encerramento natural.
- **RF-031 (Tela de Revisão e Confirmação do Próximo Ciclo):** O sistema deve apresentar tela de revisão com os valores do ciclo anterior, média realizada, sugestão calculada com explicação, campo de ajuste manual e justificativa opcional. O usuário deve poder aceitar sugestões em lote ou individualmente, alterar valores, remover ou adicionar projeções, exigindo confirmação explícita para efetivar a criação do novo ciclo.
- **RF-032 (Compromissos Limitados, Financiamentos e Contratos):** O sistema deve permitir cadastrar compromissos financeiros com prazo ou quantidade de parcelas definida (financiamentos, empréstimos, consórcios, seguros com vigência, contratos), registrando valor total, valor das parcelas, quantidade/duração, data inicial, data final, frequência, situação e histórico de pagamentos.
- **RF-033 (Continuidade entre Ciclos e Renegociação de Compromissos):** Compromissos limitados e parcelamentos devem atravessar naturalmente múltiplos ciclos anuais mantendo suas datas e valores originais sem duplicação. Em casos de antecipação, quitação antecipada ou renegociação, o sistema deve atualizar apenas as projeções futuras afetadas, preservando o histórico já pago.
- **RF-034 (Visão de Projeções Mensais e Anuais):** O sistema deve disponibilizar visão temporal abrangendo qualquer mês ou ano, consolidando: receitas previstas e realizadas, despesas previstas e realizadas, aportes em reservas, compromissos financeiros, saldo inicial, saldo final projetado e saldo livre projetado.
- **RF-035 (Simulações What-If Isoladas):** O sistema deve permitir criar cenários de simulação financeira (ex.: aumento de salário, mudança de aluguel, nova contratação, compra parcelada, nova reserva ou corte de gastos) e visualizar seu impacto nas projeções futuras e fluxo de caixa. Nenhuma simulação pode alterar o planejamento oficial nem o saldo real sem ação explícita de efetivação pelo usuário.

### Módulo 5 — Reservas Financeiras

- **RF-036 (Cadastro e Gestão de Reservas):** O sistema deve permitir criar e gerenciar reservas financeiras para objetivos ou compromissos futuros (ex.: emergência, viagem, IPTU, IPVA, manutenção, investimentos planejados), informando nome, descrição, contexto financeiro, moeda, valor-meta opcional, data desejada opcional, valor acumulado, aporte planejado, conta vinculada opcional, situação (`Ativa`, `Concluída`, `Cancelada`) e histórico completo.
- **RF-037 (Aportes em Reserva sem Geração de Despesa):** O registro de aporte em uma reserva representa uma destinação interna de liquidez e **não deve ser contabilizado como despesa** no DRE/resultado nem como saída bancária (exceto quando acompanhado de transferência real entre contas, a qual continua sendo uma transferência neutra).
- **RF-038 (Utilização / Resgate de Reservas):** O sistema deve permitir resgatar total ou parcialmente o saldo de uma reserva, oferecendo duas finalidades rastreáveis:
  1. *Devolução ao saldo livre:* reduz o saldo reservado e libera o respectivo montante para o saldo livre sem gerar receita;
  2. *Utilização vinculada a uma despesa real:* associa o resgate da reserva à liquidação de uma despesa registrada no contexto (ex.: pagamento da viagem ou do IPTU), garantindo que o gasto seja refletido como despesa apenas uma vez e baixando a reserva utilizada.
- **RF-039 (Diferenciação Explícita dos Quatro Saldos):** O sistema deve calcular e exibir distintamente, por contexto (e na consolidação):
  1. **Saldo Bancário (Dinheiro Existente):** soma dos saldos atuais das contas financeiras ativas;
  2. **Saldo Reservado:** soma dos saldos acumulados nas reservas ativas;
  3. **Saldo Comprometido:** soma das obrigações financeiras pendentes/comprometidas aplicáveis ao horizonte operacional;
  4. **Saldo Livre:** parcela do dinheiro existente que não está alocada em reservas nem comprometida.
- **RF-040 (Alerta de Reserva Descoberta — Regra PO #9):** O sistema deve monitorar continuamente a relação entre a liquidez bancária real e o total reservado. Sempre que o saldo bancário real disponível (seja na conta vinculada ou na liquidez do contexto) ficar **abaixo do total acumulado em reservas**, o sistema deve emitir imediatamente um **alerta visual destacado e notificável de "Reserva Descoberta"**, exibindo o valor exato do déficit de cobertura, sem impedir o registro de movimentações reais ocorridas.
- **RF-041 (Aportes Recorrentes em Reservas):** O usuário deve poder programar aportes recorrentes para uma reserva (integrados ao módulo de recorrências e projeções), permitindo o acompanhamento entre aporte planejado versus realizado.
- **RF-042 (Travessia de Reservas entre Ciclos Anuais):** Ao iniciar um novo ciclo anual, todas as reservas ativas devem atravessar o ciclo preservando seu saldo acumulado, histórico de aportes e destinação original, permitindo reavaliar a meta e recalcular os aportes mensais necessários. Reservas marcadas como `Concluída` não devem ser recriadas automaticamente no novo ciclo.

### Módulo 6 — Cartões de Crédito, Parcelamentos e Faturas

- **RF-043 (Cadastro de Cartões de Crédito):** O sistema deve permitir cadastrar múltiplos cartões de crédito por contexto financeiro, contendo: nome, instituição emissora, titular, moeda principal do cartão, limite total, dia de fechamento, dia de vencimento, conta financeira padrão para pagamento, situação (`Ativo`, `Bloqueado`, `Cancelado`) e parâmetros opcionais de encargos/juros rotativos.
- **RF-044 (Registro de Compras à Vista e Parceladas):** O sistema deve permitir registrar compras à vista e parceladas no cartão (informando descrição, valor total, quantidade de parcelas, data da compra, categoria/subcategoria, contexto e observações), associando automaticamente cada parcela à respectiva fatura conforme a relação entre a data da compra e o dia de fechamento do cartão.
- **RF-045 (Parcelamento Exato e Travessia de Ciclos — Regra PO #12):** Ao dividir uma compra em N parcelas, o sistema deve garantir que a soma exata das N parcelas seja igual ao valor total da compra (sem dízimas ou perda/sobra de centavos), projetando corretamente todas as parcelas futuras nos meses correspondentes, inclusive quando o parcelamento iniciar em um ano e terminar no(s) ano(s) seguinte(s).
- **RF-046 (Cálculo de Limite Disponível):** O sistema deve calcular em tempo real o limite disponível do cartão subtraindo do limite total o somatório de todas as compras, parcelas futuras em aberto e eventuais saldos rotativos/encargos ainda não liquidados, recompondo o limite proporcionalmente conforme pagamentos e estornos forem confirmados.
- **RF-047 (Gestão e Estados da Fatura):** O sistema deve consolidar automaticamente as compras/parcelas em faturas por período de referência (data de fechamento e data de vencimento), mantendo valor total, valor pago, saldo pendente/rolado e situação (`Aberta`, `Fechada`, `Parcialmente paga`, `Paga`, `Atrasada`, `Rolada`).
- **RF-048 (Impacto da Despesa de Cartão no DRE por Vencimento da Fatura — Regra PO #6):** As compras e parcelas lançadas no cartão de crédito devem ser contabilizadas como despesa no resultado/DRE **no mês da data de vencimento da fatura à qual pertencem**, independentemente do dia exato da compra ou da data efetiva de pagamento da fatura.
- **RF-049 (Liquidação Integral de Fatura sem Duplicidade):** O pagamento da fatura deve debitar o valor pago na conta financeira selecionada, atualizar o status da fatura para `Paga` e liquidar as obrigações daquela fatura, sendo **estritamente proibido contabilizar o pagamento da fatura como uma nova despesa no DRE**.
- **RF-050 (Pagamento Parcial de Fatura e Rolagem de Saldo Devedor — Regra PO #8):** Quando o usuário registrar pagamento parcial em uma fatura, o sistema deve:
  1. Debitar o valor efetivamente pago na conta financeira;
  2. Marcar a fatura atual como `Parcialmente paga` (ou `Rolada` ao transferir o remanescente);
  3. Projetar e transferir o **saldo remanescente** automaticamente para a fatura do mês subsequente (evitando contagem dupla do saldo devedor entre faturas);
  4. Permitir o **acréscimo manual ou automático de juros, multa e encargos** na fatura subsequente sobre o saldo rolado;
  5. Garantir que o valor principal rolado não seja duplicado como compra/despesa novamente no DRE, enquanto os **novos juros/encargos acrescidos** sejam devidamente registrados como despesa financeira na fatura subsequente (impactando o DRE do vencimento daquela fatura).
- **RF-051 (Estorno no Cartão):** O sistema deve permitir registrar estornos (totais ou parciais) vinculados a compras ou diretamente como crédito na fatura, abatendo o saldo da fatura correspondente, restaurando o limite disponível e ajustando o impacto no DRE do respectivo vencimento.
- **RF-052 (Antecipação de Parcelas):** O sistema deve permitir antecipar uma ou mais parcelas futuras de uma compra parcelada para a fatura atual ou uma fatura alvo (com eventual registro de desconto por antecipação), atualizando faturas futuras, limite e projeções de DRE sem corromper parcelas já pagas.

### Módulo 7 — Relatórios, Fluxo de Caixa, DRE e Dashboard

- **RF-053 (Dashboard Gerencial):** O sistema deve apresentar painel executivo por contexto ou consolidado exibindo: saldo total, saldo livre, saldo reservado, saldo comprometido, alertas financeiros ativos (destacando **Reserva Descoberta**, contas/faturas atrasadas e vencimentos próximos), receitas do mês, despesas do mês, resultado mensal, compromissos futuros e evolução das reservas.
- **RF-054 (Relatório de Fluxo de Caixa):** O sistema deve gerar relatório de fluxo de caixa (realizado e projetado por dia, semana ou mês) considerando saldo inicial, entradas, saídas, liquidações de contas, pagamentos de faturas de cartão, pagamentos de parcelas/financiamentos e transferências entre contas, mantendo distinção clara entre movimentação de caixa e destinação em reservas.
- **RF-055 (Demonstrativo de Resultado Gerencial — DRE):** O sistema deve gerar relatório de resultado (DRE) por período e contexto (ou consolidado), obedecendo às regras de competência do produto: despesas de cartão alocadas no mês de vencimento da fatura (PO #6), transferências intra e intercontexto neutras (PO #7), aportes em reservas neutros e juros/encargos de rolagem contabilizados como despesa financeira.
- **RF-056 (Relatórios Analíticos e de Acompanhamento):** O sistema deve fornecer relatórios filtráveis de:
  - Despesas por categoria e subcategoria;
  - Receitas por origem/categoria;
  - Planejado versus Realizado (com valor planejado original, realizado, desvio R$/moeda e desvio %);
  - Evolução patrimonial ao longo do tempo;
  - Contas a pagar e Contas a receber (por vencimento e situação);
  - Faturas atuais, futuras e histórico de cartões;
  - Parcelamentos e compromissos limitados em aberto.
- **RF-057 (Evolução Anual e Comparação entre Ciclos):** O sistema deve permitir visualizar a evolução financeira mês a mês ao longo de um ciclo anual e comparar múltiplos ciclos anuais lado a lado (ex.: 2026 vs. 2027) por categoria, contexto e resultado.
- **RF-058 (Consolidação e Comparação entre Contextos):** O sistema deve oferecer visão consolidada e comparativa entre múltiplos contextos da mesma organização, anulando automaticamente os efeitos de transferências intercontexto nos totais consolidados de receitas e despesas, ao mesmo tempo em que preserva o detalhamento por contexto.
- **RF-059 (Exportação de Dados e Relatórios):** O sistema deve permitir exportar extratos e relatórios financeiros principais (em formatos abertos como CSV e visualização imprimível/PDF) respeitando integralmente o contexto e as permissões do usuário autenticado.

### Módulo 8 — Multimoeda e Precisão Monetária

- **RF-060 (Suporte Nativo a Múltiplas Moedas):** O sistema deve suportar nativamente operações em múltiplas moedas (padrão ISO 4217, como BRL, USD, EUR, GBP, entre outras), permitindo definir uma moeda base padrão para a organização, moeda padrão por contexto financeiro e moeda específica para cada conta, cartão de crédito, reserva e movimentação.
- **RF-061 (Gestão e Histórico de Cotações Diárias — Regra PO #11):** O sistema deve manter base histórica de cotações diárias entre pares de moedas (com atualização diária automática e suporte a inserção/ajuste manual auditável). Cotações históricas associadas a datas passadas ou lançamentos confirmados não devem ser alteradas retroativamente de forma silenciosa, garantindo estabilidade dos relatórios históricos.
- **RF-062 (Conversor Interno de Moedas — Regra PO #11):** O sistema deve disponibilizar um conversor interno de moedas acessível diretamente na interface principal e integrado aos fluxos de lançamento, transferência intermoeda e simulação, exibindo a cotação diária vigente na data selecionada, o valor convertido e permitindo informar taxa efetiva customizada (ex.: cotação efetiva com spread/IOF aplicada na operação real).
- **RF-063 (Operações e Transferências Intermoedas):** Ao realizar transferência ou movimentação entre moedas distintas (ex.: saída de conta em USD para entrada em conta em BRL), o sistema deve registrar atomicamente os valores exatos nas moedas de origem e destino, a taxa de conversão aplicada e a referência de cotação, garantindo rastreabilidade e neutralidade na consolidação na moeda base.
- **RF-064 (Consolidação Multimoeda):** Nos dashboards e relatórios consolidados envolvendo contas/contextos de moedas diferentes, o sistema deve converter todos os montantes para a moeda de visualização selecionada pelo usuário utilizando a cotação apropriada ao período/operação, mantendo visível a indicação de moeda original e taxa aplicada.
- **RF-065 (Precisão Monetária Estrita — Regra PO #12):** O sistema deve executar todos os cálculos financeiros sem utilização de ponto flutuante binário, utilizando representação numérica decimal exata ou inteira em subunidades mínimas da moeda, respeitando a quantidade de casas decimais oficial de cada moeda (ex.: 2 casas para BRL/USD/EUR, 0 para JPY).
- **RF-066 (Arredondamento Padronizado e Sem Dízimas):** Todo cálculo sujeito a divisão, juros ou conversão cambial deve aplicar regra de arredondamento determinística e padronizada em todo o sistema, e qualquer rateio em parcelas deve ajustar os centavos residuais de modo que o somatório das partes seja matematicamente idêntico ao todo, sem dízimas infinitas ou sobras ocultas.

---

## 3. Requisitos Não Funcionais (RNF)

### 3.1. Segurança e Isolamento Multi-Tenant
- **RNF-001 (Isolamento Estrito entre Organizações):** Todas as consultas, operações e integrações devem impor isolamento lógico e de dados por organização (`organization_id`) tanto na camada de regra de negócio/aplicação quanto no banco de dados (Row-Level Security — RLS), impedindo qualquer vazamento ou manipulação cruzada de dados.
- **RNF-002 (Proteção contra IDOR e Validação de Sessão):** Identificadores enviados pelo cliente jamais devem ser confiados isoladamente; a autorização deve validar a identidade autenticada, a organização ativa, as permissões por contexto financeiro e a titularidade do recurso solicitado antes de qualquer leitura ou escrita.
- **RNF-003 (Segurança de Credenciais e Sessões):** Senhas devem ser armazenadas exclusivamente com hash criptográfico resistente com salt (Argon2 ou Bcrypt) e sessões autenticadas por token JWT assinado com expiração adequada, renovação controlada e revogação/invalidação segura.
- **RNF-004 (Auditoria e Não Repúdio):** Registros de auditoria financeira devem ser somente acréscimo (append-only) para usuários da organização, protegidos contra edição ou exclusão via interface ou API operacional.

### 3.2. Integridade Financeira, Confiabilidade e Atomicidade
- **RNF-005 (Atomicidade Transacional):** Operações financeiras compostas (transferências intra e intercontexto, pagamento de fatura, rolagem de saldo devedor, criação de compra parcelada, ajuste de conciliação e fechamento de ciclo anual) devem ser executadas em transações atômicas de banco de dados (tudo ou nada), prevenindo estados parciais inconsistentes.
- **RNF-006 (Zero Ponto Flutuante Binário):** É estritamente proibido o uso de tipos ou operações em ponto flutuante binário para armazenar ou calcular valores monetários e taxas financeiras.
- **RNF-007 (Idempotência Operacional):** Processos automáticos ou acionados pelo usuário como geração de ocorrências recorrentes, rolagem de faturas e atualização diária de cotações devem ser idempotentes, evitando duplicidades em caso de reexecução ou falhas transitórias de rede.
- **RNF-008 (Backup e Recuperação):** O ambiente de banco de dados deve possuir rotina automatizada de backup consistente e procedimento testável de restauração para recuperação de desastres sem perda de integridade financeira.

### 3.3. Desempenho e Escalabilidade
- **RNF-009 (Latência de Operações Cotidianas):** Operações de lançamento rápido, atualização de saldo e consulta de extrato paginado devem responder em tempo percebido como instantâneo (meta p95 < 300 ms em condições normais de operação para volumes típicos de uma organização).
- **RNF-010 (Eficiência em Consolidações Anuais):** Consultas analíticas (fechamento anual, DRE de 12 meses, fluxo de caixa anual e consolidação multicontexto/multimoeda) devem responder em tempo ágil (meta p95 < 1,5 s) para histórico de múltiplos anos sem degradação perceptível.

### 3.4. Usabilidade, Experiência e Acessibilidade
- **RNF-011 (Estética Profissional e Funcional):** A interface deve adotar design limpo, sóbrio e de alta densidade informacional útil (tabelas funcionais, hierarquia tipográfica clara, alinhamento tabular de valores monetários e filtros intuitivos), evitando excessos puramente decorativos (gradientes exagerados, neon, animações supérfluas ou fragmentação excessiva em cards).
- **RNF-012 (Eficiência Operacional e Fluxos Rápidos):** Lançamentos frequentes (despesas rápidas, baixas de pagamento, transferências e conversor de moedas) não devem exigir preenchimento de formulários extensos desnecessários, oferecendo padrões inteligentes e entrada ágil.
- **RNF-013 (Estados Vazios, Feedback e Responsividade):** Todas as telas devem apresentar estados vazios orientativos, feedback claro de sucesso/erro/alerta (como Reserva Descoberta), comportamento responsivo para desktop e dispositivos móveis e aderência a boas práticas de acessibilidade (contraste adequado, navegação por teclado e semântica).

### 3.5. Compatibilidade, Fuso Horário e Restrições de Plataforma (PO)
- **RNF-014 (Tratamento de Datas e Fusos Horários):** Datas civis financeiras (vencimento, competência e data da transação) não devem sofrer deslocamentos indevidos de dia por conversão automática de fuso horário UTC; timestamps de auditoria devem preservar precisão temporal em UTC com exibição no fuso do contexto/usuário.
- **RNF-015 (Diretrizes Tecnológicas e de Implantação Aprovadas pelo PO):** Conforme decisão expressa do Product Owner, a construção e entrega do produto devem respeitar:
  - Backend modular em **TypeScript / Deno com Hono**;
  - Frontend em **React** integrado em estrutura de **Monorepo**;
  - Persistência relacional em **PostgreSQL com Drizzle ORM**;
  - Implantação containerizada em servidor local via **NGINX / Docker** sob o domínio **`.gamass.com.br`**, inicialmente como projeto isolado visando evolução futura para substituição do sistema legado Finansys.

---

## 4. Matriz de Rastreabilidade das Regras de Integridade Financeira

| # | Regra Inegociável de Produto / PO | Requisitos Relacionados | Critério Gherkin |
| :---: | :--- | :--- | :--- |
| 1 | Transferências intra e intercontexto são neutras (não são receita/despesa); intercontexto exige descrição/observação (PO #7) | RF-017, RF-018, RF-055, RF-058 | Cenário 02, Cenário 03 |
| 2 | Aporte em reserva não é despesa | RF-037, RF-038, RF-054 | Cenário 05 |
| 3 | Diferenciação de Saldo Bancário, Reservado, Comprometido e Livre + Alerta de Reserva Descoberta (PO #9) | RF-039, RF-040 | Cenário 05, Cenário 06 |
| 4 | Despesa de cartão impacta o DRE no mês de vencimento da fatura (PO #6) e pagamento da fatura não duplica despesa | RF-048, RF-049, RF-055 | Cenário 09 |
| 5 | Pagamento parcial de fatura rola saldo para o mês seguinte com opção de juros/encargos manuais ou automáticos (PO #8) | RF-050 | Cenário 10 |
| 6 | Valores planejados e realizados são independentes | RF-015, RF-056 | Cenário 04 |
| 7 | Histórico realizado não é sobrescrito pelo planejamento do novo ciclo | RF-025, RF-028, RF-031 | Cenário 07, Cenário 11 |
| 8 | Parcelamentos e compromissos limitados atravessam ciclos anuais sem duplicação | RF-030, RF-032, RF-033, RF-045 | Cenário 08 |
| 9 | Simulações não alteram lançamentos ou planejamentos oficiais | RF-035 | Cenário 14 |
| 10 | Toda movimentação confirmada atualiza saldos de forma derivada e atômica; conciliação corrige divergências via ajuste auditável (PO #10) | RF-011, RF-016, RF-020, RF-021, RNF-005 | Cenário 12 |
| 11 | Isolamento absoluto multi-tenant em backend e banco (RLS) | RF-001, RF-004, RNF-001, RNF-002 | Cenário 01 |
| 12 | Multimoeda nativa com cotação diária, conversor interno (PO #11) e precisão monetária sem dízimas/ponto flutuante (PO #12) | RF-045, RF-060 a RF-066, RNF-006 | Cenário 08, Cenário 13 |

---

## 5. Premissas, Dependências Externas, Riscos e Fora de Escopo

### 5.1. Premissas
- Cada organização nasce com um usuário principal (proprietário) e ao menos um contexto financeiro e moeda base configurados no onboarding.
- As movimentações e faturas são inseridas pelo usuário (ou por geração interna de recorrências/parcelamentos do próprio sistema), sem necessidade de captura bancária automática nesta fase.
- Os usuários compreendem a distinção entre saldo bancário e destinação em reservas, utilizando o alerta de Reserva Descoberta como mecanismo preventivo de gestão.

### 5.2. Dependências Externas
- **Provedor de Cotações Cambiais Diárias:** Serviço/API externa para obtenção automática das taxas diárias entre moedas (com mecanismo de fallback manual caso o provedor esteja indisponível).
- **Serviço de Envio de E-mails (SMTP/Transacional):** Necessário para envio de convites a usuários secundários, confirmação e recuperação de senha.
- **Armazenamento de Anexos:** Local ou serviço de armazenamento seguro e isolado por organização para comprovantes de movimentações.

### 5.3. Riscos de Produto e Negócio
- **Risco de Dupla Contagem em Rolagem ou Utilização de Reserva:** Se o saldo rolado de uma fatura parcial ou o uso de uma reserva for tratado sem vínculo explícito, o DRE ou o fluxo de caixa podem duplicar despesas ou dívidas. *Mitigação:* Regras explícitas RF-038 e RF-050 com verificação obrigatória em testes Gherkin e automatizados.
- **Risco de Distorção Cambial Histórica:** Recalcular relatórios passados com a cotação de hoje pode alterar fechamentos históricos já revisados. *Mitigação:* RF-061 garante imutabilidade da cotação registrada em operações liquidadas e períodos fechados.
- **Risco de Complexidade Excessiva na Experiência Inicial:** Excesso de campos obrigatórios pode afastar usuários acostumados com planilhas simples. *Mitigação:* RNF-012 prevê fluxos rápidos com valores padrão inteligentes (moeda do contexto, data de hoje, opções avançadas expansíveis).

### 5.4. Explicitamente Fora de Escopo (Fases Futuras)
- Integração bancária automática via Open Finance / agregadores bancários ou leitura automática de boletos via DDA.
- Emissão de notas fiscais (NF-e / NFS-e), escrituração contábil/fiscal oficial (SPED) ou cálculo tributário automático.
- Gateway de pagamentos, cobrança de assinaturas comerciais SaaS, planos tarifários e gestão multi-assinaturas da plataforma (previstos na Etapa 7 do roadmap de evolução).
- Aplicativos móveis nativos offline-first (iOS/Android); o acesso móvel inicial ocorre via interface web responsiva.

---

## 6. Critérios de Aceitação (Gherkin)

### Cenário 01 — Isolamento Multi-Tenant e Bloqueio contra Acesso Cruzado (IDOR)
```gherkin
Cenário: Bloqueio de acesso cruzado entre organizações distintas
Dado que existem duas organizações independentes "Organização Alfa" e "Organização Beta"
E o usuário "Ana" está autenticado exclusivamente na "Organização Alfa"
E existe uma conta bancária com identificador "CONTA-BETA-01" pertencente à "Organização Beta"
Quando "Ana" tenta consultar ou alterar o extrato ou os dados de "CONTA-BETA-01" informando diretamente seu identificador
Então o sistema deve rejeitar a solicitação com erro de acesso negado ou recurso não encontrado
E nenhuma informação financeira da "Organização Beta" deve ser retornada ou modificada
E a tentativa anômala deve ser registrada nos logs de segurança/auditoria
```

### Cenário 02 — Transferência Intra-Contexto Neutra no Resultado
```gherkin
Cenário: Transferência entre duas contas do mesmo contexto preserva o patrimônio e não gera receita nem despesa
Dado que o contexto "Finanças Pessoais" possui a conta "Conta Corrente" com saldo de R$ 2.000,00 e a conta "Poupança" com saldo de R$ 1.000,00
E o resultado (DRE) acumulado do mês atual no contexto é de R$ 3.500,00 em receitas e R$ 1.500,00 em despesas
Quando o usuário registra uma transferência de R$ 500,00 da "Conta Corrente" para a "Poupança"
Então o saldo da "Conta Corrente" deve passar para R$ 1.500,00
E o saldo da "Poupança" deve passar para R$ 1.500,00
E o patrimônio total do contexto deve permanecer exatamente em R$ 3.000,00
E o DRE do mês deve manter exatamente R$ 3.500,00 em receitas e R$ 1.500,00 em despesas
```

### Cenário 03 — Transferência Entre Contextos Neutra Patrimonialmente com Observação Obrigatória
```gherkin
Cenário: Transferência entre contextos distintos exige descrição/observação e mantém neutralidade na consolidação
Dado que a organização possui os contextos "Empresa" (Conta PJ com R$ 10.000,00) e "Pessoal" (Conta PF com R$ 1.000,00)
Quando o usuário tenta transferir R$ 2.000,00 da "Conta PJ" para a "Conta PF" deixando o campo descrição/observação em branco
Então o sistema deve impedir a conclusão da operação e exigir o preenchimento da descrição/observação
Quando o usuário preenche a descrição "Repasse entre caixa da empresa e conta pessoal" e confirma a transferência
Então a "Conta PJ" deve ser debitada para R$ 8.000,00 e a "Conta PF" creditada para R$ 3.000,00 em operação atômica vinculada
E a visão consolidada da organização deve manter o patrimônio total em R$ 11.000,00 sem contabilizar receita ou despesa adicional no DRE consolidado
```

### Cenário 04 — Independência entre Planejado e Realizado em Despesa Variável
```gherkin
Cenário: Liquidação de despesa variável com valor divergente preserva o valor planejado original
Dado que existe uma despesa prevista de "Energia Elétrica" para o mês atual com valor planejado de R$ 200,00 e situação "Pendente"
Quando o usuário registra o pagamento/liquidação dessa despesa no valor realizado de R$ 240,00
Então a movimentação deve passar para a situação "Realizado"
E o valor planejado exibido deve permanecer exatamente em R$ 200,00
E o valor realizado exibido deve ser R$ 240,00
E o relatório de "Planejado versus Realizado" deve indicar uma variação positiva de despesa de R$ 40,00 (ou +20,00%)
```

### Cenário 05 — Aporte em Reserva sem Despesa Indevida e Diferenciação de Saldos
```gherkin
Cenário: Destinação de recursos para reserva reduz o saldo livre sem registrar despesa
Dado que o contexto "Pessoal" possui saldo bancário real total de R$ 5.000,00, saldo reservado de R$ 0,00 e saldo comprometido de R$ 0,00
Quando o usuário cria a reserva "Viagem" e realiza um aporte de R$ 1.000,00 e na reserva "Emergência" realiza um aporte de R$ 1.500,00
Então o saldo bancário real deve permanecer exatamente em R$ 5.000,00
E o saldo reservado total deve passar para R$ 2.500,00
E o saldo livre exibido no dashboard deve passar para R$ 2.500,00
E nenhuma despesa de R$ 2.500,00 deve ser registrada no extrato bancário ou no DRE do mês
```

### Cenário 06 — Emissão de Alerta de Reserva Descoberta
```gherkin
Cenário: Sistema emite alerta de Reserva Descoberta quando a liquidez bancária fica inferior ao total reservado
Dado que o contexto "Pessoal" possui saldo bancário real de R$ 2.500,00 e um total acumulado em reservas de R$ 2.500,00
Quando o usuário registra e liquida uma despesa emergencial de R$ 600,00 na conta bancária
Então o saldo bancário real deve ser atualizado para R$ 1.900,00 (a despesa real não deve ser bloqueada)
E o sistema deve emitir imediatamente um alerta de "Reserva Descoberta"
E o alerta deve informar o déficit de cobertura de R$ 600,00 entre o total reservado (R$ 2.500,00) e a liquidez bancária real (R$ 1.900,00)
```

### Cenário 07 — Geração Idempotente de Recorrências e Edição Granular
```gherkin
Cenário: Edição de regra de recorrência preserva ocorrências já realizadas e não duplica lançamentos
Dado que existe uma regra de recorrência mensal de "Internet" no valor de R$ 100,00 de janeiro a dezembro de 2026
E as ocorrências de janeiro e fevereiro de 2026 já estão na situação "Realizado" com valor pago de R$ 100,00
Quando o usuário edita a ocorrência de março para R$ 120,00 escolhendo a opção "Esta e as próximas"
Então as ocorrências realizadas de janeiro e fevereiro devem permanecer inalteradas em R$ 100,00
E as ocorrências de março a dezembro de 2026 devem passar a apresentar valor planejado de R$ 120,00
E uma nova execução do processo gerador de recorrências para 2026 não deve criar ocorrências duplicadas em nenhum mês
```

### Cenário 08 — Compra Parcelada no Cartão sem Dízima e Travessia de Ciclos Anuais
```gherkin
Cenário: Compra parcelada iniciada em novembro atravessa ciclos anuais com soma exata sem dízimas
Dado que o contexto possui o cartão "Cartão Principal" com fechamento dia 25, vencimento dia 05 e limite total de R$ 5.000,00
Quando o usuário registra em 10/11/2026 uma compra de R$ 100,00 em 3 parcelas e uma compra de R$ 1.200,00 em 6 parcelas
Então para a compra de R$ 100,00 o sistema deve gerar 3 parcelas cujos valores somem exatamente R$ 100,00 (sem dízimas ou perda de centavos)
E para a compra de R$ 1.200,00 o sistema deve gerar 6 parcelas de R$ 200,00 distribuídas nas faturas com vencimento de dezembro/2026 até maio/2027
E todas as parcelas de 2027 devem constar nas projeções do ciclo anual 2027 sem duplicação
E o limite disponível do cartão deve ser reduzido exatamente em R$ 1.300,00, passando para R$ 3.700,00
```

### Cenário 09 — Impacto da Despesa de Cartão no DRE no Vencimento da Fatura e Pagamento sem Duplicidade
```gherkin
Cenário: Compra no cartão impacta o DRE no mês de vencimento da fatura e pagamento liquida sem duplicar despesa
Dado que o "Cartão Principal" fecha no dia 20 e vence no dia 05 do mês seguinte
E o usuário realiza uma compra à vista na categoria "Alimentação" de R$ 300,00 em 28/01/2026 (após o fechamento, caindo na fatura que fecha em 20/02/2026 e vence em 05/03/2026)
Quando o usuário consulta o DRE gerencial de janeiro/2026, fevereiro/2026 e março/2026
Então o valor de R$ 300,00 deve compor as despesas da categoria "Alimentação" no DRE de março/2026 (mês de vencimento da fatura), não constando como despesa no DRE de janeiro ou fevereiro
Quando em 05/03/2026 o usuário paga integralmente a fatura de R$ 300,00 usando a "Conta Corrente"
Então o saldo da "Conta Corrente" deve diminuir em R$ 300,00
E a fatura deve passar para a situação "Paga", liberando R$ 300,00 no limite disponível do cartão
E o DRE de março/2026 deve continuar contabilizando exatamente R$ 300,00 (sem duplicidade de despesa pelo pagamento)
```

### Cenário 10 — Pagamento Parcial de Fatura com Rolagem de Saldo e Juros/Encargos
```gherkin
Cenário: Pagamento parcial de fatura projeta saldo remanescente para o mês seguinte com acréscimo de encargos
Dado que a fatura de março/2026 do "Cartão Principal" está fechada com valor total de R$ 1.000,00 (despesas já alocadas ao DRE de março/2026)
Quando o usuário registra um pagamento parcial de R$ 600,00 na data de vencimento usando a "Conta Corrente"
E confirma a rolagem do saldo remanescente de R$ 400,00 para a fatura de abril/2026 com acréscimo de R$ 45,00 em juros e encargos
Então a "Conta Corrente" deve ser debitada em R$ 600,00
E a fatura de março/2026 deve refletir o pagamento parcial de R$ 600,00 e a transferência do saldo rolado sem manter cobrança duplicada
E a fatura de abril/2026 deve incluir o saldo rolado de R$ 400,00 mais R$ 45,00 de encargos financeiros (totalizando R$ 445,00 antes de novas compras)
E o DRE de abril/2026 deve contabilizar apenas os R$ 45,00 de novos juros/encargos como despesa financeira, sem duplicar os R$ 400,00 já contabilizados em março/2026
```

### Cenário 11 — Fechamento de Ciclo Anual com Sugestões Diferenciadas e Preservação Histórica
```gherkin
Cenário: Fechamento do ciclo 2026 gera sugestões explicáveis para 2027 sem sobrescrever o histórico realizado
Dado que o contexto "Pessoal" possui o ciclo 2026 com:
  | Conta / Regra | Natureza | Realizado em 2026 |
  | Energia Elétrica | Variável contínua mensal | 12 pagamentos somando R$ 2.640,00 (média R$ 220,00) |
  | IPTU | Anual (vencimento em março) | 1 pagamento anual de R$ 1.200,00 em março |
  | Financiamento Auto | Compromisso limitado (restam 4 parcelas em 2027) | 8 parcelas pagas em 2026 de R$ 800,00 |
Quando o usuário executa o fechamento do ciclo 2026 e acessa a tela de revisão do ciclo 2027
Então o sistema deve sugerir R$ 220,00/mês para "Energia Elétrica" explicando que se baseia na média realizada em 2026
E deve sugerir R$ 1.200,00 concentrado no mês de março/2027 para "IPTU" (sem diluir como despesa realizada de R$ 100,00/mês)
E deve projetar apenas as 4 parcelas restantes de janeiro a abril/2027 para "Financiamento Auto"
Quando o usuário ajusta manualmente a previsão de "Energia Elétrica" para R$ 235,00/mês e confirma a criação do ciclo 2027
Então o ciclo 2027 deve ser criado com os valores confirmados
E todos os dados planejados e realizados do ciclo 2026 devem permanecer integralmente preservados e inalterados
```

### Cenário 12 — Conciliação Bancária com Lançamento de Ajuste Auditável
```gherkin
Cenário: Usuário principal realiza conciliação bancária e gera lançamento auditável de ajuste para divergência
Dado que o usuário principal "Carlos" acessa a conta "Conta Corrente" cujo saldo calculado pelo sistema em 27/11/2026 é de R$ 1.540,00
Quando "Carlos" inicia a conciliação informando que o saldo real no extrato bancário é de R$ 1.515,00 e justifica "Tarifas bancárias não lançadas anteriormente"
Então o sistema deve identificar divergência de -R$ 25,00
E ao confirmar a conciliação, deve gerar um lançamento auditável de ajuste negativo de R$ 25,00 na "Conta Corrente"
E o saldo calculado da "Conta Corrente" deve passar para R$ 1.515,00 sem alterar movimentações históricas anteriores
E a auditoria deve registrar o autor "Carlos", saldo anterior (R$ 1.540,00), saldo conciliado (R$ 1.515,00), diferença (-R$ 25,00) e justificativa
```

### Cenário 13 — Operação Multimoeda com Cotação Diária, Conversor Interno e Consolidação
```gherkin
Cenário: Transferência e consolidação multimoeda com uso de cotação diária e precisão monetária
Dado que a organização possui moeda base "BRL" e o usuário tem uma "Conta Brasil (BRL)" com R$ 6.000,00 e uma "Conta Global (USD)" com US$ 0,00
E a cotação diária vigente registrada em 27/11/2026 é 1 USD = 5,50 BRL
Quando o usuário utiliza o conversor interno para simular o envio de R$ 1.100,00 e confirma uma transferência entre essas contas utilizando a cotação vigente
Então a "Conta Brasil (BRL)" deve ser debitada em exatos R$ 1.100,00 (saldo final R$ 4.900,00)
E a "Conta Global (USD)" deve ser creditada em exatos US$ 200,00
E no dashboard consolidado em "BRL" utilizando a cotação do dia (5,50), o patrimônio total deve permanecer exatamente em R$ 6.000,00 sem erro de arredondamento ou geração de receita/despesa fictícia
```

### Cenário 14 — Simulação Financeira (What-If) sem Alterar Planejamento Oficial
```gherkin
Cenário: Simulação de cenário futuro não altera projeções oficiais nem saldos reais
Dado que o ciclo ativo 2026 possui projeção oficial de saldo final em dezembro/2026 de R$ 12.000,00
Quando o usuário abre o simulador, inclui hipoteticamente um aumento salarial de R$ 1.000,00/mês e uma nova despesa de aluguel de R$ 600,00/mês a partir de junho
Então a visualização da simulação deve exibir o novo saldo projetado considerando a diferença líquida de +R$ 400,00/mês
E ao fechar ou descartar a simulação sem efetivação, o planejamento oficial do ciclo 2026 deve permanecer inalterado com projeção final de R$ 12.000,00
```

---

## 7. Decisões Pendentes para o Product Owner (`pending_decisions`)

As questões abaixo impactam diretamente saldos exibidos, cálculo de DRE, projeções ou regras de entrada do usuário e aguardam validação do Product Owner antes da modelagem arquitetural definitiva:

1. **Composição e Horizonte do "Saldo Comprometido" no cálculo de "Saldo Livre" (RF-039):**
   - *Contexto:* A especificação diferencia `Saldo Bancário`, `Saldo Reservado`, `Saldo Comprometido` e `Saldo Livre`.
   - *Opções:*
     - **(A — Recomendada):** Considerar como `Saldo Comprometido` as contas a pagar atrasadas + contas a pagar pendentes com vencimento até o fim do mês corrente (ou janela configurável de 30 dias) + saldo aberto de faturas do ciclo atual, calculando `Saldo Livre = Saldo Bancário - Saldo Reservado - Saldo Comprometido`.
     - **(B):** Exibir `Saldo Comprometido` apenas como indicador informativo do mês e manter `Saldo Livre = Saldo Bancário - Saldo Reservado`.
2. **Escopo de Cálculo do Alerta de "Reserva Descoberta" (RF-040 / PO #9):**
   - *Contexto:* Uma reserva pode ter uma "conta vinculada opcional" ou pertencer ao contexto geral.
   - *Opções:*
     - **(A — Recomendada):** Validar simultaneamente em dois níveis: se a reserva possuir conta vinculada, alertar quando o saldo daquela conta for menor que as reservas vinculadas a ela; e, no nível de contexto, alertar sempre que a soma dos saldos das contas líquidas (excluindo eventuais contas marcadas como baixa liquidez) for inferior ao total reservado do contexto.
     - **(B):** Calcular sempre considerando apenas o saldo consolidado de todas as contas ativas do contexto frente ao total das reservas do contexto.
3. **Configuração e Cálculo Automático de Encargos na Rolagem de Fatura (RF-050 / PO #8):**
   - *Contexto:* O pagamento parcial permite acréscimo manual ou automático de encargos/juros na rolagem para a fatura seguinte.
   - *Opções:*
     - **(A — Recomendada):** Permitir cadastrar no cartão taxas padrão opcionais (% juros mensal, % multa, % IOF diário/adicional) para sugestão/cálculo automático ao rolar ou fechar a fatura subsequente, sempre permitindo edição manual pelo usuário para bater exatamente com a fatura real do banco.
     - **(B):** Cálculo automático baseado apenas em um percentual mensal único configurado no cartão, ajustável manualmente no fechamento.
4. **Impacto dos Ajustes de Conciliação Bancária no DRE (RF-020 / PO #10):**
   - *Contexto:* Ao conciliar uma conta divergente, um lançamento de ajuste auditável é criado.
   - *Opções:*
     - **(A — Recomendada):** Criar o ajuste em uma categoria específica "Ajuste de Conciliação", permitindo ao usuário optar no momento do lançamento entre classificá-lo como movimentação operacional (entra no DRE) ou ajuste patrimonial não operacional (corrige saldo e extrato sem distorcer DRE de receitas/despesas).
     - **(B):** Tratar todo ajuste de conciliação sempre como receita/despesa no DRE.
5. **Alocação do Centavo Residual em Parcelamentos sem Dízima (RF-045 / PO #12):**
   - *Contexto:* Exemplo: R$ 100,00 em 3 parcelas gera dois valores de R$ 33,33 e um de R$ 33,34.
   - *Opções:*
     - **(A — Recomendada):** Alocar o(s) centavo(s) residuais na **primeira parcela** (padrão mais comum em adquirentes e faturas no Brasil), permitindo edição manual das parcelas antes de confirmar.
     - **(B):** Alocar o(s) centavo(s) residuais na **última parcela**.
6. **Fonte de Cotações Diárias e Regra Cambial em Compras Internacionais no Cartão (RF-061 / PO #11):**
   - *Opções 6a (Fonte):* Definir provedor oficial inicial para cotação automática diária (ex.: API PTAX do Banco Central do Brasil para pares com BRL + Frankfurter/BCE para demais pares), utilizando a última cotação disponível anterior com aviso visual em finais de semana/feriados.
   - *Opções 6b (Cartão Internacional):* Definir se compras no cartão em moeda estrangeira (ex.: compra em USD paga em fatura BRL) entram no DRE inicialmente estimadas pela cotação do dia da compra e sofrem ajuste de variação cambial na data de fechamento/pagamento da fatura, ou se o usuário informa o valor final em moeda da fatura no fechamento.
7. **Vinculação de E-mail de Usuário Secundário a Múltiplas Organizações (RF-003 / PO #4):**
   - *Opções:*
     - **(A — Recomendada):** Permitir que um mesmo usuário autenticado (mesmo e-mail/credencial) participe de múltiplas organizações (ex.: sua organização pessoal e como convidado na organização familiar/empresarial de outro titular), alternando de organização na sessão com isolamento estrito garantido pelo backend.
     - **(B):** Restringir um endereço de e-mail a exatamente uma única organização.
8. **Escopo de Importação de Legado (Finansys / CSV / OFX) e Recursos SaaS Comerciais:**
   - *Dúvida:* Confirmar se a importação inicial de extratos/dados (CSV/OFX ou migração do sistema Finansys) e os recursos comerciais de SaaS (planos, limites e assinaturas — Etapa 7 da Especificação) ficam formalmente postergados para etapas posteriores pós-núcleo financeiro ou se há requisito mínimo desejado já nas etapas iniciais.

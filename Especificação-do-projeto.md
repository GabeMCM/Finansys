# SISTEMA DE GESTÃO FINANCEIRA
## Documento de especificação funcional e técnica

**Versão:** 1.0  
**Tipo:** SaaS multiempresa de gestão financeira  
**Objetivo:** Centralizar a gestão financeira pessoal, familiar e empresarial, integrando movimentações reais, compromissos futuros, reservas e planejamento anual.

---

# 1. VISÃO DO PRODUTO

O projeto consiste em desenvolver uma plataforma de gestão financeira capaz de atender pessoas físicas, famílias, profissionais autônomos e pequenas empresas.

O sistema deve substituir planilhas financeiras fragmentadas, permitindo que um usuário gerencie diferentes áreas financeiras em um único ambiente.

A plataforma não deve ser apenas um registrador de receitas e despesas. Seu principal diferencial será a capacidade de combinar:

- Controle financeiro realizado.
- Controle de contas a pagar e receber.
- Planejamento financeiro futuro.
- Reservas e objetivos financeiros.
- Projeções anuais.
- Gestão de cartões de crédito.
- Parcelamentos e compromissos financeiros.
- Consolidação de diferentes contextos financeiros.

O sistema deve permitir que o usuário saiba quanto dinheiro possui, quanto está comprometido, quanto está reservado e qual será sua situação financeira nos próximos meses e anos.

# 2. MODELO DE NEGÓCIO E MULTI-TENANCY

A plataforma será comercializada como SaaS.

## 2.1. Organizações (Tenants)

Cada cliente cadastrado terá uma organização independente.

Uma organização poderá representar:
- Uma pessoa física.
- Uma família.
- Uma empresa.
- Uma organização que administra diferentes unidades financeiras.

Cada organização terá:
- Usuários próprios.
- Contextos financeiros.
- Contas.
- Movimentações.
- Reservas.
- Planejamentos.
- Cartões.
- Relatórios.

O isolamento entre organizações é obrigatório.

Uma organização jamais poderá consultar, modificar ou acessar informações de outra organização.

O isolamento deverá ser aplicado no backend e no banco de dados, não apenas na interface.

## 2.2. Usuários e permissões

Uma organização poderá possuir vários usuários.

O sistema deverá permitir:
- Convites de novos usuários.
- Ativação e desativação de acessos.
- Definição de permissões.
- Controle de acesso por contexto financeiro.
- Controle de operações autorizadas.
- Registro de auditoria.

Sugestão inicial de perfis:
- Administrador: controle integral da organização.
- Gestor financeiro: administração dos contextos autorizados.
- Operador: cadastro e atualização de movimentações autorizadas.
- Visualizador: consulta sem permissão de alteração.

As permissões deverão ser extensíveis, evitando dependência exclusiva de perfis fixos.

# 3. CONTEXTOS FINANCEIROS

Dentro de uma organização poderão existir vários contextos financeiros independentes.

Exemplo:

Organização: Aline

1. Aline — Finanças pessoais.
2. Pais da Aline — Finanças familiares.
3. Empresa do pai — Finanças empresariais.

Cada contexto terá:
- Contas financeiras.
- Receitas.
- Despesas.
- Categorias.
- Reservas.
- Cartões.
- Planejamentos.
- Projeções.
- Relatórios.

O usuário poderá:
- Alternar entre contextos.
- Consultar um contexto individualmente.
- Visualizar informações consolidadas.
- Comparar contextos.

A consolidação deverá respeitar a separação patrimonial.

Dinheiro pertencente à empresa não poderá ser confundido com dinheiro pessoal.

Transferências entre contextos diferentes deverão ser registradas como operações relacionadas, mantendo a rastreabilidade das duas pontas.

# 4. CONTAS FINANCEIRAS

Representam os locais onde o dinheiro efetivamente existe ou é mantido.

Exemplos:
- Conta corrente.
- Conta poupança.
- Carteira digital.
- Dinheiro físico.
- Conta de investimentos.
- Outras contas patrimoniais.

Cada conta deverá possuir:
- Nome.
- Instituição financeira.
- Tipo.
- Contexto financeiro.
- Saldo inicial.
- Data do saldo inicial.
- Saldo atual calculado.
- Situação (ativa ou arquivada).
- Histórico de movimentações.

Funcionalidades:
- Criar e editar contas.
- Registrar saldo inicial.
- Consultar extrato.
- Registrar entradas e saídas.
- Realizar transferências.
- Fazer ajustes de saldo.
- Conciliar saldo real com saldo registrado.

O saldo da conta deverá ser derivado de seu saldo inicial e das movimentações confirmadas, evitando manter múltiplas fontes independentes de verdade.

# 5. MOVIMENTAÇÕES FINANCEIRAS

O sistema deverá trabalhar com receitas, despesas e transferências.

## 5.1. Campos

Cada movimentação poderá possuir:

- Descrição.
- Valor planejado.
- Valor realizado.
- Tipo.
- Contexto financeiro.
- Conta financeira.
- Categoria.
- Subcategoria.
- Data de competência.
- Data de vencimento.
- Data de pagamento ou recebimento.
- Situação.
- Recorrência de origem.
- Observações.
- Anexos, quando aplicável.

## 5.2. Situações

Estados iniciais:
- Previsto.
- Pendente.
- Parcialmente realizado.
- Realizado.
- Atrasado.
- Cancelado.

O sistema deverá diferenciar vencimento, competência e liquidação.

## 5.3. Planejado versus realizado

Os valores planejados e realizados deverão ser preservados independentemente.

Exemplo:

Conta de energia:
- Planejado: R$ 200.
- Realizado: R$ 240.
- Diferença: R$ 40.

O sistema deverá manter ambos os valores e apresentar a diferença nos relatórios.

O valor realizado não deverá sobrescrever o planejamento original.

Quando o valor realizado indicar uma mudança de comportamento, o sistema poderá sugerir ajustes nas projeções futuras.

## 5.4. Transferências

Transferências entre contas não são receitas nem despesas.

Uma transferência deverá gerar duas movimentações relacionadas:
- Saída na conta de origem.
- Entrada na conta de destino.

O sistema não poderá contabilizar essas operações como geração ou consumo de renda.

Transferências entre contextos também deverão preservar essa regra na consolidação.

# 6. RECORRÊNCIAS

O sistema deverá permitir cadastrar regras de recorrência.

Exemplos:
- Salário mensal.
- Conta de energia.
- Internet.
- Aluguel.
- Assinaturas.
- Mensalidades.
- Aportes em reservas.

Uma regra de recorrência deverá possuir:
- Descrição.
- Tipo.
- Valor padrão.
- Frequência.
- Data inicial.
- Data final opcional.
- Dia de vencimento.
- Contexto.
- Conta relacionada, quando aplicável.
- Categoria.
- Situação.

Frequências:
- Diária.
- Semanal.
- Quinzenal.
- Mensal.
- Bimestral.
- Trimestral.
- Semestral.
- Anual.
- Personalizada.

A recorrência deverá ser separada dos lançamentos individuais.

O sistema deverá gerar ocorrências financeiras dentro do horizonte de planejamento.

Cada ocorrência poderá ser editada individualmente.

Opções de edição:
- Apenas esta ocorrência.
- Esta e as próximas.
- Toda a regra, preservando o histórico realizado.

Alterar uma regra não deverá sobrescrever movimentações já realizadas.

# 7. CICLOS FINANCEIROS ANUAIS

Esta é uma das principais características do produto.

Cada contexto financeiro deverá possuir ciclos anuais de planejamento.

Exemplo:
- Ciclo 2026.
- Ciclo 2027.
- Ciclo 2028.

Cada ciclo deverá possuir:
- Data inicial.
- Data final.
- Situação.
- Planejamento de receitas.
- Planejamento de despesas.
- Projeções de reservas.
- Compromissos financeiros.
- Histórico de realização.
- Relatório de fechamento.

## 7.1. Funcionamento dos ciclos

O ciclo terá duração anual, normalmente de janeiro a dezembro.

No encerramento de um ciclo, o sistema deverá preparar o planejamento do próximo ano.

O usuário poderá consultar anos anteriores sem perder dados.

Os ciclos fechados deverão preservar o histórico original. Correções posteriores deverão ser auditáveis.

## 7.2. Fechamento anual

No fechamento, o sistema deverá analisar as movimentações realizadas no ciclo.

Para cada conta recorrente a pagar ou receber, deverá apresentar:

- Valor originalmente projetado.
- Total realizado no período.
- Média mensal realizada.
- Quantidade de ocorrências.
- Diferença entre projetado e realizado.
- Histórico de variação.
- Sugestão para o próximo ciclo.

A sugestão de projeção deverá considerar a natureza da conta.

Não aplicar média simples indiscriminadamente a todas as movimentações.

Exemplos:

Conta de energia:
- Utilizar o histórico realizado como referência.
- Sugerir uma média mensal.
- Permitir ajuste manual.

Salário:
- Considerar o histórico de recebimentos.
- Permitir alteração da projeção por mudança contratual.

IPTU:
- Considerar o valor anual e o mês de vencimento.
- Não dividir automaticamente o pagamento em uma despesa mensal realizada.
- Permitir planejamento mensal de reservas.

Receita sazonal:
- Considerar os meses de ocorrência e o histórico.
- Não presumir que haverá recebimento em todos os meses.

## 7.3. Revisão do próximo ciclo

O usuário deverá receber uma tela de revisão das projeções.

Para cada item:
- Valor do ciclo anterior.
- Média realizada.
- Sugestão para o próximo ano.
- Campo de ajuste.
- Justificativa opcional.

O usuário poderá:
- Aceitar todas as sugestões.
- Aceitar individualmente.
- Alterar valores.
- Excluir projeções.
- Adicionar novas projeções.

A criação do novo ciclo deverá exigir confirmação do usuário.

## 7.4. Preservação histórica

O fechamento não poderá apagar nem alterar silenciosamente:
- Valores planejados.
- Valores realizados.
- Datas originais.
- Compromissos já liquidados.

O novo ciclo será um novo planejamento, derivado do histórico anterior.

# 8. RESERVAS FINANCEIRAS

As reservas representam destinações financeiras para objetivos ou compromissos futuros.

Exemplos:
- Reserva de emergência.
- Viagem.
- IPTU.
- IPVA.
- Manutenção de veículo.
- Compra de equipamento.
- Despesas anuais.
- Investimentos planejados.

Cada reserva deverá possuir:
- Nome.
- Descrição.
- Contexto financeiro.
- Valor-meta opcional.
- Data desejada.
- Valor acumulado.
- Aporte planejado.
- Conta vinculada opcional.
- Situação.
- Histórico de aportes e utilizações.

## 8.1. Comportamento

Uma reserva não representa automaticamente uma despesa.

O aporte em uma reserva representa uma destinação do dinheiro, não necessariamente uma saída patrimonial.

Exemplo:

Aline possui R$ 5.000 em sua conta bancária.

Ela destina:
- R$ 1.000 para viagem.
- R$ 1.500 para emergência.

Seu saldo bancário continua sendo R$ 5.000, mas seu saldo livre passa a ser R$ 2.500.

O sistema deverá diferenciar:
- Saldo bancário.
- Saldo reservado.
- Saldo comprometido.
- Saldo livre.

## 8.2. Reservas e ciclos anuais

As reservas poderão atravessar vários ciclos.

Ao iniciar um novo ano:
- Preservar o saldo acumulado.
- Preservar o histórico de aportes.
- Reavaliar a meta, se solicitado.
- Recalcular aportes necessários.
- Preservar a destinação original.

Reservas concluídas não deverão ser recriadas automaticamente.

# 9. CARTÕES DE CRÉDITO

O sistema deverá permitir cadastrar vários cartões por contexto financeiro.

Campos:
- Nome.
- Instituição.
- Titular.
- Limite total.
- Dia de fechamento.
- Dia de vencimento.
- Conta utilizada para pagamento.
- Situação.

Funcionalidades:
- Registrar compras.
- Registrar compras parceladas.
- Consultar limite disponível.
- Consultar fatura atual.
- Consultar faturas futuras.
- Registrar pagamentos.
- Registrar pagamentos parciais.
- Registrar estornos.
- Antecipar parcelas.
- Consultar histórico.

## 9.1. Compras parceladas

Exemplo:

Compra de R$ 1.200 em seis parcelas.

O sistema deverá gerar seis parcelas de R$ 200, cada uma vinculada à respectiva fatura.

A compra deverá manter:
- Valor total.
- Quantidade de parcelas.
- Valor de cada parcela.
- Data da compra.
- Cartão.
- Identificação das parcelas.

As parcelas deverão ser projetadas nos respectivos meses, inclusive quando atravessarem ciclos anuais.

## 9.2. Faturas

Cada fatura deverá possuir:
- Cartão.
- Período de referência.
- Data de fechamento.
- Data de vencimento.
- Valor total.
- Valor pago.
- Saldo pendente.
- Situação.

Situações:
- Aberta.
- Fechada.
- Parcialmente paga.
- Paga.
- Atrasada.

O pagamento da fatura deverá reduzir o saldo da conta bancária e liquidar a obrigação correspondente.

IMPORTANTE: compras já registradas como despesas não poderão ser contabilizadas novamente como despesas quando a fatura for paga.

O pagamento da fatura é liquidação de uma obrigação, não uma nova despesa.

# 10. PARCELAMENTOS E COMPROMISSOS LIMITADOS

O sistema deverá suportar compromissos com quantidade ou duração definida.

Exemplos:
- Compras parceladas.
- Financiamentos.
- Empréstimos.
- Contratos.
- Seguros com vigência determinada.

Cada compromisso deverá possuir:
- Valor total.
- Valor das parcelas.
- Quantidade de parcelas ou duração.
- Data inicial.
- Data final.
- Frequência.
- Situação.
- Histórico de pagamentos.

Esses compromissos não deverão ser recriados com base na média anual.

O sistema deverá preservar suas ocorrências originais e projetar os pagamentos até o encerramento.

Quando houver antecipação, quitação ou renegociação, as projeções futuras deverão ser atualizadas.

# 11. PLANEJAMENTO E PROJEÇÕES

O sistema deverá possuir uma visão financeira que permita consultar qualquer mês ou ano.

Indicadores:
- Receitas previstas.
- Receitas realizadas.
- Despesas previstas.
- Despesas realizadas.
- Aportes em reservas.
- Compromissos financeiros.
- Saldo inicial.
- Saldo final projetado.
- Saldo livre projetado.

O sistema deverá permitir simular alterações.

Exemplos:
- Aumento de salário.
- Mudança de aluguel.
- Nova contratação.
- Compra parcelada.
- Nova reserva.
- Redução de despesas.

Simulações não deverão alterar o planejamento oficial sem confirmação.

## 11.1. Fluxo de caixa

O sistema deverá projetar o saldo das contas ao longo do tempo, considerando:
- Saldo inicial.
- Entradas previstas.
- Saídas previstas.
- Liquidações.
- Transferências.
- Obrigações de cartão.
- Pagamentos de parcelas.

Não poderá somar reservas como se fossem despesas novamente.

Deverá haver uma distinção clara entre fluxo de caixa, patrimônio e destinação de recursos.

# 12. RELATÓRIOS E DASHBOARD

Dashboard geral:
- Saldo total.
- Saldo livre.
- Saldo reservado.
- Receitas do mês.
- Despesas do mês.
- Resultado mensal.
- Compromissos futuros.
- Evolução das reservas.

Relatórios:
- Fluxo de caixa.
- Despesas por categoria.
- Receitas por origem.
- Planejado versus realizado.
- Evolução patrimonial.
- Contas a pagar.
- Contas a receber.
- Faturas.
- Parcelamentos.
- Evolução anual.
- Comparação entre ciclos.
- Comparação entre contextos.

Todas as informações deverão respeitar o contexto e as permissões do usuário.

# 13. CATEGORIAS

Cada contexto poderá possuir categorias e subcategorias próprias.

Exemplos de despesas:
- Moradia.
- Alimentação.
- Transporte.
- Saúde.
- Educação.
- Lazer.
- Impostos.
- Assinaturas.
- Manutenção.
- Investimentos.

Exemplos de receitas:
- Salário.
- Prestação de serviços.
- Vendas.
- Aluguéis.
- Rendimentos.
- Distribuição de lucros.

O sistema deverá permitir categorias personalizadas.

Categorias não deverão ser utilizadas como substitutas de contas ou contextos financeiros.

# 14. SEGURANÇA E AUDITORIA

Requisitos obrigatórios:
- Isolamento de dados por organização.
- Autorização no backend.
- Permissões por contexto.
- Senhas armazenadas com hash seguro.
- Sessões e autenticação seguras.
- Proteção contra acesso cruzado entre organizações.
- Validação de entradas.
- Registro de operações críticas.
- Histórico de alterações.
- Proteção de dados sensíveis.
- Backup e estratégia de recuperação.

Operações financeiras críticas deverão manter rastreabilidade.

Não permitir que movimentações realizadas sejam apagadas silenciosamente. Correções deverão utilizar estornos, cancelamentos ou ajustes auditáveis, conforme o caso.

# 15. REQUISITOS TÉCNICOS E ARQUITETURAIS

A arquitetura deverá ser modular, extensível e adequada a um SaaS.

Princípios:
- Separação entre domínio, aplicação e infraestrutura.
- Regras financeiras centralizadas no domínio.
- Persistência independente das regras de negócio.
- Tipagem forte.
- Validação consistente.
- Tratamento padronizado de erros.
- Testes automatizados.
- Transações de banco para operações financeiras relacionadas.
- Auditoria.
- Migrações versionadas.

O banco de dados deverá suportar:
- Relacionamentos entre organizações e usuários.
- Contextos financeiros.
- Contas e movimentações.
- Recorrências e ocorrências.
- Reservas e alocações.
- Cartões, compras, parcelas e faturas.
- Ciclos anuais.
- Auditoria.

Valores monetários deverão utilizar tipos decimais exatos ou representação inteira em centavos. Não utilizar ponto flutuante binário para cálculos financeiros.

Datas deverão respeitar o fuso horário e a competência financeira do contexto.

A arquitetura deverá evitar dependência de regras financeiras na interface.

# 16. REGRAS DE INTEGRIDADE FINANCEIRA

Estas regras são fundamentais:

1. Transferências não são receitas nem despesas.
2. Aporte em reserva não é automaticamente uma despesa.
3. O saldo bancário não é igual ao saldo livre.
4. Compra no cartão não pode ser contabilizada novamente no pagamento da fatura.
5. Valores planejados e realizados são independentes.
6. O histórico realizado não pode ser sobrescrito pelo planejamento do novo ciclo.
7. Parcelamentos atravessam ciclos anuais sem perder suas datas e parcelas.
8. Projeções não são movimentações realizadas.
9. Simulações não alteram lançamentos oficiais.
10. Toda movimentação confirmada precisa produzir efeitos consistentes nos saldos.
11. Uma operação financeira com várias etapas deve ser atômica.
12. O fechamento anual não deve criar duplicidade de lançamentos.

# 17. ESCOPO DE DESENVOLVIMENTO

O desenvolvimento deverá acontecer em etapas.

## Etapa 1 — Fundação
- Organizações.
- Usuários.
- Autenticação.
- Permissões.
- Contextos financeiros.
- Categorias.
- Contas.

## Etapa 2 — Núcleo financeiro
- Receitas.
- Despesas.
- Transferências.
- Saldos.
- Extratos.
- Conciliação.
- Planejado versus realizado.

## Etapa 3 — Planejamento
- Recorrências.
- Ocorrências.
- Ciclos anuais.
- Projeções.
- Fechamento anual.

## Etapa 4 — Reservas
- Metas.
- Aportes.
- Utilizações.
- Alocações.
- Projeções de reservas.

## Etapa 5 — Crédito
- Cartões.
- Compras.
- Parcelamentos.
- Faturas.
- Pagamentos.
- Antecipações.

## Etapa 6 — Inteligência financeira
- Dashboard.
- Relatórios.
- Consolidação.
- Comparação anual.
- Simulações.

## Etapa 7 — SaaS
- Gestão de assinaturas.
- Planos comerciais.
- Limites por plano.
- Administração da plataforma.
- Monitoramento e operação.

# 18. CRITÉRIOS DE ACEITAÇÃO DO PRODUTO

O sistema será considerado funcional quando conseguir realizar os seguintes cenários:

**Cenário A — Controle pessoal**

Cadastrar salário, despesas mensais, contas bancárias e acompanhar o saldo real e projetado.

**Cenário B — Controle familiar**

Gerenciar as finanças de diferentes pessoas sem misturar seus patrimônios.

**Cenário C — Reservas**

Planejar R$ 200 mensais para uma viagem, acompanhar os aportes e utilizar parte do valor sem registrar uma despesa fictícia no momento do aporte.

**Cenário D — Projeção anual**

Encerrar 2026, analisar os valores realizados e preparar as projeções de 2027 sem perder o histórico.

**Cenário E — Conta variável**

Projetar R$ 200 de energia, realizar R$ 240 e manter ambos os valores, registrando a diferença.

**Cenário F — Cartão**

Comprar R$ 1.200 em seis parcelas, gerar as parcelas e faturas corretamente e pagar a fatura sem duplicar despesas.

**Cenário G — Isolamento**

Impedir que um usuário de uma organização acesse informações de outra, mesmo tentando manipular identificadores ou chamadas diretamente à API.

**Cenário H — Parcelamento entre ciclos**

Criar um financiamento que comece em novembro e termine no ano seguinte, preservando todas as parcelas e seus vencimentos.

---

# 19. DIRETRIZ FINAL

O produto deverá priorizar consistência financeira, clareza e facilidade de utilização.

A interface deve ser profissional, limpa e funcional, sem excesso de elementos visuais ou complexidade desnecessária.

O sistema deve funcionar como uma ferramenta de planejamento e gestão financeira, não somente como um aplicativo de registro de gastos.

A experiência central é permitir que o usuário compreenda sua situação financeira atual, entenda seus compromissos e consiga planejar o futuro com segurança.

**Princípio do produto: o usuário deve conseguir administrar todo o seu universo financeiro sem precisar manter várias planilhas independentes.**

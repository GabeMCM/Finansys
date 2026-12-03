# TASK-004 — Especificação de Requisitos de Produto (Etapa 5: Cartões de Crédito, Faturas, Parcelamentos, Rolagem Parcial e Compras Internacionais)

- **ID da Demanda:** TASK-004
- **Etapa do Roadmap:** Etapa 5 — Crédito (Cartões, Compras, Parcelamentos, Faturas, Pagamentos, Rolagem e Antecipações)
- **Produto:** SaaS de Gestão Financeira Multiempresa / Multicontexto
- **Status:** Aguardando Aprovação do Product Owner (PO)
- **Data:** 2026-11-27
- **Responsável:** Product Analyst
- **Documentos de Referência:**
  - Especificação Funcional e Técnica: [Especificação-do-projeto.md](file:///home/capgestec/projetos/Controle_Financeiro/Especificação-do-projeto.md) (§9, §16, §17 e §18)
  - Diretrizes do Produto: [PROMPT.md](file:///home/capgestec/projetos/Controle_Financeiro/PROMPT.md) (§6.4, §6.5, §6.6 e §10)
  - Requisitos Marco 1 e Catálogo Base: [TASK-001-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-001-requirements.md) (`RF-043` a `RF-052`; `PD-01`, `PD-03`, `PD-05`, `PD-06` aprovadas)
  - Requisitos Etapa 3 (Planejamento): [TASK-002-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-002-requirements.md)
  - Requisitos Etapa 4 (Reservas e 4 Saldos): [TASK-003-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-003-requirements.md)
  - Definição da Demanda: [TASK-004.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-004.md)

---

## 1. Mapeamento de Contexto

### 1.1. Contexto Atual e Problema de Negócio Central
Com as Etapas 1 a 4 concluídas, a plataforma já controla contas bancárias, movimentações, transferências neutras, conciliação, recorrências idempotentes, ciclos anuais, compromissos limitados, reservas financeiras e o cálculo dos 4 Saldos (`Saldo Bancário Real`, `Saldo Reservado`, `Saldo Comprometido` e `Saldo Livre`).

Contudo, na vida financeira real de pessoas físicas, famílias, autônomos e pequenas empresas, grande parte dos gastos cotidianos e aquisições parceladas passa por **cartões de crédito**. Em planilhas fragmentadas, a gestão de cartões é uma das maiores fontes de erro contábil e descontrole de caixa pelos seguintes motivos:
1. **Dupla contagem de despesas:** O usuário lança os gastos do cartão por categoria durante o mês e, ao pagar a fatura no banco, registra o valor integral da fatura como outra despesa — dobrando artificialmente seus gastos no resultado (DRE);
2. **Competência incorreta no DRE e no Fluxo de Caixa:** Compras feitas após o dia de fechamento pertencem ao ciclo seguinte; além disso, compras parceladas precisam ser projetadas mês a mês nas faturas correspondentes (inclusive atravessando anos) e reconhecidas no DRE na data de vencimento da fatura (conforme regra expressa do PO), separando o momento da obrigação do pagamento bancário;
3. **Erros de dízima em parcelamentos:** Dividir R$ 100,00 em 3 parcelas gera perda ou sobra de centavos se tratado com arredondamento ingênuo ou ponto flutuante;
4. **Distorção na rolagem de pagamento parcial:** Quando uma fatura não é paga integralmente, planilhas simples não separam o **principal rolado** (que já foi despesa na fatura original e não pode ser contado novamente) dos **novos juros, multa e IOF** (que são despesas financeiras reais da fatura seguinte);
5. **Descompasso cambial em compras internacionais:** Compras em moeda estrangeira sofrem conversão inicial pela cotação do dia e precisam suportar conferência/ajuste cambial no fechamento ou pagamento para bater com o extrato real do banco;
6. **Ilusão de Saldo Livre sem incluir faturas abertas:** Ignorar o saldo devedor das faturas do cartão no `Saldo Comprometido` cria falsa sensação de dinheiro disponível na conta corrente.

A **Etapa 5** entrega a gestão completa de **Cartões de Crédito, Faturas, Parcelamentos sem Dízimas, Rolagem Parcial com Encargos Sugeridos e Editáveis, Compras Internacionais Multimoeda, Estornos e Antecipação de Parcelas**, integrando-se de forma orgânica aos Ciclos Anuais (Etapa 3) e ao `Saldo Comprometido` / `Reserva Descoberta` (Etapa 4).

### 1.2. Usuários-Alvo e Personas

| Persona | Papel no Contexto | Objetivos na Etapa 5 |
| :--- | :--- | :--- |
| **Proprietário / Titular** | Controle integral da organização e seus contextos | Cadastrar cartões e taxas contratuais de rolagem, acompanhar limite disponível consolidado e faturas futuras plurianuais, aprovar fechamentos/ajustes cambiais e quitar ou rolar faturas. |
| **Gestor Financeiro** | Administração dos contextos financeiros autorizados | Configurar cartões, lançar compras à vista/parceladas/internacionais, fechar faturas, lançar estornos/reembolsos, antecipar parcelas com desconto e efetuar pagamentos integrais ou parciais. |
| **Operador Financeiro** | Execução operacional diária nos contextos autorizados | Registrar compras cotidianas (à vista, parceladas ou internacionais) e consultar limites/faturas abertas, sem autorização para cadastrar/excluir cartões, alterar taxas ou pagar/fechar faturas sem permissão explícita. |
| **Visualizador / Auditor** | Acompanhamento e conferência (somente leitura) | Consultar faturas abertas, fechadas e futuras, histórico de parcelamentos, limite disponível, impacto no DRE e trilha de auditoria em modo somente leitura. |

### 1.3. Dores Atuais Endereçadas
- Contabilização duplicada de despesas (compra no cartão + pagamento da fatura).
- Perda de centavos ou dízimas em compras parceladas e falta de continuidade de parcelamentos quando atravessam de dezembro para janeiro.
- Dificuldade de saber exatamente qual fatura receberá uma compra feita próxima ao dia de fechamento.
- Complexidade para calcular e ajustar manualmente juros rotativo, multa e IOF ao pagar parcialmente uma fatura e acompanhar o saldo rolado sem duplicar despesa.
- Falta de rastreabilidade entre o valor original em moeda estrangeira e o valor final em reais após variação cambial no fechamento da fatura.
- Ausência de dedução automática das faturas do ciclo atual no cálculo do `Saldo Livre` do contexto.

### 1.4. Objetivos da Entrega (Etapa 5)
1. Gerenciar múltiplos **Cartões de Crédito** por contexto financeiro com dia de fechamento, dia de vencimento, limite total, conta de pagamento padrão e taxas padrão de encargos (`% juros rotativo mensal`, `% multa`, `% IOF diário`, `% IOF adicional`).
2. Registrar **compras à vista e parceladas** (até 120 parcelas) com rateio exato sem dízimas (centavos residuais na **1ª parcela**, conforme `PD-05`) e travessia automática através de múltiplos ciclos anuais.
3. Suportar **compras internacionais multimoeda** com conversão pela cotação oficial diária (`PTAX/BCB` + `Frankfurter`) na data da compra e conferência/ajuste cambial no fechamento/pagamento (`PD-06`).
4. Controlar o **ciclo completo das faturas** (`Aberta`, `Fechada`, `Parcialmente paga`, `Rolada`, `Paga`, `Atrasada`), integrando-as ao `Saldo Comprometido` (`PD-01`) e alocando despesas no DRE exclusivamente no **mês de vencimento da fatura** (regra aprovada pelo PO).
5. Executar **pagamentos integrais sem duplicar despesas** e **pagamentos parciais com rolagem**, sugerindo encargos automáticos pelas taxas do cartão e permitindo edição manual livre (`PD-03`), mantendo o principal rolado neutro no DRE e os novos encargos como despesa financeira.
6. Prover **antecipação de parcelas com desconto** e **estornos/reembolsos** com recomposição imediata de limite disponível e coerência no DRE.
7. Garantir precisão monetária absoluta (`BigInt` em subunidades mínimas / centavos `ISO-4217`, zero ponto flutuante), isolamento multi-tenant, auditoria imutável e comunicação **100% humana** (`RF-068`).

### 1.5. Jornadas Principais de Uso
1. **Cadastro de Cartão e Compra Parcelada Multianual:** O usuário cadastra `"Cartão Principal"` com limite de R$ 5.000,00, fechamento dia 25 e vencimento dia 05. Em 10/11/2026, registra uma compra de R$ 100,00 em 3x (R$ 33,34 + R$ 33,33 + R$ 33,33) e outra de R$ 1.200,00 em 6x (R$ 200,00 de dez/2026 a mai/2027). O limite disponível cai imediatamente para R$ 3.700,00 e as parcelas de 2027 já ficam projetadas no ciclo seguinte sem duplicação.
2. **Compra Pós-Fechamento e Pagamento Integral sem Duplicidade:** Em 28/01/2026 (após o fechamento dia 20), o usuário compra R$ 300,00 em Alimentação. A despesa entra na fatura com vencimento em `05/03/2026` e sensibiliza o DRE de março/2026. Ao pagar R$ 300,00 em `05/03/2026`, a conta bancária é debitada, o limite recomposto e o DRE de março mantém exatamente R$ 300,00.
3. **Compra Internacional com Conferência Cambial:** Em viagem ou compra online, o usuário lança US$ 200,00 no cartão em BRL; o sistema converte pela PTAX do dia. No fechamento da fatura, o usuário confere a cotação final do banco e registra o ajuste cambial exato para que a fatura reflita o centavo real cobrado.
4. **Pagamento Parcial com Rolagem Assistida:** Diante de uma fatura fechada de R$ 1.000,00, o usuário paga R$ 600,00 e opta por rolar os R$ 400,00 restantes. O sistema calcula automaticamente a sugestão de juros, multa e IOF pelas taxas configuradas no cartão, o usuário ajusta manualmente caso o banco tenha cobrado valor ligeiramente distinto e confirma: a próxima fatura recebe os R$ 400,00 (neutros no DRE) mais os novos encargos (contabilizados como despesa financeira no novo vencimento).
5. **Antecipação de Parcelas com Desconto e Reembolso:** O usuário antecipa 3 parcelas futuras de R$ 200,00 para a fatura atual recebendo R$ 30,00 de desconto (impacto líquido de R$ 570,00 na fatura e no DRE), ou lança um estorno de R$ 150,00 que abate imediatamente o saldo devido e libera o limite.

---

## 2. Requisitos Funcionais (RF)

> **Convenção de Rastreabilidade:** Os identificadores `RF-043` a `RF-052` detalham os requisitos do Módulo de Cartões definidos na especificação geral do produto ([TASK-001-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-001-requirements.md)), acrescidos dos requisitos transversais `RF-071` e `RF-072` para governança e linguagem humana na Etapa 5.

### 2.1. Cadastro, Parâmetros e Limite de Cartões (`RF-043` e `RF-046`)

#### **RF-043 — Cadastro, Configuração de Taxas e Ciclo de Vida de Cartões de Crédito**
O sistema deve permitir cadastrar, consultar, editar, bloquear, desbloquear e cancelar múltiplos cartões de crédito por contexto financeiro.
- **RF-043.1 (Atributos do Cartão):** Cada cartão deve possuir:
  - Nome identificador (único entre cartões ativos/bloqueados do mesmo contexto);
  - Instituição emissora e Nome do titular;
  - Contexto financeiro proprietário e Moeda principal do cartão (`ISO-4217`; padrão: moeda do contexto);
  - Limite total de crédito (em subunidades inteiras mínimas / `BigInt`);
  - Dia de fechamento (`1` a `31`) e Dia de vencimento (`1` a `31`), respeitando o calendário civil em meses curtos (ajustando para o último dia existente quando o dia configurado for `29`, `30` ou `31` em meses com menos dias, sem deriva de data nos meses seguintes);
  - Conta financeira padrão para pagamento (opcional, pertencente ao mesmo contexto financeiro);
  - **Parâmetros opcionais de encargos para rolagem parcial (`PD-03` aprovada):**
    - Percentual de juros rotativo mensal (%);
    - Percentual de multa (%);
    - Percentual de IOF diário (%);
    - Percentual de IOF adicional (%).
  - Situação (`Ativo`, `Bloqueado`, `Cancelado`).
- **RF-043.2 (Regras de Bloqueio e Cancelamento):**
  - **Cartão `Bloqueado`:** Impede o registro de novas compras, mantendo totalmente liberadas as operações de consulta, fechamento de faturas, pagamentos, antecipações e estornos de obrigações já existentes;
  - **Cartão `Cancelado`:** Impede o registro de novas compras e encerra o uso comercial do cartão, preservando histórico e faturas/parcelas remanescentes pagáveis até quitação *(ver `PD-05`)*;
  - **Alteração de Dia de Fechamento/Vencimento:** Ao editar o dia de fechamento ou vencimento de um cartão, as faturas já `Fechada`, `Paga`, `Parcialmente paga` ou `Rolada` devem permanecer inalteradas em suas datas originais, aplicando as novas datas apenas a faturas futuras ainda não consolidadas.

#### **RF-046 — Cálculo em Tempo Real de Limite Disponível e Compras Internacionais**
*(Nota: abrange tanto o cálculo de limite quanto as regras de compras internacionais previstas em `PD-06`.)*
- **RF-046.1 (Limite Disponível Determinístico):** O sistema deve calcular em tempo real para cada cartão:
  - **Limite Utilizado:** somatório de todos os débitos ainda não quitados em faturas em aberto (`Aberta`, `Fechada`, `Parcialmente paga`, `Atrasada`), mais todas as parcelas futuras ainda não vencidas/faturadas de compras parceladas, descontando eventuais pagamentos parciais já efetuados e créditos/estornos aplicados;
  - **Limite Disponível:** `Limite Total - Limite Utilizado`;
  - Sempre que um pagamento de fatura, estorno/reembolso ou desconto por antecipação for confirmado, o limite disponível deve ser recomposto imediatamente na proporção exata.
  - Caso compras ou encargos façam o limite utilizado superar o limite total, o sistema emite alerta informativo claro de `"Limite do cartão excedido"` indicando o valor excedente *(ver `PD-05` sobre comportamento não-bloqueante)*.
- **RF-046.2 (Compras Internacionais Multimoeda e Conferência Cambial — `PD-06` aprovada):**
  - Ao registrar uma compra em moeda diferente da moeda principal do cartão (ex.: compra em `USD` ou `EUR` em cartão `BRL`), o usuário informa o **valor original na moeda estrangeira** e seleciona a **moeda original**;
  - O sistema obtém a **cotação oficial diária vigente** na data da compra (`PTAX/BCB` para pares com BRL ou `Frankfurter` para demais pares, respeitando o fallback de feriado/fim de semana já existente), exibindo a taxa aplicada e o valor convertido estimado na moeda do cartão (também permitindo taxa efetiva inicial opcional informada pelo usuário);
  - A compra preserva imutavelmente o valor original na moeda estrangeira, a moeda original e a cotação inicial utilizada na estimativa;
  - No fechamento ou preparação de pagamento da fatura *(ver `PD-04`)*, caso a cotação oficial ou o valor final cobrado pelo emissor (incluindo variação cambial/spread/IOF) divirja da estimativa inicial, o sistema permite registrar a conferência cambial gerando automaticamente um item explícito e auditável de **Ajuste Cambial / Encargo Internacional** na fatura para igualar centavo por centavo o extrato real do banco e ajustar proporcionalmente o DRE do vencimento da fatura e o limite disponível.

---

### 2.2. Compras à Vista, Parceladas e Competência (`RF-044`, `RF-045` e `RF-048`)

#### **RF-044 — Registro de Compras à Vista e Parceladas e Alocação de Fatura**
O sistema deve permitir registrar compras no cartão de crédito contendo: cartão ativo, descrição, valor total (e moeda original quando internacional), quantidade de parcelas (`1` a `120`), data da compra, categoria e subcategoria (opcional) de despesa, e observações opcionais.
- **RF-044.1 (Determinação Automática da Fatura Alvo):**
  - O sistema determina automaticamente a fatura inicial da compra comparando a `data da compra` com o ciclo de fechamento do cartão *(ver `PD-01` para a regra exata no próprio dia de fechamento)*;
  - Quando `dia de vencimento < dia de fechamento` (ex.: fecha dia 25, vence dia 05), o vencimento da fatura ocorre no **mês civil seguinte** ao mês de fechamento; quando `dia de vencimento > dia de fechamento` (ex.: fecha dia 05, vence dia 15), ocorre no **mesmo mês civil** do fechamento;
  - Caso a fatura calculada já esteja `Fechada`, `Paga` ou `Rolada` (ex.: usuário fechou manualmente antes ou lançou uma compra retroativa), o sistema não altera silenciosamente a fatura já fechada: informa claramente e aloca na próxima fatura `Aberta` (ou exige escolha explícita).
- **RF-044.2 (Cancelamento/Exclusão de Compra):** Compras lançadas por engano em faturas ainda `Aberta` e sem parcelas pagas podem ser canceladas de forma auditável (removendo suas parcelas futuras não faturadas/pagas e liberando o limite); compras com parcelas já pertencentes a faturas `Fechada` ou `Paga` devem ser ajustadas via **Estorno/Reembolso** (`RF-051`), preservando a integridade histórica da fatura fechada.

#### **RF-045 — Parcelamento Determinístico sem Dízimas e Travessia de Anos (`PD-05` aprovada)**
- **RF-045.1 (Rateio Exato sem Dízimas):** Ao dividir uma compra em `N` parcelas (`1` a `120`), o sistema deve realizar divisão inteira exata em subunidades mínimas (`BigInt`), alocando eventual centavo residual na **1ª parcela** (`PD-05` aprovada), de modo que `soma(parcela 1 .. N) === valor total da compra` em 100% dos casos (ex.: R$ 100,00 em 3x = R$ 33,34 + R$ 33,33 + R$ 33,33).
- **RF-045.2 (Projeção Sequencial e Travessia de Ciclos Anuais):** Cada parcela `k` de `1..N` (identificada como `k/N`) é associada à respectiva fatura mensal sequencial (`Fatura Inicial + k - 1 meses`), atravessando naturalmente múltiplos anos civis (ex.: novembro/2026 até maio/2027 ou anos posteriores), sem jamais ser duplicada ou recriada por média na virada de ciclo anual.

#### **RF-048 — Impacto das Despesas de Cartão no DRE pelo Vencimento da Fatura**
- **Regra Inegociável Aprovada pelo PO:** Todas as compras à vista, parcelas individuais de compras parceladas, ajustes cambiais, descontos de antecipação, estornos/reembolsos e novos encargos de rolagem (`juros/multa/IOF`) impactam o resultado financeiro (DRE) **exclusivamente no mês da `data de vencimento` da fatura à qual pertencem**, independentemente da data exata da compra ou da data em que o boleto da fatura for pago.

---

### 2.3. Ciclo de Vida das Faturas, Pagamento Integral e Rolagem Parcial (`RF-047`, `RF-049` e `RF-050`)

#### **RF-047 — Consolidação, Fechamento e Estados das Faturas**
O sistema deve consolidar automaticamente todos os itens (compras à vista, parcelas do mês, principal rolado, encargos, ajustes cambiais, descontos e créditos/estornos) em faturas mensais únicas por cartão e período de referência.
- **RF-047.1 (Atributos da Fatura):** Cartão, período de referência (`Mês/Ano` de vencimento ou referência clara), data de fechamento, data de vencimento, valor total da fatura (soma líquida de débitos menos créditos/descontos), valor já pago, saldo pendente a pagar e situação.
- **RF-047.2 (Estados e Transições da Fatura):**
  - `Aberta`: fatura do ciclo em andamento recebendo novos lançamentos;
  - `Fechada`: fatura encerrada para novas compras (por atingimento da data de fechamento ou ação explícita do usuário), consolidando o saldo devido e abrindo/preparando automaticamente a fatura `Aberta` do ciclo seguinte;
  - `Parcialmente paga`: fatura que recebeu pagamento parcial inferior ao saldo devido, antes da confirmação de rolagem ou enquanto aguarda quitação complementar no mesmo ciclo;
  - `Rolada`: fatura parcialmente paga cujo saldo remanescente foi formalmente transferido/rolado para a fatura subsequente (zerando o saldo pendente na fatura antiga para evitar cobrança dupla);
  - `Paga`: fatura integralmente quitada (ou quitada após compensação de créditos/estornos);
  - `Atrasada`: estado operacional calculado quando a data civil atual ultrapassar a data de vencimento e a fatura permanecer `Aberta`, `Fechada` ou `Parcialmente paga` com saldo pendente positivo.
- **RF-047.3 (Integração com `Saldo Comprometido` e `Saldo Livre` — `PD-01`):**
  - O saldo pendente a pagar das faturas do cartão no ciclo atual compõe automaticamente o **`Saldo Comprometido`** do contexto financeiro *(ver `PD-02` sobre o alcance da fatura `Aberta`)*, sendo abatido em tempo real à medida que pagamentos ou créditos forem registrados.

#### **RF-049 — Pagamento Integral (ou Antecipado) de Fatura sem Duplicidade no DRE**
- **RF-049.1 (Liquidação Bancária sem Nova Despesa):** Ao registrar o pagamento integral de uma fatura `Fechada`, `Atrasada` ou `Parcialmente paga` (ou pagamento antecipado de saldo parcial/total em fatura `Aberta`) escolhendo a conta financeira de débito e a data do pagamento:
  - Debita o valor efetivamente pago na conta financeira selecionada (registrando movimentação de pagamento de fatura no razão bancário);
  - Atualiza o valor pago e o saldo pendente da fatura (passando a `Paga` se quitada integralmente);
  - Recompõe imediatamente o limite disponível do cartão;
  - Abate o `Saldo Comprometido` do contexto e reavalia em tempo real os alertas de `Reserva Descoberta` (`RF-040`), retornando alerta não-bloqueante caso o pagamento da fatura deixe alguma reserva descoberta na conta ou no contexto;
  - **Proibição estrita:** O pagamento da fatura é uma **liquidação de obrigação**, jamais podendo gerar uma nova despesa no DRE (as despesas já estão contabilizadas pelos itens da fatura no vencimento).
- **RF-049.2 (Estorno de Pagamento de Fatura):** Caso um pagamento de fatura tenha sido lançado na conta errada ou com valor incorreto, permite estorno auditável com justificativa obrigatória, revertendo de forma compensatória no razão bancário e restaurando o saldo pendente da fatura sem apagar histórico.

#### **RF-050 — Pagamento Parcial e Rolagem de Saldo Devedor com Encargos Configuráveis (`PD-03` aprovada)**
Quando o usuário registrar pagamento inferior ao valor pendente de uma fatura `Fechada` ou `Atrasada` e confirmar a **rolagem do saldo remanescente** para a fatura do mês subsequente (ou acionar a rolagem sobre uma fatura `Parcialmente paga`):
- **RF-050.1 (Transferência Atômica do Principal sem Dupla Contagem):**
  1. Debita apenas o valor efetivamente pago na conta financeira selecionada;
  2. Calcula o `Principal Rolado = Saldo Pendente da Fatura - Valor Pago`;
  3. Transfere o `Principal Rolado` como item específico na fatura do mês subsequente marcado estritamente como **neutro no DRE** (jamais duplicando a despesa das compras já alocadas à fatura original);
  4. Marca a fatura original como `Rolada` com saldo pendente local encerrado (evitando contagem dupla tanto no `Saldo Comprometido` quanto no `Limite Utilizado` entre as duas faturas).
- **RF-050.2 (Cálculo Sugerido Automático e Edição Manual de Encargos):**
  - Utilizando os percentuais cadastrados no cartão (`juros rotativo mensal`, `multa`, `IOF diário` e `IOF adicional`), o sistema calcula e pré-preenche automaticamente a sugestão discriminada dos encargos financeiros sobre o `Principal Rolado` *(ver `PD-03` sobre fórmula por período)*;
  - Todos os valores sugeridos de encargos (juros, multa, IOF ou valor consolidado de encargos) devem ser **totalmente editáveis manualmente pelo usuário** na tela antes de confirmar a rolagem (incluindo possibilidade de zerar caso tenha sido um acordo sem encargos ou ajustar para bater ao centavo com a fatura bancária real);
  - Os encargos confirmados entram na fatura subsequente como **despesa financeira elegível ao DRE** na competência do vencimento da fatura subsequente (classificados em categoria financeira apropriada, ex.: `Encargos e Juros de Cartão`), somando também no limite utilizado e no total a pagar da próxima fatura.

---

### 2.4. Estornos, Reembolsos e Antecipação de Parcelas (`RF-051` e `RF-052`)

#### **RF-051 — Estornos de Compras e Reembolsos/Créditos em Fatura**
O sistema deve suportar duas formas de crédito/estorno no cartão, mantendo rastreabilidade e coerência no limite e no DRE:
- **RF-051.1 (Estorno Total ou Parcial de Compra Existente):**
  - Permite selecionar uma compra à vista ou parcelada para estorno total ou parcial (informando motivo e data);
  - Para parcelas futuras pertencentes a faturas ainda `Aberta`, abate/cancela as parcelas correspondentes diretamente na fatura;
  - Caso o estorno se refira a uma compra cuja fatura já foi `Fechada` ou `Paga`, o crédito correspondente é lançado na fatura `Aberta` vigente (com sinal negativo redutor), mantendo intacta a fatura anterior já fechada/paga.
- **RF-051.2 (Crédito / Reembolso Direto na Fatura):**
  - Permite lançar um crédito avulso na fatura `Aberta` atual (ex.: reembolso de compra, estorno de assinatura, crédito de contestação), reduzindo o valor total a pagar da fatura, recompondo o limite disponível e reduzindo o valor líquido de despesas no DRE do vencimento daquela fatura.
- **RF-051.3 (Tratamento de Fatura com Saldo Credor):** Caso os créditos/estornos em uma fatura superem os débitos (saldo líquido a favor do titular), o sistema exibe claramente o **Saldo Credor disponível**, não exige pagamento bancário e transfere o crédito remanescente automaticamente para abater a fatura seguinte ao fechar.

#### **RF-052 — Antecipação de Parcelas Futuras com Suporte a Desconto**
O usuário deve poder antecipar uma ou mais parcelas futuras de uma compra parcelada (pertencentes a faturas posteriores ainda não fechadas) para a fatura `Aberta` atual (ou outra fatura alvo `Aberta`).
- **RF-052.1 (Movimentação Segura de Parcelas):**
  - Permite selecionar individualmente ou em bloco as parcelas futuras a antecipar (preservando 100% intactas as parcelas anteriores já pertencentes a faturas fechadas/pagas);
  - Realoca as parcelas selecionadas das faturas futuras originais para a fatura alvo escolhida, atualizando os totais das faturas envolvidas e ajustando o mês de competência no DRE para o vencimento da nova fatura alvo.
- **RF-052.2 (Desconto por Antecipação):**
  - Permite informar um **desconto por antecipação** (opcional, em valor positivo);
  - O desconto é lançado como item redutor explícito na fatura alvo (vinculado à compra/antecipação), abatendo o valor total a pagar da fatura, reduzindo no mesmo valor o impacto líquido da despesa no DRE daquela fatura e recompondo imediatamente o limite disponível do cartão pelo valor economizado.

---

### 2.5. Requisitos Transversais: Permissões, Auditoria e Comunicação Humana (`RF-071` e `RF-072`)

- **RF-071 (Permissões Granulares e Auditoria Imutável de Crédito):**
  - Respeitar integralmente as permissões por contexto financeiro já definidas na organização:
    - `Visualizador`: apenas leitura (`card:read`);
    - `Operador`: leitura e registro de compras (`card:read` + `card:purchase`), impedido de cadastrar/editar/bloquear cartões, fechar faturas, pagar/rolar faturas, antecipar parcelas ou lançar estornos sem permissão específica;
    - `Gestor Financeiro` e `Proprietário`: acesso completo (`card:read`, `card:manage`, `card:purchase`, `card:pay_invoice`) nos contextos autorizados.
  - Registrar na trilha de auditoria append-only todas as operações críticas: criação/edição/bloqueio/cancelamento de cartão, compras (à vista, parceladas, internacionais), fechamento de fatura, conferência/ajuste cambial, pagamentos (integrais, parciais e estornos), rolagem com encargos, antecipação de parcelas e estornos/reembolsos, contendo usuário ator, contexto, data/hora e resumo antes/depois.
- **RF-072 (Comunicação 100% Humana na Interface — Continuidade de `RF-068`):**
  - Todos os estados de cartão e fatura (`Aberta`, `Fechada`, `Parcialmente paga`, `Rolada`, `Paga`, `Atrasada`), tipos de item na fatura (`Compra à vista`, `Parcela X/N`, `Principal rolado da fatura anterior`, `Encargos de rolagem`, `Ajuste cambial`, `Desconto de antecipação`, `Estorno / Crédito`), alertas de limite ou reserva descoberta e mensagens de erro devem ser exibidos exclusivamente em português natural e claro, proibindo códigos técnicos, identificadores internos ou enums crus.

---

## 3. Requisitos Não Funcionais (RNF)

### 3.1. Segurança, Isolamento Multi-Tenant e Auditoria
- **RNF-033 (Isolamento Multi-Tenant Estrito em Cartões e Faturas):** Cartões, compras, parcelas, faturas, itens de fatura e pagamentos devem impor isolamento absoluto por organização e contexto financeiro na aplicação e no banco de dados (RLS fail-closed); tentativas de consultar ou manipular cartões/faturas de outra organização (IDOR) ou vincular conta bancária de outro contexto devem ser bloqueadas e registradas em auditoria de segurança.
- **RNF-034 (Auditoria Append-Only e Imutabilidade Financeira):** Faturas fechadas ou pagas e pagamentos realizados não podem ser apagados silenciosamente; qualquer ajuste posterior exige estorno, crédito compensatório ou nova movimentação rastreável registrada em auditoria.

### 3.2. Integridade Financeira, Precisão Monetária e Atomicidade
- **RNF-035 (Precisão Monetária Absoluta e Zero Dízimas):** Todos os valores de limite, compras, rateio de parcelas, taxas percentuais de encargos, cálculos sugeridos de juros/multa/IOF, conversões cambiais e totais de fatura devem utilizar representação inteira exata em subunidades mínimas (`BigInt` / centavos conforme `ISO-4217`) e aritmética decimal determinística, sendo estritamente proibido o uso de ponto flutuante binário.
- **RNF-036 (Atomicidade Transacional e Idempotência):** Criação de compra parcelada (geração integral de todas as `N` parcelas nas faturas correspondentes), fechamento de fatura com abertura da seguinte, pagamento integral/parcial com baixa bancária, rolagem de saldo com encargos e antecipação de parcelas devem ocorrer em transações atômicas (tudo ou nada), protegidas por idempotência contra duplo envio.
- **RNF-037 (Fidelidade de Datas Civis):** Datas de compra, fechamento, vencimento e pagamento devem operar como datas civis (`AAAA-MM-DD`) imunes a deslocamentos por fuso horário (`UTC` vs. local).

### 3.3. Desempenho, Usabilidade e Acessibilidade
- **RNF-038 (Agilidade no Lançamento e Cálculo de Faturas):** O registro de compra (inclusive parcelada em até 120x atravessando anos) e o cálculo em tempo real de limite disponível, `Saldo Comprometido` e prévia de rolagem devem responder de forma ágil (meta p95 < 400 ms para operações cotidianas e < 1 s para parcelamentos longos).
- **RNF-039 (Design Editorial, Clareza de Fatura e Fluxos Ágeis):** Seguindo a direção visual *Precision Ledger Editorial*, o módulo de cartões deve apresentar barra visual limpa de utilização de limite, seletor claro de faturas (`Anterior`, `Atual`, `Próximas`), distinção inequívoca entre principal rolado (neutro no DRE) e encargos (despesa financeira), tabela funcional densa com alinhamento tabular de valores e parcelas (`X/N`), estados vazios orientativos, responsividade completa em desktop/mobile e acessibilidade (contraste WCAG e navegação por teclado).

---

## 4. Matriz de Rastreabilidade das Regras Inegociáveis na Etapa 5

| # | Regra Inegociável (`PROMPT.md` / `Especificação` / Decisões PO) | Requisitos Relacionados | Critérios Gherkin |
| :---: | :--- | :--- | :--- |
| 1 | Compra parcelada exata sem dízimas (centavos residuais na 1ª parcela — `PD-05`) e travessia de ciclos anuais sem duplicação | `RF-044`, `RF-045`, `RNF-035`, `RNF-036` | Cenário 02 |
| 2 | Despesa de cartão impacta o DRE no mês de vencimento da fatura (`due_date`) | `RF-048`, `RF-044` | Cenário 03 |
| 3 | Pagamento de fatura liquida obrigação e debita conta sem duplicar despesa no DRE | `RF-049`, `RNF-036` | Cenário 03 |
| 4 | Pagamento parcial rola saldo remanescente para próxima fatura com principal neutro no DRE e encargos editáveis (juros/multa/IOF — `PD-03`) como nova despesa financeira | `RF-050`, `RNF-035`, `RNF-036` | Cenário 06 |
| 5 | Compras internacionais convertidas via PTAX/Frankfurter na data com conferência/ajuste cambial no fechamento/pagamento (`PD-06`) | `RF-046` (`RF-046.2`) | Cenário 04 |
| 6 | Fatura em aberto compõe o `Saldo Comprometido` no cálculo do `Saldo Livre` (`PD-01`) | `RF-047` (`RF-047.3`) | Cenário 05 |
| 7 | Limite disponível calculado em tempo real e recomposto por pagamentos, antecipações e estornos | `RF-043`, `RF-046`, `RF-051`, `RF-052` | Cenário 01, Cenário 07, Cenário 08 |
| 8 | Isolamento multi-tenant, permissões granulares, bloqueio seguro e linguagem 100% humana | `RF-043.2`, `RF-071`, `RF-072`, `RNF-033` | Cenário 09, Cenário 10 |

---

## 5. Premissas, Restrições, Dependências e Fora de Escopo

### 5.1. Premissas
- As cotações cambiais diárias (`PTAX/BCB` e `Frankfurter`) e o conversor de moedas da Etapa 1 estão operacionais para suportar compras internacionais na moeda de origem.
- As permissões granulares do catálogo (`card:read`, `card:manage`, `card:purchase`, `card:pay_invoice`) já estão definidas nos perfis da organização (`Proprietário`, `Gestor`, `Operador`, `Visualizador`).
- O DRE e o Fluxo de Caixa definitivos consolidarão na Etapa 6 as despesas elegíveis das faturas na competência do vencimento, bem como as saídas bancárias de pagamento de fatura sem duplicidade.

### 5.2. Restrições de Negócio
- **Zero Duplicidade no DRE:** Nem o pagamento integral/parcial de uma fatura nem a transferência do principal rolado para a fatura seguinte podem gerar segunda contagem de despesa no resultado.
- **Imutabilidade de Faturas Fechadas/Pagas:** Nenhuma compra retroativa ou alteração de data de fechamento do cartão pode modificar silenciosamente o conteúdo de uma fatura já fechada ou paga.
- **Soberania de Ajustes:** Encargos calculados automaticamente na rolagem e valores convertidos em compras internacionais devem sempre permitir conferência/edição pelo usuário antes da confirmação, garantindo aderência ao centavo com a fatura bancária real.

### 5.3. Dependências com Outras Etapas
- **Etapas 1 e 2 (Concluídas):** Contas financeiras, razão bancário imutável (`ledger_movements`), cotações cambiais e trilha de auditoria.
- **Etapa 3 (Concluída):** Ciclos anuais e projeções futuras onde as parcelas de compras parceladas plurianuais são refletidas sem duplicação.
- **Etapa 4 (Concluída):** Cálculo dos 4 Saldos (recebendo agora o saldo aberto das faturas no `Saldo Comprometido`) e detector não-bloqueante de `Reserva Descoberta` disparado quando o pagamento de uma fatura reduzir a liquidez abaixo do reservado.
- **Etapa 6 (Futura — Inteligência Financeira):** Relatórios consolidados avançados (DRE gerencial multiperíodo, comparativos de cartões, exportação CSV/PDF).

### 5.4. Explicitamente Fora de Escopo na Etapa 5
- Captura automática de compras via Open Finance, leitura automática de arquivos de fatura PDF/OFX ou integração com adquirentes/emissores bancários.
- Gestão de programas de pontos/milhas aéreas ou cálculo automático de cashback promocional externo.
- Cartões corporativos virtuais emitidos pela plataforma ou emissão de boletos.
- Exportações gerenciais completas da Etapa 6 (DRE consolidado PDF/CSV e comparativo multicontexto completo).

---

## 6. Critérios de Aceitação (Gherkin)

### Cenário 01 — Cadastro de Cartão, Limite Disponível em Tempo Real e Alerta de Limite Excedido
```gherkin
Cenário: Cadastro de cartão com taxas de rolagem e cálculo imediato do limite disponível após compras
Dado que o contexto "Finanças Pessoais" possui a "Conta Corrente" com R$ 4.000,00
Quando o Gestor Financeiro cadastra o cartão "Cartão Principal" com limite total de R$ 2.000,00, fechamento dia 20, vencimento dia 05, conta padrão "Conta Corrente", juros rotativo de 12,5% ao mês, multa de 2,0%, IOF adicional de 0,38% e IOF diário de 0,0082%
Então o limite disponível exibido para o "Cartão Principal" deve ser R$ 2.000,00
Quando o usuário registra uma compra à vista de R$ 1.500,00 e depois outra compra de R$ 700,00 no mesmo cartão
Então o sistema não deve bloquear o registro da realidade financeira, atualizando o limite utilizado para R$ 2.200,00 e o limite disponível para -R$ 200,00
E deve exibir um alerta informativo destacado em linguagem humana informando que o limite do cartão foi excedido em R$ 200,00
```

### Cenário 02 — Compra Parcelada Sem Dízimas (`PD-05`) Atravessando Ciclos Anuais
```gherkin
Cenário: Compra parcelada em novembro atravessa virada do ano sem dízimas e projeta parcelas nos ciclos corretos
Dado que o "Cartão Principal" possui limite total de R$ 5.000,00, fechamento dia 25 e vencimento dia 05 do mês seguinte
Quando o usuário registra em "2026-11-10" uma compra de "Smartphone" no valor de R$ 100,00 em 3 parcelas e uma compra de "Notebook" no valor de R$ 1.200,00 em 6 parcelas
Então para "Smartphone" o sistema deve gerar 3 parcelas com soma exata de R$ 100,00 alocando o centavo residual na primeira parcela (1/3: R$ 33,34; 2/3: R$ 33,33; 3/3: R$ 33,33)
E para "Notebook" o sistema deve gerar 6 parcelas de R$ 200,00 distribuídas exatamente nas faturas de vencimento dezembro/2026 (1/6) até maio/2027 (6/6)
E todas as parcelas de 2027 devem compor as faturas futuras e projeções do ciclo 2027 sem duplicação nem recálculo por média
E o limite disponível do "Cartão Principal" deve cair exatamente para R$ 3.700,00
```

### Cenário 03 — Competência no DRE por Vencimento da Fatura e Pagamento Integral sem Duplicidade
```gherkin
Cenário: Compra após fechamento impacta DRE no mês de vencimento da fatura e pagamento liquida sem duplicar despesa
Dado que o "Cartão Principal" fecha dia 20 e vence dia 05 do mês seguinte, e a "Conta Corrente" possui saldo de R$ 3.000,00
Quando em "2026-01-28" (após o fechamento de janeiro) o usuário registra uma compra à vista de R$ 300,00 na categoria "Alimentação"
Então a compra deve ser alocada automaticamente à fatura que fecha em "2026-02-20" e vence em "2026-03-05"
E o impacto da despesa de R$ 300,00 em "Alimentação" no DRE deve ocorrer exclusivamente em março/2026 (mês do vencimento da fatura), sendo R$ 0,00 em janeiro e fevereiro/2026
Quando a fatura é fechada em "2026-02-20" e em "2026-03-05" o usuário paga integralmente os R$ 300,00 debitando da "Conta Corrente"
Então o saldo da "Conta Corrente" deve diminuir para R$ 2.700,00
E a fatura de março/2026 deve passar para "Paga", recompondo R$ 300,00 no limite disponível do cartão
E o resultado (DRE) de março/2026 deve permanecer exatamente com R$ 300,00 de despesa em "Alimentação" (sem duplicar a despesa no pagamento)
```

### Cenário 04 — Compra Internacional Multimoeda com Conferência e Ajuste Cambial (`PD-06`)
```gherkin
Cenário: Compra em moeda estrangeira usa cotação diária na compra e permite ajuste cambial exato no fechamento
Dado que o "Cartão Principal" tem moeda principal "BRL", fechamento dia 20 e vencimento dia 05
E a cotação oficial registrada em "2026-04-10" é 1 USD = 5,00 BRL
Quando o usuário registra uma compra internacional em "2026-04-10" de US$ 100,00 na categoria "Assinaturas"
Então o sistema deve registrar o valor original de US$ 100,00 e estimar a fatura de maio/2026 em R$ 500,00 (com limite utilizado inicial de R$ 500,00)
Quando no fechamento em "2026-04-20" o banco fecha a fatura cobrando efetivamente R$ 532,40 pela variação cambial e IOF internacional
E o usuário registra na conferência cambial do fechamento o valor final de R$ 532,40
Então o sistema deve manter preservado o valor original de US$ 100,00 na compra e adicionar um item explícito de "Ajuste Cambial / Encargos Internacionais" de +R$ 32,40 na fatura
E o total fechado da fatura de maio/2026 deve ser exatamente R$ 532,40, ajustando o limite utilizado e a despesa do DRE de maio/2026 para R$ 532,40
```

### Cenário 05 — Fechamento de Fatura, Nova Fatura Aberta e Integração com `Saldo Comprometido` (`PD-01`)
```gherkin
Cenário: Fatura em aberto do ciclo compõe o Saldo Comprometido no cálculo do Saldo Livre e reduz após pagamento
Dado que o contexto "Pessoal" possui "Conta Corrente" com Saldo Bancário Real de R$ 5.000,00, Saldo Reservado de R$ 1.000,00 e R$ 0,00 em contas avulsas a pagar
E a fatura do ciclo atual do "Cartão Principal" está "Fechada" com saldo pendente de R$ 800,00
Quando o usuário consulta os 4 saldos do contexto
Então o Saldo Comprometido deve contabilizar exatamente os R$ 800,00 da fatura do cartão
E o Saldo Livre deve ser exibido exatamente como R$ 3.200,00 (R$ 5.000,00 - R$ 1.000,00 - R$ 800,00)
Quando o usuário paga integralmente os R$ 800,00 da fatura pela "Conta Corrente"
Então o Saldo Bancário passa para R$ 4.200,00, o Saldo Comprometido cai para R$ 0,00 e o Saldo Livre permanece consistente em R$ 3.200,00
```

### Cenário 06 — Pagamento Parcial com Rolagem, Sugestão Automática Editável de Encargos e Zero Dupla Contagem (`PD-03`)
```gherkin
Cenário: Pagamento parcial rola saldo remanescente sem duplicar principal no DRE e com encargos editáveis
Dado que a fatura de março/2026 do "Cartão Principal" (juros 10,0%/mês, multa 2,0%, IOF adicional 0,38%, IOF diário 0,0082%) está fechada em R$ 1.000,00 (já contabilizada no DRE de março)
E a "Conta Corrente" possui saldo de R$ 2.000,00
Quando o usuário registra pagamento parcial de R$ 600,00 na data de vencimento "2026-03-05" selecionando a rolagem dos R$ 400,00 restantes para abril/2026
Então o sistema deve calcular e sugerir automaticamente juros, multa e IOF discriminados sobre o principal rolado de R$ 400,00
Quando o usuário edita manualmente os encargos sugeridos para o total exato de R$ 45,00 (para bater com o banco) e confirma a rolagem
Então a "Conta Corrente" deve ser debitada em exatos R$ 600,00 (saldo R$ 1.400,00)
E a fatura de março/2026 deve refletir pagamento de R$ 600,00 e encerrar seu saldo pendente local como "Rolada" (sem cobrar novamente em março)
E a fatura de abril/2026 deve conter dois itens distintos: "Principal rolado da fatura anterior" de R$ 400,00 (marcado como neutro no DRE) e "Encargos de rolagem" de R$ 45,00 (totalizando R$ 445,00 antes de novas compras)
E o DRE de abril/2026 deve contabilizar exclusivamente R$ 45,00 em encargos financeiros, sem duplicar os R$ 400,00 já contabilizados no DRE de março/2026
```

### Cenário 07 — Antecipação de Parcelas Futuras com Desconto
```gherkin
Cenário: Antecipação de parcelas futuras com desconto atualiza faturas, limite e impacto líquido no DRE
Dado que existe uma compra parcelada em 6x de R$ 200,00 (R$ 1.200,00 total) cujas parcelas 1/6 e 2/6 já pertencem a faturas fechadas/pagas
E as parcelas 3/6 (maio), 4/6 (junho), 5/6 (julho) e 6/6 (agosto) estão em faturas futuras abertas
Quando o usuário seleciona antecipar as parcelas 4/6, 5/6 e 6/6 (soma nominal R$ 600,00) para a fatura aberta de maio/2026 informando desconto de antecipação de R$ 30,00
Então as parcelas 4/6, 5/6 e 6/6 devem ser movidas para a fatura de maio/2026 e removidas das faturas de junho, julho e agosto/2026
E a fatura de maio/2026 deve incluir o item de "Desconto por antecipação" de -R$ 30,00, passando de R$ 200,00 (parcela 3/6) para total líquido de R$ 770,00
E o limite disponível do cartão deve ser recomposto imediatamente em R$ 30,00 pelo desconto obtido
E o DRE projetado de junho, julho e agosto não deve mais conter as parcelas antecipadas, refletindo o valor líquido descontado na competência de maio/2026
```

### Cenário 08 — Estorno / Reembolso em Fatura e Saldo Credor
```gherkin
Cenário: Reembolso em fatura abate valor devido, recompõe limite e transfere saldo credor excedente
Dado que a fatura aberta de junho/2026 do "Cartão Principal" possui uma única compra de R$ 200,00 (limite total R$ 1.000,00, disponível R$ 800,00)
Quando o usuário registra um reembolso/crédito na fatura de junho/2026 no valor de R$ 350,00 referente a devolução de compra paga anteriormente
Então o saldo da fatura de junho/2026 deve passar a exibir Saldo Credor a favor do usuário de R$ 150,00 (valor a pagar R$ 0,00)
E o limite disponível do cartão deve ser recomposto completamente para R$ 1.000,00 (ou R$ 1.150,00 considerando o crédito a favor)
Quando a fatura de junho/2026 é fechada com saldo credor de R$ 150,00
Então nenhum pagamento bancário deve ser exigido em junho e o crédito de -R$ 150,00 deve ser transportado automaticamente para abater a fatura de julho/2026
```

### Cenário 09 — Bloqueio de Cartão Impedindo Novas Compras sem Travar Faturas Existentes
```gherkin
Cenário: Cartão bloqueado impede novas compras enquanto preserva liquidação das faturas pendentes
Dado que o "Cartão Principal" possui uma fatura fechada no valor de R$ 500,00
Quando o Gestor Financeiro altera a situação do "Cartão Principal" para "Bloqueado"
E um usuário tenta registrar uma nova compra de R$ 50,00 no cartão bloqueado
Então o sistema deve rejeitar a nova compra exibindo mensagem clara em linguagem humana informando que o cartão está bloqueado para novas compras
Quando o Gestor Financeiro registra o pagamento integral dos R$ 500,00 da fatura fechada do mesmo cartão
Então o pagamento deve ser concluído normalmente, passando a fatura para "Paga" e registrando o débito na conta bancária
```

### Cenário 10 — Isolamento Multi-Tenant, Controle de Permissões e Linguagem 100% Humana
```gherkin
Cenário: Bloqueio de acesso cruzado entre organizações, restrição de papel Operador e mensagens 100% humanas
Dado que existem duas organizações isoladas "Organização Alfa" e "Organização Beta"
E "Lucas" possui papel "Operador" no contexto "Empresa Alfa" da "Organização Alfa" (com permissão apenas de consultar cartões e lançar compras)
Quando "Lucas" tenta consultar faturas ou lançar compra em um cartão pertencente à "Organização Beta" informando seu identificador
Então o sistema deve bloquear a tentativa sem vazar dados da "Organização Beta" e registrar o evento na auditoria de segurança
Quando "Lucas" tenta pagar uma fatura, fechar uma fatura ou cadastrar um novo cartão na "Empresa Alfa"
Então o sistema deve negar a ação por ausência de permissão apropriada, apresentando mensagem clara em português natural sem expor códigos técnicos, UUIDs ou enums crus
```

---

## 7. Decisões Pendentes para o Product Owner (`pending_decisions`)

Embora as regras fundamentais de competência no DRE (`due_date`), encargos sugeridos e editáveis (`PD-03`), centavos residuais na 1ª parcela (`PD-05`), conversão internacional (`PD-06`) e inclusão de faturas no `Saldo Comprometido` (`PD-01`) já tenham sido aprovadas pelo PO, o detalhamento desta Etapa 5 identificou 6 decisões operacionais e de integração que afetam datas de faturas, cálculo exato de `Saldo Livre` ou experiência do usuário. Solicitamos validação antes da fase de arquitetura (`solution-architect`):

1. **PD-01 (Etapa 5) — Regra de Corte para Compra Realizada no Próprio Dia de Fechamento (`RF-044`):**
   - *Contexto:* Para um cartão que fecha todo dia `20`, uma compra registrada exatamente em `20/01` precisa de regra determinística para saber se cai na fatura que fecha hoje (`20/01`) ou já na próxima (`20/02`).
   - *Opções:*
     - **(A — Recomendada):** Compras com data **estritamente anterior** ao dia de fechamento (`data < fechamento`) entram na fatura do ciclo atual; compras na data do fechamento ou após (`data >= fechamento`) entram automaticamente na **próxima fatura** (padrão brasileiro de "melhor dia de compra"), permitindo ao usuário alterar manualmente a fatura alvo caso o emissor tenha incluído na fatura anterior ainda aberta.
     - **(B):** Compras no próprio dia do fechamento (`data <= fechamento`) ainda entram na fatura que fecha naquele dia.

2. **PD-02 (Etapa 5) — Alcance da Fatura `Aberta` no `Saldo Comprometido` do Contexto (`RF-047` / `PD-01` Marco 1):**
   - *Contexto:* Conforme `PD-01` do Marco 1 e `TASK-004.md`, faturas abertas do ciclo atual compõem o `Saldo Comprometido`. Como a data de vencimento de uma fatura `Aberta` pode cair no mês seguinte (ex.: compra em `27/11` em fatura que vence em `15/12`), é preciso alinhar o comportamento quando o horizonte da organização é `"Fim do mês corrente"`.
   - *Opções:*
     - **(A — Recomendada):** Incluir no `Saldo Comprometido` todas as faturas com saldo pendente (`Fechada`, `Atrasada`, `Parcialmente paga` sem rolagem concluída) **e também a fatura `Aberta` corrente de cada cartão ativo** (já que compras feitas na fatura em curso já comprometem a capacidade de pagamento do usuário agora), sem incluir parcelas de meses futuros posteriores à fatura atual.
     - **(B):** Incluir faturas (`Aberta`, `Fechada`, `Parcialmente paga`) no `Saldo Comprometido` estritamente quando sua data de vencimento cair até o limite do horizonte configurado (`Fim do mês corrente` ou `Próximos 30 dias`), mais faturas já `Atrasadas`.

3. **PD-03 (Etapa 5) — Fórmula Base de Sugestão dos Encargos na Rolagem Parcial (`RF-050` / `PD-03` Marco 1):**
   - *Contexto:* O sistema pré-preenche a sugestão de juros rotativo mensal, multa, IOF diário e IOF adicional quando o usuário rola parte da fatura para o mês seguinte.
   - *Opções:*
     - **(A — Recomendada):** Calcular sobre o `Principal Rolado` considerando o intervalo exato de dias entre o vencimento da fatura atual e o vencimento da próxima fatura (`Dias`): `Multa = Principal × %Multa`, `Juros = Principal × %Juros_Mensal × (Dias / 30)`, `IOF = Principal × (%IOF_Adicional + %IOF_Diário × min(Dias, 365))`, exibindo o cálculo aberto linha a linha e mantendo edição manual livre antes de confirmar.
     - **(B):** Aplicar taxa fixa mensal cheia (`30 dias` fixos) independentemente da quantidade real de dias entre os vencimentos.

4. **PD-04 (Etapa 5) — Momento e Modo da Conferência Cambial em Compras Internacionais (`RF-046` / `PD-06` Marco 1):**
   - *Contexto:* Compras internacionais entram provisoriamente estimadas pela cotação oficial diária (`PTAX/BCB` + `Frankfurter`) da data da compra, mas podem sofrer variação cambial, spread bancário e IOF até o fechamento/pagamento.
   - *Opções:*
     - **(A — Recomendada):** Ao fechar ou pagar uma fatura que contenha compras internacionais, oferecer uma etapa assistida **"Conferência Cambial da Fatura"**, sugerindo a atualização pela cotação oficial do dia e permitindo informar diretamente o **valor final em moeda do cartão cobrado no extrato**, gerando item explícito e auditável de `Ajuste Cambial` (elegível ao DRE do vencimento) sem sobrescrever o valor original em moeda estrangeira.
     - **(B):** Recalcular automaticamente os valores na data de fechamento pela PTAX vigente do dia do fechamento de forma automática, mantendo edição manual opcional posterior.

5. **PD-05 (Etapa 5) — Compra Acima do Limite Disponível e Cancelamento de Cartão com Saldo Aberto (`RF-043`, `RF-046`):**
   - *Contexto:* Definir o comportamento do produto quando uma compra ultrapassa o limite cadastrado ou quando o titular decide cancelar um cartão que ainda possui parcelas/faturas não quitadas.
   - *Opções:*
     - **(A — Recomendada):** (1) **Não bloquear** compras ou encargos acima do limite (emitindo alerta visual informativo de `"Limite do cartão excedido"` com o valor excedente); e (2) **Permitir cancelar** o cartão mesmo havendo faturas ou parcelas futuras em aberto, travando novas compras enquanto mantém as faturas existentes pagáveis e acompanháveis até quitação total.
     - **(B):** Bloquear registro de compra que exceda o limite disponível e impedir cancelamento do cartão enquanto existir saldo ou parcela pendente.

6. **PD-06 (Etapa 5) — Pagamento de Fatura Utilizando Recursos de uma Reserva Financeira (`RF-049` x Etapa 4):**
   - *Contexto:* Na Etapa 4, o usuário pode utilizar diretamente uma reserva para pagar uma despesa (`EXPENSE_UTILIZATION`) evitando dupla contagem no DRE e no Saldo Livre. Caso o usuário tenha guardado reserva para uma compra (ex.: `"Reserva Viagem"`) e feito a compra no cartão de crédito, como deve quitar a fatura com essa reserva?
   - *Opções:*
     - **(A — Recomendada):** Permitir selecionar opcionalmente uma **Reserva** no fluxo de pagamento de fatura (modalidade `"Quitação com uso de reserva"`), abatendo atomicamente o saldo da conta bancária, o saldo da reserva utilizada e a obrigação da fatura sem gerar nova despesa no DRE (já contabilizada na compra) e sem penalizar duas vezes o Saldo Livre.
     - **(B):** Manter o pagamento de fatura exclusivamente por conta bancária direta; o usuário realiza antes um resgate `"Devolução ao saldo livre"` na reserva e depois paga a fatura normalmente.

# TASK-003 — Especificação de Requisitos de Produto (Etapa 4: Reservas Financeiras, Saldo Livre e Alertas de Reserva Descoberta)

- **ID da Demanda:** TASK-003
- **Etapa do Roadmap:** Etapa 4 — Reservas Financeiras
- **Produto:** SaaS de Gestão Financeira Multiempresa / Multicontexto
- **Status:** Aguardando Aprovação do Product Owner (PO)
- **Data:** 2026-11-27
- **Responsável:** Product Analyst
- **Documentos de Referência:**
  - Especificação Funcional e Técnica: [Especificação-do-projeto.md](file:///home/capgestec/projetos/Controle_Financeiro/Especificação-do-projeto.md) (§8, §11.1, §16, §17 e §18)
  - Diretrizes do Produto: [PROMPT.md](file:///home/capgestec/projetos/Controle_Financeiro/PROMPT.md) (§6.3, §6.6 e §10)
  - Requisitos Marco 1 e Catálogo Base: [TASK-001-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-001-requirements.md) (`RF-036` a `RF-042`, `PD-01` e `PD-02` aprovadas)
  - Requisitos Etapa 3 (Planejamento): [TASK-002-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-002-requirements.md) (`PD-04` aprovada)
  - Definição da Demanda: [TASK-003.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-003.md)

---

## 1. Mapeamento de Contexto

### 1.1. Contexto Atual e Problema de Negócio Central
Com as Etapas 1, 2 e 3 concluídas e homologadas, o sistema já controla organizações multi-tenant, múltiplos contextos financeiros independentes, contas bancárias com saldo derivado, movimentações reais e previstas (`Planejado vs. Realizado`), transferências neutras, conciliação auditável, recorrências idempotentes, compromissos limitados e ciclos anuais de planejamento.

Entretanto, falta ainda o pilar que impede a **"ilusão de liquidez"**: olhar para R$ 5.000,00 no saldo bancário e acreditar que todo esse dinheiro está livre para gastar, quando na verdade R$ 1.500,00 pertencem à reserva de emergência, R$ 1.000,00 estão separados para a viagem de férias e R$ 800,00 estão comprometidos com contas a pagar do mês. Em planilhas financeiras comuns, os usuários cometem três erros críticos recorrentes:
1. **Tratam aportes em poupança/reserva como se fossem despesas**, distorcendo o resultado financeiro mensal (DRE) e fazendo parecer que o usuário gastou dinheiro que na realidade continua pertencendo a ele;
2. **Geram dupla contagem ao utilizar a reserva**, contabilizando primeiro o aporte como despesa e, meses depois, contabilizando novamente o pagamento da viagem ou do IPTU como outra despesa;
3. **Não percebem quando a liquidez bancária cai abaixo do total reservado**, gastando o dinheiro que estava "carimbado" para um objetivo sem nenhum alerta preventivo.

A **Etapa 4** resolve essas dores implementando **Reservas Financeiras** (vinculadas a uma conta bancária específica ou globais ao contexto), **ciclo completo de aportes e resgates sem dupla contagem**, **cálculo determinístico dos 4 Saldos** (`Saldo Bancário Real`, `Saldo Reservado`, `Saldo Comprometido` e `Saldo Livre`) e **detecção imediata e não-bloqueante de Reserva Descoberta em dois níveis**.

### 1.2. Usuários-Alvo e Personas

| Persona | Papel no Contexto | Objetivos na Etapa 4 |
| :--- | :--- | :--- |
| **Proprietário / Titular** | Controle integral da organização e seus contextos | Criar e gerenciar reservas pessoais, familiares ou empresariais; definir metas e vínculos com contas; realizar aportes e resgates; monitorar o Saldo Livre real e agir diante de alertas de Reserva Descoberta. |
| **Gestor Financeiro** | Administração dos contextos financeiros autorizados | Estruturar reservas para objetivos e provisões (emergência, IPTU, IPVA, manutenção, investimentos), programar aportes mensais, vincular utilizações à quitação de despesas e reavaliar metas na virada de ciclos anuais. |
| **Operador Financeiro** | Execução operacional diária nos contextos autorizados | Consultar saldos reservados e alertas de cobertura ao executar pagamentos do dia a dia nos contextos permitidos, sem autorização para criar, alterar ou resgatar reservas. |
| **Visualizador / Auditor** | Acompanhamento e conferência (somente leitura) | Consultar a posição consolidada dos 4 saldos, evolução de metas, histórico de aportes/utilizações e alertas de cobertura em modo somente leitura. |

### 1.3. Dores Atuais Endereçadas
- Ilusão de liquidez causada por exibir apenas o saldo bancário total sem deduzir valores reservados e contas a pagar no horizonte curto.
- Distorção do resultado financeiro (DRE) quando o usuário destina recursos para poupança, CDB ou objetivos futuros.
- Dupla contabilização ao pagar despesas anuais (IPTU, IPVA) ou viagens utilizando recursos previamente acumulados.
- Falta de visibilidade sobre qual conta financeira específica perdeu cobertura quando uma reserva está atrelada a determinada conta.
- Perda do histórico acumulado ou recriação indevida de metas já concluídas ao virar o ciclo financeiro anual.

### 1.4. Objetivos da Entrega (Etapa 4)
1. Permitir a criação e gestão de **Reservas Financeiras** com valor-meta opcional, prazo desejado, conta financeira vinculada opcional (ou alocação global no contexto) e ciclo de vida auditável (`Ativa`, `Concluída`, `Cancelada`).
2. Garantir **neutralidade contábil absoluta**: aportes e devoluções ao saldo livre **nunca** geram despesa ou receita no DRE, e a utilização de uma reserva para quitar uma despesa real registra a despesa **uma única vez** sem penalizar duplamente o Saldo Livre.
3. Calcular e exibir de forma determinística e exata (em subunidades inteiras mínimas ISO-4217 / centavos, com zero ponto flutuante) os **Quatro Saldos** (`Saldo Bancário Real`, `Saldo Reservado`, `Saldo Comprometido` e `Saldo Livre`), respeitando integralmente a decisão `PD-01` já aprovada pelo PO.
4. Implementar o **Detector Não-Bloqueante de Reserva Descoberta em Dois Níveis** (Nível 1: por conta vinculada; Nível 2: liquidez do contexto consolidado), respeitando a decisão `PD-02` já aprovada pelo PO.
5. Integrar as reservas com a Etapa 3 (aportes recorrentes programados com comparativo Planejado vs. Realizado e travessia contínua entre ciclos anuais sem recriar reservas concluídas).
6. Manter comunicação **100% humana** na interface (`RF-068`), sem exposição de termos técnicos, identificadores internos ou enums crus.

### 1.5. Jornadas Principais de Uso
1. **Criação de Reserva e Aporte Virtual:** Aline possui R$ 5.000,00 em sua Conta Corrente. Cria as reservas `"Viagem"` (meta R$ 3.000,00) e `"Reserva de Emergência"` (meta R$ 10.000,00) de forma global no contexto `Finanças Pessoais` e aporta virtualmente R$ 1.000,00 e R$ 1.500,00 respectivamente. Seu saldo bancário continua R$ 5.000,00, o reservado passa a R$ 2.500,00, o Saldo Livre cai para R$ 2.500,00 e nenhuma despesa aparece no DRE.
2. **Aporte com Transferência entre Contas:** João tem R$ 4.000,00 na Conta Corrente e cria a reserva `"IPTU 2027"` vinculada à sua conta `"Poupança"` (saldo R$ 0,00). Em uma única operação, registra um aporte de R$ 1.200,00 saindo da Conta Corrente para a Poupança. O sistema executa atomicamente a transferência bancária neutra e credita a reserva na Poupança, mantendo ambos cobertos e o DRE intacto.
3. **Utilização da Reserva em Despesa Real (Zero Dupla Contagem):** Chega o vencimento do IPTU (R$ 1.200,00). João quita a despesa vinculando o resgate da reserva `"IPTU 2027"`. O dinheiro sai da conta bancária (-R$ 1.200,00), a despesa de R$ 1.200,00 é liquidada e contabilizada uma única vez no DRE, a reserva baixa de R$ 1.200,00 para R$ 0,00 e o Saldo Livre do restante do dinheiro não é reduzido duas vezes.
4. **Sinalização Imediata de Reserva Descoberta:** Maria possui R$ 2.500,00 no banco e R$ 2.500,00 em reservas ativas. Ao precisar pagar uma despesa emergencial de R$ 600,00 fora das reservas, o sistema permite o registro da realidade financeira (saldo bancário cai para R$ 1.900,00) e emite imediatamente um alerta destacado de **Reserva Descoberta**, informando exatamente o déficit de cobertura de R$ 600,00.
5. **Travessia de Ciclo Anual e Reavaliação:** Ao virar para o ciclo 2027, a reserva `"Viagem"` (com R$ 1.800,00 acumulados de R$ 3.000,00) atravessa o ano preservando todo seu saldo e histórico e recalculando o aporte mensal necessário até a data desejada, enquanto a reserva `"IPTU 2026"` marcada como `Concluída` permanece no histórico e não é reaberta automaticamente.

---

## 2. Requisitos Funcionais (RF)

> **Convenção de Rastreabilidade:** Os identificadores `RF-036` a `RF-042` detalham os requisitos do Módulo de Reservas definidos na especificação geral do produto ([TASK-001-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-001-requirements.md)), acrescidos dos requisitos operacionais `RF-069` e `RF-070` específicos para auditoria, permissões e experiência desta entrega.

### 2.1. Cadastro, Vinculação e Ciclo de Vida de Reservas (`RF-036`)

#### **RF-036 — Cadastro, Alocação e Ciclo de Vida de Reservas Financeiras**
O sistema deve permitir criar, consultar, editar, concluir e cancelar reservas financeiras dentro de cada contexto financeiro da organização.
- **RF-036.1 (Atributos da Reserva):** Cada reserva financeira deve possuir:
  - Nome identificador claro (único entre reservas ativas do mesmo contexto) e descrição/finalidade opcional;
  - Contexto financeiro proprietário;
  - Moeda da reserva (padrão ISO-4217; por padrão a moeda do contexto);
  - **Escopo de alocação (Conta Vinculada Opcional):**
    - *Reserva Vinculada a Conta:* associada a uma conta financeira ativa específica do mesmo contexto (ex.: Poupança, CDB ou Conta de Investimentos);
    - *Reserva Global do Contexto:* sem conta bancária fixa vinculada, utilizando a liquidez geral do contexto;
  - Valor-meta opcional (positivo, quando o objetivo tiver alvo definido) e Data desejada opcional;
  - Aporte mensal planejado opcional (com cálculo orientativo automático de **aporte mensal sugerido** sempre que houver valor-meta e data desejada futura: `(Valor-Meta - Saldo Acumulado) / Meses restantes`, arredondado de forma determinística para cima ou padrão exato em centavos sem ponto flutuante);
  - Saldo acumulado atual (derivado exclusivamente da soma algébrica das movimentações registradas na reserva, vedada a edição direta manual sem registro de movimentação auditável);
  - Situação (`Ativa`, `Concluída`, `Cancelada`) e histórico completo de movimentações.
- **RF-036.2 (Alteração de Metadados e Vínculo de Conta):**
  - Deve ser possível editar nome, descrição, valor-meta, data desejada, aporte planejado e conta vinculada (respeitando compatibilidade de moeda e contexto).
  - Ao vincular uma reserva que já possui saldo acumulado a uma conta financeira (ou trocar sua conta vinculada), o sistema deve reavaliar imediatamente o detector de `Reserva Descoberta` (`RF-040`) e registrar a mudança de alocação na trilha de auditoria.
- **RF-036.3 (Conclusão e Cancelamento Seguros):**
  - **Concluir Reserva (`Ativa` ➔ `Concluída`):** Encerra o recebimento de novos aportes. Caso ainda haja saldo acumulado não utilizado na reserva no momento da conclusão, o sistema deve alertar o usuário e exigir escolha explícita entre: (a) devolver o saldo remanescente ao Saldo Livre na mesma operação atômica ou (b) zerar via utilização em despesa pendente antes de concluir, evitando que recursos fiquem indefinidamente presos em uma reserva encerrada.
  - **Cancelar Reserva (`Ativa` ➔ `Cancelada`):** Somente pode ser efetivada mantendo saldo acumulado final igual a zero (caso possua saldo positivo, exige devolução explícita ao Saldo Livre na própria operação atômica de cancelamento). Reservas canceladas preservam seu histórico para consulta e auditoria, não somam no `Saldo Reservado` e não permitem novas movimentações.

---

### 2.2. Movimentações de Reservas e Neutralidade Contábil (`RF-037` e `RF-038`)

#### **RF-037 — Aportes em Reserva (Virtuais e com Transferência Bancária) sem Despesa Indevida**
O sistema deve permitir registrar aportes positivos em reservas ativas por duas modalidades explícitas, garantindo que **nenhum aporte seja contabilizado como despesa no DRE**.
- **RF-037.1 (Modalidade 1 — Aporte Virtual / Destinação Interna de Liquidez):**
  - Aloca um montante já existente na liquidez do contexto (ou na própria conta vinculada) para o saldo acumulado da reserva, na data informada e com observação opcional;
  - **Efeito financeiro obrigatório:**
    - Aumenta o saldo da reserva e o `Saldo Reservado` pelo valor aportado;
    - Reduz o `Saldo Livre` pelo mesmo valor;
    - Mantém o `Saldo Bancário Real` inalterado e **não gera lançamento bancário** no extrato da conta;
    - **Não gera despesa** no DRE/resultado do período.
- **RF-037.2 (Modalidade 2 — Aporte com Transferência Bancária Simultânea):**
  - Quando o usuário desejar aportar em uma reserva vinculada a uma conta destino (ex.: `Poupança`) movimentando dinheiro físico de outra conta origem do mesmo contexto (ex.: `Conta Corrente`), o sistema deve oferecer um fluxo único atômico que execute simultaneamente:
    1. Uma transferência bancária neutra (`RF-017`) da conta origem para a conta vinculada da reserva; e
    2. O registro do aporte na reserva pelo valor creditado na conta vinculada (com suporte a conversão cambial caso sejam moedas distintas, preservando rastreabilidade e neutralidade).
  - Se a reserva for global (sem conta vinculada) e o usuário desejar apenas transferir entre contas sem alocar ainda ou transferir e aportar simultaneamente na liquidez do contexto, o fluxo deve deixar inequívoco qual conta recebeu a transferência.
- **RF-037.3 (Aporte Acima do Saldo Livre — Comportamento Não-Bloqueante):**
  - Caso um aporte virtual eleve o `Saldo Reservado` acima do saldo da conta vinculada ou da liquidez disponível do contexto, o sistema **não deve impedir** a operação se o usuário confirmar, mas deve retornar e destacar imediatamente o alerta de **Reserva Descoberta** com o déficit exato (`RF-040`).

#### **RF-038 — Resgates, Utilizações em Despesa Real (Zero Dupla Contagem) e Estornos Auditáveis**
O sistema deve permitir resgatar total ou parcialmente o saldo acumulado de uma reserva `Ativa`, garantindo que o saldo da reserva nunca se torne negativo e eliminando qualquer risco de dupla contagem.
- **RF-038.1 (Validação de Saldo da Reserva):** O valor de qualquer resgate não pode exceder o saldo acumulado disponível na respectiva reserva.
- **RF-038.2 (Finalidade 1 — Devolução ao Saldo Livre):**
  - Reduz o saldo acumulado da reserva e o `Saldo Reservado`, devolvendo o respectivo montante ao `Saldo Livre`;
  - **Proibição estrita:** Não contabiliza receita no DRE nem gera movimentação bancária fictícia (caso o usuário também deseje resgatar fisicamente o dinheiro de uma conta investimento vinculada para a conta corrente, pode opcionalmente acionar na mesma operação atômica uma transferência bancária neutra entre essas contas).
- **RF-038.3 (Finalidade 2 — Utilização Direta para Quitação de Despesa Real):**
  - Permite vincular o resgate da reserva diretamente à liquidação (total ou parcial) de uma despesa real do contexto, oferecendo duas formas integradas:
    1. **Vincular e liquidar uma despesa já existente** (`Pendente`, `Parcialmente realizada`, `Atrasada` ou `Prevista`); ou
    2. **Criar e liquidar imediatamente uma nova despesa** no mesmo fluxo atômico, informando categoria, conta de pagamento e descrição.
  - **Regra inegociável anti-dupla contagem:**
    - A despesa vinculada é liquidada normalmente na conta bancária escolhida (reduzindo o `Saldo Bancário Real` e sensibilizando o DRE do período **uma única vez**);
    - A reserva é baixada simultaneamente pelo valor utilizado (`Saldo Reservado` diminui no mesmo montante), preservando o vínculo rastreável entre a movimentação da reserva e a despesa liquidada;
    - A utilização da reserva **nunca** gera uma segunda despesa no DRE nem reduz novamente o Saldo Livre de recursos que já estavam reservados.
- **RF-038.4 (Imutabilidade e Estorno Auditável de Movimentações de Reserva):**
  - Movimentações registradas em reservas (aportes, devoluções ao saldo livre ou utilizações) não podem ser excluídas fisicamente de forma silenciosa;
  - Correções devem ser feitas mediante **estorno auditável** (lançamento compensatório inverso vinculado ao registro original, com motivo obrigatório registrado na trilha de auditoria), validando que o estorno de um aporte não deixe o saldo da reserva negativo e tratando de forma coerente eventual vínculo com despesa liquidada (alertando se a despesa associada também precisa ser estornada separadamente).

---

### 2.3. Cálculo Determinístico dos 4 Saldos e Alertas em Dois Níveis (`RF-039` e `RF-040`)

#### **RF-039 — Cálculo Determinístico e Exibição Clara dos Quatro Saldos**
O sistema deve calcular em tempo real (sempre em subunidades inteiras mínimas ISO-4217 / `BigInt`, sem ponto flutuante) e exibir distintamente por contexto financeiro, por conta financeira (quando aplicável) e na consolidação da organização:
1. **Saldo Bancário Real (Dinheiro Existente):**
   - Somatório dos saldos atuais derivados de todas as contas financeiras `Ativas` do contexto (destacando separadamente, quando houver contas de baixa liquidez, o subtotal de **Liquidez Imediata** vs. contas de menor liquidez).
2. **Saldo Reservado:**
   - Somatório dos saldos acumulados atuais de todas as reservas `Ativas` do contexto (e, por conta financeira, o total das reservas vinculadas especificamente àquela conta).
3. **Saldo Comprometido (`PD-01` aprovada pelo PO):**
   - Somatório das obrigações financeiras a pagar já vencidas/atrasadas (`vencimento < data civil atual`) **mais** obrigações `Pendente` ou `Parcialmente realizada` cujo vencimento esteja dentro do horizonte operacional configurado na organização (`Fim do mês corrente` ou `Próximos 30 dias`), considerando o saldo restante a liquidar de cada despesa (`max(0, Valor Planejado - Valor Já Liquidado)`);
   - Inclui também o saldo em aberto de faturas de cartão de crédito do ciclo vigente quando o módulo de Crédito (Etapa 5) estiver ativo;
   - Itens no estado `Previsto` (futuros fora da janela operacional) e aportes programados não efetivados *(`ver PD-02`)* não distorcem o Saldo Comprometido imediato.
4. **Saldo Livre (`PD-01` aprovada pelo PO):**
   - Calculado estritamente pela fórmula:
     $$\text{Saldo Livre} = \text{Saldo Bancário Real} - \text{Saldo Reservado} - \text{Saldo Comprometido}$$
   - Caso o resultado seja negativo (déficit de liquidez para cobrir reservas e compromissos imediatos), o sistema deve exibir o valor negativo destacado com sinalização clara em linguagem humana para tomada de decisão.
- **RF-039.1 (Consolidação Multimoeda dos 4 Saldos):**
  - Quando um contexto ou organização possuir contas, reservas ou obrigações em moedas diferentes, cada item preserva seu cálculo exato em sua moeda nativa e é convertido para a moeda de visualização selecionada usando a cotação vigente na data de referência (`RF-061`/`RF-064`), exibindo transparência das moedas componentes sem erro de arredondamento.

#### **RF-040 — Monitoramento e Alerta Não-Bloqueante de "Reserva Descoberta" em Dois Níveis (`PD-02` aprovada)**
O sistema deve monitorar continuamente a cobertura real das reservas ativas e emitir alertas imediatos em **dois níveis independentes**, **jamais bloqueando** o registro de despesas reais, transferências ou conciliações ocorridas no banco.
- **RF-040.1 (Nível 1 — Cobertura por Conta Vinculada):**
  - Para cada conta financeira ativa que possua uma ou mais reservas vinculadas diretamente a ela, o sistema verifica se:
    `Saldo Bancário Real da Conta < Somatório das Reservas Ativas Vinculadas a essa Conta`.
  - Sempre que houver déficit, emite alerta de **Reserva Descoberta na Conta** informando: nome da conta, total reservado vinculado a ela, saldo bancário atual da conta e **valor exato do déficit de cobertura**.
- **RF-040.2 (Nível 2 — Cobertura pela Liquidez Consolidada do Contexto):**
  - No âmbito do contexto financeiro, verifica se a liquidez disponível é inferior ao total reservado que dela depende *(ver `PD-01` sobre tratamento de contas marcadas como baixa liquidez)*;
  - Sempre que houver déficit, emite alerta consolidado de **Reserva Descoberta no Contexto** informando a liquidez disponível, o total reservado dependente dessa liquidez e o **valor exato do déficit de cobertura**.
- **RF-040.3 (Gatilhos Imediatos e Natureza Não-Bloqueante):**
  - O detector deve ser reavaliado automaticamente em todas as mutações que alterem saldos bancários ou saldos de reservas (liquidação de despesas, estornos, transferências de saída, conciliação bancária negativa, alteração da configuração de liquidez da conta, criação/alteração de vínculo da reserva, aportes e resgates);
  - Quando uma ação financeira reduzir a cobertura abaixo do reservado, o sistema deve **concluir a operação financeira normalmente** e devolver na resposta/interface um aviso destacado imediato informando o novo déficit de cobertura (em linguagem humana e acionável, sem bloquear a realidade do extrato).

---

### 2.4. Integração com Planejamento Recorrente e Ciclos Anuais (`RF-041` e `RF-042`)

#### **RF-041 — Programação de Aportes Recorrentes e Acompanhamento Planejado vs. Realizado**
- **RF-041.1 (Aporte Mensal Planejado e Cronograma):** O usuário deve poder definir um plano de aportes periódicos para uma reserva `Ativa` (valor planejado por período, frequência e período de vigência), acompanhando mês a mês e no ciclo anual o comparativo **Aporte Planejado vs. Aporte Realizado** (preservando ambos independentemente, assim como nas despesas/receitas).
- **RF-041.2 (Confirmação Ágil de Aporte Programado):** A partir do planejamento do mês ou da própria reserva, o usuário deve poder confirmar/efetivar o aporte planejado em poucos cliques (escolhendo entre aporte virtual ou transferência entre contas), sem gerar despesa no DRE.
- **RF-041.3 (Reflexo nas Projeções Anuais):** Aportes planejados para reservas ativas alimentam a linha de destinações/reservas nas projeções financeiras mensais e anuais (`RF-034`, `PD-04`), reduzindo o **Saldo Livre Projetado** futuro sem distorcer o resultado operacional projetado (DRE).

#### **RF-042 — Travessia Contínua de Reservas entre Ciclos Anuais**
- **RF-042.1 (Preservação Integral na Virada do Ano):** Ao encerrar um ciclo anual e iniciar o ciclo seguinte, todas as reservas com situação `Ativa` atravessam automaticamente para o novo ciclo preservando:
  - Seu saldo acumulado exato;
  - Todo o histórico anterior de aportes e utilizações;
  - Sua conta vinculada (se houver) e sua finalidade/destinação original.
- **RF-042.2 (Reavaliação e Recálculo no Novo Ciclo):** Na tela de revisão do próximo ciclo anual (Etapa 3), reservas `Ativas` transportadas podem ter sua meta, data desejada e aporte mensal planejado reavaliados pelo usuário, recalculando automaticamente o valor mensal necessário até o alvo.
- **RF-042.3 (Não Recriação de Reservas Concluídas ou Canceladas):** Reservas com situação `Concluída` ou `Cancelada` permanecem preservadas apenas no histórico e **nunca** devem ser recriadas ou reativadas automaticamente na abertura de um novo ciclo anual.

---

### 2.5. Requisitos Transversais: Permissões, Auditoria e Comunicação Humana (`RF-069` e `RF-070`)

- **RF-069 (Permissões Granulares e Auditoria Imutável de Reservas):**
  - Respeitar integralmente as permissões por contexto financeiro já definidas na organização:
    - `Visualizador` e `Operador`: acesso somente leitura (`reserve:read`) às reservas, saldos derivados e alertas do contexto autorizado (Operador pode visualizar saldos e alertas ao efetuar pagamentos, não podendo criar/alterar reservas nem realizar aportes/resgates sem permissão explícita `reserve:manage`);
    - `Gestor Financeiro` e `Proprietário`: acesso completo (`reserve:read` e `reserve:manage`) nos contextos autorizados;
  - Registrar na trilha de auditoria append-only toda criação, edição de meta/vínculo, mudança de status (`Concluída`/`Cancelada`), aporte, resgate, utilização em despesa (incluindo referência à despesa vinculada) e estorno de reserva, com autor, contexto, data/hora e resumo antes/depois.
- **RF-070 (Comunicação 100% Humana na Interface — Continuidade de `RF-068`):**
  - Todos os títulos, tipos de movimentação (ex.: `"Aporte na reserva"`, `"Aporte com transferência"`, `"Devolução ao saldo livre"`, `"Utilização em despesa"`, `"Estorno de movimentação"`), fórmulas explicativas dos 4 saldos, alertas de `"Reserva Descoberta"` e mensagens de erro ou validação devem ser apresentados exclusivamente em português natural e claro, **proibindo** a exibição de enums crus (ex.: `RETURN_TO_FREE`, `EXPENSE_UTILIZATION`, `UNCOVERED_RESERVE_ACCOUNT`), identificadores técnicos internos ou códigos de erro brutos ao usuário final.

---

## 3. Requisitos Não Funcionais (RNF)

### 3.1. Segurança, Isolamento Multi-Tenant e Auditoria
- **RNF-026 (Isolamento Multi-Tenant Estrito em Reservas):** Reservas, movimentações de reservas e cálculos dos 4 saldos devem impor isolamento absoluto por organização e contexto financeiro tanto na camada de negócio quanto no banco de dados (RLS fail-closed); tentativas de acesso ou manipulação cruzada de reservas ou vinculação de contas/despesas de outro contexto ou organização (IDOR) devem ser rejeitadas e registradas em auditoria de segurança.
- **RNF-027 (Auditoria Append-Only de Destinações e Resgates):** Movimentações de reservas não podem ser removidas silenciosamente nem adulteradas; todo histórico de aportes, resgates e estornos permanece auditável e rastreável por tempo indeterminado.

### 3.2. Integridade Financeira, Precisão Monetária e Atomicidade
- **RNF-028 (Precisão Monetária Absoluta em Subunidades Mínimas):** Todos os saldos de reservas, aportes, resgates, metas, cálculos de aporte necessário, déficits de cobertura e os 4 saldos devem operar exclusivamente com representação inteira exata em subunidades mínimas da moeda (`BigInt` / centavos conforme `ISO-4217`), sendo estritamente proibido o uso de ponto flutuante binário.
- **RNF-029 (Atomicidade Transacional em Operações Compostas):** Operações compostas — aporte com transferência bancária simultânea, resgate vinculado à quitação de despesa real, conclusão/cancelamento de reserva com devolução simultânea de saldo e estorno — devem ser executadas em transação única atômica (tudo ou nada), impedindo divergência entre saldo bancário, despesa liquidada e saldo da reserva.
- **RNF-030 (Derivação Única de Saldos e Datas Civis Seguras):** O saldo acumulado de cada reserva deve ser sempre consistente e derivado do histórico de suas movimentações, e todas as datas civis (data do aporte/resgate, prazo desejado) devem ser tratadas sem deslocamento por fuso horário (`AAAA-MM-DD`).

### 3.3. Desempenho, Usabilidade e Acessibilidade
- **RNF-031 (Agilidade no Cálculo dos 4 Saldos e Alertas):** A avaliação em tempo real dos 4 saldos do contexto e dos dois níveis do detector de `Reserva Descoberta` após lançamentos cotidianos deve manter a resposta da operação ágil (meta p95 < 300 ms para consulta/mutação cotidiana).
- **RNF-032 (Design Editorial, Clareza dos 4 Saldos e Fluxos Rápidos):** Seguindo a direção visual *Precision Ledger Editorial*, os 4 saldos e alertas de `Reserva Descoberta` devem ser apresentados com hierarquia tipográfica clara, alinhamento numérico tabular rigoroso, codificação cromática neutra para destinações/aportes (sem confundir com verde de receita ou vermelho de despesa no DRE), formulários ágeis de aporte/resgate, estados vazios orientativos, responsividade completa em desktop/mobile e acessibilidade (contraste WCAG e navegação por teclado).

---

## 4. Matriz de Rastreabilidade das Regras Inegociáveis na Etapa 4

| # | Regra Inegociável (`PROMPT.md` / `Especificação` / Decisões PO) | Requisitos Relacionados | Critérios Gherkin |
| :---: | :--- | :--- | :--- |
| 1 | Aporte em reserva não é despesa (virtual ou com transferência neutra) | `RF-037`, `RNF-029` | Cenário 01, Cenário 02 |
| 2 | Resgate para saldo livre não é receita | `RF-038` (`RF-038.2`) | Cenário 03 |
| 3 | Utilização em despesa real contabiliza a despesa uma única vez (zero dupla contagem e sem penalizar duas vezes o Saldo Livre) | `RF-038` (`RF-038.3`), `RNF-029` | Cenário 04 |
| 4 | Cálculo determinístico dos 4 saldos (`Bancário`, `Reservado`, `Comprometido`, `Livre`) com `PD-01` | `RF-039`, `RNF-028` | Cenário 05 |
| 5 | Detector não-bloqueante de Reserva Descoberta em 2 níveis (conta vinculada + contexto) com `PD-02` | `RF-040`, `RNF-031` | Cenário 06, Cenário 07 |
| 6 | Travessia contínua entre ciclos anuais preservando acumulado e não recriando reservas concluídas | `RF-041`, `RF-042` | Cenário 08 |
| 7 | Proteção contra saldo negativo de reserva, cancelamento seguro e estorno auditável | `RF-036.3`, `RF-038.4`, `RNF-027` | Cenário 09 |
| 8 | Isolamento multi-tenant, permissões granulares e comunicação 100% humana | `RF-069`, `RF-070`, `RNF-026` | Cenário 10 |

---

## 5. Premissas, Restrições, Dependências e Fora de Escopo

### 5.1. Premissas
- As movimentações bancárias reais, transferências intra/intercontexto e obrigações do núcleo financeiro (Etapa 2) e o módulo de ciclos anuais/recorrências (Etapa 3) já estão operacionais e integrados.
- O parâmetro de horizonte de comprometimento de curto prazo da organização (`Fim do mês corrente` ou `Próximos 30 dias`, configurado na organização conforme `PD-01`) é utilizado consistentemente tanto na promoção operacional da Etapa 3 quanto no cálculo do `Saldo Comprometido` desta Etapa 4.
- Usuários utilizam o flag de liquidez das contas (`Conta líquida` vs. `Baixa liquidez`) para sinalizar contas com resgate imediato versus aplicações com carência/imobilização.

### 5.2. Restrições de Negócio
- **Soberania sobre Movimentações Reais:** O sistema **nunca** pode bloquear o registro de uma despesa, transferência ou conciliação bancária por falta de cobertura de reservas; a proteção dá-se por meio de **alertas imediatos e destacados de Reserva Descoberta** com o déficit exato.
- **Proibição de Edição Direta de Saldo Acumulado:** O saldo acumulado de uma reserva só pode variar por meio de movimentações rastreáveis (`Aporte`, `Devolução ao saldo livre`, `Utilização em despesa`, `Estorno`).
- **Compatibilidade de Contexto:** Uma reserva nunca pode ser vinculada diretamente a uma conta financeira ou utilizada para quitar uma despesa pertencente a outro contexto financeiro (movimentações entre contextos continuam exigindo transferência intercontexto explícita com justificativa obrigatória conforme `RF-018`).

### 5.3. Dependências com Outras Etapas
- **Etapas 1 e 2 (Concluídas — Dependências atendidas):** Contas financeiras (com flag de liquidez), transferências neutras, despesas/obrigações (`Previsto`/`Pendente`/`Parcialmente realizado`/`Realizado`), multimoeda e trilha de auditoria.
- **Etapa 3 (Concluída — Dependência atendida):** Ciclos anuais e estrutura de projeções financeiras com suporte à linha informativa de reservas planejadas (`PD-04`).
- **Etapa 5 (Futura — Cartões de Crédito):** Quando o módulo de cartões e faturas for entregue, o saldo em aberto das faturas do ciclo atual passará a compor automaticamente a parcela de `Saldo Comprometido` na fórmula do `Saldo Livre`.

### 5.4. Explicitamente Fora de Escopo na Etapa 4
- Gestão de cartões de crédito, faturas, compras parceladas no cartão e rolagem de saldo devedor (Etapa 5).
- Cálculo automático de rentabilidade/juros compostos de aplicações financeiras (CDB/CDI/Tesouro Direto) dentro da reserva — rendimentos reais na conta bancária continuam sendo registrados como receitas financeiras ou ajustes na respectiva conta bancária.
- Dashboard gerencial completo com todos os gráficos analíticos, DRE gerencial consolidado multiano e exportação CSV/PDF da plataforma (Etapa 6).
- Integração automática de investimentos via Open Finance / B3.

---

## 6. Critérios de Aceitação (Gherkin)

### Cenário 01 — Criação de Reservas e Aporte Virtual sem Geração de Despesa
```gherkin
Cenário: Aporte virtual em reservas deduz o Saldo Livre sem gerar despesa no DRE nem alterar o Saldo Bancário
Dado que o contexto "Finanças Pessoais" possui uma "Conta Corrente" líquida com saldo bancário real de R$ 5.000,00 e nenhuma despesa comprometida
Quando o Gestor Financeiro cria a reserva global "Viagem" com valor-meta de R$ 3.000,00 e realiza um aporte virtual de R$ 1.000,00
E cria a reserva global "Reserva de Emergência" com valor-meta de R$ 10.000,00 e realiza um aporte virtual de R$ 1.500,00
Então o Saldo Bancário Real do contexto deve permanecer exatamente em R$ 5.000,00
E o Saldo Reservado deve passar para R$ 2.500,00 (R$ 1.000,00 em "Viagem" e R$ 1.500,00 em "Reserva de Emergência")
E o Saldo Comprometido deve permanecer em R$ 0,00
E o Saldo Livre exibido deve passar exatamente para R$ 2.500,00
E nenhuma saída bancária ou despesa no resultado (DRE) deve ser criada pelos aportes
```

### Cenário 02 — Aporte com Transferência Bancária Simultânea para Conta Vinculada
```gherkin
Cenário: Aporte com transferência simultânea movimenta recursos entre contas e aloca na reserva mantendo neutralidade no DRE
Dado que o contexto "Finanças Pessoais" possui a "Conta Corrente" com R$ 4.000,00 e a "Poupança" com R$ 0,00
E existe a reserva "IPTU 2027" vinculada especificamente à conta "Poupança" com saldo acumulado de R$ 0,00
Quando o usuário registra um aporte de R$ 1.200,00 na reserva "IPTU 2027" utilizando a modalidade de transferência a partir da "Conta Corrente"
Então em uma operação atômica o sistema deve debitar R$ 1.200,00 da "Conta Corrente" (saldo final R$ 2.800,00) e creditar R$ 1.200,00 na "Poupança" (saldo final R$ 1.200,00) via transferência neutra
E o saldo acumulado da reserva "IPTU 2027" deve passar para R$ 1.200,00
E o Saldo Bancário Consolidado do contexto deve permanecer em R$ 4.000,00 e o Saldo Livre em R$ 2.800,00
E nenhum alerta de Reserva Descoberta deve ser emitido
E nenhuma despesa deve ser contabilizada no DRE pela operação
```

### Cenário 03 — Resgate com Devolução ao Saldo Livre sem Gerar Receita
```gherkin
Cenário: Devolução de saldo de reserva ao Saldo Livre reduz o reservado sem registrar receita no DRE
Dado que o contexto "Finanças Pessoais" possui R$ 5.000,00 de Saldo Bancário Real e R$ 2.000,00 acumulados na reserva global "Troca de Notebook" (Saldo Livre R$ 3.000,00)
Quando o usuário registra um resgate parcial de R$ 500,00 da reserva "Troca de Notebook" com finalidade "Devolução ao saldo livre"
Então o saldo acumulado da reserva "Troca de Notebook" deve passar para R$ 1.500,00
E o Saldo Reservado do contexto deve cair para R$ 1.500,00
E o Saldo Livre do contexto deve aumentar para R$ 3.500,00
E o Saldo Bancário Real deve permanecer em R$ 5.000,00
E nenhuma receita fictícia deve ser contabilizada no DRE
```

### Cenário 04 — Utilização Direta de Reserva para Quitação de Despesa Real (Zero Dupla Contagem)
```gherkin
Cenário: Quitação de despesa utilizando reserva contabiliza a despesa uma única vez e preserva o Saldo Livre remanescente
Dado que o contexto "Finanças Pessoais" possui a "Conta Corrente" com saldo bancário real de R$ 5.000,00
E existe a reserva "IPTU" com saldo acumulado de R$ 1.200,00 (Saldo Livre atual de R$ 3.800,00 sem outras contas pendentes)
E existe uma despesa prevista/pendente de "IPTU Parcela Única" no valor de R$ 1.200,00 na categoria "Impostos" (se ainda não somada ou após quitação)
Quando o usuário registra a quitação integral dessa despesa de R$ 1.200,00 selecionando a utilização da reserva "IPTU" pela "Conta Corrente"
Então o saldo bancário da "Conta Corrente" deve diminuir para R$ 3.800,00
E o saldo acumulado da reserva "IPTU" deve ser baixado para R$ 0,00
E a despesa "IPTU Parcela Única" deve passar para a situação "Realizado" em R$ 1.200,00
E o DRE do período deve contabilizar exatamente uma única despesa de R$ 1.200,00 em "Impostos" (proibida dupla contagem)
E o Saldo Livre final do contexto deve permanecer exatamente em R$ 3.800,00 (Saldo Bancário R$ 3.800,00 - Reservado R$ 0,00 - Comprometido R$ 0,00)
```

### Cenário 05 — Cálculo Determinístico dos Quatro Saldos com Saldo Comprometido (`PD-01`)
```gherkin
Cenário: Contexto calcula distintamente Saldo Bancário, Reservado, Comprometido no horizonte e Saldo Livre
Dado que a organização utiliza o horizonte de comprometimento "Fim do mês corrente" e hoje é dia "2026-11-15"
E o contexto "Empresa" possui contas ativas somando R$ 10.000,00 de Saldo Bancário Real
E possui R$ 3.000,00 acumulados em reservas ativas
E possui as seguintes despesas registradas no contexto:
  | Descrição | Situação | Valor Planejado | Já Liquidado | Vencimento |
  | Fornecedor A | Atrasada (Pendente) | R$ 1.000,00 | R$ 0,00 | 2026-11-05 |
  | Aluguel | Parcialmente realizada | R$ 2.000,00 | R$ 500,00 | 2026-11-25 |
  | Energia Próximo Mês | Pendente | R$ 400,00 | R$ 0,00 | 2026-12-10 |
  | Seguro Previsto | Previsto | R$ 600,00 | R$ 0,00 | 2026-11-28 |
Quando o usuário consulta o resumo dos saldos do contexto "Empresa" em "2026-11-15"
Então o Saldo Bancário Real exibido deve ser R$ 10.000,00
E o Saldo Reservado exibido deve ser R$ 3.000,00
E o Saldo Comprometido exibido deve ser R$ 2.500,00 (R$ 1.000,00 atrasado + R$ 1.500,00 restante do Aluguel dentro de novembro, excluindo a despesa de dezembro e o item apenas Previsto)
E o Saldo Livre calculado deve ser exatamente R$ 4.500,00 (R$ 10.000,00 - R$ 3.000,00 - R$ 2.500,00)
```

### Cenário 06 — Detector Não-Bloqueante de Reserva Descoberta — Nível 1 (Por Conta Vinculada)
```gherkin
Cenário: Despesa em conta vinculada dispara alerta de Reserva Descoberta no Nível 1 sem bloquear o pagamento
Dado que o contexto "Pessoal" possui a "Conta Corrente" (líquida) com R$ 3.000,00 e a "Poupança" (líquida) com R$ 2.000,00
E a reserva "Reserva de Emergência" de R$ 2.000,00 está vinculada especificamente à "Poupança"
Quando o usuário registra e liquida uma despesa real de R$ 450,00 debitada diretamente da "Poupança"
Então o sistema não deve bloquear o lançamento real, atualizando o saldo da "Poupança" para R$ 1.550,00
E mesmo o saldo total do contexto (R$ 4.550,00) sendo maior que o total reservado (R$ 2.000,00), o sistema deve emitir imediatamente um alerta de "Reserva Descoberta" na conta "Poupança" (Nível 1)
E o alerta deve informar o déficit de cobertura exato de R$ 450,00 entre os R$ 2.000,00 reservados na "Poupança" e os R$ 1.550,00 disponíveis nela
```

### Cenário 07 — Detector Não-Bloqueante de Reserva Descoberta — Nível 2 (Liquidez do Contexto)
```gherkin
Cenário: Despesa emergencial reduz liquidez abaixo do reservado total e emite alerta consolidado no contexto
Dado que o contexto "Pessoal" possui uma única "Conta Corrente" líquida com saldo real de R$ 2.500,00
E possui R$ 2.500,00 acumulados em reservas globais ativas (Saldo Livre R$ 0,00)
Quando o usuário registra e liquida uma despesa emergencial de R$ 600,00 na "Conta Corrente"
Então a despesa deve ser registrada e liquidada normalmente, reduzindo o Saldo Bancário Real para R$ 1.900,00
E o sistema deve emitir imediatamente o alerta destacado de "Reserva Descoberta no Contexto" (Nível 2)
E o alerta deve informar o déficit exato de R$ 600,00 entre o total reservado (R$ 2.500,00) e a liquidez bancária real (R$ 1.900,00)
E o Saldo Livre exibido deve passar para -R$ 600,00
```

### Cenário 08 — Travessia de Reservas entre Ciclos Anuais e Não Recriação de Concluídas
```gherkin
Cenário: Virada do ciclo anual preserva saldo acumulado das reservas ativas e ignora reservas concluídas
Dado que no ciclo 2026 o contexto "Pessoal" possui:
  | Reserva | Situação | Meta | Data Alvo | Acumulado em 2026 |
  | Viagem Europa | Ativa | R$ 6.000,00 | 2027-12-31 | R$ 2.400,00 |
  | IPVA 2026 | Concluída | R$ 1.800,00 | 2026-02-28 | R$ 0,00 |
Quando o Gestor Financeiro encerra o ciclo 2026 e inicia o ciclo 2027
Então a reserva "Viagem Europa" deve permanecer "Ativa" em 2027 com saldo acumulado preservado de R$ 2.400,00 e todo seu histórico de aportes de 2026 intacto
E o sistema deve recalcular a necessidade mensal sugerida para atingir os R$ 3.600,00 faltantes em 12 meses de 2027 (R$ 300,00/mês)
E a reserva "IPVA 2026" marcada como "Concluída" não deve ser recriada nem incluída como programação ativa no ciclo 2027
```

### Cenário 09 — Proteção de Limite de Resgate, Cancelamento Seguro e Estorno Auditável
```gherkin
Cenário: Sistema impede resgate maior que o acumulado, exige zerar saldo ao cancelar e permite estorno auditável
Dado que a reserva ativa "Manutenção Carro" possui saldo acumulado exato de R$ 800,00
Quando o usuário tenta registrar um resgate de R$ 950,00 nessa reserva
Então o sistema deve rejeitar a operação com mensagem humana informando que o valor excede o saldo disponível de R$ 800,00 na reserva
Quando o usuário solicita cancelar a reserva "Manutenção Carro" optando por devolver o saldo remanescente ao Saldo Livre
Então em operação atômica o sistema deve registrar devolução ao saldo livre de R$ 800,00 (zerando a reserva) e alterar sua situação para "Cancelada"
E o histórico anterior e o registro do cancelamento devem permanecer disponíveis na trilha de auditoria
```

### Cenário 10 — Isolamento Multi-Tenant, Controle de Permissões e Linguagem Humana
```gherkin
Cenário: Bloqueio de acesso cruzado entre organizações, restrição ao Operador e mensagens 100% humanas
Dado que existem duas organizações isoladas "Organização Alfa" e "Organização Beta"
E "Pedro" possui perfil "Operador" no contexto "Empresa Alfa" da "Organização Alfa" (com permissão apenas de leitura em reservas)
Quando "Pedro" tenta consultar ou aportar em uma reserva pertencente à "Organização Beta" informando seu identificador
Então o sistema deve bloquear a tentativa sem vazar dados da "Organização Beta" e registrar o evento na auditoria de segurança
Quando "Pedro" tenta criar uma nova reserva ou registrar um aporte no contexto "Empresa Alfa"
Então o sistema deve negar a operação por ausência de permissão de gestão de reservas, exibindo mensagem clara em linguagem humana sem expor códigos técnicos ou enums crus
```

---

## 7. Decisões Pendentes para o Product Owner (`pending_decisions`)

Embora `PD-01` (Saldo Comprometido/Livre) e `PD-02` (Reserva Descoberta em 2 níveis) da especificação inicial já estejam aprovadas pelo PO, o detalhamento desta Etapa 4 revelou 5 definições específicas de comportamento financeiro que impactam cálculos de cobertura, projeções e usabilidade. Solicitamos validação do PO antes do desenho de arquitetura técnica (`solution-architect`):

1. **PD-01 (Etapa 4) — Base do Nível 2 de `Reserva Descoberta` Quando Há Reservas Vinculadas a Contas de Baixa Liquidez (`RF-040`):**
   - *Contexto:* Uma conta de investimento (ex.: CDB com liquidez ou aplicação específica) pode ser marcada pelo usuário como "baixa liquidez" e receber uma reserva vinculada diretamente a ela (ex.: "Reserva de Aposentadoria" alocada exatamente naquele CDB de R$ 10.000,00).
   - *Risco:* Se o Nível 2 comparar `apenas contas líquidas` contra `TODAS as reservas (inclusive a vinculada ao CDB)`, disparará um falso alerta de Reserva Descoberta mesmo com os R$ 10.000,00 existindo exatamente na conta onde o usuário vinculou a reserva.
   - *Opções:*
     - **(A — Recomendada):** No Nível 1 (por conta vinculada), validar o saldo real da conta vinculada frente às reservas vinculadas a ela (seja ela líquida ou de baixa liquidez). No Nível 2 (liquidez do contexto), comparar o somatório das **contas líquidas** frente às **reservas globais (sem conta) + reservas vinculadas a contas líquidas**, evitando falso alerta quando uma reserva estiver explicitamente alocada e lastreada em conta de investimento dedicada.
     - **(B):** Comparar estritamente `Soma das Contas Líquidas` contra `Soma de TODAS as Reservas Ativas do Contexto`, gerando alerta de contexto sempre que houver reserva vinculada a conta de baixa liquidez sem contrapartida em conta corrente/líquida.

2. **PD-02 (Etapa 4) — Aportes Programados / Recorrentes de Reserva no `Saldo Comprometido` (`RF-039` e `RF-041`):**
   - *Contexto:* O usuário pode programar aportes mensais recorrentes em suas reservas (ex.: guardar R$ 300,00 todo dia 05 para Viagem).
   - *Opções:*
     - **(A — Recomendada):** Aportes programados para reservas são metas/intenções internas de alocação e **não entram no `Saldo Comprometido`** (o qual permanece reservado para obrigações reais com terceiros — contas a pagar e faturas), evitando confundir falta de pagamento de conta com meta de poupança ainda não executada; o valor passa a integrar o `Saldo Reservado` assim que o usuário confirmar o aporte (em 1 clique).
     - **(B):** Incluir aportes programados pendentes do mês vigente também no `Saldo Comprometido` até serem efetivados ou pulados no mês.

3. **PD-03 (Etapa 4) — Regra de Moeda entre Reserva e Conta Vinculada (`RF-036` e `RF-038`):**
   - *Contexto:* O produto opera nativamente com múltiplas moedas. Contas e contextos podem usar moedas distintas (ex.: Conta em USD e contexto em BRL).
   - *Opções:*
     - **(A — Recomendada):** Exigir que uma **reserva vinculada a uma conta** utilize obrigatoriamente a **mesma moeda da conta vinculada** (eliminando distorções por variação cambial diária no cálculo de cobertura Nível 1). Reservas globais (sem conta) podem usar qualquer moeda cadastrada (padrão: moeda do contexto) e são consolidadas pela cotação vigente na data de consulta; caso haja utilização em despesa de moeda distinta, aplica-se conversão transparente com taxa registrada na data da liquidação.
     - **(B):** Permitir que uma reserva vinculada tenha moeda diferente da conta vinculada, convertendo o saldo pela cotação diária a cada verificação de cobertura.

4. **PD-04 (Etapa 4) — Profundidade dos Aportes Programados / Recorrentes com o Módulo de Planejamento (`RF-041`):**
   - *Contexto:* Na Etapa 3 (`PD-04`), foi disponibilizada a linha orçamentária informativa `"Destinação / Reserva Planejada"` no orçamento anual.
   - *Opções:*
     - **(A — Recomendada):** Permitir configurar na reserva um **cronograma recorrente de aportes planejados** (valor, frequência, vigência e conta sugerida de origem), alimentando automaticamente a projeção mensal de reservas do ciclo anual (`RF-034`), exibindo comparativo `Planejado vs. Realizado` de aportes e gerando itens práticos de confirmação em 1 clique no mês corrente (sem gerar despesa no DRE).
     - **(B):** Manter apenas um valor referencial estático (`Aporte mensal planejado`) no cadastro da reserva, sem cronograma mensal nem painel de confirmação mensal de aporte programado.

5. **PD-05 (Etapa 4) — Tratamento do `Saldo Comprometido` Quando Já Existe Reserva Específica e a Conta Chega como `Pendente` (`RF-038` e `RF-039`):**
   - *Contexto:* Exemplo prático: o usuário acumulou R$ 1.200,00 na reserva `"IPTU"`, e o boleto do IPTU de R$ 1.200,00 já foi emitido para vencer dentro do mês atual (estado `Pendente`). Enquanto não for pago, os R$ 1.200,00 constam tanto no `Saldo Reservado` quanto no `Saldo Comprometido`, reduzindo temporariamente o `Saldo Livre` duas vezes até o momento da quitação via reserva.
   - *Opções:*
     - **(A — Recomendada):** Manter estritamente a fórmula determinística já aprovada (`Saldo Livre = Bancário - Reservado - Comprometido`) sem abatimentos implícitos para garantir transparência contábil conservadora, e exibir nas despesas pendentes compatíveis um **atalho visual destacado** (`"Pagar utilizando uma reserva"`) para que, ao liquidar a conta com a reserva, o valor seja abatido simultaneamente do Banco, do Reservado e do Comprometido, restaurando imediatamente o Saldo Livre real.
     - **(B):** Permitir pré-alocar/vincular antecipadamente uma reserva a uma despesa ainda `Pendente` para abater aquele valor do `Saldo Comprometido` antes mesmo da data do pagamento.

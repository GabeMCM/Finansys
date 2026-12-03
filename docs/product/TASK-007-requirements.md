# TASK-007 — Especificação de Requisitos de Produto (Despesas Variáveis Indexadas a Percentual sobre Receita)

- **ID da Demanda:** TASK-007
- **Natureza:** Evolução Funcional de Domínio Financeiro (Lançamentos, Recorrências, Planejamento e Projeções)
- **Produto:** SaaS de Gestão Financeira Multiempresa / Multicontexto
- **Status:** Aguardando Aprovação do Product Owner (PO)
- **Data:** 2026-12-03
- **Responsável:** Product Analyst
- **Documentos de Referência:**
  - Definição da Demanda: [TASK-007.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-007.md)
  - Diretrizes do Produto: [PROMPT.md](file:///home/capgestec/projetos/Controle_Financeiro/PROMPT.md) (§6.1, §6.6, §7 e Princípio Fundamental)
  - Especificação Funcional e Técnica: [Especificação-do-projeto.md](file:///home/capgestec/projetos/Controle_Financeiro/Especificação-do-projeto.md) (§5, §6, §7 e §11)
  - Requisitos Anteriores: [TASK-001-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-001-requirements.md), [TASK-002-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-002-requirements.md) e [TASK-005-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-005-requirements.md)

---

## 1. Mapeamento de Contexto

### 1.1. Problema de Negócio Central
Atualmente, toda despesa avulsa ou regra de recorrência cadastrada no sistema exige a digitação de um **valor monetário fixo** (ex.: R$ 1.500,00). Na prática financeira de pessoas físicas, famílias, profissionais autônomos e pequenas empresas, existem diversas obrigações cujo valor **não nasce fixo em reais**, mas sim como **um percentual (%) aplicado sobre uma receita específica ou sobre um conjunto de receitas**, tais como:
- **Pensão alimentícia** fixada judicialmente ou por acordo (ex.: `30%` do salário líquido, ou `25%` sobre os rendimentos recebidos no mês, incluindo 13º salário, férias ou comissões);
- **Comissões de vendas ou repasses a parceiros** (ex.: `10%` sobre o recebimento de determinado cliente ou projeto);
- **Royalties, taxas de franquia, repasses de clínica/escritório ou contribuições proporcionais** (ex.: `15%` sobre o faturamento da categoria de serviços no mês).

Sem suporte nativo a despesas indexadas por percentual sobre receita:
1. O usuário precisa calcular manualmente na calculadora todo mês sempre que há hora extra, reajuste salarial, bônus ou glosa de faturamento;
2. No planejamento anual e no Fluxo de Caixa Projetado, a despesa fica congelada em um valor antigo quando o usuário altera a projeção da receita ou simula um aumento no What-If;
3. Cria-se retrabalho constante e risco de erro aritmético ou esquecimento de atualizar a obrigação pendente antes do pagamento.

A **TASK-007** resolve essa dor permitindo registrar **despesas avulsas ou recorrentes definidas por um percentual sobre uma receita base**, mantendo o fluxo cotidiano **tão simples e rápido quanto um lançamento comum** e garantindo atualização coerente em todo o ecossistema (Obrigações, Recorrências, Ciclos Anuais, Fluxo de Caixa, Saldo Comprometido, DRE e Simulador What-If).

### 1.2. Usuários-Alvo e Personas

| Persona | Papel no Contexto | Cenários de Uso na TASK-007 |
| :--- | :--- | :--- |
| **Proprietário / Pessoa Física** | Titular de finanças pessoais, familiares ou empresa | Cadastra pensão alimentícia mensal (ex.: 30% do salário ou da categoria de rendimentos), acompanha o impacto automático em caso de aumento salarial ou 13º e confere a simulação What-If. |
| **Gestor Financeiro** | Administrador de contexto empresarial ou familiar | Configura repasses e comissões percentuais sobre receitas específicas ou categorias de vendas, revisa alertas caso uma receita mude após a despesa já ter sido paga e valida projeções anuais. |
| **Operador Financeiro** | Lançamento operacional cotidiano | Registra despesas rápidas mantendo fluxo padrão sem atrito ou seleciona modo percentual em 1 clique para lançar comissões vinculadas a recebimentos do mês. |
| **Visualizador / Auditor** | Conferência e leitura analítica | Visualiza com clareza a origem e a fórmula de cálculo de cada despesa percentual (ex.: `"30,00% de Salário CLT (R$ 5.000,00)"`), mantendo total rastreabilidade. |

### 1.3. Objetivos da Entrega
1. Permitir o formato **`Percentual (%) sobre Receita`** tanto em **despesas avulsas** quanto em **regras de recorrência de despesas**, sem adicionar burocracia ao lançamento tradicional em valor fixo.
2. Suportar três formas claras e intuitivas de vínculo com a receita base dentro do mesmo contexto financeiro: **lançamento específico**, **regra de recorrência de receita** e **categoria/subcategoria de receitas no mesmo mês**.
3. Garantir cálculo determinístico sem ponto flutuante (em subunidades inteiras `BigInt` e percentual em escala fixa exata com arredondamento comercial `ROUND_HALF_UP`).
4. Definir regras inequívocas para o comportamento dinâmico entre **Previsto, Pendente e Realizado**, **protegendo integralmente despesas já liquidadas** contra alterações silenciosas caso a receita base mude depois.
5. Integrar o comportamento percentual nativamente nos **Ciclos Anuais**, **Fluxo de Caixa Projetado**, **`Saldo Comprometido` / `Saldo Livre`**, **DRE Gerencial** e **Simulador What-If**.

### 1.4. Jornadas Principais de Uso
1. **Pensão Alimentícia Recorrente sobre Salário:** Usuário cria a regra mensal `"Pensão Alimentícia"`, alterna para `% sobre receita`, informa `30,00%` e vincula à recorrência `"Salário CLT"` (R$ 5.000,00). O sistema gera os próximos meses já calculados em R$ 1.500,00. Quando há reajuste salarial em setembro para R$ 6.000,00, os meses futuros da pensão recalculam automaticamente para R$ 1.800,00.
2. **Pensão ou Repasse sobre Categoria Inteira no Mês:** Usuário vincula a regra mensal `"Pensão"` = `20,00%` à categoria `"Salário e Pró-Labore"` no mesmo mês de competência. Em meses normais (salário R$ 5.000,00), a pensão fica R$ 1.000,00; em dezembro, ao entrar também o 13º salário na mesma categoria (total R$ 10.000,00), a pensão de dezembro calcula automaticamente R$ 2.000,00!
3. **Comissão Avulsa sobre Recebimento de Cliente:** Ao faturar um contrato previsto em R$ 12.000,00, o gestor lança a despesa `"Comissão Vendedor"` = `10,00%` vinculada àquela receita específica (R$ 1.200,00). Se o cliente negociar aditivo e pagar R$ 15.000,00, a comissão pendente atualiza automaticamente para R$ 1.500,00 antes da quitação.
4. **Receita Alterada Após Pagamento da Despesa:** Se o usuário já pagou R$ 1.500,00 de pensão no dia 05 e no dia 20 recebeu um bônus retroativo na mesma categoria base que elevaria a pensão devida para R$ 1.700,00, o sistema **preserva intacto** o pagamento de R$ 1.500,00 no extrato bancário e exibe um aviso destacado sugerindo lançar o complemento de R$ 200,00.
5. **Simulação What-If:** No simulador do ciclo anual, ao testar um aumento salarial de `+20%`, a despesa recorrente de pensão vinculada acompanha proporcionalmente o aumento dentro da simulação isolada, evitando projeções irreais de sobra de caixa.

---

## 2. Requisitos Funcionais (RF)

> **Convenção de Rastreabilidade:** Os requisitos `RF-084` a `RF-093` dão sequência contínua aos requisitos do produto definidos em `TASK-001` a `TASK-006`.

### 2.1. Cadastro, Modos de Vínculo e Simplicidade Operacional (`RF-084` e `RF-085`)

#### **RF-084 — Alternância Simples Entre Valor Fixo e Percentual sobre Receita**
O sistema deve permitir cadastrar despesas avulsas e regras de recorrência de despesa no formato **Percentual sobre Receita**, preservando o fluxo tradicional ágil para lançamentos comuns:
- **RF-084.1 (Zero Atrito no Padrão):** Nos formulários de criação/edição de despesa (incluindo o lançamento rápido) e regra de recorrência de despesa, o modo padrão continua sendo `Valor fixo (R$)`, permitindo lançar em poucos segundos como já ocorre hoje.
- **RF-084.2 (Alternador em 1 Clique):** Um seletor simples e discreto (`Valor fixo` | `% sobre receita`) permite optar pelo modo indexado informando:
  1. **Percentual (%)** positivo com precisão de até duas casas decimais (ex.: `30%`, `12,50%`, `33,33%`) *(ver `PD-05`)*;
  2. **Tipo e Alvo da Receita Base** (`RF-085`).
- **RF-084.3 (Prévia Instantânea Explicável):** Ao configurar o percentual e selecionar a receita base, a interface exibe imediatamente o cálculo prévio em moeda (ex.: *"Prévia atual: 30,00% sobre Salário CLT (R$ 5.000,00) = R$ 1.500,00"*).
- **RF-084.4 (Conversão Reversível de Formato):** Enquanto uma despesa ou regra estiver em aberto (`Previsto` ou `Pendente`), o usuário pode alterar seu percentual, trocar a receita base ou convertê-la de volta para valor fixo (respeitando os escopos de edição de recorrência já existentes: `Apenas esta`, `Esta e as próximas` e `Toda a regra`).

#### **RF-085 — Modos de Vínculo com a Receita Base (`PD-01`)**
No mesmo contexto financeiro e dentro da mesma organização, uma despesa indexada pode ser vinculada à sua receita base de três maneiras claras:
1. **Vínculo a um Lançamento de Receita Específico:**
   - Aplicável especialmente a despesas avulsas (ex.: comissão sobre venda específica ou honorário sobre recebimento pontual);
   - A base de cálculo é o valor daquele lançamento de receita específico.
2. **Vínculo a uma Regra de Recorrência de Receita:**
   - Aplicável a despesas recorrentes mensais/periódicas (ex.: pensão alimentícia vinculada à regra `"Salário CLT"`);
   - Para cada mês/competência de ocorrência da despesa recorrente, o sistema associa automaticamente às ocorrências da regra de receita vinculada pertencentes à **mesma competência mensal (`AAAA-MM`)** (se houver mais de uma ocorrência daquela receita no mês, ex.: quinzenal, soma todas as ocorrências válidas daquela regra no mês!).
3. **Vínculo a uma Categoria (ou Subcategoria) de Receita na Mesma Competência:**
   - Aplicável tanto a despesas avulsas quanto a regras recorrentes (ex.: `20%` sobre todas as receitas da categoria `"Salário e Pró-Labore"` ou `"Vendas"` naquele mês);
   - Soma todas as receitas elegíveis (não canceladas) classificadas naquela categoria (e suas subcategorias, caso vinculada à categoria-pai; ou apenas na subcategoria específica, se escolhida a subcategoria) cujo mês de competência seja igual ao mês de competência da despesa.
- **RF-085.1 (Proibição de Dependência Circular e Escopo de Contexto):**
  - Somente lançamentos, regras ou categorias de natureza **Receita** pertencentes ao **mesmo contexto financeiro** podem ser selecionados como base de uma despesa indexada;
  - É estritamente proibido vincular uma despesa a outra despesa ou formar referência circular.

---

### 2.2. Motor de Cálculo Dinâmico, Estados e Proteção Histórica (`RF-086` a `RF-089`)

#### **RF-086 — Regra Determinística de Apuração da Base de Cálculo (`PD-02`)**
Para cada receita que compõe a base de cálculo de uma despesa indexada em aberto (`Previsto` ou `Pendente`), o sistema apura o montante base conforme o estado de cada receita componente:
- **Receita `Previsto` ou `Pendente`:** Contribui com seu **Valor Planejado**;
- **Receita `Realizado` (Totalmente Liquidada):** Contribui com seu **Valor Realizado** efetivamente recebido (refletindo automaticamente horas extras, bônus, descontos ou variações reais);
- **Receita `Parcialmente realizado`:** Contribui com o maior valor entre o `Valor Planejado` e o `Valor Realizado` acumulado até o momento *(garantindo previsibilidade enquanto o restante ainda é esperado — ver `PD-02`)*;
- **Receita `Cancelado`:** Contribui com `R$ 0,00` (não compõe a base).
- **RF-086.1 (Múltiplas Despesas sobre a Mesma Receita):** Caso mais de uma despesa seja vinculada à mesma receita/categoria (ex.: duas pensões de 15% cada ou comissão + taxa), cada despesa calcula independentemente seu percentual sobre o montante total da receita base selecionada.

#### **RF-087 — Recálculo Automático para Despesas Não Liquidadas**
Sempre que ocorrer qualquer evento que altere a receita base de uma despesa indexada ainda não liquidada (`Previsto` ou `Pendente`) — criação de nova receita na categoria vinculada, edição do valor planejado de uma receita, reajuste de recorrência de receita (`Esta e as próximas` / `Toda a regra`), liquidação da receita com valor maior ou menor que o planejado, estorno ou cancelamento da receita:
- O sistema deve **recalcular automaticamente de forma atômica** o valor esperado/planejado vigente da despesa indexada vinculada (`Percentual × Nova Base`, arredondado via `ROUND_HALF_UP`);
- Se o recálculo reduzir a base para `R$ 0,00` (ex.: cancelamento da única receita vinculada), a despesa indexada em aberto assume valor calculado `R$ 0,00` e exibe aviso claro convidando o usuário a revisar ou cancelar a obrigação, sem apagar registros silenciosamente.

#### **RF-088 — Proteção Absoluta de Despesas Já Liquidadas e Alerta de Divergência Pós-Pagamento (`PD-03`)**
- **RF-088.1 (Imutabilidade Pós-Liquidação):** Uma vez que a despesa indexada esteja na situação **`Realizado`** ou **`Parcialmente realizado`**, o valor efetivamente pago no razão bancário e o histórico financeiro daquela liquidação **jamais** podem ser alterados automaticamente por mudanças posteriores na receita base.
- **RF-088.2 (Detecção e Alerta de Divergência Pós-Pagamento):** Se após a despesa indexada ter sido liquidada ocorrer alteração, inclusão ou cancelamento em uma receita base daquela mesma competência que modifique o valor teórico calculado:
  - O sistema preserva intacta a movimentação já liquidada;
  - Emite imediatamente um **alerta informativo não-bloqueante** no registro da despesa e nos avisos operacionais indicando claramente a diferença (ex.: *"A receita base alterou após o pagamento desta despesa: valor pago R$ 1.500,00; novo valor calculado pela regra de 30% seria R$ 1.650,00 (diferença de +R$ 150,00)."*);
  - Quando a diferença for positiva (pagou a menos que o novo devido), oferece um atalho prático em 1 clique para criar uma despesa complementar pelo valor da diferença; quando negativa, orienta revisão/estorno se necessário.

#### **RF-089 — Flexibilidade na Liquidação com Valor Divergente (`PD-04`)**
- No momento de liquidar uma despesa indexada `Pendente`, o sistema pré-preenche o campo de valor a pagar com o **valor dinâmico atualmente calculado** pela regra percentual;
- Em total conformidade com a regra `Planejado vs. Realizado` (`RF-015`) e a diretriz de flexibilidade do PO, o usuário tem liberdade total para confirmar a liquidação por um valor realizado diferente (ex.: arredondamento acordado ou acréscimo/desconto pontual), preservando visíveis tanto o valor calculado/planejado quanto o valor efetivamente pago e o respectivo desvio.

---

### 2.3. Integração Completa com Planejamento, Caixa, DRE e Multimoeda (`RF-090` e `RF-091`)

#### **RF-090 — Reflexo Consistente nos Módulos Financeiros da Plataforma**
1. **`Saldo Comprometido` e `Saldo Livre` (Etapa 4):** Quando uma despesa indexada estiver no estado `Pendente` (ou `Parcialmente realizado`) dentro da janela operacional configurada na organização (`Fim do mês corrente` ou `Próximos 30 dias`), o seu **valor calculado atual** (abatido de eventual valor já pago) compõe automaticamente o `Saldo Comprometido`, atualizando o `Saldo Livre` sempre que a receita base variar.
2. **Fluxo de Caixa Projetado (Etapa 6):** Na projeção de 30 a 365 dias, cada despesa indexada `Prevista` ou `Pendente` entra no dia do seu vencimento pelo seu valor recalculado vigente até a data; se a receita vinculada sofrer ajuste ou for cancelada, a curva futura do Fluxo de Caixa atualiza imediatamente.
3. **DRE Gerencial Operacional (Etapa 6):** Entra normalmente na competência da despesa pela categoria configurada (sempre respeitando o valor calculado vigente enquanto em aberto, e o valor efetivamente realizado/planejado após liquidação, mantendo separação clara entre regime de competência e caixa).
4. **Ciclos Anuais e Motor de Sugestões (Etapa 3):**
   - No fechamento e revisão do próximo ciclo anual (`RF-030`), uma **regra de recorrência indexada a percentual sobre receita** **não** deve ter seu orçamento sugerido transformado em um valor fixo por média simples do ano anterior;
   - Em vez disso, o motor de sugestões preserva o vínculo percentual da regra (ex.: `30,00% sobre Salário CLT`) e calcula a projeção sugerida para o novo ciclo aplicando o percentual diretamente sobre o valor projetado/ajustado da receita base na tela de revisão (exibindo explicação humana clara, ex.: *"Calculado automaticamente como 30,00% da projeção de Salário CLT (R$ 5.500,00) = R$ 1.650,00/mês"*).
5. **Simulador *What-If* (Etapa 3):**
   - Dentro de uma simulação isolada *What-If*, se o usuário simular alteração de valor ou adição/remoção de uma receita que seja base de uma despesa recorrente indexada (ex.: simular aumento salarial de `+20%` ou nova receita na categoria base), o simulador deve **propagar dinamicamente** o impacto percentual nas ocorrências simuladas da despesa indexada vinculada, garantindo projeção realista de caixa líquido sem alterar o planejamento oficial.

#### **RF-091 — Tratamento de Ausência de Receita Base e Contextos Multimoeda (`PD-05`)**
- **RF-091.1 (Mês Sem Receitas Base Lançadas):** Quando uma despesa indexada a uma categoria (ou regra) ainda não possuir nenhuma receita correspondente na competência consultada, o valor calculado é exibido como **`R$ 0,00`** acompanhado de etiqueta humana informativa (*"Aguardando receita base no mês"*), sem gerar erros nem impedir o salvamento da despesa ou da recorrência.
- **RF-091.2 (Compatibilidade Multimoeda sem Fallback `1:1`):**
  - Se a despesa indexada e a(s) receita(s) base estiverem na mesma moeda, o cálculo ocorre diretamente em subunidades inteiras sem conversão;
  - Caso uma categoria ou lançamento base envolva moeda distinta da moeda da despesa *(se permitido em `PD-05`)*, a conversão da base segue a cotação oficial vigente na data de competência (vedado qualquer fallback `1:1`, emitindo alerta claro caso falte cotação para o par).

---

### 2.4. Governança, Auditoria e Linguagem Humana (`RF-092` e `RF-093`)

- **RF-092 (Permissões e Auditoria Imutável):**
  - A criação, edição e liquidação de despesas e recorrências indexadas respeitam integralmente as permissões granulares já existentes para lançamentos e recorrências (`entry:*`, `recurrence:*`, `cycle:*`) e as travas de `Ciclo Fechado` (`RF-028`);
  - Toda criação, mudança de percentual/vínculo, recálculo relevante pós-liquidação (alerta) e ajuste em série recorrente registra entrada na trilha de auditoria append-only contendo percentual e referência vinculada.
- **RF-093 (Linguagem 100% Humana — Continuidade de `RF-068`):**
  - Todas as descrições da regra indexada no extrato, planejamento, DRE, revisões anuais e alertas devem usar linguagem natural clara (ex.: `"30,00% sobre Salário CLT"`, `"10,00% sobre Vendas em Nov/2026"`, `"Aguardando receita base no mês"`, `"Receita base alterada após pagamento"`), proibindo exposição de códigos técnicos, identificadores internos ou enums crus ao usuário final.

---

## 3. Requisitos Não Funcionais (RNF)

### 3.1. Precisão Monetária e Integridade
- **RNF-055 (Precisão Monetária e Percentual Determinística em `BigInt`):** Todos os cálculos de `Valor Base × Percentual` devem operar exclusivamente em aritmética inteira exata (`BigInt` em subunidades mínimas `ISO-4217` combinado com representação inteira exata do percentual, ex.: *basis points* onde `100,00% = 10.000`), aplicando arredondamento comercial determinístico **`ROUND_HALF_UP`** (metade arredonda para longe de zero), com proibição absoluta de ponto flutuante binário (`float` / `number` fracionário).
- **RNF-056 (Atomicidade Transacional em Casos em Cascata):** Qualquer alteração em receita base (criação, edição em lote de recorrência, liquidação ou cancelamento) e a consequente atualização de todas as despesas indexadas vinculadas naquela transação devem ocorrer em operação atômica única (tudo ou nada), impedindo divergência temporária entre receita e despesa dependente.
- **RNF-057 (Isolamento Multi-Tenant e Restrição Estrita por Contexto):** O sistema deve validar tanto na aplicação quanto no banco de dados (`RLS fail-closed`) que a despesa indexada e sua receita/regra/categoria base pertencem à mesma organização e ao mesmo contexto financeiro, bloqueando tentativas de vínculo cruzado (IDOR).
- **RNF-058 (Prevenção Estrutural contra Referências Circulares):** A arquitetura de vinculação deve garantir que despesas indexadas jamais possam referenciar outras despesas ou formar ciclos diretos/indiretos de dependência.

### 3.2. Desempenho e Experiência do Usuário
- **RNF-059 (Desempenho Imperceptível em Recálculos):** A propagação automática de alterações de receita sobre despesas indexadas no mês ou em uma série anual de recorrência (12 meses) não deve degradar a latência cotidiana das operações de lançamento e liquidação (meta p95 < 400 ms).
- **RNF-060 (Simplicidade e Ergonomia no Uso Diário):** A opção percentual deve permanecer acessível em 1 clique sem poluir ou alongar o fluxo rápido de despesas fixas comuns; todas as telas devem preservar alinhamento tabular numérico, estados claros de prévia e comunicação 100% humana.

---

## 4. Matriz de Rastreabilidade (Necessidade do PO ➔ Requisitos ➔ Gherkin)

| Necessidade de Produto | Requisitos Relacionados | Critérios Gherkin |
| :--- | :--- | :--- |
| Cadastro simples avulso ou recorrente em `% sobre receita` (ex.: pensão, comissão) | `RF-084`, `RNF-060` | Cenário 01, Cenário 02 |
| 3 modos de vínculo: lançamento específico, recorrência de receita e categoria no mês | `RF-085`, `RNF-057`, `RNF-058` | Cenário 01, Cenário 02, Cenário 03, Cenário 10 |
| Precisão determinística `BigInt` + `ROUND_HALF_UP` sem ponto flutuante | `RNF-055` | Cenário 04 |
| Cálculo dinâmico `Previsto` vs. `Realizado` e atualização automática em cascata | `RF-086`, `RF-087`, `RNF-056` | Cenário 01, Cenário 02, Cenário 05 |
| Proteção de despesa já liquidada + alerta se receita mudar pós-pagamento | `RF-088` | Cenário 06 |
| Flexibilidade para pagar valor divergente do calculado na liquidação | `RF-089` | Cenário 07 |
| Reflexo em Saldo Comprometido, Fluxo de Caixa, DRE, Ciclo Anual e What-If | `RF-090` | Cenário 05, Cenário 08 |
| Meses sem receita base (`R$ 0,00` informativo) e cancelamento da receita | `RF-091` | Cenário 09 |
| Isolamento multi-tenant/contexto, auditoria e linguagem 100% humana | `RF-092`, `RF-093`, `RNF-057` | Cenário 10 |

---

## 5. Premissas, Restrições e Fora de Escopo

### 5.1. Premissas
- Os módulos de Movimentações (`Planejado vs. Realizado`), Recorrências, Ciclos Anuais, Simulador What-If, Reservas (`4 Saldos`), Fluxo de Caixa e DRE Gerencial já estão operacionais e servem como base de integração.
- O conceito de "receita base" refere-se aos lançamentos e regras de receita cadastrados no mesmo contexto financeiro pelo usuário (ex.: salário líquido já lançado ou salário bruto conforme opção do usuário no cadastro da sua receita).

### 5.2. Restrições de Negócio
- **Apenas Receitas como Base:** Despesas indexadas aceitam exclusivamente receitas como fonte de cálculo (lançamento de receita, regra recorrente de receita ou categoria/subcategoria de receita).
- **Imutabilidade Bancária Pós-Liquidação:** O pagamento já ocorrido no banco (`Realizado`) nunca é reescrito retroativamente em silêncio caso a receita mude depois.
- **Zero Burocracia:** Usuários que lançam apenas valores fixos não podem ser obrigados a interagir com campos percentuais ou vínculos.

### 5.3. Explicitamente Fora de Escopo nesta Tarefa
- Motor genérico de fórmulas algébricas arbitrárias entre múltiplas contas (ex.: `(Receita A - Despesa B + C) * 0,30` — se o usuário precisa de pensão sobre salário líquido, basta lançar o salário líquido ou a receita base líquida).
- Cálculo tributário automático de folha salarial (INSS progressivo, tabela IRRF oficial) ou cálculo judicial automático de juros moratórios sobre pensão atrasada.
- Compras parceladas em cartão de crédito indexadas a percentual variável futuro (cartões representam obrigações fixas de valor já passado na maquininha).

---

## 6. Critérios de Aceitação (Gherkin)

### Cenário 01 — Despesa Avulsa Indexada a Lançamento Específico com Recálculo Dinâmico
```gherkin
Cenário: Comissão avulsa indexada a recebimento específico recalcula automaticamente quando a receita realiza em valor diferente
Dado que o contexto "Empresa Alfa" possui uma receita "Pendente" de "Contrato Cliente X" com competência "2026-12-10" e valor planejado de R$ 10.000,00
Quando o Gestor cria uma despesa avulsa "Comissão Vendedor" na categoria "Comissões" selecionando o modo "% sobre receita", informando "10,00%" e vinculando ao lançamento "Contrato Cliente X"
Então o sistema deve exibir na prévia e salvar a despesa pendente com valor calculado de R$ 1.000,00 e indicação humana "10,00% sobre Contrato Cliente X"
Quando o cliente paga um valor maior por aditivo e a receita "Contrato Cliente X" é liquidada como "Realizado" em R$ 12.500,00
Então a despesa "Comissão Vendedor" (ainda "Pendente") deve recalcular automaticamente para R$ 1.250,00
```

### Cenário 02 — Regra Recorrente Indexada a Regra de Receita e Propagação de Reajuste
```gherkin
Cenário: Pensão alimentícia recorrente vinculada ao salário recorrente acompanha reajuste salarial nas ocorrências futuras
Dado que o contexto "Finanças Pessoais" possui um ciclo ativo 2026 com a regra mensal de receita "Salário CLT" no valor padrão de R$ 5.000,00 (competências jan a dez/2026)
E as ocorrências de janeiro e fevereiro/2026 de "Salário CLT" e de pensão já estão liquidadas como "Realizado" (salário R$ 5.000,00 e pensão R$ 1.500,00)
Quando existe uma regra mensal de despesa "Pensão Alimentícia" configurada como "30,00%" sobre a regra recorrente "Salário CLT"
Então as ocorrências de março a dezembro/2026 de "Pensão Alimentícia" devem estar projetadas em R$ 1.500,00 cada
Quando o usuário edita a ocorrência de julho/2026 de "Salário CLT" para R$ 6.000,00 escolhendo o escopo "Esta e as próximas"
Então as ocorrências futuras de julho a dezembro/2026 de "Pensão Alimentícia" devem atualizar atomicamente para R$ 1.800,00 (30,00% de R$ 6.000,00)
E as ocorrências já realizadas de janeiro e fevereiro e as não alteradas de março a junho devem permanecer preservadas
```

### Cenário 03 — Despesa Indexada por Categoria de Receita na Mesma Competência (Ex.: Salário + 13º)
```gherkin
Cenário: Regra percentual vinculada a uma categoria de receita soma todas as receitas daquela categoria no mesmo mês
Dado que o contexto "Finanças Pessoais" possui a regra recorrente mensal "Pensão Alimentícia" configurada como "20,00%" sobre a categoria "Salário e Pró-Labore"
E no mês de dezembro/2026 estão cadastradas na categoria "Salário e Pró-Labore" uma receita de "Salário Mensal" (R$ 5.000,00) e uma receita sazonal de "13º Salário" (R$ 5.000,00)
Quando o usuário consulta a competência dezembro/2026 nas obrigações, no planejamento e no fluxo de caixa
Então a base apurada para dezembro/2026 na categoria "Salário e Pró-Labore" deve ser R$ 10.000,00
E o valor calculado para a ocorrência de dezembro/2026 de "Pensão Alimentícia" deve ser exatamente R$ 2.000,00 (enquanto nos meses sem 13º permanece R$ 1.000,00)
```

### Cenário 04 — Precisão Monetária Determinística (`BigInt` e Arredondamento `ROUND_HALF_UP`)
```gherkin
Cenário: Cálculo percentual com casas decimais aplica precisão inteira exata e arredondamento comercial ROUND_HALF_UP sem ponto flutuante
Dado que existe uma receita base na competência atual no valor exato de R$ 1.000,05 (100005 centavos)
Quando o usuário cria uma despesa vinculada com percentual de "33,33%" (3333 basis points)
Então o cálculo exato em subunidades inteiras deve resultar em R$ 333,35 (33334,6665 centavos arredondados por ROUND_HALF_UP para 33335 centavos)
E para uma receita de R$ 100,05 com percentual de "50,00%" (5000 basis points), o sistema deve calcular exatamente R$ 50,03 (5002,5 centavos arredondados por ROUND_HALF_UP para 5003 centavos) sem erro de ponto flutuante
```

### Cenário 05 — Reflexo em `Saldo Comprometido`, `Saldo Livre`, Fluxo de Caixa e DRE
```gherkin
Cenário: Alteração na receita base atualiza automaticamente Saldo Comprometido, Saldo Livre, Fluxo de Caixa Projetado e DRE enquanto a despesa está pendente
Dado que o contexto "Pessoal" possui Saldo Bancário Real de R$ 6.000,00, Saldo Reservado de R$ 1.000,00 e nenhuma outra conta pendente no mês corrente
E existe uma receita prevista para este mês de R$ 4.000,00 e uma despesa "Pendente" vinculada de "25,00%" ("R$ 1.000,00") com vencimento dentro do mês corrente
Quando o usuário consulta os 4 Saldos
Então o Saldo Comprometido deve exibir R$ 1.000,00 e o Saldo Livre deve exibir R$ 4.000,00
Quando a receita base é realizada com valor de R$ 4.800,00 (ainda antes de pagar a despesa vinculada)
Então o valor pendente da despesa indexada deve atualizar automaticamente para R$ 1.200,00
E imediatamente o Saldo Comprometido deve atualizar para R$ 1.200,00 e o Saldo Livre para R$ 3.800,00
E o Fluxo de Caixa Projetado na data de vencimento da despesa e o DRE da competência devem refletir R$ 1.200,00
```

### Cenário 06 — Proteção de Despesa Já Liquidada e Alerta de Divergência Pós-Pagamento
```gherkin
Cenário: Alteração na receita base após pagamento da despesa não altera o extrato pago e exibe alerta explicável de diferença
Dado que em novembro/2026 o salário previsto era R$ 5.000,00 e a despesa "Pensão" (30,00% sobre categoria "Salário e Pró-Labore") já foi paga e marcada como "Realizado" em R$ 1.500,00 no dia "2026-11-05"
Quando no dia "2026-11-20" o usuário lança um recebimento extra de R$ 1.000,00 na categoria "Salário e Pró-Labore" com competência em novembro/2026 (elevando a base mensal para R$ 6.000,00)
Então o valor liquidado de R$ 1.500,00 e a movimentação bancária de "2026-11-05" devem permanecer 100% inalterados
E o sistema deve emitir imediatamente um alerta não-bloqueante informando que a receita base de novembro/2026 mudou após a liquidação da despesa "Pensão" (valor teórico atualizado: R$ 1.800,00; diferença de +R$ 300,00 frente aos R$ 1.500,00 pagos)
E deve oferecer atalho opcional para o usuário lançar a despesa complementar de R$ 300,00 caso deseje quitar a diferença
```

### Cenário 07 — Flexibilidade na Liquidação Manual com Valor Divergente do Calculado
```gherkin
Cenário: Usuário pode liquidar despesa indexada por valor manual diferente do calculado mantendo ambos visíveis
Dado que uma despesa pendente "Pensão" calculada em "30,00%" sobre R$ 5.015,00 apresenta valor calculado de R$ 1.504,50
Quando o usuário registra a quitação integral da despesa informando pagamento efetivo de R$ 1.500,00 na conta bancária
Então a liquidação deve ser concluída normalmente debitando R$ 1.500,00 do banco e passando a situação para "Realizado"
E o sistema deve preservar o valor calculado/planejado de referência (R$ 1.504,50) ao lado do valor realizado (R$ 1.500,00), exibindo desvio de -R$ 4,50
```

### Cenário 08 — Preservação da Regra Percentual em Ciclos Anuais e Simulação *What-If*
```gherkin
Cenário: Fechamento anual mantém regra percentual sobre projeção de receita e Simulador What-If propaga impacto automaticamente
Dado que a regra recorrente "Pensão" (30,00% sobre "Salário CLT") está ativa no ciclo 2026 onde o salário encerrou em R$ 5.000,00/mês
Quando o Gestor abre a tela de revisão para criar o ciclo 2027 e ajusta a projeção de "Salário CLT" para R$ 5.500,00/mês
Então a linha sugerida de "Pensão" na revisão de 2027 não deve ficar congelada na média fixa de 2026 (R$ 1.500,00), atualizando dinamicamente para R$ 1.650,00/mês (30,00% de R$ 5.500,00) com explicação em linguagem humana
Quando o usuário cria uma simulação "What-If" aumentando o "Salário CLT" em +20% (para R$ 6.000,00/mês no cenário simulado)
Então o cenário simulado deve projetar automaticamente a "Pensão" em R$ 1.800,00/mês sem alterar o planejamento oficial vigente
```

### Cenário 09 — Mês Sem Receita Base e Cancelamento da Receita Vinculada
```gherkin
Cenário: Ausência ou cancelamento de receita base define valor calculado em R$ 0,00 com aviso humano sem erro
Dado que existe uma regra mensal de despesa "Repasse Parceria" configurada como "15,00%" sobre a categoria "Consultoria"
E no mês de janeiro/2027 ainda não há nenhuma receita cadastrada na categoria "Consultoria"
Quando o usuário consulta a ocorrência de janeiro/2027 de "Repasse Parceria"
Então o valor calculado exibido deve ser R$ 0,00 acompanhado da sinalização humana "Aguardando receita base no mês"
E caso uma receita única de R$ 2.000,00 que servia de base a uma comissão avulsa pendente seja "Cancelada", o valor da comissão pendente deve ser recalculado para R$ 0,00 exibindo aviso para revisão ou cancelamento
```

### Cenário 10 — Isolamento Multi-Tenant, Prevenção de Dependência Circular e Linguagem Humana
```gherkin
Cenário: Sistema bloqueia vínculo com receita de outra organização ou contexto, impede referência circular e usa linguagem 100% humana
Dado que existem duas organizações isoladas "Organização Alfa" e "Organização Beta"
E a "Organização Alfa" possui os contextos "Empresa" e "Pessoal"
Quando um usuário da "Organização Alfa" tenta vincular uma despesa percentual do contexto "Empresa" a uma receita pertencente ao contexto "Pessoal" ou à "Organização Beta"
Então o sistema deve rejeitar a operação por isolamento de contexto/organização e registrar evento de segurança quando aplicável
Quando o usuário tenta vincular uma despesa indexada a outra despesa (não receita)
Então o sistema deve impedir a operação explicando em português claro que despesas percentuais só podem ser vinculadas a receitas do mesmo contexto
E em todas as telas e avisos, a fórmula deve ser exibida em linguagem 100% humana sem códigos técnicos ou enums crus
```

---

## 7. Decisões Pendentes para o Product Owner (`pending_decisions`)

Para que o Solution Architect possa modelar a arquitetura e o banco de dados de forma definitiva e alinhada às expectativas do negócio, submetemos **5 Decisões de Produto** para aprovação do PO:

1. **PD-01 (TASK-007) — Escopo de Vínculos com Receita Base (`RF-085`):**
   - *Contexto:* Uma despesa indexada pode variar em função de um recebimento específico, de uma recorrência salarial mensal ou do total de uma categoria de receitas no mês (ex.: salário + 13º + férias na mesma categoria).
   - *Opções:*
     - **(A — Recomendada):** Suportar os **3 modos de vínculo** desde já de forma simples em um seletor único: (1) **Lançamento específico**, (2) **Regra de recorrência de receita** (pareando automaticamente pela competência mensal) e (3) **Categoria/Subcategoria de receita no mês**.
     - **(B):** Suportar inicialmente apenas vínculo direto com **1 lançamento específico** ou **1 regra de recorrência** (deixando soma por categoria inteira para etapa posterior).

2. **PD-02 (TASK-007) — Apuração da Base Quando a Receita Possui `Planejado` vs. `Realizado` e `Parcialmente Realizada` (`RF-086`, `RF-087`):**
   - *Contexto:* Exemplo: salário planejado de R$ 5.000,00 realiza com horas extras em R$ 5.800,00 enquanto a pensão de 30% do mês ainda está `Pendente` de pagamento.
   - *Opções:*
     - **(A — Recomendada):** Receita `Prevista/Pendente` usa **Valor Planejado**; receita totalmente `Realizada` usa **Valor Realizado** (fazendo a pensão pendente subir para R$ 1.740,00 automaticamente antes do pagamento); receita `Parcialmente realizada` usa o maior entre o `Planejado` e o `Já Realizado` até concluir; receita `Cancelada` contribui com `R$ 0,00`. O sistema preserva eventual valor orçado original do ciclo anual quando aplicável, atualizando o valor devido da obrigação em aberto para liquidação e `Saldo Comprometido`.
     - **(B):** Calcular sempre sobre o `Valor Planejado` da receita até que o usuário ajuste manualmente o valor na hora de pagar a despesa.

3. **PD-03 (TASK-007) — Comportamento Quando a Receita Base Muda *Após* a Despesa Indexada Já Estar Paga (`RF-088`):**
   - *Contexto:* Usuário já pagou a pensão do mês (`Realizado` = R$ 1.500,00) e dias depois lança uma receita extra na mesma categoria base ou edita o salário realizado daquele mês para cima.
   - *Opções:*
     - **(A — Recomendada):** **Nunca alterar automaticamente a despesa já paga** (preservando a fidelidade absoluta do extrato bancário e do passado). Em vez disso, o sistema mantém os R$ 1.500,00 pagos intactos e emite um **alerta informativo não-bloqueante** informando o novo cálculo teórico e a diferença exata (com botão prático opcional para lançar uma despesa complementar pela diferença).
     - **(B):** Impedir edições ou novos lançamentos na receita base daquele mês depois que a despesa vinculada estiver marcada como paga.

4. **PD-04 (TASK-007) — Liquidação Manual com Valor Diferente do Percentual Calculado (`RF-089`):**
   - *Contexto:* A regra calculou R$ 1.504,50, mas o usuário pagou R$ 1.500,00 redondos por acordo pontual ou pagou com multa/juros.
   - *Opções:*
     - **(A — Recomendada):** Manter a diretriz de **liberdade total na liquidação**: o sistema sugere R$ 1.504,50 pré-preenchido, mas permite confirmar qualquer valor efetivamente pago, mantendo visíveis ambos os valores (`Calculado/Planejado: R$ 1.504,50` vs. `Realizado: R$ 1.500,00`) e o desvio.
     - **(B):** Exigir que o pagamento da despesa vinculada seja exatamente igual ao percentual calculado (obrigando desvincular a fórmula se quiser pagar outro valor).

5. **PD-05 (TASK-007) — Precisão do Percentual e Tratamento Multimoeda (`RF-084`, `RF-091.2`, `RNF-055`):**
   - *Contexto:* Precisamos confirmar o intervalo/casas decimais aceitos no percentual e o comportamento caso haja receitas em moeda distinta no vínculo por categoria.
   - *Opções:*
     - **(A — Recomendada):** Aceitar percentuais positivos com **2 casas decimais exatas** (`0,01%` a `100,00%`, ex.: `30,00%`, `12,50%`, `33,33%`) com arredondamento comercial determinístico `ROUND_HALF_UP`; e no caso raro de receita base em moeda distinta da despesa, converter pela cotação oficial da competência (sem fallback `1:1`, alertando se faltar taxa).
     - **(B):** Aceitar apenas vínculo com receitas da mesma moeda da despesa (bloqueando seleção de moeda diferente) e limitar o percentual a números inteiros (`1%` a `100%`).

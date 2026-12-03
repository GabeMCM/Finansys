# TASK-005 — Especificação de Requisitos de Produto (Etapa 6: Inteligência Financeira, Fluxo de Caixa Projetado, DRE Operacional, Comparativos Anuais e Consolidador Multi-Contexto)

- **ID da Demanda:** TASK-005
- **Etapa do Roadmap:** Etapa 6 — Inteligência Financeira (Entrega Final da Plataforma Financeira)
- **Produto:** SaaS de Gestão Financeira Multiempresa / Multicontexto
- **Status:** Aguardando Aprovação do Product Owner (PO)
- **Data:** 2026-11-30
- **Responsável:** Product Analyst
- **Documentos de Referência:**
  - Especificação Funcional e Técnica: [Especificação-do-projeto.md](file:///home/capgestec/projetos/Controle_Financeiro/Especificação-do-projeto.md) (§11, §12, §16, §17 e §18)
  - Diretrizes do Produto: [PROMPT.md](file:///home/capgestec/projetos/Controle_Financeiro/PROMPT.md) (§6, §9 e §10)
  - Requisitos Base & Marco 1: [TASK-001-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-001-requirements.md) (`RF-053` a `RF-059`)
  - Requisitos Etapa 3 (Planejamento e Ciclos): [TASK-002-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-002-requirements.md)
  - Requisitos Etapa 4 (Reservas e 4 Saldos): [TASK-003-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-003-requirements.md)
  - Requisitos Etapa 5 (Cartões e Faturas): [TASK-004-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-004-requirements.md)
  - Definição da Demanda: [TASK-005.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-005.md)

---

## 1. Mapeamento de Contexto

### 1.1. Contexto Atual e Problema de Negócio Central
Ao longo das Etapas 1 a 5, a plataforma construiu toda a fundação de integridade financeira: multi-tenancy isolado, múltiplos contextos (pessoal, familiar, autônomo, empresarial), contas e razão bancário imutável, conciliação auditável, recorrências idempotentes, ciclos anuais, compromissos limitados, reservas com alerta de Reserva Descoberta e cartões de crédito com parcelamento sem dízimas, rolagem parcial e ajuste cambial.

Entretanto, para que o sistema cumpra sua promessa principal de substituir definitivamente planilhas fragmentadas e oferecer **poder real de decisão financeira para empreendedores, gestores e famílias**, falta a camada estratégica de **Inteligência Financeira**. Hoje o usuário registra toda a operação corretamente, mas ainda enfrenta limitações para responder rapidamente, de forma consolidada e sem burocracia contábil:
1. **Quanto realmente gerou de lucro ou prejuízo no mês/ano (Competência) vs. quanto sobrou ou faltará no banco (Caixa)?** Planilhas misturam regime de competência e regime de caixa, além de incluírem transferências, aportes em reservas e pagamentos de faturas como se fossem despesas duplas;
2. **Quando o caixa ficará apertado ou negativo nos próximos 30, 60, 90, 180 ou 365 dias?** Sem unir o saldo bancário real às contas em aberto, recorrências ativas e vencimentos de faturas de cartão dia a dia, o usuário só descobre o buraco no caixa na véspera do vencimento;
3. **Como evoluiu o negócio ou a família de um ano para o outro?** Faltam comparativos ano a ano (YoY) claros por categoria, margem e resultado operacional;
4. **Qual é a situação consolidada de todas as empresas/contextos da organização juntos?** Em grupos familiares ou multiempresas com moedas distintas e repasses intercontexto, consolidar sem eliminar transferências internas infla artificialmente receitas e despesas;
5. **Como compartilhar e auditar esses números externamente?** Sócios, contadores e gestores precisam exportar demonstrativos em CSV decimal brasileiro limpo e relatórios executivos prontos para impressão/PDF com rastreabilidade em auditoria.

A **Etapa 6 (TASK-005)** encerra o ciclo principal da plataforma entregando **Dashboard Executivo, DRE Gerencial Operacional, Fluxo de Caixa Realizado e Projetado até 365 dias, Comparativos Anuais, Consolidador Multi-Contexto com Eliminação de Transferências Internas e Exportações Determinísticas em CSV e PDF**, preservando simplicidade absoluta e linguagem 100% humana.

### 1.2. Usuários-Alvo e Personas

| Persona | Papel no Contexto | Objetivos na Etapa 6 |
| :--- | :--- | :--- |
| **Proprietário / Empreendedor** | Decisor principal da organização e seus múltiplos contextos | Acompanhar saúde executiva em segundos (Receita Líquida, Margem, Resultado, 4 Saldos), enxergar dias futuros de risco de caixa negativo, consolidar empresas/família em única moeda e exportar relatórios para sócios ou bancos. |
| **Gestor Financeiro** | Administrador dos contextos financeiros autorizados | Analisar DRE por competência (fixas, variáveis, financeiras), investigar estouros de orçamento por categoria/centro de custo, acompanhar projeções de 30–365 dias e comparar desempenho anual (YoY). |
| **Operador Financeiro** | Execução diária nos contextos autorizados | Consultar indicadores operacionais e alertas proativos (contas e faturas prestes a vencer, estouros orçamentários) no contexto permitido, sem acesso a exportações restritas se não autorizado. |
| **Visualizador / Auditor / Contador** | Acompanhamento analítico e conferência (somente leitura) | Consultar Dashboard, DRE, Fluxo de Caixa, Comparativos YoY e Consolidação dos contextos autorizados, além de exportar CSV e relatórios executivos imprimíveis/PDF. |

### 1.3. Dores Atuais Endereçadas
- Confusão entre **saldo bancário (regime de caixa)** e **resultado econômico (DRE por competência)**.
- Incerteza sobre a suficiência de liquidez nos próximos meses considerando faturas de cartão e recorrências em andamento.
- Distorção de receitas e despesas consolidadas quando há transferências de dinheiro entre contas ou entre contextos da mesma organização.
- Dificuldade de interpretar demonstrativos contábeis tradicionais repletos de jargões técnicos e termos herméticos.
- Falta de exportação limpa em padrão numérico brasileiro (`R$ 1.234,56`) e relatórios executivos prontos para impressão/PDF.

### 1.4. Objetivos da Entrega (Etapa 6)
1. Disponibilizar **Dashboard Executivo em Tempo Real** com KPIs financeiros essenciais, evolução temporal (entradas vs. saídas realizadas e projetadas), distribuição por Categoria / Centro de Custo e alertas proativos acionáveis.
2. Entregar **DRE Gerencial Operacional (Regime de Competência)** estruturado de forma humana (`Receita Bruta ➔ Deduções ➔ Receita Líquida ➔ Custos/Despesas Operacionais Fixas e Variáveis ➔ Despesas Financeiras ➔ Resultado Operacional Líquido`), respeitando integralmente a competência de cartão no mês do vencimento da fatura e neutralidade de transferências, reservas e pagamentos de fatura.
3. Construir **Fluxo de Caixa Realizado e Projetado (Regime de Caixa)** para horizontes de `30`, `60`, `90`, `180` e `365` dias, identificando ponto de equilíbrio de liquidez e dias exatos com risco de saldo projetado negativo.
4. Prover **Comparativo Ano a Ano (YoY / Multiciclo)** mês a mês e **Consolidador Multi-Contexto** com conversão cambial determinística (`PTAX/BCB` + `Frankfurter`) e **eliminação automática de transferências internas**.
5. Garantir **Exportação Determinística** em CSV (padrão decimal brasileiro `R$ 1.234,56`) e Relatório Executivo Imprimível / PDF limpo, com trilha de auditoria das exportações.
6. Manter precisão absoluta em subunidades inteiras mínimas (`BigInt` / centavos `ISO-4217`), isolamento multi-tenant rigoroso e linguagem **100% humana e desimpedida**.

### 1.5. Jornadas Principais de Uso
1. **Leitura Executiva Matinal (Dashboard):** A empreendedora abre o Dashboard do contexto `Empresa`, visualiza Receita Líquida, Despesas, Resultado Operacional, Margem Líquida e os 4 Saldos (`Bancário`, `Reservado`, `Comprometido`, `Livre`), nota um alerta proativo de fatura vencendo em 3 dias e outro de categoria de marketing atingindo 90% do orçamento e clica diretamente para inspecionar.
2. **Análise de Resultado sem Ilusões (DRE Gerencial):** No fechamento mensal, analisa o DRE de novembro: verifica que a compra parcelada feita no cartão entrou apenas pela parcela cuja fatura vence em novembro, que os encargos de uma rolagem anterior aparecem claramente em `Despesas Financeiras`, e que nem o pagamento do boleto da fatura nem a transferência feita para a conta pessoal inflaram as despesas da empresa.
3. **Planejamento de Caixa de Médio/Longo Prazo (Fluxo de Caixa 30–365 dias):** Antes de assumir uma nova contratação, abre o Fluxo de Caixa Projetado para 180 dias e identifica que em 15/01 o saldo projetado ficaria negativo em -R$ 1.800,00 por acúmulo de fatura de cartão e imposto anual no mesmo dia, permitindo antecipar ajuste de caixa.
4. **Visão de Grupo Empresarial e Familiar (Consolidador Multi-Contexto):** Alterna para o Consolidador selecionando `Empresa Brasil (BRL)`, `Filial EUA (USD)` e `Pessoal (BRL)` convertidos em `BRL`. O sistema mostra o patrimônio e resultado consolidados eliminando automaticamente os R$ 10.000,00 transferidos da empresa para a conta pessoal para que não contem como receita nem despesa dupla.
5. **Reunião de Sócios e Contabilidade (Exportação CSV e PDF):** Filtra o Comparativo Ano a Ano `2025 vs. 2026` e o DRE anual, exporta a planilha CSV com valores formatados em `R$ 1.234,56` e gera a impressão executiva em PDF limpa, ficando tudo registrado na auditoria.

---

## 2. Requisitos Funcionais (RF)

> **Nota de Rastreabilidade:** Os identificadores `RF-053` a `RF-067` seguem a decomposição definida na demanda [TASK-005.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-005.md) (expandindo os requisitos macro `RF-053` a `RF-059` de Inteligência Financeira originalmente listados em [TASK-001-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-001-requirements.md), sem sobrepor os requisitos de Multimoeda já entregues no Marco 1). O requisito `RF-073` dá continuidade direta às diretrizes transversais de governança e linguagem humana (`RF-068` a `RF-072`).

### 2.1. Dashboard Executivo e Inteligência Financeira (`RF-053` a `RF-056`)

#### **RF-053 — Indicadores-Chave Executivos em Tempo Real**
O sistema deve exibir um painel executivo (por contexto selecionado ou em modo consolidado multi-contexto) apresentando os indicadores-chave em tempo real referentes ao período selecionado (padrão: mês corrente, alternável rapidamente para trimestre, ano ou intervalo customizado):
- **Indicadores de Resultado (Competência no Período):**
  - **Receita Líquida** (Receita Bruta deduzida de eventuais deduções);
  - **Custos e Despesas Totais** (Operacionais Fixas/Variáveis + Financeiras);
  - **Resultado Operacional Líquido** (`Receita Líquida - Custos e Despesas Totais`, destacando visualmente superávit ou déficit);
  - **Margem Líquida (%)** (`(Resultado Operacional / Receita Líquida) × 100`, tratando graciosamente `Receita Líquida = 0` exibindo `"—"` sem erro de divisão por zero).
- **Indicadores de Liquidez e Posição Atual (4 Saldos):**
  - **Saldo Bancário Consolidado** (soma das contas ativas);
  - **Saldo Reservado** (soma das reservas ativas);
  - **Saldo Comprometido** (obrigações em aberto na janela operacional + faturas correntes de cartão);
  - **Saldo Livre** (`Saldo Bancário - Saldo Reservado - Saldo Comprometido`).
- **Comparação Rápida de Tendência:** Exibição discreta da variação frente ao período anterior equivalente (ex.: `+8,4% vs. mês anterior`) para leitura gerencial imediata.

#### **RF-054 — Evolução Temporal e Distribuição por Categoria / Centro de Custo**
- **RF-054.1 (Série Temporal de Entradas vs. Saídas Realizadas e Projetadas):**
  - O Dashboard deve exibir visualização gráfica e tabular da evolução mensal (ou diária/semanal conforme filtro) comparando **Entradas Realizadas**, **Saídas Realizadas**, **Entradas Projetadas** e **Saídas Projetadas** (bem como a evolução do saldo acumulado), respeitando a neutralidade de transferências e aportes em reservas.
- **RF-054.2 (Distribuição por Categoria e Centro de Custo):**
  - Deve exibir a composição percentual e em valores monetários exatos das receitas e despesas agrupadas por **Categoria / Subcategoria** (permitindo expandir/detalhar subcategorias) e por **Centro de Custo** *(ver Decisão Pendente `PD-02`)*;
  - Ao clicar em qualquer fatia ou linha de categoria/centro de custo, o usuário deve poder navegar diretamente para o detalhamento dos lançamentos/faturas que compõem aquele valor.

#### **RF-055 — Acessibilidade Rápida e Contextualização Sem Atrito**
- O Dashboard deve permitir alternar em 1 clique o período de análise (`Este mês`, `Mês passado`, `Últimos 3 meses`, `Este ano`, `Personalizado`), alternar entre contexto individual e visão consolidada autorizada, e manter atalhos rápidos para registrar movimentação ou abrir os demonstrativos completos (DRE, Fluxo de Caixa, Comparativo Anual).

#### **RF-056 — Alertas Proativos de Saúde Financeira**
O sistema deve consolidar e exibir no Dashboard (de forma sóbria, acionável e nunca bloqueante) alertas proativos sobre riscos financeiros reais detectados:
- **Alertas de Reservas Descobertas:** Reaproveitando os dois níveis já ativos (por conta vinculada e por liquidez consolidada do contexto), com déficit exato;
- **Alertas de Faturas de Cartão:** Faturas `Fechada` prestes a vencer (ex.: nos próximos 5 dias) e faturas `Atrasada`, informando cartão, vencimento e saldo pendente;
- **Alertas de Contas Atrasadas / Vencendo Hoje:** Resumo quantitativo e monetário de obrigações a pagar/receber vencidas ou vencendo nos próximos dias;
- **Alertas de Estouro Orçamentário (`PD-07`):** Comparando o realizado no período com o orçamento planejado no Ciclo Anual (Etapa 3) e/ou teto de Centro de Custo, sinalizando aproximação do limite e estouro efetivo (> 100%) por categoria ou centro de custo;
- **Alerta Antecipado de Risco de Caixa Negativo:** Caso o Fluxo de Caixa Projetado dos próximos 30 dias identifique qualquer dia com saldo bancário projetado abaixo de zero, exibir chamada destacada indicando a data crítica e o valor do menor saldo projetado.

---

### 2.2. DRE Gerencial Operacional — Regime de Competência (`RF-057` a `RF-059`)

#### **RF-057 — Estrutura Multinível Humanizada do DRE Gerencial**
O sistema deve gerar o Demonstrativo do Resultado do Exercício (**DRE Gerencial**) em **Regime de Competência estrito**, estruturado em níveis hierárquicos claros, expansíveis até o nível de categoria/subcategoria e lançamentos de origem, em linguagem simples e intuitiva para empreendedores e famílias:
1. **(+) Receita Bruta Operacional:** Todas as receitas elegíveis agrupadas por categoria/subcategoria de receita;
2. **(-) Deduções sobre Receitas:** Impostos diretos sobre faturamento, taxas/devoluções ou deduções classificadas como dedução *(ver `PD-01`)*;
3. **(=) Receita Líquida:** `Receita Bruta - Deduções`;
4. **(-) Custos e Despesas Operacionais:** Subdivididos quando classificados entre **Custos / Despesas Fixas** e **Custos / Despesas Variáveis** *(ver `PD-01`)*, detalhados por categoria e subcategoria;
5. **(=) Resultado Antes das Despesas Financeiras (EBITDA / Resultado Operacional Bruto Gerencial):** `Receita Líquida - Custos e Despesas Operacionais`; *(ou exibição simples clara `"Resultado antes dos juros e encargos"`)*;
6. **(+/-) Receitas e Despesas Financeiras:** Rendimentos financeiros (se receita financeira) e **Despesas Financeiras** (encargos de rolagem de cartão: juros rotativo, multa, IOF; tarifas bancárias e juros de financiamentos/empréstimos classificados nessa natureza);
7. **(=) Resultado Operacional Líquido (Lucro / Prejuízo ou Superávit / Déficit do Período)** e respectiva **Margem Líquida (%)**.

#### **RF-058 — Regras Estritas de Competência e Anti-Dupla Contagem no DRE**
O motor do DRE deve garantir aderência absoluta às regras financeiras inegociáveis do produto:
- **RF-058.1 (Cartões de Crédito pelo Vencimento da Fatura — Regra PO #6):**
  - Compras à vista, parcelas mensais (`k/N`), ajustes cambiais de compras internacionais, estornos/reembolsos e descontos de antecipação no cartão entram no DRE **obrigatoriamente no mês da data de vencimento (`due_date`) da fatura à qual pertencem** (`dre_eligible = true`), independentemente da data em que o cartão foi passado ou da data em que a fatura foi paga no banco;
  - **Encargos de rolagem parcial** (juros, multa, IOF) entram como **Despesas Financeiras** no mês do vencimento da fatura subsequente;
  - **Proibição estrita de dupla contagem:** O pagamento bancário da fatura (`INVOICE_PAYMENT`) e o principal rolado da fatura anterior (`ROLLOVER_PRINCIPAL`) **jamais** entram no DRE.
- **RF-058.2 (Movimentações Gerais por Data de Competência):**
  - Receitas e despesas em conta/boleto entram no DRE pela **data de competência** (e conciliações bancárias entram **somente** quando classificadas no modo `Operacional`, nunca quando `Patrimonial Neutro`).
  - *(Ver `PD-03` para inclusão comparativa de obrigações `Realizadas` vs. `Confirmadas/Pendentes` vs. `Orçado/Planejado` no período).*
- **RF-058.3 (Exclusões Obrigatórias — Neutralidade Contábil):**
  - Transferências intra-contexto e intercontexto **jamais** entram no DRE;
  - Aportes em reservas e devoluções de reserva ao saldo livre **jamais** entram no DRE (a utilização de reserva para quitar despesa entra exclusivamente pela própria despesa vinculada, uma única vez).

#### **RF-059 — Filtros, Visão Colunar e Rastreabilidade (*Drill-Down*) no DRE**
- **Filtros Suportados:**
  - Competência **Mensal** (mês específico ou visão colunar de 12 meses Jan–Dez + Total Anual), **Trimestral** (`1ºT`, `2ºT`, `3ºT`, `4ºT`) e **Anual** (ou intervalo personalizado de competências);
  - Contexto financeiro individual ou múltiplos contextos consolidados;
  - Filtro por **Categoria / Subcategoria** e por **Centro de Custo** *(conforme `PD-02`)*.
- **Drill-Down Auditável:** Ao clicar em qualquer linha/célula do DRE (ex.: `"Alimentação — Nov/2026"` ou `"Encargos e Juros de Cartão"`), o sistema deve listar exatamente os lançamentos e itens de fatura que compõem aquele somatório, comprovando a transparência do cálculo até o centavo.

---

### 2.3. Fluxo de Caixa Realizado e Projetado — Regime de Caixa (`RF-060` a `RF-062`)

#### **RF-060 — Fluxo de Caixa Realizado (Regime de Caixa Estrito)**
- O sistema deve gerar o Fluxo de Caixa histórico/realizado com base estrita nas **movimentações bancárias efetivas** ocorridas nas contas financeiras (razão bancário derivado, respeitando a data real em que o dinheiro entrou ou saiu da conta):
  - Inclui liquidações de receitas e despesas na data do efetivo pagamento/recebimento, pagamentos de faturas de cartão na data do débito bancário, ajustes de conciliação e transferências intra/intercontexto conforme escopo selecionado (neutras quando ambas as pontas estão dentro do escopo visualizado; entrada ou saída real quando apenas uma conta ou contexto está selecionado);
  - Permite visualizar por **Saldo Inicial do Período**, **Total de Entradas**, **Total de Saídas**, **Geração Líquida de Caixa** e **Saldo Final do Período**, agrupado por dia, semana ou mês.

#### **RF-061 — Fluxo de Caixa Projetado (30, 60, 90, 180 e 365 Dias)**
A partir do **Saldo Bancário Real Atual** das contas ativas do escopo selecionado, o sistema deve projetar a curva diária e periódica de liquidez futura para horizontes selecionáveis de **`30`, `60`, `90`, `180` e `365` dias**, combinando de forma determinística e sem duplicação:
1. **Saldo Inicial Bancário Real Hoje** (soma das contas ativas, permitindo filtrar todas as contas ou apenas contas líquidas);
2. **Obrigações e Recebíveis em Aberto:** Contas a pagar e a receber nos estados `Pendente` e `Parcialmente realizado` (pelo saldo restante a liquidar na data de vencimento) + tratamento transparente de obrigações `Atrasadas` *(ver `PD-04`)*;
3. **Ocorrências Previstas de Recorrências Ativas e Compromissos Limitados:** Lançamentos `Previsto` gerados pelas regras de recorrência e parcelas futuras de financiamentos/contratos nos respectivos dias de vencimento;
4. **Faturas de Cartão de Crédito no Dia do Vencimento:** Para evitar dupla contagem no caixa, as compras individuais do cartão **não** aparecem como saídas diárias avulsas no fluxo de caixa — entra exclusivamente o **saldo a pagar projetado de cada fatura de cartão** (fatura fechada, parcialmente paga, aberta corrente e faturas futuras já com parcelas programadas) exatamente no **dia de vencimento da fatura**;
5. **Projeção Paralela de Reservas / Saldo Livre Futuro (`PD-04`):** Exibição opcional da linha de **Saldo Livre Projetado** considerando o saldo reservado atual e aportes programados futuros (sem contabilizar aporte em reserva como saída de dinheiro do banco!).

#### **RF-062 — Ponto de Equilíbrio de Liquidez e Detecção de Dias com Risco de Saldo Negativo**
- **RF-062.1 (Identificação Automática de Dias Críticos):** O sistema deve varrer toda a série diária do horizonte projetado (`30` a `365` dias) e detectar automaticamente todos os dias em que:
  - O **Saldo Bancário Projetado** ficar negativo (`< 0`), destacando o primeiro dia da ruptura, o menor vale de caixa do período e o total acumulado de dias no vermelho;
  - *(Complementar `PD-04`)* O **Saldo Bancário Líquido Projetado** ficar abaixo do total reservado (risco futuro de `Reserva Descoberta`).
- **RF-062.2 (Ponto de Equilíbrio e Detalhamento por Dia):** O demonstrativo deve informar os indicadores de **Ponto de Equilíbrio de Caixa do Período** (total de entradas necessárias para cobrir saídas programadas no horizonte) e permitir clicar em qualquer dia da projeção para visualizar exatamente quais contas, recorrências, parcelas ou faturas vencem naquela data.

---

### 2.4. Comparativos Anuais e Consolidador Multi-Contexto (`RF-063` a `RF-065`)

#### **RF-063 — Comparativo Anual (Ano a Ano / Multiciclo)**
O sistema deve permitir comparar lado a lado dois ou mais anos/ciclos financeiros (ex.: `2025 vs. 2026`, ou `2026 vs. 2027 Planejado`), apresentando mês a mês (Janeiro a Dezembro) e no total acumulado anual:
- Receita Líquida de cada ano e variação absoluta (`R$`) e percentual (`%`);
- Custos e Despesas Totais de cada ano e variação absoluta e percentual;
- Resultado Operacional Líquido e Margem Líquida (%) de cada ano e variação em pontos percentuais (`p.p.`);
- Tabela analítica expansível por **Categoria / Subcategoria** (e **Centro de Custo**), destacando visualmente as categorias que mais cresceram ou reduziram de um ano para o outro.

#### **RF-064 — Consolidador Multi-Contexto e Conversão Cambial Determinística**
O usuário autorizado deve poder consolidar em uma única visão integrada múltiplos contextos financeiros pertencentes à mesma organização (ex.: `Todas as empresas`, `Pessoal + Família`, ou seleção customizada de contextos):
- **RF-064.1 (Seleção Flexível e Preservação de Origem):** Permite marcar/desmarcar quais contextos compõem o consolidado (limitado estritamente aos contextos aos quais o usuário possui permissão de leitura), mantendo sempre rastreável a contribuição individual de cada contexto sem misturar a titularidade patrimonial das contas.
- **RF-064.2 (Conversão Cambial Transparente):** Permite selecionar a moeda de visualização consolidada (padrão: moeda base da organização), convertendo saldos e demonstrativos de contextos em outras moedas usando as cotações oficiais registradas (`PTAX/BCB` + `Frankfurter`), exibindo claramente a moeda original de cada contexto e a cotação utilizada *(ver `PD-05`)*.

#### **RF-065 — Eliminação de Transferências Internas na Consolidação**
- **Regra Inegociável de Neutralidade Consolidada:** Ao consolidar múltiplos contextos ou contas da mesma organização no Dashboard, no Fluxo de Caixa Consolidado e no DRE Consolidado:
  - Todas as **transferências internas entre contas de um mesmo contexto** e todas as **transferências intercontexto cuja origem e destino pertençam ao conjunto de contextos selecionado na consolidação** devem ser **automaticamente eliminadas** dos totais de Entradas e Saídas Consolidadas, evitando inflar receitas e despesas da organização;
  - Caso apenas um subconjunto de contextos esteja selecionado e ocorra uma transferência entre um contexto incluído e um contexto excluído da seleção, o movimento permanece visível apenas como entrada/saída externa àquele recorte selecionado, com sinalização clara;
  - O consolidador deve exibir explicitamente o montante total de `"Transferências internas eliminadas"` como dado informativo de transparência para conferência do usuário.

---

### 2.5. Exportação Gerencial Determinística e Auditoria (`RF-066` e `RF-067`)

#### **RF-066 — Exportação em CSV Estruturado (Padrão Brasileiro) e Relatório Executivo PDF / Imprimível**
O sistema deve permitir exportar os principais demonstrativos (`DRE Gerencial`, `Fluxo de Caixa Realizado e Projetado`, `Comparativo Anual YoY` e `Consolidação Multi-Contexto`), respeitando exatamente os filtros ativos no momento da solicitação:
- **RF-066.1 (Exportação CSV Estruturado):**
  - Gera arquivo `.csv` estruturado contendo cabeçalho descritivo do recorte (Organização, Contexto(s), Período, Moeda, Data/Hora de geração) e colunas claras sem códigos técnicos;
  - Valores monetários exatos convertidos a partir das subunidades inteiras (`BigInt`) formatados em **padrão decimal brasileiro** (ex.: `R$ 1.234,56` ou `-R$ 450,00`, sem abreviações tipo `1,2k` e sem perda de centavos) *(ver `PD-06` para detalhes de separador CSV)*;
  - Proteção obrigatória contra injeção de fórmulas em planilhas (*CSV Formula Injection*) em campos textuais digitados pelo usuário.
- **RF-066.2 (Relatório Executivo PDF / Impressão Limpa):**
  - Gera visualização e arquivo/impressão de **Relatório Executivo limpo (*Print-Ready* / PDF)** mantendo a estética editorial sóbria do produto: cabeçalho institucional completo, resumo de KPIs, tabelas formatadas com alinhamento tabular numérico, quebras de página coerentes, rodapé de paginação e omissão integral de barras laterais, menus ou botões interativos de navegação.

#### **RF-067 — Trilha de Auditoria das Exportações Gerenciais**
- Toda ação de exportação (download de arquivo CSV ou geração de relatório executivo PDF/imprimível) deve gravar registro obrigatório na trilha de auditoria append-only (`audit_logs`), registrando usuário ator, organização, contexto(s) envolvido(s), tipo de demonstrativo, formato (`CSV` ou `PDF`), moeda, período/filtros aplicados e data/hora UTC exata.

---

### 2.6. Requisitos Transversais: Permissões, Segurança e Linguagem Humana (`RF-073`)

- **RF-073 (Autorização Granular por Contexto e Linguagem 100% Humana — Continuidade de `RF-068`..`RF-072`):**
  - **Permissões:**
    - A consulta aos demonstrativos e ao Dashboard exige permissão de leitura de relatórios (`report:read`) nos respectivos contextos; no **Consolidador Multi-Contexto**, o usuário só pode visualizar e consolidar contextos onde possui autorização explícita (`report:read`), impedindo qualquer agregação implícita de contextos restritos;
    - A exportação de relatórios CSV e PDF/impressão exige permissão específica de exportação (`report:export`) nos contextos incluídos (presente por padrão em `Proprietário`, `Gestor Financeiro` e `Visualizador/Auditor`, e negada a `Operador` salvo concessão customizada explícita).
  - **Linguagem 100% Humana:** Todos os títulos do DRE, linhas do Fluxo de Caixa, alertas de saúde financeira, cabeçalhos dos arquivos CSV/PDF, explicações de eliminações internas e mensagens de validação ou permissão negada devem utilizar exclusivamente linguagem natural em português clara ao empreendedor, proibindo códigos técnicos internos, enums crus, nomes de tabelas ou identificadores UUID na experiência visual ou nos relatórios exportados.

---

## 3. Requisitos Não Funcionais (RNF)

### 3.1. Segurança, Isolamento Multi-Tenant e Auditoria
- **RNF-040 (Isolamento Multi-Tenant e Autorização Estrita por Contexto):** Todas as agregações de Dashboard, DRE, Fluxo de Caixa, Comparativos YoY, Consolidador Multi-Contexto e Exportações devem respeitar o isolamento por organização (`RLS fail-closed`) e filtrar rigorosamente pelos contextos autorizados ao usuário autenticado; tentativas de incluir identificadores de contextos de outra organização ou contextos sem permissão na mesma organização (IDOR) devem ser rejeitadas e auditadas.
- **RNF-041 (Proteção de Exportações e Não-Repúdio):** Registros de exportação na trilha de auditoria são imutáveis (`append-only`), e arquivos CSV gerados devem sanitizar valores iniciados por caracteres especiais executáveis (`=`, `+`, `-` isolado como fórmula, `@`, tabulação) prevenindo execução de macros/fórmulas ao abrir no Excel.

### 3.2. Integridade Financeira, Precisão Monetária e Consistência
- **RNF-042 (Precisão Monetária Absoluta em Agregações e Taxas):** Todos os somatórios de DRE, margens líquidas percentuais, projeções diárias de caixa até 365 dias, conversões cambiais multi-contexto e formatações em CSV/PDF devem operar exclusivamente sobre subunidades inteiras mínimas (`BigInt` / centavos `ISO-4217`) e aritmética decimal determinística, proibindo ponto flutuante binário em qualquer etapa.
- **RNF-043 (Reconciliação Matemática Entre Módulos):** A soma detalhada do drill-down de qualquer linha do DRE ou dia do Fluxo de Caixa deve bater **ao centavo** com os totais exibidos no Dashboard, no Extrato, nas Reservas e nas Faturas de Cartão, garantindo fonte única de verdade.
- **RNF-044 (Fidelidade de Datas Civis):** Todas as janelas de competência (`AAAA-MM`), vencimentos de faturas, datas de movimentação bancária e horizontes diários (`30` a `365` dias) devem operar estritamente como datas civis no fuso de referência do contexto sem deslocamentos de dia por UTC.

### 3.3. Desempenho, Usabilidade e Acessibilidade
- **RNF-045 (Desempenho em Consultas Analíticas e Projeções Longas):** Consultas ao Dashboard Executivo, DRE anual em 12 colunas, Fluxo de Caixa Projetado de 365 dias, Comparativo YoY e Consolidador Multi-Contexto devem responder com fluidez (meta p95 < 1,5 s para volumes típicos multi-ano de uma organização), bem como exportações CSV/PDF em tempo ágil (< 3 s).
- **RNF-046 (Design Editorial Financeiro, Clareza e Acessibilidade):** Seguindo o padrão *Precision Ledger Editorial*, gráficos devem ser estritamente informativos e funcionais (sem poluição decorativa, gradientes excessivos ou neon), tabelas financeiras devem utilizar tipografia tabular alinhada à direita com hierarquia clara entre subtotais e totais, cores semânticas consistentes (verde para receitas/superávit, carmesim contido para despesas/déficit, ardósia neutra para transferências eliminadas e âmbar para alertas preventivos), responsividade desktop/mobile e contraste WCAG adequado.

---

## 4. Matriz de Rastreabilidade das Regras Inegociáveis na Etapa 6

| # | Regra Inegociável (`PROMPT.md` / `Especificação` / PO) | Requisitos Relacionados | Critérios Gherkin |
| :---: | :--- | :--- | :--- |
| 1 | Dashboard Executivo em tempo real com KPIs, evolução, distribuição e alertas proativos | `RF-053`, `RF-054`, `RF-055`, `RF-056` | Cenário 01, Cenário 06 |
| 2 | DRE Gerencial por competência multinível legível sem jargões herméticos | `RF-057`, `RF-059`, `RNF-042` | Cenário 02 |
| 3 | Cartão no DRE pelo vencimento da fatura (`due_date`), encargos como despesa financeira, pagamento e principal rolado neutros | `RF-058` (`RF-058.1`) | Cenário 03 |
| 4 | Transferências e aportes em reservas neutros no DRE; apenas conciliação operacional entra no DRE | `RF-058` (`RF-058.3`) | Cenário 04 |
| 5 | Fluxo de Caixa Realizado e Projetado (30–365 dias) unindo banco, recorrências, compromissos e faturas no vencimento | `RF-060`, `RF-061`, `RNF-044` | Cenário 05 |
| 6 | Detecção automática de dias com risco de saldo negativo e alertas proativos de saúde financeira | `RF-056`, `RF-062` | Cenário 06 |
| 7 | Comparativo Anual (YoY) mês a mês com variação absoluta e percentual | `RF-063` | Cenário 07 |
| 8 | Consolidador Multi-Contexto com conversão cambial e eliminação automática de transferências internas | `RF-064`, `RF-065`, `RNF-042` | Cenário 08 |
| 9 | Exportação determinística CSV brasileiro (`R$ 1.234,56`) e PDF limpo com trilha de auditoria | `RF-066`, `RF-067`, `RNF-041` | Cenário 09 |
| 10 | Isolamento multi-tenant, autorização por contexto/exportação e linguagem 100% humana | `RF-073`, `RNF-040` | Cenário 10 |

---

## 5. Premissas, Restrições, Dependências e Fora de Escopo

### 5.1. Premissas
- Todas as fontes transacionais das Etapas 1 a 5 (contas, razão bancário, movimentações, conciliações, recorrências, compromissos, ciclos anuais, reservas, cartões/faturas e cotações cambiais PTAX/Frankfurter) já estão operacionais e alimentam os demonstrativos da Etapa 6 em tempo real.
- O usuário possui contextos financeiros ativos configurados (podendo operar com apenas 1 contexto pessoal ou vários contextos empresariais/familiares simultâneos).
- A geração de PDF/relatório executivo limpo visa impressão direta pelo navegador ou download formatado limpo para compartilhamento executivo, mantendo integridade visual e numérica.

### 5.2. Restrições de Negócio
- **Separação Estrita Caixa vs. Competência:** O sistema jamais deve misturar movimentações puramente de caixa (transferências, liquidação do boleto da fatura, aporte em reserva) como receitas/despesas do DRE, nem omitir a saída bancária real do pagamento da fatura no Fluxo de Caixa.
- **Eliminação Consistente na Consolidação:** Transferências internas entre contas e contextos pertencentes ao recorte consolidado devem ser sempre neutralizadas nos totais consolidados, preservando porém sua visibilidade quando analisado apenas o fluxo de um contexto individual.
- **Zero Distorção Cambial e Zero Ponto Flutuante:** Toda consolidação multimoeda deve operar com subunidades inteiras (`BigInt`) e registrar explicitamente a cotação de referência utilizada.

### 5.3. Dependências com Outras Etapas
- **Etapas 1 a 5 (Concluídas — Dependências atendidas):** Todo o núcleo contábil, planejamento, reservas, cartões de crédito e permissões (`report:read`, `report:export`).
- **Etapa 7 (Futura — Administração Comercial SaaS):** Gestão de planos comerciais, cobranças de assinatura, limites por plano e monitoramento administrativo da plataforma SaaS permanecem fora desta etapa financeira.

### 5.4. Explicitamente Fora de Escopo na Etapa 6
- Escrituração contábil/fiscal oficial brasileira (SPED Contábil/Fiscal, Balanço Patrimonial contábil formal com débito/crédito societário, emissão de NF-e/NFS-e ou apuração automática de guias DARF/DAS).
- Envio automático agendado de relatórios por e-mail ou conectores de BI externos (Power BI / Looker) nesta etapa.
- Recursos comerciais do SaaS (planos, checkout, assinaturas, painel superadmin da plataforma — Etapa 7).

---

## 6. Critérios de Aceitação (Gherkin)

### Cenário 01 — Dashboard Executivo em Tempo Real com KPIs, Evolução e Distribuição
```gherkin
Cenário: Dashboard executivo calcula corretamente indicadores de resultado, margem e 4 saldos do contexto
Dado que o contexto "Empresa Alfa" possui em novembro/2026:
  | Origem | Tipo | Competência / Vencimento | Valor | Situação |
  | Honorários e Serviços | Receita Bruta | 2026-11-10 | R$ 10.000,00 | Realizado |
  | Dedução Simples Nacional | Dedução | 2026-11-15 | R$ 600,00 | Realizado |
  | Folha e Aluguel | Despesa Fixa | 2026-11-05 | R$ 4.000,00 | Realizado |
  | Fornecedores / Cartão | Despesa Variável (Fatura venc. nov) | 2026-11-20 | R$ 2.000,00 | Realizado / Fatura Paga |
  | Encargos Bancários | Despesa Financeira | 2026-11-25 | R$ 150,00 | Realizado |
E o contexto possui Saldo Bancário Real de R$ 15.000,00, Saldo Reservado de R$ 4.000,00 e Saldo Comprometido de R$ 1.000,00
Quando o Proprietário acessa o Dashboard Executivo de novembro/2026 da "Empresa Alfa"
Então o painel deve exibir Receita Líquida de R$ 9.400,00 (R$ 10.000,00 - R$ 600,00)
E deve exibir Custos e Despesas Totais de R$ 6.150,00 e Resultado Operacional Líquido de +R$ 3.250,00
E a Margem Líquida calculada deve ser exatamente 34,57%
E os 4 Saldos exibidos devem ser Bancário R$ 15.000,00, Reservado R$ 4.000,00, Comprometido R$ 1.000,00 e Saldo Livre R$ 10.000,00
E a distribuição percentual por Categoria deve somar exatamente 100,00% das despesas listadas
```

### Cenário 02 — DRE Gerencial Operacional Multinível (Regime de Competência)
```gherkin
Cenário: DRE Gerencial apresenta estrutura multinível legível com drill-down auditável por competência
Dado que no 4º trimestre de 2026 o contexto "Empresa Alfa" registrou R$ 30.000,00 de Receita Bruta, R$ 1.800,00 de Deduções sobre Receita, R$ 12.000,00 de Despesas Fixas, R$ 5.200,00 de Despesas Variáveis e R$ 400,00 de Despesas Financeiras
Quando o Gestor Financeiro consulta o DRE Gerencial com filtro "Trimestral (4ºT/2026)"
Então o DRE deve exibir na sequência clara:
  | Linha do DRE | Valor |
  | Receita Bruta | R$ 30.000,00 |
  | (-) Deduções | -R$ 1.800,00 |
  | (=) Receita Líquida | R$ 28.200,00 |
  | (-) Custos e Despesas Operacionais (Fixas + Variáveis) | -R$ 17.200,00 |
  | (-) Despesas Financeiras | -R$ 400,00 |
  | (=) Resultado Operacional Líquido | R$ 10.600,00 |
Quando o Gestor clica na linha de "Despesas Financeiras" para detalhamento (drill-down)
Então o sistema deve listar exatamente os lançamentos e encargos de cartão que somam R$ 400,00 no trimestre
```

### Cenário 03 — Regra Estrita de Cartão de Crédito no DRE (Vencimento da Fatura e Zero Duplicidade)
```gherkin
Cenário: DRE reconhece compras de cartão no vencimento da fatura, encargos de rolagem como despesa financeira e ignora pagamento/principal rolado
Dado que o "Cartão Corporativo" vence todo dia 05 do mês seguinte ao fechamento (dia 20)
E uma compra de R$ 1.000,00 em "Equipamentos" foi realizada em "2026-01-25" (fatura fechada em 20/02/2026 com vencimento em "2026-03-05")
E em "2026-03-05" foi pago parcialmente R$ 600,00 pela Conta Corrente e rolados R$ 400,00 para a fatura de "2026-04-05" com acréscimo de R$ 48,00 em juros e encargos de rolagem
Quando o Gestor consulta o DRE mensal de janeiro, fevereiro, março e abril/2026
Então em janeiro e fevereiro/2026 o impacto da compra no DRE deve ser R$ 0,00
E em março/2026 o DRE deve contabilizar exatamente R$ 1.000,00 em "Equipamentos" (mês do vencimento da fatura), sem somar os R$ 600,00 do pagamento bancário da fatura
E em abril/2026 o DRE deve contabilizar exatamente R$ 48,00 em "Despesas Financeiras — Encargos e Juros de Cartão", ignorando completamente o principal rolado de R$ 400,00
```

### Cenário 04 — Neutralidade Contábil de Transferências, Reservas e Conciliação Patrimonial no DRE
```gherkin
Cenário: Transferências, aportes em reservas e conciliação patrimonial neutra não distorcem o DRE
Dado que no mês de novembro/2026 o contexto "Pessoal" possui apenas uma receita salarial de R$ 6.000,00 e uma despesa de moradia de R$ 2.000,00
Quando ocorrem no mesmo mês: uma transferência de R$ 1.500,00 para outra conta, um aporte virtual de R$ 1.000,00 na reserva "Viagem" e um ajuste de conciliação patrimonial neutro de -R$ 50,00
E ocorre também um ajuste de conciliação operacional de -R$ 30,00 referente a tarifa bancária não lançada
Quando o usuário consulta o DRE de novembro/2026
Então o DRE deve contabilizar exclusivamente R$ 6.000,00 em receitas e R$ 2.030,00 em despesas (Moradia R$ 2.000,00 + Ajuste Operacional R$ 30,00)
E as transferências, o aporte em reserva e o ajuste patrimonial neutro devem permanecer 100% excluídos do resultado do DRE
```

### Cenário 05 — Fluxo de Caixa Realizado e Projetado (30 a 365 Dias) Combinando Todas as Fontes
```gherkin
Cenário: Fluxo de Caixa Projetado combina saldo bancário real, obrigações, recorrências e faturas no dia do vencimento
Dado que hoje é "2026-11-30" e o contexto "Empresa Alfa" possui Saldo Bancário Real atual de R$ 10.000,00
E existem no horizonte dos próximos 30 dias (até "2026-12-30"):
  | Evento | Data Prevista / Vencimento | Valor |
  | Recebimento de cliente pendente | 2026-12-05 | +R$ 4.000,00 |
  | Fatura do Cartão Corporativo (compras já lançadas no ciclo) | 2026-12-10 | -R$ 2.500,00 |
  | Recorrência mensal de Aluguel (Previsto) | 2026-12-15 | -R$ 3.000,00 |
  | Parcela 4/12 do Financiamento (Compromisso Limitado) | 2026-12-20 | -R$ 1.500,00 |
Quando o Gestor consulta o Fluxo de Caixa Projetado para o horizonte de 30 dias
Então o saldo projetado ao final de "2026-12-05" deve ser R$ 14.000,00
E no dia "2026-12-10" deve deduzir uma única vez os R$ 2.500,00 da fatura no vencimento (saldo R$ 11.500,00), sem descontar compras avulsas do cartão fora do vencimento
E o saldo projetado final após "2026-12-20" e em "2026-12-30" deve ser exatamente R$ 7.000,00
E o mesmo motor deve projetar os horizontes de 60, 90, 180 e 365 dias combinando parcelas futuras e recorrências ativas
```

### Cenário 06 — Detecção de Risco de Saldo Negativo e Alertas Proativos de Saúde Financeira
```gherkin
Cenário: Sistema detecta dias com risco de saldo negativo futuro e emite alertas acionáveis no Dashboard
Dado que hoje é "2026-11-30" com Saldo Bancário Real de R$ 2.000,00 e Saldo Reservado de R$ 1.500,00
E existe uma fatura fechada vencendo em "2026-12-05" de R$ 2.800,00 e um recebimento previsto apenas para "2026-12-12" de R$ 5.000,00
E a categoria "Marketing" planejada em R$ 1.000,00/mês no ciclo anual já realizou R$ 1.180,00 em novembro/2026
Quando o usuário abre o Fluxo de Caixa Projetado (30 dias) e o Dashboard Executivo
Então o sistema deve detectar que entre "2026-12-05" e "2026-12-11" o Saldo Bancário Projetado ficará negativo em -R$ 800,00 (recuperando-se em 12/12 para +R$ 4.200,00)
E o painel de alertas proativos deve exibir:
  1. Alerta de Risco de Caixa Negativo apontando "2026-12-05" (-R$ 800,00);
  2. Alerta de Fatura Prestes a Vencer ("2026-12-05", R$ 2.800,00);
  3. Alerta de Estouro Orçamentário na categoria "Marketing" (118,00% do orçado: +R$ 180,00 acima).
```

### Cenário 07 — Comparativo Anual (YoY) Mês a Mês
```gherkin
Cenário: Comparativo Ano a Ano exibe variação mensal e anual entre dois ciclos sem perda histórica
Dado que o contexto "Empresa Alfa" possui no ciclo fechado 2025 Receita Líquida total de R$ 120.000,00, Despesas de R$ 90.000,00 e Resultado de R$ 30.000,00 (Margem 25,00%)
E no ciclo ativo 2026 acumula Receita Líquida de R$ 150.000,00, Despesas de R$ 105.000,00 e Resultado de R$ 45.000,00 (Margem 30,00%)
Quando o Gestor acessa o Comparativo Anual selecionando "2025 vs. 2026"
Então o sistema deve exibir mês a mês (Jan a Dez) e no consolidado anual as colunas lado a lado de ambos os anos
E deve indicar variação de Receita Líquida de +R$ 30.000,00 (+25,00%), Despesas de +R$ 15.000,00 (+16,67%), Resultado de +R$ 15.000,00 (+50,00%) e ganho de margem de +5,00 pontos percentuais
```

### Cenário 08 — Consolidador Multi-Contexto com Conversão Cambial e Eliminação de Transferências Internas
```gherkin
Cenário: Consolidador converte moedas para moeda alvo e elimina transferências intercontexto sem inflar receitas/despesas
Dado que a organização possui moeda base "BRL" e os seguintes contextos ativos em novembro/2026:
  | Contexto | Moeda | Saldo Bancário | Receitas | Despesas |
  | Empresa Brasil | BRL | R$ 20.000,00 | R$ 30.000,00 | R$ 15.000,00 |
  | Consultoria Global | USD | US$ 2.000,00 | US$ 1.000,00 | US$ 200,00 |
  | Pessoal | BRL | R$ 5.000,00 | R$ 0,00 | R$ 3.000,00 |
E a cotação oficial vigente na data é 1 USD = 5,00 BRL
E em novembro/2026 houve uma transferência intercontexto de R$ 4.000,00 da "Empresa Brasil" para o contexto "Pessoal" (já incluída nos saldos finais acima)
Quando o Proprietário abre o Consolidador Multi-Contexto selecionando os 3 contextos em "BRL"
Então o Saldo Bancário Consolidado deve ser exatamente R$ 35.000,00 (R$ 20.000,00 + R$ 10.000,00 convertidos de USD + R$ 5.000,00)
E as Receitas Consolidadas devem somar exatamente R$ 35.000,00 (R$ 30.000,00 + R$ 5.000,00 de USD) e as Despesas Consolidadas R$ 19.000,00 (R$ 15.000,00 + R$ 1.000,00 de USD + R$ 3.000,00)
E os R$ 4.000,00 da transferência intercontexto entre "Empresa Brasil" e "Pessoal" não devem ser contabilizados como receita nem despesa consolidada, sendo destacados em linha informativa de "Transferências internas eliminadas: R$ 4.000,00"
```

### Cenário 09 — Exportação Gerencial Determinística (CSV Brasileiro e PDF Limpo) com Auditoria
```gherkin
Cenário: Exportação do DRE gera CSV em padrão decimal brasileiro, PDF executivo limpo e grava trilha de auditoria
Dado que o usuário "Ana" (papel "Visualizador" com permissão de exportação) está visualizando o DRE de novembro/2026 da "Empresa Alfa" com Resultado Operacional de R$ 1.234,56
Quando "Ana" solicita exportar o demonstrativo em formato "CSV"
Então o arquivo gerado deve conter os cabeçalhos legíveis em português, os valores formatados exatamente no padrão decimal brasileiro (ex.: "1.234,56" ou "R$ 1.234,56" sem ponto flutuante nem abreviação) e proteção contra fórmulas em campos textuais
Quando "Ana" solicita gerar a versão executiva para impressão / "PDF"
Então o sistema deve renderizar layout executivo limpo sem menus laterais, contendo identificação da organização, contexto, período, moeda, data/hora de emissão e totais alinhados
E ambas as exportações devem registrar eventos na trilha imutável de auditoria identificando "Ana", formato, demonstrativo e filtros aplicados
```

### Cenário 10 — Isolamento Multi-Tenant, Autorização Granular e Linguagem 100% Humana
```gherkin
Cenário: Bloqueio de acesso cruzado entre organizações, respeito a contextos permitidos na consolidação e restrição de exportação ao Operador
Dado que existem duas organizações isoladas "Organização Alfa" e "Organização Beta"
E "Rafael" pertence exclusivamente à "Organização Alfa" com papel "Operador" no contexto "Empresa Alfa" (sem acesso ao contexto "Pessoal Alfa" e sem permissão de exportação)
Quando "Rafael" tenta consultar o DRE ou Fluxo de Caixa de um contexto da "Organização Beta" ou incluir o identificador de "Pessoal Alfa" no Consolidador
Então o sistema deve bloquear o acesso sem retornar nenhum dado da "Organização Beta" nem de "Pessoal Alfa" e registrar a tentativa anômala em auditoria
Quando "Rafael" tenta exportar o Fluxo de Caixa da "Empresa Alfa" em CSV ou PDF
Então o sistema deve negar a exportação por ausência de permissão apropriada, exibindo mensagem em português claro e humano sem expor códigos técnicos, UUIDs ou enums crus
```

---

## 7. Decisões Pendentes para o Product Owner (`pending_decisions`)

Para que o Solution Architect possa modelar os demonstrativos, filtros e agregações da Etapa 6 com total aderência às expectativas do negócio sem criar burocracia excessiva para o usuário, submetemos **7 Decisões de Produto** para validação do PO:

1. **PD-01 (Etapa 6) — Classificação Gerencial de Categorias na Estrutura de DRE (`RF-057`):**
   - *Contexto:* Hoje as categorias possuem apenas natureza (`Receita` ou `Despesa`). O DRE estruturado separa `Receita Bruta`, `Deduções`, `Despesas Operacionais Fixas vs. Variáveis` e `Despesas Financeiras`.
   - *Opções:*
     - **(A — Recomendada):** Adicionar às categorias um atributo gerencial **opcional com padrão automático inteligente** (toda `Receita` inicia como `Receita Bruta`, toda `Despesa` inicia como `Despesa Operacional Variável` — ou `Fixa` se associada a contrato — e `Encargos e Juros de Cartão` já vem pré-classificada como `Despesa Financeira`). Quem quiser detalhar impostos sobre vendas em `Deduções` ou separar `Fixas` de `Variáveis` pode ajustar na categoria sem travar lançamentos cotidianos.
     - **(B):** Não alterar cadastro de categorias; agrupar todas as receitas em bloco único e todas as despesas por categoria plana (separando apenas encargos de cartão como Despesas Financeiras).

2. **PD-02 (Etapa 6) — Modelagem de "Centro de Custo" no Produto (`RF-054`, `RF-059`):**
   - *Contexto:* A demanda solicita distribuição, filtro e alerta de estouro orçamentário por *Categoria e Centro de Custo*, enquanto o sistema atual possui `Contextos Financeiros` e `Categorias/Subcategorias`.
   - *Opções:*
     - **(A — Recomendada):** Criar o cadastro simples e **100% opcional de Centros de Custo por Contexto** (ex.: `Administrativo`, `Comercial`, `Projeto Obra`, `Família/Dependente`) com meta orçamentária mensal opcional. O campo é facultativo nos lançamentos rápidos (zero burocracia para quem não usa), mas habilita filtros, distribuição no Dashboard, DRE por Centro de Custo e alerta de estouro quando utilizado.
     - **(B):** Utilizar os próprios **Contextos Financeiros** e **Categorias Principais** como equivalentes a Centros de Custo, evitando introduzir uma nova dimensão de cadastro.

3. **PD-03 (Etapa 6) — Tratamento de Obrigações `Pendentes`/`Atrasadas` vs. `Previstas` no DRE Gerencial (`RF-057`, `RF-058`):**
   - *Contexto:* Em um mês em curso (ex.: 20/11), há contas do mês já pagas (`Realizado`), contas já emitidas aguardando pagamento (`Pendente`/`Atrasada`), faturas de cartão fechadas/abertas do mês e itens orçados (`Previsto`).
   - *Opções:*
     - **(A — Recomendada):** Exibir no DRE, lado a lado (ou com alternância instantânea), a visão de **Competência Efetiva (itens `Realizados` + obrigações confirmadas `Pendentes`/`Atrasadas` e faturas cujo vencimento é no período)** comparada à coluna de **Planejado no Ciclo Anual**, com opção rápida *"Mostrar somente já liquidado"* para quem desejar conferir apenas o efetivamente pago.
     - **(B):** Contabilizar no DRE apenas itens já `Realizados` (liquidados) somados às faturas de cartão do vencimento, deixando demais obrigações `Pendentes` fora do DRE até serem pagas.

4. **PD-04 (Etapa 6) — Contas `Atrasadas` e `Saldo Livre Projetado` no Fluxo de Caixa de 30–365 Dias (`RF-061`, `RF-062`):**
   - *Contexto:* Contas vencidas anteriormente a hoje e ainda não pagas (`Atrasadas`) impactam a necessidade imediata de caixa, e aportes em reservas afetam o dinheiro livre futuro mesmo sem sair do banco.
   - *Opções:*
     - **(A — Recomendada):** (1) Na projeção de caixa a partir de hoje, deduzir automaticamente as obrigações `Atrasadas` logo no **Dia 0 (Hoje)** (oferecendo opção de filtro para simular sem atrasados); e (2) Exibir a curva principal de **Saldo Bancário Projetado** juntamente com a linha tracejada opcional de **Saldo Livre Projetado** (descontando reservas e aportes planejados), alertando dias de caixa negativo e dias de possível Reserva Descoberta futura.
     - **(B):** Projetar apenas compromissos de hoje em diante na curva do Saldo Bancário (exibindo atrasados apenas em badge separado e sem curva complementar de Saldo Livre Projetado).

5. **PD-05 (Etapa 6) — Taxa Cambial Aplicada em Consolidações Históricas Multimoeda (`RF-063`, `RF-064`):**
   - *Contexto:* Ao consolidar múltiplos contextos com moedas distintas (ex.: BRL e USD) no Consolidador e no Comparativo Ano a Ano (`YoY`):
   - *Opções:*
     - **(A — Recomendada):** Converter saldos patrimoniais pela **cotação oficial da data de referência selecionada (`asOfDate`)**, e converter fluxos de receita/despesa de meses passados pela **cotação histórica do respectivo período** (preservando a estabilidade de fechamentos anteriores), oferecendo um seletor opcional *"Comparar a câmbio constante de hoje"* para análises sem ruído cambial.
     - **(B):** Converter tanto saldos quanto todos os meses históricos sempre pela cotação vigente na data de hoje.

6. **PD-06 (Etapa 6) — Padrão Técnico-Visual de Exportação CSV para Excel Brasileiro (`RF-066`):**
   - *Contexto:* A exportação CSV deve apresentar valores monetários no padrão decimal brasileiro (`R$ 1.234,56`) sem confusão visual.
   - *Opções:*
     - **(A — Recomendada):** Exportar CSV com codificação UTF-8 BOM (evita erros de acento ao clicar duas vezes no Excel em Windows/Mac PT-BR), **separador ponto e vírgula (`;`)**, colunas de valor formatadas em padrão decimal brasileiro (`R$ 1.234,56` ou `1.234,56` com coluna `Moeda` explícita) e proteção contra injeção de fórmulas.
     - **(B):** Exportar CSV com separador vírgula (`,`) padrão internacional colocando todas as células monetárias entre aspas (`"R$ 1.234,56"`).

7. **PD-07 (Etapa 6) — Limiares dos Alertas Proativos de Estouro Orçamentário (`RF-056`):**
   - *Contexto:* O Dashboard deve alertar proativamente sobre estouros de orçamento por categoria e centro de custo.
   - *Opções:*
     - **(A — Recomendada):** Emitir alerta preventivo discreto em **âmbar quando o realizado atingir 85% ou mais** do orçamento previsto no mês/ciclo (ou teto do centro de custo) e alerta destacado em **vermelho quando ultrapassar 100%** (estouro efetivo), sempre não-bloqueante.
     - **(B):** Emitir alerta apenas quando ultrapassar efetivamente 100% do orçamento previsto.

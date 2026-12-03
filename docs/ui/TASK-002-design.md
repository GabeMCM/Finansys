---
task_id: "TASK-002"
status: "WAITING_APPROVAL"
agent: "frontend-engineer"
skill: "design-craft"
design_direction: "Precision Ledger Editorial — Extensão Etapa 3 (Planejamento Financeiro)"
related_documents:
  - "docs/product/TASK-002-requirements.md"
  - "docs/architecture/TASK-002-architecture.md"
  - "docs/decisions/TASK-002-adr.md"
  - "docs/ui/TASK-001-design.md"
  - ".tasks/active/TASK-002.md"
---

# Proposta de Direção Visual e Arquitetura de Interface — Etapa 3 (Planejamento Financeiro)

> **Estado:** Aguardando aprovação explícita do Product Owner (`WAITING_APPROVAL`) antes de iniciar a codificação em `apps/web/src/features/planning/`.

---

## 1. Sumário Executivo e Continuidade Estética

Esta especificação estende a direção visual **`Precision Ledger Editorial`** estabelecida em [TASK-001-design.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/ui/TASK-001-design.md) e materializada em [tokens.css](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/styles/tokens.css) para suportar integralmente o módulo de **Planejamento Financeiro (Etapa 3)**:

1. **Gestão de Recorrências** (`RF-022` a `RF-026`, `PD-01`, `PD-02`, `PD-03`, `PD-06`, `PD-07`);
2. **Painel de Ciclos Anuais e Planejamento Orçamentário de 12 Meses** (`RF-027`, `RF-028`, `PD-04`);
3. **Fluxo Guiado de Fechamento Anual e Revisão Explicável** (`RF-029`, `RF-030`, `RF-031`, `PD-05`);
4. **Compromissos Limitados — Financiamentos, Contratos, Quitação e Renegociação** (`RF-032`, `RF-033`);
5. **Projeções Consolidadas e Simulador *What-If* Isolado** (`RF-034`, `RF-035`, `PD-08`);
6. **Ativação do Grupo `PLANEJAMENTO` na Sidebar do [AppShell.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/layout/AppShell.tsx)** mantendo ocultos os módulos futuros das Etapas 4, 5 e 6 (continuidade da Decisão 4 do PO).

### 1.1. Princípios Estéticos Específicos da Etapa 3

- **Zero Ruído Decorativo:** Nenhuma superfície neon, nenhum gradiente decorativo, nenhuma sombra pesada e zero proliferação de cards empilhados. Matrizes anuais, cronogramas de parcelas e comparativos utilizam tabelas estruturais alinhadas por `hairlines` `1px` e dígitos monoespaçados/tabulares (`tabular-nums lining-nums`).
- **Separação Ontológica Clara Entre Estados do Dinheiro:** O usuário jamais pode confundir:
  - **Realizado** (fato bancário ocorrido) vs. **Pendente** (comprometido na janela operacional atual) vs. **Previsto** (planejamento futuro ainda fora da janela de comprometimento, conforme `PD-03`);
  - **Reserva Planejada Informativa** (`PD-04`) vs. **Despesa Orçamentária de DRE**;
  - **Planejamento Oficial** vs. **Cenário Simulado (*What-If*)**;
  - **Ciclo Ativo** vs. **Ciclo Fechado com Retrato Histórico Protegido**.
- **Explicabilidade Matemática Antes da Ação:** Políticas de calendário sem deriva (dias 29/30/31 e fins de semana), centavo residual na 1ª parcela, médias de desvio recorrente ($\ge 10\%$) e justificativas das sugestões anuais são exibidas em português claro, sem esconder fórmulas em tooltips obscuros.
- **Diretriz Inegociável de Linguagem 100% Humana (`RF-068`):** A interface nunca exibe status HTTP (`422`, `403`, `409`), códigos técnicos de erro (`CLOSED_CYCLE_MODIFICATION_DENIED`, `RECURRENCE_IMMUTABLE_HISTORY`), identificadores UUID brutos, nomes de variáveis em `camelCase` ou enums em inglês (`ONLY_THIS`, `THIS_AND_FUTURE`, `BIWEEKLY_14D`, `PLANNED_RESERVE`). Todo aviso, etiqueta, erro e histórico de auditoria é apresentado em linguagem financeira natural em português.

---

## 2. Extensão do Design System e Linguagem Humana

### 2.1. Reaproveitamento da Base e Novos Tokens da Etapa 3

A Etapa 3 preserva 100% das superfícies (`--bg-canvas: #f7f7f5`, `--bg-surface: #ffffff`, `--accent-primary: #164e63`) e tipografia (`Inter` + `JetBrains Mono` em `tabular-nums`) de [tokens.css](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/styles/tokens.css), adicionando apenas tokens discretos para distinguir o **Ambiente Simulado (*What-If*)** das colunas oficiais:

| Token CSS | Light Mode | Dark Mode | Contraste Verificado (WCAG 2.1 AA+) | Finalidade na Etapa 3 |
| :--- | :--- | :--- | :--- | :--- |
| `--sim-surface` | `#f4f6fa` | `#151c26` | Fundo frio distinto do papel mineral `#f7f7f5` / `#15191e` | Colunas e cartões do cenário simulado (*What-If*) |
| `--sim-ink` | `#334866` | `#8ca8cc` | `8.59:1` (Light) / `7.01:1` (Dark) sobre `--sim-surface` | Valores e cabeçalhos rotulados como `Simulado` |
| `--sim-border` | `#5c7394` | `#597294` | `4.48:1` (Light) / `3.47:1` (Dark) para bordas tracejadas | Borda `1px dashed var(--sim-border)` identificando área hipotética |

> Todos os demais estados continuam usando os pares já verificados de [tokens.css](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/styles/tokens.css): `--semantic-income` (`5.98:1`), `--semantic-expense` (`6.01:1`), `--semantic-warning` (`7.28:1` Light / `8.68:1` Dark) e `--flow-neutral` (`8.20:1` Light / `6.56:1` Dark).

### 2.2. Catálogo Semântico de Selos e Indicadores (Daltonismo-Safe)

Nenhuma informação depende exclusivamente da cor; todos os estados combinam rótulo textual claro, ícone funcional `lucide-react` e contraste tipográfico:

| Conceito | Rótulo na UI (PT-BR) | Estilo Visual | Regra de Uso |
| :--- | :--- | :--- | :--- |
| Ocorrência futura fora da janela | `Previsto` | Fundo `--flow-neutral-bg`, texto `--flow-neutral`, borda sólida fina | Não abate o `Saldo Comprometido` de hoje (`PD-03`) |
| Ocorrência na janela operacional | `Pendente` | Fundo `--bg-surface-subtle`, texto `--text-secondary`, borda `--border-strong` | Abate o `Saldo Livre` dentro da janela configurada |
| Vínculo a regra recorrente | `Recorrente` | Ícone `Repeat` `12px` + texto neutro `--text-secondary` | Exibido junto à descrição no extrato e detalhes |
| Ocorrência editada pontualmente | `Ajuste pontual` | Fundo `--accent-primary-subtle`, texto `--accent-primary` (`7.87:1`) | Indica que a ocorrência tem exceção protegida contra edições futuras por padrão (`PD-07`) |
| Desvio recorrente detectado | `Desvio +20,0%` *(ou `-X%`)* | Fundo `--semantic-warning-bg`, texto `--semantic-warning`, ícone `AlertTriangle` | Disparado após 3 liquidações seguidas com variação $\ge 10\%$ no mesmo sentido (`PD-06`) |
| Ciclo anual aberto em preparação | `Em Planejamento` | Fundo `--flow-neutral-bg`, texto `--flow-neutral` | Rascunho de ciclo futuro ou revisão de fechamento salva antes da confirmação |
| Ciclo anual em vigência | `Ciclo Ativo` | Fundo `--semantic-income-bg`, texto `--semantic-income`, borda `--semantic-income-border` | Ciclo principal de operação no ano |
| Ciclo anual encerrado | `Ciclo Fechado` | Fundo `--bg-surface-active`, texto `--text-secondary` (`6.42:1`), ícone `Lock` | Histórico protegido contra edições ordinárias |
| Ciclo fechado com correção posterior | `Ajustado pós-fechamento` | Fundo `--semantic-warning-bg`, texto `--semantic-warning` | Indica intervenção excepcional auditada em relação ao retrato original (`RF-028.2`) |
| Linha de reserva no orçamento | `Reserva (informativo)` | Fundo `--flow-neutral-bg`, borda tracejada, texto `--flow-neutral` | Reduz o saldo livre projetado sem contaminar o DRE (`PD-04`) |
| Parcela de compromisso | `Parcela 3/12` | Texto monoespaçado `JetBrains Mono` discreto em `--bg-surface-subtle` | Identifica sequência exata no cronograma |
| Cenário hipotético | `Simulado` | Fundo `--sim-surface`, texto `--sim-ink`, borda tracejada `--sim-border` | Identifica todo número ou coluna pertencente ao simulador *What-If* |

### 2.3. Humanização Obrigatória de Erros, Avisos e Auditoria (`RF-068`)

Estender [humanizeError.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/errors/humanizeError.ts) e [AuditLogPage.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/audit/AuditLogPage.tsx) com mensagens 100% humanas:

| Origem Interna | Mensagem Exibida ao Usuário Final (PT-BR) |
| :--- | :--- |
| `CLOSED_CYCLE_MODIFICATION_DENIED` | *"O ciclo anual de [Ano] está fechado. Para preservar o histórico, novos lançamentos ou alterações nesta competência não são permitidos para o seu perfil."* |
| `CLOSED_CYCLE_JUSTIFICATION_REQUIRED` | *"Este lançamento pertence ao ciclo fechado de [Ano]. Informe o motivo da intervenção excepcional (mínimo de 5 caracteres) para registrar na auditoria."* |
| `ANNUAL_CYCLE_ALREADY_EXISTS` | *"Já existe um ciclo anual cadastrado para este ano neste contexto financeiro."* |
| `ANNUAL_CYCLE_NOT_CLOSABLE` | *"Este ciclo anual ainda não pode ser fechado ou já foi encerrado anteriormente. Atualize o painel e confira o estado atual."* |
| `RECURRENCE_IMMUTABLE_HISTORY` | *"Ocorrências já pagas, recebidas ou canceladas não podem ser alteradas por edição em série. Ajuste apenas as ocorrências futuras ou faça um estorno no extrato."* |
| `COMMITMENT_ALREADY_SETTLED` | *"Este compromisso já foi quitado ou encerrado e não aceita novas antecipações ou renegociações."* |
| `SIMULATION_ALREADY_PROMOTED` | *"Esta simulação já foi efetivada no planejamento oficial. Crie uma nova simulação caso deseje testar outras hipóteses."* |
| `RECURRENCE_DEVIATION_DETECTED` *(aviso)* | *"O valor realizado de [Descrição] variou pelo menos 10% nas últimas 3 vezes. Confira a sugestão de ajuste na tela de Recorrências."* |

- **Padronização na Trilha de Auditoria (`/audit`):** Ações e chaves da Etapa 3 aparecem traduzidas na expansão Antes/Depois (ex.: `"Regra de recorrência criada"`, `"Ocorrência editada em lote"`, `"Fechamento do ciclo anual"`, `"Intervenção excepcional em ciclo fechado"`, `"Quitação antecipada de compromisso"`, `"Renegociação de compromisso"`, `"Simulação efetivada no planejamento oficial"`), formatando `amountMinor` com moeda e datas civis em `dd/mm/aaaa`.

---

## 3. Ativação do Grupo `PLANEJAMENTO` no `AppShell` e RBAC

### 3.1. Estrutura Atualizada da Navegação (`apps/web/src/shared/layout/AppShell.tsx`)

Retira-se a ocultação aplicada no Marco 1 para ativar **exclusivamente** os 4 itens funcionais da Etapa 3 no grupo **`PLANEJAMENTO`**, mantendo ocultos os itens das Etapas 4–6 (`Reservas`, `Cartões & Faturas`, `Relatórios & DRE`) para evitar badges `"Em breve"` poluindo a navegação:

```text
+---------------------------------------------------------------------------------------------------+
| [=] [Org: Grupo Silva v]   |  [● Finanças Pessoais (BRL) v] [≡ Consolidado]   [FX] [!] [+ Lançar] |  <- Topbar 56px
+----------------------------+----------------------------------------------------------------------+
|                            |                                                                      |
|  OPERACIONAL               |  Área de Trabalho Principal                                          |
|    Visão Geral             |                                                                      |
|    Visão Consolidada       |                                                                      |
|    Extrato & Movimentações |                                                                      |
|    Contas & Conciliação    |                                                                      |
|    Transferências          |                                                                      |
|                            |                                                                      |
|  PLANEJAMENTO              |  <- Grupo reativado na Etapa 3 (entre Operacional e Governança)       |
|  > Recorrências            |     /planning/recurrences                                            |
|    Ciclos & Orçamento      |     /planning/cycles  (inclui subfluxo /planning/cycles/:year/closure)|
|    Compromissos            |     /planning/commitments                                            |
|    Projeções & Simulador   |     /planning/projections (inclui aba/sub-rota /planning/simulations)|
|                            |                                                                      |
|  GOVERNANÇA                |                                                                      |
|    Moedas & Cotações       |                                                                      |
|    Contextos & Categorias  |                                                                      |
|    Equipe & Permissões     |                                                                      |
|    Auditoria               |                                                                      |
|                            |                                                                      |
|  [Carlos · Proprietário]   |                                                                      |
+----------------------------+----------------------------------------------------------------------+
```

### 3.2. Regras de Fronteira de Contexto, RBAC e Navegação Mobile

1. **Fronteira Anti-Mistura Patrimonial (Visão Consolidada vs. Contexto Único):**
   - As telas de criação/edição de Planejamento (`Recorrências`, `Ciclos & Orçamento`, `Compromissos`, `Projeções & Simulador`) operam estritamente sobre **um contexto financeiro específico** (com o filete superior `3px` na cor do contexto ativo).
   - Caso o usuário acesse uma rota de Planejamento com `Visão Consolidada` selecionada na topbar, a tela exibe um seletor contextual enxuto no cabeçalho (*"Selecione um contexto financeiro para visualizar e planejar recorrências, orçamentos e cenários"* com atalhos diretos em 1 clique para cada contexto ativo).
2. **Controle Visual por Permissão (RBAC por Contexto):**
   - **Visualizador (`VIEWER`):** Vê as 4 rotas em modo somente leitura; botões `[+ Nova Recorrência]`, `[Preparar Fechamento]`, `[Quitar]`, `[Nova Simulação]` ficam ocultos sem gerar botões falsos ou erros inesperados.
   - **Operador (`OPERATOR`):** Visualiza planejamento/projeções e pode lançar/liquidar movimentações ordinárias ou promover ocorrências previstas para pendentes; **não** vê `[Preparar Fechamento Anual]` (exige permissão de fechamento) nem consegue gravar em ciclos fechados (recebe mensagem humana caso tente pela entrada rápida).
   - **Gestor Financeiro (`MANAGER`):** Gerencia recorrências, compromissos, orçamento e simulações; fecha ciclos anuais quando possuir permissão de fechamento; só realiza intervenção excepcional em ciclo fechado se possuir permissão elevada para isso.
   - **Proprietário (`OWNER`):** Acesso integral, incluindo justificativa obrigatória em intervenções excepcionais sobre ciclos fechados.
3. **Navegação Mobile (`< 1024px`):**
   - A barra inferior fixa mantém exatamente os 5 slots (`Resumo`, `Extrato`, `[+]`, `Contas`, `Mais`) para preservar conforto tátil em `360px`.
   - Ao tocar em `Mais`, o Drawer móvel apresenta o grupo **`PLANEJAMENTO`** com os 4 destinos completos, além de atalhos contextuais na `Visão Geral` quando houver desvio recorrente pendente ou ciclo pronto para fechamento.

---

## 4. Tela 1 — Gestão de Recorrências (`/planning/recurrences`)

### 4.1. Layout Principal e Lista Densa de Regras

```text
+---------------------------------------------------------------------------------------------------+
| Recorrências · Finanças Pessoais (BRL)                    [Confirmar janela atual] [+ Nova Regra] |
+---------------------------------------------------------------------------------------------------+
| Buscar... [              ] | Situação: [Todas v] | Tipo: [Todas v] | Natureza: [Todas v]          |
+---------------------------------------------------------------------------------------------------+
| [!] 1 desvio recorrente detectado: "Energia Elétrica" teve 3 pagamentos seguidos acima de 10%.    |
+---------------------------------------------------------------------------------------------------+
| DESCRIÇÃO / CATEGORIA         | NATUREZA           | FREQUÊNCIA & CALENDÁRIO     | VALOR PADRÃO   |
+-------------------------------+--------------------+-----------------------------+----------------+
| Energia Elétrica              | Variável Contínua  | Mensal · Dia 10             |   R$ 200,00    |
| Moradia · Contas              |                    | Antecipa p/ sexta-feira     | [Desvio +20%]  |
|   -> Prox.: 10/04/2026 [Pendente] | Ações: [Ver ocorrências] [Revisar desvio] [Editar] [Pausar] |
+-------------------------------+--------------------+-----------------------------+----------------+
| Aluguel Residencial           | Fixa Contratual    | Mensal · Dia 31             |  R$ 2.500,00   |
| Moradia · Aluguel             |                    | Último dia corrido (s/deriva)|               |
|   -> Prox.: 31/03/2026 [Previsto] | Ações: [Ver ocorrências] [Confirmar pendente] [Editar] ...  |
+-------------------------------+--------------------+-----------------------------+----------------+
| Salário CLT                   | Fixa Contratual    | Quinzenal · 2x por mês      | +R$ 2.750,00   |
| Renda · Salário               |                    | Dias 15 e último dia útil   |                |
|   -> Prox.: 15/04/2026 [Previsto] | Ações: [Ver ocorrências] [Editar] [Pausar] [Encerrar]       |
+---------------------------------------------------------------------------------------------------+
```

- **Detalhamento por Linha:**
  - Mostra a próxima ocorrência prevista (`Previsto` ou `Pendente`) com atalho rápido **`[Confirmar pendente]`** quando ainda estiver como `Previsto` (`PD-03`), permitindo antecipar a entrada no `Saldo Comprometido` antes da virada automática da janela operacional.
  - Clicar em **`[Ver ocorrências]`** expande ou abre um painel lateral com a linha do tempo cronológica das ocorrências do ciclo (`Realizado`, `Pendente`, `Previsto`, `Cancelado`), destacando selos `Ajuste pontual` nas exceções manuais.

### 4.2. Banner e Popover Explicável de Desvio Recorrente (`RF-026`, `PD-06`)

Quando o backend sinaliza `pendingDeviation` (3 liquidações seguidas com diferença $\ge 10\%$ no mesmo sentido), o card/linha da regra exibe o selo clicável `Desvio +20,0%` em `--semantic-warning-bg` e abre um **Painel de Revisão de Desvio**:

- **Conteúdo Explicável (nunca automático):**
  - *"Nos últimos 3 pagamentos realizados de **Energia Elétrica**, o valor ficou em média **R$ 240,00** — **20,0% acima** do valor padrão atual (**R$ 200,00**)."*
  - Lista compacta das 3 evidências com datas e valores tabulares: `Jan/2026: R$ 235,00 · Fev/2026: R$ 245,00 · Mar/2026: R$ 240,00`.
  - Garantia explícita em texto sereno: *"Os lançamentos já pagos permanecem intactos no extrato."*
- **Controles de Decisão:**
  - Campo **Novo valor padrão futuro** pré-preenchido com `R$ 240,00` (editável pelo usuário);
  - Seletor **Aplicar a partir de** (padrão: próxima ocorrência em aberto);
  - Se houver ajustes manuais futuros existentes (`PD-07`), exibe checkbox desmarcado por padrão para decidir se serão preservados ou atualizados;
  - Ação Primária: **`[Atualizar futuras para R$ 240,00]`**;
  - Ação Secundária: **`[Manter R$ 200,00 e silenciar aviso]`** (silencia até nova liquidação posterior).

### 4.3. Drawer de Cadastro / Edição de Regra Recorrente (`RecurrenceRuleDrawer`)

Largura `480px` em desktop (`Bottom Sheet` em mobile), dividido em 3 blocos lógicos curtos sem rolagem exaustiva:

1. **Bloco 1 — Definição Financeira:**
   - Tipo (`Despesa` | `Receita` em controle segmentado), Descrição, Valor Padrão + Moeda do contexto, Categoria/Subcategoria, Conta Financeira esperada (opcional) e **Natureza Orçamentária** com texto auxiliar curto em cada opção:
     - `Variável Contínua` (*"Contas de consumo como energia, água e mercado; fechamento usa média dos meses ativos"*);
     - `Fixa Contratual` (*"Aluguel, salário e mensalidades fixas; fechamento usa o último valor vigente"*);
     - `Anual / Periódica Específica` (*"IPTU, IPVA e anuidades; mantém concentração no mês exato, sem diluir"*);
     - `Sazonal` (*"13º, férias ou picos específicos; preserva apenas os meses de ocorrência"*).
2. **Bloco 2 — Frequência e Regra Civil de Calendário (`PD-01`, `PD-02`):**
   - Frequência: `Diária`, `Semanal`, `Quinzenal`, `Mensal`, `Bimestral`, `Trimestral`, `Semestral`, `Anual`, `Personalizada`.
   - **Desambiguação Obrigatória quando `Quinzenal` estiver selecionado (`PD-02`):**
     - `(o) A cada 14 dias corridos (26 vezes por ano)` — seleciona data inicial / dia da semana;
     - `( ) 2 vezes por mês em dias fixos (24 vezes por ano)` — exibe dois seletores numéricos: `1º dia no mês` (ex.: `15`) e `2º dia no mês` (ex.: `30` ou `31`).
   - **Política para Meses Curtos (quando dia alvo for 29, 30 ou 31):**
     - `(o) Último dia corrido do mês` *(ex.: dia 31 vira 28/02 e retorna a 31/03 sem perder o dia original)*;
     - `( ) Último dia útil do mês (segunda a sexta)`.
   - **Ajuste se o vencimento cair em sábado ou domingo:**
     - `[Manter na data]` | `[Antecipar para sexta-feira]` | `[Postergar para segunda-feira]`.
   - Nota explicativa discreta (`12px` em `--text-secondary`): *"Dias úteis consideram segunda a sexta-feira (não considera feriados locais; caso necessário, ajuste pontualmente a ocorrência com 'Apenas esta')."*
3. **Bloco 3 — Prévia Dinâmica das Próximas 6 Datas (Sem *Date Drift*):**
   - Caixa compacta em `--bg-surface-subtle` mostrando em `JetBrains Mono` as próximas 6 datas calculadas em tempo real conforme os rádios acima mudam (ex.: `31/01/2026 (sáb -> 30/01 sex) · 27/02/2026 · 31/03/2026 · 30/04/2026 · 29/05/2026 · 30/06/2026`), dando confiança visual imediata ao usuário.

### 4.4. Modal / Drawer de Edição em 3 Escopos (`OccurrenceScopeEditModal`, `RF-025`, `PD-07`)

Disparado tanto pelo Extrato quanto pela linha do tempo da Recorrência ao clicar em **`Editar`** sobre uma ocorrência vinculada:

```text
+-------------------------------------------------------------------+
| Editar Ocorrência de Recorrência: Plano de Saúde               [x]|
| Competência: Mai/2026 · Vencimento atual: 10/05/2026              |
+-------------------------------------------------------------------+
| Escopo da alteração:                                              |
|                                                                   |
| ( ) Apenas esta ocorrência (Mai/2026)                             |
|     Altera somente este lançamento, marcando-o como ajuste        |
|     pontual. Os meses seguintes continuam no padrão de R$ 600,00. |
|                                                                   |
| (o) Esta e as próximas (a partir de 10/05/2026)                   |
|     Atualiza o novo padrão e todas as ocorrências em aberto       |
|     de maio/2026 em diante.                                       |
|                                                                   |
|     [!] Existem 2 ocorrências futuras com ajuste manual prévio    |
|         (Out/2026 e Dez/2026).                                    |
|     [ ] Aplicar também sobre os 2 ajustes manuais futuros         |
|                                                                   |
| ( ) Toda a regra (ocorrências em aberto do ciclo)                 |
|     Atualiza a regra padrão e todos os lançamentos Previstos ou   |
|     Pendentes. Itens já pagos ou cancelados permanecem intactos.  |
+-------------------------------------------------------------------+
| Novo valor: [ R$ 720,00 ]   Vencimento: [ 10/05/2026 ]            |
| Categoria:  [ Saúde · Plano de Saúde v ]                          |
+-------------------------------------------------------------------+
| [Cancelar]                                    [Aplicar Alteração] |
+-------------------------------------------------------------------+
```

- **Proteção de Histórico Realizado:** Caso a ocorrência selecionada esteja como `Realizado`, `Parcialmente realizado` ou `Cancelado`, ou pertença a ciclo `Fechado`, a UI explica de forma clara que o lançamento realizado não pode ser alterado pela série e restringe/orienta o usuário a ajustar apenas ocorrências futuras em aberto ou usar o fluxo de Estorno no Razão Bancário.

---

## 5. Tela 2 — Painel de Ciclos Anuais e Planejamento Orçamentário (`/planning/cycles`)

### 5.1. Seletor de Ciclos, Barra de Saúde Anual e Visibilidade de Proteção

```text
+---------------------------------------------------------------------------------------------------+
| Ciclos Anuais & Orçamento · Finanças Pessoais (BRL)                                               |
| [2025 · Fechado 🔒]  [2026 · Ativo ●]  [2027 · Em Planejamento]          [Preparar Fechamento 2026]|
+---------------------------------------------------------------------------------------------------+
| Receitas (Orç. / Real.)     | Despesas (Orç. / Real.)     | Reserva Planejada  | Resultado Anual  |
| R$ 68.500 / R$ 17.800       | R$ 49.200 / R$ 12.140       | R$ 3.600 (Info.)   | +R$ 19.300 proj. |
+---------------------------------------------------------------------------------------------------+
```

- **Selo de Ciclo Fechado (`2025 · Fechado 🔒`):**
  - Exibe banner sóbrio abaixo da faixa: *"Ciclo 2025 encerrado — histórico planejado e realizado protegido contra alterações comuns. Pendências mantidas em aberto na virada podem ser liquidadas normalmente no caixa."*
  - Se `hasPostCloseAdjustments = true`, exibe badge `Ajustado pós-fechamento` com botão **`[Comparar com retrato de fechamento]`** abrindo um drawer lateral que mostra lado a lado os valores do `closure_snapshot` original vs. saldo após intervenções excepcionais auditadas.
- **Modo de Ciclo Ativo / Planejamento:**
  - Botão primário **`[Preparar Fechamento de 2026]`** (ou **`[Retomar Revisão de 2027]`** se o rascunho de fechamento já foi iniciado) visível exclusivamente para quem possui permissão `cycle:close`.
  - Se ainda não existir ciclo no contexto (primeiro acesso), botão claro **`[+ Criar Ciclo Anual 2026]`** com opção marcada por padrão *"Importar ocorrências das recorrências ativas"*.

### 5.2. Grade Orçamentária de 12 Meses (`Jan..Dez`)

- **Controles Superiores da Grade:**
  - Controle segmentado de leitura das células: **`[Planejado]` | `[Realizado]` | `[Comparativo]`** (no modo `Comparativo`, cada célula mensal mostra valor realizado em cima e orçado/variação `%` discretos abaixo em `11px`, ou alerta em `--semantic-expense` se a despesa superou 100% do orçado).
  - Filtro de busca e seção (Receitas, Despesas, Reservas Planejadas).
- **Estrutura de Colunas (Tabela Densa com 1ª Coluna Fixa `sticky left` em Horizontal Scroll):**
  - Coluna 1 (fixa, `240px`): Descrição do Item + Natureza discreta + microbarra de realização anual (`4px` de altura);
  - Colunas 2–13 (`88px` cada, `tabular-nums`, alinhadas à direita): `Jan`, `Fev`, ..., `Dez`;
  - Coluna 14 (`104px`, destaque sutil `--bg-surface-subtle`): `Total Anual`.
- **Seções Distintas:**
  1. **`Receitas Orçadas`** (totalizador mensal no cabeçalho/rodapé da seção);
  2. **`Despesas Orçadas`** (inclui itens recorrentes, manuais e compromissos limitados do ano com ícone/tag `Parcelas`);
  3. **`Destinação / Reservas Planejadas (Informativo)` (`PD-04`)**: seção separada visualmente por borda `2px` suave e fundo `--flow-neutral-bg` leve, acompanhada da legenda permanente: *"Planejamento informativo de poupança/reserva (ex.: provisão mensal de IPTU). Não altera o resultado de despesas (DRE), mas abate o Saldo Livre Projetado."*

### 5.3. Intervenção Excepcional em Ciclo Fechado (Integração com `QuickEntryDrawer` e Extrato)

Quando um lançamento/edição/estorno tiver competência pertencente a um ciclo `Fechado`:
- **Caso 1 — Usuário sem permissão excepcional (`Operador` / `Gestor` restrito):** O formulário bloqueia o envio antes/durante a submissão e mostra banner inline em `--semantic-expense-bg`: *"A competência informada pertence ao ciclo fechado de 2025. Selecione uma data em 2026 ou solicite a um administrador habilitado."*
- **Caso 2 — Usuário autorizado (`Proprietário` ou perfil com permissão excepcional):** O drawer exibe automaticamente uma caixa de alerta âmbar (`--semantic-warning-bg`) com o campo obrigatório **`Justificativa da intervenção excepcional em ciclo fechado`** (`min. 5 caracteres`), informando que a alteração ficará destacada na trilha de auditoria e sinalizada em relação ao retrato original do fechamento.
- **Caso 3 — Liquidação Normal de Obrigação Mantida em Aberto (`PD-05`):** Se o usuário liquidar no caixa de janeiro/2027 uma conta de dezembro/2026 mantida em aberto na virada, **não** exige justificativa excepcional nem permissão administrativa elevada; mostra apenas uma nota informativa serena no drawer: *"Obrigação mantida em aberto na virada de 2026 — a liquidação no caixa de hoje mantém a competência histórica original de dezembro/2026."*

---

## 6. Tela 3 — Fluxo Guiado de Fechamento Anual (`/planning/cycles/:year/closure`)

Experiência focada e serena com cabeçalho fixo de progresso em **3 passos** e indicador constante `"Rascunho salvo · Ciclo 2026 permanece Ativo até a confirmação final"`:

### 6.1. Passo 1 — Conferência de Pendências de Fim de Ano (`PD-05`)

- Banner inicial sereno: *"Estas obrigações pertencem a 2026 e ainda não foram totalmente liquidadas. Elas não impedem o fechamento do ciclo — decida abaixo como deseja tratá-las."*
- Tabela de pendências com Vencimento, Descrição, Valor em Aberto, Situação (`Pendente`, `Atrasado`, `Parcialmente realizado`) e ações na linha:
  - **`[Liquidar agora]`** (abre o modal/drawer de liquidação mantendo competência em 2026);
  - **`[Cancelar obrigação]`** (para contas que não vão mais ocorrer);
  - Estado padrão silencioso: **`Manter em aberto na competência de 2026`** (permite baixa normal futura).
- Estado positivo quando zerado: *"Nenhuma obrigação em aberto pendente em 2026. Avance para revisar as projeções de 2027."*

### 6.2. Passo 2 — Revisão Interativa das Sugestões Explicáveis para `Y+1` (`RF-030`, `RF-031`, Cenários 05 & 06)

```text
+---------------------------------------------------------------------------------------------------+
| Fechamento 2026 -> Abertura 2027          (1) Pendências  ->  [2] Orçamento 2027  ->  (3) Confirmar|
+---------------------------------------------------------------------------------------------------+
| Sugerido 2027: Rec +R$ 71.500 | Desp -R$ 48.240 | Res R$ 2.400   =>  Confirmado 2027: +R$ 23.260  |
| [Aceitar sugestões definidas em lote]                               [+ Nova projeção / reserva]   |
+---------------------------------------------------------------------------------------------------+
| ITEM / NATUREZA                  | SUGESTÃO 2027 | EXPLICAÇÃO DO CÁLCULO              | STATUS    |
+----------------------------------+---------------+------------------------------------+-----------+
| Salário CLT                      |  R$ 5.500/mês | "Valor contratual vigente após     | [Aceitar] |
| [Fixa Contratual]                | R$ 66.000/ano |  reajuste de set/2026."            | [Ajustar] |
+----------------------------------+---------------+------------------------------------+-----------+
| Energia Elétrica                 |    R$ 220/mês | "Média dos 12 meses ativos em      | [Ajustado]|
| [Variável Contínua]              |  R$ 2.640/ano |  2026 (R$ 2.640,00 / 12)."         | R$ 245/mês|
|   Justificativa: "Previsão de aumento tarifário e home office"                                     |
|   [ Jan: 245 ] [ Fev: 245 ] ... [ Dez: 245 ]  [Aplicar valor igual nos 12 meses] [Salvar ajuste]  |
+----------------------------------+---------------+------------------------------------+-----------+
| IPTU Residencial                 | R$ 1.200 (Mar)| "Despesa anual concentrada apenas  | [Aceitar] |
| [Anual / Periódica Específica]   |  R$ 1.200/ano |  em março (sem diluição mensal)."  | [Ajustar] |
+----------------------------------+---------------+------------------------------------+-----------+
| 13º Salário / Bônus              | Nov/Dez: 2.750| "Ocorrência sazonal registrada     | [Aceitar] |
| [Sazonal]                        |  R$ 5.500/ano |  apenas em nov e dez/2026."        | [Ajustar] |
+----------------------------------+---------------+------------------------------------+-----------+
| Financiamento Auto               | Jan–Ago: 1.000| "8 parcelas restantes transportadas| [Protegido|
| [Compromisso Limitado · 8/12]    |  R$ 8.000/ano |  automaticamente (set–dez = R$ 0)."|  🔒]      |
+----------------------------------+---------------+------------------------------------+-----------+
| Curso de Idiomas                 |  Sem sugestão | "Regra nova sem histórico em 2026  | [Definir  |
| [Sem Histórico]                  |   A definir   |  — informe os valores para 2027."  |  valores] |
+---------------------------------------------------------------------------------------------------+
```

- **Regras Visuais e de Interação do Passo 2:**
  - A **Explicação do Cálculo** aparece sempre legível na própria linha (nunca escondida atrás de ícone `?`), respondendo diretamente ao `Cenário 05` e `PD-06` (deixando claro o divisor por meses ativos quando a conta começou no meio do ano, o último valor reajustado em fixas, e a concentração exata em anuais/sazonais).
  - Ao clicar em **`[Ajustar]`** ou **`[Definir valores]`**, a linha expande suavemente revelando os **12 inputs mensais (`Jan` a `Dez`)**, botão rápido **`[Repetir Jan para todos os meses]`**, botão **`[Concentrar em único mês]`**, campo opcional **`Justificativa do ajuste`** e ações **`[Salvar ajuste]`** / **`[Restaurar sugestão]`** / **`[Excluir de 2027]`**.
  - **Compromissos Limitados ativos** exibem selo `Protegido 🔒` no botão de exclusão (*"Gerenciado por Compromissos Limitados — para alterar ou encerrar antes do prazo, use Quitação ou Renegociação"*), prevenindo omissão acidental de dívida contratada.
  - Botão **`[+ Nova projeção / reserva]`** abre mini-modal para incluir receita, despesa ou linha de `Reserva Planejada` (`PD-04`) no orçamento de `Y+1`.
  - Sair da tela antes do Passo 3 preserva todo o rascunho em `Em Planejamento` sem fechar o ciclo `Y`.

### 6.3. Passo 3 — Confirmação Solene e Atômica (`Cenário 06`)

- Tela de conferência bilateral com zero edição solta (resumo consolidado):
  - **Coluna Esquerda — Encerramento de `2026`:** Total de Receitas Realizadas, Total de Despesas Realizadas, Resultado Apurado, Quantidade de pendências mantidas em aberto (`PD-05`), aviso: *"Será salvo um retrato histórico imutável do fechamento de 2026."*
  - **Coluna Direita — Abertura Oficial de `2027`:** Receitas Orçadas, Despesas Orçadas, Reservas Planejadas, Quantidade de lançamentos recorrentes a gerar no ano e compromissos limitados continuados.
- Banner de atenção contido: *"Ao confirmar, o ciclo 2026 passa imediatamente para Fechado e o ciclo 2027 torna-se o ciclo Ativo do contexto."*
- Ações: **`[<- Voltar para revisão]`** (esquerda) e **`[Confirmar Fechamento de 2026 e Ativar 2027]`** (direita, cor `--accent-primary` sólida, com estado de carregamento durante a transação atômica).

---

## 7. Tela 4 — Compromissos Limitados (`/planning/commitments`)

### 7.1. Listagem e Cadastro com Rateio Exato Sem Dízimas (`RF-032`, Cenário 08)

- **Tabela Principal:** Filtros (`Ativos`, `Quitados`, `Renegociados`, `Cancelados` e `Despesa` / `Receita`), colunas: Nome & Tipo (`Financiamento`, `Empréstimo`, `Consórcio`, `Contrato`, `Seguro`, `Parcelamento`), Progresso (`4/12` + barra discreta `4px`), Próximo Vencimento, Valor da Próxima Parcela, Saldo Restante (`tabular-nums`) e Ações (`[Abrir Cronograma]`, `[Quitar]`, `[Renegociar]`).
- **Drawer de Cadastro (`CommitmentDrawer`):**
  - Nota educativa serena no topo: *"Ideal para financiamentos, empréstimos, seguros, consórcios e carnês/boletos. Compras parceladas na fatura do cartão de crédito terão módulo próprio na etapa de Cartões."*
  - Campos: Tipo, Direção (`Despesa` | `Receita`), Descrição, Valor Total, Quantidade de Parcelas (`1..360`), Frequência & Política de Calendário, Data da 1ª Parcela, Categoria e Conta Financeira prevista.
  - **Calculadora / Prévia em Tempo Real do `InstallmentSplitter`:**
    - Mostra imediatamente a divisão matemática exata antes de salvar, destacando quando houver centavo residual:
      - Exemplo (`R$ 10.000,00` em `12x`): *"Parcela 1/12: **R$ 833,37** (inclui R$ 0,04 de ajuste residual de divisão) · Parcelas 2/12 a 12/12: **R$ 833,33** · Soma exata: **R$ 10.000,00**."*
    - Mostra também a distribuição plurianual: *"Este compromisso atravessa anos: **2 parcelas em 2026** e **10 parcelas automaticamente alocadas em 2027** (sem recriação manual na virada)."*
    - Alternador opcional *"Editar valores individuais de parcelas"* para contratos com parcela intermediária/balão, validando em tempo real que a soma bate exatamente com o Valor Total.

### 7.2. Detalhe do Cronograma, Antecipação, Quitação com Desconto e Renegociação (`RF-033`, Cenário 09)

Ao abrir um compromisso, o painel exibe:

1. **Faixa Resumo:** Valor Contratado (`R$ 10.000,00`), Já Pago (`3 parcelas · R$ 3.000,00`), Saldo Restante (`7 parcelas · R$ 7.000,00`) e indicador de versão (`Cronograma v1` ou `Renegociado v2`).
2. **Tabela de Cronograma (`1/10` a `10/10`):**
   - Coluna checkbox nas parcelas em aberto (`Pendente` / `Previsto`) permitindo selecionar uma ou mais parcelas futuras e clicar na barra flutuante/superior **`[Antecipar Parcelas Selecionadas]`** (`RF-033.2`), abrindo modal que permite informar conta, data de pagamento (que ajusta a competência para o mês do pagamento real) e eventual desconto por parcela sem alterar o valor original planejado histórico.
   - Parcelas liquidadas aparecem com badge `Realizado` + data de pagamento e são protegidas contra alteração.
3. **Modal de Quitação Antecipada Total com Desconto (`EarlyPayoffModal`):**
   - Resume o saldo nominal das parcelas restantes em aberto (ex.: `7 parcelas restantes · abr a out/2026 = R$ 7.000,00`).
   - Campos: Conta financeira de saída/entrada, Data da quitação (`05/04/2026`), **Valor negociado para quitação única** (`R$ 6.300,00`) e Motivo obrigatório.
   - **Bloco de Cálculo Instantâneo:**
     - `Total nominal restante: R$ 7.000,00`
     - `Pagamento negociado: R$ 6.300,00`
     - `Desconto obtido / Economia: R$ 700,00 (10,0%)` *(em `--semantic-income`)*
   - Aviso de transparência (`ADR-010`): *"As 3 parcelas já pagas (1/10 a 3/10) permanecerão preservadas no extrato. As parcelas futuras (5/10 a 10/10) serão canceladas e deixarão de impactar as projeções dos próximos meses."*
4. **Modal de Renegociação Versionada (`RenegotiateCommitmentModal`):**
   - Informa quantas parcelas anteriores já estão pagas e garantidas;
   - Solicita: Novo saldo restante negociado, Nova quantidade de parcelas, Frequência, Data da 1ª parcela do novo acordo e Motivo obrigatório;
   - Exibe prévia do novo cronograma `v2` (com cálculo exato sem dízimas) antes de confirmar.

---

## 8. Tela 5 — Projeções Consolidadas e Simulador *What-If* (`/planning/projections` & `/planning/simulations`)

### 8.1. Painel de Projeção Oficial do Ciclo

- Exibe a série mensal de fluxo projetado (`Jan..Dez` ou janela personalizada) combinando: `Saldo Inicial + Receitas/Despesas Realizadas + Pendente (Comprometido) + Previsto (Recorrente) + Compromissos Limitados - Reservas Planejadas (Informativo) = Saldo Final / Saldo Livre Projetado`.
- Meses em que o `Saldo Livre Projetado` ficar negativo exibem destaque em `--semantic-expense-bg` / `--semantic-expense` com sinal `-` explícito e sugestão contextual (`"Testar ajustes no Simulador What-If"`).
- CTA primário à direita: **`[Abrir Simulador What-If]`**.

### 8.2. Simulador *What-If* Isolado Lado a Lado (`Cenário 10`, `PD-08`)

```text
+---------------------------------------------------------------------------------------------------+
| [= MODO SIMULAÇÃO ISOLADA] Nenhum valor desta tela altera suas contas bancárias, saldos reais ou  |
| o planejamento oficial até que você clique explicitamente em "Efetivar no Planejamento Oficial".  |
+---------------------------------------------------------------------------------------------------+
| Cenário: [ Mudança + Pós-graduação (Rascunho) v ] [+ Nova Simulação]   [Efetivar Oficial] [Descartar]|
+---------------------------------------------------------------------------------------------------+
| OFICIAL Dez/2026         | SIMULADO Dez/2026 [Simulado]  | VARIAÇÃO LÍQUIDA     | MENOR SALDO NO ANO|
| R$ 15.000,00             | R$ 6.400,00  (borda tracejada)| -R$ 8.600,00         | R$ 4.120,00 (Out) |
+----------------------------------------------------------+----------------------+-------------------+
| HIPÓTESES DO CENÁRIO (2)  [+ Adicionar Hipótese]         | COMPARATIVO OFICIAL vs. SIMULADO        |
|                                                          |                                         |
| 1. Reajuste de Aluguel                    [Remover]      | Mês       | Oficial    | Simulado (Diff)|
|    +R$ 800,00/mês · Jun a Dez/2026 (-R$ 5.600,00)        | Jan–Mai   | R$ 8.200   | R$ 8.200   (--) |
|                                                          | Jun/2026  | R$ 9.400   | R$ 8.600 (-800) |
| 2. Pós-graduação (Novo parcelamento)      [Remover]      | Jul/2026  | R$ 10.600  | R$ 9.300 (-1.300)|
|    6x de R$ 500,00 · Jul a Dez/2026 (-R$ 3.000,00)       | ...       | ...        | ...             |
|                                                          | Dez/2026  | R$ 15.000  | R$ 6.400 (-8.600)|
+----------------------------------------------------------+-----------------------------------------+
```

- **Visualização Gráfica Limpa (SVG Editorial):**
  - Acima ou ao lado da tabela comparativa mensal, gráfico SVG discreto sem efeitos 3D nem gradientes neon:
    - **Linha sólida escura** (`--text-primary`): curva de saldo oficial mês a mês;
    - **Linha tracejada azul-ardósia** (`--sim-ink`, `stroke-dasharray: 5 4`): curva de saldo simulado;
    - **Linha horizontal de referência R$ 0,00** bem marcada para identificar instantaneamente meses no vermelho;
    - Tooltip ao passar o mouse ou navegar via `Tab`/setas entre os 12 pontos mensais.
- **Construtor de Hipóteses (`+ Adicionar Hipótese`):**
  - Formulário enxuto em popover/drawer suportando todos os cenários previstos:
    1. *Alterar valor ou % de uma recorrência existente* (ex.: `+R$ 800,00/mês` ou `+15%`);
    2. *Simular nova receita ou despesa recorrente*;
    3. *Simular novo compromisso parcelado* (ex.: `6x de R$ 500,00`);
    4. *Simular receita ou despesa avulsa em mês específico*;
    5. *Simular pausa ou cancelamento de uma recorrência*;
    6. *Aplicar variação percentual em uma categoria inteira*.
  - Adição ou remoção recalcula em tempo real a faixa KPI, a tabela comparativa e o gráfico SVG, mantendo o planejamento oficial intocado ao sair ou descartar a simulação.

### 8.3. Fluxo de Efetivação Transacional em 2 Etapas (`PD-08`)

1. **Passo 1 — Modal de Prévia de Impacto (`promote-preview`):**
   - Ao clicar em **`[Efetivar no Planejamento Oficial]`**, o sistema exibe lista numerada em português claro de cada mudança real que será gravada:
     - Ex.: *"1. Atualizar a recorrência 'Aluguel' de R$ 2.500,00 para R$ 3.300,00 a partir de 01/06/2026 (afetando junho a dezembro/2026)."*
     - Ex.: *"2. Criar novo compromisso limitado 'Pós-graduação' em 6 parcelas de R$ 500,00 de julho a dezembro/2026 (total R$ 3.000,00)."*
   - Se houver alguma hipótese que seja apenas ajuste agregado em categoria (informativa para o orçamento anual), explicita claramente como ela será aplicada ao orçamento do ciclo.
2. **Passo 2 — Confirmação Final Explícita:**
   - Botão **`[Confirmar e Aplicar ao Planejamento Oficial]`** aplica tudo em transação única, registra evento na auditoria, marca a simulação como `Efetivada em [data]` (impedindo reaplicação duplicada) e exibe toast com link **`[Ver no Orçamento Oficial]`**.

---

## 9. Estados Vazios, Carregamento, Responsividade e Acessibilidade

### 9.1. Estados Vazios Orientativos (`RNF-013`)

Todos seguem o padrão `EmptyState` existente (caixa ícone `44x44px`, título conciso, 1 frase explicando o conceito e 1 CTA primário):

| Tela | Título | Orientação Funcional | CTA Primário |
| :--- | :--- | :--- | :--- |
| **Recorrências** | *"Nenhuma regra de recorrência em [Contexto]"* | *"Cadastre receitas e despesas repetitivas com regras de calendário para projetar seus próximos meses automaticamente."* | `[+ Nova Recorrência]` |
| **Ciclos Anuais** | *"Nenhum ciclo anual criado em [Contexto]"* | *"Inicie o ciclo do ano vigente para acompanhar seu orçamento mensal, pendências de fim de ano e fechamento."* | `[+ Iniciar Ciclo 2026]` |
| **Compromissos Limitados** | *"Nenhum compromisso limitado cadastrado"* | *"Controle financiamentos, empréstimos e contratos em parcelas exatas sem misturar com despesas permanentes."* | `[+ Novo Compromisso]` |
| **Simulador What-If** | *"Nenhuma hipótese adicionada a este cenário"* | *"Adicione reajustes, parcelamentos ou cortes hipotéticos para comparar o impacto sem alterar seus saldos reais."* | `[+ Adicionar Hipótese]` |

### 9.2. Comportamento Responsivo por Breakpoint

| Breakpoint | Orçamento 12 Meses | Simulador Lado a Lado | Recorrências & Compromissos |
| :--- | :--- | :--- | :--- |
| **Desktop (`1280px+`)** | Grade completa `Jan..Dez + Total` visível com 1ª coluna `sticky left` | Split horizontal: Builder (`38%`) à esquerda + Gráfico e Tabela Comparativa (`62%`) à direita | Tabelas densas (`40px`/linha) com ações inline e Drawers laterais `480px` |
| **Tablet (`768px - 1023px`)** | 1ª coluna fixa + scroll horizontal suave nas colunas mensais com sombras discretas de borda | Cards KPI em grade `2x2` + Builder acima da Tabela Comparativa | Coluna de regra de calendário/natureza condensada abaixo do título da linha |
| **Mobile (`360px - 480px`)** | **Visão Mensal/Trimestral Focada:** seletor rápido de mês (`< Mar 2026 >`) ou trimestre + barra de `Total Anual` por categoria | Empilhamento vertical: Cartão do mês mostra Linha `Oficial` acima da linha `Simulado (Var.)`, eliminando scroll horizontal | **Bloco Tabular de 2 Linhas** (Descrição + Valor à dir.; Natureza/Status + Próxima data/Ação à dir.) + Drawers convertidos em `Bottom Sheet` (`92dvh`) |

### 9.3. Acessibilidade e Motion Design (WCAG 2.1 AA+ e GPU-Only)

1. **Semântica & Teclado:**
   - A grade orçamentária utiliza `<table>` semântica com `<th scope="col">` para meses e `<th scope="row">` para categorias/itens; inputs de edição mensal no Passo 2 do fechamento possuem `aria-label` completo (ex.: `"Energia Elétrica — Fevereiro de 2027"`).
   - O modal de edição nos 3 escopos usa `role="radiogroup"` com navegação por setas e `aria-describedby` explicando o alcance de cada escopo; checkbox de preservação de ajustes manuais (`PD-07`) tem foco visível padronizado (`2px solid var(--accent-primary)`).
   - O gráfico comparativo SVG do simulador expõe `role="img"` + `aria-label` resumido acompanhado da tabela HTML completa logo abaixo como alternativa tabular equivalente.
   - Atalhos globais do Marco 1 (`N`, `Alt+C`) continuam suspensos dentro de qualquer input/drawer da Etapa 3.
2. **Motion Design Funcional:**
   - Transições limitadas a `transform` e `opacity` (`150ms–220ms`, `cubic-bezier(0.16, 1, 0.3, 1)`), como expansão inline de meses na revisão de fechamento, troca de passo no stepper e abertura de drawers.
   - Respeito estrito a `@media (prefers-reduced-motion: reduce)` já definido em [tokens.css](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/styles/tokens.css).

---

## 10. Pontos para Validação do Product Owner (`WAITING_APPROVAL`)

Solicita-se validação do Product Owner antes da codificação de `apps/web/src/features/planning/`:

1. **Navegação na Sidebar (`AppShell`):** Aprovação para ativar o grupo **`PLANEJAMENTO`** com os 4 destinos da Etapa 3 (`Recorrências`, `Ciclos & Orçamento`, `Compromissos`, `Projeções & Simulador`), mantendo ocultos os módulos futuros das Etapas 4–6 (`Reservas`, `Cartões & Faturas`, `Relatórios & DRE`) sem poluir com avisos `"Em breve"`?
2. **Identidade Visual do Modo Simulado (*What-If*):** Aprovação do uso da superfície fria discreta (`--sim-surface: #f4f6fa`) com borda tracejada (`1px dashed`) + banner fixo de isolamento no topo e selo `Simulado` para tornar impossível confundir projeções hipotéticas com saldos reais?
3. **Fluxo de Revisão Anual & Explicabilidade:** Aprovação do modelo inline de explicação por linha (mostrando fórmula/justificativa visível por natureza sem exigir tooltips) + edição expansível dos 12 meses + trava de proteção nos `Compromissos Limitados`?
4. **Experiência de Edição nos 3 Escopos & Quitação Antecipada:** Aprovação dos diálogos explícitos de confirmação (destacando a preservação por padrão de ajustes manuais futuros em `"Esta e as próximas"` com checkbox opcional `PD-07`, e mostrando economia em `R$` e `%` antes de confirmar quitação com desconto)?

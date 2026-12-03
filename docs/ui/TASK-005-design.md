---
task_id: "TASK-005"
title: "Direção Visual e Experiência do Usuário — Etapa 6: Inteligência Financeira, Fluxo de Caixa Projetado, DRE Operacional, Comparativos Anuais, Consolidador Multi-Contexto, Centros de Custo e Exportações Executivas"
status: "WAITING_APPROVAL"
agent: "frontend-engineer"
skill: "design-craft"
design_direction: "Precision Ledger Editorial — Suíte Executiva & Inteligência Financeira"
related_documents:
  - "docs/product/TASK-005-requirements.md"
  - "docs/architecture/TASK-005-architecture.md"
  - "docs/decisions/TASK-005-adr.md"
  - ".tasks/active/TASK-005.md"
---

# Proposta de Direção Visual e Experiência do Usuário — TASK-005 (Etapa 6)

> **Estado:** `WAITING_APPROVAL` — Documento submetido ao Product Owner antes de qualquer codificação de UI para a Etapa 6 (`AGENTS.md`, Regra Estrita de Aprovação Humana #3).

---

## 1. Resumo Executivo e Princípios de Produto

A Etapa 6 desbloqueia a camada de **Inteligência Financeira** sobre toda a base transacional, de planejamento e de cartões construída nas Etapas 1 a 5. O desafio central de interface é transformar demonstrações analíticas densas (**DRE Operacional**, **Fluxo de Caixa de 30 a 365 dias**, **Comparativos Ano a Ano** e **Consolidador Multimoeda**) em leitura **instantânea, auditável e livre de jargões**, preservando a agilidade absoluta dos lançamentos diários.

### Tradução das Diretrizes do PO (PD-01 a PD-07) em Comportamento de Interface

| Diretriz / Decisão PO | Como a Interface Resolve sem Burocracia |
| :--- | :--- |
| **Agilidade sem rigidez (`QuickEntryDrawer` / cartões)** | Lançamentos continuam sem exigir centro de custo ou classificação contábil manual. Categorias já nascem com classificação DRE inteligente (`PD-01`) e o campo `Centro de custo` fica oculto/discreto dentro de *Mais opções* (ou aparece como opcional apenas quando o contexto possuir centros ativos — `PD-02`). |
| **Clareza entre `Competência` e `Caixa` (`PD-03`)** | No DRE Operacional, um único interruptor segmentado alterna instantaneamente entre **Competência Efetiva** (`Realizado + Pendente/Atrasado + Faturas do vencimento`) e **Somente Liquidado**, exibindo sempre a coluna de comparação com o planejado. |
| **Risco real de caixa no Dia 0 (`PD-04`)** | O Fluxo de Caixa Projetado deduz contas atrasadas no **Dia 0 (Hoje)** com destaque visual explícito e toggle reversível em 1 clique, sobrepondo a curva contínua de **Saldo Bancário Projetado** à linha tracejada de **Saldo Livre Projetado** (descontando reservas). |
| **Transparência cambial e eliminação intercontexto (`PD-05`)** | O Consolidador mostra somente contextos onde o usuário possui `report:read`, alterna entre **Câmbio Histórico por Período** e **Câmbio Constante na Data Base**, exibe popover auditável com as cotações aplicadas (`appliedRates[]`) e destaca as **Transferências internas eliminadas** com selo neutro. |
| **Alertas não-bloqueantes em duas faixas (`PD-07`)** | Consumo orçamentário por categoria ou centro de custo exibe faixa preventiva **âmbar (`>= 85%`)** e alerta destacado **vermelho (`>= 100%`)**, além de avisos de dias negativos no caixa e reservas descobertas, todos clicáveis para inspeção e nunca bloqueantes. |
| **Exportação executiva fiel e auditável (`PD-06`)** | Botões condicionados à permissão `report:export`: download direto de **CSV brasileiro** (UTF-8 BOM, separador `;`, valores `R$ 1.234,56`) e **Impressão Limpa / PDF Executivo** via `@media print` após registro auditado de snapshot (`POST /reporting/export/pdf-snapshot`). |
| **Linguagem 100% humana (`RF-073`)** | Zero siglas contábeis herméticas, zero UUIDs, zero enums crus e inclusão explícita do agrupamento **`"Sem centro de custo"`** para que toda distribuição feche exatamente em `100,00%`. |

---

## 2. Exploração Criativa & Direção Visual (`design-craft`)

Seguindo a skill `design-craft`, foram exploradas três direções arquiteturais e estéticas para a suíte executiva da Etapa 6:

| Critério | Alternativa A: *Modern Fintech Glass* | Alternativa B: *ERP Contábil Rígido* | Alternativa C *(Escolhida)*: *Precision Ledger Editorial* |
| :--- | :--- | :--- | :--- |
| **Estética e Superfície** | Cards flutuantes com sombras profundas, gradientes coloridos e fundo translúcido | Grades densas estilo planilha clássica, múltiplos modais aninhados e jargão fiscal | Papel editorial (`--bg-canvas` / `--bg-surface`), bordas `1px hairline` (`--border-hairline`), respiro intencional e hierarquia tipográfica |
| **Visualização de Dados** | Dependência de bibliotecas pesadas de gráficos com efeitos glow e animações lentas | Somente tabelas estáticas sem leitura de tendência | **Gráficos SVG editoriais sob medida** (zero novas dependências externas), linhas nítidas, áreas sutis e leitura tabular sincronizada |
| **Legibilidade Numérica** | Números centralizados em cards decorativos | Fontes condensadas sem alinhamento de decimais | Fontes tabulares alinhadas à direita (`tabular-nums lining-nums`), sinais consistentes e barras finas de proporção |
| **Impressão / PDF** | Quebra visual grave em PDF (gradientes e fundos escuros desperdiçam tinta) | Exportação acoplada a layout de tela com menus laterais | `@media print` nativo de nível institucional: fundo branco puro, cabeçalho formal, `thead` repetido e zero botões/sidebars |
| **Aderência ao Projeto** | Baixa — cria ruptura com Etapas 1–5 e clichê visual de IA | Baixa — viola a diretriz de agilidade e simplicidade do PO | **Máxima** — evolui `tokens.css`, `Badge.tsx`, `Drawer.tsx` e `AppShell.tsx` com coesão absoluta |

### Decisões Fundamentais da Direção Escolhida

1. **Zero Dependências Externas Novas (Restrição Técnica Respeitada):**
   - `apps/web/package.json` mantém estritamente as dependências já aprovadas (`react`, `lucide-react`, `zod`, `@tailwindcss/vite`).
   - Todos os gráficos (evolução temporal de barras/linhas, gráfico de área/curva dupla do Fluxo de Caixa, donut fino de distribuição por Categoria e barras comparativas YoY) serão construídos como **componentes SVG declarativos, responsivos e acessíveis**, com tooltips posicionados via GPU (`transform`), navegação por teclado (`tabIndex` + `aria-label` nos pontos/fatias) e toggle imediato **"Exibir dados em tabela"** para leitores de tela e conferência exata.
2. **Tipografia e Rigor Tabular:**
   - Valores monetários, percentuais, variações em `p.p.` e datas civis utilizam `.tabular-nums` (`font-variant-numeric: tabular-nums lining-nums`) com alinhamento à direita em todas as colunas financeiras.
   - Títulos executivos mantêm contraste sóbrio (`--text-primary`), rótulos auxiliares em `--text-muted` com tamanho mínimo `11px`–`12px` e contraste WCAG AA+.
3. **Semântica Visual Consistente (`tokens.css`):**

| Papel Semântico na Etapa 6 | Token(s) de `tokens.css` | Uso Visual Específico |
| :--- | :--- | :--- |
| **Receitas / Superávit / Caixa Positivo** | `--semantic-income`, `--semantic-income-bg`, `--semantic-income-border` | Variações favoráveis, badges de saldo superavitário, barras de receita |
| **Curva Principal (Realizado / Saldo Bancário Projetado)** | `--accent-primary`, `--accent-primary-subtle`, `--accent-link` | Série principal de caixa bancário, linha de tendência e aba/filtro ativo |
| **Curva Secundária Tracejada (Saldo Livre Projetado)** | `--flow-neutral` / `--sim-border` (`stroke-dasharray: 5 4`), `--sim-surface` | Linha tracejada do caixa livre após descontar reservas; zona sutil de diferença |
| **Alerta Preventivo (`>= 85%` orçamento / Fatura próxima / Reserva)** | `--semantic-warning`, `--semantic-warning-bg`, `--semantic-warning-border` | Barra de consumo em âmbar, banner preventivo no Dashboard e em Centros de Custo |
| **Alerta Crítico (`>= 100%` estouro / Caixa negativo / Atrasado)** | `--semantic-expense`, `--semantic-expense-bg`, `--semantic-expense-border` | Barra em vermelho carmesim, marcadores de dias negativos e bloco Dia 0 atrasado |
| **Transferências Eliminadas & Itens Neutros no DRE** | `--flow-neutral`, `--flow-neutral-bg`, componente `NeutralDreBadge` | Destaque informativo no Consolidador e legendas de neutralidade de cartão |
| **Superfícies, Separação e Hierarquia de DRE** | `--bg-canvas`, `--bg-surface`, `--bg-surface-subtle`, `--border-hairline`, `--border-strong` | Linhas totalizadoras do DRE (`Receita Líquida`, `Resultado Operacional`) ganham `border-t`/`border-b` em `--border-strong` e fundo `--bg-surface-subtle`, sem poluição de cards aninhados |

---

## 3. Catálogo de Linguagem 100% Humana (`RF-073`) e Permissões

Nenhum enum técnico, código de erro de API, nome de coluna ou UUID será exibido ao usuário final. Os mapeamentos abaixo serão adicionados em `apps/web/src/shared/errors/humanizeError.ts` e `apps/web/src/features/audit/AuditLogPage.tsx`:

### 3.1. Classificação Gerencial no DRE (`DreClassification` e Linhas do DRE)

| Código Interno (`contracts` / API) | Rótulo Humano em Português (`UI` / `CSV` / `PDF`) | Micro-explicação Auxiliar (Tooltip / Subtítulo) |
| :--- | :--- | :--- |
| `GROSS_REVENUE` | **Receita Bruta** | Entradas operacionais totais antes de impostos diretos ou devoluções |
| `REVENUE_DEDUCTION` | **Deduções de Receita** | Impostos sobre faturamento, estornos, descontos concedidos ou devoluções |
| `NET_REVENUE` | **Receita Líquida** | Receita Bruta menos Deduções do período |
| `OPERATIONAL_FIXED` | **Despesas Operacionais Fixas** | Gastos estruturais recorrentes (ex.: aluguel, folha, assinaturas fixas) |
| `OPERATIONAL_VARIABLE` | **Despesas Operacionais Variáveis** | Despesas do dia a dia ou proporcionais à operação e compras cotidianas |
| `OPERATIONAL_EXPENSES` | **Despesas Operacionais** | Soma de Despesas Fixas e Despesas Variáveis |
| `GROSS_OPERATIONAL_RESULT` | **Resultado Antes dos Juros e Encargos** | Resultado gerado pela operação antes de juros e encargos financeiros |
| `FINANCIAL_INCOME` | **Receitas Financeiras** | Rendimentos de aplicações, juros recebidos ou descontos obtidos |
| `FINANCIAL_EXPENSE` | **Despesas Financeiras (Encargos e Juros)** | Encargos de rolagem de cartão, juros rotativos, multa, IOF e tarifas financeiras |
| `FINANCIAL_RESULT` | **Resultado Financeiro Líquido** | Receitas Financeiras menos Despesas Financeiras |
| `NET_OPERATIONAL_RESULT` | **Resultado Operacional Líquido** | Resultado final do período após operação e encargos financeiros |

### 3.2. Regimes, Horizontes, Alertas e Estados Operacionais

| Categoria | Valor Técnico | Texto Humano na UI |
| :--- | :--- | :--- |
| **Regime do DRE** | `EFFECTIVE_COMPETENCE` | **Competência Efetiva** *(Realizado + Confirmado)* |
| **Regime do DRE** | `SETTLED_ONLY` | **Somente Liquidado** *(Efetivamente Pago/Recebido)* |
| **Regime Cambial** | `HISTORICAL_PERIOD` | **Câmbio Histórico por Período** *(Saldos na data base)* |
| **Regime Cambial** | `CONSTANT_AS_OF` | **Câmbio Constante na Data Base** *(Sem variação cambial)* |
| **Bucket sem Centro** | `costCenterId = null` | **Sem centro de custo** |
| **Alerta Orçamento 85%** | `BUDGET_WARNING_85` | **Consumo próximo do teto:** `{nome}` atingiu `{percent}%` do previsto no período |
| **Alerta Orçamento 100%** | `BUDGET_EXCEEDED_100` | **Orçamento ultrapassado:** `{nome}` chegou a `{percent}%` (`{valorRealizado}` de `{valorPrevisto}`) |
| **Alerta Caixa Negativo** | `NEGATIVE_CASH_RISK` | **Atenção ao caixa futuro:** saldo projetado fica negativo em `{data}` (`{menorSaldo}`) |
| **Alerta Reserva Descoberta** | `UNCOVERED_RESERVE` | **Reserva sem cobertura integral:** déficit estimado de `{valor}` em `{data/conta}` |
| **Alerta Fatura / Conta** | `INVOICE_DUE_SOON` / `INVOICE_OVERDUE` / `OVERDUE_PAYABLE` | **Fatura próxima do vencimento** / **Fatura vencida em aberto** / **Conta em atraso aguardando pagamento** |
| **Evento Fluxo de Caixa** | `ENTRY` / `INVOICE` / `RECURRENCE` / `RESERVE_DEPOSIT` | **Lançamento** / **Fatura de cartão** / **Recorrência projetada** / **Aporte em reserva** |
| **Auditoria — Ações** | `REPORT_EXPORTED`, `COST_CENTER_CREATED`, `COST_CENTER_UPDATED` | **Exportação de relatório executivo**, **Criação de centro de custo**, **Atualização de centro de custo** |
| **Auditoria — Entidades** | `financial_report`, `cost_center` | **Relatório financeiro**, **Centro de custo** |
| **Erro de Permissão Exportação** | `FORBIDDEN` (`report:export`) | **Seu perfil possui acesso somente à visualização dos relatórios. A exportação em CSV ou PDF exige permissão de exportação.** |
| **Erro Contexto Não Autorizado** | `FORBIDDEN` (`report:read`) | **Um ou mais contextos selecionados não estão disponíveis para o seu perfil nesta organização.** |

### 3.3. Matriz de Permissões na Interface (`packages/contracts/src/permissions.ts`)

| Capacidade de UI | Permissão Exigida | Comportamento por Papel (`OWNER` / `MANAGER` / `OPERATOR` / `VIEWER`) |
| :--- | :--- | :--- |
| Menu **Relatórios e Inteligência** e rotas `/dashboard`, `/reports/*` | `report:read` | Visível e acessível para `OWNER`, `MANAGER`, `OPERATOR`, `VIEWER`; oculto para `CUSTOM` sem `report:read` |
| Botões **Exportar CSV** e **Imprimir / PDF Executivo** | `report:export` | Visível para `OWNER`, `MANAGER`, `VIEWER`; **oculto** para `OPERATOR` (com guarda no backend + toast humano se acionado) |
| Seleção no **Consolidador Multi-Contexto** | `report:read` por contexto | Lista apenas contextos autorizados ao usuário; bloqueia/filtra qualquer contexto sem permissão |
| Tela e ações de **Centros de Custo** e **Classificação DRE da Categoria** | `category:read` (ver) / `category:manage` (editar) | Botão `+ Novo centro de custo`, `CostCenterDrawer` e seletor `dreClassification` disponíveis apenas com `category:manage` |

---

## 4. Arquitetura de Navegação no `AppShell.tsx` e Rotas (`router.tsx`)

### 4.1. Desbloqueio do Grupo `Relatórios e Inteligência` no `AppShell.tsx`

Na barra lateral esquerda (`AppShell.tsx`), entre o grupo **Planejamento** e **Governança**, será ativado o grupo **`Relatórios e Inteligência`** (condicionado a `hasCtxPerm("report:read")`), destravando a entrada **`Relatórios & DRE`** solicitada e organizando as 5 visões de forma fluida e sem poluição lateral:

```
OPERACIONAL
  • Visão Geral              (/overview)
  • Visão Consolidada        (/consolidated)  ──▶ ganha atalho p/ Consolidador Completo (/reports/consolidated)
  • Extrato & Movimentações  (/ledger)
  • Contas & Conciliação     (/accounts)
  • Cartões & Faturas        (/cards)
  • Transferências           (/transfers)

PLANEJAMENTO
  • Recorrências             (/planning/recurrences)
  • Ciclos Anuais            (/planning/cycles)
  • Compromissos             (/planning/commitments)
  • Reservas                 (/reserves)
  • Simulador What-If        (/planning/projections)

RELATÓRIOS E INTELIGÊNCIA  <── DESBLOQUEADO NA ETAPA 6 (report:read)
  • Relatórios & DRE         (/dashboard)  ── ativa a Suíte Executiva com 5 abas integradas:
      ├─ Dashboard Executivo      (/dashboard)
      ├─ DRE Operacional          (/reports/dre)
      ├─ Fluxo de Caixa           (/reports/cash-flow)
      ├─ Comparativo Anual        (/reports/annual-comparison)
      └─ Consolidador             (/reports/consolidated)

GOVERNANÇA
  • Moedas & Cotações        (/currencies)
  • Contextos & Categorias   (/settings/contexts)  ── ganha Classificação DRE nas Categorias
  • Centros de Custo         (/settings/cost-centers)  <── NOVO (category:read)
  • Equipe & Permissões      (/settings/team)
  • Auditoria                (/audit)
```

> **Padrão de Navegação das 5 Visões (`ReportsSuiteHeader.tsx`):**
> Clicar em **`Relatórios & DRE`** no menu lateral leva à rota `/dashboard` (ou última aba visitada da suíte) e exibe no topo da área de conteúdo uma **barra de abas editorial persistente** com links diretos e URLs próprias (`APP_ROUTES`):
> 1. **Dashboard Executivo** (`/dashboard`)
> 2. **DRE Operacional** (`/reports/dre`)
> 3. **Fluxo de Caixa** (`/reports/cash-flow`)
> 4. **Comparativo Anual** (`/reports/annual-comparison`)
> 5. **Consolidador Multi-Contexto** (`/reports/consolidated`)
>
> Além disso, quando o usuário estiver com a barra lateral expandida em Desktop, um sub-menu discreto e opcional sob `Relatórios & DRE` (ou cliques diretos nas abas superiores + deep-links no `OverviewPage` e `ConsolidatedPage`) garante acesso em 1 clique a qualquer demonstrativo. O item existente `/consolidated` (**Visão Consolidada**) permanece preservado para consulta rápida dos Quatro Saldos patrimoniais e passa a exibir no cabeçalho o botão sutil `"Abrir Consolidador DRE & Câmbio →"` (`/reports/consolidated`).

### 4.2. Rotas a Registrar em `apps/web/src/app/router.tsx`

| Chave em `APP_ROUTES` | Caminho (`pathname`) | Página / Módulo |
| :--- | :--- | :--- |
| `DASHBOARD` | `/dashboard` | `ExecutiveDashboardPage.tsx` |
| `REPORTS_DRE` | `/reports/dre` | `DreReportPage.tsx` |
| `REPORTS_CASH_FLOW` | `/reports/cash-flow` | `CashFlowPage.tsx` |
| `REPORTS_ANNUAL_COMPARISON` | `/reports/annual-comparison` | `AnnualComparisonPage.tsx` |
| `REPORTS_CONSOLIDATED` | `/reports/consolidated` | `ConsolidatedAnalyticsPage.tsx` |
| `COST_CENTERS` | `/settings/cost-centers` | `CostCentersPage.tsx` |

---

## 5. Especificação Visual e Interativa por Módulo

### 5.1. Dashboard Executivo (`/dashboard`) — `ExecutiveDashboardPage.tsx`

**Objetivo:** Panorama decisório imediato para sócios, gestores ou uso pessoal — combina saúde de resultado, evolução no tempo, concentração de gastos e riscos ativos em uma única leitura limpa.

**Endpoint:** `GET /reporting/dashboard?contextIds=&from=&to=&targetCurrency=&costCenterId=`

```
+---------------------------------------------------------------------------------------------------+
| [Abas Suíte: Dashboard Executivo* | DRE Operacional | Fluxo de Caixa | Comparativo | Consolidador] |
+---------------------------------------------------------------------------------------------------+
| Dashboard Executivo                                        [Exportar CSV] [Imprimir / PDF]        |
| Contexto(s): [Empresa Alfa v]  Período: [Este Mês v] (01/11–30/11)  Centro: [Todos v]  Moeda: BRL |
+---------------------------------------------------------------------------------------------------+
| +--------------------+  +--------------------+  +--------------------+  +-----------------------+ |
| | RECEITA LÍQUIDA    |  | DESPESAS TOTAIS    |  | RESULTADO OPERAC.  |  | SALDO LIVRE ATUAL     | |
| | R$ 48.500,00       |  | R$ 31.200,00       |  | + R$ 17.300,00     |  | R$ 26.400,00          | |
| | +12,4% vs mês ant. |  | -3,1% vs mês ant.  |  | Margem líq.: 35,7% |  | Pós-reservas em BRL   | |
| +--------------------+  +--------------------+  +--------------------+  +-----------------------+ |
|                                                                                                   |
| +---------------------------------------------------------+ +-----------------------------------+ |
| | Evolução Mensal (Receitas x Despesas x Resultado)       | | Alertas de Atenção (3)            | |
| | [Gráfico SVG]                       (Ver tabela)        | | +-------------------------------+ | |
| |  60k |    █░                                            | | | [CRÍTICO 108%] Estouro        | | |
| |  40k |    █░   █░   █░   █░   █░                        | | | Marketing ultrapassou teto -> | | |
| |  20k |    █░   █░   █░   █░   █░   ── Linha Resultado   | | +-------------------------------+ | |
| |   0k +------------------------------------------------  | | | [ATENÇÃO 88%] Centro Comercial| | |
| |       Jul  Ago  Set  Out  Nov  Dez                      | | | Próximo do limite mensal ->   | | |
| +---------------------------------------------------------+ | +-------------------------------+ | |
|                                                             | | [CAIXA] Dia 18/12 negativo    | | |
| +----------------------------+ +--------------------------+ | | Simular proteção no Fluxo ->  | | |
| | Distribuição por Categoria | | Por Centro de Custo      | | +-------------------------------+ | |
| |     ╭───╮   Moradia  34,2% | | Administrativo ██████ 42%| +-----------------------------------+ |
| |    │100%│   Folha    28,5% | | Comercial      ████   26%|                                       |
| |     ╰───╯   Operaç.  22,1% | | Projeto Obra   ███    18%|                                       |
| |             Outros   15,2% | | Sem centro     ██     14%|  <-- Sempre soma 100,00% (ADR-020)    |
| +----------------------------+ +--------------------------+                                       |
+---------------------------------------------------------------------------------------------------+
```

**Comportamento e Detalhes de Design:**
- **Alertas Proativos Não-Bloqueantes (`ProactiveAlertDto`):** Ordenados por severidade (`CRITICAL` vermelho em `--semantic-expense-bg` -> `WARNING` âmbar em `--semantic-warning-bg` -> `INFO`). Cada alerta é um item clicável que navega diretamente para o ponto de investigação (ex.: abre `/reports/dre` já filtrado na categoria, `/reports/cash-flow` focado na data de risco, ou `/cards/invoices/:id` para faturas vencendo). Se não houver alertas, exibe estado tranquilo em 1 linha (`"Nenhum estouro orçamentário ou risco de caixa identificado neste período"`).
- **Distribuição por Categoria (Donut SVG Editorial) e por Centro de Custo (Barras Horizontais):**
  - Donut fino (traço `18px`, `gap` sutil entre fatias), valor total centralizado em `.tabular-nums`, hover sincronizado com a tabela de legenda ao lado.
  - Barras horizontais por Centro de Custo incluem indicador discreto da meta mensal (`% consumido`) quando configurada e **sempre** exibem `"Sem centro de custo"` quando houver despesas não vinculadas (`ADR-020`), garantindo soma `100,00%`.

---

### 5.2. DRE Gerencial Operacional (`/reports/dre`) — `DreReportPage.tsx` + `DreDrillDownDrawer.tsx`

**Objetivo:** Demonstrativo de resultado legível para empreendedores e famílias — sem jargões contábeis fechados — onde qualquer número pode ser clicado para abrir os lançamentos exatos que o compõem.

**Endpoints:**
- `GET /reporting/dre?contextIds=&fromYearMonth=&toYearMonth=&granularity=&mode=&targetCurrency=&fxMode=&categoryId=&costCenterId=`
- `GET /reporting/dre/drill-down?...&dreLine=&categoryId=&subcategoryId=`

```
+---------------------------------------------------------------------------------------------------+
| DRE Operacional — Empresa Alfa                           [Exportar CSV] [Imprimir / PDF]          |
| Período: [2026-01] até [2026-11]  Visão: [Mensal | Total]  Centro: [Todos v]  Moeda: [BRL v]      |
| Regime:  (● Competência Efetiva [Realizado + Confirmado]  ○ Somente Liquidado)  [x] Mostrar Orçado|
+---------------------------------------------------------------------------------------------------+
| Linha Gerencial                     |   Set/26  |   Out/26  |   Nov/26  |  Total Período | Orçado |
|-------------------------------------+-----------+-----------+-----------+----------------+--------|
| v (+) Receita Bruta                 | 45.000,00 | 48.000,00 | 52.000,00 |     510.000,00 | 500k   |
|     • Prestação de Serviços     ↗   | 42.000,00 | 45.000,00 | 49.000,00 |     480.000,00 |        |
|     • Venda de Produtos         ↗   |  3.000,00 |  3.000,00 |  3.000,00 |      30.000,00 |        |
| > (-) Deduções de Receita           | -2.700,00 | -2.880,00 | -3.120,00 |     -30.600,00 | -30k   |
|=====================================+===========+===========+===========+================+========|
| (=) Receita Líquida                 | 42.300,00 | 45.120,00 | 48.880,00 |     479.400,00 | 470k   |
|-------------------------------------+-----------+-----------+-----------+----------------+--------|
| v (-) Despesas Operacionais         |-28.000,00 |-29.500,00 |-31.000,00 |    -312.000,00 |-300k   |
|   v Despesas Fixas                  |-18.000,00 |-18.000,00 |-18.500,00 |    -198.000,00 |        |
|     • Aluguel e Condomínio      ↗   | -6.500,00 | -6.500,00 | -6.500,00 |     -71.500,00 |        |
|   v Despesas Variáveis              |-10.000,00 |-11.500,00 |-12.500,00 |    -114.000,00 |        |
|     • Marketing e Tráfego   [108%]↗ | -4.200,00 | -4.800,00 | -5.400,00 |     -48.000,00 | -44,4k |
|=====================================+===========+===========+===========+================+========|
| (=) Resultado Antes Juros/Encargos  | 14.300,00 | 15.620,00 | 17.880,00 |     167.400,00 | 170k   |
|-------------------------------------+-----------+-----------+-----------+----------------+--------|
| v (+/-) Resultado Financeiro        |   -120,00 |   -150,00 |   -480,00 |      -2.100,00 |   0,00 |
|     • Receitas Financeiras          |    200,00 |    210,00 |    180,00 |       2.100,00 |        |
|     • Despesas Financ. (Encargos) ↗ |   -320,00 |   -360,00 |   -660,00 |      -4.200,00 |        |
|=====================================+===========+===========+===========+================+========|
| (=) Resultado Operacional Líquido   | 14.180,00 | 15.470,00 | 17.400,00 |     165.300,00 | 170k   |
|     Margem Líquida (%)              |    33,52% |    34,29% |    35,60% |         34,48% | 36,17% |
+---------------------------------------------------------------------------------------------------+
| [i] Neutro no DRE: transferências internas, aportes em reservas e pagamento de principal de       |
|     faturas anteriores não reduzem nem inflam o resultado operacional.                            |
+---------------------------------------------------------------------------------------------------+
```

**Comportamento e Interações:**
- **Colunas Congeladas (`sticky`):** Na visão mensal (até 12 colunas), a primeira coluna (`Linha Gerencial`) permanece fixa à esquerda e `Total do Período` permanece acessível, com rolagem horizontal suave em telas menores.
- **Expansão em 3 Níveis:** Bloco Gerencial (`Receita Bruta`, `Despesas Fixas`, `Despesas Variáveis`, `Despesas Financeiras`) -> Categoria -> Subcategoria. Estado inicial expande o nível principal e permite `Expandir tudo / Recolher`.
- **Auditoria em 1 Clique (`DreDrillDownDrawer`):** Qualquer valor clicável (indicado ao hover/focus por sublinhado pontilhado e seta discreta `↗`) abre um Drawer lateral direito com:
  - Resumo do filtro (`Novembro/2026 • Despesas Operacionais Variáveis • Marketing • Regime Competência Efetiva`),
  - Lista cronológica dos itens que somam exatamente o valor exibido (data, descrição, conta ou cartão/fatura, centro de custo, valor original e convertido, status humano `Realizado` / `Pendente` / `Atrasado`),
  - Link direto `"Abrir no Extrato →"` ou `"Abrir Fatura →"`.

---

### 5.3. Fluxo de Caixa Realizado e Projetado (`/reports/cash-flow`) — `CashFlowPage.tsx`

**Objetivo:** Mostrar o dinheiro que de fato entrou/saiu no passado (`Realizado`) e antecipar exatamente o comportamento do saldo bancário e do saldo livre nos próximos **30, 60, 90, 180 ou 365 dias**, evitando surpresas com faturas de cartão e contas atrasadas.

**Endpoints:**
- `GET /reporting/cash-flow/realized?contextIds=&accountIds=&from=&to=&groupBy=&targetCurrency=&fxMode=`
- `GET /reporting/cash-flow/projected?contextIds=&horizonDays=&includeOverdueOnDayZero=&liquidAccountsOnly=&includeReserveProjection=&targetCurrency=`

```
+---------------------------------------------------------------------------------------------------+
| Fluxo de Caixa                     [ Realizado | ● Projetado (30 a 365 dias) ]  [CSV] [PDF]       |
| Horizonte: [30d] [60d] [● 90d] [180d] [365d]   Contexto: [Empresa Alfa v]   Moeda: [BRL v]        |
| Filtros: [x] Deduzir atrasados no Dia 0 (Hoje)  [x] Exibir Saldo Livre  [ ] Só contas líquidas    |
+---------------------------------------------------------------------------------------------------+
| +--------------------+  +--------------------+  +--------------------+  +-----------------------+ |
| | SALDO HOJE (DIA 0) |  | MENOR SALDO PROJ.  |  | PONTO DE EQUILÍBRIO|  | DIAS EM CAIXA NEG.    | |
| | R$ 18.400,00       |  | - R$ 2.150,00      |  | 14/01/2027         |  | 4 dias (18/12–21/12)  | |
| | Inclui -1.600 atr. |  | Em 19/12/2026      |  | Superávit líquido  |  | Ver agenda crítica -> | |
| +--------------------+  +--------------------+  +--------------------+  +-----------------------+ |
|                                                                                                   |
| [! Alerta de Risco de Caixa] Entre 18/12 e 21/12 o saldo bancário projetado fica negativo em      |
|    até R$ 2.150,00 devido ao vencimento da fatura Cartão Corporativo + Folha.                     |
+---------------------------------------------------------------------------------------------------+
| Curva de Saldo Projetado (90 dias)     ─── Saldo Bancário Projetado   --- Saldo Livre (pós-reser.)|
| [Gráfico SVG Duplo com linha zero tracejada e área de alerta vermelha sutil quando saldo < 0]     |
|  30k | ───╮                                                              ╭─────────────────────── |
|  15k | ---╰───╮        ╭───────────╮                                 ╭───╯                        |
|   0k |........╰──╮....╭╯...........╰──╮.........╭───────────────────╯............................ |
| -10k |           ╰────╯ (18–21/12)                                                                |
+---------------------------------------------------------------------------------------------------+
| Linha do Tempo Diária (clique no dia para inspecionar movimentações)                              |
|---------------------------------------------------------------------------------------------------|
| > [DIA 0 • Hoje 30/11]  Entradas: +0,00 | Saídas: -1.600,00 | Banco: 18.400,00 | Livre: 13.400,00 |
|   └─ [ATRASADO] 2 contas vencidas acumuladas aplicadas no Dia 0 (-R$ 1.600,00)                    |
| v [18/12/2026]          Entradas: +0,00 | Saídas: -12.400,00| Banco: -1.850,00 | Livre: -6.850,00 |
|     • Fatura Cartão Corporativo (Saldo restante no vencimento) ................... - R$ 4.900,00  |
|     • Folha de Pagamento (Recorrência projetada) ................................. - R$ 7.500,00  |
|     [!] Saldo negativo nesta data                                                                 |
+---------------------------------------------------------------------------------------------------+
```

**Regras Visuais de Destaque:**
- **Modo Realizado:** Exibe filtro por Conta(s), agrupamento `Diário / Semanal / Mensal`, gráfico SVG de barras `Entradas` vs `Saídas` + linha de `Saldo Final`, e tabela de períodos com abertura dos lançamentos liquidados.
- **Modo Projetado (`30d / 60d / 90d / 180d / 365d`):**
  - **Dia 0 (Hoje):** Sempre sinaliza visualmente quando existem contas `Atrasadas` somadas no Dia 0 (`badge` âmbar/vermelho discreto `"Inclui R$ X em contas atrasadas"`), permitindo desmarcar `"Deduzir atrasados no Dia 0"` para simular o fluxo apenas do que vence de hoje em diante (`PD-04`).
  - **Sem dupla contagem de cartão (`PD-05` Etapa 5 + `ADR-021`):** Compras no cartão nunca aparecem na data da compra; apenas o saldo remanescente da fatura aparece na linha do seu `due_date`, identificado com selo `"Fatura de cartão (vencimento)"`.
  - **Curva Dupla SVG:** Linha sólida `--accent-primary` para *Saldo Bancário Projetado* + linha tracejada `--flow-neutral` / `--sim-border` para *Saldo Livre Projetado* (descontando reservas e aportes planejados em `includeReserveProjection`). Pontos abaixo de `R$ 0,00` ganham marcação vermelha discreta e tooltip interativo.

---

### 5.4. Comparativo Anual YoY (`/reports/annual-comparison`) — `AnnualComparisonPage.tsx`

**Objetivo:** Comparar o desempenho mês a mês entre dois anos completos (ex.: `2025` vs `2026`), evidenciando evolução em valores nominais (`R$`), variação percentual (`%`) e ganho/perda de margem em pontos percentuais (`p.p.`).

**Endpoint:** `GET /reporting/yoy?contextIds=&years=2025,2026&targetCurrency=&fxMode=&costCenterId=`

**Composição da Tela:**
1. **Cabeçalho de Filtros:** Seleção de `Ano Comparado A` (ex.: `2025`) e `Ano Base B` (ex.: `2026`), Centro de Custo opcional, Moeda Alvo e Regime Cambial (`Câmbio Histórico` vs `Câmbio Constante`).
2. **Cards de Síntese YoY (4 cards):** Receita Líquida (`2026 vs 2025` + Δ% em verde/vermelho), Despesas Totais, Resultado Operacional e Diferença de Margem (`+1,82 p.p.`).
3. **Gráfico SVG Comparativo Mês a Mês:** Barras duplas emparelhadas de Jan a Dez (Ano anterior em `--flow-neutral` mais suave; Ano atual em `--accent-primary`) com alternância entre métrica `Resultado`, `Receitas` e `Despesas`.
4. **Tabela Mensal Detalhada (Jan–Dez + Total Anual):**
   - Colunas: `Mês`, `Receita {AnoA}`, `Receita {AnoB}`, `Var. Receita (R$ / %)`, `Despesa {AnoA}`, `Despesa {AnoB}`, `Var. Despesa (R$ / %)`, `Resultado {AnoA}`, `Resultado {AnoB}`, `Margem {AnoA}`, `Margem {AnoB}`, `Δ Margem (p.p.)`.
5. **Blocos Expansíveis Inferiores:** *Comparativo YoY por Categoria* e *Comparativo YoY por Centro de Custo* ordenáveis pela maior variação nominal ou percentual.

---

### 5.5. Consolidador Multi-Contexto (`/reports/consolidated`) — `ConsolidatedAnalyticsPage.tsx`

**Objetivo:** Unificar múltiplos contextos autorizados (`report:read`) — mesmo em moedas diferentes (`BRL`, `USD`, `EUR`) — em uma leitura consolidada auditável, sem inflar receitas nem despesas com transferências entre eles.

**Endpoint:** `GET /reporting/consolidated?contextIds=&fromYearMonth=&toYearMonth=&asOfDate=&targetCurrency=&fxMode=`

```
+---------------------------------------------------------------------------------------------------+
| Consolidador Multi-Contexto                                         [Exportar CSV] [Imprimir/PDF] |
| Contextos selecionados: [● Empresa Brasil (BRL)] [● Consultoria Global (USD)] [● Pessoal (BRL)]   |
| Período: [2026-11 v]   Data base saldos: [30/11/2026]   Moeda: [BRL v]                            |
| Câmbio: (● Histórico por período / Saldos na data base  ○ Constante em 30/11)  [Cotações (1) v]   |
+---------------------------------------------------------------------------------------------------+
| [⇆ Neutro no DRE] Transferências internas eliminadas: R$ 4.000,00                                |
| Movimentações intercontexto entre os contextos selecionados não são somadas em receitas/despesas. |
+---------------------------------------------------------------------------------------------------+
| +--------------------+  +--------------------+  +--------------------+  +-----------------------+ |
| | SALDO BANCÁRIO     |  | RECEITA CONSOLIDADA|  | DESPESA CONSOLIDADA|  | RESULTADO CONSOLIDADO | |
| | R$ 35.000,00       |  | R$ 35.000,00       |  | R$ 19.000,00       |  | + R$ 16.000,00        | |
| +--------------------+  +--------------------+  +--------------------+  +-----------------------+ |
|                                                                                                   |
| Participação por Contexto (valores originais e convertidos em BRL)                                |
|---------------------------------------------------------------------------------------------------|
| Contexto           | Moeda | Saldo Orig. | Saldo em BRL | Receitas BRL | Despesas BRL | Resultado |
|--------------------|-------|-------------|--------------|--------------|--------------|-----------|
| ● Empresa Brasil   | BRL   | 20.000,00   |    20.000,00 |    30.000,00 |   -15.000,00 | 15.000,00 |
| ● Consultoria Glob.| USD   |  2.000,00   |    10.000,00 |     5.000,00 |    -1.000,00 |  4.000,00 |
| ● Pessoal          | BRL   |  5.000,00   |     5.000,00 |         0,00 |    -3.000,00 | -3.000,00 |
|--------------------|-------|-------------|--------------|--------------|--------------|-----------|
| (=) TOTAL          | BRL   |      —      |    35.000,00 |    35.000,00 |   -19.000,00 | 16.000,00 |
+---------------------------------------------------------------------------------------------------+
```

**Regras de Transparência Visual:**
- **Seleção Segura:** Só lista e permite marcar contextos para os quais o usuário possui `report:read`.
- **Popover `Cotações aplicadas (N)`:** Ao clicar no chip no cabeçalho, abre popover listando `USD → BRL: 5,0000` (data de vigência, fonte `PTAX` / `MANUAL`), reforçando a auditabilidade determinística (`PD-05`).
- **Destaque das Transferências Internas Eliminadas:** Exibido permanentemente com `NeutralDreBadge` e tokens `--flow-neutral*`, deixando claro por que `R$ 4.000,00` transferidos entre contextos selecionados não aparecem como receita nem como despesa consolidada (e exibindo `R$ 0,00` com explicação quando não houver transferências no recorte).

---

### 5.6. Gestão de Centros de Custo (`/settings/cost-centers`) e Integração Sem Atrito

**Endpoints:**
- `GET /contexts/:contextId/cost-centers?includeInactive=false` (`category:read`)
- `POST /contexts/:contextId/cost-centers` (`category:manage`)
- `PATCH /cost-centers/:costCenterId` (`category:manage`)

**Tela `CostCentersPage.tsx` + `CostCenterDrawer.tsx`:**
- Seletor de Contexto no topo, switch `Mostrar arquivados`, botão `+ Novo centro de custo` (somente com `category:manage`).
- Lista editorial com `Nome`, `Código` opcional (ex.: `ADM`, `COM-01`), `Descrição` opcional, `Teto Mensal` (opcional, em moeda do contexto), **Consumo Atual do Mês** com barra de progresso (`role="progressbar"`, `aria-valuenow`, `aria-valuemin="0"`, `aria-valuemax="100"` — padrão `--accent-primary`, âmbar `--semantic-warning` em `>= 85%`, vermelho `--semantic-expense` em `>= 100%`), badge `Ativo` / `Arquivado`, e botão `Editar`.
- **Integração na `ContextsCategoriesPage.tsx` (`PD-01`):** No modal/formulário de **Categoria Pai** (para quem tem `category:manage`), acrescenta campo `<select>` **"Classificação no DRE"** já pré-selecionado automaticamente pelo sistema (`Receita Bruta` ou `Despesa Operacional Variável`), com texto simples explicando que a alteração é opcional.
- **Integração nos Fluxos Operacionais (`PD-02`):**
  - `QuickEntryDrawer.tsx`: Campo `<select>` `"Centro de custo (opcional)"` — valor padrão `"Sem centro de custo"` — fica dentro da seção colapsável **`Mais opções`** (e exibe a lista apenas quando o contexto selecionado possuir ao menos 1 centro ativo), preservando 100% a velocidade do lançamento diário.
  - `CardPurchaseDrawer.tsx`, `RecurrenceDrawer` e `CommitmentModal`: Campo opcional compacto `"Centro de custo (opcional)"` igualmente não obrigatório (padrão `"Sem centro de custo"`), exibido discretamente quando existirem centros de custo ativos no contexto.

---

### 5.7. Exportações Executivas (`CSV Brasileiro` e `Impressão Limpa / PDF Executivo`)

**Endpoints:**
- `POST /reporting/export/csv` (`report:export`) -> `{ reportType, filters }`
- `POST /reporting/export/pdf-snapshot` (`report:export`) -> `{ reportType, filters }` -> `PrintReportSnapshotDto`

1. **Exportação CSV (`PD-06`):**
   - Aciona `POST /reporting/export/csv`, gera download automático do arquivo `.csv` com codificação **UTF-8 BOM**, separador **ponto e vírgula (`;`)** e valores monetários exatos no padrão brasileiro (`R$ 1.234,56`), garantindo abertura imediata sem desconfiguração no Excel em PT-BR e registrando `REPORT_EXPORTED` em auditoria.
2. **Modo de Impressão Limpa / PDF Executivo (`@media print` + `PrintReportLayout.tsx`):**
   - Ao clicar em **`Imprimir / PDF Executivo`**, o frontend chama primeiro `POST /reporting/export/pdf-snapshot` (validando permissão `report:export` no backend e gravando a trilha de auditoria com usuário, filtros e data/hora de emissão).
   - Em seguida, renderiza o layout limpo de impressão (`PrintReportLayout.tsx`) com CSS `@media print`:
     - Oculta integralmente sidebar, topbar, abas da suíte, botões de filtro/exportação e nav mobile (`[data-no-print] { display: none !important; }`).
     - Exibe cabeçalho executivo institucional (`Organização`, `Contexto(s)`, `Título do Demonstrativo`, `Período`, `Moeda e Regime`, `Emitido por [Nome] em DD/MM/AAAA às HH:mm`).
     - Força fundo branco puro (`#ffffff`), texto preto/grafite de alto contraste, `thead { display: table-header-group; }`, `tr { break-inside: avoid; }`, margens `@page { size: A4; margin: 14mm; }` (ou `landscape` opcional no DRE de 12 meses), e dispara `window.print()`.

```
+-----------------------------------------------------------------------------------+
| [CABECALHO DE IMPRESSAO A4 / PDF EXECUTIVO]                                       |
| Organização: Grupo Alfa Ltda.                  Emitido em: 30/11/2026 às 14:22   |
| Demonstrativo: DRE Operacional — Empresa Alfa  Por: Ana Beatriz (Visualizador)    |
| Período: Novembro/2026 | Moeda: BRL | Regime: Competência Efetiva                 |
+-----------------------------------------------------------------------------------+
| Linha Gerencial                                  |      Realizado |       Orçado  |
|--------------------------------------------------+----------------+---------------|
| (+) Receita Bruta                                |   R$ 52.000,00 |  R$ 50.000,00 |
| (-) Deduções de Receita                          |   -R$ 3.120,00 |  -R$ 3.000,00 |
| (=) Receita Líquida                              |   R$ 48.880,00 |  R$ 47.000,00 |
| ...                                              |                |               |
| (=) Resultado Operacional Líquido                |   R$ 17.400,00 |  R$ 17.000,00 |
|     Margem Líquida (%)                           |         35,60% |        36,17% |
+-----------------------------------------------------------------------------------+
| Documento gerado pelo Controle Financeiro — Valores em moeda oficial sem arred.   |
+-----------------------------------------------------------------------------------+
```

---

## 6. Responsividade, Acessibilidade (WCAG 2.1 AA+) e Motion

- **Desktop Largo (`1440px+`):** Grade de 4 KPIs em linha, gráficos lado a lado em 12 colunas (`7/5` ou `6/6`), tabelas analíticas de até 12 meses com total fixo e leitura confortável sem cortes.
- **Tablet (`768px–1023px`):** KPIs em grid `2x2`, gráficos empilhados em largura total, tabelas com coluna de rótulo congelada (`sticky left-0`) e scroll horizontal suave.
- **Mobile (`360px–767px`):** KPIs em coluna única ou pares compactos, barra de filtros colapsável em chips/drawer de filtros, abas da suíte em faixa rolável horizontalmente (`snap-x`), barras horizontais de centro de custo e linha do tempo diária do Fluxo de Caixa em cards de leitura vertical clara sem overflow horizontal global.
- **Acessibilidade WCAG 2.1 AA+:**
  - Gráficos SVG possuem `role="img"`, `aria-label` descritivo, pontos focáveis via teclado (`Tab` + tooltip acessível) e botão **"Ver dados em tabela"** garantindo equivalência completa para leitores de tela.
  - Barras de consumo de Centros de Custo utilizam `role="progressbar"`, `aria-valuenow`, `aria-valuemin`, `aria-valuemax` e texto percentual visível (cor nunca é o único sinalizador).
  - Contraste rigorosamente validado entre texto e fundos âmbar/carmesim nos alertas (`--semantic-warning` / `--semantic-expense`).
- **Motion & Performance:**
  - Transições sutis (`120ms–200ms`, `--ease-precision`) apenas em `opacity` e `transform` para drawers, popovers e barras.
  - `@media (prefers-reduced-motion: reduce)` desativa todas as transições e animações de gráficos/drawers (`index.css`).

---

## 7. Pontos de Validação para o Product Owner (`WAITING_APPROVAL`)

Solicitamos sua validação sobre a direção visual e os 3 pontos estruturais abaixo antes de iniciar a implementação:

1. **Navegação Unificada da Suíte Executiva (`AppShell.tsx`):**
   - Confirmar a ativação do grupo **`Relatórios e Inteligência`** no menu lateral com **`Relatórios & DRE`** integrado à barra horizontal de 5 abas (`Dashboard Executivo` `/dashboard`, `DRE Operacional` `/reports/dre`, `Fluxo de Caixa` `/reports/cash-flow`, `Comparativo Anual` `/reports/annual-comparison`, `Consolidador` `/reports/consolidated`), somado a **`Centros de Custo`** (`/settings/cost-centers`) em **Governança** e preservação da rota rápida `/consolidated` com link direto ao Consolidador completo.
2. **Gráficos SVG Editoriais Nativos (Zero Novas Bibliotecas):**
   - Confirmar o uso de componentes SVG próprios, leves, acessíveis e compatíveis com tema claro/escuro e `@media print`, evitando adicionar bibliotecas externas de gráficos ao projeto.
3. **Zero Atrito nos Lançamentos Diários (`QuickEntryDrawer`):**
   - Confirmar que o seletor facultativo `Centro de custo` permaneça discreto dentro de **`Mais opções`** no lançamento rápido (e oculto quando o contexto ainda não tiver centros de custo cadastrados), mantendo o fluxo diário livre de cliques extras.

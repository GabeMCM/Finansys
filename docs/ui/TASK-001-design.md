# TASK-001 — Proposta de Direção Visual, Design System e Arquitetura de Interface (UX/UI)

- **ID da Demanda:** TASK-001
- **Produto:** SaaS de Gestão Financeira Multiempresa / Multicontexto
- **Status:** `WAITING_APPROVAL` (Submetido ao Product Owner para validação antes da implementação frontend)
- **Data:** 2026-11-27
- **Responsável:** Frontend Engineer & UI Designer (`design-craft`)
- **Documentos de Referência:**
  - Requisitos Aprovados: [TASK-001-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-001-requirements.md)
  - Arquitetura Técnica: [TASK-001-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-001-architecture.md)
  - Decisões Arquiteturais: [TASK-001-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-001-adr.md)
  - Controle da Tarefa: [TASK-001.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-001.md)

---

## 1. Compreensão do Produto, Personas e Invariantes Visuais

### 1.1. Tensão Central de Design
O produto substitui planilhas financeiras independentes usadas por pessoas físicas, famílias, autônomos e pequenas empresas. A interface precisa resolver uma tensão clara de design:

> **Como oferecer a densidade informacional, a precisão numérica e a velocidade operacional de uma planilha bem estruturada, sem parecer um ERP cinzento burocrático e sem cair nos clichês de apps fintech genéricos (cards flutuantes excessivos, gradientes decorativos, gráficos vazios de utilidade e formulários longos)?**

### 1.2. Mapeamento das Personas na Interface

| Persona | Foco Principal na UI | Atrito que o Design Deve Eliminar |
| :--- | :--- | :--- |
| **Proprietário (Titular)** | Alternar rapidamente entre `Pessoal`, `Família` e `Empresa`; acompanhar consolidação, conciliações e permissões | Risco de lançar despesa pessoal em conta da empresa por falta de sinalização contextual; telas lentas para conciliar várias contas |
| **Gestor Financeiro** | Conciliação bancária, análise de `Planejado vs. Realizado`, liquidações parciais e organização de categorias | Sobrescrita visual do planejado original; dificuldade em rastrear divergências entre extrato e sistema |
| **Operador Financeiro** | Lançamento diário rápido de despesas, receitas e comprovantes | Formulários longos com 12 campos obrigatórios; perda de contexto da tabela atual ao registrar um gasto |
| **Visualizador / Auditor** | Leitura limpa de extratos, comparação entre contextos e conferência de trilha de auditoria | Poluição por botões desabilitados invasivos; dificuldade para distinguir o que foi movimentação real, transferência neutra ou estorno |

### 1.3. Regras Financeiras Inegociáveis Traduzidas em Linguagem Visual
Para que a interface eduque e proteja a integridade financeira definida nos requisitos (`RF-011` a `RF-066` e `ADR-006`), seis invariantes visuais governam todas as telas:

1. **Contexto Sempre Inequívoco (Anti-Mistura Patrimonial):** Toda tela exibe uma âncora cromática e textual discreta do contexto ativo (`Pessoal`, `Família`, `Empresa`, `Autônomo` ou `Consolidado`). O botão de novo lançamento sempre carrega o nome do contexto destino.
2. **Separação Visual entre Obrigação (`Planejado vs. Realizado`) e Razão Bancário (`Extrato Real`):** A tabela de obrigações (`financial_entries`) nunca se confunde com o razão cronológico da conta (`ledger_movements`), refletindo o `ADR-006` com abas e colunas distintas.
3. **Neutralidade Visível de Transferências e Aportes:** Transferências intra/intercontexto (e reservas no Marco 2) recebem codificação cromática **ardósia neutra** (`--flow-neutral`) e selo `"Neutra no DRE"`, nunca usando as cores verde de receita ou vermelha de despesa em totais consolidados.
4. **Imutabilidade Visível (Zero Exclusão Silenciosa):** Lançamentos liquidados não possuem ícone de lixeira. A ação disponível é explicitamente `Estornar` (gerando registro `REVERSAL` rastreável) ou `Conciliar`.
5. **Planejado Imutável ao Lado do Realizado:** Quando uma conta de R$ 200,00 é paga por R$ 240,00 (`Cenário 04`), ambos os valores permanecem visíveis lado a lado com chip de desvio (`+R$ 40,00 · +20,0%`).
6. **Alertas Informativos, Nunca Punitivos:** O alerta de **Reserva Descoberta** (`RF-040`) e o fallback de cotação em feriados (`RF-061`) aparecem com destaque sóbrio e acionável sem jamais bloquear o registro da realidade financeira.

---

## 2. Exploração Criativa e Direção Visual Proposta

### 2.1. Alternativas Consideradas

| Alternativa | Conceito Estético | Motivo da Decisão |
| :--- | :--- | :--- |
| **A. Fintech Consumer Card-Centric** *(Descartada)* | Cards grandes arredondados (`16px+`) com sombras difusas, ícones coloridos circulares, acentos azul-violeta vibrantes e gráficos decorativos no topo | Sofre da "síndrome do card infinito"; desperdiça área útil de tela; obriga rolagem excessiva para gerenciar dezenas de lançamentos e mascara erros de alinhamento numérico |
| **B. ERP Clássico Monocromático** *(Descartada)* | Grades cinzentas densas com bordas duplas pesadas, modais em cascata e menus hierárquicos profundos | Alta carga cognitiva para uso pessoal/familiar; lentidão nos fluxos rápidos do dia a dia (viola `RNF-012`); aparência datada para produto SaaS comercial |
| **C. Precision Ledger Editorial** *(Escolhida)* | **Instrumento financeiro de precisão inspirado em livros-razão suíços modernos e plataformas analíticas contemporâneas (ex.: Stripe, Linear, Wise Business)** | Combina superfícies planas organizadas por linhas divisórias estruturais (`1px` *hairlines*), fundo mineral quente suave (reduz fadiga ocular), tipografia tabular rigorosa e gavetas rápidas sobrepostas sem perder o contexto da tabela |

### 2.2. Princípios Estéticos da Direção Escolhida (*Precision Ledger Editorial*)

- **Superfícies Planas e *Hairlines* no Lugar de Cards Infinitos:** A hierarquia nasce de contraste sutil de superfícies (`canvas` vs. `surface`), espaçamento negativo intencional e linhas divisórias `1px`. Sombras existem apenas para camadas realmente flutuantes (`Drawer`, `Popover`, `Dropdown`).
- **Papel Mineral e Tinta de Alto Contraste:** Em vez de `#FFFFFF` ofuscante sobre `#F3F4F6` genérico, o fundo base usa um tom quente mineral sutil (`#F7F7F5` — *Ledger Alabaster*) com superfícies de dados em branco limpo (`#FFFFFF`) e texto em grafite profundo (`#14171A`).
- **Sobriedade Cromática com Acento Petróleo Institucional:** A cor primária interativa é **Azul Petróleo Prussiano (`#164E63`)**, transmitindo solidez contábil e evitando o clichê roxo/azul elétrico. Cores semânticas (verde musgo, carmesim contido, âmbar queimado) são dosadas estritamente em valores, status e alertas reais.
- **Alinhamento Contábil Rigoroso:** Todo valor monetário, taxa cambial (`NUMERIC(18,8)`), data civil (`YYYY-MM-DD`) e percentual de variação utiliza `font-variant-numeric: tabular-nums lining-nums`, alinhado à direita em colunas tabulares.

### 2.3. Antipadrões Explicitamente Banidos
- **Proibido:** Cores neon/fluorescentes, gradientes decorativos em cabeçalhos ou botões, `backdrop-blur` (*glassmorphism*) sem necessidade estrutural, bordas `rounded-full` em botões retangulares ou cards, gráficos meramente ilustrativos sem dado acionável e ícones decorativos preenchendo espaço vazio.

---

## 3. Design System & Tokens Fundamentais

### 3.1. Paleta de Cores Semântica (Com Contraste WCAG Verificado)

#### Modo Claro (Padrão de Trabalho Diurno)

| Token CSS | Hex | Aplicação Estrita | Contraste Verificado (WCAG 2.1) |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#F7F7F5` | Fundo geral da aplicação e área externa do shell | — |
| `--bg-surface` | `#FFFFFF` | Área principal de tabelas, painéis de razão, formulários e drawers | — |
| `--bg-surface-subtle` | `#F0F1EE` | Cabeçalhos de tabela, barras de filtro, hover em linhas, inputs em repouso | — |
| `--bg-surface-active` | `#E7E8E4` | Item de navegação selecionado, linha selecionada | — |
| `--border-hairline` | `#E2E3DE` | Divisórias `1px` de grade, separadores de seção e células | — |
| `--border-strong` | `#C7C9C2` | Fechamentos contábeis (totais/subtotais), borda de hover em campos | — |
| `--border-input` | `#828980` | Borda padrão de campos editáveis, checkboxes e switches | `3.60:1` em `#FFFFFF` / `3.35:1` em `#F7F7F5` (AA UI) |
| `--text-primary` | `#14171A` | Títulos, valores monetários principais, descrições de lançamento | `17.99:1` em `#FFFFFF` / `16.77:1` em `#F7F7F5` (AAA) |
| `--text-secondary` | `#4A525D` | Datas, categorias, rótulos de campo, colunas secundárias | `7.91:1` em `#FFFFFF` / `7.37:1` em `#F7F7F5` (AAA) |
| `--text-muted` | `#5D6672` | Metadados, placeholders, rótulos `11px` uppercase, saldo anterior discreto | `5.82:1` em `#FFFFFF` / `5.13:1` em `#F0F1EE` (AA+) |
| `--accent-primary` | `#164E63` | Botão primário (`Novo Lançamento`, `Confirmar`), links ativos, anel de foco | `9.11:1` texto `#FFFFFF` sobre fundo (AAA) |
| `--accent-primary-hover` | `#0F3A4A` | Estado hover/pressed do acento primário | — |
| `--accent-primary-subtle` | `#E6F0F3` | Fundo sutil de item ativo, chips selecionados (`7.87:1` com `--accent-primary`) | `7.87:1` |
| `--semantic-income` | `#15693F` | Receitas, entradas de caixa, variação favorável, saldo conciliado | `6.72:1` em `#FFFFFF` (AA+) |
| `--semantic-income-bg` | `#EAF4EE` | Fundo de badge `Realizado` / `Conciliado` (`5.98:1` com `--semantic-income`) | `5.98:1` |
| `--semantic-expense` | `#B42318` | Despesas, saídas, status `Atrasado`, divergência negativa crítica | `6.57:1` em `#FFFFFF` (AA+) |
| `--semantic-expense-bg` | `#FEF2F2` | Fundo de badge `Atrasado` / erro crítico (`6.01:1` com `--semantic-expense`) | `6.01:1` |
| `--semantic-warning` | `#854000` | Alerta **Reserva Descoberta**, fallback de cotação feriado, pendência próxima | `7.69:1` em `#FFFFFF` / `7.28:1` em `#FFF8EB` (AAA) |
| `--semantic-warning-bg` | `#FFF8EB` | Fundo do banner de alerta `Reserva Descoberta` e badge FX fallback | `7.28:1` |
| `--semantic-warning-border` | `#E8BA74` | Borda externa do banner de alerta (combinada com filete `3px` `#B45309`) | — |
| `--flow-neutral` | `#334866` | Transferências intra/intercontexto, aportes em reserva, ajuste patrimonial neutro | `8.20:1` em `#EDF1F7` (AAA) |
| `--flow-neutral-bg` | `#EDF1F7` | Fundo de badge `Transferência` / `Neutro no DRE` | `8.20:1` |

#### Modo Escuro (Suporte Arquitetural Opcional — *Deep Slate Ink*)
Mantém a mesma sobriedade sem neon, com alternância persistida em preferência do usuário:

| Token CSS (Dark) | Hex | Aplicação | Contraste Verificado |
| :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#0E1114` | Fundo base escuro | — |
| `--bg-surface` | `#15191E` | Superfícies de tabela e drawers | — |
| `--bg-surface-subtle` | `#1C2128` | Cabeçalhos de tabela e hover | — |
| `--border-hairline` | `#282F38` | Hairlines estruturais | — |
| `--border-input` | `#646F7C` | Borda de inputs interativos | `3.45:1` em `#15191E` / `3.16:1` em `#1C2128` (AA UI) |
| `--text-primary` | `#ECEFF4` | Texto e valores principais | `15.31:1` em `#15191E` (AAA) |
| `--text-secondary` | `#A7B1BE` | Rótulos e colunas secundárias | `8.13:1` em `#15191E` (AAA) |
| `--text-muted` | `#8C96A5` | Metadados e placeholders | `5.90:1` em `#15191E` (AA+) |
| `--accent-primary` | `#1B6A85` | Botões primários (`#FFFFFF` sobre fundo) | `6.09:1` |
| `--accent-link` | `#5BB5CF` | Links, ícones ativos e anel `:focus-visible` | `7.53:1` em `#15191E` (AAA) |
| `--semantic-income` | `#57C48B` | Entradas / Receitas (verde contido sem neon) | `8.13:1` em `#15191E` / `7.31:1` em `#13261D` |
| `--semantic-expense` | `#F2746B` | Saídas / Atrasos | `6.29:1` em `#15191E` / `6.09:1` em `#2B1617` |
| `--semantic-warning` | `#F2B256` | Reserva Descoberta / Fallback FX | `9.48:1` em `#15191E` / `8.68:1` em `#291F12` |
| `--flow-neutral` | `#8CA8CC` | Transferências e neutros patrimoniais | `7.22:1` em `#15191E` |

### 3.2. Codificação Cromática Estrita de Contextos Financeiros
Para mitigar o erro operacional de lançar movimentações no contexto errado, cada tipo de `FinancialContext` (`RF-005`) possui uma cor identificadora aplicada **exclusivamente** no filete superior de `3px` da topbar contextual, no ponto marcador de `6px` do seletor e na tag de origem da visão consolidada:

| `contextType` | Token | Hex (Light) | Contraste em `#FFFFFF` | Significado Visual |
| :--- | :--- | :--- | :--- | :--- |
| `PERSONAL` | `--ctx-personal` | `#2B5B84` | `7.16:1` | Azul Cobalto Sóbrio (Finanças Pessoais) |
| `FAMILY` | `--ctx-family` | `#246353` | `7.04:1` | Verde Sálvia Profundo (Finanças Familiares) |
| `BUSINESS` | `--ctx-business` | `#544280` | `8.51:1` | Índigo Executivo Contido (Empresa / PJ) |
| `FREELANCE` | `--ctx-freelance` | `#854B14` | `6.97:1` | Ocre Terracota (Profissional Autônomo) |
| `OTHER` | `--ctx-other` | `#4A525D` | `7.91:1` | Ardósia Neutro |
| `CONSOLIDATED` | `--ctx-consolidated` | `#14171A` | `17.99:1` | Grafite (Visão Consolidada Multi-contexto) |

### 3.3. Tipografia e Disciplina Numérica

| Papel Tipográfico | Família | Propriedades CSS | Uso |
| :--- | :--- | :--- | :--- |
| **Interface & Texto** | `'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif` | Antialiasing limpo, tracking padrão | Navegação, formulários, descrições, botões |
| **Números em Texto e KPIs** | `'Inter'` + `font-variant-numeric: tabular-nums lining-nums` | Dígitos de largura fixa e mesma altura | Faixa dos 4 saldos, valores em tabelas, contadores, desvios `%` |
| **Precisão Contábil & Códigos** | `'JetBrains Mono', 'IBM Plex Mono', ui-monospace, monospace` | `font-variant-numeric: tabular-nums zero` | Códigos ISO (`BRL`, `USD`, `JPY`), taxas `5.50000000`, datas civis `2026-11-27`, IDs/hashes de auditoria e saldos em colunas do Razão Bancário |

#### Escala Tipográfica Modular

| Token | Tamanho / Entrelinha | Peso | Letter-Spacing | Aplicação Principal |
| :--- | :--- | :--- | :--- | :--- |
| `--text-2xl` | `26px / 32px` | `600` | `-0.025em` | Saldo principal na faixa de resumo / header da conta |
| `--text-xl` | `20px / 28px` | `600` | `-0.02em` | Títulos de página (`Extrato`, `Conciliação`) e KPIs secundários |
| `--text-lg` | `16px / 24px` | `600` | `-0.015em` | Títulos de Drawer, cabeçalhos de seção, totalizadores de tabela |
| `--text-base` | `14px / 20px` | `400 / 500` | `-0.005em` | Campos de formulário, leitura padrão, corpo de alertas |
| `--text-sm` | `13px / 18px` | `400 / 500` | `0em` | **Padrão de densidade em células de tabela, filtros e badges** |
| `--text-xs` | `11px / 16px` | `500 / 600` | `+0.04em` (uppercase) | Cabeçalhos de coluna (`<th>`), rótulos de contexto, códigos ISO |

#### Regras de Formatação Monetária no Frontend (Integração `packages/money`)
- Valores vêm da API como `amountMinor: integer` + `currencyCode: string` (`ADR-003`).
- A formatação nunca usa `parseFloat`: utiliza exclusivamente o formatador determinístico de `packages/money` respeitando `minorUnits` da moeda (2 casas para `BRL`/`USD`/`EUR`, 0 casas para `JPY`/`PYG`, 3 para `KWD`).
- Colunas monetárias são **sempre alinhadas à direita**, com sinal explícito (`-R$ 240,00` ou `+R$ 3.500,00` quando variação/diferença) e símbolo da moeda alinhado ou exibido em sufixo discreto quando a coluna mistura moedas.

### 3.4. Grid, Espaçamento, Raios e Elevação

- **Sistema Base:** Múltiplos de **4px** (`4`, `8`, `12`, `16`, `20`, `24`, `32`, `40`, `48px`).
- **Densidade de Tabela (`DataLedgerTable`):**
  - Altura padrão da linha: `40px` (compacta: `34px`, confortável em telas sensíveis ao toque: `48px`).
  - Padding horizontal de célula: `12px` (`16px` nas extremidades da tabela).
- **Raios de Borda Contidos (Sem Pílulas Excessivas):**
  - `--radius-xs`: `3px` (tags de contexto, badges de situação, selos `NEUTRO DRE`)
  - `--radius-sm`: `6px` (botões, inputs, tabs segmentadas, itens de menu)
  - `--radius-md`: `8px` (painéis estruturais, banners de alerta, modais/dialogs)
  - `--radius-drawer`: `0px` nas bordas encostadas à viewport, `8px` nos cantos internos ou bottom-sheets (`12px` superior no mobile).
- **Elevação Contida:**
  - Nível 0 (plano + `1px solid var(--border-hairline)`): tabelas, faixas de resumo, blocos de página.
  - Nível 1 (`0 2px 6px rgba(20, 23, 26, 0.06), 0 0 0 1px var(--border-hairline)`): menus dropdown, tooltips, datepickers, conversor FX popover.
  - Nível 2 (`-8px 0 24px rgba(20, 23, 26, 0.10)`): Drawers laterais (`Quick Entry`, `Detalhe do Lançamento`) e modais de confirmação crítica.

### 3.5. Recomendação Técnica de Estilização (`apps/web`)
Alinhado ao `ADR-001` e à restrição de não introduzir bibliotecas supérfluas:
- **Design Tokens:** Arquivo central `apps/web/src/styles/tokens.css` declarando todas as CSS Custom Properties (`:root` + `[data-theme="dark"]`).
- **Layout & Estilo:** **Tailwind CSS v4** mapeando diretamente os tokens semânticos via `@theme` (evitando cores arbitrárias soltas nos componentes) **ou CSS Modules** com utilitários de layout; a escolha entre os dois é transparente para a especificação visual.
- **Ícones:** `lucide-react` com traço fino consistente (`strokeWidth={1.75}`, tamanho `16px` em botões/tabelas e `18px` na sidebar), usados **somente** com valor funcional.
- **Primitivos de Acessibilidade:** Uso pontual de primitivos headless leves (ex.: `@radix-ui/react-dialog`, `@radix-ui/react-popover` ou implementação nativa `<dialog>` + focus trap testado) para garantir 100% de acessibilidade ARIA e navegação por teclado em comboboxes, dropdowns e drawers.

---

## 4. Arquitetura de Navegação e App Shell Multiempresa / Multicontexto

### 4.1. Estrutura Geral do App Shell (Desktop `1280px+`)

```text
+---------------------------------------------------------------------------------------------------+
| [=] [Org: Grupo Silva v]   |  [● Finanças Pessoais (BRL) v] [≡ Consolidado]   [FX] [!] [+ Lançar] |  <- Topbar 56px (filete 3px na cor do contexto)
+----------------------------+----------------------------------------------------------------------+
|                            |  [!] RESERVA DESCOBERTA: Liquidez (R$ 1.900,00) está R$ 600,00       |  <- Banner Sóbrio (quando ativo em meta.warnings)
|  OPERACIONAL               |      abaixo das reservas (R$ 2.500,00). [Ver detalhes] [Regularizar] |
|  > Visão Geral             +----------------------------------------------------------------------+
|    Extrato & Movimentações |                                                                      |
|    Contas & Conciliação    |   Saldo Bancário    -  Reservado     -  Comprometido   =  Saldo Livre|  <- Faixa Contínua de Saldos (hairlines 1px)
|    Transferências          |   R$ 12.450,00         R$ 2.500,00      R$ 3.100,00       R$ 6.850,00|
|                            |                                                                      |
|  PLANEJAMENTO (Marco 2)    +----------------------------------------------------------------------+
|    Recorrências & Ciclos   |                                                                      |
|    Reservas                |   Área Principal de Trabalho                                         |
|    Cartões & Faturas       |   (Extrato / Conciliação / Visão Geral / Contas)                     |
|    Relatórios & DRE        |                                                                      |
|                            |   [Tabela Densa + Filtros Persistentes + Ações Inline]               |
|  GOVERNANÇA                |                                                                      |
|    Moedas & Cotações       |                                                                      |
|    Contextos & Categorias  |                                                                      |
|    Equipe & Permissões     |                                                                      |
|    Auditoria               |                                                                      |
|                            |                                                                      |
|  [Usuário: Carlos (OWNER)] |                                                                      |
+----------------------------+----------------------------------------------------------------------+
```

### 4.2. Seletor de Organização (`Organization Switcher`)
- **Posição:** Canto superior esquerdo da Topbar / topo da Sidebar.
- **Estado Padrão:** Exibe nome da organização ativa (ex.: `Grupo Silva`), badge discreto do papel (`Proprietário`, `Gestor`, `Operador`, `Visualizador`) e moeda base (`BRL`).
- **Interação:** Ao clicar, abre Popover listando todas as organizações onde o usuário possui `membership ACTIVE` (`GET /auth/me`).
- **Troca de Organização (`POST /auth/switch-organization`):**
  - Ao selecionar outra organização, exibe feedback breve (`"Alternando para Empresa Beta..."`), fecha drawers abertos de edição (prevenindo envio cruzado de rascunhos entre tenants!), atualiza o Access JWT em memória e recarrega integralmente os contextos e permissões da nova organização.

### 4.3. Seletor de Contexto Financeiro (`Context Switcher`)
- **Posição:** Centro-esquerda da Topbar (`56px`), sempre visível em qualquer tela operacional.
- **Composição:**
  - **Lista rápida de contextos ativos** (até 3 contextos visíveis como abas/botões compactos ou Select pesquisável quando houver mais de 3) + botão dedicado **`≡ Visão Consolidada`**.
  - Cada contexto exibe seu ponto identificador (`6px`) na cor semântica (`--ctx-personal`, `--ctx-business`, etc.) e sua moeda padrão (`BRL`, `USD`).
- **Sinalização de Segurança Cognitiva:**
  - A borda inferior da Topbar possui uma linha contínua de `2px–3px` na cor do contexto ativo.
  - Em `Visão Consolidada`, um chip na barra de filtros permite marcar/desmarcar quais contextos autorizados participam da consolidação (`GET /contexts/consolidated/summary?contextIds=...`) e escolher a moeda de visualização (`targetCurrency`).
  - Se o usuário estiver em `Visão Consolidada` e acionar `+ Novo Lançamento`, o primeiro campo do Drawer destaca obrigatoriamente a seleção do **Contexto Destino**, evitando lançamentos sem dono patrimonial.

### 4.4. Mapa de Navegação por Marcos e Permissões (`RBAC`)

| Grupo | Rota / Módulo | Escopo | Regra de Visibilidade / Permissão |
| :--- | :--- | :--- | :--- |
| **Operacional** | `/overview` (`Visão Geral`) | Marco 1 | Exige ao menos `context:read` |
| **Operacional** | `/ledger` (`Extrato & Movimentações`) | Marco 1 | `entry:read` / `account:read`; ações de escrita ocultadas para `VIEWER` |
| **Operacional** | `/accounts` (`Contas & Conciliação`) | Marco 1 | `account:read`; conciliação habilitada para `OWNER` ou `account:reconcile` |
| **Operacional** | `/transfers` (`Transferências`) | Marco 1 | `transfer:create` (exige permissão nos dois contextos quando intercontexto) |
| **Planejamento** | `/recurrences`, `/cycles`, `/reserves`, `/credit-cards`, `/reports` | Marco 2 | Links desabilitados com badge discreta `"Etapa 3–6"` (ou ocultados via feature flag de ambiente em produção até entrega do Marco 2, mantendo a arquitetura de menu pronta) |
| **Governança** | `/currencies` (`Moedas & Cotações`) | Marco 1 | Leitura para todos; cotação custom para `currency:manage_rates` |
| **Governança** | `/settings/contexts` (`Contextos & Categorias`) | Marco 1 | `context:read` / `category:read`; edição via `context:manage` / `category:manage` |
| **Governança** | `/settings/team` (`Equipe & Permissões`) | Marco 1 | Visível apenas para `org:manage_users` (`OWNER`) |
| **Governança** | `/audit` (`Trilha de Auditoria`) | Marco 1 | Visível apenas para `audit:read` |

---

## 5. Componentes-Chave e Padrões Transversais

### 5.1. Faixa dos Quatro Saldos & Alerta Sóbrio de "Reserva Descoberta" (`RF-039`, `RF-040`)

Em vez de 4 cards isolados que competem por atenção, a interface utiliza uma **Faixa Contínua de Composição Patrimonial** (1 bloco horizontal dividido por *hairlines* verticais de `1px`), tornando legível a equação financeira em 1 segundo:

```text
+---------------------------------------------------------------------------------------------------+
|  SALDO BANCÁRIO (REAL)      -  SALDO RESERVADO          -  SALDO COMPROMETIDO     =  SALDO LIVRE  |
|  R$ 12.450,00                  R$ 2.500,00                 R$ 3.100,00               R$ 6.850,00  |
|  3 contas ativas · BRL         2 reservas (Marco 2)        4 pendentes até 30/11     Disponível   |
+---------------------------------------------------------------------------------------------------+
```

- **Adaptação Progressiva Marco 1 -> Marco 2:** No Marco 1, `Saldo Bancário`, `Saldo Comprometido` (contas `PENDING` / `PARTIALLY_SETTLED` vencidas + dentro do horizonte `committedHorizonMode`) e `Saldo Livre` já operam com dados reais; `Saldo Reservado` permanece claramente indicado (`R$ 0,00 · Módulo Reservas em breve`) ou preparado para consumir imediatamente os valores quando a Etapa 4 entrar em produção.
- **Multi-moeda na Faixa:** Quando o contexto possui contas em moedas distintas (ex.: `BRL` + `USD`), exibe o total convertido na moeda padrão do contexto com subtítulo discreto `"Inclui US$ 200,00 convertidos a 5,50"` e popover ao passar/clicar mostrando o detalhamento por moeda original.

#### Comportamento Visual do Alerta "Reserva Descoberta" (`PD-02 Opção A`)
Sempre que a API retornar `UNCOVERED_RESERVE_ACCOUNT` ou `UNCOVERED_RESERVE_CONTEXT` em `meta.warnings` (ou no resumo de saldos), a interface exibe dois níveis coordenados de sinalização sóbria:

1. **Banner Estrutural no Topo da Área de Conteúdo (Nível Contexto / Conta):**
   ```text
   +-------------------------------------------------------------------------------------------------+
   | [!]  RESERVA DESCOBERTA · DÉFICIT DE COBERTURA: -R$ 600,00                                      |
   |      A liquidez real das contas líquidas (R$ 1.900,00) está R$ 600,00 abaixo do total           |
   |      acumulado em reservas (R$ 2.500,00). Lançamentos reais continuam liberados.                |
   |      [Ver detalhamento por conta]    [Fazer transferência de cobertura]                          |
   +-------------------------------------------------------------------------------------------------+
   ```
   - **Estilo:** Fundo `--semantic-warning-bg` (`#FFF8EB`), borda externa `1px solid #E8BA74`, borda esquerda estrutural `3px solid #B45309`, texto `#854000` (contraste `7.28:1`). Zero piscamento, zero modal bloqueante.
2. **Micro-Badge Inline na Conta Vinculada (Nível 1):**
   - Na lista de contas ou cabeçalho do extrato da conta afetada, exibe tag compacta `[!] Cobertura -R$ 600,00` ao lado do saldo derivado, permitindo identificar imediatamente qual conta específica precisa de recomposição.

### 5.2. Input Monetário de Precisão (`CurrencyInput`)
- **Alinhamento ao `ADR-003`:** O componente nunca converte texto para `number` decimal com `parseFloat`. A digitação e a colagem são normalizadas diretamente para dígitos inteiros em `BigInt` / `SafeInteger` (`amountMinor`) usando `packages/money` e respeitando `minorUnits` da moeda selecionada (`BRL`: 2 casas -> `154000`; `JPY`: 0 casas -> `1500`).
- **Ergonomia de Digitação:**
  - Prefixado com o código/símbolo da moeda (`R$` / `US$` / `€` / `¥`) alinhado à esquerda e dígitos em `tabular-nums` alinhados à direita.
  - Suporte a atalho de inversão/ajuste rápido durante conciliação (`+` / `-` explícitos para saldo negativo).
  - Aceita colagem de strings formatadas de internet banking (ex.: `"1.540,25"` ou `"1540.25"`) normalizando com segurança para `154025`.

### 5.3. Conversor Interno de Moedas (`FXConverterWidget` — `RF-062`)
Acessível globalmente pelo botão `[FX]` na Topbar (atalho `Alt + C`) como Popover/Drawer compacto, e também embutido em transferências/lançamentos multimoeda:

```text
+-------------------------------------------------------+
|  Conversor Interno de Moedas                      [x] |
+-------------------------------------------------------+
|  De:    [ BRL v ]   Valor: [          1.100,00 ]      |
|                     [ ⇄ Inverter ]                    |
|  Para:  [ USD v ]   Conv.: [            200,00 ]      |
|                                                       |
|  Data da cotação: [ 2026-11-27 ]                      |
|  Taxa vigente: 1 USD = 5,50000000 BRL (PTAX/BCB)      |
|  [!] Fim de semana/feriado: usando cotação de 25/11   | <- aparece só se isFallbackHoliday=true
|                                                       |
|  [ ] Informar taxa efetiva negociada (spread/IOF)     |
|  ---------------------------------------------------  |
|  [ Usar em Transferência -> ]   [ Usar em Lançamento ]|
+-------------------------------------------------------+
```

- **Funcionalidades Chave:**
  - Chama `POST /currencies/convert` (ou espelho determinístico de `packages/money`) usando taxa de `GET /exchange-rates`.
  - Quando `isFallbackHoliday === true`, exibe badge âmbar informativo indicando a `effectiveFromDate` usada (`PD-06`).
  - Toggle `"Informar taxa efetiva negociada"` destrava edição da taxa (`NUMERIC(18,8)`) ou edição do valor final recebido no destino, calculando a taxa efetiva automaticamente para registrar na transferência (`isCustomRate: true`).
  - Botões de ponte (`Bridge Actions`) pré-preenchem o **Quick Entry Drawer** evitando redigitação (`Cenário 13`).

### 5.4. Badges de Situação & Integridade Contábil

| Estado / Conceito | Rótulo Visual | Cor / Estilo | Regra Associada |
| :--- | :--- | :--- | :--- |
| `PLANNED` | `Previsto` | Borda tracejada `1px` `--border-strong`, texto `--text-secondary`, fundo transparente | Orçamento / pré-obrigação (`RF-013`) |
| `PENDING` | `Pendente` | Borda sólida `--border-strong`, texto `--text-primary`, fundo `--bg-surface-subtle` | Aguardando liquidação |
| `PARTIALLY_SETTLED` | `Parcial (60%)` | Fundo `--accent-primary-subtle`, texto `--accent-primary` + micro-barra de progresso | Mostra quanto já foi pago (`RF-014`) |
| `SETTLED` | `Realizado` | Fundo `--semantic-income-bg`, texto `--semantic-income` | Liquidado integralmente |
| `OVERDUE` *(calculado)* | `Atrasado (Xd)` | Fundo `--semantic-expense-bg`, texto `--semantic-expense` + ícone `ClockAlert` | `due_date < hoje` em leitura (`§4.2`) |
| `CANCELLED` | `Cancelado` | Fundo `--bg-surface-subtle`, texto `--text-muted` com texto riscado sutil na descrição | Cancelamento auditável (`RF-016`) |
| `TRANSFER` / `PATRIMONIAL` | `Neutra DRE` | Fundo `--flow-neutral-bg`, texto `--flow-neutral` | Reforça neutralidade patrimonial (`RF-017/018`) |
| `REVERSAL` | `Estorno` | Borda `--semantic-warning-border`, texto `--semantic-warning` + link para o lançamento original | Rastreabilidade append-only (`RF-016`) |

---

## 6. Especificação das Telas e Fluxos do Marco 1

### 6.1. Tela 1 — Autenticação, Registro Inicial e Aceite de Convite (`/login`, `/register`, `/invite/:token`)
- **Layout:** Split assimétrico equilibrado (`45%` coluna editorial à esquerda + `55%` formulário limpo à direita em fundo `--bg-canvas`; em mobile, coluna única centrada).
- **Coluna Editorial (Esquerda):** Fundo `--accent-primary` (`#164E63`) sólido e limpo (zero gradientes), tipografia branca de alto contraste apresentando os 4 pilares reais do produto: *Multicontexto sem mistura patrimonial*, *Planejado vs. Realizado preservado*, *Precisão monetária exata* e *Auditoria imutável*.
- **Formulário de Login:** E-mail + Senha (com toggle de visualização acessível `aria-label="Mostrar senha"`), link `"Esqueci minha senha"` (`POST /auth/password/forgot`) e estado de erro uniforme sem vazar detalhes internos.
- **Fluxo de Registro Inicial (`POST /auth/register`):** Formulário enxuto em 2 agrupamentos visuais no mesmo viewport sem wizard cansativo:
  1. Seus dados (`Nome completo`, `E-mail`, `Senha com medidor de força`);
  2. Sua estrutura inicial (`Nome da Organização`, `Moeda Base` ex. `BRL`, `Primeiro Contexto` ex. `Finanças Pessoais` com sugestão de tipo).
- **Aceite de Convite (`/invite/:token`):** Exibe claramente qual organização e contexto estão convidando, o papel atribuído e adapta-se automaticamente caso o e-mail já possua conta no sistema (`PD-07 Opção A`).

### 6.2. Tela 2 — Visão Geral do Contexto & Visão Consolidada (`/overview`, `/consolidated`)
- **Cabeçalho da Página:** Nome do Contexto + Moeda Padrão + Seletor rápido de período (`Novembro 2026` `< >`) + Botão primário `[+ Novo Lançamento (Contexto)]` + Botão secundário `[Transferir]`.
- **Faixa dos Quatro Saldos** no topo + Banner `Reserva Descoberta` (se ativo).
- **Grid Assimétrico Funcional (65% / 35% em Desktop, empilhado em Mobile):**
  - **Coluna Principal (65%):**
    1. **Tabela de Pendências e Vencimentos Próximos (`financial_entries` em aberto):** Ordenada por prioridade (`Atrasados` primeiro -> `Vencendo hoje/próximos 7 dias`). Cada linha possui botão inline **`[Liquidar]`** que abre popover rápido sem sair da página.
    2. **Resumo Planejado vs. Realizado por Categoria (Mês Atual):** Tabela enxuta com barras horizontais proporcionais sóbrias (`2px–4px` de altura) mostrando `Categoria | Planejado | Realizado | Desvio (R$ / %)`.
  - **Coluna Lateral Estrutural (35%):**
    1. **Lista de Contas Financeiras do Contexto:** Exibe cada conta ativa com `Nome`, `Instituição`, tag `Líquida` / `Baixa Liquidez`, saldo derivado na moeda da conta e equivalente convertido se moeda diferente. Clique direto abre o **Razão da Conta** ou **Conciliar**.
    2. **Resultado Parcial do Mês (`Competência`):** Receitas realizadas/previstas vs. Despesas realizadas/previstas e Resultado líquido (explicitando em nota de rodapé que transferências estão excluídas).
- **Modo `Visão Consolidada` (`/consolidated`):**
  - Seletor multi-contexto (checkboxes horizontais compactos) + seletor de moeda de consolidação (`targetCurrency`, default moeda base da org).
  - **Tabela Comparativa Lado a Lado (`RF-006`, `RF-058`):** Colunas por contexto selecionado (`Pessoal` | `Família` | `Empresa` | `Transferências Intercontexto (Eliminação)` | `Total Consolidado`), provando visualmente que o patrimônio se soma enquanto repasses intercontexto se anulam no resultado.

### 6.3. Tela 3 — Extrato, Obrigações e Planejado vs. Realizado (`/ledger`)
Esta é a tela de trabalho cotidiano de maior uso. Ela materializa o `ADR-006` com clareza imediata por meio de **duas visões segmentadas no topo**:

```text
+---------------------------------------------------------------------------------------------------+
|  MOVIMENTAÇÕES & EXTRATO · Contexto: Finanças Pessoais (BRL)        [Exportar CSV] [+ Lançar (N)] |
|                                                                                                   |
|  (•) Obrigações & Planejado vs. Realizado (Competência)    ( ) Razão Bancário Real (Por Conta)    |
+---------------------------------------------------------------------------------------------------+
|  Filtros: [Nov/2026 v] [Data: Competência v] [Situação: Todas v] [Categoria v] [Buscar...]        |
+---------------------------------------------------------------------------------------------------+
```

#### Visão A — `Obrigações & Planejado vs. Realizado` (`financial_entries`)
- **Colunas da Tabela (`DataLedgerTable`):**
  1. `Competência / Venc.` (ex.: `20/11/2026`, com badge `Atrasado` se vencida e não liquidada)
  2. `Descrição & Origem` (descrição + ícone discreto se tiver anexo/observação + categoria/subcategoria abaixo em `11px` `--text-secondary`)
  3. `Conta Prevista / Efetiva`
  4. `Situação` (Badge semântica)
  5. `Planejado` (alinhado à direita, `tabular-nums`)
  6. `Realizado` (alinhado à direita, `tabular-nums`, traço `—` se ainda não liquidado)
  7. `Desvio` (ex.: `+R$ 40,00 (+20,0%)` colorido conforme impacto favorável/desfavorável; traço se igual ou não liquidado)
  8. `Ações` (visíveis no hover/foco e sempre acessíveis via teclado/menu `...`):
     - Se `PENDING` / `PARTIALLY_SETTLED`: `[Liquidar]`, `[Editar]`, `[Cancelar]`
     - Se `SETTLED`: `[Estornar]`, `[Duplicar]`, `[Detalhes / Anexos]`
- **Rodapé Totalizador Fixo da Tabela:** Soma Planejado | Soma Realizado | Desvio Total do filtro aplicado.

#### Visão B — `Razão Bancário Real` (`ledger_movements` por Conta)
- Exige escolha da Conta (ou mostra agrupado com filtro obrigatório de conta para exibir saldo corrente contínuo).
- **Faixa de Resumo do Período:** `Saldo Anterior (em 31/10): R$ 1.800,00` -> `Entradas: +R$ 4.000,00` -> `Saídas: -R$ 2.150,00` -> `Saldo Final (em 30/11): R$ 3.650,00` + botão `[Conciliar esta conta]`.
- **Colunas do Razão (Imutável / Append-Only):**
  1. `Data Mov.` (`YYYY-MM-DD` / formatada local)
  2. `Tipo` (`Liquidação`, `Transferência`, `Ajuste Conciliação`, `Estorno`)
  3. `Descrição & Contrapartida` (se transferência intercontexto, mostra `"De Conta PJ -> Conta PF · Justificativa..."`; se estorno, link direto ao movimento estornado)
  4. `Valor (+/-)` (`+R$ 3.500,00` / `-R$ 240,00`, com conversão base visível em tooltip/sublinha se conta em outra moeda)
  5. `Saldo Corrente` (`runningBalanceMinor` em `JetBrains Mono tabular-nums`, negrito sutil)
- **Drawer de Detalhe do Lançamento (`440px` à direita):**
  - Ao clicar em qualquer linha, abre gaveta lateral sem perder o scroll da tabela, exibindo:
    - Valores Planejado vs. Realizado vs. Desvio preservados (`RF-015`);
    - Histórico de liquidações parciais e eventuais estornos vinculados;
    - Lista de **Anexos / Comprovantes** (PDF/PNG/JPEG/WEBP até 10 MB) com preview/download autenticado;
    - Metadados de criação e botão para ver entrada na trilha de auditoria.

#### Popover/Modal Compacto de Liquidação (`POST /entries/:id/settle`)
Acionado pelo botão `[Liquidar]` na linha:
- Mostra `Planejado: R$ 200,00` (somente leitura, destacado como imutável!).
- Campos: `Conta Financeira`, `Valor Pago/Recebido` (pré-preenchido com saldo restante), `Data da Liquidação` (default hoje), e radio simples quando valor < restante:
  - `(•) Liquidação Parcial (mantém saldo restante em aberto)` (`PARTIAL`)
  - `( ) Quitação Final (encerra obrigação com este valor)` (`FINAL`)
- Se `valor !== planejado`: exibe preview instantâneo `"Desvio registrado: +R$ 40,00 (+20,00%) — valor planejado de R$ 200,00 será mantido."`

### 6.4. Tela 4 — Fluxo de Lançamento Rápido & Transferências (`Quick Entry Drawer` & `/transfers`)
Para cumprir estritamente `RNF-012` ("não exigir preenchimento de formulários extensos desnecessários"), qualquer tela aciona o **Quick Entry Drawer (`440px`)** via botão primário ou atalho `N`:

```text
+--------------------------------------------------+
|  Novo Lançamento · Finanças Pessoais         [x] |
|  [ Despesa ]   [ Receita ]   [ Transferência ]   |  <- Abas segmentadas
+--------------------------------------------------+
|  Valor (BRL)                                     |
|  [ R$                        240,00 ] [ FX ]     |  <- Input grande tabular + botão FX inline
|                                                  |
|  Descrição                                       |
|  [ Energia Elétrica                          ]   |  <- Autocomplete de descrições frequentes
|                                                  |
|  Categoria                                       |
|  [ Moradia > Energia Eletrica              v ]   |  <- Combobox pesquisável por teclado
|                                                  |
|  Situação                                        |
|  (•) Já pago / recebido   ( ) A pagar / previsto |
|                                                  |
|  Conta: [ Conta Corrente (BRL)  v ] Data: [Hoje] |
|                                                  |
|  > Mais opções (competência, valor planejado,    |  <- Disclosure colapsado por padrão
|    observações, anexo comprovante)               |
+--------------------------------------------------+
|  [ Cancelar ]            [ Salvar Lançamento ]   |  <- Ctrl/Cmd + Enter também salva
+--------------------------------------------------+
```

#### Regras Específicas da Aba `Transferência` (`RF-017`, `RF-018`, `RF-063`)
1. **Seleção Origem -> Destino:** Lista contas agrupadas por Contexto dentro da organização (`Finanças Pessoais`, `Empresa Alpha`, etc.).
2. **Detecção Automática Intercontexto (Regra PO #7):**
   - No instante em que `sourceAccount.contextId !== targetAccount.contextId`, um banner discreto azul-ardósia aparece:
     `"Transferência Intercontexto (Neutra no DRE consolidado). Preenchimento de descrição/justificativa obrigatório."`
   - O campo `Descrição / Motivo` muda de opcional para **Obrigatório (`*`)** com validação imediata antes do submit.
3. **Detecção Automática Multimoeda (`RF-063`):**
   - Quando `sourceAccount.currencyCode !== targetAccount.currencyCode` (ex.: `BRL` -> `USD`), expande inline o bloco de conversão:
     - Exibe cotação vigente (`1 USD = 5,50000000 BRL · PTAX/BCB`), indicador de fallback se feriado/fim de semana e campo editável `Valor creditado no destino (USD)` / `Taxa efetiva aplicada` (sincronizados bidirecionalmente sem ponto flutuante).
4. **Página Dedicada `/transfers`:** Exibe o histórico de transferências intra e intercontexto com filtros por origem/destino, badge `Intercontexto`, taxas aplicadas e ação `Estornar Transferência` (`POST /transfers/:id/reverse`, exigindo justificativa).

### 6.5. Tela 5 — Conciliação Bancária Auditável (`/accounts/:id/reconcile` — `RF-020`, `RF-021`, `PD-04`)

Layout em duas colunas balanceadas (*Split-Check*) projetado para conferência rápida contra o extrato do internet banking:

```text
+---------------------------------------------------------------------------------------------------+
|  CONCILIAÇÃO BANCÁRIA · Conta Corrente (BRL) · Finanças Pessoais               [Histórico (12)]   |
+-------------------------------------------------+-------------------------------------------------+
|  1. SALDO CALCULADO PELO SISTEMA                |  2. CONFERÊNCIA DO EXTRATO BANCÁRIO             |
|                                                 |                                                 |
|  Data de Referência: [ 2026-11-27 ]             |  Saldo Real no Banco nessa data:                |
|                                                 |  [ R$                         1.515,00 ]        |
|  Saldo Inicial (01/01/2026):    R$ 1.000,00     |                                                 |
|  (+) Entradas até 27/11:       +R$ 3.500,00     |  ---------------------------------------------  |
|  (-) Saídas até 27/11:         -R$ 2.960,00     |  DIVERGÊNCIA DETECTADA:          -R$ 25,00    |
|  ---------------------------------------------  |                                                 |
|  SALDO CALCULADO:               R$ 1.540,00     |  Natureza do Ajuste (Obrigatório - PD-04):      |
|                                                 |  (•) Movimentação Operacional (Impacta DRE)     |
|  Últimas movimentações até 27/11:               |      Cria despesa/receita em "Ajuste Concil."   |
|  27/11  Supermercado Central      -R$ 180,00    |  ( ) Ajuste Patrimonial Neutro (Não altera DRE) |
|  25/11  Transferência Poupança    -R$ 500,00    |      Corrige saldo e razão sem distorcer DRE    |
|  20/11  Energia Elétrica          -R$ 240,00    |                                                 |
|                                                 |  Justificativa Auditável (*):                   |
|                                                 |  [ Tarifas bancárias não lançadas anteriorm. ]  |
|                                                 |                                                 |
|                                                 |  Prévia Auditável: R$ 1.540,00 -> R$ 1.515,00   |
|                                                 |  [ Confirmar Conciliação e Gerar Ajuste ]       |
+-------------------------------------------------+-------------------------------------------------+
```

- **Estados Específicos da Conciliação:**
  - `Divergência = 0,00`: Oculta escolha de natureza operacional/neutra, exibe selo verde sereno `"Saldo exatamente conciliado (R$ 1.540,00 = R$ 1.540,00)"` e permite registrar a marcação histórica de conciliação (`NO_ADJUSTMENT`).
  - `Permissões (RF-021)`: O Proprietário (`OWNER`) sempre acessa sem restrição. Usuários secundários sem `account:reconcile` veem a tela em modo leitura (apenas consulta de divergência e histórico de conciliações) com explicação clara de permissão.
  - **Aba/Tabela Inferior:** Lista cronológica das conciliações realizadas com `Data Ref.`, `Saldo Calculado`, `Saldo Informado`, `Divergência`, `Modo (Operacional / Neutro)`, `Justificativa` e `Autor`.

### 6.6. Tela 6 — Multimoeda & Cotações Diárias (`/currencies` — `RF-060` a `RF-064`)
- **Estrutura:**
  1. **Painel Superior Enxuto:** Moeda base da organização + Conversor Interno fixo em versão expandida lado a lado + Botão `[Sincronizar PTAX/Frankfurter]` (para `OWNER`).
  2. **Tabela de Cotações Históricas:** Filtros por par (`USD/BRL`, `EUR/BRL`, `USD/EUR`) e intervalo de datas civis. Colunas: `Data Civil`, `Par`, `Taxa (8 casas decimais)`, `Origem` (`PTAX/BCB`, `Frankfurter/BCE`, `Customizada Org`), `Observação` (ex.: `Fallback feriado/fim de semana` com `effectiveFromDate`).
  3. **Modal/Drawer `+ Cotação Customizada da Organização` (`currency:manage_rates`):** Permite informar cotação customizada para data específica, exibindo aviso preventivo de que datas pertencentes a lançamentos liquidados ou períodos fechados são protegidas contra alteração retroativa (`RF-061`).

### 6.7. Telas Complementares de Fundação (Etapa 1)

- **Contas Financeiras (`/accounts`):**
  - Tabela limpa com agrupamento opcional por tipo (`Conta Corrente`, `Poupança`, `Carteira Digital`, `Dinheiro`, `Investimentos`), exibindo badge `Líquida` vs. `Baixa Liquidez` (`is_liquid`), badge `Arquivada` (filtro toggle `"Mostrar arquivadas"`), **Saldo Derivado** e ações (`Extrato`, `Conciliar`, `Editar metadados`, `Arquivar`).
  - No formulário de edição de conta existente, o campo `Saldo Atual` é explicitamente **somente leitura** com dica `"Saldo derivado automaticamente do razão. Para corrigir divergências, use Conciliação."` (`RF-011`).
- **Contextos & Categorias (`/settings/contexts`, `/settings/categories`):**
  - Gestão de contextos (`PERSONAL`, `FAMILY`, `BUSINESS`, `FREELANCE`, `OTHER`) com seletor de cor identificadora, moeda padrão e fuso horário civil (`RNF-014`).
  - Árvore interativa de Categorias/Subcategorias separada por contexto e natureza (`Despesas` | `Receitas`), com indentação clara de subcategorias, criação inline rápida e inativação com aviso `"Preserva histórico de lançamentos existentes"` (categorias de sistema como `Ajuste de Conciliação` mostram cadeado de proteção).
- **Equipe, Convites & Permissões (`/settings/team`):**
  - Abas `Membros Ativos` e `Convites Pendentes (72h)`.
  - **Matriz Visual de Permissões por Contexto:** Para cada membro secundário, tabela cruzada com **Contextos nas linhas** e **Perfil Base (`Gestor`, `Operador`, `Visualizador`, `Customizado`) nas colunas**, permitindo expandir um painel granular de checkboxes (`entry:create`, `entry:reverse`, `account:reconcile`, etc.) por contexto (`RF-004`).
- **Trilha de Auditoria Imutável (`/audit`):**
  - Tabela append-only somente leitura com selo no cabeçalho `"Registros imutáveis protegidos no banco de dados"` (`RNF-004`).
  - Filtros: Período, Contexto, Usuário Ator, Tipo de Entidade (`entry`, `transfer`, `reconciliation`, `membership`, `security_event`), Ação.
  - Expansão de linha (`accordion` leve) exibindo JSON formatado/legível **Antes vs. Depois** lado a lado para conferência de auditoria (ex.: saldo anterior vs. conciliado no `Cenário 12` ou tentativa anômala no `Cenário 01`).

---

## 7. Estados Vazios, Carregamento e Tratamento de Erros

### 7.1. Catálogo de Estados Vazios Orientativos (`RNF-013`)
Todo estado vazio usa padrão editorial enxuto (ícone funcional `24px` em caixa `44x44px` `--bg-surface-subtle`, título claro, 1 frase explicando o conceito financeiro e no máximo 1 CTA primário + 1 link secundário):

| Contexto / Tela | Mensagem Principal | Orientação Funcional | Ação Primária |
| :--- | :--- | :--- | :--- |
| **Sem contas no contexto** | *"Nenhuma conta cadastrada em [Contexto]"* | *"Cadastre sua primeira conta bancária, carteira ou caixa para derivar saldos e registrar movimentações."* | `[+ Cadastrar Conta]` |
| **Extrato sem resultados no filtro** | *"Nenhuma movimentação encontrada neste período"* | *"Altere o intervalo de datas ou limpe os filtros ativos para visualizar outros lançamentos."* | `[Limpar Filtros]` / `[+ Novo Lançamento]` |
| **Nenhuma transferência** | *"Nenhuma transferência registrada"* | *"Transfira entre contas do mesmo contexto ou entre contextos distintos sem distorcer seu DRE."* | `[+ Nova Transferência]` |
| **Conciliação sem histórico** | *"Esta conta ainda não foi conciliada"* | *"Compare o saldo calculado pelo sistema com o seu extrato bancário real para manter consistência absoluta."* | *(Foco no input de Saldo Real)* |
| **Auditoria filtrada vazia** | *"Nenhum evento de auditoria corresponde ao filtro"* | *"Eventos críticos e tentativas de segurança aparecem automaticamente aqui assim que ocorrem."* | `[Resetar Filtros]` |

### 7.2. Skeletons (Zero Layout Shift)
- Tabelas carregam com skeleton estrutural preservando exatamente a largura de cada coluna e altura `40px` por linha (usando pulso discreto de opacidade `0.4 -> 0.8` em `--bg-surface-subtle`, respeitando `prefers-reduced-motion`).
- Faixa dos 4 Saldos mantém sua altura exata (`84px`) durante carregamento para evitar salto vertical da página.

### 7.3. Feedback e Tratamento de Erros de Domínio
- **Toast Discreto (Canto Inferior Direito):** Máx. `380px` de largura, borda esquerda `3px` na cor semântica, fechamento automático em `4s` (pausado no hover/foco) e ação contextual (`"Ver no extrato"` ou `"Visualizar"`).
- **Erros Inline de Regra Financeira (`422`):** Exibidos diretamente junto ao campo ou ação responsável com linguagem humana (nunca códigos crus):
  - `INTERCONTEXT_DESCRIPTION_REQUIRED`: *"Transferências entre contextos diferentes exigem descrição/observação para rastreabilidade."*
  - `ACCOUNT_ARCHIVED`: *"Esta conta está arquivada e não aceita novos lançamentos. Escolha uma conta ativa."*
  - `IMMUTABLE_SETTLED_ENTRY`: *"Lançamentos liquidados não podem ser excluídos. Utilize Estorno ou Conciliação."*
- **Erros de Autorização (`403` / `404` Uniforme):** Mensagem clara sem expor existência de recursos de outros tenants (`"Recurso não encontrado ou sem permissão no contexto atual"` + opção `"Voltar para Visão Geral"`).

---

## 8. Responsividade, Acessibilidade e Motion Design

### 8.1. Comportamento Responsivo por Breakpoint

| Faixa de Viewport | App Shell & Navegação | Tabelas Financeiras | Drawers & Modais |
| :--- | :--- | :--- | :--- |
| **Desktop Wide (`1280px+`)** | Sidebar fixa `240px` (colapsável para `64px`) + Topbar `56px` | Todas as colunas visíveis sem scroll horizontal | Drawer lateral direito `440px` com overlay leve (`rgba(20,23,26,0.22)`) |
| **Tablet (`768px - 1023px`)** | Sidebar colapsada (`64px`) ou drawer overlay + Topbar compacta | Colunas secundárias (ex.: observação/subcategoria) condensadas abaixo da descrição; valores e ações preservados | Drawer lateral `420px` |
| **Mobile (`360px - 480px`)** | Header compacto com **Context Switcher em Bottom Sheet** + Barra inferior fixa (`Resumo`, `Extrato`, `Contas`, `Mais`) + Botão flutuante sóbrio `[+ Lançar]` | **Modo Bloco Tabular Mobile (2 linhas por item, sem corte de valor!):** Linha 1: `Descrição` (esq.) + `Valor tabular-nums` (dir.); Linha 2: `Data · Categoria · Badge` (esq.) + `Saldo/Ação` (dir.) | Conversão automática para **Bottom Sheet (`max-height: 92dvh`)** com área de toque mínima `44x44px` |

### 8.2. Checklist Obrigatório de Acessibilidade (WCAG 2.1 AA+)
1. **Contraste Verificado:** Todos os pares texto/superfície >= `4.5:1` (`5.13:1` a `17.99:1`) e bordas de inputs >= `3.0:1` (`3.35:1` a `3.60:1`), tanto no tema claro quanto no escuro.
2. **Semântica HTML5 Estrita:** Uso obrigatório de `<header>`, `<nav aria-label="Navegação principal">`, `<main>`, `<aside>`, `<table>` com `<thead>`/`<tbody>`/`<th scope="col">`, e `<dialog>` / `role="dialog"` com `aria-modal="true"` e *focus trap* em Drawers.
3. **Navegação 100% por Teclado:**
   - `Tab` / `Shift+Tab` percorre controles em ordem lógica de leitura;
   - `Enter` / `Space` ativa ações e badges interativas;
   - `Esc` fecha popovers, conversor FX e drawers devolvendo o foco exatamente ao botão gatilho;
   - Atalhos globais (`N` para Novo Lançamento, `Alt+C` para Conversor FX) são **desativados automaticamente** quando o foco estiver dentro de `input`, `textarea`, `select` ou `[contenteditable]` (e podem ser desativados nas preferências do usuário para conformidade WCAG 2.1.4).
4. **Foco Visível Padronizado:** `outline: 2px solid var(--accent-primary); outline-offset: 2px;` em `:focus-visible` (nunca `outline: none` sem substituto).
5. **Independência de Cor (Daltonismo):** Nenhuma informação depende exclusivamente da cor. Valores negativos usam sinal `-` explícito; status combinam ícone/borda e rótulo textual (`Atrasado`, `Reserva Descoberta`, `Neutra DRE`).
6. **Rótulos Acessíveis:** Todo botão com ícone apenas (ex.: `[FX]`, `[⇄]`, `[Estornar]`, `[Fechar]`) possui `aria-label` completo e claro.

### 8.3. Motion Design e Microinterações (Acelerado por GPU)
Todas as animações utilizam **exclusivamente `transform` e `opacity`** com curva `cubic-bezier(0.16, 1, 0.3, 1)` e janela entre `150ms` e `240ms`:

| Interação | Comportamento | Duração / Propriedade | Propósito Funcional |
| :--- | :--- | :--- | :--- |
| **Abertura de Drawer (Quick Entry / Detalhes)** | Slide lateral (`translateX(100% -> 0)`) em desktop; vertical (`translateY(100% -> 0)`) em mobile | `220ms` (`transform`, `opacity`) | Preserva noção espacial de onde a tabela ficou ao fundo |
| **Troca de Contexto Financeiro** | Crossfade sutil do conteúdo (`opacity 0.6 -> 1`) + transição do marcador do contexto | `160ms` (`opacity`, `transform`) | Confirma visualmente a mudança de fronteira patrimonial |
| **Liquidação Inline Concluída** | Destaque suave breve de fundo na linha atualizada e no saldo derivado | `240ms` (`opacity`) | Orienta o olho para o saldo atualizado sem sobressalto |
| **Inversão de Moedas no Conversor (`⇄`)** | Rotação de `180deg` no ícone de troca simultânea à troca dos campos | `180ms` (`transform: rotate`) | Feedback tátil claro de inversão do par cambial |
| **Hover / Active em Botões Primários** | Transição sutil de cor e leve pressão (`scale(0.99)` no `:active`) | `120ms` (`transform`) | Resposta tátil imediata em fluxos repetitivos |

**Regra Obrigatória de Redução de Movimento:**
```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

---

## 9. Pontos para Validação do Product Owner (Antes da Codificação UI)

Solicita-se a aprovação do Product Owner sobre esta direção visual (`Precision Ledger Editorial`), com destaque para quatro confirmações práticas antes de iniciar os componentes em `apps/web`:

1. **Aprovação da Direção Estética & Paleta:** Confirmação da estética editorial sóbria de alta densidade (*hairlines* `1px`, papel mineral `#F7F7F5`, acento petróleo `#164E63`, fonte `Inter` + `JetBrains Mono` em `tabular-nums`, tema claro padrão com suporte estrutural a tema escuro)?
2. **Aprovação da Estratégia de Estilização em `apps/web`:** Confirmação do uso de **CSS Tokens nativos + Tailwind CSS v4** (ou CSS Modules) + **`lucide-react`** + primitivos headless leves para acessibilidade de Dialog/Combobox (sem kits pesados de UI)?
3. **Aprovação da Organização do Extrato em Duas Visões (`Obrigações / Planejado vs. Realizado` vs. `Razão Bancário por Conta`):** Confirmação desse formato segmentado para refletir fielmente o `ADR-006` sem misturar competência/obrigações com saldo corrente bancário?
4. **Aprovação da Visibilidade de Itens do Marco 2 na Sidebar:** Preferência entre exibir os itens do Marco 2 (`Recorrências & Ciclos`, `Reservas`, `Cartões & Faturas`, `Relatórios & DRE`) como atalhos desabilitados sinalizados `"Em breve"` para familiarização ou mantê-los ocultos até a conclusão do Marco 1?

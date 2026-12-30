---
task_id: "TASK-016"
title: "Direção Visual e Ergonomia — Escala Visual Compacta em Desktop e Garantia de Visibilidade dos Botões Inferiores"
status: "APPROVED"
agent: "frontend-engineer"
skill: "design-craft"
design_direction: "Precision Ledger Editorial — Proporcionalidade Confortável em Desktop (85% padrão), Rodapés Fixos Hierarquizados, Notificações sem Obstrução e Largura Adaptativa por Densidade"
related_documents:
  - ".tasks/active/TASK-016.md"
  - "docs/product/TASK-016-requirements.md"
  - "apps/web/src/styles/tokens.css"
  - "apps/web/src/styles/index.css"
---

# Proposta de Direção Visual e Ergonomia — TASK-016

> **Estado original da proposta (2026-12-24):** `WAITING_APPROVAL` — Proposta elaborada conforme `AGENTS.md` (Regra Estrita de Aprovação Humana #3) e skill `design-craft`, alinhada às decisões `PD-01` a `PD-05` (todas **A**) aprovadas pelo Product Owner em 2026-12-24. **Nenhum código fonte foi editado nesta etapa.** A implementação visual aguarda a conclusão do contrato arquitetural (`docs/architecture/TASK-016-architecture.md`) e validação explícita via Dispatcher.

---

## 1. Alinhamento com Decisões Aprovadas e Princípios Visuais

Esta tarefa **não redesenha** a identidade **Precision Ledger Editorial** (`Razão & Gestão`): mantém integralmente a paleta papel contábil / azul-petróleo (`--accent-primary: #164e63` no claro e `#1b6a85` no escuro), bordas *hairline* de 1px, tipografia `Inter` + `JetBrains Mono` (`tabular-nums`), zero neon, zero gradientes decorativos, zero sombras difusas excessivas e zero *glassmorphism*.

O foco é **ergonomia espacial e segurança de ação**: garantir que os botões que concluem tarefas financeiras nunca desapareçam, nunca sejam encobertos por avisos temporários e nunca dependam de zoom manual do navegador em notebooks ou monitores com escala do sistema operacional em 125%/150%.

| Decisão PO (`PD`) | Tradução Visual & Ergonômica |
| :--- | :--- |
| **`PD-01` = A** (`RF-149`) | Escala compacta aplicada **exclusivamente em Desktop (`>= 1024px`)**. Smartphones e tablets verticais (`< 1024px`) permanecem rigorosamente em **100%** para preservar legibilidade e conforto de toque. |
| **`PD-02` = A** (`RF-149`, `RF-150`) | Padrão **Equilibrada (`85%`)** em Desktop + seletor discreto **"Tamanho da tela"** (`Compacta 75%` · `Equilibrada 85%` · `Padrão 100%`), salvo localmente por navegador, com efeito imediato e linguagem 100% humana (`RNF-095`). |
| **`PD-03` = A** (`RF-144`, `RF-145`, `RF-148`) | Cabeçalho e rodapé sempre fixos (apenas o miolo rola) em todo `Drawer`, `Modal` e janelas inline (`InlineCategoryCreatePopover`, `InlineAccountCreateModal`, `InlinePaymentMethodModal`), **mais** barra inferior aderente nas páginas extensas (`CycleClosurePage` e `ReconciliationPage`). |
| **`PD-04` = A** (`RF-151.3`) | Aproveitamento horizontal escalonado em 3 faixas (*Leitura*, *Operacional*, *Alta Densidade*), liberando largura útil em monitores largos para matrizes e relatórios multi-coluna sem esticar textos corridos até a borda. |
| **`PD-05` = A** (`RF-146`) | Notificações temporárias (`Toast`) ancoradas no **topo direito** para nunca obstruir nem interceptar cliques em botões primários nos rodapés. |

### 1.1. Exploração de Alternativas Consideradas (`design-craft`)

| Eixo de Decisão | Alternativa Descartada | Alternativa Escolhida | Motivo de Craft & UX |
| :--- | :--- | :--- | :--- |
| **Local do seletor "Tamanho da tela"** | Adicionar botão/ícone extra na barra superior (ao lado de `FX`, Alertas, Tema, Novo Lançamento e Usuário) | **Dentro do `Menu do usuário` (desktop `lg+`)** + espelho em *Perfil, senha e preferências* | A barra superior já concentra 5 ações à direita e 2 seletores à esquerda. Preferência rara de ajuste visual não deve disputar atenção com lançamentos diários nem poluir o cabeçalho. |
| **Rodapé de `EntryDetailDrawer` (7+ ações em 460px)** | Única linha horizontal apertada com `flex-wrap` misturando *Excluir* ao lado de *Pagar* | **Rodapé editorial em 2 faixas sutis** (ações secundárias/destrutivas acima + barra principal `[Fechar] [Pagar]` abaixo) | Elimina cliques acidentais em ações destrutivas, evita empilhamento caótico de 3–4 linhas e mantém a ação primária sempre no canto inferior direito em 75%, 85% e 100%. |
| **Notificações (`Toast`)** | Manter em `bottom-4 right-4` apenas subindo para `bottom-16` **ou** deslocar à esquerda de cada Drawer | **Topo direito fixo e determinístico** (`sm:top-[calc(var(--topbar-height)+0.75rem)] sm:right-4`) | Rodapés duplos ultrapassam `64px` (voltariam a ser cobertos por `bottom-16`), e deslocar por largura de Drawer exigiria acoplamento global. Topo direito abaixo da barra superior é limpo, previsível e zero acoplamento. |
| **Barra aderente em páginas extensas** | Card flutuante com `backdrop-blur` e margem externa solta (tipo *pill*) | **Barra sólida `sticky bottom-0`** com `border-t border-[var(--border-strong)]` e sombra vertical discreta | Fidelidade total ao *Precision Ledger*: sem vidro fosco desnecessário, sem vazamento de texto por baixo e sem estética artificial. |
| **Largura em Desktop largo (`PD-04`)** | Remover `max-width` totalmente (100% da tela em qualquer rota) | **3 faixas nomeadas por token** (`820px` leitura · `1440px` operacional · `1920px` alta densidade) | Em 1920px @ 75% (2560px lógicos) ou QHD, telas sem teto quebram o escaneamento visual e separam rótulos dos valores. O teto em `1920px` expande matrizes de 12 meses sem sacrificar legibilidade. |

---

## 2. Seletor Discreto "Tamanho da tela" (`PD-02` = A · `RF-150` · `RNF-095`)

### 2.1. Onde Fica (Desktop vs. Mobile)

1. **Acesso rápido no Shell Desktop (`AppShell.tsx` → `Menu do usuário`):**
   - Nenhuma alteração visual na barra superior quando o menu está fechado: **zero ícones extras**, **zero poluição no header** e **zero mudança no mobile**.
   - Ao abrir o `Menu do usuário` (`aria-label="Menu do usuário"`), o popover amplia sutilmente apenas em desktop de `w-56` (`224px`) para `lg:w-[276px]` (`276px`), comportando o controle segmentado em 3 colunas sem truncar `"Equilibrada"`.
   - O bloco inteiro usa **`hidden lg:block`**, garantindo que abaixo de `1024px` (celular e tablet vertical) **nenhum controle inativo seja exibido** — evitando frustração ou aparência de opção quebrada.
2. **Espelho persistente em `Perfil, senha e preferências` (`ProfileSettingsPage.tsx`):**
   - Dentro do card **"Aparência e acessibilidade"**, logo abaixo de **"Tema visual da plataforma"** (reutilizando exatamente o mesmo padrão visual de controle segmentado já aprovado em `ProfileSettingsPage.tsx:180–203`).
   - Em desktop (`lg+`): exibe o controle segmentado interativo + `<HelpTip topicId="profile.displayScale" />`.
   - Em mobile/tablet (`< 1024px`): exibe apenas uma linha informativa calma e sem botões mortos (*"Disponível em computadores. Em celulares e tablets, a tela permanece no tamanho padrão para facilitar a leitura e o toque."*).

### 2.2. Desenho Esquemático do `Menu do usuário` (Desktop `>= 1024px`)

```text
┌────────────────────────────────────────────────────────┐
│ Maria Oliveira                                         │
│ maria@empresa.com.br                                   │
├────────────────────────────────────────────────────────┤
│ Tamanho da tela                                   (?)  │
│ ┌────────────────────────────────────────────────────┐ │
│ │   Compacta    │  [ Equilibrada ]  │     Padrão     │ │
│ │     75%       │    85% · Ideal    │      100%      │ │
│ └────────────────────────────────────────────────────┘ │
├────────────────────────────────────────────────────────┤
│ ⚙  Perfil, senha e preferências                        │
│ ▤  Guia de Uso                                         │
│ →  Sair da conta                                       │
└────────────────────────────────────────────────────────┘
```

*(Nota visual: o texto auxiliar dentro da opção padrão é discreto e curto — `"85%"` abaixo de `"Equilibrada"`, mantendo simetria tipográfica `75%` / `85%` / `100%`. O estado recomendado é comunicado via `title` e no balão `?`, evitando quebrar o alinhamento horizontal da pílula central.)*

Versão limpa definitiva das 3 células do controle segmentado:

```text
┌────────────────────────────────────────────────────────┐
│ Tamanho da tela                                   (?)  │
│ ┌─────────────────┬──────────────────┬───────────────┐ │
│ │    Compacta     │   Equilibrada    │    Padrão     │ │
│ │       75%       │       85%        │     100%      │ │
│ └─────────────────┴──────────────────┴───────────────┘ │
│ Vale neste navegador em telas de computador.           │
└────────────────────────────────────────────────────────┘
```

### 2.3. Especificação Visual, Estados e Tokens

- **Rótulo e ajuda:** `"Tamanho da tela"` em `text-[12px] font-medium text-[var(--text-primary)]`, acompanhado na mesma linha por `<HelpTip topicId="profile.displayScale" />` (`justify-between`).
- **Linha de apoio curta** (apenas no `ProfileSettingsPage`, opcional/enxuta no menu como `text-[11px] leading-[15px] text-[var(--text-muted)]`): *"Mais espaço na tela ou letras maiores neste computador."*
- **Contêiner segmentado (`role="radiogroup"`, `aria-label="Tamanho da tela"`):**
  - `grid grid-cols-[1fr_1.18fr_0.92fr] p-0.5 gap-0.5 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]`
  - Essa proporção sutil (`1 : 1.18 : 0.92`) acomoda com folga as palavras `"Compacta"`, `"Equilibrada"` e `"Padrão"` dentro de `252px` úteis (`276px - 24px padding`), sem truncamento e sem quebra em 2 linhas — mesmo quando o usuário estiver em `75%` (`207px` físicos).
- **Cada opção (`role="radio"`, `aria-checked={selected}`):**
  - Rótulo principal: `text-[11px] leading-4 font-medium whitespace-nowrap` (`Compacta` · `Equilibrada` · `Padrão`).
  - Porcentagem secundária: `text-[10px] leading-3 tabular-nums` (`75%` · `85%` · `100%`).
  - **Ativa:** `bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold border border-[var(--border-hairline)] shadow-[0_1px_2px_rgba(20,23,26,0.06)] rounded-[4px]` (no escuro, o contraste entre `--bg-surface` `#15191e` e `--bg-surface-subtle` `#1c2128` é sutil — reforçar borda ativa com `border-[var(--border-strong)]` e indicador `text-[var(--accent-link)]` no percentual para reconhecimento instantâneo!).
  - **Inativa:** `text-[var(--text-secondary)] border border-transparent hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface-active)]/50 rounded-[4px]`.
  - **Foco por teclado:** mantém `:focus-visible` global (`outline: 2px solid var(--accent-link); outline-offset: 2px`).
- **Comportamento ao clicar:**
  - Efeito imediato (sem recarregar a página e sem fechar abruptamente o menu, permitindo testar `75%` ↔ `85%` ↔ `100%` e comparar na hora).
  - Persistência local no navegador (escopo definido pelo Solution Architect). Sem chamada de API.
  - Em `ProfileSettingsPage`, o atributo no documento (`data-display-scale="compact" | "balanced" | "default"`) mantém ambos os controles sincronizados automaticamente em tempo real.
- **Idioma 100% Humano (`RNF-095`):**
  - **Proibido** exibir termos como *zoom*, *CSS*, *viewport*, *DPI*, *breakpoint*, *dvh*, *transform*, *z-index*, *localStorage* ou *0.75x*.
  - Novo tópico proposto em `apps/web/src/shared/help/helpCatalog.ts` (`profile.displayScale`):
    - **`screen`:** `"Menu do usuário / Preferências"`
    - **`title`:** `"Tamanho da tela"`
    - **`whatIs`:** `"Ajusta a proporção geral dos textos, campos e tabelas no computador para mostrar mais informações de uma vez ou priorizar letras maiores."`
    - **`impact`:** `"Vale apenas neste navegador e somente em telas de computador. Em celulares e tablets, a tela permanece no tamanho padrão para facilitar a leitura e o toque. Relatórios impressos ou em PDF sempre saem em tamanho real."`

### 2.4. Legibilidade Real nos 3 Presets (`PD-02` = A)

Com base na auditoria factual de `docs/product/TASK-016-requirements.md` §1.4 (1.815 ocorrências de fonte fixa em `px`, sendo 90,4% entre `11px` e `13px`):

| Elemento Base no Código | `Compacta` (75%) | **`Equilibrada` (85% — Padrão)** | `Padrão` (100%) | Avaliação Visual / Ergonômica |
| :--- | :---: | :---: | :---: | :--- |
| Etiquetas compactas (`10px`, 26 usos) | `7,5 px` | **`8,5 px`** | `10,0 px` | Aceitável apenas em badges curtos e maiúsculos. |
| Selos e cabeçalhos de tabela (`11px`, 474 usos) | `8,25 px` | **`9,35 px`** | `11,0 px` | A 75% exige boa nitidez de monitor; a 85% permanece nítido. |
| Ajudas e rótulos menores (`12px`, 688 usos) | `9,0 px` | **`10,2 px`** | `12,0 px` | Bom equilíbrio a 85%; confortável em notebooks 1280–1440px. |
| Tabelas, inputs e menus (`13px`, 480 usos) | `9,75 px` | **`11,05 px`** | `13,0 px` | Leitura fluida a 85%; ganho de +18% de espaço útil. |
| Texto base `body` e campos (`14px`) | `10,5 px` | **`11,9 px`** | `14,0 px` | Conforto editorial preservado no padrão 85%. |
| Títulos de página (`20px`, 44 usos) | `15,0 px` | **`17,0 px`** | `20,0 px` | Hierarquia clara nos 3 presets. |
| Altura `.ledger-input` (`36px`) | `27,0 px` | **`30,6 px`** | `36,0 px` | A 75% fica próximo ao piso de conforto do mouse; a 85% é ágil e precisa. |
| **Micro-ajuste sugerido:** contador de alertas (`AppShell.tsx:545`) | `6,75 px` (`9px`) → **`7,5 px`** | **`8,5 px`** | `10,0 px` | **Recomendação pontual:** elevar apenas essa ocorrência única de `text-[9px]` para `text-[10px] min-w-[16px] h-[16px]` para preservar legibilidade mesmo em `75%`. |

> **Contraste:** todos os tokens permanecem inalterados (`--text-primary`, `--text-secondary` e `--text-muted` já validados WCAG AA nos modos claro e escuro). Em telas com alta densidade ou zoom do SO em 125%–150%, a combinação `Equilibrada (85%)` é o ponto doce entre densidade e zero fadiga visual; `Compacta (75%)` atende em 1 clique quem prefere máxima informação simultânea.

---

## 3. Padrão Visual dos Rodapés Fixos e Barras Inferiores Aderentes (`PD-03` = A)

### 3.1. Anatomia Estrutural Única (Todo `Drawer`, `Modal` e Janela Inline)

Todos os contêineres de diálogo compartilham a **mesma arquitetura vertical flexível**, garantindo que **somente o miolo role** em qualquer altura de janela (`1093×480`, `1280×580`, `1280×720`, `1366×768`, `1440×900`, `1920×1080`, `390×844`, `360×640`) e nos **3 presets (`75%`, `85%`, `100%`)**:

```text
┌────────────────────────────────────────────────────────────────┐
│ [HEADER · shrink-0]                                            │
│   Título (min-w-0 flex-1, truncate/wrap)          [× shrink-0] │
│   Subtítulo opcional                                           │
├────────────────────────────────────────────────────────────────┤ ← border-b --border-hairline
│ [BODY · flex-1 min-h-0 overflow-y-auto overscroll-contain]     │
│                                                                │
│   Campos, seções expansíveis ("Mais opções") e alertas de erro │
│   rolam exclusivamente aqui dentro.                            │
│                                                                │
├────────────────────────────────────────────────────────────────┤ ← border-t --border-hairline
│ [FOOTER · shrink-0 bg-[var(--bg-surface-subtle)]]              │
│   [Ações secundárias/esq.]   [Cancelar]  [Ação Primária]       │
└────────────────────────────────────────────────────────────────┘
```

#### Contrato Visual por Componente Compartilhado

| Componente | Ajustes Visuais e Estruturais Obrigatórios | Notas de Legibilidade (`75%` / `85%` / `100%`) |
| :--- | :--- | :--- |
| **`Drawer.tsx`** | Renderização no topo da página (`createPortal(..., document.body)`); cabeçalho `px-5 py-3.5 shrink-0` (`min-w-0 flex-1` no bloco de título + `shrink-0` no botão `X`); corpo `flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-4`; rodapé `shrink-0 px-5 py-3 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] flex flex-wrap items-center justify-end gap-2`. | Reduzir padding vertical do rodapé de `py-3.5` (14px) para `py-3` (12px) e cabeçalho de `py-4` para `py-3.5` devolve altura útil real em notebooks `454–580px` sem comprimir respiro editorial. Largura padrão `sm:max-w-[460px]` preservada. |
| **`Modal.tsx`** | `createPortal(..., document.body)`; overlay `p-3 sm:p-4`; painel `max-h-[calc(100dvh-1.5rem)] sm:max-h-[90dvh] flex flex-col`; cabeçalho `shrink-0` com `min-w-0 flex-1` no título e `shrink-0` no botão `X`; corpo `flex-1 min-h-0 overflow-y-auto overscroll-contain`; rodapé `shrink-0 px-5 py-3 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] flex flex-wrap items-center justify-end gap-2 rounded-b-[var(--radius-md)]`. | O `p-3` em janelas compactas evita desperdiçar `8px` verticais. `rounded-b-[var(--radius-md)]` impede cantos quadrados do rodapé sobre o painel arredondado. |
| **`InlineCategoryCreatePopover.tsx`** *(Crítico)* | Adicionar `max-h-[calc(100dvh-1.5rem)] sm:max-h-[90dvh] w-full max-w-[420px]` no diálogo; cabeçalho `shrink-0` (`min-w-0 flex-1` + `X shrink-0`); corpo `flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-3.5`; rodapé `shrink-0 px-4 py-2.5 flex flex-wrap items-center justify-end gap-2 rounded-b-[var(--radius-md)] bg-[var(--bg-surface-subtle)]`. Overlay `p-3 sm:p-4`, `z-[60]`. | Corrige o corte total ao expandir *"Mais opções (DRE e cor)"* ou exibir erro de validação em `1093×480` / `1280×580`. `Cancelar` e `Criar e selecionar` ficam 100% visíveis mesmo com opções abertas. |
| **`InlineAccountCreateModal.tsx`** | Overlay `p-3 sm:p-4`, `z-[60]`; painel `w-full max-w-[460px] max-h-[calc(100dvh-1.5rem)] sm:max-h-[90dvh]`; cabeçalho `shrink-0` (`min-w-0 flex-1` + `X shrink-0`); corpo `flex-1 min-h-0 overflow-y-auto overscroll-contain`; rodapé `shrink-0 flex flex-wrap items-center justify-end gap-2 rounded-b-[var(--radius-md)]`. | Com 7+ campos e alerta de erro, rola apenas o miolo. Rodapé nunca perde `"Criar conta e usar agora"`. |
| **`InlinePaymentMethodModal.tsx`** | Trocar `max-h-[90vh]` estático por `max-h-[calc(100dvh-1.5rem)] sm:max-h-[90dvh]`; overlay `p-3 sm:p-4`, `z-[60]`; painel `w-full max-w-[440px]`; cabeçalho `shrink-0` (`min-w-0 flex-1` + `X shrink-0`); corpo `flex-1 min-h-0 overflow-y-auto overscroll-contain`; rodapé `shrink-0 flex flex-wrap items-center justify-end gap-2 rounded-b-[var(--radius-md)]`. | Protege contra barras dinâmicas de navegador/teclado móvel e corrige o canto inferior quadrado do rodapé atual. |
| **`PrintReportLayout.tsx`** | Barra superior de ações (`Imprimir / Salvar PDF`, `Fechar`) com `shrink-0 flex-wrap gap-2`; corpo da folha executiva com `flex-1 min-h-0 overflow-y-auto overscroll-contain print-scroll-reset`; painel `max-h-[calc(100dvh-1.5rem)] sm:max-h-[92dvh]`. | Barra superior sempre acessível em tela baixa; impressão/PDF sempre em A4 real (`100%`). |

> **Atenção a `transform` nas animações de entrada (`index.css:100–106`):**  
> As classes `.animate-drawer-right` e `.animate-sheet-up` usam `animation-fill-mode: both`, mantendo `transform: translateX(0)` / `translateY(0)` ativo após o término da animação. Isso cria um *containing block* que pode interferir em elementos `position: fixed` aninhados. **Diretriz:** alterar `both` para `backwards` (ou remover `transform` no keyframe final após a transição), preservando o movimento fluido em GPU (`transform` + `opacity`, `220ms`, `cubic-bezier(0.16, 1, 0.3, 1)`) sem deixar contexto residual de posicionamento.

### 3.2. Hierarquia de Ações e Quebra Limpa (`flex-wrap`) nos Rodapés

Padronizamos **3 arquétipos de rodapé**, evitando improviso entre módulos:

#### Arquétipo A — Fluxo Direto (2 ações)
*Exemplos:* `QuickEntryDrawer`, `CardPurchaseDrawer`, `PayInvoiceDrawer`, `ReserveContributionDrawer`, `ReserveRedemptionDrawer`, `CardDrawer`, `ReserveDrawer`, `InlineCategoryCreatePopover`, `InlineAccountCreateModal`, `InlinePaymentMethodModal`.

```text
┌────────────────────────────────────────────────────────┐
│                           [ Cancelar ] [ Salvar e Pagar ]
└────────────────────────────────────────────────────────┘
```
- `flex flex-wrap items-center justify-end gap-2`
- Secundário (`variant="secondary"`) sempre à esquerda do primário (`variant="primary"`).
- Em textos longos em telas estreitas (`360px`) ou com botão de carregamento, o par quebra com alinhamento à direita, mantendo o botão primário como **último elemento inferior direito**.

#### Arquétipo B — Edição com Ação Destrutiva (3 ações)
*Exemplos:* `EditEntryModal`, `RecurrenceRuleDrawer`, `CommitmentDrawer`.

```text
┌────────────────────────────────────────────────────────┐
│ [ Excluir definitivamente ]    [ Cancelar ] [ Salvar ] │
└────────────────────────────────────────────────────────┘
```
- Contêiner externo: `w-full flex flex-wrap items-center justify-between gap-2`
- Ação destrutiva à esquerda (`variant="ghost"` com `text-[var(--semantic-expense)]` ou `variant="danger"` apenas em confirmações irreversíveis).
- Bloco direito **agrupado indivisível** (`flex flex-wrap items-center justify-end gap-2 ml-auto`): `[Cancelar]` + `[Salvar alterações]`. Se houver quebra, *Excluir* fica na linha superior esquerda e `[Cancelar] [Salvar]` permanecem juntos na linha inferior direita.

#### Arquétipo C — Rodapé Carregado (`EntryDetailDrawer`, 4–7+ ações em `460px`)
Em vez de espremer 7 botões heterogêneos numa linha só, adotar **2 faixas sutis com hierarquia clara**:

```text
┌────────────────────────────────────────────────────────────────┐
│ [ Editar lançamento ] [ Editar na série ] [ Estornar ]         │ ← Faixa 1: gestão & correção
│ [ Cancelar lançamento ] [ Excluir definitivamente ]            │   (size="sm", wrap natural)
├────────────────────────────────────────────────────────────────┤ ← border-t --border-hairline/70
│ [ Fechar ]  [ Pagar utilizando reserva ]          [  Pagar  ]  │ ← Faixa 2: decisão principal
└────────────────────────────────────────────────────────────────┘   (ml-auto, sempre ancorada)
```

- **Faixa 1 (somente se houver ações secundárias/administrativas):** `flex flex-wrap items-center gap-1.5 w-full pb-2.5 border-b border-[var(--border-hairline)]` — botões compactos (`size="sm"`), agrupando edição/estorno/cancelamento/exclusão com claro distanciamento físico da ação principal.
- **Faixa 2 (sempre presente):** `flex flex-wrap items-center justify-end gap-2 w-full` — `[Fechar]` (`secondary`), `[Pagar utilizando reserva]` (`subtle`, quando elegível) e **`[Pagar]` / `[Receber]`** (`primary`, última posição à direita).
- **Por que funciona nos 3 presets:**
  - `100%` (`460px`): Faixa 1 organiza em 2 linhas calmas e escaneáveis; Faixa 2 cabe inteira numa única linha limpa.
  - `85%` (`460px` lógicos): igual ou ainda mais folgado, zero truncamento.
  - `75%` (`460px` lógicos): botões mantêm legibilidade mínima com rótulos claros sem corte lateral; em telas móveis (`360px`), cada faixa quebra suavemente sem barra de rolagem horizontal.
- **Rótulos longos em `Button`:** manter `whitespace-nowrap` em desktop (`sm+`) para evitar botões altos e desbalanceados; permitir `max-w-full whitespace-normal text-center leading-tight h-auto min-h-8 py-1.5` **somente se** o rótulo exceder a largura do painel em mobile estreito (`< 400px`) — exemplo: `"Confirmar fechamento de 2026 e ativar 2027"`.

### 3.3. Barra Inferior Aderente em Páginas Extensas (`PD-03` = A · `RF-148.1`)

#### Linguagem Visual Comum (`.sticky-action-bar` / classe utilitária dedicada)
- **Posicionamento:** `sticky bottom-14 lg:bottom-0 z-20`
  - **Crucial no mobile (`< 1024px`):** `bottom-14` (`56px`) posiciona a barra **exatamente acima da navegação inferior móvel (`AppShell.tsx:1071`, `h-14`, `z-30`)**, eliminando qualquer colisão entre a barra de confirmação e os ícones *Painel / Lançamentos / + / Contas / Mais*.
- **Superfície:** sólida `bg-[var(--bg-surface)]` (sem transparência nem `backdrop-blur`), `border-t border-[var(--border-strong)]`, elevação sutil via novo token `--shadow-sticky-bar` (`0 -4px 12px rgba(20, 23, 26, 0.06)` claro · `0 -4px 16px rgba(0, 0, 0, 0.34)` escuro).
- **Layout interno:** `px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3`, com `rounded-b-[var(--radius-md)]` quando ancorada ao rodapé de uma seção/card e `data-no-print="true"`.
- **Proteção contra encobrimento do último item:** adicionar espaçamento inferior compatível (`pb-4` extra) antes da barra ou no fim do bloco para que o último item da lista role completamente acima da barra.

#### Aplicação 1 — `CycleClosurePage.tsx` (Etapas 1, 2 e 3)

| Etapa | Bloco Esquerdo (Resumo Contextual `tabular-nums`) | Bloco Direito (`flex-wrap items-center justify-end gap-2 ml-auto`) | Acento Visual |
| :--- | :--- | :--- | :--- |
| **Etapa 1** (*Pendências*) | *"X pendência(s) em aberto"* (ou *"Nenhuma pendência aberta"*) | `[Avançar para Planejamento de {nextYear} →]` (`primary`) | `border-t border-[var(--border-strong)]` |
| **Etapa 2** (*Planejamento*) | Compacto (`hidden sm:flex items-center gap-4 text-[12px]`): **Resultado projetado** (`±R$ ...` semântico verde/vermelho) | `[Voltar às pendências]` (`secondary`) · `[Revisar e confirmar fechamento →]` (`primary`) | `border-t border-[var(--border-strong)]` |
| **Etapa 3** (*Confirmação Solene*) | Texto curto (`text-[12px] text-[var(--semantic-warning)] font-medium`): *"Encerra {year} e ativa {nextYear}"* | `[Voltar para revisão]` (`secondary`) · `[Confirmar fechamento de {year} e ativar {nextYear}]` (`primary`) | `border-t-2 border-[var(--semantic-warning-accent)]` *(sinalização de ação definitiva)* |

```text
┌──────────────────────────────────────────────────────────────────────┐
│ Resultado projetado: +R$ 18.450,00   [ Voltar ] [ Revisar e confirmar → ]
└──────────────────────────────────────────────────────────────────────┘
  ↑ bg-[var(--bg-surface)] · border-t --border-strong · --shadow-sticky-bar
```

- A barra acompanha **o fundo da janela visível** enquanto o usuário revisa 15+ contas ou 20+ itens orçamentários, evitando rolar até o final para avançar ou confirmar.
- Em **75%**, **85%** e **100%**, o resumo à esquerda e os botões à direita mantêm leitura clara e nunca colidem graças a `flex-wrap` e `ml-auto` no grupo de ação.

#### Aplicação 2 — `ReconciliationPage.tsx` (Layout *Split-Check*)
- O formulário e as 2 colunas ficam dentro de um contêiner dedicado (`<div className="space-y-4">`), **antes** da seção *"Histórico de conferências desta conta"*.
- A barra aderente é **vinculada somente ao bloco Split-Check** (quando o usuário rola até o Histórico abaixo, a barra sai naturalmente da vista em vez de cobrir a tabela de auditoria!).
- Renderizada **apenas quando `canReconcile === true`** (usuários somente-leitura nunca veem uma barra de confirmação desabilitada/morta).
- Conecta-se ao formulário existente via atributo nativo `form="reconciliation-form"` e `type="submit"` (100% acessível por teclado e leitores de tela).

```text
┌──────────────────────────────────────────────────────────────────────┐
│ Prévia: R$ 4.200,00 → R$ 4.150,00  [Ajuste -R$ 50,00]                │
│                              [ Confirmar conferência e gerar ajuste ]│
└──────────────────────────────────────────────────────────────────────┘
```
*(Em desktop `>= 768px`, prévia e botão ficam lado a lado em 1 única linha horizontal; o botão adota `size="md"` em vez de `size="lg" w-full` para manter proporção elegante com os presets `75%`/`85%`/`100%` e não dominar a altura vertical em notebooks `454–580px`.)*

- Quando `reportedBalanceMinor === null`, o lado esquerdo exibe mensagem calma em `--text-muted`: *"Informe o saldo do extrato bancário para liberar a confirmação"*, e o botão permanece `disabled`.

#### Nota de Coerência — `ProfileSettingsPage.tsx`
- Conforme `RF-148.1`, avaliamos explicitamente `ProfileSettingsPage.tsx`. Diferente de `CycleClosurePage` e `ReconciliationPage`, ela **não possui um único formulário final**, e sim **3 cartões independentes** (*Organização*, *Alterar senha*, *Códigos de recuperação*), cada um com seu próprio botão curto (`Salvar configurações`, `Atualizar senha`, `Gerar 6 novos códigos`).
- **Decisão visual:** **não** adicionar barra inferior aderente nessa página (seria ambíguo qual ação ela dispararia). Manter os botões dentro dos respectivos cartões, beneficiados diretamente pela escala compacta em desktop (`85%` padrão).

### 3.4. Menus Suspensos do Topo, Barra Lateral e Balão de Ajuda `?` (`RF-147`)

- **Menus suspensos do header** (`Organizações`, `Perfis Financeiros`, `Alertas Financeiros`, `Menu do usuário`):
  - Adicionar `max-h-[calc(100dvh-var(--topbar-height)-1.5rem)] overflow-y-auto overscroll-contain` (em mobile: `max-h-[calc(100dvh-7rem)]` para respeitar o topo quebrado em 2 linhas).
- **Shell desktop e barra lateral (`AppShell.tsx`):**
  - Substituir `min-h-screen` por contêiner estruturado que mantenha a barra lateral presa à janela visível em desktop (`lg:h-dvh lg:overflow-hidden` ou `lg:sticky lg:top-[var(--topbar-height)] lg:h-[calc(100dvh-var(--topbar-height))]` — preferencialmente **`lg:sticky`** no `<aside>` para preservar a rolagem natural da janela em páginas longas e garantir que `sticky bottom-0` de `CycleClosurePage` e `ReconciliationPage` funcione com 100% de previsibilidade!).
  - O miolo de links da barra lateral (`AppShell.tsx:724`) recebe `flex-1 min-h-0 overflow-y-auto`, mantendo o rodapé **`Atalho: N (Lançar)` + botão recolher** (`AppShell.tsx:872`) sempre visível no canto inferior esquerdo da janela em páginas longas.
  - **Menu mobile (`AppShell.tsx:907–922`):** adicionar `shrink-0` no cabeçalho e `min-h-0` no corpo rolável.
- **Balão de ajuda contextual `?` (`HelpTip.tsx`):**
  - Adicionar `max-h-[calc(100dvh-1.5rem)] overflow-y-auto overscroll-contain` e respeitar margem mínima de `12px` das bordas da janela após a redução de escala (validação de cálculo de coordenadas delegada ao Solution Architect).

---

## 4. Posicionamento das Notificações (`ToastProvider.tsx` · `PD-05` = A · `RF-146`)

### 4.1. Novo Ancoramento e Camadas (`z-index`)

- **Posição Desktop (`>= 640px`):** **topo direito fixo**, logo abaixo da barra superior:
  - `sm:top-[calc(var(--topbar-height)+0.75rem)] sm:right-4 sm:inset-x-auto`
  - Com `--topbar-height: 56px`, o topo do primeiro toast começa em **`y = 68px`**.
  - Isso libera totalmente:
    1. A barra superior (`y = 0..56px`) e o botão `Menu do usuário`;
    2. O botão **`X` (Fechar)** de qualquer `Drawer` aberto (`y ≈ 14..42px`);
    3. **100% do rodapé inferior** de todos os `Drawer`, `Modal`, janelas inline e barras aderentes (`y` entre `400px` e `900px`).
- **Posição Mobile (`< 640px`):** `top-3 inset-x-3` (largura confortável `w-auto`, `max-w-[360px] mx-auto sm:mx-0`). Como os *bottom sheets* sobem de baixo para cima (`max-h-[92dvh]`), o topo mantém distância total do rodapé de confirmação e da navegação inferior (`h-14`).
- **Largura e contenção:** `w-auto max-w-[360px]` (enxugado de `380px` para menor intrusão lateral em `Drawer` de `460px`), máximo de 3–4 notificações visíveis (`slice(-3)`), `pointer-events-none` no contêiner (somente os cartões visíveis recebem clique) e `data-no-print="true"` para nunca aparecerem em PDFs.
- **Microinteração corrigida:** substituir `animate-sheet-up` (que subia de baixo, direção incorreta para o topo!) por **`animate-toast-in-top`** (`opacity: 0, transform: translateY(-10px)` → `opacity: 1, transform: translateY(0)`, `180ms`, `var(--ease-precision)`), respeitando integralmente `@media (prefers-reduced-motion: reduce)`.
- **Estética preservada:** mantém borda esquerda semântica de `3px` (`--semantic-income`, `--semantic-expense`, `--semantic-warning-accent`, `--accent-primary`), fundo `--bg-surface`, borda `--border-hairline` e sombra contida `--shadow-popover`.

### 4.2. Escada Formal de Camadas (`z-index`)

Corrige o conflito atual onde `ToastProvider` e janelas inline dividiam `z-[60]`:

| Camada | Componentes | Motivo |
| :--- | :--- | :--- |
| `z-10` | Cabeçalhos/colunas fixas de tabelas (`DRE`, `Planejamento Anual`) | Nunca cobrem navegação nem barras de ação. |
| `z-20` | Barras inferiores aderentes (`CycleClosurePage`, `ReconciliationPage`) | Ficam sobre o conteúdo da página, mas abaixo do header e painéis. |
| `z-30` | Barra superior (`AppShell header`) e navegação móvel inferior (`h-14`) | Estrutura fixa de navegação. |
| `z-40` | Popovers do header (`Organizações`, `Perfis`, `Alertas`, `Menu do usuário`) | Abrem acima da navegação principal. |
| `z-50` | `Drawer`, `Modal`, menu móvel, `PrintReportLayout` | Camada principal de diálogo. |
| `z-[60]` | `InlineCategoryCreatePopover`, `InlineAccountCreateModal`, `InlinePaymentMethodModal` | Janelas rápidas abertas sobre um `Drawer`. |
| **`z-[65]`** | **`ToastProvider` (topo direito)** | Mensagens de sucesso/erro de janelas inline continuam visíveis, **sem jamais obstruir rodapés**. |
| `z-[70]` | `HelpTip` (`?` contextual) | Ajuda aberta permanece sempre legível acima de qualquer diálogo ou toast. |

---

## 5. Largura Máxima em Monitores Desktop Largos (`PD-04` = A · `RF-151.3`)

### 5.1. O Problema Real com a Escala Compacta

Em `1920×1080`, descontando a barra lateral expandida (`240px`):
- A **100%**: área útil horizontal = `1680px` → teto atual `1360px` deixa `160px` vazios de cada lado.
- A **85% (padrão)**: largura lógica = `2259px`, área útil = `2019px` → teto atual `1360px` desperdiçaria **`659px`** (`330px` vazios por lado!).
- A **75%**: largura lógica = `2560px`, área útil = `2320px` → teto atual `1360px` desperdiçaria **`960px`** (`480px` vazios por lado!).

### 5.2. Sistema Editorial de 3 Faixas de Largura

Substituir o teto único fixo `max-w-[1360px]` em `AppShell.tsx:1045` por **3 tokens nomeados em `tokens.css`**, mantendo sempre `mx-auto` (centralização equilibrada sobre `--bg-canvas` em monitores QHD/4K/ultrawide) e padding fluido `px-3.5 sm:px-6 xl:px-7`:

| Faixa | Token CSS | Teto Máximo | Comportamento em `1920px @ 85%` | Telas Mapeadas |
| :--- | :--- | :---: | :--- | :--- |
| **1. Leitura & Formulário Focado** | `--content-max-reading` | **`820px`** *(inalterado)* | Foco vertical confortável (~75–85 caracteres por linha); respiro lateral generoso. | `ProfileSettingsPage` *(e telas de entrada/cadastro fora do shell mantêm `max-w-[440px]` próprio).* |
| **2. Operacional Padrão** | `--content-max-standard` | **`1440px`** *(evolução leve de `1360px`)* | +80px de respiro para grades de cards e filtros sem esticar formulários horizontais. | `OverviewPage`, `AccountsPage`, `ReconciliationPage`, `CreditCardsPage`, `InvoiceDetailPage`, `TransfersPage`, `ReservesPage`, `RecurrencesPage`, `CommitmentsPage`, `CycleClosurePage` *(Etapas 1 e 3)*, `ProjectionsSimulatorPage`, `CurrenciesPage`, `ContextsCategoriesPage`, `CategoriesPage`, `CostCentersPage`, `TeamPermissionsPage`, `AuditLogPage`, `ExecutiveDashboardPage`. |
| **3. Alta Densidade / Multi-Coluna** | `--content-max-wide` | **`1920px`** | Aproveita quase toda a janela (`~1920px` de `2019px` úteis em `85%`), reduzindo drasticamente rolagem horizontal em matrizes e tabelas! Em QHD/ultrawide, ainda protege contra linhas infinitas. | **Obrigatórias (`PD-04`):** `/planning/cycles` (`AnnualCyclesPage`), `/reports/dre` (`DreReportPage`), `/ledger` (`LedgerPage`), `/reports/cash-flow` (`CashFlowPage`). **Recomendadas para consistência da subnavegação de relatórios:** `/reports/annual-comparison` (`AnnualComparisonPage`), `/reports/consolidated` (`ConsolidatedAnalyticsPage`) — evita "salto" brusco de largura ao alternar abas em `ReportingSubnav`. *(Opcional: `CycleClosurePage` na Etapa 2 quando o usuário expande os 12 meses.)* |

### 5.3. Regras de Acabamento *Precision Ledger* nas Telas Largas
- **Centralização e papel:** manter `mx-auto` e o fundo quente `--bg-canvas` (`#f7f7f5` / `#0e1114`) nas laterais residuais de monitores QHD/ultrawide — sensação de página editorial bem diagramada, nunca de planilha esticada ao infinito.
- **Medida de leitura preservada:** banners de alerta, textos explicativos (`EmptyState`, notas acima de tabelas) e resumos em prosa dentro de telas Tier 3 continuam limitados a largura confortável de leitura (ex.: `max-w-[78ch]` em parágrafos soltos), enquanto **tabelas, gráficos duplos e barras de filtro** usam toda a faixa `1920px`.
- **Faixas de KPIs e gráficos:** `FourBalanceStrip` e grades `grid-cols-2 lg:grid-cols-4` mantêm alinhamento rígido em `tabular-nums`, sem distorção proporcional em `75%`/`85%`/`100%`.
- **Compatibilidade de `AppShell` header (`task011`):** definir explicitamente `--topbar-height: 56px;` em `apps/web/src/styles/tokens.css`, **preservando** `min-h-[var(--topbar-height)]`, `flex-wrap` e `sm:flex-nowrap` sem classe literal `h-14` no `<header>` (`AppShell.tsx:319`), garantindo compatibilidade direta com `task011_payment_methods_autonomy_ui.test.tsx:1409–1412`.

---

## 6. Resumo de Novos Tokens Propostos (`apps/web/src/styles/tokens.css`)

```css
/* Dimensões Estruturais (TASK-016) */
--topbar-height: 56px;
--content-max-reading: 820px;
--content-max-standard: 1440px;
--content-max-wide: 1920px;

/* Elevação de Barra Inferior Aderente */
--shadow-sticky-bar: 0 -4px 12px rgba(20, 23, 26, 0.06); /* dark: 0 -4px 16px rgba(0, 0, 0, 0.34) */
```

- **Atributo raiz proposto** (seguindo o padrão `data-theme="dark"` já adotado por `ThemeProvider.tsx`):
  - `data-display-scale="compact" | "balanced" | "default"` (padrão desktop: `"balanced"` = `85%`; `< 1024px` e `@media print`: sempre escala real `100%`).
- **Motion:**
  - `.animate-toast-in-top` (nova, `180ms`, `var(--ease-precision)`, `translateY(-10px) -> 0` + `opacity`).
  - `.animate-drawer-right` e `.animate-sheet-up`: ajustar fill-mode para não reter `transform` residual após término da entrada.
  - `@media (prefers-reduced-motion: reduce)` já cobre automaticamente todas as animações e transições em `index.css:112–121`.

---

## 7. Checklist de Verificação Visual & Acessibilidade (Para Implementação e QA)

1. **Matriz de resoluções (`RNF-091`):** validar visualmente cabeçalho, `X`, corpo rolável e rodapé fixo 100% visíveis e clicáveis em `1093×480`, `1280×580`, `1280×720`, `1366×768`, `1440×900`, `1920×1080`, `390×844` e `360×640`.
2. **Os 3 presets (`75%`, `85%`, `100%`):** confirmar que o seletor `"Tamanho da tela"` no `Menu do usuário` e em `ProfileSettingsPage` está sincronizado, sem truncar `"Equilibrada"`, sem exibir controle inativo em `< 1024px` e sem faixas vazias na janela.
3. **Sem colisão de `Toast`:** disparar toasts de sucesso/aviso/erro com `QuickEntryDrawer`, `EntryDetailDrawer`, `InlineCategoryCreatePopover` (expandido), `InlineAccountCreateModal` e `InlinePaymentMethodModal` abertos — zero obstrução do rodapé direito e zero obstrução do botão `X`.
4. **Sem colisão no mobile:** confirmar que a barra aderente de `CycleClosurePage` e `ReconciliationPage` fica acima da navegação móvel inferior (`bottom-14`) e sem rolagem horizontal.
5. **Teclado e foco:** `Tab`/`Shift+Tab` percorre `"Tamanho da tela"` (`role="radiogroup"`), `:focus-visible` nítido, `Esc` fecha apenas a janela de topo (preservando dados do `Drawer` pai), `Ctrl/Cmd+Enter` continua salvando e `Ctrl+`/`Ctrl-` do navegador segue livre.
6. **Impressão/PDF (`RF-152`):** confirmar `PrintReportLayout` com barra superior fixa e relatório A4 em escala real `100%` mesmo com desktop ajustado para `75%` ou `85%`.
7. **Temas claro e escuro:** validar borda ativa do controle segmentado, contraste da faixa Warning na Etapa 3 de `CycleClosurePage` e sombra `--shadow-sticky-bar` nos dois temas.
8. **Linguagem humana (`RNF-095`):** revisão final de cópia garantindo zero jargões técnicos em rótulos, opções e balão de ajuda `?`.

---

## 8. Limitações e Pontos Dependentes do Solution Architect

- **Mecanismo técnico de escala global** (propriedade CSS/estratégia compatível com Chrome, Edge, Firefox e Safari, comportamento de `getBoundingClientRect()` em `HelpTip.tsx` e `dvh` em painéis) é responsabilidade da especificação em `docs/architecture/TASK-016-architecture.md`. Esta proposta mantém neutralidade quanto ao mecanismo, especificando apenas os **efeitos visuais, tokens, contratos de contenção e critérios de legibilidade**.
- **Chave e formato de persistência local** da preferência `"Tamanho da tela"` (ex.: alinhada a `ledger_ui_theme` em `ThemeProvider.tsx`) fica a cargo do Solution Architect.
- **Módulo de leitura `ProfileSettingsPage`:** não recebe barra inferior aderente por possuir 3 formulários independentes (justificado na §3.3).

## Aprovação vigente

2026-12-25 — O PO confirmou nesta conversa: “Confirmo, pode continuar”, em resposta à aprovação das arquiteturas TASK-016/017, direção visual TASK-016 e correções descritas nos pareceres de revisão. Escopo aprovado: corrigir Escape, justificativa de restauração e invariante no banco, seguido de QA e revisão independente. Publicação exige decisão separada.

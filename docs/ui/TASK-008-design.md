---
task_id: "TASK-008"
title: "Direção Visual e Experiência do Usuário — Gestão Completa de Categorias e Subcategorias"
status: "WAITING_APPROVAL"
agent: "frontend-engineer"
skill: "design-craft"
design_direction: "Precision Ledger Editorial — Árvore Hierárquica Clara de 2 Níveis, Reorganização Segura e Criação Rápida Inline Sem Atrito"
related_documents:
  - "docs/product/TASK-008-requirements.md"
  - ".tasks/active/TASK-008.md"
  - "docs/architecture/TASK-008-architecture.md"
---

# Proposta de Direção Visual e Experiência do Usuário — TASK-008

> **Estado:** `WAITING_APPROVAL` — Proposta visual elaborada conforme `AGENTS.md` (Regra Estrita de Aprovação Humana #3) e skill `design-craft`. Decisões `PD-01` a `PD-05` aprovadas pelo Product Owner; nenhuma codificação frontend será iniciada até o alinhamento final com os contratos técnicos do **Solution Architect** (`docs/architecture/TASK-008-architecture.md`).

---

## 1. Resumo Executivo e Alinhamento com Decisões (`PD-01` a `PD-05`)

A **TASK-008** resolve um gargalo central de descoberta e produtividade: hoje o sistema possui categorias e subcategorias no banco, mas esconde a listagem em uma aba secundária de `"Contextos & Categorias"`, não oferece edição de nome, não permite reorganizar hierarquia, não exibe contagem de vínculos, não permite excluir/mesclar duplicidades e obriga o usuário a abandonar lançamentos quando falta uma categoria ou subcategoria.

| Decisão PO Aprovada | Tradução Visual & Ergonomia na Interface |
| :--- | :--- |
| **`PD-01` — Menu Direto e Separado** | Novo item dedicado **`Categorias & Subcategorias`** (`/settings/categories`) no grupo **Governança** da barra lateral (ao lado de **Centros de Custo**), separando-o de **Contextos Financeiros** (`/settings/contexts`). |
| **`PD-02` — Exclusão Segura, Cascata e Mesclagem** | Contagem real de vínculos visível em cada linha; botão **Excluir** habilitado *apenas* com `0` vínculos e `0` filhas; confirmação explícita em cascata ao arquivar pai com filhas ativas; modal **Mesclar / Substituir** com resumo de impacto e escolha explícita para ciclos fechados. |
| **`PD-03` — Hierarquia de 2 Níveis + DRE Flexível** | Limite estrito a 2 níveis (`Categoria Pai ➔ Subcategoria`) com modal objetivo para **Mover subcategoria**, **Promover a raiz** ou **Rebaixar raiz sem filhas** (travado à mesma natureza `Receita`/`Despesa`). Subcategorias herdam o DRE do pai por padrão com ajuste individual opcional. |
| **`PD-04` — Criação Rápida *Inline* (`+ Nova`)** | Botão discreto **`+ Nova`** nos seletores de `Categoria` e `Subcategoria` (mantendo o seletor de Subcategoria **sempre visível**, mesmo com 0 filhas) em `QuickEntryDrawer`, `CardPurchaseDrawer`, `RecurrenceRuleDrawer` e `CommitmentDrawer`, abrindo mini-modal sobreposto em Portal sem perder nenhum campo digitado. |
| **`PD-05` — Paleta Editorial, Ícones e Ordem** | Paleta contida de **10 tons minerais/editoriais** (modo claro e escuro, zero neon), catálogo enxuto de ícones semânticos (`lucide-react`) e ordem opcional de exibição nas categorias raiz (subcategorias herdam visualmente o tom da categoria pai). |

---

## 2. Exploração Criativa & Direção Visual (`design-craft`)

Seguindo a skill `design-craft`, foram avaliadas três abordagens estruturais para a gestão do plano de contas:

| Critério | Alternativa A *(Descartada)*: Manter Aba em `Contextos & Categorias` + Tabela Plana | Alternativa B *(Descartada)*: Painel Mestre-Detalhe 3 Colunas estilo ERP Contábil | Alternativa C *(Escolhida)*: *Precision Ledger Editorial* — Página Dedicada em Árvore de 2 Níveis + Ações Contextuais em Camadas |
| :--- | :--- | :--- | :--- |
| **Descoberta no Menu** | Baixa — usuário continua sem achar onde gerencia categorias | Média — tela pesada e intimidadora para uso pessoal | **Alta** — item próprio `Categorias & Subcategorias` em 1 clique no menu lateral (`RF-094`) |
| **Clareza da Hierarquia** | Fraca — mistura contexto, pai e filha sem guia visual | Rígida — exige ir e voltar entre painéis horizontais | **Imediata** — recuo estrutural de 2 níveis com fio vertical sutil (`border-l`) e selo cromático herdado |
| **Densidade vs. Respiro** | Baixa ou confusa — excesso de `<select>` inline em todas as linhas | Excesso de bordas, painéis aninhados e microjargão contábil | **Equilibrada** — superfície limpa `--bg-surface`, divisores `1px hairline`, sem poluição de cards aninhados |
| **Segurança Destrutiva** | Alta chance de erro ou sensação de sistema travado sem explicar por quê | Burocracia excessiva para corrigir um simples erro de digitação | **Cirúrgica** — ações frequentes diretas (`+ Subcategoria`, `Editar`) e operações estruturais (`Mover`, `Mesclar`, `Arquivar`, `Excluir`) organizadas sem ruído |
| **Aderência ao Design System** | Baixa — não evolui o produto | Baixa — rompe com a identidade do SaaS | **Total** — reutiliza `tokens.css`, `Button.tsx`, `Badge.tsx`, `Drawer.tsx` e `Modal.tsx` sem novas dependências |

### 2.1. Paleta Editorial Curada (`PD-05` — Zero Neon, Contraste WCAG AA+)

Em vez de seletor hexadecimal livre (que gera cores neon cansativas e quebra de contraste entre tema claro e escuro), as categorias raiz oferecem uma paleta editorial curada de **10 tons minerais** + **Neutra (Automática)**, com pares calibrados para Light Mode (`--bg-surface: #ffffff`) e Dark Mode (`--bg-surface: #15191e`):

| Token / Slug | Nome Humano (PT-BR) | Tom Light Mode | Tom Dark Mode | Uso Sugerido |
| :--- | :--- | :--- | :--- | :--- |
| `null` *(padrão)* | **Neutra (Automática)** | `--text-muted` / `--border-strong` | `--text-muted` / `--border-strong` | Categorias simples sem destaque cromático |
| `petrol` | **Azul Petróleo** | `#164e63` | `#5bb5cf` | Moradia, estrutura, receita principal |
| `cobalt` | **Azul Cobalto** | `#2b5b84` | `#71a7d9` | Transporte, logística, tecnologia |
| `sage` | **Verde Sálvia** | `#1f6f4a` | `#57c48b` | Salário, pró-labore, saúde |
| `olive` | **Verde Oliva** | `#5a6b2c` | `#a3b868` | Alimentação, mercado, educação |
| `ochre` | **Ocre Terroso** | `#9a5b13` | `#e0a24c` | Serviços, impostos, energia |
| `terracotta` | **Terracota** | `#a84332` | `#e67c6b` | Lazer, compras eventuais |
| `plum` | **Ameixa** | `#5b467a` | `#a592cc` | Assinaturas, projetos, investimentos |
| `burgundy` | **Vinho** | `#7f2f3f` | `#cf7284` | Encargos, dívidas, despesas financeiras |
| `slate` | **Ardósia** | `#475569` | `#94a3b8` | Administrativo, escritório |
| `charcoal` | **Grafite** | `#374151` | `#9ca3af` | Outras classificações gerais |

- **Aplicação visual:** na lista da árvore, a cor aparece em um **marcador discreto** (`28×28px` com fundo sutil a ~12% de opacidade contendo o ícone `15px` na cor do token, ou marcador quadrado `10×10px` quando sem ícone) e em um pequeno **filete vertical / ponto** na guia das subcategorias filhas. Subcategorias herdam visualmente a cor da categoria pai (`PD-05`).
- **Catálogo enxuto de ícones (`lucide-react`, zero pacotes novos):** ~18 ícones semânticos opcionais (`home`, `utensils`, `car`, `heart-pulse`, `graduation-cap`, `briefcase`, `shopping-bag`, `wallet`, `landmark`, `zap`, `plane`, `shield`, `wrench`, `gift`, `repeat`, `trending-up`, `receipt`, `paw-print`), sempre acessíveis com `aria-label` no seletor de ícones.

---

## 3. Menu & Navegação (`AppShell.tsx` + `router.tsx` + `App.tsx`)

### 3.1. Rotas (`apps/web/src/app/router.tsx` & `App.tsx`)

| Rota | Constante `APP_ROUTES` | Página Montada | Regra de Acesso |
| :--- | :--- | :--- | :--- |
| `/settings/contexts` | `CONTEXTS` | `ContextsCategoriesPage.tsx` *(focada em Contextos Financeiros)* | Usuários autenticados (`context:read` / `context:manage`) |
| `/settings/categories` | `CATEGORIES` *(nova)* | **`CategoriesPage.tsx`** *(nova página dedicada)* | Usuários com permissão `category:read` no contexto ativo (`RF-094`) |
| `/settings/cost-centers` | `COST_CENTERS` | `CostCentersPage.tsx` | Usuários com `category:read` |

### 3.2. Menu Lateral — Grupo **Governança** (`AppShell.tsx`)

Tanto na sidebar desktop quanto no drawer mobile (`mobileMenuOpen`), o grupo **Governança** passa a exibir dois itens independentes e evidentes:

```
GOVERNANÇA
  [Coins]             Moedas & Cotações        -> /currencies
  [Layers]            Contextos Financeiros    -> /settings/contexts
  [FolderTree]        Categorias & Subcategorias -> /settings/categories   <-- NOVO ITEM DEDICADO (category:read)
  [Tag]               Centros de Custo         -> /settings/cost-centers   (category:read)
  [Users]             Equipe & Permissões      -> /settings/team           (org:manage_users)
  [ShieldCheck]       Auditoria                -> /audit                   (audit:read)
```

- **Separação Limpa de Contextos vs. Categorias (`PD-01`):**
  - O item antigo `"Contextos & Categorias"` passa a se chamar **`Contextos Financeiros`** (`/settings/contexts`).
  - Na tela `/settings/contexts`, a experiência foca diretamente em **Contextos Financeiros** com um atalho discreto no cabeçalho (*"Gerenciar Categorias & Subcategorias →"* apontando para `/settings/categories`).
  - *(Nota de compatibilidade para a etapa de implementação: `ContextsCategoriesPage.tsx` mantém compatibilidade controlada caso algum fluxo/teste antigo ainda referencie sua aba de categorias, enquanto toda navegação oficial e links internos passam a direcionar para `/settings/categories` com `<CategoriesPage />`.)*

---

## 4. Página Dedicada `CategoriesPage.tsx` (`/settings/categories`)

### 4.1. Wireframe Estrutural (Desktop `>= 1024px`)

```
+---------------------------------------------------------------------------------------------------+
| Categorias & Subcategorias                                                [ + Nova categoria ]    |
| Organize receitas e despesas em até 2 níveis, defina o DRE e gerencie vínculos por contexto.      |
+---------------------------------------------------------------------------------------------------+
| Contexto: [ Empresa Alpha (BRL) v ]     Resumo: 12 categorias · 24 subcategorias · 184 vínculos   |
+---------------------------------------------------------------------------------------------------+
| [🔍 Buscar categoria ou subcategoria... ]                                                         |
| Natureza: ( Todas | Receitas | Despesas )   Status: ( Ativas | Arquivadas | Todas )               |
| DRE: [ Todas as classificações v ]                              [ Expandir tudo | Recolher tudo ] |
+---------------------------------------------------------------------------------------------------+
| CATEGORIA / HIERARQUIA                     NATUREZA & DRE                VÍNCULOS        AÇÕES    |
|---------------------------------------------------------------------------------------------------|
| v [🏠] Moradia                              Despesa                       18 vínculos ⓘ  [+ Sub]  |
|   (Ordem 1)                                 Despesas Operacionais Fixas                  [Editar] |
|                                                                                          [Mais ▾] |
|   ├─ • Energia Elétrica                     Despesa · Herda do pai         7 vínculos ⓘ  [Editar] |
|   │                                         (Despesas Operacionais Fixas)                [Mais ▾] |
|   └─ • Manutenção                           Despesa · Ajuste DRE           4 vínculos ⓘ  [Editar] |
|                                             Despesas Operacionais Variáveis              [Mais ▾] |
|---------------------------------------------------------------------------------------------------|
| > [🚗] Transporte                           Despesa                       12 vínculos ⓘ  [+ Sub]  |
|                                             Despesas Operacionais Variáveis              [Editar] |
|                                                                                          [Mais ▾] |
|---------------------------------------------------------------------------------------------------|
|   [✦]  Teste Errado                         Despesa                        0 vínculos    [+ Sub]  |
|                                             Despesas Operacionais Variáveis              [Editar] |
|                                                                                          [Mais ▾] |
|---------------------------------------------------------------------------------------------------|
|   [🔒] Encargos e Juros de Cartão [Sistema] Despesa                        6 vínculos ⓘ  Protegida|
|                                             Despesas Financeiras                                  |
+---------------------------------------------------------------------------------------------------+
```

> **Diretriz Anti-Ruído (`design-craft`):** Em vez de colocar 6 botões textuais lado a lado em todas as linhas (o que causa quebra feia e fadiga visual), cada linha exibe as **2 ações de alta frequência** (`+ Subcategoria` na raiz ativa e `Editar`) + um **menu popover acessível `Mais ações` (`...` / `Mais ▾`)** agrupando com clareza as ações estruturais e de ciclo de vida:
> - **Na Categoria Pai:** `Rebaixar para subcategoria` *(somente se 0 filhas)*, `Mesclar / Substituir`, `Arquivar` / `Reativar`, e `Excluir definitivamente` *(habilitado somente quando 0 vínculos e 0 filhas)*.
> - **Na Subcategoria:** `Mover / Promover` *(mover para outro pai ou promover para raiz)*, `Mesclar / Substituir`, `Arquivar` / `Reativar`, e `Excluir definitivamente` *(habilitado somente quando 0 vínculos)*.

### 4.2. Comportamento Detalhado de Busca, Filtros e Árvore (`RF-095`)

1. **Busca Instantânea por Nome:**
   - Filtra case-insensitive e sem atrito ao digitar (com botão `X` para limpar).
   - **Preservação de contexto na árvore:** se apenas a subcategoria `"Energia Elétrica"` combinar com `"energia"`, a categoria pai `"Moradia"` continua exibida e é **automaticamente expandida** para revelar `"Energia Elétrica"`. Se a categoria pai combinar com a busca, ela permanece visível junto com suas subcategorias que respeitam o filtro de Status/DRE.
2. **Filtros Combinados:**
   - **Natureza (`role="radiogroup"`):** `Todas` | `Receitas` | `Despesas`
   - **Status (`role="radiogroup"`):** `Ativas` *(padrão)* | `Arquivadas` | `Todas`
   - **Classificação no DRE (`<select>`):** `Todas as classificações` + as 6 classificações humanas (`Receita Bruta`, `Receitas Financeiras`, `Deduções de Receita`, `Despesas Operacionais Fixas`, `Despesas Operacionais Variáveis`, `Despesas Financeiras (Encargos e Juros)`). Ao filtrar por Natureza específica, as opções de DRE destacam/filtram as compatíveis.
3. **Contagem Real de Vínculos (`RF-095.2`):**
   - Exibida com `.tabular-nums` (`0 vínculos`, `1 vínculo`, `18 vínculos`).
   - Quando `usageCount > 0`, o indicador é interativo (`<button>` acessível com ícone `Info` discreto): ao passar o mouse/focar ou clicar, exibe popover explicativo com o detalhamento por módulo:
     - `Lançamentos no extrato: X`
     - `Regras recorrentes: Y`
     - `Compras no cartão: Z`
     - `Compromissos limitados: W`
     - `Orçamentos anuais: K`
     - `Despesas indexadas (%): M`
     *(A soma agregada exibida sempre reflete o contrato retornado pelo backend.)*
4. **Selo e Proteção de Categoria de Sistema (`RF-101`):**
   - Exibe badge discreto **`Sistema`** com ícone `Lock` (`title="Categoria padrão protegida pelo sistema"`).
   - Não renderiza `Editar nome`, `Excluir`, `Arquivar`, `Rebaixar` nem `Mesclar` para fora. Se o usuário abrir o menu ou passar no botão de ajuda, vê mensagem clara: *"Categoria padrão do sistema necessária para integridade contábil (conciliação ou encargos de cartão). Não pode ser excluída, arquivada ou mesclada."*
5. **Estado Somente Leitura (`category:read` sem `category:manage`):**
   - `Operador` sem `category:manage` e `Visualizador` visualizam toda a árvore, filtros, cores, classificações DRE e contagem real de vínculos, porém o botão `+ Nova categoria`, `+ Subcategoria`, `Editar` e o menu de mutações ficam ocultos.

---

## 5. Modais & Drawers de Gestão na `CategoriesPage.tsx`

### 5.1. `CategoryFormDrawer.tsx` — Criar / Editar / Personalizar (`PD-03`, `PD-05`, `RF-096`)

Drawer lateral direito (`Drawer.tsx`) limpo para criar Categoria Raiz, criar Subcategoria ou editar qualquer categoria/subcategoria existente:

- **Campos para Categoria Raiz:**
  1. **Nome*** (`input` com foco automático e validação de unicidade no mesmo nível/natureza).
  2. **Natureza (`Receita` | `Despesa`):** controle segmentado na criação; na edição, exibido como selo bloqueado quando já houver registros ou filhas vinculadas, com explicação humana.
  3. **Classificação no DRE:** `<select>` com as opções da mesma natureza (pré-preenchido via `defaultDreClassificationForNature`).
  4. **Cor identificadora (`PD-05`):** grade limpa `6×2` dos 10 tons editoriais + `"Neutra"`, usando `role="radiogroup"` e indicação visual por anel duplo (`ring`) — sem depender apenas de cor.
  5. **Ícone opcional (`PD-05`):** grade compacta de 18 ícones `lucide-react` + `"Sem ícone"`, exibindo prévia ao vivo da etiqueta da categoria.
  6. **Ordem de exibição (opcional):** campo numérico curto (`1, 2, 3...`), com dica: *"Opcional. Itens sem ordem numérica seguem ordem alfabética."*
- **Campos para Subcategoria:**
  1. **Categoria Pai:** seletor ou badge de vínculo claro (mostra apenas categorias raiz ativas da mesma natureza; nunca subcategorias).
  2. **Nome*** (`input`).
  3. **Classificação no DRE (`PD-03`):**
     - Opção 1 *(padrão)*: **`Herdar da categoria pai ({Classificação do Pai})`**
     - Opção 2: **`Definir classificação individual neste nível`** ➔ habilita `<select>` com as opções compatíveis com a natureza (ex.: separar `Despesas Operacionais Fixas` de `Despesas Operacionais Variáveis` dentro da mesma categoria pai).
  4. **Personalização visual:** informa de modo claro que a **cor identificadora é herdada da categoria pai** (`PD-05`), permitindo definir **ordem de exibição** opcional entre as subcategorias irmãs.

### 5.2. `ReorganizeCategoryModal.tsx` — Mover, Promover e Rebaixar (`PD-03`, `RF-097`)

Modal compacto (`max-w-[520px]`) que trava estruturalmente a árvore em **2 níveis** e **mesma natureza**:

- **Quando aberto para uma Subcategoria (Nível 2):**
  - Seletor em 2 cartões limpos:
    - **A. Mover para outra categoria pai:** lista `<select>` contendo **exclusivamente categorias raiz ativas da mesma natureza** (excluindo o pai atual; subcategorias **jamais** aparecem como destino).
    - **B. Promover para categoria principal:** transforma a subcategoria em categoria raiz independente (exibe escolha rápida de Cor editorial opcional).
  - **Resumo prévio:** *"Os {N} vínculos desta subcategoria serão atualizados atomicamente para refletir a nova posição na árvore, sem perder o histórico."*
- **Quando aberto para uma Categoria Raiz (Nível 1):**
  - Se possuir subcategorias filhas (`children.length > 0`): o botão de rebaixar permanece bloqueado/explicado — *"Esta categoria possui {K} subcategorias. O sistema organiza categorias em no máximo 2 níveis; mova ou promova as subcategorias filhas antes de rebaixá-la."*
  - Se possuir `0` subcategorias filhas e não for sistema: permite **Rebaixar para subcategoria de:** `<select>` listando categorias raiz ativas da mesma natureza (exceto ela mesma), com confirmação explícita da migração atômica dos `{N}` vínculos existentes.

### 5.3. `ArchiveCategoryModal.tsx` — Arquivar em Cascata & Reativar (`PD-02`, `RF-098.2`)

- **Arquivar categoria raiz sem filhas ativas (ou subcategoria):** confirmação leve e objetiva destacando que novos lançamentos deixarão de listá-la, mantendo 100% do histórico em extratos, cartões e DRE.
- **Arquivar categoria raiz com filhas ativas (`activeChildrenCount > 0`):** alerta destacado em tom `--semantic-warning-bg` / `--semantic-warning-border`:
  - Lista as filhas que serão afetadas (ex.: *"A categoria 'Lazer' possui 2 subcategorias ativas ('Cinema' e 'Viagens'). Ao arquivar 'Lazer', todas as subcategorias filhas também serão arquivadas em conjunto."*).
  - Confirmação explícita com botão `"Arquivar categoria e 2 subcategorias"`.
- **Reativar subcategoria cujo pai está arquivado:** exibe aviso claro oferecendo 1 clique em `"Reativar categoria pai e subcategoria"` (impedindo subcategoria ativa sob pai inativo).

### 5.4. `MergeCategoryModal.tsx` — Mesclar / Substituir Atômico (`PD-02`, `RF-099`)

```
+-------------------------------------------------------------------+
| Mesclar / Substituir Categoria                                [X] |
| Transfira todos os vínculos de "Mercado" para outra categoria ou  |
| subcategoria ativa da mesma natureza (Despesa).                   |
|-------------------------------------------------------------------|
| Origem selecionada:  Mercado (Despesa · 12 vínculos)              |
|   8 lançamentos · 1 recorrência · 2 compras cartão · 1 orçamento  |
|                                                                   |
| Migrar tudo para o destino ativo *                                |
| [ Alimentação > Supermercado                                  v ] |
|                                                                   |
| +---------------------------------------------------------------+ |
| | Tratamento de Ciclos Anuais Fechados (2 lançamentos fechados) | |
| | (*) Preservar ciclos fechados intactos (Recomendado)          | |
| |     Migra lançamentos em aberto, ciclos ativos/planejados,    | |
| |     cartões abertos e recorrências. Histórico fechado intacto.| |
| | ( ) Migrar também em ciclos já fechados (Auditoria)           | |
| |     [ Justificativa obrigatória: __________________________ ] | |
| +---------------------------------------------------------------+ |
|                                                                   |
| Após concluir a transferência da origem:                          |
| (*) Arquivar "Mercado" após transferir os vínculos                |
| ( ) Excluir "Mercado" definitivamente (disponível se 0 restantes) |
|-------------------------------------------------------------------|
|                              [ Cancelar ]  [ Confirmar mesclagem ]|
+-------------------------------------------------------------------+
```

- **Proteções na UI:**
  - Dropdown de destino agrupa categorias raiz e subcategorias (`Pai > Subcategoria`) **exclusivamente ativas**, **do mesmo contexto** e **da mesma natureza**, omitindo a própria origem e categorias de sistema incompatíveis.
  - Se a origem possuir subcategorias filhas, o modal impede mesclagem direta inconsistente e orienta claramente: *"Mova ou mescle primeiro as subcategorias filhas para que nenhuma subcategoria fique órfã."*
  - A opção *"Migrar também em ciclos já fechados"* só fica habilitada quando o usuário possui permissão de intervenção em ciclo fechado; caso contrário, informa em português claro por que ciclos fechados são preservados (`PD-02`).
  - A opção *"Excluir origem definitivamente"* fica automaticamente bloqueada com explicação caso o usuário opte por preservar registros da origem em ciclos fechados (`"Como o histórico em ciclos fechados foi preservado na origem, ela será arquivada para manter os relatórios íntegros."`).

### 5.5. `DeleteCategoryModal.tsx` — Exclusão Definitiva Segura (`PD-02`, `RF-098.1`)

- **Quando elegível (`usageCount === 0 && childrenCount === 0 && !systemCode`):** modal enxuto confirmando remoção permanente de `"{Nome}"` com registro na auditoria.
- **Quando NÃO elegível (`usageCount > 0` ou `childrenCount > 0`):** no menu de ações, `Excluir definitivamente` aparece sinalizado como indisponível com motivo claro; se clicado/inspecionado, abre diálogo explicativo humano informando a contagem exata (*"Existem 24 vínculos ativos/históricos ligados a 'Alimentação'"*) e oferecendo dois botões de saída corretos no rodapé: **`Arquivar em vez de excluir`** e **`Mesclar / Substituir para outra categoria`**.

---

## 6. Criação Rápida *Inline* (`InlineCategoryCreatePopover.tsx` — `PD-04`, `RF-100`)

### 6.1. Locais de Integração Obrigatórios

| Formulário / Drawer | Campos com `+ Nova` | Natureza Herdada | Observações de Integração |
| :--- | :--- | :--- | :--- |
| **`QuickEntryDrawer.tsx`** | `Categoria` e `Subcategoria` | `INCOME` (aba Receita) ou `EXPENSE` (aba Despesa) | Usa `targetContextId` selecionado no drawer (inclusive modo avulso/contexto específico). |
| **`CardPurchaseDrawer.tsx`** | `Categoria de despesa` e `Subcategoria` | `EXPENSE` (fixa) | Mantém cartão, valor, parcelas, datas e descrição 100% intactos. |
| **`RecurrenceRuleDrawer.tsx`** | `Categoria` e `Subcategoria` | `INCOME` ou `EXPENSE` conforme `entryKind` | Oculto apenas em `PLANNED_RESERVE` (onde categoria é opcional/ausente). |
| **`CommitmentDrawer.tsx`** | `Categoria` e `Subcategoria` | `INCOME` ou `EXPENSE` conforme `entryKind` | Preserva cronograma, entrada, parcelas, datas e conta prevista. |
| *Extensão consistente (reaproveitamento)* | `OccurrenceScopeEditModal.tsx` e `ReserveRedemptionDrawer.tsx` (aba Nova despesa) | Conforme ocorrência / `EXPENSE` | Reutilizam o mesmo componente sem custo extra de manutenção. |

### 6.2. Correção Crítica de UX: Seletor de Subcategoria Sempre Visível (`RF-100.1`)

Atualmente, os drawers condicionam a renderização do campo com `{subcategories.length > 0 && (...)}`, tornando impossível criar a primeira subcategoria de uma categoria durante o lançamento.

**Novo comportamento padrão nos formulários operacionais:**

```
+-----------------------------+   +-----------------------------+
| Categoria *          + Nova |   | Subcategoria        + Nova  |
| [ Pet                   v ] |   | [ Nenhuma subcategoria  v ] |
+-----------------------------+   +-----------------------------+
```

- Quando houver uma categoria selecionada (`categoryId` preenchido), o bloco de **Subcategoria** é **sempre renderizado** (mesmo quando `subcategories.length === 0`).
- O botão **`+ Nova`** ao lado do label aparece **exclusivamente** quando `hasPermission(targetContextId, "category:manage")` é verdadeiro (`RF-100.4`). Usuários `Operador` sem essa permissão ou `Visualizador` veem apenas o rótulo limpo, sem o botão.
- Se `subcategories.length === 0`, o `<select>` de Subcategoria continua limpo com a opção padrão `"Geral / Nenhuma"` (em `CardPurchaseDrawer` mantém `"Geral"`, nos demais `"Nenhuma"`), e o botão `+ Nova` ao lado permite criar a primeira subcategoria ali mesmo.

### 6.3. Mini-Modal Sobreposto & Preservação Absoluta de Estado (`RNF-066`)

Para evitar que drawers com `overflow-y-auto` cortem popovers ancorados no mobile (`360px`) e evitar `<form>` aninhado dentro do `<form>` do drawer pai (o que dispararia submissão acidental ao pressionar `Enter`):

1. **`InlineCategoryCreatePopover.tsx` renderiza via React Portal (`createPortal(..., document.body)`) em camada superior (`z-[60]`):**
   - Backdrop sutil (`bg-[var(--overlay-backdrop)]`) + cartão compacto (`max-w-[400px]`, `animate-sheet-up`) sem `<form>` HTML aninhado (submissão controlada por `onClick` e `onKeyDown` no input para `Enter` com `e.preventDefault(); e.stopPropagation();`).
   - **Tratamento estrito de tecla `Escape`:** registra listener em `capture` (ou com `stopImmediatePropagation`) para que `Esc` feche **apenas** o mini-modal e **não** feche o Drawer pai que está por baixo!
2. **Conteúdo Minimalista e Ágil (1 campo principal + Enter):**
   - **Contexto & Natureza visíveis em chip discreto:** ex. `Contexto: Pessoal · Despesa` (ou `Subcategoria de: Pet · Despesa`).
   - **Nome*** (`input` com auto-foco).
   - **Expansor opcional discreto (`+ Opções de DRE e cor`):** fechado por padrão para velocidade; quando aberto, mostra apenas **Classificação no DRE** (pré-preenchida pela natureza ou herdada do pai) e **Cor editorial** (apenas para categoria raiz).
   - Botões: **`Cancelar`** e **`Criar e selecionar`**.
3. **Atualização Sem Resetar Formulário Pai (`RF-100.3`):**
   - Ao confirmar criação com sucesso:
     - O workspace atualiza o catálogo local de categorias do contexto imediatamente (`upsertCategoryInContext(contextId, created)` + `refreshWorkspace()` em segundo plano, sem fechar o drawer pai).
     - Os `useEffect` de validação de seleção dos drawers são blindados para **não** zerar `categoryId` / `subcategoryId` durante o ciclo de re-renderização após criação.
     - O item recém-criado já aparece selecionado no `<select>` imediatamente e o foco retorna ao fluxo do usuário com toast breve: *"Subcategoria 'Veterinário' criada e selecionada."*

---

## 7. Catálogo de Linguagem 100% Humana & Permissões (`RF-102`, `RF-103`)

Nenhum código técnico, UUID ou enum cru deve aparecer na UI (`humanizeError.ts` & `AuditLogPage.tsx`). Os códigos finais serão sincronizados com a especificação do **Solution Architect**, cobrindo previamente os mapeamentos humanos abaixo:

| Cenário / Código Esperado | Tipo | Texto Humano na Interface (`PT-BR`) |
| :--- | :--- | :--- |
| Categoria duplicada no mesmo nível/natureza | Erro | *"Já existe uma categoria ou subcategoria com este nome neste nível e natureza."* |
| Tentativa de criar 3º nível | Erro | *"O sistema organiza categorias em até 2 níveis (Categoria Principal e Subcategoria). Escolha uma categoria principal."* |
| Divergência de natureza entre pai/filha ou origem/destino | Erro | *"Categorias de Despesa só podem se vincular ou mesclar com categorias de Despesa (e Receita com Receita)."* |
| Exclusão com vínculos ou subcategorias | Erro | *"Não é possível excluir porque existem {N} vínculos ativos ou históricos (ou subcategorias). Arquive ou mescle para outro destino."* |
| Categoria de sistema protegida | Erro | *"Esta é uma categoria padrão do sistema e não pode ser excluída, arquivada ou mesclada."* |
| Rebaixamento bloqueado por filhas | Erro | *"Mova ou promova as subcategorias filhas antes de transformar esta categoria em subcategoria."* |
| Subcategoria reativada com pai inativo | Erro / Aviso | *"A categoria principal está arquivada. Reative a categoria principal primeiro ou confirme a reativação em conjunto."* |
| Movimentação entre contextos/organizações | Erro (`FORBIDDEN`) | *"Operação bloqueada: origem e destino devem pertencer ao mesmo contexto financeiro."* |
| Rótulos de Auditoria (`AuditLogPage.tsx`) | Auditoria | Ações humanas (*"Criação de categoria"*, *"Edição de categoria/subcategoria"*, *"Reorganização hierárquica de categoria"*, *"Arquivamento em cascata de categoria"*, *"Exclusão definitiva de categoria"*, *"Mesclagem e substituição de categoria"*) e chaves de detalhe (*"Categoria pai"*, *"Classificação no DRE"*, *"Cor identificadora"*, *"Ícone"*, *"Ordem de exibição"*, *"Vínculos migrados"*, *"Ciclos fechados preservados"*). |

---

## 8. Responsividade e Acessibilidade (`design-craft`)

### 8.1. Breakpoints
- **Desktop (`1280px–1440px+`):** grade alinhada em 4 colunas (`Hierarquia`, `Natureza & DRE`, `Vínculos`, `Ações`), toolbar de filtros em duas faixas limpas, drawers `sm:max-w-[480px]`.
- **Tablet (`768px–1024px`):** filtros quebram com `flex-wrap`, coluna `Vínculos` mantém `.tabular-nums`, ações permanecem acessíveis sem overflow horizontal.
- **Mobile (`360px–480px`):** árvore se adapta para layout empilhado por item (título + badge de cor/ícone no topo, DRE + contagem de vínculos na linha intermediária, ações alinhadas à esquerda com alvos de toque confortáveis); recuo das subcategorias reduzido proporcionalmente (`pl-5`) para preservar área útil de leitura; mini-modal `+ Nova` ocupa `w-[calc(100vw-2rem)] max-w-[400px]`.

### 8.2. Acessibilidade & Motion
- **Teclado & Leitores de Tela:**
  - Toggle expandir/recolher pai com `aria-expanded={isExpanded}` e `aria-controls`.
  - Todos os botões (`Editar`, `+ Subcategoria`, `Mais ações`, `Excluir`, `+ Nova`) trazem `aria-label` contextualizado com o nome da categoria/subcategoria (ex.: `aria-label="Mais ações para Moradia"`).
  - Controles segmentados de Natureza e Status usam `role="radiogroup"` + `aria-checked`.
  - Seletor de cores e ícones com rótulos em português claro (`aria-label="Cor Azul Petróleo"`).
  - Foco visível preservado via `:focus-visible` (`--accent-link`, `2px`).
- **Motion:** transições curtas (`150ms` `--ease-precision`, exclusivamente `transform` e `opacity` via `.animate-sheet-up` / `.animate-drawer-right`), respeitando integralmente `@media (prefers-reduced-motion: reduce)`.

---

## 9. Plano de Arquivos Impactados na Etapa de Implementação *(Aguardando Contratos SA)*

1. `apps/web/src/app/router.tsx`, `apps/web/src/app/App.tsx`, `apps/web/src/shared/layout/AppShell.tsx`
2. `apps/web/src/shared/api/services.ts`, `apps/web/src/app/providers/FinanceWorkspaceProvider.tsx`, `apps/web/src/shared/errors/humanizeError.ts`
3. `apps/web/src/features/settings/categoryVisuals.tsx` *(paleta editorial 10 cores + catálogo de ícones Lucide)*
4. `apps/web/src/features/settings/CategoriesPage.tsx`, `CategoryFormDrawer.tsx`, `ReorganizeCategoryModal.tsx`, `ArchiveCategoryModal.tsx`, `MergeCategoryModal.tsx`, `DeleteCategoryModal.tsx`
5. `apps/web/src/features/settings/ContextsCategoriesPage.tsx` *(foco em Contextos Financeiros + atalho para `/settings/categories`)*
6. `apps/web/src/features/settings/InlineCategoryCreatePopover.tsx` + integração em `QuickEntryDrawer.tsx`, `CardPurchaseDrawer.tsx`, `RecurrenceRuleDrawer.tsx`, `CommitmentDrawer.tsx` *(e `OccurrenceScopeEditModal.tsx` / `ReserveRedemptionDrawer.tsx`)*
7. `apps/web/src/features/audit/AuditLogPage.tsx`
8. `apps/web/src/__tests__/categories_ui.test.tsx` *(cobertura completa de menu, busca/filtros, contagens, CRUD, reorganização 2 níveis, cascata, mesclagem, exclusão segura, criação inline sem perda de dados e permissões)*

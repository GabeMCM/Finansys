# TASK-016 — Especificação de Requisitos de Produto (Escala Visual Compacta em Desktop e Visibilidade Garantida de Botões Inferiores)

- **ID da Demanda:** TASK-016
- **Natureza:** Melhoria de Usabilidade, Ergonomia Visual em Desktop e Correção de Corte/Ocultação de Botões de Ação
- **Produto:** SaaS de Gestão Financeira Multiempresa / Multicontexto (`Razão & Gestão`)
- **Status:** Aguardando Aprovação do Product Owner (PO)
- **Data:** 2026-12-24
- **Responsável:** Product Analyst
- **Documentos de Referência:**
  - Definição da Demanda: [TASK-016.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-016.md)
  - Requisitos Anteriores: [TASK-015-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-015-requirements.md)

---

## 1. Mapeamento de Contexto e Diagnóstico das Dores Atuais

### 1.1. Relato do Product Owner
> *"em desktops, os botões que finalizam lançamentos e etc... que ficam na parte inferior, estão ficando escondidos devido o dimensionamento da tela. Acredito que seja interessante diminuir a dimensão de todos elementos da tela, como se o usuário estivesse usando o zoom do navegador configurado a 75%, e se certificar de que os botões estejam disponiveis"*

### 1.2. Usuários Beneficiados e Jornadas Impactadas
- **Todos os perfis autenticados em Desktop** (Proprietário, Gestor Financeiro, Operador, Visualizador e Personalizado) que operam a plataforma em notebooks e monitores comuns — inclusive com escala do sistema operacional em **125% ou 150%** (padrão frequente em Windows e Linux) ou janelas divididas lado a lado.
- **Jornadas críticas afetadas:**
  - Registrar e concluir um **Novo Lançamento**, **Transferência**, **Compra no Cartão**, **Pagamento/Rolagem de Fatura**, **Aporte/Resgate de Reserva**, **Regra Recorrente**, **Financiamento** ou **Categoria**;
  - Criar rapidamente **Categoria**, **Subcategoria**, **Conta/Banco** ou **Forma de Pagamento** sem sair do formulário principal;
  - Editar ou visualizar detalhes de lançamentos (`Editar lançamento`, `Detalhes do lançamento`, `Editar ocorrência da recorrência`, `Baixar/Estornar/Cancelar/Excluir`);
  - Concluir ações em páginas longas (`Fechamento de Ciclo Anual`, `Conciliação de Conta`, `Perfil e Configurações`, `Cadastro`);
  - Visualizar/imprimir relatórios executivos em PDF/papel e consultar balões de ajuda `?`.

### 1.3. Cenários Reais de Altura Útil em Desktop
Em notebooks típicos, descontando barra do navegador (~80–160 px entre abas, endereço e favoritos) e barra de tarefas do sistema operacional (~40–48 px), a área útil real de conteúdo é bem menor que a resolução nominal:

| Dispositivo / Configuração | Resolução Nominal | Escala do SO | Área Visível Útil Estimada |
| :--- | :--- | :--- | :--- |
| Notebook HD compacto | 1366×768 | 125% | ~1093×**454–494 px** |
| Notebook Full HD (padrão Windows) | 1920×1080 | 150% | ~1280×**560–600 px** |
| Notebook HD | 1280×720 | 100% | ~1280×**560–600 px** |
| Notebook HD+ | 1366×768 | 100% | ~1366×**608–648 px** |
| Notebook 13" / 14" | 1440×900 | 100% | ~1440×**720–780 px** |
| Notebook Full HD (padrão amplo) | 1920×1080 | 125% | ~1536×**700–744 px** |
| Monitor Full HD desktop | 1920×1080 | 100% | ~1920×**920–960 px** |

### 1.4. Diagnóstico Objetivo no Código Atual (Evidências Verificadas)

A inspeção do frontend em `apps/web/src/` confirmou **dois problemas distintos que se somam**: (A) **falhas estruturais** que escondem ou cortam botões de ação independentemente do tamanho da tela, e (B) **densidade vertical e dimensionamento atual** com medidas majoritariamente fixas em pixels.

#### A. Onde botões inferiores podem ficar escondidos, cortados ou bloqueados hoje

| Componente / Tela | Evidência Verificada | Risco / Efeito Prático para o Usuário |
| :--- | :--- | :--- |
| **`InlineCategoryCreatePopover.tsx`** *(Crítico)* | Diálogo **sem altura máxima** (linha 186), corpo **sem rolagem interna** (linha 223), cabeçalho e rodapé sem proteção contra encolhimento (linhas 188 e 388) e rodapé sem quebra de linha. *(Nota de precisão: já é renderizado fora da árvore do drawer, no corpo da página.)* | Ao expandir *"Mais opções (DRE e cor)"* ou em telas de ~454–600 px de altura, a janela ultrapassa a tela e **corta totalmente os botões `"Cancelar"` / `"Criar e selecionar"`** e o `"X"`. |
| **`Drawer.tsx`** *(todos os painéis laterais)* | Corpo `flex-1 overflow-y-auto` **sem trava mínima de redução (`min-h-0`)** (linha 108); **não é renderizado diretamente no topo da página** (linha 67–68); animação mantém transformação ativa após entrada (linha 81; `index.css:100–102`); rodapé sem quebra de linha (`flex-wrap`, linha 111); usa altura total rígida `sm:h-full` em `>= 640px`. | Em navegadores/aninhamentos flex ou sob redução de escala que gere contexto próprio de posicionamento, o painel pode se deslocar e empurrar o rodapé para fora da área visível. Painéis com botões longos ou múltiplas ações podem transbordar na horizontal. |
| **`Modal.tsx`** *(todas as janelas centrais)* | **Não é renderizado diretamente no topo da página** (linha 67–68); cabeçalho (linha 83) e rodapé (linha 111) sem proteção contra encolhimento; corpo (linha 108) sem comportamento flexível de rolagem interna; título sem proteção de largura mínima (linha 84); rodapé sem quebra de linha. | Em formulários longos (`Editar lançamento`, `Editar ocorrência`, `Baixar lançamento`, `Mesclar categoria`, `Equipe e Permissões`, etc.), o conteúdo pode comprimir ou empurrar o rodapé e o botão fechar para fora da área visível. |
| **`InlineAccountCreateModal.tsx`** | Possui `max-h-[90dvh]`, porém cabeçalho (linha 208) e rodapé (linha 377) sem proteção contra encolhimento, corpo (linha 234) sem rolagem flexível completa e rodapé sem quebra de linha. *(Já é renderizado no topo da página.)* | Com 7+ campos empilhados (nome, tipo, banco, moeda, saldo, data, opção de liquidez e alerta de erro), ultrapassa facilmente ~520 px em notebooks com escala 125%/150%. |
| **`InlinePaymentMethodModal.tsx`** | Usa `max-h-[90vh]` estático em vez de altura dinâmica da janela (linha 141); cabeçalho (linha 145) e rodapé (linha 238) sem proteção contra encolhimento; corpo (linha 177) sem rolagem flexível completa e rodapé sem quebra de linha. *(Já é renderizado no topo da página.)* | Pode ficar cortado quando barras do navegador ou teclado virtual reduzem a área visível real. |
| **`EntryDetailDrawer.tsx` e rodapés carregados** | `EntryDetailDrawer.tsx` (linhas 256–351) reúne até **7+ botões** em um rodapé de 460 px; outros painéis (`QuickEntryDrawer`, `PayInvoiceDrawer`, `ReserveContributionDrawer`, `ReserveRedemptionDrawer`, `RecurrenceRuleDrawer`, `CommitmentDrawer`, `CardDrawer`, `ReserveDrawer`, `RecurrencesPage` detalhe) combinam textos longos sem padronização de quebra ou prioridade. | Em painéis estreitos, os botões podem quebrar em 2–3 linhas (roubando altura em telas baixas) ou sofrer corte horizontal onde falta `flex-wrap`. |
| **`ToastProvider.tsx`** *(Notificações)* | Posicionado no canto inferior direito (`bottom-4 right-4`) na **mesma camada (`z-[60]`) das janelas inline e acima dos painéis/janelas (`z-50`)** (linha 91). | Notificações temporárias podem aparecer **diretamente por cima dos botões `"Salvar"` / `"Confirmar"` / `"Criar"`** no rodapé direito exatamente quando o usuário tenta clicar. |
| **`AppShell.tsx`** *(Estrutura geral e menus)* | Estrutura usa altura mínima de tela (`min-h-screen`, linha 315) em vez de altura limitada à janela; corpo da barra lateral (linha 724) sem trava de rolagem interna; rodapé da barra lateral (`Atalho: N` e botão recolher, linha 872) desce junto com páginas longas; menu móvel (linhas 897–922) sem proteção de cabeçalho/rolagem; menus suspensos do topo (Organização, Perfil, Alertas, Usuário — linhas 373, 455, 552, 662) **sem altura máxima nem rolagem interna**; variável `--topbar-height` referenciada na linha 319 não está definida em `tokens.css`. | Menus com muitos itens (perfis/alertas/organizações) cortam abaixo da dobra; o atalho/recolher da barra lateral some em páginas compridas. |
| **`PrintReportLayout.tsx`** *(Impressão/PDF)* | Usa `max-h-[92vh]` estático (linha 57); barra superior `"Imprimir / Salvar PDF"` / `"Fechar"` sem proteção contra encolhimento (linha 61); corpo (linha 93) sem rolagem flexível completa. | Em telas baixas, a barra de ações pode ser comprimida; além disso, **uma redução global de escala sem exceção para impressão diminuiria os relatórios em papel/PDF**. |
| **`HelpTip.tsx`** *(Ajuda `?`)* | Único componente que calcula posição manualmente lendo largura/altura da janela e retângulo do botão (`innerWidth`, `innerHeight`, `getBoundingClientRect` — linhas 40–41 e 49); popover sem altura máxima nem rolagem interna. | Altamente sensível a mecanismos de redução de escala global em desktop (risco de balão desalinhado ou fora da tela) e passível de corte em janelas muito baixas. |
| **Páginas com formulários longos** | `CycleClosurePage.tsx` (linhas 1066–1077), `ReconciliationPage.tsx` (linhas 532–543), `ProfileSettingsPage.tsx` (linhas 273, 326, 416) e `RegisterPage.tsx` posicionam botões primários ao final de blocos extensos. | Em notebooks (1280×720, 1366×768 ou 1080p @ 150%), o botão de concluir fica abaixo da dobra inicial e exige rolagem até o fim da página. |

> **Observação sobre `QuickEntryDrawer.tsx`:** Quando o usuário abre um diálogo secundário sobre um registro encontrado (`hasInlineChildOverlay`, linha 1914), o painel principal é temporariamente fechado enquanto o secundário está aberto. Essa transição também deve preservar a consistência visual e de posicionamento do rodapé ao retornar.

#### B. Retrato Quantitativo do Dimensionamento Atual (Impacto da Redução para ~75%)
A varredura em `apps/web/src/` (excluindo testes) identificou **1.885 ocorrências de medidas arbitrárias fixas em pixels**, das quais **1.815 são tamanhos de texto fixos (`text-[...px]`)**:

| Tamanho Atual no Código | Quantidade de Usos | % do Total | Tamanho Efetivo a **75%** | a **80%** | a **85%** | a **90%** |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `12px` *(ajudas, descrições, botões/inputs menores)* | 688 | 37,9% | **9,0 px** | 9,6 px | 10,2 px | 10,8 px |
| `13px` *(inputs, botões padrão, tabelas, menus)* | 480 | 26,4% | **9,75 px** | 10,4 px | 11,05 px | 11,7 px |
| `11px` *(selos, rótulos secundários, cabeçalhos de tabela)* | 474 | 26,1% | **8,25 px** | 8,8 px | 9,35 px | 9,9 px |
| `14px` *(títulos menores + base `body` e `.ledger-input`)* | 53 + base | 2,9% | **10,5 px** | 11,2 px | 11,9 px | 12,6 px |
| `20px` *(títulos de página / valores de destaque)* | 44 | 2,4% | **15,0 px** | 16,0 px | 17,0 px | 18,0 px |
| `10px` *(etiquetas compactas)* | 26 | 1,4% | **7,5 px** | 8,0 px | 8,5 px | 9,0 px |
| `9px` *(badge contador de alertas)* | 1 | 0,1% | **6,75 px** | 7,2 px | 7,65 px | 8,1 px |
| `15px–28px` *(demais títulos)* | 49 | 2,7% | 11,25–21 px | 12–22,4 px | 12,75–23,8 px | 13,5–25,2 px |
| **Campos de formulário** (`.ledger-input`: 36 px) | Global | — | **27,0 px** | 28,8 px | 30,6 px | 32,4 px |

**Conclusão analítica direta para o PO:**
1. **Reduzir a escala sozinha não resolve** os cortes de `InlineCategoryCreatePopover`, `Drawer`, `Modal`, `InlineAccountCreateModal`, `InlinePaymentMethodModal`, `ToastProvider` nem a falta de rolagem interna — é indispensável corrigir a estrutura dos painéis/janelas **junto** com o ajuste de escala.
2. **Apenas mexer no tamanho base da fonte** (`html { font-size }`) **não reduziria** as 1.815 ocorrências já gravadas em pixels fixos; o efeito proporcional desejado exige redução uniforme de todos os elementos visuais (conforme decisão técnica futura do Solution Architect).
3. Como **90,4% dos textos da aplicação já estão entre `11px` e `13px`** (1.642 de 1.815 usos), uma redução literal para **75%** leva textos operacionais frequentes para **8,25 px – 9,75 px** — ponto crítico de legibilidade e fadiga visual que justifica a decisão `PD-02`.

---

## 2. Requisitos Funcionais (RF)

> **Convenção de Rastreabilidade:** Os requisitos `RF-144` a `RF-152` dão sequência direta ao catálogo de produto (`RF-143` em `TASK-015`).

### 2.1. Frente 1 — Garantia Absoluta de Visibilidade dos Botões de Ação Inferiores (`RF-144` a `RF-148`)

#### **RF-144 — Rodapé e Cabeçalho Sempre Visíveis em Todos os Painéis Laterais (`Drawer`) e Janelas (`Modal`)**
- **RF-144.1 (Contenção dentro da área útil real):** Todo painel lateral (`Drawer`) e janela central (`Modal`) — em desktop e mobile, inclusive quando a página estiver rolada ou sob redução de escala — deve ficar sempre ancorado dentro da área visível real da janela do navegador, nunca sendo deslocado ou cortado pelo topo, base ou laterais.
- **RF-144.2 (Rolagem exclusivamente interna):** Sempre que o conteúdo de um painel ou janela ultrapassar a altura visível disponível (inclusive em telas de 454–600 px de altura útil ou ao expandir seções opcionais/alertas de erro), **apenas o corpo central do formulário deve rolar verticalmente**. O cabeçalho (título + botão fechar `X`) e o rodapé (ações primárias como *Salvar*, *Confirmar*, *Cancelar*, *Fechar*) devem permanecer **100% visíveis, fixos e clicáveis** o tempo todo, sem exigir rolar a janela inteira nem ajustar zoom manual do navegador.
- **RF-144.3 (Proteção contra estouro horizontal de botões):** Rodapés com botões de rótulo extenso ou múltiplas ações (ex.: *Detalhes do Lançamento*, *Editar Recorrência*, *Pagar/Rolar Fatura*, *Resgate de Reserva*) devem organizar os botões sem corte horizontal e com clara hierarquia visual (ação principal sempre destacada e acessível). Em `Drawer` com muitas ações (como `EntryDetailDrawer`), nenhuma ação pode desaparecer ou ser cortada na lateral.
- **RF-144.4 (Títulos longos não escondem o botão fechar):** Títulos e subtítulos extensos em cabeçalhos de painéis e janelas devem truncar ou quebrar adequadamente, mantendo o botão `"X"` (Fechar) sempre visível e clicável.

#### **RF-145 — Garantia Específica nas Janelas Rápidas Inline e Diálogos Secundários**
- **RF-145.1 (Criação rápida de categoria e subcategoria):** A janela `InlineCategoryCreatePopover` deve respeitar altura máxima compatível com a tela visível, com cabeçalho e rodapé (`"Cancelar"` / `"Criar e selecionar"`) fixos e corpo rolável — especialmente ao expandir *"Mais opções (DRE e cor)"* ou ao exibir mensagens de erro.
- **RF-145.2 (Criação rápida de conta/banco e forma de pagamento):** As janelas `InlineAccountCreateModal` e `InlinePaymentMethodModal` devem adotar a mesma garantia de altura útil dinâmica (considerando barras do navegador e teclado em dispositivos móveis), cabeçalho/rodapé sempre visíveis e rolagem apenas no miolo do formulário.
- **RF-145.3 (Retorno consistente ao painel principal):** Ao fechar uma janela inline ou um diálogo auxiliar disparado de dentro de `QuickEntryDrawer` (ou outros painéis), os dados já preenchidos permanecem preservados e o rodapé principal volta a aparecer visível e clicável sem salto de posicionamento.

#### **RF-146 — Não Obstrução por Notificações (`Toast`)**
- **RF-146.1 (Prioridade de clique para botões primários):** Notificações temporárias de sucesso, aviso, erro ou informação **não podem cobrir nem bloquear o clique** nos botões do rodapé direito de painéis laterais ou janelas modais abertas (como *Salvar e Pagar*, *Confirmar*, *Criar e selecionar*).
- **RF-146.2 (Visibilidade preservada do feedback):** As notificações devem continuar legíveis e fáceis de fechar durante o uso normal, sem prejudicar o fluxo quando não houver painel/janela aberto (ex.: em listagens e relatórios) nem quando houver diálogo aberto (conforme `PD-05`).

#### **RF-147 — Menus Suspensos, Barra Lateral e Visualização de Impressão Contidos na Tela**
- **RF-147.1 (Menus suspensos do topo e ajuda `?`):** Os menus suspensos da barra superior (Organizações, Perfis Financeiros, Alertas Financeiros, Menu do Usuário), o menu lateral mobile e os balões de ajuda contextual `?` (`HelpTip`) devem sempre se limitar à área visível da tela, com rolagem interna quando o conteúdo exceder a altura disponível, sem cortar itens abaixo da dobra nem ficar posicionados fora da tela.
- **RF-147.2 (Barra lateral desktop):** Em desktop, a barra lateral de navegação deve permitir rolar seus módulos internamente quando necessário, mantendo o rodapé de navegação (botão de recolher/expandir e dica do atalho `N`) acessível dentro da área visível da janela sem depender de rolar páginas longas até o fim.
- **RF-147.3 (Pré-visualização de impressão/PDF):** Na janela `PrintReportLayout`, a barra de ações (`"Imprimir / Salvar PDF"` e `"Fechar"`) deve permanecer sempre visível e fixa no topo, com rolagem apenas na folha de visualização abaixo dela.

#### **RF-148 — Ações Principais em Páginas com Formulários Longos (Fora de Drawers/Modais)**
- **RF-148.1 (Visibilidade imediata ou acesso sem perda — `PD-03`):** Conforme aprovação de `PD-03`, nas páginas operacionais que possuem formulários extensos com botão de conclusão ao final — especificamente **`Fechamento de Ciclo Anual`** (`Confirmar fechamento e ativar próximo ano`), **`Conciliação de Conta`** (`Confirmar conferência / Registrar conferência de saldo`) e seções extensas de **`Perfil e Configurações`** — as ações primárias devem permanecer claramente acessíveis sem se perderem fora da vista em notebooks (por exemplo, barra inferior aderente à janela visível quando aplicável em `PD-03`).
- **RF-148.2 (Telas de entrada/cadastro):** Nas telas de acesso, cadastro de organização e aceite de convite, o botão principal de envio deve permanecer facilmente alcançável sem corte em telas de notebook (1280×720, 1366×768 e 1080p @ 150%), admitindo rolagem suave apenas quando a altura real for inferior ao mínimo dos campos.

---

### 2.2. Frente 2 — Redução Global Proporcional da Escala Visual em Desktop (`RF-149` a `RF-152`)

#### **RF-149 — Escala Compacta Proporcional Exclusiva para Desktop (`PD-01`, `PD-02`)**
- **RF-149.1 (Redução uniforme de elementos em Desktop):** Em telas desktop (conforme faixa aprovada em `PD-01`, recomendação: largura **`>= 1024px`**), a interface deve ser apresentada em escala proporcionalmente reduzida (conforme nível aprovado em `PD-02`), diminuindo de forma harmônica textos, botões, campos, cartões, tabelas, espaçamentos, barra superior, barra lateral, painéis laterais e janelas modais — proporcionando ganho real de espaço útil semelhante ao uso do navegador com zoom reduzido, sem obrigar o usuário a configurar o zoom manualmente.
- **RF-149.2 (Preservação integral em celulares e tablets):** Dispositivos móveis e tablets abaixo da faixa de `PD-01` (ex.: `< 1024px`) **devem permanecer em escala `100%` (intocados)**, preservando legibilidade em telas pequenas, área mínima confortável de toque nos botões/links e navegação inferior móvel.
- **RF-149.3 (Cobertura total da janela sem faixas vazias):** A aplicação em escala reduzida deve preencher **100% da largura e 100% da altura visíveis da janela do navegador**, sem deixar bordas, faixas vazias embaixo/à direita nem barras de rolagem horizontais indesejadas na página principal.

#### **RF-150 — Preferência Discreta de Escala de Visualização (Condicional à `PD-02`)**
- **RF-150.1 (Seletor opcional aprovado em `PD-02`):** Caso o PO aprove incluir seletor na `PD-02`, disponibilizar controle discreto e em português cotidiano no menu do usuário e/ou em *Perfil, senha e preferências* (ex.: **`Tamanho da tela`**: *Compacta (75%)* · *Equilibrada (85%)* · *Padrão (100%)*), com efeito imediato e persistência local por usuário/dispositivo (sem exigir recarga nem afetar outros usuários da organização).
- **RF-150.2 (Fallback seguro):** Caso não exista preferência salva (ou se `PD-02` optar por escala fixa sem seletor), aplicar imediatamente o nível padrão aprovado em `PD-02` em desktops.

#### **RF-151 — Consistência em Sobreposições, Gráficos, Controles Nativos e Tabelas Largas (`PD-04`)**
- **RF-151.1 (Elementos flutuantes e ajuda contextual `?`):** Todos os painéis laterais, janelas centrais, janelas inline, notificações e balões de ajuda `?` (`HelpTip`) devem abrir **na mesma proporção visual e posição precisa** em relação ao elemento acionador, nunca ficando desalinhados, cortados ou gigantes/minúsculos em relação ao restante da tela.
- **RF-151.2 (Gráficos e indicadores):** Gráficos (rosca por categoria, evolução, fluxo de caixa duplo e barras de centro de custo) e tabelas com coluna lateral fixa (`DRE` e `Planejamento Anual`) devem manter alinhamento, rótulos legíveis e interação correta com mouse/clique após a redução de escala.
- **RF-151.3 (Aproveitamento horizontal em Desktop — `PD-04`):** Conforme `PD-04`, telas densas (como *Planejamento Anual*, *DRE*, *Lançamentos & Extrato* e *Fluxo de Caixa*) devem aproveitar adequadamente a largura extra liberada pela escala compacta sem deixar margens laterais desproporcionais.
- **RF-151.4 (Controles nativos do navegador):** Listas suspensas (`<select>`), seletores de data (`<input type="date">`), campos monetários, caixas de seleção e navegação por teclado (`Tab`, `Enter`, `Esc`) devem continuar operando normalmente sem perda de clique ou deslocamento visual.

#### **RF-152 — Impressão e Exportação em PDF em Escala Real (100%)**
- **RF-152.1 (Isolamento da impressão):** Ao acionar a impressão do navegador ou *"Imprimir / Salvar PDF"* nos relatórios executivos, a escala compacta de desktop **deve ser automaticamente desativada para o documento impresso/PDF**, preservando folha A4 em proporção real (`100%`), margens, quebra de linhas e legibilidade para papel e compartilhamento.

---

## 3. Quadro de Regras para Sistemas Integrados

| ID da Regra | Ator | Escopo / Organização | Recurso | Estado | Ação | Resultado Esperado | Recusa / Impedimento | Recuperação |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `RF-144` / `RF-145` | Qualquer usuário autenticado | Qualquer organização / perfil | `Drawer`, `Modal` e janelas inline | Aberto em tela de desktop ou mobile | Preencher campos, expandir seções opcionais ou gerar erro de validação | Corpo rola internamente; cabeçalho, `X` e botões do rodapé permanecem sempre visíveis e clicáveis | Botões nunca ficam ocultos fora da tela nem cortados lateralmente | Se altura for extremamente baixa (< 360 px), garantir rolagem acessível e tecla `Esc` / `Ctrl+Enter` funcionais |
| `RF-146` | Qualquer usuário autenticado | Qualquer organização / perfil | Notificações (`Toast`) | Ação executada com painel/janela aberto | Salvar, criar item inline ou receber alerta | Mensagem aparece sem sobrepor botões de ação no rodapé | Notificação não intercepta cliques em botões primários | Usuário fecha notificação manualmente ou aguarda encerramento automático |
| `RF-147` | Qualquer usuário autenticado | Qualquer organização / perfil | Menus do topo, `HelpTip`, barra lateral, `PrintReportLayout` | Aberto / acionado | Abrir menus, ajuda `?` ou visualização de impressão | Conteúdo limitado à janela visível com rolagem interna quando necessário | Item nunca é cortado fora da tela nem posicionado errado | Fechar com clique fora ou `Esc` |
| `RF-148` | Usuário com permissão na página | Organização / perfil ativo | Formulários longos em página (`Fechamento`, `Conciliação`, `Perfil`, `Cadastro`) | Edição ou revisão em tela de notebook | Revisar e acionar ação primária | Botão de concluir acessível de forma imediata/aderente (conforme `PD-03`) | Nenhuma ação primária fica escondida sem caminho óbvio | Rolagem normal da página continua permitida |
| `RF-149` / `RF-150` | Qualquer usuário (logado ou não, se em tela de entrada) | Preferência visual local (sem afetar dados nem permissões de terceiros) | Escala visual da interface | Desktop na faixa aprovada (`PD-01`) vs. Mobile/Tablet | Acessar ou redimensionar janela / alternar preferência (`PD-02`) | Desktop exibe escala compacta preenchendo 100% da janela; Mobile/Tablet permanece 100% | Mobile nunca é reduzido; zero vazamento de preferência entre usuários se vinculada a conta | Redimensionamento dinâmico restaura imediatamente 100% em `< breakpoint` ou escala desktop em `>= breakpoint` |
| `RF-151` / `RF-152` | Qualquer usuário autenticado | Relatórios e telas operacionais | `HelpTip`, `<select>`, gráficos, impressão/PDF | Desktop com escala compacta | Acionar ajuda, selecionar opções ou imprimir relatório | Interações exatas em tela; impressão/PDF sempre em A4 100% real | Impressão nunca sai reduzida para 75% | Caso o navegador não suporte o mecanismo ideal, fallback mantém 100% legível e botões visíveis |

> **Impacto em regras de negócio, permissões e dados:** Nenhum. Esta tarefa é exclusivamente visual/ergonômica e **não altera** regras financeiras, cálculos monetários em centavos, contratos de API, permissões multiempresa nem auditoria.

---

## 4. Requisitos Não Funcionais (RNF)

> **Convenção de Rastreabilidade:** Os requisitos `RNF-090` a `RNF-095` dão sequência direta ao catálogo de produto (`RNF-089` em `TASK-015`).

- **RNF-090 (Compatibilidade Cruzada em Desktop e Mobile):** A solução de escala compacta e visibilidade de rodapés deve funcionar de forma consistente nas versões atuais de **Google Chrome, Microsoft Edge, Mozilla Firefox e Apple Safari** em desktop, além de Chrome/Safari em smartphones e tablets (onde a escala deve permanecer `100%`), sem depender de extensões nem zoom manual.
- **RNF-091 (Matriz Mínima de Resoluções Verificadas):** Todos os painéis e janelas principais (`QuickEntryDrawer`, `RecurrenceRuleDrawer`, `CardPurchaseDrawer`, `PayInvoiceDrawer`, `CommitmentDrawer`, `CategoryFormDrawer`, `EntryDetailDrawer`, `EditEntryModal`, `ReserveRedemptionDrawer`, `InlineCategoryCreatePopover` expandido, `InlineAccountCreateModal`, `InlinePaymentMethodModal`, `PrintReportLayout`) devem manter cabeçalho e rodapé 100% visíveis e clicáveis nas seguintes janelas simuladas: **1280×720**, **1366×768**, **1440×900**, **1920×1080**, **1093×480** (equivalente a 1366×768 @ 125% com barras do navegador), **1280×580** (1080p @ 150% com barras) e mobile **390×844** / **360×640**.
- **RNF-092 (Legibilidade e Acessibilidade Básica):**
  - Navegação por teclado (`Tab`, `Shift+Tab`, `Esc`, `Ctrl/Cmd+Enter`) e leitores de tela devem continuar funcionando integralmente;
  - Em caso de redução de escala, evitar que textos principais e campos fiquem ilegíveis em monitores de baixa densidade ou abaixo do conforto visual (motivo pelo qual `PD-02` apresenta o trade-off exato entre `75%`, `80%`, `85%` e seletor opcional);
  - Não desabilitar nem bloquear o zoom manual do próprio navegador (`Ctrl +` / `Ctrl -`), garantindo que usuários com necessidade de ampliação possam aumentar a tela normalmente.
- **RNF-093 (Fidelidade de Impressão):** Todo documento impresso ou exportado para PDF via `@media print` / `PrintReportLayout` deve preservar escala `100%` (1:1) em página A4 com contraste adequado e sem cortes.
- **RNF-094 (Sem Regressão em Testes e Contrato Visual Existente):** Preservar integralmente os comportamentos e atalhos já existentes (`N` para Novo Lançamento, `Alt+C` para Conversor, `Ctrl/Cmd+Enter` para salvar, `Esc` fechando apenas a janela de topo sem fechar o painel pai). *Nota factual de restrição:* o teste automatizado existente [task011_payment_methods_autonomy_ui.test.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/__tests__/task011_payment_methods_autonomy_ui.test.tsx#L1409) verifica a presença literal da classe `min-h-[var(--topbar-height)]` no cabeçalho superior — manter compatibilidade ou atualizar junto mediante validação do QA.
- **RNF-095 (Linguagem 100% Humana na Interface):** Qualquer novo rótulo ou preferência visível ao usuário (por exemplo, o seletor opcional de tamanho de exibição da `PD-02`) deve utilizar português brasileiro simples e direto (ex.: *"Tamanho da tela"*, *"Compacta"*, *"Equilibrada"*, *"Padrão"*), sendo proibido expor jargões técnicos como *zoom CSS*, *viewport*, *DPI*, *breakpoint*, *dvh*, *transform*, *z-index* ou *escala 0.75x*.

---

## 5. Riscos, Premissas, Restrições e Fora de Escopo

### 5.1. Riscos Técnicos e de Experiência (para atenção do Solution Architect / Frontend Engineer)
1. **Incompatibilidade de posicionamento e medidas em navegadores:** Técnicas distintas de redução global em CSS (`zoom` vs. `transform: scale` vs. ajuste de `font-size`/tokens) têm efeitos colaterais bem conhecidos — por exemplo, `transform` na raiz quebra elementos fixos, `100vh`/`100dvh` e `getBoundingClientRect()` (usado por `HelpTip.tsx`) podem divergir sob `zoom` entre navegadores, e versões mais antigas do Firefox não suportavam `zoom`. O Solution Architect deve validar o mecanismo escolhido em Chrome, Edge, Firefox e Safari antes de codificar.
2. **Risco de fadiga visual com `75%` fixo:** Como **90,4%** das fontes atuais do sistema estão entre `11px` e `13px`, reduzir literalmente para `75%` coloca centenas de rótulos, botões e valores secundários entre **8,25 px e 9,75 px**, com campos de apenas **27 px** de altura — o que pode dificultar leitura diária em notebooks comuns ou para usuários com menor acuidade visual.
3. **Efeito inverso em monitores grandes (1080p / 1440p / 4K):** Em um monitor 1920×1080 a 100%, reduzir para 75% transforma a largura lógica em ~2560 px; se a área central continuar travada em `1360px`, o sistema ficará concentrado no meio com amplas margens vazias (`PD-04`).
4. **Conflito de camadas com `ToastProvider`:** Hoje as notificações disputam o mesmo nível (`z-[60]`) das janelas inline e ficam à frente dos painéis (`z-50`), no canto exato do botão de confirmar.
5. **Zoom manual do usuário em navegadores diferentes:** Garantir que `Ctrl+` e `Ctrl-` continuem funcionando de forma previsível sem gerar barras de rolagem ou quebrar a altura de painéis.

### 5.2. Premissas
- A plataforma continua priorizando desktop para rotina intensa e mantendo mobile 100% funcional e legível.
- Todos os atalhos, fluxos de aprovação, validações e regras contábeis/financeiras permanecem inalterados.

### 5.3. Explicitamente Fora de Escopo nesta Tarefa
- Redesenho visual completo de telas, novas cores, troca de tipografia ou refatoração dos fluxos de negócio.
- Conversão em massa das 1.815 ocorrências `text-[...px]` por um novo sistema de design completo (exceto se o Solution Architect optar por ajustes pontuais estritamente necessários à solução escolhida).
- Redução de escala em smartphones ou alteração da navegação móvel inferior.
- Regras novas de negócio, alterações de API ou mudanças no banco de dados.

---

## 6. Critérios de Aceitação (Gherkin)

### Cenário 01 — Botões de Finalizar Lançamento Sempre Visíveis em Notebooks com Tela Baixa
```gherkin
Cenário: Usuário conclui um novo lançamento em desktop de baixa altura sem depender de zoom manual
Dado que o usuário está autenticado em desktop com área útil de "1280×580" (equivalente a Full HD em 150% com barras do navegador) ou "1280×720"
Quando abre o painel "Novo Lançamento" e expande opções adicionais (como parcelamento, índice percentual ou observações) até o conteúdo exceder a altura da janela
Então o corpo do formulário deve rolar verticalmente de forma interna
E o cabeçalho com o botão fechar ("X") e o rodapé com os botões "Cancelar" e "Salvar e Pagar" (ou "Salvar Lançamento" / "Confirmar Transferência") devem permanecer 100% visíveis e clicáveis dentro da área útil da janela
E o mesmo comportamento deve ocorrer nos demais painéis e janelas principais ("Recorrências", "Compra no Cartão", "Pagar / Rolar Fatura", "Financiamento", "Resgate de Reserva", "Detalhes do Lançamento" e "Editar lançamento")
```

### Cenário 02 — Janela Rápida de Categoria com "Mais opções" Expandido Não Corta Botões
```gherkin
Cenário: Criar categoria rápida com opções avançadas abertas mantém os botões visíveis
Dado que o usuário está dentro do painel "Novo Lançamento" em uma janela de desktop com "1366×600" ou "1093×480"
Quando clica em "+ Nova" para abrir a criação rápida de categoria ou subcategoria e expande "Mais opções (DRE e cor)"
Então a janela deve respeitar a altura visível da tela e rolar internamente apenas o miolo dos campos
E os botões "Cancelar", "Criar e selecionar" e o ícone "X" de fechar devem permanecer 100% visíveis e clicáveis sem extravasar o topo ou a base da tela
E o mesmo deve valer para o cadastro rápido de Conta/Banco e de Forma de Pagamento
```

### Cenário 03 — Notificação Temporária Não Encobre o Botão Primário no Rodapé
```gherkin
Cenário: Notificação exibida enquanto um painel ou janela está aberto não impede clicar em salvar
Dado que um painel lateral (ex.: "Novo Lançamento") ou janela de criação rápida está aberta com os botões primários no rodapé direito
Quando uma notificação temporária de sucesso, aviso ou erro é disparada na tela
Então a notificação não deve cobrir nem bloquear o clique nos botões "Salvar", "Confirmar" ou "Criar e selecionar"
```

### Cenário 04 — Redução Proporcional de Escala em Desktop Preenchendo 100% da Janela
```gherkin
Cenário: Interface em desktop é exibida na escala compacta aprovada sem faixas vazias
Dado que o usuário acessa a plataforma em desktop dentro da faixa definida em PD-01 (ex.: largura >= 1024px) com o navegador em zoom padrão de 100%
Quando a página principal, tabelas, barra lateral e um painel lateral (Drawer) são carregados
Então todos os elementos visuais devem aparecer reduzidos de forma proporcional conforme o nível padrão aprovado em PD-02
E a aplicação deve ocupar 100% da largura e 100% da altura visíveis da janela, sem faixas vazias à direita ou abaixo e sem rolagem horizontal indevida na página
E o posicionamento dos balões de ajuda "?" deve permanecer alinhado ao ícone clicado e integralmente visível dentro da tela
```

### Cenário 05 — Dispositivos Móveis Permanecem em Escala 100% (Intocados)
```gherkin
Cenário: Acesso em celular preserva tamanho original para legibilidade e toque
Dado que o usuário acessa a plataforma em um smartphone com largura de "390×844" (ou "360×640")
Quando navega pelo Painel do Perfil, abre o menu e abre "Novo Lançamento"
Então a interface deve permanecer em escala real de 100% (sem compactação desktop)
E os campos, botões e barra de navegação inferior devem continuar legíveis e confortáveis para toque
```

### Cenário 06 — Impressão e Salvar PDF Permanecem em Escala Real (100% A4)
```gherkin
Cenário: Relatório executivo impresso ou salvo em PDF não sofre redução da escala compacta de desktop
Dado que o usuário está em desktop visualizando a interface na escala compacta aprovada
Quando abre a pré-visualização de impressão de um relatório (ex.: DRE ou Fluxo de Caixa) e aciona "Imprimir / Salvar PDF"
Então a barra superior de ações ("Imprimir / Salvar PDF" e "Fechar") deve permanecer fixa e visível durante a rolagem da folha
E o resultado de impressão/PDF deve ser renderizado em escala real de 100% no formato A4, sem encolhimento proporcional da tela
```

### Cenário 07 — Formulários Longos em Página e Menus Suspensos Contidos na Janela
```gherkin
Cenário: Ações primárias em páginas extensas e menus do topo permanecem acessíveis sem cortes
Dado que o usuário está em desktop de "1280×720" com vários perfis financeiros e alertas ativos
Quando abre o seletor de Organização, o seletor de Perfil Financeiro ou o painel de Alertas Financeiros
Então o menu deve respeitar a altura visível da tela com rolagem interna caso tenha muitos itens, sem cortar opções abaixo da dobra
E ao acessar páginas extensas como "Fechamento de Ciclo Anual" ou "Conciliação de Conta", o botão de confirmação final deve seguir o comportamento aprovado em PD-03, permanecendo claramente acessível para concluir a tarefa
```

### Cenário 08 — Teclado, Foco, `Esc` e Zoom Manual do Navegador Continuam Funcionando
```gherkin
Cenário: Atalhos e ampliação manual do navegador seguem operando sob a escala compacta
Dado que o usuário está em desktop com a escala compacta ativa
Quando abre um painel, abre uma janela inline dentro dele e pressiona "Esc" uma vez
Então apenas a janela inline mais recente deve fechar, preservando o painel principal e seu rodapé visível
E se o usuário utilizar o zoom manual do navegador (ex.: Ctrl +) para ampliar a leitura, a interface deve responder normalmente mantendo os botões do rodapé acessíveis por rolagem interna do corpo
```

---

## 7. Decisões Pendentes para o Product Owner (`pending_decisions`)

Antes de acionar o Solution Architect e o Frontend Engineer, precisamos da sua confirmação sobre **5 decisões de produto** (escritas em linguagem direta, com recomendação em cada uma):

### **PD-01 — Em quais telas aplicar a redução de escala? (`RF-149`)**
- *Dilema:* Diminuir a escala em celulares atrapalharia a leitura no bolso e deixaria botões pequenos demais para o dedo.
- *Opções:*
  - **(A — Recomendada):** **Apenas em Desktop (largura a partir de `1024px`)**, mantendo celulares e tablets verticais em `100%` (intocados).
  - **(B):** Desktop e tablets na horizontal (a partir de `768px`), mantendo apenas celulares em `100%`.
  - **(C):** Em todos os dispositivos, incluindo celulares *(não recomendada — prejudica uso móvel)*.

### **PD-02 — Qual nível de redução usar em Desktop e se haverá seletor discreto? (`RF-149`, `RF-150`)**
- *Impacto real medido no sistema:* Hoje **90,4% dos textos já têm entre `11px` e `13px`** e os campos de digitação têm `36px` de altura. Veja como fica na prática:
  - **`75%`** (pedido inicial): `11px` vira **8,25 px** · `12px` vira **9,0 px** · `13px` vira **9,75 px** · campo de `36px` vira **27 px** *(+33% espaço útil; maior risco de cansar a vista em monitores comuns)*.
  - **`80%`**: `11px` vira **8,8 px** · `12px` vira **9,6 px** · `13px` vira **10,4 px** · campo de `36px` vira **28,8 px** *(+25% espaço útil; meio-termo bem compacto)*.
  - **`85%`**: `11px` vira **9,35 px** · `12px` vira **10,2 px** · `13px` vira **11,05 px** · campo de `36px` vira **30,6 px** *(+18% espaço útil; ganho perceptível preservando melhor leitura)*.
- *Opções:*
  - **(A — Recomendada):** Padrão **Equilibrada (`85%`)** em Desktop **+ seletor discreto *"Tamanho da tela"*** no menu do usuário/preferências (`Compacta 75%` · `Equilibrada 85%` · `Padrão 100%`), salvo no navegador de cada pessoa. *(Assim ninguém sofre com fonte pequena demais, mas quem preferir exatamente 75% escolhe em 1 clique!)*
  - **(B):** Padrão **Compacta (`75%`)** em Desktop **+ seletor discreto** (`75%` / `85%` / `100%`) para quem preferir aumentar.
  - **(C):** Escala **fixa em `75%`** em Desktop sem seletor de preferência *(mais fiel à sua sugestão inicial e sem nova opção na tela, porém sem escape fácil fora do zoom do navegador)*.
  - **(D):** Escala **fixa em `80%` ou `85%`** em Desktop sem seletor de preferência *(equilíbrio fixo e simples)*.

### **PD-03 — Como tratar botões principais no fim de páginas longas fora de painéis/modais? (`RF-148`)**
- *Contexto:* Em todo painel lateral (`Drawer`) e janela (`Modal`), o rodapé ficará **sempre fixo e visível** com rolagem apenas no miolo. A dúvida é apenas para **páginas inteiras com formulários extensos** (`Fechamento de Ciclo Anual` e `Conciliação de Conta`).
- *Opções:*
  - **(A — Recomendada):** Rodapé sempre fixo em todos os painéis/janelas **+** nas páginas extensas (`Fechamento de Ciclo Anual` e `Conciliação de Conta`), tornar a barra final de confirmação **aderente à parte inferior da janela** para que o botão continue visível mesmo antes de rolar até o último bloco.
  - **(B):** Rodapé sempre fixo apenas nos painéis e janelas; nas páginas extensas, manter os botões ao final do formulário (contando com a escala compacta para caberem melhor).

### **PD-04 — Largura do conteúdo em monitores Desktop grandes com a escala reduzida (`RF-151.3`)**
- *Contexto:* Ao reduzir a escala para 75%–85% em um monitor Full HD (`1920×1080`), sobra bastante espaço horizontal. Hoje o conteúdo central tem um teto fixo (`1360px`) que pode deixar faixas laterais largas em branco.
- *Opções:*
  - **(A — Recomendada):** Expandir melhor o aproveitamento lateral em telas densas com muitas colunas (como *Planejamento Anual*, *DRE*, *Lançamentos & Extrato* e *Fluxo de Caixa*), mantendo largura confortável de leitura em telas de texto/formulário.
  - **(B):** Manter o teto atual (`1360px`) centralizado, preservando margens laterais maiores mesmo com a escala compacta.

### **PD-05 — Onde exibir notificações (`Toast`) quando um painel ou janela está aberto? (`RF-146`)**
- *Contexto:* Hoje as notificações aparecem no canto inferior direito — exatamente em cima dos botões *Salvar* / *Confirmar* / *Criar* quando um painel ou janela está aberto.
- *Opções:*
  - **(A — Recomendada):** Quando não houver painel/janela aberto, manter no canto inferior direito; quando houver painel/janela aberto (ou de forma geral), posicionar as notificações no **topo direito** (ou acima da barra do rodapé) para nunca obstruir botões de confirmação.
  - **(B):** Manter sempre no canto inferior direito, apenas reduzindo a sobreposição ou deixando o usuário fechar manualmente *(não recomendada — mantém risco de clique bloqueado)*.

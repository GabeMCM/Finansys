# Architecture Decision Records — TASK-016

**Task:** [TASK-016](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-016.md)  
**Requisitos:** [TASK-016-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-016-requirements.md)  
**Arquitetura:** [TASK-016-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-016-architecture.md)  
**Data:** 2026-12-24  
**Status:** Aprovado pelo PO em 2026-12-25 (`APPROVED`)

---

## ADR-045 — Escala Visual Proporcional em Desktop via CSS `zoom` em `html` Protegido por `@supports` e `@media`

### Contexto
A varredura em `apps/web/src/` identificou **1.885 medidas arbitrárias fixas em `px`**, sendo **1.815 tamanhos de fonte fixos (`text-[...px]`)**, além de `.ledger-input` (`min-height: 36px`), ícones SVG com dimensões explícitas e espaçamentos em pixels. As decisões aprovadas pelo Product Owner determinam:

- `PD-01 = A`: compactação **apenas em Desktop (`>= 1024px`)**; Mobile e Tablet permanecem em `100%`.
- `PD-02 = A`: padrão **Equilibrada (`85%`)** + seletor discreto **"Tamanho da tela"** (`Compacta 75%` / `Equilibrada 85%` / `Padrão 100%`), salvo localmente por navegador.
- `RF-149.3`: cobertura de `100%` da largura e altura da janela, sem barras brancas e sem quebra de `position: fixed` ou portais em `document.body`.
- `RF-152.1` / `RNF-093`: impressão e PDF via `@media print` sempre em escala real `100%`.
- `RNF-090`: compatibilidade cross-browser (Chrome, Edge, Firefox, Safari).

Em 2024–2026, todos os motores modernos padronizaram a propriedade CSS `zoom` (Chrome/Edge 128+, Firefox 126+, Safari 17.4+/18+), conforme a especificação de CSS Viewport / CSSOM View.

### Decisão
Aplicar **`zoom: var(--ui-scale)` exclusivamente no elemento raiz `html`** dentro do guard combinado `@supports (zoom: 0.85)` **e** `@media screen and (min-width: 1024px)`, com três presets declarados via atributo `data-ui-scale` no `<html>`:

- `compact` → `--ui-scale: 0.75`
- `balanced` → `--ui-scale: 0.85` *(padrão)*
- `default` → `--ui-scale: 1`

Complementarmente:

1. **Eliminação de armadilhas de `vw`/`vh`/`dvh` sob `zoom`:** Como `100vw`/`100vh`/`100dvh` são resolvidos em pixels pré-zoom dentro de `html { zoom: z }` nos navegadores padronizados (encolhendo um container `min-h-screen` ou `max-h-[90dvh]` para `75%`–`85%` da tela!), todos os overlays desktop e o `AppShell` passam a dimensionar por **`fixed inset-0` + `100%` / `max-h-full`** (sem depender de `vh`/`dvh`/`vw`), com `html { height: 100%; }`, `body { min-height: 100%; }` e `body, #root { height: 100%; }` apenas em `@media screen and (min-width: 1024px)`.
2. **Exclusão garantida de impressão:** A media query restringe o `zoom` a `screen`, e `@media print` reforça `html, body { zoom: 1 !important; height: auto !important; min-height: 0 !important; }`, resetando também `overflow: visible` no shell e no `<main>`.
3. **Sem efeito loop em `1024px`:** `@media (min-width: 1024px)` e os breakpoints Tailwind (`lg:`, `xl:`) avaliam a largura externa real da viewport, nunca a largura lógica pós-zoom — evitando oscilação no limiar `1024px`.
4. **Posicionamento de `HelpTip.tsx` à prova de divergência de browsers:** Em `HelpTip.tsx`, além de calcular coordenadas em viewport pixels considerando `cssZoomRatio` (`currentCSSZoom` ou fallback `getComputedStyle(document.documentElement).zoom` / `1`), executar verificação em malha fechada pós-montagem dentro de `useLayoutEffect` (comparando `popoverRef.current.getBoundingClientRect()` com a coordenada viewport alvo e aplicando delta corretivo se `|erro| > 1px`), garantindo alinhamento exato tanto em navegadores padronizados (Chrome 128+, Firefox 126+, Safari 18+) quanto em Chromium legado (< 128) e compatibilidade total com os mocks de `jsdom` existentes.
5. **Degradação graciosa:** Em navegadores muito antigos sem suporte a `zoom` (ex.: Firefox `< 126`), `@supports (zoom: 0.85)` avalia para `false`, mantendo `--ui-scale: 1` e `--popover-max-h: calc(100dvh - 5rem)`. Nenhuma funcionalidade ou botão é ocultado porque as correções estruturais de `Drawer`/`Modal`/`Inline*`/`Toast`/`AppShell` operam independentemente do `zoom`.

### Alternativas Consideradas e Motivo do Descarte
1. **`transform: scale(0.85)` em `#root` ou `body`:**
   - **Descartada:** Qualquer `transform != none` transforma o ancestral no containing block de todos os descendentes `position: fixed`, quebrando `header sticky`, `Drawer`, `Modal`, `ToastProvider`, `HelpTip` e `PrintReportLayout`. Além disso, produz texto borrado (rasterização subpixel) em telas não-Retina (1366×768 e 1080p @ 100%) e não escala portais em `document.body` se aplicado em `#root`.
2. **Converter as `1.885` medidas fixas em `px` para `rem` e escalar `html { font-size }`:**
   - **Descartada (e fora de escopo em §5.3):** Exigiria editar 90+ arquivos `.tsx`, alterar estilos inline, SVGs e utilitários Tailwind em massa com alto risco de regressão visual e sem garantia de uniformidade proporcional para bordas, paddings e ícones em `px`.
3. **Aplicar `zoom` em `body` ou `#root` em vez de `html`:**
   - **Descartada:** Aplicar em `#root` deixaria fora de escala todos os portais em `document.body` (`Drawer`, `Modal`, `Inline*`, `ToastProvider`, `HelpTip`, `PrintReportLayout`). Aplicar em `body` cria inconsistência de canvas de fundo (`html` não escalado) e divergência de `height: 100%` entre Blink/WebKit/Gecko.
4. **Híbrido `zoom` + redução de `font-size`:**
   - **Descartada:** Risco de dupla redução nos navegadores modernos (`0.85 × 0.85 ≈ 0.72`) e manutenção duplicada desnecessária.

### Consequências e Mitigações
- **Positivas:** Escala perfeitamente proporcional em 100% da interface (incluindo os `1.815` `text-[...px]`, `.ledger-input`, ícones, gráficos SVG e portais), texto nítido (layout real, não rasterização), zero dependência externa nova e preservação intacta do zoom manual do navegador (`Ctrl+`/`Ctrl-`).
- **Riscos / Mitigações:**
  - *Largura ociosa em monitores 1080p+:* Mitigada por `PD-04 = A` (`contentWidth="wide"` até `1840px` em telas densas).
  - *Legibilidade para usuários que achem `85%` pequeno:* Mitigada pelo seletor **"Tamanho da tela"** com opção **"Padrão (100%)"** persistida no navegador.
  - *Testes unitários em `jsdom` (que não executa CSS `@supports`/`zoom`):* Mitigada pela garantia de fallback `scaleRatio = 1` em `HelpTip.tsx` e cobertura visual/E2E nas resoluções da matriz `RNF-091`.
  - *Firefox `< 126`:* Não recebe compactação automática, mas mantém `100%` legível e todos os botões visíveis graças à correção estrutural.

---

## ADR-046 — Inicialização Sem Flash (FOUC) Compatível com Content-Security-Policy (`script-src 'self'`)

### Contexto
A aplicação precisa aplicar o preset salvo em `localStorage["ledger_ui_scale"]` antes do primeiro paint para evitar flash visual (pulo de `85%` para `75%` ou `100%` ao recarregar a página).

A inspeção de [deploy/nginx/nginx.conf](file:///home/capgestec/projetos/Controle_Financeiro/deploy/nginx/nginx.conf#L49) revelou a política de segurança ativa em produção:

```nginx
Content-Security-Policy "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' https://finansysv2.gamass.com.br; frame-ancestors 'none';"
```

Um `<script>` inline em `apps/web/index.html` seria **bloqueado** pelo navegador em produção, gerando violação CSP no console e flash de escala.

### Decisão
1. Criar o script estático mínimo e síncrono **`apps/web/public/ui-scale-init.js`** (copiado pelo Vite para `dist/ui-scale-init.js` na mesma origem `'self'`), carregado no `<head>` de `apps/web/index.html` via `<script src="/ui-scale-init.js"></script>` (sem `async`/`defer`).
2. O script lê `localStorage.getItem("ledger_ui_scale")` dentro de `try/catch`, valida apenas `"compact" | "balanced" | "default"` (whitelist estrita, fallback `"balanced"`) e define `document.documentElement.setAttribute("data-ui-scale", preset)`.
3. Em paralelo, `:root` dentro de `@supports (zoom: 0.85) { @media screen and (min-width: 1024px) }` já assume `--ui-scale: 0.85` como default em CSS puro, protegendo até mesmo ambientes onde o script ou `localStorage` estejam indisponíveis.
4. `UiScaleProvider` (`apps/web/src/app/providers/UiScaleProvider.tsx`) assume a sincronização reativa em React (estado + `useLayoutEffect` + persistência + listener de evento `storage` entre abas + disparo de `ui-scale-change` para `HelpTip`).

### Alternativas Consideradas e Motivo do Descarte
1. **`<script>` inline em `index.html`:** Descartada por violar `script-src 'self'` em `deploy/nginx/nginx.conf`.
2. **Relaxar CSP com `'unsafe-inline'` ou hash SHA-256 manual:** Descartada por enfraquecer a postura de segurança (`'unsafe-inline'`) ou criar acoplamento frágil de manutenção (hashes em `nginx.conf` a cada edição).
3. **Ler apenas dentro de `useEffect` no React:** Descartada porque permitiria FOUC perceptível ao recarregar para usuários que escolheram `compact` (`75%`) ou `default` (`100%`).

### Consequências e Mitigações
- **Positivas:** Zero FOUC, zero violação de CSP, zero alteração necessária em `deploy/nginx/nginx.conf` e zero dado sensível no script.
- **Negativas / Trade-offs:** Um arquivo estático adicional de ~10 linhas (< 300 bytes) servido pela mesma origem (cacheável pelo navegador/proxy). Caso o proxy/deploy suba em subcaminho diferente de `/` no futuro, o Vite `%BASE_URL%ui-scale-init.js` ou caminho relativo deve ser mantido em mente.

---

## ADR-047 — Portais Unificados, Hierarquia de Camadas (`z-index`), `ToastProvider` Dinâmico e `AppShell` com Contenção em Desktop

### Contexto
A auditoria de `apps/web/src/` evidenciou que reduzir a escala sozinha **não resolve** os botões cortados ou encobertos:

- `Drawer.tsx` e `Modal.tsx` não usavam `createPortal(..., document.body)`, não garantiam `min-h-0 flex-1 overflow-y-auto` no corpo nem `shrink-0` + `flex-wrap` em todos os cabeçalhos/rodapés, e `.animate-drawer-right`/`.animate-sheet-up` usavam `animation-fill-mode: both` com `transform` residual.
- `InlineCategoryCreatePopover.tsx` não tinha `max-h` nem rolagem interna; `InlinePaymentMethodModal.tsx` usava `max-h-[90vh]` estático; `InlineAccountCreateModal.tsx` usava `max-h-[90dvh]` sem `shrink-0`/`min-h-0 flex-1`.
- `ToastProvider.tsx` usava `fixed bottom-4 right-4 z-[60]`, disputando camada com janelas inline (`z-[60]`) e cobrindo botões de ação no rodapé direito de `Drawer`/`Modal` (`z-50`).
- `AppShell.tsx` usava `min-h-screen`, deixava popovers do topo sem `max-h`/`overflow-y-auto`, deixava o rodapé da barra lateral descer junto com páginas longas e referenciava `--topbar-height` sem definição em `tokens.css`.
- `PrintReportLayout.tsx` usava `max-h-[92vh]` sem `shrink-0` na barra de ações.

### Decisão
1. **Padronizar todos os overlays primários (`Drawer`, `Modal`, `PrintReportLayout`) em `createPortal(..., document.body)`** e liberar `transform` após animação trocando `both` por `backwards` em `.animate-drawer-right` e `.animate-sheet-up`.
2. **Estabelecer contrato flexível imune a altura baixa** em todos os overlays (`Drawer`, `Modal`, `InlineCategoryCreatePopover`, `InlineAccountCreateModal`, `InlinePaymentMethodModal`, `PrintReportLayout`):
   - Container externo `fixed inset-0 p-3 sm:p-4` (ou `items-end sm:items-stretch` para `Drawer`);
   - Card interno `flex flex-col max-h-full overflow-hidden` (`max-h-[92dvh] sm:max-h-full sm:h-full` no `Drawer`);
   - Header `shrink-0` com bloco de título `min-w-0 flex-1` e botão `X` `shrink-0`;
   - Body `min-h-0 flex-1 overflow-y-auto overscroll-contain`;
   - Footer `shrink-0 flex flex-wrap items-center justify-end gap-2` (com teto de segurança `max-h-[38%] overflow-y-auto` em `Drawer`/`Modal` para rodapés densos como `EntryDetailDrawer`).
3. **Formalizar escala única de `z-index` em `tokens.css`:**
   - `--z-sticky-bar: 20` (barras aderentes de `CycleClosurePage`/`ReconciliationPage`)
   - `--z-nav: 30` (topbar e mobile bottom nav)
   - `--z-popover: 40` (menus suspensos do topo)
   - `--z-overlay: 50` (`Drawer`, `Modal`, mobile drawer nav, `PrintReportLayout`)
   - `--z-inline-overlay: 60` (`InlineCategoryCreatePopover`, `InlineAccountCreateModal`, `InlinePaymentMethodModal`)
   - `--z-helptip: 70` (`HelpTip`)
   - `--z-toast: 80` (`ToastProvider`)
4. **Posicionamento seguro e dinâmico de `ToastProvider` (`PD-05 = A`):**
   - Expor hook opcional e seguro (`useOptionalToastOverlay(active: boolean)`) que mantém um contador `overlayCount` no `ToastProvider` (no-op quando usado sem `ToastProvider` em testes unitários isolados).
   - Quando **`overlayCount === 0`**: `bottom-4 right-4` no desktop (`lg:bottom-4 lg:right-4`) e `bottom-[4.5rem] right-3` no mobile (acima da bottom nav `h-14`).
   - Quando **`overlayCount > 0`**: `top-[calc(var(--topbar-height)+0.75rem)] right-4` no desktop (abaixo do botão `"X"` do cabeçalho de `Drawer`/`Modal` e completamente longe dos botões do rodapé!) e `top-4 right-3` no mobile.
   - `z-[var(--z-toast)]` (`80`) + `data-no-print="true"` + `w-[min(380px,calc(100%-2rem))]`.
5. **Contenção de altura em Desktop no `AppShell`:**
   - Definir `--topbar-height: 56px` em `tokens.css` e preservar literalmente `min-h-[var(--topbar-height)]`, `flex-wrap`, `sm:flex-nowrap` e `max-w-[calc(100vw-1.5rem)]` em `ctxMenu` (compatibilidade com [task011_payment_methods_autonomy_ui.test.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/__tests__/task011_payment_methods_autonomy_ui.test.tsx#L1409-L1431)).
   - Em desktop (`lg:`), `AppShell` usa `lg:h-full lg:overflow-hidden`, `aside` rola internamente (`flex-1 min-h-0 overflow-y-auto`) mantendo o rodapé (`Atalho: N` + recolher) sempre visível, e `<main>` rola internamente (`flex-1 min-w-0 min-h-0 lg:overflow-y-auto`). Em `@media print`, ambos resetam para `height: auto !important; overflow: visible !important;`.
   - Em mobile (`< lg`), `AppShell` mantém fluxo natural do documento com `sticky top-0` e bottom nav fixa.

### Alternativas Consideradas e Motivo do Descarte
1. **Manter `ToastProvider` fixo em `bottom-4 right-4` apenas com `z-40` (atrás de `Drawer`/`Modal`):** Descartada porque ocultaria toasts de confirmação/erro disparados de dentro de `Drawer`, `Modal` e janelas inline (`InlineCategoryCreatePopover`, `InlineAccountCreateModal`, `InlinePaymentMethodModal`).
2. **Mover `ToastProvider` sempre para `top-4 right-4`:** Descartada porque em `top-4 right-4` o card poderia cobrir o avatar do usuário ou o botão `"X"` de fechar no canto superior direito de um `Drawer`. O deslocamento `top-[calc(var(--topbar-height)+0.75rem)] right-4` quando há overlay aberto evita ambos (topo `"X"` e rodapé `"Salvar"`).
3. **Remover `max-w-[1360px]` globalmente para todas as telas (`PD-04`):** Descartada porque prejudicaria a leitura confortável em formulários e páginas de texto; adotado `contentWidth?: "standard" | "wide"` em `AppShell` (`1360px` vs `1840px`).

### Consequências e Mitigações
- **Positivas:** Imunidade estrutural a corte de botões em qualquer resolução (`360×640` a `1920×1080` e notebooks `1093×480`/`1280×580`), zero obstrução por toast, barra lateral desktop sempre acessível e impressão limpa tanto via `PrintReportLayout` quanto via `Ctrl+P` direto.
- **Negativas / Trade-offs:** Em desktop, o scroll principal passa de `window` para `<main data-app-main="true">` (confirmado por varredura que nenhum arquivo do frontend usa `window.scroll`/`document.documentElement.scroll`; `HelpTip` já escuta `scroll` em fase de captura e `sticky bottom-0` funciona perfeitamente dentro de `<main>`).

## Registro de aprovação da retomada

2026-12-25 — O PO confirmou nesta conversa: “Confirmo, pode continuar”, em resposta à aprovação das arquiteturas TASK-016/017, direção visual TASK-016 e correções descritas nos pareceres de revisão. Escopo aprovado: corrigir Escape, justificativa de restauração e invariante no banco, seguido de QA e revisão independente. Publicação exige decisão separada.

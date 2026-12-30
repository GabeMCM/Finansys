# Especificação de Arquitetura Técnica — TASK-016

**Task:** [TASK-016](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-016.md)  
**Requisitos Aprovados:** [TASK-016-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-016-requirements.md)  
**ADRs Associadas:** [TASK-016-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-016-adr.md) (`ADR-045`, `ADR-046`, `ADR-047`)  
**Status:** Aprovado pelo PO em 2026-12-25 (`APPROVED`)  
**Data:** 2026-12-24  
**Escopo:** Exclusivamente frontend (`apps/web/`). Zero alteração de backend, API, banco de dados, regras de negócio ou permissões.

---

## 1. Visão Geral e Mapeamento das Decisões Aprovadas

Esta arquitetura soluciona de forma combinada os dois problemas diagnosticados na `TASK-016`: (1) **falhas estruturais** que cortam, deslocam ou encobrem botões inferiores em `Drawer`, `Modal`, janelas inline, `ToastProvider`, menus suspensos, `PrintReportLayout` e páginas extensas; e (2) **densidade visual em desktop** sobre `1.885` medidas fixas em `px` (`1.815` `text-[...px]`), implementando todas as decisões aprovadas (`PD-01..PD-05 = A`):

| Decisão / Requisitos | Efeito Técnico | Mecanismo Adotado |
| :--- | :--- | :--- |
| **`PD-01 = A`** (`RF-149.1`, `RF-149.2`) | Escala compacta somente em Desktop (`>= 1024px`); Mobile/Tablet `100%` | `@supports (zoom: 0.85) { @media screen and (min-width: 1024px) { html { zoom: var(--ui-scale); } } }` (`ADR-045`) |
| **`PD-02 = A`** (`RF-149`, `RF-150`, `RNF-095`) | Padrão `85%` + seletor discreto **"Tamanho da tela"** (`75%` / `85%` / `100%`), persistido localmente sem FOUC | `UiScaleProvider` (`ledger_ui_scale`) + `public/ui-scale-init.js` compatível com CSP `script-src 'self'` (`ADR-046`) + seletor no menu do usuário e em `ProfileSettingsPage` |
| **`PD-03 = A`** (`RF-144`, `RF-145`, `RF-147`, `RF-148`) | Rodapé fixo em todos os `Drawer`/`Modal`/inline + barra aderente em `CycleClosurePage` e `ReconciliationPage` | Portais `document.body`, `max-h-full` (sem `vh`/`dvh` rígido em desktop), `shrink-0`, `min-h-0 flex-1 overflow-y-auto`, `flex-wrap` e `sticky bottom-14 lg:bottom-0` (`ADR-047`) |
| **`PD-04 = A`** (`RF-151.3`) | Melhor aproveitamento lateral em telas densas no Desktop | Prop opcional `contentWidth?: "standard" | "wide"` em `AppShell` (`1360px` vs `1840px`) aplicado às rotas tabulares densas |
| **`PD-05 = A`** (`RF-146`) | Notificações `Toast` nunca cobrem botões do rodapé | `ToastProvider` com `overlayCount` via `useOptionalToastOverlay`: sem overlay → `bottom-4 right-4` (mobile `bottom-[4.5rem] right-3`); com overlay → `top-[calc(var(--topbar-height)+0.75rem)] right-4` (mobile `top-4 right-3`), `z-[var(--z-toast)]` = `80` (`ADR-047`) |
| **`RF-151.1` / `RNF-090`** | `HelpTip` alinhado em todos os browsers sob `zoom` | Cálculo em viewport px com `measureCssZoomRatio()` + verificação em malha fechada pós-montagem + `bottom` quando `placeAbove` (`ADR-045`) |
| **`RF-152.1` / `RNF-093`** | Impressão/PDF sempre em `100%` A4 | `@media print` com `zoom: 1 !important`, reset de `height`/`overflow` em `html, body, #root, AppShell, main` e `position: static !important` em barras aderentes |

```mermaid
flowchart TB
  subgraph Boot["Inicializacao Sem FOUC (CSP-Safe)"]
    LS[("localStorage: ledger_ui_scale")] --> INIT["public/ui-scale-init.js (script-src 'self')"]
    INIT -->|"data-ui-scale=compact|balanced|default"| HTML["html (zoom: var(--ui-scale) em screen >= 1024px)"]
    PROV["UiScaleProvider"] <--> LS
    PROV --> HTML
    PROV -->|"evento ui-scale-change"| HT
  end

  subgraph Layers["Hierarquia de Camadas (tokens.css)"]
    MAIN["AppShell (lg:h-full) + main (lg:overflow-y-auto) + Sticky Action Bars (z-20)"]
    NAV["Topbar (--topbar-height: 56px) + Mobile Bottom Nav (z-30)"]
    POP["Menus do Topo (max-h: var(--popover-max-h), overflow-y-auto) (z-40)"]
    OV1["Portais Primarios: Drawer / Modal / PrintReportLayout (z-50)"]
    OV2["Portais Inline: Category / Account / PaymentMethod (z-60)"]
    HT["HelpTip Portal + closed-loop zoom positioning (z-70)"]
    TST["ToastProvider (z-80, data-no-print)"]
  end

  OV1 -->|"useOptionalToastOverlay(open)"| TST
  OV2 -->|"useOptionalToastOverlay(open)"| TST
  HTML --> MAIN
  HTML --> OV1
  HTML --> OV2
  HTML --> HT
  HTML --> TST
```

---

## 2. Análise de Compatibilidade Cross-Browser (`html { zoom }`)

| Navegador / Versão | Suporte a `zoom` em `html` | Comportamento `@supports (zoom: 0.85)` | Cobertura `fixed inset-0` + `max-h-full` | `getBoundingClientRect()` em `HelpTip` |
| :--- | :--- | :--- | :--- | :--- |
| **Chrome / Edge 128+** | Padronizado CSSWG | `true` (aplica `0.75`/`0.85`/`1`) | 100% da viewport real sem barras brancas | Viewport px; `currentCSSZoom` + correção closed-loop |
| **Firefox 126+** | Padronizado CSSWG | `true` (aplica `0.75`/`0.85`/`1`) | 100% da viewport real sem barras brancas | Viewport px; `currentCSSZoom` + correção closed-loop |
| **Safari 17.4+ / 18+ (macOS)** | Suportado / alinhado | `true` (aplica `0.75`/`0.85`/`1`) | 100% da viewport real sem barras brancas | Viewport px; `currentCSSZoom` / fallback + correção closed-loop |
| **Chrome / Edge < 128 (legado)** | Suportado (legado) | `true` | 100% da viewport real | Ajustado automaticamente pela correção closed-loop em `useLayoutEffect` |
| **Firefox < 126 (legado)** | Não suportado | `false` (`--ui-scale: 1`) | 100% normal; todos os botões visíveis | `ratio = 1` (sem deslocamento) |
| **Mobile / Tablet (`< 1024px`)** | Não aplicado (`@media`) | Inativo (`100%` intocado) | Fluxo nativo preservado + `max-h-[92dvh]` no sheet mobile | `ratio = 1` (comportamento atual) |
| **Impressão / PDF (`@media print`)** | Forçado `zoom: 1 !important` | Inativo (`screen` only) | Folha A4 real `100%`, `overflow: visible` | `data-no-print` / fechado no print |
| **Vitest / `jsdom`** | Não avaliado | Inativo | Renderização e classes validadas | `ratio = 1` (compatível com testes atuais) |

### Regra de Ouro para Unidades de Viewport sob `zoom`
Dentro de `html { zoom: z }` (`z < 1`), **nunca** usar `100vw`, `100vh`, `90dvh`, `92vh` ou `min-h-screen` para limitar ou preencher containers desktop: nos navegadores padronizados, unidades `v*` são resolvidas em pixels pré-zoom e depois multiplicadas por `z` (ex.: `90dvh` a `0.75` vira apenas `67,5%` da altura real; `min-h-screen` a `0.85` deixa `15%` de faixa vazia na base).

- **Preenchimento raiz:** `html { height: 100%; }`, `body { min-height: 100%; }`, e em `@media screen and (min-width: 1024px)` também `body, #root { height: 100%; }`. Containers raiz usam `min-h-full` (e `lg:h-full lg:overflow-hidden` no `AppShell`).
- **Overlays (`Modal`, `Inline*`, `PrintReportLayout`, `Drawer` desktop):** Backdrop `fixed inset-0` + padding (`p-3 sm:p-4`) + card com `max-h-full` (`sm:max-h-full sm:h-full` no `Drawer`) e largura `w-full max-w-[...]`.
- **Toast:** `w-[min(380px,calc(100%-2rem))]` (substitui `w-[calc(100vw-2rem)]`).
- **Exceção preservada por contrato de teste:** Em [AppShell.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/layout/AppShell.tsx#L455), o menu `ctxPopoverOpen` mantém `max-w-[calc(100vw-1.5rem)]` devido à asserção literal em [task011_payment_methods_autonomy_ui.test.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/__tests__/task011_payment_methods_autonomy_ui.test.tsx#L1431). Em desktop (`>= 1024px`), `100vw - 1.5rem` (`>= 1000px`) é muito maior que a largura do menu (`sm:w-76` = `304px`), portanto não há corte visual; em mobile (`< 1024px`), `zoom = 1`.
- **Popovers do topo (`max-h`):** Como são `position: absolute` (não `fixed inset-0`), utilizam `--popover-max-h`, definido com segurança via `@supports`:
  - Base (`< 1024px` ou sem suporte a `zoom`): `--popover-max-h: calc(100dvh - 5rem);`
  - Desktop com suporte a `zoom` (`>= 1024px`): `--popover-max-h: min(28rem, calc(100dvh / var(--ui-scale) - 5rem));`

---

## 3. Especificação de Arquivos e Módulos

### 3.1. Novos Arquivos

#### 1) `apps/web/public/ui-scale-init.js`
Script síncrono carregado antes do bundle React, 100% compatível com `script-src 'self'` ([deploy/nginx/nginx.conf](file:///home/capgestec/projetos/Controle_Financeiro/deploy/nginx/nginx.conf#L49)):

```js
(function () {
  try {
    var saved = window.localStorage.getItem("ledger_ui_scale");
    var preset =
      saved === "compact" || saved === "balanced" || saved === "default"
        ? saved
        : "balanced";
    document.documentElement.setAttribute("data-ui-scale", preset);
  } catch (_err) {
    document.documentElement.setAttribute("data-ui-scale", "balanced");
  }
})();
```

#### 2) `apps/web/src/app/providers/UiScaleProvider.tsx`
Segue rigorosamente o padrão de [ThemeProvider.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/app/providers/ThemeProvider.tsx):

```ts
export type UiScalePreset = "compact" | "balanced" | "default";

export interface UiScaleOption {
  value: UiScalePreset;
  label: string;         // "Compacta (75%)" | "Equilibrada (85%)" | "Padrão (100%)"
  shortLabel: string;    // "Compacta" | "Equilibrada" | "Padrão"
  percentLabel: string;  // "75%" | "85%" | "100%"
  factor: number;        // 0.75 | 0.85 | 1
  description: string;   // Texto 100% humano (RNF-095)
}

export const UI_SCALE_STORAGE_KEY = "ledger_ui_scale";
export const UI_SCALE_CHANGE_EVENT = "ledger:ui-scale-change";
export const DEFAULT_UI_SCALE_PRESET: UiScalePreset = "balanced";

export const UI_SCALE_OPTIONS: readonly UiScaleOption[] = [
  {
    value: "compact",
    label: "Compacta (75%)",
    shortLabel: "Compacta",
    percentLabel: "75%",
    factor: 0.75,
    description: "Exibe mais informações na tela (indicado para notebooks menores).",
  },
  {
    value: "balanced",
    label: "Equilibrada (85%)",
    shortLabel: "Equilibrada",
    percentLabel: "85%",
    factor: 0.85,
    description: "Recomendada: mais espaço útil mantendo boa leitura.",
  },
  {
    value: "default",
    label: "Padrão (100%)",
    shortLabel: "Padrão",
    percentLabel: "100%",
    factor: 1,
    description: "Tamanho original, sem redução de escala.",
  },
];

export interface UiScaleContextValue {
  preset: UiScalePreset;
  factor: number;
  setPreset: (next: UiScalePreset) => void;
}
```

**Comportamento obrigatório:**
- Leitura inicial em `useState` com validação estrita (`compact | balanced | default`), fallback `"balanced"`.
- `useLayoutEffect`: aplica `document.documentElement.setAttribute("data-ui-scale", preset)`, persiste em `localStorage["ledger_ui_scale"]` (com `try/catch`) e dispara `window.dispatchEvent(new CustomEvent(UI_SCALE_CHANGE_EVENT, { detail: { preset, factor } }))` para que `HelpTip` aberto recalcule posição imediatamente.
- Escuta evento `window.addEventListener("storage", ...)` para manter abas sincronizadas quando o usuário altera `"Tamanho da tela"` em outra aba.
- Expor `useUiScale()` e `useOptionalUiScale()` (no-op seguro para testes isolados de componentes filhos).
- **Segurança / Privacidade:** Armazena apenas enum visual local por navegador; zero PII, zero dado de organização/tenant.

---

### 3.2. Arquivos Existentes a Modificar

#### 1) `apps/web/index.html`
- Adicionar no `<head>`, **antes** de `<script type="module" src="/src/main.tsx"></script>`:
  ```html
  <script src="/ui-scale-init.js"></script>
  ```
- **Nota:** Não utilizar script inline devido à CSP `script-src 'self'`.

#### 2) `apps/web/src/styles/tokens.css`
Adicionar em `:root`:
```css
/* Layout Dimensions & Scale Defaults (TASK-016) */
--topbar-height: 56px;
--ui-scale: 1;
--popover-max-h: calc(100dvh - 5rem);

/* Z-Index Layer Scale (TASK-016) */
--z-sticky-bar: 20;
--z-nav: 30;
--z-popover: 40;
--z-overlay: 50;
--z-inline-overlay: 60;
--z-helptip: 70;
--z-toast: 80;
```

#### 3) `apps/web/src/styles/index.css`
1. **Canvas raiz:**
   ```css
   html {
     height: 100%;
   }

   body {
     min-height: 100%;
   }
   ```
2. **Escala desktop exclusiva + altura de viewport (`PD-01 = A`, `PD-02 = A`):**
   ```css
   @supports (zoom: 0.85) {
     @media screen and (min-width: 1024px) {
       :root {
         --ui-scale: 0.85;
         --popover-max-h: min(28rem, calc(100dvh / var(--ui-scale) - 5rem));
       }

       :root[data-ui-scale="compact"] {
         --ui-scale: 0.75;
       }

       :root[data-ui-scale="balanced"] {
         --ui-scale: 0.85;
       }

       :root[data-ui-scale="default"] {
         --ui-scale: 1;
       }

       html {
         zoom: var(--ui-scale);
       }
     }
   }

   @media screen and (min-width: 1024px) {
     body,
     #root {
       height: 100%;
     }
   }
   ```
   *(Verificar atenção ao `@layer base` no Tailwind v4: colocar regras de `html`/`body` de forma compatível com cascata sem perder especificidade.)*
3. **Remoção de `transform` residual pós-animação:**
   - Em `.animate-drawer-right` e `.animate-sheet-up`: trocar `both` por `backwards`:
     ```css
     .animate-drawer-right {
       animation: drawer-slide-in-right var(--duration-base) var(--ease-precision) backwards;
     }

     .animate-sheet-up {
       animation: sheet-slide-in-up var(--duration-base) var(--ease-precision) backwards;
     }
     ```
   - Adicionar `.animate-fade-in` leve (apenas `opacity: 0 -> 1`, sem `transform`) opcional para `HelpTip`, eliminando qualquer salto vertical durante abertura.
4. **Isolamento total em `@media print` (`RF-152.1`, `RNF-093`):**
   ```css
   @media print {
     html,
     body,
     #root {
       zoom: 1 !important;
       height: auto !important;
       min-height: 0 !important;
       overflow: visible !important;
     }

     [data-app-shell="true"] {
       display: block !important;
       height: auto !important;
       overflow: visible !important;
     }

     [data-app-main="true"] {
       overflow: visible !important;
       padding-bottom: 0 !important;
     }

     [data-sticky-action-bar="true"] {
       position: static !important;
       box-shadow: none !important;
     }
   }
   ```

#### 4) `apps/web/src/app/providers/ToastProvider.tsx` (`PD-05 = A`, `RF-146`)
- **Novo contrato interno aditivo:**
  ```ts
  interface ToastContextValue {
    pushToast: (toast: Omit<ToastItem, "id">) => void;
    dismissToast: (id: string) => void;
  }

  // Contexto separado para não re-renderizar consumidores de pushToast quando overlay abre/fecha
  interface ToastOverlayContextValue {
    registerOverlay: () => () => void;
  }

  export function useOptionalToastOverlay(active: boolean): void;
  ```
- **Implementação de `overlayCount`:**
  - `useState(0)` no `ToastProvider`, incrementado/decrementado via `registerOverlay()` (retorna cleanup idempotente).
  - `useOptionalToastOverlay(active)`: se `active` for `true` e o contexto existir, registra no `useEffect` e faz cleanup ao desmontar ou quando `active` voltar a `false`. Se o contexto for `null` (testes unitários isolados), é no-op.
- **Posicionamento do container (`data-no-print="true"`):**
  - Base comum: `fixed right-3 sm:right-4 z-[var(--z-toast)] flex flex-col gap-2 w-[min(380px,calc(100%-2rem))] pointer-events-none`
  - Quando `overlayCount > 0` (**painel/modal/inline/print aberto**):
    `top-4 sm:top-[calc(var(--topbar-height)+0.75rem)]` *(abaixo do botão `"X"` do cabeçalho de `Drawer`/`Modal` e totalmente afastado dos botões primários do rodapé!)*
  - Quando `overlayCount === 0` (**navegação normal**):
    `bottom-[4.5rem] lg:bottom-4` *(no mobile acima da barra fixa inferior `h-14`; no desktop canto inferior direito tradicional!)*
  - Em `toasts` individuais, manter `pointer-events-auto` e botão de fechar.
  - **Nota de compatibilidade:** `aria-live="polite"`, `aria-relevant="additions"`, assinatura de `pushToast`, `dismissToast` e `useToast()` permanecem 100% idênticos.

#### 5) `apps/web/src/shared/ui/Drawer.tsx` (`RF-144`)
- Renderizar via **`createPortal(content, document.body)`** (com guarda `if (typeof document === "undefined") return null;`).
- Chamar `useOptionalToastOverlay(open)`.
- Preservar integralmente `DrawerProps`, gerenciamento de foco inicial/restauração e fechamento via `Escape` (`!e.defaultPrevented`).
- Estrutura de classes:
  - Overlay: `fixed inset-0 z-[var(--z-overlay)] flex justify-end items-end sm:items-stretch`
  - Painel: `relative z-10 w-full ${widthClass} bg-[var(--bg-surface)] border-t sm:border-t-0 sm:border-l border-[var(--border-hairline)] shadow-[var(--shadow-drawer)] flex flex-col max-h-[92dvh] sm:max-h-full sm:h-full rounded-t-[12px] sm:rounded-none overflow-hidden animate-sheet-up sm:animate-drawer-right`
  - Header: `px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[var(--border-hairline)] flex items-start justify-between gap-3 shrink-0`
    - Wrapper do título: `min-w-0 flex-1`
    - Botão fechar `"X"`: adicionar `shrink-0`
  - Body: `min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 sm:px-5 py-4`
  - Footer (quando presente): `px-4 sm:px-5 py-3 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] flex flex-wrap items-center justify-end gap-2 shrink-0 max-h-[38%] overflow-y-auto`
- **Impacto transversal:** Corrige automaticamente todos os 15+ drawers consumidores (`QuickEntryDrawer`, `EntryDetailDrawer`, `RecurrenceRuleDrawer`, `CardDrawer`, `CardPurchaseDrawer`, `PayInvoiceDrawer`, `CommitmentDrawer`, `ReserveDrawer`, `ReserveContributionDrawer`, `ReserveRedemptionDrawer`, `ReserveDetailDrawer`, `CategoryFormDrawer`, `CostCenterDrawer`, `PaymentMethodsDrawer`, `DreDrillDownDrawer`, `FXConverterDrawer`, `UserGuideDrawer`).

#### 6) `apps/web/src/shared/ui/Modal.tsx` (`RF-144`)
- Renderizar via **`createPortal(content, document.body)`** (com guarda `if (typeof document === "undefined") return null;`).
- Chamar `useOptionalToastOverlay(open)`.
- Preservar integralmente `ModalProps`, foco inicial/restauração e fechamento via `Escape`.
- Estrutura de classes:
  - Overlay: `fixed inset-0 z-[var(--z-overlay)] flex items-center justify-center p-3 sm:p-4`
  - Dialog: `relative z-10 w-full ${maxWidthClass} bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-[var(--radius-md)] shadow-[var(--shadow-modal)] flex flex-col max-h-full overflow-hidden animate-sheet-up`
  - Header: `px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[var(--border-hairline)] flex items-start justify-between gap-3 shrink-0`
    - Wrapper do título: `min-w-0 flex-1` (`h2` com `break-words`)
    - Botão fechar `"X"`: adicionar `shrink-0`
  - Body: `px-4 sm:px-5 py-4 min-h-0 flex-1 overflow-y-auto overscroll-contain`
  - Footer (quando presente): `px-4 sm:px-5 py-3 border-t border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)] flex flex-wrap items-center justify-end gap-2 rounded-b-[var(--radius-md)] shrink-0 max-h-[38%] overflow-y-auto`

#### 7) Janelas Rápidas Inline (`RF-145`)
Os três componentes já usam `createPortal(..., document.body)` e captura de `Escape` em fase `capture`. Aplicar o mesmo contrato estrutural + `useOptionalToastOverlay(open)`:

| Arquivo | Overlay | Dialog Card | Header | Body | Footer |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`InlineCategoryCreatePopover.tsx`** *(crítico)* | `fixed inset-0 z-[var(--z-inline-overlay)] flex items-center justify-center p-3 sm:p-4` | `w-full max-w-[400px] max-h-full overflow-hidden flex flex-col` *(trocar `w-[calc(100vw-2rem)]`)* | `shrink-0` + título `min-w-0 flex-1` + `X` `shrink-0` | `min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3.5 space-y-3` | `shrink-0 flex-wrap px-4 py-2.5 ...` |
| **`InlineAccountCreateModal.tsx`** | `fixed inset-0 z-[var(--z-inline-overlay)] flex items-center justify-center p-3 sm:p-4` | `w-full max-w-[440px] max-h-full overflow-hidden flex flex-col` *(trocar `max-h-[90dvh]` e `w-[calc(100vw-2rem)]`)* | `shrink-0` + título `min-w-0 flex-1` + `X` `shrink-0` | `min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3.5 space-y-3` | `shrink-0 flex-wrap px-4 py-2.5 ...` |
| **`InlinePaymentMethodModal.tsx`** | `fixed inset-0 z-[var(--z-inline-overlay)] flex items-center justify-center p-3 sm:p-4` | `w-full max-w-md max-h-full overflow-hidden flex flex-col` *(trocar `max-h-[90vh]`)* | `shrink-0` + título `min-w-0 flex-1` + `X` `shrink-0` | `min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-3.5` | `shrink-0 flex-wrap px-5 py-3 ...` |

*(Verificação `QuickEntryDrawer.tsx`: o padrão `open={quickEntryOpen && !hasInlineChildOverlay}` permanece funcional; ao fechar o diálogo inline, o `Drawer` remonta em portal no topo de `document.body` preservando todos os campos em estado React sem salto de posição — `RF-145.3`.)*

#### 8) `apps/web/src/shared/ui/HelpTip.tsx` (`RF-147.1`, `RF-151.1`)
Algoritmo de posicionamento à prova de `zoom` e de altura reduzida:

```ts
interface FloatingPosition {
  top: number | null;     // preenchido quando placeAbove === false
  bottom: number | null;  // preenchido quando placeAbove === true (elimina transform: translateY(-100%))
  left: number;
  width: number;
  maxHeight: number;
  placeAbove: boolean;
}

function getEffectiveCssZoom(el: HTMLElement | null): number {
  if (typeof window === "undefined" || !el) return 1;
  // Propriedade padronizada CSSOM View (Chrome 128+, Firefox 126+, Safari 17.4+/18+)
  const maybeZoom = (el as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom;
  if (typeof maybeZoom === "number" && Number.isFinite(maybeZoom) && maybeZoom > 0) {
    return maybeZoom;
  }
  const computed = Number.parseFloat(window.getComputedStyle(document.documentElement).zoom || "");
  if (Number.isFinite(computed) && computed > 0) {
    return computed;
  }
  return 1;
}
```

**Passo a passo em `computePopoverPosition(triggerEl)`:**
1. Ler `vw = window.innerWidth`, `vh = window.innerHeight` (sempre viewport pixels reais) e `ratio = getEffectiveCssZoom(triggerEl)` (`1` em mobile e em `jsdom`).
2. `marginViewport = 12` (com `marginLocal = marginViewport / ratio`).
3. Largura local proporcional: `localWidth = Math.min(320, Math.max(220, vw / ratio - marginLocal * 2))`; largura visual ocupada na tela: `visualWidth = localWidth * ratio`.
   - *Checagem em `jsdom` com `innerWidth = 375`, `ratio = 1`, `rect.left = 340`:* `localWidth = 320`, `maxLeft = 375 - 320 - 12 = 43`, `left = 43`, `left + width = 363 <= 363` — **100% compatível com [help_guide_ui.test.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/__tests__/help_guide_ui.test.tsx#L685-L735)!**
4. `rect = triggerEl.getBoundingClientRect()`. Se todos zeros (fallback `jsdom`), retornar `{ top: 64, bottom: null, left: marginLocal, width: localWidth, maxHeight: 320, placeAbove: false }`.
5. Decisão vertical:
   - `spaceBelow = vh - rect.bottom - marginViewport`
   - `spaceAbove = rect.top - marginViewport`
   - `estimatedVisualHeight = 200 * ratio`
   - `placeAbove = spaceBelow < estimatedVisualHeight && spaceAbove > spaceBelow`
   - `availableVisualHeight = Math.max(120, (placeAbove ? spaceAbove : spaceBelow) - 8)`
   - `maxHeight = availableVisualHeight / ratio`
   - Se `placeAbove`: `bottom = (vh - rect.top + 8) / ratio`, `top = null` *(sem usar `transform: translateY(-100%)`, eliminando conflito com animação!)*
   - Senão: `top = Math.max(marginViewport, rect.bottom + 8) / ratio`, `bottom = null`
6. Horizontal: `preferredVisualLeft = rect.left - 12 * ratio`, `maxVisualLeft = Math.max(marginViewport, vw - visualWidth - marginViewport)`, `left = Math.min(Math.max(marginViewport, preferredVisualLeft), maxVisualLeft) / ratio`.
7. **Correção em malha fechada (pós-render em `useLayoutEffect`):** quando `popoverRef.current` está montado e `rect` não é todo zero (evita interferir em `jsdom`), comparar `popoverRect.top` / `popoverRect.bottom` / `popoverRect.left` / `popoverRect.right` com o retângulo alvo esperado em viewport pixels; se houver divergência `> 1px` (ex.: Chromium legado `< 128` com semântica antiga de `zoom`), ajustar diretamente `style.top`/`style.bottom`/`style.left` pelo delta dividido por `ratio`.
8. **Estilo do popover:** `z-[var(--z-helptip)]`, `overflow-y-auto overscroll-contain`, `maxHeight: `${pos.maxHeight}px``, e usar `animate-fade-in` (sem `transform`) em vez de `animate-sheet-up`.
9. **Reatividade:** Assinar `window.addEventListener(UI_SCALE_CHANGE_EVENT, handleViewportChange)` enquanto `isOpen` for `true` para reposicionar instantaneamente se o usuário mudar `"Tamanho da tela"`.

#### 9) `apps/web/src/shared/layout/AppShell.tsx` (`PD-01..04 = A`, `RF-147`, `RF-150`, `RF-151.3`)
- **Nova prop opcional (retrocompatível):**
  ```ts
  export interface AppShellProps {
    children: ReactNode;
    contentWidth?: "standard" | "wide"; // default: "standard"
  }
  ```
- **Estrutura principal:**
  - Root: `<div data-app-shell="true" className="min-h-full lg:h-full lg:overflow-hidden flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">` *(troca `min-h-screen`)*
  - Header (`z-[var(--z-nav)]`): adicionar `shrink-0`, **preservar literalmente** `min-h-[var(--topbar-height)]`, `flex-wrap`, `sm:flex-nowrap` e `sm:h-14` (sem `h-14` isolado) para cumprir integralmente [task011_payment_methods_autonomy_ui.test.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/__tests__/task011_payment_methods_autonomy_ui.test.tsx#L1409-L1424).
  - **Menus suspensos do topo** (`orgPopoverOpen`, `ctxPopoverOpen`, `alertsPopoverOpen`, `userMenuOpen`):
    - Adicionar `max-h-[var(--popover-max-h)] overflow-y-auto overscroll-contain` e `z-[var(--z-popover)]`.
    - Manter `max-w-[calc(100vw-1.5rem)]` em `ctxPopoverOpen` (asserção literal em `task011:1431`).
  - **Seletor discreto `"Tamanho da tela"` no menu do usuário** (`userMenuOpen`, bloco `hidden lg:block border-t border-b border-[var(--border-hairline)] px-3 py-2 my-1`):
    - Rótulo em português simples: `"Tamanho da tela"` (sem jargões — `RNF-095`).
    - Segmented control (`role="radiogroup" aria-label="Tamanho da tela"`) com 3 botões (`role="radio" aria-checked`): `Compacta` (`75%`), `Equilibrada` (`85%`), `Padrão` (`100%`).
    - Chama `setPreset(option.value)` de `useUiScale()` com efeito imediato e persistência local.
  - **Corpo horizontal:** `<div className="flex-1 flex min-h-0">`
    - **Sidebar desktop (`aside`):** adicionar `min-h-0`; div de navegação interna `flex-1 min-h-0 py-3 px-2.5 space-y-5 overflow-y-auto overscroll-contain`; rodapé (`Atalho: N` + recolher) `shrink-0`.
    - **Mobile drawer (`mobileMenuOpen`):** container `z-[var(--z-overlay)]`, cabeçalho `shrink-0` com título `min-w-0 truncate` + botão `X` `shrink-0`, lista interna `flex-1 min-h-0 overflow-y-auto overscroll-contain`.
    - **Main:** `<main data-app-main="true" className="flex-1 min-w-0 min-h-0 lg:overflow-y-auto pb-20 lg:pb-8">`
    - **Container interno de largura (`PD-04 = A`):**
      - `standard` (default): `max-w-[1360px] mx-auto px-3.5 sm:px-6 py-4 sm:py-5 space-y-4`
      - `wide`: `max-w-[1840px] mx-auto px-3.5 sm:px-6 py-4 sm:py-5 space-y-4`
  - **Mobile bottom nav:** `z-[var(--z-nav)]` (sem alterações de escala — `< 1024px` permanece `100%`).

#### 10) `apps/web/src/app/App.tsx`
- Envolver a árvore raiz com `<UiScaleProvider>` (junto de `<ThemeProvider>` e `<ToastProvider>`).
- No estado `status === "loading"` (linha 160), trocar `min-h-screen` por `min-h-full`.
- Definir mapa de rotas largas (`PD-04 = A`):
  ```ts
  const WIDE_ROUTES = new Set([
    "/planning/cycles",
    "/reports/dre",
    "/ledger",
    "/reports/cash-flow",
    "/reports/annual-comparison",
    "/reports/consolidated",
    "/consolidated",
  ]);
  const contentWidth = WIDE_ROUTES.has(pathname) ? "wide" : "standard";
  ```
  Passar `<AppShell contentWidth={contentWidth}>{page}</AppShell>`.

#### 11) `apps/web/src/features/settings/ProfileSettingsPage.tsx` (`RF-150`, `RNF-095`)
- Na seção **"Aparência e acessibilidade"**, logo abaixo de **"Tema visual da plataforma"**, adicionar o bloco **"Tamanho da tela no computador"**:
  - Descrição em português cotidiano: *"Ajusta o tamanho geral dos elementos apenas em telas de computador para mostrar mais informações sem usar o zoom do navegador. Em celulares e na impressão, o tamanho original é sempre mantido."*
  - Controle segmentado com `role="radiogroup"` e 3 opções: `Compacta (75%)`, `Equilibrada (85%)`, `Padrão (100%)`, com dica contextual de 1 linha abaixo mostrando a descrição da opção selecionada.
  - Em dispositivos `< lg`, exibir nota amigável discreta: *"Esta opção entra em vigor quando você acessa pelo computador."* (sem jargões técnicos).

#### 12) `apps/web/src/features/reporting/PrintReportLayout.tsx` (`RF-147.3`, `RF-152.1`)
- Chamar `useOptionalToastOverlay(Boolean(snapshot))`.
- Overlay: `fixed inset-0 z-[var(--z-overlay)] ... p-3 sm:p-4 print-dialog-shell`.
- Folha: trocar `max-h-[92vh]` por `max-h-full` (mantendo `flex flex-col overflow-hidden print-paper-surface`).
- Barra superior (`data-no-print="true"`): adicionar `shrink-0 flex-wrap gap-2`.
- Corpo da folha: adicionar `min-h-0 flex-1 overflow-y-auto overscroll-contain` (preservando `print-scroll-reset`).

#### 13) Páginas Extensas e Telas Auxiliares (`PD-03 = A`, `RF-148`)
- **`apps/web/src/features/planning/CycleClosurePage.tsx`** (Passo 3, linhas 1066–1077):
  - Barra de ações aderente contida na largura da página (sem margem negativa para zero overflow em `360px`):
    `data-sticky-action-bar="true"` + `sticky bottom-14 lg:bottom-0 z-[var(--z-sticky-bar)] bg-[var(--bg-surface)]/95 backdrop-blur-sm border border-[var(--border-hairline)] rounded-[var(--radius-md)] shadow-[0_-4px_14px_rgba(20,23,26,0.08)] px-4 py-3 flex flex-wrap items-center justify-between gap-3`.
  - *(No mobile, `bottom-14` posiciona a barra logo acima da barra inferior fixa `h-14`; no desktop, `lg:bottom-0` fixa na base visível de `<main>`.)*
- **`apps/web/src/features/accounts/ReconciliationPage.tsx`** (linhas 532–543):
  - Envolver o `<Button type="submit">` em barra aderente dentro do `<form>`:
    `data-sticky-action-bar="true"` + `sticky bottom-14 lg:bottom-0 z-[var(--z-sticky-bar)] bg-[var(--bg-surface)]/95 backdrop-blur-sm border-t border-[var(--border-hairline)] pt-3 pb-2 mt-4 flex flex-col gap-2`.
- **`apps/web/src/features/ledger/EntryDetailDrawer.tsx`**:
  - Garantir `min-w-0` nos grupos de ação e avaliar `widthClass="sm:max-w-[520px]"` para acomodar os 7 botões com menos quebras de linha em desktop (a ser confirmado na direção visual do `frontend-engineer`).
- **`apps/web/src/features/auth/LoginPage.tsx`** (linha 18):
  - Trocar `min-h-screen` por `min-h-full` para evitar faixa vazia inferior quando `zoom < 1` em desktop (cobre também fluxos compartilhados de autenticação).

---

## 4. Tratamento de Erros, Resiliência e Fallback

| Cenário de Falha / Borda | Tratamento Previsto | Resultado para o Usuário |
| :--- | :--- | :--- |
| `localStorage` bloqueado (aba anônima restrita / iframe) | `try/catch` em `ui-scale-init.js` e `UiScaleProvider` | Aplica padrão `"balanced"` (`85%`) sem lançar exceção |
| Valor corrompido ou inválido em `localStorage["ledger_ui_scale"]` | Whitelist estrita `compact \| balanced \| default` | Ignora valor inválido e usa `"balanced"` (`85%`) |
| Navegador antigo sem CSS `zoom` (ex.: Firefox `< 126`) | Guard `@supports (zoom: 0.85)` | Permanece `100%` com `--popover-max-h` seguro; todos os rodapés continuam fixos e clicáveis |
| Zoom manual do navegador (`Ctrl+` / `Ctrl-`) | Nenhuma trava de viewport (`user-scalable` intacto) e `max-h-full` relativo à viewport | Usuário amplia normalmente; apenas o corpo de `Drawer`/`Modal` rola |
| Altura extrema (`< 360px` ou teclado virtual mobile) | Header/footer `shrink-0`, footer `max-h-[38%] overflow-y-auto`, body `min-h-0 flex-1 overflow-y-auto`, `Escape` e `Ctrl/Cmd+Enter` | Sempre há área mínima clicável para salvar, fechar ou cancelar |
| `Drawer`/`Modal` renderizado isolado em teste sem `ToastProvider` | `useOptionalToastOverlay` retorna no-op se contexto ausente | Zero quebra em testes unitários existentes |
| `HelpTip` aberto quando o usuário troca `"Tamanho da tela"` | Listener para `UI_SCALE_CHANGE_EVENT` + closed-loop `useLayoutEffect` | Balão reposiciona imediatamente sem sair da tela |
| Impressão via `Ctrl+P` direto (fora de `PrintReportLayout`) | `@media print` reseta `zoom`, `height`, `overflow` e `sticky` | Todas as páginas imprimem completas em `100%` A4 |
| Submissão em janela inline dispara toast de sucesso | Toast está em `z-[80]` acima de inline (`z-[60]`) e no topo direito abaixo da topbar | Feedback visível imediatamente sem cobrir `"Cancelar"`/`"Criar"` |

---

## 5. Rastreabilidade Completa (Requisitos → Componentes)

| Requisito | Componentes Responsáveis |
| :--- | :--- |
| `RF-144.1..4` | `Drawer.tsx`, `Modal.tsx`, `index.css` (`backwards`), `EntryDetailDrawer.tsx` |
| `RF-145.1..3` | `InlineCategoryCreatePopover.tsx`, `InlineAccountCreateModal.tsx`, `InlinePaymentMethodModal.tsx`, `Drawer.tsx` (`QuickEntryDrawer.tsx`) |
| `RF-146.1..2` | `ToastProvider.tsx` (`useOptionalToastOverlay` + posicionamento dinâmico `z-80`) + registro em `Drawer`, `Modal`, `Inline*`, `PrintReportLayout` |
| `RF-147.1..3` | `AppShell.tsx` (4 popovers + sidebar desktop + mobile menu), `HelpTip.tsx`, `PrintReportLayout.tsx` |
| `RF-148.1..2` | `CycleClosurePage.tsx`, `ReconciliationPage.tsx`, `ProfileSettingsPage.tsx`, `LoginPage.tsx` |
| `RF-149.1..3` | `tokens.css`, `index.css` (`@supports` + `@media screen and (min-width: 1024px)`), `AppShell.tsx`, `App.tsx`, `LoginPage.tsx` |
| `RF-150.1..2` | `public/ui-scale-init.js`, `index.html`, `UiScaleProvider.tsx`, `AppShell.tsx` (menu usuário), `ProfileSettingsPage.tsx` |
| `RF-151.1..4` | `HelpTip.tsx`, `AppShell.tsx` (`contentWidth="wide"`), `App.tsx` (`WIDE_ROUTES`) — gráficos SVG confirmados com `viewBox` relativo (nenhum usa `getBoundingClientRect`) |
| `RF-152.1` | `index.css` (`@media print`), `PrintReportLayout.tsx` |
| `RNF-090..095` | Matriz cross-browser (§2),CSP-safe boot (`ADR-046`), preservação de `task011:1409-1431` e `help_guide_ui:685-735`, linguagem 100% humana |

---

## 6. Impacto em Consumidores, Contratos, Testes e Ordem de Implementação

### Consumidores e Contratos
- **Backend / API / Banco de dados / `@finance/contracts` / `@finance/money`:** **Nenhum** impacto. Proprietário do novo dado (`ledger_ui_scale`): navegador local do usuário (sem sincronização remota).
- **Contratos internos frontend estendidos de forma retrocompatível (campos/hooks opcionais):**
  - `AppShell`: nova prop opcional `contentWidth?: "standard" | "wide"` (default `"standard"`).
  - `ToastProvider`: novo hook exportado `useOptionalToastOverlay(active: boolean)`.
  - `UiScaleProvider`: novo provider e hooks `useUiScale()` / `useOptionalUiScale()`.
- **Testes existentes com asserções sensíveis verificadas:**
  - [task011_payment_methods_autonomy_ui.test.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/__tests__/task011_payment_methods_autonomy_ui.test.tsx#L1409-L1431): `min-h-[var(--topbar-height)]`, `flex-wrap`, `sm:flex-nowrap`, ausência de `h-14` isolado, `order-3`/`w-full`/`sm:w-auto`/`sm:order-2`, `shrink-0`/`order-2`, e `max-w-[calc(100vw-1.5rem)]` em `ctxMenu` — **todos preservados literalmente**.
  - [help_guide_ui.test.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/__tests__/help_guide_ui.test.tsx#L685-L735): `mobileDialog.parentElement === document.body`, `width === 320`, `12 <= left <= 43`, `left + width <= 363` — **todos preservados**.

### Ordem Segura de Implementação (para `frontend-engineer` após direção visual e aprovação humana)
1. **Fundação CSS & Boot:** `public/ui-scale-init.js`, `index.html`, `tokens.css`, `index.css`.
2. **Provedores:** `UiScaleProvider.tsx`, `ToastProvider.tsx` (`useOptionalToastOverlay`), integração em `App.tsx`.
3. **Primitivos de Overlay e Ajuda:** `Drawer.tsx`, `Modal.tsx`, `InlineCategoryCreatePopover.tsx`, `InlineAccountCreateModal.tsx`, `InlinePaymentMethodModal.tsx`, `PrintReportLayout.tsx`, `HelpTip.tsx`.
4. **Shell, Seletor e Páginas Longas:** `AppShell.tsx`, `ProfileSettingsPage.tsx`, `CycleClosurePage.tsx`, `ReconciliationPage.tsx`, `EntryDetailDrawer.tsx`, `LoginPage.tsx`.
5. **Verificação Integrada (QA):** `npm run typecheck`, `npm test` (toda a suíte Vitest), `npm run build` em `apps/web`, mais validação manual/Playwright cross-browser na matriz `RNF-091` (`1093×480`, `1280×580`, `1280×720`, `1366×768`, `1440×900`, `1920×1080`, `390×844`, `360×640`) e `@media print` em Chrome, Edge, Firefox e Safari.

### Plano de Retorno Seguro (Rollback)
Como não há migração de banco nem alteração de API, a reversão é **instantânea e sem risco de perda de dados** (reverter commit/bundle frontend). Caso apenas o fator de escala gere desconforto pontual em produção, o próprio usuário pode selecionar **"Padrão (100%)"** em 1 clique sem novo deploy.

---

## 7. Pontos para Revisão / Direção Visual do `frontend-engineer`

Antes da aprovação final para implementação (`WAITING_APPROVAL`), recomenda-se que o `frontend-engineer` valide em `docs/ui/TASK-016-design.md`:
1. Apresentação visual discreta do seletor **"Tamanho da tela"** no menu do usuário (`AppShell.tsx`) e em `ProfileSettingsPage.tsx`.
2. Espaçamento e hierarquia visual do rodapé de `EntryDetailDrawer.tsx` (7 botões; confirmar `sm:max-w-[520px]` ou manter `sm:max-w-[460px]`).
3. Estilo visual (sombra/translucidez/contraste no modo claro e escuro) das barras aderentes `sticky bottom-14 lg:bottom-0` em `CycleClosurePage.tsx` e `ReconciliationPage.tsx`.

## Registro de aprovação da retomada

2026-12-25 — O PO confirmou nesta conversa: “Confirmo, pode continuar”, em resposta à aprovação das arquiteturas TASK-016/017, direção visual TASK-016 e correções descritas nos pareceres de revisão. Escopo aprovado: corrigir Escape, justificativa de restauração e invariante no banco, seguido de QA e revisão independente. Publicação exige decisão separada.

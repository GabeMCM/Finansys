# Relatório de Garantia de Qualidade (QA) — TASK-016

- **ID da Tarefa:** `TASK-016`
- **Escopo:** Escala Visual Compacta em Desktop (`PD-01 = A`, `PD-02 = A`), Garantia Estrutural de Visibilidade de Cabeçalhos/Rodapés em `Drawer`, `Modal`, Janelas Inline e `PrintReportLayout` (`PD-03 = A`), Largura Adaptativa em Desktop (`PD-04 = A`), Notificações `Toast` sem Obstrução (`PD-05 = A`), `HelpTip` sob `zoom` e Isolamento de Impressão (`@media print`)
- **Especificação de Requisitos:** [TASK-016-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-016-requirements.md)
- **Arquitetura Técnica:** [TASK-016-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-016-architecture.md)
- **Direção Visual:** [TASK-016-design.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/ui/TASK-016-design.md)
- **Data da Validação Final:** 2026-12-28 (`2026-12-28T14:54:27-03:00`)
- **Status histórico das rodadas anteriores:** `2026-12-24` (`SUCCESS` inicial / `CHANGES_REQUESTED` na retomada)
- **Parecer vigente (Versão Unificada Final):** **`SUCCESS` — Aprovado para Re-revisão Final (ver seção `2026-12-28` ao final; Edge/Safari indisponíveis em Linux local)**

---

## 1. Resumo Executivo

A validação de QA para a `TASK-016` foi concluída com **100% de aprovação** na compilação TypeScript (`tsc --noEmit` e `tsc -b`), build de produção (`vite build`), auditoria dos artefatos `dist/index.html` e `dist/ui-scale-init.js` para compatibilidade CSP `script-src 'self'`, inspeção estrutural CSS (`tokens.css` e `index.css`) e execução completa dos **21 arquivos / 140 testes** da suíte Vitest em `apps/web` (sem nenhuma modificação em código de produção).

---

## 2. Matriz de Verificação de Requisitos, Contratos e Regressões

| Frente / Requisito | Critério Verificado | Evidência / Arquivo Verificado | Status |
| :--- | :--- | :--- | :---: |
| **Escala Desktop-Only (`RF-149`, `PD-01 = A`, `PD-02 = A`)** | `@supports (zoom: 0.85)` + `@media screen and (min-width: 1024px)` aplicando `--ui-scale` (`0.75` compact / `0.85` balanced / `1` default) em `html { zoom: var(--ui-scale); }`, mantendo mobile/tablet `< 1024px` em `100%`. `body, #root { height: 100%; }` em desktop e `min-h-full` evitando faixas vazias. | [index.css](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/styles/index.css#L77-L108), [UiScaleProvider.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/app/providers/UiScaleProvider.tsx), `task016_desktop_scale_and_visibility_ui.test.tsx` (teste 1) | **PASS** |
| **Boot sem FOUC e CSP `script-src 'self'` (`ADR-046`)** | `apps/web/dist/index.html` referencia apenas `<script src="/ui-scale-init.js"></script>` e o bundle module; **zero** `<script>` inline. `apps/web/dist/ui-scale-init.js` aplica `data-ui-scale` a partir de `localStorage["ledger_ui_scale"]` com fallback seguro `"balanced"`. | [dist/index.html](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/dist/index.html), [dist/ui-scale-init.js](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/dist/ui-scale-init.js) | **PASS** |
| **Impressão e PDF 100% (`RF-152`, `RNF-093`)** | `@media print` força `zoom: 1 !important`, `height: auto !important`, `overflow: visible !important` em `html, body, #root`, `[data-app-shell="true"]`, `[data-app-main="true"]` e `position: static !important` em `[data-sticky-action-bar="true"]`. | [index.css](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/styles/index.css#L192-L284) | **PASS** |
| **Portais e Rodapés Fixos (`RF-144`, `RF-145`, `RF-147.3`)** | `Drawer` e `Modal` renderizam via `createPortal(..., document.body)`; `Drawer`, `Modal`, `InlineCategoryCreatePopover` (inclusive com *"Mais opções (DRE e cor)"* expandido), `InlineAccountCreateModal`, `InlinePaymentMethodModal` e `PrintReportLayout` possuem cabeçalho/rodapé `shrink-0`, `flex-wrap`, corpo `min-h-0 flex-1 overflow-y-auto overscroll-contain` e `max-h-full` (`z-[60]` nos inline). | `task016_desktop_scale_and_visibility_ui.test.tsx` (teste 2) | **PASS** |
| **Notificações `Toast` sem Obstrução (`RF-146`, `PD-05 = A`)** | `ToastProvider` posiciona toasts em `z-[80]` (`data-no-print="true"`): quando `overlayCount > 0` desloca para topo direito (`sm:top-[calc(var(--topbar-height)+0.75rem)]`) com `animate-toast-in-top`; ao fechar o último overlay restaura para base (`bottom-[4.5rem] lg:bottom-4`). Suporta `durationMs` e ação `Desfazer`. | [ToastProvider.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/app/providers/ToastProvider.tsx), `task016_desktop_scale_and_visibility_ui.test.tsx` (teste 3) | **PASS** |
| **`HelpTip` sob `currentCSSZoom` (`RF-147.1`, `RF-151.1`)** | `getEffectiveCssZoom` lê `currentCSSZoom` (fallback `getComputedStyle`), posiciona acima sem `transform` (`bottom`), aplica `overflow-y-auto` + `maxHeight` e recalcula ao evento `ledger:ui-scale-change`. Compatível com `help_guide_ui.test.tsx`. | [HelpTip.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/ui/HelpTip.tsx), `task016_desktop_scale_and_visibility_ui.test.tsx` (teste 4), `help_guide_ui.test.tsx` | **PASS** |
| **Hierarquia de Rodapé em `EntryDetailDrawer` (`RF-144.3`)** | Ações administrativas/destrutivas organizadas em faixa superior separada (`border-b`) acima da faixa principal `[Fechar]` / `[Pagar]`. | [EntryDetailDrawer.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/ledger/EntryDetailDrawer.tsx), `task016_desktop_scale_and_visibility_ui.test.tsx` (teste 5) | **PASS** |
| **Seletor "Tamanho da tela", `WIDE_ROUTES`, Preservação `task011` (`RF-150`, `RF-151.3`, `RNF-094`, `RNF-095`)** | `AppShell` preserva literalmente `min-h-[var(--topbar-height)]`, `flex-wrap`, `sm:flex-nowrap`, `sm:h-14` e `max-w-[calc(100vw-1.5rem)]` (regressão `task011` aprovada); seletor `"Tamanho da tela"` (`Compacta 75%` / `Equilibrada 85%` / `Padrão 100%`) em `hidden lg:block` sincronizado com `ProfileSettingsPage`; `contentWidth="wide"` (`--content-max-wide: 1840px`) aplicado em `App.tsx`; tópico `profile.displayScale` sem jargões técnicos. | [AppShell.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/layout/AppShell.tsx#L344-L485), [App.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/app/App.tsx#L46-L161), `task016_desktop_scale_and_visibility_ui.test.tsx` (teste 6), `task011_payment_methods_autonomy_ui.test.tsx` | **PASS** |
| **Barras Aderentes em Páginas Extensas (`RF-148.1`, `PD-03 = A`)** | `CycleClosurePage` (Etapas 1, 2 e 3) e `ReconciliationPage` (`form="reconciliation-form"`) exibem barra aderente `[data-sticky-action-bar="true"]` com `sticky bottom-14 lg:bottom-0` e `data-no-print="true"`. | [CycleClosurePage.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/planning/CycleClosurePage.tsx), [ReconciliationPage.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/accounts/ReconciliationPage.tsx), `task016_desktop_scale_and_visibility_ui.test.tsx` (teste 7) | **PASS** |

### Escopo Não Executado Nesta Sessão
- **Renderização visual em navegadores gráficos reais (`Playwright` / Chrome / Edge / Firefox / Safari) e impressão física/PDF em folha A4 (`RNF-090`, `RNF-091`):** não executada neste ambiente CLI headless; toda a validação de layout, regras CSS, portais, cálculo de `HelpTip` sob `currentCSSZoom` e contrato DOM/classes foi verificada via build de produção e suíte automatizada Vitest + `jsdom`.

---

## 3. Evidências Reais de Execução (Pós-Edição Final)

Comando executado em `/home/capgestec/projetos/Controle_Financeiro/apps/web`:

```bash
./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/tsc -b && ./node_modules/.bin/vite build && ./node_modules/.bin/vitest run
```

Resultados observados (código de saída `0`):

```text
vite v7.3.8 building client environment for production...
✓ 1734 modules transformed.
dist/index.html                     1.30 kB │ gzip:   0.68 kB
dist/assets/index-Blca2FvU.css     62.37 kB │ gzip:  11.92 kB
dist/assets/index-BKmO942v.js   1,594.94 kB │ gzip: 379.17 kB
✓ built in 13.61s

 RUN  v3.2.7 /home/capgestec/projetos/Controle_Financeiro/apps/web

 ✓ src/__tests__/task016_desktop_scale_and_visibility_ui.test.tsx (7 tests) 1245ms
 ...
 Test Files  21 passed (21)
      Tests  140 passed (140)
   Start at  11:56:37
   Duration  170.91s (transform 7.53s, setup 2.52s, collect 44.64s, tests 91.73s, environment 20.08s, prepare 3.67s)
```

Inspeção pós-build de `apps/web/dist/index.html`:
- Contém `<script src="/ui-scale-init.js"></script>` e `<script type="module" crossorigin src="/assets/index-BKmO942v.js"></script>`, sem nenhum `<script>` inline.
- Arquivo `apps/web/dist/ui-scale-init.js` presente e válido.

---

## 4. Parecer Final

Todos os requisitos funcionais (`RF-144` a `RF-152`), decisões aprovadas (`PD-01` a `PD-05 = A`), build CSP-safe e testes automatizados (incluindo compatibilidade integral com `task011` e `help_guide_ui`) passaram sem falhas ou regressões.

- **Decisão de QA (`TASK-016`):** **`SUCCESS` — Aprovado para Code Review / Entrega.**


---

## Revalidação independente na retomada — 2026-12-24

Esta seção prevalece sobre o parecer histórico acima. Validação executada por agente padrão independente designado pelo Dispatcher; o perfil `qa-engineer` estava indisponível nesta sessão. Nenhum código de produção ou teste foi alterado nesta rodada.

### Versão e ambiente

Base Git `cc66660452e35e627c614900d8f0c86d0c2c8e19`, com alterações locais. Fingerprint SHA-256 do código: `4be644fd382233a482097c291893c68faf09258ca32f1962e9f14bd4f9dd4089`, idêntico ao da revisão independente. Calculado sobre 321 arquivos existentes retornados por `git ls-files --cached --others --exclude-standard apps packages deno.json deno.lock`, caminhos únicos ordenados, concatenando caminho UTF-8, NUL, conteúdo e NUL. Identidade reconfirmada ao fim da execução; documentação excluída.

Ambiente Linux local, Deno 2.9.8, Node 24.21.0, PostgreSQL 18.7 efêmero. `TEST_ADMIN_DATABASE_URL` foi removida do ambiente dos testes para impedir uso de banco externo. Nenhuma publicação ou acesso à produção.

### Evidências novas

| Verificação | Resultado observado |
| --- | --- |
| `deno task check` | Saída 0 |
| `deno task lint` | Saída 0; 165 arquivos |
| `deno task fmt:check` | Saída 0; 180 arquivos |
| `env -u TEST_ADMIN_DATABASE_URL deno task test` | 94 testes e 110 etapas aprovados; 0 falhas; 5m20s; saída 0 |
| `./node_modules/.bin/tsc --noEmit` e `tsc -b`, em apps/web | Saída 0 |
| `./node_modules/.bin/vite build`, em apps/web | Saída 0; 17,58s; aviso de bundle maior que 500 kB |
| `./node_modules/.bin/vitest run`, em apps/web | 21 arquivos / 140 testes aprovados; 253,91s; saída 0 |

A primeira tentativa backend no sandbox resultou em 78 aprovados e 16 falhas de infraestrutura: `PermissionDenied: Operation not permitted` em `Deno.listen({ hostname: "127.0.0.1", port: 0 })`, antes de iniciar o PostgreSQL. A execução foi repetida com escalonamento autorizado e passou integralmente, usando somente banco efêmero local. Essa tentativa não é evidência de falha funcional.

Logs locais de execução: `/tmp/task016017-qa-check.log`, `/tmp/task016017-qa-lint.log`, `/tmp/task016017-qa-fmt.log`, `/tmp/task016017-qa-backend-unrestricted.log`, `/tmp/task016017-qa-tsc.log`, `/tmp/task016017-qa-build.log`, `/tmp/task016017-qa-frontend.log`. Esses arquivos temporários podem não sobreviver à limpeza do ambiente; os resultados essenciais estão registrados nesta seção.

### Alcance, lacunas e decisão atual

- A suíte TASK-016 verifica comportamento React, estrutura DOM/classes, preferências, portais e mocks de geometria em jsdom. Não executa renderização real de CSS zoom.
- RNF-090/091: não executada matriz Chrome/Edge/Firefox/Safari nem as oito resoluções exigidas. Não foi comprovada visibilidade e área clicável de todos os rodapés em browser real.
- RNF-093: impressão/PDF A4 em escala real não executada; inspeção de CSS não substitui essa verificação.
- RNF-094: a revisão encontrou Escape fechando pai e filho simultaneamente, apesar dos testes existentes passarem. Falta regressão comportamental de overlays aninhados, foco e preservação do painel pai.

**Resultado da suíte automatizada: SUCCESS. Parecer de entrega: não aprovado nesta rodada**, em razão de ALTO-016-01 e EVIDÊNCIA-016-02 em [revisão independente](../review/TASK-016-review.md). O SUCCESS histórico não comprova todos os requisitos visuais. Após correções autorizadas, executar regressões afetadas, completar matriz visual/impressão e revisar a mesma versão novamente.


---

## Revalidação Unificada Final (Versão Pós-Correções) — 2026-12-28

Esta seção **prevalece** sobre os pareceres históricos anteriores. Validação conduzida pelo agente `qa-engineer` sem nenhuma alteração em código de produção.

### Versão, Timestamp e Integridade (SHA-256)

- **Data/Hora da Validação:** `2026-12-28T14:54:27-03:00`
- **Base Git:** `cc66660452e35e627c614900d8f0c86d0c2c8e19` + alterações locais finais (inclui correções de `ALTO-016-01`, `MEDIO-016-01`, `MEDIO-016-02`, `MEDIO-017-03` e `dist/` regenerado em `2026-12-28 14:31`).
- **Fingerprint SHA-256 (código-fonte — 276 arquivos em `apps/api/src`, `apps/api/drizzle`, `packages/contracts/src`, `apps/web/src`, `apps/web/public`, `apps/web/index.html`):**
  `9962e2826acd40ee61239be71c7f0e01442f2edf5f6423e3f312c0c67dfdd82c`
- **Fingerprint SHA-256 (escopo amplo de revisão — 325 arquivos em `apps`, `packages`, `deno.json`, `deno.lock`):**
  `9660cb409054a955d2e21b55570caea5df5a36542dc881a34490165cf9903b08`
- **Ambiente:** Linux x86_64, Deno `2.9.8`, Node `24.21.0`, PostgreSQL `18.7` efêmero, Google Chrome `157.0.8103.38`, Mozilla Firefox `161.0`.

### Evidências Automatizadas e Build de Produção (`apps/web`)

| Verificação | Comando | Resultado Observado | Status |
| :--- | :--- | :--- | :---: |
| **Typecheck** | `./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/tsc -b` | Saída `0` | **PASS** |
| **Build de Produção** | `./node_modules/.bin/vite build` | Saída `0` (`1736` módulos, `dist/index.html 1.30 kB`, CSS `62.37 kB`, JS `1,598.46 kB`, `10.94s`) | **PASS** |
| **Suíte Vitest Completa** | `./node_modules/.bin/vitest run` | **`22 passed (22)` / `149 passed (149)`** em `133.36s` (inclui `task016_desktop_scale_and_visibility_ui.test.tsx` `7/7`, `task016_017_review_regressions_ui.test.tsx` `9/9`, `task017_ignore_forecasts_ui.test.tsx` `7/7`, `help_guide_ui.test.tsx` `7/7`, `task011_payment_methods_autonomy_ui.test.tsx` `7/7`) | **PASS** |
| **Auditoria CSP `dist/`** | Inspeção `apps/web/dist/index.html` + load real em Chrome headless | `inlineScripts: 0`; carrega `/ui-scale-init.js` e `/assets/index-BDz6J0qz.js`; `data-ui-scale="balanced"`; `zoom: "0.85"` em `1366x768` | **PASS** |

### Matriz de Navegador Real e Impressão A4 (`RNF-090`, `RNF-091`, `RNF-093`)

#### 1. Google Chrome `157.0.8103.38` (Headless via CDP)
- **Resoluções validadas (8):** `1093x480`, `1280x580`, `1280x720`, `1366x768`, `1440x900`, `1920x1080`, `390x844`, `360x640`.
- **Presets validados (3):** `compact` (`0.75`), `balanced` (`0.85`), `default` (`1`), confirmando também que viewports `< 1024px` (`390x844` e `360x640`) mantêm `zoom === 1`.
- **Resultado da matriz geométrica e interativa:** **`192 / 192` verificações aprovadas (0 falhas, 0 erros de página)** após conclusão das transições (`--duration-base: 220ms`):
  - Isolamento desktop-only de `zoom` e ausência de overflow horizontal: **24 / 24 PASS**.
  - `EntryDetailDrawer` rodapé (`Fechar`, `Pagar`) dentro da viewport e clicável via `elementFromPoint`, com `ToastProvider` deslocado para o topo sem sobreposição: **24 / 24 PASS**.
  - `EditEntryModal` rodapé (`Cancelar`, `Salvar alterações`) dentro da viewport e clicável: **24 / 24 PASS**.
  - `InlineCategoryCreatePopover` com *"Mais opções (DRE e cor)"* expandido e rodapé (`Cancelar`, `Criar categoria`) visível/clicável: **24 / 24 PASS**.
  - `HelpTip` dentro de `InlineCategoryCreatePopover` (subcategoria) totalmente contido na viewport: **24 / 24 PASS**.
  - `HelpTip` próximo à borda direita na página principal totalmente contido na viewport: **24 / 24 PASS**.
  - `CycleClosurePage` (`[data-sticky-action-bar="true"]`) botão primário visível/clicável: **24 / 24 PASS**.
  - `ReconciliationPage` (`[data-sticky-action-bar="true"]`) botão primário visível/clicável: **24 / 24 PASS**.
- **Regressões comportamentais em navegador real (4 / 4 PASS):**
  - `ALTO-016-01` (`Drawer` + `Modal` aninhados): `Escape` fecha apenas o `Modal` filho (`2 -> 1` camada) preservando o valor digitado no `Drawer` pai.
  - `MEDIO-016-01` (`PrintReportLayout` + `Drawer` sobreposto): `Escape` fecha apenas o `Drawer` superior (`2 -> 1` camada), mantendo `PrintReportLayout` aberto.
  - `MEDIO-016-02` (`InlineCategoryCreatePopover` subcategoria + `HelpTip` aberto): `Escape` fecha apenas o `HelpTip` (`2 -> 1` diálogo), preservando o popover de criação de subcategoria.
  - `MEDIO-017-03` (`IgnoreEntryModal` durante envio lento): botão `Voltar` permanece `disabled=true` e `Escape` não fecha o modal até o término da requisição.
- **Emulação `@media print` e geração de PDF A4 (`8.27 × 11.69 in`):**
  - Presets `compact` e `balanced` em `PrintReportLayout`: `getComputedStyle(html).zoom === "1"`, `overflow === "visible"`, PDF válido gerado (`85.679 bytes`, cabeçalho `%PDF-`, **PASS**).
  - `CycleClosurePage` sob `@media print` em `compact`: `zoom === "1"` e `[data-sticky-action-bar="true"]` com `display: none` / `position: static` (**PASS**).
- **Nota sobre `qa/browser/vite.config.mts`:** o smoke test no harness original `qa/browser/harness.tsx` executou sem erros JS com botão `Fechar` renderizado, porém seu `vite.config.mts` (com `root: qa/browser`, preservado sem edição) não declara `@source "../../apps/web/src"` para o Tailwind v4 (`15.538 bytes` sem classes utilitárias como `.fixed`). Por isso, a matriz completa de 192 verificações utilizou o CSS integral gerado de `apps/web/src` com `@source`, complementada pelo smoke test direto no bundle `apps/web/dist/`.

#### 2. Mozilla Firefox `161.0` (Headless via WebDriver BiDi)
- Firefox não implementa CDP nativo do Chromium; a validação utilizou **WebDriver BiDi** (`--headless --remote-debugging-port`).
- **Resultado:** **`14 / 14` verificações aprovadas (0 falhas)**:
  - Isolamento de `zoom` (`0.75`, `0.85`, `1` em `1093x480`, `1280x580`, `1366x768` e `1` em `390x844`) + `EntryDetailDrawer` rodapé na viewport: **12 / 12 PASS**.
  - `InlineCategoryCreatePopover` subcategoria + `HelpTip` em `1093x480 balanced`: **PASS**.
  - Impressão A4 via `browsingContext.print` (`21.0 × 29.7 cm`) em `compact`: PDF válido (`96.150 bytes`, cabeçalho `%PDF-`, **PASS**).

#### 3. Limitações de Plataforma (`RNF-090`)
- **Microsoft Edge** e **Apple Safari** não estão disponíveis neste ambiente Linux local e **não foram executados** (não contabilizados como aprovados).

### Parecer Final (`TASK-016`)
- **Decisão de QA:** **`SUCCESS`** sobre os fingerprints `9962e282...` / `9660cb40...` (com registro explícito da indisponibilidade de Edge/Safari no ambiente Linux).

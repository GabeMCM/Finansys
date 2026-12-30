---
task_id: "TASK-016"
status: "APPROVED"
reviewer: "code-reviewer"
date: "2026-12-28"
round: 2
base_commit: "cc66660452e35e627c614900d8f0c86d0c2c8e19"
code_fingerprint_sha256_source_276: "9962e2826acd40ee61239be71c7f0e01442f2edf5f6423e3f312c0c67dfdd82c"
code_fingerprint_sha256_broad_325: "9660cb409054a955d2e21b55570caea5df5a36542dc881a34490165cf9903b08"
---

# Revisão Independente de Código — TASK-016 (Escala Desktop & Visibilidade Estrutural)

## 1. Resumo Executivo e Veredicto Final (Rodada 2)

- **Veredicto:** **`APPROVED`** *(0 Crítico, 0 Alto, 0 Médio; 2 Baixos não bloqueantes)*
- **Integridade confirmada independentemente (SHA-256):**
  - Código-fonte (276 arquivos em `apps/api/src`, `apps/api/drizzle`, `packages/contracts/src`, `apps/web/src`, `apps/web/public`, `apps/web/index.html`): `9962e2826acd40ee61239be71c7f0e01442f2edf5f6423e3f312c0c67dfdd82c`
  - Escopo amplo (325 arquivos em `apps`, `packages`, `deno.json`, `deno.lock`): `9660cb409054a955d2e21b55570caea5df5a36542dc881a34490165cf9903b08`
- **Artefatos conferidos diretamente:** `apps/web/dist/index.html` (`2026-12-28 14:31:11`, zero `<script>` inline, carrega `/ui-scale-init.js` e `/assets/index-BDz6J0qz.js`), `apps/web/dist/ui-scale-init.js`, `dialogLayer.ts`, `PrintReportLayout.tsx`, `InlineCategoryCreatePopover.tsx`, `InlineAccountCreateModal.tsx`, `InlinePaymentMethodModal.tsx`, `UiScaleProvider.tsx`, `task016_017_review_regressions_ui.test.tsx` e `docs/qa/TASK-016-qa-report.md` (`2026-12-28 14:55:21`).
- **Nota de publicação / plataforma:** Microsoft Edge e Apple Safari não estavam disponíveis no ambiente Linux local (`RNF-090`) e permanecem explicitamente não contabilizados como `PASS`. A solução usa CSS `zoom` padronizado sob `@supports (zoom: 0.85)` com degradação segura para `100%` e malha fechada em `HelpTip.tsx`. Publicação em produção exige autorização explícita separada.

*(Nota: nenhum código de produção ou teste foi modificado durante esta revisão.)*

---

## 2. Rastreabilidade Completa de Achados (Rodadas 1 e 2)

| ID | Severidade Original | Status Final | Evidência Independente Conferida |
| :--- | :---: | :---: | :--- |
| **`ALTO-016-01`** | Alto | **RESOLVIDO** | `dialogLayer.ts:4-10`, `Drawer.tsx:39-52,87`, `Modal.tsx:39-52,87`; validado em Vitest (`task016_017_review_regressions_ui.test.tsx:39-85`) e Chrome 157 real (`2 -> 1` camada, foco restaurado). |
| **`ALTO-016-02`** | Alto | **RESOLVIDO** | Build atualizado (`apps/web/dist/index.html` `2026-12-28 14:31:11`, `inlineScripts: 0`), `tsc --noEmit && tsc -b && vite build` saída `0`, `vitest run` (`22/22` arquivos / `149/149` testes), Chrome `157.0.8103.38` (`192/192` matriz geométrica/clicabilidade em 8 resoluções × 3 presets + `4/4` regressões + `@media print`/PDF A4), Firefox `161.0` (`14/14` incl. PDF A4). Edge/Safari registrados honestamente como indisponíveis no ambiente Linux. |
| **`MEDIO-016-01`** | Médio | **RESOLVIDO** | [PrintReportLayout.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/features/reporting/PrintReportLayout.tsx#L38-L73): adicionado `dialogRef`, `onCloseRef`, `data-dialog-layer="true"`, guarda `typeof document === "undefined"`, `e.key === "Escape" && !e.defaultPrevented && isTopDialogLayer(dialogRef.current)` e `e.preventDefault(); e.stopPropagation();`. Coberto em `task016_017_review_regressions_ui.test.tsx:183-272` e Chrome 157 real. |
| **`MEDIO-016-02`** | Médio | **RESOLVIDO** | Removida fase `capture` de `Escape` e integrados à pilha `dialogLayer.ts` em bubble (respeitando `HelpTip` em fase `capture` acima): [InlineCategoryCreatePopover.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/ui/InlineCategoryCreatePopover.tsx#L24-L119), lines `193-194,227` (`data-dialog-close="true"`), [InlineAccountCreateModal.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/ui/InlineAccountCreateModal.tsx#L87-L147), lines `213-214` e [InlinePaymentMethodModal.tsx](file:///home/capgestec/projetos/Controle_Financeiro/apps/web/src/shared/ui/InlinePaymentMethodModal.tsx#L19-L91), lines `135-136`. Coberto em `task016_017_review_regressions_ui.test.tsx:274-449`, Chrome 157 e Firefox 161. |
| **`BAIXO-016-01`** | Baixo | **ABERTO (não bloqueante)** | Divergência documental menor: `tokens.css:93` e `TASK-016-architecture.md` definem `--content-max-wide: 1840px`, enquanto `docs/ui/TASK-016-design.md:333,350` cita `1920px`. Alinhar documento quando oportuno. |
| **`BAIXO-016-02`** | Baixo | **PARCIALMENTE RESOLVIDO (não bloqueante)** | Guardas `typeof document`/`typeof window` adicionadas em `dialogLayer.ts:5`, `UiScaleProvider.tsx:80`, `PrintReportLayout.tsx:43,63`, `InlineCategoryCreatePopover.tsx:119`, `InlineAccountCreateModal.tsx:147`, `InlinePaymentMethodModal.tsx:91`; `data-dialog-close="true"` adicionado em `InlineCategoryCreatePopover.tsx:227`. Resta apenas melhoria opcional de *roving tabIndex* / setas (`ArrowLeft`/`ArrowRight`) nos `role="radiogroup"` (`AppShell.tsx:704-740`, `ProfileSettingsPage.tsx:231-265`). |

---

## 3. Verificações Mantidas da Rodada 1

- **CSP `script-src 'self'`:** `deploy/nginx/nginx.conf:49` intacto; `apps/web/index.html:22` e `apps/web/dist/index.html:22` sem `<script>` inline; `public/ui-scale-init.js` estático, mínimo, com whitelist estrita e `try/catch`.
- **Escala Desktop-only & Impressão:** `index.css:78-108` (`@supports (zoom: 0.85)` + `@media screen and (min-width: 1024px)`) e `index.css:192-284` (`@media print` forçando `zoom: 1 !important`, `overflow: visible !important` e reset de barras aderentes).
- **Portais, `ToastProvider`, `HelpTip`, `AppShell` e linguagem humana:** todos mantidos conformes com zero sinks de XSS e preservação integral de `task011:1409-1431` e `prefers-reduced-motion`.

---

## 4. Conclusão

A **TASK-016** atende aos critérios de arquitetura, segurança, qualidade estática, cobertura automatizada e validação em navegadores reais (Chrome 157 e Firefox 161) sobre o mesmo fingerprint final, sem apontamentos Críticos, Altos ou Médios abertos.

- **Status Final:** **`APPROVED`**
- **Recomendação pós-entrega (opcional):** validar manualmente Edge/Safari quando houver estação Windows/macOS disponível e alinhar `1840px` em `docs/ui/TASK-016-design.md`.

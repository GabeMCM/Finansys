# TASK-016: Escala Visual Compacta em Desktop e Garantia de Visibilidade dos Botões Inferiores em Drawers, Modais e Formulários

- **Status:** `COMPLETED`
- **Criada em:** 2026-12-24
- **Concluída em:** 2026-12-28
- **Solicitante:** Product Owner
- **Responsável atual:** `dispatcher` (QA `SUCCESS` e Code Review `APPROVED` em `2026-12-28`; aguardando autorização explícita para publicação em produção e GitHub)

## Decisões Aprovadas pelo PO (2026-12-24)
- `PD-01` = **A** (apenas Desktop `>= 1024px`; Mobile/Tablet permanecem em `100%`).
- `PD-02` = **A** (padrão Equilibrada `85%` + seletor discreto "Tamanho da tela": Compacta `75%` / Equilibrada `85%` / Padrão `100%`, salvo por navegador).
- `PD-03` = **A** (rodapé fixo em todo `Drawer`/`Modal` + barra de confirmação aderente em páginas extensas como Fechamento de Ciclo e Conciliação).
- `PD-04` = **A** (melhor aproveitamento lateral em telas densas no Desktop: Planejamento Anual, DRE, Lançamentos, Fluxo de Caixa).
- `PD-05` = **A** (mover notificações Toast para o topo direito / acima do rodapé quando houver painel/janela aberta).

## Contexto da Demanda
Relato do Product Owner:
> "em desktops, os botões que finalizam lançamentos e etc... que ficam na parte inferior, estão ficando escondidos devido o dimensionamento da tela. Acredito que seja interessante diminuir a dimensão de todos elementos da tela, como se o usuário estivesse usando o zoom do navegador configurado a 75%, e se certificar de que os botões estejam disponiveis"

## Triagem Inicial no Código Atual
- `apps/web/src/shared/ui/Drawer.tsx`: usa `max-h-[92dvh] sm:max-h-full sm:h-full` e `animate-drawer-right` (com `transform` em `both`), e o corpo `flex-1 overflow-y-auto` não declara `min-h-0`.
- `apps/web/src/shared/ui/Modal.tsx`: cabeçalho e rodapé não declaram `shrink-0`, e o corpo `overflow-y-auto` não declara `min-h-0 flex-1`.
- Modais inline (`InlineCategoryCreatePopover.tsx`, `InlineAccountCreateModal.tsx`, `InlinePaymentMethodModal.tsx`) usam overlays `fixed inset-0 z-[60]` próprios dentro de drawers (que podem ser afetados por `transform` ancestral) e precisam ser auditados quanto a altura máxima e rodapé fixo.
- `apps/web/src/styles/index.css` e `apps/web/src/styles/tokens.css`: `html, body` usam `font-size: 14px`, `.ledger-input` usa `min-height: 36px`, e diversos componentes usam tamanhos fixos em `px` (`text-[14px]`, `text-[13px]`, `px-5 py-4`, etc.).

## Histórico de Etapas
- `2026-12-24` — Revalidação concluída em `WAITING_APPROVAL`: 140/140 testes frontend em 21 arquivos, TypeScript e build aprovados; backend conjunto 94/94. [QA atualizado](../../docs/qa/TASK-016-qa-report.md) preserva histórico e nega aprovação da entrega devido revisão e lacunas visuais. Código idêntico ao revisado (fingerprint em docs/CURRENT_STATE.md). Nenhuma correção implementada; aguarda resposta do PO.
- `2026-12-24` — `REVIEW` -> `WAITING_APPROVAL`: revisão independente solicita correções em [TASK-016-review.md](../../docs/review/TASK-016-review.md). Escape fecha confirmação e painel pai; matriz visual real ainda pendente. Correção proposta: tratar Escape somente na camada superior e validar teclado/foco. Solicitada confirmação da arquitetura/direção visual e autorização de correções, pois não há resposta explícita registrada. QA da retomada em conclusão; nenhuma implementação iniciada. Próximo responsável após aprovação: agente de frontend, seguido de QA e revisão da mesma versão.
- `2026-12-24` — `INTAKE` -> `ANALYSIS` (triagem inicial realizada; acionado `product-analyst`).
- `2026-12-24` — Retomada em `REVIEW` solicitada pelo usuário após interrupção da equipe anterior. Base Git `cc66660452e35e627c614900d8f0c86d0c2c8e19` com alterações locais preservadas. QA histórico será reconferido. Perfis especializados indisponíveis; revisão e validação atribuídas a dois agentes padrão independentes, com skills das funções. Arquitetura/ADRs/design ainda indicam `WAITING_APPROVAL`; resposta explícita de aprovação não localizada. Próximo responsável: Dispatcher, após receber pareceres. Nenhuma publicação autorizada nesta retomada.

## Aprovação e continuidade em 2026-12-25

2026-12-25 — O PO confirmou nesta conversa: “Confirmo, pode continuar”, em resposta à aprovação das arquiteturas TASK-016/017, direção visual TASK-016 e correções descritas nos pareceres de revisão. Escopo aprovado: corrigir Escape, justificativa de restauração e invariante no banco, seguido de QA e revisão independente. Publicação exige decisão separada.

`WAITING_APPROVAL` → `IMPLEMENTATION`. Agentes padrão designados por indisponibilidade dos perfis especializados. Responsabilidade frontend: apps/web/src; backend/dados: migrações e testes de banco. QA prepara validação visual sem disputar arquivos. Preservar alterações existentes. Evidências de QA/revisão anteriores serão atualizadas após as correções.

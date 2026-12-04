---
task_id: "TASK-009"
title: "Direção Visual e Experiência do Usuário — Guia Contextual '?' nos Formulários de Lançamento e Configurações + Guia Rápido de Uso"
status: "APPROVED"
agent: "frontend-engineer"
skill: "design-craft"
design_direction: "Precision Ledger Editorial — Ajuda Contextual Discreta Sob Demanda (Zero Ruído no Preenchimento, Portal Responsivo z-[70] e Guia de Uso Unificado)"
related_documents:
  - "docs/product/TASK-009-requirements.md"
  - ".tasks/active/TASK-009.md"
---

# Direção Visual e Experiência do Usuário — TASK-009

> **Estado:** `APPROVED` — Decisões `PD-01`, `PD-02` e `PD-03` (Opção A) aprovadas pelo Product Owner.

---

## 1. Princípios de Design (`design-craft`)

O desafio da **TASK-009** é oferecer explicações financeiras claras em **86 pontos conceituais** sem transformar formulários ágeis em paredes de texto nem atrapalhar quem digita rápido pelo teclado:

1. **Discrição em Repouso (`RNF-069`):** o acionador `?` aparece como um pequeno botão circular `16×16px` em contorno sutil (`--border-strong`) e texto suave (`--text-muted`), alinhado ao lado do rótulo sem quebrar alinhamento de grids nem alterar o texto semântico do `<label>`.
2. **Fluxo de Teclado Preservado (`PD-02`, `RNF-067`):** cada botão `?` usa `tabIndex={-1}` para não criar dezenas de paradas extras durante o preenchimento via `Tab`, mantendo `aria-label` descritivo, `aria-expanded` e ligação acessível `aria-describedby` com o conteúdo explicativo.
3. **Um Balão por Vez e Isolamento Total (`RF-107`):**
   - Apenas **1 balão** pode ficar aberto simultaneamente (store leve em `HelpTip.tsx`).
   - Clicar no `?` executa `e.preventDefault()` e `e.stopPropagation()` e permanece fora ou isolado de `<label>`, garantindo que nunca dispare `submit` nem alterne checkboxes/radios vizinhos.
   - Pressionar `Escape` fecha **exclusivamente** o balão `?` (listener em fase de captura com `stopImmediatePropagation()` + proteção `!e.defaultPrevented` em `Drawer`/`Modal`).
4. **Posicionamento Inteligente Sem Corte (`RNF-068`):** renderizado via `createPortal(..., document.body)` em camada `z-[70]` com largura adaptativa (`min(320px, 100vw - 24px)`), cálculo de limites laterais (*clamping*) e inversão automática vertical caso o gatilho esteja próximo à borda inferior.
5. **Linguagem 100% Humana em Duas Partes (`RF-106`):** todo balão exibe título claro, definição objetiva (**"O que é"**) e consequência prática (**"No que interfere"**).

---

## 2. Anatomia do Componente `HelpTip.tsx` e `LabelWithHelp`

```text
  Data de competência *  (?)
                          |
                          +--> +------------------------------------+
                               | Data de competência             [x]|
                               |------------------------------------|
                               | O que é: Mês/data a que essa       |
                               | receita ou despesa pertence        |
                               | economicamente (ex.: energia de    |
                               | outubro paga em novembro).         |
                               |                                    |
                               | No que interfere: Define em qual   |
                               | mês o valor aparece no DRE         |
                               | Gerencial e nos Ciclos Anuais.     |
                               +------------------------------------+
```

- **Tokens Aplicados (`tokens.css`):**
  - Botão `?`: `border-[var(--border-strong)] text-[var(--text-muted)] hover:border-[var(--accent-link)] hover:bg-[var(--accent-primary-subtle)] hover:text-[var(--accent-link)]`
  - Balão Portal (`z-[70]`): `bg-[var(--bg-surface)] border border-[var(--border-hairline)] shadow-[var(--shadow-modal)] rounded-[var(--radius-md)] animate-sheet-up`
  - Bloco *"No que interfere"*: fundo sutil `--bg-surface-subtle` com borda lateral esquerda `2px` `--accent-primary`.
- **Preservação de `<label htmlFor>`:** `HelpTip` é posicionado como elemento irmão imediato ao `<label>` dentro de `flex items-center gap-1.5` (ou via `LabelWithHelp`), garantindo que o texto acessível do input/select permaneça puro e previsível para leitores de tela e testes automatizados.

---

## 3. Catálogo Único & Guia Rápido de Uso (`PD-03`, `UserGuideDrawer.tsx`)

- **`apps/web/src/shared/help/helpCatalog.ts`:** centraliza todas as **86 entradas** oficiais da Seção 4 de [TASK-009-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-009-requirements.md) agrupadas em 6 seções temáticas:
  1. `entries` — Lançamentos, Liquidação, Contas & Conciliação (`A1`, `A2`, `A3`)
  2. `cards` — Cartões de Crédito, Faturas & Rolagem (`A4`, `B4`)
  3. `planning` — Recorrências, Compromissos & Ciclos Anuais (`A5`)
  4. `reserves` — Reservas Financeiras (`A6`)
  5. `categories` — Contextos, Categorias & Centros de Custo (`B1`, `B2`, `B3`)
  6. `governance` — Equipe, Perfil, Segurança & Moedas (`B5`, `B6`, `B7`)
- **`UserGuideDrawer.tsx` (`AppShell.tsx`):** item **"Guia de Uso"** no menu do usuário (entre *Perfil* e *Sair da conta*), abrindo gaveta lateral editorial com:
  - Resumo visual dos **5 Pilares do Sistema** (Competência vs. Caixa, os 4 Saldos, Cartão no DRE, Reservas sem Dupla Contagem e Fluxo 100% Sem E-mail);
  - Busca instantânea por palavra-chave em todo o catálogo de 86 tópicos;
  - Acordeões limpos por seção exibindo os mesmos textos de `helpCatalog.ts` (`RF-108`).

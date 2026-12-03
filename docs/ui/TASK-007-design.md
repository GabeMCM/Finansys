---
task_id: "TASK-007"
title: "Direção Visual e Experiência do Usuário — Despesas Variáveis Indexadas a Percentual sobre Receita"
status: "APPROVED"
agent: "frontend-engineer"
skill: "design-craft"
design_direction: "Precision Ledger Editorial — Alternância em 1 Clique Sem Atrito, Prévia Instantânea Explicável e Proteção Pós-Liquidação"
related_documents:
  - "docs/product/TASK-007-requirements.md"
  - "docs/architecture/TASK-007-architecture.md"
  - "docs/decisions/TASK-007-adr.md"
  - ".tasks/active/TASK-007.md"
---

# Direção Visual e Experiência do Usuário — TASK-007

> **Estado:** `APPROVED` — Direção visual concebida sob *Precision Ledger Editorial* conforme autorização contínua do Product Owner para a **TASK-007**.

---

## 1. Princípios de Design & Exploração (`design-craft`)

A **TASK-007** adiciona despesas indexadas (`% sobre receita`) ao fluxo diário de lançamentos, recorrências, liquidações, ciclos anuais e simulador *What-If* mantendo dois compromissos visuais estritos:

1. **Zero Atrito no Padrão (`RF-084.1`, `RNF-060`):** Quem registra uma despesa comum em `Valor fixo (R$)` continua com exatamente a mesma velocidade e simplicidade. Campos de percentual e vínculo só se revelam quando o usuário escolhe `% sobre receita`.
2. **Explicabilidade e Liberdade Financeira (`RF-084.3`, `PD-03`, `PD-04`, `RF-093`):** Toda despesa indexada mostra em português claro a fórmula aplicada (`"30,00% sobre Salário CLT"`), a base apurada, o valor resultante ou `"Aguardando receita base no mês"`, além de preservar 100% intactas as despesas já pagas com alerta não-bloqueante em caso de mudança posterior na receita.

### Alternativas Exploradas

| Critério | Alternativa A (Descartada): *Modal/Página Separada de Regras* | Alternativa B (Escolhida): *Seletor Segmentado em 1 Clique + Painel Inline Explicável* |
| :--- | :--- | :--- |
| **Fluxo no Lançamento Rápido** | Obriga sair do `QuickEntryDrawer` para vincular | **Alternador discreto `Valor fixo \| % sobre receita`** no próprio drawer de despesa/recorrência |
| **Confiança no Cálculo** | Usuário só vê o valor depois de salvar | **Prévia instantânea ao vivo** (`POST /indexed-expenses/preview`) antes de salvar |
| **Divergência Pós-Pagamento** | Toast efêmero fácil de perder | **Painel persistente não-bloqueante** com ação em 1 clique (**"Lançar ajuste complementar"** / **"Dispensar"**) |

### Semântica Visual (`tokens.css`, Zero Pacotes Novos)

| Elemento | Tokens & Estilo | Propósito Cognitivo |
| :--- | :--- | :--- |
| **Alternador `Valor fixo \| % sobre receita`** | `--bg-surface-subtle`, `--bg-surface`, `--border-hairline` | Controle segmentado compacto em 1 clique, restrito a despesas (`EXPENSE`). |
| **Caixa de Prévia Instantânea** | `--bg-surface-subtle`, `--border-hairline`, `.tabular-nums` | Exibe valor calculado em destaque, base apurada, fórmula em português e contribuintes da competência. |
| **Etiqueta `"Aguardando receita base"`** | `--flow-neutral-bg`, `--flow-neutral-border`, `--flow-neutral` | Sinaliza `R$ 0,00` informativo quando o mês ainda não possui receita na base vinculada (`RF-091.1`). |
| **Banner de Divergência Pós-Pagamento (`PD-03`)** | `--semantic-warning-bg`, `--semantic-warning-border`, borda esquerda `3px` `--semantic-warning-accent` | Destaca pagamento preservado vs. novo valor teórico e diferença exata com atalho em 1 clique. |
| **Selo da Fórmula nas Listagens/Ciclos** | `--accent-primary-subtle`, `--accent-link` / `--text-secondary` | Identifica imediatamente despesas dinâmicas sem poluir a grade tabular. |

---

## 2. Componentes e Integração por Tela

### 2.1. Seletor Reutilizável & Prévia (`IndexedExpenseConfigFields.tsx`)
Utilizado em `QuickEntryDrawer.tsx`, `RecurrenceRuleDrawer.tsx` e `OccurrenceScopeEditModal.tsx` (quando `entryKind === "EXPENSE"`):
- **Alternador em 1 clique:** `Valor fixo` (padrão) vs. `% sobre receita`.
- **Modo `% sobre receita`:**
  - Campo numérico PT-BR de percentual (`0,01%` a `100,00%`, convertido com precisão `BigInt` via `parsePercentageBps`).
  - Seletor do tipo de vínculo (`PD-01`):
    - **`Lançamento específico`** (disponível em lançamentos avulsos/ocorrências; lista receitas do mesmo contexto).
    - **`Regra recorrente de receita`** (lista regras `INCOME` ativas/pausadas do mesmo contexto).
    - **`Categoria no mês`** (lista categorias-pai `INCOME` + subcategoria opcional do mesmo contexto).
  - **Cartão de Prévia Instantânea (`aria-live="polite"`):** chama `POST /contexts/:contextId/indexed-expenses/preview` exibindo:
    - Fórmula explicada (`"30,00% sobre Salário CLT"`);
    - Base apurada no mês (`R$ 5.000,00`) e valor calculado (`R$ 1.500,00`), ou alerta neutro `"Aguardando receita base no mês"`;
    - Avisos de ausência de cotação (`MissingFxBanner` quando `FX_RATE_MISSING` ocorrer).

### 2.2. Extrato, Detalhe da Despesa e Liquidação (`LedgerPage.tsx`, `EntryDetailDrawer.tsx`, `EntryActionModals.tsx`)
- **`LedgerPage.tsx` e `OverviewPage.tsx`:** despesas com `amountMode === "PERCENTAGE_OF_REVENUE"` exibem abaixo da descrição a fórmula humana (`entry.indexation.formulaLabelPT`) e selo `"Aguardando receita base"` quando `awaitingBaseRevenue` e `plannedAmountMinor === 0`.
- **`EntryDetailDrawer.tsx`:** bloco dedicado **Indexação a Receita** mostrando percentual, receita base vinculada, última base apurada e data do cálculo; quando houver divergência pós-pagamento aberta vinculada à despesa, exibe o card de divergência com **Lançar ajuste complementar** e **Dispensar**.
- **`SettleEntryModal.tsx` (`PD-04`):** rótulo claro `"Calculado pela regra (%)"` quando `amountMode === "PERCENTAGE_OF_REVENUE"`, pré-preenchendo o valor recalculado atual e permitindo quitar livremente qualquer valor divergente com cálculo imediato do desvio.

### 2.3. Alerta Persistente de Divergência Pós-Pagamento (`IndexedDivergenceBanner.tsx`)
Exibido em **`OverviewPage.tsx`**, **`ExecutiveDashboardPage.tsx`** (em sinergia com o `BudgetAlertsPanel.tsx` para `ProactiveAlertCode === "INDEXED_EXPENSE_POST_PAYMENT_DIVERGENCE"`) e **`EntryDetailDrawer.tsx`**:
- Mostra descrição da despesa já paga, fórmula aplicada, **Pago no extrato**, **Novo teórico** e **Diferença apurada** (em destaque tabular assinado).
- Ações em 1 clique:
  - **"Lançar ajuste complementar"** (exibido quando `differenceMinor > 0`, aciona `POST /indexed-expenses/divergences/:id/create-complement` e atualiza o workspace);
  - **"Dispensar"** (aciona `POST /indexed-expenses/divergences/:id/dismiss`).

### 2.4. Recorrências, Ciclos Anuais e Simulador *What-If*
- **`RecurrenceRuleDrawer.tsx` & `RecurrencesPage.tsx`:** suporte total a regras `PERCENTAGE_OF_REVENUE`, exibindo o selo percentual na tabela/detalhe da regra e permitindo edição nos 3 escopos em **`OccurrenceScopeEditModal.tsx`** (inclusive reconversão pontual `ONLY_THIS` para valor fixo).
- **`AnnualCyclesPage.tsx` & `CycleClosurePage.tsx`:** itens orçamentários vinculados exibem selo `30,00% sobre ...` ao lado da explicação humana dinâmica (`suggestionExplanation`), mantendo distinção clara quando o item foi ajustado manualmente (`ADJUSTED`).
- **`ProjectionsSimulatorPage.tsx`:** banner/indicação informativa confirmando que despesas indexadas acompanham dinamicamente alterações simuladas nas receitas sem alterar o planejamento oficial.

---

## 3. Catálogo de Linguagem 100% Humana (`humanizeError.ts` & `AuditLogPage.tsx`)

| Código / Evento | Tipo | Texto Humano na Interface |
| :--- | :--- | :--- |
| `INDEXED_TARGET_MUST_BE_INCOME` | `ErrorCode` | *"A despesa percentual só pode ser vinculada a uma receita do mesmo contexto financeiro."* |
| `INDEXED_CYCLE_FORBIDDEN` | `ErrorCode` | *"Não é permitido criar vínculo circular ou encadear uma despesa sobre outra despesa."* |
| `INDEXED_DIVERGENCE_ALREADY_RESOLVED` | `ErrorCode` | *"Esta divergência pós-pagamento já foi resolvida ou dispensada anteriormente."* |
| `INDEXED_EXPENSE_POST_PAYMENT_DIVERGENCE` | `Warning` | *"A receita base mudou após o pagamento desta despesa. Confira a diferença apurada nos alertas."* |
| `INDEXED_EXPENSE_ZERO_BASE` | `Warning` | *"Ainda não há receita base elegível na competência; a despesa permanece em R$ 0,00 aguardando receita."* |
| `INDEXED_RECURRENCE_UPDATED` | `Warning` | *"As ocorrências futuras em aberto da despesa vinculada foram recalculadas automaticamente."* |
| `INDEXED_EXPENSE_DIVERGENCE_DETECTED` | Auditoria | *"Divergência pós-pagamento detectada em despesa percentual"* |
| `INDEXED_EXPENSE_COMPLEMENT_CREATED` | Auditoria | *"Despesa complementar criada por diferença pós-pagamento"* |
| `INDEXED_EXPENSE_DIVERGENCE_DISMISSED` | Auditoria | *"Alerta de divergência pós-pagamento dispensado"* |
| `indexed_expense_divergence` | Entidade | *"Divergência de Despesa Percentual"* |

---

## 4. Acessibilidade e Responsividade

- **Teclado & Leitores de Tela:** controles `Valor fixo | % sobre receita` usam `role="radiogroup"` + `aria-checked`; caixa de prévia utiliza `aria-live="polite"`; alertas de divergência usam `role="status"` ou `role="region"` rotulado; zero perda de foco (`:focus-visible`).
- **Responsividade:** empilhamento limpo de seletores e botões de ação (`flex-wrap`, grids `1 -> 2 -> 3` colunas) de `360px` a `1440px+`.
- **Movimento Reduzido:** transições seguem `--ease-precision` (150ms) respeitando `@media (prefers-reduced-motion: reduce)`.

---
task_id: "TASK-014"
title: "Direção Visual e Experiência do Usuário — Auto-preenchimento Guiado por Categoria/Subcategoria e Unicidade Mensal por Subcategoria"
status: "WAITING_APPROVAL"
agent: "frontend-engineer"
skill: "design-craft"
design_direction: "Precision Ledger Editorial — Lançamento Top-Down Guiado por Categoria/Subcategoria, Baixa em 1 Clique com Preservação de Foco e Bloqueio Educativo de Duplicidade Mensal"
related_documents:
  - "docs/product/TASK-014-requirements.md"
  - ".tasks/active/TASK-014.md"
  - "docs/ui/TASK-011-design.md"
  - "docs/ui/TASK-010-design.md"
---

# Proposta de Direção Visual e Experiência do Usuário — TASK-014

> **Estado:** `WAITING_APPROVAL` — Proposta visual elaborada conforme `AGENTS.md` (Regra Estrita de Aprovação Humana #3) e skill `design-craft`. Decisões `PD-01` a `PD-04` (Opções A) aprovadas pelo Product Owner; nenhuma codificação frontend será iniciada antes da conclusão da arquitetura (`docs/architecture/TASK-014-architecture.md`) e liberação explícita via Dispatcher.

---

## 1. Alinhamento com Decisões Aprovadas (`PD-01` a `PD-04`) e Direção Visual

A **TASK-014** inverte o modelo mental do lançamento diário de *"informar valores às cegas para depois classificar"* para um fluxo **Top-Down guiado por intenção**: o usuário escolhe primeiro **o que está pagando ou recebendo (`Categoria` e `Subcategoria`)**, e a interface imediatamente revela a realidade daquele mês (previsão em aberto para baixar, sugestão inteligente por recorrência/histórico, ou aviso de que a subcategoria já foi cumprida no mês).

Tudo isso mantém rigorosamente o sistema visual **Precision Ledger Editorial** (`apps/web/src/styles/tokens.css`), sem cores neon, sem gradientes decorativos, sem excesso de cards aninhados e com contraste WCAG AA+ nos modos claro e escuro.

| Decisão PO (`PD`) | Tradução Visual & Comportamental na Interface |
| :--- | :--- |
| **`PD-01(A)` — Sugestão sem Previsão Aberta (`RF-128.2`)** | Quando não existir previsão em aberto no mês para a Categoria/Subcategoria escolhida, pré-preenche automaticamente **Valor**, **Conta/Banco**, **Forma de pagamento** e **Centro de custo** com base na regra recorrente ou no último lançamento realizado, exibindo selo discreto `"Sugestão baseada na recorrência"` ou `"Sugestão baseada no último lançamento (MM/AAAA)"`. Tudo editável livremente. |
| **`PD-02(A)` — Unicidade Estrita por Subcategoria/Mês (`RF-130`, `RF-131`)** | Cada Subcategoria aceita **1 único lançamento ativo por mês e perfil** (com múltiplas baixas parciais sobre ele). Subcategoria já quitada exibe banner claro bloqueando duplicidade com ações diretas **"Editar lançamento existente"** e **"Lançar pagamento complementar / Ver detalhes"**. A opção `"É um lançamento extra"` deixa de criar um 2º registro na mesma subcategoria/mês. |
| **`PD-03(A)` — Liberdade em `Geral`, Recorrências e Cartão (`RF-132`)** | Lançamentos na categoria raiz **`Geral`** (sem subcategoria) e **Compras no Cartão** seguem aceitando múltiplos registros no mês. Recorrências com frequência diária, semanal ou quinzenal alertam inline caso o usuário escolha uma subcategoria, oferecendo atalho 1-clique para manter em `Geral`. |
| **`PD-04(A)` — Data na Baixa vs. Previsão (`RF-128.3`)** | Em **"Sim, já paguei / já recebi"**, a **Data do pagamento/recebimento** permanece em **Hoje** para manter o extrato bancário fiel, exibindo ao lado o selo `"Vencimento previsto: DD/MM/AAAA"` com botão 1-clique **`"Usar vencimento"`**; em **"Ainda vou pagar / receber"**, o campo de vencimento assume automaticamente a data prevista. |

### 1.1. Exploração de Alternativas (`design-craft`)

| Critério | Alternativa A *(Descartada)*: Manter `Conta/Valor` no Topo e Auto-preencher Só Após Scroll | Alternativa B *(Descartada)*: Assistente em 2 Etapas Separadas (`Etapa 1: Categoria` → `Avançar` → `Etapa 2: Valores`) | Alternativa C *(Escolhida)*: **Painel Único Top-Down Editorial com Banner Contextual Imediato** |
| :--- | :--- | :--- | :--- |
| **Clareza cognitiva** | Baixa — o usuário digita valor antes de ver a previsão existente | Média — adiciona um clique obrigatório (`Avançar`) em todo lançamento avulso | **Máxima** — ao abrir, o olho cai direto em Categoria/Subcategoria e já enxerga o estado do mês |
| **Velocidade de baixa** | Lenta — exige conferir campos já preenchidos manualmente | Lenta — dobra transições de tela | **Instantânea (1–2 cliques)** — selecionou Subcategoria, tudo abaixo já aparece pronto para confirmar |
| **Prevenção de duplicidade** | Tardia — usuário preenche tudo e descobre erro só ao salvar | Média — trava na etapa 1 | **Imediata e educativa** — bloqueia antes da digitação desnecessária com atalho direto para editar/ver o existente |
| **Estabilidade de foco (`RNF-074`)** | Suscetível a sobrescrita ao escolher categoria depois de digitar valor | Boa, porém verbosa | **Total** — fluxo natural cima → baixo com proteção explícita contra sobrescrita manual |

---

## 2. Reordenação Top-Down no `QuickEntryDrawer` (`Despesa` e `Receita`)

### 2.1. Nova Arquitetura Vertical do Formulário

A aba **`Transferência`** mantém sua ordem própria (*Conta origem → Conta destino → Valor / Taxa → Data → Descrição*).  
Nas abas **`Despesa`** e **`Receita`**, os blocos passam a seguir a leitura natural do usuário:

```text
┌────────────────────────────────────────────────────────────────────┐
│ Novo Lançamento · <Perfil>                                     [×] │
├────────────────────────────────────────────────────────────────────┤
│ [Compra no cartão? Registrar no cartão →]  (visível em Despesa)    │
│                                                                    │
│ Tipo de lançamento:  [ Despesa | Receita | Transferência ]         │
│ Perfil financeiro destino (quando Visão Consolidada / multip.)     │
│                                                                    │
│ ── 1. O QUE É ESTE LANÇAMENTO? (Topo) ─────────────────────────── │
│ Categoria *      [ Moradia          ▾ ]  [+ Nova]                  │
│ Subcategoria     [ Energia Elétrica ▾ ]  [+ Nova]                  │
│ Identificação no extrato: Moradia · Energia Elétrica               │
│                                                                    │
│ ┌─ Banner Contextual Imediato (Caso A, B ou C / Skeleton) ───────┐ │
│ │  [Estado dinâmico correspondente à Categoria/Subcategoria/Mês] │ │
│ └────────────────────────────────────────────────────────────────┘ │
│                                                                    │
│ ── 2. QUANDO E ONDE MOVIMENTA? ─────────────────────────────────── │
│ Situação: [ Sim, já paguei ] [ Ainda vou pagar ]        (?)        │
│ Conta / Banco de saída * [ Itaú · R$ 3.200,00 ▾ ]       [+ Nova]   │
│ Data do pagamento        [ 15/12/2026 ]                            │
│ ↳ Vencimento previsto: 10/12/2026  [ Usar vencimento ]  (Caso A)   │
│ Forma de pagamento *     [ Débito Automático ▾ ]   [+ Nova forma]  │
│                                                                    │
│ ── 3. QUANTO? ──────────────────────────────────────────────────── │
│ Modo: (•) Valor fixo   ( ) % sobre receita              (Despesa)  │
│ Valor (BRL) *            [ 245,00 ]                 [ FX ] (?)     │
│ ↳ (se editado manualmente) [ Restaurar valor previsto (R$ 245,00) ]│
│                                                                    │
│ ── 4. OPÇÕES ADICIONAIS ────────────────────────────────────────── │
│ [ ] Pagar utilizando uma reserva financeira             (Despesa)  │
│ ▸ Mais opções (Mês de referência DRE, centro de custo, obs., anexo)│
├────────────────────────────────────────────────────────────────────┤
│                                  [ Cancelar ]  [ Salvar e Pagar ]  │
└────────────────────────────────────────────────────────────────────┘
```

### 2.2. Comportamento Detalhado do Banner Contextual Imediato (`RF-127.2`, `RF-128`, `RF-131`)

Logo abaixo de `Categoria` / `Subcategoria`, uma região acessível (`aria-live="polite"`) apresenta exatamente **um** dos 4 estados visuais abaixo, sem uso de sombras pesadas ou cores saturadas:

#### Estado de Carregamento Discreto (*Skeleton* Sutil)
- Enquanto a consulta contextual busca o status da combinação `(perfil, natureza, categoriaId, subcategoryId, mês)` em segundo plano:
  - Exibe um bloco compacto (`px-3 py-2.5 rounded-[var(--radius-sm)] border border-[var(--border-hairline)] bg-[var(--bg-surface-subtle)]`) com **2 barras shimmer/pulso discretas** (`animate-pulse bg-[var(--border-hairline)]`, desativado sob `prefers-reduced-motion: reduce`) e texto oculto para leitores de tela (*"Verificando previsões e histórico desta categoria..."*).
  - **Estabilidade de foco (`RNF-081`):** Não bloqueia nenhum campo, nunca fecha o drawer e não rouba o cursor caso o usuário já esteja clicando no campo de valor ou conta.

#### Caso A — Previsão / Ocorrência em Aberto Encontrada no Mês
- **Superfície:** `border border-[var(--accent-primary)]/40 bg-[var(--accent-primary-subtle)]/35 rounded-[var(--radius-md)] p-3`.
- **Conteúdo:**
  - Linha 1: ícone `CheckCircle2` (`--accent-primary`) + título objetivo:
    - Com 1 previsão na subcategoria (regra única): **`"Previsão em aberto encontrada para 12/2026"`** + badge de origem (`Recorrência`, `Parcela 3/12`, `Previsão manual`, ou tag `Vencida` em `--semantic-expense-bg` quando aplicável) + `<HelpTip topicId="entry.matchPendingOrExtra" />`.
    - Na categoria raiz `Geral` com 2 ou mais previsões abertas sem subcategoria: seletor compacto em rádio para escolher qual previsão baixar (ou opção explícita de novo lançamento apenas em `Geral`).
  - Linha 2 (dados financeiros em `font-mono-ledger`):
    - **`Previsto: R$ 245,00`** *(ou **`Restante: R$ 120,00 · de R$ 245,00`** se já houver pagamento parcial)* `· Vence em 18/12/2026`.
  - Linha 3 (confirmação humana do efeito contábil):
    - Quando `settledNow === true`: *"Dados preenchidos automaticamente para dar baixa nesta previsão, sem duplicar o Previsto do mês."*
    - Se `amountMinor` digitado for menor que `remainingMinor`, exibe dentro do próprio bloco de baixa (ou logo abaixo do campo Valor) a escolha objetiva já consagrada na `TASK-012`:
      - **(•) Abater como pagamento parcial** *(mantém este único lançamento em aberto pelo saldo restante de R$ ...)*;
      - **( ) Quitar totalmente pelo valor pago** *(encerrar previsão com economia/desconto)*.
- **Campos auto-preenchidos instantaneamente (sem perda de foco):**
  1. **Valor:** saldo restante em aberto (`remainingAmountMinor`);
  2. **Conta / Banco:** conta prevista (`expectedAccountId`), quando ativa no perfil;
  3. **Forma de pagamento:** forma prevista (`expectedPaymentMethodId`), quando ativa na conta (caso contrário, mantém forma padrão da conta);
  4. **Centro de custo:** `costCenterId` da previsão (expandindo indicador sutil ou mantendo silenciosamente aplicado dentro de *Mais opções*);
  5. **Mês de referência (Resultado / DRE):** alinhado automaticamente ao `competenceDate` da previsão;
  6. **Observações:** preenchido com `notes` da previsão (apenas se usuário ainda não digitou observações próprias);
  7. **Data:** segue rigorosamente `PD-04` (Seção 2.3).

#### Caso B — Subcategoria Já Ocupada / Quitada no Mês (`PD-02`, `RF-131`)
Quando uma **Subcategoria específica** é escolhida (não `Geral`) e a regra de unicidade mensal impede criar um segundo registro:

1. **Sub-caso B1 — Já existe lançamento integralmente pago/recebido (`Quitado` / `SETTLED`) no mês:**
   - **Superfície:** `border border-[var(--semantic-warning-border)] bg-[var(--semantic-warning-bg)] rounded-[var(--radius-md)] p-3.5 space-y-2.5` (`role="status"`).
   - **Cabeçalho:** ícone `Lock` / `CheckCircle2` (`--semantic-warning`) + **`"Esta subcategoria já foi lançada e quitada em 12/2026"`**.
   - **Resumo factual:** `"Moradia · Energia Elétrica — R$ 245,00 pago em 10/12/2026 na conta Itaú (Débito Automático)."`
   - **Explicação humana:** *"Cada subcategoria permite apenas 1 lançamento ativo por mês. Para ajustar valores, complementar ou corrigir, use o lançamento existente — ou escolha outra subcategoria / categoria Geral."*
   - **Botões de ação direta (`flex-wrap gap-2`):**
     - **`Editar lançamento existente`** *(botão `secondary` `sm` — fecha/transiciona para `EditEntryModal` ou abre edição segura)*;
     - **`Lançar pagamento complementar / Ver detalhes`** *(botão `subtle` `sm` — abre `EntryDetailDrawer` do registro único da subcategoria no mês, onde há histórico de liquidações, complementação ou estorno)*.
   - **Proteção de envio:** O botão principal **`Salvar e Pagar` / `Salvar Lançamento`** fica **desabilitado** (`disabled`) com legenda discreta acima/ao lado (*"Altere a subcategoria, mude o mês ou utilize as ações acima para continuar"*), evitando clique frustrado seguido de erro 422.

2. **Sub-caso B2 — Já existe 1 previsão em aberto no mês e usuário selecionou `"Ainda vou pagar / receber"` (`!settledNow`):**
   - **Superfície:** mesmo padrão de contenção em `--semantic-warning-bg`.
   - **Mensagem:** `"Já existe uma previsão em aberto de R$ 245,00 para Moradia · Energia Elétrica em 12/2026 (vence em 18/12/2026)."`
   - **Explicação humana:** *"Cada subcategoria aceita 1 único lançamento por mês. Você pode dar baixa nesta previsão ou editá-la diretamente."*
   - **Botões de ação direta:**
     - **`Dar baixa (Pagar agora)`** / **`Dar baixa (Receber agora)`** *(botão `primary` `sm` — muda automaticamente `settledNow` para `true`, entra no Caso A e preenche todos os campos para baixa imediata!)*;
     - **`Editar previsão existente`** *(botão `secondary` `sm` — abre `EditEntryModal` da previsão existente)*.
   - **Proteção de envio:** Botão **`Salvar Lançamento`** desabilitado enquanto estiver tentando cadastrar segunda previsão na mesma subcategoria/mês.

#### Caso C — Sem Previsão Aberta no Mês, Com Recorrência Ativa ou Último Lançamento (`PD-01`, `RF-128.2`)
- **Superfície:** `border border-[var(--flow-neutral-border)] bg-[var(--flow-neutral-bg)]/60 rounded-[var(--radius-sm)] px-3 py-2.5` (discreto, tom informativo neutro sem alarme).
- **Texto e Badge:**
  - Ícone discreto `Sparkles` / `History` (`--flow-neutral`) + título curto:
    - Origem recorrência: **`"Sugestão baseada na recorrência ativa"`**;
    - Origem histórico: **`"Sugestão baseada no último lançamento (11/2026)"`**.
  - Linha auxiliar: `"Preenchemos R$ 200,00 · Itaú · Cartão de Débito como ponto de partida. Edite qualquer campo se necessário."`
- **Campos auto-preenchidos:** **Valor**, **Conta / Banco**, **Forma de pagamento** e **Centro de custo** (sem ativar `matchPendingEntryId`, pois cria o único lançamento novo daquele mês).
- Quando não houver previsão, nem recorrência, nem histórico (primeiro uso da combinação): **nenhum banner é exibido**, mantendo silêncio visual e espaço limpo.

---

## 3. Regra de Data (`PD-04`) e Proteção Contra Sobrescrita Manual (`RF-129`)

### 3.1. Comportamento da Data junto ao Campo de Pagamento/Vencimento
- **Quando `settledNow === true` (`Sim, já paguei` / `Sim, já recebi`):**
  - O campo `Data do pagamento` / `Data do recebimento` permanece sempre em **Hoje** por padrão ao selecionar a subcategoria, garantindo fidelidade ao extrato bancário real;
  - Imediatamente abaixo do input de data, quando houver previsão vinculada com `dueDate !== actionDate`, renderiza linha compacta com contraste acessível:
    ```tsx
    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[var(--text-secondary)]">
      <span>Vencimento previsto: <strong className="font-mono-ledger">10/12/2026</strong></span>
      <button type="button" className="font-semibold text-[var(--accent-link)] hover:underline cursor-pointer">
        Usar vencimento
      </button>
    </div>
    ```
  - Clicar em **`Usar vencimento`** atualiza `actionDate` para `10/12/2026` (sem alterar os demais campos nem disparar reload de sugestão).
- **Quando `settledNow === false` (`Ainda vou pagar` / `Ainda vou receber`):**
  - Se houver previsão ou dia padrão sugerido por recorrência para o mês, o campo `Data de vencimento` é preenchido automaticamente com a data prevista.

### 3.2. Proteção de Edição Manual e Botão `"Restaurar valor previsto"` (`RNF-081`)
- O estado rastreia dois sinalizadores leves em ref/estado por seleção de contexto/categoria/subcategoria/mês:
  1. `suggestedBaseline`: guarda `{ sourceKind, amountMinor, accountId, paymentMethodId, dueDate, label }` do último auto-preenchimento carregado;
  2. `touchedFields` (`amount`, `accountId`, `paymentMethodId`, `notes`, `costCenterId`): marcado quando o usuário digita/altera manualmente um campo.
- **Regras estritas de estabilidade:**
  - Alterar **Conta / Banco**, **Forma de pagamento**, **Data**, **Observações** ou expandir *Mais opções* **nunca** sobrescreve o **Valor** já editado pelo usuário;
  - Quando `suggestedBaseline?.amountMinor` existir e `amountMinor !== suggestedBaseline.amountMinor`, exibir abaixo do `CurrencyInput` uma linha discreta:
    - Para Caso A (previsão): `Valor ajustado · [Restaurar valor previsto (R$ 245,00)]`
    - Para Caso C (sugestão): `Valor ajustado · [Restaurar valor sugerido (R$ 200,00)]`
  - Clicar no botão restaura `amountMinor` em 1 clique e limpa `touchedFields.amount`.
  - Somente ao trocar intencionalmente de **Categoria**, **Subcategoria**, **Aba (`Despesa`/`Receita`)** ou **Mês de referência**, o formulário limpa `touchedFields` e busca o contexto da nova escolha.

---

## 4. Recorrências, Financiamentos e Edição de Lançamentos (`RF-132`, `RF-133`)

### 4.1. `RecurrenceRuleDrawer.tsx` e `RecurrencesPage.tsx`
1. **Alerta de Frequência Sub-mensal + Subcategoria (`RF-132.2`, `PD-03`):**
   - Sempre que `entryKind !== "PLANNED_RESERVE"`, `subcategoryId !== ""` **e** a frequência gerar mais de 1 ocorrência no mesmo mês (`WEEKLY`, `BIWEEKLY_14D`, `SEMI_MONTHLY` ou `CUSTOM` com intervalo `< 28 dias` / `< 4 semanas` / `< 1 mês`):
   - Exibir bloco inline em `--semantic-warning-bg` (`border-[var(--semantic-warning-border)]`) entre Frequência e Categoria/Subcategoria:
     - **Mensagem:** *"Recorrências diárias, semanais ou quinzenais geram mais de um lançamento no mesmo mês, o que não é permitido quando há uma Subcategoria selecionada (limite de 1 lançamento mensal por subcategoria)."*
     - **Ações 1-clique dentro do aviso:**
       - Botão **`Usar categoria Geral (remover subcategoria)`** → define `subcategoryId = ""` mantendo toda a série preenchida;
       - Orientação complementar: *"ou selecione frequência Mensal ou superior."*
     - **Prevenção de erro:** desabilitar `Salvar recorrência` enquanto a combinação inválida persistir (além de mapear o erro 422 do backend caso ocorra).
2. **Detecção / Humanização de Regra Concorrente na Mesma Subcategoria:**
   - Ao selecionar uma Subcategoria que já possui outra regra recorrente ativa compatível no mesmo perfil/natureza/período (ou ao receber conflito do servidor), exibir aviso claro identificando a recorrência existente para que o usuário edite a regra atual em vez de duplicar.

### 4.2. `CommitmentDrawer.tsx` (`Financiamentos & Parcelamentos`)
- Aplicar exatamente a mesma guarda proativa: se `subcategoryId` estiver preenchida com frequência `BIWEEKLY_14D`, `SEMI_MONTHLY` ou `CUSTOM` sub-mensal, exibir o mesmo aviso educativo com botão **`Usar categoria Geral (remover subcategoria)`**;
- Humanizar erros de conflito de unicidade mensal na geração de parcelas.

### 4.3. `EditEntryModal.tsx` e `OccurrenceScopeEditModal.tsx`
- Ao editar um lançamento ou ocorrência e alterar **Subcategoria**, **Tipo (`Despesa`/`Receita`)** ou **Mês de referência (`competenceDate`)**, se a vaga mensal da subcategoria destino já estiver ocupada por outro lançamento ativo, exibir banner de erro em português cotidiano apontando claramente a duplicidade e permitindo ajustar de volta sem perder o preenchimento.

---

## 5. Guia Contextual `?` (`helpCatalog.ts`) e Humanização (`humanizeError.ts`)

1. **Atualização / Adição no `helpCatalog.ts`:**
   - **`entry.categoryAsTitle`** (atualizado): explica que escolher Categoria/Subcategoria no topo não apenas identifica o lançamento, como busca automaticamente previsões em aberto, sugestões de histórico e protege contra lançamentos duplicados na mesma subcategoria no mês.
   - **`entry.subcategoryMonthlyUniqueness`** *(novo tópico)*:
     - *Título:* `"Um lançamento por subcategoria no mês"`
     - *O que é:* `"Para manter seu controle por subcategoria exato, cada subcategoria aceita apenas 1 lançamento ativo por mês em cada perfil financeiro. Se você pagar em 2 ou mais vezes, o valor entra como pagamento parcial sobre o mesmo lançamento."`
     - *Impacto:* `"Evita lançamentos repetidos na mesma conta do mês. Para gastos cotidianos repetidos (como supermercado ou transporte), deixe a subcategoria em Geral ou registre no Cartão de Crédito."`
   - **`entry.autofillAndDateRule`** *(novo tópico)*:
     - *Título:* `"Auto-preenchimento e data na baixa"`
     - *O que é:* `"Ao escolher uma subcategoria com previsão ou histórico, puxamos valor, banco, forma de pagamento e centro de custo automaticamente. Quando você marca 'Já paguei', a data permanece em Hoje com opção de usar o vencimento original em 1 clique."`
     - *Impacto:* `"Acelera o registro sem distorcer a data real do seu extrato bancário nem apagar ajustes manuais de valor."`
2. **Humanização de Erros (`humanizeError.ts`):**
   - Mapear o novo código de erro de unicidade mensal que vier da arquitetura (ex.: `SUBCATEGORY_MONTHLY_LIMIT_EXCEEDED` ou código definido em `TASK-014-architecture.md`) em `ERROR_MESSAGES`, `TECHNICAL_PATTERN` e `allowMessageWithCounts` para preservar detalhes como subcategoria e mês enviados pelo backend sem jamais cair em `INTERNAL_ERROR`.

---

## 6. Responsividade, Acessibilidade e Microinterações (`design-craft`)

- **Mobile (`360px`–`480px`) & Drawers (`460px`–`500px`):**
  - Bloco Categoria + Subcategoria mantém empilhamento limpo em mobile (`grid-cols-1 sm:grid-cols-2`) sem espremer os botões `+ Nova`;
  - Chips de data (`Vencimento previsto: DD/MM/AAAA · Usar vencimento`), botão `Restaurar valor previsto` e ações do Caso B (`Editar lançamento existente`, `Ver detalhes`) usam `flex-wrap gap-2` sem estouro horizontal.
- **Acessibilidade WCAG AA+:**
  - Região do banner contextual utiliza `role="status"` e `aria-live="polite"`; alertas de bloqueio de subcategoria usam contraste mínimo 4.5:1 sobre `--semantic-warning-bg` (`--semantic-warning` `#854000` no claro / `#f2b256` no escuro);
  - Todos os botões inline (`Usar vencimento`, `Restaurar valor previsto`, `Editar lançamento existente`, `Dar baixa agora`, `Usar categoria Geral`) são `<button type="button">` explícitos (nunca disparam `submit` acidental do formulário!).
- **Motion & `prefers-reduced-motion`:**
  - Transições suaves de entrada do banner e skeleton respeitam `--duration-fast` (`150ms`) e `--ease-precision`, sendo reduzidas/eliminadas automaticamente sob `@media (prefers-reduced-motion: reduce)`.

---

## 7. Alinhamento Pendente com Arquitetura (`docs/architecture/TASK-014-architecture.md`)

Antes da etapa de implementação em código, validar junto ao contrato definido pelo **Solution Architect**:
1. Contrato exato do endpoint/query de contexto para auto-preenchimento ao selecionar `(contextId, entryKind, categoryId, subcategoryId, competenceMonth)` (retorno estruturado para Caso A *previsão aberta*, Caso B *já quitado/ocupado no mês* com `existingEntry` resumo, e Caso C *sugestão via recorrência ou último lançamento*);
2. Nome exato do `ErrorCode` de violação de unicidade mensal por subcategoria em `@finance/contracts` para registro em `humanizeError.ts`;
3. Regras finais de transição direta do `QuickEntryDrawer` → `EditEntryModal` / `EntryDetailDrawer` quando o usuário clicar em **`Editar lançamento existente`** ou **`Ver detalhes`** no Caso B (ex.: callback de workspace `openEntryDetail` / `openEditEntry` no `FinanceWorkspaceProvider.tsx`).
